// =========================================================
// 🎲 Aralash test — Mini App ichida ishlash (bot bilan bir xil urinishlar)
// =========================================================
import { admin } from './common.ts';
import { drawAttempt, mistakes, scoreAttempt, seenKeys } from './quiz.ts';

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

/** Savollarni mijozga javobsiz ko'rinishda berish. */
const publicQs = (qs: any[]) => qs.map(q => (q.t === 1 ? { q: q.q, b: q.b, t: 1 } : { q: q.q, b: q.b, o: q.o }));

/** Testni boshlash yoki tugallanmagan urinishni davom ettirish. */
export async function mixStart(member: any, testId: number, paid: boolean) {
  const { data: t } = await admin.from('ka_tests').select('*').eq('id', testId).eq('kind', 'mix').eq('active', true).maybeSingle();
  if (!t) return { ok: false, error: 'Test topilmadi' };
  if (t.premium && !paid) return { ok: false, error: '🔒 Bu test pullik a’zolar uchun — botda /azolik' };
  const { data: atts } = await admin.from('ka_attempts').select('id,status,qset,answers,current,started_at').eq('test_id', t.id).eq('member_id', member.id).order('id', { ascending: false });
  let at = (atts || []).find(a => a.status === 'in_progress' && (a.qset as any[])?.length);
  if (!at) {
    const done = (atts || []).filter(a => a.status === 'done').length;
    if (done >= (t.max_attempts || 20)) return { ok: false, error: `Urinishlar tugadi (${t.max_attempts} ta)` };
    const { bank } = await mixBank();
    if (bank.length < 10) return { ok: false, error: 'Savollar bazasi hali tayyor emas' };
    const qset = drawAttempt(t, seenKeys(atts || []), bank);
    const { data: ins, error } = await admin.from('ka_attempts').insert({ test_id: t.id, member_id: member.id, total: qset.length, qset }).select('id,status,qset,answers,current,started_at').single();
    if (error || !ins) return { ok: false, error: 'Testni boshlab bo‘lmadi' };
    at = ins;
  }
  return {
    ok: true, attemptId: at.id, title: t.title, pass: t.pass_pct, current: at.current || 0,
    deadline: deadlineOf(t, at), now: Date.now(), minutes: t.time_limit_min || null,
    answers: ((at.answers as any[]) || []).map(a => (a === null || a === undefined ? null : a)),
    questions: publicQs(at.qset as any[])
  };
}

/** Bitta savolga javob (variant indeksi yoki yozma matn). Ketma-ket bo'lishi shart. */
export async function mixAnswer(member: any, attemptId: number, idx: number, value: any) {
  const { data: at } = await admin.from('ka_attempts').select('id,status,qset,answers,current,started_at,test:ka_tests(kind,time_limit_min)').eq('id', attemptId).eq('member_id', member.id).maybeSingle();
  if (!at || at.status !== 'in_progress' || (at.test as any)?.kind !== 'mix') return { ok: false, error: 'Urinish topilmadi' };
  const dl = deadlineOf(at.test, at);
  if (dl && Date.now() > dl + 5000) return { ok: true, current: at.current, expired: true };
  if (at.current !== idx) return { ok: true, current: at.current, stale: true };
  const q = (at.qset as any[])[idx];
  if (!q) return { ok: false, error: 'Savol topilmadi' };
  const v = q.t === 1 ? String(value ?? '').slice(0, 200) : Number.isInteger(value) && value >= 0 && value < (q.o?.length || 0) ? value : null;
  const answers = [...((at.answers as any[]) || [])];
  answers[idx] = v;
  const { data: upd } = await admin.from('ka_attempts').update({ answers, current: idx + 1 }).eq('id', at.id).eq('current', idx).select('id');
  if (!upd?.length) return { ok: true, current: at.current, stale: true };
  return { ok: true, current: idx + 1 };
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
