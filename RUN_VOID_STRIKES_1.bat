@echo off
title VOID STRIKES 1
cd /d "%~dp0"
echo ============================================
echo   VOID STRIKES 1 - ENTER THE BATTLE
echo ============================================
echo Stopping any old VOID STRIKES server...
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
echo Installing required package (first time only)...
python -m pip install -q -r requirements.txt
echo Opening game in your browser...
start "" http://localhost:8765
echo Server running. Keep this window open while playing.
echo Press Ctrl+C to stop.
python backend\server.py
pause
