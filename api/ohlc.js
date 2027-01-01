/**
 * OHLC for full tradable universe (Yahoo + Coinbase + optional Twelve)
 */
var market = require("../lib/market-data");
var universe = require("../lib/universe");

var CACHE = new Map();
var CACHE_TTL_MS = {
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

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });

  var symbol = String((req.query && req.query.symbol) || "XAUUSD").toUpperCase();
  var tf = String((req.query && req.query.tf) || "M15").toUpperCase();
  if (!universe.isSupported(symbol)) {
    return res.status(400).json({
      ok: false,
      error: "Symbol not in tradable universe",
      allowed: universe.listSymbols()
    });
  }
  if (!market.GRANULARITY[tf]) tf = "M15";

  var cached = getCached(symbol, tf);
  if (cached) return res.status(200).json(cached.payload);

  var pack = await market.getCandles(symbol, tf);
  if (!pack.ok || !pack.candles.length) {
    return res.status(502).json({
      ok: false,
      error: "No OHLC",
      detail: pack.detail || [pack.error],
      symbol: symbol,
      tf: tf,
      hint: "Public feeds failed. Optional TWELVE_DATA_API_KEY can be added in Vercel."
    });
  }

  var payload = {
    ok: true,
    symbol: symbol,
    tf: tf,
    source: pack.source,
    feed: pack.feed,
    candles: pack.candles,
    count: pack.candles.length,
    at: new Date().toISOString()
  };
  setCached(symbol, tf, payload);
  return res.status(200).json(payload);
};
