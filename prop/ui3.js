><div class="font-bold ' +
stateColor(snap.state) +
'">' +
snap.state +
"</div></div></div>" +
'<div class="h-2 rounded bg-black/50 overflow-hidden border border-border"><div class="h-full bg-accent" style="width:' +
Math.min(100, progress) +
'%"></div></div>' +
'<div class="text-xs text-muted">Progress to target: <span class="text-white">' +
pct(progress) +
"</span> · Profit remaining: <span class=\"text-white\">$" +
money(snap.remainingTarget) +
"</span></div>" +
'<div class="grid grid-cols-2 gap-2 text-sm">' +
metric("Equity", "$" + money(snap.currentEquity)) +
metric("Profit", (snap.profit >= 0 ? "+" : "") + "$" + money(snap.profit)) +
metric("Daily room", "$" + money(snap.daily.remaining)) +
metric("DD room", "$" + money(snap.drawdown.remaining)) +
"</div>" +
'<div class="grid grid-cols-2 gap-2 text-[11px] text-muted border-t border-border pt-2">' +
'<div>Daily loss used: ' +
pct(snap.daily.usedPct) +
"</div>" +
"<div>DD model: " +
snap.drawdown.model +
"</div>" +
"<div>HWM: $" +
money(snap.drawdown.highWaterMark) +
"</div>" +
"<div>Threshold: $" +
money(snap.drawdown.threshold) +
"</div>" +
"<div>Day start eq: $" +
money(snap.daily.dayStartEquity) +
"</div>" +
"<div>TZ: " +
(p.timezone || "America/New_York") +
"</d