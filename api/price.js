/**
 * Live quotes — only REAL instrument levels (no QQQ-as-NAS100).
 * 1) MT5 (exact XM prints)
 * 2) AllTick (GOLD / crypto when plan allows)
 * 3) Twelve Data (XAU/USD, BTC only on free tier)
 *
 * Indices without MT5 stay offline rather than showing wrong prices.
 */
const SYMBOLS = ["XAUUSD", "NAS100", "US30", "GER30", "BTCUSD"];

const TWELVE_MAP = {
  XAUUSD: "XAU/USD",
  BTCUSD: "BTC/USD"
  // Indices intentionally NOT mapped on free Twelve — wrong or paid-only
};

const ALLTICK_CODES = {
  XAUUSD: ["GOLD", "XAUUSD"],
  BTCUSD: ["BTCUSDT", "BTCUSD"],
  NAS100: ["NAS100", "US100", "USTEC"],
  US30: ["US30", "DJ30", "DJIA"],
  GER30: ["GER40", "DE40", "GER30"]
};

/** Reject prints that cannot be that instrument (stops QQQ ~500 as NAS100). */
function plausible(our, price) {
  if (price == null || isNaN(price)) return false;
  if (our === "XAUUSD") return price >= 1500 && price <= 8000;
  if (our === "BTCUSD") return price >= 10000 && price <= 500000;
  if (our === "NAS100") return price >= 8000 && price <= 60000;
  if (our === "US30") return price >= 15000 && price <= 80000;
  if (our === "GER30") return price >= 8000 && price <= 50000;
  return true;
}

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
  if (r.status === 429) throw new Error("AllTick rate limit");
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
      out[our] = {
        ok: false,
        error: "not on AllTick plan",
        source: "alltick"
      };
      return;
    }
    var price = parseFloat(tick.price);
    if (!plausible(our, price)) {
      out[our] = {
        ok: false,
        error: "rejected wrong level",
        source: "alltick",
        feed: used
      };
      return;
    }
    out[our] = {
      ok: true,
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
  res.setHeader("Cache-Control", "s-maxage=10, stale-while-revalidate=20");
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

    // Twelve only for symbols that free tier can price correctly (gold/btc)
    if (twelveKey) {
      const fillable = ["XAUUSD", "BTCUSD"].filter(function (s) {
        return !quotes[s] || !quotes[s].ok;
      });
      for (var i = 0; i < fillable.length; i++) {
        var sym = fillable[i];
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
      if (fillable.length) {
        if (provider === "none") provider = "twelvedata";
        else if (provider === "alltick") provider = "alltick+twelve";
      }
    }

    // Honest offline message for indices without MT5
    ["NAS100", "US30", "GER30"].forEach(function (s) {
      if (!quotes[s] || !quotes[s].ok) {
        quotes[s] = {
          ok: false,
          error: "Cash index needs MT5 gateway (public free APIs wrong/paid)",
          source: "none"
        };
      }
    });

    const okCount = SYMBOLS.filter(function (s) {
      return quotes[s] && quotes[s].ok;
    }).length;

    if (!okCount) {
      return res.status(502).json({
        ok: false,
        error: "No valid quotes. Check API keys or start MT5 gateway.",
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
