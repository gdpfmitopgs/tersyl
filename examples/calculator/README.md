# Tersyl Calculator

[Try it online](https://gdpfmitopgs.github.io/tersyl/calculator.html) · [Open the standalone app](https://gdpfmitopgs.github.io/tersyl/calculator-app.html) · [Read the arithmetic source](calculator.tyl)

Enter `12 + 3 × 4` and press equals. The result is `24`. Try `200 + 10%` for a 10% increase or `200 × 10%` for 10% of 200. The calculator uses floating-point arithmetic and rounds the displayed result to 12 significant digits.

Press Enter for equals, Esc to clear, Backspace to edit, F9 to change sign or H to open history. Select a previous result to reuse it. The browser keeps the last 50 results in memory until the page reloads.

## Run from the command line

From the repository root with Node.js 22 or later, run the example directly.

```sh
node bin/tersyl.mjs run examples/calculator/calculator.tyl -- 12 + 3 x 4
```

With the Tersyl CLI installed, use `tersyl run examples/calculator/calculator.tyl -- 12 + 3 x 4`. The terminal takes numbers and the operators `+`, `-`, `x` and `/` as separate arguments. Use the browser for percentages, repeated equals and history.

## Build the offline HTML

```sh
node website/build.mjs
node website/verify.mjs
```

Open `website/dist/calculator-app.html` directly in a browser. It works offline. The [website build](../../website/build.mjs) embeds the compiled WebAssembly, interface and font into that one file. The [example page](../../website/site.tyl) also shows the original source.

| File | Purpose |
| --- | --- |
| [calculator.tyl](calculator.tyl) | Arithmetic, operator precedence, percentages, sign changes and the CLI entry point |
| [app.js](app.js) | Input, display, history and passing numbers to WebAssembly |
| [template.html](template.html) | Keyboard-accessible controls, layout and styles |
| [font.css](font.css) | Embedded Figtree font under the [SIL Open Font License](OFL.txt) |
