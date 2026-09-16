/**
 * Event trade card
 * SAST countdown · auto-analyse when close · clear BUY/SELL when locked
 */
var eventTradeState = {
  lastGemini: null,
  preferredDir: null,
  locked: null,
  autoRanFor: null,
  analysing: false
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

function fmtCountdown(ms) {
  var neg = ms < 0;
  var t = Math.abs(ms);
  var h = Math.floor(t / 3600000);
  var m = Math.floor((t % 3600000) / 60000);
  var s = Math.floor((t % 60000) / 1000);
  var str =
    (h > 0 ? (h < 10 ? "0" : "") + h + "h " : "") +
    (m < 10 ? "0" : "") +
    m +
    "m " +
    (s < 10 ? "0" : "") +
    s +
    "s";
  return neg ? "+" + str + " past" : str;
}

function updateEventCountdownSast() {
  var next = typeof getNextEvent === "function" ? getNextEvent() : null;
  var el = document.getElementById("event-countdown-sast");
  var timeEl = document.getElementById("event-time");
  if (!next) {
    if (el) el.textContent = "—";
    return;
  }
  var when = new Date(next.datetime).getTime();
  var diff = when - Date.now();
  // SAST = UTC+2 display of event clock
  var sast = new Date(when + 2 * 3600000);
  var sastStr =
    ("0" + sast.getUTCHours()).slice(-2) +
    ":" +
    ("0" + sast.getUTCMinutes()).slice(-2) +
    " SAST";
  if (timeEl) {
    timeEl.textContent =
      next.date + " · " + next.time + " ET  ·  " + sastStr;
  }
  if (el) {
    el.textContent =
      diff > 0
        ? "Countdown: " + fmtCountdown(diff) + " (to " + sastStr + ")"
        : "Released · " + fmtCountdown(diff);
  }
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
  if (t.indexOf("WAIT FOR RELEASE") !== -1) return "WAIT FOR RELEASE";
  return null;
}

function parseEventCall(text, livePx) {
  if (!text) return null;
  var t = String(text);
  var dir = lineWord(t, "DIR", "BUY|SELL");
  if (!dir) {
    var dm = String(text).toUpperCase().match(/\bDIR\s*[:\-]?\s*(BUY|SELL)\b/);
    if (dm) dir = dm[1];
  }
  if (!dir) return null;

  var opposite =
    lineWord(t, "OPPOSITE_FIRST", "HIGH|MEDIUM|LOW") ||
    lineWord(t, "FAKEOUT", "HIGH|MEDIUM|LOW") ||
    "HIGH";

  var action = parseAction(t);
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
  updateEventCountdownSast();
  var card = document.getElementById("event-trade-card");
  if (!card) return;

  var next = typeof getNextEvent === "function" ? getNextEvent() : null;
  var mins = typeof minutesToNextEvent === "function" ? minutesToNextEvent() : null;
  var phase = eventPhase(mins);
  var lb = goldLive();
  var L = eventTradeState.locked;

  // Auto-analyse once when within 25 minutes if no lock yet
  if (
    next &&
    mins != null &&
    mins <= 25 &&
    mins > -5 &&
    !L &&
    !eventTradeState.analysing &&
    eventTradeState.autoRanFor !== next.event + next.datetime
  ) {
    eventTradeState.autoRanFor = next.event + next.datetime;
    runEventAnalyseWithTrade();
  }

  var actionTitle = "WAIT";
  var actionCls = "wait";
  var actionDetail = "Tap Analyse Event (or wait — auto-runs inside 25m of release).";
  var sizeLine = "SIZE: 1";
  var modeLine = "—";
  var entryLine = "—";

  if (!next) {
    actionTitle = "NO EVENT";
    actionDetail = "No upcoming high-impact event.";
  } else if (L && L.dir) {
    if (L.action && L.action.indexOf("ENTER NOW") === 0) {
      actionTitle = L.dir + " — ENTER NOW";
      actionCls = L.dir === "BUY" ? "buy" : "sell";
      actionDetail =
        "Hold into event. Opposite-first: " + (L.oppositeFirst || "?") + ".";
      modeLine = "MARKET " + L.dir + (L.entry != null ? " @ " + L.entry : "");
    } else if (L.action && L.action.indexOf("WIDE") !== -1) {
      actionTitle = L.dir + " — 1 LOT WIDE SL";
      actionCls = L.dir === "BUY" ? "buy" : "sell";
      actionDetail = "Opposite spike possible — wide SL, size 1 only.";
      modeLine = "MARKET " + L.dir;
    } else {
      actionTitle = "WAIT → then " + L.dir;
      actionCls = "high";
      actionDetail =
        "Opposite-first " +
        (L.oppositeFirst || "HIGH") +
        ". Enter 30–60s before release / on print. Size 1.";
      modeLine =
        mins != null && mins <= 1 && mins > 0
          ? "ENTRY WINDOW — " + L.dir + " NOW (1 lot)"
          : "STANDBY · " + L.dir;
      // In last 60s escalate to actionable
      if (mins != null && mins <= 1 && mins > 0) {
        actionTitle = L.dir + " NOW";
        actionCls = L.dir === "BUY" ? "buy" : "sell";
        actionDetail = "Last ~60s — market " + L.dir + " size 1 on XM.";
      }
      if (mins != null && mins <= 0 && mins > -3) {
        actionTitle = "MANAGE " + L.dir;
        actionDetail = "Release — hold if match, reverse after exhaust if fake.";
      }
    }
    if (L.entry != null) {
      entryLine =
        "Entry @ " +
        L.entry +
        (L.sl != null ? "  ·  SL @ " + L.sl : "") +
        (L.partial != null ? "  ·  Partial @ " + L.partial : "") +
        (L.tp != null ? "  ·  TP @ " + L.tp : "");
    }
  } else if (phase === "DONE") {
    actionTitle = "IDLE";
    actionDetail = "Event window passed.";
  } else if (eventTradeState.analysing) {
    actionTitle = "ANALYSING…";
    actionCls = "high";
    actionDetail = "Getting DIR + levels…";
  } else {
    actionTitle = "NEED ANALYSIS";
    actionCls = "high";
    actionDetail =
      next.event +
      " — tap Analyse Event now" +
      (mins != null && mins <= 25 ? " (auto also runs under 25m)" : "");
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
  setEvt(
    "event-plan-text",
    actionDetail + (entryLine !== "—" ? " · " + entryLine : "")
  );
}

function setEvt(id, v) {
  var el = document.getElementById(id);
  if (el) el.textContent = v;
}

async function runEventAnalyseWithTrade() {
  if (eventTradeState.analysing) return;
  var resultEl = document.getElementById("ai-event-result");
  var btn = document.getElementById("btn-ai-event");
  var next = typeof getNextEvent === "function" ? getNextEvent() : null;
  if (!next) return;
  eventTradeState.analysing = true;
  if (resultEl) resultEl.textContent = "Hard analysis…";
  if (btn) btn.disabled = true;
  renderEventTradeCard();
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
    if (resultEl) {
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
    }
  } catch (e) {
    if (resultEl) resultEl.textContent = e.message || "Error";
  } finally {
    eventTradeState.analysing = false;
    if (btn) btn.disabled = false;
    renderEventTradeCard();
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
  setInterval(function () {
    updateEventCountdownSast();
    renderEventTradeCard();
  }, 1000);
}

document.addEventListener("DOMContentLoaded", function () {
  setTimeout(installEventTrade, 400);
});
