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
  function fmt(n, d) {
    if (n == null || isNaN(Number(n))) return "—";
    return Number(n).toFixed(d != null ? d : 2);
  }
  function stateColor(state) {
    if (/FAILED|LOCKED|NEAR_MAX|DAILY_PAUSE/.test(state)) return "text-red-400";
    if (/NEAR_|DRAWDOWN|PROTECTION|WAIT/.test(state)) return "text-yellow-400";
    if (/TARGET|PROFITABLE|HEALTHY|VALID|TRADE|STARTING|ENTER/.test(state)) return "text-accent";
    return "text-muted";
  }
  function profile() { return window.ApexPropFirm.loadProfile(); }
  function save(p) { return window.ApexPropFirm.saveProfile(p); }
  function metric(label, value) {
    return '<div class="rounded border border-border px-2 py-1.5"><div class="text-[9px] text-muted uppercase">' + label + '</div><div class="text-sm font-semibold">' + value + '</div></div>';
  }

  var lastSetups = [];
  var lastFetchAt = 0;
  var fetchBusy = false;
  var lastPropNotifyKey = {};

  async function fetchOhlc(symbol, tf) {
    var r = await fetch("/api/ohlc?symbol=" + encodeURIComponent(symbol) + "&tf=" + encodeURIComponent(tf) + "&_=" + Date.now());
    var d = await r.json();
    if (!d.ok || !d.candles) throw new Error(d.error || "ohlc");
    return d;
  }

  function scoreStatus(status, score) {
    var s = String(status || "");
    if (s.indexOf("SIGNAL") >= 0 || s.indexOf("HIGH-CONFLUENCE") >= 0) return true;
    if (score >= 62 && (s.indexOf("NO TRADE") < 0)) return true;
    return false;
  }

  function notifyPropSetups(setups) {
    if (!window.ApexPWA || typeof window.ApexPWA.maybeNotify !== "function") return;
    if (!window.ApexPropFirm) return;
    var p = window.ApexPropFirm.loadProfile();
    if (!p || !p.configured) return;
    var snap = window.ApexPropFirm.computeState(p);
    if (!snap.canTrade) return;
    setups.forEach(function (a) {
      if (!a.actionable) return;
      if (a.rr != null && a.rr < Number(p.minRR || 1.5)) return;
      var key = [a.symbol, a.bias, a.model, Math.floor(Date.now() / 600000)].join("|");
      if (lastPropNotifyKey[a.symbol + a.model] === key) return;
      lastPropNotifyKey[a.symbol + a.model] = key;
      window.ApexPWA.maybeNotify({
        symbol: a.symbol,
        bias: a.bias,
        direction: a.bias,
        score: a.score,
        status: "ENTRY CONFIRMED",
        entryTrigger: true,
        entry: a.entry,
        sl: a.sl,
        tp1: a.tp1,
        model: (a.model || "Prop") + " · PROP OK",
        confirms: a.confirms || []
      }, a.model === "Momentum" ? "scalper" : "entry");
    });
  }

  async function collectSetups() {
    var symbols = ["XAUUSD", "BTCUSD"];
    var out = [];
    for (var i = 0; i < symbols.length; i++) {
      var sym = symbols[i];
      var bags = {};
      try {
        var tfs = ["M15", "H1"];
        for (var t = 0; t < tfs.length; t++) {
          try {
            var d = await fetchOhlc(sym, tfs[t]);
            bags[tfs[t]] = d.candles;
            if (d.source) bags._source = d.source;
          } catch (e) {}
        }
        var entry = null, scalper = null;
        if (window.ApexEntryEngine && bags.H1) {
          try {
            entry = window.ApexEntryEngine.analyze({
              symbol: sym,
              entryCandles: bags.M15 || bags.H1,
              htfCandles: bags.H1,
              quote: null,
              newsPhase: "NORMAL"
            });
          } catch (e2) {}
        }
        if (window.ApexMomentumScalper && (bags.M15 || bags.H1)) {
          try {
            scalper = window.ApexMomentumScalper.analyze({
              symbol: sym,
              bags: { M5: bags.M15 || bags.H1, M15: bags.M15 || bags.H1, H1: bags.H1 || bags.M15 }
            });
          } catch (e3) {}
        }
        function pushFrom(src, model) {
          if (!src) return;
          var bias = src.bias || src.direction || "NEUTRAL";
          var score = Number(src.score) || 0;
          var status = src.status || "—";
          var actionable = scoreStatus(status, score) && (bias === "BUY" || bias === "SELL");
          var watch = score >= 52 && (bias === "BUY" || bias === "SELL") && !actionable;
          out.push({
            symbol: sym,
            model: model,
            bias: bias,
            score: score,
            status: status,
            entry: src.entry != null ? src.entry : null,
            sl: src.sl != null ? src.sl : null,
            tp1: src.tp1 != null ? src.tp1 : null,
            rr: src.rr != null ? Math.round(Number(src.rr) * 100) / 100 : null,
            actionable: actionable,
            watch: watch,
            confirms: (src.confirms || src.why || []).slice(0, 4),
            source: bags._source || ""
          });
        }
        pushFrom(entry, "Main Engine");
        pushFrom(scalper, "Momentum");
      } catch (e) {
        out.push({ symbol: sym, model: "—", bias: "NEUTRAL", score: 0, status: "Data error", actionable: false, watch: false, confirms: [] });
      }
    }
    out.sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
    lastSetups = out;
    lastFetchAt = Date.now();
    try { notifyPropSetups(out); } catch (eN) {}
    return out;
  }

  function setupCard(a, p, snap) {
    var color = a.bias === "BUY" ? "text-accent" : a.bias === "SELL" ? "text-red-400" : "text-muted";
    var badge = a.actionable ? "SETUP" : a.watch ? "WATCH" : "NO TRADE";
    var badgeCls = a.actionable ? "bg-accent text-black" : a.watch ? "bg-yellow-500/20 text-yellow-400" : "bg-white/5 text-muted";
    var riskPct = snap.recommendedRiskPct;
    var riskMoney = money((Number(p.currentEquity || p.startingBalance) * riskPct) / 100);
    var propOk = snap.canTrade && a.actionable;
    if (a.rr != null && a.rr < Number(p.minRR || 1.5)) propOk = false;
    var propBadge = !snap.canTrade ? "RISK BLOCKED" : propOk ? "PROP OK" : a.actionable ? "SKIP (rules)" : "WAIT";
    var propCls = propOk ? "text-accent" : "text-muted";
    return (
      '<div class="panel rounded-lg p-3 border border-border space-y-2">' +
      '<div class="flex items-center justify-between gap-2">' +
      '<span class="font-bold">' + a.symbol + ' · ' + a.model + '</span>' +
      '<span class="text-[10px] px-2 py-0.5 rounded ' + badgeCls + '">' + badge + '</span></div>' +
      '<div class="text-2xl font-bold ' + color + '">' + a.bias + '</div>' +
      '<div class="text-xs text-muted">Score <span class="text-white mono">' + a.score + '/100</span> · ' + a.status + '</div>' +
      '<div class="grid grid-cols-4 gap-2 text-xs mono border-t border-border pt-2">' +
      '<div>Entry<br><span class="text-white">' + fmt(a.entry) + '</span></div>' +
      '<div>SL<br><span class="text-white">' + fmt(a.sl) + '</span></div>' +
      '<div>TP1<br><span class="text-white">' + fmt(a.tp1) + '</span></div>' +
      '<div>RR<br><span class="text-white">' + fmt(a.rr) + '</span></div></div>' +
      '<div class="text-[11px] ' + propCls + '">' + propBadge + ' · risk ≤ ' + riskPct + '% (~$' + riskMoney + ')</div>' +
      (a.confirms && a.confirms.length
        ? '<ul class="text-[10px] text-muted space-y-0.5">' + a.confirms.map(function (c) { return "<li>• " + c + "</li>"; }).join("") + '</ul>'
        : '') +
      '</div>'
    );
  }

  function renderSignalsBlock(panelExtra, p, snap) {
    var actionable = lastSetups.filter(function (a) { return a.actionable; });
    var watch = lastSetups.filter(function (a) { return a.watch && !a.actionable; });
    var html = '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="flex items-center justify-between">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Live setups (XAU · BTC)</div>' +
      '<button type="button" id="prop-refresh-signals" class="text-[10px] text-muted border border-border rounded px-2 py-1">Refresh</button></div>';
    if (!lastSetups.length) {
      html += '<p class="text-xs text-muted">Scanning engines…</p></div>';
    } else if (!actionable.length && !watch.length) {
      html += '<p class="text-sm text-muted">No quality setup right now. Stay flat — protect the account.</p>' +
        '<p class="text-[11px] text-muted">Updated ' + (lastFetchAt ? new Date(lastFetchAt).toLocaleTimeString() : "—") + '</p></div>';
    } else {
      var show = actionable.length ? actionable : watch;
      html += show.slice(0, 4).map(function (a) { return setupCard(a, p, snap); }).join("");
      if (!actionable.length) {
        html += '<p class="text-[11px] text-yellow-400">WATCH only — wait for confirmation before risking prop capital.</p>';
      }
      html += '</div>';
    }
    return html;
  }

  function wireRefresh(p, snap, tab) {
    var btn = $("prop-refresh-signals");
    if (!btn) return;
    btn.onclick = function () {
      btn.textContent = "…";
      loadAndRender(tab);
    };
  }

  async function loadAndRender(tab) {
    if (fetchBusy) return;
    fetchBusy = true;
    try {
      await collectSetups();
    } catch (e) {
      console.error(e);
    }
    fetchBusy = false;
    showTab(tab || "dash");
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
        '<p class="text-xs text-muted">Enter your firm rules, targets, and risk limits. Calculations use only your inputs.</p>' +
        '<button type="button" id="prop-go-setup" class="w-full px-4 py-2.5 text-sm font-semibold bg-accent text-black rounded">Configure account</button></div>';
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
      '</div>' +
      renderSignalsBlock(null, p, snap);
    wireRefresh(p, snap, "dash");
    if (!lastSetups.length && !fetchBusy) loadAndRender("dash");
  }

  function field(label, id, val, type) {
    return '<label class="block text-xs">' + label +
      '<input id="' + id + '" type="' + (type || "text") + '" value="' + (val != null ? val : "") +
      '" class="w-full mt-0.5 bg-black border border-border rounded px-2 py-1.5"/></label>';
  }

  function renderSetup(panel) {
    var p = profile();
    panel.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-3">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Account setup</div>' +
      '<p class="text-[11px] text-muted">Enter your prop firm rules manually. Nothing is sent off-device.</p>' +
      '<div class="grid grid-cols-2 gap-2 text-xs">' +
      field("Firm name", "prop-firm", p.firmName || "") +
      field("Phase (evaluation/funded)", "prop-phase", p.phase || "evaluation") +
      field("Start balance", "prop-start", p.startingBalance, "number") +
      field("Current balance", "prop-bal", p.currentBalance, "number") +
      field("Current equity", "prop-eq", p.currentEquity, "number") +
      field("Profit target %", "prop-pt", p.profitTargetValue, "number") +
      field("Daily loss %", "prop-dl", p.dailyLossValue, "number") +
      field("Max loss %", "prop-ml", p.maxLossValue, "number") +
      field("Risk % per trade", "prop-risk", p.preferredRiskPct, "number") +
      field("Min R:R", "prop-rr", p.minRR, "number") +
      '</div>' +
      '<button type="button" id="prop-save" class="w-full px-4 py-2 text-sm font-semibold bg-accent text-black rounded">Save account</button></div>';
    if ($("prop-save"))
      $("prop-save").onclick = function () {
        var p2 = profile();
        p2.configured = true;
        p2.firmName = ($("prop-firm") || {}).value || "";
        p2.phase = ($("prop-phase") || {}).value || "evaluation";
        p2.startingBalance = Number(($("prop-start") || {}).value) || 0;
        p2.accountSize = p2.startingBalance;
        p2.currentBalance = Number(($("prop-bal") || {}).value) || p2.startingBalance;
        p2.currentEquity = Number(($("prop-eq") || {}).value) || p2.currentBalance;
        p2.highWaterMark = Math.max(p2.highWaterMark || 0, p2.currentEquity, p2.startingBalance);
        p2.dayStartBalance = p2.currentBalance;
        p2.dayStartEquity = p2.currentEquity;
        p2.profitTargetValue = Number(($("prop-pt") || {}).value) || 10;
        p2.dailyLossValue = Number(($("prop-dl") || {}).value) || 5;
        p2.maxLossValue = Number(($("prop-ml") || {}).value) || 10;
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
    if (!p.configured) {
      panel.innerHTML = '<div class="panel rounded-lg p-3 text-sm text-muted">Configure an account first.</div>';
      return;
    }
    var snap = window.ApexPropFirm.computeState(p);
    var v = window.ApexPropFirm.validateTrade(p, { riskPct: p.preferredRiskPct, rr: p.minRR });
    var actionable = lastSetups.filter(function (a) {
      if (!a.actionable) return false;
      if (a.rr != null && a.rr < Number(p.minRR || 1.5)) return false;
      return true;
    });
    var headline = !snap.canTrade ? "NO — risk blocked" : actionable.length ? "YES — setup available" : "YES — but no setup yet";
    var headCls = !snap.canTrade ? "text-red-400" : actionable.length ? "text-accent" : "text-yellow-400";
    panel.innerHTML =
      '<div class="panel rounded-lg p-3 space-y-2">' +
      '<div class="text-[10px] uppercase text-accent font-semibold">Can I trade?</div>' +
      '<div class="text-xl font-bold ' + headCls + '">' + headline + '</div>' +
      '<div class="text-sm">Account state: <span class="' + stateColor(snap.state) + '">' + snap.state + '</span></div>' +
      '<div class="text-xs text-muted">Risk ' + snap.recommendedRiskPct + '% · Daily room $' + money(snap.daily.remaining) + ' · DD room $' + money(snap.drawdown.remaining) + '</div>' +
      (v.reasons.length ? '<ul class="text-xs text-red-400">' + v.reasons.map(function (r) { return "<li>• " + r + "</li>"; }).join("") + '</ul>' : '') +
      '</div>' +
      renderSignalsBlock(null, p, snap);
    wireRefresh(p, snap, "check");
    if (!lastSetups.length && !fetchBusy) loadAndRender("check");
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
    var tab = active ? active.getAttribute("data-prop-tab") : "dash";
    showTab(tab);
    if (tab === "dash" || tab === "check") loadAndRender(tab);
  }

  var propPollTimer = null;
  function startPropPoll() {
    if (propPollTimer) return;
    propPollTimer = setInterval(function () {
      try {
        var p = window.ApexPropFirm && window.ApexPropFirm.loadProfile();
        if (!p || !p.configured) return;
        collectSetups();
      } catch (e) {}
    }, 120000);
    setTimeout(function () {
      try {
        var p = window.ApexPropFirm && window.ApexPropFirm.loadProfile();
        if (p && p.configured) collectSetups();
      } catch (e2) {}
    }, 4000);
  }

  function start() {
    ensureMount();
    var view = $("view-prop");
    if (view && view.classList.contains("active")) refresh();
    startPropPoll();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  window.ApexPropFirmUI = { refresh: refresh, showTab: showTab, collectSetups: collectSetups };
})();
