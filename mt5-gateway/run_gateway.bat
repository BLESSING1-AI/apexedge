@echo off
cd /d "%~dp0"
echo Working folder: %CD%
if not exist ".env" (
  echo.
  echo ERROR: .env file missing in this folder.
  echo Creating template .env - edit it and put your key.
  echo MT5_GATEWAY_KEY=paste_your_key_here> .env
  echo HOST=0.0.0.0>> .env
  echo PORT=8000>> .env
  echo.
  echo Opened notepad - replace paste_your_key_here then save, close notepad, run this bat again.
  notepad .env
  pause
  exit /b 1
)
if not exist .venv (
  python -m venv .venv
  call .venv\Scripts\activate
  pip install -r requirements.txt
) else (
  call .venv\Scripts\activate
)
echo Starting gateway from %CD%
python main.py
pause
