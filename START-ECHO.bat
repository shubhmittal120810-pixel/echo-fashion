@echo off
title ECHO - Wear Your Own Story
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js is not installed on this PC.
  echo For the full site, install Node.js from https://nodejs.org and run this file again.
  echo For an instant offline preview, just double-click ECHO-standalone.html instead.
  echo.
  pause
  exit /b 1
)

rem Open the browser shortly after the server starts.
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process 'http://localhost:3001/'"

echo.
echo Starting ECHO at http://localhost:3001 ...
echo Keep this window open while using the site. Press Ctrl+C to stop.
echo.
node server.js
pause
