// Phase 1.2 N1 (T3): the change simulator's mutators keep behaviour. Each test mutates a small
// hand-written program (no YouTube code), runs the original and the mutated text in a bare V8
// context, and checks they return the same values. Covers the scope cases a rename can break:
// shadowing, hoisting, closures, catch parameters, default parameters, block scope, globals.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import * as M from "../mutate.mjs";
import { pageContext } from "../harness.mjs";

const lib = readFileSync(new URL("../../../app/src/main/assets/youtube-solver/yt.solver.lib.min.js", import.meta.url), "utf8");
const cg = vm.createContext({});
vm.runInContext(
  "if (typeof structuredClone !== 'function') { var structuredClone = function (v) { return JSON.parse(JSON.stringify(v)); }; }",
  cg,
);
vm.runInContext(lib, cg);
vm.runInContext("var _ejsLib = (typeof lib === 'object' && lib && lib.lib) ? lib.lib : lib; var meriyah = _ejsLib.meriyah, astring = _ejsLib.astring;", cg);
const parse = (text) => vm.runInContext("meriyah.parse", cg)(text, { ranges: false, webcompat: true, loc: false });
const generate = (ast) => vm.runInContext("astring.generate", cg)(ast);
M.setStatementParser((src) => parse(src).body);

// Runs [text] (which must assign `result`) in a fresh context and returns `result` as JSON.
function run(text) {
  const context = vm.createContext({});
  vm.runInContext(text, context, { timeout: 5000 });
  return JSON.stringify(context.result);
}

function mutated(text, mutator, seed = "s") {
  const program = parse(text);
  const edits = mutator(program, M.rng(seed));
  return { edits, text: generate(program) };
}

// A wrapper-shaped program like a player build: exactly two top-level statements, a namespace
// object and an IIFE over it (the IIFE copies its answer to the global `result`).
const WRAPPED = (inner) => `var ns = {}; (function (g) { ${inner} result = g.out; })(ns);`;

const SCOPE_CASES = {
  shadowing: `var x = 1; function f(x) { return x + 1; } function h() { var x = 10; return x; } result = [f(5), h(), x];`,
  hoisting: `result = [typeof later, g()]; function g() { return "hoisted"; } var later = 3;`,
  closures: `function counter() { var c = 0; return function () { c += 1; return c; }; } var k = counter(); k(); result = [k(), k()];`,
  catchParam: `var e = "outer"; try { throw "inner"; } catch (e) { var seen = e; } result = [e, seen];`,
  defaultParams: `var d = 4; function f(a, b = a * d) { return b; } result = [f(2), f(2, 1)];`,
  blockScope: `let a = 1; { let a = 2; var b = a; } result = [a, b];`,
  globalsUntouched: `var m = Math; result = [typeof m.max, JSON.stringify([1]), String(parseInt("7"))];`,
  shorthand: `var a = 1, b = { a }; var { a: c } = b; result = [b.a, Object.keys(b), c];`,
  namedFunctionExpression: `var f = 1; var g = function f(n) { return n ? f(n - 1) + 1 : 0; }; result = [g(3), f];`,
  switchLet: `var y = "outer"; switch (1) { case 1: let y = "inner"; var seen = y; } result = [y, seen];`,
  argumentsUse: `function f(a, b) { return arguments.length + a + b; } result = [f(1, 2)];`,
  classes: `class Box { constructor(v) { this.v = v; } get double() { return this.v * 2; } } var C = class Named { who() { return typeof Named; } }; result = [new Box(4).double, new C().who()];`,
  arrows: `const add = (p, q) => p + q; const twice = (fn) => (v) => fn(fn(v)); result = [add(2, 3), twice((n) => n * 3)(2)];`,
  methodsAndProps: `var o = { k: 1, m: function (v) { return this.k + v; } }; o["n"] = 5; result = [o.m(2), o.n, o.k];`,
  forLoops: `var s = 0; for (let i = 0; i < 4; i++) { s += i; } for (var j in { p: 1, q: 2 }) { s += j.length; } result = [s];`,
};

// Inside a function, as everything in a player is inside its wrapper.
const IIFE = (source) => `(function () { ${source} })();`;

for (const [name, body] of Object.entries(SCOPE_CASES)) {
  test(`M1 rename keeps behaviour: ${name}`, () => {
    const source = IIFE(body);
    const before = run(source);
    const after = mutated(source, M.renameLocals);
    assert.ok(after.edits > 0, "renamed at least one binding");
    assert.equal(run(after.text), before);
  });
}

