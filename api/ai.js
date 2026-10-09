/**
 * ApexEdge AI explain — Gemini when key is set, local fallback otherwise
 */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "POST only" });

  var body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  var task = body.task || "explain_setup";
  var ctx = body.context || body.setup || {};

  function localExplain() {
    var bias = String(ctx.bias || "WAIT").toUpperCase();
    var lines = [];
    lines.push(
      "Setup is " +
        bias +
        (ctx.status ? " (" + ctx.status + ")" : "") +
        (ctx.score != null ? " · score " + ctx.score + "/100" : "") +
        "."
    );
    if (ctx.entry != null) lines.push("Entry around " + ctx.entry + ".");
    if (ctx.sl != null) lines.push("Stop at " + ctx.sl + " — beyond structure invalidation.");
    if (ctx.tp1 != null) lines.push("First target " + ctx.tp1 + (ctx.tp2 != null ? ", then " + ctx.tp2 : "") + ".");
    if (ctx.entrySource) lines.push("Entry reason: " + ctx.entrySource + ".");
    if (ctx.slSource) lines.push("Stop reason: " + ctx.slSource + ".");
    if (ctx.tpSource) lines.push("Targets: " + ctx.tpSource + ".");
    if (Array.isArray(ctx.why) && ctx.why.length) {
      lines.push("Structure notes: " + ctx.why.slice(0, 5).join("; ") + ".");
    }
    lines.push(
      "Trade only if price respects the level. Events can run far — keep risk fixed. Not a guarantee."
    );
    return lines.join(" ");
  }

  async function geminiExplain() {
    var key = (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || "").trim();
    if (!key) return null;

    var models = [
      process.env.GEMINI_MODEL || "gemini-2.0-flash",
      "gemini-2.0-flash",
      "gemini-2.0-flash-001",
      "gemini-2.5-flash",
      "gemini-flash-latest",
      "gemini-2.0-flash-lite"
    ];
    var prompt =
      "You are ApexEdge, a professional price-action trading desk assistant. " +
      "Explain this setup in plain English for a trader. Be specific about WHY the direction, " +
      "WHERE entry/stop/targets come from (structure, liquidity, FVG, sweeps), and HOW to manage risk. " +
      "Do NOT invent prices. Do NOT promise profits. Keep it under 180 words.\n\n" +
      "Setup JSON:\n" +
      JSON.stringify(
        {
          symbol: ctx.symbol,
          bias: ctx.bias,
          status: ctx.status,
          score: ctx.score,
          grade: ctx.grade,
          strategy: ctx.strategy || ctx.model,
          entry: ctx.entry,
          sl: ctx.sl,
          tp1: ctx.tp1,
          tp2: ctx.tp2,
          rr: ctx.rr,
          entrySource: ctx.entrySource,
          slSource: ctx.slSource,
          tpSource: ctx.tpSource,
          structure: ctx.structure,
          liquidity: ctx.liquidity,
          momentum: ctx.momentum,
          why: ctx.why,
          invalidation: ctx.invalidation
        },
        null,
        0
      );

    var lastErr = null;
    for (var i = 0; i < models.length; i++) {
      var model = models[i];
      if (!model) continue;
      try {
        var url =
          "https://generativelanguage.googleapis.com/v1beta/models/" +
          encodeURIComponent(model) +
          ":generateContent?key=" +
          encodeURIComponent(key);
        var r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 500 }
          })
        });
        var data = await r.json().catch(function () {
          return {};
        });
        if (!r.ok) {
          lastErr = (data.error && data.error.message) || String(r.status);
          continue;
        }
        var parts =
          data.candidates &&
          data.candidates[0] &&
          data.candidates[0].content &&
          data.candidates[0].content.parts;
        var text = "";
        if (parts) {
          for (var p = 0; p < parts.length; p++) {
            if (parts[p].text) text += parts[p].text;
          }
        }
        text = String(text || "").trim();
        if (text) return { reply: text, model: model, provider: "gemini" };
      } catch (e) {
        lastErr = e.message || String(e);
      }
    }
    return lastErr ? { error: lastErr } : null;
  }

  try {
    if (task === "explain_setup" || task === "why" || task === "general") {
      var g = await geminiExplain();
      if (g && g.reply) {
        return res.status(200).json({
          ok: true,
          reply: g.reply,
          model: g.model,
          provider: "gemini",
          source: "gemini"
        });
      }
      return res.status(200).json({
        ok: true,
        reply: localExplain(),
        model: "apex-local-assist",
        provider: "local",
        source: "local",
        note: g && g.error ? "Gemini unavailable" : "Gemini key not configured"
      });
    }

    var reply = localExplain();
    if (task === "event_trade") {
      reply =
        "Event mode: size down into the print. Wait for post-spike structure before adding. " +
        localExplain();
    }
    return res.status(200).json({ ok: true, reply: reply, model: "apex-local-assist", provider: "local" });
  } catch (err) {
    return res.status(200).json({
      ok: true,
      reply: localExplain(),
      model: "apex-local-assist",
      provider: "local",
      note: "Fallback after error"
    });
  }
};
