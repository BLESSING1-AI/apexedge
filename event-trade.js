/**
 * ApexEdge Event trade — best practical stack
 * - Structure-scaled SL / Partial / TP from event expected move + opposite risk
 * - Post-print reaction: MATCH / FAKE / NEUTRAL vs locked entry
 * - Add after confirm when move matches DIR
 * - SAST countdown · auto-analyse under 25m
 */
var eventTradeState = {
  lastGemini: null,
  preferredDir: null,
  locked: null,
  autoRanFor: null,
  analysing: false,
  printSnapshot: null, // { price, at } first tick after release
  added: false,
  reaction: null // MATCH | FAKE | NEUTRAL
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

function parseExpectedPts(moveStr) {
  if (!moveStr) return 40;
  var m = String(moveStr).match(/(\d+)\s*\+?/);
  if (m) {
    var n = parseInt(m[1], 10);
    if (n >= 200) return Math.min(80, Math.round(n * 0.12)); // scale huge labels to tradeable targets
    if (n >= 50) return Math.min(60, Math.round(n * 0.5));
    return Math.max(25, n);
  }
  return 40;
}

/** Structure-style levels: SL beyond event noise, partial first extension, TP main leg */
function buildStructureEventLevels(dir, px, opts) {
  if (px == null || isNaN(px)) return null;
  opts = opts || {};
  var expected = opts.expectedPts || 40;
  var opposite = opts.oppositeFirst || "HIGH";
  var wide = opposite !== "LOW";

  // Noise band that often stops early holders on FOMC/NFP-style events
  var noise =
    opposite === "HIGH" ? Math.max(28, Math.round(expected * 0.45)) :
    opposite === "MEDIUM" ? Math.max(20, Math.round(expected * 0.35)) :
    Math.max(14, Math.round(expected * 0.25));

  var partialDist = Math.max(18, Math.round(expected * 0.55));
  var tpDist = Math.max(partialDist + 12, Math.round(expected * 1.1));

  var entry = Number(px);
  if (dir === "BUY") {
    return {
      entry: Math.round(entry * 100) / 100,
      sl: Math.round((entry - noise) * 100) / 100,
      partial: Math.round((entry + partialDist) * 100) / 100,
      tp: Math.round((entry + tpDist) * 100) / 100,
      noise: noise,
      expected: expected
    };
  }
  return {
    entry: Math.round(entry * 100) / 100,
    sl: Math.round((entry + noise) * 100) / 100,
    partial: Math.round((entry - partialDist) * 100) / 100,
    tp: Math.round((entry - tpDist) * 100) / 100,
    noise: noise,
    expected: expected
  };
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

function parseEventCall(text, livePx, next) {
  if (!text) return null;
  var t = String(text);
  var dir = lineWord(t, "DIR", "BUY|SELL");
  if (!dir) {
    var dm = t.toUpperCase().match(/\bDIR\s*[:\-]?\s*(BUY|SELL)\b/);
    if (dm) dir = dm[1];
  }
  if (!dir) return null;

  var opposite =
    lineWord(t, "OPPOSITE_FIRST", "HIGH|MEDIUM|LOW") ||
    lineWord(t, "FAKEOUT", "HIGH|MEDIUM|LOW") ||
    (next && next.fakeout) ||
    "HIGH";

  var action = parseAction(t);
  if (opposite === "HIGH" || opposite === "MEDIUM") {
    if (action === "ENTER NOW AND HOLD TO EVENT") action = "WAIT FOR RELEASE";
  }
  if (!action) {
    action =
      opposite === "LOW" ? "ENTER NOW AND HOLD TO EVENT" : "WAIT FOR RELEASE";
  }

  var expected = parseExpectedPts(next && next.move);
  var entry = lineNum(t, "ENTRY");
  if (entry == null && livePx != null) entry = Number(livePx);

  var levels =
    entry != null
      ? buildStructureEventLevels(dir, entry, {
          expectedPts: expected,
          oppositeFirst: opposite
        })
      : null;

  // Prefer structure over raw Gemini numbers unless Gemini SL is wider (safer)
  var gSl = lineNum(t, "SL");
  var gTp = lineNum(t, "TP");
  var gPa = lineNum(t, "PARTIAL");
  if (levels) {
    if (gSl != null) {
      if (dir === "BUY" && gSl < levels.sl) levels.sl = Math.round(gSl * 100) / 100;
      if (dir === "SELL" && gSl > levels.sl) levels.sl = Math.round(gSl * 100) / 100;
    }
    if (gPa != null) levels.partial = Math.round(gPa * 100) / 100;
    if (gTp != null) levels.tp = Math.round(gTp * 100) / 100;
  }

  return {
    dir: dir,
    oppositeFirst: opposite,
    action: action,
    entry: levels ? levels.entry : entry,
    sl: levels ? levels.sl : gSl,
    partial: levels ? levels.partial : gPa,
    tp: levels ? levels.tp : gTp,
    noise: levels ? levels.noise : null,
    expected: expected
  };
}

/** Post-print: does price confirm DIR or spike opposite first? */
function evaluateReaction(L, livePx, mins) {
  if (!L || L.entry == null || livePx == null || mins == null || mins > 0) {
    return { state: "PRE", note: "", add: false, reverse: false };
  }

  if (!eventTradeState.printSnapshot) {
    eventTradeState.printSnapshot = { price: Number(livePx), at: Date.now() };
  }

  var entry = Number(L.entry);
  var px = Number(livePx);
  var delta = px - entry;
  var confirmPts = Math.max(6, (L.noise || 20) * 0.35);
  var fakePts = confirmPts;

  var inDir =
    (L.dir === "BUY" && delta >= confirmPts) ||
    (L.dir === "SELL" && delta <= -confirmPts);
  var against =
    (L.dir === "BUY" && delta <= -fakePts) ||
    (L.dir === "SELL" && delta >= fakePts);

  if (inDir) {
    eventTradeState.reaction = "MATCH";
    var add =
      !eventTradeState.added &&
      ((L.dir === "BUY" && delta >= confirmPts * 1.4) ||
        (L.dir === "SELL" && delta <= -confirmPts * 1.4));
    return {
      state: "MATCH",
      note:
        "Price confirms " +
        L.dir +
        " (" +
        (delta > 0 ? "+" : "") +
        Math.round(delta * 10) / 10 +
        " from entry)." +
        (add ? " ADD 2nd lot now." : " Hold / take partials at Partial.") ,
      add: add,
      reverse: false
    };
  }

  if (against) {
    eventTradeState.reaction = "FAKE";
    // Exhaust heuristic: still against after ~90s → prepare reverse
    var age = Date.now() - (eventTradeState.printSnapshot.at || Date.now());
    var reverse = age > 90000;
    return {
      state: "FAKE",
      note:
        "Opposite spike first (" +
        (delta > 0 ? "+" : "") +
        Math.round(delta * 10) / 10 +
        "). Do not add. " +
        (reverse
          ? "Exhaust window — consider REVERSE to " +
            (L.dir === "BUY" ? "SELL" : "BUY") +
            " after stall."
          : "Wait exhaust before reverse."),
      add: false,
      reverse: reverse
    };
  }

  eventTradeState.reaction = "NEUTRAL";
  return {
    state: "NEUTRAL",
    note: "No clear confirm yet — hold plan, size still 1.",
    add: false,
    reverse: false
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

  // Reset reaction state for a new event
  if (L && next && L.eventName && L.eventName !== next.event) {
    eventTradeState.locked = null;
    eventTradeState.printSnapshot = null;
    eventTradeState.added = false;
    eventTradeState.reaction = null;
    L = null;
  }

  var actionTitle = "WAIT";
  var actionCls = "wait";
  var actionDetail = "Tap Analyse Event (auto under 25m).";
  var sizeLine = "SIZE: 1";
  var modeLine = "—";
  var entryLine = "—";
  var reactionLine = "—";

  if (!next) {
    actionTitle = "NO EVENT";
    actionDetail = "No upcoming high-impact event.";
  } else if (L && L.dir) {
    var rx = evaluateReaction(L, lb.price, mins);

    if (mins != null && mins <= 0) {
      // Post-print management
      if (rx.state === "MATCH") {
        actionTitle = rx.add ? "ADD · " + L.dir : "HOLD " + L.dir;
        actionCls = L.dir === "BUY" ? "buy" : "sell";
        actionDetail = rx.note;
        sizeLine = rx.add ? "SIZE: add 2nd lot" : "SIZE: hold 1 (+ partials)";
        modeLine = "CONFIRMED " + L.dir;
        if (rx.add) eventTradeState.added = true;
      } else if (rx.state === "FAKE") {
        actionTitle = rx.reverse
          ? "REVERSE READY · " + (L.dir === "BUY" ? "SELL" : "BUY")
          : "FAKE SPIKE · WAIT";
        actionCls = "high";
        actionDetail = rx.note;
        sizeLine = "SIZE: 1 — no add";
        modeLine = "OPPOSITE FIRST";
      } else {
        actionTitle = "MANAGE · " + L.dir;
        actionCls = "high";
        actionDetail = rx.note;
        modeLine = "WATCH REACTION";
      }
      reactionLine = "Reaction: " + rx.state + " · " + rx.note;
    } else if (L.action && L.action.indexOf("ENTER NOW") === 0) {
      actionTitle = L.dir + " — ENTER NOW";
      actionCls = L.dir === "BUY" ? "buy" : "sell";
      actionDetail =
        "Hold into event. Opposite-first: " + (L.oppositeFirst || "?") + ".";
      modeLine = "MARKET " + L.dir + (L.entry != null ? " @ " + L.entry : "");
    } else if (L.action && L.action.indexOf("WIDE") !== -1) {
      actionTitle = L.dir + " — 1 LOT WIDE SL";
      actionCls = L.dir === "BUY" ? "buy" : "sell";
      actionDetail = "Structure SL accounts for opposite noise.";
      modeLine = "MARKET " + L.dir;
    } else {
      actionTitle = "WAIT → then " + L.dir;
      actionCls = "high";
      actionDetail =
        "Opposite-first " +
        (L.oppositeFirst || "HIGH") +
        ". Enter 30–60s before / on print. Size 1.";
      modeLine = "STANDBY · " + L.dir;
      if (mins != null && mins <= 1 && mins > 0) {
        actionTitle = L.dir + " NOW";
        actionCls = L.dir === "BUY" ? "buy" : "sell";
        actionDetail =
          "Entry window — market " +
          L.dir +
          " size 1. SL structure @ " +
          (L.sl != null ? L.sl : "—");
        modeLine = "ENTRY WINDOW · " + L.dir;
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
    actionDetail = "Structure levels + direction…";
  } else {
    actionTitle = "NEED ANALYSIS";
    actionCls = "high";
    actionDetail =
      next.event +
      " — Analyse Event" +
      (mins != null && mins <= 25 ? " (auto under 25m)" : "");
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
  setEvt("evt-reaction", reactionLine);
  setEvt("event-plan", actionTitle);
  setEvt(
    "event-plan-text",
    actionDetail + (entryLine !== "—" ? " · " + entryLine : "")
  );
  setEvt(
    "event-post",
    reactionLine !== "—"
      ? reactionLine
      : "After spike: MATCH → hold/add · FAKE → wait exhaust then reverse."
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
  eventTradeState.printSnapshot = null;
  eventTradeState.added = false;
  eventTradeState.reaction = null;
  if (resultEl) resultEl.textContent = "Hard analysis + structure levels…";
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

    var call = parseEventCall(reply, lb.price, next);
    if (call && call.dir) {
      eventTradeState.preferredDir = call.dir;
      var entryPx = lb.price != null ? Number(lb.price) : call.entry;
      var levels = buildStructureEventLevels(call.dir, entryPx, {
        expectedPts: call.expected || parseExpectedPts(next.move),
        oppositeFirst: call.oppositeFirst
      });
      // Merge safer structure
      if (levels) {
        if (call.sl != null) {
          if (call.dir === "BUY") levels.sl = Math.min(levels.sl, call.sl);
          else levels.sl = Math.max(levels.sl, call.sl);
        }
      }
      eventTradeState.locked = {
        dir: call.dir,
        action: call.action,
        oppositeFirst: call.oppositeFirst,
        entry: levels ? levels.entry : call.entry,
        sl: levels ? levels.sl : call.sl,
        partial: levels ? levels.partial : call.partial,
        tp: levels ? levels.tp : call.tp,
        noise: levels ? levels.noise : null,
        expected: call.expected,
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
          " (structure noise)\nPARTIAL: " +
          (L.partial != null ? L.partial : "n/a") +
          "\nTP: " +
          (L.tp != null ? L.tp : "n/a") +
          "\nSIZE: 1\nPOST: MATCH→hold/add · FAKE→wait exhaust→reverse\n\n" +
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
