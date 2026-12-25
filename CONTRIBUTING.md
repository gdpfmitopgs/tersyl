# Contributing to Tersyl

A clean checkout needs Node.js 22 or newer. Run `npm test` and `npm run demo`. No third-party libraries are required for either command.

A useful bug report contains the shortest failing `.tyl` program, exact command, Node version, operating system, expected result and observed output. Remove credentials and private inputs.

## Where to start

- Add equivalent programs to [the token benchmark](bench/tokens.mjs). Include examples where another language wins.
- Extend the differential tests with boundary cases and reference implementations.
- Improve diagnostics. Preserve the machine-readable error code and location.
- Profile vector transfers, loops or compiler startup, and submit a reproducible workload.

## Compiler map

| Stage | Source |
| --- | --- |
| Tokenize and parse | `src/parser.mjs` |
| Resolve names, check types, propagate effects | `src/analyze.mjs` |
| Emit binary kernels | `src/wasm.mjs` |
| Emit the host and bridge arguments | `src/host.mjs`, `src/runtime.mjs` |
| Verify and load dependencies | `src/packages.mjs` |
| Compiler API and CLI | `src/index.mjs`, `bin/tersyl.mjs` |

For a syntax change, include a before-and-after program, a negative test, and updates to the spec and reference. For performance changes, report the machine, warmup, command, workload, outputs and raw measurements. Keep the compiler free of production dependencies.

## Research roadmap

1. Benchmark agent success on held-out tasks. Count prompts, repairs, generated code and tests, and report cost per correct solution.
2. Compare cold builds, warm execution and memory traffic with equivalent optimized implementations. Measure wall energy with a power meter over repeated tasks and account for idle draw.
3. Explore reusable vector buffers, source maps for runtime traps, a stable package format and richer types. Require evidence of improved agent success or runtime efficiency before adding syntax.
