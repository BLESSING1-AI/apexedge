/**
 * ApexEdge Gold FVG Intelligence Engine (Vercel bundle)
 */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.ApexFvgEngine = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var WEIGHTS = { htfAlign: 15, liquiditySweep: 15, bosChoch: 15, fvgQuality: 15, ifvgCe: 10, orderBlock: 10, premiumDiscount: 5, momentum: 5, riskReward: 10 };
  var SCORE_THRESHOLDS = { exceptional: 90, high: 80, conditional: 70 };
  var CONFIG = { minFvgAtrMult: 0.15, maxFvgAtrMult: 4.5, swingLeft: 2, swingRight: 2, equalTolAtr: 0.08, minRr: 1.2, maxEntryAtrAway: 1.8, spreadPtsDefault: 0.35 };
  function rnd(x, d) { d = d == null ? 2 : d; var p = Math.pow(10, d); return Math.round(Number(x) * p) / p; }
  function atr(bars, period) {
    period = period || 14; if (!bars || bars.length < period + 1) return null;
    var sum = 0;
    for (var i = bars.length - period; i < bars.length; i++) {
      var prev = bars[i - 1], b = bars[i];
      sum += Math.max(b.h - b.l, Math.abs(b.h - prev.c), Math.abs(b.l - prev.c));
    }
    return sum / period;
  }
  function ema(bars, period) {
    if (!bars || bars.length < period) return null;
    var k = 2 / (period + 1), e = bars[0].c;
    for (var i = 1; i < bars.length; i++) e = bars[i].c * k + e * (1 - k);
    return e;
  }
  function rsi(bars, period) {
    period = period || 14; if (!bars || bars.length < period + 1) return null;
    var gains = 0, losses = 0;
    for (var i = bars.length - period; i < bars.length; i++) {
      var d = bars[i].c - bars[i - 1].c;
      if (d >= 0) gains += d; else losses -= d;
    }
    if (losses === 0) return 100;
    return 100 - 100 / (1 + gains / losses);
  }
  function swingPoints(bars, left, right) {
    left = left || CONFIG.swingLeft; right = right || CONFIG.swingRight;
    var highs = [], lows = [];
    for (var i = left; i < bars.length - right; i++) {
      var isH = true, isL = true;
      for (var j = 1; j <= left; j++) { if (bars[i].h <= bars[i - j].h) isH = false; if (bars[i].l >= bars[i - j].l) isL = false; }
      for (var k = 1; k <= right; k++) { if (bars[i].h <= bars[i + k].h) isH = false; if (bars[i].l >= bars[i + k].l) isL = false; }
      if (isH) highs.push({ i: i, price: bars[i].h, t: bars[i].t || bars[i].time });
      if (isL) lows.push({ i: i, price: bars[i].l, t: bars[i].t || bars[i].time });
    }
    return { highs: highs, lows: lows };
  }
  function structureBias(swings) {
    var hs = swings.highs, ls = swings.lows;
    if (hs.length < 2 || ls.length < 2) return "RANGE";
    var lastH = hs[hs.length - 1].price, prevH = hs[hs.length - 2].price;
    var lastL = ls[ls.length - 1].price, prevL = ls[ls.length - 2].price;
    if (lastH > prevH && lastL > prevL) return "BULLISH";
    if (lastH < prevH && lastL < prevL) return "BEARISH";
    if (lastH < prevH && lastL > prevL) return "CHOCH_UP";
    if (lastH > prevH && lastL < prevL) return "CHOCH_DOWN";
    return "RANGE";
  }
  function detectBosChoch(bars, swings) {
    if (!bars || bars.length < 5) return { bos: null, choch: null, bias: "RANGE" };
    var bias = structureBias(swings), last = bars[bars.length - 1], bos = null, choch = null;
    var hs = swings.highs, ls = swings.lows;
    if (hs.length >= 2 && last.c > hs[hs.length - 2].price && bias !== "BULLISH") choch = { type: "CHOCH_UP", level: hs[hs.length - 2].price };
    if (ls.length >= 2 && last.c < ls[ls.length - 2].price && bias !== "BEARISH") choch = { type: "CHOCH_DOWN", level: ls[ls.length - 2].price };
    if (hs.length >= 1 && last.c > hs[hs.length - 1].price) bos = { type: "BOS_UP", level: hs[hs.length - 1].price };
    if (ls.length >= 1 && last.c < ls[ls.length - 1].price) bos = { type: "BOS_DOWN", level: ls[ls.length - 1].price };
    return { bos: bos, choch: choch, bias: bias };
  }
  function detectDisplacement(bars, atrVal) {
    if (!bars || bars.length < 3 || !atrVal) return null;
    var b = bars[bars.length - 1], body = Math.abs(b.c - b.o), range = b.h - b.l;
    if (range < atrVal * 0.8 || body < atrVal * 0.55) return null;
    return { dir: b.c > b.o ? "UP" : "DOWN", body: rnd(body), range: rnd(range), atrMult: rnd(body / atrVal, 2) };
  }
  function measureMitigation(bars, fromIdx, side, bottom, top) {
    var size = top - bottom; if (size <= 0) return { pct: 0, status: "INVALID", invalidated: true };
    var deepest = 0, invalidated = false;
    for (var i = fromIdx; i < bars.length; i++) {
      var b = bars[i];
      if (side === "BULL") {
        if (b.l <= bottom) { invalidated = true; deepest = size; break; }
        if (b.l < top) { var pen = top - Math.max(b.l, bottom); if (pen > deepest) deepest = pen; }
      } else {
        if (b.h >= top) { invalidated = true; deepest = size; break; }
        if (b.h > bottom) { var penB = Math.min(b.h, top) - bottom; if (penB > deepest) deepest = penB; }
      }
    }
    var pct = rnd((deepest / size) * 100, 1);
    var status = "UNTOUCHED";
    if (invalidated) status = "INVALIDATED";
    else if (pct >= 99) status = "FULLY_MITIGATED";
    else if (pct > 0) status = "PARTIAL";
    return { pct: pct, status: status, invalidated: invalidated };
  }
  function detectFvgs(bars, atrVal, tf) {
    var out = []; if (!bars || bars.length < 4) return out;
    atrVal = atrVal || atr(bars, 14) || 1;
    var minSize = atrVal * CONFIG.minFvgAtrMult, maxSize = atrVal * CONFIG.maxFvgAtrMult, end = bars.length - 1;
    for (var i = 2; i <= end; i++) {
      var c1 = bars[i - 2], c2 = bars[i - 1], c3 = bars[i];
      var bullGap = c3.l - c1.h, bearGap = c1.l - c3.h;
      if (bullGap >= minSize && bullGap <= maxSize) {
        var top = c3.l, bot = c1.h, ce = (top + bot) / 2, fill = measureMitigation(bars, i + 1, "BULL", bot, top);
        out.push({ id: "fvg-bull-" + tf + "-" + i + "-" + rnd(bot), type: "BULL_FVG", dir: "BUY", tf: tf, top: rnd(top), bottom: rnd(bot), ce: rnd(ce), size: rnd(bullGap), formedAt: c3.t || c3.time || null, formedIdx: i, displacement: rnd(Math.abs(c2.c - c2.o) / atrVal, 2), mitigationPct: fill.pct, status: fill.status, invalidated: fill.invalidated, method: "STANDARD_FVG" });
      }
      if (bearGap >= minSize && bearGap <= maxSize) {
        var topB = c1.l, botB = c3.h, ceB = (topB + botB) / 2, fillB = measureMitigation(bars, i + 1, "BEAR", botB, topB);
        out.push({ id: "fvg-bear-" + tf + "-" + i + "-" + rnd(topB), type: "BEAR_FVG", dir: "SELL", tf: tf, top: rnd(topB), bottom: rnd(botB), ce: rnd(ceB), size: rnd(bearGap), formedAt: c3.t || c3.time || null, formedIdx: i, displacement: rnd(Math.abs(c2.c - c2.o) / atrVal, 2), mitigationPct: fillB.pct, status: fillB.status, invalidated: fillB.invalidated, method: "STANDARD_FVG" });
      }
    }
    return out;
  }
  function detectIfvgs(bars, fvgs, atrVal) {
    var out = []; if (!bars || !fvgs || !fvgs.length) return out;
    atrVal = atrVal || 1; var last = bars[bars.length - 1];
    for (var i = 0; i < fvgs.length; i++) {
      var g = fvgs[i]; if (g.formedIdx == null || g.formedIdx >= bars.length - 2) continue;
      var broken = false, breakIdx = -1;
      for (var j = g.formedIdx + 1; j < bars.length; j++) {
        var c = bars[j];
        if (g.dir === "BUY" && c.c < g.bottom) { broken = true; breakIdx = j; break; }
        if (g.dir === "SELL" && c.c > g.top) { broken = true; breakIdx = j; break; }
      }
      if (!broken || breakIdx < 0) continue;
      var retest = null;
      for (var k = breakIdx + 1; k < bars.length; k++) {
        var rb = bars[k];
        if (g.dir === "BUY" && rb.h >= g.bottom && rb.c < g.bottom + atrVal * 0.15) { retest = { idx: k, dir: "SELL", level: g.bottom }; break; }
        if (g.dir === "SELL" && rb.l <= g.top && rb.c > g.top - atrVal * 0.15) { retest = { idx: k, dir: "BUY", level: g.top }; break; }
      }
      if (!retest) { out.push({ id: "ifvg-pending-" + g.id, sourceFvgId: g.id, status: "BROKEN_WAIT_RETEST", originalDir: g.dir, newDir: g.dir === "BUY" ? "SELL" : "BUY", top: g.top, bottom: g.bottom, ce: g.ce, breakIdx: breakIdx, tf: g.tf, method: "IFVG" }); continue; }
      var confirmed = (retest.dir === "SELL" && last.c < g.bottom + atrVal * 0.2) || (retest.dir === "BUY" && last.c > g.top - atrVal * 0.2);
      out.push({ id: "ifvg-" + g.id, sourceFvgId: g.id, status: confirmed ? "CONFIRMED" : "RETEST_FORMING", originalDir: g.dir, newDir: retest.dir, dir: retest.dir, top: g.top, bottom: g.bottom, ce: g.ce, level: retest.level, breakIdx: breakIdx, retestIdx: retest.idx, tf: g.tf, method: "IFVG" });
    }
    return out;
  }
  function liquidityLevels(bars, swings, atrVal) {
    atrVal = atrVal || 1; var tol = atrVal * CONFIG.equalTolAtr;
    var eqHighs = [], eqLows = [], hs = swings.highs || [], ls = swings.lows || [];
    for (var i = 0; i < hs.length; i++) for (var j = i + 1; j < hs.length; j++) if (Math.abs(hs[i].price - hs[j].price) <= tol) eqHighs.push({ price: rnd((hs[i].price + hs[j].price) / 2) });
    for (var a = 0; a < ls.length; a++) for (var b = a + 1; b < ls.length; b++) if (Math.abs(ls[a].price - ls[b].price) <= tol) eqLows.push({ price: rnd((ls[a].price + ls[b].price) / 2) });
    var dayHigh = -Infinity, dayLow = Infinity;
    for (var d = Math.max(0, bars.length - 96); d < bars.length; d++) { if (bars[d].h > dayHigh) dayHigh = bars[d].h; if (bars[d].l < dayLow) dayLow = bars[d].l; }
    var last = bars[bars.length - 1], sweeps = [];
    eqHighs.slice(-4).forEach(function (eh) { if (last.h > eh.price + tol * 0.5 && last.c < eh.price) sweeps.push({ side: "BUY_SIDE", type: "SWEEP_RECLAIM", level: eh.price }); });
    eqLows.slice(-4).forEach(function (el) { if (last.l < el.price - tol * 0.5 && last.c > el.price) sweeps.push({ side: "SELL_SIDE", type: "SWEEP_RECLAIM", level: el.price }); });
    if (isFinite(dayHigh) && last.h > dayHigh - tol && last.c < dayHigh) sweeps.push({ side: "BUY_SIDE", type: "PDH_SWEEP", level: rnd(dayHigh) });
    if (isFinite(dayLow) && last.l < dayLow + tol && last.c > dayLow) sweeps.push({ side: "SELL_SIDE", type: "PDL_SWEEP", level: rnd(dayLow) });
    return { equalHighs: eqHighs.slice(-6).map(function (x) { return x.price; }), equalLows: eqLows.slice(-6).map(function (x) { return x.price; }), previousDayHigh: isFinite(dayHigh) ? rnd(dayHigh) : null, previousDayLow: isFinite(dayLow) ? rnd(dayLow) : null, sweeps: sweeps };
  }
  function orderBlocks(bars, atrVal) {
    var obs = []; if (!bars || bars.length < 10) return obs; atrVal = atrVal || 1;
    for (var i = 3; i < bars.length - 1; i++) {
      var b = bars[i], next = bars[i + 1], body = Math.abs(next.c - next.o);
      if (body < atrVal * 0.7) continue;
      if (next.c > next.o && b.c < b.o) obs.push({ dir: "BUY", top: rnd(b.h), bottom: rnd(b.l), idx: i, type: "BULLISH_OB" });
      if (next.c < next.o && b.c > b.o) obs.push({ dir: "SELL", top: rnd(b.h), bottom: rnd(b.l), idx: i, type: "BEARISH_OB" });
    }
    return obs.slice(-8);
  }
  function premiumDiscount(bars, swings) {
    var hs = swings.highs || [], ls = swings.lows || [];
    if (!hs.length || !ls.length) return { zone: "UNKNOWN", eq: null };
    var rangeHigh = hs[hs.length - 1].price, rangeLow = ls[ls.length - 1].price;
    for (var i = Math.max(0, hs.length - 5); i < hs.length; i++) if (hs[i].price > rangeHigh) rangeHigh = hs[i].price;
    for (var j = Math.max(0, ls.length - 5); j < ls.length; j++) if (ls[j].price < rangeLow) rangeLow = ls[j].price;
    if (rangeHigh <= rangeLow) return { zone: "UNKNOWN", eq: null };
    var eq = (rangeHigh + rangeLow) / 2, price = bars[bars.length - 1].c;
    return { zone: price > eq ? "PREMIUM" : "DISCOUNT", eq: rnd(eq), rangeHigh: rnd(rangeHigh), rangeLow: rnd(rangeLow), position: rnd((price - rangeLow) / (rangeHigh - rangeLow), 3) };
  }
  function sessionLabel() {
    var h = (new Date().getUTCHours() + 2) % 24;
    if (h >= 9 && h < 12) return "LONDON";
    if (h >= 14 && h < 17) return "LONDON_NY_OVERLAP";
    if (h >= 14 && h < 21) return "NEW_YORK";
    if (h >= 2 && h < 9) return "ASIA";
    return "OFF_HOURS";
  }
  function marketCondition(bars, atrVal, liq) {
    if (!bars || bars.length < 20 || !atrVal) return { label: "UNAVAILABLE", reason: "Insufficient data" };
    var recent = bars.slice(-20);
    var avgRange = recent.reduce(function (s, b) { return s + (b.h - b.l); }, 0) / recent.length;
    var lastRange = recent[recent.length - 1].h - recent[recent.length - 1].l;
    var bias = structureBias(swingPoints(recent, 1, 1));
    if (liq && liq.sweeps && liq.sweeps.length) return { label: "LIQUIDITY_SWEEP", reason: "Active sweep/reclaim" };
    if (lastRange > atrVal * 1.6) return { label: "HIGH_VOL_EXPANSION", reason: "Range > 1.6 ATR" };
    if (bias === "BULLISH" || bias === "BEARISH") return { label: "TRENDING", reason: "Structure " + bias };
    if (avgRange < atrVal * 0.55) return { label: "RANGING", reason: "Compressed range" };
    return { label: "UNCLEAR", reason: "No clear regime" };
  }
  function scoreSetup(ctx) {
    var parts = [], total = 0;
    function add(key, pts, why) { var w = WEIGHTS[key] || 0; var got = Math.max(0, Math.min(w, pts)); parts.push({ component: key, weight: w, points: rnd(got, 1), why: why }); total += got; }
    if (ctx.htfBias === ctx.dir || ctx.htfBias === "CHOCH_" + (ctx.dir === "BUY" ? "UP" : "DOWN")) add("htfAlign", 15, "HTF aligns (" + ctx.htfBias + ")");
    else if (ctx.htfBias === "RANGE") add("htfAlign", 6, "HTF ranging"); else add("htfAlign", 0, "HTF opposes (" + ctx.htfBias + ")");
    var sweepOk = (ctx.sweeps || []).some(function (s) { return (ctx.dir === "BUY" && s.side === "SELL_SIDE") || (ctx.dir === "SELL" && s.side === "BUY_SIDE"); });
    add("liquiditySweep", sweepOk ? 15 : 0, sweepOk ? "Sweep+reclaim supports" : "No supportive sweep");
    if (ctx.choch && ((ctx.dir === "BUY" && ctx.choch.type === "CHOCH_UP") || (ctx.dir === "SELL" && ctx.choch.type === "CHOCH_DOWN"))) add("bosChoch", 15, "CHoCH " + ctx.choch.type);
    else if (ctx.bos && ((ctx.dir === "BUY" && ctx.bos.type === "BOS_UP") || (ctx.dir === "SELL" && ctx.bos.type === "BOS_DOWN"))) add("bosChoch", 12, "BOS " + ctx.bos.type);
    else add("bosChoch", 3, "No clear BOS/CHoCH");
    var fq = 0, fqWhy = "Weak FVG";
    if (ctx.fvg) { if (ctx.fvg.status === "UNTOUCHED" || ctx.fvg.status === "PARTIAL") { fq = 8; fqWhy = "FVG " + ctx.fvg.status; } if (ctx.fvg.displacement >= 0.7) { fq += 5; fqWhy += ", disp " + ctx.fvg.displacement; } else fq += 2; if (ctx.fvg.mitigationPct < 50) fq += 2; }
    add("fvgQuality", fq, fqWhy);
    if (ctx.ifvg && ctx.ifvg.status === "CONFIRMED") add("ifvgCe", 10, "Confirmed IFVG");
    else if (ctx.ceTouch) add("ifvgCe", 6, "CE interaction");
    else if (ctx.ifvg && ctx.ifvg.status === "RETEST_FORMING") add("ifvgCe", 4, "IFVG retest forming");
    else add("ifvgCe", 0, "No IFVG/CE");
    add("orderBlock", ctx.obConfluence ? 10 : 0, ctx.obConfluence ? "OB overlap" : "No OB");
    if (ctx.dir === "BUY" && ctx.pdZone === "DISCOUNT") add("premiumDiscount", 5, "Buy discount");
    else if (ctx.dir === "SELL" && ctx.pdZone === "PREMIUM") add("premiumDiscount", 5, "Sell premium");
    else if (ctx.pdZone === "UNKNOWN") add("premiumDiscount", 2, "PD unknown"); else add("premiumDiscount", 0, "Wrong side of EQ");
    if (ctx.rsi != null) {
      if (ctx.dir === "BUY" && ctx.rsi > 45 && ctx.rsi < 70) add("momentum", 5, "RSI " + rnd(ctx.rsi, 1));
      else if (ctx.dir === "SELL" && ctx.rsi < 55 && ctx.rsi > 30) add("momentum", 5, "RSI " + rnd(ctx.rsi, 1));
      else add("momentum", 1, "RSI " + rnd(ctx.rsi, 1));
    } else add("momentum", 0, "RSI unavailable");
    if (ctx.rr != null && ctx.rr >= 2.5) add("riskReward", 10, "RR " + rnd(ctx.rr, 2));
    else if (ctx.rr != null && ctx.rr >= CONFIG.minRr) add("riskReward", 7, "RR " + rnd(ctx.rr, 2));
    else if (ctx.rr != null) add("riskReward", 2, "RR weak"); else add("riskReward", 0, "RR n/a");
    total = rnd(total, 1);
    var grade = "NO_SETUP";
    if (total >= SCORE_THRESHOLDS.exceptional) grade = "EXCEPTIONAL";
    else if (total >= SCORE_THRESHOLDS.high) grade = "HIGH";
    else if (total >= SCORE_THRESHOLDS.conditional) grade = "CONDITIONAL";
    return { score: total, grade: grade, parts: parts, thresholds: SCORE_THRESHOLDS, weights: WEIGHTS };
  }
  function buildTradePlan(dir, price, fvg, atrVal, liq, pd) {
    atrVal = atrVal || 5; var entryLow, entryHigh, sl, invalidation;
    if (dir === "BUY") { entryLow = fvg ? fvg.bottom : price - atrVal * 0.3; entryHigh = fvg ? fvg.ce : price; invalidation = fvg ? fvg.bottom - atrVal * 0.15 : price - atrVal * 0.9; sl = invalidation; }
    else { entryHigh = fvg ? fvg.top : price + atrVal * 0.3; entryLow = fvg ? fvg.ce : price; invalidation = fvg ? fvg.top + atrVal * 0.15 : price + atrVal * 0.9; sl = invalidation; }
    var entry = (entryLow + entryHigh) / 2, risk = Math.abs(entry - sl);
    if (risk < atrVal * 0.25) risk = atrVal * 0.4;
    var tp1, tp2, tp3;
    if (dir === "BUY") { tp1 = entry + risk * 1.2; tp2 = entry + risk * 2.0; tp3 = entry + risk * 3.0; if (liq && liq.previousDayHigh && liq.previousDayHigh > entry) tp2 = Math.min(tp2, liq.previousDayHigh); }
    else { tp1 = entry - risk * 1.2; tp2 = entry - risk * 2.0; tp3 = entry - risk * 3.0; if (liq && liq.previousDayLow && liq.previousDayLow < entry) tp2 = Math.max(tp2, liq.previousDayLow); }
    var rr = risk > 0 ? Math.abs(tp2 - entry) / risk : null;
    return { entryZone: [rnd(Math.min(entryLow, entryHigh)), rnd(Math.max(entryLow, entryHigh))], entry: rnd(entry), sl: rnd(sl), invalidation: rnd(invalidation), tp1: rnd(tp1), tp2: rnd(tp2), tp3: rnd(tp3), riskPts: rnd(risk), rr: rr != null ? rnd(rr, 2) : null, spreadEstimate: CONFIG.spreadPtsDefault, tooFarFromEntry: Math.abs(price - entry) > atrVal * CONFIG.maxEntryAtrAway, fvgBounds: fvg ? { top: fvg.top, bottom: fvg.bottom, ce: fvg.ce } : null };
  }
  function analyzeGold(barsByTf) {
    var result = { ok: true, symbol: "XAUUSD", at: new Date().toISOString(), engine: "gold-fvg-intelligence-v1", disclaimer: "Analytical decision-support only. Not automated execution. Not financial advice." };
    var m15 = barsByTf.M15 || [], h1 = barsByTf.H1 || [], h4 = barsByTf.H4 || [], m5 = barsByTf.M5 || [], d1 = barsByTf.D1 || [];
    if (m15.length < 30 && h1.length < 30) { result.ok = false; result.error = "Insufficient OHLC for FVG analysis"; return result; }
    var primary = m15.length >= 30 ? m15 : h1, primaryTf = m15.length >= 30 ? "M15" : "H1";
    var atrP = atr(primary, 14), atrH1 = atr(h1.length ? h1 : primary, 14) || atrP, price = primary[primary.length - 1].c;
    var swP = swingPoints(primary), swH1 = swingPoints(h1.length ? h1 : primary), swH4 = swingPoints(h4.length ? h4 : h1.length ? h1 : primary);
    var structP = detectBosChoch(primary, swP), structH1 = detectBosChoch(h1.length ? h1 : primary, swH1), structH4 = detectBosChoch(h4.length ? h4 : primary, swH4);
    var disp = detectDisplacement(primary, atrP);
    var fvgsM15 = detectFvgs(primary, atrP, primaryTf), fvgsH1 = h1.length ? detectFvgs(h1, atrH1, "H1") : [];
    var activeFvgs = fvgsM15.filter(function (g) { return !g.invalidated && g.status !== "FULLY_MITIGATED"; }).slice(-12);
    var ifvgs = detectIfvgs(primary, fvgsM15, atrP), liq = liquidityLevels(primary, swP, atrP), obs = orderBlocks(primary, atrP), pd = premiumDiscount(primary, swH1);
    var rsiV = rsi(primary, 14), ema21 = ema(primary, 21), condition = marketCondition(primary, atrP, liq), session = sessionLabel();
    var setups = [], candidates = [];
    activeFvgs.slice(-6).forEach(function (g) { candidates.push({ kind: "FVG", fvg: g, dir: g.dir }); });
    ifvgs.forEach(function (iv) {
      if (iv.status === "CONFIRMED" || iv.status === "RETEST_FORMING")
        candidates.push({ kind: "IFVG", fvg: { top: iv.top, bottom: iv.bottom, ce: iv.ce, status: iv.status, displacement: 1, mitigationPct: 0, type: iv.newDir === "BUY" ? "BULL_FVG" : "BEAR_FVG" }, dir: iv.newDir || iv.dir, ifvg: iv });
    });
    candidates.forEach(function (cand) {
      var dir = cand.dir, plan = buildTradePlan(dir, price, cand.fvg, atrP, liq, pd);
      if (plan.tooFarFromEntry) return;
      var obHit = obs.some(function (ob) { return ob.dir === dir && !(ob.top < cand.fvg.bottom || ob.bottom > cand.fvg.top); });
      var last = primary[primary.length - 1], ceTouch = cand.fvg && cand.fvg.ce != null && last.l <= cand.fvg.ce && last.h >= cand.fvg.ce && Math.abs(last.c - cand.fvg.ce) < (atrP || 1) * 0.35;
      var scored = scoreSetup({ dir: dir, htfBias: structH4.bias || structH1.bias, sweeps: liq.sweeps, bos: structP.bos, choch: structP.choch || structH1.choch, fvg: cand.fvg, ifvg: cand.ifvg, ceTouch: ceTouch, obConfluence: obHit, pdZone: pd.zone, rsi: rsiV, rr: plan.rr });
      var valid = true, reject = [];
      if (scored.score < SCORE_THRESHOLDS.conditional) { valid = false; reject.push("Score below conditional threshold"); }
      if (plan.rr != null && plan.rr < CONFIG.minRr) { valid = false; reject.push("RR below minimum"); }
      if (cand.fvg && cand.fvg.invalidated) { valid = false; reject.push("FVG invalidated"); }
      var lifecycle = "FORMING";
      if (cand.kind === "IFVG" && cand.ifvg && cand.ifvg.status === "CONFIRMED") lifecycle = "CONFIRMED";
      else if (cand.fvg && cand.fvg.status === "UNTOUCHED") lifecycle = "CONFIRMED";
      else if (cand.fvg && cand.fvg.status === "PARTIAL") lifecycle = "WAITING_FOR_RETEST";
      setups.push({ id: (cand.ifvg && cand.ifvg.id) || cand.fvg.id, dir: dir, method: cand.kind, score: scored.score, grade: scored.grade, scoreBreakdown: scored.parts, valid: valid, rejectReasons: reject, lifecycle: lifecycle, plan: plan, fvg: cand.fvg, ifvg: cand.ifvg || null, confirmations: { htfBias: structH4.bias || structH1.bias, structure: structP, liquiditySweeps: liq.sweeps, orderBlock: obHit, ceTouch: ceTouch, pdZone: pd.zone, rsi: rsiV != null ? rnd(rsiV, 1) : null, ema21: ema21 != null ? rnd(ema21) : null, displacement: disp } });
    });
    setups.sort(function (a, b) { return b.score - a.score; });
    var qualified = setups.filter(function (s) { return s.valid && s.score >= SCORE_THRESHOLDS.conditional; });
    result.price = rnd(price); result.atr = atrP != null ? rnd(atrP) : null; result.session = session; result.condition = condition;
    result.bias = { primary: structP.bias, h1: structH1.bias, h4: structH4.bias, aligned: ((structH4.bias === "BULLISH" || structH4.bias === "CHOCH_UP") && (structH1.bias === "BULLISH" || structH1.bias === "CHOCH_UP")) ? "BULLISH" : ((structH4.bias === "BEARISH" || structH4.bias === "CHOCH_DOWN") && (structH1.bias === "BEARISH" || structH1.bias === "CHOCH_DOWN")) ? "BEARISH" : "MIXED" };
    result.fvgs = { active: activeFvgs, h1: fvgsH1.filter(function (g) { return !g.invalidated && g.status !== "FULLY_MITIGATED"; }).slice(-8), count: activeFvgs.length };
    result.ifvgs = ifvgs; result.liquidity = liq; result.orderBlocks = obs.slice(-5); result.premiumDiscount = pd;
    result.momentum = { rsi: rsiV != null ? rnd(rsiV, 1) : null, ema21: ema21 != null ? rnd(ema21) : null, displacement: disp };
    result.setups = setups.slice(0, 8); result.best = qualified.length ? qualified[0] : null;
    result.chart = { bullFvgs: activeFvgs.filter(function (g) { return g.dir === "BUY"; }), bearFvgs: activeFvgs.filter(function (g) { return g.dir === "SELL"; }), ceLevels: activeFvgs.map(function (g) { return { price: g.ce, id: g.id }; }), ifvgZones: ifvgs.filter(function (x) { return x.status === "CONFIRMED" || x.status === "RETEST_FORMING"; }), bos: structP.bos, choch: structP.choch, sweeps: liq.sweeps };
    result.meta = { primaryTf: primaryTf, bars: { M15: m15.length, H1: h1.length, H4: h4.length, M5: m5.length, D1: d1.length }, weights: WEIGHTS, thresholds: SCORE_THRESHOLDS, config: { minRr: CONFIG.minRr, minFvgAtrMult: CONFIG.minFvgAtrMult } };
    return result;
  }
  return { analyzeGold: analyzeGold, detectFvgs: detectFvgs, detectIfvgs: detectIfvgs, measureMitigation: measureMitigation, swingPoints: swingPoints, structureBias: structureBias, detectBosChoch: detectBosChoch, liquidityLevels: liquidityLevels, scoreSetup: scoreSetup, buildTradePlan: buildTradePlan, atr: atr, rsi: rsi, ema: ema, WEIGHTS: WEIGHTS, SCORE_THRESHOLDS: SCORE_THRESHOLDS, CONFIG: CONFIG };
});
