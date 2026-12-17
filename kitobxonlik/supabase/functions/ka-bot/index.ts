// =========================================================
// KITOBXONLIK AKADEMIYASI — Telegram bot (webhook)
//  👤 Ro'yxat (ism, yosh, shahar, telefon)
//  📚 Kitoblar: PDF · audio · qo'llanma → 📝 kitob testi → 🎙 2 daqiqalik audio taqriz → 🎓 sertifikat
//  🏆 Yakuniy yopiq tanlov (vaqtli)  · 👥 Guruhlar: Mini App chati, Jitsi uchrashuvlari
//  💳 Ixtiyoriy pullik a'zolik (chek rasmi → kassir tasdiqlaydi)
//  Xodimlar: /ulash KOD — botni CRM hisobiga bog'lash, /yukla — kitob faylini biriktirish
// =========================================================
import {
  admin, ACADEMY, botToken, DEFAULT_MEMBERSHIP, DEFAULT_RULES, esc, fmtDate, getSecret, getSetting, guestCode, isPaid, meetButton,
  Membership, money, notifyStaff, Rules, send, sha256Hex, siteBase, tg, webhookSecret
} from '../_shared/common.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { orgJoin, orgPremium } from '../_shared/corp.ts';
import { hwMy, hwSubmit } from '../_shared/homework.ts';
import { chapterVoiceFromBot } from '../_shared/chapters.ts';
import { addPart, durFmt, fillDurations, listParts, parsePart, syncFirst, TG_MAX, type Part } from '../_shared/audioparts.ts';
import { kickAudioSync, r2 } from '../_shared/r2.ts';
import { dmIncoming, isDmReply } from '../_shared/chat.ts';
import { attemptQs, drawAttempt, isBankTest, mistakes, scoreAttempt, seenKeys, testSize } from '../_shared/quiz.ts';
import { BOOK_FILE_LABEL, BookFileKind, sendBookFile, sendCertificate, sendStored } from '../_shared/academy.ts';
import { isJuryKind, kindLabel, passText, Q, roundMax, simFinishResult, Stage, VQ } from '../_shared/sim.ts';
import {
  battleAnswer, battleCreate, battleJoin, battleSendQ, CATALOG, catLabel, fcAnswer, fcSendQ, parentsOnStart, PLEDGE_KINDS, prizeFund,
  RELATIONS, rnd, roundName
} from '../_shared/family.ts';

// ---------------- Tugmalar ----------------
const B_BOOKS = '📚 Kitoblar';
const B_AUDIO = '🎧 Audio kitoblar';
const B_PDF = '📄 PDF kitoblar';
const B_COURSE = '🎓 Tayyorlov kurslari';
const B_NIZOM = '📜 Tanlov nizomi';
const B_TLIST = '📋 Tanlov kitoblari';
const B_ADMIN = '🛠 Admin panel';
const B_SIM = '🏁 Sinov tanlovi';
const B_VIDEO = '🎬 Video darslar';
const B_TESTS = '📝 Testlar';
const B_GROUPS = '👥 Guruhlarim';
const B_CONTESTS = '🏆 Tanlovlar';
const B_RESULTS = '🏅 Natijalarim';
const OLD_RESULTS = '🎓 Natijalarim';
const B_MEMBER = '💳 A’zolik';
const B_HELP = 'ℹ️ Yordam';
const B_CATALOG = '🗂 Katalog';
const B_BATTLE = '⚔️ Jang';
const B_FAMILY = '👨‍👩‍👧 1+3 Oila';
const B_LIB = '🏛 Kutubxona';
const B_LESSON = '🎥 Onlayn dars';
const B_APP = '📱 Ilova';
const B_CANCEL = '❌ Bekor qilish';
const B_PHONE = '📱 Raqamni yuborish';

const kb = (rows: string[][]) => ({ keyboard: rows.map(r => r.map(text => ({ text }))), resize_keyboard: true });
const CANCEL_KB = kb([[B_CANCEL]]);

// Joriy so'rov egasi — menyu adminligini o'zi aniqlashi uchun (har bir yangilanish alohida kontekst)
const REQ = new AsyncLocalStorage<{ tgId: number; adm?: Promise<boolean> }>();
async function menu(adminKb?: boolean) {
  if (adminKb === undefined) {
    const c = REQ.getStore();
    if (c?.tgId) { c.adm ??= getStaff(c.tgId).then(st => isAdmin(c.tgId, st)).catch(() => false); adminKb = await c.adm; }
  }
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  return kb([[B_LESSON, B_APP], [B_CATALOG, B_AUDIO, B_PDF], [B_BATTLE, B_FAMILY, B_VIDEO], [B_SIM, B_CONTESTS, B_TESTS], [B_NIZOM, B_TLIST, B_RESULTS], [B_GROUPS, B_COURSE, B_LIB], ms.enabled ? [B_MEMBER, B_HELP] : [B_HELP], ...(adminKb ? [[B_ADMIN]] : [])]);
}

// ---------------- Yosh toifasi ----------------
type AgeRange = { min: number; max: number; title: string };
const DEFAULT_AGE: AgeRange = { min: 20, max: 30, title: 'Yosh kitobxon' };
const ageOf = (birthYear: number) => new Date().getFullYear() - birthYear;
async function ageCheck(birthYear: number) {
  const r = await getSetting<AgeRange>('ageRange', DEFAULT_AGE);
  const age = ageOf(birthYear);
  return { ok: age >= r.min && age <= r.max, age, r };
}

// ---------------- Holat ----------------
type Session = { step: string | null; data: Record<string, any> };
async function getSession(chatId: number): Promise<Session> {
  const { data } = await admin.from('ka_bot_sessions').select('step,data').eq('chat_id', chatId).maybeSingle();
  return { step: data?.step ?? null, data: (data?.data as Record<string, any>) || {} };
}
async function setSession(chatId: number, step: string | null, data: Record<string, any> = {}) {
  await admin.from('ka_bot_sessions').upsert({ chat_id: chatId, step, data, updated_at: new Date().toISOString() });
}

async function getMember(tgId: number) {
  const { data } = await admin.from('ka_members').select('*').eq('tg_user_id', tgId).maybeSingle();
  return data as any;
}
async function getStaff(tgId: number) {
  const { data } = await admin.from('ka_staff').select('id,role,full_name').eq('tg_user_id', tgId).maybeSingle();
  return data as any;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const normPhone = (t: string) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 9 ? '+998' + d.slice(-9) : null; };

async function membershipBlock(chatId: number) {
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  await send(chatId, `🔒 Bu bo‘lim <b>pullik a’zolar</b> uchun.\n\n💳 A’zolik: <b>${money(ms.price)}</b> / ${ms.days} kun.\nBatafsil: “${B_MEMBER}” bo‘limi.`, {
    reply_markup: { inline_keyboard: [[{ text: '💳 A’zolik haqida', callback_data: 'pay' }]] }
  });
}

// =========================================================
// Ro'yxatdan o'tish
// =========================================================
async function startRegistration(chatId: number, extra: Record<string, any> = {}) {
  await setSession(chatId, 'reg_name', extra);
  const r = await getSetting<AgeRange>('ageRange', DEFAULT_AGE);
  await send(chatId, `👋 <b>${ACADEMY}</b> botiga xush kelibsiz!\n\n🏆 «${esc(r.title)}» tanlovi — hozircha <b>${r.min}–${r.max} yoshdagilar</b> uchun.\n🎧 Audio va 📄 PDF kitoblarni yuklab oling, 🎓 tayyorlov kurslariga yoziling.\n\nRo‘yxatdan o‘tamiz. <b>Familiya va ismingizni</b> yozing:`, { reply_markup: CANCEL_KB });
}

async function finishRegistration(chatId: number, m: any, s: Session, phone: string) {
  // Kutubxonada oldindan formulyar ochilgan bo'lsa (telefon bo'yicha) — o'sha yozuvni botga bog'laymiz
  const tail = String(phone).replace(/\D/g, '').slice(-9);
  if (tail.length === 9) {
    const { data: offline } = await admin.from('ka_members').select('id,phone').is('tg_user_id', null).not('phone', 'is', null).limit(10000);
    const hit = (offline || []).find(x => String(x.phone).replace(/\D/g, '').slice(-9) === tail);
    if (hit) {
      const { data: had } = await admin.from('ka_members').select('id').eq('tg_user_id', m.from.id).maybeSingle();
      if (!had) await admin.from('ka_members').update({ tg_user_id: m.from.id }).eq('id', hit.id).is('tg_user_id', null);
    }
  }
  const { data: mem, error } = await admin.from('ka_members').upsert({
    tg_user_id: m.from.id, chat_id: chatId, tg_username: m.from.username || null,
    full_name: s.data.name, age: s.data.age || null, birth_year: s.data.birthYear || null, grade: s.data.grade || null, city: s.data.city || null, phone
  }, { onConflict: 'tg_user_id' }).select('*').single();
  if (error) { console.error(error); return void send(chatId, '⚠️ Saqlab bo‘lmadi, qayta urinib ko‘ring: /start'); }
  await setSession(chatId, null);
  await send(chatId, `✅ <b>${esc(mem.full_name)}</b>, siz akademiya a’zosisiz!\n\n📚 “${B_BOOKS}” — kitobni tanlang, o‘qing va test topshiring.\n👥 “${B_GROUPS}” — kitobxonlik guruhlari, chat va onlayn uchrashuvlar.`, { reply_markup: await menu() });
  await notifyStaff(`👤 Yangi a’zo: <b>${esc(mem.full_name)}</b>${mem.age ? `, ${mem.age} yosh` : ''}${mem.city ? `, ${esc(mem.city)}` : ''} · ${esc(phone)}${m.from.username ? ` · @${esc(m.from.username)}` : ''}`, ['admin']);
  if (s.data.pendingGroup) await joinByCode(chatId, mem, s.data.pendingGroup);
  if (s.data.pendingBattle) await battleByCode(chatId, mem, s.data.pendingBattle);
  if (s.data.pendingOrg) await orgStart(chatId, mem, s.data.pendingOrg);
}

// =========================================================
// 📚 Kitoblar
// =========================================================
const PAGE = 8;
async function showBooks(chatId: number, page = 0, messageId?: number) {
  const { data: books, count } = await admin.from('ka_books').select('id,title,author,premium', { count: 'exact' })
    .eq('active', true).order('sort').order('id', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
  if (!books?.length) return void send(chatId, '📚 Hozircha kitoblar qo‘shilmagan.');
  const rows: any[] = books.map(b => [{ text: `${b.premium ? '🔒 ' : ''}${b.title}${b.author ? ` — ${b.author}` : ''}`.slice(0, 60), callback_data: `bk:${b.id}` }]);
  const nav: any[] = [];
  if (page > 0) nav.push({ text: '⬅️', callback_data: `bp:${page - 1}` });
  if ((count || 0) > (page + 1) * PAGE) nav.push({ text: '➡️', callback_data: `bp:${page + 1}` });
  if (nav.length) rows.push(nav);
  const text = `📚 <b>Kitoblar</b> (${count})\nKitobni tanlang:`;
  if (messageId) await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } });
  else await send(chatId, text, { reply_markup: { inline_keyboard: rows } });
}

async function showBook(chatId: number, member: any, bookId: number) {
  const { data: b } = await admin.from('ka_books').select('*').eq('id', bookId).eq('active', true).maybeSingle();
  if (!b) return void send(chatId, 'Kitob topilmadi.');
  const [{ data: test }, { data: comp }] = await Promise.all([
    admin.from('ka_tests').select('id,questions,draw_mcq,draw_text').eq('book_id', bookId).eq('kind', 'book').eq('active', true).order('id', { ascending: false }).limit(1).maybeSingle(),
    admin.from('ka_completions').select('id').eq('member_id', member.id).eq('book_id', bookId).eq('kind', 'book').maybeSingle()
  ]);
  const rows: any[] = [];
  const files: any[] = [];
  if (b.pdf_file_id || b.pdf_path) files.push({ text: '📄 PDF', callback_data: `f:${b.id}:pdf` });
  if (b.audio_file_id || b.audio_path) files.push({ text: '🎧 Audio', callback_data: `f:${b.id}:audio` });
  if (files.length) rows.push(files);
  if (b.trailer_file_id || b.trailer_path) rows.push([{ text: '🎬 Treylerni ko‘rish', callback_data: `f:${b.id}:trailer` }]);
  else if (b.trailer_url) rows.push([{ text: '🎬 Treylerni ko‘rish', url: b.trailer_url }]);
  if (b.guide || b.guide_file_id || b.guide_path) rows.push([{ text: '📘 Qo‘llanma', callback_data: `gd:${b.id}` }]);
  const extra = extraFileButtons(b);
  if (extra.length) rows.push(extra);
  if (comp) rows.push([{ text: '🎓 Sertifikatni olish', callback_data: `ct:${comp.id}` }]);
  else if (test && (test.questions as any[])?.length) rows.push([{ text: `📝 Testni boshlash (${testSize(test)} savol)`, callback_data: `tb:${b.id}` }]);
  rows.push([{ text: '⬅️ Kitoblar', callback_data: 'bp:0' }]);
  const text = `📖 <b>${esc(b.title)}</b>${b.author ? `\n✍️ ${esc(b.author)}` : ''}${b.category ? `\n🏷 ${esc(b.category)}` : ''}${b.pages ? ` · ${b.pages} bet` : ''}` +
    `${b.premium ? '\n🔒 Pullik a’zolar uchun' : ''}${b.description ? `\n\n${esc(b.description).slice(0, 700)}` : ''}` +
    `${comp ? '\n\n✅ Siz bu kitobni yakunlagansiz.' : '\n\n<i>Yo‘l: o‘qing → test → 🎙 audio taqriz → 🎓 sertifikat</i>'}`;
  if (b.cover_url) {
    const r = await tg('sendPhoto', { chat_id: chatId, photo: b.cover_url, caption: text.slice(0, 1020), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } });
    if (r.ok) return;
  }
  await send(chatId, text, { reply_markup: { inline_keyboard: rows } });
}

/** ❓ Savol-javob va 📝 Test PDF tugmalari */
function extraFileButtons(b: any) {
  const out: any[] = [];
  if (b.qa_file_id || b.qa_path) out.push({ text: '❓ Savol-javob', callback_data: `f:${b.id}:qa` });
  if (b.testpdf_file_id || b.testpdf_path) out.push({ text: '📝 Test (PDF)', callback_data: `f:${b.id}:testpdf` });
  return out;
}

async function bookFile(chatId: number, member: any, bookId: number, kind: BookFileKind) {
  if (!BOOK_FILE_LABEL[kind]) return;
  const { data: b } = await admin.from('ka_books').select('*').eq('id', bookId).eq('active', true).maybeSingle();
  if (!b) return void send(chatId, 'Kitob topilmadi.');
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  if (b.premium && !(isPaid(member, ms) || await orgPremium(member))) return membershipBlock(chatId);
  await tg('sendChatAction', { chat_id: chatId, action: kind === 'audio' ? 'upload_voice' : kind === 'trailer' ? 'upload_video' : 'upload_document' });
  const ok = await sendBookFile(chatId, b, kind);
  if (!ok) return void send(chatId, '⚠️ Fayl hali yuklanmagan yoki juda katta. Administratorga xabar berdik.');
  if (kind === 'pdf' || kind === 'audio') {
    const { count: before } = await admin.from('ka_book_opens').select('book_id', { count: 'exact', head: true }).eq('member_id', member.id).eq('book_id', bookId).in('kind', ['pdf', 'audio']);
    if (!before) await parentsOnStart(member.id, bookId).catch(e => console.error('parents start', e));
  }
  await admin.from('ka_book_opens').insert({ member_id: member.id, book_id: bookId, kind });
  // Kitob (PDF/audio) olinganda — shu kitobning savol-javob va test PDF'larini taklif qilish
  if (kind === 'pdf' || kind === 'audio') {
    const extra = extraFileButtons(b);
    if (extra.length) await send(chatId, `📚 «${esc(b.title)}» bo‘yicha tayyorgarlik materiallari:`, { reply_markup: { inline_keyboard: [extra] } });
  }
}

async function showGuide(chatId: number, member: any, bookId: number) {
  const { data: b } = await admin.from('ka_books').select('*').eq('id', bookId).maybeSingle();
  if (!b) return;
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  if (b.premium && !(isPaid(member, ms) || await orgPremium(member))) return membershipBlock(chatId);
  if (b.guide) {
    // Telegram xabar chegarasi 4096 belgi
    const text = `📘 <b>${esc(b.title)} — qo‘llanma</b>\n\n${esc(b.guide)}`;
    for (let i = 0; i < text.length; i += 3900) await send(chatId, text.slice(i, i + 3900));
  }
  if (b.guide_file_id || b.guide_path) await sendBookFile(chatId, b, 'guide');
  await admin.from('ka_book_opens').insert({ member_id: member.id, book_id: bookId, kind: 'guide' });
  const { data: test } = await admin.from('ka_tests').select('id').eq('book_id', bookId).eq('kind', 'book').eq('active', true).limit(1).maybeSingle();
  if (test) await send(chatId, 'Tayyormisiz? 👇', { reply_markup: { inline_keyboard: [[{ text: '📝 Testni boshlash', callback_data: `tb:${bookId}` }]] } });
}

// =========================================================
// 📝 Testlar
// =========================================================
async function showTests(chatId: number, member: any) {
  const { data: tests } = await admin.from('ka_tests').select('id,title,book_id,questions').eq('kind', 'book').eq('active', true).not('book_id', 'is', null).order('id', { ascending: false }).limit(40);
  const { data: comps } = await admin.from('ka_completions').select('book_id').eq('member_id', member.id).eq('kind', 'book');
  const done = new Set((comps || []).map(c => c.book_id));
  const seen = new Set<number>();
  const rows: any[] = [];
  (tests || []).forEach(t => {
    if (seen.has(t.book_id) || !(t.questions as any[])?.length) return;
    seen.add(t.book_id);
    rows.push([{ text: `${done.has(t.book_id) ? '✅' : '📝'} ${t.title}`.slice(0, 60), callback_data: done.has(t.book_id) ? `bk:${t.book_id}` : `tb:${t.book_id}` }]);
  });
  const { data: mixes } = await admin.from('ka_tests').select('id,title,draw_mcq,draw_text').eq('kind', 'mix').eq('active', true).order('id', { ascending: false });
  (mixes || []).reverse().forEach(t => rows.unshift([{ text: `🎲 ${t.title} (${(t.draw_mcq || 0) + (t.draw_text || 0)} savol)`.slice(0, 60), callback_data: `tm:${t.id}` }]));
  if (!rows.length) return void send(chatId, '📝 Hozircha faol testlar yo‘q.');
  await send(chatId, '📝 <b>Kitob testlari</b>\nKitobni o‘qib bo‘lgach testni boshlang. O‘tsangiz — 🎙 audio taqriz yuborasiz.', { reply_markup: { inline_keyboard: rows } });
}

async function startBookTest(chatId: number, member: any, bookId: number) {
  const rules = await getSetting<Rules>('rules', DEFAULT_RULES);
  const { data: test } = await admin.from('ka_tests').select('*').eq('book_id', bookId).eq('kind', 'book').eq('active', true).order('id', { ascending: false }).limit(1).maybeSingle();
  if (!test || !(test.questions as any[])?.length) return void send(chatId, 'Bu kitob uchun test hali tayyor emas.');
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  const { data: book } = await admin.from('ka_books').select('premium,title').eq('id', bookId).maybeSingle();
  if ((test.premium || book?.premium) && !(isPaid(member, ms) || await orgPremium(member))) return membershipBlock(chatId);

  const { data: comp } = await admin.from('ka_completions').select('id').eq('member_id', member.id).eq('book_id', bookId).eq('kind', 'book').maybeSingle();
  if (comp) return void send(chatId, '✅ Siz bu kitobni allaqachon yakunlagansiz.', { reply_markup: { inline_keyboard: [[{ text: '🎓 Sertifikat', callback_data: `ct:${comp.id}` }]] } });

  const { data: atts } = await admin.from('ka_attempts').select('id,status,passed,current').eq('test_id', test.id).eq('member_id', member.id).order('id', { ascending: false });
  const passed = (atts || []).find(a => a.passed);
  if (passed) {
    const { data: rv } = await admin.from('ka_reviews').select('status').eq('attempt_id', passed.id).order('id', { ascending: false }).limit(1).maybeSingle();
    if (!rv || rv.status === 'Qayta' || (rv.status === 'Baholandi')) return askReview(chatId, passed.id, bookId, true);
    return void send(chatId, '⏳ Testdan o‘tgansiz, audio taqrizingiz ustoz tomonidan tekshirilmoqda.');
  }
  const open = (atts || []).find(a => a.status === 'in_progress');
  if (open) return sendQuestion(chatId, open.id);
  const doneCount = (atts || []).filter(a => a.status === 'done').length;
  const maxA = test.max_attempts || rules.maxAttempts;
  if (doneCount >= maxA) return void send(chatId, `⛔ Urinishlar tugadi (${maxA} ta). Ustozingizga murojaat qiling.`);
  let qset = null;
  if (isBankTest(test)) {
    // Kitobxonga avval berilgan savollar qayta berilmaydi (shu kitobning barcha testlari bo'yicha)
    const { data: bt } = await admin.from('ka_tests').select('id').eq('book_id', bookId).eq('kind', 'book');
    const { data: prev } = await admin.from('ka_attempts').select('qset').eq('member_id', member.id).in('test_id', (bt || []).map(x => x.id)).not('qset', 'is', null);
    qset = drawAttempt(test, seenKeys(prev || []));
  }
  const total = qset ? qset.length : (test.questions as any[]).length;
  const { data: at, error } = await admin.from('ka_attempts').insert({ test_id: test.id, member_id: member.id, total, qset }).select('id').single();
  if (error) return void send(chatId, '⚠️ Testni boshlab bo‘lmadi.');
  const nText = (qset || []).filter((q: any) => q.t === 1).length;
  const how = nText ? `🔘 <b>${total - nText}</b> ta savolda javobni tugma bilan tanlaysiz\n✍️ <b>${nText}</b> ta savolga javobni o‘zingiz yozib yuborasiz (qisqa: ism, joy, raqam…)` : 'Javobni tugma bilan tanlang 👇';
  await send(chatId, `📝 <b>${esc(test.title)}</b>\n${total} ta savol${test.time_limit_min ? ` · ⏱ <b>${test.time_limit_min} daqiqa</b>` : ''} · o‘tish chegarasi <b>${test.pass_pct}%</b> · urinish ${doneCount + 1}/${maxA}${qset ? '\n🎲 Savollar har safar bazadan tasodifiy tanlanadi' : ''}\n\n${how}${test.time_limit_min ? `\n\n⏱ Vaqt hozirdan boshlandi. ${test.time_limit_min} daqiqa tugagach test avtomatik yakunlanadi.` : ''}`);
  await sendQuestion(chatId, at.id);
}

// 🎲 Aralash test: barcha kitoblar bazasidan tasodifiy savollar, ko'rilganlari qaytmaydi
async function startMix(chatId: number, member: any, testId: number) {
  const { data: t } = await admin.from('ka_tests').select('*').eq('id', testId).eq('kind', 'mix').eq('active', true).maybeSingle();
  if (!t) return void send(chatId, 'Test topilmadi.');
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  if (t.premium && !(isPaid(member, ms) || await orgPremium(member))) return membershipBlock(chatId);
  if (t.guard !== false) {
    const app = await getSetting<string>('miniAppUrl', '');
    if (app) return void send(chatId, `🛡 <b>${esc(t.title)}</b> himoyalangan test — u ilova ichida ishlanadi.\n\n⏱ Har bir savolga vaqt beriladi, ilovadan chiqib ketish hisobga olinadi. Halol ishlang — bilim o‘zingizniki! 💪`, { reply_markup: { inline_keyboard: [[{ text: '🎲 Ilovada boshlash', web_app: { url: app } }]] } });
  }
  const { data: atts } = await admin.from('ka_attempts').select('id,status,qset').eq('test_id', t.id).eq('member_id', member.id).order('id', { ascending: false });
  const open = (atts || []).find(a => a.status === 'in_progress');
  if (open) return sendQuestion(chatId, open.id);
  const doneCount = (atts || []).filter(a => a.status === 'done').length;
  if (doneCount >= (t.max_attempts || 20)) return void send(chatId, `⛔ Bu testda urinishlar tugadi (${t.max_attempts} ta).`);
  const { data: src } = await admin.from('ka_tests').select('book_id,questions,book:ka_books(title)').eq('kind', 'book').eq('active', true).not('draw_mcq', 'is', null);
  const seenBooks = new Set<number>();
  const bank = (src || []).filter(x => !seenBooks.has(x.book_id) && seenBooks.add(x.book_id))
    .flatMap((x: any) => ((x.questions as any[]) || []).map(q => ({ ...q, b: x.book?.title || '' })));
  if (bank.length < 10) return void send(chatId, 'Savollar bazasi hali tayyor emas.');
  const qset = drawAttempt(t, seenKeys(atts || []), bank);
  const { data: at, error } = await admin.from('ka_attempts').insert({ test_id: t.id, member_id: member.id, total: qset.length, qset }).select('id').single();
  if (error) return void send(chatId, '⚠️ Testni boshlab bo‘lmadi.');
  const nText = qset.filter((q: any) => q.t === 1).length;
  await send(chatId, `🎲 <b>${esc(t.title)}</b>\n${qset.length} ta savol · ${seenBooks.size} ta kitobdan${t.time_limit_min ? ` · ⏱ <b>${t.time_limit_min} daqiqa</b>` : ''} · o‘tish chegarasi <b>${t.pass_pct}%</b> · urinish ${doneCount + 1}/${t.max_attempts}\n\n🔘 <b>${qset.length - nText}</b> ta savolda javobni tugma bilan tanlaysiz\n✍️ <b>${nText}</b> ta savolga javobni o‘zingiz yozasiz\n\n♻️ Ishlagan savollaringiz keyingi urinishlarda qaytib tushmaydi.${t.time_limit_min ? `\n⏱ Vaqt tugagach test avtomatik yakunlanadi.` : ''}`);
  await sendQuestion(chatId, at.id);
}

async function startContest(chatId: number, member: any, testId: number) {
  const { data: t } = await admin.from('ka_tests').select('*').eq('id', testId).eq('kind', 'contest').eq('active', true).maybeSingle();
  if (!t) return void send(chatId, 'Tanlov topilmadi.');
  const now = Date.now();
  if (t.opens_at && new Date(t.opens_at).getTime() > now) return void send(chatId, `⏳ Tanlov <b>${fmtDate(t.opens_at)}</b> da ochiladi.`);
  if (t.closes_at && new Date(t.closes_at).getTime() < now) return void send(chatId, '⌛ Tanlov yopilgan.');
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  if (t.premium && !(isPaid(member, ms) || await orgPremium(member))) return membershipBlock(chatId);
  const { data: atts } = await admin.from('ka_attempts').select('id,status').eq('test_id', testId).eq('member_id', member.id);
  const open = (atts || []).find(a => a.status === 'in_progress');
  if (open) return sendQuestion(chatId, open.id);
  if ((atts || []).length) return void send(chatId, '✅ Siz bu tanlovda qatnashgansiz. Natijalar e’lon qilinganda xabar beramiz.');
  const { data: at } = await admin.from('ka_attempts').insert({ test_id: testId, member_id: member.id, total: (t.questions as any[]).length }).select('id').single();
  await send(chatId, `🏆 <b>${esc(t.title)}</b>\n${(t.questions as any[]).length} ta savol${t.time_limit_min ? ` · ⏱ <b>${t.time_limit_min} daqiqa</b>` : ''}\n\n🔒 Yopiq test: to‘g‘ri javoblar va natijalar tanlov yakunida e’lon qilinadi. Faqat <b>bitta urinish</b>. Omad!`);
  await sendQuestion(chatId, at!.id);
}

// ⏱ Test vaqti: time_limit_min bo'lsa urinish boshlangandan shuncha daqiqa (+5 s tarmoq zaxirasi)
const attemptDeadline = (t: any, at: any) => (t.time_limit_min ? new Date(at.started_at).getTime() + t.time_limit_min * 60000 + 5000 : Infinity);
const timeLeft = (t: any, at: any) => {
  const ms = attemptDeadline(t, at) - 5000 - Date.now();
  if (!isFinite(ms)) return '';
  const m = Math.max(0, Math.floor(ms / 60000)), sec = Math.max(0, Math.floor(ms / 1000) % 60);
  return ` · ⏱ ${m}:${String(sec).padStart(2, '0')} qoldi`;
};

// 🛡 Har bir savolga vaqt (q_sec_mcq / q_sec_text); q_at — savol berilgan vaqt
const qLimitSec = (t: any, q: any) => (q?.t === 1 ? t?.q_sec_text : t?.q_sec_mcq) || 0;
const qLate = (t: any, at: any, q: any) => { const l = qLimitSec(t, q); return !!(l && at.q_at && Date.now() > new Date(at.q_at).getTime() + l * 1000 + 4000); };

