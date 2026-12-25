# O'quv markazlar uchun CRM

Ko'p markazli: har bir markaz faqat o'z ma'lumotini ko'radi (Postgres RLS).
Interfeys: `web/markaz/`. Baza: `markaz/schema.sql`.

## Sinab ko'rish (demo)

`web/markaz/config.js` bo'sh bo'lsa demo rejim ishlaydi, ma'lumotlar faqat brauzerda qoladi.

    python3 -m http.server -d web 8000   # http://localhost:8000/markaz/

## Ishga tushirish

1. Yangi Supabase loyihasi oching. **Registan loyihasiga qo'ymang**: foydalanuvchilar aralashib ketadi.
2. SQL Editor'da `schema.sql` ni bajaring.
3. `web/markaz/config.js` ga loyiha URL va publishable kalitni yozing.
4. Authentication → URL Configuration: Site URL = sayt manzili.
5. Saytda ro'yxatdan o'ting, keyin o'zingizni dastur egasi qiling:

       insert into mz_platform_admins select id from auth.users where email = 'sizning@email';

   Markaz ochgach menyuda **Mijozlar** chiqadi: barcha markazlar va obunani uzaytirish.

## Rollar

| Rol | Imkoniyat |
|---|---|
| Rahbar | hammasi, xodim taklif qilish va o'chirish |
| Administrator | o'quvchi, guruh, to'lov, xarajat, lid |
| O'qituvchi | faqat o'z guruhlari: o'quvchilar va davomat |

Yangi markazga 14 kun bepul sinov. Muddat tugasa ma'lumot ko'rinadi, lekin o'zgarmaydi.

## Test

    ./markaz/test.sh   # vaqtinchalik Postgres kerak
