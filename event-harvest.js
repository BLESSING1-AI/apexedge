/**
 * ApexEdge Event Harvest
 * Explicit BUY/SELL from Entry Engine + expected move from live ATR.
 */
(function (global) {
  "use strict";
  var NOTIF_KEY = "ae_event_harvest_notif_v1";
  var state = { lastPlan: null };

  function $(id) { return document.getElementById(id); }

  function fmtCountdown(ms) {
    if (ms == null || isNaN(ms)) return "—";
    var sign = ms < 0 ? "-" : "";
    var abs = Math.abs(ms);
    var h = Math.floor(abs / 3600000);
    var m = Math.floor((abs % 3600000) / 60000);
    var s = Math.floor((abs % 60000) / 1000);
    if (h > 0) return sign + h + "h " + m + "m " + s + "s";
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
    if (global.ApexEventIntelligence && global.ApexEventIntelligence.classifyEvent)
      return global.ApexEventIntelligence.classifyEvent(ev);
    var name = String((ev && (ev.name || ev.event)) || "").toUpperCase();
    if (/NFP|NON-?FARM|\bCPI\b|FOMC|CORE PCE|PAYROLL/.test(name))
      return { level: "CRITICAL", reason: "Major macro", name: name };
    return { level: "HIGH", reason: "Elevated", name: name };
  }

  function relevance(symbol, ev) {
    if (global.ApexEventIntelligence && global.ApexEventIntelligence.assetRelevance)
      return global.ApexEventIntelligence.assetRelevance(symbol, (ev && (ev.currency || ev.country)) || "USD");
    return { relevance: "HIGH", note: "" };
  }

  function isUsd(ev) {
    var cur = String((ev && (ev.currency || ev.country)) || "").toUpperCase();
    return !cur || /USD|US\b|UNITED STATES/.test(cur);
  }

  function pipSize(symbol) {
    symbol = String(symbol || "").toUpperCase();
    if (symbol === "XAUUSD") return 0.1;
    if (symbol === "BTCUSD") return 1;
    return 0.0001;
  }

  function dec(symbol) {
    return String(symbol || "").toUpperCase() === "BTCUSD" ? 1 : 2;
  }

  function resolveAtr(analysis, candles) {
    if (analysis) {
      var keys = ["atr", "ATR", "atr14", "atrValue", "volatility"];
      for (var i = 0; i < keys.length; i++) {
        var v = Number(analysis[keys[i]]);
        if (!isNaN(v) && v > 0) return { atr: v, source: "analysis." + keys[i] };
      }
    }
    if (!candles || candles.length < 8) return null;
    var n = Math.min(14, candles.length - 1);
    var sum = 0, count = 0;
    for (var j = candles.length - n; j < candles.length; j++) {
      var c = candles[j];
      var prev = candles[j - 1] || c;
      if (!c || c.high == null || c.low == null) continue;
      var tr = Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close));
      if (tr > 0) { sum += tr; count++; }
    }
    if (!count) return null;
    return { atr: sum / count, source: "candles TR avg " + count };
  }

  function expectedMove(symbol, analysis, candles, cls, phase) {
    var atrInfo = resolveAtr(analysis, candles);
    if (!atrInfo) return { ok: false, label: "—", note: "Need Terminal OHLC for ATR" };
    var atr = atrInfo.atr;
    var level = (cls && cls.level) || "HIGH";
    var loMul = level === "CRITICAL" ? 1.5 : 1.0;
    var hiMul = level === "CRITICAL" ? 3.5 : 2.2;
    if (phase === "ARM" || phase === "ENTRY WINDOW" || phase === "FIRST IMPULSE") {
      loMul *= 1.1; hiMul *= 1.15;
    }
    var loPts = atr * loMul, hiPts = atr * hiMul;
    var ps = pipSize(symbol);
    var d = dec(symbol);
    return {
      ok: true,
      atr: atr,
      label: Math.round(loPts / ps) + "–" + Math.round(hiPts / ps) + " pips",
      labelPts: loPts.toFixed(d) + "–" + hiPts.toFixed(d) + " pts",
      loPts: loPts,
      hiPts: hiPts,
      note: "Live ATR " + atr.toFixed(d) + " x " + level + " — estimate, not a guarantee"
    };
  }

  function analyzedBias(symbol, analysis) {
    symbol = String(symbol || "XAUUSD").toUpperCase();
    if (!analysis) {
      return {
        lean: "NEUTRAL", direction: "WAIT", label: "WAIT", confidence: 0,
        status: "NO ANALYSIS — open Terminal", tradeStatus: "—", evidence: []
      };
    }
    var bias = String(analysis.bias || "NEUTRAL").toUpperCase();
    var status = String(analysis.status || "");
    var score = Number(analysis.score); if (isNaN(score)) score = 0;
    var evidence = [];
    if (analysis.why) for (var i = 0; i < Math.min(6, analysis.why.length); i++) evidence.push(String(analysis.why[i]));
    if (analysis.confirms) for (var j = 0; j < Math.min(4, analysis.confirms.length); j++) evidence.push("Confirm: " + analysis.confirms[j]);
    evidence.push("Regime: " + (analysis.regime || "—"));
    evidence.push("Structure: " + (analysis.structure || "—"));
    evidence.push("Momentum: " + (analysis.momentum || "—"));
    evidence.push("Liquidity: " + (analysis.liquidity || "—"));
    if (score) evidence.push("Score: " + score + "/100");
    if (status) evidence.push("Status: " + status);

    if (bias !== "BUY" && bias !== "SELL") {
      return {
        lean: "NEUTRAL", direction: "WAIT", label: "WAIT", confidence: score,
        status: "No BUY/SELL yet", tradeStatus: status || "—", evidence: evidence
      };
    }
    var conf = Math.min(95, Math.max(score, 20));
    var label = bias === "BUY"
      ? (symbol === "XAUUSD" ? "BUY GOLD" : "BUY")
      : (symbol === "XAUUSD" ? "SELL GOLD" : "SELL");
    return {
      lean: bias, direction: bias, label: label, confidence: conf,
      status: "FROM CHART ANALYSIS",
      tradeStatus: /NO TRADE/i.test(status) ? "NO TRADE YET (direction only)" : (status || "—"),
      evidence: evidence,
      entry: analysis.entry, sl: analysis.sl, tp1: analysis.tp1, tp2: analysis.tp2
    };
  }

  function phaseFromMins(mins) {
    if (mins == null) return "NO EVENT";
    if (mins > 60) return "STANDBY";
    if (mins > 5) return "PREPARE";
    if (mins > 1) return "ARM";
    if (mins > 0) return "ENTRY WINDOW";
    if (mins > -2) return "FIRST IMPULSE";
    if (mins > -15) return "SECOND RIDE WATCH";
    if (mins > -45) return "POST HARVEST";
    return "SESSION";
  }

  function fakeoutRisk(cls) {
    if (!cls) return { level: "MEDIUM", note: "—" };
    if (cls.level === "CRITICAL") return { level: "HIGH", note: "Opposite spike common on CPI/NFP/FOMC" };
    return { level: "MEDIUM", note: "Volatility may expand either side" };
  }

  function pickEvent(symbol) {
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var now = Date.now(), cands = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i], ts = eventTs(e);
      if (!ts || ts < now - 90 * 60000 || ts > now + 72 * 3600000) continue;
      var full = Object.assign({}, e, { name: e.event || e.name, timestamp: ts });
      var cls = classify(full), rel = relevance(symbol, full);
      if ((cls.level === "HIGH" || cls.level === "CRITICAL") && rel.relevance !== "LOW")
        cands.push({ ev: full, cls: cls, rel: rel, ts: ts, usd: isUsd(full) });
    }
    cands.sort(function (a, b) {
      if ((symbol === "XAUUSD" || symbol === "BTCUSD") && a.usd !== b.usd) return a.usd ? -1 : 1;
      return a.ts - b.ts;
    });
    return cands[0] || null;
  }

  function actionLine(phase, soft, fakeout, move) {
    var name = soft.label;
    var moveBit = move && move.ok ? " · expected " + move.label : "";
    if (soft.direction === "BUY" || soft.direction === "SELL") {
      if (phase === "ENTRY WINDOW") return "NOW: " + name + " · final seconds · fakeout " + (fakeout && fakeout.level) + moveBit;
      if (phase === "ARM") return "ARM: " + name + " · under 5m" + moveBit;
      if (phase === "FIRST IMPULSE") return "NOW: " + name + " · ride impulse" + moveBit;
      return "DIRECTION: " + name + " · " + phase + moveBit;
    }
    if (phase === "ENTRY WINDOW" || phase === "ARM") return "FINAL MINUTES — wait for engine BUY/SELL or print reaction";
    return "Waiting for chart BUY/SELL";
  }

  function buildPlan(opts) {
    opts = opts || {};
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var symbol = opts.symbol || (term && term.symbol) || "XAUUSD";
    var analysis = opts.analysis || (term && term.analysis) || null;
    var candles = opts.candles || (term && term.candles) || null;
    var price = opts.price != null ? Number(opts.price) : (term && term.quote && term.quote.price);
    var picked = opts.event
      ? { ev: opts.event, cls: classify(opts.event), rel: relevance(symbol, opts.event), ts: eventTs(opts.event) }
      : pickEvent(symbol);
    var soft = analyzedBias(symbol, analysis);

    if (!picked) {
      var move0 = expectedMove(symbol, analysis, candles, null, "NO EVENT");
      var empty = {
        ok: true, noEvent: true, symbol: symbol, price: price, event: null, eventTs: 0,
        classification: null, phase: "NO EVENT", countdownMs: null, soft: soft, expectedMove: move0,
        fakeout: { level: "—", note: "No HIGH/CRITICAL event" },
        action: actionLine("NO EVENT", soft, null, move0),
        plans: {
          planA: { name: "PLAN A", direction: soft.direction === "WAIT" ? "WAIT" : soft.direction, trigger: "From chart", manage: "—", kill: "—" },
          planB: { name: "PLAN B", direction: soft.direction === "BUY" ? "SELL" : soft.direction === "SELL" ? "BUY" : "—", trigger: "Opposite", manage: "—", kill: "—" }
        },
        disclaimer: "Direction from Entry Engine. Expected move from live ATR."
      };
      state.lastPlan = empty;
      return empty;
    }

    var mins = (picked.ts - Date.now()) / 60000;
    var phase = phaseFromMins(mins);
    var fake = fakeoutRisk(picked.cls);
    var move = expectedMove(symbol, analysis, candles, picked.cls, phase);
    var aDir = soft.direction === "BUY" || soft.direction === "SELL" ? soft.direction : null;
    var bDir = aDir === "BUY" ? "SELL" : aDir === "SELL" ? "BUY" : null;

    var plan = {
      ok: true, noEvent: false, symbol: symbol, price: price,
      event: {
        name: picked.ev.name || picked.ev.event,
        currency: picked.ev.currency || "USD",
        actual: picked.ev.actual, forecast: picked.ev.forecast, previous: picked.ev.previous,
        time: picked.ev.datetime || picked.ev.time
      },
      eventTs: picked.ts, classification: picked.cls, relevance: picked.rel,
      minutesToEvent: mins, countdownMs: picked.ts - Date.now(), phase: phase,
      soft: soft, expectedMove: move, fakeout: fake,
      plans: {
        planA: {
          name: "PLAN A · " + (aDir || "WAIT"),
          direction: aDir || "WAIT FOR SPIKE",
          trigger: aDir ? "Trade " + aDir + (move.ok ? " · band ~" + move.label : "") : "Wait for impulse",
          manage: "Scalp first impulse" + (move.ok ? " · scale near " + move.labelPts : ""),
          kill: fake.level === "HIGH" ? "Opposite spike → Plan B" : "Structure break → flat"
        },
        planB: {
          name: "PLAN B · " + (bDir || "REVERSE"),
          direction: bDir || "OPPOSITE",
          trigger: "Fakeout then opposite acceptance",
          manage: "After acceptance · reduced size",
          kill: "First spike reclaimed"
        }
      },
      action: actionLine(phase, soft, fake, move),
      disclaimer: "BUY/SELL from chart. Expected pips from live ATR — not guaranteed."
    };
    state.lastPlan = plan;
    return plan;
  }

  function render(plan, rootId) {
    var root = $(rootId || "event-harvest-root");
    if (!root) return;
    if (!plan) {
      root.innerHTML = '<div class="panel p-4"><div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div><p class="text-sm text-muted mt-2">Loading…</p></div>';
      return;
    }
    var soft = plan.soft;
    var move = plan.expectedMove || { ok: false, label: "—", note: "" };
    var dirColor = soft.direction === "BUY" ? "var(--buy)" : soft.direction === "SELL" ? "var(--sell)" : "var(--muted)";
    var finalMins = plan.phase === "ARM" || plan.phase === "ENTRY WINDOW" || plan.phase === "FIRST IMPULSE";
    var d = dec(plan.symbol);

    function card(title, body, sub, color) {
      return '<div class="rounded-lg border border-border p-3"><div class="text-[10px] uppercase text-muted mb-1">' + title +
        '</div><div class="text-lg font-bold" style="color:' + (color || "inherit") + '">' + body +
        '</div>' + (sub ? '<div class="text-xs text-muted mt-1">' + sub + '</div>' : '') + '</div>';
    }

    var levels = "";
    if (soft.direction === "BUY" || soft.direction === "SELL") {
      levels = '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">' +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">Entry</div><div class="mono font-semibold">' + (soft.entry != null ? Number(soft.entry).toFixed(d) : "—") + '</div></div>' +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">SL</div><div class="mono font-semibold">' + (soft.sl != null ? Number(soft.sl).toFixed(d) : "—") + '</div></div>' +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">TP1</div><div class="mono font-semibold">' + (soft.tp1 != null ? Number(soft.tp1).toFixed(d) : "—") + '</div></div>' +
        '<div class="rounded border border-border p-2"><div class="text-muted text-[10px]">TP2</div><div class="mono font-semibold">' + (soft.tp2 != null ? Number(soft.tp2).toFixed(d) : "—") + '</div></div></div>';
    }

    var evidence = (soft.evidence && soft.evidence.length)
      ? '<div class="rounded-lg border border-border p-3 text-xs space-y-1"><div class="text-[10px] uppercase text-muted mb-1">Why this direction</div>' +
        soft.evidence.slice(0, 8).map(function (e) { return "<div>• " + e + "</div>"; }).join("") + "</div>"
      : "";

    var headerName = plan.event ? (plan.event.name || "Event") : "No HIGH/CRITICAL event — chart direction below";
    var when = plan.event && plan.eventTs
      ? new Date(plan.eventTs).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" })
      : "Uses Terminal analysis";
    var lvl = plan.classification ? plan.classification.level : "—";

    var whereHtml = "";
    if (move.ok && (soft.direction === "BUY" || soft.direction === "SELL") && plan.price != null) {
      var px = Number(plan.price);
      var t1 = soft.direction === "SELL" ? px - move.hiPts : px + move.loPts;
      var t2 = soft.direction === "SELL" ? px - move.loPts : px + move.hiPts;
      whereHtml = '<div class="rounded-lg border border-border p-3 text-sm">' +
        '<div class="text-[10px] uppercase text-muted mb-1">Where it can go (first impulse band)</div>' +
        '<div class="font-bold text-lg" style="color:' + dirColor + '">' +
        (soft.direction === "SELL" ? "DOWN toward " : "UP toward ") +
        Math.min(t1, t2).toFixed(d) + " – " + Math.max(t1, t2).toFixed(d) +
        '</div><div class="text-xs text-muted mt-1">From ' + px.toFixed(d) + " · " + move.label + " · " + move.note + "</div></div>";
    }

    root.innerHTML =
      '<div class="panel p-4 space-y-3" style="border-color:rgba(239,68,68,.3)">' +
      '<div class="flex flex-wrap justify-between gap-2">' +
      '<div><div class="text-[10px] uppercase font-semibold" style="color:#f87171">Event Harvest</div>' +
      '<div class="text-xl font-bold mt-1">' + headerName + '</div>' +
      '<div class="text-xs text-muted">' + when + (plan.event ? " · " + lvl : "") + '</div></div>' +
      '<div class="text-right"><div class="text-[10px] text-muted">COUNTDOWN</div>' +
      '<div class="mono text-lg font-semibold" id="eh-countdown">' +
      (plan.countdownMs != null ? fmtCountdown(plan.countdownMs) : "—") + '</div>' +
      '<div class="text-[10px] font-semibold" style="color:var(--warn)">' + plan.phase + '</div></div></div>' +
      '<div class="rounded-lg border p-4 text-center" style="border-color:' + dirColor + ';background:rgba(0,0,0,.25)">' +
      '<div class="text-[10px] uppercase tracking-wider text-muted mb-1">' +
      (finalMins ? "FINAL MINUTES · DIRECTION" : "Direction") + '</div>' +
      '<div class="text-4xl font-extrabold" style="color:' + dirColor + '">' + soft.label + '</div>' +
      (move.ok && soft.direction !== "WAIT"
        ? '<div class="text-sm font-semibold mt-2" style="color:var(--warn)">Expected ~' + move.label + ' (' + move.labelPts + ')</div>'
        : '') +
      '<div class="text-xs mt-2 text-muted">' + soft.status + ' · ' + soft.tradeStatus + ' · conf ' + soft.confidence + '/100</div></div>' +
      levels +
      whereHtml +
      '<div class="grid sm:grid-cols-2 gap-2">' +
      card("Expected move", move.ok ? move.label : "—", move.note || "", finalMins && move.ok ? "var(--warn)" : null) +
      card("Fakeout risk", plan.fakeout.level, plan.fakeout.note, plan.fakeout.level === "HIGH" ? "var(--warn)" : null) +
      card("Entry timing", finalMins ? "NOW · 30–60s" : "30–60s before", soft.direction !== "WAIT" ? "Aligned with " + soft.label : "Wait for direction") +
      card("Phase", plan.phase, plan.action || "") +
      '</div>' +
      '<div class="rounded-lg border border-border p-3 text-sm"><div class="text-[10px] uppercase text-muted">Action</div>' +
      '<div class="font-semibold text-base">' + (plan.action || "—") + '</div>' +
      '<div class="text-[10px] text-muted mt-1">' + (plan.disclaimer || "") + '</div></div>' +
      evidence +
      (plan.plans
        ? '<div class="grid sm:grid-cols-2 gap-2 text-xs">' +
          '<div class="rounded-lg border border-border p-3"><div class="font-semibold" style="color:var(--accent)">' + plan.plans.planA.name +
          '</div><div><b>' + plan.plans.planA.direction + '</b></div><div>' + plan.plans.planA.trigger +
          '</div><div>' + plan.plans.planA.manage + '</div><div>Kill: ' + plan.plans.planA.kill + '</div></div>' +
          '<div class="rounded-lg border border-border p-3"><div class="font-semibold" style="color:var(--warn)">' + plan.plans.planB.name +
          '</div><div><b>' + plan.plans.planB.direction + '</b></div><div>' + plan.plans.planB.trigger +
          '</div><div>' + plan.plans.planB.manage + '</div><div>Kill: ' + plan.plans.planB.kill + '</div></div></div>'
        : '') +
      '</div>';
  }

  function run(opts) {
    var plan = buildPlan(opts || {});
    render(plan, "event-harvest-root");
    render(plan, "event-harvest-inline");
    var cd = $("eh-countdown");
    if (cd && plan && plan.countdownMs != null) cd.textContent = fmtCountdown(plan.countdownMs);
    return plan;
  }

  function boot() {
    var root = $("event-harvest-root");
    if (root && !root.innerHTML) {
      root.innerHTML = '<div class="panel p-4"><div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Event Harvest</div><p class="text-sm text-muted mt-2">Connecting…</p></div>';
    }
    run({});
    setInterval(function () {
      var term = global.ApexTerminal && global.ApexTerminal.state;
      run({
        symbol: term && term.symbol,
        analysis: term && term.analysis,
        candles: term && term.candles,
        price: term && term.quote && term.quote.price
      });
    }, 3000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  global.ApexEventHarvest = { run: run, buildPlan: buildPlan, getState: function () { return state; }, render: render };
})(typeof window !== "undefined" ? window : this);
