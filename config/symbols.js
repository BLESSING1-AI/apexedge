/** Central instrument scope — all Micro Intelligence markets */
window.APEX_SUPPORTED_SYMBOLS = [
  {
    symbol: "XAUUSD",
    name: "Gold",
    tv: "OANDA:XAUUSD",
    yahoo: "GC=F",
    coinbase: "PAXG-USD",
    twelve: "XAU/USD"
  },
  {
    symbol: "NAS100",
    name: "Nasdaq 100",
    tv: "CME_MINI:NQ1!",
    yahoo: "NQ=F",
    twelve: "NDX"
  },
  {
    symbol: "GER30",
    name: "DAX",
    tv: "XETR:DAX",
    yahoo: "^GDAXI",
    twelve: "GDAXI"
  },
  {
    symbol: "BTCUSD",
    name: "Bitcoin",
    tv: "COINBASE:BTCUSD",
    yahoo: "BTC-USD",
    coinbase: "BTC-USD",
    twelve: "BTC/USD"
  },
  {
    symbol: "US30",
    name: "Dow Jones",
    tv: "CME_MINI:YM1!",
    yahoo: "YM=F",
    twelve: "DJI"
  }
];
window.APEX_SYMBOL_IDS = window.APEX_SUPPORTED_SYMBOLS.map(function (s) {
  return s.symbol;
});
window.apexIsSupported = function (sym) {
  return window.APEX_SYMBOL_IDS.indexOf(sym) >= 0;
};
