own(p);
var daily = computeDailyLoss(p);
var equity = money(p.currentEquity);
var profit = money(equity - rules.startingBalance);
var remainingTarget = money(rules.targetEquity - equity);
var progressPct =
rules.targetAmount > 0 ? clamp((profit / rules.targetAmount) * 100, 0, 100) : 0;
if (p.failed || dd.breached) {
return statePack("FAILED", rules, dd, daily, profit, remainingTarget, progressPct, 0);
}
if (p.targetReached || equity >= rules.targetEquity - 0.005) {
return statePack("TARGET_REACHED", rules, dd, daily, profit, remainingTarget, progressPct, 0);
}
if (daily.locked) {
return statePack("LOCKED", rules, dd, daily, profit, remainingTarget, progressPct, 0);
}
if (dd.remaining <= rules.maxLossAllowance * 0.15) {
return statePack("NEAR_MAX_DRAWDOWN", rules, dd, daily, profit, remainingTarget, progressPct, 0);
}
if (daily.remaining <= rules.dailyLossAllowance * 0.2) {
return statePack("NEAR_DAILY_LIMIT", rules, dd, daily, profit, remainingTarget, progressPct, 0.1);
}
if (remainingTarget <= rules.targetAmount * 0.15 && profit > 0) {
return statePack("NEAR_TARGET", rules, dd, daily, profit, remainingTarget, progressPct, 0.25);
}
if (profit < 0 && Math.abs(profit) >