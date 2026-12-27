/** ApexEdge multi-market terminal */
(function () {
  var SYMS =
    typeof window.APEX_SUPPORTED_SYMBOLS !== "undefined"
      ? window.APEX_SUPPORTED_SYMBOLS
      : [
          { symbol: "XAUUSD", name: "Gold", category: "metals" },
          { symbol: "BTCUSD", name: "Bitcoin", category: "crypto" },
          { symbol: "EURUSD", name: "EUR/USD", category: "forex" },
          { symbol: "NAS100", name: "Nasdaq 100", category: "indices" }
        ];

  var state = {
    symbol: "XAUUSD",
    tf: "H1",
    category: "all",
    chart: null,
    candleSeries: null,
    priceLines: [],
    lastAnalysis: null,
    quotes: {},
    overlays: { crt: true, fvg: true, levels: true }
  };

  function $(id) {
    return document.getElementById(id);
  }
  function setText(id, v) {
    var el = $(id);
    if (el) el.textContent = v == null || v === "" ? "—" : String(v);
  }
  function fmt(n) {
    if (n == null || isNaN(n)) return "—";
    var dig = 2;
    if (state.symbol === "BTCUSD") dig = 1;
    if (state.symbol.indexOf("USD") === 3 && state.symbol.length === 6) dig = 5;
    if (state.symbol === "USDJPY") dig = 3;
    return Number(n).toFixed(dig);
  }

  function clock() {
    var el = $("live-clock");
    if (el)
      el.textContent =
        new Date().toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", hour12: false }) + " SAST";
  }

  function filteredSyms() {
    if (state.category === "all") return SYMS;
    return SYMS.filter(function (s) {
      return s.category === state.category;
    });
  }

  function renderSymChips() {
    var el = $("symbol-chips");
    if (!el) return;
    el.innerHTML = filteredSyms()
      .map(function (s) {
        var on = s.symbol === state.symbol;
        return (
          '<button type="button" data-symbol="' +
          s.symbol +
          '" class="px-2.5 py-1.5 text-xs rounded border ' +
          (on ? "chip-on border-gold text-gold" : "border-line text-slate-400") +
          '">' +
          s.symbol +
          "</button>"
        );
      })
      .join("");
    el.querySelectorAll("[data-symbol]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.symbol = btn.getAttribute("data-symbol");
        renderSymChips();
        loadQuotes();
        loadAnalysis();
      });
    });
  }

  function renderMarkets() {
    var list = $("markets-list");
    if (!list) return;
    var rows = filteredSyms()
      .map(function (s) {
        var q = state.quotes[s.symbol];
        var px = q && q.ok ? fmtNum(s.symbol, q.price) : "—";
        var pct = q && q.pct != null ? Number(q.pct) : null;
        var pctStr = pct != null ? (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%" : "—";
        var cls = pct != null ? (pct < 0 ? "text-red-400" : pct > 0 ? "text-emerald-400" : "") : "text-slate-500";
        return (
          '<button type="button" data-pick="' +
          s.symbol +
          '" class="w-full grid grid-cols-12 gap-1 px-3 py-2.5 text-left hover:bg-white/5 border-b border-line">' +
          '<div class="col-span-5"><div class="font-semibold text-sm">' +
          s.symbol +
          '</div><div class="text-[10px] text-slate-500">' +
          s.name +
          " · " +
          s.category +
          "</div></div>" +
          '<div class="col-span-3 text-right mono text-sm">' +
          px +
          "</div>" +
          '<div class="col-span-4 text-right mono text-sm ' +
          cls +
          '">' +
          pctStr +
          "</div></button>"
        );
      })
      .join("");
    list.innerHTML = rows || '<div class="p-4 text-slate-500 text-sm">No symbols</div>';
    list.querySelectorAll("[data-pick]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.symbol = btn.getAttribute("data-pick");
        renderSymChips();
        loadAnalysis();
        document.querySelectorAll("[data-nav]").forEach(function (b) {
          b.classList.toggle("nav-active", b.getAttribute("data-nav") === "overview");
        });
        document.querySelectorAll("[data-view]").forEach(function (p) {
          p.classList.toggle("hidden", p.getAttribute("data-view") !== "overview");
        });
      });
    });
  }

  function fmtNum(sym, n) {
    if (n == null || isNaN(n)) return "—";
    var dig = 2;
    if (sym === "BTCUSD") dig = 1;
    if (/^(EUR|GBP|AUD|NZD|USD)/.test(sym) && sym.length === 6) dig = 5;
    if (sym === "USDJPY") dig = 3;
    return Number(n).toFixed(dig);
  }

  async function loadQuotes() {
    try {
      var r = await fetch("/api/price", { cache: "no-store" });
      var data = await r.json();
      if (data && data.quotes) {
        state.quotes = data.quotes;
        renderMarkets();
        var q = data.quotes[state.symbol];
        if (q && q.ok) setText("hdr-price", fmtNum(state.symbol, q.price));
        setText("feed-status", (data.provider || "mixed") + " · " + (data.universeSize || "?") + " markets · reference only");
      }
    } catch (e) {
      setText("feed-status", "Quote feed error");
    }
  }

  function initNav() {
    document.querySelectorAll("[data-nav]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var view = btn.getAttribute("data-nav");
        document.querySelectorAll("[data-nav]").forEach(function (b) {
          b.classList.toggle("nav-active", b === btn);
        });
        document.querySelectorAll("[data-view]").forEach(function (pane) {
          pane.classList.toggle("hidden", pane.getAttribute("data-view") !== view);
        });
        if (view === "chart" && state.chart) setTimeout(function () { state.chart.timeScale().fitContent(); }, 50);
        if (view === "markets") loadQuotes();
        if (view === "chart" || view === "overview" || view === "crt" || view === "ai") loadAnalysis();
      });
    });
    document.querySelectorAll("[data-cat]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.category = btn.getAttribute("data-cat");
        document.querySelectorAll("[data-cat]").forEach(function (b) {
          b.classList.toggle("chip-on", b === btn);
        });
        renderSymChips();
        renderMarkets();
      });
    });
  }

  function initChart() {
    var el = $("chart-container");
    if (!el || typeof LightweightCharts === "undefined") return;
    state.chart = LightweightCharts.createChart(el, {
      layout: { background: { color: "#0a0a0c" }, textColor: "#9ca3af" },
      grid: { vertLines: { color: "#1a1a1e" }, horzLines: { color: "#1a1a1e" } },
      rightPriceScale: { borderColor: "#1a1a1e" },
      timeScale: { borderColor: "#1a1a1e", timeVisible: true },
      width: el.clientWidth,
      height: Math.max(360, Math.min(520, window.innerHeight * 0.45))
    });
    state.candleSeries = state.chart.addCandlestickSeries({
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderUpColor: "#22c55e",
      borderDownColor: "#ef4444",
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444"
    });
    window.addEventListener("resize", function () {
      if (state.chart && el) state.chart.applyOptions({ width: el.clientWidth });
    });
  }

  function clearLines() {
    state.priceLines.forEach(function (pl) {
      try {
        state.candleSeries.removePriceLine(pl);
      } catch (e) {}
    });
    state.priceLines = [];
  }
  function addLine(price, color, title) {
    if (!state.candleSeries || price == null || isNaN(price)) return;
    state.priceLines.push(
      state.candleSeries.createPriceLine({
        price: price,
        color: color,
        lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dashed,
        axisLabelVisible: true,
        title: title
      })
    );
  }

  async function loadAnalysis() {
    setText("feed-status", "Scanning " + state.symbol + "…");
    try {
      var r = await fetch(
        "/api/chart-analysis?symbol=" + encodeURIComponent(state.symbol) + "&tf=" + encodeURIComponent(state.tf),
        { cache: "no-store" }
      );
      var data = await r.json();
      state.lastAnalysis = data;
      if (!data.ok) {
        setText("sig-decision", "NO TRADE");
        setText("sig-reason", data.error || "Feed unavailable");
        setText("ai-why", data.detail || data.error || "—");
        return;
      }
      if (state.candleSeries && data.series) {
        state.candleSeries.setData(data.series);
        state.chart.timeScale().fitContent();
        clearLines();
        var o = data.overlays || {};
        if (state.overlays.crt && o.crt) {
          addLine(o.crt.high, "#d4a017", "CRT H");
          addLine(o.crt.low, "#d4a017", "CRT L");
        }
        if (state.overlays.levels && o.levels) {
          addLine(o.levels.entry, "#3b82f6", "Entry");
          addLine(o.levels.sl, "#ef4444", "SL");
          addLine(o.levels.tp1, "#22c55e", "TP1");
        }
      }
      var sig = data.signal || {};
      var dec = sig.decision || "NO_TRADE";
      setText("sig-decision", dec);
      setText("sig-conf", sig.confidence != null ? sig.confidence + "/100" : "—");
      setText("sig-reason", sig.reason || sig.explanation || "—");
      setText("ov-symbol", data.symbol);
      setText("ov-price", fmtNum(data.symbol, data.lastPrice));
      setText("hdr-price", fmtNum(data.symbol, data.lastPrice));
      setText("ov-decision", dec);
      setText("ov-conf", sig.confidence != null ? sig.confidence + "/100" : "—");
      setText("lv-entry", fmtNum(data.symbol, sig.entry));
      setText("lv-sl", fmtNum(data.symbol, sig.sl));
      setText("lv-tp1", fmtNum(data.symbol, sig.tp1));
      setText("lv-tp2", fmtNum(data.symbol, sig.tp2));
      setText("lv-rr", sig.rr1 != null ? Number(sig.rr1).toFixed(2) : "—");
      setText("crt-phase", (data.crt && data.crt.phase) || "—");
      setText("crt-bias", (data.crt && data.crt.bias) || "—");
      setText("crt-summary", (data.crt && data.crt.summary) || "—");
      setText("crt-explain", (data.crt && data.crt.explanation) || "—");
      setText("ai-why", sig.explanation || sig.reason || "—");
      setText(
        "feed-status",
        data.source + " · " + data.feed + " · " + data.candleCount + " bars · " + data.durationMs + "ms"
      );
    } catch (e) {
      setText("feed-status", "Network error");
    }
  }

  function initControls() {
    document.querySelectorAll("[data-tf]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.tf = btn.getAttribute("data-tf");
        document.querySelectorAll("[data-tf]").forEach(function (b) {
          b.classList.toggle("chip-on", b === btn);
        });
        loadAnalysis();
      });
    });
    var scan = $("btn-scan");
    if (scan) scan.addEventListener("click", loadAnalysis);
  }

  function initRisk() {
    var btn = $("btn-risk");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var bal = parseFloat(($("risk-bal") || {}).value) || 0;
      var pct = parseFloat(($("risk-pct") || {}).value) || 0.25;
      var entry = parseFloat(($("risk-entry") || {}).value);
      var sl = parseFloat(($("risk-sl") || {}).value);
      var tp = parseFloat(($("risk-tp") || {}).value);
      var riskAmt = bal * (pct / 100);
      var dist = Math.abs(entry - sl);
      var reward = Math.abs(tp - entry);
      var rr = dist > 0 ? reward / dist : 0;
      setText("risk-out-amt", "R " + riskAmt.toFixed(2));
      setText("risk-out-dist", isFinite(dist) ? dist.toFixed(2) : "—");
      setText("risk-out-rr", isFinite(rr) ? rr.toFixed(2) : "—");
      setText("risk-out-reward", isFinite(reward) ? reward.toFixed(2) : "—");
    });
  }

  function boot() {
    clock();
    setInterval(clock, 1000);
    initNav();
    initChart();
    initControls();
    initRisk();
    renderSymChips();
    loadQuotes();
    loadAnalysis();
    setInterval(loadQuotes, 20000);
    setInterval(loadAnalysis, 120000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
