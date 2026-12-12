// =========================================================
// Bot fon ishlari:
//  • 📣 Ommaviy xabar (CRM → Telegram): count / broadcast / continue
//  • ⏰ Kids Mock eslatmalari: imtihondan 1 kun va 2 soat oldin (+ kelishni tasdiqlash tugmalari)
//  • 📵 Xato raqamlar: Moliya → mas'ul menejerga shaxsiy xabar (wrongphone; moliyachiga faqat shu amal ochiq)
// Chaqirish: CRM xodimi JWT bilan yoki pg_cron (`x-cron-secret`) har 10 daqiqada.
// =========================================================
import { admin, callerRole, cors, getSecret, getSetting, json, SUPABASE_URL, tg } from '../_shared/common.ts';
import { inkassaReport } from '../_shared/inkassa.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const esc = (s: unknown) => String(s ?? '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]!));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const TZ = '+05:00';

type Filter = { session?: string; room?: string; confirm?: string; photo_file_id?: string };
type Sched = Record<string, { date?: string; time?: string; place?: string }>;

// ---------------------------------------------------------
// Qabul qiluvchilar
// ---------------------------------------------------------
async function recipients(audience: string, f: Filter): Promise<number[]> {
  const ids = new Set<number>();
  if (audience === 'all') {
    for (let from = 0; ; from += 1000) {
      const { data } = await admin.from('crm_bot_sessions').select('chat_id').gt('chat_id', 0).is('blocked_at', null).range(from, from + 999);
      (data || []).forEach(r => ids.add(Number(r.chat_id)));
      if (!data || data.length < 1000) break;
    }
  } else if (audience === 'mock') {
    let q = admin.from('crm_mock_registrations').select('chat_id').not('chat_id', 'is', null).not('status', 'in', '("Bekor")');
    if (f.session) q = q.eq('session', f.session);
    if (f.room) q = q.eq('room', f.room);
    if (f.confirm === 'none') q = q.is('confirm', null);
    else if (f.confirm) q = q.eq('confirm', f.confirm);
    const { data } = await q.limit(5000);
    (data || []).forEach(r => ids.add(Number(r.chat_id)));
  } else if (audience === 'proctors') {
    const { data } = await admin.from('crm_proctors').select('tg_user_id').eq('active', true).not('tg_user_id', 'is', null);
    (data || []).forEach(r => ids.add(Number(r.tg_user_id)));
  } else if (audience === 'test') {
    const chat = Number(await getSecret('telegram_admin_chat_id'));
    if (chat) ids.add(chat);
  }
  if (audience !== 'test' && audience !== 'all' && ids.size) {
    // Botni bloklaganlarni chiqarib tashlash
    const { data } = await admin.from('crm_bot_sessions').select('chat_id').in('chat_id', [...ids]).not('blocked_at', 'is', null);
    (data || []).forEach(r => ids.delete(Number(r.chat_id)));
  }
  return [...ids].filter(Boolean);
}

// ---------------------------------------------------------
// Bitta xabarni yuborish
// ---------------------------------------------------------
async function sendOne(token: string, chatId: number, b: any, photo: { bytes?: Uint8Array; name?: string; fileId?: string }) {
  const text = esc(b.text || '');
  const markup = b.button?.text && b.button?.url ? { inline_keyboard: [[{ text: String(b.button.text).slice(0, 60), url: b.button.url }]] } : undefined;
  if (photo.fileId || photo.bytes) {
    const capFits = text.length <= 1024;
    let r: any;
    if (photo.fileId) {
      r = await tg(token, 'sendPhoto', { chat_id: chatId, photo: photo.fileId, caption: capFits ? text : undefined, parse_mode: 'HTML', reply_markup: capFits ? markup : undefined });
    } else {
      const form = new FormData();
      form.append('chat_id', String(chatId));
      form.append('photo', new Blob([new Uint8Array(photo.bytes!)]), photo.name || 'rasm.jpg');
      if (capFits && text) { form.append('caption', text); form.append('parse_mode', 'HTML'); }
      if (capFits && markup) form.append('reply_markup', JSON.stringify(markup));
      r = await tg(token, 'sendPhoto', form);
      if (r?.ok) photo.fileId = r.result.photo?.[r.result.photo.length - 1]?.file_id;
    }
    if (!r?.ok || capFits) return r;
  }
  return tg(token, 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', reply_markup: markup, disable_web_page_preview: false });
}

// ---------------------------------------------------------
// Ommaviy xabar ishchisi (vaqt tugasa o'zini qayta chaqiradi)
// ---------------------------------------------------------
async function work(id: number) {
  const started = Date.now();
  const token = await getSecret('telegram_bot_token');
  const { data: b } = await admin.from('crm_broadcasts').select('*').eq('id', id).maybeSingle();
  if (!b || b.status === 'done' || b.status === 'cancelled') return;
  if (!token) { await admin.from('crm_broadcasts').update({ status: 'error', error: 'Bot tokeni yo‘q' }).eq('id', id); return; }
  const filter: Filter = b.filter || {};
  const photo: { bytes?: Uint8Array; name?: string; fileId?: string } = { fileId: filter.photo_file_id };
  if (b.photo_path && !photo.fileId) {
    const { data: blob, error } = await admin.storage.from('crm-broadcast').download(b.photo_path);
    if (error || !blob) { await admin.from('crm_broadcasts').update({ status: 'error', error: 'Rasm topilmadi' }).eq('id', id); return; }
    photo.bytes = new Uint8Array(await blob.arrayBuffer());
    photo.name = b.photo_path.split('/').pop();
  }
  let { cursor, sent, failed } = b as { cursor: number; sent: number; failed: number };
  const list: number[] = (b.recipients || []).map(Number);
  await admin.from('crm_broadcasts').update({ status: 'sending', updated_at: new Date().toISOString() }).eq('id', id);
  const save = (extra: Record<string, unknown> = {}) => admin.from('crm_broadcasts').update({
    cursor, sent, failed, updated_at: new Date().toISOString(),
    filter: photo.fileId ? { ...filter, photo_file_id: photo.fileId } : filter, ...extra
  }).eq('id', id);

  while (cursor < list.length) {
    if (Date.now() - started > 100_000) {
      await save();
      // Davomi yangi chaqiruvda (edge function vaqt chegarasi)
      const secret = await getSecret('cron_secret');
      await fetch(`${SUPABASE_URL}/functions/v1/bot-jobs`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': secret }, body: JSON.stringify({ action: 'continue', id })
      }).catch(() => {});
      return;
    }
    const chatId = list[cursor];
    const r: any = await sendOne(token, chatId, b, photo).catch(e => ({ ok: false, description: String(e) }));
    if (r?.ok) sent++;
    else if (r?.error_code === 429) { await sleep(((r.parameters?.retry_after) || 3) * 1000); continue; }
    else {
      failed++;
      if (r?.error_code === 403) await admin.from('crm_bot_sessions').upsert({ chat_id: chatId, blocked_at: new Date().toISOString() });
    }
    cursor++;
    if (cursor % 20 === 0) {
      await save();
      const { data: st } = await admin.from('crm_broadcasts').select('status').eq('id', id).maybeSingle();
      if (st?.status === 'cancelled') return;
    }
    await sleep(45); // ~20 xabar/soniya (Telegram chegarasi 30)
  }
  await save({ status: 'done', finished_at: new Date().toISOString() });
  const adminChat = await getSecret('telegram_admin_chat_id');
  if (adminChat && b.audience !== 'test') {
    await tg(token, 'sendMessage', { chat_id: adminChat, text: `📣 Ommaviy xabar #${id} yuborildi: ✅ ${sent} · ⚠️ ${failed}`, parse_mode: 'HTML' }).catch(() => {});
  }
}

