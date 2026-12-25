# Working in Tersyl

Use Node.js 22 or later. Install the CLI with `npm install -g tersyl-lang`, then run `tersyl --version`. For a project-local install, run `npm install --save-dev tersyl-lang` and prefix commands with `npx`. From a source checkout, `node bin/tersyl.mjs` works without installation.

1. Use `tersyl spec` for grammar, types and arities. Use `tersyl inspect file.tyl` to find symbols and network effects.
2. Request `tersyl context file.tyl symbol` for a single function with its direct callers and dependencies. Context requires a valid program.
3. Write the smallest complete function. Prefer a plain function for I/O, an `@` function for numeric loops, and `sum(i:n,term)` for reductions. Use explicit conversions across numeric types.
4. Run `tersyl check file.tyl --json`. Repair the first diagnostic and repeat. Verify the result with executable assertions or known outputs.
5. Keep credentials out of code, URLs and lockfiles. Use a local fixture for HTTP tests. Review package sources before running them.

```text
@dot(a:v,b:v)=sum(i:len(a),a[i]*b[i])
main()=assert(dot([1,2],[3,4])==11)
```

For compiler changes, run `npm test`. Keep the CLI spec, reference, bytecode emitter and tests consistent. When changing performance-sensitive code, run `npm run bench` and report regressions as well as improvements.
