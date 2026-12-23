/**
 * ApexEdge AETHER X — Indicator Library
 */
function ema(values, period) {
  if (!values || values.length < period) return null;
  var k = 2 / (period + 1);
  var out = [];
  var sum = 0;
  for (var i = 0; i < period; i++) sum += values[i];
  var prev = sum / period;
  out[period - 1] = prev;
  for (var j = period; j < values.length; j++) {
    prev = values[j] * k + prev * (1 - k);
    out[j] = prev;
  }
  return out;
}
function rsi(closes, period) {
  period = period || 14;
  if (!closes || closes.length < period + 1) return null;
  var gains = [], losses = [];
  for (var i = 1; i < closes.length; i++) {
    var d = closes[i] - closes[i - 1];
    gains.push(d > 0 ? d : 0);
    losses.push(d < 0 ? -d : 0);
  }
  var avgGain = 0, avgLoss = 0;
  for (var k = 0; k < period; k++) { avgGain += gains[k]; avgLoss += losses[k]; }
  avgGain /= period; avgLoss /= period;
  var out = [];
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (var j = period; j < gains.length; j++) {
    avgGain = (avgGain * (period - 1) + gains[j]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[j]) / period;
    out[j + 1] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}
function atr(highs, lows, closes, period) {
  period = period || 14;
  if (!highs || highs.length < period + 1) return null;
  var trs = [highs[0] - lows[0]];
  for (var i = 1; i < highs.length; i++) {
    trs.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
  }
  var out = [];
  var sum = 0;
  for (var k = 0; k < period; k++) sum += trs[k];
  out[period - 1] = sum / period;
  for (var j = period; j < trs.length; j++) out[j] = (out[j - 1] * (period - 1) + trs[j]) / period;
  return out;
}
function macd(closes, fast, slow, signal) {
  fast = fast || 12; slow = slow || 26; signal = signal || 9;
  if (!closes || closes.length < slow + signal) return null;
  var emaFast = ema(closes, fast);
  var emaSlow = ema(closes, slow);
  if (!emaFast || !emaSlow) return null;
  var macdLine = [];
  for (var i = 0; i < closes.length; i++) {
    if (emaFast[i] != null && emaSlow[i] != null) macdLine[i] = emaFast[i] - emaSlow[i];
  }
  var valid = macdLine.filter(function (v) { return v != null; });
  var sigRaw = ema(valid, signal);
  if (!sigRaw) return null;
  var signalLine = [], hist = [], si = 0;
  for (var j = 0; j < macdLine.length; j++) {
    if (macdLine[j] != null) {
      signalLine[j] = sigRaw[si];
      hist[j] = macdLine[j] - (sigRaw[si] != null ? sigRaw[si] : 0);
      si++;
    }
  }
  return { macd: macdLine, signal: signalLine, histogram: hist };
}
function lastValid(arr) {
  if (!arr) return null;
  for (var i = arr.length - 1; i >= 0; i--) {
    if (arr[i] != null && !isNaN(arr[i])) return { value: arr[i], index: i };
  }
  return null;
}
function computeAll(candles) {
  if (!candles || candles.length < 50) return { ok: false, reason: "INSUFFICIENT_HISTORY" };
  var closes = candles.map(function (c) { return c.close; });
  var highs = candles.map(function (c) { return c.high; });
  var lows = candles.map(function (c) { return c.low; });
  var e9 = ema(closes, 9), e21 = ema(closes, 21), e50 = ema(closes, 50);
  var r = rsi(closes, 14), a = atr(highs, lows, closes, 14), m = macd(closes, 12, 26, 9);
  return {
    ok: true,
    close: closes[closes.length - 1],
    ema9: lastValid(e9) ? lastValid(e9).value : null,
    ema21: lastValid(e21) ? lastValid(e21).value : null,
    ema50: lastValid(e50) ? lastValid(e50).value : null,
    rsi: lastValid(r) ? lastValid(r).value : null,
    atr: lastValid(a) ? lastValid(a).value : null,
    macd: m ? {
      line: lastValid(m.macd) ? lastValid(m.macd).value : null,
      signal: lastValid(m.signal) ? lastValid(m.signal).value : null,
      hist: lastValid(m.histogram) ? lastValid(m.histogram).value : null
    } : null
  };
}
module.exports = { ema: ema, rsi: rsi, atr: atr, macd: macd, lastValid: lastValid, computeAll: computeAll };
