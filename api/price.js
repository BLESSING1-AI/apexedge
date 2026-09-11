/**
 * ApexEdge - Secure Price Proxy
 * Batches multiple symbols into ONE Twelve Data call to stay under free-tier limit (8 credits/min)
 */

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Accept single symbol or comma-separated list
  const raw = (req.query.symbol || 'XAU/USD').toString();
  const requested = raw.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);

  const map = {
    'XAUUSD': 'XAU/USD',
    'XAU/USD': 'XAU/USD',
    'EURUSD': 'EUR/USD',
    'EUR/USD': 'EUR/USD',
    'GBPUSD': 'GBP/USD',
    'GBP/USD': 'GBP/USD',
    'USDJPY': 'USD/JPY',
    'USD/JPY': 'USD/JPY',
    'NAS100': 'QQQ',   // ETF proxy (NDX often unavailable on free tier)
    'NDX': 'QQQ',
    'QQQ': 'QQQ',
    'DXY': 'UUP'       // USD index ETF proxy
  };

  const tdSymbols = [...new Set(requested.map(s => map[s] || map[s.replace('/', '')] || s))];
  // Cap at 4 symbols per request to stay safe on free tier
  const batch = tdSymbols.slice(0, 4).join(',');

  const API_KEY = process.env.TWELVE_DATA_KEY || 'b5d30d0a077e47d09a5f1c85aa04ad4c';

  try {
    const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(batch)}&apikey=${API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();

    if (data.status === 'error' || data.code === 429 || data.code) {
      return res.status(data.code === 429 ? 429 : 400).json({
        error: data.message || 'Failed to fetch price',
        code: data.code
      });
    }

    // Twelve Data returns object keyed by symbol when multiple, or flat object for one
    const results = {};
    if (data.symbol) {
      // single symbol response
      results[data.symbol] = normalize(data);
    } else {
      for (const [sym, quote] of Object.entries(data)) {
        if (quote && (quote.close || quote.price)) {
          results[sym] = normalize(quote, sym);
        }
      }
    }

    res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=40');
    return res.status(200).json({ quotes: results, updatedAt: new Date().toISOString() });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

function normalize(q, symbol) {
  return {
    symbol: symbol || q.symbol,
    price: q.close || q.price,
    change: q.change,
    percent_change: q.percent_change,
    high: q.high,
    low: q.low,
    open: q.open,
    previous_close: q.previous_close,
    is_market_open: q.is_market_open,
    datetime: q.datetime
  };
}
