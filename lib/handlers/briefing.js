/**
 * Daily SAST market briefing. Grok when keyed, otherwise a quote + calendar summary.
 */
var grok = require("../grok");
var feed = require("../calendar-feed");

var CACHE = global.__APEX_BRIEFING_CACHE__ || (global.__APEX_BRIEFING_CACHE__ = {});

function sastDate(d) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
}

function ruleBrief(quotes, events) {
  var lines = [];
  ["XAUUSD", "EURUSD", "GBPUSD", "USDJPY", "USDZAR", "NAS100", "US30"].forEach(function (sym) {
    var q = quotes && quotes[sym];
    if (!q || !q.ok) {
      lines.push(sym + ": quote unavailable");
      return;
    }
    var pct = q.pct != null ? (q.pct >= 0 ? "+" : "") + Number(q.pct).toFixed(2) + "%" : "n/a";
    var bias = q.pct > 0.05 ? "firm" : q.pct < -0.05 ? "soft" : "flat";
    lines.push(sym + " " + q.price + " (" + pct + ", " + bias + ")");
  });
  var week = (events || []).slice(0, 8).map(function (e) {
    return (e.name || "Event") + " · " + (e.currency || "");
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

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ ok: false, error: "GET or POST only" });

  var day = sastDate();
  var body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body || "{}"); } catch (e) { body = {}; }
  }
  var quotes = (body && body.quotes) || {};
  if (CACHE[day] && Date.now() - CACHE[day].at < 30 * 60 * 1000 && !Object.keys(quotes).length) {
    return res.status(200).json(CACHE[day].payload);
  }

  var cal = await feed.loadCalendar();
  var brief = ruleBrief(quotes, cal.events);
  var keySet = !!grok.apiKey();
  if (keySet) {
    try {
      var out = await grok.complete({
        system: "You write a short SAST morning briefing for a South African gold and FX trader. Not financial advice. Plain text, no markdown tables.",
        user: "Quotes:\n" + brief.text + "\nGive bias for XAUUSD, EURUSD, GBPUSD, USDJPY, USDZAR, NAS100 and US30, then the week's key events."
      });
      brief = {
        source: "grok",
        model: out.model,
        title: "SAST morning briefing",
        text: out.text,
        bias: brief.bias,
        events: brief.events,
        disclaimer: "Signals are not financial advice."
      };
    } catch (e2) {
      brief.grokError = String(e2.message || e2);
      brief.grokMessage = "Grok briefing failed. Showing the rule-based briefing.";
    }
  } else {
    brief.grokMessage = "Grok briefing needs XAI_API_KEY in Vercel. Showing the rule-based briefing.";
  }

  var payload = {
    ok: true,
    dateSast: day,
    grokConfigured: keySet,
    briefing: brief,
    disclaimer: "Signals are not financial advice."
  };
  CACHE[day] = { at: Date.now(), payload: payload };
  return res.status(200).json(payload);
};
