/**
 * ApexEdge Edge Select — adaptive strategy engine
 * Strategies: MOMENTUM | GOLD_LIQUIDITY_SWEEP | BTC_BREAKOUT_RETEST
 * Does NOT replace day Signals momentum locks — separate intelligence layer.
 */
const MARKETS = ["XAUUSD", "BTCUSD"];
const TWELVE_MAP = { XAUUSD: "XAU/USD", BTCUSD: "BTC/USD" };

function collectKeys() {
  var keys = [];
  var names = [
    "TWELVE_DATA_API_KEY",
    "TWELVEDATA_API_KEY",
    "TWELVE_DATA_API_KEY_2",
    "TWELVE_DATA_API_KEY_3",
    "TWELVE_DATA_API_KEY_4"
  ];
  for (var i = 0; i < names.length; i++) {
    var v = (process.env[names[i]] || "").trim();
    if (v && keys.indexOf(v) === -1) keys.push(v);
  }
  return keys;
}

async function fetchSeries(key, tdSym, interval, outputsize) {
  var url =
    "https://api.twelvedata.com/time_series?symbol=" +
    encodeURIComponent(tdSym) +
    "&interval=" +
    interval +
    "&outputsize=" +
    (outputsize || 80) +
    "&apikey=" +
    encodeURIComponent(key);
  var r = await fetch(url, { headers: { Accept: "application/json" } });
  var data = await r.json();
  if (!r.ok || data.status === "error" || !data.values) {
    throw new Error((data && data.message) || "series fail " + interval);
  }
  // API returns newest first — reverse to oldest→newest
  return data.values
    .slice()
    .reverse()
    .map(function (c) {
      return {
        t: c.datetime,
        o: parseFloat(c.open),
        h: parseFloat(c.high),
        l: parseFloat(c.low),
        c: parseFloat(c.close)
      };
    })
    .filter(function (c) {
      return !isNaN(c.c);
    });
}

async function loadBars(keys, tdSym) {
  var lastErr = "no key";
  for (var i = 0; i < keys.length; i++) {
    try {
      var h1 = await fetchSeries(keys[i], tdSym, "1h", 60);
      var m15 = await fetchSeries(keys[i], tdSym, "15min", 80);
      var m5 = await fetchSeries(keys[i], tdSym, "5min", 80);
      return { h1: h1, m15: m15, m5: m5, keyIndex: i };
    } catch (e) {
      lastErr = e.message || String(e);
    }
  }
  throw new Error(lastErr);
}

function atr(bars, n) {
  n = n || 14;
  if (bars.length < n + 1) return null;
  var sum = 0;
  for (var i = bars.length - n; i < bars.length; i++) {
    var prev = bars[i - 1].c;
    var tr = Math.max(
      bars[i].h - bars[i].l,
      Math.abs(bars[i].h - prev),
      Math.abs(bars[i].l - prev)
    );
    sum += tr;
  }
  return sum / n;
}

function swings(bars, left, right) {
  left = left || 2;
  right = right || 2;
  var highs = [];
  var lows = [];
  for (var i = left; i < bars.length - right; i++) {
    var isH = true;
    var isL = true;
    for (var j = i - left; j <= i + right; j++) {
      if (j === i) continue;
      if (bars[j].h >= bars[i].h) isH = false;
      if (bars[j].l <= bars[i].l) isL = false;
    }
    if (isH) highs.push({ i: i, price: bars[i].h });
    if (isL) lows.push({ i: i, price: bars[i].l });
  }
  return { highs: highs, lows: lows };
}

function lastSwingHigh(sw) {
  return sw.highs.length ? sw.highs[sw.highs.length - 1] : null;
}
function lastSwingLow(sw) {
  return sw.lows.length ? sw.lows[sw.lows.length - 1] : null;
}

