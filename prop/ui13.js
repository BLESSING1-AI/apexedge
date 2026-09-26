}
function specField(sym, key, label, val) {
return (
'<label class="text-[9px] text-muted">' +
label +
'<input id="sp-' +
sym +
"-" +
key +
'" type="number" step="any" class="w-full bg-black border border-border rounded px-1 py-1 text-xs" value="' +
val +
'"/></label>'
);
}
function renderChecker(panel) {
var p = profile();
if (!p.configured) {
panel.innerHTML = '<p class="text-sm text-muted p-3">Configure account first.</p>';
return;
}
var snap = window.ApexPropFirm.computeState(p);
panel.innerHTML =
'<div class="panel rounded-lg p-3 space-y-2">' +
'<div class="text-[10px] uppercase text-accent font-semibold">Can I take this trade?</div>' +
'<p class="text-[10px] text-muted">Account state: <span class="' +
stateColor(snap.state) +
'">' +
snap.state +
"</span> · Recommended risk " +
snap.riskRange.label +
"</p>" +
select(
"Instrument",
"pt-sym",
"XAUUSD",
[
["XAUUSD", "XAUUSD"],
["BTCUSD", "BTCUSD"]
]
) +
select(
"Direction",
"pt-dir",
"BUY",
[
["BUY", "BUY"],
["SELL", "SELL"]
]
) +
'<div class="grid grid-cols-3 gap-2">' +
field("Entry", "pt-entry", "", "number") +
field("Stop loss", "pt-sl", "", "number") +
field("Take profit", "pt-tp", "", "number") +
"</div>" +
field("Risk % (blank = recommended)", "pt-risk", "", "nu