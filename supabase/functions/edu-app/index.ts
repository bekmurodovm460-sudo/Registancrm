// =========================================================
// Moliya boti Mini App API (Telegram initData bilan, edu_bot_token)
//  • attendance — Edutizim davomati: Toq (Du·Ch·Ju) va Juft (Se·Pa·Sh) kunlar alohida
//    har guruh: kelgan / sababli / sababsiz / belgilanmagan (guruh ro'yxatiga nisbatan)
//  • kassa — Edutizim kassalari: qoldiq, bugungi amallar; kirim/chiqim va bekor qilish (faqat top menejer,
//    shaxsiy Edutizim akkaunti nomidan — botdagi “💰 Kirim / 💸 Chiqim” bilan bir xil qoidalar)
//  • render* — GitHub Actions (render.yml, OIDC): AI montaj va 🎓 Akademiya video darslari
//  • engArc* — GitHub Actions (render.yml → engarc): English Department katta ZIP/RAR arxivlari (edu-bot'ga uzatiladi)
// Davomat faqat o'qiladi.
// =========================================================
import { admin, cors, getSecret, getSetting, json, ownerAdminChat, SUPABASE_URL, tg } from '../_shared/common.ts';
import { verifyInitData } from '../_shared/tginit.ts';

const enc = new TextEncoder();
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

