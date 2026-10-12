/**
 * Gold 03:00 SAST Robot Strategy — XAUUSD
 * 4H structure → 1H refine → 15M breakout confirm → 5M retest entry
 * Price action + BOS/CHoCH + liquidity + breakout/retest
 */

var GRAN = { M5: 300, M15: 900, H1: 3600, H4: 14400 };
var CB_NATIVE = { 300: true, 900: true, 3600: true, 86400: true };

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
}

function isPrimaryWindow() {
  // SAST = UTC+2
  var h = (new Date().getUTCHours() + 2) % 24;
  var m = new Date().getUTCMinutes();
  if (h === 2 && m >= 30) return true;
  if (h >= 3 && h < 8) return true; // primary window through early London
  return false;
}

function mapRows(rows) {
  return rows
    .map(function (row) {
      return {
        time: Number(row[0]),
        open: Number(row[3]),
        high: Number(row[2]),
        low: Number(row[1]),
        close: Number(row[4]),
        volume: Number(row[5] || 0)
      };
    })
    .filter(function (c) {
      return c.time && c.open && c.high && c.low && c.close;
    })
    .sort(function (a, b) {
      return a.time - b.time;
    });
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
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume || 0
      };
    } else {
      if (b.high > bucket.high) bucket.high = b.high;
      if (b.low < bucket.low) bucket.low = b.low;
      bucket.close = b.close;
      bucket.volume += b.volume || 0;
    }
  }
  if (bucket) out.push(bucket);
  return out;
}

async function coinbaseRaw(gran) {
  var url =
    "https://api.exchange.coinbase.com/products/PAXG-USD/candles?granularity=" + gran;
  var r = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "ApexEdge/1.2" }
  });
  if (!r.ok) throw new Error("Coinbase " + r.status);
  var rows = await r.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error("Coinbase empty");
  return mapRows(rows);
}

async function fetchTf(tf) {
  var target = GRAN[tf];
  if (!target) throw new Error("bad tf " + tf);
  if (CB_NATIVE[target]) return coinbaseRaw(target);
  // H4 from H1 aggregate
  if (tf === "H4") {
    var h1 = await coinbaseRaw(3600);
    return aggregateBars(h1, 14400);
  }
  throw new Error("no path for " + tf);
}

function atr(candles, period) {
  period = period || 14;
  if (!candles || candles.length < period + 1) return null;
  var sum = 0;
  var n = 0;
  for (var i = candles.length - period; i < candles.length; i++) {
    var c = candles[i];
    var p = candles[i - 1];
    sum += Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
    n++;
  }
  return n ? sum / n : null;
}

function swings(candles, lb) {
  lb = lb || 3;
  var highs = [];
  var lows = [];
  if (!candles || candles.length < lb * 2 + 3) return { highs: highs, lows: lows };
  for (var i = lb; i < candles.length - lb; i++) {
    var isH = true;
    var isL = true;
    for (var j = 1; j <= lb; j++) {
      if (candles[i].high <= candles[i - j].high || candles[i].high <= candles[i + j].high) isH = false;
      if (candles[i].low >= candles[i - j].low || candles[i].low >= candles[i + j].low) isL = false;
    }
    if (isH) highs.push({ i: i, price: candles[i].high });
    if (isL) lows.push({ i: i, price: candles[i].low });
  }
  return { highs: highs, lows: lows };
}

