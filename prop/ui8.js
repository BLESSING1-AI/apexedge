n"],
["verification", "Verification"],
["funded", "Funded"]
]
) +
select(
"Account size",
"pf-size",
String(p.accountSize),
[
["5000", "$5,000"],
["10000", "$10,000"],
["25000", "$25,000"],
["50000", "$50,000"],
["100000", "$100,000"],
["custom", "Custom"]
]
) +
field("Custom size", "pf-size-custom", p.accountSize, "number") +
dual("Profit target", "pf-pt-mode", p.profitTargetMode, "pf-pt-val", p.profitTargetValue) +
dual("Daily loss limit", "pf-dl-mode", p.dailyLossMode, "pf-dl-val", p.dailyLossValue) +
dual("Max loss / drawdown", "pf-ml-mode", p.maxLossMode, "pf-ml-val", p.maxLossValue) +
select(
"Drawdown model",
"pf-dd",
p.drawdownModel,
[
["static", "Static"],
["trailing_equity", "Trailing (equity HWM)"],
["trailing_balance", "Trailing (balance HWM)"],
["trailing_eod", "Trailing (EOD HWM)"]
]
) +
field("Min trading days", "pf-min-days", p.minTradingDays || 0, "number") +
field("Max trading days (blank = none)", "pf-max-days", p.maxTradingDays != null ? p.maxTradingDays : "", "number") +
select(
"News trading",
"pf-news",
p.newsTrading,
[
["allowed", "Allowed"],
["restricted", "Restricted (blackout)"],
["forbidden", "Forbidden near high-impact"]
]
) +
field("News blackout minutes", "pf-news-min", p.newsBlackoutMinute