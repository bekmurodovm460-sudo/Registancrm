@echo off
cd /d "%~dp0"
:loop
python agent.py
timeout /t 10 >nul
goto loop
