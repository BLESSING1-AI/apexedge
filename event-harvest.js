/**
 * ApexEdge Event Harvest
 * Pre-event readiness + first-impulse / second-ride playbook for HIGH/CRITICAL events.
 * Soft bias only (UNCONFIRMED). Does not replace Entry Engine BUY/SELL.
 */
(function (global) {
  "use strict";

  var PREF_KEY = "ae_event_harvest_pref_v1";
  var NOTIF_KEY = "ae_event_harvest_notif_v1";
  var state = {
    lastPlan: null,
    lastRenderAt: 0,
    prefs: loadPrefs()
  };

  function loadPrefs() {
    try {
      return JSON.parse(localStorage.getItem(PREF_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(state.prefs || {}));
    } catch (e) {}
  }

  function $(id) {
    return document.getElementById(id);
  }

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
    if (global.ApexEventIntelligence && typeof global.ApexEventIntelligence.classifyEvent === "function") {
      return global.ApexEventIntelligence.classifyEvent(ev);
    }
    var name = String((ev && (ev.name || ev.event)) || "").toUpperCase();
    if (/NFP|NON-?FARM|\bCPI\b|FOMC|CORE PCE|PAYROLL/.test(name)) {
      return { level: "CRITICAL", reason: "Major macro", name: name };
    }
    return { level: "HIGH", reason: "Elevated", name: name };
  }

  function relevance(symbol, ev) {
    if (global.ApexEventIntelligence && typeof global.ApexEventIntelligence.assetRelevance === "function") {
      return global.ApexEventIntelligence.assetRelevance(symbol, (ev && (ev.currency || ev.country)) || "USD");
    }
    return { relevance: symbol === "XAUUSD" ? "HIGH" : "MEDIUM", note: "" };
  }

  /** Soft pre-event lean — UNCONFIRMED. Not a hard order. */
  function softBias(symbol, analysis, candles) {
    symbol = String(symbol || "XAUUSD").toUpperCase();
    var lean = "NEUTRAL";
    var why = [];
    var conf = 0;

    if (analysis) {
      var bias = String(analysis.bias || "NEUTRAL");
      var str = String(analysis.structure || "");
      var mom = String(analysis.momentum || "");
      var score = Number(analysis.score) || 0;
      if (bias === "BUY" || bias === "SELL") {
        lean = bias;
        conf += Math.min(40, Math.max(10, score / 2));
        why.push("Entry Engine bias " + bias + " (score " + score + ")");
      }
      if (/BULL/.test(str)) {
        if (lean === "NEUTRAL") lean = "BUY";
        conf += 10;
        why.push("Structure leans bullish");
      } else if (/BEAR/.test(str)) {
        if (lean === "NEUTRAL") lean = "SELL";
        conf += 10;
        why.push("Structure leans bearish");
      }
      if (/LATE|WEAK|EXTENDED/.test(mom)) {
        conf = Math.max(0, conf - 15);
        why.push("Momentum extended/weak — lean less reliable into print");
      }
    }

    if (candles && candles.length >= 8) {
      var n = candles.length;
      var c0 = candles[n - 1].close;
      var c1 = candles[n - 5].close;
      if (c0 > c1 * 1.0008) {
        if (lean === "NEUTRAL") lean = "BUY";
        conf += 5;
        why.push("Short-term price drift up");
      } else if (c0 < c1 * 0.9992) {
        if (lean === "NEUTRAL") lean = "SELL";
        conf += 5;
        why.push("Short-term price drift down");
      }
    }

    if (lean === "NEUTRAL") {
      why.push("No firm technical lean — dual plans only");
    }

    conf = Math.min(70, conf);
    var label =
      lean === "BUY"
        ? symbol === "XAUUSD"
          ? "LEAN BUY GOLD"
          : "LEAN BUY"
        : lean === "SELL"
          ? symbol === "XAUUSD"
            ? "LEAN SELL GOLD"
            : "LEAN SELL"
          : "NO LEAN";

    return {
      lean: lean,
      label: label,
      confidence: conf,
      status: "UNCONFIRMED",
      why: why,
      usdStory:
        lean === "SELL" && symbol === "XAUUSD"
          ? "If USD strengthens into/through print, gold often pressured — not guaranteed"
          : lean === "BUY" && symbol === "XAUUSD"
            ? "If USD softens / risk-on gold bid — not guaranteed"
            : "No USD story assumed"
    };
  }

  function fakeoutRisk(cls, minsTo) {
    if (cls.level === "CRITICAL") {
      return { level: "HIGH", note: "Opposite spike common on CPI/NFP/FOMC — plan for fakeout" };
    }
    if (cls.level === "HIGH" && minsTo != null && minsTo <= 30) {
      return { level: "MEDIUM", note: "Whipsaw risk elevated near release" };
    }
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
    var hi = -Infinity, lo = Infinity, open0 = after[0].open, closeN = after[after.length - 1].close;
    for (var j = 0; j < after.length; j++) {
      if (after[j].high > hi) hi = after[j].high;
      if (after[j].low < lo) lo = after[j].low;
    }
    var up = hi - open0;
    var dn = open0 - lo;
    var dir = up > dn * 1.15 ? "BULLISH SPIKE" : dn > up * 1.15 ? "BEARISH SPIKE" : "TWO-WAY / CHOP";
    return { direction: dir, range: hi - lo, open: open0, last: closeN, high: hi, low: lo };
  }

  function buildPlans(soft, fakeout, symbol, analysis) {
    var aDir = soft.lean === "BUY" ? "BUY" : soft.lean === "SELL" ? "SELL" : null;
    var bDir = aDir === "BUY" ? "SELL" : aDir === "SELL" ? "BUY" : null;
    var inv =
      analysis && analysis.sl != null
        ? analysis.sl
        : analysis && soft.lean === "BUY" && analysis.swingLow != null
          ? analysis.swingLow
          : analysis && soft.lean === "SELL" && analysis.swingHigh != null
            ? analysis.swingHigh
            : null;

    return {
      planA: {
        name: "PLAN A · FIRST RIDE",
        direction: aDir || "WAIT FOR SPIKE",
        trigger: aDir
          ? "Optional: 30–60s before print in lean direction · or break of pre-event level with lean"
          : "Do not pre-load · wait for first impulse direction",
        manage: "Scalp first impulse · tight invalidation · do not marry the trade",
        kill:
          fakeout.level === "HIGH"
            ? "Opposite spike / sweep against lean → exit immediately, switch to Plan B watch"
            : "Structure break against entry → flat",
        invalidation: inv
      },
      planB: {
        name: "PLAN B · SECOND RIDE",
        direction: bDir || "OPPOSITE ACCEPTANCE",
        trigger: "Fakeout / failed spike · reclaim · BOS in opposite direction after print",
        manage: "Only after acceptance (hold beyond structure) · size normal or reduced",
        kill: "Re-acceptance of first spike direction",
        invalidation: null
      }
    };
  }

  function actionLine(phase, soft, fakeout) {
    if (phase === "STANDBY") return "Mark the event · reduce new risk · build dual plans";
    if (phase === "PREPARE") return "Prep alerts · define invalidation · risk at half size in window";
    if (phase === "ARM") return "Armed · prefer 30–60s window only if you accept HIGH fakeout risk";
    if (phase === "ENTRY WINDOW") {
      if (soft.lean === "NEUTRAL") return "ENTRY WINDOW · no lean — wait for print direction";
      return "ENTRY WINDOW · soft " + soft.label + " · UNCONFIRMED · fakeout " + fakeout.level;
    }
    if (phase === "FIRST IMPULSE") return "Trade the impulse as a scalp · watch for sweep/fakeout";
    if (phase === "SECOND RIDE WATCH") return "First move may be done · hunt acceptance for second ride";
    if (phase === "POST HARVEST") return "Return to Main Engine setups · harvest window closing";
    return "No harvest action";
  }

  function maybeNotify(phase, plan) {
    if (!plan || !plan.event) return;
    var id = String(plan.event.name || plan.event.event) + "|" + plan.eventTs + "|" + phase;
    try {
      var prev = JSON.parse(localStorage.getItem(NOTIF_KEY) || "{}");
      if (prev[id]) return;
      prev[id] = Date.now();
      var keys = Object.keys(prev);
      if (keys.length > 40) {
        keys.sort(function (a, b) { return prev[a] - prev[b]; });
        keys.slice(0, keys.length - 30).forEach(function (k) { delete prev[k]; });
      }
      localStorage.setItem(NOTIF_KEY, JSON.stringify(prev));
    } catch (e) {}

    var title = "Event Harvest · " + phase;
    var body =
      (plan.event.name || plan.event.event || "Event") +
      " · " +
      (plan.soft && plan.soft.label) +
      " · " +
      (plan.action || "");
    if (global.ApexPWA && typeof global.ApexPWA.maybeNotify === "function") {
      try {
        global.ApexPWA.maybeNotify(
          { symbol: plan.symbol, bias: plan.soft && plan.soft.lean, status: phase, why: [body] },
          "event-harvest"
        );
      } catch (e2) {}
    }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification(title, { body: body, tag: id });
      } catch (e3) {}
    }
  }

  function pickEvent(symbol) {
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var now = Date.now();
    var cands = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var ts = eventTs(e);
      if (!ts || ts < now - 90 * 60000) continue;
      if (ts > now + 72 * 3600000) continue;
      var full = Object.assign({}, e, { name: e.event || e.name, timestamp: ts });
      var cls = classify(full);
      var rel = relevance(symbol, full);
      if ((cls.level === "HIGH" || cls.level === "CRITICAL") && rel.relevance !== "LOW") {
        cands.push({ ev: full, cls: cls, rel: rel, ts: ts });
      }
    }
    cands.sort(function (a, b) { return a.ts - b.ts; });
    return cands[0] || null;
  }

  function buildPlan(opts) {
    opts = opts || {};
    var symbol = opts.symbol || "XAUUSD";
    var analysis = opts.analysis || null;
    var candles = opts.candles || null;
    var price = opts.price != null ? Number(opts.price) : null;
    var picked = opts.event
      ? {
          ev: opts.event,
          cls: classify(opts.event),
          rel: relevance(symbol, opts.event),
          ts: eventTs(opts.event)
        }
      : pickEvent(symbol);

    if (!picked) {
      var empty = {
        ok: false,
        symbol: symbol,
        reason: "No HIGH/CRITICAL event linked for " + symbol + " in the next window.",
        phase: "NO EVENT"
      };
      state.lastPlan = empty;
      return empty;
    }

    var mins = (picked.ts - Date.now()) / 60000;
    var phase = phaseFromMins(mins);
    var soft = softBias(symbol, analysis, candles);
    var fake = fakeoutRisk(picked.cls, mins);
    var plans = buildPlans(soft, fake, symbol, analysis);
    var spike = mins <= 0 ? detectSpike(candles, picked.ts) : null;
    var action = actionLine(phase, soft, fake);

    var plan = {
      ok: true,
      symbol: symbol,
      price: price,
      event: {
        name: picked.ev.name || picked.ev.event,
        currency: picked.ev.currency || picked.ev.country || "USD",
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
      riskNote: "Use reduced size in event window. Not financial advice. No guaranteed direction.",
      disclaimer:
        "Soft bias is UNCONFIRMED. Headline does not equal trade direction. Fakeouts are common."
    };
    state.lastPlan = plan;

    if (phase === "ARM" || phase === "ENTRY WINDOW" || phase === "FIRST IMPULSE") {
      maybeNotify(phase, plan);
    }
    return plan;
  }

  function render(plan, rootId) {
    var root = $(rootId || "event-harvest-root");
    if (!root) return;
    if (!plan || !plan.ok) {
      root.innerHTML =
        '<div class="panel p-4 space-y-2">' +
        '<div class="text-[10px] uppercase tracking-wider font-semibold" style="color:var(--accent)">Event Harvest</div>' +
        '<div class="text-sm text-muted">' +
        (plan && plan.reason ? plan.reason : "Waiting for calendar…") +
        "</div>" +
        '<p class="text-[10px] text-muted">Harvest mode activates on HIGH/CRITICAL USD events relevant to XAUUSD/BTCUSD.</p>' +
        "</div>";
      return;
    }

    var softColor =
      plan.soft.lean === "BUY" ? "var(--buy)" : plan.soft.lean === "SELL" ? "var(--sell)" : "var(--muted)";
    var fakeColor = plan.fakeout.level === "HIGH" ? "var(--warn)" : "var(--muted)";
    var phase = plan.phase;

    function card(title, body, sub) {
      return (
        '<div class="rounded-lg border border-border bg-panel2 p-3">' +
        '<div class="text-[10px] uppercase tracking-wider text-muted mb-1">' +
        title +
        "</div>" +
        '<div class="text-lg font-bold" style="color:' +
        (title.indexOf("BIAS") >= 0 ? softColor : title.indexOf("FAKEOUT") >= 0 ? fakeColor : "inherit") +
        '">' +
        body +
        "</div>" +
        (sub ? '<div class="text-xs text-muted mt-1">' + sub + "</div>" : "") +
        "</div>"
      );
    }

    var when = plan.event.time
      ? new Date(plan.eventTs).toLocaleString(undefined, {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          timeZoneName: "short"
        })
      : "—";

    root.innerHTML =
      '<div class="panel p-4 space-y-3" style="border-color:rgba(239,68,68,.25)">' +
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div><div class="text-[10px] uppercase tracking-wider font-semibold" style="color:#f87171">● Next high-impact harvest</div>' +
      '<div class="text-xl font-bold mt-1">' +
      (plan.event.name || "Event") +
      "</div>" +
      '<div class="text-xs text-muted mt-0.5">' +
      when +
      " · " +
      plan.classification.level +
      " · " +
      plan.relevance.relevance +
      " relevance</div></div>" +
      '<div class="text-right"><div class="text-[10px] text-muted uppercase">Countdown</div>' +
      '<div class="mono text-lg font-semibold" id="eh-countdown">' +
      fmtCountdown(plan.countdownMs) +
      "</div>" +
      '<div class="text-[10px] font-semibold mt-1" style="color:var(--warn)">' +
      phase +
      "</div></div></div>" +
      '<div class="grid sm:grid-cols-2 gap-2">' +
      card("Bias (soft)", plan.soft.label, plan.soft.status + " · conf " + plan.soft.confidence + "/100 · " + plan.soft.usdStory) +
      card("Fakeout risk", plan.fakeout.level, plan.fakeout.note) +
      card("Entry timing", "30–60s before", "Your preferred window · optional · high risk") +
      card(
        "Print stats",
        "A " +
          (plan.event.actual != null ? plan.event.actual : "—") +
          " · F " +
          (plan.event.forecast != null ? plan.event.forecast : "—"),
        "Prev " + (plan.event.previous != null ? plan.event.previous : "—")
      ) +
      "</div>" +
      '<div class="rounded-lg border border-border p-3 text-sm">' +
      '<div class="text-[10px] uppercase text-muted mb-1">Action now</div>' +
      '<div class="font-semibold">' +
      plan.action +
      "</div>" +
      '<div class="text-[10px] text-muted mt-1">' +
      plan.disclaimer +
      "</div></div>" +
      (plan.spike
        ? '<div class="rounded-lg border border-border p-3 text-sm"><div class="text-[10px] uppercase text-muted">Post-print spike</div>' +
          '<div class="font-bold">' +
          plan.spike.direction +
          '</div><div class="text-xs text-muted mono">Range ' +
          (plan.spike.range != null ? plan.spike.range.toFixed(2) : "—") +
          "</div></div>"
        : "") +
      '<div class="grid sm:grid-cols-2 gap-2 text-xs">' +
      '<div class="rounded-lg border border-border p-3 space-y-1">' +
      '<div class="font-semibold" style="color:var(--accent)">' +
      plan.plans.planA.name +
      "</div>" +
      "<div><span class=\"text-muted\">Dir</span> " +
      plan.plans.planA.direction +
      "</div>" +
      "<div><span class=\"text-muted\">Trigger</span> " +
      plan.plans.planA.trigger +
      "</div>" +
      "<div><span class=\"text-muted\">Manage</span> " +
      plan.plans.planA.manage +
      "</div>" +
      "<div><span class=\"text-muted\">Kill</span> " +
      plan.plans.planA.kill +
      "</div></div>" +
      '<div class="rounded-lg border border-border p-3 space-y-1">' +
      '<div class="font-semibold" style="color:var(--warn)">' +
      plan.plans.planB.name +
      "</div>" +
      "<div><span class=\"text-muted\">Dir</span> " +
      plan.plans.planB.direction +
      "</div>" +
      "<div><span class=\"text-muted\">Trigger</span> " +
      plan.plans.planB.trigger +
      "</div>" +
      "<div><span class=\"text-muted\">Manage</span> " +
      plan.plans.planB.manage +
      "</div>" +
      "<div><span class=\"text-muted\">Kill</span> " +
      plan.plans.planB.kill +
      "</div></div></div>" +
      '<div class="text-[10px] text-muted">' +
      (plan.soft.why || [])
        .map(function (w) {
          return "• " + w;
        })
        .join(" ") +
      " · " +
      plan.riskNote +
      "</div></div>";
  }

  function run(opts) {
    var plan = buildPlan(opts || {});
    render(plan, "event-harvest-root");
    render(plan, "event-harvest-inline");
    var cd = $("eh-countdown");
    if (cd && plan && plan.ok) cd.textContent = fmtCountdown(plan.countdownMs);
    return plan;
  }

  function ensureShell() {
    var view = $("view-harvest");
    if (view && !view.getAttribute("data-eh")) {
      view.innerHTML =
        '<div id="event-harvest-root" class="space-y-3"></div>' +
        '<p class="text-[10px] text-muted px-1">Event Harvest uses the live calendar + chart structure. Soft bias is never a guarantee.</p>';
      view.setAttribute("data-eh", "1");
    }
  }

  function boot() {
    ensureShell();
    run({});
    setInterval(function () {
      var term = global.ApexTerminal && global.ApexTerminal.state;
      run({
        symbol: term && term.symbol,
        analysis: term && term.analysis,
        candles: term && term.candles,
        price: term && term.quote && term.quote.price
      });
    }, 5000);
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
