/**
 * ApexEdge Gold (XAU/USD) robot strategy
 * 4H AOI → 1H refine → 15M confirm → 5M retest entry
 * Primary window: 03:00 SAST
 * SL placed beyond broken level + buffer (not tight fixed 3.5)
 */
function collectKeys() {
  var keys = [];
  ["TWELVE_DATA_API_KEY", "TWELVEDATA_API_KEY", "TWELVE_DATA_API_KEY_2", "TWELVE_DATA_API_KEY_3"].forEach(function (n) {
    var v = (process.env[n] || "").trim();
    if (v && keys.indexOf(v) === -1) keys.push(v);
  });
  return keys;
}

async function fetchSeries(key, interval, outputsize) {
  var url =
    "https://api.twelvedata.com/time_series?symbol=" +
    encodeURIComponent("XAU/USD") +
    "&interval=" +
    interval +
    "&outputsize=" +
    outputsize +
    "&apikey=" +
    encodeURIComponent(key);
  var r = await fetch(url, { headers: { Accept: "application/json" } });
  var data = await r.json();
  if (data.status === "error" || data.code) {
    throw new Error(data.message || "Twelve time_series error");
  }
  var values = data.values || [];
  values = values.slice().reverse();
  return values.map(function (v) {
    return {
      t: v.datetime,
      o: parseFloat(v.open),
      h: parseFloat(v.high),
      l: parseFloat(v.low),
      c: parseFloat(v.close)
    };
  });
}

async function fetchSeriesAnyKey(keys, interval, outputsize) {
  var last = "no key";
  for (var i = 0; i < keys.length; i++) {
    try {
      return await fetchSeries(keys[i], interval, outputsize);
    } catch (e) {
      last = e.message;
    }
  }
  throw new Error(last);
}

function swingPoints(bars, left, right) {
  left = left || 2;
  right = right || 2;
  var highs = [];
  var lows = [];
  for (var i = left; i < bars.length - right; i++) {
    var isH = true;
    var isL = true;
    for (var j = 1; j <= left; j++) {
      if (bars[i].h <= bars[i - j].h) isH = false;
      if (bars[i].l >= bars[i - j].l) isL = false;
    }
    for (var k = 1; k <= right; k++) {
      if (bars[i].h <= bars[i + k].h) isH = false;
      if (bars[i].l >= bars[i + k].l) isL = false;
    }
    if (isH) highs.push({ i: i, price: bars[i].h, t: bars[i].t });
    if (isL) lows.push({ i: i, price: bars[i].l, t: bars[i].t });
  }
  return { highs: highs, lows: lows };
}

function clusterLevels(prices, tol) {
  if (!prices.length) return [];
  var sorted = prices.slice().sort(function (a, b) {
    return a - b;
  });
  var clusters = [];
  var cur = [sorted[0]];
  for (var i = 1; i < sorted.length; i++) {
    if (Math.abs(sorted[i] - cur[cur.length - 1]) <= tol) cur.push(sorted[i]);
    else {
      clusters.push(
        cur.reduce(function (s, x) {
          return s + x;
        }, 0) / cur.length
      );
      cur = [sorted[i]];
    }
  }
  clusters.push(
    cur.reduce(function (s, x) {
      return s + x;
    }, 0) / cur.length
  );
  return clusters;
}

function structureBias(swings) {
  var hs = swings.highs;
  var ls = swings.lows;
  if (hs.length < 2 || ls.length < 2) return "RANGE";
  var lastH = hs[hs.length - 1].price;
  var prevH = hs[hs.length - 2].price;
  var lastL = ls[ls.length - 1].price;
  var prevL = ls[ls.length - 2].price;
  if (lastH > prevH && lastL > prevL) return "BULLISH";
  if (lastH < prevH && lastL < prevL) return "BEARISH";
  if (lastH < prevH && lastL > prevL) return "CHOCH_UP";
  if (lastH > prevH && lastL < prevL) return "CHOCH_DOWN";
  return "RANGE";
}

function nearestLevels(price, levels, n) {
  return levels
    .map(function (lv) {
      return { level: lv, dist: Math.abs(lv - price) };
    })
    .sort(function (a, b) {
      return a.dist - b.dist;
    })
    .slice(0, n);
}

