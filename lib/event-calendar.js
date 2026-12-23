/** High-impact event context for AETHER scan. SIGNAL-ONLY. */
var CURATED = [
  { id: "PCE_2026_12", name: "PCE Price Index", type: "PCE", timeUtc: "2026-12-23T13:30:00.000Z", impact: "CRITICAL" },
  { id: "GDP_2026_Q3", name: "GDP (Third Estimate)", type: "GDP", timeUtc: "2026-12-23T13:30:00.000Z", impact: "HIGH" },
  { id: "NFP_2027_01", name: "Nonfarm Payrolls (NFP)", type: "NFP", timeUtc: "2027-01-08T13:30:00.000Z", impact: "CRITICAL" },
  { id: "CPI_2027_01", name: "Consumer Price Index (CPI)", type: "CPI", timeUtc: "2027-01-13T13:30:00.000Z", impact: "CRITICAL" },
  { id: "PPI_2027_01", name: "Producer Price Index (PPI)", type: "PPI", timeUtc: "2027-01-14T13:30:00.000Z", impact: "HIGH" },
  { id: "FOMC_2027_01", name: "FOMC Rate Decision", type: "FOMC", timeUtc: "2027-01-27T19:00:00.000Z", impact: "CRITICAL" }
];
function toSastLabel(iso) {
  var d = new Date(iso);
  try {
    return d.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) + " SAST";
  } catch (e) { return d.toISOString(); }
}
function phaseFromMins(mins) {
  if (mins == null || isNaN(mins)) return "NONE";
  if (mins > 240) return "SCHEDULED";
  if (mins > 60) return "APPROACHING";
  if (mins > 15) return "PREPARE";
  if (mins > 0) return "RELEASE_WINDOW";
  if (mins > -5) return "INITIAL_SPIKE";
  if (mins > -30) return "REACTION";
  if (mins > -120) return "POST_EVENT";
  return "SESSION";
}
function policyForPhase(phase) {
  if (phase === "PREPARE" || phase === "RELEASE_WINDOW") return { allowNewSignals: false, mode: "BLACKOUT", reason: "High-impact release window" };
  if (phase === "INITIAL_SPIKE" || phase === "REACTION") return { allowNewSignals: true, mode: "EVENT_REACTION", reason: "Post-release reaction" };
  return { allowNewSignals: true, mode: "NORMAL", reason: null };
}
async function getEventContext(symbol) {
  var now = Date.now();
  var events = CURATED.map(function (c) {
    var ts = new Date(c.timeUtc).getTime();
    return { id: c.id, name: c.name, type: c.type, impact: c.impact, timeUtc: c.timeUtc, timestamp: ts, timeSast: toSastLabel(c.timeUtc) };
  });
  var nearest = null, best = Infinity;
  for (var i = 0; i < events.length; i++) {
    var m = Math.abs((events[i].timestamp - now) / 60000);
    if (m < best && events[i].timestamp > now - 3 * 3600000 && events[i].timestamp < now + 72 * 3600000) {
      best = m; nearest = events[i];
    }
  }
  if (!nearest) return { hasEvent: false, phase: "NONE", policy: { allowNewSignals: true, mode: "NORMAL", reason: null }, nearest: null, upcoming: [] };
  var mins = (nearest.timestamp - now) / 60000;
  var phase = phaseFromMins(mins);
  return { hasEvent: true, phase: phase, minutesToEvent: mins, policy: policyForPhase(phase), nearest: nearest, upcoming: events.filter(function (e) { return e.timestamp >= now; }).slice(0, 8) };
}
module.exports = { getEventContext: getEventContext, phaseFromMins: phaseFromMins, CURATED: CURATED };
