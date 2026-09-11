/**
 * ApexEdge Decision System v2.1
 * Built by Rinoko Blessing Makaringe
 *
 * Core Philosophy:
 * - HIGH Fakeout Risk  → Start with 1 position only
 * - LOW / MEDIUM       → Controlled or full size allowed
 */

// ====================== CURRENT DECISION (curated) ======================
const CURRENT_DECISION = {
  event: "Consumer Price Index (CPI)",
  datetime: "2026-09-11T12:30:00Z", // 08:30 ET
  bias: "SELL",
  instrument: "XAUUSD",
  fakeoutRisk: "HIGH",
  entryTiming: "30–60 seconds before",
  expectedMove: "400+ pips",
  positionPlan: "Start with 1 position only",
  reason: "High probability of opposite spike first. Place only one position at the open. Add more when price rejects the extreme and turns in the real direction."
};

// ====================== SIGNALS ======================
const SIGNALS = [
  {
    symbol: "XAUUSD",
    name: "Gold",
    bias: "SELL",
    fakeout: "HIGH",
    plan: "1 position only",
    move: "400+ pips",
    note: "Opposite spike likely first. Start small, then scale in on reversal.",
    tdSymbol: "XAU/USD"
  },
  {
    symbol: "EURUSD",
    name: "Euro / USD",
    bias: "SELL",
    fakeout: "HIGH",
    plan: "1 position only",
    move: "80–150 pips",
    note: "High chance of initial long squeeze. One position first.",
    tdSymbol: "EUR/USD"
  },
  {
    symbol: "GBPUSD",
    name: "Cable",
    bias: "SELL",
    fakeout: "HIGH",
    plan: "1 position only",
    move: "80–140 pips",
    note: "Same behaviour as EURUSD. Start with one.",
    tdSymbol: "GBP/USD"
  },
  {
    symbol: "USDJPY",
    name: "USD / Yen",
    bias: "BUY",
    fakeout: "MEDIUM",
    plan: "Controlled size",
    move: "70–130 pips",
    note: "Medium fakeout risk. Can be more aggressive than gold.",
    tdSymbol: "USD/JPY"
  },
  {
    symbol: "DXY",
    name: "Dollar Index",
    bias: "BUY",
    fakeout: "MEDIUM",
    plan: "Controlled size",
    move: "0.5–1.2%",
    note: "Supports the USD bullish view.",
    tdSymbol: "DXY"
  },
  {
    symbol: "NAS100",
    name: "Nasdaq",
    bias: "SELL",
    fakeout: "HIGH",
    plan: "1 position only",
    move: "1–2.5%",
    note: "Risk-off reaction often starts with a trap.",
    tdSymbol: "NDX"
  }
];

// Fallback curated calendar (used if live feed fails)
const FALLBACK_CALENDAR = [
  { date: "2026-09-11", time: "08:30", event: "CPI", fakeout: "HIGH", plan: "1 position only", move: "Gold 400+ pips" },
  { date: "2026-09-11", time: "08:30", event: "Core CPI", fakeout: "HIGH", plan: "1 position only", move: "70–140 pips" },
  { date: "2026-09-16", time: "08:30", event: "Retail Sales", fakeout: "MEDIUM", plan: "Controlled size", move: "50–100 pips" },
  { date: "2026-09-16", time: "14:00", event: "FOMC Rate Decision", fakeout: "HIGH", plan: "1 position only", move: "Gold 300+ / 100–200 pips" },
  { date: "2026-09-16", time: "14:30", event: "FOMC Press Conference", fakeout: "HIGH", plan: "1 position only", move: "Volatile" },
  { date: "2026-09-17", time: "07:00", event: "BoE Rate Decision", fakeout: "MEDIUM", plan: "Controlled size", move: "60–120 pips" },
  { date: "2026-09-30", time: "08:30", event: "GDP + PCE", fakeout: "MEDIUM", plan: "Controlled size", move: "50–120 pips" }
];

