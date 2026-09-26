ded-lg p-4 space-y-3">' +
'<p class="text-sm">No prop account configured yet.</p>' +
'<p class="text-xs text-muted">Set firm rules, targets, and risk limits. Calculations are deterministic from your inputs — not market predictions.</p>' +
'<button type="button" id="prop-go-setup" class="px-4 py-2 text-sm font-semibold bg-accent text-black rounded">Configure account</button></div>';
if ($("prop-go-setup"))
$("prop-go-setup").onclick = function () {
document.querySelector('.prop-tab[data-prop-tab="setup"]').click();
};
return;
}
p = window.ApexPropFirm.ensureDayRoll(p);
save(p);
var snap = window.ApexPropFirm.computeState(p);
var plan = window.ApexPropFirm.dailyPlan(p);
var recovery = window.ApexPropFirm.recoveryPlan(p);
var flags = window.ApexPropFirm.behaviorFlags(null, p);
var progress = snap.progressPct;
panel.innerHTML =
'<div class="panel rounded-lg p-3 space-y-3">' +
'<div class="flex justify-between items-start gap-2">' +
'<div><div class="text-[10px] text-muted uppercase">Prop challenge · ' +
(p.phase || "evaluation") +
'</div><div class="text-lg font-bold">$' +
money(snap.startingBalance) +
' → $' +
money(snap.targetEquity) +
'</div></div>' +
'<div class="text-right"><div class="text-[10px] text-muted">STATE</div