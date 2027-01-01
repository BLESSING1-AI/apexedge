const assert = require("assert");
const market = require("../lib/market-data");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("aggregate H1 bars into H4", function () {
  var bars = [];
  for (var i = 0; i < 8; i++) {
    bars.push({ time: i * 3600, open: 10 + i, high: 12 + i, low: 9 + i, close: 11 + i });
  }
  var h4 = market.aggregateBars(bars, 14400);
  assert.strictEqual(h4.length, 2);
  assert.strictEqual(h4[0].open, 10);
  assert.strictEqual(h4[0].close, 14);
  assert.strictEqual(h4[0].high, 15);
});
test("toFvgBars maps OHLC", function () {
  var out = market.toFvgBars([{ time: 100, open: 1, high: 2, low: 0.5, close: 1.5 }]);
  assert.strictEqual(out[0].o, 1);
  assert.strictEqual(out[0].c, 1.5);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
