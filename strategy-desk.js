/**
 * Edge Select desk — adaptive strategies (own section)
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
  var btn = document.getElementById("btn-edge-scan");
  var box = document.getElementById("edge-cards");
  if (status) status.textContent = "Scanning regimes (H1/M15/M5)…";
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Scanning…";
  }
  if (box) {
    box.innerHTML =
      '<p class="text-sm text-muted">Working… if this takes over 15s Twelve Data may be rate-limited.</p>';
  }
  try {
    var er = edgeEventRisk();
    var url =
      window.location.origin +
      "/api/strategy-engine?eventRisk=" +
      encodeURIComponent(er) +
      "&_=" +
      Date.now();
    var r = await fetch(url);
    var text = await r.text();
    var data = null;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error("Bad response from server (" + r.status + ")");
    }
    if (!r.ok || !data.ok) {
      throw new Error(
        (data && (data.error || data.message)) || "Engine failed " + r.status
      );
    }
    edgeState.data = data;
    edgeState.lastErr = null;
    renderEdgeSelect();
    if (status) {
      status.textContent =
        "Scan OK · " +
        new Date(data.at || Date.now()).toLocaleTimeString() +
        " · WATCH = no high-quality setup (not broken)";
    }
  } catch (e) {
    edgeState.lastErr = e.message || "Error";
    if (status) status.textContent = "Scan failed: " + edgeState.lastErr;
    if (box) {
      box.innerHTML =
        '<div class="panel rounded-lg p-4 border border-accent/40">' +
        '<p class="text-sm text-accent font-semibold mb-2">Scan failed</p>' +
        '<p class="text-sm text-gray-300">' +
        edgeState.lastErr +
        "</p>" +
        '<p class="text-xs text-muted mt-3">Rate limit: wait 60s. Or add TWELVE_DATA_API_KEY_2 on Vercel and redeploy.</p>' +
        "</div>";
    }
  } finally {
    edgeState.loading = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Scan market";
    }
  }
}

function edgeCard(m) {
  if (!m) return "";
  var act = m.action || "WATCH";
  var cls = "high";
  if (act.indexOf("BUY") !== -1) cls = "buy";
  else if (act.indexOf("SELL") !== -1) cls = "sell";

  var strat = m.strategyLabel || m.selectedStrategy || "—";
  var score = m.score != null ? m.score + "/100" : "—";
  var qual = m.quality || "—";
  var entry = m.entry != null ? m.entry : "—";
  var sl = m.stopLoss != null ? m.stopLoss : "—";
  var tp = m.takeProfit != null ? m.takeProfit : "—";
  var part = m.partial != null ? m.partial : "—";
  var rr = m.riskReward != null ? "1 : " + m.riskReward : "—";
  var price = m.price != null ? m.price : "—";
  var atr = m.atr != null ? m.atr : "—";
  var regime = m.regime || "—";
  var why = m.whyStrategy || "—";
  var reason = m.reason || "";
  var inv = m.invalidation || "—";

  var dataNote = "";
  if (reason.indexOf("Data unavailable") !== -1) {
    dataNote =
      '<p class="text-xs text-accent mt-2">Data limit — wait 1 min or add another Twelve key.</p>';
  }

  var html = "";
  html += '<div class="panel rounded-lg p-4 border border-border mb-3">';
  html += '<div class="flex flex-wrap justify-between gap-2 mb-2">';
  html += "<div>";
  html += '<div class="font-bold text-lg">' + (m.market || "") + "</div>";
  html +=
    '<div class="text-xs text-muted">Live ' + price + " · ATR " + atr + "</div>";
  html += "</div>";
  html += '<div class="text-right">';
  html += '<div class="text-lg font-bold ' + cls + '">' + act + "</div>";
  html +=
    '<div class="text-[10px] text-muted">' + qual + " · " + score + "</div>";
  html += "</div></div>";

  html += '<div class="grid grid-cols-2 gap-2 text-sm mb-3">';
  html +=
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Strategy</div><div class="font-semibold">' +
    strat +
    "</div></div>";
  html +=
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Regime</div><div class="font-semibold">' +
    regime +
    "</div></div>";
  html +=
    '<div class="bg-black/50 rounded p-2 border border-border col-span-2"><div class="text-[9px] text-muted uppercase">Why this strategy</div><div class="text-xs text-gray-300">' +
    why +
    "</div></div>";
  html += "</div>";

  html += '<div class="grid grid-cols-2 gap-2 text-sm mono mb-2">';
  html +=
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">Entry @</div><div>' +
    entry +
    "</div></div>";
  html +=
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">TP @</div><div class="buy">' +
    tp +
    "</div></div>";
  html +=
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">Partial @</div><div>' +
    part +
    "</div></div>";
  html +=
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">SL @</div><div class="sell">' +
    sl +
    "</div></div>";
  html += "</div>";

  html += '<p class="text-xs text-gray-300 mb-1">' + reason + "</p>";
  html +=
    '<p class="text-[10px] text-muted">RR ' +
    rr +
    " · Invalidation: " +
    inv +
    "</p>";
  html += dataNote;
  html += "</div>";
  return html;
}

function renderEdgeSelect() {
  var box = document.getElementById("edge-cards");
  if (!box) return;
  if (!edgeState.data || !edgeState.data.markets) {
    box.innerHTML =
      '<p class="text-sm text-muted">No scan yet — tap Scan market.</p>';
    return;
  }
  var m = edgeState.data.markets;
  box.innerHTML =
    edgeCard(m.XAUUSD) +
    edgeCard(m.BTCUSD) +
    '<p class="text-[10px] text-muted mt-2">WATCH = engine ran, no confirmed setup. BUY/SELL only when score is high enough with good RR.</p>';
}

function installEdgeSelect() {
  var btn = document.getElementById("btn-edge-scan");
  if (btn && !btn._edgeBound) {
    btn._edgeBound = true;
    btn.onclick = function (e) {
      if (e) e.preventDefault();
      loadEdgeSelect();
    };
  }
  var tabs = document.querySelectorAll(".tab-btn");
  for (var i = 0; i < tabs.length; i++) {
    if (tabs[i]._edgeTab) continue;
    tabs[i]._edgeTab = true;
    tabs[i].addEventListener("click", function (ev) {
      if (ev.currentTarget.getAttribute("data-view") === "edge") {
        setTimeout(function () {
          if (!edgeState.data && !edgeState.loading) loadEdgeSelect();
          else renderEdgeSelect();
        }, 80);
      }
    });
  }
}

// Global for inline HTML fallback
window.loadEdgeSelect = loadEdgeSelect;

installEdgeSelect();
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", function () {
    installEdgeSelect();
    setTimeout(installEdgeSelect, 400);
  });
} else {
  setTimeout(installEdgeSelect, 100);
  setTimeout(installEdgeSelect, 500);
}
