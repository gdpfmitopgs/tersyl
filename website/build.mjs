import {readFileSync as read,writeFileSync as write,cpSync,existsSync,mkdirSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const root = [resolve('..'),resolve('../tersyl'),resolve('compiler')].find(dir=>existsSync(join(dir,'src/wasm.mjs')))
if (!root) throw Error('Build from the website folder of the Tersyl checkout.')
const {compile,instantiate} = await import(pathToFileURL(join(root,'src/index.mjs')))
const text = file=>read(file,'utf8').replaceAll('\r','')
const source = name=>text(join(root,'src',name+'.mjs'))
const out=(path,content)=>write(join('dist',path),content)
mkdirSync('dist',{recursive:true})
cpSync('static','dist',{recursive:true})
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const site=await instantiate(compile(text('site.tyl'),{file:'site.tyl'}))
// Compile the same source shown on the calculator page into its offline app.
const calcFile=name=>text(join(root,'examples','calculator',name))
const calculator=calcFile('calculator.tyl')
const binary=compile(calculator,{file:'calculator.tyl'}).bytes
const script=calcFile('app.js').replace('WASM_BYTES',Buffer.from(binary).toString('base64'))
const font='/*\n'+calcFile('OFL.txt')+'\n*/\n'+calcFile('font.css')
out('calculator-app.html',calcFile('template.html')
  .replace('/* FONT */',()=>font).replace('/* SCRIPT */',()=>script))
const examples=[
  ['Dot product','@dot(a:v,b:v)=sum(i:len(a),a[i]*b[i])\n\nmain(){\n  print(dot([1,2,3],[4,5,6]))\n}',32],
  ['Fibonacci','@fib(n){\n  a=0; b=1\n  for n { t=a+b; a=b; b=t }\n  a\n}\nmain()=print(fib(20))',6765],
  ['Sum of squares','@squares(n)=sum(i:n,i*i)\nmain()=print(squares(10))',285],
  ['Vector length','@norm(a:d):f=sqrt(sum(i:len(a),a[i]*a[i]))\nmain()=print(norm([3,4]))',5],
  ['JSON','main(){\n  data={name:"Tersyl",version:"0.1.0"}\n  print(json(data))\n}', '{"name":"Tersyl","version":"0.1.0"}']
].map(([title,code,expected])=>({title,code,expected,escaped:escape(code)}))
for (const e of examples) {
  const logs=[]
  const api=await instantiate(compile(e.code),{print:v=>logs.push(v)})
  await api.main()
  assert.deepEqual(logs,[e.expected])
}
const ids = new Set()
const pages=text('guide.txt').trim().split(/^PAGE /m).filter(Boolean).map(raw=>{
  const [meta,lead,...lines]=raw.trim().split('\n')
  const [id,title,group]=meta.split('|')
  assert(!ids.has(id));ids.add(id)
  const parts=lines.join('\n').split(/^## /m).filter(x=>x.trim()).map(section=>{
    const [heading,...body]=section.trim().split('\n')
    const [anchor,label]=heading.split('|')
    const items=body.join('\n').trim().split(/\n\n+/).map(item=>{
      if (!item.startsWith('::')) return {kind:'html',text:item[0]==='<'?item:'<p>'+item+'</p>'}
      const [label,...lines]=item.slice(2).split('\n')
      let code=lines.join('\n')
      if (code.startsWith('EXAMPLE ')) code=text(join(root,'examples',code.slice(8)+'.tyl')).trim()
      if (label.endsWith('.tyl') && !code.startsWith('use ')) compile(code,{file:label})
      return {kind:'code',label,text:escape(code)}
    })
    return {id:anchor,title:label,items}
  })
  return {id,title,group,lead,parts}
})
const search=pages.flatMap(p=>p.parts.map(s=>({name:p.title,title:s.title,href:p.id+'.html#'+s.id,keywords:s.items.map(i=>i.text.replace(/<[^>]*>/g,' ')).join(' ')})))
search.push({name:'Examples',title:'Calculator',href:'calculator.html',keywords:'live demo arithmetic calculator.tyl source code offline download percentages'})
const icons=text('icons.svg').replaceAll('symbol id="','symbol id="ico-')
const dialog='<dialog id="find"><form method="dialog"><input aria-label="Search documentation" placeholder="Search documentation…" autocomplete="off"><button aria-label="Close search">Esc</button></form><div id="hits"></div></dialog><div id="toast" role="status"></div>'
function page(filename,title,description,markup) {
  const body=markup.replaceAll("use href='#","use href='#ico-")
  out(filename+'.html',`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<meta name="description" content="${escape(description)}"><link rel="icon" href="mark.svg">
<link rel="preload" href="fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="style.css"><script defer src="data.js"></script><script defer src="site.js"></script></head>
<body>${icons}<a class="skip" href="#main">Skip to content</a>${body}${dialog}</body></html>`)
}
page('calculator','Calculator · Tersyl Examples','Use the Tersyl calculator, read its source code or download the offline app.',site.calculator(escape(calculator)))
for(let i=-1;i<pages.length;i++) {
  const p=pages[i]
  const title=p?p.title+' · Tersyl Docs':'Tersyl — A compact language for AI agents'
  const description=p?p.lead:'Learn Tersyl, run a WebAssembly example in your browser, and install the open-source compiler for Node.js.'
  page(p?.id??'index',title,description,site.render(pages,i,examples))
}
out('layers.svg',text('layers.svg').replace('<!--plates-->',site.sculpture()))
out('data.js','const examples='+JSON.stringify(examples)+', docsIndex='+JSON.stringify(search)+';')
out('.nojekyll','')
// Bundle the compiler's pure modules verbatim, removing module-only syntax.
// Reuse the CLI host emitter and numeric bridge. Never include Node I/O in the browser.
function slice(s,a,b) {
  assert(s.indexOf(a)>=0 && s.indexOf(b,s.indexOf(a))>0,'Compiler source changed: '+a)
  return s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)))
}
const compiled=['parser','analyze','wasm'].map(n=>source(n).replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')
const host=slice(source('host'),'const quote','export function emit')
const runtime=source('runtime')
const bridge='function makeRuntime(print){const args=[];const littleEndian=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;'+
  slice(runtime,'function i32','function options').replace('kernel,count,serve,print','kernel,count,print').replace(/    get:.*\n/,'')
out('worker.js',["'use strict';",compiled,host,bridge,text('worker-tail.js')].join('\n'))
console.log('Built homepage, calculator, '+pages.length+' guides, '+search.length+' search entries and '+examples.length+' verified playground examples.')
