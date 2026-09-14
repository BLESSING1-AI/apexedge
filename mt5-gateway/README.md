# ApexEdge ← XM MT5 live prices

Pull **your broker quotes** (same as the Quotes screen in MT5) into ApexEdge.

```
ApexEdge (Vercel)
      |
      | HTTPS + API key
      v
MT5 Gateway (this folder)   <-- runs on YOUR Windows PC
      |
      | MetaTrader5 Python API
      v
XM MetaTrader 5 terminal (must stay open & logged in)
```

When the PC / gateway is **off**, ApexEdge automatically uses **Twelve Data** then Yahoo.

---

## What you need

1. Windows PC (always-on while trading)
2. **XM MT5** installed, logged in, Market Watch showing GOLD / US100Cash / etc.
3. Python 3.10+ from https://www.python.org (tick **Add to PATH**)
4. Free tunnel so Vercel can reach your PC: **Cloudflare Tunnel** or **ngrok**

---

## Step 1 — Download gateway

On the PC with MT5:

```bat
git clone https://github.com/BLESSING1-AI/apexedge.git
cd apexedge\mt5-gateway
```

Or download the repo ZIP and open the `mt5-gateway` folder.

---

## Step 2 — Install & key

```bat
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python generate_key.py
```

Copy the printed key.

```bat
copy .env.example .env
notepad .env
```

Paste:

```
MT5_GATEWAY_KEY=paste_the_key_here
```

Leave `MT5_LOGIN` / password empty if MT5 is already open and logged into XM.

---

## Step 3 — Start gateway

1. Open **XM MT5** and log in  
2. Double-click `run_gateway.bat`  
3. Browser: http://127.0.0.1:8000/health  
   You should see `"mt5_connected": true` and mapped symbols (GOLD, US100Cash, …)

Test quotes (replace KEY):

```bat
curl -H "X-API-Key: YOUR_KEY" http://127.0.0.1:8000/quotes
```

---

## Step 4 — Expose to the internet (so Vercel can call it)

### Option A — Cloudflare Tunnel (free, recommended)

1. Install cloudflared: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/
2. Run:

```bat
cloudflared tunnel --url http://127.0.0.1:8000
```

3. Copy the `https://....trycloudflare.com` URL

### Option B — ngrok

```bat
ngrok http 8000
```

Copy the `https://....ngrok-free.app` URL

**Keep the tunnel + gateway + MT5 running** while you trade.

---

## Step 5 — Connect ApexEdge (Vercel)

Vercel → project **apexedge-live** → Settings → Environment Variables → Production:

| Name | Value |
|------|--------|
| `MT5_GATEWAY_URL` | `https://your-tunnel-url` (no trailing slash) |
| `MT5_GATEWAY_KEY` | **same** key as in `.env` |
| `TWELVE_DATA_API_KEY` | (keep) backup when PC is off |

Redeploy the project.

---

## Step 6 — Verify

1. Open ApexEdge → **Quotes**  
2. Footer should show `Feed: mt5`  
3. Prices should match your MT5 Market Watch (GOLD, US100Cash, …)

If PC is off → feed falls back to Twelve Data automatically.

---

## XM symbol names

Gateway auto-maps:

| ApexEdge | Tries on XM |
|----------|-------------|
| XAUUSD | GOLD, XAUUSD, GOLD24-7, … |
| NAS100 | US100Cash, NAS100, US100, … |
| US30 | US30Cash, US30, … |
| GER30 | GER40Cash, GER30, DE40, … |
| BTCUSD | BTCUSD, Bitcoin, … |

If a symbol shows "not found", add it to Market Watch in MT5, restart gateway, check `/health` → `symbols_mapped`.

---

## Security

- Never commit `.env`
- Do not share `MT5_GATEWAY_KEY`
- Gateway only needs to read ticks for quotes (no trade placement required for this step)
- Prefer Cloudflare Tunnel / ngrok HTTPS over opening router ports

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `mt5_connected: false` | Open MT5, log in, restart `run_gateway.bat` |
| symbol not found | Right-click Market Watch → Show all → enable GOLD / US100Cash |
| Vercel still Yahoo | Check env names, redeploy, tunnel still running |
| 401 Unauthorized | Key mismatch between `.env` and Vercel |
| Python MetaTrader5 fail | Use 64-bit Python matching 64-bit MT5 |

© 2026 Rinoko Blessing Makaringe
