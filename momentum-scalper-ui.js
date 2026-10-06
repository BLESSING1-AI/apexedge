/**
 * ApexEdge Scalper UI — price-action momentum / scalping panel
 */
(function () {
  var state = {
    symbol: "XAUUSD",
    live: false,
    bags: {},
    analysis: null,
    timer: null
  };

  function $(id) {
    return document.getElementById(id);
  }

  function ensurePanel() {
    if ($("ms-direction")) return;
    var root = $("ms-root") || $("view-scalper");
    if (!root) return;
    root.innerHTML =
      '<div class="space-y-3">' +
      '<div class="flex flex-wrap items-center justify-between gap-2">' +
      '<div class="text-[10px] uppercase font-semibold" style="color:var(--accent)">Scalping · Price Action</div>' +
      '<div class="flex items-center gap-2 text-xs">' +
      '<span id="ms-live-dot" class="live-dot off"></span>' +
      '<span id="ms-live-text" class="mono text-muted">…</span>' +
      '<span id="ms-live-badge" class="text-[10px] text-muted"></span>' +
      '<button type="button" class="btn" id="ms-btn-refresh">Refresh</button></div></div>' +
      '<div class="flex gap-1 flex-wrap">' +
      '<button type="button" class="ms-sym-btn active" data-ms-sym="XAUUSD">XAUUSD</button>' +
      '<button type="button" class="ms-sym-btn" data-ms-sym="BTCUSD">BTCUSD</button></div>' +
      '<div class="grid lg:grid-cols-[1fr_300px] gap-3">' +
      '<div class="signal-card space-y-3">' +
      '<div class="flex items-start justify-between gap-2">' +
      "<div><div class=\"kpi\">Scalp · <span id=\"ms-sym\">XAUUSD</span></div>" +
      '<div class="text-3xl font-extrabold mt-1" id="ms-direction">—</div>' +
      '<div class="text-sm text-muted mt-1" id="ms-momentum">—</div></div>' +
      '<div class="text-right"><div class="kpi">Status</div>' +
      '<div class="text-sm font-semibold mt-1" id="ms-status">—</div>' +
      '<div class="text-xs text-muted mt-1">Score <span id="ms-score">—</span></div></div></div>' +
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">' +
      '<div class="rounded border border-border p-2"><div class="kpi">Entry</div><div id="ms-entry" class="kpi-v mono">—</div></div>' +
      '<div class="rounded border border-border p-2"><div class="kpi">SL</div><div id="ms-sl" class="kpi-v mono">—</div></div>' +
      '<div class="rounded border border-border p-2"><div class="kpi">TP1</div><div id="ms-tp1" class="kpi-v mono">—</div></div>' +
      '<div class="rounded border border-border p-2"><div class="kpi">TP2</div><div id="ms-tp2" class="kpi-v mono">—</div></div></div>' +
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs border-t border-border pt-2">' +
      '<div><div class="kpi">Market</div><div id="ms-market" class="kpi-v">—</div></div>' +
      '<div><div class="kpi">Model</div><div id="ms-model" class="kpi-v">—</div></div>' +
      '<div><div class="kpi">Extension</div><div id="ms-extension" class="kpi-v">—</div></div>' +
      '<div><div class="kpi">R:R</div><div id="ms-rr" class="kpi-v">—</div></div></div>' +
      '<button type="button" id="ms-btn-why" class="btn w-full">Details</button>' +
      '<div id="ms-why-box" class="hidden text-xs border-t border-border pt-2 space-y-1"></div></div>' +
      '<div class="panel p-3 space-y-2">' +
      '<div class="text-[10px] uppercase text-muted mb-1">TF heatmap</div>' +
      '<div id="ms-heatmap" class="space-y-0.5"></div>' +
      '<div class="text-[10px] uppercase text-muted mt-2 mb-1">Notes</div>' +
      '<div id="ms-confirms" class="text-xs space-y-0.5"></div></div></div></div>';
  }

  function setLive(ok, detail) {
    var dot = $("ms-live-dot");
    var txt = $("ms-live-text");
    if (dot) dot.className = "live-dot " + (ok ? "on" : "off");
    if (txt) txt.textContent = ok ? "LIVE" + (detail ? " · " + detail : "") : detail || "DISCONNECTED";
    state.live = ok;
  }

  async function fetchTf(symbol, tf) {
    var r = await fetch(
      "/api/ohlc?symbol=" +
        encodeURIComponent(symbol) +
        "&tf=" +
        encodeURIComponent(tf) +
        "&_=" +
        Date.now()
    );
    var data = await r.json();
    if (!data.ok || !data.candles) throw new Error(data.error || "no candles");
    return { candles: data.candles, source: data.source };
  }

  async function refresh() {
    ensurePanel();
    try {
      var sym = state.symbol;
      if (sym !== "XAUUSD" && sym !== "BTCUSD") sym = "XAUUSD";
      state.symbol = sym;
      var tfs = ["M1", "M5", "M15", "H1"];
      var settled = await Promise.all(
        tfs.map(function (tf) {
          return fetchTf(sym, tf)
            .then(function (d) {
              return { tf: tf, ok: true, d: d };
            })
            .catch(function (err) {
              return { tf: tf, ok: false, error: err && err.message };
            });
        })
      );
      var bags = {};
      var src = "";
      var okCount = 0;
      var lastErr = "";
      settled.forEach(function (x) {
        if (x.ok && x.d && x.d.candles) {
          bags[x.tf] = x.d.candles;
          src = x.d.source || src;
          okCount++;
        } else if (x.error) lastErr = x.error;
      });
      state.bags = bags;
      if (!okCount) {
        setLive(false, lastErr || "OHLC unavailable");
        return;
      }
      if (!window.ApexMomentumScalper) {
        setLive(false, "Scalper engine missing");
        return;
      }
      state.analysis = window.ApexMomentumScalper.analyze({ symbol: sym, bags: bags });
      if (state.analysis) state.analysis.symbol = sym;
      setLive(true, src || "partial " + okCount + "/4");
      render();
      if (window.ApexPWA && typeof window.ApexPWA.maybeNotify === "function") {
        try {
          window.ApexPWA.maybeNotify(state.analysis, "scalper");
        } catch (eN) {}
      }
    } catch (e) {
      setLive(false, e.message || "DISCONNECTED");
    }
  }

  function t(id, v) {
    var el = $(id);
    if (el) el.textContent = v != null ? v : "—";
  }

  function heatRow(label, cell) {
    if (!cell) return "";
    var bar =
      window.ApexMomentumScalper && window.ApexMomentumScalper.barHtml
        ? window.ApexMomentumScalper.barHtml(cell.score)
        : "";
    var cls = cell.dir === "BUY" ? "buy" : cell.dir === "SELL" ? "sell" : "text-muted";
    return (
      '<div class="flex items-center gap-2 text-xs mono py-1 border-b border-border/40">' +
      '<span class="w-8 text-muted">' +
      label +
      "</span>" +
      '<span class="flex-1 tracking-tighter" style="color:var(--accent)">' +
      bar +
      "</span>" +
      '<span class="w-20 ' +
      cls +
      '">' +
      (cell.strength || "—") +
      "</span>" +
      '<span class="w-10 text-right ' +
      cls +
      '">' +
      (cell.dir || "—") +
      "</span>" +
      '<span class="w-8 text-right text-muted">' +
      (cell.score != null ? cell.score : "—") +
      "</span></div>"
    );
  }

  function render() {
    var a = state.analysis;
    if (!a) return;
    t("ms-sym", state.symbol);
    t("ms-live-badge", state.live ? "● LIVE" : "○ OFF");
    t("ms-momentum", a.momentum || "—");
    t("ms-direction", a.direction || "—");
    var dirEl = $("ms-direction");
    if (dirEl) {
      dirEl.className =
        "text-3xl font-extrabold mt-1 " +
        (a.direction === "BUY" ? "buy" : a.direction === "SELL" ? "sell" : "text-muted");
    }
    t("ms-score", a.score != null ? a.score + "/100" : "—");
    t("ms-market", a.marketState || "—");
    t("ms-model", a.model || "—");
    t("ms-extension", a.extensionLabel || "—");
    t("ms-status", a.status || "—");
    t("ms-entry", a.entry != null ? a.entry : "—");
    t("ms-sl", a.sl != null ? a.sl : "—");
    t("ms-tp1", a.tp1 != null ? a.tp1 : "—");
    t("ms-tp2", a.tp2 != null ? a.tp2 : "—");
    t("ms-rr", a.rr != null ? a.rr : "—");

    var heat = $("ms-heatmap");
    if (heat && a.heatmap) {
      heat.innerHTML =
        heatRow("M1", a.heatmap.M1) +
        heatRow("M5", a.heatmap.M5) +
        heatRow("M15", a.heatmap.M15) +
        heatRow("H1", a.heatmap.H1);
    }

    var conf = $("ms-confirms");
    if (conf) {
      var lines = (a.confirms || a.why || []).slice(0, 10);
      conf.innerHTML = lines.length
        ? lines
            .map(function (x) {
              return '<div class="text-xs text-muted py-0.5">• ' + x + "</div>";
            })
            .join("")
        : '<div class="text-xs text-muted">No confirms yet</div>';
    }
  }

  function showWhy() {
    var a = state.analysis;
    var box = $("ms-why-box");
    if (!a) return;
    var lines = [].concat(a.why || [], a.blockers || []);
    if (!lines.length) lines = ["Status: " + (a.status || "—")];
    if (box) {
      box.innerHTML = lines
        .map(function (x) {
          return '<div class="text-xs py-0.5">• ' + x + "</div>";
        })
        .join("");
      box.classList.remove("hidden");
    }
  }

  function setSymButtons() {
    document.querySelectorAll(".ms-sym-btn").forEach(function (b) {
      var sym = b.getAttribute("data-ms-sym");
      b.classList.toggle("active", sym === state.symbol);
    });
  }

  function bind() {
    document.querySelectorAll(".ms-sym-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        var sym = b.getAttribute("data-ms-sym");
        if (!sym || (sym !== "XAUUSD" && sym !== "BTCUSD")) return;
        state.symbol = sym;
        setSymButtons();
        refresh();
      });
    });
    var ref = $("ms-btn-refresh");
    if (ref) ref.addEventListener("click", function () {
      refresh();
    });
    var why = $("ms-btn-why");
    if (why) why.addEventListener("click", showWhy);
  }

  function start() {
    ensurePanel();
    bind();
    setSymButtons();
    refresh();
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(refresh, 30000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.ApexMomentumScalperUI = { refresh: refresh, state: state };
  window.ApexMSUI = window.ApexMomentumScalperUI;
})();
