/**
 * ApexEdge Decision System
 * Built by Rinoko Blessing Makaringe
 *
 * Event Mode  → Fakeout risk decides position size (1 vs Full)
 * Daily Mode  → Structured signals in PRICE levels
 * Gap Mode    → Friday close → Monday open strategy
 *
 * API KEYS (replace text inside quotes only)
 */
const API_KEYS = {
  ECONOMIC_CALENDAR: "YOUR_ECONOMIC_CALENDAR_API_KEY_HERE",
  PRICE_DATA: "YOUR_PRICE_DATA_API_KEY_HERE",
  AI_LAYER: "YOUR_AI_API_KEY_HERE"          // Real AI connection point
};

// ===================== EVENT MODE =====================
const ALL_EVENTS = [
  { date: "2026-09-16", time: "08:30", event: "Retail Sales", datetime: "2026-09-16T12:30:00Z", fakeout: "MEDIUM", plan: "Controlled size", move: "50–100 points on indices" },
  { date: "2026-09-16", time: "14:00", event: "FOMC Rate Decision", datetime: "2026-09-16T18:00:00Z", fakeout: "HIGH", plan: "1 position only", move: "Gold 300+ / Indices 100–200 pts" },
  { date: "2026-09-16", time: "14:30", event: "FOMC Press Conference", datetime: "2026-09-16T18:30:00Z", fakeout: "HIGH", plan: "1 position only", move: "Volatile continuation" },
  { date: "2026-09-17", time: "07:00", event: "BoE Rate Decision", datetime: "2026-09-17T11:00:00Z", fakeout: "MEDIUM", plan: "Controlled size", move: "60–120 pips GBP pairs" },
  { date: "2026-09-30", time: "08:30", event: "GDP + PCE", datetime: "2026-09-30T12:30:00Z", fakeout: "MEDIUM", plan: "Controlled size", move: "50–120 points" }
];

function getUpcomingEvents() {
  const now = Date.now();
  return ALL_EVENTS.filter(e => new Date(e.datetime).getTime() > now);
}

function getNextEvent() {
  const upcoming = getUpcomingEvents();
  return upcoming.length > 0 ? upcoming[0] : null;
}

// ===================== DAILY SIGNALS (PRICE levels) =====================
const DAILY_SIGNALS = [
  {
    symbol: "XAUUSD",
    name: "Gold",
    direction: "BUY",
    entry: "Near 4340 – 4355",
    tp: "TP1: 4420 | TP2: 4485 | TP3: 4560",
    partial: "Take 40% at 4420, 30% at 4485, runner to 4560",
    sl: "4285 – 4295 (≈60 points – structure based)",
    score: 76,
    reason: "Gold holding constructive structure. Higher lows intact. 60-point SL under swing low is healthy risk on H1."
  },
  {
    symbol: "NAS100",
    name: "Nasdaq 100",
    direction: "SELL",
    entry: "Rejection from 29450 – 29550 zone",
    tp: "TP1: 29180 | TP2: 28920 | TP3: 28600",
    partial: "50% at TP1, move SL to break-even, runner to TP3",
    sl: "29680 – 29750",
    score: 71,
    reason: "Extended into resistance. Short-term mean-reversion favoured."
  },
  {
    symbol: "GER30",
    name: "DAX / GER30",
    direction: "BUY",
    entry: "Pullback into 25400 – 25480 support",
    tp: "TP1: 25720 | TP2: 25900 | TP3: 26150",
    partial: "Scale 40% at TP1, 30% at TP2",
    sl: "25280 – 25320",
    score: 68,
    reason: "Higher timeframe bias still constructive. Prefer longs on pullback."
  },
  {
    symbol: "BTCUSD",
    name: "Bitcoin",
    direction: "BUY",
    entry: "Above 77200 – 77500 breakout hold",
    tp: "TP1: 79200 | TP2: 81500 | TP3: 84500",
    partial: "Partials at each TP, leave small runner",
    sl: "75800 – 76100",
    score: 73,
    reason: "Bullish momentum attempting to return. Clean hold above range supports upside."
  },
  {
    symbol: "US30",
    name: "Dow Jones",
    direction: "SELL",
    entry: "Rejection of 52800 – 52950",
    tp: "TP1: 52350 | TP2: 52000 | TP3: 51550",
    partial: "50% at TP1, trail the rest",
    sl: "53100 – 53200",
    score: 66,
    reason: "Overextended into resistance. Short-term pullback setup favoured."
  }
];

