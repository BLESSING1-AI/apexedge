const assert = require("assert");
const rules = require("../lib/news-rules");
const feed = require("../lib/calendar-feed");
const grok = require("../lib/grok");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("classifies NFP and CPI", function () {
  assert.strictEqual(rules.classify("Nonfarm Payrolls"), "NFP");
  assert.strictEqual(rules.classify("Core CPI m/m"), "CORE_CPI");
  assert.strictEqual(rules.classify("FOMC Rate Decision"), "FOMC");
});
test("pre-release uses forecast vs previous lean", function () {
  var s = rules.buildRuleSignal({ name: "CPI", currency: "USD", forecast: 2.5, previous: 2.4 });
  assert.strictEqual(s.phase, "PRE");
  assert.strictEqual(s.direction, "SELL");
  assert.ok(s.instruments.indexOf("XAUUSD") >= 0);
});
test("hot CPI is USD bullish for gold", function () {
  var s = rules.buildRuleSignal({ name: "CPI", currency: "USD", forecast: 2.5, previous: 2.4, actual: 2.8 });
  assert.strictEqual(s.phase, "POST");
  assert.strictEqual(s.usdBias, "USD_BULL");
  assert.strictEqual(s.direction, "SELL");
});
test("calendar normalize and high filter", function () {
  var e = feed.normalize({ title: "Nonfarm Payrolls", country: "USD", date: "2027-01-08T13:30:00.000Z", impact: "High", forecast: "180K" });
  assert.ok(e.timestamp > 0);
  assert.ok(feed.isHigh(e));
});
test("lifecycle stages and confirmation window", function () {
  var life = require("../lib/news-lifecycle");
  var ts = Date.parse("2027-01-08T13:30:00.000Z");
  var event = { timestamp: ts, name: "NFP", actual: null };
  assert.strictEqual(life.stageFor(event, ts - 30 * 3600000, false), "SCHEDULED");
  assert.strictEqual(life.stageFor(event, ts - 20 * 3600000, false), "INITIAL");
  assert.strictEqual(life.refreshIntervalMs(event, ts - 20 * 3600000), 60 * 60 * 1000);
  assert.strictEqual(life.refreshIntervalMs(event, ts - 2 * 3600000), 15 * 60 * 1000);
  assert.strictEqual(life.stageFor(event, ts - 3 * 60000, true), "CONFIRMED");
  var sig = life.applyStage(
    { source: "rules", primary: "XAUUSD", direction: "SELL", postReleaseBias: "SELL" },
    event,
    { now: ts - 3 * 60000, hasHistory: true, previousDirection: "BUY", price: 3600 }
  );
  assert.strictEqual(sig.stage, "CONFIRMED");
  assert.ok(/CONFIRMED: ENTER SELL XAUUSD/.test(sig.headline));
  assert.ok(sig.sl > sig.entry);
  var flip = life.applyStage(
    { source: "rules", primary: "XAUUSD", direction: "SELL" },
    event,
    { now: ts - 6 * 3600000, hasHistory: true, previousDirection: "BUY", price: 3600 }
  );
  assert.strictEqual(flip.directionChanged, true);
  assert.strictEqual(flip.changeLabel, "Direction changed: BUY -> SELL");
  assert.strictEqual(life.postAction("SELL", "SELL"), "HOLD");
  assert.strictEqual(life.postAction("SELL", "BUY"), "EXIT");
});
test("grok json parser strips fences", function () {
  var obj = grok.parseJson("```json\n{\"direction\":\"WAIT\"}\n```");
  assert.strictEqual(obj.direction, "WAIT");
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
