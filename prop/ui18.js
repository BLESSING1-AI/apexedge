 "" ? null : Number($("pj-tp").value),
volume: Number($("pj-vol").value),
riskAmount: risk,
resultPnL: isNaN(pnl) ? null : pnl,
rMultiple: rMult,
note: $("pj-note").value.trim()
});
if (!isNaN(pnl)) {
var p2 = profile();
p2.currentEquity = Number(p2.currentEquity) + pnl;
p2.currentBalance = Number(p2.currentBalance) + pnl;
p2.realizedToday = Number(p2.realizedToday || 0) + pnl;
p2.highWaterMark = Math.max(Number(p2.highWaterMark) || 0, p2.currentEquity);
save(p2);
}
paintList();
};
}
function renderTools(panel) {
panel.innerHTML =
'<div class="panel rounded-lg p-3 space-y-2">' +
'<div class="text-[10px] uppercase text-accent font-semibold">What-if (hypothetical)</div>' +
field("Risk %", "wi-risk", profile().preferredRiskPct || 0.5, "number") +
field("Wins @ 2R", "wi-wins", 3, "number") +
field("Losses @ 1R", "wi-losses", 2, "number") +
'<button type="button" id="wi-run" class="px-3 py-1.5 text-xs font-semibold bg-accent text-black rounded">Run scenario</button>' +
'<pre id="wi-out" class="text-[11px] text-muted whitespace-pre-wrap"></pre></div>' +
'<div class="panel rounded-lg p-3 space-y-2">' +
'<div class="text-[10px] uppercase text-accent font-semibold">Engine self-tests</div>' +
'<button type="button" id="pf-test" cl