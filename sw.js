/**
 * ApexEdge Service Worker
 * Caching + Web Push. Never serve stale market prices as LIVE.
 * HTML/navigation is network-first; do not precache index.html (avoids stale UI).
 */
const CACHE_VERSION = "ae-pwa-v6";
const STATIC_CACHE = CACHE_VERSION + "-static";
const SHELL_URLS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/offline.html"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then(function (cache) {
        return cache.addAll(SHELL_URLS).catch(function () {
          return cache.addAll(["/manifest.webmanifest", "/icons/icon-192.png"]);
        });
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (k) {
              return k.indexOf("ae-pwa-") === 0 && k !== STATIC_CACHE;
            })
            .map(function (k) {
              return caches.delete(k);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

function isMarketApi(url) {
  return /\/api\/(ohlc|price|chart-analysis|aether-scan|calendar|news|grok|briefing|reactions|strength)/.test(url.pathname);
}

function isStaticAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.endsWith(".js") ||
      url.pathname.endsWith(".css") ||
      url.pathname.endsWith(".png") ||
      url.pathname.endsWith(".svg") ||
      url.pathname.endsWith(".webmanifest") ||
      url.pathname.startsWith("/icons/"))
  );
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  if (isMarketApi(url)) {
    event.respondWith(
      fetch(req).catch(function () {
        return new Response(JSON.stringify({ ok: false, error: "OFFLINE", live: false }), {
          status: 503,
          headers: { "Content-Type": "application/json" }
        });
      })
    );
    return;
  }

  /* Network-first for HTML — never trap users on old index.html */
  if (req.mode === "navigate" || (req.headers.get("accept") || "").indexOf("text/html") >= 0) {
    event.respondWith(
      fetch(req)
        .then(function (res) {
          return res;
        })
        .catch(function () {
          return caches.match("/offline.html").then(function (cached) {
            return cached || new Response("Offline", { status: 503 });
          });
        })
    );
    return;
  }

  if (isStaticAsset(url) && url.pathname.endsWith(".js")) {
    event.respondWith(
      fetch(req)
        .then(function (res) {
          if (res && res.ok) {
            var clone = res.clone();
            caches.open(STATIC_CACHE).then(function (c) {
              c.put(req, clone);
            });
          }
          return res;
        })
        .catch(function () {
          return caches.match(req);
        })
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (res) {
          if (res && res.ok) {
            var clone = res.clone();
            caches.open(STATIC_CACHE).then(function (c) {
              c.put(req, clone);
            });
          }
          return res;
        });
      })
    );
  }
});

self.addEventListener("push", function (event) {
  var data = {
    title: "ApexEdge",
    body: "New alert",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-96.png",
    tag: "apexedge-default",
    data: { url: "/" },
    actions: []
  };
  try {
    if (event.data) data = Object.assign(data, event.data.json());
  } catch (e) {
    try {
      data.body = event.data ? event.data.text() : data.body;
    } catch (e2) {}
  }
  var options = {
    body: data.body || "",
    icon: data.icon || "/icons/icon-192.png",
    badge: data.badge || "/icons/icon-96.png",
    tag: data.tag || "apexedge-" + Date.now(),
    renotify: !!data.renotify,
    requireInteraction: !!data.requireInteraction,
    data: data.data || { url: "/" },
    actions: data.actions || [
      { action: "open", title: "Open" },
      { action: "dismiss", title: "Dismiss" }
    ]
  };
  event.waitUntil(self.registration.showNotification(data.title || "ApexEdge", options));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  if (event.action === "dismiss") return;
  var target = "/";
  try {
    if (event.notification.data && event.notification.data.url) target = event.notification.data.url;
  } catch (e) {}
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url && "focus" in c) {
          c.postMessage({ type: "AE_NOTIFICATION_CLICK", url: target });
          return c.focus().then(function () {
            if (c.navigate) return c.navigate(target);
          });
        }
      }
      if (clients.openWindow) return clients.openWindow(target);
    })
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});
