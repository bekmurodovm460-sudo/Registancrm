@echo off
rem Registan OS avtomatik ochilishini butunlay bekor qiladi.
setlocal
title Registan OS ochirilmoqda...
set "ROSTEMP=%TEMP%\registan-uninstall.ps1"
if exist "%ROSTEMP%" del "%ROSTEMP%"
echo $ErrorActionPreference = 'Stop'>>"%ROSTEMP%"
echo $AppDir = "$env:LOCALAPPDATA\RegistanOS">>"%ROSTEMP%"
echo $StartupDir = [Environment]::GetFolderPath('Startup')>>"%ROSTEMP%"
echo Remove-Item "$StartupDir\Registan OS.lnk" -Force -ErrorAction SilentlyContinue>>"%ROSTEMP%"
echo Unregister-ScheduledTask -TaskName 'RegistanOSAgent' -Confirm:$false -ErrorAction SilentlyContinue>>"%ROSTEMP%"
echo Remove-Item -Recurse -Force $AppDir -ErrorAction SilentlyContinue>>"%ROSTEMP%"
echo Write-Host 'Tugadi. Registan OS endi avtomatik ochilmaydi.' -ForegroundColor Green>>"%ROSTEMP%"
echo Read-Host 'Chiqish uchun Enter bosing'>>"%ROSTEMP%"
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROSTEMP%"
del "%ROSTEMP%"
