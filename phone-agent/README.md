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
