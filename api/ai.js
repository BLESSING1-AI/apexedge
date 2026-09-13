/**
 * ApexEdge AI — Gemini only
 *
 * Used for:
 * 1. Event analysis (bias + fakeout risk + position guidance)
 * 2. Signal reasoning (clear explanation of a setup)
 *
 * Vercel env: GEMINI_API_KEY
 */

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return res.status(500).json({
      error: "GEMINI_API_KEY not set",
      message: "Add GEMINI_API_KEY in Vercel Environment Variables, then redeploy."
    });
  }

  try {
    const { task, context, prompt } = req.body || {};
    const system = "You are ApexEdge Micro Intelligence, a professional trading decision assistant for Gold, indices and BTC. Be concise and actionable. Focus on bias, fakeout risk and position sizing.";

    let userText = "";
    if (task === "event_analysis") {
      userText = `Analyse this high-impact event for a trader who sizes based on fakeout risk.
Event: ${context?.event || "Unknown"}
Time: ${context?.time || "Unknown"}
Assets: XAUUSD, NAS100, GER30, US30, BTCUSD

Return plain text in this exact structure:
BIAS: (one line)
FAKEOUT: HIGH or MEDIUM or LOW
PLAN: (1-2 sentences on 1 position vs full size)
MOVE: (realistic expected move)
REASON: (2-3 short sentences)`;
    } else if (task === "signal_reason") {
      userText = `Write a short professional reason (under 40 words) for this signal.
Symbol: ${context?.symbol}
Direction: ${context?.direction}
Entry: ${context?.entry}
SL: ${context?.sl}
Score: ${context?.score}`;
    } else {
      userText = prompt || context?.prompt || "";
      if (!userText) return res.status(400).json({ error: "Missing prompt or task" });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${key}`;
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
      return res.status(r.status).json({ error: data.error?.message || "Gemini request failed" });
    }

    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return res.status(200).json({ ok: true, provider: "gemini", task: task || "prompt", reply });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || "AI request failed" });
  }
}
