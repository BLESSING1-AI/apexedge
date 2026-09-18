/** ApexEdge Live Market Bridge SW v1.1 */
const DEFAULTS = {
  serverUrl: "https://apexedge-live.vercel.app",
  token: "12345678@Bl",
  connected: false,
  collecting: false,
  symbol: "XAUUSD",
  settings: { customSelectors: {} },
  stats: { sent: 0, failed: 0, lastError: null, lastPrice: null, lastSymbol: null, lastSentAt: null, lastSource: null, lastClientReceivedAt: null, apexStatus: "OFFLINE" },
  collector: { collecting: false, host: null, noPrice: false }
};
let ws = null, reconnectAttempt = 0, reconnectTimer = null;

chrome.runtime.onInstalled.addListener(async () => {
  const cur = await chrome.storage.local.get(null);
  const patch = {};
  if (!cur.serverUrl) Object.assign(patch, DEFAULTS);
  if (!cur.token) patch.token = DEFAULTS.token;
  if (Object.keys(patch).length) await chrome.storage.local.set(patch);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handleMessage(msg, sender).then(sendResponse).catch((e) => sendResponse({ ok: false, error: e.message }));
  return true;
});

async function handleMessage(msg) {
  if (!msg || !msg.type) return { ok: false, error: "bad message" };
  if (msg.type === "get_state") {
    const s = await chrome.storage.local.get(null);
    const tok = s.token || DEFAULTS.token;
    return { ok: true, state: {
      serverUrl: s.serverUrl || DEFAULTS.serverUrl,
      hasToken: !!(tok && String(tok).length),
      connected: !!s.connected,
      collecting: !!s.collecting,
      symbol: s.symbol || "XAUUSD",
      stats: s.stats || DEFAULTS.stats,
      collector: s.collector || DEFAULTS.collector,
      lastTick: s.lastTick || null,
      wsState: ws ? ws.readyState : -1
    }};
  }
  if (msg.type === "save_settings") {
    const patch = { serverUrl: String(msg.serverUrl || "").replace(/\/+$/, ""), symbol: msg.symbol || "XAUUSD" };
    if (msg.token != null && String(msg.token).length) patch.token = String(msg.token);
    if (msg.settings) patch.settings = msg.settings;
    await chrome.storage.local.set(patch);
    return { ok: true };
  }
  if (msg.type === "connect") {
    // Always reset to the known working personal token (clears bad saved tokens)
    await chrome.storage.local.set({ token: DEFAULTS.token, connected: true });
    reconnectAttempt = 0;
    await maybeConnectWs();
    return { ok: true, connected: true };
  }
  if (msg.type === "disconnect") {
    await chrome.storage.local.set({ connected: false, collecting: false });
    await broadcastCollect(false);
    closeWs();
    return { ok: true, connected: false };
  }
  if (msg.type === "start_collect") {
    const s = await chrome.storage.local.get(null);
    if (!s.connected) return { ok: false, error: "Connect first" };
    await chrome.storage.local.set({ collecting: true, symbol: msg.symbol || s.symbol || "XAUUSD" });
    await broadcastCollect(true);
    return { ok: true, collecting: true };
  }
  if (msg.type === "stop_collect") {
    await chrome.storage.local.set({ collecting: false });
    await broadcastCollect(false);
    return { ok: true, collecting: false };
  }
  if (msg.type === "content_ready") {
    const s = await chrome.storage.local.get(null);
    return { ok: true, shouldCollect: !!(s.connected && s.collecting), symbol: s.symbol || "XAUUSD", settings: s.settings || {} };
  }
  if (msg.type === "collector_status") {
    const prev = (await chrome.storage.local.get(["collector"])).collector || {};
    await chrome.storage.local.set({ collector: Object.assign({}, prev, {
      collecting: !!msg.collecting, host: msg.host || prev.host, noPrice: !!msg.noPrice,
      lastPrice: msg.lastPrice != null ? msg.lastPrice : prev.lastPrice,
      lastSymbol: msg.lastSymbol || prev.lastSymbol, source: msg.source || prev.source,
      lastError: msg.sendError || msg.lastError || (msg.noPrice ? "No live price detected" : null),
      updatedAt: Date.now()
    })});
    return { ok: true };
  }
  if (msg.type === "auto_tick" || msg.type === "market_tick") return sendTick(msg.tick || msg);
  if (msg.type === "synthetic_tick") return sendTick(Object.assign({}, msg.tick || msg, { source: "synthetic", mode: "synthetic" }));
  if (msg.type === "check_apex") return checkApexStatus();
  return { ok: false, error: "unknown type" };
}

async function broadcastCollect(on) {
  const s = await chrome.storage.local.get(null);
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab.id || !tab.url) continue;
      try {
        await chrome.tabs.sendMessage(tab.id, { type: on ? "start_collect" : "stop_collect", symbol: s.symbol || "XAUUSD", settings: s.settings || {} });
      } catch (e) {}
    }
  } catch (e) {}
}

