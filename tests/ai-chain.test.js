const assert = require("assert");
const ai = require("../lib/ai");
const life = require("../lib/news-lifecycle");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("provider labels", function () {
  assert.strictEqual(ai.providerLabel("gemini"), "Gemini");
  assert.strictEqual(ai.providerLabel("groq"), "Groq");
  assert.strictEqual(ai.providerLabel("rules"), "Rules");
});

test("auth and quota errors fall through", function () {
  var err = new Error("Incorrect API key provided");
  err.status = 401;
  assert.strictEqual(ai.shouldFallThrough(err), true);
  var quota = new Error("quota exceeded");
  quota.status = 429;
  assert.strictEqual(ai.shouldFallThrough(quota), true);
});

test("lifecycle headline names Gemini", function () {
  var event = { name: "CPI", timestamp: Date.now() + 3600000, forecast: 3, previous: 2 };
  var signal = life.applyStage({ source: "gemini", direction: "SELL", primary: "XAUUSD" }, event, {});
  assert.ok(String(signal.headline).indexOf("Gemini") !== -1);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
