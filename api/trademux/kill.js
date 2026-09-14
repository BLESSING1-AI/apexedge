const { tmFetch } = require("./_client");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body || "{}"); } catch (e) { body = {}; }
  }
  if (!body || body.confirm !== true) {
    return res.status(400).json({ ok: false, error: "confirm:true required for kill switch" });
  }

  try {
    let data = null;
    const paths = ["/v1/kill_switch", "/kill_switch", "/mt/kill_switch", "/v1/mt/close_all"];
    for (const p of paths) {
      try {
        data = await tmFetch(p, { method: "POST", body: { confirm: true } });
        break;
      } catch (e) {}
    }
    if (!data) return res.status(502).json({ ok: false, error: "Kill switch endpoint not available" });
    return res.status(200).json({ ok: true, result: data });
  } catch (err) {
    return res.status(err.status || 500).json({ ok: false, error: err.message });
  }
};
