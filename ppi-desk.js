/**
 * PPI desk — Tue 15 Dec 2026 · 08:30 ET / 15:30 SAST
 * Clear directional lean for Gold. Signal-only guidance.
 * Consensus (m/m): headline ~−0.2% / −0.1% · core ~+0.2% · prev headline +0.3%
 */
(function () {
  var PPI_ISO = "2026-12-15T13:30:00.000Z"; // 08:30 ET = 13:30 UTC = 15:30 SAST
  var PPI_END = "2026-12-15T16:30:00.000Z";

  function $(id) { return document.getElementById(id); }

  function isPpiWindow() {
    var now = Date.now();
    var start = new Date(PPI_ISO).getTime() - 5 * 3600 * 1000;
    var end = new Date(PPI_END).getTime();
    return now >= start && now <= end;
  }

  function minsToPpi() {
    return (new Date(PPI_ISO).getTime() - Date.now()) / 60000;
  }

  function injectBanner() {
    if ($("ppi-desk-banner") || !isPpiWindow()) return;
    ["nfp-desk-banner", "fomc-desk-banner", "cpi-desk-banner"].forEach(function (id) {
      var el = $(id); if (el) el.remove();
    });

    var header = document.querySelector("header");
    if (!header) return;
    var bar = document.createElement("div");
    bar.id = "ppi-desk-banner";
    bar.className = "border-b border-accent/50 bg-accent/10";
    bar.innerHTML =
      '<div class="max-w-5xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">' +
      '<div class="flex items-center gap-2 min-w-0">' +
      '<span class="w-2 h-2 rounded-full bg-accent animate-pulse shrink-0"></span>' +
      '<div class="min-w-0">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">PPI · TODAY</div>' +
      '<div class="text-sm font-semibold truncate">Nov data · Tue 15 Dec · 08:30 ET / 15:30 SAST</div>' +
      '<div class="text-[11px] text-muted" id="ppi-banner-lean">Gold primary · soft print → BUY · hot print → SELL</div>' +
      "</div></div>" +
      '<div class="text-right shrink-0">' +
      '<div class="text-[10px] text-muted uppercase">Countdown</div>' +
      '<div class="mono text-sm font-semibold" id="ppi-countdown">—</div>' +
      '<button type="button" id="btn-ppi-events" class="mt-1 text-[10px] border border-accent/60 text-accent rounded px-2 py-0.5">Open Events</button>' +
      "</div></div>";
    header.appendChild(bar);
    var btn = $("btn-ppi-events");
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
    var el = $("ppi-countdown");
    var mainCd = $("countdown");
    if (!el && !mainCd) return;
    var m = minsToPpi();
    var text;
    if (m > 0) {
      var mm = Math.floor(m);
      var ss = Math.floor((m * 60) % 60);
      text = mm + "m " + ss + "s";
    } else if (m > -45) {
      text = "LIVE / JUST OUT";
    } else if (m > -120) {
      text = "POST-PPI WINDOW";
    } else {
      text = "—";
      var bar = $("ppi-desk-banner");
      if (bar && m < -150) bar.remove();
    }
    if (el) {
      el.textContent = text;
      if (m <= 0 && m > -45) el.classList.add("high");
    }
    if (mainCd && isPpiWindow()) mainCd.textContent = text;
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
    var conf = $("cc-confidence");

    if (m > 0 && m <= 90) {
      if (act) {
        act.innerHTML = '<span class="buy">LEAN BUY XAU</span>';
        act.className = "text-lg font-bold buy";
      }
      if (actDetail) {
        actDetail.textContent =
          "Consensus soft PPI (−0.2%/−0.1%) · soft → BUY Gold · hot core/headline → SELL · 1 pos max";
      }
      if (state) state.textContent = "BUY";
      if (eventRisk) {
        eventRisk.textContent = m < 15 ? "EXTREME" : "HIGH";
        eventRisk.className = "text-sm font-semibold high";
      }
      if (regime) regime.textContent = "PPI WINDOW";
      if (conf) conf.textContent = m < 20 ? "EVENT" : "PREP";
      if (why) {
        why.textContent =
          "PPI today 15:30 SAST. Consensus headline soft (~−0.2% / −0.1%, prev +0.3%), core ~+0.2%. " +
          "SOFT print (at/below forecast) → LEAN BUY XAU. HOT print (headline ≥0.1% or core ≥0.3%) → SELL XAU. " +
          "After soft CPI last week, a soft PPI keeps disinflation narrative. Wait for first spike — do not chase. Fixed SL. Signal-only.";
      }
      if (alert) {
        alert.innerHTML =
          "PPI IN " + Math.max(0, Math.round(m)) + 'm · <span class="buy">LEAN BUY XAU</span> (soft base case)';
      }
      if (detail) detail.textContent = "Soft → BUY · Hot → SELL · Gold primary · size down";
    } else if (m <= 0 && m > -60) {
      if (act) {
        act.textContent = "MANAGE REACTION";
        act.className = "text-lg font-bold high";
      }
      if (actDetail) actDetail.textContent = "Trade the reaction after the first spike · do not chase";
      if (state) state.textContent = "MANAGE";
      if (eventRisk) eventRisk.textContent = "HIGH";
      if (regime) regime.textContent = "POST-PPI";
      if (why) {
        why.textContent =
          "PPI released. Soft print supports BUY XAU / USD soft. Hot print supports SELL XAU. " +
          "Wait for spike exhaustion, then trade continuation or failed break of pre-PPI level on M1–M5.";
      }
      if (alert) alert.textContent = "PPI RELEASED";
      if (detail) detail.textContent = "Manage risk · wait for structure";
    }
  }

  function enhanceEventMode() {
    if (!isPpiWindow()) return;
    var title = $("event-title");
    var time = $("event-time");
    var plan = $("event-plan");
    var planText = $("event-plan-text");
    var post = $("event-post");
    var bias = $("event-bias");
    var move = $("event-move");
    var fake = $("event-fakeout");
    var bannerLean = $("ppi-banner-lean");
    var m = minsToPpi();

    if (title) title.textContent = "PPI · Producer Prices (Nov data)";
    if (time) time.textContent = "Tue 15 Dec 2026 · 08:30 ET · 15:30 SAST";
    if (fake) fake.textContent = "HIGH";
    if (move) move.textContent = "XAU primary · soft = gold bid · hot = gold pressured";

    if (m > 25) {
      if (bias) { bias.textContent = "PREPARE"; bias.className = "font-semibold text-sm"; }
      if (plan) plan.innerHTML = 'PPI TODAY — <span class="text-accent">mark levels · size down</span>';
      if (planText) {
        planText.textContent =
          "Consensus soft (headline ~−0.2%/−0.1%, prev +0.3%; core ~+0.2%). Gold primary. Max 1 starter. Fixed SL.";
      }
      if (post) post.textContent = "After print: wait for first reaction, then trade continuation or failed break.";
      if (bannerLean) bannerLean.textContent = "Gold primary · soft → BUY · hot → SELL · 1 pos max";
    } else if (m > 0) {
      if (bias) {
        bias.innerHTML = '<span class="buy">LEAN BUY XAU</span>';
        bias.className = "font-semibold text-sm";
      }
      if (plan) plan.innerHTML = 'PRIMARY LEAN: <span class="buy">BUY GOLD</span> on soft PPI';
      if (planText) {
        planText.innerHTML =
          "Consensus: headline <strong>~−0.2% / −0.1%</strong> (prev +0.3%) · core <strong>~+0.2%</strong>. " +
          "<strong>Soft</strong> (at/below forecast) → <span class=\"buy\">BUY XAU</span>. " +
          "<strong>Hot</strong> (headline ≥0.1% or core ≥0.3%) → <span class=\"sell\">SELL XAU</span>. " +
          "Do not chase the first tick. 1 position max. Fixed SL. Signal-only — not an order.";
      }
      if (post) {
        post.textContent =
          "First 30–90 seconds = noise. Let the spike print, then ride continuation or failed break of pre-PPI level.";
      }
      if (bannerLean) {
        bannerLean.innerHTML =
          '<span class="buy font-semibold">LEAN BUY XAU</span> on soft · SELL on hot';
      }
      forceCommandLean(m);
    } else if (m > -60) {
      if (bias) { bias.textContent = "MANAGE"; bias.className = "font-semibold text-sm high"; }
      if (plan) plan.innerHTML = 'POST-PPI — <span class="text-accent">trade the reaction</span>';
      if (planText) {
        planText.textContent =
          "Soft PPI = support for gold bid. Hot PPI = USD firm / gold pressure. Wait for structure on M1–M5.";
      }
      if (post) post.textContent = "Do not average. Protect with fixed invalidation.";
      if (bannerLean) bannerLean.textContent = "PPI OUT — manage the reaction, do not chase";
      forceCommandLean(m);
    }
  }

  function boot() {
    if (!isPpiWindow()) return;
    injectBanner();
    enhanceEventMode();
    setInterval(function () {
      tickCountdown();
      enhanceEventMode();
    }, 1000);
    setTimeout(enhanceEventMode, 800);
    setTimeout(enhanceEventMode, 2200);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
