/**
 * ApexEdge Entry Engine — adapter over Price Action Engine
 * Core decisions: structure · liquidity · displacement · FVG · confirmation
 * EMA/RSI/MACD are NOT used for signal generation.
 */
(function (global) {
  "use strict";

  function analyze(opts) {
    opts = opts || {};
    if (global.ApexPriceAction && typeof global.ApexPriceAction.analyze === "function") {
      return global.ApexPriceAction.analyze(opts);
    }
    return {
      regime: "UNCLEAR",
      bias: "NEUTRAL",
      strategy: "—",
      model: null,
      score: 0,
      grade: "NO TRADE",
      status: "NO DATA",
      momentum: "—",
      structure: "—",
      liquidity: "—",
      session: "—",
      news: opts.newsPhase || "NORMAL",
      entry: null,
      sl: null,
      tp1: null,
      tp2: null,
      tp3: null,
      rr: null,
      confirms: [],
      why: ["Price-action engine not loaded — include price-action-engine.js before entry-engine.js"],
      blockers: ["Load price-action-engine.js"],
      invalidation: null,
      atr: null,
      swingHigh: null,
      swingLow: null,
      fvg: null,
      pa: true,
      stages: {}
    };
  }

  global.ApexEntryEngine = {
    analyze: analyze,
    CFG: { minRR: 1.8, mode: "PRICE_ACTION" }
  };
})(typeof window !== "undefined" ? window : this);
