/**
 * ApexEdge AI — Gemini
 * Tasks: event_playbook | nas_open | gap_friday | event_analysis | signal_reason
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

    if (task === "event_playbook" || task === "event_analysis") {
      system =
        "You are ApexEdge Event Playbook for a trader who catches big news moves. " +
        "Style: FAKEOUT HIGH = start with 1 position only 30-60s before release; add after confirm. " +
        "FAKEOUT LOW/MEDIUM = can size up if direction clean. " +
        "After release: if move matches bias HOLD or partials; if wrong way wait exhaust then reverse. No markdown.";
      userText =
        "Build the trade playbook for this event.\n" +
        "Event: " + (context.event || "Unknown") + "\n" +
        "Time: " + (context.time || "Unknown") + "\n" +
        "Listed fakeout: " + (context.fakeout || "n/a") + "\n" +
        "Markets: XAUUSD, NAS100, US30, GER30\n\n" +
        "Fill every line:\n" +
        "DIRECTION_IF_STRONG: (e.g. strong data -> SELL Gold / BUY USD)\n" +
        "DIRECTION_IF_WEAK: (opposite)\n" +
        "FAKEOUT: HIGH or MEDIUM or LOW\n" +
        "ENTRY: when to enter (seconds before / wait)\n" +
        "SIZE: 1 position only OR controlled/full\n" +
        "AFTER_MATCH: HOLD or PARTIALS guidance if market goes with bias\n" +
        "AFTER_FAKE: what to do if first spike is opposite\n" +
        "MOVE: realistic Gold + indices range\n" +
        "REASON: 2-3 short sentences";
    } else if (task === "nas_open") {
      system =
        "You are ApexEdge NAS100 15:30 SAST (US cash open) coach. " +
        "Always treat open as HIGH fakeout. Start 1 position. No markdown.";
      userText =
        "US cash open playbook.\n" +
        "Time: " + (context.time || "15:30 SAST") + "\n" +
        "Phase: " + (context.phase || "unknown") + "\n" +
        "Live: " + (context.live || "n/a") + "\n\n" +
        "Fill every line:\n" +
        "DIRECTION: BUY or SELL or WAIT (based on live momentum + typical open behaviour)\n" +
        "SIZE: 1 position only at open\n" +
        "WHEN: pre-open / first minutes / after fakeout\n" +
        "AFTER: when to add or reverse\n" +
        "INVALIDATION: what kills the idea\n" +
        "REASON: 2-3 sentences";
    } else if (task === "gap_friday") {
      system =
        "You are ApexEdge Friday gap coach. Trader enters near Friday close, holds weekend, aims for Monday gap. No markdown.";
      userText =
        "Friday gap direction.\n" +
        "Gold live: " + (context.gold || "n/a") + "\n" +
        "NAS live: " + (context.nas || "n/a") + "\n" +
        "US30 live: " + (context.us30 || "n/a") + "\n\n" +
        "Fill every line:\n" +
        "GOLD_DIR: BUY or SELL or SKIP\n" +
        "NAS_DIR: BUY or SELL or SKIP\n" +
        "US30_DIR: BUY or SELL or SKIP\n" +
        "SIZE: 1 or controlled\n" +
        "ENTRY: how close to Friday close\n" +
        "REASON: 2-3 sentences on weekend bias";
    } else if (task === "signal_reason") {
      system = "ApexEdge day bias helper. Honest. No markdown.";
      userText = prompt || JSON.stringify(context);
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
        generationConfig: { temperature: 0.2, maxOutputTokens: 900 }
      })
    });

    const data = await r.json();
    if (!r.ok) {
      const msg = (data && data.error && data.error.message) || "Gemini request failed";
      return res.status(r.status).json({ error: msg, message: msg });
    }

    let reply = "";
    try { reply = data.candidates[0].content.parts[0].text || ""; } catch (e) { reply = ""; }
    if (!reply) return res.status(500).json({ error: "Empty response from Gemini", message: "Empty response from Gemini" });

    return res.status(200).json({ ok: true, provider: "gemini", task: task || "prompt", reply: reply });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: (err && err.message) || "AI request failed",
      message: (err && err.message) || "AI request failed"
    });
  }
};
