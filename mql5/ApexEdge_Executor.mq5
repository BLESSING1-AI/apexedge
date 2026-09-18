//+------------------------------------------------------------------+
//| ApexEdge_Executor.mq5                                            |
//| APEXEDGE — Micro Intelligence                                    |
//| Copyright © Rinoko Blessing Makaringe                            |
//| https://apexedge-live.vercel.app                                 |
//| Instagram: blessing_2reall | TikTok: @blessing_2reall            |
//|                                                                  |
//| Strategies (from ApexEdge website, broker-side execution):       |
//|  1) MOMENTUM — HTF structure + M15 momentum                      |
//|  2) GOLD_LIQUIDITY_SWEEP — sweep + reject + reclaim              |
//|  3) BTC_BREAKOUT_RETEST — range break + retest hold              |
//|  4) ADAPTIVE — picks strategy by regime                          |
//|                                                                  |
//| Uses YOUR broker feed (XM / Exness). Demo first.                 |
//| Not financial advice.                                            |
//+------------------------------------------------------------------+
#property copyright "© Rinoko Blessing Makaringe — ApexEdge Micro Intelligence"
#property link      "https://apexedge-live.vercel.app"
#property version   "2.00"
#property description "ApexEdge Micro Intelligence EA by Rinoko Blessing Makaringe"
#property description "Momentum | Gold Liquidity Sweep | BTC Breakout Retest | Adaptive"
#property strict

#include <Trade/Trade.mqh>

enum ENUM_AE_MODE
{
   MODE_ADAPTIVE = 0,
   MODE_MOMENTUM = 1,
   MODE_GOLD_SWEEP = 2,
   MODE_BTC_BREAKOUT = 3
};

input group "=== ApexEdge Identity ==="
input string InpAuthor = "Rinoko Blessing Makaringe";

input group "=== Mode ==="
input ENUM_AE_MODE InpMode = MODE_ADAPTIVE;

input group "=== Risk ==="
input double InpRiskPercent  = 1.0;
input double InpFixedLot     = 0.0;
input double InpMaxLot       = 1.0;
input int    InpMaxPositions = 1;
input int    InpMagic        = 260918;
input int    InpMaxSpreadPts = 80;

input group "=== ATR Risk Geometry ==="
input int    InpATR_Period   = 14;
input double InpSL_ATR       = 1.2;
input double InpTP_ATR       = 2.5;
input double InpPartial_ATR  = 1.3;
input double InpPartialPct   = 50.0;
input double InpMinRR        = 1.4;

input group "=== Filters ==="
input bool   InpAllowBuy     = true;
input bool   InpAllowSell    = true;
input int    InpMinScore     = 55;
input double InpMinMom       = 0.20;
input bool   InpOnlyNewBar   = true;
input bool   InpGold0300SAST = false;
input int    InpSAST_UTC     = 2;

input group "=== Safety ==="
input bool   InpSkipHighVol  = true;
input bool   InpCloseOnOpp   = false;
input string InpComment      = "ApexEdge";

input group "=== Branding ==="
input bool   InpShowPanel    = true;

CTrade   trade;
int      g_digits = 0;
datetime g_lastBar = 0;
string   g_prefix = "AE_";

int OnInit()
{
   g_digits = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   trade.SetExpertMagicNumber(InpMagic);
   trade.SetDeviationInPoints(40);
   trade.SetTypeFillingBySymbol(_Symbol);
   if(InpShowPanel) DrawBrandPanel();
   Print("══════════════════════════════════════");
   Print(" APEXEDGE Micro Intelligence v2.00");
   Print(" © ", InpAuthor);
   Print(" Symbol=", _Symbol, " Magic=", InpMagic);
   Print(" Mode=", EnumToString(InpMode));
   Print("══════════════════════════════════════");
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   ObjectsDeleteAll(0, g_prefix);
   Comment("");
   Print("ApexEdge EA stopped. © ", InpAuthor);
}

