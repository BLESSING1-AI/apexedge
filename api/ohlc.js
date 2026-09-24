/**
 * Real OHLC candles — XAUUSD + BTCUSD only.
 * Must match the live quote source as closely as possible (spot, not futures).
 *
 * BTC  → Coinbase Exchange candles (spot)
 * XAU  → Twelve Data XAU/USD (spot) when API key present
 *      → never prefer GC=F futures for the chart while quote is spot
 */
const ALLOWED = { XAUUSD: true, BTCUSD: true };
const GRANULARITY = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400
};
const YAHOO_INTERVAL = {
  M1: "1m", M5: "5m", M15: "15m", M30: "30m", H1: "60m", H4: "60m", D1: "1d"
};
const TWELVE_INTERVAL = {
  M1: "1min", M5: "5min", M15: "15min", M30: "30min", H1: "1h", H4: "4h", D1: "1day"
};
const TWELVE_OUTPUT = {
  M1: 300, M5: 300, M15: 300, M30: 200, H1: 200, H4: 150, D1: 200
};

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
}

function collectTwelveKeys() {
  var keys = [];
  var fixed = [
    "TWELVE_DATA_API_KEY",
    "TWELVE_DATA_API_KEY_",
    "TWELVEDATA_API_KEY",
    "TWELVE_DATA_API_KEY_2",
    "TWELVE_DATA_API_KEY_3"
  ];
  for (var i = 0; i < fixed.length; i++) {
    var v = (process.env[fixed[i]] || "").trim();
    if (v && keys.indexOf(v) === -1) keys.push(v);
  }
  try {
    Object.keys(process.env || {}).forEach(function (name) {
      if (!/^TWELVE_?DATA_API_KEY/i.test(name)) return;
      var val = (process.env[name] || "").trim();
      if (val && keys.indexOf(val) === -1) keys.push(val);
    });
  } catch (e) {}
  return keys;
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
  return rows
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
}

async function twelveCandles(symbol, interval, outputsize, apiKey) {
  const url =
    "https://api.twelvedata.com/time_series?symbol=" +
    encodeURIComponent(symbol) +
    "&interval=" +
    encodeURIComponent(interval) +
    "&outputsize=" +
    (outputsize || 200) +
    "&apikey=" +
    encodeURIComponent(apiKey);
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  const data = await r.json();
  if (!r.ok || (data && data.status === "error") || (data && data.code)) {
    throw new Error(
      String((data && (data.message || data.status)) || "Twelve OHLC HTTP " + r.status)
    );
  }
  const values = data && data.values;
  if (!Array.isArray(values) || !values.length) throw new Error("Twelve OHLC empty");
  const candles = values
    .map(function (row) {
      var t = Math.floor(new Date(row.datetime + "Z").getTime() / 1000);
      if (!t || isNaN(t)) {
        t = Math.floor(new Date(row.datetime).getTime() / 1000);
      }
      return {
        time: t,
        open: Number(row.open),
        high: Number(row.high),
        low: Number(row.low),
        close: Number(row.close),
        volume: Number(row.volume || 0)
      };
    })
    .filter(function (c) {
      return c.time && c.open && c.high && c.low && c.close;
    })
    .sort(function (a, b) {
      return a.time - b.time;
    });
  if (!candles.length) throw new Error("Twelve OHLC parse empty");
  return candles;
}

async function twelveCandlesWithKeys(symbol, interval, outputsize, keys) {
  var lastErr = "no key";
  for (var i = 0; i < keys.length; i++) {
    try {
      return await twelveCandles(symbol, interval, outputsize, keys[i]);
    } catch (e) {
      lastErr = e.message || String(e);
    }
  }
  throw new Error(lastErr);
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
    var o = q.open[i],
      h = q.high[i],
      l = q.low[i],
      c = q.close[i];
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
      bucket = {
        time: t,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume || 0
      };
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
    return res.status(400).json({
      ok: false,
      error: "Symbol not supported. Use XAUUSD or BTCUSD."
    });
  }
  if (!GRANULARITY[tf]) {
    return res.status(400).json({ ok: false, error: "Invalid timeframe" });
  }

  try {
    var candles = [];
    var source = "";
    var keys = collectTwelveKeys();

    if (symbol === "BTCUSD") {
      candles = await coinbaseCandles("BTC-USD", GRANULARITY[tf], 300);
      source = "coinbase";
    } else {
      var twelveOk = false;
      if (keys.length) {
        try {
          candles = await twelveCandlesWithKeys(
            "XAU/USD",
            TWELVE_INTERVAL[tf] || "1h",
            TWELVE_OUTPUT[tf] || 200,
            keys
          );
          source = "twelvedata:XAU/USD";
          twelveOk = true;
        } catch (eTwelve) {
          source = "twelve_failed";
        }
      }

      if (!twelveOk) {
        try {
          candles = await coinbaseCandles("XAU-USD", GRANULARITY[tf], 300);
          source = "coinbase";
          twelveOk = true;
        } catch (eCb) {}
      }

      if (!twelveOk || !candles.length) {
        var yInt = YAHOO_INTERVAL[tf] || "60m";
        var range =
          tf === "D1" ? "6mo" : tf === "H4" || tf === "H1" ? "1mo" : "5d";
        candles = await yahooCandles("GC=F", yInt, range);
        if (tf === "H4" && yInt === "60m") candles = aggregateH4(candles);
        source = "yahoo:GC=F:futures";
      }
    }

    if (!candles.length) throw new Error("No candles");

    if (symbol === "XAUUSD") {
      var lastC = candles[candles.length - 1].close;
      if (lastC < 1500 || lastC > 8000) {
        return res.status(502).json({
          ok: false,
          symbol: symbol,
          tf: tf,
          error: "Gold candle price out of spot range",
          source: source,
          candles: []
        });
      }
    }

    return res.status(200).json({
      ok: true,
      symbol: symbol,
      tf: tf,
      source: source,
      at: new Date().toISOString(),
      candles: candles,
      warning:
        source.indexOf("futures") >= 0
          ? "Chart uses gold futures (GC=F). Live price may be spot — levels can differ from your MT5 broker."
          : null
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
