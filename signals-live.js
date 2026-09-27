/**
 * ApexEdge Signal Intelligence + live news bar
 * (full file maintained in repo — news bar appended)
 */
(function () {
  var POLL_MS = 40000;
  var timer = null;
  var lastNotifyKey = {};
  var lastIntel = null;
  function $(id) { return document.getElementById(id); }
  function fmt(n, d) {
    if (n == null || n === "" || isNaN(Number(n))) return "—";
    return Number(n).toFixed(d != null ? d : 2);
  }
  async function fetchJson(url) {
    var r = await fetch(url);
    return await r.json();
  }
  async function fetchOhlc(symbol, tf) {
    var d = await fetchJson("/api/ohlc?symbol=" + encodeURIComponent(symbol) + "&tf=" + encodeURIComponent(tf) + "&_=" + Date.now());
    if (!d.ok || !d.candles) throw new Error(d.error || "ohlc " + tf);
    return d;
  }
  async function fetchPriceMap() {
    try {
      var d = await fetchJson("/api/price?_=" + Date.now());
      return (d && d.quotes) || {};
    } catch (e) { return {}; }
  }
  async function fetchNewsRisk() {
    try {
      var d = await fetchJson("/api/calendar?_=" + Date.now());
      var events = (d && (d.events || d.items)) || [];
      var now = Date.now();
      var nearest = null;
      events.forEach(function (ev) {
        var t = new Date(ev.time || ev.date || ev.datetime || 0).getTime();
        if (!t || isNaN(t)) return;
        if (!nearest || Math.abs(t - now) < Math.abs(nearest.time - now)) {
          nearest = { event: ev.name || ev.title || ev.event || "Event", time: t };
        }
      });
      var phase = "NORMAL";
      if (nearest && nearest.time) {
        var m = (nearest.time - now) / 60000;
        if (!isNaN(m)) {
          if (m <= 15 && m >= -10) phase = "EVENT_WINDOW";
          else if (m <= 45 && m >= -20) phase = "PRE_EVENT";
          else if (m > -30 && m < 0) phase = "POST_EVENT";
        }
      }
      return { phase: phase, nearest: nearest };
    } catch (e) {
      return { phase: "NORMAL", nearest: null };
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
    var bags = {}, sources = [], tfs = ["M5", "M15", "H1"];
    for (var i = 0; i < tfs.length; i++) {
      try {
        var d = await fetchOhlc(symbol, tfs[i]);
        bags[tfs[i]] = d.candles;
        if (d.source) sources.push(d.source);
      } catch (e) {}
    }
    var entry = null, scalper = null;
    if (window.ApexEntryEngine && bags.H1) {
      entry = window.ApexEntryEngine.analyze({ symbol: symbol, entryCandles: bags.M15 || bags.M5 || bags.H1, htfCandles: bags.H1, quote: null, newsPhase: news.phase || "NORMAL" });
      if (entry) entry.symbol = symbol;
    }
    if (window.ApexMomentumScalper && (bags.M5 || bags.M15)) {
      try {
        scalper = window.ApexMomentumScalper.analyze({ symbol: symbol, bags: { M1: bags.M5 || bags.M15, M5: bags.M5 || bags.M15, M15: bags.M15 || bags.M5, H1: bags.H1 || bags.M15 } });
        if (scalper) scalper.symbol = symbol;
      } catch (e2) {}
    }
    return { symbol: symbol, bags: bags, sources: sources, entry: entry, scalper: scalper };
  }
  function fuseEnvironment(packs, news, prices) {
    var session = sessionLabel();
    var dims = { market: "UNKNOWN", momentum: "UNKNOWN", liquidity: "UNKNOWN", structure: "UNKNOWN", news: news.phase || "NORMAL", session: session };
    var setups = [], envNotes = [];
    packs.forEach(function (p) {
      var e = p.entry || {}, s = p.scalper || {};
      var bias = e.bias || s.direction || "NEUTRAL";
      var score = Math.max(Number(e.score) || 0, Number(s.score) || 0);
      var status = e.status || s.status || "—";
      var regime = e.regime || "—", structure = e.structure || "—", liquidity = e.liquidity || "—", momentum = e.momentum || s.momentum || "—";
      if (String(regime).indexOf("TREND") >= 0) dims.market = "TRENDING";
      else if (String(regime).indexOf("RANGE") >= 0 || String(regime).indexOf("LOW VOL") >= 0) dims.market = dims.market === "TRENDING" ? "MIXED" : "RANGING";
      else if (String(regime).indexOf("BREAKOUT") >= 0) dims.market = "BREAKOUT";
      if (String(momentum).indexOf("STRONG") >= 0) dims.momentum = "STRONG";
      else if (String(momentum).indexOf("WEAK") >= 0) dims.momentum = "WEAK";
      else if (momentum && momentum !== "—") dims.momentum = dims.momentum === "UNKNOWN" ? "MODERATE" : dims.momentum;
      if (String(liquidity).indexOf("SWEPT") >= 0) dims.liquidity = "SWEPT";
      else if (String(liquidity).indexOf("BUILD") >= 0) dims.liquidity = "BUILDING";
      if (bias === "BUY") dims.structure = "BULLISH";
      else if (bias === "SELL") dims.structure = "BEARISH";
      var actionable = status.indexOf("SIGNAL") >= 0 || status.indexOf("HIGH-CONFLUENCE") >= 0 || (score >= 62 && (bias === "BUY" || bias === "SELL") && status.indexOf("NO TRADE") < 0);
      var watch = score >= 52 && (bias === "BUY" || bias === "SELL");
      if (news.phase === "EVENT_WINDOW") { actionable = false; envNotes.push(p.symbol + ": event window"); }
      var rr = e.rr != null ? e.rr : s.rr;
      if (rr != null) rr = Math.round(Number(rr) * 100) / 100;
      setups.push({ symbol: p.symbol, bias: bias, score: score, status: status, regime: regime, structure: structure, liquidity: liquidity, momentum: momentum, model: e.model || s.model || "—", entry: e.entry != null ? e.entry : s.entry, sl: e.sl != null ? e.sl : s.sl, tp1: e.tp1 != null ? e.tp1 : s.tp1, rr: rr, source: (p.sources && p.sources[0]) || "", confirms: (e.confirms || e.why || s.confirms || []).slice(0, 6), actionable: actionable, watch: watch && !actionable, session: session, entryTrigger: !!e.entryTrigger || actionable });
    });
    var envLabel = dims.market;
    if (news.phase === "EVENT_WINDOW") envLabel = "NEWS RISK — STANDBY";
    else if (dims.market === "TRENDING" && dims.momentum === "STRONG") envLabel = "TREND + MOMENTUM";
    else if (dims.market === "RANGING") envLabel = "RANGE / MEAN REVERT";
    return { at: new Date().toISOString(), session: session, news: news, dimensions: dims, environment: envLabel, notes: envNotes, setups: setups };
  }
  function dimPill(label, value) {
    var v = value || "—", cls = "text-muted";
    if (/BULL|STRONG|TREND|SWEPT|BREAKOUT/.test(v)) cls = "text-accent";
    if (/BEAR|WEAK|EVENT|VOLATILE|STANDBY/.test(v)) cls = "text-red-400";
    if (/RANGE|MODERATE|BUILD|PRE_/.test(v)) cls = "text-yellow-400";
    return '<div class="rounded border border-border px-2 py-1.5 min-w-0"><div class="text-[9px] text-muted uppercase">' + label + '</div><div class="text-[11px] font-semibold ' + cls + ' truncate">' + v + '</div></div>';
  }
  function setupCard(a) {
    var color = a.bias === "BUY" ? "text-accent" : a.bias === "SELL" ? "text-red-400" : "text-muted";
    var badge = a.actionable ? "ENTER" : a.watch ? "WATCH" : "NO TRADE";
    var badgeCls = a.actionable ? "bg-accent text-black" : a.watch ? "bg-yellow-500/20 text-yellow-400" : "bg-white/5 text-muted";
    function row(k, v) { return '<div class="min-w-0"><div class="text-[9px] text-muted">' + k + '</div><div class="text-[11px] leading-snug break-words">' + (v || "—") + '</div></div>'; }
    function fmt(n, d) { if (n == null || isNaN(Number(n))) return "—"; return Number(n).toFixed(d != null ? d : 2); }
    return '<div class="panel rounded-lg p-3 border border-border space-y-2 overflow-hidden"><div class="flex items-center justify-between gap-2"><span class="font-bold">' + a.symbol + '</span><span class="text-[10px] px-2 py-0.5 rounded shrink-0 ' + badgeCls + '">' + badge + '</span></div><div class="text-2xl font-bold ' + color + '">' + a.bias + '</div><div class="text-xs text-muted">Score <span class="text-white mono">' + a.score + '/100</span> · ' + a.status + '</div><div class="grid grid-cols-2 gap-2">' + row("Regime", a.regime) + row("Momentum", a.momentum) + row("Structure", a.structure) + row("Liquidity", a.liquidity) + '</div><div class="grid grid-cols-4 gap-2 text-xs mono border-t border-border pt-2"><div>Entry<br><span class="text-white">' + fmt(a.entry) + '</span></div><div>SL<br><span class="text-white">' + fmt(a.sl) + '</span></div><div>TP1<br><span class="text-white">' + fmt(a.tp1) + '</span></div><div>RR<br><span class="text-white">' + fmt(a.rr) + '</span></div></div><div class="text-[10px] text-muted break-words">' + (a.model || "") + (a.source ? " · " + a.source : "") + " · " + a.session + '</div>' + (a.confirms.length ? '<ul class="text-[10px] text-muted space-y-0.5">' + a.confirms.map(function (c) { return "<li>• " + c + "</li>"; }).join("") + '</ul>' : '') + '</div>';
  }
  function render(intel) {
    var root = $("daily-signals");
    if (!root) return;
    lastIntel = intel;
    var newsLine = "News: " + intel.news.phase;
    if (intel.news.nearest && intel.news.nearest.time && !isNaN(intel.news.nearest.time)) {
      var mins = Math.round((intel.news.nearest.time - Date.now()) / 60000);
      if (!isNaN(mins)) newsLine += " · next " + intel.news.nearest.event + " (" + (mins >= 0 ? mins + "m" : Math.abs(mins) + "m ago") + ")";
    }
    root.innerHTML = '<div class="panel rounded-lg p-3 border border-border mb-3"><div class="flex items-center justify-between gap-2 mb-2"><div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Signal Intelligence</div><div class="text-[10px] text-muted mono">' + new Date(intel.at).toLocaleTimeString() + '</div></div><div class="text-sm font-semibold mb-2">' + intel.environment + '</div><div class="grid grid-cols-3 gap-1.5 mb-2">' + dimPill("Market", intel.dimensions.market) + dimPill("Momentum", intel.dimensions.momentum) + dimPill("Liquidity", intel.dimensions.liquidity) + dimPill("Structure", intel.dimensions.structure) + dimPill("News", intel.dimensions.news) + dimPill("Session", intel.dimensions.session) + '</div><div class="text-[11px] text-muted">' + newsLine + '</div></div><div class="text-[10px] uppercase text-muted mb-2">Potential setups</div>' + intel.setups.map(setupCard).join("");
  }
  function notifySetups(intel) {
    if (!window.ApexPWA || typeof window.ApexPWA.maybeNotify !== "function") return;
    intel.setups.forEach(function (a) {
      if (!a.actionable && !a.watch) return;
      var key = [a.symbol, a.bias, a.actionable ? "ENTER" : "WATCH", Math.floor(Date.now() / 600000)].join("|");
      if (lastNotifyKey[a.symbol] === key) return;
      lastNotifyKey[a.symbol] = key;
      try { window.ApexPWA.maybeNotify({ symbol: a.symbol, bias: a.bias, direction: a.bias, score: a.score, status: a.actionable ? "SIGNAL READY" : a.status, entry: a.entry, sl: a.sl, tp1: a.tp1, model: a.model, entryTrigger: a.actionable, confirms: a.confirms }, a.score >= 70 ? "scalper" : "entry"); } catch (e) {}
    });
  }
  async function cycle() {
    try {
      var news = await fetchNewsRisk();
      var prices = await fetchPriceMap();
      var packs = [], symbols = ["XAUUSD", "BTCUSD"];
      for (var i = 0; i < symbols.length; i++) {
        try { packs.push(await collectSymbol(symbols[i], news)); }
        catch (e) { packs.push({ symbol: symbols[i], bags: {}, sources: [], entry: null, scalper: null }); }
      }
      var intel = fuseEnvironment(packs, news, prices);
      render(intel);
      notifySetups(intel);
    } catch (e) {
      var root2 = $("daily-signals");
      if (root2) root2.innerHTML = '<p class="text-xs text-red-400">' + (e.message || e) + '</p>';
    }
  }
  function lockRenderSlot() {
    window.renderDailySignals = function () { if (lastIntel) render(lastIntel); else cycle(); };
  }
  function fixBottomNav() {
    var nav = document.querySelector("nav.bottom-nav");
    if (!nav) return;
    // Always set canonical mobile nav (no Risk tab)
    nav.innerHTML = '<button type="button" data-view="terminal" class="active"><span class="icon">▣</span>Chart</button><button type="button" data-view="scalper"><span class="icon">⚡</span>Momentum</button><button type="button" data-view="signals"><span class="icon">📡</span>Signals</button><button type="button" data-view="prop"><span class="icon">◇</span>Prop</button><button type="button" data-view="notifications"><span class="icon">🔔</span>Alerts</button>';
    nav.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        var name = b.getAttribute("data-view");
        if (typeof window.showView === "function") window.showView(name);
        if (name === "signals") cycle();
      });
    });
  }
  function start() {
    lockRenderSlot();
    fixBottomNav();
    cycle();
    if (timer) clearInterval(timer);
    timer = setInterval(cycle, POLL_MS);
    setTimeout(lockRenderSlot, 500);
    setTimeout(lockRenderSlot, 2000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  window.ApexSignalsLive = { refresh: cycle };
})();

