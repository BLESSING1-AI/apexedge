WaterMark: 5000,
eodHighWaterMark: 5000,
dayStartBalance: 5000,
dayStartEquity: 5000,
dayStartDate: null,
tradingDaysCompleted: 0,
realizedToday: 0,
floatingPnL: 0,
locked: false,
failed: false,
targetReached: false,
notes: "",
updatedAt: null
};
}
function loadProfile() {
try {
var raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
if (!raw || typeof raw !== "object") return defaultProfile();
return Object.assign(defaultProfile(), raw);
} catch (e) {
return defaultProfile();
}
}
function saveProfile(p) {
p = Object.assign({}, p, { updatedAt: new Date().toISOString() });
try {
localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
} catch (e) {}
return p;
}
function absoluteFromMode(base, mode, value) {
value = num(value);
if (mode === "fixed") return money(value);
return money((num(base) * value) / 100);
}
function rulesSnapshot(p) {
var start = num(p.startingBalance || p.accountSize);
var targetAmt = absoluteFromMode(start, p.profitTargetMode, p.profitTargetValue);
var dailyAmt = absoluteFromMode(start, p.dailyLossMode, p.dailyLossValue);
var maxLossAmt = absoluteFromMode(start, p.maxLossMode, p.maxLossValue);
return {
startingBalance: money(start),
targe