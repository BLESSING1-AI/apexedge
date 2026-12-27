/**
 * ApexEdge AETHER X scanner — multi-market universe
 * Min conf 75, min RR 1.8. SIGNAL-ONLY.
 */
var universe = require("../lib/universe");
var strategy = require("../lib/aether-strategy");
var riskPlanner = require("../lib/risk-planner");
var signalStore = require("../lib/signal-store");
var eventCalendar = require("../lib/event-calendar");

var SIGNAL_SYMBOLS = universe.listSymbols();
var STALE_MS = { M15: 45 * 60 * 1000, H1: 3 * 60 * 60 * 1000, H4: 8 * 60 * 60 * 1000 };
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var YAHOO_MAP = universe.yahooMap();
var YAHOO_INTERVAL = { M15: "15m", H1: "60m", H4: "60m", M5: "5m" };
var YAHOO_RANGE = { M15: "10d", H1: "60d", H4: "6mo", M5: "5d" };

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-cron-secret");
  res.setHeader("Cache-Control", "no-store");
}

function aggregateBars(bars, targetSec) {
  if (!bars || !bars.length) return [];
  var out = [], bucket = null, bucketStart = 0;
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

async function fetchYahooTf(symbol, tf) {
  var ysym = YAHOO_MAP[symbol];
  if (!ysym) return { ok: false, error: "NO_MAP" };
  var url =
    "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(ysym) +
    "?interval=" +
    (YAHOO_INTERVAL[tf] || "60m") +
    "&range=" +
    (YAHOO_RANGE[tf] || "1mo");
  var r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) return { ok: false, error: "HTTP_" + r.status };
  var j = await r.json();
  var result = j && j.chart && j.chart.result && j.chart.result[0];
  if (!result || !result.timestamp) return { ok: false, error: "EMPTY" };
  var q = result.indicators.quote[0];
  var candles = [];
  for (var i = 0; i < result.timestamp.length; i++) {
    if (q.open[i] == null || q.close[i] == null) continue;
    candles.push({
      time: result.timestamp[i],
      open: q.open[i],
      high: q.high[i],
      low: q.low[i],
      close: q.close[i]
    });
  }
  if (tf === "H4") candles = aggregateBars(candles, 14400);
  return { ok: true, candles: candles, source: "yahoo", count: candles.length, fresh: true };
}

async function scanSymbol(symbol) {
  var started = Date.now();
  var h4 = await fetchYahooTf(symbol, "H4");
  var h1 = await fetchYahooTf(symbol, "H1");
  var m15 = await fetchYahooTf(symbol, "M15");
  if (!h4.ok || !h1.ok || !m15.ok) {
    return {
      symbol: symbol,
      decision: "NO_TRADE",
      reason: "DATA_QUALITY",
      confidence: 0,
      data: { h4: h4, h1: h1, m15: m15 },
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
    if (eventCalendar && eventCalendar.nearest) event = eventCalendar.nearest();
  } catch (e) {}
  return Object.assign(
    {
      symbol: symbol,
      data: {
        h4: { ok: true, count: h4.count, source: h4.source, fresh: true },
        h1: { ok: true, count: h1.count, source: h1.source, fresh: true },
        m15: { ok: true, count: m15.count, source: m15.source, fresh: true }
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
    var sym = q.symbol ? String(q.symbol).toUpperCase() : null;
    var list = sym ? [sym] : SIGNAL_SYMBOLS.slice(0, 8);
    if (sym && !universe.isSupported(sym)) {
      return res.status(400).json({ ok: false, error: "UNSUPPORTED_SYMBOL", allowed: SIGNAL_SYMBOLS });
    }
    var results = [];
    for (var i = 0; i < list.length; i++) {
      results.push(await scanSymbol(list[i]));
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
