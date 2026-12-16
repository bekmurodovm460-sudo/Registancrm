// =========================================================
// 🎲 Aralash test — Mini App ichida ishlash (bot bilan bir xil urinishlar)
// =========================================================
import { admin } from './common.ts';
import { drawAttempt, mistakes, scoreAttempt, seenKeys } from './quiz.ts';
import { picturize } from './pics.ts';

export const MIX_POINTS = 10;
const deadlineOf = (t: any, at: any) => (t?.time_limit_min ? new Date(at.started_at).getTime() + t.time_limit_min * 60000 : null);

/** Faol aralash testlar va kitobxonning holati. */
export async function mixList(member: any) {
  const { data: tests } = await admin.from('ka_tests').select('id,title,description,draw_mcq,draw_text,pass_pct,max_attempts,premium,time_limit_min').eq('kind', 'mix').eq('active', true).order('id');
  if (!tests?.length) return [];
  const { data: atts } = await admin.from('ka_attempts').select('test_id,status,pct,passed').eq('member_id', member.id).in('test_id', tests.map(t => t.id));
  return tests.map(t => {
    const a = (atts || []).filter(x => x.test_id === t.id);
    const done = a.filter(x => x.status === 'done');
    return {
      id: t.id, title: t.title, description: t.description, n: (t.draw_mcq || 0) + (t.draw_text || 0), mcq: t.draw_mcq || 0, text: t.draw_text || 0,
      pass: t.pass_pct, max: t.max_attempts, premium: t.premium, minutes: t.time_limit_min || null, used: done.length, open: a.some(x => x.status === 'in_progress'),
      best: done.reduce((m, x) => Math.max(m, x.pct || 0), 0), passed: done.some(x => x.passed)
    };
  });
}

export async function mixBank() {
  const { data: src } = await admin.from('ka_tests').select('book_id,questions,book:ka_books(title)').eq('kind', 'book').eq('active', true).not('draw_mcq', 'is', null).order('id', { ascending: false });
  const seen = new Set<number>();
  const bank = (src || []).filter(x => !seen.has(x.book_id) && seen.add(x.book_id))
    .flatMap((x: any) => ((x.questions as any[]) || []).map(q => ({ ...q, b: x.book?.title || '' })));
  return { bank, books: seen.size };
}

/** Savolni mijozga javobsiz ko'rinishda berish (faqat joriy savol — butun test oldindan berilmaydi). */
const publicQ = (q: any) => (!q ? null : q.t === 1 ? { q: q.q, b: q.b, t: 1 } : q.pk ? { q: q.q, b: q.b, pk: q.pk, o: q.o.map(() => '') } : { q: q.q, b: q.b, o: q.o });

// 🛡 Test himoyasi
const WEB_PLATFORMS = new Set(['weba', 'webk', 'web', 'unknown', '']);
const GRACE = 4000; // tarmoq kechikishi uchun
const qLimit = (t: any, q: any) => (q?.t === 1 ? t?.q_sec_text : t?.q_sec_mcq) || null;
/** Shubha darajasi (0-100): faqat ustozga ko'rsatiladi, avtomatik jazo emas. */
export function suspicionOf(f: any) {
  const n = (k: string) => Number(f?.[k] || 0);
  return Math.min(100, n('leaves') * 15 + n('blurs') * 5 + n('pastes') * 10 + n('copies') * 5 + (f?.insert?.length || 0) * 15 + (f?.fast?.length || 0) * 10 + n('dom') * 25 + (f?.late?.length || 0) * 2);
}
const qInfo = (t: any, at: any) => {
  const q = (at.qset as any[])[at.current || 0];
  const lim = qLimit(t, q);
  const since = at.q_at ? new Date(at.q_at).getTime() : Date.now();
  return { q: publicQ(q), qsec: lim, qLeft: lim ? Math.max(0, since + lim * 1000 - Date.now()) : null };
};

