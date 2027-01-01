/** Browser instrument list — synced with lib/universe.js */
window.APEX_SUPPORTED_SYMBOLS = [
  { symbol: "XAUUSD", name: "Gold", category: "metals", digits: 2 },
  { symbol: "XAGUSD", name: "Silver", category: "metals", digits: 3 },
  { symbol: "BTCUSD", name: "Bitcoin", category: "crypto", digits: 1 },
  { symbol: "ETHUSD", name: "Ethereum", category: "crypto", digits: 2 },
  { symbol: "SOLUSD", name: "Solana", category: "crypto", digits: 3 },
  { symbol: "EURUSD", name: "EUR/USD", category: "forex", digits: 5 },
  { symbol: "GBPUSD", name: "GBP/USD", category: "forex", digits: 5 },
  { symbol: "USDJPY", name: "USD/JPY", category: "forex", digits: 3 },
  { symbol: "AUDUSD", name: "AUD/USD", category: "forex", digits: 5 },
  { symbol: "USDCAD", name: "USD/CAD", category: "forex", digits: 5 },
  { symbol: "USDCHF", name: "USD/CHF", category: "forex", digits: 5 },
  { symbol: "NZDUSD", name: "NZD/USD", category: "forex", digits: 5 },
  { symbol: "USDZAR", name: "USD/ZAR", category: "forex", digits: 4 },
  { symbol: "NAS100", name: "Nasdaq 100", category: "indices", digits: 1 },
  { symbol: "US30", name: "Dow Jones", category: "indices", digits: 1 },
  { symbol: "US500", name: "S&P 500", category: "indices", digits: 1 },
  { symbol: "GER30", name: "DAX", category: "indices", digits: 1 },
  { symbol: "UK100", name: "FTSE 100", category: "indices", digits: 1 },
  { symbol: "JPN225", name: "Nikkei 225", category: "indices", digits: 1 },
  { symbol: "USOIL", name: "WTI Crude", category: "energy", digits: 2 },
  { symbol: "UKOIL", name: "Brent Crude", category: "energy", digits: 2 }
];
window.APEX_SYMBOL_IDS = window.APEX_SUPPORTED_SYMBOLS.map(function (s) {
  return s.symbol;
});
window.apexIsSupported = function (sym) {
  return window.APEX_SYMBOL_IDS.indexOf(String(sym || "").toUpperCase()) >= 0;
};
window.APEX_CATEGORIES = ["metals", "crypto", "forex", "indices", "energy"];
