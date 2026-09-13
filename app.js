/**
 * ApexEdge Decision System
 * Built by Rinoko Blessing Makaringe
 *
 * Event Mode  → Fakeout risk decides position size (1 vs Full)
 * Daily Mode  → Structured signals: Direction, TP, Partial, SL, Score, Reason
 *
 * API KEYS (replace text inside quotes only)
 */
const API_KEYS = {
  ECONOMIC_CALENDAR: "YOUR_ECONOMIC_CALENDAR_API_KEY_HERE",
  PRICE_DATA: "YOUR_PRICE_DATA_API_KEY_HERE",
  AI_LAYER: "YOUR_AI_API_KEY_HERE"          // Future real AI
};

// ===================== EVENT MODE =====================
const CURRENT_EVENT = {
  datetime: "2026-09-11T12:30:00Z"
};

const CALENDAR = [
  { date: "2026-09-11", time: "08:30", event: "CPI", fakeout: "HIGH", plan: "1 position only", move: "Gold 400+ pips" },
  { date: "2026-09-11", time: "08:30", event: "Core CPI", fakeout: "HIGH", plan: "1 position only", move: "70–140 pips" },
  { date: "2026-09-16", time: "08:30", event: "Retail Sales", fakeout: "MEDIUM", plan: "Controlled size", move: "50–100 pips" },
  { date: "2026-09-16", time: "14:00", event: "FOMC Rate Decision", fakeout: "HIGH", plan: "1 position only", move: "Gold 300+ / 100–200 pips" },
  { date: "2026-09-16", time: "14:30", event: "FOMC Press Conference", fakeout: "HIGH", plan: "1 position only", move: "Volatile" },
  { date: "2026-09-17", time: "07:00", event: "BoE Rate Decision", fakeout: "MEDIUM", plan: "Controlled size", move: "60–120 pips" },
  { date: "2026-09-30", time: "08:30", event: "GDP + PCE", fakeout: "MEDIUM", plan: "Controlled size", move: "50–120 pips" }
];

// ===================== DAILY SIGNALS =====================
// Format exactly as requested: Direction · TP · Partial · SL · Score · Reason
const DAILY_SIGNALS = [
  {
    symbol: "XAUUSD",
    name: "Gold",
    direction: "BUY",
    entry: "Market / limit near structure",
    tp: "TP1: +180 pips | TP2: +320 pips | TP3: +500 pips",
    partial: "Take 40% at TP1, 30% at TP2, runner at TP3",
    sl: "Below recent swing low (−90 to −120 pips)",
    score: 78,
    reason: "Bullish structure holding. Higher lows intact. Momentum favours upside continuation on the current session."
  },
  {
    symbol: "NAS100",
    name: "Nasdaq 100",
    direction: "SELL",
    entry: "On rejection of resistance zone",
    tp: "TP1: −80 pts | TP2: −150 pts | TP3: −240 pts",
    partial: "Take 50% at TP1, move SL to break-even, runner to TP3",
    sl: "Above resistance (+60 to +80 pts)",
    score: 72,
    reason: "Clear rejection from key resistance. Short-term bearish pressure after recent extension."
  },
  {
    symbol: "GER30",
    name: "DAX / GER30",
    direction: "BUY",
    entry: "Pullback to support",
    tp: "TP1: +90 pts | TP2: +160 pts | TP3: +250 pts",
    partial: "Scale out 40% at TP1, 30% at TP2",
    sl: "Below support (−70 pts)",
    score: 69,
    reason: "Higher timeframe bias still constructive. Looking for long on pullback into demand."
  },
  {
    symbol: "BTCUSD",
    name: "Bitcoin",
    direction: "BUY",
    entry: "Above short-term breakout level",
    tp: "TP1: +1.2% | TP2: +2.4% | TP3: +4%",
    partial: "Take partials at each TP, leave small runner",
    sl: "Below breakout structure (−0.9%)",
    score: 74,
    reason: "Bullish momentum returning. Clean break and hold above recent range high."
  },
  {
    symbol: "US30",
    name: "Dow Jones",
    direction: "SELL",
    entry: "Rejection of session high / resistance",
    tp: "TP1: −70 pts | TP2: −140 pts | TP3: −220 pts",
    partial: "50% at TP1, move stop, trail the rest",
    sl: "Above high (+55 pts)",
    score: 67,
    reason: "Overextended into resistance. Short-term mean-reversion setup favoured."
  }
];

// ===================== RENDER =====================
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
            <div class="text-gray-200 mt-0.5">${s.entry}</div>
          </div>
          <div>
            <span class="text-gray-500">Stop Loss</span>
            <div class="text-gray-200 mt-0.5">${s.sl}</div>
          </div>
          <div class="sm:col-span-2">
            <span class="text-gray-500">Take Profit</span>
            <div class="text-gray-200 mt-0.5">${s.tp}</div>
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

  body.innerHTML = CALENDAR.map(e => {
    const fakeoutClass = e.fakeout === "HIGH" ? "text-amber-400" : e.fakeout === "MEDIUM" ? "text-blue-400" : "text-emerald-400";
    const planClass = e.fakeout === "HIGH" ? "text-amber-400" : "text-emerald-400";

    return `
      <tr class="hover:bg-apex-850/40">
        <td class="px-5 py-3.5 mono text-gray-300 whitespace-nowrap">
          ${e.date}<br><span class="text-xs text-gray-500">${e.time} ET</span>
        </td>
        <td class="px-5 py-3.5 font-medium">${e.event}</td>
        <td class="px-5 py-3.5 font-semibold ${fakeoutClass}">${e.fakeout}</td>
        <td class="px-5 py-3.5 font-semibold ${planClass}">${e.plan}</td>
        <td class="px-5 py-3.5 text-apex-accent text-xs">${e.move}</td>
      </tr>
    `;
  }).join("");
}

function updateCountdown() {
  const el = document.getElementById("countdown");
  if (!el) return;
  const target = new Date(CURRENT_EVENT.datetime).getTime();
  const diff = target - Date.now();
  if (diff <= 0) {
    el.textContent = "RELEASED";
    el.classList.add("text-apex-accent");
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
  renderDailySignals();
  renderCalendar();
  updateCountdown();
  updateClock();
  setInterval(updateCountdown, 1000);
  setInterval(updateClock, 1000);
});
