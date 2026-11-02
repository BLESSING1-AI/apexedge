/**
 * ApexEdge Terminal - chart + price-action engine + Gemini Why
 * Draws main setup levels AND Momentum retest levels on the same chart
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
    overlays: { levels: true },
    whyLoading: false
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
        timeframe: state.tf,
        tf: state.tf,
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
      try {
        state.series.removePriceLine(pl);
      } catch (e) {}
    });
    state.priceLines = [];
  }

  function drawLevels() {
    if (!state.series || !state.overlays.levels) return;
    clearPriceLines();
    var a = state.analysis;
    function add(price, color, title, width, dashed) {
      if (price == null || !isFinite(Number(price))) return;
      try {
        var opts = {
          price: Number(price),
          color: color,
          lineWidth: width || 1,
          title: title,
          axisLabelVisible: true
        };
        if (dashed) opts.lineStyle = 2;
        state.priceLines.push(state.series.createPriceLine(opts));
      } catch (e) {}
    }
    if (a) {
      add(a.entry, "#22c55e", "Entry", 2);
      add(a.sl, "#ef4444", "SL", 2);
      add(a.tp1, "#3b82f6", "TP1");
      add(a.tp2, "#6366f1", "TP2");
      add(a.tp3, "#8b5cf6", "TP3");
      if (a.swingHigh) add(a.swingHigh, "#64748b", "SH");
      if (a.swingLow) add(a.swingLow, "#64748b", "SLW");
    }
    try {
      var ms =
        (window.ApexMomentumScalperUI &&
          window.ApexMomentumScalperUI.state &&
          window.ApexMomentumScalperUI.state.analysis) ||
        null;
      if (ms && ms.symbol === state.symbol) {
        if (ms.retestLevel != null) add(ms.retestLevel, "#f59e0b", "MS Retest", 3, true);
        if (ms.entry != null && Number(ms.entry) !== Number(ms.retestLevel))
          add(ms.entry, "#14b8a6", "MS Entry", 2);
        if (ms.sl != null) add(ms.sl, "#f97316", "MS SL", 2);
        if (ms.tp1 != null) add(ms.tp1, "#38bdf8", "MS TP1");
        if (ms.tp2 != null) add(ms.tp2, "#a78bfa", "MS TP2");
      }
    } catch (eMs) {}
  }

  function renderPanels() {
    var a = state.analysis || {};
    function t(id, v) {
      var el = $(id);
      if (el) el.textContent = v != null && v !== "" ? v : "-";
    }
    t("term-sym", state.symbol);
    t("intel-regime", a.regime);
    t("intel-bias", a.bias);
    t("intel-strategy", a.strategy || a.model);
    var scoreTxt = a.score != null ? a.score + "/100" : "-";
    if (a.status) scoreTxt += " · " + a.status;
    t("intel-score", scoreTxt);
    t("intel-status", a.status);
    t("intel-momentum", a.momentum);
    t("intel-structure", a.structure);
    t("intel-liquidity", a.liquidity);
    t("intel-session", a.session);
    t("setup-symbol", state.symbol);
    t("setup-bias", a.bias);
    t("setup-status", a.status || a.grade || "-");
    t("setup-entry", a.entry != null ? Number(a.entry).toFixed(2) : "-");
    var ot = a.orderType || "-";
    var op = a.orderPrice != null ? Number(a.orderPrice).toFixed(2) : "";
    t("setup-order-type", ot + (op ? " @ " + op : ""));
    var oi = $("setup-order-instruction");
    if (oi) {
      var line = a.orderInstruction || "";
      if (a.orderAltType && a.orderAltPrice != null)
        line += (line ? " · " : "") + "Alt: " + a.orderAltType + " @ " + Number(a.orderAltPrice).toFixed(2);
      if (a.invalidation) line += (line ? " · " : "") + "Invalid: " + a.invalidation;
      if (a.lockNote) line += (line ? " · " : "") + a.lockNote;
      try {
        var msR =
          (window.ApexMomentumScalperUI &&
            window.ApexMomentumScalperUI.state &&
            window.ApexMomentumScalperUI.state.analysis) ||
          null;
        if (msR && msR.symbol === state.symbol && msR.retestLevel != null) {
          line +=
            (line ? " · " : "") +
            "MS Retest @ " +
            Number(msR.retestLevel).toFixed(state.symbol === "BTCUSD" ? 1 : 2);
          if (msR.status) line += " (" + msR.status + ")";
        }
      } catch (eR) {}
      oi.textContent = line || "-";
    }
    t("setup-sl", a.sl != null ? Number(a.sl).toFixed(2) : "-");
    t("setup-tp1", a.tp1 != null ? Number(a.tp1).toFixed(2) : "-");
    t("setup-tp2", a.tp2 != null ? Number(a.tp2).toFixed(2) : "-");
    t("setup-rr", a.rr != null ? a.rr : "-");
    var conf = $("setup-confirms");
    if (conf) {
      var lines = (a.confirms || []).slice();
      try {
        var msC =
          (window.ApexMomentumScalperUI &&
            window.ApexMomentumScalperUI.state &&
            window.ApexMomentumScalperUI.state.analysis) ||
          null;
        if (msC && msC.symbol === state.symbol && msC.retestLevel != null) {
          lines.unshift("MS Retest @ " + Number(msC.retestLevel).toFixed(state.symbol === "BTCUSD" ? 1 : 2));
        }
      } catch (eC) {}
      conf.innerHTML = lines.length
        ? lines.map(function (x) {
            return "<div class='confirm-ok'>\u2713 " + x + "</div>";
          }).join("")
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
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderUpColor: "#22c55e",
      borderDownColor: "#ef4444",
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444"
    });
    window.addEventListener("resize", function () {
      if (state.chart && el)
        state.chart.applyOptions({ width: el.clientWidth, height: el.clientHeight });
    });
  }

  function applyCandles(candles) {
    state.candles = candles;
    if (state.series) {
      state.series.setData(
        candles.map(function (c) {
          return { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close };
        })
      );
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
      if (state.series)
        state.series.update({
          time: last.time,
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close
        });
    }
    state.analysis = runEngine(state.candles, state.quote);
    renderPanels();
    drawLevels();
    notifyAnalysis();
  }

  function tprice(q) {
    function t(id, v) {
      var el = $(id);
      if (el) el.textContent = v;
    }
    t("term-price", q.price != null ? Number(q.price).toFixed(2) : "-");
    var pct = q.pct != null ? Number(q.pct) : null;
    var pctEl = $("term-pct");
    if (pctEl) {
      pctEl.textContent = pct != null ? (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%" : "-";
      pctEl.className = "text-sm " + (pct == null ? "text-muted" : pct >= 0 ? "buy" : "sell");
    }
    t("term-bid", q.bid != null && isFinite(Number(q.bid)) ? Number(q.bid).toFixed(2) : "-");
    t("term-ask", q.ask != null && isFinite(Number(q.ask)) ? Number(q.ask).toFixed(2) : "-");
    var spr = null;
    if (q.spread != null && isFinite(Number(q.spread))) spr = Number(q.spread);
    else if (q.bid != null && q.ask != null) spr = Number(q.ask) - Number(q.bid);
    t("term-spread", spr != null ? spr.toFixed(2) : "-");
    var feedLabel = q.feed || q.source || "";
    if (q.proxy || q.status === "PROXY") setFeedStatus(true, "proxy:" + feedLabel + " != broker");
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
      try {
        window.ApexBoot.runHarvest();
      } catch (e2) {}
    }
  }

  function onTradeClosed(label) {
    var st = $("setup-status");
    var oi = $("setup-order-instruction");
    if (st) st.textContent = label + " - scanning new setup";
    if (oi) oi.textContent = label + " · lock cleared · looking for a new setup";
    setTimeout(function () {
      loadOHLC();
      loadQuote();
    }, 400);
    setTimeout(function () {
      loadOHLC();
      loadQuote();
    }, 2500);
  }

  async function loadHtf() {
    try {
      var tf = state.symbol === "BTCUSD" ? "H1" : "H4";
      var r = await fetch(
        "/api/ohlc?symbol=" + encodeURIComponent(state.symbol) + "&tf=" + tf + "&_=" + Date.now()
      );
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
    setFeedStatus(false, "Loading...");
    try {
      var r = await fetch(
        "/api/ohlc?symbol=" +
          encodeURIComponent(state.symbol) +
          "&tf=" +
          encodeURIComponent(state.tf) +
          "&_=" +
          Date.now()
      );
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

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&")
      .replace(/</g, "<")
      .replace(/>/g, ">");
  }

  async function showWhy() {
    var a = state.analysis;
    var box = $("why-box");
    if (!box) return;
    if (!a) {
      box.innerHTML = "<p>No analysis yet.</p>";
      box.classList.remove("hidden");
      return;
    }
    var title =
      a.status && String(a.status).indexOf("NO TRADE") >= 0
        ? "WHY NO TRADE?"
        : "WHY " + (a.bias === "NEUTRAL" ? "WAIT" : a.bias) + "?";
    var inv = a.invalidation
      ? "<p style='margin-top:8px'><strong>Invalidation:</strong> " + escapeHtml(a.invalidation) + "</p>"
      : "";
    var paList =
      "<ul style='list-style:none;padding:0;margin:8px 0'>" +
      (a.why || [])
        .map(function (w) {
          return "<li style='margin:4px 0'>• " + escapeHtml(w) + "</li>";
        })
        .join("") +
      "</ul>";

    box.classList.remove("hidden");
    box.innerHTML =
      "<div style='font-weight:700;margin-bottom:6px'>" +
      escapeHtml(title) +
      "</div>" +
      "<div style='font-size:11px;color:var(--muted);margin-bottom:8px'>Score " +
      (a.score != null ? a.score : "-") +
      "/100 · " +
      escapeHtml(a.status || a.grade || "-") +
      " · " +
      escapeHtml(a.model || a.strategy || "price action") +
      "</div>" +
      "<div style='font-size:11px;font-weight:700;color:var(--accent);margin-bottom:4px'>PRICE ACTION</div>" +
      paList +
      inv +
      "<div id='gemini-why' style='margin-top:12px;padding-top:12px;border-top:1px solid var(--border)'>" +
      "<div style='font-size:11px;font-weight:700;color:var(--accent);margin-bottom:6px'>GEMINI ANALYSIS</div>" +
      "<div style='color:var(--muted)'>Asking Gemini...</div></div>";

    if (state.whyLoading) return;
    state.whyLoading = true;
    try {
      var r = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "explain_setup",
          context: {
            symbol: state.symbol,
            bias: a.bias,
            status: a.status,
            score: a.score,
            grade: a.grade,
            strategy: a.strategy || a.model,
            entry: a.entry,
            sl: a.sl,
            tp1: a.tp1,
            tp2: a.tp2,
            rr: a.rr,
            why: a.why,
            invalidation: a.invalidation
          }
        })
      });
      var data = await r.json();
      var gem = $("gemini-why");
      if (!gem) return;
      if (data && data.ok && data.reply) {
        var badge =
          data.provider === "gemini"
            ? "GEMINI · " + escapeHtml(data.model || "")
            : "LOCAL ASSIST";
        gem.innerHTML =
          "<div style='font-size:11px;font-weight:700;color:var(--accent);margin-bottom:6px'>" +
          badge +
          "</div>" +
          "<p style='line-height:1.5;margin:0'>" +
          escapeHtml(data.reply) +
          "</p>";
      } else {
        gem.innerHTML =
          "<div style='font-size:11px;font-weight:700;color:var(--accent)'>GEMINI</div>" +
          "<p style='color:var(--muted)'>Could not load Gemini.</p>";
      }
    } catch (e) {
      var gem2 = $("gemini-why");
      if (gem2)
        gem2.innerHTML =
          "<div style='font-size:11px;font-weight:700;color:var(--accent)'>GEMINI</div>" +
          "<p style='color:var(--muted)'>Request failed.</p>";
    }
    state.whyLoading = false;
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

  function forceUnlockAndRescan() {
    if (window.ApexSignalLock && typeof window.ApexSignalLock.clearLock === "function") {
      try {
        window.ApexSignalLock.clearLock(state.symbol, state.tf);
      } catch (e) {}
    }
    if (window.ApexEntryEngine && typeof window.ApexEntryEngine.clearSignalLock === "function") {
      try {
        window.ApexEntryEngine.clearSignalLock(state.symbol, state.tf);
      } catch (e2) {}
    }
    onTradeClosed("Lock cleared");
  }

  function start() {
    if (!$("ae-chart")) return;
    initChart();
    loadOHLC();
    loadQuote();
    if (state.pollTimer) clearInterval(state.pollTimer);
    if (state.ohlcTimer) clearInterval(state.ohlcTimer);
    state.pollTimer = setInterval(loadQuote, 4000);
    state.ohlcTimer = setInterval(loadOHLC, 45000);
    document.querySelectorAll(".sym-btn").forEach(function (b) {
      if (b.classList.contains("ms-sym-btn")) return;
      b.addEventListener("click", function () {
        switchSymbol(b.getAttribute("data-sym"));
      });
    });
    document.querySelectorAll(".tf-btn").forEach(function (b) {
      if (b.getAttribute("data-tf")) {
        b.addEventListener("click", function () {
          switchTf(b.getAttribute("data-tf"));
        });
      }
    });
    if ($("btn-why")) $("btn-why").addEventListener("click", showWhy);
    if ($("btn-refresh-chart"))
      $("btn-refresh-chart").addEventListener("click", function () {
        loadOHLC();
        loadQuote();
      });

    try {
      document.addEventListener("apexedge-lock", function (ev) {
        var d = (ev && ev.detail) || {};
        if (d.event === "HIT_SL") onTradeClosed("SL hit");
        else if (d.event === "HIT_TP2") onTradeClosed("2nd TP hit");
      });
    } catch (e3) {}

    if (window.ApexSignalLock && typeof window.ApexSignalLock.onEvent === "function") {
      window.ApexSignalLock.onEvent(function (event) {
        if (event === "HIT_SL") onTradeClosed("SL hit");
        else if (event === "HIT_TP2") onTradeClosed("2nd TP hit");
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.ApexTerminal = {
    state: state,
    loadOHLC: loadOHLC,
    loadQuote: loadQuote,
    switchSymbol: switchSymbol,
    forceUnlockAndRescan: forceUnlockAndRescan,
    drawLevels: drawLevels,
    redrawLevels: drawLevels
  };
})();