function detectBreakRetest(bars, level, tol) {
  if (!bars || bars.length < 8) return null;
  var brokenDown = false;
  var brokenUp = false;
  var breakIdx = -1;
  for (var i = 3; i < bars.length - 2; i++) {
    if (!brokenDown && !brokenUp) {
      if (bars[i].c < level - tol && bars[i - 1].c >= level - tol) {
        brokenDown = true;
        breakIdx = i;
      } else if (bars[i].c > level + tol && bars[i - 1].c <= level + tol) {
        brokenUp = true;
        breakIdx = i;
      }
    }
  }
  if (breakIdx < 0) return { state: "NO_BREAK", level: level };

  for (var j = breakIdx + 1; j < bars.length; j++) {
    var b = bars[j];
    if (brokenDown) {
      if (b.h >= level - tol && b.c < level) {
        var hold = j === bars.length - 1 || bars[bars.length - 1].c < level;
        return {
          state: hold ? "SELL_RETEST_HOLD" : "SELL_RETEST",
          dir: "SELL",
          level: level,
          breakIdx: breakIdx,
          retestIdx: j
        };
      }
    }
    if (brokenUp) {
      if (b.l <= level + tol && b.c > level) {
        var holdUp = j === bars.length - 1 || bars[bars.length - 1].c > level;
        return {
          state: holdUp ? "BUY_RETEST_HOLD" : "BUY_RETEST",
          dir: "BUY",
          level: level,
          breakIdx: breakIdx,
          retestIdx: j
        };
      }
    }
  }
  return {
    state: brokenDown ? "BROKEN_SUPPORT_WAIT_RETEST" : "BROKEN_RESISTANCE_WAIT_RETEST",
    dir: brokenDown ? "SELL" : "BUY",
    level: level,
    breakIdx: breakIdx
  };
}

function sastHour() {
  var d = new Date();
  return (d.getUTCHours() + 2) % 24;
}

function primaryWindowStatus() {
  var h = sastHour();
  var m = new Date().getUTCMinutes();
  if (h === 3 || (h === 2 && m >= 30) || (h >= 3 && h < 6)) {
    return { active: true, label: "PRIMARY WINDOW (03:00 SAST focus)", hour: h };
  }
  return {
    active: false,
    label: "Outside primary 03:00 SAST window — analysis still runs",
    hour: h
  };
}

/**
 * Structure-aware levels for Gold.
 * SL sits beyond the broken level + buffer so normal noise does not stop you out.
 * Min risk ~12 pts, max ~28 pts on XAU.
 */
