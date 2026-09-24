/**
 * Real OHLC candles for XAUUSD + BTCUSD only.
 * BTC → Coinbase Exchange public candles
 * XAU → Coinbase XAU-USD when available, else Yahoo GC=F
 */
const ALLOWED = { XAUUSD: true, BTCUSD: true };
const GRANULARITY = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400
};
const YAHOO_INTERVAL = {
  M1: "1m", M5: "5m", M15: "15m", M30: "30m", H1: "60m", H4: "60m", D1: "1d"
};

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
}

async function coinbaseCandles(product, gran, limit) {
  const url =
    "https://api.exchange.coinbase.com/products/" +
    encodeURIComponent(product) +
    "/candles?granularity=" +
    gran +
    "&limit=" +
    (limit || 300);
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error("Coinbase candles HTTP " + r.status);
  const rows = await r.json();
  if (!Array.isArray(rows)) throw new Error("Coinbase candles bad shape");
  const candles = rows
    .map(function (row) {
      return {
        time: Number(row[0]),
        open: Number(row[3]),
        high: Number(row[2]),
        low: Number(row[1]),
        close: Number(row[4]),
        volume: Number(row[5] || 0)
      };
    })
    .filter(function (c) {
      return c.time && c.open && c.high && c.low && c.close;
    })
    .sort(function (a, b) {
      return a.time - b.time;
    });
  return candles;
}

async function yahooCandles(symbol, interval, range) {
  const url =
    "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(symbol) +
    "?interval=" +
    interval +
    "&range=" +
    (range || "5d");
  const r = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "ApexEdge/1.0" }
  });
  if (!r.ok) throw new Error("Yahoo HTTP " + r.status);
  const data = await r.json();
  const result = data && data.chart && data.chart.result && data.chart.result[0];
  if (!result || !result.timestamp) throw new Error("Yahoo empty");
  const q = result.indicators.quote[0];
  const candles = [];
  for (var i = 0; i < result.timestamp.length; i++) {
    var o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if (o == null || h == null || l == null || c == null) continue;
    candles.push({
      time: result.timestamp[i],
      open: Number(o),
      high: Number(h),
      low: Number(l),
      close: Number(c),
      volume: q.volume && q.volume[i] != null ? Number(q.volume[i]) : 0
    });
  }
  return candles;
}

function aggregateH4(candles) {
  var out = [];
  var bucket = null;
  for (var i = 0; i < candles.length; i++) {
    var c = candles[i];
    var t = Math.floor(c.time / 14400) * 14400;
    if (!bucket || bucket.time !== t) {
      if (bucket) out.push(bucket);
      bucket = { time: t, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume || 0 };
    } else {
      bucket.high = Math.max(bucket.high, c.high);
      bucket.low = Math.min(bucket.low, c.low);
      bucket.close = c.close;
      bucket.volume += c.volume || 0;
    }
  }
  if (bucket) out.push(bucket);
  return out;
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });

  const symbol = String((req.query && req.query.symbol) || "XAUUSD").toUpperCase();
  const tf = String((req.query && req.query.tf) || "H1").toUpperCase();
  if (!ALLOWED[symbol]) {
    return res.status(400).json({ ok: false, error: "Symbol not supported. Use XAUUSD or BTCUSD." });
  }
  if (!GRANULARITY[tf]) {
    return res.status(400).json({ ok: false, error: "Invalid timeframe" });
  }

  try {
    var candles = [];
    var source = "";
    if (symbol === "BTCUSD") {
      candles = await coinbaseCandles("BTC-USD", GRANULARITY[tf], 300);
      source = "coinbase";
    } else {
      try {
        candles = await coinbaseCandles("XAU-USD", GRANULARITY[tf], 300);
        source = "coinbase";
      } catch (e1) {
        var yInt = YAHOO_INTERVAL[tf] || "60m";
        var range = tf === "D1" ? "6mo" : tf === "H4" || tf === "H1" ? "1mo" : "5d";
        candles = await yahooCandles("GC=F", yInt, range);
        if (tf === "H4" && yInt === "60m") candles = aggregateH4(candles);
        source = "yahoo:GC=F";
      }
    }
    if (!candles.length) throw new Error("No candles");
    return res.status(200).json({
      ok: true,
      symbol: symbol,
      tf: tf,
      source: source,
      at: new Date().toISOString(),
      candles: candles
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      symbol: symbol,
      tf: tf,
      error: err.message || "OHLC unavailable",
      candles: []
    });
  }
};
