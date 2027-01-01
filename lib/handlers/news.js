/**
 * News trading desk API.
 * GET  /api/news           calendar + rule signals
 * POST /api/news           Grok signal for one event (falls back to rules)
 */
var feed = require("../calendar-feed");
var rules = require("../news-rules");
var grok = require("../grok");

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
}

function parseBody(req) {
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body || "{}");
    } catch (e) {
      return {};
    }
  }
  return req.body || {};
}

function withRule(event) {
  return Object.assign({}, event, { ruleSignal: rules.buildRuleSignal(event) });
}

async function grokSignal(event, rule) {
  var phase = event.actual != null && event.actual !== "" ? "POST" : "PRE";
  var prompt =
    "Create a news-trading signal as JSON only. Not financial advice.\n" +
    "Event: " + event.name + "\n" +
    "Currency: " + (event.currency || "") + "\n" +
    "Time UTC: " + (event.time || "") + "\n" +
    "Forecast: " + event.forecast + " Previous: " + event.previous + " Actual: " + event.actual + "\n" +
    "Phase: " + phase + "\n" +
    "Rule baseline: " + JSON.stringify(rule) + "\n" +
    "Return keys: instruments (array), primary, preReleaseBias, postReleaseBias, direction, entryApproach, preReleasePlan, postReleasePlan, sl, tp, slNote, tpNote, riskNotes, confidence (0-100), explanation.";
  var out = await grok.complete({
    system:
      "You are ApexEdge Grok news desk. High-impact FX/gold/index news only. Be concrete. JSON only. Always say this is not financial advice. Prefer wait-for-first-5-min-candle over chasing the spike.",
    user: prompt
  });
  var parsed = grok.parseJson(out.text);
  return {
    source: "grok",
    model: out.model,
    phase: phase,
    instruments: parsed.instruments || rule.instruments,
    primary: parsed.primary || rule.primary,
    preReleaseBias: parsed.preReleaseBias || rule.preReleaseBias,
    postReleaseBias: parsed.postReleaseBias || rule.postReleaseBias,
    direction: parsed.direction || rule.direction,
    entryApproach: parsed.entryApproach || rule.entryApproach,
    preReleasePlan: parsed.preReleasePlan || rule.preReleasePlan,
    postReleasePlan: parsed.postReleasePlan || rule.postReleasePlan,
    sl: parsed.sl != null ? parsed.sl : rule.sl,
    tp: parsed.tp != null ? parsed.tp : rule.tp,
    slNote: parsed.slNote || rule.slNote,
    tpNote: parsed.tpNote || rule.tpNote,
    riskNotes: parsed.riskNotes || rule.riskNotes,
    confidence: parsed.confidence != null ? parsed.confidence : rule.confidence,
    explanation: parsed.explanation || rule.explanation,
    surprise: rule.surprise,
    disclaimer: "Signals are not financial advice. ApexEdge does not execute trades."
  };
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  var keySet = !!grok.apiKey();

  if (req.method === "GET") {
    var pack = await feed.loadCalendar();
    return res.status(200).json({
      ok: true,
      grokConfigured: keySet,
      grokMessage: keySet
        ? "Grok signals enabled"
        : "Grok signals need XAI_API_KEY in Vercel. Calendar, countdowns and rule-based signals still work.",
      degraded: pack.degraded,
      sources: pack.sources,
      events: pack.events.map(withRule),
      disclaimer: "Signals are not financial advice.",
      updatedAt: pack.updatedAt
    });
  }

  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "GET or POST only" });

  var body = parseBody(req);
  var event = body.event || body;
  if (!event || !event.name) return res.status(400).json({ ok: false, error: "event required" });
  var rule = rules.buildRuleSignal(event);
  if (!keySet) {
    return res.status(200).json({
      ok: true,
      grokConfigured: false,
      grokMessage: "Grok signals need XAI_API_KEY in Vercel. Showing the rule-based signal.",
      signal: rule,
      disclaimer: "Signals are not financial advice."
    });
  }
  try {
    var signal = await grokSignal(event, rule);
    return res.status(200).json({
      ok: true,
      grokConfigured: true,
      signal: signal,
      ruleSignal: rule,
      disclaimer: "Signals are not financial advice."
    });
  } catch (e) {
    return res.status(200).json({
      ok: true,
      grokConfigured: true,
      grokError: String(e.message || e),
      grokMessage: "Grok request failed. Showing the rule-based signal.",
      signal: rule,
      disclaimer: "Signals are not financial advice."
    });
  }
};
