/**
 * Chart / market analysis via Grok.
 * POST /api/grok  { symbol, tf, analysis }
 */
var grok = require("../grok");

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
  if (!grok.apiKey()) {
    return res.status(200).json({
      ok: false,
      grokConfigured: false,
      error: "XAI_API_KEY not set",
      message: "Grok chart analysis needs XAI_API_KEY in Vercel. The chart and AETHER scan still work without it."
    });
  }
  var body = parseBody(req);
  var symbol = String(body.symbol || "XAUUSD").toUpperCase();
  var question = String(body.question || "Give a concise market read and risk notes.").slice(0, 500);
  try {
    var out = await grok.complete({
      system:
        "You are ApexEdge Grok chart analyst. Signal-only. Not financial advice. Be concise and practical. No markdown tables.",
      user:
        "Symbol: " + symbol +
        "\nTimeframe: " + (body.tf || "H1") +
        "\nAETHER/chart context: " + JSON.stringify(body.analysis || {}).slice(0, 2500) +
        "\nQuestion: " + question
    });
    return res.status(200).json({
      ok: true,
      grokConfigured: true,
      model: out.model,
      text: out.text,
      disclaimer: "Signals are not financial advice."
    });
  } catch (e) {
    return res.status(200).json({
      ok: false,
      grokConfigured: true,
      error: String(e.message || e),
      message: "Grok analysis failed. Use the AETHER chart read instead."
    });
  }
};
