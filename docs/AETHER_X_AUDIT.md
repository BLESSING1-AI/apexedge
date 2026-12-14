# AETHER X Rebuild — Phase 1 Audit & Phase 2 Lockdown

**Branch:** `aether-x-rebuild`  
**Date:** 2026-12-14  
**Status:** Phase 1 complete · Phase 2 (execution lockdown) complete

---

## 1. Repository Architecture (as found)

### Frontend
- `index.html` — dark SPA shell with tabs: Command, Quotes, Signals, Gold 03:00, Events, Gap, Risk ZAR, Journal
- `app.js` — core command centre, live quotes, instrument tabs, NAS 15:30 window logic, daily signal locks
- Event desks: `nfp-desk.js`, `fomc-desk.js`, `cpi-desk.js`, `gap-desk.js`
- `gold-robot.js`, `gold-fvg-ui.js`, `journal.js`, `auth-ui.js`
- PWA: `manifest.webmanifest`

### API (Vercel serverless)
| Path | Purpose |
|------|--------|
| `api/price.js` | Live reference prices |
| `api/ohlc.js` | Historical candles |
| `api/calendar.js` | Economic calendar |
| `api/gold-strategy.js` | Gold strategy logic |
| `api/_fvg-engine.js` | FVG / structure engine |
| `api/gold-fvg.js` | Gold FVG endpoint |
| `api/strategy-engine.js` | Strategy router |
| `api/scanner.js` | Screenshot AI scanner (Gemini/OpenAI) |
| `api/ai.js` | AI helpers |
| `api/push.js` | Push notifications |
| `api/telegram.js` | Telegram bridge |
| `api/public-config.js` | Public config |

### Execution (DISABLED in Phase 2)
| Path | Original role | Status after Phase 2 |
|------|---------------|----------------------|
| `api/mt5/execute.js` | Forward orders to MT5 gateway | **403 EXECUTION_DISABLED** |
| `api/mt5/connect.js` | Broker login proxy | **403 EXECUTION_DISABLED** |
| `api/mt5/account.js` | Account info | **403 EXECUTION_DISABLED** |
| `api/mt5/status.js` | Gateway status | Always reports SIGNAL_ONLY |
| `api/trademux/order.js` | Market buy/sell via TradeMux | **403 EXECUTION_DISABLED** |
| `api/trademux/kill.js` | Close-all / kill switch | **403 EXECUTION_DISABLED** |
| `api/trademux/positions.js` | Open positions | **403 EXECUTION_DISABLED** |
| `api/trademux/account.js` | Account info | **403 EXECUTION_DISABLED** |
| `mql5/ApexEdge_Executor.mq5` | MT5 Expert Advisor | Retained as reference only — not invoked |
| `mt5-gateway/` | Local gateway service | Not used by production API |
| `extensions/apexedge-live-bridge/` | Chrome extension bridge | Not part of server signal path |

### Supported instruments (current)
`app.js` still lists: XAUUSD, NAS100, GER30, BTCUSD, US30  
**Required change:** reduce signal generation to **XAUUSD + BTCUSD only**.

### Auth & storage
- Supabase auth helpers (`lib/supabase-auth.js`)
- Entitlements / usage (`lib/entitlements.js`, `lib/scanner-usage.js`)
- Market store (`lib/market-store.js`)
- No durable signal-history schema yet for full lifecycle tracking

---

## 2. Phase 2 — Execution Lockdown (completed)

All broker execution, connection, account, position and kill endpoints now return:

```json
{
  "ok": false,
  "status": "EXECUTION_DISABLED",
  "code": "SIGNAL_ONLY",
  "message": "ApexEdge is a signal and analysis platform only. Broker trade execution is permanently disabled."
}
```

No request body is forwarded to any gateway. No credentials are accepted.  
The application is **incapable of placing a broker trade** through its API surface.

---

## 3. Gap Analysis vs AETHER X Spec

| Requirement | Current state |
|-------------|---------------|
| XAUUSD + BTCUSD only | Partial — other symbols still in UI |
| Independent Gold & BTC strategy engines | Partial Gold; BTC not fully independent |
| H4 / H1 / M15 hierarchy + closed-candle | Partial (03:00 robot + FVG); needs formal multi-TF engine |
| Indicators (EMA 9/21/50/200, RSI, MACD, ATR…) | Partial |
| Structure / BOS / CHoCH / liquidity / FVG / OB | Present in `_fvg-engine.js` & market-intelligence |
| Min confidence 75, min RR 1.8 | Not enforced as hard gates |
| Multi-target TP1/TP2/TP3 + 0.25% total risk | Risk calc exists; multi-target allocation incomplete |
| Persistent signal lifecycle + outcome tracking | Not present |
| Autonomous server-side scanner (no open browser) | Not present — only screenshot scanner |
| Performance analytics from stored outcomes | Not present |
| Backtesting laboratory | Not present |
| News / session intelligence | Event desks + calendar; needs formal restriction windows |
| Admin control centre | Not present |
| Android APK | Not present |
| Full automated test suite | Not present |

---

## 4. Next implementation order (Phase 3+)

1. Restrict instruments to XAUUSD + BTCUSD in UI and signal paths.
2. Build modular indicator library with deterministic tests.
3. Formal multi-timeframe structure + liquidity + ICT modules.
4. Independent Gold strategy engine (weighted confluence, 75/100, RR ≥ 1.8).
5. Independent BTC strategy engine.
6. Signal object schema + NO TRADE responses.
7. Multi-target planner + 0.25% total risk engine.
8. Durable storage for signals + lifecycle evaluation.
9. Autonomous scheduled scanner (Vercel Cron or GitHub Actions).
10. Dashboard upgrade, analytics, admin centre.
11. Android APK packaging.
12. Full test suite and documentation.

---

## 5. Safety confirmation

- No MT5 / TradeMux order can be placed through the current `aether-x-rebuild` branch API.
- No broker credentials are collected or stored by the disabled endpoints.
- Existing analysis, price, FVG, event-desk and screenshot-scanner features remain available.

*ApexEdge analyzes. ApexEdge decides whether a setup qualifies. ApexEdge publishes and tracks. ApexEdge NEVER executes trades.*
