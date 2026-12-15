/**
 * ApexEdge AETHER X — High-impact events API
 * GET /api/aether-events?symbol=XAUUSD
 * Returns nearest NFP/CPI/PPI/FOMC/PCE context in SAST.
 */
var eventCalendar = require("../lib/event-calendar");

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });

  try {
    var symbol = String((req.query && req.query.symbol) || "XAUUSD").toUpperCase();
    if (symbol !== "XAUUSD" && symbol !== "BTCUSD") symbol = "XAUUSD";

    var ctx = await eventCalendar.getEventContext(symbol);
    var all = await eventCalendar.loadEvents();
    var now = Date.now();
    var upcoming = all
      .filter(function (e) {
        return e.timestamp >= now - 2 * 3600000 && (e.impact === "CRITICAL" || e.impact === "HIGH");
      })
      .slice(0, 12);

    return res.status(200).json({
      ok: true,
      symbol: symbol,
      context: ctx,
      upcoming: upcoming,
      focus: ["NFP", "CPI", "PPI", "FOMC", "PCE", "RETAIL", "GDP"],
      displayTimezone: "Africa/Johannesburg",
      signalOnly: true,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err.message || err) });
  }
};
