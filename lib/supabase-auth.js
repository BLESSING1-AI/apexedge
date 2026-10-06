/**
 * Supabase auth helpers (server-side).
 * Verifies user sessions via Supabase Auth API.
 */
function normalizeEmail(email) {
  return String(email || "")
    .trim()
    .toLowerCase();
}

async function verifyAccessToken(accessToken) {
  var token = String(accessToken || "").trim();
  if (!token || token.length < 20) {
    return { ok: false, error: "missing_token" };
  }

  var url = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  var anon = String(process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  if (!url || !anon) {
    return { ok: false, error: "supabase_not_configured" };
  }

  try {
    var r = await fetch(url + "/auth/v1/user", {
      method: "GET",
      headers: {
        Authorization: "Bearer " + token,
        apikey: anon,
        "Content-Type": "application/json"
      }
    });
    if (!r.ok) {
      return { ok: false, error: "invalid_session" };
    }
    var user = await r.json();
    if (!user || !user.id) {
      return { ok: false, error: "invalid_user" };
    }

    var email = normalizeEmail(user.email);
    var meta = user.app_metadata || {};
    var umeta = user.user_metadata || {};
    var plan = null;
    if (meta.role === "admin" || umeta.role === "admin" || meta.plan === "admin") plan = "admin";
    else if (meta.plan === "premium" || umeta.plan === "premium" || meta.role === "premium") plan = "premium";

    return {
      ok: true,
      user: user,
      email: email,
      userId: String(user.id),
      plan: plan
    };
  } catch (e) {
    return { ok: false, error: "verify_failed" };
  }
}

function extractToken(req, body) {
  body = body || {};
  var h = req.headers || {};
  var auth = h.authorization || h.Authorization || "";
  if (typeof auth === "string" && /^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, "").trim();
  }
  return body.sessionToken || body.accessToken || body.supabaseToken || null;
}

module.exports = {
  verifyAccessToken,
  extractToken,
  normalizeEmail
};
