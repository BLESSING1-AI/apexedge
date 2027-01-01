const assert = require("assert");
const universe = require("../lib/universe");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("universe has 20 symbols", function () {
  assert.strictEqual(universe.listSymbols().length, 21);
});
test("supports forex and gold", function () {
  assert.ok(universe.isSupported("EURUSD"));
  assert.ok(universe.isSupported("XAUUSD"));
  assert.ok(!universe.isSupported("FOO"));
});
test("plausible gold and fx", function () {
  assert.ok(universe.plausible("XAUUSD", 3500));
  assert.ok(!universe.plausible("XAUUSD", 12));
  assert.ok(universe.plausible("EURUSD", 1.08));
  assert.ok(!universe.plausible("EURUSD", 0));
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
