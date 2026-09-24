/**
 * GET /api/push/vapid-public
 * Returns only the public VAPID key (safe for frontend).
 */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (req.method !== "GET") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }
  const key = process.env.VAPID_PUBLIC_KEY || "";
  if (!key) {
    res.status(503).json({
      ok: false,
      error: "VAPID_PUBLIC_KEY not configured",
      configured: false
    });
    return;
  }
  res.status(200).json({
    ok: true,
    configured: true,
    publicKey: key,
    subject: process.env.VAPID_SUBJECT || "mailto:admin@apexedge.app"
  });
};
