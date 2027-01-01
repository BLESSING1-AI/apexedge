/** ApexEdge economic calendar proxy with curated fallback */
var eventCalendar = require("../lib/event-calendar");

function curatedEvents() {
  var now = Date.now();
  return (eventCalendar.CURATED || [])
    .map(function (e) {
      var ts = new Date(e.timeUtc).getTime();
      return {
        id: e.id,
        time: e.timeUtc,
        timestamp: ts,
        country: "US",
        currency: "USD",
        name: e.name,
        importance: String(e.impact || "HIGH").toUpperCase(),
        actual: null,
        forecast: null,
        previous: null,
        unit: "",
        source: "curated",
        timeSast: null
      };
    })
    .filter(function (e) {
      return e.timestamp > now - 6 * 3600 * 1000;
    })
    .sort(function (a, b) {
      return a.timestamp - b.timestamp;
    });
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  try {
    const url = "https://biquote.io/api/calendar?importance=high&countries=US,EU,GB,JP,AU,CA,NZ,CH";
    const response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "ApexEdge/2.0" }
    });
    if (!response.ok) throw new Error("Upstream status " + response.status);
    const data = await response.json();
    const events = Array.isArray(data) ? data : data.events || [];
    const now = Date.now();
    const normalized = events
      .map(function (e) {
        const time = e.time || e.datetime || e.date;
        const ts = time ? new Date(time).getTime() : 0;
        return {
          id: e.eventId || e.id || null,
          time: time,
          timestamp: ts,
          country: e.countryCode || e.country || "",
          currency: e.currency || "",
          name: e.name || e.event || "Event",
          importance: String(e.importance || "high").toUpperCase(),
          actual: e.actual != null ? e.actual : null,
          forecast: e.forecast != null ? e.forecast : null,
          previous: e.previous != null ? e.previous : null,
          unit: e.unit || "",
          source: e.source || "live"
        };
      })
      .filter(function (e) {
        return e.timestamp > now - 6 * 3600 * 1000;
      })
      .sort(function (a, b) {
        return a.timestamp - b.timestamp;
      })
      .slice(0, 40);

    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");
    return res.status(200).json({
      ok: true,
      degraded: false,
      count: normalized.length,
      events: normalized,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    var fallback = curatedEvents();
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      ok: true,
      degraded: true,
      error: "Live calendar unavailable — showing curated high-impact events",
      count: fallback.length,
      events: fallback,
      updatedAt: new Date().toISOString()
    });
  }
};
