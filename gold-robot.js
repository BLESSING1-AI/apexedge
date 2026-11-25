/**
 * Gold 03:00 robot + Gold FVG tab inject
 */
var lastGoldScan = null;

(function () {
  if (typeof INSTRUMENTS !== "undefined") {
    INSTRUMENTS = [
      { symbol: "XAUUSD", name: "Gold" },
      { symbol: "BTCUSD", name: "Bitcoin" }
    ];
  }
})();

function isPrimaryGoldWindow() {
  var h = (new Date().getUTCHours() + 2) % 24;
  var m = new Date().getUTCMinutes();
  if (h === 2 && m >= 30) return true;
  if (h >= 3 && h < 6) return true;
  return false;
}

function setTextSafe(id, v) {
  var el = document.getElementById(id);
  if (el) el.textContent = v;
}

function showIdleDayState() {
  setTextSafe("gold-window", "Outside 03:00 SAST — robot idle");
  setTextSafe("gold-phase", "IDLE (day)");
  setTextSafe("gold-bias4", "—");
  setTextSafe("gold-bias1", "—");
  setTextSafe("gold-aoi", "—");
  setTextSafe("gold-dir", "IDLE");
  var dirEl = document.getElementById("gold-dir");
  if (dirEl) dirEl.className = "text-lg font-bold wait";
  setTextSafe("gold-score", "—");
  setTextSafe("gold-reason", "Primary window is ~03:00–06:00 SAST. Press Scan now anytime.");
  setTextSafe("gold-entry", "—");
  setTextSafe("gold-tp", "—");
  setTextSafe("gold-partial", "—");
  setTextSafe("gold-sl", "—");
}

async function scanGoldRobot(force) {
  var btn = document.getElementById("btn-gold-scan");
  if (btn) { btn.disabled = true; btn.textContent = "Scanning…"; }
  try {
    var r = await fetch(window.location.origin + "/api/gold-strategy?t=" + Date.now());
    var data = await r.json();
    if (!data.ok) throw new Error(data.error || "Scan failed");
    lastGoldScan = data;
    renderGoldRobot(data);
  } catch (e) {
    setTextSafe("gold-reason", e.message || "Scan error");
    setTextSafe("gold-dir", "ERROR");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Scan now"; }
  }
}

function renderGoldRobot(data) {
  var w = data.window || {};
  setTextSafe("gold-window", w.label || "—");
  var sig = data.signal || {};
  setTextSafe("gold-phase", sig.phase || "—");
  var htf = data.htf || {};
  setTextSafe("gold-bias4", htf.bias4h || "—");
  setTextSafe("gold-bias1", htf.bias1h || "—");
  var aoi = (htf.areasOfInterest || []).map(function (a) { return a.level; }).join("  ·  ");
  setTextSafe("gold-aoi", aoi || "—");
  var dirEl = document.getElementById("gold-dir");
  if (dirEl) {
    dirEl.textContent = sig.valid ? sig.dir : sig.dir || "WATCH";
    dirEl.className = "text-lg font-bold " + (sig.dir === "BUY" ? "buy" : sig.dir === "SELL" ? "sell" : "wait");
  }
  setTextSafe("gold-score", sig.score != null ? sig.score + "/100" : "—");
  setTextSafe("gold-reason", sig.reason || "—");
  try {
    if (typeof window.apexGetGold03Lock === "function") {
      var L = window.apexGetGold03Lock();
      if (L && L.status === "ACTIVE" && data.price != null) {
        var px = Number(data.price);
        var changed = false;
        if (L.dir === "BUY") {
          if (px >= L.tp) { L.status = "HIT TP"; changed = true; }
          else if (px <= L.sl) { L.status = "HIT SL"; changed = true; }
        } else if (L.dir === "SELL") {
          if (px <= L.tp) { L.status = "HIT TP"; changed = true; }
          else if (px >= L.sl) { L.status = "HIT SL"; changed = true; }
        }
        if (changed) {
          L.closedAt = Date.now();
          L.closePrice = px;
          try { localStorage.setItem("apexedge_gold03_lock_v1", JSON.stringify(L)); } catch (e) {}
        }
        if (window.apexRenderGold03Lock) window.apexRenderGold03Lock();
      }
    }
  } catch (eLock) {}
  if (sig.valid) {
    setTextSafe("gold-entry", Number(sig.entry).toFixed(2));
    setTextSafe("gold-tp", Number(sig.tp).toFixed(2));
    setTextSafe("gold-partial", Number(sig.partial).toFixed(2));
    setTextSafe("gold-sl", Number(sig.sl).toFixed(2));
  } else {
    setTextSafe("gold-entry", "—");
    setTextSafe("gold-tp", "—");
    setTextSafe("gold-partial", "—");
    setTextSafe("gold-sl", "—");
  }
}

