/**
 * Real OHLC candles — XAUUSD + BTCUSD only.
 * Spot sources only. No Yahoo. No GC=F futures.
 *
 * Coinbase-first (fast, no API key / daily credit burn):
 *   BTCUSD → Coinbase BTC-USD
 *   XAUUSD → Coinbase PAXG-USD (Coinbase has no XAU-USD product)
 *            Twelve Data only if Coinbase fails
 *
 * Coinbase granularities only: 60, 300, 900, 3600, 21600, 86400
 * M30 (1800) and H4 (14400) are aggregated from M15 / H1.
 */
const ALLOWED = { XAUUSD: true, BTCUSD: true };
const GRANULARITY = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400
};
// Native Coinbase-supported seconds
const CB_NATIVE = { 60: true, 300: true, 900: true, 3600: true, 21600: true, 86400: true };
const TWELVE_INTERVAL = {
  M1: "1min", M5: "5min", M15: "15min", M30: "30min", H1: "1h", H4: "4h", D1: "1day"
};
const TWELVE_OUTPUT = {
  M1: 120, M5: 150, M15: 150, M30: 120, H1: 150, H4: 120, D1: 150
};

const CACHE = new Map();
const CACHE_TTL_MS = {
  M1: 20000, M5: 35000, M15: 50000, M30: 60000, H1: 60000, H4: 90000, D1: 120000
};

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
}

function collectTwelveKeys() {
  var keys = [];
  var fixed = [
    "TWELVE_DATA_API_KEY", "TWELVE_DATA_API_KEY_", "TWELVEDATA_API_KEY",
    "TWELVE_DATA_API_KEY_2", "TWELVE_DATA_API_KEY_3"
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

function cacheKey(symbol, tf) { return symbol + ":" + tf; }

function getCached(symbol, tf) {
  var hit = CACHE.get(cacheKey(symbol, tf));
  if (!hit) return null;
  if (Date.now() - hit.at > (CACHE_TTL_MS[tf] || 45000)) {
    CACHE.delete(cacheKey(symbol, tf));
    return null;
  }
  return hit;
}

function setCached(symbol, tf, payload) {
  CACHE.set(cacheKey(symbol, tf), { at: Date.now(), payload: payload });
}

/** Aggregate lower-TF bars into higher TF (e.g. H1 → H4, M15 → M30). */
function aggregateBars(bars, targetSec) {
  if (!bars || !bars.length) return [];
  var out = [];
  var bucket = null;
  var bucketStart = 0;
  for (var i = 0; i < bars.length; i++) {
    var b = bars[i];
    var start = Math.floor(b.time / targetSec) * targetSec;
    if (!bucket || start !== bucketStart) {
      if (bucket) out.push(bucket);
      bucketStart = start;
      bucket = {
        time: start,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume || 0
      };
    } else {
      if (b.high > bucket.high) bucket.high = b.high;
      if (b.low < bucket.low) bucket.low = b.low;
      bucket.close = b.close;
      bucket.volume += b.volume || 0;
    }
  }
  if (bucket) out.push(bucket);
  return out;
}

async function coinbaseCandlesRaw(product, gran) {
  var end = Math.floor(Date.now() / 1000);
  var start = end - gran * 320;
  var url =
    "https://api.exchange.coinbase.com/products/" +
    encodeURIComponent(product) +
    "/candles?granularity=" +
    gran +
    "&start=" +
    new Date(start * 1000).toISOString() +
    "&end=" +
    new Date(end * 1000).toISOString();
  var r = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "ApexEdge/1.1" }
  });
  if (!r.ok) {
    var body = "";
    try { body = await r.text(); } catch (e) {}
    throw new Error("Coinbase candles HTTP " + r.status + (body ? " " + body.slice(0, 80) : ""));
  }
  var rows = await r.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error("Coinbase candles empty");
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

/**
 * Fetch Coinbase candles for any of our TFs.
 * Unsupported granularities are built by aggregation.
 */
async function coinbaseCandles(product, tf) {
  var target = GRANULARITY[tf];
  if (!target) throw new Error("Invalid tf");

  if (CB_NATIVE[target]) {
    return coinbaseCandlesRaw(product, target);
  }

  // Aggregate from a native lower TF
  var baseGran;
  if (tf === "H4") baseGran = 3600;       // 4 × H1
  else if (tf === "M30") baseGran = 900;  // 2 × M15
  else throw new Error("No Coinbase aggregation path for " + tf);

  var base = await coinbaseCandlesRaw(product, baseGran);
  var agg = aggregateBars(base, target);
  if (!agg.length) throw new Error("Coinbase aggregate empty for " + tf);
  return agg;
}

