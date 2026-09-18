/**
 * Live quotes — provider cascade:
 * 1) ApexEdge Live Bridge (only while LIVE / fresh)
 * 2) MT5 gateway (optional)
 * 3) Twelve Data (all configured keys, tried in order)
 * 4) Coinbase public spot (XAUUSD + BTCUSD when Twelve fails) — no API key
 *
 * When the bridge is offline or STALE, quotes fall through to Twelve, then Coinbase.
 */
const store = require("../lib/market-store");
const SYMBOLS = ["XAUUSD", "BTCUSD", "NAS100", "US30", "GER30"];
const TWELVE_MAP = { XAUUSD: "XAU/USD", BTCUSD: "BTC/USD" };

function biasFromPct(pct) {
  if (pct <= -0.35) return "SELL";
  if (pct >= 0.35) return "BUY";
  if (pct < -0.1) return "SELL bias";
  if (pct > 0.1) return "BUY bias";
  return "NEUTRAL";
}
function plausible(our, price) { return store.plausible(our, price); }

/** Collect every Twelve Data key from env, including TWELVE_DATA_API_KEY_ and numbered variants. */
function collectTwelveKeys() {
  var keys = [];
  var fixed = [
    "TWELVE_DATA_API_KEY",
    "TWELVE_DATA_API_KEY_",
    "TWELVEDATA_API_KEY",
    "TWELVE_DATA_API_KEY_2",
    "TWELVE_DATA_API_KEY_3",
    "TWELVE_DATA_API_KEY_4",
    "TWELVE_DATA_API_KEY_5",
    "TWELVE_DATA_API_KEY_6"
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

/**
 * Public Coinbase spot — no API key.
 * XAU-USD and BTC-USD both work on Coinbase public API.
 */
async function fetchCoinbaseSpot(ourSymbol, coinbasePair) {
  const r = await fetch("https://api.coinbase.com/v2/prices/" + encodeURIComponent(coinbasePair) + "/spot", {
    headers: { Accept: "application/json" }
  });
  if (!r.ok) throw new Error("Coinbase HTTP " + r.status);
  const data = await r.json();
  const price = parseFloat(data && data.data && data.data.amount);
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
    status: "LIVE"
  };
}
async function fetchCoinbaseBtc() {
  return fetchCoinbaseSpot("BTCUSD", "BTC-USD");
}
async function fetchCoinbaseXau() {
  return fetchCoinbaseSpot("XAUUSD", "XAU-USD");
}

async function fetchMt5Gateway(baseUrl, key) {
  const url = baseUrl.replace(/\/+$/, "") + "/quotes";
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 5000);
  try {
    const r = await fetch(url, { headers: { Accept: "application/json", "X-API-Key": key, Authorization: "Bearer " + key }, signal: controller.signal });
    if (!r.ok) throw new Error("MT5 gateway HTTP " + r.status);
    const data = await r.json();
    const raw = data.quotes || data;
    const out = {};
    SYMBOLS.forEach(function (sym) {
      const q = raw[sym] || null;
      if (!q) { out[sym] = { ok: false, error: "missing", source: "mt5" }; return; }
      const price = parseFloat(q.price != null ? q.price : q.bid != null ? q.bid : q.last);
      if (!plausible(sym, price)) { out[sym] = { ok: false, error: "rejected level", source: "mt5" }; return; }
      const pct = q.pct != null ? parseFloat(q.pct) : q.percent_change != null ? parseFloat(q.percent_change) : 0;
      const change = q.change != null ? parseFloat(q.change) : 0;
      out[sym] = { ok: true, price: price, prevClose: q.prevClose != null ? parseFloat(q.prevClose) : null, change: change, pct: pct, bias: biasFromPct(pct), feed: q.feed || "MT5", source: "mt5", age_ms: null, status: "LIVE" };
    });
    return out;
  } finally { clearTimeout(timer); }
}

async function fetchBridgeHttp() {
  var bases = [];
  if (process.env.VERCEL_URL) bases.push("https://" + process.env.VERCEL_URL);
  bases.push("https://apexedge-live.vercel.app");
  for (var i = 0; i < bases.length; i++) {
    try {
      var r = await fetch(bases[i] + "/api/market/bridge?_=" + Date.now(), {
        headers: { Accept: "application/json" },
        cache: "no-store"
      });
      if (!r.ok) continue;
      var data = await r.json();
      if (data && data.ok && data.ticks) return data.ticks;
    } catch (e) {}
  }
  return null;
}

