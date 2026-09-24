/**
 * POST /api/push/subscribe
 * Body: { subscription, prefs?, device? }
 */
const store = require("./_store");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const sub = body.subscription;
    if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
      res.status(400).json({ ok: false, error: "Invalid subscription" });
      return;
    }

    const meta = {
      prefs: body.prefs || {},
      device: body.device || "unknown",
      userAgent: (req.headers && req.headers["user-agent"]) || "",
      label: body.label || "This device"
    };

    const result = await store.addSubscription(sub, meta);
    res.status(200).json({
      ok: true,
      stored: true,
      backend: store.hasKV() ? "kv" : "memory",
      devices: result.count
    });
  } catch (e) {
    console.error("subscribe", e);
    res.status(500).json({ ok: false, error: e.message || "Subscribe failed" });
  }
};
