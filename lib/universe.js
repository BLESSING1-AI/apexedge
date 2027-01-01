/**
 * ApexEdge tradable universe
 * Yahoo-first public feeds + optional Twelve/Coinbase.
 * Prices are reference — confirm on broker.
 */

var UNIVERSE = [
  // Metals
  { symbol: "XAUUSD", name: "Gold", category: "metals", yahoo: "GC=F", coinbase: "XAU-USD", twelve: "XAU/USD", digits: 2 },
  { symbol: "XAGUSD", name: "Silver", category: "metals", yahoo: "SI=F", twelve: "XAG/USD", digits: 3 },
  // Crypto
  { symbol: "BTCUSD", name: "Bitcoin", category: "crypto", yahoo: "BTC-USD", coinbase: "BTC-USD", twelve: "BTC/USD", digits: 1 },
  { symbol: "ETHUSD", name: "Ethereum", category: "crypto", yahoo: "ETH-USD", coinbase: "ETH-USD", twelve: "ETH/USD", digits: 2 },
  { symbol: "SOLUSD", name: "Solana", category: "crypto", yahoo: "SOL-USD", coinbase: "SOL-USD", twelve: "SOL/USD", digits: 3 },
  // Forex majors
  { symbol: "EURUSD", name: "EUR/USD", category: "forex", yahoo: "EURUSD=X", twelve: "EUR/USD", digits: 5 },
  { symbol: "GBPUSD", name: "GBP/USD", category: "forex", yahoo: "GBPUSD=X", twelve: "GBP/USD", digits: 5 },
  { symbol: "USDJPY", name: "USD/JPY", category: "forex", yahoo: "USDJPY=X", twelve: "USD/JPY", digits: 3 },
  { symbol: "AUDUSD", name: "AUD/USD", category: "forex", yahoo: "AUDUSD=X", twelve: "AUD/USD", digits: 5 },
  { symbol: "USDCAD", name: "USD/CAD", category: "forex", yahoo: "USDCAD=X", twelve: "USD/CAD", digits: 5 },
  { symbol: "USDCHF", name: "USD/CHF", category: "forex", yahoo: "USDCHF=X", twelve: "USD/CHF", digits: 5 },
  { symbol: "NZDUSD", name: "NZD/USD", category: "forex", yahoo: "NZDUSD=X", twelve: "NZD/USD", digits: 5 },
  { symbol: "USDZAR", name: "USD/ZAR", category: "forex", yahoo: "USDZAR=X", twelve: "USD/ZAR", digits: 4 },
  // Indices
  { symbol: "NAS100", name: "Nasdaq 100", category: "indices", yahoo: "NQ=F", twelve: "NDX", digits: 1 },
  { symbol: "US30", name: "Dow Jones", category: "indices", yahoo: "YM=F", twelve: "DJI", digits: 1 },
  { symbol: "US500", name: "S&P 500", category: "indices", yahoo: "ES=F", twelve: "SPX", digits: 1 },
  { symbol: "GER30", name: "DAX", category: "indices", yahoo: "^GDAXI", twelve: "GDAXI", digits: 1 },
  { symbol: "UK100", name: "FTSE 100", category: "indices", yahoo: "^FTSE", twelve: "UKX", digits: 1 },
  { symbol: "JPN225", name: "Nikkei 225", category: "indices", yahoo: "^N225", twelve: "NI225", digits: 1 },
  // Energy
  { symbol: "USOIL", name: "WTI Crude", category: "energy", yahoo: "CL=F", twelve: "WTI/USD", digits: 2 },
  { symbol: "UKOIL", name: "Brent Crude", category: "energy", yahoo: "BZ=F", twelve: "BRENT/USD", digits: 2 }
];

var BY_SYMBOL = {};
UNIVERSE.forEach(function (u) {
  BY_SYMBOL[u.symbol] = u;
});

function listSymbols() {
  return UNIVERSE.map(function (u) {
    return u.symbol;
  });
}

function get(symbol) {
  return BY_SYMBOL[String(symbol || "").toUpperCase()] || null;
}

function isSupported(symbol) {
  return !!get(symbol);
}

function yahooMap() {
  var m = {};
  UNIVERSE.forEach(function (u) {
    if (u.yahoo) m[u.symbol] = u.yahoo;
  });
  return m;
}

function categories() {
  var cats = {};
  UNIVERSE.forEach(function (u) {
    if (!cats[u.category]) cats[u.category] = [];
    cats[u.category].push(u);
  });
  return cats;
}

function plausible(sym, price) {
  if (price == null || !isFinite(price) || price <= 0) return false;
  var u = get(sym);
  if (!u) return price > 0;
  if (u.category === "forex") return price > 0.01 && price < 1000;
  if (sym === "XAUUSD") return price >= 1000 && price <= 10000;
  if (sym === "XAGUSD") return price >= 5 && price <= 200;
  if (sym === "BTCUSD") return price >= 1000 && price <= 1000000;
  if (u.category === "crypto") return price > 0.01 && price < 1000000;
  if (u.category === "indices") return price >= 100 && price <= 200000;
  if (u.category === "energy") return price >= 1 && price <= 500;
  if (sym === "USDZAR") return price >= 5 && price <= 40;
  return true;
}

module.exports = {
  UNIVERSE: UNIVERSE,
  BY_SYMBOL: BY_SYMBOL,
  listSymbols: listSymbols,
  get: get,
  isSupported: isSupported,
  yahooMap: yahooMap,
  categories: categories,
  plausible: plausible
};
