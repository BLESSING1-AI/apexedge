/**
 * ApexEdge AETHER X — Signal Store & Lifecycle
 * States: ACTIVE | TP1_HIT | TP2_HIT | TP3_HIT | STOPPED_OUT | EXPIRED | INVALIDATED
 * Persistence: Upstash Redis when configured, else process memory (dev/fallback).
 * SIGNAL-ONLY — no execution.
 */

var crypto = require("crypto");

var MEMORY = globalThis.__APEX_SIGNAL_STORE__ || (globalThis.__APEX_SIGNAL_STORE__ = {
  signals: {},
  bySymbol: { XAUUSD: [], BTCUSD: [] }
});

var DEFAULT_EXPIRY_HOURS = 8;
var DEDUPE_WINDOW_MS = 30 * 60 * 1000; // 30 min same direction = duplicate

function uid() {
  return "sig_" + Date.now().toString(36) + "_" + crypto.randomBytes(4).toString("hex");
}

async function redisCmd(args) {
  var url = (process.env.UPSTASH_REDIS_REST_URL || "").trim();
  var token = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();
  if (!url || !token) return null;
  try {
    var r = await fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(args)
    });
    if (!r.ok) return null;
    var data = await r.json();
    return data && data.result !== undefined ? data.result : null;
  } catch (e) {
    return null;
  }
}

