/**
 * ApexEdge Signal Lock — stops flip-flop / disappearing setups
 * Locks BUY/SELL until SL hit, max hold, or strong opposite confirmation.
 */
(function (global) {
  "use strict";

  var STORAGE_KEY = "apexedge_pa_locks_v2";
  var LOCKS = {};
  var CFG = {
    minHoldMs: 8 * 60 * 1000,
    maxHoldMs: 90 * 60 * 1000,
    flipScoreGap: 15,
    minFlipScore: 78,
    maintainScore: 40,
    minLockScore: 58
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

  /** Match PA statuses: A+ SETUP, A SETUP, B SETUP, SIGNAL, WATCH, etc. */
  function isTradeStatus(st) {
    st = String(st || "").toUpperCase();
    if (!st || st.indexOf("NO TRADE") >= 0 || st.indexOf("NO DATA") >= 0) return false;
    if (st.indexOf("SETUP") >= 0) return true;
    if (st.indexOf("SIGNAL") >= 0) return true;
    if (st.indexOf("HIGH CONVICTION") >= 0) return true;
    if (st.indexOf("ENTRY") >= 0) return true;
    if (st.indexOf("WATCH") >= 0) return true;
    return false;
  }

  function isHardTradeStatus(st) {
    st = String(st || "").toUpperCase();
    if (st.indexOf("NO TRADE") >= 0) return false;
    if (st.indexOf("WATCH") >= 0) return false;
    return (
      st.indexOf("SETUP") >= 0 ||
      st.indexOf("SIGNAL") >= 0 ||
      st.indexOf("HIGH") >= 0 ||
      st.indexOf("ENTRY CONFIRMED") >= 0
    );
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

    if (prev && invalidated(prev, price)) {
      delete LOCKS[k];
      persist();
      prev = null;
      fresh.lockState = "INVALIDATED";
      fresh.lockNote = "Prior setup hit SL / invalidation — lock cleared";
    }
    if (prev && now - prev.lockedAt > CFG.maxHoldMs) {
      delete LOCKS[k];
      persist();
      prev = null;
    }

    var canLock =
      (fresh.bias === "BUY" || fresh.bias === "SELL") &&
      isHardTradeStatus(fresh.status) &&
      (fresh.score || 0) >= CFG.minLockScore &&
      fresh.entry != null &&
      fresh.sl != null;

    if (!prev) {
      if (canLock) {
        LOCKS[k] = snapshot(fresh);
        persist();
        fresh.lockState = "LOCKED";
        fresh.lockNote = "Setup locked — holds until SL or strong opposite";
        if (!fresh.confirms) fresh.confirms = [];
        if (fresh.confirms.indexOf("LOCK ACTIVE") < 0) fresh.confirms = fresh.confirms.concat(["LOCK ACTIVE"]);
        if (!fresh.why) fresh.why = [];
        if (fresh.why.indexOf("Signal locked (anti-flip)") < 0)
          fresh.why = ["Signal locked (anti-flip)"].concat(fresh.why);
      } else {
        fresh.lockState = "OPEN";
        fresh.lockNote = "No hard lock yet";
      }
      return fresh;
    }

    var age = now - prev.lockedAt;
    var opposite =
      (fresh.bias === "BUY" || fresh.bias === "SELL") && fresh.bias !== prev.bias;
    var strongFlip =
      opposite &&
      isHardTradeStatus(fresh.status) &&
      (fresh.score || 0) >= CFG.minFlipScore &&
      (fresh.score || 0) >= (prev.score || 0) + CFG.flipScoreGap &&
      age >= CFG.minHoldMs;

    if (strongFlip) {
      LOCKS[k] = snapshot(fresh);
      persist();
      fresh.lockState = "FLIPPED";
      fresh.lockNote = "Lock flipped on strong opposite confirmation";
      if (!fresh.confirms) fresh.confirms = [];
      if (fresh.confirms.indexOf("LOCK ACTIVE") < 0) fresh.confirms = fresh.confirms.concat(["LOCK ACTIVE"]);
      return fresh;
    }

    /* Keep locked levels stable — only improve score / keep same bias */
    if (fresh.bias === prev.bias && (fresh.score || 0) >= (prev.score || 0)) {
      prev.score = Math.max(prev.score || 0, fresh.score || 0);
      if (fresh.grade) prev.grade = fresh.grade;
      if (isHardTradeStatus(fresh.status)) prev.status = fresh.status;
    }

    /* Restore locked trade fields so UI does not go blank */
    fresh.bias = prev.bias;
    fresh.entry = prev.entry;
    fresh.sl = prev.sl;
    fresh.tp1 = prev.tp1;
    fresh.tp2 = prev.tp2;
    if (prev.tp3 != null) fresh.tp3 = prev.tp3;
    fresh.rr = prev.rr;
    if (prev.strategy) fresh.strategy = prev.strategy;
    if (prev.model) fresh.model = prev.model;
    if (prev.grade) fresh.grade = prev.grade;
    if (prev.invalidation) fresh.invalidation = prev.invalidation;
    if (prev.orderType) fresh.orderType = prev.orderType;
    if (prev.orderPrice != null) fresh.orderPrice = prev.orderPrice;
    if (prev.orderInstruction) fresh.orderInstruction = prev.orderInstruction;

    /* Never collapse a locked setup to NO TRADE / NEUTRAL mid-hold */
    if (!isTradeStatus(fresh.status) || (fresh.score || 0) < CFG.maintainScore) {
      fresh.status =
        prev.status && String(prev.status).toUpperCase().indexOf("NO TRADE") < 0
          ? prev.status
          : "B SETUP";
      fresh.score = Math.max(fresh.score || 0, Math.min(prev.score || 0, 68));
      if (fresh.bias === "NEUTRAL") fresh.bias = prev.bias;
    }

    if (!fresh.confirms) fresh.confirms = [];
    if (fresh.confirms.indexOf("LOCK ACTIVE") < 0) fresh.confirms = fresh.confirms.concat(["LOCK ACTIVE"]);
    if (!fresh.why) fresh.why = [];
    if (fresh.why.indexOf("Signal locked (anti-flip)") < 0) {
      fresh.why = ["Signal locked (anti-flip)"].concat(fresh.why);
    }
    fresh.lockState = "LOCKED";
    fresh.lockNote =
      "Locked " + prev.bias + " · " + Math.round(age / 1000) + "s · until SL or strong opposite";
    LOCKS[k] = prev;
    persist();
    return fresh;
  }

  function wrap() {
    var eng = global.ApexEntryEngine;
    if (!eng || eng.__signalLocked) return;
    if (typeof eng.analyze !== "function") return;
    var raw = eng.analyze;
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
