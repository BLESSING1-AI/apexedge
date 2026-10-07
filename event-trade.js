/** ApexEdge Event Desk — calendar + feed for Event↔Thesis intelligence */
(function () {
  var state = { lastFetch: 0, events: [] };
  function $(id) {
    return document.getElementById(id);
  }

  function ensureShell() {
    var root = $("events-root");
    if (!root) return null;
    if (root.getAttribute("data-ready") === "4") return root;
    root.innerHTML =
      '<div class="space-y-3">' +
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div><div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Event Desk</div>' +
      '<div class="text-xs text-muted">Live economic calendar · auto-refreshes</div></div>' +
      '<button type="button" id="evt-refresh" class="btn active text-xs">Refresh calendar</button></div>' +
      '<div class="panel rounded-lg p-3 space-y-2" id="evt-next-card">' +
      '<div class="text-[10px] text-muted uppercase">Next high-impact</div>' +
      '<div class="text-lg font-bold" id="evt-title">Loading…</div>' +
      '<div class="text-xs text-muted mono" id="evt-when">—</div>' +
      '<div class="text-sm" id="evt-detail">—</div>' +
      '<div class="grid grid-cols-2 gap-2 text-xs mt-2" id="evt-print-stats"></div></div>' +
      '<div class="panel rounded-lg p-3"><div class="text-[10px] uppercase text-accent font-semibold mb-2">Upcoming</div>' +
      '<div id="evt-list" class="space-y-2 text-sm"></div></div>' +
      '<p class="text-[10px] text-muted" id="evt-meta">—</p></div>';
    root.setAttribute("data-ready", "4");
    var btn = $("evt-refresh");
    if (btn)
      btn.onclick = function () {
        pullCalendar(true).then(renderAll);
      };
    return root;
  }

  function mapApiEvent(ev) {
    var t = new Date(ev.time || ev.datetime || 0).getTime();
    if (!t || isNaN(t)) return null;
    var dt = new Date(t);
    return {
      date: dt.toISOString().slice(0, 10),
      time: dt.toISOString().slice(11, 16),
      event: ev.name || ev.event || ev.title || "Event",
      datetime: dt.toISOString(),
      timestamp: t,
      currency: ev.currency || ev.country || "",
      importance: String(ev.importance || ev.impact || "").toUpperCase() || "MEDIUM",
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
      state.updatedAt = (d && d.updatedAt) || new Date().toISOString();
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
      if (window.ApexEventIntelligence && window.ApexEventIntelligence.setNewsFeed) {
        window.ApexEventIntelligence.setNewsFeed(true, null);
      }
      window.ALL_EVENTS = mapped.map(function (e) {
        return {
          date: e.date,
          time: e.time,
          event: e.event,
          datetime: e.datetime,
          currency: e.currency,
          actual: e.actual,
          forecast: e.forecast,
          previous: e.previous,
          importance: e.importance
        };
      });
      window.getUpcomingEvents = function () {
        var n = Date.now();
        return (window.ALL_EVENTS || []).filter(function (e) {
          return new Date(e.datetime).getTime() > n - 30 * 60000;
        });
      };
      window.getNextEvent = function () {
        var u = window.getUpcomingEvents();
        return u.length ? u[0] : null;
      };
      return mapped;
    } catch (e) {
      console.error("calendar pull", e);
      if (window.ApexEventIntelligence && window.ApexEventIntelligence.setNewsFeed) {
        window.ApexEventIntelligence.setNewsFeed(false, e.message || "calendar error");
      }
      return state.events;
    }
  }

  function classifyLevel(e) {
    if (window.ApexEventIntelligence && window.ApexEventIntelligence.classifyEvent) {
      return window.ApexEventIntelligence.classifyEvent({
        name: e.event,
        importance: e.importance,
        currency: e.currency
      }).level;
    }
    var n = String(e.event || "").toUpperCase();
    if (/NFP|NON-?FARM|CPI|FOMC|PCE|PAYROLL/.test(n)) return "CRITICAL";
    if (e.importance === "HIGH" || e.importance === "3") return "HIGH";
    if (e.importance === "MEDIUM" || e.importance === "2") return "MEDIUM";
    return e.importance || "MEDIUM";
  }

  function nextHighImpact() {
    var now = Date.now();
    var list = state.events.filter(function (e) {
      if (e.timestamp < now - 45 * 60000) return false;
      var usd = !e.currency || /USD|US/i.test(e.currency);
      if (!usd) return false;
      var lvl = classifyLevel(e);
      return lvl === "HIGH" || lvl === "CRITICAL" || e.importance === "HIGH";
    });
    list.sort(function (a, b) {
      return a.timestamp - b.timestamp;
    });
    return list[0] || null;
  }

  function paintCalendarBody() {
    var body = $("calendar-body");
    if (!body) return;
    var now = Date.now();
    var rows = state.events
      .filter(function (e) {
        return e.timestamp > now - 6 * 3600 * 1000;
      })
      .slice(0, 24);
    if (!rows.length) {
      body.innerHTML =
        '<tr><td class="py-2 text-muted text-xs">No events loaded. Tap Refresh calendar.</td></tr>';
      return;
    }
    body.innerHTML = rows
      .map(function (e) {
        var m = Math.round((e.timestamp - now) / 60000);
        var when = m >= 0 ? m + "m" : Math.abs(m) + "m ago";
        var lvl = classifyLevel(e);
        return (
          "<tr class=\"border-b border-border\">" +
          '<td class="py-2 pr-2 align-top">' +
          '<div class="font-medium text-xs">' +
          e.event +
          "</div>" +
          '<div class="text-[10px] text-muted mono">' +
          e.date +
          " " +
          e.time +
          " UTC · " +
          (e.currency || "") +
          "</div></td>" +
          '<td class="py-2 text-right align-top text-[11px]">' +
          "<div class=\"font-semibold\">" +
          lvl +
          "</div>" +
          '<div class="text-muted">' +
          when +
          "</div>" +
          '<div class="text-[10px] mono text-muted">A ' +
          (e.actual != null ? e.actual : "—") +
          " · F " +
          (e.forecast != null ? e.forecast : "—") +
          " · P " +
          (e.previous != null ? e.previous : "—") +
          "</div></td></tr>"
        );
      })
      .join("");
  }

  function renderAll() {
    ensureShell();
    try {
      if (window.ApexTerminal && typeof window.ApexTerminal.runEventIntel === "function") {
        window.ApexTerminal.runEventIntel();
      }
    } catch (e0) {}
    try {
      if (window.ApexEventHarvest && typeof window.ApexEventHarvest.run === "function") {
        window.ApexEventHarvest.run({});
      }
    } catch (e1) {}

    var next = nextHighImpact();
    var title = $("evt-title");
    var when = $("evt-when");
    var detail = $("evt-detail");
    var stats = $("evt-print-stats");
    var list = $("evt-list");
    var meta = $("evt-meta");

    if (!next) {
      if (title) title.textContent = state.events.length
        ? "No upcoming high-impact USD events"
        : "Calendar loading…";
      if (when)
        when.textContent = state.lastFetch
          ? "Last pull " + new Date(state.lastFetch).toLocaleString()
          : "—";
      if (detail)
        detail.textContent =
          state.events.length
            ? "Medium-impact items may still appear in the list below."
            : "Waiting for calendar feed…";
      if (stats) stats.innerHTML = "";
    } else {
      var mins = Math.round((next.timestamp - Date.now()) / 60000);
      var lvl = classifyLevel(next);
      if (title) title.textContent = next.event;
      if (when) {
        when.textContent =
          next.date +
          " · " +
          next.time +
          " UTC · " +
          (mins >= 0 ? mins + "m to release" : Math.abs(mins) + "m ago") +
          " · " +
          lvl +
          (next.currency ? " · " + next.currency : "");
      }
      if (detail) {
        detail.textContent =
          "Impact " +
          lvl +
          ". Actual updates after the print. Harvest uses this event for timing only — not a guaranteed direction.";
      }
      if (stats) {
        function cell(k, v) {
          return (
            '<div class="rounded border border-border px-2 py-1"><div class="text-[9px] text-muted">' +
            k +
            '</div><div class="font-semibold mono">' +
            (v != null && v !== "" ? v : "—") +
            "</div></div>"
          );
        }
        stats.innerHTML =
          cell("Actual", next.actual) +
          cell("Forecast", next.forecast) +
          cell("Previous", next.previous) +
          cell("Impact", lvl);
      }
    }

    if (list) {
      var now = Date.now();
      var rows = state.events
        .filter(function (e) {
          return e.timestamp > now - 60 * 60000;
        })
        .slice(0, 20);
      if (!rows.length) {
        list.innerHTML =
          '<p class="text-xs text-muted">No events loaded. Tap Refresh calendar.</p>';
      } else {
        list.innerHTML = rows
          .map(function (e) {
            var m = Math.round((e.timestamp - now) / 60000);
            var whenStr = m >= 0 ? m + "m" : Math.abs(m) + "m ago";
            return (
              '<div class="flex justify-between gap-2 border-b border-border py-1.5">' +
              '<div class="min-w-0"><div class="font-medium truncate">' +
              e.event +
              "</div>" +
              '<div class="text-[10px] text-muted mono">' +
              e.date +
              " " +
              e.time +
              " UTC · " +
              (e.currency || "") +
              " · A " +
              (e.actual != null ? e.actual : "—") +
              " F " +
              (e.forecast != null ? e.forecast : "—") +
              "</div></div>" +
              '<div class="text-right shrink-0"><div class="text-[11px] font-semibold">' +
              classifyLevel(e) +
              "</div>" +
              '<div class="text-[10px] text-muted">' +
              whenStr +
              "</div></div></div>"
            );
          })
          .join("");
      }
    }

    if (meta) {
      meta.textContent =
        (state.events.length || 0) +
        " events · updated " +
        (state.updatedAt
          ? new Date(state.updatedAt).toLocaleString()
          : state.lastFetch
            ? new Date(state.lastFetch).toLocaleString()
            : "—");
    }

    paintCalendarBody();
  }

  function boot() {
    ensureShell();
    pullCalendar(true).then(renderAll);
    setInterval(function () {
      pullCalendar(false).then(renderAll);
    }, 45000);
    setInterval(renderAll, 10000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