// ====================== LIVE PRICES ======================
async function fetchPrice(symbol) {
  try {
    const res = await fetch(`/api/price?symbol=${encodeURIComponent(symbol)}`);
    if (!res.ok) throw new Error('Failed');
    return await res.json();
  } catch (e) {
    console.warn('Price fetch failed for', symbol, e);
    return null;
  }
}

async function loadLivePrices() {
  const priceEls = document.querySelectorAll('[data-price-symbol]');
  for (const el of priceEls) {
    const symbol = el.dataset.priceSymbol;
    const data = await fetchPrice(symbol);
    if (data && data.price) {
      const price = parseFloat(data.price);
      const change = parseFloat(data.percent_change || 0);
      const digits = (symbol.includes('JPY') || symbol.includes('XAU')) ? 2 : 5;
      el.innerHTML = `
        <div class="font-mono text-sm">${price.toFixed(symbol.includes('XAU') ? 2 : (symbol.includes('JPY') ? 3 : 5))}</div>
        <div class="text-xs ${change >= 0 ? 'text-emerald-400' : 'text-rose-400'}">
          ${change >= 0 ? '+' : ''}${change.toFixed(2)}%
        </div>
      `;
    } else {
      el.innerHTML = `<div class="text-xs text-gray-500">—</div>`;
    }
  }
}

