/**
 * ApexEdge Decision System
 * Built by Rinoko Blessing Makaringe
 *
 * This system is built around your exact style:
 * - High fakeout risk  → Start with 1 position only
 * - Low fakeout risk   → Full size / multiple positions
 */

const API_KEYS = {
  ECONOMIC_CALENDAR: "281809d45350021ff787901efc84adbd",
  PRICE_DATA: "b5d30d0a077e47d09a5f1c85aa04ad4c"
};

// Current decision for the next event
const CURRENT_DECISION = {
  event: "Consumer Price Index (CPI)",
  datetime: "2026-09-11T12:30:00Z",
  bias: "SELL",
  instrument: "XAUUSD",
  fakeoutRisk: "HIGH",
  entryTiming: "30–60 seconds before",
  expectedMove: "400+ pips",
  positionPlan: "Start with 1 position only",
  reason: "High probability of opposite spike first. Place only one position at the open. Add more when price rejects the extreme and turns in the real direction."
};

const SIGNALS = [
  {
    symbol: "XAUUSD",
    name: "Gold",
    bias: "SELL",
    fakeout: "HIGH",
    plan: "1 position only",
    move: "400+ pips",
    note: "Opposite spike likely first. Start small, then scale in on reversal."
  },
  {
    symbol: "EURUSD",
    name: "Euro / USD",
    bias: "SELL",
    fakeout: "HIGH",
    plan: "1 position only",
    move: "80–150 pips",
    note: "High chance of initial long squeeze. One position first."
  },
  {
    symbol: "GBPUSD",
    name: "Cable",
    bias: "SELL",
    fakeout: "HIGH",
    plan: "1 position only",
    move: "80–140 pips",
    note: "Same behaviour as EURUSD. Start with one."
  },
  {
    symbol: "USDJPY",
    name: "USD / Yen",
    bias: "BUY",
    fakeout: "MEDIUM",
    plan: "Controlled size",
    move: "70–130 pips",
    note: "Medium fakeout risk. Can be more aggressive than gold."
  },
  {
    symbol: "DXY",
    name: "Dollar Index",
    bias: "BUY",
    fakeout: "MEDIUM",
    plan: "Controlled size",
    move: "0.5–1.2%",
    note: "Supports the USD bullish view."
  },
  {
    symbol: "NAS100",
    name: "Nasdaq",
    bias: "SELL",
    fakeout: "HIGH",
    plan: "1 position only",
    move: "1–2.5%",
    note: "Risk-off reaction often starts with a trap."
  }
];

const CALENDAR = [
  { date: "2026-09-11", time: "08:30", event: "CPI", fakeout: "HIGH", plan: "1 position only", move: "Gold 400+ pips" },
  { date: "2026-09-11", time: "08:30", event: "Core CPI", fakeout: "HIGH", plan: "1 position only", move: "70–140 pips" },
  { date: "2026-09-16", time: "08:30", event: "Retail Sales", fakeout: "MEDIUM", plan: "Controlled size", move: "50–100 pips" },
  { date: "2026-09-16", time: "14:00", event: "FOMC Rate Decision", fakeout: "HIGH", plan: "1 position only", move: "Gold 300+ / 100–200 pips" },
  { date: "2026-09-16", time: "14:30", event: "FOMC Press Conference", fakeout: "HIGH", plan: "1 position only", move: "Volatile" },
  { date: "2026-09-17", time: "07:00", event: "BoE Rate Decision", fakeout: "MEDIUM", plan: "Controlled size", move: "60–120 pips" },
  { date: "2026-09-30", time: "08:30", event: "GDP + PCE", fakeout: "MEDIUM", plan: "Controlled size", move: "50–120 pips" }
];

function renderSignals() {
  const grid = document.getElementById("signal-grid");
  if (!grid) return;

  grid.innerHTML = SIGNALS.map(s => {
    const biasClass = s.bias === "BUY" ? "badge-buy" : "badge-sell";
    const fakeoutClass = s.fakeout === "HIGH" ? "badge-high" : "badge-low";
    const planColor = s.fakeout === "HIGH" ? "text-amber-400" : "text-emerald-400";

    return `
      <div class="bg-apex-900 border border-apex-700 rounded-xl p-5 card">
        <div class="flex items-start justify-between mb-3">
          <div>
            <div class="font-bold text-lg">${s.symbol}</div>
            <div class="text-xs text-gray-500">${s.name}</div>
          </div>
          <span class="px-2.5 py-1 rounded text-xs font-bold ${biasClass}">${s.bias}</span>
        </div>
        <div class="space-y-2 text-xs mb-4">
          <div class="flex justify-between">
            <span class="text-gray-500">Fakeout Risk</span>
            <span class="px-2 py-0.5 rounded text-[11px] font-bold ${fakeoutClass}">${s.fakeout}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-500">Position Plan</span>
            <span class="font-semibold ${planColor}">${s.plan}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-500">Potential Move</span>
            <span class="font-medium text-apex-accent">${s.move}</span>
          </div>
        </div>
        <p class="text-xs text-gray-400 border-t border-apex-700 pt-3">${s.note}</p>
      </div>
    `;
  }).join("");
}

function renderCalendar() {
  const body = document.getElementById("calendar-body");
  if (!body) return;

  body.innerHTML = CALENDAR.map(e => {
    const fakeoutClass = e.fakeout === "HIGH" ? "text-amber-400" : "text-emerald-400";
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
  const target = new Date(CURRENT_DECISION.datetime).getTime();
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
  renderSignals();
  renderCalendar();
  updateCountdown();
  updateClock();
  setInterval(updateCountdown, 1000);
  setInterval(updateClock, 1000);
});
