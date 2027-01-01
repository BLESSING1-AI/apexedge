const assert = require("assert");
const sessions = require("../lib/sessions");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("SAST snapshot has four sessions", function () {
  var snap = sessions.snapshot(new Date("2027-01-05T12:00:00.000Z"));
  assert.strictEqual(snap.sessions.length, 4);
  assert.ok(snap.sast);
  assert.ok(snap.sastDate);
});
test("London is open at 10:00 UTC in January", function () {
  var snap = sessions.snapshot(new Date("2027-01-05T10:00:00.000Z"));
  var london = snap.sessions.filter(function (s) { return s.id === "london"; })[0];
  assert.strictEqual(london.open, true);
});
test("weekend FX close on Saturday", function () {
  assert.strictEqual(sessions.isWeekendClosed(new Date("2027-01-02T12:00:00.000Z")), true);
});
test("weekday is not weekend close", function () {
  assert.strictEqual(sessions.isWeekendClosed(new Date("2027-01-05T12:00:00.000Z")), false);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
