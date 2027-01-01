const assert = require("assert");
const manage = require("../lib/trade-manage");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("gold trade holds when CPI lean matches", function () {
  var rec = manage.recommend(
    { symbol: "XAUUSD", direction: "SELL", entry: 3600 },
    { name: "CPI", currency: "USD", forecast: 2.6, previous: 2.4, timestamp: Date.now() + 3600000 }
  );
  assert.strictEqual(rec.affects, true);
  assert.strictEqual(rec.eventDirection, "SELL");
  assert.strictEqual(rec.recommendation, "HOLD");
  assert.ok(/HOLD through CPI/.test(rec.headline));
});

test("gold trade protects when lean is against it", function () {
  var rec = manage.recommend(
    { symbol: "XAUUSD", direction: "BUY", entry: 3600 },
    { name: "CPI", currency: "USD", forecast: 2.6, previous: 2.4, timestamp: Date.now() + 3600000 }
  );
  assert.strictEqual(rec.recommendation, "PROTECT");
  assert.ok(/Protect before CPI/.test(rec.headline));
});

test("post-release exit when actual goes against the trade", function () {
  var rec = manage.recommend(
    { symbol: "XAUUSD", direction: "BUY", entry: 3600 },
    { name: "CPI", currency: "USD", forecast: 2.5, previous: 2.4, actual: 2.8, timestamp: Date.now() - 60000 }
  );
  assert.strictEqual(rec.recommendation, "EXIT");
});

test("ZAR pnl for gold", function () {
  var p = manage.pnlZar({ symbol: "XAUUSD", direction: "BUY", entry: 3600, lots: 0.01 }, 3610, { USDZAR: 18 });
  // 10 * 0.01 * 100 oz * 18 = 180
  assert.ok(Math.abs(p.zar - 180) < 0.01);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
