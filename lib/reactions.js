/**
 * Past high-impact reaction stats from public H1 candles.
 * Does not invent forecast deviations when history is unavailable.
 */
var market = require("./market-data");

var PAST = [
  { name: "Nonfarm Payrolls (NFP)", type: "NFP", timeUtc: "2026-12-04T13:30:00.000Z", currency: "USD" },
  { name: "CPI", type: "CPI", timeUtc: "2026-12-10T13:30:00.000Z", currency: "USD" },
  { name: "FOMC Rate Decision", type: "FOMC", timeUtc: "2026-12-09T19:00:00.000Z", currency: "USD" },
  { name: "PCE Price Index", type: "CPI", timeUtc: "2026-12-23T13:30:00.000Z", currency: "USD" },
  { name: "GDP", type: "GDP", timeUtc: "2026-12-23T13:30:00.000Z", currency: "USD" }
];

var SYMBOLS = ["XAUUSD", "EURUSD", "US30"];

function pipSize(symbol) {
  if (symbol === "XAUUSD") return 0.1;
  if (symbol === "EURUSD") return 0.0001;
  if (symbol === "US30") return 1;
  return 0.0001;
}

function candleAtOrBefore(candles, tsSec) {
  var best = null;
  for (var i = 0; i < candles.length; i++) {
    if (candles[i].time <= tsSec) best = candles[i];
    else break;
  }
  return best;
}

function candleAtOrAfter(candles, tsSec) {
  for (var i = 0; i < candles.length; i++) {
    if (candles[i].time >= tsSec) return candles[i];
  }
  return null;
}

function measure(candles, eventMs, symbol) {
  var t0 = Math.floor(eventMs / 1000);
  var start = candleAtOrBefore(candles, t0);
  var h1 = candleAtOrAfter(candles, t0 + 3600);
  var h4 = candleAtOrAfter(candles, t0 + 4 * 3600);
  if (!start || !h1) return null;
  var move1 = h1.close - start.close;
  var move4 = h4 ? h4.close - start.close : null;
  var pip = pipSize(symbol);
  return {
    symbol: symbol,
    start: start.close,
    move1h: move1,
    move4h: move4,
    pips1h: move1 / pip,
    pips4h: move4 != null ? move4 / pip : null,
    direction1h: move1 > 0 ? "UP" : move1 < 0 ? "DOWN" : "FLAT"
  };
}

async function loadReactions() {
  var now = Date.now();
  var events = PAST.filter(function (e) {
    var ts = Date.parse(e.timeUtc);
    return e.currency === "USD" && ts < now && ts > now - 40 * 24 * 3600 * 1000;
  });
  var packs = {};
  await Promise.all(
    SYMBOLS.map(async function (sym) {
      packs[sym] = await market.getCandles(sym, "H1");
      packs[sym + ":D1"] = await market.getCandles(sym, "D1");
    })
  );
  var rows = [];
  events.forEach(function (ev) {
    var ts = Date.parse(ev.timeUtc);
    var reactions = [];
    SYMBOLS.forEach(function (sym) {
      var pack = packs[sym];
      var m = pack && pack.ok ? measure(pack.candles, ts, sym) : null;
      if (!m && packs[sym + ":D1"] && packs[sym + ":D1"].ok) {
        m = measure(packs[sym + ":D1"].candles, ts, sym);
        if (m) m.basis = "D1";
      } else if (m) m.basis = "H1";
      if (m) reactions.push(m);
    });
    if (reactions.length) {
      rows.push({
        name: ev.name,
        type: ev.type,
        timeUtc: ev.timeUtc,
        reactions: reactions,
        note: "Move from the H1 close before the print. Forecast deviation is omitted when historical actual/forecast is unavailable."
      });
    }
  });

  var summary = {};
  SYMBOLS.forEach(function (sym) {
    var pips = [];
    rows.forEach(function (row) {
      row.reactions.forEach(function (r) {
        if (r.symbol === sym && r.pips1h != null && r.basis !== "D1") pips.push(Math.abs(r.pips1h));
      });
    });
    var avg = pips.length ? pips.reduce(function (a, b) { return a + b; }, 0) / pips.length : null;
    summary[sym] = { samples: pips.length, avgAbsPips1h: avg != null ? Math.round(avg * 10) / 10 : null, note: "Average uses H1 samples only. Older gold prints fall back to the daily candle." };
  });

  return { ok: true, events: rows, summary: summary, symbols: SYMBOLS };
}

module.exports = { loadReactions: loadReactions, measure: measure, pipSize: pipSize, PAST: PAST };
