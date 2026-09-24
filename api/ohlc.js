/**
 * Real OHLC candles — XAUUSD + BTCUSD only.
 * Spot sources only. No Yahoo. No GC=F futures.
 *
 * BTC  → Coinbase Exchange candles
 * XAU  → Twelve Data XAU/USD (spot), then Coinbase if product exists
 */
const ALLOWED = { XAUUSD: true, BTCUSD: true };
const GRANULARITY = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400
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
    var errors = [];

    if (symbol === "BTCUSD") {
      candles = await coinbaseCandles("BTC-USD", GRANULARITY[tf], 300);
      source = "coinbase";
    } else {
      // XAUUSD spot only — Twelve Data first, Coinbase second. No Yahoo.
      if (keys.length) {
        try {
          candles = await twelveCandlesWithKeys(
            "XAU/USD",
            TWELVE_INTERVAL[tf] || "1h",
            TWELVE_OUTPUT[tf] || 200,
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
          candles = await coinbaseCandles("XAU-USD", GRANULARITY[tf], 300);
          source = "coinbase";
        } catch (eCb) {
          errors.push("coinbase: " + (eCb.message || "failed"));
        }
      }
    }

    if (!candles.length) {
      return res.status(502).json({
        ok: false,
        symbol: symbol,
        tf: tf,
        error: "OHLC unavailable (spot sources only). " + errors.join("; "),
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
