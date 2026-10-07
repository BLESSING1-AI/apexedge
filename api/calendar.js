/** ApexEdge economic calendar proxy — multi-source, always fresh */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  function normalizeImportance(raw) {
    var s = String(raw || "").toLowerCase();
    if (s === "3" || s === "high" || s === "critical" || s === "high impact") return "HIGH";
    if (s === "2" || s === "medium" || s === "med") return "MEDIUM";
    if (s === "1" || s === "low") return "LOW";
    if (s === "holiday") return "HOLIDAY";
    return s ? s.toUpperCase() : "MEDIUM";
  }

  function fromBiquote(row) {
    var time = row.time || row.datetime || row.date;
    var ts = time ? new Date(time).getTime() : 0;
    if (!ts || isNaN(ts)) return null;
    return {
      id: row.eventId || row.id || null,
      time: time,
      timestamp: ts,
      country: row.countryCode || row.country || "",
      currency: row.currency || row.countryCode || "",
      name: row.name || row.event || row.title || "Event",
      importance: normalizeImportance(row.importance || row.impact),
      actual: row.actual != null ? row.actual : null,
      forecast: row.forecast != null ? row.forecast : null,
      previous: row.previous != null ? row.previous : null,
      unit: row.unit || "",
      source: row.source || "biquote"
    };
  }

  function fromFF(row) {
    var time = row.date;
    var ts = time ? new Date(time).getTime() : 0;
    if (!ts || isNaN(ts)) return null;
    var country = String(row.country || "");
    var currency = country;
    if (country === "USD" || country === "United States") currency = "USD";
    return {
      id: "ff:" + ts + ":" + String(row.title || "").slice(0, 40),
      time: new Date(ts).toISOString(),
      timestamp: ts,
      country: country,
      currency: currency,
      name: row.title || "Event",
      importance: normalizeImportance(row.impact),
      actual: row.actual != null && row.actual !== "" ? row.actual : null,
      forecast: row.forecast != null && row.forecast !== "" ? row.forecast : null,
      previous: row.previous != null && row.previous !== "" ? row.previous : null,
      unit: "",
      source: "faireconomy"
    };
  }

  async function fetchJson(url) {
    var response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "ApexEdge/2.1" }
    });
    if (!response.ok) throw new Error("Upstream " + response.status + " " + url);
    return response.json();
  }

  try {
    var now = Date.now();
    var merged = [];
    var errors = [];

    // 1) Biquote high
    try {
      var high = await fetchJson(
        "https://biquote.io/api/calendar?importance=high&countries=US,EU,GB,JP,AU,CA,NZ,CH"
      );
      var highArr = Array.isArray(high) ? high : high.events || [];
      highArr.forEach(function (e) {
        var n = fromBiquote(e);
        if (n) merged.push(n);
      });
    } catch (e1) {
      errors.push(String(e1.message || e1));
    }

    // 2) Biquote medium (more coverage)
    try {
      var med = await fetchJson(
        "https://biquote.io/api/calendar?importance=medium&countries=US,EU,GB,JP,AU,CA"
      );
      var medArr = Array.isArray(med) ? med : med.events || [];
      medArr.forEach(function (e) {
        var n = fromBiquote(e);
        if (n) merged.push(n);
      });
    } catch (e2) {
      errors.push(String(e2.message || e2));
    }

    // 3) Fallback / enrich: Forex Factory weekly JSON
    try {
      var ff = await fetchJson("https://nfs.faireconomy.media/ff_calendar_thisweek.json");
      var ffArr = Array.isArray(ff) ? ff : [];
      ffArr.forEach(function (e) {
        var n = fromFF(e);
        if (n) merged.push(n);
      });
    } catch (e3) {
      errors.push(String(e3.message || e3));
    }

    // Dedupe by name+timestamp bucket (5 min)
    var seen = {};
    var unique = [];
    merged.forEach(function (e) {
      var bucket = Math.floor(e.timestamp / 300000);
      var key = bucket + "|" + String(e.name || "").toUpperCase().slice(0, 48);
      if (seen[key]) {
        // Prefer row with more print data
        var prev = seen[key];
        if (
          (e.actual != null && prev.actual == null) ||
          (e.forecast != null && prev.forecast == null)
        ) {
          var idx = unique.indexOf(prev);
          if (idx >= 0) unique[idx] = e;
          seen[key] = e;
        }
        return;
      }
      seen[key] = e;
      unique.push(e);
    });

    var normalized = unique
      .filter(function (e) {
        return e.timestamp > now - 12 * 3600 * 1000 && e.timestamp < now + 14 * 24 * 3600 * 1000;
      })
      .sort(function (a, b) {
        return a.timestamp - b.timestamp;
      })
      .slice(0, 80);

    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
    return res.status(200).json({
      ok: true,
      count: normalized.length,
      events: normalized,
      updatedAt: new Date().toISOString(),
      sources: ["biquote", "faireconomy"],
      warnings: errors.length ? errors : undefined
    });
  } catch (err) {
    console.error("Calendar proxy error:", err);
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({
      ok: false,
      error: "Failed to load calendar",
      events: [],
      updatedAt: new Date().toISOString()
    });
  }
};
