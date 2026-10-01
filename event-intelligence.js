/**
 * ApexEdge Event ↔ Thesis Intelligence Layer
 * Sits ON TOP of Entry Engine + calendar. Does not replace BUY/SELL logic.
 * Evidence language only — no certainty about news direction.
 */
(function (global) {
  "use strict";

  var THESIS_KEY = "ae_active_thesis_v1";
  var NOTIF_KEY = "ae_evt_intel_notif_v1";
  var FEED_KEY = "ae_feed_status_v1";

  var state = {
    thesis: null,
    lastBridge: null,
    lastEvent: null,
    newsFeed: { status: "UNKNOWN", at: 0, error: null },
    marketFeed: { status: "UNKNOWN", at: 0, detail: null },
    timeline: "PRE-EVENT",
    reaction: null
  };

  /* ---------- classification ---------- */

  function classifyEvent(ev) {
    if (!ev) return { level: "LOW", reason: "No event" };
    var name = String(ev.name || ev.event || "").toUpperCase();
    var cur = String(ev.currency || ev.country || "").toUpperCase();
    var up = String(ev.importance || "").toUpperCase();
    var level = "LOW";
    var reason = "Routine release";

    var critical =
      /NON-?FARM|NFP|PAYROLLS?/.test(name) ||
      (/\bCPI\b/.test(name) && /CORE|ALL|URBAN|CONSUMER/.test(name)) ||
      (/\bCPI\b/.test(name) && !/CITY|COMPONENT/.test(name)) ||
      /CORE CPI/.test(name) ||
      /CORE PCE|PCE PRICE/.test(name) ||
      /FOMC|FEDERAL FUNDS|INTEREST RATE DECISION|RATE DECISION/.test(name) ||
      /FED PRESS CONFERENCE|FOMC PRESS/.test(name);

    var high =
      /UNEMPLOYMENT RATE|JOBLESS CLAIMS|INITIAL CLAIMS/.test(name) ||
      /\bGDP\b|GROSS DOMESTIC/.test(name) ||
      /RETAIL SALES/.test(name) ||
      /\bISM\b|PMI/.test(name) ||
      /\bPCE\b/.test(name) ||
      /EMPLOYMENT|ADP|JOLTS/.test(name) ||
      /ECB|BOE|BOJ|RBA|SNB|RATE STATEMENT/.test(name) ||
      /POWELL|YELLEN|FED CHAIR|FED SPEECH|FOMC MEMBER/.test(name);

    if (critical) {
      level = "CRITICAL";
      reason = "Market-moving (employment/inflation/central bank decision)";
    } else if (high || up === "HIGH" || up === "3") {
      level = "HIGH";
      reason = high ? "Historically material macro release" : "Upstream marked high";
    } else if (up === "MEDIUM" || up === "2") {
      level = "MEDIUM";
      reason = "Moderate impact";
    } else {
      level = "LOW";
      reason = "Low significance or unclassified";
    }

    /* Do not promote every speech to CRITICAL */
    if (/SPEECH|SPEAKS|TESTIMONY/.test(name) && !/POWELL|FED CHAIR|FOMC PRESS/.test(name)) {
      if (level === "CRITICAL") level = "HIGH";
      reason = "Speech — elevated but not automatically critical";
    }

    return { level: level, reason: reason, currency: cur, name: name };
  }

  function assetRelevance(symbol, currency) {
    symbol = String(symbol || "").toUpperCase();
    currency = String(currency || "").toUpperCase();
    var usdish = !currency || /USD|US\b|UNITED STATES/.test(currency);
    if (symbol === "XAUUSD") {
      if (usdish) return { relevance: "HIGH", note: "USD/Fed/macro events often move gold volatility; direction is not assumed." };
      if (/EUR|GBP|JPY|CHF|AUD|CAD/.test(currency)) return { relevance: "MEDIUM", note: "Cross-macro may affect gold via USD/DXY channel." };
      return { relevance: "LOW", note: "Limited direct gold mapping." };
    }
    if (symbol === "BTCUSD") {
      if (usdish) return { relevance: "MEDIUM", note: "USD/macro can affect BTC risk appetite; BTC often diverges from gold." };
      return { relevance: "LOW", note: "Weaker direct macro mapping for BTC." };
    }
    return { relevance: "LOW", note: "Symbol outside primary map." };
  }

  function surprise(actual, forecast) {
    if (actual == null || forecast == null) return null;
    var a = Number(actual), f = Number(forecast);
    if (isNaN(a) || isNaN(f)) return null;
    var diff = a - f;
    return {
      value: diff,
      direction: diff > 0 ? "BEAT" : diff < 0 ? "MISS" : "INLINE",
      abs: Math.abs(diff)
    };
  }

  /* ---------- thesis persistence ---------- */

  function loadThesis() {
    try {
      var t = JSON.parse(localStorage.getItem(THESIS_KEY) || "null");
      state.thesis = t;
      return t;
    } catch (e) {
      return null;
    }
  }

  function saveThesis(t) {
    state.thesis = t;
    try {
      localStorage.setItem(THESIS_KEY, JSON.stringify(t));
    } catch (e) {}
  }

  function invalidationFromAnalysis(a) {
    if (!a) return null;
    if (a.sl != null && !isNaN(Number(a.sl))) return Number(a.sl);
    if (a.bias === "BUY" && a.swingLow != null) return Number(a.swingLow);
    if (a.bias === "SELL" && a.swingHigh != null) return Number(a.swingHigh);
    return null;
  }

  function updateThesisFromAnalysis(symbol, analysis, price) {
    if (!analysis) return state.thesis;
    var bias = analysis.bias || "NEUTRAL";
    var status = String(analysis.status || "");
    var inv = invalidationFromAnalysis(analysis);
    var existing = state.thesis || loadThesis();

    /* Only promote to active thesis when engine has a directional setup */
    var actionable =
      (bias === "BUY" || bias === "SELL") &&
      (status.indexOf("SIGNAL") >= 0 ||
        status.indexOf("HIGH-CONFLUENCE") >= 0 ||
        status.indexOf("SETUP") >= 0 ||
        analysis.entryTrigger === true ||
        (analysis.entry != null && analysis.sl != null));

    if (!actionable) {
      /* Keep existing thesis until invalidated or timed out (8h) */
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

    var same =
      existing &&
      existing.symbol === symbol &&
      existing.direction === bias &&
      existing.thesisStatus !== "INVALIDATED";

    var thesis = {
      symbol: symbol,
      direction: bias,
      entry: analysis.entry != null ? Number(analysis.entry) : same ? existing.entry : null,
      stopLoss: analysis.sl != null ? Number(analysis.sl) : same ? existing.stopLoss : null,
      takeProfit1: analysis.tp1 != null ? Number(analysis.tp1) : same ? existing.takeProfit1 : null,
      takeProfit2: analysis.tp2 != null ? Number(analysis.tp2) : same ? existing.takeProfit2 : null,
      invalidation: inv != null ? inv : same ? existing.invalidation : null,
      technicalScore: analysis.score != null ? analysis.score : same ? existing.technicalScore : null,
      scoreParts: analysis.scoreParts || (same ? existing.scoreParts : null),
      regime: analysis.regime,
      structure: analysis.structure,
      momentum: analysis.momentum,
      liquidity: analysis.liquidity,
      model: analysis.model,
      thesisStatus: "VALID",
      createdAt: same && existing.createdAt ? existing.createdAt : Date.now(),
      updatedAt: Date.now(),
      linkedEvents: same && existing.linkedEvents ? existing.linkedEvents : [],
      lastEngineStatus: status,
      lastEngineBias: bias,
      currentPrice: price != null ? Number(price) : null
    };
    saveThesis(thesis);
    return thesis;
  }

  function checkInvalidation(thesis, price, analysis) {
    if (!thesis || thesis.thesisStatus === "INVALIDATED") return thesis;
    if (price == null || thesis.invalidation == null) return thesis;
    var px = Number(price);
    var inv = Number(thesis.invalidation);
    if (isNaN(px) || isNaN(inv)) return thesis;
    var broken = false;
    if (thesis.direction === "BUY" && px < inv) broken = true;
    if (thesis.direction === "SELL" && px > inv) broken = true;
    /* Prefer close-based if last candle available via analysis stages — price tick is sufficient signal for alert */
    if (broken) {
      thesis.thesisStatus = "INVALIDATED";
      thesis.invalidatedAt = Date.now();
      thesis.invalidationReason =
        "Price " +
        px +
        " breached invalidation " +
        inv +
        " for " +
        thesis.direction +
        " thesis.";
      saveThesis(thesis);
      maybeNotify(
        "THESIS_INVALIDATED",
        thesis.symbol + " " + thesis.direction + " thesis invalidated",
        thesis.invalidationReason
      );
    }
    return thesis;
  }

  /* ---------- volatility / reaction ---------- */

  function volState(analysis, minsToEvent, hasRelevantEvent) {
    if (hasRelevantEvent && minsToEvent != null && minsToEvent > 0 && minsToEvent <= 45) return "EVENT RISK";
    if (hasRelevantEvent && minsToEvent != null && minsToEvent <= 0 && minsToEvent > -30) return "POST-EVENT EXPANSION";
    if (!analysis) return "NORMAL";
    var reg = String(analysis.regime || "");
    if (reg.indexOf("HIGH VOL") >= 0) return "VOLATILITY EXPANSION";
    if (reg.indexOf("BREAKOUT") >= 0) return "ELEVATED VOLATILITY";
    var mom = String(analysis.momentum || "");
    if (mom.indexOf("ACTIVE") >= 0 || mom.indexOf("EARLY") >= 0) return "ELEVATED VOLATILITY";
    return "NORMAL";
  }

  function reactionFromAnalysis(analysis, minsAfter) {
    if (!analysis) return { label: "UNAVAILABLE", detail: "No analysis" };
    var parts = [];
    var liq = String(analysis.liquidity || "");
    var str = String(analysis.structure || "");
    var mom = String(analysis.momentum || "");
    var reg = String(analysis.regime || "");

    if (liq.indexOf("SWEPT") >= 0) parts.push("LIQUIDITY SWEEP");
    if (str.indexOf("BOS") >= 0) parts.push(str.indexOf("BULL") >= 0 ? "BULLISH BOS" : str.indexOf("BEAR") >= 0 ? "BEARISH BOS" : "BOS");
    if (str.indexOf("CHoCH") >= 0 || str.indexOf("CHOCH") >= 0) parts.push("CHoCH");
    if (reg.indexOf("BREAKOUT") >= 0) parts.push("BREAKOUT");
    if (mom.indexOf("LATE") >= 0) parts.push("EXTENDED / LATE MOMENTUM");
    else if (mom.indexOf("EARLY") >= 0) parts.push("EARLY MOMENTUM");
    else if (mom.indexOf("ACTIVE") >= 0) parts.push("ACTIVE MOMENTUM");
    if (reg.indexOf("HIGH VOL") >= 0) parts.push("VOL EXPANSION");

    if (!parts.length) {
      if (minsAfter != null && minsAfter < 5) return { label: "INITIAL REACTION", detail: "Waiting for clearer structure after print" };
      return { label: "NO CLEAR REACTION PATTERN", detail: "Structure/momentum not decisive yet" };
    }
    return { label: parts.join(" → "), detail: "Derived from live structure/liquidity/momentum (not the headline alone)" };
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

  /* ---------- bridge ---------- */

  function evaluateBridge(opts) {
    opts = opts || {};
    var symbol = opts.symbol || "XAUUSD";
    var analysis = opts.analysis || null;
    var price = opts.price != null ? Number(opts.price) : null;
    var event = opts.event || null;
    var thesis = checkInvalidation(updateThesisFromAnalysis(symbol, analysis, price), price, analysis);

    var newsStatus = state.newsFeed.status || "UNKNOWN";
    var marketStatus = state.marketFeed.status || "UNKNOWN";

    if (!event) {
      var empty = {
        relation: thesis && thesis.thesisStatus === "INVALIDATED" ? "INVALIDATED" : "NEUTRAL",
        timeline: "NO EVENT",
        volState: volState(analysis, null, false),
        thesis: thesis,
        event: null,
        classification: null,
        relevance: null,
        surprise: null,
        reaction: null,
        reason: thesis
          ? thesis.thesisStatus === "INVALIDATED"
            ? thesis.invalidationReason
            : "No upcoming HIGH/CRITICAL event linked. Technical thesis tracked independently."
          : "No active directional thesis and no linked event.",
        scoreView: buildScoreView(analysis, null, null),
        feeds: { market: marketStatus, news: newsStatus },
        minutesToEvent: null
      };
      state.lastBridge = empty;
      return empty;
    }

    var cls = classifyEvent(event);
    var rel = assetRelevance(symbol, event.currency || event.country);
    var tEvent = event.timestamp || (event.datetime ? new Date(event.datetime).getTime() : event.time ? new Date(event.time).getTime() : 0);
    var mins = tEvent ? (tEvent - Date.now()) / 60000 : null;
    var phase = timelinePhase(mins);
    var spr = surprise(event.actual, event.forecast);
    var reaction = mins != null && mins <= 0 ? reactionFromAnalysis(analysis, -mins) : null;
    state.reaction = reaction;
    state.timeline = phase;
    state.lastEvent = event;

    /* Link event to thesis */
    if (thesis && (cls.level === "HIGH" || cls.level === "CRITICAL") && (rel.relevance === "HIGH" || rel.relevance === "MEDIUM")) {
      var id = String(event.id || event.name || event.event) + "|" + tEvent;
      thesis.linkedEvents = thesis.linkedEvents || [];
      if (thesis.linkedEvents.indexOf(id) < 0) {
        thesis.linkedEvents.push(id);
        if (thesis.linkedEvents.length > 12) thesis.linkedEvents = thesis.linkedEvents.slice(-12);
        saveThesis(thesis);
      }
    }

    var relation = "NEUTRAL";
    var reasons = [];

    if (thesis && thesis.thesisStatus === "INVALIDATED") {
      relation = "INVALIDATED";
      reasons.push(thesis.invalidationReason || "Thesis invalidated by price vs invalidation level.");
    } else if (cls.level === "LOW" || rel.relevance === "LOW") {
      relation = "NEUTRAL";
      reasons.push("Event relevance to " + symbol + " is low or impact is not major.");
    } else if (mins != null && mins > 0) {
      /* PRE-EVENT */
      var techOk = thesis && (thesis.direction === "BUY" || thesis.direction === "SELL");
      var momStr = String((analysis && analysis.momentum) || (thesis && thesis.momentum) || "");
      var weakMom = /LATE|WEAK|EXTENDED/.test(momStr);
      var nearInv = false;
      if (thesis && thesis.invalidation != null && price != null) {
        var dist = Math.abs(price - thesis.invalidation) / price;
        nearInv = dist < 0.0015; /* ~0.15% */
      }
      if (!techOk) {
        relation = "WAIT";
        reasons.push("No firm directional thesis from Entry Engine — wait for structure + event reaction.");
      } else if (nearInv || weakMom) {
        relation = "THREATENS";
        if (weakMom) reasons.push("Momentum is weakening/extended relative to the thesis direction.");
        if (nearInv) reasons.push("Price is close to the invalidation level — event volatility raises breach risk.");
        reasons.push(cls.level + " " + (event.name || event.event) + " approaching increases volatility risk.");
      } else if (mins <= 20 && (cls.level === "HIGH" || cls.level === "CRITICAL")) {
        relation = "REDUCE_RISK";
        reasons.push(
          thesis.direction +
            " thesis remains technically intact (structure/invalidation not breached), but " +
            cls.level +
            " event is imminent — elevated volatility risk. Evidence supports caution, not certainty."
        );
      } else {
        relation = "SUPPORTS";
        /* "Supports" here means technical thesis still supported — event does not auto-confirm direction */
        reasons.push(
          thesis.direction +
            " thesis remains supported by current technical evidence (structure / momentum / distance to invalidation)."
        );
        reasons.push(
          cls.level +
            " event (" +
            (event.name || "event") +
            ") is relevant (" +
            rel.relevance +
            ") and adds volatility risk — not a directional guarantee."
        );
      }
    } else {
      /* POST-EVENT */
      if (thesis && thesis.thesisStatus === "INVALIDATED") {
        relation = "INVALIDATED";
      } else if (thesis) {
        var bias = analysis && analysis.bias;
        var aligns = bias && bias === thesis.direction;
        var opposes = bias && bias !== "NEUTRAL" && bias !== thesis.direction;
        var reg = String((analysis && analysis.regime) || "");
        if (opposes && /CHoCH|BEARISH BOS|BULLISH BOS/.test(String((analysis && analysis.structure) || ""))) {
          relation = "THREATENS";
          reasons.push("Post-print structure/bias is no longer aligned with the " + thesis.direction + " thesis.");
        } else if (aligns) {
          relation = "SUPPORTS";
          reasons.push("Post-event price reaction has not invalidated the thesis; technical bias still aligns with " + thesis.direction + ".");
        } else {
          relation = "NEUTRAL";
          reasons.push("Post-event reaction is mixed relative to the open thesis — monitor structure and invalidation.");
        }
        if (spr) {
          reasons.push("Print vs forecast: " + spr.direction + " (surprise " + spr.value + "). Number alone does not set direction — reaction does.");
        }
        if (reaction) reasons.push("Reaction readout: " + reaction.label + ".");
      } else {
        relation = "WAIT";
        reasons.push("Post-event — no active thesis; let Entry Engine form a fresh setup if confluence returns.");
        if (reaction) reasons.push("Reaction: " + reaction.label);
      }
    }

    /* Never claim SUPPORTS means the news "will" move price that way */
    var reason = reasons.join(" ");

    var out = {
      relation: relation,
      timeline: phase,
      volState: volState(analysis, mins, rel.relevance !== "LOW" && (cls.level === "HIGH" || cls.level === "CRITICAL")),
      thesis: thesis,
      event: {
        name: event.name || event.event,
        currency: event.currency || event.country || "",
        time: event.time || event.datetime,
        timestamp: tEvent,
        actual: event.actual,
        forecast: event.forecast,
        previous: event.previous,
        importanceUpstream: event.importance
      },
      classification: cls,
      relevance: rel,
      surprise: spr,
      reaction: reaction,
      reason: reason,
      scoreView: buildScoreView(analysis, cls, rel),
      feeds: { market: marketStatus, news: newsStatus },
      minutesToEvent: mins
    };
    state.lastBridge = out;

    /* Alerts (deduped) */
    if (mins != null && mins > 0 && mins <= 30 && (cls.level === "HIGH" || cls.level === "CRITICAL")) {
      maybeNotify(
        "EVENT_30M",
        cls.level + " event in ~" + Math.round(mins) + "m",
        (event.name || "Event") + " · " + symbol + (thesis ? " · thesis " + thesis.direction : "")
      );
    }
    if (relation === "THREATENS" || relation === "REDUCE_RISK") {
      maybeNotify("EVENT_RISK", symbol + " event risk " + relation, reason.slice(0, 140));
    }
    if (mins != null && mins <= 0 && mins > -2 && (cls.level === "HIGH" || cls.level === "CRITICAL")) {
      maybeNotify("EVENT_RELEASE", "Event released: " + (event.name || "print"), "Post-event mode — watching reaction, not the headline alone");
    }

    return out;
  }

  function buildScoreView(analysis, cls, rel) {
    var parts = (analysis && analysis.scoreParts) || {};
    var tech = {
      htfBias: parts.htfBias != null ? parts.htfBias : null,
      structure: parts.structure != null ? parts.structure : null,
      momentum: parts.momentum != null ? parts.momentum : null,
      liquidity: parts.liquidity != null ? parts.liquidity : null,
      location: parts.location != null ? parts.location : null,
      fvg: parts.fvg != null ? parts.fvg : null
    };
    var eventRelPts = 0;
    var eventRiskPts = 0;
    if (cls && rel) {
      if (rel.relevance === "HIGH" && (cls.level === "HIGH" || cls.level === "CRITICAL")) eventRelPts = 8;
      else if (rel.relevance === "MEDIUM") eventRelPts = 4;
      if (cls.level === "CRITICAL") eventRiskPts = -12;
      else if (cls.level === "HIGH") eventRiskPts = -8;
      else if (cls.level === "MEDIUM") eventRiskPts = -3;
    }
    var techTotal = analysis && analysis.score != null ? analysis.score : null;
    return {
      technicalTotal: techTotal,
      technicalParts: tech,
      eventRelevance: eventRelPts,
      eventRisk: eventRiskPts,
      note:
        techTotal != null
          ? "Technical total is Entry Engine score (unchanged thresholds). Event points are contextual risk/relevance only."
          : "Technical score unavailable."
    };
  }

  /* ---------- feeds honesty ---------- */

  function setNewsFeed(ok, error) {
    state.newsFeed = {
      status: ok ? "LIVE" : "OFFLINE",
      at: Date.now(),
      error: error || null
    };
    try {
      localStorage.setItem(FEED_KEY, JSON.stringify({ news: state.newsFeed, market: state.marketFeed }));
    } catch (e) {}
  }

  function setMarketFeed(status, detail) {
    /* status: LIVE | NEAR-LIVE | DELAYED | OFFLINE */
    state.marketFeed = { status: status || "UNKNOWN", at: Date.now(), detail: detail || null };
    try {
      localStorage.setItem(FEED_KEY, JSON.stringify({ news: state.newsFeed, market: state.marketFeed }));
    } catch (e) {}
  }

  /* ---------- news phase for entry engine ---------- */

  function apexNewsPhase() {
    var b = state.lastBridge;
    if (!b || !b.event || b.minutesToEvent == null) return "NORMAL";
    var m = b.minutesToEvent;
    var lvl = b.classification && b.classification.level;
    if (lvl !== "HIGH" && lvl !== "CRITICAL") return "NORMAL";
    if (m > 0 && m <= 45) return "PRE-NEWS";
    if (m > -5 && m <= 0) return "NEWS";
    if (m > -40 && m <= -5) return "POST-NEWS";
    return "NORMAL";
  }

  /* ---------- notifications ---------- */

  function maybeNotify(type, title, body) {
    var store = {};
    try {
      store = JSON.parse(localStorage.getItem(NOTIF_KEY) || "{}") || {};
    } catch (e) {}
    var id = type + "|" + title;
    if (store[id] && Date.now() - store[id] < 45 * 60000) return;
    store[id] = Date.now();
    try {
      localStorage.setItem(NOTIF_KEY, JSON.stringify(store));
    } catch (e2) {}

    if (window.ApexPWA && typeof window.ApexPWA.maybeNotify === "function") {
      try {
        window.ApexPWA.maybeNotify(
          {
            symbol: (state.thesis && state.thesis.symbol) || "",
            bias: (state.thesis && state.thesis.direction) || "",
            status: type,
            entry: state.thesis && state.thesis.entry,
            model: "EVENT_INTEL",
            _eventTitle: title,
            _eventBody: body
          },
          "event_intel"
        );
      } catch (e3) {}
    }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification(title, { body: body || "", tag: id, renotify: false });
      } catch (e4) {}
    }
  }

  /* ---------- UI panel ---------- */

  function ensurePanel() {
    var host = document.getElementById("event-intel-root");
    if (!host) {
      var chart = document.getElementById("chart-wrap") || document.getElementById("view-terminal");
      if (!chart) return null;
      host = document.createElement("div");
      host.id = "event-intel-root";
      host.className = "panel rounded-lg p-3 mt-2 space-y-2";
      if (chart.parentNode) chart.parentNode.insertBefore(host, chart.nextSibling);
      else chart.appendChild(host);
    }
    return host;
  }

  function fmtPrice(v) {
    if (v == null || isNaN(Number(v))) return "UNAVAILABLE";
    var n = Number(v);
    return n >= 1000 ? n.toFixed(2) : n.toFixed(n < 10 ? 4 : 2);
  }

  function fmtCountdown(mins) {
    if (mins == null || isNaN(mins)) return "—";
    if (mins <= 0) return "RELEASED · " + Math.abs(Math.round(mins)) + "m ago";
    var total = Math.round(mins * 60);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    function z(x) {
      return (x < 10 ? "0" : "") + x;
    }
    if (h > 0) return z(h) + ":" + z(m) + ":" + z(s);
    return z(m) + ":" + z(s);
  }

  function renderPanel(bridge) {
    var host = ensurePanel();
    if (!host || !bridge) return;
    var t = bridge.thesis;
    var e = bridge.event;
    var cls = bridge.classification;
    var relColor =
      bridge.relation === "SUPPORTS"
        ? "text-accent"
        : bridge.relation === "THREATENS" || bridge.relation === "INVALIDATED"
          ? "text-red-400"
          : bridge.relation === "REDUCE_RISK" || bridge.relation === "WAIT"
            ? "text-yellow-400"
            : "text-muted";

    var distInv = "UNAVAILABLE";
    if (t && t.invalidation != null && t.currentPrice != null) {
      distInv = fmtPrice(Math.abs(t.currentPrice - t.invalidation));
    }

    var scoreHtml = "";
    var sv = bridge.scoreView || {};
    if (sv.technicalTotal != null) {
      var p = sv.technicalParts || {};
      scoreHtml =
        '<div class="grid grid-cols-2 gap-1 text-[10px] mt-1">' +
        "<div>Tech score: <span class=\"text-white\">" +
        sv.technicalTotal +
        "/100</span></div>" +
        "<div>Event risk pts: <span class=\"text-white\">" +
        (sv.eventRisk != null ? sv.eventRisk : "—") +
        "</span></div>" +
        "<div class=\"text-muted col-span-2\">" +
        (sv.note || "") +
        "</div></div>";
    }

    host.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Event ↔ Thesis Intelligence</div>' +
      '<div class="text-[10px] mono text-muted">MKT ' +
      (bridge.feeds && bridge.feeds.market) +
      " · NEWS " +
      (bridge.feeds && bridge.feeds.news) +
      "</div></div>" +
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">' +
      '<div><div class="text-[9px] text-muted">SYMBOL / BIAS</div><div class="font-bold">' +
      (t ? t.symbol + " " + t.direction : (bridge.thesis && bridge.thesis.symbol) || "—") +
      "</div></div>" +
      '<div><div class="text-[9px] text-muted">THESIS</div><div class="font-bold">' +
      (t ? t.thesisStatus : "NONE") +
      "</div></div>" +
      '<div><div class="text-[9px] text-muted">EVENT RELATION</div><div class="font-bold ' +
      relColor +
      '">' +
      bridge.relation +
      "</div></div>" +
      '<div><div class="text-[9px] text-muted">TIMELINE</div><div class="font-bold">' +
      bridge.timeline +
      "</div></div></div>" +
      (e
        ? '<div class="rounded border border-border px-2 py-2 text-xs space-y-1">' +
          '<div class="flex flex-wrap justify-between gap-2"><span class="font-semibold">' +
          (cls ? cls.level + " · " : "") +
          e.name +
          "</span><span class="mono text-muted">" +
          (e.currency || "") +
          " · " +
          fmtCountdown(bridge.minutesToEvent) +
          "</span></div>" +
          '<div class="text-[10px] text-muted">Actual ' +
          (e.actual != null ? e.actual : "—") +
          " · Forecast " +
          (e.forecast != null ? e.forecast : "—") +
          " · Prev " +
          (e.previous != null ? e.previous : "—") +
          (bridge.surprise ? " · " + bridge.surprise.direction : "") +
          "</div></div>"
        : '<div class="text-xs text-muted">No linked HIGH/CRITICAL event in window.</div>') +
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">' +
      "<div>Invalidation<br/><span class=\"mono text-white\">" +
      (t ? fmtPrice(t.invalidation) : "UNAVAILABLE") +
      "</span></div>" +
      "<div>Price<br/><span class=\"mono text-white\">" +
      (t && t.currentPrice != null ? fmtPrice(t.currentPrice) : "UNAVAILABLE") +
      "</span></div>" +
      "<div>Dist. to inv.<br/><span class=\"mono text-white\">" +
      distInv +
      "</span></div>" +
      "<div>Volatility<br/><span class=\"text-white\">" +
      bridge.volState +
      "</span></div></div>" +
      (bridge.reaction
        ? '<div class="text-[11px]"><span class="text-muted">Reaction:</span> ' + bridge.reaction.label + "</div>"
        : "") +
      '<div class="text-[11px] text-muted leading-snug">' +
      (bridge.reason || "") +
      "</div>" +
      scoreHtml +
      '<div class="text-[9px] text-muted">Evidence-based status only. Event numbers do not guarantee direction. Entry Engine thresholds unchanged.</div>';
  }

  function run(opts) {
    var bridge = evaluateBridge(opts || {});
    try {
      renderPanel(bridge);
    } catch (e) {
      console.warn("event-intel render", e);
    }
    return bridge;
  }

  loadThesis();

  global.ApexEventIntelligence = {
    classifyEvent: classifyEvent,
    assetRelevance: assetRelevance,
    updateThesisFromAnalysis: updateThesisFromAnalysis,
    evaluateBridge: evaluateBridge,
    run: run,
    renderPanel: renderPanel,
    setNewsFeed: setNewsFeed,
    setMarketFeed: setMarketFeed,
    getState: function () {
      return state;
    },
    getThesis: function () {
      return state.thesis || loadThesis();
    }
  };

  global.apexNewsPhase = apexNewsPhase;
})(typeof window !== "undefined" ? window : global);
