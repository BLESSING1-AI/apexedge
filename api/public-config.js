/**
 * Public (non-secret) client configuration.
 * Never returns AI keys, admin secrets, or internal provider flags.
 */
module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "public, max-age=60");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "GET only" });
  }

  var supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  var supabaseAnon = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  return res.status(200).json({
    ok: true,
    supabase: supabaseUrl && supabaseAnon
      ? { url: supabaseUrl, anonKey: supabaseAnon }
      : null
  });
};
