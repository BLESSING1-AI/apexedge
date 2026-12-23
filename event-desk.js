/**
 * ApexEdge event desk — knowledge layer (updated 2026-12-23)
 * TODAY: Personal Income & Outlays (PCE) + GDP third estimate · 08:30 ET / 15:30 SAST
 * NEXT MAJOR: NFP Fri 8 Jan 2027 · CPI Wed 13 Jan · PPI Thu 14 Jan · FOMC Wed 27 Jan 2027
 * Signal-only. Does not place trades.
 */
(function () {
  var TODAY_ISO = "2026-12-23T13:30:00.000Z"; // 08:30 ET = 15:30 SAST
  var TODAY_END = "2026-12-23T16:30:00.000Z";

  var CALENDAR = [
    { d: "2026-12-23", t: "15:30 SAST", name: "PCE + GDP (Q3 3rd est)", impact: "HIGH", note: "Core PCE is Fed’s preferred inflation gauge" },
    { d: "2026-12-30", t: "21:00 SAST", name: "FOMC Minutes (Dec 8–9)", impact: "MED", note: "Tone on path of policy" },
    { d: "2027-01-08", t: "15:30 SAST", name: "NFP / Jobs (Dec data)", impact: "HIGH", note: "Primary labor print" },
    { d: "2027-01-13", t: "15:30 SAST", name: "CPI (Dec data)", impact: "HIGH", note: "First CPI of 2027" },
    { d: "2027-01-14", t: "15:30 SAST", name: "PPI (Dec data)", impact: "HIGH", note: "Pipeline inflation" },
    { d: "2027-01-15", t: "15:30 SAST", name: "Retail Sales (Dec)", impact: "HIGH", note: "Demand pulse" },
    { d: "2027-01-27", t: "21:00 SAST", name: "FOMC Decision", impact: "HIGH", note: "Rate statement + presser" }
  ];

  function $(id) { return document.getElementById(id); }

  function minsTo(iso) {
    return (new Date(iso).getTime() - Date.now()) / 60000;
  }

  function isTodayWindow() {
    var now = Date.now();
    return now >= new Date(TODAY_ISO).getTime() - 6 * 3600 * 1000 && now <= new Date(TODAY_END).getTime();
  }

  function renderCalendar() {
    var body = $("calendar-body");
    if (!body) return;
    body.innerHTML = CALENDAR.map(function (e) {
      return (
        '<tr><td class="px-3 py-2 mono text-xs">' + e.d + '</td>' +
        '<td class="px-3 py-2 text-xs">' + e.t + '</td>' +
        '<td class="px-3 py-2 text-sm font-medium">' + e.name + '</td>' +
        '<td class="px-3 py-2 text-xs high">' + e.impact + '</td>' +
        '<td class="px-3 py-2 text-xs text-muted">' + e.note + '</td></tr>'
      );
    }).join("");
  }

  function injectBanner() {
    if ($("event-desk-banner") || !isTodayWindow()) return;
    ["ppi-desk-banner", "cpi-desk-banner", "nfp-desk-banner", "fomc-desk-banner"].forEach(function (id) {
      var el = $(id); if (el) el.remove();
    });
    var header = document.querySelector("header");
    if (!header) return;
    var bar = document.createElement("div");
    bar.id = "event-desk-banner";
    bar.className = "border-b border-accent/50 bg-accent/10";
    bar.innerHTML =
      '<div class="max-w-5xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">' +
      '<div class="min-w-0">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">PCE + GDP · TODAY</div>' +
      '<div class="text-sm font-semibold">Wed 23 Dec · 08:30 ET / 15:30 SAST · Core PCE primary</div>' +
      '<div class="text-[11px] text-muted" id="event-banner-lean">Gold primary · soft core PCE → BUY XAU · hot → SELL</div>' +
      "</div>" +
      '<div class="text-right shrink-0">' +
      '<div class="text-[10px] text-muted uppercase">Countdown</div>' +
      '<div class="mono text-sm font-semibold" id="event-countdown">—</div></div></div>';
    header.appendChild(bar);
  }

  function tick() {
    var m = minsTo(TODAY_ISO);
    var el = $("event-countdown");
    var mainCd = $("countdown");
    var text;
    if (m > 0) {
      text = Math.floor(m) + "m " + Math.floor((m * 60) % 60) + "s";
    } else if (m > -60) {
      text = "LIVE / JUST OUT";
    } else if (m > -180) {
      text = "POST-PRINT";
    } else {
      text = "—";
    }
    if (el) el.textContent = text;
    if (mainCd && isTodayWindow()) mainCd.textContent = text;
  }

  function applyKnowledge() {
    if (!isTodayWindow()) {
      // Forward look when outside today's window
      var title = $("event-title");
      var time = $("event-time");
      var plan = $("event-plan");
      var planText = $("event-plan-text");
      var bias = $("event-bias");
      var move = $("event-move");
      if (title) title.textContent = "Next high-impact cluster · Jan 2027";
      if (time) time.textContent = "NFP 8 Jan · CPI 13 Jan · PPI 14 Jan · FOMC 27 Jan (SAST times on calendar)";
      if (bias) bias.textContent = "MONITOR";
      if (move) move.textContent = "XAUUSD + BTCUSD · event risk elevates into NFP/CPI";
      if (plan) plan.textContent = "Prep levels into NFP (8 Jan) then CPI (13 Jan)";
      if (planText) {
        planText.textContent =
          "Knowledge updated 23 Dec 2026. Today’s PCE/GDP is the near print. " +
          "Next major labor: NFP Fri 8 Jan 2027 15:30 SAST. Next CPI: Wed 13 Jan. FOMC: Wed 27 Jan ~21:00 SAST. " +
          "Signal-only — confirm on your broker.";
      }
      return;
    }

    var m = minsTo(TODAY_ISO);
    var title = $("event-title");
    var time = $("event-time");
    var plan = $("event-plan");
    var planText = $("event-plan-text");
    var post = $("event-post");
    var bias = $("event-bias");
    var move = $("event-move");
    var fake = $("event-fakeout");
    var act = $("cc-action");
    var actDetail = $("cc-action-detail");
    var alert = $("action-alert");
    var detail = $("action-detail");
    var why = $("cc-why");
    var regime = $("cc-regime");
    var eventRisk = $("cc-event-risk");
    var state = $("cc-state");

    if (title) title.textContent = "PCE + GDP · Wed 23 Dec 2026";
    if (time) time.textContent = "08:30 ET · 15:30 SAST · Core PCE + Q3 GDP 3rd estimate";
    if (fake) fake.textContent = "HIGH";
    if (move) move.textContent = "XAU primary · core PCE surprise drives USD/gold";

    if (m > 0) {
      if (bias) {
        bias.innerHTML = '<span class="buy">LEAN BUY XAU</span> (soft core PCE base)';
        bias.className = "font-semibold text-sm";
      }
      if (plan) plan.innerHTML = 'PRIMARY: <span class="buy">BUY XAU</span> on soft core PCE';
      if (planText) {
        planText.textContent =
          "Core PCE is the Fed’s preferred gauge. Soft core → disinflation narrative → gold bid. " +
          "Hot core → USD firm / gold pressure. GDP 3rd estimate is secondary. 1 pos max. Fixed SL. Wait first spike.";
      }
      if (post) post.textContent = "First 30–90s = noise. Trade reaction after structure on M1–M5.";
      if (act) {
        act.innerHTML = '<span class="buy">LEAN BUY XAU</span>';
        act.className = "text-lg font-bold buy";
      }
      if (actDetail) actDetail.textContent = "Soft core PCE → BUY · Hot core PCE → SELL · size down";
      if (alert) alert.innerHTML = "PCE/GDP IN " + Math.max(0, Math.round(m)) + 'm · <span class="buy">LEAN BUY XAU</span>';
      if (detail) detail.textContent = "Core PCE primary · Gold focus · signal-only";
      if (why) {
        why.textContent =
          "23 Dec 2026 knowledge: Core PCE + GDP at 15:30 SAST. Soft core PCE base case → LEAN BUY XAU. " +
          "Hot core → SELL. Do not chase the first tick. Next majors: NFP 8 Jan, CPI 13 Jan, FOMC 27 Jan 2027.";
      }
      if (regime) regime.textContent = "PCE WINDOW";
      if (eventRisk) eventRisk.textContent = m < 20 ? "EXTREME" : "HIGH";
      if (state) state.textContent = "BUY";
    } else if (m > -90) {
      if (bias) { bias.textContent = "MANAGE"; bias.className = "font-semibold text-sm high"; }
      if (plan) plan.textContent = "POST-PRINT — trade the reaction, not the first tick";
      if (planText) planText.textContent = "Soft core PCE supports gold. Hot core pressures gold. Wait for exhaustion.";
      if (act) { act.textContent = "MANAGE REACTION"; act.className = "text-lg font-bold high"; }
      if (alert) alert.textContent = "PCE/GDP RELEASED";
      if (regime) regime.textContent = "POST-PCE";
      if (state) state.textContent = "MANAGE";
    }
  }

  function boot() {
    renderCalendar();
    if (isTodayWindow()) injectBanner();
    applyKnowledge();
    tick();
    setInterval(function () {
      tick();
      applyKnowledge();
    }, 1000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
