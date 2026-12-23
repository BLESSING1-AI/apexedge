/**
 * ApexEdge AETHER X — Command tab driven by /api/aether-scan
 * XAUUSD + BTCUSD only. Shows decision, confidence, Entry/SL/TP1/TP2/TP3 or NO_TRADE.
 * SIGNAL-ONLY.
 */
(function () {
  var AETHER_SYMBOLS = [
    { symbol: "XAUUSD", name: "Gold" },
    { symbol: "BTCUSD", name: "Bitcoin" }
  ];
  var selected = "XAUUSD";
  var lastBySymbol = {};
  var scanning = false;

  function $(id) { return document.getElementById(id); }
  function setText(id, v) { var el = $(id); if (el) el.textContent = v == null ? "—" : String(v); }
  function fmt(sym, n) {
    if (n == null || isNaN(n)) return "—";
    return Number(n).toFixed(sym === "BTCUSD" ? 1 : 2);
  }

  function ensureLevelsPanel() {
    if ($("aether-levels")) return;
    var panel = document.querySelector("#view-command .panel.rounded-lg.p-4");
    if (!panel) return;
    var box = document.createElement("div");
    box.id = "aether-levels";
    box.className = "mt-4 space-y-3";
    box.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">AETHER X plan</div>' +
      '<button type="button" id="btn-aether-scan" class="px-3 py-1.5 text-xs font-semibold bg-accent text-black rounded">Scan now</button>' +
      "</div>" +
      '<div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm mono" id="aether-level-grid">' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">Entry</div><div class="font-semibold" id="ax-entry">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">SL</div><div class="font-semibold sell" id="ax-sl">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">RR1</div><div class="font-semibold" id="ax-rr">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">TP1 · 1R · 40%</div><div class="font-semibold buy" id="ax-tp1">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">TP2 · 2R · 30%</div><div class="font-semibold buy" id="ax-tp2">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">TP3 · 3R · 30%</div><div class="font-semibold buy" id="ax-tp3">—</div></div>' +
      "</div>" +
      '<p class="text-[10px] text-muted" id="ax-meta">Signal-only · min conf 75 · min RR 1.8 · no broker execution</p>';
    panel.appendChild(box);
    var btn = $("btn-aether-scan");
    if (btn) btn.addEventListener("click", function () { runScan(selected, true); });
  }

  function renderInstrumentTabs() {
    var el = $("instrument-tabs");
    if (!el) return;
    el.innerHTML = AETHER_SYMBOLS.map(function (ins) {
      var a = ins.symbol === selected;
      return '<button type="button" data-sym="' + ins.symbol + '" class="px-3 py-1.5 text-xs font-medium rounded border ' +
        (a ? "border-accent bg-accent/10 text-accent" : "border-border") + '">' + ins.symbol + "</button>";
    }).join("");
    el.querySelectorAll("button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selected = btn.getAttribute("data-sym");
        renderInstrumentTabs();
        applyResult(lastBySymbol[selected] || null);
        runScan(selected, false);
      });
    });
  }

  function clearLevels() {
    ["ax-entry", "ax-sl", "ax-rr", "ax-tp1", "ax-tp2", "ax-tp3"].forEach(function (id) { setText(id, "—"); });
  }

  function applyResult(res) {
    ensureLevelsPanel();
    if (!res) {
      setText("cc-action", "SCAN");
      setText("cc-action-detail", "Tap Scan now for AETHER X decision");
      setText("cc-state", "—");
      setText("cc-regime", "—");
      setText("cc-confidence", "—");
      setText("cc-score", "—");
      setText("cc-why", "Waiting for first AETHER scan…");
      clearLevels();
      return;
    }

    var name = (AETHER_SYMBOLS.find(function (x) { return x.symbol === res.symbol; }) || {}).name || res.symbol;
    setText("cc-symbol", res.symbol);
    setText("cc-name", name);

    var decision = res.decision || "NO_TRADE";
    var act = $("cc-action");
    if (act) {
      act.textContent = decision;
      act.className = "text-lg font-bold " + (decision === "BUY" ? "buy" : decision === "SELL" ? "sell" : "wait");
    }

    var conf = res.confidence != null ? res.confidence : 0;
    setText("cc-confidence", conf ? conf + "/100" : "—");
    setText("cc-score", conf ? conf + "/100" : "—");
    setText("cc-state", decision === "NO_TRADE" ? "NO TRADE" : decision);

    var analysis = res.analysis || {};
    setText("cc-regime", analysis.regime || (res.event && res.event.phase) || "—");

    var sessionEl = $("cc-session");
    if (sessionEl) {
      var h = new Date().getUTCHours();
      sessionEl.textContent = h < 7 ? "ASIA" : h < 12 ? "LONDON" : h < 16 ? "LONDON/NY" : h < 21 ? "NEW YORK" : "ASIA";
    }

    var eventRisk = $("cc-event-risk");
    if (eventRisk) {
      var mode = res.event && res.event.policy ? res.event.policy.mode : "NORMAL";
      eventRisk.textContent = mode === "BLACKOUT" || mode === "EVENT_REACTION" ? "HIGH" : mode === "PRE_EVENT" ? "MED" : "LOW";
    }

    if (decision === "BUY" || decision === "SELL") {
      setText("cc-action-detail", (analysis.explanation || decision + " setup") + " · signal-only");
      setText("ax-entry", fmt(res.symbol, analysis.entry));
      setText("ax-sl", fmt(res.symbol, analysis.sl));
      setText("ax-rr", analysis.rr1 != null ? Number(analysis.rr1).toFixed(2) + "R" : "—");
      setText("ax-tp1", fmt(res.symbol, analysis.tp1));
      setText("ax-tp2", fmt(res.symbol, analysis.tp2));
      setText("ax-tp3", fmt(res.symbol, analysis.tp3));
      setText("cc-why", analysis.explanation || "Qualified AETHER X setup (conf ≥ 75, RR ≥ 1.8).");
      setText("action-alert", decision + " " + res.symbol);
      setText("action-detail", "Conf " + conf + " · RR1 " + (analysis.rr1 != null ? Number(analysis.rr1).toFixed(2) : "—"));
    } else {
      clearLevels();
      var reason = res.reason || "NO_TRADE";
      var detail = Array.isArray(res.detail) ? res.detail.join(", ") : (res.detail || "");
      var why = "NO_TRADE · " + reason + (detail ? " · " + detail : "");
      if (analysis.scores && analysis.scores.total != null) why += " · score " + analysis.scores.total;
      if (analysis.direction) why += " · bias was " + analysis.direction;
      setText("cc-action-detail", reason.replace(/_/g, " "));
      setText("cc-why", why);
      setText("action-alert", "NO TRADE");
      setText("action-detail", reason.replace(/_/g, " "));
    }

    var meta = $("ax-meta");
    if (meta) {
      var src = res.data && res.data.m15 ? res.data.m15.source : "—";
      meta.textContent =
        "AETHER X · " + (res.strategyVersion || "v1") +
        " · data " + src +
        " · " + (res.durationMs != null ? res.durationMs + "ms" : "") +
        " · signal-only · never executes";
    }
  }

  async function runScan(symbol, forceUi) {
    if (scanning) return;
    scanning = true;
    ensureLevelsPanel();
    var btn = $("btn-aether-scan");
    if (btn) { btn.disabled = true; btn.textContent = "Scanning…"; }
    if (forceUi) {
      setText("cc-action", "SCANNING");
      setText("cc-action-detail", "H4 / H1 / M15 confluence…");
    }
    try {
      var r = await fetch("/api/aether-scan?symbol=" + encodeURIComponent(symbol), { cache: "no-store" });
      var data = await r.json();
      if (!r.ok || !data || !data.ok || !data.results || !data.results.length) {
        applyResult({
          symbol: symbol,
          decision: "NO_TRADE",
          reason: (data && data.error) || "SCAN_FAILED",
          detail: data && data.message,
          confidence: 0
        });
      } else {
        var res = data.results[0];
        lastBySymbol[symbol] = res;
        applyResult(res);
      }
    } catch (e) {
      applyResult({ symbol: symbol, decision: "NO_TRADE", reason: "NETWORK_ERROR", detail: String(e.message || e), confidence: 0 });
    } finally {
      scanning = false;
      if (btn) { btn.disabled = false; btn.textContent = "Scan now"; }
    }
  }

  function boot() {
    // Restrict global instrument list if app.js already defined it
    try {
      if (typeof INSTRUMENTS !== "undefined") {
        INSTRUMENTS.length = 0;
        AETHER_SYMBOLS.forEach(function (s) { INSTRUMENTS.push(s); });
      }
      if (typeof selectedSymbol !== "undefined") selectedSymbol = "XAUUSD";
    } catch (e) {}

    ensureLevelsPanel();
    renderInstrumentTabs();
    runScan(selected, true);
    setInterval(function () { runScan(selected, false); }, 3 * 60 * 1000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(boot, 400); });
  else setTimeout(boot, 400);
})();
