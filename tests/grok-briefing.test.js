const assert = require("assert");
const grok = require("../lib/grok");
const briefing = require("../lib/handlers/briefing");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("cleanKey strips quotes and a Bearer prefix", function () {
  assert.strictEqual(grok.cleanKey('  "Bearer xai-test"  '), "xai-test");
});

test("pickModel keeps grok-4.7 when the model list includes it", function () {
  assert.strictEqual(grok.pickModel(["grok-4.7", "grok-imagine-image"], "grok-4.7"), "grok-4.7");
});

test("pickModel falls back to a text grok model", function () {
  assert.strictEqual(grok.pickModel(["grok-4.5", "grok-imagine-image"], "missing"), "grok-4.5");
});

test("publicError redacts the configured key", function () {
  process.env.XAI_API_KEY = "xai-secret-value";
  var msg = grok.publicError(new Error("bad key xai-secret-value"));
  assert.ok(msg.indexOf("xai-secret-value") === -1);
  assert.ok(msg.indexOf("[redacted]") !== -1);
  delete process.env.XAI_API_KEY;
});

test("rule briefing uses live quote prices", function () {
  var brief = briefing.ruleBrief({
    XAUUSD: { ok: true, price: 3577.6, pct: 1.56 },
    EURUSD: { ok: true, price: 1.0544, pct: 0.04 }
  }, []);
  assert.ok(brief.bias[0].indexOf("3577.6") !== -1);
  assert.ok(brief.bias[1].indexOf("1.0544") !== -1);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
