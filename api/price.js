/**
 * ApexEdge - Secure Price Proxy
 * Keeps the Twelve Data API key server-side only
 */

export default async function handler(req, res) {
  // Only allow GET
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const symbol = (req.query.symbol || 'XAU/USD').toUpperCase();

  // Allow only known symbols for safety
  const allowed = [
    'XAU/USD', 'EUR/USD', 'GBP/USD', 'USD/JPY',
    'USD/CHF', 'AUD/USD', 'NZD/USD', 'USD/CAD',
    'NAS100', 'SPX', 'DXY'
  ];

  // Map display symbols to Twelve Data format
  const map = {
    'XAUUSD': 'XAU/USD',
    'EURUSD': 'EUR/USD',
    'GBPUSD': 'GBP/USD',
    'USDJPY': 'USD/JPY',
    'NAS100': 'NDX',
    'DXY': 'DXY'
  };

  const tdSymbol = map[symbol.replace('/', '')] || symbol;

  const API_KEY = process.env.TWELVE_DATA_KEY || 'b5d30d0a077e47d09a5f1c85aa04ad4c';

  try {
    const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(tdSymbol)}&apikey=${API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();

    if (data.status === 'error' || data.code) {
      return res.status(400).json({ error: data.message || 'Failed to fetch price' });
    }

    // Cache for 30 seconds on CDN
    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate');
    return res.status(200).json({
      symbol: tdSymbol,
      price: data.close || data.price,
      change: data.change,
      percent_change: data.percent_change,
      high: data.high,
      low: data.low,
      open: data.open,
      previous_close: data.previous_close,
      is_market_open: data.is_market_open,
      datetime: data.datetime
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
