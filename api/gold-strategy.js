/**
 * ApexEdge Gold robot — 4H→1H→15M→5M breakout + retest
 * SL / TP / Partial from STRUCTURE only (not fixed pip widths)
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
  var values = (data.values || []).slice().reverse();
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
  return (new Date().getUTCHours() + 2) % 24;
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

function rnd(x) {
  return Math.round(x * 100) / 100;
}

/** Recent swing extreme on 5M around retest (price action invalidation) */
function retestSwingExtreme(m5, dir, retestIdx) {
  if (!m5 || !m5.length) return null;
  var from = Math.max(0, (retestIdx != null ? retestIdx : m5.length - 6) - 2);
  var to = m5.length;
  var lo = Infinity;
  var hi = -Infinity;
  for (var i = from; i < to; i++) {
    if (m5[i].l < lo) lo = m5[i].l;
    if (m5[i].h > hi) hi = m5[i].h;
  }
  if (dir === "BUY") return isFinite(lo) ? lo : null;
  return isFinite(hi) ? hi : null;
}

/** AOIs in trade direction sorted by distance from entry */
function targetsInDirection(entry, dir, aoiLevels) {
  var list = (aoiLevels || []).filter(function (lv) {
    if (dir === "BUY") return lv > entry + 1;
    return lv < entry - 1;
  });
  list.sort(function (a, b) {
    return dir === "BUY" ? a - b : b - a;
  });
  return list;
}

/**
 * Structure-based Entry / SL / Partial / TP
 *
 * BUY:
 *   SL  = under retest swing low OR under broken level (whichever is safer invalidation)
 *   Partial = first HTF AOI above
 *   TP  = second HTF AOI above (or next 1H swing high)
 * SELL: mirror
 */
function buildStructureLevels(opts) {
  var dir = opts.dir;
  var entry = opts.entry;
  var brokenLevel = opts.brokenLevel;
  var m5 = opts.m5;
  var retestIdx = opts.retestIdx;
  var aoiLevels = opts.aoiLevels || [];
  var swings1h = opts.swings1h || { highs: [], lows: [] };

  var spreadBuf = 2.5; // small buffer past structure for spread/wick
  var swing = retestSwingExtreme(m5, dir, retestIdx);

  var sl;
  var slNote;

  if (dir === "BUY") {
    // Invalidation = below retest low and below broken resistance
    var candidates = [];
    if (swing != null) candidates.push(swing);
    if (brokenLevel != null) candidates.push(brokenLevel);
    if (!candidates.length) candidates.push(entry - 15);
    sl = Math.min.apply(null, candidates) - spreadBuf;
    // Never put SL above entry
    if (sl >= entry) sl = entry - Math.max(10, Math.abs(entry - (brokenLevel || entry)) + spreadBuf);
    slNote = "SL under retest/broken structure";
  } else {
    var cands = [];
    if (swing != null) cands.push(swing);
    if (brokenLevel != null) cands.push(brokenLevel);
    if (!cands.length) cands.push(entry + 15);
    sl = Math.max.apply(null, cands) + spreadBuf;
    if (sl <= entry) sl = entry + Math.max(10, Math.abs((brokenLevel || entry) - entry) + spreadBuf);
    slNote = "SL above retest/broken structure";
  }

  var targets = targetsInDirection(entry, dir, aoiLevels);

  // Fallback targets from 1H swings if no AOI ahead
  if (targets.length < 2) {
    if (dir === "BUY") {
      swings1h.highs.forEach(function (h) {
        if (h.price > entry + 1) targets.push(h.price);
      });
      targets.sort(function (a, b) {
        return a - b;
      });
    } else {
      swings1h.lows.forEach(function (l) {
        if (l.price < entry - 1) targets.push(l.price);
      });
      targets.sort(function (a, b) {
        return b - a;
      });
    }
  }

  // Deduplicate close levels
  var uniq = [];
  targets.forEach(function (t) {
    if (!uniq.length || Math.abs(t - uniq[uniq.length - 1]) > 3) uniq.push(t);
  });
  targets = uniq;

  var partial;
  var tp;
  var tpNote;

  if (targets.length >= 2) {
    partial = targets[0];
    tp = targets[1];
    tpNote = "Partial @ first AOI, TP @ next AOI";
  } else if (targets.length === 1) {
    partial = targets[0];
    // extension beyond first target ~ equal to risk
    var risk = Math.abs(entry - sl);
    tp = dir === "BUY" ? targets[0] + risk * 0.8 : targets[0] - risk * 0.8;
    tpNote = "Partial @ AOI, TP extension past AOI";
  } else {
    // last resort: measured move from risk (still anchored to SL structure)
    var r = Math.abs(entry - sl);
    if (r < 8) r = 12;
    partial = dir === "BUY" ? entry + r * 1.2 : entry - r * 1.2;
    tp = dir === "BUY" ? entry + r * 2.2 : entry - r * 2.2;
    tpNote = "No forward AOI — measured move from structure risk";
  }

  // Sanity: TP must be beyond partial in direction
  if (dir === "BUY" && tp <= partial) tp = partial + Math.abs(entry - sl) * 0.5;
  if (dir === "SELL" && tp >= partial) tp = partial - Math.abs(entry - sl) * 0.5;

  return {
    entry: rnd(entry),
    sl: rnd(sl),
    partial: rnd(partial),
    tp: rnd(tp),
    slNote: slNote,
    tpNote: tpNote,
    riskPts: rnd(Math.abs(entry - sl))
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
    var near = nearestLevels(price, merged, 8);
    var aoiFlat = near.map(function (n) {
      return n.level;
    });
    var bias4 = structureBias(sw4);
    var bias1 = structureBias(sw1);

    var setups = [];
    for (var i = 0; i < Math.min(3, near.length); i++) {
      var lv = near[i].level;
      setups.push({
        level: lv,
        m15: detectBreakRetest(m15, lv, tol),
        m5: detectBreakRetest(m5, lv, tol * 0.8)
      });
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

        var levels = buildStructureLevels({
          dir: dir,
          entry: price,
          brokenLevel: st.level,
          m5: m5,
          retestIdx: st.m5.retestIdx,
          aoiLevels: aoiFlat,
          swings1h: sw1
        });

        signal = {
          valid: true,
          dir: dir,
          phase: "5M_RETEST_HOLD",
          level: st.level,
          entry: levels.entry,
          tp: levels.tp,
          partial: levels.partial,
          sl: levels.sl,
          riskPts: levels.riskPts,
          htfAligned: aligned,
          score: aligned ? 78 : 62,
          reason:
            dir +
            " retest hold @ " +
            st.level.toFixed(2) +
            ". " +
            levels.slNote +
            ". " +
            levels.tpNote +
            ". 4H " +
            bias4 +
            " / 1H " +
            bias1 +
            (m15s ? ". 15M " + m15s : "")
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
          reason: "Break of " + st.level.toFixed(2) + " — wait 5M retest hold before levels lock"
        };
      }
    }

    if (!signal) {
      signal = {
        valid: false,
        dir: null,
        phase: "SCAN",
        score: 30,
        reason: "No breakout+retest at priority AOI. Watching structure."
      };
    }

    return res.status(200).json({
      ok: true,
      strategy: "Gold PA + Breakout & Retest (structure SL/TP)",
      market: "XAUUSD",
      at: new Date().toISOString(),
      price: price,
      window: primaryWindowStatus(),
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
