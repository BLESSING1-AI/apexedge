/**
 * Real OHLC — XAUUSD + BTCUSD + WTIUSD. Spot only. No Yahoo.
 *
 * Routing (quota-aware):
 *   XAUUSD → Coinbase PAXG-USD only (no Twelve)
 *   BTCUSD → Coinbase BTC-USD, Twelve BTC/USD only if Coinbase fails
 *   WTIUSD → Twelve Data WTI/USD via TWELVE_DATA_API_KEYoil (then other Twelve keys)
 *
 * Coinbase native gran: 60,300,900,3600,21600,86400
 * H4/M30 aggregated from H1/M15.
 */
const ALLOWED = { XAUUSD: true, BTCUSD: true, WTIUSD: true };
const GRANULARITY = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400
};
const CB_NATIVE = { 60: true, 300: true, 900: true, 3600: true, 21600: true, 86400: true };
const TWELVE_INTERVAL = {
  M1: "1min", M5: "5min", M15: "15min", M30: "30min", H1: "1h", H4: "4h", D1: "1day"
};
const TWELVE_OUTPUT = {
  M1: 120, M5: 150, M15: 150, M30: 120, H1: 150, H4: 120, D1: 150
};
const TWELVE_SYMBOL = {
  WTIUSD: "WTI/USD",
  BTCUSD: "BTC/USD"
};
const COINBASE_PRODUCT = {
  XAUUSD: "PAXG-USD",
  BTCUSD: "BTC-USD"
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

/** All Twelve keys. Oil-named keys first when forOil=true. */
function collectTwelveKeys(forOil) {
  var oilFirst = [];
  var rest = [];
  var oilNames = [
    "TWELVE_DATA_API_KEYoil",
    "TWELVE_DATA_API_KEY_OIL",
    "TWELVE_DATA_API_KEY_oil",
    "TWELVEDATA_API_KEY_OIL"
  ];
  var fixed = [
    "TWELVE_DATA_API_KEY", "TWELVE_DATA_API_KEY_", "TWELVEDATA_API_KEY",
    "TWELVE_DATA_API_KEY_2", "TWELVE_DATA_API_KEY_3"
  ];

  for (var i = 0; i < oilNames.length; i++) {
    var ov = (process.env[oilNames[i]] || "").trim();
    if (ov && oilFirst.indexOf(ov) === -1) oilFirst.push(ov);
  }
  for (var j = 0; j < fixed.length; j++) {
    var v = (process.env[fixed[j]] || "").trim();
    if (v && oilFirst.indexOf(v) === -1 && rest.indexOf(v) === -1) rest.push(v);
  }
  try {
    Object.keys(process.env || {}).forEach(function (name) {
      if (!/^TWELVE_?DATA_API_KEY/i.test(name)) return;
      var val = (process.env[name] || "").trim();
      if (!val) return;
      var isOil = /oil/i.test(name);
      if (isOil) {
        if (oilFirst.indexOf(val) === -1) oilFirst.push(val);
      } else if (oilFirst.indexOf(val) === -1 && rest.indexOf(val) === -1) {
        rest.push(val);
      }
    });
  } catch (e) {}

  if (forOil) return oilFirst.concat(rest);
  return rest.concat(oilFirst);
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

function mapCoinbaseRows(rows) {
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

async function coinbaseCandlesRaw(product, gran) {
  var url =
    "https://api.exchange.coinbase.com/products/" +
    encodeURIComponent(product) +
    "/candles?granularity=" +
    gran;
  var r = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "ApexEdge/1.1" }
  });
  if (!r.ok) {
    var body = "";
    try { body = await r.text(); } catch (e) {}
    throw new Error("Coinbase candles HTTP " + r.status + (body ? " " + body.slice(0, 100) : ""));
  }
  var rows = await r.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error("Coinbase candles empty");
  return mapCoinbaseRows(rows);
}

async function coinbaseCandles(product, tf) {
  var target = GRANULARITY[tf];
  if (!target) throw new Error("Invalid tf");

  if (CB_NATIVE[target]) {
    return coinbaseCandlesRaw(product, target);
  }

  var baseGran;
  if (tf === "H4") baseGran = 3600;
  else if (tf === "M30") baseGran = 900;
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

function priceSanity(symbol, lastClose) {
  if (symbol === "XAUUSD") return lastClose >= 1500 && lastClose <= 8000;
  if (symbol === "BTCUSD") return lastClose >= 10000 && lastClose <= 500000;
  if (symbol === "WTIUSD") return lastClose >= 20 && lastClose <= 200;
  return true;
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });

  var symbol = String((req.query && req.query.symbol) || "XAUUSD").toUpperCase();
  var tf = String((req.query && req.query.tf) || "H1").toUpperCase();
  if (!ALLOWED[symbol]) {
    return res.status(400).json({ ok: false, error: "Symbol not supported. Use XAUUSD, BTCUSD, or WTIUSD." });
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
    var forOil = symbol === "WTIUSD";
    var keys = collectTwelveKeys(forOil);
    var product = COINBASE_PRODUCT[symbol] || null;

    if (product) {
      try {
        candles = await coinbaseCandles(product, tf);
        source = "coinbase:" + product + (tf === "H4" || tf === "M30" ? ":agg" : "");
      } catch (eCb) {
        errors.push("coinbase:" + product + " " + (eCb.message || "failed"));
      }
    }

    if (!candles.length && TWELVE_SYMBOL[symbol] && keys.length) {
      var tdSym = TWELVE_SYMBOL[symbol];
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
    } else if (!candles.length && symbol === "XAUUSD") {
      errors.push("twelve: skipped for XAUUSD (use Coinbase PAXG)");
    } else if (!candles.length && symbol === "WTIUSD" && !keys.length) {
      errors.push("twelve: set TWELVE_DATA_API_KEYoil (or TWELVE_DATA_API_KEY) on Vercel");
    }

    if (!candles.length) {
      return res.status(502).json({
        ok: false,
        symbol: symbol,
        tf: tf,
        error: "OHLC unavailable. " + errors.join("; "),
        candles: []
      });
    }

    var lastC = candles[candles.length - 1].close;
    if (!priceSanity(symbol, lastC)) {
      return res.status(502).json({
        ok: false,
        symbol: symbol,
        tf: tf,
        error: "Candle price out of expected spot range (" + lastC + ")",
        source: source,
        candles: []
      });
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
