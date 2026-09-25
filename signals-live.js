/**
 * Live Signals board — BUY/SELL for XAUUSD + BTCUSD
 * Fills Signals tab and triggers ApexPWA notifications.
 */
(function () {
  var timer = null;

  function $(id) { return document.getElementById(id); }

  async function fetchOhlc(symbol, tf) {
    var r = await fetch("/api/ohlc?symbol=" + encodeURIComponent(symbol) + "&tf=" + encodeURIComponent(tf) + "&_=" + Date.now());
    var d = await r.json();
    if (!d.ok || !d.candles) throw new Error(d.error || "ohlc");
    return d;
  }

  async function analyzeSymbol(symbol) {
    var bags = {};
    var source = "";
    var tfs = ["M5", "M15", "H1"];
    for (var i = 0; i < tfs.length; i++) {
      try {
        var d = await fetchOhlc(symbol, tfs[i]);
        bags[tfs[i]] = d.candles;
        source = d.source || source;
      } catch (e) {}
    }
    var entryA = null;
    var msA = null;
    if (window.ApexEntryEngine && bags.H1) {
      entryA = window.ApexEntryEngine.analyze({
        symbol: symbol,
        entryCandles: bags.M15 || bags.H1,
        htfCandles: bags.H1,
        quote: null,
        newsPhase: "NORMAL"
      });
    }
    if (window.ApexMomentumScalper && bags.M5) {
      try {
        msA = window.ApexMomentumScalper.analyze({
          symbol: symbol,
          bags: { M1: bags.M5, M5: bags.M5, M15: bags.M15 || bags.M5, H1: bags.H1 || bags.M15 }
        });
      } catch (e2) {}
    }
    return { symbol: symbol, source: source, entry: entryA, scalper: msA };
  }

  function actionFrom(pack) {
    var e = pack.entry || {};
    var s = pack.scalper || {};
    var bias = e.bias || s.direction || "NEUTRAL";
    var score = Math.max(e.score || 0, s.score || 0);
    var status = e.status || s.status || "—";
    var entry = e.entry != null ? e.entry : s.entry;
    var sl = e.sl != null ? e.sl : s.sl;
    var tp1 = e.tp1 != null ? e.tp1 : s.tp1;
    var actionable =
      (status && (status.indexOf("SIGNAL") >= 0 || status.indexOf("HIGH-CONFLUENCE") >= 0 || status.indexOf("ENTRY CONFIRMED") >= 0)) ||
      (score >= 62 && (bias === "BUY" || bias === "SELL"));
    var soft = score >= 55 && (bias === "BUY" || bias === "SELL");
    return {
      symbol: pack.symbol,
      bias: bias,
      score: score,
      status: status,
      entry: entry,
      sl: sl,
      tp1: tp1,
      model: e.model || s.model || "—",
      source: pack.source,
      actionable: actionable,
      soft: soft,
      why: (e.confirms || e.why || s.confirms || []).slice(0, 4)
    };
  }

  function cardHtml(a) {
    var color =
      a.bias === "BUY" ? "text-accent" : a.bias === "SELL" ? "text-red-400" : "text-muted";
    var badge = a.actionable ? "ENTER" : a.soft ? "WATCH" : "NO TRADE";
    var badgeCls = a.actionable ? "bg-accent text-black" : a.soft ? "bg-yellow-500/20 text-yellow-400" : "bg-white/5 text-muted";
    return (
      '<div class="panel rounded-lg p-3 border border-border">' +
      '<div class="flex items-center justify-between mb-1">' +
      '<span class="font-bold text-sm">' + a.symbol + '</span>' +
      '<span class="text-[10px] px-2 py-0.5 rounded ' + badgeCls + '">' + badge + '</span>' +
      '</div>' +
      '<div class="text-xl font-bold ' + color + '">' + a.bias + '</div>' +
      '<div class="text-xs text-muted mt-1">Score ' + a.score + '/100 · ' + a.status + '</div>' +
      '<div class="grid grid-cols-3 gap-2 mt-2 text-xs mono">' +
      '<div>Entry<br><span class="text-white">' + (a.entry != null ? Number(a.entry).toFixed(2) : "—") + '</span></div>' +
      '<div>SL<br><span class="text-white">' + (a.sl != null ? Number(a.sl).toFixed(2) : "—") + '</span></div>' +
      '<div>TP1<br><span class="text-white">' + (a.tp1 != null ? Number(a.tp1).toFixed(2) : "—") + '</span></div>' +
      '</div>' +
      '<div class="text-[10px] text-muted mt-2">' + (a.model || "") + (a.source ? " · " + a.source : "") + '</div>' +
      (a.why.length ? '<ul class="mt-1 text-[10px] text-muted">' + a.why.map(function (w) { return "<li>• " + w + "</li>"; }).join("") + '</ul>' : '') +
      '</div>'
    );
  }

  function notifyPack(a) {
    if (!window.ApexPWA || typeof window.ApexPWA.maybeNotify !== "function") return;
    if (!a.actionable && !a.soft) return;
    var analysis = {
      symbol: a.symbol,
      bias: a.bias,
      direction: a.bias,
      score: a.score,
      status: a.actionable ? (a.status.indexOf("SIGNAL") >= 0 || a.status.indexOf("HIGH") >= 0 ? a.status : "SIGNAL READY") : a.status,
      entry: a.entry,
      sl: a.sl,
      tp1: a.tp1,
      model: a.model,
      entryTrigger: a.actionable,
      confirms: a.why
    };
    try {
      window.ApexPWA.maybeNotify(analysis, a.score >= 70 ? "scalper" : "entry");
    } catch (e) {}
  }

  async function refresh() {
    var root = $("daily-signals");
    if (!root) return;
    root.innerHTML = '<p class="text-xs text-muted">Scanning XAUUSD + BTCUSD…</p>';
    var out = [];
    var symbols = ["XAUUSD", "BTCUSD"];
    for (var i = 0; i < symbols.length; i++) {
      try {
        var pack = await analyzeSymbol(symbols[i]);
        var a = actionFrom(pack);
        out.push(a);
        notifyPack(a);
      } catch (e) {
        out.push({
          symbol: symbols[i],
          bias: "NEUTRAL",
          score: 0,
          status: "Data error",
          entry: null,
          sl: null,
          tp1: null,
          model: "—",
          source: "",
          actionable: false,
          soft: false,
          why: [String(e.message || e)]
        });
      }
    }
    root.innerHTML =
      '<p class="text-[11px] text-muted mb-2">Live signals · Coinbase data · Enable Alerts for push notifications</p>' +
      out.map(cardHtml).join("");

    var aa = $("action-alert");
    if (aa) {
      var best = out.filter(function (x) { return x.actionable || x.soft; }).sort(function (a, b) { return b.score - a.score; })[0];
      if (best) {
        aa.textContent = best.symbol + " " + best.bias + " · " + best.status + " · score " + best.score;
        aa.className = "text-sm font-semibold " + (best.bias === "BUY" ? "buy" : best.bias === "SELL" ? "sell" : "text-muted");
      }
    }
  }

  function start() {
    refresh();
    if (timer) clearInterval(timer);
    timer = setInterval(refresh, 45000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.ApexSignalsLive = { refresh: refresh };
})();
