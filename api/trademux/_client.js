/**
 * TradeMux HTTP client (server-side only)
 * Docs: https://docs.trademux.io/
 * Console: https://console.trademux.io/
 * Env: TRADE_MUX_API_KEY, TRADE_MUX_BASE_URL (optional)
 */
function getConfig() {
  const key = process.env.TRADE_MUX_API_KEY || process.env.TRADEMUX_API_KEY || "";
  const base = (process.env.TRADE_MUX_BASE_URL || process.env.TRADEMUX_BASE_URL || "https://api.trademux.io").replace(/\/$/, "");
  return { key: String(key).trim(), base };
}

async function tmFetch(path, options = {}) {
  const { key, base } = getConfig();
  if (!key) {
    const err = new Error("TRADE_MUX_API_KEY not set. Add it in Vercel Environment Variables (Production).");
    err.status = 500;
    err.code = "NO_API_KEY";
    throw err;
  }
  const url = base + path;
  const headers = Object.assign(
    {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: "Bearer " + key,
      "X-API-Key": key
    },
    options.headers || {}
  );
  const r = await fetch(url, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
  if (!r.ok) {
    const err = new Error((data && (data.message || data.error || data.detail)) || ("TradeMux HTTP " + r.status));
    err.status = r.status;
    err.data = data;
    throw err;
  }
  return data;
}

module.exports = { getConfig, tmFetch };
