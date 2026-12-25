#!/bin/sh
# agent.ps1 -> PrinterAgent.bat (bitta fayl). Ishlatish: ./build.sh <URL> <KEY> [ARDUINO_PORT] > PrinterAgent.bat
URL="$1"; KEY="$2"; PORT="${3:-}"
{
cat <<'HDR'
@echo off
title PrinterGlobus agenti
chcp 65001 >nul
if not exist "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\PrinterAgent.lnk" powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:APPDATA+'\Microsoft\Windows\Start Menu\Programs\Startup\PrinterAgent.lnk'); $s.TargetPath='%~f0'; $s.WorkingDirectory='%~dp0'; $s.Save()"
:loop
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=[IO.File]::ReadAllText('%~f0',[Text.Encoding]::UTF8); Invoke-Expression ($t.Substring($t.IndexOf('#PS'+'START')+8))"
if errorlevel 2 exit /b
timeout /t 10 >nul
goto loop
exit /b
#PSSTART
HDR
sed -e "s#__URL__#$URL#" -e "s#__KEY__#$KEY#" -e "s#\$arduinoPort = ''#\$arduinoPort = '$PORT'#" "$(dirname "$0")/agent.ps1"
}
