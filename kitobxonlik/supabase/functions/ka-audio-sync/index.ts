// =========================================================
//  ☁️ ka-audio-sync — Telegram'dagi audio qismlarni Cloudflare R2'ga ko'chirish
//  Bot API faqat ≤20 MB faylni beradi; MTProto (bot nomidan) istalgan hajmni beradi.
//  Har chaqiriqda ~95 soniya / 48 MB ishlaydi, holatni saqlab, o'zini qayta chaqiradi (davom ettiradi).
// =========================================================
import { MemoryStorage, TelegramClient } from 'jsr:@mtcute/web@0.32.8';
import { admin, botToken, callerStaff, cors, getSecret, json } from '../_shared/common.ts';
import { mp3Duration } from '../_shared/audioparts.ts';
import { kickAudioSync, mpDone, mpPart, mpStart, r2, r2Delete, r2Put } from '../_shared/r2.ts';

const MB = 1024 * 1024;
const CHUNK = 8 * MB;          // R2: oxirgisidan boshqa barcha bo'laklar bir xil hajmda bo'lishi shart
const BUDGET_MS = 95_000;
const BUDGET_BYTES = 48 * MB;   // CPU chegarasi (shifrlash) uchun bir chaqiriqda ko'pi bilan ~48 MB

async function mtp() {
  const [id, hash, tok] = await Promise.all([getSecret('tg_api_id'), getSecret('tg_api_hash'), botToken()]);
  if (!id || !hash) throw new Error('Telegram API ID / hash kiritilmagan (CRM → Sozlamalar)');
  if (!tok) throw new Error('Bot tokeni yo‘q');
  const tg = new TelegramClient({ apiId: Number(id), apiHash: hash.trim(), storage: new MemoryStorage(), disableUpdates: true });
  const saved = await getSecret('tg_mtp_session');
  if (saved) { try { await tg.importSession(saved); } catch (_) { /* yangidan kiramiz */ } }
  await tg.start({ botToken: tok });
  if (!saved) {
    const s = await tg.exportSession();
    await admin.from('ka_secrets').upsert({ key: 'tg_mtp_session', value: s, updated_at: new Date().toISOString() });
  }
  return tg;
}

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const mimeOf = (h: Uint8Array) => h[4] === 0x66 && h[5] === 0x74 && h[6] === 0x79 && h[7] === 0x70 ? 'audio/mp4' : h[0] === 0x4f && h[1] === 0x67 ? 'audio/ogg' : 'audio/mpeg';

type St = { key?: string; uploadId?: string; offset?: number; etags?: string[]; head?: string; type?: string };

async function copyPart(partId?: number) {
  const t0 = Date.now();
  let part: any = null;
  if (partId) part = (await admin.from('ka_audio_parts').select('*').eq('id', partId).eq('sync', 'copying').maybeSingle()).data;
  else part = ((await admin.rpc('ka_audio_claim')).data || [])[0] || null;
  if (!part) return { idle: true };
  const c = await r2();
  if (!c) { await admin.from('ka_audio_parts').update({ sync: null }).eq('id', part.id); return { error: 'R2 sozlanmagan' }; }
  const st: St = part.sync_state || {};
  const save = (x: Record<string, unknown>) => admin.from('ka_audio_parts').update({ sync_at: new Date().toISOString(), ...x }).eq('id', part.id);
  let tg: TelegramClient | null = null;
  try {
    tg = await mtp();
    st.offset ||= 0; st.etags ||= [];
    let buf: Uint8Array[] = [], len = 0, done = true, moved = 0;
    const flush = async (bytes: Uint8Array) => {
      if (!st.head) { st.head = b64(bytes.subarray(0, 65536)); st.type = mimeOf(bytes); }
      if (!st.key) st.key = `audio/${part.book_id}/${part.id}-${Date.now()}.${st.type === 'audio/mp4' ? 'm4a' : st.type === 'audio/ogg' ? 'ogg' : 'mp3'}`;
      if (!st.uploadId) st.uploadId = await mpStart(c, st.key, st.type!);
      st.etags!.push(await mpPart(c, st.key, st.uploadId, st.etags!.length + 1, bytes));
      st.offset! += bytes.length; moved += bytes.length;
      await save({ sync_state: st });
    };
    for await (const ch of tg.downloadAsIterable(part.file_id, { offset: st.offset, partSize: 512, ...(part.size ? { fileSize: part.size } : {}) })) {
      buf.push(ch); len += ch.length;
      while (len >= CHUNK) {
        const all = new Uint8Array(len); let o = 0; for (const x of buf) { all.set(x, o); o += x.length; }
        await flush(all.subarray(0, CHUNK));
        const rest = all.slice(CHUNK); buf = rest.length ? [rest] : []; len = rest.length;
      }
      if (len === 0 && (Date.now() - t0 > BUDGET_MS || moved >= BUDGET_BYTES)) { done = false; break; }
    }
    if (!done) { kickAudioSync(part.id); return { part: part.id, offset: st.offset, more: true }; }
    // Oxirgi bo'lak va yakunlash
    if (len) { const all = new Uint8Array(len); let o = 0; for (const x of buf) { all.set(x, o); o += x.length; } await flush(all); }
    if (!st.uploadId || !st.key) throw new Error('Fayl bo‘sh');
    await mpDone(c, st.key, st.uploadId, st.etags);
    const size = st.offset!;
    const dur = part.duration || (st.type === 'audio/mpeg' && st.head ? Math.round(mp3Duration(unb64(st.head), size) || 0) || null : null);
    await save({ r2_key: st.key, size, duration: dur, sync: 'done', sync_err: null, sync_state: null });
    kickAudioSync();   // navbatdagi qism
    return { part: part.id, done: true, size, ms: Date.now() - t0 };
  } catch (e) {
    const msg = String((e as Error)?.message || e).slice(0, 300);
    console.error('audio sync', part.id, msg);
    await save({ sync: 'error', sync_err: msg, sync_state: st });
    kickAudioSync();   // boshqalari to'xtab qolmasin
    return { part: part.id, error: msg };
  } finally {
    tg?.destroy().catch(() => {});
  }
}

