/**
 * ApexEdge Screenshot Scanner API
 * Vision: Gemini preferred, OpenAI fallback.
 */
var entitlements = require("../lib/entitlements");
var usage = require("../lib/scanner-usage");
var rateLimit = require("../lib/scanner-rate-limit");
var config = require("../lib/scanner-config");
var geminiVision = require("../lib/gemini-vision");
var supabaseAuth = require("../lib/supabase-auth");

var ALLOWED_SIGNALS = { BUY: 1, SELL: 1, WAIT: 1, "NO TRADE": 1, "INSUFFICIENT DATA": 1 };
var ALLOWED_QUALITY = { good: 1, partial: 1, insufficient: 1 };

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Apex-User-Email, X-Apex-Access-Code, X-Apex-Admin-Secret"
  );
  res.setHeader("Cache-Control", "no-store");
}

function parseBody(req) {
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body || "{}");
    } catch (e) {
      return null;
    }
  }
  return req.body || {};
}

function stripDataUrl(s) {
  var m = String(s || "").match(/^data:([^;]+);base64,(.+)$/i);
  if (m) return { mimeHint: m[1].toLowerCase(), b64: m[2].replace(/\s/g, "") };
  return { mimeHint: null, b64: String(s || "").replace(/\s/g, "") };
}

function isBase64(s) {
  if (!s || s.length < 16) return false;
  if (s.length > config.maxBase64Chars) return false;
  return /^[A-Za-z0-9+/]+=*$/.test(s);
}

function decodePrefix(b64, n) {
  try {
    return Buffer.from(b64.slice(0, Math.ceil((n * 4) / 3) + 4), "base64");
  } catch (e) {
    return null;
  }
}

function detectImage(b64) {
  var buf = decodePrefix(b64, 32);
  if (!buf || buf.length < 12) return { ok: false, code: "INVALID_IMAGE" };
  var mime = null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) mime = "image/png";
  else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) mime = "image/jpeg";
  else if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  )
    mime = "image/webp";
  else return { ok: false, code: "UNSUPPORTED_IMAGE" };
  var bytes = Math.floor((b64.length * 3) / 4);
  if (bytes < config.minBytes) return { ok: false, code: "INVALID_IMAGE" };
  if (bytes > config.maxBytes) return { ok: false, code: "IMAGE_TOO_LARGE" };
  return { ok: true, mime: mime, bytes: bytes };
}

function numOrNull(v) {
  if (v == null || v === "") return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}

function normalizeInstrument(raw) {
  var s = String(raw || "UNKNOWN").toUpperCase().replace(/\s+/g, "");
  if (/GOLD|XAU/.test(s)) return "XAUUSD";
  if (/BTC|BITCOIN/.test(s)) return "BTCUSD";
  if (/US100|NAS100|NASDAQ|NDX|USTEC/.test(s)) return "US100";
  if (/WTI|USOIL|OIL|CL/.test(s)) return "WTIUSD";
  if (s === "XAUUSD" || s === "BTCUSD" || s === "US100" || s === "WTIUSD") return s;
  return "UNKNOWN";
}

