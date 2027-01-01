/**
 * ApexEdge AI — Gemini (models/gemini-3.6-flash)
 * Keys: GEMINI_API_KEY_GOLD or GEMINI_API_KEY
 * Tasks: event_playbook | gap_friday | gold_robot | signal_reason
 */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const key = (
    process.env.GEMINI_API_KEY_GOLD ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();
  if (!key) {
    return res.status(503).json({
      ok: false,
      error: "GEMINI_API_KEY not set",
      message:
        "AI notes are optional. Add GEMINI_API_KEY_GOLD or GEMINI_API_KEY in Vercel Environment Variables, then Redeploy. The rest of the terminal works without this key."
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
    let maxTokens = 900;

    if (task === "event_playbook" || task === "event_analysis") {
      system =
        "You are ApexEdge Event Playbook. Serious, direct. FAKEOUT HIGH = 1 position only 30-60s before. " +
        "After: HOLD/partials if match; reverse if fake. No fluff. No markdown.";
      userText =
        "Event: " +
        (context.event || "Unknown") +
        "\nTime: " +
        (context.time || "Unknown") +
        "\nFakeout: " +
        (context.fakeout || "n/a") +
        "\nFocus: XAUUSD, BTCUSD\n\n" +
        "Fill:\nDIRECTION_IF_STRONG:\nDIRECTION_IF_WEAK:\nFAKEOUT:\nENTRY:\nSIZE:\nAFTER_MATCH:\nAFTER_FAKE:\nMOVE:\nREASON:";
    } else if (task === "gap_friday") {
      system =
        "You are ApexEdge Friday gap coach for Gold and Bitcoin. Serious analysis. No fluff. No markdown.";
      userText =
        "Gold: " +
        (context.gold || "n/a") +
        "\nBTC: " +
        (context.btc || "n/a") +
        "\n\nFill:\nGOLD_DIR:\nBTC_DIR:\nSIZE:\nENTRY:\nREASON:";
    } else if (task === "gold_robot") {
      maxTokens = 1600;
      system =
        "You are a professional XAUUSD structure analyst for ApexEdge. " +
        "Strategy fixed: 4H areas of interest → 1H refine → 15M break confirm → 5M retest hold. " +
        "SL must respect structure (beyond retest/broken level). Partial = first opposing AOI. TP = next AOI. " +
        "Be thorough and serious. Do not joke. Do not pad with empty motivation. " +
        "Write clear full sentences a trader can act on. No markdown tables. Use the line labels given.";
      userText =
        "Analyse this Gold robot scan in depth.\n\n" +
        "Window: " +
        (context.window || "n/a") +
        "\nLive price: " +
        (context.price || "n/a") +
        "\n4H structure: " +
        (context.bias4h || "n/a") +
        "\n1H structure: " +
        (context.bias1h || "n/a") +
        "\nAreas of interest (AOI): " +
        (context.aoi || "n/a") +
        "\nEngine phase: " +
        (context.phase || "n/a") +
        "\nEngine signal: " +
        (context.signal || "n/a") +
        "\nEngine reason: " +
        (context.reason || "n/a") +
        "\nEntry: " +
        (context.entry || "—") +
        " | Partial: " +
        (context.partial || "—") +
        " | TP: " +
        (context.tp || "—") +
        " | SL: " +
        (context.sl || "—") +
        "\n\nRespond with ALL of these sections fully filled (several sentences each where needed):\n\n" +
        "STATUS: TRADE or WAIT or IDLE_DAY\n" +
        "DIRECTION: BUY or SELL or NONE\n" +
        "HTF_READ: what 4H and 1H structure implies right now\n" +
        "AOI_MAP: which levels matter above and below price and why\n" +
        "SETUP_STATE: break / retest / no setup — what is missing if WAIT\n" +
        "ENTRY_PLAN: exact conditions before entering (15M then 5M)\n" +
        "SL_LOGIC: where invalidation sits and why it is structure-based\n" +
        "PARTIAL_LOGIC: first target and why\n" +
        "TP_LOGIC: final target and why\n" +
        "INVALIDATION: what cancels the idea completely\n" +
        "RISK: practical caution for this specific chart state\n" +
        "SUMMARY: 3-5 sentences final call for the trader";
    } else if (task === "signal_reason") {
      system = "ApexEdge day bias helper. Honest and direct. No fluff.";
      userText = prompt || JSON.stringify(context);
    } else {
      system = "You are ApexEdge Micro Intelligence. Be concise and serious.";
      userText = prompt || context.prompt || "";
      if (!userText) return res.status(400).json({ error: "Missing prompt or task" });
    }

    const model = "gemini-3.6-flash";
    const url =
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      model +
      ":generateContent?key=" +
      encodeURIComponent(key);

    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: system + "\n\n" + userText }] }],
        generationConfig: { temperature: 0.15, maxOutputTokens: maxTokens }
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
