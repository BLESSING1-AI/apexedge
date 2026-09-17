/**
 * ApexEdge Live Market Bridge — service worker
 */
const DEFAULTS = {
  serverUrl: "https://apexedge-live.vercel.app",
  token: "",
  connected: false,
  symbol: "XAUUSD",
  symbolMap: { XAUUSD: "XAUUSD", BTCUSD: "BTCUSD", NAS100: "NAS100", US30: "US30", GER30: "GER30" },
  stats: { sent: 0, failed: 0, lastError: null, lastPrice: null, lastSymbol: null, lastSentAt: null }
};
let ws = null;
let reconnectAttempt = 0;
let reconnectTimer = null;

chrome.runtime.onInstalled.addListener(async () => {
  const cur = await chrome.storage.local.get(null);
  if (!cur.serverUrl) await chrome.storage.local.set(DEFAULTS);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handleMessage(msg).then(sendResponse).catch((e) => sendResponse({ ok: false, error: e.message }));
  return true;
});

async function handleMessage(msg) {
  if (!msg || !msg.type) return { ok: false, error: "bad message" };
  if (msg.type === "get_state") {
    const s = await chrome.storage.local.get(null);
    return {
      ok: true,
      state: {
        serverUrl: s.serverUrl || DEFAULTS.serverUrl,
        hasToken: !!(s.token && String(s.token).length),
        connected: !!s.connected,
        symbol: s.symbol || "XAUUSD",
        symbolMap: s.symbolMap || DEFAULTS.symbolMap,
        stats: s.stats || DEFAULTS.stats,
        lastTick: s.lastTick || null,
        wsState: ws ? ws.readyState : -1
      }
    };
  }
  if (msg.type === "save_settings") {
    const patch = {
      serverUrl: String(msg.serverUrl || "").replace(/\/+$/, ""),
      symbol: msg.symbol || "XAUUSD"
    };
    if (msg.symbolMap) patch.symbolMap = msg.symbolMap;
    if (msg.token != null && String(msg.token).length) patch.token = String(msg.token);
    await chrome.storage.local.set(patch);
    return { ok: true };
  }
  if (msg.type === "connect") {
    await chrome.storage.local.set({ connected: true });
    reconnectAttempt = 0;
    await maybeConnectWs();
    return { ok: true, connected: true };
  }
  if (msg.type === "disconnect") {
    await chrome.storage.local.set({ connected: false });
    closeWs();
    return { ok: true, connected: false };
  }
  if (msg.type === "market_tick") return sendTick(msg.tick || msg);
  if (msg.type === "synthetic_tick") {
    return sendTick(Object.assign({}, msg.tick || msg, { source: "synthetic", mode: "synthetic" }));
  }
  return { ok: false, error: "unknown type" };
}

async function sendTick(raw) {
  const s = await chrome.storage.local.get(null);
  if (!s.connected) return { ok: false, error: "bridge disconnected — press Connect" };
  const token = (s.token || "").trim();
  if (!token) return { ok: false, error: "set BRIDGE_TOKEN first" };
  const symbol = String(raw.symbol || s.symbol || "XAUUSD").toUpperCase();
  const price = Number(raw.price);
  if (!isFinite(price)) return { ok: false, error: "invalid price" };
  const payload = {
    type: "market_tick",
    symbol: symbol,
    price: price,
    timestamp: raw.timestamp != null ? Number(raw.timestamp) : Date.now(),
    source: raw.source || "authorized_bridge",
    mode: raw.mode || undefined
  };
  if (raw.bid != null) payload.bid = Number(raw.bid);
  if (raw.ask != null) payload.ask = Number(raw.ask);
  if (ws && ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(payload));
      await bumpStats(s, true, payload);
      return { ok: true, via: "ws", tick: payload };
    } catch (e) {}
  }
  const base = (s.serverUrl || DEFAULTS.serverUrl).replace(/\/+$/, "");
  const url = base + "/api/market/bridge";
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bridge-Token": token,
        Authorization: "Bearer " + token
      },
      body: JSON.stringify(payload)
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.ok) {
      await bumpStats(s, false, payload, (data && data.error) || "HTTP " + r.status);
      return { ok: false, error: (data && data.error) || "HTTP " + r.status, data };
    }
    await bumpStats(s, true, payload);
    return { ok: true, via: "http", data };
  } catch (e) {
    await bumpStats(s, false, payload, e.message);
    return { ok: false, error: e.message };
  }
}

async function bumpStats(s, ok, payload, err) {
  const stats = Object.assign({}, DEFAULTS.stats, s.stats || {});
  if (ok) {
    stats.sent = (stats.sent || 0) + 1;
    stats.lastPrice = payload.price;
    stats.lastSymbol = payload.symbol;
    stats.lastSentAt = Date.now();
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
    ws.onopen = () => {
      reconnectAttempt = 0;
      try { ws.send(JSON.stringify({ type: "auth", token: s.token })); } catch (e) {}
    };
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
