/** ApexEdge — SIGNAL ONLY. TradeMux status always reports execution disabled. */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  return res.status(200).json({
    ok: false,
    connected: false,
    status: "EXECUTION_DISABLED",
    code: "SIGNAL_ONLY",
    message: "ApexEdge is a signal and analysis platform only. Broker execution is permanently disabled."
  });
};
