// 📦 REGBOOKS (@Regbooks_bot) — markaz boti orqali kitob buyurtma qilish.
// Telegram'da bot boshqa botga yozolmaydi, shuning uchun filialning Telegram akkaunti (crm_secrets.regbooks_session) nomidan
// FAQAT @Regbooks_bot bilan yozishamiz: xabar yuborish, tugma bosish, oxirgi xabarlarni o'qish. Boshqa chatlar o'qilmaydi.
// Faqat ichki chaqiruv (x-cron-secret) — markaz boti (edu-bot).
// Amallar: status · ping · loginStart {apiId?, apiHash?, phone} · loginCode {code} · loginPassword {password} · logout
//          history {limit, photos} · send {text} · press {msgId, row, col} · contact · sendFile {b64, kind, name, caption} · file {msgId}
// Har javobda kb — REGBOOKS'ning hozir faol pastki klaviaturasi ({id, rows}) yoki null.
import { cryptoFix } from './cryptofix.ts'; // teleproto'dan oldin — serverda yo'q shifrlarni chetlatadi
import { admin, getSecret, json } from '../_shared/common.ts';
import { Api, TelegramClient } from 'npm:teleproto@1.236.0';
import { StringSession } from 'npm:teleproto@1.236.0/sessions';
import { computeCheck } from 'npm:teleproto@1.236.0/Password';
import { tpFix } from './tpfix.ts'; // gzip javoblar (fflate zaxira) va crc32
import { Logger } from 'npm:teleproto@1.236.0/extensions';
import { ConnectionTCPFull, ConnectionTCPIntermediate, ConnectionTCPObfuscated } from 'npm:teleproto@1.236.0/network/connection';
import net from 'node:net';
import { Buffer } from 'node:buffer';

const CONNS: Record<string, any> = { full: ConnectionTCPFull, int: ConnectionTCPIntermediate, obf: ConnectionTCPObfuscated };
// Diagnostika uchun: teleproto loglarini yig'ib oladi
class CapLog extends Logger {
  lines: string[] = [];
  t0 = Date.now();
  override log(level: any, message: string, error?: unknown) { if (this.lines.length < 60) this.lines.push(`${Date.now() - this.t0}ms ${level}: ${String(message).slice(0, 220)}${error ? ' | ' + errMsg(error).slice(0, 200) : ''}`); }
}

const BOT = 'Regbooks_bot';
const K = { id: 'regbooks_api_id', hash: 'regbooks_api_hash', sess: 'regbooks_session', login: 'regbooks_login', peer: 'regbooks_peer' };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const put = async (key: string, value: string) => { await admin.from('crm_secrets').upsert({ key, value }); };
const errMsg = (e: any) => String(e?.errorMessage || e?.message || e);

async function connect(sess: string, apiId?: number, apiHash?: string, o: { conn?: string; log?: CapLog } = {}) {
  apiId ||= Number(await getSecret(K.id));
  apiHash ||= await getSecret(K.hash);
  if (!apiId || !apiHash) throw new Error('api_id / api_hash kiritilmagan');
  const c = new TelegramClient(new StringSession(sess), apiId, apiHash, {
    connectionRetries: 2, requestRetries: 2, retryDelay: 600, autoReconnect: false, floodSleepThreshold: 5, catchUp: false, timeout: 8,
    deviceModel: 'Registan CRM', systemVersion: 'server', appVersion: '1.0', langCode: 'uz', systemLangCode: 'uz',
    ...(o.conn && CONNS[o.conn] ? { connection: CONNS[o.conn] } : {}),
    ...(o.log ? { baseLogger: o.log } : {})
  } as any);
  if (o.log) (c as any).setLogLevel?.('debug'); else (c as any).setLogLevel?.('error');
  await c.connect();
  return c;
}

