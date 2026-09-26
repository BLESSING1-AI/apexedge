ctualRisk = money(volume * valuePerLotAtSL);
var guard = 0;
while (actualRisk > riskAmount + 0.009 && volume >= specs.minVolume && guard < 10000) {
volume = roundDownToStep(volume - specs.volumeStep, specs.volumeStep);
if (volume < specs.minVolume) {
return {
ok: false,
error: "Cannot size position without exceeding max risk after volume step rounding",
symbol: symbol,
requestedRisk: riskAmount
};
}
actualRisk = money(volume * valuePerLotAtSL);
guard++;
}
var rr = null;
var potentialProfit = null;
if (tpDist != null && slDist > 0) {
rr = money(tpDist / slDist);
var valuePerLotAtTP = global.ApexSymbolSpecs.valuePerLot(symbol, tpDist);
potentialProfit = money(volume * valuePerLotAtTP);
}
return {
ok: true,
symbol: symbol,
direction: direction,
entry: entry,
sl: sl,
tp: tp,
slDistance: slDist,
tpDistance: tpDist,
rr: rr,
requestedRisk: riskAmount,
rawVolume: rawVolume,
volume: volume,
actualRisk: actualRisk,
riskUtilizationPct: riskAmount > 0 ? money((actualRisk / riskAmount) * 100) : 0,
potentialProfit: potentialProfit,
valuePerLotAtSL: money(valuePerLotAtSL),
specs: {
contractSize: specs.contractSize,
tickSize: specs.tickSize,
tickValuePerLot: specs.tickValuePerLot,
mi