function questionText(t: any, at: any, q: any, idx: number, n = (t.questions as any[]).length) {
  let timer = '';
  timer = timeLeft(t, at);
  const ql = qLimitSec(t, q);
  if (ql) timer += ` · ⏳ bu savolga <b>${ql} soniya</b>`;
  return `${t.kind === 'contest' ? '🏆' : t.kind === 'mix' ? '🎲' : '📝'} <b>${esc(t.title)}</b>\nSavol <b>${idx + 1}/${n}</b>${timer}${q.b ? `\n📖 <i>${esc(q.b)}</i>` : ''}\n\n<b>${esc(q.q)}</b>\n\n` +
    (q.t === 1 ? '✍️ <i>Javobni yozib yuboring</i> (bir necha so‘z yetarli)' : (q.o as string[]).map((o, i) => `${LETTERS[i]}) ${esc(o)}`).join('\n'));
}

async function sendQuestion(chatId: number, attemptId: number, messageId?: number) {
  const { data: at } = await admin.from('ka_attempts').select('*, test:ka_tests(*)').eq('id', attemptId).maybeSingle();
  if (!at || at.status !== 'in_progress') return;
  const t = at.test;
  const qs = attemptQs(at);
  if (at.current >= qs.length) return finishAttempt(chatId, at, messageId);
  if (Date.now() > attemptDeadline(t, at)) return finishAttempt(chatId, at, messageId, true);
  const q = qs[at.current];
  if (!at.q_at || Number((at.flags as any)?.qi ?? -1) !== at.current) {
    const nowIso = new Date().toISOString();
    await admin.from('ka_attempts').update({ q_at: nowIso, flags: { ...((at.flags as any) || {}), qi: at.current } }).eq('id', at.id);
    at.q_at = nowIso;
  }
  const PROTECT = { protect_content: true }; // nusxalash va forward qilish yopiq
  if (q.t === 1) {
    // ✍️ Yozma savol: keyingi matnli xabar shu savolga javob hisoblanadi
    if (messageId) await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    await setSession(chatId, 'test_text', { attemptId: at.id, idx: at.current });
    return void send(chatId, questionText(t, at, q, at.current, qs.length), { ...PROTECT, reply_markup: { inline_keyboard: [[{ text: '⏭ Bilmayman — keyingisi', callback_data: `ts:${at.id}:${at.current}` }]] } });
  }
  const buttons = (q.o as string[]).map((_, i) => ({ text: LETTERS[i], callback_data: `an:${at.id}:${at.current}:${i}` }));
  const markup = { inline_keyboard: [buttons] };
  const text = questionText(t, at, q, at.current, qs.length);
  if (messageId) {
    const r = await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: markup });
    if (r.ok) return;
  }
  await send(chatId, text, { ...PROTECT, reply_markup: markup });
}

async function onAnswer(chatId: number, member: any, attemptId: number, qIdx: number, opt: number, messageId: number) {
  const { data: at } = await admin.from('ka_attempts').select('*, test:ka_tests(*)').eq('id', attemptId).eq('member_id', member.id).maybeSingle();
  if (!at || at.status !== 'in_progress' || at.current !== qIdx) return; // eski tugma / qayta bosish
  const t = at.test;
  // Tanlov vaqti tugaganmi
  const deadline = attemptDeadline(t, at);
  const closes = t.closes_at ? new Date(t.closes_at).getTime() : Infinity;
  if (Date.now() > Math.min(deadline, closes + 60000)) return finishAttempt(chatId, at, messageId, true);
  if (attemptQs(at)[qIdx]?.t === 1) return;
  const answers = [...(at.answers as number[])];
  const late = qLate(t, at, attemptQs(at)[qIdx]);
  answers[qIdx] = late ? (null as any) : opt;
  const lateFlags = late ? { flags: { ...((at.flags as any) || {}), late: [...((at.flags as any)?.late || []), qIdx] } } : {};
  if (late) await send(chatId, '⏳ Bu savolga vaqt tugagan edi — javob hisobga olinmadi.');
  const { data: upd } = await admin.from('ka_attempts').update({ answers, current: qIdx + 1, ...lateFlags })
    .eq('id', at.id).eq('current', qIdx).select('id');
  if (!upd?.length) return;
  await sendQuestion(chatId, at.id, messageId);
}

// ✍️ Yozma javob (yoki «Bilmayman» — bo'sh javob)
async function onTextAnswer(chatId: number, member: any, attemptId: number, qIdx: number, text: string, messageId?: number) {
  const { data: at } = await admin.from('ka_attempts').select('*, test:ka_tests(*)').eq('id', attemptId).eq('member_id', member.id).maybeSingle();
  if (!at || at.status !== 'in_progress' || at.current !== qIdx) return;
  if (attemptQs(at)[qIdx]?.t !== 1) return;
  if (Date.now() > attemptDeadline(at.test, at)) { await setSession(chatId, null); return finishAttempt(chatId, at, messageId, true); }
  const answers = [...((at.answers as any[]) || [])];
  const late = qLate(at.test, at, attemptQs(at)[qIdx]);
  answers[qIdx] = late ? '' : String(text || '').slice(0, 200);
  if (late) await send(chatId, '⏳ Bu savolga vaqt tugagan edi — javob hisobga olinmadi.');
  const lateFlags = late ? { flags: { ...((at.flags as any) || {}), late: [...((at.flags as any)?.late || []), qIdx] } } : {};
  const { data: upd } = await admin.from('ka_attempts').update({ answers, current: qIdx + 1, ...lateFlags }).eq('id', at.id).eq('current', qIdx).select('id');
  if (!upd?.length) return;
  await setSession(chatId, null);
  if (messageId) await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  await sendQuestion(chatId, at.id);
}

async function finishAttempt(chatId: number, at: any, messageId?: number, timeout = false) {
  const t = at.test;
  const qs = attemptQs(at);
  const answers = (at.answers as any[]) || [];
  const correct = scoreAttempt(qs, answers);
  const pct = qs.length ? Math.round((correct / qs.length) * 100) : 0;
  const passed = (t.kind === 'book' || t.kind === 'mix') && pct >= (t.pass_pct ?? 70);
  const finished = new Date();
  const { data: upd } = await admin.from('ka_attempts').update({
    status: 'done', correct, total: qs.length, pct, passed, finished_at: finished.toISOString(),
    duration_sec: Math.round((finished.getTime() - new Date(at.started_at).getTime()) / 1000)
  }).eq('id', at.id).eq('status', 'in_progress').select('id');
  if (!upd?.length) return;
  if (messageId) await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }).catch(() => {});

  if (t.kind === 'contest') {
    return void send(chatId, `${timeout ? '⏱ Vaqt tugadi. ' : ''}✅ <b>Javoblaringiz qabul qilindi!</b>\n\n🏆 ${esc(t.title)}\nJavob berilgan savollar: ${answers.filter(a => a !== null && a !== undefined).length}/${qs.length}\n\n🔒 Natijalar va g‘oliblar tanlov yakunida e’lon qilinadi, sertifikatingiz shu yerga keladi.`, { reply_markup: await menu() });
  }
  if (timeout) await send(chatId, `⏱ <b>Vaqt tugadi!</b> Test avtomatik yakunlandi — javob berilmagan savollar xato hisoblandi.`);
  // ❌ Xatolar tahlili: savol, kitobxon javobi va to'g'ri javob
  const bad = mistakes(qs, answers);
  if (bad.length) {
    const lines = bad.map(x => `<b>${x.n}.</b> ${x.b ? `<i>[${esc(x.b)}]</i> ` : ''}${esc(x.q.slice(0, 160))}\n   ❌ ${x.given ? esc(x.given.slice(0, 120)) : '<i>javob berilmagan</i>'}\n   ✅ <b>${esc(x.right.slice(0, 200))}</b>`);
    let chunk = `📋 <b>Xatolaringiz</b> — ${bad.length} ta (${correct}/${qs.length} to‘g‘ri)\n`;
    for (const l of lines) {
      if (chunk.length + l.length > 3800) { await send(chatId, chunk); chunk = ''; }
      chunk += '\n' + l + '\n';
    }
    if (chunk.trim()) await send(chatId, chunk);
  } else await send(chatId, `🌟 <b>Barcha javoblar to‘g‘ri!</b> (${correct}/${qs.length})`);
  if (t.kind === 'mix') {
    const rules0 = await getSetting<Rules>('rules', DEFAULT_RULES);
    let bonus = '';
    if (passed) {
      // Reytingga ball: faqat birinchi muvaffaqiyatli urinish uchun
      const { data: c0 } = await admin.from('ka_completions').select('id').eq('member_id', at.member_id).eq('test_id', t.id).eq('kind', 'mix').maybeSingle();
      if (!c0) {
        await admin.from('ka_completions').insert({ member_id: at.member_id, test_id: t.id, kind: 'mix', title: t.title, test_pct: pct, points: 10, passed: true });
        bonus = '\n🏅 Reytingga <b>+10 ball</b> qo‘shildi!';
      }
    }
    const { count } = await admin.from('ka_attempts').select('id', { count: 'exact', head: true }).eq('test_id', t.id).eq('member_id', at.member_id).eq('status', 'done');
    const left = (t.max_attempts || rules0.maxAttempts) - (count || 0);
    return void send(chatId, `${passed ? '🎉 <b>Testdan o‘tdingiz!</b>' : '😔 Bu safar o‘tmadi.'}\nNatija: <b>${correct}/${qs.length}</b> (${pct}%) · chegara ${t.pass_pct}%${bonus}\n\n♻️ Keyingi urinishda boshqa — yangi savollar tushadi.${left > 0 ? ` Qolgan urinishlar: <b>${left}</b>.` : ''}`, {
      reply_markup: left > 0 ? { inline_keyboard: [[{ text: '🎲 Yana ishlash', callback_data: `tm:${t.id}` }]] } : undefined
    });
  }
  if (passed) {
    await send(chatId, `🎉 <b>Testdan o‘tdingiz!</b>\nNatija: <b>${correct}/${qs.length}</b> (${pct}%)`);
    return askReview(chatId, at.id, t.book_id);
  }
  const rules = await getSetting<Rules>('rules', DEFAULT_RULES);
  const { count } = await admin.from('ka_attempts').select('id', { count: 'exact', head: true }).eq('test_id', t.id).eq('member_id', at.member_id).eq('status', 'done');
  const left = (t.max_attempts || rules.maxAttempts) - (count || 0);
  await send(chatId, `😔 Natija: <b>${correct}/${qs.length}</b> (${pct}%). O‘tish uchun ${t.pass_pct}% kerak.\n\n📖 Kitobni yana bir bor ko‘rib chiqing.${left > 0 ? ` Qolgan urinishlar: <b>${left}</b>.` : ' Urinishlar tugadi — ustozingizga murojaat qiling.'}`, {
    reply_markup: left > 0 ? { inline_keyboard: [[{ text: '🔁 Qayta topshirish', callback_data: `tb:${t.book_id}` }], [{ text: '📘 Qo‘llanma', callback_data: `gd:${t.book_id}` }]] } : undefined
  });
}

// =========================================================
// 🎙 Audio taqriz
// =========================================================
async function askReview(chatId: number, attemptId: number, bookId: number, again = false) {
  const rules = await getSetting<Rules>('rules', DEFAULT_RULES);
  await setSession(chatId, 'review_voice', { attemptId, bookId });
  await send(chatId, `🎙 ${again ? 'Endi' : 'Keyingi qadam:'} kitob haqida <b>audio taqriz</b> yuboring.\n\n⏱ Davomiyligi: <b>${rules.audioMinSec}–${rules.audioMaxSec} soniya</b> (ovozli xabar)\n💡 Nimalar haqida gapirish mumkin:\n• kitob nima haqida (qisqacha)\n• sizga yoqqan qahramon va nega\n• asosiy g‘oya va siz uchun xulosa\n\nUstoz baholagach, 🎓 sertifikatingiz shu yerga keladi.`, { reply_markup: CANCEL_KB });
}

async function onReviewVoice(chatId: number, member: any, s: Session, m: any) {
  const rules = await getSetting<Rules>('rules', DEFAULT_RULES);
  const v = m.voice || m.audio;
  if (!v) return void send(chatId, `🎙 Iltimos, <b>ovozli xabar</b> yuboring (${rules.audioMinSec}–${rules.audioMaxSec} soniya).`);
  const dur = Number(v.duration || 0);
  if (dur < rules.audioMinSec) return void send(chatId, `⏱ Taqriz juda qisqa (${dur} s). Kamida <b>${rules.audioMinSec} soniya</b> gapiring.`);
  if (dur > rules.audioMaxSec + 5) return void send(chatId, `⏱ Taqriz ${rules.audioMaxSec} soniyadan oshmasin (sizniki ${dur} s). Qisqaroq qilib qayta yozing.`);
  const { data: rv, error } = await admin.from('ka_reviews').insert({
    member_id: member.id, book_id: s.data.bookId, attempt_id: s.data.attemptId, file_id: v.file_id, duration: dur
  }).select('id').single();
  if (error) return void send(chatId, '⚠️ Saqlab bo‘lmadi, qayta yuboring.');
  await setSession(chatId, null);
  const { data: b } = await admin.from('ka_books').select('title').eq('id', s.data.bookId).maybeSingle();
  await send(chatId, '✅ Audio taqrizingiz qabul qilindi! Ustoz tinglab baholagach xabar beramiz. 🎓', { reply_markup: await menu() });
  // Bog'langan moderatorlarga ovozni yuborish (ular botda ham tinglay oladi, baholash — CRM'da)
  const caption = `🎙 Yangi taqriz #${rv.id}: <b>${esc(member.full_name)}</b> — «${esc(b?.title || '')}» · ${dur} s\nBaholash: CRM → 🎙 Taqrizlar`;
  const { data: staff } = await admin.from('ka_staff').select('tg_user_id').in('role', ['admin', 'moderator']).not('tg_user_id', 'is', null);
  for (const st of staff || []) await tg('sendVoice', { chat_id: st.tg_user_id, voice: v.file_id, caption, parse_mode: 'HTML' }).catch(() => {});
}

// =========================================================
// 🏆 Tanlovlar
// =========================================================
async function showContests(chatId: number, member: any) {
  const { data: tests } = await admin.from('ka_tests').select('id,title,description,opens_at,closes_at,time_limit_min,results_published,questions')
    .eq('kind', 'contest').eq('active', true).order('opens_at', { ascending: false, nullsFirst: false }).limit(10);
  const fam = await showFamilyContests(chatId, member);
  if (!tests?.length) return void (fam ? null : send(chatId, '🏆 Hozircha tanlovlar e’lon qilinmagan.'));
  const ids = tests.map(t => t.id);
  const [{ data: atts }, { data: comps }] = await Promise.all([
    admin.from('ka_attempts').select('test_id,status').eq('member_id', member.id).in('test_id', ids),
    admin.from('ka_completions').select('id,test_id,rank,test_pct').eq('member_id', member.id).eq('kind', 'contest').in('test_id', ids)
  ]);
  const now = Date.now();
  for (const t of tests) {
    const mine = (atts || []).find(a => a.test_id === t.id);
    const comp = (comps || []).find(c => c.test_id === t.id);
    const opens = t.opens_at ? new Date(t.opens_at).getTime() : 0;
    const closes = t.closes_at ? new Date(t.closes_at).getTime() : Infinity;
    let status = '', btn: any = null;
    if (t.results_published) {
      status = comp ? `🏁 Natijalar e’lon qilindi. Sizning o‘rningiz: <b>${comp.rank}</b> (${comp.test_pct}%)` : '🏁 Natijalar e’lon qilindi';
      if (comp) btn = { text: '🎓 Sertifikat', callback_data: `ct:${comp.id}` };
    } else if (mine) status = mine.status === 'done' ? '✅ Qatnashdingiz — natijalar kutilmoqda' : '▶️ Davom ettiring';
    else if (now < opens) status = `⏳ Boshlanishi: <b>${fmtDate(t.opens_at)}</b>`;
    else if (now > closes) status = '⌛ Yopilgan';
    else { status = `🟢 Ochiq${t.closes_at ? ` · ${fmtDate(t.closes_at)} gacha` : ''}`; }
    if (!t.results_published && (now >= opens && now <= closes) && (!mine || mine.status !== 'done')) btn = { text: mine ? '▶️ Davom ettirish' : '▶️ Boshlash', callback_data: `ts:${t.id}` };
    await send(chatId, `🏆 <b>${esc(t.title)}</b>\n${(t.questions as any[]).length} savol${t.time_limit_min ? ` · ⏱ ${t.time_limit_min} daq.` : ''}${t.description ? `\n${esc(t.description)}` : ''}\n\n${status}`,
      btn ? { reply_markup: { inline_keyboard: [[btn]] } } : {});
  }
}

// =========================================================
// 🎬 Video darslar (30 daqiqagacha)
// =========================================================
const VPAGE = 8;
const fmtDur = (s?: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
async function showVideos(chatId: number, page = 0, messageId?: number) {
  const { data: vids, count } = await admin.from('ka_videos').select('id,title,duration_sec,premium', { count: 'exact' })
    .eq('active', true).order('sort').order('id', { ascending: false }).range(page * VPAGE, page * VPAGE + VPAGE - 1);
  if (!vids?.length) return void send(chatId, '🎬 Hozircha video darslar joylanmagan.');
  const rows: any[] = vids.map(v => [{ text: `${v.premium ? '🔒 ' : '▶️ '}${v.title}${v.duration_sec ? ` · ${fmtDur(v.duration_sec)}` : ''}`.slice(0, 60), callback_data: `vd:${v.id}` }]);
  const nav: any[] = [];
  if (page > 0) nav.push({ text: '⬅️', callback_data: `vp:${page - 1}` });
  if ((count || 0) > (page + 1) * VPAGE) nav.push({ text: '➡️', callback_data: `vp:${page + 1}` });
  if (nav.length) rows.push(nav);
  const text = `🎬 <b>Video darslar</b> (${count})\nDarsni tanlang:`;
  if (messageId) { const r = await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } }); if (r.ok) return; }
  await send(chatId, text, { reply_markup: { inline_keyboard: rows } });
}

async function sendVideoLesson(chatId: number, member: any, id: number) {
  const { data: v } = await admin.from('ka_videos').select('*, book:ka_books(id,title)').eq('id', id).eq('active', true).maybeSingle();
  if (!v) return void send(chatId, 'Video topilmadi.');
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  if (v.premium && !(isPaid(member, ms) || await orgPremium(member))) return membershipBlock(chatId);
  const caption = `🎬 <b>${esc(v.title)}</b>${v.duration_sec ? ` · ⏱ ${fmtDur(v.duration_sec)}` : ''}${v.book ? `\n📖 ${esc(v.book.title)}` : ''}${v.description ? `\n\n${esc(v.description).slice(0, 800)}` : ''}`;
  const kbd = v.book ? { reply_markup: { inline_keyboard: [[{ text: '📖 Kitob sahifasi', callback_data: `bk:${v.book.id}` }]] } } : {};
  let ok = false;
  if (v.video_file_id || v.video_path) {
    await tg('sendChatAction', { chat_id: chatId, action: 'upload_video' });
    const r = await sendStored(chatId, { fileId: v.video_file_id, path: v.video_path, bucket: 'ka-videos', type: 'video', caption, extra: kbd });
    if (r.newFileId) await admin.from('ka_videos').update({ video_file_id: r.newFileId }).eq('id', v.id);
    if (r.ok) ok = true;
    else if (r.link) { await send(chatId, caption, { reply_markup: { inline_keyboard: [[{ text: '▶️ Videoni ko‘rish', url: r.link }]] } }); ok = true; }
  }
  if (!ok && v.video_url) { await send(chatId, caption, { reply_markup: { inline_keyboard: [[{ text: '▶️ Videoni ko‘rish', url: v.video_url }]] } }); ok = true; }
  if (!ok) return void send(chatId, '⚠️ Video hali tayyor emas. Keyinroq urinib ko‘ring.');
  await admin.rpc('ka_video_view', { p_id: v.id });
}

/** Admin: botga video yuborib video dars qo'shish (Telegram'da saqlanadi — hajm cheklovi yo'q) */
async function adminVideoStart(chatId: number) {
  await setSession(chatId, 'adm_video', {});
  await send(chatId, '🎬 Video darsni yuboring (<b>30 daqiqagacha</b>).\nIzoh (caption) ga dars nomini yozing — masalan: <i>«O‘tkan kunlar» — 1-dars</i>.\n\nBekor qilish: /cancel', { reply_markup: CANCEL_KB });
}
async function adminVideoSave(chatId: number, m: any) {
  const vid = m.video || (m.document && /video/.test(m.document.mime_type || '') ? m.document : null);
  if (!vid) return void send(chatId, '🎬 Video fayl yuboring yoki /cancel.');
  const dur = Number(m.video?.duration || 0) || null;
  if (dur && dur > 1800) return void send(chatId, `⏱ Video ${fmtDur(dur)} — 30 daqiqadan oshmasin. Qisqartirib qayta yuboring.`);
  const title = String(m.caption || vid.file_name || 'Video dars').replace(/\.[a-z0-9]+$/i, '').trim().slice(0, 120) || 'Video dars';
  const { data: row, error } = await admin.from('ka_videos').insert({ title, video_file_id: vid.file_id, duration_sec: dur }).select('id').single();
  await setSession(chatId, null);
  if (error) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error.message)}`);
  await send(chatId, `✅ Video dars qo‘shildi: <b>${esc(title)}</b>${dur ? ` (${fmtDur(dur)})` : ''}\nA’zolar «${B_VIDEO}» bo‘limida ko‘radi. Nomi, tavsifi va kitobini ilovada o‘zgartirish mumkin.`, { reply_markup: { inline_keyboard: [[{ text: '▶️ Tekshirish', callback_data: `vd:${row.id}` }]] } });
}

// =========================================================
// 🏁 «Yosh kitobxon» sinov tanlovi (respublika tanlovi tartibida)
// =========================================================
async function currentSeason() {
  const { data } = await admin.from('ka_sim_seasons').select('*').order('id', { ascending: false }).limit(1).maybeSingle();
  return data;
}

async function showSim(chatId: number, member: any) {
  const s = await currentSeason();
  if (!s) return void send(chatId, '🏁 <b>Sinov tanlovi</b>\n\nHozircha e’lon qilinmagan. Tez orada respublika «Yosh kitobxon» tanlovi tartibida sinov tanlovi o‘tkaziladi — shu yerda xabar beramiz.');
  const stages = s.stages as Stage[];
  const { data: e } = await admin.from('ka_sim_entries').select('*').eq('season_id', s.id).eq('member_id', member.id).maybeSingle();
  const { count } = await admin.from('ka_sim_entries').select('id', { count: 'exact', head: true }).eq('season_id', s.id);
  const lines = stages.map(st => {
    const mark = s.status === 'finished' || st.n < s.current_stage ? '✅' : st.n === s.current_stage ? '▶️' : '⬜️';
    const mine = e ? ((e.history as any[]) || []).find(h => h.stage === st.n) : null;
    return `${mark} ${st.emoji} <b>${st.name}</b>${mine ? ` — ${mine.score} ball, ${mine.rank}-o‘rin${mine.passed ? '' : ' (to‘xtadingiz)'}` : ''}\n      <i>${esc(st.real)}</i>`;
  }).join('\n');
  let status = '';
  const rows: any[] = [];
  if (!e) {
    if (s.status === 'registration' || (s.status === 'running' && s.current_stage === 1)) { status = '📝 Ariza qabul qilinmoqda.'; rows.push([{ text: '📝 Ariza topshirish', callback_data: `sj:${s.id}` }]); }
    else status = s.status === 'finished' ? '🏁 Tanlov yakunlangan.' : '⛔ Ariza qabul qilish yopilgan.';
  } else if (e.status === 'winner') status = `🏆 Siz g‘olibsiz — <b>${e.place}-o‘rin</b>!`;
  else if (e.status === 'out') status = s.status === 'finished' && e.place ? `🏁 Finaldagi o‘rningiz: <b>${e.place}</b>` : `Siz ${stages.find(x => x.n === e.out_stage)?.name || ''}da to‘xtadingiz. Keyingi tanlovda omad! 📚`;
  else if (s.status === 'registration') status = '✅ Arizangiz qabul qilingan. Tanlov boshlanishini kuting.';
  else {
    const st = stages.find(x => x.n === e.stage)!;
    status = `✅ Siz <b>${st.name}</b>dasiz. O‘tish sharti: ${passText(st.pass, st.n === stages.length)}.`;
    const { data: rounds } = await admin.from('ka_sim_rounds').select('*').eq('season_id', s.id).eq('stage', e.stage).order('ord');
    const { data: res } = await admin.from('ka_sim_results').select('round_id,status,score').eq('member_id', member.id).in('round_id', (rounds || []).map(r => r.id));
    const shown = (rounds || []).map(r => {
      const mr = (res || []).find(x => x.round_id === r.id);
      const st2 = mr ? (mr.status === 'in_progress' ? '▶️ davom' : mr.status === 'pending' ? '⏳ baholanmoqda' : `✅ ${mr.score}/${roundMax(r)}`) : r.status === 'open' ? `🟢 ochiq · ${fmtDate(r.closes_at)} gacha` : r.status === 'closed' ? '⌛ yopilgan' : '🔒 hali ochilmagan';
      if (r.status === 'open' && (!mr || mr.status === 'in_progress')) rows.push([{ text: `▶️ ${r.name}`.slice(0, 60), callback_data: `sr:${r.id}` }]);
      return `• ${kindLabel[r.kind]}: <b>${esc(r.name)}</b> — ${st2}`;
    });
    if (shown.length) status += `\n\n<b>Shartlar:</b>\n${shown.join('\n')}`;
  }
  await send(chatId, `🏁 <b>${esc(s.title)}</b>\n${esc(s.age_group)} · 👤 ${count || 0} ishtirokchi\n\n${lines}\n\n${status}`,
    rows.length ? { reply_markup: { inline_keyboard: rows } } : {});
}

async function simJoin(chatId: number, member: any, seasonId: number) {
  const { data: s } = await admin.from('ka_sim_seasons').select('*').eq('id', seasonId).maybeSingle();
  if (!s || !(s.status === 'registration' || (s.status === 'running' && s.current_stage === 1))) return void send(chatId, '⛔ Ariza qabul qilish yopilgan.');
  const { error } = await admin.from('ka_sim_entries').insert({ season_id: s.id, member_id: member.id });
  if (error && !String(error.message).includes('duplicate')) return void send(chatId, '⚠️ Arizani saqlab bo‘lmadi, qayta urinib ko‘ring.');
  await send(chatId, `✅ <b>Arizangiz qabul qilindi!</b>\n«${esc(s.title)}»\n\nBosqichlar: mahalla → tuman → viloyat → respublika finali. Har bir shart ochilganda shu yerga xabar keladi.\n\n📋 Tanlov kitoblari ro‘yxatini o‘qishni boshlang!`);
  return showSim(chatId, member);
}

async function simStartRound(chatId: number, member: any, roundId: number) {
  const { data: r } = await admin.from('ka_sim_rounds').select('*').eq('id', roundId).maybeSingle();
  if (!r) return void send(chatId, 'Shart topilmadi.');
  const { data: e } = await admin.from('ka_sim_entries').select('*').eq('season_id', r.season_id).eq('member_id', member.id).maybeSingle();
  if (!e) return void send(chatId, '📝 Avval tanlovga ariza topshiring.', { reply_markup: { inline_keyboard: [[{ text: '🏁 Sinov tanlovi', callback_data: 'sv' }]] } });
  if (e.status !== 'active' || e.stage !== r.stage) return void send(chatId, '⛔ Bu shart sizning bosqichingizga tegishli emas.');
  const { data: ex } = await admin.from('ka_sim_results').select('*').eq('round_id', r.id).eq('member_id', member.id).maybeSingle();
  if (ex && ex.status !== 'in_progress') return void send(chatId, '✅ Bu shartni topshirgansiz.');
  if (r.status !== 'open' || (r.closes_at && new Date(r.closes_at) < new Date())) return void send(chatId, r.status === 'draft' ? '🔒 Bu shart hali ochilmagan.' : '⌛ Bu shart yopilgan.');
  if (r.kind === 'audio') {
    if (!ex) await admin.from('ka_sim_results').insert({ round_id: r.id, member_id: member.id, status: 'in_progress' });
    await setSession(chatId, 'sim_voice', { roundId: r.id });
    return void send(chatId, `🎙 <b>${esc(r.name)}</b>\n\n${esc(r.intro || '')}\n\n⏱ Ovozli xabar: <b>${r.audio_max_sec} soniyagacha</b>. Faqat bitta urinish — tayyor bo‘lganda yuboring.`, { reply_markup: CANCEL_KB });
  }
  if (r.kind === 'bookdraw') {
    // 🎲 Tasodifiy asar — bir marta tanlanadi, qayta bosilsa o'sha asar ko'rsatiladi
    let drawn = ex?.drawn as string | undefined;
    let started = ex?.started_at as string | undefined;
    if (!drawn) {
      const works = (r.questions as any[]).map(w => String(w.title || w)).filter(Boolean);
      if (!works.length) return void send(chatId, '⚠️ Asarlar ro‘yxati hali kiritilmagan.');
      drawn = works[Math.floor(Math.random() * works.length)];
      started = new Date().toISOString();
      const { error } = ex
        ? await admin.from('ka_sim_results').update({ drawn, started_at: started }).eq('id', ex.id)
        : await admin.from('ka_sim_results').insert({ round_id: r.id, member_id: member.id, status: 'in_progress', drawn, started_at: started });
      if (error) return void send(chatId, '⚠️ Boshlab bo‘lmadi, qayta urinib ko‘ring.');
      await tg('sendDice', { chat_id: chatId, emoji: '🎲' }).catch(() => {});
    }
    await setSession(chatId, 'sim_voice', { roundId: r.id });
    const until = r.time_limit_min ? new Date(new Date(started!).getTime() + r.time_limit_min * 60000) : null;
    return void send(chatId, `🎲 <b>${esc(r.name)}</b>\n\nSizga tushgan asar:\n📖 <b>${esc(drawn)}</b>\n\n🎙 Shu asarni <b>${Math.round(r.audio_max_sec / 60 * 10) / 10} daqiqagacha</b> ovozli xabarda sharhlang: mazmuni, g‘oyasi, qahramonlari, sizga bergan saboq.` +
      (until ? `\n⏳ Javob muddati: <b>${r.time_limit_min} daqiqa</b> (${until.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' })} gacha).` : '') + '\n\nFaqat bitta urinish.', { reply_markup: CANCEL_KB });
  }
  if (r.kind === 'voiceqa') {
    if (ex) { await setSession(chatId, 'sim_vqa', { resultId: ex.id }); return sendVoiceQ(chatId, ex.id); }
    const n = (r.questions as any[]).length;
    const order = Array.from({ length: n }, (_, i) => i).sort(() => Math.random() - 0.5);
    const { data: res, error } = await admin.from('ka_sim_results').insert({ round_id: r.id, member_id: member.id, qorder: order, total: n }).select('id').single();
    if (error) return void send(chatId, '⚠️ Boshlab bo‘lmadi.');
    await setSession(chatId, 'sim_vqa', { resultId: res.id });
    await send(chatId, `⚡🎙 <b>${esc(r.name)}</b>\n${esc(r.intro || '')}\n\n• Savol ovozli keladi (yoki matn)\n• <b>${r.sec_per_q} soniya</b> ichida 🎙 <b>ovozli javob</b> yuboring\n• Bilmasangiz — «⏭ Bilmayman»\n\nTayyor bo‘ling… Omad! 🍀`, { reply_markup: CANCEL_KB });
    return sendVoiceQ(chatId, res.id);
  }
  if (ex) return sendSimQuestion(chatId, ex.id);
  const n = (r.questions as any[]).length;
  const order = Array.from({ length: n }, (_, i) => i).sort(() => Math.random() - 0.5);
  const { data: res, error } = await admin.from('ka_sim_results').insert({ round_id: r.id, member_id: member.id, qorder: order, total: n }).select('id').single();
  if (error) return void send(chatId, '⚠️ Boshlab bo‘lmadi.');
  await send(chatId, `${r.kind === 'blitz' ? '⚡' : '📝'} <b>${esc(r.name)}</b>\n${esc(r.intro || '')}\n\n` +
    (r.kind === 'blitz' ? `Har savolga <b>${r.sec_per_q} soniya</b>! Javob tugmasini tez bosing.` : `⏱ Umumiy vaqt: <b>${r.time_limit_min} daqiqa</b>.`) + '\nOmad! 🍀');
  await sendSimQuestion(chatId, res.id);
}

