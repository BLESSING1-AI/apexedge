tAmount: targetAmt,
targetEquity: money(start + targetAmt),
dailyLossAllowance: dailyAmt,
maxLossAllowance: maxLossAmt,
failureLevelStatic: money(start - maxLossAmt),
profitTargetMode: p.profitTargetMode,
profitTargetValue: p.profitTargetValue,
dailyLossMode: p.dailyLossMode,
dailyLossValue: p.dailyLossValue,
maxLossMode: p.maxLossMode,
maxLossValue: p.maxLossValue,
drawdownModel: p.drawdownModel,
minTradingDays: num(p.minTradingDays),
maxTradingDays: p.maxTradingDays != null ? num(p.maxTradingDays) : null,
preferredRiskPct: num(p.preferredRiskPct, 0.5),
minRR: num(p.minRR, 1.5),
newsTrading: p.newsTrading,
newsBlackoutMinutes: num(p.newsBlackoutMinutes, 15),
phase: p.phase
};
}
function computeDrawdown(p) {
var rules = rulesSnapshot(p);
var equity = money(p.currentEquity);
var balance = money(p.currentBalance);
var hwm = money(Math.max(p.highWaterMark || rules.startingBalance, equity, balance));
var eodHwm = money(p.eodHighWaterMark || rules.startingBalance);
var model = p.drawdownModel || "static";
var threshold;
var basis;
if (model === "static" || model === "balance") {
threshold = rules.failureLevelStatic;
basis = "starting_balance";
} else if (model === "trailin