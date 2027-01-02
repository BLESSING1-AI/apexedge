/**
 * xAI Grok client. Key from XAI_API_KEY only — never hardcode or return the key.
 * Uses the Responses API, with chat completions as a fallback.
 */
var DEFAULT_MODEL = "grok-4.7";
var API_HOSTS = ["https://api.x.ai/v1", "https://api.grok.com/v1"];
var TIMEOUT_MS = 8000;
var clock = require("./timeout");

function cleanKey(raw) {
  var key = String(raw || "").replace(/^\uFEFF/, "").trim();
  if ((key.charAt(0) === '"' && key.charAt(key.length - 1) === '"') || (key.charAt(0) === "'" && key.charAt(key.length - 1) === "'")) {
    key = key.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(key)) key = key.replace(/^bearer\s+/i, "").trim();
  return key;
}

function apiKey() {
  return cleanKey(process.env.XAI_API_KEY || process.env.GROK_API_KEY || "");
}

function modelName() {
  return String(process.env.XAI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
}

function publicError(err) {
  var msg = String((err && err.message) || err || "Grok request failed");
  var key = apiKey();
  if (key) msg = msg.split(key).join("[redacted]");
  msg = msg.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]");
  return msg.slice(0, 300);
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

function pickModel(ids, preferred) {
  ids = ids || [];
  if (preferred && ids.indexOf(preferred) !== -1) return preferred;
  var grok = ids.filter(function (id) {
    return /^grok-/i.test(id) && !/image|video|voice|tts|stt|imagine/i.test(id);
  });
  grok.sort();
  var stable = grok.filter(function (id) {
    return !/beta|latest|reasoning/i.test(id);
  });
  return stable[stable.length - 1] || grok[grok.length - 1] || preferred || DEFAULT_MODEL;
}

async function requestJson(url, key, body, method, timeoutMs) {
  try {
    var r = await clock.fetchWithTimeout(url, {
      method: method || "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json"
      },
      body: body ? JSON.stringify(body) : undefined
    }, timeoutMs || TIMEOUT_MS);
    var data = await r.json().catch(function () {
      return {};
    });
    if (!r.ok) {
      var msg = (data && (data.error && (data.error.message || data.error))) || data.code || "Grok HTTP " + r.status;
      var err = new Error(String(msg));
      err.status = r.status;
      throw err;
    }
    return data;
  } catch (e) {
    if (e && /timed out/i.test(String(e.message || e))) throw new Error("Grok request timed out");
    throw e;
  }
}

async function listModels(key) {
  var lastErr = null;
  for (var i = 0; i < API_HOSTS.length; i++) {
    try {
      var data = await requestJson(API_HOSTS[i] + "/models", key, null, "GET", 2500);
      var rows = (data && data.data) || [];
      return rows.map(function (row) {
        return row && row.id;
      }).filter(Boolean);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Grok model list failed");
}

async function completeOnce(key, model, opts) {
  var system = opts.system || "You are ApexEdge news analyst. Return JSON only.";
  var user = opts.user || "";
  var lastErr = null;
  for (var i = 0; i < API_HOSTS.length; i++) {
    var host = API_HOSTS[i];
    try {
      var data = await requestJson(host + "/responses", key, {
        model: model,
        store: false,
        temperature: 0.2,
        input: [
          { role: "system", content: system },
          { role: "user", content: user }
        ]
      }, "POST", opts.timeoutMs);
      var text = extractText(data);
      if (!text) throw new Error("Grok returned an empty response");
      return { text: text, model: data.model || model, raw: data };
    } catch (e1) {
      lastErr = e1;
      if (e1 && (e1.status === 401 || e1.status === 403 || /timed out/i.test(String(e1.message || "")))) throw e1;
    }
    try {
      var data2 = await requestJson(host + "/chat/completions", key, {
        model: model,
        temperature: 0.2,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user }
        ]
      }, "POST", opts.timeoutMs);
      var text2 = extractText(data2);
      if (!text2) throw new Error("Grok returned an empty response");
      return { text: text2, model: data2.model || model, raw: data2 };
    } catch (e2) {
      lastErr = e2;
      if (e2 && (e2.status === 401 || e2.status === 403 || /timed out/i.test(String(e2.message || "")))) throw e2;
    }
  }
  throw lastErr || new Error("Grok request failed");
}

async function complete(opts) {
  opts = opts || {};
  var key = apiKey();
  if (!key) {
    var err = new Error("XAI_API_KEY not set");
    err.code = "NO_KEY";
    throw err;
  }
  var model = opts.model || modelName();
  try {
    return await completeOnce(key, model, opts);
  } catch (e1) {
    if (e1 && (e1.status === 401 || e1.status === 403)) {
      var authErr = new Error(publicError(e1));
      authErr.status = e1.status;
      throw authErr;
    }
    if (e1 && /timed out/i.test(String(e1.message || ""))) throw e1;
    try {
      var ids = await listModels(key);
      var next = pickModel(ids, model);
      if (next && next !== model) return await completeOnce(key, next, opts);
    } catch (e2) {}
    throw new Error(publicError(e1));
  }
}

module.exports = {
  apiKey: apiKey,
  cleanKey: cleanKey,
  modelName: modelName,
  complete: complete,
  parseJson: parseJson,
  extractText: extractText,
  pickModel: pickModel,
  publicError: publicError,
  listModels: listModels
};
