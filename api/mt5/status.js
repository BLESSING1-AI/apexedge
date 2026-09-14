/** ApexEdge MT5 Gateway Status */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const gatewayUrl = process.env.MT5_GATEWAY_URL;
  const gatewayKey = process.env.MT5_GATEWAY_KEY;
  if (!gatewayUrl || !gatewayKey) {
    return res.status(200).json({
      status: "GATEWAY_NOT_CONFIGURED",
      message: "Execution gateway is not configured.",
      connected: false,
      mode: "MONITOR"
    });
  }
  try {
    const r = await fetch(String(gatewayUrl).replace(/\/$/, "") + "/status", {
      headers: { Authorization: "Bearer " + gatewayKey }
    });
    if (!r.ok) throw new Error("Gateway responded " + r.status);
    const data = await r.json();
    return res.status(200).json({
      status: data.connected ? "CONNECTED" : "DISCONNECTED",
      connected: !!data.connected,
      mode: data.mode || "MONITOR",
      account: data.account || null,
      message: data.message || null
    });
  } catch (err) {
    return res.status(200).json({
      status: "ERROR",
      connected: false,
      mode: "MONITOR",
      message: "Gateway unreachable: " + (err.message || "unknown error")
    });
  }
};
