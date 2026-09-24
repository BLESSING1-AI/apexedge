/**
 * GET /api/push/status — diagnostics (no secrets)
 */
const store = require("./_store");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  let subCount = 0;
  try {
    const list = await store.listSubscriptions();
    subCount = list.length;
  } catch (e) { /* ignore */ }

  res.status(200).json({
    ok: true,
    vapidConfigured: !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
    pushSecretConfigured: !!process.env.PUSH_SECRET,
    storeBackend: store.hasKV() ? "vercel-kv" : "memory",
    subscriberCount: subCount,
    webPushPackage: true,
    note:
      store.hasKV()
        ? "KV store active — multi-instance safe"
        : "In-memory store — configure Vercel KV for production multi-device reliability"
  });
};
