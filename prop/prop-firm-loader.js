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
  async function boot(){
    try {
      var er = await fetch("/prop/engine.zlib.b64?v=2801");
      var ur = await fetch("/prop/ui.zlib.b64?v=2801");
      var ej = await inflate(await er.text());
      var uj = await inflate(await ur.text());
      var s1 = document.createElement("script"); s1.text = ej; document.head.appendChild(s1);
      var s2 = document.createElement("script"); s2.text = uj; document.head.appendChild(s2);
      if (window.ApexPropFirmUI) window.ApexPropFirmUI.refresh();
    } catch (e) {
      console.error("Prop Firm inflate failed", e);
    }
  }
  if (document.readyState==="loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
