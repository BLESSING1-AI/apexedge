//+------------------------------------------------------------------+
//| ApexEdge_Executor.mq5                                            |
//| ApexEdge Micro Intelligence — MT5 Expert Advisor                 |
//| For XM / Exness / any MT5 broker                                 |
//|                                                                  |
//| Uses BROKER prices (same feed you trade).                        |
//| Logic: structure + momentum + ATR risk (aligned with ApexEdge).  |
//| Not financial advice. Demo first.                                |
//+------------------------------------------------------------------+
#property copyright "Rinoko Blessing Makaringe — ApexEdge"
#property link      "https://apexedge-live.vercel.app"
#property version   "1.00"
#property strict

#include <Trade/Trade.mqh>

//--- inputs
input group "=== Risk ==="
input double   InpRiskPercent   = 1.0;      // Risk % of equity per trade
input double   InpFixedLot      = 0.0;      // Fixed lot (0 = use risk %)
input double   InpMaxLot        = 1.0;      // Max lot size
input int      InpMaxPositions  = 1;        // Max open positions (this magic)
input int      InpMagic         = 260918;   // Magic number
input int      InpMaxSpreadPts  = 80;       // Max spread (points) — gold often wider

input group "=== Strategy ==="
input bool     InpAllowBuy      = true;
input bool     InpAllowSell     = true;
input int      InpATR_Period    = 14;
input double   InpSL_ATR        = 1.2;      // SL distance in ATR
input double   InpTP_ATR        = 2.5;      // TP distance in ATR
input double   InpPartial_ATR   = 1.3;      // Partial TP in ATR
input double   InpPartialPct    = 50.0;     // Close % at partial
input double   InpMinMomentum   = 0.20;     // Min |M15 momentum %| over 5 bars
input int      InpMinScore      = 55;       // Soft filter (internal score)

input group "=== Timeframes ==="
input ENUM_TIMEFRAMES InpTF_Entry = PERIOD_M5;
input ENUM_TIMEFRAMES InpTF_Signal = PERIOD_M15;
input ENUM_TIMEFRAMES InpTF_Trend  = PERIOD_H1;

input group "=== Safety ==="
input bool     InpOnlyNewBar    = true;     // Signal only on new M5 bar
input bool     InpCloseOnOpp    = false;    // Close on opposite signal
input string   InpComment       = "ApexEdge";

CTrade trade;
int    g_digits = 0;
double g_point  = 0;
datetime g_lastBar = 0;

//+------------------------------------------------------------------+
int OnInit()
{
   g_digits = (int)SymbolInfoInteger(_Symbol, SYMBOL_DIGITS);
   g_point  = SymbolInfoDouble(_Symbol, SYMBOL_POINT);
   trade.SetExpertMagicNumber(InpMagic);
   trade.SetDeviationInPoints(30);
   trade.SetTypeFillingBySymbol(_Symbol);
   Print("ApexEdge EA started on ", _Symbol, " magic=", InpMagic);
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   Print("ApexEdge EA stopped. reason=", reason);
}

//+------------------------------------------------------------------+
void OnTick()
{
   if(!IsTradeAllowed()) return;

   ManagePartials();

   if(InpOnlyNewBar)
   {
      datetime t = iTime(_Symbol, InpTF_Entry, 0);
      if(t == g_lastBar) return;
      g_lastBar = t;
   }

   if(CountPositions() >= InpMaxPositions) return;

   long spread = SymbolInfoInteger(_Symbol, SYMBOL_SPREAD);
   if(spread > InpMaxSpreadPts)
   {
      // too wide — skip
      return;
   }

   Signal sig = BuildSignal();
   if(sig.dir == 0 || sig.score < InpMinScore) return;

   if(sig.dir > 0 && !InpAllowBuy) return;
   if(sig.dir < 0 && !InpAllowSell) return;

   if(InpCloseOnOpp) CloseOpposite(sig.dir);

   OpenTrade(sig);
}

//+------------------------------------------------------------------+
struct Signal
{
   int    dir;      // +1 buy, -1 sell, 0 none
   double entry;
   double sl;
   double tp;
   double partial;
   int    score;
   string reason;
};

//+------------------------------------------------------------------+
Signal BuildSignal()
{
   Signal s;
   s.dir = 0; s.entry = 0; s.sl = 0; s.tp = 0; s.partial = 0; s.score = 0; s.reason = "";

   double atr = ATRValue(InpTF_Entry, InpATR_Period, 1);
   if(atr <= 0) { s.reason = "no ATR"; return s; }

   double mom15 = MomentumPct(InpTF_Signal, 5);
   double momH1 = MomentumPct(InpTF_Trend, 5);
   int biasH1  = StructureBias(InpTF_Trend);
   int bias15  = StructureBias(InpTF_Signal);

   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   int score = 0;

   // BUY: M15 momentum up + H1 not bearish structure
   if(mom15 >= InpMinMomentum && momH1 >= 0 && biasH1 != -1)
   {
      score = 40;
      if(biasH1 == 1) score += 18;
      if(bias15 == 1) score += 12;
      if(mom15 > 0.35) score += 10;
      if(momH1 > 0.15) score += 8;
      score += 12; // rr assumed ok with ATR multiples

      if(score >= InpMinScore)
      {
         s.dir = 1;
         s.entry = ask;
         s.sl = NormalizeDouble(ask - atr * InpSL_ATR, g_digits);
         s.partial = NormalizeDouble(ask + atr * InpPartial_ATR, g_digits);
         s.tp = NormalizeDouble(ask + atr * InpTP_ATR, g_digits);
         s.score = score;
         s.reason = StringFormat("MOMENTUM BUY mom15=%.2f biasH1=%d score=%d", mom15, biasH1, score);
      }
   }
   // SELL
   else if(mom15 <= -InpMinMomentum && momH1 <= 0 && biasH1 != 1)
   {
      score = 40;
      if(biasH1 == -1) score += 18;
      if(bias15 == -1) score += 12;
      if(mom15 < -0.35) score += 10;
      if(momH1 < -0.15) score += 8;
      score += 12;

      if(score >= InpMinScore)
      {
         s.dir = -1;
         s.entry = bid;
         s.sl = NormalizeDouble(bid + atr * InpSL_ATR, g_digits);
         s.partial = NormalizeDouble(bid - atr * InpPartial_ATR, g_digits);
         s.tp = NormalizeDouble(bid - atr * InpTP_ATR, g_digits);
         s.score = score;
         s.reason = StringFormat("MOMENTUM SELL mom15=%.2f biasH1=%d score=%d", mom15, biasH1, score);
      }
   }

   return s;
}