function structure(candles) {
  if (!candles || candles.length < 40) {
    return {
      bias: "NEUTRAL",
      pattern: "INSUFFICIENT",
      bos: null,
      choch: null,
      swingHigh: null,
      swingLow: null,
      support: [],
      resistance: []
    };
  }
  var sw = swings(candles, 3);
  var rh = sw.highs.slice(-5);
  var rl = sw.lows.slice(-5);
  var last = candles[candles.length - 1];
  var a = atr(candles, 14) || last.close * 0.001;

  var hh = rh.length >= 2 && rh[rh.length - 1].price > rh[rh.length - 2].price;
  var hl = rl.length >= 2 && rl[rl.length - 1].price > rl[rl.length - 2].price;
  var ll = rl.length >= 2 && rl[rl.length - 1].price < rl[rl.length - 2].price;
  var lh = rh.length >= 2 && rh[rh.length - 1].price < rh[rh.length - 2].price;

  var swingHigh = rh.length ? rh[rh.length - 1].price : Math.max.apply(null, candles.slice(-20).map(function (c) { return c.high; }));
  var swingLow = rl.length ? rl[rl.length - 1].price : Math.min.apply(null, candles.slice(-20).map(function (c) { return c.low; }));

  var body = Math.abs(last.close - last.open);
  var range = last.high - last.low || 1;
  var strong = body / range >= 0.55;

  var bos = null;
  if (last.close > swingHigh + a * 0.05 && strong) bos = "BULLISH BOS";
  if (last.close < swingLow - a * 0.05 && strong) bos = "BEARISH BOS";

  var bias = "NEUTRAL";
  var pattern = "RANGE / MIXED";
  if (hh && hl) {
    bias = "BUY";
    pattern = "HH → HL";
  } else if (ll && lh) {
    bias = "SELL";
    pattern = "LL → LH";
  } else if (hh) {
    bias = "BUY";
    pattern = "Higher high";
  } else if (ll) {
    bias = "SELL";
    pattern = "Lower low";
  }

  var choch = null;
  if (bias === "BUY" && bos === "BEARISH BOS") choch = "BEARISH CHoCH";
  if (bias === "SELL" && bos === "BULLISH BOS") choch = "BULLISH CHoCH";

  // Areas of interest = recent swing levels (S/R)
  var resistance = rh
    .slice(-4)
    .map(function (x) {
      return { level: Number(x.price.toFixed(2)), type: "RESISTANCE" };
    })
    .reverse();
  var support = rl
    .slice(-4)
    .map(function (x) {
      return { level: Number(x.price.toFixed(2)), type: "SUPPORT" };
    })
    .reverse();

  return {
    bias: bias,
    pattern: pattern,
    bos: bos,
    choch: choch,
    swingHigh: swingHigh,
    swingLow: swingLow,
    support: support,
    resistance: resistance,
    atr: a
  };
}

function nearLevel(price, level, atr) {
  return Math.abs(price - level) <= atr * 0.35;
}

function detectBreakout(candles, levels, atr) {
  if (!candles || candles.length < 5 || !levels || !levels.length) return null;
  var last = candles[candles.length - 1];
  var prev = candles[candles.length - 2];
  var body = Math.abs(last.close - last.open);
  var range = last.high - last.low || 1;
  var disp = body / range >= 0.5;

  for (var i = 0; i < levels.length; i++) {
    var lv = levels[i];
    var L = lv.level;
    // Break above resistance
    if (lv.type === "RESISTANCE" && prev.close <= L && last.close > L && disp) {
      return { dir: "BUY", level: L, type: "RESISTANCE_BREAK", quality: strongDisp(last, atr) ? "STRONG" : "OK" };
    }
    // Break below support
    if (lv.type === "SUPPORT" && prev.close >= L && last.close < L && disp) {
      return { dir: "SELL", level: L, type: "SUPPORT_BREAK", quality: strongDisp(last, atr) ? "STRONG" : "OK" };
    }
  }
  return null;
}

function strongDisp(candle, atr) {
  var body = Math.abs(candle.close - candle.open);
  return atr && body >= atr * 0.45;
}

function detectRetest(candles, dir, level, atr) {
  if (!candles || !level || !dir) return { ok: false, quality: "NONE" };
  var last = candles[candles.length - 1];
  var near =
    nearLevel(last.close, level, atr) ||
    nearLevel(last.low, level, atr) ||
    nearLevel(last.high, level, atr);
  if (!near) return { ok: false, quality: "NOT_NEAR" };

  if (dir === "BUY") {
    // Retest resistance from above — hold
    var hold = last.close >= level - atr * 0.12 && last.close >= last.open;
    // wick into level but close above
    if (last.low <= level + atr * 0.05 && last.close > level) hold = true;
    return { ok: hold, quality: hold ? "RETEST HOLD" : "RETEST FAIL" };
  }
  // SELL — retest support from below
  var holdS = last.close <= level + atr * 0.12 && last.close <= last.open;
  if (last.high >= level - atr * 0.05 && last.close < level) holdS = true;
  return { ok: holdS, quality: holdS ? "RETEST HOLD" : "RETEST FAIL" };
}

