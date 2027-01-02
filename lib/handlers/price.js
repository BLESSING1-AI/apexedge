/**
 * Live quotes for expanded tradable universe
 * Gold: spot preferred (gold-api / Coinbase) — futures fallback
 * Others: Yahoo first, Coinbase for crypto, Twelve if keyed
 * Keep existing env API keys (TWELVE_DATA_API_KEY*).
 */
var universe = require("../universe");
var clock = require("../timeout");
var QUOTE_TIMEOUT_MS = 4000;

var SYMBOLS = universe.listSymbols();
var YAHOO_MAP = universe.yahooMap();
var UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function biasFromPct(pct) {
  if (pct == null || isNaN(pct)) return "NEUTRAL";
  if (pct <= -0.08) return "SELL";
  if (pct >= 0.08) return "BUY";
  if (pct < -0.03) return "SELL";
  if (pct > 0.03) return "BUY";
  return "NEUTRAL";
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
    "?interval=1m&range=1d&includePrePost=true";
  var r = await clock.fetchWithTimeout(url, {
    headers: { "User-Agent": UA, Accept: "application/json", "Accept-Language": "en-US,en;q=0.9" }
  }, QUOTE_TIMEOUT_MS);
  if (!r.ok) throw new Error("Yahoo HTTP " + r.status);
  var j = await r.json();
  var result = j && j.chart && j.chart.result && j.chart.result[0];
  if (!result) throw new Error("Yahoo empty");
  var meta = result.meta || {};
  var price = meta.regularMarketPrice != null ? meta.regularMarketPrice : meta.postMarketPrice;
  if (price == null && result.indicators && result.indicators.quote && result.indicators.quote[0]) {
    var closes = result.indicators.quote[0].close || [];
    for (var i = closes.length - 1; i >= 0; i--) {
      if (closes[i] != null) {
        price = closes[i];
        break;
      }
    }
  }
  if (!universe.plausible(our, price)) throw new Error("implausible price");
  var prev = meta.chartPreviousClose != null ? meta.chartPreviousClose : meta.previousClose;
  var change = prev != null ? price - prev : null;
  var pct = prev && prev !== 0 ? (change / prev) * 100 : null;
  return {
    ok: true,
    price: price,
    prevClose: prev,
    change: change,
    pct: pct,
    bias: biasFromPct(pct),
    high: meta.regularMarketDayHigh,
    low: meta.regularMarketDayLow,
    feed: ySym,
    source: "yahoo",
    status: "LIVE",
    ts: Date.now()
  };
}

async function fetchCoinbaseLive(our, product) {
  var r = await clock.fetchWithTimeout("https://api.exchange.coinbase.com/products/" + product + "/ticker", {
    headers: { "User-Agent": UA, Accept: "application/json" }
  }, QUOTE_TIMEOUT_MS);
  if (!r.ok) throw new Error("Coinbase HTTP " + r.status);
  var j = await r.json();
  var price = parseFloat(j.price);
  if (!universe.plausible(our, price)) throw new Error("implausible coinbase");
  return {
    ok: true,
    price: price,
    prevClose: null,
    change: null,
    pct: null,
    bias: "NEUTRAL",
    high: j.ask ? parseFloat(j.ask) : null,
    low: j.bid ? parseFloat(j.bid) : null,
    feed: product,
    source: "coinbase",
    status: "LIVE",
    ts: Date.now()
  };
}

