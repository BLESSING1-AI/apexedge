/**
 * News-signal lifecycle. SIGNAL-ONLY.
 * Initial the day before, hourly then 15-min updates, confirm T-5..T-2, post-release manage.
 */
var rules = require("./news-rules");

var LEVEL_DIST = {
  XAUUSD: 8,
  XAGUSD: 0.25,
  EURUSD: 0.0025,
  GBPUSD: 0.0028,
  USDJPY: 0.28,
  USDZAR: 0.09,
  NAS100: 45,
  US30: 80,
  US500: 12
};

function minutesTo(event, now) {
  now = now || Date.now();
  return (Number(event.timestamp) - now) / 60000;
}

function released(event) {
  return event && event.actual != null && event.actual !== "";
}

function stageFor(event, now, hasHistory) {
  now = now || Date.now();
  var m = minutesTo(event, now);
  if (released(event)) return m < -90 ? "CLOSED" : "LIVE";
  if (m <= 5 && m >= -1) return "CONFIRMED";
  if (m > 24 * 60) return "SCHEDULED";
  if (!hasHistory) return "INITIAL";
  return "UPDATED";
}

function refreshIntervalMs(event, now) {
  var m = minutesTo(event, now || Date.now());
  if (released(event)) return 5 * 60 * 1000;
  if (m > 24 * 60) return null;
  if (m > 4 * 60) return 60 * 60 * 1000;
  if (m > 5) return 15 * 60 * 1000;
  return 60 * 1000;
}

function due(event, lastAt, now) {
  now = now || Date.now();
  var wait = refreshIntervalMs(event, now);
  if (wait == null) return false;
  if (!lastAt) return true;
  var m = minutesTo(event, now);
  if (!released(event) && m <= 5 && m >= -1 && (!lastAt || now - lastAt > 45 * 1000)) return true;
  if (released(event) && now - lastAt > 30 * 1000) return true;
  return now - lastAt >= wait;
}

function leanFromForecast(event) {
  var forecast = rules.num(event.forecast);
  var previous = rules.num(event.previous);
  var type = rules.classify(event.name);
  if (forecast == null || previous == null) return "WAIT";
  var surprise = forecast - previous;
  var usd = rules.buildRuleSignal({
    name: event.name,
    currency: event.currency,
    forecast: previous,
    actual: forecast
  });
  var primary = rules.instrumentsFor(type, event.currency)[0];
  if (usd.usdBias === "NEUTRAL") return "WAIT";
  return usd.direction === "WAIT" ? "WAIT" : usd.direction;
}

function levels(symbol, direction, price) {
  price = Number(price);
  if (!isFinite(price) || (direction !== "BUY" && direction !== "SELL")) {
    return { entry: null, sl: null, tp: null };
  }
  var dist = LEVEL_DIST[symbol] || Math.abs(price) * 0.002;
  if (direction === "BUY") return { entry: price, sl: price - dist, tp: price + dist * 1.8 };
  return { entry: price, sl: price + dist, tp: price - dist * 1.8 };
}

function postAction(confirmedDir, postDir) {
  if (!confirmedDir || confirmedDir === "WAIT") {
    if (postDir === "BUY" || postDir === "SELL") return "MANAGE";
    return "EXIT";
  }
  if (postDir === confirmedDir) return "HOLD";
  if (postDir === "WAIT") return "MANAGE";
  return "EXIT";
}

function applyStage(signal, event, opts) {
  opts = opts || {};
  var now = opts.now || Date.now();
  var stage = stageFor(event, now, !!opts.hasHistory);
  var prevDir = opts.previousDirection || null;
  var direction = signal.direction || "WAIT";
  if (stage === "INITIAL" || stage === "UPDATED" || stage === "SCHEDULED") {
    if ((!direction || direction === "WAIT") && !released(event)) {
      direction = leanFromForecast(event);
    }
  }
  var price = opts.price != null ? Number(opts.price) : null;
  var lv = levels(signal.primary, direction, price);
  var flipped = !!(prevDir && direction && prevDir !== direction && stage !== "INITIAL");
  if (flipped) stage = stage === "CONFIRMED" || stage === "LIVE" || stage === "CLOSED" ? stage : "DIRECTION_CHANGED";

  var ai = require("./ai");
  var headline = ai.providerLabel(signal.source) + " · " + direction;
  var action = null;
  if (stage === "CONFIRMED" && (direction === "BUY" || direction === "SELL")) {
    headline = "CONFIRMED: ENTER " + direction + " " + (signal.primary || "");
  }
  if (stage === "LIVE" || stage === "CLOSED") {
    action = postAction(opts.confirmedDirection || prevDir, signal.postReleaseBias || direction);
    headline = action + " · actual vs forecast";
  }

  return Object.assign({}, signal, {
    stage: stage,
    direction: direction,
    previousDirection: prevDir,
    directionChanged: flipped,
    changeLabel: flipped ? "Direction changed: " + prevDir + " -> " + direction : null,
    headline: headline,
    action: action,
    entry: lv.entry,
    sl: signal.sl != null ? signal.sl : lv.sl,
    tp: signal.tp != null ? signal.tp : lv.tp,
    price: price,
    generatedAt: new Date(now).toISOString(),
    refreshMs: refreshIntervalMs(event, now)
  });
}

module.exports = {
  minutesTo: minutesTo,
  stageFor: stageFor,
  refreshIntervalMs: refreshIntervalMs,
  due: due,
  leanFromForecast: leanFromForecast,
  levels: levels,
  postAction: postAction,
  applyStage: applyStage
};
