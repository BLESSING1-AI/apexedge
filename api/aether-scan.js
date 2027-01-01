/**
 * ApexEdge AETHER X scanner — multi-market universe
 * Min conf 75, min RR 1.8. SIGNAL-ONLY.
 */
var universe = require("../lib/universe");
var strategy = require("../lib/aether-strategy");
var eventCalendar = require("../lib/event-calendar");
var market = require("../lib/market-data");

var SIGNAL_SYMBOLS = universe.listSymbols();

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-cron-secret");
  res.setHeader("Cache-Control", "no-store");
}

async function scanSymbol(symbol) {
  var started = Date.now();
  var packs = await Promise.all([
    market.getCandles(symbol, "H4"),
    market.getCandles(symbol, "H1"),
    market.getCandles(symbol, "M15")
  ]);
  var h4 = packs[0];
  var h1 = packs[1];
  var m15 = packs[2];
  if (!h4.ok || !h1.ok || !m15.ok) {
    return {
      symbol: symbol,
      decision: "NO_TRADE",
      reason: "DATA_QUALITY",
      confidence: 0,
      data: {
        h4: { ok: h4.ok, error: h4.error, detail: h4.detail },
        h1: { ok: h1.ok, error: h1.error, detail: h1.detail },
        m15: { ok: m15.ok, error: m15.error, detail: m15.detail }
      },
      durationMs: Date.now() - started
    };
  }
  var analysis = strategy.analyze({
    symbol: symbol,
    h4Candles: h4.candles,
    h1Candles: h1.candles,
    m15Candles: m15.candles
  });
  var event = null;
  try {
    event = await eventCalendar.getEventContext(symbol);
  } catch (e) {}
  return Object.assign(
    {
      symbol: symbol,
      data: {
        h4: { ok: true, count: h4.candles.length, source: h4.source, fresh: true },
        h1: { ok: true, count: h1.candles.length, source: h1.source, fresh: true },
        m15: { ok: true, count: m15.candles.length, source: m15.source, fresh: true }
      },
      event: event,
      durationMs: Date.now() - started
    },
    analysis
  );
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  try {
    var q = req.query || {};
    var raw = q.symbol ? String(q.symbol).toUpperCase() : "";
    var list;
    if (raw) {
      list = raw.split(",").map(function (s) {
        return s.trim();
      }).filter(Boolean);
      for (var i = 0; i < list.length; i++) {
        if (!universe.isSupported(list[i])) {
          return res.status(400).json({ ok: false, error: "UNSUPPORTED_SYMBOL", allowed: SIGNAL_SYMBOLS });
        }
      }
      if (list.length > 8) list = list.slice(0, 8);
    } else {
      list = SIGNAL_SYMBOLS.slice(0, 8);
    }
    var results = [];
    for (var j = 0; j < list.length; j++) {
      results.push(await scanSymbol(list[j]));
    }
    return res.status(200).json({
      ok: true,
      results: results,
      universeSize: SIGNAL_SYMBOLS.length,
      at: new Date().toISOString()
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message || e) });
  }
};
