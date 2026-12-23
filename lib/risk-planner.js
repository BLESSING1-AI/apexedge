/** ApexEdge AETHER X — Hypothetical risk planner. SIGNAL-ONLY. */
var DEFAULT_RISK_PCT = 0.25;
var DEFAULT_ALLOC = { tp1: 40, tp2: 30, tp3: 30 };
function buildPlan(opts) {
  opts = opts || {};
  var direction = String(opts.direction || "").toUpperCase();
  var entry = Number(opts.entry), sl = Number(opts.sl);
  var equity = Number(opts.equity) > 0 ? Number(opts.equity) : 10000;
  var riskPct = Number(opts.riskPct) > 0 ? Number(opts.riskPct) : DEFAULT_RISK_PCT;
  if (direction !== "BUY" && direction !== "SELL") return { ok: false, reason: "INVALID_DIRECTION" };
  if (!isFinite(entry) || !isFinite(sl) || entry <= 0) return { ok: false, reason: "INVALID_ENTRY_OR_SL" };
  var riskDist = direction === "BUY" ? entry - sl : sl - entry;
  if (!(riskDist > 0)) return { ok: false, reason: "INVALID_RISK_DISTANCE" };
  var tp1 = opts.tp1 != null ? Number(opts.tp1) : (direction === "BUY" ? entry + riskDist : entry - riskDist);
  var tp2 = opts.tp2 != null ? Number(opts.tp2) : (direction === "BUY" ? entry + riskDist * 2 : entry - riskDist * 2);
  var tp3 = opts.tp3 != null ? Number(opts.tp3) : (direction === "BUY" ? entry + riskDist * 3 : entry - riskDist * 3);
  var rr1 = Math.abs(tp1 - entry) / riskDist;
  var rr2 = Math.abs(tp2 - entry) / riskDist;
  var rr3 = Math.abs(tp3 - entry) / riskDist;
  var totalRiskAmount = equity * (riskPct / 100);
  var alloc = DEFAULT_ALLOC;
  return {
    ok: true, hypothetical: true, direction: direction, entry: entry, sl: sl, riskDistance: riskDist,
    tp1: tp1, tp2: tp2, tp3: tp3,
    rr1: Math.round(rr1 * 10000) / 10000, rr2: Math.round(rr2 * 10000) / 10000, rr3: Math.round(rr3 * 10000) / 10000,
    equity: equity, riskPct: riskPct, totalRiskAmount: Math.round(totalRiskAmount * 100) / 100,
    allocationPct: alloc,
    riskByTarget: {
      tp1: Math.round(totalRiskAmount * 0.4 * 100) / 100,
      tp2: Math.round(totalRiskAmount * 0.3 * 100) / 100,
      tp3: Math.round(totalRiskAmount * 0.3 * 100) / 100
    },
    disclaimer: "Hypothetical only. ApexEdge does not place trades."
  };
}
module.exports = { buildPlan: buildPlan, DEFAULT_RISK_PCT: DEFAULT_RISK_PCT, DEFAULT_ALLOC: DEFAULT_ALLOC };
