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
test("pre-release stays WAIT", function () {
  var s = rules.buildRuleSignal({ name: "CPI", currency: "USD", forecast: 2.5, previous: 2.4 });
  assert.strictEqual(s.phase, "PRE");
  assert.strictEqual(s.direction, "WAIT");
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
test("grok json parser strips fences", function () {
  var obj = grok.parseJson("```json\n{\"direction\":\"WAIT\"}\n```");
  assert.strictEqual(obj.direction, "WAIT");
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
