/**
 * Scanner usage counters (monthly).
 * Prefer Vercel KV for durable counts.
 * Memory fallback is DEVELOPMENT ONLY — not reliable across serverless instances.
 */
var config = require("./scanner-config");

function hasKV() {
  return !!(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

var memory = {};

function monthKey(id) {
  var d = new Date();
  var ym = d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
  return "ae:scanner:usage:" + ym + ":" + (id || "anon");
}

async function kvGet(key) {
  var base = process.env.KV_REST_API_URL;
  var token = process.env.KV_REST_API_TOKEN;
  var r = await fetch(base + "/get/" + encodeURIComponent(key), {
    headers: { Authorization: "Bearer " + token }
  });
  if (!r.ok) return null;
  var j = await r.json();
  if (j.result == null) return null;
  try {
    return typeof j.result === "string" ? JSON.parse(j.result) : j.result;
  } catch (e) {
    return j.result;
  }
}

async function kvSet(key, value) {
  var base = process.env.KV_REST_API_URL;
  var token = process.env.KV_REST_API_TOKEN;
  await fetch(base + "/set/" + encodeURIComponent(key), {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(value)
  });
}

async function getUsage(id) {
  var key = monthKey(id);
  if (hasKV()) {
    try {
      var v = await kvGet(key);
      return typeof v === "number" ? v : v && v.count != null ? Number(v.count) : 0;
    } catch (e) {
      return 0;
    }
  }
  return memory[key] || 0;
}

/**
 * Check limit then increment (best-effort; true atomicity needs Redis INCR).
 * @param {number} limit -1 = unlimited
 */
async function checkAndConsume(id, limit) {
  var durable = hasKV();
  if (limit === -1) {
    return {
      ok: true,
      used: await getUsage(id),
      limit: -1,
      remaining: -1,
      durable: durable,
      developmentOnly: !durable
    };
  }
  var used = await getUsage(id);
  if (used >= limit) {
    return {
      ok: false,
      used: used,
      limit: limit,
      remaining: 0,
      code: "USAGE_LIMIT_REACHED",
      error: "Monthly scan limit reached",
      durable: durable,
      developmentOnly: !durable
    };
  }
  var next = used + 1;
  var key = monthKey(id);
  if (hasKV()) {
    try {
      await kvSet(key, { count: next, updatedAt: Date.now() });
    } catch (e) {
      return {
        ok: false,
        code: "USAGE_LIMIT_REACHED",
        error: "Usage store unavailable",
        durable: false,
        developmentOnly: true
      };
    }
  } else {
    memory[key] = next;
  }
  return {
    ok: true,
    used: next,
    limit: limit,
    remaining: Math.max(0, limit - next),
    durable: durable,
    developmentOnly: !durable
  };
}

module.exports = {
  getUsage,
  checkAndConsume,
  hasKV,
  configNote: "Memory usage counters are development-only"
};
