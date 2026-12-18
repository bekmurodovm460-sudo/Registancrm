# 🏋️ Sport zal — Telegram bot + CRM

Supabase (baza, funksiyalar) + Netlify (sayt, `web/sport/`). Registan CRM bilan bitta Supabase loyihada ishlashi uchun hamma jadval `gym_*`, funksiyalar `gym-*`.

## Imkoniyatlar
**CRM** (`/sport/`): 📊 boshqaruv · 💵 **Kassa** (abonement sotish, qisman to'lov, chegirma, chiqimlar, kunlik hisobot: kirim/chiqim/naqd qoldiq, usullar bo'yicha) · ⚠️ **Qarzdorlar** (qarzni to'lash — eng eski qarzdan boshlab; botda eslatish) · 👤 a'zolar · ✅ davomat (+ **QR** skaner/kamera) · 💰 to'lovlar · 🏋️ murabbiylar va shaxsiy treninglar (PT) · 💳 tariflar · 📅 jadval · 📢 xabar yuborish · ⚙️ bot, Payme/Click, xodimlar.

**Bot:** telefon bilan ro'yxat · ✅ Keldim · 📋 Abonement va qarz · 🎟 QR kodim · 💳 Tariflar → **Payme/Click** orqali to'lov (abonement avtomatik faollashadi) · 🏋️ Murabbiyga yozilish (kun/soat tanlash, bekor qilish) · 📅 Jadval · eslatmalar (abonement tugashi, PT 1 soat oldin).

**Botda xodim paneli:** xodim botga `/id` yozib raqamini oladi → CRM ⚙️ Sozlamalar → Xodimlar → «Telegram ID». Shundan so'ng botda: 📊 statistika · 💵 kassa va chiqim · ⚠️ qarzdorlar · 🔎 a'zo qidirish (✅ keldi, 💵 abonement sotish, 💳 qarz olish) · ➕ yangi a'zo · 🏋️ bugungi PT. A'zo qo'shimcha: 🧾 to'lovlar tarixi · 📈 tashriflar · 👤 profil · ✍️ fikr (adminga boradi).

**Rollar:** admin (hammasi) · operator va kassir (a'zo, kassa, davomat) · murabbiy (ko'rish, o'z PT'lari) . Birinchi ro'yxatdan o'tgan xodim — admin, keyingilar «kutilmoqda» va admin ⚙️ Sozlamalar'da rol beradi.

**Qarz qanday ishlaydi:** abonement sotilganda `narx` va `hozir to'langan` kiritiladi; farqi qarz. Qarz to'lovi eng eski abonementga taqsimlanadi.

## Joylash
1. Supabase: `sportzal/supabase/migrations/001_gym.sql`, so'ng `002_cron.sql`, `003_bot.sql` (SQL editor yoki `supabase db push`).
2. `insert into gym_secrets values ('functions_url','https://<ref>.supabase.co/functions/v1'),('cron_secret','<tasodifiy-uzun-qator>');`
3. Funksiyalar: `supabase functions deploy gym-bot gym-admin gym-pay --no-verify-jwt` (`sportzal/supabase` papkasidan).
4. Sayt: Netlify `web/` ni joylaydi → `/sport/`. Boshqa Supabase loyiha ishlatsangiz `web/sport/config.js` ni o'zgartiring.
5. Saytda birinchi bo'lib ro'yxatdan o'ting (admin) → ⚙️ Sozlamalar → bot tokeni → «Saqlash va botni ulash».
6. Online to'lov: Payme/Click kabinetida ⚙️ Sozlamalar'da ko'rsatilgan manzillarni kiriting, kalitlarni shu yerga saqlang.

## Eslatma
- Payme/Click integratsiyasi rasmiy hujjat bo'yicha yozilgan, lekin **haqiqiy merchant kalitlari bilan sinab ko'rilmagan** — avval test rejimida (Payme sandbox / Click test) tekshiring. Payme orqali to'langan abonementni qaytarish kassadan qo'lda amalga oshiriladi.
- QR rasmi `api.qrserver.com` orqali yaratiladi (faqat tasodifiy kod uzatiladi).
- Migratsiya Postgres 16 da sinab ko'rildi (sotish, qisman to'lov, qarz taqsimoti, davomat, kassa, RLS rad etishi).

## 📱 A'zolar ilovasi (Android)
- **PWA:** `web/sport/app/` — Chrome'da `/sport/app/` ni oching → ⋮ → «Ilovani o'rnatish». Abonement, «Keldim», QR kod, tariflar (Payme/Click), PT yozilish, jadval, to'lovlar, fikr.
- **Kirish:** telefon raqami → 6 xonali kod botga (@Gymredbull_bot) keladi → seans 60 kun. Avval botda ro'yxatdan o'tish kerak. API: edge function `gym-app` (jadvallar: `004_app.sql`).
- **APK:** GitHub → Actions → **Android APK** → Run workflow → tugagach Artifacts → `redbull-gym-apk` (debug APK, telefonga to'g'ridan-to'g'ri o'rnatiladi). Kod: `sportzal/android` (Capacitor, `uz.redbullgym.app`).
- Play Market uchun release imzosi (keystore) va Google Play hisobi kerak. Hozirgi APK faqat o'zingiz tarqatish uchun.
