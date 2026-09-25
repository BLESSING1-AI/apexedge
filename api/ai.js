/**
 * AI assist stub — returns structured guidance without external LLM
 * (Hobby plan: avoids extra paid dependencies).
 */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "POST only" });

  var body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  var task = body.task || "general";
  var ctx = body.context || {};

  var reply =
    "ApexEdge assist (" +
    task +
    "): Trade only with clear structure + momentum alignment. " +
    "Prefer high-quality setups; stand aside in news windows. " +
    "Risk small fixed %. No prediction guarantee.";

  if (task === "event_trade") {
    reply =
      "Event mode: reduce size or flat into the print. Wait for post-spike structure (BOS/CHoCH) before entry. " +
      "Event context: " +
      (ctx.event || "n/a") +
      ". Gold: " +
      (ctx.gold || "n/a") +
      ".";
  } else if (task === "gap_friday") {
    reply =
      "Friday gap: map weekly open vs current. Fade only at liquidity extremes with confirmation; else wait Monday. " +
      "Gold " +
      (ctx.gold || "n/a") +
      " · BTC " +
      (ctx.btc || "n/a") +
      ".";
  } else if (task === "gold" || task === "gold_robot") {
    reply =
      "Gold 03:00 desk: focus London pre-open liquidity. Align H1 bias with M5 trigger; avoid chasing extended moves.";
  }

  return res.status(200).json({ ok: true, reply: reply, model: "apex-local-assist" });
};
