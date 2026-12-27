/** Browser instrument list — synced with lib/universe.js */
window.APEX_SUPPORTED_SYMBOLS = [
  { symbol: "XAUUSD", name: "Gold", category: "metals", yahoo: "GC=F" },
  { symbol: "XAGUSD", name: "Silver", category: "metals", yahoo: "SI=F" },
  { symbol: "BTCUSD", name: "Bitcoin", category: "crypto", yahoo: "BTC-USD" },
  { symbol: "ETHUSD", name: "Ethereum", category: "crypto", yahoo: "ETH-USD" },
  { symbol: "SOLUSD", name: "Solana", category: "crypto", yahoo: "SOL-USD" },
  { symbol: "EURUSD", name: "EUR/USD", category: "forex", yahoo: "EURUSD=X" },
  { symbol: "GBPUSD", name: "GBP/USD", category: "forex", yahoo: "GBPUSD=X" },
  { symbol: "USDJPY", name: "USD/JPY", category: "forex", yahoo: "USDJPY=X" },
  { symbol: "AUDUSD", name: "AUD/USD", category: "forex", yahoo: "AUDUSD=X" },
  { symbol: "USDCAD", name: "USD/CAD", category: "forex", yahoo: "USDCAD=X" },
  { symbol: "USDCHF", name: "USD/CHF", category: "forex", yahoo: "USDCHF=X" },
  { symbol: "NZDUSD", name: "NZD/USD", category: "forex", yahoo: "NZDUSD=X" },
  { symbol: "NAS100", name: "Nasdaq 100", category: "indices", yahoo: "NQ=F" },
  { symbol: "US30", name: "Dow Jones", category: "indices", yahoo: "YM=F" },
  { symbol: "US500", name: "S&P 500", category: "indices", yahoo: "ES=F" },
  { symbol: "GER30", name: "DAX", category: "indices", yahoo: "^GDAXI" },
  { symbol: "UK100", name: "FTSE 100", category: "indices", yahoo: "^FTSE" },
  { symbol: "JPN225", name: "Nikkei 225", category: "indices", yahoo: "^N225" },
  { symbol: "USOIL", name: "WTI Crude", category: "energy", yahoo: "CL=F" },
  { symbol: "UKOIL", name: "Brent Crude", category: "energy", yahoo: "BZ=F" }
];
window.APEX_SYMBOL_IDS = window.APEX_SUPPORTED_SYMBOLS.map(function (s) {
  return s.symbol;
});
window.apexIsSupported = function (sym) {
  return window.APEX_SYMBOL_IDS.indexOf(String(sym || "").toUpperCase()) >= 0;
};
window.APEX_CATEGORIES = ["metals", "crypto", "forex", "indices", "energy"];
