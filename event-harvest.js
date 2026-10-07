/**
 * ApexEdge News · Event Signal — EVENTS ONLY
 * Auto-loads calendar, respects API impact, refreshes on a timer.
 */
(function (global) {
  "use strict";
  var NOTIF_KEY = "ae_event_harvest_notif_v1";
  var state = { lastPlan: null, timer: null, calAt: 0 };

  function $(id) {
    return document.getElementById(id);
  }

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
    var imp = String((ev && (ev.importance || ev.impact || "")) || "").toUpperCase();
    var name = String((ev && (ev.name || ev.event)) || "").toUpperCase();

    if (/NFP|NON-?FARM|\bCPI\b|FOMC|MINUTES|CORE PCE|PAYROLL|INTEREST RATE DECISION|FED\b|POWELL|JACKSON HOLE/.test(name))
      return { level: "CRITICAL", reason: "Major macro / Fed", name: name };

    if (
      /GDP|PPI|RETAIL|JOBLESS|CLAIMS|ISM|PMI|UNEMPLOYMENT|EIA|CRUDE OIL STOCKS|HOME SALES|DURABLE|CONSUMER CONFIDENCE|PHILLY|EMPLOYMENT/.test(
        name
      )
    )
      return { level: "HIGH", reason: "Macro", name: name };

    if (imp === "CRITICAL" || imp === "3" || imp === "HIGH IMPACT")
      return { level: "CRITICAL", reason: "Calendar impact", name: name };
    if (imp === "HIGH" || imp === "2")
      return { level: "HIGH", reason: "Calendar impact", name: name };

    if (global.ApexEventIntelligence && global.ApexEventIntelligence.classifyEvent) {
      try {
        var c = global.ApexEventIntelligence.classifyEvent(ev);
        if (c && (c.level === "HIGH" || c.level === "CRITICAL")) return c;
      } catch (e) {}
    }

    return { level: "MEDIUM", reason: "Standard", name: name };
  }

  function relevance(symbol, ev) {
    if (global.ApexEventIntelligence && global.ApexEventIntelligence.assetRelevance)
      return global.ApexEventIntelligence.assetRelevance(
        symbol,
        (ev && (ev.currency || ev.country)) || "USD"
      );
    var cur = String((ev && (ev.currency || ev.country)) || "USD").toUpperCase();
    if (/USD|US\b|UNITED STATES/.test(cur)) return { relevance: "HIGH", note: "USD event" };
    return { relevance: "MEDIUM", note: cur || "—" };
  }

  function isUsd(ev) {
    var cur = String((ev && (ev.currency || ev.country)) || "").toUpperCase();
    return !cur || /USD|US\b|UNITED STATES/.test(cur);
  }

  function pickEvent(symbol) {
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var now = Date.now();
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var ts = eventTs(e);
      if (!ts || ts < now - 90 * 60000 || ts > now + 7 * 24 * 3600000) continue;
      var full = Object.assign({}, e, { name: e.event || e.name, timestamp: ts });
      var cls = classify(full);
      var rel = relevance(symbol, full);
      if ((cls.level === "HIGH" || cls.level === "CRITICAL") && rel.relevance !== "LOW") {
        out.push({ ev: full, cls: cls, rel: rel, ts: ts, usd: isUsd(full) });
      }
    }
    out.sort(function (a, b) {
      if ((symbol === "XAUUSD" || symbol === "BTCUSD") && a.usd !== b.usd) return a.usd ? -1 : 1;
      return a.ts - b.ts;
    });
    if (!out.length) return null;
    for (var j = 0; j < out.length; j++) {
      var nm = String((out[j].ev && (out[j].ev.name || out[j].ev.event)) || "").toUpperCase();
      if (/FOMC|FED\b|INTEREST RATE|POWELL/.test(nm)) return out[j];
    }
    return out[0];
  }

  async function ensureCalendar(force) {
    var now = Date.now();
    var existing = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    if (!force && existing.length && now - state.calAt < 30000) return existing;
    try {
      var r = await fetch("/api/calendar?_=" + now);
      var d = await r.json();
      var raw = (d && (d.events || d.data)) || [];
      var list = [];
      for (var i = 0; i < raw.length; i++) {
        var ev = raw[i];
        var t = ev.timestamp || new Date(ev.time || ev.datetime || 0).getTime();
        if (!t || isNaN(t)) continue;
        list.push({
          id: ev.id || null,
          name: ev.name || ev.event || "Event",
          event: ev.name || ev.event || "Event",
          time: ev.time || new Date(t).toISOString(),
          datetime: ev.datetime || new Date(t).toISOString(),
          timestamp: t,
          currency: ev.currency || ev.country || "",
          importance: String(ev.importance || "").toUpperCase() || "MEDIUM",
          actual: ev.actual,
          forecast: ev.forecast,
          previous: ev.previous
        });
      }
      list.sort(function (a, b) { return a.timestamp - b.timestamp; });
      global.ALL_EVENTS = list;
      global._aeLastCalendarEvents = list;
      state.calAt = now;
      return list;
    } catch (e) {
      return existing;
    }
  }

  function structureContext(analysis) {
    if (!analysis) {
      return { lean: null, label: "—", confidence: 0, evidence: ["Open Terminal for structure context"] };
    }
    var bias = String(analysis.bias || "NEUTRAL").toUpperCase();
    var score = Number(analysis.score);
    if (isNaN(score)) score = 0;
    var evidence = [];
    if (analysis.structure) evidence.push("Structure: " + analysis.structure);
    if (analysis.liquidity) evidence.push("Liquidity: " + analysis.liquidity);
    if (analysis.momentum) evidence.push("Displacement: " + analysis.momentum);
    if (score) evidence.push("PA score: " + score + "/100");
    if (bias !== "BUY" && bias !== "SELL") {
      return { lean: null, label: "NO CLEAR LEAN", confidence: score, evidence: evidence };
    }
    return {
      lean: bias,
      label: bias,
      confidence: Math.min(95, Math.max(score, 20)),
      evidence: evidence,
      entry: analysis.entry,
      sl: analysis.sl,
      tp1: analysis.tp1,
      tp2: analysis.tp2
    };
  }

  function phaseFromMins(mins) {
    if (mins == null) return "NO EVENT";
    if (mins > 60) return "STANDBY";
    if (mins > 5) return "PREPARE";
    if (mins > 1) return "ARM";
    if (mins > 0) return "ENTRY WINDOW";
    if (mins > -3) return "FIRST IMPULSE";
    if (mins > -20) return "SECOND RIDE WATCH";
    if (mins > -60) return "POST EVENT";
    return "SESSION";
  }

  function detectImpulse(candles, releaseTs, price) {
    if (!candles || candles.length < 3 || !releaseTs) {
      return { dir: null, label: "WAITING FOR PRINT", note: "Need post-release candles", strength: 0 };
    }
    var relSec = Math.floor(releaseTs / 1000);
    var pre = null, postBars = [];
    for (var i = 0; i < candles.length; i++) {
      var t = Number(candles[i].time);
      if (t <= relSec) pre = candles[i];
      if (t >= relSec - 60 && t <= relSec + 900) postBars.push(candles[i]);
    }
    if (!pre && candles.length) pre = candles[Math.max(0, candles.length - 6)];
    if (!postBars.length) postBars = candles.slice(-4);
    var openRef = pre ? Number(pre.close) : Number(postBars[0].open);
    var hi = -Infinity, lo = Infinity, last = openRef;
    for (var j = 0; j < postBars.length; j++) {
      if (postBars[j].high > hi) hi = postBars[j].high;
      if (postBars[j].low < lo) lo = postBars[j].low;
      last = Number(postBars[j].close);
    }
    if (price != null && !isNaN(Number(price))) last = Number(price);
    var up = hi - openRef, dn = openRef - lo, net = last - openRef;
    var dir = null;
    if (Math.abs(net) < (up + dn) * 0.05) dir = null;
    else if (net > 0 && up >= dn * 0.7) dir = "BUY";
    else if (net < 0 && dn >= up * 0.7) dir = "SELL";
    else if (up > dn * 1.2) dir = "BUY";
    else if (dn > up * 1.2) dir = "SELL";
    return {
      dir: dir,
      label: dir === "BUY" ? "SPIKE UP" : dir === "SELL" ? "SPIKE DOWN" : "TWO-WAY / CHOP",
      note: "Release ref " + openRef.toFixed(2) + " → " + last.toFixed(2),
      strength: Math.max(up, dn),
      openRef: openRef,
      last: last
    };
  }

  function dualLegPlaybook(phase, ctx, impulse, cls) {
    var lean = ctx && ctx.lean;
    var opp = lean === "BUY" ? "SELL" : lean === "SELL" ? "BUY" : null;
    var leg1Dir = null, leg2Dir = lean;
    if (phase === "FIRST IMPULSE") {
      leg1Dir = impulse && impulse.dir ? impulse.dir : null;
      if (leg1Dir && lean && leg1Dir !== lean) leg2Dir = lean;
      else if (leg1Dir && lean && leg1Dir === lean) leg2Dir = opp;
      else leg2Dir = lean;
    } else if (phase === "SECOND RIDE WATCH" || phase === "POST EVENT") {
      leg1Dir = impulse && impulse.dir ? impulse.dir : null;
      if (leg1Dir && lean && leg1Dir !== lean) leg2Dir = lean;
      else if (leg1Dir) leg2Dir = leg1Dir === "BUY" ? "SELL" : "BUY";
      else leg2Dir = lean;
    }
    var headline = "";
    if (phase === "FIRST IMPULSE") {
      headline = leg1Dir
        ? "LEG 1 LIVE: " + leg1Dir + " · prepare LEG 2 " + (leg2Dir || "structure")
        : "LEG 1: waiting for clear spike from the print";
    } else if (phase === "SECOND RIDE WATCH" || phase === "POST EVENT") {
      headline = leg2Dir
        ? "LEG 2 FOCUS: " + leg2Dir + (leg1Dir ? " after " + leg1Dir + " spike" : "")
        : "LEG 2: wait for acceptance after the event";
    } else if (phase === "ENTRY WINDOW" || phase === "ARM") {
      headline = lean
        ? "Event lean " + lean + " · LEG 1 = first spike · LEG 2 often " + (opp || "fade")
        : "ARMED — trade the first FOMC impulse, then the second ride";
    } else {
      headline = lean
        ? "Pre-event context " + lean + " · arms near release"
        : "Stand by for FOMC / high-impact · dual-leg near release";
    }
    return {
      critical: !!(cls && cls.level === "CRITICAL"),
      lean: lean,
      leg1: {
        name: "LEG 1 · FIRST IMPULSE",
        direction: leg1Dir || "PRINT DECIDES",
        label: leg1Dir ? (leg1Dir === "BUY" ? "BUY the spike" : "SELL the spike") : "Trade first print impulse",
        timing: "Release → ~1–3 minutes",
        manage: "Scalp only · tight trail · do not marry the spike",
        kill: "Spike stalls / reclaim of release open → flatten for Leg 2"
      },
      leg2: {
        name: "LEG 2 · SECOND RIDE",
        direction: leg2Dir || "WAIT STRUCTURE",
        label: leg2Dir ? (leg2Dir === "BUY" ? "BUY second ride" : "SELL second ride") : "Wait acceptance",
        timing: "After first impulse · often into next H1",
        manage: "Size down · wait acceptance",
        kill: "Opposite displacement or structural invalidation"
      },
      headline: headline,
      note: "CRITICAL Fed/FOMC — spike often fades. Not a guarantee."
    };
  }

  function buildPlan(opts) {
    opts = opts || {};
    var term = global.ApexTerminal && global.ApexTerminal.state;
    var symbol = opts.symbol || (term && term.symbol) || "XAUUSD";
    if (symbol !== "XAUUSD" && symbol !== "BTCUSD") symbol = "XAUUSD";
    var analysis = opts.analysis || (term && term.analysis) || null;
    var candles = opts.candles || (term && term.candles) || null;
    var price = opts.price != null ? Number(opts.price) : term && term.quote && term.quote.price;
    var ctx = structureContext(analysis);
    var picked = opts.event
      ? { ev: opts.event, cls: classify(opts.event), rel: relevance(symbol, opts.event), ts: eventTs(opts.event) }
      : pickEvent(symbol);

    if (!picked || !picked.ts) {
      return {
        ok: true,
        noEvent: true,
        symbol: symbol,
        phase: "NO EVENT",
        action: "No HIGH/CRITICAL event in window — calendar refreshes automatically",
        context: ctx,
        dual: null,
        soft: { direction: "WAIT", label: "—", lean: null }
      };
    }

    var mins = (picked.ts - Date.now()) / 60000;
    var phase = phaseFromMins(mins);
    var impulse = mins <= 0 ? detectImpulse(candles, picked.ts, price) : null;
    var dual = dualLegPlaybook(phase, ctx, impulse, picked.cls);
    var signalDir = "WAIT";
    if (phase === "FIRST IMPULSE" && impulse && impulse.dir) signalDir = impulse.dir;
    else if ((phase === "ARM" || phase === "ENTRY WINDOW") && ctx.lean) signalDir = ctx.lean;
    else if ((phase === "SECOND RIDE WATCH" || phase === "POST EVENT") && dual.leg2.direction && dual.leg2.direction !== "WAIT STRUCTURE")
      signalDir = dual.leg2.direction;

    return {
      ok: true,
      noEvent: false,
      symbol: symbol,
      price: price,
      event: {
        name: picked.ev.name || picked.ev.event,
        currency: picked.ev.currency || "USD",
        actual: picked.ev.actual,
        forecast: picked.ev.forecast,
        previous: picked.ev.previous,
        time: picked.ev.datetime || picked.ev.time
      },
      eventTs: picked.ts,
      classification: picked.cls,
      minutesToEvent: mins,
      countdownMs: picked.ts - Date.now(),
      phase: phase,
      context: ctx,
      impulse: impulse,
      dual: dual,
      soft: {
        direction: signalDir,
        label: signalDir,
        lean: ctx.lean,
        confidence: ctx.confidence || 0,
        status: phase
      },
      action: dual.headline,
      plans: {
        planA: {
          name: dual.leg1.name,
          direction: dual.leg1.direction,
          trigger: dual.leg1.label + " · " + dual.leg1.timing,
          manage: dual.leg1.manage,
          kill: dual.leg1.kill
        },
        planB: {
          name: dual.leg2.name,
          direction: dual.leg2.direction,
          trigger: dual.leg2.label + " · " + dual.leg2.timing,
          manage: dual.leg2.manage,
          kill: dual.leg2.kill
        }
      },
      disclaimer: "News event signal only. Leg 1 = print impulse. Leg 2 = second ride. Not a guarantee."
    };
  }

  function render(plan, rootId) {
    var root = $(rootId || "event-harvest-root");
    if (!root) return;
    if (!plan) {
      root.innerHTML = '<div class="panel p-3 text-xs text-muted">Loading news signals…</div>';
      return;
    }
    if (plan.noEvent) {
      root.innerHTML =
        '<div class="panel p-4 space-y-2">' +
        '<div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">News · Event Signal</div>' +
        '<div class="text-lg font-bold">No critical event in window</div>' +
        '<p class="text-xs text-muted">' +
        (plan.action || "") +
        "</p></div>";
      return;
    }
    var dir = (plan.soft && plan.soft.direction) || "WAIT";
    var color = dir === "BUY" ? "var(--buy)" : dir === "SELL" ? "var(--sell)" : "var(--muted)";
    var cd = fmtCountdown(plan.countdownMs);
    var evName = (plan.event && plan.event.name) || "Event";
    var lvl = (plan.classification && plan.classification.level) || "—";
    var html = "";
    html += '<div class="signal-card space-y-3">';
    html += '<div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">News · Event Signal</div>';
    html += '<div class="flex flex-wrap items-start justify-between gap-2">';
    html += "<div><div class=\"text-xl font-bold\">" + evName + "</div>";
    html += '<div class="text-xs text-muted mono mt-1">' + lvl + " · " + (plan.phase || "") + " · " + cd + "</div></div>";
    html += '<div class="text-3xl font-extrabold" style="color:' + color + '">' + dir + "</div></div>";
    html += '<div class="text-sm">' + (plan.action || "") + "</div>";
    if (plan.plans) {
      html += '<div class="grid sm:grid-cols-2 gap-2 text-xs">';
      ["planA", "planB"].forEach(function (k) {
        var p = plan.plans[k];
        if (!p) return;
        html +=
          '<div class="rounded border border-border p-3">' +
          '<div class="kpi mb-1">' +
          p.name +
          "</div>" +
          '<div class="text-lg font-bold" style="color:' +
          (p.direction === "BUY" ? "var(--buy)" : p.direction === "SELL" ? "var(--sell)" : "var(--muted)") +
          '">' +
          p.direction +
          "</div>" +
          '<div class="mt-1 text-muted">' +
          p.trigger +
          "</div>" +
          "<div class=\"mt-1\">" +
          p.manage +
          "</div>" +
          '<div class="mt-1 text-[10px] text-muted">Kill: ' +
          p.kill +
          "</div></div>";
      });
      html += "</div>";
    }
    if (plan.context && plan.context.evidence && plan.context.evidence.length) {
      html +=
        '<div class="text-[11px] text-muted">' +
        plan.context.evidence.join(" · ") +
        "</div>";
    }
    html +=
      '<div class="text-[10px] text-muted">' +
      (plan.disclaimer || "") +
      "</div></div>";
    root.innerHTML = html;
  }

  function runSync(opts) {
    var plan = buildPlan(opts || {});
    state.lastPlan = plan;
    render(plan, "event-harvest-root");
    var inline = $("event-harvest-inline");
    if (inline) {
      if (plan.noEvent) {
        inline.innerHTML = "";
        inline.classList.add("hidden");
      } else {
        inline.classList.remove("hidden");
        render(plan, "event-harvest-inline");
      }
    }
    return plan;
  }

  async function run(opts) {
    render(null, "event-harvest-root");
    await ensureCalendar(false);
    return runSync(opts);
  }

  function startAuto() {
    if (state.timer) clearInterval(state.timer);
    run({});
    state.timer = setInterval(function () {
      run({});
    }, 15000);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startAuto);
    else startAuto();
  }

  global.ApexEventHarvest = {
    run: run,
    buildPlan: buildPlan,
    ensureCalendar: ensureCalendar,
    getState: function () {
      return state;
    },
    render: render
  };
})(typeof window !== "undefined" ? window : this);
