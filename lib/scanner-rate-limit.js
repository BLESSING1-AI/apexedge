/**
 * Short-term rate limiter for /api/scanner.
 * Prefer KV; memory fallback is DEVELOPMENT ONLY (not durable across instances).
 */
var config = require("./scanner-config");

var memory = {};

function hasKV() {
  return !!(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

function bucketKey(id) {
  var window = Math.floor(Date.now() / config.rateWindowMs);
  return "ae:scanner:rl:" + window + ":" + (id || "anon");
}

async function kvIncr(key) {
  var base = process.env.KV_REST_API_URL;
  var token = process.env.KV_REST_API_TOKEN;
  /* get-set approximate increment */
  var r = await fetch(base + "/get/" + encodeURIComponent(key), {
    headers: { Authorization: "Bearer " + token }
  });
  var n = 0;
  if (r.ok) {
    var j = await r.json();
    if (j.result != null) {
      try {
        var parsed = typeof j.result === "string" ? JSON.parse(j.result) : j.result;
        n = typeof parsed === "number" ? parsed : parsed && parsed.count != null ? Number(parsed.count) : 0;
      } catch (e) {
        n = 0;
      }
    }
  }
  n += 1;
  await fetch(base + "/set/" + encodeURIComponent(key), {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ count: n, at: Date.now() })
  });
  return n;
}

/**
 * @returns {{ ok: boolean, count?: number, limit?: number, code?: string, durable?: boolean }}
 */
async function checkRateLimit(identityKey) {
  var limit = config.rateMaxPerWindow;
  var key = bucketKey(identityKey);
  var durable = hasKV();
  try {
    var count;
    if (durable) {
      count = await kvIncr(key);
    } else {
      memory[key] = (memory[key] || 0) + 1;
      count = memory[key];
      /* prune old memory keys occasionally */
      if (Object.keys(memory).length > 500) {
        memory = {};
        memory[key] = count;
      }
    }
    if (count > limit) {
      return {
        ok: false,
        count: count,
        limit: limit,
        code: "RATE_LIMITED",
        durable: durable
      };
    }
    return { ok: true, count: count, limit: limit, durable: durable };
  } catch (e) {
    /* Fail closed for rate limit errors in production-minded mode */
    return { ok: false, code: "RATE_LIMITED", durable: durable, error: "Rate limit unavailable" };
  }
}

module.exports = { checkRateLimit, hasKV };
