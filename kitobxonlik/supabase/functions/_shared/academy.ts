// Bot va CRM (ka-admin) uchun umumiy mantiq: sertifikat berish, tanlov natijalari, fayl yuborish
import { admin, esc, fmtDay, getSetting, send, sendPhotoBytes, sleep, tg, DEFAULT_RULES, Rules } from './common.ts';
import { certPng } from './cert.ts';
import { listParts } from './audioparts.ts';

export const CONTEST_BONUS: Record<number, number> = { 1: 30, 2: 20, 3: 10 };

/** Sertifikat rasmini yaratib a'zoga yuborish */
export async function sendCertificate(completionId: number) {
  const { data: c } = await admin.from('ka_completions')
    .select('*, member:ka_members(full_name,chat_id), book:ka_books(title,author)')
    .eq('id', completionId).maybeSingle();
  if (!c || !c.member?.chat_id) return { ok: false, error: 'topilmadi' };
  let participants: number | undefined;
  if (c.kind === 'contest' && c.test_id) {
    const { count } = await admin.from('ka_completions').select('id', { count: 'exact', head: true }).eq('test_id', c.test_id).eq('kind', 'contest');
    participants = count || undefined;
  }
  const png = await certPng({
    kind: c.kind,
    fullName: c.member.full_name,
    title: c.book?.title || c.title || '',
    author: c.book?.author || undefined,
    certNo: c.cert_no,
    date: fmtDay(c.created_at),
    testPct: c.test_pct ?? 0,
    reviewScore: c.review_score ?? undefined,
    rank: c.rank ?? undefined,
    participants
  });
  const caption = c.kind === 'book'
    ? `🎓 <b>Tabriklaymiz, ${esc(c.member.full_name)}!</b>\n«${esc(c.book?.title || c.title)}» kitobini muvaffaqiyatli yakunladingiz.\n\n⭐ +${c.points} ball · № ${esc(c.cert_no)}`
    : `🏆 <b>${esc(c.title)}</b>\n${c.rank && c.rank <= 3 ? `🥇 Siz <b>${c.rank}-o‘rin</b>ni egalladingiz!` : `Ishtirokingiz uchun rahmat!`} Natija: ${c.test_pct}%\n\n⭐ +${c.points} ball · № ${esc(c.cert_no)}`;
  const r = await sendPhotoBytes(c.member.chat_id, png, caption);
  return { ok: !!r.ok, error: r.description };
}

/** Audio taqriz baholandi: o'tsa — kitob yakunlanadi va sertifikat yuboriladi */
export async function gradeReview(reviewId: number, score: number, comment: string, reviewer: string | null, again = false) {
  const rules = await getSetting<Rules>('rules', DEFAULT_RULES);
  const { data: rv } = await admin.from('ka_reviews')
    .select('*, member:ka_members(id,full_name,chat_id), book:ka_books(id,title)')
    .eq('id', reviewId).maybeSingle();
  if (!rv) return { ok: false, error: 'Taqriz topilmadi' };
  const status = again ? 'Qayta' : 'Baholandi';
  const { error } = await admin.from('ka_reviews').update({
    status, score: again ? null : score, comment: comment || null, reviewer, reviewed_at: new Date().toISOString()
  }).eq('id', reviewId);
  if (error) return { ok: false, error: error.message };
  const chat = rv.member?.chat_id;
  const title = rv.book?.title || '';

  if (again) {
    if (chat) {
      await admin.from('ka_bot_sessions').upsert({ chat_id: chat, step: 'review_voice', data: { attemptId: rv.attempt_id, bookId: rv.book_id }, updated_at: new Date().toISOString() });
      await send(chat, `🔁 «${esc(title)}» bo‘yicha audio taqrizingizni <b>qayta yuborishingiz</b> so‘raldi.${comment ? `\n\n💬 Ustoz izohi: <i>${esc(comment)}</i>` : ''}\n\n🎙 ${rules.audioMinSec}–${rules.audioMaxSec} soniyalik ovozli xabar yuboring.`);
    }
    return { ok: true };
  }

  if (score < rules.reviewPass) {
    if (chat) await send(chat, `🎙 «${esc(title)}» taqrizingiz baholandi: <b>${score}/10</b>.\nKitobni yakunlash uchun kamida ${rules.reviewPass} ball kerak.${comment ? `\n\n💬 Ustoz izohi: <i>${esc(comment)}</i>` : ''}\n\nQayta taqriz yuborish uchun “🎓 Natijalarim” bo‘limiga kiring.`, {
      reply_markup: { inline_keyboard: [[{ text: '🎙 Qayta taqriz yuborish', callback_data: `rv:${rv.attempt_id}` }]] }
    });
    return { ok: true, completed: false };
  }

  // Kitob yakunlandi
  const { data: at } = await admin.from('ka_attempts').select('pct,test_id').eq('id', rv.attempt_id).maybeSingle();
  const pct = at?.pct ?? 0;
  const { data: existing } = await admin.from('ka_completions').select('id').eq('member_id', rv.member_id).eq('book_id', rv.book_id).eq('kind', 'book').maybeSingle();
  let completionId = existing?.id as number | undefined;
  if (!completionId) {
    const { data: cert } = await admin.rpc('ka_next_cert');
    const { data: comp, error: ce } = await admin.from('ka_completions').insert({
      member_id: rv.member_id, book_id: rv.book_id, test_id: at?.test_id || null, kind: 'book', title,
      test_pct: pct, review_score: score, points: Math.round(pct / 10) + score, cert_no: cert
    }).select('id').single();
    if (ce) return { ok: false, error: ce.message };
    completionId = comp.id;
    // 👨‍👩‍👧 «1+3»: ota-onaga tashakkurnoma (har 4 kitobda — tavsiya)
    await import('./family.ts').then(f => f.parentsOnFinish(rv.member_id, rv.book_id)).catch(e => console.error('parents finish', e));
  }
  if (comment && chat) await send(chat, `💬 Ustoz izohi («${esc(title)}»): <i>${esc(comment)}</i>`);
  const sent = await sendCertificate(completionId!).catch(e => ({ ok: false, error: String(e) }));
  return { ok: true, completed: true, certificate: sent.ok, certError: sent.ok ? undefined : sent.error };
}

