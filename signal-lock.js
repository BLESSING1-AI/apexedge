/**
 * ApexEdge Signal Lock v6 — HARD FREEZE
 * Once locked, Entry / SL / TP1 / TP2 NEVER change until:
 *  - SL hit, or
 *  - TP2 hit, or
 *  - user taps New setup
 * No live drifting. No pause that rewrites levels every tick.
 */
(function (global) {
  "use strict";

  var STORAGE_KEY = "apexedge_pa_locks_v6";
  var COOLDOWN_KEY = "apexedge_pa_cooldown_v4";
  var LOCKS = {};
  var COOLDOWNS = {};
  var CFG = {
    minHoldMs: 30 * 60 * 1000,
    maxHoldMs: 8 * 60 * 60 * 1000,
    cooldownMs: 45 * 1000,
    flipScoreGap: 25,
    minFlipScore: 85,
    minLockScore: 28,
    sameSetupTol: 0.8
  };
  var listeners = [];

  try {
    ["apexedge_pa_locks_v3", "apexedge_pa_locks_v4", "apexedge_pa_locks_v5",
      "apexedge_pa_cooldown_v1", "apexedge_pa_cooldown_v2", "apexedge_pa_cooldown_v3",
      "apexedge_pa_pause_until"].forEach(function (k) {
      localStorage.removeItem(k);
    });
  } catch (eWipe) {}

  try {
    var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (saved && typeof saved === "object") LOCKS = saved;
  } catch (e) {
    LOCKS = {};
  }
  try {
    var cd = JSON.parse(localStorage.getItem(COOLDOWN_KEY) || "{}");
    if (cd && typeof cd === "object") COOLDOWNS = cd;
  } catch (e2) {
    COOLDOWNS = {};
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(LOCKS));
    } catch (e) {}
  }

  function persistCooldown() {
    try {
      localStorage.setItem(COOLDOWN_KEY, JSON.stringify(COOLDOWNS));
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
    return st.indexOf("NO TRADE") >= 0 || st.indexOf("NO DATA") >= 0 || st.indexOf("INVALIDATED") >= 0;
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

  function startCooldown(k, lock, reason) {
    COOLDOWNS[k] = {
      until: Date.now() + CFG.cooldownMs,
      lastBias: lock && lock.bias,
      lastEntry: lock && lock.entry,
      lastSl: lock && lock.sl,
      reason: reason || "CLOSED"
    };
    persistCooldown();
  }

  function inCooldown(k) {
    var c = COOLDOWNS[k];
    if (!c) return false;
    if (Date.now() >= c.until) {
      delete COOLDOWNS[k];
      persistCooldown();
      return false;
    }
    return true;
  }

  function isSameDeadSetup(k, fresh) {
    var c = COOLDOWNS[k];
    if (!c || !fresh) return false;
    if (c.lastBias && fresh.bias !== c.lastBias) return false;
    if (c.lastEntry == null || fresh.entry == null) return false;
    var tol = CFG.sameSetupTol;
    if (String(k).indexOf("BTC") >= 0) tol = 40;
    return Math.abs(Number(fresh.entry) - Number(c.lastEntry)) <= tol;
  }

  function resolvePrice(opts) {
    if (opts && opts.quote && opts.quote.price != null && isFinite(Number(opts.quote.price))) {
      return Number(opts.quote.price);
    }
    var candles = (opts && (opts.entryCandles || opts.candles)) || [];
    if (candles.length) {
      var last = candles[candles.length - 1];
      if (last && last.close != null) return Number(last.close);
    }
    return null;
  }

  function checkHits(lock, price, candles) {
    if (!lock) return null;
    var bias = lock.bias;
    var px = price != null && isFinite(price) ? Number(price) : null;
    var hi = px;
    var lo = px;
    if (candles && candles.length) {
      var slice = candles.slice(-5);
      for (var i = 0; i < slice.length; i++) {
        if (slice[i].high != null) hi = hi == null ? Number(slice[i].high) : Math.max(hi, Number(slice[i].high));
        if (slice[i].low != null) lo = lo == null ? Number(slice[i].low) : Math.min(lo, Number(slice[i].low));
      }
      var last = candles[candles.length - 1];
      if (px == null && last && last.close != null) px = Number(last.close);
    }
    if (px == null && hi == null && lo == null) return null;

    if (bias === "BUY" && lock.sl != null) {
      var slB = Number(lock.sl);
      if ((lo != null && lo <= slB) || (px != null && px <= slB)) return "HIT_SL";
    }
    if (bias === "SELL" && lock.sl != null) {
      var slS = Number(lock.sl);
      if ((hi != null && hi >= slS) || (px != null && px >= slS)) return "HIT_SL";
    }
    if (bias === "BUY" && lock.tp2 != null) {
      var t2b = Number(lock.tp2);
      if ((hi != null && hi >= t2b) || (px != null && px >= t2b)) return "HIT_TP2";
    }
    if (bias === "SELL" && lock.tp2 != null) {
      var t2s = Number(lock.tp2);
      if ((lo != null && lo <= t2s) || (px != null && px <= t2s)) return "HIT_TP2";
    }
    if (bias === "BUY" && lock.tp1 != null) {
      var t1b = Number(lock.tp1);
      if ((hi != null && hi >= t1b) || (px != null && px >= t1b)) return "HIT_TP1";
    }
    if (bias === "SELL" && lock.tp1 != null) {
      var t1s = Number(lock.tp1);
      if ((lo != null && lo <= t1s) || (px != null && px <= t1s)) return "HIT_TP1";
    }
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
      hitStatus: "OPEN",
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
      "LOCKED " +
      prev.bias +
      " · Entry " +
      prev.entry +
      " · SL " +
      prev.sl +
      " · " +
      Math.round(age / 60000) +
      "m" +
      (prev.tp1Hit ? " · TP1 hit" : "");
    return fresh;
  }

  function processHits(k, prev, price, symbol, tf, candles) {
    if (!prev) return prev;
    var hit = checkHits(prev, price, candles);
    if (!hit) return prev;

    if (hit === "HIT_SL") {
      if (!prev.journaledSl) {
        prev.hitStatus = "HIT_SL";
        prev.closePrice = price != null ? Number(price) : Number(prev.sl);
        prev.closedAt = Date.now();
        prev.journaledSl = true;
        emit("HIT_SL", {
          symbol: symbol,
          tf: tf,
          lock: Object.assign({}, prev),
          price: prev.closePrice,
          result: "SL",
          label: "SL hit"
        });
      }
      delete LOCKS[k];
      persist();
      startCooldown(k, prev, "HIT_SL");
      return null;
    }

    if (hit === "HIT_TP1" && !prev.tp1Hit) {
      prev.tp1Hit = true;
      prev.hitStatus = "HIT_TP1";
      prev.tp1HitAt = Date.now();
      prev.tp1HitPrice = price != null ? Number(price) : Number(prev.tp1);
      if (!prev.journaledTp1) {
        prev.journaledTp1 = true;
        emit("HIT_TP1", {
          symbol: symbol,
          tf: tf,
          lock: Object.assign({}, prev),
          price: prev.tp1HitPrice,
          result: "TP1",
          label: "1st TP hit"
        });
      }
      LOCKS[k] = prev;
      persist();
      return prev;
    }

    if (hit === "HIT_TP2") {
      if (!prev.journaledTp2) {
        prev.tp2Hit = true;
        prev.tp1Hit = true;
        prev.hitStatus = "HIT_TP2";
        prev.closePrice = price != null ? Number(price) : Number(prev.tp2);
        prev.closedAt = Date.now();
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
        prev.journaledTp2 = true;
        emit("HIT_TP2", {
          symbol: symbol,
          tf: tf,
          lock: Object.assign({}, prev),
          price: prev.closePrice,
          result: "TP2",
          label: "2nd TP hit"
        });
      }
      delete LOCKS[k];
      persist();
      startCooldown(k, prev, "HIT_TP2");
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
    var candles = opts.entryCandles || opts.candles || [];
    var price = resolvePrice(opts);

    var prev = LOCKS[k] || null;

    if (prev && (prev.hitStatus === "HIT_SL" || prev.hitStatus === "HIT_TP2" || prev.journaledSl)) {
      delete LOCKS[k];
      persist();
      if (!COOLDOWNS[k]) startCooldown(k, prev, prev.hitStatus || "CLOSED");
      prev = null;
    }

    // Hit detection only — never rewrite locked levels
    if (prev && (price != null || (candles && candles.length))) {
      prev = processHits(k, prev, price, symbol, tf, candles);
      if (!prev) {
        // Closed — allow next valid setup to lock (after short cooldown)
        fresh.lockState = "CLOSED";
        fresh.lockNote = "Trade closed — next valid setup will lock";
        if (isTradeBias(fresh.bias) && fresh.entry != null && fresh.sl != null && !isSameDeadSetup(k, fresh) && !inCooldown(k)) {
          LOCKS[k] = snapshot(fresh);
          persist();
          emit("LOCKED", { symbol: symbol, tf: tf, lock: LOCKS[k] });
          return restore(fresh, LOCKS[k]);
        }
        return fresh;
      }
    }

    if (prev && now - prev.lockedAt > CFG.maxHoldMs) {
      startCooldown(k, prev, "EXPIRED");
      delete LOCKS[k];
      persist();
      prev = null;
    }

    // HARD FREEZE — return locked numbers, ignore fresh entry/sl/tp
    if (prev) {
      return restore(fresh, prev);
    }

    var cooling = inCooldown(k);
    var sameDead = isSameDeadSetup(k, fresh);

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

    if (canLock && sameDead) {
      canLock = false;
      fresh.lockState = "COOLDOWN";
      fresh.lockNote = "Waiting for a different structure after close";
    }

    if (canLock && cooling) {
      canLock = false;
      fresh.lockState = "COOLDOWN";
      fresh.lockNote = "Brief pause after close";
    }

    if (canLock) {
      LOCKS[k] = snapshot(fresh);
      persist();
      emit("LOCKED", { symbol: symbol, tf: tf, lock: LOCKS[k] });
      return restore(fresh, LOCKS[k]);
    }

    if (!fresh.lockState) fresh.lockState = cooling ? "COOLDOWN" : "OPEN";
    if (!fresh.lockNote) {
      fresh.lockNote = cooling ? "After close — scanning" : "Waiting for levels to lock";
    }
    return fresh;
  }

  function clearLock(symbol, tf) {
    var k = key(symbol, tf);
    var prev = LOCKS[k];
    delete LOCKS[k];
    persist();
    if (prev) startCooldown(k, prev, "MANUAL_CLEAR");
    emit("CLEARED", { symbol: symbol, tf: tf, lock: prev });
  }

  function clearAll() {
    Object.keys(LOCKS).forEach(function (k) {
      if (LOCKS[k]) startCooldown(k, LOCKS[k], "CLEAR_ALL");
      delete LOCKS[k];
    });
    persist();
    try {
      localStorage.removeItem("apexedge_pa_locks_v3");
      localStorage.removeItem("apexedge_pa_locks_v4");
      localStorage.removeItem("apexedge_pa_locks_v5");
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem("apexedge_pa_pause_until");
      sessionStorage.removeItem("apexedge_cont_v1");
    } catch (e) {}
    emit("CLEARED_ALL", {});
  }

  function wrap() {
    var eng = global.ApexEntryEngine;
    if (!eng || eng.__signalLockedV6) return;
    if (typeof eng.analyze !== "function") return;
    var raw = eng.analyzeRaw || eng.analyze;
    eng.analyzeRaw = function (opts) {
      return raw.call(eng, opts);
    };
    eng.analyze = function (opts) {
      var fresh = raw.call(eng, opts);
      return applyLock(fresh, opts || {});
    };
    eng.clearSignalLock = clearLock;
    eng.__signalLockedV6 = true;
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
    clearLock: clearLock,
    clearAll: clearAll,
    pauseLocking: function () {},
    isPaused: function () {
      return false;
    },
    checkHits: checkHits
  };
})(typeof window !== "undefined" ? window : this);
