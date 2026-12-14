/**
 * ApexEdge — SIGNAL ONLY
 * MT5 broker connection is permanently disabled.
 * No credentials are accepted or forwarded.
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
    message: "ApexEdge is a signal and analysis platform only. Broker connections and trade execution are permanently disabled."
  });
};