function structureBias(bars) {
  var sw = swings(bars, 2, 2);
  if (sw.highs.length < 2 || sw.lows.length < 2) return "NEUTRAL";
  var h1 = sw.highs[sw.highs.length - 1].price;
  var h0 = sw.highs[sw.highs.length - 2].price;
  var l1 = sw.lows[sw.lows.length - 1].price;
  var l0 = sw.lows[sw.lows.length - 2].price;
  if (h1 > h0 && l1 > l0) return "BULLISH";
  if (h1 < h0 && l1 < l0) return "BEARISH";
  return "NEUTRAL";
}

function momentumScore(bars) {
  if (bars.length < 10) return 0;
  var last = bars[bars.length - 1].c;
  var prev = bars[bars.length - 6].c;
  var pct = ((last - prev) / prev) * 100;
  return pct;
}

function detectRegime(h1, m15, m5, eventRisk) {
  if (eventRisk === "HIGH" || eventRisk === "EXTREME") return "EVENT_RISK";
  var a15 = atr(m15, 14);
  var a5 = atr(m5, 14);
  var momH = momentumScore(h1);
  var mom15 = momentumScore(m15);
  var biasH = structureBias(h1);
  var bias15 = structureBias(m15);

  var range15 = 0;
  if (m15.length >= 20) {
    var slice = m15.slice(-20);
    var hi = Math.max.apply(
      null,
      slice.map(function (b) {
        return b.h;
      })
    );
    var lo = Math.min.apply(
      null,
      slice.map(function (b) {
        return b.l;
      })
    );
    range15 = hi - lo;
  }

  if (a5 && a15 && a5 > a15 * 1.6) return "HIGH_VOLATILITY";
  if (a5 && a15 && a5 < a15 * 0.55) return "LOW_VOLATILITY";

  // Breakout: last m15 close outside prior 12-bar range
  if (m15.length >= 15) {
    var core = m15.slice(-15, -1);
    var chi = Math.max.apply(
      null,
      core.map(function (b) {
        return b.h;
      })
    );
    var clo = Math.min.apply(
      null,
      core.map(function (b) {
        return b.l;
      })
    );
    var lastC = m15[m15.length - 1].c;
    if (lastC > chi || lastC < clo) return "BREAKOUT";
    if (range15 && a15 && range15 < a15 * 6) return "CONSOLIDATING";
  }

  if (biasH === "BULLISH" && momH > 0.15) return "TRENDING_BULLISH";
  if (biasH === "BEARISH" && momH < -0.15) return "TRENDING_BEARISH";
  if (bias15 === "NEUTRAL") return "RANGING";
  return "UNCERTAIN";
}

function rrOk(entry, sl, tp) {
  var risk = Math.abs(entry - sl);
  var reward = Math.abs(tp - entry);
  if (risk <= 0) return false;
  return reward / risk >= 1.4;
}

function scoreBase() {
  return {
    trend: 0,
    structure: 0,
    liquidity: 0,
    breakout: 0,
    retest: 0,
    momentum: 0,
    volatility: 0,
    mtf: 0,
    rr: 0,
    event: 0
  };
}

function totalScore(s) {
  var keys = Object.keys(s);
  var sum = 0;
  for (var i = 0; i < keys.length; i++) sum += s[keys[i]];
  return Math.max(0, Math.min(100, Math.round(sum)));
}

function qualityFromScore(sc) {
  if (sc >= 80) return "HIGH";
  if (sc >= 65) return "MEDIUM";
  if (sc >= 50) return "LOW";
  return "POOR";
}

function actionFrom(dir, sc) {
  if (!dir || sc < 55) return "WATCH";
  if (dir === "BUY") return sc >= 80 ? "STRONG BUY" : "BUY";
  if (dir === "SELL") return sc >= 80 ? "STRONG SELL" : "SELL";
  return "WATCH";
}

