/**
 * Shared public market-data fetchers.
 * Yahoo + Coinbase + gold-api, optional Twelve Data keys.
 */
var universe = require("./universe");

var UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

var YAHOO_INTERVAL = {
  M1: "1m",
  M5: "5m",
  M15: "15m",
  M30: "30m",
  H1: "60m",
  H4: "60m",
  D1: "1d"
};

var YAHOO_RANGE = {
  M1: "1d",
  M5: "10d",
  M15: "10d",
  M30: "1mo",
  H1: "1mo",
  H4: "3mo",
  D1: "1y"
};

var GRANULARITY = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D1: 86400
};

var CB_NATIVE = { 60: true, 300: true, 900: true, 3600: true, 21600: true, 86400: true };
var CB_PRODUCT = {
  BTCUSD: "BTC-USD",
  ETHUSD: "ETH-USD",
  SOLUSD: "SOL-USD",
  XAUUSD: "PAXG-USD"
};

var TWELVE_INTERVAL = {
  M1: "1min",
  M5: "5min",
  M15: "15min",
  M30: "30min",
  H1: "1h",
  H4: "4h",
  D1: "1day"
};

function collectTwelveKeys() {
  var keys = [];
  try {
    Object.keys(process.env || {}).forEach(function (name) {
      if (!/^TWELVE_?DATA_API_KEY/i.test(name)) return;
      var val = (process.env[name] || "").trim();
      if (val && keys.indexOf(val) === -1) keys.push(val);
    });
  } catch (e) {}
  return keys;
}

function withTimeout(promise, ms, label) {
  return new Promise(function (resolve, reject) {
    var t = setTimeout(function () {
      reject(new Error((label || "request") + " timeout"));
    }, ms || 9000);
    promise.then(
      function (v) {
        clearTimeout(t);
        resolve(v);
      },
      function (e) {
        clearTimeout(t);
        reject(e);
      }
    );
  });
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
      bucket = { time: start, open: b.open, high: b.high, low: b.low, close: b.close };
    } else {
      bucket.high = Math.max(bucket.high, b.high);
      bucket.low = Math.min(bucket.low, b.low);
      bucket.close = b.close;
    }
  }
  if (bucket) out.push(bucket);
  return out;
}

