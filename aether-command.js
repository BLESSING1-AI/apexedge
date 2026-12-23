/**
 * ApexEdge AETHER X — Command owner + Quotes fix
 * Command: full BUY/SELL only at conf >= 75
 * Quotes: fetch /api/price directly (fixes No valid quote)
 */
(function () {
  var AETHER_SYMBOLS = [
    { symbol: "XAUUSD", name: "Gold" },
    { symbol: "BTCUSD", name: "Bitcoin" }
  ];
  var selected = "XAUUSD";
  var lastBySymbol = {};
  var liveQuotes = {};
  var scanning = false;
  var ownUntil = 0;

  function $(id) { return document.getElementById(id); }
  function setText(id, v) {
    var el = $(id);
    if (!el) return;
    el.setAttribute("data-aether-owned", "1");
    el.textContent = v == null ? "—" : String(v);
  }
  function setHtml(id, html, className) {
    var el = $(id);
    if (!el) return;
    el.setAttribute("data-aether-owned", "1");
    el.innerHTML = html;
    if (className) el.className = className;
  }
  function fmt(sym, n) {
    if (n == null || isNaN(n)) return "—";
    return Number(n).toFixed(sym === "BTCUSD" ? 1 : 2);
  }
  function lockOwnership(ms) { ownUntil = Date.now() + (ms || 15000); }

  function installGuards() {
    try {
      if (typeof window.renderCommandCenter === "function" && !window.__apex_cc_patched) {
        window.__apex_cc_patched = true;
        window.__apex_renderCommandCenter = window.renderCommandCenter;
        window.renderCommandCenter = function () {
          if (Date.now() < ownUntil) return;
          return window.__apex_renderCommandCenter.apply(this, arguments);
        };
      }
    } catch (e) {}
  }

  function renderQuotes() {
    var list = $("quotes-list");
    if (!list) return;
    var src = "—";
    list.innerHTML = AETHER_SYMBOLS.map(function (ins) {
      var q = liveQuotes[ins.symbol];
      if (q && q.ok && q.price != null && isFinite(Number(q.price))) {
        if (q.source) src = q.source;
        var px = fmt(ins.symbol, q.price);
        var pct = q.pct != null ? Number(q.pct) : null;
        var ch = q.change != null ? Number(q.change) : null;
        // price API sometimes returns pct as already scaled oddly — display safely
        var pctStr = pct != null ? ((pct >= 0 ? "+" : "") + pct.toFixed(2) + "%") : "—";
        var chStr = ch != null ? ((ch >= 0 ? "+" : "") + ch.toFixed(ins.symbol === "BTCUSD" ? 1 : 2)) : "—";
        var cls = pct != null ? (pct < 0 ? "sell" : pct > 0 ? "buy" : "text-muted") : "text-muted";
        return '<div class="grid grid-cols-12 gap-1 px-3 py-3 items-center">' +
          '<div class="col-span-4"><div class="font-semibold">' + ins.symbol + '</div>' +
          '<div class="text-[10px] text-muted">' + ins.name + '</div></div>' +
          '<div class="col-span-3 text-right mono text-base font-semibold">' + px + '</div>' +
          '<div class="col-span-3 text-right mono text-sm font-semibold ' + cls + '">' + pctStr + '</div>' +
          '<div class="col-span-2 text-right mono text-xs ' + cls + '">' + chStr + '</div></div>';
      }
      var why = (q && q.error) ? String(q.error).slice(0, 40) : "Loading…";
      return '<div class="grid grid-cols-12 gap-1 px-3 py-3"><div class="col-span-4 font-semibold">' +
        ins.symbol + '</div><div class="col-span-8 text-right text-muted text-xs">' + why + '</div></div>';
    }).join("");
    setText("quotes-source", "Feed: " + src + " · reference only — enter on your broker");
  }

  async function refreshQuotes() {
    try {
      var r = await fetch("/api/price", { cache: "no-store" });
      var data = await r.json();
      if (data && data.quotes) {
        liveQuotes = data.quotes;
        renderQuotes();
        // light name line under symbol when on command
        var q = liveQuotes[selected];
        if (q && q.ok && q.price != null) {
          var name = (AETHER_SYMBOLS.find(function (x) { return x.symbol === selected; }) || {}).name || selected;
          var pct = q.pct != null ? Number(q.pct) : null;
          var line = name + " · " + fmt(selected, q.price);
          if (pct != null) line += " " + (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%";
          var nameEl = $("cc-name");
          if (nameEl && nameEl.getAttribute("data-aether-owned") === "1") {
            // keep owned name but allow price suffix via separate update only if not conflicting
          }
          setText("cc-name", line);
        }
      }
    } catch (e) {
      var list = $("quotes-list");
      if (list && !list.innerHTML) {
        list.innerHTML = '<div class="px-3 py-3 text-muted text-sm">Quote feed error</div>';
      }
    }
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
      '<div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm mono">' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">Entry</div><div class="font-semibold" id="ax-entry">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">SL</div><div class="font-semibold sell" id="ax-sl">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">RR1</div><div class="font-semibold" id="ax-rr">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">TP1 · 1R · 40%</div><div class="font-semibold buy" id="ax-tp1">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">TP2 · 2R · 30%</div><div class="font-semibold buy" id="ax-tp2">—</div></div>' +
      '<div class="bg-black/50 rounded p-2.5 border border-border"><div class="text-[9px] text-muted uppercase">TP3 · 3R · 30%</div><div class="font-semibold buy" id="ax-tp3">—</div></div>' +
      "</div>" +
      '<p class="text-[10px] text-muted" id="ax-meta">Signal-only · conf ≥ 75 · RR ≥ 1.8 · never executes</p>';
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
    installGuards();
    lockOwnership(25000);
    if (!res) {
      setHtml("cc-action", "WAIT", "text-lg font-bold wait");
      setText("cc-action-detail", "Tap Scan now");
      clearLevels();
      return;
    }

    var decision = res.decision || "NO_TRADE";
    var conf = res.confidence != null ? Number(res.confidence) : 0;
    var analysis = res.analysis || {};
    var eventLean = null;
    if (res.event && res.event.nearest) {
      var mins = res.event.minutesToEvent;
      if (mins != null && mins > -60 && mins < 180) eventLean = res.event.nearest.type || "EVENT";
    }

    setText("cc-symbol", res.symbol);

    if (decision === "BUY" || decision === "SELL") {
      setHtml("cc-action", decision, "text-lg font-bold " + (decision === "BUY" ? "buy" : "sell"));
      setText("cc-action-detail", (analysis.explanation || decision + " setup") + " · signal-only");
      setText("cc-state", decision);
      setText("cc-confidence", conf + "/100");
      setText("cc-score", conf + "/100");
      setText("cc-regime", analysis.regime || "AETHER");
      setText("ax-entry", fmt(res.symbol, analysis.entry));
      setText("ax-sl", fmt(res.symbol, analysis.sl));
      setText("ax-rr", analysis.rr1 != null ? Number(analysis.rr1).toFixed(2) + "R" : "—");
      setText("ax-tp1", fmt(res.symbol, analysis.tp1));
      setText("ax-tp2", fmt(res.symbol, analysis.tp2));
      setText("ax-tp3", fmt(res.symbol, analysis.tp3));
      setText("cc-why", analysis.explanation || "Qualified AETHER X setup.");
      setText("action-alert", decision + " " + res.symbol);
      setText("action-detail", "Conf " + conf + " · RR1 " + (analysis.rr1 != null ? Number(analysis.rr1).toFixed(2) : "—"));
    } else {
      clearLevels();
      var reason = res.reason || "NO_TRADE";
      var detail = Array.isArray(res.detail) ? res.detail.join(", ") : (res.detail || "");
      if (eventLean) {
        setHtml("cc-action", "EVENT BIAS", "text-lg font-bold high");
        setText("cc-action-detail", eventLean + " window · wait print · not a full AETHER entry");
        setText("cc-state", "WAIT");
        setText("cc-regime", eventLean + " WINDOW");
        setText("cc-confidence", conf ? conf + "/100" : "—");
        setText("cc-score", conf ? conf + "/100" : "—");
        setText("cc-why",
          "Event context only. Full AETHER setup needs conf ≥ 75. Scan: " + reason +
          (detail ? " (" + detail + ")" : "") +
          (analysis.scores && analysis.scores.total != null ? " · structure " + analysis.scores.total + "/100" : "") +
          ". Signal-only."
        );
        setText("action-alert", eventLean + " · PREPARE");
        setText("action-detail", "No full setup until conf ≥ 75");
      } else {
        setHtml("cc-action", "NO TRADE", "text-lg font-bold wait");
        setText("cc-action-detail", String(reason).replace(/_/g, " "));
        setText("cc-state", "NO TRADE");
        setText("cc-regime", analysis.regime || "—");
        setText("cc-confidence", conf ? conf + "/100" : "—");
        setText("cc-score", conf ? conf + "/100" : "—");
        setText("cc-why",
          "NO_TRADE · " + reason + (detail ? " · " + detail : "") +
          (analysis.scores && analysis.scores.total != null ? " · score " + analysis.scores.total + "/100 (need 75)" : "") +
          ". Signal-only."
        );
        setText("action-alert", "NO TRADE");
        setText("action-detail", String(reason).replace(/_/g, " "));
      }
    }

    var h = new Date().getUTCHours();
    setText("cc-session", h < 7 ? "ASIA" : h < 12 ? "LONDON" : h < 16 ? "LONDON/NY" : h < 21 ? "NEW YORK" : "ASIA");
    setText("cc-event-risk", eventLean ? "HIGH" : "LOW");

    var meta = $("ax-meta");
    if (meta) {
      var src = res.data && res.data.m15 ? res.data.m15.source : "—";
      meta.textContent = "AETHER X · " + src + (res.durationMs != null ? " · " + res.durationMs + "ms" : "") + " · signal-only";
    }
  }

  async function runScan(symbol, forceUi) {
    if (scanning) return;
    scanning = true;
    ensureLevelsPanel();
    var btn = $("btn-aether-scan");
    if (btn) { btn.disabled = true; btn.textContent = "Scanning…"; }
    if (forceUi) {
      setHtml("cc-action", "SCANNING", "text-lg font-bold high");
      setText("cc-action-detail", "H4 / H1 / M15…");
      lockOwnership(8000);
    }
    try {
      var r = await fetch("/api/aether-scan?symbol=" + encodeURIComponent(symbol), { cache: "no-store" });
      var data = await r.json();
      if (!r.ok || !data || !data.ok || !data.results || !data.results.length) {
        var fail = { symbol: symbol, decision: "NO_TRADE", reason: (data && data.error) || "SCAN_FAILED", detail: data && data.message, confidence: 0 };
        lastBySymbol[symbol] = fail;
        applyResult(fail);
      } else {
        lastBySymbol[symbol] = data.results[0];
        applyResult(data.results[0]);
      }
    } catch (e) {
      var err = { symbol: symbol, decision: "NO_TRADE", reason: "NETWORK_ERROR", detail: String(e.message || e), confidence: 0 };
      lastBySymbol[symbol] = err;
      applyResult(err);
    } finally {
      scanning = false;
      if (btn) { btn.disabled = false; btn.textContent = "Scan now"; }
    }
  }

  function boot() {
    try {
      if (typeof INSTRUMENTS !== "undefined") {
        INSTRUMENTS.length = 0;
        AETHER_SYMBOLS.forEach(function (s) { INSTRUMENTS.push(s); });
      }
    } catch (e) {}
    ensureLevelsPanel();
    renderInstrumentTabs();
    installGuards();
    refreshQuotes();
    runScan(selected, true);
    setInterval(refreshQuotes, 15000);
    setInterval(function () {
      if (lastBySymbol[selected]) applyResult(lastBySymbol[selected]);
    }, 4000);
    setInterval(function () { runScan(selected, false); }, 3 * 60 * 1000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(boot, 500); });
  else setTimeout(boot, 500);
})();
