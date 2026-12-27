/** Browser instrument list */
window.APEX_SUPPORTED_SYMBOLS = [
  { symbol: "XAUUSD", name: "Gold", category: "metals" },
  { symbol: "XAGUSD", name: "Silver", category: "metals" },
  { symbol: "BTCUSD", name: "Bitcoin", category: "crypto" },
  { symbol: "ETHUSD", name: "Ethereum", category: "crypto" },
  { symbol: "SOLUSD", name: "Solana", category: "crypto" },
  { symbol: "EURUSD", name: "EUR/USD", category: "forex" },
  { symbol: "GBPUSD", name: "GBP/USD", category: "forex" },
  { symbol: "USDJPY", name: "USD/JPY", category: "forex" },
  { symbol: "AUDUSD", name: "AUD/USD", category: "forex" },
  { symbol: "USDCAD", name: "USD/CAD", category: "forex" },
  { symbol: "USDCHF", name: "USD/CHF", category: "forex" },
  { symbol: "NZDUSD", name: "NZD/USD", category: "forex" },
  { symbol: "NAS100", name: "Nasdaq 100", category: "indices" },
  { symbol: "US30", name: "Dow Jones", category: "indices" },
  { symbol: "US500", name: "S&P 500", category: "indices" },
  { symbol: "GER30", name: "DAX", category: "indices" },
  { symbol: "UK100", name: "FTSE 100", category: "indices" },
  { symbol: "JPN225", name: "Nikkei 225", category: "indices" },
  { symbol: "USOIL", name: "WTI Crude", category: "energy" },
  { symbol: "UKOIL", name: "Brent Crude", category: "energy" }
];
window.APEX_SYMBOL_IDS = window.APEX_SUPPORTED_SYMBOLS.map(function (s) { return s.symbol; });
window.apexIsSupported = function (sym) { return window.APEX_SYMBOL_IDS.indexOf(String(sym || "").toUpperCase()) >= 0; };
