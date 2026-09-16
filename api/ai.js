/**
 * ApexEdge AI — Gemini (models/gemini-3.6-flash)
 * Keys: GEMINI_API_KEY_GOLD or GEMINI_API_KEY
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
    return res.status(500).json({
      error: "GEMINI_API_KEY not set",
      message:
        "Add GEMINI_API_KEY_GOLD or GEMINI_API_KEY in Vercel Environment Variables, then Redeploy."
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
      maxTokens = 1200;
      system =
        "You are ApexEdge Event Execution coach. The trader catches big news spikes on Gold (XAUUSD). " +
        "Be decisive and practical. FAKEOUT HIGH = start with ONE position only 30-60 seconds before release; add only after confirm. " +
        "Always give a clear GOLD direction for the primary scenario. " +
        "Use MARKET for last 30-60s; use LIMIT when still early. No fluff. No markdown.";
      userText =
        "Event: " +
        (context.event || "Unknown") +
        "\nTime: " +
        (context.time || "Unknown") +
        "\nMinutes to event: " +
        (context.mins != null ? context.mins : "n/a") +
        "\nFakeout risk: " +
        (context.fakeout || "n/a") +
        "\nExpected move note: " +
        (context.move || "n/a") +
        "\nLive Gold: " +
        (context.gold || "n/a") +
        "\nGold price: " +
        (context.goldPrice != null ? context.goldPrice : "n/a") +
        "\nGold day %: " +
        (context.goldPct != null ? context.goldPct : "n/a") +
        "\n\nFill EVERY line:\n" +
        "GOLD_DIR: BUY or SELL (primary lean for this event)\n" +
        "PRIMARY_ACTION: BUY NOW or SELL NOW or BUY LIMIT or SELL LIMIT or WAIT\n" +
        "LIMIT_PRICE: number if LIMIT, else n/a (use live gold as anchor if known)\n" +
        "WHEN: exact timing (e.g. 30-60s before / wait print)\n" +
        "SIZE: 1 only or controlled\n" +
        "DIRECTION_IF_STRONG: what strong data implies for Gold\n" +
        "DIRECTION_IF_WEAK: what weak data implies for Gold\n" +
        "FAKEOUT: HIGH or MEDIUM or LOW\n" +
        "AFTER_MATCH: hold / partials if spike matches GOLD_DIR\n" +
        "AFTER_FAKE: if first spike opposite — wait exhaust then reverse\n" +
        "SL_IDEA: structure-style stop idea in points from entry\n" +
        "TP_IDEA: realistic spike target idea\n" +
        "MOVE: Gold range expected\n" +
        "REASON: 3-5 serious sentences";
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
        "Strategy: 4H AOI → 1H refine → 15M break → 5M retest hold. " +
        "Be thorough and serious. No markdown tables.";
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
        "\nAOIs: " +
        (context.aoi || "n/a") +
        "\nPhase: " +
        (context.phase || "n/a") +
        "\nSignal: " +
        (context.signal || "n/a") +
        "\nReason: " +
        (context.reason || "n/a") +
        "\nLevels: Entry " +
        (context.entry || "—") +
        " TP " +
        (context.tp || "—") +
        " Partial " +
        (context.partial || "—") +
        " SL " +
        (context.sl || "—") +
        "\n\nFill:\nSTATUS:\nDIRECTION:\nHTF_READ:\nAOI_MAP:\nSETUP_STATE:\nENTRY_PLAN:\nSL_LOGIC:\nPARTIAL_LOGIC:\nTP_LOGIC:\nINVALIDATION:\nRISK:\nSUMMARY:";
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
