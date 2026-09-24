/**
 * POST /api/push/unsubscribe
 * Body: { endpoint }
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
    if (!body.endpoint) {
      res.status(400).json({ ok: false, error: "endpoint required" });
      return;
    }
    const result = await store.removeSubscription(body.endpoint);
    res.status(200).json({ ok: true, devices: result.count });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message || "Unsubscribe failed" });
  }
};
