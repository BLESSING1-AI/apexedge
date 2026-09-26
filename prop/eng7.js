e === "NEAR_TARGET" || state === "PROTECTION")
riskRange = { min: 0.1, max: 0.25, label: "0.10–0.25%" };
else if (state === "DRAWDOWN") riskRange = { min: 0.15, max: 0.25, label: "0.15–0.25%" };
else riskRange = { min: Math.min(0.25, maxRisk), max: maxRisk, label: maxRisk + "%" };
}
return {
state: state,
canTrade: canTrade,
recommendedRiskPct: recommended,
riskRange: riskRange,
rules: rules,
drawdown: dd,
daily: daily,
profit: money(profit),
remainingTarget: money(remainingTarget),
progressPct: money(progressPct),
currentEquity: dd.currentEquity,
startingBalance: rules.startingBalance,
targetEquity: rules.targetEquity
};
}
function computePosition(input) {
var symbol = input.symbol;
var entry = num(input.entry);
var sl = num(input.sl);
var tp = input.tp != null && input.tp !== "" ? num(input.tp) : null;
var riskAmount = money(input.riskAmount);
var direction = (input.direction || "BUY").toUpperCase();
var specs = global.ApexSymbolSpecs && global.ApexSymbolSpecs.get(symbol);
if (!specs) {
return { ok: false, error: "Unknown symbol or specs missing", symbol: symbol };
}
if (!(entry > 0) || !(sl > 0)) {
return { ok: false, error: "Entry and SL required", symbol: symbol 