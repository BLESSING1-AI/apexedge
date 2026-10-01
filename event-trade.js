(function(){var u=["/event-trade-p0.js?v=3102","/event-trade-p1.js?v=3102","/event-trade-p2.js?v=3102"];
Promise.all(u.map(function(x){return fetch(x).then(function(r){return r.text();});})).then(function(xs){
var s=document.createElement("script");s.textContent=xs.join("");document.head.appendChild(s);
}).catch(function(e){console.error("event-trade load",e);});})();
