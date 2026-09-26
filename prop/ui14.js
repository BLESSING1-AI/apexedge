mber") +
'<button type="button" id="pt-run" class="w-full py-2.5 text-sm font-semibold bg-accent text-black rounded">Validate trade</button>' +
'<div id="pt-out" class="text-xs space-y-2"></div></div>';
$("pt-run").onclick = function () {
var riskPct = $("pt-risk").value;
var trade = {
symbol: $("pt-sym").value,
direction: $("pt-dir").value,
entry: $("pt-entry").value,
sl: $("pt-sl").value,
tp: $("pt-tp").value,
riskPct: riskPct === "" ? snap.recommendedRiskPct : Number(riskPct)
};
var newsPhase = "NORMAL";
if (window.ApexSignalIntel && window.ApexSignalIntel.last && window.ApexSignalIntel.last.news)
newsPhase = window.ApexSignalIntel.last.news.phase || "NORMAL";
var setupStatus = "UNKNOWN";
if (window.ApexSignalIntel && window.ApexSignalIntel.last && window.ApexSignalIntel.last.setups) {
var s = window.ApexSignalIntel.last.setups.filter(function (x) {
return x.symbol === trade.symbol;
})[0];
if (s) setupStatus = (s.actionable ? "SIGNAL READY" : s.status) || "UNKNOWN";
}
var market = {
dataStatus: "LIVE",
newsPhase: newsPhase,
setupStatus: setupStatus
};
var res = window.ApexPropFirm.validateTrade(profile(), trade, market);
var badge =
res.finalStatus === "VALID"
? "bg-accent text-black"
: res.finalStatus === "WAIT"
? "b"