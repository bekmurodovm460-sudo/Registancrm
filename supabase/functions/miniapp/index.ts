// =========================================================
// Telegram Mini App backend
//  • Har bir so'rov Telegram initData imzosi bilan tekshiriladi (HMAC, bot token)
//  • Kids Mock ro'yxati, e'lon qilingan javoblar kaliti, varaq natijasini serverda baholash
// Javob kaliti mijozga yuborilmaydi (faqat e'lon qilinganlari) — baholash shu yerda.
// =========================================================
import { admin, cors, getSecret, getSetting, json, sha256Hex, tg } from '../_shared/common.ts';
import { pickKmTest } from '../_shared/kmtest.ts';
import { gradeAnswers } from '../_shared/omr.js';
import * as XLSX from 'npm:xlsx@0.18.5';

const enc = new TextEncoder();
async function hmac(key: Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

/** https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app */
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
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null; // 24 soatdan eski
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}

// ================= 📱 Android ilova: Telegram orqali kirish =================
// Ilova: appStart(nonce) → botda /start app_<nonce> → ✅ Tasdiqlash → appPoll(nonce) → token (bir marta).
// Keyingi so'rovlarda initData = "app:<token>". Bazada faqat nonce va tokenning sha256 xeshi saqlanadi.
const APP_TTL = 10 * 60_000;
const APP_NONCE = /^[0-9a-f]{32}$/;
const APP_TOKEN = /^[0-9a-f]{64}$/;
const clip = (v: unknown, n: number) => String(v ?? '').replace(/[\r\n\t<>]+/g, ' ').trim().slice(0, n);
let BOT_USER = '';
async function botUsername(token: string) {
  if (!BOT_USER && token) { const r = await tg(token, 'getMe', {}).catch(() => null); BOT_USER = r?.result?.username || ''; }
  return BOT_USER;
}
/** Auth'dan oldingi amallar (ilova hali kirmagan) */
async function appPre(body: any, token: string): Promise<Response | null> {
  const a = String(body.action || '');
  if (a === 'appConfig') {
    const [webUrl, apk, bot] = await Promise.all([getSetting<string>('miniAppUrl', ''), getSetting<any>('examApk', null), botUsername(token)]);
    return json({ ok: true, webUrl, bot, apk: apk?.url ? { code: Number(apk.code) || 0, name: String(apk.name || ''), url: String(apk.url), minCode: Number(apk.minCode) || 0, notes: String(apk.notes || '') } : null });
  }
  if (a !== 'appStart' && a !== 'appPoll') return null;
  const nonce = String(body.nonce || '');
  if (!APP_NONCE.test(nonce)) return json({ ok: false, error: 'Kirish so‘rovi noto‘g‘ri — ilovani qayta oching.' }, 400);
  const nh = await sha256Hex(nonce);
  if (a === 'appStart') {
    admin.from('crm_app_logins').delete().lt('created_at', new Date(Date.now() - 86400_000).toISOString()).then(() => {}, () => {});
    const { error } = await admin.from('crm_app_logins').insert({ nonce_hash: nh, device: clip(body.device, 80) || 'Android', app_ver: clip(body.ver, 20) || null });
    if (error) return json({ ok: false, error: 'Kirish so‘rovi saqlanmadi — qayta urinib ko‘ring.' }, 400);
    return json({ ok: true, bot: await botUsername(token) });
  }
  const { data: x } = await admin.from('crm_app_logins').select('*').eq('nonce_hash', nh).maybeSingle();
  if (!x || Date.now() - Date.parse(x.created_at) > APP_TTL) return json({ ok: false, code: 'expired', error: '⌛ Kirish vaqti tugadi — «Telegram orqali kirish» ni qayta bosing.' });
  if (x.rejected_at) return json({ ok: false, code: 'rejected', error: '❌ Kirish botda rad etildi.' });
  if (!x.confirmed_at || !x.tg_id) return json({ ok: true, wait: true });
  // Token faqat bir marta beriladi
  const { data: up } = await admin.from('crm_app_logins').update({ used_at: new Date().toISOString() }).eq('id', x.id).is('used_at', null).select('id');
  if (!up?.length) return json({ ok: false, code: 'used', error: 'Bu kirish allaqachon ishlatilgan — qayta kiring.' });
  const raw = crypto.getRandomValues(new Uint8Array(32)), tok = hex(raw);
  const { error } = await admin.from('crm_app_sessions').insert({ token_hash: await sha256Hex(tok), tg_id: x.tg_id, first_name: x.first_name, username: x.username, device: x.device, app_ver: x.app_ver });
  if (error) return json({ ok: false, code: 'db', error: 'Sessiya saqlanmadi — qayta urinib ko‘ring.' }, 500);
  return json({ ok: true, token: tok, user: { id: Number(x.tg_id), first_name: x.first_name || '', username: x.username || '' } });
}
/** "app:<token>" → foydalanuvchi (sessiya bekor qilinmagan bo'lsa) */
async function appUser(tok: string): Promise<{ id: number; first_name: string; username: string; sess: number } | null> {
  if (!APP_TOKEN.test(tok)) return null;
  const { data: s } = await admin.from('crm_app_sessions').select('id,tg_id,first_name,username,last_seen').eq('token_hash', await sha256Hex(tok)).is('revoked_at', null).maybeSingle();
  if (!s) return null;
  if (Date.now() - Date.parse(s.last_seen) > APP_TTL) admin.from('crm_app_sessions').update({ last_seen: new Date().toISOString() }).eq('id', s.id).then(() => {}, () => {});
  return { id: Number(s.tg_id), first_name: s.first_name || '', username: s.username || '', sess: Number(s.id) };
}


// ================= 📊 Kids Mock natijalari ustozlar uchun =================
// Matematika natijasi — matematika ustoziga, Ingliz tili — ingliz tili ustoziga (Edutizimdagi aktiv guruhlar bo'yicha).
// Ustoz faqat o'zi o'qitadigan fan sonini tahrirlaydi; umumiy ball va o'rinlar avtomatik qayta hisoblanadi.
async function kmResults(session: string) {
  const rules = await getSetting<any>('mockRules', { q1: 40, q2: 40, w1: 1.5, w2: 1 });
  const R = { q1: Number(rules.q1) || 40, q2: Number(rules.q2) || 40, w1: Number(rules.w1) || 1.5, w2: Number(rules.w2) || 1 };
  const [{ data: rows }, { data: regs }] = await Promise.all([
    admin.from('crm_mock_students').select('id,data').eq('data->>session', session),
    admin.from('crm_mock_registrations').select('id,full_name,room,grade,subject1,level,subject2,level2,edu_student_id,status').eq('session', session).neq('status', 'Bekor')
  ]);
  const regBy = new Map(((regs || []) as any[]).map(r => [Number(r.id), r]));
  const L = ((rows || []) as any[]).map(r => ({ id: Number(r.id), d: r.data as any, reg: regBy.get(Number((r.data as any)?.regId)) }))
    .filter(x => x.reg && ((Number(x.d.q1) || 0) + (Number(x.d.q2) || 0) > 0 || (Number(x.d.score) || 0) > 0))
    .map(x => ({ id: x.id, regId: x.reg.id, sid: x.reg.edu_student_id ? String(x.reg.edu_student_id) : '', name: x.reg.full_name || x.d.fullName, room: x.reg.room || '', grade: x.reg.grade || '',
      subject1: x.reg.subject1 || 'Matematika', level: x.reg.level || '', subject2: x.reg.subject2 || 'Ingliz tili', level2: x.reg.level2 || '',
      q1: Number(x.d.q1) || 0, q2: Number(x.d.q2) || 0, score: Number(x.d.score) || 0, edits: (x.d.edits || []).slice(-5), rank: 0, rankN: 0, roomRank: 0 }));
  const sorted = [...L].sort((a, b) => b.score - a.score);
  sorted.forEach((x, i) => { x.rank = i && sorted[i - 1].score === x.score ? sorted[i - 1].rank : i + 1; x.rankN = sorted.length; });
  for (const rn of new Set(L.map(x => x.room))) { const S = sorted.filter(x => x.room === rn); S.forEach((x, i) => { x.roomRank = i && S[i - 1].score === x.score ? S[i - 1].roomRank : i + 1; }); }
  const absentList = ((regs || []) as any[]).filter(r => r.status === 'Kelmadi').map(r => ({ name: r.full_name, sid: r.edu_student_id ? String(r.edu_student_id) : '', regId: r.id }));
  return { R, list: sorted, absent: absentList.length, absentList };
}
/** O'quvchi → fan → ustozlar (Edutizim aktiv guruhlari) */
async function kmLinks(sids: string[]) {
  const map = new Map<string, { subject: string; teacherId: string; teacher: string; group: string }[]>();
  const u = [...new Set(sids.filter(Boolean))];
  // kmTeachExclude — natija yuborilmaydigan / tahrir qila olmaydigan ustozlar (Edutizim teacher id)
  const skip = new Set(((await getSetting<string[]>('kmTeachExclude', [])) || []).map(String));
  for (let i = 0; i < u.length; i += 10) await Promise.all(u.slice(i, i + 10).map(async sid => {
    const { data } = await admin.rpc('crm_edu_links', { p_teacher: null, p_student: sid });
    map.set(sid, ((data || []) as any[]).filter(l => l.subject && l.teacher_id && !skip.has(String(l.teacher_id))).map(l => ({ subject: String(l.subject), teacherId: String(l.teacher_id), teacher: String(l.teacher_name || '').trim(), group: String(l.group_name || '') })));
  }));
  return map;
}
// 🏢 Sessiya filiali (bot: ⚙️ Sozlamalar → 🏢 Filiallar; mockSchedule[session].branch)
async function kmBranchOf(session: string): Promise<{ key: string; name: string }> {
  const [L0, sched] = [await getSetting<any[]>('kmBranches', []), (await getSetting<Record<string, any>>('mockSchedule', {})) || {}];
  const L = Array.isArray(L0) && L0.length ? L0 : [{ key: 'globus', name: 'Qarshi Globus' }];
  const b = L.find(x => x.key === sched[session]?.branch) || L[0];
  return { key: String(b.key), name: String(b.name) };
}
async function kmTitleOf(session: string) {
  const dm = session.match(/(\d{4})-(\d{2})-(\d{2})/), mo = (session.match(/\(\s*([^\s)]+)/) || [])[1] || '';
  const br = await kmBranchOf(session), date = dm ? ` · ${dm[3]}.${dm[2]}.${dm[1]}` : '';
  return { branch: br, short: `${mo ? mo + ' ' : ''}Kids Mock${date}`, full: `${mo ? mo + ' ' : ''}Kids Mock — ${br.name} natijalari${date}` };
}

