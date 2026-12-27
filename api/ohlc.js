/**
 * OHLC for full tradable universe (Yahoo + Coinbase + Twelve)
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

var universe = require("../lib/universe");
var YAHOO_MAP = universe.yahooMap();
var ALLOWED = {};
universe.listSymbols().forEach(function (s) {
  ALLOWED[s] = true;
});

const YAHOO_INTERVAL = {
  M1: "1m",
  M5: "5m",
  M15: "15m",
  M30: "30m",
  H1: "60m",
  H4: "60m",
  D1: "1d"
};

const YAHOO_RANGE = {
  M1: "1d",
  M5: "5d",
  M15: "5d",
  M30: "1mo",
  H1: "1mo",
  H4: "3mo",
  D1: "1y"
};

const GRANULARITY = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D1: 86400
};

const CB_NATIVE = { 60: true, 300: true, 900: true, 3600: true, 21600: true, 86400: true };
const CB_PRODUCT = {
  BTCUSD: "BTC-USD",
  ETHUSD: "ETH-USD",
  SOLUSD: "SOL-USD",
  XAUUSD: "PAXG-USD"
};
const TWELVE_INTERVAL = {
  M1: "1min",
  M5: "5min",
  M15: "15min",
  M30: "30min",
  H1: "1h",
  H4: "4h",
  D1: "1day"
};
const TWELVE_OUTPUT = {
  M1: 120,
  M5: 150,
  M15: 150,
  M30: 120,
  H1: 150,
  H4: 120,
  D1: 150
};

const CACHE = new Map();
const CACHE_TTL_MS = {
  M1: 15000,
  M5: 25000,
  M15: 35000,
  M30: 45000,
  H1: 50000,
  H4: 70000,
  D1: 120000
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

function cacheKey(symbol, tf) {
  return symbol + ":" + tf;
}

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
        close: b.close
      };
    } else {
      bucket.high = Math.max(bucket.high, b.high);
      bucket.low = Math.min(bucket.low, b.low);
      bucket.close = b.close;
    }
  }
  if (bucket) out.push(bucket);
  return out;
}

async function coinbaseCandles(product, granSec, limit) {
  var end = Math.floor(Date.now() / 1000);
  var start = end - granSec * Math.min(limit || 150, 300);
  var url =
    "https://api.exchange.coinbase.com/products/" +
    encodeURIComponent(product) +
    "/candles?granularity=" +
    granSec +
    "&start=" +
    new Date(start * 1000).toISOString() +
    "&end=" +
    new Date(end * 1000).toISOString();
  var r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA } });
  if (!r.ok) throw new Error("Coinbase OHLC HTTP " + r.status);
  var rows = await r.json();
  if (!Array.isArray(rows)) throw new Error("Coinbase bad payload");
  var bars = rows
    .map(function (row) {
      return {
        time: Number(row[0]),
        open: Number(row[3]),
        high: Number(row[2]),
        low: Number(row[1]),
        close: Number(row[4])
      };
    })
    .filter(function (b) {
      return b.time && isFinite(b.open) && isFinite(b.close);
    })
    .sort(function (a, b) {
      return a.time - b.time;
    });
  return bars;
}

async function twelveCandles(symbol, interval, outputsize, apiKey) {
  var url =
    "https://api.twelvedata.com/time_series?symbol=" +
    encodeURIComponent(symbol) +
    "&interval=" +
    encodeURIComponent(interval) +
    "&outputsize=" +
    encodeURIComponent(String(outputsize || 120)) +
    "&apikey=" +
    encodeURIComponent(apiKey);
  var r = await fetch(url, { headers: { Accept: "application/json" } });
  var data = await r.json();
  if (!r.ok || (data && data.status === "error")) {
    throw new Error((data && data.message) || "Twelve OHLC failed");
  }
  var values = data.values || [];
  return values
    .map(function (v) {
      return {
        time: Math.floor(new Date(v.datetime).getTime() / 1000),
        open: parseFloat(v.open),
        high: parseFloat(v.high),
        low: parseFloat(v.low),
        close: parseFloat(v.close)
      };
    })
    .filter(function (b) {
      return b.time && isFinite(b.close);
    })
    .sort(function (a, b) {
      return a.time - b.time;
    });
}

async function twelveCandlesWithKeys(symbol, interval, outputsize, keys) {
  var last = "no key";
  for (var i = 0; i < keys.length; i++) {
    try {
      return await twelveCandles(symbol, interval, outputsize, keys[i]);
    } catch (e) {
      last = e.message || String(e);
    }
  }
  throw new Error(last);
}

async function yahooCandles(ySym, tf) {
  var interval = YAHOO_INTERVAL[tf] || "15m";
  var range = YAHOO_RANGE[tf] || "5d";
  var url =
    "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(ySym) +
    "?interval=" +
    interval +
    "&range=" +
    range +
    "&includePrePost=false";
  var r = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });
  if (!r.ok) throw new Error("Yahoo OHLC HTTP " + r.status);
  var data = await r.json();
  var result = data.chart && data.chart.result && data.chart.result[0];
  if (!result) throw new Error("no yahoo chart");
  var ts = result.timestamp || [];
  var q = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
  var opens = q.open || [];
  var highs = q.high || [];
  var lows = q.low || [];
  var closes = q.close || [];
  var bars = [];
  for (var i = 0; i < ts.length; i++) {
    if (closes[i] == null || opens[i] == null) continue;
    bars.push({
      time: ts[i],
      open: opens[i],
      high: highs[i] != null ? highs[i] : Math.max(opens[i], closes[i]),
      low: lows[i] != null ? lows[i] : Math.min(opens[i], closes[i]),
      close: closes[i]
    });
  }
  if (tf === "H4" && bars.length) {
    bars = aggregateBars(bars, 14400);
  }
  if (!bars.length) throw new Error("yahoo empty bars");
  return bars;
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });

  var symbol = String((req.query && req.query.symbol) || "XAUUSD").toUpperCase();
  var tf = String((req.query && req.query.tf) || "M15").toUpperCase();
  if (!ALLOWED[symbol]) {
    return res.status(400).json({
      ok: false,
      error: "Symbol not in tradable universe",
      allowed: Object.keys(ALLOWED)
    });
  }
  if (!GRANULARITY[tf]) tf = "M15";

  var cached = getCached(symbol, tf);
  if (cached) return res.status(200).json(cached.payload);

  var keys = collectTwelveKeys();
  var bars = null;
  var source = "none";
  var errors = [];

  if (CB_PRODUCT[symbol]) {
    try {
      var product = CB_PRODUCT[symbol];
      var gran = GRANULARITY[tf];
      var useGran = gran;
      if (!CB_NATIVE[gran]) {
        if (tf === "M30") useGran = 900;
        else if (tf === "H4") useGran = 3600;
        else useGran = 3600;
      }
      bars = await coinbaseCandles(product, useGran, 200);
      if (useGran !== gran) bars = aggregateBars(bars, gran);
      source = "coinbase";
    } catch (e1) {
      errors.push(String(e1.message || e1));
    }
  }

  if (!bars || !bars.length) {
    try {
      bars = await yahooCandles(YAHOO_MAP[symbol], tf);
      source = "yahoo";
    } catch (e3) {
      errors.push(String(e3.message || e3));
    }
  }

  if ((!bars || !bars.length) && keys.length) {
    try {
      var meta = universe.get(symbol);
      var tdSym = meta && meta.twelve ? meta.twelve : symbol;
      bars = await twelveCandlesWithKeys(
        tdSym,
        TWELVE_INTERVAL[tf] || "15min",
        TWELVE_OUTPUT[tf] || 120,
        keys
      );
      source = "twelvedata";
    } catch (e2) {
      errors.push(String(e2.message || e2));
    }
  }

  if (!bars || !bars.length) {
    return res.status(502).json({
      ok: false,
      error: "No OHLC",
      detail: errors.slice(0, 3),
      symbol: symbol,
      tf: tf
    });
  }

  var payload = {
    ok: true,
    symbol: symbol,
    tf: tf,
    source: source,
    candles: bars,
    count: bars.length,
    at: new Date().toISOString()
  };
  setCached(symbol, tf, payload);
  return res.status(200).json(payload);
};
