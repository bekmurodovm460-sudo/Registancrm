#!/usr/bin/env python3
"""Printer kompyuterida ishlaydigan agent: botdan kelgan so'rovlarni o'zi chop etadi.
Ishga tushirish:  PRINT_URL=https://<loyiha>.functions.supabase.co/print-bot PRINT_KEY=<printer_agent_key> python agent.py
Faqat chop etadi (boshqa buyruq bajarmaydi). Ixtiyoriy: PRINTER=<printer nomi> (Linux/Mac)."""
import os, subprocess, sys, tempfile, time, urllib.request, json

# Sozlama: agent.py yonidagi config.json (url, key, printer) yoki PRINT_URL / PRINT_KEY / PRINTER muhit o'zgaruvchilari
_cfg = {}
_p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.json")
if os.path.exists(_p):
    _cfg = json.load(open(_p, encoding="utf-8-sig"))
URL = os.environ.get("PRINT_URL") or _cfg.get("url"); KEY = os.environ.get("PRINT_KEY") or _cfg.get("key"); PRINTER = os.environ.get("PRINTER") or _cfg.get("printer", "")
if not URL or not KEY:
    sys.exit("config.json topilmadi yoki url/key bo'sh. config.example.json ni config.json qilib nusxalang va to'ldiring.")

def call(body):
    req = urllib.request.Request(URL, json.dumps(body).encode(), {"x-agent-key": KEY, "Content-Type": "application/json"})
    return urllib.request.urlopen(req, timeout=60)

def pr(path, copies):
    if sys.platform.startswith("win"):
        for _ in range(copies):
            os.startfile(path, "print"); time.sleep(4)   # standart dastur orqali (PDF/rasm/Word)
    else:
        cmd = ["lp", "-n", str(copies)] + (["-d", PRINTER] if PRINTER else []) + [path]
        subprocess.run(cmd, check=True)

def once():
    job = json.load(call({"action": "next"}))["job"]
    if not job: return False
    try:
        if job["kind"] == "text":
            ext, data = ".txt", ((job["note"] or "") + "\n").encode()
        else:
            r = call({"action": "file", "id": job["id"]})
            data = r.read(); ext = os.path.splitext(r.headers.get("x-file-path", ""))[1] or ".bin"
            if job.get("name"): ext = os.path.splitext(job["name"])[1] or ext
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as f: f.write(data)
        pr(f.name, int(job["copies"] or 1))
        call({"action": "done", "id": job["id"]}); print("chop etildi", job["id"])
    except Exception as e:
        print("xato", job["id"], e); call({"action": "fail", "id": job["id"]}); time.sleep(30)
    return True

while True:
    try:
        if not once(): time.sleep(5)
    except Exception as e:
        print("ulanish xatosi", e); time.sleep(15)
