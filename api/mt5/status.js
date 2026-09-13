/**
 * ApexEdge MT5 Gateway Status
 * Returns whether the execution gateway is configured and reachable.
 *
 * Required env (set on Vercel when gateway is ready):
 *   MT5_GATEWAY_URL   = https://your-vps-or-metaapi-endpoint
 *   MT5_GATEWAY_KEY   = secret shared with the gateway
 */

export default async function handler(req, res) {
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
      message: "Execution gateway is not configured. MT5 connection and trade execution are unavailable until a secure gateway is deployed.",
      connected: false,
      mode: "MONITOR"
    });
  }

  try {
    const r = await fetch(`${gatewayUrl.replace(/\/$/, "")}/status`, {
      headers: { "Authorization": `Bearer ${gatewayKey}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) throw new Error(`Gateway responded ${r.status}`);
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
}