void OnTick()
{
   if(InpShowPanel) DrawBrandPanel();
   if(!IsTradeAllowed()) return;
   ManagePartials();
   if(InpOnlyNewBar)
   {
      datetime t = iTime(_Symbol, PERIOD_M5, 0);
      if(t == g_lastBar) return;
      g_lastBar = t;
   }
   if(CountPositions() >= InpMaxPositions) return;
   if((int)SymbolInfoInteger(_Symbol, SYMBOL_SPREAD) > InpMaxSpreadPts) return;
   if(InpGold0300SAST && IsGoldSymbol() && !InGoldWindowSAST()) return;
   Signal sig = BuildAdaptiveSignal();
   if(sig.dir == 0 || sig.score < InpMinScore) return;
   if(sig.dir > 0 && !InpAllowBuy) return;
   if(sig.dir < 0 && !InpAllowSell) return;
   if(InpCloseOnOpp) CloseOpposite(sig.dir);
   OpenTrade(sig);
}

struct Signal
{
   int    dir;
   double entry, sl, tp, partial;
   int    score;
   string strategy;
   string reason;
};

Signal EmptySig(string why)
{
   Signal s;
   s.dir=0; s.entry=0; s.sl=0; s.tp=0; s.partial=0; s.score=0;
   s.strategy=""; s.reason=why;
   return s;
}

Signal BuildAdaptiveSignal()
{
   double atr = ATRVal(PERIOD_M5, InpATR_Period, 1);
   if(atr <= 0) return EmptySig("no ATR");
   if(InpSkipHighVol)
   {
      double a5 = ATRVal(PERIOD_M5, InpATR_Period, 1);
      double a15 = ATRVal(PERIOD_M15, InpATR_Period, 1);
      if(a5 > 0 && a15 > 0 && a5 > a15 * 1.8)
         return EmptySig("HIGH_VOL skip");
   }
   string regime = DetectRegime();
   ENUM_AE_MODE mode = InpMode;
   if(mode == MODE_ADAPTIVE)
   {
      if(IsGoldSymbol() && (regime == "RANGING" || regime == "UNCERTAIN" || regime == "LOW_VOL"))
         mode = MODE_GOLD_SWEEP;
      else if(IsBtcSymbol() && (regime == "BREAKOUT" || regime == "CONSOLIDATING"))
         mode = MODE_BTC_BREAKOUT;
      else if(regime == "TRENDING_BULL" || regime == "TRENDING_BEAR" || regime == "HIGH_VOL")
         mode = MODE_MOMENTUM;
      else if(IsGoldSymbol())
         mode = MODE_GOLD_SWEEP;
      else if(IsBtcSymbol())
         mode = MODE_BTC_BREAKOUT;
      else
         mode = MODE_MOMENTUM;
   }
   Signal s;
   if(mode == MODE_GOLD_SWEEP) s = StrategyGoldSweep(atr);
   else if(mode == MODE_BTC_BREAKOUT) s = StrategyBtcBreakout(atr);
   else s = StrategyMomentum(atr);
   if(s.dir != 0 && !RROk(s.entry, s.sl, s.tp))
      return EmptySig("RR fail");
   return s;
}

string DetectRegime()
{
   double a5 = ATRVal(PERIOD_M5, 14, 1);
   double a15 = ATRVal(PERIOD_M15, 14, 1);
   double momH = MomPct(PERIOD_H1, 5);
   int biasH = StructBias(PERIOD_H1);
   int bias15 = StructBias(PERIOD_M15);
   if(a5 > 0 && a15 > 0 && a5 > a15 * 1.6) return "HIGH_VOL";
   if(a5 > 0 && a15 > 0 && a5 < a15 * 0.55) return "LOW_VOL";
   double hi = 0, lo = 1e100;
   for(int i = 2; i <= 13; i++)
   {
      hi = MathMax(hi, iHigh(_Symbol, PERIOD_M15, i));
      lo = MathMin(lo, iLow(_Symbol, PERIOD_M15, i));
   }
   double c1 = iClose(_Symbol, PERIOD_M15, 1);
   if(c1 > hi || c1 < lo) return "BREAKOUT";
   double range = hi - lo;
   if(a15 > 0 && range < a15 * 6) return "CONSOLIDATING";
   if(biasH == 1 && momH > 0.15) return "TRENDING_BULL";
   if(biasH == -1 && momH < -0.15) return "TRENDING_BEAR";
   if(bias15 == 0) return "RANGING";
   return "UNCERTAIN";
}

