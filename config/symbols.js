/** Central instrument scope — XAUUSD + BTCUSD only. Spot feeds. No Yahoo. */
window.APEX_SUPPORTED_SYMBOLS = [
  {
    symbol: "XAUUSD",
    name: "Gold",
    tv: "OANDA:XAUUSD",
    /* Coinbase has no XAU-USD product; PAXG-USD is tokenized gold used as OHLC fallback */
    coinbase: "PAXG-USD"
  },
  {
    symbol: "BTCUSD",
    name: "Bitcoin",
    tv: "COINBASE:BTCUSD",
    coinbase: "BTC-USD"
  }
];
window.APEX_SYMBOL_IDS = window.APEX_SUPPORTED_SYMBOLS.map(function (s) {
  return s.symbol;
});
window.apexIsSupported = function (sym) {
  return window.APEX_SYMBOL_IDS.indexOf(sym) >= 0;
};
/* Prop Firm boot — injects Prop tab + loads modules */
(function(){
  var s=document.createElement('script');
  s.src='/prop/inject.js?v=2901';
  s.async=true;
  document.head.appendChild(s);
})();
