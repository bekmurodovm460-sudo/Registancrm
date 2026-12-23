# Turniketga ulash (Redbull Gym)

Tizim qurilmadan mustaqil: istalgan QR o'quvchi/kontroller serverga kodni yuboradi, server
«OCH» yoki «RAD» javobini qaytaradi va tashrifni avtomatik yozadi (Davomat → manba «gate»).

## 1. Server (tayyor)
`gym-gate` funksiyasi. So'rov:

    GET <functions_url>/gym-gate?qr=<A'zoning QR kodi>&format=text      (sarlavha: x-gate-key: <kalit>)

- `OPEN` (200) — abonement faol, o'tkazing. `DENY` (403) — abonement yo'q/tugagan/arxivda.
- Bugun allaqachon kirgan a'zo qayta chiqib-kirsa ham o'tadi (tashrif ikki marta yozilmaydi).
- `format=text`ni olib tashlasangiz JSON qaytadi: `{"allow":true,"name":"Ali","msg":"..."}`.
- Kalit `gym_secrets.gate_key` da. Uni faqat qurilmada saqlang, hech kimga bermang.

## 2. Qurilma tomoni (zal uskunasiga qarab tanlang)
| Sizda bor | Nima ishlatiladi |
|---|---|
| USB QR o'quvchi + zal kompyuteri + USB-rele | `bridge.py` (o'quvchi klaviatura kabi kodni yozadi) |
| ESP32 + UART QR o'quvchi + rele moduli | `esp32_gate/esp32_gate.ino` |
| Tarmoqli kontroller (ZKTeco, Hikvision) | `bridge.py` ko'prigi orqali; qurilma modeliga alohida moslash kerak |

Eslatma: `bridge.py` va `.ino` namunadir, haqiqiy qurilmada sinalmagan. Pinlar, o'quvchi tezligi
va rele turini o'zingizning uskunangizga moslang. Turniketning o'zi (eshik mexanizmi) «quruq kontakt»
kirishi bo'lsa, rele shunga ulanadi.

## 3. Sinash (qurilmasiz)
    curl -H "x-gate-key: <kalit>" "<functions_url>/gym-gate?qr=<kod>&format=text"
