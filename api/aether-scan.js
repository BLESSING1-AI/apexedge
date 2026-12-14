/**
 * ApexEdge AETHER X — Autonomous / on-demand market scanner
 * Fetches real OHLC (H4, H1, M15), runs multi-TF strategy, risk plan, signal store.
 * SIGNAL-ONLY. Never places orders.
 *
 * GET  /api/aether-scan?symbol=XAUUSD|BTCUSD|ALL
 * POST /api/aether-scan  { symbol, publish?: boolean, equity?: number }
 * Header x-cron-secret or ?secret= for protected publish mode (optional).
 */

var strategy = require("../lib/aether-strategy");
var riskPlanner = require("../lib/risk-planner");
var signalStore = require("../lib/signal-store");

var SIGNAL_SYMBOLS = ["XAUUSD", "BTCUSD"];
var STALE_MS = {
  M15: 20 * 60 * 1000,
  H1: 90 * 60 * 1000,
  H4: 5 * 60 * 60 * 1000
};

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-cron-secret");
  res.setHeader("Cache-Control", "no-store");
}

function originBase(req) {
  if (process.env.VERCEL_URL) return "https://" + process.env.VERCEL_URL;
  var host = req.headers && (req.headers["x-forwarded-host"] || req.headers.host);
  var proto = (req.headers && req.headers["x-forwarded-proto"]) || "https";
  if (host) return proto + "://" + host;
  return "http://localhost:3000";
}

