import test from 'node:test'
import assert from 'node:assert/strict'
import {compile,compileFile,instantiate} from '../src/index.mjs'
const app = (s,config)=>instantiate(compile(s),config)

test('agent context contains only one body and its direct links',()=>{
  const b=compileFile('examples/primes.tyl')
  const ctx=b.context('primes')
  assert.equal(ctx.source,'@primes(n)=sum(i:n,prime(i))')
  assert.deepEqual(ctx.callers,['main'])
  assert.deepEqual(ctx.dependencies,['@prime(n:i):i'])
  assert.throws(()=>b.context('missing'),/No such function/)
})

test('standalone bytes are deterministic and have no imports',()=>{
  const a=compileFile('examples/demo.tyl'), b=compileFile('examples/demo.tyl')
  assert.deepEqual(a.bytes,b.bytes)
  assert.equal(a.code,b.code)
  const mod=new WebAssembly.Module(a.bytes)
  assert.deepEqual(WebAssembly.Module.imports(mod),[])
  assert.equal(new WebAssembly.Instance(mod).exports.fib(20),6765)
})

test('i32 boundaries, division, signed remainder and lazy branches',async()=>{
  const m=await app('@lo()=-2147483648\n@wrap()=2147483647+1\n@q(a,b)=a/b\n@r(a,b)=a%b\n@safe(x)=x!=0&&10/x>1\n@lazy(x)=x==0||1/x\n@pick(x)=x==0?42:10/x')
  assert.equal(m.lo(),-2147483648)
  assert.equal(m.wrap(),m.lo())
  assert.equal(m.q(-7,3),-2)
  assert.equal(m.r(-7,3),-1)
  assert.throws(()=>m.q(1,0),WebAssembly.RuntimeError)
  assert.throws(()=>m.q(1.1,0),/i32/)
  assert.equal(m.safe(0),0)
  assert.equal(m.lazy(0),1)
  assert.equal(m.pick(0),42)
})

test('f64 conversions, vector layout and bounds',async()=>{
  const m=await app('@norm(a:d):f=sqrt(sum(i:len(a),a[i]*a[i]))\n@conv(n:f)=int(-n)\n@ratio(n):f=float(n)/3.0\n@at(a:v,i)=a[i]\n@twice(a:v)=at(a,0)*2')
  assert.equal(m.norm([3,4]),5)
  assert.equal(m.norm(new Float64Array(16000).fill(.25)),Math.sqrt(1000))
  assert.equal(m.conv(3.9),-3)
  assert.equal(m.ratio(7),7/3)
  assert.equal(m.twice([21]),42)
  for (const i of [-1,2,2147483647]) assert.throws(()=>m.at([2,3],i),WebAssembly.RuntimeError)
  assert.throws(()=>m.at([2.5],0),/i32/)
  assert.throws(()=>m.at('abc',0),/vector/)
})

test('expression reductions nest, reset and evaluate count once',async()=>{
  for (const prefix of ['','@']) {
    const m=await app(prefix+'s(n)=sum(i:n,sum(j:i,j+1))\n'+prefix+'loop(n){z=0; for i:n{n=0; z+=i}; z}')
    assert.equal(m.s(5),20)
    assert.equal(m.s(-1),0)
    assert.equal(m.loop(10),45)
  }
})

test('mutual recursion, early return, and loop-local variables',async()=>{
  const m=await app('@odd(n)=n==0?0:even(n-1)\n@even(n){if n==0{return 1}else{return odd(n-1)}}\n@pow(n){a=1;while n>0{b=2;a*=b;n-=1};a}')
  assert.equal(m.odd(77),1)
  assert.equal(m.pow(6),64)
})

test('host values, strict equality, names and arguments',async()=>{
  const lines=[]
  const m=await app('constructor(a){x=[];for i:a{push(x,i*i)};{list:x,__proto__:2}}\nmain(){a=constructor(int(arg(0)));print(json(a));assert(a.list[2]==4);parse(json(a)).__proto__}',{args:['3'],print:x=>lines.push(x)})
  assert.equal(m.main(),2)
  assert.deepEqual(lines,['{"list":[0,1,4],"__proto__":2}'])
  const literal='"; throw Error(1); //'
  assert.equal((await app('s()='+JSON.stringify(literal))).s(),literal)
})

test('differential test against JS integer reference',async()=>{
  const m=await app('@mix(a,b)=a*b+(a-b)*13\n@count(n)=sum(i:n,(i%7==1||i%3==2)?i:0)')
  let seed=3
  const next=()=>seed=(Math.imul(seed,1664525)+1013904223)|0
  for(let k=0;k<500;k++){
    const a=next(),b=next()
    assert.equal(m.mix(a,b),(Math.imul(a,b)+Math.imul(a-b,13))|0)
    let total=0
    for(let i=0;i<k;i++) if(i%7===1||i%3===2) total+=i
    assert.equal(m.count(k),total)
  }
})

test('prime counter and real demo',async()=>{
  const m=await instantiate(compileFile('examples/primes.tyl'))
  assert.equal(m.primes(100000),9592)
  const lines=[]
  const demo=await instantiate(compileFile('examples/demo.tyl'),{print:x=>lines.push(x)})
  demo.main()
  assert.deepEqual(JSON.parse(lines[0]),{dot:32,fib:6765})
})

for (const [s,code] of [
  ['@f(x)=x+1.0','E_TYPE'], ['@f(n){for n{1}}','E_FLOW'], ['f()=g()','E_NAME'],
  ['@f()=get("a")','E_HOST'], ['@f(x)=x\nmain()=f()','E_ARITY'], ['@f(x)=x[2]','E_TYPE'],
  ['@f()=2147483648','E_TYPE'], ['x(){x=2 y=3}','E_PARSE'], ['x()="bad','E_LEX'],
  ['x(a,a)=1','E_NAME'], ['x(){if 1{a=1};a}','E_NAME'], ['main(x)=x','E_ARITY'],
  ['x()=1\nx()=2','E_NAME'], ['x()=foo.bar()','E_NAME'], ['x(){for i:3{i=2}}','E_TYPE'],
  ['@f(n){if n{return 1}}','E_FLOW'], ['x(){return 1;2}','E_FLOW']
]) test('diagnostic '+code+' for '+s,()=>{
  assert.throws(()=>compile(s),e=>e.info?.code===code && e.info.line>=1 && e.info.column>=1)
})
