/**
 * ApexEdge Trade Journal — auto-records 1st TP / 2nd TP / SL hits
 * Listens to ApexSignalLock events. History: apexedge_journal_v2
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

function dedupeExists(dedupe) {
  for (var i = 0; i < journalEntries.length; i++) {
    if (journalEntries[i].dedupe === dedupe) return true;
  }
  return false;
}

/**
 * Record a lock outcome from ApexSignalLock event
 * payload: { symbol, tf, lock, price, result, label }
 */
function journalFromLockEvent(event, payload) {
  if (!payload || !payload.lock) return;
  var lock = payload.lock;
  var sym = payload.symbol || "XAUUSD";
  var result = payload.result; // TP1 | TP2 | SL
  var label = payload.label || result;
  var price = payload.price;

  var dedupe =
    sym +
    "|" +
    (lock.lockedAt || "") +
    "|" +
    result +
    "|" +
    (lock.entry || "");
  if (dedupeExists(dedupe)) return;

  var isTp = result === "TP1" || result === "TP2" || result === "TP";
  var emoji = isTp ? "🔥" : "😪";
  var resultLabel =
    result === "TP1"
      ? "1st TP hit " + emoji
      : result === "TP2"
        ? "2nd TP hit " + emoji
        : "SL hit " + emoji;

  var exitPx =
    price != null
      ? price
      : result === "TP1"
        ? lock.tp1
        : result === "TP2"
          ? lock.tp2
          : lock.sl;
  var move = ptsMove(lock.bias || lock.dir, lock.entry, exitPx);
  var moveStr =
    move != null
      ? (move >= 0 ? "+" : "") + Number(move).toFixed(sym === "BTCUSD" ? 1 : 2)
      : "—";

  journalEntries.unshift({
    id: journalId(),
    dedupe: dedupe,
    at: lock.closedAt || lock.tp1HitAt || Date.now(),
    symbol: sym,
    dir: lock.bias || lock.dir,
    entry: lock.entry,
    exit: exitPx,
    tp: lock.tp1,
    tp2: lock.tp2,
    sl: lock.sl,
    result: result === "SL" ? "SL" : "TP",
    resultDetail: result,
    emoji: emoji,
    resultLabel: resultLabel,
    move: move,
    moveStr: moveStr,
    strategy: lock.strategy || "price-action",
    source: "auto",
    note:
      result === "TP1"
        ? "1st take profit hit " + emoji
        : result === "TP2"
          ? "2nd take profit hit " + emoji
          : "Stop loss hit " + emoji + " — new setup can form"
  });

  saveJournal();
  renderJournal();

  // Toast-style note on signal card if present
  try {
    var oi = document.getElementById("setup-order-instruction");
    if (oi) {
      oi.textContent = resultLabel + (moveStr && moveStr !== "—" ? " · " + moveStr + " pts" : "");
    }
  } catch (e) {}
}

function installJournalHooks() {
  if (window.ApexSignalLock && typeof window.ApexSignalLock.onEvent === "function") {
    window.ApexSignalLock.onEvent(function (event, payload) {
      if (event === "HIT_TP1" || event === "HIT_TP2" || event === "HIT_SL") {
        journalFromLockEvent(event, payload);
      }
    });
  }
  // Also listen to DOM custom events (backup)
  try {
    document.addEventListener("apexedge-lock", function (ev) {
      var d = ev.detail || {};
      if (d.event === "HIT_TP1" || d.event === "HIT_TP2" || d.event === "HIT_SL") {
        journalFromLockEvent(d.event, d.payload);
      }
    });
  } catch (e2) {}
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
    }
  });
  var total = wins + losses;
  var wr = total ? Math.round((wins / total) * 100) : null;
  return { wins: wins, losses: losses, total: journalEntries.length, wr: wr, netMove: netMove };
}

function renderJournal() {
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
  if (elWins) elWins.textContent = String(st.wins);
  if (elLoss) elLoss.textContent = String(st.losses);
  if (elWr) elWr.textContent = st.wr != null ? st.wr + "%" : "—";
  if (elNet) {
    var n = st.netMove;
    elNet.textContent = (n >= 0 ? "+" : "") + n.toFixed(2);
  }

  if (!list) return;

  if (!journalEntries.length) {
    list.innerHTML =
      '<div style="padding:16px;text-align:center;color:var(--muted);font-size:13px">No closed trades yet.<br/><span style="font-size:11px">When 1st TP or SL is hit on a locked signal, it logs here automatically.</span></div>';
    return;
  }

  list.innerHTML = journalEntries
    .slice(0, 40)
    .map(function (e) {
      var badge =
        e.resultDetail === "TP1"
          ? '<span style="color:var(--buy);font-weight:700">1st TP hit</span>'
          : e.resultDetail === "TP2"
            ? '<span style="color:var(--buy);font-weight:700">2nd TP hit</span>'
            : e.result === "TP"
              ? '<span style="color:var(--buy);font-weight:700">TP hit</span>'
              : '<span style="color:var(--sell);font-weight:700">SL hit</span>';
      var dirCls = e.dir === "BUY" ? "var(--buy)" : e.dir === "SELL" ? "var(--sell)" : "var(--muted)";
      var levels =
        e.entry != null
          ? "E " +
            Number(e.entry).toFixed(2) +
            (e.exit != null ? " → " + Number(e.exit).toFixed(2) : "") +
            (e.sl != null ? " · SL " + Number(e.sl).toFixed(2) : "")
          : "";
      return (
        '<div style="padding:12px 0;border-bottom:1px solid var(--border)">' +
        '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
        '<div><span style="font-weight:700">' +
        (e.symbol || "—") +
        '</span> <span style="color:' +
        dirCls +
        ';font-weight:700;font-size:12px">' +
        (e.dir || "") +
        "</span></div>" +
        badge +
        "</div>" +
        '<div style="font-size:12px;color:var(--muted);margin-top:4px" class="mono">' +
        levels +
        (e.moveStr ? " · " + e.moveStr + " pts" : "") +
        "</div>" +
        (e.note
          ? '<div style="font-size:12px;margin-top:4px">' + e.note + "</div>"
          : "") +
        '<div style="font-size:10px;color:var(--muted);margin-top:4px">' +
        fmtJournalTime(e.at) +
        "</div></div>"
      );
    })
    .join("");
}

function clearJournalAll() {
  if (!confirm("Clear entire journal?")) return;
  journalEntries = [];
  saveJournal();
  renderJournal();
}

function bootJournal() {
  installJournalHooks();
  renderJournal();
  var clearBtn = document.getElementById("btn-journal-clear");
  if (clearBtn) clearBtn.addEventListener("click", clearJournalAll);
  window.renderJournal = renderJournal;
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootJournal);
} else {
  bootJournal();
}
// Re-hook after engines load
setTimeout(installJournalHooks, 500);
setTimeout(installJournalHooks, 2000);
