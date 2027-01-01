/**
 * xAI Grok client. Key from XAI_API_KEY only — never hardcode.
 * Uses the Responses API, with chat completions as a fallback.
 */
function apiKey() {
  return String(process.env.XAI_API_KEY || process.env.GROK_API_KEY || "").trim();
}

function modelName() {
  return String(process.env.XAI_MODEL || "grok-4.7").trim() || "grok-4.7";
}

function extractText(payload) {
  if (!payload) return "";
  if (typeof payload.output_text === "string" && payload.output_text) return payload.output_text;
  if (Array.isArray(payload.output)) {
    var bits = [];
    payload.output.forEach(function (item) {
      (item.content || []).forEach(function (part) {
        if (part && (part.text || part.output_text)) bits.push(part.text || part.output_text);
      });
    });
    if (bits.length) return bits.join("\n");
  }
  var choice = payload.choices && payload.choices[0] && payload.choices[0].message;
  if (choice && choice.content) return String(choice.content);
  return "";
}

function parseJson(text) {
  var s = String(text || "").trim();
  if (s.indexOf("```") === 0) s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  var start = s.indexOf("{");
  var end = s.lastIndexOf("}");
  if (start >= 0 && end > start) s = s.slice(start, end + 1);
  return JSON.parse(s);
}

async function postJson(url, key, body) {
  var r = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  var data = await r.json().catch(function () {
    return {};
  });
  if (!r.ok) {
    var msg = (data && (data.error && (data.error.message || data.error))) || "Grok HTTP " + r.status;
    throw new Error(String(msg));
  }
  return data;
}

async function complete(opts) {
  var key = apiKey();
  if (!key) {
    var err = new Error("XAI_API_KEY not set");
    err.code = "NO_KEY";
    throw err;
  }
  var model = opts.model || modelName();
  var system = opts.system || "You are ApexEdge news analyst. Return JSON only.";
  var user = opts.user || "";
  try {
    var data = await postJson("https://api.x.ai/v1/responses", key, {
      model: model,
      store: false,
      temperature: 0.2,
      input: [
        { role: "system", content: system },
        { role: "user", content: user }
      ]
    });
    return { text: extractText(data), model: data.model || model, raw: data };
  } catch (e1) {
    var data2 = await postJson("https://api.x.ai/v1/chat/completions", key, {
      model: model,
      temperature: 0.2,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ]
    });
    return { text: extractText(data2), model: data2.model || model, raw: data2 };
  }
}

module.exports = {
  apiKey: apiKey,
  modelName: modelName,
  complete: complete,
  parseJson: parseJson,
  extractText: extractText
};
