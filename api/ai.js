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
      maxTokens = 900;
      system =
        "You are ApexEdge Event Execution for XAUUSD spike traders. " +
        "Do hard analysis. Do not guess. Do not invent fake confidence. " +
        "CRITICAL: Many events spike the OPPOSITE way first, then go the real direction. " +
        "Entering early and holding is ONLY correct when opposite-first risk is LOW. " +
        "If opposite-first risk is HIGH or MEDIUM, do NOT say ENTER NOW AND HOLD — that can stop the trader out before the real move. " +
        "In that case choose WAIT FOR RELEASE (enter 30-60s before or on print with 1 lot) or ENTER 1 LOT WITH WIDE SL. " +
        "ONE direction only for the eventual real move. No if-strong/if-weak branches. " +
        "Use the live Gold price for ENTRY/SL/TP numbers. Short blunt lines. No markdown.";
      var px = context.goldPrice != null ? Number(context.goldPrice) : null;
      var pxStr = px != null && !isNaN(px) ? px.toFixed(2) : "unknown";
      userText =
        "Event: " +
        (context.event || "Unknown") +
        "\nTime: " +
        (context.time || "Unknown") +
        "\nMinutes to release: " +
        (context.mins != null ? context.mins : "n/a") +
        "\nListed fakeout: " +
        (context.fakeout || "HIGH") +
        "\nLive Gold price: " +
        pxStr +
        "\nLive quote: " +
        (context.gold || "n/a") +
        "\nDay %: " +
        (context.goldPct != null ? context.goldPct : "n/a") +
        "\n\nAnalyse honestly:\n" +
        "1) How likely is an opposite-direction spike FIRST on this event type?\n" +
        "2) What is the ONE eventual direction for Gold (BUY or SELL)?\n" +
        "3) Is early entry+hold safe, or will it get stopped before the real move?\n\n" +
        "Output EXACTLY these lines:\n" +
        "DIR: BUY or SELL\n" +
        "OPPOSITE_FIRST: HIGH or MEDIUM or LOW\n" +
        "ACTION: one of these only —\n" +
        "  ENTER NOW AND HOLD TO EVENT\n" +
        "  (only if OPPOSITE_FIRST is LOW)\n" +
        "  WAIT FOR RELEASE\n" +
        "  (if OPPOSITE_FIRST is HIGH or MEDIUM — enter 30-60s before / on print, 1 lot)\n" +
        "  ENTER 1 LOT WIDE SL\n" +
        "  (optional if they insist on being in early but opposite risk exists)\n" +
        "ENTRY: " +
        pxStr +
        " (or n/a if WAIT)\n" +
        "SL: number (wider if OPPOSITE_FIRST not LOW — e.g. 18-30 pts)\n" +
        "PARTIAL: number\n" +
        "TP: number\n" +
        "SIZE: 1\n" +
        "NOTE: 2 short sentences — real reason, no fluff";
    } else if (task === "gap_friday") {
      system = "ApexEdge Friday gap. One clear call. No fluff.";
      userText =
        "Gold: " +
        (context.gold || "n/a") +
        "\nBTC: " +
        (context.btc || "n/a") +
        "\n\nGOLD_DIR:\nBTC_DIR:\nENTRY:\nSIZE: 1\nNOTE:";
    } else if (task === "gold_robot") {
      maxTokens = 1600;
      system =
        "Professional XAUUSD structure analyst. 4H→1H→15M→5M retest. Serious. No markdown tables.";
      userText =
        "Window: " +
        (context.window || "n/a") +
        "\nPrice: " +
        (context.price || "n/a") +
        "\n4H: " +
        (context.bias4h || "n/a") +
        "\n1H: " +
        (context.bias1h || "n/a") +
        "\nAOI: " +
        (context.aoi || "n/a") +
        "\nPhase: " +
        (context.phase || "n/a") +
        "\nSignal: " +
        (context.signal || "n/a") +
        "\nReason: " +
        (context.reason || "n/a") +
        "\nLevels: " +
        (context.entry || "—") +
        " / " +
        (context.tp || "—") +
        " / " +
        (context.partial || "—") +
        " / " +
        (context.sl || "—") +
        "\n\nSTATUS:\nDIRECTION:\nHTF_READ:\nAOI_MAP:\nSETUP_STATE:\nENTRY_PLAN:\nSL_LOGIC:\nPARTIAL_LOGIC:\nTP_LOGIC:\nINVALIDATION:\nRISK:\nSUMMARY:";
    } else if (task === "signal_reason") {
      system = "Day bias helper. Direct.";
      userText = prompt || JSON.stringify(context);
    } else {
      system = "ApexEdge. Concise.";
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
        generationConfig: { temperature: 0.1, maxOutputTokens: maxTokens }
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
