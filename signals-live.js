/**
 * ApexEdge Signal Intelligence
 * Continuously collects market, momentum, liquidity, structure, and news
 * to determine trading environment and surface potential setups.
 * XAUUSD + BTCUSD only. Reuses entry-engine + momentum-scalper + calendar.
 */
(function () {
  var POLL_MS = 40000;
  var timer = null;
  var lastEnv = null;
  var lastNotifyKey = {};

  function $(id) { return document.getElementById(id); }

  async function fetchJson(url) {
    var r = await fetch(url);
    var d = await r.json();
    return d;
  }

  async function fetchOhlc(symbol, tf) {
    var d = await fetchJson(
      "/api/ohlc?symbol=" + encodeURIComponent(symbol) +
      "&tf=" + encodeURIComponent(tf) + "&_=" + Date.now()
    );
    if (!d.ok || !d.candles) throw new Error(d.error || "ohlc " + tf);
    return d;
  }

  async function fetchPriceMap() {
    try {
      var d = await fetchJson("/api/price?_=" + Date.now());
      return (d && d.quotes) || {};
    } catch (e) {
      return {};
    }
  }

  async function fetchNewsRisk() {
    try {
      var d = await fetchJson("/api/calendar?_=" + Date.now());
      var events = (d && (d.events || d.items)) || [];
      var now = Date.now();
      var nearest = null;
      var highSoon = false;
      events.forEach(function (ev) {
        var t = new Date(ev.time || ev.date || ev.datetime || 0).getTime();
        if (!t || isNaN(t)) return;
        var mins = (t - now) / 60000;
        if (mins < -30) return;
        if (!nearest || Math.abs(mins) < Math.abs((new Date(nearest.time).getTime() - now) / 60000)) {
          nearest = { event: ev.title || ev.event || ev.name || "Event", time: t, impact: (ev.impact || ev.importance || "").toString().toUpperCase() };
        }
        if (mins >= -15 && mins <= 90 && /HIGH|3|RED/.test(String(ev.impact || ev.importance || ""))) {
          highSoon = true;
        }
      });
      if (typeof window.getNextEvent === "function") {
        try {
          var n = window.getNextEvent();
          if (n) nearest = { event: n.event || n.title, time: new Date(n.time).getTime(), impact: n.impact || "HIGH" };
        } catch (e2) {}
      }
      var phase = "NORMAL";
      if (nearest) {
        var m = (nearest.time - now) / 60000;
        if (m <= 15 && m >= -10) phase = "EVENT_WINDOW";
        else if (m <= 45 && m >= -20) phase = "PRE_EVENT";
        else if (m > -30 && m < 0) phase = "POST_EVENT";
      }
      if (highSoon && phase === "NORMAL") phase = "PRE_EVENT";
      return { phase: phase, nearest: nearest, highSoon: highSoon };
    } catch (e) {
      return { phase: "NORMAL", nearest: null, highSoon: false };
    }
  }

  function sessionLabel() {
    var h = new Date().getUTCHours();
    if (h >= 0 && h < 7) return "ASIA";
    if (h >= 7 && h < 12) return "LONDON";
    if (h >= 12 && h < 17) return "LONDON/NY";
    if (h >= 17 && h < 21) return "NEW YORK";
    return "OFF HOURS";
  }

  async function collectSymbol(symbol, news) {
    var bags = {};
    var sources = [];
    var tfs = ["M5", "M15", "H1"];
    for (var i = 0; i < tfs.length; i++) {
      try {
        var d = await fetchOhlc(symbol, tfs[i]);
        bags[tfs[i]] = d.candles;
        if (d.source) sources.push(d.source);
      } catch (e) {}
    }

    var entry = null;
    var scalper = null;

    if (window.ApexEntryEngine && typeof window.ApexEntryEngine.analyze === "function" && bags.H1) {
      entry = window.ApexEntryEngine.analyze({
        symbol: symbol,
        entryCandles: bags.M15 || bags.M5 || bags.H1,
        htfCandles: bags.H1,
        quote: null,
        newsPhase: news.phase || "NORMAL"
      });
      if (entry) entry.symbol = symbol;
    }

    if (window.ApexMomentumScalper && typeof window.ApexMomentumScalper.analyze === "function" && (bags.M5 || bags.M15)) {
      try {
        scalper = window.ApexMomentumScalper.analyze({
          symbol: symbol,
          bags: {
            M1: bags.M5 || bags.M15,
            M5: bags.M5 || bags.M15,
            M15: bags.M15 || bags.M5,
            H1: bags.H1 || bags.M15
          }
        });
        if (scalper) scalper.symbol = symbol;
      } catch (e2) {}
    }

    return {
      symbol: symbol,
      bags: bags,
      sources: sources,
      entry: entry,
      scalper: scalper,
      collectedAt: Date.now()
    };
  }

  function fuseEnvironment(packs, news, prices) {
    var session = sessionLabel();
    var dims = {
      market: "UNKNOWN",
      momentum: "UNKNOWN",
      liquidity: "UNKNOWN",
      structure: "UNKNOWN",
      news: news.phase || "NORMAL",
      session: session
    };

    var setups = [];
    var envNotes = [];

    packs.forEach(function (p) {
      var e = p.entry || {};
      var s = p.scalper || {};
      var q = prices[p.symbol] || {};

      var bias = e.bias || s.direction || "NEUTRAL";
      var score = Math.max(Number(e.score) || 0, Number(s.score) || 0);
      var status = e.status || s.status || "—";
      var regime = e.regime || "—";
      var structure = e.structure || (e.htfStruct && e.htfStruct.pattern) || "—";
      var liquidity = e.liquidity || "—";
      var momentum = e.momentum || s.momentum || "—";

      if (String(regime).indexOf("TREND") >= 0) dims.market = "TRENDING";
      else if (String(regime).indexOf("RANGE") >= 0 || String(regime).indexOf("LOW VOL") >= 0) dims.market = dims.market === "TRENDING" ? "MIXED" : "RANGING";
      else if (String(regime).indexOf("BREAKOUT") >= 0) dims.market = "BREAKOUT";
      else if (String(regime).indexOf("HIGH VOL") >= 0) dims.market = "VOLATILE";

      if (String(momentum).indexOf("STRONG") >= 0) dims.momentum = "STRONG";
      else if (String(momentum).indexOf("WEAK") >= 0 || String(momentum).indexOf("LATE") >= 0) dims.momentum = dims.momentum === "STRONG" ? "MIXED" : "WEAK";
      else if (momentum && momentum !== "—") dims.momentum = dims.momentum === "UNKNOWN" ? "MODERATE" : dims.momentum;

      if (String(liquidity).indexOf("SWEPT") >= 0) dims.liquidity = "SWEPT";
      else if (String(liquidity).indexOf("BUILD") >= 0) dims.liquidity = dims.liquidity === "SWEPT" ? "SWEPT" : "BUILDING";
      else if (liquidity && liquidity !== "—") dims.liquidity = dims.liquidity === "UNKNOWN" ? "QUIET" : dims.liquidity;

      if (String(structure).indexOf("HH") >= 0 || String(structure).indexOf("BOS") >= 0 || bias === "BUY" || bias === "SELL") {
        dims.structure = bias === "BUY" ? "BULLISH" : bias === "SELL" ? "BEARISH" : dims.structure;
      }

      var actionable =
        status.indexOf("SIGNAL") >= 0 ||
        status.indexOf("HIGH-CONFLUENCE") >= 0 ||
        status.indexOf("ENTRY CONFIRMED") >= 0 ||
        (score >= 62 && (bias === "BUY" || bias === "SELL") && status.indexOf("NO TRADE") < 0);

      var watch = score >= 52 && (bias === "BUY" || bias === "SELL");

      if (news.phase === "EVENT_WINDOW") {
        actionable = false;
        envNotes.push(p.symbol + ": event window — no new entries");
      }

      setups.push({
        symbol: p.symbol,
        bias: bias,
        score: score,
        status: status,
        regime: regime,
        structure: structure,
        liquidity: liquidity,
        momentum: momentum,
        model: e.model || s.model || "—",
        strategy: e.strategy || "—",
        entry: e.entry != null ? e.entry : s.entry,
        sl: e.sl != null ? e.sl : s.sl,
        tp1: e.tp1 != null ? e.tp1 : s.tp1,
        tp2: e.tp2 != null ? e.tp2 : s.tp2,
        rr: e.rr != null ? e.rr : s.rr,
        price: q.price != null ? q.price : (e.entry != null ? e.entry : null),
        pct: q.pct,
        source: (p.sources && p.sources[0]) || "",
        confirms: (e.confirms || e.why || s.confirms || []).slice(0, 6),
        blockers: (e.blockers || []).slice(0, 4),
        actionable: actionable,
        watch: watch && !actionable,
        newsPhase: news.phase,
        session: session,
        entryTrigger: !!e.entryTrigger || actionable
      });
    });

    var envLabel = dims.market;
    if (news.phase === "EVENT_WINDOW") envLabel = "NEWS RISK — STANDBY";
    else if (dims.market === "TRENDING" && dims.momentum === "STRONG") envLabel = "TREND + MOMENTUM";
    else if (dims.market === "BREAKOUT") envLabel = "BREAKOUT CONDITIONS";
    else if (dims.market === "RANGING") envLabel = "RANGE / MEAN REVERT";
    else if (dims.market === "VOLATILE") envLabel = "HIGH VOLATILITY";

    return {
      at: new Date().toISOString(),
      session: session,
      news: news,
      dimensions: dims,
      environment: envLabel,
      notes: envNotes,
      setups: setups
    };
  }

  function dimPill(label, value) {
    var v = value || "—";
    var cls = "text-muted";
    if (/BULL|STRONG|TREND|SWEPT|BREAKOUT/.test(v)) cls = "text-accent";
    if (/BEAR|WEAK|EVENT|VOLATILE|STANDBY/.test(v)) cls = "text-red-400";
    if (/RANGE|MODERATE|BUILD|PRE_/.test(v)) cls = "text-yellow-400";
    return (
      '<div class="rounded border border-border px-2 py-1.5">' +
      '<div class="text-[9px] text-muted uppercase">' + label + '</div>' +
      '<div class="text-xs font-semibold ' + cls + '">' + v + '</div></div>'
    );
  }

  function setupCard(a) {
    var color = a.bias === "BUY" ? "text-accent" : a.bias === "SELL" ? "text-red-400" : "text-muted";
    var badge = a.actionable ? "ENTER" : a.watch ? "WATCH" : "NO TRADE";
    var badgeCls = a.actionable
      ? "bg-accent text-black"
      : a.watch
        ? "bg-yellow-500/20 text-yellow-400"
        : "bg-white/5 text-muted";

    function row(k, v) {
      return '<div><div class="text-[9px] text-muted">' + k + '</div><div class="text-xs">' + (v || "—") + '</div></div>';
    }

    return (
      '<div class="panel rounded-lg p-3 border border-border space-y-2">' +
      '<div class="flex items-center justify-between">' +
      '<span class="font-bold">' + a.symbol + '</span>' +
      '<span class="text-[10px] px-2 py-0.5 rounded ' + badgeCls + '">' + badge + '</span>' +
      '</div>' +
      '<div class="text-2xl font-bold ' + color + '">' + a.bias + '</div>' +
      '<div class="text-xs text-muted">Score <span class="text-white mono">' + a.score + '/100</span> · ' + a.status + '</div>' +
      '<div class="grid grid-cols-2 gap-2">' +
      row("Regime", a.regime) +
      row("Momentum", a.momentum) +
      row("Structure", a.structure) +
      row("Liquidity", a.liquidity) +
      '</div>' +
      '<div class="grid grid-cols-4 gap-2 text-xs mono border-t border-border pt-2">' +
      '<div>Entry<br><span class="text-white">' + (a.entry != null ? Number(a.entry).toFixed(2) : "—") + '</span></div>' +
      '<div>SL<br><span class="text-white">' + (a.sl != null ? Number(a.sl).toFixed(2) : "—") + '</span></div>' +
      '<div>TP1<br><span class="text-white">' + (a.tp1 != null ? Number(a.tp1).toFixed(2) : "—") + '</span></div>' +
      '<div>RR<br><span class="text-white">' + (a.rr != null ? a.rr : "—") + '</span></div>' +
      '</div>' +
      '<div class="text-[10px] text-muted">' + (a.model || "") + (a.source ? " · " + a.source : "") + " · " + a.session + '</div>' +
      (a.confirms.length
        ? '<ul class="text-[10px] text-muted">' + a.confirms.map(function (c) { return "<li>• " + c + "</li>"; }).join("") + "</ul>"
        : "") +
      (a.blockers.length
        ? '<ul class="text-[10px] text-yellow-500/90">' + a.blockers.map(function (c) { return "<li>✕ " + c + "</li>"; }).join("") + "</ul>"
        : "") +
      '</div>'
    );
  }

  function render(intel) {
    var root = $("daily-signals");
    if (!root) return;

    var newsLine = "News: " + intel.news.phase;
    if (intel.news.nearest) {
      var mins = Math.round((intel.news.nearest.time - Date.now()) / 60000);
      newsLine += " · next " + intel.news.nearest.event + " (" + (mins >= 0 ? mins + "m" : Math.abs(mins) + "m ago") + ")";
    }

    root.innerHTML =
      '<div class="panel rounded-lg p-3 border border-border mb-3">' +
      '<div class="flex items-center justify-between gap-2 mb-2">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Signal Intelligence</div>' +
      '<div class="text-[10px] text-muted mono">' + new Date(intel.at).toLocaleTimeString() + '</div>' +
      '</div>' +
      '<div class="text-sm font-semibold mb-2">' + intel.environment + '</div>' +
      '<div class="grid grid-cols-3 sm:grid-cols-6 gap-1.5 mb-2">' +
      dimPill("Market", intel.dimensions.market) +
      dimPill("Momentum", intel.dimensions.momentum) +
      dimPill("Liquidity", intel.dimensions.liquidity) +
      dimPill("Structure", intel.dimensions.structure) +
      dimPill("News", intel.dimensions.news) +
      dimPill("Session", intel.dimensions.session) +
      '</div>' +
      '<div class="text-[11px] text-muted">' + newsLine + '</div>' +
      (intel.notes.length ? '<div class="text-[11px] text-yellow-400 mt-1">' + intel.notes.join(" · ") + '</div>' : "") +
      '<div class="text-[10px] text-muted mt-2">Continuously collecting multi-TF OHLC · structure · liquidity · momentum · calendar risk</div>' +
      '</div>' +
      '<div class="text-[10px] uppercase text-muted mb-2">Potential setups</div>' +
      intel.setups.map(setupCard).join("");

    var aa = $("action-alert");
    if (aa) {
      var best = intel.setups
        .filter(function (x) { return x.actionable || x.watch; })
        .sort(function (a, b) { return b.score - a.score; })[0];
      if (best) {
        aa.textContent =
          best.symbol + " " + best.bias + " · " + best.status + " · " + best.score +
          " · " + intel.environment;
        aa.className =
          "text-sm font-semibold " +
          (best.bias === "BUY" ? "buy" : best.bias === "SELL" ? "sell" : "text-muted");
      } else {
        aa.textContent = intel.environment + " · no active entry";
        aa.className = "text-sm text-muted";
      }
    }
  }

  function notifySetups(intel) {
    if (!window.ApexPWA || typeof window.ApexPWA.maybeNotify !== "function") return;
    intel.setups.forEach(function (a) {
      if (!a.actionable && !a.watch) return;
      var key = [a.symbol, a.bias, a.actionable ? "ENTER" : "WATCH", Math.floor(Date.now() / 600000)].join("|");
      if (lastNotifyKey[a.symbol] === key) return;
      lastNotifyKey[a.symbol] = key;
      try {
        window.ApexPWA.maybeNotify(
          {
            symbol: a.symbol,
            bias: a.bias,
            direction: a.bias,
            score: a.score,
            status: a.actionable ? "SIGNAL READY" : a.status,
            entry: a.entry,
            sl: a.sl,
            tp1: a.tp1,
            model: a.model,
            entryTrigger: a.actionable,
            confirms: a.confirms,
            regime: a.regime,
            momentum: a.momentum
          },
          a.score >= 70 ? "scalper" : "entry"
        );
      } catch (e) {}
    });
  }

  async function cycle() {
    try {
      var news = await fetchNewsRisk();
      var prices = await fetchPriceMap();
      var packs = [];
      var symbols = ["XAUUSD", "BTCUSD"];
      for (var i = 0; i < symbols.length; i++) {
        try {
          packs.push(await collectSymbol(symbols[i], news));
        } catch (e) {
          packs.push({ symbol: symbols[i], bags: {}, sources: [], entry: null, scalper: null, collectedAt: Date.now() });
        }
      }
      var intel = fuseEnvironment(packs, news, prices);
      lastEnv = intel;
      render(intel);
      notifySetups(intel);
      window.ApexSignalIntel = { last: intel, refresh: cycle };
    } catch (e) {
      var root2 = $("daily-signals");
      if (root2) {
        root2.innerHTML =
          '<p class="text-xs text-red-400">Signal intelligence error: ' +
          (e.message || e) +
          "</p>";
      }
    }
  }

  function start() {
    cycle();
    if (timer) clearInterval(timer);
    timer = setInterval(cycle, POLL_MS);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.ApexSignalsLive = { refresh: cycle };
  window.ApexSignalIntel = { refresh: cycle, last: null };
})();
