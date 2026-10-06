/**
 * ApexEdge boot — shared calendar + harvest + news phase
 * Keeps ALL_EVENTS / _aeLastCalendarEvents filled for Harvest & Terminal.
 */
(function (global) {
  "use strict";

  var state = { lastCal: 0, events: [], timer: null };

  function normalize(ev) {
    if (!ev) return null;
    var t = Number(ev.timestamp) || new Date(ev.time || ev.datetime || 0).getTime();
    if (!t || isNaN(t)) return null;
    var dt = new Date(t);
    return {
      id: ev.id || null,
      name: ev.name || ev.event || ev.title || "Event",
      event: ev.name || ev.event || ev.title || "Event",
      time: ev.time || dt.toISOString(),
      datetime: ev.datetime || dt.toISOString(),
      timestamp: t,
      currency: ev.currency || ev.country || "",
      country: ev.country || ev.currency || "",
      importance: String(ev.importance || ev.impact || "").toUpperCase() || "MEDIUM",
      actual: ev.actual,
      forecast: ev.forecast,
      previous: ev.previous,
      source: ev.source || null
    };
  }

  async function pullCalendar(force) {
    var now = Date.now();
    if (!force && now - state.lastCal < 45000 && state.events.length) return state.events;
    try {
      var r = await fetch("/api/calendar?_=" + now);
      var d = await r.json();
      var raw = (d && (d.events || d.data)) || [];
      var list = [];
      for (var i = 0; i < raw.length; i++) {
        var n = normalize(raw[i]);
        if (n) list.push(n);
      }
      list.sort(function (a, b) {
        return a.timestamp - b.timestamp;
      });
      state.events = list;
      state.lastCal = now;
      global.ALL_EVENTS = list;
      global._aeLastCalendarEvents = list;
      return list;
    } catch (e) {
      return state.events;
    }
  }

  /** News phase for PA / entry engine: NORMAL | APPROACHING | IMMINENT | LIVE | POST */
  function newsPhase(windowMins) {
    windowMins = windowMins || 90;
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var now = Date.now();
    var nearest = null;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var ts = e.timestamp || new Date(e.datetime || e.time || 0).getTime();
      if (!ts) continue;
      var imp = String(e.importance || "").toUpperCase();
      var high = imp === "HIGH" || imp === "CRITICAL" || /NFP|CPI|FOMC|PCE|PAYROLL/i.test(e.name || e.event || "");
      if (!high) continue;
      var mins = (ts - now) / 60000;
      if (mins < -60 || mins > windowMins) continue;
      if (!nearest || Math.abs(mins) < Math.abs((nearest.timestamp - now) / 60000))
        nearest = Object.assign({}, e, { timestamp: ts, _mins: mins });
    }
    if (!nearest) return "NORMAL";
    var m = nearest._mins;
    if (m > 30) return "APPROACHING";
    if (m > 5) return "APPROACHING";
    if (m > 0) return "IMMINENT";
    if (m > -15) return "LIVE";
    if (m > -45) return "POST";
    return "NORMAL";
  }

  function runHarvest() {
    if (!global.ApexEventHarvest || typeof global.ApexEventHarvest.run !== "function") return;
    var term = global.ApexTerminal && global.ApexTerminal.state;
    try {
      global.ApexEventHarvest.run({
        symbol: (term && term.symbol) || "XAUUSD",
        analysis: term && term.analysis,
        candles: term && term.candles,
        price: term && term.quote && term.quote.price
      });
    } catch (e) {}
  }

  function tick() {
    pullCalendar(false).then(function () {
      runHarvest();
    });
  }

  function start() {
    pullCalendar(true).then(function () {
      runHarvest();
    });
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(tick, 30000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  global.apexNewsPhase = newsPhase;
  global.ApexBoot = {
    pullCalendar: pullCalendar,
    newsPhase: newsPhase,
    runHarvest: runHarvest,
    getEvents: function () {
      return state.events;
    }
  };
})(typeof window !== "undefined" ? window : this);
