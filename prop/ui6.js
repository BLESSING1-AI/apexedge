font-semibold">Market context (existing engines)</div>' +
'<p class="text-xs text-muted" id="prop-setup-ctx">Pulling XAUUSD / BTCUSD context…</p></div>';
if ($("prop-save-marks")) {
$("prop-save-marks").onclick = function () {
var p2 = profile();
p2.currentBalance = Number($("prop-bal").value);
p2.currentEquity = Number($("prop-eq").value);
p2.floatingPnL = Number($("prop-float").value);
p2.realizedToday = Number($("prop-real").value);
p2.highWaterMark = Math.max(Number(p2.highWaterMark) || 0, p2.currentEquity, p2.currentBalance);
if (p2.currentEquity >= window.ApexPropFirm.rulesSnapshot(p2).targetEquity) p2.targetReached = true;
var dd = window.ApexPropFirm.computeDrawdown(p2);
if (dd.breached) p2.failed = true;
save(p2);
renderDash(panel);
};
}
fillSetupContext();
}
function metric(label, value) {
return (
'<div class="rounded border border-border p-2"><div class="text-[9px] text-muted uppercase">' +
label +
'</div><div class="font-semibold text-sm mono">' +
value +
"</div></div>"
);
}
function fillSetupContext() {
var el = $("prop-setup-ctx");
if (!el) return;
var p = profile();
var snap = window.ApexPropFirm.computeState(p);
var parts = [];
["XAUUSD", "BTCUSD"].forEach(function (sym) {
var status = "—";
var bias = "—