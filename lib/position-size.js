/**
 * Hypothetical position-size helper. Account currency ZAR supported.
 * Contract sizes are typical retail CFD defaults — confirm on the broker.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ApexPositionSize = factory();
})(typeof self !== "undefined" ? self : this, function () {
  var SPECS = {
    EURUSD: { pip: 0.0001, contract: 100000, quote: "USD", kind: "forex" },
    GBPUSD: { pip: 0.0001, contract: 100000, quote: "USD", kind: "forex" },
    AUDUSD: { pip: 0.0001, contract: 100000, quote: "USD", kind: "forex" },
    NZDUSD: { pip: 0.0001, contract: 100000, quote: "USD", kind: "forex" },
    USDZAR: { pip: 0.0001, contract: 100000, quote: "ZAR", kind: "forex" },
    USDJPY: { pip: 0.01, contract: 100000, quote: "JPY", kind: "forex" },
    USDCAD: { pip: 0.0001, contract: 100000, quote: "CAD", kind: "forex" },
    USDCHF: { pip: 0.0001, contract: 100000, quote: "CHF", kind: "forex" },
    XAUUSD: { pip: 0.01, contract: 100, quote: "USD", kind: "metals" },
    XAGUSD: { pip: 0.001, contract: 5000, quote: "USD", kind: "metals" },
    BTCUSD: { pip: 1, contract: 1, quote: "USD", kind: "crypto" },
    ETHUSD: { pip: 0.01, contract: 1, quote: "USD", kind: "crypto" },
    SOLUSD: { pip: 0.001, contract: 1, quote: "USD", kind: "crypto" },
    NAS100: { pip: 0.1, contract: 1, quote: "USD", kind: "indices" },
    US30: { pip: 0.1, contract: 1, quote: "USD", kind: "indices" },
    US500: { pip: 0.1, contract: 1, quote: "USD", kind: "indices" },
    GER30: { pip: 0.1, contract: 1, quote: "EUR", kind: "indices" },
    UK100: { pip: 0.1, contract: 1, quote: "GBP", kind: "indices" },
    JPN225: { pip: 1, contract: 1, quote: "JPY", kind: "indices" },
    USOIL: { pip: 0.01, contract: 100, quote: "USD", kind: "energy" },
    UKOIL: { pip: 0.01, contract: 100, quote: "USD", kind: "energy" }
  };

  function specFor(symbol) {
    return SPECS[String(symbol || "").toUpperCase()] || {
      pip: 0.0001,
      contract: 100000,
      quote: "USD",
      kind: "forex"
    };
  }

  function zarPerQuoteUnit(quote, fx) {
    fx = fx || {};
    var usdzar = Number(fx.USDZAR);
    if (!(usdzar > 0)) return { ok: false, reason: "USDZAR_UNAVAILABLE" };
    quote = String(quote || "USD").toUpperCase();
    if (quote === "ZAR") return { ok: true, rate: 1 };
    if (quote === "USD") return { ok: true, rate: usdzar };
    if (quote === "JPY") {
      var usdjpy = Number(fx.USDJPY);
      if (!(usdjpy > 0)) return { ok: false, reason: "USDJPY_UNAVAILABLE" };
      return { ok: true, rate: usdzar / usdjpy };
    }
    if (quote === "CAD") {
      var usdcad = Number(fx.USDCAD);
      if (!(usdcad > 0)) return { ok: false, reason: "USDCAD_UNAVAILABLE" };
      return { ok: true, rate: usdzar / usdcad };
    }
    if (quote === "CHF") {
      var usdchf = Number(fx.USDCHF);
      if (!(usdchf > 0)) return { ok: false, reason: "USDCHF_UNAVAILABLE" };
      return { ok: true, rate: usdzar / usdchf };
    }
    if (quote === "EUR") {
      var eurusd = Number(fx.EURUSD);
      if (!(eurusd > 0)) return { ok: false, reason: "EURUSD_UNAVAILABLE" };
      return { ok: true, rate: usdzar * eurusd };
    }
    if (quote === "GBP") {
      var gbpusd = Number(fx.GBPUSD);
      if (!(gbpusd > 0)) return { ok: false, reason: "GBPUSD_UNAVAILABLE" };
      return { ok: true, rate: usdzar * gbpusd };
    }
    return { ok: false, reason: "UNSUPPORTED_QUOTE" };
  }

  function round(n, d) {
    var p = Math.pow(10, d == null ? 2 : d);
    return Math.round(n * p) / p;
  }

  function calculate(opts) {
    opts = opts || {};
    var symbol = String(opts.symbol || "XAUUSD").toUpperCase();
    var spec = specFor(symbol);
    var balance = Number(opts.balance);
    var riskPct = Number(opts.riskPct);
    var entry = Number(opts.entry);
    var sl = Number(opts.sl);
    var tp = opts.tp == null || opts.tp === "" ? null : Number(opts.tp);
    if (!(balance > 0)) return { ok: false, reason: "INVALID_BALANCE" };
    if (!(riskPct > 0) || riskPct > 10) return { ok: false, reason: "INVALID_RISK_PCT" };
    if (!isFinite(entry) || !isFinite(sl) || entry <= 0 || sl <= 0) {
      return { ok: false, reason: "INVALID_ENTRY_OR_SL" };
    }
    var dist = Math.abs(entry - sl);
    if (!(dist > 0)) return { ok: false, reason: "INVALID_RISK_DISTANCE" };

    var fx = zarPerQuoteUnit(spec.quote, opts.fx || {});
    if (!fx.ok) return { ok: false, reason: fx.reason };

    var riskZar = balance * (riskPct / 100);
    var valuePerPriceUnitZar = spec.contract * fx.rate;
    var riskPerLotZar = dist * valuePerPriceUnitZar;
    if (!(riskPerLotZar > 0)) return { ok: false, reason: "INVALID_CONTRACT" };
    var lots = riskZar / riskPerLotZar;
    var units = lots * spec.contract;
    var pips = dist / spec.pip;
    var rewardDist = tp != null && isFinite(tp) ? Math.abs(tp - entry) : null;
    var rr = rewardDist != null ? rewardDist / dist : null;
    var rewardZar = rewardDist != null ? lots * rewardDist * valuePerPriceUnitZar : null;

    return {
      ok: true,
      symbol: symbol,
      spec: spec,
      balance: balance,
      riskPct: riskPct,
      riskZar: round(riskZar, 2),
      entry: entry,
      sl: sl,
      tp: tp,
      stopDistance: round(dist, spec.kind === "forex" ? 5 : spec.kind === "crypto" ? 4 : 3),
      stopPips: round(pips, spec.kind === "forex" ? 1 : 2),
      lots: round(lots, 4),
      units: round(units, spec.kind === "crypto" ? 6 : 2),
      rr: rr != null ? round(rr, 2) : null,
      rewardZar: rewardZar != null ? round(rewardZar, 2) : null,
      zarPerQuote: round(fx.rate, 6),
      note: "Typical CFD contract sizes. Confirm tick value on your broker. Educational only."
    };
  }

  return { SPECS: SPECS, specFor: specFor, calculate: calculate, zarPerQuoteUnit: zarPerQuoteUnit };
});
