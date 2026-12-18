// =========================================================
//  🎧📝 Audio kitob: har bob oxirida chuqur tekshiruv
//  1) 📝 test (to'g'ri javoblar faqat serverda) → 70%+ bo'lsa o'tadi
//  2) ✍️ yozma javob (ustoz baholaydi)
//  3) 🎙 ovozli tushuntirish — o'z so'zi bilan (ilovada yozib olinadi yoki botga ovozli xabar)
//  Tekshiruv topshirilmaguncha keyingi bob qulf.
// =========================================================
import { admin, esc, notifyStaff, send } from './common.ts';

export type ChQ = { q: string; o: string[]; a: number };
export type Chapter = { p: number; t: number; title: string; q: ChQ[]; w: string; v: string };  // p — audio qism (0 dan), t — qism ichidagi soniya

export const CH_PASS = 70;          // test o'tish chegarasi, %
export const W_MIN = 40;            // yozma javob — kamida belgi
export const V_MIN = 20, V_MAX = 300; // ovoz davomiyligi, soniya

/** Bazadagi xom JSON → tozalangan boblar ro'yxati */
export function chaptersOf(raw: unknown): Chapter[] {
  return (Array.isArray(raw) ? raw : []).filter((c: any) => Number.isFinite(Number(c?.t)) && c?.title).map((c: any) => ({
    p: Math.max(0, Math.round(Number(c.p) || 0)),
    t: Math.max(0, Math.round(Number(c.t))),
    title: String(c.title).slice(0, 120),
    q: (Array.isArray(c.q) ? c.q : []).filter((x: any) => x?.q && Array.isArray(x.o) && x.o.length >= 2)
      .map((x: any) => ({ q: String(x.q).slice(0, 400), o: x.o.slice(0, 6).map((o: unknown) => String(o).slice(0, 200)), a: Math.max(0, Math.min(x.o.length - 1, Number(x.a) || 0)) })),
    w: String(c.w || '').slice(0, 400),
    v: String(c.v || '').slice(0, 400)
  })).sort((a, b) => a.p - b.p || a.t - b.t);
}
export const hasCheck = (c: Chapter) => c.q.length > 0 || !!c.w || !!c.v;

/** Mijozga: to'g'ri javoblarsiz */
export function publicChapters(chs: Chapter[]) {
  return chs.map(c => ({ p: c.p, t: c.t, title: c.title, q: c.q.map(x => ({ q: x.q, o: x.o })), w: c.w, v: c.v, check: hasCheck(c) }));
}

export async function myChecks(memberId: number, bookId: number) {
  const { data } = await admin.from('ka_chapter_checks').select('ch,status,test_passed,test_correct,test_total,written,voice_path,voice_file_id,score,teacher_note')
    .eq('member_id', memberId).eq('book_id', bookId);
  return (data || []).map(r => ({ ch: r.ch, status: r.status, testPassed: r.test_passed, correct: r.test_correct, total: r.test_total, written: !!r.written, voice: !!(r.voice_path || r.voice_file_id), score: r.score, note: r.teacher_note }));
}

async function loadChapter(bookId: number, ch: number) {
  const { data: b } = await admin.from('ka_books').select('id,title,audio_chapters,active').eq('id', bookId).maybeSingle();
  if (!b?.active) return null;
  const chs = chaptersOf(b.audio_chapters);
  const c = chs[ch];
  return c ? { b, c, chs } : null;
}

async function row(memberId: number, bookId: number, ch: number, title: string) {
  const { data } = await admin.from('ka_chapter_checks').select('*').eq('member_id', memberId).eq('book_id', bookId).eq('ch', ch).maybeSingle();
  if (data) return data;
  const { data: n } = await admin.from('ka_chapter_checks').insert({ member_id: memberId, book_id: bookId, ch, ch_title: title }).select('*').single();
  return n;
}