// ---------------------------------------------------------
// ⏰ Kids Mock eslatmalari
// ---------------------------------------------------------
const startOf = (s: { date?: string; time?: string }) => s.date ? new Date(`${s.date}T${(s.time || '09:00').padStart(5, '0')}:00${TZ}`) : null;
const fmtDay = (s: { date?: string; time?: string }) => {
  const d = startOf(s)!;
  return d.toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric' }) + ', soat ' + (s.time || '09:00');
};

function reminderText(kind: '1d' | '2h' | 'manual', r: any, s: { date?: string; time?: string; place?: string }) {
  const head = kind === '2h' ? '⏰ <b>2 soatdan so‘ng Kids Mock imtihoni boshlanadi!</b>'
    : kind === '1d' ? '⏰ <b>Eslatma: ertaga Kids Mock imtihoni!</b>'
    : '⏰ <b>Kids Mock imtihoni haqida eslatma</b>';
  return `${head}\n\n👤 ${esc(r.full_name)}\n🗓 ${esc(fmtDay(s))}\n🚪 Xona: <b>${esc(r.room || '—')}</b>${s.place ? `\n📍 ${esc(s.place)}` : ''}\n🔖 Ariza: <b>KM-${r.id}</b>\n\n` +
    (kind === '2h' ? '✏️ Qalam/ruchka olishni unutmang, 15 daqiqa oldin keling.' : '✏️ Qalam/ruchka olib, 15 daqiqa oldin keling.') +
    (r.confirm ? `\n\nSiz: <b>${r.confirm === 'Boraman' ? '✅ Boraman' : '❌ Bora olmayman'}</b>` : '\n\nKelishingizni tasdiqlang 👇');
}
const confirmKb = (r: any) => r.confirm ? undefined : { inline_keyboard: [[{ text: '✅ Boraman', callback_data: `att:y:${r.id}` }, { text: '❌ Bora olmayman', callback_data: `att:n:${r.id}` }]] };

async function sendReminders(kind: '1d' | '2h' | 'manual', session: string, s: any, token: string) {
  const col = kind === '2h' ? 'reminded_2h_at' : 'reminded_1d_at';
  let q = admin.from('crm_mock_registrations').select('id,chat_id,full_name,room,confirm,status').eq('session', session).not('chat_id', 'is', null).not('status', 'in', '("Bekor","Kelmadi")');
  if (kind !== 'manual') q = q.is(col, null);
  q = q.or('confirm.is.null,confirm.neq."Bora olmayman"'); // kela olmaydi deganlarga eslatma ketmaydi
  const { data: regs } = await q.limit(3000);
  let sent = 0, failed = 0;
  for (const r of regs || []) {
    const res: any = await tg(token, 'sendMessage', { chat_id: r.chat_id, text: reminderText(kind, r, s), parse_mode: 'HTML', reply_markup: confirmKb(r) }).catch(() => null);
    if (res?.ok) sent++;
    else { failed++; if (res?.error_code === 403) await admin.from('crm_bot_sessions').upsert({ chat_id: r.chat_id, blocked_at: new Date().toISOString() }); }
    const patch: Record<string, string> = { [col]: new Date().toISOString() };
    if (kind === '2h') patch.reminded_1d_at = patch[col]; // kech yozilganlarga 1 kunlik kerak emas
    await admin.from('crm_mock_registrations').update(patch).eq('id', r.id);
    await sleep(45);
  }
  return { sent, failed, total: (regs || []).length };
}

async function cronReminders() {
  const token = await getSecret('telegram_bot_token');
  if (!token) return [];
  const sched = await getSetting<Sched>('mockSchedule', {});
  const now = Date.now();
  const out: any[] = [];
  for (const [session, s] of Object.entries(sched || {})) {
    const st = startOf(s || {});
    if (!st) continue;
    const diff = st.getTime() - now;
    if (diff <= 0) continue;
    const kind = diff <= 2.25 * 3600_000 ? '2h' : diff <= 24 * 3600_000 ? '1d' : null;
    if (!kind) continue;
    const r = await sendReminders(kind, session, s, token);
    if (r.total) out.push({ session, kind, ...r });
  }
  if (out.length) {
    const adminChat = await getSecret('telegram_admin_chat_id');
    if (adminChat) await tg(token, 'sendMessage', { chat_id: adminChat, parse_mode: 'HTML', text: '⏰ Eslatmalar yuborildi:\n' + out.map(o => `• ${esc(o.session)} (${o.kind === '2h' ? '2 soat' : '1 kun'} oldin): ✅ ${o.sent} · ⚠️ ${o.failed}`).join('\n') }).catch(() => {});
  }
  return out;
}

