#!/usr/bin/env python3
"""Registan OS management agent for a computer.

Talks to the same `device-sync` server function the phone app uses, so this
computer shows up next to the phones in the CRM's "Qurilmalar" tab. One
round trip a minute: send a status, receive what the centre wants, obey it.
A failed request changes nothing; it is simply retried next round.

Also writes a small status.json next to the kiosk page (a plain file://
page, with no server-side code of its own) so it can ask "am I locked?" by
fetching that file -- no local server needed, same-directory file:// fetch
works in Chromium out of the box. Unlocking is the centre's call alone: this
agent exposes no way to clear the lock locally, matching the phone app's
"qulfni faqat CRM ochadi" rule.
"""
import json
import os
import subprocess
import time
import urllib.error
import urllib.request

SYNC_URL = "https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/device-sync"
STATE_DIR = "/etc/registan-os"
TOKEN_FILE = os.path.join(STATE_DIR, "token")
MESSAGE_FILE = os.path.join(STATE_DIR, "message_id")
LOCK_FILE = os.path.join(STATE_DIR, "locked")
STATUS_FILE = "/opt/registan-os/status.json"
VERSION = "0.1"


def post(body: dict) -> dict | None:
    data = json.dumps(body).encode("utf-8")
    request = urllib.request.Request(SYNC_URL, data=data, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError):
        return None  # offline or the server is down: try again next round


def read(path: str, default: str = "") -> str:
    try:
        with open(path) as handle:
            return handle.read().strip()
    except FileNotFoundError:
        return default


def write(path: str, value: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as handle:
        handle.write(value)


def enroll(code: str) -> bool:
    answer = post({"action": "enroll", "code": code})
    if not answer or "token" not in answer:
        return False
    write(TOKEN_FILE, answer["token"])
    return True


def is_locked() -> bool:
    return os.path.exists(LOCK_FILE)


def set_locked(locked: bool) -> None:
    if locked:
        write(LOCK_FILE, "")
    elif os.path.exists(LOCK_FILE):
        os.remove(LOCK_FILE)
    write(STATUS_FILE, json.dumps({"locked": locked}))


def installed_apps() -> list[dict]:
    try:
        names = subprocess.run(
            ["bash", "-c", "ls /usr/share/applications/*.desktop 2>/dev/null"],
            capture_output=True, text=True, timeout=5,
        ).stdout.splitlines()
        return [{"p": os.path.basename(n), "n": os.path.basename(n).removesuffix(".desktop")} for n in names[:200]]
    except Exception:
        return []


def battery_percent():
    # Desktops usually have no battery; a laptop's shows up under /sys.
    try:
        with open("/sys/class/power_supply/BAT0/capacity") as handle:
            return int(handle.read().strip())
    except (FileNotFoundError, ValueError):
        return None


def round_trip() -> None:
    token = read(TOKEN_FILE)
    if not token:
        return  # not yet enrolled; nothing to send
    answer = post({
        "action": "sync",
        "token": token,
        "battery": battery_percent(),
        "version": VERSION,
        "locked": is_locked(),
        "apps": installed_apps(),
    })
    if not answer:
        return
    if answer.get("removed"):
        os.remove(TOKEN_FILE)
        set_locked(False)
        return
    set_locked(bool(answer.get("lock")))
    message_id = answer.get("message_id", 0)
    if answer.get("message") and message_id > int(read(MESSAGE_FILE, "0") or "0"):
        write(MESSAGE_FILE, str(message_id))
        subprocess.run(["notify-send", "Markazdan xabar", answer["message"]], check=False)


def main() -> None:
    import sys
    if len(sys.argv) > 1 and sys.argv[1] == "enroll":
        code = sys.argv[2] if len(sys.argv) > 2 else input("Ulash kodi: ").strip()
        print("Ulandi." if enroll(code) else "Kod noto'g'ri yoki eskirgan.")
        return
    set_locked(is_locked())  # status.json matches reality even before the first sync
    while True:
        round_trip()
        time.sleep(60)


if __name__ == "__main__":
    main()