Signal StrategyMomentum(double atr)
{
   Signal s = EmptySig("momentum watch");
   double mom15 = MomPct(PERIOD_M15, 5);
   double momH  = MomPct(PERIOD_H1, 5);
   int biasH = StructBias(PERIOD_H1);
   int bias15 = StructBias(PERIOD_M15);
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   int score = 0;
   if(mom15 >= InpMinMom && momH >= 0 && biasH != -1)
   {
      score = 40;
      if(biasH == 1) score += 18;
      if(bias15 == 1) score += 12;
      if(mom15 > 0.35) score += 10;
      if(momH > 0.15) score += 8;
      score += 12;
      if(score >= InpMinScore)
      {
         s.dir = 1; s.entry = ask;
         s.sl = ND(ask - atr * InpSL_ATR);
         s.partial = ND(ask + atr * InpPartial_ATR);
         s.tp = ND(ask + atr * InpTP_ATR);
         s.score = score; s.strategy = "MOMENTUM";
         s.reason = StringFormat("MOMENTUM BUY mom15=%.2f", mom15);
      }
   }
   else if(mom15 <= -InpMinMom && momH <= 0 && biasH != 1)
   {
      score = 40;
      if(biasH == -1) score += 18;
      if(bias15 == -1) score += 12;
      if(mom15 < -0.35) score += 10;
      if(momH < -0.15) score += 8;
      score += 12;
      if(score >= InpMinScore)
      {
         s.dir = -1; s.entry = bid;
         s.sl = ND(bid + atr * InpSL_ATR);
         s.partial = ND(bid - atr * InpPartial_ATR);
         s.tp = ND(bid - atr * InpTP_ATR);
         s.score = score; s.strategy = "MOMENTUM";
         s.reason = StringFormat("MOMENTUM SELL mom15=%.2f", mom15);
      }
   }
   return s;
}

Signal StrategyGoldSweep(double atr)
{
   Signal s = EmptySig("sweep watch");
   double swingHi = SwingHigh(PERIOD_M15, 2, 2, 1);
   double swingLo = SwingLow(PERIOD_M15, 2, 2, 1);
   if(swingHi <= 0 || swingLo <= 0) return s;
   double lastC = iClose(_Symbol, PERIOD_M5, 1);
   double lastO = iOpen(_Symbol, PERIOD_M5, 1);
   double lastH = iHigh(_Symbol, PERIOD_M5, 1);
   double lastL = iLow(_Symbol, PERIOD_M5, 1);
   int bias5 = StructBias(PERIOD_M5);
   int bias15 = StructBias(PERIOD_M15);
   double mom5 = MomPct(PERIOD_M5, 5);
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   bool sweptLow = false, sweptHigh = false;
   for(int i = 1; i <= 8; i++)
   {
      if(iLow(_Symbol, PERIOD_M5, i) < swingLo - atr * 0.05) sweptLow = true;
      if(iHigh(_Symbol, PERIOD_M5, i) > swingHi + atr * 0.05) sweptHigh = true;
   }
   bool rejectLow  = sweptLow  && lastC > swingLo && lastC > lastO;
   bool rejectHigh = sweptHigh && lastC < swingHi && lastC < lastO;
   bool expansion = (lastH - lastL) > atr * 1.8;
   int score = 0;
   if(rejectLow && !expansion && mom5 > -0.05 && (bias5 == 1 || bias15 == 1 || mom5 > 0.08))
   {
      score = 62;
      if(bias5 == 1) score += 18; else score += 10;
      score += (int)MathMin(15, MathMax(0, mom5 * 40));
      if(bias15 == 1) score += 12; else score += 5;
      score += 23;
      if(score >= InpMinScore)
      {
         s.dir = 1; s.entry = ask;
         s.sl = ND(MathMin(swingLo, lastL) - atr * 0.25);
         s.partial = ND(ask + atr * 1.2);
         s.tp = ND(ask + atr * 2.4);
         s.score = score; s.strategy = "GOLD_LIQUIDITY_SWEEP";
         s.reason = "M15 low swept + reject BUY";
      }
   }
   else if(rejectHigh && !expansion && mom5 < 0.05 && (bias5 == -1 || bias15 == -1 || mom5 < -0.08))
   {
      score = 62;
      if(bias5 == -1) score += 18; else score += 10;
      score += (int)MathMin(15, MathMax(0, -mom5 * 40));
      if(bias15 == -1) score += 12; else score += 5;
      score += 23;
      if(score >= InpMinScore)
      {
         s.dir = -1; s.entry = bid;
         s.sl = ND(MathMax(swingHi, lastH) + atr * 0.25);
         s.partial = ND(bid - atr * 1.2);
         s.tp = ND(bid - atr * 2.4);
         s.score = score; s.strategy = "GOLD_LIQUIDITY_SWEEP";
         s.reason = "M15 high swept + reject SELL";
      }
   }
   return s;
}

