/**
 * ApexEdge Micro Intelligence
 * Built by Rinoko Blessing Makaringe
 */

const ALL_EVENTS = [
  { date: "2026-09-16", time: "08:30", event: "Retail Sales", datetime: "2026-09-16T12:30:00Z", fakeout: "MEDIUM", plan: "Controlled size", move: "50–100 pts" },
  { date: "2026-09-16", time: "14:00", event: "FOMC Rate Decision", datetime: "2026-09-16T18:00:00Z", fakeout: "HIGH", plan: "1 position only", move: "Gold 300+ / Indices 100–200" },
  { date: "2026-09-16", time: "14:30", event: "FOMC Press Conference", datetime: "2026-09-16T18:30:00Z", fakeout: "HIGH", plan: "1 position only", move: "Volatile continuation" },
  { date: "2026-09-17", time: "07:00", event: "BoE Rate Decision", datetime: "2026-09-17T11:00:00Z", fakeout: "MEDIUM", plan: "Controlled size", move: "60–120 pips GBP" },
  { date: "2026-09-30", time: "08:30", event: "GDP + PCE", datetime: "2026-09-30T12:30:00Z", fakeout: "MEDIUM", plan: "Controlled size", move: "50–120 pts" }
];

function getUpcomingEvents() {
  const now = Date.now();
  return ALL_EVENTS.filter(function (e) { return new Date(e.datetime).getTime() > now; });
}

function getNextEvent() {
  var upcoming = getUpcomingEvents();
  return upcoming.length > 0 ? upcoming[0] : null;
}

const DAILY_SIGNALS = [
  { symbol: "XAUUSD", name: "Gold", direction: "BUY", entry: "4340 – 4355", tp: "4420 · 4485 · 4560", partial: "40% @ 4420 · 30% @ 4485 · runner", sl: "4285 – 4295", score: 76, reason: "Constructive structure. Higher lows intact. Risk under swing low is appropriate." },
  { symbol: "NAS100", name: "Nasdaq 100", direction: "SELL", entry: "29450 – 29550 rejection", tp: "29180 · 28920 · 28600", partial: "50% @ TP1 · trail remainder", sl: "29680 – 29750", score: 71, reason: "Extended into resistance. Mean-reversion favoured short-term." },
  { symbol: "GER30", name: "DAX", direction: "BUY", entry: "25400 – 25480 support", tp: "25720 · 25900 · 26150", partial: "Scale 40% / 30%", sl: "25280 – 25320", score: 68, reason: "Higher-timeframe bias remains constructive. Prefer longs on pullback." },
  { symbol: "BTCUSD", name: "Bitcoin", direction: "BUY", entry: "Above 77200 – 77500 hold", tp: "79200 · 81500 · 84500", partial: "Partials at each level", sl: "75800 – 76100", score: 73, reason: "Momentum attempting to return. Clean hold above range supports upside." },
  { symbol: "US30", name: "Dow Jones", direction: "SELL", entry: "52800 – 52950 rejection", tp: "52350 · 52000 · 51550", partial: "50% @ TP1 · trail", sl: "53100 – 53200", score: 66, reason: "Overextended into resistance. Short-term pullback setup." }
];

function renderEventMode() {
  var next = getNextEvent();
  if (!next) {
    document.getElementById("event-title").textContent = "No upcoming high-impact events";
    return;
  }
  document.getElementById("event-title").textContent = next.event;
  document.getElementById("event-time").textContent = next.date + " · " + next.time + " ET";
  document.getElementById("event-fakeout").textContent = next.fakeout;
  document.getElementById("event-move").textContent = next.move;
  if (next.fakeout === "HIGH") {
    document.getElementById("event-plan").innerHTML = 'Start with <span class="text-accent">1 position only</span>';
    document.getElementById("event-plan-text").textContent = "High probability of opposite spike. Place one position at the start. Add size only after the extreme is rejected and direction confirms.";
  } else {
    document.getElementById("event-plan").textContent = "Controlled / Full size allowed";
    document.getElementById("event-plan-text").textContent = "Lower opposite-spike probability. Size can be increased if direction confirms cleanly.";
  }
  var biasEl = document.getElementById("event-bias");
  if (next.event.indexOf("FOMC") !== -1) {
    biasEl.innerHTML = '<span class="sell">WATCH GOLD & INDICES</span>';
  } else {
    biasEl.textContent = "PREPARE";
  }
}

