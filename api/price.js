/**
 * Live quotes
 * Gold: SPOT first (gold-api / Coinbase XAU) — NOT GC=F futures (was ~20–30 pts off MT5)
 * Others: Yahoo first
 */
const SYMBOLS = ["XAUUSD", "NAS100", "GER30", "BTCUSD", "US30"];

const YAHOO_MAP = {
  XAUUSD: "GC=F",
n  NAS100: "NQ=F",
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
  XAUUSD: "XAU-USD",
  BTCUSD: "BTC-USD"
};

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function biasFromPct(pct) {
  if (pct == null || isNaN(pct)) return "NEUTRAL";
  if (pct <= -0.08) return "SELL";
  if (pct >= 0.08) return "BUY";
  if (pct < -0.03) return "SELL";
  if (pct > 0.03) return "BUY";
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
    "?interval=1m&range=1d&includePrePost=true";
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
  return {
    ok: true,
    price: Number(price),
    prevClose: prevClose != null ? Number(prevClose) : null,
    change: change,
    pct: Number(pct),
    bias: biasFromPct(pct),
    high: meta.regularMarketDayHigh || null,
    low: meta.regularMarketDayLow || null,
    feed: ySym,
    source: "yahoo",
    age_ms: 0,
    status: "LIVE",
    ts: Date.now()
  };
}

async function fetchGoldApiSpot() {
  var r = await fetch("https://api.gold-api.com/price/XAU", {
    headers: { Accept: "application/json", "User-Agent": UA }
  });
  if (!r.ok) throw new Error("gold-api HTTP " + r.status);
  var data = await r.json();
  var price = parseFloat(data.price);
  if (!plausible("XAUUSD", price)) throw new Error("gold-api price out of range");
  return {
    ok: true,
    price: Number(price),
    prevClose: null,
    change: null,
    pct: null,
    bias: "NEUTRAL",
    high: null,
    low: null,
    feed: "XAU",
    source: "gold-api",
    age_ms: 0,
    status: "LIVE",
    ts: Date.now()
  };
}

async function fetchCoinbaseLive(ourSymbol, coinbasePair) {
  var spotUrl =
    "https://api.coinbase.com/v2/prices/" + encodeURIComponent(coinbasePair) + "/spot";
  var statsUrl =
    "https://api.exchange.coinbase.com/products/" + encodeURIComponent(coinbasePair) + "/stats";

  var spotRes = await fetch(spotUrl, {
    headers: { Accept: "application/json", "User-Agent": UA }
  });
  if (!spotRes.ok) throw new Error("Coinbase spot HTTP " + spotRes.status);
  var spotData = await spotRes.json();
  var price = parseFloat(spotData && spotData.data && spotData.data.amount);
  if (!plausible(ourSymbol, price)) throw new Error("Coinbase price out of range for " + ourSymbol);

  var open = null,
    high = null,
    low = null,
    last = price;
  try {
    var stRes = await fetch(statsUrl, {
      headers: { Accept: "application/json", "User-Agent": UA }
    });
    if (stRes.ok) {
      var st = await stRes.json();
      open = parseFloat(st.open);
      high = parseFloat(st.high);
      low = parseFloat(st.low);
      if (st.last != null) last = parseFloat(st.last) || price;
      if (plausible(ourSymbol, last)) price = last;
    }
  } catch (e) {}

  var prevClose = open != null && isFinite(open) ? open : null;
  var change = prevClose != null ? price - prevClose : null;
  var pct = prevClose ? ((price - prevClose) / prevClose) * 100 : null;

  return {
    ok: true,
    price: Number(price),
    prevClose: prevClose,
    change: change,
    pct: pct != null ? Number(pct) : null,
    bias: biasFromPct(pct),
    high: high,
    low: low,
    feed: coinbasePair,
    source: "coinbase",
    age_ms: 0,
    status: "LIVE",
    ts: Date.now()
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
    age_ms: 0,
    status: "LIVE",
    ts: Date.now()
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

async function fetchGoldSpot(keys) {
  try {
    var g = await fetchGoldApiSpot();
    try {
      var y = await fetchYahoo("XAUUSD", "GC=F");
      if (y.pct != null) {
        g.pct = y.pct;
        g.change = y.change;
        g.prevClose = y.prevClose != null ? y.prevClose - (y.price - g.price) : null;
        g.bias = biasFromPct(y.pct);
        g.high = y.high;
        g.low = y.low;
      }
    } catch (e) {}
    return g;
  } catch (e1) {}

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

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  try {
    var quotes = {};
    var sourcesUsed = [];
    var keys = collectTwelveKeys();

    await Promise.all(
      SYMBOLS.map(async function (sym) {
        if (sym === "XAUUSD") {
          try {
            quotes[sym] = await fetchGoldSpot(keys);
            if (sourcesUsed.indexOf(quotes[sym].source) === -1) sourcesUsed.push(quotes[sym].source);
            return;
          } catch (eG) {
            quotes[sym] = { ok: false, error: eG.message || "gold fetch failed", source: "none" };
            return;
          }
        }

        try {
          quotes[sym] = await fetchYahoo(sym, YAHOO_MAP[sym]);
          if (sourcesUsed.indexOf("yahoo") === -1) sourcesUsed.push("yahoo");
          return;
        } catch (eY) {}

        if (COINBASE_SPOT[sym]) {
          try {
            quotes[sym] = await fetchCoinbaseLive(sym, COINBASE_SPOT[sym]);
            if (sourcesUsed.indexOf("coinbase") === -1) sourcesUsed.push("coinbase");
            return;
          } catch (eC) {}
        }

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
