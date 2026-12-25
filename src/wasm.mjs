// Emit the WebAssembly binary format directly. Each kernel has one result.
// v and d use byte pointers to a length word followed by packed elements.
const code = t => t === 'f' ? 0x7c : 0x7f
const get = r => [0x20,...uint(r.id)]
const set = r => [0x21,...uint(r.id)]
const tee = r => [0x22,...uint(r.id)]
const binary = {
  i:{'+':0x6a,'-':0x6b,'*':0x6c,'/':0x6d,'%':0x6f,'==':0x46,'!=':0x47,'<':0x48,'>':0x4a,'<=':0x4c,'>=':0x4e},
  f:{'+':0xa0,'-':0xa1,'*':0xa2,'/':0xa3,'==':0x61,'!=':0x62,'<':0x63,'>':0x64,'<=':0x65,'>=':0x66}
}

function uint(n) {
  const out = []
  while (n >= 128) { out.push((n & 127) | 128); n >>>= 7 }
  return [...out,n]
}

function constant(n,type = 'i') {
  if (type === 'f') {
    const buf = new DataView(new ArrayBuffer(8))
    buf.setFloat64(0,n,true)
    return [0x44,...new Uint8Array(buf.buffer)]
  }
  const out = [0x41]
  n |= 0
  for (;;) {
    const b = n & 127
    n >>= 7
    if ((n === 0 && !(b & 64)) || (n === -1 && (b & 64))) return [...out,b]
    out.push(b|128)
  }
}

function counted(s,body) {
  return [
    ...expr(s.count),...set(s.limit), ...constant(0),...set(s.cursor),
    0x02,0x40, 0x03,0x40, // block, loop
    ...get(s.cursor),...get(s.limit),0x4e,0x0d,1, // break if i >= limit
    ...body,...get(s.cursor),...constant(1),0x6a,...set(s.cursor),
    0x0c,0,0x0b,0x0b
  ]
}

function expr(x) {
  switch (x.k) {
    case 'num': return constant(+x.t.s,x.type)
    case 'var': return get(x.ref)
    case 'unary':
      if (x.op === '!') return [...expr(x.x),0x45]
      if (x.type === 'f') return [...expr(x.x),0x9a]
      return [...constant(0),...expr(x.x),0x6b]
    case 'binary': {
      const a = expr(x.a), b = expr(x.b)
      if (x.op === '&&') return [...a,0x04,code('i'),...b,0x45,0x45,0x05,...constant(0),0x0b]
      if (x.op === '||') return [...a,0x04,code('i'),...constant(1),0x05,...b,0x45,0x45,0x0b]
      return [...a,...b,binary[x.a.type][x.op]]
    }
    case 'choose':
      return [...expr(x.cond),0x04,code(x.type),...expr(x.yes),0x05,...expr(x.no),0x0b]
    case 'index':
      return [
        ...expr(x.obj),...set(x.ptr), ...expr(x.index),...tee(x.offset),
        ...get(x.ptr),0x28,2,0,0x4f, // unsigned i >= length also catches negative indices
        0x04,0x40,0x00,0x0b, // trap before address arithmetic
        ...get(x.ptr),...get(x.offset),...constant(x.type === 'f'?3:2),0x74,0x6a,
        x.type === 'f'?0x2b:0x28,2,4
      ]
    case 'sum':
      return [...constant(0,x.type),...set(x.acc),
        ...counted(x,[...get(x.acc),...expr(x.body),binary[x.type]['+'],...set(x.acc)]),
        ...get(x.acc)]
    case 'call': {
      const args = x.args.flatMap(expr)
      if (x.fn) return [...args,0x10,...uint(x.fn.wasmId)]
      if (x.builtin === 'len') return [...args,0x28,2,0]
      if (x.builtin === 'sqrt') return [...args,0x9f]
      if (x.type === x.args[0].type) return args
      return [...args,x.type === 'f' ? 0xb7 : 0xaa]
    }
    default: throw Error('Unexpected kernel expression ' + x.k)
  }
}

function statement(s) {
  switch (s.k) {
    case 'return': return [...expr(s.x),0x0f]
    case 'expr': return [...expr(s.x),0x1a]
    case 'set':
      if (s.op === '=') return [...expr(s.x),...set(s.ref)]
      return [...get(s.ref),...expr(s.x),binary[s.ref.type][s.op[0]],...set(s.ref)]
    case 'if':
      return [...expr(s.cond),0x04,0x40,...s.yes.flatMap(statement),0x05,...s.no.flatMap(statement),0x0b]
    case 'while':
      return [0x02,0x40,0x03,0x40,...expr(s.cond),0x45,0x0d,1,...s.body.flatMap(statement),0x0c,0,0x0b,0x0b]
    case 'for': return counted(s,s.body.flatMap(statement))
  }
}

const bytes = xs => [...uint(xs.length),...xs]
const vec = xs => [...uint(xs.length),...xs.flat()]
const section = (id,xs) => [id,...bytes(vec(xs))]
const name = s => bytes([...new TextEncoder().encode(s)])

export function wasm(funcs) {
  const kernels = funcs.filter(f => f.kernel)
  kernels.forEach((f,i) => { f.wasmId = i })
  const types = kernels.map(f => [0x60,...vec(f.params.map(p => code(p.type))),1,code(f.ret)])
  const exports = kernels.map(f => [...name(f.key),0,...uint(f.wasmId)])
  exports.push([...name('$memory'),2,0])
  const bodies = kernels.map(f => {
    const locals = f.locals.slice(f.params.length).map(t => [1,code(t)])
    return bytes([...vec(locals),...f.body.flatMap(statement),0x00,0x0b])
  })
  return Uint8Array.from([
    0,97,115,109,1,0,0,0,
    ...section(1,types),...section(3,kernels.map(f => uint(f.wasmId))),
    ...section(5,[[1,1,...uint(4096)]]), // 1 page initially, 256 MiB maximum
    ...section(7,exports),...section(10,bodies)
  ])
}
