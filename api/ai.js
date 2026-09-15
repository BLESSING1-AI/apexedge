/**
 * ApexEdge AI — Gemini
 * Tasks: event_playbook | gap_friday | gold_robot | signal_reason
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
      try {
        body = JSON.parse(body || "{}");
      } catch (e) {
        body = {};
      }
    }
    body = body || {};
    const task = body.task;
    const context = body.context || {};
    const prompt = body.prompt;

    let system = "";
    let userText = "";

    if (task === "event_playbook" || task === "event_analysis") {
      system =
        "You are ApexEdge Event Playbook. FAKEOUT HIGH = 1 position only 30-60s before. " +
        "After: HOLD/partials if match; reverse if fake. No markdown.";
      userText =
        "Event: " +
        (context.event || "Unknown") +
        "\nTime: " +
        (context.time || "Unknown") +
        "\nFakeout: " +
        (context.fakeout || "n/a") +
        "\nMarkets focus: XAUUSD, BTCUSD\n\n" +
        "Fill:\nDIRECTION_IF_STRONG:\nDIRECTION_IF_WEAK:\nFAKEOUT:\nENTRY:\nSIZE:\nAFTER_MATCH:\nAFTER_FAKE:\nMOVE:\nREASON:";
    } else if (task === "gap_friday") {
      system =
        "You are ApexEdge Friday gap coach for Gold and Bitcoin. No markdown.";
      userText =
        "Gold: " +
        (context.gold || "n/a") +
        "\nBTC: " +
        (context.btc || context.nas || "n/a") +
        "\n\nFill:\nGOLD_DIR:\nBTC_DIR:\nSIZE:\nENTRY:\nREASON:";
    } else if (task === "gold_robot") {
      system =
        "You are ApexEdge Gold 03:00 SAST coach. Strategy: 4H AOI → 1H refine → 15M break → 5M retest hold. " +
        "SL beyond structure; Partial first AOI; TP next AOI. Be plain and clear for beginners. No markdown tables.";
      userText =
        "Explain this Gold robot scan in simple language.\n" +
        "Window: " +
        (context.window || "n/a") +
        "\nPrice: " +
        (context.price || "n/a") +
        "\n4H structure: " +
        (context.bias4h || "n/a") +
        "\n1H structure: " +
        (context.bias1h || "n/a") +
        "\nAOIs: " +
        (context.aoi || "n/a") +
        "\nPhase: " +
        (context.phase || "n/a") +
        "\nSignal: " +
        (context.signal || "n/a") +
        "\nReason from engine: " +
        (context.reason || "n/a") +
        "\nLevels: Entry " +
        (context.entry || "—") +
        " TP " +
        (context.tp || "—") +
        " Partial " +
        (context.partial || "—") +
        " SL " +
        (context.sl || "—") +
        "\n\nFill every line:\n" +
        "STATUS: TRADE or WAIT or IDLE (day — use Signals tab)\n" +
        "DIRECTION: BUY or SELL or NONE\n" +
        "WHY: 2-3 short sentences in plain English\n" +
        "WHAT_TO_WATCH: what must happen next on 15M/5M\n" +
        "ENTRY: when / at what idea\n" +
        "SL_LOGIC: where invalidation is\n" +
        "TP_LOGIC: partial and full target idea\n" +
        "RISK_NOTE: one caution line";
    } else if (task === "signal_reason") {
      system = "ApexEdge day bias helper. Honest. No markdown.";
      userText = prompt || JSON.stringify(context);
    } else {
      system = "You are ApexEdge Micro Intelligence. Be concise.";
      userText = prompt || context.prompt || "";
      if (!userText) return res.status(400).json({ error: "Missing prompt or task" });
    }

    const model = "gemini-2.0-flash";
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

    return res.status(200).json({ ok: true, provider: "gemini", task: task || "prompt", reply: reply });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: (err && err.message) || "AI request failed",
      message: (err && err.message) || "AI request failed"
    });
  }
};
