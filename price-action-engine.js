/**
 * ApexEdge Price Action Engine
 * PRICE → STRUCTURE → LIQUIDITY → DISPLACEMENT → CONFIRMATION → ENTRY
 * Entry / SL / TP from structure & liquidity — not ATR fabrications.
 */
(function (global) {
  "use strict";

  var MIN_RR = 1.8;
  var LOOKBACK_SWING = 4;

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

  function swings(candles, lb) {
    lb = lb || LOOKBACK_SWING;
    var highs = [], lows = [];
    if (!candles || candles.length < lb * 2 + 3) return { highs: highs, lows: lows };
    for (var i = lb; i < candles.length - lb; i++) {
      var isH = true, isL = true;
      for (var j = 1; j <= lb; j++) {
        if (candles[i].high <= candles[i - j].high || candles[i].high <= candles[i + j].high) isH = false;
        if (candles[i].low >= candles[i - j].low || candles[i].low >= candles[i + j].low) isL = false;
      }
      if (isH) highs.push({ i: i, price: candles[i].high, time: candles[i].time });
      if (isL) lows.push({ i: i, price: candles[i].low, time: candles[i].time });
    }
    return { highs: highs, lows: lows };
  }

  function structure(candles) {
    if (!candles || candles.length < 40) {
      return { bias: "NEUTRAL", pattern: "INSUFFICIENT", bos: null, choch: null, mss: null,
        swingHigh: null, swingLow: null, hh: false, hl: false, lh: false, ll: false, displacement: false };
    }
    var sw = swings(candles, LOOKBACK_SWING);
    var rh = sw.highs.slice(-4), rl = sw.lows.slice(-4);
    var last = candles[candles.length - 1];
    var a = atr(candles, 14) || last.close * 0.001;
    var minBreak = a * 0.25;
    var hh = rh.length >= 2 && rh[rh.length - 1].price > rh[rh.length - 2].price;
    var hl = rl.length >= 2 && rl[rl.length - 1].price > rl[rl.length - 2].price;
    var ll = rl.length >= 2 && rl[rl.length - 1].price < rl[rl.length - 2].price;
    var lh = rh.length >= 2 && rh[rh.length - 1].price < rh[rh.length - 2].price;
    var swingHigh = rh.length ? rh[rh.length - 1].price : Math.max.apply(null, candles.slice(-20).map(function (c) { return c.high; }));
    var swingLow = rl.length ? rl[rl.length - 1].price : Math.min.apply(null, candles.slice(-20).map(function (c) { return c.low; }));
    var body = Math.abs(last.close - last.open);
    var range = last.high - last.low || 1;
    var strongBody = body / range >= 0.55;
    var bos = null;
    if (last.close > swingHigh + minBreak * 0.15 && strongBody) bos = "BULLISH BOS";
    if (last.close < swingLow - minBreak * 0.15 && strongBody) bos = "BEARISH BOS";
    var bias = "NEUTRAL", pattern = "RANGE / MIXED";
    if (hh && hl) { bias = "BUY"; pattern = "HH → HL"; }
    else if (ll && lh) { bias = "SELL"; pattern = "LL → LH"; }
    else if (hh) { bias = "BUY"; pattern = "Higher high forming"; }
    else if (ll) { bias = "SELL"; pattern = "Lower low forming"; }
    var choch = null;
    if (bias === "BUY" && bos === "BEARISH BOS") choch = "BEARISH CHoCH";
    if (bias === "SELL" && bos === "BULLISH BOS") choch = "BULLISH CHoCH";
    var mss = null;
    if (bos && strongBody) mss = bos.replace("BOS", "MSS");
    if (choch && strongBody) mss = choch.replace("CHoCH", "MSS");
    return { bias: bias, pattern: pattern, bos: bos, choch: choch, mss: mss,
      swingHigh: swingHigh, swingLow: swingLow, hh: hh, hl: hl, lh: lh, ll: ll, displacement: strongBody, swings: sw };
  }

  function liquidity(candles) {
    if (!candles || candles.length < 30) {
      return { status: "NO DATA", swept: null, level: null, equalHighs: false, equalLows: false };
    }
    var n = candles.length, last = candles[n - 1];
    var a = atr(candles, 14) || last.close * 0.001;
    var tol = a * 0.2;
    function rangeHiLo(slice) {
      var hi = -Infinity, lo = Infinity;
      for (var i = 0; i < slice.length; i++) {
        if (slice[i].high > hi) hi = slice[i].high;
        if (slice[i].low < lo) lo = slice[i].low;
      }
      return { hi: hi, lo: lo };
    }
    var day = rangeHiLo(candles.slice(-Math.min(n, 96)));
    var week = rangeHiLo(candles.slice(-Math.min(n, 480)));
    var sess = rangeHiLo(candles.slice(-Math.min(n, 24)));
    var swing = rangeHiLo(candles.slice(-20));
    var eqH = 0, eqL = 0;
    for (var i = n - 25; i < n - 1; i++) {
      if (i < 0) continue;
      if (Math.abs(candles[i].high - swing.hi) < tol) eqH++;
      if (Math.abs(candles[i].low - swing.lo) < tol) eqL++;
    }
    var swept = null, level = null;
    if (last.high > swing.hi + tol * 0.3 && last.close < swing.hi) { swept = "BUY-SIDE LIQUIDITY SWEEP"; level = swing.hi; }
    else if (last.high > day.hi + tol * 0.2 && last.close < day.hi) { swept = "BUY-SIDE LIQUIDITY SWEEP"; level = day.hi; }
    else if (last.low < swing.lo - tol * 0.3 && last.close > swing.lo) { swept = "SELL-SIDE LIQUIDITY SWEEP"; level = swing.lo; }
    else if (last.low < day.lo - tol * 0.2 && last.close > day.lo) { swept = "SELL-SIDE LIQUIDITY SWEEP"; level = day.lo; }
    return {
      status: swept || (eqH >= 2 || eqL >= 2 ? "LIQUIDITY BUILDUP" : "NO SWEEP"),
      swept: swept, level: level, swingHigh: swing.hi, swingLow: swing.lo,
      equalHighs: eqH >= 2, equalLows: eqL >= 2,
      pdh: day.hi, pdl: day.lo, pwh: week.hi, pwl: week.lo,
      sessionHigh: sess.hi, sessionLow: sess.lo, buySide: swing.hi, sellSide: swing.lo
    };
  }

  function displacement(candles) {
    if (!candles || candles.length < 5) return { strong: false, dir: null, status: "WEAK", consec: 0, bodyRatio: 0 };
    var n = candles.length, last = candles[n - 1];
    var body = Math.abs(last.close - last.open);
    var range = last.high - last.low || 1;
    var bodyRatio = body / range;
    var a = atr(candles, 14) || range;
    var large = body > a * 0.9;
    var dir = last.close > last.open ? "BUY" : last.close < last.open ? "SELL" : null;
    var consec = 0;
    for (var i = n - 1; i >= n - 5 && i > 0; i--) {
      var d = candles[i].close > candles[i].open ? "BUY" : candles[i].close < candles[i].open ? "SELL" : null;
      if (d === dir) consec++; else break;
    }
    var strong = (bodyRatio >= 0.6 && large) || (bodyRatio >= 0.55 && consec >= 2);
    var status = strong ? "STRONG" : bodyRatio >= 0.45 ? "MODERATE" : "WEAK";
    return { strong: strong, dir: dir, status: status, consec: consec, bodyRatio: bodyRatio };
  }

  function detectFVGs(candles, maxAge) {
    maxAge = maxAge || 30;
    var out = [];
    if (!candles || candles.length < 5) return out;
    var a = atr(candles, 14) || 0;
    var minGap = a * 0.15;
    var start = Math.max(2, candles.length - maxAge);
    for (var i = start; i < candles.length; i++) {
      var c0 = candles[i - 2], c1 = candles[i - 1], c2 = candles[i];
      var body1 = Math.abs(c1.close - c1.open);
      var range1 = c1.high - c1.low || 1;
      var impulse = body1 / range1 >= 0.5;
      if (c0.high < c2.low) {
        var size = c2.low - c0.high;
        if (size >= minGap && impulse) {
          var mitigated = false, partial = false;
          for (var j = i + 1; j < candles.length; j++) {
            if (candles[j].low <= c0.high) { mitigated = true; break; }
            if (candles[j].low <= c0.high + size * 0.5) partial = true;
          }
          out.push({ type: "BULLISH", top: c2.low, bottom: c0.high, mid: (c2.low + c0.high) / 2,
            size: size, age: candles.length - 1 - i, mitigated: mitigated, partial: partial && !mitigated,
            fresh: !mitigated && !partial, time: c1.time });
        }
      }
      if (c0.low > c2.high) {
        var sizeB = c0.low - c2.high;
        if (sizeB >= minGap && impulse) {
          var mitigatedB = false, partialB = false;
          for (var k = i + 1; k < candles.length; k++) {
            if (candles[k].high >= c0.low) { mitigatedB = true; break; }
            if (candles[k].high >= c0.low - sizeB * 0.5) partialB = true;
          }
          out.push({ type: "BEARISH", top: c0.low, bottom: c2.high, mid: (c0.low + c2.high) / 2,
            size: sizeB, age: candles.length - 1 - i, mitigated: mitigatedB, partial: partialB && !mitigatedB,
            fresh: !mitigatedB && !partialB, time: c1.time });
        }
      }
    }
    return out.filter(function (f) { return !f.mitigated && f.age <= maxAge; });
  }

  function zones(candles) {
    var demand = null, supply = null;
    if (!candles || candles.length < 20) return { demand: demand, supply: supply };
    for (var i = candles.length - 3; i >= Math.max(0, candles.length - 40); i--) {
      var c = candles[i];
      var body = Math.abs(c.close - c.open);
      var range = c.high - c.low || 1;
      if (body / range < 0.5) continue;
      if (c.close > c.open && !demand) demand = { top: c.high, bottom: c.low, mid: (c.high + c.low) / 2, type: "DEMAND" };
      if (c.close < c.open && !supply) supply = { top: c.high, bottom: c.low, mid: (c.high + c.low) / 2, type: "SUPPLY" };
      if (demand && supply) break;
    }
    return { demand: demand, supply: supply };
  }

  function premiumDiscount(candles, struct) {
    if (!struct || struct.swingHigh == null || struct.swingLow == null) return { position: "EQUILIBRIUM", pct: 50 };
    var last = candles[candles.length - 1].close;
    var range = struct.swingHigh - struct.swingLow;
    if (range <= 0) return { position: "EQUILIBRIUM", pct: 50 };
    var pct = ((last - struct.swingLow) / range) * 100;
    var position = pct >= 70 ? "PREMIUM" : pct <= 30 ? "DISCOUNT" : "EQUILIBRIUM";
    return { position: position, pct: Math.round(pct) };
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

  function classifySetup(execStruct, htfStruct, liq, disp, fvgs, newsPhase) {
    var setup = null, direction = "NEUTRAL", why = [];
    var alignedFvg = null;
    for (var i = fvgs.length - 1; i >= 0; i--) {
      if (fvgs[i].fresh || fvgs[i].partial) { alignedFvg = fvgs[i]; break; }
    }
    if (liq.swept === "BUY-SIDE LIQUIDITY SWEEP" && (execStruct.choch === "BEARISH CHoCH" || execStruct.bos === "BEARISH BOS" || (disp.strong && disp.dir === "SELL"))) {
      setup = "LIQUIDITY SWEEP REVERSAL"; direction = "SELL";
      why.push("Buy-side liquidity swept");
      if (execStruct.choch) why.push(execStruct.choch);
      if (disp.strong) why.push("Bearish displacement");
    } else if (liq.swept === "SELL-SIDE LIQUIDITY SWEEP" && (execStruct.choch === "BULLISH CHoCH" || execStruct.bos === "BULLISH BOS" || (disp.strong && disp.dir === "BUY"))) {
      setup = "LIQUIDITY LOW REVERSAL"; direction = "BUY";
      why.push("Sell-side liquidity swept");
      if (execStruct.choch) why.push(execStruct.choch);
      if (disp.strong) why.push("Bullish displacement");
    } else if (execStruct.bos && disp.strong) {
      var bosDir = execStruct.bos.indexOf("BULL") >= 0 ? "BUY" : "SELL";
      if (htfStruct.bias === bosDir || htfStruct.bias === "NEUTRAL") {
        setup = "BOS CONTINUATION"; direction = bosDir;
        why.push(execStruct.bos); why.push("Displacement confirms");
        if (htfStruct.bias === bosDir) why.push("HTF aligned " + htfStruct.bias);
      }
    } else if (alignedFvg && disp.status !== "WEAK") {
      var fvgDir = alignedFvg.type === "BULLISH" ? "BUY" : "SELL";
      if (htfStruct.bias === fvgDir || htfStruct.bias === "NEUTRAL" || execStruct.bias === fvgDir) {
        setup = "FVG RETEST"; direction = fvgDir;
        why.push(alignedFvg.type + " FVG");
        if (alignedFvg.fresh) why.push("Fresh imbalance");
      }
    }
    if (newsPhase === "IMMINENT" || newsPhase === "LIVE") why.push("High-impact news window — reaction must confirm");
    return { setup: setup, direction: direction, why: why, fvg: alignedFvg };
  }

  function scorePA(parts) {
    var s = 0;
    s += Math.min(20, parts.structure || 0);
    s += Math.min(20, parts.liquidity || 0);
    s += Math.min(15, parts.sweep || 0);
    s += Math.min(15, parts.displacement || 0);
    s += Math.min(10, parts.fvg || 0);
    s += Math.min(10, parts.mtf || 0);
    s += Math.min(5, parts.pd || 0);
    s += Math.min(5, parts.session || 0);
    return Math.max(0, Math.min(100, Math.round(s)));
  }

  function grade(score) {
    if (score >= 90) return "A+";
    if (score >= 80) return "A";
    if (score >= 70) return "B";
    if (score >= 60) return "WEAK";
    return "NO TRADE";
  }

  function noData(msg) {
    return {
      regime: "UNCLEAR", bias: "NEUTRAL", strategy: "—", model: null, score: 0, grade: "NO TRADE",
      status: "NO DATA", momentum: "—", structure: "—", liquidity: "—", session: "—", news: "NORMAL",
      entry: null, sl: null, tp1: null, tp2: null, tp3: null, rr: null, confirms: [],
      why: [msg], blockers: [msg], invalidation: null, atr: null, swingHigh: null, swingLow: null,
      fvg: null, pa: true, stages: {}
    };
  }

  function buildLevels(dir, candles, execStruct, liq, zn, fvg, a, last) {
    var out = {
      entry: null, sl: null, tp1: null, tp2: null, tp3: null, rr: null,
      invalidation: "", entrySource: "", slSource: "", tpSource: ""
    };
    if (dir !== "BUY" && dir !== "SELL") return out;
    if (!a || a <= 0) a = last * 0.001;
    var buf = a * 0.12;

    if (dir === "BUY") {
      var entry = null, entrySource = "";
      if (fvg && fvg.type === "BULLISH" && fvg.mid != null) {
        entry = fvg.mid; entrySource = "Bullish FVG mid";
      } else if (zn && zn.demand && zn.demand.mid != null) {
        entry = zn.demand.mid; entrySource = "Demand zone";
      } else if (liq && liq.swept === "SELL-SIDE LIQUIDITY SWEEP" && liq.level != null) {
        entry = liq.level + buf * 0.5; entrySource = "Sell-side sweep reclaim";
      } else if (execStruct && execStruct.swingLow != null) {
        entry = execStruct.swingLow + buf; entrySource = "HL / swing-low retest";
      } else {
        entry = last; entrySource = "Market (BOS continuation)";
      }

      var invLow = null, slSource = "";
      if (liq && liq.swept === "SELL-SIDE LIQUIDITY SWEEP" && liq.level != null) {
        invLow = liq.level; slSource = "Beyond swept sell-side liquidity";
      } else if (zn && zn.demand && zn.demand.bottom != null) {
        invLow = zn.demand.bottom; slSource = "Below demand zone";
      } else if (execStruct && execStruct.swingLow != null) {
        invLow = execStruct.swingLow; slSource = "Below protected swing low";
      } else {
        invLow = entry - a; slSource = "Structure buffer";
      }
      var sl = invLow - buf;
      if (sl >= entry) sl = entry - buf * 2;

      var targets = [];
      function pushT(p, label) {
        if (p == null || !isFinite(p) || p <= entry) return;
        targets.push({ p: p, label: label });
      }
      if (liq) {
        pushT(liq.swingHigh, "Swing high liquidity");
        pushT(liq.sessionHigh, "Session high");
        pushT(liq.pdh, "Day high (PDH)");
        pushT(liq.pwh, "Week high (PWH)");
        if (liq.equalHighs && liq.buySide) pushT(liq.buySide, "Equal highs / buy-side");
      }
      if (execStruct && execStruct.swingHigh != null) pushT(execStruct.swingHigh, "Structure swing high");
      if (zn && zn.supply && zn.supply.mid != null) pushT(zn.supply.mid, "Supply zone");
      targets.sort(function (x, y) { return x.p - y.p; });
      var uniq = [];
      for (var i = 0; i < targets.length; i++) {
        if (!uniq.length || targets[i].p - uniq[uniq.length - 1].p > a * 0.25) uniq.push(targets[i]);
      }
      var tp1 = uniq[0] ? uniq[0].p : entry + Math.abs(entry - sl) * 1.8;
      var tp2 = uniq[1] ? uniq[1].p : (uniq[0] ? uniq[0].p + a : entry + Math.abs(entry - sl) * 2.8);
      var tp3 = uniq[2] ? uniq[2].p : (tp2 + a);
      var tpSource = (uniq[0] ? uniq[0].label : "Measured from risk") +
        (uniq[1] ? " → " + uniq[1].label : "") +
        (uniq[2] ? " → " + uniq[2].label : "");
      var rr = Math.abs(entry - sl) > 0 ? Math.abs(tp1 - entry) / Math.abs(entry - sl) : null;
      out.entry = entry; out.sl = sl; out.tp1 = tp1; out.tp2 = tp2; out.tp3 = tp3; out.rr = rr;
      out.entrySource = entrySource; out.slSource = slSource; out.tpSource = tpSource;
      out.invalidation = "Close below " + Number(sl).toFixed(2) + " (" + slSource + ")";
      return out;
    }

    var entryS = null, entrySourceS = "";
    if (fvg && fvg.type === "BEARISH" && fvg.mid != null) {
      entryS = fvg.mid; entrySourceS = "Bearish FVG mid";
    } else if (zn && zn.supply && zn.supply.mid != null) {
      entryS = zn.supply.mid; entrySourceS = "Supply zone";
    } else if (liq && liq.swept === "BUY-SIDE LIQUIDITY SWEEP" && liq.level != null) {
      entryS = liq.level - buf * 0.5; entrySourceS = "Buy-side sweep reclaim";
    } else if (execStruct && execStruct.swingHigh != null) {
      entryS = execStruct.swingHigh - buf; entrySourceS = "LH / swing-high retest";
    } else {
      entryS = last; entrySourceS = "Market (BOS continuation)";
    }

    var invHigh = null, slSourceS = "";
    if (liq && liq.swept === "BUY-SIDE LIQUIDITY SWEEP" && liq.level != null) {
      invHigh = liq.level; slSourceS = "Beyond swept buy-side liquidity";
    } else if (zn && zn.supply && zn.supply.top != null) {
      invHigh = zn.supply.top; slSourceS = "Above supply zone";
    } else if (execStruct && execStruct.swingHigh != null) {
      invHigh = execStruct.swingHigh; slSourceS = "Above protected swing high";
    } else {
      invHigh = entryS + a; slSourceS = "Structure buffer";
    }
    var slS = invHigh + buf;
    if (slS <= entryS) slS = entryS + buf * 2;

    var targetsS = [];
    function pushS(p, label) {
      if (p == null || !isFinite(p) || p >= entryS) return;
      targetsS.push({ p: p, label: label });
    }
    if (liq) {
      pushS(liq.swingLow, "Swing low liquidity");
      pushS(liq.sessionLow, "Session low");
      pushS(liq.pdl, "Day low (PDL)");
      pushS(liq.pwl, "Week low (PWL)");
      if (liq.equalLows && liq.sellSide) pushS(liq.sellSide, "Equal lows / sell-side");
    }
    if (execStruct && execStruct.swingLow != null) pushS(execStruct.swingLow, "Structure swing low");
    if (zn && zn.demand && zn.demand.mid != null) pushS(zn.demand.mid, "Demand zone");
    targetsS.sort(function (x, y) { return y.p - x.p; });
    var uniqS = [];
    for (var j = 0; j < targetsS.length; j++) {
      if (!uniqS.length || uniqS[uniqS.length - 1].p - targetsS[j].p > a * 0.25) uniqS.push(targetsS[j]);
    }
    var tp1s = uniqS[0] ? uniqS[0].p : entryS - Math.abs(entryS - slS) * 1.8;
    var tp2s = uniqS[1] ? uniqS[1].p : (uniqS[0] ? uniqS[0].p - a : entryS - Math.abs(entryS - slS) * 2.8);
    var tp3s = uniqS[2] ? uniqS[2].p : (tp2s - a);
    var tpSourceS = (uniqS[0] ? uniqS[0].label : "Measured from risk") +
      (uniqS[1] ? " → " + uniqS[1].label : "") +
      (uniqS[2] ? " → " + uniqS[2].label : "");
    var rrS = Math.abs(entryS - slS) > 0 ? Math.abs(entryS - tp1s) / Math.abs(entryS - slS) : null;
    out.entry = entryS; out.sl = slS; out.tp1 = tp1s; out.tp2 = tp2s; out.tp3 = tp3s; out.rr = rrS;
    out.entrySource = entrySourceS; out.slSource = slSourceS; out.tpSource = tpSourceS;
    out.invalidation = "Close above " + Number(slS).toFixed(2) + " (" + slSourceS + ")";
    return out;
  }

  function analyze(opts) {
    opts = opts || {};
    var symbol = opts.symbol || "XAUUSD";
    if (symbol !== "XAUUSD" && symbol !== "BTCUSD") return noData("Unsupported instrument — XAUUSD / BTCUSD only");
    var candles = opts.entryCandles || opts.candles || [];
    var htf = opts.htfCandles || candles;
    var newsPhase = opts.newsPhase || "NORMAL";
    if (!candles || candles.length < 40) return noData("Insufficient OHLC history for price-action analysis");

    var last = candles[candles.length - 1].close;
    var a = atr(candles, 14);
    var execStruct = structure(candles);
    var htfStruct = structure(htf.length >= 40 ? htf : candles);
    var liq = liquidity(candles);
    var disp = displacement(candles);
    var fvgs = detectFVGs(candles, 30);
    var zn = zones(candles);
    var pd = premiumDiscount(candles, execStruct);
    var sess = sessionInfo(symbol);
    var classified = classifySetup(execStruct, htfStruct, liq, disp, fvgs, newsPhase);

    var parts = { structure: 0, liquidity: 0, sweep: 0, displacement: 0, fvg: 0, mtf: 0, pd: 0, session: 0 };
    if (execStruct.bias !== "NEUTRAL") parts.structure += 10;
    if (execStruct.bos || execStruct.choch || execStruct.mss) parts.structure += 10;
    if (liq.status !== "NO DATA") parts.liquidity += 8;
    if (liq.equalHighs || liq.equalLows) parts.liquidity += 6;
    if (liq.pdh) parts.liquidity += 6;
    if (liq.swept) parts.sweep = 15;
    if (disp.strong) parts.displacement = 15;
    else if (disp.status === "MODERATE") parts.displacement = 8;
    if (classified.fvg) parts.fvg = classified.fvg.fresh ? 10 : 6;
    if (htfStruct.bias !== "NEUTRAL" && htfStruct.bias === classified.direction) parts.mtf = 10;
    else if (htfStruct.bias === "NEUTRAL") parts.mtf = 4;
    if (classified.direction === "BUY" && pd.position === "DISCOUNT") parts.pd = 5;
    if (classified.direction === "SELL" && pd.position === "PREMIUM") parts.pd = 5;
    if (pd.position === "EQUILIBRIUM") parts.pd = 2;
    if (sess.phase === "OVERLAP" || sess.phase === "LONDON" || sess.phase === "NY" || sess.phase === "CRYPTO") parts.session = 5;
    else parts.session = 2;

    var score = scorePA(parts);
    var g = grade(score);
    var blockers = [];
    if (!classified.setup) blockers.push("No confirmed price-action setup");
    if (!disp.strong && !liq.swept) blockers.push("No displacement and no liquidity sweep");
    if (htfStruct.bias !== "NEUTRAL" && classified.direction !== "NEUTRAL" && htfStruct.bias !== classified.direction)
      blockers.push("HTF structure conflicts with execution direction");
    if (newsPhase === "IMMINENT") blockers.push("High-impact news imminent — wait for reaction");

    var levels = buildLevels(classified.direction, candles, execStruct, liq, zn, classified.fvg, a, last);
    var entry = levels.entry;
    var sl = levels.sl;
    var tp1 = levels.tp1;
    var tp2 = levels.tp2;
    var tp3 = levels.tp3;
    var rr = levels.rr;
    var invalidation = levels.invalidation || "";

    if (rr != null && rr < MIN_RR) blockers.push("Risk/reward below minimum " + MIN_RR);

    var tradeable = classified.setup && classified.direction !== "NEUTRAL" && score >= 70 && blockers.length === 0 && rr != null && rr >= MIN_RR;
    var status;
    if (tradeable && score >= 90) status = "A+ SETUP";
    else if (tradeable && score >= 80) status = "A SETUP";
    else if (tradeable) status = "B SETUP";
    else if (classified.direction !== "NEUTRAL" && score >= 60) status = "WATCH — incomplete confirmation";
    else status = "NO TRADE";
    if (status === "NO TRADE" && blockers.length === 0) blockers.push("Conditions do not meet hard entry requirements");

    var confirms = [];
    if (classified.setup) confirms.push(classified.setup);
    if (liq.swept) confirms.push(liq.swept);
    if (execStruct.bos) confirms.push(execStruct.bos);
    if (execStruct.choch) confirms.push(execStruct.choch);
    if (disp.strong) confirms.push("Displacement " + disp.status);
    if (levels.entrySource) confirms.push("Entry: " + levels.entrySource);
    if (levels.slSource) confirms.push("SL: " + levels.slSource);

    var why = (classified.why || []).slice();
    why.push("Structure: " + execStruct.pattern);
    why.push("Liquidity: " + liq.status);
    why.push("Displacement: " + disp.status);
    if (levels.entrySource) why.push("Entry: " + levels.entrySource);
    if (levels.slSource) why.push("SL: " + levels.slSource);
    if (levels.tpSource) why.push("TP path: " + levels.tpSource);
    why.push("Score " + score + "/100 · Grade " + g);
    blockers.forEach(function (b) { why.push("BLOCK: " + b); });

    var showLevels = tradeable || (classified.direction !== "NEUTRAL" && score >= 60);

    return {
      regime: execStruct.bias === "BUY" ? "BULLISH STRUCTURE" : execStruct.bias === "SELL" ? "BEARISH STRUCTURE" : "RANGING",
      bias: tradeable ? classified.direction : classified.direction !== "NEUTRAL" && score >= 60 ? classified.direction : "NEUTRAL",
      strategy: classified.setup || "—",
      model: classified.setup || null,
      score: score,
      grade: g,
      status: status,
      momentum: disp.status,
      structure: execStruct.pattern + (execStruct.bos ? " · " + execStruct.bos : "") + (execStruct.choch ? " · " + execStruct.choch : ""),
      liquidity: liq.status,
      session: sess.name,
      news: newsPhase,
      entry: showLevels ? entry : null,
      sl: showLevels ? sl : null,
      tp1: showLevels ? tp1 : null,
      tp2: showLevels ? tp2 : null,
      tp3: showLevels ? tp3 : null,
      rr: rr != null ? Number(rr.toFixed(2)) : null,
      confirms: confirms,
      why: why,
      blockers: blockers,
      invalidation: invalidation || null,
      entrySource: levels.entrySource || null,
      slSource: levels.slSource || null,
      tpSource: levels.tpSource || null,
      atr: a,
      swingHigh: execStruct.swingHigh,
      swingLow: execStruct.swingLow,
      fvg: classified.fvg,
      premiumDiscount: pd,
      displacement: disp,
      liqDetail: liq,
      htfBias: htfStruct.bias,
      setupId: classified.setup ? classified.setup + "_" + symbol + "_" + classified.direction : null,
      pa: true,
      stages: { structure: execStruct, liquidity: liq, displacement: disp, fvgs: fvgs.slice(-5), zones: zn, premiumDiscount: pd }
    };
  }

  global.ApexPriceAction = {
    analyze: analyze,
    buildLevels: buildLevels,
    structure: structure,
    liquidity: liquidity,
    displacement: displacement,
    detectFVGs: detectFVGs,
    MIN_RR: MIN_RR
  };
})(typeof window !== "undefined" ? window : this);
