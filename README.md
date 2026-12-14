# ApexEdge AI — AETHER X Intelligence

**Signal-only · Autonomous · Multi-timeframe · Institutional-style**

Built by Rinoko Blessing Makaringe

---

## Status (`aether-x-rebuild` branch)

### Completed this phase
- [x] Phase 1 — Repository audit
- [x] Phase 2 — Execution lockdown (MT5 + TradeMux → 403)
- [x] Instruments restricted to **XAUUSD + BTCUSD** for signals
- [x] `lib/indicators.js` — EMA, RSI, MACD, ATR
- [x] `lib/structure.js` — swings, BOS, CHoCH, FVG, equal highs/lows
- [x] `lib/aether-strategy.js` — multi-TF confluence, min **75** conf, min **1.8R**
- [x] `lib/risk-planner.js` — TP1/TP2/TP3 = 1R/2R/3R, 40/30/30, **0.25%** total risk
- [x] `lib/signal-store.js` — lifecycle, dedupe, expiry, Redis+memory
- [x] `api/aether-scan.js` — real OHLC H4/H1/M15 (+M5) → strategy → optional publish
- [x] `api/signals.js` — list/get active & history
- [x] Unit tests: **18 passed, 0 failed** (`npm test`)

### Next
- [ ] Cron / GitHub Action autonomous scan
- [ ] Dashboard integration of AETHER signals
- [ ] Performance analytics
- [ ] Android APK

---

## Hard rules

1. **Signal-only** — never places broker orders.
2. Only **XAUUSD** and **BTCUSD** generate signals.
3. Minimum confidence **75/100**.
4. Minimum reward-to-risk **1.8** (strategy gate).
5. Closed-candle confirmation; stale/insufficient data → **NO_TRADE**.
6. Total hypothetical risk default **0.25%** of equity (not per target).

---

## API

| Endpoint | Purpose |
|----------|--------|
| `GET/POST /api/aether-scan?symbol=XAUUSD\|BTCUSD\|ALL` | Run multi-TF analysis |
| `POST /api/aether-scan` `{ "symbol":"ALL", "publish":true }` | Scan + persist (protect with `CRON_SECRET`) |
| `GET /api/signals?symbol=ALL&status=ACTIVE` | Active signals |
| `GET /api/signals?id=sig_xxx` | One signal |
| `GET /api/ohlc?symbol=XAUUSD&tf=H1` | OHLC (existing) |

---

## Tests

```bash
npm test
# or
node tests/aether-core.test.js
```

Last run: **18 passed, 0 failed**.

---

## Environment

See `.env.example`. Optional: `UPSTASH_REDIS_*` for durable signals, `CRON_SECRET` for publish protection, market data keys as already configured.

---

© 2026 Rinoko Blessing Makaringe · Not financial advice · Signal-only platform
