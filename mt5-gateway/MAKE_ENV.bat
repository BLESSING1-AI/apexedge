@echo off
cd /d "%~dp0"
echo Creating .env in: %CD%
set /p KEY="Paste your MT5_GATEWAY_KEY and press Enter: "
if "%KEY%"=="" (
  echo No key entered.
  pause
  exit /b 1
)
(
echo MT5_GATEWAY_KEY=%KEY%
echo HOST=0.0.0.0
echo PORT=8000
echo ALLOWED_ORIGINS=*
) > .env
echo.
echo DONE. File written:
type .env
echo.
echo Now close any old gateway window, then run run_gateway.bat
pause
