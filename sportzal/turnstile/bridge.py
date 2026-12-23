#!/usr/bin/env python3
"""Turniket ko'prigi (zal kompyuteri). USB QR o'quvchi klaviatura kabi kodni yozadi + Enter.
Kod serverga yuboriladi; ruxsat bo'lsa OPEN_CMD bajariladi (rele, USB-rele, ESP32 va h.k.).

Ishga tushirish:
  GATE_URL="https://<loyiha>.supabase.co/functions/v1/gym-gate" GATE_KEY="<kalit>" \
  OPEN_CMD="python3 open_relay.py" python3 bridge.py
Faqat standart kutubxona kerak (Python 3.8+)."""
import os, subprocess, sys, time, urllib.parse, urllib.request

URL = os.environ["GATE_URL"]; KEY = os.environ["GATE_KEY"]; OPEN_CMD = os.environ.get("OPEN_CMD", "echo OPEN")
last = ("", 0.0)
print("Kod kutilmoqda (QR o'quvchi bilan skaner qiling)...", flush=True)
for line in sys.stdin:
    code = line.strip()
    if not code: continue
    if code == last[0] and time.time() - last[1] < 3: continue  # qayta o'qishdan himoya
    last = (code, time.time())
    try:
        req = urllib.request.Request(f"{URL}?format=text&qr={urllib.parse.quote(code)}", headers={"x-gate-key": KEY})
        with urllib.request.urlopen(req, timeout=5) as r: ok = r.read().decode().strip() == "OPEN"
    except Exception as e:  # 403 = rad, boshqasi = xato
        ok = False; print("Rad yoki xato:", getattr(e, "code", e), flush=True)
    if ok:
        print("OCHILDI", flush=True); subprocess.run(OPEN_CMD, shell=True)
