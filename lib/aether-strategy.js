/**
 * ApexEdge AETHER X — Strategy Engine
 * Multi-timeframe confluence. Minimum 75 confidence. Min RR 1.8.
 * Returns BUY / SELL / NO_TRADE with full evidence.
 * SIGNAL-ONLY — never executes.
 */

var indicators = require("./indicators");
var structure = require("./structure");

var GOLD_WEIGHTS = {
  h4Direction: 20,
  h1Structure: 15,
  liquidity: 15,
  fvgOb: 15,
  m15Confirm: 15,
  momentum: 10,
  regimeVol: 5,
  costSuitability: 5
};

var BTC_WEIGHTS = {
  h4Direction: 18,
  h1Structure: 15,
  liquidity: 12,
  fvgOb: 12,
  m15Confirm: 18,
  momentum: 12,
  regimeVol: 8,
  costSuitability: 5
};

var MIN_CONFIDENCE = 75;
var MIN_RR = 1.8;

function scoreDirection(h4Struct, ind) {
  var score = 0;
  var dir = null;
  if (!h4Struct || !h4Struct.ok) return { score: 0, dir: null };

  if (h4Struct.bias === "BULLISH") { score += 12; dir = "BUY"; }
  else if (h4Struct.bias === "BEARISH") { score += 12; dir = "SELL"; }

  if (ind && ind.ok) {
    if (ind.ema9 != null && ind.ema21 != null) {
      if (ind.ema9 > ind.ema21 && dir === "BUY") score += 4;
      if (ind.ema9 < ind.ema21 && dir === "SELL") score += 4;
    }
    if (ind.ema50 != null && ind.close != null) {
      if (ind.close > ind.ema50 && dir === "BUY") score += 4;
      if (ind.close < ind.ema50 && dir === "SELL") score += 4;
    }
  }
  return { score: Math.min(score, 20), dir: dir };
}

function scoreH1(h1Struct) {
  if (!h1Struct || !h1Struct.ok) return 0;
  var s = 0;
  if (h1Struct.bos) s += 8;
  if (h1Struct.choch) s += 5;
  if (h1Struct.structure && (h1Struct.structure.bias === "BULLISH" || h1Struct.structure.bias === "BEARISH")) s += 2;
  return Math.min(s, 15);
}

function scoreLiquidity(h1Struct) {
  if (!h1Struct || !h1Struct.ok) return 0;
  var s = 0;
  if (h1Struct.equalLevels && h1Struct.equalLevels.length) s += 7;
  if (h1Struct.swings && h1Struct.swings.length >= 4) s += 4;
  // Sweep confirmation would add more — placeholder for confirmed sweep
  return Math.min(s, 15);
}

function scoreFvg(h1Struct, dir) {
  if (!h1Struct || !h1Struct.activeFvgs) return 0;
  var relevant = h1Struct.activeFvgs.filter(function (f) {
    if (dir === "BUY") return f.type === "BULLISH_FVG";
    if (dir === "SELL") return f.type === "BEARISH_FVG";
    return false;
  });
  if (relevant.length === 0) return 0;
  return Math.min(8 + relevant.length * 2, 15);
}

function scoreM15(m15Struct, m15Ind, dir) {
  if (!m15Struct || !m15Struct.ok) return 0;
  var s = 0;
  if (m15Struct.bos) {
    if (dir === "BUY" && m15Struct.bos.type === "BOS_BULL") s += 8;
    if (dir === "SELL" && m15Struct.bos.type === "BOS_BEAR") s += 8;
  }
  if (m15Ind && m15Ind.ok && m15Ind.rsi != null) {
    if (dir === "BUY" && m15Ind.rsi > 50 && m15Ind.rsi < 75) s += 4;
    if (dir === "SELL" && m15Ind.rsi < 50 && m15Ind.rsi > 25) s += 4;
  }
  if (m15Ind && m15Ind.ok && m15Ind.macd && m15Ind.macd.hist != null) {
    if (dir === "BUY" && m15Ind.macd.hist > 0) s += 3;
    if (dir === "SELL" && m15Ind.macd.hist < 0) s += 3;
  }
  return Math.min(s, 15);
}

