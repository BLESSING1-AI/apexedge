/**
 * ApexEdge Event ↔ Thesis Intelligence Layer
 * ON TOP of Entry Engine + calendar. Evidence language only.
 */
(function (global) {
  "use strict";

  var THESIS_KEY = "ae_active_thesis_v1";
  var state = {
    thesis: null,
    lastBridge: null,
    lastEvent: null,
    newsFeed: { status: "UNKNOWN", at: 0, error: null },
    marketFeed: { status: "UNKNOWN", at: 0, detail: null },
    timeline: "PRE-EVENT",
    reaction: null
  };

  function classifyEvent(ev) {
    if (!ev) return { level: "LOW", reason: "No event" };
    var name = String(ev.name || ev.event || "").toUpperCase();
    var cur = String(ev.currency || ev.country || "").toUpperCase();
    var up = String(ev.importance || "").toUpperCase();
    var level = "LOW";
    var reason = "Routine release";
    var critical =
      /NON-?FARM|NFP|PAYROLLS?/.test(name) ||
      (/\bCPI\b/.test(name) && !/CITY|COMPONENT/.test(name)) ||
      /CORE CPI|CORE PCE|PCE PRICE/.test(name) ||
      /FOMC|FEDERAL FUNDS|INTEREST RATE DECISION|RATE DECISION/.test(name) ||
      /FED PRESS CONFERENCE|FOMC PRESS/.test(name) ||
      /OPEC|CRUDE OIL INVENTOR|API CRUDE|EIA CRUDE|PETROLEUM/.test(name);
    var high =
      /UNEMPLOYMENT RATE|JOBLESS CLAIMS|INITIAL CLAIMS/.test(name) ||
      /\bGDP\b|GROSS DOMESTIC/.test(name) ||
      /RETAIL SALES/.test(name) ||
      /\bISM\b|PMI/.test(name) ||
      /\bPCE\b/.test(name) ||
      /EMPLOYMENT|ADP|JOLTS/.test(name) ||
      /ECB|BOE|BOJ|RBA|SNB|RATE STATEMENT/.test(name) ||
      /POWELL|FED CHAIR|FED SPEECH|FOMC MEMBER/.test(name) ||
      /NATURAL GAS|DISTILLATE|GASOLINE INVENTOR|BAKER HUGHES|RIG COUNT/.test(name);
    if (critical) { level = "CRITICAL"; reason = "Market-moving macro"; }
    else if (high || up === "HIGH" || up === "3") { level = "HIGH"; reason = "Material macro"; }
    else if (up === "MEDIUM" || up === "2") { level = "MEDIUM"; reason = "Moderate"; }
    return { level: level, reason: reason, currency: cur, name: name };
  }

  function assetRelevance(symbol, currency) {
    symbol = String(symbol || "").toUpperCase();
    currency = String(currency || "").toUpperCase();
    var usdish = !currency || /USD|US\b|UNITED STATES/.test(currency);
    if (symbol === "XAUUSD") {
      if (usdish) return { relevance: "HIGH", note: "USD/Fed/macro often moves gold vol" };
      if (/EUR|GBP|JPY|CHF|AUD|CAD/.test(currency)) return { relevance: "MEDIUM", note: "Cross-macro via USD" };
      return { relevance: "LOW", note: "Limited gold mapping" };
    }
    if (symbol === "BTCUSD") {
      if (usdish) return { relevance: "MEDIUM", note: "USD/macro can affect BTC risk" };
      return { relevance: "LOW", note: "Weaker macro mapping" };
    }
    if (symbol === "WTIUSD" || symbol === "OILUSD") {
      if (usdish) return { relevance: "HIGH", note: "USD + energy inventory/OPEC drive oil vol" };
      if (/CAD|EUR|GBP|CNY|JPY/.test(currency)) return { relevance: "MEDIUM", note: "Cross demand/FX channel" };
      return { relevance: "MEDIUM", note: "Energy complex sensitivity" };
    }
    return { relevance: "LOW", note: "Outside primary map" };
  }

  function loadThesis() {
    try { state.thesis = JSON.parse(localStorage.getItem(THESIS_KEY) || "null"); return state.thesis; }
    catch (e) { return null; }
  }

  function saveThesis(t) {
    state.thesis = t;
    try { localStorage.setItem(THESIS_KEY, JSON.stringify(t)); } catch (e) {}
  }

  function updateThesisFromAnalysis(symbol, analysis, price) {
    if (!analysis) return state.thesis || loadThesis();
    var bias = analysis.bias || "NEUTRAL";
    var status = String(analysis.status || "");
    var existing = state.thesis || loadThesis();
    var actionable =
      (bias === "BUY" || bias === "SELL") &&
      (status.indexOf("SIGNAL") >= 0 || status.indexOf("SETUP") >= 0 ||
        (analysis.entry != null && analysis.sl != null));
    if (!actionable) {
      if (existing && existing.symbol === symbol && existing.thesisStatus !== "INVALIDATED") {
        var age = Date.now() - (existing.updatedAt || existing.createdAt || 0);
        if (age < 8 * 3600000) {
          existing.currentPrice = price != null ? Number(price) : existing.currentPrice;
          existing.updatedAt = Date.now();
          existing.lastEngineStatus = status;
          existing.lastEngineBias = bias;
          saveThesis(existing);
          return existing;
        }
      }
      return existing;
    }
    var same = existing && existing.symbol === symbol && existing.direction === bias && existing.thesisStatus !== "INVALIDATED";
    var inv = analysis.sl != null ? Number(analysis.sl) : null;
    var thesis = {
      symbol: symbol, direction: bias,
      entry: analysis.entry != null ? Number(analysis.entry) : same ? existing.entry : null,
      stopLoss: analysis.sl != null ? Number(analysis.sl) : same ? existing.stopLoss : null,
      takeProfit1: analysis.tp1 != null ? Number(analysis.tp1) : same ? existing.takeProfit1 : null,
      takeProfit2: analysis.tp2 != null ? Number(analysis.tp2) : same ? existing.takeProfit2 : null,
      invalidation: inv != null ? inv : same ? existing.invalidation : null,
      technicalScore: analysis.score != null ? analysis.score : same ? existing.technicalScore : null,
      regime: analysis.regime, structure: analysis.structure, momentum: analysis.momentum,
      liquidity: analysis.liquidity, model: analysis.model,
      thesisStatus: "VALID",
      createdAt: same && existing.createdAt ? existing.createdAt : Date.now(),
      updatedAt: Date.now(),
      lastEngineStatus: status, lastEngineBias: bias,
      currentPrice: price != null ? Number(price) : null
    };
    saveThesis(thesis);
    return thesis;
  }

  function checkInvalidation(thesis, price) {
    if (!thesis || thesis.thesisStatus === "INVALIDATED") return thesis;
    if (price == null || thesis.invalidation == null) return thesis;
    var px = Number(price), inv = Number(thesis.invalidation);
    if (isNaN(px) || isNaN(inv)) return thesis;
    var broken = (thesis.direction === "BUY" && px < inv) || (thesis.direction === "SELL" && px > inv);
    if (broken) {
      thesis.thesisStatus = "INVALIDATED";
      thesis.invalidatedAt = Date.now();
      thesis.invalidationReason = "Price " + px + " breached invalidation " + inv;
      saveThesis(thesis);
    }
    return thesis;
  }

  function timelinePhase(minsToEvent) {
    if (minsToEvent == null) return "NO EVENT";
    if (minsToEvent > 120) return "PRE-EVENT";
    if (minsToEvent > 15) return "EVENT APPROACHING";
    if (minsToEvent > 0) return "RELEASE WINDOW";
    if (minsToEvent > -3) return "INITIAL REACTION";
    if (minsToEvent > -15) return "LIQUIDITY / SPIKE ANALYSIS";
    if (minsToEvent > -45) return "POST-EVENT REASSESSMENT";
    return "SESSION";
  }

  function pickEvent(symbol) {
    var list = global._aeLastCalendarEvents || global.ALL_EVENTS || [];
    var now = Date.now(), best = null, bestTs = Infinity;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var ts = e.timestamp || (e.datetime ? new Date(e.datetime).getTime() : e.time ? new Date(e.time).getTime() : 0);
      if (!ts || ts < now - 90 * 60000 || ts > now + 72 * 3600000) continue;
      var full = Object.assign({}, e, { name: e.event || e.name, timestamp: ts });
      var cls = classifyEvent(full);
      var rel = assetRelevance(symbol, full.currency || full.country);
      if ((cls.level === "HIGH" || cls.level === "CRITICAL") && rel.relevance !== "LOW") {
        if (ts < bestTs) { bestTs = ts; best = full; }
      }
    }
    return best;
  }

  function evaluateBridge(opts) {
    opts = opts || {};
    var symbol = opts.symbol || "XAUUSD";
    var analysis = opts.analysis || null;
    var price = opts.price != null ? Number(opts.price) : null;
    var event = opts.event || pickEvent(symbol);
    var thesis = checkInvalidation(updateThesisFromAnalysis(symbol, analysis, price), price);

    if (!event) {
      var empty = {
        relation: thesis && thesis.thesisStatus === "INVALIDATED" ? "INVALIDATED" : "NEUTRAL",
        timeline: "NO EVENT",
        thesis: thesis,
        event: null,
        classification: null,
        relevance: null,
        reason: thesis ? "No HIGH/CRITICAL event linked. Technical thesis tracked." : "No thesis and no event.",
        feeds: { market: state.marketFeed.status, news: state.newsFeed.status },
        minutesToEvent: null
      };
      state.lastBridge = empty;
      return empty;
    }

    var cls = classifyEvent(event);
    var rel = assetRelevance(symbol, event.currency || event.country);
    var tEvent = event.timestamp || 0;
    var mins = tEvent ? (tEvent - Date.now()) / 60000 : null;
    var phase = timelinePhase(mins);
    var relation = "NEUTRAL";
    var reasons = [];

    if (thesis && thesis.thesisStatus === "INVALIDATED") {
      relation = "INVALIDATED";
      reasons.push(thesis.invalidationReason || "Thesis invalidated");
    } else if (cls.level === "LOW" || rel.relevance === "LOW") {
      relation = "NEUTRAL";
      reasons.push("Event relevance low for " + symbol);
    } else if (mins != null && mins > 0) {
      if (!thesis || (thesis.direction !== "BUY" && thesis.direction !== "SELL")) {
        relation = "WAIT";
        reasons.push("No firm directional thesis — wait for structure + event reaction.");
      } else if (mins <= 20 && (cls.level === "HIGH" || cls.level === "CRITICAL")) {
        relation = "REDUCE_RISK";
        reasons.push(thesis.direction + " thesis intact but " + cls.level + " event imminent.");
      } else {
        relation = "SUPPORTS";
        reasons.push(thesis.direction + " thesis still supported by structure — event adds vol risk, not certainty.");
      }
    } else {
      if (thesis && analysis && analysis.bias && analysis.bias === thesis.direction) {
        relation = "SUPPORTS";
        reasons.push("Post-event bias still aligns with " + thesis.direction);
      } else if (thesis && analysis && analysis.bias && analysis.bias !== "NEUTRAL" && analysis.bias !== thesis.direction) {
        relation = "THREATENS";
        reasons.push("Post-event bias no longer aligns with thesis");
      } else {
        relation = "NEUTRAL";
        reasons.push("Post-event reaction mixed — monitor invalidation");
      }
    }

    var out = {
      relation: relation,
      timeline: phase,
      thesis: thesis,
      event: {
        name: event.name || event.event,
        currency: event.currency || event.country || "",
        time: event.time || event.datetime,
        timestamp: tEvent,
        actual: event.actual,
        forecast: event.forecast,
        previous: event.previous
      },
      classification: cls,
      relevance: rel,
      reason: reasons.join(" "),
      feeds: { market: state.marketFeed.status, news: state.newsFeed.status },
      minutesToEvent: mins
    };
    state.lastBridge = out;
    state.lastEvent = event;
    state.timeline = phase;
    return out;
  }

  function setNewsFeed(status, error) {
    state.newsFeed = { status: status || "UNKNOWN", at: Date.now(), error: error || null };
  }

  function setMarketFeed(status, detail) {
    state.marketFeed = { status: status || "UNKNOWN", at: Date.now(), detail: detail || null };
  }

  function fmtCountdown(mins) {
    if (mins == null || isNaN(mins)) return "—";
    var ms = mins * 60000;
    var sign = ms < 0 ? "-" : "";
    var abs = Math.abs(ms);
    var h = Math.floor(abs / 3600000);
    var m = Math.floor((abs % 3600000) / 60000);
    var s = Math.floor((abs % 60000) / 1000);
    if (h > 0) return sign + h + "h " + m + "m";
    if (m > 0) return sign + m + "m " + s + "s";
    return sign + s + "s";
  }

  function render(bridge, hostId) {
    var host = document.getElementById(hostId || "event-intel-root");
    if (!host || !bridge) return;
    var t = bridge.thesis;
    var e = bridge.event;
    var cls = bridge.classification;
    var relColor =
      bridge.relation === "SUPPORTS" ? "text-accent" :
      bridge.relation === "THREATENS" || bridge.relation === "INVALIDATED" ? "text-red-400" :
      "text-muted";

    host.innerHTML =
      '<div class="panel p-3 space-y-2">' +
      '<div class="text-[10px] uppercase tracking-wider font-semibold" style="color:var(--accent)">Event ↔ Thesis Intelligence</div>' +
      '<div class="text-[10px] text-muted">MKT ' + (bridge.feeds && bridge.feeds.market) +
      ' · NEWS ' + (bridge.feeds && bridge.feeds.news) + '</div>' +
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">' +
      '<div><div class="text-[9px] text-muted">SYMBOL / BIAS</div><div class="font-bold">' +
      (t ? t.symbol + " " + t.direction : "—") + '</div></div>' +
      '<div><div class="text-[9px] text-muted">THESIS</div><div class="font-bold">' +
      (t ? t.thesisStatus : "NONE") + '</div></div>' +
      '<div><div class="text-[9px] text-muted">EVENT RELATION</div><div class="font-bold ' + relColor + '">' +
      bridge.relation + '</div></div>' +
      '<div><div class="text-[9px] text-muted">TIMELINE</div><div class="font-bold">' +
      bridge.timeline + '</div></div></div>' +
      (e
        ? '<div class="rounded border border-border px-2 py-2 text-xs space-y-1">' +
          '<div class="flex flex-wrap justify-between gap-2"><span class="font-semibold">' +
          (cls ? cls.level + " · " : "") + e.name +
          '</span><span class="text-muted">' + (e.currency || "") + " · " +
          fmtCountdown(bridge.minutesToEvent) + '</span></div>' +
          '<div class="text-[10px] text-muted">Actual ' + (e.actual != null ? e.actual : "—") +
          " · Forecast " + (e.forecast != null ? e.forecast : "—") +
          " · Prev " + (e.previous != null ? e.previous : "—") + "</div></div>"
        : '<div class="text-xs text-muted">No linked HIGH/CRITICAL event in window.</div>') +
      '<div class="text-[11px] text-muted leading-snug">' + (bridge.reason || "") + "</div></div>";
  }

  function run(opts) {
    var bridge = evaluateBridge(opts || {});
    render(bridge, "event-intel-root");
    return bridge;
  }

  loadThesis();

  global.ApexEventIntelligence = {
    classifyEvent: classifyEvent,
    assetRelevance: assetRelevance,
    evaluateBridge: evaluateBridge,
    run: run,
    render: render,
    setNewsFeed: setNewsFeed,
    setMarketFeed: setMarketFeed,
    getState: function () { return state; },
    getThesis: function () { return state.thesis || loadThesis(); }
  };
})(typeof window !== "undefined" ? window : this);