async function sendSimQuestion(chatId: number, resultId: number, messageId?: number) {
  const { data: res } = await admin.from('ka_sim_results').select('*, round:ka_sim_rounds(*)').eq('id', resultId).maybeSingle();
  if (!res || res.status !== 'in_progress') return;
  const r = res.round;
  const order = res.qorder as number[];
  if (res.current >= order.length) return simFinished(chatId, resultId, messageId);
  const q = (r.questions as Q[])[order[res.current]];
  let timer = '';
  if (r.kind === 'blitz') timer = ` · ⚡ ${r.sec_per_q} soniya`;
  else if (r.time_limit_min) {
    const left = Math.max(0, Math.round((new Date(res.started_at).getTime() + r.time_limit_min * 60000 - Date.now()) / 60000));
    timer = ` · ⏱ ~${left} daq.`;
  }
  const text = `${r.kind === 'blitz' ? '⚡' : '📝'} <b>${esc(r.name)}</b>\nSavol <b>${res.current + 1}/${order.length}</b>${timer}\n\n<b>${esc(q.q)}</b>\n\n` + q.o.map((o, i) => `${LETTERS[i]}) ${esc(o)}`).join('\n');
  const markup = { inline_keyboard: [q.o.map((_, i) => ({ text: LETTERS[i], callback_data: `sa:${res.id}:${res.current}:${i}` }))] };
  await admin.from('ka_sim_results').update({ q_sent_at: new Date().toISOString() }).eq('id', res.id);
  if (messageId) {
    const t = await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: markup });
    if (t.ok) return;
  }
  await send(chatId, text, { reply_markup: markup });
}

async function onSimAnswer(chatId: number, member: any, resultId: number, qIdx: number, opt: number, messageId: number) {
  const { data: res } = await admin.from('ka_sim_results').select('*, round:ka_sim_rounds(*)').eq('id', resultId).eq('member_id', member.id).maybeSingle();
  if (!res || res.status !== 'in_progress' || res.current !== qIdx) return;
  const r = res.round;
  const now = Date.now();
  const closes = r.closes_at ? new Date(r.closes_at).getTime() + 60000 : Infinity;
  const deadline = r.kind === 'test' && r.time_limit_min ? new Date(res.started_at).getTime() + r.time_limit_min * 60000 + 5000 : Infinity;
  if (r.status !== 'open' || now > Math.min(closes, deadline)) return simFinished(chatId, res.id, messageId, true);
  // Tezkor savol-javob: vaqti o'tgan javob hisoblanmaydi
  const late = r.kind === 'blitz' && res.q_sent_at && now - new Date(res.q_sent_at).getTime() > (r.sec_per_q + 2) * 1000;
  const answers = [...(res.answers as (number | null)[])];
  answers[qIdx] = late ? null : opt;
  const { data: upd } = await admin.from('ka_sim_results').update({ answers, current: qIdx + 1, late: res.late + (late ? 1 : 0) })
    .eq('id', res.id).eq('current', qIdx).select('id');
  if (!upd?.length) return;
  await sendSimQuestion(chatId, res.id, messageId);
}

async function simFinished(chatId: number, resultId: number, messageId?: number, timeout = false) {
  const done = await simFinishResult(resultId);
  if (!done) return;
  if (messageId) await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  const max = roundMax(done.round);
  await send(chatId, `${timeout ? '⏱ Vaqt tugadi. ' : ''}✅ <b>«${esc(done.round.name)}» yakunlandi!</b>\n\nTo‘g‘ri javoblar: <b>${done.correct}/${done.total}</b>${done.late ? ` (⚡ ${done.late} tasi kechikkan)` : ''}\nBall: <b>${done.score}/${max}</b>\n\nBosqich natijalari hamma shartlar yakunlangach e’lon qilinadi.`,
    { reply_markup: { inline_keyboard: [[{ text: '🏁 Tanlov holati', callback_data: 'sv' }]] } });
}

// ---- ⚡🎙 Ovozli tezkor savol-javob ----
async function sendVoiceQ(chatId: number, resultId: number) {
  const { data: res } = await admin.from('ka_sim_results').select('*, round:ka_sim_rounds(*)').eq('id', resultId).maybeSingle();
  if (!res || res.status !== 'in_progress') return;
  const r = res.round;
  const order = res.qorder as number[];
  if (res.current >= order.length) return finishVoiceQA(chatId, res.id, r);
  const q = (r.questions as VQ[])[order[res.current]];
  const head = `⚡ <b>Savol ${res.current + 1}/${order.length}</b> · ⏱ <b>${r.sec_per_q} soniya</b>`;
  const markup = { inline_keyboard: [[{ text: '⏭ Bilmayman', callback_data: `sq:${res.id}:${res.current}` }]] };
  let sent = false;
  if (q.voice) {
    const t = await tg('sendVoice', { chat_id: chatId, voice: q.voice, caption: `${head}\n🎙 Ovozli javob yuboring`, parse_mode: 'HTML', reply_markup: markup });
    sent = !!t.ok;
  }
  if (!sent) await send(chatId, `${head}\n\n❓ <b>${esc(q.q)}</b>\n\n🎙 Ovozli javob yuboring`, { reply_markup: markup });
  // Vaqt savol yetkazilgan paytdan hisoblanadi
  await admin.from('ka_sim_results').update({ q_sent_at: new Date().toISOString() }).eq('id', res.id);
}

async function onSimVQ(chatId: number, member: any, s: Session, m: any, skip = false, skipIdx = -1) {
  const { data: res } = await admin.from('ka_sim_results').select('*, round:ka_sim_rounds(*)').eq('id', s.data.resultId).eq('member_id', member.id).maybeSingle();
  if (!res || res.status !== 'in_progress') { await setSession(chatId, null); return; }
  const r = res.round;
  if (r.status !== 'open') { await setSession(chatId, null); await simFinishResult(res.id); return void send(chatId, '⌛ Bu shart yopilgan.', { reply_markup: await menu() }); }
  const idx = res.current as number;
  if (skip && skipIdx !== idx) return;
  const answers = [...((res.answers as any[]) || [])];
  let note = '';
  if (skip) answers[idx] = { skip: true };
  else {
    const v = m.voice || m.audio;
    if (!v) return void send(chatId, `🎙 Iltimos, <b>ovozli javob</b> yuboring (${r.sec_per_q} soniya ichida) yoki «⏭ Bilmayman».`);
    const sentAt = res.q_sent_at ? new Date(res.q_sent_at).getTime() : Date.now();
    const secs = Math.max(0, Math.round((Number(m.date) * 1000 - sentAt) / 1000));
    const late = secs > r.sec_per_q + 3;
    answers[idx] = { f: v.file_id, d: Number(v.duration || 0), t: secs, late };
    if (late) note = `⏱ Kechikdingiz (${secs} s) — bu javob hisobga olinmasligi mumkin.\n`;
  }
  const { data: upd } = await admin.from('ka_sim_results').update({ answers, current: idx + 1, late: res.late + (answers[idx]?.late ? 1 : 0) })
    .eq('id', res.id).eq('current', idx).select('id');
  if (!upd?.length) return;
  if (note) await send(chatId, note);
  if (idx + 1 >= (res.qorder as any[]).length) return finishVoiceQA(chatId, res.id, r);
  await sendVoiceQ(chatId, res.id);
}

async function finishVoiceQA(chatId: number, resultId: number, r: any) {
  await setSession(chatId, null);
  const done = await simFinishResult(resultId);
  if (!done) return;
  const given = ((done.answers as any[]) || []).filter(a => a?.f).length;
  await send(chatId, `✅ <b>«${esc(r.name)}» yakunlandi!</b>\nJavob berilgan savollar: <b>${given}/${done.total}</b>\n\n🎧 Javoblaringizni hakamlar tinglab baholaydi, natija shu yerga keladi.`, { reply_markup: await menu() });
  const { data: mem } = await admin.from('ka_members').select('full_name').eq('id', done.member_id).maybeSingle();
  await notifyStaff(`⚡🎙 Sinov tanlovi · «${esc(r.name)}»: <b>${esc(mem?.full_name || '')}</b> ${given} ta ovozli javob yubordi.\nBaholash: ilova → 🏁 Sinov tanlovi`).catch(() => {});
}

// ---- Admin: ovozli savollarni botda yozib olish ----
async function adminVQList(chatId: number) {
  const { data: s } = await admin.from('ka_sim_seasons').select('id,title').order('id', { ascending: false }).limit(1).maybeSingle();
  if (!s) return void send(chatId, '🏁 Avval ilovada sinov tanlovini yarating (🏁 Sinov tanlovi → «Andoza bo‘yicha yaratish»).');
  const { data: rounds } = await admin.from('ka_sim_rounds').select('id,stage,name,questions').eq('season_id', s.id).eq('kind', 'voiceqa').order('ord');
  if (!rounds?.length) return void send(chatId, 'Bu tanlovda ovozli savol-javob sharti yo‘q.');
  await send(chatId, `🎙 <b>Ovozli savollar</b> — «${esc(s.title)}»\nShartni tanlang, bot savollarni birma-bir ko‘rsatadi, siz ovozli o‘qib yuborasiz.`, {
    reply_markup: { inline_keyboard: rounds.map(r => {
      const qs = r.questions as VQ[];
      return [{ text: `${r.stage}-bosqich · ${r.name} (🎙 ${qs.filter(q => q.voice).length}/${qs.length})`.slice(0, 60), callback_data: `vq:${r.id}` }];
    }) }
  });
}
async function adminVQPrompt(chatId: number, roundId: number, idx?: number) {
  const { data: r } = await admin.from('ka_sim_rounds').select('id,name,questions').eq('id', roundId).maybeSingle();
  if (!r) return;
  const qs = r.questions as VQ[];
  if (idx === undefined) { idx = qs.findIndex(q => !q.voice); if (idx < 0) idx = 0; }
  if (idx >= qs.length) {
    await setSession(chatId, null);
    return void send(chatId, `✅ «${esc(r.name)}»: ${qs.filter(q => q.voice).length}/${qs.length} savol ovozli yozildi.`, { reply_markup: await menu(true) });
  }
  await setSession(chatId, 'adm_vq', { roundId, idx });
  await send(chatId, `🎙 <b>${idx + 1}/${qs.length}</b>${qs[idx].voice ? ' (✅ yozilgan — qayta yozsangiz almashadi)' : ''}\n\n❓ <b>${esc(qs[idx].q)}</b>\n✔️ Javob: <i>${esc(qs[idx].ans)}</i>\n\nShu savolni <b>ovozli</b> o‘qib yuboring.`, {
    reply_markup: { inline_keyboard: [[{ text: '⏭ Keyingisi', callback_data: `vqn:${roundId}:${idx + 1}` }]] }
  });
}
async function adminVQSave(chatId: number, s: Session, m: any) {
  const v = m.voice || m.audio;
  if (!v) return void send(chatId, '🎙 Ovozli xabar yuboring yoki /cancel.');
  const { data: r } = await admin.from('ka_sim_rounds').select('questions').eq('id', s.data.roundId).maybeSingle();
  if (!r) return;
  const qs = [...(r.questions as VQ[])];
  if (!qs[s.data.idx]) return;
  qs[s.data.idx] = { ...qs[s.data.idx], voice: v.file_id };
  await admin.from('ka_sim_rounds').update({ questions: qs }).eq('id', s.data.roundId);
  return adminVQPrompt(chatId, s.data.roundId, s.data.idx + 1);
}

async function onSimVoice(chatId: number, member: any, s: Session, m: any) {
  const v = m.voice || m.audio;
  const { data: r } = await admin.from('ka_sim_rounds').select('*').eq('id', s.data.roundId).maybeSingle();
  if (!r) { await setSession(chatId, null); return; }
  if (!v) return void send(chatId, `🎙 Iltimos, <b>ovozli xabar</b> yuboring (${r.audio_max_sec} soniyagacha).`);
  const dur = Number(v.duration || 0);
  if (dur < 15) return void send(chatId, '⏱ Juda qisqa. Kamida 15 soniya gapiring.');
  if (dur > r.audio_max_sec + 5) return void send(chatId, `⏱ ${r.audio_max_sec} soniyadan oshmasin (sizniki ${dur} s). Qisqaroq yozib qayta yuboring.`);
  if (r.status !== 'open') { await setSession(chatId, null); return void send(chatId, '⌛ Bu shart yopilgan.', { reply_markup: await menu() }); }
  let late = 0;
  if (r.kind === 'bookdraw' && r.time_limit_min) {
    const { data: cur } = await admin.from('ka_sim_results').select('started_at').eq('round_id', r.id).eq('member_id', member.id).maybeSingle();
    if (cur) late = Math.max(0, Math.round((Number(m.date) * 1000 - new Date(cur.started_at).getTime() - r.time_limit_min * 60000) / 1000));
  }
  const { data: upd } = await admin.from('ka_sim_results').update({ file_id: v.file_id, duration: dur, status: 'pending', late, finished_at: new Date().toISOString() })
    .eq('round_id', r.id).eq('member_id', member.id).eq('status', 'in_progress').select('id');
  await setSession(chatId, null);
  if (!upd?.length) return void send(chatId, '✅ Bu shartni allaqachon topshirgansiz.', { reply_markup: await menu() });
  await send(chatId, `✅ «${esc(r.name)}» uchun javobingiz qabul qilindi!${late ? ` (⏱ muddatdan ${Math.ceil(late / 60)} daqiqa kech — hakamlar buni hisobga oladi)` : ''} Hakamlar baholagach xabar beramiz.`, { reply_markup: await menu() });
  const { data: staff } = await admin.from('ka_staff').select('tg_user_id').in('role', ['admin', 'moderator']).not('tg_user_id', 'is', null);
  for (const st of staff || []) await tg('sendVoice', { chat_id: st.tg_user_id, voice: v.file_id, caption: `🏁 Sinov tanlovi · «${esc(r.name)}»: <b>${esc(member.full_name)}</b> · ${dur} s\nBaholash: CRM → 🏁 Sinov tanlovi`, parse_mode: 'HTML' }).catch(() => {});
}

// =========================================================
// 👥 Guruhlar va uchrashuvlar
// =========================================================
async function miniAppUrl(groupId?: number) {
  const url = await getSetting<string>('miniAppUrl', '');
  if (!url) return '';
  return groupId ? `${url}${url.includes('?') ? '&' : '?'}g=${groupId}` : url;
}

async function showGroups(chatId: number, member: any) {
  const { data: gm } = await admin.from('ka_group_members').select('group:ka_groups(id,name,description,active,book:ka_books(title))').eq('member_id', member.id);
  const groups = (gm || []).map(x => x.group as any).filter(g => g?.active);
  const app = await miniAppUrl();
  if (!groups.length) {
    return void send(chatId, '👥 Siz hali hech qaysi guruhda emassiz.\n\nOchiq guruhlardan birini tanlang yoki ustozingiz bergan <b>kod</b> bilan qo‘shiling.', {
      reply_markup: { inline_keyboard: [[{ text: '📋 Ochiq guruhlar', callback_data: 'gl' }], [{ text: '🔑 Kod bilan qo‘shilish', callback_data: 'gc' }]] }
    });
  }
  const { data: meets } = await admin.from('ka_meetings').select('*').in('group_id', groups.map(g => g.id))
    .gte('starts_at', new Date(Date.now() - 3 * 3600_000).toISOString()).order('starts_at').limit(20);
  for (const g of groups) {
    const ms = (meets || []).filter(x => x.group_id === g.id && new Date(x.starts_at).getTime() + x.duration_min * 60000 > Date.now()).slice(0, 3);
    const rows: any[] = [];
    for (const x of ms) rows.push([await meetButton(`🎥 ${fmtDate(x.starts_at)} — ${x.title}`.slice(0, 60), x.id, x.room, member.full_name)]);
    const url = await miniAppUrl(g.id);
    if (url) rows.push([{ text: '💬 Guruh chati', web_app: { url } }]);
    await send(chatId, `👥 <b>${esc(g.name)}</b>${g.book?.title ? `\n📖 Hozir o‘qilmoqda: «${esc(g.book.title)}»` : ''}${g.description ? `\n${esc(g.description)}` : ''}\n\n` +
      (ms.length ? `📅 Yaqin uchrashuvlar:\n${ms.map(x => `• ${fmtDate(x.starts_at)} — ${esc(x.title)} (${x.duration_min} daq.)`).join('\n')}\n<i>Kirish uchun 🎥 tugmasini bosing.</i>` : '📅 Yaqin uchrashuv rejalashtirilmagan.'),
      rows.length ? { reply_markup: { inline_keyboard: rows } } : {});
  }
  await send(chatId, 'Boshqa guruhga qo‘shilish:', {
    reply_markup: { inline_keyboard: [[{ text: '📋 Ochiq guruhlar', callback_data: 'gl' }, { text: '🔑 Kod bilan', callback_data: 'gc' }], ...(app ? [[{ text: '📱 Ilovani ochish', web_app: { url: app } }]] : [])] }
  });
}

/** 🎥 Onlayn dars: jonli va yaqin darslar — tugma darsni Mini App ichida ochadi */
async function showLessons(chatId: number, member: any) {
  const { data: gm } = await admin.from('ka_group_members').select('group_id').eq('member_id', member.id);
  const gids = (gm || []).map(x => x.group_id);
  const orf = gids.length ? `group_id.is.null,group_id.in.(${gids.join(',')})` : 'group_id.is.null';
  const { data: meets } = await admin.from('ka_meetings').select('id,title,starts_at,duration_min,room,status,invite_member_id,group:ka_groups(name)')
    .or(orf).neq('status', 'ended').gte('starts_at', new Date(Date.now() - 6 * 3600_000).toISOString())
    .lte('starts_at', new Date(Date.now() + 14 * 86400_000).toISOString()).order('starts_at').limit(10);
  const list = (meets || []).filter(x => (!x.invite_member_id || x.invite_member_id === member.id) && new Date(x.starts_at).getTime() + (x.duration_min + (x.status === 'live' ? 60 : 0)) * 60000 > Date.now());
  const app = await miniAppUrl();
  if (!list.length) {
    return void send(chatId, '🎥 <b>Onlayn dars</b>\n\nHozircha jonli yoki rejalashtirilgan dars yo‘q.\nDars boshlanishi bilan sizga shu yerga <b>«🎥 Darsga kirish»</b> tugmasi keladi.', {
      reply_markup: { inline_keyboard: [...(app ? [[{ text: '📱 Ilovani ochish', web_app: { url: app } }]] : []), [{ text: '📋 Ochiq guruhlar', callback_data: 'gl' }]] }
    });
  }
  const rows: any[] = [];
  for (const x of list) rows.push([await meetButton(`${x.status === 'live' ? '🔴 JONLI · ' : '🕒 ' + fmtDate(x.starts_at) + ' · '}${x.title}`.slice(0, 60), x.id, x.room, member.full_name)]);
  if (app) rows.push([{ text: '📱 Ilovani ochish', web_app: { url: app } }]);
  const live = list.filter(x => x.status === 'live').length;
  await send(chatId, `🎥 <b>Onlayn darslar</b>\n\n${list.map(x => `${x.status === 'live' ? '🔴 <b>Jonli</b>' : '🕒 ' + fmtDate(x.starts_at)} — ${esc(x.title)}${(x.group as any)?.name ? ` <i>(${esc((x.group as any).name)})</i>` : ''}`).join('\n')}\n\n` +
    (live ? '👇 Tugmani bosing — dars <b>ilova ichida</b> ochiladi (kamera va mikrofonga ruxsat bering).' : '<i>Kirish dars boshlanishidan 15 daqiqa oldin ochiladi.</i>'),
    { reply_markup: { inline_keyboard: rows } });
}

async function openApp(chatId: number, tgId = chatId) {
  const app = await miniAppUrl();
  const staff = await getStaff(tgId);
  const staffish = (staff && staff.role !== 'pending') || await isAdmin(tgId, staff);
  const rows: any[] = [];
  if (app) rows.push([{ text: '📱 Ilovani ochish', web_app: { url: app } }]);
  rows.push([{ text: '📲 Android ilova (APK)', callback_data: 'app:apk' }]);
  if (staffish) rows.push([{ text: '🔑 Ilovaga kirish kodi', callback_data: 'app:login' }]);
  await send(chatId, '📱 <b>Kitobxonlik Akademiyasi ilovasi</b>\nKitoblar, reyting, guruhlar va onlayn darslar — bir joyda.' +
    (staffish ? '\n\n🔑 Xodimlar: telefondagi ilovaga «Kirish kodi» bilan parolsiz kiring.' : ''), {
    reply_markup: { inline_keyboard: rows }
  });
}

// =========================================================
// 🏢 Korporativ mutolaa: tashkilot kodi orqali qo'shilish
// =========================================================
async function orgStart(chatId: number, member: any, code: string, dept?: string | null) {
  const r: any = await orgJoin(member, code, dept);
  if (!r.ok) return void send(chatId, `⚠️ ${esc(r.error)}`);
  if (r.needDept) {
    return void send(chatId, `🏢 <b>${esc(r.org.name)}</b>
Qaysi bo‘limda ishlaysiz?`, {
      reply_markup: { inline_keyboard: r.needDept.slice(0, 40).map((d: string, i: number) => [{ text: d.slice(0, 60), callback_data: `oj:${r.org.id}:${i}` }]) }
    });
  }
  const app = await miniAppUrl();
  await send(chatId, `✅ Siz <b>${esc(r.org.name)}</b> korporativ mutolaa dasturiga qo‘shildingiz!${dept ? `
🏬 Bo‘lim: ${esc(dept)}` : ''}

📖 Ilovada kitob o‘qing yoki tinglang — har bir daqiqa jamoangiz reytingiga qo‘shiladi. Bo‘limlar bellashuvi va marafonlarni «🏢 Jamoam» bo‘limida kuzating.`,
    app ? { reply_markup: { inline_keyboard: [[{ text: '🏢 Jamoam', web_app: { url: app + (app.includes('?') ? '&' : '?') + 'tab=org' } }]] } } : {});
}
async function orgCmd(chatId: number, member: any, arg: string) {
  if (arg) return orgStart(chatId, member, arg);
  if (!member.org_id) return void send(chatId, '🏢 <b>Korporativ mutolaa</b>\nTashkilotingiz bergan kodni yuboring, masalan:\n<code>/jamoa AB12CD</code>');
  const app = await miniAppUrl();
  const { data: o } = await admin.from('ka_orgs').select('name').eq('id', member.org_id).maybeSingle();
  await send(chatId, `🏢 <b>${esc(o?.name || '')}</b>${member.org_dept ? ` · ${esc(member.org_dept)}` : ''}
Jamoa reytingi, bo‘limlar bellashuvi va marafonlar — ilovada.`,
    app ? { reply_markup: { inline_keyboard: [[{ text: '🏢 Jamoam', web_app: { url: app + (app.includes('?') ? '&' : '?') + 'tab=org' } }]] } } : {});
}

async function listOpenGroups(chatId: number, member: any) {
  const [{ data: groups }, { data: mine }] = await Promise.all([
    admin.from('ka_groups').select('id,name,premium,book:ka_books(title)').eq('active', true).eq('is_open', true).order('id'),
    admin.from('ka_group_members').select('group_id').eq('member_id', member.id)
  ]);
  const joined = new Set((mine || []).map(x => x.group_id));
  const rows = (groups || []).filter(g => !joined.has(g.id)).map(g => [{ text: `${g.premium ? '🔒 ' : ''}${g.name}${(g.book as any)?.title ? ` · ${(g.book as any).title}` : ''}`.slice(0, 60), callback_data: `gj:${g.id}` }]);
  if (!rows.length) return void send(chatId, 'Hozircha qo‘shilish mumkin bo‘lgan ochiq guruh yo‘q. Ustozingizdan kod so‘rang.', { reply_markup: { inline_keyboard: [[{ text: '🔑 Kod bilan qo‘shilish', callback_data: 'gc' }]] } });
  await send(chatId, '📋 <b>Ochiq guruhlar</b> — qo‘shilish uchun tanlang:', { reply_markup: { inline_keyboard: rows } });
}

async function joinGroup(chatId: number, member: any, group: any) {
  if (!group || !group.active) return void send(chatId, 'Guruh topilmadi.');
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  if (group.premium && !(isPaid(member, ms) || await orgPremium(member))) return membershipBlock(chatId);
  await admin.from('ka_group_members').upsert({ group_id: group.id, member_id: member.id }, { onConflict: 'group_id,member_id', ignoreDuplicates: true });
  await setSession(chatId, null);
  const url = await miniAppUrl(group.id);
  await send(chatId, `✅ Siz <b>${esc(group.name)}</b> guruhiga qo‘shildingiz!\nUchrashuvlar oldidan eslatma yuboramiz.`, {
    reply_markup: url ? { inline_keyboard: [[{ text: '💬 Guruh chatini ochish', web_app: { url } }]] } : await menu()
  });
}

