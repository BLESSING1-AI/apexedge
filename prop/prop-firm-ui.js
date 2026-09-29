(function () {
  function $(id) { return document.getElementById(id); }
  function money(n) {
    if (n == null || isNaN(Number(n))) return "—";
    return Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function pct(n) {
    if (n == null || isNaN(Number(n))) return "—";
    return Number(n).toFixed(1) + "%";
  }
  function stateColor(state) {
    if (/FAILED|LOCKED|NEAR_MAX|DAILY_PAUSE/.test(state)) return "text-red-400";
    if (/NEAR_|DRAWDOWN|PROTECTION|WAIT/.test(state)) return "text-yellow-400";
    if (/TARGET|PROFITABLE|HEALTHY|VALID|TRADE|STARTING/.test(state)) return "text-accent";
    return "text-muted";
  }
  function profile() { return window.ApexPropFirm.loadProfile(); }
  function save(p) { return window.ApexPropFirm.saveProfile(p); }
  function metric(label, value) {
    return '<div class="rounded border border-border px-2 py-1.5"><div class="text-[9px] text-muted uppercase">' + label + '</div><div class="text-sm font-semibold">' + value + '</div></div>';
  }
  function ensureMount() {
    var root = $("view-prop");
    if (!root) return null;
    if (!root.getAttribute("data-ready")) {
      root.innerHTML =
        '<div class="space-y-3" id="prop-root">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
        '<div><div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Prop Firm Intelligence</div>' +
        '<div class="text-xs text-muted">Survive → protect → quality setups → grow.</div></div>' +
        '<div class="flex flex-wrap gap-1">' +
        '<button type="button" data-prop-tab="dash" class="prop-tab tf-btn active">Dashboard</button>' +
        '<button type="button" data-prop-tab="setup" class="prop-tab tf-btn">Account</button>' +
        '<button type="button" data-prop-tab="check" class="prop-tab tf-btn">Can I Trade?</button>' +
        '<button type="button" data-prop-tab="journal" class="prop-tab tf-btn">Journal</button>' +
        '</div></div><div id="prop-panel"></div></div>';
      root.setAttribute("data-ready", "1");
      root.querySelectorAll(".prop-tab").forEach(function (b) {
        b.addEventListener("click", function () {
          root.querySelectorAll(".prop-tab").forEach(function (x) { x.classList.toggle("active", x === b); });
          showTab(b.getAttribute("data-prop-tab"));
        });
      });
    }
    return root;
  }
  function showTab(name) {
    var panel = $("prop-panel");
    if (!panel || !window.ApexPropFirm) return;
    if (name === "setup") renderSetup(panel);
    else if (name === "check") renderChecker(panel);
    else if (name === "journal") renderJournal(panel);
    else renderDash(panel);
  }
  function renderDash(panel) {
    var p = profile();
    if (!p.configured) {
      panel.innerHTML =
        '<div class="panel rounded-lg p-4 space-y-3">' +
        '<p class="text-sm">No prop account configured yet.</p>' +
        '<p class="text-xs text-muted">Apply your The5ers preset or configure manually.</p>' +
        '<button type="button" id="prop-preset-the5ers" class="w-full px-4 py-2.5 text-sm font-semibold bg-accent text-black rounded">Apply The5ers Hyper Growth $10k (funded · 0.5%)</button>' +
        '<button type="button" id="prop-go-setup" class="w-full px-4 py-2 text-sm border border-border rounded">Configure manually</button></div>';
      if ($("prop-preset-the5ers"))
        $("prop-preset-the5ers").onclick = function () {
          if (window.ApexPropFirm.applyPreset) {
            window.ApexPropFirm.applyPreset("the5ers-hyper-funded-10k");
            refresh();
          }
        };
      if ($("prop-go-setup"))
        $("prop-go-setup").onclick = function () {
          var t = document.querySelector('.prop-tab[data-prop-tab="setup"]');
          if (t) t.click();
        };
      return;
    }
    p = window.ApexPropFirm.ensureDayRoll(p);
    save(p);
    var snap = window.ApexPropFirm.computeState(p);
    var plan = window.ApexPropFirm.dailyPlan(p);
    panel.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-3">' +
      '<div class="flex justify-between items-start gap-2">' +
      '<div><div class="text-[10px] text-muted uppercase">' + (p.firmName || "Prop") + ' · ' + (p.phase || "") + '</div>' +
      '<div class="text-lg font-bold">$' + money(snap.startingBalance) + ' → $' + money(snap.targetEquity) + '</div></div>' +
      '<div class="text-right"><div class="text-[10px] text-muted">STATE</div><div class="font-bold ' + stateColor(snap.state) + '">' + snap.state + '</div></div></div>' +
      '<div class="h-2 rounded bg-black/50 overflow-hidden border border-border"><div class="h-full bg-accent" style="width:' + Math.min(100, snap.progressPct) + '%"></div></div>' +
      '<div class="text-xs text-muted">Progress: <span class="text-white">' + pct(snap.progressPct) + '</span> · Remaining: <span class="text-white">$' + money(snap.remainingTarget) + '</span></div>' +
      '<div class="grid grid-cols-2 gap-2 text-sm">' +
      metric("Equity", "$" + money(snap.currentEquity)) +
      metric("Profit", (snap.profit >= 0 ? "+" : "") + "$" + money(snap.profit)) +
      metric("Daily room", "$" + money(snap.daily.remaining)) +
      metric("DD room", "$" + money(snap.drawdown.remaining)) +
      '</div>' +
      '<div class="text-[11px] text-muted border-t border-border pt-2">Risk ≤ ' + snap.recommendedRiskPct + '% · Daily used ' + pct(snap.daily.usedPct) + ' · Floor $' + money(snap.drawdown.threshold) + '</div></div>' +
      '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Today\'s plan</div>' +
      '<ul class="text-xs text-muted space-y-1">' + plan.lines.map(function (l) { return "<li>• " + l + "</li>"; }).join("") + '</ul>' +
      (!snap.canTrade ? '<p class="text-sm text-red-400 font-semibold">No new risk — ' + snap.state + '</p>' : '') +
      '</div>';
  }
  function renderSetup(panel) {
    var p = profile();
    panel.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-3">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Account setup</div>' +
      '<button type="button" id="prop-preset-btn" class="w-full px-3 py-2 text-xs font-semibold bg-accent text-black rounded">Apply The5ers Hyper Growth $10k funded</button>' +
      '<div class="grid grid-cols-2 gap-2 text-xs">' +
      field("Firm", "prop-firm", p.firmName) +
      field("Phase", "prop-phase", p.phase) +
      field("Start balance", "prop-start", p.startingBalance, "number") +
      field("Current balance", "prop-bal", p.currentBalance, "number") +
      field("Current equity", "prop-eq", p.currentEquity, "number") +
      field("Profit target %", "prop-pt", p.profitTargetValue, "number") +
      field("Daily loss %", "prop-dl", p.dailyLossValue, "number") +
      field("Max loss %", "prop-ml", p.maxLossValue, "number") +
      field("Risk %", "prop-risk", p.preferredRiskPct, "number") +
      field("Min R:R", "prop-rr", p.minRR, "number") +
      '</div>' +
      '<button type="button" id="prop-save" class="w-full px-4 py-2 text-sm font-semibold bg-accent text-black rounded">Save account</button></div>';
    function field(label, id, val, type) {
      return '<label class="block">' + label + '<input id="' + id + '" type="' + (type || "text") + '" value="' + (val != null ? val : "") + '" class="w-full mt-0.5 bg-black border border-border rounded px-2 py-1.5"/></label>';
    }
    if ($("prop-preset-btn"))
      $("prop-preset-btn").onclick = function () {
        window.ApexPropFirm.applyPreset("the5ers-hyper-funded-10k");
        refresh();
      };
    if ($("prop-save"))
      $("prop-save").onclick = function () {
        var p2 = profile();
        p2.configured = true;
        p2.firmName = ($("prop-firm") || {}).value || "";
        p2.phase = ($("prop-phase") || {}).value || "funded";
        p2.startingBalance = Number(($("prop-start") || {}).value) || 0;
        p2.accountSize = p2.startingBalance;
        p2.currentBalance = Number(($("prop-bal") || {}).value) || p2.startingBalance;
        p2.currentEquity = Number(($("prop-eq") || {}).value) || p2.currentBalance;
        p2.highWaterMark = Math.max(p2.highWaterMark || 0, p2.currentEquity, p2.startingBalance);
        p2.profitTargetValue = Number(($("prop-pt") || {}).value) || 10;
        p2.dailyLossValue = Number(($("prop-dl") || {}).value) || 3;
        p2.maxLossValue = Number(($("prop-ml") || {}).value) || 6;
        p2.preferredRiskPct = Number(($("prop-risk") || {}).value) || 0.5;
        p2.minRR = Number(($("prop-rr") || {}).value) || 1.5;
        p2.drawdownModel = "static";
        p2.profitTargetMode = "percent";
        p2.dailyLossMode = "percent";
        p2.maxLossMode = "percent";
        save(p2);
        refresh();
        var t = document.querySelector('.prop-tab[data-prop-tab="dash"]');
        if (t) t.click();
      };
  }
  function renderChecker(panel) {
    var p = profile();
    var snap = window.ApexPropFirm.computeState(p);
    var v = window.ApexPropFirm.validateTrade(p, { riskPct: p.preferredRiskPct, rr: p.minRR });
    panel.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Can I trade?</div>' +
      '<div class="text-2xl font-bold ' + (v.ok ? "text-accent" : "text-red-400") + '">' + (v.ok ? "YES" : "NO") + '</div>' +
      '<div class="text-sm">State: <span class="' + stateColor(snap.state) + '">' + snap.state + '</span></div>' +
      '<div class="text-xs text-muted">Risk ' + snap.recommendedRiskPct + '% · Daily room $' + money(snap.daily.remaining) + ' · DD room $' + money(snap.drawdown.remaining) + '</div>' +
      (v.reasons.length ? '<ul class="text-xs text-red-400">' + v.reasons.map(function (r) { return "<li>• " + r + "</li>"; }).join("") + '</ul>' : '') +
      '</div>';
  }
  function renderJournal(panel) {
    var a = window.ApexPropFirm.loadJournal();
    panel.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Journal</div>' +
      (a.length ? a.slice(0, 20).map(function (e) {
        return '<div class="text-xs border-b border-border py-1">' + (e.at || "") + ' · ' + (e.symbol || "") + ' · ' + (e.note || e.result || "") + '</div>';
      }).join("") : '<p class="text-xs text-muted">No entries yet.</p>') +
      '</div>';
  }
  function refresh() {
    ensureMount();
    var active = document.querySelector(".prop-tab.active");
    showTab(active ? active.getAttribute("data-prop-tab") : "dash");
  }
  function start() {
    ensureMount();
    var view = $("view-prop");
    if (view && view.classList.contains("active")) refresh();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  window.ApexPropFirmUI = { refresh: refresh, showTab: showTab };
})();
