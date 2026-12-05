#!/usr/bin/env bash
# Linux (Debian/Ubuntu) / Mac (brew) o'rnatish
cd "$(dirname "$0")"
if command -v apt >/dev/null; then sudo apt install -y python3-pip python3-tk adb ffmpeg portaudio19-dev;
elif command -v brew >/dev/null; then brew install python python-tk ffmpeg android-platform-tools; fi
python3 -m pip install -r requirements.txt
echo "Tayyor. Ishga tushirish: python3 gui.py"
