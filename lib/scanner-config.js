/**
 * Centralized scanner configuration (server-side only).
 * Override via environment variables — do not hard-code limits in handlers.
 */

function intEnv(name, fallback) {
  var v = parseInt(process.env[name] || "", 10);
  return isNaN(v) ? fallback : v;
}

module.exports = {
  /** Max decoded image size (bytes) */
  maxBytes: intEnv("SCANNER_MAX_BYTES", 4 * 1024 * 1024),
  /** Min size to reject empty/corrupt */
  minBytes: intEnv("SCANNER_MIN_BYTES", 2048),
  /** Max width/height (pixels) */
  maxDimension: intEnv("SCANNER_MAX_DIMENSION", 4096),
  /** Max base64 string length accepted in body */
  maxBase64Chars: intEnv("SCANNER_MAX_BASE64_CHARS", 7 * 1024 * 1024),
  /** Short-term rate limit window (ms) */
  rateWindowMs: intEnv("SCANNER_RATE_WINDOW_MS", 60 * 1000),
  /** Max requests per identity per window */
  rateMaxPerWindow: intEnv("SCANNER_RATE_MAX", 5),
  /** Monthly premium scans */
  premiumMonthlyLimit: intEnv("SCANNER_PREMIUM_MONTHLY_LIMIT", 100),
  /** Free monthly scans */
  freeMonthlyLimit: intEnv("SCANNER_FREE_MONTHLY_LIMIT", 0),
  /** Vision model */
  visionModel: process.env.SCANNER_VISION_MODEL || "gpt-4o-mini",
  /** Price staleness threshold (fraction, e.g. 0.02 = 2%) */
  priceStaleFraction: parseFloat(process.env.SCANNER_PRICE_STALE_FRACTION || "0.015") || 0.015,
  /** DEVELOPMENT ONLY: allow premium from email allow-list without real auth */
  allowEmailPremiumDev: String(process.env.APEXEDGE_ALLOW_EMAIL_PREMIUM || "").toLowerCase() === "true"
};
