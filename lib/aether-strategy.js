/** ApexEdge AETHER X — Strategy Engine + CRT. Min confidence 75, min RR 1.8. SIGNAL-ONLY. */
var indicators = require("./indicators");
var structure = require("./structure");
var crtLib = require("./crt");
var MIN_CONFIDENCE = 75;
var MIN_RR = 1.8;

function scoreDirection(h4Struct, ind) {
  var score = 0, dir = null;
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
  return Math.min(s, 15);
}
function scoreFvg(h1Struct, dir) {
  if (!h1Struct || !h1Struct.activeFvgs) return 0;
  var relevant = h1Struct.activeFvgs.filter(function (f) {
    return (dir === "BUY" && f.type === "BULLISH_FVG") || (dir === "SELL" && f.type === "BEARISH_FVG");
  });
  if (!relevant.length) return 0;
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
  if (atr == null || !close) return 2;
  var atrPct = (atr / close) * 100;
  if (atrPct >= 0.3 && atrPct <= 1.5) return 5;
  if (atrPct > 1.5 && atrPct <= 2.5) return 3;
  return 1;
}

/** CRT score only counts when aligned with trade direction */
function scoreCRT(crt, dir) {
  if (!crt || !crt.ok || !dir) return 0;
  if (crt.direction && crt.direction !== dir) return 0;
  var s = Math.min(crt.score || 0, 12);
  if (crt.aligned) s = Math.min(15, s + 3);
  return s;
}

function buildLevels(dir, entry, atr, minRR, crt) {
  minRR = minRR || MIN_RR;
  if (!entry || !atr || atr <= 0) return null;
  var slDist = atr * 1.2;
  var sl, tp1, tp2, tp3;

  // Prefer CRT range extreme for SL when available and valid
  if (crt && crt.h1 && crt.h1.ok) {
    if (dir === "BUY" && crt.h1.rangeLow < entry) {
      var crtSlBuy = crt.h1.rangeLow - atr * 0.15;
      if (entry - crtSlBuy > atr * 0.4 && entry - crtSlBuy < atr * 3.5) {
        slDist = entry - crtSlBuy;
      }
    }
    if (dir === "SELL" && crt.h1.rangeHigh > entry) {
      var crtSlSell = crt.h1.rangeHigh + atr * 0.15;
      if (crtSlSell - entry > atr * 0.4 && crtSlSell - entry < atr * 3.5) {
        slDist = crtSlSell - entry;
      }
    }
  }

  if (dir === "BUY") {
    sl = entry - slDist;
    tp1 = entry + slDist;
    tp2 = entry + slDist * 2;
    tp3 = entry + slDist * 3;
  } else {
    sl = entry + slDist;
    tp1 = entry - slDist;
    tp2 = entry - slDist * 2;
    tp3 = entry - slDist * 3;
  }
  var rr1 = Math.abs(tp1 - entry) / Math.abs(entry - sl);
  if (rr1 < minRR) return null;
  return {
    entry: entry, sl: sl, tp1: tp1, tp2: tp2, tp3: tp3,
    rr1: rr1,
    rr2: Math.abs(tp2 - entry) / Math.abs(entry - sl),
    rr3: Math.abs(tp3 - entry) / Math.abs(entry - sl),
    slSource: crt && crt.h1 && crt.h1.ok ? "CRT_RANGE" : "ATR"
  };
}

