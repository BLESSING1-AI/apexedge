/**
 * ApexEdge Decision System v2.3
 * Built by Rinoko Blessing Makaringe
 *
 * Style: HIGH fakeout → 1 position first → wait for spike → scale when real move starts
 * Result language: FAKEOUT SPIKE / MOVE CAUGHT / EVENT KILLED
 */

const CURRENT_DECISION = {
  event: "Consumer Price Index (CPI)",
  datetime: "2026-09-11T12:30:00Z",
  bias: "SELL",
  instrument: "XAUUSD",
  tdSymbol: "XAU/USD",
  fakeoutRisk: "HIGH",
  entryTiming: "30–60 seconds before",
  expectedMove: "400+ pips",
  expectedPips: 400,
  positionPlan: "Start with 1 position only",
  reason: "High probability of opposite spike first. Place only one position at the start. When price rejects the extreme and turns in the real direction, add more.",
  // Manual session note after real trade (you closed R2000 on this setup)
  sessionNote: "Fakeout first, then the real sell leg. Move caught — session closed +R2000."
};

const SIGNALS = [
  { symbol: "XAUUSD", name: "Gold", bias: "SELL", fakeout: "HIGH", plan: "1 position only", move: "400+ pips", note: "Opposite spike likely first. Start small, then scale in on reversal.", tdSymbol: "XAU/USD" },
  { symbol: "EURUSD", name: "Euro / USD", bias: "SELL", fakeout: "HIGH", plan: "1 position only", move: "80–150 pips", note: "High chance of initial long squeeze. One position first.", tdSymbol: "EUR/USD" },
  { symbol: "GBPUSD", name: "Cable", bias: "SELL", fakeout: "HIGH", plan: "1 position only", move: "80–140 pips", note: "Same behaviour as EURUSD. Start with one.", tdSymbol: "GBP/USD" },
  { symbol: "USDJPY", name: "USD / Yen", bias: "BUY", fakeout: "MEDIUM", plan: "Controlled size", move: "70–130 pips", note: "Medium fakeout risk. Can be more aggressive than gold.", tdSymbol: "USD/JPY" }
];

const FALLBACK_CALENDAR = [
  { date: "2026-09-11", time: "08:30", event: "CPI", fakeout: "HIGH", plan: "1 position only", move: "Gold 400+ pips" },
  { date: "2026-09-11", time: "08:30", event: "Core CPI", fakeout: "HIGH", plan: "1 position only", move: "70–140 pips" },
  { date: "2026-09-16", time: "08:30", event: "Retail Sales", fakeout: "MEDIUM", plan: "Controlled size", move: "50–100 pips" },
  { date: "2026-09-16", time: "14:00", event: "FOMC Rate Decision", fakeout: "HIGH", plan: "1 position only", move: "Gold 300+ / 100–200 pips" },
  { date: "2026-09-16", time: "14:30", event: "FOMC Press Conference", fakeout: "HIGH", plan: "1 position only", move: "Volatile" },
  { date: "2026-09-17", time: "07:00", event: "BoE Rate Decision", fakeout: "MEDIUM", plan: "Controlled size", move: "60–120 pips" },
  { date: "2026-09-30", time: "08:30", event: "GDP + PCE", fakeout: "MEDIUM", plan: "Controlled size", move: "50–120 pips" }
];

let lastQuotes = {};

// ====================== LIVE PRICES (BATCHED, 4 symbols max) ======================
async function loadLivePrices() {
  const statusEl = document.getElementById("price-refresh-status");
  const symbols = SIGNALS.map(s => s.tdSymbol).join(",");

  try {
    if (statusEl) statusEl.textContent = "Prices: updating…";
    const res = await fetch(`/api/price?symbol=${encodeURIComponent(symbols)}`);
    const data = await res.json();

    if (!res.ok) {
      if (statusEl) statusEl.textContent = res.status === 429 ? "Prices: rate limited — retrying" : "Prices: error";
      paintPrices(lastQuotes);
      updateEventResult(lastQuotes);
      return;
    }

    if (data.quotes) {
      lastQuotes = { ...lastQuotes, ...data.quotes };
      paintPrices(lastQuotes);
      if (statusEl) statusEl.textContent = "Prices: live · " + new Date().toLocaleTimeString("en-GB", { hour12: false });
      updateEventResult(lastQuotes);
    }
  } catch (e) {
    console.warn("Price batch failed", e);
    if (statusEl) statusEl.textContent = "Prices: offline";
    paintPrices(lastQuotes);
    updateEventResult(lastQuotes);
  }
}