async function status() {
  const keys = ['tg_api_id', 'tg_api_hash', 'r2_account_id', 'r2_access_key_id', 'r2_secret_access_key', 'r2_bucket'];
  const vals = await Promise.all(keys.map(getSecret));
  const { data: rows } = await admin.from('ka_audio_parts').select('id,book_id,idx,sync,sync_err,size,r2_key,file_id,book:ka_books(title)').not('file_id', 'is', null).order('book_id', { ascending: false }).order('idx');
  const r = rows || [];
  const cnt = (f: (x: any) => boolean) => r.filter(f).length;
  return {
    set: Object.fromEntries(keys.map((k, i) => [k, !!vals[i]])),
    total: r.length, done: cnt(x => !!x.r2_key), copying: cnt(x => x.sync === 'copying'), error: cnt(x => x.sync === 'error'),
    waiting: cnt(x => !x.r2_key && x.sync !== 'copying' && x.sync !== 'error'),
    bytes: r.filter(x => x.r2_key).reduce((s, x) => s + (x.size || 0), 0),
    errors: r.filter(x => x.sync === 'error').slice(0, 10).map((x: any) => ({ book: x.book?.title, idx: x.idx, err: x.sync_err }))
  };
}

async function test() {
  const out: Record<string, string> = {};
  const c = await r2();
  if (!c) out.r2 = '❌ R2 kalitlari to‘liq emas';
  else {
    try { await r2Put(c, 'test/ping.txt', new TextEncoder().encode('ok'), 'text/plain'); await r2Delete(c, 'test/ping.txt'); out.r2 = `✅ R2 ishlayapti (${c.bucket})`; }
    catch (e) { out.r2 = '❌ ' + String((e as Error).message).slice(0, 200); }
  }
  let tg: TelegramClient | null = null;
  try { tg = await mtp(); const me = await tg.getMe(); out.tg = `✅ Telegram ulandi: @${me.username}`; }
  catch (e) { out.tg = '❌ ' + String((e as Error).message).slice(0, 200); }
  finally { tg?.destroy().catch(() => {}); }
  return out;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const body = await req.json().catch(() => ({}));
  const internal = (req.headers.get('Authorization') || '') === `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`;
  if (!internal) {
    const staff = await callerStaff(req);
    if (!staff || staff.role !== 'admin') return json({ ok: false, error: 'Faqat admin' }, 403);
  }
  try {
    if (body.action === 'status') return json({ ok: true, ...(await status()) });
    if (body.action === 'test') return json({ ok: true, ...(await test()) });
    if (body.action === 'retry') {
      await admin.from('ka_audio_parts').update({ sync: null, sync_err: null }).eq('sync', 'error');
      kickAudioSync();
      return json({ ok: true });
    }
    if (body.action === 'run') {
      if (internal) {
        // Fonda ishlaymiz — chaqiruvchi kutib qolmasin
        const p = copyPart(Number(body.part) || undefined).catch(e => console.error('sync', e));
        // deno-lint-ignore no-explicit-any
        const er = (globalThis as any).EdgeRuntime;
        if (er?.waitUntil) { er.waitUntil(p); return json({ ok: true, queued: true }); }
        return json({ ok: true, ...(await p) });
      }
      kickAudioSync();
      return json({ ok: true, started: true });
    }
    return json({ ok: false, error: 'Noma’lum amal' }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