// Xom TCP sinovi: shifrlanmagan req_pq_multi (intermediate) yuborib, javob kelishini tekshiradi
const DC = '149.154.167.51';
function reqPq(): Uint8Array {
  const pkt = new Uint8Array(48); const v = new DataView(pkt.buffer);
  v.setUint32(0, 0xeeeeeeee, true); v.setUint32(4, 40, true);           // intermediate tegi + uzunlik
  v.setBigUint64(16, BigInt(Math.floor(Date.now() / 1000)) << 32n, true); // auth_key_id=0 (8..15), message_id
  v.setUint32(24, 20, true); v.setUint32(28, 0xbe7e8ef1, true);           // uzunlik, req_pq_multi
  pkt.set(crypto.getRandomValues(new Uint8Array(16)), 32);
  return pkt;
}
async function rawNode(ms = 7000) {
  const t0 = Date.now();
  return await new Promise<any>((res) => {
    let tc = -1, got = 0, fin = false;
    const s = net.createConnection({ host: DC, port: 443 });
    const done = (x: any = {}) => { if (fin) return; fin = true; clearTimeout(timer); try { s.destroy(); } catch { /* */ } res({ connectMs: tc, got, ms: Date.now() - t0, ...x }); };
    const timer = setTimeout(() => done({ error: 'timeout' }), ms);
    s.on('connect', () => { tc = Date.now() - t0; s.write(reqPq()); });
    s.on('data', (d: Uint8Array) => { got += d.length; if (got >= 8) done(); });
    s.on('error', (e: any) => done({ error: errMsg(e) }));
  });
}
async function rawDeno(ms = 7000) {
  const t0 = Date.now();
  try {
    const conn: any = await Promise.race([Deno.connect({ hostname: DC, port: 443 }), sleep(ms).then(() => null)]);
    if (!conn) return { error: 'connect timeout', ms: Date.now() - t0 };
    const tc = Date.now() - t0;
    try {
      await conn.write(reqPq());
      const n = await Promise.race([conn.read(new Uint8Array(512)), sleep(ms).then(() => -1)]);
      return { connectMs: tc, got: n, ms: Date.now() - t0 };
    } finally { try { conn.close(); } catch { /* */ } }
  } catch (e) { return { error: errMsg(e), ms: Date.now() - t0 }; }
}
async function tryConn(kind: string, ms = 25000) {
  const log = new CapLog('debug' as any); const t0 = Date.now(); let c: any;
  try {
    c = await Promise.race([connect('', 1, '0'.repeat(32), { conn: kind, log }), sleep(ms).then(() => { throw new Error(`timeout ${ms}ms`); })]);
    return { kind, reached: true, ms: Date.now() - t0, log: log.lines.slice(-25) };
  } catch (e) {
    const m = errMsg(e);
    return { kind, reached: /API_ID/.test(m), error: m.slice(0, 200), ms: Date.now() - t0, log: log.lines.slice(-25) };
  } finally { if (c) close(c).catch(() => {}); }
}
async function close(c: any) {
  try { await c.destroy(); } catch { try { await c.disconnect(); } catch { /* */ } }
}

// @Regbooks_bot peer'i bir marta aniqlanadi (resolveUsername kunlik cheklovli)
async function peerOf(c: any) {
  const saved = await getSecret(K.peer);
  if (saved) { try { const p = JSON.parse(saved); if (p.id && p.hash) return new Api.InputPeerUser({ userId: p.id, accessHash: p.hash } as any); } catch { /* */ } }
  const ip: any = await c.getInputEntity(BOT);
  await put(K.peer, JSON.stringify({ id: String(ip.userId), hash: String(ip.accessHash) }));
  return ip;
}

