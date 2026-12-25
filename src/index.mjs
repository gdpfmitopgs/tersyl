import {readFileSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {parse,fail} from './parser.mjs'
import {analyze} from './analyze.mjs'
import {wasm} from './wasm.mjs'
import {emit} from './host.mjs'
import {load} from './packages.mjs'

export function compile(source,{file = '<input>', dir = process.cwd()} = {}) {
  const root = parse(source,file)
  const units = new Map([['',root]])
  for (const u of root.uses) units.set(u.s+'.',load(dir,u))
  const funcs = analyze(units)
  const main = funcs.find(f=>f.key==='main')
  if (main?.params.length) fail(main.name,'main takes no parameters. Use arg(index)','E_ARITY')
  const bytes = wasm(funcs)
  new WebAssembly.Module(bytes)
  const code = emit(funcs,bytes)
  const symbols = funcs.map(f=>({
    name:f.key, target:f.kernel?'wasm':'host', line:f.name.line,
    params:f.params.map(p=>[p.name.s,p.type]), result:f.ret,
    calls:[...f.calls].map(g=>g.key), network:[...f.effects].sort()
  }))
  function context(name) {
    const f = funcs.find(f=>f.key===name)
    if (!f) throw Error('No such function ' + name)
    return {
      source:f.source, file:f.name.file, line:f.name.line,
      callers:funcs.filter(g=>g.calls.has(f)).map(g=>g.key),
      dependencies:[...f.calls].map(g=>{
        const params=g.params.map(p=>p.name.s+(g.kernel?':'+p.type:''))
        return (g.kernel?'@':'')+g.key+'('+params.join(',')+')'+(g.kernel?':'+g.ret:'')
      }),
      network:[...f.effects].sort()
    }
  }
  return {code,bytes,symbols,context}
}
export function compileFile(file) {
  const path = resolve(file)
  return compile(readFileSync(path,'utf8'),{file,dir:dirname(path)})
}
export async function instantiate(build,config) {
  const url = 'data:text/javascript;base64,' + Buffer.from(build.code).toString('base64')
  return (await import(url)).create(config)
}
