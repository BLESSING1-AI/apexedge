/**
 * ApexEdge AETHER X — Market Structure Engine
 * Swing detection, BOS, CHoCH, FVG, liquidity pools.
 * Uses closed candles only. No look-ahead.
 */

function findSwings(candles, left, right) {
  left = left || 2;
  right = right || 2;
  var swings = [];
  if (!candles || candles.length < left + right + 1) return swings;

  for (var i = left; i < candles.length - right; i++) {
    var isHigh = true, isLow = true;
    for (var l = 1; l <= left; l++) {
      if (candles[i].high <= candles[i - l].high) isHigh = false;
      if (candles[i].low >= candles[i - l].low) isLow = false;
    }
    for (var r = 1; r <= right; r++) {
      if (candles[i].high <= candles[i + r].high) isHigh = false;
      if (candles[i].low >= candles[i + r].low) isLow = false;
    }
    if (isHigh) {
      swings.push({ type: "HIGH", index: i, price: candles[i].high, time: candles[i].time || null });
    }
    if (isLow) {
      swings.push({ type: "LOW", index: i, price: candles[i].low, time: candles[i].time || null });
    }
  }
  return swings;
}

function classifyStructure(swings) {
  if (!swings || swings.length < 4) {
    return { bias: "UNCLEAR", hh: false, hl: false, lh: false, ll: false, description: "Insufficient swings" };
  }
  var highs = swings.filter(function (s) { return s.type === "HIGH"; }).slice(-4);
  var lows = swings.filter(function (s) { return s.type === "LOW"; }).slice(-4);

  var hh = highs.length >= 2 && highs[highs.length - 1].price > highs[highs.length - 2].price;
  var lh = highs.length >= 2 && highs[highs.length - 1].price < highs[highs.length - 2].price;
  var hl = lows.length >= 2 && lows[lows.length - 1].price > lows[lows.length - 2].price;
  var ll = lows.length >= 2 && lows[lows.length - 1].price < lows[lows.length - 2].price;

  var bias = "RANGE";
  if (hh && hl) bias = "BULLISH";
  else if (lh && ll) bias = "BEARISH";
  else if (hh && ll) bias = "EXPANDING";
  else if (lh && hl) bias = "CONTRACTING";

  return {
    bias: bias,
    hh: hh, hl: hl, lh: lh, ll: ll,
    lastHigh: highs.length ? highs[highs.length - 1] : null,
    lastLow: lows.length ? lows[lows.length - 1] : null,
    description: bias + (hh ? " HH" : "") + (hl ? " HL" : "") + (lh ? " LH" : "") + (ll ? " LL" : "")
  };
}

function detectBOS(candles, swings) {
  if (!candles || !swings || swings.length < 2) return null;
  var last = candles[candles.length - 1];
  var highs = swings.filter(function (s) { return s.type === "HIGH"; });
  var lows = swings.filter(function (s) { return s.type === "LOW"; });
  if (!highs.length || !lows.length) return null;

  var recentHigh = highs[highs.length - 1];
  var recentLow = lows[lows.length - 1];

  // Confirmed BOS requires close beyond the level
  if (last.close > recentHigh.price && recentHigh.index < candles.length - 1) {
    return { type: "BOS_BULL", level: recentHigh.price, index: recentHigh.index, confirmed: true };
  }
  if (last.close < recentLow.price && recentLow.index < candles.length - 1) {
    return { type: "BOS_BEAR", level: recentLow.price, index: recentLow.index, confirmed: true };
  }
  return null;
}

function detectCHoCH(structure, bos) {
  if (!structure || !bos) return null;
  if (structure.bias === "BULLISH" && bos.type === "BOS_BEAR") {
    return { type: "CHoCH_BEAR", from: "BULLISH", level: bos.level };
  }
  if (structure.bias === "BEARISH" && bos.type === "BOS_BULL") {
    return { type: "CHoCH_BULL", from: "BEARISH", level: bos.level };
  }
  return null;
}

function detectFVGs(candles, maxAge) {
  maxAge = maxAge || 50;
  var fvgs = [];
  if (!candles || candles.length < 3) return fvgs;
  var start = Math.max(1, candles.length - maxAge);

  for (var i = start; i < candles.length - 1; i++) {
    var c0 = candles[i - 1];
    var c1 = candles[i];
    var c2 = candles[i + 1];

    // Bullish FVG: gap between c0.high and c2.low
    if (c0.high < c2.low) {
      var top = c2.low;
      var bot = c0.high;
      var mitigated = false;
      for (var j = i + 2; j < candles.length; j++) {
        if (candles[j].low <= bot) { mitigated = true; break; }
      }
      fvgs.push({
        type: "BULLISH_FVG",
        top: top,
        bottom: bot,
        mid: (top + bot) / 2,
        index: i,
        time: c1.time || null,
        mitigated: mitigated,
        status: mitigated ? "MITIGATED" : "ACTIVE"
      });
    }

    // Bearish FVG: gap between c0.low and c2.high
    if (c0.low > c2.high) {
      var topB = c0.low;
      var botB = c2.high;
      var mitB = false;
      for (var k = i + 2; k < candles.length; k++) {
        if (candles[k].high >= topB) { mitB = true; break; }
      }
      fvgs.push({
        type: "BEARISH_FVG",
        top: topB,
        bottom: botB,
        mid: (topB + botB) / 2,
        index: i,
        time: c1.time || null,
        mitigated: mitB,
        status: mitB ? "MITIGATED" : "ACTIVE"
      });
    }
  }
  return fvgs;
}

function detectEqualLevels(swings, tolerancePct) {
  tolerancePct = tolerancePct || 0.05;
  var equals = [];
  var highs = swings.filter(function (s) { return s.type === "HIGH"; });
  var lows = swings.filter(function (s) { return s.type === "LOW"; });

  function findEquals(arr, type) {
    for (var i = 0; i < arr.length; i++) {
      for (var j = i + 1; j < arr.length; j++) {
        var diff = Math.abs(arr[i].price - arr[j].price);
        var avg = (arr[i].price + arr[j].price) / 2;
        if (avg > 0 && (diff / avg) * 100 <= tolerancePct) {
          equals.push({
            type: type,
            price: avg,
            level1: arr[i],
            level2: arr[j]
          });
        }
      }
    }
  }
  findEquals(highs, "EQUAL_HIGHS");
  findEquals(lows, "EQUAL_LOWS");
  return equals;
}

function analyzeStructure(candles) {
  if (!candles || candles.length < 20) {
    return { ok: false, reason: "INSUFFICIENT_CANDLES" };
  }
  var swings = findSwings(candles, 2, 2);
  var structure = classifyStructure(swings);
  var bos = detectBOS(candles, swings);
  var choch = detectCHoCH(structure, bos);
  var fvgs = detectFVGs(candles, 40);
  var equals = detectEqualLevels(swings, 0.08);
  var activeFvgs = fvgs.filter(function (f) { return f.status === "ACTIVE"; });

  return {
    ok: true,
    swings: swings,
    structure: structure,
    bos: bos,
    choch: choch,
    fvgs: fvgs,
    activeFvgs: activeFvgs,
    equalLevels: equals,
    bias: structure.bias
  };
}

module.exports = {
  findSwings: findSwings,
  classifyStructure: classifyStructure,
  detectBOS: detectBOS,
  detectCHoCH: detectCHoCH,
  detectFVGs: detectFVGs,
  detectEqualLevels: detectEqualLevels,
  analyzeStructure: analyzeStructure
};
