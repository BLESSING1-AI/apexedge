/**
 * ApexEdge AETHER X — Candle Range Theory (CRT)
 * Detects consolidation ranges, expansion breaks, and manipulation (false break).
 * Used as confluence — SIGNAL-ONLY.
 */

/**
 * Build a CRT range from recent closed candles.
 * @param {Array} candles - oldest → newest, each {open,high,low,close,time}
 * @param {Object} opts - { lookback: 12, minBars: 4, maxAtrMult: 2.2 }
 */
function detectRange(candles, opts) {
  opts = opts || {};
  var lookback = opts.lookback || 12;
  var minBars = opts.minBars || 4;

  if (!candles || candles.length < lookback + 2) {
    return { ok: false, reason: "INSUFFICIENT_BARS" };
  }

  // Use closed range window excluding last bar (forming)
  var end = candles.length - 1;
  var start = Math.max(0, end - lookback);
  var window = candles.slice(start, end);
  if (window.length < minBars) return { ok: false, reason: "RANGE_TOO_SHORT" };

  var rangeHigh = -Infinity;
  var rangeLow = Infinity;
  var sumRange = 0;
  for (var i = 0; i < window.length; i++) {
    if (window[i].high > rangeHigh) rangeHigh = window[i].high;
    if (window[i].low < rangeLow) rangeLow = window[i].low;
    sumRange += window[i].high - window[i].low;
  }
  var height = rangeHigh - rangeLow;
  if (!(height > 0)) return { ok: false, reason: "ZERO_HEIGHT" };

  var avgBar = sumRange / window.length;
  var compression = avgBar > 0 ? height / avgBar : 0;
  // Tighter compression = clearer CRT box (height small vs avg bar still ok for gold)
  var isCompressed = compression <= 4.5;

  var last = candles[end];
  var mid = (rangeHigh + rangeLow) / 2;
  var close = last.close;
  var high = last.high;
  var low = last.low;

  // Expansion: close beyond range
  var expandBull = close > rangeHigh;
  var expandBear = close < rangeLow;

  // Manipulation: wick beyond range, close back inside (turtle-soup style)
  var manipBull =
    low < rangeLow && close > rangeLow && close < rangeHigh && !expandBear;
  var manipBear =
    high > rangeHigh && close < rangeHigh && close > rangeLow && !expandBull;

  // Inside / at extremes
  var inside = close <= rangeHigh && close >= rangeLow;
  var atHigh = inside && close >= mid + height * 0.35;
  var atLow = inside && close <= mid - height * 0.35;

  var phase = "RANGE";
  var bias = "NEUTRAL";
  var model = null;

  if (expandBull) {
    phase = "EXPANSION_BULL";
    bias = "BUY";
    model = "CRT_EXPANSION_HIGH";
  } else if (expandBear) {
    phase = "EXPANSION_BEAR";
    bias = "SELL";
    model = "CRT_EXPANSION_LOW";
  } else if (manipBull) {
    phase = "MANIPULATION_LOW";
    bias = "BUY";
    model = "CRT_FALSE_BREAK_LOW";
  } else if (manipBear) {
    phase = "MANIPULATION_HIGH";
    bias = "SELL";
    model = "CRT_FALSE_BREAK_HIGH";
  } else if (atLow && isCompressed) {
    phase = "ACCUMULATION_LOW";
    bias = "BUY";
    model = "CRT_RANGE_LOW";
  } else if (atHigh && isCompressed) {
    phase = "DISTRIBUTION_HIGH";
    bias = "SELL";
    model = "CRT_RANGE_HIGH";
  } else if (inside) {
    phase = "INSIDE_RANGE";
    bias = "NEUTRAL";
    model = "CRT_CONSOLIDATION";
  }

  // Strength 0–15 for strategy scoring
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
 * Multi-TF CRT: H1 range primary, M15 confirmation.
 */
function analyzeCRT(h1Candles, m15Candles) {
  var h1 = detectRange(h1Candles, { lookback: 16, minBars: 5 });
  var m15 = detectRange(m15Candles, { lookback: 12, minBars: 4 });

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

  score = Math.min(20, score);

  return {
    ok: h1.ok || m15.ok,
    direction: dir,
    aligned: aligned,
    score: score,
    h1: h1,
    m15: m15,
    summary: notes.join(" · ") || "No CRT"
  };
}

module.exports = {
  detectRange: detectRange,
  analyzeCRT: analyzeCRT
};
