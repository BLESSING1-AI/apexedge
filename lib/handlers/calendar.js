/** ApexEdge economic calendar proxy with keyless fallbacks */
var feed = require("../calendar-feed");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  try {
    var q = req.query || {};
    var pack = await feed.loadCalendar({ includeMedium: q.medium === "1" || q.medium === "true" });
    res.setHeader("Cache-Control", pack.degraded ? "no-store" : "s-maxage=60, stale-while-revalidate=180");
    return res.status(200).json({
      ok: true,
      degraded: pack.degraded,
      sources: pack.sources,
      count: pack.events.length,
      events: pack.events,
      error: pack.degraded ? "Live calendar unavailable — showing curated high-impact events" : null,
      updatedAt: pack.updatedAt
    });
  } catch (err) {
    var fallback = feed.withIsmFallback(feed.curatedEvents());
    return res.status(200).json({
      ok: true,
      degraded: true,
      sources: ["curated"],
      error: "Live calendar unavailable — showing curated high-impact events",
      count: fallback.length,
      events: fallback,
      updatedAt: new Date().toISOString()
    });
  }
};
