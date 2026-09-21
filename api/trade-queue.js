/**
 * ApexEdge trade queue — durable intents when MT5 gateway is offline
 */
var globalQueue = global.__apexTradeQueue || (global.__apexTradeQueue = []);

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      gatewayConfigured: !!(process.env.MT5_GATEWAY_URL && process.env.MT5_GATEWAY_KEY),
      queue: globalQueue.slice(0, 50),
      at: new Date().toISOString()
    });
  }

  if (req.method === "POST") {
    var body = req.body || {};
    if (!body.symbol || !body.direction || !body.lot) {
      return res.status(400).json({ ok: false, message: "symbol, direction, lot required" });
    }
    var item = {
      id: "q_" + Date.now(),
      createdAt: Date.now(),
      symbol: body.symbol,
      direction: body.direction,
      lot: body.lot,
      sl: body.sl,
      tp: body.tp,
      entry: body.entry,
      status: "QUEUED",
      source: body.source || "apexedge"
    };
    globalQueue.unshift(item);
    if (globalQueue.length > 100) globalQueue.length = 100;
    return res.status(200).json({
      ok: true,
      item: item,
      gatewayConfigured: !!(process.env.MT5_GATEWAY_URL && process.env.MT5_GATEWAY_KEY)
    });
  }

  return res.status(405).json({ error: "GET or POST" });
};