async function joinByCode(chatId: number, member: any, code: string) {
  const { data: g } = await admin.from('ka_groups').select('*').eq('invite_code', code.trim().toUpperCase()).maybeSingle();
  if (!g) return void send(chatId, '❌ Bunday kodli guruh topilmadi. Kodni tekshirib qayta yozing yoki /cancel.');
  return joinGroup(chatId, member, g);
}

// =========================================================
// 🎓 Natijalar va reyting
// =========================================================
async function showResults(chatId: number, member: any) {
  const [{ data: comps }, { data: reviews }, { data: board }] = await Promise.all([
    admin.from('ka_completions').select('id,kind,title,points,rank,test_pct,created_at').eq('member_id', member.id).order('id', { ascending: false }),
    admin.from('ka_reviews').select('id,status,score,attempt_id,book:ka_books(title)').eq('member_id', member.id).in('status', ['Yangi', 'Qayta']).order('id', { ascending: false }),
    admin.rpc('ka_leaderboard', { p_period: 'all', p_limit: 200 })
  ]);
  const points = (comps || []).reduce((s, c) => s + Number(c.points || 0), 0);
  const me = (board || []).find((r: any) => r.member_id === member.id);
  const books = (comps || []).filter(c => c.kind === 'book');
  const contests = (comps || []).filter(c => c.kind === 'contest');
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  let text = `🎓 <b>${esc(member.full_name)}</b>\n\n⭐ Ball: <b>${points}</b>${me ? ` · 🏅 Reytingda: <b>${me.rank}</b>-o‘rin` : ''}\n📚 Yakunlangan kitoblar: <b>${books.length}</b>\n🏆 Tanlovlar: <b>${contests.length}</b>${(comps || []).some(c => c.kind === 'mix') ? `\n🎲 Aralash testlardan o‘tgan: <b>${(comps || []).filter(c => c.kind === 'mix').length}</b>` : ''}`;
  if (ms.enabled) text += `\n💳 A’zolik: ${member.paid_until && new Date(member.paid_until) > new Date() ? `✅ ${fmtDate(member.paid_until)} gacha` : '❌ faol emas'}`;
  if (reviews?.length) text += `\n\n🎙 Taqrizlar:\n${reviews.map(r => `• «${esc((r.book as any)?.title)}» — ${r.status === 'Yangi' ? '⏳ tekshirilmoqda' : '🔁 qayta yuborish so‘ralgan'}`).join('\n')}`;
  const rows: any[] = [];
  books.slice(0, 8).forEach(c => rows.push([{ text: `🎓 ${c.title}`.slice(0, 60), callback_data: `ct:${c.id}` }]));
  contests.slice(0, 4).forEach(c => rows.push([{ text: `🏆 ${c.title} — ${c.rank}-o‘rin`.slice(0, 60), callback_data: `ct:${c.id}` }]));
  (reviews || []).filter(r => r.status === 'Qayta').forEach(r => rows.push([{ text: `🎙 Qayta yuborish: ${(r.book as any)?.title}`.slice(0, 60), callback_data: `rv:${r.attempt_id}` }]));
  rows.push([{ text: '🏅 Umumiy reyting', callback_data: 'lb:all' }, { text: '📅 Shu oy', callback_data: 'lb:month' }]);
  await send(chatId, text, { reply_markup: { inline_keyboard: rows } });
}

async function showLeaderboard(chatId: number, member: any, period: string) {
  const { data } = await admin.rpc('ka_leaderboard', { p_period: period, p_limit: 10 });
  const medal = ['🥇', '🥈', '🥉'];
  const lines = (data || []).map((r: any, i: number) => `${medal[i] || `${r.rank}.`} ${esc(r.full_name)}${r.member_id === member.id ? ' (siz)' : ''} — <b>${r.points}</b> ball · 📚${r.books}`);
  await send(chatId, `🏅 <b>Kitobxonlar reytingi</b> (${period === 'month' ? 'shu oy' : period === 'week' ? 'shu hafta' : 'umumiy'})\n\n${lines.join('\n') || 'Hali natijalar yo‘q.'}`);
}

async function resendCert(chatId: number, member: any, compId: number) {
  const { data: c } = await admin.from('ka_completions').select('id').eq('id', compId).eq('member_id', member.id).maybeSingle();
  if (!c) return;
  await tg('sendChatAction', { chat_id: chatId, action: 'upload_photo' });
  const r = await sendCertificate(compId).catch(e => ({ ok: false, error: String(e) }));
  if (!r.ok) await send(chatId, '⚠️ Sertifikatni hozir yaratib bo‘lmadi, birozdan so‘ng urinib ko‘ring.');
}

// =========================================================
// 💳 A'zolik va kassa
// =========================================================
async function showMembership(chatId: number, member: any) {
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  if (!ms.enabled) return void send(chatId, '✅ Hozircha barcha imkoniyatlar bepul.', { reply_markup: await menu() });
  const active = member.paid_until && new Date(member.paid_until) > new Date();
  const { data: pend } = await admin.from('ka_payments').select('id').eq('member_id', member.id).eq('status', 'Kutilmoqda').limit(1).maybeSingle();
  await send(chatId,
    `💳 <b>A’zolik</b>\n\nHolat: ${active ? `✅ faol — <b>${fmtDate(member.paid_until)}</b> gacha` : '❌ faol emas'}\n` +
    `Narx: <b>${money(ms.price)}</b> / ${ms.days} kun\n` +
    (ms.card ? `\n💳 Karta: <code>${esc(ms.card)}</code>${ms.cardOwner ? `\n👤 ${esc(ms.cardOwner)}` : ''}\n` : '') +
    (ms.note ? `\n${esc(ms.note)}\n` : '') +
    (pend ? '\n⏳ Yuborgan chekingiz kassir tomonidan tekshirilmoqda.' : ''),
    { reply_markup: { inline_keyboard: [[{ text: '📸 To‘lov chekini yuborish', callback_data: 'payrc' }]] } });
}

async function onReceipt(chatId: number, member: any, m: any) {
  const photo = m.photo?.length ? m.photo[m.photo.length - 1] : null;
  const doc = m.document && /image|pdf/.test(m.document.mime_type || '') ? m.document : null;
  if (!photo && !doc) return void send(chatId, '📸 Chek <b>rasmini</b> (yoki PDF) yuboring.');
  const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
  const { data: p } = await admin.from('ka_payments').insert({
    member_id: member.id, amount: ms.price, days: ms.days, method: 'karta', receipt_file_id: (photo || doc).file_id,
    note: m.caption ? String(m.caption).slice(0, 300) : null, created_by: null
  }).select('id').single();
  await setSession(chatId, null);
  await send(chatId, '✅ Chek qabul qilindi. Kassir tasdiqlagach a’zoligingiz faollashadi va xabar beramiz.', { reply_markup: await menu() });
  const caption = `💳 To‘lov cheki #${p?.id}: <b>${esc(member.full_name)}</b> · ${esc(member.phone || '')} · ${money(ms.price)}\nTasdiqlash: CRM → 💳 Kassa`;
  const { data: staff } = await admin.from('ka_staff').select('tg_user_id').in('role', ['admin', 'kassir']).not('tg_user_id', 'is', null);
  for (const st of staff || []) {
    if (photo) await tg('sendPhoto', { chat_id: st.tg_user_id, photo: photo.file_id, caption, parse_mode: 'HTML' }).catch(() => {});
    else await tg('sendDocument', { chat_id: st.tg_user_id, document: doc.file_id, caption, parse_mode: 'HTML' }).catch(() => {});
  }
}

// =========================================================
// Xodimlar: /ulash va /yukla (kitob fayllarini Telegram orqali biriktirish)
// =========================================================
async function linkStaff(chatId: number, m: any, code: string) {
  if (!code) return void send(chatId, 'Foydalanish: <code>/ulash KOD</code> — kodni CRM’dagi “👤 Profil” bo‘limidan oling.');
  const { data: st } = await admin.from('ka_staff').select('id,full_name,role').eq('link_code', code.trim().toUpperCase()).maybeSingle();
  if (!st || st.role === 'pending') return void send(chatId, '❌ Kod noto‘g‘ri yoki eskirgan.');
  await admin.from('ka_staff').update({ tg_user_id: null }).eq('tg_user_id', m.from.id);
  await admin.from('ka_staff').update({ tg_user_id: m.from.id, link_code: null }).eq('id', st.id);
  await send(chatId, `✅ ${esc(st.full_name)}, bot CRM hisobingizga bog‘landi (${st.role}).\n\nEndi yangi taqrizlar${st.role !== 'moderator' ? ' va to‘lov cheklari' : ''} shu yerga keladi.${st.role !== 'kassir' ? '\n📤 Kitob faylini biriktirish: /yukla' : ''}`);
}

async function startUpload(chatId: number, staff: any) {
  if (!staff || !['admin', 'moderator'].includes(staff.role)) return void send(chatId, 'Bu buyruq faqat bog‘langan admin/moderator uchun. Avval: /ulash KOD');
  const { data: books } = await admin.from('ka_books').select('id,title,pdf_file_id,audio_file_id,guide_file_id,qa_file_id,testpdf_file_id').order('id', { ascending: false }).limit(40);
  if (!books?.length) return void send(chatId, 'Avval CRM’da kitob qo‘shing.');
  await send(chatId, '📤 Qaysi kitobga fayl biriktiramiz?', {
    reply_markup: { inline_keyboard: books.map(b => [{ text: `${b.title} ${b.pdf_file_id ? '📄' : ''}${b.audio_file_id ? '🎧' : ''}${b.guide_file_id ? '📘' : ''}${b.qa_file_id ? '❓' : ''}${b.testpdf_file_id ? '📝' : ''}`.slice(0, 60), callback_data: `up:${b.id}` }]) }
  });
}

async function onUploadFile(chatId: number, s: Session, m: any) {
  const kind = s.data.kind as BookFileKind;
  let fid: string | null = null;
  if (kind === 'audio') fid = m.audio?.file_id || m.voice?.file_id || (m.document && /audio/.test(m.document.mime_type || '') ? m.document.file_id : null);
  else if (kind === 'trailer') fid = m.video?.file_id || (m.document && /video/.test(m.document.mime_type || '') ? m.document.file_id : null);
  else fid = m.document?.file_id || null;
  if (!fid) return void send(chatId, kind === 'audio' ? '🎧 Audio fayl yuboring (mp3/m4a).' : kind === 'trailer' ? '🎬 Video yuboring.' : '📄 Faylni <b>hujjat (document)</b> sifatida yuboring.');
  if (!BOOK_FILE_LABEL[kind]) return;
  await admin.from('ka_books').update({ [`${kind}_file_id`]: fid }).eq('id', s.data.bookId);
  await setSession(chatId, null);
  await send(chatId, `✅ Fayl biriktirildi (${BOOK_FILE_LABEL[kind]}). A’zolar endi uni botdan oladi.\nYana biriktirish: /yukla`);
}

// =========================================================
// 🎧 Audio / 📄 PDF kitoblar — tanlang va yuklab oling
// =========================================================
const FPAGE = 10;
async function showFiles(chatId: number, member: any, kind: 'audio' | 'pdf', page = 0, messageId?: number) {
  const col = kind === 'audio' ? 'audio' : 'pdf';
  const { data: books, count } = await admin.from('ka_books').select('id,title,author,premium', { count: 'exact' })
    .eq('active', true).or(`${col}_file_id.not.is.null,${col}_path.not.is.null`)
    .order('sort').order('id', { ascending: false }).range(page * FPAGE, page * FPAGE + FPAGE - 1);
  const title = kind === 'audio' ? '🎧 <b>Audio kitoblar</b>' : '📄 <b>PDF kitoblar</b>';
  if (!books?.length) return void send(chatId, `${title}\n\nHozircha fayllar qo‘shilmagan. Tez orada! 📚`);
  const rows: any[] = books.map(b => [{ text: `${b.premium ? '🔒 ' : ''}${kind === 'audio' ? '🎧' : '📄'} ${b.title}${b.author ? ` — ${b.author}` : ''}`.slice(0, 60), callback_data: `f:${b.id}:${kind}` }]);
  const nav: any[] = [];
  if (page > 0) nav.push({ text: '⬅️', callback_data: `lst:${kind}:${page - 1}` });
  if ((count || 0) > (page + 1) * FPAGE) nav.push({ text: '➡️', callback_data: `lst:${kind}:${page + 1}` });
  if (nav.length) rows.push(nav);
  const text = `${title} (${count})\nKitobni bosing — fayl shu yerga yuklanadi 👇`;
  if (messageId) {
    const r = await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } });
    if (r.ok) return;
  }
  await send(chatId, text, { reply_markup: { inline_keyboard: rows } });
}

// =========================================================
// 🎓 Kitobxonlik Akademiyasi tayyorlov kurslari — ro'yxat
// =========================================================
const FORMATS = ['Onlayn', 'Oflayn'];
const SLOTS = ['Ertalab', 'Tushdan keyin', 'Kechqurun'];

async function startCourse(chatId: number, member: any) {
  const info = await getSetting<{ text: string }>('courseInfo', { text: '🎓 <b>Kitobxonlik Akademiyasi tayyorlov kurslari</b>' });
  const { data: last } = await admin.from('ka_course_regs').select('id,status,format,time_slot,created_at').eq('member_id', member.id).neq('status', 'Bekor').order('id', { ascending: false }).limit(1).maybeSingle();
  if (last) {
    return void send(chatId, `${info.text}\n\n✅ Siz allaqachon ro‘yxatdan o‘tgansiz (№ ${last.id}, ${fmtDate(last.created_at)}).\n📌 ${esc(last.format || '')} · ${esc(last.time_slot || '')}\n📍 Holat: <b>${esc(last.status)}</b>\n\nAdministrator siz bilan bog‘lanadi.`, {
      reply_markup: { inline_keyboard: [[{ text: '❌ Arizani bekor qilish', callback_data: `crs:cancel:${last.id}` }]] }
    });
  }
  const d = { name: member.full_name, year: member.birth_year || null, phone: member.phone || '', city: member.city || '' };
  await setSession(chatId, 'crs_confirm', d);
  await send(chatId, `${info.text}\n\n📝 <b>Ariza</b> — ma’lumotlaringizni tekshiring:\n\n👤 ${esc(d.name)}\n🎂 ${d.year || '—'}\n📱 ${esc(d.phone || '—')}\n🏙 ${esc(d.city || '—')}`, {
    reply_markup: { inline_keyboard: [[{ text: '✅ To‘g‘ri, davom etish', callback_data: 'crs:ok' }], [{ text: '✏️ O‘zgartirish', callback_data: 'crs:edit' }]] }
  });
}

async function courseAskFormat(chatId: number, s: Session) {
  await setSession(chatId, 'crs_format', s.data);
  await send(chatId, '💻 Qaysi shaklda o‘qimoqchisiz?', { reply_markup: { inline_keyboard: [FORMATS.map(f => ({ text: f === 'Onlayn' ? '💻 Onlayn' : '🏫 Oflayn', callback_data: `crs:f:${f}` }))] } });
}

async function onCourseText(chatId: number, member: any, s: Session, m: any) {
  const raw = String(m.text || '').trim();
  switch (s.step) {
    case 'crs_name':
      if (raw.length < 3) return void send(chatId, 'Familiya va ismni to‘liq yozing.');
      await setSession(chatId, 'crs_year', { ...s.data, name: raw.replace(/\s+/g, ' ').slice(0, 80) });
      return void send(chatId, '🎂 Tug‘ilgan yilingiz? (masalan: 2001)');
    case 'crs_year': {
      const year = parseInt(raw, 10);
      if (!(year >= 1920 && year <= new Date().getFullYear())) return void send(chatId, 'Tug‘ilgan yilni 4 ta raqam bilan yozing, masalan: 2001');
      const chk = await ageCheck(year);
      if (!chk.ok) { await setSession(chatId, null); return void send(chatId, `🙏 Kurslar hozircha <b>${chk.r.min}–${chk.r.max} yoshdagilar</b> uchun (siz ${chk.age} yoshdasiz).`, { reply_markup: await menu() }); }
      await setSession(chatId, 'crs_phone', { ...s.data, year });
      return void send(chatId, '📱 Telefon raqamingiz:', { reply_markup: { keyboard: [[{ text: B_PHONE, request_contact: true }], [{ text: B_CANCEL }]], resize_keyboard: true } });
    }
    case 'crs_phone': {
      const phone = normPhone(m.contact?.phone_number || raw);
      if (!phone) return void send(chatId, 'Raqamni to‘g‘ri kiriting, masalan: +998 90 123 45 67');
      await setSession(chatId, 'crs_city', { ...s.data, phone });
      return void send(chatId, '🏙 Shahar yoki tumaningiz:', { reply_markup: CANCEL_KB });
    }
    case 'crs_city':
      if (raw.length < 2) return void send(chatId, 'Shahar yoki tuman nomini yozing.');
      await send(chatId, '✅ Qabul qilindi.', { reply_markup: { remove_keyboard: true } });
      return courseAskFormat(chatId, { step: 'crs_city', data: { ...s.data, city: raw.slice(0, 60) } });
  }
}

async function onCourseCallback(chatId: number, member: any, rest: string, q: any) {
  const s = await getSession(chatId);
  if (rest.startsWith('cancel:')) {
    const id = Number(rest.slice(7));
    await admin.from('ka_course_regs').update({ status: 'Bekor' }).eq('id', id).eq('member_id', member.id);
    await notifyStaff(`❌ Kurs arizasi bekor qilindi: № ${id} — <b>${esc(member.full_name)}</b>`);
    return void send(chatId, 'Arizangiz bekor qilindi. Istalgan vaqtda qayta yozilishingiz mumkin: /kurs', { reply_markup: await menu() });
  }
  if (rest === 'ok' && s.step === 'crs_confirm') {
    if (!s.data.year) { await setSession(chatId, 'crs_year', s.data); return void send(chatId, '🎂 Tug‘ilgan yilingiz? (masalan: 2001)', { reply_markup: CANCEL_KB }); }
    const chk = await ageCheck(Number(s.data.year));
    if (!chk.ok) { await setSession(chatId, null); return void send(chatId, `🙏 Kurslar hozircha <b>${chk.r.min}–${chk.r.max} yoshdagilar</b> uchun.`); }
    if (!s.data.phone) { await setSession(chatId, 'crs_phone', s.data); return void send(chatId, '📱 Telefon raqamingiz:', { reply_markup: { keyboard: [[{ text: B_PHONE, request_contact: true }], [{ text: B_CANCEL }]], resize_keyboard: true } }); }
    if (!s.data.city) { await setSession(chatId, 'crs_city', s.data); return void send(chatId, '🏙 Shahar yoki tumaningiz:', { reply_markup: CANCEL_KB }); }
    return courseAskFormat(chatId, s);
  }
  if (rest === 'edit' && s.step === 'crs_confirm') {
    await setSession(chatId, 'crs_name', s.data);
    return void send(chatId, '👤 Familiya va ismingiz:', { reply_markup: CANCEL_KB });
  }
  if (rest.startsWith('f:') && s.step === 'crs_format') {
    const format = FORMATS.find(f => f === rest.slice(2)) || 'Onlayn';
    await setSession(chatId, 'crs_time', { ...s.data, format });
    return void send(chatId, `💻 ${format}\n\n🕒 Qaysi vaqt sizga qulay?`, { reply_markup: { inline_keyboard: SLOTS.map((t, i) => [{ text: ['🌅', '☀️', '🌙'][i] + ' ' + t, callback_data: `crs:t:${i}` }]) } });
  }
  if (rest.startsWith('t:') && s.step === 'crs_time') {
    const slot = SLOTS[Number(rest.slice(2))] || SLOTS[0];
    const d = s.data;
    const { data: reg, error } = await admin.from('ka_course_regs').insert({
      member_id: member.id, tg_user_id: q.from.id, full_name: d.name, birth_year: d.year, phone: d.phone, city: d.city, format: d.format, time_slot: slot
    }).select('id').single();
    if (error) { console.error(error); return void send(chatId, '⚠️ Saqlab bo‘lmadi, qayta urinib ko‘ring: /kurs'); }
    // A'zo profilini ham yangilab qo'yamiz
    await admin.from('ka_members').update({ full_name: d.name, birth_year: d.year, phone: d.phone, city: d.city, age: ageOf(Number(d.year)) }).eq('id', member.id);
    await setSession(chatId, null);
    await send(chatId, `🎉 <b>Arizangiz qabul qilindi!</b> № ${reg.id}\n\n👤 ${esc(d.name)} · ${d.year}\n📱 ${esc(d.phone)} · 🏙 ${esc(d.city)}\n💻 ${esc(d.format)} · 🕒 ${esc(slot)}\n\nKitobxonlik Akademiyasi tayyorlov kurslari administratori tez orada siz bilan bog‘lanadi.`, { reply_markup: await menu() });
    await notifyStaff(`🎓 <b>Yangi kurs arizasi № ${reg.id}</b>\n👤 ${esc(d.name)} (${d.year}, ${ageOf(Number(d.year))} yosh)\n📱 ${esc(d.phone)}\n🏙 ${esc(d.city)}\n💻 ${esc(d.format)} · 🕒 ${esc(slot)}${q.from.username ? `\n✈️ @${esc(q.from.username)}` : ''}`, ['admin', 'moderator', 'kassir'], {
      reply_markup: { inline_keyboard: [[{ text: '📞 Bog‘lanildi', callback_data: `cr:${reg.id}:b` }, { text: '✅ Qabul', callback_data: `cr:${reg.id}:q` }, { text: '❌ Bekor', callback_data: `cr:${reg.id}:x` }]] }
    });
  }
}

// =========================================================
// 🛠 Bot adminligi (CRM'siz): /admin KOD · fayl yuborish · /arizalar · /statistika · /kitobadmin
// =========================================================
async function isAdmin(tgId: number, staff: any) {
  if (staff && ['admin', 'moderator'].includes(staff.role)) return true;
  const { data } = await admin.from('ka_bot_admins').select('tg_user_id').eq('tg_user_id', tgId).maybeSingle();
  return !!data;
}

async function adminLogin(chatId: number, m: any, code: string) {
  if (!code && await isAdmin(m.from.id, await getStaff(m.from.id))) return adminPanel(chatId);
  const real = await getSecret('bot_admin_code');
  if (!code || !real || code.trim().toUpperCase() !== real) return void send(chatId, '❌ Kod noto‘g‘ri.');
  await admin.from('ka_bot_admins').upsert({ tg_user_id: m.from.id, chat_id: chatId, full_name: [m.from.first_name, m.from.last_name].filter(Boolean).join(' '), username: m.from.username || null });
  await send(chatId, '✅ Siz bot adminisiz. Pastdagi menyuda “🛠 Admin panel” tugmasi paydo bo‘ldi.', { reply_markup: await menu(true) });
  await send(chatId, '' +
    '🎧 <b>Audio kitob:</b> /audiokitob (yoki Admin panel → «➕ 🎧 Audio kitob») — kitobni tanlaysiz, keyin hamma fayllarni birdan yuborasiz.\n' +
    '📤 <b>Tezkor:</b> audio (mp3/m4a) yoki PDF faylni shu chatga yuboring. Izohiga (caption) <code>Kitob nomi — Muallif</code> yozing; yozmasangiz, bot nomini so‘raydi. Nomi bir xil kitobga audio va PDF birga biriktiriladi.\n' +
    '📋 /arizalar — kurs arizalari (+ Excel/CSV fayl)\n📊 /statistika — umumiy ko‘rsatkichlar\n📚 /kitobadmin — kitoblar ro‘yxati va o‘chirish\n\nYangi a’zo va arizalar haqida xabarlar shu yerga keladi.');
  return adminPanel(chatId);
}

// ---------------- 🛠 Admin panel ----------------
type ContestDoc = { fileId?: string; type?: 'document' | 'photo'; fileName?: string; text?: string; updatedAt?: string };
type ContestDocs = { nizom?: ContestDoc; list?: ContestDoc };
const DOC_TITLE: Record<string, string> = { nizom: '📜 Tanlov nizomi', list: '📋 Tanlov kitoblari ro‘yxati' };

async function adminPanel(chatId: number) {
  const docs = await getSetting<ContestDocs>('contestDocs', {});
  const { count: books } = await admin.from('ka_books').select('id', { count: 'exact', head: true }).eq('active', true);
  const mark = (d?: ContestDoc) => (d?.fileId || d?.text ? '✅' : '➕');
  await send(chatId, `🛠 <b>Admin panel</b>\n\n📚 Kitoblar: ${books || 0}\n${mark(docs.nizom)} Tanlov nizomi · ${mark(docs.list)} Tanlov kitoblari ro‘yxati\n\n<i>Audio yoki PDF faylni istalgan vaqtda shu chatga yuborsangiz ham kitob qo‘shiladi (bir nechtasini birdan ham).</i>`, {
    reply_markup: { inline_keyboard: [
      [{ text: '➕ 🎧 Audio kitob', callback_data: 'ap:audio' }, { text: '➕ 📄 PDF kitob', callback_data: 'ap:pdf' }],
      [{ text: '➕ 🎬 Video dars (30 daqiqagacha)', callback_data: 'ap:video' }],
      [{ text: '➕ 🎙 Audio savol-javob (qo‘llanma)', callback_data: 'ap:qa' }],
      [{ text: '🎙 Sinov tanlovi: ovozli savollarni yozish', callback_data: 'ap:vq' }],
      [{ text: `${mark(docs.nizom)} 📜 Tanlov nizomi`, callback_data: 'ap:nizom' }, { text: `${mark(docs.list)} 📋 Kitoblar ro‘yxati`, callback_data: 'ap:list' }],
      [{ text: '📱 Ilovaga kirish (parolsiz)', callback_data: 'ap:login' }, { text: '📲 Android ilova (APK)', callback_data: 'ap:apk' }],
      [{ text: '📚 Kitoblarni boshqarish', callback_data: 'ap:books' }],
      [{ text: '🎓 Kurs arizalari', callback_data: 'ap:regs' }, { text: '📊 Statistika', callback_data: 'ap:stats' }]
    ] }
  });
}

async function adminPanelAction(chatId: number, a: string) {
  if (a === 'video') return adminVideoStart(chatId);
  if (a === 'vq') return adminVQList(chatId);
  if (a === 'audio') return adminAudioStart(chatId);
  if (a === 'qa') return adminQaStart(chatId);
  if (a === 'audio' || a === 'pdf') {
    await setSession(chatId, 'adm_wait', { kind: a });
    return void send(chatId, a === 'audio'
      ? '🎧 Audio fayl(lar)ni yuboring (mp3/m4a). Bir nechtasini birdan yuborish mumkin.\nIzohga <code>Kitob nomi — Muallif</code> yozsangiz, nom shunday bo‘ladi; yozmasangiz fayl nomidan olinadi.'
      : '📄 PDF fayl(lar)ni <b>hujjat</b> sifatida yuboring. Bir nechtasini birdan yuborish mumkin.\nIzohga <code>Kitob nomi — Muallif</code> yozing yoki fayl nomidan olinadi.', { reply_markup: CANCEL_KB });
  }
  if (a === 'nizom' || a === 'list') {
    const docs = await getSetting<ContestDocs>('contestDocs', {});
    await setSession(chatId, 'adm_doc', { doc: a });
    const cur = docs[a as 'nizom' | 'list'];
    return void send(chatId, `${DOC_TITLE[a]}\n\n${cur?.fileId || cur?.text ? `Hozirgisi: ${cur.fileName ? esc(cur.fileName) : cur.text ? 'matn' : 'fayl'} (${cur.updatedAt ? fmtDate(cur.updatedAt) : ''}). Yangisi uni almashtiradi.\n\n` : ''}Faylni yuboring (PDF, Word, rasm) <b>yoki</b> matnini shu yerga yozing:`, { reply_markup: CANCEL_KB });
  }
  if (a === 'login') return loginCode(chatId, chatId);
  if (a === 'apk') return sendAppApk(chatId);
  if (a === 'books') return adminBooks(chatId);
  if (a === 'regs') return adminCourseRegs(chatId);
  if (a === 'stats') return adminStats(chatId);
}

