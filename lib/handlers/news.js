/**
 * News trading desk API.
 * GET  /api/news   calendar + rule signals
 * POST /api/news   staged signal, batched when several events are due
 */
var feed = require("../calendar-feed");
var rules = require("../news-rules");
var life = require("../news-lifecycle");
var manage = require("../trade-manage");
var ai = require("../ai");

var CACHE = global.__APEX_NEWS_SIGNAL_CACHE__ || (global.__APEX_NEWS_SIGNAL_CACHE__ = {});
var MANAGE_CACHE = global.__APEX_MANAGE_CACHE__ || (global.__APEX_MANAGE_CACHE__ = {});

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

function mergeSignal(rule, parsed, out) {
  return Object.assign({}, rule, {
    source: out.provider,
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

function eventPrompt(event, rule, context) {
  return (
    "Event id: " + (event.id || event.name) + "\n" +
    "Stage: " + (context.stage || "") + "\n" +
    "Event: " + event.name + "\n" +
    "Currency: " + (event.currency || "") + "\n" +
    "Time UTC: " + (event.time || "") + "\n" +
    "Forecast: " + event.forecast + " Previous: " + event.previous + " Actual: " + event.actual + "\n" +
    "Previous direction: " + (context.previousDirection || "none") + "\n" +
    "Rule baseline: " + JSON.stringify(rule)
  );
}

async function aiSignals(items, quotes) {
  var prompt =
    "Create news-trading signals as JSON only. Not financial advice. Do not chase the first spike.\n" +
    "Latest prices: " + JSON.stringify(quotes || {}) + "\n" +
    "Return {\"signals\":[...]} with one object per event. Each object keys: id, instruments, primary, preReleaseBias, postReleaseBias, direction, entryApproach, preReleasePlan, postReleasePlan, entry, sl, tp, slNote, tpNote, riskNotes, confidence, explanation, action.\n" +
    "If stage is CONFIRMED, give a final ENTER direction with entry, SL and TP. If stage is LIVE or CLOSED, say HOLD, MANAGE or EXIT.\n\n" +
    items.map(function (item) {
      return eventPrompt(item.event, item.rule, item.context);
    }).join("\n\n");
  var out = await ai.complete({
    json: true,
    system: "You are ApexEdge news desk. High-impact FX, gold, indices and USDZAR. JSON only. Not financial advice.",
    user: prompt
  });
  var parsed = ai.parseJson(out.text);
  var rows = Array.isArray(parsed) ? parsed : parsed.signals || (parsed.id ? [parsed] : []);
  var byId = {};
  rows.forEach(function (row) {
    if (row && (row.id || row.event)) byId[row.id || row.event] = row;
  });
  return items.map(function (item, idx) {
    var row = byId[item.event.id] || byId[item.event.name] || rows[idx] || {};
    return mergeSignal(item.rule, row, out);
  });
}

function cacheKey(event, stage, price) {
  return [event.id || event.name, stage, event.actual || "", price != null ? Math.round(Number(price) * 100) / 100 : ""].join("|");
}

function cacheTtl(event) {
  var ttl = life.refreshIntervalMs(event, Date.now()) || 60000;
  return Math.max(ttl, 15 * 60 * 1000);
}

async function buildOne(event, body) {
  var rule = rules.buildRuleSignal(event);
  var stage = life.stageFor(event, Date.now(), !!body.hasHistory);
  var price = body.price != null ? body.price : body.quotes && rule.primary ? body.quotes[rule.primary] : null;
  var key = cacheKey(event, stage, price);
  var hit = CACHE[key];
  if (hit && Date.now() - hit.at < cacheTtl(event) && !body.force) {
    return Object.assign({ cached: true }, hit.payload);
  }
  var base = rule;
  var aiError = null;
  if (ai.anyConfigured()) {
    try {
      var built = await aiSignals([{ event: event, rule: rule, context: { stage: stage, previousDirection: body.previousDirection || null } }], body.quotes || {});
      base = built[0];
    } catch (e) {
      aiError = ai.publicError(e);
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
    grokConfigured: !!ai.configured().grok,
    aiConfigured: ai.anyConfigured(),
    grokError: aiError,
    aiError: aiError,
    grokMessage: !ai.anyConfigured()
      ? "AI signals need GEMINI_API_KEY in Vercel. Showing the rule-based signal."
      : aiError
        ? "AI request failed. Showing the rule-based signal."
        : ai.providerLabel(signal.source) + " signal",
    signal: signal,
    ruleSignal: rule,
    retry: !!aiError,
    disclaimer: "Signals are not financial advice."
  };
  if (!aiError) CACHE[key] = { at: Date.now(), payload: payload };
  return payload;
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  var keySet = ai.anyConfigured();

  if (req.method === "GET") {
    var q = req.query || {};
    var pack = await feed.loadCalendar({ includeMedium: q.medium === "1" || q.medium === "true" });
    return res.status(200).json({
      ok: true,
      grokConfigured: !!ai.configured().grok,
      aiConfigured: keySet,
      providers: ai.configured(),
      grokMessage: keySet
        ? "AI signals enabled"
        : "AI signals need GEMINI_API_KEY in Vercel. Calendar, countdowns and rule-based signals still work.",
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
    if (!feed.isDeskEvent(mev, !!body.includeMedium)) {
      return res.status(200).json({
        ok: true,
        management: { affects: false, recommendation: "HOLD", headline: "Not a high-impact USD event", reason: "News-aware advice only covers high-impact USD releases.", source: "rules" },
        disclaimer: "Signals are not financial advice."
      });
    }
    var manageKey = [trade.symbol, trade.direction, trade.entry, mev.id || mev.name, mev.actual || ""].join("|");
    var manageHit = MANAGE_CACHE[manageKey];
    if (manageHit && Date.now() - manageHit.at < 15 * 60 * 1000 && !body.force) {
      return res.status(200).json(Object.assign({ cached: true }, manageHit.payload));
    }
    var baseRec = manage.recommend(trade, mev, {
      hasHistory: !!body.hasHistory,
      eventDirection: body.eventDirection || null
    });
    if (keySet && baseRec.affects) {
      try {
        var gout = await ai.complete({
          json: true,
          system: "You manage an open trade around high-impact news. JSON only. Not financial advice.",
          user:
            "Open trade: " + trade.direction + " " + trade.symbol + " entry " + trade.entry +
            "\nEvent: " + mev.name + " forecast " + mev.forecast + " previous " + mev.previous + " actual " + mev.actual +
            "\nStage: " + baseRec.stage +
            "\nRule recommendation: " + JSON.stringify(baseRec) +
            "\nReturn keys: recommendation (HOLD|PROTECT|EXIT), headline, reason, suggestion."
        });
        var parsed = ai.parseJson(gout.text);
        if (parsed.recommendation) baseRec.recommendation = String(parsed.recommendation).toUpperCase();
        if (parsed.headline) baseRec.headline = parsed.headline;
        if (parsed.reason) baseRec.reason = parsed.reason;
        if (parsed.suggestion) baseRec.suggestion = parsed.suggestion;
        baseRec.source = gout.provider;
      } catch (e) {
        baseRec.source = "rules";
        baseRec.grokError = ai.publicError(e);
        baseRec.aiError = baseRec.grokError;
      }
    } else {
      baseRec.source = "rules";
    }
    var managePayload = {
      ok: true,
      grokConfigured: !!ai.configured().grok,
      aiConfigured: keySet,
      management: baseRec,
      retry: !!(baseRec && baseRec.aiError),
      disclaimer: "Signals are not financial advice."
    };
    if (baseRec.source !== "rules") MANAGE_CACHE[manageKey] = { at: Date.now(), payload: managePayload };
    return res.status(200).json(managePayload);
  }

  if (body.action === "batch") {
    var events = (Array.isArray(body.events) ? body.events : []).filter(function (item) {
      return feed.isDeskEvent(item.event || item, !!body.includeMedium);
    }).slice(0, 8);
    if (!events.length) return res.status(400).json({ ok: false, error: "high-impact USD events required" });
    var pending = [];
    var results = [];
    events.forEach(function (item) {
      var event = item.event || item;
      var rule = rules.buildRuleSignal(event);
      var stage = life.stageFor(event, Date.now(), !!item.hasHistory);
      var price = item.price != null ? item.price : body.quotes && rule.primary ? body.quotes[rule.primary] : null;
      var key = cacheKey(event, stage, price);
      var hit = CACHE[key];
      if (hit && Date.now() - hit.at < cacheTtl(event) && !body.force && !item.force) {
        results.push(Object.assign({ cached: true, eventId: event.id }, hit.payload));
      } else {
        pending.push({ event: event, rule: rule, stage: stage, price: price, item: item, key: key });
      }
    });
    var aiError = null;
    var built = [];
    if (pending.length && keySet) {
      try {
        built = await aiSignals(pending.map(function (row) {
          return { event: row.event, rule: row.rule, context: { stage: row.stage, previousDirection: row.item.previousDirection || null } };
        }), body.quotes || {});
      } catch (e) {
        aiError = ai.publicError(e);
      }
    }
    pending.forEach(function (row, idx) {
      var base = built[idx] || row.rule;
      var signal = life.applyStage(base, row.event, {
        hasHistory: !!row.item.hasHistory,
        previousDirection: row.item.previousDirection || null,
        confirmedDirection: row.item.confirmedDirection || null,
        price: row.price
      });
      var payload = {
        ok: true,
        eventId: row.event.id,
        grokConfigured: !!ai.configured().grok,
        aiConfigured: keySet,
        aiError: aiError,
        grokError: aiError,
        signal: signal,
        ruleSignal: row.rule,
        retry: !!aiError,
        disclaimer: "Signals are not financial advice."
      };
      if (!aiError && signal.source !== "rules") CACHE[row.key] = { at: Date.now(), payload: payload };
      results.push(payload);
    });
    return res.status(200).json({
      ok: true,
      aiConfigured: keySet,
      aiError: aiError,
      retry: !!aiError,
      results: results,
      disclaimer: "Signals are not financial advice."
    });
  }

  var event = body.event || body;
  if (!event || !event.name) return res.status(400).json({ ok: false, error: "event required" });
  if (!feed.isDeskEvent(event, !!body.includeMedium)) {
    return res.status(400).json({ ok: false, error: "Only high-impact USD events are used for news signals" });
  }
  return res.status(200).json(await buildOne(event, body));
};
