(function(){
  function b64ToBytes(b64){
    var bin = atob(b64);
    var arr = new Uint8Array(bin.length);
    for (var i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    return arr;
  }
  async function inflate(b64){
    var bytes = b64ToBytes(b64);
    var ds = new DecompressionStream("deflate");
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    var ab = await new Response(stream).arrayBuffer();
    return new TextDecoder().decode(ab);
  }
  async function loadParts(prefix, n){
    var parts = [];
    for (var i=0;i<n;i++){
      var r = await fetch("/prop/"+prefix+"."+i+".txt?v=2801");
      parts.push(await r.text());
    }
    return parts.join("");
  }
  async function boot(){
    try {
      var eb = await loadParts("e", 3);
      var ub = await loadParts("u", 3);
      var ej = await inflate(eb);
      var uj = await inflate(ub);
      var s1 = document.createElement("script"); s1.text = ej; document.head.appendChild(s1);
      var s2 = document.createElement("script"); s2.text = uj; document.head.appendChild(s2);
      if (window.ApexPropFirmUI) window.ApexPropFirmUI.refresh();
    } catch (err) {
      console.error("Prop Firm load failed", err);
    }
  }
  if (document.readyState==="loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
