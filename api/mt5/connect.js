/**
 * ApexEdge MT5 Connect — proxies to gateway. Never logs password.
 */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const gatewayUrl = process.env.MT5_GATEWAY_URL;
  const gatewayKey = process.env.MT5_GATEWAY_KEY;
  if (!gatewayUrl || !gatewayKey) {
    return res.status(503).json({
      ok: false,
      status: "GATEWAY_NOT_CONFIGURED",
      message: "Execution gateway is not configured. Set MT5_GATEWAY_URL + MT5_GATEWAY_KEY when ready."
    });
  }

  try {
    const body = req.body || {};
    const login = body.login;
    const server = body.server;
    const password = body.password;
    const accountType = body.accountType || "demo";
    if (!login || !server || !password) {
      return res.status(400).json({ ok: false, message: "login, server and password are required" });
    }

    const r = await fetch(String(gatewayUrl).replace(/\/$/, "") + "/connect", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + gatewayKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ login: login, server: server, password: password, accountType: accountType })
    });
    const data = await r.json();
    if (!r.ok) {
      return res.status(r.status).json({
        ok: false,
        status: "ERROR",
        message: (data && (data.message || data.error)) || "Connection failed"
      });
    }
    return res.status(200).json({
      ok: true,
      status: data.connected ? "CONNECTED" : "DISCONNECTED",
      connected: !!data.connected,
      account: data.account || null,
      message: data.message || "Connection request processed"
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      status: "ERROR",
      message: "Gateway error: " + (err.message || "unknown")
    });
  }
};