async function adminSaveDoc(chatId: number, s: Session, m: any) {
  const doc = s.data.doc as 'nizom' | 'list';
  const raw = String(m.text || '').trim();
  let d: ContestDoc;
  if (m.document) d = { fileId: m.document.file_id, type: 'document', fileName: m.document.file_name || '' };
  else if (m.photo?.length) d = { fileId: m.photo[m.photo.length - 1].file_id, type: 'photo', fileName: 'rasm' };
  else if (raw.length >= 10) d = { text: raw.slice(0, 3800) };
  else return void send(chatId, 'Fayl yuboring yoki kamida bir necha so‘zdan iborat matn yozing.');
  d.updatedAt = new Date().toISOString();
  const docs = await getSetting<ContestDocs>('contestDocs', {});
  docs[doc] = d;
  await admin.from('ka_settings').upsert({ key: 'contestDocs', value: docs, updated_at: new Date().toISOString() });
  await setSession(chatId, null);
  await send(chatId, `✅ ${DOC_TITLE[doc]} saqlandi. A’zolar uni menyudagi “${doc === 'nizom' ? B_NIZOM : B_TLIST}” tugmasidan oladi.`, {
    reply_markup: { inline_keyboard: [[{ text: '📢 Hammaga e’lon qilish', callback_data: `ad:${doc}` }], [{ text: '🛠 Admin panel', callback_data: 'ap:panel' }]] }
  });
  await send(chatId, 'Menyu 👇', { reply_markup: await menu() });
}

// ---------------- Oldindan belgilangan adminlar (username bo'yicha) ----------------
// ka_settings.pendingAdmins = ["laylopardayeva", ...] — shu odam botga birinchi yozganda admin bo'ladi.
let pendingCache: { at: number; list: string[] } = { at: 0, list: [] };
async function promotePendingAdmin(chatId: number, from: any) {
  const uname = String(from?.username || '').toLowerCase();
  if (!uname) return;
  if (Date.now() - pendingCache.at > 60_000) pendingCache = { at: Date.now(), list: (await getSetting<string[]>('pendingAdmins', [])).map(x => String(x).toLowerCase().replace(/^@/, '')) };
  if (!pendingCache.list.includes(uname)) return;
  await admin.from('ka_bot_admins').upsert({ tg_user_id: from.id, chat_id: chatId, full_name: [from.first_name, from.last_name].filter(Boolean).join(' '), username: from.username });
  const rest = pendingCache.list.filter(x => x !== uname);
  await admin.from('ka_settings').upsert({ key: 'pendingAdmins', value: rest });
  pendingCache = { at: Date.now(), list: rest };
  await send(chatId, '✅ <b>Siz bot adminisiz!</b>\n\nMenyudagi <b>🛠 Admin panel</b> orqali kitoblar, tanlov nizomi, kurs arizalari va statistikani boshqarasiz.\n📱 Ilovaga kirish kodi: /kirish', { reply_markup: await menu(true) });
  await notifyStaff(`🛡 Yangi admin faollashdi: <b>${esc([from.first_name, from.last_name].filter(Boolean).join(' '))}</b> (@${esc(from.username)})`, ['admin']);
}

// ---------------- 📲 Android ilovani bot orqali yuborish ----------------
// Eng so'nggi GitHub Release'dagi APK bir marta Telegram'ga yuklanadi, keyin file_id bilan tez yuboriladi.
// Foydalanuvchi xabarni istalgan odamga forward qilishi mumkin.
const APK_REPO = 'bekmurodovm460-sudo/Registancrm';
async function sendAppApk(chatId: number) {
  await tg('sendChatAction', { chat_id: chatId, action: 'upload_document' });
  const caption = `📲 <b>Kitobxonlik Akademiyasi</b> — Android ilova\n\nO‘rnatish: faylni bosing → “O‘rnatish”. Telefon so‘rasa, “Noma’lum manbalardan o‘rnatish”ga ruxsat bering.\nEski versiya o‘rnatilmasa — avval uni o‘chirib, keyin o‘rnating.\n\n↪️ Bu xabarni boshqalarga ham yuborishingiz (Forward) mumkin.`;
  let tag = '', url = '';
  try {
    const rel = await fetch(`https://api.github.com/repos/${APK_REPO}/releases/latest`, { headers: { 'User-Agent': 'kitobxonlik-bot', Accept: 'application/vnd.github+json' } }).then(r => r.json());
    tag = rel.tag_name || '';
    url = (rel.assets || []).find((a: any) => /\.apk$/i.test(a.name))?.browser_download_url || '';
  } catch (e) { console.error('apk release', e); }
  const cached = await getSetting<{ tag?: string; fileId?: string }>('apkFile', {});
  if (cached.fileId && (!tag || cached.tag === tag)) {
    const r = await tg('sendDocument', { chat_id: chatId, document: cached.fileId, caption, parse_mode: 'HTML' });
    if (r.ok) return;
  }
  if (!url) return void send(chatId, '⚠️ Ilova fayli hozir topilmadi. Keyinroq urinib ko‘ring.');
  const bin = await fetch(url, { headers: { 'User-Agent': 'kitobxonlik-bot' } });
  if (!bin.ok) return void send(chatId, '⚠️ Ilova faylini yuklab bo‘lmadi. Keyinroq urinib ko‘ring.');
  const fd = new FormData();
  fd.append('chat_id', String(chatId));
  fd.append('caption', caption);
  fd.append('parse_mode', 'HTML');
  fd.append('document', new Blob([await bin.arrayBuffer()], { type: 'application/vnd.android.package-archive' }), 'Kitobxonlik-Akademiyasi.apk');
  const r = await tg('sendDocument', fd);
  if (!r.ok) return void send(chatId, '⚠️ Faylni yuborib bo‘lmadi: ' + esc(r.description || ''));
  const fileId = r.result?.document?.file_id;
  if (fileId) await admin.from('ka_settings').upsert({ key: 'apkFile', value: { tag, fileId } });
}

// ---------------- 📱 Ilovaga parolsiz kirish ----------------
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
async function loginCode(chatId: number, tgId: number) {
  const staff = await getStaff(tgId);
  const { data: ba } = await admin.from('ka_bot_admins').select('tg_user_id').eq('tg_user_id', tgId).maybeSingle();
  if (!ba && (!staff || staff.role === 'pending')) return void send(chatId, '🔒 Ilovaga kirish faqat xodimlar uchun. Avval: /admin KOD');
  const rnd = crypto.getRandomValues(new Uint8Array(8));
  const code = [...rnd].map(b => CODE_ABC[b % CODE_ABC.length]).join('');
  // Shu odamning eski ishlatilmagan kodlari bekor
  await admin.from('ka_login_codes').delete().eq('tg_user_id', tgId).is('used_at', null);
  await admin.from('ka_login_codes').insert({ code_hash: await sha256Hex(code), tg_user_id: tgId, expires_at: new Date(Date.now() + 5 * 60000).toISOString() });
  const appUrl = await getSetting<string>('appUrl', '') || (await getSetting<string>('miniAppUrl', '')).replace(/miniapp\.html.*$/, '');
  const pretty = `${code.slice(0, 4)}-${code.slice(4)}`;
  await send(chatId, `📱 <b>Ilovaga kirish kodi</b>\n\n<code>${pretty}</code>\n\n⏳ 5 daqiqa amal qiladi, bir marta ishlatiladi.\nIlovada “📲 Telegram kodi bilan kirish” → kodni kiriting.\n\n⚠️ Kodni hech kimga bermang.`,
    appUrl ? { reply_markup: { inline_keyboard: [[{ text: '🌐 Brauzerda ochish', url: `${appUrl}#kod=${code}` }]] } } : {});
}

/** A'zoga hujjatni yuborish (nizom / ro'yxat) */
async function sendContestDoc(chatId: number, doc: 'nizom' | 'list', intro = '') {
  const docs = await getSetting<ContestDocs>('contestDocs', {});
  const d = docs[doc];
  const r = await getSetting<AgeRange>('ageRange', DEFAULT_AGE);
  const title = `${DOC_TITLE[doc]}\n🏆 «${esc(r.title)}» (${r.min}–${r.max} yosh)`;
  if (!d?.fileId && !d?.text) return { ok: false, r: await send(chatId, `${title}\n\nHali e’lon qilinmagan. Tez orada shu yerda bo‘ladi!`) };
  if (d.text) {
    const full = `${intro}${title}\n\n${esc(d.text)}`;
    let last: any;
    for (let i = 0; i < full.length; i += 3900) last = await send(chatId, full.slice(i, i + 3900));
    return { ok: !!last?.ok };
  }
  const res = await tg(d.type === 'photo' ? 'sendPhoto' : 'sendDocument', { chat_id: chatId, [d.type === 'photo' ? 'photo' : 'document']: d.fileId, caption: `${intro}${title}`, parse_mode: 'HTML' });
  return { ok: !!res.ok };
}

async function announceDoc(chatId: number, doc: 'nizom' | 'list') {
  const { data: members } = await admin.from('ka_members').select('chat_id').eq('status', 'active').not('chat_id', 'is', null);
  await send(chatId, `📢 ${members?.length || 0} ta a’zoga yuborilmoqda…`);
  let ok = 0;
  for (const mb of members || []) {
    const r = await sendContestDoc(mb.chat_id, doc, '📢 ').catch(() => ({ ok: false }));
    if (r.ok) ok++;
    await new Promise(res => setTimeout(res, 45));
  }
  await send(chatId, `✅ Yuborildi: ${ok} / ${members?.length || 0}`);
}

async function adminFile(chatId: number, m: any) {
  const isPdf = !!m.document && (/pdf/.test(m.document.mime_type || '') || /\.pdf$/i.test(m.document.file_name || ''));
  const kind: 'audio' | 'pdf' = isPdf ? 'pdf' : 'audio';
  if (kind === 'audio') return adminAudio(chatId, m);
  const file = m.audio || m.document;
  const guess = String(m.caption || '').trim() ||
    (m.audio ? [m.audio.title, m.audio.performer].filter(Boolean).join(' — ') : '') ||
    String(file.file_name || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim();
  if (m.caption) return adminSaveFile(chatId, kind, file.file_id, String(m.caption));
  if (guess.length >= 2) return adminSaveFile(chatId, kind, file.file_id, guess);
  await setSession(chatId, 'adm_title', { kind, fileId: file.file_id, guess });
  await send(chatId, `📄 PDF fayl qabul qilindi.\n\nKitob nomini yozing (<code>Nomi — Muallif</code>)${guess ? ` yoki tugmani bosing` : ''}:`, {
    reply_markup: guess ? { keyboard: [[{ text: guess.slice(0, 60) }], [{ text: B_CANCEL }]], resize_keyboard: true } : CANCEL_KB
  });
}

// =========================================================
// 🎧 Audio qismlar: bitta kitobning boblari alohida fayl bo'lib kelsa — bitta kitobga yig'iladi
// =========================================================
const PARTS_TTL = 3 * 3600_000;
type PendingAudio = { fileId: string; dur: number | null; size: number | null; n: number | null; title: string | null; seq?: number | null };
/** Joriy «qismlarni yuborish» konteksti: tanlangan kitob + yangilanib turadigan holat xabari */
const partsCtx = (s: Session) => (!s.step || s.step === 'adm_wait') && s.data?.partsBook && Date.now() - Number(s.data.at || 0) < PARTS_TTL ? s.data : null;

// =========================================================
// 🎙 Audio savol-javob: ustoz qo'llanmadagi savol-javoblarni o'qib yuboradi → Mini App'da ketma-ket tinglanadi
// =========================================================
async function adminQaStart(chatId: number) {
  await setSession(chatId, 'adm_qa_book', {});
  const { data: books } = await admin.from('ka_books').select('id,title,qa_audio').eq('active', true).order('id', { ascending: false }).limit(8);
  await send(chatId, '🎙 <b>Audio savol-javob</b>\n\nQo‘llanmadagi savol va javobni o‘z ovozingizda o‘qib yuborasiz — kitobxon ularni ilovada audio kitob kabi ketma-ket tinglaydi.\n\n<b>1.</b> Kitobni tanlang yoki nomini yozing\n<b>2.</b> 🎤 Ovozli xabar yoki audio fayl yuboring — <b>har biri bitta savol-javob</b>\n<b>3.</b> Izohga (caption) savol matnini yozsangiz — ro‘yxatda sarlavha bo‘ladi', {
    reply_markup: { inline_keyboard: (books || []).map(b => [{ text: `📘 ${b.title}${b.qa_audio ? ` · 🎙${b.qa_audio}` : ''}`.slice(0, 60), callback_data: `qab:${b.id}` }]) }
  });
  await send(chatId, '✍️ Kitob nomi:', { reply_markup: CANCEL_KB });
}
async function adminQaBookText(chatId: number, raw: string) {
  if (raw === B_CANCEL || raw === '/cancel') { await setSession(chatId, null); return void send(chatId, 'Bekor qilindi.', { reply_markup: await menu(true) }); }
  const q = raw.replace(/[%_,()]/g, ' ').trim().slice(0, 80);
  if (q.length < 2) return void send(chatId, 'Kitob nomini yozing.');
  const { data: like } = await admin.from('ka_books').select('id,title,author').ilike('title', `%${q}%`).eq('active', true).limit(6);
  if (!like?.length) return void send(chatId, '❌ Bunday kitob topilmadi. Avval kitobni qo‘shing yoki nomini boshqacha yozing.');
  if (like.length === 1) return adminQaReady(chatId, like[0].id);
  await send(chatId, 'Qaysi kitob?', { reply_markup: { inline_keyboard: like.map(b => [{ text: `📘 ${b.title}${b.author ? ' — ' + b.author : ''}`.slice(0, 60), callback_data: `qab:${b.id}` }]) } });
}
async function qaList(bookId: number) {
  const { data } = await admin.from('ka_qa_audio').select('id,idx,title,duration').eq('book_id', bookId).order('idx');
  return data || [];
}
async function qaCount(bookId: number) {
  const { count } = await admin.from('ka_qa_audio').select('id', { count: 'exact', head: true }).eq('book_id', bookId);
  await admin.from('ka_books').update({ qa_audio: count || 0 }).eq('id', bookId);
  return count || 0;
}
const qaKb = (bookId: number) => ({ inline_keyboard: [[{ text: '✅ Tayyor', callback_data: `qad:${bookId}` }, { text: '📋 Ro‘yxat / o‘chirish', callback_data: `qal:${bookId}` }]] });
async function adminQaReady(chatId: number, bookId: number) {
  const [{ data: b }, items] = await Promise.all([admin.from('ka_books').select('title').eq('id', bookId).maybeSingle(), qaList(bookId)]);
  await setSession(chatId, 'adm_qa', { bookId });
  await send(chatId, `🎙 <b>${esc(b?.title || '')}</b> — audio savol-javob\n📚 Hozir: <b>${items.length} ta</b>${items.length ? ` · ${durFmt(items.reduce((x, i) => x + (i.duration || 0), 0))}` : ''}\n\n🎤 Endi ovozli xabar yoki audio fayllarni yuboring (bir nechtasini birdan ham). Har biri ro‘yxat oxiriga qo‘shiladi.\n<i>Maslahat: avval savolni o‘qing, 2–3 soniya to‘xtang, keyin javobni ayting — kitobxon o‘ylab olishga ulguradi.</i>`, { reply_markup: qaKb(bookId) });
}
async function adminQaAdd(chatId: number, s: Session, m: any) {
  const bookId = Number(s.data.bookId);
  const f = m.voice || m.audio || (m.document && /audio|ogg|mpeg|mp4/.test(m.document.mime_type || '') ? m.document : null);
  if (!f) return void send(chatId, '🎤 Ovozli xabar yoki audio fayl yuboring. Tugatish: «✅ Tayyor».', { reply_markup: qaKb(bookId) });
  const title = String(m.caption || '').trim().slice(0, 300) || (m.audio?.title ? String(m.audio.title).slice(0, 300) : null);
  let row: any = null;
  for (let i = 0; i < 4 && !row; i++) {
    const { data: last } = await admin.from('ka_qa_audio').select('idx').eq('book_id', bookId).order('idx', { ascending: false }).limit(1).maybeSingle();
    const idx = (last?.idx || 0) + 1;
    const r = await admin.from('ka_qa_audio').insert({ book_id: bookId, idx, title, file_id: f.file_id, mime: m.voice ? 'audio/ogg' : (f.mime_type || 'audio/mpeg'), duration: f.duration || null, size: f.file_size || null }).select('idx').single();
    if (!r.error) row = r.data;
  }
  if (!row) return void send(chatId, '⚠️ Saqlanmadi — qayta yuboring.');
  await qaCount(bookId);
  const big = (f.file_size || 0) > TG_MAX;
  await send(chatId, `✅ ${row.idx}-savol-javob qo‘shildi${f.duration ? ` (${durFmt(f.duration)})` : ''}${title ? `: ${esc(title.slice(0, 60))}` : ''}${big ? '\n⚠️ Fayl 20 MB dan katta — ilovada ochilmaydi, qisqaroq qilib yuboring.' : ''}`, { reply_markup: qaKb(bookId) });
}
async function adminQaListMsg(chatId: number, bookId: number) {
  const items = await qaList(bookId);
  if (!items.length) return void send(chatId, '📭 Hali audio savol-javob yo‘q.', { reply_markup: qaKb(bookId) });
  const rows = items.slice(-40).map(i => [{ text: `🗑 ${i.idx}. ${(i.title || `${i.idx}-savol-javob`)}${i.duration ? ` · ${durFmt(i.duration)}` : ''}`.slice(0, 60), callback_data: `qax:${i.id}` }]);
  await send(chatId, `📋 <b>${items.length} ta audio savol-javob</b>${items.length > 40 ? ' (oxirgi 40 tasi)' : ''}\nO‘chirish uchun bosing:`, { reply_markup: { inline_keyboard: [...rows, [{ text: '✅ Tayyor', callback_data: `qad:${bookId}` }]] } });
}

// ---- 1-qadam: kitobni tanlash / yaratish ----
async function adminAudioStart(chatId: number) {
  await setSession(chatId, 'adm_au_book', {});
  const { data: books } = await admin.from('ka_books').select('id,title,audio_file_id').eq('active', true).order('id', { ascending: false }).limit(6);
  const rows = (books || []).map(b => [{ text: `${b.audio_file_id ? '🎧' : '📖'} ${b.title}`.slice(0, 60), callback_data: `aus:${b.id}` }]);
  await send(chatId, '🎧 <b>Audio kitob qo‘shish</b> — 3 qadam:\n\n' +
    '<b>1.</b> Kitob nomini yozing: <code>Nomi — Muallif</code>\n     (yoki pastdan mavjud kitobni tanlang)\n' +
    '<b>2.</b> Audio fayllarni yuborasiz — hammasini <b>birdan belgilab</b> yuborsangiz ham bo‘ladi\n' +
    '<b>3.</b> Muqova rasmi (ixtiyoriy)', { reply_markup: { inline_keyboard: rows } });
  await send(chatId, '✍️ Kitob nomi:', { reply_markup: CANCEL_KB });
}
async function adminAudioBookText(chatId: number, raw: string) {
  if (raw === B_CANCEL || raw === '/cancel') { await setSession(chatId, null); return void send(chatId, 'Bekor qilindi.', { reply_markup: await menu(true) }); }
  if (raw.length < 2) return void send(chatId, 'Kitob nomini yozing: <code>Nomi — Muallif</code>');
  const [t0, ...rest] = raw.split(/\s+[—–-]\s+/);
  const title = t0.replace(/\s+/g, ' ').trim().slice(0, 150), author = rest.join(' — ').trim().slice(0, 100) || null;
  const { data: exact } = await admin.from('ka_books').select('id').ilike('title', title).limit(1).maybeSingle();
  if (exact) { if (author) await admin.from('ka_books').update({ author }).eq('id', exact.id); return adminAudioReady(chatId, exact.id); }
  const { data: like } = await admin.from('ka_books').select('id,title,author').ilike('title', `%${title.replace(/[%_]/g, ' ')}%`).eq('active', true).limit(5);
  if (like?.length) {
    await setSession(chatId, 'adm_au_book', { title, author });
    return void send(chatId, 'Shunga o‘xshash kitob bor. Qaysi biri?', { reply_markup: { inline_keyboard: [
      ...like.map(b => [{ text: `📖 ${b.title}${b.author ? ' — ' + b.author : ''}`.slice(0, 60), callback_data: `aus:${b.id}` }]),
      [{ text: `➕ Yangi kitob: «${title}»`.slice(0, 60), callback_data: 'aun2' }]] } });
  }
  return adminAudioCreate(chatId, title, author);
}
async function adminAudioCreate(chatId: number, title: string, author: string | null) {
  const { data: b, error } = await admin.from('ka_books').insert({ title, author }).select('id').single();
  if (error) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error.message)}`);
  return adminAudioReady(chatId, b.id, true);
}
// ---- 2-qadam: fayllarni kutish (holat xabari har faylda yangilanadi) ----
async function adminAudioReady(chatId: number, bookId: number, created = false) {
  await send(chatId, created ? '✅ Yangi kitob yaratildi.' : '✅ Kitob tanlandi.', { reply_markup: { remove_keyboard: true } });
  const r = await send(chatId, await auStatus(bookId, await listParts(bookId), 'wait'), { reply_markup: auKb(bookId) });
  await setSession(chatId, null, { partsBook: bookId, at: Date.now(), msg: r?.result?.message_id || null, pick: true });
}
const auKb = (bookId: number) => ({ inline_keyboard: [[{ text: '✅ Tayyor', callback_data: `aud:${bookId}` }, { text: '📋 Qismlar / o‘chirish', callback_data: `aul:${bookId}` }], [{ text: '✏️ Nomini o‘zgartirish', callback_data: `rn:${bookId}` }]] });
async function auStatus(bookId: number, parts: Part[], mode: 'wait' | 'add' | 'done') {
  const { data: b } = await admin.from('ka_books').select('title,author,cover_url').eq('id', bookId).maybeSingle();
  const total = parts.reduce((x, p) => x + (p.duration || 0), 0), unk = parts.some(p => !p.duration);
  const cloud = !!(await r2());
  const big = parts.filter(p => (p.size || 0) > TG_MAX && !p.path && !p.r2_key);
  const list = parts.length > 14 ? [...parts.slice(0, 5), null, ...parts.slice(-8)] : parts;
  return `🎧 <b>${esc(b?.title || '')}</b>${b?.author ? ` — ${esc(b.author)}` : ''} <i>(#${bookId})</i>\n\n` +
    (parts.length ? `📚 <b>${parts.length} ta qism</b>${total ? ` · ${durFmt(total)}${unk ? '+' : ''}` : ''}\n` + list.map(p => p ? `${p.idx}. ${esc(p.title || `${p.idx}-qism`)}${p.duration ? ` · ${durFmt(p.duration)}` : ''}${p.r2_key ? ' ☁️' : (p.size || 0) > TG_MAX && !p.path ? cloud ? ' ⏳' : ' ⚠️' : ''}` : '   …').join('\n') : '📭 Hali qism yo‘q.') +
    (big.length && cloud ? `\n\n⏳ <b>${big.length} ta katta fayl</b> ilova uchun bulutga (R2) ko‘chirilmoqda — har biri 1–3 daqiqa. ☁️ — tayyor.` : '') +
    (big.length && !cloud ? `\n\n⚠️ <b>${big.length} ta fayl 20 MB dan katta</b> — Telegram ularni ilova pleyeriga bermaydi (botda yuklab olinadi). Ilovada ham eshitilishi uchun shu qismni CRM → Kitoblar → ✏️ → Audio orqali yuklang.` : '') +
    (mode === 'done' ? '' : `\n\n📎 <b>Audio fayllarni yuboring</b> — bittalab yoki hammasini birdan belgilab. Tartib: fayl nomidagi raqam («3-bob», «04 …») bo‘lmasa — yuborilgan tartib. Shu raqam bilan qayta yuborsangiz — qism almashtiriladi.`) +
    (mode === 'add' ? `\n\n<i>Hammasi yuborilgach «✅ Tayyor» ni bosing.</i>` : '');
}

async function adminAudio(chatId: number, m: any) {
  const file = m.audio || m.document;
  const caption = String(m.caption || '').trim();
  const fname = String(file.file_name || '');
  const tagTitle = m.audio ? String(m.audio.title || '') : '';
  const pa: PendingAudio = { fileId: file.file_id, dur: Number(m.audio?.duration || 0) || null, size: Number(file.file_size || 0) || null, n: null, title: null, seq: Number(m.message_id) || null };
  let part: { n: number; base: string } | null = null;
  for (const nm of [caption, tagTitle, fname]) { if (nm && (part = parsePart(nm))) break; }
  const ctx = partsCtx(await getSession(chatId));
  const ctxBook = ctx ? Number(ctx.partsBook) : null;
  const findBook = async (t: string) => t.length >= 2 ? (await admin.from('ka_books').select('id,title').ilike('title', t.split(/\s+[—–-]\s+/)[0].trim()).limit(1).maybeSingle()).data : null;
  const plain = () => (tagTitle || fname.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim()) || null;

  // Kitob tanlab qo'yilgan («🎧 Audio kitob qo'shish») — hamma fayl shu kitobga
  if (ctx?.pick && ctxBook) { pa.n = part?.n || null; pa.title = part ? null : caption || plain(); return adminAddPart(chatId, ctxBook, pa); }
  if (part) {
    pa.n = part.n;
    const byBase = part.base ? await findBook(part.base) : null;
    if (byBase) return adminAddPart(chatId, byBase.id, pa);
    if (ctxBook) return adminAddPart(chatId, ctxBook, pa);
    pa.title = null;
    return adminAskBook(chatId, pa, part.base);
  }
  // Raqamsiz fayl
  const guess = caption || [tagTitle, m.audio?.performer].filter(Boolean).join(' — ') || fname.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim();
  if (ctxBook && !caption) { pa.title = plain(); return adminAddPart(chatId, ctxBook, pa); }
  const ex = guess ? await findBook(guess) : null;
  if (ex) return adminAddPart(chatId, ex.id, pa);
  if (guess.length >= 2) {
    const [titleRaw, ...rest] = guess.split(/\s+[—–-]\s+/);
    const { data: b, error } = await admin.from('ka_books').insert({ title: titleRaw.replace(/\s+/g, ' ').trim().slice(0, 150), author: rest.join(' — ').trim().slice(0, 100) || null }).select('id').single();
    if (error) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error.message)}`);
    return adminAddPart(chatId, b.id, pa, true);
  }
  return adminAskBook(chatId, pa, '');
}

async function adminAskBook(chatId: number, pa: PendingAudio, base: string) {
  await setSession(chatId, 'adm_part_pick', pa);
  const { data: books } = await admin.from('ka_books').select('id,title').not('audio_file_id', 'is', null).order('id', { ascending: false }).limit(8);
  const rows = (books || []).map(b => [{ text: `🎧 ${b.title}`.slice(0, 60), callback_data: `aub:${b.id}` }]);
  rows.push([{ text: '➕ Yangi kitob', callback_data: 'aun' }]);
  await send(chatId, `🎧 ${pa.n ? `<b>${pa.n}-qism</b>` : 'Audio'}${base ? ` («${esc(base)}»)` : ''} qabul qilindi.

Bu <b>qaysi kitobning</b> qismi?

<i>Keyingi safar qulayroq: 🛠 Admin panel → «➕ 🎧 Audio kitob» — avval kitobni tanlaysiz, keyin hamma fayllarni birdan yuborasiz.</i>`, { reply_markup: { inline_keyboard: rows } });
}

async function adminAddPart(chatId: number, bookId: number, pa: PendingAudio, created = false) {
  const r = await addPart(bookId, { idx: pa.n, title: pa.title, fileId: pa.fileId, duration: pa.dur, size: pa.size, seq: pa.seq });
  if (!r.ok) return void send(chatId, `⚠️ Saqlanmadi: ${esc(r.error || '')}`);
  let parts = r.parts as Part[];
  const todo = parts.filter(p => !p.duration && p.file_id && (!p.size || p.size <= TG_MAX));
  if (todo.length) { await fillDurations(todo, await botToken()); parts = await listParts(bookId); }
  if (await r2()) kickAudioSync();   // ☁️ ilova uchun bulutga ko'chirish (fonda)
  // Holat xabarini yangilash (bir yo'la 20 ta fayl kelsa ham chat to'lib ketmaydi)
  const s = await getSession(chatId);
  const ctx = partsCtx(s);
  const same = ctx && Number(ctx.partsBook) === bookId;
  const text = (created ? '🆕 ' : '') + await auStatus(bookId, parts, 'add');
  let msg = same ? ctx.msg : null;
  if (msg) {
    const e = await tg('editMessageText', { chat_id: chatId, message_id: msg, text, parse_mode: 'HTML', reply_markup: auKb(bookId) }).catch(() => null);
    if (!e?.ok && !/not modified/i.test(e?.description || '')) msg = null;
  }
  if (!msg) msg = (await send(chatId, text, { reply_markup: auKb(bookId) }))?.result?.message_id || null;
  if (!same || ctx.msg !== msg || s.step) await setSession(chatId, null, { partsBook: bookId, at: Date.now(), msg, pick: same ? !!ctx.pick : false });
}

// ---- 3-qadam: tayyor → muqova ----
async function adminAudioDone(chatId: number, bookId: number) {
  const parts = await listParts(bookId);
  const { data: b } = await admin.from('ka_books').select('title,cover_url').eq('id', bookId).maybeSingle();
  await send(chatId, '✅ <b>Saqlandi!</b>\n\n' + await auStatus(bookId, parts, 'done') +
    '\n\n📱 Ilovada: Kitoblar → «🎧 Audio kitoblar». Har qism — alohida bob, ketma-ket ijro etiladi.\n📝 Bob savollari: CRM → Kitoblar → ✏️ → «Audio boblari».');
  if (b?.cover_url) { await setSession(chatId, null); return; }
  await setSession(chatId, 'adm_au_cover', { bookId });
  await send(chatId, '🖼 Endi <b>muqova rasmini</b> yuboring (ixtiyoriy).', { reply_markup: { inline_keyboard: [[{ text: '⏭ Muqovasiz qoldirish', callback_data: 'auc' }]] } });
}
async function adminAudioCover(chatId: number, s: Session, m: any) {
  const ph = m.photo?.length ? m.photo[m.photo.length - 1] : m.document && /^image\//.test(m.document.mime_type || '') ? m.document : null;
  if (!ph) { await setSession(chatId, null); return void send(chatId, 'Muqova qo‘shilmadi. Keyin CRM yoki 📚 Kitoblarni boshqarish orqali qo‘shishingiz mumkin.', { reply_markup: await menu(true) }); }
  const token = await botToken();
  const gf = await tg('getFile', { file_id: ph.file_id }).catch(() => null);
  if (!gf?.ok) return void send(chatId, '⚠️ Rasm olinmadi — kichikroq rasm yuboring.');
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${gf.result.file_path}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ext = (String(gf.result.file_path).split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z]/g, '') || 'jpg';
  const path = `c/bot-${s.data.bookId}-${Date.now()}.${ext}`;
  const { error } = await admin.storage.from('ka-covers').upload(path, bytes, { contentType: ext === 'png' ? 'image/png' : 'image/jpeg', upsert: true });
  if (error) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error.message)}`);
  await admin.from('ka_books').update({ cover_url: admin.storage.from('ka-covers').getPublicUrl(path).data.publicUrl }).eq('id', s.data.bookId);
  await setSession(chatId, null);
  await send(chatId, '✅ Muqova qo‘shildi. Audio kitob tayyor! 🎉', { reply_markup: await menu(true) });
}