/** Yopiq tanlov natijalarini e'lon qilish: reyting, ball, sertifikatlar */
export async function publishContest(testId: number) {
  const { data: test } = await admin.from('ka_tests').select('*').eq('id', testId).eq('kind', 'contest').maybeSingle();
  if (!test) return { ok: false, error: 'Tanlov topilmadi' };
  const { data: atts } = await admin.from('ka_attempts').select('id,member_id,correct,total,pct,duration_sec,finished_at')
    .eq('test_id', testId).eq('status', 'done');
  // Har a'zoning eng yaxshi urinishi (tanlovda bitta bo'ladi)
  const best = new Map<number, any>();
  (atts || []).forEach(a => {
    const b = best.get(a.member_id);
    if (!b || a.correct > b.correct || (a.correct === b.correct && (a.duration_sec ?? 1e9) < (b.duration_sec ?? 1e9))) best.set(a.member_id, a);
  });
  const ranked = [...best.values()].sort((a, b) => b.correct - a.correct || (a.duration_sec ?? 1e9) - (b.duration_sec ?? 1e9));
  const ids: number[] = [];
  for (let i = 0; i < ranked.length; i++) {
    const a = ranked[i];
    const rank = i + 1;
    const { data: ex } = await admin.from('ka_completions').select('id').eq('member_id', a.member_id).eq('test_id', testId).eq('kind', 'contest').maybeSingle();
    if (ex) {
      await admin.from('ka_completions').update({ rank, test_pct: a.pct, points: (CONTEST_BONUS[rank] || 0) + Math.round(a.pct / 10) }).eq('id', ex.id);
      ids.push(ex.id);
      continue;
    }
    const { data: cert } = await admin.rpc('ka_next_cert');
    const { data: c } = await admin.from('ka_completions').insert({
      member_id: a.member_id, test_id: testId, kind: 'contest', title: test.title, test_pct: a.pct, rank,
      points: (CONTEST_BONUS[rank] || 0) + Math.round(a.pct / 10), cert_no: cert
    }).select('id').single();
    if (c) ids.push(c.id);
  }
  await admin.from('ka_tests').update({ results_published: true }).eq('id', testId);
  let sent = 0;
  for (const id of ids) {
    const r = await sendCertificate(id).catch(() => ({ ok: false }));
    if (r.ok) sent++;
    await sleep(60); // Telegram cheklovi (~30 xabar/soniya)
  }
  return { ok: true, participants: ranked.length, sent };
}