test("M1 renames locals but never program-level globals", () => {
  const source = `var _yt_player = { v: 1 }; (function (g) { var inner = 2; result = [g.v, inner]; })(_yt_player);`;
  const after = mutated(source, M.renameLocals);
  assert.ok(after.edits >= 1);
  assert.match(after.text, /_yt_player/);
  assert.doesNotMatch(after.text, /\binner\b/);
  assert.doesNotMatch(after.text, /_m\$/);
  assert.equal(run(after.text), run(source));
});

test("M1 keeps the wrapper parameter; M1w renames it too", () => {
  const source = `var ns = { v: 3 }; (function (g) { var k = 2; result = [g.v * k]; })(ns);`;
  const kept = mutated(source, M.renameLocals);
  assert.match(kept.text, /function \(g\)/);
  const all = mutated(source, (p, r) => M.renameLocals(p, r, { keepWrapperParams: false }));
  assert.doesNotMatch(all.text, /function \(g\)/);
  assert.equal(run(kept.text), run(source));
  assert.equal(run(all.text), run(source));
});

test("M1 keeps a local deliberately named window", () => {
  const source = `var ns = {}; (function (g) { var window = { tag: "w" }; var k = window.tag; result = [k]; })(ns);`;
  const after = mutated(source, M.renameLocals);
  assert.match(after.text, /var window/);
  assert.equal(run(after.text), run(source));
});

test("M1 leaves globals and property names alone", () => {
  const source = IIFE(`var o = { length: 2 }; result = [o.length, Math.abs(-3), typeof undefined];`);
  const after = mutated(source, M.renameLocals);
  assert.match(after.text, /\.length/);
  assert.match(after.text, /Math\.abs/);
  assert.equal(run(after.text), run(source));
});

test("M1 refuses programs that use eval or with (names reached by text)", () => {
  for (const source of [
    IIFE(`var a = 1; result = [eval("a")];`),
    IIFE(`var o = { p: 1 }; with (o) { result = [p]; }`),
  ]) {
    assert.equal(mutated(source, M.renameLocals).edits, 0, source);
  }
});

test("M2 toggles dotted and computed access and keeps behaviour", () => {
  const source = `var o = { alpha: 1, beta: { gamma: 2 } }; o["delta"] = 3; result = [o.alpha, o.beta.gamma, o.delta, o["alpha"]];`;
  const after = mutated(source, M.toggleMemberAccess, "m2");
  assert.ok(after.edits > 0);
  assert.equal(run(after.text), run(source));
});

test("M2 never turns a reserved word or an invalid name into dotted access", () => {
  const source = `var o = {}; o["default"] = 1; o["a-b"] = 2; o["class"] = 3; result = [o["default"], o["a-b"], o["class"]];`;
  const after = mutated(source, M.toggleMemberAccess, "m2r");
  assert.doesNotMatch(after.text, /\.default\b|\.class\b|\.a-b/);
  assert.equal(run(after.text), run(source));
});

