/**
 * ApexEdge Price Action Engine
 * PRICE → STRUCTURE → LIQUIDITY → DISPLACEMENT → CONFIRMATION → ENTRY
 * Entry / SL / TP from structure & liquidity — risk sized to the market.
 */
(function (global) {
  "use strict";

  var MIN_RR = 1.5;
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

    // Structure bias fallback — show direction when market has a clear lean
    if (!setup && (execStruct.bias === "BUY" || execStruct.bias === "SELL")) {
      setup = "STRUCTURE BIAS";
      direction = execStruct.bias;
      why.push("Structure " + (execStruct.pattern || direction));
      if (htfStruct && htfStruct.bias === direction) why.push("Higher timeframe aligned");
      if (disp && disp.dir === direction) why.push("Displacement leans " + direction);
      else if (disp && disp.status === "MODERATE") why.push("Moderate momentum");
    } else if (!setup && disp && disp.strong && (disp.dir === "BUY" || disp.dir === "SELL")) {
      setup = "DISPLACEMENT";
      direction = disp.dir;
      why.push("Strong displacement " + disp.dir);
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
    var buf = Math.max(a * 0.08, last * 0.00015);
    var maxRisk = a * 1.35;
    var minRisk = a * 0.35;
    var minRR = 1.5;
    var targetR1 = 1.8;
    var targetR2 = 3.0;

    function clampRisk(entry, sl, isBuy) {
      var risk = Math.abs(entry - sl);
      if (risk > maxRisk) {
        sl = isBuy ? entry - maxRisk : entry + maxRisk;
        return { sl: sl, note: "Risk capped to ~1.35 ATR (structure was too wide)" };
      }
      if (risk < minRisk) {
        sl = isBuy ? entry - minRisk : entry + minRisk;
        return { sl: sl, note: "Risk floored to ~0.35 ATR" };
      }
      return { sl: sl, note: null };
    }

    function ensureTargets(entry, sl, isBuy, structural) {
      var risk = Math.abs(entry - sl) || a;
      var sorted = (structural || []).filter(function (t) {
        return t && isFinite(t.p) && (isBuy ? t.p > entry : t.p < entry);
      });
      sorted.sort(function (x, y) { return isBuy ? x.p - y.p : y.p - x.p; });
      var uniq = [];
      for (var i = 0; i < sorted.length; i++) {
        if (!uniq.length || Math.abs(sorted[i].p - uniq[uniq.length - 1].p) > a * 0.2) uniq.push(sorted[i]);
      }
      var labels = [];
      var minTp1 = isBuy ? entry + risk * minRR : entry - risk * minRR;
      var defTp1 = isBuy ? entry + risk * targetR1 : entry - risk * targetR1;
      var defTp2 = isBuy ? entry + risk * targetR2 : entry - risk * targetR2;
      var defTp3 = isBuy ? entry + risk * (targetR2 + 1.2) : entry - risk * (targetR2 + 1.2);
      var tp1 = null;
      for (var j = 0; j < uniq.length; j++) {
        var ok = isBuy ? uniq[j].p >= minTp1 : uniq[j].p <= minTp1;
        if (ok) { tp1 = uniq[j].p; labels.push(uniq[j].label); break; }
      }
      if (tp1 == null) { tp1 = defTp1; labels.push("Measured 1.8R"); }
      var tp2 = null;
      for (var k = 0; k < uniq.length; k++) {
        var farther = isBuy ? uniq[k].p > tp1 + a * 0.15 : uniq[k].p < tp1 - a * 0.15;
        if (farther) { tp2 = uniq[k].p; labels.push(uniq[k].label); break; }
      }
      if (tp2 == null) { tp2 = defTp2; labels.push("Measured 3R"); }
      if (liq) {
        if (isBuy && liq.pdh != null && liq.pdh > tp2) { tp2 = liq.pdh; if (labels.indexOf("Day high (PDH)") < 0) labels.push("Day high (PDH)"); }
        if (!isBuy && liq.pdl != null && liq.pdl < tp2) { tp2 = liq.pdl; if (labels.indexOf("Day low (PDL)") < 0) labels.push("Day low (PDL)"); }
      }
      var tp3 = uniq.length >= 2 ? (isBuy ? Math.max(tp2 + a, uniq[uniq.length - 1].p) : Math.min(tp2 - a, uniq[uniq.length - 1].p)) : defTp3;
      if (liq) {
        if (isBuy && liq.pwh != null && liq.pwh > tp3) tp3 = liq.pwh;
        if (!isBuy && liq.pwl != null && liq.pwl < tp3) tp3 = liq.pwl;
      }
      var rr = risk > 0 ? Math.abs(tp1 - entry) / risk : null;
      return { tp1: tp1, tp2: tp2, tp3: tp3, rr: rr, tpSource: labels.slice(0, 3).join(" → ") || "Price-action targets" };
    }

    if (dir === "BUY") {
      var entry = null, entrySource = "";
      if (fvg && fvg.type === "BULLISH" && fvg.mid != null) { entry = fvg.mid; entrySource = "Bullish FVG mid"; }
      else if (zn && zn.demand && zn.demand.mid != null) { entry = zn.demand.mid; entrySource = "Demand zone"; }
      else if (liq && liq.swept === "SELL-SIDE LIQUIDITY SWEEP" && liq.level != null) { entry = liq.level + buf * 0.5; entrySource = "Sell-side sweep reclaim"; }
      else if (execStruct && execStruct.swingLow != null) { entry = execStruct.swingLow + buf; entrySource = "HL / swing-low retest"; }
      else { entry = last; entrySource = "Market (structure continuation)"; }

      var invLow = null, slSource = "";
      if (liq && liq.swept === "SELL-SIDE LIQUIDITY SWEEP" && liq.level != null) { invLow = liq.level; slSource = "Beyond swept sell-side liquidity"; }
      else if (zn && zn.demand && zn.demand.bottom != null) { invLow = zn.demand.bottom; slSource = "Below demand zone"; }
      else if (execStruct && execStruct.swingLow != null) { invLow = execStruct.swingLow; slSource = "Below protected swing low"; }
      else { invLow = entry - a; slSource = "ATR structure buffer"; }
      var sl = invLow - buf;
      if (sl >= entry) sl = entry - buf * 2;
      var riskFix = clampRisk(entry, sl, true);
      sl = riskFix.sl;
      if (riskFix.note) slSource = slSource + " · " + riskFix.note;

      var structural = [];
      if (liq) {
        structural.push({ p: liq.swingHigh, label: "Swing high liquidity" });
        structural.push({ p: liq.sessionHigh, label: "Session high" });
        structural.push({ p: liq.pdh, label: "Day high (PDH)" });
        structural.push({ p: liq.pwh, label: "Week high (PWH)" });
        if (liq.equalHighs && liq.buySide) structural.push({ p: liq.buySide, label: "Equal highs" });
      }
      if (execStruct && execStruct.swingHigh != null) structural.push({ p: execStruct.swingHigh, label: "Structure swing high" });
      if (zn && zn.supply && zn.supply.mid != null) structural.push({ p: zn.supply.mid, label: "Supply zone" });

      var t = ensureTargets(entry, sl, true, structural);
      out.entry = entry; out.sl = sl; out.tp1 = t.tp1; out.tp2 = t.tp2; out.tp3 = t.tp3; out.rr = t.rr;
      out.entrySource = entrySource; out.slSource = slSource; out.tpSource = t.tpSource;
      out.invalidation = "Close below " + Number(sl).toFixed(2) + " (" + slSource + ")";
      return out;
    }

    var entryS = null, entrySourceS = "";
    if (fvg && fvg.type === "BEARISH" && fvg.mid != null) { entryS = fvg.mid; entrySourceS = "Bearish FVG mid"; }
    else if (zn && zn.supply && zn.supply.mid != null) { entryS = zn.supply.mid; entrySourceS = "Supply zone"; }
    else if (liq && liq.swept === "BUY-SIDE LIQUIDITY SWEEP" && liq.level != null) { entryS = liq.level - buf * 0.5; entrySourceS = "Buy-side sweep reclaim"; }
    else if (execStruct && execStruct.swingHigh != null) { entryS = execStruct.swingHigh - buf; entrySourceS = "LH / swing-high retest"; }
    else { entryS = last; entrySourceS = "Market (structure continuation)"; }

    var invHigh = null, slSourceS = "";
    if (liq && liq.swept === "BUY-SIDE LIQUIDITY SWEEP" && liq.level != null) { invHigh = liq.level; slSourceS = "Beyond swept buy-side liquidity"; }
    else if (zn && zn.supply && zn.supply.top != null) { invHigh = zn.supply.top; slSourceS = "Above supply zone"; }
    else if (execStruct && execStruct.swingHigh != null) { invHigh = execStruct.swingHigh; slSourceS = "Above protected swing high"; }
    else { invHigh = entryS + a; slSourceS = "ATR structure buffer"; }
    var slS = invHigh + buf;
    if (slS <= entryS) slS = entryS + buf * 2;
    var riskFixS = clampRisk(entryS, slS, false);
    slS = riskFixS.sl;
    if (riskFixS.note) slSourceS = slSourceS + " · " + riskFixS.note;

    var structuralS = [];
    if (liq) {
      structuralS.push({ p: liq.swingLow, label: "Swing low liquidity" });
      structuralS.push({ p: liq.sessionLow, label: "Session low" });
      structuralS.push({ p: liq.pdl, label: "Day low (PDL)" });
      structuralS.push({ p: liq.pwl, label: "Week low (PWL)" });
      if (liq.equalLows && liq.sellSide) structuralS.push({ p: liq.sellSide, label: "Equal lows" });
    }
    if (execStruct && execStruct.swingLow != null) structuralS.push({ p: execStruct.swingLow, label: "Structure swing low" });
    if (zn && zn.demand && zn.demand.mid != null) structuralS.push({ p: zn.demand.mid, label: "Demand zone" });

    var tS = ensureTargets(entryS, slS, false, structuralS);
    out.entry = entryS; out.sl = slS; out.tp1 = tS.tp1; out.tp2 = tS.tp2; out.tp3 = tS.tp3; out.rr = tS.rr;
    out.entrySource = entrySourceS; out.slSource = slSourceS; out.tpSource = tS.tpSource;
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

    var scoreParts = {
      structure: execStruct.bias !== "NEUTRAL" ? 18 : 6,
      liquidity: liq.swept ? 18 : liq.status === "LIQUIDITY BUILDUP" ? 10 : 4,
      sweep: liq.swept ? 14 : 0,
      displacement: disp.strong ? 14 : disp.status === "MODERATE" ? 8 : 2,
      fvg: classified.fvg ? 8 : 0,
      mtf: htfStruct.bias === classified.direction && classified.direction !== "NEUTRAL" ? 10 : htfStruct.bias === "NEUTRAL" ? 4 : 0,
      pd: (classified.direction === "BUY" && pd.position === "DISCOUNT") || (classified.direction === "SELL" && pd.position === "PREMIUM") ? 5 : 2,
      session: sess.ok ? 4 : 0
    };
    if (classified.setup) scoreParts.structure += 4;
    var score = scorePA(scoreParts);
    var g = grade(score);

    var levels = buildLevels(classified.direction, candles, execStruct, liq, zn, classified.fvg, a, last);
    var entry = levels.entry, sl = levels.sl, tp1 = levels.tp1, tp2 = levels.tp2, tp3 = levels.tp3, rr = levels.rr;
    var invalidation = levels.invalidation || "";

    var bias = classified.direction;
    var status = "NO TRADE";
    if (bias === "BUY" || bias === "SELL") {
      if (score >= 75 && rr != null && rr >= MIN_RR) status = "A+ SETUP";
      else if (score >= 60 && rr != null && rr >= MIN_RR) status = "A SETUP";
      else if (score >= 45) status = "B SETUP";
      else if (score >= 35) status = "WATCH";
      else status = "B SETUP";
    }
    if ((bias === "BUY" || bias === "SELL") && entry != null && sl == null) status = "WATCH";
    if ((bias === "BUY" || bias === "SELL") && entry != null && sl != null && status === "NO TRADE") status = "B SETUP";

    var confirms = [];
    if (levels.entrySource) confirms.push("Entry: " + levels.entrySource);
    if (levels.slSource) confirms.push("SL: " + levels.slSource);
    if (levels.tpSource) confirms.push("Targets: " + levels.tpSource);
    if (rr != null) confirms.push("R:R ~ 1:" + Number(rr).toFixed(2));

    var why = (classified.why || []).slice();
    why.push("Structure: " + execStruct.pattern);
    why.push("Liquidity: " + liq.status);
    why.push("Displacement: " + disp.status);
    if (levels.entrySource) why.push("Entry from " + levels.entrySource);
    if (levels.slSource) why.push("Stop: " + levels.slSource);
    if (levels.tpSource) why.push("Targets: " + levels.tpSource);
    if (rr != null) why.push("Reward vs risk ~ 1:" + Number(rr).toFixed(2) + " (price-action sized)");

    var blockers = [];
    if (!classified.setup) blockers.push("No confirmed PA setup yet");
    if (rr != null && rr < MIN_RR) blockers.push("R:R below " + MIN_RR);

    return {
      regime: execStruct.pattern,
      bias: bias,
      strategy: classified.setup || "—",
      model: classified.setup,
      score: score,
      grade: g,
      status: status,
      momentum: disp.status,
      structure: execStruct.pattern + (execStruct.bos ? " · " + execStruct.bos : "") + (execStruct.choch ? " · " + execStruct.choch : ""),
      liquidity: liq.status,
      session: sess.name,
      news: newsPhase,
      entry: entry,
      sl: sl,
      tp1: tp1,
      tp2: tp2,
      tp3: tp3,
      rr: rr,
      confirms: confirms,
      why: why,
      blockers: blockers,
      invalidation: invalidation,
      atr: a,
      swingHigh: execStruct.swingHigh,
      swingLow: execStruct.swingLow,
      fvg: classified.fvg,
      pa: true,
      entrySource: levels.entrySource,
      slSource: levels.slSource,
      tpSource: levels.tpSource,
      stages: { structure: execStruct, liquidity: liq, displacement: disp, pd: pd }
    };
  }

  global.ApexPriceAction = {
    analyze: analyze,
    structure: structure,
    liquidity: liquidity,
    displacement: displacement,
    detectFVGs: detectFVGs,
    MIN_RR: MIN_RR
  };
})(typeof window !== "undefined" ? window : this);
