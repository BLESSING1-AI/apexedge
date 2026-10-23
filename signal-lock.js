/**
 * ApexEdge Signal Lock v8 — HARD FREEZE
 * Once locked, Entry / SL / TP1 / TP2 / TP3 NEVER change until:
 *   SL hit | TP2 hit | user taps New setup
 * TP no longer drifts on every rescan.
 */
(function (global) {
  "use strict";

  var STORAGE_KEY = "apexedge_pa_locks_v8";
  var COOLDOWN_KEY = "apexedge_pa_cooldown_v6";
  var LOCKS = {};
  var COOLDOWNS = {};
  var CFG = {
    maxHoldMs: 8 * 60 * 60 * 1000,
    cooldownMs: 25 * 1000,
    minLockScore: 55,
    sameSetupTol: 2.5
  };
  var listeners = [];

  try {
    [
      "apexedge_pa_locks_v3",
      "apexedge_pa_locks_v4",
      "apexedge_pa_locks_v5",
      "apexedge_pa_locks_v6",
      "apexedge_pa_locks_v7",
      "apexedge_pa_cooldown_v1",
      "apexedge_pa_cooldown_v2",
      "apexedge_pa_cooldown_v3",
      "apexedge_pa_cooldown_v4",
      "apexedge_pa_cooldown_v5",
      "apexedge_pa_pause_until"
    ].forEach(function (k) {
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
    return (
      st.indexOf("NO TRADE") >= 0 ||
      st.indexOf("NO DATA") >= 0 ||
      st.indexOf("INVALIDATED") >= 0 ||
      st.indexOf("WATCH") >= 0
    );
  }

  function isStrongStatus(st) {
    st = String(st || "").toUpperCase();
    return (
      st.indexOf("A+") >= 0 ||
      st.indexOf("A SETUP") >= 0 ||
      st.indexOf("B SETUP") >= 0 ||
      st.indexOf("SETUP") >= 0
    );
  }

  function roundPx(v, symbol) {
    if (v == null || !isFinite(Number(v))) return null;
    var n = Number(v);
    var d = String(symbol || "").indexOf("BTC") >= 0 ? 1 : 2;
    var m = Math.pow(10, d);
    return Math.round(n * m) / m;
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

  /** Only block the exact same dead setup for a short window after SL */
  function isSameDeadSetup(k, fresh) {
    var c = COOLDOWNS[k];
    if (!c || !fresh) return false;
    if (c.reason !== "HIT_SL" && c.reason !== "HIT_TP2") return false;
    if (Date.now() >= c.until) return false;
    if (c.lastBias && fresh.bias !== c.lastBias) return false;
    if (c.lastEntry == null || fresh.entry == null) return false;
    var tol = CFG.sameSetupTol;
    if (String(k).indexOf("BTC") >= 0) tol = 80;
    var entrySame = Math.abs(Number(fresh.entry) - Number(c.lastEntry)) <= tol;
    var slSame =
      c.lastSl != null && fresh.sl != null
        ? Math.abs(Number(fresh.sl) - Number(c.lastSl)) <= tol
        : entrySame;
    return entrySame && slSame;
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

  function snapshot(fresh, symbol) {
    return {
      bias: fresh.bias,
      status: fresh.status,
      score: fresh.score,
      grade: fresh.grade,
      entry: roundPx(fresh.entry, symbol),
      sl: roundPx(fresh.sl, symbol),
      tp1: roundPx(fresh.tp1, symbol),
      tp2: roundPx(fresh.tp2, symbol),
      tp3: roundPx(fresh.tp3, symbol),
      rr: fresh.rr,
      strategy: fresh.strategy,
      model: fresh.model,
      invalidation: fresh.invalidation,
      orderType: fresh.orderType,
      orderPrice: roundPx(fresh.orderPrice, symbol),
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
    // Force frozen numbers — never let live analysis rewrite TP/Entry/SL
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
    if (fresh.why.indexOf("Levels locked — TP will not move") < 0) {
      fresh.why = ["Levels locked — TP will not move"].concat(fresh.why);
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
      " · E " +
      prev.entry +
      " · SL " +
      prev.sl +
      " · TP1 " +
      prev.tp1 +
      " · " +
      Math.round(age / 60000) +
      "m";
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

    // HARD FREEZE path: if locked, only check hits — never rewrite TP
    if (prev) {
      if (price != null || (candles && candles.length)) {
        prev = processHits(k, prev, price, symbol, tf, candles);
        if (!prev) {
          fresh.lockState = "CLOSED";
          fresh.lockNote = "Trade closed — next setup can lock";
          return fresh;
        }
      }
      if (now - prev.lockedAt > CFG.maxHoldMs) {
        startCooldown(k, prev, "EXPIRED");
        delete LOCKS[k];
        persist();
        prev = null;
      } else {
        return restore(fresh, prev);
      }
    }

    var cooling = inCooldown(k);
    var sameDead = isSameDeadSetup(k, fresh);

    var canLock =
      isTradeBias(fresh.bias) &&
      !isNoTrade(fresh.status) &&
      isStrongStatus(fresh.status) &&
      (fresh.score || 0) >= CFG.minLockScore &&
      fresh.entry != null &&
      fresh.sl != null &&
      (fresh.tp1 != null || fresh.tp2 != null);

    // If status text is weak but we have full levels + score, still allow lock
    if (
      !canLock &&
      isTradeBias(fresh.bias) &&
      fresh.entry != null &&
      fresh.sl != null &&
      fresh.tp1 != null &&
      (fresh.score || 0) >= CFG.minLockScore &&
      !isNoTrade(fresh.status)
    ) {
      canLock = true;
    }

    if (canLock && sameDead) {
      canLock = false;
      fresh.lockState = "COOLDOWN";
      fresh.lockNote = "Same setup just closed — wait a moment";
    }

    if (canLock && cooling && !sameDead) {
      // Short pause only — do not block forever
      canLock = false;
      fresh.lockState = "COOLDOWN";
      fresh.lockNote = "Brief pause after close";
    }

    if (canLock) {
      LOCKS[k] = snapshot(fresh, symbol);
      persist();
      emit("LOCKED", { symbol: symbol, tf: tf, lock: LOCKS[k] });
      return restore(fresh, LOCKS[k]);
    }

    if (!fresh.lockState) fresh.lockState = cooling ? "COOLDOWN" : "OPEN";
    if (!fresh.lockNote) {
      fresh.lockNote = cooling ? "After close — scanning" : "Waiting for setup to lock";
    }
    return fresh;
  }

  function clearLock(symbol, tf) {
    var k = key(symbol, tf);
    var prev = LOCKS[k];
    delete LOCKS[k];
    delete COOLDOWNS[k];
    persist();
    persistCooldown();
    emit("CLEARED", { symbol: symbol, tf: tf, lock: prev });
  }

  function clearAll() {
    LOCKS = {};
    COOLDOWNS = {};
    persist();
    persistCooldown();
    try {
      [
        "apexedge_pa_locks_v3",
        "apexedge_pa_locks_v4",
        "apexedge_pa_locks_v5",
        "apexedge_pa_locks_v6",
        "apexedge_pa_locks_v7",
        STORAGE_KEY,
        "apexedge_pa_cooldown_v1",
        "apexedge_pa_cooldown_v2",
        "apexedge_pa_cooldown_v3",
        "apexedge_pa_cooldown_v4",
        "apexedge_pa_cooldown_v5",
        COOLDOWN_KEY
      ].forEach(function (k) {
        localStorage.removeItem(k);
      });
      sessionStorage.removeItem("apexedge_cont_v1");
    } catch (e) {}
    emit("CLEARED_ALL", {});
  }

  function wrap() {
    var eng = global.ApexEntryEngine;
    if (!eng || eng.__signalLockedV8) return;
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
    eng.__signalLockedV8 = true;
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
