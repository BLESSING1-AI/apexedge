# ApexEdge — Micro Intelligence

**Built by:** Rinoko Blessing Makaringe

## What is live on the website

- Event Mode (fakeout-aware position plan)
- Daily Signals (price levels)
- Gap Trading
- **Gemini AI** — event analysis (bias, fakeout, plan, expected move)
- Professional dark UI

## Gemini API key (the only AI key you need)

1. Get a key: https://aistudio.google.com/apikey  
2. Vercel → Project → Settings → Environment Variables  
3. Add:

| Name | Value |
|------|--------|
| `GEMINI_API_KEY` | your Gemini key |

4. Redeploy  

### What Gemini is used for

When you click **Analyse Event** on the site, Gemini:

1. Reads the next high-impact event (e.g. FOMC)  
2. Returns **BIAS**, **FAKEOUT** (HIGH/MEDIUM/LOW), **PLAN** (1 position vs full size), **MOVE**, and **REASON**  
3. Supports your real trading style (fakeout-first, then add size)

No other AI providers are required.

## MT5 Gateway

The `mt5-gateway/` folder is the real Windows/VPS execution bridge.  
It is **not** required for the website to work. Use it only when you are ready to connect a live/demo MT5 terminal.

© 2026 Rinoko Blessing Makaringe. Informational only. Not financial advice.
