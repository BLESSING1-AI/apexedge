/** ApexEdge calendar feed — loads events, no heavy UI */
(function () {
  var state = { lastFetch: 0, events: [] };

  function mapApiEvent(ev) {
    var t = new Date(ev.time || ev.datetime || 0).getTime();
    if (!t || isNaN(t)) return null;
    var dt = new Date(t);
    return {
      date: dt.toISOString().slice(0, 10),
      time: dt.toISOString().slice(11, 16),
      event: ev.name || ev.event || "Event",
      datetime: dt.toISOString(),
      timestamp: t,
      currency: ev.currency || ev.country || "",
      importance: String(ev.importance || "").toUpperCase() || "MEDIUM",
      actual: ev.actual,
      forecast: ev.forecast,
      previous: ev.previous
    };
  }

  async function pullCalendar(force) {
    var now = Date.now();
    if (!force && now - state.lastFetch < 30000 && state.events.length) return state.events;
    try {
      var r = await fetch("/api/calendar?_=" + now, { cache: "no-store" });
      var d = await r.json();
      var raw = (d && (d.events || d.items)) || [];
      var mapped = raw.map(mapApiEvent).filter(Boolean);
      mapped.sort(function (a, b) {
        return a.timestamp - b.timestamp;
      });
      state.events = mapped;
      state.lastFetch = now;
      window._aeLastCalendarEvents = mapped.map(function (e) {
        return {
          name: e.event,
          event: e.event,
          time: e.datetime,
          datetime: e.datetime,
          timestamp: e.timestamp,
          currency: e.currency,
          importance: e.importance,
          actual: e.actual,
          forecast: e.forecast,
          previous: e.previous
        };
      });
      window.ALL_EVENTS = window._aeLastCalendarEvents.slice();
      window.getUpcomingEvents = function () {
        var n = Date.now();
        return (window.ALL_EVENTS || []).filter(function (e) {
          return new Date(e.datetime).getTime() > n - 30 * 60000;
        });
      };
      return mapped;
    } catch (e) {
      return state.events;
    }
  }

  function boot() {
    pullCalendar(true);
    setInterval(function () {
      pullCalendar(false);
    }, 60000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
