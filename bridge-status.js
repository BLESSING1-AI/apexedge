(function () {
  var bridgeTimer = null;
  function $(id) { return document.getElementById(id); }
  function fmtAge(ms) {
    if (ms == null || isNaN(ms)) return "—";
    if (ms < 1000) return Math.round(ms) + " ms";
    return (ms / 1000).toFixed(1) + " s";
  }
  async function refreshBridgeStatus() {
    var box = $("bridge-status-list");
    if (!box) return;
    try {
      var r = await fetch(window.location.origin + "/api/market/bridge?_=" + Date.now());
      var data = await r.json();
      if (!data || !data.ok) {
        box.innerHTML = '<p class="text-xs text-muted">Bridge endpoint not available.</p>';
        return;
      }
      var ticks = data.ticks || {};
      var keys = Object.keys(ticks);
      if (!keys.length) {
        box.innerHTML = '<p class="text-xs text-muted">No bridge ticks yet. Connect the Chrome extension and send a price.</p>';
        return;
      }
      box.innerHTML = keys.map(function (sym) {
        var t = ticks[sym];
        var st = t.status || "—";
        var cls = st === "LIVE" ? "buy" : st === "STALE" ? "sell" : st === "SYNTHETIC" ? "high" : "text-muted";
        return '<div class="grid grid-cols-12 gap-1 px-3 py-2 text-sm items-center border-b border-border">' +
          '<div class="col-span-3 font-semibold">' + sym + '</div>' +
          '<div class="col-span-3 text-right mono">' + (t.price != null ? t.price : "—") + '</div>' +
          '<div class="col-span-3 text-right font-semibold ' + cls + '">' + st + '</div>' +
          '<div class="col-span-3 text-right mono text-xs text-muted">' + fmtAge(t.age_ms) + '</div></div>';
      }).join("");
      var meta = $("bridge-status-meta");
      if (meta) {
        meta.textContent = "PERSONAL BRIDGE · stale ≥ " + (data.stale_ms || 2000) + " ms · accepted " +
          ((data.stats && data.stats.accepted) || 0) + " · rejected " + ((data.stats && data.stats.rejected) || 0);
      }
    } catch (e) {
      box.innerHTML = '<p class="text-xs text-muted">Bridge status error: ' + (e.message || "network") + '</p>';
    }
  }
  function install() {
    if (!$("bridge-status-list")) return;
    refreshBridgeStatus();
    if (bridgeTimer) clearInterval(bridgeTimer);
    bridgeTimer = setInterval(refreshBridgeStatus, 1000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute("data-view") === "quotes") setTimeout(refreshBridgeStatus, 50);
  });
})();
