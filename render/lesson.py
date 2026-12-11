#!/usr/bin/env python3
"""🎓 Akademiya video darslari (GitHub Actions'da ishlaydi).

Navbatdagi darsni Supabase edu-app'dan oladi (GitHub OIDC tokeni bilan — repo'da kalit yo'q):
  • har slayd ovozi — edu-app'dan (Gemini TTS; yopiq bucket'da keshlanadi, kalit serverda qoladi),
  • har slayd rasmi — render/lesson_slide.html headless Chrome'da 1920×1080 PNG qilinadi,
so'ng ffmpeg bilan MP4 yasab, yopiq bucket'ga yuklaydi va edu-app'ga xabar beradi.

Repo ham, Actions logi ham ochiq: logga faqat dars id'si va sonlar chiqadi.
Matn, ssenariy va xato tafsilotlari faqat bazaga (yopiq) yoziladi.

Lokal sinov:  python3 render/lesson.py --local dars.json out.mp4   (ovoz o'rniga jimlik)
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
import wave

API = os.environ.get('RENDER_API', 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/edu-app')
HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATE = os.path.join(HERE, 'lesson_slide.html')
LOGO = os.path.abspath(os.path.join(HERE, '..', 'brand', 'bot-avatar.png'))
W, H, SCALE, FPS = 1280, 720, 1.5, 24
LEAD, TAIL = 0.45, 0.8      # ovozdan oldingi va keyingi pauza (s)
BUDGET = 40 * 60            # bitta ishga tushishda ko'pi bilan shuncha ishlaydi


class RateLimited(Exception):
    def __init__(self, wait):
        super().__init__('TTS limiti')
        self.wait = int(wait or 1800)


def run(cmd, what):
    r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if r.returncode != 0:
        raise RuntimeError(f'{what}: ' + r.stderr[-600:])
    return r.stdout


def chrome():
    c = os.environ.get('CHROME')
    if c:
        return c
    for n in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'):
        p = shutil.which(n)
        if p:
            return p
    raise RuntimeError('Chrome topilmadi')


def shot(tmp, data, png):
    """Slayd ma'lumotini shablonga joylab, headless Chrome'da PNG qiladi."""
    with open(TEMPLATE, encoding='utf-8') as f:
        html = f.read().replace('/*__SLIDE__*/null', json.dumps(data, ensure_ascii=False).replace('</', '<\\/'))
    page = os.path.join(tmp, f'slide_{uuid.uuid4().hex}.html')
    with open(page, 'w', encoding='utf-8') as f:
        f.write(html)
    run([chrome(), '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run',
         '--disable-background-networking', '--disable-component-update', '--disable-sync', '--allow-file-access-from-files', f'--force-device-scale-factor={SCALE}', f'--window-size={W},{H}',
         '--virtual-time-budget=5000', f'--screenshot={png}', 'file://' + page], 'chrome')
    os.remove(page)
    if not os.path.exists(png) or os.path.getsize(png) < 2000:
        raise RuntimeError('chrome: slayd rasmi chiqmadi')


def wav_seconds(path):
    with wave.open(path, 'rb') as w:
        return w.getnframes() / float(w.getframerate())


def silence(path, sec):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(24000)
        w.writeframes(b'\0\0' * int(24000 * sec))


def gain_db(wav):
    """Slaydlar orasida ovoz balandligi bir xil bo'lishi uchun kuchaytirish (dB): o'rtacha ≈ -19 dB, cho'qqi ≤ -1 dB."""
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', wav, '-af', 'volumedetect', '-f', 'null', '-'],
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    mean = re.search(r'mean_volume:\s*(-?[\d.]+) dB', r.stderr)
    peak = re.search(r'max_volume:\s*(-?[\d.]+) dB', r.stderr)
    if not mean or not peak or float(mean.group(1)) < -60:
        return 0.0
    return round(min(-19.0 - float(mean.group(1)), -1.0 - float(peak.group(1))), 2)