function sanitizeVision(raw) {
  if (!raw || typeof raw !== "object") return { ok: false, code: "INVALID_AI_RESPONSE" };
  var instrument = normalizeInstrument(raw.instrument);
  var dataQuality = String(raw.dataQuality || "partial").toLowerCase();
  if (!ALLOWED_QUALITY[dataQuality]) dataQuality = "partial";
  var signal = String(raw.signal || "WAIT").toUpperCase();
  if (!ALLOWED_SIGNALS[signal]) signal = "WAIT";
  var structure = raw.structure && typeof raw.structure === "object" ? raw.structure : {};
  var bool = function (k) {
    return !!structure[k];
  };
  var entry = raw.entry && typeof raw.entry === "object" ? raw.entry : {};
  var tps = Array.isArray(raw.takeProfit)
    ? raw.takeProfit.map(numOrNull).filter(function (x) {
        return x != null;
      }).slice(0, 3)
    : [];
  return {
    ok: true,
    visual: {
      instrument: instrument,
      timeframe: String(raw.timeframe || "unknown").slice(0, 32),
      currentPrice: numOrNull(raw.currentPrice),
      marketRegime: String(raw.marketRegime || "unclear").slice(0, 64),
      structure: {
        bos: bool("bos"),
        choch: bool("choch"),
        liquiditySweep: bool("liquiditySweep"),
        fvg: bool("fvg"),
        orderBlock: bool("orderBlock"),
        breakout: bool("breakout"),
        retest: bool("retest"),
        displacement: bool("displacement"),
        consolidation: bool("consolidation")
      },
      momentum: String(raw.momentum || "unclear").slice(0, 40),
      entry: { min: numOrNull(entry.min), max: numOrNull(entry.max) },
      stopLoss: numOrNull(raw.stopLoss),
      takeProfit: tps,
      riskReward: numOrNull(raw.riskReward),
      invalidation: String(raw.invalidation || "").slice(0, 240),
      checks: Array.isArray(raw.checks)
        ? raw.checks.map(function (c) {
            return String(c).slice(0, 120);
          }).slice(0, 12)
        : [],
      reasoning: String(raw.reasoning || "").slice(0, 800),
      dataQuality: dataQuality,
      suggestedSignal: signal,
      provider: raw._provider || null,
      model: raw._model || null
    }
  };
}

function decide(visual) {
  if (!visual || visual.dataQuality === "insufficient" || visual.suggestedSignal === "INSUFFICIENT DATA") {
    return {
      signal: "INSUFFICIENT DATA",
      score: 0,
      confidence: "NONE",
      decision: "Chart not clear enough"
    };
  }
  var s = visual.structure || {};
  var evidence = 0;
  if (s.bos) evidence++;
  if (s.choch) evidence++;
  if (s.liquiditySweep) evidence++;
  if (s.fvg) evidence++;
  if (s.orderBlock) evidence++;
  if (s.breakout) evidence++;
  if (s.retest) evidence++;
  if (s.displacement) evidence++;
  if (visual.momentum && !/unclear|neutral/i.test(visual.momentum)) evidence++;
  var hasLevels =
    visual.stopLoss != null ||
    visual.entry.min != null ||
    visual.entry.max != null ||
    (visual.takeProfit && visual.takeProfit.length);
  var score = 20 + evidence * 9;
  if (hasLevels) score += 15;
  if (visual.riskReward != null && visual.riskReward >= 1.2) score += 8;
  if (visual.dataQuality === "good") score += 8;
  score = Math.max(0, Math.min(100, Math.round(score)));

  var lean = visual.suggestedSignal;
  var signal = "WAIT";
  var decision = "Waiting for a clearer setup";

  // Trust the vision model more — user wants usable BUY/SELL
  if (lean === "NO TRADE") {
    signal = "NO TRADE";
    decision = "No clear trade on this chart";
  } else if ((lean === "BUY" || lean === "SELL") && (score >= 40 || evidence >= 2 || hasLevels)) {
    signal = lean;
    decision = "Direction from chart structure";
  } else if ((lean === "BUY" || lean === "SELL") && score >= 30) {
    signal = lean;
    decision = "Lean from chart — use tight risk";
  } else if (evidence === 0 && !hasLevels) {
    signal = "INSUFFICIENT DATA";
    decision = "Not enough visible structure";
  }

  var confidence =
    score >= 75 ? "HIGH" : score >= 55 ? "MEDIUM" : score >= 35 ? "LOW" : "NONE";
  return { signal: signal, score: score, confidence: confidence, decision: decision };
}

