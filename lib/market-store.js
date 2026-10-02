/**
 * Shared market tick store for ApexEdge.
 * Optional Upstash Redis when UPSTASH_REDIS_REST_URL + TOKEN are set.
 */
const CANONICAL = ["XAUUSD", "BTCUSD", "WTIUSD", "NAS100", "US30", "GER30"];
// Was 2000ms — too aggressive: when price is flat the extension stops POSTing
// and the site flips to slow Twelve Data. 15s keeps bridge preferred.
const DEFAULT_STALE_MS = 15000;
const PLAUSIBLE = {
  XAUUSD: [1500, 8000],
  BTCUSD: [10000, 500000],
  WTIUSD: [20, 200],
  NAS100: [8000, 60000],
  US30: [15000, 80000],
  GER30: [8000, 50000]
};

function globalStore() {
  if (!globalThis.__APEXEDGE_MARKET_STORE__) {
    globalThis.__APEXEDGE_MARKET_STORE__ = {
      ticks: Object.create(null),
      stats: { accepted: 0, rejected: 0, lastError: null, lastRejectReason: null }
    };
  }
  return globalThis.__APEXEDGE_MARKET_STORE__;
}

function staleMs() {
  var n = parseInt(process.env.BRIDGE_STALE_MS || "", 10);
  return !isNaN(n) && n > 200 ? n : DEFAULT_STALE_MS;
}

function normalizeSymbol(sym) {
  if (!sym) return null;
  var s = String(sym).trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  var map = {
    GOLD: "XAUUSD", XAU: "XAUUSD", XAUUSD: "XAUUSD",
    BTC: "BTCUSD", BTCUSD: "BTCUSD", BITCOIN: "BTCUSD",
    WTI: "WTIUSD", WTIUSD: "WTIUSD", OIL: "WTIUSD", OILUSD: "WTIUSD",
    USOIL: "WTIUSD", CRUDE: "WTIUSD", CL: "WTIUSD", OILCASH: "WTIUSD",
    NAS100: "NAS100", US100: "NAS100", US100CASH: "NAS100", NDX: "NAS100",
    US30: "US30", US30CASH: "US30", DJI: "US30", DOW: "US30",
    GER30: "GER30", GER40: "GER30", GER40CASH: "GER30", DAX: "GER30", DE40: "GER30"
  };
  return map[s] || (CANONICAL.indexOf(s) !== -1 ? s : null);
}

function plausible(symbol, price) {
  if (price == null || typeof price !== "number" || isNaN(price) || !isFinite(price)) return false;
  var r = PLAUSIBLE[symbol];
  if (!r) return false;
  return price >= r[0] && price <= r[1];
}

function ageMs(tick, now) {
  if (!tick) return null;
  var t = tick.received_at || tick.timestamp;
  if (!t) return null;
  return Math.max(0, (now || Date.now()) - t);
}

function isLive(tick, now) {
  var age = ageMs(tick, now);
  if (age == null) return false;
  return age < staleMs();
}

async function redisGet(key) {
  var url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  var token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (!url || !token) return null;
  try {
    var r = await fetch(url + "/get/" + encodeURIComponent(key), {
      headers: { Authorization: "Bearer " + token }
    });
    if (!r.ok) return null;
    var data = await r.json();
    if (data && data.result) {
      try { return JSON.parse(data.result); } catch (e) { return null; }
    }
  } catch (e) {}
  return null;
}

async function redisSet(key, value, exSec) {
  var url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  var token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (!url || !token) return false;
  try {
    var body = JSON.stringify(value);
    var r = await fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(["SET", key, body, "EX", String(exSec || 60)])
    });
    return r.ok;
  } catch (e) { return false; }
}

