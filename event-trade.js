/**
 * Event trade card
 * ENTER NOW AND HOLD only when opposite-first risk is LOW
 * Otherwise WAIT FOR RELEASE or ENTER 1 LOT WIDE SL
 */
var eventTradeState = {
  lastGemini: null,
  preferredDir: null,
  locked: null // { dir, action, oppositeFirst, entry, sl, partial, tp, eventName, at }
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

function buildEventLevels(dir, px, wide) {
  if (px == null || isNaN(px)) return null;
  var risk = wide ? 22 : 15;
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

function lineWord(text, label, opts) {
  var re = new RegExp(label + "\\s*[:\\-]?\\s*(" + opts + ")", "i");
  var m = String(text).match(re);
  return m ? m[1].toUpperCase() : null;
}

function parseAction(text) {
  var t = String(text).toUpperCase();
  if (t.indexOf("ENTER NOW AND HOLD") !== -1) return "ENTER NOW AND HOLD TO EVENT";
  if (t.indexOf("ENTER 1 LOT WIDE") !== -1 || t.indexOf("WIDE SL") !== -1)
    return "ENTER 1 LOT WIDE SL";
  if (t.indexOf("WAIT FOR RELEASE") !== -1 || t.indexOf("WAIT") !== -1)
    return "WAIT FOR RELEASE";
  return null;
}

function parseEventCall(text, livePx) {
  if (!text) return null;
  var t = String(text);
  var up = t.toUpperCase();

  var dir = lineWord(t, "DIR", "BUY|SELL");
  if (!dir) {
    var dm = up.match(/\bDIR\s*[:\-]?\s*(BUY|SELL)\b/);
    if (dm) dir = dm[1];
  }
  if (!dir) return null;

  var opposite =
    lineWord(t, "OPPOSITE_FIRST", "HIGH|MEDIUM|LOW") ||
    lineWord(t, "FAKEOUT", "HIGH|MEDIUM|LOW") ||
    "HIGH";

  var action = parseAction(t);
  // Safety: never allow ENTER NOW AND HOLD if opposite-first is HIGH/MEDIUM
  if (opposite === "HIGH" || opposite === "MEDIUM") {
    if (action === "ENTER NOW AND HOLD TO EVENT") action = "WAIT FOR RELEASE";
  }
  if (!action) {
    action =
      opposite === "LOW" ? "ENTER NOW AND HOLD TO EVENT" : "WAIT FOR RELEASE";
  }

  var wide = opposite !== "LOW" || action === "ENTER 1 LOT WIDE SL";
  var entry = lineNum(t, "ENTRY");
  var sl = lineNum(t, "SL");
  var tp = lineNum(t, "TP");
  var partial = lineNum(t, "PARTIAL");

  if (entry == null && livePx != null) entry = Number(livePx);
  if (entry != null && (sl == null || tp == null || partial == null)) {
    var built = buildEventLevels(dir, entry, wide);
    if (built) {
      if (sl == null) sl = built.sl;
      if (tp == null) tp = built.tp;
      if (partial == null) partial = built.partial;
    }
  }

  return {
    dir: dir,
    oppositeFirst: opposite,
    action: action,
    entry: entry != null ? Math.round(entry * 100) / 100 : null,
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
  var actionDetail =
    "Analyse Event. Only ENTER NOW AND HOLD when opposite-first risk is LOW.";
  var sizeLine = "SIZE: 1";
  var modeLine = "—";
  var entryLine = "—";

  if (!next) {
    actionTitle = "NO EVENT";
    actionDetail = "No upcoming high-impact event.";
  } else if (L && L.dir) {
    actionTitle = L.action || L.dir;
    if (L.action && L.action.indexOf("ENTER NOW") === 0) {
      actionCls = L.dir === "BUY" ? "buy" : "sell";
      actionDetail =
        L.dir +
        " — hold into event. Opposite-first: " +
        (L.oppositeFirst || "?") +
        " (LOW = safer early entry).";
      modeLine = "MARKET " + L.dir + (L.entry != null ? " @ " + L.entry : "");
    } else if (L.action && L.action.indexOf("WIDE") !== -1) {
      actionCls = L.dir === "BUY" ? "buy" : "sell";
      actionDetail =
        "1 lot only · wide SL — opposite spike possible before real " +
        L.dir +
        " move.";
      modeLine = "MARKET " + L.dir + " (wide SL)";
    } else {
      actionCls = "high";
      actionTitle = "WAIT FOR RELEASE";
      actionDetail =
        "Opposite-first risk " +
        (L.oppositeFirst || "HIGH") +
        ". Do not early-hold — can stop you out before the real " +
        L.dir +
        " move. Enter 30–60s before / on print, 1 lot.";
      modeLine = "STANDBY · then " + L.dir;
    }
    if (L.entry != null) {
      entryLine =
        "Entry @ " +
        L.entry +
        (L.sl != null ? "  ·  SL @ " + L.sl : "") +
        (L.partial != null ? "  ·  Partial @ " + L.partial : "") +
        (L.tp != null ? "  ·  TP @ " + L.tp : "");
    }
    sizeLine = "SIZE: 1";
  } else if (phase === "DONE") {
    actionTitle = "IDLE";
    actionDetail = "Event window passed.";
  } else {
    actionTitle = "NEED ANALYSIS";
    actionCls = "high";
    actionDetail = next.event + " — run Analyse Event for a real call.";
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
  resultEl.textContent = "Hard analysis…";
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
      var entryPx = lb.price != null ? Number(lb.price) : call.entry;
      var wide =
        call.oppositeFirst !== "LOW" || call.action === "ENTER 1 LOT WIDE SL";
      var levels =
        entryPx != null ? buildEventLevels(call.dir, entryPx, wide) : null;
      if (levels && call.sl != null) levels.sl = call.sl;
      if (levels && call.tp != null) levels.tp = call.tp;
      if (levels && call.partial != null) levels.partial = call.partial;

      eventTradeState.locked = {
        dir: call.dir,
        action: call.action,
        oppositeFirst: call.oppositeFirst,
        entry: levels ? levels.entry : call.entry,
        sl: levels ? levels.sl : call.sl,
        partial: levels ? levels.partial : call.partial,
        tp: levels ? levels.tp : call.tp,
        at: Date.now(),
        eventName: next.event
      };
    }

    var L = eventTradeState.locked;
    if (L) {
      resultEl.textContent =
        "DIR: " +
        L.dir +
        "\nOPPOSITE_FIRST: " +
        (L.oppositeFirst || "?") +
        "\nACTION: " +
        L.action +
        "\nENTRY: " +
        (L.entry != null ? L.entry : "n/a") +
        "\nSL: " +
        (L.sl != null ? L.sl : "n/a") +
        "\nPARTIAL: " +
        (L.partial != null ? L.partial : "n/a") +
        "\nTP: " +
        (L.tp != null ? L.tp : "n/a") +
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