/** Testni boshlash yoki tugallanmagan urinishni davom ettirish. */
export async function mixStart(member: any, testId: number, paid: boolean, platform = '', caps: string[] = []) {
  const { data: t } = await admin.from('ka_tests').select('*').eq('id', testId).eq('kind', 'mix').eq('active', true).maybeSingle();
  if (!t) return { ok: false, error: 'Test topilmadi' };
  if (t.premium && !paid) return { ok: false, error: '🔒 Bu test pullik a’zolar uchun — botda /azolik' };
  if (t.guard !== false && WEB_PLATFORMS.has(String(platform || '').toLowerCase()))
    return { ok: false, error: '🛡 Bu testni brauzerdagi Telegramda ishlab bo‘lmaydi. Telefondagi (yoki kompyuterga o‘rnatilgan) Telegram ilovasidan oching.' };
  const sel = 'id,status,qset,answers,current,started_at,q_at,flags';
  const { data: atts } = await admin.from('ka_attempts').select(sel).eq('test_id', t.id).eq('member_id', member.id).order('id', { ascending: false });
  let at = (atts || []).find(a => a.status === 'in_progress' && (a.qset as any[])?.length);
  if (!at) {
    const done = (atts || []).filter(a => a.status === 'done').length;
    if (done >= (t.max_attempts || 20)) return { ok: false, error: `Urinishlar tugadi (${t.max_attempts} ta)` };
    const { bank } = await mixBank();
    if (bank.length < 10) return { ok: false, error: 'Savollar bazasi hali tayyor emas' };
    const drawn = drawAttempt(t, seenKeys(atts || []), bank);
    const qset = caps.includes('pics') ? picturize(drawn) : drawn; // 🖼 rasm chiza oladigan ilovada mos savollar rasmli bo'ladi
    const { data: ins, error } = await admin.from('ka_attempts').insert({ test_id: t.id, member_id: member.id, total: qset.length, qset, q_at: new Date().toISOString(), flags: { platform, qi: 0 } }).select(sel).single();
    if (error || !ins) return { ok: false, error: 'Testni boshlab bo‘lmadi' };
    at = ins;
  } else {
    const f: any = at.flags || {};
    f.resumes = (f.resumes || 0) + 1;
    const patch: any = { flags: f };
    if (!at.q_at) { patch.q_at = new Date().toISOString(); at.q_at = patch.q_at; }
    await admin.from('ka_attempts').update(patch).eq('id', at.id);
  }
  return {
    ok: true, attemptId: at.id, title: t.title, pass: t.pass_pct, current: at.current || 0, n: (at.qset as any[]).length,
    deadline: deadlineOf(t, at), now: Date.now(), minutes: t.time_limit_min || null, guard: t.guard !== false,
    leaves: (at.flags as any)?.leaves || 0, ...qInfo(t, at)
  };
}

/** Bitta savolga javob (variant indeksi yoki yozma matn). Ketma-ket bo'lishi shart. */
export async function mixAnswer(member: any, attemptId: number, idx: number, value: any, meta: any = {}) {
  const { data: at } = await admin.from('ka_attempts').select('id,status,qset,answers,current,started_at,q_at,flags,test:ka_tests(kind,time_limit_min,q_sec_mcq,q_sec_text,guard)').eq('id', attemptId).eq('member_id', member.id).maybeSingle();
  if (!at || at.status !== 'in_progress' || (at.test as any)?.kind !== 'mix') return { ok: false, error: 'Urinish topilmadi' };
  const t: any = at.test;
  const dl = deadlineOf(t, at);
  if (dl && Date.now() > dl + 5000) return { ok: true, current: at.current, expired: true };
  if (at.current !== idx) return { ok: true, current: at.current, stale: true, ...qInfo(t, at) };
  const q = (at.qset as any[])[idx];
  if (!q) return { ok: false, error: 'Savol topilmadi' };
  let v = q.t === 1 ? String(value ?? '').slice(0, 200) : Number.isInteger(value) && value >= 0 && value < (q.o?.length || 0) ? value : null;
  const f: any = { ...((at.flags as any) || {}) };
  const elapsed = Date.now() - (at.q_at ? new Date(at.q_at).getTime() : Date.now());
  const lim = qLimit(t, q);
  let late = false;
  if (lim && elapsed > lim * 1000 + GRACE) { v = null; late = true; f.late = [...(f.late || []), idx]; }
  f.qi = idx + 1;
  f.times = [...(f.times || [])]; f.times[idx] = Math.round(elapsed / 100) / 10;
  if (q.t === 1 && typeof v === 'string' && v.trim().length >= 20) {
    const len = v.trim().length, keys = Number(meta?.keys || 0);
    if (keys < len * 0.4) f.insert = [...(f.insert || []), idx]; // matn yozilmasdan qo'yilgan
    if (len / Math.max(1, elapsed / 1000) > 6) f.fast = [...(f.fast || []), idx]; // odam bunday tez yozmaydi
  }
  if (meta?.pastes) f.pastes = (f.pastes || 0) + Math.min(20, Number(meta.pastes) || 0);
  const answers = [...((at.answers as any[]) || [])];
  answers[idx] = v;
  const nowIso = new Date().toISOString();
  const { data: upd } = await admin.from('ka_attempts').update({ answers, current: idx + 1, q_at: nowIso, flags: f, suspicious: suspicionOf(f) }).eq('id', at.id).eq('current', idx).select('id');
  if (!upd?.length) return { ok: true, current: at.current, stale: true };
  return { ok: true, current: idx + 1, late, ...qInfo(t, { ...at, current: idx + 1, q_at: nowIso }) };
}

