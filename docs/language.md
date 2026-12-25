# Tersyl 0.1 language reference

A UTF-8 `.tyl` file contains functions and optional `use` declarations. Run `tersyl spec` for a compact grammar. Programs start at `main()`. Libraries can omit it. An expression result is returned to the caller. Use `print` for terminal output.

## Functions and control flow

```text
@gcd(a,b)=b==0?a:gcd(b,a%b)

@count(n){
  total=0
  for i:n {
    if i%2==0 { total+=1 }
  }
  total
}

main(){
  assert(gcd(42,30)==6)
  print(count(10))
}
```

- Names use ASCII letters, digits and underscores and cannot start with a digit. Names are case sensitive. Reserve `use for while if else return true false null` and avoid builtin function names. Use `#` for a line comment.
- Separate simple statements with a newline or `;`. A following binary operator continues an expression. Put call and index opening delimiters on the same line as their target. Use `;` to disambiguate a new statement starting with a minus sign.
- `name=value` creates a local if needed, otherwise it assigns to the existing binding. Update operators are `+= -= *= /=`. Blocks see outer locals. Newly introduced names stay in their block. A loop index is read-only. Function signatures are known before bodies are checked, so forward calls and mutual recursion work.
- `for n { ... }` repeats a block. `for i:n { ... }` also binds a zero-based index. The bound is evaluated once and a nonpositive count yields zero iterations. `while condition { ... }` evaluates its condition on each iteration.
- `sum(i:n,term)` accumulates from zero using the same indexing rule. In kernels the compiler emits a counted loop and an accumulator of the term type. No intermediate vector is created.
- `if c { ... } else { ... }` is a statement. Use `c?a:b` to choose a value. Only the chosen arm runs. Use `return value` inside a block. The last expression of the outer function body is an implicit return. A host function with no result yields JavaScript `undefined`.
- Precedence from low to high is conditional, `||`, `&&`, equality, comparisons, `+ -`, `* / %`, unary `- !`, then calls and access. Binary operators associate left. Logical operators short-circuit.

## Numeric kernels

Prefix a function with `@` to compile directly to WebAssembly. Only numeric values, vectors, other kernels and the four numeric builtins are available. Every path must return a scalar. No implicit conversion takes place inside kernels. Use `float(i)` or `int(f)`.

| Type | Representation | Notes |
| --- | --- | --- |
| `i` | signed 32-bit integer | Default parameter and result. Addition, subtraction and multiplication wrap. |
| `f` | IEEE 754 binary64 | Use a decimal point or exponent, such as `2.0` or `1e3`. |
| `v` | read-only i32 vector | Parameter or local reference. |
| `d` | read-only f64 vector | Parameter or local reference. |

Integer division truncates toward zero and traps on zero or signed overflow. Remainder follows the dividend's sign. `%` requires integers. Comparisons produce 0 or 1. Logical operands and conditions are integers with zero meaning false. `sqrt` requires an f64. `int` truncates toward zero and traps for an unrepresentable result. Invalid indices trap, including negative indices. Recursion uses the engine stack.

```text
@mean(a:d):f=len(a)==0?0.0:sum(i:len(a),a[i])/float(len(a))
```

Host calls check scalar and vector inputs at runtime. Arrays, Int32Array and Float64Array are accepted. Matching typed arrays have a bulk-copy path on little-endian machines. Each host call reuses the instance's linear memory and copies its vector arguments in. Calls between kernels pass pointers directly.

## Host code

Plain functions use JavaScript numbers, strings, booleans, null, arrays and objects. Strings follow JSON escaping. Object keys use unquoted identifiers, for example `{value:42}`. Read using `o.value` or `o["value"]`. Arrays start at zero. Host indexing uses JavaScript semantics. Equality is strict, conditions use truthiness, and logical operators return the selected operand. The host supports array append and local reassignment. Direct property writes, index assignments, closures, general method calls and arbitrary JavaScript imports are outside version 0.1.

| Call | Result or action |
| --- | --- |
| `arg(i)` | Positional argument string, or null if missing |
| `print(x)`, `assert(x[,message])` | Print a value or fail a false assertion |
| `len(x)`, `push(a,x)` | Length in elements or UTF-16 code units, append and return new length |
| `str(x)`, `int(x)`, `float(x)`, `sqrt(x)` | String, checked truncated i32, number, square root |
| `json(x)`, `parse(s)` | Encode or decode JSON |
| `get(url[,headers])`, `post(url,value[,headers])` | Fetch JSON, return null on an empty successful response |
| `serve(port,handler)` | Listen on 127.0.0.1 and dispatch requests to a one-argument host function |

Network calls are implicitly awaited. The compiler propagates this effect to callers. Host exports with network effects return promises to JavaScript. Other functions return synchronously.

Use one `--allow=ORIGIN` per HTTP origin, including the port. Permissions cover every path on that origin. Client redirects are rejected, the timeout is 10 seconds, and inbound bodies and fetched responses are limited to 1 MiB. HTTP errors fail the call. Server requests expose `method`, `path`, `query` and `body`. The server encodes the handler result as JSON with status 200. Invalid JSON or too much input returns 400. Handler failures return 500. Use `--listen` only for local development. This is a small JSON service helper without authentication or TLS.

## Embedding and binary interface

```js
import {compile,instantiate} from './src/index.mjs'
const build = compile('@sq(n)=sum(i:n,i*i)')
const app = await instantiate(build)
console.log(app.sq(10)) // 285
```

For a standalone module, run `tersyl build examples/demo.tyl demo.mjs`, then import `create` from that file. `create({args,allow,listen,print})` returns the root functions with fresh memory. Calling the module directly runs main if present.

A `.wasm` build includes just kernels, including imported ones under qualified names. It has no imports. Scalar parameters and results use i32 or f64. The exported memory is named `$memory`, initially 64 KiB, maximum 256 MiB. A vector parameter is an i32 byte address. Store a little-endian uint32 element count at that address, then contiguous little-endian elements starting four bytes later. The embedding application owns allocation, validity of pointers and lengths, and lifetime. Use the generated host for checked inputs. See [the benchmark](../bench/run.mjs) for direct memory access.

## Diagnostics

`check FILE --json` emits one object and exits 0 on success or 1 on error. Line and column are one-based, measured in UTF-16 code units. The first compiler failure has a stable category such as `E_LEX`, `E_PARSE`, `E_NAME`, `E_ARITY`, `E_TYPE`, `E_FLOW`, `E_HOST` or `E_PACKAGE`. Tool and runtime failures can have only a message. Static checks cover names, function arity, control flow and kernel types. Host values and I/O still require execution tests.
