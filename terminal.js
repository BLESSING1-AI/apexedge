/**
 * ApexEdge Terminal — Lightweight Charts + intelligence (XAUUSD | BTCUSD only)
 * Copyright 2026 Rinoko Blessing Makaringe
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

  function $(id) { return document.getElementById(id); }

  function setFeedStatus(ok, detail) {
    var dot = $("term-live-dot");
    var txt = $("term-live-text");
    if (!dot || !txt) return;
    if (ok) {
      dot.className = "live-dot on";
      txt.textContent = "LIVE" + (detail ? " · " + detail : "");
      state.live = true;
    } else {
      dot.className = "live-dot off";
      txt.textContent = detail || "DISCONNECTED";
      state.live = false;
    }
  }

  function ema(values, period) {
    var k = 2 / (period + 1);
    var out = [];
    var e = values[0];
    for (var i = 0; i < values.length; i++) {
      e = i === 0 ? values[0] : values[i] * k + e * (1 - k);
      out.push(e);
    }
    return out;
  }

  function sessionName() {
    if (state.symbol === "BTCUSD") return "24/7";
    var h = new Date().getUTCHours();
    if (h < 7) return "ASIA";
    if (h < 12) return "LONDON";
    if (h < 16) return "LONDON / NY";
    if (h < 21) return "NEW YORK";
    return "ASIA";
  }

  function sessionOk() {
    if (state.symbol === "BTCUSD") return true;
    var h = new Date().getUTCHours();
    return h >= 7 && h < 21;
  }

  function computeAnalysis(candles, quote) {
    if (!candles || candles.length < 30) {
      return {
        regime: "DATA UNAVAILABLE",
        bias: "—",
        strategy: "—",
        score: 0,
        status: "NO DATA",
        momentum: "—",
        structure: "—",
        liquidity: "—",
        session: sessionName(),
        news: "—",
        entry: null, sl: null, tp1: null, tp2: null, rr: null,
        confirms: [],
        why: ["Insufficient candle history"],
        atr: null, rsi: null,
        swingHigh: null, swingLow: null
      };
    }
    var closes = candles.map(function (c) { return c.close; });
    var highs = candles.map(function (c) { return c.high; });
    var lows = candles.map(function (c) { return c.low; });
    var n = closes.length;
    var last = closes[n - 1];
    var e9 = ema(closes, 9);
    var e21 = ema(closes, 21);
    var e50 = ema(closes, 50);
    var e200 = closes.length >= 200 ? ema(closes, 200) : null;

    var trs = [];
    for (var i = 1; i < n; i++) {
      trs.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
    }
    var atr = 0;
    for (var j = trs.length - 14; j < trs.length; j++) if (j >= 0) atr += trs[j];
    atr = atr / 14;

    var gains = 0, losses = 0;
    for (var r = n - 14; r < n; r++) {
      var d = closes[r] - closes[r - 1];
      if (d >= 0) gains += d; else losses -= d;
    }
    var rs = losses === 0 ? 100 : gains / losses;
    var rsi = 100 - 100 / (1 + rs);

    var bullEma = e21[n - 1] > e50[n - 1] && last > e21[n - 1];
    var bearEma = e21[n - 1] < e50[n - 1] && last < e21[n - 1];
    var swingHigh = Math.max.apply(null, highs.slice(-20));
    var swingLow = Math.min.apply(null, lows.slice(-20));
    var bosBull = last > swingHigh * 0.999 && closes[n - 2] <= swingHigh;
    var bosBear = last < swingLow * 1.001 && closes[n - 2] >= swingLow;

    var body = Math.abs(candles[n - 1].close - candles[n - 1].open);
    var range = candles[n - 1].high - candles[n - 1].low || 1;
    var displacement = body / range >= 0.6;

    var regime = "TRANSITION";
    if (bullEma && rsi > 55) regime = "BULLISH MOMENTUM";
    else if (bearEma && rsi < 45) regime = "BEARISH MOMENTUM";
    else if (Math.abs(e21[n - 1] - e50[n - 1]) / last < 0.002) regime = "COMPRESSION / RANGE";
    else if (atr > (last * 0.008)) regime = "HIGH VOLATILITY";

    var bias = "NEUTRAL";
    if (bullEma) bias = "BUY";
    else if (bearEma) bias = "SELL";
    if (quote && quote.bias) {
      if (String(quote.bias).indexOf("BUY") >= 0 && bias === "NEUTRAL") bias = "BUY";
      if (String(quote.bias).indexOf("SELL") >= 0 && bias === "NEUTRAL") bias = "SELL";
    }

    var strategy = "STRUCTURE";
    if (regime.indexOf("MOMENTUM") >= 0) strategy = "MOMENTUM + TREND";
    if (bosBull || bosBear) strategy = "BREAKOUT / BOS";
    if (regime.indexOf("COMPRESSION") >= 0) strategy = "RANGE / WAIT";

    var confirms = [];
    var why = [];
    var score = 40;
    if (bullEma || bearEma) { score += 12; confirms.push("EMA structure"); why.push((bullEma ? "Bullish" : "Bearish") + " EMA alignment (21/50)"); }
    if ((bias === "BUY" && rsi > 50 && rsi < 75) || (bias === "SELL" && rsi < 50 && rsi > 25)) {
      score += 10; confirms.push("RSI regime"); why.push("RSI " + rsi.toFixed(1) + " supports bias");
    }
    if (displacement) { score += 8; confirms.push("Displacement"); why.push("Strong candle body (displacement)"); }
    if (bosBull && bias === "BUY") { score += 12; confirms.push("BOS"); why.push("Bullish break of structure"); }
    if (bosBear && bias === "SELL") { score += 12; confirms.push("BOS"); why.push("Bearish break of structure"); }
    if (sessionOk()) { score += 6; confirms.push("Session"); why.push("Active session window"); }
    else { why.push("Session soft filter — trade carefully"); }
    score = Math.max(0, Math.min(100, score));

    var status = "WATCH";
    if (score >= 72 && bias !== "NEUTRAL") status = "SETUP FORMING";
    if (score >= 80 && bias !== "NEUTRAL" && confirms.length >= 3) status = "SIGNAL READY";
    if (regime.indexOf("COMPRESSION") >= 0 && score < 70) status = "NO TRADE — RANGE";

    var entry = last;
    var sl = bias === "BUY" ? last - atr * 1.2 : bias === "SELL" ? last + atr * 1.2 : null;
    var tp1 = bias === "BUY" ? last + atr * 1.5 : bias === "SELL" ? last - atr * 1.5 : null;
    var tp2 = bias === "BUY" ? last + atr * 2.5 : bias === "SELL" ? last - atr * 2.5 : null;
    var rr = sl && tp2 ? Math.abs(tp2 - entry) / Math.abs(entry - sl) : null;

    if (status.indexOf("NO TRADE") >= 0) {
      why.push("Confluence insufficient for forced entry");
    }

    return {
      regime: regime, bias: bias, strategy: strategy, score: score, status: status,
      momentum: "RSI " + rsi.toFixed(0) + (displacement ? " · DISP" : ""),
      structure: bullEma ? "BULLISH" : bearEma ? "BEARISH" : "NEUTRAL",
      liquidity: "Swing H " + swingHigh.toFixed(2) + " / L " + swingLow.toFixed(2),
      session: sessionName(),
      news: "See Events tab",
      entry: entry, sl: sl, tp1: tp1, tp2: tp2, rr: rr,
      confirms: confirms, why: why,
      atr: atr, rsi: rsi,
      swingHigh: swingHigh, swingLow: swingLow,
      e9: e9, e21: e21, e50: e50, e200: e200
    };
  }

  function initChart() {
    var container = $("ae-chart");
    if (!container || typeof LightweightCharts === "undefined") {
      setFeedStatus(false, "Chart library unavailable");
      return;
    }
    if (state.chart) {
      state.chart.remove();
      state.chart = null;
      state.series = null;
      state.emaLines = {};
      state.priceLines = [];
    }
    state.chart = LightweightCharts.createChart(container, {
      layout: { background: { color: "#050505" }, textColor: "#9ca3af" },
      grid: { vertLines: { color: "#141414" }, horzLines: { color: "#141414" } },
      crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#1f2937" },
      timeScale: { borderColor: "#1f2937", timeVisible: true, secondsVisible: false },
      width: container.clientWidth,
      height: Math.max(320, container.clientHeight || 420)
    });
    state.series = state.chart.addCandlestickSeries({
      upColor: "#22c55e", downColor: "#ef4444",
      borderUpColor: "#22c55e", borderDownColor: "#ef4444",
      wickUpColor: "#22c55e", wickDownColor: "#ef4444"
    });
    window.addEventListener("resize", function () {
      if (state.chart && container) {
        state.chart.applyOptions({ width: container.clientWidth, height: Math.max(320, container.clientHeight || 420) });
      }
    });
  }

  function clearEmaLines() {
    Object.keys(state.emaLines).forEach(function (k) {
      try { state.chart.removeSeries(state.emaLines[k]); } catch (e) {}
    });
    state.emaLines = {};
  }

  function clearPriceLines() {
    if (!state.series) return;
    state.priceLines.forEach(function (pl) {
      try { state.series.removePriceLine(pl); } catch (e) {}
    });
    state.priceLines = [];
  }

  function drawOverlays() {
    if (!state.chart || !state.series || !state.candles.length || !state.analysis) return;
    var a = state.analysis;
    var candles = state.candles;

    clearEmaLines();
    clearPriceLines();

    function addEma(key, values, color, width) {
      if (!values || values.length !== candles.length) return;
      var line = state.chart.addLineSeries({
        color: color,
        lineWidth: width || 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false
      });
      var data = [];
      for (var i = 0; i < candles.length; i++) {
        data.push({ time: candles[i].time, value: values[i] });
      }
      line.setData(data);
      state.emaLines[key] = line;
    }

    if (state.overlays.ema9 && a.e9) addEma("ema9", a.e9, "#a78bfa", 1);
    if (state.overlays.ema21 && a.e21) addEma("ema21", a.e21, "#38bdf8", 1);
    if (state.overlays.ema50 && a.e50) addEma("ema50", a.e50, "#fbbf24", 2);
    if (state.overlays.ema200 && a.e200) addEma("ema200", a.e200, "#f472b6", 2);

    if (state.overlays.structure && a.swingHigh != null) {
      state.priceLines.push(state.series.createPriceLine({
        price: a.swingHigh,
        color: "#22c55e88",
        lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dashed,
        axisLabelVisible: true,
        title: "Swing H"
      }));
    }
    if (state.overlays.structure && a.swingLow != null) {
      state.priceLines.push(state.series.createPriceLine({
        price: a.swingLow,
        color: "#ef444488",
        lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dashed,
        axisLabelVisible: true,
        title: "Swing L"
      }));
    }

    if (state.overlays.levels && a.entry != null && a.bias !== "NEUTRAL" && a.status !== "NO TRADE — RANGE" && a.status !== "NO DATA") {
      state.priceLines.push(state.series.createPriceLine({
        price: a.entry,
        color: "#22c55e",
        lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Solid,
        axisLabelVisible: true,
        title: "Entry"
      }));
      if (a.sl != null) {
        state.priceLines.push(state.series.createPriceLine({
          price: a.sl,
          color: "#ef4444",
          lineWidth: 1,
          lineStyle: LightweightCharts.LineStyle.Solid,
          axisLabelVisible: true,
          title: "SL"
        }));
      }
      if (a.tp1 != null) {
        state.priceLines.push(state.series.createPriceLine({
          price: a.tp1,
          color: "#22c55e66",
          lineWidth: 1,
          lineStyle: LightweightCharts.LineStyle.Dotted,
          axisLabelVisible: true,
          title: "TP1"
        }));
      }
      if (a.tp2 != null) {
        state.priceLines.push(state.series.createPriceLine({
          price: a.tp2,
          color: "#22c55e44",
          lineWidth: 1,
          lineStyle: LightweightCharts.LineStyle.Dotted,
          axisLabelVisible: true,
          title: "TP2"
        }));
      }
    }
  }

  function setCandles(candles) {
    state.candles = candles;
    if (!state.series) return;
    var data = candles.map(function (c) {
      return { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close };
    });
    state.series.setData(data);
    state.chart.timeScale().fitContent();
    state.analysis = computeAnalysis(candles, state.quote);
    renderPanels();
    drawOverlays();
  }

  function updateLastCandle(price) {
    if (!state.candles.length || !state.series || !price) return;
    var last = state.candles[state.candles.length - 1];
    var gran = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400 }[state.tf] || 3600;
    var bucket = Math.floor(Date.now() / 1000 / gran) * gran;
    if (last.time === bucket) {
      last.close = price;
      last.high = Math.max(last.high, price);
      last.low = Math.min(last.low, price);
      state.series.update({ time: last.time, open: last.open, high: last.high, low: last.low, close: last.close });
    } else if (bucket > last.time) {
      var nc = { time: bucket, open: price, high: price, low: price, close: price, volume: 0 };
      state.candles.push(nc);
      state.series.update(nc);
    }
    state.analysis = computeAnalysis(state.candles, state.quote);
    renderPanels();
  }

  async function loadOHLC() {
    setFeedStatus(false, "Loading…");
    try {
      var r = await fetch("/api/ohlc?symbol=" + encodeURIComponent(state.symbol) + "&tf=" + encodeURIComponent(state.tf) + "&_=" + Date.now());
      var data = await r.json();
      if (!data.ok || !data.candles || !data.candles.length) {
        setFeedStatus(false, data.error || "DATA UNAVAILABLE");
        if ($("term-chart-msg")) $("term-chart-msg").textContent = data.error || "Market data unavailable";
        return;
      }
      if ($("term-chart-msg")) $("term-chart-msg").textContent = "";
      setCandles(data.candles);
      setFeedStatus(true, data.source || "feed");
      state.lastUpdate = Date.now();
    } catch (e) {
      setFeedStatus(false, "DISCONNECTED");
      if ($("term-chart-msg")) $("term-chart-msg").textContent = e.message || "Disconnected";
    }
  }

  async function loadQuote() {
    try {
      var r = await fetch("/api/price?_=" + Date.now());
      var data = await r.json();
      var q = data && data.quotes && data.quotes[state.symbol];
      if (q && q.ok && q.price) {
        state.quote = q;
        state.lastUpdate = Date.now();
        setFeedStatus(true, q.source || "quote");
        renderPriceBar();
        updateLastCandle(Number(q.price));
      } else if (!state.live) {
        setFeedStatus(false, (q && q.error) || "DISCONNECTED");
      }
    } catch (e) {
      if (Date.now() - (state.lastUpdate || 0) > 45000) setFeedStatus(false, "DISCONNECTED");
    }
  }

  function renderPriceBar() {
    var q = state.quote;
    if (!q) return;
    if ($("term-sym")) $("term-sym").textContent = state.symbol;
    if ($("term-price")) $("term-price").textContent = Number(q.price).toLocaleString(undefined, { maximumFractionDigits: 2 });
    var pct = q.pct != null ? Number(q.pct) : null;
    if ($("term-pct")) {
      $("term-pct").textContent = pct != null ? (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%" : "—";
      $("term-pct").className = pct != null && pct >= 0 ? "buy" : pct != null ? "sell" : "";
    }
    if ($("term-bid")) $("term-bid").textContent = q.bid != null ? Number(q.bid).toFixed(2) : "—";
    if ($("term-ask")) $("term-ask").textContent = q.ask != null ? Number(q.ask).toFixed(2) : "—";
    if ($("term-spread")) {
      if (q.bid != null && q.ask != null) $("term-spread").textContent = (Number(q.ask) - Number(q.bid)).toFixed(2);
      else $("term-spread").textContent = "—";
    }
    if ($("term-updated")) $("term-updated").textContent = new Date().toLocaleTimeString();
  }

  function renderPanels() {
    var a = state.analysis;
    if (!a) return;
    function t(id, v) { if ($(id)) $(id).textContent = v != null ? v : "—"; }
    t("intel-regime", a.regime);
    t("intel-bias", a.bias);
    t("intel-strategy", a.strategy);
    t("intel-score", a.score + " / 100");
    t("intel-status", a.status);
    t("intel-momentum", a.momentum);
    t("intel-structure", a.structure);
    t("intel-liquidity", a.liquidity);
    t("intel-session", a.session);
    t("setup-symbol", state.symbol);
    t("setup-bias", a.bias);
    t("setup-entry", a.entry != null ? a.entry.toFixed(2) : "—");
    t("setup-sl", a.sl != null ? a.sl.toFixed(2) : "—");
    t("setup-tp1", a.tp1 != null ? a.tp1.toFixed(2) : "—");
    t("setup-tp2", a.tp2 != null ? a.tp2.toFixed(2) : "—");
    t("setup-rr", a.rr != null ? ("1 : " + a.rr.toFixed(2)) : "—");
    t("setup-status", a.status);
    var conf = $("setup-confirms");
    if (conf) {
      conf.innerHTML = (a.confirms || []).map(function (c) {
        return '<div class="confirm-ok">✓ ' + c + "</div>";
      }).join("") || '<div class="text-muted text-xs">No confirmations yet</div>';
    }
  }

  function showWhy() {
    var a = state.analysis;
    var box = $("why-box");
    if (!box) return;
    if (!a) { box.innerHTML = "<p>No analysis yet.</p>"; box.classList.remove("hidden"); return; }
    box.innerHTML =
      "<h4 class='font-semibold mb-1'>WHY " + (a.bias === "NEUTRAL" ? "WAIT" : a.bias) + "?</h4>" +
      "<ul class='list-none space-y-1'>" + (a.why || []).map(function (w) { return "<li class='text-sm'>✓ " + w + "</li>"; }).join("") + "</ul>" +
      "<p class='text-muted text-xs mt-2'>Derived from live OHLC + quote. Not a guarantee of profit.</p>";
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
      b.classList.toggle("active", b.getAttribute("data-tf") === tf);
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
      b.addEventListener("click", function () { switchSymbol(b.getAttribute("data-sym")); });
    });
    document.querySelectorAll(".tf-btn").forEach(function (b) {
      if (b.getAttribute("data-tf")) {
        b.addEventListener("click", function () { switchTf(b.getAttribute("data-tf")); });
      }
    });
    bindOverlayToggles();
    if ($("btn-why")) $("btn-why").addEventListener("click", showWhy);
    if ($("btn-fs")) $("btn-fs").addEventListener("click", function () {
      var wrap = $("chart-wrap");
      if (!document.fullscreenElement) wrap.requestFullscreen && wrap.requestFullscreen();
      else document.exitFullscreen && document.exitFullscreen();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  window.ApexTerminal = { switchSymbol: switchSymbol, state: state };
})();
