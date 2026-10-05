/**
 * ApexEdge Event Harvest
 * Dual-leg event scalping: FIRST IMPULSE + SECOND RIDE.
 * Direction locks once set so it does not flip mid-trade.
 */
(function (global) {
  "use strict";
  var NOTIF_KEY = "ae_event_harvest_notif_v1";
  var state = { lastPlan: null };
  /* Harvest direction lock — do not flip mid-trade */
  var HARVEST_LOCKS = {};
  var HLOCK_CFG = {
    minHoldMs: 2 * 60 * 1000,
    maxHoldMs: 40 * 60 * 1000
  };

  function hLockKey(symbol, eventTs) {
    return String(symbol || "XAUUSD") + "|" + String(eventTs || 0);
  }

  function $(id) {
    return document.getElementById(id);
  }

  function applyHarvestLock(plan) {
    if (!plan || plan.noEvent) {
      if (plan) {
        plan.lockState = "OPEN";
        plan.lockNote = "No event";
      }
      return plan;
    }
    var key = hLockKey(plan.symbol, plan.eventTs);
    var now = Date.now();
    var prev = HARVEST_LOCKS[key] || null;
    var price = plan.price != null ? Number(plan.price) : null;
    var soft = plan.soft || {};
    var dual = plan.dual;
    var impulse = plan.impulse;

    if (prev && now - prev.lockedAt > HLOCK_CFG.maxHoldMs) {
      delete HARVEST_LOCKS[key];
      prev = null;
    }

    if (prev && price != null && isFinite(price) && prev.sl != null) {
      if (prev.lean === "BUY" && price <= prev.sl) {
        delete HARVEST_LOCKS[key];
        prev = null;
        plan.lockState = "INVALIDATED";
        plan.lockNote = "Stopped out — lock cleared";
      } else if (prev.lean === "SELL" && price >= prev.sl) {
        delete HARVEST_LOCKS[key];
        prev = null;
        plan.lockState = "INVALIDATED";
        plan.lockNote = "Stopped out — lock cleared";
      }
    }

    var lean = soft.direction === "BUY" || soft.direction === "SELL" ? soft.direction : null;
    var leg1 = dual && dual.leg1 ? dual.leg1.direction : null;
    var leg2 = dual && dual.leg2 ? dual.leg2.direction : null;
    var impulseDir = impulse && impulse.dir ? impulse.dir : null;
    if (leg1 && String(leg1).indexOf("EITHER") >= 0) leg1 = null;
    if (leg2 && String(leg2).indexOf("WAIT") >= 0) leg2 = null;

    var activePhase =
      plan.phase === "ARM" ||
      plan.phase === "ENTRY WINDOW" ||
      plan.phase === "FIRST IMPULSE" ||
      plan.phase === "SECOND RIDE WATCH" ||
      plan.phase === "POST HARVEST";

    if (!prev) {
      if ((lean || impulseDir) && activePhase) {
        HARVEST_LOCKS[key] = {
          lean: lean || impulseDir,
          leg1: impulseDir || leg1 || null,
          leg2: leg2 || null,
          sl: soft.sl != null ? soft.sl : null,
          lockedAt: now,
          phaseAtLock: plan.phase,
          eventName: plan.event && plan.event.name
        };
        prev = HARVEST_LOCKS[key];
        plan.lockState = "LOCKED";
        plan.lockNote = "Harvest locked " + prev.lean + " — holds until SL or event ends";
      } else {
        plan.lockState = "OPEN";
        plan.lockNote = lean ? "Lean live — locks in ARM / ENTRY WINDOW" : "Waiting for BUY/SELL";
        return plan;
      }
    } else {
      if (lean && lean === prev.lean) {
        if (soft.sl != null) prev.sl = soft.sl;
      }
      if (impulseDir && !prev.leg1) prev.leg1 = impulseDir;
      if (leg2 && (leg2 === "BUY" || leg2 === "SELL") && !prev.leg2) prev.leg2 = leg2;

      plan.lockState = "LOCKED";
      plan.lockNote =
        "LOCKED " +
        prev.lean +
        (prev.leg1 ? " · L1 " + prev.leg1 : "") +
        (prev.leg2 ? " · L2 " + prev.leg2 : "") +
        " · " +
        Math.round((now - prev.lockedAt) / 1000) +
        "s";
    }

    if (prev.lean === "BUY" || prev.lean === "SELL") {
      soft.direction = prev.lean;
      soft.lean = prev.lean;
      soft.label =
        prev.lean === "BUY"
          ? plan.symbol === "XAUUSD"
            ? "BUY GOLD"
            : plan.symbol === "WTIUSD"
              ? "BUY OIL"
              : "BUY"
          : plan.symbol === "XAUUSD"
            ? "SELL GOLD"
            : plan.symbol === "WTIUSD"
              ? "SELL OIL"
              : "SELL";
      soft.status = "LOCKED FROM ANALYSIS";
      if (soft.evidence && soft.evidence.indexOf("HARVEST LOCK") < 0)
        soft.evidence = ["HARVEST LOCK — direction held"].concat(soft.evidence || []);
    }
    plan.soft = soft;

    if (dual) {
      if (prev.leg1 === "BUY" || prev.leg1 === "SELL") {
        dual.leg1.direction = prev.leg1;
        dual.leg1.label = prev.leg1 === "BUY" ? "BUY the spike (LOCKED)" : "SELL the spike (LOCKED)";
      }
      if (prev.leg2 === "BUY" || prev.leg2 === "SELL") {
        dual.leg2.direction = prev.leg2;
        dual.leg2.label = prev.leg2 === "BUY" ? "BUY second ride (LOCKED)" : "SELL second ride (LOCKED)";
      }
      if (prev.lean) dual.lean = prev.lean;
      dual.headline =
        (plan.phase === "FIRST IMPULSE"
          ? "LEG 1 LOCKED: " + (prev.leg1 || prev.lean)
          : plan.phase === "SECOND RIDE WATCH" || plan.phase === "POST HARVEST"
            ? "LEG 2 LOCKED: " + (prev.leg2 || prev.lean)
            : "LEAN LOCKED: " + prev.lean) + " · do not flip mid-trade";
      plan.dual = dual;
      if (plan.plans) {
        plan.plans.planA.direction = dual.leg1.direction;
        plan.plans.planA.trigger = dual.leg1.label + " · " + dual.leg1.timing;
        plan.plans.planB.direction = dual.leg2.direction;
        plan.plans.planB.trigger = dual.leg2.label + " · " + dual.leg2.timing;
      }
    }

    if (impulse && prev.leg1) {
      impulse.dir = prev.leg1;
      impulse.label = prev.leg1 === "BUY" ? "SPIKE UP (LOCKED)" : "SPIKE DOWN (LOCKED)";
      plan.impulse = impulse;
    }

    var move = plan.expectedMove;
    var moveBit = move && move.ok ? " · ~" + move.label : "";
    if (plan.phase === "FIRST IMPULSE" && prev.leg1) {
      plan.action = "LOCKED LEG 1: " + prev.leg1 + " · scalp impulse" + moveBit;
    } else if (
      (plan.phase === "SECOND RIDE WATCH" || plan.phase === "POST HARVEST") &&
      (prev.leg2 || prev.lean)
    ) {
      plan.action = "LOCKED LEG 2: " + (prev.leg2 || prev.lean) + moveBit;
    } else if (prev.lean) {
      plan.action = "LOCKED: " + soft.label + " · " + plan.phase + moveBit;
    }

    HARVEST_LOCKS[key] = prev;
    return plan;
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
    if (/NFP|NON-?FARM|\bCPI\b|FOMC|CORE PCE|PAYROLL/.test(name))
      return { level: "CRITICAL", reason: "Major macro", name: name };
    return { level: "HIGH", reason: "Elevated", name: name };
  }

  function relevance(symbol, ev) {
    if (global.ApexEventIntelligence && global.ApexEventIntelligence.assetRelevance)
      return global.ApexEventIntelligence.assetRelevance(
        symbol,
        (ev && (ev.currency || ev.country)) || "USD"
      );
    return { relevance: "HIGH", note: "" };
  }

  function isUsd(ev) {
    var cur = String((ev && (ev.currency || ev.country)) || "").toUpperCase();
    return !cur || /USD|US\b|UNITED STATES/.test(cur);
  }

  function pipSize(symbol) {
    symbol = String(symbol || "").toUpperCase();
    if (symbol === "XAUUSD") return 0.1;
    if (symbol === "BTCUSD") return 1;
    if (symbol === "WTIUSD") return 0.01;
    return 0.0001;
  }

  function dec(symbol) {
    symbol = String(symbol || "").toUpperCase();
    if (symbol === "BTCUSD") return 1;
    if (symbol === "WTIUSD") return 2;
    return 2;
  }

  function resolveAtr(analysis, candles) {
    if (analysis) {
      var keys = ["atr", "ATR", "atr14", "atrValue", "volatility"];
      for (var i = 0; i < keys.length; i++) {
        var v = Number(analysis[keys[i]]);
        if (!isNaN(v) && v > 0) return { atr: v, source: "analysis." + keys[i] };
      }
    }
    if (!candles || candles.length < 8) return null;
    var n = Math.min(14, candles.length - 1);
    var sum = 0,
      count = 0;
    for (var j = candles.length - n; j < candles.length; j++) {
      var c = candles[j];
      var prev = candles[j - 1] || c;
      if (!c || c.high == null || c.low == null) continue;
      var tr = Math.max(
        c.high - c.low,
        Math.abs(c.high - prev.close),
        Math.abs(c.low - prev.close)
      );
      if (tr > 0) {
        sum += tr;
        count++;
      }
    }
    if (!count) return null;
    return { atr: sum / count, source: "candles TR avg " + count };
  }

  function expectedMove(symbol, analysis, candles, cls, phase) {
    var atrInfo = resolveAtr(analysis, candles);
    if (!atrInfo) return { ok: false, label: "—", note: "Need Terminal OHLC for ATR" };
    var atr = atrInfo.atr;
    var level = (cls && cls.level) || "HIGH";
    var loMul = level === "CRITICAL" ? 1.5 : 1.0;
    var hiMul = level === "CRITICAL" ? 3.5 : 2.2;
    if (phase === "ARM" || phase === "ENTRY WINDOW" || phase === "FIRST IMPULSE") {
      loMul *= 1.1;
      hiMul *= 1.15;
    }
    var loPts = atr * loMul,
      hiPts = atr * hiMul;
    var ps = pipSize(symbol);
    var d = dec(symbol);
    return {
      ok: true,
      atr: atr,
      label: Math.round(loPts / ps) + "–" + Math.round(hiPts / ps) + " pips",
      labelPts: loPts.toFixed(d) + "–" + hiPts.toFixed(d) + " pts",
      loPts: loPts,
      hiPts: hiPts,
      note: "Live ATR " + atr.toFixed(d) + " x " + level + " — estimate, not a guarantee"
    };
  }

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
        evidence: []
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
    if (score) evidence.push("Score: " + score + "/100");
    if (status) evidence.push("Status: " + status);

    if (bias !== "BUY" && bias !== "SELL") {
      return {
        lean: "NEUTRAL",
        direction: "WAIT",
        label: "WAIT",
        confidence: score,
        status: "No BUY/SELL yet",
        tradeStatus: status || "—",
        evidence: evidence
      };
    }
    var conf = Math.min(95, Math.max(score, 20));
    var label =
      bias === "BUY"
        ? symbol === "XAUUSD"
          ? "BUY GOLD"
          : symbol === "WTIUSD"
            ? "BUY OIL"
            : "BUY"
        : symbol === "XAUUSD"
          ? "SELL GOLD"
          : symbol === "WTIUSD"
            ? "SELL OIL"
            : "SELL";
    return {
      lean: bias,
      direction: bias,
      label: label,
      confidence: conf,
      status: "FROM CHART ANALYSIS",
      tradeStatus: /NO TRADE/i.test(status) ? "NO TRADE YET (direction only)" : status || "—",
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
    if (!cls) return { level: "MEDIUM", note: "—" };
    if (cls.level === "CRITICAL")
      return {
        level: "HIGH",
        note: "NFP/CPI/FOMC often spike one way then reverse — plan both legs"
      };
    return { level: "MEDIUM", note: "Volatility may expand either side" };
  }

  function detectImpulse(candles, releaseTs, price) {
    if (!candles || candles.length < 3 || !releaseTs) {
      return { dir: null, label: "WAITING FOR PRINT", note: "Need post-release candles", strength: 0 };
    }
    var relSec = Math.floor(releaseTs / 1000);
    var pre = null,
      postBars = [];
    for (var i = 0; i < candles.length; i++) {
      var t = Number(candles[i].time);
      if (t <= relSec) pre = candles[i];
      if (t >= relSec - 60 && t <= relSec + 900) postBars.push(candles[i]);
    }
    if (!pre && candles.length) pre = candles[Math.max(0, candles.length - 6)];
    if (!postBars.length) postBars = candles.slice(-4);
    var openRef = pre ? Number(pre.close) : Number(postBars[0].open);
    var hi = -Infinity,
      lo = Infinity,
      last = openRef;
    for (var j = 0; j < postBars.length; j++) {
      if (postBars[j].high > hi) hi = postBars[j].high;
      if (postBars[j].low < lo) lo = postBars[j].low;
      last = Number(postBars[j].close);
    }
    if (price != null && !isNaN(Number(price))) last = Number(price);
    var up = hi - openRef;
    var dn = openRef - lo;
    var net = last - openRef;
    var dir = null;
    if (Math.abs(net) < (up + dn) * 0.05) dir = null;
    else if (net > 0 && up >= dn * 0.7) dir = "BUY";
    else if (net < 0 && dn >= up * 0.7) dir = "SELL";
    else if (up > dn * 1.2) dir = "BUY";
    else if (dn > up * 1.2) dir = "SELL";
    var strength = Math.max(up, dn);
    return {
      dir: dir,
      label: dir === "BUY" ? "SPIKE UP" : dir === "SELL" ? "SPIKE DOWN" : "TWO-WAY / CHOP",
      note:
        "From release ref " +
        openRef.toFixed(2) +
        " → last " +
        last.toFixed(2) +
        " · high " +
        hi.toFixed(2) +
        " · low " +
        lo.toFixed(2),
      strength: strength,
      openRef: openRef,
      last: last,
      hi: hi,
      lo: lo
    };
  }

  function dualLegPlaybook(phase, soft, impulse, fake, move, cls) {
    var lean = soft.direction === "BUY" || soft.direction === "SELL" ? soft.direction : null;
    var opp = lean === "BUY" ? "SELL" : lean === "SELL" ? "BUY" : null;
    var critical = cls && cls.level === "CRITICAL";
    var leg1Dir = null;
    var leg2Dir = lean;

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

    var leg1Label = leg1Dir
      ? leg1Dir === "BUY"
        ? "BUY the spike"
        : "SELL the spike"
      : critical
        ? "Trade the FIRST print impulse (either side)"
        : "First impulse";
    var leg2Label = leg2Dir
      ? leg2Dir === "BUY"
        ? "BUY second ride"
        : "SELL second ride"
      : "Wait for acceptance / H1 direction";

    var headline = "";
    if (phase === "FIRST IMPULSE") {
      headline = leg1Dir
        ? "LEG 1 LIVE: " + leg1Dir + " · then prepare LEG 2 " + (leg2Dir || "fade")
        : "LEG 1: waiting for clear spike direction";
    } else if (phase === "SECOND RIDE WATCH" || phase === "POST HARVEST") {
      headline = leg2Dir
        ? "LEG 2 FOCUS: " + leg2Dir + (leg1Dir ? " after " + leg1Dir + " spike" : "")
        : "LEG 2: watch acceptance / H1 open";
    } else if (phase === "ENTRY WINDOW" || phase === "ARM") {
      headline = lean
        ? "LEAN " + lean + " · LEG 1 = first spike · LEG 2 often " + (opp || "fade")
        : "No lean yet · scalp LEG 1 then LEG 2";
    } else {
      headline = lean
        ? "Pre-event lean " + lean + " · spike first, structure second"
        : "Build lean on Terminal · dual-leg arms near release";
    }

    return {
      critical: !!critical,
      lean: lean,
      leg1: {
        name: "LEG 1 · FIRST IMPULSE",
        direction: leg1Dir || "EITHER (print decides)",
        label: leg1Label,
        timing: "Release → ~1–3 minutes",
        manage: "Scalp only · tight trail · do not marry the spike",
        kill: "Spike stalls / reclaim of release open → flatten for Leg 2"
      },
      leg2: {
        name: "LEG 2 · SECOND RIDE",
        direction: leg2Dir || "WAIT STRUCTURE",
        label: leg2Label,
        timing: "After first impulse done · often into/after next H1 open",
        manage: move && move.ok ? "Target band ~" + move.label + " if structure confirms" : "Size down · wait acceptance",
        kill: "New opposite displacement · or invalidation from Terminal"
      },
      headline: headline,
      note: critical
        ? "CRITICAL events often spike then fade. Lean is not always Leg 1."
        : "Dual plan: impulse then continuation/fade."
    };
  }

  function pickEvent(symbol) {
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var now = Date.now(),
      cands = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i],
        ts = eventTs(e);
      if (!ts || ts < now - 90 * 60000 || ts > now + 72 * 3600000) continue;
      var full = Object.assign({}, e, { name: e.event || e.name, timestamp: ts });
      var cls = classify(full),
        rel = relevance(symbol, full);
      if ((cls.level === "HIGH" || cls.level === "CRITICAL") && rel.relevance !== "LOW")
        cands.push({ ev: full, cls: cls, rel: rel, ts: ts, usd: isUsd(full) });
    }
    cands.sort(function (a, b) {
      if ((symbol === "XAUUSD" || symbol === "BTCUSD" || symbol === "WTIUSD") && a.usd !== b.usd)
        return a.usd ? -1 : 1;
      return a.ts - b.ts;
    });
    return cands[0] || null;
  }

  function actionLine(phase, soft, fakeout, move, dual, impulse) {
    if (dual && dual.headline) return dual.headline + (move && move.ok ? " · ~" + move.label : "");
    var name = soft.label;
    var moveBit = move && move.ok ? " · expected " + move.label : "";
    if (soft.direction === "BUY" || soft.direction === "SELL") {
      if (phase === "ENTRY WINDOW")
        return "NOW: " + name + " · final seconds · fakeout " + (fakeout && fakeout.level) + moveBit;
      if (phase === "ARM") return "ARM: " + name + " · under 5m" + moveBit;
      if (phase === "FIRST IMPULSE")
        return impulse && impulse.dir
          ? "LEG 1: " + impulse.dir + " spike · " + impulse.label + moveBit
          : "NOW: " + name + " · ride impulse" + moveBit;
      return "DIRECTION: " + name + " · " + phase + moveBit;
    }
    if (phase === "ENTRY WINDOW" || phase === "ARM")
      return "FINAL MINUTES — wait for engine BUY/SELL or print reaction";
    return "Waiting for chart BUY/SELL";
  }

  function buildPlan(opts) {
    opts = opts || {};
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var symbol = opts.symbol || (term && term.symbol) || "XAUUSD";
    var analysis = opts.analysis || (term && term.analysis) || null;
    var candles = opts.candles || (term && term.candles) || null;
    var price =
      opts.price != null
        ? Number(opts.price)
        : term && term.quote && term.quote.price;
    var picked = opts.event
      ? {
          ev: opts.event,
          cls: classify(opts.event),
          rel: relevance(symbol, opts.event),
          ts: eventTs(opts.event)
        }
      : pickEvent(symbol);
    var soft = analyzedBias(symbol, analysis);

    if (!picked) {
      var move0 = expectedMove(symbol, analysis, candles, null, "NO EVENT");
      var empty = {
        ok: true,
        noEvent: true,
        symbol: symbol,
        price: price,
        event: null,
        eventTs: 0,
        classification: null,
        phase: "NO EVENT",
        countdownMs: null,
        soft: soft,
        expectedMove: move0,
        fakeout: { level: "—", note: "No HIGH/CRITICAL event" },
        impulse: null,
        dual: null,
        action: actionLine("NO EVENT", soft, null, move0, null, null),
        plans: {
          planA: {
            name: "PLAN A",
            direction: soft.direction === "WAIT" ? "WAIT" : soft.direction,
            trigger: "From chart",
            manage: "—",
            kill: "—"
          },
          planB: {
            name: "PLAN B",
            direction:
              soft.direction === "BUY" ? "SELL" : soft.direction === "SELL" ? "BUY" : "—",
            trigger: "Opposite",
            manage: "—",
            kill: "—"
          }
        },
        disclaimer: "Direction from Entry Engine. Expected move from live ATR."
      };
      state.lastPlan = empty;
      return applyHarvestLock(empty);
    }

    var mins = (picked.ts - Date.now()) / 60000;
    var phase = phaseFromMins(mins);
    var fake = fakeoutRisk(picked.cls);
    var move = expectedMove(symbol, analysis, candles, picked.cls, phase);
    var impulse = null;
    if (mins <= 0) impulse = detectImpulse(candles, picked.ts, price);
    var dual = dualLegPlaybook(phase, soft, impulse, fake, move, picked.cls);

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
      action: actionLine(phase, soft, fake, move, dual, impulse),
      disclaimer:
        "Leg 1 = first spike. Leg 2 = second ride. Locked once set. Not a guarantee."
    };
    state.lastPlan = plan;
    return applyHarvestLock(plan);
  }

  function render(plan, rootId) {
    var root = $(rootId || "event-harvest-root");
    if (!root) return;
    if (!plan) {
      root.innerHTML =
        '<div class="panel p-4"><div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div><p class="text-sm text-muted mt-2">Loading…</p></div>';
      return;
    }
    var soft = plan.soft || {};
    var move = plan.expectedMove || { ok: false, label: "—", note: "" };
    var dual = plan.dual;
    var impulse = plan.impulse;
    var dirColor =
      soft.direction === "BUY"
        ? "var(--buy)"
        : soft.direction === "SELL"
          ? "var(--sell)"
          : "var(--muted)";
    var lockBadge =
      plan.lockState === "LOCKED"
        ? '<span class="text-[10px] font-semibold ml-2" style="color:var(--accent)">LOCKED</span>'
        : plan.lockState === "INVALIDATED"
          ? '<span class="text-[10px] ml-2" style="color:var(--warn)">LOCK CLEARED</span>'
          : "";
    var d = dec(plan.symbol);
    var levels = "";
    if (soft.direction === "BUY" || soft.direction === "SELL") {
      levels =
        '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs mt-2">' +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">Entry</div><div class="mono font-semibold">' +
        (soft.entry != null ? Number(soft.entry).toFixed(d) : "—") +
        "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">SL</div><div class="mono font-semibold">' +
        (soft.sl != null ? Number(soft.sl).toFixed(d) : "—") +
        "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">TP1</div><div class="mono font-semibold">' +
        (soft.tp1 != null ? Number(soft.tp1).toFixed(d) : "—") +
        "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">TP2</div><div class="mono font-semibold">' +
        (soft.tp2 != null ? Number(soft.tp2).toFixed(d) : "—") +
        "</div></div></div>";
    }
    var dualHtml = "";
    if (dual) {
      dualHtml =
        '<div class="grid sm:grid-cols-2 gap-2 mt-2">' +
        '<div class="rounded border border-border p-3 text-xs"><div class="font-semibold mb-1">' +
        dual.leg1.name +
        "</div><div class="text-sm font-bold" style="color:" +
        (dual.leg1.direction === "BUY"
          ? "var(--buy)"
          : dual.leg1.direction === "SELL"
            ? "var(--sell)"
            : "var(--muted)") +
        '">' +
        dual.leg1.direction +
        "</div><div class="text-muted mt-1">" +
        dual.leg1.label +
        "</div><div class="mt-1">" +
        dual.leg1.timing +
        "</div><div class="mt-1">" +
        dual.leg1.manage +
        "</div><div class="mt-1 text-muted">Kill: " +
        dual.leg1.kill +
        "</div></div>" +
        '<div class="rounded border border-border p-3 text-xs"><div class="font-semibold mb-1">' +
        dual.leg2.name +
        "</div><div class="text-sm font-bold" style="color:" +
        (dual.leg2.direction === "BUY"
          ? "var(--buy)"
          : dual.leg2.direction === "SELL"
            ? "var(--sell)"
            : "var(--muted)") +
        '">' +
        dual.leg2.direction +
        "</div><div class="text-muted mt-1">" +
        dual.leg2.label +
        "</div><div class="mt-1">" +
        dual.leg2.timing +
        "</div><div class="mt-1">" +
        dual.leg2.manage +
        "</div><div class="mt-1 text-muted">Kill: " +
        dual.leg2.kill +
        "</div></div></div>";
    }
    var evLine = plan.noEvent
      ? "No HIGH/CRITICAL event in window"
      : (plan.event && plan.event.name ? plan.event.name : "Event") +
        " · " +
        (plan.classification && plan.classification.level) +
        " · " +
        fmtCountdown(plan.countdownMs);
    root.innerHTML =
      '<div class="panel p-4 space-y-3">' +
      '<div class="flex flex-wrap items-start justify-between gap-2">' +
      '<div><div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div>' +
      '<div class="text-4xl font-extrabold" style="color:' +
      dirColor +
      '">' +
      soft.label +
      lockBadge +
      "</div>" +
      (move.ok && soft.direction !== "WAIT"
        ? '<div class="text-sm mt-1">Expected move ~' + move.label + "</div>"
        : "") +
      '<div class="text-xs text-muted mt-1">' +
      (plan.action || "") +
      "</div>" +
      (plan.lockNote
        ? '<div class="text-[10px] mt-1" style="color:var(--accent)">' + plan.lockNote + "</div>"
        : "") +
      "</div>" +
      '<div class="text-right text-xs"><div class="kpi">Phase</div><div class="font-semibold">' +
      (plan.phase || "—") +
      "</div><div class="text-muted mt-1">" +
      evLine +
      "</div></div></div>" +
      levels +
      dualHtml +
      '<div class="text-[10px] text-muted">' +
      (plan.disclaimer || "") +
      "</div></div>";
  }

  function run(opts) {
    var plan = buildPlan(opts);
    render(plan, "event-harvest-root");
    var inline = $("event-harvest-inline");
    if (inline) render(plan, "event-harvest-inline");
    return plan;
  }

  function boot() {
    try {
      run({});
    } catch (e) {}
    setInterval(function () {
      var term = global.ApexTerminal && global.ApexTerminal.state;
      run({
        symbol: term && term.symbol,
        analysis: term && term.analysis,
        candles: term && term.candles,
        price: term && term.quote && term.quote.price
      });
    }, 3000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  global.ApexEventHarvest = {
    run: run,
    buildPlan: buildPlan,
    getState: function () {
      return state;
    },
    render: render,
    clearLock: function (symbol, eventTs) {
      delete HARVEST_LOCKS[hLockKey(symbol, eventTs)];
    },
    locks: function () {
      return HARVEST_LOCKS;
    }
  };
})(typeof window !== "undefined" ? window : this);
