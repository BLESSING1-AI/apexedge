/* ApexEdge Micro Intelligence — fixed chart + live prices + Events */
var INSTRUMENTS=[{symbol:"XAUUSD",name:"Gold"},{symbol:"NAS100",name:"Nasdaq 100"},{symbol:"GER30",name:"DAX"},{symbol:"BTCUSD",name:"Bitcoin"},{symbol:"US30",name:"Dow Jones"}];
var selectedSymbol="XAUUSD";
var scalpSymbol="XAUUSD";
var scalpTf="M1";
var liveQuotes={};
var liveProvider="—";
var lockedSignals={};
var calendarEvents=[];
var nextHighEvent=null;
try{lockedSignals=JSON.parse(localStorage.getItem("apexedge_locked_signals")||"{}")||{};}catch(e){lockedSignals={};}
function saveLocks(){try{localStorage.setItem("apexedge_locked_signals",JSON.stringify(lockedSignals));}catch(e){}}
function $(id){return document.getElementById(id);}
function setText(id,v){var el=$(id);if(el)el.textContent=v;}
function fmtPx(sym,v){if(v==null||isNaN(v))return"—";var n=Number(v);if(sym==="XAUUSD")return n.toFixed(2);if(sym==="BTCUSD")return n.toFixed(1);return n.toFixed(2);}
function liveBias(symbol){var q=liveQuotes[symbol];if(!q||!q.ok)return{action:"NO DATA",bias:"NEUTRAL",price:null,pct:null,source:"—"};var pct=q.pct!=null?Number(q.pct):0;var bias=pct>=0.03?"BUY":pct<=-0.03?"SELL":"NEUTRAL";return{action:bias==="NEUTRAL"?"WATCH":bias+" BIAS",bias:bias,price:q.price,pct:pct,source:q.source||"—"};}
function updateClock(){var el=$("live-clock");if(el)el.textContent=new Date().toLocaleTimeString("en-ZA",{timeZone:"Africa/Johannesburg"})+" SAST";}
function renderQuotes(){var root=$("quotes-root");if(!root)return;root.innerHTML=INSTRUMENTS.map(function(ins){var lb=liveBias(ins.symbol);var px=lb.price!=null?fmtPx(ins.symbol,lb.price):"—";var pct=lb.pct!=null?(lb.pct>=0?"+":"")+lb.pct.toFixed(2)+"%":"";var cls=lb.pct!=null&&lb.pct>=0?"buy":"sell";return '<div class="flex justify-between border-b border-border py-2"><div><div class="font-semibold">'+ins.symbol+'</div><div class="text-xs text-muted">'+ins.name+' · '+lb.source+'</div></div><div class="text-right mono"><div>'+px+'</div><div class="text-xs '+cls+'">'+pct+'</div></div></div>';}).join("");}
function renderCommandCenter(){var lb=liveBias(selectedSymbol);setText("cc-symbol",selectedSymbol);setText("cc-name",(INSTRUMENTS.find(function(i){return i.symbol===selectedSymbol;})||{}).name||selectedSymbol);setText("cc-session","LIVE · "+(lb.source||"—"));setText("cc-action",lb.action);setText("cc-confidence",lb.pct!=null?Math.abs(lb.pct).toFixed(2)+"%":"—");setText("cc-action-detail",lb.price!=null?fmtPx(selectedSymbol,lb.price)+" ("+(lb.pct>=0?"+":"")+lb.pct.toFixed(2)+"%)":"Waiting for price");updateEventRisk();}
function renderInstrumentTabs(){var root=$("instrument-tabs");if(!root)return;root.innerHTML=INSTRUMENTS.map(function(ins){var active=ins.symbol===selectedSymbol?"border-accent text-accent":"border-border text-muted";return '<button type="button" data-sym="'+ins.symbol+'" class="px-3 py-1.5 text-xs border rounded '+active+'">'+ins.symbol+'</button>';}).join("");root.querySelectorAll("button").forEach(function(b){b.onclick=function(){selectedSymbol=b.getAttribute("data-sym");renderInstrumentTabs();renderCommandCenter();};});}
function renderScalpSymTabs(){var root=$("scalp-sym-tabs");if(!root)return;root.innerHTML=INSTRUMENTS.map(function(ins){var active=ins.symbol===scalpSymbol?"border-accent text-accent":"border-border text-muted";return '<button type="button" data-ssym="'+ins.symbol+'" class="px-2 py-1 text-[10px] border rounded '+active+'">'+ins.symbol+'</button>';}).join("");root.querySelectorAll("button").forEach(function(b){b.onclick=function(){scalpSymbol=b.getAttribute("data-ssym");renderScalpSymTabs();renderScalp();loadScalpCandles();};});}
function wireScalpTf(){document.querySelectorAll(".scalp-tf").forEach(function(btn){btn.onclick=function(){scalpTf=btn.getAttribute("data-stf")||"M1";document.querySelectorAll(".scalp-tf").forEach(function(b){b.classList.remove("border-accent","text-accent");b.classList.add("border-border","text-muted");});btn.classList.remove("border-border","text-muted");btn.classList.add("border-accent","text-accent");loadScalpCandles();};});}
/* ---- Scalp chart (fixed: no line stacking) ---- */
var scalpChart={chart:null,series:null,lines:[],candles:[]};
function clearScalpLines(){if(!scalpChart.series)return;(scalpChart.lines||[]).forEach(function(pl){try{scalpChart.series.removePriceLine(pl);}catch(e){}});scalpChart.lines=[];}
function initScalpChart(){var el=$("scalp-chart");if(!el||!window.LightweightCharts)return;if(scalpChart.chart){try{scalpChart.chart.applyOptions({width:el.clientWidth||320});}catch(e){}return;}scalpChart.chart=LightweightCharts.createChart(el,{layout:{background:{type:"solid",color:"#0c0c0e"},textColor:"#8b9aab"},grid:{vertLines:{color:"#1a1a1e"},horzLines:{color:"#1a1a1e"}},rightPriceScale:{borderColor:"#1a1a1e"},timeScale:{borderColor:"#1a1a1e",timeVisible:true,secondsVisible:false},crosshair:{mode:0},width:el.clientWidth||320,height:260});scalpChart.series=scalpChart.chart.addCandlestickSeries({upColor:"#22c55e",downColor:"#ef4444",borderVisible:false,wickUpColor:"#22c55e",wickDownColor:"#ef4444"});}
function drawScalpLevels(entry,tp,partial,sl,dir){clearScalpLines();if(!scalpChart.series)return;function add(price,color,title){if(price==null||!isFinite(price))return;scalpChart.lines.push(scalpChart.series.createPriceLine({price:price,color:color,lineWidth:2,lineStyle:0,axisLabelVisible:true,title:title}));}add(entry,"#38bdf8","ENTRY");add(tp,"#22c55e","TP");add(partial,"#f59e0b","PARTIAL");add(sl,"#ef4444","SL");var legend=$("scalp-legend");if(legend)legend.textContent=scalpSymbol+" "+dir+" · ENTRY "+fmtPx(scalpSymbol,entry)+" · TP "+fmtPx(scalpSymbol,tp)+" · SL "+fmtPx(scalpSymbol,sl);}
async function loadScalpCandles(){initScalpChart();if(!scalpChart.series)return;try{var r=await fetch("/api/ohlc?symbol="+encodeURIComponent(scalpSymbol)+"&tf="+encodeURIComponent(scalpTf)+"&_="+Date.now());var d=await r.json();if(!d||!d.ok||!Array.isArray(d.candles)||!d.candles.length)return;scalpChart.candles=d.candles;scalpChart.series.setData(d.candles.map(function(c){return{time:c.time,open:c.open,high:c.high,low:c.low,close:c.close};}));scalpChart.chart.timeScale().fitContent();renderScalp();}catch(e){console.warn("ohlc",e);}}
function updateScalpLastPrice(){if(!scalpChart.series||!scalpChart.candles.length)return;var q=liveQuotes[scalpSymbol];if(!q||!q.ok||!q.price)return;var last=scalpChart.candles[scalpChart.candles.length-1];var px=Number(q.price);if(!isFinite(px))return;last.close=px;if(px>last.high)last.high=px;if(px<last.low)last.low=px;scalpChart.series.update({time:last.time,open:last.open,high:last.high,low:last.low,close:last.close});}
function renderScalp(){var lb=liveBias(scalpSymbol);setText("scalp-price",fmtPx(scalpSymbol,lb.price));var pctEl=$("scalp-pct");if(pctEl){var p=lb.pct!=null?(lb.pct>=0?"+":"")+lb.pct.toFixed(3)+"%":"—";pctEl.textContent=p;pctEl.className="font-bold mono "+(lb.pct!=null&&lb.pct>=0?"buy":"sell");}setText("scalp-bias",lb.action);setText("scalp-tick",new Date().toLocaleTimeString("en-ZA",{timeZone:"Africa/Johannesburg",hour:"2-digit",minute:"2-digit",second:"2-digit"}));var badge=$("scalp-live-badge");if(badge)badge.textContent=lb.source?lb.source.toUpperCase():"LIVE";var root=$("scalp-levels");if(!root)return;if(!lb.price||lb.bias==="NEUTRAL"||Math.abs(lb.pct||0)<0.03){root.innerHTML='<div class="panel rounded-lg p-3 text-sm text-muted">Watching — need ≥ ~0.03% move with clear bias. Levels update live.</div>';clearScalpLines();var legend=$("scalp-legend");if(legend)legend.textContent="Waiting for scalp levels…";return;}var entry=lb.price;var atr=entry*0.00035;var tp=lb.bias==="SELL"?entry-atr*1.3:entry+atr*1.3;var sl=lb.bias==="SELL"?entry+atr*0.55:entry-atr*0.55;var partial=lb.bias==="SELL"?entry-atr*0.45:entry+atr*0.45;var cls=lb.bias==="BUY"?"buy":"sell";root.innerHTML='<div class="panel rounded-lg p-4 border border-accent/40"><div class="flex justify-between mb-2"><div class="font-bold text-lg">'+scalpSymbol+'</div><div class="text-lg font-bold '+cls+'">'+lb.bias+'</div></div><div class="grid grid-cols-2 gap-2 text-sm mono"><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">ENTRY</div><div>'+fmtPx(scalpSymbol,entry)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">TP</div><div class="buy">'+fmtPx(scalpSymbol,tp)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">PARTIAL</div><div>'+fmtPx(scalpSymbol,partial)+'</div></div><div class="bg-black/50 rounded p-2 border border-border"><div class="text-[9px] text-muted">SL</div><div class="sell">'+fmtPx(scalpSymbol,sl)+'</div></div></div><p class="text-[11px] text-muted mt-2">Dynamic scalp · source: '+lb.source+' · confirm on MT5</p></div>';drawScalpLevels(entry,tp,partial,sl,lb.bias);}
function renderDailySignals(){var container=$("daily-signals");if(!container)return;container.innerHTML=INSTRUMENTS.map(function(ins){var lb=liveBias(ins.symbol);var px=lb.price!=null?fmtPx(ins.symbol,lb.price):"—";var pct=lb.pct!=null?(lb.pct>=0?"+":"")+lb.pct.toFixed(2)+"%":"";var cls=lb.bias==="BUY"?"buy":lb.bias==="SELL"?"sell":"wait";return '<div class="panel rounded-lg p-4"><div class="flex justify-between items-start mb-1"><div><div class="font-bold text-lg">'+ins.symbol+'</div><div class="text-xs text-muted">'+ins.name+'</div></div><div class="text-right"><div class="text-sm font-semibold '+cls+'">'+lb.action+'</div><div class="text-[10px] text-muted">'+lb.source+'</div></div></div><p class="text-sm mono mt-1">'+px+' <span class="'+cls+'">'+pct+'</span></p></div>';}).join("");}
function renderJournal(){var root=$("journal-list");if(!root)return;var list=[];try{list=JSON.parse(localStorage.getItem("apexedge_journal")||"[]");}catch(e){}root.innerHTML=list.length?list.map(function(j){return '<div class="border border-border rounded p-2 text-sm">'+j.sym+' '+j.dir+' @ '+j.entry+' → '+j.result+'</div>';}).join(""):"No entries yet";}
function addJournalEntry(){var list=[];try{list=JSON.parse(localStorage.getItem("apexedge_journal")||"[]");}catch(e){}list.unshift({sym:($("j-sym")||{}).value||"",dir:($("j-dir")||{}).value||"",entry:($("j-entry")||{}).value||"",result:($("j-result")||{}).value||"",at:Date.now()});localStorage.setItem("apexedge_journal",JSON.stringify(list.slice(0,50)));renderJournal();}
function calcRisk(){var bal=parseFloat(($("risk-balance")||{}).value)||0;var pct=parseFloat(($("risk-pct")||{}).value)||1;setText("risk-out","R"+(bal*pct/100).toFixed(2));}
/* ---- Events / Calendar ---- */
function fmtEventTime(iso){if(!iso)return"—";try{var d=new Date(iso);return d.toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg",hour:"2-digit",minute:"2-digit",day:"numeric",month:"short"})+" SAST";}catch(e){return iso;}}
function impactClass(imp){if(imp==="HIGH")return"text-accent font-bold";if(imp==="MEDIUM")return"text-amber-400";return"text-muted";}
function buildPlaybook(ev){if(!ev)return{bias:"PREPARE",fakeout:"Medium",move:"—",trails:[],plan:"Wait for next high-impact",planText:"No active high-impact window."};
var name=(ev.name||"").toUpperCase();
var cur=ev.currency||"";
var isPPI=name.indexOf("PPI")>=0;
var isCPI=name.indexOf("CPI")>=0||name.indexOf("INFLATION")>=0;
var isRetail=name.indexOf("RETAIL")>=0;
var isNFP=name.indexOf("NFP")>=0||name.indexOf("NON-FARM")>=0||name.indexOf("PAYROLL")>=0||name.indexOf("EMPLOYMENT")>=0||name.indexOf("JOBLESS")>=0||name.indexOf("UNEMPLOYMENT")>=0;
var isGDP=name.indexOf("GDP")>=0;
var isFOMC=name.indexOf("FOMC")>=0||name.indexOf("FED")>=0||name.indexOf("RATE DECISION")>=0||name.indexOf("INTEREST RATE")>=0;
var isSpeech=name.indexOf("SPEAK")>=0||name.indexOf("SPEECH")>=0||name.indexOf("TESTIMONY")>=0;
var trails=[],bias="PREPARE",fakeout="High",move="Watch",plan="",planText="";
if(isPPI||isCPI||isRetail){
  bias="DATA-DEPENDENT";
  fakeout="Very High";
  if(isRetail){move="Gold 40–100 · NAS 80–200 pts";}
  else if(isPPI){move="Gold/USD 30–80 pts spike";}
  else{move="Gold/USD 50–120 pts";}
  trails=[
    {label:"1st trail",text:"Initial spike on surprise (hot data = USD↑ Gold↓ NAS risk-off · cool = opposite)"},
    {label:"2nd trail",text:"Exhaustion 1–3 min later → fade spike or ride continuation if volume holds"},
    {label:"Retest",text:"Often retests pre-print level before the real directional move"}
  ];
  plan="Stand aside 30–60s before print";
  planText="Do not enter into the number. Wait first 15–30s candle close on M1, then trade the trail with tight SL. Size small.";
}else if(isNFP){
  bias="HIGH VOL";
  fakeout="Extreme";
  move="Gold 80–200+ · NAS 100–300 pts";
  trails=[{label:"1st trail",text:"Massive two-way spike common — ignore first prints"},{label:"2nd trail",text:"True direction usually clears after 2–5 minutes"}];
  plan="Avoid first 2 minutes";
  planText="Jobs data is pure noise first. Flat until structure forms on M1/M5.";
}else if(isGDP||isFOMC){
  bias="TREND BIAS";
  fakeout="Medium-High";
  move="Sustained multi-hour move possible";
  trails=[{label:"1st trail",text:"Direction of surprise / statement tone"},{label:"2nd trail",text:"Continuation more reliable than pure inflation prints"}];
  plan="Prepare limit entries";
  planText="Cleaner than CPI-style prints. Use wider stops, ride the trend.";
}else if(isSpeech){
  bias="HEADLINE RISK";
  fakeout="Medium";
  move="Gold/NAS 20–60 pts on hawkish/dovish surprise";
  trails=[{label:"Trail",text:"React only if language clearly shifts rate path odds"}];
  plan="Light size / quick scalp only";
  planText="Speeches often fade. Only trade clear hawkish/dovish surprise vs consensus.";
}else{
  bias="WATCH";
  fakeout="Medium";
  move="Variable";
  trails=[{label:"Trail",text:"React to actual vs forecast if HIGH impact"}];
  plan="Light size only";
  planText="Secondary event — treat as context unless price already moving.";
}
return{bias:bias,fakeout:fakeout,move:move,trails:trails,plan:plan,planText:planText};}
function renderEvents(){
  var tbody=$("calendar--body");
  if(tbody){
    if(!calendarEvents.length){tbody.innerHTML='<tr><td class="px-4 py-3 text-muted text-sm" colspan="4">No events loaded</td></tr>';}
    else{
      var now=Date.now();
      // Show from 2h ago forward (skip stale prior-day noise), HIGH/MEDIUM first then rest
      var filtered=calendarEvents.filter(function(e){return e.timestamp&&e.timestamp>now-2*3600000;});
      if(filtered.length<8)filtered=calendarEvents.slice(-40);
      filtered=filtered.slice(0,45);
      tbody.innerHTML=filtered.map(function(e){
        var past=e.timestamp&&e.timestamp<now;
        var imp=e.importance||"LOW";
        var act=e.actual!=null?e.actual:(e.forecast!=null?"f: "+e.forecast:"—");
        var prev=e.previous!=null?e.previous:"—";
        var rowCls=past?"opacity-40":(imp==="HIGH"?"bg-accent/5":"");
        return '<tr class="border-b border-border '+rowCls+'"><td class="px-3 py-2 mono text-xs whitespace-nowrap">'+fmtEventTime(e.time)+'</td><td class="px-2 py-2 text-xs '+impactClass(imp)+'">'+imp+'</td><td class="px-2 py-2"><span class="font-semibold">'+ (e.currency||"") +'</span> '+ (e.name||"") +'</td><td class="px-3 py-2 text-right mono text-xs">'+act+' <span class="text-muted">('+prev+')</span></td></tr>';
      }).join("");
    }
  }
  var ev=nextHighEvent;
  if(!ev){
    setText("event-title","No high-impact left today");
    setText("event-time","—");
    setText("event-bias","FLAT");
    setText("event-fakeout","—");
    setText("event-move","—");
    setText("event-plan","Session wind-down");
    setText("event-plan-text","No major prints remaining. Focus on structure / scalp only.");
    var trailsEl=$("event-trails");
    if(trailsEl)trailsEl.innerHTML='<div class="text-muted text-xs">No active high-impact playbook</div>';
  }else{
    var pb=buildPlaybook(ev);
    setText("event-title",(ev.currency||"")+" "+(ev.name||""));
    setText("event-time",fmtEventTime(ev.time)+(ev.forecast!=null?" · f: "+ev.forecast+(ev.previous!=null?" (prev "+ev.previous+")":""):""));
    setText("event-bias",pb.bias);
    setText("event-fakeout",pb.fakeout);
    setText("event-move",pb.move);
    setText("event-plan",pb.plan);
    setText("event-plan-text",pb.planText);
    var trailsEl=$("event-trails");
    if(trailsEl){
      trailsEl.innerHTML=pb.trails.map(function(t){return '<div class="flex gap-2"><span class="text-accent font-semibold text-xs shrink-0">'+t.label+'</span><span class="text-sm">'+t.text+'</span></div>';}).join("")||'<div class="text-muted text-xs">—</div>';
    }
  }
  updateCountdown();
}
function updateCountdown(){
  var el=$("countdown");
  if(!el)return;
  if(!nextHighEvent||!nextHighEvent.timestamp){el.textContent="—";return;}
  var diff=nextHighEvent.timestamp-Date.now();
  if(diff<=0){el.textContent="LIVE / PASSED";return;}
  var h=Math.floor(diff/3600000);
  var m=Math.floor((diff%3600000)/60000);
  var s=Math.floor((diff%60000)/1000);
  el.textContent=(h>0?h+"h ":"")+m+"m "+s+"s · "+(nextHighEvent.currency||"")+" "+(nextHighEvent.name||"").slice(0,18);
}
function updateEventRisk(){
  var risk="Low";
  if(nextHighEvent&&nextHighEvent.timestamp){
    var mins=(nextHighEvent.timestamp-Date.now())/60000;
    if(mins>0&&mins<30)risk="HIGH — event in "+Math.round(mins)+"m";
    else if(mins>0&&mins<90)risk="Elevated";
    else if(mins<=0&&mins>-15)risk="Just printed — volatility";
  }
  setText("cc-event-risk",risk);
}
async function loadCalendar(){
  try{
    var r=await fetch("/api/calendar?_="+Date.now());
    var d=await r.json();
    if(!d||!d.ok||!Array.isArray(d.events)){console.warn("calendar bad");return;}
    calendarEvents=d.events;
    var now=Date.now();
    nextHighEvent=null;
    for(var i=0;i<calendarEvents.length;i++){
      var e=calendarEvents[i];
      if(e.importance==="HIGH"&&e.timestamp&&e.timestamp>now-5*60000){nextHighEvent=e;break;}
    }
    if(!nextHighEvent){
      for(var j=0;j<calendarEvents.length;j++){
        var e2=calendarEvents[j];
        if((e2.importance==="HIGH"||e2.importance==="MEDIUM")&&e2.timestamp&&e2.timestamp>now){nextHighEvent=e2;break;}
      }
    }
    renderEvents();
    updateEventRisk();
  }catch(err){console.warn("calendar",err);}
}
async function refreshPrices(){try{var r=await fetch("/api/price?_="+Date.now());var d=await r.json();if(d&&d.quotes){liveQuotes=d.quotes;liveProvider=d.provider||"mixed";renderQuotes();renderCommandCenter();renderScalp();renderDailySignals();updateActionAlert();updateScalpLastPrice();render1530();}}catch(e){console.warn("price fetch",e);}}
function updateActionAlert(){var lb=liveBias(selectedSymbol);setText("action-alert",lb.action);setText("action-detail",lb.source?"via "+lb.source:"Waiting");}

/* ---- 15:30 NAS window + local AI plans ---- */
function sastParts(d){try{return new Intl.DateTimeFormat("en-ZA",{timeZone:"Africa/Johannesburg",hour:"2-digit",minute:"2-digit",hour12:false,weekday:"short"}).formatToParts(d).reduce(function(a,p){a[p.type]=p.value;return a;},{});}catch(e){return{};}}
function render1530(){
  var now=new Date();
  var parts=sastParts(now);
  var hh=parseInt(parts.hour||"0",10), mm=parseInt(parts.minute||"0",10);
  var mins=hh*60+mm;
  var openMins=15*60+30; // 15:30 SAST
  var diff=openMins-mins;
  var winEl=$("nas-window");
  if(winEl){
    if(diff>0)winEl.textContent="Opens in "+Math.floor(diff/60)+"h "+(diff%60)+"m";
    else if(diff>-30)winEl.textContent="OPEN · first 30m live";
    else winEl.textContent="Cash session open";
  }
  var lb=liveBias("NAS100");
  var biasEl=$("nas-live-bias");
  if(biasEl){
    var px=lb.price!=null?fmtPx("NAS100",lb.price):"—";
    var pct=lb.pct!=null?(lb.pct>=0?"+":"")+lb.pct.toFixed(2)+"%":"";
    biasEl.textContent=lb.action+" · "+px+" "+pct;
    biasEl.className="text-sm font-semibold "+(lb.bias==="BUY"?"buy":lb.bias==="SELL"?"sell":"");
  }
  var planEl=$("nas-plan");
  if(planEl){
    if(diff>60)planEl.textContent="Plan levels now. Mark pre-open range. No chase at the bell.";
    else if(diff>0)planEl.textContent="Final prep — tighten watch. First 1–3 min is noise.";
    else if(diff>-15)planEl.textContent="Cash open volatility. Trade only clear break + retest.";
    else planEl.textContent="Session underway. Bias follows structure, not the open print.";
  }
}
function localEventPlan(){
  var ev=nextHighEvent;
  if(!ev)return "No high-impact event loaded. Stay structure-based on XAUUSD / NAS100.";
  var pb=buildPlaybook(ev);
  var lines=[
    "EVENT: "+(ev.currency||"")+" "+(ev.name||""),
    "TIME: "+fmtEventTime(ev.time),
    "FORECAST: "+(ev.forecast!=null?ev.forecast:"—")+" | PREV: "+(ev.previous!=null?ev.previous:"—"),
    "",
    "BIAS: "+pb.bias,
    "FAKEOUT: "+pb.fakeout,
    "EXPECTED: "+pb.move,
    "",
    "PLAN: "+pb.plan,
    pb.planText,
    "",
    "TRAILS:"
  ];
  (pb.trails||[]).forEach(function(t){lines.push("• "+t.label+": "+t.text);});
  lines.push("","RULES: size small · confirm on MT5 · no chase after the first spike.");
  return lines.join("\n");
}
function localNasPlan(){
  var lb=liveBias("NAS100");
  return [
    "NAS100 15:30 SAST CASH OPEN",
    "Live: "+(lb.action||"—")+" @ "+(lb.price!=null?fmtPx("NAS100",lb.price):"—")+" ("+(lb.pct!=null?(lb.pct>=0?"+":"")+lb.pct.toFixed(2)+"%":"—")+")",
    "",
    "WINDOW: 15:25–16:00 SAST is highest noise.",
    "1) Mark pre-open high/low on M5.",
    "2) First 60–90s = discovery. Flat preferred.",
    "3) Trade break + retest of that range only.",
    "4) SL beyond opposite side of range. TP 1:1 then trail.",
    "",
    "Risk: 0.5–1% max. Avoid if major USD data is <30m away."
  ].join("\n");
}
function localGapPlan(){
  var g=liveBias("XAUUSD"), n=liveBias("NAS100"), d=liveBias("US30");
  return [
    "WEEKEND GAP RISK",
    "Gold: "+(g.action||"—")+" "+(g.price!=null?fmtPx("XAUUSD",g.price):"—"),
    "NAS:  "+(n.action||"—")+" "+(n.price!=null?fmtPx("NAS100",n.price):"—"),
    "US30: "+(d.action||"—")+" "+(d.price!=null?fmtPx("US30",d.price):"—"),
    "",
    "Friday: reduce size into London close if holding swings.",
    "Sunday open: wait 15–30m for gap fill / rejection before entry.",
    "Gold gaps more on geopolitics; indices on US equity news."
  ].join("\n");
}
function wireAiButtons(){
  var be=$("btn-ai-event");
  if(be)be.onclick=function(){var el=$("ai-event-result");if(el)el.textContent=localEventPlan();};
  var bn=$("btn-ai-nas");
  if(bn)bn.onclick=function(){var el=$("ai-nas-result");if(el)el.textContent=localNasPlan();};
  var bg=$("btn-ai-gap");
  if(bg)bg.onclick=function(){var el=$("ai-gap-result");if(el)el.textContent=localGapPlan();};
}
function showView(name){var views=document.querySelectorAll(".view");for(var i=0;i<views.length;i++)views[i].classList.remove("active");var el=$("view-"+name);if(el)el.classList.add("active");var tabs=document.querySelectorAll(".tab-btn");for(var j=0;j<tabs.length;j++)tabs[j].classList.toggle("active",tabs[j].getAttribute("data-view")===name);if(name==="scalp"){renderScalpSymTabs();renderScalp();setTimeout(function(){initScalpChart();loadScalpCandles();},80);}if(name==="signals")renderDailySignals();if(name==="journal")renderJournal();if(name==="events"){renderEvents();loadCalendar();}if(name==="open1530")render1530();}
function addResetButton(){var scalpView=$("view-scalp");if(scalpView&&!$("btn-reset-scalp")){var btn=document.createElement("button");btn.id="btn-reset-scalp";btn.className="px-3 py-1 text-xs border border-border rounded text-muted mt-2";btn.textContent="Reset Scalp View";btn.onclick=function(){localStorage.removeItem("apexedge_locked_signals");lockedSignals={};renderScalp();};scalpView.appendChild(btn);}}
document.addEventListener("DOMContentLoaded",function(){document.querySelectorAll(".tab-btn").forEach(function(b){b.onclick=function(){showView(b.getAttribute("data-view"));};});renderInstrumentTabs();renderScalpSymTabs();wireScalpTf();addResetButton();wireAiButtons();updateClock();setInterval(updateClock,1000);setInterval(refreshPrices,1500);setInterval(updateCountdown,1000);refreshPrices();loadCalendar();render1530();if($("btn-journal-add"))$("btn-journal-add").onclick=addJournalEntry;if($("btn-calc-risk"))$("btn-calc-risk").onclick=calcRisk;renderJournal();});
