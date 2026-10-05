/**
 * ApexEdge Signal Lock — anti-flip wrapper around Entry Engine
 * Holds a directional setup until invalidation or strong opposite confirmation.
 */
(function (global) {
  "use strict";

  var LOCKS = {};
  var CFG = {
    minHoldMs: 3 * 60 * 1000,
    maxHoldMs: 45 * 60 * 1000,
    flipScoreGap: 12,
    minFlipScore: 70,
    maintainScore: 48
  };

  function key(symbol, tf) {
    return String(symbol || "XAUUSD") + "|" + String(tf || "");
  }

  function isDirStatus(st) {
    st = String(st || "").toUpperCase();
    return st.indexOf("SIGNAL") >= 0 || st.indexOf("HIGH CONVICTION") >= 0 || st === "WATCH";
  }

  function invalidated(lock, price) {
    if (price == null || !isFinite(price) || !lock) return false;
    if (lock.bias === "BUY" && lock.sl != null && price <= lock.sl) return true;
    if (lock.bias === "SELL" && lock.sl != null && price >= lock.sl) return true;
    return false;
  }

  function applyLock(fresh, opts) {
    opts = opts || {};
    if (!fresh) return fresh;
    var symbol = opts.symbol || "XAUUSD";
    var tf = opts.timeframe || opts.tf || "";
    var k = key(symbol, tf);
    var now = Date.now();
    var price = null;
    if (opts.quote && opts.quote.price != null) price = Number(opts.quote.price);
    else if (fresh.entry != null) price = Number(fresh.entry);

    var prev = LOCKS[k] || null;
    if (prev && invalidated(prev, price)) {
      delete LOCKS[k];
      prev = null;
      fresh.lockState = "INVALIDATED";
      fresh.lockNote = "Prior setup hit stop / invalidation";
    }
    if (prev && now - prev.lockedAt > CFG.maxHoldMs) {
      delete LOCKS[k];
      prev = null;
    }

    var canLock =
      (fresh.bias === "BUY" || fresh.bias === "SELL") &&
      isDirStatus(fresh.status) &&
      (fresh.score || 0) >= 50;

    if (!prev) {
      if (canLock && String(fresh.status).toUpperCase().indexOf("WATCH") < 0) {
        LOCKS[k] = {
          bias: fresh.bias,
          status: fresh.status,
          score: fresh.score,
          entry: fresh.entry,
          sl: fresh.sl,
          tp1: fresh.tp1,
          tp2: fresh.tp2,
          rr: fresh.rr,
          strategy: fresh.strategy,
          model: fresh.model,
          lockedAt: now
        };
        fresh.lockState = "LOCKED";
        fresh.lockNote = "Setup locked — holds until SL or strong flip";
        if (fresh.confirms) fresh.confirms = fresh.confirms.concat(["LOCK ACTIVE"]);
        else fresh.confirms = ["LOCK ACTIVE"];
      } else {
        fresh.lockState = "OPEN";
        fresh.lockNote = "No hard lock";
      }
      return fresh;
    }

    var age = now - prev.lockedAt;
    var opposite =
      (fresh.bias === "BUY" || fresh.bias === "SELL") && fresh.bias !== prev.bias;
    var strongFlip =
      opposite &&
      isDirStatus(fresh.status) &&
      (fresh.score || 0) >= CFG.minFlipScore &&
      (fresh.score || 0) >= (prev.score || 0) + CFG.flipScoreGap &&
      age >= CFG.minHoldMs;

    if (strongFlip) {
      LOCKS[k] = {
        bias: fresh.bias,
        status: fresh.status,
        score: fresh.score,
        entry: fresh.entry,
        sl: fresh.sl,
        tp1: fresh.tp1,
        tp2: fresh.tp2,
        rr: fresh.rr,
        strategy: fresh.strategy,
        model: fresh.model,
        lockedAt: now
      };
      fresh.lockState = "FLIPPED";
      fresh.lockNote = "Lock flipped on strong opposite confirmation";
      return fresh;
    }

    /* Maintain lock */
    if (fresh.bias === prev.bias && (fresh.score || 0) >= (prev.score || 0)) {
      if (fresh.entry != null) prev.entry = fresh.entry;
      if (fresh.sl != null) prev.sl = fresh.sl;
      if (fresh.tp1 != null) prev.tp1 = fresh.tp1;
      if (fresh.tp2 != null) prev.tp2 = fresh.tp2;
      if (fresh.rr != null) prev.rr = fresh.rr;
      if (isDirStatus(fresh.status)) prev.status = fresh.status;
      prev.score = Math.max(prev.score || 0, fresh.score || 0);
    }

    fresh.bias = prev.bias;
    fresh.entry = prev.entry;
    fresh.sl = prev.sl;
    fresh.tp1 = prev.tp1;
    fresh.tp2 = prev.tp2;
    fresh.rr = prev.rr;
    if (prev.strategy) fresh.strategy = prev.strategy;
    if (prev.model) fresh.model = prev.model;

    if (!isDirStatus(fresh.status) || (fresh.score || 0) < CFG.maintainScore) {
      if (age < CFG.minHoldMs || (fresh.score || 0) >= CFG.maintainScore - 8) {
        fresh.status =
          String(prev.status).indexOf("SIGNAL") >= 0 || String(prev.status).indexOf("HIGH") >= 0
            ? prev.status
            : "SIGNAL READY";
        fresh.score = Math.max(fresh.score || 0, Math.min(prev.score || 0, 62));
      }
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
    };
    eng.__signalLocked = true;
  }

  wrap();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wrap);
  }
  setTimeout(wrap, 50);
  setTimeout(wrap, 500);
  setTimeout(wrap, 2000);

  global.ApexSignalLock = { applyLock: applyLock, wrap: wrap, config: CFG };
})(typeof window !== "undefined" ? window : this);
