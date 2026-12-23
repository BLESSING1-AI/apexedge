/**
 * ApexEdge AETHER X scanner — real OHLC H4/H1/M15 via Yahoo/Coinbase (no self-HTTP).
 * Min conf 75, min RR 1.8, TP ladder. SIGNAL-ONLY.
 */
var strategy = require("../lib/aether-strategy");
var riskPlanner = require("../lib/risk-planner");
var signalStore = require("../lib/signal-store");
var eventCalendar = require("../lib/event-calendar");

var SIGNAL_SYMBOLS = ["XAUUSD", "BTCUSD"];
var STALE_MS = { M15: 45 * 60 * 1000, H1: 3 * 60 * 60 * 1000, H4: 8 * 60 * 60 * 1000 };
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var YAHOO_MAP = { XAUUSD: "GC=F", BTCUSD: "BTC-USD" };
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

async function yahooCandles(symbol, tf) {
  var ySym = YAHOO_MAP[symbol];
  if (!ySym) throw new Error("no yahoo map");
  var interval = YAHOO_INTERVAL[tf] || "15m";
  var range = YAHOO_RANGE[tf] || "10d";
  var url =
    "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(ySym) +
    "?interval=" + interval + "&range=" + range + "&includePrePost=false";
  var r = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json", "Accept-Language": "en-US,en;q=0.9" }
  });
  if (!r.ok) throw new Error("Yahoo HTTP " + r.status);
  var data = await r.json();
  var result = data.chart && data.chart.result && data.chart.result[0];
  if (!result) throw new Error("no yahoo chart");
  var ts = result.timestamp || [];
  var q = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
  var opens = q.open || [], highs = q.high || [], lows = q.low || [], closes = q.close || [];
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
  if (tf === "H4" && bars.length) bars = aggregateBars(bars, 14400);
  if (!bars.length) throw new Error("yahoo empty");
  return bars;
}

async function coinbaseCandles(symbol, granSec, limit) {
  var product = symbol === "BTCUSD" ? "BTC-USD" : "PAXG-USD";
  var end = Math.floor(Date.now() / 1000);
  var start = end - granSec * Math.min(limit || 200, 300);
  var url =
    "https://api.exchange.coinbase.com/products/" +
    encodeURIComponent(product) +
    "/candles?granularity=" + granSec +
    "&start=" + new Date(start * 1000).toISOString() +
    "&end=" + new Date(end * 1000).toISOString();
  var r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA } });
  if (!r.ok) throw new Error("Coinbase HTTP " + r.status);
  var rows = await r.json();
  if (!Array.isArray(rows)) throw new Error("Coinbase bad payload");
  return rows
    .map(function (row) {
      return { time: Number(row[0]), open: Number(row[3]), high: Number(row[2]), low: Number(row[1]), close: Number(row[4]) };
    })
    .filter(function (b) { return b.time && isFinite(b.close); })
    .sort(function (a, b) { return a.time - b.time; });
}

async function fetchOhlcDirect(symbol, tf) {
  var errors = [];
  var candles = null;
  var source = "none";

  // Prefer Coinbase for BTC; Yahoo for gold futures; try both
  try {
    if (symbol === "BTCUSD") {
      var gran = tf === "H4" ? 3600 : tf === "H1" ? 3600 : tf === "M15" ? 900 : 300;
      candles = await coinbaseCandles(symbol, gran, 250);
      if (tf === "H4") candles = aggregateBars(candles, 14400);
      source = "coinbase";
    }
  } catch (e1) {
    errors.push(String(e1.message || e1));
  }

  if (!candles || !candles.length) {
    try {
      candles = await yahooCandles(symbol, tf);
      source = "yahoo";
    } catch (e2) {
      errors.push(String(e2.message || e2));
    }
  }

  // Gold via Coinbase PAXG as secondary
  if ((!candles || !candles.length) && symbol === "XAUUSD") {
    try {
      var g = tf === "H4" ? 3600 : tf === "H1" ? 3600 : 900;
      candles = await coinbaseCandles(symbol, g, 250);
      if (tf === "H4") candles = aggregateBars(candles, 14400);
      source = "coinbase-paxg";
    } catch (e3) {
      errors.push(String(e3.message || e3));
    }
  }

  if (!candles || !candles.length) {
    return { ok: false, error: "OHLC_FETCH_FAILED", detail: errors.slice(0, 3), tf: tf };
  }

  // Drop forming bar on lower TFs
  if ((tf === "M15" || tf === "H1" || tf === "M5") && candles.length > 5) {
    candles = candles.slice(0, -1);
  }

  var last = candles[candles.length - 1];
  var ageMs = last && last.time ? Date.now() - last.time * 1000 : null;
  var fresh = ageMs != null && ageMs < (STALE_MS[tf] || 3600000);
  return {
    ok: true,
    tf: tf,
    source: source,
    candles: candles,
    count: candles.length,
    ageMs: ageMs,
    fresh: fresh
  };
}