function validateTick(raw) {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "not an object" };
  var symbol = normalizeSymbol(raw.symbol);
  if (!symbol) return { ok: false, reason: "unknown symbol" };
  var price =
    raw.price != null ? Number(raw.price)
    : raw.bid != null && raw.ask != null ? (Number(raw.bid) + Number(raw.ask)) / 2
    : NaN;
  if (!plausible(symbol, price)) return { ok: false, reason: "price out of range or invalid" };
  var bid = raw.bid != null ? Number(raw.bid) : null;
  var ask = raw.ask != null ? Number(raw.ask) : null;
  if (bid != null && !plausible(symbol, bid)) return { ok: false, reason: "invalid bid" };
  if (ask != null && !plausible(symbol, ask)) return { ok: false, reason: "invalid ask" };
  var ts = raw.timestamp != null ? Number(raw.timestamp) : Date.now();
  if (!isFinite(ts) || ts <= 0) return { ok: false, reason: "invalid timestamp" };
  var now = Date.now();
  if (ts > now + 30000) return { ok: false, reason: "timestamp in the future" };
  if (ts < now - 5 * 60 * 1000) return { ok: false, reason: "timestamp too old from source" };
  var source = String(raw.source || "authorized_bridge").slice(0, 64);
  var storeRef = globalStore();
  var prev = storeRef.ticks[symbol];
  if (prev && prev.price != null) {
    var pct = Math.abs(price - prev.price) / prev.price;
    var maxJump = symbol === "BTCUSD" ? 0.15 : 0.08;
    if (pct > maxJump && source !== "synthetic" && source !== "test") {
      return { ok: false, reason: "impossible price jump (" + (pct * 100).toFixed(2) + "%)" };
    }
  }
  // Same price + same timestamp only = true duplicate; same price with new ts = heartbeat OK
  if (prev && prev.price === price && prev.timestamp === ts && prev.source === source) {
    return { ok: false, reason: "duplicate tick" };
  }
  return {
    ok: true,
    tick: {
      type: "market_tick",
      symbol: symbol,
      price: price,
      bid: bid,
      ask: ask,
      timestamp: ts,
      received_at: now,
      source: source,
      mode: raw.mode === "synthetic" || source === "synthetic" ? "SYNTHETIC" : "BRIDGE",
      heartbeat: !!(prev && prev.price === price)
    }
  };
}

async function putTick(raw) {
  var v = validateTick(raw);
  var storeRef = globalStore();
  if (!v.ok) {
    storeRef.stats.rejected++;
    storeRef.stats.lastRejectReason = v.reason;
    storeRef.stats.lastError = v.reason;
    return { ok: false, reason: v.reason };
  }
  storeRef.ticks[v.tick.symbol] = v.tick;
  storeRef.stats.accepted++;
  storeRef.stats.lastError = null;
  // Longer Redis TTL so other serverless instances can still see the tick
  await redisSet("apex:tick:" + v.tick.symbol, v.tick, 60);
  return { ok: true, tick: v.tick };
}

async function getTick(symbol) {
  var sym = normalizeSymbol(symbol);
  if (!sym) return null;
  var storeRef = globalStore();
  var t = storeRef.ticks[sym];
  if (t) return t;
  var remote = await redisGet("apex:tick:" + sym);
  if (remote) { storeRef.ticks[sym] = remote; return remote; }
  return null;
}

async function getAllTicks() {
  var out = {};
  var storeRef = globalStore();
  var now = Date.now();
  for (var i = 0; i < CANONICAL.length; i++) {
    var sym = CANONICAL[i];
    var t = storeRef.ticks[sym] || (await redisGet("apex:tick:" + sym));
    if (t) {
      storeRef.ticks[sym] = t;
      var age = ageMs(t, now);
      out[sym] = Object.assign({}, t, {
        age_ms: age,
        status: t.mode === "SYNTHETIC" ? "SYNTHETIC" : isLive(t, now) ? "LIVE" : "STALE"
      });
    }
  }
  return out;
}

function getStats() {
  return Object.assign({}, globalStore().stats, { stale_ms: staleMs() });
}

function authBridge(req) {
  var expected = (process.env.BRIDGE_TOKEN || process.env.APEXEDGE_BRIDGE_TOKEN || "12345678@Bl").trim();
  if (!expected) return { ok: false, reason: "BRIDGE_TOKEN not set on server" };
  var h = (req.headers && (req.headers["x-bridge-token"] || req.headers["X-Bridge-Token"] || req.headers["authorization"] || req.headers["Authorization"])) || "";
  h = String(h);
  if (h.toLowerCase().indexOf("bearer ") === 0) h = h.slice(7);
  if (!h || h !== expected) return { ok: false, reason: "unauthorized" };
  return { ok: true };
}

module.exports = {
  CANONICAL, normalizeSymbol, plausible, validateTick, putTick, getTick,
  getAllTicks, getStats, ageMs, isLive, staleMs, authBridge
};
