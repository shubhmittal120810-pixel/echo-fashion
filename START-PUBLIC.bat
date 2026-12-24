@echo off
title ECHO - Temporary Public Link
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install it from https://nodejs.org and try again.
  echo For an offline preview, double-click ECHO-standalone.html instead.
  pause
  exit /b 1
)

if not exist ".tools\cloudflared.exe" (
  echo Downloading cloudflared for the temporary public link...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "New-Item -ItemType Directory -Force -Path '.tools' | Out-Null; Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile '.tools\cloudflared.exe'"
  if not exist ".tools\cloudflared.exe" (
    echo Could not download cloudflared. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

echo.
echo Starting ECHO server at http://localhost:3001 ...
start "ECHO - Local Server" cmd /k "node server.js"

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process 'http://localhost:3001/'"

echo Starting temporary public tunnel...
echo.
echo IMPORTANT: The https://....trycloudflare.com address below is TEMPORARY.
echo It works only while this laptop is ON and this window stays open.
echo When you close the laptop, visitors will get Cloudflare Error 1033.
echo For an always-on website, deploy to a host such as Render - see README.md.
echo.
".tools\cloudflared.exe" tunnel --url http://localhost:3001 --no-autoupdate
pause
