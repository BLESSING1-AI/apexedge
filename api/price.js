/**
 * Live quotes cascade (best → fallback):
 * 1) Local XM / MT5 gateway (MT5_GATEWAY_URL + MT5_GATEWAY_KEY) when PC is on
 * 2) Twelve Data (TWELVE_DATA_API_KEY) — preferred public feed
 * 3) Yahoo Finance (no key)
 *
 * Vercel env:
 *   TWELVE_DATA_API_KEY
 *   MT5_GATEWAY_URL   e.g. https://your-vps-or-tunnel.example.com
 *   MT5_GATEWAY_KEY   shared secret for the gateway
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const SYMBOLS = ["XAUUSD", "NAS100", "US30", "GER30", "BTCUSD"];

// Twelve Data symbols (free tier covers forex/crypto well; indices may 404)
const TWELVE_MAP = {
  XAUUSD: "XAU/USD",
  NAS100: "NDX",
  US30: "DJI",
  GER30: "GDAXI",
  BTCUSD: "BTC/USD"
};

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

async function fetchTwelveOne(apiKey, our, tdSym) {
  const url =
    "https://api.twelvedata.com/quote?symbol=" +
    encodeURIComponent(tdSym) +
    "&apikey=" +
    encodeURIComponent(apiKey);
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  const data = await r.json();
  if (!r.ok || (data && data.status === "error") || data.code) {
    throw new Error((data && data.message) || "Twelve error");
  }
  const price = parseFloat(data.close != null ? data.close : data.price);
  if (isNaN(price)) throw new Error("bad price");
  // Reject obviously wrong index prints (e.g. DAX returning ~45)
  if (our === "GER30" && price < 5000) throw new Error("invalid DAX level");
  if (our === "NAS100" && price < 5000) throw new Error("invalid NDX level");
  if (our === "US30" && price < 10000) throw new Error("invalid DJI level");
  if (our === "XAUUSD" && (price < 1000 || price > 10000)) throw new Error("invalid gold");
  const prev = parseFloat(data.previous_close);
  const pct =
    data.percent_change != null
      ? parseFloat(data.percent_change)
      : prev
        ? ((price - prev) / prev) * 100
        : 0;
  const change = data.change != null ? parseFloat(data.change) : price - prev;
  return {
    ok: true,
    price: price,
    prevClose: prev,
    change: change,
    pct: pct,
    bias: biasFromPct(pct),
    feed: tdSym,
    source: "twelvedata"
  };
}

/** Optional: quotes from local MT5 gateway (XM on your PC). */
async function fetchMt5Gateway(baseUrl, key) {
  const url = baseUrl.replace(/\/+$/, "") + "/quotes";
  const r = await fetch(url, {
    headers: {
      Accept: "application/json",
      "X-API-Key": key,
      Authorization: "Bearer " + key
    },
    signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined
  });
  if (!r.ok) throw new Error("MT5 gateway HTTP " + r.status);
  const data = await r.json();
  const raw = data.quotes || data;
  const out = {};
  SYMBOLS.forEach(function (sym) {
    const q = raw[sym] || raw[sym.replace("USD", "")] || null;
    if (!q) {
      out[sym] = { ok: false, error: "missing", source: "mt5" };
      return;
    }
    const price = parseFloat(q.price != null ? q.price : q.bid != null ? q.bid : q.last);
    const pct = q.pct != null ? parseFloat(q.pct) : q.percent_change != null ? parseFloat(q.percent_change) : 0;
    const change = q.change != null ? parseFloat(q.change) : 0;
    out[sym] = {
      ok: !isNaN(price),
      price: price,
      prevClose: q.prevClose != null ? parseFloat(q.prevClose) : null,
      change: change,
      pct: pct,
      bias: biasFromPct(pct),
      feed: "MT5",
      source: "mt5"
    };
  });
  return out;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=30");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  const twelveKey = (process.env.TWELVE_DATA_API_KEY || process.env.TWELVEDATA_API_KEY || "").trim();
  const mt5Url = (process.env.MT5_GATEWAY_URL || "").trim();
  const mt5Key = (process.env.MT5_GATEWAY_KEY || "").trim();

  try {
    // 1) MT5 gateway (your XM terminal) when online
    if (mt5Url && mt5Key) {
      try {
        const quotes = await fetchMt5Gateway(mt5Url, mt5Key);
        const okCount = SYMBOLS.filter(function (s) {
          return quotes[s] && quotes[s].ok;
        }).length;
        if (okCount >= 2) {
          // fill gaps with Twelve / Yahoo below
          const missing = SYMBOLS.filter(function (s) {
            return !quotes[s] || !quotes[s].ok;
          });
          if (missing.length && twelveKey) {
            await Promise.all(
              missing.map(async function (sym) {
                try {
                  quotes[sym] = await fetchTwelveOne(twelveKey, sym, TWELVE_MAP[sym]);
                } catch (e) {
                  try {
                    quotes[sym] = await fetchYahoo(YAHOO_MAP[sym]);
                  } catch (e2) {
                    quotes[sym] = { ok: false, error: e2.message };
                  }
                }
              })
            );
          }
          return res.status(200).json({
            ok: true,
            at: new Date().toISOString(),
            provider: "mt5",
            quotes: quotes
          });
        }
      } catch (e) {
        console.warn("MT5 gateway offline:", e.message);
      }
    }

    // 2) Twelve Data preferred (per-symbol so one fail does not drop all)
    if (twelveKey) {
      const quotes = {};
      await Promise.all(
        SYMBOLS.map(async function (sym) {
          try {
            quotes[sym] = await fetchTwelveOne(twelveKey, sym, TWELVE_MAP[sym]);
          } catch (e) {
            try {
              quotes[sym] = await fetchYahoo(YAHOO_MAP[sym]);
            } catch (e2) {
              quotes[sym] = { ok: false, error: e2.message || "fetch failed" };
            }
          }
        })
      );
      const tdOk = SYMBOLS.filter(function (s) {
        return quotes[s] && quotes[s].source === "twelvedata";
      }).length;
      return res.status(200).json({
        ok: true,
        at: new Date().toISOString(),
        provider: tdOk ? "twelvedata" : "yahoo",
        quotes: quotes
      });
    }

    // 3) Yahoo only
    const out = {};
    await Promise.all(
      SYMBOLS.map(async function (sym) {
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
