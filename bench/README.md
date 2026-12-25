# Measurements for Tersyl 0.1

## Source tokens

From the repository root, install the optional benchmark dependency, then run the counting script.

```sh
npm install --no-save --package-lock=false --ignore-scripts js-tiktoken@1.0.21
npm run tokens
```

[All four sets of snippets](tokens.mjs) use compact named functions. Each snippet is encoded separately, excluding surrounding Markdown. The Tersyl examples are compiled as a validity check.

| o200k_base | Tersyl | Python | JS function | JS arrow |
| --- | ---: | ---: | ---: | ---: |
| Integer dot product | 19 | 17 | 31 | 20 |
| Fibonacci | 24 | 25 | 33 | 29 |
| Sum of squares | 10 | 14 | 26 | 22 |
| Greatest common divisor | 15 | 17 | 16 | 15 |
| Fetch a JSON name | 7 | 16 | 15 | 15 |
| Identity | 5 | 6 | 7 | 5 |
| **Total** | **80** | **95** | **128** | **106** |
| **cl100k_base total** | **80** | **96** | **129** | **105** |

These six hand-picked tasks assume small nonnegative integers without overflow, equal vector lengths, and successful HTTP responses. Python's example uses requests, including the import. The HTTP snippets have different policy and error behavior. Prompts, grammar instruction, permissions, dependencies, tests and failed attempts are excluded. A model may already know other languages better. Total agent cost and reliability need separate evaluation.

## Local timing

Run `npm run bench` to reproduce the [timing harness](run.mjs). The sample below used Node v22.23.2, Windows x64, Intel Core i7-1265U. Values are median milliseconds per call across 11 rotating batches after three warmup batches. Every batch checks a known result or reference. CPU time is process user plus system time, with coarse OS resolution.

| Task | Implementation | Wall ms | CPU ms |
| --- | --- | ---: | ---: |
| Count primes below 100,000 | JavaScript | 7.2780 | 7.8000 |
| Count primes below 100,000 | Tersyl | 7.5424 | 7.8000 |
| Dot product, 65,536 f64 pairs | JavaScript typed arrays | 0.0771 | 0.0783 |
| Same dot product | Tersyl including typed-array copies | 0.0713 | 0.0650 |
| Same dot product | WebAssembly with inputs preloaded | 0.0394 | 0.0392 |
| Compile and validate benchmark source | Tersyl | 0.1062 | 0.1033 |

The preloaded row excludes upload. Use the row with copies when transferring inputs from JavaScript for each call. Ordinary arrays may cost more because they require element checks. Timing excludes launching Node, loading the compiler from disk and starting an application. The compilation row includes parsing, checking, binary emission, WebAssembly validation and host generation. Repeated identical modules may benefit from engine caches.

The prime workload ran slightly slower in Tersyl. Small timing differences can vary with CPU frequency and background activity. These numbers do not measure electricity, hardware cost, LLM inference or superiority over native compilers.
