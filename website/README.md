# Tersyl website

Run these commands from the repository root with Node 22 or later.

```sh
node website/build.mjs
node website/verify.mjs
python -m http.server 8080 --bind 127.0.0.1 --directory website/dist
```

Open http://127.0.0.1:8080/ in your browser. The preview command uses Python 3. Any static HTTP server will work. Browsers may block workers on file URLs.

- [site.tyl](site.tyl) renders the homepage, documentation pages and navigation. Its WebAssembly kernels project the illustration and size the benchmark bars.
- The [calculator example](../examples/calculator) builds into `calculator.html` with source and `calculator-app.html` for offline use. The build compiles the same Tersyl file it displays. Verification runs the embedded module through keypad calculations before deployment.
- [guide.txt](guide.txt) contains trusted documentation content. PAGE starts a page, ## starts a section and :: introduces a code block. The build compiles the standalone Tersyl snippets and checks the expected output of each example.
- [build.mjs](build.mjs) supplies filesystem access, loads the compiler from this checkout, and bundles its parser, analyzer, WebAssembly emitter, host emitter and numeric bridge into a browser worker. If compiler internals change, update the source extraction markers and verify the worker.
- [static/site.js](static/site.js) handles the editor, local search and controls. Each run uses a fresh worker limited to two seconds after startup. Run only trusted code. The worker executes generated JavaScript and WebAssembly and does not provide resource isolation.
- Inter and IBM Plex Mono are self-hosted with their SIL Open Font Licenses under static/fonts.

The Pages workflow builds and verifies this directory on main. Edit source files here, leaving generated dist files untracked.