async function twelveCandles(symbol, interval, outputsize, apiKey) {
  var url =
    "https://api.twelvedata.com/time_series?symbol=" +
    encodeURIComponent(symbol) +
    "&interval=" +
    encodeURIComponent(interval) +
    "&outputsize=" +
    (outputsize || 150) +
    "&apikey=" +
    encodeURIComponent(apiKey);
  var r = await fetch(url, { headers: { Accept: "application/json" } });
  var data = await r.json();
  if (!r.ok || (data && data.status === "error") || (data && data.code)) {
    throw new Error(
      String((data && (data.message || data.status)) || "Twelve OHLC HTTP " + r.status)
    );
  }
  var values = data && data.values;
  if (!Array.isArray(values) || !values.length) throw new Error("Twelve OHLC empty");
  var candles = values
    .map(function (row) {
      var t = Math.floor(new Date(row.datetime + "Z").getTime() / 1000);
      if (!t || isNaN(t)) t = Math.floor(new Date(row.datetime).getTime() / 1000);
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
  var lastErr = "no Twelve Data API key";
  for (var i = 0; i < keys.length; i++) {
    try {
      return await twelveCandles(symbol, interval, outputsize, keys[i]);
    } catch (e) {
      lastErr = e.message || String(e);
    }
  }
  throw new Error(lastErr);
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });

  var symbol = String((req.query && req.query.symbol) || "XAUUSD").toUpperCase();
  var tf = String((req.query && req.query.tf) || "H1").toUpperCase();
  if (!ALLOWED[symbol]) {
    return res.status(400).json({ ok: false, error: "Symbol not supported. Use XAUUSD or BTCUSD." });
  }
  if (!GRANULARITY[tf]) {
    return res.status(400).json({ ok: false, error: "Invalid timeframe" });
  }

  var cached = getCached(symbol, tf);
  if (cached && cached.payload && cached.payload.candles && cached.payload.candles.length) {
    return res.status(200).json(
      Object.assign({}, cached.payload, {
        cached: true,
        cacheAgeMs: Date.now() - cached.at
      })
    );
  }

  try {
    var candles = [];
    var source = "";
    var errors = [];
    var keys = collectTwelveKeys();
    var product = symbol === "BTCUSD" ? "BTC-USD" : "PAXG-USD";

    // Coinbase first for both symbols
    try {
      candles = await coinbaseCandles(product, tf);
      source = "coinbase:" + product + (tf === "H4" || tf === "M30" ? ":agg" : "");
    } catch (eCb) {
      errors.push("coinbase:" + product + " " + (eCb.message || "failed"));
    }

    // Twelve only as backup (XAU or BTC if Coinbase down)
    if (!candles.length && keys.length) {
      var tdSym = symbol === "BTCUSD" ? "BTC/USD" : "XAU/USD";
      try {
        candles = await twelveCandlesWithKeys(
          tdSym,
          TWELVE_INTERVAL[tf] || "1h",
          TWELVE_OUTPUT[tf] || 150,
          keys
        );
        source = "twelvedata:" + tdSym;
      } catch (eTwelve) {
        errors.push("twelve: " + (eTwelve.message || "failed"));
      }
    }

    if (!candles.length) {
      return res.status(502).json({
        ok: false,
        symbol: symbol,
        tf: tf,
        error: "OHLC unavailable (Coinbase-first). " + errors.join("; "),
        candles: []
      });
    }

    if (symbol === "XAUUSD") {
      var lastC = candles[candles.length - 1].close;
      if (lastC < 1500 || lastC > 8000) {
        return res.status(502).json({
          ok: false,
          symbol: symbol,
          tf: tf,
          error: "Gold candle price out of spot range (" + lastC + ")",
          source: source,
          candles: []
        });
      }
    }

    var payload = {
      ok: true,
      symbol: symbol,
      tf: tf,
      source: source,
      at: new Date().toISOString(),
      candles: candles,
      cached: false
    };
    setCached(symbol, tf, payload);
    return res.status(200).json(payload);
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
