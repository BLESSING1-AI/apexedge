(function(){
  async function loadJoin(prefix,n){
    var a=[];
    for(var i=0;i<n;i++){
      var r=await fetch("/prop/"+prefix+i+".js?v=2810");
      a.push(await r.text());
    }
    return a.join("");
  }
  async function boot(){
    try{
      var ej=await loadJoin("eng",20);
      var uj=await loadJoin("ui",20);
      var s1=document.createElement("script");s1.text=ej;document.head.appendChild(s1);
      var s2=document.createElement("script");s2.text=uj;document.head.appendChild(s2);
      if(window.ApexPropFirmUI) window.ApexPropFirmUI.refresh();
    }catch(e){console.error("Prop Firm load failed",e);}
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",boot);
  else boot();
})();
