@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo.
echo  Registan LC - Print agent o'rnatilmoqda...
echo.
if not exist "config.json" (
  echo  XATO: config.json topilmadi. Zip faylni to'liq oching va qayta urinib ko'ring.
  pause
  exit /b 1
)
if not exist "SumatraPDF.exe" (
  echo  SumatraPDF yuklab olinmoqda...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; $z=Join-Path $env:TEMP 'sumatra.zip'; Invoke-WebRequest -UseBasicParsing -Uri 'https://www.sumatrapdfreader.org/dl/rel/3.5.2/SumatraPDF-3.5.2-64.zip' -OutFile $z; Expand-Archive -Force $z '%~dp0'; Get-ChildItem '%~dp0' -Filter 'SumatraPDF*.exe' | Select-Object -First 1 | Rename-Item -NewName 'SumatraPDF.exe'"
)
if not exist "SumatraPDF.exe" (
  echo  DIQQAT: SumatraPDF yuklanmadi. https://www.sumatrapdfreader.org saytidan portable versiyani
  echo  yuklab, SumatraPDF.exe nomi bilan shu papkaga qo'ying va install.bat ni qayta ishga tushiring.
  pause
  exit /b 1
)
schtasks /Create /TN "RegistanPrint" /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"%~dp0RegistanPrint.ps1\"" /SC ONLOGON /RL LIMITED /F >nul
if errorlevel 1 (
  echo  XATO: avtomatik ishga tushirishni sozlab bo'lmadi.
  pause
  exit /b 1
)
schtasks /Run /TN "RegistanPrint" >nul
echo.
echo  Tayyor! Agent ishga tushdi va kompyuter yoqilganda o'zi ishga tushadi.
echo  Botdagi printer chatida /stat yozing - "onlayn" chiqishi kerak.
echo  Jurnal: %~dp0agent.log
echo.
pause