/** GOLD LIQUIDITY SWEEP */
function goldLiquiditySweep(h1, m15, m5, atrV, eventRisk) {
  var sw15 = swings(m15, 2, 2);
  var sw5 = swings(m5, 2, 2);
  var last = m5[m5.length - 1];
  var px = last.c;
  var hi = lastSwingHigh(sw15);
  var lo = lastSwingLow(sw15);
  var bias5 = structureBias(m5);
  var bias15 = structureBias(m15);
  var mom5 = momentumScore(m5);
  var scores = scoreBase();
  if (eventRisk === "HIGH" || eventRisk === "EXTREME") scores.event = -15;

  var result = {
    strategy: "GOLD_LIQUIDITY_SWEEP",
    strategyLabel: "Gold Liquidity Sweep",
    action: "WATCH",
    dir: null,
    entry: null,
    sl: null,
    tp: null,
    partial: null,
    rr: null,
    score: 0,
    quality: "POOR",
    invalidation: null,
    reason: "No confirmed failed sweep.",
    confirmation: null
  };

  if (!hi || !lo || !atrV) return result;

  // Detect sweep below recent low then reclaim (bullish)
  var sweptLow = false;
  var rejectLow = false;
  var look = m5.slice(-8);
  for (var i = 0; i < look.length; i++) {
    if (look[i].l < lo.price - atrV * 0.05) sweptLow = true;
  }
  if (sweptLow && last.c > lo.price && last.c > last.o) rejectLow = true;

  // Sweep above high then reject (bearish)
  var sweptHigh = false;
  var rejectHigh = false;
  for (var j = 0; j < look.length; j++) {
    if (look[j].h > hi.price + atrV * 0.05) sweptHigh = true;
  }
  if (sweptHigh && last.c < hi.price && last.c < last.o) rejectHigh = true;

  // Avoid buying into strong bearish expansion / selling into strong bullish
  var body = Math.abs(last.c - last.o);
  var range = last.h - last.l;
  var expansion = range > atrV * 1.8;

  if (sweptLow && rejectLow && !expansion && mom5 > -0.05) {
    var choch =
      bias5 === "BULLISH" || bias15 === "BULLISH" || mom5 > 0.08;
    if (choch) {
      scores.liquidity = 22;
      scores.structure = bias5 === "BULLISH" ? 18 : 10;
      scores.momentum = Math.min(15, Math.max(0, mom5 * 40));
      scores.mtf = bias15 === "BULLISH" ? 12 : 5;
      scores.volatility = 8;
      var entry = px;
      var sl = Math.min(lo.price, last.l) - atrV * 0.25;
      var partial = entry + atrV * 1.2;
      var tp = entry + atrV * 2.4;
      if (rrOk(entry, sl, tp)) {
        scores.rr = 15;
        var sc = totalScore(scores);
        if (sc >= 55) {
          result.dir = "BUY";
          result.action = actionFrom("BUY", sc);
          result.entry = round2(entry);
          result.sl = round2(sl);
          result.partial = round2(partial);
          result.tp = round2(tp);
          result.rr = round2(Math.abs(tp - entry) / Math.abs(entry - sl));
          result.score = sc;
          result.quality = qualityFromScore(sc);
          result.invalidation = "Close back below sweep low " + round2(sl);
          result.confirmation = "M15 low swept + reject + structure/momentum turn";
          result.reason =
            "Sell-side liquidity swept under M15 low, price reclaimed, M5/M15 structure supports BUY.";
        }
      } else {
        result.reason = "Sweep reject seen but RR insufficient.";
      }
    } else {
      result.reason = "Low swept but no bullish CHoCH/momentum confirmation.";
    }
  } else if (sweptHigh && rejectHigh && !expansion && mom5 < 0.05) {
    var chochB =
      bias5 === "BEARISH" || bias15 === "BEARISH" || mom5 < -0.08;
    if (chochB) {
      scores.liquidity = 22;
      scores.structure = bias5 === "BEARISH" ? 18 : 10;
      scores.momentum = Math.min(15, Math.max(0, -mom5 * 40));
      scores.mtf = bias15 === "BEARISH" ? 12 : 5;
      scores.volatility = 8;
      var entryS = px;
      var slS = Math.max(hi.price, last.h) + atrV * 0.25;
      var partialS = entryS - atrV * 1.2;
      var tpS = entryS - atrV * 2.4;
      if (rrOk(entryS, slS, tpS)) {
        scores.rr = 15;
        var scS = totalScore(scores);
        if (scS >= 55) {
          result.dir = "SELL";
          result.action = actionFrom("SELL", scS);
          result.entry = round2(entryS);
          result.sl = round2(slS);
          result.partial = round2(partialS);
          result.tp = round2(tpS);
          result.rr = round2(Math.abs(tpS - entryS) / Math.abs(entryS - slS));
          result.score = scS;
          result.quality = qualityFromScore(scS);
          result.invalidation = "Close back above sweep high " + round2(slS);
          result.confirmation = "M15 high swept + reject + structure/momentum turn";
          result.reason =
            "Buy-side liquidity swept above M15 high, price rejected, M5/M15 supports SELL.";
        }
      } else {
        result.reason = "Sweep reject seen but RR insufficient.";
      }
    } else {
      result.reason = "High swept but no bearish confirmation.";
    }
  } else if (sweptLow || sweptHigh) {
    result.reason =
      "Sweep wick detected but rejection/confirmation incomplete — WATCH.";
  }

  return result;
}

