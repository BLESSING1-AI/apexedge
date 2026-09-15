/**
 * Live quotes cascade:
 * 1) MT5 gateway (PC online) — best, matches XM
 * 2) AllTick (ALLTICK_API_KEY) — gold/crypto strong on free
 * 3) Twelve Data (TWELVE_DATA_API_KEY) — fill gaps; free tier uses ETFs for indices
 *
 * Env: ALLTICK_API_KEY, TWELVE_DATA_API_KEY, MT5_GATEWAY_URL, MT5_GATEWAY_KEY
 */
const SYMBOLS = ["XAUUSD", "NAS100", "US30", "GER30", "BTCUSD"];

// Free Twelve often blocks NDX/DJI/GDAXI — use liquid ETFs for % bias (not cash index print)
const TWELVE_MAP = {
  XAUUSD: "XAU/USD",
  NAS100: "QQQ",
  US30: "DIA",
  GER30: "EWG",
  BTCUSD: "BTC/USD"
};

const ALLTICK_CODES = {
  XAUUSD: ["GOLD", "XAUUSD"],
  BTCUSD: ["BTCUSDT", "BTCUSD"],
  NAS100: ["NAS100", "US100", "USTEC"],
  US30: ["US30", "DJ30", "DJIA"],
  GER30: ["GER40", "DE40", "GER30"]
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
  if (isNaN(price)) throw new Error("bad price for " + tdSym);
  if (our === "XAUUSD" && (price < 1000 || price > 10000)) throw new Error("invalid gold");
  if (our === "BTCUSD" && price < 1000) throw new Error("invalid btc");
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
    source: "twelvedata",
    note:
      our === "NAS100" || our === "US30" || our === "GER30"
        ? "ETF proxy for bias — use MT5 for cash index price"
        : null
  };
}

async function fetchAllTick(apiKey) {
  const codes = [];
  Object.keys(ALLTICK_CODES).forEach(function (our) {
    ALLTICK_CODES[our].forEach(function (code) {
      if (codes.indexOf(code) === -1) codes.push(code);
    });
  });

  const query = {
    trace: "apexedge-" + Date.now(),
    data: {
      symbol_list: codes.map(function (c) {
        return { code: c };
      })
    }
  };
  const q = encodeURIComponent(JSON.stringify(query));
  const url =
    "https://quote.alltick.co/quote-b-api/trade-tick?token=" +
    encodeURIComponent(apiKey) +
    "&query=" +
    q;

  const r = await fetch(url, { headers: { Accept: "application/json" } });
  const data = await r.json();
  if (r.status === 429) throw new Error("AllTick rate limit (wait ~10s)");
  if (!r.ok || (data && data.ret && data.ret !== 200)) {
    throw new Error(
      (data && (data.msg || data.message)) || "AllTick HTTP " + r.status
    );
  }

  const ticks = (data.data && data.data.tick_list) || [];
  const byCode = {};
  ticks.forEach(function (t) {
    if (t && t.code) byCode[t.code] = t;
  });

  const out = {};
  SYMBOLS.forEach(function (our) {
    var tick = null;
    var used = null;
    var candidates = ALLTICK_CODES[our] || [];
    for (var i = 0; i < candidates.length; i++) {
      if (byCode[candidates[i]]) {
        tick = byCode[candidates[i]];
        used = candidates[i];
        break;
      }
    }
    if (!tick || tick.price == null) {
      out[our] = { ok: false, error: "no tick on plan", source: "alltick" };
      return;
    }
    var price = parseFloat(tick.price);
    out[our] = {
      ok: !isNaN(price),
      price: price,
      prevClose: null,
      change: 0,
      pct: 0,
      bias: "NEUTRAL",
      feed: used,
      source: "alltick",
      time: tick.tick_time || null
    };
  });
  return out;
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
  const alltickKey = (
    process.env.ALLTICK_API_KEY ||
    process.env.ALLTICK_TOKEN ||
    ""
  ).trim();
  const mt5Url = (process.env.MT5_GATEWAY_URL || "").trim();
  const mt5Key = (process.env.MT5_GATEWAY_KEY || "").trim();

  try {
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

    var quotes = {};
    var provider = "none";
    if (alltickKey) {
      try {
        quotes = await fetchAllTick(alltickKey);
        provider = "alltick";
      } catch (e) {
        console.warn("AllTick failed:", e.message);
        quotes = {};
      }
    }

    if (twelveKey) {
      const missing = SYMBOLS.filter(function (s) {
        return !quotes[s] || !quotes[s].ok;
      });
      for (var i = 0; i < missing.length; i++) {
        var sym = missing[i];
        try {
          quotes[sym] = await fetchTwelveOne(twelveKey, sym, TWELVE_MAP[sym]);
        } catch (e) {
          quotes[sym] = {
            ok: false,
            error: e.message || "fetch failed",
            source: "twelvedata"
          };
        }
      }
      if (missing.length) {
        if (provider === "none") provider = "twelvedata";
        else if (provider === "alltick") provider = "alltick+twelve";
      }
    }

    const okCount = SYMBOLS.filter(function (s) {
      return quotes[s] && quotes[s].ok;
    }).length;

    if (!okCount) {
      return res.status(502).json({
        ok: false,
        error:
          "No live quotes. Check ALLTICK_API_KEY / TWELVE_DATA_API_KEY on Vercel.",
        provider: provider,
        quotes: quotes
      });
    }

    return res.status(200).json({
      ok: true,
      at: new Date().toISOString(),
      provider: provider,
      quotes: quotes
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message, provider: "none" });
  }
};
