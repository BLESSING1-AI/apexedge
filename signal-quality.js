/**
 * ApexEdge Signal Quality Gate
 * Fewer signals. Higher confluence. No weak structure-only trades.
 * Runs after PA engine (+ guard), before hard lock.
 */
(function (global) {
  "use strict";

  var WEAK_SETUPS = {
    "STRUCTURE BIAS": true,
    DISPLACEMENT: true,
    "BREAK CONTINUATION": true
  };

  var STRONG_SETUPS = {
    "LIQUIDITY SWEEP REVERSAL": true,
    "LIQUIDITY LOW REVERSAL": true,
    "BOS CONTINUATION": true,
    "FVG RETEST": true
  };

  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  function countConfluence(r) {
    var n = 0;
    var why = (r.why || []).join(" ").toUpperCase();
    var conf = (r.confirms || []).join(" ").toUpperCase();
    var text = why + " " + conf + " " + String(r.strategy || "").toUpperCase();

    if (text.indexOf("HTF") >= 0 || text.indexOf("HIGHER TIMEFRAME") >= 0) n++;
    if (text.indexOf("DISPLACEMENT") >= 0 || text.indexOf("BOS") >= 0 || text.indexOf("CHOCH") >= 0)
      n++;
    if (text.indexOf("LIQUIDITY") >= 0 || text.indexOf("SWEEP") >= 0) n++;
    if (text.indexOf("FVG") >= 0 || text.indexOf("IMBALANCE") >= 0) n++;
    if (text.indexOf("DEMAND") >= 0 || text.indexOf("SUPPLY") >= 0) n++;
    if (text.indexOf("DISCOUNT") >= 0 || text.indexOf("PREMIUM") >= 0) n++;
    return n;
  }

  function riskOk(r, atr) {
    var entry = num(r.entry);
    var sl = num(r.sl);
    if (entry == null || sl == null) return false;
    var risk = Math.abs(entry - sl);
    if (risk <= 0) return false;
    // Gold: avoid tiny stops that get noise-stopped; BTC: scale higher
    var minRisk = atr != null ? atr * 0.28 : entry * 0.0004;
    var maxRisk = atr != null ? atr * 1.6 : entry * 0.012;
    if (String(r.symbol || "").indexOf("BTC") >= 0) {
      minRisk = atr != null ? atr * 0.25 : 80;
      maxRisk = atr != null ? atr * 1.8 : 900;
    }
    if (risk < minRisk) return false;
    if (risk > maxRisk) return false;
    return true;
  }

  function rrOk(r) {
    var rr = num(r.rr);
    if (rr == null) {
      var entry = num(r.entry),
        sl = num(r.sl),
        tp1 = num(r.tp1);
      if (entry != null && sl != null && tp1 != null) {
        var risk = Math.abs(entry - sl);
        if (risk > 0) rr = Math.abs(tp1 - entry) / risk;
      }
    }
    return rr != null && rr >= 1.6;
  }

  function priceNearEntry(r, px) {
    if (px == null) return true;
    var entry = num(r.entry);
    var sl = num(r.sl);
    if (entry == null || sl == null) return false;
    var risk = Math.abs(entry - sl) || 1;
    // Entry more than 1.2R away from live price = stale / chase
    return Math.abs(px - entry) <= risk * 1.2;
  }

  function upgradeStatus(score, strategy) {
    var strong = !!STRONG_SETUPS[String(strategy || "").toUpperCase()];
    if (score >= 86 && strong) return "A+ SETUP";
    if (score >= 78) return "A SETUP";
    if (score >= 68) return "B SETUP";
    if (score >= 55) return "WATCH";
    return "NO TRADE";
  }

  function gate(result, opts) {
    if (!result) return result;
    opts = opts || {};
    var bias = String(result.bias || "").toUpperCase();
    if (bias !== "BUY" && bias !== "SELL") return result;

    var strategy = String(result.strategy || result.model || "").toUpperCase();
    // Map common fields
    if (!strategy || strategy === "—" || strategy === "NULL") {
      strategy = String((result.confirms && result.confirms[0]) || "").toUpperCase();
    }
    // Pull strategy from why if PA used setup name elsewhere
    var why0 = (result.why && result.why[0]) || "";
    if (result.stages && result.stages.setup) strategy = String(result.stages.setup).toUpperCase();

    var score = num(result.score) || 0;
    var conf = countConfluence(result);
    var atr = num(result.atr);
    var px = null;
    if (opts.quote && opts.quote.price != null) px = num(opts.quote.price);

    var blockers = result.blockers ? result.blockers.slice() : [];
    var pass = true;

    // 1) Weak setup types need extra confluence
    var isWeakType =
      WEAK_SETUPS[strategy] ||
      strategy.indexOf("STRUCTURE") >= 0 ||
      strategy.indexOf("CONTINUATION") >= 0 ||
      strategy.indexOf("PA_GUARD") >= 0 ||
      String(result.model || "").toUpperCase() === "PA_GUARD";

    if (isWeakType && conf < 2) {
      pass = false;
      blockers.push("Need more confluence (structure alone is not enough)");
    }

    // 2) Minimum score for a tradeable lock
    if (score < 62) {
      pass = false;
      blockers.push("Score below quality threshold (" + score + "/100)");
    }

    // 3) R:R and risk size
    if (!rrOk(result)) {
      pass = false;
      blockers.push("R:R below 1.6 — skip");
    }
    if (!riskOk(result, atr)) {
      pass = false;
      blockers.push("Stop size outside quality band");
    }

    // 4) Don't chase — price must be near planned entry
    if (!priceNearEntry(result, px)) {
      pass = false;
      blockers.push("Price too far from entry — wait for retest");
    }

    // 5) Strong types can pass with slightly lower score if confluence is high
    if (!pass && STRONG_SETUPS[strategy] && score >= 58 && conf >= 3 && rrOk(result) && riskOk(result, atr)) {
      pass = true;
      blockers = [];
    }

    if (!pass) {
      result.bias = "NEUTRAL";
      result.status = "NO TRADE";
      result.grade = "NO TRADE";
      result.entry = null;
      result.sl = null;
      result.tp1 = null;
      result.tp2 = null;
      result.tp3 = null;
      result.rr = null;
      result.lockState = "OPEN";
      result.lockNote = "Quality filter — waiting for a cleaner setup";
      result.blockers = blockers;
      result.why = ["NO TRADE: quality filter"].concat(blockers).concat(result.why || []).slice(0, 8);
      result.confirms = ["Filtered — not locked"];
      result.orderInstruction = "No trade — wait for higher-quality confirmation";
      return result;
    }

    // Passed — tighten status labels
    result.status = upgradeStatus(score, strategy);
    if (result.status === "WATCH" || result.status === "NO TRADE") {
      // Don't lock weak status
      result.bias = result.status === "NO TRADE" ? "NEUTRAL" : result.bias;
      if (result.status === "NO TRADE") {
        result.entry = null;
        result.sl = null;
        result.tp1 = null;
        result.tp2 = null;
      }
    }
    if (!result.why) result.why = [];
    if (result.why.indexOf("Quality gate passed") < 0) {
      result.why = ["Quality gate passed · confluence " + conf].concat(result.why);
    }
    result.quality = { confluence: conf, passed: true, strategy: strategy, score: score };
    return result;
  }

  function wrap() {
    var eng = global.ApexEntryEngine;
    if (!eng || typeof eng.analyze !== "function" || eng.__qualityGated) return;
    var prev = eng.analyze;
    eng.analyze = function (opts) {
      var r = prev.call(eng, opts || {});
      return gate(r, opts || {});
    };
    eng.__qualityGated = true;
  }

  // Wrap after guard, before lock — load order: engine → guard → quality → lock
  wrap();
  setTimeout(wrap, 30);
  setTimeout(wrap, 200);
  setTimeout(wrap, 800);

  global.ApexSignalQuality = { gate: gate, wrap: wrap };
})(typeof window !== "undefined" ? window : this);