async function runGeminiGold() {
  var out = document.getElementById("ai-gold-result");
  var btn = document.getElementById("btn-ai-gold");
  if (!out) return;
  out.textContent = "Gemini…";
  if (btn) btn.disabled = true;
  try {
    if (!lastGoldScan) await scanGoldRobot(true);
    var d = lastGoldScan || {};
    var sig = d.signal || {};
    var htf = d.htf || {};
    var aoi = (htf.areasOfInterest || []).map(function (a) { return a.level; }).join(", ");
    var r = await fetch(window.location.origin + "/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task: "gold_robot",
        context: {
          window: (d.window && d.window.label) || (isPrimaryGoldWindow() ? "primary" : "day"),
          price: d.price, bias4h: htf.bias4h, bias1h: htf.bias1h, aoi: aoi,
          phase: sig.phase, signal: sig.valid ? sig.dir : "no valid setup",
          reason: sig.reason, entry: sig.entry, tp: sig.tp, partial: sig.partial, sl: sig.sl
        }
      })
    });
    var text = await r.text();
    var data = JSON.parse(text);
    if (!r.ok) throw new Error((data && (data.message || data.error)) || "Gemini failed");
    out.textContent = (data && data.reply) || "No reply";
  } catch (e) {
    out.textContent = e.message || "Gemini error";
  } finally {
    if (btn) btn.disabled = false;
  }
}

function injectGoldFvgUi() {
  if (document.getElementById("view-goldfvg")) {
    if (window.apexFvgInit) window.apexFvgInit();
    return;
  }
  var nav = document.querySelector("nav");
  if (nav && !nav.querySelector('[data-view="goldfvg"]')) {
    var tab = document.createElement("button");
    tab.type = "button";
    tab.setAttribute("data-view", "goldfvg");
    tab.className = "tab-btn shrink-0 px-3 py-2.5 text-muted";
    tab.textContent = "Gold FVG";
    var after = nav.querySelector('[data-view="goldbot"]');
    if (after && after.nextSibling) nav.insertBefore(tab, after.nextSibling);
    else nav.appendChild(tab);
    tab.addEventListener("click", function () {
      if (typeof showView === "function") showView("goldfvg");
      else {
        document.querySelectorAll(".view").forEach(function (v) { v.classList.remove("active"); });
        var el = document.getElementById("view-goldfvg");
        if (el) el.classList.add("active");
        document.querySelectorAll(".tab-btn").forEach(function (t) {
          t.classList.toggle("active", t.getAttribute("data-view") === "goldfvg");
        });
      }
      if (window.apexFvgInit) window.apexFvgInit();
      if (window.apexFvgScan) setTimeout(window.apexFvgScan, 250);
    });
  }
  var main = document.querySelector("main");
  if (!main) return;
  var view = document.createElement("div");
  view.id = "view-goldfvg";
  view.className = "view space-y-4";
  view.innerHTML =
    '<div class="panel rounded-lg p-4 border border-accent/40">' +
    '<div class="flex flex-wrap justify-between gap-2 mb-3"><div>' +
    '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Gold FVG Intelligence</div>' +
    '<div class="font-bold text-lg">XAUUSD · Day trading</div>' +
    '<p class="text-xs text-muted mt-1">FVG · IFVG · CE · chart · trade lock</p></div>' +
    '<button type="button" id="btn-fvg-scan" class="px-3 py-1.5 text-xs font-semibold bg-accent text-white rounded h-fit">Scan FVG</button></div>' +
    '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3 text-sm">' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Price</div><div class="font-semibold mono" id="fvg-price">—</div></div>' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Bias</div><div class="font-semibold" id="fvg-bias">—</div></div>' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Condition</div><div class="font-semibold" id="fvg-condition">—</div></div>' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Session</div><div class="font-semibold" id="fvg-session">—</div></div>' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">ATR</div><div class="font-semibold mono" id="fvg-atr">—</div></div>' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Active FVGs</div><div class="font-semibold mono" id="fvg-count">—</div></div>' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">IFVGs</div><div class="font-semibold mono" id="ifvg-count">—</div></div>' +
    '<div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Best setup</div><div class="font-semibold text-xs" id="fvg-best">—</div></div></div>' +
    '<div class="text-xs text-muted mb-1">TF alignment</div><div class="text-sm mb-3" id="fvg-align">—</div>' +
    '<div class="grid sm:grid-cols-2 gap-3 mb-3"><div><div class="text-[9px] text-muted uppercase mb-1">Liquidity</div><div class="text-xs mono text-gray-300" id="fvg-liq">—</div></div>' +
    '<div><div class="text-[9px] text-muted uppercase mb-1">Premium / Discount</div><div class="text-xs mono text-gray-300" id="fvg-pd">—</div></div></div>' +
    '<div class="text-[9px] text-muted uppercase mb-1">Status · <span id="fvg-status">Idle</span> · <span id="fvg-source" class="mono">—</span></div></div>' +
    '<div class="panel rounded-lg p-3 border border-border" id="fvg-lock-banner"></div>' +
    '<div class="panel rounded-lg p-3"><div class="flex justify-between items-center mb-2"><div class="text-[10px] uppercase text-muted">M15 chart</div>' +
    '<div class="text-[10px] mono text-muted" id="fvg-chart-status">—</div></div>' +
    '<div id="fvg-chart" class="w-full rounded overflow-hidden" style="min-height:320px;background:#0c0c0e"></div></div>' +
    '<div class="panel rounded-lg p-4"><div class="text-[10px] uppercase text-muted mb-2">Active FVGs</div><div id="fvg-active-list" class="space-y-2"></div></div>' +
    '<div class="panel rounded-lg p-4"><div class="text-[10px] uppercase text-muted mb-2">Setup scanner</div><div id="fvg-setups" class="space-y-3"></div></div>' +
    '<div class="panel rounded-lg p-4"><div class="text-[10px] uppercase text-muted mb-2">History</div><div id="fvg-history" class="max-h-64 overflow-y-auto"></div></div>';
  var events = document.getElementById("view-events");
  if (events) main.insertBefore(view, events);
  else main.appendChild(view);

  var goldBox = document.getElementById("gold-signal-box");
  if (goldBox && !document.getElementById("gold03-lock-banner")) {
    var ban = document.createElement("div");
    ban.id = "gold03-lock-banner";
    ban.className = "mt-3 border border-border rounded-md p-3 bg-black/40";
    goldBox.parentNode.insertBefore(ban, goldBox.nextSibling);
  }
  if (!document.getElementById("btn-gold03-lock")) {
    var scanBtn = document.getElementById("btn-gold-scan");
    if (scanBtn && scanBtn.parentNode) {
      var lockBtn = document.createElement("button");
      lockBtn.type = "button";
      lockBtn.id = "btn-gold03-lock";
      lockBtn.className = "px-3 py-1.5 text-xs font-semibold border border-accent text-accent rounded h-fit ml-2";
      lockBtn.textContent = "Lock 03:00 trade";
      scanBtn.parentNode.appendChild(lockBtn);
      lockBtn.addEventListener("click", function () {
        if (lastGoldScan && lastGoldScan.signal && window.apexLockGold03) {
          window.apexLockGold03(lastGoldScan.signal, lastGoldScan.price);
        } else {
          setTextSafe("gold-reason", "Scan first, then lock when signal is valid.");
        }
      });
    }
  }

  // Wire scan immediately (do not wait for external script)
  var fvgBtn = document.getElementById("btn-fvg-scan");
  if (fvgBtn) {
    fvgBtn.addEventListener("click", function () {
      if (window.apexFvgScan) window.apexFvgScan();
      else {
        setTextSafe("fvg-status", "Loading engine…");
        loadFvgScript(function () {
          if (window.apexFvgScan) window.apexFvgScan();
        });
      }
    });
  }

  loadFvgScript(function () {
    if (window.apexFvgInit) window.apexFvgInit();
    if (window.apexRenderGold03Lock) window.apexRenderGold03Lock();
  });
}

