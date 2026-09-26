></div>';
$("pf-save").onclick = function () {
var p2 = profile();
p2.firmName = $("pf-firm").value.trim();
p2.phase = $("pf-phase").value;
var sizeSel = $("pf-size").value;
var size = sizeSel === "custom" ? Number($("pf-size-custom").value) : Number(sizeSel);
if (!(size > 0)) {
alert("Account size required");
return;
}
var first = !p2.configured;
p2.accountSize = size;
if (first) {
p2.startingBalance = size;
p2.currentBalance = size;
p2.currentEquity = size;
p2.highWaterMark = size;
p2.eodHighWaterMark = size;
p2.dayStartBalance = size;
p2.dayStartEquity = size;
p2.dayStartDate = window.ApexPropFirm.firmDayKey($("pf-tz").value || "America/New_York");
}
p2.profitTargetMode = $("pf-pt-mode").value;
p2.profitTargetValue = Number($("pf-pt-val").value);
p2.dailyLossMode = $("pf-dl-mode").value;
p2.dailyLossValue = Number($("pf-dl-val").value);
p2.maxLossMode = $("pf-ml-mode").value;
p2.maxLossValue = Number($("pf-ml-val").value);
p2.drawdownModel = $("pf-dd").value;
p2.minTradingDays = Number($("pf-min-days").value) || 0;
var maxd = $("pf-max-days").value;
p2.maxTradingDays = maxd === "" ? null : Number(maxd);
p2.newsTrading = $("pf-news").value;
p2.newsBlackoutMinutes = Number($("pf-news-min").value) || 15;
p2.weekendHoldin