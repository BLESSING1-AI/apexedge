/**
 * ApexEdge Screenshot Scanner API
 * POST JSON: { imageBase64, mimeType, email?, accessCode? }
 * Server verifies premium entitlement before calling vision provider.
 * Images are processed ephemerally — not persisted.
 */
var entitlements = require("../lib/entitlements");
var usage = require("../lib/scanner-usage");

var MAX_BYTES = parseInt(process.env.SCANNER_MAX_BYTES || String(4 * 1024 * 1024), 10);
var ALLOWED_MIME = { "image/png": 1, "image/jpeg": 1, "image/jpg": 1, "image/webp": 1 };

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Apex-User-Email, X-Apex-Access-Code");
  res.setHeader("Cache-Control", "no-store");
}

function stripDataUrl(s) {
  var m = String(s || "").match(/^data:([^;]+);base64,(.+)$/i);
  if (m) return { mime: m[1].toLowerCase(), b64: m[2] };
  return { mime: null, b64: String(s || "").replace(/\s/g, "") };
}

function approxBytes(b64) {
  return Math.floor((b64.length * 3) / 4);
}

function parseBody(req) {
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body || "{}");
    } catch (e) {
      return {};
    }
  }
  return req.body || {};
}

function scoreFromVision(v) {
  if (!v || v.dataQuality === "insufficient" || v.signal === "INSUFFICIENT DATA") {
    return { signal: "INSUFFICIENT DATA", score: 0, confidence: "NONE" };
  }
  var score = 20;
  var s = v.structure || {};
  if (s.bos) score += 12;
  if (s.choch) score += 8;
  if (s.liquiditySweep) score += 12;
  if (s.fvg) score += 10;
  if (s.orderBlock) score += 6;
  if (v.momentum && /strong/i.test(String(v.momentum))) score += 10;
  else if (v.momentum && v.momentum !== "unclear") score += 5;
  if (v.entry && (v.entry.min || v.entry.max) && v.stopLoss) score += 10;
  if (v.riskReward != null && Number(v.riskReward) >= 1.5) score += 8;
  if (v.riskReward != null && Number(v.riskReward) >= 2) score += 4;
  if (v.marketRegime && /bull|bear|trend/i.test(String(v.marketRegime))) score += 6;
  if (v.dataQuality === "partial") score = Math.min(score, 55);
  if (v.dataQuality === "good") score = Math.min(100, score + 5);
  score = Math.max(0, Math.min(100, Math.round(score)));

  var signal = String(v.signal || "WAIT").toUpperCase();
  if (["BUY", "SELL", "WAIT", "NO TRADE", "INSUFFICIENT DATA"].indexOf(signal) < 0) signal = "WAIT";
  if (score < 40 && (signal === "BUY" || signal === "SELL")) signal = "WAIT";

  var confidence = score >= 80 ? "HIGH" : score >= 60 ? "MEDIUM" : score >= 40 ? "LOW" : "NONE";
  return { signal: signal, score: score, confidence: confidence };
}

async function callOpenAIVision(apiKey, mime, b64) {
  var system =
    "You are ApexEdge chart analyst. Analyze ONLY what is visible in the trading chart screenshot. " +
    "Primary instruments: XAUUSD/GOLD and BTCUSD/BTC. " +
    "If the chart is unreadable or missing levels, set signal to INSUFFICIENT DATA and dataQuality to insufficient. " +
    "Never invent prices or structure not visible. No guaranteed profit language. " +
    "Respond with JSON only matching the schema.";

  var schemaHint =
    '{"instrument":"XAUUSD|BTCUSD|UNKNOWN","timeframe":"string|unknown","currentPrice":number|null,' +
    '"signal":"BUY|SELL|WAIT|NO TRADE|INSUFFICIENT DATA","marketRegime":"string",' +
    '"structure":{"bos":boolean,"choch":boolean,"liquiditySweep":boolean,"fvg":boolean,"orderBlock":boolean,' +
    '"breakout":boolean,"retest":boolean,"displacement":boolean,"consolidation":boolean},' +
    '"momentum":"strong_bullish|bullish|neutral|bearish|strong_bearish|unclear",' +
    '"entry":{"min":number|null,"max":number|null},"stopLoss":number|null,' +
    '"takeProfit":[number],"riskReward":number|null,"invalidation":"string",' +
    '"checks":["string"],"reasoning":"string","dataQuality":"good|partial|insufficient"}';

  var r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.SCANNER_VISION_MODEL || "gpt-4o-mini",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            {
              type: "text",
              text:
                "Analyze this trading chart screenshot. Return JSON only.\nSchema: " + schemaHint
            },
            {
              type: "image_url",
              image_url: {
                url: "data:" + mime + ";base64," + b64,
                detail: "high"
              }
            }
          ]
        }
      ]
    })
  });

  var data = await r.json();
  if (!r.ok) {
    var msg = (data && data.error && data.error.message) || "Vision provider error " + r.status;
    throw new Error(msg);
  }
  var content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content) throw new Error("Empty vision response");
  var parsed = typeof content === "string" ? JSON.parse(content) : content;
  return parsed;
}

