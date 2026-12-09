/**
 * FOMC Rate Decision desk — Wed 9 Dec 2026 · 14:00 ET / 21:00 SAST
 * Clear directional lean so we can catch the initial spike (same approach as NFP).
 * Market pricing ~98% chance of +25bp hike.
 */
(function () {
  var FOMC_ISO = "2026-12-09T19:00:00.000Z"; // 14:00 ET = 19:00 UTC = 21:00 SAST
  var FOMC_END = "2026-12-09T21:30:00.000Z";

  function $(id) { return document.getElementById(id); }

  function isFomcWindow() {
    var now = Date.now();
    var start = new Date(FOMC_ISO).getTime() - 6 * 3600 * 1000; // 6h before
    var end = new Date(FOMC_END).getTime();
    return now >= start && now <= end;
  }

  function minsToFomc() {
    return (new Date(FOMC_ISO).getTime() - Date.now()) / 60000;
  }

  function injectBanner() {
    if ($("fomc-desk-banner") || !isFomcWindow()) return;
    // Remove old NFP banner if still present
    var old = $("nfp-desk-banner");
    if (old) old.remove();

    var header = document.querySelector("header");
    if (!header) return;
    var bar = document.createElement("div");
    bar.id = "fomc-desk-banner";
    bar.className = "border-b border-accent/50 bg-accent/10";
    bar.innerHTML =
      '<div class="max-w-5xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">' +
      '<div class="flex items-center gap-2 min-w-0">' +
      '<span class="w-2 h-2 rounded-full bg-accent animate-pulse shrink-0"></span>' +
      '<div class="min-w-0">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">FOMC RATE DECISION</div>' +
      '<div class="text-sm font-semibold truncate">Fed · Wed 9 Dec · 14:00 ET / 21:00 SAST · + SEP / Dot Plot</div>' +
      '<div class="text-[11px] text-muted" id="fomc-banner-lean">Gold · BTC · Nasdaq — size down · 1 position max</div>' +
      "</div></div>" +
      '<div class="text-right shrink-0">' +
      '<div class="text-[10px] text-muted uppercase">Countdown</div>' +
      '<div class="mono text-sm font-semibold" id="fomc-countdown">—</div>' +
      '<button type="button" id="btn-fomc-events" class="mt-1 text-[10px] border border-accent/60 text-accent rounded px-2 py-0.5">Open Events</button>' +
      "</div></div>";
    header.appendChild(bar);
    var btn = $("btn-fomc-events");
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
    var el = $("fomc-countdown");
    if (!el) return;
    var m = minsToFomc();
    if (m > 0) {
      var h = Math.floor(m / 60);
      var mm = Math.floor(m % 60);
      var ss = Math.floor((m * 60) % 60);
      el.textContent = (h > 0 ? h + "h " : "") + mm + "m " + ss + "s";
    } else if (m > -45) {
      el.textContent = "LIVE / JUST OUT";
      el.classList.add("high");
    } else if (m > -120) {
      el.textContent = "POST-FOMC WINDOW";
    } else {
      el.textContent = "—";
      var bar = $("fomc-desk-banner");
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

    if (m > 0 && m <= 90) {
      if (act) {
        act.innerHTML = '<span class="sell">LEAN SELL XAU</span>';
        act.className = "text-lg font-bold sell";
      }
      if (actDetail) actDetail.textContent = "FOMC primary · expected +25bp hike → SELL Gold · dovish surprise → BUY · 1 pos max";
      if (state) state.textContent = "SELL";
      if (eventRisk) {
        eventRisk.textContent = m < 20 ? "EXTREME" : "HIGH";
        eventRisk.className = "text-sm font-semibold high";
      }
      if (regime) regime.textContent = "FOMC WINDOW";
      if (why) why.textContent = "FOMC decision. ~98% priced for +25bp hike. Primary lean SELL GOLD on hike / hawkish dots. Flip only on clear dovish surprise. Size down. Fixed SL.";
    } else if (m <= 0 && m > -60) {
      if (act) {
        act.textContent = "MANAGE REACTION";
        act.className = "text-lg font-bold high";
      }
      if (actDetail) actDetail.textContent = "Trade the reaction after the first spike · do not chase the open";
      if (state) state.textContent = "MANAGE";
      if (eventRisk) eventRisk.textContent = "HIGH";
      if (regime) regime.textContent = "POST-FOMC";
      if (why) why.textContent = "FOMC released. Wait for spike exhaustion then trade continuation or failed break of pre-decision level.";
    }
  }

  function enhanceEventMode() {
    if (!isFomcWindow()) return;
    var title = $("event-title");
    var time = $("event-time");
    var plan = $("event-plan");
    var planText = $("event-plan-text");
    var post = $("event-post");
    var bias = $("event-bias");
    var move = $("event-move");
    var fake = $("event-fakeout");
    var bannerLean = $("fomc-banner-lean");
    var m = minsToFomc();

    if (title) title.textContent = "FOMC Rate Decision + Dot Plot";
    if (time) time.textContent = "Wed 9 Dec 2026 · 14:00 ET · 21:00 SAST";
    if (fake) fake.textContent = "HIGH";
    if (move) move.textContent = "XAU / BTC / NQ — wide range on statement + presser";

    if (m > 90) {
      if (bias) {
        bias.textContent = "PREPARE";
        bias.className = "font-semibold text-sm";
      }
      if (plan) plan.innerHTML = 'FOMC today — <span class="text-accent">reduce size</span>';
      if (planText) planText.textContent = "Mark levels on Gold + BTC. Max 1 starter position only if trading into the print.";
      if (post) post.textContent = "After statement: wait for first reaction, then trade continuation or failed break.";
      if (bannerLean) bannerLean.textContent = "Gold · BTC · Nasdaq — size down · 1 position max";
    } else if (m > 0) {
      // Final window — clear SELL lean
      if (bias) {
        bias.innerHTML = '<span class="sell">LEAN SELL XAU</span>';
        bias.className = "font-semibold text-sm";
      }
      if (plan) plan.innerHTML = 'PRIMARY LEAN: <span class="sell">SELL GOLD</span> on expected +25bp hike';
      if (planText) {
        planText.innerHTML =
          "Market pricing ~98% for +25bp hike to 4.00–4.25%. " +
          "<strong>Prefer SELL XAU</strong> on hike + hawkish dots / presser. " +
          "Only flip to BUY XAU on clear dovish surprise (hold or soft guidance). " +
          "1 position max. Fixed SL before click. No averaging.";
      }
      if (post) post.textContent = "First 30–90 seconds after statement = noise. Press conference at 14:30 ET can extend the move. Let the spike print, then ride continuation or failed break.";
      if (bannerLean) {
        bannerLean.innerHTML = '<span class="sell font-semibold">LEAN SELL XAU</span> on hike/hawkish · BUY only on dovish surprise';
      }

      var alert = $("action-alert");
      var detail = $("action-detail");
      if (alert) alert.innerHTML = 'FOMC IN ' + Math.max(0, Math.round(m)) + 'm · <span class="sell">LEAN SELL XAU</span>';
      if (detail) detail.textContent = "Hike/hawkish → SELL Gold · Dovish surprise → BUY Gold · 1 pos max";

      forceCommandLean(m);
    } else if (m > -60) {
      if (bias) {
        bias.textContent = "MANAGE";
        bias.className = "font-semibold text-sm high";
      }
      if (plan) plan.innerHTML = 'POST-FOMC — <span class="text-accent">trade the reaction</span>';
      if (planText) planText.textContent = "Let first spike print. Look for failed break / hold of pre-FOMC level on M1–M5. Presser at +30 min can add a second leg.";
      if (post) post.textContent = "If hike + hawkish: USD strength / gold pressure more likely to continue. If dovish surprise: fade the initial gold dip or ride the bounce.";
      if (bannerLean) bannerLean.textContent = "FOMC OUT — manage the reaction, do not chase the first tick";

      var alert2 = $("action-alert");
      var detail2 = $("action-detail");
      if (alert2) alert2.textContent = "FOMC RELEASED";
      if (detail2) detail2.textContent = "Manage risk · wait for structure · watch presser";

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
    }, 1500);
    setTimeout(enhanceEventMode, 4000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
