/**
 * ApexEdge MT5 Account Info
 * Proxies live account data from the gateway.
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
    return res.status(503).json({
      ok: false,
      status: "GATEWAY_NOT_CONFIGURED",
      message: "Execution gateway is not configured."
    });
  }

  try {
    const r = await fetch(`${gatewayUrl.replace(/\/$/, "")}/account`, {
      headers: { "Authorization": `Bearer ${gatewayKey}` },
      signal: AbortSignal.timeout(10000)
    });
    const data = await r.json();
    if (!r.ok) {
      return res.status(r.status).json({ ok: false, message: data.message || "Failed to fetch account" });
    }
    return res.status(200).json({ ok: true, ...data });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || "Gateway error" });
  }
}
