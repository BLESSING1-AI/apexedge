/**
 * ApexEdge PWA + Alerts — single file (install, permission, history, maybeNotify)
 */
(function () {
  "use strict";
  var PREFS_KEY = "ae_notif_prefs";
  var HISTORY_KEY = "ae_notif_history";
  var LAST_IDS_KEY = "ae_last_signal_ids";
  var DEFAULT_PREFS = {
    ENTRY_CONFIRMED: true, ENTRY_FORMING: true, MOMENTUM_ALERT: true,
    NEWS_ALERT: true, SYSTEM: true
  };
  var state = {
    swReg: null,
    permission: typeof Notification !== "undefined" ? Notification.permission : "denied",
    prefs: loadPrefs(),
    isIOS: /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    isStandalone: window.matchMedia("(display-mode: standalone)").matches || !!window.navigator.standalone,
    bootAt: Date.now()
  };
  var lastIds = {};
  try { lastIds = JSON.parse(localStorage.getItem(LAST_IDS_KEY) || "{}") || {}; } catch (e) {}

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
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]") || []; } catch (e) { return []; }
  }
  function pushHistory(entry) {
    var h = loadHistory();
    h.unshift(Object.assign({ ts: Date.now(), read: false }, entry));
    if (h.length > 80) h = h.slice(0, 80);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); } catch (e) {}
    renderUI();
  }

  async function registerSW() {
    if (!("serviceWorker" in navigator)) return null;
    try {
      state.swReg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      return state.swReg;
    } catch (e) { return null; }
  }

  function makeId(a, source) {
    if (!a) return type || "x";
    var entry = a.entry != null ? String(Math.round(Number(a.entry) * 100) / 100) : "na";
    return [type || "x", a.symbol || "", a.bias || a.direction || "", a.model || "", entry].join("|");
  }

  function maybeNotify(analysis, source) {
    if (!analysis) return;
    if (Date.now() - state.bootAt < 8000) return;
    var status = String(analysis.status || "");
    var type = "OTHER";
    if (status.indexOf("ENTRY CONFIRMED") >= 0 || analysis.entryTrigger) type = "ENTRY_CONFIRMED";
    else if (status.indexOf("ENTRY FORMING") >= 0 || status.indexOf("SETUP") >= 0 || status.indexOf("SIGNAL") >= 0) type = "ENTRY_FORMING";
    else if (source === "scalper") type = "MOMENTUM_ALERT";
    else if (source === "event_intel") type = "NEWS_ALERT";
    if (type === "OTHER") return;
    if (state.prefs[type] === false) return;

    var id = makeId(analysis, type);
    if (lastIds[id] && Date.now() - lastIds[id] < 6 * 3600000) return;
    lastIds[id] = Date.now();
    try { localStorage.setItem(LAST_IDS_KEY, JSON.stringify(lastIds)); } catch (e) {}

    var title = (analysis.symbol || "ApexEdge") + " · " + (analysis.bias || analysis.direction || type);
    var body = status || type;
    if (analysis.entry != null) body += " · entry " + analysis.entry;
    if (analysis._eventTitle) { title = analysis._eventTitle; body = analysis._eventBody || body; }

    pushHistory({ type: type, title: title, body: body, source: source || "" });

    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification(title, { body: body, tag: id, renotify: false, icon: "/icons/icon-192.png" });
      } catch (e2) {}
    }
  }

  function renderUI() {
    var root = $("view-notifications");
    if (!root) return;
    var h = loadHistory();
    root.innerHTML =
      '<div class="space-y-3">' +
      '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Alerts</div>' +
      '<div class="text-xs text-muted">Permission: <span class="text-white">' + state.permission + '</span> · ' +
      (state.isStandalone ? "Installed PWA" : "Browser tab") + "</div>" +
      '<div class="flex flex-wrap gap-2">' +
      '<button type="button" id="ae-enable-notif" class="tf-btn text-xs">Enable notifications</button>' +
      '<button type="button" id="ae-clear-hist" class="tf-btn text-xs">Clear history</button></div>' +
      '<div class="text-[10px] text-muted">Prefs: entry / momentum / news alerts (local).</div></div>' +
      '<div class="panel rounded-lg p-3 space-y-1 text-xs">' +
      '<div class="text-[10px] uppercase text-accent font-semibold mb-1">History</div>' +
      (h.length
        ? h.slice(0, 40).map(function (e) {
            return '<div class="border-b border-border py-1.5"><div class="font-medium">' +
              (e.title || e.type || "Alert") + '</div><div class="text-muted">' +
              (e.body || "") + '</div><div class="text-[10px] text-muted mono">' +
              (e.ts ? new Date(e.ts).toLocaleString() : "") + "</div></div>";
          }).join("")
        : '<p class="text-muted">No alerts yet. Confirmations from Chart / Momentum appear here.</p>') +
      "</div></div>";
    if ($("ae-enable-notif")) {
      $("ae-enable-notif").onclick = async function () {
        try {
          if (typeof Notification === "undefined") { alert("Notifications not supported"); return; }
          var p = await Notification.requestPermission();
          state.permission = p;
          await registerSW();
          renderUI();
          if (p === "granted") {
            try { new Notification("ApexEdge", { body: "Alerts enabled on this device.", tag: "ae-test" }); } catch (e) {}
          }
        } catch (err) { alert(err.message || "Failed"); }
      };
    }
    if ($("ae-clear-hist")) {
      $("ae-clear-hist").onclick = function () {
        try { localStorage.setItem(HISTORY_KEY, "[]"); } catch (e) {}
        renderUI();
      };
    }
  }

  var origShow = window.showView;
  if (typeof origShow === "function" && !window._pwaShowHook) {
    window._pwaShowHook = true;
    window.showView = function (name) {
      origShow(name);
      if (name === "notifications") setTimeout(renderUI, 40);
    };
  }

  window.ApexPWA = {
    maybeNotify: maybeNotify,
    state: state,
    renderUI: renderUI,
    registerSW: registerSW
  };

  registerSW();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(renderUI, 400); });
  else setTimeout(renderUI, 400);
})();
