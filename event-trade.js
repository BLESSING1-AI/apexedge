/**
 * ApexEdge Event Desk
 * How profitable event traders work:
 *  - treat print as volatility (not a free tip)
 *  - pre-define max loss / size / when ride 1 is done
 *  - ~1m pre-entry lean OR first clear push after print
 *  - ride 1 = first impulse → exit at stall
 *  - ride 2 = optional next clean leg only
 *  - overall direction = lean, never a guarantee
 */
(function () {
  var state = { lastFetch: 0, events: [], preferredDir: null, locked: null, autoRanFor: null, analysing: false };

  function $(id) { return document.getElementById(id); }

  function ensureShell() {
    var root = $("events-root");
    if (!root) return null;
    if (root.getAttribute("data-ready") === "2") return root;
    root.innerHTML =
      '<div class="space-y-3">' +
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div><div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Event Desk</div>' +
      '<div class="text-xs text-muted">Risk first · overall lean · ~1m / first push · ride 1 · ride 2</div></div>' +
      '<button type="button" id="evt-refresh" class="tf-btn text-xs">Refresh calendar</button></div>' +

      /* Pro process banner */
      '<div class="panel rounded-lg p-3 space-y-2 border border-accent/40 bg-accent/5">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">How this desk is meant to be traded</div>' +
      '<ul class="text-[11px] text-muted space-y-1 list-disc list-inside">' +
      '<li><span class="text-white">Volatility, not a tip</span> — NFP/CPI/PPI often spike both ways. Edge is reaction + size, not guessing the number.</li>' +
      '<li><span class="text-white">Pre-define the trade</span> — max loss, hard stop, when ride 1 is “done”, whether ride 2 is allowed.</li>' +
      '<li><span class="text-white">Small size</span> — event risk is for survival (e.g. 0.25–0.5% of account). Never double size because “it’s NFP”.</li>' +
      '<li><span class="text-white">Overall direction is a lean</span> — not a guarantee. Prefer it when price agrees; otherwise follow the clear push.</li>' +
      '</ul></div>' +

      /* Next event card */
      '<div class="panel rounded-lg p-3 space-y-2" id="evt-next-card">' +
      '<div class="text-[10px] text-muted uppercase">Next high-impact</div>' +
      '<div class="text-lg font-bold" id="evt-title">Loading…</div>' +
      '<div class="text-xs text-muted mono" id="evt-when">—</div>' +
      '<div class="text-2xl font-bold mt-1" id="evt-bias">—</div>' +
      '<div class="rounded border border-border px-3 py-2 mt-1">' +
      '<div class="text-[9px] uppercase text-muted">Overall event direction</div>' +
      '<div class="text-xl font-bold" id="evt-overall">—</div>' +
      '<div class="text-[11px] text-muted" id="evt-overall-note">—</div></div>' +
      '<div class="text-sm" id="evt-detail">—</div>' +
      '<div class="grid grid-cols-2 gap-2 text-xs mt-2" id="evt-print-stats"></div>' +
      '<div class="text-[11px] text-muted border-t border-border pt-2" id="evt-plan">—</div>' +
      '</div>' +

      /* Pre-trade checklist */
      '<div class="panel rounded-lg p-3 space-y-2" id="evt-checklist">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Before the print — checklist</div>' +
      '<div class="grid grid-cols-1 gap-1.5 text-[11px]" id="evt-check-rows">' +
      '<label class="flex items-start gap-2 cursor-pointer"><input type="checkbox" class="evt-check mt-0.5" data-k="size" /> <span><span class="text-white">Size set</span> — fixed fraction only (e.g. ≤0.5%). No revenge size.</span></label>' +
      '<label class="flex items-start gap-2 cursor-pointer"><input type="checkbox" class="evt-check mt-0.5" data-k="stop" /> <span><span class="text-white">Hard stop placed</span> — accept wider spreads; stop is non-negotiable.</span></label>' +
      '<label class="flex items-start gap-2 cursor-pointer"><input type="checkbox" class="evt-check mt-0.5" data-k="levels" /> <span><span class="text-white">Levels marked</span> — pre-event structure / invalidation noted.</span></label>' +
      '<label class="flex items-start gap-2 cursor-pointer"><input type="checkbox" class="evt-check mt-0.5" data-k="r1" /> <span><span class="text-white">Ride 1 exit rule</span> — stall / opposite wick / fixed scalp target — pick one.</span></label>' +
      '<label class="flex items-start gap-2 cursor-pointer"><input type="checkbox" class="evt-check mt-0.5" data-k="r2" /> <span><span class="text-white">Ride 2 decision</span> — allowed only if clean leg; otherwise stand down.</span></label>' +
      '</div>' +
      '<p class="text-[10px] text-muted" id="evt-check-status">Checks save on this device. Unchecked = not ready for forced pre-entry.</p>' +
      '</div>' +

      /* Upcoming list */
      '<div class="panel rounded-lg p-3">' +
      '<div class="text-[10px] uppercase text-accent font-semibold mb-2">Upcoming (USD / high impact)</div>' +
      '<div id="evt-list" class="space-y-2 text-sm"></div></div>' +

      /* Playbook steps */
      '<div class="panel rounded-lg p-3 space-y-1 border border-accent/30">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Playbook · in and out</div>' +
      '<ol class="text-[11px] text-muted space-y-0.5 list-decimal list-inside">' +
      '<li><span class="text-white">~1 minute before</span> — enter small only if overall lean is BUY/SELL; if NO LEAN, wait for first clear push.</li>' +
      '<li><span class="text-white">Ride 1</span> — go with the first directional burst (prefer overall if price agrees).</li>' +
      '<li><span class="text-white">Close ride 1</span> — exit when that impulse stalls (do not hold hoping for more).</li>' +
      '<li><span class="text-white">Ride 2</span> — optional next clean leg only, then out again. Skip if messy.</li>' +
      '</ol>' +
      '<p class="text-[10px] text-muted pt-1">Nobody always wins NFP/PPI. Process wins over time. Hard stop always.</p>' +
      '</div></div>';
    root.setAttribute("data-ready", "2");
    var btn = $("evt-refresh");
    if (btn) btn.onclick = function () { pullCalendar(true).then(renderAll); };
    bindChecklist();
    return root;
  }

  function bindChecklist() {
    var key = "ae_evt_checklist";
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch (e) {}
    var boxes = document.querySelectorAll(".evt-check");
    boxes.forEach(function (box) {
      var k = box.getAttribute("data-k");
      box.checked = !!saved[k];
      box.onchange = function () {
        try {
          var cur = JSON.parse(localStorage.getItem(key) || "{}") || {};
          cur[k] = !!box.checked;
          localStorage.setItem(key, JSON.stringify(cur));
        } catch (e2) {}
        updateCheckStatus();
      };
    });
    updateCheckStatus();
  }

  function updateCheckStatus() {
    var boxes = document.querySelectorAll(".evt-check");
    var n = 0, t = 0;
    boxes.forEach(function (b) { t++; if (b.checked) n++; });
    var el = $("evt-check-status");
    if (!el) return;
    if (n === t && t > 0) {
      el.textContent = "Checklist complete — ready for disciplined event execution.";
      el.className = "text-[10px] text-accent";
    } else {
      el.textContent = n + "/" + t + " ready. Unchecked items = reduce size or skip forced pre-entry.";
      el.className = "text-[10px] text-muted";
    }
  }

  function importanceRank(imp) {
    var u = String(imp || "").toUpperCase();
    if (u === "HIGH" || u === "3") return 3;
    if (u === "MEDIUM" || u === "2") return 2;
    return 1;
  }

  function mapApiEvent(ev) {
    var t = new Date(ev.time || ev.datetime || 0).getTime();
    if (!t || isNaN(t)) return null;
    var dt = new Date(t);
    var name = ev.name || ev.event || ev.title || "Event";
    var imp = String(ev.importance || ev.impact || "").toUpperCase() || "MEDIUM";
    var fakeout = /NFP|NONFARM|CPI|PPI|FOMC|INTEREST RATE|PAYROLL|EMPLOYMENT|GDP|PCE|RETAIL|ISM|CLAIM/i.test(name)
      ? "HIGH" : imp === "HIGH" ? "MEDIUM" : "LOW";
    var move = /NFP|NONFARM|CPI|FOMC|PAYROLL/i.test(name)
      ? "80-200 pts"
      : /PPI|GDP|PCE|RETAIL|ISM/i.test(name)
        ? "40-120 pts"
        : "20-60 pts";
    return {
      date: dt.toISOString().slice(0, 10),
      time: dt.toISOString().slice(11, 16),
      event: name,
      datetime: dt.toISOString(),
      fakeout: fakeout,
      move: move,
      currency: ev.currency || ev.country || "",
      importance: imp,
      actual: ev.actual,
      forecast: ev.forecast,
      previous: ev.previous,
      unit: ev.unit || "",
      source: ev.source || "calendar"
    };
  }

  async function pullCalendar(force) {
    var now = Date.now();
    if (!force && now - state.lastFetch < 60000 && state.events.length) return state.events;
    try {
      var r = await fetch("/api/calendar?_=" + now);
      var d = await r.json();
      var raw = (d && (d.events || d.items)) || [];
      var mapped = raw.map(mapApiEvent).filter(Boolean);
      mapped.sort(function (a, b) { return new Date(a.datetime) - new Date(b.datetime); });
      state.events = mapped;
      state.lastFetch = now;
      window.ALL_EVENTS = mapped.map(function (e) {
        return { date: e.date, time: e.time, event: e.event, datetime: e.datetime, fakeout: e.fakeout, move: e.move };
      });
      window.getUpcomingEvents = function () {
        var n = Date.now();
        return (window.ALL_EVENTS || []).filter(function (e) {
          return new Date(e.datetime).getTime() > n - 30 * 60000;
        });
      };
      window.getNextEvent = function () {
        var u = window.getUpcomingEvents();
        return u.length ? u[0] : null;
      };
      if (typeof window.renderCalendar === "function") try { window.renderCalendar(); } catch (e) {}
      if (typeof window.renderEventMode === "function") try { window.renderEventMode(); } catch (e2) {}
      if (typeof window.updateCountdown === "function") try { window.updateCountdown(); } catch (e3) {}
      return mapped;
    } catch (e) {
      console.error("calendar pull", e);
      return state.events;
    }
  }

  function nextHighImpact() {
    var now = Date.now();
    var list = state.events.filter(function (e) {
      var t = new Date(e.datetime).getTime();
      if (t < now - 45 * 60000) return false;
      var usd = !e.currency || /USD|US/i.test(e.currency);
      return usd && importanceRank(e.importance) >= 2;
    });
    list.sort(function (a, b) { return new Date(a.datetime) - new Date(b.datetime); });
    return list[0] || null;
  }

  function goldBias() {
    var el = document.getElementById("intel-bias") || document.getElementById("setup-bias");
    var t = el ? String(el.textContent || "").toUpperCase() : "";
    if (t.indexOf("BUY") >= 0) return "BUY";
    if (t.indexOf("SELL") >= 0) return "SELL";
    return "NEUTRAL";
  }

  function printGuidance(ev) {
    if (ev.actual == null || ev.forecast == null || isNaN(Number(ev.actual)) || isNaN(Number(ev.forecast))) return null;
    var actual = Number(ev.actual);
    var forecast = Number(ev.forecast);
    var name = String(ev.event || "");
    var beat = actual > forecast;
    var miss = actual < forecast;

    if (/CLAIM|UNEMPLOY/i.test(name)) {
      if (beat) return { dir: "BUY", note: "Claims above forecast → softer USD tendency → gold often bid on ride 1. Confirm with price." };
      if (miss) return { dir: "SELL", note: "Claims below forecast → firmer USD tendency → gold often offered on ride 1. Confirm with price." };
    }

    var higherStrongerUsd = /NFP|NONFARM|PAYROLL|EMPLOYMENT|ADP|GDP|RETAIL|ISM|PMI|CONFIDENCE/i.test(name)
      ? true
      : /CPI|PPI|PCE|INFLATION|CORE/i.test(name)
        ? true
        : null;

    if (higherStrongerUsd === true) {
      if (beat) return { dir: "SELL", note: "Print beat → firmer USD tendency → lean SELL on gold for ride 1. Exit at stall." };
      if (miss) return { dir: "BUY", note: "Print miss → softer USD tendency → lean BUY on gold for ride 1. Exit at stall." };
    }
    return { dir: "NEUTRAL", note: "In line or unclear — overall follows price reaction only. No forced direction." };
  }

  function phaseLabel(mins) {
    if (mins == null) return "—";
    if (mins > 120) return "PREPARE";
    if (mins > 30) return "GET READY";
    if (mins > 5) return "ARM";
    if (mins > 1) return "PRE-ENTRY SOON";
    if (mins > 0) return "ENTER ~1M";
    if (mins > -8) return "RIDE 1";
    if (mins > -25) return "RIDE 2";
    return "POST";
  }

  function renderAll() {
    ensureShell();
    var next = nextHighImpact() || (typeof window.getNextEvent === "function" ? window.getNextEvent() : null);
    if (next && next.datetime) {
      var match = state.events.filter(function (e) { return e.datetime === next.datetime || e.event === next.event; })[0];
      if (match) next = match;
    }

    var title = $("evt-title");
    var when = $("evt-when");
    var bias = $("evt-bias");
    var detail = $("evt-detail");
    var plan = $("evt-plan");
    var stats = $("evt-print-stats");
    var list = $("evt-list");

    if (!next) {
      if (title) title.textContent = "No upcoming high-impact USD events in feed";
      if (when) when.textContent = "Calendar last pull: " + (state.lastFetch ? new Date(state.lastFetch).toLocaleString() : "—");
      if (bias) { bias.textContent = "FLAT"; bias.className = "text-2xl font-bold text-muted"; }
      if (detail) detail.textContent = "Stay with Chart / Signals until the feed has a next event. Use the checklist before the next print.";
      if (plan) plan.textContent = "—";
      if (stats) stats.innerHTML = "";
      var o1 = $("evt-overall"); if (o1) { o1.textContent = "—"; o1.className = "text-xl font-bold text-muted"; }
      var o2 = $("evt-overall-note"); if (o2) o2.textContent = "—";
    } else {
      var t = new Date(next.datetime).getTime();
      var mins = Math.round((t - Date.now()) / 60000);
      var phase = phaseLabel(mins);
      if (title) title.textContent = next.event;
      if (when) {
        when.textContent =
          next.date + " · " + next.time + " UTC · " +
          (mins >= 0 ? mins + "m to release" : Math.abs(mins) + "m ago") +
          " · " + phase +
          (next.currency ? " · " + next.currency : "");
      }

      var g = printGuidance(next);
      var struct = goldBias();
      var dir = "WAIT";
      var note = "";
      var cls = "text-muted";

      if (mins > 5) {
        dir = "PREPARE";
        note = "Mark levels. Complete checklist. Overall lean guides ~1m pre-entry — size small, hard stop ready.";
        cls = "text-yellow-400";
      } else if (mins > 1) {
        dir = "ARM · " + (struct !== "NEUTRAL" ? struct : "STAND BY");
        note = "Under 5m. Order ready only if checklist + overall lean agree. Otherwise wait for first push after print.";
        cls = "text-yellow-400";
      } else if (mins > 0) {
        if (struct !== "NEUTRAL") {
          dir = "ENTER NOW · " + struct;
          note = "~1m window. Small size with overall lean. Hard stop. After print: ride 1 with first impulse, exit at stall.";
          cls = struct === "BUY" ? "text-accent" : "text-red-400";
        } else {
          dir = "ENTER ON FIRST PUSH";
          note = "No overall lean — do not force. Take only the first clear directional burst after the print.";
          cls = "text-yellow-400";
        }
      } else if (mins > -8) {
        if (g && g.dir && g.dir !== "NEUTRAL") {
          dir = "RIDE 1 · " + g.dir;
          note = g.note + " Close when impulse stalls — do not hold for a hero target.";
          cls = g.dir === "BUY" ? "text-accent" : "text-red-400";
        } else {
          dir = "RIDE 1 · FOLLOW PRICE";
          note = "Stay with first directional burst. Exit at stall. Skip if no clear impulse.";
          cls = "text-accent";
        }
      } else if (mins > -25) {
        dir = "RIDE 2 WINDOW";
        note = "Ride 1 should be closed. Next clean leg only, then out. If messy — stand down. Session survival > one more scalp.";
        cls = "text-yellow-400";
      } else {
        dir = "SESSION";
        note = "Event window closed — Chart / Signals. Journal what worked; do not chase late spikes.";
      }

      if (bias) {
        bias.textContent = dir;
        bias.className = "text-2xl font-bold " + cls;
      }
      if (detail) detail.textContent = note;

      var overallEl = $("evt-overall");
      var overallNote = $("evt-overall-note");
      var overallDir = "WAIT";
      var overallCls = "text-muted";
      var overallTxt = "";
      if (mins > 0) {
        if (struct === "BUY" || struct === "SELL") {
          overallDir = struct;
          overallCls = struct === "BUY" ? "text-accent" : "text-red-400";
          overallTxt = "Pre-print lean from structure. Use for ~1m pre-entry only with small size. After print, prefer ride 1 if price agrees.";
        } else {
          overallDir = "NO LEAN";
          overallTxt = "No clear structure bias — skip forced pre-entry; take first clear push after print only.";
        }
      } else if (g && g.dir && g.dir !== "NEUTRAL") {
        overallDir = g.dir;
        overallCls = g.dir === "BUY" ? "text-accent" : "text-red-400";
        overallTxt = "Post-print lean from actual vs forecast (tendency only). Ride 1 prefers this if price confirms; ride 2 only if clean.";
      } else if (mins > -25) {
        if (struct === "BUY" || struct === "SELL") {
          overallDir = struct;
          overallCls = struct === "BUY" ? "text-accent" : "text-red-400";
          overallTxt = "Print unclear/in-line — overall follows live structure. Still exit at stall.";
        } else {
          overallDir = "REACTION ONLY";
          overallTxt = "No textbook lean — trade only clear impulses, both rides small.";
        }
      } else {
        overallDir = "SESSION";
        overallTxt = "Event window done — use Chart / Signals for direction.";
      }
      if (overallEl) {
        overallEl.textContent = overallDir;
        overallEl.className = "text-xl font-bold " + overallCls;
      }
      if (overallNote) overallNote.textContent = overallTxt;

      if (plan) {
        plan.textContent =
          "Plan: overall " + overallDir +
          " · ~1m or first push · ride 1 → exit stall · ride 2 optional · expected " +
          (next.move || "—") +
          " · fakeout risk " + (next.fakeout || "HIGH") +
          " · hard stop · small size · never need this event to fix the week.";
      }
      if (stats) {
        function cell(k, v) {
          return '<div class="rounded border border-border px-2 py-1"><div class="text-[9px] text-muted">' + k + '</div><div class="font-semibold mono">' + (v != null && v !== "" ? v : "—") + '</div></div>';
        }
        stats.innerHTML =
          cell("Actual", next.actual) +
          cell("Forecast", next.forecast) +
          cell("Previous", next.previous) +
          cell("Impact", next.importance || next.fakeout);
      }
    }

    if (list) {
      var now = Date.now();
      var rows = state.events.filter(function (e) {
        var tt = new Date(e.datetime).getTime();
        return tt > now - 60 * 60000 && importanceRank(e.importance) >= 2;
      }).slice(0, 16);
      if (!rows.length) {
        list.innerHTML = '<p class="text-xs text-muted">No events loaded. Tap Refresh calendar.</p>';
      } else {
        list.innerHTML = rows.map(function (e) {
          var tt = new Date(e.datetime).getTime();
          var m = Math.round((tt - now) / 60000);
          var whenStr = m >= 0 ? m + "m" : Math.abs(m) + "m ago";
          var g2 = printGuidance(e);
          var tip = g2 && g2.dir && g2.dir !== "NEUTRAL" && m <= 0 ? g2.dir : phaseLabel(m);
          return (
            '<div class="flex justify-between gap-2 border-b border-border py-1.5">' +
            '<div class="min-w-0"><div class="font-medium truncate">' + e.event + '</div>' +
            '<div class="text-[10px] text-muted mono">' + e.date + " " + e.time + " UTC · " + (e.currency || "") + '</div></div>' +
            '<div class="text-right shrink-0"><div class="text-[11px] font-semibold">' + tip + '</div>' +
            '<div class="text-[10px] text-muted">' + whenStr + '</div></div></div>'
          );
        }).join("");
      }
    }
  }

  function boot() {
    ensureShell();
    pullCalendar(true).then(function () {
      renderAll();
      if (typeof window.renderEventMode === "function") try { window.renderEventMode(); } catch (e) {}
      if (typeof window.renderCalendar === "function") try { window.renderCalendar(); } catch (e2) {}
    });
    setInterval(function () { pullCalendar(false).then(renderAll); }, 120000);
    setInterval(renderAll, 15000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  var tries = 0;
  var hook = setInterval(function () {
    tries++;
    if (typeof window.showView === "function" && !window._evtShowHook) {
      window._evtShowHook = true;
      var orig = window.showView;
      window.showView = function (name) {
        orig(name);
        if (name === "events") {
          ensureShell();
          pullCalendar(false).then(renderAll);
        }
      };
      clearInterval(hook);
    }
    if (tries > 40) clearInterval(hook);
  }, 250);
})();
