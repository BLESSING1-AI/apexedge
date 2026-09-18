# ApexEdge MQL5 Expert Advisor

**ApexEdge_Executor.mq5** — runs on your **XM / Exness / any MT5** terminal using **broker live prices** and places real trades.

## What it does

- Reads **M5 / M15 / H1** on the chart symbol
- **Momentum + market structure** filter (same idea as ApexEdge Edge Select momentum)
- **ATR-based** Stop Loss, Take Profit, and Partial TP
- Risk % of equity (or fixed lot)
- Magic number so it only manages its own trades
- Optional: signal only on new M5 bar (default ON)

## Install (XM or Exness)

1. Open **MetaTrader 5** (desktop).
2. Menu **File → Open Data Folder**.
3. Go to `MQL5/Experts/`.
4. Copy `ApexEdge_Executor.mq5` into that folder.
5. In MT5: **Navigator → Expert Advisors** → right-click → **Refresh**.
6. Open chart: **XAUUSD** (or Gold) or **BTCUSD** — use your broker’s symbol name (e.g. `GOLD`, `XAUUSD.a`).
7. Drag **ApexEdge_Executor** onto the chart.
8. Enable:
   - **Allow Algo Trading** (toolbar button)
   - In EA settings: **Allow live trading**
9. Start on **Demo** first.

## Recommended inputs (Gold)

| Input | Suggested |
|--------|-----------|
| Risk % | 0.5 – 1.0 |
| Max positions | 1 |
| SL ATR | 1.2 |
| TP ATR | 2.5 |
| Partial ATR | 1.3 |
| Max spread points | 50–100 (broker dependent) |
| Only new bar | true |

## Symbol names

Brokers rename symbols:

- XM: often `GOLD` or `XAUUSD`
- Exness: often `XAUUSD` or `XAUUSDm`

Attach the EA to the **exact** symbol you trade.

## Safety

- Demo first for at least a week.
- Not financial advice.
- Past journal stats on the website ≠ future results.
- High-impact news: consider disabling the EA around NFP/FOMC until you add news filter.

## Relation to the website

| Website | EA |
|---------|-----|
| Analysis, calendar, journal, Edge Select | Executes on broker |
| Bridge / Twelve Data quotes | Uses **MT5 broker feed** |
| Signals for you to read | Places trades automatically |

Next upgrade (optional): EA can later poll `https://apexedge-live.vercel.app/api/...` for website confirmation scores via WebRequest.
