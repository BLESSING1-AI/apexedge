/**
 * ApexEdge AETHER X — Hypothetical Risk & Multi-Target Planner
 * SIGNAL-ONLY. Never executes trades.
 *
 * Defaults:
 * - Total planned risk: 0.25% of hypothetical equity (NOT per target)
 * - TP1 = 1R (40%), TP2 = 2R (30%), TP3 = 3R (30%)
 * - Minimum RR on TP1: 1.8 (enforced upstream by strategy)
 */

var DEFAULT_RISK_PCT = 0.25;
var DEFAULT_ALLOC = { tp1: 40, tp2: 30, tp3: 30 };
var MIN_RR = 1.8;

function buildPlan(opts) {
  opts = opts || {};
  var direction = String(opts.direction || "").toUpperCase();
  var entry = Number(opts.entry);
  var sl = Number(opts.sl);
  var equity = Number(opts.equity) > 0 ? Number(opts.equity) : 10000;
  var riskPct = Number(opts.riskPct) > 0 ? Number(opts.riskPct) : DEFAULT_RISK_PCT;
  var currency = opts.currency || "USD";
  var targets = opts.targets || 3;
  if (targets < 1) targets = 1;
  if (targets > 3) targets = 3;

  if (direction !== "BUY" && direction !== "SELL") {
    return { ok: false, reason: "INVALID_DIRECTION" };
  }
  if (!isFinite(entry) || !isFinite(sl) || entry <= 0) {
    return { ok: false, reason: "INVALID_ENTRY_OR_SL" };
  }

  var riskDist = direction === "BUY" ? entry - sl : sl - entry;
  if (!(riskDist > 0)) {
    return { ok: false, reason: "INVALID_RISK_DISTANCE", detail: "SL must be beyond entry" };
  }

  var tp1 = direction === "BUY" ? entry + riskDist * 1.0 : entry - riskDist * 1.0;
  var tp2 = direction === "BUY" ? entry + riskDist * 2.0 : entry - riskDist * 2.0;
  var tp3 = direction === "BUY" ? entry + riskDist * 3.0 : entry - riskDist * 3.0;

  var rr1 = Math.abs(tp1 - entry) / riskDist;
  var rr2 = Math.abs(tp2 - entry) / riskDist;
  var rr3 = Math.abs(tp3 - entry) / riskDist;

  if (rr1 < MIN_RR) {
    return {
      ok: false,
      reason: "RR_BELOW_MINIMUM",
      rr1: rr1,
      minRequired: MIN_RR
    };
  }

  // Total risk is fixed; allocation splits the *position*, not the risk %
  var totalRiskAmount = equity * (riskPct / 100);
  var alloc = {
    tp1: targets >= 1 ? DEFAULT_ALLOC.tp1 : 0,
    tp2: targets >= 2 ? DEFAULT_ALLOC.tp2 : 0,
    tp3: targets >= 3 ? DEFAULT_ALLOC.tp3 : 0
  };
  var allocSum = alloc.tp1 + alloc.tp2 + alloc.tp3;
  if (allocSum <= 0) allocSum = 100;
  // Normalize if user selected fewer targets
  if (targets === 1) { alloc = { tp1: 100, tp2: 0, tp3: 0 }; allocSum = 100; }
  if (targets === 2) { alloc = { tp1: 50, tp2: 50, tp3: 0 }; allocSum = 100; }

  var riskTp1 = totalRiskAmount * (alloc.tp1 / allocSum);
  var riskTp2 = totalRiskAmount * (alloc.tp2 / allocSum);
  var riskTp3 = totalRiskAmount * (alloc.tp3 / allocSum);

  var rewardTp1 = riskTp1 * rr1;
  var rewardTp2 = riskTp2 * rr2;
  var rewardTp3 = riskTp3 * rr3;

  return {
    ok: true,
    hypothetical: true,
    direction: direction,
    entry: entry,
    sl: sl,
    riskDistance: riskDist,
    tp1: tp1,
    tp2: tp2,
    tp3: tp3,
    rr1: round4(rr1),
    rr2: round4(rr2),
    rr3: round4(rr3),
    equity: equity,
    currency: currency,
    riskPct: riskPct,
    totalRiskAmount: round2(totalRiskAmount),
    allocationPct: alloc,
    riskByTarget: {
      tp1: round2(riskTp1),
      tp2: round2(riskTp2),
      tp3: round2(riskTp3)
    },
    expectedReward: {
      tp1: round2(rewardTp1),
      tp2: round2(rewardTp2),
      tp3: round2(rewardTp3),
      totalIfAllHit: round2(rewardTp1 + rewardTp2 + rewardTp3)
    },
    volumeNote: "Volume calculation unavailable — instrument contract specifications required. Risk amounts are currency units of hypothetical equity only.",
    disclaimer: "All values are hypothetical. ApexEdge does not place trades."
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
function round4(n) {
  return Math.round(n * 10000) / 10000;
}

module.exports = {
  buildPlan: buildPlan,
  DEFAULT_RISK_PCT: DEFAULT_RISK_PCT,
  DEFAULT_ALLOC: DEFAULT_ALLOC,
  MIN_RR: MIN_RR
};
