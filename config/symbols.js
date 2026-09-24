/** Central instrument scope — expand later by adding to SUPPORTED_SYMBOLS */
window.APEX_SUPPORTED_SYMBOLS = [
  { symbol: "XAUUSD", name: "Gold", tv: "OANDA:XAUUSD", coinbase: "XAU-USD", yahoo: "GC=F" },
  { symbol: "BTCUSD", name: "Bitcoin", tv: "COINBASE:BTCUSD", coinbase: "BTC-USD", yahoo: "BTC-USD" }
];
window.APEX_SYMBOL_IDS = window.APEX_SUPPORTED_SYMBOLS.map(function (s) { return s.symbol; });
window.apexIsSupported = function (sym) {
  return window.APEX_SYMBOL_IDS.indexOf(sym) >= 0;
};
