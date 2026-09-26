s.ok) {
assert("actualRisk <= requested", pos.actualRisk <= 25.01, String(pos.actualRisk));
assert("rr ~ 2", Math.abs(pos.rr - 2) < 0.05, String(pos.rr));
assert("volume > 0", pos.volume >= 0.01, String(pos.volume));
}
var tight = computePosition({
symbol: "XAUUSD",
direction: "BUY",
entry: 2000,
sl: 1999.99,
tp: 2000.5,
riskAmount: 1
});
if (tight.ok) assert("tight SL risk cap", tight.actualRisk <= 1.01, String(tight.actualRisk));
}
var p = defaultProfile();
p.configured = true;
p.accountSize = 5000;
p.startingBalance = 5000;
p.currentBalance = 5240;
p.currentEquity = 5240;
p.highWaterMark = 5240;
p.profitTargetValue = 10;
p.dailyLossValue = 5;
p.maxLossValue = 10;
p.dayStartDate = firmDayKey(p.timezone);
p.dayStartEquity = 5270;
p.dayStartBalance = 5270;
var snap = computeState(p);
assert("target equity 5500", snap.rules.targetEquity === 5500, String(snap.rules.targetEquity));
assert("profit 240", snap.profit === 240, String(snap.profit));
assert("remaining target 260", snap.remainingTarget === 260, String(snap.remainingTarget));
var daily = computeDailyLoss(p);
assert("daily remaining calc", daily.remaining === money(250 + (5240 - 5270)), String(daily.remaining));