Signal StrategyBtcBreakout(double atr)
{
   Signal s = EmptySig("breakout watch");
   double rHi = 0, rLo = 1e100;
   for(int i = 4; i <= 20; i++)
   {
      rHi = MathMax(rHi, iHigh(_Symbol, PERIOD_M15, i));
      rLo = MathMin(rLo, iLow(_Symbol, PERIOD_M15, i));
   }
   if(rHi <= rLo) return s;
   bool brokeUp = false, brokeDn = false;
   for(int i = 1; i <= 3; i++)
   {
      double c = iClose(_Symbol, PERIOD_M15, i);
      if(c > rHi) brokeUp = true;
      if(c < rLo) brokeDn = true;
   }
   double lastC = iClose(_Symbol, PERIOD_M5, 1);
   double lastO = iOpen(_Symbol, PERIOD_M5, 1);
   double lastL = iLow(_Symbol, PERIOD_M5, 1);
   double lastH = iHigh(_Symbol, PERIOD_M5, 1);
   double mom5 = MomPct(PERIOD_M5, 5);
   int biasH = StructBias(PERIOD_H1);
   double mid = (rHi + rLo) / 2.0;
   if(MathAbs(lastC - mid) > atr * 4) return EmptySig("extended");
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   int score = 0;
   if(brokeUp)
   {
      bool near = lastC <= rHi + atr * 0.35 && lastC >= rHi - atr * 0.5;
      bool hold = lastC >= rHi - atr * 0.15 && lastC > lastO;
      bool closeBeyond = iClose(_Symbol, PERIOD_M15, 1) > rHi;
      if(closeBeyond && near && hold && mom5 > 0.05)
      {
         score = 80 + (int)MathMin(15, mom5 * 35);
         if(biasH == 1) score += 12; else score += 6;
         score += 33;
         if(score >= InpMinScore)
         {
            s.dir = 1; s.entry = ask;
            s.sl = ND(MathMin(rHi, lastL) - atr * 0.3);
            s.partial = ND(ask + atr * 1.3);
            s.tp = ND(ask + atr * 2.6);
            s.score = score; s.strategy = "BTC_BREAKOUT_RETEST";
            s.reason = "break up + retest BUY";
         }
      }
   }
   else if(brokeDn)
   {
      bool near = lastC >= rLo - atr * 0.35 && lastC <= rLo + atr * 0.5;
      bool hold = lastC <= rLo + atr * 0.15 && lastC < lastO;
      bool closeBelow = iClose(_Symbol, PERIOD_M15, 1) < rLo;
      if(closeBelow && near && hold && mom5 < -0.05)
      {
         score = 80 + (int)MathMin(15, -mom5 * 35);
         if(biasH == -1) score += 12; else score += 6;
         score += 33;
         if(score >= InpMinScore)
         {
            s.dir = -1; s.entry = bid;
            s.sl = ND(MathMax(rLo, lastH) + atr * 0.3);
            s.partial = ND(bid - atr * 1.3);
            s.tp = ND(bid - atr * 2.6);
            s.score = score; s.strategy = "BTC_BREAKOUT_RETEST";
            s.reason = "break down + retest SELL";
         }
      }
   }
   return s;
}

