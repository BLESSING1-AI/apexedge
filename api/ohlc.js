/**
 * Real OHLC candles — XAUUSD + BTCUSD only.
 * Spot sources only. No Yahoo. No GC=F futures.
 *
 * BTC  → Coinbase Exchange BTC-USD candles
 * XAU  → Twelve Data XAU/USD (spot), then Coinbase PAXG-USD (tokenized gold proxy)
 *
 * Server-side short cache reduces Twelve free-tier credit burn
 * (Momentum Scalper requests M1+M5+M15+H1 in parallel).
 */
const ALLOWED = { XAUUSD: true, BTCUSD: true };
const GRANULARITY = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400
};
const TWELVE_INTERVAL = {
  M1: "1min", M5: "5min", M15: "15min", M30: "30min", H1: "1h", H4: "4h", D1: "1day"
};
const TWELVE_OUTPUT = {
  M1: 120, M5: 150, M15: 150, M30: 120, H1: 150, H4: 120, D1: 150
};

// In-memory cache (per serverless instance). TTL keeps charts fresh without burning credits.
const CACHE = new Map();
const CACHE_TTL_MS = {
  M1: 25000,
  M5: 45000,
  M15: 60000,
  M30: 90000,
  H1: 90000,
  H4: 120000,
  D1: 180000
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
  var k = cacheKey(symbol, tf);
  var hit = CACHE.get(k);
  if (!hit) return null;
  var ttl = CACHE_TTL_MS[tf] || 60000;
  if (Date.now() - hit.at > ttl) {
    CACHE.delete(k);
    return null;
  }
  return hit;
}

function setCached(symbol, tf, payload) {
  CACHE.set(cacheKey(symbol, tf), {
    at: Date.now(),
    payload: payload
  });
}

/**
 * Coinbase Exchange public candles.
 * Note: product XAU-USD does NOT exist. Use PAXG-USD for gold proxy.
 * API ignores unknown query params; do not rely on limit.
 */
async function coinbaseCandles(product, gran) {
  var end = Math.floor(Date.now() / 1000);
  // ~300 bars max typically returned by Coinbase when range is large enough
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
  if (!r.ok) throw new Error("Coinbase candles HTTP " + r.status);
  var rows = await r.json();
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
    return res.status(400).json({
      ok: false,
      error: "Symbol not supported. Use XAUUSD or BTCUSD."
    });
  }
  if (!GRANULARITY[tf]) {
    return res.status(400).json({ ok: false, error: "Invalid timeframe" });
  }

  // Serve from short-lived cache first (cuts Twelve free-tier burn)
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
    var keys = collectTwelveKeys();
    var errors = [];

    if (symbol === "BTCUSD") {
      try {
        candles = await coinbaseCandles("BTC-USD", GRANULARITY[tf]);
        source = "coinbase:BTC-USD";
      } catch (eCb) {
        errors.push("coinbase: " + (eCb.message || "failed"));
        // Optional Twelve fallback for BTC if Coinbase fails
        if (keys.length) {
          try {
            candles = await twelveCandlesWithKeys(
              "BTC/USD",
              TWELVE_INTERVAL[tf] || "1h",
              TWELVE_OUTPUT[tf] || 150,
              keys
            );
            source = "twelvedata:BTC/USD";
          } catch (eTwelve) {
            errors.push("twelve: " + (eTwelve.message || "failed"));
          }
        }
      }
    } else {
      // XAUUSD spot — Twelve first, then Coinbase PAXG-USD (gold proxy).
      // Coinbase has no XAU-USD product (404).
      if (keys.length) {
        try {
          candles = await twelveCandlesWithKeys(
            "XAU/USD",
            TWELVE_INTERVAL[tf] || "1h",
            TWELVE_OUTPUT[tf] || 150,
            keys
          );
          source = "twelvedata:XAU/USD";
        } catch (eTwelve) {
          errors.push("twelve: " + (eTwelve.message || "failed"));
        }
      } else {
        errors.push("twelve: no API key configured");
      }

      if (!candles.length) {
        try {
          candles = await coinbaseCandles("PAXG-USD", GRANULARITY[tf]);
          source = "coinbase:PAXG-USD";
        } catch (eCb) {
          errors.push("coinbase:PAXG " + (eCb.message || "failed"));
        }
      }
    }

    if (!candles.length) {
      return res.status(502).json({
        ok: false,
        symbol: symbol,
        tf: tf,
        error:
          "OHLC unavailable (spot sources only). " +
          errors.join("; ") +
          (symbol === "XAUUSD"
            ? " Tip: Twelve free tier has minute/daily limits; PAXG-USD is used as gold proxy when Twelve is exhausted."
            : ""),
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
