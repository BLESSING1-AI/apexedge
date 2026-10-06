/**
 * ApexEdge Screenshot Scanner UI
 * After analysis, draws Entry / SL / TP and BUY/SELL on the chart image.
 */
(function (global) {
  "use strict";

  var IDENTITY_KEY = "ae_user_identity_v1";
  var HISTORY_KEY = "ae_scanner_history_v1";
  var state = { file: null, previewUrl: null, scanning: false, lastResult: null };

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
      localStorage.setItem(
        IDENTITY_KEY,
        JSON.stringify({
          email: (obj && obj.email) || "",
          accessCode: (obj && obj.accessCode) || "",
          adminSecret: (obj && obj.adminSecret) || ""
        })
      );
    } catch (e) {}
  }

  function pushHistory(entry) {
    try {
      var h = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (!Array.isArray(h)) h = [];
      h.unshift({
        ts: entry.ts,
        instrument: entry.instrument,
        timeframe: entry.timeframe,
        signal: entry.signal,
        score: entry.score
      });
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

  function setScanEnabled(on) {
    var btn = $("sc-btn-scan");
    if (btn) btn.disabled = !on;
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
    if (img) {
      img.removeAttribute("src");
      img.classList.add("hidden");
    }
    if (empty) empty.classList.remove("hidden");
    setScanEnabled(false);
  }

  function setPreview(file) {
    if (!file) return;
    if (state.previewUrl) {
      try {
        URL.revokeObjectURL(state.previewUrl);
      } catch (e) {}
    }
    if (file.size > 8 * 1024 * 1024) {
      setStatus("Image too large (max 8MB)", "err");
      return;
    }
    state.file = file;
    state.previewUrl = URL.createObjectURL(file);
    var img = $("sc-preview");
    var empty = $("sc-preview-empty");
    if (img) {
      img.src = state.previewUrl;
      img.classList.remove("hidden");
    }
    if (empty) empty.classList.add("hidden");
    setScanEnabled(true);
    var name = file.name || "screenshot";
    setStatus(name + " · " + Math.round(file.size / 1024) + " KB — ready to scan", "ok");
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

  function friendlyError(code, fallback) {
    var map = {
      PREMIUM_REQUIRED: "Premium required — add access code in Settings",
      AUTH_REQUIRED: "Authentication required",
      RATE_LIMITED: "Too many requests — wait a moment",
      USAGE_LIMIT_REACHED: "Monthly scan limit reached",
      LIMIT_REACHED: "Monthly scan limit reached",
      INVALID_IMAGE: "Invalid image",
      IMAGE_TOO_LARGE: "Image too large",
      UNSUPPORTED_IMAGE: "Unsupported image type",
      AI_UNAVAILABLE: "Analysis temporarily unavailable",
      INVALID_AI_RESPONSE: "Could not complete analysis",
      MARKET_DATA_UNAVAILABLE: "Live market data unavailable",
      SCREENSHOT_OUTDATED: "Screenshot may be outdated",
      INSUFFICIENT_DATA: "Insufficient chart data",
      PROVIDER_NOT_CONFIGURED: "Analysis temporarily unavailable",
      SERVER_ERROR: "Scanner failed"
    };
    return map[code] || fallback || "Scan failed";
  }

  function escapeHtml(s) {
    var amp = String.fromCharCode(38) + "amp;";
    var lt = String.fromCharCode(38) + "lt;";
    var gt = String.fromCharCode(38) + "gt;";
    var quot = String.fromCharCode(38) + "quot;";
    return String(s || "")
      .split(String.fromCharCode(38))
      .join(amp)
      .split("<")
      .join(lt)
      .split(">")
      .join(gt)
      .split('"')
      .join(quot);
  }

  function collectLevels(a) {
    var levels = [];
    if (!a) return levels;
    function add(price, label, color, width) {
      if (price == null || isNaN(Number(price))) return;
      levels.push({ price: Number(price), label: label, color: color, width: width || 2 });
    }
    var entryMid = null;
    if (a.entry) {
      if (a.entry.min != null && a.entry.max != null)
        entryMid = (Number(a.entry.min) + Number(a.entry.max)) / 2;
      else
        entryMid =
          a.entry.min != null
            ? Number(a.entry.min)
            : a.entry.max != null
              ? Number(a.entry.max)
              : null;
    }
    if (a.signal === "BUY") {
      add(entryMid, "ENTRY BUY", "#22c55e", 3);
      add(a.stopLoss, "SL", "#ef4444", 2);
    } else if (a.signal === "SELL") {
      add(entryMid, "ENTRY SELL", "#ef4444", 3);
      add(a.stopLoss, "SL", "#22c55e", 2);
    } else {
      add(entryMid, "ENTRY", "#94a3b8", 2);
      add(a.stopLoss, "SL", "#ef4444", 2);
    }
    (a.takeProfit || []).forEach(function (t, i) {
      add(t, "TP" + (i + 1), "#3b82f6", 2);
    });
    return levels;
  }

  function annotateChart(imageUrl, analysis) {
    return new Promise(function (resolve) {
      var levels = collectLevels(analysis);
      if (!imageUrl || !levels.length) {
        resolve(null);
        return;
      }
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          if (!w || !h) {
            resolve(null);
            return;
          }
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);

          var prices = levels.map(function (L) {
            return L.price;
          });
          var pMin = Math.min.apply(null, prices);
          var pMax = Math.max.apply(null, prices);
          var pad = (pMax - pMin) * 0.35 || Math.abs(pMax) * 0.002 || 1;
          pMin -= pad;
          pMax += pad;
          var range = pMax - pMin || 1;

          var topM = h * 0.08;
          var botM = h * 0.12;
          var leftM = w * 0.06;
          var rightM = w * 0.18;
          var chartH = h - topM - botM;

          function yFor(price) {
            return topM + ((pMax - price) / range) * chartH;
          }

          ctx.fillStyle = "rgba(10,14,20,0.72)";
          ctx.fillRect(w - rightM - 8, topM, rightM, Math.min(chartH, 28 + levels.length * 22));

          levels.forEach(function (L) {
            var y = yFor(L.price);
            if (y < topM || y > h - botM) return;
            ctx.strokeStyle = L.color;
            ctx.lineWidth = L.width;
            ctx.setLineDash(L.label.indexOf("ENTRY") >= 0 ? [] : [8, 5]);
            ctx.beginPath();
            ctx.moveTo(leftM, y);
            ctx.lineTo(w - rightM, y);
            ctx.stroke();
            ctx.setLineDash([]);

            var tag = L.label + "  " + fmtNum(L.price);
            ctx.font = "bold " + Math.max(12, Math.round(w / 55)) + "px Inter, system-ui, sans-serif";
            var tw = ctx.measureText(tag).width + 12;
            var th = Math.max(16, Math.round(w / 50));
            var tx = w - rightM - 4;
            ctx.fillStyle = L.color;
            ctx.globalAlpha = 0.9;
            ctx.fillRect(tx - tw, y - th / 2, tw, th);
            ctx.globalAlpha = 1;
            ctx.fillStyle = "#0a0e14";
            ctx.textBaseline = "middle";
            ctx.fillText(tag, tx - tw + 6, y);
          });

          var sig = String(analysis.signal || "").toUpperCase();
          if (sig === "BUY" || sig === "SELL") {
            var badge = sig;
            ctx.font = "bold " + Math.max(22, Math.round(w / 22)) + "px Inter, system-ui, sans-serif";
            var bw = ctx.measureText(badge).width + 28;
            var bh = Math.max(32, Math.round(w / 28));
            ctx.fillStyle = sig === "BUY" ? "rgba(34,197,94,0.92)" : "rgba(239,68,68,0.92)";
            ctx.fillRect(leftM, topM + 8, bw, bh);
            ctx.fillStyle = "#fff";
            ctx.textBaseline = "middle";
            ctx.fillText(badge, leftM + 14, topM + 8 + bh / 2);
          }

          ctx.font = Math.max(10, Math.round(w / 70)) + "px Inter, system-ui, sans-serif";
          ctx.fillStyle = "rgba(255,255,255,0.75)";
          ctx.fillText(
            "ApexEdge levels · scale from Entry/SL/TP · guidance only",
            leftM,
            h - botM / 2
          );

          resolve(canvas.toDataURL("image/png"));
        } catch (e) {
          resolve(null);
        }
      };
      img.onerror = function () {
        resolve(null);
      };
      img.src = imageUrl;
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
        struct.push("• " + c);
      });
    }

    var entryStr = "—";
    if (a.entry && (a.entry.min != null || a.entry.max != null)) {
      entryStr =
        a.entry.min != null && a.entry.max != null
          ? fmtNum(a.entry.min) + " – " + fmtNum(a.entry.max)
          : fmtNum(a.entry.min != null ? a.entry.min : a.entry.max);
    }

    var tpsHtml = "";
    (a.takeProfit || []).forEach(function (t, i) {
      tpsHtml +=
        '<div class="rounded border border-border p-2"><div class="kpi">TP' +
        (i + 1) +
        '</div><div class="kpi-v mono">' +
        fmtNum(t) +
        "</div></div>";
    });

    var banners = "";
    if (a.screenshotOutdated) {
      banners +=
        '<div class="rounded-lg border p-3 text-sm" style="border-color:var(--warn);color:var(--warn)">SCREENSHOT MAY BE OUTDATED' +
        (a.livePrice != null ? " · live ~" + fmtNum(a.livePrice) : "") +
        "</div>";
    }
    if (a.newsRisk === true || a.newsRisk === "HIGH") {
      banners +=
        '<div class="rounded-lg border p-3 text-sm" style="border-color:var(--warn);color:var(--warn)">HIGH-IMPACT NEWS RISK' +
        (a.newsNote ? " — " + escapeHtml(a.newsNote) : "") +
        "</div>";
    } else if (a.newsRisk === "UNKNOWN") {
      banners +=
        '<div class="rounded-lg border border-border p-2 text-[11px] text-muted">News risk: UNKNOWN' +
        (a.newsNote ? " — " + escapeHtml(a.newsNote) : "") +
        "</div>";
    }

    var structHtml = struct.length
      ? struct
          .map(function (l) {
            return '<div class="py-0.5">' + escapeHtml(l) + "</div>";
          })
          .join("")
      : '<div class="text-muted">No clear structure markers</div>';

    var usageLine = "";
    if (data.usage) {
      usageLine =
        " · " +
        data.usage.plan +
        (data.usage.limit >= 0 ? " · " + data.usage.remaining + " left" : "") +
        (data.usage.durable === false ? " · usage: dev counter" : "");
    }

    var parts = [];
    parts.push('<div class="signal-card space-y-3">');
    parts.push('<div class="flex flex-wrap items-start justify-between gap-2">');
    parts.push("<div>");
    parts.push(
      '<div class="kpi">' +
        escapeHtml(a.instrument || "—") +
        " · " +
        escapeHtml(a.timeframe || "—") +
        "</div>"
    );
    parts.push(
      '<div class="text-4xl font-extrabold mt-1" style="color:' +
        sc +
        '">' +
        escapeHtml(a.signal || "—") +
        "</div>"
    );
    parts.push(
      '<div class="text-sm font-semibold mt-1">' +
        (a.score != null ? a.score + "/100" : "—") +
        " · " +
        confLabel +
        "</div>"
    );
    if (a.decisionNote) {
      parts.push(
        '<div class="text-[11px] text-muted mt-1">' + escapeHtml(a.decisionNote) + "</div>"
      );
    }
    parts.push("</div>");
    parts.push(
      '<div class="text-right text-xs text-muted">Quality<br/><span class="text-base font-bold" style="color:var(--text)">' +
        escapeHtml(a.dataQuality || "—") +
        "</span></div>"
    );
    parts.push("</div>");
    parts.push(banners);
    parts.push('<div class="grid sm:grid-cols-2 gap-2 text-xs">');
    parts.push('<div class="rounded border border-border p-3"><div class="kpi mb-1">Market structure</div>');
    parts.push(structHtml);
    parts.push(
      '<div class="mt-2 text-muted">Regime: ' +
        escapeHtml(a.marketRegime || "—") +
        " · Momentum: " +
        escapeHtml(a.momentum || "—") +
        "</div></div>"
    );
    parts.push('<div class="rounded border border-border p-3 space-y-2">');
    parts.push('<div class="grid grid-cols-2 gap-2">');
    parts.push(
      '<div><div class="kpi">Entry zone</div><div class="kpi-v mono">' + entryStr + "</div></div>"
    );
    parts.push(
      '<div><div class="kpi">Stop loss</div><div class="kpi-v mono">' +
        fmtNum(a.stopLoss) +
        "</div></div>"
    );
    parts.push("</div>");
    parts.push('<div class="grid grid-cols-2 gap-2">' + tpsHtml + "</div>");
    parts.push(
      '<div><div class="kpi">Risk / reward</div><div class="kpi-v">' +
        (a.riskReward != null ? "1:" + Number(a.riskReward).toFixed(2) : "—") +
        "</div></div>"
    );
    parts.push(
      '<div><div class="kpi">Invalidation</div><div class="text-xs">' +
        escapeHtml(a.invalidation || "—") +
        "</div></div>"
    );
    parts.push("</div></div>");
    parts.push(
      '<div class="rounded border border-border p-3 text-xs"><div class="kpi mb-1">Reasoning</div>' +
        escapeHtml(a.reasoning || "—") +
        "</div>"
    );
    parts.push(
      '<div class="text-[10px] text-muted">' +
        escapeHtml(data.disclaimer || "") +
        usageLine +
        "</div>"
    );
    parts.push('<div class="rounded border border-border p-2 space-y-2">');
    parts.push('<div class="kpi">Annotated plan</div>');
    parts.push(
      '<div id="sc-annotated-wrap" class="text-xs text-muted">Building annotated chart…</div>'
    );
    parts.push("</div>");
    parts.push("</div>");
    root.innerHTML = parts.join("");

    annotateChart(state.previewUrl, a).then(function (dataUrl) {
      var wrap = $("sc-annotated-wrap");
      if (!wrap) return;
      if (!dataUrl) {
        wrap.textContent =
          "Could not draw levels (need Entry / SL / TP from analysis).";
        return;
      }
      wrap.innerHTML =
        '<img id="sc-annotated-img" alt="Annotated chart" style="max-width:100%;border-radius:6px;display:block"/>' +
        '<a id="sc-annotated-dl" class="btn active mt-2 inline-block" download="apexedge-plan.png" href="' +
        dataUrl +
        '">Download annotated chart</a>';
      var im = $("sc-annotated-img");
      if (im) im.src = dataUrl;
    });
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
      '<div class="text-[10px] uppercase text-muted mb-2">Recent scans</div>' +
      h
        .slice(0, 8)
        .map(function (e) {
          return (
            '<div class="border-b border-border py-1.5 text-xs flex justify-between gap-2">' +
            '<span class="mono text-muted">' +
            (e.ts ? new Date(e.ts).toLocaleString() : "") +
            "</span><span>" +
            escapeHtml(e.instrument || "—") +
            " · " +
            escapeHtml(e.signal || "—") +
            " · " +
            (e.score != null ? e.score : "—") +
            "</span></div>"
          );
        })
        .join("");
  }

  function showPremiumGate() {
    var root = $("sc-result");
    if (!root) return;
    root.innerHTML =
      '<div class="panel p-4 space-y-3">' +
      '<div class="text-[10px] uppercase font-semibold" style="color:var(--warn)">Premium</div>' +
      '<div class="text-xl font-bold">Screenshot Scanner</div>' +
      '<p class="text-sm text-muted">Scanning requires Premium. Add your access code in Settings.</p>' +
      '<button type="button" class="btn active" id="sc-open-settings">Open Settings</button></div>';
    var b = $("sc-open-settings");
    if (b) {
      b.onclick = function () {
        if (global.ApexShowView) global.ApexShowView("settings");
      };
    }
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
      var headers = {
        "Content-Type": "application/json",
        "X-Apex-User-Email": id.email || "",
        "X-Apex-Access-Code": id.accessCode || ""
      };
      if (id.adminSecret) headers["X-Apex-Admin-Secret"] = id.adminSecret;

      var r = await fetch("/api/scanner", {
        method: "POST",
        headers: headers,
        body: JSON.stringify({
          imageBase64: dataUrl,
          email: id.email || "",
          accessCode: id.accessCode || "",
          adminSecret: id.adminSecret || ""
        })
      });
      var data = await r.json().catch(function () {
        return { ok: false, code: "SERVER_ERROR", error: "Bad response" };
      });
      if (!data.ok) {
        setStatus(friendlyError(data.code, data.error), "err");
        if (data.code === "PREMIUM_REQUIRED") showPremiumGate();
        else renderResult(null);
        return;
      }
      state.lastResult = data;
      renderResult(data);
      setStatus(
        data.analysis && data.analysis.screenshotOutdated
          ? "Complete · screenshot may be outdated"
          : "Scan complete · annotated plan ready",
        "ok"
      );
      pushHistory({
        ts: Date.now(),
        instrument: data.analysis.instrument,
        timeframe: data.analysis.timeframe,
        signal: data.analysis.signal,
        score: data.analysis.score
      });
      renderHistory();
    } catch (e) {
      setStatus("Network error — try again", "err");
    } finally {
      state.scanning = false;
      if (btn) {
        btn.disabled = !state.file;
        btn.textContent = "Scan Chart";
      }
      if (prog) prog.classList.add("hidden");
    }
  }

  function newScan() {
    clearPreview();
    state.lastResult = null;
    renderResult(null);
    setStatus("", "");
    var input = $("sc-file");
    if (input) input.value = "";
  }

  function onFilePicked(file) {
    if (!file) {
      setStatus("No file selected", "err");
      return;
    }
    var t = (file.type || "").toLowerCase();
    var n = (file.name || "").toLowerCase();
    var okType =
      !t ||
      t.indexOf("image/") === 0 ||
      /\.(png|jpe?g|webp|heic|heif)$/i.test(n);
    if (!okType) {
      setStatus("Please choose an image (PNG / JPEG / WebP)", "err");
      return;
    }
    setPreview(file);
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
      onFilePicked(f);
    });
    zone.addEventListener("click", function () {
      var input = $("sc-file");
      if (input) input.click();
    });
  }

  function ensureGalleryInput(input) {
    if (!input) return;
    input.removeAttribute("capture");
    input.setAttribute(
      "accept",
      "image/*,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
    );
  }

  function renderSettingsIdentity() {
    var host = $("settings-identity");
    if (!host) return;
    var id = loadIdentity();
    host.innerHTML =
      '<div class="text-[10px] uppercase font-semibold mb-2" style="color:var(--accent)">Access</div>' +
      '<p class="text-[11px] text-muted mb-2">Premium requires a valid access code.</p>' +
      '<label class="block text-xs text-muted mb-1">Email</label>' +
      '<input id="ae-id-email" type="email" autocomplete="email" class="w-full rounded border border-border bg-transparent px-3 py-2 text-sm mb-2" value="' +
      escapeHtml(id.email || "") +
      '" placeholder="you@example.com"/>' +
      '<label class="block text-xs text-muted mb-1">Premium access code</label>' +
      '<input id="ae-id-code" type="password" autocomplete="off" class="w-full rounded border border-border bg-transparent px-3 py-2 text-sm mb-2" value="' +
      escapeHtml(id.accessCode || "") +
      '" placeholder="Access code"/>' +
      '<label class="block text-xs text-muted mb-1">Admin secret (dev only)</label>' +
      '<input id="ae-id-admin" type="password" autocomplete="off" class="w-full rounded border border-border bg-transparent px-3 py-2 text-sm mb-2" value="' +
      escapeHtml(id.adminSecret || "") +
      '" placeholder="Admin secret"/>' +
      '<button type="button" class="btn" id="ae-id-save">Save</button>';
    var save = $("ae-id-save");
    if (save) {
      save.onclick = function () {
        saveIdentity({
          email: (($("ae-id-email") && $("ae-id-email").value) || "").trim(),
          accessCode: (($("ae-id-code") && $("ae-id-code").value) || "").trim(),
          adminSecret: (($("ae-id-admin") && $("ae-id-admin").value) || "").trim()
        });
        setStatus("Access settings saved", "ok");
      };
    }
  }

  function bind() {
    var input = $("sc-file");
    ensureGalleryInput(input);
    if (input) {
      input.addEventListener("change", function () {
        var f = input.files && input.files[0];
        onFilePicked(f);
      });
    }
    bindDrop($("sc-drop"));
    var scanBtn = $("sc-btn-scan");
    if (scanBtn) scanBtn.addEventListener("click", scan);
    var clearBtn = $("sc-btn-clear");
    if (clearBtn) clearBtn.addEventListener("click", clearPreview);
    var newBtn = $("sc-btn-new");
    if (newBtn) newBtn.addEventListener("click", newScan);
  }

  function start() {
    bind();
    renderHistory();
    renderSettingsIdentity();
    setScanEnabled(false);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  global.ApexScannerUI = { scan: scan, state: state };
})(typeof window !== "undefined" ? window : this);