async function sendTick(raw) {
  const s = await chrome.storage.local.get(null);
  if (!s.connected) return { ok: false, error: "bridge disconnected" };
  let token = (s.token || DEFAULTS.token || "").trim();
  if (!token) token = DEFAULTS.token;
  const symbol = String(raw.symbol || s.symbol || "XAUUSD").toUpperCase();
  const price = Number(raw.price);
  if (!isFinite(price)) return { ok: false, error: "invalid price" };
  const payload = {
    type: "market_tick", symbol: symbol, price: price,
    timestamp: raw.timestamp != null ? Number(raw.timestamp) : Date.now(),
    source: raw.source || "authorized_browser",
    clientId: raw.clientId || undefined,
    clientReceivedAt: raw.clientReceivedAt || Date.now(),
    page: raw.page || undefined
  };
  if (raw.bid != null) payload.bid = Number(raw.bid);
  if (raw.ask != null) payload.ask = Number(raw.ask);
  if (raw.mode) payload.mode = raw.mode;
  const base = (s.serverUrl || DEFAULTS.serverUrl).replace(/\/+$/, "");
  const url = base + "/api/market/bridge";
  const t0 = Date.now();
  try {
    let r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Bridge-Token": token, Authorization: "Bearer " + token },
      body: JSON.stringify(payload)
    });
    let data = await r.json().catch(() => ({}));
    if ((!r.ok || !data.ok) && ((data && data.error) === "unauthorized" || r.status === 401)) {
      token = DEFAULTS.token;
      await chrome.storage.local.set({ token: token });
      r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Bridge-Token": token, Authorization: "Bearer " + token },
        body: JSON.stringify(payload)
      });
      data = await r.json().catch(() => ({}));
    }
    const extensionToServerMs = Date.now() - t0;
    if (!r.ok || !data.ok) {
      await bumpStats(s, false, payload, (data && data.error) || "HTTP " + r.status);
      return { ok: false, error: (data && data.error) || "HTTP " + r.status };
    }
    await bumpStats(s, true, payload, null, extensionToServerMs);
    checkApexStatus().catch(() => {});
    return { ok: true, via: "http", extensionToServerMs: extensionToServerMs, data: data };
  } catch (e) {
    await bumpStats(s, false, payload, e.message);
    return { ok: false, error: e.message };
  }
}

async function bumpStats(s, ok, payload, err, latencyMs) {
  const stats = Object.assign({}, DEFAULTS.stats, s.stats || {});
  if (ok) {
    stats.sent = (stats.sent || 0) + 1;
    stats.lastPrice = payload.price; stats.lastSymbol = payload.symbol;
    stats.lastSentAt = Date.now(); stats.lastSource = payload.source;
    stats.lastClientReceivedAt = payload.clientReceivedAt || null;
    stats.lastExtensionToServerMs = latencyMs != null ? latencyMs : null;
    stats.lastError = null;
  } else {
    stats.failed = (stats.failed || 0) + 1;
    stats.lastError = err || "send failed";
  }
  await chrome.storage.local.set({
    stats: stats,
    lastTick: ok ? { symbol: payload.symbol, price: payload.price, at: Date.now(), source: payload.source } : s.lastTick || null
  });
}

async function checkApexStatus() {
  const s = await chrome.storage.local.get(null);
  const base = (s.serverUrl || DEFAULTS.serverUrl).replace(/\/+$/, "");
  try {
    const r = await fetch(base + "/api/market/bridge?_=" + Date.now());
    const data = await r.json();
    const stats = Object.assign({}, DEFAULTS.stats, s.stats || {});
    if (!data || !data.ok) { stats.apexStatus = "OFFLINE"; await chrome.storage.local.set({ stats: stats }); return { ok: false, apexStatus: "OFFLINE" }; }
    const sym = s.symbol || "XAUUSD";
    const tick = data.ticks && data.ticks[sym];
    if (tick && tick.status === "LIVE") stats.apexStatus = "LIVE";
    else if (tick && tick.status === "STALE") stats.apexStatus = "STALE";
    else if (tick) stats.apexStatus = tick.status;
    else stats.apexStatus = "NO_TICK";
    stats.apexAgeMs = tick ? tick.age_ms : null;
    stats.apexPrice = tick ? tick.price : null;
    await chrome.storage.local.set({ stats: stats });
    return { ok: true, apexStatus: stats.apexStatus, tick: tick };
  } catch (e) {
    const stats = Object.assign({}, DEFAULTS.stats, s.stats || {});
    stats.apexStatus = "OFFLINE"; stats.lastError = e.message;
    await chrome.storage.local.set({ stats: stats });
    return { ok: false, apexStatus: "OFFLINE", error: e.message };
  }
}

function closeWs() {
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  if (ws) { try { ws.close(); } catch (e) {} ws = null; }
}
async function maybeConnectWs() {
  const s = await chrome.storage.local.get(["wsUrl", "connected", "token"]);
  if (!s.connected || !s.wsUrl) return;
  closeWs();
  try {
    ws = new WebSocket(s.wsUrl);
    ws.onopen = () => { reconnectAttempt = 0; try { ws.send(JSON.stringify({ type: "auth", token: s.token || DEFAULTS.token })); } catch (e) {} };
    ws.onclose = () => { ws = null; scheduleReconnect(); };
    ws.onerror = () => {};
  } catch (e) { scheduleReconnect(); }
}
function scheduleReconnect() {
  chrome.storage.local.get(["connected"], (s) => {
    if (!s.connected) return;
    const delay = Math.min(30000, 1000 * Math.pow(2, reconnectAttempt++));
    reconnectTimer = setTimeout(() => { maybeConnectWs(); }, delay);
  });
}
chrome.alarms.create("apex_health", { periodInMinutes: 0.25 });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "apex_health") chrome.storage.local.get(["connected"], (s) => { if (s.connected) checkApexStatus(); });
});
