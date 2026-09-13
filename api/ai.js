/**
 * ApexEdge AI Endpoint
 * Supports: Gemini, Groq, OpenRouter (free models)
 *
 * Set these environment variables on Vercel:
 *   GEMINI_API_KEY
 *   GROQ_API_KEY
 *   OPENROUTER_API_KEY
 *   AI_PROVIDER   = "gemini" | "groq" | "openrouter"   (default: groq)
 */

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { prompt, system, provider } = req.body || {};
    if (!prompt) {
      return res.status(400).json({ error: "Missing prompt" });
    }

    const chosen = (provider || process.env.AI_PROVIDER || "groq").toLowerCase();

    let reply = "";

    // ---------- GROQ (very fast, free tier) ----------
    if (chosen === "groq") {
      const key = process.env.GROQ_API_KEY;
      if (!key) return res.status(500).json({ error: "GROQ_API_KEY not set" });

      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${key}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages: [
            { role: "system", content: system || "You are ApexEdge, a professional trading decision assistant. Be concise and actionable." },
            { role: "user", content: prompt }
          ],
          temperature: 0.3,
          max_tokens: 800
        })
      });

      const data = await r.json();
      if (!r.ok) throw new Error(data.error?.message || "Groq error");
      reply = data.choices?.[0]?.message?.content || "";
    }

    // ---------- GEMINI ----------
    else if (chosen === "gemini") {
      const key = process.env.GEMINI_API_KEY;
      if (!key) return res.status(500).json({ error: "GEMINI_API_KEY not set" });

      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${key}`;
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            parts: [{ text: (system ? system + "\n\n" : "") + prompt }]
          }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 800 }
        })
      });

      const data = await r.json();
      if (!r.ok) throw new Error(data.error?.message || "Gemini error");
      reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    }

    // ---------- OPENROUTER (many free models) ----------
    else if (chosen === "openrouter") {
      const key = process.env.OPENROUTER_API_KEY;
      if (!key) return res.status(500).json({ error: "OPENROUTER_API_KEY not set" });

      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://apexedge.vercel.app",
          "X-Title": "ApexEdge"
        },
        body: JSON.stringify({
          model: "meta-llama/llama-3.1-8b-instruct:free",
          messages: [
            { role: "system", content: system || "You are ApexEdge, a professional trading decision assistant. Be concise and actionable." },
            { role: "user", content: prompt }
          ],
          temperature: 0.3,
          max_tokens: 800
        })
      });

      const data = await r.json();
      if (!r.ok) throw new Error(data.error?.message || "OpenRouter error");
      reply = data.choices?.[0]?.message?.content || "";
    }

    else {
      return res.status(400).json({ error: "Unknown provider. Use gemini | groq | openrouter" });
    }

    return res.status(200).json({
      ok: true,
      provider: chosen,
      reply
    });

  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message || "AI request failed" });
  }
}
