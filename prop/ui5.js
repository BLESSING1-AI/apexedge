t id="prop-bal" type="number" step="0.01" class="w-full mt-0.5 bg-black border border-border rounded px-2 py-1.5 text-sm" value="' +
p.currentBalance +
'"/></label>' +
'<label class="text-[10px] text-muted">Equity<input id="prop-eq" type="number" step="0.01" class="w-full mt-0.5 bg-black border border-border rounded px-2 py-1.5 text-sm" value="' +
p.currentEquity +
'"/></label>' +
'<label class="text-[10px] text-muted">Floating P/L<input id="prop-float" type="number" step="0.01" class="w-full mt-0.5 bg-black border border-border rounded px-2 py-1.5 text-sm" value="' +
(p.floatingPnL || 0) +
'"/></label>' +
'<label class="text-[10px] text-muted">Realized today<input id="prop-real" type="number" step="0.01" class="w-full mt-0.5 bg-black border border-border rounded px-2 py-1.5 text-sm" value="' +
(p.realizedToday || 0) +
'"/></label></div>' +
'<button type="button" id="prop-save-marks" class="px-3 py-1.5 text-xs font-semibold bg-accent text-black rounded">Save marks</button>' +
'<p class="text-[10px] text-muted">Update after fills. HWM auto-rises with equity. Firm day uses configured timezone.</p></div>' +
'<div class="panel rounded-lg p-3 space-y-2" id="prop-live-setups">' +
'<div class="text-[10px] uppercase text-accent 