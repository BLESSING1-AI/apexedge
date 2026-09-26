v><button type="button" id="pj-add" class="px-3 py-1.5 text-xs font-semibold bg-accent text-black rounded">Add entry</button>' +
'<div id="pj-list" class="divide-y divide-border text-xs max-h-80 overflow-auto"></div></div>';
function paintList() {
var rows = window.ApexPropFirm.loadJournal();
$("pj-list").innerHTML = rows.length
? rows
.map(function (e) {
return (
'<div class="py-2"><div class="font-semibold">' +
e.symbol +
" " +
e.direction +
' <span class="text-muted font-normal">' +
(e.createdAt || "").slice(0, 16).replace("T", " ") +
"</span></div><div class=\"text-muted\">R$ " +
money(e.riskAmount) +
" · PnL $" +
money(e.resultPnL) +
" · vol " +
(e.volume || "—") +
"</div>" +
(e.note ? '<div class="text-muted">' + e.note + "</div>" : "") +
"</div>"
);
})
.join("")
: '<p class="text-muted py-2">No prop journal entries yet.</p>';
}
paintList();
$("pj-add").onclick = function () {
var risk = Number($("pj-risk").value);
var pnl = Number($("pj-pnl").value);
var rMult = risk > 0 && !isNaN(pnl) ? Math.round((pnl / risk) * 100) / 100 : null;
window.ApexPropFirm.addJournalEntry({
symbol: $("pj-sym").value,
direction: $("pj-dir").value,
entry: Number($("pj-entry").value),
sl: Number($("pj-sl").value),
tp: $("pj-tp").value ===