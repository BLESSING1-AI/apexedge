/**
 * ApexEdge News — clear BUY/SELL for events
 * Locks for the day; after release shows KILLED or MISSED.
 */
(function (global) {
  "use strict";

  var STORAGE = "apexedge_news_day_lock_v1";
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
    if (/NFP|NON-?FARM|\bCPI\b|FOMC|MINUTES|CORE PCE|PAYROLL|INTEREST RATE|FED\b|POWELL/.test(name))
      return "CRITICAL";
    if (/GDP|PPI|RETAIL|JOBLESS|CLAIMS|ISM|PMI|UNEMPLOYMENT|EIA|CRUDE|HOME SALES|LEADING/.test(name))
      return "HIGH";
    if (imp === "HIGH" || imp === "CRITICAL" || imp === "3" || imp === "2") return "HIGH";
    return "MEDIUM";
  }

  function isUsdGoldRelevant(ev) {
    var cur = String((ev && ev.currency) || "").toUpperCase();
    var name = String((ev && (ev.name || ev.event)) || "").toUpperCase();
    if (cur === "USD") return true;
    if (/FOMC|FED|NFP|CPI|PPI|JOBLESS|GDP|POWELL|TREASURY|ISM|PMI/.test(name)) return true;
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
      if (ts >= dayStart && ts < dayEnd) today.push(full);
      if (ts >= now - 3 * 3600000 && ts <= now + 7 * 24 * 3600000) upcoming.push(full);
    }

    today.sort(function (a, b) {
      return a.timestamp - b.timestamp;
    });
    upcoming.sort(function (a, b) {
      return a.timestamp - b.timestamp;
    });

    // Prefer next upcoming today, else last released today (still show), else next week
    var nextToday = null;
    var lastToday = null;
    for (var j = 0; j < today.length; j++) {
      if (today[j].timestamp >= now - 5 * 60000) {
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
    if (existing.length && now - state.calAt < 30000) return existing;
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

  function getBias() {
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var a = term && term.analysis;
    if (a) {
      var b = String(a.bias || a.direction || a.signal || "").toUpperCase();
      if (b === "BUY" || b === "LONG") return "BUY";
      if (b === "SELL" || b === "SHORT") return "SELL";
    }
    var el = $("setup-bias") || $("intel-bias");
    if (el) {
      var t = String(el.textContent || "").toUpperCase();
      if (/\bBUY\b/.test(t)) return "BUY";
      if (/\bSELL\b/.test(t)) return "SELL";
    }
    var candles = term && term.candles;
    if (candles && candles.length >= 12) {
      var n = candles.length;
      var a0 = Number(candles[n - 10].close);
      var a1 = Number(candles[n - 1].close);
      if (a1 > a0 * 1.001) return "BUY";
      if (a1 < a0 * 0.999) return "SELL";
    }
    return null;
  }

  function getLevels() {
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var a = (term && term.analysis) || {};
    return {
      entry: a.entry != null ? Number(a.entry) : null,
      sl: a.sl != null ? Number(a.sl) : null,
      tp1: a.tp1 != null ? Number(a.tp1) : null,
      tp2: a.tp2 != null ? Number(a.tp2) : null,
      score: a.score != null ? a.score : null
    };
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

  /** Surprise lean for USD data → gold (hawkish USD often = gold down) */
  function surpriseLean(ev) {
    if (!ev) return null;
    var act = ev.actual;
    var fc = ev.forecast;
    if (act == null || fc == null || act === "" || fc === "") return null;
    var a = Number(String(act).replace(/[,%]/g, ""));
    var f = Number(String(fc).replace(/[,%]/g, ""));
    if (!isFinite(a) || !isFinite(f)) return null;
    var name = String(ev.name || ev.event || "").toUpperCase();
    var strongerUsd = null;
    if (/JOBLESS|CLAIMS|UNEMPLOYMENT/.test(name)) {
      // Higher claims = weaker labor = softer USD = gold up
      if (a > f) strongerUsd = false;
      else if (a < f) strongerUsd = true;
    } else if (/CPI|PPI|PCE|INFLATION|GDP|RETAIL|ISM|PMI|PAYROLL|NFP|HOME/.test(name)) {
      if (a > f) strongerUsd = true;
      else if (a < f) strongerUsd = false;
    } else {
      if (a > f) strongerUsd = true;
      else if (a < f) strongerUsd = false;
    }
    if (strongerUsd === true) return "SELL"; // stronger USD → gold down
    if (strongerUsd === false) return "BUY";
    return null;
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
    if (Math.abs(net) < openRef * 0.0002 && up < openRef * 0.00035 && dn < openRef * 0.00035)
      return null;
    if (net > 0 && up >= dn * 0.6) return "BUY";
    if (net < 0 && dn >= up * 0.6) return "SELL";
    if (up > dn * 1.1) return "BUY";
    if (dn > up * 1.1) return "SELL";
    return net > 0 ? "BUY" : net < 0 ? "SELL" : null;
  }

  function resultFromPrice(dir, entryPx, price) {
    if (!dir || entryPx == null || price == null) return null;
    var move = Number(price) - Number(entryPx);
    var thresh = Math.abs(Number(entryPx)) * 0.00035;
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

  function buildOrders(dir, price, levels, phase) {
    if (dir !== "BUY" && dir !== "SELL") {
      return {
        firstMove: "WAIT",
        how: "No clear direction yet. Wait for structure or the print.",
        entry: null,
        sl: null,
        tp1: null,
        tp2: null
      };
    }
    var entry = levels.entry;
    var sl = levels.sl;
    var tp1 = levels.tp1;
    var tp2 = levels.tp2;
    var px = price != null ? Number(price) : null;
    if (px != null && !isNaN(px)) {
      var pad = px * 0.0012;
      if (dir === "BUY") {
        if (entry == null) entry = px;
        if (sl == null) sl = px - pad * 2.5;
        if (tp1 == null) tp1 = px + pad * 2.5;
        if (tp2 == null) tp2 = px + pad * 4.5;
      } else {
        if (entry == null) entry = px;
        if (sl == null) sl = px + pad * 2.5;
        if (tp1 == null) tp1 = px - pad * 2.5;
        if (tp2 == null) tp2 = px - pad * 4.5;
      }
    }
    var how =
      dir === "BUY"
        ? "Direction: BUY. First move expected up. Use entry, stop below, targets above."
        : "Direction: SELL. First move expected down. Use entry, stop above, targets below.";
    if (phase === "LIVE MOVE" || phase === "AFTER NEWS") {
      how =
        dir === "BUY"
          ? "News is out. Direction locked BUY — ride the upside while structure holds."
          : "News is out. Direction locked SELL — ride the downside while structure holds.";
    }
    return { firstMove: dir, how: how, entry: entry, sl: sl, tp1: tp1, tp2: tp2 };
  }

  function resolveDirection(ev, bias, candles, price, mins) {
    var locks = loadLocks();
    var ek = String(ev.name || "") + "_" + ev.timestamp;
    var locked = locks[ek];

    // Day lock: if we already locked this event today, keep it
    if (locked && (locked.dir === "BUY" || locked.dir === "SELL")) {
      return {
        dir: locked.dir,
        locked: true,
        entryPx: locked.entryPx,
        source: locked.source || "LOCKED"
      };
    }

    var dir = null;
    var source = "";

    if (mins <= 0) {
      var sur = surpriseLean(ev);
      if (sur) {
        dir = sur;
        source = "SURPRISE";
      }
      var spike = detectSpike(candles, ev.timestamp, price);
      if (spike) {
        dir = spike;
        source = "PRICE REACTION";
      }
    }

    if (!dir && bias) {
      dir = bias;
      source = "CHART BIAS";
    }

    // Lock once we have a direction within 2h of event or after release
    if (dir && mins <= 120) {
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

    return { dir: dir, locked: false, entryPx: price, source: source || "LIVE" };
  }

  function buildPlan() {
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var symbol = (term && term.symbol) || "XAUUSD";
    var candles = getCandles();
    var price = getPrice();
    var bias = getBias();
    var levels = getLevels();
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var picked = pickEvent(list);
    var ev = picked.focus;

    if (!ev) {
      return {
        noEvent: true,
        bias: bias,
        levels: levels,
        symbol: symbol,
        price: price,
        today: picked.today || [],
        orders: buildOrders(bias, price, levels, "WAITING")
      };
    }

    var mins = (ev.timestamp - Date.now()) / 60000;
    var phase;
    if (mins > 30) phase = "WAITING";
    else if (mins > 5) phase = "GET READY";
    else if (mins > 0) phase = "ALMOST TIME";
    else if (mins > -15) phase = "LIVE MOVE";
    else phase = "AFTER NEWS";

    var resolved = resolveDirection(ev, bias, candles, price, mins);
    var direction = resolved.dir || "WAIT";
    var orders = buildOrders(direction, price, levels, phase);

    var result = null;
    if (mins < -2 && (direction === "BUY" || direction === "SELL")) {
      var entryPx = resolved.entryPx != null ? resolved.entryPx : orders.entry;
      result = resultFromPrice(direction, entryPx, price);
    }

    return {
      noEvent: false,
      symbol: symbol,
      event: ev,
      level: ev.level || classify(ev),
      countdownMs: ev.timestamp - Date.now(),
      mins: mins,
      phase: phase,
      bias: bias,
      direction: direction,
      locked: !!resolved.locked,
      source: resolved.source,
      result: result,
      levels: levels,
      price: price,
      orders: orders,
      today: picked.today || []
    };
  }

  function num(v, d) {
    if (v == null || isNaN(Number(v))) return "—";
    return Number(v).toFixed(d != null ? d : 2);
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&")
      .replace(/</g, "<")
      .replace(/>/g, ">")
      .replace(/"/g, """);
  }

  function render(plan) {
    var root = $("event-harvest-root");
    if (!root) return;

    if (!plan) {
      root.innerHTML =
        '<div class="card" style="font-size:13px;color:var(--muted)">Loading news…</div>';
      return;
    }

    var dir = (plan.orders && plan.orders.firstMove) || plan.direction || plan.bias || "WAIT";
    var dirColor = dir === "BUY" ? "var(--buy)" : dir === "SELL" ? "var(--sell)" : "var(--muted)";
    var o = plan.orders || {};
    var d = plan.symbol === "BTCUSD" ? 1 : 2;

    if (plan.noEvent) {
      root.innerHTML =
        '<div class="card">' +
        '<div class="lbl" style="margin-bottom:6px">News</div>' +
        '<div style="font-size:20px;font-weight:800;margin-bottom:12px">No major USD event right now</div>' +
        '<div style="text-align:center;padding:16px 0">' +
        '<div class="lbl">Chart direction</div>' +
        '<div class="big" style="color:' +
        dirColor +
        '">' +
        escapeHtml(dir) +
        "</div></div>" +
        '<p style="font-size:12px;color:var(--muted);margin-top:12px">When a major event is near, this page shows a locked BUY or SELL for the day.</p></div>';
      return;
    }

    var evName = escapeHtml(plan.event.name || plan.event.event || "Event");
    var when = fmtCountdown(plan.countdownMs);
    var lockLabel = plan.locked ? "LOCKED TODAY" : "LIVE";
    var resultHtml = "";
    if (plan.result === "KILLED") {
      resultHtml =
        '<div style="margin:12px 0;padding:14px;border-radius:12px;border:1px solid rgba(45,212,168,.4);background:rgba(45,212,168,.12);text-align:center">' +
        '<div class="lbl">Result</div>' +
        '<div style="font-size:28px;font-weight:800;color:var(--buy);margin-top:4px">KILLED IT</div>' +
        '<div style="font-size:12px;color:var(--muted);margin-top:4px">Price moved our way after the release</div></div>';
    } else if (plan.result === "MISSED") {
      resultHtml =
        '<div style="margin:12px 0;padding:14px;border-radius:12px;border:1px solid rgba(239,68,68,.35);background:rgba(239,68,68,.1);text-align:center">' +
        '<div class="lbl">Result</div>' +
        '<div style="font-size:28px;font-weight:800;color:var(--sell);margin-top:4px">MISSED</div>' +
        '<div style="font-size:12px;color:var(--muted);margin-top:4px">Price went against the locked direction</div></div>';
    } else if (plan.result === "FLAT") {
      resultHtml =
        '<div style="margin:12px 0;padding:12px;border-radius:12px;border:1px solid var(--border);text-align:center;font-size:13px;color:var(--muted)">Result: FLAT — no clear follow-through yet</div>';
    }

    var html = "";
    html += '<div class="card">';
    html += '<div class="lbl" style="margin-bottom:4px">News</div>';
    html += '<div style="font-size:18px;font-weight:800">' + evName + "</div>";
    html +=
      '<div style="font-size:13px;color:var(--muted);margin:4px 0 14px">' +
      escapeHtml(plan.level || "") +
      " · " +
      escapeHtml(plan.phase || "") +
      " · " +
      when +
      " · " +
      lockLabel +
      "</div>";

    html +=
      '<div style="text-align:center;padding:18px 12px;border-radius:14px;border:1px solid var(--border);background:rgba(0,0,0,.28);margin-bottom:14px">' +
      '<div class="lbl" style="margin-bottom:8px">Direction</div>' +
      '<div class="big" style="color:' +
      dirColor +
      '">' +
      escapeHtml(dir) +
      "</div>";
    if (plan.source) {
      html +=
        '<div style="font-size:11px;color:var(--muted);margin-top:6px">' +
        escapeHtml(plan.source) +
        (plan.locked ? " · holds until end of day" : "") +
        "</div>";
    }
    html += "</div>";

    html += resultHtml;

    html +=
      '<div style="font-size:13px;line-height:1.5;margin-bottom:14px;padding:12px;border-radius:12px;border:1px solid var(--border)">' +
      escapeHtml(o.how || "—") +
      "</div>";

    html += '<div class="grid2">';
    html +=
      '<div class="panel" style="padding:12px"><div class="lbl">Entry</div><div class="val mono">' +
      num(o.entry, d) +
      "</div></div>";
    html +=
      '<div class="panel" style="padding:12px"><div class="lbl">Stop loss</div><div class="val mono">' +
      num(o.sl, d) +
      "</div></div>";
    html +=
      '<div class="panel" style="padding:12px"><div class="lbl">Take profit 1</div><div class="val mono">' +
      num(o.tp1, d) +
      "</div></div>";
    html +=
      '<div class="panel" style="padding:12px"><div class="lbl">Take profit 2</div><div class="val mono">' +
      num(o.tp2, d) +
      "</div></div>";
    html += "</div>";

    if (plan.today && plan.today.length > 1) {
      html += '<div style="margin-top:14px"><div class="lbl" style="margin-bottom:8px">Today</div>';
      for (var ti = 0; ti < plan.today.length && ti < 6; ti++) {
        var te = plan.today[ti];
        var tname = escapeHtml(te.name || te.event || "Event");
        var twhen = fmtCountdown(te.timestamp - Date.now());
        html +=
          '<div style="font-size:12px;padding:8px 0;border-top:1px solid var(--border)">' +
          tname +
          ' <span style="color:var(--muted)">· ' +
          twhen +
          "</span></div>";
      }
      html += "</div>";
    }

    html +=
      '<p style="font-size:11px;color:var(--muted);margin:12px 0 0">Direction locks for the day once set. Clears at midnight or when a new event is focused. Not financial advice.</p>';
    html += "</div>";

    root.innerHTML = html;

    var inline = $("event-harvest-inline");
    if (inline) {
      inline.classList.remove("hidden");
      var resultBadge = "";
      if (plan.result === "KILLED") resultBadge = " · KILLED";
      else if (plan.result === "MISSED") resultBadge = " · MISSED";
      inline.innerHTML =
        '<div class="card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:14px">' +
        "<div><div class=\"lbl\">News</div>" +
        '<div style="font-weight:700;margin-top:2px">' +
        evName +
        " · " +
        when +
        resultBadge +
        "</div>" +
        '<div style="font-size:12px;color:var(--muted);margin-top:2px">' +
        (plan.locked ? "Locked today" : "Live") +
        " · Entry " +
        num(o.entry, d) +
        "</div></div>" +
        '<div class="big" style="font-size:36px;color:' +
        dirColor +
        '">' +
        escapeHtml(dir) +
        "</div></div>";
    }
  }

  async function run() {
    try {
      await ensureCalendar();
      var plan = buildPlan();
      state.lastPlan = plan;
      render(plan);
      return plan;
    } catch (err) {
      var root = $("event-harvest-root");
      if (root) {
        root.innerHTML =
          '<div class="card" style="font-size:13px;color:var(--muted)">News temporarily unavailable. Pull to refresh.</div>';
      }
      return null;
    }
  }

  function startAuto() {
    if (state.timer) clearInterval(state.timer);
    run();
    state.timer = setInterval(run, 10000);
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
