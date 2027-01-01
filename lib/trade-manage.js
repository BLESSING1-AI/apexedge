/**
 * News-aware management for an open technical trade. SIGNAL-ONLY.
 */
var rules = require("./news-rules");
var life = require("./news-lifecycle");

function affects(event, symbol) {
  var type = rules.classify(event.name);
  var list = rules.instrumentsFor(type, event.currency);
  return list.indexOf(String(symbol || "").toUpperCase()) >= 0;
}

function eventDirectionFor(event, symbol) {
  var rule = rules.buildRuleSignal(event);
  var released = event.actual != null && event.actual !== "";
  if (released) {
    return rules.directionFor(symbol, rule.usdBias, rule.eventType, event.currency);
  }
  var forecast = rules.num(event.forecast);
  var previous = rules.num(event.previous);
  if (forecast == null || previous == null) return "WAIT";
  var pre = rules.buildRuleSignal({
    name: event.name,
    currency: event.currency,
    forecast: previous,
    actual: forecast
  });
  return rules.directionFor(symbol, pre.usdBias, pre.eventType, event.currency);
}

function recommend(trade, event, opts) {
  opts = opts || {};
  trade = trade || {};
  event = event || {};
  var symbol = String(trade.symbol || "").toUpperCase();
  var dir = String(trade.direction || "").toUpperCase();
  var stage = life.stageFor(event, opts.now || Date.now(), !!opts.hasHistory);
  var eventDir = opts.eventDirection || eventDirectionFor(event, symbol);
  var released = event.actual != null && event.actual !== "";
  var name = event.name || "event";
  var rec = "PROTECT";
  var headline;
  var reason;

  if (!affects(event, symbol)) {
    return {
      affects: false,
      recommendation: "NONE",
      headline: "No material news impact on " + symbol,
      reason: name + " is not a primary driver for " + symbol + ".",
      stage: stage,
      eventDirection: eventDir
    };
  }

  if (released) {
    if (eventDir === dir) {
      rec = "HOLD";
      headline = "HOLD after " + name + ": actual moved with your " + dir;
      reason = "Actual vs forecast points " + eventDir + " on " + symbol + ", the same way as the open trade.";
    } else if (eventDir === "WAIT") {
      rec = "PROTECT";
      headline = "Protect after " + name + ": print was in line or unclear";
      reason = "Actual did not give a clean follow-through. Take partials or move SL to breakeven.";
    } else {
      rec = "EXIT";
      headline = "EXIT after " + name + ": actual went against your " + dir;
      reason = "Actual vs forecast points " + eventDir + " on " + symbol + ", against the open " + dir + ".";
    }
  } else if (eventDir === dir) {
    rec = "HOLD";
    headline = (stage === "CONFIRMED" ? "CONFIRMED: " : "") + "HOLD through " + name + ": expected to move in your direction";
    reason = "Latest lean for " + symbol + " is " + eventDir + ", aligned with the open " + dir + ". Consider a TP extension or trail rather than a full exit.";
  } else if (eventDir === "WAIT") {
    rec = "PROTECT";
    headline = (stage === "CONFIRMED" ? "CONFIRMED: " : "") + "Protect before " + name + ": outcome too uncertain";
    reason = "No clean lean for " + symbol + ". Close, take partials, or move SL to breakeven before the print.";
  } else {
    rec = "PROTECT";
    headline = (stage === "CONFIRMED" ? "CONFIRMED: " : "") + "Protect before " + name + ": expected to move against your " + dir;
    reason = "Latest lean for " + symbol + " is " + eventDir + ", against the open " + dir + ". Close, take partials, or move SL to breakeven.";
  }

  return {
    affects: true,
    recommendation: rec,
    headline: headline,
    reason: reason,
    stage: stage,
    eventDirection: eventDir,
    tradeDirection: dir,
    symbol: symbol,
    suggestion: rec === "HOLD" ? "Trail SL and consider extending TP if the event confirms." : "Close, take partials, or move SL to breakeven.",
    disclaimer: "Signals are not financial advice."
  };
}

function pnlZar(trade, price, fx) {
  if (!trade || price == null || !isFinite(price)) return null;
  var symbol = String(trade.symbol || "").toUpperCase();
  var spec = null;
  try {
    spec = require("./position-size").specFor(symbol);
  } catch (e) {
    spec = { contract: 1, quote: "USD" };
  }
  var lots = Number(trade.lots);
  if (!(lots > 0)) lots = 0.01;
  var units = lots * (spec.contract || 1);
  var move = String(trade.direction).toUpperCase() === "SELL" ? Number(trade.entry) - Number(price) : Number(price) - Number(trade.entry);
  var quotePnl = move * units;
  var conv = require("./position-size").zarPerQuoteUnit(spec.quote || "USD", fx || {});
  if (!conv.ok) return { quotePnl: quotePnl, zar: null, lots: lots, reason: conv.reason };
  return { quotePnl: quotePnl, zar: quotePnl * conv.rate, lots: lots };
}

module.exports = {
  affects: affects,
  eventDirectionFor: eventDirectionFor,
  recommend: recommend,
  pnlZar: pnlZar
};
