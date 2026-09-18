/**
 * ApexEdge adapters — read ONLY prices already visible in the page DOM.
 * No private APIs, no WebSocket scraping.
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
    // European 4.394,420 → 4394.420
    if (/^\d{1,3}(\.\d{3})+(,\d+)$/.test(t)) {
      t = t.replace(/\./g, "").replace(",", ".");
    } else if (t.indexOf(".") !== -1 && t.indexOf(",") !== -1) {
      // 4,394.420 US style or mixed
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
    var bodySnippet = (document.body && document.body.innerText) ? document.body.innerText.slice(0, 4000) : "";
    var bm = bodySnippet.match(/\b(XAUUSD|GOLD|XAU\/USD|BTCUSD|BTCUSD\.|NAS100|US30|GER40|GER30)\b/i);
    if (bm) return normalizeSymbol(bm[1]);
    return preferred ? normalizeSymbol(preferred) : null;
  }

  function priceFromSelectors(selectors, symbol) {
    for (var i = 0; i < selectors.length; i++) {
      var nodes;
      try { nodes = document.querySelectorAll(selectors[i]); } catch (e) { continue; }
      for (var j = 0; j < nodes.length; j++) {
        var p = parsePrice(nodes[j].textContent);
        if (p != null && plausible(symbol, p)) return p;
      }
    }
    return null;
  }

  /** TradingView — header OHLC / last price visible on chart */
  function tradingViewRendered(settings) {
    var host = (location.hostname || "").toLowerCase();
    if (host.indexOf("tradingview.com") === -1) return null;
    var symbol = detectSymbolFromPage((settings && settings.preferredSymbol) || "XAUUSD");
    if (!symbol) symbol = "XAUUSD";

    var selectors = [
      "[data-name='legend-source-item'] [class*='valueValue']",
      "[class*='valueValue-']",
      "[class*='last-'][class*='price']",
      ".js-symbol-last",
      "[data-field='last_price']",
      "[class*='priceWrapper'] span",
      "div[class*='lastContainer'] span",
      "[class*='chart-markup'] [class*='value']",
      "[class*='legends'] [class*='value']",
      "div[data-name='legend'] span",
      ".chart-controls-bar [class*='price']"
    ];
    var price = priceFromSelectors(selectors, symbol);

    // Header OHLC text like: L4,393.415 C4,394.420 +0.930
    if (price == null) {
      var text = document.body ? document.body.innerText : "";
      var ohlc = text.match(/\bC\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]+)?|[0-9]+\.[0-9]+)/i);
      if (ohlc) {
        var cp = parsePrice(ohlc[1]);
        if (plausible(symbol, cp)) price = cp;
      }
    }
    if (price == null) {
      var text2 = document.body ? document.body.innerText.slice(0, 2500) : "";
      var nums = text2.match(/\d{1,3}(?:,\d{3})+\.\d+|\d{4,}\.\d{1,5}/g);
      if (nums) {
        for (var k = 0; k < nums.length; k++) {
          var np = parsePrice(nums[k]);
          if (plausible(symbol, np)) { price = np; break; }
        }
      }
    }
    if (!plausible(symbol, price)) return null;
    return { symbol: symbol, price: price, source: "tradingview_dom", sourceTimestamp: null };
  }

  /** MT5 Web / MQL5 / XM web terminals */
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
      "[class*='price']",
      "[class*='Price']",
      "[class*='bid']",
      "[class*='ask']",
      "[class*='quote']",
      "[class*='last']",
      "[data-symbol]",
      ".rate", ".tick", ".symbol-price"
    ];
    var price = priceFromSelectors(selectors, symbol);

    if (price == null) {
      var rows = document.querySelectorAll("[class*='symbol'], [class*='Symbol'], tr, [data-symbol], li, div");
      for (var i = 0; i < Math.min(rows.length, 400); i++) {
        var el = rows[i];
        var text = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (!text || text.length > 120) continue;
        var symMatch = text.match(/\b(XAUUSD|GOLD|XAU\/?USD|BTCUSD|BTC|NAS100|US100|US30|GER30|GER40|DAX)\b/i);
        if (!symMatch) continue;
        var sym = normalizeSymbol(symMatch[1]);
        if (!sym) continue;
        if (preferred && sym !== normalizeSymbol(preferred) && hitsPrefer(preferred, sym)) continue;
        var nums = text.match(/\d{1,3}(?:,\d{3})+\.\d+|\d+[.,]\d+/g);
        if (!nums || !nums.length) continue;
        var p = parsePrice(nums[nums.length - 1]);
        if (!plausible(sym, p)) continue;
        price = p;
        symbol = sym;
        if (el.classList && (el.classList.contains("selected") || el.getAttribute("aria-selected") === "true")) break;
      }
    }

    if (price == null) {
      // Chart header style numbers in MT5 web
      var body = document.body ? document.body.innerText.slice(0, 3000) : "";
      var nums2 = body.match(/\d{1,3}(?:,\d{3})+\.\d{2,5}|\d{4}\.\d{2,5}/g);
      if (nums2) {
        for (var n = 0; n < nums2.length; n++) {
          var pp = parsePrice(nums2[n]);
          if (plausible(symbol, pp)) { price = pp; break; }
        }
      }
    }

    if (!plausible(symbol, price)) return null;
    return { symbol: symbol, price: price, source: "mt5_web_dom", sourceTimestamp: null };
  }

  function hitsPrefer(preferred, sym) {
    // return true if we should skip this sym when preferred is set differently
    var p = normalizeSymbol(preferred);
    return p && sym && p !== sym;
  }

  /**
   * Last-resort: preferred symbol + any plausible visible number on an allowed page.
   * Used when TV/MT5 specific selectors miss the current DOM layout.
   */
  function genericVisiblePrice(settings) {
    var preferred = normalizeSymbol((settings && settings.preferredSymbol) || "XAUUSD") || "XAUUSD";
    var host = (location.hostname || "").toLowerCase();
    var allowed =
      host.indexOf("tradingview.com") !== -1 ||
      host.indexOf("metatraderweb") !== -1 ||
      host.indexOf("mql5.com") !== -1 ||
      host.indexOf("xm.com") !== -1 ||
      host.indexOf("xmtrading.com") !== -1 ||
      host.indexOf("webtrader") !== -1;
    if (!allowed) return null;

    // Prefer elements that look like price displays (large font / mono)
    var candidates = [];
    var nodes = document.querySelectorAll("span, div, td, strong, b, p");
    var limit = Math.min(nodes.length, 800);
    for (var i = 0; i < limit; i++) {
      var el = nodes[i];
      if (!el || el.children && el.children.length > 3) continue;
      var raw = (el.textContent || "").trim();
      if (!raw || raw.length > 24) continue;
      if (!/[\d]/.test(raw)) continue;
      var p = parsePrice(raw);
      if (!plausible(preferred, p)) continue;
      var score = 0;
      try {
        var st = window.getComputedStyle(el);
        var fs = parseFloat(st.fontSize) || 12;
        if (fs >= 16) score += 2;
        if (fs >= 22) score += 2;
        if (st.fontWeight && parseInt(st.fontWeight, 10) >= 600) score += 1;
      } catch (e) {}
      // Prefer numbers with decimals (tick style)
      if (String(p).indexOf(".") !== -1) score += 1;
      candidates.push({ price: p, score: score });
    }
    if (!candidates.length) return null;
    candidates.sort(function (a, b) { return b.score - a.score; });
    // Mode: most common high-score price near the top scores
    var top = candidates.slice(0, 12);
    var counts = Object.create(null);
    for (var c = 0; c < top.length; c++) {
      var key = top[c].price.toFixed(3);
      counts[key] = (counts[key] || 0) + 1 + top[c].score;
    }
    var bestKey = null, bestN = -1;
    for (var k in counts) {
      if (counts[k] > bestN) { bestN = counts[k]; bestKey = k; }
    }
    var price = bestKey != null ? parseFloat(bestKey) : top[0].price;
    if (!plausible(preferred, price)) return null;
    return { symbol: preferred, price: price, source: "generic_dom", sourceTimestamp: null };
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
        return { symbol: sym, price: price, source: "custom_dom", sourceTimestamp: null };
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