async function fetchTwelveWithKeys(keys, our, twSym) {
  var lastErr = null;
  for (var i = 0; i < keys.length; i++) {
    try {
      var url =
        "https://api.twelvedata.com/quote?symbol=" +
        encodeURIComponent(twSym) +
        "&apikey=" +
        encodeURIComponent(keys[i]);
      var r = await clock.fetchWithTimeout(url, { headers: { Accept: "application/json" } }, QUOTE_TIMEOUT_MS);
      if (!r.ok) throw new Error("Twelve HTTP " + r.status);
      var j = await r.json();
      if (j.status === "error") throw new Error(j.message || "twelve error");
      var price = parseFloat(j.close != null ? j.close : j.price);
      if (!universe.plausible(our, price)) throw new Error("implausible twelve");
      var prev = j.previous_close != null ? parseFloat(j.previous_close) : null;
      var change = prev != null ? price - prev : j.change != null ? parseFloat(j.change) : null;
      var pct = j.percent_change != null ? parseFloat(j.percent_change) : prev ? (change / prev) * 100 : null;
      return {
        ok: true,
        price: price,
        prevClose: prev,
        change: change,
        pct: pct,
        bias: biasFromPct(pct),
        high: j.high != null ? parseFloat(j.high) : null,
        low: j.low != null ? parseFloat(j.low) : null,
        feed: twSym,
        source: "twelvedata",
        status: "LIVE",
        ts: Date.now()
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("twelve failed");
}

async function fetchGoldSpot(keys) {
  try {
    var r = await clock.fetchWithTimeout("https://api.gold-api.com/price/XAU", {
      headers: { Accept: "application/json", "User-Agent": UA }
    }, QUOTE_TIMEOUT_MS);
    if (r.ok) {
      var j = await r.json();
      var price = parseFloat(j.price != null ? j.price : j.price_gram_24k);
      if (universe.plausible("XAUUSD", price)) {
        return {
          ok: true,
          price: price,
          prevClose: null,
          change: null,
          pct: null,
          bias: "NEUTRAL",
          high: null,
          low: null,
          feed: "XAU",
          source: "gold-api",
          status: "LIVE",
          ts: Date.now()
        };
      }
    }
  } catch (e) {}
  try {
    return await fetchCoinbaseLive("XAUUSD", "XAU-USD");
  } catch (e2) {}
  if (keys.length) {
    try {
      return await fetchTwelveWithKeys(keys, "XAUUSD", "XAU/USD");
    } catch (e3) {}
  }
  return await fetchYahoo("XAUUSD", "GC=F");
}

async function loadQuotes(list) {
  var quotes = {};
  var sourcesUsed = [];
  var keys = collectTwelveKeys();
  list = (list || []).filter(function (s) {
    return universe.isSupported(s);
  });
  await Promise.all(
    list.map(async function (sym) {
      var meta = universe.get(sym);
      if (sym === "XAUUSD") {
        try {
          quotes[sym] = await fetchGoldSpot(keys);
          if (quotes[sym] && quotes[sym].ok && quotes[sym].pct == null) {
            try {
              var yGold = await fetchYahoo("XAUUSD", "GC=F");
              if (yGold && yGold.pct != null) {
                quotes[sym].prevClose = yGold.prevClose;
                quotes[sym].change = yGold.change;
                quotes[sym].pct = yGold.pct;
                quotes[sym].bias = yGold.bias;
              }
            } catch (ePct) {}
          }
          if (quotes[sym] && quotes[sym].source && sourcesUsed.indexOf(quotes[sym].source) === -1) {
            sourcesUsed.push(quotes[sym].source);
          }
          return;
        } catch (eG) {
          quotes[sym] = { ok: false, error: eG.message || "gold failed", source: "none" };
          return;
        }
      }
      try {
        quotes[sym] = await fetchYahoo(sym, YAHOO_MAP[sym]);
        if (sourcesUsed.indexOf("yahoo") === -1) sourcesUsed.push("yahoo");
        return;
      } catch (eY) {}
      if (meta && meta.coinbase) {
        try {
          quotes[sym] = await fetchCoinbaseLive(sym, meta.coinbase);
          if (sourcesUsed.indexOf("coinbase") === -1) sourcesUsed.push("coinbase");
          return;
        } catch (eC) {}
      }
      if (meta && meta.twelve && keys.length) {
        try {
          quotes[sym] = await fetchTwelveWithKeys(keys, sym, meta.twelve);
          if (sourcesUsed.indexOf("twelvedata") === -1) sourcesUsed.push("twelvedata");
          return;
        } catch (eT) {
          quotes[sym] = { ok: false, error: eT.message || "fetch failed", source: "twelvedata" };
          return;
        }
      }
      if (!quotes[sym]) quotes[sym] = { ok: false, error: "no feed", source: "none" };
    })
  );
  return { quotes: quotes, sourcesUsed: sourcesUsed, twelveConfigured: keys.length > 0 };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  try {
    var q = req.query || {};
    var only = q.symbol ? String(q.symbol).toUpperCase().split(",") : null;
    var list = only
      ? only.filter(function (s) {
          return universe.isSupported(s);
        })
      : SYMBOLS.slice();
    if (!list.length) list = SYMBOLS.slice();

    var loaded = await loadQuotes(list);
    var quotes = loaded.quotes;
    var sourcesUsed = loaded.sourcesUsed;
    var keys = loaded.twelveConfigured ? ["configured"] : [];

    var okCount = list.filter(function (s) {
      return quotes[s] && quotes[s].ok;
    }).length;

    var fx = {};
    try {
      var zr = await clock.fetchWithTimeout(
        "https://query1.finance.yahoo.com/v8/finance/chart/USDZAR=X?interval=1m&range=1d",
        { headers: { "User-Agent": UA, Accept: "application/json" } },
        QUOTE_TIMEOUT_MS
      );
      if (zr.ok) {
        var zj = await zr.json();
        var zmeta = zj && zj.chart && zj.chart.result && zj.chart.result[0] && zj.chart.result[0].meta;
        var zp = zmeta && (zmeta.regularMarketPrice != null ? zmeta.regularMarketPrice : zmeta.previousClose);
        if (zp > 5 && zp < 40) fx.USDZAR = zp;
      }
    } catch (eFx) {}
    ["USDJPY", "USDCAD", "USDCHF", "EURUSD", "GBPUSD"].forEach(function (pair) {
      if (quotes[pair] && quotes[pair].ok) fx[pair] = quotes[pair].price;
    });
    if (!fx.USDJPY || !fx.USDCAD || !fx.USDCHF || !fx.EURUSD || !fx.GBPUSD) {
      await Promise.all(
        ["USDJPY", "USDCAD", "USDCHF", "EURUSD", "GBPUSD"].map(async function (pair) {
          if (fx[pair]) return;
          try {
            var q = await fetchYahoo(pair, pair + "=X");
            if (q && q.ok) fx[pair] = q.price;
          } catch (eP) {}
        })
      );
    }

    if (!okCount) {
      return res.status(502).json({
        ok: false,
        error: "No valid quotes",
        provider: sourcesUsed[0] || "none",
        quotes: quotes,
        fx: fx,
        hint: "Public quote feeds failed. Optional TWELVE_DATA_API_KEY can be set in Vercel."
      });
    }
    return res.status(200).json({
      ok: true,
      at: new Date().toISOString(),
      provider: sourcesUsed[0] || "mixed",
      providers: sourcesUsed,
      symbols: list,
      universeSize: SYMBOLS.length,
      note: "Reference prices — confirm on your broker",
      quotes: quotes,
      fx: fx,
      twelveConfigured: keys.length > 0
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message, provider: "none" });
  }
};

module.exports.loadQuotes = loadQuotes;
