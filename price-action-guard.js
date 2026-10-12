/**
 * After PA engine: if proposed SL is already through price → INVALIDATE.
 * Does NOT invent weak continuation trades (that hurt quality).
 */
(function (global) {
  "use strict";

  function guard(result, opts) {
    if (!result) return result;
    opts = opts || {};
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

    result.bias = "NEUTRAL";
    result.status = "NO TRADE";
    result.grade = "NO TRADE";
    result.entry = null;
    result.sl = null;
    result.tp1 = null;
    result.tp2 = null;
    result.tp3 = null;
    result.rr = null;
    result.lockState = "OPEN";
    result.lockNote = "Prior levels invalid — waiting for a clean new setup";
    result.invalidation =
      bias === "BUY"
        ? "Price already through buy stop"
        : "Price already through sell stop";
    result.blockers = ["Stop already hit on this structure"];
    result.confirms = ["Invalidated — not trading"];
    result.why = [
      "INVALIDATED: live price through " + bias + " stop",
      "No auto-continuation — wait for structure + liquidity + displacement",
      "Quality over frequency"
    ].concat(result.why || []).slice(0, 8);
    result.orderInstruction = "No trade — wait for the next high-quality setup";
    return result;
  }

  function wrapEngine(name) {
    var eng = global[name];
    if (!eng || typeof eng.analyze !== "function" || eng.__paGuardedV4) return;
    var raw = eng.analyzeRaw || eng.analyze;
    if (!eng.analyzeRaw) eng.analyzeRaw = raw;
    eng.analyze = function (opts) {
      var r = raw.call(eng, opts || {});
      return guard(r, opts || {});
    };
    eng.__paGuardedV4 = true;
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
        sessionStorage.removeItem("apexedge_cont_v1");
      } catch (e) {}
    }
  };
})(typeof window !== "undefined" ? window : this);
