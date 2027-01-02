/**
 * Keyless high-impact calendar: biquote, then Forex Factory weekly JSON, then curated fallback.
 */
var eventCalendar = require("./event-calendar");
var rules = require("./news-rules");
var clock = require("./timeout");
var ism = require("./ism-schedule");
var CAL_CACHE = global.__APEX_CALENDAR_CACHE__ || (global.__APEX_CALENDAR_CACHE__ = {});

var HIGH_RE =
  /NFP|NONFARM|NON-FARM|PAYROLL|FOMC|FEDERAL FUNDS|FED CHAIR|POWELL|CPI|PPI|PCE|GDP|RETAIL SALES|UNEMPLOYMENT|AVERAGE HOURLY|JOBLESS|CLAIM|ISM|PMI|JOLTS|RATE DECISION|INTEREST RATE/i;

function isUsd(e) {
  var currency = String((e && e.currency) || "").toUpperCase();
  var country = String((e && e.country) || "").toUpperCase();
  return currency === "USD" || country === "US" || country === "USD";
}

function isHigh(e) {
  var imp = String((e && e.importance) || "").toUpperCase();
  if (imp === "LOW" || imp === "MEDIUM" || imp === "HOLIDAY") return false;
  if (imp === "HIGH" || imp === "CRITICAL" || imp === "RED") return true;
  return HIGH_RE.test((e && e.name) || "");
}

function isMediumUsd(e) {
  if (!isUsd(e)) return false;
  var imp = String((e && e.importance) || "").toUpperCase();
  return imp === "MEDIUM" || imp === "MODERATE";
}

function isDeskEvent(e, includeMedium) {
  if (!isUsd(e)) return false;
  if (isHigh(e)) return true;
  return !!includeMedium && isMediumUsd(e);
}

function withIsmFallback(events) {
  return ism.mergeInto(events || [], ism.eventsAround(Date.now()).map(normalize));
}

function curatedEvents() {
  var now = Date.now();
  return (eventCalendar.CURATED || []).map(function (e) {
    var ts = new Date(e.timeUtc).getTime();
    return normalize({
      id: e.id,
      time: e.timeUtc,
      timestamp: ts,
      country: "US",
      currency: "USD",
      name: e.name,
      importance: e.impact || "HIGH",
      source: "curated"
    });
  }).filter(function (e) {
    return e.timestamp > now - 12 * 3600 * 1000;
  });
}

function normalize(e) {
  var time = e.time || e.datetime || e.date;
  var ts = e.timestamp || (time ? new Date(time).getTime() : 0);
  return {
    id: e.id || e.eventId || (e.name || e.title || "event") + ":" + ts,
    time: time || (ts ? new Date(ts).toISOString() : null),
    timestamp: ts,
    country: e.countryCode || e.country || "",
    currency: e.currency || e.country || "",
    name: e.name || e.event || e.title || "Event",
    importance: String(e.importance || e.impact || "HIGH").toUpperCase(),
    actual: e.actual != null && e.actual !== "" ? e.actual : null,
    forecast: e.forecast != null && e.forecast !== "" ? e.forecast : null,
    previous: e.previous != null && e.previous !== "" ? e.previous : null,
    unit: e.unit || "",
    source: e.source || "live",
    type: rules.classify(e.name || e.title || "")
  };
}


