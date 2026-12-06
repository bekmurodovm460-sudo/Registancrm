#!/usr/bin/env python3
"""📞 Bepul AI qo'ng'iroq agenti (Android telefon + SIM + noutbuk).

Telefon `adb` orqali qo'ng'iroq qiladi va karnayni yoqadi. Noutbuk mikrofoni suhbatdoshni eshitadi,
karnayi telefon mikrofoniga gapiradi. Hammasi bepul xizmatlar:
  eshitish  — Google Web Speech (uz-UZ)      · miya — Gemini API (bepul limit)      · ovoz — edge-tts (uz-UZ)

Ishlatish:  GEMINI_API_KEY=... python agent.py +998901234567 "Farzandingiz ertaga darsga keladimi, so'rang" --name "Ali ota-onasi"
"""
import argparse, asyncio, io, json, os, subprocess, sys, tempfile, time, wave
import numpy as np, requests, sounddevice as sd, speech_recognition as sr, edge_tts

# .exe yonida / platform-tools papkasidagi adb ni PATH ga qo'shamiz (Python o'rnatilmagan kompyuter uchun)
_BASE = os.path.dirname(os.path.abspath(sys.executable if getattr(sys, "frozen", False) else __file__))
os.environ["PATH"] = os.path.join(_BASE, "platform-tools") + os.pathsep + os.environ.get("PATH", "")

MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.0-flash")
VOICE = os.environ.get("TTS_VOICE", "uz-UZ-MadinaNeural")
LANG = os.environ.get("STT_LANG", "uz-UZ")
RATE = 16000
SILENCE_RMS = float(os.environ.get("MIC_THRESHOLD", "500"))  # shovqin darajasi; kerak bo'lsa sozlang
MAX_TURNS = 12


def adb(*a):
    return subprocess.run(["adb", *a], capture_output=True, text=True).stdout


def dial(phone):
    adb("shell", "am", "start", "-a", "android.intent.action.CALL", "-d", f"tel:{phone}")


def speaker_on():
    # Ko'p telefonlarda ishlaydi; ishlamasa qo'ng'iroq oynasidagi karnay tugmasini qo'lda bosing
    adb("shell", "input", "keyevent", "KEYCODE_VOLUME_UP")
    adb("shell", "cmd", "audio", "set-speakerphone-on", "true")


def hangup():
    adb("shell", "input", "keyevent", "KEYCODE_ENDCALL")


def call_active():
    return "mCallState=2" in adb("shell", "dumpsys", "telephony.registry")


def play_mp3(path):
    if os.name == "nt":  # Windows: ffmpeg kerak emas (o'rnatilgan winmm)
        import ctypes
        mci = ctypes.windll.winmm.mciSendStringW
        mci(f'open "{path}" type mpegvideo alias agentsnd', None, 0, 0)
        mci("play agentsnd wait", None, 0, 0)
        mci("close agentsnd", None, 0, 0)
    else:
        subprocess.run(["ffplay", "-nodisp", "-autoexit", "-loglevel", "quiet", path])


def speak(text):
    print("🤖", text)
    path = tempfile.mktemp(suffix=".mp3")
    asyncio.run(edge_tts.Communicate(text, VOICE).save(path))
    play_mp3(path)
    os.unlink(path)


def listen(max_wait=10, max_len=15):
    """Gap boshlanishini kutadi (max_wait s), jim bo'lganda to'xtaydi. Matn yoki '' qaytaradi."""
    frames, started, quiet, t0 = [], False, 0, time.time()
    with sd.InputStream(samplerate=RATE, channels=1, dtype="int16", blocksize=int(RATE * 0.1)) as st:
        while True:
            block, _ = st.read(int(RATE * 0.1))
            loud = np.sqrt(np.mean(block.astype(np.float32) ** 2)) > SILENCE_RMS
            if loud:
                started, quiet = True, 0
            elif started:
                quiet += 1
            if started:
                frames.append(block.copy())
            if started and quiet >= 8:  # 0.8 s jimlik — gap tugadi
                break
            if not started and time.time() - t0 > max_wait:
                return ""
            if started and time.time() - t0 > max_wait + max_len:
                break
    pcm = np.concatenate(frames).tobytes()
    try:
        return sr.Recognizer().recognize_google(sr.AudioData(pcm, RATE, 2), language=LANG)
    except (sr.UnknownValueError, sr.RequestError):
        return ""


