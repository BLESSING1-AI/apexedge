/**
 * ApexEdge AI — Gemini only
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
      message: "Add GEMINI_API_KEY in Vercel → Settings → Environment Variables (Production), then Redeploy."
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

    const system =
      "You are ApexEdge Micro Intelligence. Professional trading decision assistant for Gold, NAS100, GER30, US30, BTC. " +
      "Be direct. Match the trader's style: high fakeout = start with 1 position; low fakeout = size allowed. " +
      "Always fill every line of the requested structure. No markdown fences.";

    let userText = "";
    if (task === "event_analysis") {
      userText =
        "Analyse this high-impact event.\n" +
        "Event: " + (context.event || "Unknown") + "\n" +
        "Time: " + (context.time || "Unknown") + "\n" +
        "Assets: XAUUSD, NAS100, GER30, US30, BTCUSD\n\n" +
        "Reply with ALL of these lines filled (no blanks):\n" +
        "BIAS: ...\n" +
        "FAKEOUT: HIGH or MEDIUM or LOW\n" +
        "PLAN: ...\n" +
        "MOVE: ...\n" +
        "REASON: ...";
    } else if (task === "signal_reason") {
      userText =
        "Deepen this daily signal for a professional trader.\n" +
        "Symbol: " + (context.symbol || "") + "\n" +
        "Direction: " + (context.direction || "") + "\n" +
        "Entry: " + (context.entry || "") + "\n" +
        "SL: " + (context.sl || "") + "\n" +
        "Score: " + (context.score || "") + "\n\n" +
        "Reply with ALL of these lines:\n" +
        "ACTION: BUY or SELL or WAIT\n" +
        "QUALITY: high / medium / low\n" +
        "INVALIDATION: ...\n" +
        "REASON: 2-4 sentences why this setup makes sense now\n" +
        "RISK NOTE: short caution (event risk, fakeout, or session)";
    } else {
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
        generationConfig: { temperature: 0.25, maxOutputTokens: 600 }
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
      return res.status(500).json({
        error: "Empty response from Gemini",
        message: "Empty response from Gemini"
      });
    }

    return res.status(200).json({
      ok: true,
      provider: "gemini",
      task: task || "prompt",
      reply: reply
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: (err && err.message) || "AI request failed",
      message: (err && err.message) || "AI request failed"
    });
  }
};
