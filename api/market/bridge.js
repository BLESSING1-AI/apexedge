/**
 * ApexEdge Live Market Bridge endpoint
 *
 * POST /api/market/bridge  — push tick(s) from Chrome extension (auth required)
 * GET  /api/market/bridge  — read latest bridge ticks + freshness
 *
 * Env:
 *   BRIDGE_TOKEN or APEXEDGE_BRIDGE_TOKEN  (required for POST)
 *   BRIDGE_STALE_MS                        (default 2000)
 *   UPSTASH_REDIS_REST_URL + TOKEN         (optional durable store)
 */

const store = require("../../lib/market-store");

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Bridge-Token"
  );
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method === "GET") {
    var ticks = await store.getAllTicks();
    var stats = store.getStats();
    return res.status(200).json({
      ok: true,
      engine: "ApexEdge Live Market Bridge",
      mode: "PERSONAL_BRIDGE",
      at: new Date().toISOString(),
      stale_ms: stats.stale_ms,
      stats: {
        accepted: stats.accepted,
        rejected: stats.rejected,
        lastError: stats.lastError,
        lastRejectReason: stats.lastRejectReason
      },
      ticks: ticks
    });
  }

  if (req.method === "POST") {
    var auth = store.authBridge(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.reason });
    }

    var body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch (e) {
        return res.status(400).json({ ok: false, error: "invalid JSON" });
      }
    }
    if (!body) {
      return res.status(400).json({ ok: false, error: "empty body" });
    }

    var list = Array.isArray(body.ticks)
      ? body.ticks
      : body.type === "market_tick" || body.symbol
        ? [body]
        : null;

    if (!list || !list.length) {
      return res.status(400).json({
        ok: false,
        error: "expected market_tick or { ticks: [...] }"
      });
    }

    var results = [];
    for (var i = 0; i < list.length; i++) {
      var r = await store.putTick(list[i]);
      results.push(r);
    }

    var accepted = results.filter(function (x) {
      return x.ok;
    }).length;

    return res.status(200).json({
      ok: accepted > 0,
      accepted: accepted,
      rejected: results.length - accepted,
      results: results,
      stats: store.getStats()
    });
  }

  return res.status(405).json({ ok: false, error: "GET or POST only" });
};
