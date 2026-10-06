/**
 * ApexEdge Terminal — chart + price-action engine
 */
(function () {
  var SUPPORTED = window.APEX_SYMBOL_IDS || ["XAUUSD", "BTCUSD"];
  var state = {
    symbol: "XAUUSD",
    tf: "H1",
    live: false,
    candles: [],
    quote: null,
    analysis: null,
    chart: null,
    series: null,
    pollTimer: null,
    ohlcTimer: null,
    priceLines: [],
    overlays: { levels: true }
  };
  var htfCache = { symbol: null, candles: null, at: 0 };

  function $(id) {
    return document.getElementById(id);
  }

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
    return { bias: "NEUTRAL", status: "NO DATA", score: 0, why: ["Entry engine not loaded"], confirms: [] };
  }

  function clearPriceLines() {
    if (!state.series) return;
    (state.priceLines || []).forEach(function (pl) {
      try { state.series.removePriceLine(pl); } catch (e) {}
    });
    state.priceLines = [];
  }

  function drawLevels() {
    if (!state.series || !state.overlays.levels) return;
    clearPriceLines();
    var a = state.analysis;
    if (!a) return;
    function add(price, color, title) {
      if (price == null || !isFinite(Number(price))) return;
      try {
        state.priceLines.push(state.series.createPriceLine({ price: Number(price), color: color, lineWidth: 1, title: title }));
      } catch (e) {}
    }
    add(a.entry, "#22c55e", "Entry");
    add(a.sl, "#ef4444", "SL");
    add(a.tp1, "#3b82f6", "TP1");
    add(a.tp2, "#6366f1", "TP2");
    add(a.tp3, "#8b5cf6", "TP3");
    if (a.swingHigh) add(a.swingHigh, "#64748b", "SH");
    if (a.swingLow) add(a.swingLow, "#64748b", "SLW");
  }

  function renderPanels() {
    var a = state.analysis || {};
    function t(id, v) {
      var el = $(id);
      if (el) el.textContent = v != null && v !== "" ? v : "—";
    }
    t("term-sym", state.symbol);
    t("intel-regime", a.regime);
    t("intel-bias", a.bias);
    t("intel-strategy", a.strategy || a.model);
    var scoreTxt = a.score != null ? a.score + "/100" : "—";
    if (a.grade) scoreTxt += " · " + a.grade;
    t("intel-score", scoreTxt);
    t("intel-status", a.status);
    t("intel-momentum", a.momentum);
    t("intel-structure", a.structure);
    t("intel-liquidity", a.liquidity);
    t("intel-session", a.session);
    t("setup-symbol", state.symbol);
    t("setup-bias", a.bias);
    t("setup-status", a.status + (a.grade ? " · " + a.grade : ""));
    t("setup-entry", a.entry != null ? Number(a.entry).toFixed(2) : "—");
    var ot = a.orderType || "—";
    var op = a.orderPrice != null ? Number(a.orderPrice).toFixed(2) : "";
    t("setup-order-type", ot + (op ? " @ " + op : ""));
    var oi = $("setup-order-instruction");
    if (oi) {
      var line = a.orderInstruction || "";
      if (a.orderAltType && a.orderAltPrice != null)
        line += (line ? " · " : "") + "Alt: " + a.orderAltType + " @ " + Number(a.orderAltPrice).toFixed(2);
      if (a.invalidation) line += (line ? " · " : "") + "Invalid: " + a.invalidation;
      oi.textContent = line || "—";
    }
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
    drawLevels();
    notifyAnalysis();
  }

  function updateLastCandle(quote) {
    state.quote = quote;
    if (quote && quote.price != null) tprice(quote);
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
    function t(id, v) {
      var el = $(id);
      if (el) el.textContent = v;
    }
    t("term-price", q.price != null ? Number(q.price).toFixed(2) : "—");
    var pct = q.pct != null ? Number(q.pct) : null;
    var pctEl = $("term-pct");
    if (pctEl) {
      pctEl.textContent = pct != null ? (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%" : "—";
      pctEl.className = "text-sm " + (pct == null ? "text-muted" : pct >= 0 ? "buy" : "sell");
    }
    t("term-bid", q.bid != null && isFinite(Number(q.bid)) ? Number(q.bid).toFixed(2) : "—");
    t("term-ask", q.ask != null && isFinite(Number(q.ask)) ? Number(q.ask).toFixed(2) : "—");
    var spr = null;
    if (q.spread != null && isFinite(Number(q.spread))) spr = Number(q.spread);
    else if (q.bid != null && q.ask != null) spr = Number(q.ask) - Number(q.bid);
    t("term-spread", spr != null ? spr.toFixed(2) : "—");
    var feedLabel = q.feed || q.source || "";
    if (q.proxy || q.status === "PROXY") setFeedStatus(true, "proxy:" + feedLabel + " ≠ broker");
    else setFeedStatus(true, (q.source || "") + (feedLabel ? ":" + feedLabel : ""));
  }

  function notifyAnalysis() {
    if (window.ApexPWA && typeof window.ApexPWA.maybeNotify === "function" && state.analysis) {
      try {
        if (!state.analysis.symbol) state.analysis.symbol = state.symbol;
        window.ApexPWA.maybeNotify(state.analysis, "entry");
      } catch (e) {}
    }
    if (window.ApexBoot && window.ApexBoot.runHarvest) {
      try { window.ApexBoot.runHarvest(); } catch (e2) {}
    }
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
          drawLevels();
        }
      }
    } catch (e) {}
  }

  async function loadOHLC() {
    setFeedStatus(false, "Loading…");
    try {
      var r = await fetch("/api/ohlc?symbol=" + encodeURIComponent(state.symbol) + "&tf=" + encodeURIComponent(state.tf) + "&_=" + Date.now());
      var data = await r.json();
      if (!data.ok || !data.candles || !data.candles.length) {
        setFeedStatus(false, data.error || "No candles");
        return;
      }
      applyCandles(data.candles);
      setFeedStatus(true, data.source || "ohlc");
      loadHtf();
    } catch (e) {
      setFeedStatus(false, e.message || "OHLC error");
    }
  }

  async function loadQuote() {
    try {
      var r = await fetch("/api/price?_=" + Date.now());
      var data = await r.json();
      var q = data && data.quotes && data.quotes[state.symbol];
      if (q && q.ok) updateLastCandle(q);
    } catch (e) {}
  }

  function showWhy() {
    var a = state.analysis;
    var box = $("why-box");
    if (!box) return;
    if (!a) { box.innerHTML = "<p>No analysis yet.</p>"; box.classList.remove("hidden"); return; }
    var title = a.status && String(a.status).indexOf("NO TRADE") >= 0 ? "WHY NO TRADE?" : "WHY " + (a.bias === "NEUTRAL" ? "WAIT" : a.bias) + "?";
    var inv = a.invalidation ? "<p class='text-sm mt-2'><strong>Invalidation:</strong> " + a.invalidation + "</p>" : "";
    var orderBit = "";
    if (a.orderType && a.orderType !== "NONE") {
      orderBit = "<p class='text-sm mt-2'><strong>Order:</strong> " + a.orderType + (a.orderPrice != null ? " @ " + Number(a.orderPrice).toFixed(2) : "") + "</p>";
    }
    box.innerHTML =
      "<h4 class='font-semibold mb-1'>" + title + "</h4>" +
      "<div class='text-[10px] text-muted mb-1'>Score " + a.score + "/100 · Grade " + (a.grade || "—") + " · " + (a.model || "no model") + "</div>" +
      "<ul class='list-none space-y-1'>" + (a.why || []).map(function (w) { return "<li class='text-sm'>• " + w + "</li>"; }).join("") + "</ul>" +
      inv + orderBit +
      "<p class='text-muted text-xs mt-2'>Price-action guidance only — not auto-trading.</p>";
    box.classList.remove("hidden");
  }

  function switchSymbol(sym) {
    if (SUPPORTED.indexOf(sym) < 0) return;
    state.symbol = sym;
    document.querySelectorAll(".sym-btn").forEach(function (b) {
      if (b.classList.contains("ms-sym-btn")) return;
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
    if ($("btn-why")) $("btn-why").addEventListener("click", showWhy);
    if ($("btn-refresh-chart")) $("btn-refresh-chart").addEventListener("click", function () { loadOHLC(); loadQuote(); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.ApexTerminal = { state: state, loadOHLC: loadOHLC, loadQuote: loadQuote, switchSymbol: switchSymbol };
})();
