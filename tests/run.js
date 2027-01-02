/**
 * ApexEdge unit tests — run: npm test
 */
const { spawnSync } = require("child_process");
const path = require("path");

const files = [
  "tests/universe.test.js",
  "tests/sessions.test.js",
  "tests/position-size.test.js",
  "tests/market-data.test.js",
  "tests/strategy.test.js",
  "tests/hobby-functions.test.js",
  "tests/api-router.test.js",
  "tests/news-rules.test.js",
  "tests/trade-manage.test.js",
  "tests/trader-tools.test.js",
  "tests/grok-briefing.test.js",
  "tests/ai-chain.test.js",
  "tests/usd-calendar.test.js",
  "tests/ism-schedule.test.js"
];

let failed = 0;
for (const file of files) {
  const r = spawnSync(process.execPath, [path.join(__dirname, "..", file)], { stdio: "inherit" });
  if (r.status) failed++;
}
process.exit(failed ? 1 : 0);
