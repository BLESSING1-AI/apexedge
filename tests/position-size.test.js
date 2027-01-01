const assert = require("assert");
const ps = require("../lib/position-size");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

var fx = { USDZAR: 18, USDJPY: 150, USDCAD: 1.36, USDCHF: 0.88, EURUSD: 1.08, GBPUSD: 1.27 };

test("gold lots from ZAR risk", function () {
  var r = ps.calculate({
    symbol: "XAUUSD",
    balance: 10000,
    riskPct: 0.25,
    entry: 3600,
    sl: 3580,
    tp: 3640,
    fx: fx
  });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.riskZar, 25);
  // $20 stop * 100 oz * 18 ZAR = R 36000 per lot → 25/36000 lots
  assert.ok(Math.abs(r.lots - 0.0007) < 0.00005);
  assert.strictEqual(r.rr, 2);
});
test("rejects missing USDZAR", function () {
  var r = ps.calculate({ symbol: "EURUSD", balance: 10000, riskPct: 1, entry: 1.1, sl: 1.09, fx: {} });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, "USDZAR_UNAVAILABLE");
});
test("rejects equal entry and SL", function () {
  var r = ps.calculate({ symbol: "BTCUSD", balance: 10000, riskPct: 1, entry: 100, sl: 100, fx: fx });
  assert.strictEqual(r.ok, false);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
