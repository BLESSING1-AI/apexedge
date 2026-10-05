/**
 * ApexEdge Entry Engine — multi-stage selective pipeline
 * QUALITY > FREQUENCY — calibrated to surface clear structure setups (not silent).
 * Uses real OHLC only. No profitability claims.
 * Copyright 2026 Rinoko Blessing Makaringe
 */
(function (global) {
  "use strict";

  var CFG = {
    /* Calibrated 2026-10-05: surface quality setups without spam.
       Watch 50 / Valid 62 / High 78 / minRR 1.3 */
    minScoreWatch: 50,
    minScoreValid: 62,
    minScoreHigh: 78,
    minRR: 1.3,
    weights: {
      htfBias: 15,
      structure: 15,
      liquidity: 15,
      location: 15,
      momentum: 10,
      fvg: 10,
      session: 5,
      volatility: 5,
      rr: 5,
      news: 5
    }
  };

  function ema(values, period) {
    if (!values || !values.length) return [];
    var k = 2 / (period + 1);
    var out = [];
    var e = values[0];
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
    var sum = 0;
    for (var j = trs.length - period; j < trs.length; j++) sum += trs[j];
    return sum / period;
  }

  function rsi(closes, period) {
    period = period || 14;
    if (!closes || closes.length < period + 1) return null;
    var gains = 0, losses = 0;
    for (var i = closes.length - period; i < closes.length; i++) {
      var d = closes[i] - closes[i - 1];
      if (d >= 0) gains += d;
      else losses -= d;
    }
    if (losses === 0) return 100;
    var rs = gains / losses;
    return 100 - 100 / (1 + rs);
  }

  function adxProxy(candles, period) {
    period = period || 14;
    if (!candles || candles.length < period + 2) return null;
    var dmPlus = 0, dmMinus = 0, trSum = 0;
    for (var i = candles.length - period; i < candles.length; i++) {
      var up = candles[i].high - candles[i - 1].high;
      var down = candles[i - 1].low - candles[i].low;
      dmPlus += up > down && up > 0 ? up : 0;
      dmMinus += down > up && down > 0 ? down : 0;
      var h = candles[i].high, l = candles[i].low, pc = candles[i - 1].close;
      trSum += Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    }
    if (trSum <= 0) return 0;
    var diPlus = (dmPlus / trSum) * 100;
    var diMinus = (dmMinus / trSum) * 100;
    var dx = Math.abs(diPlus - diMinus) / (diPlus + diMinus + 1e-9) * 100;
    return Math.min(100, dx);
  }

  function sessionInfo(symbol) {
    if (symbol === "BTCUSD") return { name: "24/7", ok: true, phase: "CRYPTO" };
    var h = new Date().getUTCHours();
    if (h >= 0 && h < 7) return { name: "ASIA", ok: true, phase: "ASIA" };
    if (h >= 7 && h < 12) return { name: "LONDON", ok: true, phase: "LONDON" };
    if (h >= 12 && h < 16) return { name: "LONDON / NY", ok: true, phase: "OVERLAP" };
    if (h >= 16 && h < 21) return { name: "NEW YORK", ok: true, phase: "NY" };
    return { name: "ASIA", ok: true, phase: "ASIA" };
  }

  function swingPoints(candles, lookback) {
    lookback = lookback || 5;
    var highs = [], lows = [];
    for (var i = lookback; i < candles.length - lookback; i++) {
      var isH = true, isL = true;
      for (var j = 1; j <= lookback; j++) {
        if (candles[i].high < candles[i - j].high || candles[i].high < candles[i + j].high) isH = false;
        if (candles[i].low > candles[i - j].low || candles[i].low > candles[i + j].low) isL = false;
      }
      if (isH) highs.push({ i: i, price: candles[i].high, time: candles[i].time });
      if (isL) lows.push({ i: i, price: candles[i].low, time: candles[i].time });
    }
    return { highs: highs, lows: lows };
  }

  function structureBias(candles) {
    if (!candles || candles.length < 30) {
      return { bias: "NEUTRAL", pattern: "INSUFFICIENT", bos: null, choch: null, mss: null };
    }
    var sw = swingPoints(candles, 3);
    var recentH = sw.highs.slice(-4);
    var recentL = sw.lows.slice(-4);
    var last = candles[candles.length - 1].close;
    var closes = candles.map(function (c) { return c.close; });
    var e21 = ema(closes, 21);
    var e50 = ema(closes, 50);
    var n = closes.length;
    var bullEma = e21[n - 1] > e50[n - 1] && last > e21[n - 1];
    var bearEma = e21[n - 1] < e50[n - 1] && last < e21[n - 1];
    var hh = recentH.length >= 2 && recentH[recentH.length - 1].price > recentH[recentH.length - 2].price;
    var hl = recentL.length >= 2 && recentL[recentL.length - 1].price > recentL[recentL.length - 2].price;
    var ll = recentL.length >= 2 && recentL[recentL.length - 1].price < recentL[recentL.length - 2].price;
    var lh = recentH.length >= 2 && recentH[recentH.length - 1].price < recentH[recentH.length - 2].price;
    var swingHigh = recentH.length ? recentH[recentH.length - 1].price : Math.max.apply(null, candles.slice(-20).map(function (c) { return c.high; }));
    var swingLow = recentL.length ? recentL[recentL.length - 1].price : Math.min.apply(null, candles.slice(-20).map(function (c) { return c.low; }));
    var bosBull = last > swingHigh * 0.9995 && candles[n - 2].close <= swingHigh;
    var bosBear = last < swingLow * 1.0005 && candles[n - 2].close >= swingLow;
    var body = Math.abs(candles[n - 1].close - candles[n - 1].open);
    var range = candles[n - 1].high - candles[n - 1].low || 1;
    var disp = body / range >= 0.55;
    var bias = "NEUTRAL";
    var pattern = "RANGE / MIXED";
    if (hh && hl) { bias = "BUY"; pattern = "HH → HL (bullish)"; }
    else if (ll && lh) { bias = "SELL"; pattern = "LL → LH (bearish)"; }
    else if (bullEma) { bias = "BUY"; pattern = "EMA bullish"; }
    else if (bearEma) { bias = "SELL"; pattern = "EMA bearish"; }
    var bos = null;
    if (bosBull && disp) bos = "BULLISH BOS";
    if (bosBear && disp) bos = "BEARISH BOS";
    var choch = null;
    if (bias === "BUY" && bosBear) choch = "BEARISH CHoCH";
    if (bias === "SELL" && bosBull) choch = "BULLISH CHoCH";
    var mss = null;
    if (bos && disp) mss = bos.replace("BOS", "MSS");
    return { bias: bias, pattern: pattern, bos: bos, choch: choch, mss: mss, swingHigh: swingHigh, swingLow: swingLow, displacement: disp, bullEma: bullEma, bearEma: bearEma };
  }

  function detectRegime(candles) {
    if (!candles || candles.length < 40) return { regime: "UNCLEAR", detail: "Insufficient data" };
    var closes = candles.map(function (c) { return c.close; });
    var n = closes.length;
    var last = closes[n - 1];
    var a = atr(candles, 14);
    var adx = adxProxy(candles, 14);
    var e21 = ema(closes, 21);
    var e50 = ema(closes, 50);
    var struct = structureBias(candles);
    var atrPct = a && last ? (a / last) * 100 : 0;
    var compression = Math.abs(e21[n - 1] - e50[n - 1]) / last < 0.0015;
    var slice = candles.slice(-20);
    var range20 = Math.max.apply(null, slice.map(function (c) { return c.high; })) - Math.min.apply(null, slice.map(function (c) { return c.low; }));
    var expanding = a && range20 > a * 3.5;
    if (adx != null && adx < 12 && compression) return { regime: "LOW VOLATILITY", detail: "Compression / low ADX" };
    if (atrPct > 1.2 || (adx != null && adx > 40 && expanding)) return { regime: "HIGH VOLATILITY", detail: "Expanded range / high ADX" };
    if (struct.bos && expanding) return { regime: "BREAKOUT", detail: struct.bos };
    if (struct.bias === "BUY" && struct.bullEma && (adx == null || adx > 14)) return { regime: "TRENDING BULLISH", detail: struct.pattern };
    if (struct.bias === "SELL" && struct.bearEma && (adx == null || adx > 14)) return { regime: "TRENDING BEARISH", detail: struct.pattern };
    if (compression || (adx != null && adx < 14)) return { regime: "RANGING", detail: "No clear directional structure" };
    return { regime: "UNCLEAR", detail: "Mixed signals — no forced bias" };
  }

  function liquidityAnalysis(candles) {
    if (!candles || candles.length < 30) return { status: "NO DATA", swept: null, level: null, equalHighs: false, equalLows: false };
    var n = candles.length;
    var last = candles[n - 1];
    var highs = candles.map(function (c) { return c.high; });
    var lows = candles.map(function (c) { return c.low; });
    var swingH = Math.max.apply(null, highs.slice(-20));
    var swingL = Math.min.apply(null, lows.slice(-20));
    var tol = last.close * 0.0005;
    var eqH = 0, eqL = 0;
    for (var i = n - 30; i < n - 1; i++) {
      if (i < 0) continue;
      if (Math.abs(candles[i].high - swingH) < tol) eqH++;
      if (Math.abs(candles[i].low - swingL) < tol) eqL++;
    }
    var swept = null, level = null;
    if (last.low < swingL - tol * 0.5 && last.close > swingL) { swept = "SELL-SIDE SWEPT"; level = swingL; }
    else if (last.high > swingH + tol * 0.5 && last.close < swingH) { swept = "BUY-SIDE SWEPT"; level = swingH; }
    var daySlice = candles.slice(-Math.min(candles.length, 96));
    var pdh = Math.max.apply(null, daySlice.map(function (c) { return c.high; }));
    var pdl = Math.min.apply(null, daySlice.map(function (c) { return c.low; }));
    return { status: swept || (eqH >= 2 || eqL >= 2 ? "LIQUIDITY BUILDUP" : "NO SWEEP"), swept: swept, level: level, swingHigh: swingH, swingLow: swingL, equalHighs: eqH >= 2, equalLows: eqL >= 2, pdh: pdh, pdl: pdl };
  }

  function detectFVGs(candles, maxAge) {
    maxAge = maxAge || 30;
    var fvgs = [];
    if (!candles || candles.length < 5) return fvgs;
    var start = Math.max(2, candles.length - maxAge);
    for (var i = start; i < candles.length; i++) {
      var c0 = candles[i - 2], c1 = candles[i - 1], c2 = candles[i];
      if (c0.high < c2.low) {
        var size = c2.low - c0.high;
        var body = Math.abs(c1.close - c1.open);
        var range = c1.high - c1.low || 1;
        if (body / range >= 0.5 && size > 0) {
          var mitigated = false;
          for (var j = i + 1; j < candles.length; j++) { if (candles[j].low <= c0.high + size * 0.5) { mitigated = true; break; } }
          fvgs.push({ type: "BULLISH", top: c2.low, bottom: c0.high, mid: (c2.low + c0.high) / 2, size: size, age: candles.length - 1 - i, mitigated: mitigated, time: c1.time });
        }
      }
      if (c0.low > c2.high) {
        var sizeB = c0.low - c2.high;
        var bodyB = Math.abs(c1.close - c1.open);
        var rangeB = c1.high - c1.low || 1;
        if (bodyB / rangeB >= 0.5 && sizeB > 0) {
          var mitigatedB = false;
          for (var k = i + 1; k < candles.length; k++) { if (candles[k].high >= c0.low - sizeB * 0.5) { mitigatedB = true; break; } }
          fvgs.push({ type: "BEARISH", top: c0.low, bottom: c2.high, mid: (c0.low + c2.high) / 2, size: sizeB, age: candles.length - 1 - i, mitigated: mitigatedB, time: c1.time });
        }
      }
    }
    return fvgs.filter(function (f) { return !f.mitigated && f.age <= maxAge; });
  }

  function momentumState(candles) {
    if (!candles || candles.length < 20) return { status: "—", early: false, late: false, rsi: null, disp: false };
    var closes = candles.map(function (c) { return c.close; });
    var n = closes.length;
    var r = rsi(closes, 14);
    var last = candles[n - 1];
    var body = Math.abs(last.close - last.open);
    var range = last.high - last.low || 1;
    var disp = body / range >= 0.6;
    var a = atr(candles, 14);
    var dir = last.close > last.open ? 1 : -1;
    var consec = 0;
    for (var i = n - 1; i >= n - 5 && i >= 0; i--) {
      var d = candles[i].close > candles[i].open ? 1 : -1;
      if (d === dir) consec++; else break;
    }
    var late = consec >= 4 || (r != null && ((dir > 0 && r > 78) || (dir < 0 && r < 22)));
    var early = disp && consec <= 2 && r != null && r > 40 && r < 70;
    var status = late ? "LATE / EXTENDED" : early ? "EARLY" : disp ? "ACTIVE" : "WEAK";
    return { status: status, early: early, late: late, rsi: r, disp: disp, consec: consec, atr: a };
  }

  function scoreBreakdown(parts) {
    var w = CFG.weights;
    var s = 0;
    s += (parts.htfBias || 0) * (w.htfBias / 15);
    s += (parts.structure || 0) * (w.structure / 15);
    s += (parts.liquidity || 0) * (w.liquidity / 15);
    s += (parts.location || 0) * (w.location / 15);
    s += (parts.momentum || 0) * (w.momentum / 10);
    s += (parts.fvg || 0) * (w.fvg / 10);
    s += (parts.session || 0) * (w.session / 5);
    s += (parts.volatility || 0) * (w.volatility / 5);
    s += (parts.rr || 0) * (w.rr / 5);
    s += (parts.news || 0) * (w.news / 5);
    var max = w.htfBias + w.structure + w.liquidity + w.location + w.momentum + w.fvg + w.session + w.volatility + w.rr + w.news;
    return Math.max(0, Math.min(100, Math.round((s / max) * 100)));
  }

  function analyze(opts) {
    opts = opts || {};
    var symbol = opts.symbol || "XAUUSD";
    var candles = opts.entryCandles || opts.candles || [];
    var htf = opts.htfCandles || candles;
    var quote = opts.quote || null;
    var newsPhase = opts.newsPhase || "NORMAL";
    var empty = {
      regime: "UNCLEAR", bias: "NEUTRAL", strategy: "—", score: 0, status: "NO DATA",
      momentum: "—", structure: "—", liquidity: "—", session: sessionInfo(symbol).name, news: newsPhase,
      entry: null, sl: null, tp1: null, tp2: null, rr: null, confirms: [], why: ["Insufficient candle history"],
      blockers: ["Need more OHLC history"], atr: null, rsi: null, swingHigh: null, swingLow: null,
      e9: null, e21: null, e50: null, e200: null, fvg: null, setupId: null, stages: {}
    };
    if (!candles || candles.length < 40) return empty;
    var closes = candles.map(function (c) { return c.close; });
    var n = closes.length;
    var last = closes[n - 1];
    var a = atr(candles, 14);
    var e9 = ema(closes, 9);
    var e21 = ema(closes, 21);
    var e50 = ema(closes, 50);
    var e200 = closes.length >= 200 ? ema(closes, 200) : null;
    var regimeObj = detectRegime(htf.length >= 40 ? htf : candles);
    var regime = regimeObj.regime;
    var htfStruct = structureBias(htf.length >= 30 ? htf : candles);
    var entryStruct = structureBias(candles);
    var bias = htfStruct.bias;
    if (bias === "NEUTRAL" && entryStruct.bias !== "NEUTRAL") bias = entryStruct.bias;
    if (regime === "UNCLEAR" && bias === "NEUTRAL") {
      if (htfStruct.bullEma || entryStruct.bullEma) bias = "BUY";
      else if (htfStruct.bearEma || entryStruct.bearEma) bias = "SELL";
    }
    var liq = liquidityAnalysis(candles);
    var fvgs = detectFVGs(candles, 25);
    var alignedFvg = null;
    for (var fi = fvgs.length - 1; fi >= 0; fi--) {
      var f = fvgs[fi];
      if (bias === "BUY" && f.type === "BULLISH") { alignedFvg = f; break; }
      if (bias === "SELL" && f.type === "BEARISH") { alignedFvg = f; break; }
    }
    var mom = momentumState(candles);
    var nearLiq = liq.swept != null;
    var nearFvg = alignedFvg && Math.abs(last - alignedFvg.mid) / last < 0.008;
    var nearSwing = (entryStruct.swingLow && Math.abs(last - entryStruct.swingLow) / last < 0.006) || (entryStruct.swingHigh && Math.abs(last - entryStruct.swingHigh) / last < 0.006);
    var goodLocation = nearLiq || nearFvg || nearSwing;
    var strategy = "WAIT";
    var model = null;
    if (liq.swept === "SELL-SIDE SWEPT" && bias !== "SELL" && (entryStruct.bos === "BULLISH BOS" || entryStruct.mss || mom.disp)) {
      model = "LIQUIDITY REVERSAL"; strategy = "LIQUIDITY REVERSAL LONG"; if (bias === "NEUTRAL") bias = "BUY";
    } else if (liq.swept === "BUY-SIDE SWEPT" && bias !== "BUY" && (entryStruct.bos === "BEARISH BOS" || entryStruct.mss || mom.disp)) {
      model = "LIQUIDITY REVERSAL"; strategy = "LIQUIDITY REVERSAL SHORT"; if (bias === "NEUTRAL") bias = "SELL";
    } else if (regime === "BREAKOUT" && entryStruct.bos && goodLocation) {
      model = "BREAKOUT"; strategy = entryStruct.bos.indexOf("BULL") >= 0 ? "BREAKOUT LONG" : "BREAKOUT SHORT";
      bias = entryStruct.bos.indexOf("BULL") >= 0 ? "BUY" : "SELL";
    } else if ((regime === "TRENDING BULLISH" || regime === "TRENDING BEARISH") && alignedFvg && !mom.late) {
      model = "TREND + FVG"; strategy = bias === "BUY" ? "TREND CONTINUATION LONG" : "TREND CONTINUATION SHORT";
    } else if (entryStruct.bos && htfStruct.bias !== "NEUTRAL" && htfStruct.bias === (entryStruct.bos.indexOf("BULL") >= 0 ? "BUY" : "SELL")) {
      model = "STRUCTURE BOS"; strategy = entryStruct.bos;
    } else if (!model && bias !== "NEUTRAL" && (entryStruct.bullEma || entryStruct.bearEma || entryStruct.pattern.indexOf("HH") >= 0 || entryStruct.pattern.indexOf("LL") >= 0)) {
      model = "STRUCTURE TREND";
      strategy = bias === "BUY" ? "STRUCTURE BIAS LONG" : "STRUCTURE BIAS SHORT";
    }
    var entry = last, sl = null, tp1 = null, tp2 = null, rr = null;
    if (bias === "BUY" && a) {
      var sweepBuf = liq.swept === "SELL-SIDE SWEPT" && liq.level ? liq.level : entryStruct.swingLow;
      sl = Math.min(sweepBuf != null ? sweepBuf : entry - a * 1.2, entry - a * 0.8) - a * 0.15;
      tp1 = entry + Math.abs(entry - sl) * 1.5;
      tp2 = entry + Math.abs(entry - sl) * 2.5;
      if (liq.swingHigh && liq.swingHigh > entry) tp1 = Math.min(tp1, liq.swingHigh);
    } else if (bias === "SELL" && a) {
      var sweepBufS = liq.swept === "BUY-SIDE SWEPT" && liq.level ? liq.level : entryStruct.swingHigh;
      sl = Math.max(sweepBufS != null ? sweepBufS : entry + a * 1.2, entry + a * 0.8) + a * 0.15;
      tp1 = entry - Math.abs(entry - sl) * 1.5;
      tp2 = entry - Math.abs(entry - sl) * 2.5;
      if (liq.swingLow && liq.swingLow < entry) tp1 = Math.max(tp1, liq.swingLow);
    }
    if (sl != null && tp2 != null) rr = Math.abs(tp2 - entry) / Math.abs(entry - sl);
    var chased = false;
    if (alignedFvg && Math.abs(last - alignedFvg.mid) / last > 0.012) chased = true;
    var parts = { htfBias: 0, structure: 0, liquidity: 0, location: 0, momentum: 0, fvg: 0, session: 0, volatility: 0, rr: 0, news: 0 };
    if (bias === "BUY" || bias === "SELL") parts.htfBias = 12;
    if (htfStruct.pattern.indexOf("HH") >= 0 || htfStruct.pattern.indexOf("LL") >= 0) parts.htfBias = 15;
    if (entryStruct.bos) parts.structure = 12;
    if (entryStruct.mss) parts.structure = 15;
    if (entryStruct.choch) parts.structure = Math.max(parts.structure, 10);
    if (!entryStruct.bos && bias !== "NEUTRAL") parts.structure = Math.max(parts.structure, 8);
    if (liq.swept) parts.liquidity = 15;
    else if (liq.equalHighs || liq.equalLows) parts.liquidity = 8;
    else if (liq.status === "LIQUIDITY BUILDUP") parts.liquidity = 6;
    if (goodLocation) parts.location = nearLiq && nearFvg ? 15 : 11; else parts.location = 5;
    if (mom.early) parts.momentum = 10;
    else if (mom.disp && !mom.late) parts.momentum = 7;
    else if (mom.late) parts.momentum = 2;
    else parts.momentum = 4;
    if (alignedFvg) parts.fvg = alignedFvg.age < 10 ? 10 : 7;
    var sess = sessionInfo(symbol);
    parts.session = sess.ok ? 5 : 1;
    if (regime === "HIGH VOLATILITY") parts.volatility = 2;
    else if (regime === "LOW VOLATILITY" || regime === "RANGING") parts.volatility = 2;
    else if (regime === "TRENDING BULLISH" || regime === "TRENDING BEARISH" || regime === "BREAKOUT") parts.volatility = 5;
    else parts.volatility = 3;
    if (rr != null && rr >= 2.5) parts.rr = 5;
    else if (rr != null && rr >= CFG.minRR) parts.rr = 4;
    else if (rr != null) parts.rr = 2;
    if (newsPhase === "NORMAL") parts.news = 5;
    else if (newsPhase === "POST-NEWS") parts.news = 3;
    else if (newsPhase === "PRE-NEWS") parts.news = 1;
    var score = scoreBreakdown(parts);
    var blockers = [], soft = [], confirms = [], why = [];
    if (regime === "UNCLEAR") soft.push("Regime UNCLEAR (structure still weighed)"); else confirms.push("Regime: " + regime);
    if (bias === "NEUTRAL" && !model) blockers.push("No directional bias");
    else if (bias !== "NEUTRAL") confirms.push("Bias: " + bias);
    if (!entryStruct.bos && !entryStruct.mss && !liq.swept && !alignedFvg) {
      if (bias === "NEUTRAL") blockers.push("No structure / liquidity / FVG confluence");
      else soft.push("Limited confluence tools — structure bias only");
    } else {
      if (entryStruct.bos) confirms.push(entryStruct.bos);
      if (entryStruct.mss) confirms.push(entryStruct.mss);
      if (liq.swept) confirms.push(liq.swept);
      if (alignedFvg) confirms.push(alignedFvg.type + " FVG");
      if (!entryStruct.bos && !liq.swept && !alignedFvg && bias !== "NEUTRAL") confirms.push(entryStruct.pattern || "Structure bias");
    }
    if (!goodLocation) soft.push("Entry location not ideal"); else confirms.push("Location OK");
    if (mom.late) soft.push("Momentum extended — reduce size / wait pullback");
    if (chased) blockers.push("Price too far from ideal zone (anti-chase)");
    if (rr != null && rr < CFG.minRR) soft.push("RR below " + CFG.minRR);
    else if (rr != null) confirms.push("RR 1:" + rr.toFixed(2));
    if (newsPhase === "NEWS") blockers.push("News window — no blind entry");
    else if (newsPhase === "PRE-NEWS") soft.push("Pre-news — elevated event risk");
    if (sess.ok) confirms.push("Session: " + sess.name);
    why.push(regimeObj.detail || regime);
    why.push(htfStruct.pattern);
    if (liq.swept) why.push("Liquidity: " + liq.swept);
    if (alignedFvg) why.push("Unmitigated " + alignedFvg.type + " FVG age " + alignedFvg.age);
    if (mom.status) why.push("Momentum: " + mom.status);
    if (model) why.push("Model: " + model);
    var hardCount = blockers.length;
    var status = "NO TRADE";
    var entryTrigger = false;
    if (hardCount === 0 && score >= CFG.minScoreHigh && (model || bias !== "NEUTRAL") && (mom.early || (mom.disp && !mom.late))) {
      status = "HIGH-CONFLUENCE SETUP"; entryTrigger = true;
    } else if (hardCount === 0 && score >= CFG.minScoreValid && (model || (bias !== "NEUTRAL" && confirms.length >= 2))) {
      status = "SETUP FORMING — WAIT";
      var lastC = candles[n - 1];
      var bullBar = lastC.close > lastC.open;
      if (bias === "BUY" && (bullBar || mom.disp) && !mom.late) entryTrigger = true;
      if (bias === "SELL" && (!bullBar || mom.disp) && !mom.late) entryTrigger = true;
      if (entryTrigger) status = "SIGNAL READY";
    } else if (score >= CFG.minScoreWatch && hardCount === 0 && bias !== "NEUTRAL") {
      status = "WATCH";
    } else if (score >= CFG.minScoreWatch && hardCount <= 1 && soft.length <= 3 && bias !== "NEUTRAL") {
      status = "WATCH";
    } else {
      status = "NO TRADE";
    }
    if (blockers.some(function (b) { return b.indexOf("News") >= 0 || b.indexOf("chase") >= 0; })) {
      entryTrigger = false;
      if (status.indexOf("SIGNAL") >= 0 || status.indexOf("HIGH") >= 0) status = "NO TRADE";
    }
    if (status === "NO TRADE" && (blockers.length || soft.length)) {
      why = why.concat(blockers.map(function (b) { return "BLOCK: " + b; }));
      why = why.concat(soft.map(function (b) { return "NOTE: " + b; }));
    } else if (soft.length) {
      why = why.concat(soft.map(function (b) { return "NOTE: " + b; }));
    }
    blockers = blockers.concat(soft);
    var setupId = null;
    if (model && liq.level) setupId = symbol + "|" + model + "|" + Math.round(liq.level * 100);
    else if (model && alignedFvg) setupId = symbol + "|" + model + "|FVG|" + Math.round(alignedFvg.mid * 100);
    var showLevels = status !== "NO DATA" && bias !== "NEUTRAL" && (status !== "NO TRADE" || score >= CFG.minScoreWatch);
    return {
      regime: regime, bias: bias, strategy: strategy, score: score, status: status,
      momentum: mom.status + (mom.rsi != null ? " · RSI " + mom.rsi.toFixed(0) : ""),
      structure: entryStruct.pattern + (entryStruct.bos ? " · " + entryStruct.bos : ""),
      liquidity: liq.status + (liq.swingHigh != null ? " · H " + liq.swingHigh.toFixed(2) + " / L " + liq.swingLow.toFixed(2) : ""),
      session: sess.name, news: newsPhase,
      entry: showLevels ? entry : null, sl: showLevels ? sl : null, tp1: showLevels ? tp1 : null, tp2: showLevels ? tp2 : null,
      rr: showLevels && rr != null ? rr : null, confirms: confirms, why: why, blockers: blockers,
      atr: a, rsi: mom.rsi, swingHigh: entryStruct.swingHigh, swingLow: entryStruct.swingLow,
      e9: e9, e21: e21, e50: e50, e200: e200, fvg: alignedFvg, setupId: setupId, entryTrigger: entryTrigger, model: model,
      stages: { regime: regime, htfBias: bias, structure: entryStruct.bos || entryStruct.pattern, liquidity: liq.status, location: goodLocation ? "OK" : "WEAK", momentum: mom.status, fvg: alignedFvg ? alignedFvg.type : "NONE", score: score },
      scoreParts: parts
    };
  }

  global.ApexEntryEngine = {
    analyze: analyze,
    config: CFG,
    detectRegime: detectRegime,
    structureBias: structureBias,
    liquidityAnalysis: liquidityAnalysis,
    detectFVGs: detectFVGs
  };
})(typeof window !== "undefined" ? window : global);