/** BTC BREAKOUT RETEST */
function btcBreakoutRetest(h1, m15, m5, atrV, eventRisk) {
  var result = {
    strategy: "BTC_BREAKOUT_RETEST",
    strategyLabel: "BTC Breakout Retest",
    action: "WATCH",
    dir: null,
    entry: null,
    sl: null,
    tp: null,
    partial: null,
    rr: null,
    score: 0,
    quality: "POOR",
    invalidation: null,
    reason: "No confirmed breakout + retest.",
    confirmation: null
  };
  if (m15.length < 25 || !atrV) return result;
  var scores = scoreBase();
  if (eventRisk === "HIGH" || eventRisk === "EXTREME") scores.event = -12;

  var rangeBars = m15.slice(-20, -3);
  var rHi = Math.max.apply(
    null,
    rangeBars.map(function (b) {
      return b.h;
    })
  );
  var rLo = Math.min.apply(
    null,
    rangeBars.map(function (b) {
      return b.l;
    })
  );
  var rangeW = rHi - rLo;
  if (rangeW < atrV * 0.8) {
    // too tight / not meaningful
  }

  var last3 = m15.slice(-3);
  var brokeUp = last3.some(function (b) {
    return b.c > rHi;
  });
  var brokeDn = last3.some(function (b) {
    return b.c < rLo;
  });
  var last = m5[m5.length - 1];
  var px = last.c;
  var mom5 = momentumScore(m5);
  var biasH = structureBias(h1);

  // Extended chase filter
  var fromMid = (rHi + rLo) / 2;
  var extension = Math.abs(px - fromMid);
  if (extension > atrV * 4) {
    result.reason = "Move already extended — do not chase. WATCH.";
    return result;
  }

  // Retest: after break, price returns near level and holds
  if (brokeUp) {
    var nearRetest = px <= rHi + atrV * 0.35 && px >= rHi - atrV * 0.5;
    var hold = last.c >= rHi - atrV * 0.15 && last.c > last.o;
    var closeBeyond = last3[last3.length - 1].c > rHi;
    if (closeBeyond && nearRetest && hold && mom5 > 0.05) {
      scores.breakout = 20;
      scores.retest = 20;
      scores.momentum = Math.min(15, mom5 * 35);
      scores.structure = biasH === "BULLISH" ? 12 : 6;
      scores.mtf = 10;
      scores.volatility = 8;
      var entry = px;
      var sl = Math.min(rHi, last.l) - atrV * 0.3;
      var partial = entry + atrV * 1.3;
      var tp = entry + atrV * 2.6;
      if (rrOk(entry, sl, tp)) {
        scores.rr = 15;
        var sc = totalScore(scores);
        if (sc >= 55) {
          result.dir = "BUY";
          result.action = actionFrom("BUY", sc);
          result.entry = round2(entry);
          result.sl = round2(sl);
          result.partial = round2(partial);
          result.tp = round2(tp);
          result.rr = round2(Math.abs(tp - entry) / Math.abs(entry - sl));
          result.score = sc;
          result.quality = qualityFromScore(sc);
          result.invalidation = "Close back inside range below " + round2(rHi);
          result.confirmation = "M15 close above range + retest hold + M5 momentum";
          result.reason =
            "M15 consolidation broke upward, retest held, momentum expanded — BTC Breakout Retest BUY.";
        }
      }
    } else if (closeBeyond) {
      result.reason =
        "Breakout above range but retest/momentum not confirmed — WATCH.";
      result.action = "WATCH";
    }
  } else if (brokeDn) {
    var nearR = px >= rLo - atrV * 0.35 && px <= rLo + atrV * 0.5;
    var holdS = last.c <= rLo + atrV * 0.15 && last.c < last.o;
    var closeBelow = last3[last3.length - 1].c < rLo;
    if (closeBelow && nearR && holdS && mom5 < -0.05) {
      scores.breakout = 20;
      scores.retest = 20;
      scores.momentum = Math.min(15, -mom5 * 35);
      scores.structure = biasH === "BEARISH" ? 12 : 6;
      scores.mtf = 10;
      scores.volatility = 8;
      var entryS = px;
      var slS = Math.max(rLo, last.h) + atrV * 0.3;
      var partialS = entryS - atrV * 1.3;
      var tpS = entryS - atrV * 2.6;
      if (rrOk(entryS, slS, tpS)) {
        scores.rr = 15;
        var scS = totalScore(scores);
        if (scS >= 55) {
          result.dir = "SELL";
          result.action = actionFrom("SELL", scS);
          result.entry = round2(entryS);
          result.sl = round2(slS);
          result.partial = round2(partialS);
          result.tp = round2(tpS);
          result.rr = round2(Math.abs(tpS - entryS) / Math.abs(entryS - slS));
          result.score = scS;
          result.quality = qualityFromScore(scS);
          result.invalidation = "Close back inside range above " + round2(rLo);
          result.confirmation = "M15 close below range + retest fail hold + M5 momentum";
          result.reason =
            "M15 range broke down, retest failed, bearish momentum — BTC Breakout Retest SELL.";
        }
      }
    } else if (closeBelow) {
      result.reason =
        "Breakdown below range but retest not confirmed — WATCH.";
    }
  }

  return result;
}

