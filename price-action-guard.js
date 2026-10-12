/**
 * After PA engine: if live price has already hit the proposed SL, kill the setup.
 * Prevents "stuck" BUY/SELL with dead levels after a stop is gone.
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
    } else if (opts.entryCandles && opts.entryCandles.length) {
      var last = opts.entryCandles[opts.entryCandles.length - 1];
      if (last && last.close != null) px = Number(last.close);
    }
    if (px == null) return result;

    var sl = Number(result.sl);
    var dead = (bias === "BUY" && px <= sl) || (bias === "SELL" && px >= sl);
    if (!dead) return result;

    result.bias = "NEUTRAL";
    result.status = "INVALIDATED";
    result.grade = "NO TRADE";
    result.entry = null;
    result.sl = null;
    result.tp1 = null;
    result.tp2 = null;
    result.tp3 = null;
    result.rr = null;
    result.invalidation =
      bias === "BUY"
        ? "Price already below stop — wait for new structure"
        : "Price already above stop — wait for new structure";
    result.lockState = "OPEN";
    result.lockNote = "Previous levels invalid — scanning for a new setup";
    result.why = [
      "INVALIDATED: live price through " + bias + " stop",
      "Price " + px.toFixed(2) + " vs SL " + sl.toFixed(2),
      "Wait for a new swing / confirmation"
    ].concat(result.why || []);
    result.confirms = ["Setup invalidated by price"];
    result.blockers = ["Stop already hit on this structure"];
    return result;
  }

  function wrapEngine(name) {
    var eng = global[name];
    if (!eng || typeof eng.analyze !== "function" || eng.__paGuarded) return;
    var raw = eng.analyze;
    eng.analyze = function (opts) {
      var r = raw.call(eng, opts || {});
      return guard(r, opts || {});
    };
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

  global.ApexPriceActionGuard = { guard: guard, wrap: boot };
})(typeof window !== "undefined" ? window : this);
