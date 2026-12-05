# 📞 Bepul AI qo'ng'iroq agenti (Android + SIM)

Telefon SIM-kartangiz daqiqalaridan qo'ng'iroq qiladi, AI o'zbekcha gaplashadi. Boshqa to'lov yo'q.

## Kerak
- Android telefon (SIM, USB-debugging yoqilgan) + noutbuk (mikrofon, karnay)
- `adb`, `ffmpeg` (ffplay), Python 3.10+
- Bepul Gemini kalit: https://aistudio.google.com/apikey

## Ishga tushirish
```
pip install -r requirements.txt
export GEMINI_API_KEY=...
python agent.py +998901234567 "Farzandingiz ertaga darsga keladimi, so'rang" --name "Ali ota-onasi"
```
Telefonni noutbuk karnay/mikrofoni yaqiniga qo'ying (aux/bluetooth bo'lsa, sifat yaxshiroq). Suhbatdosh ko'targanda ENTER bosing — karnay yoqiladi, agent gapiradi, tinglaydi, natijani `calls.jsonl` ga yozadi.

## Cheklovlar
- Android oddiy rejimda qo'ng'iroq ovozini ilovaga bermaydi, shuning uchun karnay + mikrofon orqali ulanadi. Sifat va shovqin ta'sir qiladi; `MIC_THRESHOLD` ni sozlang.
- Google Web Speech va Gemini bepul limitli; ommaviy (yuzlab) qo'ng'iroq uchun mos emas.
- Agent o'zini sun'iy intellekt deb tan oladi. Faqat rozilik bergan ota-onalarga, 9:00–20:00 oralig'ida qo'ng'iroq qiling.

## 🤖 Botlarga ulash (markaz boti + imtihon boti)
Botlar qo'ng'iroqlarni navbatga qo'yadi, kompyuterdagi agent navbatdan oladi va natijani botga qaytaradi.
- **Markaz boti → 🤖 Avto-qo'ng'iroq:** qarzdorlar / kelmaganlar / lidlar ro'yxati → qoralama → "Boshlash". Natija 1/2/3 o'rniga agent javobidan olinadi (✅ to'laydi/keladi · 📞 operator · 🚫 qo'ng'iroq qilmang). Operator so'ralsa `call` roli xodimlariga xabar keladi.
- **Imtihon boti (admin chat):** `/qongiroq` — Kids Mock'da javob bermagan ota-onalar uchun qoralama; `/qongiroq_boshla <id>`, `/qongiroq_holat <id>`, `/qongiroq_stop <id>`. Ota-ona javobi arizaga "Boraman / Bora olmayman" bo'lib yoziladi.
- **Kompyuterda:** `run.bat` → "Agent kaliti" (markaz botida Avto-qo'ng'iroq bo'limida, faqat `top` rolga ko'rinadi) → **🤖 Botlar navbati**. Yoki: `PHONE_AGENT_KEY=... python agent.py --server`. Kompyuter va telefon yoqilgan bo'lishi kerak.

### Serverga o'rnatish (bir marta)
```
supabase db push                                   # 060_phone_agent.sql
supabase functions deploy phone-queue --no-verify-jwt
supabase functions deploy autocall --no-verify-jwt
supabase functions deploy edu-bot telegram-bot --no-verify-jwt
```