test("M3 re-wraps the top-level IIFE and keeps behaviour", () => {
  for (const source of [
    WRAPPED(`var t = 21; g.out = t * 2;`),
    `var ns = {}; (function () { this.out = 7; result = this.out; }).call(ns);`,
    `var ns = {}; ((g) => { g.out = typeof this; result = g.out; })(ns);`,
  ]) {
    const after = mutated(source, M.rewrapTopLevel);
    assert.equal(after.edits, 1, source);
    assert.match(after.text, /\.apply\(/);
    assert.equal(run(after.text), run(source));
  }
});

test("M3 does nothing to a program without a known wrapper", () => {
  const source = `var a = 1; var b = 2; result = [a + b];`;
  assert.equal(mutated(source, M.rewrapTopLevel).edits, 0);
});

test("M4 splits a helper object into functions and keeps behaviour", () => {
  const source = WRAPPED(`var H = { sp: function (a, b) { a.splice(0, b); }, rv: function (a) { a.reverse(); }, sw: function (a, b) { var c = a[0]; a[0] = a[b % a.length]; a[b % a.length] = c; } }; var x = "abcdefghij".split(""); H.sw(x, 3); H.rv(x); H.sp(x, 2); g.out = x.join("");`);
  const after = mutated(source, M.splitHelperObjects, "m4");
  assert.equal(after.edits, 3);
  assert.doesNotMatch(after.text, /sp: function/);
  assert.equal(run(after.text), run(source));
});

test("M4 leaves objects whose methods use this", () => {
  const source = WRAPPED(`var C = { v: 2, get: function (a) { return this.v * a; }, inc: function (a) { this.v += a; } }; C.inc(1); g.out = C.get(5);`);
  const after = mutated(source, M.splitHelperObjects, "m4t");
  assert.equal(after.edits, 0);
  assert.equal(run(after.text), run(source));
});

test("M5 calls a busy function through a fresh alias and keeps behaviour", () => {
  const source = WRAPPED(`function build(u, k, v) { return u + (k ? "&" + k + "=" + v : ""); } var once = function (x) { return x * 2; }; g.out = [build("a"), build("b", "s", 1), build("c", "n", 2), once(4)];`);
  const after = mutated(source, M.aliasCallSites, "m5");
  assert.equal(after.edits, 3, "the three calls of build, not the single call of once");
  assert.doesNotMatch(after.text, /build\("/);
  assert.equal(run(after.text), run(source));
});

test("M5 leaves a shadowed name alone", () => {
  const source = WRAPPED(`function f(x) { return x + 1; } function h(f) { return f(1) + f(2) + f(3); } g.out = [f(1), f(2), f(3), h(function (v) { return v * 10; })];`);
  const after = mutated(source, M.aliasCallSites, "m5s");
  assert.equal(run(after.text), run(source));
});

test("M6 moves strings into a shuffled table and keeps behaviour", () => {
  const source = WRAPPED(`var parts = ["alpha", "bravo", "charlie", "delta", "echo"]; g.out = parts.join("-") + "/" + "foxtrot" + "golf".length;`);
  const after = mutated(source, M.tableLiterals, "m6");
  assert.ok(after.edits >= 4, `edits ${after.edits}`);
  assert.match(after.text, /_m\$tbl/);
  assert.equal(run(after.text), run(source));
});

test("M6 keeps a \"use strict\" directive a directive", () => {
  const source = `var ns = {}; (function (g) { "use strict"; var w = "alpha" + "bravo"; g.out = [w, (function () { return this === undefined; })()]; globalThis.result = g.out; })(ns);`;
  const after = mutated(source, M.tableLiterals, "m6d");
  assert.ok(after.edits > 0);
  assert.equal(run(after.text), run(source));
});

test("M6 leaves object keys alone", () => {
  const source = WRAPPED(`var o = { "keyone": "valone", "keytwo": "valtwo", "keythree": "valthree", "keyfour": "valfour", "keyfive": "valfive" }; g.out = Object.keys(o).join() + Object.values(o).join();`);
  const after = mutated(source, M.tableLiterals, "m6k");
  assert.equal(run(after.text), run(source));
});

// Runs [text] in a context that has the browser globals M9 reads, as a page would.
function runInPage(text) {
  const context = vm.createContext({
    navigator: { userAgent: "UA" },
    location: { hostname: "www.youtube.com" },
    document: { createElement: () => ({}) },
  });
  context.window = context;
  context.top = context;
  vm.runInContext(text, context, { timeout: 5000 });
  return JSON.stringify(context.result);
}

const FLAT_CASES = {
  loopsBreakContinue: `function f(n) { var s = 0; for (var i = 0; i < n; i++) { if (i === 2) continue; if (i === 5) break; s += i; } var t = s * 2; return t; }`,
  earlyReturn: `function f(n) { var a = n + 1; if (a > 3) return "big"; a = a * 10; return a; }`,
  closures: `function f(n) { var c = n; var inc = function () { c += 1; return c; }; inc(); return inc() + c; }`,
  hoisting: `function f(n) { var before = typeof later; var later = n; var after = typeof later; return before + after; }`,
  innerSwitch: `function f(n) { var r = ""; switch (n % 3) { case 0: r = "zero"; break; case 1: r = "one"; break; default: r = "two"; } var k = r.length; return r + k; }`,
  thisAndArgs: `function f(n) { var self = this; var count = arguments.length; var t = typeof self; return t + count + n; }`,
};

for (const [name, fnSource] of Object.entries(FLAT_CASES)) {
  test(`M7 flattening keeps behaviour: ${name}`, () => {
    const source = WRAPPED(`${fnSource} g.out = [f(0), f(3), f(7), f(9)];`);
    let after = null;
    for (const seed of ["a", "b", "c", "d"]) {
      after = mutated(source, M.flattenFunctions, seed);
      if (after.edits > 0) break;
    }
    assert.ok(after.edits > 0, "flattened");
    assert.match(after.text, /while \(/);
    assert.equal(run(after.text), run(source));
  });
}

test("M7 keeps a \"use strict\" directive first", () => {
  const source = WRAPPED(`function f() { "use strict"; var a = 1; var b = this; var c = a + 1; return [b === undefined, c]; } g.out = f();`);
  let after = null;
  for (const seed of ["a", "b", "c", "d"]) { after = mutated(source, M.flattenFunctions, seed); if (after.edits) break; }
  assert.ok(after.edits > 0);
  assert.equal(run(after.text), run(source));
});

test("M7 refuses bodies with let/const, class, function declarations or labels", () => {
  for (const fnSource of [
    `function f() { let a = 1; var b = 2; var c = a + b; return c; }`,
    `function f() { class K {} var b = 2; var c = new K(); return b; }`,
    `function f() { function h() { return 1; } var b = h(); var c = b + 1; return c; }`,
    `function f() { var a = 0; outer: for (;;) { a++; break outer; } var c = a; return c; }`,
  ]) {
    const source = WRAPPED(`${fnSource} g.out = f();`);
    for (const seed of ["a", "b", "c"]) assert.equal(mutated(source, M.flattenFunctions, seed).edits, 0, fnSource);
  }
});

test("M8 routes global encode/decode through wrappers and keeps behaviour", () => {
  const source = WRAPPED(`var v = "a b/c=d%"; var e = encodeURIComponent(v); var back = decodeURIComponent(e); var list = ["x y", "&"].map(encodeURIComponent); g.out = [e, back, list];`);
  const after = mutated(source, M.wrapEncoding, "m8");
  assert.equal(after.edits, 3);
  assert.match(after.text, /return encodeURIComponent\(s\)/);
  assert.equal(run(after.text), run(source));
});

test("M8 leaves a local named encodeURIComponent alone", () => {
  const source = WRAPPED(`function h(encodeURIComponent) { return encodeURIComponent("q"); } g.out = [h(function (x) { return x + "!"; }), encodeURIComponent("a b")];`);
  const after = mutated(source, M.wrapEncoding, "m8l");
  assert.equal(after.edits, 1);
  assert.equal(run(after.text), run(source));
});

test("M9 adds browser reads that keep behaviour where the globals exist", () => {
  const source = WRAPPED(`var k = 6; g.out = [k * 7];`);
  const after = mutated(source, M.readBrowserObjects, "m9");
  assert.equal(after.edits, 4);
  assert.match(after.text, /navigator\.userAgent/);
  assert.equal(runInPage(after.text), runInPage(source));
  assert.throws(() => run(after.text), /ReferenceError/);
});

test("M9 skips a root the wrapper declares itself (var window = this)", () => {
  const source = WRAPPED(`var window = this; var k = 1; g.out = [k];`);
  const after = mutated(source, M.readBrowserObjects, "m9w");
  assert.equal(after.edits, 3);
  assert.doesNotMatch(after.text, /window\.top/);
  assert.equal(runInPage(after.text), runInPage(source));
});

test("M11 adds a harmless prelude and keeps behaviour", () => {
  const source = WRAPPED(`var k = 5; g.out = [k + 1];`);
  const after = mutated(source, M.addPrelude, "m11");
  assert.equal(after.edits, 3);
  assert.equal(run(after.text), run(source));
});

test("M8t and M11f put new functions first and keep behaviour", () => {
  const source = WRAPPED(`var v = encodeURIComponent("a b"); g.out = [v, decodeURIComponent(v)];`);
  const top = mutated(source, (p, r) => M.wrapEncoding(p, r, { atTop: true }), "m8t");
  assert.match(top.text, /\(function \(g\) \{\s*function/);
  assert.equal(run(top.text), run(source));
  const fns = mutated(source, (p, r) => M.addPrelude(p, r, { functions: true }), "m11f");
  assert.equal(fns.edits, 3);
  assert.equal(run(fns.text), run(source));
});

test("M10 adds unreachable decoys and keeps behaviour", () => {
  const source = WRAPPED(`g.out = [1, 2, 3].map(function (v) { return v * 2; });`);
  const after = mutated(source, M.appendDecoys, "m10");
  assert.equal(after.edits, 3);
  assert.match(after.text, /_m\$dc/);
  assert.equal(run(after.text), run(source));
});

test("mutations are deterministic for one seed", () => {
  const source = WRAPPED(`var aa = 1, bb = 2; function cc(dd) { return dd + aa; } g.out = cc(bb);`);
  assert.equal(mutated(source, M.renameLocals, "same").text, mutated(source, M.renameLocals, "same").text);
});

// ------------------------------------------------------------------------------------------------
// N4b (M9b / M9bs): n and sig come to depend on a value made with DOM calls the worker's stubs do
// not have. The page side runs in the harness's page-frame stub (the same one --page uses).
const ownLib = readFileSync(new URL("../../../extractor-master-android/src/main/assets/yft-own-solver/meriyah.umd.min.js", import.meta.url), "utf8");

function runInFrame(text) {
  const context = pageContext(ownLib);
  vm.runInContext(text, context, { timeout: 5000 });
  return JSON.stringify(context.result);
}

// Like the worker's stubs (own.solver.core.js environmentGlobals): a document without DOM methods.
function runInWorkerStub(text) {
  const context = vm.createContext({ document: { title: "", readyState: "complete" }, navigator: { language: "en-US" } });
  context.window = context;
  vm.runInContext(text, context, { timeout: 5000 });
  return JSON.stringify(context.result);
}

const DOM_SOURCE = WRAPPED(
  `var base = [1, 2, 3]; var o = { 7: "seven" };` +
    ` function f(a) { return a * 3 + 7 + o[7].length; }` +
    ` function h(s) { return s.split("").slice(2, 5).join("") + 0.5; }` +
    ` function k() { return { 4: "four" }[4]; }` +
    ` g.out = [f(base[1]), h("abcdefgh"), k(), base.length];`,
);

test("M9b makes integer literals in functions read a DOM-made value; the page gives the same values", () => {
  const after = mutated(DOM_SOURCE, (p, r) => M.domDependentLiterals(p, r, { rate: 1 }), "m9b");
  assert.equal(after.edits, 6); // 3, 7, 7 in f; 2, 5 in h; the member 4 in k
  for (const call of ["createElement", "setAttribute", "appendChild", "getAttribute"]) assert.match(after.text, new RegExp(call));
  assert.match(after.text, /\(function \(g\) \{\s*var [A-Za-z_$][\w$]* = \(?function \(\) \{/); // first in the wrapper
  assert.match(after.text, /\[1, 2, 3\]/); // wrapper-level literals stay
  assert.match(after.text, /4: "four"/); // object keys stay
  assert.match(after.text, /0\.5/); // fractions stay
  assert.equal(runInFrame(after.text), runInFrame(DOM_SOURCE));
  assert.throws(() => runInWorkerStub(after.text), /TypeError/);
});

test("M9b and M9bs without the DOM value (a worker after its init error): M9b throws, M9bs silently uses another number", () => {
  const source = WRAPPED(`function f() { return 10; } g.out = [f()];`);
  const loud = mutated(source, (p, r) => M.domDependentLiterals(p, r, { rate: 1, withoutDom: true }), "m9b-x");
  assert.equal(loud.edits, 1);
  assert.throws(() => run(loud.text), /TypeError/);
  const silent = mutated(source, (p, r) => M.domDependentLiterals(p, r, { rate: 1, silent: true, withoutDom: true }), "m9b-x");
  const value = JSON.parse(run(silent.text))[0];
  assert.ok(Number.isInteger(value) && value >= 1 && value <= 9, String(value)); // 10 - d: no error, another constant
  const inFrame = mutated(source, (p, r) => M.domDependentLiterals(p, r, { rate: 1, silent: true }), "m9b-x");
  assert.equal(runInFrame(inFrame.text), runInFrame(source));
  assert.throws(() => runInWorkerStub(inFrame.text), /TypeError/);
});

test("M9b and M9bs skip a wrapper that declares document; one seed makes one mutation; the baseline keeps 14 classes", () => {
  const declared = WRAPPED(`var document = {}; function f() { return 2; } g.out = [f()];`);
  assert.equal(mutated(declared, (p, r) => M.domDependentLiterals(p, r, { rate: 1 }), "m9b-d").edits, 0);
  const once = (seed) => mutated(DOM_SOURCE, (p, r) => M.domDependentLiterals(p, r, { silent: true, rate: 0.5 }), seed).text;
  assert.equal(once("same"), once("same"));
  assert.deepEqual(M.ENV_CLASSES, ["M9b", "M9bs", "M9c-nav", "M9c-loc", "M9c-mix"]);
  assert.ok(M.ENV_CLASSES.every((cls) => !M.CLASSES.includes(cls) && M.CLASS_NOTE[cls] && M.MUTATORS[cls]));
  assert.equal(M.CLASSES.length, 14);
});

// N5a (M9c): values a real browser on youtube.com gives and the worker's stubs or the page frame
// give differently, with no error. A YouTube-like window (cookies on, www.youtube.com, a DOM), the
// worker's stubs (own.solver.core.js environmentGlobals: cookieEnabled false, the test URL on
// www.youtube.com, a document without DOM methods) and the page-frame stub.
function runInYouTube(text) {
  const element = () => {
    const attributes = {};
    return {
      setAttribute: (name, value) => { attributes[name] = String(value); },
      getAttribute: (name) => (name in attributes ? attributes[name] : null),
      appendChild: (child) => child,
    };
  };
  const context = vm.createContext({ document: { createElement: element }, navigator: { cookieEnabled: true }, location: { hostname: "www.youtube.com" } });
  context.window = context;
  vm.runInContext(text, context, { timeout: 5000 });
  return JSON.stringify(context.result);
}

function runInWorkerStubs(text) {
  const context = vm.createContext({ document: { title: "" }, navigator: { cookieEnabled: false }, location: { hostname: "www.youtube.com" } });
  context.window = context;
  vm.runInContext(text, context, { timeout: 5000 });
  return JSON.stringify(context.result);
}

const ENV_SOURCE = WRAPPED(`function f(a) { return a * 3 + 7; } function h(s) { return s.slice(2, 5); } g.out = [f(2), h("abcdefgh")];`);
const m9c = (env, extra = {}) => mutated(ENV_SOURCE, (p, r) => M.environmentLiterals(p, r, { env, rate: 1, ...extra }), `m9c-${env}`);

test("M9c-nav: a real browser keeps the values; the worker's stub and the page frame (cookieEnabled false) give others, silently", () => {
  const after = m9c("nav");
  assert.equal(after.edits, 4); // 3, 7 in f; 2, 5 in h
  assert.match(after.text, /navigator\.cookieEnabled === true/);
  assert.equal(runInYouTube(after.text), runInYouTube(ENV_SOURCE));
  assert.notEqual(runInWorkerStubs(after.text), runInWorkerStubs(ENV_SOURCE));
  assert.notEqual(runInFrame(after.text), runInFrame(ENV_SOURCE));
  assert.throws(() => run(after.text), /ReferenceError/); // no navigator (ejs's bare context)
});

test("M9c-loc: a real browser and the worker's test URL keep the values; the page frame (appassets) gives others, silently", () => {
  const after = m9c("loc");
  assert.equal(after.edits, 4);
  assert.equal(runInYouTube(after.text), runInYouTube(ENV_SOURCE));
  assert.equal(runInWorkerStubs(after.text), runInWorkerStubs(ENV_SOURCE));
  assert.notEqual(runInFrame(after.text), runInFrame(ENV_SOURCE));
  assert.throws(() => run(after.text), /ReferenceError/);
});

test("M9c-mix: the worker has the DOM init error, the page frame none but other values; a real browser keeps them", () => {
  const after = m9c("mix");
  assert.equal(after.edits, 4);
  assert.equal(runInYouTube(after.text), runInYouTube(ENV_SOURCE));
  assert.throws(() => runInWorkerStubs(after.text), /TypeError/); // K's DOM calls: the init error
  assert.notEqual(runInFrame(after.text), runInFrame(ENV_SOURCE)); // no error, other numbers
  // After the init error (K undefined) the worker's values differ too, silently.
  const afterError = m9c("mix", { withoutDom: true });
  assert.notEqual(runInWorkerStubs(afterError.text), runInWorkerStubs(ENV_SOURCE));
  // A wrapper that declares what a class reads is left alone; the env name is checked.
  assert.equal(mutated(WRAPPED(`var navigator = {}; function f() { return 2; } g.out = [f()];`), (p, r) => M.environmentLiterals(p, r, { env: "nav", rate: 1 })).edits, 0);
  assert.throws(() => M.environmentLiterals(parse(ENV_SOURCE), M.rng("x"), { env: "other" }), /env must be/);
  assert.ok(["M9c-nav", "M9c-loc", "M9c-mix"].every((cls) => M.CLASS_NOTE[cls] && M.MUTATORS[cls] && !M.CLASSES.includes(cls)));
});