/** 🛡 Himoya hodisalari: ilovadan chiqish, oynadan chalg'ish, nusxa/qo'yish, begona kengaytma. */
export async function mixEvent(member: any, attemptId: number, kind: string, idx: number, ms = 0) {
  const { data: at } = await admin.from('ka_attempts').select('id,status,qset,answers,current,q_at,flags,test:ka_tests(kind,q_sec_mcq,q_sec_text,guard)').eq('id', attemptId).eq('member_id', member.id).maybeSingle();
  if (!at || at.status !== 'in_progress' || (at.test as any)?.kind !== 'mix') return { ok: false, error: 'Urinish topilmadi' };
  const t: any = at.test;
  const f: any = { ...((at.flags as any) || {}) };
  // Qoidalarni o'qib bo'lgach 1-savol vaqti endi boshlanadi (bir marta)
  if (kind === 'ready') {
    if (f.ready || at.current !== 0) return { ok: true, current: at.current, ...qInfo(t, at) };
    f.ready = true;
    const q_at = new Date().toISOString();
    await admin.from('ka_attempts').update({ flags: f, q_at }).eq('id', at.id).eq('current', 0);
    return { ok: true, current: 0, ...qInfo(t, { ...at, q_at }) };
  }
  const key = ({ leave: 'leaves', blur: 'blurs', paste: 'pastes', copy: 'copies', dom: 'dom' } as any)[kind];
  if (!key) return { ok: false, error: 'Noma’lum hodisa' };
  if (kind === 'dom' && f.dom) return { ok: true, current: at.current }; // bir marta yetarli
  f[key] = (f[key] || 0) + 1;
  if (kind === 'leave' || kind === 'blur') f[key + '_ms'] = (f[key + '_ms'] || 0) + Math.min(3600000, Math.max(0, Number(ms) || 0));
  const patch: any = { flags: f };
  let penalized = false;
  // 1-chiqish — ogohlantirish; 2-chiqishdan boshlab joriy savol xato hisoblanadi
  if (kind === 'leave' && t.guard !== false && f.leaves >= 2 && idx === at.current && at.current < (at.qset as any[]).length) {
    const answers = [...((at.answers as any[]) || [])];
    answers[at.current] = null;
    f.penal = [...(f.penal || []), at.current];
    f.qi = at.current + 1;
    Object.assign(patch, { answers, current: at.current + 1, q_at: new Date().toISOString() });
    penalized = true;
  }
  patch.suspicious = suspicionOf(f);
  const qry = admin.from('ka_attempts').update(patch).eq('id', at.id);
  const { data: upd } = await (penalized ? qry.eq('current', at.current) : qry).select('id');
  const cur = penalized && upd?.length ? at.current + 1 : at.current;
  return { ok: true, leaves: f.leaves || 0, penalized: penalized && !!upd?.length, current: cur, ...qInfo(t, { ...at, current: cur, q_at: patch.q_at || at.q_at }) };
}

/** Testni yakunlash: ball, xatolar, reyting bonusi. */
export async function mixFinish(member: any, attemptId: number) {
  const { data: at } = await admin.from('ka_attempts').select('*, test:ka_tests(*)').eq('id', attemptId).eq('member_id', member.id).maybeSingle();
  if (!at || (at.test as any)?.kind !== 'mix') return { ok: false, error: 'Urinish topilmadi' };
  const t = at.test as any;
  const qs = (at.qset as any[]) || [];
  const answers = (at.answers as any[]) || [];
  const correct = scoreAttempt(qs, answers);
  const pct = qs.length ? Math.round((correct / qs.length) * 100) : 0;
  const passed = pct >= (t.pass_pct ?? 70);
  let bonus = 0;
  if (at.status === 'in_progress') {
    const fin = new Date();
    const { data: upd } = await admin.from('ka_attempts').update({
      status: 'done', correct, total: qs.length, pct, passed, finished_at: fin.toISOString(),
      duration_sec: Math.round((fin.getTime() - new Date(at.started_at).getTime()) / 1000)
    }).eq('id', at.id).eq('status', 'in_progress').select('id');
    if (upd?.length && passed) {
      const { data: c0 } = await admin.from('ka_completions').select('id').eq('member_id', member.id).eq('test_id', t.id).eq('kind', 'mix').maybeSingle();
      if (!c0) {
        await admin.from('ka_completions').insert({ member_id: member.id, test_id: t.id, kind: 'mix', title: t.title, test_pct: pct, points: MIX_POINTS, passed: true });
        bonus = MIX_POINTS;
      }
    }
  }
  const { count } = await admin.from('ka_attempts').select('id', { count: 'exact', head: true }).eq('test_id', t.id).eq('member_id', member.id).eq('status', 'done');
  const dl = deadlineOf(t, at);
  const timeout = !!dl && new Date(at.finished_at || Date.now()).getTime() > dl && answers.filter(a => a !== null && a !== undefined).length < qs.length;
  return { ok: true, timeout, correct, total: qs.length, pct, passed, pass: t.pass_pct, bonus, left: Math.max(0, (t.max_attempts || 20) - (count || 0)), mistakes: mistakes(qs, answers) };
}
