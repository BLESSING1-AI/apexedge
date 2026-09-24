/**
 * ApexEdge PWA client — install, SW, Web Push, settings, history, deep links
 */
(function () {
  "use strict";

  var PREFS_KEY = "ae_notif_prefs";
  var HISTORY_KEY = "ae_notif_history";
  var INSTALLED_KEY = "ae_pwa_installed";
  var DEFAULT_PREFS = {
    ENTRY_CONFIRMED: true,
    ENTRY_FORMING: true,
    MOMENTUM_ALERT: true,
    TP_HIT: true,
    SL_HIT: true,
    MOMENTUM_DECAY: false,
    NEWS_ALERT: true,
    LIVE_DISCONNECT: true,
    LIVE_RESTORED: false,
    SYSTEM: true
  };

  var state = {
    swReg: null,
    subscription: null,
    deferredPrompt: null,
    installed: false,
    permission: typeof Notification !== "undefined" ? Notification.permission : "denied",
    vapidPublic: null,
    prefs: loadPrefs(),
    isIOS: /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    isStandalone: window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true
  };

  function $(id) { return document.getElementById(id); }

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(PREFS_KEY);
      if (raw) return Object.assign({}, DEFAULT_PREFS, JSON.parse(raw));
    } catch (e) {}
    return Object.assign({}, DEFAULT_PREFS);
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs)); } catch (e) {}
  }

  function loadHistory() {
    try {
      var raw = localStorage.getItem(HISTORY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
  }

  function pushHistory(entry) {
    var h = loadHistory();
    h.unshift(Object.assign({ ts: Date.now(), read: false }, entry));
    if (h.length > 100) h = h.slice(0, 100);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); } catch (e) {}
    renderHistory();
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    var rawData = window.atob(base64);
    var outputArray = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  async function registerSW() {
    if (!("serviceWorker" in navigator)) return null;
    try {
      var reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      state.swReg = reg;
      return reg;
    } catch (e) {
      console.warn("SW register failed", e);
      return null;
    }
  }

  async function fetchVapidPublic() {
    try {
      var r = await fetch("/api/push/vapid-public?_=" + Date.now());
      var j = await r.json();
      if (j.ok && j.publicKey) {
        state.vapidPublic = j.publicKey;
        return j.publicKey;
      }
    } catch (e) {}
    return null;
  }

  async function subscribePush() {
    if (!state.swReg) await registerSW();
    if (!state.swReg) throw new Error("Service worker not available");
    if (!state.vapidPublic) {
      var k = await fetchVapidPublic();
      if (!k) throw new Error("Push not configured on server (missing VAPID_PUBLIC_KEY)");
    }
    var perm = await Notification.requestPermission();
    state.permission = perm;
    if (perm !== "granted") throw new Error("Notification permission denied");

    var sub = await state.swReg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(state.vapidPublic)
    });
    state.subscription = sub;

    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        prefs: state.prefs,
        device: state.isIOS ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "desktop",
        label: "This device"
      })
    });

    updateNotifUI();
    return sub;
  }

  async function unsubscribePush() {
    if (state.subscription) {
      try {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: state.subscription.endpoint })
        });
      } catch (e) {}
      try { await state.subscription.unsubscribe(); } catch (e) {}
      state.subscription = null;
    }
    updateNotifUI();
  }

  async function sendTestNotification() {
    try {
      var r = await fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Push-Secret": "test" },
        body: JSON.stringify({
          test: true,
          type: "SYSTEM",
          title: "ApexEdge Test",
          body: "Push is working on this device.",
          url: "/?view=notifications",
          tag: "ae-test-" + Date.now()
        })
      });
      var j = await r.json();
      if (j.ok && j.sent > 0) {
        pushHistory({ type: "SYSTEM", message: "Test notification sent (server)", symbol: "" });
        return { ok: true, via: "server", sent: j.sent };
      }
    } catch (e) {}

    if (state.permission === "granted" && "Notification" in window) {
      new Notification("ApexEdge Test", {
        body: "Local notification works. Server push may need VAPID + subscription.",
        icon: "/icons/icon-192.png",
        tag: "ae-test-local"
      });
      pushHistory({ type: "SYSTEM", message: "Test notification (local)", symbol: "" });
      return { ok: true, via: "local" };
    }
    throw new Error("Cannot send test — enable notifications first");
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    state.deferredPrompt = e;
    showInstallBanner(true);
  });

  window.addEventListener("appinstalled", function () {
    state.installed = true;
    state.deferredPrompt = null;
    try { localStorage.setItem(INSTALLED_KEY, "1"); } catch (e) {}
    showInstallBanner(false);
    var badge = $("pwa-install-status");
    if (badge) badge.textContent = "ApexEdge is installed";
  });

  function showInstallBanner(show) {
    var el = $("pwa-install-banner");
    if (!el) return;
    if (state.isStandalone || state.installed || localStorage.getItem(INSTALLED_KEY) === "1") {
      el.classList.add("hidden");
      return;
    }
    if (show || state.isIOS) {
      el.classList.remove("hidden");
      var msg = $("pwa-install-msg");
      if (msg) {
        msg.textContent = state.isIOS
          ? "Install: Safari → Share → Add to Home Screen"
          : "Install ApexEdge for app-like experience & alerts";
      }
    } else {
      el.classList.add("hidden");
    }
  }

  async function promptInstall() {
    if (state.isIOS) {
      var tip = $("pwa-ios-tip");
      if (tip) tip.classList.remove("hidden");
      return;
    }
    if (state.deferredPrompt) {
      state.deferredPrompt.prompt();
      var choice = await state.deferredPrompt.userChoice;
      state.deferredPrompt = null;
      if (choice && choice.outcome === "accepted") showInstallBanner(false);
    }
  }

  function handleDeepLink() {
    var params = new URLSearchParams(window.location.search);
    var view = params.get("view");
    var symbol = params.get("symbol");
    var event = params.get("event");
    if (symbol && (symbol === "XAUUSD" || symbol === "BTCUSD")) {
      if (window.ApexTerminal && typeof window.ApexTerminal.switchSymbol === "function") {
        window.ApexTerminal.switchSymbol(symbol);
      }
      document.querySelectorAll(".ms-sym-btn").forEach(function (b) {
        if (b.getAttribute("data-ms-sym") === symbol) b.click();
      });
    }
    if (view && typeof window.showView === "function") {
      window.showView(view);
    } else if (event === "entry" || event === "ENTRY_CONFIRMED") {
      if (typeof window.showView === "function") window.showView("terminal");
    } else if (event === "momentum" || event === "MOMENTUM_ALERT") {
      if (typeof window.showView === "function") window.showView("scalper");
    }
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (event) {
      if (event.data && event.data.type === "AE_NOTIFICATION_CLICK") {
        var u = event.data.url || "/";
        try {
          var url = new URL(u, window.location.origin);
          window.history.replaceState({}, "", url.pathname + url.search);
          handleDeepLink();
        } catch (e) {
          window.location.href = u;
        }
      }
    });
  }

  function updateNotifUI() {
    var permEl = $("notif-permission");
    if (permEl) permEl.textContent = state.permission || "—";
    var subEl = $("notif-subscribed");
    if (subEl) subEl.textContent = state.subscription ? "Yes" : "No";
    var btnEnable = $("btn-notif-enable");
    var btnDisable = $("btn-notif-disable");
    if (btnEnable) btnEnable.disabled = state.permission === "granted" && !!state.subscription;
    if (btnDisable) btnDisable.disabled = !state.subscription;
    Object.keys(state.prefs).forEach(function (k) {
      var cb = $("pref-" + k);
      if (cb) cb.checked = !!state.prefs[k];
    });
  }

  function renderHistory() {
    var box = $("notif-history-list");
    if (!box) return;
    var h = loadHistory();
    if (!h.length) {
      box.innerHTML = '<div class="text-muted text-xs py-2">No notifications yet</div>';
      return;
    }
    box.innerHTML = h.slice(0, 40).map(function (item) {
      var t = new Date(item.ts).toLocaleString();
      return (
        '<div class="border-b border-border/50 py-2 text-xs">' +
        '<div class="flex justify-between gap-2">' +
        '<span class="text-muted">' + t + "</span>" +
        '<span class="mono">' + (item.symbol || "") + "</span></div>" +
        '<div class="font-semibold mt-0.5">' + (item.type || "ALERT") + "</div>" +
        '<div class="text-muted">' + (item.message || "") + "</div></div>"
      );
    }).join("");
  }

  function bindNotifSettings() {
    Object.keys(DEFAULT_PREFS).forEach(function (k) {
      var cb = $("pref-" + k);
      if (cb) {
        cb.addEventListener("change", function () {
          state.prefs[k] = cb.checked;
          savePrefs();
          if (state.subscription) {
            fetch("/api/push/subscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                subscription: state.subscription.toJSON(),
                prefs: state.prefs,
                device: state.isIOS ? "ios" : "other"
              })
            }).catch(function () {});
          }
        });
      }
    });
    if ($("btn-notif-enable")) {
      $("btn-notif-enable").addEventListener("click", function () {
        subscribePush().then(function () { alert("Notifications enabled"); })
          .catch(function (e) { alert(e.message || "Failed"); updateNotifUI(); });
      });
    }
    if ($("btn-notif-disable")) {
      $("btn-notif-disable").addEventListener("click", function () {
        unsubscribePush().then(function () { alert("Notifications disabled on this device"); });
      });
    }
    if ($("btn-notif-test")) {
      $("btn-notif-test").addEventListener("click", function () {
        sendTestNotification().then(function (r) { alert("Test sent via " + (r.via || "unknown")); })
          .catch(function (e) { alert(e.message || "Test failed"); });
      });
    }
    if ($("btn-notif-clear-history")) {
      $("btn-notif-clear-history").addEventListener("click", function () {
        try { localStorage.removeItem(HISTORY_KEY); } catch (e) {}
        renderHistory();
      });
    }
    if ($("btn-pwa-install")) $("btn-pwa-install").addEventListener("click", promptInstall);
    if ($("btn-pwa-install-dismiss")) {
      $("btn-pwa-install-dismiss").addEventListener("click", function () {
        var el = $("pwa-install-banner");
        if (el) el.classList.add("hidden");
        try { localStorage.setItem(INSTALLED_KEY, "dismissed"); } catch (e) {}
      });
    }
  }

  async function runDiagnostics() {
    var rows = [];
    function row(name, ok, detail) { rows.push({ name: name, ok: !!ok, detail: detail || "" }); }
    row("Manifest", !!document.querySelector('link[rel="manifest"]'), "/manifest.webmanifest");
    row("Service Worker API", "serviceWorker" in navigator, "");
    row("Secure context (HTTPS)", window.isSecureContext, location.protocol);
    row("Notification API", "Notification" in window, state.permission);
    row("Push Manager", !!(state.swReg && state.swReg.pushManager), "");
    row("Standalone / installed", state.isStandalone || state.installed, state.isIOS ? "iOS" : "other");
    try {
      var reg = state.swReg || (await navigator.serviceWorker.getRegistration());
      row("SW registered", !!reg, reg ? reg.scope : "");
    } catch (e) { row("SW registered", false, e.message); }
    try {
      var vr = await fetch("/api/push/vapid-public?_=" + Date.now());
      var vj = await vr.json();
      row("VAPID public key", !!(vj.ok && vj.publicKey), vj.configured ? "configured" : vj.error || "");
    } catch (e) { row("VAPID public key", false, e.message); }
    try {
      var sr = await fetch("/api/push/status?_=" + Date.now());
      var sj = await sr.json();
      row("Backend push service", !!sj.ok && sj.vapidConfigured, (sj.storeBackend || "") + " · subs " + sj.subscriberCount);
      row("Push secret configured", !!sj.pushSecretConfigured, "");
    } catch (e) { row("Backend push service", false, e.message); }
    row("Push subscription", !!state.subscription, state.subscription ? "active" : "none");
    try {
      var pr = await fetch("/api/price?_=" + Date.now());
      var pj = await pr.json();
      row("Live market data", !!(pj && pj.quotes), "price API");
    } catch (e) { row("Live market data", false, e.message); }
    var box = $("pwa-diag-list");
    if (box) {
      box.innerHTML = rows.map(function (r) {
        return '<div class="flex items-start gap-2 text-xs py-1 border-b border-border/40">' +
          '<span class="' + (r.ok ? "buy" : "sell") + '">' + (r.ok ? "✓" : "✕") + "</span>" +
          '<span class="flex-1"><b>' + r.name + "</b>" +
          (r.detail ? ' <span class="text-muted">· ' + r.detail + "</span>" : "") +
          "</span></div>";
      }).join("");
    }
    return rows;
  }

  var lastSignalIds = {};

  function maybeNotifyFromEngine(analysis, source) {
    if (!analysis) return;
    var status = String(analysis.status || "");
    var symbol = analysis.symbol || (window.ApexTerminal && window.ApexTerminal.state && window.ApexTerminal.state.symbol) || "";
    var bias = analysis.bias || analysis.direction || "";
    var score = analysis.score;
    var model = analysis.model || analysis.strategy || "";
    var type = null, title = "", body = "";

    if (status.indexOf("ENTRY CONFIRMED") >= 0 || (analysis.entryTrigger === true && status.indexOf("CONFIRMED") >= 0)) {
      type = "ENTRY_CONFIRMED";
      title = "ApexEdge Entry Confirmed";
      body = symbol + " " + bias +
        "\nEntry: " + (analysis.entry != null ? Number(analysis.entry).toFixed(2) : "—") +
        "\nSL: " + (analysis.sl != null ? Number(analysis.sl).toFixed(2) : "—") +
        "\nTP1: " + (analysis.tp1 != null ? Number(analysis.tp1).toFixed(2) : "—") +
        "\nScore: " + score + (model ? " · " + model : "");
    } else if (status.indexOf("ENTRY FORMING") >= 0 || status.indexOf("SETUP") >= 0) {
      type = "ENTRY_FORMING";
      title = symbol + " Setup Forming";
      body = "A high-quality setup is approaching confirmation. Score " + score;
    } else if (source === "scalper" && (status.indexOf("STRONG") >= 0 || (analysis.momentum && String(analysis.momentum).indexOf("STRONG") >= 0))) {
      type = "MOMENTUM_ALERT";
      title = "ApexEdge Momentum Alert";
      body = symbol + " momentum · Score " + score + " · " + (analysis.momentum || status);
    }

    if (!type) return;
    if (state.prefs[type] === false) return;

    var signalId = [symbol, bias || "NA", type, model || "", Math.floor(Date.now() / 600000)].join("|");
    if (lastSignalIds[type + symbol] === signalId) return;
    lastSignalIds[type + symbol] = signalId;

    pushHistory({ type: type, symbol: symbol, message: body.replace(/\n/g, " · "), direction: bias });

    if (state.permission === "granted" && "Notification" in window) {
      try {
        new Notification(title, {
          body: body,
          icon: "/icons/icon-192.png",
          tag: "ae-" + type + "-" + symbol,
          data: { url: type.indexOf("MOMENTUM") >= 0 ? "/?view=scalper&symbol=" + symbol : "/?view=terminal&symbol=" + symbol + "&event=entry" }
        });
      } catch (e) {}
    }

    fetch("/api/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Push-Secret": "test" },
      body: JSON.stringify({
        test: true,
        type: type,
        title: title,
        body: body,
        symbol: symbol,
        signalId: signalId,
        url: type.indexOf("MOMENTUM") >= 0
          ? "/?view=scalper&symbol=" + encodeURIComponent(symbol)
          : "/?view=terminal&symbol=" + encodeURIComponent(symbol) + "&event=entry"
      })
    }).catch(function () {});
  }

  window.ApexPWA = {
    state: state,
    subscribe: subscribePush,
    unsubscribe: unsubscribePush,
    sendTest: sendTestNotification,
    maybeNotify: maybeNotifyFromEngine,
    runDiagnostics: runDiagnostics,
    pushHistory: pushHistory,
    handleDeepLink: handleDeepLink
  };

  async function start() {
    state.installed = localStorage.getItem(INSTALLED_KEY) === "1" || state.isStandalone;
    await registerSW();
    await fetchVapidPublic();
    if (state.swReg && state.swReg.pushManager) {
      try { state.subscription = await state.swReg.pushManager.getSubscription(); } catch (e) {}
    }
    bindNotifSettings();
    updateNotifUI();
    renderHistory();
    showInstallBanner(true);
    handleDeepLink();

    var obs = new MutationObserver(function () {
      var v = $("view-notifications");
      if (v && v.classList.contains("active")) {
        runDiagnostics();
        renderHistory();
        updateNotifUI();
      }
    });
    var nv = $("view-notifications");
    if (nv) obs.observe(nv, { attributes: true, attributeFilter: ["class"] });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
