/** ApexEdge — SIGNAL ONLY. Broker positions access disabled. */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();
  return res.status(403).json({
    ok: false,
    status: "EXECUTION_DISABLED",
    code: "SIGNAL_ONLY",
    message: "ApexEdge is signal-only. Broker position access is permanently disabled."
  });
};
