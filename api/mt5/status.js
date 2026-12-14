/** ApexEdge — SIGNAL ONLY. Execution gateway status is always disabled. */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();
  return res.status(200).json({
    status: "EXECUTION_DISABLED",
    connected: false,
    mode: "SIGNAL_ONLY",
    message: "ApexEdge is a signal and analysis platform only. Broker execution is permanently disabled."
  });
};