def system_prompt(a):
    return f"""Siz "{a.org}" nomidan telefonda gaplashayotgan muloyim yordamchisiz. O'ZBEK tilida (lotin) gaplashing.
Suhbatdosh: {a.name or "noma'lum"}. Topshiriq: {a.goal}

Qoidalar: javob OVOZ bilan o'qiladi — 1-2 qisqa gap, emoji/belgi/ro'yxat yo'q, raqamlarni so'z bilan yozing.
Faqat topshiriq doirasida gapiring, bilmasangiz o'ylab topmang ("operatorimiz aniqlab qo'ng'iroq qiladi" deng).
Narx va va'da bermang. Robot ekanligingiz so'ralsa: "Men sun'iy intellekt yordamchisiman".
Maqsadga erishilsa, rad etilsa yoki gaplashib bo'lmasa — xayrlashing va javobingiz OXIRIGA alohida so'z qo'shing:
[YAKUN:success] (maqsadga erishildi/ha) yoki [YAKUN:no] (yo'q/kela olmaydi) yoki [YAKUN:callback] (operator qayta qo'ng'iroq qilsin) yoki [YAKUN:refused] (qo'ng'iroq qilmang)."""


def gemini(a, history):
    key = os.environ["GEMINI_API_KEY"]
    contents = [{"role": "user", "parts": [{"text": "(qo'ng'iroq boshlandi)"}]}]
    for who, t in history:
        role = "model" if who == "agent" else "user"
        if contents[-1]["role"] == role:
            contents[-1]["parts"][0]["text"] += " " + t
        else:
            contents.append({"role": role, "parts": [{"text": t}]})
    r = requests.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent?key={key}",
        json={"systemInstruction": {"parts": [{"text": system_prompt(a)}]}, "contents": contents,
              "generationConfig": {"maxOutputTokens": 200, "temperature": 0.4}}, timeout=30)
    r.raise_for_status()
    return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()


def run_call(a, phone, name, wait):
    """Bitta qo'ng'iroq. wait=0 bo'lsa ENTER kutadi, aks holda shuncha soniya kutib boshlaydi."""
    a.name = name
    history, outcome = [], "unclear"
    print("📞 Qo'ng'iroq:", phone, name)
    dial(phone)
    if wait:
        time.sleep(wait)
    else:
        input("Suhbatdosh javob berganda ENTER bosing (karnay avtomatik yoqiladi)… ")
    speaker_on()
    for _ in range(MAX_TURNS):
        reply = gemini(a, history)
        end = None
        if "[YAKUN:" in reply:
            reply, end = reply.split("[YAKUN:")[0].strip(), reply.split("[YAKUN:")[1].split("]")[0].strip()
        history.append(("agent", reply))
        speak(reply)
        if end:
            outcome = end
            break
        heard, silent = "", 0
        while not heard and silent < 2:
            heard = listen()
            silent += 0 if heard else 1
        if not heard:
            outcome = "no_reply"
            break
        print("👤", heard)
        history.append(("user", heard))
    hangup()
    with open(a.log, "a", encoding="utf-8") as f:
        f.write(json.dumps({"ts": time.strftime("%F %T"), "phone": phone, "name": name, "goal": a.goal,
                            "outcome": outcome, "transcript": history}, ensure_ascii=False) + "\n")
    print("✅ Natija:", outcome, "→", a.log)
    return outcome, summarize(history)


def summarize(history):
    if not history:
        return ""
    try:
        txt = "\n".join(("Agent: " if w == "agent" else "Ota-ona: ") + t for w, t in history)
        r = requests.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent?key={os.environ['GEMINI_API_KEY']}",
            json={"contents": [{"role": "user", "parts": [{"text": "Telefon suhbatini 1 qisqa gapda (o'zbekcha) xulosa qiling:\n" + txt}]}],
                  "generationConfig": {"maxOutputTokens": 80}}, timeout=30)
        return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()[:200]
    except Exception:
        return history[-1][1][:200]