function kindOf(t: any): string {
  const n = String(t?.className || '');
  if (n === 'InlineButtonTypeCallback') return 'cb';
  if (n === 'InlineButtonTypeUrl' || n === 'InlineButtonTypeUrlAuth') return 'url';
  if (/WebView/.test(n)) return 'web';
  if (n === 'InlineButtonTypeCopy') return 'copy';
  if (n === 'ButtonTypeRequestPhone') return 'phone';
  if (!n || n === 'ButtonTypeDefault') return 'text';
  return 'other';
}
function ser(m: any) {
  const rm = m.replyMarkup, rn = String(rm?.className || '');
  const rows = (rm?.rows || []).map((r: any) => (r.buttons || []).map((b: any) => ({ text: String(b.text || ''), kind: kindOf(b.type), ...(b.type?.url && kindOf(b.type) === 'url' ? { url: String(b.type.url) } : {}) })));
  const md = String(m.media?.className || '');
  return {
    id: m.id, out: !!m.out, date: Number(m.date) || 0, edit: Number(m.editDate) || 0, text: String(m.message || ''),
    media: md === 'MessageMediaPhoto' ? 'photo' : md === 'MessageMediaDocument' ? 'doc' : md === 'MessageMediaContact' ? 'contact' : md === 'MessageMediaInvoice' ? 'invoice' : md && md !== 'MessageMediaWebPage' ? 'other' : '',
    file: md === 'MessageMediaDocument' ? String((m.media.document?.attributes || []).find((a: any) => a.fileName)?.fileName || '') : '',
    inline: rn === 'ReplyInlineMarkup' ? rows : [],
    keyboard: rn === 'ReplyKeyboardMarkup' ? rows : [],
    hideKb: rn === 'ReplyKeyboardHide'
  };
}
// Rasmlar (kitob muqovalari) — o'rtacha o'lchamda, ko'pi bilan 3 ta, vaqt cheklovi bilan
async function photos(c: any, msgs: any[], budget = 7000) {
  const out: Record<string, string> = {};
  const t0 = Date.now();
  for (const m of msgs.filter((x: any) => x.media?.className === 'MessageMediaPhoto').slice(-3)) {
    if (Date.now() - t0 > budget) break;
    try {
      const sizes = (m.media.photo?.sizes || []).filter((s: any) => /^PhotoSize(Progressive)?$/.test(String(s.className)));
      const pick = sizes.find((s: any) => s.type === 'x') || sizes.find((s: any) => s.type === 'm') || sizes[sizes.length - 1];
      const buf: any = await c.downloadMedia(m, pick ? { thumb: pick } : {});
      if (buf && buf.length && buf.length < 1_500_000) out[String(m.id)] = buf.toString('base64');
    } catch (e) { console.error('regbooks photo', m.id, errMsg(e)); }
  }
  return out;
}
// Harakatdan keyin bot javobini kutamiz: yangi kiruvchi xabarlar va (tugma bosilganda) shu xabarning tahriri
async function waitReply(c: any, p: any, afterId: number, watch?: { id: number; edit: number }, ms = 9000) {
  const t0 = Date.now();
  let sig = '', got: any[] = [], edited: any = null;
  while (Date.now() - t0 < ms) {
    await sleep(got.length || edited ? 1000 : 700);
    const list = [...(await c.getMessages(p, { limit: 10 }))];
    got = list.filter((m: any) => m.id > afterId && !m.out).reverse();
    if (watch) {
      const w = list.find((m: any) => m.id === watch.id) || (await c.getMessages(p, { ids: watch.id }))[0];
      if (w && (Number(w.editDate) || 0) > watch.edit) edited = w;
    }
    const s = got.map((m: any) => `${m.id}:${m.editDate || 0}`).join(',') + '|' + (edited ? edited.editDate : '');
    if ((got.length || edited) && s === sig) break;
    sig = s;
  }
  return { got, edited };
}
async function finish(c: any) {
  await put(K.sess, c.session.save());
  await put(K.login, '');
  await put(K.peer, '');
  const me: any = await c.getMe();
  return { ok: true, me: meOf(me) };
}
// Pastki klaviatura (ReplyKeyboardMarkup) keyingi xabarlarda ham saqlanadi — oxirgisini topamiz
async function activeKb(c: any, p: any) {
  for (const m of [...(await c.getMessages(p, { limit: 15 }))]) {
    if (m.out) continue;
    const s = ser(m);
    if (s.hideKb) return null;
    if (s.keyboard.length) return { id: s.id, rows: s.keyboard };
  }
  return null;
}
const meOf = (u: any) => ({ name: [u?.firstName, u?.lastName].filter(Boolean).join(' '), username: u?.username || '', phone: u?.phone ? '+' + String(u.phone).replace(/^\+/, '') : '' });

