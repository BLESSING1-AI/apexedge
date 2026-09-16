/**
 * ApexEdge Event trade card
 * Shows actionable: BUY NOW / SELL NOW / BUY LIMIT @ / SELL LIMIT @ / WAIT
 * Aimed at catching news spikes the way you trade events.
 */
var eventTradeState = {
  lastGemini: null,
  preferredDir: null // BUY | SELL from Gemini or live
};

function eventPhase(mins) {
  if (mins == null) return "NONE";
  if (mins > 45) return "PREPARE";
  if (mins > 5) return "GET_READY";
  if (mins > 1) return "ARM"; // 1–5 min
  if (mins > 0) return "ENTRY_WINDOW"; // last 60s
  if (mins > -3) return "RELEASE"; // first minutes after
  if (mins > -25) return "MANAGE";
  return "DONE";
}

function goldLive() {
  if (typeof liveBias === "function") return liveBias("XAUUSD");
  return { price: null, pct: null, bias: "NEUTRAL", detail: "—" };
}

function buildEventLevels(dir, px) {
  if (px == null || isNaN(px)) return null;
  // Event moves are wide — SL beyond typical noise, TP targets spike extension
  var risk = 12;
  var entry = Number(px);
  if (dir === "BUY") {
    return {
      entry: entry,
      limit: Math.round((entry - 4) * 100) / 100,
      partial: Math.round((entry + risk * 1.5) * 100) / 100,
      tp: Math.round((entry + risk * 3) * 100) / 100,
      sl: Math.round((entry - risk) * 100) / 100
    };
  }
  return {
    entry: entry,
    limit: Math.round((entry + 4) * 100) / 100,
    partial: Math.round((entry - risk * 1.5) * 100) / 100,
    tp: Math.round((entry - risk * 3) * 100) / 100,
    sl: Math.round((entry + risk) * 100) / 100
  };
}

function parseGeminiDir(text) {
  if (!text) return null;
  var t = String(text).toUpperCase();
  // Prefer explicit gold lines
  var m = t.match(/GOLD[_\\s-]*(?:DIR|ACTION|NOW)?\\s*[:\\-]?\\s*(BUY|SELL)/);
  if (m) return m[1];
  m = t.match(/PRIMARY[_\\s]*ACTION\\s*[:\\-]?\\s*(BUY|SELL)/);
  if (m) return m[1];
  m = t.match(/\\b(BUY|SELL)\\s+GOLD\\b/);
  if (m) return m[1];
  m = t.match(/DIRECTION_IF_STRONG\\s*[:\\-]?\\s*.*\\b(BUY|SELL)\\b/);
  // Live momentum fallback only — not from this parse
  if (t.indexOf("SELL GOLD") !== -1 || t.indexOf("SELL XAU") !== -1) return "SELL";
  if (t.indexOf("BUY GOLD") !== -1 || t.indexOf("BUY XAU") !== -1) return "BUY";
  return null;
}

function resolveEventDir(lb) {
  if (eventTradeState.preferredDir) return eventTradeState.preferredDir;
  var g = parseGeminiDir(eventTradeState.lastGemini);
  if (g) return g;
  // Soft lean from live % only when close to release (not a hard call far out)
  if (lb && lb.pct != null) {
    if (lb.pct <= -0.25) return "SELL";
    if (lb.pct >= 0.25) return "BUY";
  }
  return null;
}