def server_loop(a):
    """Botlar navbatini tinglaydi: phone-queue'dan qo'ng'iroq oladi, bajaradi, natijani qaytaradi."""
    url = os.environ.get("PHONE_QUEUE_URL", "https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/phone-queue")
    key = os.environ.get("PHONE_AGENT_KEY") or sys.exit("PHONE_AGENT_KEY o'rnatilmagan (markaz boti → Avto-qo'ng'iroq bo'limida ko'rinadi)")
    hdr = {"x-agent-key": key, "Content-Type": "application/json"}
    print("🤖 Bot navbati tinglanmoqda… (to'xtatish: Ctrl+C)")
    while True:
        try:
            job = requests.post(url, json={"action": "next"}, headers=hdr, timeout=30).json().get("job")
        except Exception as e:
            print("⚠️ Navbat xatosi:", e); time.sleep(30); continue
        if not job:
            time.sleep(20); continue
        a.goal = job["goal"]
        t0, status, outcome, summary = time.time(), "answered", "unclear", ""
        try:
            outcome, summary = run_call(a, job["phone"], job["name"], a.wait)
            if outcome == "no_reply":
                status, outcome = "no_answer", ""
        except Exception as e:
            status, summary = "failed", str(e)[:150]
            hangup()
        try:
            requests.post(url, json={"action": "result", "id": job["id"], "status": status, "outcome": outcome,
                                     "summary": summary, "duration": int(time.time() - t0)}, headers=hdr, timeout=30)
        except Exception as e:
            print("⚠️ Natija yuborilmadi:", e)
        time.sleep(a.pause)


def load_list(path):
    rows = []
    for line in open(path, encoding="utf-8-sig"):
        parts = [p.strip() for p in line.strip().replace(";", ",").split(",")]
        if parts and parts[0] and parts[0].lstrip("+").isdigit():
            rows.append((parts[0], parts[1] if len(parts) > 1 else ""))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("phone", nargs="?", default="", help="raqam yoki ro'yxat fayli (.csv/.txt: raqam,ism — har qatorda bittadan)")
    ap.add_argument("goal", nargs="?", default="")
    ap.add_argument("--server", action="store_true", help="botlar navbatini tinglash rejimi")
    ap.add_argument("--name", default="")
    ap.add_argument("--org", default="Registan o'quv markazi")
    ap.add_argument("--log", default="calls.jsonl")
    ap.add_argument("--wait", type=int, default=15, help="ro'yxat rejimida: terishdan keyin gapirishgacha soniya")
    ap.add_argument("--pause", type=int, default=30, help="ro'yxat rejimida: qo'ng'iroqlar orasidagi tanaffus (s)")
    a = ap.parse_args()
    if "GEMINI_API_KEY" not in os.environ:
        sys.exit("GEMINI_API_KEY o'rnatilmagan (https://aistudio.google.com/apikey — bepul)")
    if a.server:
        return server_loop(a)
    if not a.phone or not a.goal:
        sys.exit("Raqam (yoki ro'yxat fayli) va topshiriqni yozing, yoki --server")
    if os.path.isfile(a.phone):
        rows = load_list(a.phone)
        print(f"📋 Ro'yxat: {len(rows)} ta raqam")
        done = set()
        if os.path.exists(a.log):  # avval qo'ng'iroq qilinganlarni o'tkazib yuboramiz
            done = {json.loads(l)["phone"] for l in open(a.log, encoding="utf-8") if l.strip()}
        for n, (ph, nm) in enumerate(rows, 1):
            if ph in done:
                print("⏭ O'tkazildi (avval qilingan):", ph)
                continue
            print(f"--- {n}/{len(rows)} ---")
            run_call(a, ph, nm, a.wait)
            time.sleep(a.pause)
    else:
        run_call(a, a.phone, a.name, 0)


if __name__ == "__main__":
    main()
