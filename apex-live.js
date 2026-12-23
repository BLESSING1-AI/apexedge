/**
 * ApexEdge AI — unified live frontend
 * XAUUSD + BTCUSD only. AETHER scan (conf>=75). Quotes from /api/price.
 * Signal-only. No broker execution.
 */
(function () {
  var SYMBOLS = [
    { symbol: "XAUUSD", name: "Gold" },
    { symbol: "BTCUSD", name: "Bitcoin" }
  ];
  var selected = "XAUUSD";
  var lastScan = {};
  var quotes = {};
  var scanning = false;

  function $(id) { return document.getElementById(id); }
  function setText(id, v) {
    var el = $(id);
    if (el) el.textContent = v == null || v === "" ? "—" : String(v);
  }
  function fmt(sym, n) {
    if (n == null || isNaN(n)) return "—";
    return Number(n).toFixed(sym === "BTCUSD" ? 1 : 2);
  }

  // —— Tabs ——
  function initTabs() {
    document.querySelectorAll(".tab-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var v = btn.getAttribute("data-view");
        document.querySelectorAll(".view").forEach(function (el) { el.classList.remove("active"); });
        document.querySelectorAll(".tab-btn").forEach(function (t) { t.classList.remove("active"); });
        btn.classList.add("active");
        var pane = $("view-" + v);
        if (pane) pane.classList.add("active");
      });
    });
  }

  function clock() {
    var el = $("live-clock");
    if (el) {
      el.textContent = new Date().toLocaleString("en-ZA", {
        timeZone: "Africa/Johannesburg",
        hour12: false
      }) + " SAST";
    }
  }

  // —— Instrument tabs ——
  function renderSymTabs() {
    var el = $("instrument-tabs");
    if (!el) return;
    el.innerHTML = SYMBOLS.map(function (s) {
      var on = s.symbol === selected;
      return '<button type="button" data-sym="' + s.symbol +
        '" class="px-3 py-1.5 text-xs font-medium rounded border ' +
        (on ? "border-accent bg-accent/10 text-accent" : "border-border") + '">' +
        s.symbol + "</button>";
    }).join("");
    el.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        selected = b.getAttribute("data-sym");
        renderSymTabs();
        applyScan(lastScan[selected]);
        runScan(true);
      });
    });
  }

  // —— Quotes ——
  function renderQuotes() {
    var list = $("quotes-list");
    if (!list) return;
    var src = "—";
    list.innerHTML = SYMBOLS.map(function (ins) {
      var q = quotes[ins.symbol];
      if (q && q.ok && q.price != null && isFinite(Number(q.price))) {
        src = q.source || src;
        var pct = q.pct != null ? Number(q.pct) : null;
        var ch = q.change != null ? Number(q.change) : null;
        var pctStr = pct != null ? (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%" : "—";
        var chStr = ch != null ? (ch >= 0 ? "+" : "") + ch.toFixed(ins.symbol === "BTCUSD" ? 1 : 2) : "—";
        var cls = pct != null ? (pct < 0 ? "sell" : pct > 0 ? "buy" : "text-muted") : "text-muted";
        return '<div class="grid grid-cols-12 gap-1 px-3 py-3 items-center">' +
          '<div class="col-span-4"><div class="font-semibold">' + ins.symbol + '</div>' +
          '<div class="text-[10px] text-muted">' + ins.name + '</div></div>' +
          '<div class="col-span-3 text-right mono text-base font-semibold">' + fmt(ins.symbol, q.price) + '</div>' +
          '<div class="col-span-3 text-right mono text-sm font-semibold ' + cls + '">' + pctStr + '</div>' +
          '<div class="col-span-2 text-right mono text-xs ' + cls + '">' + chStr + '</div></div>';
      }
      return '<div class="grid grid-cols-12 gap-1 px-3 py-3"><div class="col-span-4 font-semibold">' +
        ins.symbol + '</div><div class="col-span-8 text-right text-muted text-xs">Loading…</div></div>';
    }).join("");
    setText("quotes-source", "Feed: " + src + " · reference only — enter on your broker");
  }

  async function loadQuotes() {
    try {
      var r = await fetch("/api/price", { cache: "no-store" });
      var data = await r.json();
      if (data && data.quotes) {
        quotes = data.quotes;
        renderQuotes();
        var q = quotes[selected];
        if (q && q.ok && q.price != null) {
          var nm = (SYMBOLS.find(function (x) { return x.symbol === selected; }) || {}).name || selected;
          var pct = q.pct != null ? Number(q.pct) : null;
          var line = nm + " · " + fmt(selected, q.price);
          if (pct != null) line += " " + (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%";
          setText("cc-name", line);
        }
      }
    } catch (e) {
      setText("quotes-source", "Feed error — retrying…");
    }
  }

  // —— Levels panel ——
  function ensureLevels() {
    if ($("aether-levels")) return;
    var panel = document.querySelector("#view-command .panel.rounded-lg.p-4");
    if (!panel) return;
    var box = document.createElement("div");
    box.id = "aether-levels";
    box.className = "mt-4 space-y-3";
    box.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">AETHER X plan</div>' +
      '<button type="button" id="btn-aether-scan" class="px-3 py-1.5 text-xs font-semibold bg-accent text-black rounded">Scan now</button></div>' +
      '<div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm mono">' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">Entry</div><div class="font-semibold" id="ax-entry">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">SL</div><div class="font-semibold sell" id="ax-sl">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">RR1</div><div class="font-semibold" id="ax-rr">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">TP1 · 1R</div><div class="font-semibold buy" id="ax-tp1">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">TP2 · 2R</div><div class="font-semibold buy" id="ax-tp2">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">TP3 · 3R</div><div class="font-semibold buy" id="ax-tp3">—</div></div></div>' +
      '<p class="text-[10px] text-muted" id="ax-meta">Signal-only · conf ≥ 75 · RR ≥ 1.8 · never executes</p>';
    panel.appendChild(box);
    var btn = $("btn-aether-scan");
    if (btn) btn.addEventListener("click", function () { runScan(true); });
  }

  function clearLevels() {
    ["ax-entry", "ax-sl", "ax-rr", "ax-tp1", "ax-tp2", "ax-tp3"].forEach(function (id) { setText(id, "—"); });
  }

  function applyScan(res) {
    ensureLevels();
    if (!res) {
      setText("cc-action", "WAIT");
      var act = $("cc-action");
      if (act) act.className = "text-lg font-bold wait";
      setText("cc-action-detail", "Tap Scan now");
      clearLevels();
      return;
    }
    setText("cc-symbol", res.symbol || selected);
    var decision = res.decision || "NO_TRADE";
    var conf = res.confidence != null ? Number(res.confidence) : 0;
    var a = res.analysis || {};
    var act = $("cc-action");

    if (decision === "BUY" || decision === "SELL") {
      if (act) {
        act.textContent = decision;
        act.className = "text-lg font-bold " + (decision === "BUY" ? "buy" : "sell");
      }
      setText("cc-action-detail", (a.explanation || decision) + " · signal-only");
      setText("cc-state", decision);
      setText("cc-regime", a.regime || "AETHER");
      setText("cc-confidence", conf + "/100");
      setText("cc-score", conf + "/100");
      setText("ax-entry", fmt(res.symbol, a.entry));
      setText("ax-sl", fmt(res.symbol, a.sl));
      setText("ax-rr", a.rr1 != null ? Number(a.rr1).toFixed(2) + "R" : "—");
      setText("ax-tp1", fmt(res.symbol, a.tp1));
      setText("ax-tp2", fmt(res.symbol, a.tp2));
      setText("ax-tp3", fmt(res.symbol, a.tp3));
      setText("cc-why", a.explanation || "Qualified AETHER X setup.");
      setText("action-alert", decision + " " + res.symbol);
      setText("action-detail", "Conf " + conf);
    } else {
      clearLevels();
      var reason = res.reason || "NO_TRADE";
      var detail = Array.isArray(res.detail) ? res.detail.join(", ") : (res.detail || "");
      var nearEvent = res.event && res.event.nearest;
      var mins = res.event && res.event.minutesToEvent;
      var inEvent = nearEvent && mins != null && mins > -60 && mins < 180;

      if (inEvent) {
        if (act) { act.textContent = "EVENT BIAS"; act.className = "text-lg font-bold high"; }
        setText("cc-action-detail", nearEvent.type + " window · wait print · not a full setup");
        setText("cc-state", "WAIT");
        setText("cc-regime", nearEvent.type + " WINDOW");
        setText("action-alert", nearEvent.type + " · PREPARE");
        setText("action-detail", "Need conf ≥ 75 for full plan");
      } else {
        if (act) { act.textContent = "NO TRADE"; act.className = "text-lg font-bold wait"; }
        setText("cc-action-detail", String(reason).replace(/_/g, " "));
        setText("cc-state", "NO TRADE");
        setText("cc-regime", a.regime || "—");
        setText("action-alert", "NO TRADE");
        setText("action-detail", String(reason).replace(/_/g, " "));
      }
      setText("cc-confidence", conf ? conf + "/100" : "—");
      setText("cc-score", conf ? conf + "/100" : "—");
      setText("cc-why",
        (inEvent ? "Event context only. " : "") +
        "NO_TRADE · " + reason +
        (detail ? " · " + detail : "") +
        (a.scores && a.scores.total != null ? " · score " + a.scores.total + "/100 (need 75)" : "") +
        ". Signal-only."
      );
    }

    var h = new Date().getUTCHours();
    setText("cc-session", h < 7 ? "ASIA" : h < 12 ? "LONDON" : h < 16 ? "LONDON/NY" : h < 21 ? "NEW YORK" : "ASIA");
    setText("cc-event-risk", inEvent ? "HIGH" : "LOW");

    var meta = $("ax-meta");
    if (meta) {
      var src = res.data && res.data.m15 ? res.data.m15.source : "—";
      meta.textContent =
        "AETHER X · " + src +
        (res.durationMs != null ? " · " + res.durationMs + "ms" : "") +
        " · signal-only · never executes";
    }
  }

  async function runScan(forceUi) {
    if (scanning) return;
    scanning = true;
    ensureLevels();
    var btn = $("btn-aether-scan");
    if (btn) { btn.disabled = true; btn.textContent = "Scanning…"; }
    if (forceUi) {
      var act = $("cc-action");
      if (act) { act.textContent = "SCANNING"; act.className = "text-lg font-bold high"; }
      setText("cc-action-detail", "H4 / H1 / M15…");
    }
    try {
      var r = await fetch("/api/aether-scan?symbol=" + encodeURIComponent(selected), { cache: "no-store" });
      var data = await r.json();
      if (!r.ok || !data || !data.ok || !data.results || !data.results.length) {
        lastScan[selected] = {
          symbol: selected,
          decision: "NO_TRADE",
          reason: (data && data.error) || "SCAN_FAILED",
          detail: data && data.message,
          confidence: 0
        };
      } else {
        lastScan[selected] = data.results[0];
      }
      applyScan(lastScan[selected]);
    } catch (e) {
      lastScan[selected] = {
        symbol: selected,
        decision: "NO_TRADE",
        reason: "NETWORK_ERROR",
        detail: String(e.message || e),
        confidence: 0
      };
      applyScan(lastScan[selected]);
    } finally {
      scanning = false;
      if (btn) { btn.disabled = false; btn.textContent = "Scan now"; }
    }
  }

  // —— Events ——
  var EVENT_ISO = "2026-12-23T13:30:00.000Z";
  var CAL = [
    { d: "2026-12-23", t: "15:30", name: "PCE + GDP", note: "Core PCE" },
    { d: "2027-01-08", t: "15:30", name: "NFP", note: "Jobs" },
    { d: "2027-01-13", t: "15:30", name: "CPI", note: "Inflation" },
    { d: "2027-01-14", t: "15:30", name: "PPI", note: "Pipeline" },
    { d: "2027-01-27", t: "21:00", name: "FOMC", note: "Rates" }
  ];

  function renderEvents() {
    var body = $("calendar-body");
    if (body) {
      body.innerHTML = CAL.map(function (e) {
        return '<tr><td class="px-3 py-2 mono text-xs">' + e.d + '</td><td class="px-3 py-2 text-xs">' +
          e.t + ' SAST</td><td class="px-3 py-2 text-sm">' + e.name +
          '</td><td class="px-3 py-2 text-xs text-muted">' + e.note + '</td></tr>';
      }).join("");
    }
    setText("event-title", "PCE + GDP · 23 Dec 2026");
    setText("event-time", "15:30 SAST · Core PCE primary");
    setText("event-bias", "EVENT BIAS");
    setText("event-fakeout", "HIGH");
    setText("event-move", "XAU around core PCE");
    setText("event-plan", "Soft core often supports gold · hot pressures gold");
    setText("event-plan-text", "Events context only. Full setups from Command scan (conf ≥ 75).");
  }

  function eventCountdown() {
    var m = (new Date(EVENT_ISO).getTime() - Date.now()) / 60000;
    var text = m > 0 ? Math.floor(m) + "m " + Math.floor((m * 60) % 60) + "s" : m > -60 ? "LIVE" : "—";
    setText("countdown", text);
    var cd = $("event-countdown");
    if (cd) cd.textContent = text;

    // Banner once
    if (!$("event-desk-banner") && m > -180 && m < 360) {
      var header = document.querySelector("header");
      if (header) {
        var bar = document.createElement("div");
        bar.id = "event-desk-banner";
        bar.className = "border-b border-accent/50 bg-accent/10";
        bar.innerHTML =
          '<div class="max-w-5xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">' +
          '<div class="min-w-0"><div class="text-[10px] uppercase tracking-wider text-accent font-semibold">PCE + GDP · TODAY</div>' +
          '<div class="text-sm font-semibold">23 Dec · 15:30 SAST · Core PCE</div>' +
          '<div class="text-[11px] text-muted">Banner only · Command needs conf ≥ 75 for a plan</div></div>' +
          '<div class="text-right"><div class="text-[10px] text-muted">COUNTDOWN</div>' +
          '<div class="mono text-sm font-semibold" id="event-countdown">' + text + '</div></div></div>';
        header.appendChild(bar);
      }
    }
  }

  // —— Risk ——
  function initRisk() {
    var btn = $("btn-calc-risk");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var bal = parseFloat(($("risk-balance") || {}).value) || 0;
      var pct = parseFloat(($("risk-pct") || {}).value) || 0;
      var entry = parseFloat(($("risk-entry") || {}).value);
      var sl = parseFloat(($("risk-sl") || {}).value);
      var tp = parseFloat(($("risk-tp") || {}).value);
      var riskAmt = bal * (pct / 100);
      var dist = Math.abs(entry - sl);
      var reward = Math.abs(tp - entry);
      var rr = dist > 0 ? reward / dist : 0;
      setText("out-risk-amt", "R " + riskAmt.toFixed(2));
      setText("out-reward", isFinite(reward) ? reward.toFixed(2) : "—");
      setText("out-rr", isFinite(rr) ? rr.toFixed(2) : "—");
      setText("out-dist", isFinite(dist) ? dist.toFixed(2) : "—");
    });
  }

  function boot() {
    initTabs();
    clock();
    setInterval(clock, 1000);
    renderSymTabs();
    ensureLevels();
    renderEvents();
    eventCountdown();
    setInterval(eventCountdown, 1000);
    initRisk();
    loadQuotes();
    runScan(true);
    setInterval(loadQuotes, 15000);
    setInterval(function () { runScan(false); }, 180000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
