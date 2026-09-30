var INSTRUMENTS=[
  {symbol:"XAUUSD",name:"Gold"},
  {symbol:"BTCUSD",name:"Bitcoin"}
];
var selectedSymbol="XAUUSD";
var liveQuotes={};
var liveProvider="—";
var lockedSignals={};
try{lockedSignals=JSON.parse(localStorage.getItem("ae_locked_signals")||"{}");}catch(e){lockedSignals={};}
var ALL_EVENTS=[];/* filled live by event-trade.js from /api/calendar */

function $(id){return document.getElementById(id);}
function setText(id,t){var el=$(id);if(el)el.textContent=t==null?"":String(t);}
function getUpcomingEvents(){var now=Date.now();return (window.ALL_EVENTS||ALL_EVENTS||[]).filter(function(e){try{return new Date(e.datetime).getTime()>now-30*60000;}catch(err){return false;}});}
function getNextEvent(){var u=getUpcomingEvents();return u.length?u[0]:null;}
function minutesToNextEvent(){var n=getNextEvent();if(!n)return null;return(new Date(n.datetime).getTime()-Date.now())/60000;}
function getSession(symbol){var h=new Date().getUTCHours();if(h>=0&&h<7)return"ASIA";if(h>=7&&h<12)return"LONDON";if(h>=12&&h<17)return"LONDON/NY";if(h>=17&&h<21)return"NEW YORK";return"OFF HOURS";}
function isAlwaysOn(s){return s==="BTCUSD";}
function scrubBadLocks(){try{var k,now=Date.now();for(k in lockedSignals){if(lockedSignals[k]&&lockedSignals[k].until&&lockedSignals[k].until<now)delete lockedSignals[k];}localStorage.setItem("ae_locked_signals",JSON.stringify(lockedSignals));}catch(e){}}
function liveBias(symbol){var q=liveQuotes[symbol];return{action:"MONITOR",score:50,detail:q&&q.ok?"Live":"—"};}
function updateLocksFromLive(){}
function computeCommandCenter(symbol){var next=getNextEvent(),mins=minutesToNextEvent(),session=getSession(symbol),day=new Date().getDay(),lb=liveBias(symbol);var eventRisk="LOW",regime="NORMAL",action=lb.action||"MONITOR",actionDetail=lb.detail||"—",confidence=50,why=[];if(next&&mins!=null&&mins<45&&mins>-5){eventRisk=mins<15?"EXTREME":"HIGH";regime="EVENT-DRIVEN";action="WAIT - EVENT";actionDetail=next.event+" in "+Math.max(0,Math.round(mins))+"m. Events tab.";confidence=40;why.push("Event risk.");}else if(next&&mins!=null&&mins<0&&mins>-25){eventRisk="HIGH";regime="EVENT-DRIVEN";action="POST-EVENT";actionDetail="Manage post-print reaction.";confidence=55;why.push("Post-event.");}if(day===5&&new Date().getUTCHours()>=17&&!isAlwaysOn(symbol)){action="FRIDAY GAP";actionDetail="Analyse gap risk.";}var q=liveQuotes[symbol];return{symbol:symbol,name:(INSTRUMENTS.filter(function(i){return i.symbol===symbol;})[0]||{}).name||symbol,price:q&&q.ok?q.price:null,pct:q&&q.ok?q.changePct:null,session:session,eventRisk:eventRisk,confidence:confidence,score:lb.score||50,action:action,actionDetail:actionDetail,regime:regime,why:why};}
function showView(name){var views=document.querySelectorAll(".view");for(var i=0;i<views.length;i++)views[i].classList.remove("active");var el=$("view-"+name);if(el)el.classList.add("active");var tabs=document.querySelectorAll(".tab-btn");for(var j=0;j<tabs.length;j++)tabs[j].classList.toggle("active",tabs[j].getAttribute("data-view")===name);var bn=document.querySelectorAll(".bottom-nav button");for(var k=0;k<bn.length;k++)bn[k].classList.toggle("active",bn[k].getAttribute("data-view")===name);}
function renderCommandCenter(){var cc=computeCommandCenter(selectedSymbol);setText("cc-symbol",cc.symbol);var nameLine=cc.name;if(cc.price!=null)nameLine+=" · "+Number(cc.price).toFixed(2);if(cc.pct!=null)nameLine+=" ("+(cc.pct>=0?"+":"")+Number(cc.pct).toFixed(2)+"%)";setText("cc-name",nameLine||cc.symbol);setText("cc-session",cc.session);setText("cc-event-risk",cc.eventRisk);setText("cc-confidence",cc.confidence+"%");setText("cc-action",cc.action);setText("cc-action-detail",cc.actionDetail);}
function renderDailySignals(){updateLocksFromLive();var container=$("daily-signals");if(!container)return;}
function renderEventMode(){var next=getNextEvent();if(!next){setText("event-title","No upcoming high-impact events");return;}setText("event-title",next.event);setText("event-time",(next.date||"")+" · "+(next.time||"")+" UTC");setText("event-fakeout",next.fakeout);setText("event-move",next.move);var mins=minutesToNextEvent();var biasEl=$("event-bias");if(biasEl){if(mins!=null&&mins<60&&mins>0)biasEl.textContent="GET READY";else if(mins!=null&&mins<=0&&mins>-30)biasEl.textContent="MANAGE";else biasEl.textContent="PREPARE";}}
function renderQuotes(){}
function renderCalendar(){var body=$("calendar-body");if(!body)return;var upcoming=getUpcomingEvents();if(!upcoming.length){body.innerHTML='<tr><td class="px-4 py-4 text-muted text-center">No upcoming events</td></tr>';return;}body.innerHTML=upcoming.map(function(e){return'<tr><td class="px-4 py-3"><div class="font-medium">'+e.event+'</div><div class="text-xs text-muted mono">'+e.date+' '+e.time+' UTC</div></td></tr>';}).join("");}
function updateActionAlert(){var mins=minutesToNextEvent(),day=new Date().getDay();if(mins!=null&&mins<45&&mins>0&&getNextEvent()){setText("action-alert","EVENT SOON");setText("action-detail",getNextEvent().event);}else if(day===5&&new Date().getUTCHours()>=17){setText("action-alert","FRIDAY GAP");setText("action-detail","Analyse Gap");}else{setText("action-alert","Monitoring");setText("action-detail","Live prices · events primary");}}
function updateCountdown(){var next=getNextEvent();if(next){var diff=new Date(next.datetime).getTime()-Date.now();if(diff<0)setText("countdown","EVENT · POST");else{var h=Math.floor(diff/3600000),m=Math.floor((diff%3600000)/60000);setText("countdown",next.event+" · "+h+"h "+m+"m");}}else setText("countdown","—");}
function calcRisk(){var bal=Number(($("risk-balance")||{}).value)||0,pct=Number(($("risk-pct")||{}).value)||1;var risk=bal*pct/100;setText("risk-out",risk?risk.toFixed(2):"—");}