// ================= 📈 Oylik statistika (ustoz: o'z fani; menejer: hammasi) =================
const r1 = (n: number) => Math.round(n * 10) / 10;
const avg = (a: number[]) => (a.length ? r1(a.reduce((x, y) => x + y, 0) / a.length) : null);
const qOf = (x: any, sub: string) => (x.subject1 === sub ? x.q1 : x.subject2 === sub ? x.q2 : null);
const keyOf = (x: any) => x.sid || 'n:' + String(x.name || '').toLowerCase().replace(/\s+/g, ' ').trim();
async function kmStatsCtx() {
  const [ss, sched] = [await getSetting<string[]>('mockSessions', []), (await getSetting<Record<string, any>>('mockSchedule', {})) || {}];
  const dt = (x: string) => String(sched[x]?.date || (x.match(/\d{4}-\d{2}-\d{2}/) || [''])[0]);
  const sorted = [...ss].sort((a, b) => dt(a).localeCompare(dt(b))).slice(-6);
  const S: any[] = [];
  for (const session of sorted) {
    const r = await kmResults(session);
    S.push({ session, date: dt(session), mon: (session.match(/\(\s*([^\s)]+)/) || [])[1] || dt(session).slice(5, 7), branch: await kmBranchOf(session), ...r });
  }
  const links = await kmLinks(S.flatMap(x => [...x.list.map((y: any) => y.sid), ...x.absentList.map((y: any) => y.sid)]));
  return { S, links };
}
async function kmStatsFor(ctx: { S: any[]; links: Map<string, any[]> }, tid: string | null, focus = '') {
  const { S, links } = ctx;
  const mineL = (sid: string) => (tid ? (links.get(sid) || []).filter(l => l.teacherId === tid) : null);
  const people = new Map<string, any>();
  S.forEach((s, si) => s.list.forEach((x: any) => {
    const ls = mineL(x.sid);
    if (ls && !ls.length) return;
    const subs = (ls ? [...new Set(ls.map(l => l.subject))] : [x.subject1, x.subject2]).filter(v => v === x.subject1 || v === x.subject2);
    if (!subs.length) return;
    const k = keyOf(x), p = people.get(k) || { name: x.name, group: '', subs: new Set<string>(), pts: S.map(() => null) };
    p.name = x.name; p.group = ls?.[0]?.group || p.group || x.room;
    subs.forEach(v => p.subs.add(v));
    p.pts[si] = { score: x.score, q: Object.fromEntries(subs.map(v => [v, qOf(x, v)])), rank: x.rank, rankN: x.rankN, id: x.id, x, subs };
    people.set(k, p);
  }));
  let fi = S.findIndex(s => s.session === focus);
  if (fi < 0) for (let i = S.length - 1; i >= 0; i--) if ([...people.values()].some(p => p.pts[i])) { fi = i; break; }
  const sessions = S.map(s => ({ session: s.session, mon: s.mon, branch: s.branch.name }));
  if (fi < 0) return { sessions, focus: null, growth: [], attention: [], mistakes: [], averages: [], subjects: [] };
  const F = S[fi];
  const pi = (() => { for (let i = fi - 1; i >= 0; i--) if (S[i].branch.key === F.branch.key) return i; return -1; })();
  // 1) O'sish
  const growth = [...people.values()].filter(p => p.pts.some((v: any, i: number) => v && i <= fi)).map(p => {
    const idx = p.pts.map((v: any, i: number) => (v && i <= fi ? i : -1)).filter((i: number) => i >= 0);
    const a = p.pts[idx[idx.length - 1]], b = idx.length > 1 ? p.pts[idx[idx.length - 2]] : null;
    return { name: p.name, group: p.group, subs: [...p.subs], series: p.pts.map((v: any) => (v ? v.score : null)),
      qs: [...p.subs].map((sub: string) => ({ sub, series: p.pts.map((v: any) => (v ? v.q[sub] ?? null : null)) })),
      last: a?.score ?? null, delta: b ? r1(a.score - b.score) : null, now: !!p.pts[fi] };
  }).sort((x, y) => (y.now ? 1 : 0) - (x.now ? 1 : 0) || (y.last ?? -1) - (x.last ?? -1));
  // 2) E'tibor kerak
  const att = new Map<string, any>();
  const addA = (name: string, group: string, why: string, score: number | null) => { const e = att.get(name) || { name, group, why: [] as string[], score }; e.why.push(why); att.set(name, e); };
  growth.filter(g => g.now && g.delta !== null && g.delta <= -5).forEach(g => addA(g.name, g.group, `▼ ${-g.delta!} ball tushdi`, g.last));
  people.forEach(p => { const v = p.pts[fi]; if (v && v.rankN >= 5 && v.rank > Math.ceil(v.rankN * 0.8)) addA(p.name, p.group, `pastki 20%: ${v.rank}/${v.rankN}-o‘rin`, v.score); });
  F.absentList.forEach((x: any) => { const ls = mineL(x.sid); if (ls && !ls.length) return; addA(x.name, ls?.[0]?.group || '', 'imtihonga kelmadi', null); });
  const attention = [...att.values()].sort((a, b) => (a.score ?? -1) - (b.score ?? -1));
  // 3) Ko'p xato qilingan savollar (skaner javoblaridan, faqat ustoz fani)
  const cur = [...people.values()].map(p => p.pts[fi]).filter(Boolean);
  const mistakes: any[] = [];
  if (cur.length) {
    const { data: subs } = await admin.from('crm_omr_submissions').select('mock_student_id,test_code,answers,created_at').in('mock_student_id', cur.map((v: any) => v.id)).order('created_at', { ascending: false }).limit(2000);
    const first = new Map<number, any>(); ((subs || []) as any[]).forEach(r => { if (!first.has(Number(r.mock_student_id))) first.set(Number(r.mock_student_id), r); });
    const codes = [...new Set([...first.values()].map(r => r.test_code))];
    const { data: ts } = codes.length ? await admin.from('crm_tests').select('code,variant,title,q1_count,num_questions,grades,answer_key,w1,w2').in('code', codes) : { data: [] as any[] };
    const T = new Map(((ts || []) as any[]).map(t => [t.code, t]));
    const agg = new Map<string, any>(), tot = new Map<string, number>();
    for (const v of cur as any[]) {
      const r = first.get(v.id), t = r && T.get(r.test_code); if (!t) continue;
      const n = Number(t.num_questions) || 80, q1c = Number(t.q1_count) || n, parts = String(t.variant || '').split('+');
      const slots = [v.subs.includes(v.x.subject1) ? 1 : 0, v.subs.includes(v.x.subject2) && q1c < n ? 2 : 0].filter(Boolean);
      for (const sl of slots) tot.set(`${t.code}|${sl}`, (tot.get(`${t.code}|${sl}`) || 0) + 1);
      // xatolar — hozirgi (rasmiy) kalit bo'yicha qayta hisoblanadi
      for (const w of gradeAnswers(String(r.answers || ''), t).wrong as any[]) {
        const q = Number(w.q), sl = q <= q1c ? 1 : 2;
        if (!slots.includes(sl)) continue;
        const k = `${t.code}|${q}`, e = agg.get(k) || { code: t.code, slot: sl, q: sl === 1 ? q : q - q1c, part: parts[sl - 1] || (sl === 1 ? v.x.subject1 : v.x.subject2),
          grades: Array.isArray(t.grades) && t.grades.length ? `${Math.min(...t.grades)}-${Math.max(...t.grades)} sinf` : '', wrong: 0, given: {} as Record<string, number>, right: w.right || '' };
        e.wrong++; const g = String(w.given || '—').replace(/[^A-E]/g, '') || '—'; e.given[g] = (e.given[g] || 0) + 1;
        agg.set(k, e);
      }
    }
    for (const e of agg.values()) {
      const total = tot.get(`${e.code}|${e.slot}`) || 0; if (total < 2) continue;
      const top = Object.entries(e.given as Record<string, number>).sort((a, b) => b[1] - a[1])[0];
      mistakes.push({ test: `${e.part}${e.grades ? ' · ' + e.grades : ''}`, q: e.q, wrong: e.wrong, total, pct: Math.round(e.wrong / total * 100), common: top?.[0] || '', right: e.right });
    }
    mistakes.sort((a, b) => b.pct - a.pct || b.wrong - a.wrong);
  }
  // 4) O'rtachalar (fan bo'yicha to'g'ri javoblar o'rtachasi)
  const subjects = [...new Set([...people.values()].flatMap(p => p.pts[fi] ? p.pts[fi].subs : []))] as string[];
  const averages: any[] = [];
  const month = F.date.slice(0, 7);
  for (const sub of subjects) {
    const mineAt = (i: number) => [...people.values()].map(p => p.pts[i]).filter((v: any) => v && v.subs.includes(sub)).map((v: any) => v.q[sub] as number);
    if (tid) {
      const byG = new Map<string, number[]>();
      people.forEach(p => { const v = p.pts[fi]; if (v && v.subs.includes(sub)) { const a = byG.get(p.group) || []; a.push(v.q[sub]); byG.set(p.group, a); } });
      byG.forEach((a, g) => averages.push({ sub, label: `👥 ${g}`, n: a.length, avg: avg(a) }));
      averages.push({ sub, label: '👩‍🏫 Mening o‘quvchilarim', n: mineAt(fi).length, avg: avg(mineAt(fi)), prev: pi >= 0 ? avg(mineAt(pi)) : null, strong: true });
    }
    const allAt = (i: number) => S[i].list.map((x: any) => qOf(x, sub)).filter((v: any) => v !== null) as number[];
    averages.push({ sub, label: `🏢 ${F.branch.name}`, n: allAt(fi).length, avg: avg(allAt(fi)), prev: pi >= 0 ? avg(allAt(pi)) : null });
    const sameMon = S.map((s, i) => (s.date.slice(0, 7) === month ? i : -1)).filter(i => i >= 0);
    if (sameMon.length > 1) {
      if (!tid) sameMon.filter(i => i !== fi).forEach(i => averages.push({ sub, label: `🏢 ${S[i].branch.name}`, n: allAt(i).length, avg: avg(allAt(i)) }));
      const all = sameMon.flatMap(allAt);
      averages.push({ sub, label: '🌐 Barcha filiallar', n: all.length, avg: avg(all) });
    }
  }
  return { sessions, focus: { session: F.session, mon: F.mon, branch: F.branch.name, idx: fi, prevIdx: pi }, subjects, growth, attention, mistakes: mistakes.slice(0, 12), averages };
}
/** Ustozga oylik qisqa xulosa (natijalar xabari oxiriga) */
function kmStatsText(st: any) {
  if (!st?.focus) return '';
  const L: string[] = [];
  for (const a of st.averages.filter((x: any) => x.strong)) L.push(`${sIco(a.sub)} ${esc(a.sub)}: o‘rtacha <b>${a.avg ?? '—'}</b>/40${a.prev != null && a.avg != null ? ` (${a.avg - a.prev >= 0 ? '▲' : '▼'} ${r1(Math.abs(a.avg - a.prev))} oldingi oyga nisbatan)` : ''}`);
  const br = st.averages.find((x: any) => x.label.startsWith('🏢'));
  if (br) L.push(`🏢 Filial o‘rtachasi (${esc(br.sub)}): ${br.avg ?? '—'}`);
  if (st.attention.length) L.push(`⚠️ E’tibor: ${st.attention.slice(0, 4).map((a: any) => `${esc(a.name)} (${esc(a.why[0])})`).join('; ')}`);
  if (st.mistakes.length) L.push(`❌ Ko‘p xato: ${st.mistakes.slice(0, 3).map((m: any) => `${esc(m.test)} ${m.q}-savol ${m.pct}%`).join('; ')}`);
  return L.length ? `\n\n📈 <b>Xulosa</b>\n${L.join('\n')}` : '';
}
const sIco = (sub: string) => (/rus/i.test(sub) ? '🇷🇺' : /ingliz/i.test(sub) ? '🇬🇧' : '📐');

