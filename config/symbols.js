/**
 * ApexEdge AETHER X — Supported instruments
 * SIGNAL GENERATION is restricted to XAUUSD and BTCUSD only.
 * Other symbols may appear for display but must never generate strategy signals.
 */
window.APEX_SUPPORTED_SYMBOLS = [
  {
    symbol: "XAUUSD",
    name: "Gold",
    primary: true,
    tv: "OANDA:XAUUSD",
    yahoo: "GC=F",
    coinbase: null,
    twelve: "XAU/USD",
    note: "Spot gold preferred. Yahoo GC=F is futures — basis differs."
  },
  {
    symbol: "BTCUSD",
    name: "Bitcoin",
    primary: false,
    tv: "COINBASE:BTCUSD",
    yahoo: "BTC-USD",
    coinbase: "BTC-USD",
    twelve: "BTC/USD",
    note: "Spot BTC via Coinbase preferred."
  }
];

/** Instruments allowed for autonomous signal generation */
window.APEX_SIGNAL_SYMBOLS = ["XAUUSD", "BTCUSD"];

window.APEX_SYMBOL_IDS = window.APEX_SUPPORTED_SYMBOLS.map(function (s) {
  return s.symbol;
});

window.apexIsSupported = function (sym) {
  return window.APEX_SYMBOL_IDS.indexOf(String(sym).toUpperCase()) >= 0;
};

window.apexIsSignalInstrument = function (sym) {
  return window.APEX_SIGNAL_SYMBOLS.indexOf(String(sym).toUpperCase()) >= 0;
};