async function fetchJson(url) {
  var r = await clock.fetchWithTimeout(url, { headers: { Accept: "application/json", "User-Agent": "ApexEdge/2.0" } }, 4000);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function fromBiquote() {
  var data = await fetchJson("https://biquote.io/api/calendar?countries=US");
  var events = Array.isArray(data) ? data : data.events || [];
  return events.map(function (e) {
    return normalize({
      id: e.eventId || e.id,
      time: e.time || e.datetime || e.date,
      country: e.countryCode || e.country,
      currency: e.currency,
      name: e.name || e.event,
      importance: e.importance,
      actual: e.actual,
      forecast: e.forecast,
      previous: e.previous,
      unit: e.unit,
      source: "biquote"
    });
  });
}

function mapForexFactory(data) {
  var events = Array.isArray(data) ? data : [];
  return events.map(function (e) {
    return normalize({
      id: "ff:" + (e.title || "") + ":" + (e.date || ""),
      time: e.date,
      country: e.country,
      currency: e.country,
      name: e.title,
      importance: e.impact,
      actual: e.actual,
      forecast: e.forecast,
      previous: e.previous,
      source: "forexfactory"
    });
  });
}

async function fromForexFactory() {
  return mapForexFactory(await fetchJson("https://nfs.faireconomy.media/ff_calendar_thisweek.json"));
}

async function fromForexFactoryNextWeek() {
  return mapForexFactory(await fetchJson("https://nfs.faireconomy.media/ff_calendar_nextweek.json"));
}

function merge(lists) {
  var map = {};
  lists.forEach(function (list) {
    (list || []).forEach(function (e) {
      if (!e.timestamp) return;
      var key = (e.currency || "") + "|" + String(e.name || "").toLowerCase() + "|" + Math.round(e.timestamp / 60000);
      var prev = map[key];
      if (!prev) map[key] = e;
      else {
        map[key] = Object.assign({}, prev, {
          actual: e.actual != null ? e.actual : prev.actual,
          forecast: e.forecast != null ? e.forecast : prev.forecast,
          previous: e.previous != null ? e.previous : prev.previous
        });
      }
    });
  });
  return Object.keys(map)
    .map(function (k) {
      return map[k];
    })
    .sort(function (a, b) {
      return a.timestamp - b.timestamp;
    });
}

async function loadCalendar(opts) {
  opts = opts || {};
  var includeMedium = !!opts.includeMedium;
  var cacheKey = includeMedium ? "medium" : "high";
  var cached = CAL_CACHE[cacheKey];
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.pack;
  var now = Date.now();
  var sources = [];
  var lists = [];
  var fetched = await Promise.all([
    fromBiquote().then(function (rows) { return { source: "biquote", rows: rows }; }).catch(function () { return null; }),
    fromForexFactory().then(function (rows) { return { source: "forexfactory", rows: rows }; }).catch(function () { return null; }),
    fromForexFactoryNextWeek().then(function (rows) { return { source: "forexfactory-nextweek", rows: rows }; }).catch(function () { return null; })
  ]);
  fetched.forEach(function (item) {
    if (!item) return;
    lists.push(item.rows);
    sources.push(item.source);
  });
  var scheduled = ism.eventsAround(now).map(normalize);
  var events = ism.mergeInto(merge(lists), scheduled)
    .filter(function (e) {
      return isDeskEvent(e, includeMedium);
    })
    .filter(function (e) {
      return e.timestamp > now - 18 * 3600 * 1000 && e.timestamp < now + 14 * 24 * 3600 * 1000;
    })
    .slice(0, 60);
  if (scheduled.length && sources.indexOf("ism-schedule") === -1) sources.push("ism-schedule");
  var degraded = !events.length;
  if (!events.length) {
    events = ism.mergeInto(curatedEvents(), scheduled).filter(function (e) {
      return isDeskEvent(e, includeMedium);
    });
    sources = ["curated", "ism-schedule"];
  }
  var pack = {
    ok: true,
    degraded: degraded,
    sources: sources,
    events: events,
    updatedAt: new Date().toISOString()
  };
  if (events.length) CAL_CACHE[cacheKey] = { at: Date.now(), pack: pack };
  return pack;
}

module.exports = {
  loadCalendar: loadCalendar,
  curatedEvents: curatedEvents,
  normalize: normalize,
  isHigh: isHigh,
  isUsd: isUsd,
  isDeskEvent: isDeskEvent,
  merge: merge,
  withIsmFallback: withIsmFallback
};
