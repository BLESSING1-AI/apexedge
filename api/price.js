/**
 * Live quotes — XAUUSD + BTCUSD + WTIUSD
 *
 * Routing:
 *   Bridge first for all (if live)
 *   XAUUSD → Coinbase PAXG-USD only (no Twelve — key reserved for oil)
 *   BTCUSD → Coinbase BTC-USD, then Twelve BTC/USD
 *   WTIUSD → Twelve Data WTI/USD (TWELVE_DATA_API_KEY)
 */
const store = require("../lib/market-store");
const SYMBOLS = ["XAUUSD", "BTCUSD", "WTIUSD"];
/** Only symbols that may hit Twelve Data */
const TWELVE_MAP = { WTIUSD: "WTI/USD", BTCUSD: "BTC/USD" };
const COINBASE_SPOT = { XAUUSD: "PAXG-USD", BTCUSD: "BTC-USD" };

function biasFromPct(pct) {
  if (pct <= -0.35) return "SELL";
  if (pct >= 0.35) return "BUY";
  if (pct < -0.1) return "SELL bias";
  if (pct > 0.1) return "BUY bias";
  return "NEUTRAL";
}
function plausible(our, price) { return store.plausible(our, price); }

function collectTwelveKeys() {
  var keys = [];
  var fixed = ["TWELVE_DATA_API_KEY","TWELVE_DATA_API_KEY_","TWELVEDATA_API_KEY","TWELVE_DATA_API_KEY_2","TWELVE_DATA_API_KEY_3"];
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

async function fetchTwelveOne(apiKey, our, tdSym) {
  const url = "https://api.twelvedata.com/quote?symbol=" + encodeURIComponent(tdSym) + "&apikey=" + encodeURIComponent(apiKey);
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  let data; try { data = await r.json(); } catch (e) { throw new Error("Twelve non-JSON HTTP " + r.status); }
  if (!r.ok || (data && data.status === "error") || (data && data.code)) {
    throw new Error(String((data && (data.message || data.status)) || "Twelve HTTP " + r.status));
  }
  const price = parseFloat(data.close != null ? data.close : data.price);
  if (!plausible(our, price)) throw new Error("price out of range for " + our);
  const prev = parseFloat(data.previous_close);
  const pct = data.percent_change != null ? parseFloat(data.percent_change) : prev ? ((price - prev) / prev) * 100 : 0;
  const change = data.change != null ? parseFloat(data.change) : price - prev;
  return { ok: true, price: price, prevClose: prev, change: change, pct: pct, bias: biasFromPct(pct), feed: tdSym, source: "twelvedata", age_ms: null, status: "LIVE" };
}
async function fetchTwelveWithKeys(keys, our, tdSym) {
  var lastErr = "no key";
  for (var i = 0; i < keys.length; i++) {
    try { return await fetchTwelveOne(keys[i], our, tdSym); } catch (e) { lastErr = e.message || String(e); }
  }
  throw new Error(lastErr);
}

async function fetchCoinbaseSpot(ourSymbol, coinbasePair) {
  const r = await fetch("https://api.coinbase.com/v2/prices/" + encodeURIComponent(coinbasePair) + "/spot", {
    headers: { Accept: "application/json" }
  });
  if (!r.ok) throw new Error("Coinbase HTTP " + r.status);
  const data = await r.json();
  const price = parseFloat(data && data.data && data.data.amount);
  if (!plausible(ourSymbol, price)) throw new Error("Coinbase price out of range for " + ourSymbol);
  return { ok: true, price: price, prevClose: null, change: null, pct: null, bias: "NEUTRAL", feed: coinbasePair, source: "coinbase", age_ms: null, status: "LIVE" };
}

async function fromBridge(sym) {
  var tick = await store.getTick(sym);
  if (!tick) return null;
  var now = Date.now();
  var age = store.ageMs(tick, now);
  if (age == null && tick.age_ms != null) age = tick.age_ms;
  var live = tick.status === "LIVE" || (age != null && age < Math.max(store.staleMs(), 5000)) || store.isLive(tick, now);
  if (!live) return { ok: false, error: "bridge stale", source: "bridge", price: tick.price, age_ms: age, status: "STALE", bridge: true };
  return { ok: true, price: tick.price, prevClose: null, change: null, pct: null, bias: "NEUTRAL", feed: "Live Bridge", source: "bridge", age_ms: age, status: "LIVE", bid: tick.bid, ask: tick.ask };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  const keys = collectTwelveKeys();
  try {
    const quotes = {};
    const sourcesUsed = [];

    /* 1) Bridge for any symbol that has a live tick */
    for (var i = 0; i < SYMBOLS.length; i++) {
      var sym = SYMBOLS[i];
      var b = await fromBridge(sym);
      if (b && b.ok) {
        quotes[sym] = b;
        if (sourcesUsed.indexOf("bridge") === -1) sourcesUsed.push("bridge");
      }
    }

    /* 2) Coinbase for gold + bitcoin (not oil) */
    for (var k = 0; k < SYMBOLS.length; k++) {
      var s3 = SYMBOLS[k];
      if (quotes[s3] && quotes[s3].ok) continue;
      var cbPair = COINBASE_SPOT[s3];
      if (!cbPair) continue;
      try {
        quotes[s3] = await fetchCoinbaseSpot(s3, cbPair);
        if (sourcesUsed.indexOf("coinbase") === -1) sourcesUsed.push("coinbase");
      } catch (e) {
        if (!quotes[s3]) quotes[s3] = { ok: false, error: e.message, source: "coinbase" };
      }
    }

    /* 3) Twelve — WTI primary; BTC only if still missing; never XAUUSD */
    if (keys.length) {
      for (var j = 0; j < SYMBOLS.length; j++) {
        var s2 = SYMBOLS[j];
        if (quotes[s2] && quotes[s2].ok) continue;
        if (!TWELVE_MAP[s2]) {
          if (s2 === "XAUUSD" && !quotes[s2]) {
            quotes[s2] = { ok: false, error: "Twelve skipped for gold (key reserved for WTI)", source: "twelvedata" };
          }
          continue;
        }
        try {
          quotes[s2] = await fetchTwelveWithKeys(keys, s2, TWELVE_MAP[s2]);
          if (sourcesUsed.indexOf("twelvedata") === -1) sourcesUsed.push("twelvedata");
        } catch (e) {
          quotes[s2] = { ok: false, error: e.message || "fetch failed", source: "twelvedata" };
        }
      }
    } else if (!quotes.WTIUSD || !quotes.WTIUSD.ok) {
      quotes.WTIUSD = { ok: false, error: "no TWELVE_DATA_API_KEY", source: "twelvedata" };
    }

    const okCount = SYMBOLS.filter(function (s) { return quotes[s] && quotes[s].ok; }).length;
    if (!okCount) {
      return res.status(502).json({ ok: false, error: "No valid quotes", provider: sourcesUsed[0] || "none", quotes: quotes });
    }
    return res.status(200).json({
      ok: true,
      at: new Date().toISOString(),
      provider: sourcesUsed[0] || "mixed",
      providers: sourcesUsed,
      quotes: quotes
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message, provider: "none" });
  }
};
