/** ApexEdge Signals Live — board from Entry Engine + Momentum Scalper */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function ensureShell() {
    var root = $("daily-signals-view") || $("view-signals");
    if (!root) return null;
    if (root.getAttribute("data-sig-ready") === "1") return root;
    root.innerHTML =
      '<div class="space-y-3">' +
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div><div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Signals</div>' +
      '<div class="text-xs text-muted">Live from Main Engine + Momentum · not a second strategy</div></div>' +
      '<button type="button" id="sig-refresh" class="tf-btn text-xs">Refresh</button></div>' +
      '<div id="sig-main" class="panel rounded-lg p-3 space-y-2"></div>' +
      '<div id="sig-mom" class="panel rounded-lg p-3 space-y-2"></div>' +
      '<div id="sig-hist" class="panel rounded-lg p-3 space-y-1 text-xs"></div></div>';
    root.setAttribute("data-sig-ready", "1");
    if ($("sig-refresh")) $("sig-refresh").onclick = render;
    return root;
  }

  function card(title, rows, statusCls) {
    return (
      '<div class="text-[10px] uppercase text-accent font-semibold">' + title + "</div>" +
      '<div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs mt-1">' +
      rows.map(function (r) {
        return '<div><div class="text-[9px] text-muted">' + r[0] + '</div><div class="font-semibold ' +
          (r[2] || "") + '">' + r[1] + "</div></div>";
      }).join("") +
      "</div>"
    );
  }

  function render() {
    ensureShell();
    var main = $("sig-main");
    var mom = $("sig-mom");
    var a = window.ApexTerminal && window.ApexTerminal.state && window.ApexTerminal.state.analysis;
    var sym = (window.ApexTerminal && window.ApexTerminal.state && window.ApexTerminal.state.symbol) || "XAUUSD";
    if (main) {
      if (!a) {
        main.innerHTML = '<p class="text-xs text-muted">Open Chart (Main Engine) to load analysis.</p>';
      } else {
        var biasCls = a.bias === "BUY" ? "buy" : a.bias === "SELL" ? "sell" : "text-muted";
        main.innerHTML = card("Main Engine · " + sym, [
          ["Bias", a.bias || "—", biasCls],
          ["Status", a.status || "—", ""],
          ["Score", a.score != null ? a.score + "/100" : "—", ""],
          ["Model", a.model || "—", ""],
          ["Entry", a.entry != null ? Number(a.entry).toFixed(2) : "—", "mono"],
          ["SL", a.sl != null ? Number(a.sl).toFixed(2) : "—", "mono"],
          ["TP1", a.tp1 != null ? Number(a.tp1).toFixed(2) : "—", "mono"],
          ["TP2", a.tp2 != null ? Number(a.tp2).toFixed(2) : "—", "mono"],
          ["R:R", a.rr != null ? Number(a.rr).toFixed(2) : "—", ""]
        ]);
      }
    }
    if (mom) {
      var m = window.ApexMomentumScalperUI && window.ApexMomentumScalperUI.state && window.ApexMomentumScalperUI.state.analysis;
      if (!m) {
        mom.innerHTML = '<p class="text-xs text-muted">Open Momentum tab once to load scalper analysis.</p>';
      } else {
        var dCls = m.direction === "BUY" ? "buy" : m.direction === "SELL" ? "sell" : "text-muted";
        mom.innerHTML = card("Momentum Scalper · " + (m.symbol || ""), [
          ["Direction", m.direction || "—", dCls],
          ["Status", m.status || "—", ""],
          ["Score", m.score != null ? m.score + "/100" : "—", ""],
          ["Momentum", m.momentum || "—", ""],
          ["Market", m.marketState || "—", ""],
          ["Model", m.model || "—", ""],
          ["Entry", m.entry != null ? m.entry : "—", "mono"],
          ["SL", m.sl != null ? m.sl : "—", "mono"],
          ["TP1", m.tp1 != null ? m.tp1 : "—", "mono"]
        ]);
      }
    }
    var hist = $("sig-hist");
    if (hist) {
      var h = [];
      try { h = JSON.parse(localStorage.getItem("ae_notif_history") || "[]"); } catch (e) {}
      if (!h.length) hist.innerHTML = '<div class="text-muted">No recent alert history.</div>';
      else {
        hist.innerHTML =
          '<div class="text-[10px] uppercase text-accent font-semibold mb-1">Recent alerts</div>' +
          h.slice(0, 12).map(function (e) {
            return '<div class="border-b border-border py-1"><span class="text-muted mono">' +
              (e.ts ? new Date(e.ts).toLocaleString() : "") + "</span> · " +
              (e.title || e.body || e.type || "alert") + "</div>";
          }).join("");
      }
    }
  }

  var origShow = window.showView;
  if (typeof origShow === "function" && !window._sigShowHook) {
    window._sigShowHook = true;
    window.showView = function (name) {
      origShow(name);
      if (name === "signals") setTimeout(render, 50);
    };
  }

  window.ApexSignalsLive = { render: render };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(render, 500); });
  else setTimeout(render, 500);
  setInterval(render, 20000);
})();
