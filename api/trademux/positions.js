const { tmFetch } = require("./_client");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  try {
    let data = null;
    const paths = ["/v1/positions", "/positions", "/mt/positions", "/v1/mt/positions"];
    for (const p of paths) {
      try { data = await tmFetch(p); break; } catch (e) {}
    }
    if (!data) return res.status(502).json({ ok: false, error: "Could not fetch positions" });
    return res.status(200).json({ ok: true, positions: data.positions || data });
  } catch (err) {
    return res.status(err.status || 500).json({ ok: false, error: err.message, detail: err.data });
  }
};
