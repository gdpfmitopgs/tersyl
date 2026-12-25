import {readFileSync,readdirSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import vm from 'node:vm'

process.chdir(fileURLToPath(new URL('./dist/',import.meta.url)))
const read=name=>readFileSync(name,'utf8')
const html=readdirSync('.').filter(n=>n.endsWith('.html'))
let links=0
for(const file of html){
  for(const [,url] of read(file).matchAll(/\b(?:href|src)=["']([^"']+)["']/g)){
    if(url.startsWith('https://'))continue
    const [name,anchor]=url.split('#')
    const target=name||file
    assert(existsSync(target),file+' missing '+target)
    if(anchor)assert(new RegExp(' id=["\']'+anchor+'["\']').test(read(target)),file+' missing '+url)
    links++
  }
}
const examples=vm.runInNewContext(read('data.js')+'\nexamples')
const responses=[]
const context=vm.createContext({TextEncoder,self:{postMessage:m=>responses.push(m)}})
vm.runInContext(read('worker.js'),context,{timeout:2000})
assert(responses.pop().ready)
function run(code){
  context.input=code
  vm.runInContext('self.onmessage({data:input})',context,{timeout:2000})
  return responses.pop()
}
for(const example of examples)assert.equal(run(example.code).output,String(example.expected))
assert.match(run('main()=missing').error,/E_NAME/)
assert.match(run('main()=get("https://example.org")').error,/CLI/)
assert.match(run('use foo\nmain()=foo.x()').error,/CLI/)
console.log('Verified '+links+' internal references, '+examples.length+' browser programs and three diagnostics.')
