= rules.maxLossAllowance * 0.25) {
return statePack("DRAWDOWN", rules, dd, daily, profit, remainingTarget, progressPct, 0.25);
}
if (profit < 0) {
return statePack("PROTECTION", rules, dd, daily, profit, remainingTarget, progressPct, 0.35);
}
if (profit >= rules.targetAmount * 0.35) {
return statePack("PROFITABLE", rules, dd, daily, profit, remainingTarget, progressPct, num(p.preferredRiskPct, 0.5));
}
if (profit === 0 && num(p.tradingDaysCompleted) === 0) {
return statePack("STARTING", rules, dd, daily, profit, remainingTarget, progressPct, num(p.preferredRiskPct, 0.5));
}
return statePack("HEALTHY", rules, dd, daily, profit, remainingTarget, progressPct, num(p.preferredRiskPct, 0.5));
}
function statePack(state, rules, dd, daily, profit, remainingTarget, progressPct, recRisk) {
var maxRisk = num(rules.preferredRiskPct, 0.5);
var recommended = Math.min(maxRisk, recRisk);
var canTrade = !(
state === "FAILED" ||
state === "LOCKED" ||
state === "TARGET_REACHED" ||
state === "NEAR_MAX_DRAWDOWN"
);
var riskRange = { min: 0, max: 0, label: "NO TRADE" };
if (canTrade) {
if (state === "NEAR_DAILY_LIMIT") riskRange = { min: 0.05, max: 0.1, label: "0.05–0.10%" };
else if (stat