# ApexEdge Decision System

**Built by Rinoko Blessing Makaringe**

Focused high-impact news decision system built around a clear style:

- **HIGH Fakeout Risk** → Start with **1 position only**
- **LOW / MEDIUM Fakeout Risk** → Controlled or full size allowed

Live site: [apexedge-two.vercel.app](https://apexedge-two.vercel.app)

---

## Current Features (v2.1)

- Curated next high-impact decision card with countdown & status
- Symbol Decision Board with live prices (via secure `/api/price` proxy)
- Risk & Position Size Calculator
- Live high-impact economic calendar (via `/api/calendar`)
- Fallback curated calendar if live feed is unavailable
- Clean dark UI, mobile-friendly

---

## API Keys Status

| Key | Source | Status |
|-----|--------|--------|
| Price data (`b5d30d0a...`) | Twelve Data | **Working** — used in `/api/price` |
| Economic calendar (`281809d4...`) | BusinessQuant | **Invalid** on tested endpoints (`data.businessquant.com`). Live calendar currently uses a free public high-impact feed instead. |

**Security:** Keys are kept server-side in Vercel serverless functions. Recommended: set `TWELVE_DATA_KEY` as a Vercel Environment Variable and remove the fallback string from `api/price.js`.

---

## Your Trading Style (Built-In)

| Fakeout Risk | Action |
|--------------|--------|
| HIGH | 1 position only at the start. Wait for the opposite spike, then scale. |
| MEDIUM / LOW | Controlled or full size allowed. |

---

© 2026 Rinoko Blessing Makaringe. Informational tool only. Not financial advice.