/** Existing-style MOMENTUM (structure-aware, not only day %) */
function momentumStrategy(h1, m15, m5, atrV, eventRisk) {
  var result = {
    strategy: "MOMENTUM",
    strategyLabel: "Momentum",
    action: "WATCH",
    dir: null,
    entry: null,
    sl: null,
    tp: null,
    partial: null,
    rr: null,
    score: 0,
    quality: "POOR",
    invalidation: null,
    reason: "No clear momentum continuation.",
    confirmation: null
  };
  if (!atrV || m15.length < 10) return result;
  var scores = scoreBase();
  if (eventRisk === "HIGH" || eventRisk === "EXTREME") {
    scores.event = -20;
    result.reason = "Event risk — momentum signals reduced.";
    return result;
  }
  var mom15 = momentumScore(m15);
  var momH = momentumScore(h1);
  var biasH = structureBias(h1);
  var bias15 = structureBias(m15);
  var px = m5[m5.length - 1].c;

  if (mom15 > 0.25 && momH > 0 && biasH !== "BEARISH") {
    scores.momentum = 25;
    scores.trend = biasH === "BULLISH" ? 18 : 10;
    scores.structure = bias15 === "BULLISH" ? 12 : 6;
    scores.mtf = 10;
    scores.volatility = 8;
    var entry = px;
    var sl = px - atrV * 1.1;
    var partial = px + atrV * 1.4;
    var tp = px + atrV * 2.5;
    if (rrOk(entry, sl, tp)) {
      scores.rr = 12;
      var sc = totalScore(scores);
      if (sc >= 55) {
        result.dir = "BUY";
        result.action = actionFrom("BUY", sc);
        result.entry = round2(entry);
        result.sl = round2(sl);
        result.partial = round2(partial);
        result.tp = round2(tp);
        result.rr = round2(Math.abs(tp - entry) / Math.abs(entry - sl));
        result.score = sc;
        result.quality = qualityFromScore(sc);
        result.invalidation = "Break below " + round2(sl);
        result.confirmation = "H1/M15 momentum + structure aligned";
        result.reason =
          "Directional momentum with higher-timeframe alignment — Momentum BUY.";
      }
    }
  } else if (mom15 < -0.25 && momH < 0 && biasH !== "BULLISH") {
    scores.momentum = 25;
    scores.trend = biasH === "BEARISH" ? 18 : 10;
    scores.structure = bias15 === "BEARISH" ? 12 : 6;
    scores.mtf = 10;
    scores.volatility = 8;
    var entryS = px;
    var slS = entryS + atrV * 1.1;
    var partialS = entryS - atrV * 1.4;
    var tpS = entryS - atrV * 2.5;
    if (rrOk(entryS, slS, tpS)) {
      scores.rr = 12;
      var scS = totalScore(scores);
      if (scS >= 55) {
        result.dir = "SELL";
        result.action = actionFrom("SELL", scS);
        result.entry = round2(entryS);
        result.sl = round2(slS);
        result.partial = round2(partialS);
        result.tp = round2(tpS);
        result.rr = round2(Math.abs(tpS - entryS) / Math.abs(entryS - slS));
        result.score = scS;
        result.quality = qualityFromScore(scS);
        result.invalidation = "Break above " + round2(slS);
        result.confirmation = "H1/M15 momentum + structure aligned";
        result.reason =
          "Directional momentum with higher-timeframe alignment — Momentum SELL.";
      }
    }
  }
  return result;
}

