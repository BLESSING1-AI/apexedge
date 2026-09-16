/**
 * Edge Select desk — adaptive strategies (own section)
 * Does not write to day lockedSignals / momentum locks
 */
var edgeState = { data: null, loading: false, lastErr: null };

function edgeEventRisk() {
  if (typeof minutesToNextEvent !== "function") return "LOW";
  var mins = minutesToNextEvent();
  if (mins == null) return "LOW";
  if (mins < 15 && mins > -10) return "EXTREME";
  if (mins < 45 && mins > -20) return "HIGH";
  return "LOW";
}

async function loadEdgeSelect() {
  if (edgeState.loading) return;
  edgeState.loading = true;
  var status = document.getElementById("edge-status");
  if (status) status.textContent = "Scanning regimes…";
  try {
    var er = edgeEventRisk();
    var r = await fetch(
      window.location.origin + "/api/strategy-engine?eventRisk=" + encodeURIComponent(er)
    );
    var data = await r.json();
    if (!r.ok || !data.ok) throw new Error((data && data.error) || "Engine failed");
    edgeState.data = data;
    edgeState.lastErr = null;
    renderEdgeSelect();
  } catch (e) {
    edgeState.lastErr = e.message || "Error";
    if (status) status.textContent = edgeState.lastErr;
  } finally {
    edgeState.loading = false;
  }
}

function edgeCard(m) {
  if (!m) return "";
  var act = m.action || "WATCH";
  var cls =
    act.indexOf("BUY") !== -1
      ? "buy"
      : act.indexOf("SELL") !== -1
        ? "sell"
        : act === "WATCH"
          ? "high"
          : "wait";
  var strat = m.strategyLabel || m.selectedStrategy || "—";
  var score = m.score != null ? m.score + "/100" : "—";
  var qual = m.quality || "—";
  var entry = m.entry != null ? m.entry : "—";
  var sl = m.stopLoss != null ? m.stopLoss : "—";
  var tp = m.takeProfit != null ? m.takeProfit : "—";
  var part = m.partial != null ? m.partial : "—";
  var rr = m.riskReward != null ? "1 : " + m.riskReward : "—";
  var alt = m.alternatives
    ? "Mom " +
      (m.alternatives.momentum && m.alternatives.momentum.score) +
      " · Sweep " +
      (m.alternatives.goldSweep && m.alternatives.goldSweep.score) +
      " · BO " +
      (m.alternatives.btcBreakout && m.alternatives.btcBreakout.score)
    : "";

  return (
    '<div class="panel rounded-lg p-4 border border-border mb-3">' +
    '<div class="flex flex-wrap justify-between gap-2 mb-2">' +
    "<div><div class=\"font-bold text-lg\">" +
    (m.market || "") +
    '</div><div class="text-xs text-muted">Live ' +
    (m.price != null ? m.price : "—") +
    " · ATR " +
    (m.atr != null ? m.atr : "—") +
    "</div></div>" +
    '<div class="text-right"><div class="text-lg font-bold ' +
    cls +
    '">" +
    act +
    '</div><div class="text-[10px] text-muted">' +
    qual +
    " · " +
    score +
    "</div></div></div>" +
    '<div class="grid grid-cols-2 gap-2 text-sm mb-3">' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Strategy</div><div class="font-semibold">' +
    strat +
    "</div></div>" +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Regime</div><div class="font-semibold">' +
    (m.regime || "—") +
    "</div></div>" +
    '<div class="bg-black/50 rounded p-2 border border-border col-span-2"><div class="text-[9px] text-muted uppercase">Why this strategy</div><div class="text-xs text-gray-300">' +
    (m.whyStrategy || "—") +
    "</div></div></div>" +
    '<div class="grid grid-cols-2 gap-2 text-sm mono mb-2">' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">Entry @</div><div>' +
    entry +
    "</div></div>" +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">TP @</div><div class="buy">' +
    tp +
    "</div></div>" +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">Partial @</div><div>' +
    part +
    "</div></div>" +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">SL @</div><div class="sell">' +
    sl +
    "</div></div></div>" +
    '<p class="text-xs text-gray-300 mb-1">' +
    (m.reason || "") +
    "</p>" +
    '<p class="text-[10px] text-muted">RR ' +
    rr +
    " · Invalidation: " +
    (m.invalidation || "—") +
    "</p>" +
    (alt
      ? '<p class="text-[10px] text-muted mt-1">Scores: ' + alt + "</p>"
      : "") +
    "</div>"
  );
}

function renderEdgeSelect() {
  var box = document.getElementById("edge-cards");
  var status = document.getElementById("edge-status");
  if (!box) return;
  if (edgeState.lastErr && !edgeState.data) {
    box.innerHTML =
      '<p class="text-sm text-muted">' + edgeState.lastErr + "</p>";
    return;
  }
  if (!edgeState.data || !edgeState.data.markets) {
    box.innerHTML = '<p class="text-sm text-muted">No scan yet.</p>';
    return;
  }
  var m = edgeState.data.markets;
  box.innerHTML =
    edgeCard(m.XAUUSD) +
    edgeCard(m.BTCUSD) +
    '<p class="text-[10px] text-muted mt-2">Edge Select is separate from day Signals (momentum locks) and from Events / Gold 03:00. Confirm every level on XM.</p>';
  if (status) {
    status.textContent =
      "Updated " +
      (edgeState.data.at
        ? new Date(edgeState.data.at).toLocaleTimeString()
        : "—") +
      " · event risk " +
      edgeEventRisk();
  }
}

function installEdgeSelect() {
  var btn = document.getElementById("btn-edge-scan");
  if (btn) {
    btn.addEventListener("click", function () {
      loadEdgeSelect();
    });
  }
  // Load when user opens the tab
  var tabs = document.querySelectorAll(".tab-btn");
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener("click", function (e) {
      if (e.currentTarget.getAttribute("data-view") === "edge") {
        if (!edgeState.data) loadEdgeSelect();
        else renderEdgeSelect();
      }
    });
  }
}

document.addEventListener("DOMContentLoaded", function () {
  setTimeout(installEdgeSelect, 500);
});
