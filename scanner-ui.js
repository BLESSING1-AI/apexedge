/**
 * ApexEdge Screenshot Scanner UI
 * Premium feature — server enforces entitlement.
 */
(function (global) {
  "use strict";

  var IDENTITY_KEY = "ae_user_identity_v1";
  var HISTORY_KEY = "ae_scanner_history_v1";
  var state = {
    file: null,
    previewUrl: null,
    scanning: false,
    lastResult: null
  };

  function $(id) {
    return document.getElementById(id);
  }

  function loadIdentity() {
    try {
      return JSON.parse(localStorage.getItem(IDENTITY_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function saveIdentity(obj) {
    try {
      localStorage.setItem(IDENTITY_KEY, JSON.stringify(obj || {}));
    } catch (e) {}
  }

  function pushHistory(entry) {
    try {
      var h = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (!Array.isArray(h)) h = [];
      h.unshift(entry);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, 30)));
    } catch (e) {}
  }

  function loadHistory() {
    try {
      var h = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      return Array.isArray(h) ? h : [];
    } catch (e) {
      return [];
    }
  }

  function setStatus(msg, kind) {
    var el = $("sc-status");
    if (!el) return;
    el.textContent = msg || "";
    el.style.color =
      kind === "err" ? "var(--sell)" : kind === "ok" ? "var(--accent)" : "var(--muted)";
  }

  function clearPreview() {
    if (state.previewUrl) {
      try {
        URL.revokeObjectURL(state.previewUrl);
      } catch (e) {}
    }
    state.file = null;
    state.previewUrl = null;
    var img = $("sc-preview");
    var empty = $("sc-preview-empty");
    var actions = $("sc-preview-actions");
    if (img) {
      img.removeAttribute("src");
      img.classList.add("hidden");
    }
    if (empty) empty.classList.remove("hidden");
    if (actions) actions.classList.add("hidden");
  }

  function setPreview(file) {
    clearPreview();
    if (!file) return;
    state.file = file;
    state.previewUrl = URL.createObjectURL(file);
    var img = $("sc-preview");
    var empty = $("sc-preview-empty");
    var actions = $("sc-preview-actions");
    if (img) {
      img.src = state.previewUrl;
      img.classList.remove("hidden");
    }
    if (empty) empty.classList.add("hidden");
    if (actions) actions.classList.remove("hidden");
    setStatus(file.name + " · " + Math.round(file.size / 1024) + " KB", "ok");
  }

  function fileToBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ""));
      };
      reader.onerror = function () {
        reject(new Error("Failed to read image"));
      };
      reader.readAsDataURL(file);
    });
  }

  function signalColor(sig) {
    if (sig === "BUY") return "var(--buy)";
    if (sig === "SELL") return "var(--sell)";
    if (sig === "INSUFFICIENT DATA") return "var(--warn)";
    return "var(--muted)";
  }

  function fmtNum(n) {
    if (n == null || n === "" || isNaN(Number(n))) return "—";
    var x = Number(n);
    return x >= 1000 ? x.toFixed(2) : x.toFixed(x < 10 ? 4 : 2);
  }

  function structureLines(s) {
    s = s || {};
    var map = [
      ["bos", "BOS"],
      ["choch", "CHoCH"],
      ["liquiditySweep", "Liquidity Sweep"],
      ["fvg", "FVG"],
      ["orderBlock", "Order Block"],
      ["breakout", "Breakout"],
      ["retest", "Retest"],
      ["displacement", "Displacement"],
      ["consolidation", "Consolidation"]
    ];
    return map
      .filter(function (m) {
        return !!s[m[0]];
      })
      .map(function (m) {
        return "✓ " + m[1];
      });
  }

  function renderResult(data) {
    var root = $("sc-result");
    if (!root) return;
    if (!data || !data.ok || !data.analysis) {
      root.innerHTML = "";
      return;
    }
    var a = data.analysis;
    var sc = signalColor(a.signal);
    var confLabel =
      a.confidence === "HIGH"
        ? "HIGH QUALITY SETUP"
        : a.confidence === "MEDIUM"
          ? "MEDIUM CONVICTION"
          : a.confidence === "LOW"
            ? "LOW CONVICTION"
            : "INSUFFICIENT";

    var struct = structureLines(a.structure);
    if (a.checks && a.checks.length) {
      a.checks.forEach(function (c) {
        if (struct.indexOf(c) < 0) struct.push("• " + c);
      });
    }

    var entryStr = "—";
    if (a.entry && (a.entry.min != null || a.entry.max != null)) {
      entryStr =
        a.entry.min != null && a.entry.max != null
          ? fmtNum(a.entry.min) + " – " + fmtNum(a.entry.max)
          : fmtNum(a.entry.min != null ? a.entry.min : a.entry.max);
    }

    var tps = (a.takeProfit || [])
      .map(function (t, i) {
        return (
          '<div class="rounded border border-border p-2"><div class="kpi">TP' +
          (i + 1) +
          '</div><div class="kpi-v mono">' +
          fmtNum(t) +
          "</div></div>"
        );
      })
      .join("");

    var newsHtml = a.newsRisk
      ? '<div class="rounded-lg border p-3 text-sm" style="border-color:var(--warn);color:var(--warn)">⚠ HIGH-IMPACT NEWS RISK' +
        (a.newsNote ? " — " + a.newsNote : "") +
        "</div>"
      : "";

    root.innerHTML =
      '<div class="signal-card space-y-3">' +
      '<div class="flex flex-wrap items-start justify-between gap-2">' +
      "<div><div class="kpi">" +
      (a.instrument || "—") +
      " · " +
      (a.timeframe || "—") +
      '</div><div class="text-4xl font-extrabold mt-1" style="color:' +
      sc +
      '">" +
      (a.signal || "—") +
      "</div>" +
      '<div class="text-sm font-semibold mt-1">' +
      (a.score != null ? a.score + "/100" : "—") +
      " · " +
      confLabel +
      "</div></div>" +
      '<div class="text-right text-xs text-muted">Quality<br/><span class="text-base font-bold" style="color:var(--text)">" +
      (a.dataQuality || "—") +
      "</span></div></div>" +
      newsHtml +
      '<div class="grid sm:grid-cols-2 gap-2 text-xs">' +
      '<div class="rounded border border-border p-3"><div class="kpi mb-1">Market structure</div>' +
      (struct.length
        ? struct.map(function (l) {
            return "<div class=\"py-0.5\">" + l + "</div>";
          }).join("")
        : "<div class=\"text-muted\">No clear structure markers</div>") +
      '<div class="mt-2 text-muted">Regime: ' +
      (a.marketRegime || "—") +
      " · Momentum: " +
      (a.momentum || "—") +
      "</div></div>" +
      '<div class="rounded border border-border p-3 space-y-2">' +
      '<div class="grid grid-cols-2 gap-2">' +
      '<div><div class="kpi">Entry zone</div><div class="kpi-v mono">' +
      entryStr +
      "</div></div>" +
      '<div><div class="kpi">Stop loss</div><div class="kpi-v mono">' +
      fmtNum(a.stopLoss) +
      "</div></div></div>" +
      '<div class="grid grid-cols-2 gap-2">' +
      tps +
      "</div>" +
      '<div><div class="kpi">Risk / reward</div><div class="kpi-v">' +
      (a.riskReward != null ? "1:" + Number(a.riskReward).toFixed(2) : "—") +
      "</div></div>" +
      '<div><div class="kpi">Invalidation</div><div class="text-xs">' +
      (a.invalidation || "—") +
      "</div></div></div></div>" +
      '<div class="rounded border border-border p-3 text-xs"><div class="kpi mb-1">Reasoning</div>' +
      (a.reasoning || "—") +
      "</div>" +
      '<div class="text-[10px] text-muted">' +
      (data.disclaimer || "") +
      (data.usage
        ? " · Plan " + data.usage.plan + (data.usage.limit >= 0 ? " · " + data.usage.remaining + " scans left" : "")
        : "") +
      "</div></div>";
  }

  function renderHistory() {
    var el = $("sc-history");
    if (!el) return;
    var h = loadHistory();
    if (!h.length) {
      el.innerHTML = "";
      return;
    }
    el.innerHTML =
      '<div class="text-[10px] uppercase text-muted mb-2">Recent scans (metadata only)</div>' +
      h
        .slice(0, 8)
        .map(function (e) {
          return (
            '<div class="border-b border-border py-1.5 text-xs flex justify-between gap-2">' +
            '<span class="mono text-muted">' +
            (e.ts ? new Date(e.ts).toLocaleString() : "") +
            "</span><span>" +
            (e.instrument || "—") +
            " · " +
            (e.signal || "—") +
            " · " +
            (e.score != null ? e.score : "—") +
            "</span></div>"
          );
        })
        .join("");
  }

  async function scan() {
    if (state.scanning) return;
    if (!state.file) {
      setStatus("Select a chart screenshot first", "err");
      return;
    }
    var id = loadIdentity();
    state.scanning = true;
    var btn = $("sc-btn-scan");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Scanning…";
    }
    setStatus("Analyzing chart…", "");
    var prog = $("sc-progress");
    if (prog) prog.classList.remove("hidden");

    try {
      var dataUrl = await fileToBase64(state.file);
      var r = await fetch("/api/scanner", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Apex-User-Email": id.email || "",
          "X-Apex-Access-Code": id.accessCode || ""
        },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType: state.file.type || "image/jpeg",
          email: id.email || "",
          accessCode: id.accessCode || ""
        })
      });
      var data = await r.json();
      if (!data.ok) {
        if (data.code === "PREMIUM_REQUIRED") {
          setStatus("Premium required — set access in Settings", "err");
          showPremiumGate(data);
        } else if (data.code === "LIMIT_REACHED") {
          setStatus(data.error || "Monthly scan limit reached", "err");
        } else if (data.code === "PROVIDER_NOT_CONFIGURED") {
          setStatus("Scanner not configured on server (OPENAI_API_KEY)", "err");
        } else {
          setStatus(data.error || "Scan failed", "err");
        }
        renderResult(null);
        return;
      }
      state.lastResult = data;
      renderResult(data);
      setStatus("Scan complete", "ok");
      pushHistory({
        ts: Date.now(),
        instrument: data.analysis.instrument,
        timeframe: data.analysis.timeframe,
        signal: data.analysis.signal,
        score: data.analysis.score
      });
      renderHistory();
    } catch (e) {
      setStatus(e.message || "Network error", "err");
    } finally {
      state.scanning = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Scan Chart";
      }
      if (prog) prog.classList.add("hidden");
    }
  }

  function showPremiumGate(data) {
    var root = $("sc-result");
    if (!root) return;
    root.innerHTML =
      '<div class="panel p-4 space-y-2">' +
      '<div class="text-[10px] uppercase font-semibold" style="color:var(--warn)">Premium feature</div>' +
      '<div class="text-lg font-bold">Screenshot Scanner</div>' +
      '<p class="text-sm text-muted">Chart screenshot analysis is available on Premium. Configure your account email / access in Settings.</p>' +
      '<button type="button" class="btn" data-view-jump="settings">Open Settings</button></div>';
    root.querySelectorAll("[data-view-jump]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (global.ApexShowView) global.ApexShowView(b.getAttribute("data-view-jump"));
      });
    });
  }

  function newScan() {
    clearPreview();
    state.lastResult = null;
    renderResult(null);
    setStatus("", "");
    var input = $("sc-file");
    if (input) input.value = "";
  }

  function bindDrop(zone) {
    if (!zone) return;
    ["dragenter", "dragover"].forEach(function (ev) {
      zone.addEventListener(ev, function (e) {
        e.preventDefault();
        e.stopPropagation();
        zone.classList.add("active");
      });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      zone.addEventListener(ev, function (e) {
        e.preventDefault();
        e.stopPropagation();
        zone.classList.remove("active");
      });
    });
    zone.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && /^image\//.test(f.type)) setPreview(f);
      else setStatus("Drop a PNG/JPEG/WebP image", "err");
    });
  }

  function renderSettingsIdentity() {
    var host = $("settings-identity");
    if (!host) return;
    var id = loadIdentity();
    host.innerHTML =
      '<div class="text-[10px] uppercase font-semibold mb-2" style="color:var(--accent)">Account</div>' +
      '<label class="block text-xs text-muted mb-1">Email (for Premium entitlement)</label>' +
      '<input id="ae-id-email" type="email" autocomplete="email" class="w-full rounded border border-border bg-transparent px-3 py-2 text-sm mb-2" value="' +
      (id.email || "").replace(/"/g, "") +
      '" placeholder="you@example.com"/>' +
      '<label class="block text-xs text-muted mb-1">Access code (optional)</label>' +
      '<input id="ae-id-code" type="password" autocomplete="off" class="w-full rounded border border-border bg-transparent px-3 py-2 text-sm mb-2" value="' +
      (id.accessCode || "").replace(/"/g, "") +
      '" placeholder="Premium access code"/>' +
      '<button type="button" class="btn" id="ae-id-save">Save</button>' +
      '<p class="text-[10px] text-muted mt-2">Used only to check feature access on the server. Not shown publicly.</p>';
    var save = $("ae-id-save");
    if (save) {
      save.onclick = function () {
        var email = ($("ae-id-email") && $("ae-id-email").value) || "";
        var accessCode = ($("ae-id-code") && $("ae-id-code").value) || "";
        saveIdentity({ email: email.trim(), accessCode: accessCode.trim() });
        setStatus("Account saved", "ok");
      };
    }
  }

  function bind() {
    var input = $("sc-file");
    if (input) {
      input.addEventListener("change", function () {
        var f = input.files && input.files[0];
        if (f) setPreview(f);
      });
    }
    bindDrop($("sc-drop"));
    var scanBtn = $("sc-btn-scan");
    if (scanBtn) scanBtn.addEventListener("click", scan);
    var clearBtn = $("sc-btn-clear");
    if (clearBtn) clearBtn.addEventListener("click", newScan);
    var newBtn = $("sc-btn-new");
    if (newBtn) newBtn.addEventListener("click", newScan);
  }

  function show() {
    renderHistory();
    renderSettingsIdentity();
  }

  function boot() {
    bind();
    renderSettingsIdentity();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  global.ApexScannerUI = {
    show: show,
    scan: scan,
    newScan: newScan,
    loadIdentity: loadIdentity
  };
})(typeof window !== "undefined" ? window : this);
