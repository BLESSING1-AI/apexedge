/**
 * ApexEdge Scalper - short-term price action
 * Liquidity + Breakout + Displacement + Structure + Retest
 * XAUUSD / BTCUSD only. Does not replace Terminal PA engine.
 */
(function (global) {
  "use strict";

  var CFG = {
    minScoreWatch: 48,
    minScoreValid: 65,
    maxExtensionATR: 2.2,
    minRR: 1.3
  };

  function atr(candles, period) {
    period = period || 14;
    if (!candles || candles.length < period + 1) return null;
    var sum = 0, n = 0;
    for (var i = candles.length - period; i < candles.length; i++) {
      var c = candles[i], p = candles[i - 1];
      sum += Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
      n++;
    }
    return n ? sum / n : null;
  }

  function structureBias(candles) {
    if (!candles || candles.length < 25) {
      return { bias: "NEUTRAL", pattern: "INSUFFICIENT", bos: null, swingHigh: null, swingLow: null };
    }
    var a = atr(candles, 14) || 0;
    var prior = candles.slice(-21, -1);
    var last = candles[candles.length - 1];
    var rh = Math.max.apply(null, prior.map(function (c) { return c.high; }));
    var rl = Math.min.apply(null, prior.map(function (c) { return c.low; }));
    var body = Math.abs(last.close - last.open);
    var range = last.high - last.low || 1;
    var disp = body / range >= 0.55 && a && body >= a * 0.45;
    var bos = null;
    if (last.close > rh + a * 0.05 && disp) bos = "BULLISH BOS";
    if (last.close < rl - a * 0.05 && disp) bos = "BEARISH BOS";
    var mid = (rh + rl) / 2;
    var bias = "NEUTRAL";
    var pattern = "RANGE";
    if (bos === "BULLISH BOS" || (last.close > mid && last.close > last.open)) {
      bias = last.close > mid ? "BUY" : "NEUTRAL";
      pattern = bos || "Bullish pressure";
    }
    if (bos === "BEARISH BOS" || (last.close < mid && last.close < last.open)) {
      bias = last.close < mid ? "SELL" : bias;
      pattern = bos || (bias === "SELL" ? "Bearish pressure" : pattern);
    }
    if (bos) bias = bos.indexOf("BULL") >= 0 ? "BUY" : "SELL";
    return { bias: bias, pattern: pattern, bos: bos, swingHigh: rh, swingLow: rl, displacement: disp };
  }

  function liquiditySweep(candles) {
    if (!candles || candles.length < 20) return { swept: null, level: null };
    var a = atr(candles, 14) || 0;
    var tol = a * 0.15;
    var last = candles[candles.length - 1];
    var prior = candles.slice(-16, -1);
    var hi = Math.max.apply(null, prior.map(function (c) { return c.high; }));
    var lo = Math.min.apply(null, prior.map(function (c) { return c.low; }));
    if (last.high > hi + tol * 0.5 && last.close < hi) return { swept: "BUY-SIDE SWEEP", level: hi };
    if (last.low < lo - tol * 0.5 && last.close > lo) return { swept: "SELL-SIDE SWEEP", level: lo };
    return { swept: null, level: null, swingHigh: hi, swingLow: lo };
  }

  function displacement(candles) {
    if (!candles || candles.length < 4) return { strong: false, dir: null, status: "WEAK", consec: 0 };
    var n = candles.length;
    var last = candles[n - 1];
    var a = atr(candles, 14) || (last.high - last.low);
    var body = Math.abs(last.close - last.open);
    var range = last.high - last.low || 1;
    var ratio = body / range;
    var dir = last.close > last.open ? "BUY" : last.close < last.open ? "SELL" : null;
    var consec = 0;
    for (var i = n - 1; i >= n - 5 && i > 0; i--) {
      var d = candles[i].close > candles[i].open ? "BUY" : candles[i].close < candles[i].open ? "SELL" : null;
      if (d === dir) consec++;
      else break;
    }
    var strong = (ratio >= 0.6 && body >= a * 0.5) || (ratio >= 0.55 && consec >= 2);
    return {
      strong: strong,
      dir: dir,
      status: strong ? "STRONG" : ratio >= 0.45 ? "MODERATE" : "WEAK",
      consec: consec,
      bodyRatio: ratio
    };
  }

  function breakout(candles) {
    if (!candles || candles.length < 16) return { ok: false, dir: null };
    var a = atr(candles, 14) || 0;
    var last = candles[candles.length - 1];
    var prior = candles.slice(-16, -1);
    var hi = Math.max.apply(null, prior.map(function (c) { return c.high; }));
    var lo = Math.min.apply(null, prior.map(function (c) { return c.low; }));
    var body = Math.abs(last.close - last.open);
    var range = last.high - last.low || 1;
    var disp = body / range >= 0.5;
    if (last.close > hi && disp) return { ok: true, dir: "BUY", level: hi };
    if (last.close < lo && disp) return { ok: true, dir: "SELL", level: lo };
    return { ok: false, dir: null, level: null, hi: hi, lo: lo };
  }

  function retestHolds(candles, dir, level) {
    if (!candles || !level || !dir) return { ok: false, quality: "NONE" };
    var a = atr(candles, 14) || 0;
    var last = candles[candles.length - 1];
    var near = Math.abs(last.close - level) <= a * 0.35 || Math.abs(last.low - level) <= a * 0.4 || Math.abs(last.high - level) <= a * 0.4;
    if (!near) return { ok: false, quality: "NOT_NEAR" };
    if (dir === "BUY") {
      var hold = last.close >= level - a * 0.15 && last.close >= last.open;
      return { ok: hold, quality: hold ? "RETEST HOLD" : "RETEST FAIL" };
    }
    var holdS = last.close <= level + a * 0.15 && last.close <= last.open;
    return { ok: holdS, quality: holdS ? "RETEST HOLD" : "RETEST FAIL" };
  }

  function analyzeTf(candles) {
    if (!candles || candles.length < 25) {
      return {
        strength: "NO MOMENTUM",
        score: 0,
        dir: "NEUTRAL",
        disp: false,
        late: false,
        early: false,
        atr: null,
        breakout: false,
        extensionATR: 0,
        last: null
      };
    }
    var struct = structureBias(candles);
    var liq = liquiditySweep(candles);
    var disp = displacement(candles);
    var bo = breakout(candles);
    var a = atr(candles, 14);
    var last = candles[candles.length - 1].close;
    var dir = "NEUTRAL";
    if (bo.ok) dir = bo.dir;
    else if (liq.swept === "SELL-SIDE SWEEP" && disp.dir === "BUY") dir = "BUY";
    else if (liq.swept === "BUY-SIDE SWEEP" && disp.dir === "SELL") dir = "SELL";
    else if (struct.bos) dir = struct.bias;
    else if (disp.strong) dir = disp.dir || "NEUTRAL";
    else if (struct.bias !== "NEUTRAL") dir = struct.bias;

    var score = 0;
    if (struct.bias !== "NEUTRAL") score += 12;
    if (struct.bos) score += 15;
    if (bo.ok) score += 18;
    if (disp.strong) score += 18;
    else if (disp.status === "MODERATE") score += 10;
    if (liq.swept) score += 15;
    if (dir !== "NEUTRAL" && disp.dir === dir) score += 10;
    score = Math.min(100, score);

    var impulseHigh = Math.max.apply(null, candles.slice(-8).map(function (c) { return c.high; }));
    var impulseLow = Math.min.apply(null, candles.slice(-8).map(function (c) { return c.low; }));
    var extensionATR = a ? (dir === "BUY" ? (last - impulseLow) / a : dir === "SELL" ? (impulseHigh - last) / a : 0) : 0;
    var late = extensionATR > CFG.maxExtensionATR || disp.consec >= 5;
    var early = disp.strong && disp.consec <= 2;
    if (late) score = Math.min(score, 70);

    var strength =
      late ? "EXHAUSTED" : score >= 80 ? "STRONG" : score >= 60 ? "BUILDING" : score >= 45 ? "WEAK" : "NO MOMENTUM";

    return {
      strength: strength,
      score: score,
      dir: dir,
      disp: disp.strong,
      late: late,
      early: early,
      atr: a,
      breakout: bo.ok,
      atrExpand: disp.strong,
      extensionATR: extensionATR,
      consec: disp.consec,
      last: last,
      structure: struct,
      liquidity: liq,
      displacement: disp,
      bo: bo
    };
  }

  function analyze(opts) {
    opts = opts || {};
    var symbol = opts.symbol || "XAUUSD";
    if (symbol !== "XAUUSD" && symbol !== "BTCUSD") {
      return {
        symbol: symbol,
        direction: "NEUTRAL",
        momentum: "NO MOMENTUM",
        score: 0,
        marketState: "UNSUPPORTED",
        status: "NO TRADE",
        model: null,
        entryTrigger: false,
        entry: null,
        sl: null,
        tp1: null,
        tp2: null,
        rr: null,
        retestLevel: null,
        confirms: [],
        blockers: ["XAUUSD / BTCUSD only"],
        why: ["Unsupported instrument for scalper"],
        heatmap: {},
        extensionLabel: "-"
      };
    }

    var bags = opts.bags || {};
    var m1 = analyzeTf(bags.M1 || []);
    var m5 = analyzeTf(bags.M5 || []);
    var m15 = analyzeTf(bags.M15 || []);
    var h1 = analyzeTf(bags.H1 || []);

    var primary = m5.score >= m1.score ? m5 : m1;
    var dir = "NEUTRAL";
    if (m15.dir === m5.dir && m5.dir !== "NEUTRAL") dir = m5.dir;
    else if (m5.dir !== "NEUTRAL" && (m15.dir === "NEUTRAL" || m15.dir === m5.dir)) dir = m5.dir;
    else if (m15.dir !== "NEUTRAL") dir = m15.dir;
    else if (m5.dir !== "NEUTRAL") dir = m5.dir;

    if (h1.dir !== "NEUTRAL" && dir !== "NEUTRAL" && h1.dir !== dir && h1.score >= 55) {
      if (!(m5.disp && m5.breakout && m5.score >= 75)) dir = "NEUTRAL";
    }

    var level = null;
    if (m5.bo && m5.bo.level != null) level = m5.bo.level;
    else if (m5.liquidity && m5.liquidity.level != null) level = m5.liquidity.level;
    else if (m5.structure && m5.structure.bos) level = dir === "BUY" ? m5.structure.swingHigh : m5.structure.swingLow;
    else if (m5.structure) level = dir === "BUY" ? m5.structure.swingLow : m5.structure.swingHigh;
    if (level == null && m5.bo) level = dir === "BUY" ? m5.bo.lo : m5.bo.hi;

    var retest = retestHolds(bags.M1 || bags.M5 || [], dir, level);

    var model = null;
    if (m5.breakout && m5.disp && !m5.late) model = "BREAKOUT + DISPLACEMENT";
    else if (retest.ok && m5.disp) model = "BREAKOUT RETEST";
    else if (m5.liquidity && m5.liquidity.swept && m5.disp) model = "LIQUIDITY SWEEP SCALP";
    else if (m5.disp && dir !== "NEUTRAL" && !m5.late) model = "DISPLACEMENT CONTINUATION";

    var score = Math.round(m1.score * 0.25 + m5.score * 0.4 + m15.score * 0.25 + h1.score * 0.1);
    if (dir === "NEUTRAL") score = Math.min(score, 45);
    if (primary.late || primary.extensionATR > CFG.maxExtensionATR) score = Math.min(score, 68);

    var momentum =
      primary.late ? "EXHAUSTED" : score >= 80 ? "STRONG" : score >= 60 ? "BUILDING" : score >= 48 ? "WEAK" : "NO MOMENTUM";

    var marketState = "QUIET";
    if (m5.breakout && m5.disp) marketState = "BREAKOUT";
    else if (m5.liquidity && m5.liquidity.swept) marketState = "SWEEP";
    else if (retest.ok) marketState = "RETEST";
    else if (m5.disp) marketState = "EXPANSION";
    else if (momentum === "BUILDING") marketState = "BUILDING";
    else if (primary.late) marketState = "EXTENDED";

    var blockers = [];
    var confirms = [];
    var state = "WAITING";

    if (score < CFG.minScoreWatch || momentum === "NO MOMENTUM") {
      state = "WAITING";
      blockers.push("No tradeable scalp momentum");
    } else if (primary.late || primary.extensionATR > CFG.maxExtensionATR) {
      state = "WAITING FOR PULLBACK";
      blockers.push("EXTENDED - do not chase");
      if (level != null) confirms.push("Watch retest @ " + Number(level).toFixed(2));
    } else if (m5.breakout) {
      state = "BREAKOUT DETECTED";
      confirms.push("Breakout with displacement");
    } else if (retest.ok) {
      state = "RETEST CONFIRMED";
      confirms.push(retest.quality);
    } else if (momentum === "BUILDING" || momentum === "STRONG") {
      state = "MOMENTUM BUILDING";
      confirms.push("Momentum " + momentum);
    }

    if (m5.liquidity && m5.liquidity.swept) confirms.push(m5.liquidity.swept);
    if (m5.structure && m5.structure.bos) confirms.push(m5.structure.bos);
    if (m5.disp) confirms.push("Displacement " + (m5.displacement && m5.displacement.status));

    var entryTrigger = false;
    if (
      score >= CFG.minScoreValid &&
      dir !== "NEUTRAL" &&
      model &&
      !primary.late &&
      primary.extensionATR <= CFG.maxExtensionATR &&
      (m5.breakout || retest.ok || (m5.disp && m5.liquidity && m5.liquidity.swept))
    ) {
      entryTrigger = true;
      state = "ENTRY CONFIRMED";
    } else if (score >= CFG.minScoreValid && model && !primary.late) {
      state = "ENTRY FORMING";
      if (!m5.breakout && !retest.ok) blockers.push("Need breakout, retest, or sweep confirmation");
    }

    if (score < CFG.minScoreValid) entryTrigger = false;

    var entry = primary.last;
    if ((state === "WAITING FOR PULLBACK" || state === "ENTRY FORMING") && level != null) {
      entry = level;
    }
    var sl = null, tp1 = null, tp2 = null, rr = null;
    if (dir === "BUY" && primary.atr) {
      var slBuy = m5.structure && m5.structure.swingLow != null ? m5.structure.swingLow : entry - primary.atr;
      sl = Math.min(slBuy, entry - primary.atr * 0.7) - primary.atr * 0.1;
      tp1 = entry + Math.abs(entry - sl) * 1.3;
      tp2 = entry + Math.abs(entry - sl) * 2.1;
    } else if (dir === "SELL" && primary.atr) {
      var slSell = m5.structure && m5.structure.swingHigh != null ? m5.structure.swingHigh : entry + primary.atr;
      sl = Math.max(slSell, entry + primary.atr * 0.7) + primary.atr * 0.1;
      tp1 = entry - Math.abs(entry - sl) * 1.3;
      tp2 = entry - Math.abs(entry - sl) * 2.1;
    }
    if (sl != null && tp1 != null) rr = Math.abs(tp1 - entry) / Math.abs(entry - sl);
    if (rr != null && rr < CFG.minRR) {
      entryTrigger = false;
      blockers.push("RR below " + CFG.minRR);
      if (state === "ENTRY CONFIRMED") state = "ENTRY FORMING";
    }

    var showLevels =
      entryTrigger ||
      state === "ENTRY FORMING" ||
      state === "RETEST CONFIRMED" ||
      state === "BREAKOUT DETECTED" ||
      state === "WAITING FOR PULLBACK" ||
      (score >= CFG.minScoreWatch && dir !== "NEUTRAL");

    var dp = symbol === "BTCUSD" ? 1 : 2;
    function rnd(v) {
      return v == null ? null : Number(Number(v).toFixed(dp));
    }

    var why = [];
    why.push("M15: " + m15.strength + " " + m15.dir);
    why.push("M5: " + m5.strength + " " + m5.dir + (m5.breakout ? " · BO" : ""));
    why.push("M1: " + m1.strength + " " + m1.dir);
    if (model) why.push("Model: " + model);
    if (m5.structure) why.push("Structure: " + m5.structure.pattern);
    if (level != null) why.push("Retest level: " + rnd(level));
    confirms.forEach(function (c) { why.push(c); });
    blockers.forEach(function (b) { why.push("BLOCK: " + b); });

    if (!entryTrigger && blockers.length === 0 && dir === "NEUTRAL") blockers.push("No aligned scalp direction");

    return {
      symbol: symbol,
      direction: dir,
      momentum: momentum,
      score: score,
      marketState: marketState,
      status: state,
      model: model,
      entryTrigger: entryTrigger,
      entry: showLevels ? rnd(entry) : null,
      sl: showLevels ? rnd(sl) : null,
      tp1: showLevels ? rnd(tp1) : null,
      tp2: showLevels ? rnd(tp2) : null,
      rr: showLevels && rr != null ? Number(rr.toFixed(2)) : null,
      retestLevel: rnd(level),
      swingHigh: m5.structure ? rnd(m5.structure.swingHigh) : null,
      swingLow: m5.structure ? rnd(m5.structure.swingLow) : null,
      confirms: confirms,
      blockers: blockers,
      why: why,
      heatmap: {
        M1: { strength: m1.strength, score: m1.score, dir: m1.dir },
        M5: { strength: m5.strength, score: m5.score, dir: m5.dir },
        M15: { strength: m15.strength, score: m15.score, dir: m15.dir },
        H1: { strength: h1.strength, score: h1.score, dir: h1.dir }
      },
      tfs: { M1: m1, M5: m5, M15: m15, H1: h1 },
      extensionATR: primary.extensionATR,
      extensionLabel: primary.extensionATR != null ? primary.extensionATR.toFixed(2) + " ATR" : "-",
      pa: true
    };
  }

  function barHtml(score) {
    var n = Math.max(1, Math.min(10, Math.round((score || 0) / 10)));
    var s = "";
    for (var i = 0; i < n; i++) s += "█";
    for (var j = n; j < 10; j++) s += "░";
    return s;
  }

  global.ApexMomentumScalper = {
    analyze: analyze,
    analyzeTf: analyzeTf,
    config: CFG,
    barHtml: barHtml
  };
})(typeof window !== "undefined" ? window : this);
