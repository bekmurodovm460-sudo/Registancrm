@echo off
chcp 65001 >nul
echo === Telefon agenti: o'rnatish (Windows) ===
winget install -e --id Python.Python.3.12 --accept-source-agreements --accept-package-agreements
winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
winget install -e --id Google.PlatformTools --accept-source-agreements --accept-package-agreements
echo.
echo Endi shu oynani YOPING, yangi oyna ochib install2.bat ni ishga tushiring.
pause