// ===================== RENDER =====================
function renderEventMode() {
  const next = getNextEvent();
  const titleEl = document.getElementById("event-title");
  const timeEl = document.getElementById("event-time");
  const biasEl = document.getElementById("event-bias");
  const fakeoutEl = document.getElementById("event-fakeout");
  const planEl = document.getElementById("event-plan");
  const planTextEl = document.getElementById("event-plan-text");
  const moveEl = document.getElementById("event-move");

  if (!next) {
    if (titleEl) titleEl.textContent = "No upcoming high-impact events";
    return;
  }

  if (titleEl) titleEl.textContent = next.event;
  if (timeEl) timeEl.textContent = `${next.date} · ${next.time} ET`;
  if (fakeoutEl) {
    fakeoutEl.textContent = next.fakeout;
    fakeoutEl.className = next.fakeout === "HIGH" ? "text-xl font-bold text-amber-400" : "text-xl font-bold text-blue-400";
  }
  if (moveEl) moveEl.textContent = next.move;

  if (next.fakeout === "HIGH") {
    if (planEl) planEl.innerHTML = `Start with <span class="text-apex-accent">1 position only</span>`;
    if (planTextEl) planTextEl.textContent = "High chance of opposite spike first. Place only one position at the start. When price rejects the extreme and turns in the real direction, add more positions of your choice.";
  } else {
    if (planEl) planEl.innerHTML = `Controlled / Full size allowed`;
    if (planTextEl) planTextEl.textContent = "Lower opposite-spike probability. You can be more aggressive with size if the direction confirms.";
  }

  if (biasEl) {
    if (next.event.includes("FOMC")) {
      biasEl.innerHTML = `<div class="text-xl font-bold text-rose-400">WATCH GOLD & INDICES</div><div class="text-xs text-gray-400 mt-1">High volatility expected</div>`;
    } else {
      biasEl.innerHTML = `<div class="text-xl font-bold text-gray-300">PREPARE</div><div class="text-xs text-gray-400 mt-1">Await actual number</div>`;
    }
  }
}

function renderDailySignals() {
  const container = document.getElementById("daily-signals");
  if (!container) return;

  container.innerHTML = DAILY_SIGNALS.map(s => {
    const dirClass = s.direction === "BUY" ? "badge-buy" : "badge-sell";
    const scoreColor = s.score >= 75 ? "text-emerald-400" : s.score >= 65 ? "text-amber-400" : "text-gray-400";

    return `
      <div class="bg-apex-900 border border-apex-700 rounded-xl p-5 card">
        <div class="flex items-start justify-between mb-4">
          <div>
            <div class="font-bold text-lg">${s.symbol}</div>
            <div class="text-xs text-gray-500">${s.name}</div>
          </div>
          <div class="flex items-center gap-2">
            <span class="px-2.5 py-1 rounded text-xs font-bold ${dirClass}">${s.direction}</span>
            <span class="text-sm font-bold ${scoreColor}">${s.score}</span>
          </div>
        </div>
        <div class="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-xs mb-4">
          <div>
            <span class="text-gray-500">Entry</span>
            <div class="text-gray-200 mt-0.5 mono">${s.entry}</div>
          </div>
          <div>
            <span class="text-gray-500">Stop Loss</span>
            <div class="text-gray-200 mt-0.5 mono">${s.sl}</div>
          </div>
          <div class="sm:col-span-2">
            <span class="text-gray-500">Take Profit</span>
            <div class="text-gray-200 mt-0.5 mono">${s.tp}</div>
          </div>
          <div class="sm:col-span-2">
            <span class="text-gray-500">Partial Plan</span>
            <div class="text-gray-200 mt-0.5">${s.partial}</div>
          </div>
        </div>
        <div class="border-t border-apex-700 pt-3">
          <div class="text-[11px] text-gray-500 uppercase mb-1">Reason</div>
          <p class="text-sm text-gray-300 leading-relaxed">${s.reason}</p>
        </div>
      </div>
    `;
  }).join("");
}

