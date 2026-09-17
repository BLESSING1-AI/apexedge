/**
 * MarketDataProvider-style adapters — rendered DOM only.
 * Do NOT call private APIs or reverse-engineer WebSockets.
 */
(function (root) {
  "use strict";
  var CANONICAL = ["XAUUSD", "BTCUSD", "NAS100", "US30", "GER30"];
  var DEFAULT_SYMBOL_MAP = {
    XAUUSD: "XAUUSD", GOLD: "XAUUSD", XAU: "XAUUSD", "XAU/USD": "XAUUSD",
    BTCUSD: "BTCUSD", BTC: "BTCUSD", BITCOIN: "BTCUSD", "BTC/USD": "BTCUSD",
    NAS100: "NAS100", US100: "NAS100", US100CASH: "NAS100", NDX: "NAS100",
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
    var t = String(text).replace(/[^\d.,\-]/g, "").replace(/,/g, "");
    if (!t) return null;
    if (t.indexOf(".") !== -1 && t.indexOf(",") !== -1) t = t.replace(/\./g, "").replace(",", ".");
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
  function tradingViewRendered() {
    var host = location.hostname || "";
    if (host.indexOf("tradingview.com") === -1) return null;
    var symbol = null;
    var path = location.pathname || "";
    var m = path.match(/symbols\/([A-Za-z0-9._-]+)/i);
    if (m) symbol = normalizeSymbol(m[1]);
    if (!symbol) {
      var title = document.title || "";
      var tm = title.match(/\b(XAUUSD|GOLD|BTCUSD|BTC|NAS100|US100|US30|GER30|GER40|DAX)\b/i);
      if (tm) symbol = normalizeSymbol(tm[1]);
    }
    var selectors = [
      "[data-name='legend-source-item'] [class*='valueValue']",
      "[class*='last-'][class*='price']",
      ".js-symbol-last",
      "[data-field='last_price']",
      "[class*='priceWrapper'] span",
      "div[class*='lastContainer'] span"
    ];
    var price = null;
    for (var i = 0; i < selectors.length; i++) {
      var nodes = document.querySelectorAll(selectors[i]);
      for (var j = 0; j < nodes.length; j++) {
        var p = parsePrice(nodes[j].textContent);
        if (p != null && symbol && plausible(symbol, p)) { price = p; break; }
      }
      if (price != null) break;
    }
    if (!symbol || price == null || !plausible(symbol, price)) return null;
    return { symbol: symbol, price: price, source: "tradingview_dom", sourceTimestamp: null, note: "Rendered DOM only" };
  }
  function mt5WebTerminal() {
    var host = location.hostname || "";
    var isMt = host.indexOf("metatraderweb") !== -1 || host.indexOf("mql5.com") !== -1 || host.indexOf("trade.mql5") !== -1;
    if (!isMt) return null;
    var rows = document.querySelectorAll("[class*='symbol'], [class*='Symbol'], tr, [data-symbol]");
    var best = null;
    for (var i = 0; i < rows.length; i++) {
      var el = rows[i];
      var text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || text.length > 80) continue;
      var symMatch = text.match(/\b(XAUUSD|GOLD|BTCUSD|BTC|NAS100|US100|US30|GER30|GER40|DAX)\b/i);
      if (!symMatch) continue;
      var symbol = normalizeSymbol(symMatch[1]);
      if (!symbol) continue;
      var nums = text.match(/\d+[.,]\d+/g);
      if (!nums || !nums.length) continue;
      var price = parsePrice(nums[nums.length - 1]);
      if (!plausible(symbol, price)) continue;
      best = { symbol: symbol, price: price, source: "mt5_web_dom", sourceTimestamp: null, note: "Market Watch DOM" };
      if (el.classList && (el.classList.contains("selected") || el.getAttribute("aria-selected") === "true")) return best;
    }
    return best;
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
      if (plausible(sym, price)) return { symbol: sym, price: price, source: "custom_dom", sourceTimestamp: null, note: "User selector " + sel };
    }
    return null;
  }
  function collect(settings) {
    var preferred = (settings && settings.preferredSymbol) || null;
    var adapters = [function () { return customSelectors(settings); }, tradingViewRendered, mt5WebTerminal];
    var hits = [];
    for (var i = 0; i < adapters.length; i++) {
      try { var r = adapters[i](); if (r && r.symbol && r.price != null) hits.push(r); } catch (e) {}
    }
    if (!hits.length) return null;
    if (preferred) {
      for (var j = 0; j < hits.length; j++) if (hits[j].symbol === preferred) return hits[j];
    }
    return hits[0];
  }
  root.ApexEdgeAdapters = {
    CANONICAL: CANONICAL, DEFAULT_SYMBOL_MAP: DEFAULT_SYMBOL_MAP,
    normalizeSymbol: normalizeSymbol, parsePrice: parsePrice, plausible: plausible, collect: collect,
    providers: { tradingViewRendered: tradingViewRendered, mt5WebTerminal: mt5WebTerminal, customSelectors: customSelectors }
  };
})(typeof window !== "undefined" ? window : self);
