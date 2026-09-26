turn (
'<label class="block text-[10px] text-muted">' +
label +
'<select id="' +
id +
'" class="w-full mt-0.5 bg-black border border-border rounded px-2 py-1.5 text-sm text-white">' +
opts
.map(function (o) {
return (
'<option value="' +
o[0] +
'"' +
(String(val) === String(o[0]) ? " selected" : "") +
">" +
o[1] +
"</option>"
);
})
.join("") +
"</select></label>"
);
}
function dual(label, modeId, modeVal, valId, val) {
return (
'<div class="grid grid-cols-2 gap-2">' +
select(label + " mode", modeId, modeVal, [
["percent", "Percent"],
["fixed", "Fixed $"]
]) +
field("Value", valId, val, "number") +
"</div>"
);
}
function specsEditor() {
var html = "";
["XAUUSD", "BTCUSD"].forEach(function (sym) {
var s = window.ApexSymbolSpecs.get(sym);
html +=
'<div class="border border-border rounded p-2 mb-2"><div class="text-xs font-semibold mb-1">' +
sym +
"</div><div class=\"grid grid-cols-3 gap-1\">" +
specField(sym, "cs", "Contract", s.contractSize) +
specField(sym, "ts", "Tick size", s.tickSize) +
specField(sym, "tv", "Tick $/lot", s.tickValuePerLot) +
specField(sym, "min", "Min vol", s.minVolume) +
specField(sym, "max", "Max vol", s.maxVolume) +
specField(sym, "step", "Vol step", s.volumeStep) +
"</div></div>";
});
return html;