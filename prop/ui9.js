s || 15, "number") +
select(
"Weekend holding",
"pf-weekend",
p.weekendHolding,
[
["allowed", "Allowed"],
["forbidden", "Forbidden"]
]
) +
select(
"Overnight holding",
"pf-overnight",
p.overnightHolding,
[
["allowed", "Allowed"],
["forbidden", "Forbidden"]
]
) +
field("Preferred risk % / trade", "pf-risk", p.preferredRiskPct, "number") +
field("Minimum RR", "pf-minrr", p.minRR || 1.5, "number") +
field("Firm timezone (IANA)", "pf-tz", p.timezone || "America/New_York", "text") +
field("Consistency rule notes", "pf-cons", p.consistencyRule || "", "text") +
'<button type="button" id="pf-save" class="w-full py-2 text-sm font-semibold bg-accent text-black rounded">Save & activate</button>' +
'<p class="text-[10px] text-muted">Starting balance initializes from account size. Adjust equity/balance on Dashboard as you trade.</p></div>' +
'<div class="panel rounded-lg p-3 space-y-2">' +
'<div class="text-[10px] uppercase text-accent font-semibold">Broker symbol specs (lot sizing)</div>' +
'<p class="text-[10px] text-muted">Edit to match your broker. Wrong specs = wrong lot size.</p>' +
specsEditor() +
'<button type="button" id="pf-save-specs" class="px-3 py-1.5 text-xs font-semibold bg-accent text-black rounded">Save specs</button