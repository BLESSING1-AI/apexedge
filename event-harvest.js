/**
 * ApexEdge News — pure PRICE ACTION for events (FOMC-aware)
 * Day lock. KILLED / MISSED. No broken strings.
 */
(function (global) {
  "use strict";

  var STORAGE = "apexedge_news_day_lock_v3";
  var state = { lastPlan: null, timer: null, calAt: 0 };

  function $(id) {
    return document.getElementById(id);
  }

  function dayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }

  function loadLocks() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORAGE) || "{}");
      if (!raw || raw.day !== dayKey()) return {};
      return raw.locks || {};
    } catch (e) {
      return {};
    }
  }

  function saveLocks(locks) {
    try {
      localStorage.setItem(STORAGE, JSON.stringify({ day: dayKey(), locks: locks }));
    } catch (e) {}
  }

  function fmtCountdown(ms) {
    if (ms == null || isNaN(ms)) return "—";
    var sign = ms < 0 ? "ago " : "in ";
    var abs = Math.abs(ms);
    var h = Math.floor(abs / 3600000);
    var m = Math.floor((abs % 3600000) / 60000);
    var s = Math.floor((abs % 60000) / 1000);
    if (h > 0) return sign + h + "h " + m + "m";
    if (m > 0) return sign + m + "m " + s + "s";
    return sign + s + "s";
  }

  function eventTs(ev) {
    if (!ev) return 0;
    if (ev.timestamp) return Number(ev.timestamp);
    var t = ev.datetime || ev.time;
    return t ? new Date(t).getTime() : 0;
  }

  function classify(ev) {
    var name = String((ev && (ev.name || ev.event)) || "").toUpperCase();
    var imp = String((ev && (ev.importance || "")) || "").toUpperCase();
    if (/NFP|NON-?FARM|\bCPI\b|FOMC|MINUTES|CORE PCE|PAYROLL|INTEREST RATE|FED\b|FEDERAL FUNDS|POWELL|WARSH/.test(name))
      return "CRITICAL";
    if (/GDP|PPI|RETAIL|JOBLESS|CLAIMS|ISM|PMI|UNEMPLOYMENT|EIA|CRUDE|HOME SALES|LEADING/.test(name))
      return "HIGH";
    if (imp === "HIGH" || imp === "CRITICAL" || imp === "3" || imp === "2") return "HIGH";
    return "MEDIUM";
  }

  function isFomc(ev) {
    var name = String((ev && (ev.name || ev.event)) || "").toUpperCase();
    return /FOMC|FED INTEREST|FEDERAL FUNDS|INTEREST RATE DECISION|FOMC STATEMENT|FOMC PRESS/.test(name);
  }

  function isUsdGoldRelevant(ev) {
    var cur = String((ev && ev.currency) || "").toUpperCase();
    var name = String((ev && (ev.name || ev.event)) || "").toUpperCase();
    if (cur === "USD") return true;
    if (/FOMC|FED|NFP|CPI|PPI|JOBLESS|GDP|POWELL|WARSH|TREASURY|ISM|PMI/.test(name)) return true;
    return false;
  }

  function pickEvent(list) {
    var now = Date.now();
    var startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    var dayStart = startOfDay.getTime();
    var dayEnd = dayStart + 24 * 3600000;

    var today = [];
    var upcoming = [];
    var fomcToday = null;

    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var ts = eventTs(e);
      if (!ts) continue;
      var lvl = classify(e);
      if (lvl !== "HIGH" && lvl !== "CRITICAL") continue;
      if (!isUsdGoldRelevant(e)) continue;
      var full = Object.assign({}, e, {
        name: e.event || e.name,
        timestamp: ts,
        level: lvl
      });
      if (ts >= dayStart && ts < dayEnd) {
        today.push(full);
        if (isFomc(full)) {
          if (!fomcToday || /INTEREST RATE|FEDERAL FUNDS/.test(String(full.name || "").toUpperCase())) {
            fomcToday = full;
          }
        }
      }
      if (ts >= now - 4 * 3600000 && ts <= now + 7 * 24 * 3600000) upcoming.push(full);
    }

    today.sort(function (a, b) {
      return a.timestamp - b.timestamp;
    });
    upcoming.sort(function (a, b) {
      return a.timestamp - b.timestamp;
    });

    if (fomcToday) return { focus: fomcToday, today: today, upcoming: upcoming };

    var nextToday = null;
    var lastToday = null;
    for (var j = 0; j < today.length; j++) {
      if (today[j].timestamp >= now - 10 * 60000) {
        if (!nextToday) nextToday = today[j];
      } else {
        lastToday = today[j];
      }
    }
    if (nextToday) return { focus: nextToday, today: today, upcoming: upcoming };
    if (lastToday && now - lastToday.timestamp < 18 * 3600000)
      return { focus: lastToday, today: today, upcoming: upcoming };
    if (upcoming.length) return { focus: upcoming[0], today: today, upcoming: upcoming };
    if (today.length) return { focus: today[today.length - 1], today: today, upcoming: upcoming };
    return { focus: null, today: today, upcoming: upcoming };
  }

  async function ensureCalendar() {
    var now = Date.now();
    var existing = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    if (existing.length && now - state.calAt < 20000) return existing;
    try {
      var r = await fetch("/api/calendar?_=" + now);
      var d = await r.json();
      var raw = (d && d.events) || [];
      var list = [];
      for (var i = 0; i < raw.length; i++) {
        var ev = raw[i];
        var t = ev.timestamp || new Date(ev.time || ev.datetime || 0).getTime();
        if (!t || isNaN(t)) continue;
        list.push({
          name: ev.name || ev.event || "Event",
          event: ev.name || ev.event || "Event",
          time: ev.time || new Date(t).toISOString(),
          datetime: ev.datetime || new Date(t).toISOString(),
          timestamp: t,
          currency: ev.currency || "USD",
          importance: String(ev.importance || "").toUpperCase(),
          actual: ev.actual,
          forecast: ev.forecast,
          previous: ev.previous
        });
      }
      list.sort(function (a, b) {
        return a.timestamp - b.timestamp;
      });
      global.ALL_EVENTS = list;
      global._aeLastCalendarEvents = list;
      state.calAt = now;
      return list;
    } catch (e) {
      return existing;
    }
  }

  function getPrice() {
    var term = global.ApexTerminal && global.ApexTerminal.state;
    if (term && term.quote && term.quote.price != null) return Number(term.quote.price);
    return null;
  }

  function getCandles() {
    var term = global.ApexTerminal && global.ApexTerminal.state;
    return (term && term.candles) || [];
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

  function priceActionRead(candles) {
    if (!candles || candles.length < 20) {
      return { bias: null, pattern: null, swingHigh: null, swingLow: null, displacement: null, a: null };
    }
    var lb = 3;
    var highs = [];
    var lows = [];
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
    var rh = highs.slice(-3);
    var rl = lows.slice(-3);
    var last = candles[candles.length - 1];
    var a = atr(candles, 14) || last.close * 0.001;
    var hh = rh.length >= 2 && rh[rh.length - 1].price > rh[rh.length - 2].price;
    var hl = rl.length >= 2 && rl[rl.length - 1].price > rl[rl.length - 2].price;
    var ll = rl.length >= 2 && rl[rl.length - 1].price < rl[rl.length - 2].price;
    var lh = rh.length >= 2 && rh[rh.length - 1].price < rh[rh.length - 2].price;
    var swingHigh = rh.length
      ? rh[rh.length - 1].price
      : Math.max.apply(
          null,
          candles.slice(-15).map(function (c) {
            return c.high;
          })
        );
    var swingLow = rl.length
      ? rl[rl.length - 1].price
      : Math.min.apply(
          null,
          candles.slice(-15).map(function (c) {
            return c.low;
          })
        );

    var body = Math.abs(last.close - last.open);
    var range = last.high - last.low || 1;
    var bodyRatio = body / range;
    var dispDir = null;
    if (bodyRatio >= 0.55 && body > a * 0.55) {
      dispDir = last.close > last.open ? "BUY" : last.close < last.open ? "SELL" : null;
    }

    var bias = null;
    var pattern = null;
    if (hh && hl) {
      bias = "BUY";
      pattern = "HH → HL";
    } else if (ll && lh) {
      bias = "SELL";
      pattern = "LL → LH";
    } else if (last.close > swingHigh + a * 0.08 && bodyRatio >= 0.5) {
      bias = "BUY";
      pattern = "Bullish BOS";
    } else if (last.close < swingLow - a * 0.08 && bodyRatio >= 0.5) {
      bias = "SELL";
      pattern = "Bearish BOS";
    } else if (hh) {
      bias = "BUY";
      pattern = "Higher high";
    } else if (ll) {
      bias = "SELL";
      pattern = "Lower low";
    } else if (dispDir) {
      bias = dispDir;
      pattern = "Displacement " + dispDir;
    }

    if (!bias) {
      var slice = candles.slice(-12);
      var hi = -Infinity;
      var lo = Infinity;
      for (var k = 0; k < slice.length; k++) {
        if (slice[k].high > hi) hi = slice[k].high;
        if (slice[k].low < lo) lo = slice[k].low;
      }
      var mid = (hi + lo) / 2;
      if (last.close > mid + a * 0.15) {
        bias = "BUY";
        pattern = "Holding above range mid";
      } else if (last.close < mid - a * 0.15) {
        bias = "SELL";
        pattern = "Holding below range mid";
      }
    }

    return {
      bias: bias,
      pattern: pattern,
      swingHigh: swingHigh,
      swingLow: swingLow,
      displacement: dispDir,
      a: a
    };
  }

  function detectSpike(candles, releaseTs, price) {
    if (!candles || candles.length < 3 || !releaseTs) return null;
    var relSec = Math.floor(releaseTs / 1000);
    var pre = null;
    var post = [];
    for (var i = 0; i < candles.length; i++) {
      var t = Number(candles[i].time);
      if (t <= relSec) pre = candles[i];
      if (t >= relSec - 120 && t <= relSec + 1800) post.push(candles[i]);
    }
    if (!pre) pre = candles[Math.max(0, candles.length - 8)];
    if (!post.length) post = candles.slice(-5);
    var openRef = pre ? Number(pre.close) : Number(post[0].open);
    var last = price != null ? Number(price) : Number(post[post.length - 1].close);
    var hi = -Infinity;
    var lo = Infinity;
    for (var j = 0; j < post.length; j++) {
      if (post[j].high > hi) hi = post[j].high;
      if (post[j].low < lo) lo = post[j].low;
    }
    var up = hi - openRef;
    var dn = openRef - lo;
    var net = last - openRef;
    var a = atr(candles, 14) || openRef * 0.001;
    if (Math.abs(net) < a * 0.15 && up < a * 0.25 && dn < a * 0.25) return null;
    if (net > 0 && up >= dn * 0.6) return "BUY";
    if (net < 0 && dn >= up * 0.6) return "SELL";
    if (up > dn * 1.1) return "BUY";
    if (dn > up * 1.1) return "SELL";
    return net > 0 ? "BUY" : net < 0 ? "SELL" : null;
  }

  function resultFromPrice(dir, entryPx, price, a) {
    if (!dir || entryPx == null || price == null) return null;
    var move = Number(price) - Number(entryPx);
    var thresh = a != null && a > 0 ? a * 0.2 : Math.abs(Number(entryPx)) * 0.00035;
    if (dir === "BUY") {
      if (move > thresh) return "KILLED";
      if (move < -thresh) return "MISSED";
      return "FLAT";
    }
    if (dir === "SELL") {
      if (move < -thresh) return "KILLED";
      if (move > thresh) return "MISSED";
      return "FLAT";
    }
    return null;
  }

  function buildPaLevels(dir, price, pa) {
    if (dir !== "BUY" && dir !== "SELL") {
      return { entry: null, sl: null, tp1: null, tp2: null };
    }
    var px = price != null ? Number(price) : null;
    if (px == null || isNaN(px)) return { entry: null, sl: null, tp1: null, tp2: null };
    var a = (pa && pa.a) || px * 0.001;
    var entry = px;
    var sl;
    var tp1;
    var tp2;
    if (dir === "BUY") {
      sl = pa && pa.swingLow != null ? Math.min(pa.swingLow, entry - a * 0.35) : entry - a * 0.9;
      if (entry - sl > a * 1.35) sl = entry - a * 1.35;
      if (entry - sl < a * 0.35) sl = entry - a * 0.35;
      var riskB = entry - sl;
      tp1 = entry + riskB * 1.8;
      tp2 = entry + riskB * 3.0;
      if (pa && pa.swingHigh != null && pa.swingHigh > tp1) tp1 = pa.swingHigh;
    } else {
      sl = pa && pa.swingHigh != null ? Math.max(pa.swingHigh, entry + a * 0.35) : entry + a * 0.9;
      if (sl - entry > a * 1.35) sl = entry + a * 1.35;
      if (sl - entry < a * 0.35) sl = entry + a * 0.35;
      var riskS = sl - entry;
      tp1 = entry - riskS * 1.8;
      tp2 = entry - riskS * 3.0;
      if (pa && pa.swingLow != null && pa.swingLow < tp1) tp1 = pa.swingLow;
    }
    return {
      entry: Math.round(entry * 100) / 100,
      sl: Math.round(sl * 100) / 100,
      tp1: Math.round(tp1 * 100) / 100,
      tp2: Math.round(tp2 * 100) / 100
    };
  }

  function buildOrders(dir, price, pa, phase, isCritical) {
    if (dir !== "BUY" && dir !== "SELL") {
      return {
        firstMove: "WAIT",
        how: isCritical
          ? "FOMC window — wait for the first clear price impulse after the decision, then lock with structure."
          : "No clear price-action direction yet. Wait for structure or the first impulse after the print.",
        entry: null,
        sl: null,
        tp1: null,
        tp2: null
      };
    }
    var lv = buildPaLevels(dir, price, pa);
    var how =
      dir === "BUY"
        ? "Price action: BUY. Structure leans bullish. Entry at market / retest, stop below structure, targets 1.8R / 3R."
        : "Price action: SELL. Structure leans bearish. Entry at market / retest, stop above structure, targets 1.8R / 3R.";
    if (phase === "LIVE MOVE" || phase === "AFTER NEWS") {
      how =
        dir === "BUY"
          ? "News is out. First impulse / structure = BUY. Ride upside while higher lows hold."
          : "News is out. First impulse / structure = SELL. Ride downside while lower highs hold.";
    } else if (phase === "ALMOST TIME" || phase === "GET READY") {
      how =
        dir === "BUY"
          ? "Release soon. Pre-event structure is BUY — confirm with the first post-print candle."
          : "Release soon. Pre-event structure is SELL — confirm with the first post-print candle.";
    }
    return {
      firstMove: dir,
      how: how,
      entry: lv.entry,
      sl: lv.sl,
      tp1: lv.tp1,
      tp2: lv.tp2
    };
  }

  function resolveDirection(ev, candles, price, mins, pa) {
    var locks = loadLocks();
    var ek = String(ev.name || "") + "_" + ev.timestamp;
    var locked = locks[ek];

    if (locked && (locked.dir === "BUY" || locked.dir === "SELL")) {
      return {
        dir: locked.dir,
        locked: true,
        entryPx: locked.entryPx,
        source: locked.source || "LOCKED PA"
      };
    }

    var dir = null;
    var source = "";
    var critical = classify(ev) === "CRITICAL" || isFomc(ev);

    if (mins <= 0) {
      var spike = detectSpike(candles, ev.timestamp, price);
      if (spike) {
        dir = spike;
        source = "PRICE REACTION";
      }
    }

    if (!dir && pa && pa.bias) {
      dir = pa.bias;
      source = "STRUCTURE " + (pa.pattern || pa.bias);
    }

    var lockWindow = critical ? 360 : 120;
    if (dir && mins <= lockWindow) {
      locks[ek] = {
        dir: dir,
        entryPx: price != null ? Number(price) : null,
        source: source,
        lockedAt: Date.now(),
        eventName: ev.name,
        eventTs: ev.timestamp
      };
      saveLocks(locks);
      return { dir: dir, locked: true, entryPx: locks[ek].entryPx, source: source };
    }

    return { dir: dir, locked: false, entryPx: price, source: source || "LIVE PA" };
  }

  function buildPlan() {
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var symbol = (term && term.symbol) || "XAUUSD";
    var candles = getCandles();
    var price = getPrice();
    var pa = priceActionRead(candles);
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var picked = pickEvent(list);
    var ev = picked.focus;

    if (!ev) {
      var dir0 = pa.bias || "WAIT";
      return {
        noEvent: true,
        bias: pa.bias,
        symbol: symbol,
        price: price,
        today: picked.today || [],
        pa: pa,
        orders: buildOrders(dir0, price, pa, "WAITING", false)
      };
    }

    var mins = (ev.timestamp - Date.now()) / 60000;
    var phase;
    if (mins > 60) phase = "WAITING";
    else if (mins > 15) phase = "GET READY";
    else if (mins > 0) phase = "ALMOST TIME";
    else if (mins > -20) phase = "LIVE MOVE";
    else phase = "AFTER NEWS";

    var critical = classify(ev) === "CRITICAL" || isFomc(ev);
    var resolved = resolveDirection(ev, candles, price, mins, pa);
    var direction = resolved.dir || "WAIT";
    var orders = buildOrders(direction, price, pa, phase, critical);

    var result = null;
    if (mins < -2 && (direction === "BUY" || direction === "SELL")) {
      var entryPx = resolved.entryPx != null ? resolved.entryPx : orders.entry;
      result = resultFromPrice(direction, entryPx, price, pa.a);
    }

    return {
      noEvent: false,
      symbol: symbol,
      event: ev,
      level: ev.level || classify(ev),
      countdownMs: ev.timestamp - Date.now(),
      mins: mins,
      phase: phase,
      bias: pa.bias,
      direction: direction,
      locked: !!resolved.locked,
      source: resolved.source,
      result: result,
      pa: pa,
      price: price,
      orders: orders,
      today: picked.today || [],
      isFomc: isFomc(ev)
    };
  }

  function num(v, d) {
    if (v == null || isNaN(Number(v))) return "—";
    return Number(v).toFixed(d != null ? d : 2);
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function render(plan) {
    var root = $("event-harvest-root");
    if (!root) return;

    if (!plan) {
      root.innerHTML = '<div class="card" style="font-size:13px;color:var(--muted)">Loading news…</div>';
      return;
    }

    var dir = (plan.orders && plan.orders.firstMove) || plan.direction || plan.bias || "WAIT";
    var dirColor = dir === "BUY" ? "var(--buy)" : dir === "SELL" ? "var(--sell)" : "var(--muted)";
    var lockedBadge = plan.locked ? ' · <span style="color:var(--accent)">LOCKED</span>' : "";
    var resultBadge = "";
    if (plan.result === "KILLED") resultBadge = ' · <span style="color:var(--buy)">KILLED</span>';
    else if (plan.result === "MISSED") resultBadge = ' · <span style="color:var(--sell)">MISSED</span>';
    else if (plan.result === "FLAT") resultBadge = ' · <span style="color:var(--muted)">FLAT</span>';

    var title = plan.noEvent
      ? "No high-impact USD event in focus"
      : escapeHtml((plan.event && (plan.event.name || plan.event.event)) || "Event");
    var level = plan.level || "—";
    var phase = plan.phase || "WAITING";
    var cd = fmtCountdown(plan.countdownMs);
    var source = escapeHtml(plan.source || "");
    var how = escapeHtml((plan.orders && plan.orders.how) || "");
    var entry = num(plan.orders && plan.orders.entry);
    var sl = num(plan.orders && plan.orders.sl);
    var tp1 = num(plan.orders && plan.orders.tp1);
    var tp2 = num(plan.orders && plan.orders.tp2);
    var pattern = escapeHtml((plan.pa && plan.pa.pattern) || "—");

    var html = '';
    html += '<div class="card" style="margin-bottom:12px">';
    html += '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">';
    html += '<div>';
    html += '<div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-weight:600">FOCUS EVENT</div>';
    html += '<div style="font-weight:700;font-size:16px;margin-top:4px">' + title + '</div>';
    html += '<div style="font-size:12px;color:var(--muted);margin-top:4px">' + escapeHtml(level) + ' · ' + escapeHtml(phase) + ' · ' + cd + lockedBadge + resultBadge + '</div>';
    html += '</div>';
    html += '<div style="text-align:right">';
    html += '<div class="big" style="font-size:36px;color:' + dirColor + '">' + escapeHtml(dir) + '</div>';
    html += '<div style="font-size:11px;color:var(--muted)">' + source + '</div>';
    html += '</div>';
    html += '</div>';

    if (dir === "BUY" || dir === "SELL") {
      html += '<div class="grid2" style="margin-top:14px">';
      html += '<div class="panel" style="padding:10px"><div class="lbl">Entry</div><div class="val mono">' + entry + '</div></div>';
      html += '<div class="panel" style="padding:10px"><div class="lbl">Stop loss</div><div class="val mono">' + sl + '</div></div>';
      html += '<div class="panel" style="padding:10px"><div class="lbl">Take profit 1</div><div class="val mono">' + tp1 + '</div></div>';
      html += '<div class="panel" style="padding:10px"><div class="lbl">Take profit 2</div><div class="val mono">' + tp2 + '</div></div>';
      html += '</div>';
    }

    html += '<p style="font-size:13px;line-height:1.45;margin:12px 0 0;color:var(--text)">' + how + '</p>';
    html += '<div style="font-size:11px;color:var(--muted);margin-top:8px">Structure: ' + pattern + '</div>';
    html += '</div>';

    if (plan.today && plan.today.length) {
      html += '<div class="card">';
      html += '<div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-weight:600;margin-bottom:8px">TODAY · HIGH IMPACT</div>';
      for (var i = 0; i < plan.today.length && i < 8; i++) {
        var te = plan.today[i];
        var tname = escapeHtml(te.name || te.event || "Event");
        var tcd = fmtCountdown(te.timestamp - Date.now());
        var mark = plan.event && te.timestamp === plan.event.timestamp ? ' · <span style="color:var(--accent)">FOCUS</span>' : '';
        html += '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--border);font-size:13px">';
        html += '<div>' + tname + mark + '</div>';
        html += '<div style="color:var(--muted);white-space:nowrap">' + tcd + '</div>';
        html += '</div>';
      }
      html += '</div>';
    }

    root.innerHTML = html;
  }

  async function run() {
    try {
      await ensureCalendar();
      var plan = buildPlan();
      state.lastPlan = plan;
      render(plan);
    } catch (e) {
      var root = $("event-harvest-root");
      if (root) root.innerHTML = '<div class="card" style="font-size:13px;color:var(--sell)">News error: ' + escapeHtml(e && e.message) + '</div>';
    }
  }

  function startAuto() {
    if (state.timer) clearInterval(state.timer);
    run();
    state.timer = setInterval(run, 8000);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startAuto);
    else startAuto();
  }

  global.ApexEventHarvest = {
    run: run,
    buildPlan: buildPlan,
    getState: function () {
      return state;
    }
  };
})(typeof window !== "undefined" ? window : this);
