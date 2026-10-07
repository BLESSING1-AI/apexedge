/**
 * ApexEdge News — specific first-move direction + orders to place
 * Clean, actionable: BUY/SELL, order type, entry, SL, TP
 */
(function (global) {
  "use strict";
  var state = { lastPlan: null, timer: null, calAt: 0, lockedDir: null, lockedAt: 0 };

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
    // candle lean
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
    var hi = -Infinity,
      lo = Infinity;
    for (var j = 0; j < post.length; j++) {
      if (post[j].high > hi) hi = post[j].high;
      if (post[j].low < lo) lo = post[j].low;
    }
    var up = hi - openRef;
    var dn = openRef - lo;
    var net = last - openRef;
    if (Math.abs(net) < openRef * 0.00025 && up < openRef * 0.0004 && dn < openRef * 0.0004)
      return null;
    if (net > 0 && up >= dn * 0.65) return "BUY";
    if (net < 0 && dn >= up * 0.65) return "SELL";
    if (up > dn * 1.15) return "BUY";
    if (dn > up * 1.15) return "SELL";
    return net > 0 ? "BUY" : net < 0 ? "SELL" : null;
  }

  /** Build concrete order advice people can place on a broker */
  function buildOrders(dir, price, levels, phase) {
    if (dir !== "BUY" && dir !== "SELL") {
      return {
        firstMove: "WAIT",
        orderType: "—",
        how: "Wait for a clear BUY or SELL direction",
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

    // Sensible defaults from price if PA levels missing
    if (px != null && !isNaN(px)) {
      var pad = px * 0.0008; // ~8 pips on gold-ish scale; works as relative
      if (dir === "BUY") {
        if (entry == null) entry = px;
        if (sl == null) sl = px - pad * 2.5;
        if (tp1 == null) tp1 = px + pad * 2;
        if (tp2 == null) tp2 = px + pad * 4;
      } else {
        if (entry == null) entry = px;
        if (sl == null) sl = px + pad * 2.5;
        if (tp1 == null) tp1 = px - pad * 2;
        if (tp2 == null) tp2 = px - pad * 4;
      }
    }

    var orderType = "MARKET";
    var how = "";

    if (phase === "LIVE MOVE" || phase === "AFTER NEWS") {
      orderType = "MARKET";
      how =
        dir === "BUY"
          ? "Buy now at market (first push up). Stop below. Take profit on the first spike."
          : "Sell now at market (first push down). Stop above. Take profit on the first spike.";
    } else if (phase === "ALMOST TIME") {
      // Place pending for the expected first move
      if (dir === "BUY") {
        if (px != null && entry != null && entry > px) {
          orderType = "BUY STOP";
          how =
            "Place BUY STOP at entry — triggers if price breaks up on the news. Or market buy on the first green spike.";
        } else if (px != null && entry != null && entry < px) {
          orderType = "BUY LIMIT";
          how =
            "Place BUY LIMIT at entry — fills on a dip into the zone. Or market buy when the first up-move is clear.";
        } else {
          orderType = "BUY STOP";
          how = "Place BUY STOP just above current price for the first upward spike, or buy market when it breaks.";
        }
      } else {
        if (px != null && entry != null && entry < px) {
          orderType = "SELL STOP";
          how =
            "Place SELL STOP at entry — triggers if price breaks down on the news. Or market sell on the first red spike.";
        } else if (px != null && entry != null && entry > px) {
          orderType = "SELL LIMIT";
          how =
            "Place SELL LIMIT at entry — fills on a pop into the zone. Or market sell when the first down-move is clear.";
        } else {
          orderType = "SELL STOP";
          how = "Place SELL STOP just below current price for the first downward spike, or sell market when it breaks.";
        }
      }
    } else {
      // GET READY / WAITING — prepare orders
      if (dir === "BUY") {
        orderType = px != null && entry != null && entry < px ? "BUY LIMIT" : "BUY STOP";
        how =
          "First expected move: UP. Prepare " +
          orderType +
          " at entry. Activate near release. Do not size full until the print.";
      } else {
        orderType = px != null && entry != null && entry > px ? "SELL LIMIT" : "SELL STOP";
        how =
          "First expected move: DOWN. Prepare " +
          orderType +
          " at entry. Activate near release. Do not size full until the print.";
      }
    }

    return {
      firstMove: dir,
      orderType: orderType,
      how: how,
      entry: entry,
      sl: sl,
      tp1: tp1,
      tp2: tp2
    };
  }

  function lockDirection(dir, eventKey) {
    if (dir !== "BUY" && dir !== "SELL") return dir;
    var now = Date.now();
    // Lock for 8 minutes once we have a direction near the event
    if (state.lockedDir && state.lockedEvent === eventKey && now - state.lockedAt < 8 * 60000) {
      return state.lockedDir;
    }
    state.lockedDir = dir;
    state.lockedAt = now;
    state.lockedEvent = eventKey;
    return dir;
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
        symbol: symbol,
        price: price,
        orders: buildOrders(bias, price, levels, "WAITING")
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

    // When close to event, lock the direction so it doesn't flip mid-trade
    if (direction && mins <= 15) {
      direction = lockDirection(direction, (ev.name || "") + "_" + ev.timestamp);
    }

    var orders = buildOrders(direction, price, levels, phase);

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
      price: price,
      orders: orders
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
      root.innerHTML = '<div class="card" style="font-size:13px;color:var(--muted)">Loading news…</div>';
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
        '<div style="font-size:20px;font-weight:800;margin-bottom:12px">No major news right now</div>' +
        '<div style="text-align:center;padding:16px 0">' +
        '<div class="lbl">Chart direction</div>' +
        '<div class="big" style="color:' +
        dirColor +
        '">' +
        dir +
        "</div></div>" +
        (o.entry != null
          ? '<div class="grid2" style="margin-top:12px">' +
            '<div class="panel" style="padding:12px"><div class="lbl">Entry</div><div class="val mono">' +
            num(o.entry, d) +
            "</div></div>" +
            '<div class="panel" style="padding:12px"><div class="lbl">Stop loss</div><div class="val mono">' +
            num(o.sl, d) +
            "</div></div></div>"
          : "") +
        '<p style="font-size:12px;color:var(--muted);margin-top:12px">When a big event is near, this page shows the first expected move and exact orders to place.</p></div>';
      return;
    }

    var evName = plan.event.name || plan.event.event || "Event";
    var when = fmtCountdown(plan.countdownMs);

    var html = "";
    html += '<div class="card">';
    html += '<div class="lbl" style="margin-bottom:4px">News · First move</div>';
    html += '<div style="font-size:18px;font-weight:800">' + evName + "</div>";
    html +=
      '<div style="font-size:13px;color:var(--muted);margin:4px 0 14px">' +
      (plan.level || "") +
      " · " +
      (plan.phase || "") +
      " · " +
      when +
      "</div>";

    // Big first-move direction
    html +=
      '<div style="text-align:center;padding:18px 12px;border-radius:14px;border:1px solid var(--border);background:rgba(0,0,0,.28);margin-bottom:14px">' +
      '<div class="lbl" style="margin-bottom:8px">First movement</div>' +
      '<div class="big" style="color:' +
      dirColor +
      '">' +
      dir +
      "</div>" +
      '<div style="margin-top:10px;font-size:14px;font-weight:700;color:var(--accent)">' +
      (o.orderType || "—") +
      "</div></div>";

    // What to place
    html +=
      '<div style="font-size:13px;line-height:1.5;margin-bottom:14px;padding:12px;border-radius:12px;border:1px solid var(--border)">' +
      "<strong>What to place:</strong> " +
      (o.how || "—") +
      "</div>";

    // Levels grid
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

    // Phase tip
    var tip = "";
    if (plan.phase === "WAITING" || plan.phase === "GET READY") {
      tip =
        "Prepare the " +
        (o.orderType || "order") +
        " now. Turn it on when the countdown is under 5 minutes. First movement expected: " +
        dir +
        ".";
    } else if (plan.phase === "ALMOST TIME") {
      tip =
        "News is imminent. Orders should be ready. First movement: " +
        dir +
        ". Use a tight stop — news can whip both ways.";
    } else if (plan.phase === "LIVE MOVE") {
      tip =
        "News is out. First move is " +
        dir +
        ". Trade that direction. Bank partial at TP1. Do not hold if it snaps back through entry.";
    } else {
      tip =
        "After the print. If " +
        dir +
        " is still going, you can ride to TP2. If it reversed, stand down.";
    }
    html +=
      '<p style="font-size:13px;line-height:1.45;margin:14px 0 0">' +
      tip +
      "</p>";
    html +=
      '<p style="font-size:11px;color:var(--muted);margin:10px 0 0">Direction is based on chart structure and live price reaction — not a guarantee. Size small on news.</p>';
    html += "</div>";

    root.innerHTML = html;

    // Inline strip on Chart tab
    var inline = $("event-harvest-inline");
    if (inline) {
      inline.classList.remove("hidden");
      inline.innerHTML =
        '<div class="card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:14px">' +
        "<div><div class=\"lbl\">Next news · first move</div>" +
        '<div style="font-weight:700;margin-top:2px">' +
        evName +
        " · " +
        when +
        "</div>" +
        '<div style="font-size:12px;color:var(--muted);margin-top:2px">' +
        (o.orderType || "") +
        " @ " +
        num(o.entry, d) +
        "</div></div>" +
        '<div class="big" style="font-size:36px;color:' +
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
