@echo off
echo ApexEdge MT5 Gateway
if not exist .env (
  echo ERROR: .env missing. Copy .env.example to .env
  pause
  exit /b 1
)
if not exist .venv (
  python -m venv .venv
)
call .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
pause
