"""
ApexEdge MT5 Gateway — live quotes from your XM / MetaTrader 5 terminal.
Run on the SAME Windows PC where MT5 is open and logged in.
"""
from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Any, Dict, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

# Always load .env from THIS folder (not wherever you ran the command from)
_BASE = Path(__file__).resolve().parent
_ENV_PATH = _BASE / ".env"
load_dotenv(_ENV_PATH)
load_dotenv()  # also allow system env

try:
    import MetaTrader5 as mt5
except ImportError:
    mt5 = None  # type: ignore

GATEWAY_KEY = (os.getenv("MT5_GATEWAY_KEY") or "").strip()
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "8000"))
ALLOWED = [
    o.strip()
    for o in (os.getenv("ALLOWED_ORIGINS") or "*").split(",")
    if o.strip()
]

SYMBOL_CANDIDATES = {
    "XAUUSD": ["GOLD", "XAUUSD", "GOLD.s", "XAUUSDm", "GOLD24-7"],
    "NAS100": ["US100Cash", "NAS100", "US100", "USTECm", "NAS100.s"],
    "US30": ["US30Cash", "US30", "DJ30", "US30.s", "WallStreet30"],
    "GER30": ["GER40Cash", "GER30", "DE40", "GER40", "DAX40"],
    "BTCUSD": ["BTCUSD", "BTCUSDm", "Bitcoin", "BTCUSD.s"],
}

app = FastAPI(title="ApexEdge MT5 Gateway", version="1.0.1")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED if ALLOWED != ["*"] else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_mt5_ready = False
_symbol_map: Dict[str, str] = {}


def require_key(
    authorization: Optional[str] = Header(None),
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
):
    key = (os.getenv("MT5_GATEWAY_KEY") or GATEWAY_KEY or "").strip()
    if not key:
        raise HTTPException(
            500,
            "MT5_GATEWAY_KEY not set. Create file mt5-gateway/.env with line: MT5_GATEWAY_KEY=your_key then restart run_gateway.bat",
        )
    token = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    elif x_api_key:
        token = x_api_key.strip()
    if token != key:
        raise HTTPException(401, "Invalid or missing API key")


def init_mt5() -> bool:
    global _mt5_ready, _symbol_map
    if mt5 is None:
        return False
    if _mt5_ready:
        return True

    path = (os.getenv("MT5_PATH") or "").strip() or None
    login = (os.getenv("MT5_LOGIN") or "").strip()
    password = (os.getenv("MT5_PASSWORD") or "").strip()
    server = (os.getenv("MT5_SERVER") or "").strip()

    ok = mt5.initialize(path) if path else mt5.initialize()
    if not ok:
        return False

    if login and password and server:
        try:
            login_i = int(login)
        except ValueError:
            login_i = login  # type: ignore
        mt5.login(login_i, password=password, server=server)

    _symbol_map = {}
    for our, candidates in SYMBOL_CANDIDATES.items():
        for name in candidates:
            info = mt5.symbol_info(name)
            if info is not None:
                mt5.symbol_select(name, True)
                _symbol_map[our] = name
                break
    _mt5_ready = True
    return True


def tick_to_quote(our: str, broker_sym: str) -> Dict[str, Any]:
    tick = mt5.symbol_info_tick(broker_sym)
    info = mt5.symbol_info(broker_sym)
    if tick is None:
        return {"ok": False, "error": "no tick", "source": "mt5", "feed": broker_sym}

    price = (
        (float(tick.bid) + float(tick.ask)) / 2.0
        if tick.bid and tick.ask
        else float(tick.last or tick.bid or tick.ask)
    )
    prev = None
    pct = 0.0
    change = 0.0
    if info is not None and getattr(info, "session_open", 0):
        prev = float(info.session_open)
        if prev:
            change = price - prev
            pct = (change / prev) * 100.0

    bias = "NEUTRAL"
    if pct <= -0.35:
        bias = "SELL"
    elif pct >= 0.35:
        bias = "BUY"
    elif pct < -0.1:
        bias = "SELL bias"
    elif pct > 0.1:
        bias = "BUY bias"

    return {
        "ok": True,
        "price": price,
        "bid": float(tick.bid),
        "ask": float(tick.ask),
        "prevClose": prev,
        "change": change,
        "pct": pct,
        "bias": bias,
        "feed": broker_sym,
        "source": "mt5",
        "time": int(tick.time) if tick.time else None,
    }


@app.on_event("startup")
def on_startup():
    key = (os.getenv("MT5_GATEWAY_KEY") or "").strip()
    print("=== ApexEdge MT5 Gateway ===")
    print("Folder:", _BASE)
    print(".env path:", _ENV_PATH, "exists:", _ENV_PATH.is_file())
    print("MT5_GATEWAY_KEY set:", bool(key), "(len=%d)" % len(key) if key else "")
    if not key:
        print("WARNING: Create .env in this folder with: MT5_GATEWAY_KEY=your_key")
    init_mt5()
    print("MT5 ready:", _mt5_ready, "symbols:", _symbol_map)


@app.get("/health")
def health():
    connected = False
    account = None
    key_ok = bool((os.getenv("MT5_GATEWAY_KEY") or GATEWAY_KEY or "").strip())
    if mt5 is not None:
        if not _mt5_ready:
            init_mt5()
        ti = mt5.terminal_info()
        connected = ti is not None and bool(getattr(ti, "connected", False))
        ai = mt5.account_info()
        if ai:
            account = {
                "login": ai.login,
                "server": ai.server,
                "balance": ai.balance,
                "equity": ai.equity,
                "company": ai.company,
            }
    return {
        "ok": True,
        "mt5_connected": connected,
        "key_configured": key_ok,
        "env_file": str(_ENV_PATH),
        "env_file_exists": _ENV_PATH.is_file(),
        "symbols_mapped": _symbol_map,
        "account": account,
        "ts": time.time(),
    }


@app.get("/quotes")
def quotes(_: None = Depends(require_key)):
    if mt5 is None:
        raise HTTPException(503, "MetaTrader5 package not installed")
    if not _mt5_ready and not init_mt5():
        raise HTTPException(503, "MT5 not initialized — is the terminal open?")

    out: Dict[str, Any] = {}
    for our in SYMBOL_CANDIDATES:
        broker = _symbol_map.get(our)
        if not broker:
            for name in SYMBOL_CANDIDATES[our]:
                if mt5.symbol_info(name) is not None:
                    mt5.symbol_select(name, True)
                    _symbol_map[our] = name
                    broker = name
                    break
        if not broker:
            out[our] = {"ok": False, "error": "symbol not found on this broker", "source": "mt5"}
            continue
        out[our] = tick_to_quote(our, broker)

    return {
        "ok": True,
        "provider": "mt5",
        "quotes": out,
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host=HOST, port=PORT, reload=False)
