m(e.riskPct) > num(p.preferredRiskPct) + 0.05;
});
if (over.length >= 3) {
flags.push({
type: "OVER_RISK",
message: "Several recent trades exceeded your configured risk %. Return to " + p.preferredRiskPct + "% max."
});
}
var lowRR = entries.filter(function (e) {
return e.rr != null && num(e.rr) < num(p.minRR, 1.5);
});
if (lowRR.length >= 3) {
flags.push({
type: "LOW_RR",
message: "Multiple trades below minimum RR " + num(p.minRR, 1.5) + "."
});
}
return flags;
}
function runSelfTests() {
var results = [];
function assert(name, cond, detail) {
results.push({ name: name, pass: !!cond, detail: detail || "" });
}
assert("roundDown 0.019 step 0.01", roundDownToStep(0.019, 0.01) === 0.01, String(roundDownToStep(0.019, 0.01)));
assert("roundDown 0.01 step 0.01", roundDownToStep(0.01, 0.01) === 0.01, String(roundDownToStep(0.01, 0.01)));
if (global.ApexSymbolSpecs) {
global.ApexSymbolSpecs.set("XAUUSD", {
contractSize: 100,
tickSize: 0.01,
tickValuePerLot: 1,
minVolume: 0.01,
maxVolume: 50,
volumeStep: 0.01
});
var pos = computePosition({
symbol: "XAUUSD",
direction: "BUY",
entry: 2000,
sl: 1990,
tp: 2020,
riskAmount: 25
});
assert("pos ok", pos.ok, pos.error || "");
if (po