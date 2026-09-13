# ApexEdge — Micro Intelligence

**Built by:** Rinoko Blessing Makaringe

Professional trading decision system with Event Mode, Daily Signals, Gap Trading, and MT5 execution gateway architecture.

---

## Current Architecture

```
ApexEdge Frontend (index.html + app.js)
        ↓
Vercel Serverless APIs (/api/*)
        ↓
MT5 Execution Gateway (YOU must deploy)
        ↓
MT5 Terminal / EA  or  MetaAPI
        ↓
Broker
```

A browser **cannot** log into MetaTrader 5 directly.  
Real trade execution requires a secure gateway.

---

## What is fully working now

- Event Mode (fakeout risk → position plan)
- Daily Signals (price levels)
- Gap Trading section
- Action Alert / countdown
- Auto-remove past events
- Professional dark UI
- AI endpoints (Gemini / Groq / OpenRouter)
- Telegram notifier endpoint
- **MT5 Connection UI + status + risk controls + trading modes + kill switch**
- Backend stubs that correctly report `GATEWAY_NOT_CONFIGURED` until you deploy a gateway

## What requires external configuration

1. **MT5 Execution Gateway** (required for live connection & trade execution)
   - Option A: VPS running MetaTrader 5 + Expert Advisor that listens on HTTPS
   - Option B: Commercial bridge (e.g. MetaAPI)
2. Set on Vercel:
   - `MT5_GATEWAY_URL`
   - `MT5_GATEWAY_KEY`
3. Optional AI / Telegram keys (already documented)

---

## Environment Variables (Vercel)

| Variable | Purpose |
|----------|---------|
| `GROQ_API_KEY` | AI (recommended) |
| `GEMINI_API_KEY` | AI |
| `OPENROUTER_API_KEY` | AI |
| `AI_PROVIDER` | `groq` / `gemini` / `openrouter` |
| `TELEGRAM_BOT_TOKEN` | Alerts |
| `TELEGRAM_CHAT_ID` | Alerts |
| `MT5_GATEWAY_URL` | Your secure gateway base URL |
| `MT5_GATEWAY_KEY` | Shared secret with the gateway |

---

## Security

- MT5 passwords are **never** stored in the frontend, localStorage, GitHub, or Vercel env of the web app.
- Credentials are forwarded only to the gateway you control and are cleared from the form immediately.
- No fake balances or fake “trade executed” messages.
- Emergency Kill Switch forces MONITOR mode.

---

## How to run locally

```bash
npx vercel dev
```

## Deploy

Push to `main` → Vercel auto-deploys (already linked).

---

© 2026 Rinoko Blessing Makaringe. Informational only. Not financial advice.
