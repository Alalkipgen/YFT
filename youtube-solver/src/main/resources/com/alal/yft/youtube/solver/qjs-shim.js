// YFT qjs solver host, part 2 of 3: between the ejs lib and core, as the WebView worker does.
;var _ejsLib = (typeof lib === "object" && lib && lib.lib) ? lib.lib : lib;
var meriyah = _ejsLib.meriyah, astring = _ejsLib.astring;
var require = function (id) {
  if (id === "meriyah") return meriyah;
  if (id === "astring") return astring;
  throw new Error("Dynamic require of " + id + " is not supported");
};
