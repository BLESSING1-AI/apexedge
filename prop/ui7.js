";
var score = "—";
if (window.ApexSignalIntel && window.ApexSignalIntel.last && window.ApexSignalIntel.last.setups) {
var s = window.ApexSignalIntel.last.setups.filter(function (x) { return x.symbol === sym; })[0];
if (s) {
status = s.status || "—";
bias = s.bias || "—";
score = s.score != null ? s.score : "—";
}
}
var line =
"<div class=\"border border-border rounded p-2 mb-1\"><div class=\"font-semibold text-sm\">" +
sym +
" · " +
bias +
' <span class="text-muted text-xs">score ' +
score +
"</span></div><div class=\"text-[11px] text-muted\">" +
status +
"</div>";
if (!snap.canTrade) {
line += '<div class="text-[11px] text-red-400">Prop state blocks new recommendations</div>';
}
line += "</div>";
parts.push(line);
});
el.innerHTML =
parts.join("") +
'<p class="text-[10px] text-muted mt-1">Context from Signal Intelligence / entry engines when available. Manual execution only.</p>';
}
function renderSetup(panel) {
var p = profile();
panel.innerHTML =
'<div class="panel rounded-lg p-3 space-y-3">' +
'<div class="text-[10px] uppercase text-accent font-semibold">Account & firm rules</div>' +
field("Firm name (optional)", "pf-firm", p.firmName || "", "text") +
select(
"Phase",
"pf-phase",
p.phase,
[
["evaluation", "Evaluatio