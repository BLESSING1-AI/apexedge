tus.indexOf("CONFIRMED") >= 0 || setupStatus.indexOf("ENTER") >= 0)
addCheck("SETUP", "PASS", setupStatus);
else addCheck("SETUP", "WARN", setupStatus || "No engine status");
if (trade.symbol !== "XAUUSD" && trade.symbol !== "BTCUSD") {
addCheck("INSTRUMENT", "FAIL", "Only XAUUSD and BTCUSD supported");
} else {
addCheck("INSTRUMENT", "PASS", trade.symbol);
}
var fails = checks.filter(function (c) { return c.status === "FAIL"; }).length;
var warns = checks.filter(function (c) { return c.status === "WARN"; }).length;
var finalStatus = fails ? "REJECTED" : warns ? "WAIT" : "VALID";
return {
finalStatus: finalStatus,
checks: checks,
reasons: reasons,
warnings: warnings,
position: pos,
account: snap,
riskPct: riskPct,
riskAmount: riskAmt,
trade: {
symbol: trade.symbol,
direction: (trade.direction || "").toUpperCase(),
entry: num(trade.entry),
sl: num(trade.sl),
tp: trade.tp != null && trade.tp !== "" ? num(trade.tp) : null
}
};
}
function loadJournal() {
try {
var a = JSON.parse(localStorage.getItem(JOURNAL_KEY) || "[]");
return Array.isArray(a) ? a : [];
} catch (e) {
return [];
}
}
function saveJournal(entries) {
try {
localStorage.setItem(JOURNAL_KEY, JSON.stringify(en