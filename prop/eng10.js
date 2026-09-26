nVolume: specs.minVolume,
maxVolume: specs.maxVolume,
volumeStep: specs.volumeStep
}
};
}
function validateTrade(p, trade, market) {
market = market || {};
var snap = computeState(p);
var reasons = [];
var warnings = [];
var checks = [];
function addCheck(name, status, detail) {
checks.push({ name: name, status: status, detail: detail || "" });
if (status === "FAIL") reasons.push(name + ": " + (detail || "fail"));
if (status === "WARN") warnings.push(name + ": " + (detail || "caution"));
}
if (market.dataStatus === "UNAVAILABLE" || market.dataStatus === "STALE") {
addCheck("DATA", "FAIL", market.dataStatus + " — no live setup without fresh prices");
} else {
addCheck("DATA", market.dataStatus === "DELAYED" ? "WARN" : "PASS", market.dataStatus || "OK");
}
if (!snap.canTrade) {
addCheck("ACCOUNT", "FAIL", "State " + snap.state + " — trading not recommended");
} else {
addCheck("ACCOUNT", "PASS", snap.state);
}
var riskPct = num(trade.riskPct, snap.recommendedRiskPct);
var riskAmt = money((num(p.currentEquity) * riskPct) / 100);
if (trade.riskAmount != null && trade.riskAmount !== "") riskAmt = money(trade.riskAmount);
var pos = computePosition({
symbol: trade.symbol,
di