async function edu(action: string, body: Record<string, unknown> = {}): Promise<any> {
  const secret = await getSecret('cron_secret');
  const r = await fetch(`${SUPABASE_URL}/functions/v1/edutizim-sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': secret }, body: JSON.stringify({ action, ...body }) });
  return await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
}

const TZ = 5 * 3600_000, DAY = 86400_000;
// Edutizim kunlari: 1 = Yakshanba … 7 = Shanba
export const PATTERNS = { toq: [2, 4, 6], juft: [3, 5, 7] } as const;
const eduDay = (ymd: string) => new Date(ymd + 'T00:00:00Z').getUTCDay() + 1;
const localYmd = (ms: number) => new Date(ms + TZ).toISOString().slice(0, 10);
/** Shu kun turidagi eng so'nggi dars kuni (bugun ham bo'lishi mumkin) */
export function lastDayOf(kind: 'toq' | 'juft', now = Date.now()) {
  for (let i = 0; i < 7; i++) { const d = localYmd(now - i * DAY); if ((PATTERNS[kind] as readonly number[]).includes(eduDay(d))) return d; }
  return localYmd(now);
}
// Izoh muallifi: bot orqali yozilganlarda "[Bot · Ism]" / "[Ustoz Ism]" belgisi
function noteOf(c: any) {
  const t = String(c?.text || '');
  let m = /^\[Bot · ([^\]]+)\]\s*/.exec(t);
  if (m) return { who: m[1], via: 'bot', text: t.slice(m[0].length), at: c.at };
  m = /^\[Ustoz ([^\]]+)\]\s*/.exec(t);
  if (m) return { who: m[1], via: 'ustoz', text: t.slice(m[0].length), at: c.at };
  return { who: c?.by || '—', via: 'edutizim', text: t, at: c.at };
}
// ---------------- 💰 Kassa ----------------
const KASSA_VIEW = ['top', 'senior', 'finance'];
const sumUz = (n: number) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so‘m';
const escH = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
async function topIdsApp(): Promise<string[]> {
  const [owners, chat, { data }] = await Promise.all([getSetting<any[]>('botAdmins', []), getSecret('telegram_admin_chat_id'), admin.from('crm_edu_bot_users').select('tg_id').eq('role', 'top')]);
  return [...new Set([...(owners || []).map(String), String(chat || ''), ...(data || []).map((r: any) => String(r.tg_id))].filter(Boolean))];
}
async function kassaView() {
  const meta = await edu('kassaMeta');
  if (!meta.ok) return { ok: false, error: meta.error || 'Edutizim kassasi' };
  const d0 = Date.UTC(new Date(Date.now() + TZ).getUTCFullYear(), new Date(Date.now() + TZ).getUTCMonth(), new Date(Date.now() + TZ).getUTCDate()) - TZ;
  const boxes = (meta.cashboxes || []).filter((c: any) => !c.frozen);
  const txs = (await Promise.all(boxes.map((c: any) => edu('kassaTx', { cashboxId: c.id, dateFrom: new Date(d0).toISOString(), dateTo: new Date().toISOString() }).then((r: any) => (r.tx || []).map((t: any) => ({ ...t, cashbox: c.name }))))))
    .flat().sort((a: any, b: any) => String(b.date).localeCompare(String(a.date)));
  const live = txs.filter((t: any) => !t.cancelled);
  const inSum = live.filter((t: any) => t.type === 'payIn').reduce((a: number, t: any) => a + t.amount, 0);
  const outSum = live.filter((t: any) => t.type === 'payOut').reduce((a: number, t: any) => a + t.amount, 0);
  return { ok: true, cashboxes: boxes, types: (meta.types || []).filter((t: any) => t.type === 'payIn' || t.type === 'payOut'), methods: meta.methods || [], today: { in: inSum, out: outSum, count: live.length }, tx: txs.slice(0, 60) };
}
async function kassaPayApp(user: any, u: any, b: any) {
  const kind = b.kind === 'out' ? 'out' : 'in';
  const amount = Math.round(Number(b.amount) || 0);
  if (!(amount >= 1000 && amount <= 200_000_000)) return { ok: false, error: 'Summa 1 000 dan 200 000 000 so‘mgacha bo‘lsin' };
  const meta = await edu('kassaMeta');
  if (!meta.ok) return { ok: false, error: meta.error || 'Edutizim kassasi' };
  const box = (meta.cashboxes || []).find((c: any) => c.id === b.cashboxId && !c.frozen);
  const type = (meta.types || []).find((t: any) => t.id === b.typeId && t.type === (kind === 'in' ? 'payIn' : 'payOut'));
  const method = (meta.methods || []).find((m: any) => m.id === b.methodId);
  if (!box || !type || !method) return { ok: false, error: 'Kassa, tur yoki to‘lov usuli noto‘g‘ri' };
  let student: any = null;
  if (b.studentId) { const { data } = await admin.from('crm_edu_students').select('id,full_name').eq('id', String(b.studentId)).maybeSingle(); student = data; if (!student) return { ok: false, error: 'O‘quvchi topilmadi' }; }
  const by = u?.full_name || [user.first_name, user.last_name].filter(Boolean).join(' ') || (user.username ? '@' + user.username : '');
  const comment = String(b.comment || '').trim().slice(0, 200);
  const r = await edu('kassaPay', { asTg: user.id, kind, cashboxId: box.id, paymentTransactionId: type.id, paymentMethodId: method.id, amount, studentId: student?.id || undefined, comment: `[Mini App ${by}] ${comment || type.name}`.trim(), by });
  if (!r.ok) return { ok: false, error: r.error || 'Kassaga yozilmadi' };
  const token = await getSecret('edu_bot_token');
  const line = `${kind === 'in' ? '💰 Kirim' : '💸 Chiqim'} (Mini App): ${escH(type.name)} · <b>${sumUz(amount)}</b> · ${escH(method.name)}${student ? ' · ' + escH(student.full_name) : ''}${comment ? ' · ' + escH(comment) : ''} · ${escH(by)}`;
  await tg(token, 'sendMessage', { chat_id: user.id, text: `✅ <b>Kassaga yozildi</b>\n${line}`, parse_mode: 'HTML', ...(r.id ? { reply_markup: { inline_keyboard: [[{ text: '↩️ Bu amalni bekor qilish', callback_data: `kx:${r.id}` }]] } } : {}) }).catch(() => {});
  for (const id of await topIdsApp()) if (id !== String(user.id)) await tg(token, 'sendMessage', { chat_id: id, text: line, parse_mode: 'HTML' }).catch(() => {});
  return { ok: true, id: r.id || null, personal: !!r.personal };
}
async function kassaCancelApp(user: any, u: any, id: string) {
  if (!id) return { ok: false, error: 'Amal tanlanmagan' };
  const by = u?.full_name || user.first_name || '';
  const r = await edu('kassaCancel', { asTg: user.id, transactionId: id, by });
  if (!r.ok) return { ok: false, error: r.error || 'Bekor qilib bo‘lmadi' };
  await admin.from('crm_edu_book_orders').update({ out_tx: null, out_amount: null, out_at: null, out_by: null }).eq('out_tx', id);
  const token = await getSecret('edu_bot_token');
  for (const t of await topIdsApp()) if (t !== String(user.id)) await tg(token, 'sendMessage', { chat_id: t, text: `↩️ Kassa amali bekor qilindi (Mini App) · ${escH(by)}`, parse_mode: 'HTML' }).catch(() => {});
  return { ok: true };
}
const fullName = (o: any) => [o?.firstName, o?.lastName].filter(Boolean).join(' ').trim() || String(o?.fullName || '').trim();

async function roleOf(tgId: number) {
  const [owners, chat] = await Promise.all([getSetting<any[]>('botAdmins', []), ownerAdminChat()]);
  if ([...(owners || []).map(String), chat].filter(Boolean).includes(String(tgId))) return { role: 'top', user: null as any };
  const { data } = await admin.from('crm_edu_bot_users').select('role,full_name,employee_id').eq('tg_id', tgId).maybeSingle();
  return { role: String(data?.role || 'none'), user: data };
}

async function attendanceFor(day: string, kind: 'toq' | 'juft', teacherId?: string) {
  // Edutizim sana filtri kun bo'yicha keng ishlaydi — aniq kunni lessonDate bo'yicha ajratamiz
  const states = ['attended', 'reasonable', 'unreasonable'];
  // Ketma-ket: Edutizim bir vaqtdagi ko'p kirishni rad etadi
  const res: any[] = [];
  for (const state of states) {
    let r = await edu('read', { path: '/attendance-histoy-pagin', body: { state, fromDate: `${day}T00:00:00.000Z`, toDate: `${day}T23:59:59.999Z` }, limit: 200, pages: 15 });
    if (!r.ok && /kirib bo/.test(String(r.error))) { await new Promise(ok => setTimeout(ok, 1200)); r = await edu('read', { path: '/attendance-histoy-pagin', body: { state, fromDate: `${day}T00:00:00.000Z`, toDate: `${day}T23:59:59.999Z` }, limit: 200, pages: 15 }); }
    res.push(r);
  }
  const bad = res.find(r => !r.ok);
  if (bad) throw new Error(bad.error || 'Edutizim davomati');
  const recs = res.flatMap(r => r.items || []).filter((a: any) => String(a.lessonDate || '').slice(0, 10) === day && !a.isTrial);
  const [{ data: groups }, { data: links }] = await Promise.all([
    admin.from('crm_edu_groups').select('id,name,data'),
    admin.rpc('crm_edu_links', { p_teacher: teacherId || null, p_student: null })
  ]);
  const days = PATTERNS[kind] as readonly number[];
  const roster = new Map<string, { id: string; name: string }[]>();
  ((links as any[]) || []).forEach(l => (roster.get(l.group_id) || roster.set(l.group_id, []).get(l.group_id)!).push({ id: l.student_id, name: l.student_name }));
  const out: any[] = [];
  for (const g of groups || []) {
    const d = g.data || {};
    if ((d.state || 'active') !== 'active') continue;
    const gd = (d.courseDay?.days || []).map(Number);
    if (!gd.some((x: number) => days.includes(x))) continue;
    if (teacherId && String(d.teacherId || '') !== teacherId) continue;
    const mine = recs.filter((a: any) => (a.groupId || a.group?._id) === g.id);
    const seen = new Map<string, any>();
    mine.forEach((a: any) => seen.set(String(a.studentId || a.student?._id), a));
    const list = roster.get(String(g.id)) || [];
    const byState = (st: string) => [...seen.values()].filter(a => a.state === st).map(a => ({ id: String(a.studentId || a.student?._id), name: fullName(a.student), reason: a.reason?.name || a.reason || '', manager: fullName(a.moderator) }));
    const unmarked = list.filter(s => !seen.has(s.id)).map(s => ({ id: s.id, name: s.name }));
    const attended = byState('attended'), reasonable = byState('reasonable'), unreasonable = byState('unreasonable');
    out.push({
      id: g.id, name: String(d.name || g.name || '').replace(/\s+/g, ' ').trim(), room: String(d.room?.name || '').replace(/\s+/g, ' ').trim(),
      start: d.courseShift?.startHour || '', end: d.courseShift?.endHour || '', teacher: fullName(d.teacher), course: String(d.course?.name || '').replace(/\s*\(.*?\)\s*/g, ' ').trim(),
      total: Math.max(list.length, seen.size), attended: attended.length, reasonable: reasonable.length, unreasonable: unreasonable.length, unmarked: unmarked.length,
      marked: seen.size > 0, absentList: [...unreasonable.map(x => ({ ...x, st: 'unreasonable' })), ...reasonable.map(x => ({ ...x, st: 'reasonable' }))], unmarkedList: unmarked
    });
  }
  out.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
  // 💬 Kelmaganlarga menejer izohlari + mas'ul menejer (belgilanmaganlarga — o'quvchi kartasidagi menejer)
  const absentIds = [...new Set(out.flatMap(g => g.absentList.map((x: any) => x.id)))];
  const unmarkedIds = [...new Set(out.flatMap(g => g.unmarkedList.map((x: any) => x.id)))];
  const dayStartMs = new Date(day + 'T00:00:00Z').getTime() - TZ;
  let comments: Record<string, any[]> = {};
  if (absentIds.length) {
    const cm = await edu('commentsFor', { studentIds: absentIds, limit: 3 });
    if (cm.ok) comments = cm.comments || {};
  }
  const mgr = new Map<string, string>();
  for (let i = 0; i < unmarkedIds.length; i += 200) {
    const { data } = await admin.from('crm_edu_students').select('id,data->moderator').in('id', unmarkedIds.slice(i, i + 200));
    (data || []).forEach((r: any) => mgr.set(String(r.id), fullName(r.moderator)));
  }
  const managers = new Map<string, { n: number; done: number }>();
  for (const g of out) {
    g.absentList = g.absentList.map((x: any) => {
      const list = (comments[x.id] || []).map(noteOf);
      const today = list.filter(n => n.at && new Date(n.at).getTime() >= dayStartMs);
      const k = x.manager || '—';
      const v = managers.get(k) || { n: 0, done: 0 }; v.n++; if (today.length) v.done++; managers.set(k, v);
      return { ...x, noted: today.length > 0, notes: (today.length ? today : list).slice(0, 2) };
    });
    g.unmarkedList = g.unmarkedList.map((x: any) => ({ ...x, manager: mgr.get(x.id) || '' }));
    g.noted = g.absentList.filter((x: any) => x.noted).length;
  }
  const sum = (k: string) => out.reduce((s, g) => s + g[k], 0);
  return {
    kind, day, weekday: eduDay(day), groups: out,
    managers: [...managers.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => (b.n - b.done) - (a.n - a.done) || a.name.localeCompare(b.name)),
    totals: { groups: out.length, marked: out.filter(g => g.marked).length, total: sum('total'), attended: sum('attended'), reasonable: sum('reasonable'), unreasonable: sum('unreasonable'), unmarked: sum('unmarked'), absent: out.reduce((n, g) => n + g.absentList.length, 0), noted: sum('noted') }
  };
}

// =========================================================
// 🎬 AI montaj renderer (GitHub Actions) — GitHub OIDC tokeni bilan: faqat shu repo'ning render workflow'i
// =========================================================
const GH_REPO = 'bekmurodovm460-sudo/Registancrm';
const GH_ISS = 'https://token.actions.githubusercontent.com';
let jwks: { at: number; keys: any[] } | null = null;
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
export async function verifyGithubOidc(jwt: string, now = Date.now()) {
  const parts = String(jwt || '').split('.');
  if (parts.length !== 3) return null;
  let header: any, claims: any;
  try { header = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); claims = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch { return null; }
  if (header.alg !== 'RS256') return null;
  if (!jwks || now - jwks.at > 3600_000 || !jwks.keys.some(k => k.kid === header.kid)) {
    const r = await fetch(`${GH_ISS}/.well-known/jwks`);
    if (!r.ok) return null;
    jwks = { at: now, keys: (await r.json()).keys || [] };
  }
  const jwk = jwks.keys.find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) return null;
  const t = now / 1000;
  if (claims.iss !== GH_ISS || claims.aud !== 'registan-render' || claims.repository !== GH_REPO) return null;
  if (!(claims.exp > t) || (claims.nbf && claims.nbf > t + 60)) return null;
  if (!String(claims.job_workflow_ref || claims.workflow_ref || '').includes('/.github/workflows/render.yml@')) return null;
  return claims;
}

async function renderApi(body: any, token: string) {
  if (body.action === 'renderPending') {
    const { count } = await admin.from('crm_ai_projects').select('id', { count: 'exact', head: true }).in('status', ['queued', 'rendering']);
    return json({ ok: true, count: count || 0 });
  }
  if (body.action === 'renderNext') {
    const { data } = await admin.rpc('crm_ai_render_next');
    const pr = Array.isArray(data) ? data[0] : data;
    if (!pr) return json({ ok: true, job: null });
    const path = `render/${pr.id}.mp4`;
    const up = await admin.storage.from('edu-media').createSignedUploadUrl(path, { upsert: true });
    if (up.error || !up.data) return json({ ok: false, error: up.error?.message || 'upload url' });
    return json({ ok: true, job: { id: pr.id, plan: pr.plan, files: (pr.files || []).map((f: any) => ({ kind: f.kind, duration: f.duration, width: f.width, height: f.height })), upload: { url: up.data.signedUrl, path } } });
  }
  const { data: pr } = await admin.from('crm_ai_projects').select('*').eq('id', String(body.id || '')).maybeSingle();
  if (!pr) return json({ ok: false, error: 'Loyiha topilmadi' }, 404);
  if (body.action === 'renderFile') {
    const f = (pr.files || [])[Number(body.i)];
    if (!f) return json({ ok: false, error: 'Fayl topilmadi' }, 404);
    const gf = await tg(token, 'getFile', { file_id: f.file_id });
    if (!gf?.ok) return json({ ok: false, error: 'Telegram: ' + (gf?.description || '') });
    const fr = await fetch(`https://api.telegram.org/file/bot${token}/${gf.result.file_path}`);
    if (!fr.ok || !fr.body) return json({ ok: false, error: 'Fayl yuklanmadi' });
    return new Response(fr.body, { headers: { 'Content-Type': 'application/octet-stream' } });
  }
  if (body.action === 'renderDone') {
    const editUrl = await getSetting<string>('eduMontajAppUrl', '');
    const editKb = editUrl ? { inline_keyboard: [[{ text: '✏️ Qo‘lda tahrirlash', web_app: { url: `${editUrl}?p=${pr.id}` } }]] } : undefined;
    if (!body.ok) {
      const retry = (pr.attempts || 0) < 3;
      await admin.from('crm_ai_projects').update({ status: retry ? 'queued' : 'error', error: String(body.error || '').slice(0, 500), updated_at: new Date().toISOString() }).eq('id', pr.id);
      if (!retry) await tg(token, 'sendMessage', { chat_id: pr.tg_id, text: `⚠️ Video avtomatik yasalmadi: ${String(body.error || '').slice(0, 200)}\n\nMini App’da qo‘lda tayyorlashingiz mumkin 👇`, ...(editKb ? { reply_markup: editKb } : {}) });
      return json({ ok: true, retry });
    }
    const path = String(body.path || '');
    if (path !== `render/${pr.id}.mp4`) return json({ ok: false, error: 'Noto‘g‘ri yo‘l' }, 400);
    const { data: file, error } = await admin.storage.from('edu-media').download(path);
    if (error || !file) return json({ ok: false, error: 'Video topilmadi' });
    const form = new FormData();
    form.append('chat_id', String(pr.tg_id));
    form.append('video', file, `Registan_AI_${String(pr.id).slice(0, 8)}.mp4`);
    const cap = String(pr.plan?.caption || '').trim();
    form.append('caption', (`🎬 AI montaj tayyor${body.duration ? ` · ${Math.round(body.duration)} s` : ''}` + (cap ? `\n\n${cap}` : '')).slice(0, 1000));
    form.append('supports_streaming', 'true');
    if (body.width) form.append('width', String(body.width));
    if (body.height) form.append('height', String(body.height));
    if (body.duration) form.append('duration', String(Math.round(body.duration)));
    if (editKb) form.append('reply_markup', JSON.stringify(editKb));
    const r = await tg(token, 'sendVideo', form);
    await admin.storage.from('edu-media').remove([path]).catch(() => {});
    await admin.from('crm_ai_projects').update({ status: r?.ok ? 'done' : 'error', error: r?.ok ? null : `Telegram: ${r?.description || ''}`, updated_at: new Date().toISOString() }).eq('id', pr.id);
    return json({ ok: !!r?.ok, error: r?.ok ? undefined : r?.description });
  }
  return json({ ok: false, error: 'Noma’lum amal' }, 400);
}

