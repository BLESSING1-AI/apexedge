const assert = require("assert");
const router = require("../api/[...path].js");

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS", name); }
  catch (e) { failed++; console.error("FAIL", name, e.message); }
}

test("routeKey from catch-all query array", function () {
  assert.strictEqual(router.routeKey({ query: { path: ["mt5", "status"] }, url: "/api/mt5/status" }), "mt5/status");
});
test("routeKey from url fallback", function () {
  assert.strictEqual(router.routeKey({ query: {}, url: "/api/price?symbol=XAUUSD" }), "price");
});
test("known public routes are registered", function () {
  ["price", "ohlc", "chart-analysis", "aether-scan", "calendar", "news", "grok", "briefing", "reactions", "strength"].forEach(function (k) {
    assert.ok(router.ROUTES[k], "missing route " + k);
  });
  assert.strictEqual(Object.keys(router.ROUTES).length, 10);
});

console.log("\nResult:", passed, "passed,", failed, "failed");
process.exit(failed ? 1 : 0);
