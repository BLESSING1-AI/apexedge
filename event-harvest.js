/**
 * ApexEdge News — simple event signals people can understand
 * Shows: event, countdown, BUY/SELL, entry, SL, TP
 */
(function (global) {
  "use strict";
  var state = { lastPlan: null, timer: null, calAt: 0 };

  function $(id) {
    return document.getElementById(id);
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
    if (/GDP|PPI|RETAIL|JOBLESS|CLAIMS|ISM|PMI|UNEMPLOYMENT|EIA|CRUDE|HOME SALES/.test(name))
      return "HIGH";
    if (imp === "HIGH" || imp === "CRITICAL" || imp === "3" || imp === "2") return "HIGH";
    return "MEDIUM";
  }

  function pickEvent() {
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var now = Date.now();
    var best = null;
    var fomc = null;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var ts = eventTs(e);
      if (!ts || ts < now - 90 * 60000 || ts > now + 7 * 24 * 3600000) continue;
      var lvl = classify(e);
      if (lvl !== "HIGH" && lvl !== "CRITICAL") continue;
      var full = Object.assign({}, e, { name: e.event || e.name, timestamp: ts, level: lvl });
      var nm = String(full.name || "").toUpperCase();
      if (/FOMC|FED\b|INTEREST RATE|POWELL/.test(nm)) {
        if (!fomc || ts < fomc.timestamp) fomc = full;
      }
      if (!best || ts < best.timestamp) best = full;
    }
    return fomc || best;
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
    return null;
  }

  function getLevels() {
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var a = (term && term.analysis) || {};
    return {
      entry: a.entry != null ? a.entry : null,
      sl: a.sl != null ? a.sl : null,
      tp1: a.tp1 != null ? a.tp1 : null,
      tp2: a.tp2 != null ? a.tp2 : null,
      score: a.score != null ? a.score : null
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
      if (t >= relSec - 60 && t <= relSec + 900) post.push(candles[i]);
    }
    if (!pre) pre = candles[Math.max(0, candles.length - 6)];
    if (!post.length) post = candles.slice(-4);
    var openRef = pre ? Number(pre.close) : Number(post[0].open);
    var last = price != null ? Number(price) : Number(post[post.length - 1].close);
    var net = last - openRef;
    if (Math.abs(net) < openRef * 0.0003) return null;
    return net > 0 ? "BUY" : "SELL";
  }

  function buildPlan() {
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var symbol = (term && term.symbol) || "XAUUSD";
    var candles = term && term.candles;
    var price = term && term.quote && term.quote.price;
    var bias = getBias();
    var levels = getLevels();
    var ev = pickEvent();

    if (!ev) {
      return {
        noEvent: true,
        bias: bias,
        levels: levels,
        symbol: symbol
      };
    }

    var mins = (ev.timestamp - Date.now()) / 60000;
    var phase;
    if (mins > 30) phase = "WAITING";
    else if (mins > 5) phase = "GET READY";
    else if (mins > 0) phase = "ALMOST TIME";
    else if (mins > -5) phase = "LIVE MOVE";
    else phase = "AFTER NEWS";

    var direction = bias;
    if (mins <= 0) {
      var spike = detectSpike(candles, ev.timestamp, price);
      if (spike) direction = spike;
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
      direction: direction || "WAIT",
      levels: levels,
      price: price
    };
  }

  function num(v, d) {
    if (v == null || isNaN(Number(v))) return "—";
    return Number(v).toFixed(d != null ? d : 2);
  }

  function render(plan) {
    var root = $("event-harvest-root");
    if (!root) return;

    if (!plan) {
      root.innerHTML = '<div class="panel p-4 text-sm text-muted">Loading…</div>';
      return;
    }

    var bias = plan.bias;
    var dir = plan.direction || bias || "WAIT";
    var biasColor = bias === "BUY" ? "var(--buy)" : bias === "SELL" ? "var(--sell)" : "var(--muted)";
    var dirColor = dir === "BUY" ? "var(--buy)" : dir === "SELL" ? "var(--sell)" : "var(--muted)";
    var lv = plan.levels || {};
    var d = plan.symbol === "BTCUSD" ? 1 : 2;

    var html = '<div class="signal-card space-y-4">';

    if (plan.noEvent) {
      html +=
        '<div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">News</div>' +
        '<div class="text-xl font-bold">No major news right now</div>' +
        '<div class="rounded border border-border p-4 text-center">' +
        '<div class="text-xs text-muted mb-1">Chart bias</div>' +
        '<div class="text-4xl font-extrabold" style="color:' +
        biasColor +
        '">' +
        (bias || "WAIT") +
        "</div></div>";
      if (lv.entry != null) {
        html +=
          '<div class="grid grid-cols-2 gap-2 text-sm">' +
          '<div class="rounded border border-border p-2"><div class="text-[10px] text-muted">Entry</div><div class="mono font-bold">' +
          num(lv.entry, d) +
          "</div></div>" +
          '<div class="rounded border border-border p-2"><div class="text-[10px] text-muted">Stop loss</div><div class="mono font-bold">' +
          num(lv.sl, d) +
          "</div></div>" +
          '<div class="rounded border border-border p-2"><div class="text-[10px] text-muted">Take profit 1</div><div class="mono font-bold">' +
          num(lv.tp1, d) +
          "</div></div>" +
          '<div class="rounded border border-border p-2"><div class="text-[10px] text-muted">Take profit 2</div><div class="mono font-bold">' +
          num(lv.tp2, d) +
          "</div></div></div>";
      }
      html +=
        '<p class="text-xs text-muted">Open the Chart tab for the full setup. News signals appear when a big event is near.</p></div>';
      root.innerHTML = html;
      return;
    }

    var evName = plan.event.name || plan.event.event || "Event";
    var when = fmtCountdown(plan.countdownMs);

    html +=
      '<div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">News signal</div>' +
      '<div class="text-xl font-bold">' +
      evName +
      "</div>" +
      '<div class="text-sm text-muted">' +
      (plan.level || "") +
      " · " +
      (plan.phase || "") +
      " · " +
      when +
      "</div>";

    // Big direction
    html +=
      '<div class="rounded border border-border p-5 text-center" style="background:rgba(0,0,0,.25)">' +
      '<div class="text-xs text-muted mb-2">Direction</div>' +
      '<div class="text-5xl font-extrabold tracking-wide" style="color:' +
      dirColor +
      '">' +
      dir +
      "</div>";
    if (bias && bias !== dir) {
      html +=
        '<div class="text-sm mt-2 text-muted">Chart bias: <span style="color:' +
        biasColor +
        ';font-weight:700">' +
        bias +
        "</span></div>";
    }
    html += "</div>";

    // Levels
    html +=
      '<div class="grid grid-cols-2 gap-2 text-sm">' +
      '<div class="rounded border border-border p-3"><div class="text-[10px] text-muted uppercase">Entry</div><div class="mono text-lg font-bold">' +
      num(lv.entry, d) +
      "</div></div>" +
      '<div class="rounded border border-border p-3"><div class="text-[10px] text-muted uppercase">Stop loss</div><div class="mono text-lg font-bold">' +
      num(lv.sl, d) +
      "</div></div>" +
      '<div class="rounded border border-border p-3"><div class="text-[10px] text-muted uppercase">Take profit 1</div><div class="mono text-lg font-bold">' +
      num(lv.tp1, d) +
      "</div></div>" +
      '<div class="rounded border border-border p-3"><div class="text-[10px] text-muted uppercase">Take profit 2</div><div class="mono text-lg font-bold">' +
      num(lv.tp2, d) +
      "</div></div></div>";

    // Simple tips
    var tip = "";
    if (plan.phase === "WAITING" || plan.phase === "GET READY") {
      tip =
        "Wait for the news release. Chart bias is " +
        (bias || "not clear yet") +
        ". Trade the first strong move after the number drops.";
    } else if (plan.phase === "ALMOST TIME") {
      tip = "News is very close. Be ready. Trade the first clear move — do not guess before the print.";
    } else if (plan.phase === "LIVE MOVE") {
      tip = "News just dropped. Follow the direction above. Use a tight stop. Take profit on the first push.";
    } else {
      tip = "News is out. If the move is still going, you can ride it. If it reversed, wait for the next clear setup on Chart.";
    }
    html += '<p class="text-sm leading-relaxed">' + tip + "</p>";
    html +=
      '<p class="text-[10px] text-muted">Not financial advice. Markets can move both ways on news.</p></div>';

    root.innerHTML = html;

    // Also show a short version on terminal
    var inline = $("event-harvest-inline");
    if (inline) {
      inline.classList.remove("hidden");
      inline.innerHTML =
        '<div class="panel p-3 flex flex-wrap items-center justify-between gap-2">' +
        "<div><div class=\"text-[10px] text-muted uppercase\">Next news</div>" +
        '<div class="font-semibold">' +
        evName +
        " · " +
        when +
        "</div></div>" +
        '<div class="text-2xl font-extrabold" style="color:' +
        dirColor +
        '">' +
        dir +
        "</div></div>";
    }
  }

  async function run() {
    await ensureCalendar();
    var plan = buildPlan();
    state.lastPlan = plan;
    render(plan);
    return plan;
  }

  function startAuto() {
    if (state.timer) clearInterval(state.timer);
    run();
    state.timer = setInterval(run, 12000);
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
