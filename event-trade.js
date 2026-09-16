/**
 * Event trade — one clear call after Analyse Event
 * ENTER NOW AND HOLD TO EVENT · Entry / SL / Partial / TP numbers
 */
var eventTradeState = {
  lastGemini: null,
  preferredDir: null,
  locked: null // { dir, entry, sl, partial, tp, at, eventName }
};

function eventPhase(mins) {
  if (mins == null) return "NONE";
  if (mins > 45) return "PREPARE";
  if (mins > 5) return "GET_READY";
  if (mins > 1) return "ARM";
  if (mins > 0) return "ENTRY_WINDOW";
  if (mins > -3) return "RELEASE";
  if (mins > -25) return "MANAGE";
  return "DONE";
}

function goldLive() {
  if (typeof liveBias === "function") return liveBias("XAUUSD");
  return { price: null, pct: null, bias: "NEUTRAL", detail: "—" };
}

function buildEventLevels(dir, px) {
  if (px == null || isNaN(px)) return null;
  var risk = 15;
  var entry = Number(px);
  if (dir === "BUY") {
    return {
      entry: Math.round(entry * 100) / 100,
      partial: Math.round((entry + risk * 1.5) * 100) / 100,
      tp: Math.round((entry + risk * 3) * 100) / 100,
      sl: Math.round((entry - risk) * 100) / 100
    };
  }
  return {
    entry: Math.round(entry * 100) / 100,
    partial: Math.round((entry - risk * 1.5) * 100) / 100,
    tp: Math.round((entry - risk * 3) * 100) / 100,
    sl: Math.round((entry + risk) * 100) / 100
  };
}

function lineNum(text, label) {
  var re = new RegExp(label + "\\s*[:\\-]?\\s*([0-9]+(?:\\.[0-9]+)?)", "i");
  var m = String(text).match(re);
  return m ? parseFloat(m[1]) : null;
}

function parseEventCall(text, livePx) {
  if (!text) return null;
  var t = String(text);
  var up = t.toUpperCase();
  var dir = null;
  var dm = up.match(/\bDIR\s*[:\-]?\s*(BUY|SELL)\b/);
  if (dm) dir = dm[1];
  if (!dir) {
    if (/\bSELL\b/.test(up) && !/\bBUY\b/.test(up)) dir = "SELL";
    else if (/\bBUY\b/.test(up)) dir = "BUY";
  }
  if (!dir) return null;

  var entry = lineNum(t, "ENTRY");
  var sl = lineNum(t, "SL");
  var tp = lineNum(t, "TP");
  var partial = lineNum(t, "PARTIAL");

  if (entry == null && livePx != null) entry = Number(livePx);
  if (entry != null && (sl == null || tp == null || partial == null)) {
    var built = buildEventLevels(dir, entry);
    if (built) {
      if (sl == null) sl = built.sl;
      if (tp == null) tp = built.tp;
      if (partial == null) partial = built.partial;
    }
  }
  if (entry == null) return { dir: dir, entry: null, sl: null, partial: null, tp: null };

  return {
    dir: dir,
    entry: Math.round(entry * 100) / 100,
    sl: sl != null ? Math.round(sl * 100) / 100 : null,
    partial: partial != null ? Math.round(partial * 100) / 100 : null,
    tp: tp != null ? Math.round(tp * 100) / 100 : null
  };
}

function renderEventTradeCard() {
  var card = document.getElementById("event-trade-card");
  if (!card) return;

  var next = typeof getNextEvent === "function" ? getNextEvent() : null;
  var mins = typeof minutesToNextEvent === "function" ? minutesToNextEvent() : null;
  var phase = eventPhase(mins);
  var lb = goldLive();
  var L = eventTradeState.locked;

  var actionTitle = "WAIT";
  var actionCls = "wait";
  var actionDetail = "Tap Analyse Event → get one side + Entry / SL / TP. Then enter and hold into the print.";
  var sizeLine = "SIZE: 1";
  var modeLine = "—";
  var entryLine = "—";

  if (!next) {
    actionTitle = "NO EVENT";
    actionDetail = "No upcoming high-impact event.";
  } else if (L && L.dir && L.entry != null) {
    actionTitle = L.dir + " NOW";
    actionCls = L.dir === "BUY" ? "buy" : "sell";
    actionDetail =
      "ENTER NOW AND HOLD TO EVENT — " +
      (next.event || "") +
      (mins != null && mins > 0 ? " (" + Math.round(mins) + "m left)" : "");
    modeLine = "MARKET " + L.dir + " @ " + L.entry;
    entryLine =
      "Entry @ " +
      L.entry +
      (L.sl != null ? "  ·  SL @ " + L.sl : "") +
      (L.partial != null ? "  ·  Partial @ " + L.partial : "") +
      (L.tp != null ? "  ·  TP @ " + L.tp : "");
    sizeLine = "SIZE: 1 position only";
  } else if (phase === "DONE") {
    actionTitle = "IDLE";
    actionDetail = "Event window passed.";
  } else {
    actionTitle = "NEED ANALYSIS";
    actionCls = "high";
    actionDetail = next.event + " — Analyse Event for a single clear call.";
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
  resultEl.textContent = "Getting one clear call…";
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
          fakeout: next.fakeout || "HIGH",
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

    var call = parseEventCall(reply, lb.price);
    if (call && call.dir) {
      eventTradeState.preferredDir = call.dir;
      // Prefer live price for ENTRY so it matches what you can hit on XM
      var entryPx = lb.price != null ? Number(lb.price) : call.entry;
      var levels =
        call.entry != null && call.sl != null && call.tp != null
          ? {
              dir: call.dir,
              entry: entryPx != null ? Math.round(entryPx * 100) / 100 : call.entry,
              sl: call.sl,
              partial: call.partial,
              tp: call.tp
            }
          : buildEventLevels(call.dir, entryPx || call.entry);
      if (levels) {
        // If we forced live entry, rebuild SL/TP from that entry
        if (entryPx != null && Math.abs(entryPx - (call.entry || entryPx)) > 0.5) {
          levels = buildEventLevels(call.dir, entryPx);
        } else if (levels && entryPx != null) {
          levels.entry = Math.round(entryPx * 100) / 100;
        }
        eventTradeState.locked = {
          dir: call.dir,
          entry: levels.entry,
          sl: levels.sl,
          partial: levels.partial,
          tp: levels.tp,
          at: Date.now(),
          eventName: next.event
        };
      }
    }

    // Show only the tight block on screen
    var L = eventTradeState.locked;
    if (L) {
      resultEl.textContent =
        "DIR: " +
        L.dir +
        "\nACTION: ENTER NOW AND HOLD TO EVENT\nENTRY: " +
        L.entry +
        "\nSL: " +
        L.sl +
        "\nPARTIAL: " +
        L.partial +
        "\nTP: " +
        L.tp +
        "\nSIZE: 1\n\n" +
        reply;
    } else {
      resultEl.textContent = reply;
    }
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
