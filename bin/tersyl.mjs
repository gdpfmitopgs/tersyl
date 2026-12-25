#!/usr/bin/env node
import {readFileSync,writeFileSync} from 'node:fs'
import {extname} from 'node:path'
import {compileFile,instantiate} from '../src/index.mjs'
import {add,install} from '../src/packages.mjs'
import {options} from '../src/runtime.mjs'
import {builtins} from '../src/analyze.mjs'

const help = 'Tersyl 0.1.0\n'+[
  'tersyl run FILE [--allow=ORIGIN] [--listen] [-- ARGS...]',
  'tersyl check FILE [--json]',
  'tersyl inspect FILE',
  'tersyl context FILE FUNCTION',
  'tersyl build FILE OUTPUT.mjs|OUTPUT.wasm',
  'tersyl add NAME FILE_OR_HTTPS_URL [SHA256]',
  'tersyl install',
  'tersyl spec'
].join('\n')
const [cmd,file,...rest] = process.argv.slice(2)
const json = (cmd === 'check' && rest.includes('--json')) || ['inspect','context'].includes(cmd)
const out = o => console.log(JSON.stringify(o))
async function main() {
  if (!cmd || ['--help','-h','help'].includes(cmd)) return console.log(help)
  if (cmd === '--version') return console.log('0.1.0')
  if (cmd === 'spec') return out({...JSON.parse(readFileSync(new URL('../docs/spec.json',import.meta.url))),builtins})
  if (cmd === 'add') return out(await add(process.cwd(),file,...rest))
  if (cmd === 'install') return out(await install(process.cwd()))
  if (!file || !['check','inspect','context','run','build'].includes(cmd)) throw Error(help)
  const build = compileFile(file)
  if (cmd === 'context') return out(build.context(rest[0]))
  if (cmd === 'inspect') return out({ok:true,functions:build.symbols})
  if (cmd === 'check') return json?out({ok:true}):console.log('ok')
  if (cmd === 'build') {
    const dest = rest[0] ?? '', ext = extname(dest)
    if (ext !== '.mjs' && ext !== '.wasm') throw Error('Choose an output ending in .mjs or .wasm')
    if (ext === '.wasm' && !build.symbols.some(s=>s.target==='wasm')) throw Error('No @ kernels')
    const data = ext === '.wasm'?build.bytes:build.code
    writeFileSync(dest,data)
    return out({output:dest,bytes:Buffer.byteLength(data)})
  }
  const app = await instantiate(build,options(rest))
  if (!app.main) throw Error('run requires main()')
  await app.main()
}
try { await main() }
catch (e) {
  const info = e.info ?? {code:'E_TOOL',message:e.message}
  if (json) out({ok:false,error:info})
  else console.error((info.file ? [info.file,info.line,info.column].join(':')+' ' : '')+info.code+' '+info.message)
  process.exitCode = 1
}
