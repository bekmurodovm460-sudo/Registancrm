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
- Tayyor bo‘lgach, ustozga "✅ chop etildi" xabari boradi. Xato bo‘lsa, ustoz va printer chatiga sababi bilan xabar ketadi.
- Jurnal: `agent.log`.

## Muammolar
- **"oflayn"** — kompyuter yoqiqligini va internet borligini tekshiring. Agentni qo‘lda ishga tushirish: Vazifalar rejalashtiruvchisi (Task Scheduler) → `RegistanPrint` → Run.
- **Ikki tomonlama chiqmayapti** — printer o‘zi duplex'ni qo‘llashi kerak.
- **O‘chirish:** `schtasks /Delete /TN RegistanPrint /F` va papkani o‘chiring.
