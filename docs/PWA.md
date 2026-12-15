# ApexEdge AI — PWA & Notifications

## App identity

| Field | Value |
|-------|--------|
| Name | ApexEdge AI |
| Short name | ApexEdge |
| Subtitle | AETHER X Intelligence |
| Theme | Dark terminal + gold accents (`#d4a017`) |
| Display | `standalone` |

## Install

### Android (Chrome)
1. Open the site over HTTPS.
2. Menu → **Install app** / **Add to Home screen**, or accept the install banner.
3. Launch from the home-screen icon (standalone).

### iPhone / iPad (Safari)
1. Open the site in **Safari** (not in-app browsers).
2. Share → **Add to Home Screen**.
3. Confirm name **ApexEdge**.
4. Open from the home screen for standalone mode.

### Desktop (Chrome / Edge)
1. Address bar install icon, or Menu → **Install ApexEdge AI**.

## Manifest & icons

- `manifest.webmanifest` — app metadata and shortcuts
- Icons served via `/api/icon?size=N` with Vercel rewrites from `/icons/icon-*.png`
- Apple touch: `/icons/apple-touch-icon.png` → 180px mark

## Service worker

- File: `sw.js` (cache version `ae-pwa-v7-aether`)
- Caches: shell assets only (manifest, icons, offline page)
- **Never caches** `/api/ohlc`, `/api/price`, `/api/aether-scan`, `/api/signals`, etc.
- Offline navigations show `offline.html`

## Web Push (optional)

Server endpoints already exist under `/api/push`.

### Required environment variables (Vercel)

```
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:you@example.com
PUSH_SECRET=long-random-string
```

Optional durable store:

```
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
```

Without VAPID keys, `/api/push?action=vapid-public` returns `configured: false`. Local `Notification` alerts still work after permission is granted; **remote push will not**.

Generate VAPID keys (once):

```bash
npx web-push generate-vapid-keys
```

Also install the dependency on the deployment if not present:

```bash
npm install web-push
```

### Client flow
1. User grants notification permission.
2. Service worker registers.
3. Client fetches public VAPID key and subscribes.
4. POST subscription to `/api/push?action=subscribe`.
5. Server sends via `/api/push?action=send` with `X-Push-Secret` (for new XAU/BTC signals, TP/SL, expiry).

## Security

- API keys stay on the server.
- Push send endpoint protected by `PUSH_SECRET` (except explicit test payloads).
- Signal-only: no broker execution routes are enabled.

## Verification checklist

- [ ] `GET /manifest.webmanifest` returns JSON with name ApexEdge AI
- [ ] `GET /icons/icon-192.png` returns PNG
- [ ] `GET /sw.js` registers without error
- [ ] Lighthouse / DevTools → Application → Manifest + SW
- [ ] Offline: navigates to offline page; price APIs return 503 JSON
- [ ] Install prompt appears on supported Chromium browsers
