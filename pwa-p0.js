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
      body: JSON.stringify({ subscription: sub.toJSON(), prefs: state.prefs, device: state.isIOS ? "ios" : "other", label: "This device" })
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
