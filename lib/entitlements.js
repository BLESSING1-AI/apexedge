/**
 * Centralized entitlement / subscription abstraction.
 * SERVER-SIDE ONLY — never ship this module to the browser.
 *
 * SECURITY BOUNDARY (current):
 * - ApexEdge has no real authentication yet.
 * - Client-supplied email is NOT proof of identity.
 * - Admin requires: email in APEXEDGE_ADMIN_EMAILS + matching APEXEDGE_ADMIN_SECRET.
 * - Premium requires: valid APEXEDGE_PREMIUM_ACCESS_CODE (preferred),
 *   or DEVELOPMENT-ONLY email allow-list when APEXEDGE_ALLOW_EMAIL_PREMIUM=true.
 * - This is NOT production-grade authentication.
 *
 * Future plug-in shape:
 *   authenticatedUserId → subscription → entitlements → feature → usage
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
  var raw = process.env.APEXEDGE_PREMIUM_EMAILS || "";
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

/** Admin secret must be set server-side; empty secret never authenticates. */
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

/**
 * Resolve plan from request identity.
 * Prefer identity.userId when real auth is added later.
 *
 * @param {{ email?: string, accessCode?: string, adminSecret?: string, userId?: string, planOverride?: string }} identity
 */
function resolvePlan(identity) {
  identity = identity || {};
  var email = normalizeEmail(identity.email);
  var userId = identity.userId ? String(identity.userId) : null;

  /* Future: if identity.verifiedSession / JWT plan is present, trust that first */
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

  /* Admin: email allow-list AND admin secret — email alone is NEVER enough */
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

  /* Premium: access code (shared secret for pre-billing phase) */
  if (accessCodeValid(identity.accessCode)) {
    return {
      plan: "premium",
      email: email,
      userId: userId,
      isAdmin: false,
      authMode: "access_code",
      developmentOnly: true
    };
  }

  /* DEVELOPMENT ONLY: email allow-list (explicit opt-in; not identity proof) */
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
    authMode: "none",
    developmentOnly: true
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
