# ApexEdge Decision System

**Built by:** Rinoko Blessing Makaringe

## Features

- **Event Mode** – High-impact news with Fakeout Risk → 1 position only vs Full size
- **Daily Signals** – Gold, NAS100, GER30, BTCUSD, US30 in real price levels
- **Gap Trading** – Friday close strategy (your proven method)
- **Action Alert** – Top banner that changes on Friday / weekend
- **Auto-remove past events**
- **AI ready** – Gemini + Groq + OpenRouter free models
- **Telegram ready** – Instant alerts

---

## How to add your API keys

1. Go to Vercel → your project → **Settings → Environment Variables**
2. Add these:

| Variable | Where to get it |
|----------|-----------------|
| `GROQ_API_KEY` | https://console.groq.com (free) |
| `GEMINI_API_KEY` | https://aistudio.google.com (free) |
| `OPENROUTER_API_KEY` | https://openrouter.ai (free models) |
| `AI_PROVIDER` | `groq` or `gemini` or `openrouter` |
| `TELEGRAM_BOT_TOKEN` | Create bot with @BotFather on Telegram |
| `TELEGRAM_CHAT_ID` | Your chat / channel ID |

3. After saving → **Redeploy**

---

## API Endpoints already in the repo

- `POST /api/ai` – AI analysis (Gemini / Groq / OpenRouter)
- `POST /api/telegram` – Send Telegram alert

---

## Socials

- Instagram: https://www.instagram.com/blessing_2reall
- TikTok: https://www.tiktok.com/@blessing_2reall

© 2026 Rinoko Blessing Makaringe. All rights reserved.
Informational tool only. Not financial advice.
