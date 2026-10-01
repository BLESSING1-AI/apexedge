/**
 * ApexEdge Event Harvest
 * Bias ONLY from Entry Engine analysis. Prefer USD HIGH/CRITICAL for XAUUSD.
 */
(function (global) {
  "use strict";
  var NOTIF_KEY = "ae_event_harvest_notif_v1";
  var state = { lastPlan: null };

  function $(id) { return document.getElementById(id); }

  function fmtCountdown(ms) {
    if (ms == null || isNaN(ms)) return "—";
    var sign = ms < 0 ? "-" : "";
    var abs = Math.abs(ms);
    var h = Math.floor(abs / 3600000);
    var m = Math.floor((abs % 3600000) / 60000);
    var s = Math.floor((abs % 60000) / 1000);
    if (h > 0) return sign + h + "h " + m + "m " + s + "s";
    if (m > 0) return sign + m + "m " + s + "s";
    return sign + s + "s";
  }

  function eventTs(ev) {
    if (!ev) return 0;
    if (ev.timestamp) return Number(ev.timestamp);
    var t = ev.datetime || ev.time;
    return t ? new Date(t).getTime() : 0;
  }

  function classify(ev) {
    if (global.ApexEventIntelligence && global.ApexEventIntelligence.classifyEvent)
      return global.ApexEventIntelligence.classifyEvent(ev);
    var name = String((ev && (ev.name || ev.event)) || "").toUpperCase();
    if (/NFP|NON-?FARM|\bCPI\b|FOMC|CORE PCE|PAYROLL/.test(name))
      return { level: "CRITICAL", reason: "Major macro", name: name };
    return { level: "HIGH", reason: "Elevated", name: name };
  }

  function relevance(symbol, ev) {
    if (global.ApexEventIntelligence && global.ApexEventIntelligence.assetRelevance)
      return global.ApexEventIntelligence.assetRelevance(symbol, (ev && (ev.currency || ev.country)) || "USD");
    var cur = String((ev && (ev.currency || ev.country)) || "").toUpperCase();
    if (symbol === "XAUUSD") {
      if (/USD|US\b|UNITED/.test(cur) || !cur) return { relevance: "HIGH", note: "USD macro" };
      return { relevance: "MEDIUM", note: "Cross macro" };
    }
    return { relevance: "MEDIUM", note: "" };
  }

  function isUsd(ev) {
    var cur = String((ev && (ev.currency || ev.country)) || "").toUpperCase();
    return !cur || /USD|US\b|UNITED STATES/.test(cur);
  }

  function analyzedBias(symbol, analysis) {
    symbol = String(symbol || "XAUUSD").toUpperCase();
    if (!analysis) {
      return {
        lean: "NEUTRAL", label: "NO ANALYZED BIAS", confidence: 0,
        status: "ENGINE OFFLINE / NO SNAPSHOT", source: "none", evidence: [],
        why: ["Open Terminal so Entry Engine can analyze OHLC."],
        usdStory: "No analyzed direction"
      };
    }
    var bias = String(analysis.bias || "NEUTRAL").toUpperCase();
    var status = String(analysis.status || "");
    var score = Number(analysis.score); if (isNaN(score)) score = 0;
    var evidence = [];
    if (analysis.why) for (var i = 0; i < Math.min(6, analysis.why.length); i++) evidence.push(String(analysis.why[i]));
    if (analysis.confirms) for (var j = 0; j < Math.min(4, analysis.confirms.length); j++) evidence.push("Confirm: " + analysis.confirms[j]);
    evidence.push("Regime: " + (analysis.regime || "—"));
    evidence.push("Structure: " + (analysis.structure || "—"));
    evidence.push("Momentum: " + (analysis.momentum || "—"));
    evidence.push("Liquidity: " + (analysis.liquidity || "—"));
    if (analysis.model) evidence.push("Model: " + analysis.model);
    if (score) evidence.push("Score: " + score + "/100");
    if (status) evidence.push("Engine status: " + status);

    if (bias !== "BUY" && bias !== "SELL") {
      return {
        lean: "NEUTRAL", label: "NO ANALYZED BIAS", confidence: score,
        status: "ANALYZED · NEUTRAL / WAIT", source: "entry-engine", evidence: evidence,
        why: ["Entry Engine bias is " + bias + ".", "Status: " + status].concat(evidence.slice(0, 4)),
        usdStory: "No directional lean from chart"
      };
    }
    var conf = Math.min(85, Math.max(score, 15));
    if (/LATE|WEAK|EXTENDED/.test(String(analysis.momentum || ""))) conf = Math.max(10, conf - 15);
    if (/NO TRADE|BLOCK|WAIT/.test(status.toUpperCase())) conf = Math.max(10, conf - 20);
    var label = bias === "BUY"
      ? (symbol === "XAUUSD" ? "ANALYZED BUY GOLD" : "ANALYZED BUY")
      : (symbol === "XAUUSD" ? "ANALYZED SELL GOLD" : "ANALYZED SELL");
    return {
      lean: bias, label: label, confidence: conf,
      status: "FROM ENTRY ENGINE · NOT A NEWS PREDICTION",
      source: "entry-engine", evidence: evidence,
      why: ["Direction from Entry Engine on live OHLC.", "Bias " + bias + " · score " + score].concat(evidence.slice(0, 5)),
      usdStory: "Chart analysis into the event — not a forecast of the print"
    };
  }

  function fakeoutRisk(cls) {
    if (!cls) return { level: "MEDIUM", note: "—" };
    if (cls.level === "CRITICAL") return { level: "HIGH", note: "Opposite spike common on CPI/NFP/FOMC" };
    return { level: "MEDIUM", note: "Volatility may expand either side" };
  }

  function phaseFromMins(mins) {
    if (mins == null) return "NO EVENT";
    if (mins > 60) return "STANDBY";
    if (mins > 5) return "PREPARE";
    if (mins > 1) return "ARM";
    if (mins > 0) return "ENTRY WINDOW";
    if (mins > -2) return "FIRST IMPULSE";
    if (mins > -15) return "SECOND RIDE WATCH";
    if (mins > -45) return "POST HARVEST";
    return "SESSION";
  }

  function detectSpike(candles, eventTsMs) {
    if (!candles || candles.length < 3 || !eventTsMs) return null;
    var after = [];
    for (var i = 0; i < candles.length; i++) {
      var t = candles[i].time;
      var ms = typeof t === "number" ? (t < 2e10 ? t * 1000 : t) : 0;
      if (ms >= eventTsMs - 60000) after.push(candles[i]);
    }
    if (after.length < 2) after = candles.slice(-3);
    var hi = -Infinity, lo = Infinity, open0 = after[0].open;
    for (var j = 0; j < after.length; j++) {
      if (after[j].high > hi) hi = after[j].high;
      if (after[j].low < lo) lo = after[j].low;
    }
    var up = hi - open0, dn = open0 - lo;
    var dir = up > dn * 1.15 ? "BULLISH SPIKE" : dn > up * 1.15 ? "BEARISH SPIKE" : "TWO-WAY / CHOP";
    return { direction: dir, range: hi - lo };
  }

  function buildPlans(soft, fakeout, analysis) {
    var aDir = soft.lean === "BUY" || soft.lean === "SELL" ? soft.lean : null;
    var bDir = aDir === "BUY" ? "SELL" : aDir === "SELL" ? "BUY" : null;
    var inv = analysis && analysis.sl != null ? analysis.sl : null;
    return {
      planA: {
        name: "PLAN A · FIRST RIDE",
        direction: aDir || "WAIT FOR SPIKE",
        trigger: aDir
          ? "Optional 30–60s before only while Entry Engine still shows " + aDir
          : "Do not pre-load — wait for first impulse from price",
        manage: "Scalp first impulse · tight invalidation",
        kill: fakeout && fakeout.level === "HIGH" ? "Opposite spike → exit, watch Plan B" : "Structure break → flat",
        invalidation: inv
      },
      planB: {
        name: "PLAN B · SECOND RIDE",
        direction: bDir || "OPPOSITE ACCEPTANCE",
        trigger: "Fakeout / failed spike · BOS opposite after print",
        manage: "Only after acceptance · size reduced",
        kill: "Re-acceptance of first spike direction"
      }
    };
  }

  function actionLine(phase, soft, fakeout) {
    if (phase === "NO EVENT") return "No linked HIGH/CRITICAL event — chart bias still shown below";
    if (phase === "STANDBY") return "Mark event · dual plans · wait for closer window";
    if (phase === "PREPARE") return "Prep · risk half size · bias only if Entry Engine has BUY/SELL";
    if (phase === "ARM") return soft.lean === "NEUTRAL"
      ? "Armed · no analyzed bias yet — prefer wait for print"
      : "Armed · analyzed " + soft.label + " · high fakeout risk";
    if (phase === "ENTRY WINDOW") return soft.lean === "NEUTRAL"
      ? "ENTRY WINDOW · no analyzed bias — wait for print direction"
      : "ENTRY WINDOW · " + soft.label + " · fakeout " + (fakeout && fakeout.level);
    if (phase === "FIRST IMPULSE") return "Trade impulse as scalp · watch sweep/fakeout";
    if (phase === "SECOND RIDE WATCH") return "Hunt acceptance for second ride";
    if (phase === "POST HARVEST") return "Back to Main Engine setups";
    return "Monitor";
  }

  function maybeNotify(phase, plan) {
    if (!plan || !plan.event) return;
    var id = String(plan.event.name) + "|" + plan.eventTs + "|" + phase;
    try {
      var prev = JSON.parse(localStorage.getItem(NOTIF_KEY) || "{}");
      if (prev[id]) return;
      prev[id] = Date.now();
      localStorage.setItem(NOTIF_KEY, JSON.stringify(prev));
    } catch (e) {}
    if (global.ApexPWA && global.ApexPWA.maybeNotify) {
      try {
        global.ApexPWA.maybeNotify({
          symbol: plan.symbol,
          bias: plan.soft && plan.soft.lean,
          status: phase,
          why: [plan.action]
        }, "event-harvest");
      } catch (e2) {}
    }
  }

  function pickEvent(symbol) {
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var now = Date.now(), cands = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i], ts = eventTs(e);
      if (!ts || ts < now - 90 * 60000 || ts > now + 72 * 3600000) continue;
      var full = Object.assign({}, e, { name: e.event || e.name, timestamp: ts });
      var cls = classify(full), rel = relevance(symbol, full);
      if ((cls.level === "HIGH" || cls.level === "CRITICAL") && rel.relevance !== "LOW")
        cands.push({ ev: full, cls: cls, rel: rel, ts: ts, usd: isUsd(full) });
    }
    /* Prefer USD for gold, then soonest */
    cands.sort(function (a, b) {
      if (symbol === "XAUUSD" || symbol === "BTCUSD") {
        if (a.usd !== b.usd) return a.usd ? -1 : 1;
      }
      return a.ts - b.ts;
    });
    return cands[0] || null;
  }

  function buildPlan(opts) {
    opts = opts || {};
    var symbol = opts.symbol || (global.ApexTerminal && global.ApexTerminal.state && global.ApexTerminal.state.symbol) || "XAUUSD";
    var analysis = opts.analysis || (global.ApexTerminal && global.ApexTerminal.state && global.ApexTerminal.state.analysis) || null;
    var candles = opts.candles || (global.ApexTerminal && global.ApexTerminal.state && global.ApexTerminal.state.candles) || null;
    var price = opts.price != null ? Number(opts.price) : (global.ApexTerminal && global.ApexTerminal.state && global.ApexTerminal.state.quote && global.ApexTerminal.state.quote.price);
    var picked = opts.event
      ? { ev: opts.event, cls: classify(opts.event), rel: relevance(symbol, opts.event), ts: eventTs(opts.event) }
      : pickEvent(symbol);

    var soft = analyzedBias(symbol, analysis);
    var calCount = (global._aeLastCalendarEvents || global.ALL_EVENTS || []).length;

    if (!picked) {
      var emptyPlan = {
        ok: true,
        noEvent: true,
        symbol: symbol,
        price: price,
        event: null,
        eventTs: 0,
        classification: null,
        relevance: null,
        minutesToEvent: null,
        countdownMs: null,
        phase: "NO EVENT",
        soft: soft,
        fakeout: { level: "—", note: "No HIGH/CRITICAL event linked" },
        plans: buildPlans(soft, { level: "MEDIUM" }, analysis),
        spike: null,
        action: calCount
          ? "Calendar loaded (" + calCount + " events) but no HIGH/CRITICAL in the next 72h window for " + symbol
          : "Calendar empty — open News tab and tap Refresh calendar",
        riskNote: "Harvest needs calendar + Terminal analysis.",
        disclaimer: "Bias below is from Entry Engine only when available."
      };
      state.lastPlan = emptyPlan;
      return emptyPlan;
    }

    var mins = (picked.ts - Date.now()) / 60000;
    var phase = phaseFromMins(mins);
    var fake = fakeoutRisk(picked.cls);
    var plans = buildPlans(soft, fake, analysis);
    var spike = mins <= 0 ? detectSpike(candles, picked.ts) : null;
    var action = actionLine(phase, soft, fake);
    var plan = {
      ok: true,
      noEvent: false,
      symbol: symbol,
      price: price,
      event: {
        name: picked.ev.name || picked.ev.event,
        currency: picked.ev.currency || "USD",
        actual: picked.ev.actual,
        forecast: picked.ev.forecast,
        previous: picked.ev.previous,
        time: picked.ev.datetime || picked.ev.time
      },
      eventTs: picked.ts,
      classification: picked.cls,
      relevance: picked.rel,
      minutesToEvent: mins,
      countdownMs: picked.ts - Date.now(),
      phase: phase,
      soft: soft,
      fakeout: fake,
      plans: plans,
      spike: spike,
      action: action,
      riskNote: "Reduced size in event window. Not financial advice.",
      disclaimer: "Bias is from Entry Engine chart analysis only. Headline does not set direction."
    };
    state.lastPlan = plan;
    if (phase === "ARM" || phase === "ENTRY WINDOW" || phase === "FIRST IMPULSE") maybeNotify(phase, plan);
    return plan;
  }

  function render(plan, rootId) {
    var root = $(rootId || "event-harvest-root");
    if (!root) return;
    if (!plan) {
      root.innerHTML = '<div class="panel p-4"><div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div><p class="text-sm text-muted mt-2">Loading…</p></div>';
      return;
    }

    var soft = plan.soft || analyzedBias(plan.symbol, null);
    var softColor = soft.lean === "BUY" ? "var(--buy)" : soft.lean === "SELL" ? "var(--sell)" : "var(--muted)";

    function card(title, body, sub, color) {
      return '<div class="rounded-lg border border-border p-3"><div class="text-[10px] uppercase text-muted mb-1">' + title +
        '</div><div class="text-lg font-bold" style="color:' + (color || "inherit") + '">' + body +
        '</div>' + (sub ? '<div class="text-xs text-muted mt-1">' + sub + '</div>' : '') + '</div>';
    }

    var evHtml = (soft.evidence && soft.evidence.length)
      ? '<div class="rounded-lg border border-border p-3 text-xs space-y-1"><div class="text-[10px] uppercase text-muted mb-1">Evidence from Entry Engine</div>' +
        soft.evidence.slice(0, 8).map(function (e) { return '<div>• ' + e + '</div>'; }).join('') + '</div>'
      : '';

    var headerName = plan.event ? (plan.event.name || "Event") : "No HIGH/CRITICAL event in window";
    var when = plan.event && plan.eventTs
      ? new Date(plan.eventTs).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" })
      : "Open News → Refresh calendar if this stays empty";
    var lvl = plan.classification ? plan.classification.level : "—";
    var rel = plan.relevance ? plan.relevance.relevance : "—";

    root.innerHTML =
      '<div class="panel p-4 space-y-3" style="border-color:rgba(239,68,68,.25)">' +
      '<div class="flex flex-wrap justify-between gap-2"><div><div class="text-[10px] uppercase font-semibold" style="color:#f87171">● Event Harvest</div>' +
      '<div class="text-xl font-bold mt-1">' + headerName + '</div>' +
      '<div class="text-xs text-muted">' + when + (plan.event ? ' · ' + lvl + ' · ' + rel : '') + '</div></div>' +
      '<div class="text-right"><div class="text-[10px] text-muted">COUNTDOWN</div><div class="mono text-lg font-semibold" id="eh-countdown">' +
      (plan.countdownMs != null ? fmtCountdown(plan.countdownMs) : "—") + '</div><div class="text-[10px] font-semibold" style="color:var(--warn)">' + plan.phase + '</div></div></div>' +
      '<div class="grid sm:grid-cols-2 gap-2">' +
      card("Analyzed bias", soft.label, soft.status + " · " + soft.confidence + "/100", softColor) +
      card("Fakeout risk", plan.fakeout.level, plan.fakeout.note, plan.fakeout.level === "HIGH" ? "var(--warn)" : null) +
      card("Entry timing", "30–60s before", "Only if analyzed bias exists · high risk") +
      card("Print", plan.event ? ("A " + (plan.event.actual != null ? plan.event.actual : "—") + " · F " + (plan.event.forecast != null ? plan.event.forecast : "—")) : "—",
        plan.event ? ("Prev " + (plan.event.previous != null ? plan.event.previous : "—")) : "No event linked") +
      '</div>' +
      '<div class="rounded-lg border border-border p-3 text-sm"><div class="text-[10px] uppercase text-muted">Action now</div><div class="font-semibold">' +
      (plan.action || "—") + '</div><div class="text-[10px] text-muted mt-1">' + (plan.disclaimer || "") + '</div></div>' +
      (plan.spike ? '<div class="rounded-lg border border-border p-3 text-sm"><div class="text-[10px] uppercase text-muted">Post-print spike</div><div class="font-bold">' + plan.spike.direction + '</div></div>' : '') +
      evHtml +
      (plan.plans ? '<div class="grid sm:grid-cols-2 gap-2 text-xs">' +
      '<div class="rounded-lg border border-border p-3"><div class="font-semibold" style="color:var(--accent)">' + plan.plans.planA.name +
      '</div><div>Dir: ' + plan.plans.planA.direction + '</div><div>' + plan.plans.planA.trigger + '</div><div>' + plan.plans.planA.manage +
      '</div><div>Kill: ' + plan.plans.planA.kill + '</div></div>' +
      '<div class="rounded-lg border border-border p-3"><div class="font-semibold" style="color:var(--warn)">' + plan.plans.planB.name +
      '</div><div>Dir: ' + plan.plans.planB.direction + '</div><div>' + plan.plans.planB.trigger + '</div><div>' + plan.plans.planB.manage +
      '</div><div>Kill: ' + plan.plans.planB.kill + '</div></div></div>' : '') +
      '<div class="text-[10px] text-muted">' + (plan.riskNote || "") + '</div></div>';
  }

  function run(opts) {
    var plan = buildPlan(opts || {});
    render(plan, "event-harvest-root");
    render(plan, "event-harvest-inline");
    var cd = $("eh-countdown");
    if (cd && plan && plan.countdownMs != null) cd.textContent = fmtCountdown(plan.countdownMs);
    return plan;
  }

  function boot() {
    /* Placeholder so tab is never blank */
    var root = $("event-harvest-root");
    if (root && !root.innerHTML) {
      root.innerHTML = '<div class="panel p-4"><div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div><p class="text-sm text-muted mt-2">Connecting to Terminal analysis + calendar…</p></div>';
    }
    run({});
    setInterval(function () {
      var term = global.ApexTerminal && global.ApexTerminal.state;
      run({
        symbol: term && term.symbol,
        analysis: term && term.analysis,
        candles: term && term.candles,
        price: term && term.quote && term.quote.price
      });
    }, 4000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  global.ApexEventHarvest = { run: run, buildPlan: buildPlan, getState: function () { return state; }, render: render };
})(typeof window !== "undefined" ? window : this);
