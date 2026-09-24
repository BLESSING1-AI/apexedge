/**
 * ApexEdge Terminal — Lightweight Charts + multi-stage entry engine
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
      dot.className = "live-dot on";
      txt.textContent = "LIVE" + (detail ? " · " + detail : "");
      state.live = true;
    } else {
      dot.className = "live-dot off";
      txt.textContent = detail || "DISCONNECTED";
      state.live = false;
    }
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
        var wrap = $("chart-wrap");
        var h = (wrap && wrap.classList.contains("ms-fs-fallback"))
          ? Math.max(280, window.innerHeight - 56)
          : Math.max(320, container.clientHeight || 420);
        state.chart.applyOptions({ width: container.clientWidth, height: h });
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
        color: color, lineWidth: width || 1,
        priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false
      });
      var data = [];
      for (var i = 0; i < candles.length; i++) data.push({ time: candles[i].time, value: values[i] });
      line.setData(data);
      state.emaLines[key] = line;
    }
    if (state.overlays.ema9 && a.e9) addEma("ema9", a.e9, "#a78bfa", 1);
    if (state.overlays.ema21 && a.e21) addEma("ema21", a.e21, "#38bdf8", 1);
    if (state.overlays.ema50 && a.e50) addEma("ema50", a.e50, "#fbbf24", 2);
    if (state.overlays.ema200 && a.e200) addEma("ema200", a.e200, "#f472b6", 2);
    if (state.overlays.structure && a.swingHigh != null) {
      state.priceLines.push(state.series.createPriceLine({
        price: a.swingHigh, color: "#22c55e88", lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: "Swing H"
      }));
    }
    if (state.overlays.structure && a.swingLow != null) {
      state.priceLines.push(state.series.createPriceLine({
        price: a.swingLow, color: "#ef444488", lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: "Swing L"
      }));
    }
    if (state.overlays.levels && a.entry != null && a.bias !== "NEUTRAL" &&
        String(a.status).indexOf("NO TRADE") < 0 && a.status !== "NO DATA" && String(a.status).indexOf("WATCH") < 0) {
      state.priceLines.push(state.series.createPriceLine({
        price: a.entry, color: "#22c55e", lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Solid, axisLabelVisible: true, title: "Entry"
      }));
      if (a.sl != null) state.priceLines.push(state.series.createPriceLine({
        price: a.sl, color: "#ef4444", lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Solid, axisLabelVisible: true, title: "SL"
      }));
      if (a.tp1 != null) state.priceLines.push(state.series.createPriceLine({
        price: a.tp1, color: "#22c55e66", lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dotted, axisLabelVisible: true, title: "TP1"
      }));
      if (a.tp2 != null) state.priceLines.push(state.series.createPriceLine({
        price: a.tp2, color: "#22c55e44", lineWidth: 1,
        lineStyle: LightweightCharts.LineStyle.Dotted, axisLabelVisible: true, title: "TP2"
      }));
    }
  }

  function setCandles(candles) {
    state.candles = candles;
    if (!state.series) return;
    state.series.setData(candles.map(function (c) {
      return { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close };
    }));
    state.chart.timeScale().fitContent();
    state.analysis = runEngine(candles, state.quote);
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
    state.analysis = runEngine(state.candles, state.quote);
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
      if ($("term-chart-msg")) {
        $("term-chart-msg").textContent = data.warning || "";
        $("term-chart-msg").style.color = data.warning ? "#f59e0b" : "";
      }
      setCandles(data.candles);
      setFeedStatus(true, data.source || "feed");
      loadHtf();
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
    t("intel-model", a.model || "—");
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
      var html = (a.confirms || []).map(function (c) {
        return "<div class=\"confirm-ok\">✓ " + c + "</div>";
      }).join("");
      if (a.blockers && a.blockers.length) {
        html += a.blockers.map(function (b) {
          return "<div class=\"text-xs\" style=\"color:#f59e0b\">✕ " + b + "</div>";
        }).join("");
      }
      conf.innerHTML = html || "<div class=\"text-muted text-xs\">No confirmations yet</div>";
    }
  }

  function showWhy() {
    var a = state.analysis;
    var box = $("why-box");
    if (!box) return;
    if (!a) { box.innerHTML = "<p>No analysis yet.</p>"; box.classList.remove("hidden"); return; }
    var title = (a.status && a.status.indexOf("NO TRADE") >= 0) ? "WHY NO TRADE?" : ("WHY " + (a.bias === "NEUTRAL" ? "WAIT" : a.bias) + "?");
    box.innerHTML =
      "<h4 class='font-semibold mb-1'>" + title + "</h4>" +
      "<div class='text-[10px] text-muted mb-1'>Score " + a.score + "/100 · " + (a.model || "no model") + "</div>" +
      "<ul class='list-none space-y-1'>" + (a.why || []).map(function (w) {
        var isBlock = String(w).indexOf("BLOCK") >= 0;
        return "<li class='text-sm'" + (isBlock ? " style='color:#f59e0b'" : "") + ">" + (isBlock ? "✕ " : "✓ ") + String(w).replace(/^BLOCK:\\s*/, "") + "</li>";
      }).join("") + "</ul>" +
      "<p class='text-muted text-xs mt-2'>Real OHLC multi-stage pipeline. Quality over frequency. Not a profit guarantee.</p>";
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

    if ($("btn-fs")) $("btn-fs").addEventListener("click", function (ev) {
      if (ev) { ev.preventDefault(); ev.stopPropagation(); }
      var wrap = $("chart-wrap");
      if (!wrap) return;
      var doc = document;
      var isFs = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement);
      function resizeChart() {
        if (!state.chart) return;
        var c = $("ae-chart");
        if (!c) return;
        var h = wrap.classList.contains("ms-fs-fallback") || isFs
          ? Math.max(280, window.innerHeight - 56)
          : Math.max(300, c.clientHeight || 420);
        state.chart.applyOptions({ width: c.clientWidth || wrap.clientWidth, height: h });
      }
      if (!isFs && !wrap.classList.contains("ms-fs-fallback")) {
        var req = wrap.requestFullscreen || wrap.webkitRequestFullscreen || wrap.mozRequestFullScreen || wrap.msRequestFullscreen;
        var usedNative = false;
        if (req) {
          try {
            var p = req.call(wrap);
            if (p && typeof p.then === "function") {
              p.then(function () { setTimeout(resizeChart, 120); }).catch(function () {
                wrap.classList.add("ms-fs-fallback");
                setTimeout(resizeChart, 50);
              });
              usedNative = true;
            } else {
              usedNative = true;
              setTimeout(resizeChart, 120);
            }
          } catch (e) {
            console.warn("fullscreen", e);
          }
        }
        if (!usedNative) {
          wrap.classList.add("ms-fs-fallback");
          setTimeout(resizeChart, 50);
        }
      } else if (isFs) {
        var exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen || doc.msExitFullscreen;
        if (exit) {
          try { exit.call(doc); } catch (e) { /* ignore */ }
        }
        setTimeout(resizeChart, 150);
      } else {
        wrap.classList.remove("ms-fs-fallback");
        setTimeout(resizeChart, 50);
      }
    });

    ["fullscreenchange", "webkitfullscreenchange", "mozfullscreenchange", "MSFullscreenChange"].forEach(function (ev) {
      document.addEventListener(ev, function () {
        setTimeout(function () {
          if (!state.chart) return;
          var wrap = $("chart-wrap");
          var c = $("ae-chart");
          if (!c) return;
          var isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);
          if (!isFs && wrap) wrap.classList.remove("ms-fs-fallback");
          var h = isFs ? Math.max(280, window.innerHeight - 56) : Math.max(300, c.clientHeight || 420);
          state.chart.applyOptions({ width: c.clientWidth || (wrap && wrap.clientWidth) || 800, height: h });
        }, 120);
      });
    });

    window.addEventListener("resize", function () {
      if (!state.chart) return;
      var wrap = $("chart-wrap");
      if (wrap && wrap.classList.contains("ms-fs-fallback")) {
        var c = $("ae-chart");
        if (c) state.chart.applyOptions({ width: c.clientWidth, height: Math.max(280, window.innerHeight - 56) });
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  window.ApexTerminal = { switchSymbol: switchSymbol, state: state, runEngine: runEngine };
})();
