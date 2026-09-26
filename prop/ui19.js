ass="px-3 py-1.5 text-xs font-semibold border border-border rounded">Run tests</button>' +
'<pre id="pf-test-out" class="text-[10px] text-muted whitespace-pre-wrap max-h-48 overflow-auto"></pre></div>';
$("wi-run").onclick = function () {
var r = window.ApexPropFirm.whatIf(profile(), {
riskPct: Number($("wi-risk").value),
wins: Number($("wi-wins").value),
losses: Number($("wi-losses").value),
winR: 2,
lossR: 1
});
$("wi-out").textContent = JSON.stringify(r, null, 2);
};
$("pf-test").onclick = function () {
var r = window.ApexPropFirm.runSelfTests();
$("pf-test-out").textContent =
"Passed " +
r.passed +
" / failed " +
r.failed +
"\n" +
r.results
.map(function (x) {
return (x.pass ? "✓ " : "✗ ") + x.name + (x.detail ? " (" + x.detail + ")" : "");
})
.join("\n");
};
}
function refresh() {
ensureMount();
var active = document.querySelector(".prop-tab.active");
showTab(active ? active.getAttribute("data-prop-tab") : "dash");
}
function start() {
ensureMount();
var view = $("view-prop");
if (view && view.classList.contains("active")) refresh();
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
window.ApexPropFirmUI = { refresh: refresh, showTab: showTab };
})();
