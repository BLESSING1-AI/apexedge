/** Central instrument scope — XAUUSD + BTCUSD + WTIUSD. Spot feeds. No Yahoo. */
window.APEX_SUPPORTED_SYMBOLS = [
  {
    symbol: "XAUUSD",
    name: "Gold",
    tv: "OANDA:XAUUSD",
    /* Coinbase has no XAU-USD product; PAXG-USD is tokenized gold used as OHLC fallback */
    coinbase: "PAXG-USD",
    twelve: "XAU/USD"
  },
  {
    symbol: "BTCUSD",
    name: "Bitcoin",
    tv: "COINBASE:BTCUSD",
    coinbase: "BTC-USD",
    twelve: "BTC/USD"
  },
  {
    symbol: "WTIUSD",
    name: "WTI Crude Oil",
    tv: "TVC:USOIL",
    /* Coinbase oil is perpetual futures (non-US); spot OHLC via Twelve WTI/USD */
    coinbase: null,
    twelve: "WTI/USD"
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
  s.src='/prop/inject.js?v=3501';
  s.async=true;
  document.head.appendChild(s);
})();