/**
 * Saqlangan faylni Telegram'ga yuborish: avval file_id, bo'lmasa Storage'dan vaqtinchalik havola.
 * Telegram havola orqali faqat ~20 MB gacha yuboradi — kattaroq videoda `link` qaytadi (tugma bilan ko'rsatish uchun).
 */
export async function sendStored(chatId: number, o: { fileId?: string | null; path?: string | null; bucket: string; type: 'document' | 'audio' | 'video'; caption: string; extra?: Record<string, unknown> }) {
  const method = o.type === 'audio' ? 'sendAudio' : o.type === 'video' ? 'sendVideo' : 'sendDocument';
  const base = { chat_id: chatId, caption: o.caption, parse_mode: 'HTML', ...(o.type === 'video' ? { supports_streaming: true } : {}), ...(o.extra || {}) };
  if (o.fileId) {
    const r = await tg(method, { ...base, [o.type]: o.fileId });
    if (r.ok) return { ok: true };
    // Video hujjat sifatida yuklangan bo'lsa (mp4 fayl) — hujjat sifatida yuboramiz
    if (o.type === 'video') { const d = await tg('sendDocument', { ...base, document: o.fileId }); if (d.ok) return { ok: true }; }
  }
  if (o.path) {
    const { data: signed } = await admin.storage.from(o.bucket).createSignedUrl(o.path, o.type === 'video' ? 6 * 3600 : 600);
    if (signed?.signedUrl) {
      const r = await tg(method, { ...base, [o.type]: signed.signedUrl });
      if (r.ok) {
        const msg = r.result;
        const fid = msg[o.type]?.file_id || msg.document?.file_id || msg.video?.file_id || msg.audio?.file_id;
        return { ok: true, newFileId: fid as string | undefined };
      }
      console.error('send file', r.description);
      if (o.type === 'video') return { ok: false, link: signed.signedUrl };
    }
  }
  return { ok: false };
}

export type BookFileKind = 'pdf' | 'audio' | 'guide' | 'qa' | 'testpdf' | 'trailer';
export const BOOK_FILE_LABEL: Record<BookFileKind, string> = { pdf: '📄 PDF', audio: '🎧 Audio', guide: '📘 Qo‘llanma', qa: '❓ Savol-javob', testpdf: '📝 Test (PDF)', trailer: '🎬 Treyler' };
/** Kitob faylini yuborish */
export async function sendBookFile(chatId: number, book: any, kind: BookFileKind) {
  if (kind === 'audio') {
    // 🎧 Ko'p qismli audio kitob — har qism alohida, tartib bilan
    const parts = await listParts(book.id);
    if (parts.length > 1) {
      let ok = 0;
      for (const p of parts) {
        const cap = `🎧 <b>${esc(book.title)}</b> — ${p.idx}/${parts.length}${p.title ? `\n${esc(p.title)}` : ''}`;
        const r = await sendStored(chatId, { fileId: p.file_id, path: p.path, caption: cap, bucket: 'ka-books', type: 'audio' });
        if (r.newFileId) await admin.from('ka_audio_parts').update({ file_id: r.newFileId }).eq('id', p.id);
        if (r.ok) ok++;
      }
      return ok > 0;
    }
  }
  const sub: Record<string, string> = { guide: 'Qo‘llanma', qa: 'Savol-javoblar', testpdf: 'Test savollari (bosma variant)', trailer: 'Kitob treyleri' };
  const icon = kind === 'audio' ? '🎧' : kind === 'guide' ? '📘' : kind === 'qa' ? '❓' : kind === 'testpdf' ? '📝' : kind === 'trailer' ? '🎬' : '📄';
  const caption = `${icon} <b>${esc(book.title)}</b>${book.author ? ` — ${esc(book.author)}` : ''}${sub[kind] ? `\n${sub[kind]}` : ''}`;
  const r = await sendStored(chatId, {
    fileId: book[`${kind}_file_id`], path: book[`${kind}_path`], caption,
    bucket: kind === 'trailer' ? 'ka-videos' : 'ka-books',
    type: kind === 'audio' ? 'audio' : kind === 'trailer' ? 'video' : 'document'
  });
  if (r.newFileId) await admin.from('ka_books').update({ [`${kind}_file_id`]: r.newFileId }).eq('id', book.id);
  if (!r.ok && r.link) {
    await send(chatId, caption, { reply_markup: { inline_keyboard: [[{ text: '▶️ Ko‘rish', url: r.link }]] } });
    return true;
  }
  return r.ok;
}
