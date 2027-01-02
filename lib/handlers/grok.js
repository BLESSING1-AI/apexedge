/**
 * Chart / market analysis via the AI provider chain.
 * POST /api/grok  { symbol, tf, analysis }
 */
var ai = require("../ai");

var CACHE = global.__APEX_CHART_AI_CACHE__ || (global.__APEX_CHART_AI_CACHE__ = {});

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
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

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "POST only" });
  if (!ai.anyConfigured()) {
    return res.status(200).json({
      ok: false,
      grokConfigured: false,
      aiConfigured: false,
      error: "No AI key set",
      message: "Chart analysis needs GEMINI_API_KEY in Vercel. The chart and AETHER scan still work without it."
    });
  }
  var body = parseBody(req);
  var symbol = String(body.symbol || "XAUUSD").toUpperCase();
  var question = String(body.question || "Give a concise market read and risk notes.").slice(0, 500);
  var cacheKey = [symbol, body.tf || "H1", question].join("|");
  var hit = CACHE[cacheKey];
  if (hit && Date.now() - hit.at < 15 * 60 * 1000) {
    return res.status(200).json(Object.assign({ cached: true }, hit.payload));
  }
  try {
    var out = await ai.complete({
      timeoutMs: 8000,
      system:
        "You are ApexEdge chart analyst. Signal-only. Not financial advice. Be concise and practical. No markdown tables.",
      user:
        "Symbol: " + symbol +
        "\nTimeframe: " + (body.tf || "H1") +
        "\nAETHER/chart context: " + JSON.stringify(body.analysis || {}).slice(0, 2500) +
        "\nQuestion: " + question
    });
    var payload = {
      ok: true,
      grokConfigured: !!ai.configured().grok,
      aiConfigured: true,
      source: out.provider,
      model: out.model,
      text: out.text,
      disclaimer: "Signals are not financial advice."
    };
    CACHE[cacheKey] = { at: Date.now(), payload: payload };
    return res.status(200).json(payload);
  } catch (e) {
    return res.status(200).json({
      ok: false,
      grokConfigured: !!ai.configured().grok,
      aiConfigured: true,
      error: ai.publicError(e),
      message: "AI analysis failed. Use the AETHER chart read instead."
    });
  }
};