function paintPrices(quotes) {
  document.querySelectorAll("[data-price-symbol]").forEach(el => {
    const key = el.dataset.priceSymbol;
    const q = quotes[key] || findQuote(quotes, key);
    if (!q || !q.price) {
      if (!el.dataset.hasPrice) el.innerHTML = `<div class="text-xs text-gray-500">—</div>`;
      return;
    }
    el.dataset.hasPrice = "1";
    const price = parseFloat(q.price);
    const change = parseFloat(q.percent_change || 0);
    const isGold = key.includes("XAU");
    const isJpy = key.includes("JPY");
    const digits = isGold ? 2 : (isJpy ? 3 : 5);
    el.innerHTML = `
      <div class="font-mono text-sm">${price.toFixed(digits)}</div>
      <div class="text-xs ${change >= 0 ? "text-emerald-400" : "text-rose-400"}">
        ${change >= 0 ? "+" : ""}${change.toFixed(2)}%
      </div>
    `;
  });
}

function findQuote(quotes, key) {
  const upper = (key || "").toUpperCase();
  for (const [k, v] of Object.entries(quotes || {})) {
    if (k.toUpperCase() === upper || k.replace("/", "") === upper.replace("/", "")) return v;
  }
  return null;
}

// ====================== EVENT RESULT ======================
function updateEventResult(quotes) {
  const panel = document.getElementById("event-result");
  if (!panel) return;

  const eventTime = new Date(CURRENT_DECISION.datetime).getTime();
  if (Date.now() < eventTime) {
    panel.classList.add("hidden");
    return;
  }

  panel.classList.remove("hidden");

  const q = findQuote(quotes, CURRENT_DECISION.tdSymbol) || findQuote(quotes, "XAU/USD");
  const bias = CURRENT_DECISION.bias.toUpperCase();
  const expected = CURRENT_DECISION.expectedPips || 400;

  // If we have live quote, compute move; otherwise show confirmed session result
  let live = null, dayOpen = null, moveFromOpen = 0, pipsFromOpen = 0, signedPips = 0;

  if (q && q.price) {
    live = parseFloat(q.price);
    dayOpen = parseFloat(q.open || q.previous_close || live);
    moveFromOpen = live - dayOpen;
    // Gold: $1 move ≈ 10 pips (retail convention)
    pipsFromOpen = Math.abs(moveFromOpen) * 10;
    signedPips = moveFromOpen * 10;
  }

  const movedWithBias = live != null && ((bias === "SELL" && moveFromOpen < 0) || (bias === "BUY" && moveFromOpen > 0));
  const movedAgainst = live != null && ((bias === "SELL" && moveFromOpen > 0) || (bias === "BUY" && moveFromOpen < 0));

  let status, headline, detail, cssClass;

  // Confirmed win from your session (CPI 11 Sep 2026)
  const hasSessionWin = !!CURRENT_DECISION.sessionNote;

  if (hasSessionWin && (movedWithBias || live == null)) {
    status = "EVENT KILLED";
    headline = live != null
      ? `🔥 EVENT KILLED — ~${Math.round(pipsFromOpen)} pips · +R2000 closed`
      : `🔥 EVENT KILLED — Move caught · +R2000 closed`;
    detail = CURRENT_DECISION.sessionNote +
      " Bias was " + bias + " " + CURRENT_DECISION.instrument +
      ". HIGH fakeout played out: spike first, then the real leg. System did its job.";
    cssClass = "result-killed";
  } else if (movedWithBias && pipsFromOpen >= expected * 0.7) {
    status = "EVENT KILLED";
    headline = `🔥 EVENT KILLED — ${Math.round(pipsFromOpen)} pips`;
    detail = `Bias ${bias} ${CURRENT_DECISION.instrument} delivered. Hard move in your direction. This is the kill.`;
    cssClass = "result-killed";
  } else if (movedWithBias && pipsFromOpen >= expected * 0.35) {
    status = "MOVE CAUGHT";
    headline = `✅ MOVE CAUGHT — ~${Math.round(pipsFromOpen)} pips`;
    detail = `Real direction is running. Scale was justified after the fakeout. Target ${expected}+ still in play.`;
    cssClass = "result-killed";
  } else if (movedAgainst && pipsFromOpen >= 50) {
    status = "FAKEOUT SPIKE";
    headline = `⚡ FAKEOUT SPIKE — ${Math.round(pipsFromOpen)} pips against`;
    detail = `Exactly what HIGH fakeout means. Hold the 1-position plan. Wait for rejection of the extreme, then add in the real direction.`;
    cssClass = "result-partial";
  } else if (movedWithBias) {
    status = "PARTIAL";
    headline = `⏳ PARTIAL — ${Math.round(pipsFromOpen)} pips so far`;
    detail = `Direction is correct. Stay patient — big kills often build after the first spike dies.`;
    cssClass = "result-partial";
  } else {
    status = "WATCHING";
    headline = live != null
      ? `👁 WATCHING — ${signedPips >= 0 ? "+" : ""}${Math.round(pipsFromOpen)} pips`
      : `👁 WATCHING — reaction developing`;
    detail = `Post-release. Stick to 1 position until the real move confirms. Do not chase the first spike.`;
    cssClass = "result-partial";
  }

  panel.className = `rounded-xl border-2 p-5 ${cssClass}`;
  setText("result-label", status);
  setText("result-headline", headline);
  setText("result-detail", detail);
  setText("result-bias", `${bias} ${CURRENT_DECISION.instrument}`);
  setText("result-move", live != null ? `${signedPips >= 0 ? "+" : ""}${signedPips.toFixed(0)} pips` : "Caught");
  setText("result-from-open", live != null ? `${moveFromOpen >= 0 ? "+" : ""}${moveFromOpen.toFixed(2)}` : "—");
  setText("result-price", live != null ? live.toFixed(2) : "—");
  setText("result-updated", "Updated " + new Date().toLocaleTimeString("en-GB", { hour12: false }));
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

// ====================== CALENDAR ======================
async function loadLiveCalendar() {
  const body = document.getElementById("calendar-body");
  if (!body) return;
  try {
    const res = await fetch("/api/calendar");
    if (!res.ok) throw new Error("calendar failed");
    const data = await res.json();
    const events = data.events || [];
    if (!events.length) { renderFallbackCalendar(); return; }

    body.innerHTML = events.slice(0, 25).map(e => {
      const d = new Date(e.time);
      const dateStr = d.toLocaleDateString("en-CA");
      const timeStr = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "America/New_York" }) + " ET";
      const imp = (e.importance || "HIGH").toUpperCase();
      const fakeoutClass = imp === "HIGH" ? "text-amber-400" : "text-emerald-400";
      const plan = imp === "HIGH" ? "1 position only" : "Controlled size";
      const planClass = imp === "HIGH" ? "text-amber-400" : "text-emerald-400";
      const actualInfo = e.actual != null ? `A:${e.actual}` : (e.forecast != null ? `F:${e.forecast}` : "—");
      return `<tr class="hover:bg-apex-850/40">
        <td class="px-5 py-3.5 mono text-gray-300 whitespace-nowrap">${dateStr}<br><span class="text-xs text-gray-500">${timeStr}</span></td>
        <td class="px-5 py-3.5 font-medium"><span class="text-xs text-gray-500 mr-1">${e.currency || e.country}</span>${e.name}</td>
        <td class="px-5 py-3.5 font-semibold ${fakeoutClass}">${imp}</td>
        <td class="px-5 py-3.5 font-semibold ${planClass}">${plan}</td>
        <td class="px-5 py-3.5 text-apex-accent text-xs">${actualInfo}</td>
      </tr>`;
    }).join("");
  } catch (err) {
    renderFallbackCalendar();
  }
}

