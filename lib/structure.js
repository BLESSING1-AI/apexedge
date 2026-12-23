/** ApexEdge AETHER X — Market Structure */
function findSwings(candles, left, right) {
  left = left || 2; right = right || 2;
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
    if (isHigh) swings.push({ type: "HIGH", index: i, price: candles[i].high });
    if (isLow) swings.push({ type: "LOW", index: i, price: candles[i].low });
  }
  return swings;
}
function classifyStructure(swings) {
  if (!swings || swings.length < 4) return { bias: "UNCLEAR" };
  var highs = swings.filter(function (s) { return s.type === "HIGH"; }).slice(-4);
  var lows = swings.filter(function (s) { return s.type === "LOW"; }).slice(-4);
  var hh = highs.length >= 2 && highs[highs.length - 1].price > highs[highs.length - 2].price;
  var lh = highs.length >= 2 && highs[highs.length - 1].price < highs[highs.length - 2].price;
  var hl = lows.length >= 2 && lows[lows.length - 1].price > lows[lows.length - 2].price;
  var ll = lows.length >= 2 && lows[lows.length - 1].price < lows[lows.length - 2].price;
  var bias = "RANGE";
  if (hh && hl) bias = "BULLISH";
  else if (lh && ll) bias = "BEARISH";
  return { bias: bias, hh: hh, hl: hl, lh: lh, ll: ll };
}
function detectBOS(candles, swings) {
  if (!candles || !swings || swings.length < 2) return null;
  var last = candles[candles.length - 1];
  var highs = swings.filter(function (s) { return s.type === "HIGH"; });
  var lows = swings.filter(function (s) { return s.type === "LOW"; });
  if (!highs.length || !lows.length) return null;
  var rh = highs[highs.length - 1], rl = lows[lows.length - 1];
  if (last.close > rh.price && rh.index < candles.length - 1) return { type: "BOS_BULL", level: rh.price };
  if (last.close < rl.price && rl.index < candles.length - 1) return { type: "BOS_BEAR", level: rl.price };
  return null;
}
function detectCHoCH(structure, bos) {
  if (!structure || !bos) return null;
  if (structure.bias === "BULLISH" && bos.type === "BOS_BEAR") return { type: "CHoCH_BEAR" };
  if (structure.bias === "BEARISH" && bos.type === "BOS_BULL") return { type: "CHoCH_BULL" };
  return null;
}
function detectFVGs(candles, maxAge) {
  maxAge = maxAge || 50;
  var fvgs = [];
  if (!candles || candles.length < 3) return fvgs;
  var start = Math.max(1, candles.length - maxAge);
  for (var i = start; i < candles.length - 1; i++) {
    var c0 = candles[i - 1], c2 = candles[i + 1];
    if (c0.high < c2.low) {
      var mitigated = false;
      for (var j = i + 2; j < candles.length; j++) if (candles[j].low <= c0.high) { mitigated = true; break; }
      fvgs.push({ type: "BULLISH_FVG", top: c2.low, bottom: c0.high, mitigated: mitigated, status: mitigated ? "MITIGATED" : "ACTIVE" });
    }
    if (c0.low > c2.high) {
      var mitB = false;
      for (var k = i + 2; k < candles.length; k++) if (candles[k].high >= c0.low) { mitB = true; break; }
      fvgs.push({ type: "BEARISH_FVG", top: c0.low, bottom: c2.high, mitigated: mitB, status: mitB ? "MITIGATED" : "ACTIVE" });
    }
  }
  return fvgs;
}
function detectEqualLevels(swings, tolerancePct) {
  tolerancePct = tolerancePct || 0.08;
  var equals = [], highs = swings.filter(function (s) { return s.type === "HIGH"; }), lows = swings.filter(function (s) { return s.type === "LOW"; });
  function find(arr, type) {
    for (var i = 0; i < arr.length; i++) for (var j = i + 1; j < arr.length; j++) {
      var avg = (arr[i].price + arr[j].price) / 2;
      if (avg > 0 && (Math.abs(arr[i].price - arr[j].price) / avg) * 100 <= tolerancePct) equals.push({ type: type, price: avg });
    }
  }
  find(highs, "EQUAL_HIGHS"); find(lows, "EQUAL_LOWS");
  return equals;
}
function analyzeStructure(candles) {
  if (!candles || candles.length < 20) return { ok: false, reason: "INSUFFICIENT_CANDLES" };
  var swings = findSwings(candles, 2, 2);
  var structure = classifyStructure(swings);
  var bos = detectBOS(candles, swings);
  var choch = detectCHoCH(structure, bos);
  var fvgs = detectFVGs(candles, 40);
  return {
    ok: true, swings: swings, structure: structure, bos: bos, choch: choch,
    fvgs: fvgs, activeFvgs: fvgs.filter(function (f) { return f.status === "ACTIVE"; }),
    equalLevels: detectEqualLevels(swings, 0.08), bias: structure.bias
  };
}
module.exports = { analyzeStructure: analyzeStructure, findSwings: findSwings, detectBOS: detectBOS, detectFVGs: detectFVGs };
