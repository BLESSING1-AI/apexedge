/** Gold robot client — calls /api/gold-strategy */
async function scanGoldRobot() {
  var btn = document.getElementById("btn-gold-scan");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Scanning…";
  }
  try {
    var r = await fetch(window.location.origin + "/api/gold-strategy");
    var data = await r.json();
    if (!data.ok) throw new Error(data.error || "Scan failed");
    renderGoldRobot(data);
    // Lock gold signal when valid retest hold
    if (data.signal && data.signal.valid && data.signal.dir && data.signal.entry) {
      if (typeof lockedSignals !== "undefined" && typeof saveLocks === "function") {
        lockedSignals.XAUUSD = {
          dir: data.signal.dir,
          entry: data.signal.entry,
          tp: data.signal.tp,
          partial: data.signal.partial,
          sl: data.signal.sl,
          lockedAt: Date.now(),
          status: "ACTIVE",
          strategy: "gold-breakout-retest",
          reason: data.signal.reason
        };
        saveLocks();
        if (typeof renderDailySignals === "function") renderDailySignals();
      }
    }
  } catch (e) {
    setTextSafe("gold-reason", e.message || "Scan error");
    setTextSafe("gold-dir", "ERROR");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Scan now";
    }
  }
}

function setTextSafe(id, v) {
  var el = document.getElementById(id);
  if (el) el.textContent = v;
}

function renderGoldRobot(data) {
  var w = data.window || {};
  setTextSafe("gold-window", w.label || "—");
  var sig = data.signal || {};
  setTextSafe("gold-phase", sig.phase || "—");
  var htf = data.htf || {};
  setTextSafe("gold-bias4", htf.bias4h || "—");
  setTextSafe("gold-bias1", htf.bias1h || "—");
  var aoi = (htf.areasOfInterest || [])
    .map(function (a) {
      return a.level;
    })
    .join("  ·  ");
  setTextSafe("gold-aoi", aoi || "—");
  var dirEl = document.getElementById("gold-dir");
  if (dirEl) {
    dirEl.textContent = sig.valid ? sig.dir : sig.dir || "WATCH";
    dirEl.className =
      "text-lg font-bold " +
      (sig.dir === "BUY" ? "buy" : sig.dir === "SELL" ? "sell" : "wait");
  }
  setTextSafe("gold-score", sig.score != null ? sig.score + "/100" : "—");
  setTextSafe("gold-reason", sig.reason || "—");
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

document.addEventListener("DOMContentLoaded", function () {
  var btn = document.getElementById("btn-gold-scan");
  if (btn) btn.addEventListener("click", scanGoldRobot);
  // Auto-scan once after load (uses Twelve credits)
  setTimeout(scanGoldRobot, 2500);
});
