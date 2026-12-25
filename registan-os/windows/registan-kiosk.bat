@echo off
rem Registan OS kiosk launcher. Opens full-screen in Edge; if closed or it
rem crashes, relaunches right away. Chiqish: Alt+F4, keyin yana ochiladi --
rem butunlay yopish uchun Vazifalar menejeridan (agar yoqilgan bo'lsa) yoki
rem ushbu .bat o'rnatilgan Startup yorlig'ini o'chirish kerak.
:loop
start /wait "" msedge --kiosk "%~dp0index.html" --kiosk-printing --allow-file-access-from-files --edge-kiosk-type=fullscreen --no-first-run --disable-translate --noerrdialogs --disable-infobars
goto loop
