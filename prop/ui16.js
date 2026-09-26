xt-muted">Not a prediction. You place trades manually. Invalidation is your SL.</p></div>';
$("pt-out").innerHTML = html;
};
}
function renderJournal(panel) {
var stats = window.ApexPropFirm.journalStats();
var list = window.ApexPropFirm.loadJournal();
panel.innerHTML =
'<div class="panel rounded-lg p-3 space-y-2">' +
'<div class="text-[10px] uppercase text-accent font-semibold">Prop journal</div>' +
'<div class="grid grid-cols-3 gap-2 text-xs">' +
"<div>Closed: " +
(stats.closed || 0) +
"</div><div>WR: " +
(stats.winRate != null ? stats.winRate + "%" : "—") +
"</div><div>Net: $" +
(stats.netPnL != null ? money(stats.netPnL) : "—") +
"</div></div>" +
(stats.message ? '<p class="text-[10px] text-muted">' + stats.message + "</p>" : "") +
'<div class="grid grid-cols-2 gap-2">' +
select(
"Symbol",
"pj-sym",
"XAUUSD",
[
["XAUUSD", "XAUUSD"],
["BTCUSD", "BTCUSD"]
]
) +
select(
"Dir",
"pj-dir",
"BUY",
[
["BUY", "BUY"],
["SELL", "SELL"]
]
) +
field("Entry", "pj-entry", "", "number") +
field("SL", "pj-sl", "", "number") +
field("TP", "pj-tp", "", "number") +
field("Volume", "pj-vol", "", "number") +
field("Risk $", "pj-risk", "", "number") +
field("Result $", "pj-pnl", "", "number") +
field("Notes", "pj-note", "", "text") +
'</di