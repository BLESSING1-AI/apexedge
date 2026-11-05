var INSTRUMENTS=[{symbol:"XAUUSD",name:"Gold"},{symbol:"NAS100",name:"Nasdaq 100"},{symbol:"GER30",name:"DAX"},{symbol:"BTCUSD",name:"Bitcoin"},{symbol:"US30",name:"Dow Jones"}];
var selectedSymbol="XAUUSD";
var liveQuotes={};
var liveProvider="—";
var lockedSignals={};
try{lockedSignals=JSON.parse(localStorage.getItem("apexedge_locked_signals")||"{}")||{};}catch(e){lockedSignals={};}
function saveLocks(){try{localStorage.setItem("apexedge_locked_signals",JSON.stringify(lockedSignals));}catch(e){}}
var ALL_EVENTS=[];
window.ALL_EVENTS=ALL_EVENTS;
function $(id){return document.getElementById(id);}
function setText(id,v){var el=$(id);if(el)el.textContent=v;}
function fmtPx(sym,v){if(v==null||isNaN(v))return"—";var n=Number(v);if(sym==="XAUUSD")return n.toFixed(2);if(sym==="BTCUSD")return n.toFixed(1);return n.toFixed(2);}
function plausiblePrice(symbol,price){if(price==null||isNaN(price))return false;if(symbol==="XAUUSD")return price>=1500&&price<=8000;if(symbol==="BTCUSD")return price>=10000&&price<=500000;if(symbol==="NAS100"||symbol==="US30"||symbol==="GER30")return price>100;return true;}
function isAlwaysOn(symbol){return symbol==="BTCUSD";}
function getSession(symbol){if(isAlwaysOn(symbol))return"24/7";var h=new Date().getUTCHours();if(h<7)return"ASIA";if(h<12)return"LONDON";if(h<16)return"LONDON / NY OVERLAP";if(h<21)return"NEW YORK";return"ASIA";}
function mapCalendarEvent(e){var ts=e.timestamp||(e.time?new Date(e.time).getTime():0);if(!ts||isNaN(ts))return null;var d=new Date(ts);var dateStr=d.toISOString().slice(0,10);var timeStr=d.toISOString().slice(11,16);var imp=String(e.importance||"").toUpperCase();var fakeout="MEDIUM",move="30-80 pts";if(imp==="HIGH"){fakeout="HIGH";move="Gold 150+ / Indices 80-200";}else if(imp==="LOW"){fakeout="LOW";move="20-50 pts";}var name=e.name||e.event||e.title||"Event";var cur=(e.currency||e.country||"").toUpperCase();if(cur&&cur!=="USD"&&name.indexOf(cur)===-1)name=cur+" · "+name;return{date:dateStr,time:timeStr,event:name,datetime:new Date(ts).toISOString(),fakeout:fakeout,move:move,importance:imp||"MEDIUM",actual:e.actual,forecast:e.forecast,previous:e.previous};}
function getUpcomingEvents(){var now=Date.now();return (window.ALL_EVENTS||ALL_EVENTS||[]).filter(function(e){return new Date(e.datetime).getTime()>now-5*60000;});}
function getNextEvent(){var u=getUpcomingEvents();if(!u.length)return null;var high=u.filter(function(e){return e.importance==="HIGH";});return high.length?high[0]:u[0];}
function minutesToNextEvent(){var n=getNextEvent();if(!n)return null;return(new Date(n.datetime).getTime()-Date.now())/60000;}
async function loadCalendar(){try{var r=await fetch("/api/calendar?_="+Date.now());var d=await r.json();if(!d||!d.ok||!Array.isArray(d.events))return;var mapped=d.events.map(mapCalendarEvent).filter(Boolean);ALL_EVENTS=mapped;window.ALL_EVENTS=mapped;renderEventMode();renderCalendar();updateCountdown();updateActionAlert();renderCommandCenter();}catch(e){}}
function liveBias(symbol){var q=liveQuotes[symbol];if(!q||!q.ok||!plausiblePrice(symbol,q.price))return{action:"NO LIVE DATA",detail:(q&&q.error)||"Waiting for valid price…",score:0,price:null,pct:null,bias:"NEUTRAL"};var raw=String(q.bias||"NEUTRAL").toUpperCase();var bias=raw.indexOf("SELL")===0?"SELL":raw.indexOf("BUY")===0?"BUY":"NEUTRAL";var px=Number(q.price);var pct=q.pct!=null?Number(q.pct):null;if(bias==="NEUTRAL"&&pct!=null){if(pct>=0.08)bias="BUY";else if(pct<=-0.08)bias="SELL";}var action="WATCH",score=50;if(bias==="BUY"){action="BUY BIAS";score=62;}else if(bias==="SELL"){action="SELL BIAS";score=62;}return{action:action,detail:px.toFixed(2)+(pct!=null?((pct>=0?" +":" ")+pct.toFixed(2)+"%"):""),score:score,price:px,pct:pct,bias:bias};}
function updateLocksFromLive(){INSTRUMENTS.forEach(function(ins){var sym=ins.symbol;var lb=liveBias(sym);var lock=lockedSignals[sym];if(!lock||lock.status!=="ACTIVE"){if(lb.price!=null&&lb.pct!=null&&Math.abs(lb.pct)>=0.08&&(lb.bias==="BUY"||lb.bias==="SELL")){var dir=lb.bias;var entry=lb.price;var atr=Math.abs(entry)*(Math.abs(lb.pct)/100)*0.6;if(atr<=0)atr=entry*0.0015;var tp,partial,sl;if(dir==="SELL"){tp=entry-atr*1.6;partial=entry-atr*0.7;sl=entry+atr*0.9;}else{tp=entry+atr*1.6;partial=entry+atr*0.7;sl=entry-atr*0.9;}lockedSignals[sym]={dir:dir,entry:entry,tp:tp,partial:partial,sl:sl,status:"ACTIVE",at:Date.now()};saveLocks();}}else if(lock&&lock.status==="ACTIVE"&&lb.price!=null){if(lock.dir==="SELL"&&lb.price<=lock.tp){lock.status="HIT TP";saveLocks();}else if(lock.dir==="SELL"&&lb.price>=lock.sl){lock.status="HIT SL";saveLocks();}else if(lock.dir==="BUY"&&lb.price>=lock.tp){lock.status="HIT TP";saveLocks();}else if(lock.dir==="BUY"&&lb.price<=lock.sl){lock.status="HIT SL";saveLocks();}}});}
function computeCommandCenter(symbol){var next=getNextEvent(),mins=minutesToNextEvent(),session=getSession(symbol),day=new Date().getDay(),nas=nasWindowState(),lb=liveBias(symbol);var eventRisk="LOW",action=lb.action,actionDetail=lb.detail||"—",confidence=lb.score||50;if(next&&mins!=null&&mins<45&&mins>-5){eventRisk=mins<15?"EXTREME":"HIGH";action="WAIT - EVENT";actionDetail=(next.event||"Event")+" in "+Math.max(0,Math.round(mins))+"m. Events tab.";confidence=40;}else if(next&&mins!=null&&mins<0&&mins>-25){eventRisk="HIGH";action="POST-EVENT";actionDetail="Manage post-print reaction.";confidence=55;}if(symbol==="NAS100"&&(nas.phase==="pre"||nas.phase==="live")){eventRisk="HIGH";action=nas.phase==="pre"?"WAIT - 15:30 SOON":"15:30 WINDOW - 1 POS FIRST";actionDetail="15:30 tab. Start 1 position only.";confidence=50;}else if(symbol==="NAS100"&&nas.phase==="post"){action="POST-OPEN PULLBACK/REVERSE";actionDetail="Pullback or reverse after open.";}if(day===5&&new Date().getUTCHours()>=17&&!isAlwaysOn(symbol)){action="FRIDAY GAP";actionDetail="Analyse gap risk.";}return{symbol:symbol,name:(INSTRUMENTS.filter(function(i){return i.symbol===symbol;})[0]||{}).name||symbol,price:lb.price,pct:lb.pct,session:session,eventRisk:eventRisk,confidence:confidence,score:lb.score||50,action:action,actionDetail:actionDetail};}
function showView(name){var views=document.querySelectorAll(".view");for(var i=0;i<views.length;i++)views[i].classList.remove("active");var el=$("view-"+name);if(el)el.classList.add("active");var tabs=document.querySelectorAll(".tab-btn");for(var j=0;j<tabs.length;j++)tabs[j].classList.toggle("active",tabs[j].getAttribute("data-view")===name);if(name==="signals"){setTimeout(function(){initSignalChart();loadChartCandles();},50);}if(name==="scalp"){setPricePoll(1500);renderScalpSymTabs();renderScalp();}else{setPricePoll(2500);}}
function renderCommandCenter(){var cc=computeCommandCenter(selectedSymbol);setText("cc-symbol",cc.symbol);var nameLine=cc.name;if(cc.price!=null)nameLine+=" · "+Number(cc.price).toFixed(2);setText("cc-name",nameLine||cc.symbol);setText("cc-session",cc.session);setText("cc-event-risk",cc.eventRisk);setText("cc-confidence",cc.confidence+"%");setText("cc-action",cc.action);setText("cc-action-detail",cc.actionDetail);}
function renderDailySignals(){updateLocksFromLive();var container=$("daily-signals");if(!container)return;container.innerHTML=INSTRUMENTS.map(function(ins){var sym=ins.symbol;var lb=liveBias(sym);var lock=lockedSignals[sym];var livePx=lb.price!=null?fmtPx(sym,lb.price):"—";var pctStr=lb.pct!=null?(lb.pct>=0?"+":"")+Number(lb.pct).toFixed(2)+"%":"";if(lock&&lock.status==="ACTIVE"&&plausiblePrice(sym,lock.entry)){var cls=lock.dir==="BUY"?"buy":"sell";return'<div class="panel rounded-lg p-4 border border-accent/40"><div class="flex justify-between items-start mb-2"><div><div class="font-bold text-lg">'+sym+'</div><div class="text-xs text-muted">'+ins.name+'</div></div><div class="text-right"><div class="text-lg font-bold '+cls+'">'+lock.dir+'</div><div class="text-[10px] text-accent uppercase tracking-wide">ACTIVE · LEVELS LOCKED</div></div></div><p class="text-xs text-muted mb-1">Strategy: live momentum</p><p class="text-xs text-muted mb-3">Live now: <span class="mono text-gray-300">'+livePx+'</span> '+pctStr+'</p><div class="grid grid-cols-2 gap-2 text-sm mono"><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">ENTRY @</div><div class="font-semibold">'+fmtPx(sym,lock.entry)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">TP @</div><div class="font-semibold buy">'+fmtPx(sym,lock.tp)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">PARTIAL @</div><div class="font-semibold">'+fmtPx(sym,lock.partial)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted uppercase">SL @</div><div class="font-semibold sell">'+fmtPx(sym,lock.sl)+'</div></div></div></div>';}if(lock&&(lock.status==="HIT TP"||lock.status==="HIT SL"||lock.status==="EXPIRED")){var resCls=lock.status==="HIT TP"?"buy":lock.status==="HIT SL"?"sell":"wait";return'<div class="panel rounded-lg p-4 opacity-90"><div class="flex justify-between"><div class="font-bold text-lg">'+sym+'</div><div class="text-sm font-bold '+resCls+'">'+lock.status+'</div></div></div>';}return'<div class="panel rounded-lg p-4"><div class="flex justify-between items-start mb-1"><div><div class="font-bold text-lg">'+sym+'</div><div class="text-xs text-muted">'+ins.name+'</div></div><div class="text-right"><div class="text-sm font-semibold wait">WATCH</div><div class="text-[10px] text-muted">no locked setup</div></div></div><p class="text-sm text-gray-300 mt-1">Live: <span class="mono">'+livePx+'</span> '+pctStr+'</p><p class="text-xs text-muted mt-2">Locks when move ≥ ~0.08% with bias. Levels stay fixed until TP or SL.</p></div>';}).join("");drawSignalLevels();}
function eventTrailPlaybook(ev){
  var name=((ev&&ev.event)||"").toUpperCase();
  var cur=((ev&&(ev.currency||""))||"").toUpperCase();
  var gold1="SELL", gold2="BUY", nas1="SELL", nas2="BUY", btc1="SELL", btc2="BUY", note="Fade first spike · ride second trail after exhaust.";
  if(/NFP|NON-FARM|PAYROLL|CPI|INFLATION|FOMC|INTEREST RATE|FED|RETAIL SALES|GDP|PCE|PPI|JOLTS|ADP|CLAIMS|EMPLOYMENT/.test(name) || cur==="USD"){
    gold1="SELL"; gold2="BUY"; nas1="SELL"; nas2="BUY"; btc1="SELL"; btc2="BUY";
    note="USD high-impact: 1st trail often sells gold/risk · 2nd trail frequently buys the reverse after liquidity grab.";
  }
  if(/UNEMPLOYMENT RATE|JOBLESS|DOVISH|CUT|MISS|WEAKER/.test(name)){
    gold1="BUY"; gold2="BUY"; nas1="BUY"; nas2="BUY"; btc1="BUY"; btc2="BUY";
    note="Soft print bias: 1st and 2nd trails often stay bid on gold.";
  }
  if(/FOMC|FED|INTEREST RATE DECISION|RATE DECISION/.test(name)){
    gold1="SELL"; gold2="BUY"; nas1="BUY"; nas2="SELL"; btc1="SELL"; btc2="BUY";
    note="FOMC: expect violent 1st trail both ways · size small · 2nd trail is the real move after statement.";
  }
  if(/BITCOIN|CRYPTO/.test(name)){ btc1="BUY"; btc2="BUY"; }
  return { gold:{first:gold1,second:gold2}, nas:{first:nas1,second:nas2}, btc:{first:btc1,second:btc2}, note:note };
}
function renderTrailCard(label, first, second){
  function cls(d){return d==="BUY"?"buy":d==="SELL"?"sell":"wait";}
  return '<div class="flex items-center justify-between bg-black/40 rounded px-3 py-2 border border-border">'+'<span class="font-semibold text-sm">'+label+'</span>'+'<span class="text-xs mono">1st <span class="'+cls(first)+' font-bold">'+first+'</span> · 2nd <span class="'+cls(second)+' font-bold">'+second+'</span></span>'+'</div>';
}
function renderEventMode(){
  var next=getNextEvent();
  var trailsEl=$("event-trails");
  var noteEl=$("event-trail-note");
  if(!next){
    setText("event-title","No upcoming high-impact events");
    setText("event-time","—"); setText("event-fakeout","—"); setText("event-move","—");
    setText("event-plan","Stand by"); setText("event-plan-text","No high-impact event in window. Watch live momentum locks.");
    var biasEl=$("event-bias"); if(biasEl)biasEl.textContent="PREPARE";
    if(trailsEl)trailsEl.innerHTML='<div class="text-muted text-xs">No event loaded — trails appear when calendar has a high-impact print.</div>';
    return;
  }
  setText("event-title",next.event||"Event");
  setText("event-time",(next.date||"")+" · "+(next.time||"")+" UTC");
  setText("event-fakeout",next.fakeout||"—"); setText("event-move",next.move||"—");
  var mins=minutesToNextEvent();
  var biasEl=$("event-bias");
  if(biasEl){
    if(mins!=null&&mins<60&&mins>0)biasEl.textContent="GET READY";
    else if(mins!=null&&mins<=0&&mins>-30)biasEl.textContent="MANAGE";
    else biasEl.textContent="PREPARE";
  }
  var pb=eventTrailPlaybook(next);
  if(trailsEl){
    trailsEl.innerHTML=renderTrailCard("XAUUSD · Gold", pb.gold.first, pb.gold.second)+renderTrailCard("NAS100 · Nasdaq", pb.nas.first, pb.nas.second)+renderTrailCard("BTCUSD · Bitcoin", pb.btc.first, pb.btc.second);
  }
  if(noteEl)noteEl.textContent=pb.note;
  setText("event-plan", "Gold 1st "+pb.gold.first+" · 2nd "+pb.gold.second);
  setText("event-plan-text", pb.note+" Entry window 30–60s prior. Do not chase first spike — wait for 2nd trail confirmation.");
  setText("event-post", "After spike: if 1st trail exhausts, look for 2nd trail ("+pb.gold.second+" on gold). Manage risk — size small into print.");
}
function renderQuotes(){var root=$("quotes-root");if(!root)return;root.innerHTML=INSTRUMENTS.map(function(ins){var lb=liveBias(ins.symbol);var px=lb.price!=null?fmtPx(ins.symbol,lb.price):"—";var pct=lb.pct!=null?(lb.pct>=0?"+":"")+lb.pct.toFixed(2)+"%":"";return'<div class="flex justify-between border-b border-border py-2"><div><div class="font-semibold">'+ins.symbol+'</div><div class="text-xs text-muted">'+ins.name+'</div></div><div class="text-right mono"><div>'+px+'</div><div class="text-xs '+(lb.pct!=null&&lb.pct>=0?"buy":"sell")+'">'+pct+'</div></div></div>';}).join("");}
function renderCalendar(){var body=$("calendar-body");if(!body)return;var upcoming=getUpcomingEvents().slice(0,20);if(!upcoming.length){body.innerHTML='<tr><td class="px-4 py-4 text-muted text-center">Loading calendar…</td></tr>';return;}body.innerHTML=upcoming.map(function(e){var imp=e.importance||"";var badge=imp==="HIGH"?'<span class="text-accent font-semibold">HIGH</span>':imp==="MEDIUM"?'<span class="text-amber-400">MED</span>':'<span class="text-muted">LOW</span>';return'<tr class="border-t border-border"><td class="px-4 py-3"><div class="flex justify-between gap-2"><div><div class="font-medium">'+e.event+'</div><div class="text-xs text-muted mono">'+(e.date||"")+' '+(e.time||"")+' UTC</div></div><div class="text-right text-xs">'+badge+'<div class="text-muted mt-0.5">'+(e.fakeout||"")+'</div></div></div></td></tr>';}).join("");}
function getNextNasOpen(){var now=new Date();var target=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate(),13,30,0));if(now.getTime()>=target.getTime()+45*60000)target=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1,13,30,0));while(target.getUTCDay()===0||target.getUTCDay()===6)target=new Date(target.getTime()+86400000);return target;}
function nasWindowState(){var now=Date.now();var open=getNextNasOpen().getTime();var mins=(open-now)/60000;if(mins>0&&mins<=20)return{status:"OPENING SOON",phase:"pre"};if(mins<=0&&mins>-45)return{status:"ACTIVE - TRADE WINDOW",phase:"live"};if(mins<=-45&&mins>-120)return{status:"POST-OPEN",phase:"post"};return{status:mins>0?("T-"+Math.round(mins)+"m"):"CLOSED",phase:"idle"};}
function renderNas(){var st=nasWindowState();setText("nas-window",st.status||"—");var lb=liveBias("NAS100");setText("nas-live-bias",lb.price!=null?(fmtPx("NAS100",lb.price)+" · "+lb.bias):"No live NAS quote");setText("nas-plan",lb.action||"—");}
function updateActionAlert(){var mins=minutesToNextEvent(),day=new Date().getDay(),nas=nasWindowState();if(nas.phase==="pre"||nas.phase==="live"){setText("action-alert","15:30 NAS");setText("action-detail",nas.status);}else if(mins!=null&&mins<45&&mins>0&&getNextEvent()){setText("action-alert","EVENT SOON");setText("action-detail",getNextEvent().event);}else if(day===5&&new Date().getUTCHours()>=17){setText("action-alert","FRIDAY GAP");setText("action-detail","Analyse Gap");}else{setText("action-alert","Monitoring");setText("action-detail","Live prices · events primary");}}
function updateCountdown(){var next=getNextEvent(),nas=nasWindowState();if(nas.phase==="pre"||nas.phase==="live")setText("countdown","NAS 15:30 · "+nas.status);else if(next){var diff=new Date(next.datetime).getTime()-Date.now();if(diff<=0){setText("countdown","EVENT · POST");renderEventMode();}else{var h=Math.floor(diff/3600000),m=Math.floor((diff%3600000)/60000);setText("countdown",next.event.slice(0,28)+" · "+h+"h "+m+"m");}}else setText("countdown","—");}
function updateClock(){var el=$("live-clock");if(el)el.textContent=new Date().toLocaleTimeString("en-ZA",{timeZone:"Africa/Johannesburg"})+" SAST";}
function renderInstrumentTabs(){var root=$("instrument-tabs");if(!root)return;root.innerHTML=INSTRUMENTS.map(function(ins){var active=ins.symbol===selectedSymbol?"border-accent text-accent":"border-border text-muted";return'<button type="button" data-sym="'+ins.symbol+'" class="px-3 py-1.5 text-xs border rounded '+active+'">'+ins.symbol+'</button>';}).join("");root.querySelectorAll("button").forEach(function(b){b.addEventListener("click",function(){selectedSymbol=b.getAttribute("data-sym");renderInstrumentTabs();renderCommandCenter();});});}
async function refreshPrices(){try{var r=await fetch("/api/price?_="+Date.now());var d=await r.json();if(d&&d.quotes){liveQuotes=d.quotes;liveProvider=d.provider||"—";updateLocksFromLive();renderDailySignals();renderQuotes();renderCommandCenter();renderNas();updateActionAlert();updateChartLastPrice();renderScalp();}}catch(e){}}
var chartState={chart:null,series:null,lines:[],symbol:"XAUUSD",tf:"H1",candles:[]};
function clearChartLines(){if(!chartState.series)return;(chartState.lines||[]).forEach(function(pl){try{chartState.series.removePriceLine(pl);}catch(e){}});chartState.lines=[];}
function drawSignalLevels(){clearChartLines();if(!chartState.series)return;var sym=chartState.symbol;var lock=lockedSignals[sym];var legend=$("chart-level-legend");if(!lock||lock.status!=="ACTIVE"||!plausiblePrice(sym,lock.entry)){if(legend)legend.textContent="No active lock on "+sym+" — watching structure";return;}var entry=Number(lock.entry),tp=Number(lock.tp),sl=Number(lock.sl),partial=Number(lock.partial);var retest=isFinite(partial)?(entry+partial)/2:(lock.dir==="SELL"?entry+(sl-entry)*0.25:entry-(entry-sl)*0.25);function addLine(price,color,title){if(price==null||!isFinite(price))return;chartState.lines.push(chartState.series.createPriceLine({price:price,color:color,lineWidth:2,lineStyle:0,axisLabelVisible:true,title:title}));}addLine(entry,"#38bdf8","ENTRY");addLine(retest,"#f59e0b","RETEST");if(isFinite(partial))addLine(partial,"#86efac","PARTIAL");addLine(tp,"#22c55e","TP");addLine(sl,"#ef4444","SL");if(legend)legend.textContent=sym+" "+lock.dir+" · ENTRY "+fmtPx(sym,entry)+" · RETEST "+fmtPx(sym,retest)+" · TP "+fmtPx(sym,tp)+" · SL "+fmtPx(sym,sl);}
function initSignalChart(){var el=$("signal-chart");if(!el||typeof LightweightCharts==="undefined")return;if(chartState.chart){try{chartState.chart.applyOptions({width:el.clientWidth||320});}catch(e){}return;}chartState.chart=LightweightCharts.createChart(el,{layout:{background:{type:"solid",color:"#0c0c0e"},textColor:"#8b9aab"},grid:{vertLines:{color:"#1a1a1e"},horzLines:{color:"#1a1a1e"}},rightPriceScale:{borderColor:"#1a1a1e"},timeScale:{borderColor:"#1a1a1e",timeVisible:true,secondsVisible:false},crosshair:{mode:0},width:el.clientWidth||el.offsetWidth||320,height:el.clientHeight||280});chartState.series=chartState.chart.addCandlestickSeries({upColor:"#22c55e",downColor:"#ef4444",borderVisible:false,wickUpColor:"#22c55e",wickDownColor:"#ef4444"});}
async function loadChartCandles(){initSignalChart();if(!chartState.series)return;try{var r=await fetch("/api/ohlc?symbol="+encodeURIComponent(chartState.symbol)+"&tf="+encodeURIComponent(chartState.tf)+"&_="+Date.now());var d=await r.json();if(!d||!d.ok||!d.candles||!d.candles.length)return;chartState.candles=d.candles;chartState.series.setData(d.candles.map(function(c){return{time:c.time,open:c.open,high:c.high,low:c.low,close:c.close};}));chartState.chart.timeScale().fitContent();drawSignalLevels();}catch(e){}}
function updateChartLastPrice(){if(!chartState.series||!chartState.candles.length)return;var q=liveQuotes[chartState.symbol];if(!q||!q.ok||!plausiblePrice(chartState.symbol,q.price))return;var price=Number(q.price);var gran={M15:900,H1:3600}[chartState.tf]||3600;var bucket=Math.floor(Date.now()/1000/gran)*gran;var last=chartState.candles[chartState.candles.length-1];if(last.time===bucket){last.close=price;last.high=Math.max(last.high,price);last.low=Math.min(last.low,price);chartState.series.update({time:last.time,open:last.open,high:last.high,low:last.low,close:last.close});}else if(bucket>last.time){var bar={time:bucket,open:price,high:price,low:price,close:price};chartState.candles.push(bar);chartState.series.update(bar);}drawSignalLevels();}
function renderChartSymTabs(){var root=$("chart-sym-tabs");if(!root)return;root.innerHTML=INSTRUMENTS.map(function(ins){var active=ins.symbol===chartState.symbol?"border-accent text-accent":"border-border text-muted";return'<button type="button" data-csym="'+ins.symbol+'" class="px-2 py-1 text-[10px] border rounded '+active+'">'+ins.symbol+'</button>';}).join("");root.querySelectorAll("button").forEach(function(b){b.addEventListener("click",function(){chartState.symbol=b.getAttribute("data-csym");renderChartSymTabs();loadChartCandles();});});}
function wireChartControls(){document.querySelectorAll(".chart-tf").forEach(function(btn){btn.addEventListener("click",function(){chartState.tf=btn.getAttribute("data-tf")||"H1";document.querySelectorAll(".chart-tf").forEach(function(x){var on=x.getAttribute("data-tf")===chartState.tf;x.classList.toggle("border-accent",on);x.classList.toggle("text-accent",on);x.classList.toggle("border-border",!on);x.classList.toggle("text-muted",!on);});loadChartCandles();});});}
function calcRisk(){var bal=Number((($("risk-balance")||{}).value))||0,pct=Number((($("risk-pct")||{}).value))||1;setText("risk-out",bal?("R "+(bal*pct/100).toFixed(2)):"—");}
async function callGemini(payload){var r=await fetch("/api/ai",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});var t=await r.text();var d=null;try{d=JSON.parse(t);}catch(e){throw new Error("AI non-JSON");}if(!r.ok)throw new Error((d&&(d.message||d.error))||"AI failed");return(d&&d.reply)||"No reply";}
async function runGeminiEventAnalysis(){var resultEl=$("ai-event-result"),btn=$("btn-ai-event"),next=getNextEvent();if(!resultEl)return;if(!next){resultEl.textContent="No upcoming event loaded yet.";return;}resultEl.textContent="Running…";if(btn)btn.disabled=true;try{resultEl.textContent=await callGemini({task:"event_playbook",context:{event:next.event,time:(next.date||"")+" "+(next.time||"")+" UTC",fakeout:next.fakeout,gold:liveBias("XAUUSD").detail}});}catch(e){resultEl.textContent=e.message;}finally{if(btn)btn.disabled=false;}}
async function runGeminiNas(){var resultEl=$("ai-nas-result"),btn=$("btn-ai-nas");if(!resultEl)return;resultEl.textContent="Running…";if(btn)btn.disabled=true;try{resultEl.textContent=await callGemini({task:"nas_open",context:{live:liveBias("NAS100").detail,phase:nasWindowState().phase}});}catch(e){resultEl.textContent=e.message;}finally{if(btn)btn.disabled=false;}}
async function runGeminiGap(){var resultEl=$("ai-gap-result"),btn=$("btn-ai-gap");if(!resultEl)return;resultEl.textContent="Running…";if(btn)btn.disabled=true;try{resultEl.textContent=await callGemini({task:"gap_friday",context:{gold:liveBias("XAUUSD").detail,nas:liveBias("NAS100").detail,us30:liveBias("US30").detail}});}catch(e){resultEl.textContent=e.message;}finally{if(btn)btn.disabled=false;}}
function addJournalEntry(){try{var list=JSON.parse(localStorage.getItem("apexedge_journal")||"[]");list.unshift({sym:(($("j-sym")||{}).value)||"",dir:(($("j-dir")||{}).value)||"",entry:(($("j-entry")||{}).value)||"",result:(($("j-result")||{}).value)||"",at:Date.now()});localStorage.setItem("apexedge_journal",JSON.stringify(list.slice(0,50)));renderJournal();}catch(e){}}
function renderJournal(){var root=$("journal-list");if(!root)return;var list=[];try{list=JSON.parse(localStorage.getItem("apexedge_journal")||"[]");}catch(e){}root.innerHTML=list.length?list.map(function(j){return'<div class="border border-border rounded p-2">'+j.sym+' '+j.dir+' @ '+j.entry+' → '+j.result+'</div>';}).join(""):"No entries yet";}
var scalpSymbol="XAUUSD";
function renderScalp(){
  var lb=liveBias(scalpSymbol);
  var px=lb.price!=null?fmtPx(scalpSymbol,lb.price):"—";
  var pct=lb.pct!=null?(lb.pct>=0?"+":"")+Number(lb.pct).toFixed(3)+"%":"—";
  setText("scalp-price",px);
  var pctEl=$("scalp-pct");
  if(pctEl){pctEl.textContent=pct;pctEl.className="font-bold mono "+(lb.pct!=null&&lb.pct>=0?"buy":"sell");}
  setText("scalp-bias",lb.action||"WATCH");
  setText("scalp-tick",new Date().toLocaleTimeString("en-ZA",{timeZone:"Africa/Johannesburg",hour:"2-digit",minute:"2-digit",second:"2-digit"}));
  var root=$("scalp-levels");
  if(!root)return;
  if(lb.price==null||lb.bias==="NEUTRAL"||Math.abs(lb.pct||0)<0.03){
    root.innerHTML='<div class="panel rounded-lg p-3 text-sm text-muted">Watching — no clear scalp yet (need ≥ ~0.03% with bias).</div>';
    return;
  }
  var dir=lb.bias;
  var entry=lb.price;
  var atr=Math.abs(entry)*0.0004;
  if(atr<=0)atr=entry*0.0003;
  var tp,sl,partial;
  if(dir==="SELL"){tp=entry-atr*1.2;partial=entry-atr*0.5;sl=entry+atr*0.6;}
  else{tp=entry+atr*1.2;partial=entry+atr*0.5;sl=entry-atr*0.6;}
  var cls=dir==="BUY"?"buy":"sell";
  root.innerHTML='<div class="panel rounded-lg p-4 border border-accent/40"><div class="flex justify-between mb-2"><div class="font-bold text-lg">'+scalpSymbol+'</div><div class="text-lg font-bold '+cls+'">'+dir+'</div></div><div class="grid grid-cols-2 gap-2 text-sm mono"><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">ENTRY</div><div>'+fmtPx(scalpSymbol,entry)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">TP</div><div class="buy">'+fmtPx(scalpSymbol,tp)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">PARTIAL</div><div>'+fmtPx(scalpSymbol,partial)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">SL</div><div class="sell">'+fmtPx(scalpSymbol,sl)+'</div></div></div><p class="text-[11px] text-muted mt-2">Scalp levels — exit fast. Confirm size on MT5.</p></div>';
}
function renderScalpSymTabs(){
  var root=$("scalp-sym-tabs");
  if(!root)return;
  root.innerHTML=INSTRUMENTS.map(function(ins){
    var active=ins.symbol===scalpSymbol?"border-accent text-accent":"border-border text-muted";
    return '<button type="button" data-ssym="'+ins.symbol+'" class="px-2 py-1 text-[10px] border rounded '+active+'">'+ins.symbol+'</button>';
  }).join("");
  root.querySelectorAll("button").forEach(function(b){
    b.addEventListener("click",function(){
      scalpSymbol=b.getAttribute("data-ssym");
      renderScalpSymTabs();
      renderScalp();
    });
  });
}
var priceTimer=null;
function setPricePoll(ms){
  if(priceTimer)clearInterval(priceTimer);
  priceTimer=setInterval(refreshPrices,ms);
}
document.addEventListener("DOMContentLoaded",function(){
  var tabs=document.querySelectorAll(".tab-btn");
  for(var i=0;i<tabs.length;i++)tabs[i].addEventListener("click",function(e){showView(e.currentTarget.getAttribute("data-view"));});
  renderInstrumentTabs();renderCommandCenter();renderEventMode();renderNas();renderQuotes();renderDailySignals();renderCalendar();renderJournal();updateActionAlert();updateCountdown();updateClock();refreshPrices();loadCalendar();renderChartSymTabs();wireChartControls();initSignalChart();loadChartCandles();renderScalpSymTabs();
  setInterval(function(){updateCountdown();updateClock();},1000);
  setInterval(function(){updateActionAlert();renderCommandCenter();renderEventMode();renderNas();},10000);
  setPricePoll(2500);
  setInterval(loadCalendar,3*60000);
  setInterval(loadChartCandles,20000);
  if($("btn-ai-event"))$("btn-ai-event").addEventListener("click",runGeminiEventAnalysis);
  if($("btn-ai-nas"))$("btn-ai-nas").addEventListener("click",runGeminiNas);
  if($("btn-ai-gap"))$("btn-ai-gap").addEventListener("click",runGeminiGap);
  if($("btn-calc-risk"))$("btn-calc-risk").addEventListener("click",calcRisk);
  if($("btn-journal-add"))$("btn-journal-add").addEventListener("click",addJournalEntry);
});