def segment(png, wav, out, voiced):
    """Bitta slayd: rasm + ovoz (oldin/keyin pauza, yumshoq kirish/chiqish)."""
    dur = wav_seconds(wav)
    d = round(LEAD + dur + TAIL if voiced else dur, 3)
    af = (f'aformat=channel_layouts=mono,volume={gain_db(wav)}dB,aresample=48000,adelay={int(LEAD * 1000)}:all=1,apad,atrim=0:{d}'
          if voiced else f'aformat=channel_layouts=mono,aresample=48000,apad,atrim=0:{d}')
    vf = (f'scale={int(W * SCALE)}:{int(H * SCALE)}:flags=lanczos,format=yuv420p,'
          f'fade=t=in:st=0:d=0.35,fade=t=out:st={max(0.0, d - 0.35):.3f}:d=0.35')
    run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-framerate', str(FPS), '-t', str(d), '-i', png, '-i', wav,
         '-filter_complex', f'[0:v]{vf}[v];[1:a]{af}[a]', '-map', '[v]', '-map', '[a]',
         '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-crf', '23', '-r', str(FPS), '-g', str(FPS * 10),
         '-c:a', 'aac', '-b:a', '96k', '-ar', '48000', '-ac', '1', '-t', str(d), '-y', out], 'ffmpeg')
    return d


def probe(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                         stdout=subprocess.PIPE, text=True).stdout.strip()
    try:
        return float(out)
    except ValueError:
        return 0.0


def build(job, wavs, out, tmp):
    """job — dars (slides bilan); wavs — {slayd indeksi: WAV yo'li} (ovozsiz slaydlar uchun yo'q)."""
    slides = job.get('slides') or []
    base = {'label': job.get('label') or '', 'lesson': job.get('title') or '', 'subtitle': job.get('subtitle') or '',
            'track': job.get('track') or 'call', 'logo': 'file://' + LOGO if os.path.exists(LOGO) else '', 'total': len(slides)}
    segs = []

    def add(key, data, wav, voiced):
        png = os.path.join(tmp, f'p_{key}.png')
        shot(tmp, {**base, **data}, png)
        seg = os.path.join(tmp, f's_{key}.mp4')
        segment(png, wav, seg, voiced)
        os.remove(png)
        segs.append(seg)

    w = os.path.join(tmp, 'cover.wav')
    silence(w, 3.2)
    add('a_cover', {'kind': 'cover'}, w, False)
    for i, s in enumerate(slides):
        w = wavs.get(i)
        if not w:
            w = os.path.join(tmp, f'q{i}.wav')
            silence(w, 4.0)
        add(f'b_{i:03d}', {'kind': 'slide', 'slide': s, 'idx': i + 1}, w, i in wavs)
    w = os.path.join(tmp, 'outro.wav')
    silence(w, 3.6)
    add('c_outro', {'kind': 'outro'}, w, False)
    lst = os.path.join(tmp, 'list.txt')
    with open(lst, 'w', encoding='utf-8') as f:
        f.write(''.join(f"file '{p}'\n" for p in segs))
    run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst,
         '-c', 'copy', '-movflags', '+faststart', '-y', out], 'ffmpeg concat')
    return {'duration': round(probe(out), 2), 'slides': len(slides)}


