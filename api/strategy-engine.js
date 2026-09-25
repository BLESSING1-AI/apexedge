/**
 * Lightweight Edge Select engine — Hobby-safe single function.
 * Uses Coinbase public candles (via same products as /api/ohlc).
 */
const PRODUCT = { XAUUSD: "PAXG-USD", BTCUSD: "BTC-USD" };

async function candles(product, gran) {
  var r = await fetch(
    "https://api.exchange.coinbase.com/products/" +
      encodeURIComponent(product) +
      "/candles?granularity=" +
      gran,
    { headers: { Accept: "application/json", "User-Agent": "ApexEdge/1.1" } }
  );
  if (!r.ok) throw new Error("candles " + r.status);
  var rows = await r.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error("empty");
  return rows
    .map(function (row) {
      return {
        time: Number(row[0]),
        open: Number(row[3]),
        high: Number(row[2]),
        low: Number(row[1]),
        close: Number(row[4])
      };
    })
    .filter(function (c) { return c.time && c.close; })
    .sort(function (a, b) { return a.time - b.time; });
}

function ema(values, period) {
  if (!values.length) return null;
  var k = 2 / (period + 1);
  var e = values[0];
  for (var i = 1; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}

function analyzeMarket(sym, bars, eventRisk) {
  if (!bars || bars.length < 30) {
    return {
      symbol: sym,
      regime: "UNCERTAIN",
      bias: "NEUTRAL",
      score: 0,
      reason: "Insufficient data",
      entry: null,
      sl: null,
      tp1: null
    };
  }
  var closes = bars.map(function (b) { return b.close; });
  var last = bars[bars.length - 1];
  var e9 = ema(closes, 9);
  var e21 = ema(closes, 21);
  var e50 = ema(closes, 50);
  var slice = bars.slice(-20);
  var hi = Math.max.apply(null, slice.map(function (b) { return b.high; }));
  var lo = Math.min.apply(null, slice.map(function (b) { return b.low; }));
  var range = hi - lo || last.close * 0.001;
  var mid = (hi + lo) / 2;
  var bias = "NEUTRAL";
  if (e9 > e21 && last.close > e21) bias = "BUY";
  else if (e9 < e21 && last.close < e21) bias = "SELL";
  var regime = Math.abs(e9 - e50) / last.close > 0.003 ? "TRENDING" : "RANGING";
  var score = 40;
  if (bias !== "NEUTRAL") score += 15;
  if (regime === "TRENDING") score += 10;
  if (eventRisk === "EXTREME") score -= 25;
  else if (eventRisk === "HIGH") score -= 10;
  if (bias === "BUY" && last.close < mid) score += 8;
  if (bias === "SELL" && last.close > mid) score += 8;
  score = Math.max(0, Math.min(100, score));
  var entry = last.close;
  var sl = bias === "BUY" ? lo : bias === "SELL" ? hi : null;
  var tp1 =
    bias === "BUY" ? entry + range * 0.6 : bias === "SELL" ? entry - range * 0.6 : null;
  return {
    symbol: sym,
    regime: regime,
    bias: bias,
    score: score,
    reason:
      bias +
      " · " +
      regime +
      " · EMA9/21" +
      (eventRisk && eventRisk !== "LOW" ? " · event " + eventRisk : ""),
    entry: entry,
    sl: sl,
    tp1: tp1,
    price: last.close
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });

  var eventRisk = String((req.query && req.query.eventRisk) || "LOW").toUpperCase();
  try {
    var markets = {};
    var symbols = ["XAUUSD", "BTCUSD"];
    for (var i = 0; i < symbols.length; i++) {
      var sym = symbols[i];
      try {
        var bars = await candles(PRODUCT[sym], 3600);
        markets[sym] = analyzeMarket(sym, bars, eventRisk);
      } catch (e) {
        markets[sym] = {
          symbol: sym,
          regime: "UNCERTAIN",
          bias: "NEUTRAL",
          score: 0,
          reason: "Data unavailable: " + (e.message || "err"),
          entry: null,
          sl: null,
          tp1: null
        };
      }
    }
    return res.status(200).json({
      ok: true,
      at: new Date().toISOString(),
      eventRisk: eventRisk,
      markets: markets,
      source: "coinbase"
    });
  } catch (e) {
    return res.status(502).json({ ok: false, error: e.message || "engine failed" });
  }
};
