/**
 * Gold 03:00 robot — separate from day Signals.
 * Outside ~03:00 SAST: IDLE until you press Scan (optional manual).
 * Gemini explains structure in plain English.
 */
var lastGoldScan = null;

(function () {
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
})();

function isPrimaryGoldWindow() {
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
      JSON.stringify({ at: Date.now(), signal: sig || null })
    );
  } catch (e) {}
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
  setTextSafe(
    "gold-reason",
    "This tab is for ~03:00 SAST breakout/retest only. Right now use Signals for day Gold. Scan is optional (manual check)."
  );
  setTextSafe("gold-entry", "—");
  setTextSafe("gold-tp", "—");
  setTextSafe("gold-partial", "—");
  setTextSafe("gold-sl", "—");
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
    var r = await fetch(window.location.origin + "/api/gold-strategy");
    var data = await r.json();
    if (!data.ok) throw new Error(data.error || "Scan failed");
    lastGoldScan = data;
    renderGoldRobot(data);
    if (data.signal && data.signal.valid) saveRobotOnly(data.signal);
    else saveRobotOnly(null);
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

async function runGeminiGold() {
  var out = document.getElementById("ai-gold-result");
  var btn = document.getElementById("btn-ai-gold");
  if (!out) return;
  out.textContent = "Gemini…";
  if (btn) btn.disabled = true;
  try {
    if (!lastGoldScan) {
      await scanGoldRobot(true);
    }
    var d = lastGoldScan || {};
    var sig = d.signal || {};
    var htf = d.htf || {};
    var aoi = (htf.areasOfInterest || [])
      .map(function (a) {
        return a.level;
      })
      .join(", ");
    var r = await fetch(window.location.origin + "/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task: "gold_robot",
        context: {
          window: (d.window && d.window.label) || (isPrimaryGoldWindow() ? "primary" : "day"),
          price: d.price,
          bias4h: htf.bias4h,
          bias1h: htf.bias1h,
          aoi: aoi,
          phase: sig.phase,
          signal: sig.valid ? sig.dir : "no valid setup",
          reason: sig.reason,
          entry: sig.entry,
          tp: sig.tp,
          partial: sig.partial,
          sl: sig.sl
        }
      })
    });
    var text = await r.text();
    var data = null;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error("AI non-JSON");
    }
    if (!r.ok) throw new Error((data && (data.message || data.error)) || "Gemini failed");
    out.textContent = (data && data.reply) || "No reply";
  } catch (e) {
    out.textContent = e.message || "Gemini error";
  } finally {
    if (btn) btn.disabled = false;
  }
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

  var btn = document.getElementById("btn-gold-scan");
  if (btn) {
    btn.addEventListener("click", function () {
      // Manual scan always allowed (force), but user chooses when
      scanGoldRobot(true);
    });
  }
  var aiBtn = document.getElementById("btn-ai-gold");
  if (aiBtn) aiBtn.addEventListener("click", runGeminiGold);

  // Never auto-scan outside primary window
  if (isPrimaryGoldWindow()) {
    setTimeout(function () {
      scanGoldRobot(false);
    }, 3000);
  } else {
    showIdleDayState();
  }
});
