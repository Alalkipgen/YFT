// YFT qjs solver host, part 1 of 3: runs before the ejs lib (yt.solver.lib.min.js).
// The host gives the solver no network and no files: qjs runs with only std's stdin and stdout.
if (typeof globalThis.structuredClone !== "function") {
  globalThis.structuredClone = function (value) { return JSON.parse(JSON.stringify(value)); };
}
