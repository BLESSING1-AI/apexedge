/**
 * ApexEdge News · Event Signal — always shows structure lean + event legs
 */
(function (global) {
  "use strict";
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
    if (/GDP|PPI|RETAIL|JOBLESS|CLAIMS|ISM|PMI|UNEMPLOYMENT|EIA|CRUDE OIL STOCKS|HOME SALES|DURABLE|CONSUMER CONFIDENCE|PHILLY|EMPLOYMENT/.test(name))
      return { level: "HIGH", reason: "Macro", name: name };
    if (imp === "CRITICAL" || imp === "3" || imp === "HIGH IMPACT") return { level: "CRITICAL", reason: "Calendar impact", name: name };
    if (imp === "HIGH" || imp === "2") return { level: "HIGH", reason: "Calendar impact", name: name };
    return { level: "MEDIUM", reason: "Standard", name: name };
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
      if (cls.level !== "HIGH" && cls.level !== "CRITICAL") continue;
      out.push({ ev: full, cls: cls, ts: ts, usd: isUsd(full) });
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

  function readDomBias() {
    var el = $("setup-bias") || $("intel-bias");
    if (!el) return null;
    var t = String(el.textContent || "").toUpperCase();
    if (/\bBUY\b/.test(t)) return "BUY";
    if (/\bSELL\b/.test(t)) return "SELL";
    return null;
  }

  function resolveBias(analysis, candles) {
    var candidates = [];
    if (analysis) {
      candidates.push(analysis.bias, analysis.direction, analysis.signal, analysis.side, analysis.setupBias);
    }
    var term = global.ApexTerminal && global.ApexTerminal.state;
    if (term && term.analysis) {
      candidates.push(term.analysis.bias, term.analysis.direction, term.analysis.signal);
    }
    var dom = readDomBias();
    if (dom) candidates.push(dom);

    for (var i = 0; i < candidates.length; i++) {
      var b = String(candidates[i] || "").toUpperCase();
      if (b === "BUY" || b === "LONG" || b === "BULL") return "BUY";
      if (b === "SELL" || b === "SHORT" || b === "BEAR") return "SELL";
    }

    // Candle fallback: last 8 closes vs earlier
    if (candles && candles.length >= 10) {
      var n = candles.length;
      var mid = candles[n - 8].close;
      var last = candles[n - 1].close;
      if (last > mid * 1.0008) return "BUY";
      if (last < mid * 0.9992) return "SELL";
    }
    return null;
  }

  function structureContext(analysis, candles) {
    var lean = resolveBias(analysis, candles);
    var score = analysis ? Number(analysis.score) : 0;
    if (isNaN(score)) score = 0;
    var evidence = [];
    if (analysis) {
      if (analysis.structure) evidence.push("Structure: " + analysis.structure);
      if (analysis.liquidity) evidence.push("Liquidity: " + analysis.liquidity);
      if (analysis.momentum) evidence.push("Displacement: " + analysis.momentum);
      if (analysis.regime) evidence.push("Regime: " + analysis.regime);
      if (score) evidence.push("PA score: " + score + "/100");
    }
    if (!lean) {
      evidence.push(analysis ? "No clear BUY/SELL bias yet" : "Open Terminal so structure can load");
      return { lean: null, label: "NO CLEAR LEAN", confidence: score, evidence: evidence };
    }
    if (!evidence.length) evidence.push("Structure lean from price action");
    return {
      lean: lean,
      label: lean,
      confidence: Math.min(95, Math.max(score, lean ? 35 : 0)),
      evidence: evidence,
      entry: analysis && analysis.entry,
      sl: analysis && analysis.sl,
      tp1: analysis && analysis.tp1,
      tp2: analysis && analysis.tp2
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
    var pre = null,
      postBars = [];
    for (var i = 0; i < candles.length; i++) {
      var t = Number(candles[i].time);
      if (t <= relSec) pre = candles[i];
      if (t >= relSec - 60 && t <= relSec + 900) postBars.push(candles[i]);
    }
    if (!pre && candles.length) pre = candles[Math.max(0, candles.length - 6)];
    if (!postBars.length) postBars = candles.slice(-4);
    var openRef = pre ? Number(pre.close) : Number(postBars[0].open);
    var hi = -Infinity,
      lo = Infinity,
      last = openRef;
    for (var j = 0; j < postBars.length; j++) {
      if (postBars[j].high > hi) hi = postBars[j].high;
      if (postBars[j].low < lo) lo = postBars[j].low;
      last = Number(postBars[j].close);
    }
    if (price != null && !isNaN(Number(price))) last = Number(price);
    var up = hi - openRef,
      dn = openRef - lo,
      net = last - openRef;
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
      strength: Math.max(up, dn)
    };
  }

  function dualLegPlaybook(phase, ctx, impulse, cls) {
    var lean = ctx && ctx.lean;
    var opp = lean === "BUY" ? "SELL" : lean === "SELL" ? "BUY" : null;
    var leg1Dir = null,
      leg2Dir = lean;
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
    } else if (phase === "ARM" || phase === "ENTRY WINDOW") {
      leg1Dir = "PRINT DECIDES";
      leg2Dir = lean || "WAIT STRUCTURE";
    }
    var headline = "";
    if (phase === "FIRST IMPULSE") {
      headline = leg1Dir
        ? "LEG 1 LIVE: " + leg1Dir + " · prepare LEG 2 " + (leg2Dir || "structure")
        : "LEG 1: waiting for clear spike from the print";
    } else if (phase === "SECOND RIDE WATCH" || phase === "POST EVENT") {
      headline = leg2Dir
        ? "LEG 2 FOCUS: " + leg2Dir + (leg1Dir ? " after " + leg1Dir + " spike" : "")
        : "LEG 2: wait for acceptance";
    } else if (phase === "ENTRY WINDOW" || phase === "ARM") {
      headline = lean
        ? "STRUCTURE LEAN " + lean + " · Leg 1 = first spike · Leg 2 often " + (opp || "fade")
        : "ARMED — trade first impulse, then second ride";
    } else {
      headline = lean
        ? "STRUCTURE LEAN " + lean + " into the event · dual-leg near release"
        : "Building structure lean · dual-leg arms near release";
    }
    return {
      critical: !!(cls && cls.level === "CRITICAL"),
      lean: lean,
      leg1: {
        name: "LEG 1 · FIRST IMPULSE",
        direction: leg1Dir || "PRINT DECIDES",
        label: leg1Dir && leg1Dir !== "PRINT DECIDES" ? (leg1Dir === "BUY" ? "BUY the spike" : "SELL the spike") : "Trade first print impulse",
        timing: "Release → ~1–3 minutes",
        manage: "Scalp only · tight trail",
        kill: "Spike stalls → flatten for Leg 2"
      },
      leg2: {
        name: "LEG 2 · SECOND RIDE",
        direction: leg2Dir || "WAIT STRUCTURE",
        label: leg2Dir && leg2Dir !== "WAIT STRUCTURE" ? (leg2Dir === "BUY" ? "BUY second ride" : "SELL second ride") : "Wait acceptance",
        timing: "After first impulse",
        manage: "Size down · wait acceptance",
        kill: "Opposite displacement"
      },
      headline: headline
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
    var ctx = structureContext(analysis, candles);
    var picked = opts.event
      ? { ev: opts.event, cls: classify(opts.event), ts: eventTs(opts.event) }
      : pickEvent(symbol);

    if (!picked || !picked.ts) {
      return {
        ok: true,
        noEvent: true,
        symbol: symbol,
        phase: "NO EVENT",
        action: "No HIGH/CRITICAL event in window",
        context: ctx,
        dual: null,
        soft: { direction: ctx.lean || "WAIT", lean: ctx.lean, label: ctx.label }
      };
    }

    var mins = (picked.ts - Date.now()) / 60000;
    var phase = phaseFromMins(mins);
    var impulse = mins <= 0 ? detectImpulse(candles, picked.ts, price) : null;
    var dual = dualLegPlaybook(phase, ctx, impulse, picked.cls);

    // Active trade direction (what to act on now)
    var signalDir = "WAIT";
    if (phase === "FIRST IMPULSE" && impulse && impulse.dir) signalDir = impulse.dir;
    else if (phase === "SECOND RIDE WATCH" || phase === "POST EVENT") {
      if (dual.leg2.direction === "BUY" || dual.leg2.direction === "SELL") signalDir = dual.leg2.direction;
    } else if (phase === "ARM" || phase === "ENTRY WINDOW") {
      signalDir = "PRINT DECIDES";
    }

    // Always expose structure lean separately from active signal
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
        lean: ctx.lean,
        label: ctx.lean || "NO CLEAR LEAN",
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
      disclaimer: "Structure lean is from price action. Active signal follows event phase. Not a guarantee."
    };
  }

  function leanColor(lean) {
    if (lean === "BUY") return "var(--buy)";
    if (lean === "SELL") return "var(--sell)";
    return "var(--muted)";
  }

  function render(plan, rootId) {
    var root = $(rootId || "event-harvest-root");
    if (!root) return;
    if (!plan) {
      root.innerHTML = '<div class="panel p-3 text-xs text-muted">Loading news signals…</div>';
      return;
    }

    var lean = (plan.context && plan.context.lean) || (plan.soft && plan.soft.lean) || null;
    var leanLabel = lean || "NO CLEAR LEAN";
    var leanCol = leanColor(lean);
    var conf = (plan.context && plan.context.confidence) || (plan.soft && plan.soft.confidence) || 0;

    if (plan.noEvent) {
      root.innerHTML =
        '<div class="signal-card space-y-3">' +
        '<div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">News · Event Signal</div>' +
        '<div class="rounded border border-border p-3 flex items-center justify-between">' +
        '<div><div class="kpi">Structure lean</div><div class="text-2xl font-extrabold" style="color:' +
        leanCol +
        '">' +
        leanLabel +
        "</div></div>" +
        '<div class="text-right text-xs text-muted">Score ' +
        conf +
        "</div></div>" +
        '<p class="text-xs text-muted">' +
        (plan.action || "No critical event in window") +
        "</p>" +
        (plan.context && plan.context.evidence
          ? '<div class="text-[11px] text-muted">' + plan.context.evidence.join(" · ") + "</div>"
          : "") +
        "</div>";
      return;
    }

    var dir = (plan.soft && plan.soft.direction) || "WAIT";
    var dirCol = leanColor(dir === "PRINT DECIDES" ? null : dir);
    var cd = fmtCountdown(plan.countdownMs);
    var evName = (plan.event && plan.event.name) || "Event";
    var lvl = (plan.classification && plan.classification.level) || "—";

    var html = "";
    html += '<div class="signal-card space-y-3">';
    html += '<div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">News · Event Signal</div>';

    // Structure lean — always visible
    html +=
      '<div class="rounded border border-border p-3 grid grid-cols-2 gap-3">' +
      '<div><div class="kpi">Structure lean</div>' +
      '<div class="text-3xl font-extrabold" style="color:' +
      leanCol +
      '">' +
      leanLabel +
      "</div>" +
      '<div class="text-[10px] text-muted mt-1">From Terminal price action</div></div>' +
      '<div class="text-right"><div class="kpi">Active now</div>' +
      '<div class="text-2xl font-extrabold" style="color:' +
      dirCol +
      '">' +
      dir +
      "</div>" +
      '<div class="text-[10px] text-muted mt-1">' +
      (plan.phase || "") +
      " · " +
      cd +
      "</div></div></div>";

    html += '<div class="text-lg font-bold">' + evName + " · " + lvl + "</div>";
    html += '<div class="text-sm">' + (plan.action || "") + "</div>";

    if (plan.plans) {
      html += '<div class="grid sm:grid-cols-2 gap-2 text-xs">';
      ["planA", "planB"].forEach(function (k) {
        var p = plan.plans[k];
        if (!p) return;
        var pc = leanColor(p.direction === "PRINT DECIDES" || p.direction === "WAIT STRUCTURE" ? null : p.direction);
        html +=
          '<div class="rounded border border-border p-3">' +
          '<div class="kpi mb-1">' +
          p.name +
          "</div>" +
          '<div class="text-lg font-bold" style="color:' +
          pc +
          '">' +
          p.direction +
          "</div>" +
          '<div class="mt-1 text-muted">' +
          p.trigger +
          "</div>" +
          "<div class=\"mt-1\">" +
          p.manage +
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
      if (plan.noEvent && !(plan.context && plan.context.lean)) {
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
    await ensureCalendar(false);
    return runSync(opts);
  }

  function startAuto() {
    if (state.timer) clearInterval(state.timer);
    run({});
    state.timer = setInterval(function () {
      run({});
    }, 12000);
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
