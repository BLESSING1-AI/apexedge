/**
 * ApexEdge Order Types — recommend LIMIT vs STOP vs MARKET
 * Does not place broker orders. Guidance only.
 */
(function (global) {
  "use strict";

  function num(x) {
    var n = Number(x);
    return isFinite(n) ? n : null;
  }

  function recommend(analysis, livePrice) {
    var empty = {
      orderType: "NONE",
      side: "—",
      price: null,
      altType: null,
      altPrice: null,
      instruction: "No directional setup",
      why: []
    };
    if (!analysis) return empty;
    var bias = String(analysis.bias || "").toUpperCase();
    if (bias !== "BUY" && bias !== "SELL") return empty;

    var price = num(livePrice);
    if (price == null) price = num(analysis.entry);
    var entry = num(analysis.entry);
    var atr = num(analysis.atr);
    var model = String(analysis.model || analysis.strategy || "").toUpperCase();
    var fvg = analysis.fvg || null;
    var swingLow = num(analysis.swingLow);
    var swingHigh = num(analysis.swingHigh);
    var why = [];

    var zone = entry;
    if (bias === "BUY" && fvg && fvg.mid != null) {
      zone = num(fvg.mid) != null ? num(fvg.mid) : zone;
      why.push("Zone from bullish FVG mid");
    }
    if (bias === "SELL" && fvg && fvg.mid != null) {
      zone = num(fvg.mid) != null ? num(fvg.mid) : zone;
      why.push("Zone from bearish FVG mid");
    }
    if (bias === "BUY" && swingLow != null && (zone == null || swingLow < zone))
      zone = zone != null ? (zone + swingLow) / 2 : swingLow;
    if (bias === "SELL" && swingHigh != null && (zone == null || swingHigh > zone))
      zone = zone != null ? (zone + swingHigh) / 2 : swingHigh;
    if (zone == null) zone = entry != null ? entry : price;
    if (zone == null || price == null) {
      return {
        orderType: "NONE",
        side: bias,
        price: null,
        altType: null,
        altPrice: null,
        instruction: "Need price + entry zone",
        why: ["Missing price or entry"]
      };
    }

    var tol = atr != null && atr > 0 ? atr * 0.15 : price * 0.0003;
    var breakout =
      model.indexOf("BREAKOUT") >= 0 ||
      model.indexOf("BOS") >= 0 ||
      model.indexOf("MSS") >= 0;
    var pullback =
      model.indexOf("FVG") >= 0 ||
      model.indexOf("LIQUIDITY") >= 0 ||
      model.indexOf("TREND") >= 0 ||
      model.indexOf("STRUCTURE") >= 0;

    var orderType = "MARKET";
    var orderPrice = price;
    var altType = null;
    var altPrice = null;
    var instruction = "";

    if (bias === "BUY") {
      if (breakout && zone >= price - tol) {
        orderType = "BUY STOP";
        orderPrice = Math.max(zone, price + tol * 0.5);
        instruction =
          "Place BUY STOP at " +
          orderPrice.toFixed(2) +
          " — triggers on break above";
        why.push("Breakout / structure model → stop entry above");
        if (pullback || (fvg && fvg.mid != null)) {
          altType = "BUY LIMIT";
          altPrice = Math.min(zone, price - tol);
          why.push("Alt: BUY LIMIT on pullback into zone");
        }
      } else if (zone < price - tol) {
        orderType = "BUY LIMIT";
        orderPrice = zone;
        instruction =
          "Place BUY LIMIT at " + orderPrice.toFixed(2) + " — wait for pullback";
        why.push("Entry zone below market → limit buy");
        altType = "BUY STOP";
        altPrice = price + (atr != null ? atr * 0.35 : tol * 3);
        why.push("Alt: BUY STOP if price breaks higher without fill");
      } else {
        orderType = "MARKET";
        orderPrice = price;
        instruction = "Price at zone — MARKET buy acceptable, or BUY LIMIT slightly below";
        why.push("Price near entry zone");
        altType = "BUY LIMIT";
        altPrice = price - tol;
      }
    } else {
      /* SELL */
      if (breakout && zone <= price + tol) {
        orderType = "SELL STOP";
        orderPrice = Math.min(zone, price - tol * 0.5);
        instruction =
          "Place SELL STOP at " +
          orderPrice.toFixed(2) +
          " — triggers on break below";
        why.push("Breakout / structure model → stop entry below");
        if (pullback || (fvg && fvg.mid != null)) {
          altType = "SELL LIMIT";
          altPrice = Math.max(zone, price + tol);
          why.push("Alt: SELL LIMIT on rally into zone");
        }
      } else if (zone > price + tol) {
        orderType = "SELL LIMIT";
        orderPrice = zone;
        instruction =
          "Place SELL LIMIT at " + orderPrice.toFixed(2) + " — wait for rally";
        why.push("Entry zone above market → limit sell");
        altType = "SELL STOP";
        altPrice = price - (atr != null ? atr * 0.35 : tol * 3);
        why.push("Alt: SELL STOP if price breaks lower without fill");
      } else {
        orderType = "MARKET";
        orderPrice = price;
        instruction = "Price at zone — MARKET sell acceptable, or SELL LIMIT slightly above";
        why.push("Price near entry zone");
        altType = "SELL LIMIT";
        altPrice = price + tol;
      }
    }

    return {
      orderType: orderType,
      side: bias,
      price: orderPrice,
      altType: altType,
      altPrice: altPrice,
      instruction: instruction,
      why: why,
      zone: zone,
      sl: num(analysis.sl),
      tp1: num(analysis.tp1),
      tp2: num(analysis.tp2)
    };
  }

  function attachToAnalysis(analysis, livePrice) {
    if (!analysis) return analysis;
    var rec = recommend(analysis, livePrice);
    analysis.orderType = rec.orderType;
    analysis.orderPrice = rec.price;
    analysis.orderAltType = rec.altType;
    analysis.orderAltPrice = rec.altPrice;
    analysis.orderInstruction = rec.instruction;
    analysis.orderWhy = rec.why;
    if (rec.orderType && rec.orderType !== "NONE" && analysis.confirms) {
      var tag = rec.orderType + (rec.price != null ? " @ " + Number(rec.price).toFixed(2) : "");
      if (analysis.confirms.indexOf(tag) < 0) analysis.confirms = analysis.confirms.concat([tag]);
    }
    return analysis;
  }

  function wrapEngine() {
    var eng = global.ApexEntryEngine;
    if (!eng || eng.__orderTypesWrapped) return;
    if (typeof eng.analyze !== "function") return;
    var raw = eng.analyze;
    eng.analyze = function (opts) {
      var a = raw.call(eng, opts);
      var px =
        opts && opts.quote && opts.quote.price != null
          ? opts.quote.price
          : a && a.entry;
      return attachToAnalysis(a, px);
    };
    eng.__orderTypesWrapped = true;
  }

  wrapEngine();
  if (typeof document !== "undefined") {
    if (document.readyState === "loading")
      document.addEventListener("DOMContentLoaded", wrapEngine);
    setTimeout(wrapEngine, 50);
    setTimeout(wrapEngine, 500);
  }

  global.ApexOrderTypes = {
    recommend: recommend,
    attachToAnalysis: attachToAnalysis,
    wrapEngine: wrapEngine
  };
})(typeof window !== "undefined" ? window : this);
