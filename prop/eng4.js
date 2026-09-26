= key;
p.dayStartBalance = money(p.currentBalance);
p.dayStartEquity = money(p.currentEquity);
p.realizedToday = 0;
}
return p;
}
function computeDailyLoss(p) {
p = ensureDayRoll(Object.assign({}, p));
var rules = rulesSnapshot(p);
var equity = money(p.currentEquity);
var dayStart = money(p.dayStartEquity != null ? p.dayStartEquity : p.dayStartBalance);
var realized = money(p.realizedToday);
var floating = money(p.floatingPnL);
var dailyPnL = money(equity - dayStart);
var dailyLoss = money(Math.min(0, dailyPnL));
var remaining = money(rules.dailyLossAllowance + dailyLoss);
var usedPct =
rules.dailyLossAllowance > 0
? money((Math.abs(Math.min(dailyLoss, 0)) / rules.dailyLossAllowance) * 100)
: 0;
var locked = remaining <= 0.005 || !!p.locked;
return {
timezone: p.timezone || "America/New_York",
dayKey: p.dayStartDate,
dayStartEquity: dayStart,
dayStartBalance: money(p.dayStartBalance),
currentEquity: equity,
realizedToday: realized,
floatingPnL: floating,
dailyPnL: dailyPnL,
dailyLoss: dailyLoss,
allowance: rules.dailyLossAllowance,
remaining: remaining,
usedPct: usedPct,
locked: locked
};
}
function computeState(p) {
var rules = rulesSnapshot(p);
var dd = computeDrawd