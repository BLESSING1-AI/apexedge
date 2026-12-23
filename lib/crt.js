/**
 * ApexEdge — Candle Range Theory (CRT) v2
 * Range ID, liquidity sweeps, manipulation, sessions (SAST default).
 * SIGNAL-ONLY evidence from OHLC. Never invent confirmation.
 */

/** Session windows in UTC hours (approximate institutional blocks) */
var SESSIONS = {
  ASIA: { start: 0, end: 7, name: "ASIA" },
  LONDON: { start: 7, end: 12, name: "LONDON" },
  NEW_YORK: { start: 12, end: 21, name: "NEW_YORK" }
};

function sessionOfTs(tsMs) {
  var h = new Date(tsMs).getUTCHours();
  if (h >= 0 && h < 7) return "ASIA";
  if (h >= 7 && h < 12) return "LONDON";
  if (h >= 12 && h < 21) return "NEW_YORK";
  return "ASIA";
}

function candleTs(c) {
  if (!c) return 0;
  if (c.time != null) return Number(c.time) < 1e12 ? Number(c.time) * 1000 : Number(c.time);
  if (c.t != null) return Number(c.t) < 1e12 ? Number(c.t) * 1000 : Number(c.t);
  return 0;
}

/**
 * Reference candle = highest range candle in lookback, or last closed bar.
 */
function pickReference(candles, lookback) {
  lookback = lookback || 20;
  if (!candles || candles.length < 3) return null;
  var end = candles.length - 1; // exclude forming if desired — use last closed
  var start = Math.max(0, end - lookback);
  var best = null;
  var bestRange = -1;
  for (var i = start; i < end; i++) {
    var r = candles[i].high - candles[i].low;
    if (r > bestRange) {
      bestRange = r;
      best = { index: i, candle: candles[i], range: r };
    }
  }
  if (!best) {
    var c = candles[end - 1] || candles[end];
    return {
      index: end - 1,
      high: c.high,
      low: c.low,
      open: c.open,
      close: c.close,
      mid: (c.high + c.low) / 2,
      bullish: c.close >= c.open,
      range: c.high - c.low,
      time: candleTs(c)
    };
  }
  var ref = best.candle;
  return {
    index: best.index,
    high: ref.high,
    low: ref.low,
    open: ref.open,
    close: ref.close,
    mid: (ref.high + ref.low) / 2,
    bullish: ref.close >= ref.open,
    range: best.range,
    time: candleTs(ref)
  };
}

function detectSweeps(candles, rangeHigh, rangeLow, afterIndex) {
  var sweeps = [];
  if (!candles) return sweeps;
  for (var i = afterIndex + 1; i < candles.length; i++) {
    var c = candles[i];
    var sweptHigh = c.high > rangeHigh && c.close < rangeHigh;
    var sweptLow = c.low < rangeLow && c.close > rangeLow;
    if (sweptHigh) {
      sweeps.push({
        type: "SWEEP_HIGH",
        index: i,
        price: c.high,
        close: c.close,
        rejection: true,
        time: candleTs(c)
      });
    }
    if (sweptLow) {
      sweeps.push({
        type: "SWEEP_LOW",
        index: i,
        price: c.low,
        close: c.close,
        rejection: true,
        time: candleTs(c)
      });
    }
  }
  return sweeps;
}

function detectDisplacement(candles, fromIndex) {
  if (!candles || candles.length < fromIndex + 2) return null;
  var atrProxy = 0;
  var n = 0;
  for (var i = Math.max(1, fromIndex - 14); i < fromIndex; i++) {
    atrProxy += candles[i].high - candles[i].low;
    n++;
  }
  atrProxy = n ? atrProxy / n : 0;
  if (atrProxy <= 0) return null;
  for (var j = fromIndex + 1; j < Math.min(candles.length, fromIndex + 6); j++) {
    var body = Math.abs(candles[j].close - candles[j].open);
    if (body >= atrProxy * 1.5) {
      return {
        index: j,
        direction: candles[j].close > candles[j].open ? "BULL" : "BEAR",
        body: body,
        time: candleTs(candles[j])
      };
    }
  }
  return null;
}

function sessionRange(candles, sessionName) {
  if (!candles || !candles.length) return null;
  var sess = SESSIONS[sessionName];
  if (!sess) return null;
  // last ~2 days of that session
  var highs = [], lows = [];
  for (var i = 0; i < candles.length; i++) {
    var ts = candleTs(candles[i]);
    if (!ts) continue;
    var h = new Date(ts).getUTCHours();
    if (h >= sess.start && h < sess.end) {
      highs.push(candles[i].high);
      lows.push(candles[i].low);
    }
  }
  if (!highs.length) return null;
  var rh = Math.max.apply(null, highs.slice(-40));
  var rl = Math.min.apply(null, lows.slice(-40));
  return { session: sessionName, high: rh, low: rl, mid: (rh + rl) / 2 };
}

