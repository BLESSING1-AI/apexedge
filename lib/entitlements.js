/**
 * Centralized entitlement / subscription abstraction.
 * SERVER-SIDE ONLY — never ship this module to the browser.
 *
 * OPEN ACCESS MODE (temporary):
 * All plans are treated as full access until paid auth is re-enabled.
 */
var config = require("./scanner-config");

var FEATURES = {
  screenshot_scanner: {
    freeLimit: config.freeMonthlyLimit,
    premiumLimit: config.premiumMonthlyLimit,
    adminLimit: -1
  }
};

function normalizeEmail(email) {
  return String(email || "")
    .trim()
    .toLowerCase();
}

function safeEqual(a, b) {
  a = String(a || "");
  b = String(b || "");
  if (!a || !b || a.length !== b.length) return false;
  var out = 0;
  for (var i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

function adminEmailSet() {
  var raw = process.env.APEXEDGE_ADMIN_EMAILS || "makaringerinoko@gmail.com";
  return raw
    .split(/[,;\s]+/)
    .map(normalizeEmail)
    .filter(Boolean);
}

function premiumEmailSet() {
  var raw =
    process.env.APEXEDGE_PREMIUM_EMAILS ||
    process.env.APEXEDGE_ADMIN_EMAILS ||
    "makaringerinoko@gmail.com";
  return raw
    .split(/[,;\s]+/)
    .map(normalizeEmail)
    .filter(Boolean);
}

function isAdminEmail(email) {
  var e = normalizeEmail(email);
  if (!e) return false;
  return adminEmailSet().indexOf(e) !== -1;
}

function adminSecretValid(secret) {
  var expected = String(process.env.APEXEDGE_ADMIN_SECRET || "").trim();
  if (!expected || expected.length < 16) return false;
  return safeEqual(String(secret || "").trim(), expected);
}

function accessCodeValid(code) {
  var expected = String(process.env.APEXEDGE_PREMIUM_ACCESS_CODE || "").trim();
  if (!expected || expected.length < 8) return false;
  return safeEqual(String(code || "").trim(), expected);
}

function resolvePlan(identity) {
  identity = identity || {};
  var email = normalizeEmail(identity.email);
  var userId = identity.userId ? String(identity.userId) : null;

  // Open access: everyone is premium until login/paywall returns
  var openAccess =
    String(process.env.APEXEDGE_OPEN_ACCESS || "true").toLowerCase() !== "false";

  if (openAccess) {
    var isAdmin = email && isAdminEmail(email);
    return {
      plan: isAdmin ? "admin" : "premium",
      email: email,
      userId: userId,
      isAdmin: !!isAdmin,
      authMode: "open_access",
      developmentOnly: false
    };
  }

  if (identity.verifiedSession && identity.verifiedPlan === "admin") {
    return {
      plan: "admin",
      email: email,
      userId: userId,
      isAdmin: true,
      authMode: "supabase_admin",
      developmentOnly: false
    };
  }
  if (identity.verifiedSession && identity.verifiedPlan === "premium") {
    return {
      plan: "premium",
      email: email,
      userId: userId,
      isAdmin: false,
      authMode: "supabase_premium",
      developmentOnly: false
    };
  }

  if (email && isAdminEmail(email)) {
    return {
      plan: "admin",
      email: email,
      userId: userId,
      isAdmin: true,
      authMode: identity.verifiedSession ? "supabase_admin_email" : "admin_email_bootstrap",
      developmentOnly: !identity.verifiedSession
    };
  }

  if (accessCodeValid(identity.accessCode)) {
    return {
      plan: "premium",
      email: email,
      userId: userId,
      isAdmin: false,
      authMode: "access_code",
      developmentOnly: !identity.verifiedSession
    };
  }

  if (identity.verifiedSession && email && premiumEmailSet().indexOf(email) !== -1) {
    return {
      plan: "premium",
      email: email,
      userId: userId,
      isAdmin: false,
      authMode: "supabase_email_allowlist",
      developmentOnly: false
    };
  }

  if (config.allowEmailPremiumDev && email && premiumEmailSet().indexOf(email) !== -1) {
    return {
      plan: "premium",
      email: email,
      userId: userId,
      isAdmin: false,
      authMode: "email_allowlist_dev",
      developmentOnly: true
    };
  }

  return {
    plan: "free",
    email: email,
    userId: userId,
    isAdmin: false,
    authMode: identity.verifiedSession ? "supabase_free" : "none",
    developmentOnly: !identity.verifiedSession
  };
}

function hasPremiumAccess(identity) {
  var p = resolvePlan(identity);
  return p.plan === "admin" || p.plan === "premium";
}

function featureLimit(featureKey, plan) {
  var f = FEATURES[featureKey];
  if (!f) return 0;
  if (plan === "admin") return f.adminLimit;
  if (plan === "premium") return f.premiumLimit;
  return f.freeLimit;
}

function canUseFeature(identity, featureKey) {
  var p = resolvePlan(identity);
  var limit = featureLimit(featureKey, p.plan);
  var allowed = limit === -1 || limit > 0;
  return {
    allowed: allowed,
    plan: p.plan,
    email: p.email,
    userId: p.userId,
    isAdmin: p.isAdmin,
    limit: limit,
    feature: featureKey,
    authMode: p.authMode,
    developmentOnly: !!p.developmentOnly,
    usageKey: p.userId || p.email || "anon"
  };
}

module.exports = {
  FEATURES,
  normalizeEmail,
  resolvePlan,
  hasPremiumAccess,
  featureLimit,
  canUseFeature,
  isAdminEmail,
  adminSecretValid,
  accessCodeValid
};