function loadFvgScript(cb) {
  if (window.apexFvgScan) { if (cb) cb(); return; }
  if (document.querySelector("script[data-apex-fvg]")) {
    var t = setInterval(function () {
      if (window.apexFvgScan) { clearInterval(t); if (cb) cb(); }
    }, 100);
    return;
  }
  var s = document.createElement("script");
  s.src = "/gold-fvg-ui.js?v=fvg3";
  s.setAttribute("data-apex-fvg", "1");
  s.onload = function () { if (cb) cb(); };
  document.body.appendChild(s);
}

document.addEventListener("DOMContentLoaded", function () {
  if (typeof INSTRUMENTS !== "undefined") {
    INSTRUMENTS = [
      { symbol: "XAUUSD", name: "Gold" },
      { symbol: "BTCUSD", name: "Bitcoin" }
    ];
  }
  if (typeof renderInstrumentTabs === "function") renderInstrumentTabs();
  if (typeof renderQuotes === "function") renderQuotes();
  if (typeof renderDailySignals === "function") renderDailySignals();

  injectGoldFvgUi();

  var btn = document.getElementById("btn-gold-scan");
  if (btn) btn.addEventListener("click", function () { scanGoldRobot(true); });
  var aiBtn = document.getElementById("btn-ai-gold");
  if (aiBtn) aiBtn.addEventListener("click", runGeminiGold);

  setTimeout(function () { scanGoldRobot(true); }, 800);
  setInterval(function () {
    if (isPrimaryGoldWindow()) scanGoldRobot(true);
  }, 120000);
});