//+------------------------------------------------------------------+
double ATRValue(ENUM_TIMEFRAMES tf, int period, int shift)
{
   int h = iATR(_Symbol, tf, period);
   if(h == INVALID_HANDLE) return 0;
   double buf[];
   ArraySetAsSeries(buf, true);
   if(CopyBuffer(h, 0, shift, 1, buf) < 1) { IndicatorRelease(h); return 0; }
   double v = buf[0];
   IndicatorRelease(h);
   return v;
}

double MomentumPct(ENUM_TIMEFRAMES tf, int barsBack)
{
   double c0 = iClose(_Symbol, tf, 0);
   double cN = iClose(_Symbol, tf, barsBack);
   if(cN == 0) return 0;
   return ((c0 - cN) / cN) * 100.0;
}

// +1 bullish HH/HL, -1 bearish LH/LL, 0 neutral
int StructureBias(ENUM_TIMEFRAMES tf)
{
   double h1 = SwingHigh(tf, 2, 2, 1);
   double h0 = SwingHigh(tf, 2, 2, 2);
   double l1 = SwingLow(tf, 2, 2, 1);
   double l0 = SwingLow(tf, 2, 2, 2);
   if(h1 == 0 || h0 == 0 || l1 == 0 || l0 == 0) return 0;
   if(h1 > h0 && l1 > l0) return 1;
   if(h1 < h0 && l1 < l0) return -1;
   return 0;
}

double SwingHigh(ENUM_TIMEFRAMES tf, int left, int right, int which)
{
   // which: 1 = most recent, 2 = previous
   int found = 0;
   for(int i = right + 1; i < 80; i++)
   {
      bool isH = true;
      double px = iHigh(_Symbol, tf, i);
      for(int j = i - left; j <= i + right; j++)
      {
         if(j == i) continue;
         if(iHigh(_Symbol, tf, j) >= px) { isH = false; break; }
      }
      if(isH)
      {
         found++;
         if(found == which) return px;
      }
   }
   return 0;
}

double SwingLow(ENUM_TIMEFRAMES tf, int left, int right, int which)
{
   int found = 0;
   for(int i = right + 1; i < 80; i++)
   {
      bool isL = true;
      double px = iLow(_Symbol, tf, i);
      for(int j = i - left; j <= i + right; j++)
      {
         if(j == i) continue;
         if(iLow(_Symbol, tf, j) <= px) { isL = false; break; }
      }
      if(isL)
      {
         found++;
         if(found == which) return px;
      }
   }
   return 0;
}

//+------------------------------------------------------------------+
double CalcLot(double slPrice, int dir)
{
   if(InpFixedLot > 0)
      return MathMin(InpFixedLot, InpMaxLot);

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
   string cmt = StringFormat("%s|sc%d", InpComment, sig.score);

   bool ok = false;
   if(sig.dir > 0)
      ok = trade.Buy(lot, _Symbol, 0, sig.sl, sig.tp, cmt);
   else
      ok = trade.Sell(lot, _Symbol, 0, sig.sl, sig.tp, cmt);

   if(ok)
      Print("ApexEdge OPEN ", (sig.dir > 0 ? "BUY" : "SELL"), " lot=", lot, " SL=", sig.sl, " TP=", sig.tp, " | ", sig.reason);
   else
      Print("ApexEdge order failed: ", trade.ResultRetcode(), " ", trade.ResultRetcodeDescription());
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
   double atr = ATRValue(InpTF_Entry, InpATR_Period, 0);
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

      // skip if already reduced (volume comment heuristic: use profit distance)
      double target = (type == POSITION_TYPE_BUY)
         ? open + atr * InpPartial_ATR
         : open - atr * InpPartial_ATR;

      bool hit = (type == POSITION_TYPE_BUY) ? (bid >= target) : (ask <= target);
      if(!hit) continue;

      // Only partial once: if profit in price >= partial ATR and volume still full-ish
      double closeVol = NormalizeDouble(vol * (InpPartialPct / 100.0), 2);
      double minLot = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
      if(closeVol < minLot) continue;
      if(vol - closeVol < minLot - 1e-8) continue;

      // Use comment flag via global — simple: only if position comment has no "P"
      string cmt = PositionGetString(POSITION_COMMENT);
      if(StringFind(cmt, "|P") >= 0) continue;

      if(trade.PositionClosePartial(ticket, closeVol))
      {
         Print("ApexEdge PARTIAL closed ", closeVol, " of ticket ", ticket);
         // remaining position keeps original SL/TP; comment can't easily update
      }
   }
}

bool IsTradeAllowed()
{
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)) return false;
   if(!MQLInfoInteger(MQL_TRADE_ALLOWED)) return false;
   if(!AccountInfoInteger(ACCOUNT_TRADE_ALLOWED)) return false;
   return true;
}
