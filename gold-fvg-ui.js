(function () {
  var lastAnalysis = null, chart = null, candleSeries = null, priceLineHandles = [];
  var HISTORY_KEY = "apexedge_fvg_history_v1";
  var LOCK_KEY = "apexedge_fvg_lock_v1";
  var GOLD03_LOCK_KEY = "apexedge_gold03_lock_v1";
  var chartLibLoading = false;
  function $(id) { return document.getElementById(id); }
  function setText(id, v) { var el = $(id); if (el) el.textContent = v == null ? "—" : String(v); }
  function loadJson(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || "null") || fallback; } catch (e) { return fallback; } }
  function saveJson(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
  function getFvgLock() { return loadJson(LOCK_KEY, null); }
  function setFvgLock(lock) { saveJson(LOCK_KEY, lock); }
  function clearFvgLock() { try { localStorage.removeItem(LOCK_KEY); } catch (e) {} }
  function getGold03Lock() { return loadJson(GOLD03_LOCK_KEY, null); }
  function setGold03Lock(lock) { saveJson(GOLD03_LOCK_KEY, lock); }
  function clearGold03Lock() { try { localStorage.removeItem(GOLD03_LOCK_KEY); } catch (e) {} }
  function gradeClass(g) { if (g === "EXCEPTIONAL" || g === "HIGH") return "buy"; if (g === "CONDITIONAL") return "high"; return "wait"; }
  function ensureChartLib(cb) {
    if (window.LightweightCharts) { cb(); return; }
    if (chartLibLoading) { var t = setInterval(function () { if (window.LightweightCharts) { clearInterval(t); cb(); } }, 100); return; }
    chartLibLoading = true;
    var s = document.createElement("script");
    s.src = "https://unpkg.com/lightweight-charts@4.2.0/dist/lightweight-charts.standalone.production.js";
    s.onload = function () { chartLibLoading = false; cb(); };
    s.onerror = function () { chartLibLoading = false; setText("fvg-status", "Chart library failed"); };
    document.head.appendChild(s);
  }
  function clearPriceLines() {
    if (!candleSeries) return;
    priceLineHandles.forEach(function (h) { try { candleSeries.removePriceLine(h); } catch (e) {} });
    priceLineHandles = [];
  }
  function addLine(price, color, title) {
    if (!candleSeries || price == null || !isFinite(price)) return;
    try {
      priceLineHandles.push(candleSeries.createPriceLine({ price: Number(price), color: color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: title || "" }));
    } catch (e) {}
  }
  function initChart() {
    var el = $("fvg-chart");
    if (!el || !window.LightweightCharts || chart) return;
    chart = window.LightweightCharts.createChart(el, {
      layout: { background: { color: "#0c0c0e" }, textColor: "#9ca3af" },
      grid: { vertLines: { color: "#1a1a1e" }, horzLines: { color: "#1a1a1e" } },
      rightPriceScale: { borderColor: "#1a1a1e" },
      timeScale: { borderColor: "#1a1a1e", timeVisible: true },
      height: 320
    });
    candleSeries = chart.addCandlestickSeries({ upColor: "#22c55e", downColor: "#ef4444", borderUpColor: "#22c55e", borderDownColor: "#ef4444", wickUpColor: "#22c55e", wickDownColor: "#ef4444" });
    window.addEventListener("resize", function () { if (chart && el) chart.applyOptions({ width: el.clientWidth }); });
    chart.applyOptions({ width: el.clientWidth });
  }
  async function loadChartCandles() {
    ensureChartLib(async function () {
      initChart();
      if (!candleSeries) return;
      try {
        var r = await fetch(window.location.origin + "/api/ohlc?symbol=XAUUSD&tf=M15&t=" + Date.now());
        var data = await r.json();
        if (!data.ok || !data.candles) { setText("fvg-chart-status", "OHLC unavailable"); return; }
        var bars = data.candles.map(function (c) {
          return { time: c.time, open: c.open != null ? c.open : c.o, high: c.high != null ? c.high : c.h, low: c.low != null ? c.low : c.l, close: c.close != null ? c.close : c.c };
        }).filter(function (b) { return b.time && isFinite(b.open); });
        candleSeries.setData(bars);
        chart.timeScale().fitContent();
        setText("fvg-chart-status", "M15 · " + (data.source || "live") + " · " + bars.length);
        if (lastAnalysis) drawAnalysisLevels(lastAnalysis);
        var lock = getFvgLock();
        if (lock && lock.status === "ACTIVE") drawLockLevels(lock);
      } catch (e) { setText("fvg-chart-status", e.message || "Chart error"); }
    });
  }
  function drawAnalysisLevels(data) {
    clearPriceLines();
    if (!candleSeries) return;
    var c = data.chart || {};
    (c.bullFvgs || []).slice(0, 3).forEach(function (g, i) { addLine(g.bottom, "#22c55e88", i ? "" : "FVG bot"); addLine(g.top, "#22c55e55", i ? "" : "FVG top"); if (g.ce) addLine(g.ce, "#22c55e33", i ? "" : "CE"); });
    (c.bearFvgs || []).slice(0, 3).forEach(function (g, i) { addLine(g.bottom, "#ef444488", i ? "" : "FVG bot"); addLine(g.top, "#ef444455", i ? "" : "FVG top"); if (g.ce) addLine(g.ce, "#ef444433", i ? "" : "CE"); });
    if (c.bos) addLine(c.bos.level, "#f59e0b", c.bos.type);
    if (c.choch) addLine(c.choch.level, "#a78bfa", c.choch.type);
    if (data.best && data.best.plan) { addLine(data.best.plan.entry, "#38bdf8", "Entry"); addLine(data.best.plan.sl, "#ef4444", "SL"); addLine(data.best.plan.tp1, "#22c55e", "TP1"); }
  }
  function drawLockLevels(lock) {
    if (!lock) return;
    addLine(lock.entry, "#38bdf8", "LOCK Entry");
    addLine(lock.sl, "#ef4444", "LOCK SL");
    if (lock.tp) addLine(lock.tp, "#22c55e", "LOCK TP");
  }
  function lockSetup(setup) {
    if (!setup || !setup.plan) return;
    var p = setup.plan;
    var lock = { id: setup.id, dir: setup.dir, method: setup.method || "FVG", score: setup.score, entry: p.entry, sl: p.sl, tp: p.tp2 != null ? p.tp2 : p.tp1, partial: p.tp1, lockedAt: Date.now(), status: "ACTIVE", strategy: "gold-fvg" };
    setFvgLock(lock);
    renderLockBanner();
    if (candleSeries) { clearPriceLines(); if (lastAnalysis) drawAnalysisLevels(lastAnalysis); drawLockLevels(lock); }
    setText("fvg-status", "LOCKED " + lock.dir + " @ " + lock.entry);
  }
  function renderLockBanner() {
    var el = $("fvg-lock-banner"); if (!el) return;
    var lock = getFvgLock();
    if (!lock) { el.innerHTML = '<div class="text-xs text-muted">No FVG trade locked.</div>'; return; }
    var cls = lock.status === "ACTIVE" ? "text-accent" : lock.status === "HIT TP" ? "buy" : "sell";
    el.innerHTML = '<div class="flex flex-wrap justify-between gap-2"><div><div class="text-[10px] uppercase text-muted">FVG trade lock</div><div class="font-bold ' + (lock.dir === "BUY" ? "buy" : "sell") + '">' + lock.dir + '</div><div class="text-xs mono">Entry ' + lock.entry + ' · SL ' + lock.sl + ' · TP ' + lock.tp + '</div></div><div class="text-right"><div class="font-semibold ' + cls + '">' + lock.status + '</div><button type="button" id="btn-fvg-unlock" class="mt-1 text-[10px] border border-border rounded px-2 py-1">Unlock</button></div></div>';
    var u = $("btn-fvg-unlock"); if (u) u.onclick = function () { clearFvgLock(); renderLockBanner(); };
  }
  function updateFvgLockFromPrice(price) {
    var lock = getFvgLock(); if (!lock || lock.status !== "ACTIVE" || price == null) return;
    var px = Number(price), hit = false;
    if (lock.dir === "BUY") { if (px >= lock.tp) { lock.status = "HIT TP"; hit = true; } else if (px <= lock.sl) { lock.status = "HIT SL"; hit = true; } }
    else { if (px <= lock.tp) { lock.status = "HIT TP"; hit = true; } else if (px >= lock.sl) { lock.status = "HIT SL"; hit = true; } }
    if (hit) { lock.closedAt = Date.now(); lock.closePrice = px; setFvgLock(lock); }
    renderLockBanner();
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
    setText("ifvg-count", String((data.ifvgs || []).filter(function (x) { return x.status === "CONFIRMED" || x.status === "RETEST_FORMING"; }).length));
    var liq = data.liquidity || {};
    setText("fvg-liq", liq.sweeps && liq.sweeps.length ? liq.sweeps.map(function (s) { return s.type + "@" + s.level; }).join(" · ") : "None");
    var pd = data.premiumDiscount || {};
    setText("fvg-pd", (pd.zone || "—") + (pd.eq != null ? " · EQ " + pd.eq : ""));
    var listEl = $("fvg-active-list");
    if (listEl) {
      listEl.innerHTML = !fvgs.length ? '<div class="text-xs text-muted py-2">No active FVGs</div>' : fvgs.slice().reverse().slice(0, 6).map(function (g) {
        return '<div class="bg-black/40 border border-border rounded p-2 text-xs mono"><span class="' + (g.dir === "BUY" ? "buy" : "sell") + '">' + g.type + '</span> ' + g.status + '<br>Top ' + g.top + ' CE ' + g.ce + ' Bot ' + g.bottom + '</div>';
      }).join("");
    }
    var setups = data.setups || [];
    var box = $("fvg-setups");
    if (box) {
      box.innerHTML = !setups.length ? '<div class="text-sm text-muted">No setups</div>' : setups.map(function (s, idx) {
        var plan = s.plan || {};
        return '<div class="panel rounded-lg p-3 border ' + (s.valid ? "border-accent/40" : "border-border") + '"><div class="flex justify-between"><div class="font-bold ' + (s.dir === "BUY" ? "buy" : "sell") + '">' + s.dir + ' · ' + (s.method || "FVG") + '</div><div class="mono ' + gradeClass(s.grade) + '">' + s.score + '/100</div></div>' +
          '<div class="grid grid-cols-2 gap-2 text-xs mono mt-2"><div class="bg-black/50 p-2 rounded border border-border">Entry<br>' + (plan.entry != null ? plan.entry : "—") + '</div><div class="bg-black/50 p-2 rounded border border-border">SL<br><span class="sell">' + (plan.sl != null ? plan.sl : "—") + '</span></div><div class="bg-black/50 p-2 rounded border border-border">TP1/2<br><span class="buy">' + (plan.tp1 || "—") + ' / ' + (plan.tp2 || "—") + '</span></div><div class="bg-black/50 p-2 rounded border border-border">R:R<br>' + (plan.rr != null ? plan.rr : "—") + '</div></div>' +
          (s.valid && s.plan ? '<button type="button" class="btn-fvg-lock mt-2 px-3 py-1.5 text-xs font-semibold bg-accent text-white rounded" data-idx="' + idx + '">Lock trade</button>' : '') + '</div>';
      }).join("");
      var btns = box.querySelectorAll(".btn-fvg-lock");
      for (var i = 0; i < btns.length; i++) btns[i].addEventListener("click", function (e) {
        var idx = parseInt(e.currentTarget.getAttribute("data-idx"), 10);
        if (setups[idx]) lockSetup(setups[idx]);
      });
    }
    setText("fvg-best", data.best ? data.best.dir + " · " + data.best.score + "/100 · " + data.best.grade : "No qualified setup (≥70)");
    updateFvgLockFromPrice(data.price);
    renderLockBanner();
    if (candleSeries) { clearPriceLines(); drawAnalysisLevels(data); var lk = getFvgLock(); if (lk && lk.status === "ACTIVE") drawLockLevels(lk); }
    else loadChartCandles();
  }
  async function scanFvg() {
    var btn = $("btn-fvg-scan");
    if (btn) { btn.disabled = true; btn.textContent = "Scanning…"; }
    setText("fvg-status", "Loading…");
    try {
      var r = await fetch(window.location.origin + "/api/gold-fvg?t=" + Date.now());
      var data = await r.json();
      if (!data.ok) throw new Error(data.error || "Scan failed");
      setText("fvg-status", "Live · " + (data.price != null ? data.price : ""));
      setText("fvg-source", (data.dataSource || "") + " · " + (data.at || "").slice(11, 19));
      renderAnalysis(data);
    } catch (e) { setText("fvg-status", e.message || "Error"); }
    finally { if (btn) { btn.disabled = false; btn.textContent = "Scan FVG"; } }
  }
  function wireUi() {
    var btn = $("btn-fvg-scan");
    if (btn && !btn._fvgWired) { btn._fvgWired = true; btn.addEventListener("click", scanFvg); }
    renderLockBanner();
    if ($("fvg-chart")) loadChartCandles();
  }
  window.apexFvgInit = wireUi;
  window.apexFvgScan = scanFvg;
  window.apexLockGold03 = function (sig, price) {
    if (!sig || !sig.valid) return;
    setGold03Lock({ dir: sig.dir, entry: sig.entry, sl: sig.sl, tp: sig.tp, partial: sig.partial, score: sig.score, lockedAt: Date.now(), status: "ACTIVE", strategy: "gold-03", priceAtLock: price });
    renderGold03Lock();
  };
  window.apexGetGold03Lock = getGold03Lock;
  window.apexClearGold03Lock = function () { clearGold03Lock(); renderGold03Lock(); };
  function renderGold03Lock() {
    var el = $("gold03-lock-banner"); if (!el) return;
    var lock = getGold03Lock();
    if (!lock) { el.innerHTML = '<div class="text-xs text-muted">No 03:00 trade locked.</div>'; return; }
    var cls = lock.status === "ACTIVE" ? "text-accent" : lock.status === "HIT TP" ? "buy" : "sell";
    el.innerHTML = '<div class="flex flex-wrap justify-between gap-2"><div><div class="text-[10px] uppercase text-muted">03:00 trade lock</div><div class="font-bold ' + (lock.dir === "BUY" ? "buy" : "sell") + '">' + lock.dir + '</div><div class="text-xs mono">Entry ' + lock.entry + ' · SL ' + lock.sl + ' · TP ' + lock.tp + '</div></div><div class="text-right"><div class="font-semibold ' + cls + '">' + lock.status + '</div><button type="button" id="btn-gold03-unlock" class="mt-1 text-[10px] border border-border rounded px-2 py-1">Unlock</button></div></div>';
    var b = $("btn-gold03-unlock"); if (b) b.onclick = function () { clearGold03Lock(); renderGold03Lock(); };
  }
  window.apexRenderGold03Lock = renderGold03Lock;
  function boot() { wireUi(); setTimeout(wireUi, 500); setTimeout(wireUi, 1500); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