async function yahooChart(ySym, interval, range) {
  var hosts = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];
  var lastErr = null;
  for (var h = 0; h < hosts.length; h++) {
    try {
      var url =
        "https://" +
        hosts[h] +
        "/v8/finance/chart/" +
        encodeURIComponent(ySym) +
        "?interval=" +
        encodeURIComponent(interval) +
        "&range=" +
        encodeURIComponent(range) +
        "&includePrePost=false";
      var r = await withTimeout(
        fetch(url, {
          headers: { "User-Agent": UA, Accept: "application/json", "Accept-Language": "en-US,en;q=0.9" }
        }),
        9000,
        "yahoo"
      );
      if (!r.ok) throw new Error("Yahoo HTTP " + r.status);
      var data = await r.json();
      var result = data.chart && data.chart.result && data.chart.result[0];
      if (!result) throw new Error("Yahoo empty");
      return result;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Yahoo failed");
}

function barsFromYahoo(result) {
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
  return bars;
}

async function yahooCandles(symbol, tf) {
  var meta = universe.get(symbol);
  if (!meta || !meta.yahoo) throw new Error("NO_MAP");
  var interval = YAHOO_INTERVAL[tf] || "15m";
  var ranges = [YAHOO_RANGE[tf] || "10d"];
  if (tf === "M15" || tf === "M5" || tf === "M1") {
    ranges = ranges.concat(["10d", "1mo", "5d"]);
  }
  var seen = {};
  var lastErr = null;
  for (var i = 0; i < ranges.length; i++) {
    var range = ranges[i];
    if (seen[range]) continue;
    seen[range] = true;
    try {
      var result = await yahooChart(meta.yahoo, interval, range);
      var bars = barsFromYahoo(result);
      if (tf === "H4" && bars.length) bars = aggregateBars(bars, 14400);
      if (bars.length) return { ok: true, candles: bars, source: "yahoo", feed: meta.yahoo };
      lastErr = new Error("yahoo empty bars");
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("yahoo empty");
}

async function coinbaseCandles(product, granSec, limit) {
  var end = Math.floor(Date.now() / 1000);
  var start = end - granSec * Math.min(limit || 200, 300);
  var url =
    "https://api.exchange.coinbase.com/products/" +
    encodeURIComponent(product) +
    "/candles?granularity=" +
    granSec +
    "&start=" +
    new Date(start * 1000).toISOString() +
    "&end=" +
    new Date(end * 1000).toISOString();
  var r = await withTimeout(
    fetch(url, { headers: { Accept: "application/json", "User-Agent": UA } }),
    9000,
    "coinbase"
  );
  if (!r.ok) throw new Error("Coinbase OHLC HTTP " + r.status);
  var rows = await r.json();
  if (!Array.isArray(rows)) throw new Error("Coinbase bad payload");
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
    .filter(function (b) {
      return b.time && isFinite(b.open) && isFinite(b.close);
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
    encodeURIComponent(String(outputsize || 120)) +
    "&apikey=" +
    encodeURIComponent(apiKey);
  var r = await withTimeout(fetch(url, { headers: { Accept: "application/json" } }), 9000, "twelve");
  var data = await r.json();
  if (!r.ok || (data && data.status === "error")) {
    throw new Error((data && data.message) || "Twelve OHLC failed");
  }
  return (data.values || [])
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

async function getCandles(symbol, tf) {
  symbol = String(symbol || "").toUpperCase();
  tf = String(tf || "H1").toUpperCase();
  if (!universe.isSupported(symbol)) {
    return { ok: false, error: "UNSUPPORTED_SYMBOL", candles: [] };
  }
  if (!GRANULARITY[tf]) tf = "H1";
  var errors = [];
  var keys = collectTwelveKeys();

  if (CB_PRODUCT[symbol]) {
    try {
      var gran = GRANULARITY[tf];
      var useGran = gran;
      if (!CB_NATIVE[gran]) {
        if (tf === "M30") useGran = 900;
        else useGran = 3600;
      }
      var cb = await coinbaseCandles(CB_PRODUCT[symbol], useGran, 300);
      if (useGran !== gran) cb = aggregateBars(cb, gran);
      if (cb.length) {
        return { ok: true, candles: cb, source: "coinbase", feed: CB_PRODUCT[symbol], tf: tf, symbol: symbol };
      }
    } catch (e1) {
      errors.push(String(e1.message || e1));
    }
  }

  try {
    var y = await yahooCandles(symbol, tf);
    if (y.candles && y.candles.length) {
      return { ok: true, candles: y.candles, source: y.source, feed: y.feed, tf: tf, symbol: symbol };
    }
  } catch (e2) {
    errors.push(String(e2.message || e2));
  }

  if (keys.length) {
    try {
      var meta = universe.get(symbol);
      var tdSym = meta && meta.twelve ? meta.twelve : symbol;
      var last = "twelve failed";
      for (var i = 0; i < keys.length; i++) {
        try {
          var tb = await twelveCandles(tdSym, TWELVE_INTERVAL[tf] || "15min", 150, keys[i]);
          if (tb.length) {
            return { ok: true, candles: tb, source: "twelvedata", feed: tdSym, tf: tf, symbol: symbol };
          }
        } catch (eT) {
          last = eT.message || String(eT);
        }
      }
      errors.push(last);
    } catch (e3) {
      errors.push(String(e3.message || e3));
    }
  } else {
    errors.push("Twelve Data key not set — using keyless feeds only");
  }

  return {
    ok: false,
    error: "FEED_UNAVAILABLE",
    detail: errors.slice(0, 4),
    candles: [],
    symbol: symbol,
    tf: tf
  };
}

function toFvgBars(candles) {
  return (candles || []).map(function (b) {
    return {
      time: b.time,
      t: new Date(b.time * 1000).toISOString(),
      o: b.open,
      h: b.high,
      l: b.low,
      c: b.close,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close
    };
  });
}

module.exports = {
  UA: UA,
  GRANULARITY: GRANULARITY,
  collectTwelveKeys: collectTwelveKeys,
  aggregateBars: aggregateBars,
  yahooChart: yahooChart,
  yahooCandles: yahooCandles,
  getCandles: getCandles,
  toFvgBars: toFvgBars
};
