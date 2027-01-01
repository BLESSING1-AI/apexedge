var reactions = require("../reactions");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "GET only" });
  try {
    var data = await reactions.loadReactions();
    return res.status(200).json(data);
  } catch (e) {
    return res.status(200).json({ ok: false, error: String(e.message || e), events: [], summary: {} });
  }
};
