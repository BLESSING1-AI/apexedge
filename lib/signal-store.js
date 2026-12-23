/** ApexEdge AETHER X — in-memory signal store (Redis optional later). SIGNAL-ONLY. */
var crypto = require("crypto");
var MEMORY = globalThis.__APEX_SIGNAL_STORE__ || (globalThis.__APEX_SIGNAL_STORE__ = { signals: {}, bySymbol: { XAUUSD: [], BTCUSD: [] } });
function uid() { return "sig_" + Date.now().toString(36) + "_" + crypto.randomBytes(4).toString("hex"); }
function makeSignalRecord(analysis, plan) {
  var now = new Date();
  return {
    id: uid(), symbol: analysis.symbol, direction: analysis.decision, status: "ACTIVE",
    confidence: analysis.confidence, entry: analysis.entry, sl: analysis.sl,
    tp1: analysis.tp1, tp2: analysis.tp2, tp3: analysis.tp3,
    rr1: analysis.rr1, rr2: analysis.rr2, rr3: analysis.rr3,
    regime: analysis.regime, scores: analysis.scores, explanation: analysis.explanation,
    riskPlan: plan && plan.ok ? plan : null,
    strategyVersion: analysis.strategyVersion || "AETHER_X_v1",
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 8 * 3600000).toISOString(),
    hits: { tp1: null, tp2: null, tp3: null, sl: null }, finalResult: null
  };
}
async function isDuplicate(symbol, direction) {
  var recent = await listActive(symbol);
  var cutoff = Date.now() - 30 * 60 * 1000;
  for (var i = 0; i < recent.length; i++) {
    if (recent[i].direction === direction && recent[i].status === "ACTIVE" && new Date(recent[i].createdAt).getTime() >= cutoff)
      return { duplicate: true, existingId: recent[i].id };
  }
  return { duplicate: false };
}
async function saveSignal(record) {
  MEMORY.signals[record.id] = record;
  if (!MEMORY.bySymbol[record.symbol]) MEMORY.bySymbol[record.symbol] = [];
  MEMORY.bySymbol[record.symbol].unshift(record.id);
  if (MEMORY.bySymbol[record.symbol].length > 200) MEMORY.bySymbol[record.symbol] = MEMORY.bySymbol[record.symbol].slice(0, 200);
  return record;
}
async function getSignal(id) { return MEMORY.signals[id] || null; }
async function listActive(symbol) {
  var ids = MEMORY.bySymbol[symbol] || [], out = [];
  for (var i = 0; i < ids.length; i++) {
    var s = MEMORY.signals[ids[i]];
    if (s && s.status === "ACTIVE") out.push(s);
  }
  return out;
}
function evaluateLifecycle(signal, priceOrBar) {
  if (!signal || signal.status === "STOPPED_OUT" || signal.status === "EXPIRED" || signal.status === "TP3_HIT") return signal;
  var high, low;
  if (typeof priceOrBar === "number") high = low = priceOrBar;
  else { high = Number(priceOrBar.high); low = Number(priceOrBar.low); }
  var dir = signal.direction;
  var hitSl = dir === "BUY" ? low <= signal.sl : high >= signal.sl;
  var hitTp1 = dir === "BUY" ? high >= signal.tp1 : low <= signal.tp1;
  var hitTp2 = dir === "BUY" ? high >= signal.tp2 : low <= signal.tp2;
  var hitTp3 = dir === "BUY" ? high >= signal.tp3 : low <= signal.tp3;
  var ts = new Date().toISOString();
  if (hitSl) { signal.status = "STOPPED_OUT"; signal.hits.sl = ts; signal.finalResult = "STOPPED_OUT"; signal.updatedAt = ts; return signal; }
  if (hitTp3) { signal.status = "TP3_HIT"; signal.hits.tp3 = ts; signal.hits.tp2 = signal.hits.tp2 || ts; signal.hits.tp1 = signal.hits.tp1 || ts; signal.finalResult = "TP3_HIT"; signal.updatedAt = ts; return signal; }
  if (hitTp2 && !signal.hits.tp2) { signal.status = "TP2_HIT"; signal.hits.tp2 = ts; signal.hits.tp1 = signal.hits.tp1 || ts; signal.updatedAt = ts; return signal; }
  if (hitTp1 && !signal.hits.tp1) { signal.status = "TP1_HIT"; signal.hits.tp1 = ts; signal.updatedAt = ts; return signal; }
  if (signal.expiresAt && new Date(signal.expiresAt).getTime() < Date.now() && signal.status === "ACTIVE") {
    signal.status = "EXPIRED"; signal.finalResult = "EXPIRED"; signal.updatedAt = ts;
  }
  return signal;
}
async function updateSignal(signal) { MEMORY.signals[signal.id] = signal; return signal; }
async function publishFromAnalysis(analysis, plan) {
  if (!analysis || analysis.decision === "NO_TRADE") return { published: false, reason: (analysis && analysis.reason) || "NO_TRADE" };
  if (analysis.confidence < 75) return { published: false, reason: "CONFIDENCE_BELOW_THRESHOLD" };
  var dup = await isDuplicate(analysis.symbol, analysis.decision);
  if (dup.duplicate) return { published: false, reason: "DUPLICATE", existingId: dup.existingId };
  var record = makeSignalRecord(analysis, plan);
  await saveSignal(record);
  return { published: true, signal: record };
}
module.exports = {
  publishFromAnalysis: publishFromAnalysis, listActive: listActive, listHistory: async function (s, lim) {
    lim = lim || 20; var ids = (MEMORY.bySymbol[s] || []).slice(0, lim); return ids.map(function (id) { return MEMORY.signals[id]; }).filter(Boolean);
  },
  evaluateLifecycle: evaluateLifecycle, updateSignal: updateSignal, getSignal: getSignal
};
