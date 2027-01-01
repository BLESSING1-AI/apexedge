/**
 * ApexEdge — Chart analysis for full tradable universe
 */
var strategy = require("../aether-strategy");
var crtLib = require("../crt");
var structure = require("../structure");
var indicators = require("../indicators");
var universe = require("../universe");
var market = require("../market-data");

var ALLOWED_TF = { M5: 1, M15: 1, M30: 1, H1: 1, H4: 1, D1: 1 };

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
}

function emaSeries(candles, period) {
  var closes = candles.map(function (c) {
    return c.close;
  });
  var arr = indicators.ema(closes, period);
  if (!arr) return [];
  var out = [];
  for (var i = 0; i < candles.length; i++) {
    if (arr[i] != null && isFinite(arr[i])) out.push({ time: candles[i].time, value: arr[i] });
  }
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
    if (!universe.isSupported(symbol)) {
      return res.status(400).json({ ok: false, error: "UNSUPPORTED_SYMBOL", allowed: universe.listSymbols() });
    }
    if (!ALLOWED_TF[tf]) {
      return res.status(400).json({ ok: false, error: "UNSUPPORTED_TF", allowed: Object.keys(ALLOWED_TF) });
    }

    var packs = await Promise.all([
      market.getCandles(symbol, tf),
      market.getCandles(symbol, "H1"),
      market.getCandles(symbol, "M15"),
      market.getCandles(symbol, "H4")
    ]);
    var primary = packs[0];
    if (!primary.ok || !primary.candles || primary.candles.length < 30) {
      return res.status(200).json({
        ok: false,
        error: "FEED_UNAVAILABLE",
        detail: primary.detail || primary.error,
        symbol: symbol,
        tf: tf,
        hint: "Could not load candles from public feeds. Retry shortly."
      });
    }

    var h1c = packs[1].ok ? packs[1].candles : primary.candles;
    var m15c = packs[2].ok ? packs[2].candles : primary.candles;
    var h4c = packs[3].ok ? packs[3].candles : h1c;

    var crt = crtLib.analyzeCRT(h1c, m15c, { timeframe: tf });
    var struct = structure.analyzeStructure(primary.candles);
    var ind = indicators.computeAll(primary.candles);

    var analysis = strategy.analyze({
      symbol: symbol,
      h4Candles: h4c,
      h1Candles: h1c,
      m15Candles: m15c
    });

    var series = primary.candles.map(function (c) {
      return { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close };
    });

    var overlays = {
      crt: crt.h1 && crt.h1.ok
        ? { high: crt.h1.rangeHigh, low: crt.h1.rangeLow, mid: crt.h1.mid, phase: crt.h1.phase }
        : null,
      fvgs: (struct.activeFvgs || []).slice(-8).map(function (f) {
        return { type: f.type, top: f.top, bottom: f.bottom, status: f.status };
      }),
      bos: struct.bos || null,
      choch: struct.choch || null,
      levels:
        analysis && (analysis.decision === "BUY" || analysis.decision === "SELL")
          ? {
              entry: analysis.entry,
              sl: analysis.sl,
              tp1: analysis.tp1,
              tp2: analysis.tp2,
              tp3: analysis.tp3
            }
          : null
    };

    var meta = universe.get(symbol);
    return res.status(200).json({
      ok: true,
      symbol: symbol,
      name: meta ? meta.name : symbol,
      category: meta ? meta.category : null,
      tf: tf,
      source: primary.source,
      feed: primary.feed,
      note: "Reference feed — confirm levels on your broker",
      candleCount: series.length,
      lastPrice: series[series.length - 1].close,
      series: series,
      ema: {
        ema9: emaSeries(primary.candles, 9),
        ema21: emaSeries(primary.candles, 21),
        ema50: emaSeries(primary.candles, 50)
      },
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
        score: crt.score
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
      mtf: {
        m15: m15c.length ? (m15c[m15c.length - 1].close >= m15c[Math.max(0, m15c.length - 6)].close ? "UP" : "DOWN") : null,
        h1: h1c.length ? (h1c[h1c.length - 1].close >= h1c[Math.max(0, h1c.length - 6)].close ? "UP" : "DOWN") : null,
        h4: h4c.length ? (h4c[h4c.length - 1].close >= h4c[Math.max(0, h4c.length - 4)].close ? "UP" : "DOWN") : null
      },
      durationMs: Date.now() - started,
      at: new Date().toISOString()
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: "SERVER_ERROR", message: String(e.message || e) });
  }
};
