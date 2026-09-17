# ApexEdge Live Market Bridge

Chrome extension (Manifest V3) for **personal testing**. Sends authorized market ticks to your deployed ApexEdge.

## Install

1. `chrome://extensions` → Developer mode
2. Load unpacked → this folder
3. Set Vercel env `BRIDGE_TOKEN` and redeploy
4. Popup: server URL + token → Connect → enter MT5 price → Send tick now

## Server

- `POST /api/market/bridge` (auth: `X-Bridge-Token`)
- `GET /api/market/bridge` (freshness status)
- `/api/price` cascade: **Bridge (LIVE)** → MT5 → Twelve Data

Env: `BRIDGE_TOKEN`, optional `BRIDGE_STALE_MS` (default 2000), optional Upstash Redis.

## Notes

- Manual authorized prices only by default (not a scraper).
- STALE ticks are never treated as live by `/api/price`.
- Synthetic ticks are labeled SYNTHETIC.
- Phone reads the website; extension runs on desktop Chrome.
