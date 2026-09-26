iv></div></div>" +
'<div class="panel rounded-lg p-3 space-y-2">' +
'<div class="text-[10px] uppercase text-accent font-semibold">Today\'s plan</div>' +
'<ul class="text-xs text-muted space-y-1">' +
plan.lines.map(function (l) { return "<li>• " + l + "</li>"; }).join("") +
"</ul>" +
(!snap.canTrade
? '<p class="text-sm text-red-400 font-semibold">Trading locked / no new recommendations.</p>'
: "") +
"</div>" +
(recovery.inDrawdown
? '<div class="panel rounded-lg p-3 space-y-1"><div class="text-[10px] uppercase text-yellow-400 font-semibold">Recovery math</div>' +
'<p class="text-xs text-muted">Required: $' +
money(recovery.recoveryRequired) +
" (" +
pct(recovery.pctFromEquity) +
" from equity). " +
recovery.note +
"</p></div>"
: "") +
(flags.length
? '<div class="panel rounded-lg p-3 space-y-1"><div class="text-[10px] uppercase text-yellow-400 font-semibold">Risk behavior</div>' +
flags.map(function (f) { return '<p class="text-xs text-muted">⚠️ ' + f.message + "</p>"; }).join("") +
"</div>"
: "") +
'<div class="panel rounded-lg p-3 space-y-2">' +
'<div class="text-[10px] uppercase text-accent font-semibold">Update marks</div>' +
'<div class="grid grid-cols-2 gap-2">' +
'<label class="text-[10px] text-muted">Balance<inpu