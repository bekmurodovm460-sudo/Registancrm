@echo off
rem Registan PC agentini joriy Windows foydalanuvchisiga o'rnatish
set "D=%LOCALAPPDATA%\RegistanAgent"
set /p CODE=Ulash kodini kiriting: 
mkdir "%D%" 2>nul
copy /y "%~dp0agent.ps1" "%D%\agent.ps1" >nul
copy /y "%~dp0monitor.ps1" "%D%\monitor.ps1" >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%D%\agent.ps1" -Code "%CODE%"
if errorlevel 1 goto xato
reg add HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v RegistanAgent /f /d "powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"%D%\agent.ps1\"" >nul
start "" powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%D%\agent.ps1"
echo Tayyor.
pause
exit /b
:xato
echo Ulanmadi. Kodni tekshiring.
pause