async function callOpenAIVision(apiKey, mime, b64) {
  var system =
    "You are ApexEdge chart analyst. VISUAL OBSERVATION only. " +
    "Supported: XAUUSD, BTCUSD, US100, WTI. Prefer clear BUY or SELL when structure is visible. Return JSON only.";
  var schema =
    '{"instrument":"XAUUSD|BTCUSD|US100|WTIUSD|UNKNOWN","timeframe":"string","currentPrice":number|null,' +
    '"signal":"BUY|SELL|WAIT|NO TRADE|INSUFFICIENT DATA","marketRegime":"string",' +
    '"structure":{"bos":boolean,"choch":boolean,"liquiditySweep":boolean,"fvg":boolean,"orderBlock":boolean,' +
    '"breakout":boolean,"retest":boolean,"displacement":boolean,"consolidation":boolean},' +
    '"momentum":"string","entry":{"min":number|null,"max":number|null},"stopLoss":number|null,' +
    '"takeProfit":[number],"riskReward":number|null,"invalidation":"string",' +
    '"checks":["string"],"reasoning":"string","dataQuality":"good|partial|insufficient"}';
  var r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.visionModel,
      temperature: 0.15,
      max_tokens: 1400,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            { type: "text", text: "Analyze this chart. Return JSON.\nSchema: " + schema },
            {
              type: "image_url",
              image_url: { url: "data:" + mime + ";base64," + b64, detail: "high" }
            }
          ]
        }
      ]
    })
  });
  var data = await r.json().catch(function () {
    return {};
  });
  if (!r.ok) {
    throw Object.assign(new Error("openai"), { code: "AI_UNAVAILABLE", status: r.status });
  }
  var content =
    data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content) throw Object.assign(new Error("empty"), { code: "INVALID_AI_RESPONSE" });
  var parsed = typeof content === "string" ? JSON.parse(content) : content;
  parsed._provider = "openai";
  parsed._model = config.visionModel;
  return parsed;
}

async function runVision(mime, b64) {
  var geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || "").trim();
  var openaiKey = (process.env.OPENAI_API_KEY || process.env.SCANNER_OPENAI_API_KEY || "").trim();
  var lastErr = null;
  if (geminiKey) {
    try {
      return await geminiVision.analyzeChart(geminiKey, mime, b64);
    } catch (e) {
      lastErr = e;
    }
  }
  if (openaiKey) {
    try {
      return await callOpenAIVision(openaiKey, mime, b64);
    } catch (e) {
      lastErr = e;
    }
  }
  if (!geminiKey && !openaiKey) {
    throw Object.assign(new Error("no_provider"), { code: "PROVIDER_NOT_CONFIGURED" });
  }
  throw lastErr || Object.assign(new Error("vision"), { code: "AI_UNAVAILABLE" });
}

