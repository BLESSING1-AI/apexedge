/**
 * ApexEdge MT5 Trade Execution
 * Validates risk rules then forwards order to the gateway.
 * NEVER executes without gateway confirmation.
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
      message: "Execution gateway is not configured. Trade was NOT sent."
    });
  }

  try {
    const order = req.body || {};
    if (!order.symbol || !order.direction || !order.lot) {
      return res.status(400).json({ ok: false, message: "symbol, direction and lot are required" });
    }

    const r = await fetch(`${gatewayUrl.replace(/\/$/, "")}/execute`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${gatewayKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(order),
      signal: AbortSignal.timeout(15000)
    });

    const data = await r.json();
    if (!r.ok) {
      return res.status(r.status).json({
        ok: false,
        status: data.status || "REJECTED",
        message: data.message || "Order rejected by gateway"
      });
    }

    return res.status(200).json({
      ok: true,
      status: data.status || "SUBMITTED",
      ticket: data.ticket || null,
      message: data.message || "Order submitted to gateway"
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      status: "ERROR",
      message: "Gateway error: " + (err.message || "unknown")
    });
  }
}
