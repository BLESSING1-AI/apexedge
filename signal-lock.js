/**
 * ApexEdge Signal Lock — freeze BUY/SELL and Entry/SL/TP numbers
 * Once locked, levels stay fixed until SL hit or strong opposite flip.
 */
(function (global) {
  "use strict";

  var STORAGE_KEY = "apexedge_pa_locks_v3";
  var LOCKS = {};
  var CFG = {
    minHoldMs: 20 * 60 * 1000, // 20 min before any flip allowed
    maxHoldMs: 4 * 60 * 60 * 1000, // 4 hours max lock
    flipScoreGap: 20,
    minFlipScore: 85,
    maintainScore: 30,
    minLockScore: 30 // lock earlier so numbers stop jumping
  };

  try {
    var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (saved && typeof saved === "object") LOCKS = saved;
  } catch (e) {
    LOCKS = {};
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(LOCKS));
    } catch (e) {}
  }

  function key(symbol, tf) {
    return String(symbol || "XAUUSD") + "|" + String(tf || "H1");
  }

  function isTradeBias(b) {
    b = String(b || "").toUpperCase();
    return b === "BUY" || b === "SELL";
  }

  function isNoTrade(st) {
    st = String(st || "").toUpperCase();
    return st.indexOf("NO TRADE") >= 0 || st.indexOf("NO DATA") >= 0;
  }

  function invalidated(lock, price) {
    if (price == null || !isFinite(price) || !lock) return false;
    if (lock.bias === "BUY" && lock.sl != null && price <= Number(lock.sl)) return true;
    if (lock.bias === "SELL" && lock.sl != null && price >= Number(lock.sl)) return true;
    return false;
  }

  function snapshot(fresh) {
    return {
      bias: fresh.bias,
      status: fresh.status,
      score: fresh.score,
      grade: fresh.grade,
      entry: fresh.entry,
      sl: fresh.sl,
      tp1: fresh.tp1,
      tp2: fresh.tp2,
      tp3: fresh.tp3,
      rr: fresh.rr,
      strategy: fresh.strategy,
      model: fresh.model,
      invalidation: fresh.invalidation,
      orderType: fresh.orderType,
      orderPrice: fresh.orderPrice,
      orderInstruction: fresh.orderInstruction,
      lockedAt: Date.now()
    };
  }

  function restore(fresh, prev) {
    // Force frozen numbers — never let live engine overwrite while locked
    fresh.bias = prev.bias;
    fresh.entry = prev.entry;
    fresh.sl = prev.sl;
    fresh.tp1 = prev.tp1;
    fresh.tp2 = prev.tp2;
    if (prev.tp3 != null) fresh.tp3 = prev.tp3;
    if (prev.rr != null) fresh.rr = prev.rr;
    if (prev.strategy) fresh.strategy = prev.strategy;
    if (prev.model) fresh.model = prev.model;
    if (prev.grade) fresh.grade = prev.grade;
    if (prev.invalidation) fresh.invalidation = prev.invalidation;
    if (prev.orderType) fresh.orderType = prev.orderType;
    if (prev.orderPrice != null) fresh.orderPrice = prev.orderPrice;
    if (prev.orderInstruction) fresh.orderInstruction = prev.orderInstruction;
    if (prev.status && !isNoTrade(prev.status)) fresh.status = prev.status;
    if (prev.score != null) fresh.score = Math.max(fresh.score || 0, prev.score || 0);
    if (!fresh.confirms) fresh.confirms = [];
    if (fresh.confirms.indexOf("LOCKED") < 0) fresh.confirms = ["LOCKED"].concat(fresh.confirms);
    if (!fresh.why) fresh.why = [];
    if (fresh.why.indexOf("Levels locked — not changing") < 0) {
      fresh.why = ["Levels locked — not changing"].concat(fresh.why);
    }
    fresh.lockState = "LOCKED";
    var age = Date.now() - (prev.lockedAt || Date.now());
    fresh.lockNote =
      "Locked " + prev.bias + " · Entry " + prev.entry + " · " + Math.round(age / 60000) + "m held";
    return fresh;
  }

  function applyLock(fresh, opts) {
    opts = opts || {};
    if (!fresh) return fresh;
    var symbol = opts.symbol || "XAUUSD";
    var tf = opts.timeframe || opts.tf || "H1";
    var k = key(symbol, tf);
    var now = Date.now();
    var price = null;
    if (opts.quote && opts.quote.price != null) price = Number(opts.quote.price);
    else if (fresh.entry != null) price = Number(fresh.entry);

    var prev = LOCKS[k] || null;

    // Clear if stop hit
    if (prev && invalidated(prev, price)) {
      delete LOCKS[k];
      persist();
      prev = null;
      fresh.lockState = "INVALIDATED";
      fresh.lockNote = "Stop hit — lock cleared";
    }
    // Clear if max age
    if (prev && now - prev.lockedAt > CFG.maxHoldMs) {
      delete LOCKS[k];
      persist();
      prev = null;
    }

    // Can start a lock with any directional setup that has levels
    var canLock =
      isTradeBias(fresh.bias) &&
      !isNoTrade(fresh.status) &&
      (fresh.score || 0) >= CFG.minLockScore &&
      fresh.entry != null &&
      fresh.sl != null;

    // Also lock pure BUY/SELL with levels even if status is soft
    if (
      !canLock &&
      isTradeBias(fresh.bias) &&
      fresh.entry != null &&
      fresh.sl != null &&
      (fresh.tp1 != null || fresh.tp2 != null)
    ) {
      canLock = true;
    }

    if (!prev) {
      if (canLock) {
        LOCKS[k] = snapshot(fresh);
        persist();
        return restore(fresh, LOCKS[k]);
      }
      fresh.lockState = "OPEN";
      fresh.lockNote = "Waiting for clear levels to lock";
      return fresh;
    }

    var age = now - prev.lockedAt;
    var opposite = isTradeBias(fresh.bias) && fresh.bias !== prev.bias;
    var strongFlip =
      opposite &&
      (fresh.score || 0) >= CFG.minFlipScore &&
      (fresh.score || 0) >= (prev.score || 0) + CFG.flipScoreGap &&
      age >= CFG.minHoldMs &&
      fresh.entry != null &&
      fresh.sl != null;

    if (strongFlip) {
      LOCKS[k] = snapshot(fresh);
      persist();
      fresh.lockState = "FLIPPED";
      fresh.lockNote = "Flipped after strong opposite confirmation";
      return restore(fresh, LOCKS[k]);
    }

    // ALWAYS restore locked numbers — this is the key anti-jump behavior
    return restore(fresh, prev);
  }

  function wrap() {
    var eng = global.ApexEntryEngine;
    if (!eng || eng.__signalLockedV3) return;
    if (typeof eng.analyze !== "function") return;
    // Avoid double-wrap: if already wrapped by v2, use analyzeRaw if present
    var raw = eng.analyzeRaw || eng.analyze;
    eng.analyzeRaw = function (opts) {
      return raw.call(eng, opts);
    };
    eng.analyze = function (opts) {
      var fresh = raw.call(eng, opts);
      return applyLock(fresh, opts || {});
    };
    eng.clearSignalLock = function (symbol, tf) {
      delete LOCKS[key(symbol, tf)];
      persist();
    };
    eng.__signalLockedV3 = true;
    eng.__signalLocked = true;
  }

  wrap();
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wrap);
    setTimeout(wrap, 50);
    setTimeout(wrap, 500);
    setTimeout(wrap, 2000);
  }

  global.ApexSignalLock = { applyLock: applyLock, wrap: wrap, config: CFG };
})(typeof window !== "undefined" ? window : this);