async function fromBridge(sym) {
  var tick = await store.getTick(sym);
  if (!tick) {
    var remote = await fetchBridgeHttp();
    if (remote && remote[sym]) tick = remote[sym];
  }
  if (!tick) return null;
  var now = Date.now();
  var age = store.ageMs(tick, now);
  if (age == null && tick.age_ms != null) age = tick.age_ms;
  var live =
    tick.status === "LIVE" ||
    (age != null && age < Math.max(store.staleMs(), 5000)) ||
    store.isLive(tick, now);
  if (!live) {
    return { ok: false, error: "bridge stale", source: "bridge", price: tick.price, age_ms: age, status: tick.mode === "SYNTHETIC" || tick.status === "SYNTHETIC" ? "SYNTHETIC" : "STALE", bridge: true };
  }
  return { ok: true, price: tick.price, prevClose: null, change: null, pct: null, bias: "NEUTRAL", feed: "Live Bridge", source: "bridge", age_ms: age, status: tick.mode === "SYNTHETIC" || tick.status === "SYNTHETIC" ? "SYNTHETIC" : "LIVE", bid: tick.bid, ask: tick.ask, bridge_ts: tick.timestamp, received_at: tick.received_at };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  const keys = collectTwelveKeys();
  const mt5Url = (process.env.MT5_GATEWAY_URL || "").trim();
  const mt5Key = (process.env.MT5_GATEWAY_KEY || "").trim();
  try {
    const quotes = {};
    const sourcesUsed = [];

    // 1) Bridge — only if LIVE
    for (var i = 0; i < SYMBOLS.length; i++) {
      var sym = SYMBOLS[i];
      var b = await fromBridge(sym);
      if (b && b.ok) {
        quotes[sym] = b;
        if (sourcesUsed.indexOf("bridge") === -1) sourcesUsed.push("bridge");
      }
    }

    // 2) MT5 for any symbol still missing
    var needMt5 = SYMBOLS.some(function (s) { return !quotes[s] || !quotes[s].ok; });
    if (needMt5 && mt5Url && mt5Key) {
      try {
        const mq = await fetchMt5Gateway(mt5Url, mt5Key);
        SYMBOLS.forEach(function (s) {
          if ((!quotes[s] || !quotes[s].ok) && mq[s] && mq[s].ok) {
            quotes[s] = mq[s];
            if (sourcesUsed.indexOf("mt5") === -1) sourcesUsed.push("mt5");
          }
        });
      } catch (e) { console.warn("MT5 offline:", e.message); }
    }

    // 3) Twelve Data for any symbol still missing
    if (keys.length) {
      for (var j = 0; j < SYMBOLS.length; j++) {
        var s2 = SYMBOLS[j];
        if (quotes[s2] && quotes[s2].ok) continue;
        if (!TWELVE_MAP[s2]) {
          if (!quotes[s2]) quotes[s2] = { ok: false, error: "no provider for " + s2, source: "none" };
          continue;
        }
        try {
          quotes[s2] = await fetchTwelveWithKeys(keys, s2, TWELVE_MAP[s2]);
          if (sourcesUsed.indexOf("twelvedata") === -1) sourcesUsed.push("twelvedata");
        } catch (e) {
          quotes[s2] = { ok: false, error: e.message || "fetch failed", source: "twelvedata" };
        }
      }
    } else {
      SYMBOLS.forEach(function (s) {
        if (!quotes[s]) quotes[s] = { ok: false, error: "Set TWELVE_DATA_API_KEY or connect Live Bridge", source: "none" };
      });
    }

    // 4) Coinbase public fallback — XAUUSD and BTCUSD (no API key)
    if ((!quotes.XAUUSD || !quotes.XAUUSD.ok)) {
      try {
        quotes.XAUUSD = await fetchCoinbaseXau();
        if (sourcesUsed.indexOf("coinbase") === -1) sourcesUsed.push("coinbase");
      } catch (e) {
        if (!quotes.XAUUSD) quotes.XAUUSD = { ok: false, error: e.message || "XAU fallback failed", source: "coinbase" };
        else if (!quotes.XAUUSD.ok) quotes.XAUUSD.error = (quotes.XAUUSD.error || "") + " | coinbase: " + (e.message || "failed");
      }
    }
    if ((!quotes.BTCUSD || !quotes.BTCUSD.ok)) {
      try {
        quotes.BTCUSD = await fetchCoinbaseBtc();
        if (sourcesUsed.indexOf("coinbase") === -1) sourcesUsed.push("coinbase");
      } catch (e) {
        if (!quotes.BTCUSD) quotes.BTCUSD = { ok: false, error: e.message || "BTC fallback failed", source: "coinbase" };
        else if (!quotes.BTCUSD.ok) quotes.BTCUSD.error = (quotes.BTCUSD.error || "") + " | coinbase: " + (e.message || "failed");
      }
    }

    const okCount = SYMBOLS.filter(function (s) { return quotes[s] && quotes[s].ok; }).length;
    if (!okCount) {
      return res.status(502).json({
        ok: false,
        error: "No valid quotes from bridge/MT5/Twelve/Coinbase.",
        provider: sourcesUsed[0] || "none",
        twelve_keys_configured: keys.length,
        quotes: quotes
      });
    }
    return res.status(200).json({
      ok: true,
      at: new Date().toISOString(),
      provider: sourcesUsed[0] || "mixed",
      providers: sourcesUsed,
      twelve_keys_configured: keys.length,
      quotes: quotes
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message, provider: "none" });
  }
};
