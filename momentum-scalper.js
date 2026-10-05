/**
 * ApexEdge Momentum Scalper — independent short-term momentum module
 * XAUUSD + BTCUSD + WTIUSD. Does not modify main entry engine.
 * QUALITY over spam — calibrated for tradeable momentum setups.
 * Copyright 2026 Rinoko Blessing Makaringe
 */
(function (global) {
  "use strict";

  var CFG = {
    minScoreWatch: 45,
    minScoreValid: 62,
    minScoreHigh: 78,
    maxExtensionATR: 2.4,
    minPullbackATR: 0.2,
    maxPullbackATR: 1.25,
    weights: {
      strength: 20,
      displacement: 15,
      emaAlign: 15,
      adx: 10,
      atrExpand: 10,
      breakout: 10,
      pullback: 10,
      volume: 5,
      structure: 5
    }
  };

  function ema(values, period) {
    if (!values || !values.length) return [];
    var k = 2 / (period + 1), out = [], e = values[0];
    for (var i = 0; i < values.length; i++) {
      e = i === 0 ? values[0] : values[i] * k + e * (1 - k);
      out.push(e);
    }
    return out;
  }

  function atr(candles, period) {
    period = period || 14;
    if (!candles || candles.length < period + 1) return null;
    var trs = [];
    for (var i = 1; i < candles.length; i++) {
      var h = candles[i].high, l = candles[i].low, pc = candles[i - 1].close;
      trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
    }
    var s = 0;
    for (var j = trs.length - period; j < trs.length; j++) s += trs[j];
    return s / period;
  }

  function rsi(closes, period) {
    period = period || 14;
    if (!closes || closes.length < period + 1) return null;
    var g = 0, l = 0;
    for (var i = closes.length - period; i < closes.length; i++) {
      var d = closes[i] - closes[i - 1];
      if (d >= 0) g += d; else l -= d;
    }
    if (l === 0) return 100;
    return 100 - 100 / (1 + g / l);
  }

  function adxProxy(candles, period) {
    period = period || 14;
    if (!candles || candles.length < period + 2) return null;
    var dmP = 0, dmM = 0, trS = 0;
    for (var i = candles.length - period; i < candles.length; i++) {
      var up = candles[i].high - candles[i - 1].high;
      var dn = candles[i - 1].low - candles[i].low;
      dmP += up > dn && up > 0 ? up : 0;
      dmM += dn > up && dn > 0 ? dn : 0;
      var h = candles[i].high, l = candles[i].low, pc = candles[i - 1].close;
      trS += Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    }
    if (trS <= 0) return 0;
    var diP = (dmP / trS) * 100, diM = (dmM / trS) * 100;
    return Math.min(100, Math.abs(diP - diM) / (diP + diM + 1e-9) * 100);
  }

  function classifyStrength(score, late, early) {
    if (late) return "EXHAUSTED";
    if (score >= 85) return "EXTREME";
    if (score >= 72) return "STRONG";
    if (score >= 55) return "BUILDING";
    if (score >= 40) return "WEAK";
    return "NO MOMENTUM";
  }

  function analyzeTf(candles) {
    if (!candles || candles.length < 30) {
      return {
        strength: "NO MOMENTUM", score: 0, dir: "NEUTRAL",
        disp: false, late: false, early: false, atr: null, rsi: null, adx: null
      };
    }
    var closes = candles.map(function (c) { return c.close; });
    var n = closes.length;
    var last = closes[n - 1];
    var a = atr(candles, 14);
    var r = rsi(closes, 14);
    var adx = adxProxy(candles, 14);
    var e9 = ema(closes, 9);
    var e21 = ema(closes, 21);
    var e50 = ema(closes, 50);
    var c = candles[n - 1];
    var body = Math.abs(c.close - c.open);
    var range = c.high - c.low || 1;
    var disp = body / range >= 0.55 && a && body >= a * 0.5;
    var dir = c.close > c.open ? "BUY" : c.close < c.open ? "SELL" : "NEUTRAL";
    var consec = 0;
    for (var i = n - 1; i >= n - 6 && i > 0; i--) {
      var d = candles[i].close > candles[i].open ? "BUY" : candles[i].close < candles[i].open ? "SELL" : "NEUTRAL";
      if (d === dir && dir !== "NEUTRAL") consec++;
      else break;
    }
    var bullEma = e9[n - 1] > e21[n - 1] && e21[n - 1] > e50[n - 1];
    var bearEma = e9[n - 1] < e21[n - 1] && e21[n - 1] < e50[n - 1];
    if (bullEma) dir = "BUY";
    else if (bearEma) dir = "SELL";
    var emaSep = Math.abs(e9[n - 1] - e21[n - 1]) / last;
    var atrExpand = false;
    if (a && candles.length > 30) {
      var aSlow = atr(candles.slice(0, -5), 14);
      atrExpand = aSlow && a > aSlow * 1.12;
    }
    var slice = candles.slice(-21, -1);
    var rh = Math.max.apply(null, slice.map(function (x) { return x.high; }));
    var rl = Math.min.apply(null, slice.map(function (x) { return x.low; }));
    var breakout = (dir === "BUY" && c.close > rh) || (dir === "SELL" && c.close < rl);
    var late = consec >= 5 || (r != null && ((dir === "BUY" && r > 80) || (dir === "SELL" && r < 20)));
    var early = disp && consec <= 2 && r != null && r > 40 && r < 70;

    var sStrength = Math.min(20, (disp ? 8 : 2) + consec * 2 + (emaSep > 0.001 ? 4 : 0));
    var sDisp = disp ? 15 : body / range > 0.4 ? 8 : 3;
    var sEma = (dir === "BUY" && bullEma) || (dir === "SELL" && bearEma) ? 15 : (dir === "BUY" && e9[n - 1] > e21[n - 1]) || (dir === "SELL" && e9[n - 1] < e21[n - 1]) ? 9 : 3;
    var sAdx = adx == null ? 5 : adx > 25 ? 10 : adx > 16 ? 7 : 3;
    var sAtr = atrExpand ? 10 : 4;
    var sBo = breakout ? 10 : 3;
    var sPb = 5;
    var sVol = 3;
    var sStruct = (dir === "BUY" && last > e21[n - 1]) || (dir === "SELL" && last < e21[n - 1]) ? 5 : 2;

    var raw = sStrength + sDisp + sEma + sAdx + sAtr + sBo + sPb + sVol + sStruct;
    var max = 20 + 15 + 15 + 10 + 10 + 10 + 10 + 5 + 5;
    var score = Math.round((raw / max) * 100);
    if (late) score = Math.min(score, 72);
    var strength = classifyStrength(score, late, early);

    var impulseHigh = Math.max.apply(null, candles.slice(-8).map(function (x) { return x.high; }));
    var impulseLow = Math.min.apply(null, candles.slice(-8).map(function (x) { return x.low; }));
    var extensionATR = a ? (dir === "BUY" ? (last - impulseLow) / a : (impulseHigh - last) / a) : 0;

    return {
      strength: strength, score: score, dir: dir, disp: disp, late: late, early: early,
      atr: a, rsi: r, adx: adx, breakout: breakout, atrExpand: atrExpand,
      bullEma: bullEma, bearEma: bearEma, rangeHigh: rh, rangeLow: rl,
      extensionATR: extensionATR, consec: consec, e9: e9[n - 1], e21: e21[n - 1], last: last
    };
  }

  function detectPullback(candles, dir, a) {
    if (!candles || candles.length < 10 || !a || dir === "NEUTRAL") {
      return { valid: false, quality: "NONE", depthATR: 0 };
    }
    var n = candles.length;
    var last = candles[n - 1];
    var extreme = dir === "BUY"
      ? Math.max.apply(null, candles.slice(-12).map(function (c) { return c.high; }))
      : Math.min.apply(null, candles.slice(-12).map(function (c) { return c.low; }));
    var depth = dir === "BUY" ? (extreme - last.close) / a : (last.close - extreme) / a;
    if (depth < CFG.minPullbackATR) return { valid: false, quality: "TOO_SHALLOW", depthATR: depth };
    if (depth > CFG.maxPullbackATR) return { valid: false, quality: "TOO_DEEP", depthATR: depth };
    var body = Math.abs(last.close - last.open);
    var range = last.high - last.low || 1;
    var oppDisp = body / range >= 0.55 && ((dir === "BUY" && last.close < last.open) || (dir === "SELL" && last.close > last.open));
    if (oppDisp && body > a * 0.7) return { valid: false, quality: "OPPOSITE_DISPLACEMENT", depthATR: depth };
    var cont = (dir === "BUY" && last.close > last.open) || (dir === "SELL" && last.close < last.open);
    return {
      valid: depth >= CFG.minPullbackATR && depth <= CFG.maxPullbackATR && !oppDisp,
      quality: cont ? "HEALTHY_CONT" : "HEALTHY",
      depthATR: depth,
      continuationBar: cont
    };
  }

  function analyze(opts) {
    opts = opts || {};
    var symbol = opts.symbol || "XAUUSD";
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

    var pb = detectPullback(bags.M1 || bags.M5 || [], dir, primary.atr);

    var marketState = "QUIET";
    if (primary.atrExpand && primary.disp) marketState = "EXPANSION";
    else if (primary.breakout) marketState = "BREAKOUT";
    else if (pb.valid) marketState = "PULLBACK";
    else if (primary.strength === "BUILDING" || primary.strength === "STRONG") marketState = "BUILDING";
    else if (primary.late) marketState = "EXTENDED";

    var model = null;
    if (primary.breakout && (m15.dir === dir || m15.dir === "NEUTRAL") && !primary.late) model = "BREAKOUT MOMENTUM";
    else if (pb.valid && pb.quality.indexOf("HEALTHY") >= 0 && (m5.strength === "STRONG" || m5.strength === "BUILDING" || m15.strength === "STRONG" || m15.strength === "BUILDING")) model = "PULLBACK MOMENTUM";
    else if (primary.disp && !primary.late && (m15.dir === dir || m5.dir === dir)) model = "CONTINUATION";
    else if (dir !== "NEUTRAL" && (m5.strength === "STRONG" || m5.strength === "BUILDING") && primary.disp) model = "MOMENTUM BURST";

    var score = Math.round(m1.score * 0.25 + m5.score * 0.4 + m15.score * 0.25 + h1.score * 0.1);
    if (dir === "NEUTRAL") score = Math.min(score, 48);
    if (primary.late || primary.extensionATR > CFG.maxExtensionATR) score = Math.min(score, 70);

    var strength = classifyStrength(score, primary.late, primary.early);

    var state = "WAITING";
    var blockers = [];
    var confirms = [];

    if (strength === "NO MOMENTUM" || score < CFG.minScoreWatch) {
      state = "WAITING";
      blockers.push("No real momentum yet");
    } else if (strength === "WEAK" || strength === "BUILDING") {
      state = "MOMENTUM BUILDING";
      confirms.push("Momentum " + strength);
    } else if (primary.breakout) {
      state = "BREAKOUT DETECTED";
      confirms.push("Breakout confirmed");
    }

    if (primary.extensionATR > CFG.maxExtensionATR || primary.late) {
      state = "WAITING FOR PULLBACK";
      blockers.push("EXTENDED — do not chase");
    } else if (pb.valid && state !== "WAITING") {
      state = "PULLBACK CONFIRMED";
      confirms.push("Pullback " + pb.quality);
    }

    var entryTrigger = false;
    if (
      score >= CFG.minScoreValid &&
      dir !== "NEUTRAL" &&
      model &&
      !primary.late &&
      primary.extensionATR <= CFG.maxExtensionATR &&
      (pb.valid ? pb.continuationBar || pb.valid : primary.disp)
    ) {
      entryTrigger = true;
      state = "ENTRY CONFIRMED";
    } else if (score >= CFG.minScoreValid && model && !primary.late) {
      state = state === "PULLBACK CONFIRMED" ? "ENTRY FORMING" : (state === "WAITING" ? "ENTRY FORMING" : state);
      if (!pb.valid && !primary.breakout && !primary.disp) blockers.push("Entry trigger not confirmed");
      if (primary.breakout && !pb.valid && primary.extensionATR > 1.2) {
        blockers.push("Breakout extended — wait retest/pullback");
        state = "WAITING FOR PULLBACK";
      }
    }

    if (score < CFG.minScoreValid) {
      entryTrigger = false;
      if (score < CFG.minScoreWatch) state = "WAITING";
    }

    var entry = primary.last;
    var sl = null, tp1 = null, tp2 = null, rr = null;
    if (dir === "BUY" && primary.atr) {
      sl = entry - primary.atr * 0.9;
      if (pb.valid && bags.M1 && bags.M1.length) {
        var swingL = Math.min.apply(null, bags.M1.slice(-8).map(function (c) { return c.low; }));
        sl = Math.min(sl, swingL - primary.atr * 0.1);
      }
      tp1 = entry + Math.abs(entry - sl) * 1.2;
      tp2 = entry + Math.abs(entry - sl) * 2.0;
    } else if (dir === "SELL" && primary.atr) {
      sl = entry + primary.atr * 0.9;
      if (pb.valid && bags.M1 && bags.M1.length) {
        var swingH = Math.max.apply(null, bags.M1.slice(-8).map(function (c) { return c.high; }));
        sl = Math.max(sl, swingH + primary.atr * 0.1);
      }
      tp1 = entry - Math.abs(entry - sl) * 1.2;
      tp2 = entry - Math.abs(entry - sl) * 2.0;
    }
    if (sl != null && tp1 != null) rr = Math.abs(tp1 - entry) / Math.abs(entry - sl);

    var showLevels = entryTrigger || state === "ENTRY FORMING" || state === "PULLBACK CONFIRMED" || state === "BREAKOUT DETECTED" || (score >= CFG.minScoreWatch && dir !== "NEUTRAL");

    var why = [];
    why.push("M15: " + m15.strength + " " + m15.dir);
    why.push("M5: " + m5.strength + " " + m5.dir + (m5.breakout ? " · BO" : ""));
    why.push("M1: " + m1.strength + " " + m1.dir);
    if (model) why.push("Model: " + model);
    if (pb.valid) why.push("Pullback depth " + pb.depthATR.toFixed(2) + " ATR");
    confirms.forEach(function (c) { why.push(c); });
    blockers.forEach(function (b) { why.push("BLOCK: " + b); });

    return {
      symbol: symbol,
      direction: dir,
      momentum: strength,
      score: score,
      marketState: marketState,
      status: state,
      model: model,
      entryTrigger: entryTrigger,
      entry: showLevels ? entry : null,
      sl: showLevels ? sl : null,
      tp1: showLevels ? tp1 : null,
      tp2: showLevels ? tp2 : null,
      rr: showLevels && rr != null ? Number(rr.toFixed(2)) : null,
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
      pullback: pb,
      extensionATR: primary.extensionATR,
      extensionLabel: primary.extensionATR != null ? primary.extensionATR.toFixed(2) + " ATR" : "—"
    };
  }

  function barHtml(score) {
    var n = Math.max(1, Math.min(10, Math.round((score || 0) / 10)));
    return "█".repeat(n) + "░".repeat(10 - n);
  }

  global.ApexMomentumScalper = {
    analyze: analyze,
    analyzeTf: analyzeTf,
    config: CFG,
    barHtml: barHtml
  };
})(typeof window !== "undefined" ? window : global);