async function adminPartsList(chatId: number, bookId: number) {
  const parts = await listParts(bookId);
  const { data: b } = await admin.from('ka_books').select('title').eq('id', bookId).maybeSingle();
  if (!parts.length) return void send(chatId, `«${esc(b?.title || '')}» — qismlar yo‘q (yagona audio fayl).`);
  await send(chatId, `📋 <b>${esc(b?.title || '')}</b> — ${parts.length} ta qism:\n\n` + parts.map(p => `${p.idx}. ${esc(p.title || `${p.idx}-qism`)}${p.duration ? ` · ${durFmt(p.duration)}` : ''}`).join('\n') + '\n\nO‘chirish uchun tugmani bosing. Qismni almashtirish: shu raqam bilan qayta yuboring (masalan «3-bob»).',
    { reply_markup: { inline_keyboard: parts.slice(0, 40).map(p => [{ text: `🗑 ${p.idx}. ${p.title || `${p.idx}-qism`}`.slice(0, 50), callback_data: `aux:${p.id}` }]) } });
}

async function adminTitle(chatId: number, s: Session, raw: string) {
  if (raw === B_CANCEL || raw === '/cancel') { await setSession(chatId, null); return void send(chatId, 'Bekor qilindi.', { reply_markup: { remove_keyboard: true } }); }
  if (!raw || raw.length < 2) return void send(chatId, 'Kitob nomini yozing.');
  await setSession(chatId, null);
  await send(chatId, '⏳', { reply_markup: { remove_keyboard: true } });
  if (s.data.part) {
    const [titleRaw, ...rest] = raw.split(/\s+[—–-]\s+/);
    const { data: b, error } = await admin.from('ka_books').insert({ title: titleRaw.replace(/\s+/g, ' ').trim().slice(0, 150), author: rest.join(' — ').trim().slice(0, 100) || null }).select('id').single();
    if (error) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error.message)}`);
    return adminAddPart(chatId, b.id, s.data.part, true);
  }
  return adminSaveFile(chatId, s.data.kind, s.data.fileId, raw);
}

async function adminSaveFile(chatId: number, kind: 'audio' | 'pdf', fileId: string, caption: string) {
  const [titleRaw, ...rest] = caption.split(/\s+[—–-]\s+/);
  const title = titleRaw.replace(/\s+/g, ' ').trim().slice(0, 150);
  const author = rest.join(' — ').trim().slice(0, 100) || null;
  const col = kind === 'audio' ? 'audio_file_id' : 'pdf_file_id';
  const { data: existing } = await admin.from('ka_books').select('id,title').ilike('title', title).limit(1).maybeSingle();
  let id: number;
  if (existing) {
    id = existing.id;
    await admin.from('ka_books').update({ [col]: fileId, active: true, ...(author ? { author } : {}) }).eq('id', id);
  } else {
    const { data: b, error } = await admin.from('ka_books').insert({ title, author, [col]: fileId }).select('id').single();
    if (error) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error.message)}`);
    id = b.id;
  }
  await send(chatId, `✅ ${kind === 'audio' ? '🎧 Audio' : '📄 PDF'} ${existing ? 'mavjud kitobga biriktirildi' : 'kitob qo‘shildi'}: <b>${esc(title)}</b>${author ? ` — ${esc(author)}` : ''} (#${id})\nA’zolar endi uni “${kind === 'audio' ? B_AUDIO : B_PDF}” bo‘limidan yuklab oladi.`, {
    reply_markup: { inline_keyboard: [[{ text: '✏️ Nomini o‘zgartirish', callback_data: `rn:${id}` }, { text: '🗑 O‘chirish', callback_data: `bd:${id}` }]] }
  });
}

async function adminRename(chatId: number, s: Session, raw: string) {
  if (raw === B_CANCEL || raw === '/cancel') { await setSession(chatId, null); return void send(chatId, 'Bekor qilindi.', { reply_markup: await menu() }); }
  if (raw.length < 2) return void send(chatId, 'Yangi nomni yozing: <code>Nomi — Muallif</code>');
  const [t, ...rest] = raw.split(/\s+[—–-]\s+/);
  const author = rest.join(' — ').trim() || null;
  await admin.from('ka_books').update({ title: t.trim().slice(0, 150), ...(author ? { author: author.slice(0, 100) } : {}) }).eq('id', s.data.id);
  await setSession(chatId, null);
  await send(chatId, `✅ #${s.data.id} nomi: <b>${esc(t.trim())}</b>${author ? ` — ${esc(author)}` : ''}`, { reply_markup: await menu() });
}

const REG_STATUS: Record<string, string> = { b: 'Bog‘lanildi', q: 'Qabul qilindi', x: 'Bekor' };
async function adminSetRegStatus(chatId: number, id: number, code: string, messageId?: number) {
  const status = REG_STATUS[code];
  if (!status) return;
  const { data: r } = await admin.from('ka_course_regs').update({ status }).eq('id', id).select('id,full_name,tg_user_id,member:ka_members(chat_id)').single();
  if (!r) return;
  await send(chatId, `✔️ № ${id} — ${esc(r.full_name)}: <b>${status}</b>`);
  const chat = (r.member as any)?.chat_id || r.tg_user_id;
  if (chat && code === 'q') await send(chat, `🎓 Tabriklaymiz! Kitobxonlik Akademiyasi tayyorlov kurslariga arizangiz (№ ${id}) <b>qabul qilindi</b>. Administrator dars jadvalini yuboradi.`).catch(() => {});
}

async function adminCourseRegs(chatId: number) {
  const { data: rows } = await admin.from('ka_course_regs').select('*').order('id', { ascending: false }).limit(1000);
  if (!rows?.length) return void send(chatId, '📋 Hali kurs arizasi yo‘q.');
  const by: Record<string, number> = {};
  rows.forEach(r => { by[r.status] = (by[r.status] || 0) + 1; });
  await send(chatId, `📋 <b>Kurs arizalari</b>: ${rows.length}\n${Object.entries(by).map(([k, v]) => `• ${esc(k)}: ${v}`).join('\n')}\n\nSo‘nggi yangi arizalar 👇`);
  for (const r of rows.filter(x => x.status === 'Yangi').slice(0, 10)) {
    await send(chatId, `№ ${r.id} · ${fmtDate(r.created_at)}\n👤 <b>${esc(r.full_name)}</b> (${r.birth_year || '—'})\n📱 ${esc(r.phone || '')} · 🏙 ${esc(r.city || '')}\n💻 ${esc(r.format || '')} · 🕒 ${esc(r.time_slot || '')}`, {
      reply_markup: { inline_keyboard: [[{ text: '📞 Bog‘lanildi', callback_data: `cr:${r.id}:b` }, { text: '✅ Qabul', callback_data: `cr:${r.id}:q` }, { text: '❌ Bekor', callback_data: `cr:${r.id}:x` }]] }
    });
  }
  // Excel'da ochiladigan CSV (UTF-8 BOM, ; ajratgich)
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '﻿' + ['№;F.I.Sh.;Tug‘ilgan yil;Telefon;Shahar/tuman;Format;Vaqt;Holat;Sana',
    ...rows.map(r => [r.id, r.full_name, r.birth_year, r.phone, r.city, r.format, r.time_slot, r.status, fmtDate(r.created_at)].map(q).join(';'))].join('\r\n');
  const fd = new FormData();
  fd.append('chat_id', String(chatId));
  fd.append('caption', `📥 Barcha arizalar (${rows.length}) — Excel’da oching`);
  fd.append('document', new Blob([csv], { type: 'text/csv' }), `kurs_arizalari_${new Date().toISOString().slice(0, 10)}.csv`);
  await tg('sendDocument', fd);
}

async function adminStats(chatId: number) {
  const c = async (t: string, f?: (q: any) => any) => { let q = admin.from(t).select('*', { count: 'exact', head: true }); if (f) q = f(q); const { count } = await q; return count || 0; };
  const [members, week, books, audio, pdf, opens, regs, regsNew, done] = await Promise.all([
    c('ka_members'), c('ka_members', q => q.gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString())),
    c('ka_books', q => q.eq('active', true)), c('ka_books', q => q.not('audio_file_id', 'is', null)), c('ka_books', q => q.not('pdf_file_id', 'is', null)),
    c('ka_book_opens'), c('ka_course_regs'), c('ka_course_regs', q => q.eq('status', 'Yangi')), c('ka_completions')
  ]);
  await send(chatId, `📊 <b>Statistika</b>\n\n👤 A’zolar: <b>${members}</b> (+${week} shu hafta)\n📚 Kitoblar: ${books} · 🎧 ${audio} · 📄 ${pdf}\n⬇️ Yuklab olishlar: ${opens}\n🎓 Kurs arizalari: ${regs} (yangi: ${regsNew})\n🏅 Sertifikatlar: ${done}`);
}

async function adminBooks(chatId: number) {
  const { data: books } = await admin.from('ka_books').select('id,title,author,audio_file_id,pdf_file_id,audio_path,pdf_path').order('id', { ascending: false }).limit(50);
  if (!books?.length) return void send(chatId, 'Kitob yo‘q. Audio yoki PDF faylni shu chatga yuboring.');
  await send(chatId, `📚 <b>Kitoblar</b> (${books.length}) — o‘chirish uchun bosing:`, {
    reply_markup: { inline_keyboard: books.map(b => [{ text: `🗑 #${b.id} ${b.title} ${(b.audio_file_id || b.audio_path) ? '🎧' : ''}${(b.pdf_file_id || b.pdf_path) ? '📄' : ''}`.slice(0, 60), callback_data: `bd:${b.id}` }]) }
  });
}

async function adminDeleteBook(chatId: number, id: number) {
  const { error } = await admin.from('ka_books').delete().eq('id', id);
  await send(chatId, error ? `⚠️ ${esc(error.message)}` : `🗑 Kitob #${id} o‘chirildi.`);
}

// =========================================================
// Xabarlar
// =========================================================
// =========================================================
// 🗂 Katalog (ierarxik)
// =========================================================
async function showCatalog(chatId: number, messageId?: number) {
  const rows = CATALOG.map(c => [{ text: `${c.icon} ${c.name}`, callback_data: c.subs ? `cg:${c.key}` : `cl:${c.key}:0` }]);
  rows.push([{ text: '📚 Barcha kitoblar', callback_data: 'bp:0' }]);
  const text = `🗂 <b>Katalog</b>\n\nYo‘nalishni tanlang — kitoblar yosh, sinf va fanlar kesimida joylashtirilgan:`;
  if (messageId) await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } }).catch(() => send(chatId, text, { reply_markup: { inline_keyboard: rows } }));
  else await send(chatId, text, { reply_markup: { inline_keyboard: rows } });
}
async function showCatalogSec(chatId: number, key: string, messageId?: number) {
  const c = CATALOG.find(x => x.key === key);
  if (!c?.subs) return showCatalogList(chatId, key, 0, messageId);
  const rows: any[] = [];
  for (let i = 0; i < c.subs.length; i += 2) rows.push(c.subs.slice(i, i + 2).map(([k, l]) => ({ text: l, callback_data: `cl:${key}:${k}:0` })));
  rows.push([{ text: '⬅️ Katalog', callback_data: 'cg' }]);
  const text = `${c.icon} <b>${esc(c.name)}</b>${c.note ? `\n<i>${esc(c.note)}</i>` : ''}\n\nBo‘limni tanlang:`;
  if (messageId) await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } }).catch(() => send(chatId, text, { reply_markup: { inline_keyboard: rows } }));
  else await send(chatId, text, { reply_markup: { inline_keyboard: rows } });
}
async function showCatalogList(chatId: number, sec: string, page = 0, messageId?: number) {
  const { data: books, count } = await admin.from('ka_books').select('id,title,author,premium,audio_path,audio_file_id', { count: 'exact' })
    .eq('active', true).contains('sections', [sec]).order('sort').order('id', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
  const rows: any[] = (books || []).map(b => [{ text: `${b.premium ? '🔒 ' : ''}${b.audio_path || b.audio_file_id ? '🎧 ' : ''}${b.title}${b.author ? ` — ${b.author}` : ''}`.slice(0, 60), callback_data: `bk:${b.id}` }]);
  const nav: any[] = [];
  const base = sec.includes(':') ? sec : `${sec}`;
  if (page > 0) nav.push({ text: '⬅️', callback_data: `cl:${base}:${page - 1}` });
  if ((count || 0) > (page + 1) * PAGE) nav.push({ text: '➡️', callback_data: `cl:${base}:${page + 1}` });
  if (nav.length) rows.push(nav);
  const root = sec.split(':')[0];
  rows.push([{ text: '⬅️ Orqaga', callback_data: CATALOG.find(c => c.key === root)?.subs ? `cg:${root}` : 'cg' }]);
  const text = `${catLabel(sec)}\n\n${count ? `📚 Kitoblar: <b>${count}</b>` : '📭 Bu bo‘limga hali kitob qo‘shilmagan. Tez orada!'}`;
  if (messageId) await tg('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } }).catch(() => send(chatId, text, { reply_markup: { inline_keyboard: rows } }));
  else await send(chatId, text, { reply_markup: { inline_keyboard: rows } });
}

// =========================================================
// 🏛 Kutubxona: formulyar, qidiruv, mavjudlik
// =========================================================
type LibInfo = { name: string; address: string; hours: string; phone: string };
async function showLibrary(chatId: number, member: any) {
  const lib = await getSetting<LibInfo>('library', { name: '', address: '', hours: '', phone: '' });
  const { data: loans } = await admin.from('ka_loans').select('id,issued_at,due_at,returned_at,book:ka_books(title)').eq('member_id', member.id).order('id', { ascending: false }).limit(30);
  const onHand = (loans || []).filter(l => !l.returned_at);
  if (!member.card_no) { member.card_no = `F-${String(member.id).padStart(5, '0')}`; await admin.from('ka_members').update({ card_no: member.card_no }).eq('id', member.id); }
  const { data: resv } = await admin.from('ka_reservations').select('id,status,book:ka_books(title)').eq('member_id', member.id).in('status', ['new', 'ready']);
  const now = Date.now();
  const text = `🏛 <b>${esc(lib.name || 'Kutubxona')}</b>${lib.address ? `\n📍 ${esc(lib.address)}` : ''}${lib.hours ? `\n🕘 ${esc(lib.hours)}` : ''}${lib.phone ? `\n☎️ ${esc(lib.phone)}` : ''}\n\n` +
    `🪪 <b>Kitobxon formulyari</b>${member.card_no ? ` № <b>${esc(member.card_no)}</b>` : ''}\n👤 ${esc(member.full_name)}\n📚 Jami olingan: <b>${(loans || []).length}</b> · qo‘lingizda: <b>${onHand.length}</b>` +
    (onHand.length ? '\n\n' + onHand.map(l => `${new Date(l.due_at).getTime() < now ? '🔴' : '🟢'} «${esc((l.book as any)?.title)}» — ${fmtDate(l.due_at).slice(0, 10)} gacha`).join('\n') : '') +
    ((resv || []).length ? '\n\n📌 <b>Bronlarim</b>\n' + resv!.map(r => `${r.status === 'ready' ? '✅ tayyor — olib keting' : '⏳ tayyorlanmoqda'}: «${esc((r.book as any)?.title)}»`).join('\n') : '') +
    `\n\n<i>Kutubxonada formulyar raqamingizni ayting — kitob bir zumda beriladi. Qaytarish muddatini bot eslatib turadi.</i>`;
  await send(chatId, text, { reply_markup: { inline_keyboard: [[{ text: '🔎 Fonddan qidirish va band qilish', callback_data: 'ls' }], [{ text: '🗂 Elektron katalog', callback_data: 'cg' }],
    ...(resv || []).map(r => [{ text: `✖ Bronni bekor qilish: ${(r.book as any)?.title || ''}`.slice(0, 60), callback_data: `rc:${r.id}` }])] } });
}
async function libSearch(chatId: number, q: string) {
  const term = q.replace(/[%,()]/g, ' ').trim().slice(0, 60);
  if (term.length < 2) return void send(chatId, 'Kamida 2 ta harf yozing.');
  const { data: books } = await admin.from('ka_books').select('id,title,author,copies,shelf,pdf_path,pdf_file_id,audio_path,audio_file_id')
    .eq('active', true).or(`title.ilike.%${term}%,author.ilike.%${term}%`).limit(10);
  if (!books?.length) return void send(chatId, `🔎 «${esc(term)}» bo‘yicha hech narsa topilmadi.`, { reply_markup: { inline_keyboard: [[{ text: '🔎 Qayta qidirish', callback_data: 'ls' }]] } });
  const { data: open } = await admin.from('ka_loans').select('book_id').in('book_id', books.map(b => b.id)).is('returned_at', null);
  const busy: Record<number, number> = {};
  (open || []).forEach(l => { busy[l.book_id] = (busy[l.book_id] || 0) + 1; });
  await setSession(chatId, null);
  const lines = books.map(b => {
    const free = Math.max(0, (b.copies || 0) - (busy[b.id] || 0));
    const e = [b.pdf_path || b.pdf_file_id ? '📄' : '', b.audio_path || b.audio_file_id ? '🎧' : ''].join('');
    return `📖 <b>${esc(b.title)}</b>${b.author ? ` — ${esc(b.author)}` : ''}\n   ${b.copies ? (free ? `🟢 Mavjud: ${free}/${b.copies}` : '🔴 Hozir hammasi berilgan') : '⚪ Bosma nusxa yo‘q'}${b.shelf ? ` · 🗄 ${esc(b.shelf)}` : ''}${e ? ` · elektron: ${e}` : ''}`;
  });
  await send(chatId, `🔎 <b>Natijalar</b>\n\n${lines.join('\n\n')}\n\n<i>📌 «Band qilish» — kutubxonachi kitobni siz uchun ajratib qo‘yadi va botga xabar beradi.</i>`, {
    reply_markup: { inline_keyboard: books.slice(0, 8).map(b => [
      { text: `📖 ${b.title}`.slice(0, 34), callback_data: `bk:${b.id}` },
      ...(b.copies ? [{ text: '📌 Band qilish', callback_data: `rv:${b.id}` }] : [])
    ]) }
  });
}

async function reserveBook(chatId: number, member: any, bookId: number) {
  const { data: b } = await admin.from('ka_books').select('id,title,copies').eq('id', bookId).maybeSingle();
  if (!b || !b.copies) return void send(chatId, 'Bu kitobning bosma nusxasi yo‘q.');
  const { count } = await admin.from('ka_reservations').select('id', { count: 'exact', head: true }).eq('member_id', member.id).in('status', ['new', 'ready']);
  if ((count || 0) >= 3) return void send(chatId, '📌 Bir vaqtda ko‘pi bilan 3 ta kitob band qilish mumkin.');
  const { error } = await admin.from('ka_reservations').insert({ book_id: b.id, member_id: member.id });
  if (error) return void send(chatId, error.code === '23505' ? '📌 Bu kitob allaqachon siz uchun band qilingan.' : '⚠️ Band qilib bo‘lmadi, keyinroq urinib ko‘ring.');
  if (!member.card_no) await admin.from('ka_members').update({ card_no: `F-${String(member.id).padStart(5, '0')}` }).eq('id', member.id);
  await send(chatId, `📌 <b>«${esc(b.title)}» band qilindi!</b>\nKutubxonachi kitobni tayyorlagach, shu yerga xabar keladi.`);
  await notifyStaff(`📌 <b>Yangi bron</b>: «${esc(b.title)}»\n👤 ${esc(member.full_name)} · ${esc(member.phone || '')}\nCRM → Kutubxona → Kafedra`, ['admin', 'moderator', 'kassir']);
}

// =========================================================
// 👨‍👩‍👧 «1+3» — farzand + 3 yaqin qarindosh
// =========================================================
// deno-lint-ignore no-explicit-any
async function lessonInvite(chatId: number, member: any, id: number) {
  const { data: mt } = await admin.from('ka_meetings').select('id,title,status,room,group_id,invite_member_id,starts_at').eq('id', id).maybeSingle();
  if (!mt || mt.status === 'ended' || mt.invite_member_id) return void send(chatId, '📅 Bu dars yakunlangan yoki topilmadi. Keyingi darslar haqida bot xabar beradi.');
  if (member?.status === 'blocked') return void send(chatId, '⛔ Hisobingiz vaqtincha cheklangan.');
  let inGroup = !mt.group_id;
  if (member && mt.group_id) {
    const { data } = await admin.from('ka_group_members').select('member_id').eq('group_id', mt.group_id).eq('member_id', member.id).maybeSingle();
    inGroup = !!data;
  }
  const btn = member?.status === 'active' && inGroup
    ? await meetButton('🎥 Darsga kirish', mt.id, mt.room)
    : { text: '🎥 Darsga kirish', web_app: { url: `${await siteBase()}meet.html?g=${await guestCode(mt.id)}` } };
  const when = mt.status === 'live' ? '🔴 Dars hozir jonli efirda!' : `🕒 Boshlanishi: ${fmtDate(mt.starts_at)}`;
  // deno-lint-ignore no-explicit-any
  const rows: any[][] = [[btn]];
  if (!member) rows.push([{ text: '✍️ Akademiyaga a’zo bo‘lish', callback_data: 'rg' }]);
  return void send(chatId, `🎥 <b>${esc(mt.title)}</b>\n${when}\n\n👇 Bosing — dars shu yerda, Telegram ichida ochiladi.`, { reply_markup: { inline_keyboard: rows } });
}
const botLink = async (payload: string) => `https://t.me/${await getSetting<string>('botUsername', '')}?start=${payload}`;
async function showFamily(chatId: number, member: any) {
  const { data: rels } = await admin.from('ka_relatives').select('*').eq('member_id', member.id).order('id');
  const { data: pls } = await admin.from('ka_pledges').select('*').eq('member_id', member.id).neq('status', 'cancelled');
  const list = (rels || []).map(r => `${r.linked_at ? '✅' : '⏳'} <b>${esc(r.relation)}</b>${r.full_name ? ` — ${esc(r.full_name)}` : ''}${r.linked_at ? '' : ' <i>(havola yuborilmagan / ochilmagan)</i>'}`).join('\n');
  const plText = (pls || []).map(p => `🤝 ${PLEDGE_KINDS[p.kind] || ''}: ${esc(p.text)} — ${p.status === 'fulfilled' ? '✅ bajarildi' : p.status === 'due' ? '🎯 g‘alaba qozondingiz, bajarilishi kutilmoqda' : 'g‘alaba qozonsangiz'}`).join('\n');
  const rows: any[] = [];
  if ((rels || []).length < 3) rows.push([{ text: '➕ Qarindosh qo‘shish (so‘rovnoma)', callback_data: 'ra' }]);
  (rels || []).forEach(r => rows.push([{ text: `🔗 ${r.relation}: havola`, callback_data: `rl:${r.id}` }, { text: '🗑', callback_data: `rx:${r.id}` }]));
  await send(chatId, `👨‍👩‍👧 <b>«1+3» loyihasi</b>\n\n1 kitobxon + 3 yaqin inson. Siz kitob o‘qishni boshlaganingizda va tugatganingizda bot ota-onangiz va yaqinlaringizga tashakkurnoma, kitob annotatsiyasi va taqrizini yuboradi. Har 4 ta kitobdan so‘ng ularga mutolaa tavsiyasi va audiokitob boradi.\n\n🤝 Ota-onangiz g‘alaba qozonsangiz qanday rag‘bat berishini (kitob, sovg‘a, safar) va’da qiladi — bot va’dani eslatib turadi.\n\n` +
    `<b>Yaqinlaringiz (${(rels || []).length}/3):</b>\n${list || '— hali qo‘shilmagan'}${plText ? `\n\n<b>Va’dalar:</b>\n${plText}` : ''}`, { reply_markup: { inline_keyboard: rows } });
}
async function relAskStart(chatId: number) {
  const rows: any[] = [];
  for (let i = 0; i < RELATIONS.length; i += 3) rows.push(RELATIONS.slice(i, i + 3).map(r => ({ text: r, callback_data: `rr:${r}` })));
  await send(chatId, '1️⃣ Qarindoshlik darajasini tanlang:', { reply_markup: { inline_keyboard: rows } });
}
async function relFlow(chatId: number, member: any, s: Session, m: any) {
  const raw = String(m.text || '').trim();
  if (s.step === 'r_name') {
    if (raw.length < 2) return void send(chatId, 'Ism-familiyani yozing.');
    await setSession(chatId, 'r_phone', { ...s.data, name: raw.slice(0, 80) });
    return void send(chatId, '3️⃣ Telefon raqami (masalan: +998 90 123 45 67):');
  }
  if (s.step === 'r_phone') {
    const phone = normPhone(m.contact?.phone_number || raw);
    if (!phone) return void send(chatId, 'Raqamni to‘g‘ri kiriting, masalan: +998 90 123 45 67');
    await setSession(chatId, 'r_user', { ...s.data, phone });
    return void send(chatId, '4️⃣ Telegram manzili (masalan: @username). Bilmasangiz — <b>-</b> yozing.');
  }
  if (s.step === 'r_user') {
    const u = raw === '-' ? null : raw.replace(/^@/, '').replace(/[^\w]/g, '').slice(0, 40) || null;
    const { count } = await admin.from('ka_relatives').select('id', { count: 'exact', head: true }).eq('member_id', member.id);
    if ((count || 0) >= 3) { await setSession(chatId, null); return void send(chatId, '«1+3»: ko‘pi bilan 3 ta yaqin qo‘shiladi.', { reply_markup: await menu() }); }
    const { data: r } = await admin.from('ka_relatives').insert({ member_id: member.id, relation: s.data.relation, full_name: s.data.name, phone: s.data.phone, tg_username: u, invite_code: rnd(10) }).select('*').single();
    await setSession(chatId, null);
    await send(chatId, '✅ Saqlandi!', { reply_markup: await menu() });
    if (r) await relShareLink(chatId, member, r.id);
  }
}
async function relShareLink(chatId: number, member: any, relId: number) {
  const { data: r } = await admin.from('ka_relatives').select('*').eq('id', relId).eq('member_id', member.id).maybeSingle();
  if (!r) return;
  const link = await botLink(`p_${r.invite_code}`);
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(`Assalomu alaykum! Men Kitobxonlik Akademiyasida kitob o‘qiyapman 📚 Mening yutuqlarimni kuzatib borish uchun shu havolani bosing:`)}`;
  await send(chatId, `🔗 <b>${esc(r.relation)}</b> uchun shaxsiy havola:\n${link}\n\nBu havolani ${esc(r.relation.toLowerCase())}ga Telegram orqali yuboring. U bosib botga kirgach, sizning kitobxonlik yutuqlaringiz haqida xabarlar oladi.${r.linked_at ? '\n\n✅ Allaqachon ulangan.' : ''}`, {
    reply_markup: { inline_keyboard: [[{ text: '📤 Yuborish', url: share }]] }
  });
}

/** Ota-ona havolani bosdi */
async function parentLink(chatId: number, m: any, code: string) {
  const { data: r } = await admin.from('ka_relatives').select('*, child:ka_members(full_name,chat_id)').eq('invite_code', code.trim().toUpperCase()).maybeSingle();
  if (!r) return void send(chatId, '❌ Havola eskirgan yoki noto‘g‘ri.');
  if (r.tg_user_id && r.tg_user_id !== m.from.id) return void send(chatId, '❌ Bu havola boshqa foydalanuvchiga biriktirilgan.');
  await admin.from('ka_relatives').update({ tg_user_id: m.from.id, chat_id: chatId, linked_at: r.linked_at || new Date().toISOString(), full_name: r.full_name || [m.from.first_name, m.from.last_name].filter(Boolean).join(' ') }).eq('id', r.id);
  const child = r.child as any;
  await send(chatId, `🌸 <b>Assalomu alaykum!</b>\n\nSiz <b>${esc(child?.full_name)}</b>ning ${esc(r.relation.toLowerCase())} sifatida <b>${ACADEMY}</b>ning «1+3» loyihasiga ulandingiz.\n\n📖 Farzandingiz kitob o‘qishni boshlaganda va tugatganda sizga xabar, annotatsiya va taqriz keladi.\n🎧 Har 4 ta kitobdan so‘ng — siz uchun ham mutolaa tavsiyasi va audiokitob.`);
  if (child?.chat_id) await send(child.chat_id, `✅ ${esc(r.relation)} «1+3» loyihasiga ulandi! Endi yutuqlaringizni kuzatib boradi 💛`).catch(() => {});
  const { count } = await admin.from('ka_pledges').select('id', { count: 'exact', head: true }).eq('relative_id', r.id).neq('status', 'cancelled');
  if (!count) await pledgeAsk(chatId, r.id, child?.full_name);
}
async function pledgeAsk(chatId: number, relId: number, childName?: string) {
  await send(chatId, `🤝 <b>Ota-onalik kelishuvi</b>\n\nAgar ${childName ? `<b>${esc(childName)}</b>` : 'farzandingiz'} tanlov yoki jangda g‘olib bo‘lsa, qanday rag‘bat va’da qilasiz?\nAkademiya rasmiy sertifikat beradi, siz esa — oilaviy rag‘bat. Bot va’dani eslatib turadi.`, {
    reply_markup: { inline_keyboard: [
      [{ text: PLEDGE_KINDS.kitob, callback_data: `pk:${relId}:kitob` }, { text: PLEDGE_KINDS.sovga, callback_data: `pk:${relId}:sovga` }],
      [{ text: PLEDGE_KINDS.safar, callback_data: `pk:${relId}:safar` }, { text: PLEDGE_KINDS.boshqa, callback_data: `pk:${relId}:boshqa` }],
      [{ text: 'Keyinroq', callback_data: 'pp' }]
    ] }
  });
}
/** Ota-ona paneli: farzandlar va ularning yutuqlari */
async function parentPanel(chatId: number, tgId: number) {
  const { data: rels } = await admin.from('ka_relatives').select('id,relation,member_id,child:ka_members(full_name)').eq('tg_user_id', tgId);
  if (!rels?.length) return false;
  for (const r of rels) {
    const [{ count: books }, { count: opens }, { data: pls }] = await Promise.all([
      admin.from('ka_completions').select('id', { count: 'exact', head: true }).eq('member_id', r.member_id).eq('kind', 'book'),
      admin.from('ka_book_opens').select('book_id', { count: 'exact', head: true }).eq('member_id', r.member_id),
      admin.from('ka_pledges').select('*').eq('relative_id', r.id).neq('status', 'cancelled')
    ]);
    const rows: any[] = (pls || []).filter(p => p.status === 'due').map(p => [{ text: `✅ «${p.text}» — bajardim`.slice(0, 60), callback_data: `pf:${p.id}` }]);
    rows.push([{ text: '🤝 Yangi va’da qo‘shish', callback_data: `pa:${r.id}` }]);
    await send(chatId, `👤 <b>${esc((r.child as any)?.full_name)}</b> (${esc(r.relation)})\n📚 Yakunlangan kitoblar: <b>${books || 0}</b>\n📖 Kitob ochishlar: ${opens || 0}\n\n<b>Va’dalaringiz:</b>\n${(pls || []).map(p => `${p.status === 'fulfilled' ? '✅' : p.status === 'due' ? '🎯' : '⏳'} ${PLEDGE_KINDS[p.kind]}: ${esc(p.text)}`).join('\n') || '— yo‘q'}`, { reply_markup: { inline_keyboard: rows } });
  }
  return true;
}
/** Ota-ona oqimi (sessiya bosqichlari) */
async function parentFlow(chatId: number, s: Session, m: any) {
  const raw = String(m.text || '').trim();
  if (s.step === 'pl_text') {
    if (raw.length < 3) return void send(chatId, 'Va’dani qisqacha yozing (masalan: «Samarqandga sayohat»).');
    const { data: r } = await admin.from('ka_relatives').select('id,member_id,child:ka_members(full_name,chat_id)').eq('id', s.data.relId).eq('tg_user_id', m.from.id).maybeSingle();
    if (!r) { await setSession(chatId, null); return; }
    await admin.from('ka_pledges').insert({ member_id: r.member_id, relative_id: r.id, kind: s.data.kind, text: raw.slice(0, 300) });
    await setSession(chatId, null);
    await send(chatId, `✅ Va’dangiz qayd etildi: <b>${PLEDGE_KINDS[s.data.kind]} — ${esc(raw)}</b>\nFarzandingiz g‘olib bo‘lganda eslatamiz. Bajargach, rasm bilan hisobot yuborasiz. 🙏`);
    const child = r.child as any;
    if (child?.chat_id) await send(child.chat_id, `🤝 Oilangiz sizga va’da berdi: agar g‘olib bo‘lsangiz — <b>${PLEDGE_KINDS[s.data.kind]}: ${esc(raw)}</b>! Endi faqat harakat qilish qoldi 💪📚`).catch(() => {});
    return;
  }
  if (s.step === 'pl_photo') {
    const photo = m.photo?.length ? m.photo[m.photo.length - 1].file_id : null;
    if (!photo) return void send(chatId, '📸 Va’da bajarilganini tasdiqlovchi rasm yuboring.');
    const { data: p } = await admin.from('ka_pledges').update({ status: 'fulfilled', fulfilled_at: new Date().toISOString(), report_file_id: photo, report_text: m.caption || null })
      .eq('id', s.data.pledgeId).select('*, member:ka_members(full_name,chat_id), rel:ka_relatives(relation,tg_user_id)').maybeSingle();
    await setSession(chatId, null);
    if (!p || (p.rel as any)?.tg_user_id !== m.from.id) return;
    await send(chatId, '💐 Rahmat! Siz farzandingizga eng katta saboqni berdingiz — so‘zning qadrini. Hisobot qabul qilindi.');
    const mm = p.member as any;
    if (mm?.chat_id) await tg('sendPhoto', { chat_id: mm.chat_id, photo, caption: `🎁 ${esc((p.rel as any)?.relation)} va’dasini bajardi: <b>${esc(p.text)}</b>! Tabriklaymiz! 🎉`, parse_mode: 'HTML' }).catch(() => {});
    await notifyStaff(`🤝 Va’da bajarildi: ${esc(mm?.full_name)} — ${esc(p.text)}`, ['admin', 'moderator'], {});
  }
}

// =========================================================
// ⚔️ Jang (1v1) va turnirlar
// =========================================================
async function showBattle(chatId: number, member: any) {
  const { data: mine } = await admin.from('ka_battles').select('id,status,a_id,b_id,a_score,b_score,winner_id,tournament_id').or(`a_id.eq.${member.id},b_id.eq.${member.id}`).order('id', { ascending: false }).limit(30);
  const done = (mine || []).filter(b => b.status === 'done' && b.b_id);
  const wins = done.filter(b => b.winner_id === member.id).length;
  const active = (mine || []).filter(b => b.status === 'active');
  const rows: any[] = [
    [{ text: '🎲 Tasodifiy raqib', callback_data: 'br' }, { text: '🤝 Do‘stni chaqirish', callback_data: 'bf' }],
    [{ text: '🏆 Turnirlar (setka)', callback_data: 'btt' }]
  ];
  active.slice(0, 3).forEach(b => rows.push([{ text: `▶️ Faol jang #${b.id}${b.tournament_id ? ' (turnir)' : ''}`, callback_data: `bs:${b.id}` }]));
  await send(chatId, `⚔️ <b>JANG</b> — savollar jangi 1v1\n\nIkki kitobxon bir xil savollarga javob beradi: to‘g‘ri javob — 10 ball, tez javob — +10 gacha bonus. Tablo ikkalangizda jonli yangilanadi!\n\n📊 Janglar: <b>${done.length}</b> · 🏆 G‘alabalar: <b>${wins}</b>`, { reply_markup: { inline_keyboard: rows } });
}
async function battleRandom(chatId: number, member: any) {
  const { data: w } = await admin.from('ka_battles').select('id').eq('status', 'waiting').is('tournament_id', null).is('b_id', null).neq('a_id', member.id)
    .gt('created_at', new Date(Date.now() - 3600000).toISOString()).order('id').limit(1).maybeSingle();
  if (w) {
    const b = await battleJoin(w.id, member.id);
    if (b) return;
  }
  const b = await battleCreate(member.id);
  const link = await botLink(`bt_${b.invite_code}`);
  await send(chatId, `⏳ Raqib qidirilmoqda… Kimdir «🎲 Tasodifiy raqib» ni bossa, jang boshlanadi.\n\nTezroq bo‘lishi uchun do‘stingizga havolani yuboring:\n${link}`, {
    reply_markup: { inline_keyboard: [[{ text: '📤 Do‘stga yuborish', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('⚔️ Kitobxonlar jangiga chaqiraman! Kim ko‘proq biladi?')}` }]] }
  });
}
async function battleFriend(chatId: number, member: any) {
  const b = await battleCreate(member.id);
  const link = await botLink(`bt_${b.invite_code}`);
  await send(chatId, `🤝 <b>Do‘stingizni jangga chaqiring!</b>\n\nHavolani yuboring — u bosishi bilan jang boshlanadi:\n${link}`, {
    reply_markup: { inline_keyboard: [[{ text: '📤 Yuborish', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('⚔️ Seni kitobxonlar jangiga chaqiraman! Kim ko‘proq kitob o‘qigan — ko‘ramiz 😉')}` }]] }
  });
}
async function battleByCode(chatId: number, member: any, code: string) {
  const { data: b } = await admin.from('ka_battles').select('id,a_id,status').eq('invite_code', code.trim().toUpperCase()).maybeSingle();
  if (!b) return void send(chatId, '❌ Jang topilmadi.');
  if (b.a_id === member.id) return void send(chatId, 'Bu o‘zingiz yaratgan jang — havolani do‘stingizga yuboring 🙂');
  if (b.status !== 'waiting') return void send(chatId, '⌛ Bu jangga allaqachon raqib qo‘shilgan yoki yakunlangan.', { reply_markup: { inline_keyboard: [[{ text: '⚔️ Yangi jang', callback_data: 'bt' }]] } });
  const r = await battleJoin(b.id, member.id);
  if (!r) return void send(chatId, '⌛ Kech qoldingiz — jang band.');
}
async function battleStartSide(chatId: number, member: any, id: number, messageId?: number) {
  const { data: b } = await admin.from('ka_battles').select('*').eq('id', id).maybeSingle();
  if (!b) return;
  const side = b.a_id === member.id ? 'a' : b.b_id === member.id ? 'b' : null;
  if (!side) return;
  if (b.status === 'waiting') return void send(chatId, '⏳ Raqib hali qo‘shilmadi.');
  if (b.status !== 'active') return void send(chatId, '🏁 Bu jang yakunlangan.');
  if (b[`${side}_cur`] >= (b.questions as any[]).length) return void send(chatId, '✅ Siz javob berib bo‘lgansiz — raqibni kutamiz.');
  await battleSendQ(chatId, b, side as 'a' | 'b');
}
async function showTournaments(chatId: number, member: any) {
  const { data: ts } = await admin.from('ka_tournaments').select('*').neq('status', 'finished').order('id', { ascending: false }).limit(5);
  if (!ts?.length) return void send(chatId, '🏆 Hozircha turnir e’lon qilinmagan. Tez orada!');
  for (const t of ts) {
    const { count } = await admin.from('ka_tour_entries').select('member_id', { count: 'exact', head: true }).eq('tournament_id', t.id);
    const { data: me } = await admin.from('ka_tour_entries').select('member_id').eq('tournament_id', t.id).eq('member_id', member.id).maybeSingle();
    const btn = t.status === 'registration' && !me && (count || 0) < t.size ? [{ text: '✍️ Qatnashish', callback_data: `tj:${t.id}` }] : [];
    await send(chatId, `🏆 <b>${esc(t.title)}</b>${t.age_group ? ` · ${esc(t.age_group)}` : ''}\n👥 ${count || 0}/${t.size} ishtirokchi · ${t.q_count} savol\n${t.status === 'registration' ? (me ? '✅ Siz ro‘yxatdasiz — boshlanishini kuting' : '📝 Ro‘yxat ochiq') : `⚔️ Davom etmoqda: ${roundName(t.round, Math.log2(t.size))}`}\n\nChorak final → yarim final → final! G‘oliblarga diplom.`,
      btn.length ? { reply_markup: { inline_keyboard: [btn] } } : {});
  }
}
async function tourJoin(chatId: number, member: any, tid: number) {
  const { data: t } = await admin.from('ka_tournaments').select('*').eq('id', tid).maybeSingle();
  if (!t || t.status !== 'registration') return void send(chatId, 'Ro‘yxat yopilgan.');
  const { count } = await admin.from('ka_tour_entries').select('member_id', { count: 'exact', head: true }).eq('tournament_id', tid);
  if ((count || 0) >= t.size) return void send(chatId, 'Afsus, joylar to‘lgan.');
  await admin.from('ka_tour_entries').upsert({ tournament_id: tid, member_id: member.id });
  await send(chatId, `✅ «${esc(t.title)}» turniriga yozildingiz! Setka tuzilganda raqibingizni bildiramiz. ⚔️`);
}

