# ApexEdge AI — AETHER X Intelligence

**Signal-only · Autonomous · Multi-timeframe · Institutional-style**

Built by Rinoko Blessing Makaringe

---

## Status (aether-x-rebuild branch)

### Completed
- [x] Phase 1 — Repository audit
- [x] Phase 2 — Execution lockdown (MT5 + TradeMux order endpoints return 403)
- [x] Instrument restriction: **XAUUSD + BTCUSD only** for signal generation
- [x] Deterministic indicator library (`lib/indicators.js`) — EMA, RSI, MACD, ATR
- [x] Market structure engine (`lib/structure.js`) — swings, BOS, CHoCH, FVG, equal highs/lows
- [x] AETHER X strategy engine (`lib/aether-strategy.js`) — multi-TF confluence, min 75 conf, min 1.8R

### In progress / Next
- [ ] Wire strategy engine into scanner API
- [ ] Persistent signal storage + lifecycle
- [ ] Risk / multi-target planner (0.25% default)
- [ ] Autonomous scheduled scanner
- [ ] Dashboard redesign
- [ ] Android APK
- [ ] Full test suite

---

## Hard Rules

1. **Signal-only** — never places broker orders.
2. Only **XAUUSD** and **BTCUSD** generate signals.
3. Minimum confidence **75/100**.
4. Minimum reward-to-risk **1.8**.
5. Closed-candle confirmation only.
6. NO TRADE is a valid and preferred outcome when conditions are not met.

---

## Core Libraries

| Path | Purpose |
|------|--------|
| `lib/indicators.js` | EMA 9/21/50/200, RSI, MACD, ATR |
| `lib/structure.js` | Swings, BOS, CHoCH, FVG, liquidity |
| `lib/aether-strategy.js` | Multi-TF confluence scoring + signal decision |
| `config/symbols.js` | XAUUSD + BTCUSD only |

---

## Environment

See `.env.example`. Never commit secrets.

Required for full operation:
- Market data provider keys (as configured)
- Optional: `GEMINI_API_KEY` for AI review
- Optional: Supabase for auth/persistence

---

## Deployment

Primary: Vercel (existing project).

Branch `aether-x-rebuild` is the development line. Do not merge to `main` until Phase 9 acceptance criteria are met.

---

© 2026 Rinoko Blessing Makaringe · Not financial advice · Signal-only platform
