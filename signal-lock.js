/**
 * ApexEdge Signal Lock — freeze BUY/SELL and Entry/SL/TP numbers
 * Tracks TP1 / TP2 / SL hits against live price → journal + clear on SL
 */
(function (global) {
  "use strict";

  var STORAGE_KEY = "apexedge_pa_locks_v3";
  var LOCKS = {};
  var CFG = {
    minHoldMs: 20 * 60 * 1000,
    maxHoldMs: 4 * 60 * 60 * 1000,
    flipScoreGap: 20,
    minFlipScore: 85,
    maintainScore: 30,
    minLockScore: 30
  };
  var listeners = [];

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

  function emit(event, payload) {
    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i](event, payload);
      } catch (e) {}
    }
    try {
      if (typeof document !== "undefined") {
        document.dispatchEvent(
          new CustomEvent("apexedge-lock", { detail: { event: event, payload: payload } })
        );
      }
    } catch (e2) {}
  }

  function onEvent(fn) {
    if (typeof fn === "function") listeners.push(fn);
  }

  /** Check live price vs locked levels. Returns hit type or null. */
  function checkHits(lock, price) {
    if (price == null || !isFinite(price) || !lock) return null;
    var px = Number(price);
    var bias = lock.bias;

    // Stop first
    if (bias === "BUY" && lock.sl != null && px <= Number(lock.sl)) return "HIT_SL";
    if (bias === "SELL" && lock.sl != null && px >= Number(lock.sl)) return "HIT_SL";

    // TP2 (full target)
    if (bias === "BUY" && lock.tp2 != null && px >= Number(lock.tp2)) return "HIT_TP2";
    if (bias === "SELL" && lock.tp2 != null && px <= Number(lock.tp2)) return "HIT_TP2";

    // TP1
    if (bias === "BUY" && lock.tp1 != null && px >= Number(lock.tp1)) return "HIT_TP1";
    if (bias === "SELL" && lock.tp1 != null && px <= Number(lock.tp1)) return "HIT_TP1";

    return null;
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
      lockedAt: Date.now(),
      hitStatus: "OPEN", // OPEN | HIT_TP1 | HIT_TP2 | HIT_SL
      tp1Hit: false,
      tp2Hit: false,
      journaledTp1: false,
      journaledTp2: false,
      journaledSl: false
    };
  }

  function restore(fresh, prev) {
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
    if (prev.tp1Hit) {
      if (fresh.why.indexOf("1st TP hit") < 0) fresh.why = ["1st TP hit"].concat(fresh.why);
      if (fresh.confirms.indexOf("TP1 HIT") < 0) fresh.confirms = ["TP1 HIT"].concat(fresh.confirms);
    }
    fresh.lockState = prev.hitStatus === "HIT_TP1" ? "TP1_HIT" : "LOCKED";
    var age = Date.now() - (prev.lockedAt || Date.now());
    fresh.lockNote =
      "Locked " +
      prev.bias +
      " · Entry " +
      prev.entry +
      " · " +
      Math.round(age / 60000) +
      "m held" +
      (prev.tp1Hit ? " · 1st TP hit" : "");
    return fresh;
  }

  function processHits(k, prev, price, symbol, tf) {
    if (!prev || price == null) return prev;
    var hit = checkHits(prev, price);
    if (!hit) return prev;

    if (hit === "HIT_SL" && !prev.journaledSl) {
      prev.hitStatus = "HIT_SL";
      prev.closePrice = Number(price);
      prev.closedAt = Date.now();
      prev.journaledSl = true;
      persist();
      emit("HIT_SL", {
        symbol: symbol,
        tf: tf,
        lock: prev,
        price: Number(price),
        result: "SL",
        label: "SL hit"
      });
      delete LOCKS[k];
      persist();
      return null; // lock cleared → new setup allowed
    }

    if (hit === "HIT_TP1" && !prev.tp1Hit) {
      prev.tp1Hit = true;
      prev.hitStatus = "HIT_TP1";
      prev.tp1HitAt = Date.now();
      prev.tp1HitPrice = Number(price);
      if (!prev.journaledTp1) {
        prev.journaledTp1 = true;
        persist();
        emit("HIT_TP1", {
          symbol: symbol,
          tf: tf,
          lock: prev,
          price: Number(price),
          result: "TP1",
          label: "1st TP hit"
        });
      } else {
        persist();
      }
      return prev;
    }

    if (hit === "HIT_TP2" && !prev.tp2Hit) {
      prev.tp2Hit = true;
      prev.tp1Hit = true;
      prev.hitStatus = "HIT_TP2";
      prev.closePrice = Number(price);
      prev.closedAt = Date.now();
      if (!prev.journaledTp2) {
        prev.journaledTp2 = true;
        // also mark TP1 journaled if skipped
        if (!prev.journaledTp1) {
          prev.journaledTp1 = true;
          emit("HIT_TP1", {
            symbol: symbol,
            tf: tf,
            lock: Object.assign({}, prev),
            price: Number(prev.tp1),
            result: "TP1",
            label: "1st TP hit"
          });
        }
        persist();
        emit("HIT_TP2", {
          symbol: symbol,
          tf: tf,
          lock: prev,
          price: Number(price),
          result: "TP2",
          label: "2nd TP hit"
        });
      } else {
        persist();
      }
      // Full target reached — clear lock for a fresh setup
      delete LOCKS[k];
      persist();
      return null;
    }

    return prev;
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

    // Live hit detection
    if (prev && price != null) {
      prev = processHits(k, prev, price, symbol, tf);
      if (!prev) {
        fresh.lockState = "CLOSED";
        fresh.lockNote = "Level hit — ready for new setup";
        // Fall through so a new lock can form on this same tick if canLock
      }
    }

    // Max age
    if (prev && now - prev.lockedAt > CFG.maxHoldMs) {
      delete LOCKS[k];
      persist();
      prev = null;
    }

    var canLock =
      isTradeBias(fresh.bias) &&
      !isNoTrade(fresh.status) &&
      (fresh.score || 0) >= CFG.minLockScore &&
      fresh.entry != null &&
      fresh.sl != null;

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
        emit("LOCKED", { symbol: symbol, tf: tf, lock: LOCKS[k] });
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
      emit("FLIPPED", { symbol: symbol, tf: tf, lock: LOCKS[k] });
      return restore(fresh, LOCKS[k]);
    }

    return restore(fresh, prev);
  }

  function wrap() {
    var eng = global.ApexEntryEngine;
    if (!eng || eng.__signalLockedV3b) return;
    if (typeof eng.analyze !== "function") return;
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
    eng.__signalLockedV3b = true;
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

  global.ApexSignalLock = {
    applyLock: applyLock,
    wrap: wrap,
    config: CFG,
    onEvent: onEvent,
    getLocks: function () {
      return LOCKS;
    },
    checkHits: checkHits
  };
})(typeof window !== "undefined" ? window : this);
