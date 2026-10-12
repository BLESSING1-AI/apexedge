/**
 * After PA engine: if proposed SL already hit, offer ONE fixed continuation.
 * Levels are stored and reused — never rewritten on every price tick.
 */
(function (global) {
  "use strict";

  var STORE_KEY = "apexedge_cont_v1";

  function loadStore() {
    try {
      return JSON.parse(sessionStorage.getItem(STORE_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function saveStore(s) {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(s));
    } catch (e) {}
  }

  function atr14(candles) {
    if (!candles || candles.length < 15) return null;
    var sum = 0, n = 0;
    for (var i = candles.length - 14; i < candles.length; i++) {
      var c = candles[i], p = candles[i - 1];
      sum += Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
      n++;
    }
    return n ? sum / n : null;
  }

  function recentSwing(candles, side) {
    var slice = (candles || []).slice(-12);
    if (!slice.length) return null;
    var v = side === "high" ? -Infinity : Infinity;
    for (var i = 0; i < slice.length; i++) {
      if (side === "high") v = Math.max(v, Number(slice[i].high));
      else v = Math.min(v, Number(slice[i].low));
    }
    return isFinite(v) ? v : null;
  }

  function buildContinuation(oldBias, px, candles) {
    var a = atr14(candles) || px * 0.002;
    var isSell = oldBias === "BUY";
    var entry = px;
    var sl, tp1, tp2;
    if (isSell) {
      var sh = recentSwing(candles, "high");
      sl = sh != null ? Math.max(sh, entry + a * 0.45) : entry + a * 0.9;
      if (sl - entry > a * 1.35) sl = entry + a * 1.35;
      if (sl - entry < a * 0.35) sl = entry + a * 0.35;
      var risk = sl - entry;
      tp1 = entry - risk * 1.8;
      tp2 = entry - risk * 3.0;
    } else {
      var slw = recentSwing(candles, "low");
      sl = slw != null ? Math.min(slw, entry - a * 0.45) : entry - a * 0.9;
      if (entry - sl > a * 1.35) sl = entry - a * 1.35;
      if (entry - sl < a * 0.35) sl = entry - a * 0.35;
      var riskB = entry - sl;
      tp1 = entry + riskB * 1.8;
      tp2 = entry + riskB * 3.0;
    }
    var dir = isSell ? "SELL" : "BUY";
    var riskR = Math.abs(entry - sl) || 1;
    return {
      bias: dir,
      status: "B SETUP",
      grade: "B",
      score: 58,
      strategy: "BREAK CONTINUATION",
      model: "PA_GUARD",
      entry: Math.round(entry * 100) / 100,
      sl: Math.round(sl * 100) / 100,
      tp1: Math.round(tp1 * 100) / 100,
      tp2: Math.round(tp2 * 100) / 100,
      tp3: null,
      rr: Math.round((Math.abs(tp1 - entry) / riskR) * 100) / 100,
      confirms: ["Prior setup stop hit", "Continuation " + dir + " (fixed levels)"],
      why: [
        "Previous " + oldBias + " stop was hit",
        "Fixed " + dir + " continuation — levels will not drift",
        "Entry " + (Math.round(entry * 100) / 100) + " · SL " + (Math.round(sl * 100) / 100)
      ],
      invalidation: isSell
        ? "Above continuation stop " + (Math.round(sl * 100) / 100)
        : "Below continuation stop " + (Math.round(sl * 100) / 100),
      fixedAt: Date.now()
    };
  }

  function applyFixed(result, fixed) {
    result.bias = fixed.bias;
    result.status = fixed.status;
    result.grade = fixed.grade;
    result.score = Math.max(result.score || 0, fixed.score || 0);
    result.strategy = fixed.strategy;
    result.model = fixed.model;
    result.entry = fixed.entry;
    result.sl = fixed.sl;
    result.tp1 = fixed.tp1;
    result.tp2 = fixed.tp2;
    result.tp3 = fixed.tp3;
    result.rr = fixed.rr;
    result.confirms = fixed.confirms || [];
    result.why = (fixed.why || []).concat(result.why || []).slice(0, 10);
    result.blockers = [];
    result.invalidation = fixed.invalidation;
    result.lockState = "OPEN";
    result.lockNote = "Fixed continuation levels";
    result.orderInstruction =
      fixed.bias + " · Entry " + fixed.entry + " · SL " + fixed.sl + " (locked levels)";
    return result;
  }

  function guard(result, opts) {
    if (!result) return result;
    opts = opts || {};
    var symbol = opts.symbol || "XAUUSD";
    var tf = opts.timeframe || opts.tf || "H1";
    var sk = symbol + "|" + tf;
    var store = loadStore();

    // Already have a fixed continuation for this symbol/tf — reuse, never drift
    if (store[sk] && store[sk].entry != null && store[sk].sl != null) {
      var fixed = store[sk];
      var pxChk = null;
      if (opts.quote && opts.quote.price != null) pxChk = Number(opts.quote.price);
      // If fixed continuation itself is stopped, clear and let engine re-evaluate
      if (pxChk != null) {
        var deadFixed =
          (fixed.bias === "BUY" && pxChk <= Number(fixed.sl)) ||
          (fixed.bias === "SELL" && pxChk >= Number(fixed.sl));
        if (deadFixed) {
          delete store[sk];
          saveStore(store);
        } else {
          return applyFixed(result, fixed);
        }
      } else {
        return applyFixed(result, fixed);
      }
    }

    var bias = String(result.bias || "").toUpperCase();
    if (bias !== "BUY" && bias !== "SELL") return result;
    if (result.sl == null || result.entry == null) return result;

    var px = null;
    if (opts.quote && opts.quote.price != null && isFinite(Number(opts.quote.price))) {
      px = Number(opts.quote.price);
    }
    var candles = opts.entryCandles || opts.candles || [];
    if (px == null && candles.length) {
      var last = candles[candles.length - 1];
      if (last && last.close != null) px = Number(last.close);
    }
    if (px == null) return result;

    var sl = Number(result.sl);
    var dead = (bias === "BUY" && px <= sl) || (bias === "SELL" && px >= sl);
    if (!dead) return result;

    var cont = buildContinuation(bias, px, candles);
    store[sk] = cont;
    saveStore(store);
    return applyFixed(result, cont);
  }

  function wrapEngine(name) {
    var eng = global[name];
    if (!eng || typeof eng.analyze !== "function" || eng.__paGuardedV3) return;
    var raw = eng.analyzeRaw || eng.analyze;
    if (!eng.analyzeRaw) eng.analyzeRaw = raw;
    eng.analyze = function (opts) {
      var r = raw.call(eng, opts || {});
      return guard(r, opts || {});
    };
    eng.__paGuardedV3 = true;
    eng.__paGuardedV2 = true;
    eng.__paGuarded = true;
  }

  function boot() {
    wrapEngine("ApexPriceAction");
    wrapEngine("ApexEntryEngine");
  }

  boot();
  setTimeout(boot, 50);
  setTimeout(boot, 300);
  setTimeout(boot, 1000);

  global.ApexPriceActionGuard = {
    guard: guard,
    wrap: boot,
    clear: function () {
      try {
        sessionStorage.removeItem(STORE_KEY);
      } catch (e) {}
    }
  };
})(typeof window !== "undefined" ? window : this);
