/** Friday gap phase: idle | pre-close | weekend | monday-open */
function gapWindowState(){
  var now=new Date();
  var day=now.getUTCDay();
  var h=now.getUTCHours();
  if(day===5&&h>=15)return{phase:"pre-close",label:"FRIDAY CLOSE WINDOW",active:true};
  if(day===6||day===0)return{phase:"weekend",label:"WEEKEND HOLD",active:true};
  if(day===1&&h<14)return{phase:"monday-open",label:"MONDAY OPEN / GAP FILL",active:true};
  if(day===5)return{phase:"friday-early",label:"FRIDAY — wait for late session",active:false};
  return{phase:"idle",label:"Inactive — next Friday close",active:false};
}
function gapDirFromBias(lb){
  if(!lb)return{dir:"SKIP",cls:"wait"};
  var a=String(lb.action||""),b=String(lb.bias||"");
  if(a.indexOf("BUY")!==-1||b.indexOf("BUY")===0)return{dir:"BUY",cls:"buy"};
  if(a.indexOf("SELL")!==-1||b.indexOf("SELL")===0)return{dir:"SELL",cls:"sell"};
  if(lb.pct!=null&&lb.pct>=0.25)return{dir:"BUY (soft)",cls:"buy"};
  if(lb.pct!=null&&lb.pct<=-0.25)return{dir:"SELL (soft)",cls:"sell"};
  return{dir:"SKIP",cls:"wait"};
}
function computeGapPlan(){
  var st=gapWindowState();
  var gold=liveBias("XAUUSD"),btc=liveBias("BTCUSD"),nas=liveBias("NAS100"),us30=liveBias("US30");
  var gd=gapDirFromBias(gold),bd=gapDirFromBias(btc),nd=gapDirFromBias(nas),ud=gapDirFromBias(us30);
  var action="WAIT",detail="Outside gap window — monitor into Friday late session.",explain="Gap trades aim for weekend hold into Monday open. Prefer clear day bias; size 1 position only.";
  if(st.phase==="pre-close"){
    if(gd.dir.indexOf("BUY")===0){action="BUY GOLD into close";detail="Lean long Gold before Friday close. Hold weekend if structure holds.";}
    else if(gd.dir.indexOf("SELL")===0){action="SELL GOLD into close";detail="Lean short Gold before Friday close. Hold weekend if structure holds.";}
    else{action="WAIT — no clean Gold bias";detail="Gold bias unclear. Skip or use Gemini for confirmation.";}
    explain="Friday close: enter with day bias. Prefer Gold primary; BTC can run 24/7 over weekend. NAS/US30 only if open and clean.";
  }else if(st.phase==="weekend"){
    action=gd.dir.indexOf("SKIP")===0?"HOLD / manage":"HOLD "+gd.dir.replace(" (soft)","");
    detail="Weekend: do not add. Manage risk. BTC still tradeable 24/7.";
    explain="Weekend gap: hold existing Friday position. Avoid new index risk. Gold/BTC can still move.";
  }else if(st.phase==="monday-open"){
    action="MANAGE — gap fill or continue";
    detail="Monday open: take partial on gap fill against you, or trail if continuation.";
    explain="Monday: decide quickly — gap fill = scale out / reverse bias; continuation = trail partials.";
  }
  return{
    phase:st.label,active:st.active,action:action,detail:detail,explain:explain,
    goldDir:gd,btcDir:bd,nasDir:nd,us30Dir:ud,
    goldLive:gold.detail||"—",btcLive:btc.detail||"—",nasLive:nas.detail||"—",us30Live:us30.detail||"—",
    size:st.active?"1 position max":"—",
    risk:st.phase==="weekend"?"Weekend gap risk":"Standard gap risk"
  };
}
function renderGap(){
  if(!$("gap-action"))return;
  var g=computeGapPlan();
  setText("gap-phase",g.phase);
  setText("gap-bias",g.active?"ACTIVE":"IDLE");
  setText("gap-size",g.size);
  setText("gap-risk",g.risk);
  setText("gap-action",g.action);
  setText("gap-action-detail",g.detail);
  setText("gap-explain",g.explain);
  setText("gap-plan-text",g.explain);
  var act=$("gap-action");
  if(act)act.className="text-xl font-bold "+(g.action.indexOf("BUY")!==-1?"buy":g.action.indexOf("SELL")!==-1?"sell":g.action.indexOf("HOLD")!==-1||g.action.indexOf("MANAGE")!==-1?"high":"wait");
  function paintDir(id,d){var el=$(id);if(!el)return;el.textContent=d.dir;el.className="font-semibold "+d.cls;}
  paintDir("gap-gold-dir",g.goldDir);paintDir("gap-btc-dir",g.btcDir);paintDir("gap-nas-dir",g.nasDir);paintDir("gap-us30-dir",g.us30Dir);
  setText("gap-gold-live",g.goldLive);setText("gap-btc-live",g.btcLive);setText("gap-nas-live",g.nasLive);setText("gap-us30-live",g.us30Live);
  var day=new Date().getUTCDay(),h=new Date().getUTCHours();
  if(day===5)setText("gap-countdown","Friday · late session focus (UTC "+h+":00)");
  else if(day===6||day===0)setText("gap-countdown","Weekend hold");
  else if(day===1)setText("gap-countdown","Monday open management");
  else setText("gap-countdown","Next window: Friday close");
  setText("gap-window","Friday close → weekend hold → Monday open");
  setText("gap-title","Gap Trading");
}
async function runGeminiGap(){var resultEl=$("ai-gap-result"),btn=$("btn-ai-gap");if(!resultEl)return;resultEl.textContent="Running…";if(btn)btn.disabled=true;try{resultEl.textContent=await callGemini({task:"gap_friday",context:{gold:liveBias("XAUUSD").detail,btc:liveBias("BTCUSD").detail,nas:liveBias("NAS100").detail,us30:liveBias("US30").detail,phase:gapWindowState().label}});}catch(e){resultEl.textContent=e.message;}finally{if(btn)btn.disabled=false;}}
document.addEventListener("DOMContentLoaded",function(){if(typeof renderGap==="function"){renderGap();setInterval(renderGap,30000);}if($("btn-ai-gap"))$("btn-ai-gap").addEventListener("click",runGeminiGap);});
