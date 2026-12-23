/**
 * Event desk — banner + Events tab only.
 * Does NOT touch Command action/confidence (that caused LEAN BUY @ 53 flicker).
 */
(function () {
  var TODAY_ISO = "2026-12-23T13:30:00.000Z";
  var TODAY_END = "2026-12-23T16:30:00.000Z";
  var CALENDAR = [
    { d: "2026-12-23", t: "15:30 SAST", name: "PCE + GDP", impact: "HIGH", note: "Core PCE primary" },
    { d: "2027-01-08", t: "15:30 SAST", name: "NFP", impact: "HIGH", note: "Jobs" },
    { d: "2027-01-13", t: "15:30 SAST", name: "CPI", impact: "HIGH", note: "Inflation" },
    { d: "2027-01-14", t: "15:30 SAST", name: "PPI", impact: "HIGH", note: "Pipeline" },
    { d: "2027-01-27", t: "21:00 SAST", name: "FOMC", impact: "HIGH", note: "Rates" }
  ];
  function $(id) { return document.getElementById(id); }
  function minsTo(iso) { return (new Date(iso).getTime() - Date.now()) / 60000; }
  function isTodayWindow() {
    var now = Date.now();
    return now >= new Date(TODAY_ISO).getTime() - 6 * 3600 * 1000 && now <= new Date(TODAY_END).getTime();
  }
  function renderCalendar() {
    var body = $("calendar-body");
    if (!body) return;
    body.innerHTML = CALENDAR.map(function (e) {
      return '<tr><td class="px-3 py-2 mono text-xs">' + e.d + '</td><td class="px-3 py-2 text-xs">' + e.t +
        '</td><td class="px-3 py-2 text-sm">' + e.name + '</td><td class="px-3 py-2 text-xs high">' + e.impact +
        '</td><td class="px-3 py-2 text-xs text-muted">' + e.note + '</td></tr>';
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
      '<div class="min-w-0"><div class="text-[10px] uppercase tracking-wider text-accent font-semibold">PCE + GDP · TODAY</div>' +
      '<div class="text-sm font-semibold">Wed 23 Dec · 15:30 SAST · Core PCE primary</div>' +
      '<div class="text-[11px] text-muted">Banner only · Command uses AETHER scan (conf ≥ 75)</div></div>' +
      '<div class="text-right shrink-0"><div class="text-[10px] text-muted uppercase">Countdown</div>' +
      '<div class="mono text-sm font-semibold" id="event-countdown">—</div></div></div>';
    header.appendChild(bar);
  }
  function tick() {
    var m = minsTo(TODAY_ISO);
    var el = $("event-countdown");
    var text = m > 0 ? (Math.floor(m) + "m " + Math.floor((m * 60) % 60) + "s") : (m > -60 ? "LIVE" : "—");
    if (el) el.textContent = text;
  }
  function enhanceEventsTabOnly() {
    var title = $("event-title"), time = $("event-time"), plan = $("event-plan"), planText = $("event-plan-text");
    var bias = $("event-bias"), move = $("event-move"), fake = $("event-fakeout"), post = $("event-post");
    if (!isTodayWindow()) {
      if (title) title.textContent = "Next · Jan 2027";
      if (time) time.textContent = "NFP 8 Jan · CPI 13 Jan · FOMC 27 Jan";
      if (bias) bias.textContent = "MONITOR";
      if (planText) planText.textContent = "Full setups from AETHER Command (conf ≥ 75).";
      return;
    }
    var m = minsTo(TODAY_ISO);
    if (title) title.textContent = "PCE + GDP · 23 Dec 2026";
    if (time) time.textContent = "15:30 SAST · Core PCE primary";
    if (fake) fake.textContent = "HIGH";
    if (move) move.textContent = "XAU around core PCE";
    if (bias) { bias.textContent = "EVENT BIAS"; bias.className = "font-semibold text-sm high"; }
    if (plan) plan.textContent = "Soft core often supports gold · hot pressures gold";
    if (planText) planText.textContent = "Events tab context only. Command shows AETHER scan. Wait print. Signal-only.";
    if (post) post.textContent = m > 0 ? "Wait first 30–90s after print." : "Trade reaction on structure.";
  }
  function boot() {
    renderCalendar();
    if (isTodayWindow()) injectBanner();
    enhanceEventsTabOnly();
    tick();
    setInterval(function () { tick(); enhanceEventsTabOnly(); }, 1000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
