# ApexEdge AI — AETHER X Intelligence

Professional **signal-only** multi-market web terminal. Open it in a phone or desktop browser.

## Product

- **Watchlist**: search the universe, add / remove symbols (saved in the browser)
- **Markets**: live board for forex, metals, indices, crypto and energy
- **Signals**: AETHER X scan of the watchlist (conf ≥ 75, RR ≥ 1.8)
- **Chart**: candlesticks, EMA 9/21/50, RSI, ATR, CRT and plan levels
- **Desk**: SAST session clock, economic calendar, ZAR position-size calculator, price alerts, playbook

## Markets

Forex majors · Gold/Silver · BTC/ETH/SOL · NAS100/US30/US500/GER30/UK100/JPN225 · WTI/Brent

## Stack

- Static frontend + Vercel serverless APIs
- Public OHLC/quotes: Yahoo, Coinbase, gold-api
- Optional: Twelve Data, Gemini/OpenAI, Telegram, web push, Supabase

## Local

```bash
npm test
npm run dev
```

Open http://127.0.0.1:3000

## Deploy

Production branch: `main` → https://apexedge-live.vercel.app/

The site runs without API keys. Optional keys are listed in `.env.example`.
