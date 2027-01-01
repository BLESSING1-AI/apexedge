const assert = require("assert");
const strategy = require("../lib/aether-strategy");

function trend(n, start, step) {
  var bars = [], p = start;
  for (var i = 0; i < n; i++) {
    var o = p, c = p + step;
    bars.push({
      time: 1700000000 + i * 3600,
      open: o,
      high: Math.max(o, c) + Math.abs(step) * 0.4,
      low: Math.min(o, c) - Math.abs(step) * 0.4,
      close: c
    });
    p = c;
  }
  return bars;
}

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("unsupported symbol", function () {
  var r = strategy.analyze({ symbol: "FOO", h4Candles: [], h1Candles: [], m15Candles: [] });
  assert.strictEqual(r.decision, "NO_TRADE");
  assert.strictEqual(r.reason, "UNSUPPORTED_INSTRUMENT");
});
test("insufficient history", function () {
  var r = strategy.analyze({ symbol: "EURUSD", h4Candles: trend(10, 1.1, 0.001), h1Candles: [], m15Candles: [] });
  assert.strictEqual(r.reason, "INSUFFICIENT_HISTORY");
});
test("full history returns a decision", function () {
  var r = strategy.analyze({
    symbol: "XAUUSD",
    h4Candles: trend(80, 3300, 3),
    h1Candles: trend(80, 3400, 1.2),
    m15Candles: trend(80, 3500, 0.4)
  });
  assert.ok(r.decision === "BUY" || r.decision === "SELL" || r.decision === "NO_TRADE");
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
