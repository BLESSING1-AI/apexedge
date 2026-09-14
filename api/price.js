/**
 * Live market quotes — Yahoo chart (server-side, no API key)
 * Browser UA required. Returns price + daily % like a quotes screen.
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const MAP = {
  XAUUSD: "GC=F",
  NAS100: "NQ=F",
  US30: "YM=F",
  GER30: "^GDAXI",
  BTCUSD: "BTC-USD"
};

async function fetchYahoo(ySym) {
  const url =
    "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(ySym) +
    "?interval=5m&range=1d&includePrePost=false";
  const r = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });
  if (!r.ok) throw new Error("Yahoo HTTP " + r.status);
  const data = await r.json();
  const result = data.chart && data.chart.result && data.chart.result[0];
  if (!result) throw new Error("no chart result");
  const meta = result.meta || {};
  const quotes = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
  const closes = (quotes.close || []).filter(function (c) {
    return c != null;
  });
  const price = meta.regularMarketPrice != null ? meta.regularMarketPrice : closes[closes.length - 1];
  const prevClose =
    meta.previousClose != null
      ? meta.previousClose
      : meta.chartPreviousClose != null
        ? meta.chartPreviousClose
        : closes.length > 1
          ? closes[0]
          : price;
  const change = price != null && prevClose != null ? price - prevClose : 0;
  const pct =
    meta.regularMarketChangePercent != null
      ? meta.regularMarketChangePercent
      : prevClose
        ? (change / prevClose) * 100
        : 0;
  let up = 0,
    down = 0;
  for (var i = Math.max(1, closes.length - 6); i < closes.length; i++) {
    if (closes[i] > closes[i - 1]) up++;
    else if (closes[i] < closes[i - 1]) down++;
  }
  var bias = "NEUTRAL";
  if (pct <= -0.35 && down >= up) bias = "SELL";
  else if (pct >= 0.35 && up >= down) bias = "BUY";
  else if (pct < -0.1) bias = "SELL bias";
  else if (pct > 0.1) bias = "BUY bias";
  return {
    ok: true,
    price: price,
    prevClose: prevClose,
    change: change,
    pct: pct,
    bias: bias,
    high: meta.regularMarketDayHigh || null,
    low: meta.regularMarketDayLow || null,
    source: "yahoo",
    symbol: ySym
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=30");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  try {
    const out = {};
    await Promise.all(
      Object.keys(MAP).map(async (sym) => {
        try {
          out[sym] = await fetchYahoo(MAP[sym]);
        } catch (e) {
          out[sym] = { ok: false, error: e.message || "fetch failed" };
        }
      })
    );
    return res.status(200).json({ ok: true, at: new Date().toISOString(), quotes: out });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