# ---------------- GitHub Actions: navbat bilan ishlash ----------------
def oidc_token():
    url = os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=registan-render'
    req = urllib.request.Request(url, headers={'Authorization': 'bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)['value']


def call(action, body=None, timeout=200):
    """edu-app'ga so'rov → (Content-Type, X-Cache, bayt)."""
    data = json.dumps({'action': action, **(body or {})}).encode()
    req = urllib.request.Request(API, data=data, headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + oidc_token()})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.headers.get('Content-Type', ''), r.headers.get('X-Cache', ''), r.read()
    except urllib.error.HTTPError as e:
        return e.headers.get('Content-Type', ''), '', e.read()


def api(action, body=None):
    _, _, b = call(action, body)
    try:
        return json.loads(b or b'{}')
    except ValueError:
        raise RuntimeError(f'{action}: javob JSON emas')


def tts(lid, i, path, stat):
    """i-slayd ovozini path'ga yozadi (True) yoki ovoz yo'q (False). Limitda RateLimited."""
    hard = 0
    for attempt in range(4):
        ct, cache, b = call('renderLessonTts', {'id': lid, 'i': i})
        if ct.startswith('audio/'):
            with open(path, 'wb') as f:
                f.write(b)
            stat['hit' if cache == 'hit' else 'new'] += 1
            return True
        try:
            j = json.loads(b or b'{}')
        except ValueError:
            j = {'error': 'TTS javobi noto‘g‘ri'}
        if j.get('ok') and j.get('empty'):
            return False
        if j.get('rate'):
            wait = int(j.get('wait') or 60)
            if wait > 90 or attempt == 3:
                raise RateLimited(max(wait, 600))
            time.sleep(wait + 5)
            continue
        hard += 1
        if hard >= 2:
            raise RuntimeError(str(j.get('error') or 'TTS xatosi')[:300])
        time.sleep(8)
    raise RateLimited(900)


def upload(url, path):
    boundary = uuid.uuid4().hex
    with open(path, 'rb') as f:
        blob = f.read()
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="cacheControl"\r\n\r\n3600\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name=""; filename="lesson.mp4"\r\nContent-Type: video/mp4\r\n\r\n').encode() + blob + f'\r\n--{boundary}--\r\n'.encode()
    req = urllib.request.Request(url, data=body, method='PUT', headers={'Content-Type': f'multipart/form-data; boundary={boundary}', 'x-upsert': 'true'})
    with urllib.request.urlopen(req, timeout=300) as r:
        r.read()


def work_once():
    """Bitta dars: 'ok' | 'fail' | 'rate' | 'empty'."""
    job = api('renderLessonNext').get('job')
    if not job:
        return 'empty'
    lid, n = job['id'], len(job.get('slides') or [])
    print(f'▶ dars {lid}: {n} slayd', flush=True)
    tmp = tempfile.mkdtemp(prefix='lesson_')
    try:
        t0, stat, wavs = time.time(), {'hit': 0, 'new': 0}, {}
        for i in range(n):  # avval ovozlar: limit bo'lsa vaqt behuda ketmaydi, tayyorlari keshda qoladi
            p = os.path.join(tmp, f'v{i}.wav')
            if tts(lid, i, p, stat):
                wavs[i] = p
        print(f'  ✓ ovoz: {len(wavs)}/{n} (keshdan {stat["hit"]}, yangi {stat["new"]}) · {time.time() - t0:.0f}s', flush=True)
        out = os.path.join(tmp, 'out.mp4')
        meta = build(job, wavs, out, tmp)
        size = os.path.getsize(out)
        print(f'  ✓ video: {meta["duration"]:.0f}s · {size / 1048576:.1f} MB · {time.time() - t0:.0f}s', flush=True)
        if size > 49 * 1024 * 1024:
            raise RuntimeError('Video 50 MB dan katta')
        upload(job['upload']['url'], out)
        r = api('renderLessonDone', {'id': lid, 'ok': True, 'path': job['upload']['path'], 'duration': meta['duration']})
        print('  ✓ saqlandi' if r.get('ok') else '  ✗ saqlanmadi', flush=True)
        return 'ok' if r.get('ok') else 'fail'
    except RateLimited as e:
        print(f'  ⏸ ovoz limiti — taxminan {e.wait // 60} daqiqadan keyin davom etadi', flush=True)
        try:
            api('renderLessonDone', {'id': lid, 'ok': False, 'rate': True, 'wait': e.wait})
        except Exception:  # noqa: BLE001
            print('  ✗ holat yozilmadi', flush=True)
        return 'rate'
    except Exception as e:  # noqa: BLE001 — tafsilot faqat bazaga (log ochiq)
        print(f'  ✗ xato ({type(e).__name__}) — tafsiloti bazada', flush=True)
        try:
            api('renderLessonDone', {'id': lid, 'ok': False, 'error': str(e)[:500]})
        except Exception:  # noqa: BLE001
            print('  ✗ holat yozilmadi', flush=True)
        return 'fail'
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    if len(sys.argv) > 1 and sys.argv[1] == '--local':
        with open(sys.argv[2], encoding='utf-8') as f:
            job = json.load(f)
        tmp = tempfile.mkdtemp(prefix='lesson_')
        try:
            wavs = {}
            for i, s in enumerate(job.get('slides') or []):
                p = os.path.join(tmp, f'v{i}.wav')
                silence(p, max(2.0, len(str(s.get('say') or '')) / 15))
                wavs[i] = p
            print(build(job, wavs, sys.argv[3], tmp))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        return
    t0, fails, done = time.time(), 0, 0
    while time.time() - t0 < BUDGET:
        r = work_once()
        if r in ('empty', 'rate'):
            break
        done += r == 'ok'
        fails = fails + 1 if r == 'fail' else 0
        if fails >= 2:
            break
    print(f'Tayyor: {done} ta dars · {time.time() - t0:.0f}s', flush=True)


if __name__ == '__main__':
    main()