async function redisGetJson(key) {
  var raw = await redisCmd(["GET", key]);
  if (!raw) return null;
  try { return typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { return null; }
}

async function redisSetJson(key, value, exSec) {
  var body = JSON.stringify(value);
  if (exSec) return redisCmd(["SET", key, body, "EX", String(exSec)]);
  return redisCmd(["SET", key, body]);
}

async function redisLpush(key, value) {
  return redisCmd(["LPUSH", key, JSON.stringify(value)]);
}

async function redisLrange(key, start, stop) {
  var raw = await redisCmd(["LRANGE", key, String(start), String(stop)]);
  if (!Array.isArray(raw)) return [];
  return raw.map(function (s) {
    try { return typeof s === "string" ? JSON.parse(s) : s; } catch (e) { return null; }
  }).filter(Boolean);
}

function makeSignalRecord(analysis, plan) {
  var now = new Date();
  var expiry = new Date(now.getTime() + DEFAULT_EXPIRY_HOURS * 3600 * 1000);
  return {
    id: uid(),
    symbol: analysis.symbol,
    direction: analysis.decision,
    status: "ACTIVE",
    confidence: analysis.confidence,
    entry: analysis.entry,
    entryLow: analysis.entryLow,
    entryHigh: analysis.entryHigh,
    sl: analysis.sl,
    tp1: analysis.tp1,
    tp2: analysis.tp2,
    tp3: analysis.tp3,
    rr1: analysis.rr1,
    rr2: analysis.rr2,
    rr3: analysis.rr3,
    regime: analysis.regime,
    scores: analysis.scores,
    h4: analysis.h4,
    h1: analysis.h1,
    m15: analysis.m15,
    strategyVersion: analysis.strategyVersion || "AETHER_X_v1",
    explanation: analysis.explanation,
    riskPlan: plan && plan.ok ? plan : null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    expiresAt: expiry.toISOString(),
    hits: { tp1: null, tp2: null, tp3: null, sl: null },
    finalResult: null,
    dataSource: analysis.dataSource || null,
    dataFreshness: analysis.dataFreshness || null
  };
}

async function isDuplicate(symbol, direction) {
  var recent = await listActive(symbol);
  var cutoff = Date.now() - DEDUPE_WINDOW_MS;
  for (var i = 0; i < recent.length; i++) {
    var s = recent[i];
    if (s.direction === direction && s.status === "ACTIVE") {
      var t = new Date(s.createdAt).getTime();
      if (t >= cutoff) return { duplicate: true, existingId: s.id };
    }
  }
  return { duplicate: false };
}

async function saveSignal(record) {
  MEMORY.signals[record.id] = record;
  if (!MEMORY.bySymbol[record.symbol]) MEMORY.bySymbol[record.symbol] = [];
  MEMORY.bySymbol[record.symbol].unshift(record.id);
  // keep last 200 per symbol in memory
  if (MEMORY.bySymbol[record.symbol].length > 200) {
    MEMORY.bySymbol[record.symbol] = MEMORY.bySymbol[record.symbol].slice(0, 200);
  }
  await redisSetJson("apex:signal:" + record.id, record, 7 * 86400);
  await redisLpush("apex:signals:" + record.symbol, record.id);
  await redisLpush("apex:signals:all", record.id);
  return record;
}

async function getSignal(id) {
  if (MEMORY.signals[id]) return MEMORY.signals[id];
  var remote = await redisGetJson("apex:signal:" + id);
  if (remote) {
    MEMORY.signals[id] = remote;
    return remote;
  }
  return null;
}

async function listActive(symbol) {
  var ids = MEMORY.bySymbol[symbol] || [];
  var out = [];
  for (var i = 0; i < ids.length; i++) {
    var s = await getSignal(ids[i]);
    if (s && s.status === "ACTIVE") out.push(s);
  }
  // also try redis list
  if (out.length === 0) {
    var remoteIds = await redisLrange("apex:signals:" + symbol, 0, 49);
    for (var j = 0; j < remoteIds.length; j++) {
      var rid = typeof remoteIds[j] === "string" ? remoteIds[j] : remoteIds[j];
      // list may store full objects or ids depending on path
      if (typeof rid === "object" && rid.id) {
        if (rid.status === "ACTIVE") out.push(rid);
      } else {
        var rs = await getSignal(String(rid));
        if (rs && rs.status === "ACTIVE") out.push(rs);
      }
    }
  }
  return out;
}

async function listHistory(symbol, limit) {
  limit = limit || 50;
  var ids = (MEMORY.bySymbol[symbol] || []).slice(0, limit);
  var out = [];
  for (var i = 0; i < ids.length; i++) {
    var s = await getSignal(ids[i]);
    if (s) out.push(s);
  }
  return out;
}

/**
 * Evaluate lifecycle against a new price (or OHLC bar).
 * Conservative: if both SL and TP could have been hit in same bar, mark ambiguous / prefer SL.
 */
function evaluateLifecycle(signal, priceOrBar) {
  if (!signal || signal.status === "STOPPED_OUT" || signal.status === "EXPIRED" || signal.status === "INVALIDATED") {
    return signal;
  }
  if (signal.status === "TP3_HIT") return signal;

  var high, low, close, ts;
  if (typeof priceOrBar === "number") {
    high = low = close = priceOrBar;
    ts = new Date().toISOString();
  } else {
    high = Number(priceOrBar.high);
    low = Number(priceOrBar.low);
    close = Number(priceOrBar.close);
    ts = priceOrBar.time
      ? new Date(priceOrBar.time * 1000).toISOString()
      : new Date().toISOString();
  }

  var dir = signal.direction;
  var hitSl = false, hitTp1 = false, hitTp2 = false, hitTp3 = false;

  if (dir === "BUY") {
    hitSl = low <= signal.sl;
    hitTp1 = high >= signal.tp1;
    hitTp2 = high >= signal.tp2;
    hitTp3 = high >= signal.tp3;
  } else {
    hitSl = high >= signal.sl;
    hitTp1 = low <= signal.tp1;
    hitTp2 = low <= signal.tp2;
    hitTp3 = low <= signal.tp3;
  }

  // Intrabar ambiguity: both SL and a TP in same bar → conservative STOPPED_OUT
  if (hitSl && (hitTp1 || hitTp2 || hitTp3)) {
    signal.status = "STOPPED_OUT";
    signal.hits.sl = ts;
    signal.finalResult = "STOPPED_OUT_AMBIGUOUS";
    signal.updatedAt = new Date().toISOString();
    return signal;
  }

  if (hitSl) {
    signal.status = "STOPPED_OUT";
    signal.hits.sl = ts;
    signal.finalResult = "STOPPED_OUT";
    signal.updatedAt = new Date().toISOString();
    return signal;
  }

  if (hitTp3 && !signal.hits.tp3) {
    signal.hits.tp3 = ts;
    signal.hits.tp2 = signal.hits.tp2 || ts;
    signal.hits.tp1 = signal.hits.tp1 || ts;
    signal.status = "TP3_HIT";
    signal.finalResult = "TP3_HIT";
    signal.updatedAt = new Date().toISOString();
    return signal;
  }
  if (hitTp2 && !signal.hits.tp2) {
    signal.hits.tp2 = ts;
    signal.hits.tp1 = signal.hits.tp1 || ts;
    signal.status = "TP2_HIT";
    signal.updatedAt = new Date().toISOString();
    return signal;
  }
  if (hitTp1 && !signal.hits.tp1) {
    signal.hits.tp1 = ts;
    signal.status = "TP1_HIT";
    signal.updatedAt = new Date().toISOString();
    return signal;
  }

  // Expiry check
  if (signal.expiresAt && new Date(signal.expiresAt).getTime() < Date.now()) {
    if (signal.status === "ACTIVE" || signal.status === "TP1_HIT" || signal.status === "TP2_HIT") {
      signal.status = "EXPIRED";
      signal.finalResult = signal.finalResult || "EXPIRED";
      signal.updatedAt = new Date().toISOString();
    }
  }

  return signal;
}

async function updateSignal(signal) {
  MEMORY.signals[signal.id] = signal;
  await redisSetJson("apex:signal:" + signal.id, signal, 7 * 86400);
  return signal;
}

async function publishFromAnalysis(analysis, plan) {
  if (!analysis || analysis.decision === "NO_TRADE") {
    return { published: false, reason: analysis && analysis.reason ? analysis.reason : "NO_TRADE" };
  }
  if (analysis.confidence < 75) {
    return { published: false, reason: "CONFIDENCE_BELOW_THRESHOLD", confidence: analysis.confidence };
  }
  var dup = await isDuplicate(analysis.symbol, analysis.decision);
  if (dup.duplicate) {
    return { published: false, reason: "DUPLICATE", existingId: dup.existingId };
  }
  var record = makeSignalRecord(analysis, plan);
  await saveSignal(record);
  return { published: true, signal: record };
}

module.exports = {
  makeSignalRecord: makeSignalRecord,
  isDuplicate: isDuplicate,
  saveSignal: saveSignal,
  getSignal: getSignal,
  listActive: listActive,
  listHistory: listHistory,
  evaluateLifecycle: evaluateLifecycle,
  updateSignal: updateSignal,
  publishFromAnalysis: publishFromAnalysis,
  DEFAULT_EXPIRY_HOURS: DEFAULT_EXPIRY_HOURS
};
