/**
 * Gold 03:00 robot — separate from day Signals.
 * Outside ~03:00 SAST: IDLE until you press Scan (optional manual).
 * Falls back to live XAUUSD momentum if /api/gold-strategy fails.
 */
var lastGoldScan = null;

(function () {
  if (typeof lockedSignals !== "undefined") {
    if (
      lockedSignals.XAUUSD &&
      lockedSignals.XAUUSD.strategy === "gold-breakout-retest"
    ) {
      delete lockedSignals.XAUUSD;
      if (typeof saveLocks === "function") {
        try {
          saveLocks();
        } catch (e) {}
      }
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
    "This tab is for ~03:00 SAST breakout/retest. Use Signals for day Gold. Tap Scan now anytime for a manual check."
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
    try {
      var px = null;
      var pct = 0;
      if (typeof liveQuotes !== "undefined" && liveQuotes.XAUUSD && liveQuotes.XAUUSD.ok) {
        px = Number(liveQuotes.XAUUSD.price);
        if (liveQuotes.XAUUSD.pct != null) pct = Number(liveQuotes.XAUUSD.pct);
      }
      if (px == null || isNaN(px)) {
        var pr = await fetch(window.location.origin + "/api/price");
        var pd = await pr.json();
        if (pd && pd.quotes && pd.quotes.XAUUSD && pd.quotes.XAUUSD.ok) {
          px = Number(pd.quotes.XAUUSD.price);
          if (pd.quotes.XAUUSD.pct != null) pct = Number(pd.quotes.XAUUSD.pct);
        }
      }
      if (px != null && !isNaN(px)) {
        var dir = pct <= -0.05 ? "SELL" : pct >= 0.05 ? "BUY" : null;
        var dist = 8;
        var sig = {
          valid: !!dir,
          dir: dir || "WATCH",
          phase: isPrimaryGoldWindow() ? "03:00_FALLBACK" : "DAY_FALLBACK",
          entry: px,
          sl: dir === "BUY" ? px - dist : dir === "SELL" ? px + dist : null,
          tp: dir === "BUY" ? px + dist * 2.5 : dir === "SELL" ? px - dist * 2.5 : null,
          partial: dir === "BUY" ? px + dist * 1.2 : dir === "SELL" ? px - dist * 1.2 : null,
          score: dir ? 55 : 30,
          reason: dir
            ? "Fallback from live gold " +
              px.toFixed(2) +
              " (" +
              (pct >= 0 ? "+" : "") +
              pct.toFixed(2) +
              "%). Structure API unavailable — confirm on your chart before entry."
            : "No clear momentum for fallback. Live " +
              px.toFixed(2) +
              ". Wait for stronger move or structure."
        };
        var fb = {
          ok: true,
          strategy: "Fallback live momentum (structure API down)",
          market: "XAUUSD",
          price: px,
          window: {
            active: isPrimaryGoldWindow(),
            label: isPrimaryGoldWindow()
              ? "PRIMARY WINDOW (03:00 SAST) · fallback"
              : "Outside / fallback"
          },
          htf: { bias4h: "—", bias1h: "—", areasOfInterest: [] },
          signal: sig
        };
        lastGoldScan = fb;
        renderGoldRobot(fb);
        if (sig.valid) saveRobotOnly(sig);
        else saveRobotOnly(null);
      } else {
        setTextSafe("gold-reason", e.message || "Scan error");
        setTextSafe("gold-dir", "ERROR");
      }
    } catch (e2) {
      setTextSafe("gold-reason", (e.message || "Scan error") + " | " + (e2.message || ""));
      setTextSafe("gold-dir", "ERROR");
    }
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
  if (sig.valid && sig.entry != null) {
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

async function runGeminiGold() {
  var out = document.getElementById("ai-gold-result");
  var btn = document.getElementById("btn-ai-gold");
  if (!out) return;
  out.textContent = "Gemini…";
  if (btn) btn.disabled = true;
  try {
    if (!lastGoldScan) await scanGoldRobot(true);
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
    } catch (err) {
      throw new Error("AI non-JSON");
    }
    if (!r.ok) throw new Error((data && (data.message || data.error)) || "Gemini failed");
    out.textContent = (data && data.reply) || "No reply";
  } catch (err) {
    out.textContent = err.message || "Gemini error";
  } finally {
    if (btn) btn.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", function () {
  if (typeof renderInstrumentTabs === "function") renderInstrumentTabs();
  if (typeof renderQuotes === "function") renderQuotes();
  if (typeof renderDailySignals === "function") renderDailySignals();

  var btn = document.getElementById("btn-gold-scan");
  if (btn) {
    btn.addEventListener("click", function () {
      scanGoldRobot(true);
    });
  }
  var aiBtn = document.getElementById("btn-ai-gold");
  if (aiBtn) aiBtn.addEventListener("click", runGeminiGold);

  if (isPrimaryGoldWindow()) {
    setTimeout(function () {
      scanGoldRobot(false);
    }, 2000);
  } else {
    showIdleDayState();
  }
});
