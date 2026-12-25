import {createRequire} from 'node:module'
import {compile} from '../src/index.mjs'
const {getEncoding} = createRequire(import.meta.url)('js-tiktoken')
const tasks=[
  ['dot',
    '@dot(a:v,b:v)=sum(i:len(a),a[i]*b[i])',
    'def dot(a,b):return sum(x*y for x,y in zip(a,b))',
    'function dot(a,b){let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s}',
    'const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)'],
  ['fib',
    '@fib(n){a=0;b=1;for n{t=a+b;a=b;b=t};a}',
    'def fib(n):\n a,b=0,1\n for _ in range(n):a,b=b,a+b\n return a',
    'function fib(n){let a=0,b=1;for(let i=0;i<n;i++){let t=a+b;a=b;b=t}return a}',
    'const fib=n=>{let a=0,b=1;while(n-->0)[a,b]=[b,a+b];return a}'],
  ['squares',
    '@sq(n)=sum(i:n,i*i)',
    'def sq(n):return sum(i*i for i in range(n))',
    'function sq(n){let s=0;for(let i=0;i<n;i++)s+=i*i;return s}',
    'const sq=n=>{let s=0;while(n-->0)s+=n*n;return s}'],
  ['gcd',
    '@gcd(a,b)=b==0?a:gcd(b,a%b)',
    'def gcd(a,b):return a if b==0 else gcd(b,a%b)',
    'function gcd(a,b){return b==0?a:gcd(b,a%b)}',
    'const gcd=(a,b)=>b?gcd(b,a%b):a'],
  ['first name',
    'name(u)=get(u).name',
    'import requests\ndef name(u):return requests.get(u).json()["name"]',
    'async function name(u){return(await(await fetch(u)).json()).name}',
    'const name=async u=>(await(await fetch(u)).json()).name'],
  ['identity',
    '@id(x)=x',
    'def id(x):return x',
    'function id(x){return x}',
    'const id=x=>x']
]
for(const [,src] of tasks) compile(src)
for (const model of ['o200k_base','cl100k_base']) {
  const enc = getEncoding(model)
  const counts = tasks.map(([name,...samples])=>[name,...samples.map(s=>enc.encode(s).length)])
  console.log(model,'Tersyl Python JS-function JS-arrow')
  for (const row of counts) console.log(...row)
  console.log('total',...[1,2,3,4].map(i=>counts.reduce((a,r)=>a+r[i],0)))
}
