g_balance") {
threshold = money(hwm - rules.maxLossAllowance);
basis = "trailing_balance_hwm";
} else if (model === "trailing_equity" || model === "equity") {
threshold = money(hwm - rules.maxLossAllowance);
basis = "trailing_equity_hwm";
} else if (model === "trailing_eod") {
threshold = money(eodHwm - rules.maxLossAllowance);
basis = "trailing_eod_hwm";
} else {
threshold = rules.failureLevelStatic;
basis = "static_fallback";
}
var remaining = money(equity - threshold);
var used = money(Math.max(0, (model.indexOf("trailing") >= 0 ? hwm : rules.startingBalance) - equity));
return {
model: model,
basis: basis,
highWaterMark: hwm,
eodHighWaterMark: eodHwm,
threshold: threshold,
currentEquity: equity,
remaining: remaining,
used: used,
allowance: rules.maxLossAllowance,
breached: equity < threshold - 0.005
};
}
function firmDayKey(timezone) {
try {
return new Intl.DateTimeFormat("en-CA", {
timeZone: timezone || "America/New_York",
year: "numeric",
month: "2-digit",
day: "2-digit"
}).format(new Date());
} catch (e) {
return new Date().toISOString().slice(0, 10);
}
}
function ensureDayRoll(p) {
var key = firmDayKey(p.timezone);
if (p.dayStartDate !== key) {
p.dayStartDate 