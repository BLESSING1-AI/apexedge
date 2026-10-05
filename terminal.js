/**
 * ApexEdge Terminal — Lightweight Charts + multi-stage entry engine
 */
(function () {
  var SUPPORTED = (window.APEX_SYMBOL_IDS || ["XAUUSD", "BTCUSD"]);
  var state = {
    symbol: "XAUUSD",
    tf: "H1",
    live: false,
    lastUpdate: null,
    candles: [],
    quote: null,
    analysis: null,
    chart: null,
    series: null,
    pollTimer: null,
    ohlcTimer: null,
    emaLines: {},
    priceLines: [],
    overlays: {
      ema9: false,
      ema21: true,
      ema50: true,
      ema200: false,
      structure: true,
      levels: true
    }
  };

  var htfCache = { symbol: null, candles: null, at: 0 };

  function runEngine(candles, quote) {
    if (window.ApexEntryEngine && typeof window.ApexEntryEngine.analyze === "function") {
      var htf = htfCache.candles && htfCache.symbol === state.symbol ? htfCache.candles : candles;
      return window.ApexEntryEngine.analyze({
        symbol: state.symbol,
        entryCandles: candles,
        htfCandles: htf,
        quote: quote,
        newsPhase: (window.apexNewsPhase && window.apexNewsPhase()) || "NORMAL"
      });
    }
    return {
      regime: "UNCLEAR", bias: "NEUTRAL", strategy: "—", score: 0,
      status: "NO DATA", momentum: "—", structure: "—", liquidity: "—",
      session: "—", entry: null, sl: null, tp1: null, tp2: null, rr: null,
      confirms: [], why: ["Entry engine not loaded"], blockers: ["Load entry-engine.js"],
      swingHigh: null, swingLow: null, e9: null, e21: null, e50: null, e200: null
    };
  }

  function pickLinkedEvent() {
    var list = [];
    var raw = window._aeLastCalendarEvents || window.ALL_EVENTS || [];
    var now = Date.now();
    for (var i = 0; i < raw.length; i++) {
      var e = raw[i];
      var ts = e.timestamp || (e.datetime ? new Date(e.datetime).getTime() : e.time ? new Date(e.time).getTime() : 0);
      if (!ts) continue;
      if (ts < now - 60 * 60000) continue;
      if (ts > now + 48 * 3600000) continue;
      var full = Object.assign({}, e, {
        name: e.event || e.name,
        time: e.datetime || e.time,
        timestamp: ts
      });
      if (window.ApexEventIntelligence && typeof window.ApexEventIntelligence.classifyEvent === "function") {
        var c = window.ApexEventIntelligence.classifyEvent(full);
        if (c.level === "HIGH" || c.level === "CRITICAL") list.push(full);
      } else {
        list.push(full);
      }
    }
    list.sort(function (a, b) {
      return (a.timestamp || 0) - (b.timestamp || 0);
    });
    return list[0] || null;
  }

  function resolveEvent() {
    var ev = null;
    if (window._aeLastCalendarEvents && window._aeLastCalendarEvents.length) {
      var now = Date.now();
      var cands = window._aeLastCalendarEvents.filter(function (e) {
        var ts = e.timestamp || (e.time ? new Date(e.time).getTime() : 0);
        if (!ts || ts < now - 90 * 60000) return false;
        if (!window.ApexEventIntelligence) return true;
        var c = window.ApexEventIntelligence.classifyEvent(e);
        var r = window.ApexEventIntelligence.assetRelevance(state.symbol, e.currency || e.country);
        return (c.level === "HIGH" || c.level === "CRITICAL") && r.relevance !== "LOW";
      });
      cands.sort(function (a, b) {
        return (a.timestamp || 0) - (b.timestamp || 0);
      });
      ev = cands[0] || null;
    }
    if (!ev) ev = pickLinkedEvent();
    return ev;
  }

  function runEventIntel() {
    if (!window.ApexEventIntelligence || typeof window.ApexEventIntelligence.run !== "function") {
      runMarketDirector();
      return;
    }
    var price = state.quote && state.quote.price != null ? state.quote.price : null;
    var src = state.quote && state.quote.source;
    var age = state.quote && state.quote.age_ms;
    var mStatus = "OFFLINE";
    if (state.quote && state.quote.ok !== false && price != null) {
      if (state.quote.proxy || state.quote.status === "PROXY") mStatus = "PROXY";
      else if (src === "bridge" && (age == null || age < 5000)) mStatus = "LIVE";
      else if (src === "bridge") mStatus = "NEAR-LIVE";
      else if (src === "twelvedata" || src === "coinbase") mStatus = "NEAR-LIVE";
      else mStatus = "NEAR-LIVE";
    }
    if (typeof window.ApexEventIntelligence.setMarketFeed === "function") {
      window.ApexEventIntelligence.setMarketFeed(mStatus, src || null);
    }
    var ev = resolveEvent();
    try {
      window.ApexEventIntelligence.run({
        symbol: state.symbol,
        analysis: state.analysis,
        price: price,
        event: ev
      });
    } catch (err) {
      console.warn("event intel", err);
    }
    runMarketDirector(ev, mStatus);
  }

  function runMarketDirector(ev, mStatus) {
    if (!window.ApexMarketIntelligence || typeof window.ApexMarketIntelligence.run !== "function") return;
    try {
      window.ApexMarketIntelligence.run({
        symbol: state.symbol,
        analysis: state.analysis,
        candles: state.candles,
        quote: state.quote,
        price: state.quote && state.quote.price,
        event: ev || resolveEvent(),
        events: window._aeLastCalendarEvents || [],
        marketStatus: mStatus || (state.live ? "NEAR-LIVE" : "OFFLINE"),
        newsStatus: (window.ApexEventIntelligence && window.ApexEventIntelligence.getState
          ? (window.ApexEventIntelligence.getState().newsFeed || {}).status
          : null) || "UNKNOWN"
      });
    } catch (e) {
      console.warn("market intelligence", e);
    }
  }

  function notifyAnalysis() {
    if (window.ApexPWA && typeof window.ApexPWA.maybeNotify === "function" && state.analysis) {
      try {
        if (!state.analysis.symbol) state.analysis.symbol = state.symbol;
        window.ApexPWA.maybeNotify(state.analysis, "entry");
      } catch (e) {}
    }
    runEventIntel();
  }

  async function loadHtf() {
    try {
      var tf = state.symbol === "BTCUSD" ? "H1" : "H4";
      var r = await fetch("/api/ohlc?symbol=" + encodeURIComponent(state.symbol) + "&tf=" + tf + "&_=" + Date.now());
      var data = await r.json();
      if (data.ok && data.candles && data.candles.length) {
        htfCache = { symbol: state.symbol, candles: data.candles, at: Date.now() };
        if (state.candles && state.candles.length) {
          state.analysis = runEngine(state.candles, state.quote);
          renderPanels();
          drawOverlays();
          notifyAnalysis();
        }
      }
    } catch (e) {}
  }

  function $(id) { return document.getElementById(id); }

  function setFeedStatus(ok, detail) {
    var dot = $("term-live-dot");
    var txt = $("term-live-text");
    if (!dot || !txt) return;
    if (ok) {
      var isProxy = /proxy/i.test(String(detail || ""));
      dot.className = isProxy ? "live-dot" : "live-dot on";
      if (isProxy) dot.style.background = "var(--warn)";
      else dot.style.background = "";
      txt.textContent = (isProxy ? "PROXY" : "LIVE") + (detail ? " · " + detail : "");
      state.live = !isProxy;
    } else {
      dot.className = "live-dot off";
      dot.style.background = "";
      txt.textContent = detail || "DISCONNECTED";
      state.live = false;
    }
  }

  function initChart() {
    var el = $("ae-chart");
    if (!el || !window.LightweightCharts) return;
    state.chart = window.LightweightCharts.createChart(el, {
      layout: { background: { color: "#050505" }, textColor: "#6b7a6b" },
      grid: { vertLines: { color: "#121812" }, horzLines: { color: "#121812" } },
      rightPriceScale: { borderColor: "#1a221a" },
      timeScale: { borderColor: "#1a221a", timeVisible: true },
      crosshair: { mode: 0 }
    });
    state.series = state.chart.addCandlestickSeries({
      upColor: "#22c55e", downColor: "#ef4444",
      borderUpColor: "#22c55e", borderDownColor: "#ef4444",
      wickUpColor: "#22c55e", wickDownColor: "#ef4444"
    });
    window.addEventListener("resize", function () {
      if (state.chart && el) state.chart.applyOptions({ width: el.clientWidth, height: el.clientHeight });
    });
  }

  function ema(values, period) {
    if (!values.length) return [];
    var k = 2 / (period + 1);
    var out = [values[0]];
    for (var i = 1; i < values.length; i++) out.push(values[i] * k + out[i - 1] * (1 - k));
    return out;
  }

  function clearPriceLines() {
    if (!state.series) return;
    (state.priceLines || []).forEach(function (pl) {
      try { state.series.removePriceLine(pl); } catch (e) {}
    });
    state.priceLines = [];
  }

  function drawOverlays() {
    if (!state.series || !state.candles.length) return;
    var closes = state.candles.map(function (c) { return c.close; });
    var times = state.candles.map(function (c) { return c.time; });
    function setEma(key, period, color) {
      if (state.emaLines[key]) {
        try { state.chart.removeSeries(state.emaLines[key]); } catch (e) {}
        state.emaLines[key] = null;
      }
      if (!state.overlays[key]) return;
      var vals = ema(closes, period);
      var line = state.chart.addLineSeries({ color: color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      line.setData(times.map(function (t, i) { return { time: t, value: vals[i] }; }));
      state.emaLines[key] = line;
    }
    setEma("ema9", 9, "#a78bfa");
    setEma("ema21", 21, "#22c55e");
    setEma("ema50", 50, "#eab308");
    setEma("ema200", 200, "#60a5fa");
    clearPriceLines();
    var a = state.analysis;
    if (a && state.overlays.levels) {
      if (a.entry != null) state.priceLines.push(state.series.createPriceLine({ price: a.entry, color: "#22c55e", lineWidth: 1, title: "Entry" }));
      if (a.sl != null) state.priceLines.push(state.series.createPriceLine({ price: a.sl, color: "#ef4444", lineWidth: 1, title: "SL" }));
      if (a.tp1 != null) state.priceLines.push(state.series.createPriceLine({ price: a.tp1, color: "#3b82f6", lineWidth: 1, title: "TP1" }));
      if (a.tp2 != null) state.priceLines.push(state.series.createPriceLine({ price: a.tp2, color: "#6366f1", lineWidth: 1, title: "TP2" }));
    }
  }

  function renderPanels() {
    var a = state.analysis || {};
    function t(id, v) { var el = $(id); if (el) el.textContent = v != null && v !== "" ? v : "—"; }
    t("term-sym", state.symbol);
    t("intel-regime", a.regime);
    t("intel-bias", a.bias);
    t("intel-strategy", a.strategy);
    t("intel-score", a.score != null ? a.score + "/100" : "—");
    t("intel-model", a.model);
    t("intel-status", a.status);
    t("intel-momentum", a.momentum);
    t("intel-structure", a.structure);
    t("intel-liquidity", a.liquidity);
    t("intel-session", a.session);
    t("setup-symbol", state.symbol);
    t("setup-bias", a.bias);
    t("setup-status", a.status);
    t("setup-entry", a.entry != null ? Number(a.entry).toFixed(2) : "—");
    t("setup-sl", a.sl != null ? Number(a.sl).toFixed(2) : "—");
    t("setup-tp1", a.tp1 != null ? Number(a.tp1).toFixed(2) : "—");
    t("setup-tp2", a.tp2 != null ? Number(a.tp2).toFixed(2) : "—");
    t("setup-rr", a.rr != null ? a.rr : "—");
    var conf = $("setup-confirms");
    if (conf) {
      var lines = a.confirms || [];
      conf.innerHTML = lines.length
        ? lines.map(function (x) { return "<div class='confirm-ok'>✓ " + x + "</div>"; }).join("")
        : "<div class=\"text-muted text-xs\">No confirmations yet</div>";
    }
  }

  function applyCandles(candles) {
    state.candles = candles;
    if (state.series) {
      state.series.setData(candles.map(function (c) {
        return { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close };
      }));
      state.chart.timeScale().fitContent();
    }
    state.analysis = runEngine(candles, state.quote);
    renderPanels();
    drawOverlays();
    notifyAnalysis();
  }

  function updateLastCandle(quote) {
    state.quote = quote;
    if (quote && quote.price != null) {
      tprice(quote);
    }
    if (state.candles && state.candles.length && quote && quote.price != null) {
      var last = state.candles[state.candles.length - 1];
      last.close = quote.price;
      if (quote.price > last.high) last.high = quote.price;
      if (quote.price < last.low) last.low = quote.price;
      if (state.series) state.series.update({ time: last.time, open: last.open, high: last.high, low: last.low, close: last.close });
    }
    state.analysis = runEngine(state.candles, state.quote);
    renderPanels();
    notifyAnalysis();
  }

  function tprice(q) {
    function t(id, v) { var el = $(id); if (el) el.textContent = v; }
    t("term-price", q.price != null ? Number(q.price).toFixed(2) : "—");
    var pct = q.pct != null ? Number(q.pct) : null;
    var pctEl = $("term-pct");
    if (pctEl) {
      pctEl.textContent = pct != null ? ((pct >= 0 ? "+" : "") + pct.toFixed(2) + "%") : "—";
      pctEl.className = "text-sm " + (pct == null ? "text-muted" : pct >= 0 ? "buy" : "sell");
    }
    /* Never invent bid/ask */
    t("term-bid", q.bid != null && isFinite(Number(q.bid)) ? Number(q.bid).toFixed(2) : "—");
    t("term-ask", q.ask != null && isFinite(Number(q.ask)) ? Number(q.ask).toFixed(2) : "—");
    var spr = null;
    if (q.spread != null && isFinite(Number(q.spread))) spr = Number(q.spread);
    else if (q.bid != null && q.ask != null && isFinite(q.bid) && isFinite(q.ask)) spr = Number(q.ask) - Number(q.bid);
    t("term-spread", spr != null ? spr.toFixed(2) : "—");
    t("term-updated", q.at ? String(q.at).slice(11, 19) : "—");

    var feedLabel = q.feed || q.source || "";
    if (q.proxy || q.status === "PROXY") {
      setFeedStatus(true, "proxy:" + feedLabel + " ≠ broker");
    } else {
      setFeedStatus(true, (q.source || "") + (feedLabel ? ":" + feedLabel : ""));
    }
  }

  async function loadOHLC() {
    setFeedStatus(false, "Loading…");
    try {
      var r = await fetch("/api/ohlc?symbol=" + encodeURIComponent(state.symbol) + "&tf=" + encodeURIComponent(state.tf) + "&_=" + Date.now());
      var data = await r.json();
      if (!data.ok || !data.candles || !data.candles.length) {
        setFeedStatus(false, data.error || "No candles");
        if (window.ApexEventIntelligence) window.ApexEventIntelligence.setMarketFeed("OFFLINE", data.error || "ohlc");
        return;
      }
      applyCandles(data.candles);
      setFeedStatus(true, data.source || "ohlc");
      loadHtf();
    } catch (e) {
      setFeedStatus(false, e.message || "OHLC error");
      if (window.ApexEventIntelligence) window.ApexEventIntelligence.setMarketFeed("OFFLINE", e.message);
    }
  }

  async function loadQuote() {
    try {
      var r = await fetch("/api/price?_=" + Date.now());
      var data = await r.json();
      var q = data && data.quotes && data.quotes[state.symbol];
      if (q && q.ok) updateLastCandle(q);
      else if (window.ApexEventIntelligence) window.ApexEventIntelligence.setMarketFeed("DELAYED", "quote incomplete");
    } catch (e) {
      if (window.ApexEventIntelligence) window.ApexEventIntelligence.setMarketFeed("OFFLINE", "price fetch");
    }
  }

  function showWhy() {
    var a = state.analysis;
    var box = $("why-box");
    if (!box) return;
    if (!a) { box.innerHTML = "<p>No analysis yet.</p>"; box.classList.remove("hidden"); return; }
    var mid = window.ApexMarketIntelligence && window.ApexMarketIntelligence.getState
      ? window.ApexMarketIntelligence.getState().lastPacket
      : null;
    var title = (a.status && a.status.indexOf("NO TRADE") >= 0) ? "WHY NO TRADE?" : ("WHY " + (a.bias === "NEUTRAL" ? "WAIT" : a.bias) + "?");
    var extra = "";
    if (mid && mid.why && mid.why.length) {
      extra =
        "<h4 class='font-semibold mb-1 mt-3'>Market Intelligence</h4>" +
        "<ul class='list-none space-y-1'>" +
        mid.why.map(function (w) { return "<li class='text-sm'>• " + w + "</li>"; }).join("") +
        "</ul>";
    }
    var feedNote = "";
    if (state.quote && (state.quote.proxy || state.quote.status === "PROXY")) {
      feedNote = "<p class='text-xs mt-2' style='color:var(--warn)'>Price feed is a PROXY (e.g. PAXG), not your broker XAUUSD. Levels may differ by several dollars.</p>";
    }
    box.innerHTML =
      "<h4 class='font-semibold mb-1'>" + title + "</h4>" +
      "<div class='text-[10px] text-muted mb-1'>Score " + a.score + "/100 · " + (a.model || "no model") + "</div>" +
      "<ul class='list-none space-y-1'>" + (a.why || []).map(function (w) {
        var isBlock = String(w).indexOf("BLOCK") >= 0;
        return "<li class='text-sm'" + (isBlock ? " style='color:#f59e0b'" : "") + ">" + (isBlock ? "✕ " : "✓ ") + String(w).replace(/^BLOCK:\\s*/, "") + "</li>";
      }).join("") + "</ul>" +
      extra +
      feedNote +
      "<p class='text-muted text-xs mt-2'>Analysis on the active feed only — not a guarantee vs your broker.</p>";
    box.classList.remove("hidden");
  }

  function switchSymbol(sym) {
    if (SUPPORTED.indexOf(sym) < 0) return;
    state.symbol = sym;
    document.querySelectorAll(".sym-btn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-sym") === sym);
    });
    loadOHLC();
    loadQuote();
  }

  function switchTf(tf) {
    state.tf = tf;
    document.querySelectorAll(".tf-btn").forEach(function (b) {
      if (b.getAttribute("data-tf")) b.classList.toggle("active", b.getAttribute("data-tf") === tf);
    });
    loadOHLC();
  }

  function bindOverlayToggles() {
    document.querySelectorAll("[data-overlay]").forEach(function (btn) {
      var key = btn.getAttribute("data-overlay");
      btn.classList.toggle("active", !!state.overlays[key]);
      btn.addEventListener("click", function () {
        state.overlays[key] = !state.overlays[key];
        btn.classList.toggle("active", state.overlays[key]);
        drawOverlays();
      });
    });
  }

  function start() {
    if (!$("ae-chart")) return;
    initChart();
    loadOHLC();
    loadQuote();
    if (state.pollTimer) clearInterval(state.pollTimer);
    if (state.ohlcTimer) clearInterval(state.ohlcTimer);
    state.pollTimer = setInterval(loadQuote, 5000);
    state.ohlcTimer = setInterval(loadOHLC, 60000);

    document.querySelectorAll(".sym-btn").forEach(function (b) {
      if (b.classList.contains("ms-sym-btn")) return;
      b.addEventListener("click", function () { switchSymbol(b.getAttribute("data-sym")); });
    });
    document.querySelectorAll(".tf-btn").forEach(function (b) {
      if (b.getAttribute("data-tf")) {
        b.addEventListener("click", function () { switchTf(b.getAttribute("data-tf")); });
      }
    });
    bindOverlayToggles();
    if ($("btn-why")) $("btn-why").addEventListener("click", showWhy);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.ApexTerminal = { state: state, loadOHLC: loadOHLC, switchSymbol: switchSymbol, runEventIntel: runEventIntel, runMarketDirector: runMarketDirector };
})();
