(function () {
function $(id) { return document.getElementById(id); }
function money(n) {
if (n == null || isNaN(Number(n))) return "—";
return Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function pct(n) {
if (n == null || isNaN(Number(n))) return "—";
return Number(n).toFixed(1) + "%";
}
function stateColor(state) {
if (/FAILED|LOCKED|NEAR_MAX/.test(state)) return "text-red-400";
if (/NEAR_|DRAWDOWN|PROTECTION|WAIT/.test(state)) return "text-yellow-400";
if (/TARGET|PROFITABLE|HEALTHY|VALID/.test(state)) return "text-accent";
return "text-muted";
}
function profile() {
return window.ApexPropFirm.loadProfile();
}
function save(p) {
return window.ApexPropFirm.saveProfile(p);
}
function ensureMount() {
var root = $("view-prop");
if (!root) return null;
if (!root.getAttribute("data-ready")) {
root.innerHTML =
'<div class="space-y-3" id="prop-root">' +
'<div class="flex flex-wrap items-center justify-between gap-2">' +
'<div><div class="text-[10px] uppercase tracking-wider text-accent font-semibold">Prop Firm Intelligence</div>' +
'<div class="text-xs text-muted">Survive → protect → quality setups → grow. Not a trade bot.</div></div>' +
'<div class="flex flex-wrap gap-1">' +
'