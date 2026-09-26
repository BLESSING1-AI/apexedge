(function(){
  function ensure(){
    var nav=document.querySelector('nav.desktop-nav');
    if(nav && !nav.querySelector('[data-view="prop"]')){
      var b=document.createElement('button');
      b.type='button'; b.setAttribute('data-view','prop');
      b.className='tab-btn shrink-0 px-3 py-2.5 text-muted';
      b.textContent='Prop Firm';
      var j=nav.querySelector('[data-view="journal"]');
      if(j) nav.insertBefore(b,j); else nav.appendChild(b);
      b.addEventListener('click',function(){ if(window.showView) window.showView('prop'); });
    }
    var bn=document.querySelector('nav.bottom-nav');
    if(bn && !bn.querySelector('[data-view="prop"]')){
      var b2=document.createElement('button');
      b2.type='button'; b2.setAttribute('data-view','prop');
      b2.innerHTML='<span class="icon">\u25C8</span>Prop';
      var sig=bn.querySelector('[data-view="signals"]');
      if(sig&&sig.nextSibling) bn.insertBefore(b2,sig.nextSibling); else bn.appendChild(b2);
      b2.addEventListener('click',function(){ if(window.showView) window.showView('prop'); });
    }
    if(!document.getElementById('view-prop')){
      var main=document.querySelector('main');
      if(main){
        var d=document.createElement('div');
        d.id='view-prop'; d.className='view space-y-3';
        main.appendChild(d);
      }
    }
    var orig=window.showView;
    if(typeof orig==='function' && !window._propShowHook){
      window._propShowHook=true;
      window.showView=function(name){
        orig(name);
        if(name==='prop'&&window.ApexPropFirmUI&&typeof window.ApexPropFirmUI.refresh==='function'){
          setTimeout(function(){ window.ApexPropFirmUI.refresh(); },80);
        }
      };
    }
  }
  function loadScript(src){
    return new Promise(function(res,rej){
      var s=document.createElement('script'); s.src=src; s.onload=res; s.onerror=rej;
      document.head.appendChild(s);
    });
  }
  async function boot(){
    ensure();
    try{
      await loadScript('/prop/symbol-specs.js?v=2810');
      await loadScript('/prop/prop-firm-loader.js?v=2810');
    }catch(e){ console.error('Prop inject load failed',e); }
    ensure();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot);
  else boot();
})();
