import {compile,instantiate} from '../src/index.mjs'
import {readFileSync} from 'node:fs'
import {performance} from 'node:perf_hooks'
import os from 'node:os'
import assert from 'node:assert/strict'

const source = readFileSync(new URL('../examples/primes.tyl',import.meta.url),'utf8')+
  '\n@dot(a:d,b:d):f=sum(i:len(a),a[i]*b[i])'
const build = compile(source)
const api = await instantiate(build)
const raw = new WebAssembly.Instance(new WebAssembly.Module(build.bytes)).exports
const size = 65536
const x = Float64Array.from({length:size},(_,i)=>i%79/8)
const y = Float64Array.from({length:size},(_,i)=>i%43/4)
function upload(ptr,a) {
  const view = new DataView(raw.$memory.buffer)
  view.setUint32(ptr,a.length,true)
  for (let i=0;i<a.length;i++) view.setFloat64(ptr+4+8*i,a[i],true)
}
raw.$memory.grow(17)
const px=4,py=12+size*8
upload(px,x)
upload(py,y)

function prime(n) {
  if (n<2) return 0
  for (let i=2;i<=((n/i)|0);i++) if (n%i===0) return 0
  return 1
}
function primes(n) {
  let count=0
  for(let i=0;i<n;i++) count+=prime(i)
  return count
}
function dot(a,b) {
  let total=0
  for(let i=0;i<a.length;i++) total+=a[i]*b[i]
  return total
}
const groups=[
  ['primes(100000)',10,9592,[
    ['JS',()=>primes(100000)],['Tersyl',()=>api.primes(100000)]
  ]],
  ['dot(65536)',1200,dot(x,y),[
    ['JS',()=>dot(x,y)],['Tersyl with copy',()=>api.dot(x,y)],
    ['Tersyl preloaded',()=>raw.dot(px,py)]
  ]],
  ['compile + validate',300,build.bytes.length,[['Tersyl',()=>compile(source).bytes.length]]]
]
const median = xs=>xs.slice().sort((a,b)=>a-b)[Math.floor(xs.length/2)]
console.log(process.version,process.platform,process.arch,os.cpus()[0].model)
console.log('Median ms per call, 11 batches after 3 warmups. CPU is process time.')
for(const [task,reps,expected,cases] of groups){
  const rows=cases.map(([name,fn])=>({name,fn,wall:[],cpu:[]}))
  for(let i=-3;i<11;i++){
    for(const row of rows){
      const cpu=process.cpuUsage(), start=performance.now()
      let check=0
      for(let j=0;j<reps;j++) check+=row.fn()
      const time=performance.now()-start, used=process.cpuUsage(cpu)
      assert.equal(check,reps*expected)
      if(i>=0){
        row.wall.push(time/reps)
        row.cpu.push((used.user+used.system)/1000/reps)
      }
    }
    rows.push(rows.shift())
  }
  for(const [name] of cases){
    const row=rows.find(r=>r.name===name)
    console.log(task,name,'wall',median(row.wall).toFixed(4),'cpu',median(row.cpu).toFixed(4))
  }
}