function renderCalendar() {
  const body = document.getElementById("calendar-body");
  if (!body) return;
  const upcoming = getUpcomingEvents();
  if (upcoming.length === 0) {
    body.innerHTML = `<tr><td colspan="5" class="px-5 py-6 text-center text-gray-500">No upcoming high-impact events</td></tr>`;
    return;
  }
  body.innerHTML = upcoming.map(e => {
    const fakeoutClass = e.fakeout === "HIGH" ? "text-amber-400" : "text-blue-400";
    const planClass = e.fakeout === "HIGH" ? "text-amber-400" : "text-emerald-400";
    return `
      <tr class="hover:bg-apex-850/40">
        <td class="px-5 py-3.5 mono text-gray-300 whitespace-nowrap">${e.date}<br><span class="text-xs text-gray-500">${e.time} ET</span></td>
        <td class="px-5 py-3.5 font-medium">${e.event}</td>
        <td class="px-5 py-3.5 font-semibold ${fakeoutClass}">${e.fakeout}</td>
        <td class="px-5 py-3.5 font-semibold ${planClass}">${e.plan}</td>
        <td class="px-5 py-3.5 text-apex-accent text-xs">${e.move}</td>
      </tr>
    `;
  }).join("");
}

function updateActionAlert() {
  const alertEl = document.getElementById("action-alert");
  const detailEl = document.getElementById("action-detail");
  const gapBias = document.getElementById("gap-bias");
  const gapNote = document.getElementById("gap-note");

  const day = new Date().getDay();
  if (day === 5) {
    if (alertEl) alertEl.textContent = "FRIDAY CLOSE — Gap opportunity window";
    if (detailEl) detailEl.textContent = "Watch Gold & indices in the final 15 minutes before close";
    if (gapBias) gapBias.textContent = "Active Window";
    if (gapNote) gapNote.textContent = "Enter in the direction of the current daily bias a few minutes before close.";
  } else if (day === 0 || day === 6) {
    if (alertEl) alertEl.textContent = "Weekend — Positions held over gap";
    if (detailEl) detailEl.textContent = "Market closed. Gap will be revealed at Monday open";
    if (gapBias) gapBias.textContent = "Waiting for Monday open";
    if (gapNote) gapNote.textContent = "If you entered Friday, the gap is now working.";
  } else {
    if (alertEl) alertEl.textContent = "Monitoring — No urgent entry right now";
    if (detailEl) detailEl.textContent = "Check Daily Signals and wait for Event Mode setups";
    if (gapBias) gapBias.textContent = "Inactive (not Friday)";
    if (gapNote) gapNote.textContent = "Gap strategy activates on Friday close.";
  }
}

function updateCountdown() {
  const el = document.getElementById("countdown");
  if (!el) return;
  const next = getNextEvent();
  if (!next) {
    el.textContent = "—";
    return;
  }
  const target = new Date(next.datetime).getTime();
  const diff = target - Date.now();
  if (diff <= 0) {
    el.textContent = "RELEASED";
    el.classList.add("text-apex-accent");
    renderEventMode();
    renderCalendar();
    return;
  }
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  el.textContent = `${String(h).padStart(2,"0")}h ${String(m).padStart(2,"0")}m ${String(s).padStart(2,"0")}s`;
}

function updateClock() {
  const el = document.getElementById("live-clock");
  if (el) el.textContent = new Date().toLocaleTimeString("en-GB", { hour12: false }) + " SAST";
}

document.addEventListener("DOMContentLoaded", () => {
  renderEventMode();
  renderDailySignals();
  renderCalendar();
  updateActionAlert();
  updateCountdown();
  updateClock();
  setInterval(updateCountdown, 1000);
  setInterval(updateClock, 1000);
  setInterval(updateActionAlert, 60000);
});
