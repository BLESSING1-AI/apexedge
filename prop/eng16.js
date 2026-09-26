);
var end = equity + wins * riskAmt * winR - losses * riskAmt * lossR;
return {
startEquity: money(equity),
riskPct: riskPct,
riskAmount: riskAmt,
wins: wins,
losses: losses,
endEquity: money(end),
delta: money(end - equity),
hypothetical: true
};
}
function dailyPlan(p) {
var snap = computeState(p);
var lines = [];
lines.push("Account state: " + snap.state);
lines.push("Target remaining: $" + snap.remainingTarget);
lines.push("Recommended risk: " + snap.riskRange.label);
lines.push(
"Max planned daily risk: ~" +
money(Math.min(snap.daily.remaining, (snap.currentEquity * snap.riskRange.max * 3) / 100)) +
" (illustrative cap)"
);
lines.push("Instruments: XAUUSD · BTCUSD only");
if (!snap.canTrade) {
lines.push("No new trade recommendations while state is " + snap.state + ".");
} else {
lines.push("Prefer quality setups with RR ≥ " + num(p.minRR, 1.5));
lines.push("Avoid low-RR, news-restricted windows, and forced recovery trades.");
}
return { state: snap.state, lines: lines, snapshot: snap };
}
function behaviorFlags(entries, p) {
entries = (entries || loadJournal()).slice(0, 20);
var flags = [];
var over = entries.filter(function (e) {
return e.riskPct != null && nu