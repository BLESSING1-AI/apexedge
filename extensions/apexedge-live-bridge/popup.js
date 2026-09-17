function $(id) { return document.getElementById(id); }
function setError(msg) { var el = $("error-line"); if (el) el.textContent = msg || ""; }
async function refresh() {
  var res = await chrome.runtime.sendMessage({ type: "get_state" });
  if (!res || !res.ok) return;
  var st = res.state;
  $("server-url").value = st.serverUrl || "";
  $("token").value = "";
  $("token").placeholder = st.hasToken ? "•••• token saved" : "BRIDGE_TOKEN";
  $("symbol").value = st.symbol || "XAUUSD";
  var badge = $("conn-status");
  if (st.connected) { badge.textContent = "CONNECTED"; badge.className = "badge on"; }
  else { badge.textContent = "DISCONNECTED"; badge.className = "badge off"; }
  var stats = st.stats || {};
  $("stat-sent").textContent = String(stats.sent || 0);
  $("stat-failed").textContent = String(stats.failed || 0);
  if (stats.lastSymbol && stats.lastPrice != null) {
    $("stat-last").textContent = stats.lastSymbol + " " + stats.lastPrice + (stats.lastSentAt ? " · " + new Date(stats.lastSentAt).toLocaleTimeString() : "");
  } else $("stat-last").textContent = "—";
  if (stats.lastError) setError(stats.lastError); else setError("");
  $("debug").textContent = JSON.stringify({ connected: st.connected, hasToken: st.hasToken, lastTick: st.lastTick, wsState: st.wsState, sent: stats.sent, failed: stats.failed }, null, 2);
}
async function saveSettings() {
  var tokenVal = $("token").value.trim();
  var msg = { type: "save_settings", serverUrl: $("server-url").value.trim(), symbol: $("symbol").value };
  if (tokenVal) msg.token = tokenVal; else msg.keepToken = true;
  await chrome.runtime.sendMessage(msg);
}
$("btn-save").addEventListener("click", async function () { await saveSettings(); setError(""); await refresh(); });
$("btn-connect").addEventListener("click", async function () {
  await saveSettings();
  var r = await chrome.runtime.sendMessage({ type: "connect" });
  setError(r && r.ok ? "" : (r && r.error) || "connect failed");
  await refresh();
});
$("btn-disconnect").addEventListener("click", async function () { await chrome.runtime.sendMessage({ type: "disconnect" }); await refresh(); });
$("btn-send").addEventListener("click", async function () {
  var price = parseFloat($("price").value);
  if (!isFinite(price)) { setError("Enter a valid price"); return; }
  await saveSettings();
  var r = await chrome.runtime.sendMessage({ type: "market_tick", tick: { symbol: $("symbol").value, price: price, timestamp: Date.now(), source: "authorized_bridge" } });
  if (!r || !r.ok) setError((r && r.error) || "send failed"); else setError("");
  await refresh();
});
$("btn-synth").addEventListener("click", async function () {
  var base = parseFloat($("price").value) || 4000;
  await saveSettings();
  var r = await chrome.runtime.sendMessage({ type: "synthetic_tick", tick: { symbol: $("symbol").value, price: base, timestamp: Date.now(), source: "synthetic" } });
  if (!r || !r.ok) setError((r && r.error) || "synth failed"); else setError("Synthetic tick sent (labeled SYNTHETIC on server)");
  await refresh();
});
refresh();
setInterval(refresh, 2000);
