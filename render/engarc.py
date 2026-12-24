#!/usr/bin/env python3
# 📦 English Department: 20 MB dan katta (1100 MB gacha) ZIP/RAR arxivlarni ochish — GitHub Actions (render.yml → engarc).
# edu-bot arxivni navbatga qo'yadi va workflow'ni ishga tushiradi. Bu skript:
#   1) edu-app'dan (GitHub OIDC) navbatdagi ishni va bot kalitlarini oladi;
#   2) bot nomidan MTProto (Telethon) bilan arxivni yuklab oladi — Bot API 20 MB dan kattasini bermaydi;
#   3) fayllar ro'yxatini edu-bot'ga beradi — u nomidan saralaydi va qaysilari kerakligini qaytaradi;
#   4) kerakli fayllarni Telegram'ga jim yuklaydi (file_id oladi, xabarni o'chiradi) va natijani edu-bot'ga yozadi.
# Saralash, ko'rsatish va «✅ Saqlash» — edu-bot'da. Repo va Actions logi OCHIQ: logga faqat id, son va MB chiqadi —
# fayl nomlari, xato matnlari va kalitlar chiqmaydi (kalitlar ::add-mask:: bilan yashiriladi).
#   python3 render/engarc.py             — navbatdagi ishlar
#   python3 render/engarc.py --selftest  — tarmoqsiz: ZIP/RAR ro'yxat va ochish sinovi
import asyncio
import base64
import io
import json
import mimetypes
import os
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile

