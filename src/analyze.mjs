import {fail} from './parser.mjs'

// A signature with a single integer has fixed arity. Ranges are inclusive.
export const builtins = {
  print:[1], len:[1], push:[2], str:[1], json:[1], parse:[1], arg:[1],
  int:[1], float:[1], sqrt:[1], assert:[1,2], get:[1,2], post:[2,3], serve:[2]
}
const vector = t => t === 'v' || t === 'd'
const numeric = t => t === 'i' || t === 'f'
function check(ok, t, message, code = 'E_TYPE') {
  if (!ok) fail(t, message, code)
}
function same(a, b, t) {
  check(a === b, t, 'Expected ' + a + ', got ' + b)
}

export function analyze(units) {
  const funcs = [], table = new Map()
  for (const [mod, unit] of units) {
    const imports = new Set()
    for (const u of unit.uses) {
      check(!imports.has(u.s), u, 'Duplicate import ' + u.s, 'E_NAME')
      imports.add(u.s)
    }
    for (const f of unit.funcs) {
      const key = mod + f.name.s
      check(!table.has(key) && !Object.hasOwn(builtins,f.name.s) && f.name.s !== 'sum',
        f.name, 'Duplicate or reserved function ' + f.name.s, 'E_NAME')
      f.id = funcs.length
      f.key = key
      f.mod = mod
      f.imports = imports
      f.calls = new Set()
      f.effects = new Set()
      if (!f.kernel) check(!f.ret, f.name, 'Only @ functions have type annotations')
      f.ret ??= f.kernel ? 'i' : 'any'
      if (f.kernel) check(numeric(f.ret), f.name, 'Return type must be i or f')
      for (const a of f.params) {
        if (!f.kernel) check(!a.type, a.name, 'Only @ functions have type annotations')
        a.type ??= f.kernel ? 'i' : 'any'
        if (f.kernel) check(numeric(a.type) || vector(a.type), a.name, 'Expected i, f, v or d')
      }
      table.set(key, f)
      funcs.push(f)
    }
  }
  for (const f of funcs) bind(f, table)
  // Propagate effects through recursive calls until every caller is covered.
  let changed
  do {
    changed = false
    for (const f of funcs) for (const g of f.calls) for (const e of g.effects) {
      if (!f.effects.has(e)) { f.effects.add(e); changed = true }
    }
  } while (changed)
  return funcs
}

