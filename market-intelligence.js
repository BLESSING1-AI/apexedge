/**
 * ApexEdge Market Intelligence Director
 * Orchestrates: data quality → structure → liquidity → event → reaction → thesis health.
 * Does NOT replace Entry Engine or create a second BUY/SELL brain.
 * Evidence language only — no directional certainty from headlines.
 */
(function (global) {
  "use strict";

  var REACTION_KEY = "ae_mid_reaction_v1";
  var STATE_KEY = "ae_mid_state_v1";

  var state = {
    marketState: "QUIET",
    lastPacket: null,
    lastRenderAt: 0
  };

  /* ---------- helpers ---------- */
  function num(x, d) {
    var n = Number(x);
    return isNaN(n) ? (d != null ? d : null) : n;
  }
  function str(x) { return x == null ? "" : String(x); }

  function atr(candles, period) {
    period = period || 14;
    if (!candles || candles.length < period + 1) return null;
    var trs = [];
    for (var i = 1; i < candles.length; i++) {
      var h = num(candles[i].high), l = num(candles[i].low), pc = num(candles[i - 1].close);
      if (h == null || l == null || pc == null) continue;
      trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
    }
    if (trs.length < period) return null;
    var slice = trs.slice(-period);
    var sum = 0;
    for (var j = 0; j < slice.length; j++) sum += slice[j];
    return sum / period;
  }

  function avgRange(candles, n) {
    if (!candles || candles.length < n) return null;
    var s = 0, c = 0;
    for (var i = candles.length - n; i < candles.length; i++) {
      var r = num(candles[i].high) - num(candles[i].low);
      if (!isNaN(r)) { s += r; c++; }
    }
    return c ? s / c : null;
  }

  /* ---------- data quality ---------- */
  function dataQuality(opts) {
    opts = opts || {};
    var quote = opts.quote || null;
    var candles = opts.candles || [];
    var newsStatus = opts.newsStatus || "UNKNOWN";
    var marketStatus = opts.marketStatus || "UNKNOWN";
    var warnings = [];
    var score = 100;

    if (!candles.length) { warnings.push("No OHLC candles"); score -= 40; }
    if (candles.length && candles.length < 30) { warnings.push("Short OHLC history"); score -= 10; }
    if (!quote || quote.price == null) { warnings.push("No live quote"); score -= 20; }
    if (quote && quote.age_ms != null && quote.age_ms > 15000) {
      warnings.push("Quote age " + Math.round(quote.age_ms / 1000) + "s");
      score -= 15;
    }
    if (marketStatus === "OFFLINE") { warnings.push("MARKET DATA: OFFLINE"); score -= 30; }
    else if (marketStatus === "DELAYED") { warnings.push("MARKET DATA: DELAYED"); score -= 10; }
    if (newsStatus === "OFFLINE") warnings.push("NEWS DATA: OFFLINE");
    if (quote && quote.bid == null && quote.ask == null) warnings.push("Spread unavailable");

    var level = score >= 80 ? "HIGH" : score >= 55 ? "MEDIUM" : score >= 30 ? "LOW" : "UNRELIABLE";
    return {
      level: level,
      score: Math.max(0, score),
      warnings: warnings,
      market: marketStatus,
      news: newsStatus,
      noTrade: level === "UNRELIABLE"
    };
  }

  /* ---------- execution / spread ---------- */
  function executionRisk(quote, atrVal) {
    if (!quote || (quote.bid == null && quote.ask == null && quote.spread == null)) {
      return { state: "UNKNOWN", detail: "Bid/ask not available — execution quality unknown." };
    }
    var spread = num(quote.spread);
    if (spread == null && quote.bid != null && quote.ask != null) spread = num(quote.ask) - num(quote.bid);
    if (spread == null || isNaN(spread)) return { state: "UNKNOWN", detail: "Spread unavailable." };
    var rel = atrVal && atrVal > 0 ? spread / atrVal : null;
    var st = "NORMAL";
    if (rel != null && rel > 0.25) st = "DANGEROUS";
    else if (rel != null && rel > 0.12) st = "ELEVATED";
    else if (spread > 0 && atrVal && spread > atrVal * 0.08) st = "ELEVATED";
    return {
      state: st,
      spread: spread,
      atrRatio: rel,
      detail: st === "NORMAL"
        ? "Spread within normal band relative to ATR."
        : "Execution risk " + st.toLowerCase() + ": spread/volatility may cause slippage."
    };
  }

  /* ---------- pre-event compression ---------- */
  function detectCompression(candles) {
    if (!candles || candles.length < 20) {
      return { active: false, label: "UNAVAILABLE", evidence: ["Insufficient candles for compression."], score: 0 };
    }
    var recent = avgRange(candles, 8);
    var prior = avgRange(candles.slice(0, -8), 12);
    var a14 = atr(candles, 14);
    var a28 = atr(candles, 28);
    var evidence = [];
    var score = 0;
    if (recent != null && prior != null && prior > 0 && recent / prior < 0.7) {
      score += 40;
      evidence.push("Recent candle range ~" + Math.round((1 - recent / prior) * 100) + "% tighter than prior window.");
    }
    if (a14 != null && a28 != null && a28 > 0 && a14 / a28 < 0.85) {
      score += 30;
      evidence.push("ATR14 compressed vs ATR28.");
    }
    var highs = candles.slice(-12).map(function (c) { return num(c.high); }).filter(function (x) { return x != null; });
    var lows = candles.slice(-12).map(function (c) { return num(c.low); }).filter(function (x) { return x != null; });
    if (highs.length && lows.length) {
      var hh = Math.max.apply(null, highs), ll = Math.min.apply(null, lows);
      var band = hh - ll;
      if (a14 && band < a14 * 1.8) {
        score += 20;
        evidence.push("Narrow high-low band vs ATR (consolidation).");
      }
    }
    var active = score >= 40;
    return {
      active: active,
      label: active ? "PRE-EVENT COMPRESSION" : "NO COMPRESSION",
      score: score,
      evidence: evidence.length ? evidence : ["No clear range/ATR compression."]
    };
  }

  /* ---------- liquidity map from candles + analysis ---------- */
  function liquidityMap(candles, analysis, price) {
    var map = { above: [], below: [], equalHighs: false, equalLows: false, rangeHigh: null, rangeLow: null };
    if (!candles || candles.length < 10) return map;
    var n = candles.length;
    var dayBars = Math.min(n, 48);
    var slice = candles.slice(-dayBars);
    var pdh = Math.max.apply(null, slice.map(function (c) { return num(c.high) || -Infinity; }));
    var pdl = Math.min.apply(null, slice.map(function (c) { return num(c.low) || Infinity; }));
    map.rangeHigh = isFinite(pdh) ? pdh : null;
    map.rangeLow = isFinite(pdl) ? pdl : null;

    var last20 = candles.slice(-20);
    var highs = last20.map(function (c) { return num(c.high); }).filter(function (x) { return x != null; });
    var lows = last20.map(function (c) { return num(c.low); }).filter(function (x) { return x != null; });
    if (highs.length >= 4) {
      var top = Math.max.apply(null, highs);
      var nearTop = highs.filter(function (h) { return Math.abs(h - top) / top < 0.0008; }).length;
      map.equalHighs = nearTop >= 2;
    }
    if (lows.length >= 4) {
      var bot = Math.min.apply(null, lows);
      var nearBot = lows.filter(function (l) { return Math.abs(l - bot) / bot < 0.0008; }).length;
      map.equalLows = nearBot >= 2;
    }

    price = num(price);
    if (map.rangeHigh != null && price != null && map.rangeHigh > price) map.above.push({ label: "Range high / PDH zone", level: map.rangeHigh });
    if (map.equalHighs && price != null) map.above.push({ label: "Equal highs (buy-side liquidity)", level: Math.max.apply(null, highs) });
    if (analysis && analysis.swingHigh != null && price != null && analysis.swingHigh > price) {
      map.above.push({ label: "Swing high", level: analysis.swingHigh });
    }
    if (map.rangeLow != null && price != null && map.rangeLow < price) map.below.push({ label: "Range low / PDL zone", level: map.rangeLow });
    if (map.equalLows && price != null) map.below.push({ label: "Equal lows (sell-side liquidity)", level: Math.min.apply(null, lows) });
    if (analysis && analysis.swingLow != null && price != null && analysis.swingLow < price) {
      map.below.push({ label: "Swing low", level: analysis.swingLow });
    }
    var liq = str(analysis && analysis.liquidity);
    if (/FVG|IMBALANCE/.test(liq)) {
      map.above.push({ label: "Liquidity / FVG context (from engine)", level: null });
    }
    return map;
  }

  /* ---------- event stacking ---------- */
  function eventStack(events, symbol) {
    events = events || [];
    var EI = global.ApexEventIntelligence;
    var now = Date.now();
    var relevant = [];
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      var ts = e.timestamp || (e.time ? new Date(e.time).getTime() : 0);
      if (!ts || ts < now - 30 * 60000 || ts > now + 36 * 3600000) continue;
      var cls = EI && EI.classifyEvent ? EI.classifyEvent(e) : { level: "MEDIUM" };
      var rel = EI && EI.assetRelevance ? EI.assetRelevance(symbol, e.currency || e.country) : { relevance: "MEDIUM" };
      if ((cls.level === "HIGH" || cls.level === "CRITICAL") && rel.relevance !== "LOW") {
        relevant.push({ event: e, ts: ts, level: cls.level, name: e.name || e.event });
      }
    }
    relevant.sort(function (a, b) { return a.ts - b.ts; });
    var stack = [];
    for (var j = 0; j < relevant.length; j++) {
      for (var k = j + 1; k < relevant.length; k++) {
        var gapH = (relevant[k].ts - relevant[j].ts) / 3600000;
        if (gapH <= 12) stack.push({ a: relevant[j], b: relevant[k], gapHours: Math.round(gapH * 10) / 10 });
      }
    }
    return {
      detected: stack.length > 0,
      score: Math.min(100, stack.length * 35 + (relevant.length > 2 ? 20 : 0)),
      pairs: stack.slice(0, 4),
      upcoming: relevant.slice(0, 6),
      note: stack.length
        ? "EVENT STACKING: multiple HIGH/CRITICAL releases within 12h — later prints can overwrite earlier reactions."
        : "No dense HIGH/CRITICAL stack in window."
    };
  }

  /* ---------- dual scenarios ---------- */
  function dualScenarios(liq, analysis, eventLevel) {
    var invBuy = analysis && analysis.sl != null && analysis.bias === "BUY" ? analysis.sl : (analysis && analysis.swingLow);
    var invSell = analysis && analysis.sl != null && analysis.bias === "SELL" ? analysis.sl : (analysis && analysis.swingHigh);
    return {
      bullish: {
        trigger: "Event volatility sweeps sell-side liquidity then displaces higher",
        structure: "Bullish displacement + BOS / hold above reclaimed level",
        liquidityTarget: (liq.above[0] && liq.above[0].label) || "Buy-side liquidity / range high",
        confirmation: "Close holds above reclaimed level; momentum not immediately rejected",
        invalidation: invBuy != null ? "Loss of " + invBuy : "Bearish CHoCH and acceptance below range mid"
      },
      bearish: {
        trigger: "Event volatility sweeps buy-side liquidity then displaces lower",
        structure: "Bearish displacement + BOS / reject retest",
        liquidityTarget: (liq.below[0] && liq.below[0].label) || "Sell-side liquidity / range low",
        confirmation: "Close holds below broken level; failed reclaim",
        invalidation: invSell != null ? "Reclaim above " + invSell : "Bullish CHoCH and acceptance above range mid"
      },
      disclaimer: "Scenarios are templates only. Direction is unconfirmed until structure accepts a side. Event level: " + (eventLevel || "n/a")
    };
  }

  /* ---------- spike / acceptance ---------- */
  function classifySpike(candles, analysis, minsAfter) {
    if (minsAfter == null || minsAfter < 0) {
      return { label: "NO_EVENT_WINDOW", detail: "Not in post-event window." };
    }
    if (!candles || candles.length < 5) {
      return { label: "UNAVAILABLE", detail: "Insufficient candles." };
    }
    var a14 = atr(candles, 14) || avgRange(candles, 14);
    var last = candles[candles.length - 1];
    var prev = candles[candles.length - 2];
    var body = Math.abs(num(last.close) - num(last.open));
    var range = num(last.high) - num(last.low);
    var disp = a14 ? body / a14 : 0;
    var liq = str(analysis && analysis.liquidity);
    var stru = str(analysis && analysis.structure);
    var mom = str(analysis && analysis.momentum);

    var parts = [];
    if (disp > 1.2 || (a14 && range > a14 * 1.5)) parts.push("INITIAL_SPIKE");
    if (/SWEPT|SWEEP/.test(liq)) parts.push("LIQUIDITY_SWEEP");
    if (/BREAKOUT/.test(str(analysis && analysis.regime))) parts.push("BREAKOUT_ATTEMPT");
    if (/CHoCH|CHOCH/.test(stru)) parts.push("STRUCTURE_SHIFT");
    if (/BOS/.test(stru)) parts.push("BOS");
    if (/LATE|WEAK/.test(mom) && parts.indexOf("INITIAL_SPIKE") >= 0) parts.push("WEAK_FOLLOW_THROUGH");

    var label = parts.length ? parts.join("+") : (minsAfter < 5 ? "INITIAL_REACTION" : "NO_SIGNIFICANT_REACTION");
    var detail =
      parts.indexOf("INITIAL_SPIKE") >= 0 && parts.indexOf("WEAK_FOLLOW_THROUGH") >= 0
        ? "Large displacement detected but follow-through is weak — treat as possible sweep/spike, not confirmed trend."
        : parts.length
          ? "Derived from displacement, structure, liquidity, momentum (not the headline alone)."
          : "No decisive post-event pattern yet.";
    return { label: label, detail: detail, displacementRatio: disp };
  }

  function postEventAcceptance(analysis, minsAfter) {
    if (minsAfter == null || minsAfter < 0) {
      return { confirmed: null, label: "N/A", detail: "Pre-event or no event." };
    }
    if (!analysis) return { confirmed: false, label: "UNKNOWN", detail: "No analysis." };
    var stru = str(analysis.structure);
    var mom = str(analysis.momentum);
    var bias = analysis.bias;
    var holds =
      (/BOS/.test(stru) || /HOLD|RECLAIM/.test(stru)) &&
      !/LATE|WEAK/.test(mom) &&
      (bias === "BUY" || bias === "SELL");
    if (minsAfter < 3) {
      return { confirmed: false, label: "WAITING", detail: "Too early — spike window only." };
    }
    if (holds && minsAfter >= 5) {
      return {
        confirmed: true,
        label: "POST-EVENT ACCEPTANCE CONFIRMED",
        detail: "Structure/momentum still aligned after initial window — stronger than the first spike alone."
      };
    }
    if (/CHoCH|REVERSAL/.test(stru) || /LATE|WEAK/.test(mom)) {
      return {
        confirmed: false,
        label: "POST-EVENT ACCEPTANCE NOT CONFIRMED",
        detail: "Structure shift or weak momentum after print — acceptance not established."
      };
    }
    return {
      confirmed: false,
      label: "POST-EVENT ACCEPTANCE NOT CONFIRMED",
      detail: "Waiting for hold beyond key level and sustained displacement."
    };
  }

  /* ---------- thesis health ---------- */
  function thesisHealth(thesis, analysis, bridgeRelation, acceptance, price) {
    if (!thesis || thesis.thesisStatus === "INVALIDATED") {
      return { state: "INVALIDATED", why: [thesis && thesis.invalidationReason ? thesis.invalidationReason : "No valid thesis."] };
    }
    if (!thesis.direction || thesis.direction === "NEUTRAL") {
      return { state: "UNKNOWN", why: ["No directional thesis from Entry Engine."] };
    }
    var why = [];
    var score = 50;
    var stru = str(analysis && analysis.structure);
    var mom = str(analysis && analysis.momentum);
    if (analysis && analysis.bias === thesis.direction) { score += 15; why.push("Engine bias aligns with thesis direction."); }
    else if (analysis && analysis.bias && analysis.bias !== "NEUTRAL") { score -= 20; why.push("Engine bias diverges from thesis."); }
    if (/BOS/.test(stru) && analysis.bias === thesis.direction) { score += 10; why.push("Structure BOS supports thesis side."); }
    if (/CHoCH/.test(stru) && analysis.bias !== thesis.direction) { score -= 25; why.push("CHoCH opposes thesis."); }
    if (/LATE|WEAK|EXTENDED/.test(mom)) { score -= 10; why.push("Momentum late/weak/extended."); }
    else if (/ACTIVE|EARLY/.test(mom)) { score += 8; why.push("Momentum supportive."); }
    if (bridgeRelation === "THREATENS" || bridgeRelation === "REDUCE_RISK") { score -= 12; why.push("Event bridge: " + bridgeRelation); }
    if (bridgeRelation === "SUPPORTS") { score += 5; why.push("Event bridge: technical thesis not yet broken by event context."); }
    if (bridgeRelation === "INVALIDATED") { score = 0; why.push("Bridge reports INVALIDATED."); }
    if (acceptance && acceptance.confirmed === false && str(acceptance.label).indexOf("NOT CONFIRMED") >= 0) {
      score -= 5;
      why.push("Post-event acceptance not confirmed.");
    }
    if (thesis.invalidation != null && price != null) {
      var dist = Math.abs(price - thesis.invalidation) / price;
      if (dist < 0.001) { score -= 20; why.push("Price near invalidation."); }
      else why.push("Invalidation level still intact.");
    }
    var st = score >= 70 ? "STRONG" : score >= 50 ? "HEALTHY" : score >= 30 ? "UNDER PRESSURE" : "INVALIDATED";
    if (thesis.thesisStatus === "INVALIDATED") st = "INVALIDATED";
    return { state: st, score: score, why: why };
  }

  /* ---------- market state machine ---------- */
  function marketStateMachine(ctx) {
    var dq = ctx.dataQuality;
    if (dq && dq.noTrade) return "NO_TRADE";
    var health = ctx.thesisHealth && ctx.thesisHealth.state;
    if (health === "INVALIDATED") return "THESIS_INVALIDATED";
    if (health === "UNDER PRESSURE") return "THESIS_UNDER_PRESSURE";
    var mins = ctx.minutesToEvent;
    var spike = ctx.spike && ctx.spike.label;
    if (mins != null && mins > 45) return ctx.compression && ctx.compression.active ? "BUILDING" : "QUIET";
    if (mins != null && mins > 15) return "PRE_EVENT";
    if (mins != null && mins > 0) return "EVENT_IMMINENT";
    if (mins != null && mins > -3) return "EVENT_RELEASED";
    if (mins != null && mins > -15) {
      if (spike && /SWEEP/.test(spike)) return "SWEEP";
      if (spike && /SPIKE/.test(spike)) return "SPIKE";
      if (spike && /BREAKOUT/.test(spike)) return "BREAKOUT";
      return "SPIKE";
    }
    if (mins != null && mins > -45) {
      if (ctx.acceptance && ctx.acceptance.confirmed) return "CONTINUATION";
      if (spike && /STRUCTURE_SHIFT|CHoCH/.test(spike)) return "REVERSAL";
      return "CONFIRMATION";
    }
    if (mins != null && mins <= -45) return "NORMALIZATION";
    if (analysisBuilding(ctx.analysis)) return "BUILDING";
    return "QUIET";
  }

  function analysisBuilding(a) {
    if (!a) return false;
    var s = str(a.status);
    return /FORMING|SETUP|WATCH|BUILDING/.test(s);
  }

  /* ---------- why engine ---------- */
  function buildWhy(packet) {
    var lines = [];
    if (packet.dataQuality && packet.dataQuality.warnings.length) {
      lines.push("Data: " + packet.dataQuality.warnings.slice(0, 2).join("; "));
    }
    if (packet.analysis) {
      lines.push("Structure: " + (packet.analysis.structure || "—") + " · Momentum: " + (packet.analysis.momentum || "—"));
    }
    if (packet.liquidity) {
      var ab = packet.liquidity.above.slice(0, 2).map(function (x) { return x.label; }).join(", ") || "none tagged";
      var bl = packet.liquidity.below.slice(0, 2).map(function (x) { return x.label; }).join(", ") || "none tagged";
      lines.push("Liquidity above: " + ab + " · below: " + bl);
    }
    if (packet.bridge) lines.push("Event↔thesis: " + packet.bridge.relation + " — " + str(packet.bridge.reason).slice(0, 160));
    if (packet.spike && packet.minutesToEvent != null && packet.minutesToEvent <= 0) {
      lines.push("Reaction: " + packet.spike.label + " — " + packet.spike.detail);
    }
    if (packet.acceptance && packet.minutesToEvent != null && packet.minutesToEvent <= 0) {
      lines.push("Acceptance: " + packet.acceptance.label);
    }
    if (packet.thesisHealth) lines.push("Thesis health: " + packet.thesisHealth.state);
    if (packet.stack && packet.stack.detected) lines.push(packet.stack.note);
    if (packet.execution) lines.push("Execution: " + packet.execution.state + " — " + packet.execution.detail);
    return lines;
  }

  /* ---------- playbook snippet ---------- */
  function playbookHint(eventName) {
    var n = str(eventName).toUpperCase();
    if (/CPI|PCE|INFLATION/.test(n)) {
      return "Inflation print: watch USD/gold volatility; surprise ≠ automatic gold direction — wait for structure acceptance.";
    }
    if (/NFP|PAYROLL|EMPLOYMENT|JOBLESS/.test(n)) {
      return "Labor data: often sharp first spike; high false-breakout rate — confirm beyond liquidity.";
    }
    if (/FOMC|RATE DECISION|FEDERAL FUNDS/.test(n)) {
      return "Policy decision: statement + presser can reverse the initial move — avoid treating first candle as final.";
    }
    if (/GDP|RETAIL|PMI|ISM/.test(n)) {
      return "Growth/activity data: material but often secondary to inflation/Fed path for gold.";
    }
    return "Monitor liquidity map and dual scenarios; do not trade the number alone.";
  }

  /* ---------- main run ---------- */
  function run(opts) {
    opts = opts || {};
    var symbol = opts.symbol || "XAUUSD";
    var analysis = opts.analysis || null;
    var candles = opts.candles || [];
    var quote = opts.quote || null;
    var price = opts.price != null ? num(opts.price) : (quote && num(quote.price));
    var events = opts.events || global._aeLastCalendarEvents || [];
    var event = opts.event || null;

    var EI = global.ApexEventIntelligence;
    var newsStatus = (EI && EI.getState && EI.getState().newsFeed && EI.getState().newsFeed.status) || opts.newsStatus || "UNKNOWN";
    var marketStatus = (EI && EI.getState && EI.getState().marketFeed && EI.getState().marketFeed.status) || opts.marketStatus || "UNKNOWN";

    var dq = dataQuality({ quote: quote, candles: candles, newsStatus: newsStatus, marketStatus: marketStatus });
    var a14 = atr(candles, 14);
    var exec = executionRisk(quote, a14);
    var compression = detectCompression(candles);
    var liq = liquidityMap(candles, analysis, price);
    var stack = eventStack(events, symbol);

    var bridge = null;
    if (EI && typeof EI.run === "function") {
      try {
        bridge = EI.run({
          symbol: symbol,
          analysis: analysis,
          price: price,
          event: event
        });
      } catch (e) {
        bridge = null;
      }
    }

    var mins = null;
    var cls = null;
    var rel = null;
    if (event) {
      var ts = event.timestamp || (event.time ? new Date(event.time).getTime() : 0);
      mins = ts ? (ts - Date.now()) / 60000 : null;
      cls = EI && EI.classifyEvent ? EI.classifyEvent(event) : null;
      rel = EI && EI.assetRelevance ? EI.assetRelevance(symbol, event.currency || event.country) : null;
    }

    var scenarios = dualScenarios(liq, analysis, cls && cls.level);
    var spike = classifySpike(candles, analysis, mins != null && mins <= 0 ? -mins : null);
    var acceptance = postEventAcceptance(analysis, mins != null && mins <= 0 ? -mins : null);
    var thesis = bridge && bridge.thesis ? bridge.thesis : (EI && EI.getState ? EI.getState().thesis : null);
    var health = thesisHealth(thesis, analysis, bridge && bridge.relation, acceptance, price);

    var packet = {
      symbol: symbol,
      price: price,
      dataQuality: dq,
      execution: exec,
      compression: compression,
      liquidity: liq,
      stack: stack,
      event: event,
      classification: cls,
      relevance: rel,
      minutesToEvent: mins,
      scenarios: scenarios,
      spike: spike,
      acceptance: acceptance,
      bridge: bridge,
      thesis: thesis,
      thesisHealth: health,
      analysis: analysis,
      playbook: event ? playbookHint(event.name || event.event) : null,
      surprise: bridge && bridge.surprise,
      pricedIn: "UNKNOWN",
      crossMarket: { status: "UNAVAILABLE", detail: "No live DXY/yields feed wired — do not invent." }
    };
    packet.marketState = marketStateMachine({
      dataQuality: dq,
      thesisHealth: health,
      minutesToEvent: mins,
      compression: compression,
      spike: spike,
      acceptance: acceptance,
      analysis: analysis
    });
    packet.why = buildWhy(packet);
    state.marketState = packet.marketState;
    state.lastPacket = packet;

    renderPanel(packet);
    return packet;
  }

  /* ---------- UI ---------- */
  function renderPanel(p) {
    var root = document.getElementById("market-intel-root") || document.getElementById("event-intel-root");
    if (!root || !p) return;
    if (Date.now() - state.lastRenderAt < 400) return;
    state.lastRenderAt = Date.now();

    function row(k, v, cls) {
      return '<div class="flex justify-between gap-2 text-xs py-0.5 border-b border-border/30"><span class="text-muted">' +
        k + '</span><span class="text-right ' + (cls || "") + '">' + (v != null && v !== "" ? v : "—") + "</span></div>";
    }
    function list(arr) {
      if (!arr || !arr.length) return '<span class="text-muted">—</span>';
      return arr.map(function (x) {
        return typeof x === "string" ? x : (x.label + (x.level != null ? " @ " + (Math.round(x.level * 100) / 100) : ""));
      }).join("; ");
    }

    var evName = p.event ? (p.event.name || p.event.event || "Event") : "None linked";
    var lvl = p.classification ? p.classification.level : "—";
    var rel = p.relevance ? p.relevance.relevance : "—";
    var cd = "—";
    if (p.minutesToEvent != null) {
      var m = Math.abs(p.minutesToEvent);
      var h = Math.floor(m / 60), mm = Math.floor(m % 60);
      cd = (p.minutesToEvent >= 0 ? "T−" : "T+") + (h ? h + "h " : "") + mm + "m";
    }
    var healthCls =
      p.thesisHealth.state === "STRONG" || p.thesisHealth.state === "HEALTHY"
        ? "text-accent"
        : p.thesisHealth.state === "UNDER PRESSURE"
          ? "text-amber-400"
          : p.thesisHealth.state === "INVALIDATED"
            ? "text-red-400"
            : "text-muted";

    var html =
      '<div class="panel rounded-lg p-3 space-y-2 mt-2">' +
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Market Intelligence Director</div>' +
      '<div class="text-xs font-semibold mono">' + p.marketState + "</div></div>" +
      '<div class="grid sm:grid-cols-2 gap-3">' +
      '<div>' +
      row("Event", evName) +
      row("Importance", lvl) +
      row("Asset relevance", rel + " · " + p.symbol) +
      row("Countdown", cd, "mono") +
      row(
        "A / F / P",
        p.event
          ? [p.event.actual, p.event.forecast, p.event.previous].map(function (x) { return x != null ? x : "—"; }).join(" / ")
          : "—",
        "mono"
      ) +
      row("Surprise", p.surprise ? p.surprise.direction + " (" + p.surprise.value + ")" : "—") +
      row("Data quality", p.dataQuality.level + (p.dataQuality.noTrade ? " · NO TRADE" : "")) +
      row("Execution", p.execution.state) +
      "</div><div>" +
      row("Compression", p.compression.label) +
      row("Spike / reaction", p.spike.label) +
      row("Acceptance", p.acceptance.label) +
      row("Thesis", p.thesis ? p.thesis.direction + " · " + (p.thesis.thesisStatus || "") : "None") +
      row("Event↔thesis", p.bridge ? p.bridge.relation : "—") +
      row("Thesis health", p.thesisHealth.state, healthCls) +
      row("Stack risk", p.stack.detected ? "YES · score " + p.stack.score : "No") +
      row("Priced-in", p.pricedIn) +
      "</div></div>";

    html +=
      '<div class="text-[10px] uppercase text-muted mt-1">Liquidity map</div>' +
      '<div class="text-xs">Above: ' + list(p.liquidity.above) + '</div>' +
      '<div class="text-xs">Below: ' + list(p.liquidity.below) + "</div>";

    if (p.classification && (p.classification.level === "HIGH" || p.classification.level === "CRITICAL")) {
      html +=
        '<div class="grid sm:grid-cols-2 gap-2 mt-2 text-xs">' +
        '<div class="rounded border border-border p-2"><div class="text-accent text-[10px] font-semibold">BULLISH SCENARIO</div>' +
        "<div>" + p.scenarios.bullish.trigger + "</div>" +
        "<div class=\"text-muted\">Confirm: " + p.scenarios.bullish.confirmation + "</div>" +
        "<div class=\"text-muted\">Invalidate: " + p.scenarios.bullish.invalidation + "</div></div>" +
        '<div class="rounded border border-border p-2"><div class="text-red-400 text-[10px] font-semibold">BEARISH SCENARIO</div>' +
        "<div>" + p.scenarios.bearish.trigger + "</div>" +
        "<div class=\"text-muted\">Confirm: " + p.scenarios.bearish.confirmation + "</div>" +
        "<div class=\"text-muted\">Invalidate: " + p.scenarios.bearish.invalidation + "</div></div></div>" +
        '<div class="text-[10px] text-muted mt-1">' + p.scenarios.disclaimer + "</div>";
    }

    html +=
      '<div class="text-[10px] uppercase text-muted mt-2">Why</div>' +
      '<div class="text-xs space-y-0.5">' +
      (p.why || []).map(function (w) { return "<div>• " + w + "</div>"; }).join("") +
      "</div>";

    if (p.playbook) {
      html += '<div class="text-[10px] text-muted mt-2">Playbook: ' + p.playbook + "</div>";
    }
    if (p.crossMarket) {
      html += '<div class="text-[10px] text-muted">Cross-market: ' + p.crossMarket.status + " — " + p.crossMarket.detail + "</div>";
    }
    html +=
      '<div class="text-[10px] text-muted mt-1">Evidence-based context only. Not a prediction or profit guarantee. Entry Engine remains the sole BUY/SELL engine.</div></div>';

    root.innerHTML = html;
  }

  global.ApexMarketIntelligence = {
    run: run,
    getState: function () { return state; },
    dataQuality: dataQuality,
    detectCompression: detectCompression,
    liquidityMap: liquidityMap,
    eventStack: eventStack,
    classifySpike: classifySpike,
    postEventAcceptance: postEventAcceptance,
    thesisHealth: thesisHealth,
    renderPanel: renderPanel
  };
})(typeof window !== "undefined" ? window : global);
