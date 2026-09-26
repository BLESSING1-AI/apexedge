s > 0 ? money(grossWin / grossLoss) : null,
netPnL: money(closed.reduce(function (s, e) { return s + num(e.resultPnL); }, 0)),
avgWinner: wins.length ? money(grossWin / wins.length) : 0,
avgLoser: losses.length ? money(grossLoss / losses.length) : 0
};
}
function recoveryPlan(p) {
var start = num(p.startingBalance);
var equity = num(p.currentEquity);
var dd = money(start - equity);
if (dd <= 0) {
return { inDrawdown: false, recoveryRequired: 0, pctFromEquity: 0 };
}
var pct = equity > 0 ? money((dd / equity) * 100) : null;
var riskPct = num(p.preferredRiskPct, 0.5);
var riskAmt = money((equity * riskPct) / 100);
var winsAt2R = riskAmt > 0 ? Math.ceil(dd / (riskAmt * 2)) : null;
return {
inDrawdown: true,
recoveryRequired: dd,
pctFromEquity: pct,
note: "Do not increase risk to recover. Use configured risk only.",
scenario2RWins: winsAt2R,
riskPerTrade: riskAmt
};
}
function whatIf(p, scenario) {
var equity = num(p.currentEquity);
var riskPct = num(scenario.riskPct, p.preferredRiskPct);
var riskAmt = money((equity * riskPct) / 100);
var wins = num(scenario.wins, 0);
var losses = num(scenario.losses, 0);
var winR = num(scenario.winR, 2);
var lossR = num(scenario.lossR, 1