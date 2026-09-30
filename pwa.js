(function(){
  var parts=["/pwa-p0.js?v=3003","/pwa-p1.js?v=3003","/pwa-p2.js?v=3003","/pwa-p3.js?v=3003"];
  Promise.all(parts.map(function(u){return fetch(u).then(function(r){return r.text();});}))
  .then(function(xs){
    var s=document.createElement("script");
    s.textContent=xs.join("");
    document.head.appendChild(s);
  }).catch(function(e){console.error(e);});
})();
