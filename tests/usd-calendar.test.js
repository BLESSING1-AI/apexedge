const assert = require("assert");
const feed = require("../lib/calendar-feed");
const briefing = require("../lib/handlers/briefing");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("keeps high-impact USD and drops EUR CPI", function () {
  assert.strictEqual(feed.isDeskEvent({ name: "CPI y/y", currency: "USD", country: "US", importance: "HIGH" }, false), true);
  assert.strictEqual(feed.isDeskEvent({ name: "CPI y/y", currency: "EUR", country: "EU", importance: "HIGH" }, false), false);
  assert.strictEqual(feed.isDeskEvent({ name: "Nonfarm Payrolls", currency: "USD", importance: "HIGH" }, false), true);
});

test("hides medium USD unless the toggle is on", function () {
  var ev = { name: "Existing Home Sales", currency: "USD", importance: "MEDIUM" };
  assert.strictEqual(feed.isDeskEvent(ev, false), false);
  assert.strictEqual(feed.isDeskEvent(ev, true), true);
});

test("briefing events include exact SAST time and drop non-USD", function () {
  var brief = briefing.ruleBrief({}, [
    { name: "CPI y/y", currency: "EUR", importance: "HIGH", timestamp: Date.parse("2027-01-06T10:00:00.000Z") },
    { name: "Nonfarm Payrolls", currency: "USD", importance: "HIGH", timestamp: Date.parse("2027-01-08T13:30:00.000Z") }
  ]);
  assert.strictEqual(brief.events.length, 1);
  assert.ok(brief.events[0].indexOf("Nonfarm Payrolls") !== -1);
  assert.ok(/SAST/.test(brief.events[0]));
  assert.ok(brief.events[0].indexOf("15:30") !== -1);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