// =========================================================
// 👨‍👩‍👧 Oilaviy onlayn tanlov (badal, sovrin jamg'armasi)
// =========================================================
async function showFamilyContests(chatId: number, member: any) {
  const { data: cs } = await admin.from('ka_fcontests').select('*').neq('status', 'finished').order('id', { ascending: false }).limit(5);
  if (!cs?.length) return 0;
  for (const c of cs) {
    const [{ data: e }, { data: all }] = await Promise.all([
      admin.from('ka_fentries').select('*').eq('contest_id', c.id).eq('member_id', member.id).maybeSingle(),
      admin.from('ka_fentries').select('amount,pay_status').eq('contest_id', c.id)
    ]);
    const f = prizeFund(c, all || []);
    let st = '', btn: any = null;
    if (!e) { st = c.status === 'registration' ? '📝 Ro‘yxat ochiq' : '⌛ Ro‘yxat yopilgan'; if (c.status === 'registration') btn = { text: '✍️ Oilamiz bilan qatnashish', callback_data: `fr:${c.id}` }; }
    else if (e.pay_status === 'Kutilmoqda') { st = e.receipt_file_id ? '⏳ Chek tekshirilmoqda' : '💳 Badal to‘lanmagan'; if (!e.receipt_file_id) btn = { text: '📸 Chek yuborish', callback_data: `fp:${e.id}` }; }
    else if (e.pay_status === 'Rad etildi') st = '❌ To‘lov rad etildi — kassirga murojaat qiling';
    else if (e.status === 'done') st = `✅ Topshirdingiz: ${e.correct} ta to‘g‘ri${e.place ? ` · ${e.place}-o‘rin` : ''}`;
    else if (c.status === 'running') { st = '🟢 Boshlandi!'; btn = { text: e.status === 'in_progress' ? '▶️ Davom ettirish' : '▶️ Boshlash', callback_data: `fs:${e.id}` }; }
    else st = '✅ Ro‘yxatdasiz — boshlanishini kuting';
    await send(chatId, `👨‍👩‍👧 <b>${esc(c.title)}</b> — oilaviy quiz\n${c.description ? esc(c.description) + '\n' : ''}💳 Badal: <b>${money(c.fee)}</b> (oila uchun)\n💰 Sovrin jamg‘armasi: <b>${money(f.fund)}</b>\n🥇 ${money(f.prizes[0] || 0)} · 🥈 ${money(f.prizes[1] || 0)} · 🥉 ${money(f.prizes[2] || 0)}\n\n${st}`,
      btn ? { reply_markup: { inline_keyboard: [[btn]] } } : {});
  }
  return cs.length;
}
async function fcFlow(chatId: number, member: any, s: Session, m: any) {
  const raw = String(m.text || '').trim();
  if (s.step === 'fc_name') {
    if (raw.length < 2) return void send(chatId, 'Oila nomini yozing (masalan: Karimovlar oilasi).');
    await setSession(chatId, 'fc_size', { ...s.data, name: raw.slice(0, 60) });
    return void send(chatId, '👨‍👩‍👧 Oilada nechta ishtirokchi qatnashadi? (raqam)');
  }
  if (s.step === 'fc_size') {
    const n = parseInt(raw, 10);
    if (!(n >= 1 && n <= 20)) return void send(chatId, '1 dan 20 gacha raqam yozing.');
    const { data: c } = await admin.from('ka_fcontests').select('*').eq('id', s.data.cid).maybeSingle();
    if (!c || c.status !== 'registration') { await setSession(chatId, null); return void send(chatId, 'Ro‘yxat yopilgan.', { reply_markup: await menu() }); }
    const free = Number(c.fee) <= 0;
    const { data: e, error } = await admin.from('ka_fentries').insert({ contest_id: c.id, member_id: member.id, family_name: s.data.name, family_size: n, amount: c.fee, pay_status: free ? 'Tasdiqlandi' : 'Kutilmoqda', approved_at: free ? new Date().toISOString() : null }).select('*').single();
    if (error) { await setSession(chatId, null); return void send(chatId, 'Siz allaqachon ro‘yxatdasiz.', { reply_markup: await menu() }); }
    if (free) { await setSession(chatId, null); return void send(chatId, `✅ <b>${esc(e.family_name)}</b> ro‘yxatga olindi! Tanlov boshlanganda xabar beramiz.`, { reply_markup: await menu() }); }
    const ms = await getSetting<Membership>('membership', DEFAULT_MEMBERSHIP);
    await setSession(chatId, 'fc_receipt', { entryId: e.id });
    return void send(chatId, `✅ <b>${esc(e.family_name)}</b> ro‘yxatga olindi!\n\n💳 Badal: <b>${money(c.fee)}</b>\nKarta: <code>${esc(c.card || ms.card || '—')}</code>${ms.cardOwner ? ` (${esc(ms.cardOwner)})` : ''}\n\nTo‘lov qilgach, <b>chek rasmini</b> shu yerga yuboring. Badallar sovrin jamg‘armasiga tushadi va 1–3-o‘rinlarga avtomatik taqsimlanadi.`, { reply_markup: CANCEL_KB });
  }
  if (s.step === 'fc_receipt') {
    const photo = m.photo?.length ? m.photo[m.photo.length - 1].file_id : m.document?.file_id;
    if (!photo) return void send(chatId, '📸 Chek rasmini yuboring.');
    const { data: e } = await admin.from('ka_fentries').update({ receipt_file_id: photo }).eq('id', s.data.entryId).eq('member_id', member.id).select('family_name,amount,contest:ka_fcontests(title)').maybeSingle();
    await setSession(chatId, null);
    await send(chatId, '✅ Chek qabul qilindi. Kassir tasdiqlagach xabar beramiz.', { reply_markup: await menu() });
    if (e) await notifyStaff(`👨‍👩‍👧 Oilaviy tanlov badali: <b>${esc(e.family_name)}</b> — ${money(e.amount)} («${esc((e.contest as any)?.title)}»). Ilovada tasdiqlang.`, ['admin', 'kassir']);
  }
}
async function fcBegin(chatId: number, member: any, entryId: number) {
  const { data: e } = await admin.from('ka_fentries').select('*, contest:ka_fcontests(status)').eq('id', entryId).eq('member_id', member.id).maybeSingle();
  if (!e) return;
  if (e.pay_status !== 'Tasdiqlandi') return void send(chatId, '💳 Badal hali tasdiqlanmagan.');
  if ((e.contest as any)?.status !== 'running') return void send(chatId, '⏳ Tanlov hali boshlanmagan.');
  if (e.status === 'done') return void send(chatId, '✅ Siz topshirib bo‘lgansiz.');
  if (e.status === 'registered') await admin.from('ka_fentries').update({ status: 'in_progress', started_at: new Date().toISOString() }).eq('id', e.id).eq('status', 'registered');
  await fcSendQ(chatId, e.id);
}

const HELP = `ℹ️ <b>${ACADEMY}</b>\n\n` +
  '<b>Qanday ishlaydi?</b>\n1️⃣ 📚 Kitoblar — kitobni tanlang (PDF, audio, qo‘llanma)\n2️⃣ 📝 O‘qib bo‘lgach testni topshiring\n3️⃣ 🎙 2 daqiqagacha audio taqriz yuboring\n4️⃣ 🎓 Ustoz baholagach sertifikat olasiz\n\n' +
  '🗂 Katalog — Milliy kitobxonlik harakati, Yosh kitobxon, Jadidlar izidan, Oila tanlovi, Milliy sertifikat, Attestatsiya\n⚔️ Jang — 1v1 savollar jangi va turnirlar\n👨‍👩‍👧 1+3 — yaqinlaringiz yutuqlaringizni kuzatadi\n🏛 Kutubxona — formulyar va fonddan qidiruv\n👥 Guruhlar — chat va onlayn uchrashuvlar\n🏆 Tanlovlar — yopiq testlar va oilaviy tanlov\n\n' +
  '🎧 /audio — audio kitoblar · 📄 /pdf — PDF kitoblar · 🎓 /kurs — tayyorlov kurslari\n📲 /ilova — Android ilovani yuklab olish\n\n' +
  '<b>Buyruqlar:</b>\n/kitoblar · /testlar · /guruhlar · /tanlovlar · /natijalar · /reyting · /azolik · /cancel';

