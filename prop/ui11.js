g = $("pf-weekend").value;
p2.overnightHolding = $("pf-overnight").value;
p2.preferredRiskPct = Number($("pf-risk").value);
p2.minRR = Number($("pf-minrr").value) || 1.5;
p2.timezone = $("pf-tz").value.trim() || "America/New_York";
p2.consistencyRule = $("pf-cons").value.trim();
p2.configured = true;
p2.failed = false;
save(p2);
alert("Prop account saved");
document.querySelector('.prop-tab[data-prop-tab="dash"]').click();
};
$("pf-save-specs").onclick = function () {
["XAUUSD", "BTCUSD"].forEach(function (sym) {
window.ApexSymbolSpecs.set(sym, {
contractSize: Number($("sp-" + sym + "-cs").value),
tickSize: Number($("sp-" + sym + "-ts").value),
tickValuePerLot: Number($("sp-" + sym + "-tv").value),
minVolume: Number($("sp-" + sym + "-min").value),
maxVolume: Number($("sp-" + sym + "-max").value),
volumeStep: Number($("sp-" + sym + "-step").value)
});
});
alert("Symbol specs saved");
};
}
function field(label, id, val, type) {
return (
'<label class="block text-[10px] text-muted">' +
label +
'<input id="' +
id +
'" type="' +
type +
'" class="w-full mt-0.5 bg-black border border-border rounded px-2 py-1.5 text-sm text-white" value="' +
(val != null ? val : "") +
'"/></label>'
);
}
function select(label, id, val, opts) {
re