function renderDailySignals() {
  var container = document.getElementById("daily-signals");
  container.innerHTML = DAILY_SIGNALS.map(function (s, i) {
    var dirClass = s.direction === "BUY" ? "buy" : "sell";
    return (
      '<div class="panel rounded-lg p-5" id="signal-card-' + i + '">' +
        '<div class="flex items-start justify-between mb-4">' +
          "<div><div class=\"font-bold\">" + s.symbol + "</div><div class=\"text-xs text-muted\">" + s.name + "</div></div>" +
          '<div class="flex items-center gap-3">' +
            '<span class="text-sm font-semibold ' + dirClass + '">' + s.direction + "</span>" +
            '<span class="text-sm mono text-muted">' + s.score + "</span>" +
          "</div></div>" +
        '<div class="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm mb-4">' +
          "<div><span class=\"text-muted text-xs\">Entry</span><div class=\"mono\">" + s.entry + "</div></div>" +
          "<div><span class=\"text-muted text-xs\">Stop</span><div class=\"mono\">" + s.sl + "</div></div>" +
          "<div class=\"sm:col-span-2\"><span class=\"text-muted text-xs\">Targets</span><div class=\"mono\">" + s.tp + "</div></div>" +
          "<div class=\"sm:col-span-2\"><span class=\"text-muted text-xs\">Partial</span><div>" + s.partial + "</div></div>" +
        "</div>" +
        '<div class="border-t border-border pt-3 mb-3">' +
          '<div class="text-[10px] uppercase text-muted mb-1">Reason</div>' +
          '<p class="text-sm text-muted leading-relaxed">' + s.reason + "</p>" +
        "</div>" +
        '<div class="border border-border rounded-md p-3 bg-black/30">' +
          '<div class="flex items-center justify-between gap-2 mb-2">' +
            '<div class="text-[10px] uppercase tracking-wider text-muted">Gemini</div>' +
            '<button type="button" class="btn-ai-signal px-3 py-1 text-xs font-medium border border-border rounded hover:bg-white/5" data-index="' + i + '">Analyse Signal</button>' +
          "</div>" +
          '<pre class="ai-signal-result text-sm text-muted whitespace-pre-wrap font-sans min-h-[1.25rem]" id="ai-signal-' + i + '">Tap Analyse Signal for Gemini reasoning.</pre>' +
        "</div>" +
      "</div>"
    );
  }).join("");

  var buttons = container.querySelectorAll(".btn-ai-signal");
  for (var b = 0; b < buttons.length; b++) {
    buttons[b].addEventListener("click", function (ev) {
      var idx = parseInt(ev.currentTarget.getAttribute("data-index"), 10);
      runGeminiSignalAnalysis(idx);
    });
  }
}

function renderCalendar() {
  var body = document.getElementById("calendar-body");
  var upcoming = getUpcomingEvents();
  if (upcoming.length === 0) {
    body.innerHTML = '<tr><td colspan="5" class="px-4 py-6 text-center text-muted">No upcoming events</td></tr>';
    return;
  }
  body.innerHTML = upcoming.map(function (e) {
    var fc = e.fakeout === "HIGH" ? "high" : "text-blue-400";
    return (
      '<tr class="hover:bg-white/[0.02]">' +
        '<td class="px-4 py-3 mono text-muted whitespace-nowrap">' + e.date + "<br><span class=\"text-xs\">" + e.time + " ET</span></td>" +
        '<td class="px-4 py-3 font-medium">' + e.event + "</td>" +
        '<td class="px-4 py-3 ' + fc + '">' + e.fakeout + "</td>" +
        '<td class="px-4 py-3">' + e.plan + "</td>" +
        '<td class="px-4 py-3 text-accent text-xs">' + e.move + "</td>" +
      "</tr>"
    );
  }).join("");
}

