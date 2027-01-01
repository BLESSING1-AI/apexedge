/**
 * News trading desk API.
 * GET  /api/news   calendar + rule signals
 * POST /api/news   staged signal for one event, cached to limit Grok calls
 */
var feed = require("../calendar-feed");
var rules = require("../news-rules");
var life = require("../news-lifecycle");
var manage = require("../trade-manage");
var grok = require("../grok");

var CACHE = global.__APEX_NEWS_SIGNAL_CACHE__ || (global.__APEX_NEWS_SIGNAL_CACHE__ = {});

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

async function grokSignal(event, rule, context) {
  var prompt =
    "Create a news-trading signal as JSON only. Not financial advice.\n" +
    "Stage: " + (context.stage || "") + "\n" +
    "Event: " + event.name + "\n" +
    "Currency: " + (event.currency || "") + "\n" +
    "Time UTC: " + (event.time || "") + "\n" +
    "Forecast: " + event.forecast + " Previous: " + event.previous + " Actual: " + event.actual + "\n" +
    "Latest prices: " + JSON.stringify(context.quotes || {}) + "\n" +
    "Previous direction: " + (context.previousDirection || "none") + "\n" +
    "Rule baseline: " + JSON.stringify(rule) + "\n" +
    "Use latest price action and the forecast/previous lean. If stage is CONFIRMED, give a final ENTER direction with entry, SL and TP.\n" +
    "If stage is LIVE or CLOSED, say HOLD, MANAGE or EXIT after actual vs forecast.\n" +
    "Return keys: instruments, primary, preReleaseBias, postReleaseBias, direction, entryApproach, preReleasePlan, postReleasePlan, entry, sl, tp, slNote, tpNote, riskNotes, confidence, explanation, action.";
  var out = await grok.complete({
    system:
      "You are ApexEdge Grok news desk. High-impact FX, gold, indices and USDZAR. JSON only. Not financial advice. Do not chase the first spike.",
    user: prompt
  });
  var parsed = grok.parseJson(out.text);
  return Object.assign({}, rule, {
    source: "grok",
    model: out.model,
    instruments: parsed.instruments || rule.instruments,
    primary: parsed.primary || rule.primary,
    preReleaseBias: parsed.preReleaseBias || rule.preReleaseBias,
    postReleaseBias: parsed.postReleaseBias || rule.postReleaseBias,
    direction: parsed.direction || rule.direction,
    entryApproach: parsed.entryApproach || rule.entryApproach,
    preReleasePlan: parsed.preReleasePlan || rule.preReleasePlan,
    postReleasePlan: parsed.postReleasePlan || rule.postReleasePlan,
    entry: parsed.entry != null ? parsed.entry : rule.entry,
    sl: parsed.sl != null ? parsed.sl : rule.sl,
    tp: parsed.tp != null ? parsed.tp : rule.tp,
    slNote: parsed.slNote || rule.slNote,
    tpNote: parsed.tpNote || rule.tpNote,
    riskNotes: parsed.riskNotes || rule.riskNotes,
    confidence: parsed.confidence != null ? parsed.confidence : rule.confidence,
    explanation: parsed.explanation || rule.explanation,
    action: parsed.action || null,
    disclaimer: "Signals are not financial advice. ApexEdge does not execute trades."
  });
}

function cacheKey(event, stage, price) {
  return [event.id || event.name, stage, event.actual || "", price != null ? Math.round(Number(price) * 100) / 100 : ""].join("|");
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
      alertNote: "Flip and confirmation alerts work while this tab is open. A closed site cannot notify unless optional web push is configured later.",
      updatedAt: pack.updatedAt
    });
  }

  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "GET or POST only" });

  var body = parseBody(req);
  if (body.action === "manage") {
    var trade = body.trade || {};
    var mev = body.event || {};
    if (!trade.symbol || !trade.direction || !mev.name) {
      return res.status(400).json({ ok: false, error: "trade and event required" });
    }
    var baseRec = manage.recommend(trade, mev, {
      hasHistory: !!body.hasHistory,
      eventDirection: body.eventDirection || null
    });
    if (keySet && baseRec.affects) {
      try {
        var gout = await grok.complete({
          system: "You manage an open trade around high-impact news. JSON only. Not financial advice.",
          user:
            "Open trade: " + trade.direction + " " + trade.symbol + " entry " + trade.entry +
            "\nEvent: " + mev.name + " forecast " + mev.forecast + " previous " + mev.previous + " actual " + mev.actual +
            "\nStage: " + baseRec.stage +
            "\nRule recommendation: " + JSON.stringify(baseRec) +
            "\nReturn keys: recommendation (HOLD|PROTECT|EXIT), headline, reason, suggestion."
        });
        var parsed = grok.parseJson(gout.text);
        if (parsed.recommendation) baseRec.recommendation = String(parsed.recommendation).toUpperCase();
        if (parsed.headline) baseRec.headline = parsed.headline;
        if (parsed.reason) baseRec.reason = parsed.reason;
        if (parsed.suggestion) baseRec.suggestion = parsed.suggestion;
        baseRec.source = "grok";
      } catch (e) {
        baseRec.source = "rules";
        baseRec.grokError = String(e.message || e);
      }
    } else {
      baseRec.source = "rules";
    }
    return res.status(200).json({
      ok: true,
      grokConfigured: keySet,
      management: baseRec,
      disclaimer: "Signals are not financial advice."
    });
  }

  var event = body.event || body;
  if (!event || !event.name) return res.status(400).json({ ok: false, error: "event required" });

  var rule = rules.buildRuleSignal(event);
  var stage = life.stageFor(event, Date.now(), !!body.hasHistory);
  var price = body.price != null ? body.price : body.quotes && rule.primary ? body.quotes[rule.primary] : null;
  var key = cacheKey(event, stage, price);
  var hit = CACHE[key];
  var ttl = life.refreshIntervalMs(event, Date.now()) || 60000;
  if (hit && Date.now() - hit.at < Math.min(ttl, 15 * 60 * 1000) && !body.force) {
    return res.status(200).json(Object.assign({ cached: true }, hit.payload));
  }

  var base = rule;
  var grokError = null;
  if (keySet) {
    try {
      base = await grokSignal(event, rule, {
        stage: stage,
        quotes: body.quotes || {},
        previousDirection: body.previousDirection || null
      });
    } catch (e) {
      grokError = String(e.message || e);
      base = rule;
    }
  }

  var signal = life.applyStage(base, event, {
    hasHistory: !!body.hasHistory,
    previousDirection: body.previousDirection || null,
    confirmedDirection: body.confirmedDirection || null,
    price: price
  });

  var payload = {
    ok: true,
    grokConfigured: keySet,
    grokError: grokError,
    grokMessage: !keySet
      ? "Grok signals need XAI_API_KEY in Vercel. Showing the rule-based signal."
      : grokError
        ? "Grok request failed. Showing the rule-based signal."
        : "Grok signal",
    signal: signal,
    ruleSignal: rule,
    disclaimer: "Signals are not financial advice."
  };
  CACHE[key] = { at: Date.now(), payload: payload };
  return res.status(200).json(payload);
};
