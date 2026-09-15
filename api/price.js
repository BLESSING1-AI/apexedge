/**
 * Live quotes:
 * 1) Optional MT5 gateway (when online)
 * 2) Twelve Data only (supports multiple keys)
 *
 * AllTick removed.
 *
 * Vercel env:
 *   TWELVE_DATA_API_KEY
 *   TWELVE_DATA_API_KEY_2  (optional — friend key)
 *   TWELVE_DATA_API_KEY_3  (optional)
 *   MT5_GATEWAY_URL / MT5_GATEWAY_KEY (optional)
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

function plausible(our, price) {
  if (price == null || isNaN(price)) return false;
  if (our === "XAUUSD") return price >= 1500 && price <= 8000;
  if (our === "BTCUSD") return price >= 10000 && price <= 500000;
  if (our === "NAS100") return price >= 8000 && price <= 60000;
  if (our === "US30") return price >= 15000 && price <= 80000;
  if (our === "GER30") return price >= 8000 && price <= 50000;
  return true;
}

function collectTwelveKeys() {
  var keys = [];
  var names = [
    "TWELVE_DATA_API_KEY",
    "TWELVEDATA_API_KEY",
    "TWELVE_DATA_API_KEY_2",
    "TWELVE_DATA_API_KEY_3",
    "TWELVE_DATA_API_KEY_4"
  ];
  for (var i = 0; i < names.length; i++) {
    var v = (process.env[names[i]] || "").trim();
    if (v && keys.indexOf(v) === -1) keys.push(v);
  }
  return keys;
}

async function fetchTwelveOne(apiKey, our, tdSym) {
  const url =
    "https://api.twelvedata.com/quote?symbol=" +
    encodeURIComponent(tdSym) +
    "&apikey=" +
    encodeURIComponent(apiKey);
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  let data;
  try {
    data = await r.json();
  } catch (e) {
    throw new Error("Twelve non-JSON HTTP " + r.status);
  }
  if (!r.ok || (data && data.status === "error") || (data && data.code)) {
    throw new Error(
      String((data && (data.message || data.status)) || "Twelve HTTP " + r.status)
    );
  }
  const price = parseFloat(data.close != null ? data.close : data.price);
  if (!plausible(our, price)) throw new Error("price out of range for " + our);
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

/** Try each key until one works for this symbol. */
async function fetchTwelveWithKeys(keys, our, tdSym) {
  var lastErr = "no key";
  for (var i = 0; i < keys.length; i++) {
    try {
      return await fetchTwelveOne(keys[i], our, tdSym);
    } catch (e) {
      lastErr = e.message || String(e);
    }
  }
  throw new Error(lastErr);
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
      if (!plausible(sym, price)) {
        out[sym] = { ok: false, error: "rejected level", source: "mt5" };
        return;
      }
      const pct =
        q.pct != null
          ? parseFloat(q.pct)
          : q.percent_change != null
            ? parseFloat(q.percent_change)
            : 0;
      const change = q.change != null ? parseFloat(q.change) : 0;
      out[sym] = {
        ok: true,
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
  res.setHeader("Cache-Control", "s-maxage=20, stale-while-revalidate=40");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  const keys = collectTwelveKeys();
  const mt5Url = (process.env.MT5_GATEWAY_URL || "").trim();
  const mt5Key = (process.env.MT5_GATEWAY_KEY || "").trim();

  try {
    // Optional MT5 when PC/VPS online
    if (mt5Url && mt5Key) {
      try {
        const quotes = await fetchMt5Gateway(mt5Url, mt5Key);
        const okCount = SYMBOLS.filter(function (s) {
          return quotes[s] && quotes[s].ok;
        }).length;
        if (okCount >= 2) {
          return res.status(200).json({
            ok: true,
            at: new Date().toISOString(),
            provider: "mt5",
            quotes: quotes
          });
        }
      } catch (e) {
        console.warn("MT5 offline:", e.message);
      }
    }

    if (!keys.length) {
      return res.status(500).json({
        ok: false,
        error: "Set TWELVE_DATA_API_KEY on Vercel",
        provider: "none"
      });
    }

    // Sequential — free tier rate limits
    const quotes = {};
    for (var i = 0; i < SYMBOLS.length; i++) {
      var sym = SYMBOLS[i];
      var tdSym = TWELVE_MAP[sym];
      if (!tdSym) {
        quotes[sym] = { ok: false, error: "no map", source: "twelvedata" };
        continue;
      }
      try {
        quotes[sym] = await fetchTwelveWithKeys(keys, sym, tdSym);
      } catch (e) {
        quotes[sym] = {
          ok: false,
          error: e.message || "fetch failed",
          source: "twelvedata"
        };
      }
    }

    const okCount = SYMBOLS.filter(function (s) {
      return quotes[s] && quotes[s].ok;
    }).length;

    if (!okCount) {
      return res.status(502).json({
        ok: false,
        error:
          "Twelve returned no valid quotes. Check keys / plan (indices may need paid).",
        provider: "twelvedata",
        quotes: quotes
      });
    }

    return res.status(200).json({
      ok: true,
      at: new Date().toISOString(),
      provider: "twelvedata",
      quotes: quotes
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message, provider: "none" });
  }
};
