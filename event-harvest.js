/**
 * ApexEdge Event Harvest
 * Explicit BUY / SELL from Entry Engine analysis only.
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
    if (symbol === "XAUUSD" && (/USD|US\b|UNITED/.test(cur) || !cur))
      return { relevance: "HIGH", note: "USD macro" };
    return { relevance: "MEDIUM", note: "" };
  }

  function isUsd(ev) {
    var cur = String((ev && (ev.currency || ev.country)) || "").toUpperCase();
    return !cur || /USD|US\b|UNITED STATES/.test(cur);
  }

  /** Explicit BUY or SELL from Entry Engine only. */
  function analyzedBias(symbol, analysis) {
    symbol = String(symbol || "XAUUSD").toUpperCase();
    if (!analysis) {
      return {
        lean: "NEUTRAL",
        direction: "WAIT",
        label: "WAIT",
        confidence: 0,
        status: "NO ANALYSIS — open Terminal",
        tradeStatus: "—",
        source: "none",
        evidence: [],
        why: ["Open Terminal so Entry Engine can analyze OHLC."]
      };
    }

    var bias = String(analysis.bias || "NEUTRAL").toUpperCase();
    var status = String(analysis.status || "");
    var score = Number(analysis.score);
    if (isNaN(score)) score = 0;

    var evidence = [];
    if (analysis.why)
      for (var i = 0; i < Math.min(6, analysis.why.length); i++) evidence.push(String(analysis.why[i]));
    if (analysis.confirms)
      for (var j = 0; j < Math.min(4, analysis.confirms.length); j++)
        evidence.push("Confirm: " + analysis.confirms[j]);
    evidence.push("Regime: " + (analysis.regime || "—"));
    evidence.push("Structure: " + (analysis.structure || "—"));
    evidence.push("Momentum: " + (analysis.momentum || "—"));
    evidence.push("Liquidity: " + (analysis.liquidity || "—"));
    if (analysis.model) evidence.push("Model: " + analysis.model);
    if (score) evidence.push("Score: " + score + "/100");
    if (status) evidence.push("Engine status: " + status);

    var tradeStatus = status || "—";
    if (/SIGNAL|SETUP|HIGH-CONFLUENCE|READY/i.test(status)) tradeStatus = "SIGNAL READY";
    else if (/NO TRADE/i.test(status)) tradeStatus = "NO TRADE YET (direction only)";
    else if (/WAIT|BLOCK/i.test(status)) tradeStatus = status;

    if (bias !== "BUY" && bias !== "SELL") {
      return {
        lean: "NEUTRAL",
        direction: "WAIT",
        label: "WAIT",
        confidence: score,
        status: "Engine has no BUY/SELL yet",
        tradeStatus: tradeStatus,
        source: "entry-engine",
        evidence: evidence,
        why: ["Entry Engine bias is " + bias + "."].concat(evidence.slice(0, 4))
      };
    }

    var conf = Math.min(95, Math.max(score, 20));
    if (/LATE|WEAK|EXTENDED/.test(String(analysis.momentum || ""))) conf = Math.max(15, conf - 10);

    /* Explicit labels the user asked for */
    var label =
      bias === "BUY"
        ? symbol === "XAUUSD"
          ? "BUY GOLD"
          : "BUY"
        : symbol === "XAUUSD"
          ? "SELL GOLD"
          : "SELL";

    return {
      lean: bias,
      direction: bias,
      label: label,
      confidence: conf,
      status: "FROM CHART ANALYSIS",
      tradeStatus: tradeStatus,
      source: "entry-engine",
      evidence: evidence,
      entry: analysis.entry,
      sl: analysis.sl,
      tp1: analysis.tp1,
      tp2: analysis.tp2,
      why: ["Direction: " + label + " (Entry Engine)", "Score " + score + " · " + status].concat(evidence.slice(0, 5))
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
    var aDir = soft.direction === "BUY" || soft.direction === "SELL" ? soft.direction : null;
    var bDir = aDir === "BUY" ? "SELL" : aDir === "SELL" ? "BUY" : null;
    var inv = analysis && analysis.sl != null ? analysis.sl : null;
    return {
      planA: {
        name: "PLAN A · " + (aDir || "WAIT"),
        direction: aDir || "WAIT FOR SPIKE",
        trigger: aDir
          ? "Trade " + aDir + " — optional 30–60s before print while engine still " + aDir
          : "Wait for first impulse direction from price",
        manage: "Scalp first impulse · tight invalidation",
        kill: fakeout && fakeout.level === "HIGH" ? "Opposite spike → exit, use Plan B" : "Structure break → flat",
        invalidation: inv
      },
      planB: {
        name: "PLAN B · " + (bDir || "REVERSE"),
        direction: bDir || "OPPOSITE ACCEPTANCE",
        trigger: "Fakeout / failed spike · then " + (bDir || "opposite") + " acceptance",
        manage: "Only after acceptance · reduced size",
        kill: "First spike direction reclaimed"
      }
    };
  }

  function actionLine(phase, soft, fakeout) {
    var d = soft.direction;
    var name = soft.label;
    if (d === "BUY" || d === "SELL") {
      if (phase === "ENTRY WINDOW" || phase === "ARM")
        return "DIRECTION: " + name + " · window open · fakeout " + (fakeout && fakeout.level) + " · " + soft.tradeStatus;
      if (phase === "FIRST IMPULSE")
        return "DIRECTION: " + name + " · ride first impulse · cut if fakeout";
      if (phase === "SECOND RIDE WATCH")
        return "Primary was " + name + " · watch Plan B if spike fails";
      return "DIRECTION: " + name + " · " + (soft.tradeStatus || "") + " · phase " + phase;
    }
    if (phase === "NO EVENT") return "No event linked — chart has no BUY/SELL yet";
    return "No BUY/SELL from engine yet — wait for structure or print reaction";
  }

  function maybeNotify(phase, plan) {
    if (!plan || !plan.event || !plan.soft) return;
    if (plan.soft.direction !== "BUY" && plan.soft.direction !== "SELL") return;
    var id = String(plan.event.name) + "|" + plan.eventTs + "|" + phase + "|" + plan.soft.direction;
    try {
      var prev = JSON.parse(localStorage.getItem(NOTIF_KEY) || "{}");
      if (prev[id]) return;
      prev[id] = Date.now();
      localStorage.setItem(NOTIF_KEY, JSON.stringify(prev));
    } catch (e) {}
    if (global.ApexPWA && global.ApexPWA.maybeNotify) {
      try {
        global.ApexPWA.maybeNotify(
          {
            symbol: plan.symbol,
            bias: plan.soft.direction,
            status: phase + " · " + plan.soft.label,
            why: [plan.action]
          },
          "event-harvest"
        );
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
    var symbol =
      opts.symbol ||
      (global.ApexTerminal && global.ApexTerminal.state && global.ApexTerminal.state.symbol) ||
      "XAUUSD";
    var analysis =
      opts.analysis ||
      (global.ApexTerminal && global.ApexTerminal.state && global.ApexTerminal.state.analysis) ||
      null;
    var candles =
      opts.candles ||
      (global.ApexTerminal && global.ApexTerminal.state && global.ApexTerminal.state.candles) ||
      null;
    var price =
      opts.price != null
        ? Number(opts.price)
        : global.ApexTerminal &&
          global.ApexTerminal.state &&
          global.ApexTerminal.state.quote &&
          global.ApexTerminal.state.quote.price;

    var picked = opts.event
      ? {
          ev: opts.event,
          cls: classify(opts.event),
          rel: relevance(symbol, opts.event),
          ts: eventTs(opts.event)
        }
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
        action: actionLine("NO EVENT", soft, null),
        riskNote: calCount
          ? "Calendar has " + calCount + " events but none HIGH/CRITICAL in window."
          : "Refresh calendar on News tab.",
        disclaimer: "Direction comes from Entry Engine chart analysis."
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
      riskNote: "Use reduced size near the print. Not financial advice.",
      disclaimer: "BUY/SELL is from chart analysis — not a guarantee the news will move that way."
    };
    state.lastPlan = plan;
    if (phase === "ARM" || phase === "ENTRY WINDOW" || phase === "FIRST IMPULSE") maybeNotify(phase, plan);
    return plan;
  }

  function render(plan, rootId) {
    var root = $(rootId || "event-harvest-root");
    if (!root) return;
    if (!plan) {
      root.innerHTML =
        '<div class="panel p-4"><div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div><p class="text-sm text-muted mt-2">Loading…</p></div>';
      return;
    }

    var soft = plan.soft || analyzedBias(plan.symbol, null);
    var dirColor =
      soft.direction === "BUY" ? "var(--buy)" : soft.direction === "SELL" ? "var(--sell)" : "var(--muted)";

    function card(title, body, sub, color) {
      return (
        '<div class="rounded-lg border border-border p-3">' +
        '<div class="text-[10px] uppercase text-muted mb-1">' +
        title +
        "</div>" +
        '<div class="text-lg font-bold" style="color:' +
        (color || "inherit") +
        '">' +
        body +
        "</div>" +
        (sub ? '<div class="text-xs text-muted mt-1">' + sub + "</div>" : "") +
        "</div>"
      );
    }

    var levelsHtml = "";
    if (soft.direction === "BUY" || soft.direction === "SELL") {
      levelsHtml =
        '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">' +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">Entry</div><div class="mono font-semibold">' +
        (soft.entry != null ? Number(soft.entry).toFixed(2) : "—") +
        "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">SL</div><div class="mono font-semibold">' +
        (soft.sl != null ? Number(soft.sl).toFixed(2) : "—") +
        "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">TP1</div><div class="mono font-semibold">' +
        (soft.tp1 != null ? Number(soft.tp1).toFixed(2) : "—") +
        "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">TP2</div><div class="mono font-semibold">' +
        (soft.tp2 != null ? Number(soft.tp2).toFixed(2) : "—") +
        "</div></div></div>";
    }

    var evHtml =
      soft.evidence && soft.evidence.length
        ? '<div class="rounded-lg border border-border p-3 text-xs space-y-1"><div class="text-[10px] uppercase text-muted mb-1">Why this direction</div>' +
          soft.evidence
            .slice(0, 8)
            .map(function (e) {
              return "<div>• " + e + "</div>";
            })
            .join("") +
          "</div>"
        : "";

    var headerName = plan.event ? plan.event.name || "Event" : "No HIGH/CRITICAL event in window";
    var when =
      plan.event && plan.eventTs
        ? new Date(plan.eventTs).toLocaleString(undefined, {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            timeZoneName: "short"
          })
        : "Chart direction still shown below";
    var lvl = plan.classification ? plan.classification.level : "—";

    root.innerHTML =
      '<div class="panel p-4 space-y-3" style="border-color:rgba(239,68,68,.3)">' +
      '<div class="flex flex-wrap justify-between gap-2">' +
      "<div><div class=\"text-[10px] uppercase font-semibold\" style=\"color:#f87171\">● Event Harvest</div>" +
      '<div class="text-xl font-bold mt-1">' +
      headerName +
      "</div>" +
      '<div class="text-xs text-muted">' +
      when +
      (plan.event ? " · " + lvl : "") +
      "</div></div>" +
      '<div class="text-right"><div class="text-[10px] text-muted">COUNTDOWN</div>' +
      '<div class="mono text-lg font-semibold" id="eh-countdown">' +
      (plan.countdownMs != null ? fmtCountdown(plan.countdownMs) : "—") +
      "</div>" +
      '<div class="text-[10px] font-semibold" style="color:var(--warn)">' +
      plan.phase +
      "</div></div></div>" +
      /* BIG DIRECTION */
      '<div class="rounded-lg border p-4 text-center" style="border-color:' +
      dirColor +
      ';background:rgba(0,0,0,.25)">' +
      '<div class="text-[10px] uppercase tracking-wider text-muted mb-1">Direction</div>' +
      '<div class="text-4xl font-extrabold" style="color:' +
      dirColor +
      '">' +
      soft.label +
      "</div>" +
      '<div class="text-xs mt-2 text-muted">' +
      soft.status +
      " · " +
      soft.tradeStatus +
      " · conf " +
      soft.confidence +
      "/100</div></div>" +
      levelsHtml +
      '<div class="grid sm:grid-cols-2 gap-2">' +
      card("Fakeout risk", plan.fakeout.level, plan.fakeout.note, plan.fakeout.level === "HIGH" ? "var(--warn)" : null) +
      card("Entry timing", "30–60s before", soft.direction !== "WAIT" ? "Aligned with " + soft.label : "Wait for direction") +
      card(
        "Print",
        plan.event
          ? "A " +
              (plan.event.actual != null ? plan.event.actual : "—") +
              " · F " +
              (plan.event.forecast != null ? plan.event.forecast : "—")
          : "—",
        plan.event ? "Prev " + (plan.event.previous != null ? plan.event.previous : "—") : "No event"
      ) +
      card("Phase", plan.phase, plan.action || "") +
      "</div>" +
      '<div class="rounded-lg border border-border p-3 text-sm"><div class="text-[10px] uppercase text-muted">Action</div>' +
      '<div class="font-semibold text-base">' +
      (plan.action || "—") +
      "</div>" +
      '<div class="text-[10px] text-muted mt-1">' +
      (plan.disclaimer || "") +
      "</div></div>" +
      (plan.spike
        ? '<div class="rounded-lg border border-border p-3 text-sm"><div class="text-[10px] uppercase text-muted">Post-print spike</div><div class="font-bold">' +
          plan.spike.direction +
          "</div></div>"
        : "") +
      evHtml +
      (plan.plans
        ? '<div class="grid sm:grid-cols-2 gap-2 text-xs">' +
          '<div class="rounded-lg border border-border p-3"><div class="font-semibold" style="color:var(--accent)">' +
          plan.plans.planA.name +
          "</div><div><b>" +
          plan.plans.planA.direction +
          "</b></div><div>" +
          plan.plans.planA.trigger +
          "</div><div>" +
          plan.plans.planA.manage +
          "</div><div>Kill: " +
          plan.plans.planA.kill +
          "</div></div>" +
          '<div class="rounded-lg border border-border p-3"><div class="font-semibold" style="color:var(--warn)">' +
          plan.plans.planB.name +
          "</div><div><b>" +
          plan.plans.planB.direction +
          "</b></div><div>" +
          plan.plans.planB.trigger +
          "</div><div>" +
          plan.plans.planB.manage +
          "</div><div>Kill: " +
          plan.plans.planB.kill +
          "</div></div></div>"
        : "") +
      '<div class="text-[10px] text-muted">' +
      (plan.riskNote || "") +
      "</div></div>";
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
    var root = $("event-harvest-root");
    if (root && !root.innerHTML) {
      root.innerHTML =
        '<div class="panel p-4"><div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div><p class="text-sm text-muted mt-2">Connecting…</p></div>';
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

  global.ApexEventHarvest = {
    run: run,
    buildPlan: buildPlan,
    getState: function () {
      return state;
    },
    render: render
  };
})(typeof window !== "undefined" ? window : this);
