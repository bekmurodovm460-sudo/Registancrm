// =========================================================
// PrinterGlobus ilovasi (PWA) uchun API.
// Kirish: Telegram Login Widget (bot tokeni bilan imzo tekshiriladi) + printer guruhi a'zoligi.
// Fayl printer guruhiga yuboriladi va navbatga tushadi — printer agenti uni xuddi bot so'rovidek chop etadi.
// =========================================================
import { admin, getSecret, tg } from '../_shared/common.ts';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { unzipSync } from 'npm:fflate@0.8.2';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-tg-auth, authorization, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...H, 'Content-Type': 'application/json' } });
const enc = new TextEncoder();
const esc = (s: string) => String(s || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

// Telegram Login Widget: secret = SHA256(token), hash = HMAC_SHA256(data_check_string)
async function verifyLogin(raw: string, token: string): Promise<any | null> {
  let d: any; try { d = JSON.parse(raw); } catch { return null; }
  if (!d?.hash || !d?.id) return null;
  const dcs = Object.keys(d).filter(k => k !== 'hash').sort().map(k => `${k}=${d[k]}`).join('\n');
  const secret = await crypto.subtle.digest('SHA-256', enc.encode(token));
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  if (hex(await crypto.subtle.sign('HMAC', key, enc.encode(dcs))) !== d.hash) return null;
  if (Date.now() / 1000 - Number(d.auth_date || 0) > 7 * 86400) return null;
  return d;
}

const _mem = new Map<number, { ok: boolean; t: number }>();
async function isMember(token: string, uid: number): Promise<boolean> {
  const pc = await getSecret('printer_chat_id');
  if (!pc) return false;
  const c = _mem.get(uid);
  if (c && Date.now() - c.t < 300000) return c.ok;
  const r = await tg(token, 'getChatMember', { chat_id: pc, user_id: uid });
  const st = r?.result?.status;
  const ok = !!r?.ok && (['creator', 'administrator', 'member'].includes(st) || (st === 'restricted' && !!r.result.is_member));
  _mem.set(uid, { ok, t: Date.now() });
  return ok;
}

const _adm = new Map<number, { ok: boolean; t: number }>();
async function isAdminOf(token: string, uid: number): Promise<boolean> {
  const pc = await getSecret('printer_chat_id');
  if (!pc) return false;
  const c = _adm.get(uid);
  if (c && Date.now() - c.t < 120000) return c.ok;
  const r = await tg(token, 'getChatMember', { chat_id: pc, user_id: uid });
  const ok = !!r?.ok && ['creator', 'administrator'].includes(r.result?.status);
  _adm.set(uid, { ok, t: Date.now() });
  return ok;
}

function periodStart(kind: 'day' | 'month'): string {
  const d = new Date(Date.now() + 5 * 3600e3);
  const u = kind === 'day' ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  return new Date(u - 5 * 3600e3).toISOString();
}
async function sheetsSince(name: string, since: string) {
  const { data } = await admin.from('crm_print_requests').select('sheets').eq('teacher', name).in('status', ['sent', 'printing', 'done']).gte('sent_at', since);
  return (data || []).reduce((a, r) => a + (r.sheets || 0), 0);
}

async function countPages(bytes: Uint8Array, name: string): Promise<number | null> {
  try {
    const n = name.toLowerCase();
    if (/\.(jpe?g|png)$/.test(n)) return 1;
    if (n.endsWith('.pdf')) return (await PDFDocument.load(bytes, { ignoreEncryption: true })).getPageCount();
    if (/\.(docx|pptx)$/.test(n)) {
      const app = unzipSync(bytes, { filter: f => f.name === 'docProps/app.xml' })['docProps/app.xml'];
      const m = new TextDecoder().decode(app || new Uint8Array()).match(/<(Pages|Slides)>(\d+)<\/\1>/);
      return m ? +m[2] : null;
    }
  } catch (e) { console.error('countPages', e); }
  return null;
}
function parseRange(str: string, total: number): number[] | null {
  const out: number[] = [];
  for (const part of String(str).split(/[,\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/); if (!m) return null;
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (a < 1 || b < a || b > total) return null;
    for (let i = a; i <= b; i++) out.push(i);
  }
  return out.length ? out : null;
}
const sheetsOf = (p: number, copies: number, layout: number) => (layout === 2 ? Math.ceil(p / 2) : layout >= 3 ? Math.ceil(p / 4) : p) * copies;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: H });
  const token = await getSecret('printer_bot_token');
  if (!token) return json({ error: 'Bot sozlanmagan' }, 503);
  // 🖥 Printer kompyuteridagi agent (x-agent-key): buyruq olish, natija va holat hisoboti
  const ak = req.headers.get('x-agent-key');
  if (ak) {
    const key = await getSecret('printer_agent_key');
    if (!key || ak !== key) return json({ error: 'forbidden' }, 403);
    const a = new URL(req.url).searchParams.get('a');
    const b = await req.json().catch(() => ({}));
    if (a === 'agent_poll') {
      const { data } = await admin.from('crm_printer_cmds').select('*').eq('status', 'pending').order('id').limit(1);
      const c = data?.[0];
      if (!c) return json({ cmd: null });
      const { data: lock } = await admin.from('crm_printer_cmds').update({ status: 'running' }).eq('id', c.id).eq('status', 'pending').select('id');
      return json({ cmd: lock?.length ? { id: c.id, cmd: c.cmd, arg: c.arg } : null });
    }
    if (a === 'agent_result') {
      await admin.from('crm_printer_cmds').update({ status: b.ok ? 'done' : 'error', result: String(b.result || '').slice(0, 300), done_at: new Date().toISOString() }).eq('id', +b.id);
      return json({ ok: true });
    }
    if (a === 'agent_report') {
      await admin.from('crm_secrets').upsert([{ key: 'printer_agent_info', value: JSON.stringify(b.info || {}) }, { key: 'printer_agent_seen', value: String(Date.now()) }]);
      return json({ ok: true });
    }
    return json({ error: 'unknown' }, 404);
  }
  const user = await verifyLogin(req.headers.get('x-tg-auth') || '', token);
  if (!user) return json({ error: 'auth' }, 401);
  if (!(await isMember(token, +user.id))) return json({ error: 'member', message: 'Siz printer guruhi a‘zosi emassiz' }, 403);
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || String(user.id);
  const action = new URL(req.url).searchParams.get('a') || 'me';

  const CMDS = ['test_page', 'clear_queue', 'pause_jobs', 'resume_jobs', 'pause_printer', 'resume_printer', 'set_printer', 'restart_spooler', 'refresh'];
  if (action === 'ctl_status') {
    const [info, seen, cmds, admin_] = await Promise.all([
      getSecret('printer_agent_info'), getSecret('printer_agent_seen'),
      admin.from('crm_printer_cmds').select('id,cmd,arg,status,result,by_name,created_at').order('id', { ascending: false }).limit(6),
      isAdminOf(token, +user.id)
    ]);
    const ago = +seen ? (Date.now() - +seen) / 1000 : null;
    let i: any = {}; try { i = JSON.parse(info || '{}'); } catch { /* */ }
    return json({ online: ago != null && ago < 90, ago, info: i, isAdmin: admin_, cmds: cmds.data || [] });
  }
  if (action === 'ctl_cmd') {
    if (!(await isAdminOf(token, +user.id))) return json({ error: 'Boshqaruv faqat printer guruhi administratorlari uchun' }, 403);
    const b = await req.json().catch(() => ({}));
    if (!CMDS.includes(b.cmd)) return json({ error: 'Noma‘lum buyruq' }, 400);
    const { count } = await admin.from('crm_printer_cmds').select('id', { count: 'exact', head: true }).in('status', ['pending', 'running']);
    if ((count || 0) >= 5) return json({ error: 'Oldingi buyruqlar bajarilmoqda, biroz kuting' }, 429);
    const { data, error } = await admin.from('crm_printer_cmds').insert({ cmd: b.cmd, arg: b.arg ? String(b.arg).slice(0, 120) : null, by_name: name }).select('id').single();
    return error ? json({ error: 'Saqlanmadi' }, 500) : json({ ok: true, id: data.id });
  }

  if (action === 'me') {
    const [day, month, q, seen] = await Promise.all([
      sheetsSince(name, periodStart('day')), sheetsSince(name, periodStart('month')),
      admin.from('crm_print_requests').select('status').in('status', ['sent', 'printing']),
      admin.from('crm_secrets').select('value').eq('key', 'printer_agent_seen').maybeSingle()
    ]);
    const ago = +(seen.data?.value || 0) ? (Date.now() - +seen.data!.value) / 1000 : null;
    return json({ name, day, month, waiting: (q.data || []).length, printerOnline: ago != null && ago < 60 });
  }

  if (action === 'queue') {
    const { data } = await admin.from('crm_print_requests').select('id,file_name,kind,copies,layout,status,sheets,created_at,page_range').eq('chat_id', +user.id).in('status', ['sent', 'printing', 'done', 'cancelled']).order('id', { ascending: false }).limit(20);
    return json({ items: data || [] });
  }

  if (action === 'cancel') {
    const b = await req.json().catch(() => ({}));
    const { data } = await admin.from('crm_print_requests').update({ status: 'cancelled' }).eq('id', +b.id).eq('chat_id', +user.id).eq('status', 'sent').select('id');
    return json({ ok: !!data?.length });
  }

  if (action === 'submit') {
    const fd = await req.formData().catch(() => null);
    const file = fd?.get('file');
    if (!(file instanceof File)) return json({ error: 'Fayl tanlanmagan' }, 400);
    if (file.size > 20 * 1024 * 1024) return json({ error: 'Fayl 20 MB dan katta' }, 400);
    const fname = (file.name || 'fayl').replace(/[^\w.\- ()а-яА-ЯёЁ]/g, '_').slice(0, 120);
    if (!/\.(pdf|docx?|pptx?|jpe?g|png)$/i.test(fname)) return json({ error: 'Faqat PDF, Word, PowerPoint, JPG, PNG' }, 400);
    const copies = Math.min(200, Math.max(1, parseInt(String(fd!.get('copies') || '1'), 10) || 1));
    const isImage = /\.(jpe?g|png)$/i.test(fname);
    let layout = [1, 2, 3, 4].includes(+String(fd!.get('layout'))) ? +String(fd!.get('layout')) : 1;
    if (isImage) layout = 1;
    let range = String(fd!.get('range') || '').replace(/\s+/g, '').slice(0, 80) || null;
    if (range && (isImage || !/^[\d,\-]+$/.test(range))) range = null;
    const note = String(fd!.get('note') || '').slice(0, 300);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pages = await countPages(bytes, fname);
    if (range && pages) { const l = parseRange(range, pages); if (!l) return json({ error: `Betlar noto‘g‘ri (jami ${pages} bet)` }, 400); pages = l.length; }

    const { data: row, error } = await admin.from('crm_print_requests').insert({ chat_id: +user.id, teacher: name, kind: 'document', file_name: fname, note, copies, layout, page_range: range, status: 'draft' }).select('id').single();
    if (error || !row) return json({ error: 'Saqlab bo‘lmadi' }, 500);
    const pc = await getSecret('printer_chat_id');
    const cap = `🖨 <b>Chop etish #${row.id}</b> <i>(ilovadan)</i>\n👩‍🏫 ${esc(name)}\n📄 Nusxa: <b>${copies}</b>` + (range ? `\n🔢 Betlar: ${esc(range)}` : '') + (layout === 2 ? '\n📑 1 varaqqa 2 bet yonma-yon' : layout === 3 ? '\n📖 Kitobcha (A5, ikki tomonlama)' : layout === 4 ? '\n📖 Kitobcha (qo‘lda aylantirish)' : '') + (note ? `\n📝 ${esc(note)}` : '');
    const out = new FormData();
    out.append('chat_id', String(pc)); out.append('caption', cap); out.append('parse_mode', 'HTML');
    out.append('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: '✅ Tayyor', callback_data: `d:${row.id}` }]] }));
    out.append('document', new Blob([bytes]), fname);
    const res = await tg(token, 'sendDocument', out);
    const fid = res?.result?.document?.file_id;
    if (!res?.ok || !fid) { await admin.from('crm_print_requests').delete().eq('id', row.id); return json({ error: 'Printer guruhiga yuborib bo‘lmadi' }, 502); }
    await admin.from('crm_print_requests').update({ file_id: fid, status: 'sent', sent_at: new Date().toISOString(), pages, sheets: pages ? sheetsOf(pages, copies, layout) : null }).eq('id', row.id);
    return json({ ok: true, id: row.id, pages, sheets: pages ? sheetsOf(pages, copies, layout) : null });
  }
  return json({ error: 'unknown' }, 404);
});
