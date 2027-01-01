const assert = require("assert");
const strength = require("../lib/strength");
const reactions = require("../lib/reactions");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("USD strength rises when USD pairs rise and EURUSD falls", function () {
  var m = strength.meter({
    EURUSD: { ok: true, pct: -0.4 },
    GBPUSD: { ok: true, pct: -0.2 },
    USDJPY: { ok: true, pct: 0.5 },
    USDZAR: { ok: true, pct: 0.3 },
    USDCAD: { ok: true, pct: 0.1 },
    USDCHF: { ok: true, pct: 0.2 },
    AUDUSD: { ok: true, pct: -0.1 },
    NZDUSD: { ok: true, pct: -0.1 },
    XAUUSD: { ok: true, pct: -0.3 }
  });
  var usd = m.rows.filter(function (r) { return r.code === "USD"; })[0];
  var eur = m.rows.filter(function (r) { return r.code === "EUR"; })[0];
  assert.ok(usd.score > 0);
  assert.ok(eur.score < 0);
});

test("reaction measure uses surrounding H1 closes", function () {
  var t = 100000;
  var candles = [
    { time: t - 3600, close: 100 },
    { time: t, close: 101 },
    { time: t + 3600, close: 103 },
    { time: t + 14400, close: 102 }
  ];
  var m = reactions.measure(candles, t * 1000, "US30");
  assert.strictEqual(m.direction1h, "UP");
  assert.strictEqual(m.pips1h, 2);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
