/**
 * ApexEdge AETHER X — Signal query API
 * GET /api/signals?symbol=XAUUSD|BTCUSD|ALL&status=ACTIVE|ALL
 * GET /api/signals?id=sig_xxx
 * SIGNAL-ONLY.
 */
var signalStore = require("../lib/signal-store");

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });

  try {
    var q = req.query || {};
    if (q.id) {
      var one = await signalStore.getSignal(String(q.id));
      if (!one) return res.status(404).json({ ok: false, error: "NOT_FOUND" });
      return res.status(200).json({ ok: true, signal: one, signalOnly: true });
    }

    var symbol = String(q.symbol || "ALL").toUpperCase();
    var status = String(q.status || "ACTIVE").toUpperCase();
    var symbols = symbol === "ALL" ? ["XAUUSD", "BTCUSD"] : [symbol];
    if (symbol !== "ALL" && symbol !== "XAUUSD" && symbol !== "BTCUSD") {
      return res.status(400).json({ ok: false, error: "symbol must be XAUUSD, BTCUSD, or ALL" });
    }

    var all = [];
    for (var i = 0; i < symbols.length; i++) {
      var list =
        status === "ACTIVE"
          ? await signalStore.listActive(symbols[i])
          : await signalStore.listHistory(symbols[i], 50);
      all = all.concat(list);
    }
    all.sort(function (a, b) {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return res.status(200).json({
      ok: true,
      count: all.length,
      signals: all,
      signalOnly: true
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
};
