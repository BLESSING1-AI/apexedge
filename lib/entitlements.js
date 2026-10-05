/**
 * Centralized entitlement / subscription abstraction.
 * Server-side only. Do not import from client bundles.
 *
 * Model: identity (email) → plan → feature flags → usage limits
 * Stripe can later set APEXEDGE_PREMIUM_EMAILS or KV entitlements.
 */

const ADMIN_EMAIL = "makaringerinoko@gmail.com";

const FEATURES = {
  screenshot_scanner: {
    freeLimit: 0,
    premiumLimit: parseInt(process.env.SCANNER_PREMIUM_MONTHLY_LIMIT || "100", 10) || 100,
    adminLimit: -1 /* unlimited */
  }
};

function normalizeEmail(email) {
  return String(email || "")
    .trim()
    .toLowerCase();
}

function isAdmin(email) {
  return normalizeEmail(email) === ADMIN_EMAIL;
}

function premiumEmailSet() {
  var raw = process.env.APEXEDGE_PREMIUM_EMAILS || "";
  return raw
    .split(/[,;\s]+/)
    .map(normalizeEmail)
    .filter(Boolean);
}

function isListedPremium(email) {
  var e = normalizeEmail(email);
  if (!e) return false;
  return premiumEmailSet().indexOf(e) !== -1;
}

/** Access code path for testing without full billing */
function accessCodeValid(code) {
  var expected = (process.env.APEXEDGE_PREMIUM_ACCESS_CODE || "").trim();
  if (!expected) return false;
  return String(code || "").trim() === expected;
}

/**
 * Resolve plan for an identity.
 * @returns {{ plan: 'admin'|'premium'|'free', email: string, isAdmin: boolean }}
 */
function resolvePlan(identity) {
  identity = identity || {};
  var email = normalizeEmail(identity.email);
  if (isAdmin(email)) {
    return { plan: "admin", email: email, isAdmin: true };
  }
  if (isListedPremium(email) || accessCodeValid(identity.accessCode)) {
    return { plan: "premium", email: email, isAdmin: false };
  }
  return { plan: "free", email: email, isAdmin: false };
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
  return {
    allowed: limit === -1 || limit > 0,
    plan: p.plan,
    email: p.email,
    isAdmin: p.isAdmin,
    limit: limit,
    feature: featureKey
  };
}

module.exports = {
  ADMIN_EMAIL,
  FEATURES,
  normalizeEmail,
  isAdmin,
  resolvePlan,
  hasPremiumAccess,
  featureLimit,
  canUseFeature
};
