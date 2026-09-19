var INSTRUMENTS=[
  {symbol:"XAUUSD",name:"Gold"},
  {symbol:"XAUUSD247",name:"Gold 24/7"},
  {symbol:"BTCUSD",name:"Bitcoin 24/7"}
];
var selectedSymbol="XAUUSD";
var liveQuotes={};
var liveProvider="—";
var lockedSignals={};
try{lockedSignals=JSON.parse(localStorage.getItem("apexedge_locked_signals")||"{}")||{};}catch(e){lockedSignals={};}
function saveLocks(){try{localStorage.setItem("apexedge_locked_signals",JSON.stringify(lockedSignals));}catch(e){}}
function isGoldFamily(symbol){return symbol==="XAUUSD"||symbol==="XAUUSD247";}
function plausiblePrice(symbol,price){if(price==null||isNaN(price))return false;if(isGoldFamily(symbol))return price>=1500&&price<=8000;if(symbol==="BTCUSD")return price>=10000&&price<=500000;return true;}
function scrubBadLocks(){var changed=false;Object.keys(lockedSignals).forEach(function(sym){var L=lockedSignals[sym];if(!L||!plausiblePrice(sym,L.entry)){delete lockedSignals[sym];changed=true;}});if(changed)saveLocks();}
scrubBadLocks();
["NAS100","US30","GER30"].forEach(function(s){if(lockedSignals[s]){delete lockedSignals[s];saveLocks();}});
var ALL_EVENTS=[{date:"2026-09-16",time:"08:30",event:"Retail Sales",datetime:"2026-09-16T12:30:00Z",fakeout:"MEDIUM",move:"50-100 pts"},{date:"2026-09-16",time:"14:00",event:"FOMC Rate Decision",datetime:"2026-09-16T18:00:00Z",fakeout:"HIGH",move:"Gold 300+ / Indices 100-200"},{date:"2026-09-16",time:"14:30",event:"FOMC Press Conference",datetime:"2026-09-16T18:30:00Z",fakeout:"HIGH",move:"Volatile continuation"},{date:"2026-09-17",time:"07:00",event:"BoE Rate Decision",datetime:"2026-09-17T11:00:00Z",fakeout:"MEDIUM",move:"60-120 pips GBP"},{date:"2026-09-30",time:"08:30",event:"GDP + PCE",datetime:"2026-09-30T12:30:00Z",fakeout:"MEDIUM",move:"50-120 pts"}];
function $(id){return document.getElementById(id);}
function setText(id,v){var el=$(id);if(el)el.textContent=v;}
function getUpcomingEvents(){var now=Date.now();return ALL_EVENTS.filter(function(e){return new Date(e.datetime).getTime()>now;});}
function getNextEvent(){var u=getUpcomingEvents();return u.length?u[0]:null;}
function isAlwaysOn(symbol){return symbol==="XAUUSD247"||symbol==="BTCUSD";}
function isGoldWeekend(){var d=new Date().getUTCDay();return d===0||d===6;}
function getSession(symbol){if(isAlwaysOn(symbol))return"24/7";var h=new Date().getUTCHours();if(h<7)return"ASIA";if(h<12)return"LONDON";if(h<16)return"LONDON / NY OVERLAP";if(h<21)return"NEW YORK";return"ASIA";}
function minutesToNextEvent(){var n=getNextEvent();if(!n)return null;return(new Date(n.datetime).getTime()-Date.now())/60000;}
function getNextNasOpen(){var now=new Date();var target=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate(),13,30,0));if(now.getTime()>=target.getTime()+45*60000)target=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1,13,30,0));while(target.getUTCDay()===0||target.getUTCDay()===6)target=new Date(target.getTime()+86400000);return target;}
function nasWindowState(){var now=Date.now();var open=getNextNasOpen().getTime();var mins=(open-now)/60000;if(mins>0&&mins<=20)return{status:"OPENING SOON",phase:"pre"};if(mins<=0&&mins>-45)return{status:"ACTIVE - TRADE WINDOW",phase:"live"};if(mins<=-45&&mins>-120)return{status:"POST-OPEN",phase:"post"};return{status:"WAITING",phase:"idle"};}
function liveBias(symbol){var q=liveQuotes[symbol];if(!q||!q.ok||!plausiblePrice(symbol,q.price))return{action:"NO LIVE DATA",detail:(q&&q.error)||"Waiting for valid price…",score:0,price:null,pct:null};var bias=q.bias||"NEUTRAL";var px=Number(q.price);var pct=q.pct!=null?Number(q.pct):null;var pctStr=pct!=null?(pct>=0?"+":"")+pct.toFixed(2)+"%":"";var detail=px.toFixed(2)+"  "+pctStr;var action="WATCH",score=50;if(bias==="BUY"){action="BUY BIAS";score=62;}else if(bias==="SELL"){action="SELL BIAS";score=62;}else if(String(bias).indexOf("BUY")!==-1){action="BUY BIAS (soft)";score=55;}else if(String(bias).indexOf("SELL")!==-1){action="SELL BIAS (soft)";score=55;}else if(pct!=null&&pct<=-0.2){action="SOFT SELL";score=52;}else if(pct!=null&&pct>=0.2){action="SOFT BUY";score=52;}return{action:action,detail:detail,score:score,price:px,pct:pct,bias:bias};}
function computeCommandCenter(symbol){var next=getNextEvent(),mins=minutesToNextEvent(),session=getSession(symbol),day=new Date().getDay(),lb=liveBias(symbol);var eventRisk="LOW",regime="NORMAL",action=lb.action,actionDetail=lb.detail,state=lb.bias||"NEUTRAL",confidence=lb.score||45,why=[];if(next&&mins!=null&&mins<45&&mins>-5){eventRisk=mins<15?"EXTREME":"HIGH";regime="EVENT-DRIVEN";action="WAIT - EVENT";actionDetail=next.event+" in "+Math.max(0,Math.round(mins))+"m. Events tab.";confidence=40;why.push("Event risk.");}else if(next&&mins!=null&&mins<0&&mins>-25){eventRisk="HIGH";regime="EVENT-DRIVEN";action="POST-EVENT";actionDetail="Pullback or reverse after spike.";confidence=55;why.push("Post-event.");}if(day===5&&new Date().getUTCHours()>=17&&!isAlwaysOn(symbol)){regime="TRANSITIONING";action="GAP SETUP - SEE GAP TAB";actionDetail="Analyse Gap.";why.push("Friday gap.");}else if(day===5&&new Date().getUTCHours()>=17&&isAlwaysOn(symbol)){why.push("Friday: 24/7 market still active — gap optional.");}if(!why.length)why.push(lb.detail||"Live momentum.");if(symbol==="XAUUSD247")why.push("XAUUSD247 trades weekends while XAUUSD is closed. Independent price. Monday XAUUSD often syncs toward where 247 went.");else if(symbol==="BTCUSD")why.push("BTC continuous 24/7 when broker is open.");else if(symbol==="XAUUSD"&&isGoldWeekend())why.push("Standard gold closed on weekend — use XAUUSD247 for weekend trading.");why.push("Session: "+session+".");var nm=(INSTRUMENTS.find(function(x){return x.symbol===symbol;})||{}).name||symbol;return{symbol:symbol,name:nm,state:state,regime:regime,session:session,eventRisk:eventRisk,confidence:confidence,score:lb.score?lb.score+"/100":"—",action:action,actionDetail:actionDetail,why:why.join(" "),price:lb.price,pct:lb.pct};}
function showView(name){var views=document.querySelectorAll(".view");for(var i=0;i<views.length;i++)views[i].classList.remove("active");var el=$("view-"+name);if(el)el.classList.add("active");var tabs=document.querySelectorAll(".tab-btn");for(var t=0;t<tabs.length;t++)tabs[t].classList.toggle("active",tabs[t].getAttribute("data-view")===name);if(name==="quotes")refreshPrices();if(name==="gap"&&typeof renderGap==="function")renderGap();}
function renderInstrumentTabs(){var el=$("instrument-tabs");if(!el)return;el.innerHTML=INSTRUMENTS.map(function(ins){var a=ins.symbol===selectedSymbol;return'<button type="button" data-sym="'+ins.symbol+'" class="px-2.5 py-1.5 text-[11px] font-semibold rounded border whitespace-nowrap '+(a?"border-accent bg-accent/10 text-accent":"border-border text-gray-300")+'">'+ins.symbol+"</button>";}).join("");var btns=el.querySelectorAll("button");for(var i=0;i<btns.length;i++)btns[i].addEventListener("click",function(e){selectedSymbol=e.currentTarget.getAttribute("data-sym");renderInstrumentTabs();renderCommandCenter();});}
function renderCommandCenter(){var cc=computeCommandCenter(selectedSymbol);setText("cc-symbol",cc.symbol);var nameLine=cc.name;if(cc.price!=null)nameLine+=" · "+Number(cc.price).toFixed(2);if(cc.pct!=null)nameLine+="  "+(cc.pct>=0?"+":"")+Number(cc.pct).toFixed(2)+"%";setText("cc-name",nameLine);setText("cc-state",cc.state);setText("cc-regime",cc.regime);setText("cc-session",cc.session);setText("cc-event-risk",cc.eventRisk);setText("cc-confidence",cc.confidence+"/100");setText("cc-score",cc.score);setText("cc-action-detail",cc.actionDetail);setText("cc-why",cc.why);var act=$("cc-action");if(act){act.textContent=cc.action;act.className="text-lg font-bold "+(cc.action.indexOf("BUY")!==-1?"buy":cc.action.indexOf("SELL")!==-1?"sell":cc.action.indexOf("WAIT")!==-1||cc.action.indexOf("EVENT")!==-1?"high":"wait");}}
function renderEventMode(){var next=getNextEvent();if(!next){setText("event-title","No upcoming high-impact events");return;}setText("event-title",next.event);setText("event-time",next.date+" · "+next.time+" ET");setText("event-fakeout",next.fakeout);setText("event-move",next.move);var mins=minutesToNextEvent();if(next.fakeout==="HIGH"){var ep=$("event-plan");if(ep)ep.innerHTML='Start with <span class="text-accent">1 position only</span>';setText("event-plan-text","ONE position 30-60s before. Add after confirm.");}else{setText("event-plan","Controlled / full size allowed");setText("event-plan-text","Size up if direction clean.");}if(mins!=null&&mins<0&&mins>-30)setText("event-post","RELEASED — HOLD/partials if match; reverse if fake.");else setText("event-post","After spike: exhaust then pullback or reverse.");var biasEl=$("event-bias");if(biasEl){if(mins!=null&&mins<60&&mins>0)biasEl.textContent="GET READY";else if(mins!=null&&mins<=0&&mins>-30)biasEl.textContent="MANAGE";else biasEl.textContent="PREPARE";}}
function renderNas(){if(!$("nas-status"))return;}
function renderQuotes(){var list=$("quotes-list");if(!list)return;var src="—";list.innerHTML=INSTRUMENTS.map(function(ins){var q=liveQuotes[ins.symbol];if(q&&q.ok&&plausiblePrice(ins.symbol,q.price)){if(q.source)src=q.source;var px=Number(q.price).toFixed(2);var pct=q.pct!=null?Number(q.pct):null;var ch=q.change!=null?Number(q.change):null;var pctStr=pct!=null?(pct>=0?"+":"")+pct.toFixed(2)+"%":"—";var chStr=ch!=null?(ch>=0?"+":"")+ch.toFixed(2):"—";var cls=pct!=null?(pct<0?"sell":pct>0?"buy":"text-muted"):"text-muted";var feedTag=q.source==="bridge"?' <span class="text-[9px] text-accent">LIVE</span>':"";return'<div class="grid grid-cols-12 gap-1 px-3 py-3 items-center"><div class="col-span-4"><div class="font-semibold">'+ins.symbol+feedTag+'</div><div class="text-[10px] text-muted">'+ins.name+'</div></div><div class="col-span-3 text-right mono text-base font-semibold">'+px+'</div><div class="col-span-3 text-right mono text-sm font-semibold '+cls+'">'+pctStr+'</div><div class="col-span-2 text-right mono text-xs '+cls+'">'+chStr+'</div></div>';}var why=(q&&q.error)?String(q.error).slice(0,48):"No valid quote";return'<div class="grid grid-cols-12 gap-1 px-3 py-3"><div class="col-span-4 font-semibold">'+ins.symbol+'</div><div class="col-span-8 text-right text-muted text-xs">'+why+'</div></div>';}).join("");setText("quotes-source","Feed: "+(liveProvider||src||"—")+(liveProvider==="bridge"?" · LIVE bridge (XAUUSD247 independent)":" · XAUUSD247 needs Live Bridge on weekends"));}
function fmtPx(symbol,n){if(n==null||isNaN(n))return"—";return Number(n).toFixed(symbol==="BTCUSD"?1:2);}
function buildLevelsFromPrice(symbol,dir,px){var dist=1.5,tpMult=2.5,partMult=1.2;if(isGoldFamily(symbol)){dist=3.5;tpMult=2.8;partMult=1.3;}else if(symbol==="BTCUSD"){dist=150;tpMult=2.5;partMult=1.2;}var entry=px,sl,tp,partial;if(dir==="BUY"){sl=px-dist;partial=px+dist*partMult;tp=px+dist*tpMult;}else{sl=px+dist;partial=px-dist*partMult;tp=px-dist*tpMult;}return{dir:dir,entry:entry,tp:tp,partial:partial,sl:sl,lockedAt:Date.now(),status:"ACTIVE",strategy:"live-momentum",reason:"Day bias from live % change vs previous close"};}
function clearLock(symbol){delete lockedSignals[symbol];saveLocks();}
function updateLocksFromLive(){scrubBadLocks();INSTRUMENTS.forEach(function(ins){var sym=ins.symbol;var q=liveQuotes[sym];if(!q||!q.ok||q.price==null||!plausiblePrice(sym,q.price))return;var px=Number(q.price);var lock=lockedSignals[sym];if(lock&&lock.status==="ACTIVE"){if(!plausiblePrice(sym,lock.entry)){clearLock(sym);return;}var hit=false;if(lock.dir==="BUY"){if(px>=lock.tp){lock.status="HIT TP";hit=true;}else if(px<=lock.sl){lock.status="HIT SL";hit=true;}}else if(lock.dir==="SELL"){if(px<=lock.tp){lock.status="HIT TP";hit=true;}else if(px>=lock.sl){lock.status="HIT SL";hit=true;}}if(!hit&&lock.lockedAt&&(Date.now()-lock.lockedAt)>4*3600000){lock.status="EXPIRED";}if(lock.status!=="ACTIVE"){lock.closedAt=Date.now();lock.closePrice=px;saveLocks();}return;}if(lock&&(lock.status==="HIT TP"||lock.status==="HIT SL"||lock.status==="EXPIRED")){if(lock.closedAt&&(Date.now()-lock.closedAt)<120000)return;clearLock(sym);}var bias=q.bias||"";var dir=null;if(bias==="BUY"||String(bias).indexOf("BUY")===0)dir="BUY";else if(bias==="SELL"||String(bias).indexOf("SELL")===0)dir="SELL";var pct=q.pct!=null?Number(q.pct):0;if(dir==="BUY"&&pct<0.35)return;if(dir==="SELL"&&pct>-0.35)return;if(!dir)return;lockedSignals[sym]=buildLevelsFromPrice(sym,dir,px);saveLocks();});}
function renderDailySignals(){updateLocksFromLive();var container=$("daily-signals");if(!container)return;container.innerHTML=INSTRUMENTS.map(function(ins){var sym=ins.symbol;var lb=liveBias(sym);var lock=lockedSignals[sym];var livePx=lb.price!=null?fmtPx(sym,lb.price):"—";var pctStr=lb.pct!=null?(lb.pct>=0?"+":"")+Number(lb.pct).toFixed(2)+"%":"";if(lock&&lock.status==="ACTIVE"&&plausiblePrice(sym,lock.entry)){var cls=lock.dir==="BUY"?"buy":"sell";return'<div class="panel rounded-lg p-4 border border-accent/40"><div class="flex justify-between items-start mb-2"><div><div class="font-bold text-lg">'+sym+'</div><div class="text-xs text-muted">'+ins.name+'</div></div><div class="text-right"><div class="text-lg font-bold '+cls+'">'+lock.dir+'</div><div class="text-[10px] text-accent uppercase tracking-wide">ACTIVE · levels locked</div></div></div><p class="text-xs text-muted mb-1">Strategy: <span class="text-gray-300">live momentum</span></p><p class="text-xs text-muted mb-3">Live now: <span class="mono text-gray-300">'+livePx+'</span> '+pctStr+'</p><div class="grid grid-cols-2 gap-2 text-sm mono"><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Entry @</div><div class="font-semibold">'+fmtPx(sym,lock.entry)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">TP @</div><div class="font-semibold buy">'+fmtPx(sym,lock.tp)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">Partial @</div><div class="font-semibold">'+fmtPx(sym,lock.partial)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">SL @</div><div class="font-semibold sell">'+fmtPx(sym,lock.sl)+'</div></div></div></div>';}if(lock&&(lock.status==="HIT TP"||lock.status==="HIT SL"||lock.status==="EXPIRED")){var resCls=lock.status==="HIT TP"?"buy":lock.status==="HIT SL"?"sell":"wait";return'<div class="panel rounded-lg p-4 opacity-90"><div class="flex justify-between"><div class="font-bold text-lg">'+sym+'</div><div class="text-sm font-bold '+resCls+'">'+lock.status+'</div></div></div>';}return'<div class="panel rounded-lg p-4"><div class="flex justify-between items-start mb-1"><div><div class="font-bold text-lg">'+sym+'</div><div class="text-xs text-muted">'+ins.name+'</div></div><div class="text-right"><div class="text-sm font-semibold wait">WATCH</div></div></div><p class="text-sm text-gray-300">Live: <span class="mono">'+livePx+'</span> '+pctStr+'</p></div>';}).join("");}
function renderCalendar(){var body=$("calendar-body");if(!body)return;var upcoming=getUpcomingEvents();if(!upcoming.length){body.innerHTML='<tr><td class="px-4 py-4 text-muted text-center">No upcoming events</td></tr>';return;}body.innerHTML=upcoming.map(function(e){return'<tr><td class="px-4 py-3"><div class="font-medium">'+e.event+'</div><div class="text-xs text-muted mono">'+e.date+' '+e.time+' ET</div></td></tr>';}).join("");}
function updateActionAlert(){var mins=minutesToNextEvent(),day=new Date().getDay();if(mins!=null&&mins<45&&mins>0){setText("action-alert","EVENT SOON");setText("action-detail",getNextEvent().event);}else if(day===5&&new Date().getUTCHours()>=17){setText("action-alert","FRIDAY GAP");setText("action-detail","Analyse Gap");}else{setText("action-alert","Monitoring");setText("action-detail","Live prices · events primary");}}
function updateCountdown(){var next=getNextEvent();if(next){var diff=new Date(next.datetime).getTime()-Date.now();if(diff<=0)setText("countdown","EVENT · POST");else{var h=Math.floor(diff/3600000),m=Math.floor((diff%3600000)/60000);setText("countdown",next.event+" · "+h+"h "+m+"m");}}else setText("countdown","—");}
function updateClock(){setText("live-clock",new Date().toLocaleTimeString("en-GB",{hour12:false})+" SAST");}
function normalizeBridgeSym(sym){
  if(!sym)return sym;
  var s=String(sym).toUpperCase().replace(/\s+/g,"");
  if(s==="XAUUSD247M"||s==="XAUUSD247."||s==="GOLD247")return"XAUUSD247";
  if(s==="XAUUSDM"||s==="XAUUSD."||s==="GOLD")return"XAUUSD";
  if(s==="BTCUSDM"||s==="BTCUSD."||s==="BTC")return"BTCUSD";
  if(s.endsWith("M")&&s.length>1)s=s.slice(0,-1);
  return s;
}
async function applyBridgeTicks(ticks){
  if(!ticks)return false;
  var any=false;
  Object.keys(ticks).forEach(function(raw){
    var sym=normalizeBridgeSym(raw);
    var t=ticks[raw];
    if(!t||t.price==null)return;
    var age=t.age_ms!=null?t.age_ms:null;
    var live=t.status==="LIVE"||(age!=null&&age<15000);
    if(!live)return;
    if(!plausiblePrice(sym,t.price))return;
    var prev=liveQuotes[sym]||{};
    var px=Number(t.price);
    var change=t.change!=null?Number(t.change):(prev.price!=null?px-Number(prev.price):null);
    var pct=t.pct!=null?Number(t.pct):(prev.price!=null&&prev.price?((px-Number(prev.price))/Number(prev.price))*100:null);
    var bias="NEUTRAL";
    if(pct!=null&&pct>=0.15)bias="BUY bias";
    else if(pct!=null&&pct<=-0.15)bias="SELL bias";
    liveQuotes[sym]={ok:true,price:px,prevClose:prev.prevClose!=null?prev.prevClose:prev.price,change:change,pct:pct,bias:bias,feed:"Live Bridge",source:"bridge",status:"LIVE"};
    any=true;
  });
  if(any)liveProvider="bridge";
  return any;
}
async function refreshPrices(){
  try{
    var r=await fetch("/api/price");
    var data=await r.json();
    if(data&&data.quotes){
      Object.keys(data.quotes).forEach(function(sym){
        var q=data.quotes[sym];
        if(!q||!q.ok)return;
        if(!plausiblePrice(sym,q.price))return;
        var cur=liveQuotes[sym];
        if(cur&&cur.source==="bridge"&&cur.status==="LIVE")return;
        liveQuotes[sym]=q;
      });
      if(data.provider&&liveProvider!=="bridge")liveProvider=data.provider;
    }
  }catch(e){}
  var q247=liveQuotes.XAUUSD247;
  if(!q247||!q247.ok||!plausiblePrice("XAUUSD247",q247.price)){
    if(isGoldWeekend()){
      liveQuotes.XAUUSD247={ok:false,error:"Weekend: Live Bridge / MT5 XAUUSD247 (independent)",price:null};
    }
  }
  renderQuotes();renderInstrumentTabs();renderCommandCenter();renderDailySignals();
}
function schedulePricePoll(){setInterval(refreshPrices,15000);}
function calcRisk(){var bal=Number(($("risk-balance")||{}).value)||0,pct=Number(($("risk-pct")||{}).value)||1,entry=Number(($("risk-entry")||{}).value),sl=Number(($("risk-sl")||{}).value),tp=Number(($("risk-tp")||{}).value);var riskAmt=bal*(pct/100);var dist=Math.abs(entry-sl);var reward=Math.abs(tp-entry);setText("out-risk-amt",riskAmt.toFixed(2));setText("out-reward",reward?reward.toFixed(2):"—");setText("out-rr",dist?((reward/dist).toFixed(2)):"—");setText("out-dist",dist?dist.toFixed(2):"—");}
async function callGemini(payload){var r=await fetch("/api/ai",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});var t=await r.text();var d=null;try{d=JSON.parse(t);}catch(e){throw new Error("AI non-JSON");}if(!r.ok)throw new Error((d&&(d.message||d.error))||"AI failed");return(d&&d.reply)||"No reply";}
async function runGeminiEventAnalysis(){var resultEl=$("ai-event-result"),btn=$("btn-ai-event");if(!resultEl)return;resultEl.textContent="Running…";if(btn)btn.disabled=true;try{resultEl.textContent=await callGemini({task:"event_trade",context:{event:(getNextEvent()||{}).event,gold:liveBias("XAUUSD").detail}});}catch(e){resultEl.textContent=e.message;}finally{if(btn)btn.disabled=false;}}
async function runGeminiGap(){var resultEl=$("ai-gap-result"),btn=$("btn-ai-gap");if(!resultEl)return;resultEl.textContent="Running…";if(btn)btn.disabled=true;try{resultEl.textContent=await callGemini({task:"gap_friday",context:{gold:liveBias("XAUUSD").detail,gold247:liveBias("XAUUSD247").detail,btc:liveBias("BTCUSD").detail}});}catch(e){resultEl.textContent=e.message;}finally{if(btn)btn.disabled=false;}}
document.addEventListener("DOMContentLoaded",function(){scrubBadLocks();var tabs=document.querySelectorAll(".tab-btn");for(var i=0;i<tabs.length;i++)tabs[i].addEventListener("click",function(e){showView(e.currentTarget.getAttribute("data-view"));});renderInstrumentTabs();renderCommandCenter();renderEventMode();renderQuotes();renderDailySignals();renderCalendar();if(typeof renderGap==="function")renderGap();updateActionAlert();updateCountdown();updateClock();refreshPrices();schedulePricePoll();setInterval(function(){updateCountdown();updateClock();},1000);setInterval(function(){updateActionAlert();renderCommandCenter();renderEventMode();if(typeof renderGap==="function")renderGap();},30000);if($("btn-ai-event"))$("btn-ai-event").addEventListener("click",runGeminiEventAnalysis);if($("btn-ai-gap"))$("btn-ai-gap").addEventListener("click",runGeminiGap);if($("btn-calc-risk"))$("btn-calc-risk").addEventListener("click",calcRisk);});
