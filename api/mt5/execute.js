/**
 * ApexEdge — SIGNAL ONLY
 * MT5 trade execution is permanently disabled.
 * This endpoint will never place or forward an order.
 */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();

  return res.status(403).json({
    ok: false,
    status: "EXECUTION_DISABLED",
    code: "SIGNAL_ONLY",
    message: "ApexEdge is a signal and analysis platform only. Broker trade execution is permanently disabled. No order was sent."
  });
};
