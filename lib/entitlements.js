/**
 * Centralized entitlement / subscription abstraction.
 * SERVER-SIDE ONLY — never ship this module to the browser.
 *
 * SECURITY BOUNDARY:
 * - Supabase verified sessions (preferred) via identity.verifiedSession + userId
 * - Admin: verified session + email allow-list (or admin secret)
 * - Premium: access code OR verified email allow-list OR app_metadata.plan
 * - Client email alone is NOT full proof of identity for random users
 * - Owner/admin email is granted admin for product bootstrap (configured via APEXEDGE_ADMIN_EMAILS)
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

  if (identity.verifiedPlan === "admin" || identity.verifiedPlan === "premium") {
    return {
      plan: identity.verifiedPlan,
      email: email,
      userId: userId,
      isAdmin: identity.verifiedPlan === "admin",
      authMode: "verified_session",
      developmentOnly: false
    };
  }

  // Owner / admin email → admin (product owner bootstrap)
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

  if (isAdminEmail(email) && adminSecretValid(identity.adminSecret)) {
    return {
      plan: "admin",
      email: email,
      userId: userId,
      isAdmin: true,
      authMode: "admin_secret",
      developmentOnly: true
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

  // Verified session + premium allow-list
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
