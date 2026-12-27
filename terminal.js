/** ApexEdge — personal watchlist + Signals for added symbols only */
(function () {
  var WL_KEY = "apexedge_watchlist_v1";
  var UNIVERSE =
    typeof window.APEX_SUPPORTED_SYMBOLS !== "undefined"
      ? window.APEX_SUPPORTED_SYMBOLS
      : [{ symbol: "XAUUSD", name: "Gold", category: "metals" }];

  var state = {
    watchlist: [],
    symbol: null,
    tf: "H1",
    chart: null,
    candleSeries: null,
    priceLines: [],
    quotes: {},
    signalCache: {}
  };

  function $(id) {
    return document.getElementById(id);
  }
  function setText(id, v) {
    var el = $(id);
    if (el) el.textContent = v == null || v === "" ? "—" : String(v);
  }

  function loadWatch() {
    try {
      var raw = JSON.parse(localStorage.getItem(WL_KEY) || "[]");
      if (!Array.isArray(raw)) raw = [];
      state.watchlist = raw
        .map(function (s) {
          return String(s).toUpperCase();
        })
        .filter(function (s) {
          return UNIVERSE.some(function (u) {
            return u.symbol === s;
          });
        });
    } catch (e) {
      state.watchlist = [];
    }
    if (!state.watchlist.length) {
      state.watchlist = ["XAUUSD", "BTCUSD"];
      saveWatch();
    }
    if (!state.symbol || state.watchlist.indexOf(state.symbol) < 0) {
      state.symbol = state.watchlist[0] || null;
    }
  }

  function saveWatch() {
    try {
      localStorage.setItem(WL_KEY, JSON.stringify(state.watchlist));
    } catch (e) {}
  }

  function meta(sym) {
    for (var i = 0; i < UNIVERSE.length; i++) {
      if (UNIVERSE[i].symbol === sym) return UNIVERSE[i];
    }
    return { symbol: sym, name: sym, category: "" };
  }

  function fmt(sym, n) {
    if (n == null || isNaN(n)) return "—";
    var dig = 2;
    if (sym === "BTCUSD") dig = 1;
    if (sym === "USDJPY") dig = 3;
    if (/^(EUR|GBP|AUD|NZD|USD)(USD|JPY|CAD|CHF)$/.test(sym) && sym !== "USDJPY") dig = 5;
    return Number(n).toFixed(dig);
  }

  function clock() {
    var el = $("live-clock");
    if (el)
      el.textContent =
        new Date().toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", hour12: false }) + " SAST";
  }

  function addSymbol(sym) {
    sym = String(sym || "").toUpperCase();
    if (!UNIVERSE.some(function (u) { return u.symbol === sym; })) return;
    if (state.watchlist.indexOf(sym) >= 0) return;
    state.watchlist.push(sym);
    saveWatch();
    state.symbol = sym;
    renderWatch();
    renderChartSelect();
    loadQuotes();
  }

  function removeSymbol(sym) {
    sym = String(sym || "").toUpperCase();
    state.watchlist = state.watchlist.filter(function (s) {
      return s !== sym;
    });
    saveWatch();
    if (state.symbol === sym) state.symbol = state.watchlist[0] || null;
    delete state.signalCache[sym];
    renderWatch();
    renderChartSelect();
    renderSignals();
    loadQuotes();
  }

  function renderSearch(q) {
    var box = $("search-results");
    if (!box) return;
    q = String(q || "").trim().toLowerCase();
    if (!q) {
      box.innerHTML = "";
      return;
    }
    var hits = UNIVERSE.filter(function (u) {
      return (
        u.symbol.toLowerCase().indexOf(q) >= 0 ||
        (u.name && u.name.toLowerCase().indexOf(q) >= 0) ||
        (u.category && u.category.toLowerCase().indexOf(q) >= 0)
      );
    }).slice(0, 12);

    if (!hits.length) {
      box.innerHTML = '<div class="text-xs text-slate-500 px-1 py-2">No match in universe</div>';
      return;
    }

    box.innerHTML = hits
      .map(function (u) {
        var on = state.watchlist.indexOf(u.symbol) >= 0;
        return (
          '<div class="flex items-center justify-between gap-2 px-2 py-2 rounded hover:bg-white/5">' +
          "<div><div class=\"font-semibold text-sm\">" +
          u.symbol +
          '</div><div class="text-[10px] text-slate-500">' +
          u.name +
          " · " +
          u.category +
          "</div></div>" +
          (on
            ? '<span class="text-[10px] text-slate-500">Added</span>'
            : '<button type="button" data-add="' +
              u.symbol +
              '" class="px-3 py-1.5 text-xs font-semibold rounded bg-gold text-black">Add</button>') +
          "</div>"
        );
      })
      .join("");

    box.querySelectorAll("[data-add]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        addSymbol(btn.getAttribute("data-add"));
        var inp = $("sym-search");
        if (inp) {
          inp.value = "";
          renderSearch("");
        }
      });
    });
  }

  function renderWatch() {
    setText("watch-count", String(state.watchlist.length));
    var list = $("watch-list");
    if (!list) return;
    if (!state.watchlist.length) {
      list.innerHTML =
        '<div class="px-4 py-8 text-center text-sm text-slate-500">No symbols yet. Search above and press Add.</div>';
      return;
    }
    list.innerHTML = state.watchlist
      .map(function (sym) {
        var m = meta(sym);
        var q = state.quotes[sym];
        var px = q && q.ok ? fmt(sym, q.price) : "—";
        var pct = q && q.pct != null ? Number(q.pct) : null;
        var pctStr = pct != null ? (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%" : "";
        var cls = pct != null ? (pct < 0 ? "text-red-400" : pct > 0 ? "text-emerald-400" : "") : "text-slate-500";
        return (
          '<div class="px-4 py-3 flex items-center gap-3">' +
          '<button type="button" data-focus="' +
          sym +
          '" class="flex-1 text-left min-w-0">' +
          '<div class="font-semibold">' +
          sym +
          '</div><div class="text-[10px] text-slate-500">' +
          m.name +
          " · " +
          m.category +
          "</div></button>" +
          '<div class="text-right shrink-0"><div class="mono text-sm">' +
          px +
          '</div><div class="mono text-[10px] ' +
          cls +
          '">' +
          pctStr +
          "</div></div>" +
          '<button type="button" data-remove="' +
          sym +
          '" class="px-2.5 py-1.5 text-[10px] rounded border border-line text-slate-400 hover:text-red-400 hover:border-red-400/40">Remove</button>' +
          "</div>"
        );
      })
      .join("");

    list.querySelectorAll("[data-remove]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        removeSymbol(btn.getAttribute("data-remove"));
      });
    });
    list.querySelectorAll("[data-focus]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.symbol = btn.getAttribute("data-focus");
        renderChartSelect();
        loadOne(state.symbol);
        goNav("chart");
      });
    });
  }

  function renderChartSelect() {
    var sel = $("chart-symbol");
    if (!sel) return;
    sel.innerHTML = state.watchlist
      .map(function (s) {
        return (
          '<option value="' +
          s +
          '"' +
          (s === state.symbol ? " selected" : "") +
          ">" +
          s +
          " — " +
          meta(s).name +
          "</option>"
        );
      })
      .join("");
  }

  function renderSignals() {
    var box = $("signals-list");
    var metaEl = $("signals-meta");
    if (!box) return;
    if (!state.watchlist.length) {
      box.innerHTML =
        '<div class="panel p-6 text-center text-sm text-slate-500">Add symbols on the Watchlist tab, then Scan all.</div>';
      if (metaEl) metaEl.textContent = "Watchlist empty";
      return;
    }
    if (metaEl)
      metaEl.textContent = state.watchlist.length + " symbol(s) · H1 scan · conf ≥ 75 required for BUY/SELL";

    box.innerHTML = state.watchlist
      .map(function (sym) {
        var sig = state.signalCache[sym];
        if (!sig) {
          return (
            '<div class="panel p-4" id="sig-card-' +
            sym +
            '">' +
            '<div class="flex justify-between"><div class="font-semibold">' +
            sym +
            '</div><div class="text-xs text-slate-500">Waiting…</div></div></div>'
          );
        }
        var dec = sig.decision || "NO_TRADE";
        var conf = sig.confidence != null ? sig.confidence + "/100" : "—";
        var decCls =
          dec === "BUY" ? "text-emerald-400" : dec === "SELL" ? "text-red-400" : "text-slate-400";
        var levels =
          dec === "BUY" || dec === "SELL"
            ? '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs mono">' +
              "<div>Entry " +
              fmt(sym, sig.entry) +
              "</div><div class=\"text-red-400\">SL " +
              fmt(sym, sig.sl) +
              "</div><div class=\"text-emerald-400\">TP1 " +
              fmt(sym, sig.tp1) +
              "</div><div>RR " +
              (sig.rr1 != null ? Number(sig.rr1).toFixed(2) : "—") +
              "</div></div>"
            : "";
        return (
          '<div class="panel p-4">' +
          '<div class="flex flex-wrap justify-between gap-2">' +
          "<div><div class=\"font-semibold\">" +
          sym +
          ' <span class="text-[10px] text-slate-500 font-normal">' +
          meta(sym).name +
          "</span></div>" +
          '<div class="text-lg font-bold ' +
          decCls +
          '">' +
          dec +
          "</div></div>" +
          '<div class="text-right"><div class="text-[10px] text-slate-500">Conf</div><div class="mono">' +
          conf +
          "</div></div></div>" +
          '<p class="text-xs text-slate-400 mt-2">' +
          (sig.explanation || sig.reason || "—") +
          "</p>" +
          levels +
          "</div>"
        );
      })
      .join("");
  }

  async function loadQuotes() {
    if (!state.watchlist.length) return;
    try {
      var r = await fetch("/api/price?symbol=" + encodeURIComponent(state.watchlist.join(",")), {
        cache: "no-store"
      });
      var data = await r.json();
      if (data && data.quotes) {
        state.quotes = data.quotes;
        renderWatch();
        var q = state.quotes[state.symbol];
        if (q && q.ok) setText("hdr-price", fmt(state.symbol, q.price));
      }
    } catch (e) {}
  }

  async function loadOne(sym) {
    if (!sym) return;
    setText("feed-status", "Scanning " + sym + "…");
    try {
      var r = await fetch(
        "/api/chart-analysis?symbol=" + encodeURIComponent(sym) + "&tf=" + encodeURIComponent(state.tf),
        { cache: "no-store" }
      );
      var data = await r.json();
      if (!data.ok) {
        state.signalCache[sym] = {
          decision: "NO_TRADE",
          reason: data.error || "FEED_UNAVAILABLE",
          confidence: 0
        };
        setText("ch-dec", "NO TRADE");
        setText("ch-conf", "—");
        setText("feed-status", data.error || "Unavailable");
        renderSignals();
        return;
      }
      var sig = data.signal || {};
      state.signalCache[sym] = {
        decision: sig.decision,
        confidence: sig.confidence,
        reason: sig.reason,
        explanation: sig.explanation,
        entry: sig.entry,
        sl: sig.sl,
        tp1: sig.tp1,
        tp2: sig.tp2,
        tp3: sig.tp3,
        rr1: sig.rr1
      };
      if (state.candleSeries && data.series) {
        state.candleSeries.setData(data.series);
        if (state.chart) state.chart.timeScale().fitContent();
        state.priceLines.forEach(function (pl) {
          try {
            state.candleSeries.removePriceLine(pl);
          } catch (e) {}
        });
        state.priceLines = [];
        var lv = data.overlays && data.overlays.levels;
        if (lv) {
          ["entry", "sl", "tp1"].forEach(function (k) {
            if (lv[k] == null) return;
            var col = k === "sl" ? "#ef4444" : k === "entry" ? "#3b82f6" : "#22c55e";
            state.priceLines.push(
              state.candleSeries.createPriceLine({
                price: lv[k],
                color: col,
                lineWidth: 1,
                lineStyle: LightweightCharts.LineStyle.Dashed,
                axisLabelVisible: true,
                title: k.toUpperCase()
              })
            );
          });
        }
      }
      setText("ch-dec", sig.decision || "NO_TRADE");
      setText("ch-conf", sig.confidence != null ? sig.confidence + "/100" : "—");
      setText("ch-entry", fmt(sym, sig.entry));
      setText("ch-sl", fmt(sym, sig.sl));
      setText("hdr-price", fmt(sym, data.lastPrice));
      setText(
        "feed-status",
        data.source + " · " + data.feed + " · " + data.candleCount + " bars · " + data.durationMs + "ms"
      );
      renderSignals();
    } catch (e) {
      setText("feed-status", "Network error");
    }
  }

  async function scanAll() {
    var btn = $("btn-scan-all");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Scanning…";
    }
    for (var i = 0; i < state.watchlist.length; i++) {
      await loadOne(state.watchlist[i]);
    }
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Scan all";
    }
    renderSignals();
  }

  function goNav(view) {
    document.querySelectorAll("[data-nav]").forEach(function (b) {
      b.classList.toggle("nav-active", b.getAttribute("data-nav") === view);
    });
    document.querySelectorAll("[data-view]").forEach(function (p) {
      p.classList.toggle("hidden", p.getAttribute("data-view") !== view);
    });
    if (view === "chart" && state.chart) {
      setTimeout(function () {
        state.chart.timeScale().fitContent();
      }, 50);
    }
    if (view === "signals") renderSignals();
  }

  function initNav() {
    document.querySelectorAll("[data-nav]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        goNav(btn.getAttribute("data-nav"));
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
      height: Math.max(340, Math.min(480, window.innerHeight * 0.42))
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

  function initControls() {
    var search = $("sym-search");
    if (search) {
      search.addEventListener("input", function () {
        renderSearch(search.value);
      });
    }
    var clr = $("btn-clear-watch");
    if (clr) {
      clr.addEventListener("click", function () {
        if (!confirm("Remove all symbols from your watchlist?")) return;
        state.watchlist = [];
        saveWatch();
        state.symbol = null;
        state.signalCache = {};
        renderWatch();
        renderChartSelect();
        renderSignals();
      });
    }
    var scanAllBtn = $("btn-scan-all");
    if (scanAllBtn) scanAllBtn.addEventListener("click", scanAll);
    var scanOne = $("btn-scan-one");
    if (scanOne)
      scanOne.addEventListener("click", function () {
        loadOne(state.symbol);
      });
    var sel = $("chart-symbol");
    if (sel) {
      sel.addEventListener("change", function () {
        state.symbol = sel.value;
        loadOne(state.symbol);
      });
    }
    document.querySelectorAll("[data-tf]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.tf = btn.getAttribute("data-tf");
        document.querySelectorAll("[data-tf]").forEach(function (b) {
          b.classList.toggle("chip-on", b === btn);
        });
        loadOne(state.symbol);
      });
    });
    var risk = $("btn-risk");
    if (risk) {
      risk.addEventListener("click", function () {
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
  }

  function boot() {
    loadWatch();
    clock();
    setInterval(clock, 1000);
    initNav();
    initChart();
    initControls();
    renderWatch();
    renderChartSelect();
    renderSignals();
    loadQuotes();
    setInterval(loadQuotes, 20000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
