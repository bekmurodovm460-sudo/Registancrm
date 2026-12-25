@echo off
reg delete HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v RegistanAgent /f >nul 2>nul
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*RegistanAgent\agent.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId }"
rmdir /s /q "%LOCALAPPDATA%\RegistanAgent"
echo Agent olib tashlandi.
pause
