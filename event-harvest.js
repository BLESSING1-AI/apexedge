/**
 * ApexEdge Event Harvest — EVENTS ONLY
 * High-impact economic releases only (CPI, NFP, FOMC, …).
 * Not a general chart signal panel. No direction without a linked event.
 */
(function (global) {
  "use strict";
  var NOTIF_KEY = "ae_event_harvest_notif_v1";
  var state = { lastPlan: null };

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
    if (global.ApexEventIntelligence && global.ApexEventIntelligence.classifyEvent)
      return global.ApexEventIntelligence.classifyEvent(ev);
    var name = String((ev && (ev.name || ev.event)) || "").toUpperCase();
    if (/NFP|NON-?FARM|\bCPI\b|FOMC|CORE PCE|PAYROLL|INTEREST RATE|FED\b|POWELL/.test(name))
      return { level: "CRITICAL", reason: "Major macro", name: name };
    if (/GDP|PPI|RETAIL|JOBLESS|CLAIMS|ISM|PMI|UNEMPLOYMENT/.test(name))
      return { level: "HIGH", reason: "Macro", name: name };
    return { level: "MEDIUM", reason: "Standard", name: name };
  }

  function relevance(symbol, ev) {
    if (global.ApexEventIntelligence && global.ApexEventIntelligence.assetRelevance)
      return global.ApexEventIntelligence.assetRelevance(
        symbol,
        (ev && (ev.currency || ev.country)) || "USD"
      );
    var cur = String((ev && (ev.currency || ev.country)) || "USD").toUpperCase();
    if (/USD|US\b|UNITED STATES/.test(cur)) return { relevance: "HIGH", note: "USD event" };
    return { relevance: "MEDIUM", note: cur || "—" };
  }

  function isUsd(ev) {
    var cur = String((ev && (ev.currency || ev.country)) || "").toUpperCase();
    return !cur || /USD|US\b|UNITED STATES/.test(cur);
  }

  function pipSize(symbol) {
    symbol = String(symbol || "").toUpperCase();
    if (symbol === "XAUUSD") return 0.1;
    if (symbol === "BTCUSD") return 1;
    return 0.0001;
  }

  function dec(symbol) {
    return String(symbol || "").toUpperCase() === "BTCUSD" ? 1 : 2;
  }

  function resolveAtr(analysis, candles) {
    if (analysis) {
      var keys = ["atr", "ATR", "atr14", "atrValue"];
      for (var i = 0; i < keys.length; i++) {
        var v = Number(analysis[keys[i]]);
        if (!isNaN(v) && v > 0) return { atr: v, source: "analysis." + keys[i] };
      }
    }
    if (!candles || candles.length < 8) return null;
    var n = Math.min(14, candles.length - 1);
    var sum = 0, count = 0;
    for (var j = candles.length - n; j < candles.length; j++) {
      var c = candles[j], prev = candles[j - 1] || c;
      if (!c || c.high == null || c.low == null) continue;
      var tr = Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close));
      if (tr > 0) { sum += tr; count++; }
    }
    if (!count) return null;
    return { atr: sum / count, source: "candles" };
  }

  function expectedMove(symbol, analysis, candles, cls, phase) {
    var atrInfo = resolveAtr(analysis, candles);
    if (!atrInfo) return { ok: false, label: "—", note: "Need OHLC near event for ATR" };
    var atr = atrInfo.atr;
    var level = (cls && cls.level) || "HIGH";
    var loMul = level === "CRITICAL" ? 1.5 : 1.0;
    var hiMul = level === "CRITICAL" ? 3.5 : 2.2;
    if (phase === "ARM" || phase === "ENTRY WINDOW" || phase === "FIRST IMPULSE") {
      loMul *= 1.1;
      hiMul *= 1.15;
    }
    var loPts = atr * loMul, hiPts = atr * hiMul;
    var ps = pipSize(symbol);
    var d = dec(symbol);
    return {
      ok: true,
      atr: atr,
      label: Math.round(loPts / ps) + "–" + Math.round(hiPts / ps) + " pips",
      labelPts: loPts.toFixed(d) + "–" + hiPts.toFixed(d) + " pts",
      loPts: loPts,
      hiPts: hiPts,
      note: "ATR estimate for this event — not a guarantee"
    };
  }

  function structureContext(analysis) {
    if (!analysis) {
      return { lean: null, label: "—", confidence: 0, evidence: ["Open Terminal for structure context"] };
    }
    var bias = String(analysis.bias || "NEUTRAL").toUpperCase();
    var score = Number(analysis.score);
    if (isNaN(score)) score = 0;
    var evidence = [];
    if (analysis.structure) evidence.push("Structure: " + analysis.structure);
    if (analysis.liquidity) evidence.push("Liquidity: " + analysis.liquidity);
    if (analysis.momentum) evidence.push("Displacement: " + analysis.momentum);
    if (analysis.regime) evidence.push("Regime: " + analysis.regime);
    if (score) evidence.push("PA score: " + score + "/100");
    if (bias !== "BUY" && bias !== "SELL") {
      return { lean: null, label: "NO CLEAR LEAN", confidence: score, evidence: evidence };
    }
    return {
      lean: bias,
      label: bias,
      confidence: Math.min(95, Math.max(score, 20)),
      evidence: evidence,
      entry: analysis.entry,
      sl: analysis.sl,
      tp1: analysis.tp1,
      tp2: analysis.tp2
    };
  }

  function phaseFromMins(mins) {
    if (mins == null) return "NO EVENT";
    if (mins > 60) return "STANDBY";
    if (mins > 5) return "PREPARE";
    if (mins > 1) return "ARM";
    if (mins > 0) return "ENTRY WINDOW";
    if (mins > -3) return "FIRST IMPULSE";
    if (mins > -20) return "SECOND RIDE WATCH";
    if (mins > -60) return "POST HARVEST";
    return "SESSION";
  }

  function fakeoutRisk(cls) {
    if (!cls) return { level: "—", note: "No event" };
    if (cls.level === "CRITICAL")
      return { level: "HIGH", note: "NFP/CPI/FOMC often spike then reverse — dual-leg only" };
    return { level: "MEDIUM", note: "Volatility can expand either side of the print" };
  }

  function detectImpulse(candles, releaseTs, price) {
    if (!candles || candles.length < 3 || !releaseTs) {
      return { dir: null, label: "WAITING FOR PRINT", note: "Need post-release candles", strength: 0 };
    }
    var relSec = Math.floor(releaseTs / 1000);
    var pre = null, postBars = [];
    for (var i = 0; i < candles.length; i++) {
      var t = Number(candles[i].time);
      if (t <= relSec) pre = candles[i];
      if (t >= relSec - 60 && t <= relSec + 900) postBars.push(candles[i]);
    }
    if (!pre && candles.length) pre = candles[Math.max(0, candles.length - 6)];
    if (!postBars.length) postBars = candles.slice(-4);
    var openRef = pre ? Number(pre.close) : Number(postBars[0].open);
    var hi = -Infinity, lo = Infinity, last = openRef;
    for (var j = 0; j < postBars.length; j++) {
      if (postBars[j].high > hi) hi = postBars[j].high;
      if (postBars[j].low < lo) lo = postBars[j].low;
      last = Number(postBars[j].close);
    }
    if (price != null && !isNaN(Number(price))) last = Number(price);
    var up = hi - openRef, dn = openRef - lo, net = last - openRef;
    var dir = null;
    if (Math.abs(net) < (up + dn) * 0.05) dir = null;
    else if (net > 0 && up >= dn * 0.7) dir = "BUY";
    else if (net < 0 && dn >= up * 0.7) dir = "SELL";
    else if (up > dn * 1.2) dir = "BUY";
    else if (dn > up * 1.2) dir = "SELL";
    return {
      dir: dir,
      label: dir === "BUY" ? "SPIKE UP" : dir === "SELL" ? "SPIKE DOWN" : "TWO-WAY / CHOP",
      note: "Release ref " + openRef.toFixed(2) + " → " + last.toFixed(2),
      strength: Math.max(up, dn),
      openRef: openRef,
      last: last,
      hi: hi,
      lo: lo
    };
  }

  function dualLegPlaybook(phase, ctx, impulse, move, cls) {
    var lean = ctx && ctx.lean;
    var opp = lean === "BUY" ? "SELL" : lean === "SELL" ? "BUY" : null;
    var critical = cls && cls.level === "CRITICAL";
    var leg1Dir = null, leg2Dir = lean;

    if (phase === "FIRST IMPULSE") {
      leg1Dir = impulse && impulse.dir ? impulse.dir : null;
      if (leg1Dir && lean && leg1Dir !== lean) leg2Dir = lean;
      else if (leg1Dir && lean && leg1Dir === lean) leg2Dir = opp;
      else leg2Dir = lean;
    } else if (phase === "SECOND RIDE WATCH" || phase === "POST HARVEST") {
      leg1Dir = impulse && impulse.dir ? impulse.dir : null;
      if (leg1Dir && lean && leg1Dir !== lean) leg2Dir = lean;
      else if (leg1Dir) leg2Dir = leg1Dir === "BUY" ? "SELL" : "BUY";
      else leg2Dir = lean;
    } else {
      leg1Dir = null;
      leg2Dir = lean;
    }

    var headline = "";
    if (phase === "FIRST IMPULSE") {
      headline = leg1Dir
        ? "LEG 1 LIVE: " + leg1Dir + " · prepare LEG 2 " + (leg2Dir || "structure")
        : "LEG 1: waiting for clear spike from the print";
    } else if (phase === "SECOND RIDE WATCH" || phase === "POST HARVEST") {
      headline = leg2Dir
        ? "LEG 2 FOCUS: " + leg2Dir + (leg1Dir ? " after " + leg1Dir + " spike" : "")
        : "LEG 2: wait for acceptance after the event";
    } else if (phase === "ENTRY WINDOW" || phase === "ARM") {
      headline = lean
        ? "Event lean " + lean + " · LEG 1 = first spike · LEG 2 often " + (opp || "fade")
        : "Event armed · trade the print reaction (Leg 1), then structure (Leg 2)";
    } else {
      headline = lean
        ? "Pre-event context " + lean + " · harvest arms near release only"
        : "Stand by for event · dual-leg arms in final minutes";
    }

    return {
      critical: !!critical,
      lean: lean,
      leg1: {
        name: "LEG 1 · FIRST IMPULSE",
        direction: leg1Dir || "PRINT DECIDES",
        label: leg1Dir ? (leg1Dir === "BUY" ? "BUY the spike" : "SELL the spike") : "Trade first print impulse",
        timing: "Release → ~1–3 minutes",
        manage: "Scalp only · tight trail · do not marry the spike",
        kill: "Spike stalls / reclaim of release open → flatten for Leg 2"
      },
      leg2: {
        name: "LEG 2 · SECOND RIDE",
        direction: leg2Dir || "WAIT STRUCTURE",
        label: leg2Dir ? (leg2Dir === "BUY" ? "BUY second ride" : "SELL second ride") : "Wait acceptance",
        timing: "After first impulse · often into next H1",
        manage: move && move.ok ? "Target band ~" + move.label + " if structure confirms" : "Size down · wait acceptance",
        kill: "Opposite displacement or structural invalidation"
      },
      headline: headline,
      note: critical
        ? "CRITICAL event — spike often fades. Context lean is not always Leg 1."
        : "Event-only: impulse then continuation/fade."
    };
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
      if ((symbol === "XAUUSD" || symbol === "BTCUSD") && a.usd !== b.usd) return a.usd ? -1 : 1;
      return a.ts - b.ts;
    });
    return cands[0] || null;
  }

  function actionLine(phase, dual, move, impulse, noEvent) {
    if (noEvent) return "NO HIGH-IMPACT EVENT — Harvest is idle (events only)";
    if (dual && dual.headline) return dual.headline + (move && move.ok ? " · ~" + move.label : "");
    if (phase === "FIRST IMPULSE" && impulse && impulse.dir)
      return "LEG 1: " + impulse.dir + " · " + impulse.label;
    if (phase === "ENTRY WINDOW" || phase === "ARM")
      return "EVENT WINDOW — trade the print, not a random chart signal";
    return phase + " — waiting for release";
  }

  function maybeLock(plan) {
    if (global.ApexHarvestLock && global.ApexHarvestLock.apply) return global.ApexHarvestLock.apply(plan);
    return plan;
  }

  function buildPlan(opts) {
    opts = opts || {};
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var symbol = opts.symbol || (term && term.symbol) || "XAUUSD";
    if (symbol !== "XAUUSD" && symbol !== "BTCUSD") symbol = "XAUUSD";
    var analysis = opts.analysis || (term && term.analysis) || null;
    var candles = opts.candles || (term && term.candles) || null;
    var price = opts.price != null ? Number(opts.price) : term && term.quote && term.quote.price;
    var ctx = structureContext(analysis);

    var picked = opts.event
      ? {
          ev: opts.event,
          cls: classify(opts.event),
          rel: relevance(symbol, opts.event),
          ts: eventTs(opts.event)
        }
      : pickEvent(symbol);

    if (!picked || !picked.ts) {
      var idle = {
        ok: true,
        noEvent: true,
        eventOnly: true,
        symbol: symbol,
        price: price,
        event: null,
        eventTs: 0,
        classification: null,
        phase: "NO EVENT",
        countdownMs: null,
        soft: { direction: "WAIT", label: "—", lean: null, confidence: 0, status: "IDLE", evidence: ctx.evidence || [] },
        context: ctx,
        expectedMove: { ok: false, label: "—", note: "No event linked" },
        fakeout: { level: "—", note: "Harvest only runs around HIGH/CRITICAL releases" },
        impulse: null,
        dual: null,
        action: "NO HIGH-IMPACT EVENT — Harvest is idle (events only)",
        plans: {
          planA: { name: "LEG 1", direction: "—", trigger: "Waiting for event", manage: "—", kill: "—" },
          planB: { name: "LEG 2", direction: "—", trigger: "Waiting for event", manage: "—", kill: "—" }
        },
        disclaimer: "Event Harvest is for economic releases only. Use Terminal for non-event price action."
      };
      state.lastPlan = idle;
      return maybeLock(idle);
    }

    var mins = (picked.ts - Date.now()) / 60000;
    var phase = phaseFromMins(mins);
    var fake = fakeoutRisk(picked.cls);
    var move = expectedMove(symbol, analysis, candles, picked.cls, phase);
    var impulse = null;
    if (mins <= 0) impulse = detectImpulse(candles, picked.ts, price);
    var dual = dualLegPlaybook(phase, ctx, impulse, move, picked.cls);

    var plan = {
      ok: true,
      noEvent: false,
      eventOnly: true,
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
      soft: {
        direction: ctx.lean || "WAIT",
        label: ctx.lean || "—",
        lean: ctx.lean,
        confidence: ctx.confidence,
        status: "EVENT CONTEXT",
        evidence: ctx.evidence || []
      },
      context: ctx,
      expectedMove: move,
      fakeout: fake,
      impulse: impulse,
      dual: dual,
      plans: {
        planA: {
          name: dual.leg1.name,
          direction: dual.leg1.direction,
          trigger: dual.leg1.label + " · " + dual.leg1.timing,
          manage: dual.leg1.manage,
          kill: dual.leg1.kill
        },
        planB: {
          name: dual.leg2.name,
          direction: dual.leg2.direction,
          trigger: dual.leg2.label + " · " + dual.leg2.timing,
          manage: dual.leg2.manage,
          kill: dual.leg2.kill
        }
      },
      action: actionLine(phase, dual, move, impulse, false),
      disclaimer: "Event Harvest only. Leg 1 = print impulse. Leg 2 = post-event structure. Not a guarantee."
    };
    state.lastPlan = plan;
    return maybeLock(plan);
  }

  function render(plan, rootId) {
    var root = $(rootId || "event-harvest-root");
    if (!root) return;
    if (!plan) {
      root.innerHTML =
        '<div class="panel p-4"><div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div><p class="text-sm text-muted mt-2">Loading…</p></div>';
      return;
    }

    if (plan.noEvent) {
      root.innerHTML =
        '<div class="panel p-4 space-y-2">' +
        '<div class="flex items-center justify-between gap-2">' +
        '<div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div>' +
        '<div class="text-[10px] text-muted">EVENTS ONLY</div></div>' +
        '<div class="text-lg font-bold">NO HIGH-IMPACT EVENT</div>' +
        '<p class="text-sm text-muted">Harvest arms only for HIGH / CRITICAL releases (CPI, NFP, FOMC, …) linked to ' +
        (plan.symbol || "XAUUSD") +
        ".</p>' +
        '<p class="text-xs text-muted">Non-event setups belong on <strong>Terminal</strong> (price action), not here.</p>' +
        '<p class="text-[11px] text-muted">' +
        (plan.disclaimer || "") +
        "</p></div>";
      return;
    }

    var soft = plan.soft || {};
    var move = plan.expectedMove || { ok: false, label: "—", note: "" };
    var dual = plan.dual;
    var dirColor =
      soft.direction === "BUY" ? "var(--buy)" : soft.direction === "SELL" ? "var(--sell)" : "var(--muted)";
    var ev = plan.event || {};
    var cls = plan.classification || {};
    var cd = fmtCountdown(plan.countdownMs);

    var legsHtml = "";
    if (dual) {
      legsHtml =
        '<div class="grid sm:grid-cols-2 gap-2 mt-2">' +
        '<div class="rounded border border-border p-2 text-xs">' +
        '<div class="kpi">' + dual.leg1.name + "</div>" +
        '<div class="font-semibold mt-1">' + dual.leg1.direction + "</div>" +
        '<div class="text-muted mt-1">' + dual.leg1.label + "</div>" +
        '<div class="text-muted mt-1">' + dual.leg1.timing + "</div>" +
        '<div class="mt-1">' + dual.leg1.manage + "</div>" +
        '<div class="text-muted mt-1">Kill: ' + dual.leg1.kill + "</div></div>" +
        '<div class="rounded border border-border p-2 text-xs">' +
        '<div class="kpi">' + dual.leg2.name + "</div>" +
        '<div class="font-semibold mt-1">' + dual.leg2.direction + "</div>" +
        '<div class="text-muted mt-1">' + dual.leg2.label + "</div>" +
        '<div class="text-muted mt-1">' + dual.leg2.timing + "</div>" +
        '<div class="mt-1">' + dual.leg2.manage + "</div>" +
        '<div class="text-muted mt-1">Kill: ' + dual.leg2.kill + "</div></div></div>";
    }

    var impulseHtml = "";
    if (plan.impulse) {
      impulseHtml =
        '<div class="text-xs mt-2"><span class="kpi">Print reaction</span> ' +
        (plan.impulse.label || "—") +
        " · " +
        (plan.impulse.note || "") +
        "</div>";
    }

    root.innerHTML =
      '<div class="panel p-4 space-y-2">' +
      '<div class="flex items-center justify-between gap-2">' +
      '<div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div>' +
      '<div class="text-[10px] text-muted">EVENTS ONLY · ' +
      (cls.level || "—") +
      "</div></div>" +
      '<div class="text-sm font-semibold">' +
      (ev.name || "Event") +
      " · " +
      (ev.currency || "USD") +
      "</div>" +
      '<div class="flex flex-wrap gap-3 text-xs">' +
      "<div><span class=\"kpi\">Phase</span> <span class=\"font-semibold\">" +
      (plan.phase || "—") +
      "</span></div>" +
      "<div><span class=\"kpi\">Countdown</span> <span class=\"mono font-semibold\">" +
      cd +
      "</span></div>" +
      "<div><span class=\"kpi\">Context lean</span> <span class=\"font-semibold\" style=\"color:" +
      dirColor +
      '\">' +
      (soft.label || "—") +
      "</span></div>" +
      "<div><span class=\"kpi\">Expected</span> <span class=\"mono\">" +
      (move.label || "—") +
      "</span></div></div>" +
      '<div class="text-sm font-semibold mt-1">' +
      (plan.action || "") +
      "</div>" +
      legsHtml +
      impulseHtml +
      '<div class="text-[11px] text-muted mt-2">Actual ' +
      (ev.actual != null ? ev.actual : "—") +
      " · Fcst " +
      (ev.forecast != null ? ev.forecast : "—") +
      " · Prev " +
      (ev.previous != null ? ev.previous : "—") +
      "</div>" +
      '<div class="text-[11px] text-muted">' +
      (plan.disclaimer || "") +
      "</div></div>";
  }

  function maybeNotify(plan) {
    if (!plan || plan.noEvent) return;
    if (plan.phase !== "ARM" && plan.phase !== "ENTRY WINDOW" && plan.phase !== "FIRST IMPULSE") return;
    try {
      var key = NOTIF_KEY + "_" + (plan.eventTs || 0) + "_" + (plan.phase || "");
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
      if (global.ApexPWA && global.ApexPWA.notify) {
        global.ApexPWA.notify("Event Harvest", plan.action || plan.phase);
      }
    } catch (e) {}
  }

  function run(opts) {
    var plan = buildPlan(opts || {});
    render(plan, "event-harvest-root");
    var inline = $("event-harvest-inline");
    if (inline) {
      if (plan.noEvent) {
        inline.innerHTML = "";
        inline.classList.add("hidden");
      } else {
        inline.classList.remove("hidden");
        render(plan, "event-harvest-inline");
      }
    }
    maybeNotify(plan);
    return plan;
  }

  global.ApexEventHarvest = {
    run: run,
    buildPlan: buildPlan,
    getState: function () {
      return state;
    },
    render: render
  };
})(typeof window !== "undefined" ? window : this);
