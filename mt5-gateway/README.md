# ApexEdge MT5 Gateway

**Production-ready execution bridge** between ApexEdge and MetaTrader 5.

Runs on a **Windows machine / VPS** where the MetaTrader 5 terminal is installed and logged into your broker.

```
ApexEdge Web App  →  ApexEdge Backend  →  This Gateway  →  MT5 Terminal  →  Broker
```

## Requirements

- Windows 10/11 or Windows Server (MT5 is Windows-only)
- MetaTrader 5 terminal installed and logged in (demo first)
- Python 3.10+

## Quick start

```bat
cd mt5-gateway
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python generate_key.py
copy .env.example .env
notepad .env
run_gateway.bat
```

Open http://localhost:8000/health

## Auth

```
Authorization: Bearer <MT5_GATEWAY_KEY>
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | /health | Health + MT5 status |
| GET | /api/connection | Connection details |
| GET | /api/account | Balance, equity, margin |
| GET | /api/positions | Open positions |
| GET | /api/orders | Pending orders |
| GET | /api/symbols | Available symbols |
| GET | /api/tick/{symbol} | Bid/ask/spread |
| POST | /api/orders | Place market order |
| POST | /api/positions/{ticket}/close | Close position |
| POST | /api/positions/{ticket}/modify | Modify SL/TP |
| GET | /api/trading/status | Mode + kill switch |
| POST | /api/trading/mode | DISABLED / MANUAL / AUTO |
| POST | /api/trading/kill-switch | Emergency stop |

Default trading mode: **DISABLED**

Never claims success unless MT5 confirms.

© 2026 Rinoko Blessing Makaringe
