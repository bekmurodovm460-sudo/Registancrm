#!/bin/bash
# Registan OS kiosk session: runs inside a bare Openbox window manager as the
# "registan" user's whole desktop. No panel, no file manager, no desktop icons —
# only this browser window, full screen, pointed at the local Registan OS page.
set -euo pipefail

APP_DIR=/opt/registan-os
LOG=/var/log/registan-os/kiosk.log
mkdir -p "$(dirname "$LOG")"

# Screen never sleeps or blanks: this machine is meant to stay on, like a kiosk.
xset s off -dpms s noblank || true
unclutter --timeout 2 &

# Start the management agent for this session if it isn't already running
# (install.sh normally runs it as a systemd service instead; this is a fallback).
pgrep -f registan-agent.py >/dev/null || python3 "$APP_DIR/agent.py" >>"$LOG" 2>&1 &

while true; do
    chromium --kiosk --kiosk-printing --noerrdialogs --disable-translate \
        --no-first-run --disable-infobars --overscroll-history-navigation=0 \
        --allow-file-access-from-files \
        --app="file://$APP_DIR/index.html" >>"$LOG" 2>&1 || true
    # If Chromium crashes or is closed, come straight back: the user is never
    # left looking at a bare desktop.
    sleep 1
done
