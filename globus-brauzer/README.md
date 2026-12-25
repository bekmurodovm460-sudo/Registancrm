# Registan Globus — Qarshi Globus filiali brauzeri

Sof Android (WebView), qo‘shimcha kutubxonalarsiz. Android 7.0 va undan yuqori.

- Varaqlar, orqaga/oldinga, yangilash
- Manzil satri: havola yoki Google qidiruvi
- Xatcho‘plar (o‘chirish — ro‘yxatda uzoq bosish), tarix, ma’lumotlarni tozalash
- Fayl yuklab olish (CRM Excel eksporti ham) va saytga fayl yuklash
- Video to‘liq ekranda, “standart brauzer” sifatida tanlash mumkin

Bosh sahifadagi havolalar: `app/src/main/assets/home.html`.

## Yig‘ish

`main` ga qo‘shilganda GitHub Actions (`android-globus.yml`) APK yig‘adi va `globus-vN` release chiqaradi.
Qo‘lda: `./gradlew assembleRelease` (Android SDK 35 kerak).
