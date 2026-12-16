// =========================================================
// Video-darslar (Zoom o'rnida): 8x8 Jitsi as a Service (JaaS)
//  token  — xodim (Supabase JWT, moderator) yoki a'zo (Telegram initData, oddiy qatnashuvchi) uchun
//           JaaS JWT (RS256) + davomat tokeni
//  instant— xodim: tezkor dars yaratib darhol boshlash
//  end    — xodim: darsni yakunlash
//  ping   — davomat (join / ping / leave), davomat tokeni bilan
//  status — admin: JaaS ulanganmi
//  ?hook=<maxfiy> — JaaS webhook: yozuv tayyor (RECORDING_UPLOADED), xona yopildi (ROOM_DESTROYED)
// Shaxsiy kalit faqat serverda (ka_secrets) — brauzerga hech qachon chiqmaydi.
// =========================================================
import { admin, botToken, callerStaff, cors, esc, fmtDate, getSecret, getSetting, json, jitsiUrl, meetButton, notifyStaff, send } from '../_shared/common.ts';

const enc = new TextEncoder();
const b64u = (b: Uint8Array | string) => {
  const bytes = typeof b === 'string' ? enc.encode(b) : b;
  let s = '';
  bytes.forEach(x => { s += String.fromCharCode(x); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

async function hmac(key: Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

// ---------------- Telegram initData ----------------
async function verifyInitData(initData: string, token: string) {
  if (!initData || !token) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dcs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac(enc.encode('WebAppData'), token);
  if (hex(await hmac(secret, dcs)) !== hash) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null;
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}

// ---------------- JaaS JWT (RS256) ----------------
// PKCS#1 ("BEGIN RSA PRIVATE KEY") kalitni PKCS#8 ga o'rash (WebCrypto faqat PKCS#8 qabul qiladi)
function derLen(n: number) {
  if (n < 0x80) return [n];
  const out: number[] = [];
  while (n > 0) { out.unshift(n & 0xff); n >>= 8; }
  return [0x80 | out.length, ...out];
}
function pkcs1to8(pkcs1: Uint8Array) {
  const algId = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octet = [0x04, ...derLen(pkcs1.length), ...pkcs1];
  const body = [0x02, 0x01, 0x00, ...algId, ...octet];
  return new Uint8Array([0x30, ...derLen(body.length), ...body]);
}

let keyCache: { pem: string; key: CryptoKey } | null = null;
async function signingKey(pem: string) {
  if (keyCache?.pem === pem) return keyCache.key;
  const isPkcs1 = /BEGIN RSA PRIVATE KEY/.test(pem);
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', isPkcs1 ? pkcs1to8(der) : der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  keyCache = { pem, key };
  return key;
}

type Jaas = { appId: string; kid: string; pem: string };
async function jaasConfig(): Promise<Jaas | null> {
  const [appId, kid, pem] = await Promise.all([getSecret('jaas_app_id'), getSecret('jaas_kid'), getSecret('jaas_private_key')]);
  if (!appId || !kid || !pem) return null;
  return { appId: appId.trim(), kid: kid.includes('/') ? kid.trim() : `${appId.trim()}/${kid.trim()}`, pem };
}

async function jaasJwt(cfg: Jaas, room: string, user: { id: string; name: string; moderator: boolean }, ttlSec: number) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', kid: cfg.kid, typ: 'JWT' };
  const payload = {
    aud: 'jitsi', iss: 'chat', sub: cfg.appId, room, nbf: now - 30, exp: now + ttlSec,
    context: {
      user: { id: user.id, name: user.name, avatar: '', email: '', moderator: user.moderator ? 'true' : 'false' },
      features: { livestreaming: 'false', recording: user.moderator ? 'true' : 'false', transcription: 'false', 'outbound-call': 'false' }
    }
  };
  const data = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await signingKey(cfg.pem), enc.encode(data)));
  return `${data}.${b64u(sig)}`;
}

// ---------------- Davomat tokeni ----------------
type Att = { m: number; mb?: number; st?: string; n: string; e: number };
async function attendToken(a: Att) {
  const body = b64u(JSON.stringify(a));
  return `${body}.${b64u(await hmac(enc.encode(await getSecret('meet_secret')), body))}`;
}
async function readAttend(t: string): Promise<Att | null> {
  const [body, sig] = String(t || '').split('.');
  if (!body || !sig) return null;
  if (b64u(await hmac(enc.encode(await getSecret('meet_secret')), body)) !== sig) return null;
  try {
    const a = JSON.parse(new TextDecoder().decode(unb64u(body))) as Att;
    return a.e > Date.now() / 1000 ? a : null;
  } catch { return null; }
}

// ---------------- Yordamchilar ----------------
async function canHost(staff: { id: string; role: string }, mt: any) {
  if (staff.role === 'admin') return true;
  if (staff.role !== 'moderator') return false;
  if (!mt.group_id) return true;
  const { data } = await admin.from('ka_groups').select('moderator_id').eq('id', mt.group_id).maybeSingle();
  return data?.moderator_id === staff.id;
}

function joinWindowOk(mt: any) {
  if (mt.status === 'live') return true;
  if (mt.status === 'ended') return false;
  const start = new Date(mt.starts_at).getTime();
  return Date.now() >= start - 15 * 60000 && Date.now() <= start + (mt.duration_min + 60) * 60000;
}

async function tokenResponse(cfg: Jaas, mt: any, user: { id: string; name: string; moderator: boolean }, att: Omit<Att, 'e'>) {
  const ttl = Math.max(3600, Math.round((new Date(mt.starts_at).getTime() + (mt.duration_min + 120) * 60000 - Date.now()) / 1000));
  const { data: g } = mt.group_id ? await admin.from('ka_groups').select('name').eq('id', mt.group_id).maybeSingle() : { data: null };
  return json({
    ok: true,
    domain: '8x8.vc',
    appId: cfg.appId,
    roomName: `${cfg.appId}/${mt.room}`,
    jwt: await jaasJwt(cfg, mt.room, user, Math.min(ttl, 12 * 3600)),
    attend: await attendToken({ ...att, e: Math.floor(Date.now() / 1000) + 12 * 3600 }),
    moderator: user.moderator,
    meeting: { id: mt.id, title: mt.title, notes: mt.notes, starts_at: mt.starts_at, duration_min: mt.duration_min, lobby: mt.lobby, record: mt.record, status: mt.status, group: g?.name || null }
  });
}

async function startMeeting(mt: any, staffId: string) {
  if (mt.status === 'live') return mt;
  const { data } = await admin.from('ka_meetings').update({ status: 'live', started_at: new Date().toISOString(), host_id: staffId, reminded: true })
    .eq('id', mt.id).neq('status', 'live').select('*').maybeSingle();
  if (!data) return mt;
  // Dars boshlandi — o'quvchilarga botda «Darsga kirish» tugmasi (ilova ichida ochiladi)
  const job = notifyLive(data).catch(e => console.error('notifyLive', e));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(job); else await job;
  return data;
}

/** Dars jonli boshlanganda: guruh darsi — guruh a'zolariga, ochiq (tezkor) dars — barcha faol a'zolarga. */
async function notifyLive(mt: any) {
  let members: { chat_id: number; full_name: string }[] = [];
  let groupName = '';
  if (mt.group_id) {
    const [{ data }, { data: g }] = await Promise.all([
      admin.from('ka_group_members').select('member:ka_members(chat_id,full_name,status)').eq('group_id', mt.group_id),
      admin.from('ka_groups').select('name').eq('id', mt.group_id).maybeSingle()
    ]);
    members = (data || []).map(x => x.member as any).filter(m => m?.chat_id && m.status === 'active');
    groupName = g?.name || '';
  } else {
    const { data } = await admin.from('ka_members').select('chat_id,full_name').eq('status', 'active').not('chat_id', 'is', null).limit(3000);
    members = (data || []) as any;
  }
  const btn = await meetButton('🎥 Darsga kirish', mt.id, mt.room);
  let n = 0;
  for (const m of members) {
    const r = await send(m.chat_id,
      `🔴 <b>Dars boshlandi!</b>\n\n🎥 <b>${esc(mt.title)}</b>${groupName ? `\n👥 ${esc(groupName)}` : ''}\n🕒 ${mt.duration_min} daqiqa\n\nPastdagi tugmani bosing — dars ilova ichida ochiladi.`,
      { reply_markup: { inline_keyboard: [[btn]] } }).catch(() => null);
    if (r?.ok) n++;
    await new Promise(r => setTimeout(r, 40));
  }
  return n;
}

// ---------------- JaaS webhook ----------------
async function onWebhook(body: any) {
  const type = String(body.eventType || '');
  const fqn = String(body.fqn || body.data?.fqn || '');
  const room = fqn.includes('/') ? fqn.split('/').slice(1).join('/') : fqn;
  const { data: mt } = room ? await admin.from('ka_meetings').select('id,title,group_id').eq('room', room).maybeSingle() : { data: null };
  if (type === 'RECORDING_UPLOADED' && body.data?.preAuthenticatedLink) {
    await admin.from('ka_recordings').insert({
      meeting_id: mt?.id || null, room, url: body.data.preAuthenticatedLink,
      duration_sec: Number(body.data.durationSec || body.data.duration || 0) || null,
      expires_at: new Date(Date.now() + 24 * 3600_000).toISOString()
    });
    await notifyStaff(`🎬 <b>Dars yozuvi tayyor</b>${mt ? `: ${esc(mt.title)}` : ''}\n⚠️ Havola 24 soat amal qiladi — yuklab oling.\n${esc(body.data.preAuthenticatedLink)}`, ['admin', 'moderator']);
  }
  if (type === 'ROOM_DESTROYED' && mt) {
    await admin.from('ka_meetings').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', mt.id).neq('status', 'ended');
    await admin.from('ka_attendance').update({ left_at: new Date().toISOString() }).eq('meeting_id', mt.id).is('left_at', null);
  }
  return json({ ok: true });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST kerak' }, 405);
  const url = new URL(req.url);
  const body = await req.json().catch(() => ({}));

  const hook = url.searchParams.get('hook');
  if (hook !== null) {
    const real = await getSecret('jaas_webhook_secret');
    if (!real || hook !== real) return json({ ok: false }, 403);
    return onWebhook(body);
  }

  const action = String(body.action || '');

  // Bir martalik: JaaS kalit juftligini serverda yaratish (shaxsiy kalit bazadan chiqmaydi, ochiq kalit qaytadi).
  // Faqat bazaning o'zidan (pg_net, cron_secret bilan) chaqiriladi.
  if (action === 'genkey') {
    const secret = await getSecret('cron_secret');
    if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ ok: false }, 403);
    const existing = await getSecret('jaas_public_key');
    if (existing && !body.force) return json({ ok: true, existed: true, publicKey: existing });
    const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const pem = (der: ArrayBuffer, label: string) => `-----BEGIN ${label}-----\n${btoa(String.fromCharCode(...new Uint8Array(der))).match(/.{1,64}/g)!.join('\n')}\n-----END ${label}-----`;
    const priv = pem(await crypto.subtle.exportKey('pkcs8', kp.privateKey), 'PRIVATE KEY');
    const pub = pem(await crypto.subtle.exportKey('spki', kp.publicKey), 'PUBLIC KEY');
    await admin.from('ka_secrets').upsert([{ key: 'jaas_private_key', value: priv }, { key: 'jaas_public_key', value: pub }]);
    keyCache = null;
    return json({ ok: true, publicKey: pub });
  }

  try {
    // Davomat (token bilan — Telegram ichida ham, brauzerda ham ishlaydi)
    if (action === 'ping') {
      const a = await readAttend(body.t);
      if (!a) return json({ ok: false, error: 'token' }, 401);
      const ev = ['join', 'ping', 'leave'].includes(body.event) ? body.event : 'ping';
      await admin.rpc('ka_attend', { p_meeting: a.m, p_member: a.mb ?? null, p_staff: a.st ?? null, p_name: a.n, p_event: ev });
      return json({ ok: true });
    }

    const staff = await callerStaff(req);
    if (action === 'status') {
      if (staff?.role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
      const cfg = await jaasConfig();
      if (!cfg) return json({ ok: true, configured: false });
      try { await signingKey(cfg.pem); } catch (e) { return json({ ok: true, configured: false, error: 'Shaxsiy kalit o‘qilmadi: ' + String((e as Error).message || e) }); }
      return json({ ok: true, configured: true, appId: cfg.appId, kid: cfg.kid });
    }

    const cfg = await jaasConfig();
    // JaaS kalitlari kiritilmaguncha — bepul meet.jit.si yangi oynada (davomat avtomatik yozilmaydi)
    // Bepul Jitsi (meet.jit.si): ilovaga joylab bo'lmaydi (5 daqiqa cheklovi) — alohida ochiladi,
    // lekin kirish davomatga yoziladi (davomat tokeni bilan)
    const fallback = async (mt: any, name: string, att: Omit<Att, 'e'>, moderator: boolean) => {
      const jitsi = await getSetting<{ domain: string }>('jitsi', { domain: 'meet.jit.si' });
      return json({
        ok: true, fallback: true, moderator, url: jitsiUrl(jitsi.domain, mt.room, name),
        attend: await attendToken({ ...att, e: Math.floor(Date.now() / 1000) + 12 * 3600 }),
        meeting: { id: mt.id, title: mt.title, status: mt.status, starts_at: mt.starts_at, duration_min: mt.duration_min }
      });
    };

    // ---- Xodim (CRM / PWA)
    if (staff && ['admin', 'moderator'].includes(staff.role)) {
      if (action === 'instant') {
        const { data: mt, error } = await admin.from('ka_meetings').insert({
          group_id: body.groupId ? Number(body.groupId) : null, title: String(body.title || 'Tezkor dars').slice(0, 120),
          starts_at: new Date().toISOString(), duration_min: Number(body.duration) || 60, lobby: body.lobby !== false, record: !!body.record,
          created_by: staff.id, reminded: true
        }).select('*').single();
        if (error) return json({ ok: false, error: error.message });
        const live = await startMeeting(mt, staff.id);
        if (!cfg) return fallback(live, staff.full_name || 'Ustoz', { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' }, true);
        return tokenResponse(cfg, live, { id: staff.id, name: staff.full_name || 'Ustoz', moderator: true }, { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' });
      }
      if (action === 'token' || action === 'end') {
        const { data: mt } = await admin.from('ka_meetings').select('*').eq('id', Number(body.meetingId)).maybeSingle();
        if (!mt) return json({ ok: false, error: 'Dars topilmadi' }, 404);
        if (!(await canHost(staff, mt))) return json({ ok: false, error: 'Bu dars sizning guruhingizniki emas' }, 403);
        if (action === 'end') {
          await admin.from('ka_meetings').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', mt.id);
          await admin.from('ka_attendance').update({ left_at: new Date().toISOString() }).eq('meeting_id', mt.id).is('left_at', null);
          return json({ ok: true });
        }
        const live = await startMeeting(mt, staff.id);
        if (!cfg) return fallback(live, staff.full_name || 'Ustoz', { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' }, true);
        return tokenResponse(cfg, live, { id: staff.id, name: staff.full_name || 'Ustoz', moderator: true }, { m: live.id, st: staff.id, n: staff.full_name || 'Ustoz' });
      }
    }


    // ---- A'zo (Telegram Mini App)
    if (action === 'token' && body.initData) {
      const user = await verifyInitData(String(body.initData), await botToken());
      if (!user?.id) return json({ ok: false, error: 'Ilovani Telegram bot ichidan oching' }, 401);
      const { data: member } = await admin.from('ka_members').select('id,full_name,status').eq('tg_user_id', user.id).maybeSingle();
      if (!member || member.status !== 'active') return json({ ok: false, error: 'Avval botda ro‘yxatdan o‘ting' }, 403);
      const { data: mt } = await admin.from('ka_meetings').select('*').eq('id', Number(body.meetingId)).maybeSingle();
      if (!mt) return json({ ok: false, error: 'Dars topilmadi' }, 404);
      // Guruh darsi — faqat guruh a'zolari; ochiq (tezkor) dars — barcha faol a'zolar
      if (mt.group_id) {
        const { data: gm } = await admin.from('ka_group_members').select('member_id').eq('group_id', mt.group_id).eq('member_id', member.id).maybeSingle();
        if (!gm) return json({ ok: false, error: 'Siz bu dars guruhida emassiz' }, 403);
      }
      if (!joinWindowOk(mt)) {
        return json({ ok: false, error: mt.status === 'ended' ? 'Dars yakunlangan' : `Dars ${fmtDate(mt.starts_at)} da boshlanadi — 15 daqiqa oldin kirish ochiladi` });
      }
      if (!cfg) return fallback(mt, member.full_name, { m: mt.id, mb: member.id, n: member.full_name }, false);
      return tokenResponse(cfg, mt, { id: `m${member.id}`, name: member.full_name, moderator: false }, { m: mt.id, mb: member.id, n: member.full_name });
    }

    return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
  } catch (e) {
    console.error(action, e);
    return json({ ok: false, error: String((e as Error)?.message || e) }, 500);
  }
});
