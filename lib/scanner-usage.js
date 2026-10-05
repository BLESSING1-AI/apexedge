/**
 * Scanner usage counters (monthly).
 * Prefers Vercel KV; falls back to in-memory (per-instance, not durable).
 */

function hasKV() {
  return !!(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

var memory = {};

function monthKey(email) {
  var d = new Date();
  var ym = d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
  return "ae:scanner:usage:" + ym + ":" + (email || "anon");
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

async function getUsage(email) {
  var key = monthKey(email);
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

async function incrementUsage(email) {
  var key = monthKey(email);
  var n = (await getUsage(email)) + 1;
  if (hasKV()) {
    try {
      await kvSet(key, { count: n, updatedAt: Date.now() });
      return n;
    } catch (e) {
      /* fall through */
    }
  }
  memory[key] = n;
  return n;
}

/**
 * @param {number} limit -1 = unlimited
 */
async function checkAndConsume(email, limit) {
  if (limit === -1) {
    return { ok: true, used: await getUsage(email), limit: -1, remaining: -1 };
  }
  var used = await getUsage(email);
  if (used >= limit) {
    return { ok: false, used: used, limit: limit, remaining: 0, error: "Usage limit reached for this month" };
  }
  var next = await incrementUsage(email);
  return { ok: true, used: next, limit: limit, remaining: Math.max(0, limit - next) };
}

module.exports = { getUsage, incrementUsage, checkAndConsume, hasKV };
