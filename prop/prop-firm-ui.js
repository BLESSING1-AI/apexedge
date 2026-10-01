/** ApexEdge Prop Firm UI — manual rules, dashboard, trade check, journal */
(function (global) {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function money(n) {
    var x = Number(n);
    return isNaN(x) ? "—" : x.toFixed(2);
  }
  function eng() { return global.ApexPropFirm; }

  function shell() {
    var root = $("view-prop");
    if (!root) return null;
    if (root.getAttribute("data-ready") === "1") return root;
    root.innerHTML =
      '<div class="space-y-3">' +
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div><div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Prop Firm</div>' +
      '<div class="text-xs text-muted">Manual rules · risk · journal · no firm promotion</div></div>' +
      '<div class="flex gap-1"><button type="button" id="prop-tab-dash" class="tf-btn active">Dashboard</button>' +
      '<button type="button" id="prop-tab-cfg" class="tf-btn">Configure</button>' +
      '<button type="button" id="prop-tab-check" class="tf-btn">Trade check</button>' +
      '<button type="button" id="prop-tab-journal" class="tf-btn">Journal</button></div></div>' +
      '<div id="prop-panel-dash" class="space-y-3"></div>' +
      '<div id="prop-panel-cfg" class="space-y-3 hidden"></div>' +
      '<div id="prop-panel-check" class="space-y-3 hidden"></div>' +
      '<div id="prop-panel-journal" class="space-y-3 hidden"></div></div>';
    root.setAttribute("data-ready", "1");
    $("prop-tab-dash").onclick = function () { showTab("dash"); };
    $("prop-tab-cfg").onclick = function () { showTab("cfg"); };
    $("prop-tab-check").onclick = function () { showTab("check"); };
    $("prop-tab-journal").onclick = function () { showTab("journal"); };
    return root;
  }

  function showTab(name) {
    ["dash", "cfg", "check", "journal"].forEach(function (t) {
      var p = $("prop-panel-" + t);
      var b = $("prop-tab-" + t);
      if (p) p.classList.toggle("hidden", t !== name);
      if (b) b.classList.toggle("active", t === name);
    });
    if (name === "dash") renderDash();
    if (name === "cfg") renderCfg();
    if (name === "check") renderCheck();
    if (name === "journal") renderJournal();
  }

  function cell(k, v) {
    return '<div class="rounded border border-border px-2 py-1"><div class="text-[9px] text-muted">' + k +
      '</div><div class="font-semibold mono">' + v + "</div></div>";
  }

  function renderDash() {
    var E = eng();
    var box = $("prop-panel-dash");
    if (!E || !box) return;
    var p = E.loadProfile();
    var s = E.computeState(p);
    var plan = E.dailyPlan(p);
    var stateCls = s.canTrade ? "text-accent" : "text-red-400";
    box.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="flex justify-between"><span class="font-semibold">' + (p.firmName || "Prop account") + '</span>' +
      '<span class="font-bold ' + stateCls + '">' + s.state + '</span></div>' +
      '<div class="text-xs text-muted">Phase: ' + (p.phase || "—") + ' · Can trade: ' + (s.canTrade ? "YES" : "NO") + '</div>' +
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs mt-2">' +
      cell("Equity", "$" + money(s.currentEquity)) +
      cell("Balance", "$" + money(s.currentBalance)) +
      cell("P/L", "$" + money(s.profit)) +
      cell("To target", "$" + money(s.remainingTarget)) +
      cell("Daily room", "$" + money(s.daily.remaining)) +
      cell("DD room", "$" + money(s.drawdown.remaining)) +
      cell("Progress", money(s.progressPct) + "%") +
      cell("Risk/trade", money(s.recommendedRiskPct) + "%") +
      "</div>" +
      '<div class="text-[11px] text-muted mt-2">' + (plan.lines || []).map(function (l) { return "• " + l; }).join("<br/>") + "</div>" +
      '<div class="flex flex-wrap gap-2 mt-2">' +
      '<button type="button" id="prop-btn-refresh" class="tf-btn text-xs">Refresh</button>' +
      '<button type="button" id="prop-btn-sync-eq" class="tf-btn text-xs">Set equity = balance</button></div></div>' +
      '<div class="panel rounded-lg p-3" id="prop-live-setups"></div>';
    if ($("prop-btn-refresh")) $("prop-btn-refresh").onclick = renderDash;
    if ($("prop-btn-sync-eq")) {
      $("prop-btn-sync-eq").onclick = function () {
        var pr = E.loadProfile();
        pr.currentEquity = pr.currentBalance;
        E.saveProfile(pr);
        renderDash();
      };
    }
    renderLiveSetups();
  }

  function renderLiveSetups() {
    var host = $("prop-live-setups");
    if (!host) return;
    var a = global.ApexTerminal && global.ApexTerminal.state && global.ApexTerminal.state.analysis;
    var E = eng();
    if (!a || !E) {
      host.innerHTML = '<div class="text-xs text-muted">No live Main Engine analysis yet. Open Chart first.</div>';
      return;
    }
    var p = E.loadProfile();
    var v = E.validateTrade(p, { riskPct: p.preferredRiskPct, rr: a.rr });
    host.innerHTML =
      '<div class="text-[10px] uppercase text-accent font-semibold mb-1">Live setup vs prop rules</div>' +
      '<div class="text-xs">' + (a.symbol || "") + " · " + (a.bias || "—") + " · " + (a.status || "—") + " · score " + (a.score != null ? a.score : "—") + "</div>" +
      '<div class="text-xs mt-1">Entry ' + (a.entry != null ? a.entry : "—") + " · SL " + (a.sl != null ? a.sl : "—") + " · TP1 " + (a.tp1 != null ? a.tp1 : "—") + "</div>" +
      '<div class="text-xs mt-1 font-semibold ' + (v.ok ? "text-accent" : "text-red-400") + '">' +
      (v.ok ? "PROP OK — within risk rules" : "PROP BLOCK — " + (v.reasons || []).join("; ")) + "</div>";
  }

  function renderCfg() {
    var E = eng();
    var box = $("prop-panel-cfg");
    if (!E || !box) return;
    var p = E.loadProfile();
    function inp(id, label, val) {
      return '<label class="block text-xs"><span class="text-muted">' + label + '</span>' +
        '<input id="' + id + '" class="w-full mt-0.5 px-2 py-1.5 rounded border border-border bg-black text-sm mono" value="' +
        (val != null ? val : "") + '"/></label>';
    }
    box.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Configure (manual)</div>' +
      '<div class="grid sm:grid-cols-2 gap-2">' +
      inp("pc-firm", "Label (optional)", p.firmName || "") +
      inp("pc-phase", "Phase", p.phase || "evaluation") +
      inp("pc-size", "Account size", p.accountSize) +
      inp("pc-bal", "Current balance", p.currentBalance) +
      inp("pc-eq", "Current equity", p.currentEquity) +
      inp("pc-pt", "Profit target %", p.profitTargetValue) +
      inp("pc-dl", "Daily loss %", p.dailyLossValue) +
      inp("pc-ml", "Max loss %", p.maxLossValue) +
      inp("pc-risk", "Preferred risk %", p.preferredRiskPct) +
      inp("pc-rr", "Min R:R", p.minRR) +
      inp("pc-tz", "Timezone", p.timezone || "America/New_York") +
      "</div>" +
      '<button type="button" id="pc-save" class="tf-btn mt-2">Save profile</button>' +
      '<p class="text-[10px] text-muted">Stored on this device only.</p></div>';
    $("pc-save").onclick = function () {
      var pr = E.loadProfile();
      pr.firmName = $("pc-firm").value.trim();
      pr.phase = $("pc-phase").value.trim() || "evaluation";
      pr.accountSize = Number($("pc-size").value) || pr.accountSize;
      if (!pr.configured) pr.startingBalance = pr.accountSize;
      pr.currentBalance = Number($("pc-bal").value) || pr.currentBalance;
      pr.currentEquity = Number($("pc-eq").value) || pr.currentEquity;
      pr.profitTargetValue = Number($("pc-pt").value) || pr.profitTargetValue;
      pr.dailyLossValue = Number($("pc-dl").value) || pr.dailyLossValue;
      pr.maxLossValue = Number($("pc-ml").value) || pr.maxLossValue;
      pr.preferredRiskPct = Number($("pc-risk").value) || pr.preferredRiskPct;
      pr.minRR = Number($("pc-rr").value) || pr.minRR;
      pr.timezone = $("pc-tz").value.trim() || pr.timezone;
      pr.configured = true;
      pr.highWaterMark = Math.max(pr.highWaterMark || 0, pr.currentEquity, pr.currentBalance);
      E.saveProfile(pr);
      alert("Prop profile saved.");
      showTab("dash");
    };
  }

  function renderCheck() {
    var E = eng();
    var box = $("prop-panel-check");
    if (!E || !box) return;
    box.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Trade checker</div>' +
      '<div class="grid sm:grid-cols-2 gap-2 text-xs">' +
      '<label>Risk %<input id="ck-risk" class="w-full mt-0.5 px-2 py-1 rounded border border-border bg-black mono" value="0.5"/></label>' +
      '<label>R:R<input id="ck-rr" class="w-full mt-0.5 px-2 py-1 rounded border border-border bg-black mono" value="1.5"/></label></div>' +
      '<button type="button" id="ck-run" class="tf-btn">Validate</button>' +
      '<div id="ck-out" class="text-xs mt-2"></div></div>';
    $("ck-run").onclick = function () {
      var p = E.loadProfile();
      var v = E.validateTrade(p, { riskPct: Number($("ck-risk").value), rr: Number($("ck-rr").value) });
      var pos = E.computePosition(p, { riskPct: Number($("ck-risk").value) });
      $("ck-out").innerHTML =
        '<div class="font-semibold ' + (v.ok ? "text-accent" : "text-red-400") + '">' + (v.ok ? "ALLOWED" : "BLOCKED") + "</div>" +
        "<div>State: " + v.state + "</div>" +
        "<div>Risk $: " + money(pos.riskMoney) + " at " + pos.riskPct + "%</div>" +
        (v.reasons && v.reasons.length ? "<div class=\"text-red-400\">" + v.reasons.join("<br/>") + "</div>" : "");
    };
  }

  function renderJournal() {
    var E = eng();
    var box = $("prop-panel-journal");
    if (!E || !box) return;
    box.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Journal</div>' +
      '<label class="text-xs block">Note<textarea id="jn-note" class="w-full mt-0.5 px-2 py-1 rounded border border-border bg-black" rows="2"></textarea></label>' +
      '<label class="text-xs block">P/L<input id="jn-pnl" class="w-full mt-0.5 px-2 py-1 rounded border border-border bg-black mono"/></label>' +
      '<button type="button" id="jn-add" class="tf-btn">Add entry</button>' +
      '<div id="jn-list" class="space-y-1 text-xs mt-2"></div></div>';
    function list() {
      var a = E.loadJournal();
      var el = $("jn-list");
      if (!a.length) { el.innerHTML = '<p class="text-muted">No entries yet.</p>'; return; }
      el.innerHTML = a.slice(0, 30).map(function (e) {
        return '<div class="border-b border-border py-1"><span class="text-muted mono">' +
          String(e.at || "").slice(0, 16) + "</span> · P/L " + (e.pnl != null ? e.pnl : "—") +
          "<div>" + (e.note || "") + "</div></div>";
      }).join("");
    }
    $("jn-add").onclick = function () {
      E.addJournalEntry({ note: $("jn-note").value, pnl: Number($("jn-pnl").value) || 0 });
      $("jn-note").value = "";
      list();
    };
    list();
  }

  function refresh() {
    shell();
    showTab("dash");
  }

  global.ApexPropFirmUI = { refresh: refresh, renderDash: renderDash };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { setTimeout(refresh, 300); });
  } else {
    setTimeout(refresh, 300);
  }
})(typeof window !== "undefined" ? window : global);