function renderEventTradeCard() {
  var card = document.getElementById("event-trade-card");
  if (!card) return;

  var next = typeof getNextEvent === "function" ? getNextEvent() : null;
  var mins = typeof minutesToNextEvent === "function" ? minutesToNextEvent() : null;
  var phase = eventPhase(mins);
  var lb = goldLive();
  var dir = resolveEventDir(lb);
  var levels = dir && lb.price != null ? buildEventLevels(dir, lb.price) : null;

  var actionTitle = "WAIT";
  var actionCls = "wait";
  var actionDetail = "Analyse Event for direction. Arm in the last minutes.";
  var sizeLine = "—";
  var entryLine = "—";
  var modeLine = "—";

  if (!next) {
    actionTitle = "NO EVENT";
    actionDetail = "No upcoming high-impact event in calendar.";
  } else if (phase === "PREPARE" || phase === "GET_READY") {
    actionTitle = dir ? dir + " BIAS (PREPARE)" : "PREPARE";
    actionCls = dir === "BUY" ? "buy" : dir === "SELL" ? "sell" : "high";
    actionDetail =
      next.event +
      " in " +
      Math.max(0, Math.round(mins)) +
      "m. Run Analyse Event. Do not full-size yet.";
    sizeLine = next.fakeout === "HIGH" ? "Plan: 1 position only" : "Plan: controlled size";
    if (dir && levels) {
      modeLine = "LIMIT " + dir + " @ " + levels.limit;
      entryLine =
        "Limit @ " +
        levels.limit +
        " · SL " +
        levels.sl +
        " · TP " +
        levels.tp;
    }
  } else if (phase === "ARM") {
    actionTitle = dir ? "ARM · " + dir : "ARM · NEED DIR";
    actionCls = dir === "BUY" ? "buy" : dir === "SELL" ? "sell" : "high";
    actionDetail =
      "1–5 min to release. Place limit or stand by for market order in last 30–60s.";
    sizeLine = next.fakeout === "HIGH" ? "SIZE: 1 only" : "SIZE: controlled";
    if (dir && levels) {
      modeLine = "LIMIT " + dir + " @ " + levels.limit + "  or  market in window";
      entryLine =
        "Limit @ " +
        levels.limit +
        " · market ~" +
        levels.entry +
        " · SL " +
        levels.sl +
        " · Partial " +
        levels.partial +
        " · TP " +
        levels.tp;
    }
  } else if (phase === "ENTRY_WINDOW") {
    if (dir) {
      actionTitle = dir + " NOW";
      actionCls = dir === "BUY" ? "buy" : "sell";
      actionDetail =
        "ENTRY WINDOW (last ~60s). " +
        (next.fakeout === "HIGH"
          ? "One position only — fakeout risk HIGH."
          : "Enter with plan.");
      sizeLine = next.fakeout === "HIGH" ? "SIZE: 1 POSITION" : "SIZE: controlled / full";
      modeLine = "MARKET " + dir + " NOW";
      if (levels) {
        entryLine =
          "Entry ~ " +
          levels.entry +
          " · SL " +
          levels.sl +
          " · Partial " +
          levels.partial +
          " · TP " +
          levels.tp;
      }
    } else {
      actionTitle = "WINDOW · NO DIR";
      actionCls = "high";
      actionDetail = "Last minute — run Analyse Event NOW or skip if unclear.";
    }
  } else if (phase === "RELEASE") {
    actionTitle = dir ? "HOLD / MANAGE " + dir : "MANAGE SPIKE";
    actionCls = dir === "BUY" ? "buy" : dir === "SELL" ? "sell" : "high";
    actionDetail =
      "Release window. If move matches bias → hold/partials. If opposite spike → wait exhaust then reverse.";
    sizeLine = "Do not add blindly";
    modeLine = "MANAGE open risk";
  } else if (phase === "MANAGE") {
    actionTitle = "POST-EVENT";
    actionCls = "high";
    actionDetail = "Pullback or reverse after exhaust. Events tab playbook.";
    modeLine = "Pullback / reverse only";
  } else {
    actionTitle = "IDLE";
    actionDetail = "Event window passed.";
  }

  var dirEl = document.getElementById("evt-action");
  if (dirEl) {
    dirEl.textContent = actionTitle;
    dirEl.className = "text-xl font-bold " + actionCls;
  }
  setEvt("evt-action-detail", actionDetail);
  setEvt("evt-size", sizeLine);
  setEvt("evt-mode", modeLine);
  setEvt("evt-levels", entryLine);
  setEvt("evt-live", lb.detail || "—");
  setEvt("evt-phase", phase.replace(/_/g, " "));

  // Mirror into classic plan fields
  setEvt("event-plan", actionTitle);
  setEvt("event-plan-text", actionDetail + (entryLine !== "—" ? " · " + entryLine : ""));
}

function setEvt(id, v) {
  var el = document.getElementById(id);
  if (el) el.textContent = v;
}

async function runEventAnalyseWithTrade() {
  var resultEl = document.getElementById("ai-event-result");
  var btn = document.getElementById("btn-ai-event");
  var next = typeof getNextEvent === "function" ? getNextEvent() : null;
  if (!resultEl || !next) return;
  resultEl.textContent = "Analysing event…";
  if (btn) btn.disabled = true;
  try {
    var lb = goldLive();
    var mins = typeof minutesToNextEvent === "function" ? minutesToNextEvent() : null;
    var r = await fetch(window.location.origin + "/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task: "event_playbook",
        context: {
          event: next.event,
          time: next.date + " " + next.time + " ET",
          fakeout: next.fakeout,
          move: next.move,
          mins: mins,
          gold: lb.detail,
          goldPrice: lb.price,
          goldPct: lb.pct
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
    var reply = (data && data.reply) || "No reply";
    eventTradeState.lastGemini = reply;
    var parsed = parseGeminiDir(reply);
    if (parsed) eventTradeState.preferredDir = parsed;
    resultEl.textContent = reply;
    renderEventTradeCard();
  } catch (e) {
    resultEl.textContent = e.message || "Error";
  } finally {
    if (btn) btn.disabled = false;
  }
}

function installEventTrade() {
  if (typeof renderEventMode === "function") {
    var orig = renderEventMode;
    renderEventMode = function () {
      orig.apply(this, arguments);
      renderEventTradeCard();
    };
  }
  var btn = document.getElementById("btn-ai-event");
  if (btn) {
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      runEventAnalyseWithTrade();
    });
  }
  renderEventTradeCard();
  setInterval(renderEventTradeCard, 5000);
}

document.addEventListener("DOMContentLoaded", function () {
  setTimeout(installEventTrade, 400);
});