/** 1-qadam: test */
export async function chapterTest(member: any, bookId: number, ch: number, answers: unknown) {
  const L = await loadChapter(bookId, ch);
  if (!L) return { ok: false, error: 'Bob topilmadi' };
  const r = await row(member.id, bookId, ch, L.c.title);
  if (!r) return { ok: false, error: 'Saqlab bo‘lmadi' };
  if (['pending', 'approved', 'auto'].includes(r.status)) return { ok: true, passed: true, already: true, correct: r.test_correct, total: r.test_total, pct: 100 };
  const ans = Array.isArray(answers) ? answers.map(x => Number(x)) : [];
  const total = L.c.q.length;
  const wrong: number[] = [];
  let correct = 0;
  L.c.q.forEach((q, i) => { if (ans[i] === q.a) correct++; else wrong.push(i); });
  const pct = total ? Math.round(correct / total * 100) : 100;
  const passed = pct >= CH_PASS;
  await admin.from('ka_chapter_checks').update({
    test_correct: correct, test_total: total, test_tries: (r.test_tries || 0) + 1,
    test_passed: r.test_passed || passed, updated_at: new Date().toISOString()
  }).eq('id', r.id);
  return { ok: true, passed, correct, total, pct, wrong, need: CH_PASS };
}

/** 2–3-qadam: yozma + ovoz → ustozga */
export async function chapterSubmit(member: any, bookId: number, ch: number, body: Record<string, unknown>) {
  const L = await loadChapter(bookId, ch);
  if (!L) return { ok: false, error: 'Bob topilmadi' };
  const r = await row(member.id, bookId, ch, L.c.title);
  if (!r) return { ok: false, error: 'Saqlab bo‘lmadi' };
  if (['pending', 'approved', 'auto'].includes(r.status)) return { ok: true, status: r.status, already: true };
  if (L.c.q.length && !r.test_passed) return { ok: false, error: 'Avval bob testidan o‘ting' };
  const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (L.c.w) {
    const w = String(body.written || '').trim();
    if (w.length < W_MIN) return { ok: false, error: `✍️ Yozma javob juda qisqa — kamida ${W_MIN} belgi (2–3 gap) yozing` };
    upd.written = w.slice(0, 4000);
  }
  if (L.c.v) {
    const b64 = String(body.voice || '');
    const sec = Math.round(Number(body.voiceSec) || 0);
    if (b64) {
      if (sec < V_MIN) return { ok: false, error: `🎙 Ovoz juda qisqa — kamida ${V_MIN} soniya gapiring` };
      if (sec > V_MAX + 5) return { ok: false, error: `🎙 Ovoz ${Math.round(V_MAX / 60)} daqiqadan oshmasin` };
      let bytes: Uint8Array;
      try { bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); } catch { return { ok: false, error: 'Ovoz fayli buzilgan' }; }
      if (bytes.length > 6 * 1024 * 1024) return { ok: false, error: 'Ovoz fayli juda katta' };
      const mime = /^audio\/[a-z0-9.+-]+/i.exec(String(body.voiceMime || ''))?.[0] || 'audio/webm';
      const ext = mime.includes('mp4') || mime.includes('aac') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      const path = `chk/${member.id}/${bookId}-${ch}-${Date.now()}.${ext}`;
      const { error } = await admin.storage.from('ka-books').upload(path, bytes, { contentType: mime, upsert: true });
      if (error) return { ok: false, error: 'Ovozni saqlab bo‘lmadi, qayta urinib ko‘ring' };
      upd.voice_path = path; upd.voice_sec = sec; upd.voice_file_id = null;
    } else if (!r.voice_file_id) return { ok: false, error: '🎙 Ovozli tushuntirishni yozib oling' };
  }
  const review = !!(L.c.w || L.c.v);
  upd.status = review ? 'pending' : 'auto';
  upd.submitted_at = new Date().toISOString();
  upd.score = null; upd.teacher_note = null;
  await admin.from('ka_chapter_checks').update(upd).eq('id', r.id);
  if (review) {
    await notifyStaff(`🎧📝 <b>Bob tekshiruvi</b>: ${esc(member.full_name)}\n«${esc(L.b.title)}» — ${ch + 1}. ${esc(L.c.title)}\n📝 test ${r.test_correct}/${r.test_total}${L.c.w ? ' · ✍️ yozma' : ''}${L.c.v ? ' · 🎙 ovoz' : ''}\nBaholash: CRM → 🎧 Bob tekshiruvlari`).catch(() => {});
  }
  return { ok: true, status: upd.status };
}

