/**
 * Subscription store for ApexEdge push.
 * Uses Vercel KV when KV_REST_API_URL is set; otherwise in-memory (dev only).
 * Multi-device: each subscription is keyed by endpoint.
 */

const KEY = "ae:push:subs";
const SENT_KEY = "ae:push:sent";

let memory = { subs: {}, sent: {} };

function hasKV() {
  return !!(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

async function kvGet(key) {
  const base = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  const r = await fetch(base + "/get/" + encodeURIComponent(key), {
    headers: { Authorization: "Bearer " + token }
  });
  if (!r.ok) return null;
  const j = await r.json();
  return j.result != null ? JSON.parse(j.result) : null;
}

async function kvSet(key, value) {
  const base = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  await fetch(base + "/set/" + encodeURIComponent(key), {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(value)
  });
}

async function loadSubs() {
  if (hasKV()) {
    try {
      return (await kvGet(KEY)) || {};
    } catch (e) {
      console.warn("kv loadSubs", e.message);
      return {};
    }
  }
  return memory.subs;
}

async function saveSubs(subs) {
  if (hasKV()) {
    try {
      await kvSet(KEY, subs);
      return;
    } catch (e) {
      console.warn("kv saveSubs", e.message);
    }
  }
  memory.subs = subs;
}

async function loadSent() {
  if (hasKV()) {
    try {
      return (await kvGet(SENT_KEY)) || {};
    } catch (e) {
      return {};
    }
  }
  return memory.sent;
}

async function saveSent(sent) {
  if (hasKV()) {
    try {
      await kvSet(SENT_KEY, sent);
      return;
    } catch (e) { /* ignore */ }
  }
  memory.sent = sent;
}

async function addSubscription(sub, meta) {
  const subs = await loadSubs();
  const id = sub.endpoint;
  subs[id] = {
    subscription: sub,
    meta: meta || {},
    createdAt: subs[id] ? subs[id].createdAt : Date.now(),
    updatedAt: Date.now()
  };
  await saveSubs(subs);
  return { id, count: Object.keys(subs).length };
}

async function removeSubscription(endpoint) {
  const subs = await loadSubs();
  delete subs[endpoint];
  await saveSubs(subs);
  return { count: Object.keys(subs).length };
}

async function listSubscriptions() {
  const subs = await loadSubs();
  return Object.values(subs);
}

async function wasSent(signalId) {
  const sent = await loadSent();
  return !!sent[signalId];
}

async function markSent(signalId) {
  const sent = await loadSent();
  sent[signalId] = Date.now();
  /* prune entries older than 7 days */
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  Object.keys(sent).forEach(function (k) {
    if (sent[k] < cutoff) delete sent[k];
  });
  await saveSent(sent);
}

module.exports = {
  hasKV,
  addSubscription,
  removeSubscription,
  listSubscriptions,
  wasSent,
  markSent
};
