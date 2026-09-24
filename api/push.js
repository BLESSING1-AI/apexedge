/**
 * Unified /api/push — Hobby plan: one serverless function for all push actions.
 * Actions via ?action= or path rewrite:
 *   vapid-public | subscribe | unsubscribe | send | status
 */
const store = require("./push/_store");

function cors(res, methods) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", methods || "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Push-Secret");
  res.setHeader("Cache-Control", "no-store");
}

function getAction(req) {
  var q = (req.query && (req.query.action || req.query.a)) || "";
  if (q) return String(q).toLowerCase();
  var url = String(req.url || "");
  if (url.indexOf("vapid") >= 0) return "vapid-public";
  if (url.indexOf("subscribe") >= 0 && url.indexOf("unsubscribe") < 0) return "subscribe";
  if (url.indexOf("unsubscribe") >= 0) return "unsubscribe";
  if (url.indexOf("send") >= 0) return "send";
  if (url.indexOf("status") >= 0) return "status";
  return "status";
}

function getWebPush() {
  try { return require("web-push"); } catch (e) { return null; }
}

function configureVapid(webpush) {
  var pub = process.env.VAPID_PUBLIC_KEY;
  var priv = process.env.VAPID_PRIVATE_KEY;
  var subject = process.env.VAPID_SUBJECT || "mailto:admin@apexedge.app";
  if (!pub || !priv) throw new Error("VAPID keys not configured");
  webpush.setVapidDetails(subject, pub, priv);
  return webpush;
}

function buildPayload(body) {
  var type = body.type || "SYSTEM";
  var symbol = body.symbol || "";
  var url =
    body.url ||
    (symbol
      ? "/?view=terminal&symbol=" + encodeURIComponent(symbol) + "&event=" + encodeURIComponent(type)
      : "/?view=notifications");
  return {
    title: body.title || "ApexEdge",
    body: body.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-96.png",
    tag: body.tag || "ae-" + type + "-" + (symbol || "sys"),
    renotify: !!body.renotify,
    requireInteraction: body.requireInteraction !== false && (type === "ENTRY_CONFIRMED" || type === "SL_HIT"),
    data: { url: url, type: type, symbol: symbol, signalId: body.signalId || null },
    actions: body.actions || [
      { action: "open", title: "View Setup" },
      { action: "dismiss", title: "Dismiss" }
    ]
  };
}

async function handleVapidPublic(req, res) {
  var key = process.env.VAPID_PUBLIC_KEY || "";
  if (!key) {
    return res.status(503).json({ ok: false, error: "VAPID_PUBLIC_KEY not configured", configured: false });
  }
  return res.status(200).json({
    ok: true,
    configured: true,
    publicKey: key,
    subject: process.env.VAPID_SUBJECT || "mailto:admin@apexedge.app"
  });
}

async function handleSubscribe(req, res) {
  var body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
  var sub = body.subscription;
  if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
    return res.status(400).json({ ok: false, error: "Invalid subscription" });
  }
  var meta = {
    prefs: body.prefs || {},
    device: body.device || "unknown",
    userAgent: (req.headers && req.headers["user-agent"]) || "",
    label: body.label || "This device"
  };
  var result = await store.addSubscription(sub, meta);
  return res.status(200).json({
    ok: true,
    stored: true,
    backend: store.hasKV() ? "kv" : "memory",
    devices: result.count
  });
}

async function handleUnsubscribe(req, res) {
  var body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
  var endpoint = body.endpoint || (body.subscription && body.subscription.endpoint);
  if (!endpoint) return res.status(400).json({ ok: false, error: "endpoint required" });
  await store.removeSubscription(endpoint);
  return res.status(200).json({ ok: true, removed: true });
}

async function handleStatus(req, res) {
  var list = await store.listSubscriptions();
  return res.status(200).json({
    ok: true,
    subscribers: list.length,
    backend: store.hasKV() ? "kv" : "memory",
    vapidConfigured: !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
  });
}

async function handleSend(req, res) {
  var secret = process.env.PUSH_SECRET || "";
  var headerSecret = (req.headers && (req.headers["x-push-secret"] || req.headers["X-Push-Secret"])) || "";
  var body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  var isTest = !!body.test;
  if (secret && !isTest && headerSecret !== secret) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  var webpushMod = getWebPush();
  if (!webpushMod) {
    return res.status(503).json({ ok: false, error: "web-push package not installed" });
  }
  var webpush = configureVapid(webpushMod);
  if (body.signalId) {
    var already = await store.wasSent(body.signalId);
    if (already) return res.status(200).json({ ok: true, skipped: true, reason: "duplicate signalId" });
  }
  var payload = buildPayload(body);
  var list = await store.listSubscriptions();
  if (!list.length) return res.status(200).json({ ok: true, sent: 0, message: "No subscribers" });
  var sent = 0, failed = 0, gone = [];
  await Promise.all(
    list.map(async function (entry) {
      try {
        var prefs = (entry.meta && entry.meta.prefs) || {};
        var type = body.type || "SYSTEM";
        if (prefs && Object.keys(prefs).length && prefs[type] === false) return;
        await webpush.sendNotification(entry.subscription, JSON.stringify(payload));
        sent++;
      } catch (err) {
        failed++;
        if (err.statusCode === 404 || err.statusCode === 410) gone.push(entry.subscription.endpoint);
      }
    })
  );
  for (var i = 0; i < gone.length; i++) await store.removeSubscription(gone[i]);
  if (body.signalId && sent > 0) await store.markSent(body.signalId);
  return res.status(200).json({
    ok: true, sent: sent, failed: failed, cleaned: gone.length,
    backend: store.hasKV() ? "kv" : "memory"
  });
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  var action = getAction(req);
  try {
    if (action === "vapid-public") {
      if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });
      return await handleVapidPublic(req, res);
    }
    if (action === "status") {
      if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });
      return await handleStatus(req, res);
    }
    if (action === "subscribe") {
      if (req.method !== "POST") return res.status(405).json({ ok: false, error: "POST only" });
      return await handleSubscribe(req, res);
    }
    if (action === "unsubscribe") {
      if (req.method !== "POST") return res.status(405).json({ ok: false, error: "POST only" });
      return await handleUnsubscribe(req, res);
    }
    if (action === "send") {
      if (req.method !== "POST") return res.status(405).json({ ok: false, error: "POST only" });
      return await handleSend(req, res);
    }
    return res.status(400).json({ ok: false, error: "Unknown action: " + action });
  } catch (e) {
    console.error("push", action, e);
    return res.status(500).json({ ok: false, error: e.message || "Push error" });
  }
};
