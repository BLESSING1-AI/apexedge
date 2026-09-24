/** Central instrument scope — XAUUSD + BTCUSD only. Spot feeds. No Yahoo. */
window.APEX_SUPPORTED_SYMBOLS = [
  { symbol: "XAUUSD", name: "Gold", tv: "OANDA:XAUUSD", coinbase: "XAU-USD" },
  { symbol: "BTCUSD", name: "Bitcoin", tv: "COINBASE:BTCUSD", coinbase: "BTC-USD" }
];
window.APEX_SYMBOL_IDS = window.APEX_SUPPORTED_SYMBOLS.map(function (s) { return s.symbol; });
window.apexIsSupported = function (sym) {
  return window.APEX_SYMBOL_IDS.indexOf(sym) >= 0;
};
