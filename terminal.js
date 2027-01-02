/** ApexEdge web terminal — watchlist, markets, signals, chart, desk */
(function () {
  var WL_KEY = "apexedge_watchlist_v1";
  var ALERT_KEY = "apexedge_alerts_v1";
  var UNIVERSE =
    typeof window.APEX_SUPPORTED_SYMBOLS !== "undefined"
      ? window.APEX_SUPPORTED_SYMBOLS
      : [{ symbol: "XAUUSD", name: "Gold", category: "metals", digits: 2 }];

  var state = {
    watchlist: [],
    symbol: null,
    tf: "H1",
    chart: null,
    candleSeries: null,
    emaSeries: { ema9: null, ema21: null, ema50: null },
    priceLines: [],
    quotes: {},
    allQuotes: {},
    fx: {},
    signalCache: {},
    newsEvents: [],
    newsSignals: {},
    newsTimeline: {},
    newsBusy: {},
    openTrades: [],
    tradeAdvice: {},
    journal: [],
    newsAlertMins: 15,
    newsNotified: {},
    alerts: [],
    marketCat: "all",
    showEma: true,
    showLevels: true,
    lastChart: null,
    quoteError: null
  };

  function $(id) {
    return document.getElementById(id);
  }
  function setText(id, v) {
    var el = $(id);
    if (el) el.textContent = v == null || v === "" ? "—" : String(v);
  }
  function banner(id, msg, on) {
    var el = $(id);
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("on", !!on && !!msg);
  }
  function toast(msg) {
    var el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      el.classList.remove("on");
    }, 4200);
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
      state.watchlist = ["XAUUSD", "BTCUSD", "EURUSD"];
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

  function loadAlerts() {
    try {
      var raw = JSON.parse(localStorage.getItem(ALERT_KEY) || "[]");
      state.alerts = Array.isArray(raw) ? raw : [];
    } catch (e) {
      state.alerts = [];
    }
  }
  function saveAlerts() {
    try {
      localStorage.setItem(ALERT_KEY, JSON.stringify(state.alerts));
    } catch (e) {}
  }

  function meta(sym) {
    for (var i = 0; i < UNIVERSE.length; i++) {
      if (UNIVERSE[i].symbol === sym) return UNIVERSE[i];
    }
    return { symbol: sym, name: sym, category: "", digits: 2 };
  }

  function fmt(sym, n) {
    if (n == null || isNaN(n)) return "—";
    var dig = meta(sym).digits != null ? meta(sym).digits : 2;
    return Number(n).toFixed(dig);
  }

  function quoteOf(sym) {
    return state.quotes[sym] || state.allQuotes[sym] || null;
  }

  function clock() {
    var snap = window.ApexSessions ? ApexSessions.snapshot(new Date()) : null;
    var el = $("live-clock");
    if (el) el.textContent = (snap ? snap.sast : "") + " SAST";
    var mini = $("session-mini");
    if (mini && snap) mini.textContent = snap.label;
    var sc = $("sess-clock");
    if (sc && snap) sc.textContent = snap.sastDate + " · " + snap.sast;
    renderSessions(snap);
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
    renderRiskSelect();
    renderAlertSelect();
    loadQuotes();
  }

  function removeSymbol(sym) {
    sym = String(sym || "").toUpperCase();
    state.watchlist = state.watchlist.filter(function (s) { return s !== sym; });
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
          '<div class="hit"><div><div class="sym">' +
          u.symbol +
          '</div><div class="nm">' +
          u.name +
          " · " +
          u.category +
          "</div></div>" +
          (on
            ? '<span class="badge">Added</span>'
            : '<button type="button" class="btn btn-gold btn-sm" data-add="' + u.symbol + '">Add</button>') +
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

  function quoteCells(sym) {
    var q = quoteOf(sym);
    var px = q && q.ok ? fmt(sym, q.price) : "—";
    var pct = q && q.pct != null ? Number(q.pct) : null;
    var pctStr = pct != null ? (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%" : q && q.ok ? "live" : q && q.error ? "no feed" : "";
    var cls = pct != null ? (pct < 0 ? "dn" : pct > 0 ? "up" : "") : "";
    return { px: px, pctStr: pctStr, cls: cls, q: q };
  }

  function renderWatch() {
    setText("stat-wl", String(state.watchlist.length));
    setText("stat-uni", String(UNIVERSE.length));
    var list = $("watch-list");
    if (!list) return;
    if (!state.watchlist.length) {
      list.innerHTML = '<div class="empty">Search above and press Add to build your list.</div>';
      return;
    }
    list.innerHTML = state.watchlist
      .map(function (sym) {
        var m = meta(sym);
        var c = quoteCells(sym);
        return (
          '<div class="wrow"><button type="button" class="main" data-focus="' +
          sym +
          '"><div class="sym">' +
          sym +
          '</div><div class="nm">' +
          m.name +
          " · " +
          m.category +
          (c.q && c.q.source ? " · " + c.q.source : "") +
          "</div></button>" +
          '<div class="px"><div class="p">' +
          c.px +
          '</div><div class="c ' +
          c.cls +
          '">' +
          c.pctStr +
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

  function renderMarketCats() {
    var box = $("market-cats");
    if (!box) return;
    var cats = ["all"].concat(window.APEX_CATEGORIES || []);
    box.innerHTML = cats
      .map(function (c) {
        return '<button type="button" class="chip' + (state.marketCat === c ? " on" : "") + '" data-cat="' + c + '">' + c + "</button>";
      })
      .join("");
    box.querySelectorAll("[data-cat]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.marketCat = btn.getAttribute("data-cat");
        renderMarketCats();
        renderMarkets();
      });
    });
  }

  function renderMarkets() {
    var list = $("markets-list");
    if (!list) return;
    var rows = UNIVERSE.filter(function (u) {
      return state.marketCat === "all" || u.category === state.marketCat;
    });
    list.innerHTML = rows
      .map(function (u) {
        var c = quoteCells(u.symbol);
        var on = state.watchlist.indexOf(u.symbol) >= 0;
        return (
          '<div class="mrow"><button type="button" class="main" data-mfocus="' +
          u.symbol +
          '"><div class="sym">' +
          u.symbol +
          '</div><div class="nm">' +
          u.name +
          " · " +
          u.category +
          "</div></button>" +
          '<div class="px"><div class="p">' +
          c.px +
          '</div><div class="c ' +
          c.cls +
          '">' +
          c.pctStr +
          "</div></div>" +
          (on
            ? '<span class="badge">Listed</span>'
            : '<button type="button" class="btn btn-gold btn-sm" data-add="' + u.symbol + '">Add</button>') +
          "</div>"
        );
      })
      .join("");
    list.querySelectorAll("[data-add]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        addSymbol(btn.getAttribute("data-add"));
        renderMarkets();
      });
    });
    list.querySelectorAll("[data-mfocus]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var sym = btn.getAttribute("data-mfocus");
        if (state.watchlist.indexOf(sym) < 0) addSymbol(sym);
        state.symbol = sym;
        renderChartSelect();
        loadOne(sym);
        goNav("chart");
      });
    });
  }

  function fillSelect(sel, symbols, selected) {
    if (!sel) return;
    sel.innerHTML = symbols
      .map(function (s) {
        return '<option value="' + s + '"' + (s === selected ? " selected" : "") + ">" + s + " — " + meta(s).name + "</option>";
      })
      .join("");
  }

  function renderChartSelect() {
    fillSelect($("chart-symbol"), state.watchlist.length ? state.watchlist : UNIVERSE.map(function (u) { return u.symbol; }), state.symbol);
  }
  function renderRiskSelect() {
    fillSelect($("risk-symbol"), UNIVERSE.map(function (u) { return u.symbol; }), state.symbol || "XAUUSD");
  }
  function renderAlertSelect() {
    fillSelect($("alert-symbol"), UNIVERSE.map(function (u) { return u.symbol; }), state.symbol || "XAUUSD");
  }

  function renderSignals() {
    var box = $("signals-list");
    var metaEl = $("signals-meta");
    if (!box) return;
    if (!state.watchlist.length) {
      box.innerHTML = '<div class="card"><div class="empty">Add symbols on Watchlist, then Scan all.</div></div>';
      if (metaEl) metaEl.textContent = "Watchlist empty";
      return;
    }
    if (metaEl) metaEl.textContent = state.watchlist.length + " symbol(s) · conf ≥ 75 · RR ≥ 1.8 for plans";
    box.innerHTML = state.watchlist
      .map(function (sym) {
        var sig = state.signalCache[sym];
        if (!sig) {
          return '<div class="sig" style="margin-bottom:10px"><div class="top"><div><div class="sym">' + sym + '</div></div><div style="color:var(--dim);font-size:12px">Pending</div></div></div>';
        }
        var dec = sig.decision || "NO_TRADE";
        var cls = dec === "BUY" ? "buy" : dec === "SELL" ? "sell" : "";
        var conf = sig.confidence != null ? sig.confidence + "/100" : "—";
        var levels =
          dec === "BUY" || dec === "SELL"
            ? '<div class="levels"><div class="lv"><div class="l">Entry</div><div class="x">' +
              fmt(sym, sig.entry) +
              '</div></div><div class="lv"><div class="l">SL</div><div class="x" style="color:var(--red)">' +
              fmt(sym, sig.sl) +
              '</div></div><div class="lv"><div class="l">TP1</div><div class="x" style="color:var(--green)">' +
              fmt(sym, sig.tp1) +
              '</div></div><div class="lv"><div class="l">RR</div><div class="x">' +
              (sig.rr1 != null ? Number(sig.rr1).toFixed(2) : "—") +
              "</div></div></div>"
            : "";
        var advice = tradeAdviceFor(sym);
        var take =
          dec === "BUY" || dec === "SELL"
            ? '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">' +
              '<button type="button" class="btn btn-gold btn-sm" data-take="' + sym + '">Mark taken</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-copy="' + sym + '">Copy MT5</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-share="' + sym + '">Share card</button></div>' +
              (advice ? '<div class="news-sig">' + advice + "</div>" : "")
            : "";
        return (
          '<div class="sig ' + cls + '" style="margin-bottom:10px"><div class="top"><div><div style="font-size:12px;color:var(--muted)">' +
          sym + " · " + meta(sym).name + '</div><div class="dec">' + String(dec).replace(/_/g, " ") +
          '</div></div><div style="text-align:right"><div style="font-size:10px;color:var(--dim)">CONF</div><div class="mono" style="font-weight:600">' +
          conf + '</div></div></div><div class="why">' + (sig.explanation || sig.reason || "—") + "</div>" + levels + take + "</div>"
        );
      })
      .join("");
    box.querySelectorAll("[data-take]").forEach(function (btn) {
      btn.addEventListener("click", function () { takeSignal(btn.getAttribute("data-take")); });
    });
    box.querySelectorAll("[data-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () { copyMt5(btn.getAttribute("data-copy")); });
    });
    box.querySelectorAll("[data-share]").forEach(function (btn) {
      btn.addEventListener("click", function () { shareCard(btn.getAttribute("data-share")); });
    });
    renderOpenTrades();
  }

  function renderSessions(snap) {
    var grid = $("session-grid");
    if (!grid || !snap) return;
    grid.innerHTML = snap.sessions
      .map(function (s) {
        return (
          '<div class="sess' + (s.open ? " on" : "") + '"><div class="n">' + s.name +
          '</div><div class="s">' + (s.open ? "Open" : "Closed") + " · local " + s.localTime +
          "</div></div>"
        );
      })
      .join("");
    var note = $("session-note");
    if (note) {
      note.textContent = snap.fxClosed
        ? "FX weekend close is in effect. Crypto may still print. Session boxes still show each centre’s local clock."
        : snap.overlap
          ? "Open now: " + snap.label + ". Overlap: " + snap.overlap + "."
          : "Open now: " + snap.label + ".";
    }
  }

  function renderAlerts() {
    var list = $("alert-list");
    if (!list) return;
    if (!state.alerts.length) {
      list.innerHTML = '<div class="empty">No alerts yet. Save a price level above.</div>';
      return;
    }
    list.innerHTML = state.alerts
      .map(function (a) {
        var q = quoteOf(a.symbol);
        var px = q && q.ok ? fmt(a.symbol, q.price) : "—";
        return (
          '<div class="wrow"><div class="main"><div class="sym">' + a.symbol + " " + a.cond + " " + fmt(a.symbol, a.price) +
          '</div><div class="nm">' + (a.triggered ? "Triggered" : "Watching") + " · last " + px +
          '</div></div><button type="button" class="btn btn-danger btn-sm" data-adel="' + a.id + '">Remove</button></div>'
        );
      })
      .join("");
    list.querySelectorAll("[data-adel]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-adel");
        state.alerts = state.alerts.filter(function (a) { return a.id !== id; });
        saveAlerts();
        renderAlerts();
      });
    });
  }

  function checkAlerts() {
    var fired = [];
    state.alerts.forEach(function (a) {
      if (a.triggered) return;
      var q = quoteOf(a.symbol);
      if (!q || !q.ok || q.price == null) return;
      var hit = a.cond === "above" ? q.price >= a.price : q.price <= a.price;
      if (hit) {
        a.triggered = true;
        a.triggeredAt = Date.now();
        fired.push(a);
      }
    });
    if (!fired.length) return;
    saveAlerts();
    renderAlerts();
    fired.forEach(function (a) {
      var msg = a.symbol + " " + a.cond + " " + fmt(a.symbol, a.price);
      toast("Alert: " + msg);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try { new Notification("ApexEdge alert", { body: msg, icon: "/icons/icon-192.png" }); } catch (e) {}
      }
    });
  }

  async function loadQuotes() {
    var symbols = UNIVERSE.map(function (u) { return u.symbol; }).join(",");
    try {
      var r = await fetch("/api/price?symbol=" + encodeURIComponent(symbols), { cache: "no-store" });
      var data = await r.json();
      if (data && data.quotes) {
        state.allQuotes = data.quotes;
        state.quotes = data.quotes;
        state.fx = data.fx || {};
        state.quoteError = data.ok ? null : data.error || "Quote feed error";
        if (state.fx.USDZAR) setText("stat-fx", Number(state.fx.USDZAR).toFixed(3));
        var failed = Object.keys(data.quotes).filter(function (s) { return !data.quotes[s] || !data.quotes[s].ok; });
        banner("feed-banner", failed.length ? "Some quotes unavailable: " + failed.join(", ") : "", failed.length > 0);
        var dot = $("live-dot");
        if (dot) dot.classList.toggle("off", !data.ok);
        renderWatch();
        renderMarkets();
        renderAlerts();
        checkAlerts();
        renderOpenTrades();
      } else {
        banner("feed-banner", (data && (data.error || data.hint)) || "Could not load quotes", true);
      }
    } catch (e) {
      banner("feed-banner", "Network error loading quotes. Check connection and retry.", true);
    }
  }

  function ensureChart() {
    var el = $("chart-container");
    if (!el || typeof LightweightCharts === "undefined") return false;
    if (state.chart) {
      state.chart.applyOptions({ width: el.clientWidth || 320 });
      return true;
    }
    state.chart = LightweightCharts.createChart(el, {
      layout: { background: { color: "#0c0c11" }, textColor: "#8b8b9e" },
      grid: { vertLines: { color: "#1a1a24" }, horzLines: { color: "#1a1a24" } },
      rightPriceScale: { borderColor: "#22222e" },
      timeScale: { borderColor: "#22222e", timeVisible: true },
      width: el.clientWidth || 320,
      height: Math.max(320, Math.min(460, window.innerHeight * 0.42))
    });
    state.candleSeries = state.chart.addCandlestickSeries({
      upColor: "#34d399", downColor: "#f87171", borderUpColor: "#34d399", borderDownColor: "#f87171",
      wickUpColor: "#34d399", wickDownColor: "#f87171"
    });
    state.emaSeries.ema9 = state.chart.addLineSeries({ color: "#e8b84a", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    state.emaSeries.ema21 = state.chart.addLineSeries({ color: "#60a5fa", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    state.emaSeries.ema50 = state.chart.addLineSeries({ color: "#c084fc", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    if (window.ResizeObserver) {
      new ResizeObserver(function () {
        if (state.chart && el) state.chart.applyOptions({ width: el.clientWidth || 320 });
      }).observe(el);
    } else {
      window.addEventListener("resize", function () {
        if (state.chart && el) state.chart.applyOptions({ width: el.clientWidth || 320 });
      });
    }
    return true;
  }

  function applyChartData(data) {
    if (!ensureChart() || !state.candleSeries || !data || !data.series) return;
    state.candleSeries.setData(data.series);
    ["ema9", "ema21", "ema50"].forEach(function (k) {
      var series = state.emaSeries[k];
      if (!series) return;
      series.setData(state.showEma && data.ema && data.ema[k] ? data.ema[k] : []);
    });
    state.priceLines.forEach(function (pl) {
      try { state.candleSeries.removePriceLine(pl); } catch (e) {}
    });
    state.priceLines = [];
    var lv = data.overlays && data.overlays.levels;
    if (state.showLevels && lv) {
      [["entry", "#60a5fa", "IN"], ["sl", "#f87171", "SL"], ["tp1", "#34d399", "TP1"]].forEach(function (row) {
        if (lv[row[0]] == null) return;
        state.priceLines.push(state.candleSeries.createPriceLine({
          price: lv[row[0]], color: row[1], lineWidth: 1,
          lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: row[2]
        }));
      });
    }
    if (state.chart) state.chart.timeScale().fitContent();
  }

  async function loadOne(sym) {
    if (!sym) return;
    setText("feed-status", "Scanning " + sym + "…");
    try {
      var r = await fetch("/api/chart-analysis?symbol=" + encodeURIComponent(sym) + "&tf=" + encodeURIComponent(state.tf), { cache: "no-store" });
      var data = await r.json();
      if (!data.ok) {
        state.signalCache[sym] = { decision: "NO_TRADE", reason: data.hint || data.error || "FEED_UNAVAILABLE", confidence: 0 };
        setText("ch-dec", "NO TRADE");
        setText("ch-conf", "—");
        setText("feed-status", data.hint || data.error || "Unavailable");
        renderSignals();
        return;
      }
      state.lastChart = data;
      var sig = data.signal || {};
      state.signalCache[sym] = {
        decision: sig.decision, confidence: sig.confidence, reason: sig.reason, explanation: sig.explanation,
        entry: sig.entry, sl: sig.sl, tp1: sig.tp1, tp2: sig.tp2, tp3: sig.tp3, rr1: sig.rr1
      };
      applyChartData(data);
      setText("ch-dec", sig.decision || "NO_TRADE");
      setText("ch-conf", sig.confidence != null ? sig.confidence + "/100" : "—");
      setText("ch-entry", fmt(sym, sig.entry));
      setText("ch-sl", fmt(sym, sig.sl));
      var ind = data.indicators || {};
      setText("ch-rsi", ind.rsi != null ? Number(ind.rsi).toFixed(1) : "—");
      setText("ch-atr", ind.atr != null ? fmt(sym, ind.atr) : "—");
      setText("ch-crt", (data.crt && (data.crt.phase || data.crt.summary)) || "—");
      setText("ch-struct", (data.structure && data.structure.bias) || "—");
      var mtf = data.mtf || {};
      setText("mtf-m15", mtf.m15 || "—");
      setText("mtf-h1", mtf.h1 || "—");
      setText("mtf-h4", mtf.h4 || "—");
      if (sig.decision === "BUY" || sig.decision === "SELL") {
        addJournal({
          id: "aether:" + sym + ":" + (sig.decision) + ":" + (sig.entry || ""),
          kind: "AETHER",
          symbol: sym,
          title: sym + " " + sig.decision,
          detail: (sig.explanation || sig.reason || "") + " · conf " + (sig.confidence || "—")
        });
      }
      setText(
        "feed-status",
        (data.source || "") +
          " · " +
          (data.feed || "") +
          (data.feed === "PAXG-USD" ? " · gold proxy, confirm spot on broker" : "") +
          " · " +
          (data.candleCount || 0) +
          " bars · " +
          (data.durationMs || 0) +
          "ms"
      );
      if (sig.entry) {
        var entryEl = $("risk-entry");
        var slEl = $("risk-sl");
        var tpEl = $("risk-tp");
        if (entryEl && !entryEl.value) entryEl.value = sig.entry;
        if (slEl && !slEl.value && sig.sl) slEl.value = sig.sl;
        if (tpEl && !tpEl.value && sig.tp1) tpEl.value = sig.tp1;
      }
      renderSignals();
    } catch (e) {
      setText("feed-status", "Network error");
    }
  }

  async function scanAll() {
    var btn = $("btn-scan-all");
    if (btn) { btn.disabled = true; btn.textContent = "Scanning…"; }
    try {
      for (var i = 0; i < state.watchlist.length; i += 4) {
        var batch = state.watchlist.slice(i, i + 4);
        var r = await fetch("/api/aether-scan?symbol=" + encodeURIComponent(batch.join(",")), { cache: "no-store" });
        var data = await r.json();
        if (data && data.results) {
          data.results.forEach(function (res) {
            state.signalCache[res.symbol] = {
              decision: res.decision, confidence: res.confidence, reason: res.reason, explanation: res.explanation,
              entry: res.entry, sl: res.sl, tp1: res.tp1, tp2: res.tp2, tp3: res.tp3, rr1: res.rr1
            };
          });
          renderSignals();
        }
      }
    } catch (e) {
      banner("feed-banner", "Scan failed — network or feed error.", true);
    }
    if (btn) { btn.disabled = false; btn.textContent = "Scan all"; }
    renderSignals();
  }

  function sastLabel(ts) {
    try {
      return new Date(ts).toLocaleString("en-ZA", {
        timeZone: "Africa/Johannesburg", weekday: "short", day: "2-digit", month: "short",
        hour: "2-digit", minute: "2-digit", hour12: false
      }) + " SAST";
    } catch (e) {
      return new Date(ts).toISOString();
    }
  }

  async function loadCalendar() {
    var list = $("calendar-list");
    var metaEl = $("calendar-meta");
    if (list) list.innerHTML = '<div class="empty">Loading calendar…</div>';
    try {
      var medium = $("news-medium") && $("news-medium").checked ? "&medium=1" : "";
      var r = await fetch("/api/calendar?_=" + Date.now() + medium, { cache: "no-store" });
      var data = await r.json();
      var events = (data && data.events) || [];
      if (metaEl) {
        metaEl.textContent = data.degraded
          ? data.error || "Live calendar unavailable — showing curated events."
          : events.length + " high-impact event(s) · times in SAST";
      }
      if (!list) return;
      if (!events.length) {
        list.innerHTML = '<div class="empty">No upcoming high-impact events in the current window.</div>';
        return;
      }
      list.innerHTML = events.map(function (e) {
        return (
          '<div class="cal-row"><div class="mono" style="font-size:11px;color:var(--muted)">' +
          sastLabel(e.timestamp) +
          '</div><div><div style="font-weight:600;font-size:14px">' + (e.name || "Event") +
          '</div><div class="nm">' + (e.currency || e.country || "") +
          (e.forecast != null ? " · forecast " + e.forecast : "") +
          (e.previous != null ? " · prev " + e.previous : "") +
          '</div></div><span class="badge">' + (e.importance || "HIGH") + "</span></div>"
        );
      }).join("");
    } catch (e) {
      if (list) list.innerHTML = '<div class="empty">Calendar could not be loaded. Retry in a moment.</div>';
    }
  }

  function goNav(view) {
    document.querySelectorAll("[data-nav]").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-nav") === view);
    });
    document.querySelectorAll("[data-panel]").forEach(function (p) {
      p.classList.toggle("on", p.getAttribute("data-panel") === view);
    });
    var hero = $("hero");
    if (hero) hero.style.display = view === "watchlist" ? "" : "none";
    if (view === "chart") {
      setTimeout(function () {
        ensureChart();
        if (state.lastChart) applyChartData(state.lastChart);
        else if (state.symbol) loadOne(state.symbol);
      }, 40);
    }
    if (view === "signals") {
      renderSignals();
      renderOpenTrades();
    }
    if (view === "markets") {
      renderMarketCats();
      renderMarkets();
    }
    if (view === "desk") {
      renderSessions(window.ApexSessions ? ApexSessions.snapshot(new Date()) : null);
      loadCalendar();
      renderJournal();
    }
    if (view === "news") loadNews();
  }

  function goDesk(name) {
    document.querySelectorAll("[data-desk]").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-desk") === name);
    });
    document.querySelectorAll("[data-desk-pane]").forEach(function (p) {
      p.hidden = p.getAttribute("data-desk-pane") !== name;
    });
    if (name === "calendar") loadCalendar();
    if (name === "news") loadNews();
    if (name === "alerts") renderAlerts();
    if (name === "journal") renderJournal();
    if (name === "brief") loadBriefing();
    if (name === "strength") renderStrength();
    if (name === "reactions") loadReactions();
  }

  function initNav() {
    document.querySelectorAll("[data-nav]").forEach(function (btn) {
      btn.addEventListener("click", function () { goNav(btn.getAttribute("data-nav")); });
    });
    document.querySelectorAll("[data-desk]").forEach(function (btn) {
      btn.addEventListener("click", function () { goDesk(btn.getAttribute("data-desk")); });
    });
  }

  function calcRisk() {
    var note = $("risk-note");
    if (!window.ApexPositionSize) {
      if (note) note.textContent = "Position-size module failed to load.";
      return;
    }
    var result = ApexPositionSize.calculate({
      symbol: ($("risk-symbol") || {}).value,
      balance: ($("risk-bal") || {}).value,
      riskPct: ($("risk-pct") || {}).value,
      entry: ($("risk-entry") || {}).value,
      sl: ($("risk-sl") || {}).value,
      tp: ($("risk-tp") || {}).value,
      fx: state.fx
    });
    if (!result.ok) {
      setText("risk-out-amt", "—");
      setText("risk-out-lots", "—");
      setText("risk-out-rr", "—");
      setText("risk-out-reward", "—");
      setText("risk-out-dist", "—");
      var msg = {
        USDZAR_UNAVAILABLE: "USDZAR is not available yet. Wait for quotes, then calculate again.",
        INVALID_BALANCE: "Enter a balance greater than zero.",
        INVALID_RISK_PCT: "Risk % must be between 0 and 10.",
        INVALID_ENTRY_OR_SL: "Enter both entry and stop loss.",
        INVALID_RISK_DISTANCE: "Entry and stop loss must be different."
      }[result.reason] || result.reason;
      if (note) note.textContent = msg;
      return;
    }
    setText("risk-out-amt", "R " + result.riskZar.toFixed(2));
    setText("risk-out-lots", result.lots + " lots · " + result.units + " units");
    setText("risk-out-rr", result.rr != null ? result.rr.toFixed(2) : "—");
    setText("risk-out-reward", result.rewardZar != null ? "R " + result.rewardZar.toFixed(2) : "—");
    setText("risk-out-dist", result.stopDistance + " · " + result.stopPips + " pips");
    setText("risk-out-fx", state.fx.USDZAR != null ? Number(state.fx.USDZAR).toFixed(4) : "—");
    if (note) note.textContent = result.note;
  }

  function initControls() {
    var search = $("sym-search");
    if (search) search.addEventListener("input", function () { renderSearch(search.value); });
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
        renderMarkets();
      });
    }
    var scanAllBtn = $("btn-scan-all");
    if (scanAllBtn) scanAllBtn.addEventListener("click", scanAll);
    var scanOne = $("btn-scan-one");
    if (scanOne) scanOne.addEventListener("click", function () { loadOne(state.symbol); });
    var sel = $("chart-symbol");
    if (sel) sel.addEventListener("change", function () { state.symbol = sel.value; loadOne(state.symbol); });
    document.querySelectorAll("[data-tf]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.tf = btn.getAttribute("data-tf");
        document.querySelectorAll("[data-tf]").forEach(function (b) { b.classList.toggle("on", b === btn); });
        loadOne(state.symbol);
      });
    });
    document.querySelectorAll("[data-ind]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var k = btn.getAttribute("data-ind");
        if (k === "ema") state.showEma = !state.showEma;
        if (k === "levels") state.showLevels = !state.showLevels;
        btn.classList.toggle("on", k === "ema" ? state.showEma : state.showLevels);
        if (state.lastChart) applyChartData(state.lastChart);
      });
    });
    var risk = $("btn-risk");
    if (risk) risk.addEventListener("click", calcRisk);
    var riskSel = $("risk-symbol");
    if (riskSel) {
      riskSel.addEventListener("change", function () {
        var q = quoteOf(riskSel.value);
        if (q && q.ok && $("risk-entry") && !$("risk-entry").value) $("risk-entry").value = q.price;
      });
    }
    var addAlert = $("btn-alert-add");
    if (addAlert) {
      addAlert.addEventListener("click", function () {
        var symbol = ($("alert-symbol") || {}).value;
        var cond = ($("alert-cond") || {}).value;
        var price = parseFloat(($("alert-price") || {}).value);
        if (!symbol || !isFinite(price) || price <= 0) {
          toast("Enter a valid alert price");
          return;
        }
        state.alerts.unshift({
          id: "a" + Date.now().toString(36),
          symbol: symbol,
          cond: cond === "below" ? "below" : "above",
          price: price,
          triggered: false
        });
        saveAlerts();
        renderAlerts();
        toast("Alert saved");
      });
    }
    var perm = $("btn-alert-perm");
    if (perm) {
      perm.addEventListener("click", async function () {
        if (typeof Notification === "undefined") {
          toast("This browser does not support notifications");
          return;
        }
        var p = await Notification.requestPermission();
        toast(p === "granted" ? "Notifications enabled" : "Notifications not granted — in-page alerts still work");
        banner("info-banner", p === "granted" ? "Browser notifications enabled for price alerts." : "Notifications not granted. In-page alerts still work while this tab is open.", true);
      });
    }
    var calBtn = $("btn-cal-refresh");
    if (calBtn) calBtn.addEventListener("click", loadCalendar);
    var newsBtn = $("btn-news-refresh");
    if (newsBtn) newsBtn.addEventListener("click", loadNews);
    var mediumBox = $("news-medium");
    if (mediumBox) mediumBox.addEventListener("change", function () {
      loadNews();
      loadCalendar();
    });
    var newsAlertBtn = $("btn-news-alerts");
    if (newsAlertBtn) {
      newsAlertBtn.addEventListener("click", async function () {
        var mins = parseInt(($("news-alert-mins") || {}).value, 10);
        state.newsAlertMins = mins > 0 ? mins : 15;
        try { localStorage.setItem("apexedge_news_alert_mins", String(state.newsAlertMins)); } catch (e) {}
        if (typeof Notification !== "undefined") {
          var p = await Notification.requestPermission();
          toast(p === "granted" ? "News alerts enabled" : "News alerts will still show in-page");
        }
      });
    }
    var grokBtn = $("btn-grok-chart");
    if (grokBtn) grokBtn.addEventListener("click", askGrokChart);
    var briefBtn = $("btn-brief");
    if (briefBtn) briefBtn.addEventListener("click", loadBriefing);
    var themeBtn = $("btn-theme");
    if (themeBtn) themeBtn.addEventListener("click", function () {
      document.body.classList.toggle("light");
      try { localStorage.setItem("apexedge_theme", document.body.classList.contains("light") ? "light" : "dark"); } catch (e) {}
    });
    var bigBtn = $("btn-big");
    if (bigBtn) bigBtn.addEventListener("click", function () {
      document.body.classList.toggle("big");
      try { localStorage.setItem("apexedge_big", document.body.classList.contains("big") ? "1" : "0"); } catch (e) {}
    });
    var jClear = $("btn-journal-clear");
    if (jClear) {
      jClear.addEventListener("click", function () {
        state.journal = [];
        saveJournal();
        renderJournal();
      });
    }
  }

  function loadJournal() {
    try { state.journal = JSON.parse(localStorage.getItem("apexedge_journal_v1") || "[]") || []; } catch (e) { state.journal = []; }
    try {
      var m = parseInt(localStorage.getItem("apexedge_news_alert_mins") || "15", 10);
      if (m > 0) state.newsAlertMins = m;
    } catch (e2) {}
  }
  function saveJournal() {
    try { localStorage.setItem("apexedge_journal_v1", JSON.stringify(state.journal.slice(0, 80))); } catch (e) {}
  }
  function addJournal(entry) {
    if (!entry || !entry.id) return;
    if (state.journal.some(function (j) { return j.id === entry.id; })) return;
    state.journal.unshift(Object.assign({ result: "open", ts: Date.now() }, entry));
    saveJournal();
  }
  function renderJournal() {
    var list = $("journal-list");
    var wins = state.journal.filter(function (j) { return j.result === "win"; }).length;
    var losses = state.journal.filter(function (j) { return j.result === "loss"; }).length;
    var open = state.journal.filter(function (j) { return j.result === "open"; }).length;
    setText("j-wins", String(wins));
    setText("j-losses", String(losses));
    setText("j-open", String(open));
    setText("j-rate", wins + losses ? Math.round((wins / (wins + losses)) * 100) + "%" : "—");
    var closed = state.journal.filter(function (j) { return j.pnlZar != null; });
    var pnl = closed.reduce(function (s, j) { return s + Number(j.pnlZar); }, 0);
    setText("j-pnl", closed.length ? "R " + pnl.toFixed(2) : "—");
    var rs = state.journal.filter(function (j) { return j.rMultiple != null; });
    var avgR = rs.length ? rs.reduce(function (s, j) { return s + Number(j.rMultiple); }, 0) / rs.length : null;
    setText("j-r", avgR != null ? avgR.toFixed(2) : "—");
    var byPair = {};
    state.journal.forEach(function (j) {
      if (j.result !== "win" && j.result !== "loss") return;
      var m = String(j.title || "").match(/\b([A-Z]{3,6}(?:USD|JPY|ZAR)?)\b/);
      var pair = j.symbol || (m && m[1]) || null;
      if (!pair) return;
      if (!byPair[pair]) byPair[pair] = { wins: 0, n: 0 };
      byPair[pair].n += 1;
      if (j.result === "win") byPair[pair].wins += 1;
    });
    var best = null;
    Object.keys(byPair).forEach(function (pair) {
      var row = byPair[pair];
      var rate = row.wins / row.n;
      if (!best || rate > best.rate || (rate === best.rate && row.n > best.n)) best = { pair: pair, rate: rate, n: row.n };
    });
    setText("j-best", best ? best.pair + " " + Math.round(best.rate * 100) + "%" : "—");
    if (!list) return;
    if (!state.journal.length) {
      list.innerHTML = '<div class="empty">No journal entries yet. News and AETHER signals are saved here.</div>';
      return;
    }
    list.innerHTML = state.journal.map(function (j) {
      return '<div class="wrow"><div class="main"><div class="sym">' + (j.title || j.kind) +
        '</div><div class="nm">' + (j.detail || "") + " · " + (j.result || "open") +
        '</div></div><div style="display:flex;gap:6px">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-j="' + j.id + '" data-r="win">Win</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-j="' + j.id + '" data-r="loss">Loss</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-j="' + j.id + '" data-r="skip">Skip</button></div></div>';
    }).join("");
    list.querySelectorAll("[data-j]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-j");
        var r = btn.getAttribute("data-r");
        state.journal.forEach(function (j) { if (j.id === id) j.result = r; });
        saveJournal();
        renderJournal();
      });
    });
  }

  function countdown(ts) {
    var ms = ts - Date.now();
    var sign = ms < 0 ? "-" : "";
    ms = Math.abs(ms);
    var h = Math.floor(ms / 3600000);
    var m = Math.floor((ms % 3600000) / 60000);
    var s = Math.floor((ms % 60000) / 1000);
    return sign + String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function loadTimeline() {
    try { state.newsTimeline = JSON.parse(localStorage.getItem("apexedge_news_timeline_v1") || "{}") || {}; } catch (e) { state.newsTimeline = {}; }
  }
  function saveTimeline() {
    try { localStorage.setItem("apexedge_news_timeline_v1", JSON.stringify(state.newsTimeline)); } catch (e) {}
  }
  function timelineOf(id) {
    if (!state.newsTimeline[id]) state.newsTimeline[id] = [];
    return state.newsTimeline[id];
  }
  function lastTimeline(id) {
    var rows = timelineOf(id);
    return rows.length ? rows[rows.length - 1] : null;
  }
  function confirmedDirection(id) {
    var rows = timelineOf(id);
    for (var i = rows.length - 1; i >= 0; i--) {
      if (rows[i].stage === "CONFIRMED") return rows[i].direction;
    }
    return null;
  }
  function notifyNews(msg) {
    toast(msg);
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try { new Notification("ApexEdge news", { body: msg }); } catch (e) {}
    }
  }

  function renderNews() {
    var box = $("news-list");
    if (!box) return;
    if (!state.newsEvents.length) {
      box.innerHTML = '<div class="card"><div class="empty">No high-impact events in the current window.</div></div>';
      return;
    }
    box.innerHTML = state.newsEvents.map(function (e) {
      var sig = state.newsSignals[e.id] || e.ruleSignal || {};
      var stage = sig.stage || "SCHEDULED";
      var hist = timelineOf(e.id).slice().reverse().slice(0, 8).map(function (row) {
        return '<div class="nm">' + sastLabel(Date.parse(row.at)) + " · " + row.stage + " · " + (row.headline || row.direction || "") +
          (row.changeLabel ? " · " + row.changeLabel : "") + "</div>";
      }).join("");
      return '<div class="news-card"><div class="top"><div><div class="sym">' + (e.name || "Event") +
        '</div><div class="nm">' + sastLabel(e.timestamp) + " · " + (e.currency || e.country || "") +
        " · F " + (e.forecast != null ? e.forecast : "—") +
        " · P " + (e.previous != null ? e.previous : "—") +
        " · A " + (e.actual != null ? e.actual : "—") +
        '</div></div><div style="text-align:right"><div class="badge">' + stage.replace(/_/g, " ") +
        '</div><div class="cd" data-cd="' + e.timestamp + '">' + countdown(e.timestamp) +
        '</div></div></div><div class="news-sig"><strong style="color:var(--text)">' +
        (sig.headline || ((sig.source && sig.source !== "rules" ? aiLabel(sig.source) : "Rules") + " · " + (sig.direction || "WAIT"))) +
        " · conf " + (sig.confidence != null ? sig.confidence : "—") +
        (sig.source && sig.source !== "rules" ? '<div class="nm">AI: ' + aiLabel(sig.source) + "</div>" : "") +
        "</strong>" +
        (sig.changeLabel ? '<div style="color:var(--gold);margin-top:6px">' + sig.changeLabel + (sig.explanation ? " — " + sig.explanation : "") + "</div>" : "") +
        "<br/>" + (sig.instruments || []).join(", ") +
        (sig.entry != null ? "<br/>Entry " + sig.entry + " · SL " + sig.sl + " · TP " + sig.tp : "") +
        "<br/>Pre: " + (sig.preReleasePlan || "—") +
        "<br/>Post: " + (sig.postReleasePlan || sig.action || "—") +
        "<br/>" + (sig.riskNotes || "") +
        (hist ? '<div style="margin-top:8px"><strong style="color:var(--text)">Timeline</strong>' + hist + "</div>" : "") +
        newsAffectsHtml(e) +
        '</div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" class="btn btn-gold btn-sm" data-news="' + e.id + '">Re-evaluate now</button>' +
        (sig.entry != null ? '<button type="button" class="btn btn-ghost btn-sm" data-news-copy="' + e.id + '">Copy MT5</button>' : "") +
        "</div></div>";
    }).join("");
    box.querySelectorAll("[data-news]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-news");
        var ev = state.newsEvents.filter(function (x) { return x.id === id; })[0];
        if (ev) requestNewsSignal(ev, true);
      });
    });
    box.querySelectorAll("[data-news-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-news-copy");
        var ev = state.newsEvents.filter(function (x) { return x.id === id; })[0];
        var sig = (ev && (state.newsSignals[id] || ev.ruleSignal)) || {};
        var inst = (sig.instruments && sig.instruments[0]) || "";
        var text = [inst, sig.direction || "", "entry " + (sig.entry != null ? sig.entry : ""), "SL " + (sig.sl != null ? sig.sl : ""), "TP " + (sig.tp != null ? sig.tp : "")].join(" ");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { toast("Copied for MT5"); }).catch(function () { toast(text); });
        } else toast(text);
      });
    });
  }

  function tickNewsCountdowns() {
    document.querySelectorAll("[data-cd]").forEach(function (el) {
      el.textContent = countdown(Number(el.getAttribute("data-cd")));
    });
    checkNewsAlerts();
  }

  function checkNewsAlerts() {
    var mins = state.newsAlertMins || 15;
    state.newsEvents.forEach(function (e) {
      var left = (e.timestamp - Date.now()) / 60000;
      var key = e.id + ":pre";
      if (left <= mins && left > 0 && !state.newsNotified[key]) {
        state.newsNotified[key] = true;
        var msg = (e.name || "Event") + " in " + Math.round(left) + " min · " + sastLabel(e.timestamp);
        toast(msg);
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try { new Notification("ApexEdge news", { body: msg }); } catch (err) {}
        }
      }
      runNewsCycle();
    });
  }

  function clientDue(event) {
    var last = lastTimeline(event.id);
    var lastAt = last ? Date.parse(last.at) : 0;
    var now = Date.now();
    var mins = (event.timestamp - now) / 60000;
    var released = event.actual != null && event.actual !== "";
    if (!released && mins > 24 * 60) return false;
    if (!lastAt) return true;
    if (released && (!last || last.actual !== event.actual)) return true;
    if (!released && mins <= 5 && mins >= -1 && (!last || last.stage !== "CONFIRMED")) return true;
    var wait = 60 * 60 * 1000;
    if (released) wait = 5 * 60 * 1000;
    else if (mins <= 5) wait = 60 * 1000;
    else if (mins <= 4 * 60) wait = 15 * 60 * 1000;
    return now - lastAt >= wait;
  }

  function aiLabel(source) {
    if (source === "gemini") return "Gemini";
    if (source === "grok") return "Grok";
    if (source === "groq") return "Groq";
    return "Rules";
  }
  function applyNewsPayload(event, data) {
    var sig = (data && data.signal) || event.ruleSignal;
    if (!sig) return;
    sig._actual = event.actual;
    state.newsSignals[event.id] = sig;
    var prev = lastTimeline(event.id);
    var row = {
      at: sig.generatedAt || new Date().toISOString(),
      stage: sig.stage || "UPDATED",
      direction: sig.direction,
      headline: sig.headline,
      changeLabel: sig.changeLabel,
      action: sig.action,
      actual: event.actual,
      entry: sig.entry,
      sl: sig.sl,
      tp: sig.tp
    };
    timelineOf(event.id).push(row);
    if (timelineOf(event.id).length > 40) state.newsTimeline[event.id] = timelineOf(event.id).slice(-40);
    saveTimeline();
    addJournal({
      id: "news:" + event.id + ":" + row.stage + ":" + row.at,
      kind: "NEWS",
      title: (event.name || "Event") + " · " + (sig.headline || sig.direction || "WAIT"),
      detail: (sig.source || "rules") + " · " + (sig.stage || "") + (sig.action ? " · " + sig.action : "")
    });
    if (sig.directionChanged) notifyNews((event.name || "Event") + " · " + sig.changeLabel);
    if (sig.stage === "CONFIRMED" && (!prev || prev.stage !== "CONFIRMED")) notifyNews((event.name || "Event") + " · " + sig.headline);
    if ((sig.stage === "LIVE" || sig.stage === "CLOSED") && sig.action && (!prev || prev.action !== sig.action)) {
      notifyNews((event.name || "Event") + " · " + sig.action);
    }
  }
  function runNewsCycle() {
    var due = state.newsEvents.filter(function (e) { return clientDue(e) && !state.newsBusy[e.id]; });
    if (!due.length) return;
    var quotes = {};
    Object.keys(state.allQuotes || {}).forEach(function (sym) {
      if (state.allQuotes[sym] && state.allQuotes[sym].ok) quotes[sym] = state.allQuotes[sym].price;
    });
    due.forEach(function (e) { state.newsBusy[e.id] = true; });
    fetch("/api/news", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "batch",
        includeMedium: !!($("news-medium") && $("news-medium").checked),
        quotes: quotes,
        events: due.map(function (event) {
          var prev = lastTimeline(event.id);
          var primary = (event.ruleSignal && event.ruleSignal.primary) || "XAUUSD";
          return {
            event: event,
            hasHistory: !!prev,
            previousDirection: prev ? prev.direction : null,
            confirmedDirection: confirmedDirection(event.id),
            price: quotes[primary] || null
          };
        })
      })
    }).then(function (r) { return r.json(); }).then(function (data) {
      (data.results || []).forEach(function (row) {
        var event = due.filter(function (e) { return e.id === row.eventId; })[0];
        if (event) applyNewsPayload(event, row);
      });
      renderNews();
      if (data.retry && !state.newsAiRetry) {
        state.newsAiRetry = true;
        setTimeout(function () {
          state.newsAiRetry = false;
          due.forEach(function (e) { requestNewsSignal(e, true); });
        }, 6000);
      }
    }).catch(function () {}).then(function () {
      due.forEach(function (e) { state.newsBusy[e.id] = false; });
    });
  }

  async function requestNewsSignal(event, force) {
    if (!event || state.newsBusy[event.id]) return;
    if (!force && !clientDue(event) && state.newsSignals[event.id]) return;
    state.newsBusy[event.id] = true;
    var prev = lastTimeline(event.id);
    var quotes = {};
    Object.keys(state.allQuotes || {}).forEach(function (sym) {
      if (state.allQuotes[sym] && state.allQuotes[sym].ok) quotes[sym] = state.allQuotes[sym].price;
    });
    var primary = (event.ruleSignal && event.ruleSignal.primary) || "XAUUSD";
    try {
      var r = await fetch("/api/news", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: event,
          includeMedium: !!($("news-medium") && $("news-medium").checked),
          force: !!force,
          hasHistory: !!prev,
          previousDirection: prev ? prev.direction : null,
          confirmedDirection: confirmedDirection(event.id),
          quotes: quotes,
          price: quotes[primary] || null
        })
      });
      var data = await r.json();
      var sig = (data && data.signal) || event.ruleSignal;
      if (sig) {
        sig._actual = event.actual;
        state.newsSignals[event.id] = sig;
        var row = {
          at: sig.generatedAt || new Date().toISOString(),
          stage: sig.stage || "UPDATED",
          direction: sig.direction,
          headline: sig.headline,
          changeLabel: sig.changeLabel,
          action: sig.action,
          actual: event.actual,
          entry: sig.entry,
          sl: sig.sl,
          tp: sig.tp
        };
        timelineOf(event.id).push(row);
        if (timelineOf(event.id).length > 40) state.newsTimeline[event.id] = timelineOf(event.id).slice(-40);
        saveTimeline();
        addJournal({
          id: "news:" + event.id + ":" + row.stage + ":" + row.at,
          kind: "NEWS",
          title: (event.name || "Event") + " · " + (sig.headline || sig.direction || "WAIT"),
          detail: (sig.source || "rules") + " · " + (sig.stage || "") + (sig.action ? " · " + sig.action : "")
        });
        if (sig.directionChanged) notifyNews((event.name || "Event") + " · " + sig.changeLabel);
        if (sig.stage === "CONFIRMED" && (!prev || prev.stage !== "CONFIRMED")) notifyNews((event.name || "Event") + " · " + sig.headline);
        if ((sig.stage === "LIVE" || sig.stage === "CLOSED") && sig.action && (!prev || prev.action !== sig.action)) {
          notifyNews((event.name || "Event") + " · " + sig.action);
        }
      }
      renderNews();
      if (data && data.retry && !force) {
        setTimeout(function () { requestNewsSignal(event, true); }, 6000);
      }
    } catch (e) {}
    state.newsBusy[event.id] = false;
  }

  async function loadNews() {
    var meta = $("news-meta");
    try {
      var medium = $("news-medium") && $("news-medium").checked ? "&medium=1" : "";
      var r = await fetch("/api/news?_=" + Date.now() + medium, { cache: "no-store" });
      var data = await r.json();
      state.newsEvents = (data && data.events) || [];
      banner("news-grok-banner", data.grokMessage || "", true);
      if (meta) {
        meta.textContent = (data.degraded ? "Curated fallback · " : "") +
          state.newsEvents.length + " event(s) · " + ((data.sources || []).join(", ") || "calendar");
      }
      state.newsEvents.forEach(function (e) {
        if (!state.newsSignals[e.id] && e.ruleSignal) state.newsSignals[e.id] = e.ruleSignal;
      });
      renderNews();
      updateVolBanner();
      runNewsCycle();
      runTradeManageCycle();
    } catch (e) {
      if (meta) meta.textContent = "News calendar could not be loaded.";
    }
  }

  async function askGrokChart(background) {
    var out = $("grok-chart-out");
    if (out && !background) out.textContent = "Asking AI…";
    try {
      var r = await fetch("/api/grok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: state.symbol,
          tf: state.tf,
          question: ($("grok-question") || {}).value || "",
          analysis: state.lastChart ? {
            signal: state.lastChart.signal,
            indicators: state.lastChart.indicators,
            crt: state.lastChart.crt,
            structure: state.lastChart.structure,
            mtf: state.lastChart.mtf
          } : null
        })
      });
      var data = await r.json();
      if (data && data.ok && data.text) {
        if (out) out.textContent = (data.source ? "AI: " + aiLabel(data.source) + "\n" : "") + data.text;
        state.chartAiRetry = false;
        return;
      }
      if (out && !background) out.textContent = (data && (data.message || data.error)) || "No AI response";
      if (data && data.retry && !state.chartAiRetry) {
        state.chartAiRetry = true;
        setTimeout(function () { askGrokChart(true); }, 6000);
      }
    } catch (e) {
      if (out && !background) out.textContent = "AI request failed. AETHER chart read is still available.";
    }
  }

  function loadOpenTrades() {
    try { state.openTrades = JSON.parse(localStorage.getItem("apexedge_open_trades_v1") || "[]") || []; } catch (e) { state.openTrades = []; }
  }
  function saveOpenTrades() {
    try { localStorage.setItem("apexedge_open_trades_v1", JSON.stringify(state.openTrades)); } catch (e) {}
  }
  function takeSignal(sym) {
    var sig = state.signalCache[sym];
    if (!sig || (sig.decision !== "BUY" && sig.decision !== "SELL")) {
      toast("Only a BUY or SELL signal can be marked taken");
      return;
    }
    var q = quoteOf(sym);
    var entry = sig.entry != null ? sig.entry : q && q.ok ? q.price : null;
    var typed = prompt("Entry price for " + sig.decision + " " + sym, entry != null ? String(entry) : "");
    if (typed == null) return;
    entry = parseFloat(typed);
    if (!isFinite(entry) || entry <= 0) {
      toast("Enter a valid entry price");
      return;
    }
    var lotsRaw = prompt("Lot size (optional)", "0.01");
    var lots = lotsRaw == null || lotsRaw === "" ? 0.01 : parseFloat(lotsRaw);
    if (!isFinite(lots) || lots <= 0) lots = 0.01;
    var trade = {
      id: "t" + Date.now().toString(36),
      symbol: sym,
      direction: sig.decision,
      entry: entry,
      lots: lots,
      sl: sig.sl || null,
      tp: sig.tp1 || null,
      openedAt: Date.now(),
      status: "open"
    };
    state.openTrades.unshift(trade);
    saveOpenTrades();
    addJournal({
      id: "trade:" + trade.id,
      kind: "TRADE",
      symbol: trade.symbol,
      title: "Taken " + trade.direction + " " + trade.symbol,
      detail: "Entry " + trade.entry + " · lots " + trade.lots
    });
    renderSignals();
    runTradeManageCycle();
    toast("Open trade saved");
  }
  function closeTrade(id, result) {
    state.openTrades = state.openTrades.filter(function (t) {
      if (t.id !== id) return true;
      var pnl = tradePnl(t);
      var rMult = null;
      if (t.sl && pnl) {
        var risk = Math.abs(t.entry - t.sl);
        var moved = t.direction === "SELL" ? t.entry - pnl.price : pnl.price - t.entry;
        if (risk > 0) rMult = moved / risk;
      }
      addJournal({
        id: "trade-close:" + id,
        kind: "TRADE",
        symbol: t.symbol,
        title: "Closed " + t.direction + " " + t.symbol,
        detail: (result || "closed") + (pnl && pnl.zar != null ? " · R " + pnl.zar.toFixed(2) : ""),
        pnlZar: pnl && pnl.zar != null ? pnl.zar : null,
        rMultiple: rMult,
        result: rMult != null ? (rMult >= 0 ? "win" : "loss") : "open"
      });
      return false;
    });
    saveOpenTrades();
    renderOpenTrades();
    renderSignals();
  }
  function tradePnl(trade) {
    var q = quoteOf(trade.symbol);
    if (!q || !q.ok || !window.ApexPositionSize) return null;
    var spec = ApexPositionSize.specFor(trade.symbol);
    var lots = trade.lots > 0 ? trade.lots : 0.01;
    var move = trade.direction === "SELL" ? trade.entry - q.price : q.price - trade.entry;
    var quotePnl = move * lots * spec.contract;
    var conv = ApexPositionSize.zarPerQuoteUnit(spec.quote, state.fx || {});
    return { price: q.price, zar: conv.ok ? quotePnl * conv.rate : null, quotePnl: quotePnl };
  }
  function tradeAdviceFor(sym) {
    var trade = state.openTrades.filter(function (t) { return t.symbol === sym && t.status === "open"; })[0];
    if (!trade) return "";
    var rows = state.newsEvents.map(function (e) {
      return state.tradeAdvice[trade.id + ":" + e.id];
    }).filter(function (a) { return a && a.affects; });
    if (!rows.length) return "";
    return rows.slice(0, 2).map(function (a) { return a.headline; }).join("<br/>");
  }
  function newsAffectsHtml(event) {
    var bits = state.openTrades.filter(function (t) { return t.status === "open"; }).map(function (t) {
      var a = state.tradeAdvice[t.id + ":" + event.id];
      if (!a || !a.affects) return "";
      return "Affects your open " + t.direction + " " + t.symbol + ": " + a.recommendation;
    }).filter(Boolean);
    return bits.length ? '<div style="margin-top:8px;color:var(--gold)">' + bits.join("<br/>") + "</div>" : "";
  }
  function renderOpenTrades() {
    var box = $("open-trades");
    if (!box) return;
    var open = state.openTrades.filter(function (t) { return t.status === "open"; });
    if (!open.length) {
      box.innerHTML = '<div class="empty">No open trades. Mark a BUY or SELL signal as taken.</div>';
      return;
    }
    box.innerHTML = open.map(function (t) {
      var pnl = tradePnl(t);
      var pnlStr = !pnl ? "—" : pnl.zar != null ? "R " + pnl.zar.toFixed(2) : pnl.quotePnl.toFixed(2);
      var cls = pnl && ((pnl.zar != null ? pnl.zar : pnl.quotePnl) < 0) ? "dn" : "up";
      return '<div class="wrow"><div class="main"><div class="sym">' + t.direction + " " + t.symbol +
        '</div><div class="nm">Entry ' + fmt(t.symbol, t.entry) + " · lots " + t.lots +
        (pnl ? " · last " + fmt(t.symbol, pnl.price) : "") +
        '</div><div class="nm">' + (tradeAdviceFor(t.symbol) || "News check pending") +
        '</div></div><div class="px"><div class="p ' + cls + '">' + pnlStr +
        '</div></div><button type="button" class="btn btn-ghost btn-sm" data-close="' + t.id + '">Close</button></div>';
    }).join("");
    box.querySelectorAll("[data-close]").forEach(function (btn) {
      btn.addEventListener("click", function () { closeTrade(btn.getAttribute("data-close"), "manual close"); });
    });
  }
  function manageDue(trade, event) {
    var key = trade.id + ":" + event.id;
    var prev = state.tradeAdvice[key];
    var fakeEvent = event;
    if (!prev) return event.timestamp > Date.now() - 2 * 3600000;
    var mins = (event.timestamp - Date.now()) / 60000;
    if (mins > 24 * 60) return Date.now() - (prev.at || 0) >= 6 * 3600000;
    return clientDue(fakeEvent);
  }
  async function runTradeManageCycle() {
    if (!state.openTrades.length || !state.newsEvents.length) return;
    for (var i = 0; i < state.openTrades.length; i++) {
      var trade = state.openTrades[i];
      if (trade.status !== "open") continue;
      for (var j = 0; j < state.newsEvents.length; j++) {
        var event = state.newsEvents[j];
        var key = trade.id + ":" + event.id;
        if (!manageDue(trade, event) && state.tradeAdvice[key]) continue;
        try {
          var r = await fetch("/api/news", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "manage", trade: trade, event: event, includeMedium: !!($("news-medium") && $("news-medium").checked), hasHistory: !!state.tradeAdvice[key] })
          });
          var data = await r.json();
          var rec = data && data.management;
          if (!rec) continue;
          var prev = state.tradeAdvice[key];
          rec.tradeId = trade.id;
          rec.eventId = event.id;
          rec.at = Date.now();
          state.tradeAdvice[key] = rec;
          if (rec.affects && prev && prev.recommendation !== rec.recommendation) {
            notifyNews(rec.headline);
          } else if (rec.affects && rec.stage === "CONFIRMED" && (!prev || prev.stage !== "CONFIRMED")) {
            notifyNews(rec.headline);
          }
          if (rec.affects) {
            addJournal({
              id: "manage:" + key + ":" + rec.recommendation + ":" + (rec.stage || ""),
              kind: "MANAGE",
              title: rec.headline,
              detail: rec.reason || ""
            });
          }
        } catch (e) {}
      }
    }
    renderOpenTrades();
    renderSignals();
    renderNews();
  }

  function applyDisplayPrefs() {
    try {
      if (localStorage.getItem("apexedge_theme") === "light") document.body.classList.add("light");
      if (localStorage.getItem("apexedge_big") === "1") document.body.classList.add("big");
    } catch (e) {}
  }
  function copyMt5(sym) {
    var sig = state.signalCache[sym] || {};
    var text = [sym, sig.decision || "", "entry " + (sig.entry != null ? sig.entry : ""), "SL " + (sig.sl != null ? sig.sl : ""), "TP " + (sig.tp1 != null ? sig.tp1 : "")].join(" ");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast("Copied for MT5"); }).catch(function () { toast(text); });
    } else toast(text);
  }
  function shareCard(sym) {
    var sig = state.signalCache[sym] || {};
    var c = document.createElement("canvas");
    c.width = 1080; c.height = 1080;
    var g = c.getContext("2d");
    g.fillStyle = "#07070a"; g.fillRect(0, 0, 1080, 1080);
    g.fillStyle = "#e8b84a"; g.font = "bold 54px sans-serif"; g.fillText("ApexEdge", 80, 140);
    g.fillStyle = "#f2f2f7"; g.font = "bold 72px sans-serif"; g.fillText(sym + "  " + (sig.decision || ""), 80, 280);
    g.font = "40px sans-serif"; g.fillStyle = "#8b8b9e";
    g.fillText("Entry  " + (sig.entry != null ? sig.entry : "—"), 80, 400);
    g.fillText("SL     " + (sig.sl != null ? sig.sl : "—"), 80, 470);
    g.fillText("TP     " + (sig.tp1 != null ? sig.tp1 : "—"), 80, 540);
    g.fillText("Conf   " + (sig.confidence != null ? sig.confidence : "—"), 80, 610);
    g.fillStyle = "#5c5c70"; g.font = "28px sans-serif";
    g.fillText("Not financial advice. Signal only.", 80, 980);
    c.toBlob(function (blob) {
      if (!blob) return;
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "apexedge-" + sym + ".png";
      a.click();
      toast("Signal card saved");
    });
  }
  function renderStrength() {
    var box = $("strength-list");
    if (!box) return;
    fetch("/api/strength", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quotes: state.allQuotes })
    }).then(function (r) { return r.json(); }).then(function (data) {
      box.innerHTML = (data.rows || []).map(function (row) {
        var cls = row.score > 0 ? "up" : row.score < 0 ? "dn" : "";
        return '<div class="wrow"><div class="sym">' + row.code + '</div><div class="mono ' + cls + '">' + (row.score != null ? row.score.toFixed(2) + "%" : "—") + "</div></div>";
      }).join("");
    }).catch(function () {
      box.innerHTML = '<div class="empty">Strength meter unavailable.</div>';
    });
  }
  async function loadBriefing(background) {
    var out = $("brief-out");
    if (out && !background) out.textContent = "Loading briefing…";
    try {
      if (!state.allQuotes || !state.allQuotes.XAUUSD) await loadQuotes();
      var r = await fetch("/api/briefing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotes: state.allQuotes })
      });
      var data = await r.json();
      var b = data.briefing || {};
      if (b.source && b.source !== "rules") {
        if (out) out.textContent = "AI: " + aiLabel(b.source) + "\n\n" + (b.text || "No briefing");
        state.briefRetryCount = 0;
        return;
      }
      if (out && (!background || !out.textContent || out.textContent === "Loading briefing…")) {
        out.textContent = (b.grokMessage ? b.grokMessage + "\n\n" : "") + (b.text || "No briefing");
      }
      if (b.retry && (state.briefRetryCount || 0) < 2) {
        state.briefRetryCount = (state.briefRetryCount || 0) + 1;
        setTimeout(function () { loadBriefing(true); }, 6000);
      }
    } catch (e) {
      if (out && !background) out.textContent = "Briefing could not be loaded.";
    }
  }
  async function loadReactions() {
    var box = $("reaction-list");
    if (box) box.innerHTML = '<div class="empty">Loading reactions…</div>';
    try {
      var r = await fetch("/api/reactions", { cache: "no-store" });
      var data = await r.json();
      var meta = $("reaction-meta");
      if (meta && data.summary) {
        meta.textContent = Object.keys(data.summary).map(function (sym) {
          var s = data.summary[sym];
          return sym + " avg " + (s.avgAbsPips1h != null ? s.avgAbsPips1h + " pips" : "n/a") + " (" + s.samples + ")";
        }).join(" · ");
      }
      if (!box) return;
      if (!data.events || !data.events.length) {
        box.innerHTML = '<div class="empty">No recent reaction samples in the available H1 history.</div>';
        return;
      }
      box.innerHTML = data.events.map(function (ev) {
        return '<div class="cal-row"><div class="nm">' + sastLabel(Date.parse(ev.timeUtc)) + '</div><div><div style="font-weight:600">' + ev.name +
          '</div><div class="nm">' + ev.reactions.map(function (x) {
            return x.symbol + " " + x.direction1h + " " + (x.pips1h != null ? x.pips1h.toFixed(1) : "—") + (x.basis === "D1" ? " pips/day" : " pips/1h");
          }).join(" · ") + "</div></div></div>";
      }).join("");
    } catch (e) {
      if (box) box.innerHTML = '<div class="empty">Reaction stats could not be loaded.</div>';
    }
  }
  function updateVolBanner() {
    var soon = (state.newsEvents || []).filter(function (e) {
      var m = (e.timestamp - Date.now()) / 60000;
      return m <= 30 && m >= -15;
    })[0];
    banner("vol-banner", soon ? "Volatility window: " + soon.name + " is inside 30 minutes. Spreads and slippage can jump. XM/MT5 fills may differ from this reference price." : "", !!soon);
  }

  function boot() {
    loadWatch();
    loadAlerts();
    loadJournal();
    loadTimeline();
    loadOpenTrades();
    applyDisplayPrefs();
    clock();
    setInterval(clock, 1000);
    setInterval(tickNewsCountdowns, 1000);
    loadNews();
    setInterval(loadNews, 60000);
    setInterval(runNewsCycle, 30000);
    setInterval(runTradeManageCycle, 30000);
    initNav();
    initControls();
    renderWatch();
    renderChartSelect();
    renderRiskSelect();
    renderAlertSelect();
    renderSignals();
    renderMarketCats();
    renderMarkets();
    renderAlerts();
    loadQuotes();
    setInterval(loadQuotes, 20000);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {});
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