Deno.serve(async req => {
  const cron = await getSecret('cron_secret');
  if (!cron || req.headers.get('x-cron-secret') !== cron) return json({ ok: false, error: 'forbidden' }, 403);
  const b = await req.json().catch(() => ({}));
  let c: any = null;
  try {
    switch (b.action) {
      // Telegram serverigacha yetib borishni tekshirish (soxta api_id: API_ID_INVALID kutiladi)
      case 'ping': {
        const t0 = Date.now();
        try { c = await connect('', 1, '0'.repeat(32)); return json({ ok: true, reached: true, ms: Date.now() - t0, cryptoFix, tpFix }); }
        catch (e) { const m = errMsg(e); return json({ ok: /API_ID_INVALID|API_ID/.test(m), reached: /API_ID/.test(m), error: m.slice(0, 200), ms: Date.now() - t0, cryptoFix, tpFix }); }
      }
      case 'diag': {
        const [node, deno] = await Promise.all([rawNode(), rawDeno()]);
        const kinds = (Array.isArray(b.kinds) ? b.kinds : ['full', 'obf']).filter((k: string) => CONNS[k]).slice(0, 3);
        const tp = await Promise.all(kinds.map((k: string) => tryConn(k, Number(b.ms) || 25000)));
        return json({ ok: true, cryptoFix, tpFix, raw: { node, deno }, tp });
      }
      case 'status': {
        const [sess, id, hash, login] = await Promise.all([getSecret(K.sess), getSecret(K.id), getSecret(K.hash), getSecret(K.login)]);
        if (!sess) return json({ ok: true, connected: false, hasApi: !!(id && hash), pending: !!login });
        c = await connect(sess);
        return json({ ok: true, connected: true, me: meOf(await c.getMe()) });
      }
      case 'loginStart': {
        const apiId = Number(b.apiId) || Number(await getSecret(K.id));
        const apiHash = String(b.apiHash || await getSecret(K.hash) || '').trim().toLowerCase();
        const phone = '+' + String(b.phone || '').replace(/\D/g, '');
        if (!apiId || !/^[0-9a-f]{32}$/.test(apiHash)) return json({ ok: false, error: 'api_id yoki api_hash noto‘g‘ri' });
        if (phone.length < 12) return json({ ok: false, error: 'Telefon raqam noto‘g‘ri' });
        c = await connect('', apiId, apiHash);
        const r: any = await c.sendCode({ apiId, apiHash }, phone);
        await put(K.id, String(apiId));
        await put(K.hash, apiHash);
        await put(K.login, JSON.stringify({ phone, hash: r.phoneCodeHash, sess: c.session.save(), at: Date.now() }));
        return json({ ok: true, viaApp: !!r.isCodeViaApp });
      }
      case 'loginCode': {
        const L = JSON.parse((await getSecret(K.login)) || '{}');
        if (!L.hash) return json({ ok: false, expired: true, error: 'Avval kod so‘rang' });
        c = await connect(L.sess);
        try {
          const r: any = await c.invoke(new Api.auth.SignIn({ phoneNumber: L.phone, phoneCodeHash: L.hash, phoneCode: String(b.code || '').replace(/\D/g, '') }));
          if (/SignUpRequired/.test(String(r?.className))) return json({ ok: false, error: 'Bu raqamda Telegram akkaunti yo‘q' });
          return json(await finish(c));
        } catch (e) {
          const m = errMsg(e);
          if (/SESSION_PASSWORD_NEEDED/.test(m)) {
            await put(K.login, JSON.stringify({ ...L, sess: c.session.save(), pw: true }));
            const pw: any = await c.invoke(new Api.account.GetPassword());
            return json({ ok: false, needPassword: true, hint: pw?.hint || '' });
          }
          if (/PHONE_CODE_INVALID/.test(m)) return json({ ok: false, error: 'Kod noto‘g‘ri — qaytadan yozing' });
          if (/PHONE_CODE_EXPIRED|PHONE_CODE_EMPTY/.test(m)) { await put(K.login, ''); return json({ ok: false, expired: true, error: 'Kod eskirgan — qaytadan boshlang' }); }
          throw e;
        }
      }
      case 'loginPassword': {
        const L = JSON.parse((await getSecret(K.login)) || '{}');
        if (!L.sess) return json({ ok: false, expired: true, error: 'Avval kod so‘rang' });
        c = await connect(L.sess);
        const pw: any = await c.invoke(new Api.account.GetPassword());
        try { await c.invoke(new Api.auth.CheckPassword({ password: await computeCheck(pw, String(b.password || '')) })); }
        catch (e) { if (/PASSWORD_HASH_INVALID/.test(errMsg(e))) return json({ ok: false, error: 'Parol noto‘g‘ri' }); throw e; }
        return json(await finish(c));
      }
      case 'logout': {
        const sess = await getSecret(K.sess);
        if (sess) { try { c = await connect(sess); await c.invoke(new Api.auth.LogOut()); } catch (e) { console.error('regbooks logout', errMsg(e)); } }
        await Promise.all([put(K.sess, ''), put(K.login, ''), put(K.peer, '')]);
        return json({ ok: true });
      }
      case 'history': case 'send': case 'press': case 'contact': case 'sendFile': case 'file': {
        const sess = await getSecret(K.sess);
        if (!sess) return json({ ok: false, needLogin: true, error: 'REGBOOKS akkaunti ulanmagan' });
        c = await connect(sess);
        const p = await peerOf(c);
        if (b.action === 'history') {
          const list = [...(await c.getMessages(p, { limit: Math.min(20, Number(b.limit) || 5) }))].reverse();
          return json({ ok: true, msgs: list.map(ser), photos: b.photos ? await photos(c, list.filter((m: any) => !m.out)) : {}, kb: await activeKb(c, p) });
        }
        if (b.action === 'send') {
          const text = String(b.text || '').trim().slice(0, 4000);
          if (!text) return json({ ok: false, error: 'Bo‘sh xabar' });
          const sent: any = await c.sendMessage(p, { message: text });
          const { got } = await waitReply(c, p, sent.id);
          return json({ ok: true, sent: sent.id, msgs: got.map(ser), photos: await photos(c, got), kb: await activeKb(c, p) });
        }
        if (b.action === 'sendFile') {
          const buf: any = Buffer.from(String(b.b64 || ''), 'base64');
          if (!buf.length || buf.length > 5_000_000) return json({ ok: false, error: 'Fayl hajmi 5 MB gacha bo‘lishi kerak' });
          const photo = b.kind === 'photo';
          buf.name = (String(b.name || (photo ? 'rasm.jpg' : 'fayl.bin')).replace(/[^\w.\-]+/g, '_').slice(-80)) || 'fayl.bin';
          if (photo && !/\.(jpe?g|png|webp)$/i.test(buf.name)) buf.name += '.jpg';
          const sent: any = await c.sendFile(p, { file: buf, caption: String(b.caption || '').slice(0, 1000), forceDocument: !photo, workers: 1 } as any);
          const { got } = await waitReply(c, p, sent.id);
          return json({ ok: true, sent: sent.id, msgs: got.map(ser), photos: await photos(c, got), kb: await activeKb(c, p) });
        }
        if (b.action === 'file') {
          const [fm]: any = await c.getMessages(p, { ids: Number(b.msgId) });
          if (!fm?.media || fm.out) return json({ ok: false, error: 'Fayl topilmadi' });
          const size = Number(fm.media.document?.size || 0);
          if (size > 5_000_000) return json({ ok: false, error: 'Fayl 5 MB dan katta — REGBOOKS ilovasining o‘zidan oling' });
          const buf: any = await c.downloadMedia(fm, {});
          if (!buf?.length) return json({ ok: false, error: 'Faylni yuklab bo‘lmadi' });
          const isPhoto = fm.media.className === 'MessageMediaPhoto';
          return json({ ok: true, name: ser(fm).file || (isPhoto ? `regbooks_${fm.id}.jpg` : `regbooks_${fm.id}`), mime: isPhoto ? 'image/jpeg' : String(fm.media.document?.mimeType || 'application/octet-stream'), b64: Buffer.from(buf).toString('base64') });
        }
        const top = (await c.getMessages(p, { limit: 1 }))[0]?.id || 0;
        if (b.action === 'contact') {
          const me: any = await c.getMe();
          await c.invoke(new Api.messages.SendMedia({ peer: p, message: '', media: new Api.InputMediaContact({ phoneNumber: String(me.phone || ''), firstName: me.firstName || 'Registan', lastName: me.lastName || '', vcard: '' }) }));
          const { got } = await waitReply(c, p, top);
          return json({ ok: true, msgs: got.map(ser), photos: await photos(c, got), kb: await activeKb(c, p) });
        }
        // press: inline tugma (callback/url/web) yoki pastki klaviatura tugmasi (matn/telefon)
        const [m]: any = await c.getMessages(p, { ids: Number(b.msgId) });
        const btn = m?.replyMarkup?.rows?.[Number(b.row)]?.buttons?.[Number(b.col)];
        if (!btn) return json({ ok: false, stale: true, error: 'Tugma topilmadi — xabar o‘zgargan. 🔄 Yangilang' });
        const k = kindOf(btn.type), inline = String(m.replyMarkup.className) === 'ReplyInlineMarkup';
        if (k === 'url') return json({ ok: true, url: String(btn.type.url) });
        if (k === 'copy') return json({ ok: true, copy: String(btn.type.copyText || '') });
        if (k === 'web') {
          const r: any = inline
            ? await c.invoke(new Api.messages.RequestWebView({ peer: p, bot: p, url: String(btn.type.url), platform: 'android' }))
            : await c.invoke(new Api.messages.RequestSimpleWebView({ bot: p, url: String(btn.type.url), platform: 'android' }));
          return json({ ok: true, url: String(r?.url || ''), web: true });
        }
        if (!inline) {
          if (k === 'phone') {
            const me: any = await c.getMe();
            await c.invoke(new Api.messages.SendMedia({ peer: p, message: '', media: new Api.InputMediaContact({ phoneNumber: String(me.phone || ''), firstName: me.firstName || 'Registan', lastName: me.lastName || '', vcard: '' }) }));
            const { got } = await waitReply(c, p, top);
            return json({ ok: true, sentText: '📱 Telefon raqam', msgs: got.map(ser), photos: await photos(c, got), kb: await activeKb(c, p) });
          }
          if (k !== 'text') return json({ ok: false, error: 'Bu tugma turi qo‘llab-quvvatlanmaydi' });
          const sent: any = await c.sendMessage(p, { message: String(btn.text) });
          const { got } = await waitReply(c, p, sent.id);
          return json({ ok: true, sentText: String(btn.text), msgs: got.map(ser), photos: await photos(c, got), kb: await activeKb(c, p) });
        }
        if (k !== 'cb') return json({ ok: false, error: 'Bu tugma turi qo‘llab-quvvatlanmaydi' });
        let ans: any = null;
        try { ans = await c.invoke(new Api.messages.GetBotCallbackAnswer({ peer: p, msgId: m.id, data: btn.type.data })); }
        catch (e) { if (!/BOT_RESPONSE_TIMEOUT|DATA_INVALID/.test(errMsg(e))) throw e; }
        const { got, edited } = await waitReply(c, p, top, { id: m.id, edit: Number(m.editDate) || 0 }, 7000);
        return json({ ok: true, pressed: String(btn.text), answer: String(ans?.message || ''), alert: !!ans?.alert, url: String(ans?.url || ''), edited: edited ? ser(edited) : null, msgs: got.map(ser), photos: await photos(c, edited ? [...got, edited] : got), kb: await activeKb(c, p) });
      }
      default:
        return json({ ok: false, error: 'Noma’lum amal' }, 400);
    }
  } catch (e) {
    const m = errMsg(e);
    console.error('regbooks', b.action, m);
    if (/AUTH_KEY_UNREGISTERED|SESSION_REVOKED|USER_DEACTIVATED|AUTH_KEY_DUPLICATED|SESSION_EXPIRED/.test(m)) {
      await put(K.sess, '');
      return json({ ok: false, needLogin: true, error: 'Telegram sessiyasi tugagan — akkauntni qayta ulang' });
    }
    const fw = m.match(/FLOOD_WAIT_(\d+)|wait of (\d+) seconds/i);
    return json({ ok: false, error: fw ? `Telegram cheklovi: ${fw[1] || fw[2]} soniya kuting` : m.slice(0, 300) });
  } finally {
    if (c) await close(c);
  }
});