function mergeAOI(h4, h1) {
  var levels = [];
  function add(arr) {
    (arr || []).forEach(function (x) {
      var exists = levels.some(function (y) {
        return Math.abs(y.level - x.level) < 1.5;
      });
      if (!exists) levels.push(x);
    });
  }
  add(h4.resistance);
  add(h4.support);
  add(h1.resistance);
  add(h1.support);
  // Prefer confluence: levels near both TF swings get higher priority (already unique)
  return levels.slice(0, 10);
}

function buildLevels(dir, entry, atr, brokenLevel) {
  var risk = Math.max(atr * 0.9, atr * 0.7);
  if (brokenLevel != null) {
    var structRisk = Math.abs(entry - brokenLevel) + atr * 0.15;
    risk = Math.min(Math.max(structRisk, atr * 0.55), atr * 1.4);
  }
  var sl, tp1, tp2, partial;
  if (dir === "BUY") {
    sl = entry - risk;
    if (brokenLevel != null && brokenLevel < entry) sl = Math.min(sl, brokenLevel - atr * 0.12);
    partial = entry + risk * 1.5;
    tp1 = entry + risk * 2.0;
    tp2 = entry + risk * 3.0;
  } else {
    sl = entry + risk;
    if (brokenLevel != null && brokenLevel > entry) sl = Math.max(sl, brokenLevel + atr * 0.12);
    partial = entry - risk * 1.5;
    tp1 = entry - risk * 2.0;
    tp2 = entry - risk * 3.0;
  }
  return {
    entry: Number(entry.toFixed(2)),
    sl: Number(sl.toFixed(2)),
    partial: Number(partial.toFixed(2)),
    tp: Number(tp1.toFixed(2)),
    tp2: Number(tp2.toFixed(2)),
    rr: Number((Math.abs(tp1 - entry) / Math.abs(entry - sl)).toFixed(2))
  };
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();

  var windowActive = isPrimaryWindow();
  var windowLabel = windowActive
    ? "PRIMARY WINDOW (03:00 SAST) · breakout & retest active"
    : "Outside primary 03:00 SAST window — scan still runs";

  try {
    var bags = await Promise.all([
      fetchTf("H4").then(function (c) { return { tf: "H4", c: c }; }),
      fetchTf("H1").then(function (c) { return { tf: "H1", c: c }; }),
      fetchTf("M15").then(function (c) { return { tf: "M15", c: c }; }),
      fetchTf("M5").then(function (c) { return { tf: "M5", c: c }; })
    ]);

    var byTf = {};
    bags.forEach(function (b) {
      byTf[b.tf] = b.c;
    });

    var h4s = structure(byTf.H4);
    var h1s = structure(byTf.H1);
    var m15s = structure(byTf.M15);
    var aoi = mergeAOI(h4s, h1s);
    var a15 = atr(byTf.M15, 14) || atr(byTf.H1, 14) || 5;
    var a5 = atr(byTf.M5, 14) || a15;

    var lastPx = byTf.M5[byTf.M5.length - 1].close;

    // 15M breakout of AOI
    var bo = detectBreakout(byTf.M15, aoi, a15);
    // Also accept H1 BOS as breakout context
    if (!bo && h1s.bos) {
      bo = {
        dir: h1s.bos.indexOf("BULL") >= 0 ? "BUY" : "SELL",
        level: h1s.bos.indexOf("BULL") >= 0 ? h1s.swingHigh : h1s.swingLow,
        type: h1s.bos,
        quality: "H1_BOS"
      };
    }

    var phase = "SCAN";
    var dir = "WATCH";
    var valid = false;
    var score = 35;
    var reasonParts = [];
    var retest = { ok: false, quality: "NONE" };

    reasonParts.push("4H " + h4s.pattern + (h4s.bos ? " · " + h4s.bos : ""));
    reasonParts.push("1H " + h1s.pattern + (h1s.bos ? " · " + h1s.bos : "") + (h1s.choch ? " · " + h1s.choch : ""));

    if (bo) {
      phase = "BREAKOUT_15M";
      dir = bo.dir;
      score += 20;
      reasonParts.push("15M " + bo.type + " @ " + Number(bo.level).toFixed(2));

      // HTF alignment bonus
      if (h4s.bias === dir || h4s.bias === "NEUTRAL") score += 10;
      else score -= 8;
      if (h1s.bias === dir) score += 12;
      else if (h1s.choch && ((dir === "BUY" && h1s.choch.indexOf("BULL") >= 0) || (dir === "SELL" && h1s.choch.indexOf("BEAR") >= 0)))
        score += 8;

      retest = detectRetest(byTf.M5, dir, bo.level, a5);
      if (retest.ok) {
        phase = "RETEST_5M";
        score += 22;
        reasonParts.push("5M " + retest.quality + " of " + Number(bo.level).toFixed(2));
        valid = score >= 62 && (h4s.bias === dir || h1s.bias === dir || h1s.bos);
        if (valid) phase = "ENTRY";
      } else {
        reasonParts.push("Waiting 5M retest of " + Number(bo.level).toFixed(2) + " (" + retest.quality + ")");
        phase = "WAIT_RETEST";
      }
    } else {
      // Approach AOI
      var nearest = null;
      var nearestDist = Infinity;
      aoi.forEach(function (lv) {
        var d = Math.abs(lastPx - lv.level);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = lv;
        }
      });
      if (nearest && nearestDist <= a15 * 1.2) {
        phase = "AT_AOI";
        score += 8;
        reasonParts.push("Price near " + nearest.type + " " + nearest.level + " — waiting breakout");
      } else {
        phase = "MAP_LEVELS";
        reasonParts.push("No 15M breakout of AOI yet — mapping 4H/1H levels");
      }
      dir = h1s.bias !== "NEUTRAL" ? h1s.bias : h4s.bias !== "NEUTRAL" ? h4s.bias : "WATCH";
    }

    score = Math.max(0, Math.min(100, Math.round(score)));

    var levels = null;
    if (bo && (retest.ok || phase === "WAIT_RETEST")) {
      levels = buildLevels(bo.dir, lastPx, a5, bo.level);
    }

    // Only mark valid entry when retest confirmed
    if (valid && levels) {
      // ok
    } else {
      valid = false;
    }

    var signal = {
      valid: valid,
      dir: valid ? bo.dir : dir === "BUY" || dir === "SELL" ? dir : "WATCH",
      phase: phase,
      entry: levels ? levels.entry : null,
      sl: levels ? levels.sl : null,
      tp: levels ? levels.tp : null,
      tp2: levels ? levels.tp2 : null,
      partial: levels ? levels.partial : null,
      rr: levels ? levels.rr : null,
      score: score,
      reason: reasonParts.join(" · "),
      brokenLevel: bo ? Number(bo.level.toFixed(2)) : null,
      retest: retest.quality
    };

    return res.status(200).json({
      ok: true,
      strategy: "03:00 SAST · 4H→1H→15M→5M Breakout & Retest",
      market: "XAUUSD",
      price: Number(lastPx.toFixed(2)),
      source: "coinbase:PAXG-USD",
      at: new Date().toISOString(),
      window: {
        active: windowActive,
        label: windowLabel
      },
      htf: {
        bias4h: h4s.bias,
        pattern4h: h4s.pattern,
        bos4h: h4s.bos,
        bias1h: h1s.bias,
        pattern1h: h1s.pattern,
        bos1h: h1s.bos,
        choch1h: h1s.choch,
        areasOfInterest: aoi.map(function (x) {
          return { level: x.level, type: x.type };
        })
      },
      mtf: {
        m15: { bias: m15s.bias, pattern: m15s.pattern, bos: m15s.bos },
        breakout: bo,
        retest: retest
      },
      signal: signal
    });
  } catch (e) {
    return res.status(502).json({
      ok: false,
      error: e.message || "gold strategy failed",
      window: { active: windowActive, label: windowLabel }
    });
  }
};
