/**
 * Gap desk — Friday close → weekend hold → Monday open.
 * Symbols with free live feeds only: XAUUSD, XAUUSD247, BTCUSD.
 */
function gapWindowState(){
  var now=new Date(),day=now.getDay(),h=now.getUTCHours();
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
  var gold=liveBias("XAUUSD"),g247=liveBias("XAUUSD247"),btc=liveBias("BTCUSD");
  var gd=gapDirFromBias(gold),g247d=gapDirFromBias(g247),bd=gapDirFromBias(btc);
  var action="WAIT",detail="Outside gap window — monitor into Friday late session.",explain="Gap trades aim for weekend hold into Monday open. Prefer clear day bias; size 1 position only. Gold + BTC only (free live feeds).";
  if(st.phase==="pre-close"){
    if(gd.dir.indexOf("BUY")===0){action="BUY GOLD into close";detail="Lean long Gold before Friday close. Hold weekend if structure holds. XAUUSD247 stays open 24/7.";}
    else if(gd.dir.indexOf("SELL")===0){action="SELL GOLD into close";detail="Lean short Gold before Friday close. Hold weekend if structure holds. XAUUSD247 stays open 24/7.";}
    else{action="WAIT — no clean Gold bias";detail="Gold bias unclear. Skip or use Gemini for confirmation.";}
    explain="Friday close: enter with day bias. Prefer XAUUSD / XAUUSD247. BTC can run 24/7 over weekend.";
  }else if(st.phase==="weekend"){
    action=gd.dir.indexOf("SKIP")===0?"HOLD / manage":"HOLD "+gd.dir.replace(" (soft)","");
    detail="Weekend: do not add on closed markets. Manage risk. XAUUSD247 + BTC still tradeable 24/7 when broker is open.";
    explain="Weekend: hold existing Friday Gold if any. Trade XAUUSD247 or BTC only if your broker offers them 24/7.";
  }else if(st.phase==="monday-open"){
    action="MANAGE — gap fill or continue";
    detail="Monday open: take partial on gap fill against you, or trail if continuation.";
    explain="Monday: decide quickly — gap fill = scale out; continuation = trail partials.";
  }
  return{
    phase:st.label,active:st.active,action:action,detail:detail,explain:explain,
    goldDir:gd,gold247Dir:g247d,btcDir:bd,
    goldLive:gold.detail||"—",gold247Live:g247.detail||"—",btcLive:btc.detail||"—",
    size:st.active?"1 position max":"—",
    risk:st.phase==="weekend"?"Weekend gap risk":"Standard gap risk"
  };
}
function renderGap(){
  if(!$("gap-action"))return;
  var g=computeGapPlan();
  setText("gap-phase",g.phase);
  setText("gap-bias",g.action.indexOf("BUY")!==-1?"BUY lean":g.action.indexOf("SELL")!==-1?"SELL lean":"NEUTRAL");
  setText("gap-size",g.size);
  setText("gap-risk",g.risk);
  setText("gap-action",g.action);
  setText("gap-action-detail",g.detail);
  setText("gap-explain",g.explain);
  setText("gap-plan-text",g.explain);
  var act=$("gap-action");
  if(act){
    act.className="text-xl font-bold "+(g.action.indexOf("BUY")!==-1?"buy":g.action.indexOf("SELL")!==-1?"sell":"wait");
  }
  function paintDir(id,d){var el=$(id);if(!el)return;el.textContent=d.dir;el.className="font-semibold "+d.cls;}
  paintDir("gap-gold-dir",g.goldDir);
  paintDir("gap-gold247-dir",g.gold247Dir);
  paintDir("gap-btc-dir",g.btcDir);
  setText("gap-gold-live",g.goldLive);
  setText("gap-gold247-live",g.gold247Live);
  setText("gap-btc-live",g.btcLive);
  setText("gap-countdown",g.phase);
  setText("gap-window","Friday close → Monday open · Gold + BTC only");
}
async function runGeminiGap(){
  var resultEl=$("ai-gap-result"),btn=$("btn-ai-gap");
  if(!resultEl)return;
  resultEl.textContent="Running…";
  if(btn)btn.disabled=true;
  try{
    resultEl.textContent=await callGemini({
      task:"gap_friday",
      context:{
        gold:liveBias("XAUUSD").detail,
        gold247:liveBias("XAUUSD247").detail,
        btc:liveBias("BTCUSD").detail,
        phase:gapWindowState().label
      }
    });
  }catch(e){
    resultEl.textContent=e.message;
  }finally{
    if(btn)btn.disabled=false;
  }
}
document.addEventListener("DOMContentLoaded",function(){
  if(typeof renderGap==="function")renderGap();
});
