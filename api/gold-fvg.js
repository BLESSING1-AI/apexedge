/**
 * ApexEdge Gold FVG Intelligence API
 * Multi-TF OHLC → FVG / IFVG / CE / structure scoring
 * GET /api/gold-fvg
 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

let engine;
try {
  engine = require("./_fvg-engine.js");
} catch (e) {
  try {
    engine = require("../lib/fvg-engine.js");
  } catch (e2) {
    engine = null;
  }
}

function aggregateBars(bars, targetSec) {
  if (!bars || !bars.length) return [];
  var out = [];
  var bucket = null;
  var bucketStart = 0;
  for (var i = 0; i < bars.length; i++) {
    var b = bars[i];
    var start = Math.floor(b.time / targetSec) * targetSec;
    if (!bucket || start !== bucketStart) {
      if (bucket) out.push(bucket);
      bucketStart = start;
      bucket = {
        time: start,
        t: new Date(start * 1000).toISOString(),
        o: b.o,
        h: b.h,
        l: b.l,
        c: b.c
      };
    } else {
      bucket.h = Math.max(bucket.h, b.h);
      bucket.l = Math.min(bucket.l, b.l);
      bucket.c = b.c;
    }
  }
  if (bucket) out.push(bucket);
  return out;
}

async function yahooCandles(interval, range) {
  var url =
    "https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=" +
    interval +
    "&range=" +
    range +
    "&includePrePost=false";
  var r = await fetch(url, {
    headers: {
      "User-Agent": UA,
      Accept: "application/json",
      "Accept-Language": "en-US,en;q=0.9"
    }
  });
  if (!r.ok) throw new Error("Yahoo OHLC HTTP " + r.status);
  var data = await r.json();
  var result = data.chart && data.chart.result && data.chart.result[0];
  if (!result) throw new Error("no yahoo chart");
  var ts = result.timestamp || [];
  var q = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
  var opens = q.open || [];
  var highs = q.high || [];
  var lows = q.low || [];
  var closes = q.close || [];
  var bars = [];
  for (var i = 0; i < ts.length; i++) {
    if (closes[i] == null || opens[i] == null) continue;
    bars.push({
      time: ts[i],
      t: new Date(ts[i] * 1000).toISOString(),
      o: opens[i],
      h: highs[i] != null ? highs[i] : Math.max(opens[i], closes[i]),
      l: lows[i] != null ? lows[i] : Math.min(opens[i], closes[i]),
      c: closes[i]
    });
  }
  if (!bars.length) throw new Error("yahoo empty");
  return bars;
}

async function loadAllTf() {
  var h1 = await yahooCandles("60m", "1mo");
  var m15 = await yahooCandles("15m", "5d");
  var m5 = await yahooCandles("5m", "5d");
  var d1 = await yahooCandles("1d", "1y");
  var h4 = aggregateBars(h1, 14400);
  return { M5: m5, M15: m15, H1: h1, H4: h4, D1: d1, source: "yahoo:GC=F" };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=20, stale-while-revalidate=40");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });

  if (!engine || typeof engine.analyzeGold !== "function") {
    return res.status(500).json({
      ok: false,
      error: "FVG engine module not loaded"
    });
  }

  try {
    var tf = await loadAllTf();
    var analysis = engine.analyzeGold(
      {
        M5: tf.M5,
        M15: tf.M15,
        H1: tf.H1,
        H4: tf.H4,
        D1: tf.D1
      },
      {}
    );
    analysis.dataSource = tf.source;
    return res.status(200).json(analysis);
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err.message || String(err)
    });
  }
};
