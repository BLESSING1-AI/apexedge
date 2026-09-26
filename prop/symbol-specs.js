/**
 * ApexEdge Symbol Specification layer — XAUUSD / BTCUSD only.
 * Specs are broker-dependent; defaults are editable CFD-style references.
 * Lot sizing MUST use these values — never assume fixed $/lot.
 */
(function (global) {
  var DEFAULTS = {
    XAUUSD: {
      symbol: "XAUUSD",
      name: "Gold",
      digits: 2,
      contractSize: 100, // ounces per lot (standard gold CFD/futures-style; editable)
      tickSize: 0.01,
      tickValuePerLot: 1.0, // $ per 0.01 move per 1.00 lot when contractSize=100 → $1
      minVolume: 0.01,
      maxVolume: 50,
      volumeStep: 0.01,
      quoteCurrency: "USD",
      point: 0.01
    },
    BTCUSD: {
      symbol: "BTCUSD",
      name: "Bitcoin",
      digits: 2,
      contractSize: 1, // 1 BTC per lot (common CFD style; editable)
      tickSize: 0.01,
      tickValuePerLot: 0.01, // $0.01 per 0.01 move per 1 lot when CS=1
      minVolume: 0.01,
      maxVolume: 10,
      volumeStep: 0.01,
      quoteCurrency: "USD",
      point: 0.01
    }
  };

  var KEY = "apexedge_symbol_specs_v1";
  var specs = {};

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
      specs = {
        XAUUSD: Object.assign({}, DEFAULTS.XAUUSD, raw.XAUUSD || {}),
        BTCUSD: Object.assign({}, DEFAULTS.BTCUSD, raw.BTCUSD || {})
      };
    } catch (e) {
      specs = {
        XAUUSD: Object.assign({}, DEFAULTS.XAUUSD),
        BTCUSD: Object.assign({}, DEFAULTS.BTCUSD)
      };
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(specs));
    } catch (e) {}
  }

  function get(symbol) {
    load();
    return specs[symbol] || null;
  }

  function set(symbol, patch) {
    load();
    if (!specs[symbol]) return null;
    specs[symbol] = Object.assign({}, specs[symbol], patch || {}, { symbol: symbol });
    save();
    return specs[symbol];
  }

  function reset(symbol) {
    load();
    if (symbol) {
      specs[symbol] = Object.assign({}, DEFAULTS[symbol]);
    } else {
      specs = {
        XAUUSD: Object.assign({}, DEFAULTS.XAUUSD),
        BTCUSD: Object.assign({}, DEFAULTS.BTCUSD)
      };
    }
    save();
  }

  /**
   * Monetary value of a 1.0 lot for a price move of `distance` (absolute).
   * Prefer tickValue * (distance/tickSize); fallback contractSize * distance.
   */
  function valuePerLot(symbol, distance) {
    var s = get(symbol);
    if (!s || distance == null || isNaN(distance)) return null;
    var dist = Math.abs(Number(distance));
    if (dist === 0) return 0;
    if (s.tickSize > 0 && s.tickValuePerLot != null) {
      return (dist / s.tickSize) * Number(s.tickValuePerLot);
    }
    return dist * Number(s.contractSize || 1);
  }

  load();
  global.ApexSymbolSpecs = {
    DEFAULTS: DEFAULTS,
    get: get,
    set: set,
    reset: reset,
    valuePerLot: valuePerLot,
    all: function () {
      load();
      return { XAUUSD: specs.XAUUSD, BTCUSD: specs.BTCUSD };
    }
  };
})(typeof window !== "undefined" ? window : global);
