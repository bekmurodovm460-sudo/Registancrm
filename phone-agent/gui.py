#!/usr/bin/env python3
"""Telefon agenti — oddiy oyna (agent.py ni ishga tushiradi)."""
import json, os, subprocess, sys, threading
if len(sys.argv) > 1 and sys.argv[1] == "--agent":  # .exe o'zini agent sifatida ishga tushiradi (Python kerak emas)
    import agent
    sys.argv = ["agent"] + sys.argv[2:]
    agent.main()
    sys.exit(0)
import tkinter as tk
from tkinter import scrolledtext, messagebox

HERE = os.path.dirname(os.path.abspath(sys.executable if getattr(sys, "frozen", False) else __file__))
SELF = [sys.executable] if getattr(sys, "frozen", False) else [sys.executable, os.path.abspath(__file__)]
CFG = os.path.join(HERE, "config.json")
proc = None

root = tk.Tk()
root.title("📞 Telefon agenti")
cfg = json.load(open(CFG, encoding="utf-8")) if os.path.exists(CFG) else {}
fields = {}
for i, (k, label) in enumerate([("key", "Gemini API kaliti"), ("phone", "Telefon (+998...) yoki ro'yxat fayli"), ("name", "Ism (ixtiyoriy)"), ("goal", "Topshiriq (agent nima haqida gaplashsin)"), ("agentkey", "Agent kaliti (botlar navbati uchun)")]):
    tk.Label(root, text=label).grid(row=i, column=0, sticky="w", padx=6, pady=3)
    e = tk.Entry(root, width=60, show="*" if k in ("key", "agentkey") else "")
    e.insert(0, cfg.get(k, "") if k != "phone" else "")
    e.grid(row=i, column=1, padx=6, pady=3)
    fields[k] = e
log = scrolledtext.ScrolledText(root, width=80, height=18, state="disabled")
log.grid(row=7, column=0, columnspan=2, padx=6, pady=6)


def put(s):
    log.config(state="normal"); log.insert("end", s); log.see("end"); log.config(state="disabled")


def reader():
    for line in proc.stdout:
        root.after(0, put, line)
    root.after(0, put, "— tugadi —\n")
    root.after(0, lambda: btn_start.config(state="normal"))


def start(server=False):
    global proc
    v = {k: e.get().strip() for k, e in fields.items()}
    if server and not (v["key"] and v["agentkey"]):
        return messagebox.showwarning("Diqqat", "Gemini kalit va agent kalitini kiriting")
    if not server and not (v["key"] and v["phone"] and v["goal"]):
        return messagebox.showwarning("Diqqat", "Kalit, telefon va topshiriqni kiriting")
    json.dump({"key": v["key"], "name": v["name"], "goal": v["goal"], "agentkey": v["agentkey"]}, open(CFG, "w", encoding="utf-8"), ensure_ascii=False)
    env = {**os.environ, "GEMINI_API_KEY": v["key"], "PHONE_AGENT_KEY": v["agentkey"], "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1", "PYTHONUNBUFFERED": "1"}
    cmd = SELF + ["--agent", "--server"] if server else SELF + ["--agent", v["phone"], v["goal"], "--name", v["name"]]
    cmd += ["--log", os.path.join(HERE, "calls.jsonl")]
    try:
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", env=env, cwd=HERE)
    except Exception as ex:
        return messagebox.showerror("Xato", str(ex))
    btn_start.config(state="disabled")
    threading.Thread(target=reader, daemon=True).start()


def picked():
    if proc and proc.poll() is None:
        proc.stdin.write("\n"); proc.stdin.flush()


def stop():
    if proc and proc.poll() is None:
        proc.terminate()
        subprocess.run(["adb", "shell", "input", "keyevent", "KEYCODE_ENDCALL"])


def pick_file():
    from tkinter import filedialog
    p = filedialog.askopenfilename(filetypes=[("Ro'yxat", "*.csv *.txt")])
    if p:
        fields["phone"].delete(0, "end"); fields["phone"].insert(0, p)


bar = tk.Frame(root); bar.grid(row=6, column=0, columnspan=2, pady=4)
tk.Button(bar, text="📋 Ro'yxat tanlash", command=pick_file).pack(side="left", padx=4)
btn_start = tk.Button(bar, text="📞 Qo'ng'iroq qilish", command=start); btn_start.pack(side="left", padx=4)
tk.Button(bar, text="🤖 Botlar navbati", command=lambda: start(True)).pack(side="left", padx=4)
tk.Button(bar, text="✅ Ko'tardi (karnayni yoq)", command=picked).pack(side="left", padx=4)
tk.Button(bar, text="⛔ To'xtatish", command=stop).pack(side="left", padx=4)
root.mainloop()
