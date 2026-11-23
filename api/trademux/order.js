const { tmFetch } = require("./_client");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body || "{}"); } catch (e) { body = {}; }
  }
  body = body || {};

  if (body.confirm !== true) {
    return res.status(400).json({ ok: false, error: "confirm:true required. Orders are never placed without explicit confirmation." });
  }

  const side = String(body.side || "").toLowerCase();
  const symbol = String(body.symbol || "").toUpperCase().trim();
  const volume = parseFloat(body.volume);
  if (side !== "buy" && side !== "sell") return res.status(400).json({ ok: false, error: "side must be buy or sell" });
  if (!symbol) return res.status(400).json({ ok: false, error: "symbol required" });
  if (!(volume > 0) || volume > 10) return res.status(400).json({ ok: false, error: "volume must be > 0 and <= 10 lots (safety cap)" });

  const payload = {
    symbol,
    volume,
    sl: body.sl != null && body.sl !== "" ? parseFloat(body.sl) : undefined,
    tp: body.tp != null && body.tp !== "" ? parseFloat(body.tp) : undefined,
    comment: body.comment || "ApexEdge"
  };

  try {
    const methodPaths = side === "buy"
      ? ["/v1/orders/buy_market", "/orders/buy_market", "/mt/buy_market", "/v1/mt/buy_market"]
      : ["/v1/orders/sell_market", "/orders/sell_market", "/mt/sell_market", "/v1/mt/sell_market"];

    let data = null;
    let lastErr = null;
    for (const p of methodPaths) {
      try {
        data = await tmFetch(p, { method: "POST", body: payload });
        break;
      } catch (e) {
        lastErr = e;
      }
    }

    if (!data) {
      try {
        data = await tmFetch("/v1/orders", {
          method: "POST",
          body: Object.assign({ side: side, type: "market" }, payload)
        });
      } catch (e) {
        lastErr = e;
      }
    }

    if (!data) {
      return res.status(502).json({
        ok: false,
        error: (lastErr && lastErr.message) || "Order failed",
        detail: lastErr && lastErr.data,
        note: "Confirm TRADE_MUX_BASE_URL and that MT EA / OANDA is linked in https://console.trademux.io/"
      });
    }

    return res.status(200).json({ ok: true, order: data });
  } catch (err) {
    return res.status(err.status || 500).json({ ok: false, error: err.message, detail: err.data });
  }
};
