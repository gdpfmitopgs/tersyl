# Tersyl

[Website](https://gdpfmitopgs.github.io/tersyl/) · [npm package](https://www.npmjs.com/package/tersyl-lang) · [Installation guide](https://gdpfmitopgs.github.io/tersyl/install.html) · [Playground](https://gdpfmitopgs.github.io/tersyl/#playground)

**A compact programming language for coding agents.** Write a numeric kernel in one expression, compile it to WebAssembly, and call it from a JSON service.

```text
@dot(a:d,b:d):f=sum(i:len(a),a[i]*b[i])
score(r)={value:dot(r.body.a,r.body.b)}
main()=serve(8787,score)
```

The first line becomes a bounds-checked loop with a floating-point accumulator. The next two lines accept JSON requests on a local HTTP server. A single compiler generates the WebAssembly binary and its Node.js host.

**0.1.0 · Experimental · MIT · Node.js 22+ · Zero runtime dependencies**

[Language reference](https://gdpfmitopgs.github.io/tersyl/language.html) · [Agent guide](https://gdpfmitopgs.github.io/tersyl/agents.html) · [Measurements](https://gdpfmitopgs.github.io/tersyl/performance.html) · [Contribute](https://github.com/gdpfmitopgs/tersyl/blob/main/CONTRIBUTING.md)

## Try a complete app

[Open the calculator](https://gdpfmitopgs.github.io/tersyl/calculator.html) to try the keypad and read the Tersyl code beside it. The example compiles arithmetic to WebAssembly and uses JavaScript for the display and history. [Browse all source files and build instructions](https://github.com/gdpfmitopgs/tersyl/tree/main/examples/calculator).

## Install from npm

Use Node.js 22 or later with npm. You can run the compiler from any directory after installation.

```sh
npm install -g tersyl-lang
tersyl --version
```

Save this program as `hello.tyl`.

```text
@squares(n)=sum(i:n,i*i)
main()=print(squares(10))
```

```sh
tersyl check hello.tyl --json
tersyl run hello.tyl
```

The program prints `285`. On Windows, use `npm.cmd` and `tersyl.cmd` if PowerShell blocks script launchers.

For a project-local CLI, use `npm install --save-dev tersyl-lang` and `npx tersyl run hello.tyl`. To update a global installation, run `npm install -g tersyl-lang@latest`. Remove it with `npm uninstall -g tersyl-lang`.

## Use Tersyl from Node.js

Run `npm install tersyl-lang` in your project. Save the following as `example.mjs` and run `node example.mjs`.

```js
import { compile, instantiate } from 'tersyl-lang'
const app = await instantiate(compile('@squares(n)=sum(i:n,i*i)'))
console.log(app.squares(10)) // 285
```

## Run the repository examples

Try the [browser playground](https://gdpfmitopgs.github.io/tersyl/#playground) without installing anything. Tersyl itself [renders the website](https://github.com/gdpfmitopgs/tersyl/blob/main/website/site.tyl).

The commands below use files in the source checkout. Clone it once to get the examples, benchmarks and test suite.

```sh
git clone https://github.com/gdpfmitopgs/tersyl.git
cd tersyl
npm run demo
npm test
```

The demo prints `{"dot":32,"fib":6765}`. Without a global install, replace `tersyl` with `node bin/tersyl.mjs` in the repository root.

```sh
tersyl run examples/primes.tyl -- 100000
tersyl build examples/demo.tyl demo.mjs
node demo.mjs
tersyl build examples/demo.tyl kernels.wasm
```

The first command prints `9592`. The `.mjs` file includes its runtime and kernels. The `.wasm` file exports the numeric functions and their memory with no external imports.

## Give an agent just the code it needs

```sh
tersyl spec
tersyl inspect examples/primes.tyl
tersyl context examples/primes.tyl primes
tersyl check examples/primes.tyl --json
```

`spec` emits the grammar, types and builtin arities. `inspect` lists function signatures, calls and transitive network effects. `context` extracts a single function with its immediate callers and dependencies.

```json
{
  "source": "@primes(n)=sum(i:n,prime(i))",
  "file": "examples/primes.tyl",
  "line": 10,
  "callers": ["main"],
  "dependencies": ["@prime(n:i):i"],
  "network": []
}
```

`check --json` returns `{"ok":true}` or a diagnostic with an error code, message and source location. A failed check sets exit status 1. Agents can use the location to repair a specific expression, then run a test.

## Write a program

```text
@squares(n)=sum(i:n,i*i)
main(){
  result=squares(10)
  assert(result==285)
  print(result)
}
```

- Plain functions handle JSON, arrays, strings and HTTP. Network operations are implicitly awaited.
- `@` functions have statically checked numeric types. Parameters and results default to signed 32-bit integers. Use `f` for f64, `v` for i32 vectors and `d` for f64 vectors.
- `sum(i:n,expr)` visits indices 0 through n−1. Use `for`, `while`, recursion and branches for more complex work.
- First assignment declares a local. The final expression returns the result.

## Install a package

A 0.1 package is one self-contained `.tyl` source file. Try the included [vector library](https://github.com/gdpfmitopgs/tersyl/blob/main/examples/stats.tyl) from the examples directory.

```sh
cd examples
tersyl add stats stats.tyl
tersyl run use.tyl
tersyl install
cd ..
```

The program imports `stats` and prints `5`. Run `add` in the same directory as your entry file. Commit `tersyl.lock` and any local package sources. `install` restores the ignored `.tersyl/` cache, checking the pinned SHA-256. For HTTPS use `tersyl add NAME HTTPS_URL SHA256` with a separately verified lowercase digest. There is no central registry or install hook. Review sources and lockfiles before use.

## Try a real API

Start the [server](https://github.com/gdpfmitopgs/tersyl/blob/main/examples/server.tyl) in one terminal.

```sh
tersyl run examples/server.tyl --listen
```

Run the [client](https://github.com/gdpfmitopgs/tersyl/blob/main/examples/client.tyl) in another.

```sh
tersyl run examples/client.tyl --allow=http://127.0.0.1:8787
```

The client posts two vectors to `/dot` and prints `16`. Stop the server with Ctrl+C. Outbound HTTP requires an allowed origin. The server binds to loopback. Only run trusted code. Read the [security notes](https://github.com/gdpfmitopgs/tersyl/blob/main/SECURITY.md) before evaluating agent-generated programs.

## How small and how fast?

On six small examples, the `o200k_base` tokenizer counted **80 Tersyl tokens**, 95 Python tokens, 106 JavaScript arrow-function tokens and 128 JavaScript function-declaration tokens. Python was shorter on the dot product.

On one Windows laptop the typed-array dot product took 0.071 ms per call including copies, compared with 0.077 ms for JavaScript. Prime counting took 7.54 ms versus 7.28 ms. Results vary by machine, program and data transfer. [Reproduce the measurements](https://github.com/gdpfmitopgs/tersyl/blob/main/bench/README.md) and inspect the exact code.

The open research question is whether an agent can complete more correct tasks per dollar and joule. Source tokens and timing are only part of that calculation. We welcome equivalent programs, counterexamples and measurements from other hardware.

## Current limits

Tersyl is a prototype. It has a Node host, a small standard library, single-file packages and scalar kernel results. Integer arithmetic wraps at 32 bits. Runtime traps have limited source information. There is no process sandbox or production HTTP stack. See the [roadmap](https://github.com/gdpfmitopgs/tersyl/blob/main/CONTRIBUTING.md#research-roadmap) for ways to help.
