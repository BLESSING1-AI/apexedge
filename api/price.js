/**
 * Live quotes (no API key).
 * NAS100 -> ^NDX (cash index, matches US100Cash)
 * US30   -> ^DJI
 * GER30  -> ^GDAXI
 * BTCUSD -> BTC-USD
 * XAUUSD -> GC=F (gold futures; free spot feeds are limited — level can differ from CFD, % direction matches)
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const MAP = {
  XAUUSD: "GC=F",
  NAS100: "^NDX",
  US30: "^DJI",
  GER30: "^GDAXI",
  BTCUSD: "BTC-USD"
};

async function fetchYahoo(ySym) {
  const url =
    "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(ySym) +
    "?interval=5m&range=1d&includePrePost=false";
  const r = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" }
  });
  if (!r.ok) throw new Error("Yahoo HTTP " + r.status);
  const data = await r.json();
  const result = data.chart && data.chart.result && data.chart.result[0];
  if (!result) throw new Error("no chart result");
  const meta = result.meta || {};
  const price = meta.regularMarketPrice;
  const prevClose =
    meta.previousClose != null
      ? meta.previousClose
      : meta.chartPreviousClose != null
        ? meta.chartPreviousClose
        : null;
  const change = price != null && prevClose != null ? price - prevClose : 0;
  const pct =
    meta.regularMarketChangePercent != null
      ? meta.regularMarketChangePercent
      : prevClose
        ? (change / prevClose) * 100
        : 0;
  var bias = "NEUTRAL";
  if (pct <= -0.35) bias = "SELL";
  else if (pct >= 0.35) bias = "BUY";
  else if (pct < -0.1) bias = "SELL bias";
  else if (pct > 0.1) bias = "BUY bias";
  return {
    ok: true,
    price: price,
    prevClose: prevClose,
    change: change,
    pct: pct,
    bias: bias,
    feed: ySym,
    source: "yahoo"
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
      Object.keys(MAP).map(async function (sym) {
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