double ND(double v) { return NormalizeDouble(v, g_digits); }
bool RROk(double entry, double sl, double tp)
{
   double risk = MathAbs(entry - sl);
   double reward = MathAbs(tp - entry);
   if(risk <= 0) return false;
   return (reward / risk) >= InpMinRR;
}
double ATRVal(ENUM_TIMEFRAMES tf, int period, int shift)
{
   int h = iATR(_Symbol, tf, period);
   if(h == INVALID_HANDLE) return 0;
   double buf[]; ArraySetAsSeries(buf, true);
   if(CopyBuffer(h, 0, shift, 1, buf) < 1) { IndicatorRelease(h); return 0; }
   double v = buf[0]; IndicatorRelease(h); return v;
}
double MomPct(ENUM_TIMEFRAMES tf, int barsBack)
{
   double c0 = iClose(_Symbol, tf, 1);
   double cN = iClose(_Symbol, tf, barsBack + 1);
   if(cN == 0) return 0;
   return ((c0 - cN) / cN) * 100.0;
}
int StructBias(ENUM_TIMEFRAMES tf)
{
   double h1 = SwingHigh(tf, 2, 2, 1);
   double h0 = SwingHigh(tf, 2, 2, 2);
   double l1 = SwingLow(tf, 2, 2, 1);
   double l0 = SwingLow(tf, 2, 2, 2);
   if(h1==0||h0==0||l1==0||l0==0) return 0;
   if(h1 > h0 && l1 > l0) return 1;
   if(h1 < h0 && l1 < l0) return -1;
   return 0;
}
double SwingHigh(ENUM_TIMEFRAMES tf, int left, int right, int which)
{
   int found = 0;
   for(int i = right + 1; i < 100; i++)
   {
      bool isH = true; double px = iHigh(_Symbol, tf, i);
      for(int j = i - left; j <= i + right; j++)
      { if(j == i) continue; if(iHigh(_Symbol, tf, j) >= px) { isH = false; break; } }
      if(isH) { found++; if(found == which) return px; }
   }
   return 0;
}
double SwingLow(ENUM_TIMEFRAMES tf, int left, int right, int which)
{
   int found = 0;
   for(int i = right + 1; i < 100; i++)
   {
      bool isL = true; double px = iLow(_Symbol, tf, i);
      for(int j = i - left; j <= i + right; j++)
      { if(j == i) continue; if(iLow(_Symbol, tf, j) <= px) { isL = false; break; } }
      if(isL) { found++; if(found == which) return px; }
   }
   return 0;
}
bool IsGoldSymbol()
{
   string s = _Symbol; StringToUpper(s);
   return (StringFind(s, "XAU") >= 0 || StringFind(s, "GOLD") >= 0);
}
bool IsBtcSymbol()
{
   string s = _Symbol; StringToUpper(s);
   return (StringFind(s, "BTC") >= 0 || StringFind(s, "BITCOIN") >= 0);
}
bool InGoldWindowSAST()
{
   datetime now = TimeGMT() + InpSAST_UTC * 3600;
   MqlDateTime dt; TimeToStruct(now, dt);
   return (dt.hour >= 2 && dt.hour <= 5);
}
double CalcLot(double slPrice, int dir)
{
   if(InpFixedLot > 0) return MathMin(InpFixedLot, InpMaxLot);
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   double riskMoney = equity * (InpRiskPercent / 100.0);
   double price = (dir > 0) ? SymbolInfoDouble(_Symbol, SYMBOL_ASK) : SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double slDist = MathAbs(price - slPrice);
   if(slDist <= 0) return 0.01;
   double tickSize = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
   double tickValue = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);
   if(tickSize <= 0 || tickValue <= 0) return 0.01;
   double lossPerLot = (slDist / tickSize) * tickValue;
   if(lossPerLot <= 0) return 0.01;
   double lot = riskMoney / lossPerLot;
   double step = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   double minLot = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double maxLot = MathMin(SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX), InpMaxLot);
   if(step <= 0) step = 0.01;
   lot = MathFloor(lot / step) * step;
   if(lot < minLot) lot = minLot;
   if(lot > maxLot) lot = maxLot;
   return NormalizeDouble(lot, 2);
}
void OpenTrade(const Signal &sig)
{
   double lot = CalcLot(sig.sl, sig.dir);
   if(lot <= 0) return;
   trade.SetExpertMagicNumber(InpMagic);
   string cmt = StringFormat("%s|%s|sc%d", InpComment, sig.strategy, sig.score);
   bool ok = false;
   if(sig.dir > 0) ok = trade.Buy(lot, _Symbol, 0, sig.sl, sig.tp, cmt);
   else ok = trade.Sell(lot, _Symbol, 0, sig.sl, sig.tp, cmt);
   if(ok) Print("ApexEdge OPEN ", (sig.dir>0?"BUY":"SELL"), " ", sig.strategy, " lot=", lot, " | ", sig.reason);
   else Print("ApexEdge fail ", trade.ResultRetcode(), " ", trade.ResultRetcodeDescription());
}
int CountPositions()
{
   int n = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) != _Symbol) continue;
      if((int)PositionGetInteger(POSITION_MAGIC) != InpMagic) continue;
      n++;
   }
   return n;
}
void CloseOpposite(int dir)
{
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) != _Symbol) continue;
      if((int)PositionGetInteger(POSITION_MAGIC) != InpMagic) continue;
      long type = PositionGetInteger(POSITION_TYPE);
      if(dir > 0 && type == POSITION_TYPE_SELL) trade.PositionClose(ticket);
      if(dir < 0 && type == POSITION_TYPE_BUY) trade.PositionClose(ticket);
   }
}
void ManagePartials()
{
   if(InpPartialPct <= 0 || InpPartialPct >= 100) return;
   double atr = ATRVal(PERIOD_M5, InpATR_Period, 0);
   if(atr <= 0) return;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) != _Symbol) continue;
      if((int)PositionGetInteger(POSITION_MAGIC) != InpMagic) continue;
      double open = PositionGetDouble(POSITION_PRICE_OPEN);
      double vol  = PositionGetDouble(POSITION_VOLUME);
      long type   = PositionGetInteger(POSITION_TYPE);
      double bid  = SymbolInfoDouble(_Symbol, SYMBOL_BID);
      double ask  = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
      string cmt  = PositionGetString(POSITION_COMMENT);
      if(StringFind(cmt, "|P") >= 0) continue;
      double target = (type == POSITION_TYPE_BUY) ? open + atr * InpPartial_ATR : open - atr * InpPartial_ATR;
      bool hit = (type == POSITION_TYPE_BUY) ? (bid >= target) : (ask <= target);
      if(!hit) continue;
      double closeVol = NormalizeDouble(vol * (InpPartialPct / 100.0), 2);
      double minLot = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
      if(closeVol < minLot) continue;
      if(vol - closeVol < minLot - 1e-8) continue;
      if(trade.PositionClosePartial(ticket, closeVol))
         Print("ApexEdge PARTIAL ", closeVol, " ticket ", ticket);
   }
}
bool IsTradeAllowed()
{
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)) return false;
   if(!MQLInfoInteger(MQL_TRADE_ALLOWED)) return false;
   if(!AccountInfoInteger(ACCOUNT_TRADE_ALLOWED)) return false;
   return true;
}

