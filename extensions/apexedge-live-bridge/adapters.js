/**
 * ApexEdge adapters — visible DOM prices only.
 * Prefer last/close over chart axis labels.
 */
(function (root) {
  "use strict";

  var CANONICAL = ["XAUUSD", "BTCUSD", "NAS100", "US30", "GER30"];
  var DEFAULT_SYMBOL_MAP = {
    XAUUSD: "XAUUSD", GOLD: "XAUUSD", XAU: "XAUUSD", "XAU/USD": "XAUUSD", "XAUUSD.": "XAUUSD",
    BTCUSD: "BTCUSD", BTC: "BTCUSD", BITCOIN: "BTCUSD", "BTC/USD": "BTCUSD",
    NAS100: "NAS100", US100: "NAS100", US100CASH: "NAS100", NDX: "NAS100", NASDAQ: "NAS100",
    US30: "US30", US30CASH: "US30", DJI: "US30", DOW: "US30",
    GER30: "GER30", GER40: "GER30", GER40CASH: "GER30", DAX: "GER30", DE40: "GER30"
  };

  function normalizeSymbol(raw, map) {
    if (!raw) return null;
    var s = String(raw).trim().toUpperCase().replace(/\s+/g, "").replace(/[^A-Z0-9./]/g, "");
    var m = map || DEFAULT_SYMBOL_MAP;
    if (m[s]) return m[s];
    s = s.replace(/\.+$/, "");
    if (m[s]) return m[s];
    if (CANONICAL.indexOf(s) !== -1) return s;
    return null;
  }

  function parsePrice(text) {
    if (text == null) return null;
    var t = String(text).replace(/[^\d.,\-]/g, "").trim();
    if (!t) return null;
    if (/^\d{1,3}(\.\d{3})+(,\d+)$/.test(t)) {
      t = t.replace(/\./g, "").replace(",", ".");
    } else if (t.indexOf(".") !== -1 && t.indexOf(",") !== -1) {
      if (t.lastIndexOf(",") > t.lastIndexOf(".")) {
        t = t.replace(/\./g, "").replace(",", ".");
      } else {
        t = t.replace(/,/g, "");
      }
    } else {
      t = t.replace(/,/g, "");
    }
    var n = parseFloat(t);
    return isFinite(n) && n > 0 ? n : null;
  }

  function plausible(symbol, price) {
    if (price == null || !isFinite(price)) return false;
    if (symbol === "XAUUSD") return price >= 1500 && price <= 8000;
    if (symbol === "BTCUSD") return price >= 10000 && price <= 500000;
    if (symbol === "NAS100") return price >= 8000 && price <= 60000;
    if (symbol === "US30") return price >= 15000 && price <= 80000;
    if (symbol === "GER30") return price >= 8000 && price <= 50000;
    return false;
  }

  function looksLikeAxisLabel(price, symbol) {
    if (symbol === "XAUUSD") {
      var cents = Math.round(price * 1000) % 1000;
      if (cents === 0 || cents === 500) return true;
    }
    return false;
  }

  function detectSymbolFromPage(preferred) {
    if (preferred && normalizeSymbol(preferred)) return normalizeSymbol(preferred);
    var path = location.pathname || "";
    var m = path.match(/(?:symbols?|chart|instrument)[\/=]([A-Za-z0-9._-]+)/i);
    if (m) {
      var s = normalizeSymbol(m[1]);
      if (s) return s;
    }
    var title = document.title || "";
    var tm = title.match(/\b(XAUUSD|GOLD|XAU\/?USD|BTCUSD|BTC|NAS100|US100|US30|GER30|GER40|DAX)\b/i);
    if (tm) return normalizeSymbol(tm[1]);
    return preferred ? normalizeSymbol(preferred) : null;
  }

  function priceFromSelectors(selectors, symbol, opts) {
    opts = opts || {};
    var best = null;
    var bestScore = -1;
    for (var i = 0; i < selectors.length; i++) {
      var nodes;
      try { nodes = document.querySelectorAll(selectors[i]); } catch (e) { continue; }
      for (var j = 0; j < Math.min(nodes.length, 30); j++) {
        var el = nodes[j];
        var p = parsePrice(el.textContent);
        if (p == null || !plausible(symbol, p)) continue;
        if (opts.skipAxis && looksLikeAxisLabel(p, symbol)) continue;
        var score = 10 - i;
        try {
          var st = window.getComputedStyle(el);
          var fs = parseFloat(st.fontSize) || 12;
          if (fs >= 14) score += 1;
          if (fs >= 18) score += 2;
          if (fs >= 24) score += 3;
          var r = el.getBoundingClientRect();
          if (r.top >= 0 && r.top < 120) score += 5;
          if (r.top >= 0 && r.top < 220) score += 2;
          if (r.left > (window.innerWidth * 0.85)) score -= 8;
        } catch (e2) {}
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
    }
    return best;
  }

  function closeFromOhlcHeader(symbol) {
    var root = document.body;
    if (!root) return null;
    var text = "";
    try {
      var hdr =
        document.querySelector("[data-name='legend']") ||
        document.querySelector("[class*='legend']") ||
        document.querySelector("header") ||
        null;
      text = hdr ? hdr.innerText : root.innerText.slice(0, 1200);
    } catch (e) {
      text = root.innerText ? root.innerText.slice(0, 1200) : "";
    }
    var m = text.match(/\bC\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]+)?|[0-9]+\.[0-9]+)/i);
    if (m) {
      var p = parsePrice(m[1]);
      if (plausible(symbol, p) && !looksLikeAxisLabel(p, symbol)) return p;
    }
    var m2 = text.match(/\b(?:last|price|close)\s*[:=]?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]+)?|[0-9]+\.[0-9]+)/i);
    if (m2) {
      var p2 = parsePrice(m2[1]);
      if (plausible(symbol, p2) && !looksLikeAxisLabel(p2, symbol)) return p2;
    }
    return null;
  }

  function tradingViewRendered(settings) {
    var host = (location.hostname || "").toLowerCase();
    if (host.indexOf("tradingview.com") === -1) return null;
    var symbol = detectSymbolFromPage((settings && settings.preferredSymbol) || "XAUUSD") || "XAUUSD";

    var selectors = [
      "[data-name='legend-source-item'] [class*='valueValue']",
      "[class*='valueValue-']",
      ".js-symbol-last",
      "[data-field='last_price']",
      "[class*='priceWrapper'] span",
      "div[class*='lastContainer'] span",
      "[class*='last-'][class*='price']",
      "div[data-name='legend'] span",
      "[class*='legends'] [class*='value']"
    ];
    var price = priceFromSelectors(selectors, symbol, { skipAxis: true });
    if (price == null) price = closeFromOhlcHeader(symbol);
    if (!plausible(symbol, price)) return null;
    return { symbol: symbol, price: price, source: "tradingview_dom", sourceTimestamp: Date.now() };
  }

  function mt5WebTerminal(settings) {
    var host = (location.hostname || "").toLowerCase();
    var isMt =
      host.indexOf("metatraderweb") !== -1 ||
      host.indexOf("mql5.com") !== -1 ||
      host.indexOf("trade.mql5") !== -1 ||
      host.indexOf("xm.com") !== -1 ||
      host.indexOf("xmtrading.com") !== -1 ||
      host.indexOf("webtrader") !== -1 ||
      /\bmt5\b/i.test(document.title || "");
    if (!isMt) return null;

    var preferred = (settings && settings.preferredSymbol) || "XAUUSD";
    var symbol = detectSymbolFromPage(preferred) || normalizeSymbol(preferred) || "XAUUSD";

    var selectors = [
      "[class*='price']", "[class*='Price']", "[class*='bid']", "[class*='ask']",
      "[class*='quote']", "[class*='last']", "[data-symbol]",
      ".rate", ".tick", ".symbol-price"
    ];
    var price = priceFromSelectors(selectors, symbol, { skipAxis: true });

    if (price == null) {
      var rows = document.querySelectorAll("[class*='symbol'], [class*='Symbol'], tr, [data-symbol]");
      for (var i = 0; i < Math.min(rows.length, 200); i++) {
        var el = rows[i];
        var text = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (!text || text.length > 100) continue;
        var symMatch = text.match(/\b(XAUUSD|GOLD|XAU\/?USD|BTCUSD|BTC|NAS100|US100|US30|GER30|GER40|DAX)\b/i);
        if (!symMatch) continue;
        var sym = normalizeSymbol(symMatch[1]);
        if (!sym) continue;
        if (preferred && normalizeSymbol(preferred) && sym !== normalizeSymbol(preferred)) continue;
        var nums = text.match(/\d{1,3}(?:,\d{3})+\.\d+|\d+\.\d+/g);
        if (!nums || !nums.length) continue;
        var p = parsePrice(nums[nums.length - 1]);
        if (!plausible(sym, p) || looksLikeAxisLabel(p, sym)) continue;
        price = p;
        symbol = sym;
        break;
      }
    }

    if (!plausible(symbol, price)) return null;
    return { symbol: symbol, price: price, source: "mt5_web_dom", sourceTimestamp: Date.now() };
  }

  function genericVisiblePrice(settings) {
    var host = (location.hostname || "").toLowerCase();
    if (host.indexOf("tradingview.com") !== -1) return null;

    var preferred = normalizeSymbol((settings && settings.preferredSymbol) || "XAUUSD") || "XAUUSD";
    var allowed =
      host.indexOf("metatraderweb") !== -1 ||
      host.indexOf("mql5.com") !== -1 ||
      host.indexOf("xm.com") !== -1 ||
      host.indexOf("xmtrading.com") !== -1 ||
      host.indexOf("webtrader") !== -1;
    if (!allowed) return null;

    var candidates = [];
    var nodes = document.querySelectorAll("span, div, td, strong, b");
    var limit = Math.min(nodes.length, 500);
    for (var i = 0; i < limit; i++) {
      var el = nodes[i];
      if (!el || (el.children && el.children.length > 2)) continue;
      var raw = (el.textContent || "").trim();
      if (!raw || raw.length > 20) continue;
      var p = parsePrice(raw);
      if (!plausible(preferred, p) || looksLikeAxisLabel(p, preferred)) continue;
      var score = 0;
      try {
        var st = window.getComputedStyle(el);
        var fs = parseFloat(st.fontSize) || 12;
        if (fs >= 16) score += 2;
        if (fs >= 22) score += 3;
        var r = el.getBoundingClientRect();
        if (r.left > window.innerWidth * 0.85) score -= 6;
        if (r.top >= 0 && r.top < 150) score += 3;
      } catch (e) {}
      candidates.push({ price: p, score: score });
    }
    if (!candidates.length) return null;
    candidates.sort(function (a, b) { return b.score - a.score; });
    var price = candidates[0].price;
    if (!plausible(preferred, price)) return null;
    return { symbol: preferred, price: price, source: "generic_dom", sourceTimestamp: Date.now() };
  }

  function customSelectors(settings) {
    var map = (settings && settings.customSelectors) || {};
    var symbols = Object.keys(map);
    for (var i = 0; i < symbols.length; i++) {
      var sym = normalizeSymbol(symbols[i]);
      var sel = map[symbols[i]];
      if (!sym || !sel) continue;
      var el = document.querySelector(sel);
      if (!el) continue;
      var price = parsePrice(el.textContent);
      if (plausible(sym, price)) {
        return { symbol: sym, price: price, source: "custom_dom", sourceTimestamp: Date.now() };
      }
    }
    return null;
  }

  function collect(settings) {
    var preferred = (settings && settings.preferredSymbol) || "XAUUSD";
    settings = Object.assign({}, settings || {}, { preferredSymbol: preferred });
    var adapters = [
      function () { return customSelectors(settings); },
      function () { return tradingViewRendered(settings); },
      function () { return mt5WebTerminal(settings); },
      function () { return genericVisiblePrice(settings); }
    ];
    var hits = [];
    for (var i = 0; i < adapters.length; i++) {
      try {
        var r = adapters[i]();
        if (r && r.symbol && r.price != null && plausible(r.symbol, r.price)) hits.push(r);
      } catch (e) {}
    }
    if (!hits.length) return null;
    var pref = normalizeSymbol(preferred);
    if (pref) {
      for (var j = 0; j < hits.length; j++) if (hits[j].symbol === pref) return hits[j];
    }
    return hits[0];
  }

  root.ApexEdgeAdapters = {
    CANONICAL: CANONICAL,
    DEFAULT_SYMBOL_MAP: DEFAULT_SYMBOL_MAP,
    normalizeSymbol: normalizeSymbol,
    parsePrice: parsePrice,
    plausible: plausible,
    collect: collect,
    providers: {
      tradingViewRendered: tradingViewRendered,
      mt5WebTerminal: mt5WebTerminal,
      genericVisiblePrice: genericVisiblePrice,
      customSelectors: customSelectors
    }
  };
})(typeof window !== "undefined" ? window : self);