async function fetchOhlc(base, symbol, tf) {
  var url = base + "/api/ohlc?symbol=" + encodeURIComponent(symbol) + "&tf=" + encodeURIComponent(tf);
  var r = await fetch(url, { headers: { Accept: "application/json" } });
  var data = await r.json().catch(function () { return null; });
  if (!r.ok || !data || !data.ok || !Array.isArray(data.candles) || !data.candles.length) {
    return { ok: false, error: (data && data.error) || "OHLC_FETCH_FAILED", tf: tf, status: r.status };
  }
  // Drop potentially forming last candle for confirmation purity on sub-H4
  var candles = data.candles.slice();
  if (tf === "M15" || tf === "H1" || tf === "M5") {
    if (candles.length > 5) candles = candles.slice(0, -1);
  }
  var last = candles[candles.length - 1];
  var ageMs = last && last.time ? Date.now() - last.time * 1000 : null;
  var staleLimit = STALE_MS[tf] || 60 * 60 * 1000;
  var fresh = ageMs != null && ageMs < staleLimit;
  return {
    ok: true,
    tf: tf,
    source: data.source,
    candles: candles,
    count: candles.length,
    lastTime: last ? last.time : null,
    ageMs: ageMs,
    fresh: fresh,
    at: data.at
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
  if (h4.ok && !h4.fresh) reasons.push("H4_STALE");
  if (h1.ok && !h1.fresh) reasons.push("H1_STALE");
  if (m15.ok && !m15.fresh) reasons.push("M15_STALE");
  return { ok: reasons.length === 0, reasons: reasons };
}

async function scanSymbol(base, symbol, opts) {
  opts = opts || {};
  var started = Date.now();

  var h4 = await fetchOhlc(base, symbol, "H4");
  var h1 = await fetchOhlc(base, symbol, "H1");
  var m15 = await fetchOhlc(base, symbol, "M15");
  // Optional M5 for extra confirmation context (does not override)
  var m5 = await fetchOhlc(base, symbol, "M5").catch(function () {
    return { ok: false };
  });

  var validation = validateData(h4, h1, m15);
  if (!validation.ok) {
    return {
      symbol: symbol,
      decision: "NO_TRADE",
      reason: "DATA_QUALITY",
      detail: validation.reasons,
      data: {
        h4: { ok: h4.ok, count: h4.count, source: h4.source, fresh: h4.fresh, ageMs: h4.ageMs },
        h1: { ok: h1.ok, count: h1.count, source: h1.source, fresh: h1.fresh, ageMs: h1.ageMs },
        m15: { ok: m15.ok, count: m15.count, source: m15.source, fresh: m15.fresh, ageMs: m15.ageMs },
        m5: { ok: m5.ok, count: m5.count, source: m5.source, fresh: m5.fresh }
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

  analysis.dataSource = {
    h4: h4.source,
    h1: h1.source,
    m15: m15.source,
    m5: m5.ok ? m5.source : null
  };
  analysis.dataFreshness = {
    h4AgeMs: h4.ageMs,
    h1AgeMs: h1.ageMs,
    m15AgeMs: m15.ageMs
  };

  var plan = null;
  if (analysis.decision === "BUY" || analysis.decision === "SELL") {
    plan = riskPlanner.buildPlan({
      direction: analysis.decision,
      entry: analysis.entry,
      sl: analysis.sl,
      equity: opts.equity || 10000,
      riskPct: opts.riskPct || 0.25,
      targets: 3
    });
    // Override strategy TPs with planner (consistent 1R/2R/3R)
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
        durationMs: Date.now() - started
      };
    }
  }

  var publishResult = { published: false, reason: "NOT_REQUESTED" };
  if (opts.publish && (analysis.decision === "BUY" || analysis.decision === "SELL")) {
    publishResult = await signalStore.publishFromAnalysis(analysis, plan);
  }

  // Update lifecycle of existing active signals with latest M15 close
  var active = await signalStore.listActive(symbol);
  var lifecycleUpdates = [];
  if (m15.candles.length) {
    var lastBar = m15.candles[m15.candles.length - 1];
    for (var i = 0; i < active.length; i++) {
      var updated = signalStore.evaluateLifecycle(active[i], lastBar);
      if (updated.updatedAt !== active[i].updatedAt || updated.status !== active[i].status) {
        await signalStore.updateSignal(updated);
        lifecycleUpdates.push({ id: updated.id, status: updated.status });
      }
    }
  }

  return {
    symbol: symbol,
    decision: analysis.decision,
    reason: analysis.reason || null,
    confidence: analysis.confidence || 0,
    analysis: analysis,
    riskPlan: plan,
    publish: publishResult,
    lifecycleUpdates: lifecycleUpdates,
    data: {
      h4: { ok: true, count: h4.count, source: h4.source, fresh: h4.fresh, ageMs: h4.ageMs },
      h1: { ok: true, count: h1.count, source: h1.source, fresh: h1.fresh, ageMs: h1.ageMs },
      m15: { ok: true, count: m15.count, source: m15.source, fresh: m15.fresh, ageMs: m15.ageMs },
      m5: { ok: m5.ok, count: m5.count || 0, source: m5.source || null, fresh: !!m5.fresh }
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

    // Optional cron protection for publish=true
    if (publish) {
      var expected = (process.env.CRON_SECRET || process.env.AETHER_SCAN_SECRET || "").trim();
      var provided =
        (req.headers && (req.headers["x-cron-secret"] || req.headers["authorization"])) ||
        q.secret ||
        body.secret ||
        "";
      provided = String(provided).replace(/^Bearer\s+/i, "").trim();
      if (expected && provided !== expected) {
        return res.status(401).json({ ok: false, error: "Unauthorized publish" });
      }
    }

    var base = originBase(req);
    var symbols =
      symbolRaw === "ALL" ? SIGNAL_SYMBOLS.slice() : SIGNAL_SYMBOLS.indexOf(symbolRaw) >= 0 ? [symbolRaw] : null;

    if (!symbols) {
      return res.status(400).json({
        ok: false,
        error: "Symbol must be XAUUSD, BTCUSD, or ALL",
        signalOnly: true
      });
    }

    var results = [];
    for (var i = 0; i < symbols.length; i++) {
      results.push(
        await scanSymbol(base, symbols[i], { publish: publish, equity: equity, riskPct: riskPct })
      );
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
