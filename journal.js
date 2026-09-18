/**
 * ApexEdge Trade Journal — auto-records locked-signal TP/SL hits
 * TP hit → 🔥 · SL hit → 😪 · Manual entries still supported
 * History lives in localStorage key: apexedge_journal_v2 (never deleted by instrument changes)
 */
var JOURNAL_KEY = "apexedge_journal_v2";
var journalEntries = [];

try {
  journalEntries = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "[]") || [];
  if (!Array.isArray(journalEntries)) journalEntries = [];
} catch (e) {
  journalEntries = [];
}

function saveJournal() {
  try {
    localStorage.setItem(JOURNAL_KEY, JSON.stringify(journalEntries));
  } catch (e) {}
}

function journalId() {
  return "j_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
}

function fmtJournalTime(ts) {
  try {
    return new Date(ts).toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
  } catch (e) {
    return "—";
  }
}

function ptsMove(dir, entry, exit) {
  if (entry == null || exit == null || isNaN(entry) || isNaN(exit)) return null;
  var raw = Number(exit) - Number(entry);
  return dir === "SELL" ? -raw : raw;
}

/** Auto log once per closed lock (dedupe by symbol+lockedAt+status) */
function autoJournalFromLock(sym, lock) {
  if (!lock || !lock.status) return;
  if (lock.status !== "HIT TP" && lock.status !== "HIT SL") return;
  if (lock.journaled) return;

  var dedupe =
    (sym || "") +
    "|" +
    (lock.lockedAt || "") +
    "|" +
    lock.status +
    "|" +
    (lock.entry || "");
  for (var i = 0; i < journalEntries.length; i++) {
    if (journalEntries[i].dedupe === dedupe) {
      lock.journaled = true;
      return;
    }
  }

  var isTp = lock.status === "HIT TP";
  var emoji = isTp ? "🔥" : "😪";
  var resultLabel = isTp ? "TP HIT " + emoji : "SL HIT " + emoji;
  var exitPx = lock.closePrice != null ? lock.closePrice : isTp ? lock.tp : lock.sl;
  var move = ptsMove(lock.dir, lock.entry, exitPx);
  var moveStr =
    move != null
      ? (move >= 0 ? "+" : "") + Number(move).toFixed(sym === "BTCUSD" ? 1 : 2)
      : "—";

  journalEntries.unshift({
    id: journalId(),
    dedupe: dedupe,
    at: lock.closedAt || Date.now(),
    symbol: sym,
    dir: lock.dir,
    entry: lock.entry,
    exit: exitPx,
    tp: lock.tp,
    sl: lock.sl,
    partial: lock.partial,
    result: isTp ? "TP" : "SL",
    emoji: emoji,
    resultLabel: resultLabel,
    move: move,
    moveStr: moveStr,
    strategy: lock.strategy || "live-momentum",
    reason: lock.reason || "",
    source: "auto",
    note: isTp ? "We killed it " + emoji : "It killed us " + emoji
  });

  lock.journaled = true;
  saveJournal();
  if (typeof saveLocks === "function") {
    try {
      saveLocks();
    } catch (e) {}
  }
  renderJournal();
}

function scanLocksForJournal() {
  if (typeof lockedSignals === "undefined" || !lockedSignals) return;
  Object.keys(lockedSignals).forEach(function (sym) {
    autoJournalFromLock(sym, lockedSignals[sym]);
  });
}

function journalStats() {
  var wins = 0;
  var losses = 0;
  var netMove = 0;
  journalEntries.forEach(function (e) {
    if (e.result === "TP") {
      wins++;
      if (e.move != null) netMove += Math.abs(e.move);
    } else if (e.result === "SL") {
      losses++;
      if (e.move != null) netMove -= Math.abs(e.move);
    } else if (e.resultNum != null) {
      if (e.resultNum >= 0) wins++;
      else losses++;
      netMove += Number(e.resultNum) || 0;
    }
  });
  var total = wins + losses;
  var wr = total ? Math.round((wins / total) * 100) : null;
  return { wins: wins, losses: losses, total: journalEntries.length, wr: wr, netMove: netMove };
}

