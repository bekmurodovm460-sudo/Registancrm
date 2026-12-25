@echo off
rem Registan OS ni to'liq ekranda ochadi (Windows, Microsoft Edge). Chiqish: Alt+F4
start "" msedge --kiosk "%~dp0index.html" --edge-kiosk-type=fullscreen --no-first-run
