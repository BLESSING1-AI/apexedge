/**
 * Momentum Scalper UI — dashboard for ApexMomentumScalper
 * XAUUSD | BTCUSD only
 */
(function () {
  var state = {
    symbol: "XAUUSD",
    live: false,
    bags: {},
    analysis: null,
    timer: null
  };

  function $(id) { return document.getElementById(id); }

  function setLive(ok, detail) {
    var dot = $("ms-live-dot");
    var txt = $("ms-live-text");
    if (dot) dot.className = "live-dot " + (ok ? "on" : "off");
    if (txt) txt.textContent = ok ? ("LIVE" + (detail ? " · " + detail : "")) : (detail || "DISCONNECTED");
    state.live = ok;
  }

  async function fetchTf(symbol, tf) {
    var r = await fetch("/api/ohlc?symbol=" + encodeURIComponent(symbol) + "&tf=" + encodeURIComponent(tf) + "&_=" + Date.now());
    var data = await r.json();
    if (!data.ok || !data.candles) throw new Error(data.error || "no candles");
    return { candles: data.candles, source: data.source };
  }

  async function refresh() {
    if (!$("view-scalper") || !$("view-scalper").classList.contains("active")) return;
    try {
      var sym = state.symbol;
      var tfs = ["M1", "M5", "M15", "H1"];
      var results = await Promise.all(tfs.map(function (tf) {
        return fetchTf(sym, tf).then(function (d) { return { tf: tf, d: d }; });
      }));
      var bags = {};
      var src = "";
      results.forEach(function (x) {
        bags[x.tf] = x.d.candles;
        src = x.d.source || src;
      });
      state.bags = bags;
      if (!window.ApexMomentumScalper) {
        setLive(false, "Engine missing");
        return;
      }
      state.analysis = window.ApexMomentumScalper.analyze({ symbol: sym, bags: bags });
      setLive(true, src);
      render();
    } catch (e) {
      setLive(false, e.message || "DISCONNECTED");
    }
  }

  function t(id, v) {
    var el = $(id);
    if (el) el.textContent = v != null ? v : "—";
  }

  function heatRow(label, cell) {
    if (!cell) return "";
    var bar = window.ApexMomentumScalper.barHtml(cell.score, cell.strength);
    var cls = cell.dir === "BUY" ? "buy" : cell.dir === "SELL" ? "sell" : "text-muted";
    return '<div class="flex items-center gap-2 text-xs mono py-1 border-b border-border/40">' +
      '<span class="w-8 text-muted">' + label + '</span>' +
      '<span class="flex-1 tracking-tighter text-accent/80">' + bar + '</span>' +
      '<span class="w-20 ' + cls + '">' + cell.strength + '</span>' +
      '<span class="w-10 text-right ' + cls + '">' + cell.dir + '</span>' +
      '<span class="w-8 text-right text-muted">' + cell.score + '</span>' +
      '</div>';
  }

  function render() {
    var a = state.analysis;
    if (!a) return;
    t("ms-sym", state.symbol);
    t("ms-live-badge", state.live ? "● LIVE" : "○ OFF");
    t("ms-momentum", a.momentum);
    t("ms-direction", a.direction);
    t("ms-score", a.score + "/100");
    t("ms-market", a.marketState);
    t("ms-status", a.status);
    t("ms-model", a.model || "—");
    var ext = a.extensionATR != null ? (Number(a.extensionATR).toFixed(2) + " ATR") : "—";
    if (a.extensionATR != null && a.extensionATR > 2.0) ext += " · EXTENDED";
    t("ms-extension", ext);
    t("ms-entry", a.entry != null ? Number(a.entry).toFixed(2) : "—");
    t("ms-sl", a.sl != null ? Number(a.sl).toFixed(2) : "—");
    t("ms-tp1", a.tp1 != null ? Number(a.tp1).toFixed(2) : "—");
    t("ms-tp2", a.tp2 != null ? Number(a.tp2).toFixed(2) : "—");
    t("ms-rr", a.rr != null ? ("1 : " + a.rr.toFixed(2)) : "—");

    var dirEl = $("ms-direction");
    if (dirEl) {
      dirEl.className = "font-semibold " + (a.direction === "BUY" ? "buy" : a.direction === "SELL" ? "sell" : "");
    }
    var momEl = $("ms-momentum");
    if (momEl) {
      var m = String(a.momentum || "");
      momEl.className = "font-semibold " + (m.indexOf("STRONG") >= 0 || m.indexOf("EXTREME") >= 0 ? "buy" : m.indexOf("NO ") >= 0 || m.indexOf("EXHAUST") >= 0 ? "sell" : "wait");
    }
    var stEl = $("ms-status");
    if (stEl) {
      stEl.className = "font-semibold text-sm " + (a.status.indexOf("ENTRY CONFIRMED") >= 0 ? "buy" : a.status.indexOf("WAITING") >= 0 || a.status.indexOf("PULLBACK") >= 0 ? "wait" : "");
    }
    var badge = $("ms-live-badge");
    if (badge) badge.className = state.live ? "buy" : "text-muted";

    var heat = $("ms-heatmap");
    if (heat && a.heatmap) {
      heat.innerHTML =
        heatRow("M1", a.heatmap.M1) +
        heatRow("M5", a.heatmap.M5) +
        heatRow("M15", a.heatmap.M15) +
        heatRow("H1", a.heatmap.H1);
    }

    var conf = $("ms-confirms");
    if (conf) {
      var html = (a.confirms || []).map(function (c) {
        return '<div class="confirm-ok">✓ ' + c + "</div>";
      }).join("");
      html += (a.blockers || []).map(function (b) {
        return '<div class="text-xs" style="color:#f59e0b">✕ ' + b + "</div>";
      }).join("");
      conf.innerHTML = html || '<div class="text-muted text-xs">Scanning…</div>';
    }
  }

  function showWhy() {
    var a = state.analysis;
    var box = $("ms-why-box");
    if (!box) return;
    if (!a) {
      box.innerHTML = "<p>No analysis yet.</p>";
      box.classList.remove("hidden");
      return;
    }
    var title = a.entryTrigger ? "WHY ENTRY?" : "WHY WAITING?";
    box.innerHTML =
      "<h4 class='font-semibold mb-1'>" + title + "</h4>" +
      "<div class='text-[10px] text-muted mb-1'>Score " + a.score + "/100 · " + (a.model || "no model") + " · " + a.status + "</div>" +
      "<ul class='list-none space-y-1'>" +
      (a.why || []).map(function (w) {
        var isBlock = String(w).indexOf("BLOCK") >= 0;
        return "<li class='text-sm'" + (isBlock ? " style='color:#f59e0b'" : "") + ">" +
          (isBlock ? "✕ " : "✓ ") + String(w).replace(/^BLOCK:\\s*/, "") + "</li>";
      }).join("") +
      "</ul>" +
      "<p class='text-muted text-xs mt-2'>Momentum scalper — real multi-TF OHLC. Not a profit guarantee.</p>";
    box.classList.remove("hidden");
  }

  function switchSym(sym) {
    if (sym !== "XAUUSD" && sym !== "BTCUSD") return;
    state.symbol = sym;
    document.querySelectorAll(".ms-sym-btn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-ms-sym") === sym);
    });
    refresh();
  }

  function start() {
    if (!$("view-scalper")) return;
    document.querySelectorAll(".ms-sym-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        switchSym(b.getAttribute("data-ms-sym"));
      });
    });
    if ($("ms-btn-why")) $("ms-btn-why").addEventListener("click", showWhy);
    if ($("ms-btn-refresh")) $("ms-btn-refresh").addEventListener("click", refresh);

    var obs = new MutationObserver(function () {
      var v = $("view-scalper");
      if (v && v.classList.contains("active")) {
        refresh();
        if (!state.timer) state.timer = setInterval(refresh, 15000);
      } else if (state.timer) {
        clearInterval(state.timer);
        state.timer = null;
      }
    });
    var v = $("view-scalper");
    if (v) obs.observe(v, { attributes: true, attributeFilter: ["class"] });

    document.querySelectorAll('.tab-btn[data-view="scalper"]').forEach(function (b) {
      b.addEventListener("click", function () {
        setTimeout(refresh, 100);
        if (!state.timer) state.timer = setInterval(refresh, 15000);
      });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  window.ApexMSUI = { refresh: refresh, state: state };
})();
