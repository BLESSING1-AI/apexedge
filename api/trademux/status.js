const { getConfig, tmFetch } = require("./_client");

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });

  const { key, base } = getConfig();
  if (!key) {
    return res.status(200).json({
      ok: false,
      connected: false,
      message: "Add TRADE_MUX_API_KEY in Vercel (Production), then Redeploy. Get key at https://console.trademux.io/"
    });
  }

  try {
    let data = null;
    const paths = ["/v1/status", "/status", "/mt/status", "/v1/mt/status"];
    let lastErr = null;
    for (const p of paths) {
      try {
        data = await tmFetch(p);
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!data) {
      return res.status(200).json({
        ok: false,
        connected: false,
        apiKeyConfigured: true,
        baseUrl: base,
        message: "API key is set but status endpoint did not respond. Confirm base URL and that MT EA / OANDA is active in TradeMux console.",
        hint: lastErr && lastErr.message
      });
    }
    return res.status(200).json({ ok: true, connected: true, apiKeyConfigured: true, baseUrl: base, status: data });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      connected: false,
      apiKeyConfigured: true,
      message: err.message || "TradeMux status failed"
    });
  }
};
