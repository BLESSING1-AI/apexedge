/**
 * Provider-agnostic AI chain.
 * A rejected key is skipped quickly and remembered for a short time.
 * While Grok is unproven or failing, Gemini is tried first.
 * Keys are never returned.
 */
var grok = require("./grok");
var clock = require("./timeout");

var GEMINI_TIMEOUT_MS = 13000;
var GROK_TIMEOUT_MS = 8000;
var GROK_PROBE_MS = 2000;
var GROQ_TIMEOUT_MS = 8000;
var BAD_TTL_MS = 15 * 60 * 1000;
var GOOD_TTL_MS = 30 * 60 * 1000;
var GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash"];
var GROQ_MODEL = "llama-3.3-70b-versatile";
var STATE = global.__APEX_AI_PROVIDER_STATE__ || (global.__APEX_AI_PROVIDER_STATE__ = { bad: {}, good: {} });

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

function isRejectedKey(err) {
  var status = err && err.status;
  var msg = String((err && err.message) || err || "").toLowerCase();
  if (status === 401 || status === 403) return true;
  return /incorrect api key|invalid api key|api key not valid|unauthorized|unauthorised/.test(msg);
}

function shouldFallThrough(err) {
  var status = err && err.status;
  var msg = String((err && err.message) || err || "").toLowerCase();
  if (status === 401 || status === 403 || status === 429 || status === 402) return true;
  return /api key|unauthor|quota|rate limit|resource_exhausted|permission|billing|incorrect/.test(msg) || true;
}

function markProviderBad(name) {
  STATE.bad[name] = Date.now() + BAD_TTL_MS;
  delete STATE.good[name];
}

function markProviderGood(name) {
  STATE.good[name] = Date.now() + GOOD_TTL_MS;
  delete STATE.bad[name];
}

function isProviderBad(name) {
  var until = STATE.bad[name];
  if (!until) return false;
  if (Date.now() > until) {
    delete STATE.bad[name];
    return false;
  }
  return true;
}

function isProviderGood(name) {
  var until = STATE.good[name];
  if (!until) return false;
  if (Date.now() > until) {
    delete STATE.good[name];
    return false;
  }
  return true;
}

function resetProviderState() {
  STATE.bad = {};
  STATE.good = {};
}

function providerOrder() {
  var geminiOk = geminiKeys().length > 0 && !isProviderBad("gemini");
  var grokOk = !!grok.apiKey() && !isProviderBad("grok");
  var groqOk = !!groqKey() && !isProviderBad("groq");
  var order = [];
  if (geminiOk && (!grokOk || !isProviderGood("grok"))) order.push("gemini");
  if (grokOk) order.push("grok");
  if (geminiOk && order.indexOf("gemini") === -1) order.push("gemini");
  if (groqOk) order.push("groq");
  return order;
}

async function fetchJson(url, headers, body, timeoutMs) {
  try {
    var r = await clock.fetchWithTimeout(url, {
      method: "POST",
      headers: headers,
      body: JSON.stringify(body)
    }, timeoutMs);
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
  }, body, opts.timeoutMs || GEMINI_TIMEOUT_MS);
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
  }, body, opts.timeoutMs || GROQ_TIMEOUT_MS);
  var text = grok.extractText(data);
  if (!text) throw new Error("Groq returned an empty response");
  return { text: text, model: data.model || model, provider: "groq" };
}

async function runGemini(opts) {
  var deadline = Date.now() + (opts.geminiTimeoutMs || GEMINI_TIMEOUT_MS);
  var errors = [];
  var keys = geminiKeys();
  for (var i = 0; i < keys.length; i++) {
    var preferred = String(process.env.GEMINI_MODEL || GEMINI_MODELS[0]).trim();
    var models = [preferred].concat(GEMINI_MODELS);
    var tried = {};
    for (var m = 0; m < models.length; m++) {
      var model = models[m];
      if (!model || tried[model]) continue;
      var left = deadline - Date.now();
      if (left < 1500) break;
      tried[model] = true;
      try {
        return await geminiComplete(keys[i], model, Object.assign({}, opts, { timeoutMs: left }));
      } catch (e) {
        errors.push(redact(e.message || e));
        if (isRejectedKey(e) || (e && e.status === 429)) {
          var authErr = new Error(errors.join(" | "));
          authErr.status = e.status;
          throw authErr;
        }
      }
    }
  }
  throw new Error(errors.length ? errors.join(" | ") : "Gemini request failed");
}

async function runProvider(name, opts) {
  if (name === "gemini") return runGemini(opts);
  if (name === "grok") {
    var grokTimeout = isProviderGood("grok") ? GROK_TIMEOUT_MS : GROK_PROBE_MS;
    var gout = await grok.complete(Object.assign({}, opts, { timeoutMs: grokTimeout }));
    return { text: gout.text, model: gout.model, provider: "grok" };
  }
  return groqComplete(Object.assign({}, opts, { timeoutMs: GROQ_TIMEOUT_MS }));
}

async function complete(opts) {
  opts = opts || {};
  var errors = [];
  var order = providerOrder();
  for (var i = 0; i < order.length; i++) {
    var name = order[i];
    try {
      var out = await runProvider(name, opts);
      markProviderGood(name);
      return out;
    } catch (e) {
      errors.push(name + ": " + redact(e.message || e));
      if (isRejectedKey(e)) markProviderBad(name);
    }
  }
  var err = new Error(errors.length ? errors.join(" | ") : "No AI provider configured");
  err.code = errors.length ? "AI_FAILED" : "NO_KEY";
  throw err;
}

module.exports = {
  complete: complete,
  configured: configured,
  anyConfigured: anyConfigured,
  providerLabel: providerLabel,
  providerOrder: providerOrder,
  markProviderBad: markProviderBad,
  markProviderGood: markProviderGood,
  isProviderBad: isProviderBad,
  resetProviderState: resetProviderState,
  isRejectedKey: isRejectedKey,
  parseJson: grok.parseJson,
  publicError: redact,
  cleanKey: cleanKey,
  shouldFallThrough: shouldFallThrough,
  GEMINI_TIMEOUT_MS: GEMINI_TIMEOUT_MS
};
