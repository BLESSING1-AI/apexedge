# ApexEdge AI — AETHER X Intelligence

Signal-only multi-market web terminal for phone and desktop browsers.

## Product

- Watchlist with search, add/remove, saved in the browser
- Markets board for forex, metals, indices, crypto and energy
- AETHER X signals (confidence ≥ 75, RR ≥ 1.8)
- Chart with EMA 9/21/50, RSI, ATR, CRT and plan levels
- News trading desk: high-impact calendar, SAST countdowns, rule signals, optional Grok signals
- Chart Grok read, multi-timeframe bias, signal journal
- Desk: SAST session clock, economic calendar, ZAR position size, price alerts, playbook

## Local

```bash
npm test
npm run dev
```

Open http://127.0.0.1:3000

## Deploy

Vercel Hobby: one serverless function (`api/[...path].js`) serves every `/api/*` route.

Optional: `TWELVE_DATA_API_KEY` if public feeds fail.
AI: `GEMINI_API_KEY` is required for AI briefing, news signals, trade advice, and chart reads. Optional fallbacks: `XAI_API_KEY`, `GROQ_API_KEY`, and `GEMINI_API_KEY_GOLD`. Without an AI key, news still shows calendar, countdowns and rule-based signals.

Signals are not financial advice.
