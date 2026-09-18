var INSTRUMENTS=[{symbol:"XAUUSD",name:"Gold 24/7"},{symbol:"NAS100",name:"Nasdaq 100"},{symbol:"GER30",name:"DAX"},{symbol:"BTCUSD",name:"Bitcoin 24/7"},{symbol:"US30",name:"Dow Jones"}];
var selectedSymbol="XAUUSD";
var liveQuotes={};
var liveProvider="—";
var lockedSignals={};
try{lockedSignals=JSON.parse(localStorage.getItem("apexedge_locked_signals")||"{}")||{};}catch(e){lockedSignals={};}
function saveLocks(){try{localStorage.setItem("apexedge_locked_signals",JSON.stringify(lockedSignals));}catch(e){}}
function plausiblePrice(symbol,price){if(price==null||isNaN(price))return false;if(symbol==="XAUUSD")return price>=1500&&price<=8000;if(symbol==="BTCUSD")return price>=10000&&price<=500000;if(symbol==="NAS100")return price>=8000&&price<=60000;if(symbol==="US30")return price>=15000&&price<=80000;if(symbol==="GER30")return price>=8000&&price<=50000;return true;}
function scrubBadLocks(){var changed=false;Object.keys(lockedSignals).forEach(function(sym){var L=lockedSignals[sym];if(!L||!plausiblePrice(sym,L.entry)){delete lockedSignals[sym];changed=true;}});if(changed)saveLocks();}
scrubBadLocks();
function isAlwaysOn(symbol){return symbol==="XAUUSD"||symbol==="BTCUSD";}
function getSession(symbol){if(isAlwaysOn(symbol))return"24/7";var h=new Date().getUTCHours();if(h<7)return"ASIA";if(h<12)return"LONDON";if(h<16)return"LONDON / NY OVERLAP";if(h<21)return"NEW YORK";return"ASIA";}
function $(id){return document.getElementById(id);}
function setText(id,v){var el=$(id);if(el)el.textContent=v;}
/* Full logic restored from production + 24/7 — load rest */
(function(){
var s=document.createElement("script");
s.src="app-core.js?v=247";
s.onerror=function(){console.error("app-core.js missing");};
document.head.appendChild(s);
})();
