# Registan OS — Windows

**Markazga tavsiya: `Registan-OS-ornatish.bat`.** Bitta faylni ikki marta
bosish kifoya — ichida kerakli hamma narsa (index.html, agent.ps1,
registan-kiosk.bat) base64 qilib joylashtirilgan, hech narsani alohida
ko'chirish shart emas. Startup papkasiga yorliq qo'shadi va CRM'ga
ulanadigan agentni rejalashtirilgan vazifa sifatida yoqadi. Administrator
huquqi, reestr o'zgarishi kerak emas — Windows hech qanday xavf ostida
qolmaydi. Bekor qilish: `Registan-OS-ochirish.bat`.

`install-simple.ps1` / `uninstall-simple.ps1` / `registan-kiosk.bat` /
`agent.ps1` — yuqoridagi ikkita .bat shulardan avtomatik yasaladi; qo'lda
ishga tushirish ham mumkin (bir nechta faylni birga ko'chirib, PowerShell'da
`install-simple.ps1`ni chaqirib).

**`install.ps1` / `uninstall.ps1` / `registan-shell.vbs` — ILG'OR, XAVFLI
usul, tavsiya etilmaydi.** Windows'ning o'z qobig'ini (explorer.exe)
to'liq almashtiradi va reestrni o'zgartiradi. Sinovda bir marta kompyuterni
qotirib qo'ygan (Safe Mode orqali tiklashga to'g'ri kelgan). Faqat nima
qilayotganini aniq tushungan va zaxira/qayta tiklash yo'lini bilgan holatda
ishlating.
