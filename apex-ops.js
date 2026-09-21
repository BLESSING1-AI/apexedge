/**
 * ApexEdge Ops — Feed health · Signal→Risk→Journal · MT5 trade ticket
 * Copyright 2026 Rinoko Blessing Makaringe — ApexEdge Micro Intelligence
 */
(function () {
  var FEED_KEY = "apexedge_feed_health";
  var QUEUE_KEY = "apexedge_trade_queue_v1";

  function $(id) { return document.getElementById(id); }
  function setText(id, v) { var el = $(id); if (el) el.textContent = v; }

  function classifyQuote(sym, q) {
    if (!q) return { ok: false, label: "NO DATA", cls: "sell" };
    if (q.ok && q.source === "bridge" && q.status === "LIVE")
      return { ok: true, label: "BRIDGE LIVE", cls: "buy" };
    if (q.ok && q.source === "coinbase") return { ok: true, label: "COINBASE", cls: "buy" };
    if (q.ok && q.source === "twelvedata") return { ok: true, label: "TWELVE", cls: "buy" };
    if (q.ok && q.source === "mt5") return { ok: true, label: "MT5", cls: "buy" };
    if (q.ok) return { ok: true, label: (q.source || "LIVE").toUpperCase(), cls: "buy" };
    if (q.error && String(q.error).indexOf("stale") !== -1)
      return { ok: false, label: "STALE", cls: "high" };
    return { ok: false, label: "DOWN", cls: "sell" };
  }

  function updateFeedHealth() {
    var qmap = typeof liveQuotes !== "undefined" ? liveQuotes : {};
    var provider = typeof liveProvider !== "undefined" && liveProvider ? liveProvider : "—";
    var xau = classifyQuote("XAUUSD", qmap.XAUUSD);
    var btc = classifyQuote("BTCUSD", qmap.BTCUSD);
    var overall = xau.ok || btc.ok ? (xau.ok && btc.ok ? "LIVE" : "PARTIAL") : "OFFLINE";
    var ovCls = overall === "LIVE" ? "buy" : overall === "PARTIAL" ? "high" : "sell";
    var el = $("feed-health");
    if (!el) return;
    el.innerHTML =
      '<div class="flex flex-wrap items-center gap-2 text-[11px]">' +
      '<span class="text-muted uppercase tracking-wider">Feed</span>' +
      '<span class="font-bold ' + ovCls + '">' + overall + "</span>" +
      '<span class="text-muted">·</span>' +
      "<span>XAU <span class=\"" + xau.cls + ' font-semibold">' + xau.label + "</span></span>" +
      "<span>BTC <span class=\"" + btc.cls + ' font-semibold">' + btc.label + "</span></span>" +
      '<span class="text-muted">· ' + String(provider) + "</span></div>";
  }

  function fillRiskFromLock(sym, lock) {
    if (!lock) return false;
    function set(id, v) {
      var el = $(id);
      if (el && v != null && !isNaN(v)) el.value = Number(v);
    }
    set("risk-entry", lock.entry);
    set("risk-sl", lock.sl);
    set("risk-tp", lock.tp);
    if (typeof calcRisk === "function") calcRisk();
    window._apexRiskSym = sym;
    window._apexRiskLock = lock;
    return true;
  }

  function sendLockToRisk(sym) {
    var lock = typeof lockedSignals !== "undefined" ? lockedSignals[sym] : null;
    if (!lock || lock.status !== "ACTIVE") {
      alert("No ACTIVE locked signal for " + sym);
      return;
    }
    fillRiskFromLock(sym, lock);
    if (typeof showView === "function") showView("risk");
    setText("risk-from-signal", "Loaded from " + sym + " " + lock.dir + " lock · Entry " + lock.entry);
    renderTicketPanel(sym, lock);
  }

  function sendLockToJournal(sym) {
    var lock = typeof lockedSignals !== "undefined" ? lockedSignals[sym] : null;
    if (!lock) { alert("No lock for " + sym); return; }
    if (typeof journalEntries === "undefined") { alert("Journal not loaded"); return; }
    journalEntries.unshift({
      id: "j_" + Date.now(),
      dedupe: "manual_snap|" + sym + "|" + (lock.lockedAt || "") + "|" + Date.now(),
      at: Date.now(),
      symbol: sym,
      dir: lock.dir,
      entry: lock.entry,
      exit: null,
      tp: lock.tp,
      sl: lock.sl,
      partial: lock.partial,
      result: "OPEN",
      emoji: "📌",
      resultLabel: "LOGGED OPEN",
      move: null,
      moveStr: "—",
      strategy: lock.strategy || "live-momentum",
      reason: lock.reason || "",
      source: "manual_from_signal",
      note: "Logged from Signals while ACTIVE"
    });
    if (typeof saveJournal === "function") saveJournal();
    if (typeof renderJournal === "function") renderJournal();
    if (typeof showView === "function") showView("journal");
  }

  function hookJournalScan() {
    if (typeof scanLocksForJournal === "function") {
      try { scanLocksForJournal(); } catch (e) {}
    }
  }

  function loadQueue() {
    try {
      var q = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
      return Array.isArray(q) ? q : [];
    } catch (e) { return []; }
  }
  function saveQueue(q) {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(0, 50))); } catch (e) {}
  }

  function calcLotFromRisk(balance, riskPct, entry, sl, symbol) {
    balance = Number(balance) || 0;
    riskPct = Number(riskPct) || 0.5;
    entry = Number(entry);
    sl = Number(sl);
    if (!balance || !entry || !sl || entry === sl) return 0.01;
    var riskMoney = balance * (riskPct / 100);
    var dist = Math.abs(entry - sl);
    var valuePerPointPerLot = symbol === "BTCUSD" ? 1 : 100;
    var lossPerLot = dist * valuePerPointPerLot;
    if (lossPerLot <= 0) return 0.01;
    var lots = Math.floor((riskMoney / lossPerLot) * 100) / 100;
    if (lots < 0.01) lots = 0.01;
    if (lots > 5) lots = 5;
    return lots;
  }

  function buildTicketFromLock(sym, lock) {
    var bal = Number(($("risk-balance") || {}).value) || 10000;
    var rp = Number(($("risk-pct") || {}).value) || 0.5;
    var lots = calcLotFromRisk(bal, rp, lock.entry, lock.sl, sym);
    return {
      id: "t_" + Date.now(),
      createdAt: Date.now(),
      symbol: sym,
      direction: lock.dir,
      lot: lots,
      entry: lock.entry,
      sl: lock.sl,
      tp: lock.tp,
      partial: lock.partial,
      riskPct: rp,
      balance: bal,
      strategy: lock.strategy || "locked-signal",
      status: "PENDING",
      source: "apexedge_lock"
    };
  }

  async function executeTicket(ticket) {
    setText("ticket-status", "Sending…");
    try {
      var r = await fetch("/api/mt5/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: ticket.symbol,
          direction: ticket.direction,
          lot: ticket.lot,
          sl: ticket.sl,
          tp: ticket.tp,
          comment: "ApexEdge " + (ticket.strategy || "")
        })
      });
      var data = await r.json();
      if (data && data.ok) {
        ticket.status = "SUBMITTED";
        ticket.ticket = data.ticket || null;
        ticket.message = data.message || "Submitted";
        setText("ticket-status", "SUBMITTED" + (ticket.ticket ? " #" + ticket.ticket : ""));
      } else {
        ticket.status = data && data.status === "GATEWAY_NOT_CONFIGURED" ? "QUEUED" : "REJECTED";
        ticket.message = (data && data.message) || "Rejected";
        var q = loadQueue();
        q.unshift(ticket);
        saveQueue(q);
        try {
          await fetch("/api/trade-queue", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(ticket)
          });
        } catch (e2) {}
        setText(
          "ticket-status",
          ticket.status === "QUEUED"
            ? "QUEUED (set MT5_GATEWAY_URL on Vercel for live send)"
            : "REJECTED: " + ticket.message
        );
      }
    } catch (e) {
      ticket.status = "QUEUED";
      ticket.message = e.message || "network";
      var q2 = loadQueue();
      q2.unshift(ticket);
      saveQueue(q2);
      setText("ticket-status", "QUEUED locally — " + ticket.message);
    }
    renderTicketQueue();
    return ticket;
  }

  function renderTicketPanel(sym, lock) {
    var box = $("trade-ticket");
    if (!box || !lock) return;
    var bal = Number(($("risk-balance") || {}).value) || 10000;
    var rp = Number(($("risk-pct") || {}).value) || 0.5;
    var lots = calcLotFromRisk(bal, rp, lock.entry, lock.sl, sym);
    box.innerHTML =
      '<div class="text-[10px] uppercase tracking-wider text-accent font-semibold mb-1">MT5 trade ticket · locked only</div>' +
      '<div class="flex flex-wrap justify-between gap-2 mb-2">' +
      '<div class="font-bold text-lg">' + sym + " " + lock.dir + "</div>" +
      '<div class="text-sm mono">Lot <span class="text-accent font-bold" id="ticket-lot">' + lots + "</span></div></div>" +
      '<div class="grid grid-cols-2 gap-2 text-sm mono mb-3">' +
      '<div class="bg-black/50 rounded p-2 border border-border">Entry<br><span class="font-semibold">' + lock.entry + "</span></div>" +
      '<div class="bg-black/50 rounded p-2 border border-border">SL<br><span class="font-semibold sell">' + lock.sl + "</span></div>" +
      '<div class="bg-black/50 rounded p-2 border border-border">TP<br><span class="font-semibold buy">' + lock.tp + "</span></div>" +
      '<div class="bg-black/50 rounded p-2 border border-border">Risk<br><span class="font-semibold">' + rp + "% of " + bal + "</span></div></div>" +
      '<div class="flex flex-wrap gap-2 mb-2">' +
      '<button type="button" id="btn-ticket-send" class="px-3 py-1.5 text-xs font-semibold bg-accent text-white rounded">Send to MT5 / Queue</button>' +
      '<button type="button" id="btn-ticket-copy" class="px-3 py-1.5 text-xs font-semibold border border-border rounded">Copy ticket</button></div>' +
      '<p class="text-[11px] text-muted" id="ticket-status">Ready — uses Risk ZAR balance & %</p>';

    var sendBtn = $("btn-ticket-send");
    if (sendBtn) {
      sendBtn.onclick = function () {
        var t = buildTicketFromLock(sym, lock);
        executeTicket(t);
      };
    }
    var copyBtn = $("btn-ticket-copy");
    if (copyBtn) {
      copyBtn.onclick = function () {
        var t = buildTicketFromLock(sym, lock);
        var text = [t.symbol, t.direction, "lot " + t.lot, "SL " + t.sl, "TP " + t.tp, "entry " + t.entry].join(" | ");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            setText("ticket-status", "Copied");
          });
        } else setText("ticket-status", text);
      };
    }
  }

  function renderTicketQueue() {
    var el = $("trade-queue-list");
    if (!el) return;
    var q = loadQueue();
    if (!q.length) {
      el.innerHTML = '<p class="text-xs text-muted px-3 py-2">No queued tickets.</p>';
      return;
    }
    el.innerHTML = q.slice(0, 10).map(function (t) {
      return (
        '<div class="border-b border-border px-3 py-2 text-xs flex justify-between gap-2">' +
        '<span class="mono">' + t.symbol + " " + t.direction + " · " + t.lot + "</span>" +
        '<span class="' + (t.status === "SUBMITTED" ? "buy" : "high") + '">' + t.status + "</span></div>"
      );
    }).join("");
  }

  function openTicketForSymbol(sym) {
    var lock = typeof lockedSignals !== "undefined" ? lockedSignals[sym] : null;
    if (!lock || lock.status !== "ACTIVE") {
      alert("Only ACTIVE locked signals can open a trade ticket.");
      return;
    }
    if (typeof showView === "function") showView("risk");
    renderTicketPanel(sym, lock);
    renderTicketQueue();
  }

  window.apexSendToRisk = sendLockToRisk;
  window.apexSendToJournal = sendLockToJournal;
  window.apexOpenTicket = openTicketForSymbol;
  window.apexUpdateFeedHealth = updateFeedHealth;
  window.apexHookJournalScan = hookJournalScan;

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var act = t.getAttribute("data-apex-act");
    var sym = t.getAttribute("data-sym");
    if (!act || !sym) return;
    e.preventDefault();
    if (act === "risk") sendLockToRisk(sym);
    if (act === "journal") sendLockToJournal(sym);
    if (act === "ticket") openTicketForSymbol(sym);
  });

  document.addEventListener("DOMContentLoaded", function () {
    updateFeedHealth();
    renderTicketQueue();
    setInterval(function () {
      updateFeedHealth();
      hookJournalScan();
    }, 5000);
  });
})();