function renderJournal() {
  scanLocksForJournal();
  // HTML uses #journal-history (not journal-list)
  var list =
    document.getElementById("journal-history") ||
    document.getElementById("journal-list");
  var st = journalStats();

  var elCount = document.getElementById("j-count");
  var elNet = document.getElementById("j-net");
  var elWr = document.getElementById("j-wr");
  var elWins = document.getElementById("j-wins");
  var elLoss = document.getElementById("j-loss");

  if (elCount) elCount.textContent = String(st.total);
  if (elWins) elWins.textContent = String(st.wins) + " 🔥";
  if (elLoss) elLoss.textContent = String(st.losses) + " 😪";
  if (elWr) elWr.textContent = st.wr != null ? st.wr + "%" : "—";
  if (elNet) {
    var n = st.netMove;
    elNet.textContent =
      (n >= 0 ? "+" : "") + n.toFixed(2) + " pts";
    elNet.className =
      "font-semibold mono " + (n > 0 ? "buy" : n < 0 ? "sell" : "");
  }

  if (!list) return;

  if (!journalEntries.length) {
    list.innerHTML =
      '<div class="px-4 py-10 text-center text-muted text-sm">No trades yet.<br/><span class="text-xs">When a locked signal hits TP or SL it logs here automatically. Your history is stored on this device (apexedge_journal_v2).</span></div>';
    return;
  }

  list.innerHTML = journalEntries
    .map(function (e) {
      var badge =
        e.result === "TP"
          ? '<span class="text-base">🔥</span> <span class="buy font-bold text-sm">TP HIT</span>'
          : e.result === "SL"
            ? '<span class="text-base">😪</span> <span class="sell font-bold text-sm">SL HIT</span>'
            : '<span class="text-muted text-sm">MANUAL</span>';
      var dirCls = e.dir === "BUY" ? "buy" : e.dir === "SELL" ? "sell" : "";
      var moveCls =
        e.move != null ? (e.move >= 0 ? "buy" : "sell") : "text-muted";
      var levels =
        e.entry != null
          ? "E " +
            Number(e.entry).toFixed(2) +
            (e.exit != null ? " → " + Number(e.exit).toFixed(2) : "") +
            (e.tp != null ? " · TP " + Number(e.tp).toFixed(2) : "") +
            (e.sl != null ? " · SL " + Number(e.sl).toFixed(2) : "")
          : e.note || "";
      var src =
        e.source === "auto"
          ? "AUTO"
          : e.source === "manual"
            ? "MANUAL"
            : "";
      return (
        '<div class="px-4 py-3 flex gap-3 items-start hover:bg-white/[0.02]">' +
        '<div class="flex-1 min-w-0">' +
        '<div class="flex flex-wrap items-center gap-2 mb-1">' +
        '<span class="font-bold">' +
        (e.symbol || "—") +
        "</span>" +
        '<span class="text-xs font-semibold ' +
        dirCls +
        '">' +
        (e.dir || "") +
        "</span>" +
        '<span class="text-[10px] text-muted uppercase">' +
        src +
        "</span>" +
        "</div>" +
        '<div class="mb-1">' +
        badge +
        (e.moveStr
          ? ' <span class="mono text-xs ' +
            moveCls +
            '">' +
            e.moveStr +
            " pts</span>"
          : "") +
        "</div>" +
        '<div class="text-[11px] text-muted mono truncate">' +
        levels +
        "</div>" +
        (e.note
          ? '<div class="text-xs text-gray-400 mt-1">' + e.note + "</div>"
          : "") +
        '<div class="text-[10px] text-muted mt-1">' +
        fmtJournalTime(e.at) +
        "</div>" +
        "</div>" +
        '<button type="button" data-jid="' +
        e.id +
        '" class="j-del shrink-0 text-[10px] uppercase tracking-wide text-muted border border-border rounded px-2 py-1 hover:border-accent hover:text-accent">Del</button>' +
        "</div>"
      );
    })
    .join("");

  var dels = list.querySelectorAll(".j-del");
  for (var d = 0; d < dels.length; d++) {
    dels[d].addEventListener("click", function (ev) {
      var id = ev.currentTarget.getAttribute("data-jid");
      journalEntries = journalEntries.filter(function (x) {
        return x.id !== id;
      });
      saveJournal();
      renderJournal();
    });
  }
}

function addJournalEntry() {
  var symEl = document.getElementById("j-symbol");
  var dirEl = document.getElementById("j-dir");
  var resEl = document.getElementById("j-result");
  var reasonEl = document.getElementById("j-reason");
  var outcomeEl = document.getElementById("j-outcome");

  var symbol = (symEl && symEl.value.trim()) || "XAUUSD";
  var dir = (dirEl && dirEl.value) || "BUY";
  var resultNum = resEl ? parseFloat(resEl.value) : NaN;
  var reason = (reasonEl && reasonEl.value.trim()) || "";
  var outcome = (outcomeEl && outcomeEl.value) || "TP";

  var isTp = outcome === "TP";
  var emoji = isTp ? "🔥" : "😪";

  journalEntries.unshift({
    id: journalId(),
    at: Date.now(),
    symbol: symbol.toUpperCase(),
    dir: dir,
    result: isTp ? "TP" : "SL",
    emoji: emoji,
    resultLabel: isTp ? "TP HIT " + emoji : "SL HIT " + emoji,
    resultNum: isNaN(resultNum) ? null : resultNum,
    move: isNaN(resultNum) ? null : resultNum,
    moveStr: isNaN(resultNum)
      ? null
      : (resultNum >= 0 ? "+" : "") + resultNum.toFixed(2),
    note: reason || (isTp ? "We killed it " + emoji : "It killed us " + emoji),
    source: "manual",
    strategy: "manual"
  });

  saveJournal();
  if (symEl) symEl.value = "";
  if (resEl) resEl.value = "";
  if (reasonEl) reasonEl.value = "";
  renderJournal();
}

function clearJournalAll() {
  if (!confirm("Clear entire journal?")) return;
  journalEntries = [];
  saveJournal();
  renderJournal();
}

/** Patch lock updater so every TP/SL is journaled */
function installJournalHooks() {
  if (typeof updateLocksFromLive === "function") {
    var orig = updateLocksFromLive;
    updateLocksFromLive = function () {
      orig.apply(this, arguments);
      scanLocksForJournal();
    };
  }
  setInterval(scanLocksForJournal, 15000);
}

document.addEventListener("DOMContentLoaded", function () {
  installJournalHooks();
  renderJournal();

  var addBtn = document.getElementById("btn-journal-add");
  if (addBtn) {
    addBtn.addEventListener("click", addJournalEntry);
  }
  var clearBtn = document.getElementById("btn-journal-clear");
  if (clearBtn) clearBtn.addEventListener("click", clearJournalAll);

  window.renderJournal = renderJournal;
  window.addJournalEntry = addJournalEntry;
});
