/**
 * CPI desk — Thu 10 Dec 2026 · 08:30 ET / 15:30 SAST
 * LAST CPI OF 2026. Clear directional lean. Suppresses NAS 15:30 priority.
 */
(function () {
  var CPI_ISO = "2026-12-10T13:30:00.000Z"; // 08:30 ET = 13:30 UTC = 15:30 SAST
  var CPI_END = "2026-12-10T16:00:00.000Z";

  function $(id) { return document.getElementById(id); }

  function isCpiWindow() {
    var now = Date.now();
    var start = new Date(CPI_ISO).getTime() - 4 * 3600 * 1000;
    var end = new Date(CPI_END).getTime();
    return now >= start && now <= end;
  }

  function minsToCpi() {
    return (new Date(CPI_ISO).getTime() - Date.now()) / 60000;
  }

  function injectBanner() {
    if ($("cpi-desk-banner") || !isCpiWindow()) return;
    ["nfp-desk-banner", "fomc-desk-banner"].forEach(function (id) {
      var el = $(id); if (el) el.remove();
    });

    var header = document.querySelector("header");
    if (!header) return;
    var bar = document.createElement("div");
    bar.id = "cpi-desk-banner";
    bar.className = "border-b border-accent/50 bg-accent/10";
    bar.innerHTML =
      '<div class="max-w-5xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">' +
      '<div class="flex items-center gap-2 min-w-0">' +
      '<span class="w-2 h-2 rounded-full bg-accent animate-pulse shrink-0"></span>' +
      '<div class="min-w-0">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">CPI · LAST OF 2026</div>' +
      '<div class="text-sm font-semibold truncate">Nov data · Thu 10 Dec · 08:30 ET / 15:30 SAST</div>' +
      '<div class="text-[11px] text-muted" id="cpi-banner-lean">Gold primary · NAS 15:30 off · 1 pos max</div>' +
      "</div></div>" +
      '<div class="text-right shrink-0">' +
      '<div class="text-[10px] text-muted uppercase">Countdown</div>' +
      '<div class="mono text-sm font-semibold" id="cpi-countdown">—</div>' +
      '<button type="button" id="btn-cpi-events" class="mt-1 text-[10px] border border-accent/60 text-accent rounded px-2 py-0.5">Open Events</button>' +
      "</div></div>";
    header.appendChild(bar);
    var btn = $("btn-cpi-events");
    if (btn) {
      btn.addEventListener("click", function () {
        if (typeof showView === "function") showView("events");
        else {
          document.querySelectorAll(".view").forEach(function (v) { v.classList.remove("active"); });
          var el = $("view-events");
          if (el) el.classList.add("active");
          document.querySelectorAll(".tab-btn").forEach(function (t) {
            t.classList.toggle("active", t.getAttribute("data-view") === "events");
          });
        }
      });
    }
    tickCountdown();
  }

  function tickCountdown() {
    var el = $("cpi-countdown");
    if (!el) return;
    var m = minsToCpi();
    if (m > 0) {
      var mm = Math.floor(m);
      var ss = Math.floor((m * 60) % 60);
      el.textContent = mm + "m " + ss + "s";
    } else if (m > -45) {
      el.textContent = "LIVE / JUST OUT";
      el.classList.add("high");
    } else if (m > -90) {
      el.textContent = "POST-CPI WINDOW";
    } else {
      el.textContent = "—";
      var bar = $("cpi-desk-banner");
      if (bar && m < -120) bar.remove();
    }
  }

  function forceCommandLean(m) {
    var act = $("cc-action");
    var actDetail = $("cc-action-detail");
    var state = $("cc-state");
    var eventRisk = $("cc-event-risk");
    var regime = $("cc-regime");
    var why = $("cc-why");
    var alert = $("action-alert");
    var detail = $("action-detail");

    // Kill any NAS 15:30 messaging
    if (alert && /NAS|15:30/i.test(alert.textContent || "")) {
      alert.textContent = m > 0 ? "CPI IN " + Math.max(0, Math.round(m)) + "m" : "CPI RELEASED";
    }

    if (m > 0 && m <= 60) {
      if (act) {
        act.innerHTML = '<span class="sell">LEAN SELL XAU</span>';
        act.className = "text-lg font-bold sell";
      }
      if (actDetail) actDetail.textContent = "Last CPI 2026 · hot core → SELL Gold · soft core → BUY · 1 pos max";
      if (state) state.textContent = "SELL";
      if (eventRisk) {
        eventRisk.textContent = m < 15 ? "EXTREME" : "HIGH";
        eventRisk.className = "text-sm font-semibold high";
      }
      if (regime) regime.textContent = "CPI WINDOW";
      if (why) why.textContent = "Last CPI of 2026. Consensus core +0.2% / headline −0.1%. Hot core (≥0.3%) = SELL XAU. Soft core (≤0.1%) = BUY XAU. After hawkish FOMC, sticky core is the risk. NAS 15:30 suppressed. Size down. Fixed SL.";
      if (alert) alert.innerHTML = 'CPI IN ' + Math.max(0, Math.round(m)) + 'm · <span class="sell">LEAN SELL XAU</span>';
      if (detail) detail.textContent = "Hot core → SELL · Soft core → BUY · Gold primary · NAS off";
    } else if (m <= 0 && m > -60) {
      if (act) {
        act.textContent = "MANAGE REACTION";
        act.className = "text-lg font-bold high";
      }
      if (actDetail) actDetail.textContent = "Trade the reaction after the first spike · do not chase";
      if (state) state.textContent = "MANAGE";
      if (eventRisk) eventRisk.textContent = "HIGH";
      if (regime) regime.textContent = "POST-CPI";
      if (why) why.textContent = "CPI released. Wait for spike exhaustion then trade continuation or failed break of pre-CPI level.";
      if (alert) alert.textContent = "CPI RELEASED";
      if (detail) detail.textContent = "Manage risk · wait for structure";
    }
  }

  function enhanceEventMode() {
    if (!isCpiWindow()) return;
    var title = $("event-title");
    var time = $("event-time");
    var plan = $("event-plan");
    var planText = $("event-plan-text");
    var post = $("event-post");
    var bias = $("event-bias");
    var move = $("event-move");
    var fake = $("event-fakeout");
    var bannerLean = $("cpi-banner-lean");
    var m = minsToCpi();

    if (title) title.textContent = "CPI · Last of 2026 (Nov data)";
    if (time) time.textContent = "Thu 10 Dec 2026 · 08:30 ET · 15:30 SAST";
    if (fake) fake.textContent = "HIGH";
    if (move) move.textContent = "XAU primary · BTC secondary — core surprise drives the move";

    if (m > 20) {
      if (bias) { bias.textContent = "PREPARE"; bias.className = "font-semibold text-sm"; }
      if (plan) plan.innerHTML = 'Last CPI of 2026 — <span class="text-accent">reduce size</span>';
      if (planText) planText.textContent = "Mark levels on Gold. Max 1 starter. NAS 15:30 deprioritised for this print.";
      if (post) post.textContent = "After print: wait for first reaction, then trade continuation or failed break.";
      if (bannerLean) bannerLean.textContent = "Gold primary · NAS 15:30 off · 1 pos max";
    } else if (m > 0) {
      if (bias) {
        bias.innerHTML = '<span class="sell">LEAN SELL XAU</span>';
        bias.className = "font-semibold text-sm";
      }
      if (plan) plan.innerHTML = 'PRIMARY LEAN: <span class="sell">SELL GOLD</span> on hot core';
      if (planText) {
        planText.innerHTML =
          "Consensus: headline −0.1% · core +0.2%. " +
          "<strong>Hot core (≥0.3%)</strong> → <span class=\"sell\">SELL XAU</span>. " +
          "<strong>Soft core (≤0.1%)</strong> → BUY XAU. " +
          "After hawkish FOMC, sticky core is the risk. NAS 15:30 suppressed. 1 position max. Fixed SL. No averaging.";
      }
      if (post) post.textContent = "First 30–90 seconds = noise. Let the spike print, then ride continuation or failed break of pre-CPI level.";
      if (bannerLean) {
        bannerLean.innerHTML = '<span class="sell font-semibold">LEAN SELL XAU</span> on hot core · BUY on soft core';
      }
      forceCommandLean(m);
    } else if (m > -60) {
      if (bias) { bias.textContent = "MANAGE"; bias.className = "font-semibold text-sm high"; }
      if (plan) plan.innerHTML = 'POST-CPI — <span class="text-accent">trade the reaction</span>';
      if (planText) planText.textContent = "Let first spike print. Look for failed break / hold of pre-CPI level on M1–M5.";
      if (post) post.textContent = "Hot core = USD strength / gold pressure. Soft core = fade the dip or ride the bounce.";
      if (bannerLean) bannerLean.textContent = "CPI OUT — manage the reaction, do not chase the first tick";
      forceCommandLean(m);
    }
  }

  function boot() {
    injectBanner();
    enhanceEventMode();
    setInterval(function () {
      tickCountdown();
      enhanceEventMode();
    }, 1000);
    setTimeout(function () {
      enhanceEventMode();
      if (typeof renderCalendar === "function") renderCalendar();
    }, 1000);
    setTimeout(enhanceEventMode, 2500);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