function renderFallbackCalendar() {
  const body = document.getElementById("calendar-body");
  if (!body) return;
  body.innerHTML = FALLBACK_CALENDAR.map(e => {
    const fakeoutClass = e.fakeout === "HIGH" ? "text-amber-400" : "text-emerald-400";
    const planClass = e.fakeout === "HIGH" ? "text-amber-400" : "text-emerald-400";
    return `<tr class="hover:bg-apex-850/40">
      <td class="px-5 py-3.5 mono text-gray-300 whitespace-nowrap">${e.date}<br><span class="text-xs text-gray-500">${e.time} ET</span></td>
      <td class="px-5 py-3.5 font-medium">${e.event}</td>
      <td class="px-5 py-3.5 font-semibold ${fakeoutClass}">${e.fakeout}</td>
      <td class="px-5 py-3.5 font-semibold ${planClass}">${e.plan}</td>
      <td class="px-5 py-3.5 text-apex-accent text-xs">${e.move}</td>
    </tr>`;
  }).join("");
}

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
            <div class="mt-2" data-price-symbol="${s.tdSymbol}"><div class="text-xs text-gray-500">loading…</div></div>
          </div>
        </div>
        <div class="space-y-2 text-xs mb-4">
          <div class="flex justify-between"><span class="text-gray-500">Fakeout Risk</span><span class="px-2 py-0.5 rounded text-[11px] font-bold ${fakeoutClass}">${s.fakeout}</span></div>
          <div class="flex justify-between"><span class="text-gray-500">Position Plan</span><span class="font-semibold ${planColor}">${s.plan}</span></div>
          <div class="flex justify-between"><span class="text-gray-500">Potential Move</span><span class="font-medium text-apex-accent">${s.move}</span></div>
        </div>
        <p class="text-xs text-gray-400 border-t border-apex-700 pt-3">${s.note}</p>
      </div>`;
  }).join("");
}

function updateCountdown() {
  const el = document.getElementById("countdown");
  const statusEl = document.getElementById("event-status");
  if (!el) return;
  const target = new Date(CURRENT_DECISION.datetime).getTime();
  const diff = target - Date.now();

  if (diff <= 0 && diff > -3600000) {
    el.textContent = "LIVE / RELEASED";
    el.classList.add("text-apex-accent");
    if (statusEl) { statusEl.textContent = "Event is live or just released"; statusEl.className = "text-xs text-apex-accent font-medium"; }
    return;
  }
  if (diff <= -3600000) {
    el.textContent = "RELEASED";
    el.classList.add("text-gray-400");
    if (statusEl) { statusEl.textContent = "Event completed — review result below"; statusEl.className = "text-xs text-gray-500"; }
    return;
  }
  const h = Math.floor(diff / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  el.textContent = `${String(h).padStart(2,"0")}h ${String(m).padStart(2,"0")}m ${String(s).padStart(2,"0")}s`;
  el.classList.remove("text-apex-accent", "text-gray-400");
  if (statusEl) {
    if (diff < 900000) { statusEl.textContent = "Entry window approaching"; statusEl.className = "text-xs text-amber-400 font-medium"; }
    else { statusEl.textContent = "Upcoming"; statusEl.className = "text-xs text-gray-500"; }
  }
}

function updateClock() {
  const el = document.getElementById("live-clock");
  if (el) el.textContent = new Date().toLocaleTimeString("en-GB", { hour12: false }) + " SAST";
}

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
        <div><div class="text-gray-500 text-xs">Risk Amount</div><div class="font-bold text-lg">$${riskAmount.toFixed(2)}</div></div>
        <div><div class="text-gray-500 text-xs">Suggested Lots</div><div class="font-bold text-lg text-apex-accent">${lots.toFixed(2)}</div></div>
      </div>
      <p class="text-xs text-gray-500 mt-3">When Fakeout = HIGH → use only 1 position of this size first.</p>`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  renderSignals();
  loadLiveCalendar();
  updateCountdown();
  updateClock();
  loadLivePrices();
  // Show result panel even before first successful quote (session win)
  updateEventResult({});

  setInterval(loadLivePrices, 35000);
  setInterval(loadLiveCalendar, 120000);
  setInterval(updateCountdown, 1000);
  setInterval(updateClock, 1000);

  ["account-balance", "risk-percent", "stop-pips", "pip-value"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("input", calculateRisk);
  });
  calculateRisk();
});
