/**
 * ApexEdge MT5 Connect
 * Forwards connection request to the secure gateway.
 * NEVER stores or logs the password.
 */

export default async function handler(req, res) {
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
      message: "Execution gateway is not configured. Deploy a secure MT5 gateway (VPS + EA or MetaAPI) and set MT5_GATEWAY_URL + MT5_GATEWAY_KEY."
    });
  }

  try {
    const { login, server, password, accountType } = req.body || {};
    if (!login || !server || !password) {
      return res.status(400).json({ ok: false, message: "login, server and password are required" });
    }

    const r = await fetch(`${gatewayUrl.replace(/\/$/, "")}/connect`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${gatewayKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ login, server, password, accountType: accountType || "demo" }),
      signal: AbortSignal.timeout(20000)
    });

    const data = await r.json();
    if (!r.ok) {
      return res.status(r.status).json({
        ok: false,
        status: "ERROR",
        message: data.message || data.error || "Connection failed"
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
}
