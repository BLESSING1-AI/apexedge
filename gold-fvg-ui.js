(function () {
  var lastAnalysis = null;
  var HISTORY_KEY = "apexedge_fvg_history_v1";
  function $(id) { return document.getElementById(id); }
  function setText(id, v) { var el = $(id); if (el) el.textContent = v == null ? "—" : String(v); }
  function loadHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]") || []; } catch (e) { return []; } }
  function saveHistory(list) { try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 40))); } catch (e) {} }
  function pushHistory(setup, price) {
    if (!setup || !setup.valid) return;
    var list = loadHistory();
    var id = setup.id + "@" + (setup.plan && setup.plan.entry);
    if (list.some(function (x) { return x.uid === id; })) return;
    list.unshift({ uid: id, at: new Date().toISOString(), dir: setup.dir, score: setup.score, grade: setup.grade, method: setup.method, entry: setup.plan && setup.plan.entry, sl: setup.plan && setup.plan.sl, tp2: setup.plan && setup.plan.tp2, priceAtSignal: price, lifecycle: setup.lifecycle, outcome: "OPEN" });
    saveHistory(list);
  }
  function gradeClass(g) { if (g === "EXCEPTIONAL" || g === "HIGH") return "buy"; if (g === "CONDITIONAL") return "high"; return "wait"; }
  function renderHistory() {
    var box = $("fvg-history"); if (!box) return;
    var list = loadHistory();
    if (!list.length) { box.innerHTML = '<div class="text-xs text-muted px-2 py-3">No stored setups yet.</div>'; return; }
    box.innerHTML = list.slice(0, 12).map(function (h) {
      return '<div class="border-b border-border px-2 py-2 text-xs flex flex-wrap justify-between gap-2"><div><span class="font-semibold ' + (h.dir === "BUY" ? "buy" : "sell") + '">' + h.dir + '</span> · ' + (h.method || "FVG") + ' · <span class="mono">' + (h.score != null ? h.score : "—") + '</span></div><div class="text-muted mono">' + (h.at || "").slice(0, 16).replace("T", " ") + '</div><div class="w-full text-muted">Entry ' + (h.entry != null ? h.entry : "—") + ' · SL ' + (h.sl != null ? h.sl : "—") + ' · TP2 ' + (h.tp2 != null ? h.tp2 : "—") + ' · ' + (h.outcome || "OPEN") + '</div></div>';
    }).join("");
  }
  function renderAnalysis(data) {
    lastAnalysis = data;
    if (!data || !data.ok) { setText("fvg-status", (data && data.error) || "Scan failed"); return; }
    setText("fvg-price", data.price != null ? Number(data.price).toFixed(2) : "—");
    setText("fvg-bias", (data.bias && data.bias.aligned) || "—");
    setText("fvg-condition", (data.condition && data.condition.label) || "—");
    setText("fvg-session", data.session || "—");
    setText("fvg-atr", data.atr != null ? Number(data.atr).toFixed(2) : "—");
    setText("fvg-align", "H4 " + ((data.bias && data.bias.h4) || "—") + " · H1 " + ((data.bias && data.bias.h1) || "—") + " · M15 " + ((data.bias && data.bias.primary) || "—"));
    var fvgs = (data.fvgs && data.fvgs.active) || [];
    setText("fvg-count", String(fvgs.length));
    var ifvgs = data.ifvgs || [];
    setText("ifvg-count", String(ifvgs.filter(function (x) { return x.status === "CONFIRMED" || x.status === "RETEST_FORMING"; }).length));
    var liq = data.liquidity || {};
    setText("fvg-liq", (liq.sweeps && liq.sweeps.length ? liq.sweeps.map(function (s) { return s.type + "@" + s.level; }).join(" · ") : "None active"));
    var pd = data.premiumDiscount || {};
    setText("fvg-pd", (pd.zone || "—") + (pd.eq != null ? " · EQ " + pd.eq : ""));
    var listEl = $("fvg-active-list");
    if (listEl) {
      if (!fvgs.length) listEl.innerHTML = '<div class="text-xs text-muted py-2">No active unfilled FVGs on primary TF.</div>';
      else listEl.innerHTML = fvgs.slice().reverse().slice(0, 6).map(function (g) {
        return '<div class="bg-black/40 border border-border rounded p-2 text-xs mono"><div class="flex justify-between"><span class="' + (g.dir === "BUY" ? "buy" : "sell") + ' font-semibold">' + g.type + '</span><span>' + g.status + '</span></div><div>Top ' + g.top + ' · CE ' + g.ce + ' · Bot ' + g.bottom + '</div><div class="text-muted">Mit ' + g.mitigationPct + '% · Disp ' + g.displacement + ' ATR · ' + g.tf + '</div></div>';
      }).join("");
    }
    var setups = data.setups || [];
    var box = $("fvg-setups");
    if (box) {
      if (!setups.length) box.innerHTML = '<div class="text-sm text-muted py-3">No candidate setups from current structure.</div>';
      else box.innerHTML = setups.map(function (s) {
        var plan = s.plan || {}; var conf = s.confirmations || {};
        var parts = (s.scoreBreakdown || []).map(function (p) {
          return '<div class="flex justify-between gap-2 text-[10px]"><span class="text-muted">' + p.component + '</span><span class="mono">' + p.points + '/' + p.weight + '</span></div><div class="text-[10px] text-gray-400 mb-1">' + (p.why || '') + '</div>';
        }).join("");
        return '<div class="panel rounded-lg p-3 border ' + (s.valid ? 'border-accent/40' : 'border-border opacity-80') + '"><div class="flex flex-wrap justify-between gap-2 mb-2"><div class="text-lg font-bold ' + (s.dir === 'BUY' ? 'buy' : 'sell') + '">' + s.dir + ' · ' + (s.method || 'FVG') + '</div><div class="text-right"><div class="font-bold mono ' + gradeClass(s.grade) + '">' + s.score + '/100</div><div class="text-[10px] uppercase ' + gradeClass(s.grade) + '">' + s.grade + (s.valid ? '' : ' · REJECTED') + '</div></div></div><div class="text-[10px] text-muted mb-2">Lifecycle: ' + (s.lifecycle || '—') + (s.rejectReasons && s.rejectReasons.length ? ' · ' + s.rejectReasons.join('; ') : '') + '</div><div class="grid grid-cols-2 gap-2 text-xs mono mb-2"><div class="bg-black/50 rounded p-2 border border-border">Entry zone<br><span class="font-semibold">' + (plan.entryZone ? plan.entryZone.join(' – ') : plan.entry || '—') + '</span></div><div class="bg-black/50 rounded p-2 border border-border">SL / Invalidation<br><span class="font-semibold sell">' + (plan.sl != null ? plan.sl : '—') + '</span></div><div class="bg-black/50 rounded p-2 border border-border">TP1 / TP2 / TP3<br><span class="font-semibold buy">' + [plan.tp1, plan.tp2, plan.tp3].map(function (x) { return x != null ? x : '—'; }).join(' / ') + '</span></div><div class="bg-black/50 rounded p-2 border border-border">R:R · Risk<br><span class="font-semibold">' + (plan.rr != null ? plan.rr : '—') + ' · ' + (plan.riskPts != null ? plan.riskPts : '—') + ' pts</span></div></div><div class="text-[10px] text-muted mb-1">Checklist: HTF ' + (conf.htfBias || '—') + ' · PD ' + (conf.pdZone || '—') + ' · OB ' + (conf.orderBlock ? 'YES' : 'no') + ' · CE ' + (conf.ceTouch ? 'YES' : 'no') + ' · RSI ' + (conf.rsi != null ? conf.rsi : '—') + '</div><details class="mt-2"><summary class="text-[10px] text-muted cursor-pointer">Score breakdown</summary><div class="mt-2 space-y-0.5">' + parts + '</div></details></div>';
      }).join("");
    }
    var best = data.best;
    if (best) { setText("fvg-best", best.dir + " · " + best.score + "/100 · " + best.grade); pushHistory(best, data.price); }
    else setText("fvg-best", "No qualified setup (≥70)");
    var chartEl = $("fvg-chart-notes");
    if (chartEl) {
      var notes = [];
      (data.chart && data.chart.bullFvgs ? data.chart.bullFvgs : []).slice(0, 3).forEach(function (g) { notes.push("BULL FVG " + g.bottom + "–" + g.top + " CE " + g.ce); });
      (data.chart && data.chart.bearFvgs ? data.chart.bearFvgs : []).slice(0, 3).forEach(function (g) { notes.push("BEAR FVG " + g.bottom + "–" + g.top + " CE " + g.ce); });
      if (data.chart && data.chart.bos) notes.push(data.chart.bos.type + " @ " + data.chart.bos.level);
      if (data.chart && data.chart.choch) notes.push(data.chart.choch.type + " @ " + data.chart.choch.level);
      chartEl.textContent = notes.length ? notes.join("\n") : "No overlay levels";
    }
    setText("fvg-source", (data.dataSource || "—") + " · " + (data.at || "").slice(11, 19) + "Z");
    renderHistory();
  }
  async function scanFvg() {
    var btn = $("btn-fvg-scan");
    if (btn) { btn.disabled = true; btn.textContent = "Scanning…"; }
    setText("fvg-status", "Loading multi-TF gold data…");
    try {
      var r = await fetch(window.location.origin + "/api/gold-fvg?t=" + Date.now());
      var data = await r.json();
      if (!data.ok) throw new Error(data.error || "FVG scan failed");
      setText("fvg-status", "Live");
      renderAnalysis(data);
    } catch (e) { setText("fvg-status", e.message || "Error"); }
    finally { if (btn) { btn.disabled = false; btn.textContent = "Scan FVG"; } }
  }
  document.addEventListener("DOMContentLoaded", function () {
    var btn = $("btn-fvg-scan");
    if (btn) btn.addEventListener("click", scanFvg);
    renderHistory();
    var tabs = document.querySelectorAll(".tab-btn");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function (e) {
        if (e.currentTarget.getAttribute("data-view") === "goldfvg") {
          if (!lastAnalysis) setTimeout(scanFvg, 400);
        }
      });
    }
  });
})();