function analyze(data) {
  var symbol = String(data.symbol || "").toUpperCase();
  if (symbol !== "XAUUSD" && symbol !== "BTCUSD") {
    return { decision: "NO_TRADE", reason: "UNSUPPORTED_INSTRUMENT", symbol: symbol };
  }
  var h4 = data.h4Candles || [], h1 = data.h1Candles || [], m15 = data.m15Candles || [];
  if (h4.length < 50 || h1.length < 50 || m15.length < 30) {
    return {
      decision: "NO_TRADE",
      reason: "INSUFFICIENT_HISTORY",
      detail: { h4: h4.length, h1: h1.length, m15: m15.length }
    };
  }

  var h4Ind = indicators.computeAll(h4);
  var h1Ind = indicators.computeAll(h1);
  var m15Ind = indicators.computeAll(m15);
  var h4Struct = structure.analyzeStructure(h4);
  var h1Struct = structure.analyzeStructure(h1);
  var m15Struct = structure.analyzeStructure(m15);
  var crt = crtLib.analyzeCRT(h1, m15);

  var dirScore = scoreDirection(h4Struct, h4Ind);
  var dir = dirScore.dir;

  // CRT expansion can define direction if H4 is unclear but CRT is strong + aligned TFs
  if (!dir && crt.ok && crt.aligned && crt.direction && crt.score >= 12) {
    dir = crt.direction;
    dirScore.score = Math.max(dirScore.score, 10);
  }

  if (!dir) {
    return {
      decision: "NO_TRADE",
      reason: "NO_CLEAR_H4_DIRECTION",
      h4Bias: h4Struct.ok ? h4Struct.bias : "UNKNOWN",
      crt: crt,
      scores: { h4: dirScore.score, crt: crt.score || 0 }
    };
  }

  var sH1 = scoreH1(h1Struct);
  var sLiq = scoreLiquidity(h1Struct);
  var sFvg = scoreFvg(h1Struct, dir);
  var sM15 = scoreM15(m15Struct, m15Ind, dir);
  var sMom = scoreMomentum(m15Ind);
  var sReg = scoreRegime(m15Ind.ok ? m15Ind.atr : null, m15Ind.ok ? m15Ind.close : null);
  var sCrt = scoreCRT(crt, dir);

  // Rebalanced total ~100 with CRT confluence
  var confidence = Math.round(
    Math.min(
      100,
      Math.min(dirScore.score, 18) +
        Math.min(sH1, 12) +
        Math.min(sLiq, 12) +
        Math.min(sFvg, 12) +
        Math.min(sM15, 12) +
        Math.min(sMom, 8) +
        Math.min(sReg, 4) +
        Math.min(sCrt, 15) +
        3
    )
  );

  var scores = {
    h4Direction: dirScore.score,
    h1Structure: sH1,
    liquidity: sLiq,
    fvgOb: sFvg,
    m15Confirm: sM15,
    momentum: sMom,
    regimeVol: sReg,
    crt: sCrt,
    total: confidence
  };

  if (confidence < MIN_CONFIDENCE) {
    return {
      decision: "NO_TRADE",
      reason: "CONFIDENCE_BELOW_THRESHOLD",
      confidence: confidence,
      minRequired: MIN_CONFIDENCE,
      direction: dir,
      scores: scores,
      crt: crt,
      h4Bias: h4Struct.bias,
      h1Bias: h1Struct.ok ? h1Struct.bias : null
    };
  }

  var levels = buildLevels(
    dir,
    m15Ind.ok ? m15Ind.close : null,
    m15Ind.ok ? m15Ind.atr : null,
    MIN_RR,
    crt
  );
  if (!levels) {
    return {
      decision: "NO_TRADE",
      reason: "INVALID_LEVELS_OR_RR",
      confidence: confidence,
      direction: dir,
      crt: crt,
      scores: scores
    };
  }

  var crtNote = crt.ok ? " | CRT " + (crt.h1 && crt.h1.phase ? crt.h1.phase : crt.summary) : "";

  return {
    decision: dir,
    symbol: symbol,
    confidence: confidence,
    entry: levels.entry,
    sl: levels.sl,
    tp1: levels.tp1,
    tp2: levels.tp2,
    tp3: levels.tp3,
    rr1: levels.rr1,
    rr2: levels.rr2,
    rr3: levels.rr3,
    regime: h4Struct.bias,
    h4: { bias: h4Struct.bias, bos: h4Struct.bos },
    h1: {
      bias: h1Struct.bias,
      bos: h1Struct.bos,
      choch: h1Struct.choch,
      activeFvgs: (h1Struct.activeFvgs || []).length
    },
    m15: { bos: m15Struct.bos, rsi: m15Ind.ok ? m15Ind.rsi : null },
    crt: {
      phase: crt.h1 && crt.h1.phase,
      model: crt.h1 && crt.h1.model,
      direction: crt.direction,
      aligned: crt.aligned,
      score: sCrt,
      rangeHigh: crt.h1 && crt.h1.rangeHigh,
      rangeLow: crt.h1 && crt.h1.rangeLow,
      summary: crt.summary,
      slSource: levels.slSource
    },
    scores: scores,
    strategyVersion: "AETHER_X_CRT_v1",
    createdAt: new Date().toISOString(),
    explanation:
      dir +
      " " +
      symbol +
      " | H4 " +
      h4Struct.bias +
      crtNote +
      " | conf " +
      confidence +
      " | RR1 " +
      levels.rr1.toFixed(2)
  };
}

module.exports = {
  analyze: analyze,
  MIN_CONFIDENCE: MIN_CONFIDENCE,
  MIN_RR: MIN_RR
};