async function onMessage(m: any) {
  const chatId = m.chat.id as number;
  if (m.chat.type !== 'private') {
    if ((m.text || '').startsWith('/id')) await send(chatId, `Chat ID: <code>${chatId}</code>`);
    return;
  }
  const raw = String(m.text || '').trim();
  const cmd = raw.startsWith('/') ? raw.split(/\s+/)[0].split('@')[0].toLowerCase() : '';
  const arg = raw.startsWith('/') ? raw.split(/\s+/).slice(1).join(' ') : '';

  if (cmd === '/id') return void send(chatId, `Chat ID: <code>${chatId}</code>`);
  if (cmd === '/ulash') return linkStaff(chatId, m, arg);
  // ⚡ Sessiya va admin tekshiruvi parallel
  const sessP = getSession(chatId);
  sessP.catch(() => {});
  await promotePendingAdmin(chatId, m.from);
  const staff = await getStaff(m.from.id);
  if (cmd === '/yukla') return startUpload(chatId, staff);
  if (cmd === '/admin') return adminLogin(chatId, m, arg);
  if (cmd === '/start' && arg.startsWith('adm_')) return adminLogin(chatId, m, arg.slice(4));
  if (cmd === '/kirish') return loginCode(chatId, m.from.id);
  if (cmd === '/ilova' || cmd === '/apk') return sendAppApk(chatId);
  const [isAdm, s0] = await Promise.all([isAdmin(m.from.id, staff), sessP]);
  if (isAdm) {
    if (raw === B_ADMIN || cmd === '/panel') return adminPanel(chatId);
    if (cmd === '/nizom_yukla') return adminPanelAction(chatId, 'nizom');
    if (cmd === '/royxat_yukla') return adminPanelAction(chatId, 'list');
    if (cmd === '/arizalar') return adminCourseRegs(chatId);
    if (cmd === '/statistika') return adminStats(chatId);
    if (cmd === '/kitobadmin') return adminBooks(chatId);
    if (cmd === '/video') return adminVideoStart(chatId);
  }

  const s = s0;
  if (isAdm) {
    if (s.step === 'adm_vq') {
      if (raw === B_CANCEL || cmd === '/cancel') { await setSession(chatId, null); return void send(chatId, 'To‘xtatildi.', { reply_markup: await menu(true) }); }
      return adminVQSave(chatId, s, m);
    }
    if (s.step === 'adm_video') {
      if (raw === B_CANCEL || cmd === '/cancel') { await setSession(chatId, null); return void send(chatId, 'Bekor qilindi.', { reply_markup: await menu(true) }); }
      return adminVideoSave(chatId, m);
    }
    if (s.step === 'adm_title') return adminTitle(chatId, s, raw);
    // Jarayon o'rtasida menyu tugmasi (emoji bilan boshlanadi) bosilsa — jarayondan chiqamiz
    if ((s.step === 'adm_au_book' || s.step === 'adm_au_cover') && raw && raw !== B_CANCEL && /^\p{Extended_Pictographic}/u.test(raw)) { await setSession(chatId, null); s.step = null; }
    if (s.step === 'adm_au_book' && raw && !m.audio && !m.document) return adminAudioBookText(chatId, raw);
    if (s.step === 'adm_au_cover' && (m.photo?.length || (m.document && /^image\//.test(m.document.mime_type || '')))) return adminAudioCover(chatId, s, m);
    if (s.step === 'adm_au_cover' && (raw === B_CANCEL || cmd === '/cancel')) { await setSession(chatId, null); return void send(chatId, 'Muqovasiz qoldirildi.', { reply_markup: await menu(true) }); }
    if (cmd === '/audiokitob') return adminAudioStart(chatId);
    if (cmd === '/audiosavol') return adminQaStart(chatId);
    if (s.step === 'adm_qa_book' || s.step === 'adm_qa') {
      if (raw === B_CANCEL || cmd === '/cancel') { await setSession(chatId, null); return void send(chatId, 'To‘xtatildi.', { reply_markup: await menu(true) }); }
      // Jarayon o'rtasida menyu tugmasi yoki buyruq — jarayondan chiqamiz
      if (raw && (raw.startsWith('/') || /^\p{Extended_Pictographic}/u.test(raw))) { await setSession(chatId, null); s.step = null; }
      else if (s.step === 'adm_qa_book') { if (raw && !m.voice && !m.audio && !m.document) return adminQaBookText(chatId, raw); }
      else return adminQaAdd(chatId, s, m);
    }
    if (s.step === 'adm_rename') return adminRename(chatId, s, raw);
    if (s.step === 'adm_doc') {
      if (raw === B_CANCEL || cmd === '/cancel') { await setSession(chatId, null); return void send(chatId, 'Bekor qilindi.', { reply_markup: await menu() }); }
      return adminSaveDoc(chatId, s, m);
    }
    if (s.step === 'adm_wait' && m.document && !m.audio && s.data.kind === 'pdf') return adminFile(chatId, m);
    const userFlow = ['ch_voice', 'review_voice', 'pay_receipt', 'staff_upload', 'sim_voice', 'sim_vqa', 'fc_receipt', 'pl_photo'].includes(s.step || '');
    if (!userFlow && (m.audio || (m.document && /audio|pdf/.test(m.document.mime_type || '') ) || (m.document && /\.pdf$/i.test(m.document.file_name || '')))) return adminFile(chatId, m);
  }
  let member = await getMember(m.from.id);

  if (raw === B_CANCEL || cmd === '/cancel') {
    await setSession(chatId, null);
    if (!member) return startRegistration(chatId);
    return void send(chatId, 'Bekor qilindi.', { reply_markup: await menu() });
  }

  // Xodim fayl yuklash bosqichi
  if (s.step === 'staff_upload' && staff) return onUploadFile(chatId, s, m);

  // 👨‍👩‍👧 Ota-ona (1+3): havola, va'da, hisobot rasmi — a'zo bo'lmasa ham
  if (cmd === '/start' && arg.startsWith('p_')) { await setSession(chatId, null); return parentLink(chatId, m, arg.slice(2)); }
  if (s.step === 'pl_text' || s.step === 'pl_photo') {
    if (raw === B_CANCEL || cmd === '/cancel') { await setSession(chatId, null); return void send(chatId, 'Bekor qilindi.'); }
    return parentFlow(chatId, s, m);
  }
  if (!member && (cmd === '/start' || cmd === '/ota' || !s.step) && !arg && await parentPanel(chatId, m.from.id)) {
    return void send(chatId, '📚 O‘zingiz ham kitobxon bo‘lmoqchimisiz?', { reply_markup: { inline_keyboard: [[{ text: '✍️ Kitobxon sifatida ro‘yxatdan o‘tish', callback_data: 'rg' }]] } });
  }

  // 🔗 Dars taklif havolasi (t.me/bot?start=ls_ID) — a'zo ham, mehmon ham bir bosishda kiradi
  if (cmd === '/start' && arg.startsWith('ls_')) { await setSession(chatId, null); return lessonInvite(chatId, member, Number(arg.slice(3)) || 0); }

  // Ro'yxatdan o'tish
  if (!member) {
    // Admin a'zo bo'lmasa ham (yosh chegarasidan qat'i nazar) admin panel bilan ishlaydi
    if (isAdm && (cmd === '/start' || raw === B_ADMIN) && !String(s.step || '').startsWith('reg_')) return adminPanel(chatId);
    if (cmd === '/start') {
      const code = arg.startsWith('g_') ? arg.slice(2) : '';
      const bt = arg.startsWith('bt_') ? arg.slice(3) : '';
      const org = arg.startsWith('o_') ? arg.slice(2) : '';
      return startRegistration(chatId, code ? { pendingGroup: code } : bt ? { pendingBattle: bt } : org ? { pendingOrg: org } : {});
    }
    switch (s.step) {
      case 'reg_name':
        if (raw.length < 3 || raw.startsWith('/')) return void send(chatId, 'Ism-familiyani to‘liq yozing (masalan: Aziza Karimova).');
        await setSession(chatId, 'reg_year', { ...s.data, name: raw.replace(/\s+/g, ' ').slice(0, 80) });
        return void send(chatId, '🎂 Tug‘ilgan yilingiz? (masalan: 2001)');
      case 'reg_age':
      case 'reg_year': {
        const year = parseInt(raw, 10);
        if (!(year >= 1920 && year <= new Date().getFullYear())) return void send(chatId, 'Tug‘ilgan yilni 4 ta raqam bilan yozing, masalan: 2001');
        const chk = await ageCheck(year);
        if (chk.age < 6) return void send(chatId, 'Tug‘ilgan yilni tekshiring.');
        if (chk.age <= 18) {
          await setSession(chatId, 'reg_grade', { ...s.data, birthYear: year, age: chk.age });
          return void send(chatId, '🏫 Nechanchi sinfda o‘qiysiz? (1–11, maktabni tugatgan bo‘lsangiz — 0)');
        }
        await setSession(chatId, 'reg_city', { ...s.data, birthYear: year, age: chk.age });
        return void send(chatId, '🏙 Qaysi shahar/tumandansiz?');
      }
      case 'reg_grade': {
        const g = parseInt(raw, 10);
        if (!(g >= 0 && g <= 11)) return void send(chatId, '0 dan 11 gacha raqam yozing.');
        await setSession(chatId, 'reg_city', { ...s.data, grade: g || null });
        return void send(chatId, '🏙 Qaysi shahar/tumandansiz?');
      }
      case 'reg_city':
        if (raw.length < 2) return void send(chatId, 'Shahar yoki tuman nomini yozing.');
        await setSession(chatId, 'reg_phone', { ...s.data, city: raw.slice(0, 60) });
        return void send(chatId, '📱 Telefon raqamingizni yuboring (tugma orqali yoki yozib):', {
          reply_markup: { keyboard: [[{ text: B_PHONE, request_contact: true }], [{ text: B_CANCEL }]], resize_keyboard: true }
        });
      case 'reg_phone': {
        const phone = normPhone(m.contact?.phone_number || raw);
        if (!phone) return void send(chatId, 'Raqamni to‘g‘ri kiriting, masalan: +998 90 123 45 67');
        return finishRegistration(chatId, m, s, phone);
      }
      default:
        return startRegistration(chatId);
    }
  }

  if (member.chat_id !== chatId || member.tg_username !== (m.from.username || null)) {
    await admin.from('ka_members').update({ chat_id: chatId, tg_username: m.from.username || null }).eq('id', member.id);
    member = { ...member, chat_id: chatId };
  }
  if (member.status === 'blocked') return void send(chatId, '⛔ Hisobingiz vaqtincha cheklangan. Administrator bilan bog‘laning.');

  if (cmd === '/start') {
    await setSession(chatId, null);
    if (arg.startsWith('g_')) return joinByCode(chatId, member, arg.slice(2));
    if (arg.startsWith('bt_')) return battleByCode(chatId, member, arg.slice(3));
    if (arg.startsWith('o_')) return orgStart(chatId, member, arg.slice(2));
    const about = await getSetting<{ text: string }>('about', { text: '' });
    return void send(chatId, `${about.text || `📚 <b>${ACADEMY}</b>`}\n\nBo‘limni tanlang 👇`, { reply_markup: await menu(isAdm) });
  }
  if (raw === B_BOOKS || cmd === '/kitoblar') { await setSession(chatId, null); return showBooks(chatId); }
  if (raw === B_CATALOG || cmd === '/katalog') { await setSession(chatId, null); return showCatalog(chatId); }
  if (raw === B_BATTLE || cmd === '/jang') { await setSession(chatId, null); return showBattle(chatId, member); }
  if (raw === B_FAMILY || cmd === '/oila') { await setSession(chatId, null); return showFamily(chatId, member); }
  if (raw === B_LIB || cmd === '/kutubxona') { await setSession(chatId, null); return showLibrary(chatId, member); }
  if (raw === B_AUDIO || cmd === '/audio') { await setSession(chatId, null); return showFiles(chatId, member, 'audio'); }
  if (raw === B_PDF || cmd === '/pdf') { await setSession(chatId, null); return showFiles(chatId, member, 'pdf'); }
  if (raw === B_COURSE || cmd === '/kurs') { await setSession(chatId, null); return startCourse(chatId, member); }
  if (raw === B_NIZOM || cmd === '/nizom') { await setSession(chatId, null); return void sendContestDoc(chatId, 'nizom'); }
  if (raw === B_TLIST || cmd === '/royxat') { await setSession(chatId, null); return void sendContestDoc(chatId, 'list'); }
  if (raw === B_VIDEO || cmd === '/videolar') { await setSession(chatId, null); return showVideos(chatId); }
  if (raw === B_SIM || cmd === '/sinov') { await setSession(chatId, null); return showSim(chatId, member); }
  if (raw === B_TESTS || cmd === '/testlar') { await setSession(chatId, null); return showTests(chatId, member); }
  if (raw === B_GROUPS || cmd === '/guruhlar') { await setSession(chatId, null); return showGroups(chatId, member); }
  if (cmd === '/jamoa') { await setSession(chatId, null); return orgCmd(chatId, member, arg); }
  if (raw === B_LESSON || cmd === '/dars') { await setSession(chatId, null); return showLessons(chatId, member); }
  if (raw === B_APP) { await setSession(chatId, null); return openApp(chatId, m.from.id); }
  if (raw === B_CONTESTS || cmd === '/tanlovlar') { await setSession(chatId, null); return showContests(chatId, member); }
  if (raw === B_RESULTS || raw === OLD_RESULTS || cmd === '/natijalar') { await setSession(chatId, null); return showResults(chatId, member); }
  if (cmd === '/reyting') return showLeaderboard(chatId, member, 'all');
  if (raw === B_MEMBER || cmd === '/azolik') { await setSession(chatId, null); return showMembership(chatId, member); }
  if (raw === B_HELP || cmd === '/yordam' || cmd === '/help') return void send(chatId, HELP, { reply_markup: await menu() });
  if (cmd === '/guruh' && arg) return joinByCode(chatId, member, arg);

  // 💬 Ustoz bilan shaxsiy yozishma (ilovadagi messenger)
  if (s.step === 'dm_reply') {
    await dmIncoming(chatId, member, m, !!s.data?.sent);
    if (!s.data?.sent) await setSession(chatId, 'dm_reply', { sent: 1 });
    return;
  }
  if (m.reply_to_message?.message_id && !cmd && await isDmReply(member.id, m.reply_to_message.message_id)) {
    await dmIncoming(chatId, member, m, false);
    return void setSession(chatId, 'dm_reply', { sent: 1 });
  }

  switch (s.step) {
    case 'review_voice': return onReviewVoice(chatId, member, s, m);
    case 'ch_voice': {
      // 🎧📝 Bob tekshiruvi: ilovada mikrofon ishlamasa — ovoz botga
      const v = m.voice || m.audio;
      if (!v) return void send(chatId, '🎙 Iltimos, <b>ovozli xabar</b> yuboring. Bekor qilish: /cancel');
      const msg = await chapterVoiceFromBot(member, s.data as any, v);
      if (msg.startsWith('✅')) await setSession(chatId, null);
      return void send(chatId, msg);
    }
    case 'hw_text': {
      if (raw === B_CANCEL || cmd === '/cancel') { await setSession(chatId, null); return void send(chatId, 'Bekor qilindi.', { reply_markup: await menu(isAdm) }); }
      const text = String(m.text || m.caption || '').trim();
      if (text.length < 20) return void send(chatId, '✍️ Javob juda qisqa — kamida 1–2 gap yozing (matn ko‘rinishida).');
      const my = await hwMy(member.id), hid = Number(s.data?.hw);
      const r = [...my.pending, ...my.done].some(x => x.id === hid) ? await hwSubmit(member.id, hid, text) : { ok: false, error: 'Bu vazifa sizga berilmagan', msg: '' };
      await setSession(chatId, null);
      return void send(chatId, r.ok ? r.msg! : `⚠️ ${esc(r.error)}`, { reply_markup: await menu(isAdm) });
    }
    case 'test_text':
      if (!raw) return void send(chatId, '✍️ Javobni matn ko‘rinishida yozing yoki «⏭ Bilmayman» tugmasini bosing.');
      return onTextAnswer(chatId, member, Number(s.data?.attemptId), Number(s.data?.idx), raw);
    case 'sim_voice': return onSimVoice(chatId, member, s, m);
    case 'sim_vqa': return onSimVQ(chatId, member, s, m);
    case 'pay_receipt': return onReceipt(chatId, member, m);
    case 'crs_name': case 'crs_year': case 'crs_phone': case 'crs_city': return onCourseText(chatId, member, s, m);
    case 'r_name': case 'r_phone': case 'r_user': return relFlow(chatId, member, s, m);
    case 'fc_name': case 'fc_size': case 'fc_receipt': return fcFlow(chatId, member, s, m);
    case 'lib_search': return libSearch(chatId, raw);
    case 'join_code':
      if (!raw) return void send(chatId, 'Guruh kodini yozing.');
      return joinByCode(chatId, member, raw);
  }
  // Erkin matn, rasm, ovoz yoki fayl — ustozga shaxsiy xabar sifatida (ilovadagi «Chatlar»ga tushadi)
  if (!cmd && (raw || m.photo || m.voice || m.audio || m.document || m.video || m.video_note)) {
    await dmIncoming(chatId, member, m, false);
    return void setSession(chatId, 'dm_reply', { sent: 1 });
  }
  await send(chatId, 'Bo‘limni tanlang 👇', { reply_markup: await menu() });
}

async function onCallback(q: any) {
  // ⚡ Tugma "soat"ini darhol o'chirish va ishni kutmasdan boshlash
  const ack = tg('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  try { return await handleCallback(q); } finally { await ack; }
}

async function handleCallback(q: any) {
  const chatId = q.message?.chat?.id as number;
  const msgId = q.message?.message_id as number;
  const data = String(q.data || '');
  if (!chatId) return;
  if (data === 'app:apk') return sendAppApk(chatId);
  if (data === 'app:login') return loginCode(chatId, q.from.id);

  // Xodim: fayl biriktirish
  if (data.startsWith('up:') || data.startsWith('uk:')) {
    const staff = await getStaff(q.from.id);
    if (!staff || !['admin', 'moderator'].includes(staff.role)) return;
    if (data.startsWith('up:')) {
      const id = Number(data.slice(3));
      return void send(chatId, 'Qaysi fayl turi?', { reply_markup: { inline_keyboard: [[{ text: '📄 PDF', callback_data: `uk:${id}:pdf` }, { text: '🎧 Audio', callback_data: `uk:${id}:audio` }, { text: '📘 Qo‘llanma', callback_data: `uk:${id}:guide` }], [{ text: '❓ Savol-javob PDF', callback_data: `uk:${id}:qa` }, { text: '📝 Test PDF', callback_data: `uk:${id}:testpdf` }], [{ text: '🎬 Treyler (video)', callback_data: `uk:${id}:trailer` }]] } });
    }
    const [, id, kind] = data.split(':');
    await setSession(chatId, 'staff_upload', { bookId: Number(id), kind });
    return void send(chatId, `Endi faylni yuboring (${kind === 'audio' ? '🎧 audio' : kind === 'trailer' ? '🎬 video' : '📄 hujjat'}). Bekor qilish: /cancel`);
  }

  // 🎙 Audio savol-javob
  if (/^qa[bdlx]:/.test(data)) {
    if (!(await isAdmin(q.from.id, await getStaff(q.from.id)))) return;
    const n = Number(data.slice(4));
    if (data.startsWith('qab:')) return adminQaReady(chatId, n);
    if (data.startsWith('qal:')) return adminQaListMsg(chatId, n);
    if (data.startsWith('qad:')) {
      await setSession(chatId, null);
      const [{ data: b }, c] = await Promise.all([admin.from('ka_books').select('title').eq('id', n).maybeSingle(), qaCount(n)]);
      return void send(chatId, `✅ Tayyor! «${esc(b?.title || '')}» — <b>${c} ta</b> audio savol-javob.\nKitobxonlar ilovada: 🎧 Audio → kitob → «🎙 Savol-javob».`, { reply_markup: await menu(true) });
    }
    if (data.startsWith('qax:')) {
      const { data: it } = await admin.from('ka_qa_audio').select('book_id,idx').eq('id', n).maybeSingle();
      if (!it) return;
      await admin.from('ka_qa_audio').delete().eq('id', n);
      await qaCount(it.book_id);
      await send(chatId, `🗑 ${it.idx}-savol-javob o‘chirildi.`);
      return adminQaListMsg(chatId, it.book_id);
    }
    return;
  }

  // Admin tugmalari
  // 🎧 Audio qismlar
  if (data.startsWith('au')) {
    if (!(await isAdmin(q.from.id, await getStaff(q.from.id)))) return;
    if (data === 'aud') { await setSession(chatId, null); return void send(chatId, '✅ Tayyor.'); }
    if (data.startsWith('aud:')) return adminAudioDone(chatId, Number(data.slice(4)));
    if (data === 'auc') { await setSession(chatId, null); return void send(chatId, '✅ Audio kitob tayyor! 🎉 Muqovani keyin ham qo‘shish mumkin.', { reply_markup: await menu(true) }); }
    if (data.startsWith('aus:')) return adminAudioReady(chatId, Number(data.slice(4)));
    if (data.startsWith('aul:')) return adminPartsList(chatId, Number(data.slice(4)));
    if (data.startsWith('aux:')) {
      const { data: p } = await admin.from('ka_audio_parts').select('book_id,idx').eq('id', Number(data.slice(4))).maybeSingle();
      if (!p) return;
      await admin.from('ka_audio_parts').delete().eq('id', Number(data.slice(4)));
      await syncFirst(p.book_id);
      await send(chatId, `🗑 ${p.idx}-qism o‘chirildi.`);
      return adminPartsList(chatId, p.book_id);
    }
    const s = await getSession(chatId);
    if (data === 'aun2') { if (s.step !== 'adm_au_book' || !s.data.title) return; return adminAudioCreate(chatId, s.data.title, s.data.author || null); }
    if (s.step !== 'adm_part_pick') return void send(chatId, 'Fayl topilmadi — qaytadan yuboring.');
    if (data.startsWith('aub:')) return adminAddPart(chatId, Number(data.slice(4)), s.data as PendingAudio);
    if (data === 'aun') {
      await setSession(chatId, 'adm_title', { kind: 'audio', part: s.data });
      return void send(chatId, 'Yangi kitob nomini yozing: <code>Nomi — Muallif</code>', { reply_markup: CANCEL_KB });
    }
    return;
  }
  if (data.startsWith('cr:') || data.startsWith('bd:') || data.startsWith('bdy:') || data.startsWith('ap:') || data.startsWith('ad:') || data.startsWith('rn:') || data.startsWith('vq:') || data.startsWith('vqn:')) {
    if (!(await isAdmin(q.from.id, await getStaff(q.from.id)))) return;
    if (data === 'ap:panel') return adminPanel(chatId);
    if (data.startsWith('vq:')) return adminVQPrompt(chatId, Number(data.slice(3)));
    if (data.startsWith('vqn:')) { const [, rid, i] = data.split(':').map(Number); return adminVQPrompt(chatId, rid, i); }
    if (data.startsWith('ap:')) return adminPanelAction(chatId, data.slice(3));
    if (data.startsWith('ad:')) return announceDoc(chatId, data.slice(3) as 'nizom' | 'list');
    if (data.startsWith('rn:')) { await setSession(chatId, 'adm_rename', { id: Number(data.slice(3)) }); return void send(chatId, `✏️ #${data.slice(3)} uchun yangi nom: <code>Nomi — Muallif</code>`, { reply_markup: CANCEL_KB }); }
    if (data.startsWith('cr:')) { const [, id, st] = data.split(':'); return adminSetRegStatus(chatId, Number(id), st, msgId); }
    if (data.startsWith('bdy:')) return adminDeleteBook(chatId, Number(data.slice(4)));
    const id = Number(data.slice(3));
    return void send(chatId, `🗑 Kitob #${id} o‘chirilsinmi? Unga bog‘liq testlar ham o‘chadi.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Ha, o‘chirish', callback_data: `bdy:${id}` }]] } });
  }

  // 👨‍👩‍👧 Ota-ona tugmalari (a'zo bo'lmasa ham)
  if (data === 'rg') return startRegistration(chatId);
  if (data === 'pp') return void (await parentPanel(chatId, q.from.id));
  if (data.startsWith('pa:')) {
    const { data: r } = await admin.from('ka_relatives').select('id,child:ka_members(full_name)').eq('id', Number(data.slice(3))).eq('tg_user_id', q.from.id).maybeSingle();
    if (r) return pledgeAsk(chatId, r.id, (r.child as any)?.full_name);
    return;
  }
  if (data.startsWith('pk:')) {
    const [, rid, kind] = data.split(':');
    if (!PLEDGE_KINDS[kind]) return;
    await setSession(chatId, 'pl_text', { relId: Number(rid), kind });
    return void send(chatId, `${PLEDGE_KINDS[kind]} — aniq nima va’da qilasiz? Qisqacha yozing (masalan: «Velosiped», «Samarqandga sayohat»):`);
  }
  if (data.startsWith('pf:')) {
    const { data: p } = await admin.from('ka_pledges').select('id,text,rel:ka_relatives(tg_user_id)').eq('id', Number(data.slice(3))).maybeSingle();
    if (!p || (p.rel as any)?.tg_user_id !== q.from.id) return;
    await setSession(chatId, 'pl_photo', { pledgeId: p.id });
    return void send(chatId, `📸 «${esc(p.text)}» bajarilganini tasdiqlovchi rasm yuboring (izoh ham yozishingiz mumkin):`);
  }

  const member = await getMember(q.from.id);
  if (!member) return startRegistration(chatId);
  if (member.status === 'blocked') return;

  if (data === 'dmr') {
    await setSession(chatId, 'dm_reply', {});
    return void send(chatId, '✍️ Javobingizni yozing — matn, rasm, fayl yoki ovozli xabar. Ustozga darhol yetkaziladi.', { reply_markup: { keyboard: [[{ text: B_CANCEL }]], resize_keyboard: true } });
  }
  if (data.startsWith('oj:')) {
    const [, oid, i] = data.split(':').map(Number);
    const { data: o } = await admin.from('ka_orgs').select('join_code,departments').eq('id', oid).maybeSingle();
    if (!o) return;
    await tg('editMessageReplyMarkup', { chat_id: chatId, message_id: msgId, reply_markup: { inline_keyboard: [] } }).catch(() => null);
    return orgStart(chatId, member, o.join_code, (o.departments || [])[i] || null);
  }
  if (data.startsWith('hw:')) {
    const { data: hw } = await admin.from('ka_homework').select('id,title,description').eq('id', Number(data.slice(3))).maybeSingle();
    if (!hw) return void send(chatId, 'Vazifa topilmadi.');
    const { data: done } = await admin.from('ka_hw_submissions').select('id').eq('homework_id', hw.id).eq('member_id', member.id).maybeSingle();
    await setSession(chatId, 'hw_text', { hw: hw.id });
    return void send(chatId, `${done ? '♻️ Javobingiz bor edi — yangisi uning o‘rniga yoziladi.\n\n' : ''}📚 <b>Vazifa:</b> ${esc(hw.description || hw.title)}\n\n✍️ Javobingizni bitta xabarda yozing:`, { reply_markup: { keyboard: [[{ text: B_CANCEL }]], resize_keyboard: true } });
  }
  if (data.startsWith('lst:')) { const [, kind, page] = data.split(':'); return showFiles(chatId, member, kind as any, Number(page), msgId); }
  if (data.startsWith('crs:')) return onCourseCallback(chatId, member, data.slice(4), q);
  if (data.startsWith('bp:')) return showBooks(chatId, Number(data.slice(3)), q.message?.text ? msgId : undefined);
  if (data.startsWith('bk:')) return showBook(chatId, member, Number(data.slice(3)));
  if (data.startsWith('f:')) { const [, id, kind] = data.split(':'); return bookFile(chatId, member, Number(id), kind as any); }
  if (data.startsWith('gd:')) return showGuide(chatId, member, Number(data.slice(3)));
  if (data.startsWith('tb:')) return startBookTest(chatId, member, Number(data.slice(3)));
  if (data.startsWith('tm:')) return startMix(chatId, member, Number(data.slice(3)));
  if (data.startsWith('ts:')) return startContest(chatId, member, Number(data.slice(3)));
  if (data.startsWith('ts:')) { const [, a, qi] = data.split(':').map(Number); return onTextAnswer(chatId, member, a, qi, '', msgId); }
  if (data.startsWith('an:')) { const [, a, qi, o] = data.split(':').map(Number); return onAnswer(chatId, member, a, qi, o, msgId); }
  if (data === 'sv') return showSim(chatId, member);
  // 🗂 Katalog
  if (data === 'cg') return showCatalog(chatId, msgId);
  if (data.startsWith('cg:')) return showCatalogSec(chatId, data.slice(3), msgId);
  if (data.startsWith('cl:')) { const parts = data.slice(3).split(':'); const pg = Number(parts.pop()); return showCatalogList(chatId, parts.join(':'), pg, msgId); }
  // 🏛 Kutubxona
  if (data.startsWith('rv:')) return reserveBook(chatId, member, Number(data.slice(3)));
  if (data.startsWith('rc:')) {
    await admin.from('ka_reservations').update({ status: 'cancelled', closed_at: new Date().toISOString() }).eq('id', Number(data.slice(3))).eq('member_id', member.id).in('status', ['new', 'ready']);
    await send(chatId, '✖ Bron bekor qilindi.');
    return showLibrary(chatId, member);
  }
  if (data === 'ls') { await setSession(chatId, 'lib_search', {}); return void send(chatId, '🔎 Kitob nomi yoki muallifini yozing:', { reply_markup: CANCEL_KB }); }
  // 👨‍👩‍👧 1+3
  if (data === 'ra') {
    const { count } = await admin.from('ka_relatives').select('id', { count: 'exact', head: true }).eq('member_id', member.id);
    if ((count || 0) >= 3) return void send(chatId, '«1+3»: ko‘pi bilan 3 ta yaqin.');
    return relAskStart(chatId);
  }
  if (data.startsWith('rr:')) {
    const rel = data.slice(3);
    if (!RELATIONS.includes(rel)) return;
    await setSession(chatId, 'r_name', { relation: rel });
    return void send(chatId, `2️⃣ ${esc(rel)}ning ism-familiyasi:`, { reply_markup: CANCEL_KB });
  }
  if (data.startsWith('rl:')) return relShareLink(chatId, member, Number(data.slice(3)));
  if (data.startsWith('rx:')) { await admin.from('ka_relatives').delete().eq('id', Number(data.slice(3))).eq('member_id', member.id); return showFamily(chatId, member); }
  // ⚔️ Jang
  if (data === 'bt') return showBattle(chatId, member);
  if (data === 'br') return battleRandom(chatId, member);
  if (data === 'bf') return battleFriend(chatId, member);
  if (data === 'btt') return showTournaments(chatId, member);
  if (data.startsWith('tj:')) return tourJoin(chatId, member, Number(data.slice(3)));
  if (data.startsWith('bs:')) return battleStartSide(chatId, member, Number(data.slice(3)), msgId);
  if (data.startsWith('ba:')) { const [, id, qi, o] = data.split(':').map(Number); await battleAnswer(chatId, member.id, id, qi, o, msgId); return; }
  // 👨‍👩‍👧 Oilaviy tanlov
  if (data.startsWith('fr:')) {
    const { data: c } = await admin.from('ka_fcontests').select('id,status').eq('id', Number(data.slice(3))).maybeSingle();
    if (!c || c.status !== 'registration') return void send(chatId, 'Ro‘yxat yopilgan.');
    await setSession(chatId, 'fc_name', { cid: c.id });
    return void send(chatId, '👨‍👩‍👧 Oilangiz nomi (masalan: <b>Karimovlar oilasi</b>):', { reply_markup: CANCEL_KB });
  }
  if (data.startsWith('fp:')) { await setSession(chatId, 'fc_receipt', { entryId: Number(data.slice(3)) }); return void send(chatId, '📸 To‘lov chekining rasmini yuboring:', { reply_markup: CANCEL_KB }); }
  if (data.startsWith('fs:')) return fcBegin(chatId, member, Number(data.slice(3)));
  if (data.startsWith('fa:')) { const [, id, qi, o] = data.split(':').map(Number); return fcAnswer(chatId, member.id, id, qi, o, msgId); }
  if (data.startsWith('vp:')) return showVideos(chatId, Number(data.slice(3)), msgId);
  if (data.startsWith('vd:')) return sendVideoLesson(chatId, member, Number(data.slice(3)));
  if (data.startsWith('sj:')) return simJoin(chatId, member, Number(data.slice(3)));
  if (data.startsWith('sr:')) return simStartRound(chatId, member, Number(data.slice(3)));
  if (data.startsWith('sq:')) {
    const [, rid, qi] = data.split(':').map(Number);
    return onSimVQ(chatId, member, { step: 'sim_vqa', data: { resultId: rid } }, null, true, qi);
  }
  if (data.startsWith('sa:')) { const [, a, qi, o] = data.split(':').map(Number); return onSimAnswer(chatId, member, a, qi, o, msgId); }
  if (data.startsWith('ct:')) return resendCert(chatId, member, Number(data.slice(3)));
  if (data.startsWith('lb:')) return showLeaderboard(chatId, member, data.slice(3));
  if (data.startsWith('rv:')) {
    const attemptId = Number(data.slice(3));
    const { data: at } = await admin.from('ka_attempts').select('id,passed,test:ka_tests(book_id)').eq('id', attemptId).eq('member_id', member.id).maybeSingle();
    if (!at?.passed) return;
    return askReview(chatId, at.id, (at.test as any).book_id, true);
  }
  if (data === 'gl') return listOpenGroups(chatId, member);
  if (data === 'gc') { await setSession(chatId, 'join_code', {}); return void send(chatId, '🔑 Guruh kodini yozing (masalan: A1B2C3):', { reply_markup: CANCEL_KB }); }
  if (data.startsWith('gj:')) {
    const { data: g } = await admin.from('ka_groups').select('*').eq('id', Number(data.slice(3))).eq('is_open', true).maybeSingle();
    return joinGroup(chatId, member, g);
  }
  if (data === 'pay') return showMembership(chatId, member);
  if (data === 'payrc') { await setSession(chatId, 'pay_receipt', {}); return void send(chatId, '📸 To‘lov chekining rasmini yuboring:', { reply_markup: CANCEL_KB }); }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('ok');
  const t = await botToken();
  if (!t) return new Response('bot token not set', { status: 503 });
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== await webhookSecret(t)) return new Response('forbidden', { status: 403 });
  const update = await req.json().catch(() => ({}));
  try {
    const tgId = Number(update.message?.from?.id || update.callback_query?.from?.id || 0);
    await REQ.run({ tgId }, async () => {
      if (update.message) await onMessage(update.message);
      else if (update.callback_query) await onCallback(update.callback_query);
    });
  } catch (e) {
    console.error('bot error', e);
    const chatId = update.message?.chat?.id || update.callback_query?.message?.chat?.id;
    if (chatId) await send(chatId, '⚠️ Texnik xatolik. Birozdan so‘ng qayta urinib ko‘ring.').catch(() => {});
  }
  return new Response('ok');
});