// =========================================================
// 🎓 Akademiya video darslari (render.yml → render/lesson.py)
// Ssenariy bazadan olinadi; ovoz (Gemini TTS) shu yerda yasaladi va yopiq bucket'da keshlanadi —
// kalit serverdan chiqmaydi. Repo va Actions logi ochiq, shuning uchun kontent faqat shu API orqali yuradi.
// =========================================================
const ACAD = 'call-academy';
const LESSON_TTS = ['gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts'];
const LESSON_VOICE = 'Kore';
const LESSON_STYLE = "O'zbek tilida, tajribali ustoz kabi tabiiy, iliq va aniq ohangda, shoshilmasdan o'qing:";
const lessonLabel = (l: any) => l.id === 'k00' ? 'Kirish' : /^[bm]\d\d$/.test(l.id) ? `${Number(l.id.slice(1))}-${l.id[0] === 'm' ? 'modul' : 'bob'}` : '';
const sayOf = (s: any) => String(s?.say || '').replace(/[“”«»"]/g, '').replace(/\s*→\s*/g, ', ').replace(/\s+/g, ' ').trim();
async function ttsName(id: string, i: number, text: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`${LESSON_VOICE}|${LESSON_STYLE}|${text}`)));
  return `tts/${id}/${i}-${hex(h).slice(0, 16)}.wav`;
}
// Gemini audio (PCM s16le yoki WAV) → WAV
function wavOf(b64data: string, mime: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64data), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  if (String.fromCharCode(...u8.subarray(0, 4)) === 'RIFF') return u8;
  const rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000, len = u8.length & ~1;
  const out = new Uint8Array(44 + len), dv = new DataView(out.buffer);
  const w = (o: number, s: string) => { for (let k = 0; k < s.length; k++) out[o + k] = s.charCodeAt(k); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + len, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, len, true);
  out.set(u8.subarray(0, len), 44);
  return out;
}
const retryDelay = (j: any) => Math.ceil(parseFloat((j?.error?.details || []).find((x: any) => x?.retryDelay)?.retryDelay) || 0);