API = os.environ.get('ENGARC_API', 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/edu-app')
ARC_MAX = 400                      # edu-bot ham shuncha oladi
BIG_MAX = 1100 * 1024 * 1024       # arxiv chegarasi
BOT_UP_MAX = 49 * 1024 * 1024      # Bot API multipart chegarasi (50 MB) — undan kattasi MTProto orqali
TG_MAX = 2000 * 1024 * 1024        # Telegram fayl chegarasi
SEND_GAP = 1.1                     # bitta chatga xabarlar orasidagi pauza (Telegram cheklovi)
WORK = os.environ.get('RUNNER_TEMP') or tempfile.gettempdir()

PSW = '🔒 Arxiv parolli — parolsiz qilib qayta yuboring.'
BAD = 'Arxiv buzilgan yoki ko‘p qismli (part1/part2) — bitta butun arxiv qilib qayta yuboring.'
NOT_ARC = 'Bu ZIP yoki RAR arxiv emas — ZIP qilib qayta yuboring.'


class ArcError(Exception):
    """Foydalanuvchiga ko'rsatiladigan xato (matni botda chiqadi)."""


class Cancelled(Exception):
    pass


def log(s):
    print(s, flush=True)


def mask(v):
    if v:
        print(f'::add-mask::{v}', flush=True)


def mbs(n):
    return f'{(n or 0) / 1048576:.1f} MB'


# ---------- edu-app (GitHub OIDC) ----------
_tok = {'v': None, 'at': 0.0}


def oidc():
    if _tok['v'] and time.time() - _tok['at'] < 240:
        return _tok['v']
    url = os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=registan-render'
    req = urllib.request.Request(url, headers={'Authorization': 'bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    with urllib.request.urlopen(req, timeout=30) as r:
        _tok.update(v=json.load(r)['value'], at=time.time())
    return _tok['v']


def api(action, **body):
    data = json.dumps({'action': action, **body}).encode()
    last = {'ok': False, 'error': 'tarmoq'}
    for t in range(4):
        try:
            req = urllib.request.Request(API, data=data, method='POST', headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + oidc()})
            with urllib.request.urlopen(req, timeout=150) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            try:
                last = json.load(e)
            except Exception:
                last = {'ok': False, 'error': f'HTTP {e.code}'}
            if e.code in (400, 401, 403):
                return last
        except Exception as e:
            last = {'ok': False, 'error': type(e).__name__}
        time.sleep(3 * (t + 1))
    return last


# ---------- Bot API ----------
BOT = ''
_S = None
_last_send = [0.0]


def pace():
    w = _last_send[0] + SEND_GAP - time.time()
    if w > 0:
        time.sleep(w)
    _last_send[0] = time.time()


def tg_call(method, data, path=None, field=None, name=None, mime=None, timeout=60):
    """Bot API so'rovi. Xato matniga URL (token) tushmasligi uchun faqat istisno turi qaytariladi."""
    import requests
    global _S
    _S = _S or requests.Session()
    j = {'ok': False, 'description': 'so‘rov bo‘lmadi'}
    for t in range(6):
        try:
            if path:
                with open(path, 'rb') as fh:
                    r = _S.post(BOT + method, data=data, files={field: (name, fh, mime)}, timeout=timeout)
            else:
                r = _S.post(BOT + method, json=data, timeout=timeout)
            j = r.json()
        except Exception as e:
            j = {'ok': False, 'description': type(e).__name__}
            time.sleep(3 * (t + 1))
            continue
        if j.get('ok'):
            return j
        ra = (j.get('parameters') or {}).get('retry_after')
        if j.get('error_code') == 429 and ra:
            time.sleep(int(ra) + 1)
            continue
        return j
    return j


def mime_of(name):
    return mimetypes.guess_type(name)[0] or 'application/octet-stream'


def pick(m, name, size):
    """Yuborilgan xabardan file_id (eng-unpack upload() bilan bir xil)."""
    for t in ('video', 'audio', 'voice'):
        if m.get(t):
            x = m[t]
            break
    else:
        t, x = 'document', (m.get('document') or m.get('animation'))
    if not x or not x.get('file_id'):
        return {'ok': False, 'error': 'file_id kelmadi'}
    return {'ok': True, 'tg_type': t, 'file_id': x['file_id'], 'file_unique_id': x.get('file_unique_id'),
            'mime': x.get('mime_type') or mime_of(name), 'size': x.get('file_size') or size, 'title': x.get('title')}


def bot_upload(chat_id, fp, name, method, size):
    M = {'audio': ('sendAudio', 'audio'), 'video': ('sendVideo', 'video'), 'document': ('sendDocument', 'document')}
    order = [M.get(method, M['document'])] + ([M['document']] if method in ('audio', 'video') else [])
    j = {}
    for mm, field in order:
        data = {'chat_id': chat_id, 'disable_notification': 'true'}
        if mm == 'sendVideo':
            data['supports_streaming'] = 'true'
        if mm == 'sendDocument':
            data['disable_content_type_detection'] = 'true'
        pace()
        j = tg_call(mm, data, path=fp, field=field, name=name[-120:] or 'file', mime=mime_of(name), timeout=600)
        if j.get('ok'):
            break
    if not j.get('ok'):
        return {'ok': False, 'error': str(j.get('description') or 'yuklanmadi')[:200]}
    m = j['result']
    tg_call('deleteMessage', {'chat_id': chat_id, 'message_id': m['message_id']})
    return pick(m, name, size)


async def mt_upload(client, peer, chat_id, fp, name, method, size, prog):
    """50 MB dan katta: bot nomidan MTProto bilan yuboriladi, Bot API forwardMessage orqali file_id olinadi."""
    from telethon.tl.types import DocumentAttributeFilename
    pace()
    msg = await client.send_file(peer, fp, silent=True, attributes=[DocumentAttributeFilename(name)],
                                 force_document=(method == 'document'), supports_streaming=(method == 'video'),
                                 progress_callback=prog)
    pace()
    j = tg_call('forwardMessage', {'chat_id': chat_id, 'from_chat_id': chat_id, 'message_id': msg.id, 'disable_notification': True})
    ids = [msg.id] + ([j['result']['message_id']] if j.get('ok') else [])
    tg_call('deleteMessages', {'chat_id': chat_id, 'message_ids': ids})
    if not j.get('ok'):
        return {'ok': False, 'error': str(j.get('description') or 'file_id olinmadi')[:200]}
    return pick(j['result'], name, size)


# ---------- Arxiv ----------
def arc_kind(path):
    with open(path, 'rb') as f:
        h = f.read(8)
    if h[:4] in (b'PK\x03\x04', b'PK\x05\x06'):
        return 'zip'
    if h[:7] == b'Rar!\x1a\x07\x00' or h[:8] == b'Rar!\x1a\x07\x01\x00':
        return 'rar'
    return None


def zip_name(info):
    """UTF-8 belgisi yo'q nomlar: cp437 → utf-8, bo'lmasa cp866 (Windows'dagi kirill nomlar) — eng-unpack fixName bilan bir xil."""
    n = info.filename
    if info.flag_bits & 0x800:
        # UTF-8 belgili, lekin aslida bir baytli nom (ba'zi arxivlagichlar) — eng-unpack fixName kabi latin1 → utf-8/cp866
        if not any(0x80 <= ord(c) <= 0xFF for c in n) or any(ord(c) > 0xFF for c in n):
            return n
        raw = n.encode('latin-1')
    else:
        try:
            raw = n.encode('cp437')
        except UnicodeEncodeError:
            return n
    for enc in ('utf-8', 'cp866'):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass
    return n


def norm(p):
    p = p.replace('\\', '/')
    while p.startswith('./'):
        p = p[2:]
    return p.lstrip('/')


class Arc:
    def __init__(self, path, kind, work):
        self.kind, self.path, self.work, self.map = kind, path, work, {}
        self.xdir = os.path.join(work, 'x')
        if kind == 'zip':
            try:
                self.z = zipfile.ZipFile(path)
                infos = [i for i in self.z.infolist() if not i.is_dir()]
            except (zipfile.BadZipFile, OSError, ValueError):
                raise ArcError(BAD)
            if any(i.flag_bits & 1 for i in infos):
                raise ArcError(PSW)
            items = [(norm(zip_name(i)), i.file_size, i) for i in infos]
        else:
            import rarfile
            try:
                self.r = rarfile.RarFile(path)
                if self.r.needs_password():
                    raise ArcError(PSW)
                infos = [i for i in self.r.infolist() if not i.is_dir()]
            except rarfile.PasswordRequired:
                raise ArcError(PSW)
            except (rarfile.Error, OSError, ValueError):
                raise ArcError(BAD)
            if any(i.needs_password() for i in infos):
                raise ArcError(PSW)
            items = [(norm(i.filename), i.file_size, i) for i in infos]
        self.total = len(items)
        self.entries = []
        for p, sz, i in items[:ARC_MAX]:
            if p and p not in self.map:
                self.map[p] = i
                self.entries.append({'path': p, 'size': int(sz or 0)})

    def prepare(self, paths):
        """RAR: kerakli fayllar bitta unrar chaqiruvida ochiladi (solid arxivda har biri alohida juda sekin)."""
        if self.kind != 'rar' or not paths:
            return
        import rarfile
        try:
            self.r.extractall(self.xdir, members=[self.map[p] for p in paths if p in self.map])
        except rarfile.PasswordRequired:
            raise ArcError(PSW)
        except (rarfile.Error, OSError):
            raise ArcError(BAD)

    def file(self, p):
        """Diskdagi fayl yo'li (ZIP — shu faylni ochadi; RAR — prepare() ochgan)."""
        i = self.map[p]
        if self.kind == 'rar':
            fp = os.path.join(self.xdir, i.filename)
            if not os.path.isfile(fp):
                raise FileNotFoundError
            return fp
        fp = os.path.join(self.work, 'one.bin')
        with self.z.open(i) as src, open(fp, 'wb') as dst:
            shutil.copyfileobj(src, dst, 1 << 20)
        return fp


# ---------- Ish ----------
async def connect(cred):
    import logging
    logging.getLogger('telethon').setLevel(logging.ERROR)
    from telethon import TelegramClient
    from telethon.sessions import StringSession
    c = TelegramClient(StringSession(cred.get('session') or None), int(cred['api_id']), cred['api_hash'],
                       flood_sleep_threshold=180, request_retries=6, connection_retries=6)
    await c.start(bot_token=cred['bot'])
    s = c.session.save()
    if s and s != cred.get('session'):
        mask(s)
        api('engArcSession', session=s)
    return c


async def do_job(client, job, work):
    jid, chat_id = int(job['id']), int(job['chat_id'])
    last = [0.0]

    def prog(stage, done=0, total=0, force=False):
        if not force and time.time() - last[0] < 10:
            return
        last[0] = time.time()
        r = api('engArcProg', id=jid, stage=stage, done=int(done or 0), total=int(total or 0))
        if r.get('cancel'):
            raise Cancelled()

    msg = await client.get_messages(None, ids=int(job.get('msg_id') or 0)) if job.get('msg_id') else None
    if not msg or not getattr(msg, 'document', None):
        raise ArcError('Arxiv xabari topilmadi (o‘chirilgan bo‘lishi mumkin) — arxivni qayta yuboring.')
    size = int(msg.document.size or 0)
    if size > BIG_MAX:
        raise ArcError('Arxiv 1100 MB dan katta — qismlarga bo‘lib yuboring.')
    src = os.path.join(work, 'src.bin')
    t0 = time.time()
    await client.download_media(msg, file=src, progress_callback=lambda c, t: prog('dl', c, t))
    log(f'#{jid}: yuklandi {mbs(size)} / {time.time() - t0:.0f} s')
    kind = arc_kind(src)
    if not kind:
        raise ArcError(NOT_ARC)
    prog('ex', force=True)
    arc = Arc(src, kind, work)
    log(f'#{jid}: {kind}, {arc.total} fayl')
    r = api('engArcList', id=jid, kind=kind, entries=arc.entries, total=arc.total)
    if r.get('cancel'):
        raise Cancelled()
    if not r.get('ok'):
        raise RuntimeError('List')
    up = r.get('upload') or []
    arc.prepare([u['path'] for u in up])
    peer = await msg.get_input_chat()
    res, n_ok = [], 0

    def flush():
        nonlocal res
        if not res:
            return
        for _ in range(3):
            j = api('engArcFiles', id=jid, files=res)
            if j.get('cancel'):
                raise Cancelled()
            if j.get('ok'):
                break
            time.sleep(3)
        res = []

    for k, u in enumerate(up):
        name, method, p = str(u.get('name') or 'file'), str(u.get('method') or 'document'), u['path']
        try:
            fp = arc.file(p)
            sz = os.path.getsize(fp)
            if sz == 0:
                one = {'ok': False, 'error': 'bo‘sh fayl'}
            elif sz > TG_MAX:
                one = {'ok': False, 'error': '2 GB dan katta'}
            elif sz <= BOT_UP_MAX:
                one = bot_upload(chat_id, fp, name, method, sz)
            else:
                one = await mt_upload(client, peer, chat_id, fp, name, method, sz, lambda c, t: prog('up', k, len(up)))
            if arc.kind == 'zip' or one.get('ok'):
                os.remove(fp)
        except Cancelled:
            raise
        except Exception as e:
            one = {'ok': False, 'error': f'ochilmadi ({type(e).__name__})'}
        n_ok += 1 if one.get('ok') else 0
        res.append({'i': u['i'], 'path': p, **one})
        if len(res) >= 10:
            flush()
        prog('up', k + 1, len(up))
    flush()
    log(f'#{jid}: yuklandi {n_ok}/{len(up)}')
    j = api('engArcDone', id=jid)
    if not j.get('ok') and not j.get('cancel'):
        log(f'#{jid}: Done javobi yo‘q')


async def run_job(client, job):
    jid = int(job['id'])
    work = tempfile.mkdtemp(prefix=f'engarc{jid}_', dir=WORK)
    try:
        await do_job(client, job, work)
    except Cancelled:
        log(f'#{jid}: bekor qilindi')
    except ArcError as e:
        log(f'#{jid}: arxiv xatosi')
        api('engArcFail', id=jid, error=str(e))
    except Exception as e:
        log(f'#{jid}: xato {type(e).__name__}')
        api('engArcFail', id=jid, error=f'server xatosi ({type(e).__name__}) — arxivni qayta yuboring')
    finally:
        shutil.rmtree(work, ignore_errors=True)


async def remote_selftest(client):
    me = await client.get_me()
    res = {'me': me.username, 'bot': bool(me.bot), 'local': selftest(quiet=True)}
    try:
        import rarfile
        rarfile.tool_setup()
        res['rar_tool'] = True
    except Exception as e:
        res['rar_tool'] = type(e).__name__
    api('engArcTest', res=res)
    log(f'selftest: bot={res["bot"]} local={len(res["local"])} xato')


async def main():
    first = api('engArcNext')
    if not first.get('ok'):
        log(f'Next: {first.get("error")}')
        return 1
    job = first.get('job')
    if not job:
        log('Navbat bo‘sh')
        return 0
    cred = first.get('cred') or {}
    for v in (cred.get('bot'), cred.get('api_hash'), cred.get('session')):
        mask(v)
    global BOT
    BOT = f"https://api.telegram.org/bot{cred['bot']}/"
    client = await connect(cred)
    try:
        for _ in range(5):
            if job.get('test'):
                await remote_selftest(client)
            else:
                await run_job(client, job)
            nxt = api('engArcNext')
            job = nxt.get('job') if nxt.get('ok') else None
            if not job:
                break
    finally:
        await client.disconnect()
    return 0


# ---------- Sinov (tarmoqsiz) ----------
# ZIP: papkalar, __MACOSX, UTF-8 belgisiz kirill nom (cp866). RAR5: papkalar, bo'shliq, unicode nom (rarfile test fayli, ISC).
T_ZIP = ('UEsDBBQAAAAIAEFBmF1QuUqEGgAAABQFAAAfAAAAQmVnaW5uZXIvVW5pdCAxL1VuaXQgMSB0ZXN0LnBkZlMNcHHTNdQzUShJLS5RHeWMckY5o5yRzQEAUEsDBBQAAAAIAEFB'
         'mF1laDwUCgAAAPcBAAAmAAAAQmVnaW5uZXIvVW5pdCAyL0FjaGlldmVtZW50IHRlc3QgMS5tcDPzdDGuGAUjDgAAUEsDBBQAAAAIAEFBmF2DFtyMAwAAAAEAAAAMAAAAX19NQUNP'
         'U1gvLl94qwAAUEsDBBQAAAAIAEFBmF0AAAAAAgAAAAAAAAAJAAAAQmVnaW5uZXIvAwBQSwMEFAAACAAAAAAhAJe3Th4IAAAACAAAABUAAABCZWdpbm5lci/DosKlw6HDoi5wZGYl'
         'UERGIGN5clBLAQIUAxQAAAAIAEFBmF1QuUqEGgAAABQFAAAfAAAAAAAAAAAAAACAAQAAAABCZWdpbm5lci9Vbml0IDEvVW5pdCAxIHRlc3QucGRmUEsBAhQDFAAAAAgAQUGYXWVo'
         'PBQKAAAA9wEAACYAAAAAAAAAAAAAAIABVwAAAEJlZ2lubmVyL1VuaXQgMi9BY2hpZXZlbWVudCB0ZXN0IDEubXAzUEsBAhQDFAAAAAgAQUGYXYMW3IwDAAAAAQAAAAwAAAAAAAAA'
         'AAAAAIABpQAAAF9fTUFDT1NYLy5feFBLAQIUAxQAAAAIAEFBmF0AAAAAAgAAAAAAAAAJAAAAAAAAAAAAEAD9QdIAAABCZWdpbm5lci9QSwECFAMUAAAIAAAAACEAl7dOHggAAAAI'
         'AAAAFQAAAAAAAAAAAAAAgAH7AAAAQmVnaW5uZXIvw6LCpcOhw6IucGRmUEsFBgAAAAAFAAUAVQEAADYBAAAAAA==')
T_RAR5 = ('UmFyIRoHAQDz4YLrCwEFBwAGAQGAgIAAWyrxsjACAwuGAASGAKSDAsekBMmAAAESc3ViL2RpcjIvZmlsZTIudHh0CgMTCNwVX4XkBhNmaWxlMgokNHkgOAIDC4gABIgApIMC'
          'fSS3cYAAARpzdWIvd2l0aCBzcGFjZS9sb25nIGZuLnR4dAoDEyncFV9mv8sdbG9uZyBmbgoOjzxzOAIDC4UABIUApIMCwYnsL4AAARpzdWIvw7zItcSpw7bhuIvDqC9maWxlLnR4'
          'dAoDE0TdFV+dEHMIZmlsZQqvrxG4MAIDC4YABIYApIMCBPcp4oAAARJzdWIvZGlyMS9maWxlMS50eHQKAxP92xVfHJEnNGZpbGUxCtVl6Z4kAgMLAAUA7YMBAAAAAIAAAQhzdWIv'
          'ZGlyMgoDEwjcFV/ICfsT1nxQqSoCAwsABQDtgwEAAAAAgAABDnN1Yi93aXRoIHNwYWNlCgMTKdwVX1vbgh6UOOweJQIDCwAFAO2DAQAAAACAAAEJc3ViL2VtcHR5CgMT5dsVX/bv'
          '4ArIG6fPLQIDCwAFAO2DAQAAAACAAAERc3ViL8O8yLXEqcO24biLw6gKAxNE3RVfmSwqCYEdQEkkAgMLAAUA7YMBAAAAAIAAAQhzdWIvZGlyMQoDE/3bFV8Nrd40msCgER8CAwsA'
          'BQDtgwEAAAAAgAABA3N1YgoDEzLdFV+8OWMOHXdWUQMFBAA=')


def selftest(quiet=False, rar_dir=None):
    fails = []

    def chk(n, v):
        if not v:
            fails.append(n)

    with tempfile.TemporaryDirectory(dir=WORK) as d:
        def put(name, b64=None, raw=None):
            p = os.path.join(d, name)
            with open(p, 'wb') as f:
                f.write(raw if raw is not None else base64.b64decode(b64))
            return p

        # ZIP
        zp = put('t.zip', T_ZIP)
        chk('zip kind', arc_kind(zp) == 'zip')
        a = Arc(zp, 'zip', d)
        P = [e['path'] for e in a.entries]
        chk(f'zip list {P}', P == ['Beginner/Unit 1/Unit 1 test.pdf', 'Beginner/Unit 2/Achievement test 1.mp3', '__MACOSX/._x', 'Beginner/тест.pdf'])
        with open(a.file('Beginner/тест.pdf'), 'rb') as f:
            chk('zip kirill fayl', f.read() == b'%PDF cyr')
        chk('zip hajm', a.entries[0]['size'] == 1300)
        # parolli ZIP (shifrlangan belgi)
        bz = io.BytesIO()
        with zipfile.ZipFile(bz, 'w') as z:
            z.writestr('a.pdf', b'x')
        raw = bytearray(bz.getvalue())
        raw[6] |= 1                                   # local header: encrypted
        cd = raw.find(b'PK\x01\x02')
        raw[cd + 8] |= 1                              # central dir: encrypted
        try:
            Arc(put('p.zip', raw=bytes(raw)), 'zip', d)
            chk('zip parol', False)
        except ArcError as e:
            chk('zip parol matni', str(e) == PSW)
        chk('arxiv emas', arc_kind(put('n.bin', raw=b'%PDF-1.4 hello')) is None)
        try:
            Arc(put('b.zip', raw=b'PK\x03\x04' + b'\0' * 40), 'zip', d)
            chk('zip buzilgan', False)
        except ArcError as e:
            chk('zip buzilgan matni', str(e) == BAD)
        # RAR5 (unrar/unar/bsdtar kerak)
        try:
            import rarfile
            rarfile.tool_setup()
            have_tool = True
        except Exception:
            have_tool = False
        rp = put('t.rar', T_RAR5)
        chk('rar kind', arc_kind(rp) == 'rar')
        try:
            ra = Arc(rp, 'rar', os.path.join(d, 'r5'))
            RP = sorted(e['path'] for e in ra.entries)
            chk(f'rar list {RP}', RP == ['sub/dir1/file1.txt', 'sub/dir2/file2.txt', 'sub/with space/long fn.txt', 'sub/üȵĩöḋè/file.txt'])
            if have_tool:
                ra.prepare(['sub/üȵĩöḋè/file.txt', 'sub/with space/long fn.txt'])
                with open(ra.file('sub/üȵĩöḋè/file.txt'), 'rb') as f:
                    chk('rar unicode fayl', f.read() == b'file\n')
                with open(ra.file('sub/with space/long fn.txt'), 'rb') as f:
                    chk('rar bo‘shliqli fayl', f.read() == b'long fn\n')
            elif not quiet:
                log('⚠️ unrar yo‘q — RAR ochish tekshirilmadi (faqat ro‘yxat)')
        except ArcError as e:
            chk(f'rar xato {e}', False)
        # Qo'shimcha: rarfile test fayllari (lokal sinov uchun papka berilsa)
        if rar_dir:
            for fn, want in (('rar5-psw.rar', PSW), ('rar5-hpsw.rar', PSW), ('rar3-subdirs.rar', None), ('rar5-solid.rar', None), ('rar3-solid.rar', None)):
                fp = os.path.join(rar_dir, fn)
                if not os.path.exists(fp):
                    continue
                try:
                    x = Arc(fp, 'rar', os.path.join(d, fn))
                    if have_tool:
                        x.prepare([e['path'] for e in x.entries])
                        for e in x.entries:
                            chk(f'{fn} hajm', os.path.getsize(x.file(e['path'])) == e['size'])
                    chk(f'{fn}: xato kutilgan edi', want is None)
                except ArcError as e:
                    chk(f'{fn}: {e}', str(e) == want)
    if not quiet:
        log('✅ selftest: hammasi to‘g‘ri' if not fails else '❌ selftest:\n  ' + '\n  '.join(fails))
    return fails


if __name__ == '__main__':
    if '--selftest' in sys.argv:
        i = sys.argv.index('--selftest')
        sys.exit(1 if selftest(rar_dir=sys.argv[i + 1] if len(sys.argv) > i + 1 else None) else 0)
    sys.exit(asyncio.run(main()))
