@echo off
rem Shu faylni ikki marta bosing - boshqa hech narsa qilish shart emas.
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File "%~dp0install-simple.ps1"
echo.
echo Tugadi. Bu oynani yopishingiz mumkin.
pause >nul
