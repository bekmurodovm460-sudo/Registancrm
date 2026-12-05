@echo off
cd /d "%~dp0"
:loop
powershell -NoProfile -ExecutionPolicy Bypass -File agent.ps1
timeout /t 10 >nul
goto loop
