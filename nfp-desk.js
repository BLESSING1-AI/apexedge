/**
 * Last NFP of 2026 desk — Fri 4 Dec 2026 · 08:30 ET / 15:30 SAST
 * Clean directional lean for the initial 15:30 spike. Overrides day bias so the whole site is consistent.
 */
(function () {
  var NFP_ISO = "2026-12-04T13:30:00.000Z";
  var NFP_END = "2026-12-04T16:00:00.000Z";

  function $(id) { return document.getElementById(id); }

  function isNfpWindow() {
    var now = Date.now();
    var start = new Date(NFP_ISO).getTime() - 18 * 3600 * 1000;
    var end = new Date(NFP_END).getTime();
    return now >= start && now <= end;
  }

  function minsToNfp() {
    return (new Date(NFP_ISO).getTime() - Date.now()) / 60000;
  }

  function injectBanner() {
    if ($("nfp-desk-banner") || !isNfpWindow()) return;
    var header = document.querySelector("header");
    if (!header) return;
    var bar = document.createElement("div");
    bar.id = "nfp-desk-banner";
    bar.className = "border-b border-accent/50 bg-accent/10";
    bar.innerHTML =
      '<div class="max-w-5xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">' +
      '<div class="flex items-center gap-2 min-w-0">' +
      '<span class="w-2 h-2 rounded-full bg-accent animate-pulse shrink-0"></span>' +
      '<div class="min-w-0">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Last NFP of 2026</div>' +
      '<div class="text-sm font-semibold truncate">Nonfarm Payrolls · Fri 4 Dec · 08:30 ET / 15:30 SAST</div>' +
      '<div class="text-[11px] text-muted" id="nfp-banner-lean">Gold · BTC · Nasdaq — size down · 1 position max pre-spike</div>' +
      "</div></div>" +
      '<div class="text-right shrink-0">' +
      '<div class="text-[10px] text-muted uppercase">Countdown</div>' +
      '<div class="mono text-sm font-semibold" id="nfp-countdown">—</div>' +
      '<button type="button" id="btn-nfp-events" class="mt-1 text-[10px] border border-accent/60 text-accent rounded px-2 py-0.5">Open Events</button>' +
      "</div></div>";
    header.appendChild(bar);
    var btn = $("btn-nfp-events");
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
    var el = $("nfp-countdown");
    if (!el) return;
    var m = minsToNfp();
    if (m > 0) {
      var h = Math.floor(m / 60);
      var mm = Math.floor(m % 60);
      var ss = Math.floor((m * 60) % 60);
      el.textContent = (h > 0 ? h + "h " : "") + mm + "m " + ss + "s";
    } else if (m > -30) {
      el.textContent = "LIVE / JUST OUT";
      el.classList.add("high");
    } else if (m > -150) {
      el.textContent = "POST-NFP WINDOW";
    } else {
      el.textContent = "—";
      var bar = $("nfp-desk-banner");
      if (bar && m < -180) bar.remove();
    }
  }

  function ensureNfpInCalendar() {
    if (typeof ALL_EVENTS === "undefined") return;
    var has = ALL_EVENTS.some(function (e) {
      return /nonfarm|nfp|payroll/i.test(e.event || "") && String(e.datetime || "").indexOf("2026-12-04") === 0;
    });
    if (has) return;
    ALL_EVENTS.push({
      date: "2026-12-04",
      time: "08:30 ET",
      event: "Nonfarm Payrolls (LAST of 2026)",
      datetime: NFP_ISO,
      fakeout: "HIGH",
      move: "Gold / BTC / NQ spike risk — last print of the year"
    });
    ALL_EVENTS.sort(function (a, b) {
      return new Date(a.datetime).getTime() - new Date(b.datetime).getTime();
    });
  }

  function forceCommandLean(m) {
    // Override the main Command Center so day bias does not conflict with NFP lean
    var act = $("cc-action");
    var actDetail = $("cc-action-detail");
    var state = $("cc-state");
    var eventRisk = $("cc-event-risk");
    var regime = $("cc-regime");
    var why = $("cc-why");

    if (m > 0 && m <= 60) {
      if (act) {
        act.innerHTML = '<span class="buy">LEAN BUY XAU</span>';
        act.className = "text-lg font-bold buy";
      }
      if (actDetail) actDetail.textContent = "NFP primary · soft/in-line → BUY · hot surprise → SELL · 1 pos max";
      if (state) state.textContent = "BUY";
      if (eventRisk) {
        eventRisk.textContent = m < 15 ? "EXTREME" : "HIGH";
        eventRisk.className = "text-sm font-semibold high";
      }
      if (regime) regime.textContent = "NFP WINDOW";
      if (why) why.textContent = "Last NFP of 2026. Primary lean BUY GOLD on soft or in-line print. Size down. Fixed SL. First 30–90s = noise.";
    } else if (m <= 0 && m > -45) {
      if (act) {
        act.textContent = "MANAGE REACTION";
        act.className = "text-lg font-bold high";
      }
      if (actDetail) actDetail.textContent = "Trade the reaction after the first spike · do not chase the open";
      if (state) state.textContent = "MANAGE";
      if (eventRisk) eventRisk.textContent = "HIGH";
      if (regime) regime.textContent = "POST-NFP";
      if (why) why.textContent = "NFP released. Wait for spike exhaustion then trade continuation or failed break of pre-print level.";
    }
  }

  function enhanceEventMode() {
    if (!isNfpWindow()) return;
    ensureNfpInCalendar();
    var title = $("event-title");
    var time = $("event-time");
    var plan = $("event-plan");
    var planText = $("event-plan-text");
    var post = $("event-post");
    var bias = $("event-bias");
    var move = $("event-move");
    var fake = $("event-fakeout");
    var bannerLean = $("nfp-banner-lean");
    var m = minsToNfp();

    if (title) title.textContent = "Nonfarm Payrolls — LAST of 2026";
    if (time) time.textContent = "Fri 4 Dec 2026 · 08:30 ET · 15:30 SAST";
    if (fake) fake.textContent = "HIGH";
    if (move) move.textContent = "XAU / BTC / NQ — wide range possible";

    if (m > 60) {
      if (bias) {
        bias.textContent = "PREPARE";
        bias.className = "font-semibold text-sm";
      }
      if (plan) plan.innerHTML = 'Last NFP of 2026 — <span class="text-accent">reduce size</span>';
      if (planText) planText.textContent = "Do not force pre-print. Mark levels on Gold + BTC. Max 1 starter position only if you trade into the print.";
      if (post) post.textContent = "After print: wait for spike exhaustion (30–90s), then trade pullback or continuation — not the first tick.";
      if (bannerLean) bannerLean.textContent = "Gold · BTC · Nasdaq — size down · 1 position max pre-spike";
    } else if (m > 0) {
      // Final hour — clean BUY lean everywhere
      if (bias) {
        bias.innerHTML = '<span class="buy">LEAN BUY XAU</span>';
        bias.className = "font-semibold text-sm";
      }
      if (plan) plan.innerHTML = 'PRIMARY LEAN: <span class="buy">BUY GOLD</span> on soft / in-line print';
      if (planText) {
        planText.innerHTML =
          "Consensus ~90k after 165k previous. " +
          "<strong>Prefer BUY XAU</strong> if number ≤ 100k or wages soft. " +
          "Only flip to SELL XAU on clear hot surprise (>120k + firm AHE). " +
          "1 position max. Fixed SL before click. No averaging.";
      }
      if (post) post.textContent = "First 30–90 seconds = noise. Let the spike print, then ride the continuation or failed break of pre-NFP level.";
      if (bannerLean) {
        bannerLean.innerHTML = '<span class="buy font-semibold">LEAN BUY XAU</span> on soft/in-line · SELL only on hot surprise';
      }

      var alert = $("action-alert");
      var detail = $("action-detail");
      if (alert) alert.innerHTML = 'NFP IN ' + Math.max(0, Math.round(m)) + 'm · <span class="buy">LEAN BUY XAU</span>';
      if (detail) detail.textContent = "Soft/in-line → BUY Gold · Hot surprise → SELL Gold · 1 pos max";

      forceCommandLean(m);
    } else if (m > -45) {
      if (bias) {
        bias.textContent = "MANAGE";
        bias.className = "font-semibold text-sm high";
      }
      if (plan) plan.innerHTML = 'POST-PRINT — <span class="text-accent">trade the reaction</span>';
      if (planText) planText.textContent = "Let first spike print. Look for failed break / hold of pre-NFP level on M1–M5. Prefer continuation of the initial direction after 30–90s.";
      if (post) post.textContent = "If number mismatches forecast hard: trend continuation more likely. If close to forecast: fade extremes.";
      if (bannerLean) bannerLean.textContent = "NFP OUT — manage the reaction, do not chase the first tick";

      var alert2 = $("action-alert");
      var detail2 = $("action-detail");
      if (alert2) alert2.textContent = "NFP RELEASED";
      if (detail2) detail2.textContent = "Manage risk · wait for structure";

      forceCommandLean(m);
    }

    // Far window status
    if (m > 60 && m < 18 * 60) {
      var alert3 = $("action-alert");
      var detail3 = $("action-detail");
      if (alert3) alert3.textContent = "NFP IN " + Math.max(0, Math.round(m)) + "m";
      if (detail3) detail3.textContent = "Last NFP of 2026 · Events tab · size down";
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
      ensureNfpInCalendar();
      enhanceEventMode();
      if (typeof renderCalendar === "function") renderCalendar();
      setTimeout(enhanceEventMode, 50);
    }, 1500);
    setTimeout(enhanceEventMode, 4000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