// ====================== LIVE CALENDAR ======================
async function loadLiveCalendar() {
  const body = document.getElementById("calendar-body");
  if (!body) return;

  try {
    const res = await fetch('/api/calendar');
    if (!res.ok) throw new Error('calendar failed');
    const data = await res.json();
    const events = data.events || [];

    if (events.length === 0) {
      renderFallbackCalendar();
      return;
    }

    body.innerHTML = events.slice(0, 25).map(e => {
      const d = new Date(e.time);
      const dateStr = d.toLocaleDateString('en-CA'); // YYYY-MM-DD
      const timeStr = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';
      const imp = (e.importance || 'HIGH').toUpperCase();
      const fakeoutClass = imp === 'HIGH' ? 'text-amber-400' : 'text-emerald-400';
      const plan = imp === 'HIGH' ? '1 position only' : 'Controlled size';
      const planClass = imp === 'HIGH' ? 'text-amber-400' : 'text-emerald-400';

      let actualInfo = '';
      if (e.actual != null) actualInfo = `A:${e.actual}`;
      else if (e.forecast != null) actualInfo = `F:${e.forecast}`;

      return `
        <tr class="hover:bg-apex-850/40">
          <td class="px-5 py-3.5 mono text-gray-300 whitespace-nowrap">
            ${dateStr}<br><span class="text-xs text-gray-500">${timeStr}</span>
          </td>
          <td class="px-5 py-3.5 font-medium">
            <span class="text-xs text-gray-500 mr-1">${e.currency || e.country}</span>
            ${e.name}
          </td>
          <td class="px-5 py-3.5 font-semibold ${fakeoutClass}">${imp}</td>
          <td class="px-5 py-3.5 font-semibold ${planClass}">${plan}</td>
          <td class="px-5 py-3.5 text-apex-accent text-xs">${actualInfo || '—'}</td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.warn('Live calendar failed, using fallback', err);
    renderFallbackCalendar();
  }
}

function renderFallbackCalendar() {
  const body = document.getElementById("calendar-body");
  if (!body) return;
  body.innerHTML = FALLBACK_CALENDAR.map(e => {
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

// ====================== RENDER SIGNALS ======================
function renderSignals() {
  const grid = document.getElementById("signal-grid");
  if (!grid) return;

  grid.innerHTML = SIGNALS.map(s => {
    const biasClass = s.bias === "BUY" ? "badge-buy" : "badge-sell";
    const fakeoutClass = s.fakeout === "HIGH" ? "badge-high" : (s.fakeout === "MEDIUM" ? "badge-medium" : "badge-low");
    const planColor = s.fakeout === "HIGH" ? "text-amber-400" : "text-emerald-400";

    return `
      <div class="bg-apex-900 border border-apex-700 rounded-xl p-5 card">
        <div class="flex items-start justify-between mb-3">
          <div>
            <div class="font-bold text-lg">${s.symbol}</div>
            <div class="text-xs text-gray-500">${s.name}</div>
          </div>
          <div class="text-right">
            <span class="px-2.5 py-1 rounded text-xs font-bold ${biasClass}">${s.bias}</span>
            <div class="mt-2" data-price-symbol="${s.tdSymbol || s.symbol}">
              <div class="text-xs text-gray-500">loading...</div>
            </div>
          </div>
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

// ====================== COUNTDOWN & STATUS ======================
function updateCountdown() {
  const el = document.getElementById("countdown");
  const statusEl = document.getElementById("event-status");
  if (!el) return;

  const target = new Date(CURRENT_DECISION.datetime).getTime();
  const now = Date.now();
  const diff = target - now;

  if (diff <= 0 && diff > -3600000) {
    el.textContent = "LIVE / RELEASED";
    el.classList.add("text-apex-accent");
    if (statusEl) {
      statusEl.textContent = "Event is live or just released";
      statusEl.className = "text-xs text-apex-accent font-medium";
    }
    return;
  }

  if (diff <= -3600000) {
    el.textContent = "RELEASED";
    el.classList.add("text-gray-400");
    if (statusEl) {
      statusEl.textContent = "Event completed — review reaction";
      statusEl.className = "text-xs text-gray-500";
    }
    return;
  }

  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  el.textContent = `${String(h).padStart(2,"0")}h ${String(m).padStart(2,"0")}m ${String(s).padStart(2,"0")}s`;
  el.classList.remove("text-apex-accent", "text-gray-400");

  if (statusEl) {
    if (diff < 900000) {
      statusEl.textContent = "Entry window approaching";
      statusEl.className = "text-xs text-amber-400 font-medium";
    } else {
      statusEl.textContent = "Upcoming";
      statusEl.className = "text-xs text-gray-500";
    }
  }
}

function updateClock() {
  const el = document.getElementById("live-clock");
  if (el) el.textContent = new Date().toLocaleTimeString("en-GB", { hour12: false }) + " SAST";
}

// ====================== RISK CALCULATOR ======================
function calculateRisk() {
  const balance = parseFloat(document.getElementById("account-balance")?.value) || 0;
  const riskPercent = parseFloat(document.getElementById("risk-percent")?.value) || 1;
  const stopPips = parseFloat(document.getElementById("stop-pips")?.value) || 50;
  const pipValue = parseFloat(document.getElementById("pip-value")?.value) || 1;

  const riskAmount = balance * (riskPercent / 100);
  const lots = stopPips > 0 ? (riskAmount / (stopPips * pipValue)) : 0;

  const resultEl = document.getElementById("risk-result");
  if (resultEl) {
    resultEl.innerHTML = `
      <div class="grid grid-cols-2 gap-3 text-sm">
        <div>
          <div class="text-gray-500 text-xs">Risk Amount</div>
          <div class="font-bold text-lg">$${riskAmount.toFixed(2)}</div>
        </div>
        <div>
          <div class="text-gray-500 text-xs">Suggested Lots</div>
          <div class="font-bold text-lg text-apex-accent">${lots.toFixed(2)}</div>
        </div>
      </div>
      <p class="text-xs text-gray-500 mt-3">When Fakeout = HIGH → use only 1 position of this size first.</p>
    `;
  }
}

// ====================== INIT ======================
document.addEventListener("DOMContentLoaded", () => {
  renderSignals();
  loadLiveCalendar();
  updateCountdown();
  updateClock();
  loadLivePrices();

  setInterval(loadLivePrices, 45000);
  setInterval(loadLiveCalendar, 120000); // refresh calendar every 2 min
  setInterval(updateCountdown, 1000);
  setInterval(updateClock, 1000);

  ["account-balance", "risk-percent", "stop-pips", "pip-value"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", calculateRisk);
  });
  calculateRisk();
});
