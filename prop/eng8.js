};
}
if (direction === "BUY" && sl >= entry) {
return { ok: false, error: "BUY requires SL below entry", symbol: symbol };
}
if (direction === "SELL" && sl <= entry) {
return { ok: false, error: "SELL requires SL above entry", symbol: symbol };
}
var slDist = Math.abs(entry - sl);
var tpDist = tp != null ? Math.abs(tp - entry) : null;
var valuePerLotAtSL = global.ApexSymbolSpecs.valuePerLot(symbol, slDist);
if (valuePerLotAtSL == null || valuePerLotAtSL <= 0) {
return { ok: false, error: "Cannot derive value per lot from symbol specs", symbol: symbol };
}
if (!(riskAmount > 0)) {
return { ok: false, error: "Risk amount must be positive", symbol: symbol };
}
var rawVolume = riskAmount / valuePerLotAtSL;
var volume = roundDownToStep(rawVolume, specs.volumeStep);
volume = Math.max(0, volume);
if (volume < specs.minVolume) {
return {
ok: false,
error: "Calculated volume below broker minimum (" + specs.minVolume + ")",
symbol: symbol,
requestedRisk: riskAmount,
rawVolume: rawVolume,
minVolume: specs.minVolume,
valuePerLotAtSL: money(valuePerLotAtSL),
slDistance: slDist
};
}
if (volume > specs.maxVolume) {
volume = roundDownToStep(specs.maxVolume, specs.volumeStep);
}
var a