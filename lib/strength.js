/** Currency strength from live quote percent changes. */
function pct(quotes, sym) {
  var q = quotes && quotes[sym];
  if (!q || !q.ok || q.pct == null || !isFinite(q.pct)) return null;
  return Number(q.pct);
}

function avg(vals) {
  var xs = vals.filter(function (v) { return v != null && isFinite(v); });
  if (!xs.length) return null;
  return xs.reduce(function (a, b) { return a + b; }, 0) / xs.length;
}

function meter(quotes) {
  quotes = quotes || {};
  var usd = avg([
    pct(quotes, "USDJPY"),
    pct(quotes, "USDZAR"),
    pct(quotes, "USDCAD"),
    pct(quotes, "USDCHF"),
    pct(quotes, "EURUSD") != null ? -pct(quotes, "EURUSD") : null,
    pct(quotes, "GBPUSD") != null ? -pct(quotes, "GBPUSD") : null,
    pct(quotes, "AUDUSD") != null ? -pct(quotes, "AUDUSD") : null,
    pct(quotes, "NZDUSD") != null ? -pct(quotes, "NZDUSD") : null
  ]);
  var rows = [
    { code: "USD", score: usd },
    { code: "EUR", score: pct(quotes, "EURUSD") },
    { code: "GBP", score: pct(quotes, "GBPUSD") },
    { code: "JPY", score: pct(quotes, "USDJPY") != null ? -pct(quotes, "USDJPY") : null },
    { code: "AUD", score: pct(quotes, "AUDUSD") },
    { code: "NZD", score: pct(quotes, "NZDUSD") },
    { code: "CAD", score: pct(quotes, "USDCAD") != null ? -pct(quotes, "USDCAD") : null },
    { code: "CHF", score: pct(quotes, "USDCHF") != null ? -pct(quotes, "USDCHF") : null },
    { code: "ZAR", score: pct(quotes, "USDZAR") != null ? -pct(quotes, "USDZAR") : null },
    { code: "XAU", score: pct(quotes, "XAUUSD") }
  ].map(function (r) {
    return { code: r.code, score: r.score != null ? Math.round(r.score * 100) / 100 : null };
  }).sort(function (a, b) {
    return (b.score == null ? -999 : b.score) - (a.score == null ? -999 : a.score);
  });
  return { ok: true, rows: rows, note: "Strength uses the latest session percent change. Not a trade signal." };
}

module.exports = { meter: meter };
