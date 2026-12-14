/**
 * ApexEdge AETHER X — Indicator Library
 * Deterministic calculations. No repainting. Closed-candle only.
 * All functions expect arrays of numbers (oldest → newest).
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

function sma(values, period) {
  if (!values || values.length < period) return null;
  var out = [];
  for (var i = period - 1; i < values.length; i++) {
    var s = 0;
    for (var j = 0; j < period; j++) s += values[i - j];
    out[i] = s / period;
  }
  return out;
}

function rsi(closes, period) {
  period = period || 14;
  if (!closes || closes.length < period + 1) return null;
  var gains = [];
  var losses = [];
  for (var i = 1; i < closes.length; i++) {
    var d = closes[i] - closes[i - 1];
    gains.push(d > 0 ? d : 0);
    losses.push(d < 0 ? -d : 0);
  }
  var avgGain = 0, avgLoss = 0;
  for (var k = 0; k < period; k++) {
    avgGain += gains[k];
    avgLoss += losses[k];
  }
  avgGain /= period;
  avgLoss /= period;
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
    var hl = highs[i] - lows[i];
    var hc = Math.abs(highs[i] - closes[i - 1]);
    var lc = Math.abs(lows[i] - closes[i - 1]);
    trs.push(Math.max(hl, hc, lc));
  }
  var out = [];
  var sum = 0;
  for (var k = 0; k < period; k++) sum += trs[k];
  out[period - 1] = sum / period;
  for (var j = period; j < trs.length; j++) {
    out[j] = (out[j - 1] * (period - 1) + trs[j]) / period;
  }
  return out;
}

function macd(closes, fast, slow, signal) {
  fast = fast || 12;
  slow = slow || 26;
  signal = signal || 9;
  if (!closes || closes.length < slow + signal) return null;
  var emaFast = ema(closes, fast);
  var emaSlow = ema(closes, slow);
  if (!emaFast || !emaSlow) return null;
  var macdLine = [];
  for (var i = 0; i < closes.length; i++) {
    if (emaFast[i] != null && emaSlow[i] != null) {
      macdLine[i] = emaFast[i] - emaSlow[i];
    }
  }
  var validMacd = macdLine.filter(function (v) { return v != null; });
  var sigRaw = ema(validMacd, signal);
  if (!sigRaw) return null;
  var signalLine = [];
  var hist = [];
  var si = 0;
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
  if (!candles || candles.length < 50) {
    return { ok: false, reason: "INSUFFICIENT_HISTORY", need: 50, have: candles ? candles.length : 0 };
  }
  var closes = candles.map(function (c) { return c.close; });
  var highs = candles.map(function (c) { return c.high; });
  var lows = candles.map(function (c) { return c.low; });

  var e9 = ema(closes, 9);
  var e21 = ema(closes, 21);
  var e50 = ema(closes, 50);
  var e200 = closes.length >= 200 ? ema(closes, 200) : null;
  var r = rsi(closes, 14);
  var a = atr(highs, lows, closes, 14);
  var m = macd(closes, 12, 26, 9);

  var lastClose = closes[closes.length - 1];
  var l9 = lastValid(e9);
  var l21 = lastValid(e21);
  var l50 = lastValid(e50);
  var l200 = lastValid(e200);
  var lRsi = lastValid(r);
  var lAtr = lastValid(a);

  return {
    ok: true,
    close: lastClose,
    ema9: l9 ? l9.value : null,
    ema21: l21 ? l21.value : null,
    ema50: l50 ? l50.value : null,
    ema200: l200 ? l200.value : null,
    rsi: lRsi ? lRsi.value : null,
    atr: lAtr ? lAtr.value : null,
    macd: m ? {
      line: lastValid(m.macd) ? lastValid(m.macd).value : null,
      signal: lastValid(m.signal) ? lastValid(m.signal).value : null,
      hist: lastValid(m.histogram) ? lastValid(m.histogram).value : null
    } : null,
    series: { ema9: e9, ema21: e21, ema50: e50, ema200: e200, rsi: r, atr: a, macd: m }
  };
}

module.exports = {
  ema: ema,
  sma: sma,
  rsi: rsi,
  atr: atr,
  macd: macd,
  lastValid: lastValid,
  computeAll: computeAll
};
