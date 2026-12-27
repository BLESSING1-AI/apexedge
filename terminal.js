/** ApexEdge 2026 terminal — watchlist + signals */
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
      el.textContent = new Date().toLocaleString("en-ZA", {
        timeZone: "Africa/Johannesburg",
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
  }

  function addSymbol(sym) {
    sym = String(sym || "").toUpperCase();
    if (!UNIVERSE.some(function (u) {
      return u.symbol === sym;
    }))
      return;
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
    }).slice(0, 10);
    if (!hits.length) {
      box.innerHTML = '<div class="empty" style="padding:16px">No match</div>';
      return;
    }
    box.innerHTML = hits
      .map(function (u) {
        var on = state.watchlist.indexOf(u.symbol) >= 0;
        return (
          '<div class="hit">' +
          "<div><div class=\"sym\">" +
          u.symbol +
          '</div><div class="nm">' +
          u.name +
          " · " +
          u.category +
          "</div></div>" +
          (on
            ? '<span class="badge">Added</span>'
            : '<button type="button" class="btn btn-gold btn-sm" data-add="' +
              u.symbol +
              '">Add</button>') +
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
    setText("stat-wl", String(state.watchlist.length));
    setText("stat-uni", String(UNIVERSE.length));
    var list = $("watch-list");
    if (!list) return;
    if (!state.watchlist.length) {
      list.innerHTML =
        '<div class="empty">Search above and press Add to build your list.</div>';
      return;
    }
    list.innerHTML = state.watchlist
      .map(function (sym) {
        var m = meta(sym);
        var q = state.quotes[sym];
        var px = q && q.ok ? fmt(sym, q.price) : "—";
        var pct = q && q.pct != null ? Number(q.pct) : null;
        var pctStr = pct != null ? (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%" : "";
        var cls = pct != null ? (pct < 0 ? "dn" : pct > 0 ? "up" : "") : "";
        return (
          '<div class="wrow">' +
          '<button type="button" class="main" data-focus="' +
          sym +
          '">' +
          '<div class="sym">' +
          sym +
          '</div><div class="nm">' +
          m.name +
          " · " +
          m.category +
          "</div></button>" +
          '<div class="px"><div class="p">' +
          px +
          '</div><div class="c ' +
          cls +
          '">' +
          pctStr +
          "</div></div>" +
          '<button type="button" class="btn btn-danger btn-sm" data-remove="' +
          sym +
          '">Remove</button></div>'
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
        '<div class="card"><div class="empty">Add symbols on Watchlist, then Scan all.</div></div>';
      if (metaEl) metaEl.textContent = "Watchlist empty";
      return;
    }
    if (metaEl)
      metaEl.textContent =
        state.watchlist.length + " symbol(s) · conf ≥ 75 · RR ≥ 1.8 for plans";

    box.innerHTML = state.watchlist
      .map(function (sym) {
        var sig = state.signalCache[sym];
        if (!sig) {
          return (
            '<div class="sig" style="margin-bottom:10px">' +
            '<div class="top"><div><div class="sym" style="font-weight:700">' +
            sym +
            '</div></div><div style="color:var(--dim);font-size:12px">Pending</div></div></div>'
          );
        }
        var dec = sig.decision || "NO_TRADE";
        var cls = dec === "BUY" ? "buy" : dec === "SELL" ? "sell" : "";
        var conf = sig.confidence != null ? sig.confidence + "/100" : "—";
        var levels =
          dec === "BUY" || dec === "SELL"
            ? '<div class="levels">' +
              '<div class="lv"><div class="l">Entry</div><div class="x">' +
              fmt(sym, sig.entry) +
              "</div></div>" +
              '<div class="lv"><div class="l">SL</div><div class="x" style="color:var(--red)">' +
              fmt(sym, sig.sl) +
              "</div></div>" +
              '<div class="lv"><div class="l">TP1</div><div class="x" style="color:var(--green)">' +
              fmt(sym, sig.tp1) +
              "</div></div>" +
              '<div class="lv"><div class="l">RR</div><div class="x">' +
              (sig.rr1 != null ? Number(sig.rr1).toFixed(2) : "—") +
              "</div></div></div>"
            : "";
        return (
          '<div class="sig ' +
          cls +
          '" style="margin-bottom:10px">' +
          '<div class="top">' +
          "<div><div style=\"font-size:12px;color:var(--muted)\">" +
          sym +
          " · " +
          meta(sym).name +
          '</div><div class="dec">' +
          dec +
          "</div></div>" +
          '<div style="text-align:right"><div style="font-size:10px;color:var(--dim)">CONF</div><div class="mono" style="font-weight:600">' +
          conf +
          "</div></div></div>" +
          '<div class="why">' +
          (sig.explanation || sig.reason || "—") +
          "</div>" +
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
          [
            ["entry", "#60a5fa", "IN"],
            ["sl", "#f87171", "SL"],
            ["tp1", "#34d399", "TP1"]
          ].forEach(function (row) {
            if (lv[row[0]] == null) return;
            state.priceLines.push(
              state.candleSeries.createPriceLine({
                price: lv[row[0]],
                color: row[1],
                lineWidth: 1,
                lineStyle: LightweightCharts.LineStyle.Dashed,
                axisLabelVisible: true,
                title: row[2]
              })
            );
          });
        }
      }
      setText("ch-dec", sig.decision || "NO_TRADE");
      setText("ch-conf", sig.confidence != null ? sig.confidence + "/100" : "—");
      setText("ch-entry", fmt(sym, sig.entry));
      setText("ch-sl", fmt(sym, sig.sl));
      setText(
        "feed-status",
        (data.source || "") +
          " · " +
          (data.feed || "") +
          " · " +
          (data.candleCount || 0) +
          " bars · " +
          (data.durationMs || 0) +
          "ms"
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
      b.classList.toggle("on", b.getAttribute("data-nav") === view);
    });
    document.querySelectorAll("[data-panel]").forEach(function (p) {
      p.classList.toggle("on", p.getAttribute("data-panel") === view);
    });
    if (view === "chart" && state.chart) {
      setTimeout(function () {
        state.chart.timeScale().fitContent();
      }, 40);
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
      layout: { background: { color: "#0c0c11" }, textColor: "#8b8b9e" },
      grid: { vertLines: { color: "#1a1a24" }, horzLines: { color: "#1a1a24" } },
      rightPriceScale: { borderColor: "#22222e" },
      timeScale: { borderColor: "#22222e", timeVisible: true },
      width: el.clientWidth,
      height: Math.max(340, Math.min(440, window.innerHeight * 0.4))
    });
    state.candleSeries = state.chart.addCandlestickSeries({
      upColor: "#34d399",
      downColor: "#f87171",
      borderUpColor: "#34d399",
      borderDownColor: "#f87171",
      wickUpColor: "#34d399",
      wickDownColor: "#f87171"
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
        if (!confirm("Clear entire watchlist?")) return;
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
          b.classList.toggle("on", b === btn);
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
