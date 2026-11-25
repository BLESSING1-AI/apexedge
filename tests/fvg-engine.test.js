/**
 * Unit tests for Gold FVG engine — run: node tests/fvg-engine.test.js
 */
const assert = require("assert");
const eng = require("../api/_fvg-engine.js");

function bar(o, h, l, c, t) {
  return { o: o, h: h, l: l, c: c, t: t || null, time: t || null };
}
function makeTrend(n, start, step) {
  var bars = [], p = start;
  for (var i = 0; i < n; i++) {
    var o = p, c = p + step;
    var h = Math.max(o, c) + Math.abs(step) * 0.3;
    var l = Math.min(o, c) - Math.abs(step) * 0.3;
    bars.push(bar(o, h, l, c, 1000 + i * 60));
    p = c;
  }
  return bars;
}
var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}
test("detect bullish FVG", function () {
  var bars = [];
  for (var i = 0; i < 20; i++) bars.push(bar(98, 99, 97, 98));
  bars.push(bar(99, 100, 98, 99.5));
  bars.push(bar(99.5, 105, 99, 104));
  bars.push(bar(104, 106, 102, 105));
  var atr = eng.atr(bars, 14) || 2;
  var fvgs = eng.detectFvgs(bars, atr, "M15");
  var bull = fvgs.filter(function (f) { return f.dir === "BUY"; });
  assert.ok(bull.length >= 1, "expected bullish FVG");
});
test("scoreSetup bounds", function () {
  var s = eng.scoreSetup({ dir: "BUY", htfBias: "BULLISH", sweeps: [{ side: "SELL_SIDE" }], bos: { type: "BOS_UP" }, choch: null, fvg: { status: "UNTOUCHED", displacement: 1.2, mitigationPct: 10 }, ifvg: null, ceTouch: true, obConfluence: true, pdZone: "DISCOUNT", rsi: 55, rr: 2.5 });
  assert.ok(s.score >= 0 && s.score <= 100);
});
test("analyzeGold insufficient", function () {
  var r = eng.analyzeGold({ M15: [], H1: [] });
  assert.strictEqual(r.ok, false);
});
test("analyzeGold synthetic", function () {
  var m15 = makeTrend(80, 3400, 0.4);
  var i = m15.length - 3;
  m15[i] = bar(3430, 3431, 3429, 3430);
  m15[i + 1] = bar(3430, 3440, 3429.5, 3439);
  m15[i + 2] = bar(3439, 3441, 3433, 3435);
  var r = eng.analyzeGold({ M15: m15, H1: makeTrend(50, 3380, 1.2), H4: makeTrend(40, 3300, 3), M5: m15, D1: makeTrend(40, 3300, 3) });
  assert.strictEqual(r.ok, true);
  assert.ok(r.price > 0);
});
console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
