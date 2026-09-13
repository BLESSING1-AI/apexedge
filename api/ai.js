/**
 * ApexEdge AI — Gemini only
 * task=event_analysis  → news events only
 * task=signal_reason   → day-trading setups only
 * Env: GEMINI_API_KEY
 */

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const key = process.env.GEMINI_API_KEY;
  if (!key || !String(key).trim()) {
    return res.status(500).json({
      error: "GEMINI_API_KEY not set",
      message: "Add GEMINI_API_KEY in Vercel Environment Variables (Production), then Redeploy."
    });
  }

  try {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body || "{}"); } catch (e) { body = {}; }
    }
    body = body || {};
    const task = body.task;
    const context = body.context || {};
    const prompt = body.prompt;

    let system = "";
    let userText = "";

    if (task === "event_analysis") {
      system =
        "You are ApexEdge Event Intelligence. You only analyse high-impact economic news for traders. " +
        "Style: high fakeout = start with 1 position; low/medium = size allowed. " +
        "Always complete every line. No markdown. No blank lines in the structure.";
      userText =
        "EVENT ONLY analysis.\n" +
        "Event: " + (context.event || "Unknown") + "\n" +
        "Time: " + (context.time || "Unknown") + "\n" +
        "Markets: XAUUSD, NAS100, GER30, US30, BTCUSD\n\n" +
        "Fill every line completely:\n" +
        "BIAS: (what happens to Gold and USD if print is strong vs weak)\n" +
        "FAKEOUT: HIGH or MEDIUM or LOW\n" +
        "PLAN: (exact position sizing plan for the release)\n" +
        "MOVE: (realistic point/pip ranges for Gold and indices)\n" +
        "REASON: (3 short sentences)";
    } else if (task === "signal_reason") {
      system =
        "You are ApexEdge Day-Trading Intelligence. You only analyse intraday setups (not news events). " +
        "Focus on structure, entry quality, invalidation, and session risk. No markdown.";
      userText =
        "DAY-TRADING setup only (not a news event).\n" +
        "Symbol: " + (context.symbol || "") + "\n" +
        "Direction: " + (context.direction || "") + "\n" +
        "Entry: " + (context.entry || "") + "\n" +
        "SL: " + (context.sl || "") + "\n" +
        "Score: " + (context.score || "") + "\n\n" +
        "Fill every line:\n" +
        "ACTION: BUY or SELL or WAIT\n" +
        "QUALITY: high / medium / low\n" +
        "INVALIDATION: (price level or condition)\n" +
        "REASON: (2-4 sentences on structure and timing)\n" +
        "RISK NOTE: (session, spread, or fakeout caution)";
    } else {
      system = "You are ApexEdge Micro Intelligence. Be concise.";
      userText = prompt || context.prompt || "";
      if (!userText) return res.status(400).json({ error: "Missing prompt or task" });
    }

    const model = "gemini-3.6-flash";
    const url =
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      model +
      ":generateContent?key=" +
      encodeURIComponent(String(key).trim());

    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: system + "\n\n" + userText }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 800 }
      })
    });

    const data = await r.json();
    if (!r.ok) {
      const msg = (data && data.error && data.error.message) || "Gemini request failed";
      return res.status(r.status).json({ error: msg, message: msg });
    }

    let reply = "";
    try {
      reply = data.candidates[0].content.parts[0].text || "";
    } catch (e) {
      reply = "";
    }

    if (!reply) {
      return res.status(500).json({ error: "Empty response from Gemini", message: "Empty response from Gemini" });
    }

    return res.status(200).json({ ok: true, provider: "gemini", task: task || "prompt", reply: reply });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: (err && err.message) || "AI request failed",
      message: (err && err.message) || "AI request failed"
    });
  }
};