function validateData(h4, h1, m15) {
  var reasons = [];
  if (!h4.ok) reasons.push("H4_UNAVAILABLE");
  if (!h1.ok) reasons.push("H1_UNAVAILABLE");
  if (!m15.ok) reasons.push("M15_UNAVAILABLE");
  if (h4.ok && h4.count < 50) reasons.push("H4_INSUFFICIENT");
  if (h1.ok && h1.count < 50) reasons.push("H1_INSUFFICIENT");
  if (m15.ok && m15.count < 30) reasons.push("M15_INSUFFICIENT");
  // Stale is warning only for H4; hard fail H1/M15 if very stale
  if (h1.ok && !h1.fresh) reasons.push("H1_STALE");
  if (m15.ok && !m15.fresh) reasons.push("M15_STALE");
  return { ok: reasons.length === 0, reasons: reasons };
}

async function scanSymbol(symbol, opts) {
  opts = opts || {};
  var started = Date.now();
  var eventCtx = await eventCalendar.getEventContext(symbol);
  var h4 = await fetchOhlcDirect(symbol, "H4");
  var h1 = await fetchOhlcDirect(symbol, "H1");
  var m15 = await fetchOhlcDirect(symbol, "M15");
  var validation = validateData(h4, h1, m15);
  if (!validation.ok) {
    return {
      symbol: symbol,
      decision: "NO_TRADE",
      reason: "DATA_QUALITY",
      detail: validation.reasons,
      event: eventCtx,
      confidence: 0,
      data: {
        h4: { ok: h4.ok, count: h4.count, fresh: h4.fresh, source: h4.source, error: h4.error },
        h1: { ok: h1.ok, count: h1.count, fresh: h1.fresh, source: h1.source, error: h1.error },
        m15: { ok: m15.ok, count: m15.count, fresh: m15.fresh, source: m15.source, error: m15.error }
      },
      durationMs: Date.now() - started,
      signalOnly: true
    };
  }

  if (eventCtx.policy && eventCtx.policy.allowNewSignals === false && opts.publish) {
    return {
      symbol: symbol,
      decision: "NO_TRADE",
      reason: "EVENT_BLACKOUT",
      detail: eventCtx.policy.reason,
      event: eventCtx,
      confidence: 0,
      durationMs: Date.now() - started,
      signalOnly: true
    };
  }

  var analysis = strategy.analyze({
    symbol: symbol,
    h4Candles: h4.candles,
    h1Candles: h1.candles,
    m15Candles: m15.candles
  });
  analysis.dataSource = { h4: h4.source, h1: h1.source, m15: m15.source };
  analysis.eventMode = eventCtx.policy ? eventCtx.policy.mode : "NORMAL";
  analysis.event = eventCtx.nearest
    ? {
        name: eventCtx.nearest.name,
        type: eventCtx.nearest.type,
        phase: eventCtx.phase,
        minutesToEvent: eventCtx.minutesToEvent,
        timeSast: eventCtx.nearest.timeSast
      }
    : null;

  if (
    eventCtx.policy &&
    eventCtx.policy.mode === "EVENT_REACTION" &&
    (analysis.decision === "BUY" || analysis.decision === "SELL") &&
    analysis.confidence < 80
  ) {
    return {
      symbol: symbol,
      decision: "NO_TRADE",
      reason: "EVENT_REACTION_CONFIDENCE",
      detail: "Need confidence >= 80 post-release",
      confidence: analysis.confidence,
      event: eventCtx,
      analysis: analysis,
      durationMs: Date.now() - started,
      signalOnly: true
    };
  }

  var plan = null;
  if (analysis.decision === "BUY" || analysis.decision === "SELL") {
    plan = riskPlanner.buildPlan({
      direction: analysis.decision,
      entry: analysis.entry,
      sl: analysis.sl,
      equity: opts.equity || 10000,
      riskPct: opts.riskPct || 0.25,
      tp1: analysis.tp1,
      tp2: analysis.tp2,
      tp3: analysis.tp3
    });
    if (plan.ok) {
      analysis.tp1 = plan.tp1;
      analysis.tp2 = plan.tp2;
      analysis.tp3 = plan.tp3;
      analysis.rr1 = plan.rr1;
      analysis.rr2 = plan.rr2;
      analysis.rr3 = plan.rr3;
    } else {
      return {
        symbol: symbol,
        decision: "NO_TRADE",
        reason: plan.reason || "RISK_PLAN_FAILED",
        analysis: analysis,
        plan: plan,
        event: eventCtx,
        durationMs: Date.now() - started,
        signalOnly: true
      };
    }
  }

  var publishResult = { published: false, reason: "NOT_REQUESTED" };
  if (opts.publish && (analysis.decision === "BUY" || analysis.decision === "SELL")) {
    publishResult = await signalStore.publishFromAnalysis(analysis, plan);
  }

  return {
    symbol: symbol,
    decision: analysis.decision,
    reason: analysis.reason || null,
    confidence: analysis.confidence || 0,
    analysis: analysis,
    riskPlan: plan,
    publish: publishResult,
    event: eventCtx,
    data: {
      h4: { ok: true, count: h4.count, source: h4.source, fresh: h4.fresh },
      h1: { ok: true, count: h1.count, source: h1.source, fresh: h1.fresh },
      m15: { ok: true, count: m15.count, source: m15.source, fresh: m15.fresh }
    },
    durationMs: Date.now() - started,
    strategyVersion: "AETHER_X_v1",
    signalOnly: true
  };
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "GET or POST only" });
  }
  try {
    var body = {};
    if (req.method === "POST") {
      body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    }
    var q = req.query || {};
    var symbolRaw = String(body.symbol || q.symbol || "ALL").toUpperCase();
    var publish = !!(body.publish || q.publish === "1" || q.publish === "true");
    var equity = Number(body.equity || q.equity) || 10000;
    var riskPct = Number(body.riskPct || q.riskPct) || 0.25;
    var symbols =
      symbolRaw === "ALL"
        ? SIGNAL_SYMBOLS.slice()
        : SIGNAL_SYMBOLS.indexOf(symbolRaw) >= 0
          ? [symbolRaw]
          : null;
    if (!symbols) {
      return res.status(400).json({
        ok: false,
        error: "Symbol must be XAUUSD, BTCUSD, or ALL",
        signalOnly: true
      });
    }
    var results = [];
    for (var i = 0; i < symbols.length; i++) {
      results.push(await scanSymbol(symbols[i], { publish: publish, equity: equity, riskPct: riskPct }));
    }
    return res.status(200).json({
      ok: true,
      scannedAt: new Date().toISOString(),
      publish: publish,
      results: results,
      signalOnly: true,
      note: "ApexEdge analyzes and may publish hypothetical signals. It never places broker orders."
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: "SCAN_FAILED",
      message: String(err.message || err),
      signalOnly: true
    });
  }
};
