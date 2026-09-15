/**
 * Gold 03:00 robot — SEPARATE from day Signals.
 * Never writes to lockedSignals (day momentum).
 * Own storage: apexedge_gold_robot
 */
(function () {
  if (typeof INSTRUMENTS !== "undefined") {
    INSTRUMENTS = [
      { symbol: "XAUUSD", name: "Gold" },
      { symbol: "BTCUSD", name: "Bitcoin" }
    ];
  }
  // Strip index leftovers + any robot lock that polluted day signals
  if (typeof lockedSignals !== "undefined") {
    ["NAS100", "US30", "GER30"].forEach(function (s) {
      delete lockedSignals[s];
    });
    if (
      lockedSignals.XAUUSD &&
      lockedSignals.XAUUSD.strategy === "gold-breakout-retest"
    ) {
      delete lockedSignals.XAUUSD;
    }
    if (typeof saveLocks === "function") {
      try {
        saveLocks();
      } catch (e) {}
    }
  }
})();

function isPrimaryGoldWindow() {
  // SAST = UTC+2 — primary ~02:30–06:00 SAST
  var h = (new Date().getUTCHours() + 2) % 24;
  var m = new Date().getUTCMinutes();
  if (h === 2 && m >= 30) return true;
  if (h >= 3 && h < 6) return true;
  return false;
}

function saveRobotOnly(sig) {
  try {
    localStorage.setItem(
      "apexedge_gold_robot",
      JSON.stringify({
        at: Date.now(),
        signal: sig || null
      })
    );
  } catch (e) {}
}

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
    // Store ONLY in robot storage — never lockedSignals / day Signals
    if (data.signal && data.signal.valid) {
      saveRobotOnly(data.signal);
    } else {
      saveRobotOnly(null);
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
  if (typeof INSTRUMENTS !== "undefined") {
    INSTRUMENTS = [
      { symbol: "XAUUSD", name: "Gold" },
      { symbol: "BTCUSD", name: "Bitcoin" }
    ];
  }
  if (typeof lockedSignals !== "undefined") {
    ["NAS100", "US30", "GER30"].forEach(function (s) {
      delete lockedSignals[s];
    });
    if (
      lockedSignals.XAUUSD &&
      lockedSignals.XAUUSD.strategy === "gold-breakout-retest"
    ) {
      delete lockedSignals.XAUUSD;
    }
    if (typeof saveLocks === "function") {
      try {
        saveLocks();
      } catch (e) {}
    }
  }
  if (typeof renderInstrumentTabs === "function") renderInstrumentTabs();
  if (typeof renderQuotes === "function") renderQuotes();
  if (typeof renderDailySignals === "function") renderDailySignals();

  var btn = document.getElementById("btn-gold-scan");
  if (btn) btn.addEventListener("click", scanGoldRobot);

  // Auto-scan ONLY inside primary 03:00 SAST window — never during the day
  if (isPrimaryGoldWindow()) {
    setTimeout(scanGoldRobot, 3000);
  } else {
    setTextSafe(
      "gold-reason",
      "Outside 03:00 SAST window. Day trading → use Signals tab (momentum). Tap Scan only if you want a manual robot check."
    );
    setTextSafe("gold-phase", "IDLE (day)");
    setTextSafe("gold-window", "Use robot near 03:00 SAST");
  }
});
