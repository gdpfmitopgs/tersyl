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

// Exercise keypad state and the actual WebAssembly embedded in the download.
const script=read('calculator-app.html').split('<script>')[1].split('</script>')[0]
const elements={}
function element(id){return elements[id]??={classList:{toggle(){}},textContent:'',hidden:true}}
const document={getElementById:element,querySelectorAll:()=>[],addEventListener:()=>{}}
const app=vm.runInNewContext(script+'\n;({press,clearState})',{document,atob,setTimeout,clearTimeout})
const cases=[
 ['2+2=','4'],['10+3*4=','22'],['5-8=','-3'],['.1+.2=','0.3'],['7/2=','3.5'],['12/0=','Cannot divide by zero'],
 ['12/0=4+2=','6'],['200+10%=','220'],['200-15%=','170'],['200*15%=','30'],['20%=','0.2'],
 ['200/10%=','2000'],['10/2/5=','1'],['12.3.4','12.34'],['3+2==','7'],['10+*2=','20'],
 [['1','0','back','+','2','='],'3'],[['1','0','sign','*','2','='],'-20'],[['2','+','3','clear'],'0'],
 ['1/0=','Cannot divide by zero'],['999999999999+1=','1000000000000'],['0/3=','0']
]
for(const [keys,expected] of cases){
 app.clearState()
 for(const k of keys)app.press(k)
 assert.equal(elements.output.textContent,expected,String(keys))
}
console.log(cases.length+' calculation tests passed')