async function lessonApi(body: any) {
  const now = Date.now();
  if (body.action === 'renderLessonPending') {
    const { data } = await admin.from('crm_academy_lessons').select('video_status,video_after,started_at,attempts').in('video_status', ['queued', 'rendering']);
    const count = (data || []).filter((l: any) => l.video_status === 'queued'
      ? !l.video_after || new Date(l.video_after).getTime() <= now
      : new Date(l.started_at || 0).getTime() < now - 40 * 60_000 && l.attempts < 6).length;
    return json({ ok: true, count });
  }
  if (body.action === 'renderLessonNext') {
    const { data, error } = await admin.rpc('crm_academy_render_next');
    if (error) return json({ ok: false, error: error.message });
    const l = Array.isArray(data) ? data[0] : data;
    if (!l) return json({ ok: true, job: null });
    const path = `video/${l.id}.mp4`;
    const up = await admin.storage.from(ACAD).createSignedUploadUrl(path, { upsert: true });
    if (up.error || !up.data) {
      await admin.from('crm_academy_lessons').update({ video_status: 'queued', video_after: new Date(now + 10 * 60_000).toISOString(), video_error: 'Yuklash havolasi olinmadi', updated_at: new Date().toISOString() }).eq('id', l.id);
      return json({ ok: false, error: 'upload url' });
    }
    return json({ ok: true, job: { id: l.id, track: l.track, label: lessonLabel(l), title: l.title, subtitle: l.subtitle || '', slides: l.slides || [], upload: { url: up.data.signedUrl, path } } });
  }
  const { data: l } = await admin.from('crm_academy_lessons').select('id,slides,attempts').eq('id', String(body.id || '')).maybeSingle();
  if (!l) return json({ ok: false, error: 'Dars topilmadi' }, 404);
  if (body.action === 'renderLessonTts') {
    const i = Number(body.i), text = sayOf((l.slides || [])[i]);
    if (!text) return json({ ok: true, empty: true });
    const name = await ttsName(l.id, i, text);
    const hit = await admin.storage.from(ACAD).download(name);
    if (!hit.error && hit.data && hit.data.size > 44) return new Response(hit.data, { headers: { 'Content-Type': 'audio/wav', 'X-Cache': 'hit' } });
    const key = await getSecret('gemini_api_key');
    if (!key) return json({ ok: false, error: 'gemini_api_key kiritilmagan' });
    let wait = 0, last = '';
    for (const model of LESSON_TTS) {
      const r: any = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(65_000),
        body: JSON.stringify({ contents: [{ parts: [{ text: `${LESSON_STYLE}\n${text}` }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: LESSON_VOICE } } } } })
      }).catch((e: unknown) => ({ ok: false, status: 0, json: async () => ({ error: { status: String((e as Error)?.name || e) } }) }));
      const j: any = await r.json().catch(() => ({}));
      const part = (j.candidates?.[0]?.content?.parts || []).find((x: any) => x.inlineData?.data);
      if (r.ok && part) {
        const wav = wavOf(part.inlineData.data, part.inlineData.mimeType || '');
        if (wav.length > 44 + 4800) {
          const up = await admin.storage.from(ACAD).upload(name, wav, { contentType: 'audio/wav', upsert: true });
          return new Response(wav, { headers: { 'Content-Type': 'audio/wav', 'X-Cache': up.error ? 'nostore' : 'miss' } });
        }
      }
      if (r.status === 429 || r.status === 503) wait = Math.max(wait, retryDelay(j) || 60);
      last = `${model}: ${r.status} ${String(j?.error?.status || j?.candidates?.[0]?.finishReason || '')}`.trim();
    }
    return json({ ok: false, rate: wait > 0, wait, error: `TTS — ${last}` });
  }
  if (body.action === 'renderLessonDone') {
    const upd = (v: Record<string, unknown>) => admin.from('crm_academy_lessons').update({ ...v, updated_at: new Date().toISOString() }).eq('id', l.id);
    if (!body.ok) {
      if (body.rate) { // Ovoz limiti: urinish hisoblanmaydi, kesh saqlanadi — keyinroq davom etadi
        const at = new Date(now + Math.min(6 * 3600, Math.max(600, Number(body.wait) || 1800)) * 1000);
        await upd({ video_status: 'queued', attempts: Math.max(0, (l.attempts || 1) - 1), video_after: at.toISOString(), video_error: `⏳ Ovoz limiti — ${new Date(at.getTime() + TZ).toISOString().slice(11, 16)} dan keyin davom etadi` });
        return json({ ok: true, retry: true });
      }
      const retry = (l.attempts || 0) < 3;
      await upd({ video_status: retry ? 'queued' : 'error', video_after: retry ? new Date(now + 10 * 60_000).toISOString() : null, video_error: String(body.error || 'Xatolik').slice(0, 300) });
      return json({ ok: true, retry });
    }
    const path = `video/${l.id}.mp4`;
    if (String(body.path || '') !== path) return json({ ok: false, error: 'Noto‘g‘ri yo‘l' }, 400);
    const { data: vs } = await admin.storage.from(ACAD).list('video', { search: `${l.id}.mp4` });
    if (!(vs || []).some((f: any) => f.name === `${l.id}.mp4`)) return json({ ok: false, error: 'Video topilmadi' });
    await upd({ video_status: 'done', video_path: path, video_sec: Math.round(Number(body.duration) || 0) || null, video_error: null, video_after: null });
    // Eskirgan ovoz keshini tozalash (ssenariysi o'zgargan slaydlar)
    const keep = new Set<string>();
    for (const [i, s] of (l.slides || []).entries()) { const t = sayOf(s); if (t) keep.add((await ttsName(l.id, i, t)).split('/').pop()!); }
    const { data: old } = await admin.storage.from(ACAD).list(`tts/${l.id}`, { limit: 1000 });
    const drop = (old || []).map((f: any) => String(f.name)).filter((n: string) => n.endsWith('.wav') && !keep.has(n));
    if (drop.length) await admin.storage.from(ACAD).remove(drop.map((n: string) => `tts/${l.id}/${n}`));
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Noma’lum amal' }, 400);
}

