/**
 * Provider-agnostic AI chain.
 * xAI Grok -> Gemini -> Groq. Auth, quota, and other provider failures fall through.
 * Keys are never returned.
 */
var grok = require("./grok");

var TIMEOUT_MS = 8000;
var clock = require("./timeout");
var GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash"];
var GROQ_MODEL = "llama-3.3-70b-versatile";

function cleanKey(raw) {
  return grok.cleanKey(raw);
}

function geminiKeys() {
  var keys = [];
  [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_GOLD].forEach(function (raw) {
    var key = cleanKey(raw);
    if (key && keys.indexOf(key) === -1) keys.push(key);
  });
  return keys;
}

function groqKey() {
  return cleanKey(process.env.GROQ_API_KEY || "");
}

function configured() {
  return {
    grok: !!grok.apiKey(),
    gemini: geminiKeys().length > 0,
    groq: !!groqKey()
  };
}

function anyConfigured() {
  var c = configured();
  return c.grok || c.gemini || c.groq;
}

function providerLabel(source) {
  if (source === "gemini") return "Gemini";
  if (source === "grok") return "Grok";
  if (source === "groq") return "Groq";
  return "Rules";
}

function redact(msg) {
  msg = String(msg || "");
  var secrets = [grok.apiKey(), groqKey()].concat(geminiKeys());
  secrets.forEach(function (key) {
    if (key) msg = msg.split(key).join("[redacted]");
  });
  return msg.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]").slice(0, 300);
}

function shouldFallThrough(err) {
  var status = err && err.status;
  var msg = String((err && err.message) || err || "").toLowerCase();
  if (status === 401 || status === 403 || status === 429 || status === 402) return true;
  return /api key|unauthor|quota|rate limit|resource_exhausted|permission|billing|incorrect/.test(msg) || true;
}

async function fetchJson(url, headers, body, timeoutMs) {
  try {
    var r = await clock.fetchWithTimeout(url, {
      method: "POST",
      headers: headers,
      body: JSON.stringify(body)
    }, timeoutMs || TIMEOUT_MS);
    var data = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      var msg = (data && data.error && (data.error.message || data.error)) || ("HTTP " + r.status);
      var err = new Error(String(msg));
      err.status = r.status;
      throw err;
    }
    return data;
  } catch (e) {
    if (e && /timed out/i.test(String(e.message || e))) throw new Error("AI request timed out");
    throw e;
  }
}

function geminiText(data) {
  var parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
  if (!parts) return "";
  return parts.map(function (p) { return p && p.text ? p.text : ""; }).join("\n").trim();
}

async function geminiComplete(key, model, opts) {
  var timeoutMs = opts.timeoutMs || TIMEOUT_MS;
  var url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
  var body = {
    systemInstruction: { parts: [{ text: opts.system || "You are a concise market analyst. Not financial advice." }] },
    contents: [{ role: "user", parts: [{ text: opts.user || "" }] }],
    generationConfig: { temperature: 0.2 }
  };
  if (opts.json) body.generationConfig.responseMimeType = "application/json";
  var data = await fetchJson(url, {
    "Content-Type": "application/json",
    "x-goog-api-key": key
  }, body, timeoutMs);
  var text = geminiText(data);
  if (!text) throw new Error("Gemini returned an empty response");
  return { text: text, model: model, provider: "gemini" };
}

async function groqComplete(opts) {
  var model = String(process.env.GROQ_MODEL || GROQ_MODEL).trim() || GROQ_MODEL;
  var body = {
    model: model,
    temperature: 0.2,
    messages: [
      { role: "system", content: opts.system || "You are a concise market analyst. Not financial advice." },
      { role: "user", content: opts.user || "" }
    ]
  };
  if (opts.json) body.response_format = { type: "json_object" };
  var data = await fetchJson("https://api.groq.com/openai/v1/chat/completions", {
    Authorization: "Bearer " + groqKey(),
    "Content-Type": "application/json"
  }, body, opts.timeoutMs || TIMEOUT_MS);
  var text = grok.extractText(data);
  if (!text) throw new Error("Groq returned an empty response");
  return { text: text, model: data.model || model, provider: "groq" };
}

async function completeInner(opts) {
  var errors = [];
  var deadline = Date.now() + (opts.timeoutMs || TIMEOUT_MS);
  function left() {
    return deadline - Date.now();
  }
  if (grok.apiKey()) {
    try {
      var gout = await grok.complete(Object.assign({}, opts, { timeoutMs: Math.max(1000, left()) }));
      return { text: gout.text, model: gout.model, provider: "grok" };
    } catch (e) {
      errors.push("grok: " + redact(e.message || e));
      if (!shouldFallThrough(e)) errors.push("grok failed");
    }
  }
  var keys = geminiKeys();
  for (var i = 0; i < keys.length; i++) {
    var models = [String(process.env.GEMINI_MODEL || GEMINI_MODELS[0]).trim()].concat(GEMINI_MODELS);
    var tried = {};
    for (var m = 0; m < models.length; m++) {
      var model = models[m];
      if (!model || tried[model]) continue;
      if (left() < 1200) break;
      tried[model] = true;
      try {
        return await geminiComplete(keys[i], model, Object.assign({}, opts, { timeoutMs: Math.max(1000, left()) }));
      } catch (e2) {
        errors.push("gemini: " + redact(e2.message || e2));
        if (e2 && (e2.status === 401 || e2.status === 403 || e2.status === 429)) break;
      }
    }
  }
  if (groqKey()) {
    try {
      if (left() < 1200) throw new Error("AI request timed out");
      return await groqComplete(Object.assign({}, opts, { timeoutMs: Math.max(1000, left()) }));
    } catch (e3) {
      errors.push("groq: " + redact(e3.message || e3));
    }
  }
  var err = new Error(errors.length ? errors.join(" | ") : "No AI provider configured");
  err.code = errors.length ? "AI_FAILED" : "NO_KEY";
  throw err;
}

async function complete(opts) {
  opts = opts || {};
  var budget = opts.timeoutMs || TIMEOUT_MS;
  return clock.withTimeout(completeInner(opts), budget, "AI request timed out");
}

module.exports = {
  complete: complete,
  configured: configured,
  anyConfigured: anyConfigured,
  providerLabel: providerLabel,
  parseJson: grok.parseJson,
  publicError: redact,
  cleanKey: cleanKey,
  shouldFallThrough: shouldFallThrough
};