function updateActionAlert() {
  var day = new Date().getDay();
  var alertEl = document.getElementById("action-alert");
  var detailEl = document.getElementById("action-detail");
  var gapBias = document.getElementById("gap-bias");
  var gapNote = document.getElementById("gap-note");
  if (day === 5) {
    alertEl.textContent = "Friday Close — Gap window open";
    detailEl.textContent = "Watch Gold & indices in the final 15 minutes";
    gapBias.textContent = "Active";
    gapNote.textContent = "Enter with the daily bias before the close.";
  } else if (day === 0 || day === 6) {
    alertEl.textContent = "Weekend — Gap positions held";
    detailEl.textContent = "Market closed. Gap resolves at Monday open";
    gapBias.textContent = "Waiting for Monday";
    gapNote.textContent = "Positions entered Friday are working the gap.";
  } else {
    alertEl.textContent = "Monitoring markets";
    detailEl.textContent = "No urgent action required";
    gapBias.textContent = "Inactive";
    gapNote.textContent = "Activates on Friday close.";
  }
}

function updateCountdown() {
  var el = document.getElementById("countdown");
  var next = getNextEvent();
  if (!next) { el.textContent = "—"; return; }
  var diff = new Date(next.datetime).getTime() - Date.now();
  if (diff <= 0) {
    el.textContent = "RELEASED";
    renderEventMode();
    renderCalendar();
    return;
  }
  var h = Math.floor(diff / 3600000);
  var m = Math.floor((diff % 3600000) / 60000);
  var s = Math.floor((diff % 60000) / 1000);
  el.textContent = (h < 10 ? "0" : "") + h + "h " + (m < 10 ? "0" : "") + m + "m " + (s < 10 ? "0" : "") + s + "s";
}

function updateClock() {
  var el = document.getElementById("live-clock");
  if (el) el.textContent = new Date().toLocaleTimeString("en-GB", { hour12: false }) + " SAST";
}

async function callGemini(payload) {
  var apiUrl = window.location.origin + "/api/ai";
  var r = await fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  var text = await r.text();
  var data = null;
  try { data = JSON.parse(text); } catch (e) {
    throw new Error("Server returned non-JSON (" + r.status + ")");
  }
  if (!r.ok) throw new Error((data && (data.message || data.error)) || ("Gemini failed (" + r.status + ")"));
  return (data && data.reply) || "No response.";
}

async function runGeminiEventAnalysis() {
  var resultEl = document.getElementById("ai-event-result");
  var btn = document.getElementById("btn-ai-event");
  if (!resultEl) return;
  var next = getNextEvent();
  if (!next) {
    resultEl.textContent = "No upcoming high-impact event to analyse.";
    return;
  }
  resultEl.textContent = "Running Gemini analysis…";
  if (btn) btn.disabled = true;
  try {
    var reply = await callGemini({
      task: "event_analysis",
      context: { event: next.event, time: next.date + " " + next.time + " ET" }
    });
    resultEl.textContent = reply;
  } catch (e) {
    resultEl.textContent = e.message || "Request failed";
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runGeminiSignalAnalysis(index) {
  var s = DAILY_SIGNALS[index];
  var resultEl = document.getElementById("ai-signal-" + index);
  var btn = document.querySelector('.btn-ai-signal[data-index="' + index + '"]');
  if (!s || !resultEl) return;
  resultEl.textContent = "Running Gemini analysis…";
  if (btn) btn.disabled = true;
  try {
    var reply = await callGemini({
      task: "signal_reason",
      context: {
        symbol: s.symbol,
        direction: s.direction,
        entry: s.entry,
        sl: s.sl,
        score: s.score
      }
    });
    resultEl.textContent = reply;
  } catch (e) {
    resultEl.textContent = e.message || "Request failed";
  } finally {
    if (btn) btn.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", function () {
  renderEventMode();
  renderDailySignals();
  renderCalendar();
  updateActionAlert();
  updateCountdown();
  updateClock();
  setInterval(updateCountdown, 1000);
  setInterval(updateClock, 1000);
  setInterval(updateActionAlert, 60000);
  var btn = document.getElementById("btn-ai-event");
  if (btn) btn.addEventListener("click", runGeminiEventAnalysis);
});
