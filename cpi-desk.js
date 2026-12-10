/**
 * US CPI desk — Thu 10 Dec 2026 · 08:30 ET / 15:30 SAST
 * Clear directional lean for the initial spike (same approach as NFP & FOMC).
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
    // Clear previous event banners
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
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">US CPI · NOVEMBER</div>' +
      '<div class="text-sm font-semibold truncate">Consumer Price Index · Thu 10 Dec · 08:30 ET / 15:30 SAST</div>' +
      '<div class="text-[11px] text-muted" id="cpi-banner-lean">Gold · BTC · Nasdaq — size down · 1 position max</div>' +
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
      var h = Math.floor(m / 60);
      var mm = Math.floor(m % 60);
      var ss = Math.floor((m * 60) % 60);
      el.textContent = (h > 0 ? h + "h " : "") + mm + "m " + ss + "s";
    } else if (m > -30) {
      el.textContent = "LIVE / JUST OUT";
      el.classList.add("high");
    } else if (m > -120) {
      el.textContent = "POST-CPI WINDOW";
    } else {
      el.textContent = "—";
      var bar = $("cpi-desk-banner");
      if (bar && m < -150) bar.remove();
    }
  }

  function forceCommandLean(m) {
    var act = $("cc-action");
    var actDetail = $("cc-action-detail");
    var state = $("cc-state");
    var eventRisk = $("cc-event-risk");
    var regime = $("cc-regime");
    var why = $("cc-why");

    if (m > 0 && m <= 60) {
      if (act) {
        act.innerHTML = '<span class="sell">LEAN SELL XAU</span>';
        act.className = "text-lg font-bold sell";
      }
      if (actDetail) actDetail.textContent = "CPI primary · hot print → SELL Gold · cool print → BUY · 1 pos max";
      if (state) state.textContent = "SELL";
      if (eventRisk) {
        eventRisk.textContent = m < 15 ? "EXTREME" : "HIGH";
        eventRisk.className = "text-sm font-semibold high";
      }
      if (regime) regime.textContent = "CPI WINDOW";
      if (why) why.textContent = "US CPI (Nov). Consensus ~3.7% YoY. Primary lean SELL GOLD on hot/above consensus. Flip to BUY only on clear cool surprise. Size down. Fixed SL.";
    } else if (m <= 0 && m > -45) {
      if (act) {
        act.textContent = "MANAGE REACTION";
        act.className = "text-lg font-bold high";
      }
      if (actDetail) actDetail.textContent = "Trade the reaction after the first spike · do not chase the open";
      if (state) state.textContent = "MANAGE";
      if (eventRisk) eventRisk.textContent = "HIGH";
      if (regime) regime.textContent = "POST-CPI";
      if (why) why.textContent = "CPI released. Wait for spike exhaustion then trade continuation or failed break of pre-print level.";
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

    if (title) title.textContent = "US CPI — November 2026";
    if (time) time.textContent = "Thu 10 Dec 2026 · 08:30 ET · 15:30 SAST";
    if (fake) fake.textContent = "HIGH";
    if (move) move.textContent = "XAU / BTC / NQ — wide range possible";

    if (m > 60) {
      if (bias) { bias.textContent = "PREPARE"; bias.className = "font-semibold text-sm"; }
      if (plan) plan.innerHTML = 'CPI soon — <span class="text-accent">reduce size</span>';
      if (planText) planText.textContent = "Mark levels on Gold + BTC. Max 1 starter position only if trading into the print.";
      if (post) post.textContent = "After print: wait for spike exhaustion (30–90s), then trade pullback or continuation.";
      if (bannerLean) bannerLean.textContent = "Gold · BTC · Nasdaq — size down · 1 position max";
    } else if (m > 0) {
      if (bias) {
        bias.innerHTML = '<span class="sell">LEAN SELL XAU</span>';
        bias.className = "font-semibold text-sm";
      }
      if (plan) plan.innerHTML = 'PRIMARY LEAN: <span class="sell">SELL GOLD</span> on hot / above-consensus print';
      if (planText) {
        planText.innerHTML =
          "Consensus ~3.7% YoY (same as prior). " +
          "<strong>Prefer SELL XAU</strong> if headline or core comes in hot. " +
          "Only flip to BUY XAU on clear cool surprise (below consensus + soft core). " +
          "1 position max. Fixed SL before click. No averaging.";
      }
      if (post) post.textContent = "First 30–90 seconds = noise. Let the spike print, then ride the continuation or failed break of pre-CPI level.";
      if (bannerLean) {
        bannerLean.innerHTML = '<span class="sell font-semibold">LEAN SELL XAU</span> on hot print · BUY only on cool surprise';
      }

      var alert = $("action-alert");
      var detail = $("action-detail");
      if (alert) alert.innerHTML = 'CPI IN ' + Math.max(0, Math.round(m)) + 'm · <span class="sell">LEAN SELL XAU</span>';
      if (detail) detail.textContent = "Hot → SELL Gold · Cool surprise → BUY Gold · 1 pos max";

      forceCommandLean(m);
    } else if (m > -45) {
      if (bias) { bias.textContent = "MANAGE"; bias.className = "font-semibold text-sm high"; }
      if (plan) plan.innerHTML = 'POST-CPI — <span class="text-accent">trade the reaction</span>';
      if (planText) planText.textContent = "Let first spike print. Look for failed break / hold of pre-CPI level on M1–M5.";
      if (post) post.textContent = "Hot CPI after yesterday’s hike = more USD strength / gold pressure. Cool CPI = relief bid for gold.";
      if (bannerLean) bannerLean.textContent = "CPI OUT — manage the reaction, do not chase the first tick";

      var alert2 = $("action-alert");
      var detail2 = $("action-detail");
      if (alert2) alert2.textContent = "CPI RELEASED";
      if (detail2) detail2.textContent = "Manage risk · wait for structure";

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
    }, 1200);
    setTimeout(enhanceEventMode, 3000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