document.addEventListener("DOMContentLoaded",function(){
  scrubBadLocks();
  var tabs=document.querySelectorAll(".tab-btn");
  for(var i=0;i<tabs.length;i++)tabs[i].addEventListener("click",function(e){showView(e.currentTarget.getAttribute("data-view"));});
  var bn=document.querySelectorAll(".bottom-nav button");
  for(var j=0;j<bn.length;j++)bn[j].addEventListener("click",function(e){showView(e.currentTarget.getAttribute("data-view"));});
  var syms=document.querySelectorAll(".sym-btn[data-sym]");
  for(var s=0;s<syms.length;s++)syms[s].addEventListener("click",function(e){
    selectedSymbol=e.currentTarget.getAttribute("data-sym")||"XAUUSD";
    for(var k=0;k<syms.length;k++)syms[k].classList.toggle("active",syms[k].getAttribute("data-sym")===selectedSymbol);
    renderCommandCenter();
  });
  window.showView=showView;
  renderCommandCenter();renderEventMode();renderDailySignals();renderCalendar();updateActionAlert();updateCountdown();
  setInterval(function(){renderCommandCenter();renderEventMode();updateActionAlert();updateCountdown();},15000);
  if($("btn-calc-risk"))$("btn-calc-risk").addEventListener("click",calcRisk);
});
