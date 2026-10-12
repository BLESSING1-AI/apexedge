/**
 * Gold 03:00 SAST robot UI — 4H→1H→15M→5M breakout & retest
 */
var lastGoldScan = null;

function isPrimaryGoldWindow() {
  var h = (new Date().getUTCHours() + 2) % 24;
  var m = new Date().getUTCMinutes();
  if (h === 2 && m >= 30) return true;
  if (h >= 3 && h < 8) return true;
  return false;
}

function saveRobotOnly(sig) {
  try {
    localStorage.setItem(
      "apexedge_gold_robot",
      JSON.stringify({ at: Date.now(), signal: sig || null })
    );
  } catch (e) {}
}

function setTextSafe(id, v) {
  var el = document.getElementById(id);
  if (el) el.textContent = v != null && v !== "" ? v : "—";
}

function showIdleDayState() {
  setTextSafe("gold-window", "Outside 03:00 SAST — tap Scan for a manual check");
  setTextSafe("gold-phase", "IDLE");
  setTextSafe("gold-bias4", "—");
  setTextSafe("gold-bias1", "—");
  setTextSafe("gold-aoi", "—");
  setTextSafe("gold-dir", "IDLE");
  var dirEl = document.getElementById("gold-dir");
  if (dirEl) dirEl.className = "val wait";
  setTextSafe("gold-score", "—");
  setTextSafe(
    "gold-reason",
    "Primary window is ~03:00–08:00 SAST. Strategy: 4H structure → 1H refine → 15M breakout → 5M retest. Tap Scan now anytime."
  );
  setTextSafe("gold-entry", "—");
  setTextSafe("gold-tp", "—");
  setTextSafe("gold-partial", "—");
  setTextSafe("gold-sl", "—");
}

function renderGoldRobot(data) {
  var w = data.window || {};
  setTextSafe("gold-window", w.label || "—");
  var sig = data.signal || {};
  setTextSafe("gold-phase", sig.phase || "—");
  var htf = data.htf || {};
  setTextSafe("gold-bias4", (htf.bias4h || "—") + (htf.pattern4h ? " · " + htf.pattern4h : ""));
  setTextSafe("gold-bias1", (htf.bias1h || "—") + (htf.pattern1h ? " · " + htf.pattern1h : ""));
  var aoi = (htf.areasOfInterest || [])
    .map(function (a) {
      return (a.type ? a.type[0] : "?") + " " + a.level;
    })
    .join("  ·  ");
  setTextSafe("gold-aoi", aoi || "—");
  var dirEl = document.getElementById("gold-dir");
  if (dirEl) {
    dirEl.textContent = sig.valid ? sig.dir : sig.dir || "WATCH";
    dirEl.className =
      "val " +
      (sig.dir === "BUY" ? "buy" : sig.dir === "SELL" ? "sell" : "wait");
  }
  setTextSafe("gold-score", sig.score != null ? sig.score + "/100" : "—");
  setTextSafe("gold-reason", sig.reason || "—");
  if (sig.entry != null) {
    setTextSafe("gold-entry", Number(sig.entry).toFixed(2));
    setTextSafe("gold-tp", sig.tp != null ? Number(sig.tp).toFixed(2) : "—");
    setTextSafe("gold-partial", sig.partial != null ? Number(sig.partial).toFixed(2) : "—");
    setTextSafe("gold-sl", sig.sl != null ? Number(sig.sl).toFixed(2) : "—");
  } else {
    setTextSafe("gold-entry", "—");
    setTextSafe("gold-tp", "—");
    setTextSafe("gold-partial", "—");
    setTextSafe("gold-sl", "—");
  }
}

async function scanGoldRobot(force) {
  if (!force && !isPrimaryGoldWindow()) {
    showIdleDayState();
    return;
  }
  var btn = document.getElementById("btn-gold-scan");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Scanning…";
  }
  try {
    var r = await fetch(window.location.origin + "/api/gold-strategy?_=" + Date.now());
    var data = await r.json();
    if (!data.ok) throw new Error(data.error || "Scan failed");
    lastGoldScan = data;
    renderGoldRobot(data);
    if (data.signal && data.signal.valid) saveRobotOnly(data.signal);
    else saveRobotOnly(null);
  } catch (e) {
    setTextSafe("gold-reason", e.message || "Scan error");
    setTextSafe("gold-dir", "ERROR");
    var dirEl = document.getElementById("gold-dir");
    if (dirEl) dirEl.className = "val sell";
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Scan now";
    }
  }
}

window.scanGoldRobot = scanGoldRobot;
window.renderGoldRobot = renderGoldRobot;

document.addEventListener("DOMContentLoaded", function () {
  var btn = document.getElementById("btn-gold-scan");
  if (btn) {
    btn.addEventListener("click", function () {
      scanGoldRobot(true);
    });
  }
  if (isPrimaryGoldWindow()) {
    setTimeout(function () {
      scanGoldRobot(false);
    }, 1500);
  } else if (document.getElementById("gold-window")) {
    showIdleDayState();
  }
});
