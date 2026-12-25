export class Fault extends Error {
  constructor(code, message, at = {}) {
    super(message)
    this.info = { code, message, file: at.file, line: at.line, column: at.column }
  }
}

export function fail(at, message, code = 'E_PARSE') {
  throw new Fault(code, message, at)
}

const pattern = /[ \r\t\n]+|#[^\n]*|"(?:[^"\\\r\n]|\\[^\r\n])*"|[a-zA-Z_]\w*|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|==|!=|<=|>=|&&|\|\||[-+*/]=|[+*/%<>=!(){}\[\]@,.:;?-]/y
const keywords = new Set(['use','for','while','if','else','return','true','false','null'])

export function lex(source, file = '<input>') {
  let line = 1, column = 1, pos = 0
  const tokens = []
  while (pos < source.length) {
    pattern.lastIndex = pos
    const match = pattern.exec(source)
    const at = {file, line, column, pos}
    if (!match) fail(at, 'Unexpected character or unterminated string', 'E_LEX')
    const s = match[0]
    if (!/^[\s#]/.test(s)) {
      const kind = /^\d/.test(s) ? 'num' : s[0] === '"' ? 'str' :
        /^[A-Za-z_]/.test(s) && !keywords.has(s) ? 'id' : s
      tokens.push({...at, s, kind})
    }
    pos += s.length
    const rows = s.split('\n')
    line += rows.length - 1
    column = rows.length > 1 ? rows.at(-1).length + 1 : column + s.length
  }
  tokens.push({file, line, column, kind:'eof', s:'<end>'})
  return tokens
}

export const precedence = new Map([
  ['||',1],['&&',2],['==',3],['!=',3],['<',4],['<=',4],['>',4],['>=',4],
  ['+',5],['-',5],['*',6],['/',6],['%',6]
])

export function parse(source, file) {
  const ts = lex(source, file)
  let p = 0
  const here = () => ts[p]
  const has = k => here().kind === k
  const take = k => has(k) ? ts[p++] : null
  const need = k => take(k) || fail(here(), 'Expected ' + k + ', got ' + here().s)
  const id = () => need('id')
  function list(end, item) {
    const xs = []
    if (!has(end)) do xs.push(item()); while (take(',') && !has(end))
    need(end)
    return xs
  }
  function atom() {
    const t = here()
    if (take('num')) {
      if (!Number.isFinite(+t.s)) fail(t, 'Number out of range')
      return {k:'num', t}
    }
    if (take('str')) {
      try { return {k:'lit', value:JSON.parse(t.s), t} }
      catch { fail(t, 'Invalid string escape') }
    }
    if (take('true') || take('false') || take('null')) return {k:'lit', value:JSON.parse(t.s), t}
    if (take('-') || take('!')) return {k:'unary', op:t.s, x:expr(7), t}
    if (take('(')) { const x = expr(); need(')'); return x }
    if (take('[')) return {k:'array', items:list(']', () => expr()), t}
    if (take('{')) return {k:'obj', fields:list('}', () => {
      const key = id()
      need(':')
      return [key.s, expr()]
    }), t}
    if (take('id')) {
      if (t.s === 'sum' && take('(')) {
        const name = id()
        need(':')
        const count = expr()
        need(',')
        const body = expr()
        need(')')
        return {k:'sum', name, count, body, t}
      }
      return {k:'var', t}
    }
    fail(t, 'Expected an expression, got ' + t.s)
  }
  function expr(min = 0) {
    let x = atom()
    while (true) {
      const t = here()
      if (take('.')) x = {k:'field', obj:x, name:id().s, t}
      else if (t.line === ts[p-1].line && take('[')) {
        const index = expr()
        need(']')
        x = {k:'index', obj:x, index, t}
      } else if (t.line === ts[p-1].line && take('(')) {
        x = {k:'call', callee:x, args:list(')', () => expr()), t:x.t}
      } else if (precedence.get(t.s) >= min) {
        p++
        x = {k:'binary', op:t.s, a:x, b:expr(precedence.get(t.s)+1), t}
      } else if (!min && take('?')) {
        const yes = expr()
        need(':')
        x = {k:'choose', cond:x, yes, no:expr(), t}
      } else break
    }
    return x
  }
  function end() {
    if (!take(';') && !has('}') && !has('eof') && here().line === ts[p-1].line)
      fail(here(), 'Separate statements with a newline or ;')
  }
  function block() {
    need('{')
    const body = []
    while (!take('}')) {
      const t = here()
      if (has('eof')) fail(t, 'Expected }')
      if (take('for')) {
        let name
        if (has('id') && ts[p+1].s === ':') { name = id(); need(':') }
        body.push({k:'for', name, count:expr(), body:block(), t})
      } else if (take('while')) body.push({k:'while', cond:expr(), body:block(), t})
      else if (take('if')) {
        const cond = expr(), yes = block(), no = take('else') ? block() : []
        body.push({k:'if', cond, yes, no, t})
      } else if (take('return')) {
        body.push({k:'return', x:expr(), t})
        end()
      } else {
        const x = expr()
        if (['=','+=','-=','*=','/='].includes(here().s)) {
          if (x.k !== 'var') fail(t, 'Assignment requires a local name')
          const op = ts[p++].s
          body.push({k:'set', name:x.t, op, x:expr(), t})
        } else body.push({k:'expr', x, t})
        end()
      }
      while (take(';')) {}
    }
    return body
  }
  const funcs = [], uses = []
  while (!has('eof')) {
    if (take('use')) { uses.push(id()); end(); continue }
    const start = here().pos
    const kernel = !!take('@'), name = id()
    need('(')
    const params = list(')', () => ({name:id(), type:take(':') ? id().s : null}))
    const ret = take(':') ? id().s : null
    let body
    if (take('=')) { body = [{k:'return', x:expr(), t:name}]; end() }
    else {
      body = block()
      if (body.at(-1)?.k === 'expr') body.at(-1).k = 'return'
    }
    const last = ts[p-1]
    funcs.push({kernel, name, params, ret, body, source:source.slice(start,last.pos+last.s.length)})
  }
  return {funcs, uses}
}
