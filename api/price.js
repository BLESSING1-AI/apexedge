/**
 * Live quotes for all Micro Intelligence markets
 * XAUUSD · NAS100 · GER30 · BTCUSD · US30
 *
 * Cascade per symbol:
 *   Bridge (if available) → Yahoo chart (no key) → Coinbase (gold/btc) → Twelve Data
 */
const SYMBOLS = ["XAUUSD", "NAS100", "GER30", "BTCUSD", "US30"];

const YAHOO_MAP = {
  XAUUSD: "GC=F",
  NAS100: "NQ=F",
  US30: "YM=F",
  GER30: "^GDAXI",
  BTCUSD: "BTC-USD"
};

const TWELVE_MAP = {
  XAUUSD: "XAU/USD",
  BTCUSD: "BTC/USD",
  NAS100: "NDX",
  US30: "DJI",
  GER30: "GDAXI"
};

const COINBASE_SPOT = {
  XAUUSD: "PAXG-USD",
  BTCUSD: "BTC-USD"
};

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function biasFromPct(pct) {
  if (pct == null || isNaN(pct)) return "NEUTRAL";
  if (pct <= -0.35) return "SELL";
  if (pct >= 0.35) return "BUY";
  if (pct < -0.1) return "SELL bias";
  if (pct > 0.1) return "BUY bias";
  return "NEUTRAL";
}

function plausible(sym, price) {
  if (price == null || !isFinite(price)) return false;
  if (sym === "XAUUSD") return price >= 1500 && price <= 8000;
  if (sym === "BTCUSD") return price >= 10000 && price <= 500000;
  if (sym === "NAS100") return price >= 5000 && price <= 80000;
  if (sym === "US30") return price >= 10000 && price <= 80000;
  if (sym === "GER30") return price >= 5000 && price <= 40000;
  return price > 0;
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

async function fetchYahoo(our, ySym) {
  var url =
    "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(ySym) +
    "?interval=5m&range=1d&includePrePost=false";
  var r = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });
  if (!r.ok) throw new Error("Yahoo HTTP " + r.status);
  var data = await r.json();
  var result = data.chart && data.chart.result && data.chart.result[0];
  if (!result) throw new Error("no chart result");
  var meta = result.meta || {};
  var quotes = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
  var closes = (quotes.close || []).filter(function (c) {
    return c != null;
  });
  var price =
    meta.regularMarketPrice != null ? meta.regularMarketPrice : closes[closes.length - 1];
  if (!plausible(our, price)) throw new Error("Yahoo price out of range for " + our);
  var prevClose =
    meta.previousClose != null
      ? meta.previousClose
      : meta.chartPreviousClose != null
        ? meta.chartPreviousClose
        : closes.length > 1
          ? closes[0]
          : price;
  var change = price != null && prevClose != null ? price - prevClose : 0;
  var pct =
    meta.regularMarketChangePercent != null
      ? meta.regularMarketChangePercent
      : prevClose
        ? (change / prevClose) * 100
        : 0;
  var up = 0,
    down = 0;
  for (var i = Math.max(1, closes.length - 6); i < closes.length; i++) {
    if (closes[i] > closes[i - 1]) up++;
    else if (closes[i] < closes[i - 1]) down++;
  }
  var bias = "NEUTRAL";
  if (pct <= -0.35 && down >= up) bias = "SELL";
  else if (pct >= 0.35 && up >= down) bias = "BUY";
  else if (pct < -0.1) bias = "SELL bias";
  else if (pct > 0.1) bias = "BUY bias";
  return {
    ok: true,
    price: price,
    prevClose: prevClose,
    change: change,
    pct: pct,
    bias: bias,
    high: meta.regularMarketDayHigh || null,
    low: meta.regularMarketDayLow || null,
    feed: ySym,
    source: "yahoo",
    age_ms: null,
    status: "LIVE"
  };
}

async function fetchCoinbaseSpot(ourSymbol, coinbasePair) {
  var r = await fetch(
    "https://api.coinbase.com/v2/prices/" + encodeURIComponent(coinbasePair) + "/spot",
    { headers: { Accept: "application/json" } }
  );
  if (!r.ok) throw new Error("Coinbase HTTP " + r.status);
  var data = await r.json();
  var price = parseFloat(data && data.data && data.data.amount);
  if (!plausible(ourSymbol, price)) throw new Error("Coinbase price out of range for " + ourSymbol);
  return {
    ok: true,
    price: price,
    prevClose: null,
    change: null,
    pct: null,
    bias: "NEUTRAL",
    feed: coinbasePair,
    source: "coinbase",
    age_ms: null,
    status: "LIVE",
    proxy: ourSymbol === "XAUUSD"
  };
}