function selectStrategy(market, regime) {
  if (market === "XAUUSD") {
    if (regime === "RANGING" || regime === "CONSOLIDATING" || regime === "UNCERTAIN")
      return "GOLD_LIQUIDITY_SWEEP";
    if (regime === "TRENDING_BULLISH" || regime === "TRENDING_BEARISH")
      return "MOMENTUM";
    if (regime === "BREAKOUT" || regime === "HIGH_VOLATILITY") return "MOMENTUM";
    if (regime === "EVENT_RISK") return "GOLD_LIQUIDITY_SWEEP";
    return "GOLD_LIQUIDITY_SWEEP";
  }
  if (market === "BTCUSD") {
    if (regime === "BREAKOUT" || regime === "CONSOLIDATING") return "BTC_BREAKOUT_RETEST";
    if (regime === "TRENDING_BULLISH" || regime === "TRENDING_BEARISH")
      return "MOMENTUM";
    if (regime === "RANGING" || regime === "LOW_VOLATILITY") return "WATCH_ONLY";
    if (regime === "HIGH_VOLATILITY") return "BTC_BREAKOUT_RETEST";
    return "MOMENTUM";
  }
  return "MOMENTUM";
}

function round2(n) {
  if (n == null || isNaN(n)) return null;
  return Math.round(n * 100) / 100;
}

