/**
 * ApexEdge AETHER X — High-Impact Economic Event Intelligence
 * Focus: NFP, CPI, PPI, FOMC, PCE, Retail Sales, GDP
 * Display timezone: Africa/Johannesburg (SAST). Store/compare in UTC.
 * SIGNAL-ONLY — no execution.
 */

var CRITICAL_PATTERNS = [
  { id: "NFP", re: /non-?farm|nfp|payrolls?|employment situation/i, impact: "CRITICAL", gold: "HIGH", btc: "MEDIUM" },
  { id: "CPI", re: /\bcpi\b|consumer price index/i, impact: "CRITICAL", gold: "HIGH", btc: "MEDIUM" },
  { id: "CORE_CPI", re: /core cpi/i, impact: "CRITICAL", gold: "HIGH", btc: "MEDIUM" },
  { id: "PPI", re: /\bppi\b|producer price index/i, impact: "HIGH", gold: "HIGH", btc: "MEDIUM" },
  { id: "CORE_PPI", re: /core ppi|ppi.*ex food|ppi.*excluding/i, impact: "HIGH", gold: "HIGH", btc: "MEDIUM" },
  { id: "FOMC", re: /fomc|federal funds|interest rate decision|fed rate decision/i, impact: "CRITICAL", gold: "HIGH", btc: "HIGH" },
  { id: "FOMC_PRESS", re: /fomc press|fed press conference|powell press/i, impact: "CRITICAL", gold: "HIGH", btc: "HIGH" },
  { id: "PCE", re: /\bpce\b|personal consumption|core pce/i, impact: "CRITICAL", gold: "HIGH", btc: "MEDIUM" },
  { id: "RETAIL", re: /retail sales/i, impact: "HIGH", gold: "MEDIUM", btc: "LOW" },
  { id: "GDP", re: /\bgdp\b|gross domestic product/i, impact: "HIGH", gold: "MEDIUM", btc: "MEDIUM" },
  { id: "CLAIMS", re: /jobless claims|initial claims|unemployment claims/i, impact: "MEDIUM", gold: "MEDIUM", btc: "LOW" },
  { id: "ISM", re: /\bism\b|pmi/i, impact: "MEDIUM", gold: "MEDIUM", btc: "LOW" }
];

/**
 * Curated fallback schedule (UTC ISO).
 * Updated for late Dec 2026 / early 2027 when live calendar fails.
 * Times: 13:30 UTC = 08:30 ET; 19:00 UTC = 14:00 ET (FOMC).
 */
var CURATED = [
  { id: "PPI_2026_12", name: "Producer Price Index (PPI)", type: "PPI", timeUtc: "2026-12-15T13:30:00.000Z", impact: "HIGH" },
  { id: "RETAIL_2026_12", name: "Retail Sales", type: "RETAIL", timeUtc: "2026-12-16T13:30:00.000Z", impact: "HIGH" },
  { id: "PCE_2026_12", name: "PCE Price Index", type: "PCE", timeUtc: "2026-12-23T13:30:00.000Z", impact: "CRITICAL" },
  { id: "GDP_2026_Q3", name: "GDP (Third Estimate)", type: "GDP", timeUtc: "2026-12-23T13:30:00.000Z", impact: "HIGH" },
  { id: "NFP_2027_01", name: "Nonfarm Payrolls (NFP)", type: "NFP", timeUtc: "2027-01-08T13:30:00.000Z", impact: "CRITICAL" },
  { id: "CPI_2027_01", name: "Consumer Price Index (CPI)", type: "CPI", timeUtc: "2027-01-13T13:30:00.000Z", impact: "CRITICAL" },
  { id: "PPI_2027_01", name: "Producer Price Index (PPI)", type: "PPI", timeUtc: "2027-01-14T13:30:00.000Z", impact: "HIGH" },
  { id: "FOMC_2027_01", name: "FOMC Rate Decision", type: "FOMC", timeUtc: "2027-01-27T19:00:00.000Z", impact: "CRITICAL" }
];

function classifyName(name) {
  var n = String(name || "");
  for (var i = 0; i < CRITICAL_PATTERNS.length; i++) {
    if (CRITICAL_PATTERNS[i].re.test(n)) return CRITICAL_PATTERNS[i];
  }
  return null;
}

function toSastLabel(isoOrTs) {
  var d = typeof isoOrTs === "number" ? new Date(isoOrTs) : new Date(isoOrTs);
  if (isNaN(d.getTime())) return null;
  try {
    return d.toLocaleString("en-ZA", {
      timeZone: "Africa/Johannesburg",
      weekday: "short",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }) + " SAST";
  } catch (e) {
    return d.toISOString();
  }
}