// ---------------------------------------------------------
// 📋 Edutizim boti: o'qituvchi vazifalari — har 4 soatda eslatma, muddat nazorati
// ---------------------------------------------------------
async function eduTopIds(): Promise<string[]> {
  const [ids, chat, { data }] = await Promise.all([
    getSetting<any[]>('botAdmins', []), getSecret('telegram_admin_chat_id'),
    admin.from('crm_edu_bot_users').select('tg_id').eq('role', 'top')
  ]);
  return [...new Set([...(ids || []).map(String), String(chat || ''), ...(data || []).map(r => String(r.tg_id))].filter(Boolean))];
}
async function taskReminders() {
  const token = await getSecret('edu_bot_token');
  if (!token) return { skipped: 'no token' };
  const now = Date.now();
  const hour = new Date(now + 5 * 3600_000).getUTCHours();
  const quiet = hour >= 22 || hour < 8;
  const { data: tasks } = await admin.from('crm_edu_tasks').select('*').in('status', ['open', 'overdue']).limit(200);
  let reminded = 0, overdue = 0;
  const fmt = (iso: string) => { const d = new Date(new Date(iso).getTime() + 5 * 3600_000); return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
  for (const t of tasks || []) {
    const items = t.items || [];
    const done = items.filter((x: any) => x.doneAt).length;
    const kb = { inline_keyboard: [[{ text: '📋 Vazifani ochish', callback_data: `tk:${t.id}` }]] };
    if (t.status === 'open' && new Date(t.deadline).getTime() < now) {
      await admin.from('crm_edu_tasks').update({ status: 'overdue' }).eq('id', t.id);
      overdue++;
      await tg(token, 'sendMessage', { chat_id: t.teacher_tg, parse_mode: 'HTML', reply_markup: kb, text: `🔴 <b>Vazifa muddati o‘tdi!</b>\n${esc(t.title)}\nBajarildi: <b>${done}/${items.length}</b>\nIltimos, bugunoq yakunlang.` }).catch(() => {});
      for (const id of await eduTopIds()) await tg(token, 'sendMessage', { chat_id: id, parse_mode: 'HTML', reply_markup: kb, text: `🔴 <b>Muddat o‘tdi:</b> ${esc(t.teacher_name)} — ${esc(t.title)}\nBajarildi: ${done}/${items.length}` }).catch(() => {});
    }
    const last = t.last_reminded_at ? new Date(t.last_reminded_at).getTime() : 0;
    if (quiet || now - last < 4 * 3600_000 - 60_000) continue;
    const ms = new Date(t.deadline).getTime() - now;
    const leftTxt = ms <= 0 ? '🔴 muddat o‘tgan' : ms < 86400_000 ? `⏳ ${Math.floor(ms / 3600_000)} soat qoldi` : `⏳ ${Math.floor(ms / 86400_000)} kun qoldi`;
    await tg(token, 'sendMessage', { chat_id: t.teacher_tg, parse_mode: 'HTML', reply_markup: kb,
      text: `⏰ <b>Eslatma: arxiv o‘quvchilaringiz bilan ishlang</b>\n${esc(t.title)}\n\n✅ Bajarildi: <b>${done}/${items.length}</b> · qoldi: <b>${items.length - done}</b>\n📅 Muddat: ${fmt(t.deadline)} · ${leftTxt}\n\nQo‘ng‘iroq qilib, natijani botda izoh qilib yozing.` }).catch(() => {});
    await admin.from('crm_edu_tasks').update({ last_reminded_at: new Date().toISOString() }).eq('id', t.id);
    reminded++;
  }
  return { reminded, overdue, quiet };
}

// ---------------------------------------------------------
// 🌙 Kechki hisobot (har kuni 20:00 dan keyin bir marta): davomat, izohlar, xavf, vazifalar
// ---------------------------------------------------------
async function eduCall(action: string, body: Record<string, unknown> = {}): Promise<any> {
  const secret = await getSecret('cron_secret');
  const r = await fetch(`${SUPABASE_URL}/functions/v1/edutizim-sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': secret }, body: JSON.stringify({ action, ...body }) });
  return await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
}
const normName = (s: string) => String(s || '').toLowerCase().replace(/[ʻʼ‘’'`]/g, '').replace(/\s+/g, ' ').trim();

// 📅 Har kuni ertalab (06:00 dan) Edutizimdagi "To'lov sanasi"ni yangilash — har 10 daqiqalik tekshiruvda 40 tadan
const PAY_BATCH = 40;
async function payDates(force = false) {
  const local = new Date(Date.now() + 5 * 3600_000), today = local.toISOString().slice(0, 10);
  if (!force && local.getUTCHours() < 6) return { skipped: 'erta' };
  if (!force && !(await getSetting<boolean>('eduPayDatesAuto', true))) return { skipped: 'o‘chirilgan' };
  const st = (await getSetting<any>('eduPayDateRun', {})) || {};
  if (st.day === today && st.done) return { skipped: 'bugun tugagan' };
  // Oldingi to'plam hali ishlayotgan bo'lsa kutamiz (5 daqiqadan eski bo'lsa — qayta urinamiz)
  if (st.day === today && st.busyAt && Date.now() - st.busyAt < 5 * 60_000) return { skipped: 'ishlamoqda', offset: st.offset };
  const offset = st.day === today ? Number(st.offset) || 0 : 0;
  const base = { day: today, offset, written: st.day === today ? Number(st.written) || 0 : 0, failed: st.day === today ? Number(st.failed) || 0 : 0 };
  await admin.from('crm_settings').upsert({ key: 'eduPayDateRun', value: { ...base, busyAt: Date.now() } });
  EdgeRuntime.waitUntil((async () => {
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/edutizim-sync`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': await getSecret('cron_secret') },
        body: JSON.stringify({ action: 'paymentDates', offset, limit: PAY_BATCH, write: true, runId: `pd-${today}` })
      });
      const j = await r.json().catch(() => ({ ok: false }));
      if (!j?.ok) { await admin.from('crm_settings').upsert({ key: 'eduPayDateRun', value: { ...base, error: String(j?.error || r.status).slice(0, 200) } }); return; }
      const rows: any[] = j.rows || [];
      const next = { ...base, offset: offset + (j.count || 0), written: base.written + rows.filter(x => x.ok && !x.error).length, failed: base.failed + rows.filter(x => x.ok === false).length, total: j.total };
      const done = (j.count || 0) < PAY_BATCH || next.offset >= (j.total || 0);
      await admin.from('crm_settings').upsert({ key: 'eduPayDateRun', value: { ...next, done } });
      if (done) await admin.from('crm_sync_log').insert({ source: 'edutizim-paydate', ok: true, message: `To‘lov sanasi: ${next.written} ta yangilandi, ${next.failed} ta aniqlanmadi (${j.total} faol)`, stats: next });
    } catch (e) {
      await admin.from('crm_settings').upsert({ key: 'eduPayDateRun', value: { ...base, error: String((e as Error).message || e).slice(0, 200) } });
    }
  })());
  return { started: offset };
}

// edu-bot ichki amali (rahbarga SMS, haftalik/oylik hisobot)
async function eduBotInternal(body: Record<string, unknown>) {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/edu-bot`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': await getSecret('cron_secret') }, body: JSON.stringify(body) });
  return await r.json().catch(() => ({ ok: false, status: r.status }));
}

// 🏦 Juma ertalab (09:00 dan keyin, bir marta) — top menejerlarga bankka topshiriladigan naqd inkassa
async function fridayInkassa(force = false) {
  const token = await getSecret('edu_bot_token');
  if (!token) return { skipped: 'no token' };
  const tz = 5 * 3600_000, now = Date.now(), local = new Date(now + tz);
  const today = local.toISOString().slice(0, 10);
  if (!force) {
    if (local.getUTCDay() !== 5) return { skipped: 'not friday' };
    if (local.getUTCHours() < 9) return { skipped: 'early' };
    if ((await getSetting<string>('eduInkassaSent', '')) === today) return { skipped: 'sent' };
  }
  await admin.from('crm_settings').upsert({ key: 'eduInkassaSent', value: today });
  const report = await inkassaReport(eduCall, 'cur', now, true);
  const text = `🏦 <b>Bugun Juma — naqd inkassani bankka topshirish kuni</b>\n\n${report}\n\n<i>Kun davomida yana to‘lov tushsa, summa o‘zgaradi. Batafsil: 💵 Naqd inkassa</i>`;
  const [ids, chat, { data: users }] = await Promise.all([
    getSetting<any[]>('botAdmins', []), getSecret('telegram_admin_chat_id'),
    admin.from('crm_edu_bot_users').select('tg_id').in('role', ['top', 'director'])
  ]);
  const grp = await getSetting<number | null>('reportsChatId', null);
  const tops = new Set<string>([...(ids || []).map(String), String(chat || ''), ...(users || []).map(u => String(u.tg_id)), grp ? String(grp) : ''].filter(Boolean));
  for (const id of tops) await tg(token, 'sendMessage', { chat_id: id, text, parse_mode: 'HTML', ...(String(id) === String(grp) ? {} : { reply_markup: { inline_keyboard: [[{ text: '💵 Batafsil', callback_data: 'ink:cur' }], [{ text: '🏦 Bankka topshirdim — tasdiqlash', callback_data: 'inkd:new' }]] } }) }).catch(() => {});
  const sms = await eduBotInternal({ action: 'smsReport', kind: 'inkassa' }).catch(e => ({ error: String(e) }));
  return { sent: tops.size, sms };
}

// 🎂 Har kuni 08:00 dan keyin (bir marta) — top menejer va rahbarga: bugun va ertaga tug'ilgan kuni bo'lgan ustoz/xodimlar (Edutizimdan)
const MONTHS_UZ = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
async function birthdays(force = false) {
  const token = await getSecret('edu_bot_token');
  if (!token) return { skipped: 'no token' };
  const local = new Date(Date.now() + 5 * 3600_000), today = local.toISOString().slice(0, 10);
  if (!force) {
    if (local.getUTCHours() < 8) return { skipped: 'early' };
    if ((await getSetting<string>('eduBirthdaySent', '')) === today) return { skipped: 'sent' };
  }
  await admin.from('crm_settings').upsert({ key: 'eduBirthdaySent', value: today });
  const r = await eduCall('employees');
  if (!r?.ok) return { error: String(r?.error || 'employees') };
  const md = (d: Date) => d.toISOString().slice(5, 10);
  const tmr = new Date(local.getTime() + 86400_000);
  const pick = (k: string) => (r.employees || []).filter((e: any) => e.birthdate && String(e.birthdate).slice(5, 10) === k);
  const tod = pick(md(local)), tom = pick(md(tmr));
  if (!tod.length && !tom.length) return { none: true };
  const age = (e: any, y: number) => { const by = Number(String(e.birthdate).slice(0, 4)); return by > 1900 ? ` · ${y - by} yosh` : ''; };
  const who = (e: any, y: number) => `• <b>${esc(e.name)}</b> — ${esc(e.isTeacher ? 'ustoz' : (e.role || 'xodim'))}${age(e, y)}${e.phone ? `\n   📱 ${esc(e.phone)}` : ''}`;
  const dl = (d: Date) => `${d.getUTCDate()} ${MONTHS_UZ[d.getUTCMonth()]}`;
  const text = [
    tod.length ? `🎉 <b>Bugun tug‘ilgan kun</b> (${dl(local)})\n\n${tod.map(e => who(e, local.getUTCFullYear())).join('\n')}\n\n<i>Tabriklashni unutmang!</i>` : '',
    tom.length ? `🔔 <b>Ertaga tug‘ilgan kun</b> (${dl(tmr)})\n\n${tom.map(e => who(e, tmr.getUTCFullYear())).join('\n')}` : ''
  ].filter(Boolean).join('\n\n');
  const [ids, chat, { data: users }] = await Promise.all([
    getSetting<any[]>('botAdmins', []), getSecret('telegram_admin_chat_id'),
    admin.from('crm_edu_bot_users').select('tg_id').in('role', ['top', 'director'])
  ]);
  const to = new Set<string>([...(ids || []).map(String), String(chat || ''), ...(users || []).map(u => String(u.tg_id))].filter(Boolean));
  for (const id of to) await tg(token, 'sendMessage', { chat_id: id, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '🎂 Barcha tug‘ilgan kunlar', callback_data: 'ph:b' }]] } }).catch(() => {});
  return { today: tod.length, tomorrow: tom.length, sent: to.size };
}