// 📦 ENGZ-2: katta ZIP/RAR arxivlar — runner (render.yml → engarc, render/engarc.py). Faqat workflow_dispatch (botning o'zi
// ishga tushiradi) va ruxsat etilgan branch'dan; ish edu-bot'da (engArcHook). Bot kalitlarini faqat Next qaytaradi.
const ENGARC_REFS = ['refs/heads/main', 'refs/heads/claude/html-site-web-platform-pltyl0'];
async function engArcApi(body: any, claims: any) {
  if (claims.event_name !== 'workflow_dispatch' || !ENGARC_REFS.includes(String(claims.ref))) return json({ ok: false, error: 'ruxsat yo‘q' }, 403);
  const op = String(body.action).slice('engArc'.length);
  const r = await fetch(`${SUPABASE_URL}/functions/v1/edu-bot`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': await getSecret('cron_secret') },
    body: JSON.stringify({ ...body, action: 'engArcHook', op, run: claims.run_id }), signal: AbortSignal.timeout(140_000)
  });
  return json(await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` })));
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const body = await req.json().catch(() => ({}));
  if (String(body.action || '').startsWith('engArc')) {
    const claims = await verifyGithubOidc((req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!claims) return json({ ok: false, error: 'GitHub OIDC tokeni yaroqsiz' }, 401);
    try { return await engArcApi(body, claims); } catch (e) { return json({ ok: false, error: String((e as Error).message || e) }); }
  }
  if (String(body.action || '').startsWith('render')) {
    const claims = await verifyGithubOidc((req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''));
    if (!claims) return json({ ok: false, error: 'GitHub OIDC tokeni yaroqsiz' }, 401);
    try {
      return String(body.action).startsWith('renderLesson') ? await lessonApi(body) : await renderApi(body, await getSecret('edu_bot_token'));
    } catch (e) { return json({ ok: false, error: String((e as Error).message || e) }); }
  }
  const token = await getSecret('edu_bot_token');
  const user = await verifyInitData(String(body.initData || ''), token);
  if (!user?.id) return json({ ok: false, error: 'Telegram orqali oching' }, 401);
  const { role, user: u } = await roleOf(user.id);
  if (!['top', 'senior', 'service', 'teacher', 'media', 'finance'].includes(role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
  const MEDIA_ROLES = ['top', 'senior', 'media'];
  try {
    // 🎬 Video montaj: brauzerda tayyorlangan videoni yopiq bucket'ga yuklash → bot chatga yuboradi
    if (body.action === 'mediaUploadUrl') {
      if (!MEDIA_ROLES.includes(role)) return json({ ok: false, error: 'Video montaj — media, katta va top menejer uchun' }, 403);
      const ext = body.ext === 'mp4' ? 'mp4' : 'webm';
      const size = Number(body.size) || 0;
      if (size > 50 * 1024 * 1024) return json({ ok: false, error: 'Video 50 MB dan katta. Qisqaroq yoki past sifatda eksport qiling.' });
      const path = `${user.id}/${Date.now()}.${ext}`;
      const { data, error } = await admin.storage.from('edu-media').createSignedUploadUrl(path);
      if (error || !data) return json({ ok: false, error: error?.message || 'Yuklash havolasi olinmadi' });
      return json({ ok: true, path, url: data.signedUrl, token: data.token });
    }
    // 🤖 AI montaj loyihasi: reja + fayllar (Telegram'dan, 20 MB gacha)
    if (body.action === 'aiProject' || body.action === 'aiFile') {
      if (!MEDIA_ROLES.includes(role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
      const { data: pr } = await admin.from('crm_ai_projects').select('*').eq('id', String(body.id || '')).maybeSingle();
      if (!pr || Number(pr.tg_id) !== Number(user.id)) return json({ ok: false, error: 'Loyiha topilmadi' }, 404);
      if (body.action === 'aiProject') return json({ ok: true, plan: pr.plan, files: (pr.files || []).map((f: any) => ({ kind: f.kind, duration: f.duration, width: f.width, height: f.height })) });
      const f = (pr.files || [])[Number(body.i)];
      if (!f) return json({ ok: false, error: 'Fayl topilmadi' }, 404);
      const gf = await tg(token, 'getFile', { file_id: f.file_id });
      if (!gf?.ok) return json({ ok: false, error: 'Telegram: ' + (gf?.description || 'fayl olinmadi') });
      const fr = await fetch(`https://api.telegram.org/file/bot${token}/${gf.result.file_path}`);
      if (!fr.ok || !fr.body) return json({ ok: false, error: 'Fayl yuklanmadi' });
      const ct = f.kind === 'video' ? (String(gf.result.file_path).endsWith('.mov') ? 'video/quicktime' : 'video/mp4') : 'image/jpeg';
      return new Response(fr.body, { headers: { ...cors, 'Content-Type': ct, 'Cache-Control': 'private, max-age=3600' } });
    }
    if (body.action === 'mediaSend') {
      if (!MEDIA_ROLES.includes(role)) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
      const path = String(body.path || '');
      if (!path.startsWith(`${user.id}/`) || path.includes('..')) return json({ ok: false, error: 'Noto‘g‘ri fayl' }, 400);
      const caption = String(body.caption || '🎬 Video tayyor — Registan LC').slice(0, 900);
      const { data: file, error } = await admin.storage.from('edu-media').download(path);
      if (error || !file) return json({ ok: false, error: 'Fayl topilmadi: ' + (error?.message || '') });
      const mp4 = path.endsWith('.mp4');
      const form = new FormData();
      form.append('chat_id', String(user.id));
      form.append(mp4 ? 'video' : 'document', file, `Registan_video_${new Date(Date.now() + TZ).toISOString().slice(0, 16).replace(/[-:T]/g, '')}.${mp4 ? 'mp4' : 'webm'}`);
      form.append('caption', caption);
      if (mp4) { form.append('supports_streaming', 'true'); if (body.width) form.append('width', String(body.width)); if (body.height) form.append('height', String(body.height)); if (body.duration) form.append('duration', String(Math.round(body.duration))); }
      const r = await tg(token, mp4 ? 'sendVideo' : 'sendDocument', form);
      await admin.storage.from('edu-media').remove([path]).catch(() => {});
      if (!r?.ok) return json({ ok: false, error: `Telegram: ${r?.description || 'yuborilmadi'}` });
      return json({ ok: true });
    }
    if (body.action === 'kassa') {
      if (!KASSA_VIEW.includes(role)) return json({ ok: false, error: 'Kassa top menejer, katta menejer va moliyachi uchun' }, 403);
      return json({ ...(await kassaView()), role, canEdit: role === 'top', name: u?.full_name || user.first_name || '' });
    }
    if (body.action === 'kassaFind') {
      if (role !== 'top') return json({ ok: false, error: 'Faqat top menejer' }, 403);
      const q = String(body.q || '').trim();
      if (q.length < 3) return json({ ok: true, list: [] });
      const digits = q.replace(/\D/g, '');
      const { data } = digits.length >= 4
        ? await admin.from('crm_edu_students').select('id,full_name,phone,groups,data').ilike('phone_digits', `%${digits.slice(-9)}%`).limit(10)
        : await admin.from('crm_edu_students').select('id,full_name,phone,groups,data').ilike('full_name', `%${q.replace(/[%_]/g, '')}%`).limit(10);
      return json({ ok: true, list: (data || []).map((s: any) => ({ id: s.id, name: s.full_name, phone: s.phone, groups: s.groups, balance: Number(s.data?.balance) || 0 })) });
    }
    if (body.action === 'kassaPay') {
      if (role !== 'top') return json({ ok: false, error: 'Kirim/chiqimni faqat top menejer qiladi' }, 403);
      return json(await kassaPayApp(user, u, body));
    }
    if (body.action === 'kassaCancel') {
      if (role !== 'top') return json({ ok: false, error: 'Faqat top menejer' }, 403);
      return json(await kassaCancelApp(user, u, String(body.id || '')));
    }
    if (body.action === 'attendance') {
      if (role === 'media' || role === 'finance') return json({ ok: false, error: role === 'finance' ? 'Moliyachiga faqat kassa ochiq' : 'Davomat media roli uchun yopiq' }, 403);
      const kind = body.kind === 'juft' ? 'juft' : 'toq';
      const today = localYmd(Date.now());
      let day = /^\d{4}-\d{2}-\d{2}$/.test(String(body.day || '')) ? String(body.day) : lastDayOf(kind);
      if (day > today) day = lastDayOf(kind);
      if (!(PATTERNS[kind] as readonly number[]).includes(eduDay(day))) day = lastDayOf(kind, new Date(day + 'T12:00:00Z').getTime() - TZ);
      const teacherId = role === 'teacher' ? (u?.employee_id || '__none__') : undefined;
      const data = await attendanceFor(day, kind, teacherId);
      return json({ ok: true, role, name: u?.full_name || user.first_name || '', today, ...data });
    }
    return json({ ok: false, error: 'Noma’lum amal' }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) });
  }
});
