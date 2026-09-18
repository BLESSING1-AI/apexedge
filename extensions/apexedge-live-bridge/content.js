(function () {
  "use strict";
  if (window.__APEXEDGE_COLLECTOR__) return;
  window.__APEXEDGE_COLLECTOR__ = true;
  var lastSent = Object.create(null);
  var collecting = false;
  var preferredSymbol = "XAUUSD";
  var settings = {};
  var observer = null;
  var rafId = null;
  var heartbeatId = null;
  var lastScanAt = 0;
  var MIN_SCAN_MS = 80;
  // Re-send same price at least every 1s so ApexEdge stays LIVE (was: only on change → stall)
  var HEARTBEAT_MS = 1000;
  var clientId = null;
  function getClientId() {
    if (clientId) return clientId;
    try {
      clientId = sessionStorage.getItem("apexedge_client_id");
      if (!clientId) {
        clientId = "ext_" + Math.random().toString(36).slice(2, 10) + "_" + Date.now().toString(36);
        sessionStorage.setItem("apexedge_client_id", clientId);
      }
    } catch (e) { clientId = "ext_anon"; }
    return clientId;
  }
  function emitStatus(partial) {
    try {
      chrome.runtime.sendMessage(Object.assign({ type: "collector_status", collecting: collecting, page: location.href, host: location.hostname }, partial || {}));
    } catch (e) {}
  }
  function sendTick(reading, force) {
    if (!reading || !reading.symbol || reading.price == null) return;
    var prev = lastSent[reading.symbol];
    var now = Date.now();
    // Skip only if same price AND we sent it less than HEARTBEAT_MS ago
    if (!force && prev && prev.price === reading.price && (now - prev.at) < HEARTBEAT_MS) {
      emitStatus({ lastPrice: reading.price, lastSymbol: reading.symbol, source: reading.source, duplicate: true });
      return;
    }
    var clientReceivedAt = now;
    lastSent[reading.symbol] = { price: reading.price, at: clientReceivedAt };
    chrome.runtime.sendMessage({
      type: "auto_tick",
      tick: {
        type: "market_tick",
        symbol: reading.symbol,
        price: reading.price,
        timestamp: clientReceivedAt,
        source: reading.source || "authorized_browser",
        clientId: getClientId(),
        clientReceivedAt: clientReceivedAt,
        page: location.hostname,
        heartbeat: !!(prev && prev.price === reading.price)
      }
    }, function (res) {
      emitStatus({ lastPrice: reading.price, lastSymbol: reading.symbol, source: reading.source, sendOk: !!(res && res.ok), sendError: res && res.error, clientReceivedAt: clientReceivedAt });
    });
  }
  function scan(force) {
    if (!collecting) return;
    var now = Date.now();
    if (!force && now - lastScanAt < MIN_SCAN_MS) return;
    lastScanAt = now;
    if (!window.ApexEdgeAdapters) { emitStatus({ lastError: "adapters not loaded" }); return; }
    var cfg = Object.assign({}, settings, { preferredSymbol: preferredSymbol });
    var reading = window.ApexEdgeAdapters.collect(cfg);
    if (!reading) { emitStatus({ noPrice: true, lastError: null, source: null }); return; }
    sendTick(reading, !!force);
  }
  function startObserver() {
    stopObserver();
    if (!document.body) return;
    observer = new MutationObserver(function () { scan(false); });
    try { observer.observe(document.body, { childList: true, subtree: true, characterData: true }); } catch (e) {}
    function loop() {
      if (!collecting) return;
      scan(false);
      rafId = requestAnimationFrame(function () {
        setTimeout(function () { rafId = requestAnimationFrame(loop); }, MIN_SCAN_MS);
      });
    }
    loop();
    // Heartbeat: force a send every 1s even if price did not change
    if (heartbeatId) clearInterval(heartbeatId);
    heartbeatId = setInterval(function () {
      if (collecting) scan(true);
    }, HEARTBEAT_MS);
  }
  function stopObserver() {
    if (observer) { try { observer.disconnect(); } catch (e) {} observer = null; }
    if (rafId) { try { cancelAnimationFrame(rafId); } catch (e) {} rafId = null; }
    if (heartbeatId) { clearInterval(heartbeatId); heartbeatId = null; }
  }
  function startCollecting(opts) {
    collecting = true;
    if (opts && opts.symbol) preferredSymbol = opts.symbol;
    if (opts && opts.settings) settings = opts.settings;
    startObserver();
    scan(true);
    emitStatus({ collecting: true });
  }
  function stopCollecting() {
    collecting = false;
    stopObserver();
    emitStatus({ collecting: false });
  }
  chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (!msg || !msg.type) return;
    if (msg.type === "start_collect") { startCollecting(msg); sendResponse({ ok: true, collecting: true }); return true; }
    if (msg.type === "stop_collect") { stopCollecting(); sendResponse({ ok: true, collecting: false }); return true; }
    if (msg.type === "scan_once") { scan(true); sendResponse({ ok: true }); return true; }
    if (msg.type === "ping_collector") { sendResponse({ ok: true, collecting: collecting, host: location.hostname, href: location.href }); return true; }
  });
  try {
    chrome.runtime.sendMessage({ type: "content_ready", host: location.hostname }, function (res) {
      if (res && res.shouldCollect) startCollecting({ symbol: res.symbol, settings: res.settings || {} });
    });
  } catch (e) {}
})();
