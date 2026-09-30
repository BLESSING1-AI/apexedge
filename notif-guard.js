/**
 * Stops notification spam every time the app is opened.
 * - Silent for first 8 seconds after open
 * - Same setup will not re-alert for 6 hours
 */
(function () {
  "use strict";
  var KEY = "ae_notif_guard_v1";
  var store = {};
  try { store = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { store = {}; }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
  }
  var sessionSeen = {};
  var armAfter = Date.now() + 8000;

  function makeId(analysis, type) {
    if (!analysis) return "";
    var entry = analysis.entry != null ? String(Math.round(Number(analysis.entry) * 100) / 100) : "na";
    return [type || "x", analysis.symbol || "", analysis.bias || analysis.direction || "", analysis.model || "", entry].join("|");
  }

  function wrap() {
    if (!window.ApexPWA || typeof window.ApexPWA.maybeNotify !== "function") return false;
    if (window.ApexPWA._guardWrapped) return true;
    var orig = window.ApexPWA.maybeNotify;
    window.ApexPWA.maybeNotify = function (analysis, source) {
      if (!analysis) return;
      if (Date.now() < armAfter) {
        store[makeId(analysis, "boot")] = Date.now();
        save();
        return;
      }
      var status = String(analysis.status || "");
      var type = "OTHER";
      if (status.indexOf("ENTRY CONFIRMED") >= 0 || analysis.entryTrigger) type = "ENTRY_CONFIRMED";
      else if (status.indexOf("ENTRY FORMING") >= 0 || status.indexOf("SETUP") >= 0) type = "ENTRY_FORMING";
      else if (source === "scalper") type = "MOMENTUM_ALERT";
      var id = makeId(analysis, type);
      if (!id) return;
      if (store[id] && Date.now() - store[id] < 6 * 3600000) return;
      if (sessionSeen[id]) return;
      sessionSeen[id] = true;
      store[id] = Date.now();
      var keys = Object.keys(store);
      if (keys.length > 80) {
        keys.sort(function (a, b) { return store[a] - store[b]; });
        keys.slice(0, keys.length - 60).forEach(function (k) { delete store[k]; });
      }
      save();
      return orig.call(window.ApexPWA, analysis, source);
    };
    window.ApexPWA._guardWrapped = true;
    return true;
  }

  var tries = 0;
  var t = setInterval(function () {
    tries++;
    if (wrap() || tries > 40) clearInterval(t);
  }, 250);
})();
