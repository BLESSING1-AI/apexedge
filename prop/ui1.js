<button type="button" data-prop-tab="dash" class="prop-tab tf-btn active">Dashboard</button>' +
'<button type="button" data-prop-tab="setup" class="prop-tab tf-btn">Account</button>' +
'<button type="button" data-prop-tab="check" class="prop-tab tf-btn">Can I Trade?</button>' +
'<button type="button" data-prop-tab="journal" class="prop-tab tf-btn">Journal</button>' +
'<button type="button" data-prop-tab="tools" class="prop-tab tf-btn">Tools</button>' +
'</div></div>' +
'<div id="prop-panel"></div></div>';
root.setAttribute("data-ready", "1");
root.querySelectorAll(".prop-tab").forEach(function (b) {
b.addEventListener("click", function () {
root.querySelectorAll(".prop-tab").forEach(function (x) {
x.classList.toggle("active", x === b);
});
showTab(b.getAttribute("data-prop-tab"));
});
});
}
return root;
}
function showTab(name) {
var panel = $("prop-panel");
if (!panel || !window.ApexPropFirm) return;
if (name === "setup") renderSetup(panel);
else if (name === "check") renderChecker(panel);
else if (name === "journal") renderJournal(panel);
else if (name === "tools") renderTools(panel);
else renderDash(panel);
}
function renderDash(panel) {
var p = profile();
if (!p.configured) {
panel.innerHTML =
'<div class="panel roun