/**
 * Live quotes via Yahoo chart (no key required server-side)
 */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  const map = {
    XAUUSD: "GC=F",
    NAS100: "NQ=F",
    US30: "YM=F",
    GER30: "^GDAXI",
    BTCUSD: "BTC-USD"
  };

  try {
    const out = {};
    const symbols = Object.keys(map);
    await Promise.all(symbols.map(async (sym) => {
      const y = map[sym];
      const url = "https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(y) + "?interval=15m&range=2d";
      try {
        const r = await fetch(url, { headers: { "User-Agent": "ApexEdge/1.0" } });
        const data = await r.json();
        const result = data.chart && data.chart.result && data.chart.result[0];
        if (!result) {
          out[sym] = { ok: false, error: "no data" };
          return;
        }
        const meta = result.meta || {};
        const quotes = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
        const closes = (quotes.close || []).filter(function (c) { return c != null; });
        const price = meta.regularMarketPrice || closes[closes.length - 1];
        const prev = closes.length > 8 ? closes[closes.length - 9] : closes[0];
        const change = price && prev ? price - prev : 0;
        const pct = prev ? (change / prev) * 100 : 0;
        let up = 0, down = 0;
        for (var i = Math.max(1, closes.length - 8); i < closes.length; i++) {
          if (closes[i] > closes[i - 1]) up++;
          else if (closes[i] < closes[i - 1]) down++;
        }
        var bias = "NEUTRAL";
        if (up >= 5 && change > 0) bias = "BUY";
        else if (down >= 5 && change < 0) bias = "SELL";
        else if (change > 0 && up > down) bias = "BUY bias";
        else if (change < 0 && down > up) bias = "SELL bias";
        out[sym] = {
          ok: true,
          price: price,
          change: change,
          pct: pct,
          bias: bias,
          bars: closes.length,
          source: "yahoo"
        };
      } catch (e) {
        out[sym] = { ok: false, error: e.message || "fetch failed" };
      }
    }));
    return res.status(200).json({ ok: true, at: new Date().toISOString(), quotes: out });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