// 👩‍🏫 Dushanba 09:30 dan keyin (bir marta) — har o'qituvchiga faqat o'z guruhidagi kechikkan qarzdorlar (summasiz, kunlar bilan).
//   Faqat xodimlarga; ota-onalarga hech narsa ketmaydi. crm_settings.teacherDebtAuto = true bo'lmaguncha avtomatik yubormaydi.
//   mode: 'auto' (cron), 'test' (faqat adminlarga namuna), 'send' (hozir hamma o'qituvchiga)
const DAY_UZ = (d: number | null) => d == null ? 'hech to‘lamagan' : `${d} kun`;
function teacherDebtText(t: { teacher: string; students: any[] }) {
  const lines = t.students.slice(0, 40).map((s, i) => `${i + 1}. ${esc(s.name)} · ${esc(s.group)} · ${s.stage === 'heavy' ? '🔴' : '🟠'} ${DAY_UZ(s.days)}`);
  return `👩‍🏫 <b>${esc(t.teacher)}</b>, guruhingizda to‘lovi kechikkan o‘quvchilar: <b>${t.students.length} ta</b>\n\n${lines.join('\n')}${t.students.length > 40 ? `\n… yana ${t.students.length - 40} ta` : ''}\n\n<i>Iltimos, dars oxirida bolaga yoki ota-onaga muloyim eslatib qo‘ying: “To‘lov bo‘yicha moliya bo‘limiga uchrashib keting”. Rahmat!</i>`;
}
async function teacherDebts(mode: 'auto' | 'test' | 'send') {
  const token = await getSecret('edu_bot_token');
  if (!token) return { skipped: 'no token' };
  const local = new Date(Date.now() + 5 * 3600_000), today = local.toISOString().slice(0, 10);
  if (mode === 'auto') {
    if (!(await getSetting<boolean>('teacherDebtAuto', false))) return { skipped: 'o‘chirilgan' };
    if (local.getUTCDay() !== 1 || local.getUTCHours() * 60 + local.getUTCMinutes() < 9 * 60 + 30) return { skipped: 'vaqti emas' };
    if ((await getSetting<string>('eduTeacherDebtSent', '')) === today) return { skipped: 'sent' };
    await admin.from('crm_settings').upsert({ key: 'eduTeacherDebtSent', value: today });
  }
  const { data: brs } = await admin.from('crm_debt_daily').select('branch_id,day').neq('branch_id', '').order('day', { ascending: false }).limit(10);
  const HIDDEN_BR = ['62e3d02744add00a582f1c27']; // Imperial — o'qituvchi ro'yxatlariga kirmaydi
  const branchIds = [...new Set((brs || []).map(b => String(b.branch_id)))].filter(b => !HIDDEN_BR.includes(b));
  const T = new Map<string, { teacherId: string; teacher: string; students: any[] }>();
  const errors: string[] = [];
  for (const bid of branchIds.length ? branchIds : ['']) {
    const r = await eduCall('debtByTeacher', bid ? { branchId: bid } : {});
    if (!r?.ok) { errors.push(String(r?.error || 'xato')); continue; }
    for (const t of r.teachers || []) {
      const cur = T.get(t.teacherId) || T.set(t.teacherId, { teacherId: t.teacherId, teacher: t.teacher, students: [] }).get(t.teacherId)!;
      for (const s of t.students) if (!cur.students.some(x => x.id === s.id && x.group === s.group)) cur.students.push(s);
    }
  }
  const teachers = [...T.values()].filter(t => t.teacherId !== 'none' && t.students.length).sort((a, b) => b.students.length - a.students.length);
  const { data: users } = await admin.from('crm_edu_bot_users').select('tg_id,employee_id,full_name').eq('role', 'teacher');
  const tgOf = new Map((users || []).filter(u => u.employee_id).map(u => [String(u.employee_id), u.tg_id]));
  const [ids, chat, { data: tops }] = await Promise.all([
    getSetting<any[]>('botAdmins', []), getSecret('telegram_admin_chat_id'),
    admin.from('crm_edu_bot_users').select('tg_id').in('role', ['top', 'director'])
  ]);
  const bosses = new Set<string>([...(ids || []).map(String), String(chat || ''), ...(mode === 'test' ? [] : (tops || []).map(u => String(u.tg_id)))].filter(Boolean));
  let sent = 0; const missing: string[] = [];
  if (mode !== 'test') {
    for (const t of teachers) {
      const to = tgOf.get(t.teacherId);
      if (!to) { missing.push(t.teacher); continue; }
      const ok = await tg(token, 'sendMessage', { chat_id: to, parse_mode: 'HTML', text: teacherDebtText(t) }).then(() => true, () => false);
      if (ok) sent++; else missing.push(t.teacher);
      await sleep(60);
    }
  }
  const total = teachers.reduce((a, t) => a + t.students.length, 0);
  const head = mode === 'test'
    ? `🧪 <b>Sinov: o‘qituvchilarga haftalik qarzdorlar ro‘yxati</b>\n(hech kimga yuborilmadi — faqat sizga namuna)`
    : `👩‍🏫 <b>O‘qituvchilarga qarzdorlar ro‘yxati yuborildi</b>`;
  const summary = `${head}\n\n${teachers.map(t => `• ${esc(t.teacher)} — ${t.students.length} ta${tgOf.get(t.teacherId) ? '' : ' ⚠️ bot ulanmagan'}`).join('\n') || 'Kechikkan qarzdor yo‘q 🎉'}\n\nJami: <b>${total}</b> o‘quvchi, ${teachers.length} o‘qituvchi${mode !== 'test' ? `\nYuborildi: ${sent} · yetmadi: ${missing.length}` : ''}${errors.length ? `\n⚠️ ${esc(errors.join('; ')).slice(0, 300)}` : ''}`;
  for (const id of bosses) {
    await tg(token, 'sendMessage', { chat_id: id, parse_mode: 'HTML', text: summary }).catch(() => {});
    if (mode === 'test' && teachers[0]) await tg(token, 'sendMessage', { chat_id: id, parse_mode: 'HTML', text: `Namuna (${esc(teachers[0].teacher)} oladigan xabar):\n\n${teacherDebtText(teachers[0])}` }).catch(() => {});
  }
  return { mode, teachers: teachers.length, students: total, sent, missing, errors, preview: teachers.slice(0, 50).map(t => ({ teacher: t.teacher, count: t.students.length, bot: tgOf.has(t.teacherId) })) };
}