function bind(f, table) {
  const K = f.kernel, env = new Map()
  f.locals = []
  function slot(type, readonly = false) {
    const ref = {id:f.locals.length, type, readonly}
    f.locals.push(type)
    return ref
  }
  function declare(scope, name, type, readonly) {
    check(!scope.has(name.s), name, 'Name already in scope ' + name.s, 'E_NAME')
    const ref = slot(type, readonly)
    scope.set(name.s, ref)
    return ref
  }
  for (const a of f.params) a.ref = declare(env, a.name, a.type, vector(a.type))
  function resolve(c) {
    if (c.k === 'var') return table.get(f.mod + c.t.s)
    if (c.k === 'field' && c.obj.k === 'var' && f.imports.has(c.obj.t.s))
      return table.get(c.obj.t.s + '.' + c.name)
  }
  function loop(x, scope) {
    const count = expression(x.count, scope)
    if (K) same('i', count, x.count.t)
    const inner = new Map(scope)
    x.limit = slot('i')
    x.cursor = x.name ? declare(inner,x.name,K?'i':'any',true) : slot('i')
    return inner
  }
  function expression(x, scope) {
    x.type = infer(x, scope)
    return x.type
  }
  function infer(x, scope) {
    const sub = y => expression(y,scope)
    const {t} = x
    switch (x.k) {
      case 'num':
        if (!K) return 'any'
        if (/[.eE]/.test(t.s)) return 'f'
        check(+t.s <= 2147483647, t, 'Integer exceeds signed i32')
        return 'i'
      case 'var': {
        x.ref = scope.get(t.s)
        check(x.ref, t, 'Unknown local ' + t.s, 'E_NAME')
        return x.ref.type
      }
      case 'unary': {
        if (K && x.op === '-' && x.x.k === 'num' && x.x.t.s === '2147483648') {
          x.x.type = 'i'
          return 'i'
        }
        const a = sub(x.x)
        if (K) check(numeric(a) && (x.op === '-' || a === 'i'),t,'Invalid unary operand')
        return a
      }
      case 'binary': {
        const a = sub(x.a), b = sub(x.b)
        if (!K) return 'any'
        same(a,b,t)
        check(numeric(a),t,'Expected numeric operands')
        if (['%','&&','||'].includes(x.op)) same('i',a,t)
        return ['+','-','*','/','%'].includes(x.op) ? a : 'i'
      }
      case 'choose': {
        const c = sub(x.cond), a = sub(x.yes), b = sub(x.no)
        if (K) { same('i',c,t); same(a,b,t) }
        return a
      }
      case 'index': {
        const obj = sub(x.obj), index = sub(x.index)
        if (!K) return 'any'
        check(vector(obj),t,'Indexing requires v or d')
        same('i',index,t)
        x.ptr = slot('i')
        x.offset = slot('i')
        return obj === 'v' ? 'i' : 'f'
      }
      case 'sum': {
        const a = expression(x.body,loop(x,scope))
        if (K) check(numeric(a), t, 'sum requires numeric terms')
        x.acc = slot(a)
        return a
      }
      case 'call': {
        const name = x.callee.k === 'var' ? x.callee.t.s : ''
        const arity = builtinsOwn(name)
        if (arity) {
          x.builtin = name
          check(x.args.length >= arity[0] && x.args.length <= arity.at(-1),
            t, name + ' expects ' + arity.join(' to ') + ' arguments','E_ARITY')
          if (K) check(['len','int','float','sqrt'].includes(name),t,'Host operation in @ function','E_HOST')
          if (name === 'serve') {
            sub(x.args[0])
            const g = resolve(x.args[1])
            check(g && !g.kernel && g.params.length === 1,t,'serve expects a handler with one parameter')
            x.handler = g
            f.calls.add(g)
          } else x.args.forEach(sub)
          if (['get','post','serve'].includes(name)) f.effects.add(name)
          if (!K) return 'any'
          const a = x.args[0].type
          if (name === 'len') check(vector(a),t,'len expects v or d')
          else if (name === 'sqrt') same('f',a,t)
          else check(numeric(a),t,'Expected number')
          return ['len','int'].includes(name) ? 'i' : 'f'
        }
        const g = resolve(x.callee)
        check(g,t,'Unknown function or missing use declaration','E_NAME')
        check(!K || g.kernel,t,'Cannot call host from @ function','E_HOST')
        check(g.params.length === x.args.length,t,g.key + ' expects ' + g.params.length + ' arguments','E_ARITY')
        x.fn = g
        f.calls.add(g)
        x.args.forEach((a,i) => {
          const ty = sub(a)
          if (K) same(g.params[i].type,ty,a.t)
        })
        return K ? g.ret : 'any'
      }
      default:
        check(!K,t,'Host value in @ function','E_HOST')
        if (x.k === 'array') x.items.forEach(sub)
        if (x.k === 'obj') {
          const keys = new Set()
          for (const [k,a] of x.fields) {
            check(!keys.has(k),t,'Duplicate key ' + k,'E_NAME')
            keys.add(k)
            sub(a)
          }
        }
        if (x.k === 'field') sub(x.obj)
        return 'any'
    }
  }
  function block(body, scope) {
    let returns = false
    for (const s of body) {
      check(!returns,s.t,'Unreachable statement','E_FLOW')
      if (s.k === 'for') block(s.body,loop(s,scope))
      else if (s.k === 'if' || s.k === 'while') {
        const c = expression(s.cond,scope)
        if (K) same('i',c,s.t)
        if (s.k === 'while') block(s.body,new Map(scope))
        else {
          const left = block(s.yes,new Map(scope)), right = block(s.no,new Map(scope))
          returns = left && right
        }
      } else {
        const a = expression(s.x,scope)
        if (s.k === 'set') {
          s.ref = scope.get(s.name.s)
          if (!s.ref) {
            check(s.op === '=',s.t,'Assign before updating ' + s.name.s,'E_NAME')
            s.ref = declare(scope,s.name,a,vector(a))
          } else {
            check(!s.ref.readonly,s.t,'Cannot update a loop index or vector reference')
            if (K) same(s.ref.type,a,s.t)
          }
        } else if (s.k === 'return') {
          if (K) same(f.ret,a,s.x.t)
          returns = true
        }
      }
    }
    return returns
  }
  const returns = block(f.body,env)
  if (K) check(returns,f.name,'Missing numeric return on some path','E_FLOW')
}

function builtinsOwn(name) {
  return Object.hasOwn(builtins,name) && builtins[name]
}
