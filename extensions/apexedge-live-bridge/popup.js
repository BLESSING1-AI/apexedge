function $(id) { return document.getElementById(id); }
function setError(msg) { var el = $("error-line"); if (el) el.textContent = msg || ""; }
function ageText(ms) {
  if (ms == null || isNaN(ms)) return "—";
  if (ms < 1000) return Math.round(ms) + " ms";
  return (ms / 1000).toFixed(1) + " s";
}

async function refresh() {
  var res = await chrome.runtime.sendMessage({ type: "get_state" });
  if (!res || !res.ok) return;
  var st = res.state, stats = st.stats || {}, col = st.collector || {};

  // Never overwrite fields while user is typing in them
  var active = document.activeElement && document.activeElement.id;

  if (active !== "server-url") {
    $("server-url").value = st.serverUrl || "";
  }
  if (active !== "symbol") {
    $("symbol").value = st.symbol || "XAUUSD";
  }
  // Token: never wipe while focused
  var tokenEl = $("token");
  if (tokenEl) {
    if (active !== "token") {
      if (!tokenEl.value) {
        tokenEl.placeholder = st.hasToken
          ? "•••• token saved — leave blank to keep"
          : "Paste BRIDGE_TOKEN here";
      }
    }
  }

  var badge = $("conn-status");
  if (st.connected) { badge.textContent = "CONNECTED"; badge.className = "badge on"; }
  else { badge.textContent = "DISCONNECTED"; badge.className = "badge off"; }

  var cb = $("collect-status");
  if (st.collecting || col.collecting) { cb.textContent = "COLLECTING"; cb.className = "badge on"; }
  else { cb.textContent = "NOT COLLECTING"; cb.className = "badge off"; }

  $("src-name").textContent = col.source || stats.lastSource || "—";
  $("sym-name").textContent = col.lastSymbol || stats.lastSymbol || st.symbol || "—";
  $("price-now").textContent = col.lastPrice != null ? col.lastPrice : (stats.lastPrice != null ? stats.lastPrice : "—");

  if (stats.lastSentAt) {
    $("last-upd").textContent = new Date(stats.lastSentAt).toLocaleTimeString();
    $("age-ms").textContent = ageText(Date.now() - stats.lastSentAt);
  } else {
    $("last-upd").textContent = "—";
    $("age-ms").textContent = "—";
  }

  $("stat-sent").textContent = String(stats.sent || 0);
  $("stat-failed").textContent = String(stats.failed || 0);
  $("lat-es").textContent = stats.lastExtensionToServerMs != null ? stats.lastExtensionToServerMs + " ms" : "—";

  var ap = $("apex-status");
  var as = stats.apexStatus || "OFFLINE";
  ap.textContent = as;
  ap.className = "badge " + (as === "LIVE" ? "on" : "off");

  if (col.noPrice) setError("No live price detected on open page");
  else if (stats.lastError) setError(stats.lastError);
  else setError("");

  $("debug").textContent = JSON.stringify({
    connected: st.connected,
    collecting: st.collecting,
    hasToken: st.hasToken,
    collector: col,
    apexStatus: as,
    sent: stats.sent,
    failed: stats.failed
  }, null, 2);
}

async function saveSettings() {
  var tokenVal = $("token").value.trim();
  var msg = {
    type: "save_settings",
    serverUrl: $("server-url").value.trim(),
    symbol: $("symbol").value
  };
  if (tokenVal) msg.token = tokenVal;
  await chrome.runtime.sendMessage(msg);
  if (tokenVal) {
    $("token").value = "";
    $("token").placeholder = "•••• token saved — leave blank to keep";
  }
}

$("btn-save").addEventListener("click", async function () {
  await saveSettings();
  setError("");
  await refresh();
});

$("btn-connect").addEventListener("click", async function () {
  await saveSettings();
  var r = await chrome.runtime.sendMessage({ type: "connect" });
  setError(r && r.ok ? "" : (r && r.error) || "connect failed");
  await chrome.runtime.sendMessage({ type: "check_apex" });
  await refresh();
});

$("btn-disconnect").addEventListener("click", async function () {
  await chrome.runtime.sendMessage({ type: "disconnect" });
  await refresh();
});

$("btn-start-collect").addEventListener("click", async function () {
  await saveSettings();
  var r = await chrome.runtime.sendMessage({ type: "start_collect", symbol: $("symbol").value });
  setError(r && r.ok ? "" : (r && r.error) || "start failed");
  await refresh();
});

$("btn-stop-collect").addEventListener("click", async function () {
  await chrome.runtime.sendMessage({ type: "stop_collect" });
  await refresh();
});

$("btn-send").addEventListener("click", async function () {
  var price = parseFloat($("price").value);
  if (!isFinite(price)) { setError("Enter a valid debug price"); return; }
  await saveSettings();
  var r = await chrome.runtime.sendMessage({
    type: "market_tick",
    tick: { symbol: $("symbol").value, price: price, timestamp: Date.now(), source: "manual_test" }
  });
  if (!r || !r.ok) setError((r && r.error) || "send failed");
  else setError("");
  await refresh();
});

$("btn-synth").addEventListener("click", async function () {
  var base = parseFloat($("price").value) || 4000;
  await saveSettings();
  await chrome.runtime.sendMessage({
    type: "synthetic_tick",
    tick: { symbol: $("symbol").value, price: base, timestamp: Date.now(), source: "synthetic" }
  });
  await refresh();
});

refresh();
setInterval(refresh, 1000);