function scoreMomentum(ind) {
  if (!ind || !ind.ok) return 0;
  var s = 0;
  if (ind.rsi != null) {
    if (ind.rsi >= 40 && ind.rsi <= 65) s += 4;
    else if (ind.rsi > 30 && ind.rsi < 75) s += 2;
  }
  if (ind.macd && ind.macd.hist != null) s += 3;
  if (ind.ema9 != null && ind.ema21 != null) s += 3;
  return Math.min(s, 10);
}

function scoreRegime(atr, close) {
  if (atr == null || close == null || close === 0) return 2;
  var atrPct = (atr / close) * 100;
  // Moderate volatility preferred
  if (atrPct >= 0.3 && atrPct <= 1.5) return 5;
  if (atrPct > 1.5 && atrPct <= 2.5) return 3;
  return 1;
}

function buildLevels(dir, entry, atr, minRR) {
  minRR = minRR || MIN_RR;
  if (!entry || !atr || atr <= 0) return null;
  var slDist = atr * 1.2;
  var sl, tp1, tp2, tp3;
  if (dir === "BUY") {
    sl = entry - slDist;
    tp1 = entry + slDist * 1.0;
    tp2 = entry + slDist * 2.0;
    tp3 = entry + slDist * 3.0;
  } else {
    sl = entry + slDist;
    tp1 = entry - slDist * 1.0;
    tp2 = entry - slDist * 2.0;
    tp3 = entry - slDist * 3.0;
  }
  var rr1 = Math.abs(tp1 - entry) / Math.abs(entry - sl);
  if (rr1 < minRR) return null;
  return {
    entry: entry,
    entryLow: dir === "BUY" ? entry - atr * 0.15 : entry - atr * 0.15,
    entryHigh: dir === "BUY" ? entry + atr * 0.15 : entry + atr * 0.15,
    sl: sl,
    tp1: tp1,
    tp2: tp2,
    tp3: tp3,
    rr1: rr1,
    rr2: Math.abs(tp2 - entry) / Math.abs(entry - sl),
    rr3: Math.abs(tp3 - entry) / Math.abs(entry - sl)
  };
}

/**
 * Analyze multi-TF data and produce a signal decision.
 * @param {Object} data - { symbol, h4Candles, h1Candles, m15Candles }
 */
