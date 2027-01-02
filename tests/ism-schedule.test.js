const assert = require("assert");
const ism = require("../lib/ism-schedule");
const feed = require("../lib/calendar-feed");
const briefing = require("../lib/handlers/briefing");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

function iso(kind, year, month) {
  return ism.scheduledEvent(year, month, kind).time;
}

test("January 2027 ISM dates follow the New Year holiday shift", function () {
  assert.strictEqual(iso("manufacturing", 2027, 1), "2027-01-05T15:00:00.000Z");
  assert.strictEqual(iso("services", 2027, 1), "2027-01-07T15:00:00.000Z");
});

test("weekend month starts move to the next business day", function () {
  assert.strictEqual(iso("manufacturing", 2027, 5), "2027-05-03T14:00:00.000Z");
  assert.strictEqual(iso("services", 2027, 5), "2027-05-05T14:00:00.000Z");
});

test("July 2027 services skips the observed Independence Day holiday", function () {
  assert.strictEqual(ism.isBusinessDay(2027, 7, 5), false);
  assert.strictEqual(iso("manufacturing", 2027, 7), "2027-07-01T14:00:00.000Z");
  assert.strictEqual(iso("services", 2027, 7), "2027-07-06T14:00:00.000Z");
});

test("10:00 New York converts across DST", function () {
  assert.strictEqual(new Date(ism.zonedTimeToUtcMs(2027, 1, 5, 10, 0, "America/New_York")).toISOString(), "2027-01-05T15:00:00.000Z");
  assert.strictEqual(new Date(ism.zonedTimeToUtcMs(2027, 7, 1, 10, 0, "America/New_York")).toISOString(), "2027-07-01T14:00:00.000Z");
  assert.strictEqual(new Date(ism.zonedTimeToUtcMs(2027, 12, 1, 10, 0, "America/New_York")).toISOString(), "2027-12-01T15:00:00.000Z");
});

test("scheduled ISM events are high-impact USD with the last known previous print", function () {
  var mfg = feed.normalize(ism.scheduledEvent(2027, 1, "manufacturing"));
  var svc = feed.normalize(ism.scheduledEvent(2027, 1, "services"));
  assert.strictEqual(feed.isDeskEvent(mfg, false), true);
  assert.strictEqual(feed.isDeskEvent(svc, false), true);
  assert.strictEqual(mfg.importance, "HIGH");
  assert.strictEqual(mfg.previous, 55.4);
  assert.strictEqual(svc.previous, 55.8);
});

test("dedupes a later Forex Factory or biquote ISM print and keeps forecast", function () {
  var scheduled = [
    feed.normalize(ism.scheduledEvent(2027, 1, "manufacturing")),
    feed.normalize(ism.scheduledEvent(2027, 1, "services"))
  ];
  var live = [
    feed.normalize({
      name: "ISM Manufacturing PMI",
      currency: "USD",
      country: "US",
      importance: "HIGH",
      time: "2027-01-05T15:00:00.000Z",
      forecast: 55.1,
      previous: 55.4,
      source: "forexfactory"
    })
  ];
  var merged = ism.mergeInto(live, scheduled);
  var manufacturing = merged.filter(function (e) { return ism.familyOf(e.name) === "manufacturing"; });
  var services = merged.filter(function (e) { return ism.familyOf(e.name) === "services"; });
  assert.strictEqual(manufacturing.length, 1);
  assert.strictEqual(services.length, 1);
  assert.strictEqual(manufacturing[0].forecast, 55.1);
  assert.strictEqual(manufacturing[0].source, "forexfactory");
  assert.strictEqual(services[0].source, "ism-schedule");
});

test("briefing lists both January ISM releases in SAST", function () {
  var brief = briefing.ruleBrief({}, [
    feed.normalize(ism.scheduledEvent(2027, 1, "manufacturing")),
    feed.normalize(ism.scheduledEvent(2027, 1, "services"))
  ]);
  assert.strictEqual(brief.events.length, 2);
  assert.ok(brief.events[0].indexOf("ISM Manufacturing PMI") !== -1);
  assert.ok(brief.events[0].indexOf("17:00 SAST") !== -1);
  assert.ok(brief.events[1].indexOf("ISM Services PMI") !== -1);
  assert.ok(brief.events[1].indexOf("17:00 SAST") !== -1);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