/** Ilovada mikrofon ishlamasa: ovozni botga yuborish */
export async function chapterVoiceViaBot(member: any, bookId: number, ch: number) {
  const L = await loadChapter(bookId, ch);
  if (!L?.c.v) return { ok: false, error: 'Bu bobda ovozli topshiriq yo‘q' };
  if (!member.chat_id) return { ok: false, error: 'Bot bilan aloqa yo‘q — botda /start bosing' };
  await admin.from('ka_bot_sessions').upsert({ chat_id: member.chat_id, step: 'ch_voice', data: { bookId, ch }, updated_at: new Date().toISOString() });
  await send(member.chat_id, `🎙 <b>«${esc(L.b.title)}» — ${ch + 1}. ${esc(L.c.title)}</b>\n\n${esc(L.c.v)}\n\nShu yerga <b>ovozli xabar</b> yuboring (${V_MIN} soniya – ${Math.round(V_MAX / 60)} daqiqa). Keyin ilovaga qaytib «Yuborish»ni bosing.`);
  return { ok: true };
}

/** Bot: ch_voice bosqichida kelgan ovoz */
export async function chapterVoiceFromBot(member: any, data: { bookId: number; ch: number }, v: { file_id: string; duration?: number }) {
  const sec = Number(v.duration || 0);
  if (sec < V_MIN) return `⏱ Juda qisqa (${sec} s). Kamida <b>${V_MIN} soniya</b> gapiring.`;
  if (sec > V_MAX + 5) return `⏱ ${Math.round(V_MAX / 60)} daqiqadan oshmasin (sizniki ${sec} s).`;
  const L = await loadChapter(Number(data.bookId), Number(data.ch));
  if (!L) return '⚠️ Bob topilmadi.';
  const r = await row(member.id, L.b.id, Number(data.ch), L.c.title);
  if (!r) return '⚠️ Saqlab bo‘lmadi.';
  await admin.from('ka_chapter_checks').update({ voice_file_id: v.file_id, voice_sec: sec, voice_path: null, updated_at: new Date().toISOString() }).eq('id', r.id);
  return '✅ Ovozli tushuntirish qabul qilindi! Endi ilovaga qaytib, bob tekshiruvini <b>«Yuborish»</b> tugmasi bilan yakunlang.';
}

/** CRM: ustoz bahosi */
export async function gradeChapter(staffId: string, id: number, decision: 'approved' | 'redo', score: number, note: string) {
  const { data: r } = await admin.from('ka_chapter_checks').select('*, member:ka_members(chat_id,full_name), book:ka_books(title)').eq('id', id).maybeSingle();
  if (!r) return { ok: false, error: 'Topilmadi' };
  const sc = Math.max(0, Math.min(10, Math.round(Number(score) || 0)));
  await admin.from('ka_chapter_checks').update({
    status: decision, score: decision === 'approved' ? sc : null, teacher_note: note.slice(0, 1000) || null,
    reviewed_by: staffId, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString()
  }).eq('id', id);
  const m = r.member as any, title = (r.book as any)?.title || '';
  if (decision === 'approved' && sc > 0) {
    const ref = `ch:${id}`;
    const { data: had } = await admin.from('ka_completions').select('id').eq('ref', ref).maybeSingle();
    if (!had) await admin.from('ka_completions').insert({ member_id: r.member_id, book_id: r.book_id, kind: 'chapter', title: `🎧 ${title} — ${r.ch + 1}-bob`.slice(0, 120), points: sc, ref }).then(() => {}, () => {});
  }
  if (m?.chat_id) {
    await send(m.chat_id, decision === 'approved'
      ? `✅ <b>Bob tekshiruvi qabul qilindi!</b>\n«${esc(title)}» — ${r.ch + 1}. ${esc(r.ch_title || '')}\n⭐ Baho: <b>${sc}/10</b>${sc ? ` · +${sc} ball` : ''}${note ? `\n\n💬 Ustoz: ${esc(note)}` : ''}`
      : `🔁 <b>Bob tekshiruvini qayta topshiring</b>\n«${esc(title)}» — ${r.ch + 1}. ${esc(r.ch_title || '')}${note ? `\n\n💬 Ustoz: ${esc(note)}` : ''}\n\nIlovada audio pleyerni oching — bobni qayta tinglab, javoblarni yangilang.`).catch(() => {});
  }
  return { ok: true };
}