void DrawBrandPanel()
{
   string bg = g_prefix + "bg";
   if(ObjectFind(0, bg) < 0)
   {
      ObjectCreate(0, bg, OBJ_RECTANGLE_LABEL, 0, 0, 0);
      ObjectSetInteger(0, bg, OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, bg, OBJPROP_XDISTANCE, 12);
      ObjectSetInteger(0, bg, OBJPROP_YDISTANCE, 22);
      ObjectSetInteger(0, bg, OBJPROP_XSIZE, 268);
      ObjectSetInteger(0, bg, OBJPROP_YSIZE, 100);
      ObjectSetInteger(0, bg, OBJPROP_BGCOLOR, clrBlack);
      ObjectSetInteger(0, bg, OBJPROP_BORDER_TYPE, BORDER_FLAT);
      ObjectSetInteger(0, bg, OBJPROP_COLOR, clrRed);
      ObjectSetInteger(0, bg, OBJPROP_WIDTH, 1);
      ObjectSetInteger(0, bg, OBJPROP_BACK, false);
      ObjectSetInteger(0, bg, OBJPROP_SELECTABLE, false);

      ObjectCreate(0, g_prefix + "ae", OBJ_RECTANGLE_LABEL, 0, 0, 0);
      ObjectSetInteger(0, g_prefix + "ae", OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, g_prefix + "ae", OBJPROP_XDISTANCE, 20);
      ObjectSetInteger(0, g_prefix + "ae", OBJPROP_YDISTANCE, 32);
      ObjectSetInteger(0, g_prefix + "ae", OBJPROP_XSIZE, 36);
      ObjectSetInteger(0, g_prefix + "ae", OBJPROP_YSIZE, 28);
      ObjectSetInteger(0, g_prefix + "ae", OBJPROP_BGCOLOR, clrRed);
      ObjectSetInteger(0, g_prefix + "ae", OBJPROP_BORDER_TYPE, BORDER_FLAT);
      ObjectSetInteger(0, g_prefix + "ae", OBJPROP_COLOR, clrRed);
      ObjectSetInteger(0, g_prefix + "ae", OBJPROP_SELECTABLE, false);

      ObjectCreate(0, g_prefix + "aetxt", OBJ_LABEL, 0, 0, 0);
      ObjectSetInteger(0, g_prefix + "aetxt", OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, g_prefix + "aetxt", OBJPROP_XDISTANCE, 25);
      ObjectSetInteger(0, g_prefix + "aetxt", OBJPROP_YDISTANCE, 36);
      ObjectSetString(0, g_prefix + "aetxt", OBJPROP_TEXT, "AE");
      ObjectSetInteger(0, g_prefix + "aetxt", OBJPROP_COLOR, clrWhite);
      ObjectSetInteger(0, g_prefix + "aetxt", OBJPROP_FONTSIZE, 12);
      ObjectSetString(0, g_prefix + "aetxt", OBJPROP_FONT, "Arial Bold");

      ObjectCreate(0, g_prefix + "title", OBJ_LABEL, 0, 0, 0);
      ObjectSetInteger(0, g_prefix + "title", OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, g_prefix + "title", OBJPROP_XDISTANCE, 64);
      ObjectSetInteger(0, g_prefix + "title", OBJPROP_YDISTANCE, 30);
      ObjectSetString(0, g_prefix + "title", OBJPROP_TEXT, "APEXEDGE");
      ObjectSetInteger(0, g_prefix + "title", OBJPROP_COLOR, clrWhite);
      ObjectSetInteger(0, g_prefix + "title", OBJPROP_FONTSIZE, 12);
      ObjectSetString(0, g_prefix + "title", OBJPROP_FONT, "Arial Bold");

      ObjectCreate(0, g_prefix + "sub", OBJ_LABEL, 0, 0, 0);
      ObjectSetInteger(0, g_prefix + "sub", OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, g_prefix + "sub", OBJPROP_XDISTANCE, 64);
      ObjectSetInteger(0, g_prefix + "sub", OBJPROP_YDISTANCE, 48);
      ObjectSetString(0, g_prefix + "sub", OBJPROP_TEXT, "MICRO INTELLIGENCE");
      ObjectSetInteger(0, g_prefix + "sub", OBJPROP_COLOR, clrSilver);
      ObjectSetInteger(0, g_prefix + "sub", OBJPROP_FONTSIZE, 8);

      ObjectCreate(0, g_prefix + "copy", OBJ_LABEL, 0, 0, 0);
      ObjectSetInteger(0, g_prefix + "copy", OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, g_prefix + "copy", OBJPROP_XDISTANCE, 20);
      ObjectSetInteger(0, g_prefix + "copy", OBJPROP_YDISTANCE, 78);
      ObjectSetString(0, g_prefix + "copy", OBJPROP_TEXT, "© Rinoko Blessing Makaringe");
      ObjectSetInteger(0, g_prefix + "copy", OBJPROP_COLOR, clrDimGray);
      ObjectSetInteger(0, g_prefix + "copy", OBJPROP_FONTSIZE, 8);

      ObjectCreate(0, g_prefix + "status", OBJ_LABEL, 0, 0, 0);
      ObjectSetInteger(0, g_prefix + "status", OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, g_prefix + "status", OBJPROP_XDISTANCE, 20);
      ObjectSetInteger(0, g_prefix + "status", OBJPROP_YDISTANCE, 96);
      ObjectSetInteger(0, g_prefix + "status", OBJPROP_COLOR, clrLime);
      ObjectSetInteger(0, g_prefix + "status", OBJPROP_FONTSIZE, 8);
   }
   ObjectSetString(0, g_prefix + "status", OBJPROP_TEXT,
      StringFormat("Mode %s | Magic %d | © ApexEdge", EnumToString(InpMode), InpMagic));
}