async function livePrice(symbol) {
  try {
    if (symbol !== "XAUUSD" && symbol !== "BTCUSD" && symbol !== "WTIUSD") return null;
    var base = process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : null;
    if (!base) return null;
    var r = await fetch(base + "/api/price?symbol=" + encodeURIComponent(symbol), {
      headers: { Accept: "application/json" }
    });
    if (!r.ok) return null;
    var j = await r.json();
    if (j && j.quotes && j.quotes[symbol] && j.quotes[symbol].price != null)
      return Number(j.quotes[symbol].price);
    if (j && j.price != null) return Number(j.price);
    return null;
  } catch (e) {
    return null;
  }
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, code: "METHOD_NOT_ALLOWED", error: "POST only" });
  }
  try {
    var body = parseBody(req);
    if (body == null) {
      return res.status(400).json({ ok: false, code: "INVALID_IMAGE", error: "Malformed request body" });
    }

    var sessionToken = supabaseAuth.extractToken(req, body);
    var verified = null;
    if (sessionToken) {
      verified = await supabaseAuth.verifyAccessToken(sessionToken);
      if (!verified.ok) verified = null;
    }

    var identity = {
      email: (verified && verified.email) || body.email || req.headers["x-apex-user-email"] || "",
      accessCode: body.accessCode || req.headers["x-apex-access-code"] || "",
      adminSecret: body.adminSecret || req.headers["x-apex-admin-secret"] || "",
      userId: (verified && verified.userId) || body.userId || null,
      verifiedPlan: verified && verified.plan ? verified.plan : null,
      verifiedSession: !!(verified && verified.ok)
    };

    var gate = entitlements.canUseFeature(identity, "screenshot_scanner");
    if (!gate.allowed) {
      return res.status(403).json({
        ok: false,
        code: "PREMIUM_REQUIRED",
        error: "Screenshot Scanner is a Premium feature",
        plan: gate.plan
      });
    }

    var rl = await rateLimit.checkRateLimit(gate.usageKey);
    if (!rl.ok) {
      return res
        .status(429)
        .json({ ok: false, code: "RATE_LIMITED", error: "Too many scan requests. Try again shortly." });
    }

    var limit = entitlements.featureLimit("screenshot_scanner", gate.plan);
    var usageCheck = await usage.checkAndConsume(gate.usageKey, limit);
    if (!usageCheck.ok) {
      return res.status(429).json({
        ok: false,
        code: "USAGE_LIMIT_REACHED",
        error: usageCheck.error || "Monthly scan limit reached",
        used: usageCheck.used,
        limit: usageCheck.limit
      });
    }

    var raw = body.imageBase64 || body.image || "";
    if (!raw) return res.status(400).json({ ok: false, code: "INVALID_IMAGE", error: "No image provided" });
    var parsedImg = stripDataUrl(raw);
    if (!isBase64(parsedImg.b64)) {
      return res.status(400).json({ ok: false, code: "INVALID_IMAGE", error: "Malformed image data" });
    }
    var detected = detectImage(parsedImg.b64);
    if (!detected.ok) {
      return res.status(400).json({ ok: false, code: detected.code, error: "Invalid image" });
    }

    var visionRaw;
    try {
      visionRaw = await runVision(detected.mime, parsedImg.b64);
    } catch (ve) {
      var code = ve.code || "AI_UNAVAILABLE";
      var msg =
        code === "PROVIDER_NOT_CONFIGURED"
          ? "Analysis not configured — add GEMINI_API_KEY or OPENAI_API_KEY in Vercel"
          : "Analysis failed — try again in a moment";
      return res.status(code === "PROVIDER_NOT_CONFIGURED" ? 503 : 502).json({
        ok: false,
        code: code,
        error: msg
      });
    }

    var sanitized = sanitizeVision(visionRaw);
    if (!sanitized.ok) {
      return res
        .status(502)
        .json({ ok: false, code: "INVALID_AI_RESPONSE", error: "Could not parse analysis result" });
    }

    var visual = sanitized.visual;
    var decided = decide(visual);
    var screenshotOutdated = false;
    var live = null;
    if (visual.instrument === "XAUUSD" || visual.instrument === "BTCUSD" || visual.instrument === "WTIUSD") {
      live = await livePrice(visual.instrument);
      if (live != null && visual.currentPrice != null && visual.currentPrice > 0) {
        var frac = Math.abs(live - visual.currentPrice) / live;
        if (frac > config.priceStaleFraction) screenshotOutdated = true;
      }
    }

    return res.status(200).json({
      ok: true,
      analysis: {
        instrument: visual.instrument,
        timeframe: visual.timeframe,
        currentPrice: visual.currentPrice,
        livePrice: live,
        screenshotOutdated: screenshotOutdated,
        signal: decided.signal,
        score: decided.score,
        confidence: decided.confidence,
        decisionNote: decided.decision,
        marketRegime: visual.marketRegime,
        structure: visual.structure,
        momentum: visual.momentum,
        entry: visual.entry,
        stopLoss: visual.stopLoss,
        takeProfit: visual.takeProfit,
        riskReward: visual.riskReward,
        invalidation: visual.invalidation,
        checks: visual.checks,
        reasoning: visual.reasoning,
        dataQuality: visual.dataQuality,
        newsRisk: "UNKNOWN",
        newsNote: "",
        engine: visual.provider || null
      },
      usage: {
        plan: gate.plan,
        used: usageCheck.used,
        limit: usageCheck.limit,
        remaining: usageCheck.remaining,
        durable: !!usageCheck.durable
      },
      meta: { authMode: gate.authMode, model: visual.model || null },
      disclaimer: "Guidance only — not a guarantee. Markets change."
    });
  } catch (err) {
    return res.status(500).json({ ok: false, code: "SERVER_ERROR", error: "Scanner failed" });
  }
};
