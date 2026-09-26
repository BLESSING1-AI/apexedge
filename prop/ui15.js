g-yellow-500/20 text-yellow-400"
: "bg-red-500/20 text-red-400";
var html =
'<div class="rounded border border-border p-3 space-y-2">' +
'<div class="flex justify-between"><span class="font-bold">' +
res.trade.symbol +
" " +
res.trade.direction +
'</span><span class="text-[10px] px-2 py-0.5 rounded ' +
badge +
'">' +
res.finalStatus +
"</span></div>";
if (res.position && res.position.ok) {
html +=
'<div class="grid grid-cols-2 gap-1 mono text-[11px]">' +
"<div>Volume: " +
res.position.volume +
"</div><div>Risk: $" +
money(res.position.actualRisk) +
"</div>" +
"<div>RR: " +
(res.position.rr != null ? res.position.rr : "—") +
"</div><div>Req risk: $" +
money(res.position.requestedRisk) +
"</div></div>";
} else if (res.position) {
html += '<p class="text-red-400">' + (res.position.error || "Position error") + "</p>";
}
html +=
'<div class="space-y-1">' +
res.checks
.map(function (c) {
var col =
c.status === "PASS" ? "text-accent" : c.status === "WARN" ? "text-yellow-400" : "text-red-400";
return (
'<div class="flex gap-2"><span class="' +
col +
' text-[10px] font-bold w-10">' +
c.status +
"</span><span class=\"text-muted\">" +
c.name +
" — " +
c.detail +
"</span></div>"
);
})
.join("") +
"</div>" +
'<p class="text-[10px] te