function buildTradeLevels(dir, entry, brokenLevel) {
  var buffer = 8;
  var minRisk = 12;
  var maxRisk = 28;
  var sl;
  if (dir === "BUY") {
    // SL under broken resistance
    sl = (brokenLevel != null ? brokenLevel : entry) - buffer;
    if (entry - sl < minRisk) sl = entry - minRisk;
    if (entry - sl > maxRisk) sl = entry - maxRisk;
    var risk = entry - sl;
    return {
      entry: entry,
      sl: Math.round(sl * 100) / 100,
      partial: Math.round((entry + risk * 1.5) * 100) / 100,
      tp: Math.round((entry + risk * 2.5) * 100) / 100
    };
  }
  // SELL — SL above broken support
  sl = (brokenLevel != null ? brokenLevel : entry) + buffer;
  if (sl - entry < minRisk) sl = entry + minRisk;
  if (sl - entry > maxRisk) sl = entry + maxRisk;
  var riskS = sl - entry;
  return {
    entry: entry,
    sl: Math.round(sl * 100) / 100,
    partial: Math.round((entry - riskS * 1.5) * 100) / 100,
    tp: Math.round((entry - riskS * 2.5) * 100) / 100
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  var keys = collectKeys();
  if (!keys.length) {
    return res.status(500).json({
      ok: false,
      error: "TWELVE_DATA_API_KEY required for Gold strategy OHLC"
    });
  }

  try {
    var h4 = await fetchSeriesAnyKey(keys, "4h", 40);
    var h1 = await fetchSeriesAnyKey(keys, "1h", 50);
    var m15 = await fetchSeriesAnyKey(keys, "15min", 40);
    var m5 = await fetchSeriesAnyKey(keys, "5min", 40);

    if (!h4.length || !h1.length) {
      return res.status(502).json({ ok: false, error: "Insufficient OHLC data" });
    }

    var price = m5.length ? m5[m5.length - 1].c : h1[h1.length - 1].c;
    var sw4 = swingPoints(h4, 2, 2);
    var sw1 = swingPoints(h1, 2, 2);
    var tol = 1.2;

    var levels4 = clusterLevels(
      sw4.highs
        .map(function (x) {
          return x.price;
        })
        .concat(
          sw4.lows.map(function (x) {
            return x.price;
          })
        ),
      tol * 2
    );
    var levels1 = clusterLevels(
      sw1.highs
        .map(function (x) {
          return x.price;
        })
        .concat(
          sw1.lows.map(function (x) {
            return x.price;
          })
        ),
      tol
    );

    var merged = clusterLevels(levels4.concat(levels1), tol * 1.5);
    var near = nearestLevels(price, merged, 6);
    var bias4 = structureBias(sw4);
    var bias1 = structureBias(sw1);

    var setups = [];
    for (var i = 0; i < Math.min(3, near.length); i++) {
      var lv = near[i].level;
      var r15 = detectBreakRetest(m15, lv, tol);
      var r5 = detectBreakRetest(m5, lv, tol * 0.8);
      setups.push({ level: lv, m15: r15, m5: r5 });
    }

    var signal = null;
    for (var s = 0; s < setups.length; s++) {
      var st = setups[s];
      var m5s = st.m5 && st.m5.state;
      var m15s = st.m15 && st.m15.state;
      if (m5s === "SELL_RETEST_HOLD" || m5s === "BUY_RETEST_HOLD") {
        var dir = st.m5.dir;
        var aligned =
          dir === "SELL"
            ? bias4 === "BEARISH" || bias1 === "BEARISH" || bias4 === "CHOCH_DOWN"
            : bias4 === "BULLISH" || bias1 === "BULLISH" || bias4 === "CHOCH_UP";
        var levels = buildTradeLevels(dir, price, st.level);
        signal = {
          valid: true,
          dir: dir,
          phase: "5M_RETEST_HOLD",
          level: st.level,
          entry: levels.entry,
          tp: levels.tp,
          partial: levels.partial,
          sl: levels.sl,
          htfAligned: aligned,
          score: aligned ? 78 : 62,
          reason:
            dir +
            " after break of " +
            st.level.toFixed(2) +
            " + 5M retest hold. SL beyond level. 4H " +
            bias4 +
            " / 1H " +
            bias1 +
            (m15s ? ". 15M: " + m15s : "")
        };
        break;
      }
      if (
        !signal &&
        (m15s === "BROKEN_SUPPORT_WAIT_RETEST" ||
          m15s === "BROKEN_RESISTANCE_WAIT_RETEST" ||
          m5s === "BROKEN_SUPPORT_WAIT_RETEST" ||
          m5s === "BROKEN_RESISTANCE_WAIT_RETEST")
      ) {
        signal = {
          valid: false,
          dir: (st.m5 && st.m5.dir) || (st.m15 && st.m15.dir) || null,
          phase: "WAIT_RETEST",
          level: st.level,
          score: 45,
          reason: "Break seen — waiting for 5M retest hold before entry"
        };
      }
    }

    if (!signal) {
      signal = {
        valid: false,
        dir: null,
        phase: "SCAN",
        score: 30,
        reason: "No breakout+retest at priority levels. Watching 4H/1H AOI."
      };
    }

    var window = primaryWindowStatus();

    return res.status(200).json({
      ok: true,
      strategy: "Gold PA + Breakout & Retest + Structure (4H→1H→15M→5M)",
      market: "XAUUSD",
      at: new Date().toISOString(),
      price: price,
      window: window,
      htf: {
        bias4h: bias4,
        bias1h: bias1,
        swings4h: { highs: sw4.highs.slice(-4), lows: sw4.lows.slice(-4) },
        swings1h: { highs: sw1.highs.slice(-4), lows: sw1.lows.slice(-4) },
        areasOfInterest: near.map(function (n) {
          return {
            level: Math.round(n.level * 100) / 100,
            dist: Math.round(n.dist * 100) / 100
          };
        })
      },
      setups: setups.map(function (x) {
        return {
          level: Math.round(x.level * 100) / 100,
          m15: x.m15 && x.m15.state,
          m5: x.m5 && x.m5.state,
          dir: (x.m5 && x.m5.dir) || (x.m15 && x.m15.dir) || null
        };
      }),
      signal: signal
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};
