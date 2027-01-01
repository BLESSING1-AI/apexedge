/**
 * Rule-based news signals. Used when Grok is unavailable, and as a baseline
 * that Grok output is merged onto. SIGNAL-ONLY. Not financial advice.
 */
function num(v) {
  if (v == null || v === "") return null;
  var s = String(v).replace(/[% ,]/g, "").replace(/K$/i, "000").replace(/M$/i, "000000");
  var n = Number(s);
  return isFinite(n) ? n : null;
}

function classify(name) {
  var s = String(name || "").toUpperCase();
  if (/NONFARM|NFP|PAYROLL/.test(s)) return "NFP";
  if (/UNEMPLOYMENT RATE|JOBLESS/.test(s) && !/CLAIM/.test(s)) return "UNEMPLOYMENT";
  if (/CLAIM/.test(s)) return "CLAIMS";
  if (/CORE CPI|CPI CORE/.test(s)) return "CORE_CPI";
  if (/\bCPI\b|CONSUMER PRICE/.test(s)) return "CPI";
  if (/\bPPI\b|PRODUCER PRICE/.test(s)) return "PPI";
  if (/\bGDP\b/.test(s)) return "GDP";
  if (/RETAIL SALES/.test(s)) return "RETAIL";
  if (/\bISM\b|PMI/.test(s)) return "PMI";
  if (/FOMC|FEDERAL FUNDS|FED RATE|INTEREST RATE DECISION/.test(s)) return "FOMC";
  if (/PRESS CONFERENCE|POWELL/.test(s)) return "FOMC_PRESS";
  if (/ECB|LAGARDE/.test(s)) return "ECB";
  if (/BOE|BANK OF ENGLAND/.test(s)) return "BOE";
  if (/BOJ|BANK OF JAPAN/.test(s)) return "BOJ";
  if (/SARB|REPO RATE/.test(s)) return "SARB";
  return "OTHER";
}

function instrumentsFor(type, currency) {
  var c = String(currency || "").toUpperCase();
  if (type === "NFP" || type === "CPI" || type === "CORE_CPI" || type === "PPI" || type === "FOMC" || type === "FOMC_PRESS" || type === "CLAIMS" || type === "GDP" || type === "RETAIL") {
    return ["XAUUSD", "EURUSD", "USDJPY", "NAS100", "US30", "USDZAR"];
  }
  if (type === "ECB" || c === "EUR") return ["EURUSD", "XAUUSD", "GER30"];
  if (type === "BOE" || c === "GBP") return ["GBPUSD", "UK100", "XAUUSD"];
  if (type === "BOJ" || c === "JPY") return ["USDJPY", "JPN225", "XAUUSD"];
  if (type === "SARB" || c === "ZAR") return ["USDZAR", "XAUUSD"];
  if (c === "USD") return ["XAUUSD", "EURUSD", "USDJPY", "NAS100"];
  return ["XAUUSD", "EURUSD", "USDJPY"];
}

function usdBiasFromSurprise(type, surprise) {
  // surprise > 0 means actual stronger / hotter than forecast
  if (surprise == null) return "NEUTRAL";
  var hotUsd = surprise > 0;
  if (type === "CLAIMS" || type === "UNEMPLOYMENT") hotUsd = surprise < 0;
  if (Math.abs(surprise) < 1e-9) return "NEUTRAL";
  return hotUsd ? "USD_BULL" : "USD_BEAR";
}

function directionFor(symbol, usdBias, type, currency) {
  if (usdBias === "NEUTRAL") return "WAIT";
  var usdBull = usdBias === "USD_BULL";
  if (type === "ECB") return symbol === "EURUSD" ? (usdBull ? "BUY" : "SELL") : "WAIT";
  if (symbol === "EURUSD" || symbol === "GBPUSD" || symbol === "XAUUSD" || symbol === "XAGUSD") return usdBull ? "SELL" : "BUY";
  if (symbol === "USDJPY" || symbol === "USDZAR" || symbol === "USDCAD" || symbol === "USDCHF") return usdBull ? "BUY" : "SELL";
  if (symbol === "NAS100" || symbol === "US30" || symbol === "US500") return usdBull ? "SELL" : "BUY";
  return "WAIT";
}

function buildRuleSignal(event) {
  event = event || {};
  var type = classify(event.name);
  var instruments = instrumentsFor(type, event.currency);
  var actual = num(event.actual);
  var forecast = num(event.forecast);
  var previous = num(event.previous);
  var released = actual != null;
  var surprise = released && forecast != null ? actual - forecast : null;
  var usdBias = released ? usdBiasFromSurprise(type, surprise) : "NEUTRAL";
  var primary = instruments[0];
  var postDir = released ? directionFor(primary, usdBias, type, event.currency) : "WAIT";
  var preDir = "WAIT";
  if (!released && forecast != null && previous != null) {
    var preBias = usdBiasFromSurprise(type, forecast - previous);
    preDir = directionFor(primary, preBias, type, event.currency);
  }
  var confidence = 42;
  if (released && surprise != null && forecast) {
    var rel = Math.abs(surprise) / Math.max(Math.abs(forecast), 0.0001);
    confidence = Math.max(48, Math.min(78, Math.round(50 + rel * 80)));
  } else if (!released) {
    confidence = 38;
  }
  var pre =
    type === "FOMC" || type === "FOMC_PRESS"
      ? "Stand aside into the statement. After the first 5-minute candle, trade the hold only if the statement and press conference agree."
      : "Day-before bias only. Do not enter yet. Confirmation comes 5 to 2 minutes before the print.";
  var post = released
    ? postDir === "WAIT"
      ? "Actual is in line with forecast. Fade only a failed spike; otherwise stand aside."
      : "Trade " + postDir + " " + primary + " only after the first 5-minute candle confirms the surprise. Do not chase the first spike."
    : "Re-evaluate automatically when the actual figure prints.";

  return {
    source: "rules",
    phase: released ? "POST" : "PRE",
    eventType: type,
    instruments: instruments,
    primary: primary,
    preReleaseBias: preDir,
    postReleaseBias: postDir,
    direction: released ? postDir : preDir,
    entryApproach: released ? "WAIT_FIRST_M5_CLOSE" : "STRADDLE_OR_WAIT",
    preReleasePlan: pre,
    postReleasePlan: post,
    sl: null,
    tp: null,
    slNote: "Place SL beyond the first 5-minute spike extreme. Spreads widen sharply at the print.",
    tpNote: "First target about 1.5R to 2R. Scale out; news moves often retrace.",
    riskNotes: "Expect spread expansion and slippage. Cut size. One position. Not financial advice.",
    confidence: confidence,
    surprise: surprise,
    actual: actual,
    forecast: forecast,
    previous: previous,
    usdBias: usdBias,
    explanation:
      (released ? "Post-release rule signal. " : "Pre-release rule signal. ") +
      (surprise != null ? "Actual vs forecast surprise " + surprise + ". " : "Actual not released yet. ") +
      "USD bias " + usdBias + "."
  };
}

module.exports = {
  num: num,
  classify: classify,
  instrumentsFor: instrumentsFor,
  directionFor: directionFor,
  buildRuleSignal: buildRuleSignal
};
