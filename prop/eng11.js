rection: trade.direction,
entry: trade.entry,
sl: trade.sl,
tp: trade.tp,
riskAmount: riskAmt
});
if (!pos.ok) {
addCheck("POSITION SIZE", "FAIL", pos.error);
} else {
addCheck("POSITION SIZE", "PASS", "Vol " + pos.volume + " · risk $" + pos.actualRisk);
if (pos.actualRisk > riskAmt + 0.01) {
addCheck("RISK CAP", "FAIL", "Actual risk exceeds requested");
} else {
addCheck("RISK CAP", "PASS", "actual ≤ requested");
}
if (riskPct > snap.riskRange.max + 1e-9 && snap.canTrade) {
addCheck("ADAPTIVE RISK", "WARN", "Above recommended challenge risk (" + snap.riskRange.label + ")");
} else {
addCheck("ADAPTIVE RISK", "PASS", snap.riskRange.label);
}
}
var minRR = num(p.minRR, 1.5);
if (pos.ok && pos.rr != null) {
if (pos.rr < minRR) addCheck("RR", "FAIL", "RR " + pos.rr + " < min " + minRR);
else addCheck("RR", "PASS", "RR " + pos.rr);
} else if (trade.tp == null || trade.tp === "") {
addCheck("RR", "WARN", "No TP — RR not defined");
}
if (pos.ok) {
var impactDaily = pos.actualRisk;
if (impactDaily > snap.daily.remaining + 0.01) {
addCheck("DAILY LOSS", "FAIL", "Risk $" + impactDaily + " > remaining daily $" + snap.daily.remaining);
} else {
addCheck("DAILY LOSS", "PASS", "Im