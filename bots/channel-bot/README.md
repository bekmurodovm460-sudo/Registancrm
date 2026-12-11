# Kanal boshqaruv boti (aiogram 3)

Telegram kanallarini to'liq boshqaradi: rejalashtirilgan postlar, RSS avto-postlash, qo'shilish so'rovlarini qabul qilish, muhokama guruhida spam o'chirish va statistika. Barchasi bot ichidagi admin panel orqali.

## Ishga tushirish
1. @BotFather'dan bot yarating, tokenni oling. O'z Telegram ID'ngizni @userinfobot'dan oling.
2. `cp .env.example .env` va to'ldiring (`BOT_TOKEN`, `ADMIN_IDS`).
3. ```
   pip install -r requirements.txt
   export $(grep -v '^#' .env | xargs) && python main.py
   ```
   Yoki Docker: `docker build -t channel-bot . && docker run --env-file .env -v $PWD/data:/data -e DB_PATH=/data/bot.db channel-bot`
4. Botni kanalga **admin** qiling (post joylash + a'zolarni qo'shish huquqi), botga `/start` yozing → «Kanallar → Kanal qo'shish».

## Imkoniyatlar
- **Yangi post**: matn/rasm/video/fayl, formatlash, URL tugma, «hozir» yoki `25.12.2026 18:30` ga rejalash; «Rejalar»da bekor qilish.
- **RSS**: manba + ixtiyoriy kalit so'zlar filtri; faqat yangi yozuvlar joylanadi (`FEED_INTERVAL` soniyada tekshiriladi).
- **Moderatsiya**: join-request avto-qabul + salomlashuv xabari; muhokama guruhida `/linkgroup <kanal_id>` (guruh admini yozadi), so'ng havola/stop-so'zlarni avtomatik o'chirish (bot guruhda admin bo'lishi kerak).
- **Statistika**: a'zolar soni (soatiga), kunlik qo'shilgan/chiqqanlar.

Bot long-polling ishlatadi — doimiy ishlaydigan joyda (VPS, Render Background Worker, Docker) ishga tushiring. `DB_PATH` ni doimiy diskka qo'ying.