/* Always-visible live news bar + calendar API */
(function newsBar() {
  var lastFetch = 0, cache = [];
  function ensureBar() {
    var bar = document.getElementById("ae-news-bar");
    if (bar) return bar;
    bar = document.createElement("div");
    bar.id = "ae-news-bar";
    bar.style.cssText = "position:sticky;top:48px;z-index:40;background:#0a0c0a;border-bottom:1px solid #1a221a;padding:6px 12px;font-size:11px;";
    bar.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><div><span style="color:#22c55e;font-weight:600;font-size:10px;text-transform:uppercase">News</span> <span id="ae-news-text" style="color:#6b7a6b">Loading…</span></div><span id="ae-news-phase" style="font-size:10px;color:#6b7a6b">—</span></div>';
    var main = document.querySelector("main");
    if (main && main.parentNode) main.parentNode.insertBefore(bar, main);
    else document.body.appendChild(bar);
    return bar;
  }
  async function pullCalendar() {
    var now = Date.now();
    if (now - lastFetch < 60000 && cache.length) return cache;
    try {
      var r = await fetch("/api/calendar?_=" + now);
      var d = await r.json();
      var events = (d && (d.events || d.items)) || [];
      cache = events.map(function (ev) {
        var t = new Date(ev.time || ev.date || ev.datetime || 0).getTime();
        return { event: ev.name || ev.title || ev.event || "Event", datetime: ev.time || ev.datetime, time: t, impact: (ev.importance || ev.impact || "").toString().toUpperCase(), currency: ev.currency || ev.country || "" };
      }).filter(function (e) { return e.time && !isNaN(e.time); }).sort(function (a, b) { return a.time - b.time; });
      lastFetch = now;
      if (cache.length) {
        var upcoming = cache.filter(function (e) { return e.time > now - 30 * 60000; }).slice(0, 12);
        window.ALL_EVENTS = upcoming.map(function (e) {
          var dt = new Date(e.time);
          return { date: dt.toISOString().slice(0, 10), time: dt.toISOString().slice(11, 16), event: e.event, datetime: e.datetime || dt.toISOString(), impact: e.impact };
        });
        window.getUpcomingEvents = function () {
          var n = Date.now();
          return (window.ALL_EVENTS || []).filter(function (e) { return new Date(e.datetime).getTime() > n; });
        };
        window.getNextEvent = function () {
          var u = window.getUpcomingEvents();
          return u.length ? u[0] : null;
        };
      }
    } catch (e) {}
    return cache;
  }
  function paint() {
    ensureBar();
    var text = document.getElementById("ae-news-text");
    var phaseEl = document.getElementById("ae-news-phase");
    if (!text) return;
    var now = Date.now();
    var next = null;
    for (var i = 0; i < cache.length; i++) {
      if (cache[i].time > now - 15 * 60000) { next = cache[i]; break; }
    }
    if (!next) {
      text.textContent = "No high-impact events nearby";
      if (phaseEl) phaseEl.textContent = "NORMAL";
      return;
    }
    var mins = Math.round((next.time - now) / 60000);
    var phase = "NORMAL";
    if (mins <= 15 && mins >= -10) phase = "EVENT WINDOW";
    else if (mins <= 45 && mins >= -20) phase = "PRE-EVENT";
    else if (mins > -30 && mins < 0) phase = "POST";
    var when = isNaN(mins) ? "" : (mins >= 0 ? mins + "m" : Math.abs(mins) + "m ago");
    text.textContent = (next.currency ? next.currency + " · " : "") + next.event + (when ? " · " + when : "");
    if (phaseEl) {
      phaseEl.style.color = phase.indexOf("EVENT") >= 0 ? "#f87171" : phase.indexOf("PRE") >= 0 ? "#facc15" : "#6b7a6b";
      phaseEl.textContent = phase;
    }
    if (typeof window.updateCountdown === "function") try { window.updateCountdown(); } catch (e) {}
    if (typeof window.updateActionAlert === "function") try { window.updateActionAlert(); } catch (e) {}
  }
  async function tick() { await pullCalendar(); paint(); }
  function start() { ensureBar(); tick(); setInterval(tick, 60000); setInterval(paint, 15000); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
