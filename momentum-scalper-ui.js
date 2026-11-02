/**
 * ApexEdge Scalper UI - classic Momentum Scalper dashboard
 * Uses static HTML in #view-scalper (no self-mount overwrite)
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
    if (el) el.textContent = v != null ? v : "-";
  }

  function heatRow(label, cell) {
    if (!cell) return "";
    var bar =
      window.ApexMomentumScalper && window.ApexMomentumScalper.barHtml
        ? window.ApexMomentumScalper.barHtml(cell.score)
        : "";
    var cls = cell.dir === "BUY" ? "buy" : cell.dir === "SELL" ? "sell" : "text-muted";
    return (
      '<div style="display:flex;align-items:center;gap:8px;font-size:12px;padding:6px 0;border-bottom:1px solid var(--border)">' +
      '<span style="width:28px;color:var(--muted)">' +
      label +
      "</span>" +
      '<span style="flex:1;letter-spacing:-0.04em;color:var(--accent)">' +
      bar +
      "</span>" +
      '<span class="' +
      cls +
      '" style="width:90px">' +
      (cell.strength || "-") +
      "</span>" +
      '<span class="' +
      cls +
      '" style="width:40px;text-align:right">' +
      (cell.dir || "-") +
      "</span>" +
      '<span style="width:32px;text-align:right;color:var(--muted)">' +
      (cell.score != null ? cell.score : "-") +
      "</span></div>"
    );
  }

  function render() {
    var a = state.analysis;
    if (!a) return;
    t("ms-sym", state.symbol);
    t("ms-live-badge", state.live ? "● LIVE" : "○ OFF");
    t("ms-momentum", a.momentum || "-");
    t("ms-direction", a.direction || "-");
    var dirEl = $("ms-direction");
    if (dirEl) {
      dirEl.className =
        "val " + (a.direction === "BUY" ? "buy" : a.direction === "SELL" ? "sell" : "wait");
    }
    var momEl = $("ms-momentum");
    if (momEl) {
      var m = String(a.momentum || "");
      momEl.className =
        "val " +
        (m.indexOf("STRONG") >= 0
          ? "buy"
          : m.indexOf("NO ") >= 0 || m.indexOf("EXHAUST") >= 0
            ? "sell"
            : "wait");
    }
    t("ms-score", a.score != null ? a.score + "/100" : "-");
    t("ms-market", a.marketState || "-");
    t("ms-model", a.model || "-");
    t("ms-extension", a.extensionLabel || "-");
    t("ms-status", a.status || "-");
    var stEl = $("ms-status");
    if (stEl) {
      var st = String(a.status || "");
      stEl.className =
        "val " +
        (st.indexOf("ENTRY CONFIRMED") >= 0
          ? "buy"
          : st.indexOf("WAITING") >= 0 || st.indexOf("PULLBACK") >= 0
            ? "wait"
            : "");
    }
    t("ms-entry", a.entry != null ? a.entry : "-");
    t("ms-sl", a.sl != null ? a.sl : "-");
    t("ms-tp1", a.tp1 != null ? a.tp1 : "-");
    t("ms-tp2", a.tp2 != null ? a.tp2 : "-");
    t("ms-rr", a.rr != null ? "1 : " + a.rr : "-");
    t("ms-retest", a.retestLevel != null ? a.retestLevel : "-");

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
      var lines = [];
      if (a.retestLevel != null) {
        lines.push(
          '<div style="color:#f59e0b;padding:2px 0;font-weight:700">◎ Retest @ ' +
            a.retestLevel +
            "</div>"
        );
      }
      (a.confirms || []).forEach(function (c) {
        lines.push('<div style="color:var(--buy);padding:2px 0">✓ ' + c + "</div>");
      });
      (a.blockers || []).forEach(function (b) {
        lines.push('<div style="color:#f59e0b;padding:2px 0">✕ ' + b + "</div>");
      });
      conf.innerHTML = lines.length
        ? lines.join("")
        : '<div style="color:var(--muted)">Scanning…</div>';
    }

    var whyBtn = $("ms-btn-why");
    if (whyBtn) {
      whyBtn.textContent = a.entryTrigger ? "Why this entry?" : "Why waiting?";
    }

    // Align Chart tab symbol with Momentum so MS Retest draws on the signal chart
    try {
      if (
        window.ApexTerminal &&
        a.symbol &&
        window.ApexTerminal.state &&
        window.ApexTerminal.state.symbol !== a.symbol &&
        typeof window.ApexTerminal.switchSymbol === "function"
      ) {
        if (a.retestLevel != null || a.entryTrigger || a.entry != null) {
          window.ApexTerminal.switchSymbol(a.symbol);
        }
      }
      if (window.ApexTerminal && typeof window.ApexTerminal.redrawLevels === "function") {
        window.ApexTerminal.redrawLevels();
      }
    } catch (eR) {}
  }

  function showWhy() {
    var a = state.analysis;
    var box = $("ms-why-box");
    if (!box) return;
    if (!a) {
      box.innerHTML = "<p>No analysis yet.</p>";
      box.classList.remove("hidden");
      return;
    }
    var title = a.entryTrigger ? "WHY ENTRY?" : "WHY WAITING?";
    var lines = [].concat(a.why || [], a.blockers || []);
    box.innerHTML =
      "<div style=\"font-weight:700;margin-bottom:6px\">" +
      title +
      "</div>" +
      '<div style="font-size:11px;color:var(--muted);margin-bottom:8px">Score ' +
      (a.score != null ? a.score : "-") +
      "/100 · " +
      (a.model || "no model") +
      " · " +
      (a.status || "-") +
      "</div>" +
      lines
        .map(function (w) {
          var isBlock = String(w).indexOf("BLOCK") >= 0;
          return (
            '<div style="padding:3px 0' +
            (isBlock ? ";color:#f59e0b" : "") +
            '">' +
            (isBlock ? "✕ " : "✓ ") +
            String(w).replace(/^BLOCK:\s*/, "") +
            "</div>"
          );
        })
        .join("") +
      '<p style="font-size:11px;color:var(--muted);margin-top:10px">Momentum scalper - real multi-TF OHLC. Not a profit guarantee.</p>';
    box.classList.remove("hidden");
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
    if (ref) {
      ref.addEventListener("click", function () {
        refresh();
      });
    }
    var why = $("ms-btn-why");
    if (why) {
      why.addEventListener("click", showWhy);
    }
  }

  function start() {
    bind();
    setSymButtons();
    refresh();
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(refresh, 20000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.ApexMomentumScalperUI = { refresh: refresh, state: state };
  window.ApexMSUI = window.ApexMomentumScalperUI;
})();
