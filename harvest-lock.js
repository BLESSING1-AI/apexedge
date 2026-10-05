/**
 * ApexEdge Harvest Lock — holds BUY/SELL lean + legs mid-event
 */
(function (global) {
  "use strict";
  var LOCKS = {};
  var MAX_MS = 40 * 60 * 1000;

  function key(symbol, eventTs) {
    return String(symbol || "XAUUSD") + "|" + String(eventTs || 0);
  }

  function apply(plan) {
    if (!plan || plan.noEvent) {
      if (plan) {
        plan.lockState = "OPEN";
        plan.lockNote = "No event";
      }
      return plan;
    }
    var k = key(plan.symbol, plan.eventTs);
    var now = Date.now();
    var prev = LOCKS[k] || null;
    var soft = plan.soft || {};
    var dual = plan.dual;
    var impulse = plan.impulse;
    var price = plan.price != null ? Number(plan.price) : null;

    if (prev && now - prev.lockedAt > MAX_MS) {
      delete LOCKS[k];
      prev = null;
    }
    if (prev && price != null && isFinite(price) && prev.sl != null) {
      if (prev.lean === "BUY" && price <= prev.sl) {
        delete LOCKS[k];
        prev = null;
        plan.lockState = "INVALIDATED";
        plan.lockNote = "Stopped out — lock cleared";
      } else if (prev.lean === "SELL" && price >= prev.sl) {
        delete LOCKS[k];
        prev = null;
        plan.lockState = "INVALIDATED";
        plan.lockNote = "Stopped out — lock cleared";
      }
    }

    var lean = soft.direction === "BUY" || soft.direction === "SELL" ? soft.direction : null;
    var impulseDir = impulse && impulse.dir ? impulse.dir : null;
    var leg2 =
      dual && dual.leg2 && (dual.leg2.direction === "BUY" || dual.leg2.direction === "SELL")
        ? dual.leg2.direction
        : null;
    var active =
      plan.phase === "ARM" ||
      plan.phase === "ENTRY WINDOW" ||
      plan.phase === "FIRST IMPULSE" ||
      plan.phase === "SECOND RIDE WATCH" ||
      plan.phase === "POST HARVEST";

    if (!prev) {
      if ((lean || impulseDir) && active) {
        LOCKS[k] = {
          lean: lean || impulseDir,
          leg1: impulseDir || null,
          leg2: leg2,
          sl: soft.sl != null ? soft.sl : null,
          lockedAt: now
        };
        prev = LOCKS[k];
        plan.lockState = "LOCKED";
        plan.lockNote = "Harvest locked " + prev.lean;
      } else {
        plan.lockState = "OPEN";
        plan.lockNote = lean ? "Lean live — locks near release" : "Waiting for BUY/SELL";
        return plan;
      }
    } else {
      if (impulseDir && !prev.leg1) prev.leg1 = impulseDir;
      if (leg2 && !prev.leg2) prev.leg2 = leg2;
      if (lean && lean === prev.lean && soft.sl != null) prev.sl = soft.sl;
      plan.lockState = "LOCKED";
      plan.lockNote =
        "LOCKED " +
        prev.lean +
        (prev.leg1 ? " · L1 " + prev.leg1 : "") +
        (prev.leg2 ? " · L2 " + prev.leg2 : "") +
        " · " +
        Math.round((now - prev.lockedAt) / 1000) +
        "s";
    }

    if (prev.lean === "BUY" || prev.lean === "SELL") {
      soft.direction = prev.lean;
      soft.lean = prev.lean;
      soft.label =
        prev.lean === "BUY"
          ? plan.symbol === "XAUUSD"
            ? "BUY GOLD"
            : plan.symbol === "WTIUSD"
              ? "BUY OIL"
              : "BUY"
          : plan.symbol === "XAUUSD"
            ? "SELL GOLD"
            : plan.symbol === "WTIUSD"
              ? "SELL OIL"
              : "SELL";
      soft.status = "LOCKED FROM ANALYSIS";
    }
    plan.soft = soft;

    if (dual) {
      if (prev.leg1 === "BUY" || prev.leg1 === "SELL") {
        dual.leg1.direction = prev.leg1;
        dual.leg1.label = prev.leg1 === "BUY" ? "BUY the spike (LOCKED)" : "SELL the spike (LOCKED)";
      }
      if (prev.leg2 === "BUY" || prev.leg2 === "SELL") {
        dual.leg2.direction = prev.leg2;
        dual.leg2.label = prev.leg2 === "BUY" ? "BUY second ride (LOCKED)" : "SELL second ride (LOCKED)";
      }
      dual.lean = prev.lean;
      dual.headline = "LOCKED " + prev.lean + " · do not flip mid-trade";
      plan.dual = dual;
      if (plan.plans) {
        plan.plans.planA.direction = dual.leg1.direction;
        plan.plans.planB.direction = dual.leg2.direction;
      }
    }
    if (impulse && prev.leg1) {
      impulse.dir = prev.leg1;
      impulse.label = prev.leg1 === "BUY" ? "SPIKE UP (LOCKED)" : "SPIKE DOWN (LOCKED)";
      plan.impulse = impulse;
    }
    if (prev.lean) {
      plan.action = "LOCKED: " + soft.label + " · " + plan.phase;
    }
    LOCKS[k] = prev;
    return plan;
  }

  global.ApexHarvestLock = {
    apply: apply,
    clear: function (s, t) {
      delete LOCKS[key(s, t)];
    }
  };
})(typeof window !== "undefined" ? window : this);