const esc = (s: unknown) => String(s ?? '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]!));

async function notifyAdmin(token: string, text: string) {
  const chat = await getSecret('telegram_admin_chat_id');
  if (chat) await tg(token, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML' }).catch(() => {});
}

// Variant: 1-fan-daraja+2-fan-daraja (MAT-OSON+ENG-QIYIN); bo'lmasa faqat 1-fan bo'yicha (MAT-OSON)
const SC: Record<string, string> = { 'Rus tili': 'RUS', 'Matematika': 'MAT', 'Ingliz tili': 'ENG' };
const LC = (l?: string) => (l === 'Qiyin' ? 'QIYIN' : 'OSON');
const baseVariant = (subject1?: string, level?: string) => `${subject1 === 'Rus tili' ? 'RUS' : 'MAT'}-${LC(level)}`;
const variantOf = (subject1?: string, level?: string, subject2?: string, level2?: string) =>
  `${baseVariant(subject1, level)}+${SC[subject2 || ''] || 'ENG'}-${LC(level2)}`;
const SUBJECT2 = ['Ingliz tili', 'Rus tili', 'Matematika'];
const REG_COLS = 'id,full_name,grade,phone,session,room,status,created_at,subject1,level,subject2,level2,teacher';

type Room = { name: string; capacity: number };
async function pickRoom(session: string): Promise<string> {
  const rooms = await getSetting<Room[]>('mockRooms', [
    { name: '1-xona', capacity: 30 }, { name: '2-xona', capacity: 30 },
    { name: '3-xona', capacity: 30 }, { name: '4-xona', capacity: 30 }
  ]);
  const { data } = await admin.from('crm_mock_registrations').select('room').eq('session', session).neq('status', 'Bekor');
  const counts: Record<string, number> = {};
  (data || []).forEach(r => { counts[r.room as string] = (counts[r.room as string] || 0) + 1; });
  const free = rooms.find(r => (counts[r.name] || 0) < (Number(r.capacity) || 30));
  return free ? free.name : 'Navbatda';
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST kerak' }, 405);
  const body = await req.json().catch(() => ({}));
  const token = await getSecret('telegram_bot_token');
  const pre = await appPre(body, token).catch(e => { console.error('miniapp app', e); return json({ ok: false, error: 'Server xatosi' }, 500); });
  if (pre) return pre;
  const initData = String(body.initData || '');
  const inApp = initData.startsWith('app:');
  const user: any = inApp ? await appUser(initData.slice(4)) : await verifyInitData(initData, token);
  if (!user?.id) return json({ ok: false, code: inApp ? 'session' : 'auth', error: inApp ? 'Sessiya tugagan — ilovaga qaytadan kiring.' : 'Ilovani Telegram bot ichidan oching' }, 401);
  if (body.action === 'appLogout') {
    if (inApp) await admin.from('crm_app_sessions').update({ revoked_at: new Date().toISOString() }).eq('id', user.sess);
    return json({ ok: true });
  }
  const chatId = Number(user.id);
  const getProctor = async () => {
    const { data } = await admin.from('crm_proctors').select('*').eq('tg_user_id', chatId).eq('active', true).maybeSingle();
    return data;
  };

  try {
    switch (body.action) {
      // ---------- boshlang'ich ma'lumotlar ----------
      case 'init': {
        const [sessions, tests, keys, schools, regs] = await Promise.all([
          getSetting<string[]>('mockSessions', ['2026-11 (Noyabr Mock)']),
          admin.from('crm_tests').select('code,title,kind,num_questions,num_options,q1_count,w1,w2,variant,session,grades').eq('active', true).order('created_at', { ascending: false }).limit(120),
          admin.from('crm_tests').select('code,title,kind,num_questions').eq('answers_published', true).order('created_at', { ascending: false }).limit(30),
          admin.from('crm_schools').select('id,data').order('id'),
          admin.from('crm_mock_registrations').select(REG_COLS).eq('chat_id', chatId).order('created_at', { ascending: false }).limit(20)
        ]);
        const all = tests.data || [];
        const [proctor, teacherRow, staffRow] = await Promise.all([getProctor(), admin.from('crm_exam_teachers').select('status').eq('tg_id', chatId).maybeSingle(),
          admin.from('crm_edu_bot_users').select('role,employee_id').eq('tg_id', chatId).maybeSingle()]);
        // Markaz botida tasdiqlangan ustoz ham (birinchi ochilishda imtihon botida avtomatik ulanadi)
        const staffTeacher = !teacherRow.data && !!staffRow.data?.employee_id && !['pending', 'blocked', 'finance', 'media'].includes(staffRow.data.role);
        // Menejerlar (bot adminlari, Markaz botidagi top/senior/director) ham Kids Mock'ga ro'yxatga oladi
        const owners = (await getSetting<any[]>('botAdmins', [])) || [];
        const manager = ['top', 'senior', 'director'].includes(String(staffRow.data?.role || '')) || owners.map(Number).includes(chatId);
        return json({
          ok: true,
          user: { id: user.id, first_name: user.first_name, username: user.username },
          sessions,
          tests: all.filter(t => !t.variant && t.kind !== 'school'),
          teacher: teacherRow.data?.status === 'active' || staffTeacher || manager,
          proctor: proctor ? { id: proctor.id, name: proctor.full_name, role: proctor.role, school: proctor.school_id } : null,
          mockTests: all.filter(t => t.variant).map(t => ({ code: t.code, variant: t.variant, session: t.session, num_questions: t.num_questions, num_options: t.num_options })),
          keys: keys.data || [],
          schools: (schools.data || []).map(s => ({ id: s.id, name: (s.data as any)?.name || s.id })),
          registrations: regs.data || []
        });
      }

      // ---------- sinflar ----------
      case 'classes': {
        const { data } = await admin.from('crm_classes').select('name').eq('school_id', String(body.school || ''));
        const names = (data || []).map(c => c.name as string).sort((a, b) => a.localeCompare(b, 'uz', { numeric: true }));
        return json({ ok: true, classes: names });
      }

      // ---------- javoblar kaliti (faqat e'lon qilingan) ----------
      case 'key': {
        const { data: t } = await admin.from('crm_tests').select('code,title,num_questions,q1_count,w1,w2,answer_key')
          .eq('code', String(body.code || '')).eq('answers_published', true).maybeSingle();
        if (!t) return json({ ok: false, error: 'Bu test javoblari hali e’lon qilinmagan' });
        return json({ ok: true, test: t });
      }

      // ---------- Kids Mock: ustoz bo'limi (imtihon botining ichki API'si orqali) ----------
      case 'tHome':
      case 'tSet':
      case 'tSecond':
      case 'tAsk':
      case 'tAskAll':
      case 'tBulk':
      case 'tMgr':
      case 'tMgrExit':
      case 'tParent': {
        const op = ({ tHome: 'home', tSet: 'set', tSecond: 'second', tAsk: 'ask', tAskAll: 'askAll', tBulk: 'bulk', tMgr: 'mgr', tMgrExit: 'mgrExit', tParent: 'parent' } as Record<string, string>)[body.action];
        const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/telegram-bot`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': await getSecret('cron_secret') },
          body: JSON.stringify({ internal: 'km', op, tgId: chatId, sid: body.sid, code: body.code, L: body.L, g: body.g, regId: body.regId, tid: body.tid, phone: body.phone })
        });
        const out = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
        if (out?.error === 'not_teacher') return json({ ok: false, notTeacher: true, error: 'Avval botdagi “👩‍🏫 Ustozlar” bo‘limida Edutizim raqamingiz bilan ulaning.' });
        return json(out);
      }

      // ---------- Kids Mock ro'yxatdan o'tish (ota-onalar uchun yopilgan: ro'yxatni Kids ustozi qiladi) ----------
      case 'register': {
        if (body.action === 'register') return json({ ok: false, error: 'Ro‘yxatga olishni endi farzandingizning Kids guruhi ustozi qiladi.' });
        const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
        const grade = String(body.grade || '').trim().slice(0, 30);
        const digits = String(body.phone || '').replace(/\D/g, '');
        const sessions = await getSetting<string[]>('mockSessions', ['2026-11 (Noyabr Mock)']);
        const session = sessions.includes(body.session) ? String(body.session) : (sessions[0] || '');
        if (name.length < 3) return json({ ok: false, error: 'Ism-familiyani to‘liq yozing' });
        if (!grade) return json({ ok: false, error: 'Sinfni tanlang' });
        if (digits.length < 9) return json({ ok: false, error: 'Telefon raqamini to‘g‘ri kiriting' });
        const subject1 = body.subject1 === 'Rus tili' ? 'Rus tili' : body.subject1 === 'Matematika' ? 'Matematika' : '';
        const level = body.level === 'Qiyin' ? 'Qiyin' : body.level === 'Oson' ? 'Oson' : '';
        if (!subject1) return json({ ok: false, error: '1-fanni tanlang (Matematika yoki Rus tili)' });
        if (!level) return json({ ok: false, error: 'Darajani tanlang (Oson yoki Qiyin)' });
        const subject2 = SUBJECT2.includes(body.subject2) ? String(body.subject2) : '';
        if (!subject2) return json({ ok: false, error: '2-fanni tanlang' });
        if (subject2 === subject1) return json({ ok: false, error: '2-fan 1-fandan farqli bo‘lsin' });
        const level2 = body.level2 === 'Qiyin' ? 'Qiyin' : body.level2 === 'Oson' ? 'Oson' : '';
        if (!level2) return json({ ok: false, error: '2-fan darajasini tanlang (Oson yoki Qiyin)' });
        const teacher = String(body.teacher || '').trim().replace(/\s+/g, ' ').slice(0, 80) || null;
        const phone = '+998' + digits.slice(-9);
        const { data: dup } = await admin.from('crm_mock_registrations').select('id,room,session').eq('session', session).eq('phone', phone).ilike('full_name', name).maybeSingle();
        if (dup) return json({ ok: true, duplicate: true, registration: dup });
        const room = await pickRoom(session);
        const { data: reg, error } = await admin.from('crm_mock_registrations').insert({
          chat_id: chatId, tg_username: user.username || null, full_name: name, grade, phone, session, room, subject1, level, subject2, level2, teacher
        }).select(REG_COLS).single();
        if (error) throw error;
        await notifyAdmin(token, `🧒 Yangi Kids Mock arizasi (Mini App): <b>${esc(name)}</b> · ${esc(grade)} · ${esc(subject1)} (${esc(level)}) + ${esc(subject2)} (${esc(level2)})${teacher ? ` · 👩‍🏫 ${esc(teacher)}` : ''} · ${esc(phone)} · ${esc(room)}`);
        return json({ ok: true, registration: reg });
      }

      case 'mine': {
        const { data } = await admin.from('crm_mock_registrations').select(REG_COLS).eq('chat_id', chatId).order('created_at', { ascending: false }).limit(20);
        return json({ ok: true, registrations: data || [] });
      }

      // ---------- varaq natijasi (javoblar telefonda o'qilgan, baholash shu yerda) ----------
      case 'check': {
        // Kids Mock: ariza bo'yicha variant testi (faqat o'z arizasi)
        let reg: any = null;
        let test: any = null;
        if (body.regId) {
          const { data: r } = await admin.from('crm_mock_registrations').select('*').eq('id', Number(body.regId)).eq('chat_id', chatId).maybeSingle();
          if (!r) return json({ ok: false, error: 'Ariza topilmadi' });
          reg = r;
          const { data: ts } = await admin.from('crm_tests').select('*').eq('active', true).in('variant', [variantOf(r.subject1, r.level, r.subject2, r.level2), baseVariant(r.subject1, r.level)]).order('created_at', { ascending: false });
          // Aniq variant (2-fan bilan) ustun, bo'lmasa 1-fan+daraja varianti; sinf kategoriyasi (2-3 / 4-6) mos test ustun
          test = pickKmTest(ts || [], variantOf(r.subject1, r.level, r.subject2, r.level2), r);
          if (!test) return json({ ok: false, error: `${r.subject1 || 'Matematika'} · ${r.level || 'Oson'} + ${r.subject2 || 'Ingliz tili'} (${r.level2 || 'Oson'}) varianti uchun faol test hali kiritilmagan` });
          body.name = r.full_name;
        } else {
          const { data: t } = await admin.from('crm_tests').select('*').eq('code', String(body.code || '')).eq('active', true).maybeSingle();
          if (t?.kind === 'school') return json({ ok: false, error: 'Maktab testlari faqat nazoratchilar bo‘limida' }, 403);
          test = t;
        }
        if (!test) return json({ ok: false, error: 'Test topilmadi yoki yopilgan' });
        const answers = String(body.answers || '').toUpperCase().replace(/[^A-E*\-]/g, '').slice(0, test.num_questions);
        if (answers.length !== test.num_questions) return json({ ok: false, error: 'Varaq to‘liq o‘qilmadi' });
        const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
        if (name.length < 3) return json({ ok: false, error: 'Ism-familiyani yozing' });
        const g = gradeAnswers(answers, test);
        const q1 = Number(test.q1_count) ? g.q1 : g.correct;
        const q2 = Number(test.q1_count) ? g.q2 : 0;

        let rec: any = null;
        let schoolName = '';
        if (test.kind === 'school') {
          const school = String(body.school || '');
          const cls = String(body.cls || '');
          const { data: c } = await admin.from('crm_classes').select('name').eq('school_id', school).eq('name', cls).maybeSingle();
          if (!c) return json({ ok: false, error: 'Maktab va sinfni tanlang' });
          const { data: sc } = await admin.from('crm_schools').select('data').eq('id', school).maybeSingle();
          schoolName = (sc?.data as any)?.name || school;
          const { data: r, error } = await admin.rpc('crm_bot_record_result', {
            p_school: school, p_class: cls, p_name: name, p_q1: q1, p_q2: q2, p_score: g.score, p_test: test.code
          });
          if (error) throw error;
          rec = (r as any[])?.[0] || null;
        }
        const { data: sub } = await admin.from('crm_omr_submissions').insert({
          test_code: test.code, source: 'miniapp', chat_id: chatId, student_name: name, answers,
          correct: g.correct, q1_correct: g.q1, q2_correct: g.q2, score: g.score,
          school_id: body.school || null, class_name: body.cls || null, student_id: rec?.student_id || null,
          details: { wrong: g.wrong }
        }).select('id').single();
        if (sub && test.kind === 'mock') {
          const mockId = reg ? 700000000 + Number(reg.id) : 900000000 + Number(sub.id);
          await admin.from('crm_mock_students').upsert({ id: mockId, data: {
            id: mockId, fullName: name, room: reg?.room || 'Mini App', session: test.session || reg?.session || '', q1, q2, score: g.score,
            source: 'miniapp-omr', testCode: test.code,
            ...(reg ? { regId: reg.id, subject1: reg.subject1 || 'Matematika', level: reg.level || 'Oson', subject2: reg.subject2 || 'Ingliz tili', level2: reg.level2 || 'Oson', teacher: reg.teacher || '', phone: reg.phone } : {})
          } });
          await admin.from('crm_omr_submissions').update({ mock_student_id: mockId }).eq('id', sub.id);
        }
        await notifyAdmin(token, `📸 Mini App OMR: <b>${esc(name)}</b>${body.cls ? ` (${esc(schoolName)}, ${esc(body.cls)})` : ''} · ${esc(test.code)} · ${g.correct}/${g.total} · ${g.score} ball${rec && !rec.matched ? ' · 🆕 yangi o‘quvchi' : ''}`);
        // Kalit e'lon qilinmagan bo'lsa, to'g'ri javoblarni ko'rsatmaymiz — faqat qaysi savollar xato
        const showKey = !!test.answers_published;
        return json({
          ok: true,
          result: {
            total: g.total, correct: g.correct, q1: g.q1, q2: g.q2, score: g.score,
            q1Count: Number(test.q1_count) || 0, w1: Number(test.w1), w2: Number(test.w2),
            title: test.title, subject1: reg?.subject1 || null, subject2: reg?.subject2 || null, level2: reg?.level2 || null,
            wrong: g.wrong.map(w => ({ q: w.q, given: w.given, right: showKey ? w.right : null })),
            crm: rec ? { matched: rec.matched, fullName: rec.full_name, school: schoolName, cls: body.cls } : null
          }
        });
      }




      // ---------- 📊 Ustoz: o'quvchilarim natijalari (faqat o'z fanini tahrirlaydi) ----------
      case 'rList':
      case 'rStats':
      case 'rSave': {
        const [tRow, sRow] = await Promise.all([admin.from('crm_exam_teachers').select('edu_teacher_id,full_name,status').eq('tg_id', chatId).maybeSingle(),
          admin.from('crm_edu_bot_users').select('role,employee_id,full_name').eq('tg_id', chatId).maybeSingle()]);
        const owners = (await getSetting<any[]>('botAdmins', [])) || [];
        const mgr = ['top', 'senior', 'director'].includes(String(sRow.data?.role || '')) || owners.map(Number).includes(chatId);
        const tid = tRow.data?.status === 'active' && tRow.data.edu_teacher_id ? String(tRow.data.edu_teacher_id)
          : sRow.data?.employee_id && !['pending', 'blocked'].includes(String(sRow.data.role)) ? String(sRow.data.employee_id) : '';
        const who = String(tRow.data?.full_name || sRow.data?.full_name || user.first_name || 'Ustoz');
        if (!tid && !mgr) return json({ ok: false, error: 'Natijalar Edutizimdagi ustozlar uchun — botdagi “👩‍🏫 Ustozlar” bo‘limida raqamingiz bilan ulaning.' });
        if (body.action === 'rStats') {
          const ctx = await kmStatsCtx();
          return json({ ok: true, who, mgr, ...(await kmStatsFor(ctx, mgr ? null : tid, String(body.session || ''))) });
        }
        const sessions = await getSetting<string[]>('mockSessions', []);
        const session = sessions.includes(String(body.session)) ? String(body.session) : (sessions[0] || '');
        const { R, list, absent } = await kmResults(session);
        const links = tid && !mgr ? await kmLinks(list.map(x => x.sid)) : new Map();
        const canOf = (x: any): number[] => {
          if (mgr) return [1, 2];
          const subs = new Set((links.get(x.sid) || []).filter((l: any) => l.teacherId === tid).map((l: any) => l.subject));
          return [subs.has(x.subject1) ? 1 : 0, subs.has(x.subject2) ? 2 : 0].filter(Boolean);
        };
        const mine = list.map(x => ({ ...x, can: canOf(x) })).filter(x => x.can.length);
        if (body.action === 'rSave') {
          const id = Number(body.id), slot = Number(body.slot), q = Math.round(Number(body.q));
          const x = mine.find(m => m.id === id);
          if (!x) return json({ ok: false, error: 'Bu o‘quvchi sizning ro‘yxatingizda emas' }, 403);
          if (!x.can.includes(slot)) return json({ ok: false, error: '⛔ Faqat o‘zingiz o‘qitadigan fan natijasini o‘zgartira olasiz' }, 403);
          const max = slot === 1 ? R.q1 : R.q2;
          if (!Number.isFinite(q) || q < 0 || q > max) return json({ ok: false, error: `To‘g‘ri javoblar soni 0–${max} oralig‘ida bo‘lsin` });
          const { data: cur } = await admin.from('crm_mock_students').select('data').eq('id', id).maybeSingle();
          const d: any = cur?.data || {};
          const key = slot === 1 ? 'q1' : 'q2', from = Number(d[key]) || 0;
          if (from === q) return json({ ok: true, unchanged: true });
          const q1 = slot === 1 ? q : Number(d.q1) || 0, q2 = slot === 2 ? q : Number(d.q2) || 0;
          const score = Math.round((q1 * R.w1 + q2 * R.w2) * 10) / 10;
          const edits = [...(Array.isArray(d.edits) ? d.edits : []), { by: who, tg: chatId, subject: slot === 1 ? x.subject1 : x.subject2, from, to: q, at: new Date().toISOString() }].slice(-30);
          const { error } = await admin.from('crm_mock_students').update({ data: { ...d, q1, q2, score, edits, resultSentAt: null, editedBy: who, editedAt: new Date().toISOString() } }).eq('id', id);
          if (error) return json({ ok: false, error: error.message });
          return json({ ok: true, q1, q2, score });
        }
        return json({ ok: true, session, title: (await kmTitleOf(session)).full, who, mgr, rules: R, absent, list: mine.map(({ sid, ...x }) => x) });
      }

      // ================= 🧒 KIDS MOCK NATIJALARINI YUBORISH (ustoz / nazoratchi) =================
      case 'mList':
      case 'mSend':
      case 'mTest':
      case 'mScan':
      case 'mSave':
      case 'mExcel':
      case 'mAttend':
      case 'mTeach': {
        const p = await getProctor();
        if (!p) return json({ ok: false, error: 'Bu bo‘lim ustoz va nazoratchilar uchun. Botda “👮 Nazorat” orqali raqamingizni tasdiqlang.' }, 403);
        const session = String(body.session || '');
        const room = String(body.room || '');
        // ✅ Davomat: imtihon kuni keldi / kelmadi (CRM'dagi status maydoni)
        if (body.action === 'mAttend') {
          const ids = (Array.isArray(body.regIds) ? body.regIds : []).map(Number).filter((x: number) => Number.isFinite(x) && x > 0).slice(0, 200);
          const v = String(body.v || '');
          const status = v === 'y' ? 'Keldi' : v === 'n' ? 'Kelmadi' : 'Tasdiqlandi';
          if (!session || !ids.length) return json({ ok: false, error: 'O‘quvchi tanlanmagan' });
          const { data: upd, error } = await admin.from('crm_mock_registrations').update({ status }).in('id', ids).eq('session', session).neq('status', 'Bekor').select('id');
          if (error) return json({ ok: false, error: error.message });
          // 📋 Xona to'liq belgilansa — kmAttendChats (bo'lmasa admin) ga hisobot
          try {
            const { data: ch } = await admin.from('crm_mock_registrations').select('id,room').in('id', ids);
            const { data: all0 } = await admin.from('crm_mock_registrations').select('full_name,room,status,confirm').eq('session', session).not('status', 'in', '("Bekor","Daraja kutilmoqda")');
            const exp = ((all0 || []) as any[]).filter(r => r.confirm !== 'Bora olmayman' && r.room && r.room !== 'Navbatda');
            const done = (rn: string) => exp.filter(r => r.room === rn).every(r => r.status === 'Keldi' || r.status === 'Kelmadi');
            const rooms = [...new Set(((ch || []) as any[]).map(r => r.room).filter(Boolean))].filter(done);
            if (rooms.length) {
              const cnt = (L: any[]) => ({ y: L.filter(r => r.status === 'Keldi').length, n: L.filter(r => r.status === 'Kelmadi').length, t: L.length });
              const allRooms = [...new Set(exp.map(r => r.room))].sort();
              const T = cnt(exp), left = T.t - T.y - T.n;
              let text = rooms.map(rn => { const c = cnt(exp.filter(r => r.room === rn)); return `📋 <b>Kids Mock davomati · ${esc(rn)} tayyor</b> (👮 ${esc(p.full_name)})\n✅ Keldi <b>${c.y}</b> · ❌ Kelmadi <b>${c.n}</b> / ${c.t}`; }).join('\n\n');
              text += `\n\nJami: ✅ <b>${T.y}</b> · ❌ ${T.n} · ⏳ ${left} belgilanmagan (${T.t} dan)\n` +
                allRooms.map(rn => { const c = cnt(exp.filter(r => r.room === rn)); return done(rn) ? `${esc(rn)} ✅${c.y} ❌${c.n}` : `${esc(rn)} ⏳ ${c.t - c.y - c.n}/${c.t}`; }).join(' · ');
              if (!left) {
                const no = exp.filter(r => r.status === 'Kelmadi');
                text += `\n\n🏁 <b>Davomat yakunlandi:</b> ${T.y} ta keldi, ${T.n} ta kelmadi.` + (no.length ? '\n' + no.map((r, i) => `${i + 1}. ${esc(r.full_name)} · ${esc(r.room)}`).join('\n') : '');
              }
              const chats = await getSetting<(string | number)[]>('kmAttendChats', []);
              if (chats.length) for (const c of chats) await tg(token, 'sendMessage', { chat_id: c, text, parse_mode: 'HTML' }).catch(() => {});
              else await notifyAdmin(token, text);
            }
          } catch (_e) { /* hisobot ixtiyoriy */ }
          return json({ ok: true, n: (upd || []).length, status });
        }
        const rules = await getSetting<any>('mockRules', { q1: 40, q2: 40, w1: 1.5, w2: 1 });
        const [{ data: rows }, { data: sregs }] = await Promise.all([
          admin.from('crm_mock_students').select('id,data'),
          admin.from('crm_mock_registrations').select('id,full_name,room,session,phone,subject1,level,subject2,level2,teacher,status').eq('session', session).neq('status', 'Bekor')
        ]);
        const all = (rows || []).map(r => ({ id: Number(r.id), ...(r.data as any) })).filter(m => !session || (m.session || '') === session);
        // Arizasi bor, lekin natijasi hali kiritilmaganlar ham ro'yxatda (qo'lda kiritish uchun)
        const haveReg = new Set(all.map(m => Number(m.regId)).filter(Boolean));
        for (const g of sregs || []) if (!haveReg.has(Number(g.id))) all.push({ id: 700000000 + Number(g.id), fullName: g.full_name, room: g.room, session: g.session, phone: g.phone, regId: g.id, subject1: g.subject1, level: g.level, subject2: g.subject2, level2: g.level2, teacher: g.teacher, q1: 0, q2: 0, score: 0, _new: true });
        const regIds = [...new Set(all.map(m => Number(m.regId)).filter(Boolean))];
        const { data: regs } = regIds.length ? await admin.from('crm_mock_registrations').select('id,chat_id,full_name,status,subject1,level,subject2,level2,grade,teacher,phone,room').in('id', regIds) : { data: [] as any[] };
        const regBy = new Map((regs || []).map((r: any) => [Number(r.id), r]));
        // Xona va ism — arizadan (eski natija yozuvidagi xona eskirgan bo'lishi mumkin)
        for (const m of all) { const r = regBy.get(Number(m.regId)); if (r) { if (r.room) m.room = r.room; if (r.full_name) m.fullName = r.full_name; } }
        const hasScore = (m: any) => (Number(m.q1) || 0) + (Number(m.q2) || 0) > 0 || (Number(m.score) || 0) > 0;
        // O'rinlar: sessiya va xona bo'yicha (bir xil ball — bir xil o'rin)
        const rankIn = (list: any[]) => { const sorted = [...list].filter(hasScore).sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0)); const map = new Map<number, number>(); sorted.forEach((m, i) => map.set(m.id, i && Number(sorted[i - 1].score) === Number(m.score) ? map.get(sorted[i - 1].id)! : i + 1)); return { map, n: sorted.length }; };
        const sessRank = rankIn(all);
        const roomRanks = new Map<string, { map: Map<number, number>; n: number }>();
        [...new Set(all.map(m => m.room || ''))].forEach(rn => roomRanks.set(rn, rankIn(all.filter(m => (m.room || '') === rn))));
        const list = all.filter(m => !room || (m.room || '') === room).map(m => {
          const reg = regBy.get(Number(m.regId));
          return { id: m.id, name: m.fullName, room: m.room || '', q1: Number(m.q1) || 0, q2: Number(m.q2) || 0, score: Number(m.score) || 0,
            subject1: m.subject1 || reg?.subject1 || 'Matematika', level: m.level || reg?.level || '', subject2: m.subject2 || reg?.subject2 || 'Ingliz tili', level2: m.level2 || reg?.level2 || '',
            grade: m.grade || reg?.grade || '', teacher: m.teacher || reg?.teacher || '', phone: m.phone || reg?.phone || '',
            regId: m.regId || null, chat: reg?.chat_id || null, cancelled: reg?.status === 'Bekor', att: reg?.status === 'Keldi' ? 'y' : reg?.status === 'Kelmadi' ? 'n' : null, hasScore: hasScore(m), sentAt: m.resultSentAt || null, src: m.source || '', by: m.enteredBy || '',
            rank: sessRank.map.get(m.id) || null, rankN: sessRank.n, roomRank: roomRanks.get(m.room || '')?.map.get(m.id) || null, roomN: roomRanks.get(m.room || '')?.n || 0 };
        }).sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)));
        const maxScore = Math.round(((Number(rules.q1) || 40) * (Number(rules.w1) || 1.5) + (Number(rules.q2) || 40) * (Number(rules.w2) || 1)) * 10) / 10;
        const medal = (r: number | null) => (r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : '🏅');
        const sIcon = (sub: string) => (/rus/i.test(sub) ? '🇷🇺' : /ingliz/i.test(sub) ? '🇬🇧' : '📐');
        const textOf = (x: any) =>
          `🧒 <b>Kids Mock natijasi</b>\n\n👤 <b>${esc(x.name)}</b>${x.regId ? ` · KM-${x.regId}` : ''}\n🗓 ${esc(session || '')}${x.room ? ` · 🚪 ${esc(x.room)}` : ''}\n\n` +
          `${sIcon(x.subject1)} ${esc(x.subject1)}${x.level ? ` (${esc(x.level)})` : ''}: <b>${x.q1}</b> / ${Number(rules.q1) || 40}\n` +
          `${sIcon(x.subject2)} ${esc(x.subject2)}${x.level2 ? ` (${esc(x.level2)})` : ''}: <b>${x.q2}</b> / ${Number(rules.q2) || 40}\n\n` +
          `🏆 Umumiy ball: <b>${x.score}</b> / ${maxScore}\n` +
          (x.rank ? `${medal(x.rank)} Imtihonda: <b>${x.rank}-o‘rin</b> (${x.rankN} ta ishtirokchi)${x.roomRank ? `\n🚪 Xonada: ${x.roomRank}-o‘rin (${x.roomN} ta)` : ''}\n` : '') +
          `\n${x.rank && x.rank <= 3 ? '🎉 Tabriklaymiz! Farzandingiz eng yaxshi natija ko‘rsatganlar qatorida!' : '👏 Ishtirokingiz uchun rahmat! Keyingi imtihonda yanada yuqori natija tilaymiz.'}\n\n<i>Registan LC — you belong here! 🧡</i>\nSavollar bo‘lsa: /aloqa`;
        // 📸 Titul skaneri: o'quvchining arizasidagi fanlar va darajalar bo'yicha test tanlanadi
        if (body.action === 'mTest' || body.action === 'mScan') {
          const id = Number(body.id);
          const m = all.find(x => x.id === id);
          if (!m) return json({ ok: false, error: 'O‘quvchi topilmadi' }, 404);
          const { data: reg } = m.regId ? await admin.from('crm_mock_registrations').select('*').eq('id', Number(m.regId)).maybeSingle() : { data: null };
          if (!reg) return json({ ok: false, error: 'O‘quvchining arizasi topilmadi — natijani ✍️ qo‘lda kiriting' });
          const exact = variantOf(reg.subject1, reg.level, reg.subject2, reg.level2);
          const { data: ts } = await admin.from('crm_tests').select('*').eq('active', true).in('variant', [exact, baseVariant(reg.subject1, reg.level)]).order('created_at', { ascending: false });
          const test: any = pickKmTest(ts || [], exact, reg);
          const who = `${reg.subject1 || 'Matematika'} (${reg.level || 'Oson'}) + ${reg.subject2 || 'Ingliz tili'} (${reg.level2 || 'Oson'})`;
          if (!test) return json({ ok: false, error: `${who} uchun faol test (javob kaliti) hali kiritilmagan` });
          if (body.action === 'mTest') return json({ ok: true, test: { num_questions: test.num_questions, num_options: test.num_options || 4, title: test.title, variant: test.variant }, who });
          const answers = String(body.answers || '').toUpperCase().replace(/[^A-E*\-]/g, '').slice(0, test.num_questions);
          if (answers.length !== Number(test.num_questions)) return json({ ok: false, error: 'Varaq to‘liq o‘qilmadi' });
          const g = gradeAnswers(answers, test);
          const q1 = Number(test.q1_count) ? g.q1 : g.correct, q2 = Number(test.q1_count) ? g.q2 : 0;
          const { data: cur } = await admin.from('crm_mock_students').select('data').eq('id', id).maybeSingle();
          const prev: any = cur?.data || {};
          const changed = Number(prev.q1) !== q1 || Number(prev.q2) !== q2;
          const { _new, ...base } = m as any;
          const dataNew = { ...base, ...prev, room: m.room, fullName: m.fullName, id, q1, q2, score: g.score, source: 'miniapp-scan', testCode: test.code, enteredBy: p.full_name, enteredAt: new Date().toISOString(),
            subject1: reg.subject1 || 'Matematika', level: reg.level || 'Oson', subject2: reg.subject2 || 'Ingliz tili', level2: reg.level2 || 'Oson', ...(changed ? { resultSentAt: null } : {}) };
          const { error } = await admin.from('crm_mock_students').upsert({ id, data: dataNew });
          if (error) return json({ ok: false, error: error.message });
          await admin.from('crm_omr_submissions').insert({ test_code: test.code, source: 'miniapp-proctor-km', chat_id: chatId, student_name: reg.full_name, answers,
            correct: g.correct, q1_correct: g.q1, q2_correct: g.q2, score: g.score, proctor_id: p.id, mock_student_id: id, details: { wrong: g.wrong, regId: reg.id } });
          return json({ ok: true, who, q1, q2, score: g.score, correct: g.correct, total: g.total, changed,
            wrong: g.wrong.map(w => ({ q: w.q, given: w.given, right: w.right })) });
        }
        if (body.action === 'mSave') {
          const id = Number(body.id);
          const m = all.find(x => x.id === id);
          if (!m) return json({ ok: false, error: 'O‘quvchi topilmadi' }, 404);
          const max1 = Number(rules.q1) || 40, max2 = Number(rules.q2) || 40;
          const q1 = Math.round(Number(body.q1)), q2 = Math.round(Number(body.q2));
          if (!Number.isFinite(q1) || !Number.isFinite(q2) || q1 < 0 || q2 < 0 || q1 > max1 || q2 > max2) return json({ ok: false, error: `To‘g‘ri javoblar: 1-fan 0–${max1}, 2-fan 0–${max2}` });
          const score = Math.round((q1 * (Number(rules.w1) || 1.5) + q2 * (Number(rules.w2) || 1)) * 10) / 10;
          const { data: cur } = await admin.from('crm_mock_students').select('data').eq('id', id).maybeSingle();
          const prev: any = cur?.data || {};
          const changed = Number(prev.q1) !== q1 || Number(prev.q2) !== q2;
          const { _new, ...base } = m as any;
          const dataNew = { ...base, ...prev, room: m.room, fullName: m.fullName, id, q1, q2, score, source: prev.source || 'miniapp-manual', enteredBy: p.full_name, enteredAt: new Date().toISOString(), ...(changed ? { resultSentAt: null } : {}) };
          const { error } = await admin.from('crm_mock_students').upsert({ id, data: dataNew });
          if (error) return json({ ok: false, error: error.message });
          return json({ ok: true, q1, q2, score, changed });
        }
        // 📥 Tayyor natijalar — Excel fayl so'ragan odamning bot chatiga

        // 👩‍🏫 Natijalarni fan ustozlariga yuborish: matematika → matematika ustozi, ingliz tili → ingliz tili ustozi
        if (body.action === 'mTeach') {
          const { R, list } = await kmResults(session);
          const links = await kmLinks(list.map(x => x.sid));
          const T = new Map<string, { name: string; subj: Set<string>; items: string[] }>();
          for (const x of list) for (const [slot, sub, q, max] of [[1, x.subject1, x.q1, R.q1], [2, x.subject2, x.q2, R.q2]] as [number, string, number, number][]) {
            const ts = (links.get(x.sid) || []).filter(l => l.subject === sub);
            for (const l of new Map(ts.map(t => [t.teacherId, t])).values()) {
              const e = T.get(l.teacherId) || { name: l.teacher, subj: new Set<string>(), items: [] };
              e.subj.add(sub); e.items.push(`<b>${esc(x.name)}</b> · 🚪 ${esc(x.room)}\n    ${sIco(sub)} ${esc(sub)}: <b>${q}</b>/${max} · 🏆 jami ${x.score} · ${x.rank}-o‘rin`);
              T.set(l.teacherId, e); void slot;
            }
          }
          const ids = [...T.keys()];
          const [{ data: ex }, { data: st }] = await Promise.all([
            ids.length ? admin.from('crm_exam_teachers').select('chat_id,edu_teacher_id').in('edu_teacher_id', ids).eq('status', 'active') : { data: [] as any[] },
            ids.length ? admin.from('crm_edu_bot_users').select('tg_id,employee_id').in('employee_id', ids) : { data: [] as any[] }]);
          const app = await getSetting<string>('miniAppUrl', '');
          const tt = await kmTitleOf(session);
          const ctx = body.dry ? null : await kmStatsCtx();
          let sent = 0; const miss: string[] = [];
          if (body.dry) return json({ ok: true, dry: true, teachers: ids.length, list: ids.map(i => ({ name: T.get(i)!.name, n: T.get(i)!.items.length, inBot: ((ex || []) as any[]).some(r => r.edu_teacher_id === i) || ((st || []) as any[]).some(r => r.employee_id === i) })) });
          for (const id of ids) {
            const e = T.get(id)!;
            const sum = ctx ? kmStatsText(await kmStatsFor(ctx, id, session).catch(() => null)) : '';
            const chats = [...new Set([...((ex || []) as any[]).filter(r => r.edu_teacher_id === id).map(r => Number(r.chat_id)), ...((st || []) as any[]).filter(r => r.employee_id === id).map(r => Number(r.tg_id))])].filter(Boolean);
            let ok = false;
            for (const c of chats) {
              for (let i = 0; i < e.items.length; i += 30) {
                const head = i ? '' : `📊 <b>${esc(tt.full)}</b>\n👩‍🏫 ${esc(e.name)} · ${[...e.subj].map(s => sIco(s) + ' ' + esc(s)).join(', ')} — ${e.items.length} ta o‘quvchingiz:\n\n`;
                const last = i + 30 >= e.items.length;
                const r = await tg(token, 'sendMessage', { chat_id: c, parse_mode: 'HTML', text: head + e.items.slice(i, i + 30).map((t, k) => `${i + k + 1}. ${t}`).join('\n') +
                  (last ? sum + '\n\n✏️ Xato bo‘lsa — o‘z faningiz sonini ilovada tuzating, umumiy ball va o‘rin avtomatik qayta hisoblanadi. 📈 To‘liq statistika ham ilovada.' : ''),
                  ...(last && app ? { reply_markup: { inline_keyboard: [[{ text: '✏️ Natijalar va 📈 statistika', web_app: { url: app.split('#')[0] + '#natija' } }]] } } : {}) }).catch(() => null);
                if (r?.ok) ok = true;
              }
            }
            if (ok) sent++; else miss.push(e.name);
          }
          return json({ ok: true, sent, teachers: ids.length, miss });
        }
        if (body.action === 'mExcel') {
          const done = list.filter(x => x.hasScore && !x.cancelled);
          if (!done.length) return json({ ok: false, error: 'Hali tayyor natija yo‘q' });
          const max1 = Number(rules.q1) || 40, max2 = Number(rules.q2) || 40, w1 = Number(rules.w1) || 1.5, w2 = Number(rules.w2) || 1;
          const rowsOf = (L: any[]) => L.map((x, i) => ({
            '№': i + 1, 'O‘rin': x.rank || '', 'Xonada o‘rin': x.roomRank || '', 'F.I.Sh.': x.name, 'Sinf': x.grade || '', 'Xona': x.room || '', 'Ustoz': x.teacher || '',
            '1-fan': `${x.subject1}${x.level ? ` (${x.level})` : ''}`, [`1-fan to‘g‘ri /${max1}`]: x.q1, [`1-fan ball (×${w1})`]: +(Number(x.q1 || 0) * w1).toFixed(1),
            '2-fan': `${x.subject2}${x.level2 ? ` (${x.level2})` : ''}`, [`2-fan to‘g‘ri /${max2}`]: x.q2, [`2-fan ball (×${w2})`]: +(Number(x.q2 || 0) * w2).toFixed(1),
            [`Jami ball /${maxScore}`]: x.score, 'Davomat': x.att === 'y' ? 'Keldi' : x.att === 'n' ? 'Kelmadi' : '', 'Ota-ona tel.': x.phone || '',
            'Kiritilgan': /scan|omr/.test(x.src) ? 'skaner' : x.src ? 'qo‘lda' : '', 'Kim kiritdi': x.by || ''
          }));
          const title = (await kmTitleOf(session)).full;
          const sheet = (L: any[], all = true, rn = '') => {
            const ws = XLSX.utils.aoa_to_sheet([[title + (rn ? ' · ' + rn : '')]]), n = L.length + 2;
            XLSX.utils.sheet_add_json(ws, rowsOf(L), { origin: 'A2' });
            ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 17 } }];
            // Formulalar: ball = I×w1 + K×w2; o'rin va xonada o'rin ball bo'yicha (son o'zgarsa — hammasi qayta hisoblanadi)
            L.forEach((x, i) => {
              const r = i + 3;
              // I=1-fan to'g'ri, J=1-fan ball, L=2-fan to'g'ri, M=2-fan ball, N=jami
              ws[`J${r}`] = { t: 'n', v: +(Number(x.q1 || 0) * w1).toFixed(1), f: `I${r}*${w1}` };
              ws[`M${r}`] = { t: 'n', v: +(Number(x.q2 || 0) * w2).toFixed(1), f: `L${r}*${w2}` };
              ws[`N${r}`] = { t: 'n', v: x.score, f: `ROUND(J${r}+M${r},1)` };
              if (all) ws[`B${r}`] = { t: 'n', v: x.rank || 0, f: `RANK(N${r},$N$3:$N$${n})` }; // xona varag'ida umumiy o'rin — tayyor son
              ws[`C${r}`] = { t: 'n', v: x.roomRank || 0, f: `COUNTIFS($F$3:$F$${n},F${r},$N$3:$N$${n},">"&N${r})+1` };
            });
            ws['!cols'] = [4, 6, 7, 30, 6, 9, 22, 22, 10, 10, 22, 10, 10, 10, 9, 15, 10, 20].map(wch => ({ wch })); return ws; };
          const wb = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(wb, sheet(done, true, room || ''), room ? room.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ') : 'Hammasi');
          if (!room) for (const rn of [...new Set(done.map(x => x.room || ''))].filter(Boolean).sort()) {
            const L = done.filter(x => x.room === rn).sort((a, b) => (a.roomRank || 999) - (b.roomRank || 999));
            XLSX.utils.book_append_sheet(wb, sheet(L, false, rn), rn.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
          }
          const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
          const fname = `KidsMock_${(session.match(/\d{4}-\d{2}-\d{2}/) || ['natija'])[0]}${room ? '_' + room.replace(/\s+/g, '') : ''}_natijalar.xlsx`;
          const form = new FormData();
          form.append('chat_id', String(chatId));
          form.append('caption', `🏆 ${title}${room ? ' · ' + room : ''} · ${done.length} ta`);
          form.append('document', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fname);
          const r = await tg(token, 'sendDocument', form).catch(e => ({ ok: false, description: String(e) }));
          if (!r?.ok) return json({ ok: false, error: 'Fayl yuborilmadi: ' + (r?.description || '') + ' — botni oching (/start) va qayta urinib ko‘ring' });
          return json({ ok: true, n: done.length });
        }
        if (body.action === 'mList') {
          const sessions = await getSetting<string[]>('mockSessions', ['2026-11 (Noyabr Mock)']);
          const sessionBranches = Object.fromEntries(await Promise.all(sessions.map(async x => [x, (await kmBranchOf(x)).name])));
          return json({ ok: true, sessions, sessionBranches, rooms: [...new Set(all.map(m => m.room || '').filter(Boolean))].sort(), list, maxScore, rules: { q1: Number(rules.q1) || 40, q2: Number(rules.q2) || 40, w1: Number(rules.w1) || 1.5, w2: Number(rules.w2) || 1 },
            preview: list.find(x => x.hasScore) ? textOf(list.find(x => x.hasScore)) : null,
            summary: { total: list.length, withScore: list.filter(x => x.hasScore).length, sent: list.filter(x => x.sentAt).length, noChat: list.filter(x => !x.chat).length,
              came: list.filter(x => x.att === 'y').length, absent: list.filter(x => x.att === 'n').length, unmarked: list.filter(x => !x.att && !x.cancelled).length } });
        }
        // 🔒 Admin ruxsat bermaguncha natijalar ota-onaga yuborilmaydi (crm_settings.kmSendLocked)
        if (await getSetting<boolean>('kmSendLocked', false)) return json({ ok: false, error: '🔒 Natijalarni ota-onaga yuborish hozircha yopiq — administrator ruxsat bergach yuboriladi.' });
        // mSend: tanlanganlar yoki yuborilmagan (ball bor, Telegram bor) hammasi
        const ids = Array.isArray(body.ids) && body.ids.length ? new Set(body.ids.map(Number)) : null;
        const targets = list.filter(x => (ids ? ids.has(x.id) : !x.sentAt || body.force) && x.hasScore && x.chat && !x.cancelled);
        let sent = 0, failed = 0;
        for (const x of targets) {
          const r = await tg(token, 'sendMessage', { chat_id: x.chat, text: textOf(x), parse_mode: 'HTML' }).catch(() => null);
          if (r?.ok) {
            sent++;
            const { data: cur } = await admin.from('crm_mock_students').select('data').eq('id', x.id).maybeSingle();
            await admin.from('crm_mock_students').update({ data: { ...(cur?.data as any || {}), resultSentAt: new Date().toISOString(), resultSentBy: p.full_name } }).eq('id', x.id);
          } else failed++;
          await new Promise(res => setTimeout(res, 45));
        }
        const skipped = { noScore: list.filter(x => (ids ? ids.has(x.id) : true) && !x.hasScore).length, noChat: list.filter(x => (ids ? ids.has(x.id) : true) && x.hasScore && !x.chat).length };
        await notifyAdmin(token, `🧒 Kids Mock natijalari yuborildi: <b>${sent}</b>${failed ? ` · ⚠️ ${failed}` : ''} · ${esc(session)}${room ? ' · ' + esc(room) : ''} · 👩‍🏫 ${esc(p.full_name)}`);
        return json({ ok: true, sent, failed, skipped });
      }

      // ================= 👮 NAZORATCHILAR =================
      case 'pGrades':
      case 'pLetters':
      case 'pStudents':
      case 'pFile':
      case 'pCheck': {
        const p = await getProctor();
        if (!p) return json({ ok: false, error: 'Nazoratchilar bo‘limiga ruxsat yo‘q. Botda “👮 Nazoratchilar” orqali raqamingizni tasdiqlang.' }, 403);
        const school = String(body.school || '');
        if (p.school_id && p.school_id !== school) return json({ ok: false, error: 'Bu maktabga ruxsatingiz yo‘q' }, 403);
        if (body.action === 'pGrades') {
          const { data } = await admin.rpc('crm_school_grades', { p_school: school });
          return json({ ok: true, grades: ((data as any[]) || []).filter(g => g.grade !== 'x').map(g => g.grade) });
        }
        if (body.action === 'pLetters') {
          const grade = String(body.grade || '');
          const [{ data: letters }, { data: tests }] = await Promise.all([
            admin.rpc('crm_school_letters', { p_school: school, p_grade: grade }),
            admin.from('crm_tests').select('code,title,num_questions,num_options,q1_count,w1,w2,files').eq('active', true).eq('kind', 'school').contains('grades', [Number(grade)]).order('created_at', { ascending: false }).limit(1)
          ]);
          const t = (tests || [])[0] as any;
          // Fayl yo'li mijozga yuborilmaydi — faqat nomlari; yuklab olish pFile orqali
          const test = t ? { ...t, files: (t.files || []).map((f: any) => ({ name: f.name, size: f.size })) } : null;
          return json({ ok: true, classes: ((letters as any[]) || []).map(l => l.class_name), test });
        }
        if (body.action === 'pStudents') {
          // Tanlangan sinfdagi CRM o'quvchilari: ism, ota/ona telefoni va natija kiritilganmi
          const cls = String(body.cls || '');
          const { data: st } = await admin.from('crm_students').select('id,data').eq('school_id', school).eq('class_name', cls).limit(300);
          const code = String(body.test || '');
          const list = (st || []).map((x: any) => {
            const d = x.data || {};
            return { id: Number(x.id), name: String(d.fullName || ''), father: d.fatherPhone || '', mother: d.motherPhone || (d.fatherPhone ? '' : d.phone || ''),
              q1: d.q1 ?? null, q2: d.q2 ?? null, score: d.score ?? null, done: d.score !== null && d.score !== undefined && (!code || d.lastExam?.test === code) };
          }).filter(x => x.name).sort((a, b) => a.name.localeCompare(b.name, 'uz'));
          return json({ ok: true, students: list });
        }
        if (body.action === 'pFile') {
          // Testning asl fayli (savollar kitobchasi): 30 daqiqalik vaqtinchalik havola
          const { data: t } = await admin.from('crm_tests').select('code,files,kind,active').eq('code', String(body.code || '')).maybeSingle();
          const f = t && t.kind === 'school' && t.active ? (t.files || [])[Number(body.idx)] : null;
          if (!f) return json({ ok: false, error: 'Fayl topilmadi' });
          const { data: u, error } = await admin.storage.from('crm-tests').createSignedUrl(f.path, 1800, { download: f.name });
          if (error || !u) return json({ ok: false, error: 'Havola yaratilmadi' });
          return json({ ok: true, url: u.signedUrl, name: f.name });
        }
        // pCheck
        const cls = String(body.cls || '');
        const grade = Number(cls.match(/\d+/)?.[0] || 0);
        const { data: c } = await admin.from('crm_classes').select('name').eq('school_id', school).eq('name', cls).maybeSingle();
        if (!c) return json({ ok: false, error: 'Maktab va sinfni tanlang' });
        const { data: ts } = await admin.from('crm_tests').select('*').eq('active', true).eq('kind', 'school').contains('grades', [grade]).order('created_at', { ascending: false }).limit(1);
        const test = (ts || [])[0];
        if (!test) return json({ ok: false, error: `${grade}-sinf uchun faol maktab testi yo‘q` });
        // Ro'yxatdan tanlangan o'quvchi — ism va sinf CRM'dan olinadi
        let picked: any = null;
        if (body.studentId) {
          const { data: ps } = await admin.from('crm_students').select('id,data,school_id,class_name').eq('id', Number(body.studentId)).maybeSingle();
          if (!ps || ps.school_id !== school || ps.class_name !== cls) return json({ ok: false, error: 'O‘quvchi bu sinfda topilmadi — ro‘yxatni yangilang' });
          picked = ps;
        }
        const name = String(picked ? picked.data?.fullName : body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
        if (name.length < 3) return json({ ok: false, error: 'O‘quvchini ro‘yxatdan tanlang yoki familiya va ismini yozing' });
        const norm = (t: unknown) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 9 ? '+998' + d.slice(-9) : null; };
        let answers: string | null = null;
        let g: { total: number; correct: number; q1: number; q2: number; score: number; wrong: { q: number; given: string; right: string }[] };
        if (body.manual) {
          // Nazoratchi qo'lda kiritdi: har fan bo'yicha to'g'ri javoblar soni -> ball avtomatik
          const n = Number(test.num_questions), q1c = Number(test.q1_count) || 0;
          const max1 = q1c || n, max2 = q1c ? n - q1c : 0;
          const a = Number(body.manual.q1), b = q1c ? Number(body.manual.q2) : 0;
          if (!Number.isInteger(a) || a < 0 || a > max1) return json({ ok: false, error: `1-fan: 0 dan ${max1} gacha son` });
          if (!Number.isInteger(b) || b < 0 || b > max2) return json({ ok: false, error: `2-fan: 0 dan ${max2} gacha son` });
          const w1 = Number(test.w1) || 1, w2 = Number(test.w2) || 1;
          g = { total: n, correct: a + b, q1: q1c ? a : 0, q2: b, score: Math.round((q1c ? a * w1 + b * w2 : a * w1) * 10) / 10, wrong: [] };
        } else {
          answers = String(body.answers || '').toUpperCase().replace(/[^A-E*\-]/g, '').slice(0, test.num_questions);
          if (answers.length !== test.num_questions) return json({ ok: false, error: 'Varaq to‘liq o‘qilmadi' });
          g = gradeAnswers(answers, test);
        }
        const q1 = Number(test.q1_count) ? g.q1 : g.correct;
        const q2 = Number(test.q1_count) ? g.q2 : 0;
        const { data: sc } = await admin.from('crm_schools').select('data').eq('id', school).maybeSingle();
        const schoolName = (sc?.data as any)?.name || school;
        const father = norm(body.fatherPhone), mother = norm(body.motherPhone);
        const { data: r, error } = await admin.rpc('crm_bot_record_result', {
          p_school: school, p_class: cls, p_name: name, p_q1: q1, p_q2: q2, p_score: g.score, p_test: test.code,
          p_student_phone: norm(body.studentPhone), p_parent_phone: father || mother || norm(body.parentPhone)
        });
        if (error) throw error;
        const rec = (r as any[])?.[0] || null;
        // Otasi va onasining telefoni alohida saqlanadi
        if (rec?.student_id && (father || mother)) {
          const { data: cur } = await admin.from('crm_students').select('data').eq('id', rec.student_id).maybeSingle();
          await admin.from('crm_students').update({ data: { ...(cur?.data || {}), ...(father ? { fatherPhone: father } : {}), ...(mother ? { motherPhone: mother } : {}) } }).eq('id', rec.student_id);
        }
        await admin.from('crm_omr_submissions').insert({
          test_code: test.code, source: body.manual ? 'miniapp-proctor-manual' : 'miniapp-proctor', chat_id: chatId, student_name: name, answers,
          correct: g.correct, q1_correct: g.q1, q2_correct: g.q2, score: g.score,
          school_id: school, class_name: cls, student_id: rec?.student_id || null, proctor_id: p.id, details: { wrong: g.wrong, manual: !!body.manual }
        });
        await notifyAdmin(token, `👮 ${esc(p.full_name)}: <b>${esc(name)}</b> (${esc(schoolName)}, ${esc(cls)}) · ${esc(test.code)} · ${g.correct}/${g.total} · ${g.score} ball${body.manual ? ' · ✍️ qo‘lda' : ''}${rec && !rec.matched ? ' · 🆕' : ''}`);
        return json({ ok: true, result: {
          total: g.total, correct: g.correct, q1: g.q1, q2: g.q2, score: g.score,
          q1Count: Number(test.q1_count) || 0, w1: Number(test.w1), w2: Number(test.w2), title: test.title, manual: !!body.manual,
          wrong: g.wrong.map(w => ({ q: w.q, given: w.given, right: w.right })),
          crm: rec ? { matched: rec.matched, fullName: rec.full_name, school: schoolName, cls } : null
        } });
      }

      default:
        return json({ ok: false, error: 'Noma’lum amal' }, 400);
    }
  } catch (e) {
    console.error('miniapp', e);
    return json({ ok: false, error: 'Server xatosi: ' + String((e as Error).message || e).slice(0, 200) }, 500);
  }
});
