/**
 * ApexEdge — Chart analysis payload for interactive terminal
 * XAUUSD + BTCUSD only. Real OHLC. CRT + structure markers.
 */
var strategy = require("../lib/aether-strategy");
var crtLib = require("../lib/crt");
var structure = require("../lib/structure");
var indicators = require("../lib/indicators");

var UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

var YAHOO_MAP = { XAUUSD: "GC=F", BTCUSD: "BTC-USD" };
var YAHOO_INTERVAL = {
  M5: "5m",
  M15: "15m",
  M30: "30m",
  H1: "60m",
  H4: "60m",
  D1: "1d"
};
var YAHOO_RANGE = {
  M5: "5d",
  M15: "10d",
  M30: "1mo",
  H1: "1mo",
  H4: "3mo",
  D1: "1y"
};

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
}

async function fetchYahoo(symbol, tf) {
  var ysym = YAHOO_MAP[symbol];
  if (!ysym) return { ok: false, error: "NO_MAP" };
  var interval = YAHOO_INTERVAL[tf] || "60m";
  var range = YAHOO_RANGE[tf] || "1mo";
  var url =
    "https://query1.finance.yahoo.com/v8/finance/chart/" +
    encodeURIComponent(ysym) +
    "?interval=" +
    interval +
    "&range=" +
    range;
  var r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) return { ok: false, error: "YAHOO_HTTP_" + r.status };
  var j = await r.json();
  var result = j && j.chart && j.chart.result && j.chart.result[0];
  if (!result || !result.timestamp) return { ok: false, error: "EMPTY" };
  var q = result.indicators.quote[0];
  var candles = [];
  for (var i = 0; i < result.timestamp.length; i++) {
    if (q.open[i] == null || q.high[i] == null || q.low[i] == null || q.close[i] == null) continue;
    candles.push({
      time: result.timestamp[i],
      open: q.open[i],
      high: q.high[i],
      low: q.low[i],
      close: q.close[i]
    });
  }
  // Aggregate H4 from H1 if needed
  if (tf === "H4" && candles.length) {
    candles = aggregateH4(candles);
  }
  return { ok: true, candles: candles, source: "yahoo", feed: ysym };
}

function aggregateH4(h1) {
  var out = [];
  var bucket = null;
  for (var i = 0; i < h1.length; i++) {
    var t = h1[i].time;
    var slot = Math.floor(t / 14400) * 14400;
    if (!bucket || bucket.time !== slot) {
      if (bucket) out.push(bucket);
      bucket = {
        time: slot,
        open: h1[i].open,
        high: h1[i].high,
        low: h1[i].low,
        close: h1[i].close
      };
    } else {
      bucket.high = Math.max(bucket.high, h1[i].high);
      bucket.low = Math.min(bucket.low, h1[i].low);
      bucket.close = h1[i].close;
    }
  }
  if (bucket) out.push(bucket);
  return out;
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  var started = Date.now();
  try {
    var q = req.query || {};
    var symbol = String(q.symbol || "XAUUSD").toUpperCase();
    var tf = String(q.tf || "H1").toUpperCase();
    if (symbol !== "XAUUSD" && symbol !== "BTCUSD") {
      return res.status(400).json({ ok: false, error: "UNSUPPORTED_SYMBOL" });
    }
    if (!YAHOO_INTERVAL[tf]) {
      return res.status(400).json({ ok: false, error: "UNSUPPORTED_TF", allowed: Object.keys(YAHOO_INTERVAL) });
    }

    var primary = await fetchYahoo(symbol, tf);
    if (!primary.ok || !primary.candles || primary.candles.length < 30) {
      return res.status(200).json({
        ok: false,
        error: "FEED_UNAVAILABLE",
        detail: primary.error,
        symbol: symbol,
        tf: tf
      });
    }

    var h1pack = tf === "H1" ? primary : await fetchYahoo(symbol, "H1");
    var m15pack = await fetchYahoo(symbol, "M15");
    var h1c = h1pack.ok ? h1pack.candles : primary.candles;
    var m15c = m15pack.ok ? m15pack.candles : primary.candles;

    var crt = crtLib.analyzeCRT(h1c, m15c, { timeframe: tf });
    var struct = structure.analyzeStructure(primary.candles);
    var ind = indicators.computeAll(primary.candles);

    // Full AETHER when we have multi-TF
    var h4pack = await fetchYahoo(symbol, "H4");
    var analysis = strategy.analyze({
      symbol: symbol,
      h4Candles: h4pack.ok ? h4pack.candles : h1c,
      h1Candles: h1c,
      m15Candles: m15c
    });

    // Chart series in Lightweight Charts format (time seconds)
    var series = primary.candles.map(function (c) {
      return {
        time: c.time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close
      };
    });

    var overlays = {
      crt: crt.h1 && crt.h1.ok
        ? {
            high: crt.h1.rangeHigh,
            low: crt.h1.rangeLow,
            mid: crt.h1.mid,
            phase: crt.h1.phase
          }
        : null,
      fvgs: (struct.activeFvgs || []).slice(-8).map(function (f) {
        return { type: f.type, top: f.top, bottom: f.bottom, status: f.status };
      }),
      bos: struct.bos || null,
      choch: struct.choch || null,
      equalLevels: (struct.equalLevels || []).slice(-6),
      sweeps: crt.sweeps || [],
      sessions: crt.sessions || {},
      levels:
        analysis && (analysis.decision === "BUY" || analysis.decision === "SELL")
          ? {
              entry: analysis.entry,
              sl: analysis.sl,
              tp1: analysis.tp1,
              tp2: analysis.tp2,
              tp3: analysis.tp3
            }
          : crt.entry
            ? { entry: crt.entry, sl: crt.sl, tp1: crt.tp1, tp2: crt.tp2, tp3: crt.tp3 }
            : null
    };

    return res.status(200).json({
      ok: true,
      symbol: symbol,
      tf: tf,
      source: primary.source,
      feed: primary.feed,
      note: symbol === "XAUUSD" ? "GC=F futures proxy — confirm on your broker" : "Yahoo BTC-USD reference",
      candleCount: series.length,
      lastPrice: series[series.length - 1].close,
      series: series,
      indicators: ind.ok
        ? {
            rsi: ind.rsi,
            atr: ind.atr,
            ema9: ind.ema9,
            ema21: ind.ema21,
            ema50: ind.ema50,
            macd: ind.macd
          }
        : null,
      crt: {
        phase: crt.h1 && crt.h1.phase,
        bias: crt.direction,
        aligned: crt.aligned,
        confirmation: crt.confirmation,
        summary: crt.summary,
        explanation: crt.explanation,
        score: crt.score,
        reference: crt.reference
      },
      structure: {
        bias: struct.bias,
        bos: struct.bos,
        choch: struct.choch,
        activeFvgs: (struct.activeFvgs || []).length
      },
      signal: {
        decision: analysis.decision,
        confidence: analysis.confidence,
        reason: analysis.reason,
        explanation: analysis.explanation,
        scores: analysis.scores,
        entry: analysis.entry,
        sl: analysis.sl,
        tp1: analysis.tp1,
        tp2: analysis.tp2,
        tp3: analysis.tp3,
        rr1: analysis.rr1
      },
      overlays: overlays,
      durationMs: Date.now() - started,
      at: new Date().toISOString()
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: "SERVER_ERROR", message: String(e.message || e) });
  }
};
