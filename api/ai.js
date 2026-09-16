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
      maxTokens = 700;
      system =
        "You are ApexEdge Event Execution for a Gold (XAUUSD) spike trader. " +
        "THIS TRADER DOES NOT WANT SCENARIOS. No 'if strong / if weak'. No theory. " +
        "ONE direction only. They either ENTER NOW and HOLD into the event so the spike does not shake them out, " +
        "or they WAIT. " +
        "You MUST output exact prices using the live Gold price given. " +
        "SL must be wide enough for event noise (about 12-20 points). TP for the spike (about 25-50 points). " +
        "SIZE is always 1 position when fakeout is HIGH. " +
        "Be blunt. Short lines only. No markdown.";
      var px = context.goldPrice != null ? Number(context.goldPrice) : null;
      var pxStr = px != null && !isNaN(px) ? px.toFixed(2) : "unknown";
      userText =
        "Event: " +
        (context.event || "Unknown") +
        "\nTime: " +
        (context.time || "Unknown") +
        "\nMinutes to release: " +
        (context.mins != null ? context.mins : "n/a") +
        "\nFakeout listed: " +
        (context.fakeout || "HIGH") +
        "\nLive Gold price RIGHT NOW: " +
        pxStr +
        "\nLive Gold quote: " +
        (context.gold || "n/a") +
        "\nDay %: " +
        (context.goldPct != null ? context.goldPct : "n/a") +
        "\n\nPick ONE side for Gold into this event using live momentum + typical event behaviour. " +
        "Do NOT write strong/weak branches.\n\n" +
        "Output EXACTLY these lines and nothing else:\n" +
        "DIR: BUY\n" +
        "or\n" +
        "DIR: SELL\n" +
        "ACTION: ENTER NOW AND HOLD TO EVENT\n" +
        "ENTRY: " +
        pxStr +
        "\n" +
        "SL: (number — about 12-20 pts beyond ENTRY against DIR)\n" +
        "PARTIAL: (number — about 1.5x risk in DIR)\n" +
        "TP: (number — about 2.5-3.5x risk in DIR)\n" +
        "SIZE: 1\n" +
        "NOTE: one short sentence why this side";
    } else if (task === "gap_friday") {
      system =
        "ApexEdge Friday gap. One clear call per market. No fluff. No markdown.";
      userText =
        "Gold: " +
        (context.gold || "n/a") +
        "\nBTC: " +
        (context.btc || "n/a") +
        "\n\nOutput only:\nGOLD_DIR: BUY or SELL or SKIP\nBTC_DIR: BUY or SELL or SKIP\nENTRY: near Friday close\nSIZE: 1\nNOTE: one sentence";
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
        "\nLevels E/TP/P/SL: " +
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
