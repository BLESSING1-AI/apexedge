/**
 * Loads Prop Firm engine + UI from base64 shards
 */
(function () {
  function fetchText(u) {
    return fetch(u).then(function (r) { return r.ok ? r.text() : ""; });
  }
  function loadShards(prefix, n) {
    var urls = [];
    for (var i = 0; i < n; i++) urls.push("/prop/" + prefix + "." + i + ".txt");
    return Promise.all(urls.map(fetchText)).then(function (parts) {
      var b64 = parts.join("");
      if (!b64) throw new Error(prefix + " missing");
      var js = atob(b64);
      var s = document.createElement("script");
      s.text = js;
      document.head.appendChild(s);
    });
  }
  function boot() {
    return loadShards("engine.b64", 4)
      .then(function () { return loadShards("ui.b64", 5); })
      .then(function () {
        if (window.ApexPropFirmUI) window.ApexPropFirmUI.refresh();
      })
      .catch(function (e) { console.error("Prop Firm load failed", e); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