async function newsRiskHint() {
  try {
    /* Best-effort: calendar API on same origin is not callable easily; use optional env feed */
    return { newsRisk: false, newsNote: null };
  } catch (e) {
    return { newsRisk: false, newsNote: null };
  }
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "POST only" });

  try {
    var body = parseBody(req);
    var email =
      body.email ||
      req.headers["x-apex-user-email"] ||
      "";
    var accessCode =
      body.accessCode ||
      req.headers["x-apex-access-code"] ||
      "";

    var identity = { email: email, accessCode: accessCode };
    var gate = entitlements.canUseFeature(identity, "screenshot_scanner");

    if (!gate.allowed && gate.plan === "free") {
      return res.status(403).json({
        ok: false,
        code: "PREMIUM_REQUIRED",
        error: "Screenshot Scanner is a Premium feature",
        plan: gate.plan
      });
    }

    var limit = entitlements.featureLimit("screenshot_scanner", gate.plan);
    var usageCheck = await usage.checkAndConsume(gate.email || "anon", limit);
    if (!usageCheck.ok) {
      return res.status(429).json({
        ok: false,
        code: "LIMIT_REACHED",
        error: usageCheck.error || "Usage limit reached",
        used: usageCheck.used,
        limit: usageCheck.limit
      });
    }

    var raw = body.imageBase64 || body.image || "";
    if (!raw) {
      return res.status(400).json({ ok: false, code: "NO_IMAGE", error: "No image provided" });
    }

    var parsedImg = stripDataUrl(raw);
    var mime = (body.mimeType || parsedImg.mime || "image/jpeg").toLowerCase();
    if (mime === "image/jpg") mime = "image/jpeg";
    if (!ALLOWED_MIME[mime]) {
      return res.status(400).json({
        ok: false,
        code: "UNSUPPORTED_TYPE",
        error: "Unsupported image type. Use PNG, JPEG, or WebP."
      });
    }

    var bytes = approxBytes(parsedImg.b64);
    if (bytes < 1000) {
      return res.status(400).json({ ok: false, code: "INVALID_IMAGE", error: "Image too small or corrupt" });
    }
    if (bytes > MAX_BYTES) {
      return res.status(400).json({
        ok: false,
        code: "FILE_TOO_LARGE",
        error: "Image exceeds maximum size (" + Math.round(MAX_BYTES / 1024 / 1024) + "MB)"
      });
    }

    var apiKey = (process.env.OPENAI_API_KEY || process.env.SCANNER_OPENAI_API_KEY || "").trim();
    if (!apiKey) {
      return res.status(503).json({
        ok: false,
        code: "PROVIDER_NOT_CONFIGURED",
        error: "Vision provider not configured. Set OPENAI_API_KEY on the server."
      });
    }

    var vision;
    try {
      vision = await callOpenAIVision(apiKey, mime, parsedImg.b64);
    } catch (ve) {
      var em = ve.message || String(ve);
      if (/rate|quota|429/i.test(em)) {
        return res.status(429).json({ ok: false, code: "PROVIDER_RATE_LIMIT", error: "Vision provider rate limited. Try again shortly." });
      }
      if (/timeout/i.test(em)) {
        return res.status(504).json({ ok: false, code: "TIMEOUT", error: "Analysis timed out" });
      }
      return res.status(502).json({ ok: false, code: "PROVIDER_ERROR", error: em });
    }

    var scored = scoreFromVision(vision);
    var news = await newsRiskHint();

    var instrument = String(vision.instrument || "UNKNOWN").toUpperCase();
    if (/GOLD|XAU/.test(instrument)) instrument = "XAUUSD";
    else if (/BTC|BITCOIN/.test(instrument)) instrument = "BTCUSD";
    else if (instrument !== "XAUUSD" && instrument !== "BTCUSD") {
      /* keep UNKNOWN or partial */
    }

    var result = {
      ok: true,
      analysis: {
        instrument: instrument,
        timeframe: vision.timeframe || "unknown",
        currentPrice: vision.currentPrice != null ? vision.currentPrice : null,
        signal: scored.signal,
        score: scored.score,
        confidence: scored.confidence,
        marketRegime: vision.marketRegime || "—",
        structure: vision.structure || {},
        momentum: vision.momentum || "unclear",
        entry: vision.entry || { min: null, max: null },
        stopLoss: vision.stopLoss != null ? vision.stopLoss : null,
        takeProfit: Array.isArray(vision.takeProfit) ? vision.takeProfit : [],
        riskReward: vision.riskReward != null ? vision.riskReward : null,
        invalidation: vision.invalidation || "",
        checks: Array.isArray(vision.checks) ? vision.checks : [],
        reasoning: vision.reasoning || "",
        dataQuality: vision.dataQuality || "partial",
        newsRisk: !!(news && news.newsRisk),
        newsNote: (news && news.newsNote) || null
      },
      usage: {
        plan: gate.plan,
        used: usageCheck.used,
        limit: usageCheck.limit,
        remaining: usageCheck.remaining
      },
      disclaimer:
        "AI chart analysis only. Potential setup — not a guarantee. Markets can change instantly."
    };

    /* Do not return admin email or secrets */
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({
      ok: false,
      code: "SERVER_ERROR",
      error: err.message || "Scanner failed"
    });
  }
};
