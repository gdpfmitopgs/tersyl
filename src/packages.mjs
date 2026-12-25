import {readFileSync, writeFileSync, mkdirSync, renameSync} from 'node:fs'
import {join, resolve, relative} from 'node:path'
import {createHash, randomUUID} from 'node:crypto'
import {parse, fail} from './parser.mjs'
import {analyze} from './analyze.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const digest = /^[a-f0-9]{64}$/
const identifier = /^[a-zA-Z_]\w*$/
const lock = 'tersyl.lock'
const cache = (dir,sha) => join(dir,'.tersyl',sha+'.tyl')
const read = file => {
  try { return readFileSync(file) }
  catch (e) { if (e.code !== 'ENOENT') throw e }
}
function atomic(path,data) {
  const tmp = path+'.'+randomUUID()+'.tmp'
  writeFileSync(tmp,data,{flag:'wx'})
  renameSync(tmp,path)
}
function manifest(dir) {
  const bytes = read(join(dir,lock))
  if (!bytes) return new Map()
  const doc = JSON.parse(bytes.toString())
  if (doc.version !== 1 || !doc.packages || Array.isArray(doc.packages) ||
      typeof doc.packages !== 'object') throw Error('Invalid tersyl.lock')
  const packages = new Map(Object.entries(doc.packages))
  for (const [name,entry] of packages) {
    if (!identifier.test(name) || !entry || typeof entry.source !== 'string' ||
        typeof entry.sha256 !== 'string' || !digest.test(entry.sha256))
      throw Error('Invalid lock entry ' + name)
  }
  return packages
}
async function acquire(dir,source,expected) {
  let bytes
  if (source.startsWith('https://')) {
    if (!expected || !digest.test(expected)) throw Error('HTTPS packages require a SHA-256 pin')
    const response = await fetch(source,{redirect:'error',signal:AbortSignal.timeout(15000)})
    if (!response.ok) throw Error('Package download HTTP ' + response.status)
    const chunks = []
    let length = 0
    for await (const chunk of response.body) {
      if ((length += chunk.length)>1048576) throw Error('Package exceeds 1 MiB')
      chunks.push(chunk)
    }
    bytes = Buffer.concat(chunks)
  } else {
    if (/^[a-z]+:\/\//i.test(source)) throw Error('Use HTTPS or a file path')
    bytes = readFileSync(resolve(dir,source))
  }
  const sha = hash(bytes)
  if (expected && expected !== sha) throw Error('SHA-256 mismatch for ' + source)
  if (bytes.length > 1048576) throw Error('Package exceeds 1 MiB')
  const unit = parse(bytes.toString(),source)
  if (unit.uses.length || !unit.funcs.length) throw Error('Expected a self-contained package with functions')
  analyze(new Map([['lib.',unit]]))
  mkdirSync(join(dir,'.tersyl'),{recursive:true})
  atomic(cache(dir,sha),bytes)
  return sha
}
export async function add(dir,name,source,pin) {
  if (!identifier.test(name) || !source) throw Error('Usage: tersyl add NAME FILE_OR_HTTPS_URL [SHA256]')
  parse('use '+name)
  const packages = manifest(dir)
  const sha256 = await acquire(dir,source,pin)
  if (!source.startsWith('https://')) source = relative(dir,resolve(dir,source)).replaceAll('\\','/')
  packages.set(name,{source,sha256})
  atomic(join(dir,lock), JSON.stringify({version:1,packages:Object.fromEntries([...packages].sort())},null,2)+'\n')
  return {name,source,sha256}
}
export async function install(dir) {
  const packages = manifest(dir)
  for (const {source,sha256} of packages.values()) {
    const found = read(cache(dir,sha256))
    if (!found || hash(found)!==sha256) await acquire(dir,source,sha256)
  }
  return {installed:packages.size}
}
export function load(dir,t) {
  const entry = manifest(dir).get(t.s)
  if (!entry) fail(t,'Missing package '+t.s+' in tersyl.lock','E_PACKAGE')
  const file = cache(dir,entry.sha256), bytes = read(file)
  if (!bytes || hash(bytes)!==entry.sha256)
    fail(t,'Missing or modified '+t.s+'. Run tersyl install','E_PACKAGE')
  const unit = parse(bytes.toString(),file)
  if (unit.uses.length) fail(t,'Nested package imports are unsupported','E_PACKAGE')
  return unit
}
