// YFT qjs solver host, part 3 of 3: reads one job from stdin, writes the solver's JSON to stdout.
;(function () {
  var reply;
  try {
    if (typeof jsc !== "function" && jsc && typeof jsc.default === "function") { jsc = jsc.default; }
    reply = JSON.stringify(jsc(JSON.parse(std.in.readAsString())));
  } catch (error) {
    var text = error && error.message ? error.message : String(error);
    reply = JSON.stringify({ type: "error", error: text.slice(0, 500) });
  }
  std.out.puts(reply);
  std.out.flush();
})();