async function fetchTwelveOne(apiKey, our, tdSym) {
  var url =
    "https://api.twelvedata.com/quote?symbol=" +
    encodeURIComponent(tdSym) +
    "&apikey=" +
    encodeURIComponent(apiKey);
  var r = await fetch(url, { headers: { Accept: "application/json" } });
  var data;
  try {
    data = await r.json();
  } catch (e) {
    throw new Error("Twelve non-JSON HTTP " + r.status);
  }
  if (!r.ok || (data && data.status === "error") || (data && data.code)) {
    throw new Error(String((data && (data.message || data.status)) || "Twelve HTTP " + r.status));
  }
  var price = parseFloat(data.close != null ? data.close : data.price);
  if (!plausible(our, price)) throw new Error("Twelve price out of range for " + our);
  var prev = parseFloat(data.previous_close);
  var pct =
    data.percent_change != null
      ? parseFloat(data.percent_change)
      : prev
        ? ((price - prev) / prev) * 100
        : 0;
  var change = data.change != null ? parseFloat(data.change) : price - prev;
  return {
    ok: true,
    price: price,
    prevClose: prev,
    change: change,
    pct: pct,
    bias: biasFromPct(pct),
    feed: tdSym,
    source: "twelvedata",
    age_ms: null,
    status: "LIVE"
  };
}

async function fetchTwelveWithKeys(keys, our, tdSym) {
  var lastErr = "no key";
  for (var i = 0; i < keys.length; i++) {
    try {
      return await fetchTwelveOne(keys[i], our, tdSym);
    } catch (e) {
      lastErr = e.message || String(e);
    }
  }
  throw new Error(lastErr);
}

async function fromBridge(sym) {
  try {
    var store = require("../lib/market-store");
    var tick = await store.getTick(sym);
    if (!tick) return null;
    var now = Date.now();
    var age = store.ageMs ? store.ageMs(tick, now) : tick.age_ms;
    var live =
      tick.status === "LIVE" ||
      (age != null && age < 8000) ||
      (store.isLive && store.isLive(tick, now));
    if (!live) return null;
    if (!plausible(sym, tick.price)) return null;
    return {
      ok: true,
      price: tick.price,
      prevClose: null,
      change: null,
      pct: null,
      bias: "NEUTRAL",
      feed: "Live Bridge",
      source: "bridge",
      age_ms: age,
      status: "LIVE",
      bid: tick.bid != null ? tick.bid : null,
      ask: tick.ask != null ? tick.ask : null
    };
  } catch (e) {
    return null;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  try {
    var quotes = {};
    var sourcesUsed = [];
    var keys = collectTwelveKeys();

    await Promise.all(
      SYMBOLS.map(async function (sym) {
        // 1) Bridge
        var b = await fromBridge(sym);
        if (b && b.ok) {
          quotes[sym] = b;
          if (sourcesUsed.indexOf("bridge") === -1) sourcesUsed.push("bridge");
          return;
        }

        // 2) Yahoo (works for all markets, no API key)
        try {
          quotes[sym] = await fetchYahoo(sym, YAHOO_MAP[sym]);
          if (sourcesUsed.indexOf("yahoo") === -1) sourcesUsed.push("yahoo");
          return;
        } catch (eY) {
          // continue cascade
        }

        // 3) Coinbase for gold / btc
        if (COINBASE_SPOT[sym]) {
          try {
            quotes[sym] = await fetchCoinbaseSpot(sym, COINBASE_SPOT[sym]);
            if (sourcesUsed.indexOf("coinbase") === -1) sourcesUsed.push("coinbase");
            return;
          } catch (eC) {}
        }

        // 4) Twelve Data
        if (TWELVE_MAP[sym] && keys.length) {
          try {
            quotes[sym] = await fetchTwelveWithKeys(keys, sym, TWELVE_MAP[sym]);
            if (sourcesUsed.indexOf("twelvedata") === -1) sourcesUsed.push("twelvedata");
            return;
          } catch (eT) {
            quotes[sym] = { ok: false, error: eT.message || "fetch failed", source: "twelvedata" };
            return;
          }
        }

        if (!quotes[sym]) {
          quotes[sym] = { ok: false, error: "no feed", source: "none" };
        }
      })
    );

    var okCount = SYMBOLS.filter(function (s) {
      return quotes[s] && quotes[s].ok;
    }).length;

    if (!okCount) {
      return res.status(502).json({
        ok: false,
        error: "No valid quotes",
        provider: sourcesUsed[0] || "none",
        quotes: quotes
      });
    }

    return res.status(200).json({
      ok: true,
      at: new Date().toISOString(),
      provider: sourcesUsed[0] || "mixed",
      providers: sourcesUsed,
      symbols: SYMBOLS,
      quotes: quotes
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message, provider: "none" });
  }
};