function analyze(data) {
  var symbol = String(data.symbol || "").toUpperCase();
  if (symbol !== "XAUUSD" && symbol !== "BTCUSD") {
    return { decision: "NO_TRADE", reason: "UNSUPPORTED_INSTRUMENT", symbol: symbol };
  }

  var weights = symbol === "XAUUSD" ? GOLD_WEIGHTS : BTC_WEIGHTS;
  var h4 = data.h4Candles || [];
  var h1 = data.h1Candles || [];
  var m15 = data.m15Candles || [];

  if (h4.length < 50 || h1.length < 50 || m15.length < 30) {
    return {
      decision: "NO_TRADE",
      reason: "INSUFFICIENT_HISTORY",
      detail: { h4: h4.length, h1: h1.length, m15: m15.length }
    };
  }

  // Use only closed candles (drop last if still forming — caller should pass closed)
  var h4Ind = indicators.computeAll(h4);
  var h1Ind = indicators.computeAll(h1);
  var m15Ind = indicators.computeAll(m15);

  var h4Struct = structure.analyzeStructure(h4);
  var h1Struct = structure.analyzeStructure(h1);
  var m15Struct = structure.analyzeStructure(m15);

  var dirScore = scoreDirection(h4Struct, h4Ind);
  var dir = dirScore.dir;

  if (!dir) {
    return {
      decision: "NO_TRADE",
      reason: "NO_CLEAR_H4_DIRECTION",
      h4Bias: h4Struct.ok ? h4Struct.bias : "UNKNOWN",
      scores: { h4: dirScore.score }
    };
  }

  var sH1 = scoreH1(h1Struct);
  var sLiq = scoreLiquidity(h1Struct);
  var sFvg = scoreFvg(h1Struct, dir);
  var sM15 = scoreM15(m15Struct, m15Ind, dir);
  var sMom = scoreMomentum(m15Ind);
  var sReg = scoreRegime(m15Ind.ok ? m15Ind.atr : null, m15Ind.ok ? m15Ind.close : null);
  var sCost = 4; // assume acceptable unless proven otherwise

  var total =
    Math.min(dirScore.score, weights.h4Direction) +
    Math.min(sH1, weights.h1Structure) +
    Math.min(sLiq, weights.liquidity) +
    Math.min(sFvg, weights.fvgOb) +
    Math.min(sM15, weights.m15Confirm) +
    Math.min(sMom, weights.momentum) +
    Math.min(sReg, weights.regimeVol) +
    Math.min(sCost, weights.costSuitability);

  // Normalize to 100 if weights sum to 100
  var confidence = Math.round(Math.min(100, total));

  if (confidence < MIN_CONFIDENCE) {
    return {
      decision: "NO_TRADE",
      reason: "CONFIDENCE_BELOW_THRESHOLD",
      confidence: confidence,
      minRequired: MIN_CONFIDENCE,
      direction: dir,
      scores: {
        h4Direction: dirScore.score,
        h1Structure: sH1,
        liquidity: sLiq,
        fvgOb: sFvg,
        m15Confirm: sM15,
        momentum: sMom,
        regimeVol: sReg,
        cost: sCost,
        total: confidence
      },
      h4Bias: h4Struct.bias,
      h1Bias: h1Struct.ok ? h1Struct.bias : null
    };
  }

  var entry = m15Ind.ok ? m15Ind.close : null;
  var atr = m15Ind.ok ? m15Ind.atr : null;
  var levels = buildLevels(dir, entry, atr, MIN_RR);

  if (!levels) {
    return {
      decision: "NO_TRADE",
      reason: "INVALID_LEVELS_OR_RR",
      confidence: confidence,
      direction: dir,
      entry: entry,
      atr: atr
    };
  }

  return {
    decision: dir,
    symbol: symbol,
    confidence: confidence,
    entry: levels.entry,
    entryLow: levels.entryLow,
    entryHigh: levels.entryHigh,
    sl: levels.sl,
    tp1: levels.tp1,
    tp2: levels.tp2,
    tp3: levels.tp3,
    rr1: levels.rr1,
    rr2: levels.rr2,
    rr3: levels.rr3,
    regime: h4Struct.bias,
    h4: { bias: h4Struct.bias, bos: h4Struct.bos, structure: h4Struct.structure },
    h1: { bias: h1Struct.bias, bos: h1Struct.bos, choch: h1Struct.choch, activeFvgs: (h1Struct.activeFvgs || []).length },
    m15: { bos: m15Struct.bos, rsi: m15Ind.ok ? m15Ind.rsi : null },
    scores: {
      h4Direction: dirScore.score,
      h1Structure: sH1,
      liquidity: sLiq,
      fvgOb: sFvg,
      m15Confirm: sM15,
      momentum: sMom,
      regimeVol: sReg,
      cost: sCost,
      total: confidence
    },
    strategyVersion: "AETHER_X_v1",
    createdAt: new Date().toISOString(),
    explanation:
      dir + " " + symbol +
      " | H4 " + h4Struct.bias +
      " | conf " + confidence +
      " | RR1 " + levels.rr1.toFixed(2)
  };
}

module.exports = {
  analyze: analyze,
  MIN_CONFIDENCE: MIN_CONFIDENCE,
  MIN_RR: MIN_RR,
  GOLD_WEIGHTS: GOLD_WEIGHTS,
  BTC_WEIGHTS: BTC_WEIGHTS
};