function analyzeMarket(market, bars, eventRisk) {
  var h1 = bars.h1;
  var m15 = bars.m15;
  var m5 = bars.m5;
  var atrV = atr(m15, 14) || atr(m5, 14);
  var regime = detectRegime(h1, m15, m5, eventRisk);
  var chosen = selectStrategy(market, regime);

  var gold = goldLiquiditySweep(h1, m15, m5, atrV, eventRisk);
  var btc = btcBreakoutRetest(h1, m15, m5, atrV, eventRisk);
  var mom = momentumStrategy(h1, m15, m5, atrV, eventRisk);

  var primary = mom;
  var whySelect = "Momentum selected for directional regime.";

  if (chosen === "GOLD_LIQUIDITY_SWEEP") {
    primary = gold;
    whySelect =
      "Gold Liquidity Sweep selected — range/fakeout/liquidity conditions favor sweep + structure.";
    // Fallback to momentum only if sweep is weak and momentum is strong
    if (gold.action === "WATCH" && mom.score >= 70 && regime.indexOf("TRENDING") === 0) {
      primary = mom;
      whySelect =
        "Sweep not confirmed; strong trend → Momentum fallback.";
    }
  } else if (chosen === "BTC_BREAKOUT_RETEST") {
    primary = btc;
    whySelect =
      "BTC Breakout Retest selected — consolidation/breakout regime.";
    if (btc.action === "WATCH" && mom.score >= 70) {
      primary = mom;
      whySelect =
        "Breakout/retest not confirmed; Momentum fallback on trend strength.";
    }
  } else if (chosen === "WATCH_ONLY") {
    primary = {
      strategy: "NONE",
      strategyLabel: "No trade",
      action: "WATCH",
      dir: null,
      entry: null,
      sl: null,
      tp: null,
      partial: null,
      rr: null,
      score: 0,
      quality: "POOR",
      invalidation: null,
      reason: "Choppy / low-quality regime — no forced trade.",
      confirmation: null
    };
    whySelect = "Regime is choppy — Edge Select stays WATCH.";
  } else {
    primary = mom;
    whySelect = "Momentum selected for trend/expansion regime.";
    if (market === "XAUUSD" && gold.score > mom.score && gold.action !== "WATCH") {
      primary = gold;
      whySelect =
        "Liquidity sweep score higher than pure momentum — using Gold Liquidity Sweep.";
    }
    if (market === "BTCUSD" && btc.score > mom.score && btc.action !== "WATCH") {
      primary = btc;
      whySelect =
        "Breakout-retest score higher — using BTC Breakout Retest.";
    }
  }

  return {
    market: market,
    regime: regime,
    selectedStrategy: primary.strategy,
    strategyLabel: primary.strategyLabel,
    whyStrategy: whySelect,
    action: primary.action,
    dir: primary.dir,
    quality: primary.quality,
    score: primary.score,
    entry: primary.entry,
    stopLoss: primary.sl,
    takeProfit: primary.tp,
    partial: primary.partial,
    riskReward: primary.rr,
    invalidation: primary.invalidation,
    reason: primary.reason,
    confirmation: primary.confirmation,
    atr: atrV != null ? round2(atrV) : null,
    price: m5.length ? round2(m5[m5.length - 1].c) : null,
    alternatives: {
      momentum: { action: mom.action, score: mom.score },
      goldSweep: { action: gold.action, score: gold.score },
      btcBreakout: { action: btc.action, score: btc.score }
    },
    timestamp: new Date().toISOString()
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=45, stale-while-revalidate=60");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  var keys = collectKeys();
  if (!keys.length) {
    return res.status(500).json({
      ok: false,
      error: "Set TWELVE_DATA_API_KEY on Vercel"
    });
  }

  var eventRisk = "LOW";
  try {
    // Soft event awareness from query optional
    if (req.query && req.query.eventRisk) eventRisk = String(req.query.eventRisk);
  } catch (e) {}

  var out = {};
  var errors = {};

  for (var i = 0; i < MARKETS.length; i++) {
    var m = MARKETS[i];
    try {
      var bars = await loadBars(keys, TWELVE_MAP[m]);
      out[m] = analyzeMarket(m, bars, eventRisk);
    } catch (e) {
      errors[m] = e.message || String(e);
      out[m] = {
        market: m,
        action: "WATCH",
        reason: "Data unavailable: " + (e.message || "error"),
        score: 0,
        regime: "UNCERTAIN"
      };
    }
  }

  return res.status(200).json({
    ok: true,
    engine: "Edge Select",
    at: new Date().toISOString(),
    markets: out,
    errors: errors,
    note: "Adaptive layer. Day Signals momentum locks remain separate."
  });
};
