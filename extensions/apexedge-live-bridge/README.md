# ApexEdge Live Market Bridge v1.1

Automatic collection of **visible** live prices from pages **you open** in desktop Chrome.

## Automated sources

| Source | Method |
|--------|--------|
| TradingView chart page | Rendered DOM only (not private APIs) |
| MT5 Web Terminal | Market Watch / quote DOM |
| Custom CSS selectors | Your authorized page |

## NOT automated

- XM **desktop** MT5 app (not in browser)
- Private TradingView sockets
- Bypassing login / DRM / anti-bot

## Setup

1. Vercel: `BRIDGE_TOKEN` + redeploy
2. Load unpacked extension from this folder
3. Open TradingView or MT5 Web with your symbol
4. Connect + Start collecting
5. Phone reads ApexEdge website Quotes

When Chrome closes, ticks go STALE and `/api/price` falls back to MT5/Twelve.
