(function(){
  async function loadJoin(prefix,n){
    var a=[];
    for(var i=0;i<n;i++){
      var r=await fetch("/prop/"+prefix+i+".txt?v=2802");
      a.push(await r.text());
    }
    return a.join("");
  }
  function b64ToBytes(b64){
    var bin=atob(b64),arr=new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    return arr;
  }
  async function inflate(b64){
    var ds=new DecompressionStream("deflate");
    var stream=new Blob([b64ToBytes(b64)]).stream().pipeThrough(ds);
    return new TextDecoder().decode(await new Response(stream).arrayBuffer());
  }
  async function boot(){
    try{
      var ej=await inflate(await loadJoin("eb",3));
      var uj=await inflate(await loadJoin("ub",3));
      var s1=document.createElement("script");s1.text=ej;document.head.appendChild(s1);
      var s2=document.createElement("script");s2.text=uj;document.head.appendChild(s2);
      if(window.ApexPropFirmUI) window.ApexPropFirmUI.refresh();
    }catch(e){console.error("Prop Firm load failed",e);}
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",boot);
  else boot();
})();
