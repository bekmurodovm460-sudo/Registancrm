# Kompyuterlarni masofadan boshqarish

CRM sahifasi `web/pc.html` → Supabase → har bir Windows 10/11 kompyuteridagi `agent.ps1` (har 10 soniyada so'raydi).

## Bir marta: serverni sozlash
1. `supabase/migrations/064_pc_agent.sql` ni SQL Editor'da ishga tushiring.
2. O'zingizga ruxsat bering (shaxsiy email hisobingiz, umumiy "Platforma" hisobi ishlamaydi):
   `insert into public.crm_pc_operators(user_id) select id from auth.users where email = 'EMAIL';`
3. `supabase functions deploy pc-agent --no-verify-jwt`

## Har bir kompyuter
1. `pc.html` → "Ulash kodi" (15 daqiqa amal qiladi, bir marta ishlaydi).
2. Shu papkani kompyuterga ko'chirib, `ornatish.bat` ni ishga tushiring va kodni kiriting.

Agent shu Windows foydalanuvchisi kirganda ishlaydi, soat yonida belgisi ko'rinib turadi.
Olib tashlash: `ochirish.bat`. Faqat o'zingizga tegishli yoki egasi rozi bo'lgan kompyuterlarga o'rnating.

2 daqiqa ichida olinmagan buyruq bekor bo'ladi.

## Kuzatuv
`pc.html` → kompyuter → "Tarix": ochilgan saytlar (Chrome, Edge, Yandex, Opera, Brave, Firefox), ochilgan dasturlar,
Downloads papkasidagi yangi fayllar. 30 kun saqlanadi. Parol, klaviatura, ekran surati va yozishma matni olinmaydi.

Cheklovlar: inkognito rejimidagi saytlar ko'rinmaydi; boshqa papkaga saqlangan fayllar ko'rinmaydi;
Windows foydalanuvchisi agentni Task Manager orqali to'xtatishi mumkin.

O'quvchi va xodimlarni kuzatuv borligi haqida oldindan ogohlantiring (e'lon yoki shartnomada).
