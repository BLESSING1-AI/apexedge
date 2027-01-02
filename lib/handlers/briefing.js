/**
 * Daily SAST market briefing. Loads live quotes on the server, then asks Grok when keyed.
 */
var ai = require("../ai");
var feed = require("../calendar-feed");
var price = require("./price");

var CACHE = global.__APEX_BRIEFING_CACHE__ || (global.__APEX_BRIEFING_CACHE__ = {});
var clock = require("../timeout");
var SYMBOLS = ["XAUUSD", "EURUSD", "GBPUSD", "USDJPY", "USDZAR", "NAS100", "US30"];

function sastWhen(ts) {
  if (!ts) return "SAST time unavailable";
  return new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg",
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date(ts)) + " SAST";
}

function sastDate(d) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
}

function ruleBrief(quotes, events) {
  var lines = [];
  SYMBOLS.forEach(function (sym) {
    var q = quotes && quotes[sym];
    if (!q || !q.ok) {
      lines.push(sym + ": quote unavailable");
      return;
    }
    var pct = q.pct != null ? (q.pct >= 0 ? "+" : "") + Number(q.pct).toFixed(2) + "%" : "n/a";
    var bias = q.pct > 0.05 ? "firm" : q.pct < -0.05 ? "soft" : "flat";
    lines.push(sym + " " + q.price + " (" + pct + ", " + bias + ")");
  });
  var week = (events || []).filter(function (e) {
    return feed.isDeskEvent(e, false);
  }).slice(0, 12).map(function (e) {
    return sastWhen(e.timestamp) + " · " + (e.name || "Event") + " · USD";
  });
  return {
    source: "rules",
    title: "SAST morning briefing",
    bias: lines,
    events: week,
    text: lines.join("\n") + (week.length ? "\n\nKey events:\n" + week.join("\n") : ""),
    disclaimer: "Signals are not financial advice."
  };
}

function quoteCount(quotes) {
  return SYMBOLS.filter(function (sym) {
    return quotes && quotes[sym] && quotes[sym].ok;
  }).length;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ ok: false, error: "GET or POST only" });

  var day = sastDate();
  var cachedEarly = CACHE[day];
  if (cachedEarly && Date.now() - cachedEarly.at < 30 * 60 * 1000 && cachedEarly.payload && cachedEarly.payload.briefing && cachedEarly.payload.briefing.source !== "rules") {
    return res.status(200).json(Object.assign({ cached: true }, cachedEarly.payload));
  }
  var body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body || "{}"); } catch (e) { body = {}; }
  }
  var posted = (body && body.quotes) || {};

  var loaded = { quotes: {} };
  var cal = { events: [] };
  try {
    var pair = await Promise.all([
      clock.withTimeout(price.loadQuotes(SYMBOLS), 4000, "Quote fetch timed out").catch(function () { return { quotes: {} }; }),
      clock.withTimeout(feed.loadCalendar(), 4000, "Calendar fetch timed out").catch(function () { return { events: [] }; })
    ]);
    loaded = pair[0] || { quotes: {} };
    cal = pair[1] || { events: [] };
  } catch (eLoad) {
    loaded = { quotes: {} };
  }
  var quotes = quoteCount(loaded.quotes) ? loaded.quotes : posted;
  var brief = ruleBrief(quotes, cal.events);
  var keySet = ai.anyConfigured();
  if (keySet) {
    try {
      var out = await ai.complete({
        timeoutMs: 8000,
        system: "You write a short SAST morning briefing for a South African gold and FX trader. Not financial advice. Plain text, no markdown tables.",
        user: "Quotes:\n" + brief.text + "\nGive bias for XAUUSD, EURUSD, GBPUSD, USDJPY, USDZAR, NAS100 and US30. Then list only these high-impact USD events, keeping each exact SAST day and time unchanged:\n" + (brief.events || []).join("\n")
      });
      brief = {
        source: out.provider,
        model: out.model,
        title: "SAST morning briefing",
        text: out.text,
        bias: brief.bias,
        events: brief.events,
        disclaimer: "Signals are not financial advice."
      };
    } catch (e2) {
      brief.aiError = ai.publicError(e2);
      brief.grokError = brief.aiError;
      brief.grokMessage = "AI briefing failed or timed out. Showing the rule-based briefing. Refresh shortly.";
      brief.retry = true;
    }
  } else {
    brief.grokMessage = "AI briefing needs GEMINI_API_KEY in Vercel. Showing the rule-based briefing.";
  }

  var payload = {
    ok: true,
    dateSast: day,
    grokConfigured: !!ai.configured().grok,
    aiConfigured: keySet,
    providers: ai.configured(),
    quotesLoaded: quoteCount(quotes),
    briefing: brief,
    disclaimer: "Signals are not financial advice."
  };
  if (brief.source && brief.source !== "rules" && quoteCount(quotes)) CACHE[day] = { at: Date.now(), payload: payload };
  return res.status(200).json(payload);
};

module.exports.ruleBrief = ruleBrief;