// 📵 Xato raqamlar (Moliya → mas'ul menejer). Raqamlar faqat shaxsiy xabarda — guruhga chiqmaydi.
//   Kimga: Edutizim'dagi moderator (employee_id, bo'lmasa ism bo'yicha); botda yo'q bo'lsa — top/katta menejerlar.
//   "✅ To'g'irladim" tugmasi edu-bot'da (wp:f:<id>) — Edutizim'dan raqamni o'qib tekshiradi.
const WP_WHICH: Record<string, string> = { student: '🧒 O‘quvchi raqami', father: '👨 Ota raqami', mother: '👩 Ona raqami' };
const WP_ROLES = ['top', 'senior', 'service', 'director', 'finance', 'teacher', 'media']; // edu-bot callback'larini qabul qiladigan rollar
const dmHm = (t: string) => { const d = new Date(new Date(t).getTime() + 5 * 3600_000); return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
async function wpRecipients() {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,employee_id,role').in('role', WP_ROLES);
  const us = (data || []).map(u => ({ tg: Number(u.tg_id), name: String(u.full_name || '').split('|')[0].trim(), emp: String(u.employee_id || ''), role: String(u.role) }));
  const bosses = us.filter(u => u.role === 'top' || u.role === 'senior');
  return (mid: string | null, mname: string | null) => {
    const u = (mid && us.find(x => x.emp && x.emp === String(mid))) || (mname && us.find(x => x.name && normName(x.name) === normName(mname))) || null;
    return u ? { to: [u], fallback: false } : { to: bosses, fallback: true };
  };
}
const wpText = (w: any, fallback: boolean) => `📵 <b>Raqam xato — to‘g‘rilash kerak</b>\n\n🎓 <b>${esc(w.full_name)}</b>${w.groups ? `\n👥 ${esc(w.groups)}` : ''}\n❌ ${WP_WHICH[w.which] || w.which}: <code>${esc(w.phone)}</code>${w.note ? `\n📝 ${esc(w.note)}` : ''}\n💰 Moliya: ${esc(w.by_name || '')} · ${dmHm(w.created_at)}` +
  (fallback ? `\n\nℹ️ Mas’ul menejer${w.manager_name ? ` (${esc(w.manager_name)})` : ''} botga ulanmagan — sizga yuborildi.` : '') +
  `\n\nEdutizim’da to‘g‘ri raqamni kiriting, keyin pastdagi tugmani bosing.`;
// ids — aniq yozuvlar (CRM'dan); resend — ochiq yozuvni qayta yuborish; ids yo'q — 90 soniyadan eski yuborilmaganlar (cron)
async function wrongPhones(ids: number[] | null, resend = false) {
  const token = await getSecret('edu_bot_token');
  if (!token) return { skipped: 'no token' };
  const now = new Date().toISOString();
  let rows: any[] = [];
  if (resend && ids?.length) {
    rows = (await admin.from('crm_wrong_phones').select('*').in('id', ids).in('status', ['open', 'sent'])).data || [];
  } else {
    // Atomik "egallash": bir yozuvni ikki chaqiruv (CRM + cron) ikki marta yubormasin
    let q = admin.from('crm_wrong_phones').update({ status: 'sent', sent_at: now, updated_at: now }).eq('status', 'open');
    q = ids?.length ? q.in('id', ids) : q.lt('created_at', new Date(Date.now() - 90_000).toISOString());
    rows = (await q.select('*')).data || [];
  }
  if (!rows.length) return { rows: 0, sent: 0, results: [] };
  const of = await wpRecipients();
  const results: any[] = [];
  for (const w of rows) {
    const r = of(w.manager_id, w.manager_name);
    const ok: any[] = [];
    for (const u of r.to) {
      const res = await tg(token, 'sendMessage', { chat_id: u.tg, parse_mode: 'HTML', text: wpText(w, r.fallback), reply_markup: { inline_keyboard: [[{ text: '✅ To‘g‘irladim', callback_data: `wp:f:${w.id}` }]] } }).catch(() => null);
      if (res?.ok) ok.push({ tg: u.tg, name: u.name });
      await sleep(40);
    }
    const err = ok.length ? null : r.to.length ? 'Telegram xabari yetmadi' : 'Menejer ham, top menejer ham botga ulanmagan';
    await admin.from('crm_wrong_phones').update({ status: 'sent', sent_at: new Date().toISOString(), sent_to: ok.length ? ok : null, fallback: r.fallback, send_error: err, updated_at: new Date().toISOString() }).eq('id', w.id).in('status', ['open', 'sent']);
    results.push({ id: w.id, ok: ok.length > 0, to: ok.map(x => x.name), fallback: r.fallback, error: err });
  }
  return { rows: rows.length, sent: results.filter(x => x.ok).length, results };
}
// 🧪 Sinov: xabar faqat adminlarga (haqiqiy menejerga emas), yozuv holati o'zgarmaydi
async function wrongPhoneTest(id: number) {
  const token = await getSecret('edu_bot_token');
  if (!token) return { skipped: 'no token' };
  const { data: w } = await admin.from('crm_wrong_phones').select('*').eq('id', id).maybeSingle();
  if (!w) return { error: 'Yozuv topilmadi' };
  const r = (await wpRecipients())(w.manager_id, w.manager_name);
  const [ids, chat] = await Promise.all([getSetting<any[]>('botAdmins', []), getSecret('telegram_admin_chat_id')]);
  const to = new Set<string>([...(ids || []).map(String), String(chat || '')].filter(Boolean));
  const head = `🧪 <b>SINOV</b> — haqiqiy menejerga yuborilmadi.\nYuborilganda oladi: ${esc(r.to.map(u => u.name).join(', ') || '— hech kim')}${r.fallback ? ' (mas’ul menejer botda yo‘q)' : ''}\n\n`;
  let sent = 0;
  for (const c of to) {
    const res = await tg(token, 'sendMessage', { chat_id: c, parse_mode: 'HTML', text: head + wpText(w, r.fallback), reply_markup: { inline_keyboard: [[{ text: '✅ To‘g‘irladim', callback_data: `wp:f:${w.id}` }]] } }).catch(() => null);
    if (res?.ok) sent++;
  }
  return { test: true, wouldSend: r.to.map(u => u.name), fallback: r.fallback, sentToAdmins: sent };
}
// ⏰ Ish kunlari 10:00 dan keyin (bir marta): to'g'rilanmaganlar ro'yxati menejerga qayta
async function wrongPhoneRemind(force = false) {
  const local = new Date(Date.now() + 5 * 3600_000), today = local.toISOString().slice(0, 10);
  if (!force) {
    if (local.getUTCDay() === 0 || local.getUTCHours() < 10) return { skipped: 'vaqti emas' };
    if ((await getSetting<string>('wrongPhoneRemindSent', '')) === today) return { skipped: 'sent' };
  }
  await admin.from('crm_settings').upsert({ key: 'wrongPhoneRemindSent', value: today });
  const { data: rows } = await admin.from('crm_wrong_phones').select('*').eq('status', 'sent').lt('sent_at', new Date(Date.now() - 12 * 3600_000).toISOString()).order('created_at').limit(300);
  if (!rows?.length) return { open: 0 };
  const token = await getSecret('edu_bot_token');
  if (!token) return { skipped: 'no token' };
  const of = await wpRecipients();
  const by = new Map<number, { items: any[]; fb: boolean }>();
  for (const w of rows) {
    const r = of(w.manager_id, w.manager_name);
    for (const u of r.to) { const x = by.get(u.tg) || by.set(u.tg, { items: [], fb: false }).get(u.tg)!; x.items.push(w); x.fb ||= r.fallback; }
  }
  const ago = (t: string) => { const d = Math.floor((Date.now() - new Date(t).getTime()) / 86400_000); return d <= 0 ? 'bugun' : `${d} kun`; };
  let sent = 0;
  for (const [chat, { items, fb }] of by) {
    const list = items.slice(0, 25);
    const text = `⏰ <b>To‘g‘rilanmagan xato raqamlar: ${items.length} ta</b>\n\n` +
      list.map((w, i) => `${i + 1}. <b>${esc(w.full_name)}</b>\n   ${WP_WHICH[w.which] || w.which}: <code>${esc(w.phone)}</code> · ${ago(w.created_at)}${w.mgr_done_at ? ' · 🕐 tekshirilmoqda' : ''}`).join('\n') +
      (items.length > 25 ? `\n… yana ${items.length - 25} ta` : '') +
      (fb ? `\n\nℹ️ Ba’zilarining mas’ul menejeri botga ulanmagan — sizga yuborildi.` : '') +
      `\n\nEdutizim’da to‘g‘rilab, tegishli tugmani bosing.`;
    const kb = list.map((w, i) => [{ text: `✅ ${i + 1}. ${String(w.full_name || '').slice(0, 28)}`, callback_data: `wp:f:${w.id}` }]);
    const res = await tg(token, 'sendMessage', { chat_id: chat, parse_mode: 'HTML', text, reply_markup: { inline_keyboard: kb } }).catch(() => null);
    if (res?.ok) sent++;
    await sleep(60);
  }
  await admin.from('crm_wrong_phones').update({ reminded_at: new Date().toISOString() }).in('id', rows.map(w => w.id));
  return { open: rows.length, sent };
}

// 📅 Dushanba va 🗓 oyning 1-sanasi 09:00 dan keyin — rahbarga (va topga) haftalik/oylik yakun (edu-bot yasaydi)
async function periodicReports(force?: 'week' | 'month') {
  const tz = 5 * 3600_000, local = new Date(Date.now() + tz);
  const today = local.toISOString().slice(0, 10);
  const out: Record<string, unknown> = {};
  const call = async (kind: 'week' | 'month') => {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/edu-bot`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': await getSecret('cron_secret') }, body: JSON.stringify({ action: 'autoReport', kind }) });
    return await r.json().catch(() => ({ ok: false, status: r.status }));
  };
  for (const kind of ['week', 'month'] as const) {
    const due = force === kind || (!force && local.getUTCHours() >= 9 && (kind === 'week' ? local.getUTCDay() === 1 : local.getUTCDate() === 1));
    if (!due) continue;
    const key = kind === 'week' ? 'eduWeeklySent' : 'eduMonthlySent';
    if (!force && (await getSetting<string>(key, '')) === today) continue;
    await admin.from('crm_settings').upsert({ key, value: today });
    out[kind] = await call(kind);
  }
  return out;
}

// 🌱 Akademiya: bugungi «Rivojlanish vaqti» — faqat ism va daqiqa. Yakshanba (dam olish) va xato bo'lsa — bo'sh.
async function devReportLines(day: string, sunday: boolean): Promise<string> {
  if (sunday) return '';
  try {
    const used = (track: string) => admin.from('crm_academy_daily').select('day').eq('track', track).lte('day', day)
      .or('read_sec.gt.0,video_sec.gt.0,typing_sec.gt.0').limit(1);
    const [{ data, error }, uc, um] = await Promise.all([
      admin.rpc('crm_academy_dev_report', { p_day: day }), used('call'), used('moliya'),
    ]);
    if (error || !data) return '';
    // Bo'lim hali ishga tushmagan bo'lsa (hech kim bir marta ham vaqt yozmagan) — hammani ❌ qilib ko'rsatmaymiz
    const live: Record<string, boolean> = { call: !uc.error && !!uc.data?.length, moliya: !um.error && !!um.data?.length };
    const label: Record<string, string> = { call: '🎧 Call', moliya: '💰 Moliya' };
    const min = (s: unknown) => Math.floor((Number(s) || 0) / 60);
    const parts: string[] = [];
    for (const t of (data as any).tracks || []) {
      const need = Number(t.dev) || 0, needT = Number(t.typing) || 0;
      const people: any[] = t.people || [];
      if ((!need && !needT) || !people.length || !live[t.track]) continue;
      const ok = (p: any) => min(p.dev) >= need && min(p.typing) >= needT;
      const done = people.filter(ok).length;
      const miss = people.filter(p => !ok(p)).map(p => `❌ ${esc(p.op)} — 🌱 ${min(p.dev)}/${need}` +
        (needT ? ` · ⌨️ ${min(p.typing)}/${needT}` : '') +
        (p.win?.own ? (p.win.from ? ` (⏰ ${esc(p.win.from)}–${esc(p.win.to)})` : ' (kun bo‘yi)') : ''));
      const head = `${label[t.track] || esc(t.track)} (${t.from && t.to ? `⏰ ${esc(t.from)}–${esc(t.to)} · ` : ''}${need} daq${needT ? ` + ⌨️ ${needT} daq` : ''})`;
      parts.push(`${head}: ${done === people.length ? '✅' : '⚠️'} ${done}/${people.length}${miss.length ? '\n' + miss.join('\n') : ''}`);
    }
    return parts.length ? `\n🌱 <b>Rivojlanish vaqti</b>\n${parts.join('\n')}\n` : '';
  } catch { return ''; }
}

async function dailyReport(force = false) {
  const token = await getSecret('edu_bot_token');
  if (!token) return { skipped: 'no token' };
  const tz = 5 * 3600_000, now = Date.now();
  const local = new Date(now + tz);
  const today = local.toISOString().slice(0, 10);
  const hour = local.getUTCHours();
  if (!force) {
    if (hour < 20) return { skipped: 'early' };
    const sent = await getSetting<string>('eduDailyReportSent', '');
    if (sent === today) return { skipped: 'sent' };
  }
  await admin.from('crm_settings').upsert({ key: 'eduDailyReportSent', value: today });
  const d0 = Math.floor((now + tz) / 86400_000) * 86400_000 - tz;
  const [abs, risk, tasksRes, devText] = await Promise.all([
    eduCall('absences', { fromDate: `${today}T00:00:00.000Z`, toDate: `${today}T23:59:59.999Z` }),
    eduCall('absenceRisk', { days: 21 }),
    admin.from('crm_edu_tasks').select('teacher_name,items,status,deadline').in('status', ['open', 'overdue']),
    devReportLines(today, local.getUTCDay() === 0)
  ]);
  if (!abs.ok) return { error: abs.error };
  const seen = new Set<string>();
  // Edutizim sana filtri kun bo'yicha keng — faqat bugungi dars kuni (lessonDate)
  const rows = (abs.rows || []).filter((x: any) => !x.lessonDate || String(x.lessonDate).slice(0, 10) === today).filter((x: any) => { const k = `${x.studentId}|${x.groupId}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const cm = rows.length ? await eduCall('commentsFor', { studentIds: rows.map((x: any) => x.studentId) }) : { comments: {} };
  const has = (sid: string) => (cm.comments?.[sid] || []).some((c: any) => new Date(c.at).getTime() >= d0);
  const done = rows.filter((x: any) => has(x.studentId)).length;
  const unr = rows.filter((x: any) => x.state === 'unreasonable').length;
  const byMgr = new Map<string, { n: number; done: number; pending: any[] }>();
  rows.forEach((x: any) => {
    const k = x.manager || '—';
    const v = byMgr.get(k) || { n: 0, done: 0, pending: [] };
    v.n++; if (has(x.studentId)) v.done++; else v.pending.push(x);
    byMgr.set(k, v);
  });
  const riskRows = risk.ok ? risk.rows || [] : [];
  const red = riskRows.filter((x: any) => x.streak >= 3).length;
  const tasks = tasksRes.data || [];
  const dd = `${String(local.getUTCDate()).padStart(2, '0')}.${String(local.getUTCMonth() + 1).padStart(2, '0')}`;
  const pct = rows.length ? Math.round((done / rows.length) * 100) : 100;
  const mgrLines = [...byMgr.entries()].sort((a, b) => (b[1].n - b[1].done) - (a[1].n - a[1].done))
    .map(([k, v]) => `${v.done === v.n ? '✅' : '⏳'} ${esc(k)}: ${v.done}/${v.n}${v.pending.length ? ` · qoldi ${v.pending.length}` : ''}`).join('\n');
  const taskLines = tasks.map((t: any) => { const n = (t.items || []).length, d = (t.items || []).filter((x: any) => x.doneAt).length; return `${t.status === 'overdue' ? '🔴' : '⏳'} ${esc(t.teacher_name)}: ${d}/${n}`; }).join('\n');
  const text = `🌙 <b>Kunlik hisobot · ${dd}</b>\n\n` +
    `📅 <b>Davomat</b>\n❌ Kelmaganlar: <b>${rows.length}</b> (🔴 sababsiz ${unr} · 🟡 sababli ${rows.length - unr})\n📞 Izoh yozilgan: <b>${done}/${rows.length}</b> (${pct}%) ${pct === 100 ? '✅' : '⚠️'}\n` +
    (mgrLines ? `\n<b>Menejerlar:</b>\n${mgrLines}\n` : '') +
    `\n⚠️ <b>Notcoming xavfi:</b> ${riskRows.length} ta (🔴 3+ dars: ${red} · 🟠 2 dars: ${riskRows.length - red})\n` +
    (tasks.length ? `\n📋 <b>Ustozlar vazifalari (ochiq):</b>\n${taskLines}\n` : '') + devText +
    `\nBatafsil: 📅 Davomat · ⚠️ Xavf ostida${devText ? ' · 🎓 Akademiya' : ''}`;
  const [ids, chat, { data: users }] = await Promise.all([
    getSetting<any[]>('botAdmins', []), getSecret('telegram_admin_chat_id'),
    admin.from('crm_edu_bot_users').select('tg_id,role,full_name').in('role', ['top', 'senior', 'service', 'director'])
  ]);
  const grp = await getSetting<number | null>('reportsChatId', null);
  const tops = new Set<string>([...(ids || []).map(String), String(chat || ''), ...(users || []).filter(u => u.role === 'top' || u.role === 'senior' || u.role === 'director').map(u => String(u.tg_id)), grp ? String(grp) : ''].filter(Boolean));
  const stk = (await getSetting<Record<string, string>>('eduStickerIds', {}))?.hisobot || 'https://raw.githubusercontent.com/bekmurodovm460-sudo/Registancrm/refs/heads/claude/html-site-web-platform-pltyl0/brand/stickers/hisobot.webp';
  for (const id of tops) {
    await tg(token, 'sendSticker', { chat_id: id, sticker: stk }).catch(() => {});
    await tg(token, 'sendMessage', { chat_id: id, text, parse_mode: 'HTML' }).catch(() => {});
  }
  // Servis menejerlarga — faqat o'zida izohsiz qolganlar (Edutizim'dagi mas'ul menejer ismi bo'yicha)
  let serviceSent = 0;
  for (const u of (users || []).filter(u => u.role === 'service')) {
    const mine = [...byMgr.entries()].find(([k]) => normName(k) && normName(k) === normName(u.full_name));
    if (!mine) continue;
    const v = mine[1];
    const body = v.pending.length
      ? `🌙 <b>Bugungi davomat · ${dd}</b>\n\nSizga biriktirilgan kelmaganlar: ${v.n} · izoh yozilgan: ${v.done}\n⚠️ <b>Izohsiz qolganlar (${v.pending.length}):</b>\n${v.pending.slice(0, 40).map((x: any, i: number) => `${i + 1}. ${esc(x.name)} · ${esc(x.phone)} · ${esc(x.group)}`).join('\n')}\n\nQo‘ng‘iroq qilib, 📅 Davomat bo‘limida izoh yozing.`
      : `🌙 <b>Bugungi davomat · ${dd}</b>\n\n✅ Barcha ${v.n} ta o‘quvchiga izoh yozilgan. Rahmat!`;
    await tg(token, 'sendMessage', { chat_id: u.tg_id, text: body, parse_mode: 'HTML' }).catch(() => {});
    serviceSent++;
  }
  const sms = await eduBotInternal({ action: 'smsReport', kind: 'day' }).catch(e => ({ error: String(e) }));
  return { sent: tops.size, serviceSent, absent: rows.length, done, risk: riskRows.length, dev: !!devText, sms };
}

// ---------------------------------------------------------
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const cronSecret = await getSecret('cron_secret');
  const viaCron = !!cronSecret && req.headers.get('x-cron-secret') === cronSecret;
  const role = viaCron ? 'cron' : await callerRole(req);
  const body = await req.json().catch(() => ({}));
  // 💰 Moliyachi faqat 📵 xato raqamni menejerga yuborishi mumkin
  if (!['admin', 'operator', 'cron'].includes(role) && !(role === 'finance' && body?.action === 'wrongphone')) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);

  try {
    switch (body.action) {
      case 'cron': {
        if (role !== 'cron') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        const reminders = await cronReminders();
        const tasks = await taskReminders().catch(e => ({ error: String(e) }));
        const daily = await dailyReport().catch(e => ({ error: String(e) }));
        const inkassa = await fridayInkassa().catch(e => ({ error: String(e) }));
        const periodic = await periodicReports().catch(e => ({ error: String(e) }));
        const paydates = await payDates().catch(e => ({ error: String(e) }));
        const bdays = await birthdays().catch(e => ({ error: String(e) }));
        const teacherDebt = await teacherDebts('auto').catch(e => ({ error: String(e) }));
        // 📞 Call center: Edutizimga qo'shilgan o'quvchi guruhda aktiv bo'lsa — operatorga xabar (edu-bot o'zi 20 daqiqada bir tekshiradi)
        const calls = await eduBotInternal({ action: 'callTrack' }).catch(e => ({ error: String(e) }));
        // 💳 Kitob qarzlari: muddati kelganlar — top menejerga kuniga bir marta
        const bookDebts = await eduBotInternal({ action: 'bookDebts' }).catch(e => ({ error: String(e) }));
        // 💼 Moliya: 0 balans SMS, va'dalar, ertalabki reja, kunlik nazorat + filiallar jadvali, oy yakuni
        const fin = await eduBotInternal({ action: 'finTick' }).catch(e => ({ error: String(e) }));
        // 👥 Menejerlar guruhi: 09:30 xavf, 13:00/16:00 izoh nazorati, 20:00 maqtov/dakki, dushanba reyting (edu-bot fonda bajaradi)
        const mgrGroup = await eduBotInternal({ action: 'mgrGroup' }).catch(e => ({ error: String(e) }));
        // 📵 Xato raqamlar: sinxronda o'zgarganlar → ✅, yuborilmay qolganlar → menejerga, 10:00 eslatma
        const wrongPh = await (async () => {
          const fixed = await admin.rpc('crm_wrong_phones_check');
          const s = await wrongPhones(null);
          const remind = await wrongPhoneRemind();
          return { fixed: fixed.error ? fixed.error.message : fixed.data, sent: s.sent ?? 0, remind };
        })().catch(e => ({ error: String(e) }));
        // To'xtab qolgan ommaviy xabarlarni davom ettirish
        const stale = new Date(Date.now() - 3 * 60_000).toISOString();
        const { data: stuck } = await admin.from('crm_broadcasts').select('id').in('status', ['queued', 'sending']).lt('updated_at', stale).limit(3);
        for (const b of stuck || []) EdgeRuntime.waitUntil(work(Number(b.id)));
        return json({ ok: true, reminders, tasks, daily, inkassa, periodic, paydates, bdays, teacherDebt, calls, bookDebts, fin, mgrGroup, wrongPh, resumed: (stuck || []).length });
      }
      case 'wrongphone': {
        if (!['cron', 'admin', 'finance'].includes(role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        if (body.remind) {
          if (role === 'finance') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
          return json({ ok: true, ...(await wrongPhoneRemind(true)) });
        }
        const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter((x: number) => Number.isFinite(x) && x > 0).slice(0, 50);
        if (!ids.length) return json({ ok: false, error: 'Yozuv tanlanmagan' });
        if (body.test) {
          if (role === 'finance') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
          return json({ ok: true, ...(await wrongPhoneTest(ids[0])) });
        }
        return json({ ok: true, ...(await wrongPhones(ids, !!body.resend)) });
      }
      case 'teacherdebts': {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        const mode = body.mode === 'send' ? 'send' : 'test';
        return json({ ok: true, ...(await teacherDebts(mode)) });
      }
      case 'birthdays': {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        return json({ ok: true, ...(await birthdays(true)) });
      }
      case 'paydates': {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        return json({ ok: true, ...(await payDates(true)) });
      }
      case 'periodic': {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        return json({ ok: true, ...(await periodicReports(body.kind === 'month' ? 'month' : 'week')) });
      }
      case 'inkassa': {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        return json({ ok: true, ...(await fridayInkassa(true)) });
      }
      case 'daily': {
        if (role !== 'cron' && role !== 'admin') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        return json({ ok: true, ...(await dailyReport(true)) });
      }
      case 'continue': {
        if (role !== 'cron') return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
        EdgeRuntime.waitUntil(work(Number(body.id)));
        return json({ ok: true });
      }
      case 'count': {
        const list = await recipients(String(body.audience || 'all'), body.filter || {});
        return json({ ok: true, count: list.length });
      }
      case 'broadcast': {
        if (role !== 'admin') return json({ ok: false, error: 'Faqat admin ommaviy xabar yuboradi' }, 403);
        const text = String(body.text || '').trim().slice(0, 4000);
        if (!text && !body.photoPath) return json({ ok: false, error: 'Matn yoki rasm kerak' });
        const audience = ['all', 'mock', 'proctors', 'test'].includes(body.audience) ? body.audience : 'all';
        const filter: Filter = { session: body.filter?.session || undefined, room: body.filter?.room || undefined, confirm: body.filter?.confirm || undefined };
        const list = await recipients(audience, filter);
        if (!list.length) return json({ ok: false, error: audience === 'test' ? 'Admin chat ID kiritilmagan' : 'Qabul qiluvchi topilmadi' });
        const button = body.button?.text && /^https?:\/\//.test(body.button?.url || '') ? { text: String(body.button.text), url: String(body.button.url) } : null;
        const { data: row, error } = await admin.from('crm_broadcasts').insert({
          audience, filter, text, photo_path: body.photoPath || null, button, recipients: list, total: list.length, created_by: null
        }).select('id').single();
        if (error) return json({ ok: false, error: error.message });
        EdgeRuntime.waitUntil(work(Number(row.id)));
        return json({ ok: true, id: row.id, total: list.length });
      }
      case 'cancel': {
        if (role !== 'admin') return json({ ok: false, error: 'Faqat admin' }, 403);
        await admin.from('crm_broadcasts').update({ status: 'cancelled', finished_at: new Date().toISOString() }).eq('id', Number(body.id)).in('status', ['queued', 'sending']);
        return json({ ok: true });
      }
      case 'remind': {
        // CRM'dan qo'lda: tanlangan sessiya ishtirokchilariga hozir eslatma
        const token = await getSecret('telegram_bot_token');
        if (!token) return json({ ok: false, error: 'Bot tokeni yo‘q' });
        const session = String(body.session || '');
        const sched = await getSetting<Sched>('mockSchedule', {});
        const s = sched?.[session];
        if (!s?.date) return json({ ok: false, error: 'Bu sessiya uchun sana kiritilmagan' });
        const r = await sendReminders('manual', session, s, token);
        return json({ ok: true, ...r });
      }
      default:
        return json({ ok: false, error: 'Noma’lum amal' }, 400);
    }
  } catch (e) {
    console.error('bot-jobs', e);
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
