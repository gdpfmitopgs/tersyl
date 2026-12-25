import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

// This file is also embedded verbatim in standalone builds.
function runtime({args = [], allow = [], listen = false, print = console.log} = {}) {
  const origins = new Set(allow.map(s => new URL(s).origin))
  const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1
  const limit = 1024 * 1024
  async function body(stream) {
    if (!stream) return null
    let size = 0
    const chunks = []
    for await (const part of stream) {
      size += part.length
      if (size > limit) throw Error('Body exceeds 1 MiB')
      chunks.push(part)
    }
    return size ? JSON.parse(Buffer.concat(chunks).toString()) : null
  }
  async function request(url, method, data, headers) {
    const u = new URL(url)
    if (!['http:','https:'].includes(u.protocol) || !origins.has(u.origin))
      throw Error('Network access requires --allow=' + u.origin)
    const res = await fetch(u, {
      method, redirect:'error', signal:AbortSignal.timeout(10000),
      headers:{'content-type':'application/json', ...headers},
      body:method === 'POST' ? JSON.stringify(data) : undefined
    })
    if (!res.ok) {
      await res.body?.cancel()
      throw Error('HTTP ' + res.status + ' from ' + u.origin)
    }
    return body(res.body)
  }
  function serve(port, handler) {
    if (!listen) throw Error('Local server requires --listen')
    if (!Number.isInteger(port) || port<0 || port>65535) throw Error('Expected a TCP port number')
    const server = createServer(async (req,res) => {
      res.setHeader('content-type','application/json')
      let data
      try { data = await body(req) }
      catch { res.writeHead(400); res.end('{"error":"invalid JSON or body too large"}'); return }
      try {
        const url = new URL(req.url,'http://localhost')
        const value = await handler({method:req.method,path:url.pathname,
          query:Object.fromEntries(url.searchParams),body:data})
        res.end(JSON.stringify(value ?? null))
      } catch {
        res.writeHead(500)
        res.end('{"error":"handler failed"}')
      }
    })
    return new Promise((resolve,reject) => {
      server.once('error',reject)
      server.listen(port,'127.0.0.1',() => resolve(server))
    })
  }
  function i32(n) {
    if (typeof n !== 'number' || (n|0) !== n) throw Error('Expected signed i32')
    return n
  }
  function real(n) {
    if (typeof n !== 'number') throw Error('Expected number')
    return n
  }
  function count(n) {
    if (!Number.isSafeInteger(n)) throw Error('Expected integer loop count')
    return n
  }
  function kernel(exports, key, types) {
    const call = exports[key], memory = exports.$memory
    if (!/[vd]/.test(types)) return (...args) => {
      if (args.length !== types.length) throw Error('Wrong arity for ' + key)
      for (let i=0;i<args.length;i++) (types[i]==='i'?i32:real)(args[i])
      return call(...args)
    }
    return (...args) => {
      if (args.length !== types.length) throw Error('Wrong arity for ' + key)
      // Bump allocation is reset on every synchronous host-to-kernel call.
      let end = 0
      for (let i=0;i<types.length;i++) {
        const t = types[i], a = args[i]
        if (t === 'i') { i32(a); continue }
        if (t === 'f') { real(a); continue }
        if (!(Array.isArray(a) || a instanceof Int32Array || a instanceof Float64Array))
          throw Error('Expected numeric vector')
        const width = t === 'v' ? 4 : 8
        const start = Math.ceil((end+4)/width)*width
        end = start + width*a.length
        if (end > 268435456) throw Error('Vector memory exceeds 256 MiB')
        if (end > memory.buffer.byteLength) memory.grow(Math.ceil((end-memory.buffer.byteLength)/65536))
        const view = new DataView(memory.buffer)
        view.setUint32(start-4,a.length,true)
        const Typed = width === 4 ? Int32Array : Float64Array
        if (littleEndian && a instanceof Typed) {
          new Typed(memory.buffer,start,a.length).set(a)
          args[i] = start-4
          continue
        }
        for (let j=0;j<a.length;j++) {
          if (width === 4) view.setInt32(start+4*j,i32(a[j]),true)
          else view.setFloat64(start+8*j,real(a[j]),true)
        }
        args[i] = start-4
      }
      return call(...args)
    }
  }
  return {
    kernel,count,serve,print, str:String, json:JSON.stringify, parse:JSON.parse,
    arg:i => args[i] ?? null, int:x => i32(Math.trunc(Number(x))), float:Number, sqrt:Math.sqrt,
    assert:(x,msg) => { if (!x) throw Error(msg ?? 'Assertion failed'); return x },
    len:x => x.length, push:(x,v) => x.push(v),
    get:(url,h) => request(url,'GET',null,h), post:(url,d,h) => request(url,'POST',d,h)
  }
}

function options(argv) {
  const allow = [], args = []
  let listen = false, rest = false
  for (const a of argv) {
    if (rest) args.push(a)
    else if (a === '--') rest = true
    else if (a === '--listen') listen = true
    else if (a.startsWith('--allow=')) allow.push(a.slice(8))
    else if (a.startsWith('--')) throw Error('Unknown option ' + a)
    else args.push(a)
  }
  return {args,allow,listen}
}

export {options, runtime}
