/**
 * ApexEdge Event Harvest
 * Final minutes: explicit BUY/SELL from Entry Engine + expected move from live ATR/candles.
 * No hardcoded direction or pip targets.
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

  function pipSize(symbol) {
    symbol = String(symbol || "").toUpperCase();
    if (symbol === "XAUUSD") return 0.1; /* common gold pip */
    if (symbol === "BTCUSD") return 1;
    return 0.0001;
  }

  function priceDecimals(symbol) {
    return String(symbol || "").toUpperCase() === "BTCUSD" ? 1 : 2;
  }

  /** ATR from analysis fields or last 14 candles TR average */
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
    var sum = 0, count = 0;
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

  /**
   * Expected first-impulse range from live ATR + event class — not hardcoded pips.
   * Returns points + pips range (low–high) with method note.
   */
  function expectedMove(symbol, analysis, candles, cls, phase) {
    var atrInfo = resolveAtr(analysis, candles);
    if (!atrInfo) {
      return {
        ok: false,
        label: "—",
        note: "Need OHLC / ATR from Terminal to size expected move"
      };
    }
    var atr = atrInfo.atr;
    var level = cls && cls.level ? cls.level : "HIGH";
    /* Multipliers scale with event impact + how close we are (final minutes expand range) */
    var loMul = level === "CRITICAL" ? 1.5 : 1.0;
    var hiMul = level === "CRITICAL" ? 3.5 : 2.2;
    if (phase === "ARM" || phase === "ENTRY WINDOW" || phase === "FIRST IMPULSE") {
      loMul *= 1.1;
      hiMul *= 1.15;
    }
    var loPts = atr * loMul;
    var hiPts = atr * hiMul;
    var ps = pipSize(symbol);
    var loPips = Math.round(loPts / ps);
    var hiPips = Math.round(hiPts / ps);
    var dec = priceDecimals(symbol);

    return {
      ok: true,
      atr: atr,
      atrSource: atrInfo.source,
      loPts: loPts,
      hiPts: hiPts,
      loPips: loPips,
      hiPips: hiPips,
      pipSize: ps,
      label: loPips + "–" + hiPips + " pips",
      labelPts: loPts.toFixed(dec) + "–" + hiPts.toFixed(dec) + " pts",
      note:
        "From live ATR " +
        atr.toFixed(dec) +
        " (" +
        atrInfo.source +
        ") × " +
        level +
        " event factor — range estimate, not a guarantee"
    };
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
      why: ["Direction: " + label + " (Entry Engine)", "Score " + score + " · " + status].concat(
        evidence.slice(0, 5)
      )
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
    var hi = -Infinity,
      lo = Infinity,
      open0 = after[0].open;
    for (var j = 0; j < after.length; j++) {
      if (after[j].high > hi) hi = after[j].high;
      if (after[j].low < lo) lo = after[j].low;
    }
    var up = hi - open0,
      dn = open0 - lo;
    var dir = up > dn * 1.15 ? "BULLISH SPIKE" : dn > up * 1.15 ? "BEARISH SPIKE" : "TWO-WAY / CHOP";
    return { direction: dir, range: hi - lo };
  }

  function buildPlans(soft, fakeout, analysis, move) {
    var aDir = soft.direction === "BUY" || soft.direction === "SELL" ? soft.direction : null;
    var bDir = aDir === "BUY" ? "SELL" : aDir === "SELL" ? "BUY" : null;
    var inv = analysis && analysis.sl != null ? analysis.sl : null;
    var moveNote = move && move.ok ? " Target band ~" + move.label : "";
    return {
      planA: {
        name: "PLAN A · " + (aDir || "WAIT"),
        direction: aDir || "WAIT FOR SPIKE",
        trigger: aDir
          ? "Trade " + aDir + " — 30–60s before print while engine still " + aDir + moveNote
          : "Wait for first impulse direction from price",
        manage: "Scalp first impulse · tight invalidation" + (move && move.ok ? " · scale near " + move.labelPts : ""),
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

  function actionLine(phase, soft, fakeout, move) {
    var d = soft.direction;
    var name = soft.label;
    var moveBit = move && move.ok ? " · expected " + move.label : "";
    if (d === "BUY" || d === "SELL") {
      if (phase === "ENTRY WINDOW")
        return "NOW: " + name + " · final seconds · fakeout " + (fakeout && fakeout.level) + moveBit;
      if (phase === "ARM")
        return "ARM: " + name + " · under 5m · prepare " + name + moveBit;
      if (phase === "FIRST IMPULSE")
        return "NOW: " + name + " · ride first impulse · cut if fakeout" + moveBit;
      if (phase === "SECOND RIDE WATCH")
        return "Primary was " + name + " · watch Plan B if spike fails";
      return "DIRECTION: " + name + " · " + (soft.tradeStatus || "") + " · " + phase + moveBit;
    }
    if (phase === "ENTRY WINDOW" || phase === "ARM")
      return "FINAL MINUTES — no BUY/SELL from engine yet · wait for print reaction";
    if (phase === "NO EVENT") return "No event linked — chart has no BUY/SELL yet";
    return "No BUY/SELL from engine yet — wait for structure or print reaction";
  }

  function maybeNotify(phase, plan) {
    if (!plan || !plan.event || !plan.soft) return;
    if (plan.soft.direction !== "BUY" && plan.soft.direction !== "SELL") return;
    if (phase !== "ARM" && phase !== "ENTRY WINDOW" && phase !== "FIRST IMPULSE") return;
    var id = String(plan.event.name) + "|" + plan.eventTs + "|" + phase + "|" + plan.soft.direction;
    try {
      var prev = JSON.parse(localStorage.getItem(NOTIF_KEY) || "{}");
      if (prev[id]) return;
      prev[id] = Date.now();
      localStorage.setItem(NOTIF_KEY, JSON.stringify(prev));
    } catch (e) {}
    var body =
      plan.soft.label +
      (plan.expectedMove && plan.expectedMove.ok ? " · ~" + plan.expectedMove.label : "") +
      " · " +
      phase;
    if (global.ApexPWA && global.ApexPWA.maybeNotify) {
      try {
        global.ApexPWA.maybeNotify(
          {
            symbol: plan.symbol,
            bias: plan.soft.direction,
            status: body,
            why: [plan.action]
          },
          "event-harvest"
        );
      } catch (e2) {}
    }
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
      var emptyMove = expectedMove(symbol, analysis, candles, null, "NO EVENT");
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
        expectedMove: emptyMove,
        fakeout: { level: "—", note: "No HIGH/CRITICAL event linked" },
        plans: buildPlans(soft, { level: "MEDIUM" }, analysis, emptyMove),
        spike: null,
        action: actionLine("NO EVENT", soft, null, emptyMove),
        riskNote: calCount
          ? "Calendar has " + calCount + " events but none HIGH/CRITICAL in window."
          : "Refresh calendar on News tab.",
        disclaimer: "Direction and expected move come from live chart analysis — not hardcoded."
      };
      state.lastPlan = emptyPlan;
      return emptyPlan;
    }

    var mins = (picked.ts - Date.now()) / 60000;
    var phase = phaseFromMins(mins);
    var fake = fakeoutRisk(picked.cls);
    var move = expectedMove(symbol, analysis, candles, picked.cls, phase);
    var plans = buildPlans(soft, fake, analysis, move);
    var spike = mins <= 0 ? detectSpike(candles, picked.ts) : null;
    var action = actionLine(phase, soft, fake, move);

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
      plans: plans,
      spike: spike,
      action: action,
      riskNote: "Reduced size near the print. Expected pips are ATR-based estimates, not guarantees.",
      disclaimer: "BUY/SELL is from chart analysis. Expected move is from live ATR — not a fixed prediction."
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
    var move = plan.expectedMove || { ok: false, label: "—", note: "" };
    var dirColor =
      soft.direction === "BUY" ? "var(--buy)" : soft.direction === "SELL" ? "var(--sell)" : "var(--muted)";
    var finalMins = plan.phase === "ARM" || plan.phase === "ENTRY WINDOW" || plan.phase === "FIRST IMPULSE";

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
        (soft.entry != null ? Number(soft.entry).toFixed(priceDecimals(plan.symbol)) : "—") +
        "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">SL</div><div class="mono font-semibold">' +
        (soft.sl != null ? Number(soft.sl).toFixed(priceDecimals(plan.symbol)) : "—") +
        "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">TP1</div><div class="mono font-semibold">' +
        (soft.tp1 != null ? Number(soft.tp1).toFixed(priceDecimals(plan.symbol)) : "—") +
        "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">TP2</div><div class="mono font-semibold">' +
        (soft.tp2 != null ? Number(soft.tp2).toFixed(priceDecimals(plan.symbol)) : "—") +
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

    var moveCard = card(
      "Expected move (live)",
      move.ok ? move.label : "—",
      move.ok ? move.labelPts + " · " + move.note : move.note || "Open Terminal for ATR",
      finalMins && move.ok ? "var(--warn)" : null
    );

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
      ";background:rgba(0,0,0,.25)">" +
      '<div class="text-[10px] uppercase tracking-wider text-muted mb-1">' +
      (finalMins ? "FINAL MINUTES · DIRECTION" : "Direction") +
      "</div>" +
      '<div class="text-4xl font-extrabold" style="color:' +
      dirColor +
      '">' +
      soft.label +
      "</div>" +
      (move.ok && (soft.direction === "BUY" || soft.direction === "SELL")
        ? '<div class="text-sm font-semibold mt-2" style="color:var(--warn)">Expected ~' +
          move.label +
          " (" +
          move.labelPts +
          ")</div>"
        : "") +
      '<div class="text-xs mt-2 text-muted">' +
      soft.status +
      " · " +
      soft.tradeStatus +
      " · conf " +
      soft.confidence +
      "/100</div></div>" +
      levelsHtml +
      '<div class="grid sm:grid-cols-2 gap-2">' +
      moveCard +
      card("Fakeout risk", plan.fakeout.level, plan.fakeout.note, plan.fakeout.level === "HIGH" ? "var(--warn)" : null) +
      card(
        "Entry timing",
        finalMins ? "NOW · 30–60s window" : "30–60s before",
        soft.direction !== "WAIT" ? "Aligned with " + soft.label : "Wait for BUY/SELL from engine"
      ) +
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
    render: render
  };
})(typeof window !== "undefined" ? window : this);
