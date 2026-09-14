/**
 * Live quotes
 * 1) Twelve Data if TWELVE_DATA_API_KEY is set (better gold/forex levels)
 * 2) Yahoo fallback (no key)
 *
 * Free Twelve Data: ~8 credits/min, 800/day — we batch quotes.
 * Vercel env: TWELVE_DATA_API_KEY
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

// Our symbol -> Twelve Data symbol
const TWELVE_MAP = {
  XAUUSD: "XAU/USD",
  NAS100: "NDX",
  US30: "DJI",
  GER30: "DAX",
  BTCUSD: "BTC/USD"
};

// Our symbol -> Yahoo symbol (fallback)
const YAHOO_MAP = {
  XAUUSD: "GC=F",
  NAS100: "^NDX",
  US30: "^DJI",
  GER30: "^GDAXI",
  BTCUSD: "BTC-USD"
};

function biasFromPct(pct) {
  if (pct <= -0.35) return "SELL";
  if (pct >= 0.35) return "BUY";
  if (pct < -0.1) return "SELL bias";
  if (pct > 0.1) return "BUY bias";
  return "NEUTRAL";
}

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
  return {
    ok: true,
    price: price,
    prevClose: prevClose,
    change: change,
    pct: pct,
    bias: biasFromPct(pct),
    feed: ySym,
    source: "yahoo"
  };
}

async function fetchTwelveBatch(apiKey) {
  const symbols = Object.values(TWELVE_MAP).join(",");
  const url =
    "https://api.twelvedata.com/quote?symbol=" +
    encodeURIComponent(symbols) +
    "&apikey=" +
    encodeURIComponent(apiKey);
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  const data = await r.json();
  if (!r.ok || (data && data.status === "error")) {
    throw new Error((data && data.message) || "Twelve Data error");
  }
  // Response is either a single object or a map symbol -> quote
  const byTd = {};
  if (data && data.symbol) {
    byTd[data.symbol] = data;
  } else if (data && typeof data === "object") {
    Object.keys(data).forEach(function (k) {
      byTd[k] = data[k];
    });
  }
  const out = {};
  Object.keys(TWELVE_MAP).forEach(function (our) {
    const tdSym = TWELVE_MAP[our];
    const q = byTd[tdSym] || byTd[tdSym.replace("/", "")] || null;
    if (!q || q.status === "error" || q.code) {
      out[our] = { ok: false, error: (q && q.message) || "no quote", source: "twelvedata" };
      return;
    }
    const price = parseFloat(q.close != null ? q.close : q.price);
    const prev = parseFloat(q.previous_close);
    const pct =
      q.percent_change != null
        ? parseFloat(q.percent_change)
        : prev
          ? ((price - prev) / prev) * 100
          : 0;
    const change = q.change != null ? parseFloat(q.change) : price - prev;
    out[our] = {
      ok: !isNaN(price),
      price: price,
      prevClose: prev,
      change: change,
      pct: pct,
      bias: biasFromPct(pct),
      feed: tdSym,
      source: "twelvedata"
    };
  });
  return out;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=20, stale-while-revalidate=40");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  const twelveKey = (process.env.TWELVE_DATA_API_KEY || process.env.TWELVEDATA_API_KEY || "").trim();

  try {
    if (twelveKey) {
      try {
        const quotes = await fetchTwelveBatch(twelveKey);
        // If too many failures, fall through to Yahoo for missing ones
        const missing = Object.keys(TWELVE_MAP).filter(function (s) {
          return !quotes[s] || !quotes[s].ok;
        });
        if (missing.length) {
          await Promise.all(
            missing.map(async function (sym) {
              try {
                quotes[sym] = await fetchYahoo(YAHOO_MAP[sym]);
              } catch (e) {
                quotes[sym] = { ok: false, error: e.message || "fetch failed" };
              }
            })
          );
        }
        return res.status(200).json({
          ok: true,
          at: new Date().toISOString(),
          provider: "twelvedata",
          quotes: quotes
        });
      } catch (e) {
        // fall back to full Yahoo
        console.warn("Twelve Data failed, Yahoo fallback:", e.message);
      }
    }

    const out = {};
    await Promise.all(
      Object.keys(YAHOO_MAP).map(async function (sym) {
        try {
          out[sym] = await fetchYahoo(YAHOO_MAP[sym]);
        } catch (e) {
          out[sym] = { ok: false, error: e.message || "fetch failed" };
        }
      })
    );
    return res.status(200).json({
      ok: true,
      at: new Date().toISOString(),
      provider: "yahoo",
      quotes: out
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
