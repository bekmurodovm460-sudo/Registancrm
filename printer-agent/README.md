# Registan LC — Print agent (Windows)

Agent @Printerglobus botiga kelgan so‘rovlarni printerdan avtomatik chiqaradi.

## O‘rnatish (3 qadam)
1. Printer chatida botga `/agent` yozing va kelgan **RegistanPrint.zip** faylni printer ulangan kompyuterga yuklab oling.
2. Zip'ni oching (masalan `C:\RegistanPrint`) va **install.bat** ni ikki marta bosing.
3. Printer chatida `/stat` yozing — "🖨 Agent: 🟢 onlayn" chiqishi kerak.

## Sozlamalar — `config.json`
- `printer` — bo‘sh bo‘lsa, Windows'dagi asosiy (default) printer ishlatiladi. Boshqa printer kerak bo‘lsa, uning nomini yozing (Boshqaruv paneli → Printerlar).
- `url`, `key` — o‘zgartirmang. Kalit maxfiy, faylni boshqalarga bermang.

## Qanday ishlaydi
- Har 5 soniyada botdan navbatdagi so‘rovni so‘raydi.
- PDF va rasmlar SumatraPDF orqali chiqariladi: nusxa soni, bir yoki ikki tomonlama, rangli yoki oq-qora.
- Word, Excel va PowerPoint fayllari avval PDF'ga aylantiriladi (MS Office, bo‘lmasa LibreOffice), keyin chiqariladi.
- Har bir sahifaning pastki o‘ng burchagiga so‘rov raqami (masalan **#12**) qo‘yiladi — printerdagi varaqlarni ajratish uchun.
- Varaqlar haqiqatan chiqib bo‘lgach (Windows navbatidan ketgach), ustozga "✅ chop etildi" xabari boradi, ustozlar guruhiga ham. Xato bo‘lsa, ustoz va printer chatiga sababi bilan xabar ketadi.
- Har daqiqada printer holatini tekshiradi: qog‘oz tugadi, qog‘oz tiqildi, qopqoq ochiq, printer o‘chiq, toner kam yoki tugagan (toner holatini hamma printer ham Windows'ga bermaydi). Muammo chiqsa va tuzalganda — adminga / printer chatiga xabar.
- **Aylantirish:** Word, Excel, PowerPoint → PDF va PDF → Word (MS Word 2013+ kerak; bo‘lmasa LibreOffice). Tayyor fayl ustozga qaytariladi. Rasm → PDF'ni bot o‘zi qiladi (kompyuter shart emas).
- Jurnal: `agent.log`.

## Muammolar
- **"oflayn"** — kompyuter yoqiqligini va internet borligini tekshiring. Agentni qo‘lda ishga tushirish: Vazifalar rejalashtiruvchisi (Task Scheduler) → `RegistanPrint` → Run.
- **Ikki tomonlama chiqmayapti** — printer o‘zi duplex'ni qo‘llashi kerak.
- **O‘chirish:** `schtasks /Delete /TN RegistanPrint /F` va papkani o‘chiring.
