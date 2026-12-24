/** ApexEdge Terminal — chart, CRT, Signals tab, signal-only */
(function () {
  var HIST_KEY = "apexedge_signal_history_v1";
  var state = {
    symbol: "XAUUSD",
    tf: "H1",
    chart: null,
    candleSeries: null,
    priceLines: [],
    lastAnalysis: null,
    overlays: { crt: true, fvg: true, levels: true }
  };

  function $(id) { return document.getElementById(id); }
  function setText(id, v) {
    var el = $(id);
    if (el) el.textContent = v == null || v === "" ? "—" : String(v);
  }
  function fmt(n) {
    if (n == null || isNaN(n)) return "—";
    return Number(n).toFixed(state.symbol === "BTCUSD" ? 1 : 2);
  }

  function clock() {
    var el = $("live-clock");
    if (el) {
      el.textContent =
        new Date().toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", hour12: false }) + " SAST";
    }
  }

  function loadHistory() {
    try {
      return JSON.parse(localStorage.getItem(HIST_KEY) || "[]");
    } catch (e) {
      return [];
    }
  }

  function saveHistory(list) {
    try {
      localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(0, 40)));
    } catch (e) {}
  }

  function pushHistory(entry) {
    if (!entry || (entry.decision !== "BUY" && entry.decision !== "SELL")) return;
    var list = loadHistory();
    var key = entry.symbol + "|" + entry.decision + "|" + entry.entry;
    if (list.length && list[0].key === key) return;
    list.unshift({
      key: key,
      at: entry.at || new Date().toISOString(),
      symbol: entry.symbol,
      decision: entry.decision,
      confidence: entry.confidence,
      entry: entry.entry,
      sl: entry.sl,
      tp1: entry.tp1,
      tp2: entry.tp2,
      tp3: entry.tp3,
      rr1: entry.rr1,
      why: entry.why || ""
    });
    saveHistory(list);
    renderHistory();
  }

  function renderHistory() {
    var box = $("sg-history");
    if (!box) return;
    var list = loadHistory();
    if (!list.length) {
      box.innerHTML =
        '<div class="px-4 py-6 text-sm text-slate-500">No qualified signals yet. BUY/SELL at conf ≥ 75 will appear here.</div>';
      return;
    }
    box.innerHTML = list
      .map(function (h) {
        var cls = h.decision === "BUY" ? "text-emerald-400" : "text-red-400";
        var when = h.at
          ? new Date(h.at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", hour12: false })
          : "—";
        return (
          '<div class="px-4 py-3 grid grid-cols-12 gap-1 items-center">' +
          '<div class="col-span-3"><div class="font-semibold ' +
          cls +
          '">' +
          h.decision +
          '</div><div class="text-[10px] text-slate-500">' +
          h.symbol +
          "</div></div>" +
          '<div class="col-span-3 mono text-xs">E ' +
          fmt(h.entry) +
          "</div>" +
          '<div class="col-span-2 mono text-xs text-red-400">SL ' +
          fmt(h.sl) +
          "</div>" +
          '<div class="col-span-2 mono text-xs">' +
          (h.confidence != null ? h.confidence + "/100" : "—") +
          "</div>" +
          '<div class="col-span-2 text-[10px] text-slate-500 text-right">' +
          when +
          "</div></div>"
        );
      })
      .join("");
  }

  function fillSignalsPanel(data) {
    var sig = (data && data.signal) || {};
    var dec = sig.decision || "NO_TRADE";
    setText("sg-dir", dec);
    var dirEl = $("sg-dir");
    if (dirEl) {
      dirEl.className =
        "font-bold text-lg " +
        (dec === "BUY" ? "text-emerald-400" : dec === "SELL" ? "text-red-400" : "text-slate-400");
    }
    setText("sg-sym", data.symbol || state.symbol);
    setText("sg-conf", sig.confidence != null ? sig.confidence + "/100" : "—");
    setText("sg-entry", fmt(sig.entry));
    setText("sg-sl", fmt(sig.sl));
    setText("sg-tp1", fmt(sig.tp1));
    setText("sg-tp2", fmt(sig.tp2));
    setText("sg-tp3", fmt(sig.tp3));
    setText("sg-rr", sig.rr1 != null ? Number(sig.rr1).toFixed(2) : "—");
    setText(
      "sg-why",
      sig.explanation ||
        sig.reason ||
        (dec === "NO_TRADE" ? "No qualified signal (need conf ≥ 75)." : "—")
    );
    setText(
      "sg-meta",
      (data.source || "—") +
        (data.durationMs != null ? " · " + data.durationMs + "ms" : "") +
        " · signal-only · never executes"
    );

    if (dec === "BUY" || dec === "SELL") {
      pushHistory({
        symbol: data.symbol || state.symbol,
        decision: dec,
        confidence: sig.confidence,
        entry: sig.entry,
        sl: sig.sl,
        tp1: sig.tp1,
        tp2: sig.tp2,
        tp3: sig.tp3,
        rr1: sig.rr1,
        why: sig.explanation,
        at: data.at || new Date().toISOString()
      });
    }
    renderHistory();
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
        if (view === "chart" && state.chart) {
          setTimeout(function () {
            state.chart.timeScale().fitContent();
          }, 50);
        }
        if (view === "signals") renderHistory();
        if (
          view === "chart" ||
          view === "overview" ||
          view === "crt" ||
          view === "ai" ||
          view === "scanner" ||
          view === "signals"
        ) {
          loadAnalysis();
        }
      });
    });
  }

  function initChart() {
    var el = $("chart-container");
    if (!el || typeof LightweightCharts === "undefined") {
      if (el) el.innerHTML = '<div class="p-6 text-sm text-slate-500">Chart library failed to load.</div>';
      return;
    }
    state.chart = LightweightCharts.createChart(el, {
      layout: { background: { color: "#0a0a0c" }, textColor: "#9ca3af" },
      grid: { vertLines: { color: "#1a1a1e" }, horzLines: { color: "#1a1a1e" } },
      crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#1a1a1e" },
      timeScale: { borderColor: "#1a1a1e", timeVisible: true },
      width: el.clientWidth,
      height: Math.max(360, Math.min(520, window.innerHeight * 0.48))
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

  function clearPriceLines() {
    if (!state.candleSeries) return;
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

  function applyOverlays(data) {
    clearPriceLines();
    if (!data || !data.overlays) return;
    var o = data.overlays;
    if (state.overlays.crt && o.crt) {
      addLine(o.crt.high, "#d4a017", "CRT H");
      addLine(o.crt.low, "#d4a017", "CRT L");
      addLine(o.crt.mid, "#6b7280", "CRT M");
    }
    if (state.overlays.levels && o.levels) {
      addLine(o.levels.entry, "#3b82f6", "Entry");
      addLine(o.levels.sl, "#ef4444", "SL");
      addLine(o.levels.tp1, "#22c55e", "TP1");
      addLine(o.levels.tp2, "#16a34a", "TP2");
      addLine(o.levels.tp3, "#15803d", "TP3");
    }
    if (state.overlays.fvg && o.fvgs) {
      o.fvgs.slice(-3).forEach(function (f) {
        if (f.status === "ACTIVE") {
          addLine(f.top, "#8b5cf6", "FVG");
          addLine(f.bottom, "#8b5cf6", "");
        }
      });
    }
  }

  async function loadAnalysis() {
    setText("feed-status", "Loading…");
    try {
      var url =
        "/api/chart-analysis?symbol=" +
        encodeURIComponent(state.symbol) +
        "&tf=" +
        encodeURIComponent(state.tf);
      var r = await fetch(url, { cache: "no-store" });
      var data = await r.json();
      state.lastAnalysis = data;
      if (!data.ok) {
        setText("feed-status", data.error || "Feed unavailable");
        setText("ai-why", "Market data unavailable. " + (data.detail || data.error || ""));
        fillSignalsPanel({ symbol: state.symbol, signal: { decision: "NO_TRADE", reason: data.error } });
        return;
      }
      if (state.candleSeries && data.series) {
        state.candleSeries.setData(data.series);
        state.chart.timeScale().fitContent();
        applyOverlays(data);
      }
      setText(
        "feed-status",
        data.source + " · " + data.feed + " · " + data.candleCount + " bars · " + data.durationMs + "ms"
      );
      setText("last-price", fmt(data.lastPrice));
      setText("hdr-price", fmt(data.lastPrice));
      fillPanels(data);
      fillSignalsPanel(data);
    } catch (e) {
      setText("feed-status", "Network error");
      setText("ai-why", String(e.message || e));
    }
  }

  function fillPanels(data) {
    var sig = data.signal || {};
    var crt = data.crt || {};
    var st = data.structure || {};
    var ind = data.indicators || {};
    var dec = sig.decision || "NO_TRADE";

    setText("sig-decision", dec);
    var badge = $("sig-decision");
    if (badge) {
      badge.className =
        "text-xl font-bold " +
        (dec === "BUY" ? "text-emerald-400" : dec === "SELL" ? "text-red-400" : "text-slate-400");
    }
    setText("sig-conf", sig.confidence != null ? sig.confidence + "/100" : "—");
    setText("sig-reason", sig.reason || sig.explanation || "—");

    setText("crt-phase", crt.phase || "—");
    setText("crt-bias", crt.bias || "—");
    setText("crt-align", crt.aligned ? "ALIGNED" : "—");
    setText("crt-confirm", crt.confirmation ? "YES" : "NO");
    setText("crt-summary", crt.summary || "—");
    setText("crt-explain", crt.explanation || "—");
    if (data.overlays && data.overlays.crt) {
      setText("crt-high", fmt(data.overlays.crt.high));
      setText("crt-low", fmt(data.overlays.crt.low));
      setText("crt-mid", fmt(data.overlays.crt.mid));
    }

    setText("st-bias", st.bias || "—");
    setText("st-bos", st.bos ? st.bos.type || "—" : "—");
    setText("st-choch", st.choch ? st.choch.type || "—" : "—");
    setText("st-fvg", st.activeFvgs != null ? st.activeFvgs + " active" : "—");

    setText("ind-rsi", ind.rsi != null ? Number(ind.rsi).toFixed(1) : "—");
    setText("ind-atr", ind.atr != null ? fmt(ind.atr) : "—");
    setText("ind-ema", ind.ema9 != null ? fmt(ind.ema9) + " / " + fmt(ind.ema21) : "—");

    setText("lv-entry", fmt(sig.entry));
    setText("lv-sl", fmt(sig.sl));
    setText("lv-tp1", fmt(sig.tp1));
    setText("lv-tp2", fmt(sig.tp2));
    setText("lv-tp3", fmt(sig.tp3));
    setText("lv-rr", sig.rr1 != null ? Number(sig.rr1).toFixed(2) : "—");

    var whyTitle = dec === "BUY" || dec === "SELL" ? "WHY THIS SETUP?" : "WHY NOT TRADE?";
    var whyBody;
    if (dec === "BUY" || dec === "SELL") {
      whyBody = sig.explanation || crt.explanation || "AETHER + CRT confluence.";
    } else {
      var missing = [];
      if (sig.reason) missing.push(String(sig.reason).replace(/_/g, " "));
      if (sig.scores && sig.scores.total != null) missing.push("score " + sig.scores.total + "/100 (need 75)");
      if (!crt.confirmation) missing.push("CRT confirmation incomplete");
      whyBody = missing.join(" · ") || "No qualified setup.";
    }
    setText("ai-title", whyTitle);
    setText("ai-why", whyBody);
    setText("ai-title-2", whyTitle);
    setText("ai-why-2", whyBody);

    setText("ov-symbol", data.symbol);
    setText("ov-price", fmt(data.lastPrice));
    setText("ov-decision", dec);
    setText("ov-crt", crt.phase || "—");
    setText("ov-conf", sig.confidence != null ? sig.confidence + "/100" : "—");
  }

  function initControls() {
    document.querySelectorAll("[data-symbol]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.symbol = btn.getAttribute("data-symbol");
        document.querySelectorAll("[data-symbol]").forEach(function (b) {
          b.classList.toggle("chip-on", b === btn);
        });
        loadAnalysis();
      });
    });
    document.querySelectorAll("[data-tf]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.tf = btn.getAttribute("data-tf");
        document.querySelectorAll("[data-tf]").forEach(function (b) {
          b.classList.toggle("chip-on", b === btn);
        });
        loadAnalysis();
      });
    });
    ["btn-scan", "btn-scan-2", "btn-scan-signals"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("click", loadAnalysis);
    });
    var clr = $("btn-clear-history");
    if (clr) {
      clr.addEventListener("click", function () {
        saveHistory([]);
        renderHistory();
      });
    }
    ["crt", "fvg", "levels"].forEach(function (key) {
      var cb = $("tog-" + key);
      if (cb) {
        cb.checked = !!state.overlays[key];
        cb.addEventListener("change", function () {
          state.overlays[key] = cb.checked;
          if (state.lastAnalysis) applyOverlays(state.lastAnalysis);
        });
      }
    });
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

  function initCalendar() {
    var body = $("cal-body");
    if (!body) return;
    var events = [
      ["2027-01-08", "15:30", "NFP", "USD", "HIGH"],
      ["2027-01-13", "15:30", "CPI", "USD", "HIGH"],
      ["2027-01-14", "15:30", "PPI", "USD", "HIGH"],
      ["2027-01-27", "21:00", "FOMC", "USD", "HIGH"]
    ];
    body.innerHTML = events
      .map(function (e) {
        return (
          "<tr><td class='py-2 px-3 mono text-xs'>" +
          e[0] +
          "</td><td class='py-2 px-3 text-xs'>" +
          e[1] +
          " SAST</td><td class='py-2 px-3'>" +
          e[2] +
          "</td><td class='py-2 px-3 text-xs text-slate-500'>" +
          e[3] +
          "</td><td class='py-2 px-3 text-xs text-amber-400'>" +
          e[4] +
          "</td></tr>"
        );
      })
      .join("");
  }

  function boot() {
    clock();
    setInterval(clock, 1000);
    initNav();
    initChart();
    initControls();
    initRisk();
    initCalendar();
    renderHistory();
    loadAnalysis();
    setInterval(loadAnalysis, 120000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
