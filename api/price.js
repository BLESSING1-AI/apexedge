/**
 * Live quotes (Yahoo removed):
 * 1) MT5 gateway when PC/tunnel is online
 * 2) Twelve Data only (TWELVE_DATA_API_KEY)
 *
 * Vercel env: TWELVE_DATA_API_KEY, MT5_GATEWAY_URL, MT5_GATEWAY_KEY
 */
const SYMBOLS = ["XAUUSD", "NAS100", "US30", "GER30", "BTCUSD"];

const TWELVE_MAP = {
  XAUUSD: "XAU/USD",
  NAS100: "NDX",
  US30: "DJI",
  GER30: "GDAXI",
  BTCUSD: "BTC/USD"
};

function biasFromPct(pct) {
  if (pct <= -0.35) return "SELL";
  if (pct >= 0.35) return "BUY";
  if (pct < -0.1) return "SELL bias";
  if (pct > 0.1) return "BUY bias";
  return "NEUTRAL";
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

async function fetchMt5Gateway(baseUrl, key) {
  const url = baseUrl.replace(/\/+$/, "") + "/quotes";
  const controller = new AbortController();
  const timer = setTimeout(function () {
    controller.abort();
  }, 5000);
  try {
    const r = await fetch(url, {
      headers: {
        Accept: "application/json",
        "X-API-Key": key,
        Authorization: "Bearer " + key
      },
      signal: controller.signal
    });
    if (!r.ok) throw new Error("MT5 gateway HTTP " + r.status);
    const data = await r.json();
    const raw = data.quotes || data;
    const out = {};
    SYMBOLS.forEach(function (sym) {
      const q = raw[sym] || null;
      if (!q) {
        out[sym] = { ok: false, error: "missing", source: "mt5" };
        return;
      }
      const price = parseFloat(
        q.price != null ? q.price : q.bid != null ? q.bid : q.last
      );
      const pct =
        q.pct != null
          ? parseFloat(q.pct)
          : q.percent_change != null
            ? parseFloat(q.percent_change)
            : 0;
      const change = q.change != null ? parseFloat(q.change) : 0;
      out[sym] = {
        ok: !isNaN(price),
        price: price,
        prevClose: q.prevClose != null ? parseFloat(q.prevClose) : null,
        change: change,
        pct: pct,
        bias: biasFromPct(pct),
        feed: q.feed || "MT5",
        source: "mt5"
      };
    });
    return out;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=30");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  const twelveKey = (
    process.env.TWELVE_DATA_API_KEY ||
    process.env.TWELVEDATA_API_KEY ||
    ""
  ).trim();
  const mt5Url = (process.env.MT5_GATEWAY_URL || "").trim();
  const mt5Key = (process.env.MT5_GATEWAY_KEY || "").trim();

  try {
    // 1) MT5 when online (optional — for tomorrow)
    if (mt5Url && mt5Key) {
      try {
        const quotes = await fetchMt5Gateway(mt5Url, mt5Key);
        const okCount = SYMBOLS.filter(function (s) {
          return quotes[s] && quotes[s].ok;
        }).length;
        if (okCount >= 2) {
          const missing = SYMBOLS.filter(function (s) {
            return !quotes[s] || !quotes[s].ok;
          });
          if (missing.length && twelveKey) {
            await Promise.all(
              missing.map(async function (sym) {
                try {
                  quotes[sym] = await fetchTwelveOne(twelveKey, sym, TWELVE_MAP[sym]);
                } catch (e) {
                  quotes[sym] = { ok: false, error: e.message, source: "twelvedata" };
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
        console.warn("MT5 offline, Twelve Data:", e.message);
      }
    }

    // 2) Twelve Data only (no Yahoo)
    if (!twelveKey) {
      return res.status(500).json({
        ok: false,
        error: "TWELVE_DATA_API_KEY not set on Vercel"
      });
    }

    const quotes = {};
    await Promise.all(
      SYMBOLS.map(async function (sym) {
        try {
          quotes[sym] = await fetchTwelveOne(twelveKey, sym, TWELVE_MAP[sym]);
        } catch (e) {
          quotes[sym] = {
            ok: false,
            error: e.message || "fetch failed",
            source: "twelvedata"
          };
        }
      })
    );

    return res.status(200).json({
      ok: true,
      at: new Date().toISOString(),
      provider: "twelvedata",
      quotes: quotes
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
