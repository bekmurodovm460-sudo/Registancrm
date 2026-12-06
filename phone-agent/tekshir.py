#!/usr/bin/env python3
"""O'rnatishni tekshirish: nima yetishmayotganini ko'rsatadi."""
import importlib, shutil, subprocess, sys

ok = True
def line(good, name, hint=""):
    global ok
    ok = ok and good
    print(("✅ " if good else "❌ ") + name + ("" if good else f"  →  {hint}"))

line(sys.version_info >= (3, 10), f"Python {sys.version.split()[0]}", "Python 3.10+ kerak (python.org)")
try:
    import tkinter  # noqa
    line(True, "tkinter (oyna)")
except Exception:
    line(False, "tkinter (oyna)", "Python'ni python.org dan qayta o'rnating (tcl/tk belgisi yoqilgan holda)")
for mod, pip in [("requests", "requests"), ("speech_recognition", "SpeechRecognition"), ("sounddevice", "sounddevice"), ("numpy", "numpy"), ("edge_tts", "edge-tts")]:
    try:
        importlib.import_module(mod); line(True, f"kutubxona {pip}")
    except Exception as e:
        line(False, f"kutubxona {pip}", f"install2.bat ni qayta bosing ({type(e).__name__}: {str(e)[:80]})")
for tool in ["adb", "ffplay"]:
    line(bool(shutil.which(tool)), tool, "o'rnatilmagan yoki PATH'da yo'q — install.bat dan keyin kompyuterni qayta ishga tushiring (yoki yangi oyna oching)")
if shutil.which("adb"):
    out = subprocess.run(["adb", "devices"], capture_output=True, text=True).stdout
    devs = [l for l in out.splitlines()[1:] if l.strip()]
    good = any(l.endswith("device") for l in devs)
    line(good, "telefon (adb devices)", "telefon ko'rinmayapti: USB-debugging yoqing, kabelni almashtiring, telefonda 'Ruxsat'ni bosing" + (f" [{'; '.join(devs)}]" if devs else ""))
try:
    import sounddevice as sd
    d = sd.query_devices(kind="input"); line(True, f"mikrofon: {d['name']}")
except Exception as e:
    line(False, "mikrofon", f"kirish qurilmasi topilmadi ({str(e)[:80]})")
import os
line(bool(os.environ.get("GEMINI_API_KEY")) or os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.json")), "Gemini kaliti", "oynada (run.bat) kalitni kiriting")
print("\nHammasi joyida ✅" if ok else "\nYuqoridagi ❌ larni tuzating va qayta ishga tushiring.")
