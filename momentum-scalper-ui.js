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
      // allSettled-style: one TF failure must not blank the whole scalper
      var settled = await Promise.all(tfs.map(function (tf) {
        return fetchTf(sym, tf)
          .then(function (d) { return { tf: tf, ok: true, d: d }; })
          .catch(function (err) { return { tf: tf, ok: false, error: err && err.message }; });
      }));
      var bags = {};
      var src = "";
      var okCount = 0;
      var lastErr = "";
      settled.forEach(function (x) {
        if (x.ok && x.d && x.d.candles) {
          bags[x.tf] = x.d.candles;
          src = x.d.source || src;
          okCount++;
        } else if (x.error) {
          lastErr = x.error;
        }
      });
      state.bags = bags;
      if (!okCount) {
        setLive(false, lastErr || "OHLC unavailable");
        return;
      }
      if (!window.ApexMomentumScalper) {
        setLive(false, "Engine missing");
        return;
      }
      state.analysis = window.ApexMomentumScalper.analyze({ symbol: sym, bags: bags });
      setLive(true, src || ("partial " + okCount + "/4"));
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
    t("ms-momentum", a.momentum || "—");
    t("ms-direction", a.direction || "—");
    t("ms-score", a.score != null ? a.score + "/100" : "—");
    t("ms-market-state", a.marketState || "—");
    t("ms-model", a.model || "—");
    t("ms-extension", a.extensionLabel || "—");
    t("ms-entry-status", a.status || "—");
    t("ms-entry", a.entry != null ? a.entry : "—");
    t("ms-sl", a.sl != null ? a.sl : "—");
    t("ms-tp1", a.tp1 != null ? a.tp1 : "—");
    t("ms-tp2", a.tp2 != null ? a.tp2 : "—");
    t("ms-rr", a.rr != null ? a.rr : "—");

    var heat = $("ms-heatmap");
    if (heat && a.heatmap) {
      heat.innerHTML =
        heatRow("M1", a.heatmap.M1) +
        heatRow("M5", a.heatmap.M5) +
        heatRow("M15", a.heatmap.M15) +
        heatRow("H1", a.heatmap.H1);
    }
  }

  function bind() {
    var xau = $("ms-btn-xau");
    var btc = $("ms-btn-btc");
    if (xau) xau.addEventListener("click", function () {
      state.symbol = "XAUUSD";
      if (xau.classList) { xau.classList.add("active"); }
      if (btc && btc.classList) btc.classList.remove("active");
      refresh();
    });
    if (btc) btc.addEventListener("click", function () {
      state.symbol = "BTCUSD";
      if (btc.classList) { btc.classList.add("active"); }
      if (xau && xau.classList) xau.classList.remove("active");
      refresh();
    });
    var ref = $("ms-refresh");
    if (ref) ref.addEventListener("click", function () { refresh(); });
  }

  function start() {
    bind();
    refresh();
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(refresh, 30000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  window.ApexMomentumScalperUI = { refresh: refresh, state: state };
})();
