# ApexEdge Decision System

**Built by Rinoko Blessing Makaringe**

A focused high-impact news decision system designed around a clear trading style:

- **HIGH Fakeout Risk** → Start with **1 position only**
- **LOW / MEDIUM Fakeout Risk** → Controlled or full size allowed

Live site: [apexedge-two.vercel.app](https://apexedge-two.vercel.app)

---

## What's New in v2

- Live prices via secure serverless proxy (API key no longer exposed in frontend)
- Risk & Position Size Calculator
- Better event status (Upcoming / Entry window / Live / Released)
- Improved Symbol Decision Board with live quotes
- Cleaner UI and clearer hierarchy
- Security improved (keys moved server-side)

---

## How to use

1. Open the live site or open `index.html` locally
2. Check the **Next High-Impact Decision** card
3. Use the **Risk Calculator** to size the first position correctly
4. Follow the position plan based on Fakeout Risk

---

## Security Notes

- The Twelve Data API key is now protected behind `/api/price` (Vercel serverless function).
- Do **not** put secret keys directly in `app.js` or `index.html`.
- Recommended: Set `TWELVE_DATA_KEY` as an Environment Variable in your Vercel project settings for maximum security.

---

## Your Trading Style (Built-In)

| Fakeout Risk | Action |
|--------------|--------|
| HIGH         | 1 position only at the start. Wait for the opposite spike, then scale. |
| MEDIUM / LOW | Controlled or full size allowed. |

---

© 2026 Rinoko Blessing Makaringe. Informational tool only. Not financial advice.
