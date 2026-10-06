/**
 * Centralized scanner configuration (server-side only).
 * Override via environment variables — do not hard-code limits in handlers.
 *
 * Open beta: free tier is unlimited until paid plans return.
 */

function intEnv(name, fallback) {
  var v = parseInt(process.env[name] || "", 10);
  return isNaN(v) ? fallback : v;
}

module.exports = {
  maxBytes: intEnv("SCANNER_MAX_BYTES", 4 * 1024 * 1024),
  minBytes: intEnv("SCANNER_MIN_BYTES", 2048),
  maxDimension: intEnv("SCANNER_MAX_DIMENSION", 4096),
  maxBase64Chars: intEnv("SCANNER_MAX_BASE64_CHARS", 7 * 1024 * 1024),
  rateWindowMs: intEnv("SCANNER_RATE_WINDOW_MS", 60 * 1000),
  rateMaxPerWindow: intEnv("SCANNER_RATE_MAX", 15),
  premiumMonthlyLimit: intEnv("SCANNER_PREMIUM_MONTHLY_LIMIT", -1),
  freeMonthlyLimit: intEnv("SCANNER_FREE_MONTHLY_LIMIT", -1),
  visionModel: process.env.SCANNER_VISION_MODEL || "gpt-4o-mini",
  geminiModel: process.env.GEMINI_MODEL || process.env.SCANNER_GEMINI_MODEL || "gemini-2.5-flash",
  geminiThinkingBudget: intEnv("GEMINI_THINKING_BUDGET", 8192),
  priceStaleFraction: parseFloat(process.env.SCANNER_PRICE_STALE_FRACTION || "0.015") || 0.015,
  allowEmailPremiumDev: String(process.env.APEXEDGE_ALLOW_EMAIL_PREMIUM || "true").toLowerCase() !== "false"
};
