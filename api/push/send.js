/**
 * POST /api/push/send
 * Protected by PUSH_SECRET header.
 * Body: { type, title, body, symbol?, url?, tag?, signalId?, requireInteraction?, actions? }
 */
const store = require("./_store");

function getWebPush() {
  try {
    return require("web-push");
  } catch (e) {
    return null;
  }
}

function configureVapid(webpush) {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:admin@apexedge.app";
  if (!pub || !priv) {
    throw new Error("VAPID keys not configured");
  }
  webpush.setVapidDetails(subject, pub, priv);
  return webpush;
}

function buildPayload(body) {
  const type = body.type || "SYSTEM";
  const symbol = body.symbol || "";
  const url =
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
    data: {
      url: url,
      type: type,
      symbol: symbol,
      signalId: body.signalId || null
    },
    actions: body.actions || [
      { action: "open", title: "View Setup" },
      { action: "dismiss", title: "Dismiss" }
    ]
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Push-Secret");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const secret = process.env.PUSH_SECRET || "";
  const headerSecret = (req.headers && (req.headers["x-push-secret"] || req.headers["X-Push-Secret"])) || "";
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const isTest = !!body.test;

  if (secret && !isTest && headerSecret !== secret) {
    res.status(401).json({ ok: false, error: "Unauthorized" });
    return;
  }

  try {
    const webpushMod = getWebPush();
    if (!webpushMod) {
      res.status(503).json({
        ok: false,
        error: "web-push package not installed — add web-push to package.json dependencies"
      });
      return;
    }
    const webpush = configureVapid(webpushMod);

    if (body.signalId) {
      const already = await store.wasSent(body.signalId);
      if (already) {
        res.status(200).json({ ok: true, skipped: true, reason: "duplicate signalId" });
        return;
      }
    }

    const payload = buildPayload(body);
    const list = await store.listSubscriptions();
    if (!list.length) {
      res.status(200).json({ ok: true, sent: 0, message: "No subscribers" });
      return;
    }

    let sent = 0;
    let failed = 0;
    const gone = [];

    await Promise.all(
      list.map(async function (entry) {
        try {
          const prefs = (entry.meta && entry.meta.prefs) || {};
          const type = body.type || "SYSTEM";
          if (prefs && Object.keys(prefs).length && prefs[type] === false) {
            return;
          }
          await webpush.sendNotification(entry.subscription, JSON.stringify(payload));
          sent++;
        } catch (err) {
          failed++;
          if (err.statusCode === 404 || err.statusCode === 410) {
            gone.push(entry.subscription.endpoint);
          }
        }
      })
    );

    for (const ep of gone) {
      await store.removeSubscription(ep);
    }

    if (body.signalId && sent > 0) {
      await store.markSent(body.signalId);
    }

    res.status(200).json({
      ok: true,
      sent: sent,
      failed: failed,
      cleaned: gone.length,
      backend: store.hasKV() ? "kv" : "memory"
    });
  } catch (e) {
    console.error("push send", e);
    res.status(500).json({ ok: false, error: e.message || "Send failed" });
  }
};
