const assert = require("assert");
const ai = require("../lib/ai");
const clock = require("../lib/timeout");
const life = require("../lib/news-lifecycle");

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

(async function () {
  await test("provider labels", function () {
    assert.strictEqual(ai.providerLabel("gemini"), "Gemini");
    assert.strictEqual(ai.providerLabel("groq"), "Groq");
    assert.strictEqual(ai.providerLabel("rules"), "Rules");
  });
  await test("auth and quota errors fall through", function () {
    var err = new Error("Incorrect API key provided");
    err.status = 401;
    assert.strictEqual(ai.shouldFallThrough(err), true);
    var quota = new Error("quota exceeded");
    quota.status = 429;
    assert.strictEqual(ai.shouldFallThrough(quota), true);
  });
  await test("withTimeout rejects a slow promise", async function () {
    var timedOut = false;
    try {
      await clock.withTimeout(new Promise(function () {}), 20, "AI request timed out");
    } catch (e) {
      timedOut = /timed out/.test(e.message);
    }
    assert.ok(timedOut);
  });
  await test("lifecycle headline names Gemini", function () {
    var event = { name: "CPI", timestamp: Date.now() + 3600000, forecast: 3, previous: 2 };
    var signal = life.applyStage({ source: "gemini", direction: "SELL", primary: "XAUUSD" }, event, {});
    assert.ok(String(signal.headline).indexOf("Gemini") !== -1);
  });
  console.log("\nResult:", passed, "passed,", failed, "failed");
  process.exit(failed ? 1 : 0);
})();
