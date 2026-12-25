import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {resolve,join} from 'node:path'
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {compile,compileFile,instantiate} from '../src/index.mjs'
import {add,install} from '../src/packages.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'tersyl-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}

test('CLI diagnostics and standalone builds run outside the repo',t=>{
  const dir=fixture(t), cli=resolve('bin/tersyl.mjs')
  function run(...args){return spawnSync(process.execPath,args,{cwd:dir, encoding:'utf8'})}
  writeFileSync(join(dir,'test.tyl'),'@double(n)=n*2\nmain()=print(double(int(arg(0))))')
  const result=run(cli,'build','test.tyl','test.mjs')
  assert.equal(result.status,0,result.stderr)
  const app=run('test.mjs','21')
  assert.equal(app.stdout.trim(),'42',app.stderr)
  assert.equal(run(cli,'build','test.tyl','test.wasm').status,0)
  assert.ok(WebAssembly.validate(readFileSync(join(dir,'test.wasm'))))
  writeFileSync(join(dir,'bad.tyl'),'main()=\n  missing')
  const bad=run(cli,'check','bad.tyl','--json')
  assert.equal(bad.status,1)
  assert.deepEqual(JSON.parse(bad.stdout).error,{file:'bad.tyl',line:2,column:3,code:'E_NAME',message:'Unknown local missing'})
})

test('pinned package from source, tamper detection, offline restore',async t=>{
  const dir=fixture(t), source=join(dir,'math.tyl'), main=join(dir,'main.tyl')
  writeFileSync(source,'@twice(x)=x*2\n@four(x)=twice(twice(x))')
  writeFileSync(main,'use m\n@value(x)=m.four(x)+1')
  const pkg=await add(dir,'m','math.tyl')
  const cache=join(dir,'.tersyl',pkg.sha256+'.tyl')
  const build=compileFile(main)
  assert.equal((await instantiate(build)).value(5),21)
  writeFileSync(cache,'@four(x)=0')
  assert.throws(()=>compileFile(main),/modified/)
  await install(dir)
  assert.equal(compileFile(main).code,build.code)
  rmSync(cache)
  writeFileSync(source,'@four(x)=0')
  await assert.rejects(install(dir),/mismatch/)
  await assert.rejects(add(dir,'bad','https://example.invalid/x.tyl'),/pin/)
  await assert.rejects(add(dir,'../bad','math.tyl'),/Usage/)
})

test('loopback JSON API, async call propagation and access controls',async t=>{
  const build=compileFile('examples/server.tyl')
  const denied=await instantiate(build)
  await assert.rejects(denied.main(),/--listen/)
  const source=readFileSync('examples/server.tyl','utf8').replace('8787','0')
  const app=await instantiate(compile(source),{listen:true})
  const server=await app.main()
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port
  const client=compile('fetcher(u)=get(u)\ninfo(u)=fetcher(u).service\ndot(u)=post(u+"/dot",{a:[0.5,2],b:[4,7]}).value\nmany(u)=sum(i:3,dot(u))')
  const blocked=await instantiate(client)
  await assert.rejects(blocked.info(url),/--allow/)
  const c=await instantiate(client,{allow:[url]})
  assert.equal(await c.info(url),'Tersyl')
  assert.equal(await c.dot(url),16)
  assert.equal(await c.many(url),48)
  assert.deepEqual(client.symbols.find(f=>f.name==='info').network,['get'])
  const bad=await fetch(url,{method:'POST',body:'{'})
  assert.equal(bad.status,400)
  await bad.text()
})