function detectRange(candles, opts) {
  opts = opts || {};
  var lookback = opts.lookback || 16;
  var minBars = opts.minBars || 4;
  if (!candles || candles.length < lookback + 2) {
    return { ok: false, reason: "INSUFFICIENT_BARS" };
  }
  var end = candles.length - 1;
  var start = Math.max(0, end - lookback);
  var window = candles.slice(start, end);
  if (window.length < minBars) return { ok: false, reason: "RANGE_TOO_SHORT" };

  var rangeHigh = -Infinity, rangeLow = Infinity, sumRange = 0;
  for (var i = 0; i < window.length; i++) {
    if (window[i].high > rangeHigh) rangeHigh = window[i].high;
    if (window[i].low < rangeLow) rangeLow = window[i].low;
    sumRange += window[i].high - window[i].low;
  }
  var height = rangeHigh - rangeLow;
  if (!(height > 0)) return { ok: false, reason: "ZERO_HEIGHT" };
  var avgBar = sumRange / window.length;
  var compression = avgBar > 0 ? height / avgBar : 0;
  var isCompressed = compression <= 4.5;

  var last = candles[end];
  var mid = (rangeHigh + rangeLow) / 2;
  var close = last.close;
  var expandBull = close > rangeHigh;
  var expandBear = close < rangeLow;
  var manipBull = last.low < rangeLow && close > rangeLow && close < rangeHigh && !expandBear;
  var manipBear = last.high > rangeHigh && close < rangeHigh && close > rangeLow && !expandBull;
  var inside = close <= rangeHigh && close >= rangeLow;
  var atHigh = inside && close >= mid + height * 0.35;
  var atLow = inside && close <= mid - height * 0.35;

  var phase = "RANGE";
  var bias = "NEUTRAL";
  var model = null;
  if (expandBull) { phase = "EXPANSION_BULL"; bias = "BUY"; model = "CRT_EXPANSION_HIGH"; }
  else if (expandBear) { phase = "EXPANSION_BEAR"; bias = "SELL"; model = "CRT_EXPANSION_LOW"; }
  else if (manipBull) { phase = "MANIPULATION_LOW"; bias = "BUY"; model = "CRT_FALSE_BREAK_LOW"; }
  else if (manipBear) { phase = "MANIPULATION_HIGH"; bias = "SELL"; model = "CRT_FALSE_BREAK_HIGH"; }
  else if (atLow && isCompressed) { phase = "ACCUMULATION_LOW"; bias = "BUY"; model = "CRT_RANGE_LOW"; }
  else if (atHigh && isCompressed) { phase = "DISTRIBUTION_HIGH"; bias = "SELL"; model = "CRT_RANGE_HIGH"; }
  else if (inside) { phase = "INSIDE_RANGE"; bias = "NEUTRAL"; model = "CRT_CONSOLIDATION"; }

  var strength = 0;
  if (expandBull || expandBear) strength = isCompressed ? 14 : 11;
  else if (manipBull || manipBear) strength = 12;
  else if (atLow || atHigh) strength = isCompressed ? 8 : 5;
  else if (inside) strength = 2;

  return {
    ok: true,
    phase: phase,
    bias: bias,
    model: model,
    rangeHigh: rangeHigh,
    rangeLow: rangeLow,
    mid: mid,
    height: height,
    compression: Math.round(compression * 100) / 100,
    isCompressed: isCompressed,
    expandBull: expandBull,
    expandBear: expandBear,
    manipBull: manipBull,
    manipBear: manipBear,
    inside: inside,
    strength: strength,
    lookback: window.length,
    lastClose: close
  };
}

/**
 * Full CRT analysis for UI + strategy.
 */
