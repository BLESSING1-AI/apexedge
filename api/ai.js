/**
 * ApexEdge AI — Gemini only
 * Vercel env: GEMINI_API_KEY
 */

export default async function handler(req, res) {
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
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const { task, context, prompt } = body;

    const system = "You are ApexEdge Micro Intelligence, a professional trading decision assistant for Gold, indices and BTC. Be concise and actionable. Focus on bias, fakeout risk and position sizing.";

    let userText = "";
    if (task === "event_analysis") {
      const event = (context && context.event) || "Unknown";
      const time = (context && context.time) || "Unknown";
      userText =
        "Analyse this high-impact event for a trader who sizes based on fakeout risk.\n" +
        "Event: " + event + "\n" +
        "Time: " + time + "\n" +
        "Assets: XAUUSD, NAS100, GER30, US30, BTCUSD\n\n" +
        "Return plain text in this exact structure:\n" +
        "BIAS: (one line)\n" +
        "FAKEOUT: HIGH or MEDIUM or LOW\n" +
        "PLAN: (1-2 sentences on 1 position vs full size)\n" +
        "MOVE: (realistic expected move)\n" +
        "REASON: (2-3 short sentences)";
    } else if (task === "signal_reason") {
      userText =
        "Write a short professional reason (under 40 words) for this signal.\n" +
        "Symbol: " + ((context && context.symbol) || "") + "\n" +
        "Direction: " + ((context && context.direction) || "") + "\n" +
        "Entry: " + ((context && context.entry) || "") + "\n" +
        "SL: " + ((context && context.sl) || "") + "\n" +
        "Score: " + ((context && context.score) || "");
    } else {
      userText = prompt || (context && context.prompt) || "";
      if (!userText) return res.status(400).json({ error: "Missing prompt or task" });
    }

    const model = "gemini-2.0-flash";
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(key.trim());

    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: system + "\n\n" + userText }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens: 500 }
      })
    });

    const data = await r.json();
    if (!r.ok) {
      const msg = (data && data.error && data.error.message) || "Gemini request failed";
      return res.status(r.status).json({ error: msg, message: msg });
    }

    const reply =
      (data.candidates &&
        data.candidates[0] &&
        data.candidates[0].content &&
        data.candidates[0].content.parts &&
        data.candidates[0].content.parts[0] &&
        data.candidates[0].content.parts[0].text) ||
      "";

    if (!reply) {
      return res.status(500).json({ error: "Empty response from Gemini", message: "Empty response from Gemini" });
    }

    return res.status(200).json({ ok: true, provider: "gemini", task: task || "prompt", reply });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || "AI request failed", message: err.message || "AI request failed" });
  }
}