function minsUntil(ts) {
  return (ts - Date.now()) / 60000;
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

/**
 * Policy for signal generation around events.
 * - PREPARE / RELEASE_WINDOW: block new autonomous signals (volatility / incomplete print)
 * - INITIAL_SPIKE / REACTION: allow but tag as EVENT_MODE (higher scrutiny)
 * - Otherwise: normal
 */
function policyForPhase(phase, impact) {
  if (phase === "PREPARE" || phase === "RELEASE_WINDOW") {
    return {
      allowNewSignals: false,
      mode: "BLACKOUT",
      reason: "High-impact release window — new signals paused until print settles"
    };
  }
  if (phase === "INITIAL_SPIKE" || phase === "REACTION") {
    return {
      allowNewSignals: true,
      mode: "EVENT_REACTION",
      reason: "Post-release reaction window — require strong M15 confirmation"
    };
  }
  if (phase === "APPROACHING" && (impact === "CRITICAL" || impact === "HIGH")) {
    return {
      allowNewSignals: true,
      mode: "PRE_EVENT",
      reason: "Event approaching — size/risk caution recommended (hypothetical)"
    };
  }
  return { allowNewSignals: true, mode: "NORMAL", reason: null };
}

function normalizeLiveEvent(e) {
  var time = e.time || e.datetime || e.date;
  var ts = e.timestamp || (time ? new Date(time).getTime() : 0);
  if (!ts) return null;
  var name = e.name || e.event || "Event";
  var cls = classifyName(name);
  var impact = cls ? cls.impact : String(e.importance || "MEDIUM").toUpperCase();
  if (impact === "3") impact = "HIGH";
  if (impact === "2") impact = "MEDIUM";
  if (!cls && impact !== "HIGH" && impact !== "CRITICAL") return null;
  var type = cls ? cls.id : "OTHER";
  return {
    id: e.id || e.eventId || type + "_" + ts,
    name: name,
    type: type,
    impact: cls ? cls.impact : impact,
    timeUtc: new Date(ts).toISOString(),
    timestamp: ts,
    timeSast: toSastLabel(ts),
    country: e.country || e.currency || "US",
    actual: e.actual != null ? e.actual : null,
    forecast: e.forecast != null ? e.forecast : null,
    previous: e.previous != null ? e.previous : null,
    source: e.source || "live",
    goldRelevance: cls ? cls.gold : "MEDIUM",
    btcRelevance: cls ? cls.btc : "LOW"
  };
}

function curatedAsEvents() {
  return CURATED.map(function (c) {
    var ts = new Date(c.timeUtc).getTime();
    var cls = classifyName(c.name) || { gold: "HIGH", btc: "MEDIUM" };
    return {
      id: c.id,
      name: c.name,
      type: c.type,
      impact: c.impact,
      timeUtc: c.timeUtc,
      timestamp: ts,
      timeSast: toSastLabel(ts),
      country: "US",
      actual: null,
      forecast: null,
      previous: null,
      source: "curated",
      goldRelevance: cls.gold || "HIGH",
      btcRelevance: cls.btc || "MEDIUM"
    };
  });
}

/**
 * Fetch live calendar (same upstream as api/calendar.js) and merge curated.
 */
async function loadEvents() {
  var live = [];
  try {
    var url = "https://biquote.io/api/calendar?importance=high&countries=US";
    var r = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "ApexEdge-AETHER/1.0" }
    });
    if (r.ok) {
      var data = await r.json();
      var arr = Array.isArray(data) ? data : data.events || [];
      for (var i = 0; i < arr.length; i++) {
        var n = normalizeLiveEvent(arr[i]);
        if (n) live.push(n);
      }
    }
  } catch (e) {
    // fall through to curated
  }

  var curated = curatedAsEvents();
  var byKey = {};
  function key(ev) {
    return ev.type + "_" + Math.floor(ev.timestamp / 3600000);
  }
  live.forEach(function (e) {
    byKey[key(e)] = e;
  });
  curated.forEach(function (e) {
    if (!byKey[key(e)]) byKey[key(e)] = e;
  });

  var all = Object.keys(byKey).map(function (k) {
    return byKey[k];
  });
  all.sort(function (a, b) {
    return a.timestamp - b.timestamp;
  });
  return all;
}

function pickRelevant(events, symbol, windowHoursAhead, windowHoursBehind) {
  windowHoursAhead = windowHoursAhead != null ? windowHoursAhead : 72;
  windowHoursBehind = windowHoursBehind != null ? windowHoursBehind : 3;
  var now = Date.now();
  var lo = now - windowHoursBehind * 3600000;
  var hi = now + windowHoursAhead * 3600000;
  var sym = String(symbol || "XAUUSD").toUpperCase();

  var list = events.filter(function (e) {
    if (e.timestamp < lo || e.timestamp > hi) return false;
    if (e.impact !== "CRITICAL" && e.impact !== "HIGH") return false;
    var rel = sym === "BTCUSD" ? e.btcRelevance : e.goldRelevance;
    return rel === "HIGH" || rel === "MEDIUM";
  });

  // nearest upcoming or most recent in window
  var best = null;
  var bestScore = Infinity;
  for (var i = 0; i < list.length; i++) {
    var m = Math.abs(minsUntil(list[i].timestamp));
    if (m < bestScore) {
      bestScore = m;
      best = list[i];
    }
  }
  return { nearest: best, upcoming: list.filter(function (e) { return e.timestamp >= now; }), allInWindow: list };
}

async function getEventContext(symbol) {
  var events = await loadEvents();
  var picked = pickRelevant(events, symbol);
  var nearest = picked.nearest;
  if (!nearest) {
    return {
      hasEvent: false,
      phase: "NONE",
      policy: { allowNewSignals: true, mode: "NORMAL", reason: null },
      nearest: null,
      upcoming: picked.upcoming,
      focusTypes: ["NFP", "CPI", "PPI", "FOMC", "PCE"]
    };
  }
  var mins = minsUntil(nearest.timestamp);
  var phase = phaseFromMins(mins);
  var policy = policyForPhase(phase, nearest.impact);
  return {
    hasEvent: true,
    phase: phase,
    minutesToEvent: mins,
    policy: policy,
    nearest: nearest,
    upcoming: picked.upcoming.slice(0, 8),
    focusTypes: ["NFP", "CPI", "PPI", "FOMC", "PCE"],
    displayTimezone: "Africa/Johannesburg"
  };
}

module.exports = {
  classifyName: classifyName,
  loadEvents: loadEvents,
  getEventContext: getEventContext,
  phaseFromMins: phaseFromMins,
  policyForPhase: policyForPhase,
  toSastLabel: toSastLabel,
  CURATED: CURATED
};