function analyzeCRT(h1Candles, m15Candles, opts) {
  opts = opts || {};
  var timeframe = opts.timeframe || "H1";
  var primary = h1Candles && h1Candles.length ? h1Candles : m15Candles;
  var h1 = detectRange(h1Candles, { lookback: 16, minBars: 5 });
  var m15 = detectRange(m15Candles, { lookback: 12, minBars: 4 });
  var ref = pickReference(primary || [], 20);

  var sweeps = [];
  var displacement = null;
  if (h1.ok && h1Candles) {
    sweeps = detectSweeps(h1Candles, h1.rangeHigh, h1.rangeLow, Math.max(0, h1Candles.length - 20));
    displacement = detectDisplacement(h1Candles, Math.max(0, h1Candles.length - 8));
  }

  var sessions = {
    asia: sessionRange(primary, "ASIA"),
    london: sessionRange(primary, "LONDON"),
    newYork: sessionRange(primary, "NEW_YORK")
  };

  var aligned = false;
  var dir = null;
  var score = 0;
  var notes = [];

  if (h1.ok) {
    score += Math.min(h1.strength, 10);
    notes.push("H1 " + h1.phase);
    if (h1.bias === "BUY" || h1.bias === "SELL") dir = h1.bias;
  }
  if (m15.ok) {
    score += Math.min(m15.strength, 5);
    notes.push("M15 " + m15.phase);
    if (dir && m15.bias === dir) {
      aligned = true;
      score += 5;
      notes.push("TF aligned");
    } else if (!dir && (m15.bias === "BUY" || m15.bias === "SELL")) {
      dir = m15.bias;
    }
  }

  if (sweeps.length) {
    var lastSweep = sweeps[sweeps.length - 1];
    if (lastSweep.type === "SWEEP_LOW" && dir !== "SELL") {
      score += 3;
      notes.push("Sweep low");
      if (!dir) dir = "BUY";
    }
    if (lastSweep.type === "SWEEP_HIGH" && dir !== "BUY") {
      score += 3;
      notes.push("Sweep high");
      if (!dir) dir = "SELL";
    }
  }
  if (displacement) {
    if ((displacement.direction === "BULL" && dir === "BUY") || (displacement.direction === "BEAR" && dir === "SELL")) {
      score += 4;
      notes.push("Displacement " + displacement.direction);
    }
  }

  score = Math.min(20, score);

  var currentPrice = primary && primary.length ? primary[primary.length - 1].close : null;
  var confirmation =
    aligned &&
    h1.ok &&
    (h1.phase.indexOf("EXPANSION") >= 0 || h1.phase.indexOf("MANIPULATION") >= 0) &&
    !!displacement;

  // Levels only when bias clear — still evidence based
  var entry = null, sl = null, tp1 = null, tp2 = null, tp3 = null, invalidation = null, rr = null;
  if (h1.ok && dir && currentPrice != null) {
    if (dir === "BUY") {
      entry = currentPrice;
      sl = h1.rangeLow;
      invalidation = h1.rangeLow;
      var risk = entry - sl;
      if (risk > 0) {
        tp1 = entry + risk;
        tp2 = entry + risk * 2;
        tp3 = entry + risk * 3;
        rr = 1;
      }
    } else if (dir === "SELL") {
      entry = currentPrice;
      sl = h1.rangeHigh;
      invalidation = h1.rangeHigh;
      var riskS = sl - entry;
      if (riskS > 0) {
        tp1 = entry - riskS;
        tp2 = entry - riskS * 2;
        tp3 = entry - riskS * 3;
        rr = 1;
      }
    }
  }

  return {
    ok: h1.ok || m15.ok,
    timeframe: timeframe,
    reference: ref,
    direction: dir,
    aligned: aligned,
    confirmation: confirmation,
    score: score,
    confidenceHint: Math.min(100, 40 + score * 3),
    h1: h1,
    m15: m15,
    sweeps: sweeps.slice(-5),
    displacement: displacement,
    sessions: sessions,
    currentPrice: currentPrice,
    entry: entry,
    sl: sl,
    tp1: tp1,
    tp2: tp2,
    tp3: tp3,
    invalidation: invalidation,
    rr: rr,
    summary: notes.join(" · ") || "No CRT",
    explanation: buildExplanation(h1, m15, sweeps, displacement, confirmation, dir)
  };
}

function buildExplanation(h1, m15, sweeps, displacement, confirmation, dir) {
  var parts = [];
  if (h1 && h1.ok) parts.push("H1 CRT phase " + h1.phase + " (range " + h1.rangeLow.toFixed(2) + "–" + h1.rangeHigh.toFixed(2) + ")");
  if (m15 && m15.ok) parts.push("M15 " + m15.phase);
  if (sweeps && sweeps.length) parts.push("Recent " + sweeps[sweeps.length - 1].type);
  if (displacement) parts.push("Displacement " + displacement.direction);
  if (confirmation) parts.push("CRT confirmation present");
  else parts.push("CRT confirmation incomplete");
  if (dir) parts.push("Bias " + dir);
  else parts.push("No directional bias");
  return parts.join(". ") + ".";
}

module.exports = {
  detectRange: detectRange,
  analyzeCRT: analyzeCRT,
  pickReference: pickReference,
  sessionOfTs: sessionOfTs,
  SESSIONS: SESSIONS
};
