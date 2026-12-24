// =========================================================
// REGISTAN LC Telegram bot (webhook)
//  • 📝 Natijani tekshirish — javoblar varaqasi rasmi (OMR) orqali
//  • 🧒 Kids Mock'ga ro'yxatdan o'tish
//  • /natija, /karta, /mening, /aloqa — ota-onalar uchun
//  • /hisobot — kunlik statistika (faqat admin chat/guruhda)
// =========================================================
import jpeg from 'npm:jpeg-js@0.4.4';
import { addProctorRequest, approveProctor, rejectProctor, PR_ROLE, schoolsList, olqLine, OLQ_KIND, OLQ_ST } from '../_shared/proctors.ts';
import { admin, getSecret, getSetting, ownerAdminChat, sha256Hex, tg, webhookSecret } from '../_shared/common.ts';
import { readSheet, rgbaToGray, gradeAnswers } from '../_shared/omr.js';
import { cardPng, money, PRIZES, promoCode } from '../_shared/card.ts';
import * as XLSX from 'npm:xlsx@0.18.5';
import { catOfGrades, keyFromRows, keyPreview, KM_TEST_CATS, parseKey, pickKmTest } from '../_shared/kmtest.ts';
import { analyze, computeScore, nameKey, classKey, regIdOf, FIELDS, matchKey, matchStudent } from '../_shared/evalbee.js';
import { parseRoster, crmSchool, groupRoster } from '../_shared/roster.ts';
import { rosterPdf } from '../_shared/listpdf.ts';
import { HW_MAX_BYTES, HW_MAX_FILES, hwDue, hwFileOf, hwMethod, type HwFile } from '../_shared/hw.ts';

// Asosiy bo'limlar
const BTN_SEC1 = '📚 Maktab imtihonlari javoblari';
const BTN_SEC2 = '🧒 Kids Mock’ga ro‘yxatdan o‘tish';
const BTN_SEC3 = '📊 Natijalar ro‘yxati';
const BTN_CONTACT = '📞 Aloqa';
const BTN_HELP = 'ℹ️ Yordam';
const BTN_HOME = '⬅️ Bosh menyu';
const BTN_CANCEL = '❌ Bekor qilish';
// 1-bo'lim
const BTN_KEYS = '🔑 Javoblar kaliti';
const BTN_CHECK = '📸 Varaqni tekshirish';
// 2-bo'lim
const BTN_REG = '📝 Ro‘yxatdan o‘tish';
const BTN_MINE = '📋 Mening arizalarim';
// 3-bo'lim
const BTN_RESULT = '🔍 Farzandim natijasi';
const BTN_TOP = '🏆 TOP-3 sovrindorlar';
const BTN_CARD = '🏅 Yutuqli karta';
// Nazoratchilar (maktab testlari)
const BTN_PROCTOR = '👮 Nazoratchilar';
const BTN_SKIP = '⏭ O‘tkazib yuborish';
// Eski menyu tugmalari (foydalanuvchida eski klaviatura qolgan bo'lsa)
const OLD_CHECK = '📝 Natijani tekshirish';
const OLD_REG = '🧒 Kids Mock ro‘yxatdan o‘tish';
const OLD_RESULT = '🏆 Farzand natijasi';

// Yangi ixcham menyu (2 ustun, doimiy)
const M_MOCK = '🧒 Kids Mock';
const M_CHECK = '📸 Natijani tekshirish';
const M_KEYS = '🔑 Javoblar';
const M_RESULTS = '📊 Natijalar';
const M_CONTACT = '📞 Aloqa';
const M_HELP = 'ℹ️ Yordam';
const M_PROCTOR = '👮 Nazorat';
const M_TEACHER = '👩‍🏫 Ustozlar';
const M_PARENT = '👨‍👩‍👧 Ota-ona';

const kb = (rows: string[][]) => ({ keyboard: rows.map(r => r.map(text => ({ text }))), resize_keyboard: true });
const MENU = {
  ...kb([[M_PARENT, M_MOCK], [M_CHECK, M_KEYS], [M_RESULTS, M_TEACHER], [M_PROCTOR, M_CONTACT], [M_HELP]]),
  is_persistent: true,
  input_field_placeholder: 'Bo‘limni tanlang…'
};
const SKIP_KB = kb([[BTN_SKIP], [BTN_CANCEL]]);
// Eski pastki menyular o'rniga yagona menyu (bo'lim ichidagi tanlovlar inline tugmalarda)
const SUB1 = MENU;
const SUB2 = MENU;
const SUB3 = MENU;
const ib = (text: string, data: string) => ({ text, callback_data: data });
const BANNER_URL = 'https://raw.githubusercontent.com/bekmurodovm460-sudo/Registancrm/a0821b4e804f5cd7e5dcf02df85e2cfc0e546489/brand/bot-tavsif-1280x720.png';
const CANCEL_KB = { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true };
const DEFAULT_CENTER = '📍 <b>Registan LC</b> o‘quv markazi\n\nAloqa ma’lumotlari hali kiritilmagan. Admin CRM’dagi “🤖 Telegram Bot” bo‘limida ularni yozadi.';

let TOKEN = '';
let tokenLoadedAt = 0;
async function token() {
  if (!TOKEN || Date.now() - tokenLoadedAt > 600_000) {
    TOKEN = await getSecret('telegram_bot_token');
    tokenLoadedAt = Date.now();
  }
  return TOKEN;
}

// Sozlamalar keshi (baza boshqa hududda — har so'rovda o'qimaslik uchun)
const settingCache = new Map<string, { v: unknown; at: number }>();
async function cachedSetting<T>(key: string, fallback: T, ttl = 120_000): Promise<T> {
  const c = settingCache.get(key);
  if (c && Date.now() - c.at < ttl) return c.v as T;
  const v = await getSetting<T>(key, fallback);
  settingCache.set(key, { v, at: Date.now() });
  return v;
}

type Session = { step: string | null; data: Record<string, any> };

async function getSession(chatId: number): Promise<Session> {
  const { data } = await admin.from('crm_bot_sessions').select('step,data').eq('chat_id', chatId).maybeSingle();
  return { step: data?.step ?? null, data: (data?.data as Record<string, any>) || {} };
}
async function setSession(chatId: number, step: string | null, data: Record<string, any> = {}) {
  await admin.from('crm_bot_sessions').upsert({ chat_id: chatId, step, data, updated_at: new Date().toISOString(), blocked_at: null });
}

async function send(chatId: number, text: string, extra: Record<string, unknown> = {}) {
  const r = await tg(await token(), 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra });
  if (!r?.ok) console.error('tg sendMessage fail', chatId, r?.error_code, r?.description);
  return r;
}

const esc = (s: unknown) => String(s ?? '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]!));

// Kids Mock varianti: 1-fan (Matematika / Rus tili) + daraja (Oson / Qiyin)
const SUBJECTS: Record<string, string> = { MAT: 'Matematika', RUS: 'Rus tili' };
const LEVELS: Record<string, string> = { OSON: 'Oson', QIYIN: 'Qiyin' };
const SUBJECTS2: Record<string, string> = { ENG: 'Ingliz tili', RUS: 'Rus tili', MAT: 'Matematika' };
// Variant: 1-fan-daraja+2-fan-daraja (MAT-OSON+ENG-QIYIN); bo'lmasa faqat 1-fan bo'yicha (MAT-OSON)
const SC: Record<string, string> = { 'Rus tili': 'RUS', 'Matematika': 'MAT', 'Ingliz tili': 'ENG' };
const LC = (l?: string) => (l === 'Qiyin' ? 'QIYIN' : 'OSON');
const baseVariant = (subject1?: string, level?: string) => `${subject1 === 'Rus tili' ? 'RUS' : 'MAT'}-${LC(level)}`;
const variantOf = (subject1?: string, level?: string, subject2?: string, level2?: string) =>
  `${baseVariant(subject1, level)}+${SC[subject2 || ''] || 'ENG'}-${LC(level2)}`;

// 🔗 Markaz boti bilan ulash: imtihon boti bildirishnomalari Markaz botidagi top menejerlarga boradi
// (setting examAlertsToEdu=false bo'lsa — avvalgidek imtihon botidagi admin chatga). Ustoz tasdiq tugmalari Markaz botida ham ishlaydi (xt:).
async function eduRecipients(): Promise<{ tok: string; ids: string[] } | null> {
  const tok = await getSecret('edu_bot_token');
  if (!tok || (await getSetting<boolean>('examAlertsToEdu', true)) === false) return null;
  const [{ data: tops }, owners, chat] = await Promise.all([admin.from('crm_edu_bot_users').select('tg_id').eq('role', 'top'), getSetting<string[]>('botAdmins', []), getSecret('telegram_admin_chat_id')]);
  const ids = [...new Set([...(tops || []).map((t: any) => String(t.tg_id)), ...(owners || []).map(String), String(chat || '')].filter(Boolean))];
  return ids.length ? { tok, ids } : null;
}
const toEduMarkup = (mk: any) => mk?.inline_keyboard ? { inline_keyboard: mk.inline_keyboard.map((r: any[]) => r.map((b: any) => b.callback_data && /^(tu|tb):/.test(b.callback_data) ? { ...b, callback_data: 'xt:' + b.callback_data } : b)) } : undefined;
async function notifyAdmin(text: string, markup?: unknown) {
  const er = await eduRecipients();
  if (er) {
    const mk = toEduMarkup(markup);
    let ok = 0;
    for (const id of er.ids) { const r = await tg(er.tok, 'sendMessage', { chat_id: id, text: `🎓 <i>Imtihon boti</i>\n${text}`, parse_mode: 'HTML', ...(mk ? { reply_markup: mk } : {}) }).catch(() => null); if (r?.ok) ok++; }
    if (ok) return;
  }
  const chat = await getSecret('telegram_admin_chat_id');
  if (chat) await tg(await token(), 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML', ...(markup ? { reply_markup: markup } : {}) }).catch(() => {});
}

// ---------------------------------------------------------
// Natijani tekshirish
// ---------------------------------------------------------
async function startCheck(chatId: number, inBot = false) {
  const app = inBot ? '' : await miniAppUrl();
  if (app) {
    return void send(chatId, '📸 <b>Natijani tekshirish</b> endi ilovada: javob varag‘ini kamera bilan suratga oling — ball darhol chiqadi.\n\nIlova ochilmasa, “Botda tekshirish”ni bosing.', {
      reply_markup: { inline_keyboard: [[{ text: '📱 Ilovada tekshirish', web_app: { url: app + '#check' } }], [ib('🤖 Botda tekshirish', 'go:checkbot')]] }
    });
  }
  const [{ data: tests }, { data: regs }] = await Promise.all([
    admin.from('crm_tests').select('code,title,num_questions,variant,kind').eq('active', true).order('created_at', { ascending: false }).limit(30),
    admin.from('crm_mock_registrations').select('id,full_name,subject1,level,subject2,level2').eq('chat_id', chatId).neq('status', 'Bekor').order('created_at', { ascending: false }).limit(5)
  ]);
  // Maktab testlari faqat nazoratchilar bo'limida
  const plain = (tests || []).filter(t => !t.variant && t.kind !== 'school');
  const hasMock = (tests || []).some(t => t.variant);
  const rows: any[] = [];
  if (hasMock) (regs || []).forEach(r => rows.push([{ text: `🧒 Kids Mock — ${r.full_name} (${r.subject1 || 'Matematika'} · ${r.level || 'Oson'} + ${r.subject2 || 'Ingliz tili'} · ${r.level2 || 'Oson'})`, callback_data: `km:${r.id}` }]));
  plain.forEach(t => rows.push([{ text: `${t.code} — ${t.title} (${t.num_questions} savol)`, callback_data: `t:${t.code}` }]));
  if (!rows.length) {
    await send(chatId, 'Hozircha faol test yo‘q. Keyinroq urinib ko‘ring.', { reply_markup: MENU });
    return;
  }
  await setSession(chatId, 'check_test', {});
  await send(chatId, '📝 Qaysi natijani tekshiramiz?' + (hasMock ? '\n🧒 Kids Mock uchun farzandingiz arizasini tanlang — variant kaliti avtomatik olinadi.' : ''), {
    reply_markup: { inline_keyboard: rows }
  });
}

// Kids Mock: ariza bo'yicha variant testini topish
async function pickMockReg(chatId: number, regId: number) {
  const { data: reg } = await admin.from('crm_mock_registrations').select('*').eq('id', regId).eq('chat_id', chatId).maybeSingle();
  if (!reg) return void send(chatId, 'Ariza topilmadi.', { reply_markup: SUB1 });
  const exact = variantOf(reg.subject1, reg.level, reg.subject2, reg.level2);
  const { data: all } = await admin.from('crm_tests').select('*').eq('active', true).in('variant', [exact, baseVariant(reg.subject1, reg.level)]).order('created_at', { ascending: false });
  // Aniq variant (2-fan bilan) ustun, bo'lmasa 1-fan+daraja varianti; sinf kategoriyasi (2-3 / 4-6) mos test ustun
  const test = pickKmTest(all || [], exact, reg);
  if (!test) return void send(chatId, `⚠️ ${esc(reg.subject1 || 'Matematika')} · ${esc(reg.level || 'Oson')} + ${esc(reg.subject2 || 'Ingliz tili')} (${esc(reg.level2 || 'Oson')}) varianti uchun faol test hali kiritilmagan. Administratorga murojaat qiling.`, { reply_markup: SUB1 });
  await setSession(chatId, 'check_photo', { test: test.code, name: reg.full_name, regId: reg.id, room: reg.room, subject1: reg.subject1, level: reg.level, subject2: reg.subject2, level2: reg.level2, teacher: reg.teacher });
  await send(chatId, `🧒 <b>${esc(reg.full_name)}</b>\n${esc(reg.subject1 || 'Matematika')} (${esc(reg.level || 'Oson')}) + ${esc(reg.subject2 || 'Ingliz tili')} (${esc(reg.level2 || 'Oson')}) · ${test.num_questions} savol\n\n📸 Endi to‘ldirilgan <b>javoblar varaqasi</b> rasmini yuboring.`, {
    reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true }
  });
}

async function pickTest(chatId: number, code: string) {
  const { data: test } = await admin.from('crm_tests').select('*').eq('code', code).eq('active', true).maybeSingle();
  if (!test) { await send(chatId, 'Test topilmadi yoki yopilgan.', { reply_markup: MENU }); return; }
  // Maktab imtihoni: natija tanlangan maktab va sinfdagi o'quvchiga yoziladi
  if (test.kind === 'school') {
    const { data: schools } = await admin.from('crm_schools').select('id,data').order('id');
    const list = (schools || []).map(x => ({ id: x.id as string, name: ((x.data as any)?.name || x.id) as string }));
    await setSession(chatId, 'check_school', { test: code });
    if (list.length === 1) return pickCheckSchool(chatId, list[0].id);
    await send(chatId, `✅ <b>${esc(test.title)}</b>\n\n🏫 Maktabingizni tanlang:`, {
      reply_markup: { inline_keyboard: list.map(x => [{ text: `🏫 ${x.name}`, callback_data: `cs:${x.id}` }]) }
    });
    return;
  }
  await setSession(chatId, 'check_name', { test: code });
  await send(chatId, `✅ <b>${esc(test.title)}</b> tanlandi.\n\nO‘quvchining ism-familiyasini yozing:`, {
    reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true }
  });
}

async function pickCheckSchool(chatId: number, school: string) {
  const s = await getSession(chatId);
  if (!s.data.test) return startCheck(chatId, true);
  const { data: classes } = await admin.from('crm_classes').select('name').eq('school_id', school);
  const names = (classes || []).map(c => c.name as string).sort((a, b) => a.localeCompare(b, 'uz', { numeric: true }));
  const { data: sc } = await admin.from('crm_schools').select('data').eq('id', school).maybeSingle();
  const sname = (sc?.data as any)?.name || school;
  if (!names.length) return void send(chatId, `🏫 ${esc(sname)}da hali sinflar yo‘q. Administratorga murojaat qiling.`, { reply_markup: SUB1 });
  await setSession(chatId, 'check_class', { ...s.data, school, schoolName: sname });
  const btns = names.map(n => ({ text: n, callback_data: `cc:${n}` }));
  const rows = [];
  for (let i = 0; i < btns.length; i += 4) rows.push(btns.slice(i, i + 4));
  await send(chatId, `🏫 <b>${esc(sname)}</b>\n\n🗂 Sinfingizni tanlang:`, { reply_markup: { inline_keyboard: rows } });
}

async function pickCheckClass(chatId: number, cls: string) {
  const s = await getSession(chatId);
  if (s.step !== 'check_class' || !s.data.school) return startCheck(chatId, true);
  await setSession(chatId, 'check_name', { ...s.data, cls });
  await send(chatId, `🏫 ${esc(s.data.schoolName)} · 🗂 <b>${esc(cls)}</b>\n\nO‘quvchining <b>familiya va ismini</b> yozing (CRM’dagi kabi, masalan: Karimov Azizbek):`, {
    reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true }
  });
}

async function downloadTelegramFile(fileId: string) {
  const t = await token();
  const info = await tg(t, 'getFile', { file_id: fileId });
  if (!info.ok) throw new Error('Rasm yuklab olinmadi');
  const res = await fetch(`https://api.telegram.org/file/bot${t}/${info.result.file_path}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function handleSheetPhoto(chatId: number, s: Session, fileId: string) {
  const { data: test } = await admin.from('crm_tests').select('*').eq('code', s.data.test).maybeSingle();
  if (!test) { await setSession(chatId, null); await send(chatId, 'Test topilmadi.', { reply_markup: MENU }); return; }
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'typing' });

  let res;
  try {
    const bytes = await downloadTelegramFile(fileId);
    const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 });
    res = readSheet({ gray: rgbaToGray(img.data, img.width, img.height), width: img.width, height: img.height }, { numQuestions: test.num_questions, numOptions: test.num_options });
  } catch (e) {
    await send(chatId, '⚠️ Rasmni o‘qib bo‘lmadi. Iltimos, varaqni oddiy <b>rasm (photo)</b> sifatida yuboring.');
    console.error(e);
    return;
  }
  if (!res.ok) {
    await send(chatId, `⚠️ ${esc(res.error)}\n\nQaytadan rasm yuboring yoki ${BTN_CANCEL}.`);
    return;
  }

  const g = gradeAnswers(res.answers!, test);

  // Maktab imtihoni: tanlangan sinfdagi o'quvchini topib balini yangilash (topilmasa qo'shish)
  let crmLine = '';
  let rec: { student_id: number; matched: boolean; full_name: string } | null = null;
  if (test.kind === 'school' && s.data.school && s.data.cls) {
    const q1 = Number(test.q1_count) ? g.q1 : g.correct;
    const q2 = Number(test.q1_count) ? g.q2 : 0;
    const { data: r, error } = await admin.rpc('crm_bot_record_result', {
      p_school: s.data.school, p_class: s.data.cls, p_name: s.data.name, p_q1: q1, p_q2: q2, p_score: g.score, p_test: test.code,
      p_student_phone: s.data.studentPhone || null, p_parent_phone: s.data.parentPhone || null
    });
    rec = (r as any[])?.[0] || null;
    crmLine = error
      ? '\n⚠️ Natija CRM’ga yozilmadi, administratorga xabar bering.'
      : `\n🗂 CRM: ${esc(s.data.schoolName)} · ${esc(s.data.cls)} · ${esc(rec?.full_name)} — ${rec?.matched ? 'ball yangilandi ✅' : 'sinfga yangi o‘quvchi sifatida qo‘shildi 🆕'}`;
  }

  const { data: sub } = await admin.from('crm_omr_submissions').insert({
    school_id: s.data.school || null,
    class_name: s.data.cls || null,
    student_id: rec?.student_id || null,
    proctor_id: s.data.proctorId || null,
    test_code: test.code,
    source: 'telegram',
    chat_id: chatId,
    student_name: s.data.name,
    answers: res.answers,
    correct: g.correct,
    q1_correct: g.q1,
    q2_correct: g.q2,
    score: g.score,
    details: { wrong: g.wrong, fills: res.fills, rotation: res.rotation }
  }).select('id').single();

  // Kids Mock testi bo'lsa — natija CRM'dagi Kids Mock ro'yxatiga ham tushadi
  if (sub && test.kind === 'mock') {
    // Ariza orqali bo'lsa — bitta arizaga bitta natija (qayta tekshirsa yangilanadi)
    const mockId = s.data.regId ? 700000000 + Number(s.data.regId) : 900000000 + Number(sub.id);
    const q1 = Number(test.q1_count) ? g.q1 : g.correct;
    const q2 = Number(test.q1_count) ? g.q2 : 0;
    await admin.from('crm_mock_students').upsert({
      id: mockId,
      data: {
        id: mockId,
        fullName: s.data.name,
        room: s.data.room || 'Telegram',
        session: test.session || '',
        q1, q2,
        score: g.score,
        source: 'telegram-omr',
        testCode: test.code,
        ...(s.data.regId ? { regId: s.data.regId, subject1: s.data.subject1 || 'Matematika', level: s.data.level || 'Oson', subject2: s.data.subject2 || 'Ingliz tili', level2: s.data.level2 || 'Oson', teacher: s.data.teacher || '' } : {})
      }
    });
    await admin.from('crm_omr_submissions').update({ mock_student_id: mockId }).eq('id', sub.id);
  }

  const wrongList = g.wrong.slice(0, 40).map(w => `${w.q}: ${w.given === '-' ? 'bo‘sh' : w.given === '*' ? '2 ta belgi' : w.given} → <b>${w.right}</b>`).join('\n');
  const pct = g.total ? Math.round((g.correct / g.total) * 100) : 0;
  await send(chatId,
    `✅ <b>${esc(s.data.name)}</b> — ${esc(test.title)}\n\n` +
    `To‘g‘ri javoblar: <b>${g.correct} / ${g.total}</b> (${pct}%)\n` +
    (Number(test.q1_count) ? `1-bo‘lim: ${g.q1} · 2-bo‘lim: ${g.q2}\n` : '') +
    `🏆 Ball: <b>${g.score}</b>\n` +
    crmLine +
    (g.wrong.length ? `\n\n❌ Xatolar (savol: belgilangan → to‘g‘ri):\n${wrongList}${g.wrong.length > 40 ? '\n…' : ''}` : '\n\n🎉 Barcha javoblar to‘g‘ri!'),
    { reply_markup: s.data.proctorId ? { remove_keyboard: true } : SUB1 });
  await notifyAdmin(`📝 OMR: <b>${esc(s.data.name)}</b>${s.data.cls ? ` (${esc(s.data.schoolName)}, ${esc(s.data.cls)})` : ''} · ${esc(test.code)} · ${g.correct}/${g.total} · ${g.score} ball${rec && !rec.matched ? ' · 🆕 yangi o‘quvchi' : ''}${s.data.proctorName ? ` · 👮 ${esc(s.data.proctorName)}` : ''}`);
  if (s.data.proctorId) return prAfterResult(chatId, s);
  await setSession(chatId, null);
}

// ---------------------------------------------------------
// Kids Mock ro'yxatdan o'tish
// ---------------------------------------------------------
type Room = { name: string; capacity: number };

// 🚪 Xona taqsimlash: bitta Edutizim guruhida o'qiydigan bolalar xonalarga teng bo'linadi
// (xonada shu guruhdan iloji boricha kam), sig'im hisobga olinadi; sig'im tugasa — "Navbatda"
const DEF_ROOMS: Room[] = [{ name: '1-xona', capacity: 30 }, { name: '2-xona', capacity: 30 }, { name: '3-xona', capacity: 30 }, { name: '4-xona', capacity: 30 }];
// 🏢 Filiallar: har Kids Mock sessiyasi bitta filialga tegishli (mockSchedule[session].branch); xonalar ham sessiya bo'yicha
type KmBranch = { key: string; name: string; edu: string | null };
const KM_BRANCHES_DEF: KmBranch[] = [{ key: 'globus', name: 'Qarshi Globus', edu: '668bda61c41ca0f9aa5e4b72' }];
async function kmBranchList(): Promise<KmBranch[]> {
  const L = await getSetting<KmBranch[]>('kmBranches', KM_BRANCHES_DEF);
  return Array.isArray(L) && L.length ? L : KM_BRANCHES_DEF;
}
async function sessionBranch(session: string): Promise<KmBranch> {
  const [L, sch] = [await kmBranchList(), ((await getSetting<Record<string, any>>('mockSchedule', {})) || {})[session] || {}];
  return L.find(b => b.key === sch.branch) || L[0];
}
async function sessionRooms(session: string): Promise<Room[]> {
  const sch = ((await getSetting<Record<string, any>>('mockSchedule', {})) || {})[session] || {};
  if (Array.isArray(sch.rooms) && sch.rooms.length) return sch.rooms as Room[];
  return await getSetting<Room[]>('mockRooms', DEF_ROOMS);
}
async function studentGroups(ids: string[]) {
  const out = new Map<string, string[]>();
  const u = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < u.length; i += 150) {
    const { data } = await admin.from('crm_edu_students').select('id,gl:data->groupsList').in('id', u.slice(i, i + 150));
    ((data || []) as any[]).forEach(s => out.set(String(s.id), (Array.isArray(s.gl) ? s.gl : []).filter((g: any) => g?.state === 'active' && g._id).map((g: any) => String(g._id))));
  }
  return out;
}
type RoomState = { load: Record<string, number>; groups: Record<string, Record<string, number>> };
const roomStateAdd = (st: RoomState, room: string, groups: string[]) => {
  st.load[room] = (st.load[room] || 0) + 1;
  const m = st.groups[room] || (st.groups[room] = {});
  groups.forEach(g => { m[g] = (m[g] || 0) + 1; });
};
// Eng yaxshi xona: avval guruhdoshlar soni eng kam, keyin (ixtiyoriy) hozirgi xona, keyin bandligi kam
function bestRoom(rooms: Room[], st: RoomState, groups: string[], cur?: string | null, force = false) {
  let best: Room | null = null, bk: number[] = [];
  for (const r of rooms) {
    const cap = Number(r.capacity) || 30, load = st.load[r.name] || 0;
    if (!force && load >= cap) continue;
    const conf = groups.reduce((a, g) => a + (st.groups[r.name]?.[g] || 0), 0);
    const key = [conf, cur && r.name === cur ? 0 : 1, load / cap];
    if (!best || key[0] < bk[0] || (key[0] === bk[0] && (key[1] < bk[1] || (key[1] === bk[1] && key[2] < bk[2])))) { best = r; bk = key; }
  }
  return best?.name || null;
}
// "Kela olmaydi" (ota-ona yoki operator qo'ng'irog'i) — xonada o'rin egallamaydi, SMS/eslatma ketmaydi
const KM_NO = 'Bora olmayman';
const kmDeclined = (r: any) => r?.confirm === KM_NO;
async function pickRoom(session: string, sid?: string | null): Promise<string> {
  const rooms = await sessionRooms(session);
  const { data } = await admin.from('crm_mock_registrations').select('room,edu_student_id,confirm').eq('session', session).neq('status', 'Bekor');
  const regs = ((data || []) as any[]).filter(r => !kmDeclined(r));
  const gm = await studentGroups([...regs.map(r => r.edu_student_id), sid || '']);
  const st: RoomState = { load: {}, groups: {} };
  regs.forEach(r => roomStateAdd(st, r.room, gm.get(String(r.edu_student_id)) || []));
  return bestRoom(rooms, st, sid ? gm.get(sid) || [] : []) || 'Navbatda';
}
// Bir xonadagi guruhdosh juftliklar soni (kamroq — yaxshiroq)
const samePairs = (st: RoomState) => Object.values(st.groups).reduce((a, m) => a + Object.values(m).reduce((b, n) => b + (n * (n - 1)) / 2, 0), 0);
// Butun sessiyani qayta taqsimlash rejasi: katta guruh bolalaridan boshlab, ko'chishlar iloji boricha kam
async function kmRoomPlan(session: string) {
  const rooms = await sessionRooms(session);
  const { data } = await admin.from('crm_mock_registrations').select('id,full_name,room,edu_student_id,chat_id,session,confirm').eq('session', session).neq('status', 'Bekor');
  const regs = ((data || []) as any[]).filter(r => !kmDeclined(r));
  const gm = await studentGroups(regs.map(r => r.edu_student_id));
  const gOf = (r: any) => gm.get(String(r.edu_student_id)) || [];
  const size: Record<string, number> = {};
  regs.forEach(r => gOf(r).forEach(g => { size[g] = (size[g] || 0) + 1; }));
  const before: RoomState = { load: {}, groups: {} };
  regs.forEach(r => roomStateAdd(before, r.room, gOf(r)));
  const order = [...regs].sort((a, b) => Math.max(0, ...gOf(b).map(g => size[g])) - Math.max(0, ...gOf(a).map(g => size[g])) || a.id - b.id);
  const st: RoomState = { load: {}, groups: {} };
  const moves: { id: number; name: string; from: string; to: string; chat_id: number | null }[] = [];
  let overflow = 0;
  for (const r of order) {
    let to = bestRoom(rooms, st, gOf(r), r.room);
    if (!to) { to = bestRoom(rooms, st, gOf(r), r.room, true) || r.room; overflow++; }
    roomStateAdd(st, to!, gOf(r));
    if (to !== r.room) moves.push({ id: r.id, name: r.full_name, from: r.room, to: to!, chat_id: r.chat_id || null });
  }
  // CRM uchun: 2+ o'quvchili guruhlar xonalar bo'yicha (avval / keyin)
  const multi = Object.keys(size).filter(g => size[g] > 1);
  const names = new Map<string, string>();
  for (let i = 0; i < multi.length; i += 150) {
    const { data: gd } = await admin.from('crm_edu_groups').select('id,name').in('id', multi.slice(i, i + 150));
    ((gd || []) as any[]).forEach(g => names.set(String(g.id), String(g.name || g.id)));
  }
  const perRoom = (x: RoomState, g: string) => Object.fromEntries(Object.entries(x.groups).map(([r, m]) => [r, m[g] || 0]).filter(([, n]) => n));
  const groups = multi.sort((a, b) => size[b] - size[a]).map(g => ({ id: g, name: names.get(g) || g, total: size[g], before: perRoom(before, g), after: perRoom(st, g) }));
  return { session, total: regs.length, rooms, load: st.load, before: samePairs(before), after: samePairs(st), moves, overflow, groups };
}
// Rejani qo'llash: xonalarni yangilash + botdagi ota-onalarga "Xona o'zgardi"
async function applyRoomPlan(session: string, by: string) {
  const p = await kmRoomPlan(session);
  let ok = 0, sent = 0;
  for (const m of p.moves) {
    const { error } = await admin.from('crm_mock_registrations').update({ room: m.to }).eq('id', m.id);
    if (error) { console.error('room move', error.message); continue; }
    ok++;
    if (m.chat_id) { const r = await send(m.chat_id, `🚪 <b>Xona o‘zgardi</b>\n👤 ${esc(m.name)} · Kids Mock (${esc(p.session)})\nYangi xona: <b>${esc(m.to)}</b> (avval ${esc(m.from)})\n🔖 KM-${m.id}`).catch(() => null); if (r?.ok) sent++; }
  }
  await notifyAdmin(`🚪 Kids Mock xonalari qayta taqsimlandi (${esc(p.session)}): ${ok} ta ko‘chirildi · guruhdosh juftliklar ${p.before} → ${p.after} · ${esc(by)}`);
  return { ...p, ok, sent };
}
async function kmRoomPreview(chatId: number, t: Teacher, msgId?: number) {
  const p = await kmRoomPlan(await teacherSession(t));
  const cap = p.rooms.reduce((a, r) => a + (Number(r.capacity) || 30), 0);
  const kb: any[] = [];
  if (p.moves.length) kb.push([ib(`✅ Ko‘chirish (${p.moves.length} ta) + ota-onalarga xabar`, 'trmok')]);
  kb.push([ib('⬅️ Xonalar', 'trl')]);
  await sendOrEdit(chatId, msgId,
    `🚪 <b>Xonalarni qayta taqsimlash</b> · ${esc(p.session)}\n` +
    `Bitta guruhda o‘qiydigan bolalar xonalarga teng bo‘linadi.\n\n` +
    `👥 Arizalar: <b>${p.total}</b> · o‘rinlar: <b>${cap}</b>${p.overflow ? ` · ⚠️ ${p.overflow} ta sig‘imdan ortiq (xona sig‘imini oshiring)` : ''}\n` +
    `🔁 Bir xonadagi guruhdosh juftliklar: <b>${p.before}</b> → <b>${p.after}</b>\n` +
    `🚪 ${p.rooms.map(r => `${esc(r.name)}: ${p.load[r.name] || 0}/${Number(r.capacity) || 30}`).join(' · ')}\n\n` +
    (p.moves.length ? `Ko‘chadiganlar (${p.moves.length}):\n${p.moves.slice(0, 40).map(m => `• ${esc(m.name)}: ${esc(m.from)} → <b>${esc(m.to)}</b>`).join('\n')}${p.moves.length > 40 ? `\n… yana ${p.moves.length - 40} ta` : ''}` : '✅ Taqsimot allaqachon eng yaxshi holatda — ko‘chirish kerak emas.'),
    { inline_keyboard: kb });
}
async function kmRoomApply(chatId: number, t: Teacher, msgId?: number) {
  const p = await applyRoomPlan(await teacherSession(t), t.mgr || t.full_name);
  await sendOrEdit(chatId, msgId, `✅ ${p.ok} ta o‘quvchi yangi xonaga ko‘chirildi.\n📨 Botdagi ota-onalarga xabar: ${p.sent} ta (qolganlari botda emas — eslatmada yangi xona boradi).\n🔁 Guruhdosh juftliklar: ${p.before} → ${p.after}`, { inline_keyboard: [[ib('📋 Xonalar', 'trl'), ib('⬅️ Panel', 'tmg')]] });
}
// ---------------------------------------------------------
// 📝 Kids Mock testlari (menejer): PDF test + javob kaliti botda yuklanadi → bot va mini app shu kalit bilan tekshiradi
// ---------------------------------------------------------
const KT_S1: [string, string][] = [['MAT', 'Matematika'], ['RUS', 'Rus tili']];
const KT_S2: Record<string, [string, string][]> = { MAT: [['ENG', 'Ingliz tili'], ['RUS', 'Rus tili']], RUS: [['ENG', 'Ingliz tili'], ['MAT', 'Matematika']] };
const KT_L: [string, string][] = [['OSON', 'Oson'], ['QIYIN', 'Qiyin']];
// Variantlar (CRM'dagi MOCK_VARIANTS bilan bir xil): "MAT-OSON" (2-fan har qanday) va "MAT-OSON+ENG-QIYIN"
const KT_VARIANTS: [string, string][] = (() => {
  const out: [string, string][] = [];
  KT_S1.forEach(([c1, n1]) => KT_L.forEach(([l1, ln1]) => {
    out.push([`${c1}-${l1}`, `${n1} ${ln1} (2-fan har qanday)`]);
    KT_S2[c1].forEach(([c2, n2]) => KT_L.forEach(([l2, ln2]) => out.push([`${c1}-${l1}+${c2}-${l2}`, `${n1} ${ln1} + ${n2} ${ln2}`])));
  }));
  return out;
})();
const ktVarLabel = (v: string) => KT_VARIANTS.find(x => x[0] === v)?.[1] || v;
const KT_TEST_COLS = 'code,title,num_questions,num_options,q1_count,w1,w2,variant,session,grades,files,answer_key,active,created_at';
const ktBack = (code?: string) => ({ inline_keyboard: [[ib('⬅️ Testlar', 'tt'), ...(code ? [ib('📝 Test', `tt:${code}`)] : [])]] });

async function ktList(chatId: number, t: Teacher, msgId?: number) {
  const session = await teacherSession(t);
  const { data } = await admin.from('crm_tests').select(KT_TEST_COLS).eq('active', true).eq('kind', 'mock').not('variant', 'is', null).order('created_at', { ascending: false }).limit(80);
  const list = ((data || []) as any[]).filter(x => !x.session || x.session === session);
  const kb: any[] = list.slice(0, 40).map(x => [ib(`${KM_TEST_CATS[catOfGrades(x.grades)].short === 'ALL' ? '🎓' : KM_TEST_CATS[catOfGrades(x.grades)].label} · ${ktVarLabel(x.variant)} · ${x.num_questions}${(x.files || []).length ? ' · 📎' : ''}`.slice(0, 64), `tt:${x.code}`)]);
  kb.push([ib('➕ Yangi test yuklash', 'tn')]);
  kb.push([ib('📋 Ro‘yxat va xonalar', 'trl'), ib('⬅️ Panel', 'tmg')]);
  await sendOrEdit(chatId, msgId, `📝 <b>Kids Mock testlari</b> · ${esc(session)}\nFaol: <b>${list.length}</b>\n\nYangi test: kategoriya → variant → PDF test → javoblar kaliti. Saqlangach bot va ilova natijani shu kalit bilan tekshiradi.`, { inline_keyboard: kb });
}
async function ktNewCat(chatId: number, msgId?: number) {
  await sendOrEdit(chatId, msgId, '📝 <b>Yangi test</b> · 1/4\nQaysi sinflar uchun?', { inline_keyboard: [
    ...Object.entries(KM_TEST_CATS).map(([k, c]) => [ib(`🎓 ${c.label}`, `tnc:${k}`)]), [ib('⬅️ Testlar', 'tt')]] });
}
async function ktNewVariant(chatId: number, cat: string, msgId?: number) {
  if (!KM_TEST_CATS[cat]) return ktNewCat(chatId, msgId);
  await sendOrEdit(chatId, msgId, `📝 <b>Yangi test</b> · 2/4 · ${KM_TEST_CATS[cat].label}\nVariantni tanlang (1-fan · daraja + 2-fan · daraja):`, { inline_keyboard: [
    ...KT_VARIANTS.map(([, l], i) => [ib(l, `tnv:${cat}:${i}`)]), [ib('⬅️ Orqaga', 'tn')]] });
}
async function ktNewTemplate(chatId: number, cat: string, vi: number, msgId?: number) {
  const v = KT_VARIANTS[vi];
  if (!KM_TEST_CATS[cat] || !v) return ktNewCat(chatId, msgId);
  await sendOrEdit(chatId, msgId, `📝 <b>Yangi test</b> · 3/4 · ${KM_TEST_CATS[cat].label} · ${esc(v[1])}\nSavollar soni va ball:`, { inline_keyboard: [
    [ib('✅ 80 savol: 1–40 × 1.5, 41–80 × 1', `tnt:${cat}:${vi}:std`)], [ib('✏️ Boshqa (o‘zim yozaman)', `tnt:${cat}:${vi}:cus`)], [ib('⬅️ Orqaga', `tnc:${cat}`)]] });
}
const ktCode = (cat: string, v: string) => { const d = new Date(Date.now() + 5 * 3600_000); return `KM-${KM_TEST_CATS[cat].short}-${v}-${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`; };
async function ktStartFiles(chatId: number, data: Record<string, any>, msgId?: number) {
  await setSession(chatId, 'kt_pdf', data);
  await sendOrEdit(chatId, msgId, `📎 <b>${data.edit ? 'Fayl qo‘shish' : 'Yangi test · 4/4'}</b>${data.title ? ` · ${esc(data.title)}` : ''}\n${data.n} savol${data.q1 ? ` (1–${data.q1} × ${data.w1}, ${data.q1 + 1}–${data.n} × ${data.w2})` : ''}\n\n📄 Test faylini (PDF yoki rasm) yuboring — bir nechta bo‘lishi mumkin.\nKeyin “➡️ Javoblar kaliti” ni bosing.`,
    { inline_keyboard: [[ib(data.edit ? '✅ Tayyor' : '➡️ Javoblar kaliti', data.edit ? `tt:${data.code}` : 'ktn')], [ib('❌ Bekor', 'tt')]] });
}
async function ktAskKey(chatId: number, data: Record<string, any>, msgId?: number) {
  await setSession(chatId, 'kt_key', data);
  await sendOrEdit(chatId, msgId, `🔑 <b>Javoblar kaliti</b> · ${data.n} savol${(data.files || []).length ? ` · 📎 ${(data.files || []).length} fayl` : ''}\n\nQuyidagilardan birini yuboring:\n• matn: <code>ABCDA BCDAB …</code> yoki <code>1A 2C 3B …</code>\n• to‘g‘ri javoblar belgilangan <b>javoblar varaqasi rasmi</b>\n• <b>Excel</b> (raqam + javob ustunlari)\n• javoblar yozilgan <b>PDF</b>`,
    { inline_keyboard: [[ib('❌ Bekor', 'tt')]] });
}
async function ktUpload(code: string, bytes: Uint8Array, name: string, type: string, fileId: string) {
  const safe = name.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-80) || 'fayl';
  const path = `${code}/${Date.now()}-${safe}`;
  const { error } = await admin.storage.from('crm-tests').upload(path, bytes, { contentType: type || undefined, upsert: false });
  if (error) throw new Error(error.message);
  return { path, name, size: bytes.length, type, at: new Date().toISOString(), tg: fileId };
}
// Kalit varaq rasmi → OMR bilan o'qish
async function ktKeyFromPhoto(fileId: string, n: number, opts: number) {
  const bytes = await downloadTelegramFile(fileId);
  const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 });
  const res = readSheet({ gray: rgbaToGray(img.data, img.width, img.height), width: img.width, height: img.height }, { numQuestions: n, numOptions: opts });
  if (!res.ok) return { error: String(res.error || 'Varaq o‘qilmadi') };
  const a = String(res.answers || '');
  const key = a.split('').map(c => /[A-E]/.test(c) ? c : '-').join('');
  return { key, missing: key.split('').map((c, i) => c === '-' ? i + 1 : 0).filter(Boolean), doubles: a.split('').map((c, i) => c === '*' ? i + 1 : 0).filter(Boolean) };
}
async function ktPdfText(bytes: Uint8Array) {
  const { extractText, getDocumentProxy } = await import('npm:unpdf@1.9.1');
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join('\n') : String(text || '');
}
async function ktShowKey(chatId: number, data: Record<string, any>, key: string, missing: number[], extra = '') {
  const full = !missing.length;
  await setSession(chatId, 'kt_key', { ...data, key: full ? key : null, partial: full ? null : key });
  const miss = missing.length ? `\n⚠️ Topilmagan savollar (${missing.length}): ${missing.slice(0, 30).join(', ')}${missing.length > 30 ? '…' : ''}` : '';
  await send(chatId, `🔑 <b>Kalit</b> · ${data.n} savol${extra}\n<pre>${esc(keyPreview(key))}</pre>${miss}\n\n${full ? 'Tekshiring — to‘g‘ri bo‘lsa saqlang.' : 'Kalit to‘liq emas — qayta yuboring yoki faqat yetishmaganlarini yozing, masalan: <code>17B 25C</code>'}`,
    { reply_markup: { inline_keyboard: [...(full ? [[ib(data.edit ? '✅ Kalitni saqlash' : '✅ Saqlash va faollashtirish', 'kts')]] : []), [ib('❌ Bekor', 'tt')]] } });
}
// kt_* qadamlaridagi xabarlar: fayl / kalit / shablon
async function ktMessage(chatId: number, m: any, s: Session, raw: string) {
  const t = await getActor(m.from?.id);
  if (!t?.mgr) { await setSession(chatId, null); return void send(chatId, '⛔ Testlarni faqat menejer yuklaydi.', { reply_markup: MENU }); }
  const d = s.data;
  const doc = m.document;
  const photo = m.photo?.length ? m.photo[m.photo.length - 1] : null;
  if (s.step === 'kt_cus') {
    const nums = (raw.match(/\d+(?:[.,]\d+)?/g) || []).map(x => Number(x.replace(',', '.')));
    const [n, q1 = 0, w1 = 1, w2 = 1] = nums;
    if (!n || n < 5 || n > 100 || q1 < 0 || q1 >= n) return void send(chatId, '✏️ Masalan: <code>60 30</code> — 60 savol, 1-bo‘lim 30 ta. Ball bilan: <code>80 40 1.5 1</code>. Bo‘lim bo‘lmasa: <code>50</code>.');
    return ktStartFiles(chatId, { ...d, n, q1, w1: q1 ? w1 : 1, w2: q1 ? w2 : 1 });
  }
  if (s.step === 'kt_pdf') {
    const f = doc && /pdf|image|word|officedocument/.test(doc.mime_type || '') ? { id: doc.file_id, name: doc.file_name || 'test.pdf', type: doc.mime_type || '', size: doc.file_size || 0 }
      : photo ? { id: photo.file_id, name: `test-${Date.now()}.jpg`, type: 'image/jpeg', size: photo.file_size || 0 } : null;
    if (!f) return void send(chatId, '📄 PDF yoki rasm yuboring. Tugatgach “➡️ Javoblar kaliti” ni bosing.', { reply_markup: { inline_keyboard: [[ib(d.edit ? '✅ Tayyor' : '➡️ Javoblar kaliti', d.edit ? `tt:${d.code}` : 'ktn')]] } });
    if (f.size > 20_000_000) return void send(chatId, '⚠️ Fayl 20 MB dan katta — Telegram bot yuklab ololmaydi. CRM orqali yuklang.');
    let entry;
    try { entry = await ktUpload(d.code, await downloadTelegramFile(f.id), f.name, f.type, f.id); }
    catch (e) { console.error('kt upload', e); return void send(chatId, '⚠️ Fayl saqlanmadi: ' + esc(String((e as Error).message || e))); }
    if (d.edit) {
      const { data: row } = await admin.from('crm_tests').select('files').eq('code', d.code).maybeSingle();
      await admin.from('crm_tests').update({ files: [...((row?.files as any[]) || []), entry] }).eq('code', d.code);
    }
    const files = [...(d.files || []), entry];
    await setSession(chatId, 'kt_pdf', { ...d, files });
    return void send(chatId, `✅ Saqlandi: 📎 ${esc(f.name)} (${files.length} ta fayl)`, { reply_markup: { inline_keyboard: [[ib(d.edit ? '✅ Tayyor' : '➡️ Javoblar kaliti', d.edit ? `tt:${d.code}` : 'ktn')]] } });
  }
  // kt_key
  const n = Number(d.n) || 80;
  try {
    if (photo || (doc && /^image\//.test(doc.mime_type || ''))) {
      await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'typing' });
      const r = await ktKeyFromPhoto((photo || doc).file_id, n, Number(d.opts) || 4);
      if ('error' in r) return void send(chatId, `⚠️ ${esc(r.error)}\nVaraqni tekis, to‘liq suratga oling yoki kalitni matn bilan yuboring.`);
      return ktShowKey(chatId, d, r.key, r.missing, ` · 📸 rasmdan${r.doubles.length ? `\n⚠️ Ikki belgili: ${r.doubles.join(', ')}` : ''}`);
    }
    if (doc && /\.(xlsx|xls|csv)$/i.test(doc.file_name || '')) {
      const wb = XLSX.read(await downloadTelegramFile(doc.file_id), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }) as unknown[][];
      const r = keyFromRows(rows, n);
      return ktShowKey(chatId, d, r.key, r.missing, ' · 📊 Excel’dan');
    }
    if (doc && (/pdf/.test(doc.mime_type || '') || /\.pdf$/i.test(doc.file_name || ''))) {
      const r = parseKey(await ktPdfText(await downloadTelegramFile(doc.file_id)), n);
      return ktShowKey(chatId, d, r.key, r.missing, ' · 📄 PDF’dan');
    }
  } catch (e) {
    console.error('kt key', e);
    return void send(chatId, '⚠️ Faylni o‘qib bo‘lmadi. Kalitni matn bilan yuboring: <code>1A 2C 3B …</code>');
  }
  if (!raw) return void send(chatId, '🔑 Kalitni matn, rasm, Excel yoki PDF ko‘rinishida yuboring.');
  const r = parseKey(raw, n);
  // Avvalgi to'liq bo'lmagan kalitni tuzatish: "17B 25C" — faqat yetishmaganlar yuboriladi
  if (d.partial && r.missing.length && String(d.partial).length === n) {
    const key = String(d.partial).split('').map((c, i) => r.key[i] !== '-' ? r.key[i] : c).join('');
    return ktShowKey(chatId, d, key, key.split('').map((c, i) => c === '-' ? i + 1 : 0).filter(Boolean), ' · ✏️ tuzatildi');
  }
  return ktShowKey(chatId, d, r.key, r.missing);
}
async function ktSave(chatId: number, t: Teacher, msgId?: number) {
  const s = await getSession(chatId);
  const d = s.data;
  if (s.step !== 'kt_key' || !d.key || String(d.key).length !== Number(d.n)) return ktList(chatId, t, msgId);
  if (d.edit) {
    const { error } = await admin.from('crm_tests').update({ answer_key: d.key }).eq('code', d.code);
    await setSession(chatId, null);
    if (error) return sendOrEdit(chatId, msgId, '⚠️ Saqlanmadi: ' + esc(error.message), ktBack(d.code));
    await notifyAdmin(`🔑 Kids Mock test kaliti yangilandi: <b>${esc(d.code)}</b> · ${esc(t.mgr || t.full_name)}`);
    return ktCard(chatId, t, d.code, msgId, '✅ Kalit yangilandi.');
  }
  const session = await teacherSession(t);
  const cat = KM_TEST_CATS[d.cat] || KM_TEST_CATS.all;
  const title = `Kids Mock · ${cat.label} · ${ktVarLabel(d.v)}`;
  const row = { code: d.code, title, kind: 'mock', num_questions: d.n, num_options: Number(d.opts) || 4, answer_key: d.key, q1_count: d.q1 || 0, w1: d.w1 || 1, w2: d.w2 || 1,
    variant: d.v, session, grades: cat.grades, files: d.files || [], active: true };
  const { error } = await admin.from('crm_tests').upsert(row);
  if (error) return sendOrEdit(chatId, msgId, '⚠️ Saqlanmadi: ' + esc(error.message), ktBack());
  // Shu sessiya + variant + kategoriyadagi eski faol testlar nofaol
  const { data: old } = await admin.from('crm_tests').select('code,grades,session').eq('active', true).eq('kind', 'mock').eq('variant', d.v).neq('code', d.code);
  const off = ((old || []) as any[]).filter(o => catOfGrades(o.grades) === d.cat && (!o.session || o.session === session)).map(o => o.code);
  if (off.length) await admin.from('crm_tests').update({ active: false }).in('code', off);
  await setSession(chatId, null);
  await notifyAdmin(`📝 Kids Mock testi yuklandi: <b>${esc(title)}</b>\n${d.n} savol · 📎 ${(d.files || []).length} fayl · ${esc(session)}${off.length ? `\n⏸ Eski test nofaol: ${off.map(esc).join(', ')}` : ''}\n👤 ${esc(t.mgr || t.full_name)}`);
  return ktCard(chatId, t, d.code, msgId, `✅ Saqlandi va faollashtirildi. Endi bot va ilova shu kalit bilan tekshiradi.${off.length ? `\n⏸ Eski test nofaol qilindi: ${off.map(esc).join(', ')}` : ''}`);
}
async function ktCard(chatId: number, t: Teacher, code: string, msgId?: number, note = '') {
  const { data: x } = await admin.from('crm_tests').select(KT_TEST_COLS).eq('code', code).maybeSingle();
  if (!x) return ktList(chatId, t, msgId);
  const files = (x.files || []) as any[];
  const kb: any[] = [];
  if (files.length) kb.push([ib(`📎 Fayllarni olish (${files.length})`, `ttf:${code}`)]);
  kb.push([ib('🔑 Kalitni almashtirish', `ttk:${code}`), ib('📎 Fayl qo‘shish', `ttp:${code}`)]);
  if (x.active) kb.push([ib('⏸ Nofaol qilish', `ttx:${code}`)]);
  kb.push([ib('⬅️ Testlar', 'tt')]);
  await sendOrEdit(chatId, msgId,
    `${note ? note + '\n\n' : ''}📝 <b>${esc(x.title)}</b>\n🔖 <code>${esc(code)}</code> · ${x.active ? '🟢 faol' : '⏸ nofaol'} · ${esc(x.session || 'har qanday sessiya')}\n` +
    `🎓 ${KM_TEST_CATS[catOfGrades(x.grades)].label} · ${esc(ktVarLabel(x.variant || ''))}\n❓ ${x.num_questions} savol${x.q1_count ? ` (1–${x.q1_count} × ${x.w1}, ${x.q1_count + 1}–${x.num_questions} × ${x.w2})` : ''} · 📎 ${files.length} fayl\n` +
    `<pre>${esc(keyPreview(String(x.answer_key || '')))}</pre>`, { inline_keyboard: kb });
}
async function ktSendFiles(chatId: number, code: string) {
  const { data: x } = await admin.from('crm_tests').select('files,title').eq('code', code).maybeSingle();
  for (const f of ((x?.files || []) as any[]).slice(0, 10)) {
    let r = f.tg ? await tg(await token(), 'sendDocument', { chat_id: chatId, document: f.tg, caption: `📎 ${f.name}` }) : null;
    if (!r?.ok) {
      const { data: u } = await admin.storage.from('crm-tests').createSignedUrl(f.path, 600, { download: f.name });
      if (u?.signedUrl) r = await tg(await token(), 'sendDocument', { chat_id: chatId, document: u.signedUrl, caption: `📎 ${f.name}` });
      if (!r?.ok) await send(chatId, `⚠️ ${esc(f.name)} yuborilmadi.`);
    }
  }
}
async function ktCallback(chatId: number, t: Teacher, data: string, mid?: number) {
  const [k, a, b, c] = data.split(':');
  const code = data.slice(k.length + 1);
  if (k === 'tt' && !a) { await setSession(chatId, null); return ktList(chatId, t, mid); }
  if (k === 'tt') return ktCard(chatId, t, code, mid);
  if (k === 'tn') return ktNewCat(chatId, mid);
  if (k === 'tnc') return ktNewVariant(chatId, a, mid);
  if (k === 'tnv') return ktNewTemplate(chatId, a, Number(b), mid);
  if (k === 'tnt') {
    const v = KT_VARIANTS[Number(b)];
    if (!KM_TEST_CATS[a] || !v) return ktNewCat(chatId, mid);
    const base = { cat: a, v: v[0], code: ktCode(a, v[0]), title: `${KM_TEST_CATS[a].label} · ${v[1]}`, opts: 4, files: [] };
    if (c === 'cus') {
      await setSession(chatId, 'kt_cus', base);
      return sendOrEdit(chatId, mid, '✏️ Savollar sonini yozing: <code>60 30</code> — 60 savol, 1-bo‘lim 30 ta.\nBall bilan: <code>80 40 1.5 1</code>. Bo‘lim bo‘lmasa: <code>50</code>.', { inline_keyboard: [[ib('❌ Bekor', 'tt')]] });
    }
    return ktStartFiles(chatId, { ...base, n: 80, q1: 40, w1: 1.5, w2: 1 }, mid);
  }
  if (k === 'ktn') { const s = await getSession(chatId); if (s.step !== 'kt_pdf' || !s.data.code) return ktList(chatId, t, mid); return ktAskKey(chatId, s.data, mid); }
  if (k === 'kts') return ktSave(chatId, t, mid);
  if (k === 'ttf') return ktSendFiles(chatId, code);
  if (k === 'ttk' || k === 'ttp') {
    const { data: x } = await admin.from('crm_tests').select('code,title,num_questions,num_options,files').eq('code', code).maybeSingle();
    if (!x) return ktList(chatId, t, mid);
    const d = { edit: true, code, title: x.title, n: x.num_questions, opts: x.num_options, files: [] };
    return k === 'ttk' ? ktAskKey(chatId, d, mid) : ktStartFiles(chatId, d, mid);
  }
  if (k === 'ttx') return sendOrEdit(chatId, mid, `⏸ <code>${esc(code)}</code> testi nofaol qilinsinmi?\nBot va ilova bu kalit bilan tekshirmay qo‘yadi (natijalar saqlanib qoladi).`, { inline_keyboard: [[ib('✅ Ha', `ttxy:${code}`), ib('⬅️ Yo‘q', `tt:${code}`)]] });
  if (k === 'ttxy') {
    await admin.from('crm_tests').update({ active: false }).eq('code', code);
    await notifyAdmin(`⏸ Kids Mock testi nofaol qilindi: <b>${esc(code)}</b> · ${esc(t.mgr || t.full_name)}`);
    return ktCard(chatId, t, code, mid, '⏸ Nofaol qilindi.');
  }
}

// ---------------------------------------------------------
// 📱 Kids Mock: ota-onalarga SMS (Edutizim orqali) — imtihon sanasi, vaqti, xonasi + shaxsiy bot havolasi (ota-ona paneli)
// ---------------------------------------------------------
const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const UZ_DAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const uzDate = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); return isNaN(+d) ? iso : `${d.getUTCDate()}-${UZ_MONTHS[d.getUTCMonth()]} (${UZ_DAYS[d.getUTCDay()]})`; };
// Ota-ona havolasi: t.me/<bot>?start=k<id>_<imzo> — imzo (HMAC) boshqa arizani taxmin qilib ochishga yo'l qo'ymaydi
async function kmSig(id: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode((await getSecret('cron_secret')) || 'km'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`km:${id}`)));
  return [...mac.slice(0, 4)].map(b => b.toString(16).padStart(2, '0')).join('');
}
let botUser: string | null = null;
async function botUsername() {
  if (botUser) return botUser;
  const r = await tg(await token(), 'getMe', {});
  botUser = r?.result?.username || null;
  return botUser;
}
async function kmParentLink(id: number) {
  const u = await botUsername();
  return u ? `https://t.me/${u}?start=k${id}_${await kmSig(id)}` : '';
}
const smsName = (s: string) => String(s || '').replace(/\([^)]*\)/g, '').replace(/[‘’ʻʼ`´]/g, "'").replace(/\s+/g, ' ').trim();
// Edutizim 160 belgidan uzun SMS'ni rad etadi ("403 NotEnoughPermission") — matn 160 ga sig'adigan birinchi variant tanlanadi
const KM_SMS_MAX = 160;
const uzDay = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); return isNaN(+d) ? iso : `${d.getUTCDate()}-${UZ_MONTHS[d.getUTCMonth()]}`; };
async function kmSmsText(r: any, sch: any) {
  const full = await kmParentLink(r.id), short = full.replace(/^https:\/\//, '');
  const name = smsName(r.full_name), first = name.split(' ')[0];
  const when = `${sch?.date ? uzDay(sch.date) : r.session} soat ${sch?.time || '09:00'}`;
  const place = sch?.place ? `, ${smsName(sch.place)}` : '';
  const room = smsName(r.room || '');
  const v = (pre: string, nm: string, pl: string, link: string) => `${pre}${nm}: ${when}, ${room}${pl}. Panel: ${link}`;
  const opts = [
    v('Registan LC Kids Mock. ', name, place, full), v('Registan LC Kids Mock. ', name, place, short),
    v('Kids Mock. ', name, place, short), v('Kids Mock. ', first, place, short), v('Kids Mock. ', first, '', short),
  ];
  return opts.find(x => x.length <= KM_SMS_MAX) || opts[opts.length - 1];
}
// SMS oluvchilar: CRM'ga tushgan (daraja belgilangan), bekor qilinmagan, Edutizim o'quvchisi
async function kmSmsList(session: string) {
  const { data } = await admin.from('crm_mock_registrations').select('id,full_name,room,session,edu_student_id,sms_at,sms_err,chat_id,confirm')
    .eq('session', session).not('status', 'in', '("Bekor","Daraja kutilmoqda")').order('id');
  const regs = ((data || []) as any[]).filter(r => !kmDeclined(r));
  const ids = regs.map(r => r.edu_student_id).filter(Boolean);
  const par = new Map<string, boolean>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data: st } = await admin.from('crm_edu_students').select('id,m:data->parent->>motherPhoneNumber,f:data->parent->>fatherPhoneNumber').in('id', ids.slice(i, i + 150));
    ((st || []) as any[]).forEach(s => par.set(String(s.id), !!(String(s.m || '').replace(/\D/g, '').length >= 9 || String(s.f || '').replace(/\D/g, '').length >= 9)));
  }
  return regs.map(r => ({ ...r, hasParent: par.get(String(r.edu_student_id)) ?? false }));
}
async function kmSmsScreen(chatId: number, t: Teacher, msgId?: number) {
  const session = await teacherSession(t);
  const sch = (await getSetting<Record<string, any>>('mockSchedule', {}))?.[session] || {};
  const list = await kmSmsList(session);
  const can = list.filter(r => r.edu_student_id);
  const todo = can.filter(r => !r.sms_at);
  const sample = can[0] ? await kmSmsText(can[0], sch) : '';
  const kb: any[] = [];
  if (todo.length && sch.date) kb.push([ib(`📤 Yuborish: ${todo.length} ta (hali yuborilmaganlar)`, 'tsmy:new')]);
  if (can.length > todo.length && sch.date) kb.push([ib(`🔁 Hammasiga qayta (${can.length} ta)`, 'tsmy:all')]);
  kb.push([ib(`📍 Manzil${sch.place ? ' (o‘zgartirish)' : 'ni kiritish'}`, 'tsp')]);
  const { count: pendN } = await admin.from('crm_mock_registrations').select('id', { count: 'exact', head: true }).eq('session', session).eq('status', KM_PENDING);
  if (pendN) kb.push([ib(`⏳ Daraja kutilmoqda: ${pendN} ta (SMS ketmaydi)`, 'trp:0')]);
  kb.push([ib('📋 Xonalar', 'trl'), ib('⬅️ Panel', 'tmg')]);
  await sendOrEdit(chatId, msgId,
    `📱 <b>Ota-onalarga SMS</b> · ${esc(session)}\n` +
    `📅 ${sch.date ? esc(uzDate(sch.date)) : '⚠️ sana kiritilmagan (CRM → Bot arizalari → Imtihon sanasi)'} · ⏰ ${esc(sch.time || '09:00')}\n📍 ${sch.place ? esc(sch.place) : '⚠️ manzil kiritilmagan'}\n\n` +
    `👥 CRM’dagi o‘quvchilar: <b>${list.length}</b> · Edutizim orqali: <b>${can.length}</b>\n` +
    `👨‍👩‍👧 ota-ona raqamiga: ${can.filter(r => r.hasParent).length} · 📱 ota-ona raqami yo‘q → o‘quvchining o‘ziga: ${can.filter(r => !r.hasParent).length}\n` +
    `✅ Yuborilgan: ${can.length - todo.length}${can.some(r => r.sms_err) ? ` · ⚠️ xato: ${can.filter(r => r.sms_err).length}` : ''}\n\n` +
    (sample ? `Namuna (har bolaga o‘z ismi, xonasi va shaxsiy havolasi) · ${sample.length} belgi, 1 SMS:\n<code>${esc(sample)}</code>\n\nHavola — ota-ona paneli: bosganda bot arizani ota-onaga bog‘laydi, sana/vaqt/xonani ko‘rsatadi; keyin eslatma, xona o‘zgarishi va natija botga keladi.` : 'Yuboriladigan o‘quvchi yo‘q.'),
    { inline_keyboard: kb });
}
async function kmSmsConfirm(chatId: number, t: Teacher, mode: string, msgId?: number) {
  const session = await teacherSession(t);
  const list = (await kmSmsList(session)).filter(r => r.edu_student_id && (mode === 'all' || !r.sms_at));
  if (!list.length) return kmSmsScreen(chatId, t, msgId);
  await sendOrEdit(chatId, msgId, `📤 <b>${list.length} ta</b> SMS Edutizim orqali yuborilsinmi?\nOta-ona raqami bo‘lmaganlarga — o‘quvchining o‘ziga. Bu ommaviy yuborish, qaytarib bo‘lmaydi.`,
    { inline_keyboard: [[ib(`✅ Ha, ${list.length} ta yuborish`, `tsmgo:${mode}`)], [ib('⬅️ Yo‘q', 'tsm')]] });
}
const smsBusy = new Set<number>();
async function kmSmsSend(chatId: number, t: Teacher, mode: string, msgId?: number) {
  if (smsBusy.has(chatId)) return;
  smsBusy.add(chatId);
  try {
    const session = await teacherSession(t);
    const sch = (await getSetting<Record<string, any>>('mockSchedule', {}))?.[session] || {};
    if (!sch.date) return kmSmsScreen(chatId, t, msgId);
    const list = (await kmSmsList(session)).filter(r => r.edu_student_id && (mode === 'all' || !r.sms_at));
    if (!list.length) return kmSmsScreen(chatId, t, msgId);
    await sendOrEdit(chatId, msgId, `⏳ ${list.length} ta SMS yuborilmoqda…`, { inline_keyboard: [] });
    const meta = await edu('smsMeta');
    const integ = (meta?.integrations || [])[0]?.id;
    if (!integ) return sendOrEdit(chatId, msgId, `⚠️ Edutizim’da faol SMS integratsiyasi topilmadi${meta?.error ? `: ${esc(meta.error)}` : ''}.`, { inline_keyboard: [[ib('⬅️ SMS', 'tsm')]] });
    const messages = await Promise.all(list.map(async r => ({ studentId: r.edu_student_id, content: await kmSmsText(r, sch), to: r.hasParent ? 'parent' : 'student' })));
    const res = await edu('sendSms', { messages, integrationId: integ, fallbackStudent: true, by: `Kids Mock SMS · ${t.mgr || t.full_name}` });
    const okSet = new Set<string>((res?.okIds || []).map(String));
    const fail: Record<string, string> = res?.failIds || {};
    const now = new Date().toISOString();
    const okRegs = list.filter(r => okSet.has(String(r.edu_student_id))).map(r => r.id);
    if (okRegs.length) await admin.from('crm_mock_registrations').update({ sms_at: now, sms_err: null }).in('id', okRegs);
    for (const r of list.filter(r => !okSet.has(String(r.edu_student_id)))) await admin.from('crm_mock_registrations').update({ sms_err: String(fail[String(r.edu_student_id)] || res?.error || 'xato').slice(0, 200) }).eq('id', r.id);
    const failed = list.length - okRegs.length;
    await notifyAdmin(`📱 Kids Mock SMS (${esc(session)}): ${okRegs.length} ta yuborildi${res?.toStudent ? ` (${res.toStudent} tasi o‘quvchiga)` : ''}${failed ? `, ⚠️ ${failed} xato` : ''} · ${esc(t.mgr || t.full_name)}`);
    await sendOrEdit(chatId, msgId, `${okRegs.length ? '✅' : '⚠️'} Yuborildi: <b>${okRegs.length}</b>${failed ? ` · ⚠️ xato: ${failed}${(res?.errors || [])[0] ? `\n<code>${esc(res.errors[0])}</code>` : ''}` : ''}`,
      { inline_keyboard: [[ib('📱 SMS bo‘limi', 'tsm'), ib('⬅️ Panel', 'tmg')]] });
  } finally { smsBusy.delete(chatId); }
}
// Ota-ona havolani bosdi: arizani shu chatga bog'lash + panel (sana, vaqt, xona, tasdiq, ilova)
async function kmParentStart(chatId: number, id: number, sig: string, from: any) {
  if (sig !== await kmSig(id)) return void send(chatId, '⚠️ Havola noto‘g‘ri yoki eskirgan.', { reply_markup: MENU });
  const { data: r } = await admin.from('crm_mock_registrations').select('id,full_name,grade,session,room,status,chat_id,subject1,level,subject2,level2,confirm').eq('id', id).maybeSingle();
  if (!r || r.status === 'Bekor') return void send(chatId, 'Ariza topilmadi yoki bekor qilingan. Savollar bo‘lsa: /aloqa', { reply_markup: MENU });
  if (!r.chat_id) await admin.from('crm_mock_registrations').update({ chat_id: chatId, tg_username: from?.username || null }).eq('id', id).is('chat_id', null);
  return kmParentPanel(chatId, id);
}
async function kmParentPanel(chatId: number, id: number, extra = '') {
  const { data: r } = await admin.from('crm_mock_registrations').select('id,full_name,grade,session,room,status,subject1,level,subject2,level2,confirm').eq('id', id).maybeSingle();
  if (!r) return;
  const sch = (await getSetting<Record<string, any>>('mockSchedule', {}))?.[r.session] || {};
  const app = await miniAppUrl();
  const kb: any[] = [];
  if (!r.confirm && r.status !== 'Bekor') kb.push([ib('✅ Boraman', `att:y:${r.id}`), ib('❌ Bora olmayman', `att:n:${r.id}`)]);
  if (app) kb.push([{ text: '📱 Ilova: natija va javoblar', web_app: { url: app } }]);
  kb.push([ib('📋 Mening arizalarim', 'go:mine'), ib('👨‍👩‍👧 Barcha farzandlarim', 'pr:home')]);
  await send(chatId,
    `👨‍👩‍👧 <b>Ota-ona paneli</b> · Kids Mock\n\n👤 <b>${esc(r.full_name)}</b> · ${esc(r.grade || '')}\n` +
    `📅 ${sch.date ? esc(uzDate(sch.date)) : esc(r.session)} · ⏰ <b>${esc(sch.time || '09:00')}</b>\n🚪 Xona: <b>${esc(r.room)}</b>${sch.place ? `\n📍 ${esc(sch.place)}` : ''}\n` +
    `📚 ${esc(r.subject1 || 'Matematika')} (${esc(r.level || '—')}) + ${esc(r.subject2 || 'Ingliz tili')} (${esc(r.level2 || '—')})\n🔖 KM-${r.id}${r.status === 'Bekor' ? '\n⚠️ Ariza bekor qilingan' : ''}${r.confirm ? `\nSiz: <b>${r.confirm === 'Boraman' ? '✅ Boraman' : '❌ Bora olmayman'}</b>` : ''}${extra}\n\n` +
    `Imtihondan oldin eslatma, xona o‘zgarsa xabar va natija shu botga keladi.`, { reply_markup: { inline_keyboard: kb } });
}

// ---------------------------------------------------------
// 👨‍👩‍👧 Ota-ona roli: o'z raqamini ulashadi → Edutizim'dagi farzandlari (guruh, jadval, Kids Mock, natijalar).
// Oldingi arizalar/varaqlar (shu chat) saqlanadi va panelda ko'rinadi.
// ---------------------------------------------------------
type BotParent = { tg_id: number; chat_id: number; phone: string | null; phone_digits: string | null; student_ids: string[] | null; full_name: string | null };
const WD = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh']; // Edutizim: 1 = Yakshanba … 7 = Shanba
async function getParent(tgId?: number) {
  if (!tgId) return null;
  const { data } = await admin.from('crm_bot_parents').select('tg_id,chat_id,phone,phone_digits,student_ids,full_name').eq('tg_id', tgId).maybeSingle();
  return (data as BotParent | null) || null;
}
// Farzandlar: raqam bo'yicha topilganlar + shu chatga bog'langan arizalardagi Edutizim o'quvchilari
async function parentKids(chatId: number, p: BotParent | null) {
  const { data } = await admin.from('crm_mock_registrations').select('id,full_name,grade,session,room,status,confirm,edu_student_id,chat_id,created_at')
    .eq('chat_id', chatId).order('created_at', { ascending: false }).limit(50);
  const regs = (data || []) as any[];
  const ids = new Set((p?.student_ids || []).map(String));
  regs.forEach(r => { if (r.edu_student_id) ids.add(String(r.edu_student_id)); });
  return { ids: [...ids], regs };
}
async function parentAsk(chatId: number, again = false) {
  await setSession(chatId, 'parent_phone', {});
  await send(chatId,
    `👨‍👩‍👧 <b>Ota-ona bo‘limi</b>\n\n${again ? 'Raqamni yangilash uchun' : 'Farzandingizning guruhi, dars jadvali, Kids Mock va imtihon natijalarini ko‘rish uchun'} ` +
    'pastdagi <b>📱 Raqamni yuborish</b> tugmasini bosing.\nRaqam Edutizim’dagi ota-ona yoki o‘quvchi raqami bilan solishtiriladi.', {
      reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }], [{ text: BTN_CANCEL }]], resize_keyboard: true, one_time_keyboard: true }
    });
}
async function parentLink(chatId: number, m: any) {
  const c = m.contact;
  if (!c) return void send(chatId, '📱 Iltimos, pastdagi <b>“Raqamni yuborish”</b> tugmasini bosing.');
  if (c.user_id !== m.from?.id) return void send(chatId, '⚠️ Faqat <b>o‘zingizning</b> raqamingizni yuboring (tugma orqali).');
  const digits = String(c.phone_number || '').replace(/\D/g, '').slice(-9);
  if (digits.length !== 9) return void send(chatId, '⚠️ Raqam noto‘g‘ri. Qayta yuboring.');
  await setSession(chatId, null);
  const { data } = await admin.rpc('crm_edu_by_phone', { p_digits: digits });
  const found = [...new Set(((data as any[]) || []).map(s => String(s.id)))];
  // Topilgan farzandlarning hali hech kimga bog'lanmagan arizalari shu chatga (boshqa ota-onaniki o'zgarmaydi)
  const bind = { chat_id: chatId, tg_username: m.from?.username || null };
  if (found.length) await admin.from('crm_mock_registrations').update(bind).in('edu_student_id', found).is('chat_id', null).neq('status', 'Bekor');
  await admin.from('crm_mock_registrations').update(bind).eq('phone', '+998' + digits).is('chat_id', null).neq('status', 'Bekor');
  const old = await getParent(m.from.id);
  const { ids, regs } = await parentKids(chatId, { ...(old || {} as BotParent), student_ids: found });
  if (!ids.length && !regs.length) {
    await notifyAdmin(`👨‍👩‍👧 Ota-ona bo‘limi: +998${digits} (${esc(m.from?.first_name || '')}) — Edutizim’da farzand topilmadi.`);
    return void send(chatId, `😕 <b>+998${digits}</b> raqami Edutizim’da ota-ona yoki o‘quvchi raqami sifatida topilmadi.\nMarkaz administratoriga raqamingizni yangilashni so‘rang: /aloqa`, { reply_markup: MENU });
  }
  await admin.from('crm_bot_parents').upsert({
    tg_id: m.from.id, chat_id: chatId, phone: '+998' + digits, phone_digits: digits, student_ids: ids,
    full_name: [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' ').slice(0, 80) || null, updated_at: new Date().toISOString()
  }, { onConflict: 'tg_id' });
  await send(chatId, `✅ Raqam ulandi: <b>+998${digits}</b>`, { reply_markup: MENU });
  return parentHome(chatId, m.from);
}
async function parentHome(chatId: number, from: any, msgId?: number) {
  const p = await getParent(from?.id);
  const { ids, regs } = await parentKids(chatId, p);
  if (!p && !regs.length) return parentAsk(chatId);
  const [{ data: st }, { data: km }] = await Promise.all([
    ids.length ? admin.from('crm_edu_students').select('id,full_name,data').in('id', ids) : Promise.resolve({ data: [] as any[] }),
    ids.length ? admin.from('crm_mock_registrations').select('id,full_name,session,room,status,confirm,edu_student_id,created_at').in('edu_student_id', ids).order('created_at', { ascending: false }) : Promise.resolve({ data: [] as any[] })
  ]);
  const stu = new Map(((st || []) as any[]).map(s => [String(s.id), s]));
  const kmOf = (sid: string) => ((km || []) as any[]).find(r => String(r.edu_student_id) === sid && r.status !== 'Bekor');
  const lines: string[] = [], kb: any[] = [];
  ids.forEach((sid, i) => {
    const s = stu.get(sid);
    const name = s?.full_name || regs.find(r => String(r.edu_student_id) === sid)?.full_name || 'O‘quvchi';
    const gs = (Array.isArray(s?.data?.groupsList) ? s.data.groupsList : []).filter((g: any) => g?.state === 'active');
    const r = kmOf(sid);
    const kmLine = r ? `🧒 Kids Mock: 🚪 ${esc(r.room || '—')} · ${r.confirm === 'Boraman' ? '✅ keladi' : kmDeclined(r) ? '❌ kela olmaydi' : '❔ tasdiqlanmagan'}` : '🧒 Kids Mock: ariza yo‘q';
    lines.push(`${i + 1}. <b>${esc(name)}</b>\n   📚 Faol guruhlar: ${gs.length}\n   ${kmLine}`);
    kb.push([ib(`📚 ${shortName(name, 20)}`, `pr:g:${sid}`), ib('🧒 Kids Mock', `pr:k:${sid}`)]);
    if (isGlobus(s)) kb.push([ib('📅 Davomat', `pr:a:${sid}`), ib('💰 To‘lov', `pr:p:${sid}`)], [ib('📚 Uy vazifasi', `pr:h:${sid}`), ib('✍️ Ustozga', `pr:q:${sid}`)]);
  });
  // Edutizim'ga bog'lanmagan (ism bo'yicha) arizalar — oldingi so'rovlar ham ko'rinadi
  const loose = regs.filter(r => !r.edu_student_id && r.status !== 'Bekor');
  if (loose.length) {
    lines.push('🧒 <b>Boshqa Kids Mock arizalari:</b>\n' + loose.map(r => `• KM-${r.id} — ${esc(r.full_name)} · 🚪 ${esc(r.room || '—')}`).join('\n'));
    loose.slice(0, 6).forEach(r => kb.push([ib(`🧒 ${shortName(r.full_name, 22)} · KM-${r.id}`, `pr:m:${r.id}`)]));
  }
  kb.push([ib('🏆 Imtihon natijalari', 'pr:r'), ib('📋 Oldingi arizalar', 'go:mine')]);
  kb.push([ib(p ? '🔄 Raqamni yangilash' : '📱 Raqamni ulash (barcha farzandlar)', 'pr:link')]);
  await sendOrEdit(chatId, msgId,
    `👨‍👩‍👧 <b>Ota-ona paneli</b>${p?.phone ? ` · ${esc(p.phone)}` : ''}\n\n${lines.join('\n\n') || 'Farzand topilmadi.'}\n\nFarzandni tanlang 👇`, { inline_keyboard: kb });
}
async function parentOwns(chatId: number, from: any, sid: string) {
  const { ids } = await parentKids(chatId, await getParent(from?.id));
  return ids.includes(sid);
}
const backHome = [ib('⬅️ Farzandlarim', 'pr:home')];
async function parentGroups(chatId: number, from: any, sid: string, msgId?: number) {
  if (!await parentOwns(chatId, from, sid)) return void send(chatId, '⛔ Bu o‘quvchi sizning raqamingizga bog‘lanmagan.', { reply_markup: MENU });
  const { data: s } = await admin.from('crm_edu_students').select('id,full_name,data').eq('id', sid).maybeSingle();
  const gl = (Array.isArray((s as any)?.data?.groupsList) ? (s as any).data.groupsList : []).filter((g: any) => g?.state === 'active' && g._id);
  const gids = gl.map((g: any) => String(g._id));
  const { data: gd } = gids.length ? await admin.from('crm_edu_groups').select('id,name,data').in('id', gids) : { data: [] as any[] };
  const gm = new Map(((gd || []) as any[]).map(g => [String(g.id), g]));
  const out = gl.map((g0: any, i: number) => {
    const g = gm.get(String(g0._id)), d = g?.data || {};
    const days = (Array.isArray(d.courseDay?.days) ? d.courseDay.days : []).map((n: number) => WD[(Number(n) - 1 + 7) % 7]).filter(Boolean);
    const sh = d.courseShift || {};
    const teacher = [d.teacher?.firstName, d.teacher?.lastName].filter(Boolean).join(' ');
    return `${i + 1}. <b>${esc(g?.name || g0.name || 'Guruh')}</b>` +
      (d.course?.name ? `\n   📖 ${esc(d.course.name)}` : '') +
      (teacher ? `\n   👩‍🏫 ${esc(teacher)}` : '') +
      (days.length || sh.startHour ? `\n   📅 ${days.join(', ') || '—'}${d.courseDay?.title ? ` (${esc(d.courseDay.title)})` : ''}${sh.startHour ? ` · ⏰ ${esc(sh.startHour)}–${esc(sh.endHour || '')}` : ''}` : '') +
      (d.room?.name ? `\n   🚪 ${esc(d.room.name)}` : '');
  });
  await sendOrEdit(chatId, msgId,
    `📚 <b>${esc((s as any)?.full_name || 'O‘quvchi')}</b> — guruh va dars jadvali\n\n${out.join('\n\n') || 'Faol guruh topilmadi.'}`,
    { inline_keyboard: [[ib('🧒 Kids Mock', `pr:k:${sid}`)], backHome] });
}
async function parentMock(chatId: number, from: any, sid: string) {
  if (!await parentOwns(chatId, from, sid)) return void send(chatId, '⛔ Bu o‘quvchi sizning raqamingizga bog‘lanmagan.', { reply_markup: MENU });
  const { data } = await admin.from('crm_mock_registrations').select('id,chat_id,status,created_at').eq('edu_student_id', sid).order('created_at', { ascending: false }).limit(5);
  const regs = ((data || []) as any[]);
  if (!regs.length) return void send(chatId, '🧒 Bu farzand uchun Kids Mock arizasi hali yo‘q. Ro‘yxatga olishni Kids ustozi qiladi.', { reply_markup: { inline_keyboard: [backHome] } });
  for (const r of regs) {
    if (!r.chat_id && r.status !== 'Bekor') await admin.from('crm_mock_registrations').update({ chat_id: chatId, tg_username: from?.username || null }).eq('id', r.id).is('chat_id', null);
    await kmParentPanel(chatId, r.id, await kmScoreLine(r.id));
  }
}
async function kmScoreLine(regId: number) {
  const { data } = await admin.from('crm_mock_students').select('id,data').eq('data->>regId', String(regId)).limit(1);
  const d = ((data || []) as any[])[0]?.data;
  if (!d || !(Number(d.score) || Number(d.q1) || Number(d.q2))) return '';
  return `\n📊 Natija: ${esc(d.subject1 || 'Matematika')} <b>${Number(d.q1) || 0}</b> · ${esc(d.subject2 || 'Ingliz tili')} <b>${Number(d.q2) || 0}</b> · Jami <b>${Number(d.score) || 0}</b>`;
}
async function parentResults(chatId: number, from: any) {
  const p = await getParent(from?.id);
  const [rows, { data: subs }] = await Promise.all([
    p?.phone_digits ? lookup(p.phone_digits) : Promise.resolve([] as Lookup[]),
    admin.from('crm_omr_submissions').select('student_name,test_code,correct,score,created_at').eq('chat_id', chatId).order('created_at', { ascending: false }).limit(10)
  ]);
  const d = (t: string) => new Date(t).toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' });
  const parts: string[] = [];
  if (rows.length) parts.push(`🏆 <b>Imtihon natijalari</b> (${rows.length}):\n\n${rows.map(resultLine).join('\n\n')}` + (rows.some(r => r.rank <= 3) ? '\n\n🏅 Yutuqli kartani olish: /karta' : ''));
  if (subs?.length) parts.push('📝 <b>Tekshirilgan varaqlar:</b>\n' + (subs as any[]).map(r => `• ${d(r.created_at)} — ${esc(r.student_name)} · ${esc(r.test_code)} · ${r.correct} ta to‘g‘ri · <b>${r.score}</b> ball`).join('\n'));
  if (!parts.length) parts.push(p ? '🏆 Hozircha natija yo‘q. Natijalar e’lon qilinganda shu yerda ko‘rinadi.' : '🏆 Natijalarni ko‘rish uchun raqamingizni ulang.');
  await send(chatId, parts.join('\n\n'), { reply_markup: { inline_keyboard: [p ? backHome : [ib('📱 Raqamni ulash', 'pr:link')]] } });
}
// ---------------------------------------------------------
// 👨‍👩‍👧 Globus o'quvchilari: 📅 davomat, 💰 to'lov holati, ✍️ ustozga savol (javob Markaz botidagi ustozdan keladi)
// ---------------------------------------------------------
const GLOBUS_BR = '668bda61c41ca0f9aa5e4b72';
const isGlobus = (s: any) => String(s?.data?._branch?.id || '') === GLOBUS_BR;
const tzDay = (ms: number) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
const ddmm = (ymd: string) => `${String(ymd).slice(8, 10)}.${String(ymd).slice(5, 7)}`;
const dmyHm = (iso: string) => { const d = new Date(Date.parse(iso) + 5 * 3600e3).toISOString(); return `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)} ${d.slice(11, 16)}`; };
async function parentStu(chatId: number, from: any, sid: string) {
  if (!await parentOwns(chatId, from, sid)) { await send(chatId, '⛔ Bu o‘quvchi sizning raqamingizga bog‘lanmagan.', { reply_markup: MENU }); return null; }
  const { data: s } = await admin.from('crm_edu_students').select('id,full_name,data').eq('id', sid).maybeSingle();
  if (!s || !isGlobus(s)) { await send(chatId, 'ℹ️ Bu bo‘lim hozircha faqat Globus filiali o‘quvchilari uchun.', { reply_markup: { inline_keyboard: [backHome] } }); return null; }
  return s as any;
}
async function parentAtt(chatId: number, from: any, sid: string) {
  const s = await parentStu(chatId, from, sid);
  if (!s) return;
  const { data } = await admin.from('crm_att_log').select('day,state,group_name').eq('student_id', sid).gte('day', tzDay(Date.now() - 30 * 86400e3)).order('day', { ascending: false }).limit(200);
  const L = (data || []) as any[];
  const by = new Map<string, any[]>();
  L.forEach(r => { const k = r.group_name || 'Guruh'; (by.get(k) || by.set(k, []).get(k)!).push(r); });
  const ic = (st: string) => (st === 'attended' ? '✅' : st === 'reasonable' ? '🟡' : '❌');
  const blocks = [...by.entries()].map(([g, rs]) => {
    const att = rs.filter(r => r.state === 'attended').length;
    return `📚 <b>${esc(g)}</b> — ${att}/${rs.length} dars (${Math.round(att * 100 / rs.length)}%)\n` + rs.slice(0, 14).map(r => `${ic(r.state)}${ddmm(r.day)}`).join('  ');
  });
  const miss = L.filter(r => r.state === 'unreasonable').length;
  await send(chatId, `📅 <b>${esc(s.full_name)}</b> — oxirgi 30 kun davomati\n\n${blocks.join('\n\n') || 'Hozircha belgilar yo‘q.'}\n\n✅ keldi · 🟡 sababli · ❌ sababsiz` +
    (miss >= 2 ? `\n\n⚠️ ${miss} ta dars sababsiz qoldirilgan — ustoz bilan gaplashib oling.` : ''),
    { reply_markup: { inline_keyboard: [[ib('✍️ Ustozga yozish', `pr:q:${sid}`), ib('💰 To‘lov', `pr:p:${sid}`)], backHome] } });
}
async function parentPay(chatId: number, from: any, sid: string) {
  const s = await parentStu(chatId, from, sid);
  if (!s) return;
  const { data: m } = await admin.from('crm_edu_must').select('left_sum,lessons,balance,must_pay,at').eq('student_id', sid).maybeSingle();
  const bal = Math.round(Number(m?.balance ?? s.data?.balance) || 0);
  const L = [`💰 <b>${esc(s.full_name)}</b> — to‘lov holati`, '', `💳 Balans: <b>${bal < 0 ? '−' + money(-bal) : money(bal)}</b>`];
  if (m) {
    L.push(`📚 Bu oy qolgan darslar: ${Number(m.lessons) || 0} ta (${money(Math.round(Number(m.left_sum) || 0))})`);
    L.push(Number(m.must_pay) > 0 ? `⚠️ To‘lanishi kerak: <b>${money(Math.round(Number(m.must_pay)))}</b>` : '✅ Bu oy uchun qarz yo‘q');
  } else L.push(bal < 0 ? `⚠️ Qarz: <b>${money(-bal)}</b>` : '✅ Qarz yo‘q');
  if (s.data?.lastPaidAt) L.push(`🕓 Oxirgi to‘lov: ${dmyHm(String(s.data.lastPaidAt)).slice(0, 10)}`);
  L.push('', `<i>Ma’lumot Edutizim’dan${m?.at ? ` (yangilangan: ${dmyHm(String(m.at))})` : ''}. To‘lovni markaz kassasida qilasiz. Savol bo‘lsa — /aloqa</i>`);
  await send(chatId, L.join('\n'), { reply_markup: { inline_keyboard: [[ib('📅 Davomat', `pr:a:${sid}`), ib('✍️ Ustozga yozish', `pr:q:${sid}`)], backHome] } });
}
async function parentQStart(chatId: number, from: any, sid: string, gid?: string) {
  const s = await parentStu(chatId, from, sid);
  if (!s) return;
  const { count } = await admin.from('crm_parent_q').select('id', { count: 'exact', head: true }).eq('parent_tg', from?.id).gte('created_at', new Date(Date.now() - 86400e3).toISOString());
  if ((count || 0) >= 5) return void send(chatId, '⏳ Bir kunda 5 tagacha savol yuborish mumkin. Ertaga yozing yoki administrator bilan bog‘laning: /aloqa', { reply_markup: { inline_keyboard: [backHome] } });
  const gl = (Array.isArray(s.data?.groupsList) ? s.data.groupsList : []).filter((g: any) => g?.state === 'active' && g._id);
  if (!gl.length) return void send(chatId, 'Faol guruh topilmadi. Administratorga yozing: /aloqa', { reply_markup: { inline_keyboard: [backHome] } });
  if (!gid && gl.length > 1) return void send(chatId, `✍️ <b>${esc(s.full_name)}</b> — qaysi guruh ustoziga yozasiz?`, { reply_markup: { inline_keyboard: [...gl.slice(0, 8).map((g: any) => [ib(`📚 ${shortName(g.name || 'Guruh', 30)}`, `pr:qg:${sid}:${g._id}`)]), backHome] } });
  const g = gid ? gl.find((x: any) => String(x._id) === gid) : gl[0];
  if (!g) return void send(chatId, 'Guruh topilmadi.', { reply_markup: { inline_keyboard: [backHome] } });
  await setSession(chatId, 'pq_text', { sid, gid: String(g._id), gname: String(g.name || '') });
  await send(chatId, `✍️ <b>${esc(s.full_name)}</b> · ${esc(g.name || 'Guruh')}\n\nUstozga savolingizni <b>bitta xabarda</b> yozing (1000 belgigacha).\nTelefon raqamingiz ustozga ko‘rinmaydi.`, { reply_markup: CANCEL_KB });
}
async function parentQSend(chatId: number, m: any, s: Session, raw: string) {
  const text = raw.trim().slice(0, 1000);
  if (text.length < 3) return void send(chatId, '✍️ Savolni to‘liqroq yozing.');
  const sid = String(s.data.sid || ''), gid = String(s.data.gid || '');
  if (!await parentOwns(chatId, m.from, sid)) { await setSession(chatId, null); return void send(chatId, '⛔ Bu o‘quvchi sizning raqamingizga bog‘lanmagan.', { reply_markup: MENU }); }
  await setSession(chatId, null);
  const [{ data: st }, { data: g }] = await Promise.all([
    admin.from('crm_edu_students').select('full_name').eq('id', sid).maybeSingle(),
    admin.from('crm_edu_groups').select('name,data').eq('id', gid).maybeSingle()
  ]);
  const gd: any = (g as any)?.data || {};
  const tId = String(gd.teacherId || gd.teacher?._id || '');
  const { data: tu } = tId ? await admin.from('crm_edu_bot_users').select('tg_id,full_name').eq('employee_id', tId).in('role', ['teacher', 'top', 'senior', 'service']).limit(1) : { data: [] as any[] };
  const t0: any = (tu || [])[0] || null;
  const gname = String(s.data.gname || (g as any)?.name || '');
  const tname = [gd.teacher?.firstName, gd.teacher?.lastName].filter(Boolean).join(' ') || t0?.full_name || null;
  const { data: row, error } = await admin.from('crm_parent_q').insert({
    parent_tg: m.from.id, parent_chat: chatId, student_id: sid, student_name: (st as any)?.full_name || null, group_id: gid, group_name: gname || null,
    teacher_tg: t0?.tg_id || null, teacher_name: tname, text
  }).select('id').single();
  if (error || !row) return void send(chatId, '⚠️ Savol saqlanmadi. Birozdan so‘ng qayta urinib ko‘ring.', { reply_markup: MENU });
  const msg = `👨‍👩‍👧 <b>Ota-ona savoli</b>\n👤 ${esc((st as any)?.full_name || 'O‘quvchi')} · 📚 ${esc(gname || '—')}\n\n${esc(text)}\n\n<i>Javobingiz ota-onaga REGISTAN LC boti orqali boradi. Raqamlar ko‘rinmaydi.</i>`;
  const mk = { inline_keyboard: [[{ text: '✍️ Javob berish', callback_data: `pqa:${row.id}` }]] };
  const eduTok = await getSecret('edu_bot_token');
  let ok = false;
  if (eduTok && t0?.tg_id) {
    const r = await tg(eduTok, 'sendMessage', { chat_id: t0.tg_id, text: msg, parse_mode: 'HTML', reply_markup: mk }).catch(() => null);
    ok = !!r?.ok;
    if (ok) await admin.from('crm_parent_q').update({ teacher_msg_id: r.result?.message_id || null }).eq('id', row.id);
  }
  if (!ok) {
    const er = await eduRecipients();
    for (const id of er?.ids || []) await tg(er!.tok, 'sendMessage', { chat_id: id, text: `${msg}\n\n⚠️ Ustoz Markaz botiga ulanmagan — javobni siz bering yoki ustozga yetkazing.`, parse_mode: 'HTML', reply_markup: mk }).catch(() => null);
  }
  await send(chatId, '✅ Savolingiz ustozga yuborildi. Javob shu yerga keladi.', { reply_markup: MENU });
}
// 📚 Uy vazifasi (Globus): ko'rish, topshirish (rasm/matn/PDF/ovoz), baho
const hwStIc = (x: any) => !x ? '⏳ topshirilmagan' : x.status === 'confirmed' ? `✅ baho: <b>${x.score}/10</b>` : x.status === 'draft' ? '✍️ boshlangan, «✅ Topshirdim» bosilmagan' : '🕓 topshirildi, tekshirilmoqda';
const hwActiveGids = (s: any) => (Array.isArray(s?.data?.groupsList) ? s.data.groupsList : []).filter((g: any) => g?.state === 'active' && g._id).map((g: any) => String(g._id));
async function parentHw(chatId: number, from: any, sid: string) {
  const s = await parentStu(chatId, from, sid);
  if (!s) return;
  const gids = hwActiveGids(s);
  const { data: H } = gids.length ? await admin.from('crm_hw').select('id,group_name,text,due_at,sent_at,files').in('group_id', gids).not('sent_at', 'is', null).order('sent_at', { ascending: false }).limit(8) : { data: [] as any[] };
  const L = (H || []) as any[];
  if (!L.length) return void send(chatId, `📚 <b>${esc(s.full_name || '')}</b>\n\nHozircha botda uy vazifasi berilmagan.`, { reply_markup: { inline_keyboard: [backHome] } });
  const { data: S } = await admin.from('crm_hw_sub').select('hw_id,status,score').eq('student_id', sid).in('hw_id', L.map(h => h.id));
  const sm = new Map(((S || []) as any[]).map(x => [x.hw_id, x]));
  const now = Date.now(), kb: any[][] = [];
  const lines = L.map((h, i) => {
    const x = sm.get(h.id), open = (!x || x.status === 'draft') && now < Date.parse(h.due_at) + 3 * 86400e3;
    if (open && kb.length < 4) kb.push([ib(`📤 Topshirish · ${shortName(h.group_name || '', 14)} ${hwDue(h.due_at).slice(0, 5)}`, `pr:hs:${h.id}:${sid}`)]);
    if (kb.length < 6 && (h.files || []).length) kb.push([ib(`📎 Vazifa fayllari · ${hwDue(h.sent_at).slice(0, 5)}`, `pr:hf:${h.id}:${sid}`)]);
    return `${i + 1}. <b>${esc(h.group_name || '')}</b> · ⏰ ${hwDue(h.due_at)}\n   📝 ${esc(String(h.text || '(fayllarda)').slice(0, 120))}\n   ${hwStIc(x)}`;
  });
  kb.push(backHome);
  await send(chatId, `📚 <b>Uy vazifalari · ${esc(s.full_name || '')}</b>\n\n${lines.join('\n\n')}`, { reply_markup: { inline_keyboard: kb } });
}
async function hwOfStudent(chatId: number, from: any, hwId: number, sid: string) {
  const s = await parentStu(chatId, from, sid);
  if (!s) return null;
  const { data: hw } = await admin.from('crm_hw').select('*').eq('id', hwId).not('sent_at', 'is', null).maybeSingle();
  if (!hw || !hwActiveGids(s).includes(String(hw.group_id))) { await send(chatId, '⚠️ Bu vazifa farzandingiz guruhiga tegishli emas.', { reply_markup: { inline_keyboard: [backHome] } }); return null; }
  return { s, hw };
}
async function hwFilesSend(chatId: number, hw: any) {
  const t = await token();
  for (const f of (hw.pub_files || []) as HwFile[]) { const [method, field] = hwMethod(f); await tg(t, method, { chat_id: chatId, [field]: f.id }).catch(() => null); }
  if (!(hw.pub_files || []).length && (hw.files || []).length) await send(chatId, '📎 Fayllarni ustozdan so‘rang (bot hali nusxa olmagan).');
}
async function hwSubStart(chatId: number, from: any, hwId: number, sid: string) {
  const r = await hwOfStudent(chatId, from, hwId, sid);
  if (!r) return;
  const { s, hw } = r;
  if (Date.now() > Date.parse(hw.due_at) + 3 * 86400e3) return void send(chatId, `⌛ Bu vazifa muddati (${hwDue(hw.due_at)}) o‘tib ketgan.`, { reply_markup: { inline_keyboard: [backHome] } });
  const { data: ex } = await admin.from('crm_hw_sub').select('*').eq('hw_id', hwId).eq('student_id', sid).maybeSingle();
  if (ex && ex.status !== 'draft') return void send(chatId, `✅ <b>${esc(s.full_name || '')}</b> bu vazifani topshirgan.\n${hwStIc(ex)}`, { reply_markup: { inline_keyboard: [[ib('📚 Uy vazifalari', `pr:h:${sid}`)]] } });
  let sub = ex;
  if (!sub) {
    const { data: n, error } = await admin.from('crm_hw_sub').insert({ hw_id: hwId, student_id: sid, student_name: s.full_name || null, by_tg: from?.id, by_chat: chatId }).select('*').single();
    if (error) { const { data: again } = await admin.from('crm_hw_sub').select('*').eq('hw_id', hwId).eq('student_id', sid).maybeSingle(); sub = again; } else sub = n;
  }
  if (!sub || sub.status !== 'draft') return void send(chatId, '⚠️ Qayta urinib ko‘ring.');
  await setSession(chatId, 'hw_sub', { sub: sub.id, sid });
  await send(chatId, `📤 <b>Topshirish</b> · ${esc(hw.group_name || '')}\n👤 ${esc(s.full_name || '')}\n📝 ${esc(String(hw.text || '(vazifa fayllarda)').slice(0, 400))}\n⏰ Muddat: ${hwDue(hw.due_at)}\n\n` +
    `Javobni yuboring: <b>daftar rasmi</b> (bir nechta bo‘lishi mumkin), <b>matn</b>, <b>PDF</b> yoki <b>ovozli xabar</b>.\nHammasini yuborgach «✅ Topshirdim» ni bosing.` +
    `${(sub.files || []).length || sub.text ? `\n\n📎 Hozircha qo‘shilgan: ${(sub.files || []).length} fayl${sub.text ? ' + matn' : ''}` : ''}`,
    { reply_markup: { inline_keyboard: [[ib('✅ Topshirdim', `pr:hd:${sub.id}`)], [ib('❌ Bekor', `pr:hx:${sub.id}`)]] } });
}
async function hwSubAdd(chatId: number, m: any, s: any, raw: string) {
  const f = hwFileOf(m), txt = raw || String(m.caption || '').trim();
  if (!f && !txt) return void send(chatId, '📎 Rasm, matn, PDF yoki ovozli xabar yuboring.');
  if (f && (Number(f.size) || 0) > HW_MAX_BYTES) return void send(chatId, '⚠️ Fayl 20 MB dan katta — kichikroq qilib yuboring.');
  const { data: n, error } = await admin.rpc('crm_hw_sub_append', { p_id: Number(s.data?.sub), p_file: f, p_text: txt ? txt.slice(0, 3000) : null });
  if (error || n === null || n === undefined) { await setSession(chatId, null); return void send(chatId, '⚠️ Topshiriq topilmadi yoki allaqachon yuborilgan.', { reply_markup: MENU }); }
  if (f && Number(n) >= HW_MAX_FILES && !m.media_group_id) await send(chatId, `⚠️ Ko‘pi bilan ${HW_MAX_FILES} ta fayl.`);
  if (m.media_group_id && Number(n) % 5 !== 1) return;
  await send(chatId, `✅ Qo‘shildi${f ? ` · fayllar: ${n}` : ''}. Yana yuborishingiz yoki topshirishingiz mumkin.`, { reply_markup: { inline_keyboard: [[ib('✅ Topshirdim', `pr:hd:${s.data?.sub}`)], [ib('❌ Bekor', `pr:hx:${s.data?.sub}`)]] } });
}
async function hwSubDone(chatId: number, from: any, subId: number, cancel: boolean) {
  const { data: sub } = await admin.from('crm_hw_sub').select('*').eq('id', subId).maybeSingle();
  if (!sub || !await parentOwns(chatId, from, String(sub.student_id))) return void send(chatId, 'Topilmadi.', { reply_markup: MENU });
  await setSession(chatId, null);
  if (cancel) {
    if (sub.status === 'draft') await admin.from('crm_hw_sub').delete().eq('id', subId).eq('status', 'draft');
    return void send(chatId, '❌ Bekor qilindi.', { reply_markup: MENU });
  }
  if (sub.status !== 'draft') return void send(chatId, `✅ Allaqachon topshirilgan. ${hwStIc(sub)}`, { reply_markup: MENU });
  if (!(sub.files || []).length && !String(sub.text || '').trim()) { await setSession(chatId, 'hw_sub', { sub: subId, sid: sub.student_id }); return void send(chatId, '📎 Avval javobni yuboring (rasm, matn, PDF yoki ovoz).'); }
  const { data: u } = await admin.from('crm_hw_sub').update({ status: 'queue', by_tg: from?.id, by_chat: chatId, updated_at: new Date().toISOString() }).eq('id', subId).eq('status', 'draft').select('id').maybeSingle();
  if (!u) return void send(chatId, '✅ Allaqachon topshirilgan.', { reply_markup: MENU });
  await send(chatId, `✅ <b>Qabul qilindi!</b>\n\n🤖 AI tekshiradi, keyin ustoz tasdiqlaydi — baho shu botga keladi.`, { reply_markup: MENU });
  // AI tekshiruvini darhol boshlash (Markaz boti fonda bajaradi; bo'lmasa 10 daqiqalik navbat oladi)
  await fetch(`${SUPABASE_URL}/functions/v1/edu-bot`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': await getSecret('cron_secret') || '' }, body: JSON.stringify({ action: 'agAnalyze', job: 'hwAi' }), signal: AbortSignal.timeout(8000) }).catch(() => null);
}
// Guruh chatidagi havola: t.me/<bot>?start=hw<id> → ulangan bo'lsa topshirish, bo'lmasa raqam ulash
async function hwDeep(chatId: number, from: any, hwId: number) {
  const p = await getParent(from?.id);
  const { data: hw } = await admin.from('crm_hw').select('id,group_id,group_name').eq('id', hwId).not('sent_at', 'is', null).maybeSingle();
  if (!hw) return void send(chatId, '⚠️ Vazifa topilmadi.', { reply_markup: MENU });
  if (!p) { await send(chatId, `📚 <b>${esc(hw.group_name || '')}</b> uy vazifasini topshirish uchun avval raqamingizni ulang (ota-ona yoki o‘quvchi raqami). Keyin «👨‍👩‍👧 Ota-ona paneli» → «📚 Uy vazifasi».`); return parentAsk(chatId); }
  const { ids } = await parentKids(chatId, p);
  const { data: st } = ids.length ? await admin.from('crm_edu_students').select('id,full_name,data').in('id', ids) : { data: [] as any[] };
  const mine = ((st || []) as any[]).filter(s => hwActiveGids(s).includes(String(hw.group_id)));
  if (mine.length === 1) return hwSubStart(chatId, from, hwId, String(mine[0].id));
  if (!mine.length) return void send(chatId, `⚠️ Raqamingizga ulangan farzand <b>${esc(hw.group_name || '')}</b> guruhida topilmadi.`, { reply_markup: { inline_keyboard: [backHome] } });
  return void send(chatId, 'Qaysi farzand uchun topshirasiz?', { reply_markup: { inline_keyboard: mine.map(s => [ib(`👤 ${shortName(s.full_name || '', 24)}`, `pr:hs:${hwId}:${s.id}`)]) } });
}
async function parentCallback(chatId: number, data: string, from: any, msgId?: number) {
  if (data === 'pr:home') return parentHome(chatId, from, msgId);
  if (data === 'pr:link') return parentAsk(chatId, true);
  if (data === 'pr:r') return parentResults(chatId, from);
  const [, k, v, w] = data.split(':');
  if (k === 'a' && v) return parentAtt(chatId, from, v);
  if (k === 'p' && v) return parentPay(chatId, from, v);
  if (k === 'q' && v) return parentQStart(chatId, from, v);
  if (k === 'qg' && v && w) return parentQStart(chatId, from, v, w);
  if (k === 'h' && v) return parentHw(chatId, from, v);
  if (k === 'hs' && v && w) { await setSession(chatId, null); return hwSubStart(chatId, from, Number(v), w); }
  if (k === 'hf' && v && w) { const r = await hwOfStudent(chatId, from, Number(v), w); return r ? hwFilesSend(chatId, r.hw) : undefined; }
  if ((k === 'hd' || k === 'hx') && v) return hwSubDone(chatId, from, Number(v), k === 'hx');
  if (k === 'g' && v) return parentGroups(chatId, from, v, msgId);
  if (k === 'k' && v) return parentMock(chatId, from, v);
  if (k === 'm' && v) {
    const { data: r } = await admin.from('crm_mock_registrations').select('id').eq('id', Number(v)).eq('chat_id', chatId).maybeSingle();
    if (!r) return void send(chatId, 'Ariza topilmadi.', { reply_markup: MENU });
    return kmParentPanel(chatId, r.id, await kmScoreLine(r.id));
  }
}

// 📋 Menejer: ro'yxat va xonalar (botda) — xona bo'yicha ko'rish, ko'chirish, bekor/tiklash, dublikatlar
const NAV = 'Navbatda';
async function roomsCtx(t: Teacher) {
  const session = await teacherSession(t);
  const rooms = await sessionRooms(session);
  const { data } = await admin.from('crm_mock_registrations').select('id,full_name,grade,room,status,edu_student_id,chat_id,phone,parent_name,subject1,level,level_by,subject2,level2,level2_by,teacher,asked,session,phone_src,student_phone,confirm,called_at,called_by')
    .eq('session', session).order('full_name');
  const all = (data || []) as any[];
  const pend = all.filter(r => r.status === KM_PENDING);
  const act = all.filter(r => r.status !== 'Bekor' && r.status !== KM_PENDING && !kmDeclined(r));
  const no = all.filter(r => r.status !== 'Bekor' && kmDeclined(r));
  const gm = await studentGroups(act.map(r => r.edu_student_id));
  const names = [...rooms.map(r => r.name), NAV];
  return { session, rooms, names, all, act, pend, no, gm };
}
const regGroups = (gm: Map<string, string[]>, r: any) => gm.get(String(r.edu_student_id)) || [];
// Xonasida guruhdoshi bor o'quvchilar
function roomConflicts(act: any[], gm: Map<string, string[]>) {
  const cnt: Record<string, number> = {};
  act.forEach(r => regGroups(gm, r).forEach(g => { const k = r.room + '|' + g; cnt[k] = (cnt[k] || 0) + 1; }));
  return new Set(act.filter(r => regGroups(gm, r).some(g => cnt[r.room + '|' + g] > 1)).map(r => r.id));
}
// Ikki marta yozilganlar: bir xil Edutizim o'quvchisi yoki bir xil ism
function regDups(act: any[]) {
  const key = (r: any) => r.edu_student_id ? 'e' + r.edu_student_id : 'n' + String(r.full_name || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-zа-яё0-9]/gi, '');
  const m = new Map<string, any[]>();
  act.forEach(r => { const k = key(r); m.set(k, [...(m.get(k) || []), r]); });
  return [...m.values()].filter(x => x.length > 1).map(x => x.sort((a, b) => a.id - b.id));
}
const roomCap = (rooms: Room[], n: string) => Number(rooms.find(r => r.name === n)?.capacity) || 30;
const shortName = (s: string, n = 28) => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
const pager = (pg: number, pages: number, cb: (p: number) => string) => pages > 1
  ? [[...(pg > 0 ? [ib('⬅️', cb(pg - 1))] : []), ib(`${pg + 1}/${pages}`, cb(pg)), ...(pg < pages - 1 ? [ib('➡️', cb(pg + 1))] : [])]] : [];
async function kmRooms(chatId: number, t: Teacher, msgId?: number) {
  const c = await roomsCtx(t);
  const conf = roomConflicts(c.act, c.gm);
  const dups = regDups(c.act);
  const inRoom = (n: string) => c.act.filter(r => (r.room || NAV) === n);
  const kb: any[] = [];
  c.names.forEach((n, i) => {
    const rs = inRoom(n);
    if (n === NAV && !rs.length) return;
    const k = rs.filter(r => conf.has(r.id)).length;
    kb.push([ib(`🚪 ${n}: ${rs.length}${n === NAV ? '' : '/' + roomCap(c.rooms, n)}${k ? ` · ⚠️${k}` : ''}`, `trr:${i}:0`)]);
  });
  const bek = c.all.filter(r => r.status === 'Bekor').length;
  const notCalled = c.act.filter(r => !r.confirm).length, yes = c.act.filter(r => r.confirm === 'Boraman').length;
  kb.push([ib(`📞 Qo‘ng‘iroq qilinmaganlar (${notCalled})`, 'trc:0'), ib(`❌ Kela olmaydi (${c.no.length})`, 'trn:0')]);
  if (c.pend.length) kb.push([ib(`⏳ Daraja kutilmoqda (${c.pend.length})`, 'trp:0')]);
  if (dups.length) kb.push([ib(`👯 Dublikatlar (${dups.length})`, 'trd')]);
  if (bek) kb.push([ib(`❌ Bekor qilinganlar (${bek})`, 'trb:0')]);
  kb.push([ib(`📄 Yakuniy ro‘yxat (keladi: ${yes})`, 'trf')]);
  kb.push([ib('🗂 Toifalar: 2–3 · 4–6 (7–8) sinf — darajalar', 'trcat')]);
  kb.push([ib('📦 Test va titul fayllari', 'trtf')]);
  kb.push([ib('🔀 Guruh bo‘yicha qayta taqsimlash', 'trm')]);
  kb.push([ib('🔄 Raqamlarni Edutizim’dan yangilash', 'trph')]);
  kb.push([ib('📝 Testlar', 'tt'), ib('📱 SMS', 'tsm')], [ib('🖥 CRM', 'trk'), ib('⬅️ Panel', 'tmg')]);
  const seats = c.rooms.reduce((a, r) => a + (Number(r.capacity) || 30), 0);
  await sendOrEdit(chatId, msgId,
    `📋 <b>Ro‘yxat va xonalar</b> · ${esc(c.session)}\n👥 Faol: <b>${c.act.length}</b> · o‘rinlar: <b>${seats}</b>${c.act.length > seats ? ' ⚠️ o‘rin yetmaydi' : ''}${bek ? ` · ❌ bekor: ${bek}` : ''}\n📞 ✅ keladi: <b>${yes}</b> · ❔ qo‘ng‘iroq qilinmagan: <b>${notCalled}</b> · ❌ kela olmaydi: <b>${c.no.length}</b> (xonadan chiqarilgan)${c.pend.length ? `\n⏳ Daraja kutilmoqda: <b>${c.pend.length}</b> (CRM’ga tushmagan, SMS ketmaydi)` : ''}\n` +
    `⚠️ — xonasida guruhdoshi bor o‘quvchilar soni${dups.length ? `\n👯 Ikki marta yozilganlar: <b>${dups.length}</b>` : ''}\n\nXonani tanlang: o‘quvchini bosib boshqa xonaga ko‘chirish yoki bekor qilish mumkin.`,
    { inline_keyboard: kb });
}
async function kmRoomView(chatId: number, t: Teacher, idx: number, page: number, msgId?: number) {
  const c = await roomsCtx(t);
  const name = c.names[idx];
  if (!name) return kmRooms(chatId, t, msgId);
  const conf = roomConflicts(c.act, c.gm);
  const rs = c.act.filter(r => (r.room || NAV) === name);
  const PS = 20, pages = Math.max(1, Math.ceil(rs.length / PS)), pg = Math.min(Math.max(0, page), pages - 1);
  const kb: any[] = rs.slice(pg * PS, pg * PS + PS).map(r => [ib(`${r.confirm === 'Boraman' ? '✅' : '❔'} ${conf.has(r.id) ? '⚠️ ' : ''}${shortName(r.full_name)} · ${String(r.grade || '').replace('-sinf', '')}`, `tre:${r.id}`)]);
  kb.push(...pager(pg, pages, p => `trr:${idx}:${p}`));
  kb.push([ib('⬅️ Xonalar', 'trl')]);
  const k = rs.filter(r => conf.has(r.id)).length;
  await sendOrEdit(chatId, msgId, `🚪 <b>${esc(name)}</b> · ${rs.length}${name === NAV ? '' : '/' + roomCap(c.rooms, name)} · ${esc(c.session)}\n${k ? `⚠️ ${k} ta o‘quvchining shu xonada guruhdoshi bor\n` : '✅ Guruhdoshlar alohida\n'}O‘quvchini tanlang:`, { inline_keyboard: kb });
}
async function kmRegCard(chatId: number, t: Teacher, id: number, msgId?: number, note = '') {
  const c = await roomsCtx(t);
  const r = c.all.find(x => x.id === id);
  if (!r) return kmRooms(chatId, t, msgId);
  const my = regGroups(c.gm, r);
  const mates = r.status === 'Bekor' ? [] : c.act.filter(x => x.id !== r.id && x.room === r.room && regGroups(c.gm, x).some(g => my.includes(g)));
  const idx = Math.max(0, c.names.indexOf(r.room || NAV));
  if (r.status === KM_PENDING) return kmPendCard(chatId, t, r, msgId, note);
  const kb: any[] = [];
  if (r.status !== 'Bekor') {
    const opts = c.names.map((n, i) => ({ n, i })).filter(o => o.n !== (r.room || NAV));
    kb.unshift(kmCallKb(r));
    if (!kmDeclined(r)) for (let i = 0; i < opts.length; i += 3) kb.push(opts.slice(i, i + 3).map(o => ib(`➡️ ${o.n}`, `trv:${r.id}:${o.i}`)));
    kb.push([ib('❌ Arizani bekor qilish', `trx:${r.id}`)]);
  } else kb.push([ib('↩️ Tiklash', `tru:${r.id}`)]);
  kb.push([ib('🗑 Butunlay o‘chirish', `trdel:${r.id}`)]);
  kb.push([ib(`⬅️ ${r.status === 'Bekor' ? 'Bekorlar' : kmDeclined(r) ? 'Kela olmaydi' : (r.room || NAV)}`, r.status === 'Bekor' ? 'trb:0' : kmDeclined(r) ? 'trn:0' : `trr:${idx}:0`), ib('📋 Xonalar', 'trl')]);
  const lv = (s: string, l: string) => s ? `${esc(s)} · <b>${esc(l || '—')}</b>` : '—';
  await sendOrEdit(chatId, msgId,
    `${note ? note + '\n\n' : ''}👤 <b>${esc(r.full_name)}</b> · KM-${r.id}\n🎓 ${esc(r.grade || '—')} · 🚪 <b>${esc(kmDeclined(r) ? 'xonasiz (kela olmaydi)' : r.room || NAV)}</b> · ${esc(r.status)}\n${kmCallLine(r)}\n` +
    `📚 ${lv(r.subject1, r.level)} + ${lv(r.subject2, r.level2)}\n👩‍🏫 ${esc(r.teacher || '—')}\n👨‍👩‍👧 ${esc(r.parent_name || '')} ${esc(r.phone || r.student_phone || 'raqam yo‘q')}${r.phone_src === 'student' || (!r.phone && r.student_phone) ? ' (o‘quvchi raqami)' : ''}${r.chat_id ? ' · 🤖 botda' : ''}` +
    (mates.length ? `\n\n⚠️ Shu xonadagi guruhdoshlari (${mates.length}): ${mates.slice(0, 8).map(m => esc(shortName(m.full_name, 22))).join(', ')}` : ''),
    { inline_keyboard: kb });
}
// 📞 Qo'ng'iroq natijasi: ✅ Keladi (xona beriladi) / ❌ Kela olmaydi (xonadan chiqariladi) / ↺ belgisiz
const kmCallLine = (r: any) => {
  const ph = [r.phone ? `👨‍👩‍👧 <code>${esc(r.phone)}</code>${r.phone_src === 'student' ? ' (o‘quvchi)' : ''}` : '', r.student_phone && r.student_phone !== r.phone ? `📱 <code>${esc(r.student_phone)}</code>` : ''].filter(Boolean).join(' · ');
  const st = r.confirm === 'Boraman' ? '✅ <b>Keladi</b>' : kmDeclined(r) ? '❌ <b>Kela olmaydi</b>' : '❔ Qo‘ng‘iroq qilinmagan';
  const who = r.called_by ? ` · ${esc(r.called_by)}${r.called_at ? ' ' + esc(fmtTashkent(r.called_at)) : ''}` : r.confirm ? ' · ota-ona botda' : '';
  return `📞 ${st}${who}${ph ? '\n' + ph : ''}`;
};
const fmtTashkent = (iso: string) => { const d = new Date(new Date(iso).getTime() + 5 * 3600e3); return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
const kmCallKb = (r: any) => [
  ...(r.confirm !== 'Boraman' ? [ib('✅ Keladi', `tra:${r.id}:y`)] : []),
  ...(!kmDeclined(r) ? [ib('❌ Kela olmaydi', `tra:${r.id}:n`)] : []),
  ...(r.confirm ? [ib('↺ Belgisiz', `tra:${r.id}:0`)] : []),
];
async function kmAttend(id: number, v: 'y' | 'n' | null, by: string | null): Promise<{ ok: boolean; error?: string; reg?: any; moved?: string | null }> {
  const { data: r } = await admin.from('crm_mock_registrations').select('id,full_name,room,session,status,edu_student_id,chat_id,confirm').eq('id', id).maybeSingle();
  if (!r) return { ok: false, error: 'Ariza topilmadi' };
  if (r.status === 'Bekor') return { ok: false, error: 'Ariza bekor qilingan — avval tiklang.' };
  const confirm = v === 'y' ? 'Boraman' : v === 'n' ? KM_NO : null;
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { confirm, confirmed_at: confirm ? now : null };
  if (by) Object.assign(patch, { called_at: now, called_by: by });
  if (v === 'n') { if (r.room !== NAV) patch.room = NAV; }
  else {
    // Keladi / belgisiz: xona yo'q, "Navbatda" yoki xonasi to'lgan bo'lsa — guruhdoshlarni ajratib eng mos xona
    const rooms = await sessionRooms(r.session);
    const cap = Number(rooms.find(x => x.name === r.room)?.capacity) || 0;
    let full = !cap;
    if (cap) {
      const { data: same } = await admin.from('crm_mock_registrations').select('id,confirm').eq('session', r.session).eq('room', r.room).neq('status', 'Bekor');
      full = ((same || []) as any[]).filter(x => x.id !== r.id && !kmDeclined(x)).length >= cap;
    }
    if (!r.room || r.room === NAV || full) { const to = await pickRoom(r.session, r.edu_student_id); if (to !== r.room) patch.room = to; }
  }
  const { data: reg, error } = await admin.from('crm_mock_registrations').update(patch).eq('id', id).select('*').maybeSingle();
  if (error) return { ok: false, error: error.message };
  const moved = patch.room && patch.room !== NAV ? String(patch.room) : null;
  if (moved && r.chat_id) await send(r.chat_id, `🚪 <b>Xona o‘zgardi</b>\n👤 ${esc(r.full_name)} · Kids Mock (${esc(r.session)})\nYangi xona: <b>${esc(moved)}</b>${r.room ? ` (avval ${esc(r.room)})` : ''}\n🔖 KM-${r.id}`).catch(() => {});
  if (v === 'n' && by) await notifyAdmin(`❌ Kids Mock'ga kela olmaydi (qo‘ng‘iroq): <b>${esc(r.full_name)}</b> · KM-${r.id} · ${esc(r.session)} · ${esc(by)}`);
  return { ok: true, reg: reg || { ...r, ...patch }, moved };
}
async function kmAttendCb(chatId: number, t: Teacher, id: number, v: string, msgId?: number) {
  const res = await kmAttend(id, v === 'y' ? 'y' : v === 'n' ? 'n' : null, `${t.mgr || t.full_name} (bot)`);
  if (!res.ok) return kmRegCard(chatId, t, id, msgId, '⚠️ ' + esc(res.error || ''));
  const note = v === 'y' ? `✅ Keladi${res.moved ? ` · 🚪 <b>${esc(res.moved)}</b>` : ` · 🚪 ${esc(res.reg?.room || '')}`}` : v === 'n' ? '❌ Kela olmaydi — xonadan chiqarildi, SMS/eslatma ketmaydi.' : '↺ Belgi olib tashlandi.';
  await kmRegCard(chatId, t, id, msgId, note);
}
// 📞 Qo'ng'iroq ro'yxatlari: qilinmaganlar (trc) va kela olmaydiganlar (trn)
async function kmCallList(chatId: number, t: Teacher, kind: 'c' | 'n', page: number, msgId?: number) {
  const c = await roomsCtx(t);
  const rs = kind === 'c' ? c.act.filter(r => !r.confirm) : c.no;
  const PS = 20, pages = Math.max(1, Math.ceil(rs.length / PS)), pg = Math.min(Math.max(0, page), pages - 1);
  const part = rs.slice(pg * PS, pg * PS + PS);
  const kb: any[] = part.map(r => [ib(`${kind === 'c' ? '❔' : '❌'} ${shortName(r.full_name, 24)} · ${String(r.grade || '').replace('-sinf', '')}`, `tre:${r.id}`)]);
  kb.push(...pager(pg, pages, p => `tr${kind}:${p}`));
  kb.push([ib('⬅️ Xonalar', 'trl')]);
  await sendOrEdit(chatId, msgId, rs.length
    ? `${kind === 'c' ? '📞 <b>Qo‘ng‘iroq qilinmaganlar</b>' : '❌ <b>Kela olmaydi</b>'} (${rs.length}) · ${esc(c.session)}\n\n` +
      part.map((r, i) => `${pg * PS + i + 1}. <b>${esc(shortName(r.full_name, 30))}</b> · ${esc(r.grade || '')}${kind === 'c' ? ` · 🚪 ${esc(r.room || NAV)}` : ''}\n   ${r.phone ? `<code>${esc(r.phone)}</code>` : ''}${r.student_phone && r.student_phone !== r.phone ? ` · <code>${esc(r.student_phone)}</code>` : ''}`).join('\n') +
      `\n\n${kind === 'c' ? 'Qo‘ng‘iroq qiling, so‘ng o‘quvchini bosib ✅ Keladi / ❌ Kela olmaydi ni belgilang.' : 'Fikri o‘zgarsa — o‘quvchini bosib ✅ Keladi ni belgilang (xona qayta beriladi).'}`
    : kind === 'c' ? '✅ Hammaga qo‘ng‘iroq qilingan.' : 'Kela olmaydigan o‘quvchi yo‘q.', { inline_keyboard: kb });
}
async function kmRegMove(chatId: number, t: Teacher, id: number, idx: number, msgId?: number) {
  const c = await roomsCtx(t);
  const r = c.act.find(x => x.id === id), to = c.names[idx];
  if (!r || !to) return kmRooms(chatId, t, msgId);
  if (to !== NAV) {
    const cap = roomCap(c.rooms, to), n = c.act.filter(x => x.room === to).length;
    if (n >= cap) return kmRegCard(chatId, t, id, msgId, `⚠️ ${esc(to)} to‘la (${n}/${cap}). Boshqa xonani tanlang yoki CRM’da sig‘imni oshiring.`);
  }
  const from = r.room || NAV;
  const { error } = await admin.from('crm_mock_registrations').update({ room: to }).eq('id', id);
  if (error) return kmRegCard(chatId, t, id, msgId, '⚠️ Saqlanmadi: ' + esc(error.message));
  let sent = false;
  if (r.chat_id && to !== NAV) sent = !!(await send(r.chat_id, `🚪 <b>Xona o‘zgardi</b>\n👤 ${esc(r.full_name)} · Kids Mock (${esc(c.session)})\nYangi xona: <b>${esc(to)}</b> (avval ${esc(from)})\n🔖 KM-${r.id}`).catch(() => null))?.ok;
  await kmRegCard(chatId, t, id, msgId, `✅ ${esc(from)} → <b>${esc(to)}</b>${sent ? ' · ota-onaga xabar ketdi' : ''}`);
}
async function kmRegStatus(chatId: number, t: Teacher, id: number, cancel: boolean, msgId?: number) {
  const c = await roomsCtx(t);
  const r = c.all.find(x => x.id === id);
  if (!r) return kmRooms(chatId, t, msgId);
  const patch: Record<string, unknown> = { status: cancel ? 'Bekor' : (r.level_by || r.level2_by) && !kmComplete(r) ? KM_PENDING : 'Yangi' };
  // ustoz oqimidagi chala ariza tiklansa — yana "Daraja kutilmoqda"
  // Tiklanganda eski xona to'lib qolgan bo'lsa — guruh bo'yicha eng mos xona
  if (!cancel && (!r.room || r.room === NAV || c.act.filter(x => x.room === r.room).length >= roomCap(c.rooms, r.room))) patch.room = await pickRoom(c.session, r.edu_student_id);
  const { error } = await admin.from('crm_mock_registrations').update(patch).eq('id', id);
  if (error) return kmRegCard(chatId, t, id, msgId, '⚠️ Saqlanmadi: ' + esc(error.message));
  if (cancel) await cancelNote(t, r);
  await kmRegCard(chatId, t, id, msgId, cancel ? '❌ Bekor qilindi (CRM’da “Bekor”, ota-onaga xabar ketmaydi).' : `↩️ Tiklandi · 🚪 ${esc(String(patch.room || r.room))}`);
}
async function kmCancelAsk(chatId: number, t: Teacher, id: number, msgId?: number) {
  const { data: r } = await admin.from('crm_mock_registrations').select('id,full_name,room').eq('id', id).maybeSingle();
  if (!r) return kmRooms(chatId, t, msgId);
  await sendOrEdit(chatId, msgId, `❌ <b>${esc(r.full_name)}</b> (KM-${r.id}, ${esc(r.room)}) arizasi bekor qilinsinmi?`, { inline_keyboard: [[ib('✅ Ha, bekor qilish', `trxy:${id}`), ib('⬅️ Yo‘q', `tre:${id}`)]] });
}
async function kmDups(chatId: number, t: Teacher, msgId?: number) {
  const c = await roomsCtx(t);
  const d = regDups(c.act).slice(0, 15);
  const kb: any[] = [];
  d.forEach(g => g.slice(1).forEach(r => kb.push([ib(`❌ Bekor · KM-${r.id} ${shortName(r.full_name, 16)}`, `trx:${r.id}`), ib(`🗑 O‘chirish KM-${r.id}`, `trdel:${r.id}`)])));
  kb.push([ib('⬅️ Xonalar', 'trl')]);
  await sendOrEdit(chatId, msgId, d.length
    ? `👯 <b>Ikki marta yozilganlar</b> · ${esc(c.session)}\n\n${d.map(g => `• ${esc(g[0].full_name)}: ${g.map(r => `KM-${r.id} (${esc(r.room)})`).join(', ')}`).join('\n')}\n\nOrtiqchasini bekor qiling yoki o‘chiring (birinchi ariza qoladi):`
    : '✅ Dublikat yo‘q.', { inline_keyboard: kb });
}
async function kmCancelled(chatId: number, t: Teacher, page: number, msgId?: number) {
  const c = await roomsCtx(t);
  const rs = c.all.filter(r => r.status === 'Bekor');
  const PS = 20, pages = Math.max(1, Math.ceil(rs.length / PS)), pg = Math.min(Math.max(0, page), pages - 1);
  const kb: any[] = rs.slice(pg * PS, pg * PS + PS).map(r => [ib(`${shortName(r.full_name)} · KM-${r.id}`, `tre:${r.id}`)]);
  kb.push(...pager(pg, pages, p => `trb:${p}`));
  kb.push([ib('⬅️ Xonalar', 'trl')]);
  await sendOrEdit(chatId, msgId, `❌ <b>Bekor qilinganlar</b> (${rs.length}) · ${esc(c.session)}\nTiklash uchun tanlang:`, { inline_keyboard: kb });
}

// =========================================================
// 🖥 CRM boshqaruvi (menejer, botda): bitta menyu — qidiruv, qo'ng'iroq, xonalar, Excel, sana/xonalar sozlamalari
// =========================================================
async function setSettingNow(key: string, value: unknown) {
  await admin.from('crm_settings').upsert({ key, value });
  settingCache.delete(key);
}
async function kmCrmMenu(chatId: number, t: Teacher, msgId?: number) {
  const c = await roomsCtx(t);
  const sch = ((await getSetting<Record<string, any>>('mockSchedule', {})) || {})[c.session] || {};
  const yes = c.act.filter(r => r.confirm === 'Boraman').length, notCalled = c.act.filter(r => !r.confirm).length;
  const bek = c.all.filter(r => r.status === 'Bekor').length;
  const kb: any[] = [
    [ib('🔎 Qidirish (ism / raqam / KM-…)', 'trq')],
    [ib('📋 Ro‘yxat va xonalar', 'trl'), ib(`📞 Qo‘ng‘iroq (${notCalled})`, 'trc:0')],
    [ib(`⏳ Daraja kutilmoqda (${c.pend.length})`, 'trp:0'), ib(`❌ Kela olmaydi (${c.no.length})`, 'trn:0')],
    [ib('🧒 Ro‘yxatga olish', 'tmg'), ib('🔄 Raqamlar', 'trph')],
    [ib('📱 SMS', 'tsm'), ib('📝 Testlar', 'tt'), ib('📥 Excel', 'trxl')],
    [ib('⚙️ Sana, vaqt va xonalar', 'trs')],
  ];
  await sendOrEdit(chatId, msgId,
    `🖥 <b>CRM · Kids Mock</b> · ${esc(c.session)}\n📅 ${sch.date ? esc(uzDate(sch.date)) : '⚠️ sana yo‘q'} · ⏰ ${esc(sch.time || '09:00')}${sch.place ? ` · 📍 ${esc(sch.place)}` : ''}\n\n` +
    `👥 CRM’da: <b>${c.act.length + c.no.length}</b> · ✅ keladi: <b>${yes}</b> · ❔ qo‘ng‘iroq qilinmagan: <b>${notCalled}</b> · ❌ kela olmaydi: <b>${c.no.length}</b>\n` +
    `⏳ daraja kutilmoqda: ${c.pend.length}${bek ? ` · bekor: ${bek}` : ''}\n🚪 ${c.rooms.map(r => `${esc(r.name)}: ${c.act.filter(x => x.room === r.name).length}/${Number(r.capacity) || 30}`).join(' · ')}`,
    { inline_keyboard: kb });
}
// 🔎 Qidiruv: ism bo'lagi, raqam (kamida 4 ta oxirgi raqam) yoki KM-raqam
async function kmSearch(chatId: number, t: Teacher, q: string) {
  const c = await roomsCtx(t);
  const n = (x: unknown) => String(x || '').toLowerCase().replace(/[‘’ʻʼ`´']/g, '').replace(/\s+/g, ' ').trim();
  const km = q.match(/^\s*(?:km[-\s]?)?(\d{1,5})\s*$/i);
  const dig = q.replace(/\D/g, '');
  let rs: any[];
  if (km && dig.length <= 5) rs = c.all.filter(r => r.id === Number(km[1]));
  else if (dig.length >= 4) rs = c.all.filter(r => [r.phone, r.student_phone].some(p => String(p || '').replace(/\D/g, '').includes(dig)));
  else { const w = n(q).split(' ').filter(Boolean); rs = c.all.filter(r => w.every(x => n(r.full_name).includes(x))); }
  const kb: any[] = rs.slice(0, 20).map(r => [ib(`${r.status === 'Bekor' ? '🚫' : r.status === KM_PENDING ? '⏳' : r.confirm === 'Boraman' ? '✅' : kmDeclined(r) ? '❌' : '❔'} ${shortName(r.full_name, 26)} · KM-${r.id}`, `tre:${r.id}`)]);
  kb.push([ib('🔎 Yana qidirish', 'trq'), ib('🖥 CRM', 'trk')]);
  if (rs.length === 1) { await setSession(chatId, null); return kmRegCard(chatId, t, rs[0].id); }
  await setSession(chatId, 'km_search', {});
  await send(chatId, rs.length ? `🔎 “${esc(q)}” — ${rs.length} ta topildi${rs.length > 20 ? ' (birinchi 20 tasi)' : ''}. Tanlang yoki yana yozing:` : `🔎 “${esc(q)}” bo‘yicha ariza topilmadi (${esc(c.session)}). Boshqacha yozib ko‘ring.`, { reply_markup: { inline_keyboard: kb } });
}
// 📥 Excel: sessiyaning barcha arizalari (xona, qo'ng'iroq, raqamlar)
async function kmExcel(chatId: number, t: Teacher) {
  const session = await teacherSession(t);
  const { data } = await admin.from('crm_mock_registrations').select('*').eq('session', session).order('id');
  const regs = (data || []) as any[];
  const rows = regs.map(r => ({
    'Ariza': `KM-${r.id}`, 'F.I.Sh.': r.full_name, 'Sinf': r.grade || '', '1-fan': r.subject1 || '', 'Daraja': r.level || '', '2-fan': r.subject2 || '', '2-fan darajasi': r.level2 || '',
    'O‘qituvchi': r.teacher || '', 'Ota-ona': r.parent_name || '', 'Ota-ona tel.': r.phone || r.student_phone || '', 'Raqam manbai': r.phone_src === 'student' || (!r.phone && r.student_phone) ? 'o‘quvchi raqami' : r.phone_src === 'manual' ? 'qo‘lda' : r.phone ? 'ota-ona' : '',
    'O‘quvchi tel.': r.student_phone || '', 'Xona': kmDeclined(r) ? 'xonasiz (kela olmaydi)' : r.room || '', 'Holat': r.status || '',
    'Qo‘ng‘iroq': r.confirm === 'Boraman' ? 'Keladi' : kmDeclined(r) ? 'Kela olmaydi' : '', 'Kim belgiladi': r.called_by || (r.confirm ? 'ota-ona (bot)' : ''), 'SMS': r.sms_at ? 'yuborilgan' : r.sms_err ? 'xato' : '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Ariza': '—' }]);
  ws['!cols'] = [8, 28, 7, 12, 7, 12, 7, 22, 16, 15, 14, 15, 18, 16, 12, 22, 10].map(wch => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Arizalar');
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('document', new Blob([new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `KidsMock_${session.replace(/[^\p{L}\d]+/gu, '_').slice(0, 30)}.xlsx`);
  form.append('caption', `📥 Kids Mock arizalari · ${session}\n${regs.length} ta ariza`);
  const r = await tg(await token(), 'sendDocument', form);
  if (!r?.ok) await send(chatId, '⚠️ Excel faylni yuborib bo‘lmadi.');
}
// 👮 Nazoratchilar (crm_proctors) va Kids ustozlari (crm_exam_teachers) — xonalarga biriktirish va xabar
type Staff = { key: string; name: string; kind: string; chat: number };
async function kmStaff(): Promise<Staff[]> {
  const [{ data: ps }, { data: ts }] = await Promise.all([
    admin.from('crm_proctors').select('id,full_name,role,tg_user_id,active').eq('active', true),
    admin.from('crm_exam_teachers').select('tg_id,chat_id,full_name,status').eq('status', 'active')
  ]);
  return [
    ...((ps || []) as any[]).filter(p => p.tg_user_id).map(p => ({ key: `p:${p.id}`, name: p.full_name, kind: p.role === 'ustoz' ? 'ustoz (nazorat)' : 'nazoratchi', chat: Number(p.tg_user_id) })),
    ...((ts || []) as any[]).filter(t => t.chat_id).map(t => ({ key: `t:${t.tg_id}`, name: t.full_name, kind: 'Kids ustozi', chat: Number(t.chat_id) }))
  ];
}
const KM_OK = 'Tasdiqlandi';
const regSubj = (r: any) => `${r.subject1 || 'Matematika'} (${r.level || '—'}) + ${r.subject2 || 'Ingliz tili'} (${r.level2 || '—'})`;
function kmRoomXlsx(regs: any[]) {
  const rows = regs.map((r, i) => ({ '№': i + 1, 'Ariza': `KM-${r.id}`, 'F.I.Sh.': r.full_name, 'Sinf': r.grade || '', '1-fan': r.subject1 || 'Matematika', 'Daraja': r.level || '', '2-fan': r.subject2 || 'Ingliz tili', '2-fan darajasi': r.level2 || '', 'Ota-ona tel.': r.phone || r.student_phone || '', 'Keldi / imzo': '' }));
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ '№': '—' }]);
  ws['!cols'] = [4, 9, 30, 8, 12, 8, 12, 8, 16, 14].map(wch => ({ wch }));
  return ws;
}
async function kmNotifyStaff(session: string, by: string) {
  const map = ((await getSetting<Record<string, Record<string, string[]>>>('mockRoomStaff', {})) || {})[session] || {};
  const sch = ((await getSetting<Record<string, any>>('mockSchedule', {})) || {})[session] || {};
  const staff = new Map((await kmStaff()).map(s => [s.key, s]));
  const { data } = await admin.from('crm_mock_registrations').select('id,full_name,grade,room,status,confirm,subject1,level,subject2,level2,phone,student_phone').eq('session', session).eq('status', KM_OK).order('full_name');
  const regs = ((data || []) as any[]).filter(r => !kmDeclined(r));
  let sent = 0, failed = 0;
  const rooms: Record<string, number> = {}, missing: string[] = [];
  for (const [room, keys] of Object.entries(map)) {
    const rs = regs.filter(r => (r.room || NAV) === room);
    for (const key of keys || []) {
      const s = staff.get(key);
      if (!s) { missing.push(key); continue; }
      const list = rs.slice(0, 40).map((r, i) => `${i + 1}. ${esc(r.full_name)} · ${esc(r.grade || '')} · ${esc(regSubj(r))}`).join('\n');
      const r1 = await send(s.chat,
        `👮 <b>Kids Mock nazorati</b> · ${esc(session)}\n📅 ${sch.date ? esc(uzDate(sch.date)) : '—'} · ⏰ <b>${esc(sch.time || '09:00')}</b>${sch.place ? `\n📍 ${esc(sch.place)}` : ''}\n\n` +
        `🚪 Sizning xonangiz: <b>${esc(room)}</b> (${rs.length} o‘quvchi)\n\n${list || 'Hozircha tasdiqlangan o‘quvchi yo‘q.'}${rs.length > 40 ? `\n… va yana ${rs.length - 40} ta (Excel faylda)` : ''}`);
      if (!r1?.ok) { failed++; continue; }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, kmRoomXlsx(rs), room.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ') || 'Xona');
      const form = new FormData();
      form.append('chat_id', String(s.chat));
      form.append('document', new Blob([new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `KidsMock_${room.replace(/[^\p{L}\d]+/gu, '_')}.xlsx`);
      form.append('caption', `🚪 ${room} · ${rs.length} o‘quvchi`);
      await tg(await token(), 'sendDocument', form);
      sent++; rooms[room] = (rooms[room] || 0) + 1;
    }
  }
  if (sent || failed) await notifyAdmin(`👮 Nazoratchilarga xabar (${esc(session)}): ${sent} ta yuborildi${failed ? `, ⚠️ ${failed} xato` : ''} · ${esc(by)}`);
  return { ok: true, sent, failed, rooms, missing: missing.length };
}
// 📄 Yakuniy ro'yxat: "Boraman" deganlar (bekor emas), xonalar bo'yicha — matn + Excel + PDF, faqat bosgan menejerga
// 🗂 Toifalar: 2-3 sinf va 4-8 sinf; har birida fan+daraja kombinatsiyalari soni (test nusxalari uchun)
const KM_CATS = [{ key: 'c23', name: '2–3 sinflar' }, { key: 'c48', name: '4–6 sinflar (7–8 ham)' }];
const kmCatOf = (g: unknown) => { const n = parseInt(String(g ?? ''), 10); return n >= 4 ? 'c48' : 'c23'; };
const kmAb = (s: string) => ({ 'Matematika': 'Mat', 'Ingliz tili': 'Ing', 'Rus tili': 'Rus' } as Record<string, string>)[s] || s;
const kmLv = (l: unknown) => /qiyin/i.test(String(l)) ? '🔴 Qiyin' : /oson/i.test(String(l)) ? '🟢 Oson' : '⚪ —';
const kmCatCombo = (r: any) => `${kmAb(r.subject1)} ${kmLv(r.level)} + ${kmAb(r.subject2)} ${kmLv(r.level2)}`;
function kmCatGroups(act: any[]) {
  const ord = (r: any) => (r.subject1 === 'Rus tili' ? 10 : 0) + (/qiyin/i.test(r.level) ? 2 : 0) + (/qiyin/i.test(r.level2) ? 1 : 0);
  return KM_CATS.map(c => {
    const rs = act.filter(r => kmCatOf(r.grade) === c.key);
    const m = new Map<string, any[]>();
    rs.slice().sort((a, b) => ord(a) - ord(b)).forEach(r => { const k = kmCatCombo(r); m.set(k, [...(m.get(k) || []), r]); });
    return { ...c, total: rs.length, combos: [...m.entries()].map(([label, list]) => ({ label, list })) };
  });
}
async function kmCategories(chatId: number, t: Teacher, msgId?: number) {
  const c = await roomsCtx(t);
  const G = kmCatGroups(c.act);
  const kb: any[] = [];
  let text = `🗂 <b>Toifalar bo‘yicha</b> · ${esc(c.session)}\n👥 Jami: <b>${c.act.length}</b> (bekor va kela olmaydiganlarsiz)\n`;
  G.forEach((g, gi) => {
    text += `\n📚 <b>${g.name}</b> — ${g.total} ta\n` + (g.combos.map(x => `   • ${x.label}: <b>${x.list.length}</b>`).join('\n') || '   —');
    g.combos.forEach((x, xi) => kb.push([ib(`${g.name.split(' ')[0]} · ${x.label} (${x.list.length})`, `trcl:${gi}:${xi}`)]));
  });
  text += '\n\nKombinatsiyani bossangiz — o‘quvchilar ro‘yxati (xonasi bilan) chiqadi.';
  kb.push([ib('🔄 Yangilash', 'trcat'), ib('⬅️ Xonalar', 'trl')]);
  await sendOrEdit(chatId, msgId, text, { inline_keyboard: kb });
}
async function kmCategoryList(chatId: number, t: Teacher, gi: number, xi: number, msgId?: number) {
  const c = await roomsCtx(t);
  const g = kmCatGroups(c.act)[gi], x = g?.combos[xi];
  if (!x) return kmCategories(chatId, t, msgId);
  const lines = x.list.map((r, i) => `${i + 1}. ${esc(r.full_name)} · ${esc(r.grade || '')} · 🚪 ${esc(r.room || NAV)}`);
  await sendOrEdit(chatId, msgId, `📚 <b>${g.name}</b>\n${x.label} — <b>${x.list.length}</b> ta\n\n${lines.join('\n')}`.slice(0, 4000), { inline_keyboard: [[ib('⬅️ Toifalar', 'trcat')]] });
}
async function kmFinalList(chatId: number, t: Teacher) {
  const session = await teacherSession(t);
  const [rooms, sch] = [await sessionRooms(session), ((await getSetting<Record<string, any>>('mockSchedule', {})) || {})[session] || {}];
  const { data } = await admin.from('crm_mock_registrations').select('id,full_name,grade,room,status,confirm,subject1,level,subject2,level2,phone,student_phone').eq('session', session).neq('status', 'Bekor').eq('confirm', 'Boraman').order('full_name');
  const regs = (data || []) as any[];
  const names = [...rooms.map(r => r.name), ...new Set(regs.map(r => r.room || NAV).filter(n => !rooms.some(r => r.name === n)))];
  const groups = names.map(n => ({ name: n, rows: regs.filter(r => (r.room || NAV) === n) })).filter(g => g.rows.length);
  const when = `${sch.date ? uzDate(sch.date) : session} · ${sch.time || '09:00'}${sch.place ? ` · ${sch.place}` : ''}`;
  // 1) Matn (Telegram chegarasi uchun bo'laklab)
  const parts: string[] = [];
  let cur = `📄 <b>Yakuniy ro‘yxat</b> · Kids Mock\n📅 ${esc(when)}\n✅ Keladi: <b>${regs.length}</b> ta · ${groups.map(g => `${esc(g.name)}: ${g.rows.length}`).join(' · ') || '—'}\n`;
  for (const g of groups) {
    const block = `\n🚪 <b>${esc(g.name)}</b> (${g.rows.length})\n` + g.rows.map((r, i) => `${i + 1}. ${esc(r.full_name)} · ${esc(r.grade || '')} · ${esc(regSubj(r))}${r.status !== KM_OK ? ` · <i>${esc(r.status)}</i>` : ''}`).join('\n') + '\n';
    if ((cur + block).length > 3800) { parts.push(cur); cur = ''; }
    cur += block;
  }
  if (!regs.length) cur += '\nHozircha “Boraman” degan o‘quvchi yo‘q.';
  parts.push(cur);
  for (const x of parts) await send(chatId, x);
  if (!regs.length) return;
  const base = `Yakuniy_royxat_${String(sch.date || session).replace(/[^\p{L}\d]+/gu, '_')}`;
  // 2) Excel: Umumiy + har xona alohida varaq
  const wb = XLSX.utils.book_new();
  const all = regs.slice().sort((a, b) => names.indexOf(a.room || NAV) - names.indexOf(b.room || NAV) || String(a.full_name).localeCompare(String(b.full_name)));
  const ws = XLSX.utils.json_to_sheet(all.map((r, i) => ({ '№': i + 1, 'Xona': r.room || NAV, 'Ariza': `KM-${r.id}`, 'F.I.Sh.': r.full_name, 'Sinf': r.grade || '', '1-fan': r.subject1 || 'Matematika', 'Daraja': r.level || '', '2-fan': r.subject2 || 'Ingliz tili', '2-fan darajasi': r.level2 || '', 'Holat': r.status || '', 'Ota-ona tel.': r.phone || r.student_phone || '' })));
  ws['!cols'] = [4, 10, 9, 30, 8, 12, 8, 12, 8, 16, 16].map(wch => ({ wch }));
  XLSX.utils.book_append_sheet(wb, ws, 'Umumiy');
  groups.forEach(g => XLSX.utils.book_append_sheet(wb, kmRoomXlsx(g.rows), g.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ') || 'Xona'));
  const fx = new FormData();
  fx.append('chat_id', String(chatId));
  fx.append('document', new Blob([new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), base + '.xlsx');
  fx.append('caption', `📊 Yakuniy ro‘yxat · ${regs.length} o‘quvchi · ${groups.length} xona`);
  await tg(await token(), 'sendDocument', fx);
  // 3) PDF (chop etish uchun: har xona alohida sahifada, imzo ustuni bilan)
  try {
    const pdf = await rosterPdf('Kids Mock — yakuniy ro‘yxat', when, groups.map(g => ({ name: g.name, rows: g.rows.map(r => ({ name: r.full_name, grade: r.grade || '', subjects: regSubj(r) })) })));
    const fp = new FormData();
    fp.append('chat_id', String(chatId));
    fp.append('document', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), base + '.pdf');
    fp.append('caption', '🖨 Chop etish uchun: har xona alohida sahifada');
    await tg(await token(), 'sendDocument', fp);
  } catch (e) { console.error('final pdf', String(e)); await send(chatId, '⚠️ PDF tayyorlanmadi, Excel’dan foydalaning.'); }
}
// 📦 Kids Mock test va titul PDF'lari: repoda AES-GCM bilan shifrlangan (km-files/), kalit crm_secrets.km_files_key da.
// Faqat tugmani bosgan menejerga yuboriladi. Versiya: crm_settings.kmFilesRef (commit sha)
const KM_FILES_REPO = 'https://raw.githubusercontent.com/bekmurodovm460-sudo/Registancrm';
async function kmSendFiles(chatId: number) {
  const [ref, hex] = await Promise.all([getSetting<string>('kmFilesRef', ''), getSecret('km_files_key')]);
  if (!ref || !/^[0-9a-f]{64}$/i.test(hex || '')) return void send(chatId, '⚠️ Test fayllari hali yuklanmagan.');
  const base = `${KM_FILES_REPO}/${ref}/km-files/`;
  let list: { name: string; caption: string }[] = [];
  try { list = await (await fetch(base + 'index.json')).json(); } catch { return void send(chatId, '⚠️ Fayllar ro‘yxati olinmadi, keyinroq urinib ko‘ring.'); }
  const key = await crypto.subtle.importKey('raw', new Uint8Array(hex.match(/../g)!.map(h => parseInt(h, 16))), 'AES-GCM', false, ['decrypt']);
  await send(chatId, `📦 <b>Kids Mock test va titul fayllari</b> · ${list.length} ta\n🔒 Imtihondan oldin boshqalarga tarqatmang.\n🖨 Titulni 100% masshtabda chop eting (“Fit to page” o‘chiq).`);
  let ok = 0;
  for (const f of list) {
    try {
      const r = await fetch(base + encodeURIComponent(f.name) + '.enc');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = new Uint8Array(await r.arrayBuffer());
      const pdf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
      const fd = new FormData();
      fd.append('chat_id', String(chatId));
      fd.append('document', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), f.name);
      fd.append('caption', f.caption);
      const res = await tg(await token(), 'sendDocument', fd);
      if (res?.ok) ok++;
    } catch (e) { console.error('km file', f.name, String(e)); }
  }
  if (ok < list.length) await send(chatId, `⚠️ ${list.length - ok} ta fayl yuborilmadi. Qayta bosib ko‘ring.`);
}

async function kmStaffAsk(chatId: number, t: Teacher, msgId?: number) {
  const session = await teacherSession(t);
  const map = ((await getSetting<Record<string, Record<string, string[]>>>('mockRoomStaff', {})) || {})[session] || {};
  const staff = new Map((await kmStaff()).map(s => [s.key, s]));
  const lines = Object.entries(map).filter(([, k]) => (k || []).length).map(([room, ks]) => `🚪 ${esc(room)}: ${ks.map(k => esc(staff.get(k)?.name || '?')).join(', ')}`);
  if (!lines.length) return sendOrEdit(chatId, msgId, `👮 <b>${esc(session)}</b> uchun xonalarga nazoratchi biriktirilmagan.\nBiriktirish: CRM → 🧒 Bot arizalari → “👮 Nazoratchilar va xonalar”.`, { inline_keyboard: [[ib('⬅️ Sozlamalar', 'trs')]] });
  await sendOrEdit(chatId, msgId, `👮 <b>Nazoratchilarga xabar</b> · ${esc(session)}\n\n${lines.join('\n')}\n\nHar biriga o‘z xonasidagi tasdiqlangan o‘quvchilar ro‘yxati va Excel fayl yuboriladi. Yuborilsinmi?`,
    { inline_keyboard: [[ib('📨 Ha, yuborish', 'trswy')], [ib('⬅️ Sozlamalar', 'trs')]] });
}
// ⚙️ Sana, vaqt, manzil, xonalar, sessiyalar
async function kmSettings(chatId: number, t: Teacher, msgId?: number, note = '') {
  const session = await teacherSession(t);
  const [ss, rooms, br, brs] = [await getSetting<string[]>('mockSessions', []), await sessionRooms(session), await sessionBranch(session), await kmBranchList()];
  const sch = ((await getSetting<Record<string, any>>('mockSchedule', {})) || {})[session] || {};
  const pick = !sch.branch && brs.length > 1;
  await sendOrEdit(chatId, msgId,
    `${note ? note + '\n\n' : ''}⚙️ <b>Kids Mock sozlamalari</b>\n🗓 Sessiya: <b>${esc(session)}</b>${ss.length > 1 ? ` (jami ${ss.length})` : ''}\n🏢 Filial: <b>${pick ? 'tanlanmagan — pastdan tanlang 👇' : esc(br.name)}</b>\n📅 Sana: <b>${sch.date ? esc(uzDate(sch.date)) : '—'}</b>\n⏰ Vaqt: <b>${esc(sch.time || '09:00')}</b>\n📍 Manzil: <b>${esc(sch.place || '—')}</b>\n🚪 Xonalar: ${rooms.map(r => `${esc(r.name)} (${Number(r.capacity) || 30})`).join(', ')}\n\nSana/vaqt eslatmalar va SMS’da ishlatiladi. Bot ota-onalarga 1 kun va 2 soat oldin eslatma yuboradi.`,
    { inline_keyboard: [...(pick ? brs.slice(0, 8).map((b, i) => [ib(`🏢 ${b.name}`, `trsbs:${i}`)]) : []), [ib('📅 Sana', 'trsd'), ib('⏰ Vaqt', 'trst'), ib('📍 Manzil', 'trsp')], [ib('🚪 Xonalar va sig‘imi', 'trsr'), ib('🏢 Filial', 'trsbp')], [ib('🏢 Filiallar ro‘yxati', 'trsb')], [ib('🗓 Sessiyani tanlash', 'trss'), ib('➕ Yangi sessiya', 'trsn')], [ib('👮 Nazoratchilarga xabar', 'trsw')], [ib('🖥 CRM', 'trk')]] });
}
const KM_SET_ASK: Record<string, string> = {
  km_date: '📅 Imtihon sanasini yozing, masalan: <code>06.12.2026</code>',
  km_time: '⏰ Boshlanish vaqtini yozing, masalan: <code>09:00</code>',
  km_place: '📍 Imtihon manzilini yozing, masalan: <code>Qarshi Globus filiali</code>',
  km_rooms: '🚪 Xonalar va sig‘imini yozing, har qatorda bittasi:\n<code>1-xona:15\n2-xona:15\n3-xona:15</code>\n\n⚠️ Ro‘yxatdan olib tashlangan xonadagi o‘quvchilar o‘sha xonada qoladi — keyin “🔀 qayta taqsimlash”ni bosing.',
  km_ses: '➕ Yangi sessiya nomini yozing, masalan: <code>2027-01-10 (Yanvar Mock)</code>\nU ro‘yxat boshiga qo‘shiladi va joriy sessiya bo‘ladi, keyin filialini tanlaysiz.',
  km_bra: '🏢 Yangi filial nomini yozing, masalan: <code>Koson</code>',
  km_brn: '✏️ Filialning yangi nomini yozing:',
};
async function kmSettingsAsk(chatId: number, step: string, msgId?: number) {
  await setSession(chatId, step, { back: 'trs' });
  await sendOrEdit(chatId, msgId, KM_SET_ASK[step], { inline_keyboard: [[ib('⬅️ Sozlamalar', 'trs')]] });
}
// Matn javobi: true — ushlandi
async function kmSettingsInput(chatId: number, t: Teacher, step: string, raw: string, sdata: any = {}): Promise<string | null> {
  const session = await teacherSession(t);
  const sched = (await getSetting<Record<string, any>>('mockSchedule', {})) || {};
  const put = async (patch: Record<string, unknown>) => { sched[session] = { ...(sched[session] || {}), ...patch }; await setSettingNow('mockSchedule', sched); };
  if (step === 'km_date') {
    const m = raw.match(/^\s*(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})\s*$/) || null, iso = raw.match(/^\s*(\d{4})-(\d{2})-(\d{2})\s*$/);
    const [y, mo, d] = iso ? [iso[1], iso[2], iso[3]] : m ? [m[3], m[2].padStart(2, '0'), m[1].padStart(2, '0')] : [];
    const dt = y ? new Date(`${y}-${mo}-${d}T00:00:00Z`) : null;
    if (!dt || isNaN(+dt) || dt.getUTCDate() !== Number(d)) return '⚠️ Sanani <code>06.12.2026</code> ko‘rinishida yozing.';
    await put({ date: `${y}-${mo}-${d}` });
    return `✅ Sana: <b>${esc(uzDate(`${y}-${mo}-${d}`))}</b>`;
  }
  if (step === 'km_time') {
    const m = raw.match(/^\s*(\d{1,2})[:.](\d{2})\s*$/);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return '⚠️ Vaqtni <code>09:00</code> ko‘rinishida yozing.';
    await put({ time: `${m[1].padStart(2, '0')}:${m[2]}` });
    return `✅ Vaqt: <b>${m[1].padStart(2, '0')}:${m[2]}</b>`;
  }
  if (step === 'km_place') {
    const place = raw.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (place.length < 3) return '⚠️ Manzilni to‘liqroq yozing.';
    await put({ place });
    return `✅ Manzil: <b>${esc(place)}</b>`;
  }
  if (step === 'km_rooms') {
    const rooms = raw.split(/\n|;/).map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^(.+?)\s*[:\-–]\s*(\d{1,3})$/); return m ? { name: m[1].trim().slice(0, 30), capacity: Number(m[2]) } : { name: l.slice(0, 30), capacity: 30 }; });
    if (!rooms.length || rooms.some(r => !r.name || r.capacity < 1) || new Set(rooms.map(r => r.name)).size !== rooms.length || rooms.some(r => r.name === NAV)) return '⚠️ Har qatorda <code>xona:sig‘im</code> yozing, nomlar takrorlanmasin.';
    sched[session] = { ...(sched[session] || {}), rooms }; await setSettingNow('mockSchedule', sched);
    return `✅ Xonalar (${esc(session)}): ${rooms.map(r => `${esc(r.name)} (${r.capacity})`).join(', ')}`;
  }
  if (step === 'km_ses') {
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (name.length < 4) return '⚠️ Sessiya nomini to‘liqroq yozing.';
    const ss = await getSetting<string[]>('mockSessions', []);
    if (!ss.includes(name)) await setSettingNow('mockSessions', [name, ...ss]);
    await setActorSession(t, name);
    return `✅ Yangi sessiya: <b>${esc(name)}</b> (joriy) — endi filialini tanlang 👇`;
  }
  if (step === 'km_bra' || step === 'km_brn') {
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (name.length < 2) return '⚠️ Filial nomini to‘liqroq yozing.';
    const L = [...(await kmBranchList())];
    if (L.some((b, i) => b.name.toLowerCase() === name.toLowerCase() && !(step === 'km_brn' && i === Number(sdata.bi)))) return '⚠️ Bunday filial bor.';
    if (step === 'km_brn') { const b = L[Number(sdata.bi)]; if (!b) return '⚠️ Filial topilmadi.'; L[Number(sdata.bi)] = { ...b, name }; await setSettingNow('kmBranches', L); return `✅ Filial nomi: <b>${esc(name)}</b>`; }
    let key = name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 16) || 'filial';
    while (L.some(b => b.key === key)) key += '1';
    L.push({ key, name, edu: null }); await setSettingNow('kmBranches', L);
    return `✅ Filial qo‘shildi: <b>${esc(name)}</b>`;
  }
  return null;
}
// 🏢 Filiallar ro'yxati / qo'shish / Edutizim filialiga bog'lash
async function eduBranchOptions() {
  const { data } = await admin.from('crm_edu_groups').select('id:data->_branch->>id,name:data->_branch->>name').limit(2000);
  const m = new Map<string, string>(); ((data || []) as any[]).forEach(g => { if (g.id) m.set(String(g.id), String(g.name || g.id)); });
  return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
async function kmBranches(chatId: number, msgId?: number, note = '') {
  const [L, sched] = [await kmBranchList(), (await getSetting<Record<string, any>>('mockSchedule', {})) || {}];
  const eb = await eduBranchOptions();
  const cnt = (k: string, i: number) => Object.values(sched).filter((x: any) => (x?.branch || L[0].key) === k || (!x?.branch && i === 0)).length;
  await sendOrEdit(chatId, msgId, `${note ? note + '\n\n' : ''}🏢 <b>Kids Mock filiallari</b>\n\n` + L.map((b, i) => `${i + 1}. <b>${esc(b.name)}</b> · ${b.edu ? '🔗 ' + esc(eb.find(e => e.id === b.edu)?.name || 'Edutizim') : 'Edutizimga bog‘lanmagan'} · 🗓 ${cnt(b.key, i)} sessiya`).join('\n') +
    `\n\nHar sessiya bitta filialga tegishli: ro‘yxat, xonalar, nazoratchilar, natija va Excel shu filial nomi bilan. Edutizim filialiga bog‘langan bo‘lsa, ustozlar shu filial guruhlarini ko‘radi.`,
    { inline_keyboard: [...L.slice(0, 10).map((b, i) => [ib(`✏️ ${b.name}`, `trsbv:${i}`)]), [ib('➕ Filial qo‘shish', 'trsba')], [ib('⬅️ Sozlamalar', 'trs')]] });
}
async function kmBranchView(chatId: number, i: number, msgId?: number) {
  const L = await kmBranchList(), b = L[i];
  if (!b) return kmBranches(chatId, msgId);
  const eb = await eduBranchOptions();
  await sendOrEdit(chatId, msgId, `🏢 <b>${esc(b.name)}</b>\n🔗 Edutizim: <b>${b.edu ? esc(eb.find(e => e.id === b.edu)?.name || b.edu) : 'bog‘lanmagan'}</b>\n\nEdutizimdagi qaysi filialga mos?`,
    { inline_keyboard: [...eb.slice(0, 8).map((e, j) => [ib(`${b.edu === e.id ? '✅ ' : ''}🔗 ${e.name}`, `trsbe:${i}:${j}`)]), [ib(`${!b.edu ? '✅ ' : ''}Edutizimda yo‘q`, `trsbe:${i}:-`)],
      [ib('✏️ Nomini o‘zgartirish', `trsbr:${i}`), ib('🗑 O‘chirish', `trsbd:${i}`)], [ib('⬅️ Filiallar', 'trsb')]] });
}
async function kmBranchCb(chatId: number, t: Teacher, k: string, a: string, b: string, msgId?: number) {
  const L = [...(await kmBranchList())];
  if (k === 'trsb') { await setSession(chatId, null); return kmBranches(chatId, msgId); }
  if (k === 'trsba') { await setSession(chatId, 'km_bra', { back: 'trs' }); return sendOrEdit(chatId, msgId, KM_SET_ASK.km_bra, { inline_keyboard: [[ib('⬅️ Filiallar', 'trsb')]] }); }
  if (k === 'trsbr') { await setSession(chatId, 'km_brn', { back: 'trs', bi: Number(a) }); return sendOrEdit(chatId, msgId, KM_SET_ASK.km_brn, { inline_keyboard: [[ib('⬅️ Filiallar', 'trsb')]] }); }
  if (k === 'trsbv') return kmBranchView(chatId, Number(a), msgId);
  if (k === 'trsbe') {
    const x = L[Number(a)]; if (!x) return kmBranches(chatId, msgId);
    const eb = await eduBranchOptions();
    L[Number(a)] = { ...x, edu: b === '-' ? null : eb[Number(b)]?.id || x.edu };
    await setSettingNow('kmBranches', L);
    return kmBranchView(chatId, Number(a), msgId);
  }
  if (k === 'trsbd') {
    const x = L[Number(a)]; if (!x) return kmBranches(chatId, msgId);
    const sched = (await getSetting<Record<string, any>>('mockSchedule', {})) || {};
    const used = Object.values(sched).some((v: any) => v?.branch === x.key) || (Number(a) === 0 && Object.values(sched).some((v: any) => !v?.branch));
    if (used || L.length < 2) return kmBranches(chatId, msgId, `⚠️ <b>${esc(x.name)}</b> o‘chirilmadi — ${L.length < 2 ? 'kamida bitta filial bo‘lishi kerak' : 'unga tegishli sessiya bor'}.`);
    L.splice(Number(a), 1); await setSettingNow('kmBranches', L);
    return kmBranches(chatId, msgId, `🗑 <b>${esc(x.name)}</b> o‘chirildi.`);
  }
  if (k === 'trsbp' || k === 'trsbs') {
    if (k === 'trsbp') return sendOrEdit(chatId, msgId, `🏢 <b>${esc(await teacherSession(t))}</b> qaysi filialda o‘tadi?`, { inline_keyboard: [...L.slice(0, 10).map((x, i) => [ib(`🏢 ${x.name}`, `trsbs:${i}`)]), [ib('⬅️ Sozlamalar', 'trs')]] });
    const x = L[Number(a)], session = await teacherSession(t);
    if (!x || !session) return kmSettings(chatId, t, msgId);
    const sched = (await getSetting<Record<string, any>>('mockSchedule', {})) || {};
    sched[session] = { ...(sched[session] || {}), branch: x.key, ...(!sched[session]?.place ? { place: `${x.name} filiali` } : {}) };
    await setSettingNow('mockSchedule', sched);
    return kmSettings(chatId, t, msgId, `✅ ${esc(session)} → 🏢 <b>${esc(x.name)}</b>`);
  }
}
// Joriy sessiyani saqlash: menejer (yoki ustoz nomidan ishlayotgan menejer) — crm_km_managers, ustoz — crm_exam_teachers
async function setActorSession(t: Teacher, session: string | null) {
  if (t.mgr && (t.acting || !t.edu_teacher_id)) await admin.from('crm_km_managers').upsert({ tg_id: t.tg_id, acting_teacher: t.acting ? t.edu_teacher_id : null, acting_name: t.acting || null, session, updated_at: new Date().toISOString() });
  else await admin.from('crm_exam_teachers').update({ session, updated_at: new Date().toISOString() }).eq('tg_id', t.tg_id);
}
async function kmSessionPick(chatId: number, t: Teacher, msgId?: number) {
  const ss = await getSetting<string[]>('mockSessions', []);
  const cur = await teacherSession(t);
  const bn: string[] = []; for (const x of ss.slice(0, 12)) bn.push((await sessionBranch(x)).name);
  await sendOrEdit(chatId, msgId, '🗓 Qaysi sessiya bilan ishlaysiz? (ro‘yxat, SMS, Excel shu sessiya bo‘yicha)', { inline_keyboard: [...ss.slice(0, 12).map((x, i) => [ib(`${x === cur ? '✅ ' : ''}${x} · ${bn[i]}`.slice(0, 64), `trsx:${i}`)]), [ib('⬅️ Sozlamalar', 'trs')]] });
}
// 🔄 Ro'yxat raqamlarini Edutizim'dan yangilash (Edutizim'dan faqat o'qiladi): ota-ona raqami bo'lmasa — o'quvchi raqami
async function kmRefreshPhones(chatId: number, t: Teacher, msgId?: number) {
  const session = await teacherSession(t);
  await sendOrEdit(chatId, msgId, '⏳ Edutizim’dan raqamlar olinmoqda…', { inline_keyboard: [] });
  const r = await edu('regPhones', { session, by: `bot · ${t.full_name}` }).catch(e => ({ ok: false, error: String(e) }));
  const kb: any[] = (r?.noPhone || []).slice(0, 15).map((x: any) => [ib(`📵 ${shortName(x.name)} · KM-${x.id}`, `tre:${x.id}`)]);
  kb.push([ib('📋 Xonalar', 'trl')]);
  await sendOrEdit(chatId, msgId, r?.ok
    ? `🔄 <b>Raqamlar yangilandi</b> · ${esc(r.session || session)}\n\n🔎 Tekshirildi: <b>${r.checked}</b> (Edutizim’dan jonli: ${r.live})\n✏️ Yangilandi: <b>${r.updated}</b>\n👨‍👩‍👧 Ota-ona raqami bor: ${r.parentFound}\n📱 Ota-ona raqami yo‘q → o‘quvchi raqami qo‘yildi: ${r.fromStudent}\n` +
      ((r.noPhone || []).length ? `\n📵 Edutizim’da umuman raqami yo‘q: <b>${r.noPhone.length}</b> — Edutizim’ga raqam kiriting yoki arizada 📞 qo‘lda kiriting.` : '\n✅ Hamma o‘quvchida kamida bitta raqam bor.')
    : `⚠️ Yangilab bo‘lmadi: ${esc(r?.error || 'xato')}`, { inline_keyboard: kb });
}
// ⏳ Daraja kutilmoqda: ikkinchi fan darajasi belgilanmagan arizalar (CRM'ga tushmagan) — menejer ko'radi, o'zi belgilaydi yoki ustozga yuboradi
const missingSubj = (r: any) => {
  const o = secondOptions(r);
  if (!o) return '—';
  const s = o.slot === 1 ? r.subject1 : r.subject2;
  return s ? `${SUBJ_ICON[s] || ''} ${s}` : (o.slot === 1 ? '1-fan (Matematika/Rus tili)' : '2-fan');
};
const doneSubj = (r: any) => [r.level_by ? `${SUBJ_ICON[r.subject1] || ''} ${r.subject1}: ${r.level}` : '', r.level2_by ? `${SUBJ_ICON[r.subject2] || ''} ${r.subject2}: ${r.level2}` : ''].filter(Boolean).join(' · ') || '—';
async function kmPending(chatId: number, t: Teacher, page: number, msgId?: number) {
  const c = await roomsCtx(t);
  const rs = c.pend;
  const PS = 20, pages = Math.max(1, Math.ceil(rs.length / PS)), pg = Math.min(Math.max(0, page), pages - 1);
  const part = rs.slice(pg * PS, pg * PS + PS);
  const kb: any[] = part.map(r => [ib(`⏳ ${shortName(r.full_name, 24)} · ${String(r.grade || '').replace('-sinf', '')}${Object.keys(r.asked || {}).length ? ' 📨' : ''}`, `tre:${r.id}`)]);
  kb.push(...pager(pg, pages, p => `trp:${p}`));
  kb.push([ib('⬅️ Xonalar', 'trl')]);
  await sendOrEdit(chatId, msgId, rs.length
    ? `⏳ <b>Daraja kutilmoqda</b> (${rs.length}) · ${esc(c.session)}\nBu arizalar CRM’ga tushmagan va SMS olmaydi — bitta fan darajasi belgilanmagan.\n\n` +
      part.map((r, i) => `${pg * PS + i + 1}. <b>${esc(shortName(r.full_name, 30))}</b> · ${esc(r.grade || '')}\n   ✅ ${esc(doneSubj(r))}\n   ❓ ${esc(missingSubj(r))}${Object.keys(r.asked || {}).length ? ' · 📨 so‘ralgan' : ''} · 👩‍🏫 ${esc(r.teacher || '—')}`).join('\n') +
      '\n\nO‘quvchini tanlang: darajani o‘zingiz belgilang yoki ustozga yuboring.'
    : '✅ Daraja kutayotgan ariza yo‘q.', { inline_keyboard: kb });
}
async function kmPendCard(chatId: number, t: Teacher, r: any, msgId?: number, note = '') {
  const links = r.edu_student_id ? await eduLinks(null, r.edu_student_id) : [];
  const others = await otherTeachers(r, links, null).catch(() => [] as Other[]);
  const opt = secondOptions(r);
  const kb: any[] = (opt?.codes || []).map(cd => [ib(`${SUBJ_ICON[SUBJ_BY_CODE[cd]] || ''} ${SUBJ_BY_CODE[cd]} · 🟢 Oson`, `trlv:${r.id}:${cd}:O`), ib('🔴 Qiyin', `trlv:${r.id}:${cd}:Q`)]);
  if (others.some(o => o.chats.length)) kb.push([ib(others.some(o => o.chats.length && o.asked) ? '📨 Ustozga qayta yuborish' : '📨 Ustozga yuborish', `trsk:${r.id}`)]);
  kb.push([ib('❌ Bekor qilish', `trx:${r.id}`), ib('🗑 O‘chirish', `trdel:${r.id}`)]);
  kb.push([ib('⬅️ Daraja kutilmoqda', 'trp:0'), ib('📋 Xonalar', 'trl')]);
  const ot = others.map(o => `\n${SUBJ_ICON[o.subject] || ''} ${esc(o.subject)} ustozi: ${esc(o.teacher)} ${o.chats.length ? (o.asked ? '· 📨 so‘rov yuborilgan' : '· botda ✅') : '· botga ulanmagan ❌'}`).join('');
  await sendOrEdit(chatId, msgId,
    `${note ? note + '\n\n' : ''}⏳ <b>${esc(r.full_name)}</b> · KM-${r.id}\n🎓 ${esc(r.grade || '—')} · 🚪 ${esc(r.room || NAV)} · ${esc(r.status)}\n` +
    `✅ ${esc(doneSubj(r))}\n❓ Belgilanmagan: <b>${esc(missingSubj(r))}</b>\n👩‍🏫 ${esc(r.teacher || '—')}\n👨‍👩‍👧 ${esc(r.parent_name || '')} ${esc(r.phone || r.student_phone || 'raqam yo‘q')}${r.phone_src === 'student' || (!r.phone && r.student_phone) ? ' (o‘quvchi raqami)' : ''}${ot}` +
    `\n\n👇 Darajani belgilasangiz ariza CRM’ga tushadi.`, { inline_keyboard: kb });
}
// Menejer etishmayotgan fan darajasini o'zi belgilaydi
async function kmMgrLevel(chatId: number, t: Teacher, id: number, code: string, L: string, msgId?: number) {
  const subject = SUBJ_BY_CODE[code], level = L === 'Q' ? 'Qiyin' : 'Oson';
  const { data: reg } = await admin.from('crm_mock_registrations').select(REG_T).eq('id', id).maybeSingle();
  if (!reg || !subject) return kmPending(chatId, t, 0, msgId);
  const opt = secondOptions(reg);
  if (!opt || !opt.codes.includes(code)) return kmRegCard(chatId, t, id, msgId, 'ℹ️ Bu fan o‘rni allaqachon belgilangan.');
  const by = `${t.full_name} (menejer)`.replace(' (menejer) (menejer)', ' (menejer)');
  const patch: Record<string, unknown> = opt.slot === 1 ? { subject1: subject, level, level_by: by } : { subject2: subject, level2: level, level2_by: by };
  const after = { ...reg, ...patch };
  patch.teacher = [...new Set([after.level_by, after.level2_by].filter(Boolean))].join(', ');
  if (kmComplete(after) && (!reg.room || reg.room === NAV)) patch.room = await pickRoom(reg.session, reg.edu_student_id);
  const { error } = await admin.from('crm_mock_registrations').update(patch).eq('id', id);
  if (error) return kmRegCard(chatId, t, id, msgId, '⚠️ Saqlanmadi: ' + esc(error.message));
  Object.assign(reg, patch);
  const done = await kmSync(reg);
  await kmRegCard(chatId, t, id, msgId, `✅ ${SUBJ_ICON[subject] || ''} ${esc(subject)}: <b>${level}</b>${done ? ' · ariza CRM’ga tushdi' : ''}`);
}
// Menejer: etishmayotgan fan ustoziga so'rov yuborish
async function kmMgrAsk(chatId: number, t: Teacher, id: number, msgId?: number) {
  const { data: reg } = await admin.from('crm_mock_registrations').select(REG_T).eq('id', id).maybeSingle();
  if (!reg) return kmPending(chatId, t, 0, msgId);
  const links = reg.edu_student_id ? await eduLinks(null, reg.edu_student_id) : [];
  const ready = (await otherTeachers(reg, links, null)).filter(o => o.chats.length);
  if (!ready.length) return kmRegCard(chatId, t, id, msgId, '⚠️ Ustoz botga ulanmagan — darajani o‘zingiz belgilang.');
  for (const o of ready) for (const c of o.chats) await sendAsk(c, [{ reg, o }], `📨 Menejer <b>${esc(t.full_name)}</b> so‘rayapti (✅ ${esc(doneSubj(reg))}).`);
  await markAsked(reg, ready.map(o => o.subject), t.full_name);
  await kmRegCard(chatId, t, id, msgId, `📨 Yuborildi: ${ready.map(o => `${esc(o.subject)} — ${esc(o.teacher)}`).join('; ')}`);
}
// 🗑 Arizani butunlay o'chirish: menejer — istalganini, Kids ustozi — faqat o'z Kids guruhidagi o'quvchinikini (2-fan ustozi emas)
async function canManageReg(t: Teacher, reg: any) {
  if (t.mgr) return true;
  if (!reg?.edu_student_id || !t.edu_teacher_id) return false;
  await loadKidsTeachers();
  return (await eduLinks(null, reg.edu_student_id)).some(l => l.teacher_id === t.edu_teacher_id && isKidsLink(l));
}
async function kmDeleteAsk(chatId: number, t: Teacher, id: number, yes: string, no: string, msgId?: number) {
  const { data: r } = await admin.from('crm_mock_registrations').select('id,full_name,room,session,edu_student_id').eq('id', id).maybeSingle();
  if (!r) return sendOrEdit(chatId, msgId, 'Ariza topilmadi (allaqachon o‘chirilgan bo‘lishi mumkin).', { inline_keyboard: [[ib('⬅️ Orqaga', no)]] });
  if (!(await canManageReg(t, r))) return sendOrEdit(chatId, msgId, '⛔ Arizani faqat o‘quvchining Kids guruhi ustozi yoki menejer o‘chiradi.', { inline_keyboard: [[ib('⬅️ Orqaga', no)]] });
  await sendOrEdit(chatId, msgId, `🗑 <b>${esc(r.full_name)}</b> (KM-${r.id}, ${esc(r.room)}, ${esc(r.session)}) arizasi <b>bazadan butunlay o‘chirilsinmi?</b>\nQaytarib bo‘lmaydi. Faqat vaqtincha chiqarish kerak bo‘lsa — “Bekor” qiling.`,
    { inline_keyboard: [[ib('🗑 Ha, o‘chirish', yes), ib('⬅️ Yo‘q', no)]] });
}
// ❌ Ustoz (yoki menejer) arizani bekor qiladi — CRM'da "Bekor", qayta belgilansa yangi ariza ochiladi
async function kmCancelAskT(chatId: number, t: Teacher, id: number, msgId?: number) {
  const { data: r } = await admin.from('crm_mock_registrations').select('id,full_name,room,session,status,edu_student_id').eq('id', id).maybeSingle();
  const back = { inline_keyboard: [[ib('⬅️ Ro‘yxat', 'tm:u:0')]] };
  if (!r || r.status === 'Bekor') return sendOrEdit(chatId, msgId, 'Ariza topilmadi yoki allaqachon bekor qilingan.', back);
  if (!(await canManageReg(t, r))) return sendOrEdit(chatId, msgId, '⛔ Arizani faqat o‘quvchining Kids guruhi ustozi yoki menejer bekor qiladi.', back);
  await sendOrEdit(chatId, msgId, `❌ <b>${esc(r.full_name)}</b> (KM-${r.id}, ${esc(r.room)}) arizasi <b>bekor qilinsinmi?</b>\nCRM’da “Bekor” bo‘ladi. Keyin qayta belgilasangiz — yangi ariza ochiladi.`,
    { inline_keyboard: [[ib('✅ Ha, bekor qilish', `tcxy:${id}`), ib('⬅️ Yo‘q', 'tm:u:0')]] });
}
const cancelNote = (t: Teacher, r: any) => notifyAdmin(`❌ Kids Mock arizasi bekor qilindi: <b>${esc(r.full_name)}</b> · KM-${r.id} · ${esc(r.room)} · ${esc(r.session)}\n👤 ${esc(t.mgr ? `${t.mgr} (menejer)` : t.full_name)}`);
async function kmRegCancel(t: Teacher, id: number): Promise<{ ok: boolean; text: string }> {
  const { data: r } = await admin.from('crm_mock_registrations').select('id,full_name,room,session,status,edu_student_id').eq('id', id).maybeSingle();
  if (!r || r.status === 'Bekor') return { ok: false, text: 'Ariza topilmadi yoki allaqachon bekor qilingan.' };
  if (!(await canManageReg(t, r))) return { ok: false, text: '⛔ Arizani faqat o‘quvchining Kids guruhi ustozi yoki menejer bekor qiladi.' };
  const { error } = await admin.from('crm_mock_registrations').update({ status: 'Bekor' }).eq('id', id);
  if (error) return { ok: false, text: '⚠️ Saqlanmadi: ' + esc(error.message) };
  await cancelNote(t, r);
  return { ok: true, text: `❌ <b>${esc(r.full_name)}</b> (KM-${id}) arizasi bekor qilindi.` };
}
async function kmRegDelete(t: Teacher, id: number): Promise<{ ok: boolean; text: string }> {
  const { data: r } = await admin.from('crm_mock_registrations').select('id,full_name,room,session,edu_student_id').eq('id', id).maybeSingle();
  if (!r) return { ok: false, text: 'Ariza topilmadi (allaqachon o‘chirilgan bo‘lishi mumkin).' };
  if (!(await canManageReg(t, r))) return { ok: false, text: '⛔ Arizani faqat o‘quvchining Kids guruhi ustozi yoki menejer o‘chiradi.' };
  const { data: res } = await admin.from('crm_mock_students').select('id').eq('data->>regId', String(id)).limit(1);
  if (res?.length) return { ok: false, text: `⚠️ KM-${id} ning imtihon natijasi kiritilgan — o‘chirib bo‘lmaydi. Kerak bo‘lsa “Bekor” qiling.` };
  const { error } = await admin.from('crm_mock_registrations').delete().eq('id', id);
  if (error) return { ok: false, text: '⚠️ O‘chirib bo‘lmadi: ' + esc(error.message) };
  const by = t.mgr ? `${t.mgr} (menejer)` : t.full_name;
  await notifyAdmin(`🗑 Kids Mock arizasi o‘chirildi: <b>${esc(r.full_name)}</b> · KM-${id} · ${esc(r.room)} · ${esc(r.session)}\n👤 ${esc(by)}`);
  return { ok: true, text: `🗑 <b>${esc(r.full_name)}</b> (KM-${id}) arizasi o‘chirildi.` };
}

// Ota-onalar endi o'zi yozilmaydi: Kids Mock'ga o'quvchini uning Kids guruhi ustozi ro'yxatga oladi
async function startReg(chatId: number) {
  await setSession(chatId, null);
  await send(chatId,
    '🧒 <b>Kids Mock</b>\n\nRo‘yxatga olishni endi farzandingizning <b>Kids guruhi ustozi</b> qiladi (2–8-sinf o‘quvchilari): ism va raqam Edutizim’dan olinadi, ikkala fan darajasini ustozlar belgilaydi.\n\n' +
    'Ro‘yxatga olingach shu raqamga bog‘langan arizangiz “📋 Arizalarim”da ko‘rinadi. Savollar bo‘lsa: /aloqa', { reply_markup: MENU });
}

async function askGrade(chatId: number) {
  const rows = [];
  for (let i = 1; i <= 11; i += 4) {
    rows.push([i, i + 1, i + 2, i + 3].filter(n => n <= 11).map(n => ({ text: `${n}-sinf`, callback_data: `g:${n}` })));
  }
  rows.push([{ text: 'Maktabgacha', callback_data: 'g:0' }]);
  await send(chatId, 'Nechanchi sinfda o‘qiydi?', { reply_markup: { inline_keyboard: rows } });
}

async function askSubject(chatId: number) {
  await send(chatId, '📚 Kids Mock’da <b>1-fan</b> qaysi bo‘ladi?', {
    reply_markup: { inline_keyboard: [[{ text: '📐 Matematika', callback_data: 'sb:MAT' }, { text: '🇷🇺 Rus tili', callback_data: 'sb:RUS' }]] }
  });
}

async function askLevel(chatId: number, subject: string) {
  await send(chatId, `📚 1-fan: <b>${esc(subject)}</b>\nQaysi daraja?`, {
    reply_markup: { inline_keyboard: [[{ text: '🟢 Oson', callback_data: 'lv:OSON' }, { text: '🔴 Qiyin', callback_data: 'lv:QIYIN' }]] }
  });
}

async function askSubject2(chatId: number, subject1: string) {
  const btns = Object.entries(SUBJECTS2).filter(([, v]) => v !== subject1)
    .map(([k, v]) => ({ text: `${k === 'ENG' ? '🇬🇧' : k === 'RUS' ? '🇷🇺' : '📐'} ${v}`, callback_data: `sb2:${k}` }));
  await send(chatId, `📚 1-fan: <b>${esc(subject1)}</b>\n<b>2-fan</b> qaysi bo‘ladi?`, { reply_markup: { inline_keyboard: [btns] } });
}

async function askLevel2(chatId: number, subject2: string) {
  await send(chatId, `📚 2-fan: <b>${esc(subject2)}</b>\nQaysi daraja?`, {
    reply_markup: { inline_keyboard: [[{ text: '🟢 Oson', callback_data: 'lv2:OSON' }, { text: '🔴 Qiyin', callback_data: 'lv2:QIYIN' }]] }
  });
}

async function askTeacher(chatId: number) {
  await send(chatId, '👩‍🏫 Farzandingizning <b>o‘qituvchisi</b> kim? (familiya va ismini yozing yoki o‘tkazib yuboring)', { reply_markup: SKIP_KB });
}

async function askPhone(chatId: number) {
  await send(chatId, 'Ota-ona telefon raqamini yuboring (pastdagi tugma yoki +998 90 123 45 67 ko‘rinishida):', {
    reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }], [{ text: BTN_CANCEL }]], resize_keyboard: true, one_time_keyboard: true }
  });
}

async function askSession(chatId: number, s: Session) {
  const sessions = await cachedSetting<string[]>('mockSessions', ['2026-11 (Noyabr Mock)']);
  if (sessions.length <= 1) return finishReg(chatId, s, sessions[0] || '');
  await setSession(chatId, 'reg_session', s.data);
  await send(chatId, 'Qaysi imtihon sessiyasiga yozilasiz?', {
    reply_markup: { inline_keyboard: sessions.map((x, i) => [{ text: x, callback_data: `s:${i}` }]) }
  });
}

async function finishReg(chatId: number, s: Session, session: string, username = '') {
  const d = s.data;
  const { data: dup } = await admin.from('crm_mock_registrations').select('id,room').eq('session', session).eq('phone', d.phone).ilike('full_name', d.name).maybeSingle();
  if (dup) {
    await setSession(chatId, null);
    await send(chatId, `ℹ️ <b>${esc(d.name)}</b> allaqachon ro‘yxatdan o‘tgan.\nSessiya: ${esc(session)}\nXona: <b>${esc(dup.room)}</b>`, { reply_markup: MENU });
    return;
  }
  // 🔗 Edutizim: telefon + ism bo'yicha o'quvchini topish. Ustoz allaqachon ariza ochgan bo'lsa — o'shanga qo'shiladi
  const eduSt = await matchEduStudent(d.phone, d.name).catch(() => null);
  if (eduSt) {
    const { data: ex } = await admin.from('crm_mock_registrations').select(REG_T).eq('session', session).eq('edu_student_id', eduSt.id).neq('status', 'Bekor').maybeSingle();
    if (ex) {
      if (ex.chat_id && ex.chat_id !== chatId) {
        await setSession(chatId, null);
        await send(chatId, `ℹ️ <b>${esc(d.name)}</b> allaqachon ro‘yxatdan o‘tgan.\nSessiya: ${esc(session)}\nXona: <b>${esc(ex.room)}</b>`, { reply_markup: MENU });
        return;
      }
      const patch: Record<string, unknown> = { chat_id: chatId, tg_username: username || d.username || null, grade: d.grade, phone: d.phone };
      if (!ex.subject1) Object.assign(patch, { subject1: d.subject1 || 'Matematika', level: d.level || 'Oson' });
      const s1 = (patch.subject1 as string) || ex.subject1;
      if (!ex.subject2 && (d.subject2 || 'Ingliz tili') !== s1) Object.assign(patch, { subject2: d.subject2 || 'Ingliz tili', level2: d.level2 || 'Oson' });
      await admin.from('crm_mock_registrations').update(patch).eq('id', ex.id);
      const r2 = { ...ex, ...patch };
      await setSession(chatId, null);
      const tag = (by?: string | null) => (by ? ` — 👩‍🏫 ${esc(by)}` : '');
      await send(chatId,
        `✅ Ro‘yxatdan o‘tdingiz!\n\n👤 ${esc(r2.full_name)}\n🏫 ${esc(d.grade)}\n📚 ${esc(r2.subject1 || '—')} (${esc(r2.level || '—')})${tag(r2.level_by)}\n📚 ${esc(r2.subject2 || '—')} (${esc(r2.level2 || '—')})${tag(r2.level2_by)}\n🗓 ${esc(session)}\n🚪 Xona: <b>${esc(r2.room)}</b>\n🔖 Ariza raqami: <b>KM-${ex.id}</b>\n\nUstoz belgilagan daraja saqlandi. Imtihondan 1 kun va 2 soat oldin eslatma yuboramiz.`,
        { reply_markup: MENU });
      await askOtherTeachers(r2, await eduLinks(null, eduSt.id), null, '📝 Ota-ona Telegram bot orqali ro‘yxatdan o‘tkazdi.').catch(e => console.error('askTeachers', e));
      return;
    }
  }
  const room = await pickRoom(session);
  const { data: reg } = await admin.from('crm_mock_registrations').insert({
    chat_id: chatId, tg_username: username || d.username || null, full_name: d.name, grade: d.grade, phone: d.phone, session, room,
    subject1: d.subject1 || 'Matematika', level: d.level || 'Oson', subject2: d.subject2 || 'Ingliz tili', level2: d.level2 || 'Oson', teacher: d.teacher || null,
    edu_student_id: eduSt?.id || null
  }).select(REG_T).single();
  await setSession(chatId, null);
  if (eduSt && reg) {
    const links = await eduLinks(null, eduSt.id);
    if (links.length) await askOtherTeachers(reg, links, null, `📝 Ota-ona ro‘yxatdan o‘tkazdi: ${esc(reg.subject1)} (${esc(reg.level)}) + ${esc(reg.subject2)} (${esc(reg.level2)}). Ustoz darajasi ota-ona tanlovidan ustun turadi.`).catch(e => console.error('askTeachers', e));
  }
  const sch = (await cachedSetting<Record<string, any>>('mockSchedule', {}))?.[session];
  const when = sch?.date ? `\n⏰ ${esc(sch.date.split('-').reverse().join('.'))}, soat ${esc(sch.time || '09:00')}${sch.place ? `\n📍 ${esc(sch.place)}` : ''}` : '';
  await send(chatId,
    `✅ Ro‘yxatdan o‘tdingiz!\n\n👤 ${esc(d.name)}\n🏫 ${esc(d.grade)}\n📚 ${esc(d.subject1 || 'Matematika')} (${esc(d.level || 'Oson')}) + ${esc(d.subject2 || 'Ingliz tili')} (${esc(d.level2 || 'Oson')})${d.teacher ? `\n👩‍🏫 ${esc(d.teacher)}` : ''}\n📱 ${esc(d.phone)}\n🗓 ${esc(session)}\n🚪 Xona: <b>${esc(room)}</b>${when}\n🔖 Ariza raqami: <b>KM-${reg?.id ?? ''}</b>\n\nImtihondan 1 kun va 2 soat oldin eslatma yuboramiz. Imtihon kuni shu xabarni ko‘rsating.`,
    { reply_markup: MENU });
  await notifyAdmin(`🧒 Yangi Kids Mock arizasi: <b>${esc(d.name)}</b> · ${esc(d.grade)} · ${esc(d.subject1 || 'Matematika')} (${esc(d.level || 'Oson')}) + ${esc(d.subject2 || 'Ingliz tili')} (${esc(d.level2 || 'Oson')})${d.teacher ? ` · 👩‍🏫 ${esc(d.teacher)}` : ''} · ${esc(d.phone)} · ${esc(room)}`);
}


// ---------------------------------------------------------
// /natija — farzand natijasi (ism yoki telefon bo'yicha)
// ---------------------------------------------------------
type Lookup = { id: number; full_name: string; class_name: string; school_name: string; score: number; grade_key: string; rank: number; total: number };

async function lookup(q: string): Promise<Lookup[]> {
  const { data } = await admin.rpc('crm_parent_lookup', { p_query: q });
  return (data as Lookup[]) || [];
}

function resultLine(r: Lookup) {
  const p = PRIZES[r.rank];
  return `👤 <b>${esc(r.full_name)}</b> — ${esc(r.class_name)}, ${esc(r.school_name)}\n` +
    `   Ball: <b>${r.score}</b> · ${esc(r.grade_key)} orasida <b>#${r.rank}</b> / ${r.total}` +
    (p ? `\n   ${r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : '🥉'} <b>${p.tier}</b> — ${money(p.amount)} chegirma kartasi` : '');
}

async function startResult(chatId: number) {
  await setSession(chatId, 'natija_q', {});
  await send(chatId, '🏆 Farzandingizning <b>ism-familiyasini</b> (kamida 4 harf) yoki <b>telefon raqamini</b> yozing:', { reply_markup: CANCEL_KB });
}

async function answerResult(chatId: number, q: string) {
  const digits = q.replace(/\D/g, '');
  if (q.trim().length < 4 && digits.length < 9) return void send(chatId, 'Kamida 4 harf yoki to‘liq telefon raqamini yozing.');
  const rows = await lookup(q);
  await setSession(chatId, null);
  if (!rows.length) {
    await send(chatId, '😕 Mos o‘quvchi topilmadi. Ism-familiyani to‘liqroq yoki boshqa telefon raqamini yozib ko‘ring: /natija', { reply_markup: MENU });
    return;
  }
  const top = rows.some(r => r.rank <= 3);
  await send(chatId, `📊 Natijalar (${rows.length}):\n\n${rows.map(resultLine).join('\n\n')}` +
    (top ? '\n\n🏅 Yutuqli kartani olish uchun: /karta' : ''), { reply_markup: MENU });
}

// ---------------------------------------------------------
// /karta — tasdiqlangan telefon orqali yutuqli karta rasmi
// ---------------------------------------------------------
async function startCard(chatId: number) {
  await setSession(chatId, 'karta_phone', {});
  await send(chatId, '🏅 Yutuqli kartani olish uchun pastdagi tugma orqali <b>o‘z telefon raqamingizni</b> yuboring. Raqam CRM’dagi ota-ona raqami bilan solishtiriladi.', {
    reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }], [{ text: BTN_CANCEL }]], resize_keyboard: true, one_time_keyboard: true }
  });
}

async function sendPhotoBytes(chatId: number, png: Uint8Array, caption: string) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('photo', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'karta.png');
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  return tg(await token(), 'sendPhoto', form);
}

async function answerCard(chatId: number, m: any) {
  const c = m.contact;
  if (!c) return void send(chatId, '📱 Iltimos, pastdagi <b>“Raqamni yuborish”</b> tugmasini bosing.');
  if (c.user_id && m.from?.id && c.user_id !== m.from.id) return void send(chatId, '⚠️ Faqat o‘zingizning raqamingizni yuboring (tugma orqali).');
  const digits = String(c.phone_number || '').replace(/\D/g, '');
  await setSession(chatId, null);
  const rows = (await lookup(digits)).filter(r => String(r.full_name || '').length);
  if (!rows.length) {
    await send(chatId, '😕 Bu raqam CRM’dagi o‘quvchilar ota-onasi raqamlari orasida topilmadi. Maktab yoki markaz administratoriga murojaat qiling: /aloqa', { reply_markup: MENU });
    return;
  }
  const winners = rows.filter(r => r.rank >= 1 && r.rank <= 3);
  if (!winners.length) {
    await send(chatId, `Farzandingiz hozircha parallel TOP-3 da emas:\n\n${rows.map(resultLine).join('\n\n')}\n\nKeyingi bosqichda albatta! 💪`, { reply_markup: MENU });
    return;
  }
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'upload_photo' });
  for (const w of winners) {
    const png = await cardPng({ id: w.id, fullName: w.full_name, className: w.class_name, schoolName: w.school_name, gradeKey: w.grade_key, rank: w.rank });
    const p = PRIZES[w.rank];
    await sendPhotoBytes(chatId, png,
      `🏆 <b>${esc(w.full_name)}</b> (${esc(w.class_name)}, ${esc(w.school_name)})\n${p.tier}\nKarta: <b>${money(p.amount)}</b>\nKod: <code>${promoCode(w.id)}</code>\n⏳ 2 oy davomida amal qiladi`);
  }
  await send(chatId, 'Kartani kassada ko‘rsating yoki promo-kodni ayting. 🎉', { reply_markup: MENU });
  await notifyAdmin(`🏅 Karta olindi (bot): ${winners.map(w => esc(w.full_name)).join(', ')}`);
}

// ---------------------------------------------------------
// /mening — shu Telegram hisobidan yuborilganlar
// ---------------------------------------------------------
async function answerMine(chatId: number) {
  const [{ data: regs }, { data: subs }] = await Promise.all([
    admin.from('crm_mock_registrations').select('id,full_name,grade,session,room,status,created_at,subject1,level,subject2,level2').eq('chat_id', chatId).order('created_at', { ascending: false }).limit(10),
    admin.from('crm_omr_submissions').select('student_name,test_code,correct,score,created_at').eq('chat_id', chatId).order('created_at', { ascending: false }).limit(10)
  ]);
  const d = (t: string) => new Date(t).toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' });
  const parts = [];
  parts.push(regs?.length
    ? '🧒 <b>Kids Mock arizalari:</b>\n' + regs.map(r => `• KM-${r.id} — ${esc(r.full_name)} (${esc(r.grade)}) · ${esc(r.subject1 || 'Matematika')} ${esc(r.level || '')} + ${esc(r.subject2 || 'Ingliz tili')} ${esc(r.level2 || '')}\n   ${esc(r.session)} · 🚪 ${esc(r.room)} · <b>${esc(r.status)}</b>`).join('\n')
    : '🧒 Kids Mock arizalari yo‘q. Yozilish: ' + BTN_REG);
  parts.push(subs?.length
    ? '📝 <b>Tekshirilgan varaqlar:</b>\n' + subs.map(r => `• ${d(r.created_at)} — ${esc(r.student_name)} · ${esc(r.test_code)} · ${r.correct} ta to‘g‘ri · <b>${r.score}</b> ball`).join('\n')
    : '📝 Tekshirilgan varaqlar yo‘q.');
  await send(chatId, parts.join('\n\n'), { reply_markup: MENU });
}

// ---------------------------------------------------------
// /aloqa — markaz ma'lumoti (CRM'da tahrirlanadi)
// ---------------------------------------------------------
async function answerContact(chatId: number) {
  const info = await cachedSetting<string>('centerInfo', '');
  await send(chatId, info ? esc(info) : DEFAULT_CENTER, { reply_markup: MENU, disable_web_page_preview: true });
}

// ---------------------------------------------------------
// /hisobot — kunlik statistika (faqat admin chat/guruh)
// ---------------------------------------------------------
async function answerReport(chatId: number) {
  const adminChat = await getSecret('telegram_admin_chat_id');
  if (!adminChat || String(chatId) !== String(adminChat).trim()) {
    await send(chatId, '⛔ /hisobot faqat admin chatida ishlaydi. Admin chat ID CRM’dagi “🤖 Telegram Bot” bo‘limida kiritiladi.');
    return;
  }
  const now = new Date();
  const tz = 5 * 3600_000; // Asia/Tashkent
  const dayStart = new Date(Math.floor((now.getTime() + tz) / 86400_000) * 86400_000 - tz).toISOString();
  const cnt = async (q: any) => (await q).count ?? 0;
  const [regsToday, regsAll, subsToday, subsAllRows, students, schools, eduStudents, activeTests] = await Promise.all([
    cnt(admin.from('crm_mock_registrations').select('id', { count: 'exact', head: true }).gte('created_at', dayStart)),
    cnt(admin.from('crm_mock_registrations').select('id', { count: 'exact', head: true }).neq('status', 'Bekor')),
    cnt(admin.from('crm_omr_submissions').select('id', { count: 'exact', head: true }).gte('created_at', dayStart)),
    admin.from('crm_omr_submissions').select('score').gte('created_at', dayStart).limit(2000),
    cnt(admin.from('crm_students').select('id', { count: 'exact', head: true })),
    admin.from('crm_schools').select('id', { count: 'exact', head: true }),
    cnt(admin.from('crm_edu_students').select('id', { count: 'exact', head: true })),
    cnt(admin.from('crm_tests').select('code', { count: 'exact', head: true }).eq('active', true))
  ]);
  const scores = (subsAllRows.data || []).map((r: any) => Number(r.score) || 0);
  const avg = scores.length ? (scores.reduce((a: number, b: number) => a + b, 0) / scores.length).toFixed(1) : '—';
  const day = now.toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' });
  await send(chatId,
    `📊 <b>Kunlik hisobot</b> · ${day}\n\n` +
    `🧒 Kids Mock arizalari: bugun <b>${regsToday}</b> · jami faol <b>${regsAll}</b>\n` +
    `📝 Tekshirilgan varaqlar: bugun <b>${subsToday}</b> · o‘rtacha ball <b>${avg}</b>\n` +
    `📋 Faol testlar: <b>${activeTests}</b>\n` +
    `🏫 Maktablar: <b>${schools.count ?? 0}</b> · o‘quvchilar: <b>${students}</b>\n` +
    `🔗 Edutizim o‘quvchilari: <b>${eduStudents}</b>\n\n` + await kmCatStats((await mockSessions())[0] || ''));
}


// ---------------------------------------------------------
// 1-bo'lim: 🔑 Javoblar kaliti (faqat CRM'da e'lon qilingan testlar)
// ---------------------------------------------------------
async function startKeys(chatId: number) {
  const { data: tests } = await admin.from('crm_tests').select('code,title,num_questions,kind')
    .eq('answers_published', true).order('created_at', { ascending: false }).limit(20);
  if (!tests?.length) {
    await send(chatId, '🔑 Hozircha e’lon qilingan javoblar yo‘q. Imtihondan keyin javoblar shu yerda paydo bo‘ladi.', { reply_markup: SUB1 });
    return;
  }
  await send(chatId, '🔑 Qaysi imtihon javoblarini ko‘rasiz?', {
    reply_markup: { inline_keyboard: tests.map(t => [{ text: `${t.kind === 'mock' ? '🧒' : '🏫'} ${t.code} — ${t.title}`, callback_data: `k:${t.code}` }]) }
  });
}

async function showKey(chatId: number, code: string) {
  const { data: t } = await admin.from('crm_tests').select('*').eq('code', code).eq('answers_published', true).maybeSingle();
  if (!t) return void send(chatId, 'Bu test javoblari hali e’lon qilinmagan.', { reply_markup: SUB1 });
  const key = String(t.answer_key || '').toUpperCase();
  const cells = [...key].map((a, i) => `${String(i + 1).padStart(2, ' ')}-${a}`);
  const lines = [];
  for (let i = 0; i < cells.length; i += 5) lines.push(cells.slice(i, i + 5).join('  '));
  const split = Number(t.q1_count) ? `\n1-bo‘lim: 1–${t.q1_count} (${t.w1} ball) · 2-bo‘lim: ${Number(t.q1_count) + 1}–${t.num_questions} (${t.w2} ball)` : '';
  await send(chatId,
    `🔑 <b>${esc(t.title)}</b> (${esc(t.code)})\n${t.num_questions} ta savol${split}\n\n<pre>${esc(lines.join('\n'))}</pre>\n` +
    `📸 O‘z varag‘ingizni tekshirish: “${BTN_CHECK}”`, { reply_markup: SUB1 });
}

// ---------------------------------------------------------
// 3-bo'lim: 🏆 TOP-3 sovrindorlar (maktab -> parallel)
// ---------------------------------------------------------
async function startTop(chatId: number) {
  const { data: schools } = await admin.from('crm_schools').select('id,data').order('id');
  const list = (schools || []).map(s => ({ id: s.id as string, name: ((s.data as any)?.name || s.id) as string }));
  if (!list.length) return void send(chatId, 'Maktablar hali kiritilmagan.', { reply_markup: SUB3 });
  if (list.length === 1) return showGrades(chatId, list[0].id);
  await send(chatId, '🏫 Qaysi maktab natijalari?', {
    reply_markup: { inline_keyboard: list.map(s => [{ text: `🏫 ${s.name}`, callback_data: `ts:${s.id}` }]) }
  });
}

async function showGrades(chatId: number, school: string) {
  const { data: grades } = await admin.rpc('crm_school_grades', { p_school: school });
  const { data: sc } = await admin.from('crm_schools').select('data').eq('id', school).maybeSingle();
  const name = (sc?.data as any)?.name || school;
  if (!grades?.length) return void send(chatId, `🏫 ${esc(name)}: hali o‘quvchilar yo‘q.`, { reply_markup: SUB3 });
  const btns = (grades as any[]).map(g => ({ text: g.grade === 'x' ? 'Boshqa' : `${g.grade}-sinflar`, callback_data: `tg:${school}|${g.grade}` }));
  const rows = [];
  for (let i = 0; i < btns.length; i += 3) rows.push(btns.slice(i, i + 3));
  rows.push([{ text: '📋 Barcha parallellar TOP-3', callback_data: `tg:${school}|all` }]);
  await send(chatId, `🏫 <b>${esc(name)}</b> — qaysi parallel?`, { reply_markup: { inline_keyboard: rows } });
}

async function showTop(chatId: number, school: string, grade: string) {
  const { data: rows } = await admin.rpc('crm_top_list', { p_school: school, p_grade: grade === 'all' ? null : grade, p_limit: 3 });
  const { data: sc } = await admin.from('crm_schools').select('data').eq('id', school).maybeSingle();
  const name = (sc?.data as any)?.name || school;
  if (!rows?.length) return void send(chatId, 'Natijalar topilmadi.', { reply_markup: SUB3 });
  const medal = (r: number) => (r === 1 ? '🥇' : r === 2 ? '🥈' : '🥉');
  const groups: Record<string, any[]> = {};
  (rows as any[]).forEach(r => { (groups[r.grade_key] ||= []).push(r); });
  const body = Object.entries(groups).map(([g, list]) =>
    `<b>${esc(g)}</b> (${list[0].total} o‘quvchi)\n` + list.map(r =>
      `${medal(Number(r.rank))} ${esc(r.full_name)} — ${esc(r.class_name)} · <b>${r.score}</b> ball · ${money(PRIZES[Number(r.rank)].amount)}`).join('\n')
  ).join('\n\n');
  await send(chatId, `🏆 <b>${esc(name)} · TOP-3 sovrindorlar</b>\n\n${body}\n\n🔍 Farzandingiz o‘rnini bilish: “${BTN_RESULT}”\n🏅 Sovrindor kartasi: “${BTN_CARD}”`, { reply_markup: SUB3 });
}


// =========================================================
// 👮 NAZORATCHILAR: maktab testi natijalarini yuborish
// maktab → sinf raqami → sinf harfi → ism → o'quvchi tel (ixt.) → ota-ona tel (ixt.) → varaq
// =========================================================
async function getProctor(userId: number) {
  const { data } = await admin.from('crm_proctors').select('*').eq('tg_user_id', userId).eq('active', true).maybeSingle();
  return data;
}

async function startProctor(chatId: number, userId: number) {
  const p = await getProctor(userId);
  if (!p) {
    await setSession(chatId, 'pr_link', {});
    await send(chatId, '👮 <b>Nazoratchilar bo‘limi</b>\n\nBu bo‘lim faqat CRM’da ro‘yxatga olingan nazoratchi va ustozlar uchun. Kirish uchun pastdagi tugma orqali <b>telefon raqamingizni</b> yuboring.', {
      reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }], [{ text: BTN_CANCEL }]], resize_keyboard: true, one_time_keyboard: true }
    });
    return;
  }
  if (p.role === 'maktab') return schoolHome(chatId, userId);
  return prChooseSchool(chatId, p);
}

async function linkProctor(chatId: number, m: any) {
  const c = m.contact;
  if (!c) return void send(chatId, '📱 Pastdagi <b>“Raqamni yuborish”</b> tugmasini bosing.');
  if (!c.user_id || c.user_id !== m.from?.id) return void send(chatId, '⚠️ Faqat o‘zingizning raqamingizni tugma orqali yuboring.');
  const digits = String(c.phone_number || '').replace(/\D/g, '').slice(-9);
  const { data: p } = await admin.from('crm_proctors').select('*').eq('phone_digits', digits).eq('active', true).maybeSingle();
  if (!p) {
    await setSession(chatId, null);
    const name = [c.first_name, c.last_name].filter(Boolean).join(' ').trim() || m.from?.first_name || 'Nomaʼlum';
    const isNew = await addProctorRequest(m.from.id, { name, digits, username: m.from?.username || null, at: new Date().toISOString() });
    await send(chatId, '📨 Raqamingiz ro‘yxatda yo‘q — <b>ruxsat so‘rovi</b> administratorga yuborildi. Tasdiqlansa, shu yerga xabar keladi.', { reply_markup: MENU });
    if (isNew) await notifyAccessRequest(m.from.id, name, digits, m.from?.username);
    return;
  }
  await admin.from('crm_proctors').update({ tg_user_id: m.from.id, tg_username: m.from.username || null, linked_at: new Date().toISOString() }).eq('id', p.id);
  await send(chatId, `✅ Xush kelibsiz, <b>${esc(p.full_name)}</b>! (${PR_ROLE[p.role] || p.role})`, { reply_markup: { remove_keyboard: true } });
  await notifyAdmin(`👮 ${esc(p.full_name)} Telegram’ni bog‘ladi (@${esc(m.from?.username || '-')})`);
  if (p.role === 'maktab') return schoolHome(chatId, m.from.id);
  return prChooseSchool(chatId, p);
}

// 🎓 Ruxsat so'rovi: imtihon boti admin chatiga va Markaz botidagi top menejerlarga (ikkalasidan ham tasdiqlash mumkin)
async function notifyAccessRequest(tgId: number, name: string, digits: string, username?: string | null) {
  const txt = `🆕 <b>Imtihon botiga ruxsat so‘rovi</b>\n👤 ${esc(name)}${username ? ' · @' + esc(username) : ''}\n📱 +998${esc(digits)} (Telegram tasdiqlagan)\n\nQaysi rol beriladi?`;
  const kb = (p: string) => ({ inline_keyboard: [[ib('👮 Nazoratchi', `${p}:n:${tgId}`), ib('👩‍🏫 Ustoz', `${p}:u:${tgId}`)], [ib('🏫 Maktab vakili', `${p}:m:${tgId}`), ib('⛔ Rad etish', `${p}:r:${tgId}`)]] });
  const er = await eduRecipients();
  let ok = 0;
  if (er) for (const id of er.ids) { const r = await tg(er.tok, 'sendMessage', { chat_id: id, text: txt, parse_mode: 'HTML', reply_markup: kb('epr:q') }).catch(() => null); if (r?.ok) ok++; }
  if (!ok) {
    const chat = await getSecret('telegram_admin_chat_id');
    const owners = (await getSetting<number[]>('botAdmins', [])).map(String);
    for (const o of new Set([String(chat || ''), ...owners].filter(Boolean))) await tg(await token(), 'sendMessage', { chat_id: o, text: txt, parse_mode: 'HTML', reply_markup: kb('pq') }).catch(() => {});
  }
}
async function proctorDecision(chatId: number, data: string, fromId?: number) {
  const adminChat = Number(await ownerAdminChat()) || -1;
  const owners = (await getSetting<number[]>('botAdmins', [])).map(Number);
  if (chatId !== adminChat && !owners.includes(Number(fromId))) return void send(chatId, '⛔ Ruxsat yo‘q.');
  const [, act, idS, sid] = data.split(':');
  const tgId = Number(idS);
  if (act === 'm') return void send(chatId, '🏫 Qaysi maktab vakili?', { reply_markup: { inline_keyboard: (await schoolsList()).map(x => [ib(`🏫 ${x.name}`, `pq:ms:${tgId}:${x.id}`)]) } });
  if (act === 'ms') {
    const r = await approveProctor(tgId, 'maktab', sid);
    if (!r.ok) return void send(chatId, `ℹ️ ${esc(r.error)}`);
    await send(tgId, `✅ <b>${esc(r.name)}</b>, siz <b>${esc(await schoolName(sid))}</b> vakili sifatida tasdiqlandingiz!
/maktab — maktab profili (natijalar, statistika, sinf rahbarlari, tadbirlar).`, { reply_markup: { inline_keyboard: [[ib('🏫 Maktab profili', 'sp:home')]] } }).catch(() => {});
    return void send(chatId, `✅ ${esc(r.name)} — 🏫 ${esc(await schoolName(sid))} vakili.`);
  }
  if (act === 'r') {
    const r = await rejectProctor(tgId);
    if (!r.ok) return void send(chatId, `ℹ️ ${esc(r.error)}`);
    await send(tgId, '⛔ Imtihon botiga ruxsat so‘rovingiz rad etildi.').catch(() => {});
    return void send(chatId, `⛔ Rad etildi: ${esc(r.name)}`);
  }
  const role = act === 'u' ? 'ustoz' : 'nazoratchi';
  const r = await approveProctor(tgId, role);
  if (!r.ok) return void send(chatId, `ℹ️ ${esc(r.error)}`);
  await send(tgId, `✅ <b>${esc(r.name)}</b>, siz ${PR_ROLE[role]} sifatida tasdiqlandingiz!\nBoshlash uchun “${BTN_PROCTOR}” tugmasini bosing.`, { reply_markup: MENU }).catch(() => {});
  return void send(chatId, `✅ ${esc(r.name)} — ${PR_ROLE[role]} qilindi.`);
}
// =========================================================
// 🏫 MAKTAB PROFILI (rol "maktab", o'z maktabi): natijalar, sinflar statistikasi, sinf rahbarlari,
// Registan o'tkazgan olimpiada / ochiq dars rasmlari, o'zlashtirish test ballari.
// Kiritish: nazoratchi/ustozlar va bot adminlari (📸 tadbir, 📝 ballar).
// =========================================================
// Uzun xabar — qator bo'yicha bo'lib (HTML teglari qator ichida yopiladi), tugmalar oxirgisida
async function sendLong(chatId: number, text: string, extra: Record<string, unknown> = {}) {
  const parts: string[] = []; let cur = '';
  for (const line of text.split('\n')) { if ((cur + '\n' + line).length > 3900 && cur) { parts.push(cur); cur = line; } else cur = cur ? cur + '\n' + line : line; }
  if (cur) parts.push(cur);
  for (let i = 0; i < parts.length; i++) await send(chatId, parts[i], i === parts.length - 1 ? extra : {});
}
const EV_KIND: Record<string, string> = { olimpiada: '🏆 Olimpiada', ochiq_dars: '📖 Ochiq dars' };
const clsSort = (a: string, b: string) => (parseInt(a) || 99) - (parseInt(b) || 99) || a.localeCompare(b);
const nrm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[ʻʼ‘’'`´]/g, '').replace(/[^a-zа-яё0-9]+/gi, ' ').trim();
const fmtD = (iso: string) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}.${m}.${y}`; };
const todayIso = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
async function schoolName(id: string) { const { data } = await admin.from('crm_schools').select('data').eq('id', id).maybeSingle(); return String((data?.data as any)?.name || id); }
async function schoolStudents(sid: string) {
  const all: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await admin.from('crm_students').select('id,data').eq('school_id', sid).range(from, from + 999);
    all.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return all.map((x: any) => ({ id: Number(x.id), name: String(x.data?.fullName || ''), cls: String(x.data?.className || '—'), q1: x.data?.q1, q2: x.data?.q2, score: x.data?.score == null || x.data?.score === '' ? null : Number(x.data.score) }));
}
async function isStaffUser(userId?: number) {
  if (!userId) return false;
  const adminChat = Number(await ownerAdminChat()) || -1;
  const owners = (await getSetting<number[]>('botAdmins', [])).map(Number);
  if (userId === adminChat || owners.includes(userId)) return true;
  const p = await getProctor(userId);
  return !!p && p.role !== 'maktab';
}
async function schoolOf(userId?: number): Promise<{ id: string; name: string; p: any } | null> {
  if (!userId) return null;
  const p = await getProctor(userId);
  if (!p || p.role !== 'maktab' || !p.school_id) return null;
  return { id: p.school_id, name: await schoolName(p.school_id), p };
}
async function schoolHome(chatId: number, userId?: number) {
  const sc = await schoolOf(userId);
  if (!sc) return void send(chatId, '⛔ Maktab profili faqat ro‘yxatdan o‘tgan maktab vakillari uchun. “👮 Nazoratchilar” orqali raqamingizni yuboring — administrator tasdiqlaydi.', { reply_markup: MENU });
  const [st, { count: ev }, { count: ms }, { data: cls }] = await Promise.all([
    schoolStudents(sc.id),
    admin.from('crm_school_events').select('id', { count: 'exact', head: true }).eq('school_id', sc.id).eq('draft', false),
    admin.from('crm_mastery_scores').select('id', { count: 'exact', head: true }).eq('school_id', sc.id),
    admin.from('crm_classes').select('name').eq('school_id', sc.id)
  ]);
  const scored = st.filter(x => x.score != null);
  const avg = scored.length ? Math.round(scored.reduce((a, x) => a + (x.score as number), 0) / scored.length * 10) / 10 : 0;
  await send(chatId, `🏫 <b>${esc(sc.name)}</b> · maktab profili\n👤 ${esc(sc.p.full_name)}\n\n👥 O‘quvchilar: <b>${st.length}</b> · sinflar: <b>${(cls || []).length}</b>\n📊 Registan testida qatnashgan: <b>${scored.length}</b>${scored.length ? ` · o‘rtacha ball: <b>${avg}</b>` : ''}\n🏆 Olimpiada va ochiq darslar: <b>${ev || 0}</b>\n📝 O‘zlashtirish ballari: <b>${ms || 0}</b> ta yozuv`, {
    reply_markup: { inline_keyboard: [
      [ib('📊 Natijalar (sinflar bo‘yicha)', 'sp:res')], [ib('📈 Sinflar statistikasi', 'sp:st'), ib('👩‍🏫 Sinf rahbarlari', 'sp:tch')],
      [ib('🏆 Olimpiada va ochiq darslar', 'sp:ev')], [ib('📝 O‘zlashtirish test ballari', 'sp:ms')],
      [ib('📨 Olimpiada / ochiq dars o‘tkazish so‘rovi', 'olq:new')]] }
  });
}
async function schoolClasses(sid: string) {
  const [{ data: cls }, st] = await Promise.all([admin.from('crm_classes').select('name,data').eq('school_id', sid), schoolStudents(sid)]);
  const names = [...new Set([...(cls || []).map((c: any) => String(c.name)), ...st.map(x => x.cls)])].filter(x => x && x !== '—').sort(clsSort);
  return { names, st, cls: cls || [] };
}
async function schoolCallback(chatId: number, data: string, userId?: number) {
  const sc = await schoolOf(userId);
  if (!sc) return void send(chatId, '⛔ Maktab profili yopiq.');
  const p = data.split(':');
  if (data === 'sp:home') return schoolHome(chatId, userId);
  if (data === 'sp:res') {
    const { names, st } = await schoolClasses(sc.id);
    const btns = names.map(n => ib(`${n} · ${st.filter(x => x.cls === n && x.score != null).length}/${st.filter(x => x.cls === n).length}`, `sp:rc:${n}`));
    const rows: any[] = []; for (let i = 0; i < btns.length; i += 3) rows.push(btns.slice(i, i + 3));
    rows.push([ib('⬅️ Maktab profili', 'sp:home')]);
    return void send(chatId, `📊 <b>${esc(sc.name)} — natijalar</b>\nSinfni tanlang (qatnashgan/jami):`, { reply_markup: { inline_keyboard: rows } });
  }
  if (p[1] === 'rc') {
    const cls = p.slice(2).join(':');
    const st = (await schoolStudents(sc.id)).filter(x => x.cls === cls);
    const sc1 = st.filter(x => x.score != null).sort((a, b) => (b.score as number) - (a.score as number));
    const none = st.filter(x => x.score == null);
    const { data: ms } = await admin.from('crm_mastery_scores').select('test_name,test_date,student_name,score,max_score').eq('school_id', sc.id).eq('class_name', cls).order('test_date', { ascending: false }).limit(300);
    const tests = [...new Set((ms || []).map((x: any) => `${x.test_name}|${x.test_date}`))].slice(0, 3);
    const msLines = tests.map(k => { const [tn, td] = k.split('|'); const L = (ms || []).filter((x: any) => x.test_name === tn && x.test_date === td); const avg = L.reduce((a: number, x: any) => a + Number(x.score), 0) / (L.length || 1); return `📝 ${esc(tn)} · ${fmtD(td)} — ${L.length} ta · o‘rtacha <b>${Math.round(avg * 10) / 10}</b>${L[0]?.max_score ? `/${L[0].max_score}` : ''}`; });
    return sendLong(chatId, `📊 <b>${esc(sc.name)} · ${esc(cls)}</b>\n👥 ${st.length} o‘quvchi · qatnashgan ${sc1.length}\n\n${sc1.map((x, i) => `${i + 1}. ${esc(x.name)} — <b>${x.score}</b>${x.q1 != null ? ` (1-fan ${x.q1}, 2-fan ${x.q2 ?? '—'})` : ''}`).join('\n') || '<i>Hali natija yo‘q</i>'}${none.length ? `\n\n▫️ Natijasi yo‘q: ${none.length} ta` : ''}${msLines.length ? `\n\n<b>O‘zlashtirish testlari:</b>\n${msLines.join('\n')}` : ''}`, { reply_markup: { inline_keyboard: [[ib('⬅️ Sinflar', 'sp:res'), ib('🏫 Profil', 'sp:home')]] } });
  }
  if (data === 'sp:st') {
    const { names, st } = await schoolClasses(sc.id);
    const lines = names.map(n => {
      const L = st.filter(x => x.cls === n), S = L.filter(x => x.score != null).map(x => x.score as number);
      const avg = S.length ? Math.round(S.reduce((a, b) => a + b, 0) / S.length * 10) / 10 : null;
      return `<b>${esc(n)}</b> · ${L.length} o‘q. · qatnashdi ${S.length} (${L.length ? Math.round(S.length / L.length * 100) : 0}%)${avg != null ? ` · o‘rtacha <b>${avg}</b> · eng yuqori ${Math.max(...S)}` : ''}`;
    });
    const all = st.filter(x => x.score != null).map(x => x.score as number);
    const best = names.map(n => { const S = st.filter(x => x.cls === n && x.score != null).map(x => x.score as number); return { n, a: S.length ? S.reduce((a, b) => a + b, 0) / S.length : -1 }; }).filter(x => x.a >= 0).sort((a, b) => b.a - a.a).slice(0, 3);
    return sendLong(chatId, `📈 <b>${esc(sc.name)} — sinflar statistikasi</b>\nJami: ${st.length} o‘quvchi · qatnashgan ${all.length}${all.length ? ` · o‘rtacha ${Math.round(all.reduce((a, b) => a + b, 0) / all.length * 10) / 10}` : ''}${best.length ? `\n🥇 Eng yaxshi sinflar: ${best.map(x => `${esc(x.n)} (${Math.round(x.a * 10) / 10})`).join(', ')}` : ''}\n\n${lines.join('\n')}`, { reply_markup: { inline_keyboard: [[ib('⬅️ Maktab profili', 'sp:home')]] } });
  }
  if (data === 'sp:tch') {
    const { names, cls } = await schoolClasses(sc.id);
    const m = new Map(cls.map((c: any) => [String(c.name), c.data || {}]));
    const lines = names.map(n => { const d: any = m.get(n) || {}; return `<b>${esc(n)}</b> — ${d.teacher ? esc(d.teacher) : '<i>kiritilmagan</i>'}${d.phone ? ` · <code>${esc(d.phone)}</code>` : ''}`; });
    const btns = names.map(n => ib(`✏️ ${n}`, `sp:te:${n}`));
    const rows: any[] = []; for (let i = 0; i < btns.length; i += 4) rows.push(btns.slice(i, i + 4));
    rows.push([ib('⬅️ Maktab profili', 'sp:home')]);
    return sendLong(chatId, `👩‍🏫 <b>${esc(sc.name)} — sinf rahbarlari</b>\n<i>O‘zgartirish uchun sinfni bosing.</i>\n\n${lines.join('\n')}`, { reply_markup: { inline_keyboard: rows } });
  }
  if (p[1] === 'te') {
    const cls = p.slice(2).join(':');
    await setSession(chatId, 'sp_teacher', { school: sc.id, cls });
    return void send(chatId, `✏️ <b>${esc(cls)}</b> sinf rahbari: ism-familiyasi va telefonini yozing.\nMasalan: <i>Karimova Dilnoza, 90 123 45 67</i>`, { reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true } });
  }
  if (data === 'sp:ev') {
    const { data: ev } = await admin.from('crm_school_events').select('*').eq('school_id', sc.id).eq('draft', false).order('event_date', { ascending: false }).limit(15);
    const L = ev || [];
    return void send(chatId, `🏆 <b>Registan o‘quv markazi o‘tkazgan tadbirlar</b> · ${esc(sc.name)}\n\n${L.map((e: any) => `${EV_KIND[e.kind] || e.kind} · <b>${esc(e.title)}</b> · ${fmtD(e.event_date)} · 📷 ${(e.photos || []).length}${e.note ? `\n   <i>${esc(e.note)}</i>` : ''}`).join('\n') || '<i>Hali tadbir kiritilmagan</i>'}`.slice(0, 4000), { reply_markup: { inline_keyboard: [...L.map((e: any) => [ib(`📷 ${e.title}`.slice(0, 60), `sp:ep:${e.id}`)]), [ib('⬅️ Maktab profili', 'sp:home')]] } });
  }
  if (p[1] === 'ep') {
    const { data: e } = await admin.from('crm_school_events').select('*').eq('id', Number(p[2])).eq('school_id', sc.id).maybeSingle();
    if (!e) return void send(chatId, 'Topilmadi.');
    return sendEventPhotos(chatId, e);
  }
  if (data === 'sp:ms') {
    const { data: ms } = await admin.from('crm_mastery_scores').select('class_name,test_name,test_date,score,max_score').eq('school_id', sc.id).order('test_date', { ascending: false }).limit(2000);
    const g = new Map<string, any[]>();
    (ms || []).forEach((x: any) => { const k = `${x.class_name}|${x.test_name}|${x.test_date}`; g.set(k, [...(g.get(k) || []), x]); });
    const keys = [...g.keys()].slice(0, 20);
    await setSession(chatId, 'sp_ms', { keys });
    return void send(chatId, `📝 <b>O‘zlashtirish test ballari</b> · ${esc(sc.name)}\n\n${keys.map(k => { const [c, t, d] = k.split('|'); const L = g.get(k)!; const avg = L.reduce((a, x) => a + Number(x.score), 0) / L.length; return `<b>${esc(c)}</b> · ${esc(t)} · ${fmtD(d)} — ${L.length} ta · o‘rtacha <b>${Math.round(avg * 10) / 10}</b>${L[0].max_score ? `/${L[0].max_score}` : ''}`; }).join('\n') || '<i>Hali kiritilmagan</i>'}`.slice(0, 4000), { reply_markup: { inline_keyboard: [...keys.map((k, i) => { const [c, t] = k.split('|'); return [ib(`📝 ${c} · ${t}`.slice(0, 60), `sp:mt:${i}`)]; }), [ib('⬅️ Maktab profili', 'sp:home')]] } });
  }
  if (p[1] === 'mt') {
    const s = await getSession(chatId);
    const k = s.step === 'sp_ms' ? s.data.keys?.[Number(p[2])] : null;
    if (!k) return schoolCallback(chatId, 'sp:ms', userId);
    const [c, t, d] = k.split('|');
    const { data: L } = await admin.from('crm_mastery_scores').select('student_name,score,max_score').eq('school_id', sc.id).eq('class_name', c).eq('test_name', t).eq('test_date', d).order('score', { ascending: false });
    return sendLong(chatId, `📝 <b>${esc(c)} · ${esc(t)}</b> · ${fmtD(d)}\n\n${(L || []).map((x: any, i: number) => `${i + 1}. ${esc(x.student_name)} — <b>${x.score}</b>${x.max_score ? `/${x.max_score}` : ''}`).join('\n')}`, { reply_markup: { inline_keyboard: [[ib('⬅️ Ballar', 'sp:ms'), ib('🏫 Profil', 'sp:home')]] } });
  }
}
async function sendEventPhotos(chatId: number, e: any) {
  const ph: string[] = (e.photos || []).slice(0, 30);
  const cap = `${EV_KIND[e.kind] || ''} · <b>${esc(e.title)}</b> · ${fmtD(e.event_date)}${e.note ? `\n${esc(e.note)}` : ''}`;
  if (!ph.length) return void send(chatId, `${cap}\n\n<i>Rasm yo‘q</i>`);
  for (let i = 0; i < ph.length; i += 10) {
    const chunk = ph.slice(i, i + 10).map((f, j) => ({ type: 'photo', media: f, ...(i === 0 && j === 0 ? { caption: cap, parse_mode: 'HTML' } : {}) }));
    await tg(await token(), chunk.length === 1 ? 'sendPhoto' : 'sendMediaGroup', chunk.length === 1 ? { chat_id: chatId, photo: chunk[0].media, caption: cap, parse_mode: 'HTML' } : { chat_id: chatId, media: chunk });
  }
}
async function seAskPhotos(chatId: number, d: any, date: string, userId?: number) {
  const who = (await getProctor(userId!))?.full_name || '';
  const { data: e, error } = await admin.from('crm_school_events').insert({ school_id: d.school, kind: d.kind, title: d.title, event_date: date, draft: true, photos: [], created_by_tg: userId, created_by_name: who }).select('id').single();
  if (error || !e) return void send(chatId, `⚠️ ${esc(error?.message || 'Saqlanmadi')}`, { reply_markup: MENU });
  await setSession(chatId, 'se_photos', { ...d, date, eventId: e.id });
  return void send(chatId, '📷 Rasmlarni yuboring (albom ham bo‘ladi). Izoh yozsangiz — tadbirga qo‘shiladi.\nTugagach “✅ Saqlash”.', { reply_markup: { inline_keyboard: [[ib('✅ Saqlash', 'se:ok')]] } });
}
async function notifySchool(sid: string, text: string, kb?: unknown) {
  const { data } = await admin.from('crm_proctors').select('tg_user_id').eq('role', 'maktab').eq('school_id', sid).eq('active', true);
  for (const r of data || []) if (r.tg_user_id) await send(r.tg_user_id, text, kb ? { reply_markup: kb } : {}).catch(() => {});
}

// --- kiritish (Registan xodimlari): tadbir rasmlari ---
async function seStart(chatId: number, userId?: number, kind = 'se') {
  if (!(await isStaffUser(userId))) return void send(chatId, '⛔ Faqat Registan nazoratchi/ustozlari va adminlar kiritadi.');
  const p = await getProctor(userId!);
  const { data: sch } = await admin.from('crm_schools').select('id,data').order('id');
  const list = (sch || []).filter((x: any) => !p?.school_id || x.id === p.school_id);
  return void send(chatId, kind === 'se' ? '📸 <b>Tadbir rasmlari</b> — qaysi maktab?' : '📝 <b>O‘zlashtirish ballari</b> — qaysi maktab?', { reply_markup: { inline_keyboard: list.map((x: any) => [ib(`🏫 ${(x.data as any)?.name || x.id}`, `${kind}:s:${x.id}`)]) } });
}
async function staffCallback(chatId: number, data: string, userId?: number) {
  if (!(await isStaffUser(userId))) return void send(chatId, '⛔ Ruxsat yo‘q.');
  const p = data.split(':');
  const s = await getSession(chatId);
  if (data === 'se:new') return seStart(chatId, userId, 'se');
  if (data === 'sm:new') return seStart(chatId, userId, 'sm');
  if (p[0] === 'se' && p[1] === 's') return void send(chatId, `🏫 ${esc(await schoolName(p[2]))}\nTadbir turi?`, { reply_markup: { inline_keyboard: [[ib('🏆 Olimpiada', `se:k:${p[2]}:olimpiada`), ib('📖 Ochiq dars', `se:k:${p[2]}:ochiq_dars`)]] } });
  if (p[0] === 'se' && p[1] === 'k') { await setSession(chatId, 'se_title', { school: p[2], kind: p[3] }); return void send(chatId, `${EV_KIND[p[3]]} — nomini yozing (masalan: <i>Matematika olimpiadasi, 5–6-sinflar</i>):`, { reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true } }); }
  if (p[0] === 'se' && p[1] === 'd') { if (s.step !== 'se_date') return seStart(chatId, userId); return seAskPhotos(chatId, s.data, p[2], userId); }
  if (data === 'se:ok') {
    if (s.step !== 'se_photos') return seStart(chatId, userId);
    const { data: cur } = await admin.from('crm_school_events').select('photos').eq('id', s.data.eventId).maybeSingle();
    if (!(cur?.photos || []).length) return void send(chatId, '📷 Kamida bitta rasm yuboring.');
    const { data: e, error } = await admin.from('crm_school_events').update({ draft: false, note: s.data.note || null }).eq('id', s.data.eventId).select('*').single();
    await setSession(chatId, null);
    if (error || !e) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error?.message || '')}`, { reply_markup: MENU });
    await send(chatId, `✅ Saqlandi: ${EV_KIND[e.kind]} · ${esc(e.title)} · 📷 ${e.photos.length}`, { reply_markup: MENU });
    await notifySchool(e.school_id, `🏆 <b>Registan o‘quv markazi</b> yangi tadbir rasmlarini qo‘shdi:\n${EV_KIND[e.kind]} · <b>${esc(e.title)}</b> · ${fmtD(e.event_date)} · 📷 ${e.photos.length}`, { inline_keyboard: [[ib('📷 Ko‘rish', `sp:ep:${e.id}`)]] });
    return;
  }
  // --- o'zlashtirish ballari ---
  if (p[0] === 'sm' && p[1] === 's') {
    const { data: cls } = await admin.from('crm_classes').select('name').eq('school_id', p[2]);
    const names = (cls || []).map((c: any) => String(c.name)).sort(clsSort);
    const btns = names.map(n => ib(n, `sm:c:${p[2]}:${n}`));
    const rows: any[] = []; for (let i = 0; i < btns.length; i += 4) rows.push(btns.slice(i, i + 4));
    return void send(chatId, `🏫 ${esc(await schoolName(p[2]))} — qaysi sinf?`, { reply_markup: { inline_keyboard: rows } });
  }
  if (p[0] === 'sm' && p[1] === 'c') { await setSession(chatId, 'sm_test', { school: p[2], cls: p.slice(3).join(':') }); return void send(chatId, `📝 <b>${esc(p.slice(3).join(':'))}</b> — test nomi (masalan: <i>Matematika · 1-chorak</i>):`, { reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true } }); }
  if (data === 'sm:x') { await setSession(chatId, null); return void send(chatId, '❌ Bekor qilindi.', { reply_markup: MENU }); }
  if (data === 'sm:ok') {
    if (s.step !== 'sm_confirm') return seStart(chatId, userId, 'sm');
    const rows = (s.data.rows || []).map((r: any) => ({ school_id: s.data.school, class_name: s.data.cls, test_name: s.data.test, test_date: todayIso(), student_name: r.name, student_id: r.sid || null, score: r.score, max_score: s.data.max || null, created_by_tg: userId }));
    const { error } = await admin.from('crm_mastery_scores').insert(rows);
    await setSession(chatId, null);
    if (error) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error.message)}`, { reply_markup: MENU });
    const avg = rows.reduce((a: number, r: any) => a + Number(r.score), 0) / rows.length;
    await send(chatId, `✅ ${rows.length} ta ball saqlandi: ${esc(s.data.cls)} · ${esc(s.data.test)} · o‘rtacha ${Math.round(avg * 10) / 10}`, { reply_markup: MENU });
    await notifySchool(s.data.school, `📝 <b>O‘zlashtirish test ballari</b> kiritildi:\n${esc(s.data.cls)} · ${esc(s.data.test)} · ${rows.length} o‘quvchi · o‘rtacha <b>${Math.round(avg * 10) / 10}</b>${s.data.max ? `/${s.data.max}` : ''}`, { inline_keyboard: [[ib('📝 Ko‘rish', 'sp:ms')]] });
  }
}
// "Ism Familiya 85" qatorlari yoki Excel (ism + ball ustunlari) → CRM o'quvchilari bilan moslash
async function masteryPreview(chatId: number, s: any, lines: { name: string; score: number }[]) {
  if (!lines.length) return void send(chatId, '⚠️ Ball topilmadi. Har qatorda: <i>Ism Familiya 85</i> yoki Excel (ism va ball ustunlari).');
  const st = (await schoolStudents(s.data.school)).filter(x => x.cls === s.data.cls);
  const byName = new Map(st.map(x => [nrm(x.name), x]));
  const rows = lines.map(l => { const m = byName.get(nrm(l.name)) || st.find(x => nrm(x.name).startsWith(nrm(l.name)) || nrm(l.name).startsWith(nrm(x.name))); return { name: m?.name || l.name, sid: m?.id || null, score: l.score }; });
  const matched = rows.filter(r => r.sid).length;
  await setSession(chatId, 'sm_confirm', { ...s.data, rows });
  await send(chatId, `🧾 <b>${esc(s.data.cls)} · ${esc(s.data.test)}</b>${s.data.max ? ` (maks. ${s.data.max})` : ''}\n${rows.length} ta ball · CRM ro‘yxati bilan mos: <b>${matched}</b>${rows.length - matched ? ` · ⚠️ ${rows.length - matched} tasi ro‘yxatda topilmadi (shunday saqlanadi)` : ''}\n\n${rows.slice(0, 40).map((r, i) => `${i + 1}. ${r.sid ? '' : '⚠️ '}${esc(r.name)} — <b>${r.score}</b>`).join('\n')}${rows.length > 40 ? `\n… yana ${rows.length - 40}` : ''}`.slice(0, 4000), { reply_markup: { inline_keyboard: [[ib('✅ Saqlash', 'sm:ok'), ib('❌ Bekor', 'sm:x')]] } });
}
function parseScoreLines(text: string) {
  return String(text).split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.replace(/^\d+[.)]\s*/, '').match(/^(.+?)[\s:—–,-]+(\d+(?:[.,]\d+)?)\s*$/); return m ? { name: m[1].trim(), score: Number(m[2].replace(',', '.')) } : null; }).filter(Boolean) as { name: string; score: number }[];
}
async function masteryFile(chatId: number, m: any, s: any) {
  try {
    const bytes = await downloadTelegramFile(m.document.file_id);
    const wb = XLSX.read(bytes, { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }) as unknown[][];
    const hi = rows.findIndex(r => r.some(c => /ism|name|f\.?i|фио|фамил/i.test(String(c))) && r.some(c => /ball|score|natija|балл/i.test(String(c))));
    let iN = -1, iS = -1;
    if (hi >= 0) { iN = rows[hi].findIndex(c => /ism|name|f\.?i|фио|фамил/i.test(String(c))); iS = rows[hi].findIndex(c => /ball|score|natija|балл/i.test(String(c))); }
    const out: { name: string; score: number }[] = [];
    for (const r of rows.slice(hi + 1)) {
      const name = iN >= 0 ? String(r[iN] || '').trim() : String(r.find(c => /[a-zа-я]{2,}\s+[a-zа-я]{2,}/i.test(String(c))) || '').trim();
      const sc = iS >= 0 ? Number(String(r[iS]).replace(',', '.')) : Number(String([...r].reverse().find(c => /^\d+([.,]\d+)?$/.test(String(c).trim())) || '').replace(',', '.'));
      if (name && name.split(/\s+/).length >= 2 && Number.isFinite(sc) && String(r[iS] ?? sc) !== '') out.push({ name: name.replace(/^\d+[.)]\s*/, ''), score: sc });
    }
    return masteryPreview(chatId, s, out);
  } catch (e) { return void send(chatId, `⚠️ Faylni o‘qib bo‘lmadi: ${esc((e as Error).message)}`); }
}

// 🏆 Olimpiada / ochiq dars o'tkazish so'rovi (maktab vakili → Registan top menejerlari, Markaz botida tasdiqlanadi)
const OLQ_SUBJ = ['Matematika', 'Ingliz tili', 'Ona tili', 'Rus tili', 'Fizika', 'Kimyo', 'Biologiya', 'Tarix', 'Geografiya', 'Informatika'];
async function olqStart(chatId: number, userId?: number) {
  const sc = await schoolOf(userId);
  if (!sc) return void send(chatId, '⛔ Faqat maktab vakillari uchun.');
  await setSession(chatId, 'olq', { school: sc.id });
  return void send(chatId, `📨 <b>Registan’ga so‘rov</b> · ${esc(sc.name)}\nNima o‘tkazilsin?`, { reply_markup: { inline_keyboard: [[ib('🏆 Olimpiada', 'olq:k:olimpiada'), ib('📖 Ochiq dars', 'olq:k:ochiq_dars')], [ib('📋 Mening so‘rovlarim', 'olq:my')]] } });
}
async function olqCallback(chatId: number, data: string, userId?: number) {
  const sc = await schoolOf(userId);
  if (!sc) return void send(chatId, '⛔ Faqat maktab vakillari uchun.');
  const p = data.split(':');
  const s = await getSession(chatId);
  if (data === 'olq:new') return olqStart(chatId, userId);
  if (data === 'olq:my') {
    const { data: L } = await admin.from('crm_olympiad_requests').select('*').eq('school_id', sc.id).order('created_at', { ascending: false }).limit(10);
    return sendLong(chatId, (L || []).length ? `📋 <b>So‘rovlar</b> · ${esc(sc.name)}\n\n${(L || []).map((o: any) => olqLine(o, sc.name) + ((o.status || 'pending') === 'pending' ? `\n${OLQ_ST.pending}` : '')).join('\n\n')}` : '📋 Hali so‘rov yubormagansiz.', { reply_markup: { inline_keyboard: [[ib('➕ Yangi so‘rov', 'olq:new'), ib('🏫 Profil', 'sp:home')]] } });
  }
  if (p[1] === 'k') {
    if (s.step !== 'olq') return olqStart(chatId, userId);
    await setSession(chatId, 'olq_subj', { ...s.data, kind: p[2] });
    const b = OLQ_SUBJ.map((x, i) => ib(x, `olq:s:${i}`)); const rows: any[] = []; for (let i = 0; i < b.length; i += 2) rows.push(b.slice(i, i + 2));
    rows.push([ib('✍️ Boshqa fan (yozaman)', 'olq:s:-1')]);
    return void send(chatId, `${OLQ_KIND[p[2]]} — qaysi fan?`, { reply_markup: { inline_keyboard: rows } });
  }
  if (p[1] === 's') {
    if (s.step !== 'olq_subj') return olqStart(chatId, userId);
    const i = Number(p[2]);
    if (i < 0) return void send(chatId, '✍️ Fan nomini yozing:', { reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true } });
    await setSession(chatId, 'olq_grades', { ...s.data, subject: OLQ_SUBJ[i] });
    return void send(chatId, `📚 ${esc(OLQ_SUBJ[i])}\n\n🎓 Qaysi sinflar? (masalan: <b>5-6</b> yoki <b>7, 8, 9</b>)`, { reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true } });
  }
  if (p[1] === 'd') {
    if (s.step !== 'olq_date') return olqStart(chatId, userId);
    await setSession(chatId, 'olq_note', { ...s.data, date: null });
    return void send(chatId, '💬 Izoh (ixtiyoriy): vaqt, joy, mukofotlar…\nYoki “-” yozing.');
  }
  if (data === 'olq:ok') {
    if (s.step !== 'olq_ok') return olqStart(chatId, userId);
    const d = s.data;
    const { data: o, error } = await admin.from('crm_olympiad_requests').insert({ school_id: sc.id, kind: d.kind, subject: d.subject, grades: d.grades || null, students: d.students || null, preferred_date: d.date || null, note: d.note || null, requester_tg: userId, requester_name: sc.p.full_name, requester_phone: sc.p.phone || null }).select('*').single();
    await setSession(chatId, null);
    if (error || !o) return void send(chatId, `⚠️ Yuborilmadi: ${esc(error?.message || '')}`, { reply_markup: MENU });
    await send(chatId, `📨 So‘rov <b>#${o.id}</b> Registan o‘quv markaziga yuborildi. Javob shu yerga keladi.`, { reply_markup: MENU });
    const txt = `📨 <b>Maktabdan yangi so‘rov</b>\n\n${olqLine(o, sc.name)}`;
    const kb = { inline_keyboard: [[ib(o.preferred_date ? `✅ Tasdiqlash (${o.preferred_date.split('-').reverse().join('.')})` : '✅ Tasdiqlash', `olq:a:${o.id}`), ib('📅 Boshqa sana', `olq:dt:${o.id}`)], [ib('❌ Rad etish', `olq:r:${o.id}`)]] };
    const eduTok = await getSecret('edu_bot_token');
    if (!eduTok) return notifyAdmin(txt);
    const [{ data: tops }, owners, chat] = await Promise.all([admin.from('crm_edu_bot_users').select('tg_id').eq('role', 'top'), getSetting<string[]>('botAdmins', []), getSecret('telegram_admin_chat_id')]);
    const ids = new Set([...(tops || []).map((t: any) => String(t.tg_id)), ...(owners || []).map(String), String(chat || '')].filter(Boolean));
    for (const id of ids) await tg(eduTok, 'sendMessage', { chat_id: id, text: txt, parse_mode: 'HTML', reply_markup: kb }).catch(() => {});
  }
}

async function prChooseSchool(chatId: number, p: any) {
  let q = admin.from('crm_schools').select('id,data').order('id');
  if (p.school_id) q = q.eq('id', p.school_id);
  const { data: schools } = await q;
  const list = (schools || []).map(x => ({ id: x.id as string, name: ((x.data as any)?.name || x.id) as string }));
  if (!list.length) return void send(chatId, 'Maktablar topilmadi.', { reply_markup: MENU });
  await setSession(chatId, 'pr_school', { proctorId: p.id, proctorName: p.full_name, schoolFilter: p.school_id || null });
  await send(chatId, '📥 <b>Excel yuklash</b> — o‘quvchilar ro‘yxatini CRM’ga maktab va sinf bo‘yicha joylash.', { reply_markup: { inline_keyboard: [[ib('📥 Excel yuklash', 'xl:start'), ib('↩️ Importni bekor qilish', 'bu:list')]] } });
  if (list.length === 1) return prChooseGrade(chatId, list[0].id);
  await send(chatId, '🏫 Maktabni tanlang:\n\n<i>📥 EvalBee natija faylini yoki 📋 o‘quvchilar ro‘yxatini (Excel) shu chatga yuborishingiz mumkin — CRM’ga maktab va sinf bo‘yicha joylanadi.</i>', { reply_markup: { inline_keyboard: list.map(x => [{ text: `🏫 ${x.name}`, callback_data: `ps:${x.id}` }]) } });
}

async function prChooseGrade(chatId: number, school: string) {
  const s = await getSession(chatId);
  if (!s.data.proctorId) return;
  if (s.data.schoolFilter && s.data.schoolFilter !== school) return;
  const { data: sc } = await admin.from('crm_schools').select('data').eq('id', school).maybeSingle();
  const schoolName = (sc?.data as any)?.name || school;
  const { data: grades } = await admin.rpc('crm_school_grades', { p_school: school });
  const list = ((grades as any[]) || []).filter(g => g.grade !== 'x');
  if (!list.length) return void send(chatId, `🏫 ${esc(schoolName)}: sinflar yo‘q. CRM’da sinf qo‘shing.`, { reply_markup: MENU });
  await setSession(chatId, 'pr_grade', { ...s.data, school, schoolName });
  const btns = list.map(g => ({ text: `${g.grade}-sinf`, callback_data: `pg:${g.grade}` }));
  const rows = [];
  for (let i = 0; i < btns.length; i += 4) rows.push(btns.slice(i, i + 4));
  await send(chatId, `🏫 <b>${esc(schoolName)}</b>\n\n🔢 Sinfni tanlang:`, { reply_markup: { inline_keyboard: rows } });
}

async function prChooseLetter(chatId: number, grade: string) {
  const s = await getSession(chatId);
  if (s.step !== 'pr_grade' && s.step !== 'pr_done') return;
  const { data: letters } = await admin.rpc('crm_school_letters', { p_school: s.data.school, p_grade: grade });
  const list = (letters as any[]) || [];
  if (!list.length) return void send(chatId, 'Bu sinfda harflar topilmadi.', { reply_markup: MENU });
  await setSession(chatId, 'pr_letter', { ...s.data, grade });
  const btns = list.map(l => ({ text: l.class_name, callback_data: `pl:${l.class_name}` }));
  const rows = [];
  for (let i = 0; i < btns.length; i += 4) rows.push(btns.slice(i, i + 4));
  await send(chatId, `🔤 <b>${esc(grade)}-sinf</b> — harfini tanlang:`, { reply_markup: { inline_keyboard: rows } });
}

async function prAskName(chatId: number, cls: string) {
  const s = await getSession(chatId);
  if (s.step !== 'pr_letter' && s.step !== 'pr_done') return;
  // Sinf raqami bo'yicha maktab testi avtomatik
  const grade = Number(String(cls).match(/\d+/)?.[0] || s.data.grade);
  const { data: tests } = await admin.from('crm_tests').select('code,title,num_questions').eq('active', true).eq('kind', 'school').contains('grades', [grade]).order('created_at', { ascending: false });
  const test = (tests || [])[0];
  if (!test) return void send(chatId, `⚠️ ${grade}-sinf uchun faol maktab testi topilmadi. CRM → 📝 Testlar’da testga sinflarni belgilang.`, { reply_markup: MENU });
  await setSession(chatId, 'pr_name', { ...s.data, cls, test: test.code, testTitle: test.title, grade });
  await send(chatId, `🏫 ${esc(s.data.schoolName)} · 🗂 <b>${esc(cls)}</b>\n📝 Test: ${esc(test.title)} (${test.num_questions} savol)\n\n👤 O‘quvchining <b>familiya va ismini</b> yozing:`, {
    reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true }
  });
}

const normPhone = (t: string) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 9 ? '+998' + d.slice(-9) : null; };

async function prAfterResult(chatId: number, s: Session) {
  await setSession(chatId, 'pr_done', { proctorId: s.data.proctorId, proctorName: s.data.proctorName, schoolFilter: s.data.schoolFilter, school: s.data.school, schoolName: s.data.schoolName, grade: s.data.grade, cls: s.data.cls });
  await send(chatId, 'Keyingi qadam:', { reply_markup: { inline_keyboard: [
    [{ text: `➕ ${s.data.cls} — keyingi o‘quvchi`, callback_data: 'pn:same' }],
    [{ text: '🔄 Boshqa sinf', callback_data: 'pn:grade' }, { text: '🏁 Tugatish', callback_data: 'pn:end' }]
  ] } });
}

// =========================================================
// 📥 EvalBee: OMR ilovasi natijalari (Excel/CSV) → CRM
// Faqat nazoratchilar yuboradi. Maktab testi yoki Kids Mock tanlanadi.
// =========================================================
const isSheetFile = (d: any) => d && /\.(xlsx|xls|csv)$/i.test(d.file_name || '');

async function handleEvalbeeFile(chatId: number, m: any) {
  const p = await getProctor(m.from?.id);
  if (!p) return void send(chatId, '⛔ Natija faylini faqat CRM’dagi nazoratchi va ustozlar yuboradi. “👮 Nazorat” orqali raqamingizni tasdiqlang.', { reply_markup: MENU });
  if ((m.document.file_size || 0) > 5_000_000) return void send(chatId, '⚠️ Fayl 5 MB dan katta.');
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'typing' });
  let a, roster;
  try {
    const bytes = await downloadTelegramFile(m.document.file_id);
    const wb = XLSX.read(bytes, { type: 'array' });
    const sheets = wb.SheetNames.map((n: string) => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' }) as unknown[][] }));
    a = analyze(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }) as unknown[][]);
    roster = parseRoster(sheets);
  } catch (e) {
    console.error('evalbee parse', e);
    return void send(chatId, '⚠️ Faylni o‘qib bo‘lmadi. EvalBee’dan <b>Excel (.xlsx)</b> yoki <b>CSV</b> ko‘rinishida yuklab yuboring.');
  }
  // 📥 "Excel yuklash" bo'limidan yuborilgan fayl — doim o'quvchilar ro'yxati sifatida
  if ((await getSession(chatId)).step === 'xl_wait') {
    if (!roster.records.length) return void send(chatId, '⚠️ Faylda o‘quvchilar topilmadi. Birinchi qatorda <b>F.I.Sh.</b> va <b>Sinf</b> sarlavhalari bo‘lsin.\n' + `Topilgan sarlavhalar: <code>${esc(a.headers.filter(Boolean).join(' | ').slice(0, 300))}</code>`, { reply_markup: { inline_keyboard: [[ib('❌ Bekor qilish', 'ro:x')]] } });
    return rosterStart(chatId, p, roster.records, m.document.file_name);
  }
  // 📋 Ball ustuni yo'q, lekin ism-familiyalar bor — bu o'quvchilar ro'yxati: CRM'ga maktab/sinf bo'yicha joylanadi
  if ((!a.ok || !a.records.length) && roster.records.length) return rosterStart(chatId, p, roster.records, m.document.file_name);
  if (!a.ok || !a.records.length) {
    return void send(chatId,
      '⚠️ Faylda kerakli ustunlar topilmadi.\n\nKerak: <b>ism-familiya</b> va <b>ball</b> (yoki 1-fan/2-fan to‘g‘ri javoblari).\n' +
      `Topilgan sarlavhalar: <code>${esc(a.headers.filter(Boolean).join(' | ').slice(0, 300))}</code>\n\n` +
      'CRM → 📝 Testlar → “📥 EvalBee importi” orqali ustunlarni qo‘lda tanlab yuklashingiz mumkin.');
  }
  const found = Object.keys(a.map).map(k => (FIELDS as any)[k]).join(', ');
  await setSession(chatId, 'eb_target', { proctorId: p.id, proctorName: p.full_name, schoolFilter: p.school_id || null, file: m.document.file_name, records: a.records.slice(0, 600), roster: roster.records.slice(0, 2000) });
  await send(chatId,
    `📥 <b>${esc(m.document.file_name)}</b>\n👥 ${a.records.length} ta o‘quvchi topildi\n🔎 Ustunlar: ${esc(found)}\n\nNatija qaysi imtihonga yozilsin?`, {
      reply_markup: { inline_keyboard: [[ib('🏫 Maktab testi', 'eb:school'), ib('🧒 Kids Mock', 'eb:mock')], ...(roster.records.length ? [[ib('📋 Faqat ro‘yxat sifatida CRM’ga', 'ro:asroster')]] : []), [ib('❌ Bekor qilish', 'eb:cancel')]] }
    });
}

// ---------------------------------------------------------
// 📋 Excel ro'yxat → CRM: maktab → sinf bo'yicha joylash (oldin ko'rib chiqish, keyin tasdiqlash)
// ---------------------------------------------------------
async function schoolsMap() {
  const { data } = await admin.from('crm_schools').select('id,data');
  return new Map((data || []).map((x: any) => [String(x.id), String(x.data?.name || x.id)]));
}
async function excelSection(chatId: number, userId: number) {
  const p = await getProctor(userId);
  if (!p) return startProctor(chatId, userId);
  await setSession(chatId, 'xl_wait', {});
  await send(chatId, '📥 <b>Excel yuklash</b>\n\nO‘quvchilar ro‘yxatini <b>Excel (.xlsx)</b> yoki <b>CSV</b> fayl qilib shu chatga yuboring — CRM’ga maktab va sinf bo‘yicha joylayman.\n\n' +
    '📄 Ustunlar (sarlavha bilan):\n• <b>F.I.Sh.</b> (yoki “Ism familiya”) — shart\n• <b>Sinf</b> — 5-A, 5a, 5 «А» ko‘rinishida\n• <b>Maktab</b> — ixtiyoriy (bo‘lmasa so‘rayman)\n• <b>Telefon</b> — ixtiyoriy\n\n' +
    '💡 Sinf ustuni bo‘lmasa: har sinfni alohida varaqqa (“5-A” nomi bilan) yoki “5-A sinf” sarlavhasi ostiga yozing.\n\nYozishdan oldin xulosani ko‘rsataman, siz tasdiqlaysiz.', {
    reply_markup: { inline_keyboard: [[ib('↩️ Oldingi importni bekor qilish', 'bu:list')], [ib('❌ Bekor qilish', 'ro:x')]] }
  });
}

async function rosterStart(chatId: number, p: any, recs: any[], file: string) {
  const forced = p.school_id ? String(p.school_id) : '';
  const rows = recs.slice(0, 2000).map((r: any) => {
    const sc = forced ? { id: forced, name: '' } : crmSchool(r.school);
    return { name: r.name, cls: r.cls, phone: r.phone, school: sc?.id || '', schoolName: sc?.name || '' };
  });
  await setSession(chatId, 'ro_school', { file, rows, by: p.full_name, forced });
  if (rows.some(r => !r.school)) {
    const sm = await schoolsMap();
    const btns = [...sm.entries()].slice(0, 20).map(([id, name]) => [ib(`🏫 ${name}`, `ros:${id}`)]);
    return void send(chatId, `📋 <b>${esc(file)}</b> — ${rows.length} ta o‘quvchi\n\n${rows.every(r => !r.school) ? 'Faylda maktab ko‘rsatilmagan.' : `${rows.filter(r => !r.school).length} ta o‘quvchida maktab ko‘rsatilmagan.`} Qaysi maktabga joylaymiz?`, {
      reply_markup: { inline_keyboard: [...btns, [ib('✏️ Boshqa maktab (raqamini yozaman)', 'ro:schtext')], [ib('❌ Bekor qilish', 'ro:x')]] }
    });
  }
  return rosterPreview(chatId);
}
async function rosterPreview(chatId: number) {
  const s = await getSession(chatId);
  const rows: any[] = s.data.rows || [];
  const sm = await schoolsMap();
  rows.forEach(r => { if (sm.has(r.school)) r.schoolName = sm.get(r.school); });
  const ok = rows.filter(r => r.school && r.cls), noCls = rows.filter(r => r.school && !r.cls);
  const { data: cls } = await admin.from('crm_classes').select('school_id,name').in('school_id', [...new Set(ok.map(r => r.school))]);
  const have = new Set((cls || []).map((c: any) => `${c.school_id}|${c.name}`));
  const groups = groupRoster(ok.map(r => ({ cls: r.cls, school: r.school, schoolName: r.schoolName })));
  const idOf = new Map(ok.map(r => [r.schoolName || r.school, r.school]));
  const lines = groups.map(g => `🏫 <b>${esc(g.school)}</b>${sm.has(idOf.get(g.school) || '') ? '' : ' <i>(yangi maktab)</i>'} — ${g.classes.reduce((a, c) => a + c.n, 0)} ta\n` +
    g.classes.map(c => `   • ${esc(c.cls)} — ${c.n} ta${have.has(`${idOf.get(g.school)}|${c.cls}`) ? '' : ' <i>(yangi sinf)</i>'}`).join('\n')).join('\n\n');
  await setSession(chatId, 'ro_confirm', { ...s.data, rows });
  if (!ok.length) { await setSession(chatId, null); return void send(chatId, '⚠️ Hech bir o‘quvchida sinf aniqlanmadi. Faylga “Sinf” ustunini qo‘shing yoki har sinfni alohida varaqqa (“5-A” nomi bilan) joylang.', { reply_markup: MENU }); }
  await send(chatId, `📋 <b>${esc(s.data.file)}</b>\n👥 CRM’ga joylanadi: <b>${ok.length}</b> ta o‘quvchi\n\n${lines}${noCls.length ? `\n\n⚠️ ${noCls.length} ta o‘quvchida sinf aniqlanmadi — o‘tkazib yuboriladi: ${esc(noCls.slice(0, 5).map(r => r.name).join(', '))}${noCls.length > 5 ? '…' : ''}` : ''}\n\n<i>Shu sinfda shu ismli o‘quvchi bo‘lsa, takror qo‘shilmaydi.</i>`.slice(0, 4000), {
    reply_markup: { inline_keyboard: [[ib('✅ CRM’ga joylash', 'ro:ok'), ib('❌ Bekor qilish', 'ro:x')]] }
  });
}
// ↩️ Excel importlari jurnali va bekor qilish
async function logImport(o: { kind: 'roster' | 'results'; chatId: number; tgId?: number | null; by?: string | null; file?: string | null; school?: string | null; summary: string; undo: any }) {
  const { data, error } = await admin.from('crm_bot_imports').insert({ kind: o.kind, chat_id: o.chatId, tg_id: o.tgId || o.chatId, by_name: o.by || null, file: o.file || null, school_id: o.school || null, summary: o.summary, undo: o.undo }).select('id').single();
  if (error) console.error('logImport', error.message);
  return (data as any)?.id || null;
}
const fmtImpAt = (t: string) => !Date.parse(t) ? '' : new Date(Date.parse(t) + 5 * 3600_000).toISOString().slice(5, 16).replace('T', ' ').replace(/^(\d\d)-(\d\d)/, '$2.$1');
async function undoList(chatId: number) {
  const { data } = await admin.from('crm_bot_imports').select('id,kind,by_name,file,summary,created_at').is('undone_at', null).order('created_at', { ascending: false }).limit(10);
  if (!data?.length) return void send(chatId, '↩️ Bekor qilinadigan Excel importi yo‘q.', { reply_markup: MENU });
  await send(chatId, '↩️ <b>Oxirgi Excel importlari</b> — qaysi birini bekor qilamiz?\n\n' + data.map((r: any) =>
    `• <b>${fmtImpAt(r.created_at)}</b> · ${r.kind === 'roster' ? '📋 ro‘yxat' : '🏫 natijalar'} · ${esc(r.by_name || '')}\n   ${esc(r.file || '')} — ${esc(r.summary || '')}`).join('\n'), {
    reply_markup: { inline_keyboard: data.map((r: any) => [ib(`↩️ ${fmtImpAt(r.created_at)} · ${String(r.file || r.kind).slice(0, 28)}`, `bu:ask:${r.id}`)]) }
  });
}
async function undoAsk(chatId: number, id: number) {
  const { data: r } = await admin.from('crm_bot_imports').select('*').eq('id', id).maybeSingle();
  if (!r) return void send(chatId, 'Import topilmadi.', { reply_markup: MENU });
  if (r.undone_at) return void send(chatId, `Bu import allaqachon bekor qilingan (${fmtImpAt(r.undone_at)}${r.undone_by ? ', ' + esc(r.undone_by) : ''}).`, { reply_markup: MENU });
  const u = r.undo || {};
  const lines = [
    (u.created || []).length ? `🗑 ${u.created.length} ta yangi qo‘shilgan o‘quvchi o‘chiriladi` : '',
    (u.before || []).length ? `🔄 ${u.before.length} ta o‘quvchining bali avvalgi holatiga qaytariladi` : '',
    (u.phones || []).length ? `📞 ${u.phones.length} ta qo‘shilgan telefon bo‘shatiladi` : '',
    (u.subs || []).length ? `📝 ${u.subs.length} ta natija yozuvi o‘chiriladi` : '',
    (u.classes || []).length ? `🗂 yangi yaratilgan ${u.classes.length} ta sinf (bo‘sh qolsa) o‘chiriladi` : '',
    (u.schools || []).length ? `🏫 yangi yaratilgan ${u.schools.length} ta maktab (bo‘sh qolsa) o‘chiriladi` : ''
  ].filter(Boolean);
  await send(chatId, `↩️ <b>Importni bekor qilish</b>\n${r.kind === 'roster' ? '📋 Excel ro‘yxat' : '🏫 Maktab natijalari'} · ${fmtImpAt(r.created_at)} · ${esc(r.by_name || '')}\n📄 ${esc(r.file || '')}\n\n${lines.join('\n') || 'O‘zgarish yo‘q.'}\n\nℹ️ Import’dan keyin CRM’da tahrir qilingan o‘quvchilar o‘chirilmaydi.\n\nRostdan bekor qilinsinmi?`, {
    reply_markup: { inline_keyboard: [[ib('✅ Ha, bekor qilish', `bu:do:${id}`), ib('❌ Yo‘q', 'bu:no')]] }
  });
}
async function undoDo(chatId: number, id: number, pr: any) {
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'typing' });
  const { data, error } = await admin.rpc('crm_bot_undo_import', { p_id: id, p_by: pr?.full_name || null });
  const r: any = data || {};
  if (error || !r.ok) return void send(chatId, r.error === 'already' ? 'Bu import allaqachon bekor qilingan.' : `⚠️ Bekor qilib bo‘lmadi: ${esc(error?.message || r.error || 'xato')}`, { reply_markup: MENU });
  const txt = `↩️ <b>Import bekor qilindi</b>\n\n` + [
    r.deleted ? `🗑 O‘chirildi: <b>${r.deleted}</b> o‘quvchi` : '',
    r.kept ? `✋ Qoldirildi (keyin tahrir qilingan): <b>${r.kept}</b>${(r.keptNames || []).length ? ` — ${esc(r.keptNames.join(', '))}` : ''}` : '',
    r.restored ? `🔄 Bali qaytarildi: <b>${r.restored}</b>` : '',
    r.skipped ? `⏭ Keyin yangi natija yozilgani uchun tegilmadi: ${r.skipped}` : '',
    r.phonesCleared ? `📞 Telefon bo‘shatildi: ${r.phonesCleared}` : '',
    r.subs ? `📝 Natija yozuvi o‘chirildi: ${r.subs}` : '',
    r.classes ? `🗂 Bo‘sh sinf o‘chirildi: ${r.classes}` : '',
    r.schools ? `🏫 Bo‘sh maktab o‘chirildi: ${r.schools}` : ''
  ].filter(Boolean).join('\n');
  await send(chatId, txt, { reply_markup: MENU });
  await notifyAdmin(`↩️ Excel import bekor qilindi (bot): ${esc(pr?.full_name || '')} · #${id} · ${r.deleted || 0} o‘chirildi, ${r.restored || 0} bali qaytarildi, ${r.kept || 0} qoldirildi`);
}

async function rosterImport(chatId: number) {
  const s = await getSession(chatId);
  if (s.step !== 'ro_confirm') return void send(chatId, 'Faylni qaytadan yuboring.', { reply_markup: MENU });
  await setSession(chatId, 'ro_busy', {});
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'typing' });
  const rows = (s.data.rows || []).filter((r: any) => r.school && r.cls);
  const tot = { created: 0, existed: 0, phones: 0, newClasses: 0, newSchools: 0 };
  const undo: any = { created: [], phones: [], classes: [], schools: [] };
  let failMsg = '';
  for (let i = 0; i < rows.length; i += 400) {
    const { data, error } = await admin.rpc('crm_bot_import_roster', { p_rows: rows.slice(i, i + 400), p_by: s.data.by || null });
    if (error) { failMsg = `⚠️ Xatolik: ${esc(error.message)}\n${i ? `${i} ta o‘quvchi joylandi.` : ''}`; break; }
    for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += Number((data as any)?.[k]) || 0;
    const d: any = data || {};
    undo.created.push(...(d.createdIds || [])); undo.phones.push(...(d.phoneIds || [])); undo.classes.push(...(d.classes || [])); undo.schools.push(...(d.schools || []));
  }
  await setSession(chatId, null);
  const summary = `${tot.created} yangi o‘quvchi, ${tot.phones} telefon${tot.newClasses ? `, ${tot.newClasses} sinf` : ''}${tot.newSchools ? `, ${tot.newSchools} maktab` : ''}`;
  const impId = (undo.created.length || undo.phones.length || undo.classes.length || undo.schools.length)
    ? await logImport({ kind: 'roster', chatId, tgId: s.data.tgId, by: s.data.by, file: s.data.file, school: rows[0]?.school || null, summary, undo }) : null;
  const undoKb = impId ? { inline_keyboard: [[ib('↩️ Bu importni bekor qilish', `bu:ask:${impId}`)]] } : MENU;
  if (failMsg) return void send(chatId, failMsg, { reply_markup: undoKb });
  const groups = groupRoster(rows.map((r: any) => ({ cls: r.cls, school: r.school, schoolName: r.schoolName })));
  await send(chatId, `✅ <b>Ro‘yxat CRM’ga joylandi</b>\n\n➕ Yangi o‘quvchi: <b>${tot.created}</b>\n♻️ Avvaldan bor edi: <b>${tot.existed}</b>${tot.phones ? ` (${tot.phones} tasiga telefon qo‘shildi)` : ''}${tot.newClasses ? `\n🆕 Yangi sinf: ${tot.newClasses}` : ''}${tot.newSchools ? `\n🏫 Yangi maktab: ${tot.newSchools}` : ''}\n\n${groups.map(g => `🏫 ${esc(g.school)}: ${g.classes.map(c => `${esc(c.cls)} (${c.n})`).join(', ')}`).join('\n')}`.slice(0, 4000), { reply_markup: undoKb });
  await notifyAdmin(`📋 Excel ro‘yxat (bot): ${esc(s.data.by || '')} · ${esc(s.data.file || '')} — ${tot.created} yangi, ${tot.existed} bor edi`);
}

async function ebChooseSchool(chatId: number) {
  const s = await getSession(chatId);
  let q = admin.from('crm_schools').select('id,data').order('id');
  if (s.data.schoolFilter) q = q.eq('id', s.data.schoolFilter);
  const { data: schools } = await q;
  const list = (schools || []).map(x => ({ id: x.id as string, name: ((x.data as any)?.name || x.id) as string }));
  if (!list.length) return void send(chatId, 'Maktablar topilmadi.', { reply_markup: MENU });
  if (list.length === 1) return ebSchoolPicked(chatId, list[0].id);
  await send(chatId, '🏫 Qaysi maktab natijalari?', { reply_markup: { inline_keyboard: list.map(x => [ib(`🏫 ${x.name}`, `ebs:${x.id}`)]) } });
}

async function ebSchoolPicked(chatId: number, school: string) {
  const s = await getSession(chatId);
  if (s.step !== 'eb_target') return;
  if (s.data.schoolFilter && s.data.schoolFilter !== school) return;
  const hasCls = (s.data.records || []).some((r: any) => r.cls);
  if (hasCls) return ebImportSchool(chatId, school, null);
  const { data: classes } = await admin.from('crm_classes').select('name').eq('school_id', school);
  const names = (classes || []).map(c => c.name as string).sort((a, b) => a.localeCompare(b, 'uz', { numeric: true }));
  await setSession(chatId, 'eb_target', { ...s.data, school });
  const rows = [];
  for (let i = 0; i < names.length; i += 4) rows.push(names.slice(i, i + 4).map(n => ib(n, `ebc:${n}`)));
  await send(chatId, '🗂 Faylda sinf ustuni yo‘q. Barcha o‘quvchilar qaysi sinfga yozilsin?', { reply_markup: { inline_keyboard: rows } });
}

// 🏫 Maktab natijalari: 1) sinf ro'yxati bilan solishtirish (xulosa) → 2) tasdiqlansa CRM'ga yozish → 3) Excel hisobot
const EB_KIND: Record<string, string> = { exact: '✅ topildi', fuzzy: '🔤 o‘xshash', other: '🏫 boshqa sinfda', new: '🆕 yangi' };
async function ebSchoolRoster(school: string) {
  const out: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await admin.from('crm_students').select('id,class_name,data').eq('school_id', school).range(from, from + 999);
    out.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  return out.map((r: any) => ({ id: r.id, cls: String(r.class_name || r.data?.className || ''), name: String(r.data?.fullName || ''), phone: String(r.data?.phone || ''), sphone: String(r.data?.studentPhone || ''), key: matchKey(r.data?.fullName || ''), score: r.data?.score ?? null }));
}
async function ebImportSchool(chatId: number, school: string, forcedClass: string | null) {
  const s = await getSession(chatId);
  if (s.step !== 'eb_target') return;
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'typing' });
  const records = (s.data.records || []) as any[];
  const [{ data: classes }, { data: tests }, { data: sc }, students] = await Promise.all([
    admin.from('crm_classes').select('name').eq('school_id', school),
    admin.from('crm_tests').select('code,title,q1_count,w1,w2,grades').eq('active', true).eq('kind', 'school').order('created_at', { ascending: false }),
    admin.from('crm_schools').select('data').eq('id', school).maybeSingle(),
    ebSchoolRoster(school)
  ]);
  const schoolName = (sc?.data as any)?.name || school;
  const byKey = new Map((classes || []).map(c => [classKey(c.name as string), c.name as string]));
  const testFor = (cls: string) => { const g = Number(String(cls).match(/\d+/)?.[0] || 0); return (tests || []).find(t => (t.grades || []).includes(g)); };
  const used = new Set<number>();
  const items: any[] = [], skipped: string[] = [];
  for (const rec of records) {
    const cls = forcedClass || byKey.get(classKey(rec.cls));
    if (!cls) { skipped.push(`${rec.name} (sinf: ${rec.cls || '—'})`); continue; }
    const t = testFor(cls);
    const sc2 = computeScore(rec, Number(t?.w1) || 1, Number(t?.w2) || 1);
    if (!sc2) { skipped.push(`${rec.name} (ball yo‘q)`); continue; }
    const m = matchStudent(rec.name, cls, students, used);
    if (m.st) used.add(m.st.id);
    items.push({ name: rec.name, row: rec.row, cls, q1: sc2.q1, q2: sc2.q2, score: sc2.score, correct: rec.correct ?? null, test: t?.code || 'EVALBEE', filePhone: rec.phone ? normPhone(rec.phone) : null,
      kind: m.kind, sid: m.st?.id ?? null, crmName: m.st?.name || '', crmCls: m.st?.cls || '', phone: m.st?.phone || '', sphone: m.st?.sphone || '' });
  }
  const touched = new Set(items.map(x => x.cls));
  const noResult = students.filter(x => touched.has(x.cls) && !used.has(x.id)).length;
  await setSession(chatId, 'eb_target', { ...s.data, school, schoolName, items, skipped, noResult });
  const cnt = (k: string) => items.filter(x => x.kind === k).length;
  const found = items.filter(x => x.sid);
  const perCls = [...touched].sort((a, b) => a.localeCompare(b, 'uz', { numeric: true })).map(c => { const xs = items.filter(x => x.cls === c); return `• <b>${esc(c)}</b>: ${xs.length} natija · ✅ ${xs.filter(x => x.sid).length} · 🆕 ${xs.filter(x => !x.sid).length}`; });
  const fuzzy = items.filter(x => x.kind === 'fuzzy' || x.kind === 'other').slice(0, 12).map(x => `• ${esc(x.name)} → <b>${esc(x.crmName)}</b>${x.kind === 'other' ? ` (${esc(x.crmCls)})` : ''}`);
  await send(chatId,
    `🔎 <b>Solishtirish · ${esc(schoolName)}</b>\n📄 ${esc(s.data.file || '')} · ${items.length + skipped.length} qator\n\n` +
    `✅ Sinfda topildi: <b>${cnt('exact')}</b>\n🔤 O‘xshash ism bilan topildi: <b>${cnt('fuzzy')}</b>\n🏫 Boshqa sinfda topildi: <b>${cnt('other')}</b>\n🆕 CRM’da yo‘q — yangi qo‘shiladi: <b>${cnt('new')}</b>\n` +
    `📞 Topilganlardan raqami bor: <b>${found.filter(x => x.phone || x.sphone).length}</b> / ${found.length}\n👻 Sinfda bor, natijasi yo‘q: <b>${noResult}</b>${skipped.length ? `\n⚠️ O‘tkazib yuboriladi: <b>${skipped.length}</b>` : ''}\n\n` +
    `${perCls.join('\n')}${fuzzy.length ? `\n\n<b>O‘xshash / boshqa sinf (tekshiring):</b>\n${fuzzy.join('\n')}` : ''}${skipped.length ? `\n\n<b>O‘tkazib yuboriladi:</b>\n${skipped.slice(0, 10).map(x => '• ' + esc(x)).join('\n')}` : ''}\n\nCRM’ga yozaymi?`,
    { reply_markup: { inline_keyboard: [[ib('✅ Tasdiqlash va CRM’ga yozish', 'ebk:ok')], [ib('📄 Solishtirish jadvali (Excel)', 'ebk:xl'), ib('❌ Bekor qilish', 'eb:cancel')]] } });
}
function ebReportXlsx(items: any[], schoolName: string) {
  const rows = [...items].sort((a, b) => Number(!!(b.phone || b.sphone)) - Number(!!(a.phone || a.sphone)) || b.score - a.score).map((x, i) => ({
    '№': i + 1, 'F.I.Sh. (fayl)': x.name, 'CRM’dagi ism': x.crmName || '', 'Sinf': x.cls, '1-fan': x.q1, '2-fan': x.q2, 'Ball': x.score,
    'Holat': (EB_KIND[x.kind] || x.kind).replace(/^\S+\s/, '') + (x.kind === 'other' ? ` (${x.crmCls})` : ''), 'Ota-ona raqami (CRM)': x.phone || (x.kind === 'new' ? x.filePhone || '' : ''), 'O‘quvchi raqami': x.sphone || ''
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 4 }, { wch: 28 }, { wch: 28 }, { wch: 7 }, { wch: 6 }, { wch: 6 }, { wch: 7 }, { wch: 18 }, { wch: 18 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, String(schoolName).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Natijalar');
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
}
async function ebSendXlsx(chatId: number, items: any[], schoolName: string, caption: string) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('document', new Blob([ebReportXlsx(items, schoolName)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Natijalar_${String(schoolName).replace(/[^\p{L}\d]+/gu, '_').slice(0, 30)}.xlsx`);
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  const r = await tg(await token(), 'sendDocument', form);
  if (!r?.ok) await send(chatId, '⚠️ Excel faylni yuborib bo‘lmadi.');
}
async function ebWriteSchool(chatId: number) {
  const s = await getSession(chatId);
  if (s.step !== 'eb_target' || !Array.isArray(s.data.items)) return void send(chatId, 'Faylni qaytadan yuboring.', { reply_markup: MENU });
  await setSession(chatId, 'eb_busy', {});
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'typing' });
  const { items, school, schoolName } = s.data as any;
  const now = new Date().toISOString();
  let updated = 0, created = 0, phoneAdded = 0;
  const errs: string[] = [];
  // Bor o'quvchilar: natija yoziladi; CRM'dagi raqam saqlanadi, bo'sh bo'lsa fayldagisi qo'shiladi
  const ids = items.filter((x: any) => x.sid).map((x: any) => x.sid);
  const cur = new Map<number, any>();
  for (let i = 0; i < ids.length; i += 200) { const { data } = await admin.from('crm_students').select('id,data').in('id', ids.slice(i, i + 200)); (data || []).forEach((r: any) => cur.set(Number(r.id), r.data || {})); }
  const undo: any = { at: now, created: [], before: [], subs: [], rpcMatched: 0 };
  const work = items.map((x: any) => async () => {
    if (x.sid) {
      const d = cur.get(Number(x.sid));
      if (!d) { errs.push(x.name); return; }
      undo.before.push({ id: Number(x.sid), q1: d.q1 ?? null, q2: d.q2 ?? null, score: d.score ?? null, lastExam: d.lastExam ?? null, phone: d.phone ?? null, callStatus: d.callStatus ?? null });
      const patch: any = { ...d, q1: x.q1, q2: x.q2, score: x.score, lastExam: { test: x.test, score: x.score, at: now } };
      if (!d.phone && x.filePhone) { patch.phone = x.filePhone; if (!d.callStatus || d.callStatus === 'Raqamsiz') patch.callStatus = 'Yangi'; x.phone = x.filePhone; phoneAdded++; }
      const { error } = await admin.from('crm_students').update({ data: patch, updated_at: now }).eq('id', x.sid);
      if (error) { errs.push(x.name); return; }
      updated++;
    } else {
      const { data: r, error } = await admin.rpc('crm_bot_record_result', { p_school: school, p_class: x.cls, p_name: x.name, p_q1: x.q1, p_q2: x.q2, p_score: x.score, p_test: x.test, p_student_phone: null, p_parent_phone: x.filePhone });
      if (error) { errs.push(x.name); return; }
      const row = (r as any[])?.[0];
      x.sid = row?.student_id || null; x.crmName = row?.full_name || x.name;
      if (row?.matched) { updated++; undo.rpcMatched++; } else { created++; if (x.sid) undo.created.push(Number(x.sid)); }
    }
  });
  for (let i = 0; i < work.length; i += 8) await Promise.all(work.slice(i, i + 8).map((f: any) => f()));
  const subs = items.map((x: any) => ({ test_code: x.test, source: 'evalbee-bot', chat_id: chatId, student_name: x.name, correct: x.correct ?? (x.q1 + x.q2), q1_correct: x.q1, q2_correct: x.q2, score: x.score, school_id: school, class_name: x.cls, student_id: x.sid || null, proctor_id: s.data.proctorId, details: { file: s.data.file, row: x.row, match: x.kind } }));
  if (subs.length) {
    const { data: ins } = await admin.from('crm_omr_submissions').insert(subs).select('id');
    undo.subs = (ins || []).map((r: any) => r.id);
  }
  await setSession(chatId, null);
  const impId = await logImport({ kind: 'results', chatId, tgId: s.data.tgId, by: s.data.proctorName, file: s.data.file, school, summary: `${schoolName}: ${updated} natija, ${created} yangi o‘quvchi`, undo });
  const withPhone = items.filter((x: any) => x.phone || x.sphone).length;
  await send(chatId,
    `✅ <b>Natijalar CRM’ga yozildi</b> · ${esc(schoolName)}\n\n🔄 Bor o‘quvchilarga natija: <b>${updated}</b>${phoneAdded ? ` (📞 ${phoneAdded} tasiga fayldagi raqam qo‘shildi)` : ''}\n🆕 Sinfga yangi qo‘shildi: <b>${created}</b>\n📞 Raqami bor: <b>${withPhone}</b> / ${items.length}` +
    `${(s.data.skipped || []).length ? `\n⚠️ O‘tkazib yuborildi: <b>${s.data.skipped.length}</b>` : ''}${errs.length ? `\n❗ Xato: ${errs.length} (${esc(errs.slice(0, 5).join(', '))})` : ''}\n\n📄 Natija va raqamlar jadvali quyida 👇`, { reply_markup: impId ? { inline_keyboard: [[ib('↩️ Bu importni bekor qilish', `bu:ask:${impId}`)]] } : MENU });
  await ebSendXlsx(chatId, items, schoolName, `📄 <b>${esc(schoolName)}</b> — natijalar va CRM’dagi raqamlar (raqamlilar yuqorida, ball bo‘yicha)`);
  await notifyAdmin(`📥 Maktab natijalari (bot): ${esc(s.data.proctorName || '')} · ${esc(schoolName)} · ${updated} yangilandi, ${created} yangi, ${(s.data.skipped || []).length} o‘tkazildi`);
}

async function ebImportMock(chatId: number) {
  const s = await getSession(chatId);
  if (s.step !== 'eb_target') return;
  await setSession(chatId, 'eb_busy', {});
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'typing' });
  const records = (s.data.records || []) as any[];
  const [{ data: regs }, rules] = await Promise.all([
    admin.from('crm_mock_registrations').select('id,full_name,room,session,phone,subject1,level,subject2,level2,teacher').neq('status', 'Bekor'),
    cachedSetting<any>('mockRules', { w1: 1.5, w2: 1 })
  ]);
  const byName = new Map<string, any>();
  (regs || []).forEach(r => byName.set(nameKey(r.full_name), r));
  const byId = new Map((regs || []).map(r => [r.id, r]));
  let matched = 0, extra = 0;
  const skipped: string[] = [];
  const upserts: any[] = [];
  for (const rec of records) {
    const sc2 = computeScore(rec, Number(rules?.w1) || 1.5, Number(rules?.w2) || 1);
    if (!sc2) { skipped.push(`${rec.name} (ball yo‘q)`); continue; }
    const reg = byName.get(nameKey(rec.name)) || (/km/i.test(rec.roll) ? byId.get(regIdOf(rec.roll)) : null);
    const key = nameKey(rec.name);
    let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 9_000_000;
    const id = reg ? 700000000 + Number(reg.id) : 980000000 + h;
    reg ? matched++ : extra++;
    upserts.push({ id, data: {
      id, fullName: reg?.full_name || rec.name, room: reg?.room || 'EvalBee', session: reg?.session || '', q1: sc2.q1, q2: sc2.q2, score: sc2.score,
      phone: reg?.phone || rec.phone || '', source: 'evalbee',
      ...(reg ? { regId: reg.id, subject1: reg.subject1 || 'Matematika', level: reg.level || 'Oson', subject2: reg.subject2 || 'Ingliz tili', level2: reg.level2 || 'Oson', teacher: reg.teacher || '' } : {})
    } });
  }
  for (let i = 0; i < upserts.length; i += 200) await admin.from('crm_mock_students').upsert(upserts.slice(i, i + 200));
  await setSession(chatId, null);
  await send(chatId,
    `✅ <b>EvalBee importi tugadi</b> · 🧒 Kids Mock\n\n` +
    `🔗 Ariza bilan bog‘landi: <b>${matched}</b>\n➕ Arizasiz qo‘shildi: <b>${extra}</b>\n⚠️ O‘tkazib yuborildi: <b>${skipped.length}</b>` +
    (skipped.length ? `\n\n${skipped.slice(0, 15).map(x => '• ' + esc(x)).join('\n')}` : '') +
    `\n\nNatijalar CRM → 🏆 KIDS MOCK bo‘limida.`, { reply_markup: MENU });
  await notifyAdmin(`📥 EvalBee (bot) · Kids Mock: ${matched} bog‘landi, ${extra} arizasiz, ${skipped.length} o‘tkazildi`);
}

// ---------------------------------------------------------
// 📱 Android ilova «Registan Imtihon»: kirishni tasdiqlash, APK tarqatish
// Ilova: miniapp appStart(nonce) → shu yerda /start app_<nonce> → ✅ → ilova appPoll bilan token oladi.
// ---------------------------------------------------------
const APP_TTL = 10 * 60_000;
const APK_MIME = 'application/vnd.android.package-archive';
const hhmm = (iso: string) => new Date(Date.parse(iso) + 5 * 3600_000).toISOString().slice(11, 16);

async function appLoginAsk(chatId: number, nonce: string, from: any) {
  const { data: x } = await admin.from('crm_app_logins').select('*').eq('nonce_hash', await sha256Hex(nonce)).maybeSingle();
  if (!x || Date.now() - Date.parse(x.created_at) > APP_TTL) return void send(chatId, '⌛ Kirish havolasi eskirgan.\nIlovada «Telegram orqali kirish» tugmasini qayta bosing.', { reply_markup: MENU });
  if (x.confirmed_at || x.rejected_at) return void send(chatId, 'ℹ️ Bu kirish so‘rovi allaqachon ko‘rib chiqilgan.', { reply_markup: MENU });
  if (x.asked_tg && Number(x.asked_tg) !== Number(from?.id)) return void send(chatId, '⛔ Bu kirish havolasi boshqa akkauntda ochilgan. Ilovada qayta bosing.', { reply_markup: MENU });
  if (!x.asked_tg) await admin.from('crm_app_logins').update({ asked_tg: from?.id }).eq('id', x.id).is('asked_tg', null);
  await send(chatId, `📱 <b>Android ilovaga kirish</b>\n\nQurilma: <b>${esc(x.device || 'Android')}</b>${x.app_ver ? ` · ilova v${esc(x.app_ver)}` : ''}\nSo‘rov vaqti: ${hhmm(x.created_at)}\n\n` +
    'Tasdiqlasangiz, shu qurilmadagi <b>Registan Imtihon</b> ilovasi Telegram akkauntingiz nomidan ishlaydi: arizalar, natijalar, ustoz va nazoratchi bo‘limlari.\n\n' +
    '⚠️ Ilovada tugmani <b>o‘zingiz bosmagan</b> bo‘lsangiz — tasdiqlamang.',
    { reply_markup: { inline_keyboard: [[ib('✅ Tasdiqlash', `app:ok:${x.id}`), ib('❌ Rad etish', `app:no:${x.id}`)]] } });
}

async function appCallback(chatId: number, data: string, q: any) {
  const [, act, arg] = data.split(':');
  if (act === 'ok' || act === 'no') {
    const now = new Date().toISOString();
    const patch = act === 'ok' ? { confirmed_at: now, tg_id: q.from?.id, first_name: q.from?.first_name || null, username: q.from?.username || null } : { rejected_at: now };
    const { data: up } = await admin.from('crm_app_logins').update(patch).eq('id', Number(arg) || 0).eq('asked_tg', q.from?.id || 0)
      .is('confirmed_at', null).is('rejected_at', null).gte('created_at', new Date(Date.now() - APP_TTL).toISOString()).select('device');
    const text = !up?.length ? 'ℹ️ Bu kirish so‘rovi eskirgan yoki allaqachon ko‘rib chiqilgan.\nKerak bo‘lsa, ilovada qayta bosing.'
      : act === 'ok' ? `✅ <b>Kirish tasdiqlandi</b> — ${esc(up[0].device || 'Android')}\n\nEndi <b>Registan Imtihon</b> ilovasiga qayting 📱`
      : '❌ Kirish rad etildi — ilovaga hech kim kirmaydi.';
    const r = q.message?.message_id ? await tg(await token(), 'editMessageText', { chat_id: chatId, message_id: q.message.message_id, text, parse_mode: 'HTML' }).catch(() => null) : null;
    if (!r?.ok) await send(chatId, text);
    return;
  }
  if (act === 'out') {
    const { data: rows } = await admin.from('crm_app_sessions').update({ revoked_at: new Date().toISOString() }).eq('tg_id', q.from?.id || 0).is('revoked_at', null).select('id');
    return void send(chatId, `🚪 ${rows?.length || 0} ta qurilmada ilovadan chiqildi.\nQayta kirish uchun ilovada «Telegram orqali kirish» ni bosing.`, { reply_markup: MENU });
  }
}

// Ilovadagi «Raqamni ulashish» (nazoratchi/ustoz): raqam yuborilgach pastdagi umumiy handler CRM ro'yxati bilan bog'laydi
async function pjoinAsk(chatId: number) {
  await send(chatId, '📱 <b>Raqamni ulash</b>\n\nCRM’dagi nazoratchi yoki ustozlar ro‘yxatida bo‘lsangiz, pastdagi tugma bilan raqamingizni yuboring — 🏫 Maktab bo‘limi avtomatik ochiladi.\nKeyin ilovaga qayting.',
    { reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }], [{ text: BTN_CANCEL }]], resize_keyboard: true, one_time_keyboard: true } });
}

async function androidHome(chatId: number, from: any) {
  const [apk, { count }] = await Promise.all([getSetting<any>('examApk', null), admin.from('crm_app_sessions').select('id', { count: 'exact', head: true }).eq('tg_id', from?.id || 0).is('revoked_at', null)]);
  if (!apk?.url) return void send(chatId, '📱 Android ilova tez orada chiqadi. Hozircha pastki chapdagi «Ilova» tugmasidan foydalaning.', { reply_markup: MENU });
  const caption = `📱 <b>Registan Imtihon</b> — Android ilova · v${esc(apk.name)}\n\n<b>O‘rnatish:</b>\n1) Faylni bosing → «O‘rnatish»\n2) Telefon so‘rasa — «Noma’lum manbalardan o‘rnatish»ga ruxsat bering\n3) Ilovani oching → «Telegram orqali kirish» → shu botda «✅ Tasdiqlash»` +
    (apk.notes ? `\n\n🆕 ${esc(apk.notes)}` : '');
  const kbd = { inline_keyboard: [[{ text: '⬇️ Havola orqali yuklab olish', url: String(apk.url) }], ...(count ? [[ib(`🚪 Ilovadan chiqish (${count} ta qurilma)`, 'app:out')]] : [])] };
  const t = await token();
  let r = apk.fileId ? await tg(t, 'sendDocument', { chat_id: chatId, document: apk.fileId, caption, parse_mode: 'HTML', reply_markup: kbd }).catch(() => null) : null;
  if (r?.ok) return;
  // Birinchi marta: faylni yuklab Telegram'ga yuboramiz va file_id ni eslab qolamiz (URL orqali APK yuborib bo'lmaydi)
  const res = await fetch(String(apk.url)).catch(() => null);
  if (res?.ok) {
    const f = new FormData();
    f.append('chat_id', String(chatId)); f.append('caption', caption); f.append('parse_mode', 'HTML'); f.append('reply_markup', JSON.stringify(kbd));
    f.append('document', new Blob([await res.arrayBuffer()], { type: APK_MIME }), `Registan-Imtihon-v${apk.name}.apk`);
    r = await tg(t, 'sendDocument', f).catch(() => null);
    const fid = r?.result?.document?.file_id;
    const cur = fid ? await getSetting<any>('examApk', null) : null;
    if (fid && Number(cur?.code) === Number(apk.code)) await setSettingNow('examApk', { ...cur, fileId: fid });
    if (r?.ok) return;
  }
  await send(chatId, caption, { reply_markup: kbd });
}

// CRON (x-cron-secret): yangi APK'ni GitHub'dagi aniq commit'dan Storage'ga ko'chirish va sozlamani yangilash
async function apkPublish(b: any) {
  const src = String(b.url || '');
  const m = /^https:\/\/raw\.githubusercontent\.com\/bekmurodovm460-sudo\/Registancrm\/([0-9a-f]{40})\/android\/release\/[\w.-]+\.apk$/.exec(src);
  if (!m) throw new Error('url');
  const code = Math.floor(Number(b.code) || 0), name = String(b.name || '').replace(/[^\w.]/g, '').slice(0, 20);
  if (!code || !name) throw new Error('code/name');
  const res = await fetch(src);
  if (!res.ok) throw new Error('fetch ' + res.status);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 50_000 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('APK emas');
  const file = `registan-imtihon-${name}.apk`;
  for (const p of [file, 'registan-imtihon.apk']) {
    const { error } = await admin.storage.from('app').upload(p, bytes, { contentType: APK_MIME, upsert: true, cacheControl: p === file ? '31536000' : '300' });
    if (error) throw new Error(`storage ${p}: ${error.message}`);
  }
  const prev = await getSetting<any>('examApk', null);
  const base = `${SUPABASE_URL}/storage/v1/object/public/app/`;
  const apk = { code, name, url: base + file, latest: base + 'registan-imtihon.apk', minCode: Math.floor(Number(b.minCode ?? prev?.minCode) || 0), notes: String(b.notes ?? '').slice(0, 300), size: bytes.length, sha: m[1], at: new Date().toISOString(), fileId: null };
  await setSettingNow('examApk', apk);
  return { ok: true, ...apk };
}

// ---------------------------------------------------------
// 🏠 Bosh menyu va bo'limlar (inline tugmalar bilan)
// ---------------------------------------------------------
async function miniAppUrl() {
  return await cachedSetting<string>('miniAppUrl', '', 300_000);
}

async function sendHome(chatId: number, firstName = '', userId?: number) {
  const [, app, pr, te] = await Promise.all([
    send(chatId, `👋 Assalomu alaykum${firstName ? ', <b>' + esc(firstName) + '</b>' : ''}!`, { reply_markup: MENU }),
    miniAppUrl(),
    userId ? getProctor(userId) : Promise.resolve(null),
    userId ? getActor(userId) : Promise.resolve(null)
  ]);
  const rows: any[] = [
    [ib('👨‍👩‍👧 Farzandim (ota-ona paneli)', 'pr:home')],
    [ib('📋 Kids Mock arizalarim', 'go:mine'), ib('📸 Natijani tekshirish', 'go:check')],
    [ib('🔑 Javoblar kaliti', 'go:keys'), ib('🏆 TOP-3 sovrindorlar', 'go:top')],
    [ib('🔍 Farzandim natijasi', 'go:result'), ib('🏅 Yutuqli karta', 'go:card')],
    [ib('👩‍🏫 Ustozlar', 'go:teacher')]
  ];
  // Nazoratchi/ustozlar uchun: Excel ro'yxatni CRM'ga yuklash (ota-onalarga ko'rinmaydi)
  if (pr?.role === 'maktab') rows.unshift([ib('🏫 Maktab profili', 'sp:home')]);
  else if (pr) rows.push([ib('📥 Excel yuklash (CRM’ga ro‘yxat)', 'xl:start')], [ib('↩️ Excel importni bekor qilish', 'bu:list')], [ib('📸 Tadbir rasmlari', 'se:new'), ib('📝 O‘zlashtirish ballari', 'sm:new')]);
  if (te?.mgr) rows.unshift([ib('🖥 CRM boshqaruvi (Kids Mock)', 'trk')], [ib('🧒 Kids Mock: ro‘yxatga olish (menejer)', te.acting ? 'tm:h' : 'tmg')], [ib('📋 Kids Mock: ro‘yxat va xonalar', 'trl')], [ib('📝 Kids Mock testlari (yuklash)', 'tt')], [ib('📱 Kids Mock: ota-onalarga SMS', 'tsm')]);
  else if (te?.status === 'active') rows.unshift([ib('👩‍🏫 Kids Mock: o‘quvchilarim', 'tm:h')]);
  if (app) rows.push([{ text: '📱 Ilovani ochish', web_app: { url: app } }]);
  if ((await cachedSetting<any>('examApk', null))?.url) rows.push([ib('🤖 Android ilova (APK)', 'go:android')]);
  const caption = '<b>Registan LC</b> — you belong here! 🧡\n\n' +
    '🧒 <b>Kids Mock</b> — ro‘yxatni Kids ustozi qiladi, arizangizni ko‘rish\n' +
    '📸 <b>Natija</b> — varaq rasmini yuborib ballni bilish\n' +
    '🔑 <b>Javoblar</b> — imtihon kalitlari\n' +
    '📊 <b>Natijalar</b> — TOP-3 va yutuqli kartalar\n' +
    '👨‍👩‍👧 <b>Ota-ona</b> — farzandingiz guruhi, dars jadvali, Kids Mock va natijalari\n' +
    '👩‍🏫 <b>Ustozlar</b> — Kids o‘quvchilarni ro‘yxatga olish va daraja belgilash\n\n' +
    'Kerakli bo‘limni tanlang 👇';
  const r = await tg(await token(), 'sendPhoto', { chat_id: chatId, photo: BANNER_URL, caption, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } });
  if (!r?.ok) { console.error('tg sendPhoto fail', r?.error_code, r?.description); await send(chatId, caption, { reply_markup: { inline_keyboard: rows } }); }
}

async function sectionMock(chatId: number) {
  const app = await miniAppUrl();
  const rows: any[] = [
    [ib('📋 Arizalarim', 'go:mine'), ib('📸 Natijani tekshirish', 'go:check')],
    [ib('👩‍🏫 Ustozlar (ro‘yxatga olish)', 'go:teacher')]
  ];
  if (app) rows.push([{ text: '📱 Ilovani ochish', web_app: { url: app } }]);
  await send(chatId,
    '🧒 <b>Kids Mock</b>\n\n' +
    '• 1-fan: Matematika yoki Rus tili (Oson / Qiyin)\n' +
    '• 2-fan: Ingliz tili, Rus tili yoki Matematika (Oson / Qiyin)\n' +
    '• Har fandan 40 ta savol · xona avtomatik beriladi\n' +
    '• Ro‘yxatga olishni o‘quvchining Kids guruhi ustozi qiladi (2–8-sinf)\n\n' +
    'Tanlang 👇', { reply_markup: { inline_keyboard: rows } });
}

async function sectionResults(chatId: number) {
  await send(chatId,
    '📊 <b>Natijalar</b>\n\n' +
    '🔍 Farzandingiz balli va parallel o‘rni\n' +
    '🏆 Maktab va parallel bo‘yicha TOP-3\n' +
    '🏅 Sovrindorlar uchun yutuqli karta\n\n' +
    'Tanlang 👇', {
      reply_markup: { inline_keyboard: [
        [ib('🔍 Farzandim natijasi', 'go:result')],
        [ib('🏆 TOP-3 sovrindorlar', 'go:top'), ib('🏅 Yutuqli karta', 'go:card')]
      ] }
    });
}

async function sendHelp(chatId: number) {
  await send(chatId,
    '📖 <b>Yordam</b>\n\n' +
    `${M_MOCK} — arizalar (ro‘yxatni Kids ustozi qiladi)\n` +
    `${M_CHECK} — varaq rasmini yuborib ballni bilish\n` +
    `${M_KEYS} — e’lon qilingan javoblar kaliti\n` +
    `${M_RESULTS} — farzand natijasi, TOP-3, yutuqli karta\n` +
    `${M_TEACHER} — ustozlar: o‘quvchilarning Kids Mock darajasini belgilash\n` +
    `${M_PROCTOR} — maktab testlari nazoratchilari uchun\n` +
    '📱 <b>Ilova</b> — pastki chapdagi tugma\n' +
    '🤖 <b>Android ilova</b> — /android (telefonga o‘rnatiladigan ilova)\n\n' +
    '<b>Buyruqlar:</b> /start · /royxat · /tekshir · /javoblar · /natija · /top · /karta · /mening · /aloqa · /android · /cancel',
    { reply_markup: MENU });
}

// ---------------------------------------------------------
// 👩‍🏫 Ustozlar — Edutizim bilan bog'langan. Ustoz o'z fanidan o'quvchisining
// Kids Mock darajasini (Oson/Qiyin) belgilaydi; o'quvchi markazda boshqa Kids Mock
// fanidan ham o'qisa, o'sha fan ustoziga faqat o'z fanini belgilash uchun xabar boradi.
// ---------------------------------------------------------
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUBJ_BY_CODE: Record<string, string> = { MAT: 'Matematika', RUS: 'Rus tili', ENG: 'Ingliz tili' };
const SUBJ_ICON: Record<string, string> = { 'Matematika': '📐', 'Rus tili': '🇷🇺', 'Ingliz tili': '🇬🇧' };
type Link = { student_id: string; student_name: string; phone: string; parent_phone: string | null; group_id: string; group_name: string; teacher_id: string; teacher_name: string; course: string; subject: string | null; branch_id?: string };
// mgr — menejer (o'z ismi); acting — u qaysi Kids ustozi ro'yxati bilan ishlayapti
type Teacher = { tg_id: number; chat_id: number; edu_teacher_id: string; full_name: string; phone: string; status: string; session: string | null; mgr?: string; acting?: string };

async function edu(action: string, body: Record<string, unknown> = {}): Promise<any> {
  const secret = await getSecret('cron_secret');
  const r = await fetch(`${SUPABASE_URL}/functions/v1/edutizim-sync`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': secret }, body: JSON.stringify({ action, ...body })
  });
  return await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
}
// Kids Mock bitta filialda (standart: Globus) — boshqa filial guruhlari ustozlarga ko'rinmaydi
const KM_BRANCH_DEF = '668bda61c41ca0f9aa5e4b72';
const grBranchCache = new Map<string, { at: number; br: string }>();
async function groupBranches(ids: string[]) {
  const need = [...new Set(ids)].filter(id => { const c = grBranchCache.get(id); return !c || Date.now() - c.at > 600_000; });
  for (let i = 0; i < need.length; i += 200) {
    const { data, error } = await admin.from('crm_edu_groups').select('id,br:data->_branch->>id').in('id', need.slice(i, i + 200));
    if (error) { console.error('group branches', error.message); continue; }
    (data || []).forEach((g: any) => grBranchCache.set(String(g.id), { at: Date.now(), br: String(g.br || '') }));
  }
  return (id: string) => grBranchCache.get(id)?.br || '';
}
// Kids Mock filiallari bog'langan Edutizim filiallari (bo'lmasa — eski kidsMockBranch)
async function kmEduBranches(): Promise<Set<string>> {
  const ids = (await kmBranchList()).map(b => b.edu).filter(Boolean) as string[];
  return new Set(ids.length ? ids : [String((await getSetting<string>('kidsMockBranch', KM_BRANCH_DEF)) || KM_BRANCH_DEF)]);
}
async function eduLinks(teacher: string | null, student: string | null, allBranches = false): Promise<Link[]> {
  const { data, error } = await admin.rpc('crm_edu_links', { p_teacher: teacher, p_student: student });
  if (error) console.error('crm_edu_links', error.message);
  const links = ((data as Link[]) || []).filter(l => l.subject);
  const brOf = await groupBranches(links.map(l => l.group_id));
  links.forEach(l => { l.branch_id = brOf(l.group_id); });
  if (allBranches) return links;
  const km = await kmEduBranches();
  // filiali noma'lum guruh (eski nusxa) — chiqarib tashlanmaydi
  return links.filter(l => !l.branch_id || km.has(l.branch_id));
}
async function getTeacher(tg?: number): Promise<Teacher | null> {
  if (!tg) return null;
  const { data } = await admin.from('crm_exam_teachers').select('*').eq('tg_id', tg).maybeSingle();
  if (data) return data as Teacher;
  // Markaz botida (Registan · Markaz) tasdiqlangan ustoz — imtihon botida ham avtomatik ustoz
  const { data: u } = await admin.from('crm_edu_bot_users').select('tg_id,role,full_name,phone,employee_id').eq('tg_id', tg).maybeSingle();
  if (!u?.employee_id || ['pending', 'blocked', 'finance', 'media'].includes(u.role)) return null;
  const t: Teacher = { tg_id: tg, chat_id: tg, edu_teacher_id: u.employee_id, full_name: u.full_name || '', phone: u.phone || '', status: 'active', session: null };
  const { error } = await admin.from('crm_exam_teachers').upsert({ ...t, updated_at: new Date().toISOString() });
  if (error) console.error('auto teacher', error.message);
  return t;
}
async function mockSessions() { return await cachedSetting<string[]>('mockSessions', ['2026-11 (Noyabr Mock)']); }
async function teacherSession(t: Teacher) {
  const ss = await mockSessions();
  return t.session && ss.includes(t.session) ? t.session : ss[0] || '';
}
const phone998 = (p?: string | null) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? '+998' + d.slice(-9) : ''; };
const lvIcon = (lv?: string | null) => (lv === 'Qiyin' ? '🔴' : '🟢');
// Arizada shu fan qaysi o'rinda (1-fan / 2-fan) va kim belgilagan
function slotOf(reg: any, subject: string): 0 | 1 | 2 { return reg?.subject1 === subject ? 1 : reg?.subject2 === subject ? 2 : 0; }
function levelOf(reg: any, subject: string) {
  const s = slotOf(reg, subject);
  return s === 1 ? { level: reg.level as string, by: reg.level_by as string | null } : s === 2 ? { level: reg.level2 as string, by: reg.level2_by as string | null } : null;
}
const REG_T = 'id,chat_id,full_name,grade,phone,phone_src,student_phone,parent_name,session,room,status,subject1,level,level_by,subject2,level2,level2_by,edu_student_id,teacher,asked';

async function sendOrEdit(chatId: number, msgId: number | undefined, text: string, markup: any) {
  if (msgId) {
    const r = await tg(await token(), 'editMessageText', { chat_id: chatId, message_id: msgId, text, parse_mode: 'HTML', reply_markup: markup });
    if (r?.ok || /not modified/.test(r?.description || '')) return;
  }
  await send(chatId, text, { reply_markup: markup });
}

// Ism mosligi: Edutizim'dagi ism (birinchi so'z) arizadagi so'zlardan biriga mos bo'lishi shart
const normName = (s: string) => String(s || '').toLowerCase().replace(/[’'`ʻʼ‘]/g, '').replace(/\s+/g, ' ').trim().split(' ').filter(w => w.length >= 3);
const wordEq = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && a.slice(0, 4) === b.slice(0, 4));
async function matchEduStudent(phone: string, name: string): Promise<{ id: string; full_name: string } | null> {
  const digits = String(phone || '').replace(/\D/g, '').slice(-9);
  if (digits.length !== 9) return null;
  const { data } = await admin.rpc('crm_edu_by_phone', { p_digits: digits });
  const words = normName(name);
  const scored = ((data as any[]) || []).map(c => {
    const cw = normName(c.full_name);
    const first = cw[0] && words.some(w => wordEq(w, cw[0]));
    return { c, first, score: cw.filter(x => words.some(w => wordEq(w, x))).length };
  }).filter(x => x.first).sort((a, b) => b.score - a.score);
  if (!scored.length || (scored[1] && scored[1].score === scored[0].score)) return null;
  return scored[0].c;
}

async function startTeacher(chatId: number, userId?: number) {
  const mg = await getActor(userId);
  if (mg?.mgr) { await setSession(chatId, null); return mg.acting || mg.edu_teacher_id ? teacherHome(chatId, mg) : mgrPanel(chatId, mg); }
  const t = await getTeacher(userId);
  if (t?.status === 'blocked') return void send(chatId, '⛔ Ustozlar bo‘limiga kirish yopilgan. Administratorga murojaat qiling: /aloqa', { reply_markup: MENU });
  if (t?.status === 'pending') return void send(chatId, '⏳ So‘rovingiz administrator tasdig‘ini kutmoqda.', { reply_markup: MENU });
  if (t) { await setSession(chatId, null); return teacherHome(chatId, t); }
  await setSession(chatId, 't_contact', {});
  await send(chatId,
    '👩‍🏫 <b>Ustozlar bo‘limi</b>\n\nBu yerda o‘quvchilaringizning Kids Mock darajasini (🟢 Oson / 🔴 Qiyin) belgilaysiz.\n\n' +
    'Ulanish uchun <b>Edutizim’dagi raqamingizni</b> yuboring:\n' +
    '• pastdagi <b>📱 Raqamni yuborish</b> tugmasini bosing (tugma ko‘rinmasa, yozish joyi yonidagi ⌨️ belgisini bosing), yoki\n' +
    '• raqamni qo‘lda yozing: <b>+998 90 123 45 67</b> — bu holda administrator tasdiqlaydi.', {
      reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }], [{ text: BTN_CANCEL }]], resize_keyboard: true, is_persistent: true, input_field_placeholder: '+998 90 123 45 67' }
    });
}

async function linkTeacher(chatId: number, m: any) {
  // Kontakt tugmasi orqali — Telegram raqamni tasdiqlaydi (avtomatik ulanadi).
  // Qo'lda yozilgan raqam — admin tasdiqlaguncha kutadi.
  const typed = !m.contact;
  const raw = m.contact ? String(m.contact.phone_number || '') : String(m.text || '');
  const digits = raw.replace(/\D/g, '').slice(-9);
  if (typed && (digits.length !== 9 || raw.replace(/\D/g, '').length > 12)) return void send(chatId, '📱 Raqamni yuboring: pastdagi tugma orqali yoki qo‘lda yozing, masalan <b>+998 90 123 45 67</b>.');
  if (m.contact && m.contact.user_id !== m.from?.id) return void send(chatId, 'Faqat <b>o‘zingizning</b> raqamingizni yuboring.');
  const old = await getTeacher(m.from.id);
  if (old?.status === 'blocked') { await setSession(chatId, null); return void send(chatId, '⛔ Kirish yopilgan. /aloqa', { reply_markup: MENU }); }
  await send(chatId, '⏳ Edutizim’dan tekshirilmoqda…', { reply_markup: { remove_keyboard: true } });
  const r = await edu('employees');
  if (!r?.ok) { await setSession(chatId, null); return void send(chatId, '⚠️ Edutizim bilan bog‘lanib bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring.', { reply_markup: MENU }); }
  const emps = ((r.employees || []) as any[]).filter(e => e.digits === digits);
  let emp: any = null, links: Link[] = [];
  for (const e of emps) { const l = await eduLinks(e.id, null, true); if (l.length || !emp) { emp = e; links = l; } if (l.length) break; }
  await setSession(chatId, null);
  if (!emp) {
    await notifyAdmin(`👩‍🏫 Imtihon botiga ustoz bo‘lib ulanmoqchi: ${esc(m.from?.first_name || '')} · +998${digits} — Edutizim xodimlarida topilmadi.`);
    return void send(chatId, `❌ <b>+998${digits}</b> raqami Edutizim xodimlari ro‘yxatida topilmadi.\nEdutizim’dagi raqamingiz shu raqam bilan bir xil ekanini tekshiring yoki administratorga yozing: /aloqa`, { reply_markup: MENU });
  }
  const subjects = [...new Set(links.map(l => l.subject!))];
  const n = new Set(links.map(l => l.student_id)).size;
  const verified = !typed || (old?.status === 'active' && old.edu_teacher_id === emp.id);
  const t: Teacher = { tg_id: m.from.id, chat_id: chatId, edu_teacher_id: emp.id, full_name: emp.name, phone: '+998' + digits, status: verified ? 'active' : 'pending', session: old?.session || null };
  await admin.from('crm_exam_teachers').upsert({ ...t, updated_at: new Date().toISOString() });
  if (!verified) {
    await notifyAdmin(`👩‍🏫 Ustoz tasdiq kutmoqda: <b>${esc(emp.name)}</b> · +998${digits} (qo‘lda yozilgan) · ${esc(subjects.join(', ') || 'Kids Mock fani yo‘q')} · ${n} o‘quvchi\nTelegram: ${esc(m.from?.first_name || '')}${m.from?.username ? ' @' + esc(m.from.username) : ''} · ID ${m.from.id}`,
      { inline_keyboard: [[ib('✅ Tasdiqlash', `tu:${m.from.id}`), ib('🚫 Rad etish', `tb:${m.from.id}`)]] });
    return void send(chatId, `⏳ <b>${esc(emp.name)}</b>, so‘rovingiz administratorga yuborildi. Tasdiqlangach shu yerga xabar keladi.`, { reply_markup: MENU });
  }
  await notifyAdmin(`👩‍🏫 Imtihon botiga ustoz ulandi: <b>${esc(emp.name)}</b> · ${esc(subjects.join(', ') || 'Kids Mock fani yo‘q')} · ${n} o‘quvchi`, { inline_keyboard: [[ib('🚫 Bloklash', `tb:${m.from.id}`)]] });
  await send(chatId, `✅ <b>${esc(emp.name)}</b>, siz ustoz sifatida ulandingiz!`, { reply_markup: MENU });
  return teacherHome(chatId, t);
}

// Kids Mock: ro'yxatni faqat Kids guruhi ustozi kiritadi (2–8-sinf), ism/telefon Edutizim'dan.
// Ariza ikkala fan darajasi ustozlar tomonidan belgilanguncha "Daraja kutilmoqda" holatida turadi
// (CRM'da ko'rinmaydi) — hammasi belgilangach "Yangi" bo'lib CRM'ga tushadi.
const KM_PENDING = 'Daraja kutilmoqda';
const KM_GRADES = [2, 3, 4, 5, 6, 7, 8];
// Kids: guruh nomida "Kids" yoki ustoz Markaz botida "Kids ustoz" deb belgilangan (barcha guruhlari)
// yoki guruhning o'zi "kidsGroups" sozlamasida (nomida Kids bo'lmagan alohida guruhlar)
let KIDS_T: Set<string> = new Set();
let KIDS_G: Set<string> = new Set();
async function loadKidsTeachers() {
  const [t, g] = await Promise.all([getSetting<Record<string, string>>('kidsTeachers', {}), getSetting<Record<string, string>>('kidsGroups', {})]);
  KIDS_T = new Set(Object.keys(t || {}));
  KIDS_G = new Set(Object.keys(g || {}));
}
const isKidsLink = (l: Link) => /kids/i.test(String(l.group_name || '')) || KIDS_T.has(String(l.teacher_id || '')) || KIDS_G.has(String(l.group_id || ''));
const kmComplete = (r: any) => !!(r?.subject1 && r?.level_by && r?.subject2 && r?.level2_by);
const regLabel = (r: any) => `${r.subject1 ? `${SUBJ_ICON[r.subject1] || ''} ${r.subject1}: ${r.level_by ? `${lvIcon(r.level)} ${r.level}` : '⬜'}` : '1-fan: ⬜'} · ${r.subject2 ? `${SUBJ_ICON[r.subject2] || ''} ${r.subject2}: ${r.level2_by ? `${lvIcon(r.level2)} ${r.level2}` : '⬜'}` : '2-fan: ⬜'}`;

async function teacherStudents(t: Teacher, session: string) {
  await loadKidsTeachers();
  const links = (await eduLinks(t.edu_teacher_id, null)).filter(isKidsLink);
  const ids = [...new Set(links.map(l => l.student_id))];
  const regs: any[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await admin.from('crm_mock_registrations').select(REG_T).eq('session', session).in('edu_student_id', ids.slice(i, i + 150)).neq('status', 'Bekor');
    regs.push(...(data || []));
  }
  const byStudent = new Map(regs.map(r => [r.edu_student_id, r]));
  const seen = new Set<string>();
  const rows = links.filter(l => { const k = `${l.student_id}|${l.subject}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(l => { const reg = byStudent.get(l.student_id); const lv = levelOf(reg, l.subject!); return { ...l, reg, mark: lv?.by ? lv : null }; })
    .sort((a, b) => a.student_name.localeCompare(b.student_name));
  return rows;
}

// Ikkinchi fan ustozi: kim, botga ulanganmi, so'rov yuborilganmi
type Other = { subject: string; code: string; teacher: string; teacherId: string; chats: number[]; asked: string | null; link: Link };
type KmResult = { ok: boolean; error?: string; needGrade?: boolean; reg?: any; student?: string; subject?: string; level?: string; others?: Other[]; sent?: string[]; second?: { slot: 1 | 2; codes: string[] } | null; done?: boolean };

// Ota-ona ma'lumoti Edutizim'dan: ona raqami ustun, bo'lmasa ota; o'quvchining o'z raqami alohida
async function parentInfo(sid: string, l?: Link) {
  const { data } = await admin.from('crm_edu_students').select('id,ph:phone,par:data->parent').eq('id', sid).maybeSingle();
  const par = (data as any)?.par || {};
  const mom = phone998(par.motherPhoneNumber), dad = phone998(par.fatherPhoneNumber);
  const name = String((mom ? par.motherName : dad ? par.fatherName : '') || par.motherName || par.fatherName || '').trim();
  return { phone: mom || dad || phone998(l?.parent_phone) || null, name: name || null, student: phone998((data as any)?.ph) || phone998(l?.phone) || null };
}

// ---- Sinf taklifi: oldingi ariza (o'quv yili o'tgan bo'lsa +1) yoki Edutizim'dagi tug'ilgan sana ----
const TZ5 = 5 * 3600e3;
const schoolYear = (d: Date) => { const t = new Date(d.getTime() + TZ5); return t.getUTCMonth() >= 8 ? t.getUTCFullYear() : t.getUTCFullYear() - 1; };
// O'quv yili 1-sentabrdan; 7 yoshda 1-sinf. Faqat 2–8-sinf qabul qilinadi (xato sanalar tashlab yuboriladi)
function gradeFromBirth(bd: unknown, now = new Date()) {
  if (!bd) return null;
  const d = new Date(String(bd));
  if (isNaN(+d)) return null;
  const g = schoolYear(now) - new Date(d.getTime() + TZ5).getUTCFullYear() - 6;
  return KM_GRADES.includes(g) ? g : null;
}
async function suggestGrades(sids: string[]) {
  const out = new Map<string, number>();
  const ids = [...new Set(sids.filter(Boolean))];
  const now = new Date();
  for (let i = 0; i < ids.length; i += 150) {
    const part = ids.slice(i, i + 150);
    const [st, regs] = await Promise.all([
      admin.from('crm_edu_students').select('id,bd:data->>birthdate').in('id', part),
      admin.from('crm_mock_registrations').select('edu_student_id,grade,created_at').in('edu_student_id', part).neq('status', 'Bekor')
    ]);
    (st.data || []).forEach((s: any) => { const g = gradeFromBirth(s.bd, now); if (g) out.set(String(s.id), g); });
    const best = new Map<string, { at: number; g: number }>();
    (regs.data || []).forEach((r: any) => {
      const g0 = parseInt(String(r.grade || ''), 10);
      if (!g0) return;
      const at = r.created_at ? new Date(r.created_at).getTime() : now.getTime();
      const g = g0 + Math.max(0, schoolYear(now) - schoolYear(new Date(at)));
      const k = String(r.edu_student_id);
      if (!best.has(k) || best.get(k)!.at < at) best.set(k, { at, g });
    });
    best.forEach((v, k) => { if (KM_GRADES.includes(v.g)) out.set(k, v.g); });
  }
  return out;
}

// Boshqa ustozlar bilan to'ldirilmagan fan o'rni: qaysi fanlarni tanlash mumkin
function secondOptions(reg: any): { slot: 1 | 2; codes: string[] } | null {
  if (!reg) return null;
  if (!reg.subject1 || !reg.level_by) {
    if (reg.subject1 && !reg.level_by) return { slot: 1, codes: [SC[reg.subject1]] };
    return { slot: 1, codes: ['MAT', 'RUS'].filter(c => SUBJ_BY_CODE[c] !== reg.subject2) };
  }
  if (!reg.subject2 || !reg.level2_by) {
    if (reg.subject2 && !reg.level2_by) return { slot: 2, codes: [SC[reg.subject2]] };
    return { slot: 2, codes: ['ENG', 'RUS', 'MAT'].filter(c => SUBJ_BY_CODE[c] !== reg.subject1) };
  }
  return null;
}

// Ariza to'liq bo'lsa — CRM'ga (status "Yangi"), ustoz va ota-onaga xabar
async function kmSync(reg: any) {
  if (!kmComplete(reg) || reg.status !== KM_PENDING) return false;
  const { error } = await admin.from('crm_mock_registrations').update({ status: 'Yangi' }).eq('id', reg.id).eq('status', KM_PENDING);
  if (error) { console.error('km sync', error.message); return false; }
  reg.status = 'Yangi';
  await notifyAdmin(`🧒 Kids Mock arizasi CRM’ga tushdi: <b>${esc(reg.full_name)}</b> · ${esc(reg.grade || '')} · ${esc(regLabel(reg))} · 🚪 ${esc(reg.room || '')} · KM-${reg.id}`);
  if (reg.chat_id) await send(reg.chat_id, `✅ Farzandingiz <b>${esc(reg.full_name)}</b> Kids Mock’ga ro‘yxatga olindi.\n${esc(regLabel(reg))}\n🗓 ${esc(reg.session || '')} · 🚪 ${esc(reg.room || '')} · 🔖 KM-${reg.id}`).catch(() => {});
  return true;
}

// O'quvchining hali belgilanmagan boshqa fanlari va ularning ustozlari (xabar YUBORMAYDI)
async function otherTeachers(reg: any, links: Link[], exceptSubject: string | null): Promise<Other[]> {
  const bySubject = new Map<string, Link>();
  links.filter(l => l.subject !== exceptSubject).forEach(l => { if (!bySubject.has(l.subject!)) bySubject.set(l.subject!, l); });
  // belgilangan fan, yoki ikkala o'rin boshqa fanlar bilan band bo'lsa — kerak emas
  const need = [...bySubject].filter(([subject]) => !levelOf(reg, subject)?.by && !(!slotOf(reg, subject) && reg.level_by && reg.level2_by));
  if (!need.length) return [];
  const { data: ts } = await admin.from('crm_exam_teachers').select('chat_id,edu_teacher_id').in('edu_teacher_id', [...new Set(need.map(([, l]) => l.teacher_id))]).eq('status', 'active');
  return need.map(([subject, l]) => ({
    subject, code: SC[subject], teacher: l.teacher_name, teacherId: l.teacher_id, link: l,
    chats: ((ts || []) as any[]).filter(x => x.edu_teacher_id === l.teacher_id).map(x => Number(x.chat_id)),
    asked: reg.asked?.[subject]?.at || null
  }));
}

// Ikkinchi fan ustoziga so'rov: bitta xabarda bir yoki bir nechta o'quvchi, har biri uchun 🟢/🔴
async function sendAsk(chatId: number, items: { reg: any; o: Other }[], note: string) {
  for (let i = 0; i < items.length; i += 25) {
    const part = items.slice(i, i + 25);
    const one = items.length === 1;
    const lines = part.map((x, k) => `${one ? '👤' : `${i + k + 1}.`} <b>${esc(x.o.link.student_name)}</b> (${esc(x.o.link.group_name)})${x.reg.grade ? ` · ${esc(x.reg.grade)}` : ''} — ${SUBJ_ICON[x.o.subject] || ''} ${esc(x.o.subject)}`);
    const kb = part.map((x, k) => {
      const cb = `tlg:${x.o.link.student_id}:${x.o.code}:`;
      return one ? [ib('🟢 Oson', cb + 'O'), ib('🔴 Qiyin', cb + 'Q')] : [ib(`${i + k + 1}. ${x.o.link.student_name}`.slice(0, 28) + ' 🟢', cb + 'O'), ib('🔴', cb + 'Q')];
    });
    await send(chatId, `🧒 <b>Kids Mock</b> · ${esc(part[0].reg.session || '')}\n${note}\n\n${lines.join('\n')}\n\n` +
      `Siz o‘qitadigan fandan darajani belgilang 👇 (ikkala fan belgilangach ariza CRM’ga tushadi)`, { reply_markup: { inline_keyboard: kb } });
  }
}
async function markAsked(reg: any, subjects: string[], by: string) {
  if (!subjects.length) return;
  const asked = { ...(reg.asked || {}) };
  subjects.forEach(s => { asked[s] = { at: new Date().toISOString(), by }; });
  reg.asked = asked;
  const { error } = await admin.from('crm_mock_registrations').update({ asked }).eq('id', reg.id);
  if (error) console.error('km asked', error.message);
}

// Ota-ona ro'yxatidan keyin: boshqa fan ustozlariga darhol xabar (ustoz oqimida esa — faqat 📨 tugmasi bilan)
async function askOtherTeachers(reg: any, links: Link[], exceptSubject: string | null, note: string) {
  const others = await otherTeachers(reg, links, exceptSubject);
  const notified: string[] = [], missing: string[] = [];
  for (const o of others) {
    if (!o.chats.length) { missing.push(`${o.subject} — ${o.teacher}`); continue; }
    for (const c of o.chats) await sendAsk(c, [{ reg, o }], note);
    notified.push(`${o.subject} — ${o.teacher}`);
  }
  await markAsked(reg, others.filter(o => o.chats.length).map(o => o.subject), 'ota-ona');
  if (missing.length) await notifyAdmin(`⚠️ Kids Mock: <b>${esc(reg.full_name)}</b> (KM-${reg.id}) uchun ${missing.map(esc).join('; ')} ustozi imtihon botiga ulanmagan — ustozni botga ulang (👩‍🏫 Ustozlar) yoki ro‘yxatga olgan ustoz ikkinchi fanni o‘zi belgilaydi.`);
  return { notified, missing };
}

// Ustoz (yoki menejer) o'z fanidan darajani belgilaydi; ariza yo'q bo'lsa (faqat Kids guruhidagi o'quvchi) sinf bilan yaratiladi.
// Sinf berilmasa — taklif qilingan sinf (oldingi ariza / tug'ilgan sana). Ikkinchi fan ustoziga xabar BU YERDA yuborilmaydi.
async function kmSet(t: Teacher, sid: string, code: string, L: string, g?: number): Promise<KmResult> {
  await loadKidsTeachers();
  const subject = SUBJ_BY_CODE[code];
  const level = L === 'Q' ? 'Qiyin' : 'Oson';
  if (!subject) return { ok: false, error: 'Fan noto‘g‘ri' };
  const links = await eduLinks(null, sid);
  const mine = links.find(l => l.teacher_id === t.edu_teacher_id && l.subject === subject);
  if (!mine) return { ok: false, error: '⛔ Bu o‘quvchi sizning guruhingizda emas.' };
  const session = await teacherSession(t);
  let reg: any = await findOrLinkReg(session, mine);
  if (!reg) {
    if (!isKidsLink(mine)) return { ok: false, error: 'ℹ️ Kids Mock’ga o‘quvchini faqat uning <b>Kids</b> guruhi ustozi ro‘yxatga oladi.' };
    if (!g) g = (await suggestGrades([sid])).get(sid);
    if (!g || !KM_GRADES.includes(g)) return { ok: false, needGrade: true, student: mine.student_name, subject };
    const pi = await parentInfo(sid, mine);
    const { data, error } = await admin.from('crm_mock_registrations').insert({
      full_name: mine.student_name, phone: pi.phone || pi.student, phone_src: pi.phone ? 'parent' : pi.student ? 'student' : null, student_phone: pi.student, parent_name: pi.name, grade: `${g}-sinf`, session, room: await pickRoom(session, sid),
      source: 'teacher', edu_student_id: sid, teacher: t.full_name, status: KM_PENDING
    }).select(REG_T).single();
    if (error || !data) { console.error('teacher reg insert', error?.message); return { ok: false, error: '⚠️ Saqlab bo‘lmadi, qayta urinib ko‘ring.' }; }
    reg = data;
  } else if (!reg.phone || !reg.student_phone) {
    // eski ariza: ota-ona / o'quvchi raqami bo'sh bo'lsa Edutizim'dan to'ldiramiz
    const pi = await parentInfo(sid, mine);
    const fill: Record<string, unknown> = {};
    if (!reg.phone && (pi.phone || pi.student)) Object.assign(fill, { phone: pi.phone || pi.student, phone_src: pi.phone ? 'parent' : 'student' });
    if (!reg.student_phone && pi.student) fill.student_phone = pi.student;
    if (!reg.parent_name && pi.name) fill.parent_name = pi.name;
    if (Object.keys(fill).length) { await admin.from('crm_mock_registrations').update(fill).eq('id', reg.id); Object.assign(reg, fill); }
  }
  if (g && KM_GRADES.includes(g) && !reg.grade) {
    await admin.from('crm_mock_registrations').update({ grade: `${g}-sinf` }).eq('id', reg.id);
    reg.grade = `${g}-sinf`;
  }
  // Fan qaysi o'ringa yoziladi: 1-fan faqat Matematika/Rus tili; ustoz belgilagan o'rin boshqa ustoz tomonidan almashtirilmaydi
  let slot = slotOf(reg, subject);
  if (!slot) {
    const free2 = !reg.subject2 || !reg.level2_by;
    if (subject === 'Ingliz tili') slot = free2 ? 2 : 0;
    else if (!reg.subject1) slot = 1;
    else if (!reg.subject2) slot = 2;
    else if (!reg.level_by) slot = 1;
    else if (free2) slot = 2;
  }
  if (!slot) return { ok: false, error: `ℹ️ <b>${esc(mine.student_name)}</b> uchun ikkala fan boshqa ustozlar tomonidan belgilangan. O‘zgartirish kerak bo‘lsa, administratorga yozing.` };
  const patch: Record<string, unknown> = slot === 1 ? { subject1: subject, level, level_by: t.full_name } : { subject2: subject, level2: level, level2_by: t.full_name };
  const after = { ...reg, ...patch };
  patch.teacher = [...new Set([after.level_by, after.level2_by].filter(Boolean))].join(', ') || t.full_name;
  const { error } = await admin.from('crm_mock_registrations').update(patch).eq('id', reg.id);
  if (error) return { ok: false, error: '⚠️ Saqlab bo‘lmadi, qayta urinib ko‘ring.' };
  Object.assign(reg, patch);
  const others = (await otherTeachers(reg, links, subject)).filter(o => o.teacherId !== t.edu_teacher_id);
  const done = await kmSync(reg);
  // Ikkinchi fan ustozi markazda yo'q yoki botga ulanmagan (menejer esa har doim) — o'zi tanlashi mumkin
  const second = !kmComplete(reg) && (t.mgr || !others.some(o => o.chats.length)) ? secondOptions(reg) : null;
  return { ok: true, reg, student: mine.student_name, subject, level, others, second, done };
}

// Ikkinchi fan (markazda o'qimaydi yoki ustozi botda yo'q) — ro'yxatga olgan Kids ustozi / menejer tanlaydi
async function kmSecond(t: Teacher, regId: number, code: string, L: string): Promise<KmResult> {
  const subject = SUBJ_BY_CODE[code];
  const level = L === 'Q' ? 'Qiyin' : 'Oson';
  const { data: reg } = await admin.from('crm_mock_registrations').select(REG_T).eq('id', regId).maybeSingle();
  if (!reg || !subject) return { ok: false, error: 'Ariza topilmadi' };
  const links = reg.edu_student_id ? await eduLinks(null, reg.edu_student_id) : [];
  if (!links.some(l => l.teacher_id === t.edu_teacher_id)) return { ok: false, error: '⛔ Bu o‘quvchi sizning guruhingizda emas.' };
  if (!t.mgr && links.some(l => l.subject === subject && l.teacher_id !== t.edu_teacher_id)) {
    const { data: ts } = await admin.from('crm_exam_teachers').select('tg_id').in('edu_teacher_id', links.filter(l => l.subject === subject).map(l => l.teacher_id)).eq('status', 'active');
    if (ts?.length) return { ok: false, error: `ℹ️ ${esc(subject)} fanidan o‘quvchi markazda boshqa ustozda o‘qiydi — darajani o‘sha ustoz belgilaydi (📨 Ustozga yuborish).` };
  }
  const opt = secondOptions(reg);
  if (!opt || !opt.codes.includes(code)) return { ok: false, error: 'ℹ️ Bu fan o‘rni allaqachon belgilangan.' };
  const patch: Record<string, unknown> = opt.slot === 1 ? { subject1: subject, level, level_by: t.full_name } : { subject2: subject, level2: level, level2_by: t.full_name };
  const after = { ...reg, ...patch };
  patch.teacher = [...new Set([after.level_by, after.level2_by].filter(Boolean))].join(', ') || t.full_name;
  const { error } = await admin.from('crm_mock_registrations').update(patch).eq('id', reg.id);
  if (error) return { ok: false, error: '⚠️ Saqlab bo‘lmadi, qayta urinib ko‘ring.' };
  Object.assign(reg, patch);
  const done = await kmSync(reg);
  const others = done ? [] : (await otherTeachers(reg, links, null)).filter(o => o.teacherId !== t.edu_teacher_id);
  return { ok: true, reg, student: reg.full_name, subject, level, done, others, second: kmComplete(reg) ? null : secondOptions(reg) };
}

// 📨 Ustozga yuborish: bitta ariza bo'yicha ikkinchi fan ustoz(lar)iga so'rov
async function kmAsk(t: Teacher, regId: number): Promise<KmResult> {
  const { data: reg } = await admin.from('crm_mock_registrations').select(REG_T).eq('id', regId).maybeSingle();
  if (!reg) return { ok: false, error: 'Ariza topilmadi' };
  const links = reg.edu_student_id ? await eduLinks(null, reg.edu_student_id) : [];
  if (!links.some(l => l.teacher_id === t.edu_teacher_id)) return { ok: false, error: '⛔ Bu o‘quvchi sizning guruhingizda emas.' };
  if (kmComplete(reg)) return { ok: false, error: 'ℹ️ Ikkala fan darajasi allaqachon belgilangan.' };
  const others = (await otherTeachers(reg, links, null)).filter(o => o.teacherId !== t.edu_teacher_id);
  const ready = others.filter(o => o.chats.length);
  if (!ready.length) return { ok: false, error: others.length ? '⚠️ Ikkinchi fan ustozi imtihon botiga hali ulanmagan — fan va darajani o‘zingiz belgilang.' : 'ℹ️ O‘quvchi ikkinchi fanni markazda o‘qimaydi — fan va darajani o‘zingiz belgilang.' };
  const marks = [reg.level_by ? `${SUBJ_ICON[reg.subject1] || ''} ${esc(reg.subject1)}: <b>${esc(reg.level)}</b>` : '', reg.level2_by ? `${SUBJ_ICON[reg.subject2] || ''} ${esc(reg.subject2)}: <b>${esc(reg.level2)}</b>` : ''].filter(Boolean).join(' · ');
  const note = `📨 <b>${esc(t.full_name)}</b> ro‘yxatga oldi${marks ? ` (✅ ${marks})` : ''}.`;
  for (const o of ready) for (const c of o.chats) await sendAsk(c, [{ reg, o }], note);
  await markAsked(reg, ready.map(o => o.subject), t.full_name);
  ready.forEach(o => { o.asked = reg.asked[o.subject].at; });
  return { ok: true, reg, student: reg.full_name, others, sent: ready.map(o => `${o.subject} — ${o.teacher}`), second: t.mgr ? secondOptions(reg) : null };
}

// 📞 Ota-ona raqamini qo'lda kiritish (Edutizim'da yo'q bo'lsa)
async function kmParent(t: Teacher, regId: number, raw: string): Promise<{ ok: boolean; error?: string; reg?: any }> {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 12) return { ok: false, error: '📱 Raqamni to‘g‘ri yozing, masalan: +998 90 123 45 67' };
  const { data: reg } = await admin.from('crm_mock_registrations').select(REG_T).eq('id', regId).maybeSingle();
  if (!reg) return { ok: false, error: 'Ariza topilmadi' };
  const links = reg.edu_student_id ? await eduLinks(null, reg.edu_student_id) : [];
  if (!links.some(l => l.teacher_id === t.edu_teacher_id)) return { ok: false, error: '⛔ Bu o‘quvchi sizning guruhingizda emas.' };
  const phone = '+998' + digits.slice(-9);
  const { error } = await admin.from('crm_mock_registrations').update({ phone, phone_src: 'manual' }).eq('id', regId);
  if (error) return { ok: false, error: '⚠️ Saqlab bo‘lmadi, qayta urinib ko‘ring.' };
  Object.assign(reg, { phone, phone_src: 'manual' });
  return { ok: true, reg };
}

// Hali so'rov yuborilmagan, o'z fani belgilangan, to'liq bo'lmagan arizalar soni
function pendingAsk(rows: any[]) {
  return new Set(rows.filter(r => r.reg && r.mark && !kmComplete(r.reg) && !Object.keys(r.reg.asked || {}).length).map(r => r.reg.id)).size;
}

// 📨 Hammasini yuborish: har bir ikkinchi fan ustoziga BITTA guruhlangan xabar
async function kmAskAll(t: Teacher) {
  const session = await teacherSession(t);
  const rows = await teacherStudents(t, session);
  const regs = new Map<number, any>();
  rows.forEach(r => { if (r.reg && r.mark && !kmComplete(r.reg) && !Object.keys(r.reg.asked || {}).length) regs.set(r.reg.id, r.reg); });
  const byTeacher = new Map<string, { chats: number[]; name: string; items: { reg: any; o: Other }[] }>();
  const missing: string[] = [];
  for (const reg of [...regs.values()].slice(0, 80)) {
    const links = await eduLinks(null, reg.edu_student_id);
    const ready = (await otherTeachers(reg, links, null)).filter(o => o.teacherId !== t.edu_teacher_id && o.chats.length);
    if (!ready.length) { missing.push(reg.full_name); continue; }
    for (const o of ready) {
      const b = byTeacher.get(o.teacherId) || { chats: o.chats, name: o.teacher, items: [] };
      b.items.push({ reg, o });
      byTeacher.set(o.teacherId, b);
    }
  }
  const note = `📨 <b>${esc(t.full_name)}</b> quyidagi o‘quvchilarni Kids Mock’ga ro‘yxatga oldi.`;
  for (const b of byTeacher.values()) for (const c of b.chats) await sendAsk(c, b.items, note);
  const per = new Map<number, { reg: any; subs: string[] }>();
  for (const b of byTeacher.values()) for (const x of b.items) { const p = per.get(x.reg.id) || { reg: x.reg, subs: [] }; p.subs.push(x.o.subject); per.set(x.reg.id, p); }
  for (const p of per.values()) await markAsked(p.reg, p.subs, t.full_name);
  return { students: per.size, teachers: [...byTeacher.values()].map(b => `${b.name} (${b.items.length})`), missing };
}

// Ota-ona o'zi yozilgan bo'lsa — ustoz belgilagan daraja haqida xabar
async function kmParentNote(t: Teacher, r: KmResult) {
  if (!r.ok || !r.reg?.chat_id || r.done) return;
  await send(r.reg.chat_id, `👩‍🏫 Ustoz <b>${esc(t.mgr ? t.acting || t.full_name : t.full_name)}</b> farzandingiz <b>${esc(r.reg.full_name)}</b> uchun Kids Mock’da ${SUBJ_ICON[r.subject!]} ${esc(r.subject!)} fanidan <b>${esc(r.level!)}</b> darajani belgiladi.\n🔖 KM-${r.reg.id} · 🚪 ${esc(r.reg.room || '')}`).catch(() => {});
}

// 🟢 Ommaviy: belgilanmagan o'quvchilarning hammasiga bir xil daraja (taklif qilingan sinf bilan), ko'pi bilan 40 ta
async function kmBulk(t: Teacher, L: string) {
  const session = await teacherSession(t);
  const rows = (await teacherStudents(t, session)).filter(r => !r.mark);
  const sug = await suggestGrades(rows.filter(r => !r.reg?.grade).map(r => r.student_id));
  let ok = 0;
  const noGrade: string[] = [], errs: string[] = [], noParent: string[] = [];
  const todo = rows.filter(r => r.reg?.grade || sug.get(r.student_id));
  rows.filter(r => !(r.reg?.grade || sug.get(r.student_id))).forEach(r => noGrade.push(r.student_name));
  for (const r of todo.slice(0, 40)) {
    const x = await kmSet(t, r.student_id, SC[r.subject!], L, sug.get(r.student_id));
    if (x.needGrade) noGrade.push(r.student_name);
    else if (!x.ok) errs.push(r.student_name);
    else { ok++; if (noParentPh(x.reg)) noParent.push(r.student_name); await kmParentNote(t, x); }
  }
  return { ok, noGrade, errs, noParent, left: Math.max(0, todo.length - 40) };
}

const othersText = (r: KmResult) => (r.others || []).map(o =>
  `\n${SUBJ_ICON[o.subject] || ''} 2-fan: <b>${esc(o.subject)}</b> — ${esc(o.teacher)} ${o.chats.length ? (o.asked ? '· 📨 so‘rov yuborilgan' : '· botda ✅') : '· botga ulanmagan ❌'}`).join('');
const canAsk = (r: KmResult) => !r.done && (r.others || []).some(o => o.chats.length);

function kmResultText(r: KmResult) {
  const reg = r.reg;
  const lines = [
    `✅ Saqlandi: <b>${esc(r.student || reg.full_name)}</b>${reg.grade ? ` · ${esc(reg.grade)}` : ''}`,
    esc(regLabel(reg)),
    `🔖 KM-${reg.id} · 🚪 ${esc(reg.room || '')}`,
    parentLine(reg)
  ];
  if (r.done) { lines.push('\n🎉 Ikkala fan darajasi belgilandi — ariza CRM’ga tushdi.'); return lines.join('\n'); }
  const ot = othersText(r);
  if (ot) lines.push(ot);
  if (r.sent?.length) lines.push(`\n📨 Ustozga yuborildi: ${r.sent.map(esc).join('; ')}. Ustoz belgilagach ariza CRM’ga tushadi.`);
  else if ((r.others || []).some(o => o.chats.length && !o.asked)) lines.push('\n👇 “📨 Ustozga yuborish” tugmasini bosing — ustozga darajani belgilash so‘rovi boradi.');
  if (r.second) lines.push(`\n👇 ${r.second.slot}-fan va darajasini o‘zingiz ham tanlashingiz mumkin${(r.others || []).length ? '' : ' (o‘quvchi bu fanni markazda o‘qimaydi)'}.`);
  else if (!ot) lines.push('\n⏳ Ariza boshqa fan darajasi belgilangach CRM’ga tushadi.');
  return lines.join('\n');
}
// Ota-ona raqami yo'q (bo'sh yoki o'rniga o'quvchi raqami qo'yilgan) — ustoz 📞 bilan kiritishi mumkin
const noParentPh = (reg: any) => !!reg && (!reg.phone || reg.phone_src === 'student');
const parentLine = (reg: any) => reg?.phone_src === 'student' && reg.phone
  ? `📱 O‘quvchi raqami: <b>${esc(reg.phone)}</b> (ota-ona raqami Edutizim’da yo‘q)`
  : reg?.phone
  ? `👨‍👩‍👧 Ota-ona: ${reg.parent_name ? esc(reg.parent_name) + ' · ' : ''}<b>${esc(reg.phone)}</b>${reg.student_phone && reg.student_phone !== reg.phone ? ` · 📱 o‘quvchi: ${esc(reg.student_phone)}` : ''}`
  : `📞 <b>Ota-ona raqami yo‘q</b> (Edutizim’da kiritilmagan) — pastdagi tugma orqali kiriting${reg?.student_phone ? ` · 📱 o‘quvchi: ${esc(reg.student_phone)}` : ''}`;
const parentKb = (reg: any) => noParentPh(reg) ? [[ib('📞 Ota-ona raqamini kiritish', `tpp:${reg.id}`)]] : [];
function secondKb(r: KmResult) {
  if (!r.second || !r.reg) return [];
  return r.second.codes.map(c => [ib(`${SUBJ_ICON[SUBJ_BY_CODE[c]] || ''} ${SUBJ_BY_CODE[c]} · 🟢 Oson`, `t2:${r.reg.id}:${c}:O`), ib('🔴 Qiyin', `t2:${r.reg.id}:${c}:Q`)]);
}
function kmKb(r: KmResult) {
  const kb: any[] = [];
  if (canAsk(r)) kb.push([ib((r.others || []).some(o => o.chats.length && o.asked) ? '📨 Qayta yuborish' : '📨 Ustozga yuborish', `tsd:${r.reg.id}`)]);
  return [...parentKb(r.reg), ...kb, ...secondKb(r), [ib('⬜ Keyingi o‘quvchi', 'tm:u:0'), ib('⬅️ Panel', 'tm:h')]];
}

// 🎓 Kategoriyalar: 2-3 sinflar · 4-6 sinflar (7–8-sinflar ham shu yerga); daraja juftliklari soni
const kmCat = (grade: unknown) => { const g = parseInt(String(grade || ''), 10); return g >= 2 && g <= 3 ? '2-3 sinflar' : g >= 4 && g <= 8 ? '4-6 sinflar' : 'Boshqa'; };
const kmCombo = (r: any) => (r.status === KM_PENDING || !r.level || !r.level2) ? 'P' : (r.level === 'Qiyin' ? 'Q' : 'O') + (r.level2 === 'Qiyin' ? 'Q' : 'O');
async function kmCatStats(session: string) {
  const { data } = await admin.from('crm_mock_registrations').select('grade,level,level2,status').eq('session', session).neq('status', 'Bekor').limit(3000);
  const rows = (data || []) as any[];
  const cats = ['2-3 sinflar', '4-6 sinflar', ...(rows.some(r => kmCat(r.grade) === 'Boshqa') ? ['Boshqa'] : [])];
  const lines = cats.map(c => {
    const rs = rows.filter(r => kmCat(r.grade) === c);
    const n = (k: string) => rs.filter(r => kmCombo(r) === k).length;
    return `🎓 <b>${c}</b> — ${rs.length} ta\n   🟢🟢 Oson–Oson: <b>${n('OO')}</b> · 🔴🔴 Qiyin–Qiyin: <b>${n('QQ')}</b>\n   🟢🔴 Oson–Qiyin: <b>${n('OQ')}</b> · 🔴🟢 Qiyin–Oson: <b>${n('QO')}</b>${n('P') ? `\n   ⏳ Belgilanmoqda: ${n('P')}` : ''}`;
  });
  return `🧒 <b>Kids Mock qatnashchilari</b> · ${esc(session)}\n${lines.join('\n')}`;
}

// ---- 👔 Menejer: qaysi Kids ustozi ro'yxati bilan ishlaydi ----
async function kmManager(tg: number) {
  const [owners, { data: u }] = await Promise.all([getSetting<any[]>('botAdmins', []), admin.from('crm_edu_bot_users').select('role,full_name').eq('tg_id', tg).maybeSingle()]);
  const top = ['top', 'senior', 'director'].includes(String(u?.role || ''));
  if (!top && !(owners || []).map(Number).includes(Number(tg))) return null;
  if (u?.full_name) return String(u.full_name);
  // Markaz botida yo'q bot admini — ismi nazoratchilar ro'yxatidan
  const { data: pr } = await admin.from('crm_proctors').select('full_name').eq('tg_user_id', tg).eq('active', true).limit(1).maybeSingle();
  return String(pr?.full_name || 'Admin');
}
async function getActor(tg?: number): Promise<Teacher | null> {
  if (!tg) return null;
  const [name, t] = await Promise.all([kmManager(tg), getTeacher(tg)]);
  if (!name) return t;
  const { data: a } = await admin.from('crm_km_managers').select('*').eq('tg_id', tg).maybeSingle();
  if (a?.acting_teacher) return { tg_id: tg, chat_id: tg, edu_teacher_id: String(a.acting_teacher), full_name: `${name} (menejer)`, phone: '', status: 'active', session: a.session || null, mgr: name, acting: String(a.acting_name || '') };
  if (t && t.status === 'active') return { ...t, mgr: name };
  return { tg_id: tg, chat_id: tg, edu_teacher_id: '', full_name: `${name} (menejer)`, phone: '', status: 'active', session: a?.session || null, mgr: name };
}
// Kids Mock filialidagi Kids guruhlari ustozlari
async function kidsTeacherList() {
  await loadKidsTeachers();
  const km = await kmEduBranches();
  const { data, error } = await admin.from('crm_edu_groups').select('id,name,tid:data->>teacherId,tf:data->teacher->>firstName,tl:data->teacher->>lastName,br:data->_branch->>id,st:data->>state');
  if (error) console.error('kids teachers', error.message);
  const m = new Map<string, { id: string; name: string; groups: number }>();
  ((data || []) as any[]).forEach(g => {
    if ((g.st || 'active') !== 'active' || !g.tid || (g.br && !km.has(g.br))) return;
    if (!(/kids/i.test(String(g.name || '')) || KIDS_T.has(String(g.tid)) || KIDS_G.has(String(g.id)))) return;
    const x = m.get(g.tid) || { id: String(g.tid), name: `${g.tf || ''} ${g.tl || ''}`.trim() || String(g.tid), groups: 0 };
    x.groups++;
    m.set(g.tid, x);
  });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
async function mgrSetActing(t: Teacher, tid: string | null) {
  let name: string | null = null;
  if (tid) {
    const x = (await kidsTeacherList()).find(k => k.id === tid);
    if (!x) return false;
    name = x.name;
  }
  await admin.from('crm_km_managers').upsert({ tg_id: t.tg_id, acting_teacher: tid, acting_name: name, session: t.session, updated_at: new Date().toISOString() });
  return true;
}
async function mgrPanel(chatId: number, t: Teacher, msgId?: number) {
  const list = await kidsTeacherList();
  const kb: any[] = list.slice(0, 40).map(k => [ib(`${t.acting && t.edu_teacher_id === k.id ? '✅' : '👩‍🏫'} ${k.name} · ${k.groups} guruh`.slice(0, 60), `tmt:${k.id}`)]);
  kb.unshift([ib('🖥 CRM boshqaruvi', 'trk')]);
  kb.push([ib('📋 Ro‘yxat va xonalar', 'trl'), ib('📝 Testlar', 'tt')], [ib('📱 Ota-onalarga SMS', 'tsm')]);
  if (t.acting) kb.push([ib('↩️ Menejer rejimidan chiqish', 'tmx')]);
  const app = await miniAppUrl();
  if (app) kb.push([{ text: '📱 Ilovada belgilash', web_app: { url: app + '#teacher' } }]);
  const stats = await kmCatStats(await teacherSession(t));
  await sendOrEdit(chatId, msgId, `👔 <b>Menejer: ${esc(t.mgr || '')}</b>\n\n${stats}\n\nKids Mock’ga ro‘yxatga olish uchun ustozni tanlang — uning Kids o‘quvchilari ro‘yxati ochiladi. Daraja “${esc(t.mgr || '')} (menejer)” nomidan saqlanadi, ikkinchi fanni ham o‘zingiz qo‘ya olasiz.` +
    (list.length ? '' : '\n\n⚠️ Kids guruhlari topilmadi.'), { inline_keyboard: kb });
}

async function teacherHome(chatId: number, t: Teacher, msgId?: number) {
  if (t.mgr && !t.edu_teacher_id) return mgrPanel(chatId, t, msgId);
  const session = await teacherSession(t);
  const [rows, ss] = await Promise.all([teacherStudents(t, session), mockSessions()]);
  const subjects = [...new Set(rows.map(r => r.subject!))];
  const app = await miniAppUrl();
  const who = t.acting ? `👔 <b>${esc(t.mgr || '')}</b> (menejer) → 👩‍🏫 <b>${esc(t.acting)}</b> ro‘yxati` : `👩‍🏫 <b>${esc(t.full_name)}</b>`;
  const mgrRow = t.mgr ? [[ib(t.acting ? '🔁 Boshqa ustoz' : '👔 Boshqa ustoz nomidan', 'tmg')], [ib('📋 Ro‘yxat va xonalar', 'trl')]] : [];
  if (!rows.length) {
    return sendOrEdit(chatId, msgId, `${who}\n\nKids Mock’ga o‘quvchilarni faqat <b>Kids</b> guruhlari ustozlari ro‘yxatga oladi (2–8-sinf).\nEdutizim’da aktiv guruhlar orasida nomida “Kids” bo‘lgan guruh topilmadi.\n\nIkkinchi fan ustozi bo‘lsangiz — Kids ustozi so‘rov yuborganda sizga darajani belgilash uchun xabar keladi.`, { inline_keyboard: [...mgrRow, [ib('🔄 Yangilash', 'tm:h')]] });
  }
  const done = rows.filter(r => r.mark).length;
  const inCrm = new Set(rows.filter(r => r.reg && r.reg.status !== KM_PENDING).map(r => r.student_id)).size;
  const pend = pendingAsk(rows);
  const kb: any[] = [
    [ib(`⬜ Belgilanmaganlar (${rows.length - done})`, 'tm:u:0'), ib(`👥 Hammasi (${rows.length})`, 'tm:a:0')]
  ];
  if (pend) kb.push([ib(`📨 2-fan ustozlariga yuborish (${pend})`, 'tsa')]);
  if (ss.length > 1) kb.push([ib('🗓 Sessiyani almashtirish', 'tse')]);
  if (app) kb.push([{ text: '📱 Ilovada belgilash', web_app: { url: app + '#teacher' } }]);
  kb.push(...mgrRow, [ib('🔄 Yangilash', 'tm:h')]);
  await sendOrEdit(chatId, msgId,
    `${who}\n` +
    `📚 ${subjects.map(s => `${SUBJ_ICON[s] || ''} ${esc(s)}`).join(' · ')} (Kids)\n` +
    `🗓 Sessiya: <b>${esc(session)}</b>\n\n` +
    `👥 Kids o‘quvchilar: <b>${rows.length}</b>\n✅ Daraja belgilangan: <b>${done}</b>\n⬜ Qolgan: <b>${rows.length - done}</b>\n📥 CRM’ga tushgan: <b>${inCrm}</b>` +
    (pend ? `\n📨 2-fan ustoziga yuborilmagan: <b>${pend}</b>` : '') + '\n\n' +
    'Ro‘yxatda o‘quvchi yonidagi 🟢 yoki 🔴 ni bosing — bir bosishda saqlanadi (sinf Edutizim’dagi tug‘ilgan sana yoki oldingi arizadan olinadi). Ikkinchi fan ustozi avtomatik ko‘rsatiladi — “📨 Ustozga yuborish” bilan unga so‘rov yuborasiz; ikkala daraja belgilangach ariza CRM’ga tushadi.', { inline_keyboard: kb });
}

async function teacherList(chatId: number, t: Teacher, mode: string, page: number, msgId?: number, note = '', topKb: any[] = []) {
  const session = await teacherSession(t);
  const all = await teacherStudents(t, session);
  const rows = mode === 'u' ? all.filter(r => !r.mark) : all;
  const per = 10, pages = Math.max(1, Math.ceil(rows.length / per));
  const p = Math.min(Math.max(0, page), pages - 1);
  const multi = new Set(all.map(r => r.subject)).size > 1;
  const sug = await suggestGrades(all.filter(r => !r.mark && !r.reg?.grade).map(r => r.student_id));
  const gOf = (r: any) => parseInt(String(r.reg?.grade || ''), 10) || sug.get(r.student_id) || 0;
  const kb: any[] = [...topKb];
  const bulkN = all.filter(r => !r.mark && gOf(r)).length;
  if (bulkN > 1) kb.push([ib(`🟢 Qolganlarning hammasi Oson (${bulkN})`, 'tbk:O'), ib('🔴 Hammasi Qiyin', 'tbk:Q')]);
  rows.slice(p * per, p * per + per).forEach(r => {
    const name = `${r.student_name}${multi ? ` · ${SUBJ_ICON[r.subject!] || r.subject}` : ''}`;
    const tp = `tp:${r.student_id}:${SC[r.subject!]}`;
    if (r.mark) return void kb.push([ib(`${lvIcon(r.mark.level)} ${name}${r.reg?.grade ? ` · ${r.reg.grade}` : ''}${r.reg && r.reg.status !== KM_PENDING ? ' ✓' : ''}${noParentPh(r.reg) ? ' 📞' : ''}`.slice(0, 60), noParentPh(r.reg) ? `tpp:${r.reg.id}` : tp)]);
    const g = gOf(r);
    if (!g) return void kb.push([ib(`⬜ ${name} · ❓ sinf`.slice(0, 60), tp)]);
    const q = `tq:${r.student_id}:${SC[r.subject!]}`, tail = `${mode}:${p}`;
    kb.push([ib(`⬜ ${name} · ${g}-s`.slice(0, 40), tp), ib('🟢', `${q}:O:${tail}`), ib('🔴', `${q}:Q:${tail}`)]);
  });
  const nav: any[] = [];
  if (p > 0) nav.push(ib('◀️', `tm:${mode}:${p - 1}`));
  if (pages > 1) nav.push(ib(`${p + 1}/${pages}`, 'noop'));
  if (p < pages - 1) nav.push(ib('▶️', `tm:${mode}:${p + 1}`));
  if (nav.length) kb.push(nav);
  const pend = pendingAsk(all);
  if (pend) kb.push([ib(`📨 2-fan ustozlariga yuborish (${pend})`, 'tsa')]);
  kb.push([ib(mode === 'u' ? '👥 Hammasi' : '⬜ Belgilanmaganlar', `tm:${mode === 'u' ? 'a' : 'u'}:0`), ib('⬅️ Panel', 'tm:h')]);
  const head = mode === 'u' ? `⬜ <b>Belgilanmagan o‘quvchilar</b> — ${rows.length} ta` : `👥 <b>Barcha Kids o‘quvchilar</b> — ${rows.length} ta`;
  const body = rows.length
    ? `${head}\n🗓 ${esc(session)}${t.acting ? ` · 👩‍🏫 ${esc(t.acting)}` : ''}\n\n🟢/🔴 — bir bosishda saqlash · ism — sinfni tanlash/batafsil\n❓ sinf — sinfni o‘zingiz tanlaysiz · ✓ CRM’da · 📞 ota-ona raqami yo‘q (bosib kiriting)`
    : '🎉 Hamma o‘quvchilaringizga daraja belgilangan!';
  await sendOrEdit(chatId, msgId, (note ? note + '\n\n' : '') + body, { inline_keyboard: kb });
}

async function teacherPick(chatId: number, t: Teacher, sid: string, code: string, msgId?: number, g?: number) {
  await loadKidsTeachers();
  if (g && !KM_GRADES.includes(g)) g = undefined;
  const subject = SUBJ_BY_CODE[code];
  const links = await eduLinks(null, sid);
  const mine = links.find(l => l.teacher_id === t.edu_teacher_id && l.subject === subject);
  if (!mine) return void send(chatId, '⛔ Bu o‘quvchi sizning guruhingizda emas.');
  const session = await teacherSession(t);
  const { data: reg } = await admin.from('crm_mock_registrations').select(REG_T).eq('session', session).eq('edu_student_id', sid).neq('status', 'Bekor').maybeSingle();
  const cur = levelOf(reg, subject);
  const others = [...new Set(links.filter(l => l.subject !== subject).map(l => `${SUBJ_ICON[l.subject!] || ''} ${l.subject} — ${l.teacher_name}`))];
  const sg = !reg && !g ? (await suggestGrades([sid])).get(sid) : undefined;
  const head = `👤 <b>${esc(mine.student_name)}</b>\n👥 ${esc(mine.group_name)}\n📱 ${esc(phone998(mine.parent_phone) || phone998(mine.phone) || '—')}\n${SUBJ_ICON[subject]} Fan: <b>${esc(subject)}</b>\n` +
    (reg?.grade ? `🏫 ${esc(reg.grade)}\n` : g ? `🏫 ${g}-sinf\n` : '') +
    (cur?.by ? `Hozir: ${lvIcon(cur.level)} <b>${esc(cur.level)}</b> (${esc(cur.by)})\n` : '') +
    (others.length ? `\nIkkinchi fan: ${others.map(esc).join('; ')}\n` : '');
  if (!reg && !isKidsLink(mine)) return sendOrEdit(chatId, msgId, head + '\nℹ️ Kids Mock’ga o‘quvchini faqat uning Kids guruhi ustozi ro‘yxatga oladi.', { inline_keyboard: [[ib('⬅️ Ro‘yxat', 'tm:u:0')]] });
  if (!reg && !g) {
    const gk = KM_GRADES.map(x => ib(`${x === sg ? '⭐ ' : ''}${x}-sinf`, `tgr:${sid}:${code}:${x}`));
    return sendOrEdit(chatId, msgId, head + `\nO‘quvchi nechanchi sinfda o‘qiydi? 👇${sg ? `\n⭐ — taklif (${sg}-sinf)` : ''}`, { inline_keyboard: [gk.slice(0, 3), gk.slice(3), [ib('⬅️ Ro‘yxat', 'tm:u:0')]] });
  }
  const gs = g ? `:${g}` : '';
  await sendOrEdit(chatId, msgId, head + '\nKids Mock darajasini tanlang 👇', {
    inline_keyboard: [[ib('🟢 Oson', `tl:${sid}:${code}:O${gs}`), ib('🔴 Qiyin', `tl:${sid}:${code}:Q${gs}`)], ...(reg ? [[ib('❌ Bekor qilish', `tcx:${reg.id}`), ib('🗑 O‘chirish', `tdl:${reg.id}`)]] : []), [ib('⬅️ Ro‘yxat', 'tm:u:0')]]
  });
}

// Arizani topish: avval Edutizim ID bo'yicha, bo'lmasa ota-ona yozgan arizani telefon+ism bilan bog'lash
async function findOrLinkReg(session: string, l: Link) {
  const { data: reg } = await admin.from('crm_mock_registrations').select(REG_T).eq('session', session).eq('edu_student_id', l.student_id).neq('status', 'Bekor').maybeSingle();
  if (reg) return reg;
  const phones = [phone998(l.phone), phone998(l.parent_phone)].filter(Boolean);
  if (!phones.length) return null;
  const { data: cands } = await admin.from('crm_mock_registrations').select(REG_T).eq('session', session).is('edu_student_id', null).in('phone', phones).neq('status', 'Bekor');
  const ew = normName(l.student_name);
  const hit = (cands || []).filter(c => { const w = normName(c.full_name); return ew[0] && w.some(x => wordEq(x, ew[0])); });
  if (hit.length !== 1) return null;
  await admin.from('crm_mock_registrations').update({ edu_student_id: l.student_id }).eq('id', hit[0].id);
  return { ...hit[0], edu_student_id: l.student_id };
}

async function teacherSetLevel(chatId: number, t: Teacher, sid: string, code: string, L: string, msgId?: number, g?: number) {
  const r = await kmSet(t, sid, code, L, g);
  if (r.needGrade) return teacherPick(chatId, t, sid, code, msgId);
  if (!r.ok) return void send(chatId, r.error || '⚠️ Xatolik');
  await sendOrEdit(chatId, msgId, kmResultText(r), { inline_keyboard: kmKb(r) });
  await kmParentNote(t, r);
}

// Ro'yxatdagi 🟢/🔴 — bir bosishda saqlab, ro'yxatni joyida yangilaydi
async function teacherQuick(chatId: number, t: Teacher, sid: string, code: string, L: string, mode: string, page: number, msgId?: number) {
  const r = await kmSet(t, sid, code, L);
  if (r.needGrade) return teacherPick(chatId, t, sid, code, msgId);
  if (!r.ok) return void send(chatId, r.error || '⚠️ Xatolik');
  await kmParentNote(t, r);
  const note = `✅ <b>${esc(r.student!)}</b>${r.reg.grade ? ` · ${esc(r.reg.grade)}` : ''}: ${SUBJ_ICON[r.subject!] || ''} ${lvIcon(r.level)} ${esc(r.level!)}` +
    (r.done ? '\n🎉 Ikkala fan belgilandi — ariza CRM’ga tushdi.' : othersText(r)) + (noParentPh(r.reg) ? '\n📞 Ota-ona raqami Edutizim’da yo‘q — kiriting.' : '');
  const top: any[] = [...(!noParentPh(r.reg) ? [] : [[ib(`📞 ${r.student} — ota-ona raqamini kiritish`.slice(0, 60), `tpp:${r.reg.id}`)]])];
  if (canAsk(r)) top.push([ib(`📨 ${r.student} — ustozga yuborish`.slice(0, 60), `tsd:${r.reg.id}`)]);
  if (r.second) top.push(...secondKb(r));
  return teacherList(chatId, t, mode, page, msgId, note, top);
}

async function teacherSecond(chatId: number, t: Teacher, regId: number, code: string, L: string, msgId?: number) {
  const r = await kmSecond(t, regId, code, L);
  if (!r.ok) return void send(chatId, r.error || '⚠️ Xatolik');
  await sendOrEdit(chatId, msgId, kmResultText(r), { inline_keyboard: kmKb(r) });
}

async function teacherAsk(chatId: number, t: Teacher, regId: number, msgId?: number) {
  const r = await kmAsk(t, regId);
  if (!r.ok) return void send(chatId, r.error || '⚠️ Xatolik');
  await sendOrEdit(chatId, msgId, kmResultText(r), { inline_keyboard: kmKb({ ...r, others: [] }) });
}

async function teacherAskAll(chatId: number, t: Teacher, msgId?: number) {
  const r = await kmAskAll(t);
  const kb = [[ib('⬜ Ro‘yxat', 'tm:u:0'), ib('⬅️ Panel', 'tm:h')]];
  if (!r.students && !r.missing.length) return sendOrEdit(chatId, msgId, 'ℹ️ Yuboriladigan so‘rov qolmadi — hamma so‘rovlar yuborilgan.', { inline_keyboard: kb });
  await sendOrEdit(chatId, msgId,
    (r.students ? `📨 <b>${r.students}</b> o‘quvchi bo‘yicha so‘rov yuborildi:\n${r.teachers.map(x => '👩‍🏫 ' + esc(x)).join('\n')}\nHar bir ustozga bitta xabar ketdi — ular belgilagach arizalar CRM’ga tushadi.` : '') +
    (r.missing.length ? `\n\n⚠️ ${r.missing.length} ta o‘quvchining 2-fan ustozi botga ulanmagan yoki fani markazda yo‘q — ikkinchi fanni o‘zingiz belgilang: ${r.missing.slice(0, 10).map(esc).join(', ')}${r.missing.length > 10 ? '…' : ''}` : ''), { inline_keyboard: kb });
}

async function teacherBulkAsk(chatId: number, t: Teacher, L: string, msgId?: number) {
  const session = await teacherSession(t);
  const rows = (await teacherStudents(t, session)).filter(r => !r.mark);
  const sug = await suggestGrades(rows.filter(r => !r.reg?.grade).map(r => r.student_id));
  const ok = rows.filter(r => r.reg?.grade || sug.get(r.student_id));
  const lv = L === 'Q' ? '🔴 Qiyin' : '🟢 Oson';
  if (!ok.length) return sendOrEdit(chatId, msgId, 'ℹ️ Sinfi aniqlangan belgilanmagan o‘quvchi yo‘q.', { inline_keyboard: [[ib('⬅️ Ro‘yxat', 'tm:u:0')]] });
  await sendOrEdit(chatId, msgId, `${lv} — <b>${Math.min(40, ok.length)}</b> o‘quvchiga qo‘yiladi${ok.length > 40 ? ` (qolgan ${ok.length - 40} tasi keyingi bosishda)` : ''}:\n` +
    ok.slice(0, 40).map(r => `• ${esc(r.student_name)} · ${r.reg?.grade ? esc(r.reg.grade) : sug.get(r.student_id) + '-sinf'}`).join('\n') +
    (rows.length > ok.length ? `\n\n❓ Sinfi noma’lum ${rows.length - ok.length} ta o‘quvchi qoladi — ularni alohida belgilang.` : '') + '\n\nTasdiqlaysizmi?',
    { inline_keyboard: [[ib(`✅ Ha, hammasi ${lv}`, `tbo:${L === 'Q' ? 'Q' : 'O'}`)], [ib('⬅️ Ro‘yxat', 'tm:u:0')]] });
}

async function teacherBulk(chatId: number, t: Teacher, L: string, msgId?: number) {
  await sendOrEdit(chatId, msgId, '⏳ Saqlanmoqda…', { inline_keyboard: [] });
  const r = await kmBulk(t, L);
  const note = `✅ <b>${r.ok}</b> o‘quvchiga ${L === 'Q' ? '🔴 Qiyin' : '🟢 Oson'} belgilandi.` +
    (r.left ? `\n⏭ Yana ${r.left} ta qoldi — tugmani qayta bosing.` : '') +
    (r.noGrade.length ? `\n❓ Sinf kerak (${r.noGrade.length}): ${r.noGrade.slice(0, 8).map(esc).join(', ')}${r.noGrade.length > 8 ? '…' : ''}` : '') +
    (r.errs.length ? `\n⚠️ Saqlanmadi: ${r.errs.slice(0, 8).map(esc).join(', ')}` : '') +
    (r.noParent.length ? `\n📞 Ota-ona raqami yo‘q (${r.noParent.length}): ${r.noParent.slice(0, 8).map(esc).join(', ')}${r.noParent.length > 8 ? '…' : ''} — ro‘yxatda 📞 belgili o‘quvchini bosib kiriting.` : '') +
    '\n\nEndi “📨 2-fan ustozlariga yuborish” tugmasini bosing — har bir ustozga bitta xabar boradi.';
  return teacherList(chatId, t, 'u', 0, msgId, note);
}

// Ikkinchi fan ustozi so'rov xabaridagi 🟢/🔴 ni bosdi: saqlanadi, xabardagi shu qator ✅ ga aylanadi
async function teacherAnswerAsk(chatId: number, t: Teacher, sid: string, code: string, L: string, q: any) {
  const r = await kmSet(t, sid, code, L);
  if (!r.ok) return void send(chatId, r.needGrade ? 'ℹ️ Ariza topilmadi — Kids ustozi hali ro‘yxatga olmagan.' : r.error || '⚠️ Xatolik');
  await kmParentNote(t, r);
  const mk = q?.message?.reply_markup?.inline_keyboard;
  if (Array.isArray(mk) && q.message?.message_id) {
    const tag = `:${sid}:${code}:`;
    const kb = mk.map((row: any[]) => row.some(b => String(b.callback_data || '').startsWith('tlg:') && String(b.callback_data).includes(tag))
      ? [ib(`✅ ${r.student} — ${lvIcon(r.level)} ${r.level}`.slice(0, 60), 'noop')] : row);
    await tg(await token(), 'editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: kb } }).catch(() => {});
  }
  if (r.done) await send(chatId, `🎉 <b>${esc(r.student!)}</b> — ikkala fan belgilandi, ariza CRM’ga tushdi.`);
}

// Mini App uchun: arizaning qisqa ko'rinishi
const regOut = (reg: any) => reg ? { id: reg.id, grade: reg.grade || '', status: reg.status, label: regLabel(reg), room: reg.room || '', inCrm: reg.status !== KM_PENDING, second: kmComplete(reg) ? null : secondOptions(reg), asked: Object.keys(reg.asked || {}), phone: reg.phone || '', studentPhone: reg.student_phone || '', parentName: reg.parent_name || '', needParent: noParentPh(reg), phoneSrc: reg.phone_src || '' } : null;
const othersOut = (r: KmResult) => (r.others || []).map(o => ({ subject: o.subject, teacher: o.teacher, connected: !!o.chats.length, asked: !!o.asked }));

// Mini App uchun: ustozning Kids o'quvchilari ro'yxati (JSON)
async function kmHomeData(t: Teacher) {
  const mgr = t.mgr ? { name: t.mgr, acting: t.acting || null, actingId: t.acting ? t.edu_teacher_id : null, teachers: (await kidsTeacherList()).map(k => ({ id: k.id, name: k.name, groups: k.groups })) } : null;
  if (t.mgr && !t.edu_teacher_id) return { teacher: t.full_name, session: await teacherSession(t), grades: KM_GRADES, rows: [], mgr, pending: 0 };
  const session = await teacherSession(t);
  const rows = await teacherStudents(t, session);
  const sug = await suggestGrades(rows.filter(r => !r.mark && !r.reg?.grade).map(r => r.student_id));
  return {
    teacher: t.acting ? `${t.acting} · 👔 ${t.mgr}` : t.full_name, session, grades: KM_GRADES, mgr, pending: pendingAsk(rows),
    rows: rows.map(r => ({
      sid: r.student_id, name: r.student_name, group: r.group_name, phone: phone998(r.parent_phone) || phone998(r.phone) || '',
      subject: r.subject, code: SC[r.subject!], mark: r.mark ? r.mark.level : null, gradeSuggest: sug.get(r.student_id) || null,
      reg: regOut(r.reg)
    }))
  };
}

async function teacherSessions(chatId: number, msgId?: number) {
  const ss = await mockSessions();
  await sendOrEdit(chatId, msgId, '🗓 Qaysi Kids Mock sessiyasi uchun belgilaysiz?', { inline_keyboard: [...ss.map((x, i) => [ib(x, `tss:${i}`)]), [ib('⬅️ Panel', 'tm:h')]] });
}

// ---------------------------------------------------------
// Update router
// ---------------------------------------------------------
async function onMessage(m: any) {
  const chatId = m.chat.id as number;
  const raw = (m.text || '').trim();
  // "/natija@BotName" -> "/natija"
  const text = raw.startsWith('/') ? raw.split(/\s+/)[0].split('@')[0].toLowerCase() : raw;
  if (m.chat.type !== 'private') {
    if (text === '/id') await send(chatId, `Chat ID: <code>${chatId}</code>`);
    if (text === '/hisobot') await answerReport(chatId);
    return;
  }
  // Ota-ona paneli havolasi (SMS'dan): /start k<id>_<imzo>
  const kp = raw.match(/^\/start\s+k(\d+)_([0-9a-f]{8})$/);
  if (kp) { await setSession(chatId, null); return kmParentStart(chatId, Number(kp[1]), kp[2], m.from); }
  // 📱 Android ilova: kirishni tasdiqlash va raqam ulash
  const ap = raw.match(/^\/start\s+app_([0-9a-f]{32})$/);
  if (ap) { await setSession(chatId, null); return appLoginAsk(chatId, ap[1], m.from); }
  const hwp = raw.match(/^\/start\s+hw(\d+)$/);
  if (hwp) { await setSession(chatId, null); return hwDeep(chatId, m.from, Number(hwp[1])); }
  if (/^\/start\s+pjoin$/.test(raw)) { await setSession(chatId, null); return pjoinAsk(chatId); }
  if (text === '/android' || /^\/start\s+android$/.test(raw)) { await setSession(chatId, null); return androidHome(chatId, m.from); }
  if (text === '/start' || text === '/menu' || text === BTN_HOME) {
    await setSession(chatId, null);
    return sendHome(chatId, m.from?.first_name || '', m.from?.id);
  }
  if (text === BTN_CANCEL || text === '/cancel') {
    await Promise.all([setSession(chatId, null), send(chatId, '❌ Bekor qilindi. Kerakli bo‘limni tanlang 👇', { reply_markup: MENU })]);
    return;
  }
  if (text === '/id') { await send(chatId, `Chat ID: <code>${chatId}</code>`); return; }
  // Bo'limlar
  if (text === M_MOCK || text === BTN_SEC2) { await Promise.all([setSession(chatId, null), sectionMock(chatId)]); return; }
  if (text === M_RESULTS || text === BTN_SEC3) { await Promise.all([setSession(chatId, null), sectionResults(chatId)]); return; }
  if (text === BTN_SEC1) { await Promise.all([setSession(chatId, null), startKeys(chatId)]); return; }
  if (text === M_KEYS || text === BTN_KEYS || text === '/javoblar') return startKeys(chatId);
  if (text === BTN_TOP || text === '/top') return startTop(chatId);
  if (text === M_CHECK || text === BTN_CHECK || text === OLD_CHECK || text === '/tekshir') return startCheck(chatId);
  if (text === BTN_REG || text === OLD_REG || text === '/royxat') return startReg(chatId);
  if (text === BTN_RESULT || text === OLD_RESULT || text === '/natija') return startResult(chatId);
  if (text === BTN_CARD || text === '/karta') return startCard(chatId);
  if (text === BTN_MINE || text === '/mening') { await Promise.all([setSession(chatId, null), answerMine(chatId)]); return; }
  if (text === M_CONTACT || text === BTN_CONTACT || text === '/aloqa') { await Promise.all([setSession(chatId, null), answerContact(chatId)]); return; }
  if (text === '/hisobot') return answerReport(chatId);
  if (text === M_PROCTOR || text === BTN_PROCTOR || text === '/nazorat') return startProctor(chatId, m.from?.id);
  if (text === '/maktab' || text === '🏫 Maktab profili') return schoolHome(chatId, m.from?.id);
  if (text === '/excel' || text === '📥 Excel yuklash') return excelSection(chatId, m.from?.id);
  if (text === M_HELP || text === BTN_HELP || text === '/yordam' || text === '/help') return sendHelp(chatId);
  if (text === M_TEACHER || text === '/ustoz') return startTeacher(chatId, m.from?.id);
  if (text === M_PARENT || text === '/otaona') { await setSession(chatId, null); return parentHome(chatId, m.from); }
  if (text === '/admin') return void send(chatId, `🛠 Edutizim boshqaruvi alohida botga ko‘chirildi (CRM → 🤖 Telegram Bot → “Edutizim boti”).\nTelegram ID’ingiz: <code>${m.from?.id}</code>`, { reply_markup: MENU });

  const s = await getSession(chatId);
  if (s.step === 'pq_text') {
    if (raw && !raw.startsWith('/')) return parentQSend(chatId, m, s, raw);
    return void send(chatId, '✍️ Savolni matn bilan yozing yoki ❌ Bekor qiling.', { reply_markup: CANCEL_KB });
  }
  if (s.step === 'hw_sub' && !raw.startsWith('/')) return hwSubAdd(chatId, m, s, raw);
  if (s.step?.startsWith('kt_')) return ktMessage(chatId, m, s, raw);
  if (s.step && ['km_place', 'km_date', 'km_time', 'km_rooms', 'km_ses', 'km_bra', 'km_brn', 'km_search'].includes(s.step) && raw && !raw.startsWith('/')) {
    const t = await getActor(m.from?.id);
    if (!t?.mgr) { await setSession(chatId, null); return void send(chatId, '⛔ Ruxsat yo‘q.', { reply_markup: MENU }); }
    if (s.step === 'km_search') return kmSearch(chatId, t, raw.slice(0, 60));
    const res = await kmSettingsInput(chatId, t, s.step, raw, s.data || {});
    if (res?.startsWith('⚠️')) return void send(chatId, res, { reply_markup: { inline_keyboard: [[ib('⬅️ Bekor', s.data?.back === 'trs' ? 'trs' : 'tsm')]] } });
    await setSession(chatId, null);
    const t2 = (await getActor(m.from?.id)) || t;
    if (s.step === 'km_bra' || s.step === 'km_brn') return kmBranches(chatId, undefined, res || '');
    return s.data?.back === 'trs' ? kmSettings(chatId, t2, undefined, res || '') : kmSmsScreen(chatId, t2);
  }
  if (isSheetFile(m.document)) { if (s.step === 'sm_scores') return masteryFile(chatId, m, s); return handleEvalbeeFile(chatId, m); }

  if (s.step === 'km_parent') {
    const t = await getActor(m.from?.id);
    if (!t || t.status !== 'active') { await setSession(chatId, null); return void send(chatId, '⛔ Ruxsat yo‘q.', { reply_markup: MENU }); }
    const raw2 = m.contact ? String(m.contact.phone_number || '') : raw;
    const r = await kmParent(t, Number(s.data.regId), raw2);
    if (!r.ok) return void send(chatId, r.error || '⚠️ Xatolik', { reply_markup: { inline_keyboard: [[ib('⏭ O‘tkazib yuborish', 'tpx')]] } });
    await setSession(chatId, null);
    await send(chatId, `✅ Saqlandi: <b>${esc(r.reg.full_name)}</b>\n${parentLine(r.reg)}`);
    return teacherList(chatId, t, 'a', 0);
  }
  switch (s.step) {
    case 'olq_subj':
      if (raw.length < 3) return void send(chatId, 'Fan nomini yozing.');
      await setSession(chatId, 'olq_grades', { ...s.data, subject: raw.slice(0, 60) });
      return void send(chatId, '🎓 Qaysi sinflar? (masalan: <b>5-6</b> yoki <b>7, 8, 9</b>)');
    case 'olq_grades':
      if (!/\d/.test(raw)) return void send(chatId, 'Sinflarni raqam bilan yozing, masalan: <b>5-6</b>');
      await setSession(chatId, 'olq_students', { ...s.data, grades: raw.slice(0, 40) });
      return void send(chatId, '👥 Taxminan nechta o‘quvchi qatnashadi? (raqam)');
    case 'olq_students': {
      const n = parseInt(raw.replace(/\D/g, ''), 10);
      if (!(n > 0)) return void send(chatId, 'Raqam yozing, masalan: <b>60</b>');
      await setSession(chatId, 'olq_date', { ...s.data, students: n });
      return void send(chatId, '📅 Qulay sana? <b>kk.oo.yyyy</b> (masalan: 15.12.2026)', { reply_markup: { inline_keyboard: [[ib('🤝 Sanani kelishamiz', 'olq:d:x')]] } });
    }
    case 'olq_date': {
      const mm = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
      const iso = mm ? `${mm[3]}-${mm[2].padStart(2, '0')}-${mm[1].padStart(2, '0')}` : '';
      if (!mm || isNaN(new Date(iso + 'T00:00:00Z').getTime()) || iso < todayIso()) return void send(chatId, 'Kelgusi sanani yozing: <b>15.12.2026</b> yoki “🤝 Sanani kelishamiz” ni bosing.');
      await setSession(chatId, 'olq_note', { ...s.data, date: iso });
      return void send(chatId, '💬 Izoh (ixtiyoriy): vaqt, joy, mukofotlar…\nYoki “-” yozing.');
    }
    case 'olq_note': {
      const d: any = { ...s.data, note: raw === '-' ? '' : raw.slice(0, 300) };
      await setSession(chatId, 'olq_ok', d);
      return void send(chatId, `🧾 <b>Tekshiring</b>\n\n${OLQ_KIND[d.kind]} · 📚 ${esc(d.subject)} · 🎓 ${esc(d.grades)}-sinflar · 👥 ~${d.students}\n📅 ${d.date ? fmtD(d.date) : 'kelishiladi'}${d.note ? `\n💬 ${esc(d.note)}` : ''}\n\nRegistan’ga yuborilsinmi?`, { reply_markup: { inline_keyboard: [[ib('📨 Yuborish', 'olq:ok')]] } });
    }
    case 'sp_teacher': {
      const sc = await schoolOf(m.from?.id);
      if (!sc || sc.id !== s.data.school) { await setSession(chatId, null); return void send(chatId, '⛔ Ruxsat yo‘q.', { reply_markup: MENU }); }
      const ph = (raw.match(/(\+?998)?[\s-]*\(?\d{2}\)?[\s-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}/) || [''])[0];
      const d9 = ph.replace(/\D/g, '').slice(-9);
      const name = raw.replace(ph, '').replace(/[,;·]+\s*$/, '').replace(/^[,;·\s]+/, '').trim();
      if (name.length < 3) return void send(chatId, 'Ism-familiyani yozing, masalan: <i>Karimova Dilnoza, 90 123 45 67</i>');
      const { data: c } = await admin.from('crm_classes').select('data').eq('school_id', s.data.school).eq('name', s.data.cls).maybeSingle();
      const nd = { ...((c?.data as any) || { name: s.data.cls, schoolId: s.data.school }), teacher: name, phone: d9.length === 9 ? '+998' + d9 : ((c?.data as any)?.phone || '') };
      const { error } = c ? await admin.from('crm_classes').update({ data: nd }).eq('school_id', s.data.school).eq('name', s.data.cls) : await admin.from('crm_classes').insert({ name: s.data.cls, data: { ...nd, schoolId: s.data.school } });
      await setSession(chatId, null);
      await send(chatId, error ? `⚠️ ${esc(error.message)}` : `✅ ${esc(s.data.cls)} sinf rahbari: <b>${esc(name)}</b>${nd.phone ? ' · ' + esc(nd.phone) : ''}`, { reply_markup: MENU });
      return schoolCallback(chatId, 'sp:tch', m.from?.id);
    }
    case 'se_title':
      if (raw.length < 3) return void send(chatId, 'Tadbir nomini yozing.');
      await setSession(chatId, 'se_date', { ...s.data, title: raw.slice(0, 120) });
      return void send(chatId, '📅 Tadbir sanasi? Tugma yoki <b>kk.oo.yyyy</b>:', { reply_markup: { inline_keyboard: [[ib(`Bugun · ${fmtD(todayIso())}`, `se:d:${todayIso()}`)]] } });
    case 'se_date': {
      const mm = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
      if (!mm) return void send(chatId, 'Sanani yozing: <b>25.11.2026</b>');
      return seAskPhotos(chatId, s.data, `${mm[3]}-${mm[2].padStart(2, '0')}-${mm[1].padStart(2, '0')}`, m.from?.id);
    }
    case 'se_photos': {
      const ph = m.photo?.length ? m.photo[m.photo.length - 1].file_id : (m.document && /^image\//.test(m.document.mime_type || '') ? m.document.file_id : null);
      if (ph) { const { data: n } = await admin.rpc('crm_school_event_add_photo', { p_id: s.data.eventId, p_file: ph }); if (!m.media_group_id || Number(n) % 5 === 1) await send(chatId, `📷 ${n} ta rasm qabul qilindi. Yana yuboring yoki “✅ Saqlash”.`, { reply_markup: { inline_keyboard: [[ib('✅ Saqlash', 'se:ok')]] } }); return; }
      if (raw) { await setSession(chatId, 'se_photos', { ...s.data, note: raw.slice(0, 300) }); return void send(chatId, '💬 Izoh qo‘shildi. Rasmlarni yuboring va “✅ Saqlash”.', { reply_markup: { inline_keyboard: [[ib('✅ Saqlash', 'se:ok')]] } }); }
      return;
    }
    case 'sm_test':
      if (raw.length < 3) return void send(chatId, 'Test nomini yozing.');
      await setSession(chatId, 'sm_max', { ...s.data, test: raw.slice(0, 80) });
      return void send(chatId, '🔢 Maksimal ball (masalan: <b>100</b>). Bilmasangiz: <b>-</b>');
    case 'sm_max': {
      const mx = raw === '-' ? null : Number(raw.replace(',', '.'));
      if (raw !== '-' && !(mx! > 0)) return void send(chatId, 'Raqam yozing (masalan: 100) yoki <b>-</b>');
      await setSession(chatId, 'sm_scores', { ...s.data, max: mx });
      return void send(chatId, `📝 Endi ballarni yuboring:
• har qatorda <i>Ism Familiya 85</i>
• yoki Excel fayl (ism va ball ustunlari)`);
    }
    case 'sm_scores':
      return masteryPreview(chatId, s, parseScoreLines(raw));
    case 'ro_school_text': {
      const sc = crmSchool(text);
      if (!sc) return void send(chatId, 'Maktab raqamini yozing, masalan: 15');
      await setSession(chatId, 'ro_school', { ...s.data, rows: (s.data.rows || []).map((r: any) => r.school ? r : { ...r, school: sc.id, schoolName: sc.name }) });
      return rosterPreview(chatId);
    }
    case 'pr_link':
      return linkProctor(chatId, m);
    case 't_contact':
      return linkTeacher(chatId, m);
    case 'pr_name':
      if (text.length < 3) return void send(chatId, 'Familiya va ismni to‘liq yozing.');
      await setSession(chatId, 'pr_sphone', { ...s.data, name: text.slice(0, 80) });
      return void send(chatId, '📱 O‘quvchining telefon raqami <i>(ixtiyoriy)</i>:', { reply_markup: SKIP_KB });
    case 'pr_sphone': {
      const ph = text === BTN_SKIP ? null : normPhone(text);
      if (text !== BTN_SKIP && !ph) return void send(chatId, 'Raqamni to‘g‘ri yozing (masalan +998 90 123 45 67) yoki “O‘tkazib yuborish”.');
      await setSession(chatId, 'pr_pphone', { ...s.data, studentPhone: ph });
      return void send(chatId, '👨‍👩‍👧 Ota-onasining telefon raqami <i>(ixtiyoriy)</i>:', { reply_markup: SKIP_KB });
    }
    case 'pr_pphone': {
      const ph = text === BTN_SKIP ? null : normPhone(text);
      if (text !== BTN_SKIP && !ph) return void send(chatId, 'Raqamni to‘g‘ri yozing yoki “O‘tkazib yuborish”.');
      await setSession(chatId, 'check_photo', { ...s.data, parentPhone: ph });
      return void send(chatId, `📸 <b>${esc(s.data.name)}</b> — endi to‘ldirilgan <b>natijalar varag‘i</b> rasmini yuboring.\n4 ta qora burchak kadrga to‘liq tushsin.`, {
        reply_markup: { keyboard: [[{ text: BTN_CANCEL }]], resize_keyboard: true }
      });
    }
    case 'natija_q':
      return answerResult(chatId, raw);
    case 'karta_phone':
      return answerCard(chatId, m);
    case 'parent_phone':
      return parentLink(chatId, m);
    case 'check_name':
      if (text.length < 3) return void send(chatId, 'Ism-familiyani to‘liq yozing.');
      await setSession(chatId, 'check_photo', { ...s.data, name: text.slice(0, 80) });
      await send(chatId, '📸 Endi to‘ldirilgan <b>javoblar varaqasi</b> rasmini yuboring.\nVaraq tekis, yorug‘ joyda, 4 ta qora burchak ko‘rinib tursin.');
      return;
    case 'check_photo': {
      const photo = m.photo?.length ? m.photo.reduce((b: any, p: any) => (Math.max(p.width, p.height) <= 2600 && p.width * p.height > b.width * b.height ? p : b), m.photo[0]) : null;
      const doc = m.document && /image\/jpe?g/.test(m.document.mime_type || '') ? m.document : null;
      if (!photo && !doc) return void send(chatId, '📸 Iltimos, varaq <b>rasmini</b> yuboring.');
      return handleSheetPhoto(chatId, s, (photo || doc).file_id);
    }
    case 'reg_name':
      if (text.length < 3) return void send(chatId, 'Ism-familiyani to‘liq yozing.');
      await setSession(chatId, 'reg_grade', { name: text.slice(0, 80), username: m.from?.username || '' });
      return askGrade(chatId);
    case 'reg_grade':
      if (!text) return askGrade(chatId);
      await setSession(chatId, 'reg_subject', { ...s.data, grade: text.slice(0, 30) });
      return askSubject(chatId);
    case 'reg_subject':
      return askSubject(chatId);
    case 'reg_level':
      return askLevel(chatId, s.data.subject1 || 'Matematika');
    case 'reg_subject2':
      return askSubject2(chatId, s.data.subject1 || 'Matematika');
    case 'reg_level2':
      return askLevel2(chatId, s.data.subject2 || 'Ingliz tili');
    case 'reg_teacher': {
      const teacher = text === BTN_SKIP ? '' : text.replace(/\s+/g, ' ').slice(0, 80);
      if (text !== BTN_SKIP && teacher.length < 3) return void send(chatId, 'O‘qituvchining familiya va ismini yozing yoki “O‘tkazib yuborish”.');
      await setSession(chatId, 'reg_phone', { ...s.data, teacher });
      return askPhone(chatId);
    }
    case 'reg_phone': {
      const rawPhone = m.contact?.phone_number || text;
      const digits = String(rawPhone).replace(/\D/g, '');
      if (digits.length < 9) return void send(chatId, 'Telefon raqamini to‘g‘ri kiriting, masalan: +998 90 123 45 67');
      const phone = '+998' + digits.slice(-9);
      s.data.phone = phone;
      await setSession(chatId, 'reg_phone_done', s.data);
      await send(chatId, '✅ Raqam qabul qilindi.', { reply_markup: { remove_keyboard: true } });
      return askSession(chatId, s);
    }
    default:
      // Mini App'dan "Raqamni ulashish" — CRM'dagi nazoratchi bo'lsa avtomatik bog'lanadi (parolsiz)
      if (m.contact && m.contact.user_id === m.from?.id) {
        const digits = String(m.contact.phone_number || '').replace(/\D/g, '').slice(-9);
        const { data: p } = await admin.from('crm_proctors').select('id,full_name,role,tg_user_id').eq('phone_digits', digits).eq('active', true).maybeSingle();
        if (p) {
          if (p.tg_user_id !== m.from.id) await admin.from('crm_proctors').update({ tg_user_id: m.from.id, tg_username: m.from.username || null, linked_at: new Date().toISOString() }).eq('id', p.id);
          return void send(chatId, `✅ ${esc(p.full_name)}, siz ${p.role === 'ustoz' ? 'ustoz' : 'nazoratchi'} sifatida tasdiqlandingiz. Mini App’da “🏫 Maktab” bo‘limi ochildi, botda esa “${BTN_PROCTOR}” tugmasi.`, { reply_markup: MENU });
        }
      }
      await send(chatId, 'Kerakli bo‘limni tanlang 👇', { reply_markup: MENU });
  }
}

async function onCallback(q: any) {
  // Tugma tasdig'i javob bilan parallel ketadi (foydalanuvchi kutmaydi)
  const ack = token().then(t => tg(t, 'answerCallbackQuery', { callback_query_id: q.id })).catch(() => {});
  try {
    await routeCallback(q);
  } finally {
    await ack;
  }
}

async function routeCallback(q: any) {
  // Shaxsiy chatda chat ID = foydalanuvchi ID; Telegram ba'zan callback'da message'ni yubormaydi
  const chatId = (q.message?.chat?.id ?? q.from?.id) as number;
  const data = String(q.data || '');
  if (!chatId) return;
  if (data.startsWith('go:')) {
    const go = data.slice(3);
    // O'z sessiyasini yozadigan bo'limlar sessiyani o'zi almashtiradi; qolganlarida tozalash parallel
    const reset = ['reg', 'check', 'checkbot', 'result', 'card', 'proctor', 'teacher'].includes(go) ? Promise.resolve() : setSession(chatId, null);
    try {
      switch (go) {
        case 'reg': return await startReg(chatId);
        case 'mine': return await answerMine(chatId);
        case 'check': return await startCheck(chatId);
        case 'checkbot': return await startCheck(chatId, true);
        case 'keys': return await startKeys(chatId);
        case 'top': return await startTop(chatId);
        case 'result': return await startResult(chatId);
        case 'card': return await startCard(chatId);
        case 'mock': return await sectionMock(chatId);
        case 'results': return await sectionResults(chatId);
        case 'contact': return await answerContact(chatId);
        case 'help': return await sendHelp(chatId);
        case 'proctor': return await startProctor(chatId, q.from?.id);
        case 'teacher': return await startTeacher(chatId, q.from?.id);
        case 'android': return await androidHome(chatId, q.from);
        default: return await sendHome(chatId, q.from?.first_name || '', q.from?.id);
      }
    } finally {
      await reset;
    }
  }
  if (data === 'noop') return;
  if (data.startsWith('app:')) return appCallback(chatId, data, q);
  if (data.startsWith('pr:')) { if (data !== 'pr:link') await setSession(chatId, null); return parentCallback(chatId, data, q.from, q.message?.message_id); }
  if (data.startsWith('pq:')) return proctorDecision(chatId, data, q.from?.id);
  if (data.startsWith('sp:')) return schoolCallback(chatId, data, q.from?.id);
  if (data.startsWith('olq:')) return olqCallback(chatId, data, q.from?.id);
  if (data.startsWith('se:') || data.startsWith('sm:')) return staffCallback(chatId, data, q.from?.id);
  // 👩‍🏫 Ustozlar
  if (data.startsWith('tb:')) {
    const adminChat = Number(await ownerAdminChat()) || -1;
    const owners = await getSetting<number[]>('botAdmins', []);
    if (chatId !== adminChat && !owners.map(Number).includes(Number(q.from?.id))) return;
    const { data: bt } = await admin.from('crm_exam_teachers').update({ status: 'blocked', updated_at: new Date().toISOString() }).eq('tg_id', Number(data.slice(3))).select('full_name').maybeSingle();
    if (q.message?.message_id) await tg(await token(), 'editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[ib('✅ Blokdan chiqarish', `tu:${data.slice(3)}`)]] } }).catch(() => {});
    return void send(chatId, `🚫 Ustoz bloklandi: ${esc(bt?.full_name || data.slice(3))}`);
  }
  if (data.startsWith('tu:')) {
    const adminChat = Number(await ownerAdminChat()) || -1;
    const owners = await getSetting<number[]>('botAdmins', []);
    if (chatId !== adminChat && !owners.map(Number).includes(Number(q.from?.id))) return;
    const { data: bt } = await admin.from('crm_exam_teachers').update({ status: 'active', updated_at: new Date().toISOString() }).eq('tg_id', Number(data.slice(3))).select('full_name').maybeSingle();
    if (q.message?.message_id) await tg(await token(), 'editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[ib('🚫 Bloklash', `tb:${data.slice(3)}`)]] } }).catch(() => {});
    const { data: tt } = await admin.from('crm_exam_teachers').select('*').eq('tg_id', Number(data.slice(3))).maybeSingle();
    if (tt) { await send(tt.chat_id, `✅ <b>${esc(tt.full_name)}</b>, siz ustoz sifatida tasdiqlandingiz!`, { reply_markup: MENU }); await teacherHome(tt.chat_id, tt as Teacher); }
    return void send(chatId, `✅ Ustoz tasdiqlandi: ${esc(bt?.full_name || data.slice(3))}`);
  }
  if (/^(tm:|tp:|tl:|tgr:|t2:|tss:|tq:|tsd:|tbk:|tbo:|tlg:|tmt:|tpp:|trr:|tre:|trv:|trx:|trxy:|tru:|trb:|trp:|trlv:|trsk:|tra:|trc:|trn:|trsx:|trsbv:|trsbe:|trsbr:|trsbd:|trsbs:|trcl:|trdel:|trdely:|tdl:|tdly:|tcx:|tcxy:|tt:|ttf:|ttk:|ttp:|ttx:|ttxy:|tnc:|tnv:|tnt:|tsmy:|tsmgo:)/.test(data) || ['tse', 'tsa', 'tmg', 'tmx', 'tpx', 'trm', 'trmok', 'trl', 'trf', 'trtf', 'trcat', 'trd', 'trph', 'trk', 'trq', 'trxl', 'trs', 'trsd', 'trst', 'trsp', 'trsr', 'trsn', 'trss', 'trsw', 'trswy', 'trsb', 'trsba', 'trsbp', 'tt', 'tn', 'ktn', 'kts', 'tsm', 'tsp'].includes(data)) {
    const t = await getActor(q.from?.id);
    if (!t || t.status !== 'active') return void send(chatId, '⛔ Avval “👩‍🏫 Ustozlar” bo‘limida Edutizim raqamingiz bilan ulaning.', { reply_markup: MENU });
    const mid = q.message?.message_id as number | undefined;
    // 👔 Menejer: ustoz tanlash / rejimdan chiqish
    if (/^ts(m|my|mgo|p)(:|$)/.test(data)) {
      if (!t.mgr) return;
      const [k, a] = data.split(':');
      if (k === 'tsm') return kmSmsScreen(chatId, t, mid);
      if (k === 'tsmy') return kmSmsConfirm(chatId, t, a === 'all' ? 'all' : 'new', mid);
      if (k === 'tsmgo') return kmSmsSend(chatId, t, a === 'all' ? 'all' : 'new', mid);
      if (k === 'tsp') { await setSession(chatId, 'km_place', {}); return sendOrEdit(chatId, mid, '📍 Imtihon manzilini yozing (SMS va eslatmalarda chiqadi), masalan:\n<code>Registan LC, Globus filiali</code>', { inline_keyboard: [[ib('⬅️ SMS', 'tsm')]] }); }
    }
    if (/^(tt[a-z]*|tn[a-z]*|kt[a-z]+)(:|$)/.test(data)) {
      if (!t.mgr) return;
      return ktCallback(chatId, t, data, mid);
    }
    if (/^tr[a-z]*(:|$)/.test(data)) {
      if (!t.mgr) return;
      const [k, a, b] = data.split(':');
      if (k === 'trm') return kmRoomPreview(chatId, t, mid);
      if (k === 'trmok') return kmRoomApply(chatId, t, mid);
      if (k === 'trl') return kmRooms(chatId, t, mid);
      if (k === 'trcat') return kmCategories(chatId, t, mid);
      if (k === 'trcl') return kmCategoryList(chatId, t, Number(a), Number(b), mid);
      if (k === 'trtf') { await tg(await token(), 'answerCallbackQuery', { callback_query_id: q.id, text: 'Yuborilmoqda…' }).catch(() => {}); return kmSendFiles(chatId); }
      if (k === 'trf') { await tg(await token(), 'answerCallbackQuery', { callback_query_id: q.id, text: 'Tayyorlanmoqda…' }).catch(() => {}); return kmFinalList(chatId, t); }
      if (k === 'trr') return kmRoomView(chatId, t, Number(a), Number(b) || 0, mid);
      if (k === 'tre') return kmRegCard(chatId, t, Number(a), mid);
      if (k === 'trv') return kmRegMove(chatId, t, Number(a), Number(b), mid);
      if (k === 'trx') return kmCancelAsk(chatId, t, Number(a), mid);
      if (k === 'trxy') return kmRegStatus(chatId, t, Number(a), true, mid);
      if (k === 'tru') return kmRegStatus(chatId, t, Number(a), false, mid);
      if (k === 'trd') return kmDups(chatId, t, mid);
      if (k === 'trb') return kmCancelled(chatId, t, Number(a) || 0, mid);
      if (k === 'trp') return kmPending(chatId, t, Number(a) || 0, mid);
      if (k === 'trph') return kmRefreshPhones(chatId, t, mid);
      if (k === 'tra') return kmAttendCb(chatId, t, Number(a), b, mid);
      if (k === 'trk') { await setSession(chatId, null); return kmCrmMenu(chatId, t, mid); }
      if (k === 'trq') { await setSession(chatId, 'km_search', {}); return sendOrEdit(chatId, mid, '🔎 O‘quvchi ismi (yoki bir qismi), telefon raqami (kamida oxirgi 4 ta raqam) yoki ariza raqamini (KM-12) yozing:', { inline_keyboard: [[ib('🖥 CRM', 'trk')]] }); }
      if (k === 'trxl') { await kmExcel(chatId, t); return; }
      if (k === 'trs') { await setSession(chatId, null); return kmSettings(chatId, t, mid); }
      if (k === 'trsd' || k === 'trst' || k === 'trsp' || k === 'trsr' || k === 'trsn') return kmSettingsAsk(chatId, ({ trsd: 'km_date', trst: 'km_time', trsp: 'km_place', trsr: 'km_rooms', trsn: 'km_ses' } as any)[k], mid);
      if (k === 'trss') return kmSessionPick(chatId, t, mid);
      if (/^trsb/.test(k)) return kmBranchCb(chatId, t, k, a, b, mid);
      if (k === 'trsw') return kmStaffAsk(chatId, t, mid);
      if (k === 'trswy') {
        await sendOrEdit(chatId, mid, '⏳ Yuborilmoqda…', { inline_keyboard: [] });
        const r = await kmNotifyStaff(await teacherSession(t), t.mgr || t.full_name);
        return sendOrEdit(chatId, mid, `${r.sent ? '✅' : '⚠️'} Nazoratchilarga yuborildi: <b>${r.sent}</b>${r.failed ? ` · ⚠️ xato: ${r.failed} (botni ishga tushirmagan bo‘lishi mumkin)` : ''}`, { inline_keyboard: [[ib('⬅️ Sozlamalar', 'trs')]] });
      }
      if (k === 'trsx') { const ss = await getSetting<string[]>('mockSessions', []); const name = ss[Number(a)]; if (name) { await setActorSession(t, name); const t2 = await getActor(q.from?.id); return kmSettings(chatId, t2 || t, mid, `✅ Joriy sessiya: <b>${esc(name)}</b>`); } return kmSettings(chatId, t, mid); }
      if (k === 'trc' || k === 'trn') return kmCallList(chatId, t, k === 'trc' ? 'c' : 'n', Number(a) || 0, mid);
      if (k === 'trlv') { const [, id, cd, L] = data.split(':'); return kmMgrLevel(chatId, t, Number(id), cd, L, mid); }
      if (k === 'trsk') return kmMgrAsk(chatId, t, Number(a), mid);
      if (k === 'trdel') return kmDeleteAsk(chatId, t, Number(a), `trdely:${a}`, `tre:${a}`, mid);
      if (k === 'trdely') { const r = await kmRegDelete(t, Number(a)); return sendOrEdit(chatId, mid, r.text, { inline_keyboard: [[ib('📋 Xonalar', 'trl')]] }); }
    }
    if (data.startsWith('tcx:')) return kmCancelAskT(chatId, t, Number(data.slice(4)), mid);
    if (data.startsWith('tcxy:')) { const r = await kmRegCancel(t, Number(data.slice(5))); return sendOrEdit(chatId, mid, r.text, { inline_keyboard: [[ib('⬅️ Ro‘yxat', 'tm:a:0'), ib('🏠 Panel', 'tm:h')]] }); }
    if (data.startsWith('tdl:')) return kmDeleteAsk(chatId, t, Number(data.slice(4)), `tdly:${data.slice(4)}`, 'tm:u:0', mid);
    if (data.startsWith('tdly:')) { const r = await kmRegDelete(t, Number(data.slice(5))); return sendOrEdit(chatId, mid, r.text, { inline_keyboard: [[ib('⬅️ Ro‘yxat', 'tm:a:0'), ib('🏠 Panel', 'tm:h')]] }); }
    if (data === 'tmg' || data === 'tmx' || data.startsWith('tmt:')) {
      if (!t.mgr) return;
      if (data === 'tmg') return mgrPanel(chatId, t, mid);
      if (!(await mgrSetActing(t, data === 'tmx' ? null : data.slice(4)))) return void send(chatId, '⚠️ Ustoz topilmadi.');
      const a = await getActor(q.from?.id);
      return a ? teacherHome(chatId, a, mid) : undefined;
    }
    if (t.mgr && !t.edu_teacher_id && !data.startsWith('tlg:') && data !== 'tse' && !data.startsWith('tss:')) return mgrPanel(chatId, t, mid);
    if (data === 'tm:h') return teacherHome(chatId, t, mid);
    if (data.startsWith('tm:')) { const [, mode, pg] = data.split(':'); return teacherList(chatId, t, mode, Number(pg) || 0, mid); }
    if (data.startsWith('tp:')) { const [, sid, code] = data.split(':'); return teacherPick(chatId, t, sid, code, mid); }
    if (data.startsWith('tl:')) { const [, sid, code, L, g] = data.split(':'); return teacherSetLevel(chatId, t, sid, code, L, mid, Number(g) || undefined); }
    if (data.startsWith('tlg:')) { const [, sid, code, L] = data.split(':'); return teacherAnswerAsk(chatId, t, sid, code, L, q); }
    if (data.startsWith('tq:')) { const [, sid, code, L, mode, pg] = data.split(':'); return teacherQuick(chatId, t, sid, code, L, mode === 'a' ? 'a' : 'u', Number(pg) || 0, mid); }
    if (data.startsWith('tgr:')) { const [, sid, code, g] = data.split(':'); return teacherPick(chatId, t, sid, code, mid, Number(g) || undefined); }
    if (data.startsWith('t2:')) { const [, id, code, L] = data.split(':'); return teacherSecond(chatId, t, Number(id), code, L, mid); }
    if (data.startsWith('tsd:')) return teacherAsk(chatId, t, Number(data.slice(4)), mid);
    if (data.startsWith('tpp:')) {
      const { data: rg } = await admin.from('crm_mock_registrations').select('id,full_name,student_phone,phone').eq('id', Number(data.slice(4))).maybeSingle();
      if (!rg) return void send(chatId, 'Ariza topilmadi');
      await setSession(chatId, 'km_parent', { regId: rg.id });
      return void send(chatId, `📞 <b>${esc(rg.full_name)}</b> — ota-onasining telefon raqamini yozing (masalan: <b>+998 90 123 45 67</b>).${rg.phone ? `\nHozir: ${esc(rg.phone)}` : ''}${rg.student_phone ? `\n📱 O‘quvchining o‘z raqami: ${esc(rg.student_phone)}` : ''}`,
        { reply_markup: { inline_keyboard: [[ib('⏭ O‘tkazib yuborish', 'tpx')]] } });
    }
    if (data === 'tpx') { await setSession(chatId, null); return teacherList(chatId, t, 'a', 0); }
    if (data === 'tsa') return teacherAskAll(chatId, t, mid);
    if (data.startsWith('tbk:')) return teacherBulkAsk(chatId, t, data.slice(4), mid);
    if (data.startsWith('tbo:')) return teacherBulk(chatId, t, data.slice(4), mid);
    if (data === 'tse') return teacherSessions(chatId, mid);
    const ss = await mockSessions();
    const session = ss[Number(data.slice(4))] || ss[0] || null;
    await setActorSession(t, session);
    return teacherHome(chatId, { ...t, session }, mid);
  }
  if (data.startsWith('t:')) return pickTest(chatId, data.slice(2));
  if (data.startsWith('k:')) return showKey(chatId, data.slice(2));
  if (data.startsWith('cs:')) return pickCheckSchool(chatId, data.slice(3));
  if (data.startsWith('cc:')) return pickCheckClass(chatId, data.slice(3));
  if (data.startsWith('ts:')) return showGrades(chatId, data.slice(3));
  if (data.startsWith('tg:')) {
    const [school, grade] = data.slice(3).split('|');
    return showTop(chatId, school, grade || 'all');
  }
  const s = await getSession(chatId);
  if (data.startsWith('g:') && s.step === 'reg_grade') {
    const n = Number(data.slice(2));
    await setSession(chatId, 'reg_subject', { ...s.data, grade: n ? `${n}-sinf` : 'Maktabgacha' });
    return askSubject(chatId);
  }
  if (data.startsWith('sb:') && s.step === 'reg_subject') {
    const subject1 = SUBJECTS[data.slice(3)] || 'Matematika';
    await setSession(chatId, 'reg_level', { ...s.data, subject1 });
    return askLevel(chatId, subject1);
  }
  if (data.startsWith('lv:') && s.step === 'reg_level') {
    await setSession(chatId, 'reg_subject2', { ...s.data, level: LEVELS[data.slice(3)] || 'Oson' });
    return askSubject2(chatId, s.data.subject1 || 'Matematika');
  }
  if (data.startsWith('sb2:') && s.step === 'reg_subject2') {
    const subject2 = SUBJECTS2[data.slice(4)];
    if (!subject2 || subject2 === s.data.subject1) return askSubject2(chatId, s.data.subject1 || 'Matematika');
    await setSession(chatId, 'reg_level2', { ...s.data, subject2 });
    return askLevel2(chatId, subject2);
  }
  if (data.startsWith('lv2:') && s.step === 'reg_level2') {
    const level2 = LEVELS[data.slice(4)] || 'Oson';
    await setSession(chatId, 'reg_teacher', { ...s.data, level2 });
    await send(chatId, `📚 2-fan: <b>${esc(s.data.subject2 || 'Ingliz tili')}</b> · ${esc(level2)}`);
    return askTeacher(chatId);
  }
  if (data.startsWith('km:')) return pickMockReg(chatId, Number(data.slice(3)));
  // ⏰ Eslatmadagi "Boraman / Bora olmayman"
  if (data.startsWith('att:')) {
    const [, yn, idRaw] = data.split(':');
    const { data: own } = await admin.from('crm_mock_registrations').select('id').eq('id', Number(idRaw)).eq('chat_id', chatId).maybeSingle();
    const ar = own ? await kmAttend(Number(idRaw), yn === 'y' ? 'y' : 'n', null) : null;
    const reg = ar?.ok ? ar.reg : null;
    if (!reg) return void send(chatId, 'Ariza topilmadi.', { reply_markup: MENU });
    if (q.message?.message_id) await tg(await token(), 'editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    await send(chatId, yn === 'y'
      ? `✅ Rahmat! <b>${esc(reg.full_name)}</b> imtihonga keladi deb belgilandi.\n🚪 Xona: <b>${esc(reg.room)}</b> · 🔖 KM-${reg.id}`
      : `Tushunarli, <b>${esc(reg.full_name)}</b> kelmasligi belgilandi. Fikringiz o‘zgarsa, administratorga yozing: /aloqa`, { reply_markup: MENU });
    if (yn !== 'y') await notifyAdmin(`❌ Kids Mock'ga kelmaydi: <b>${esc(reg.full_name)}</b> · KM-${reg.id} · ${esc(reg.session)} · ${esc(reg.room)}`);
    return;
  }
  // 📋 Excel ro'yxat
  if (data.startsWith('ro:') || data.startsWith('ros:') || data === 'xl:start') {
    if (data === 'ro:x') { await setSession(chatId, null); return void send(chatId, '❌ Bekor qilindi.', { reply_markup: MENU }); }
    if (data === 'xl:start') return excelSection(chatId, q.from?.id);
    const pr = await getProctor(q.from?.id);
    if (!pr) return void send(chatId, '⛔ Ruxsat yo‘q.', { reply_markup: MENU });
    if (data === 'ro:asroster' && s.step === 'eb_target') return rosterStart(chatId, pr, s.data.roster || [], s.data.file);
    if (data.startsWith('ros:') && s.step === 'ro_school') {
      const id = data.slice(4);
      await setSession(chatId, 'ro_school', { ...s.data, rows: (s.data.rows || []).map((r: any) => r.school ? r : { ...r, school: id, schoolName: '' }) });
      return rosterPreview(chatId);
    }
    if (data === 'ro:schtext' && s.step === 'ro_school') { await setSession(chatId, 'ro_school_text', s.data); return void send(chatId, '🏫 Maktab raqamini yoki nomini yozing (masalan: <b>15</b> yoki <b>15-maktab</b>):'); }
    if (data === 'ro:ok') return rosterImport(chatId);
    return void send(chatId, s.step === 'ro_busy' ? '⏳ Joylanmoqda…' : 'Faylni qaytadan yuboring.', { reply_markup: MENU });
  }
  // ↩️ Excel importlarini bekor qilish
  if (data.startsWith('bu:')) {
    const pr = await getProctor(q.from?.id);
    if (!pr) return void send(chatId, '⛔ Ruxsat yo‘q.', { reply_markup: MENU });
    if (data === 'bu:list') return undoList(chatId);
    if (data === 'bu:no') return void send(chatId, 'Bekor qilinmadi — import o‘z holicha qoldi.', { reply_markup: MENU });
    if (data.startsWith('bu:ask:')) return undoAsk(chatId, Number(data.slice(7)));
    if (data.startsWith('bu:do:')) return undoDo(chatId, Number(data.slice(6)), pr);
    return;
  }
  // EvalBee
  if (data.startsWith('eb:') || data.startsWith('ebs:') || data.startsWith('ebc:') || data.startsWith('ebk:')) {
    if (data === 'eb:cancel') { await setSession(chatId, null); return void send(chatId, '❌ Import bekor qilindi.', { reply_markup: MENU }); }
    if (s.step !== 'eb_target') return void send(chatId, s.step === 'eb_busy' ? '⏳ Import davom etmoqda…' : 'Faylni qaytadan yuboring.', { reply_markup: MENU });
    if (!(await getProctor(q.from?.id))) return void send(chatId, '⛔ Ruxsat yo‘q.', { reply_markup: MENU });
    if (data === 'eb:school') return ebChooseSchool(chatId);
    if (data === 'eb:mock') return ebImportMock(chatId);
    if (data.startsWith('ebs:')) return ebSchoolPicked(chatId, data.slice(4));
    if (data.startsWith('ebc:') && s.data.school) return ebImportSchool(chatId, s.data.school, data.slice(4));
    if (data === 'ebk:ok') return ebWriteSchool(chatId);
    if (data === 'ebk:xl' && Array.isArray(s.data.items)) return ebSendXlsx(chatId, s.data.items, s.data.schoolName || '', '📄 Solishtirish jadvali (hali CRM’ga yozilmagan)');
  }
  // Nazoratchilar
  if (data.startsWith('ps:') || data.startsWith('pg:') || data.startsWith('pl:') || data.startsWith('pn:')) {
    const p = await getProctor(q.from?.id);
    if (!p) return void send(chatId, '⛔ Nazoratchilar bo‘limiga ruxsat yo‘q.', { reply_markup: MENU });
    if (data.startsWith('ps:')) return prChooseGrade(chatId, data.slice(3));
    if (data.startsWith('pg:')) return prChooseLetter(chatId, data.slice(3));
    if (data.startsWith('pl:')) return prAskName(chatId, data.slice(3));
    if (data === 'pn:same' && s.data.cls) { await setSession(chatId, 'pr_done', s.data); return prAskName(chatId, s.data.cls); }
    if (data === 'pn:grade' && s.data.school) { await setSession(chatId, 'pr_grade', s.data); return prChooseGrade(chatId, s.data.school); }
    await setSession(chatId, null);
    return void send(chatId, '🏁 Rahmat! Natijalar CRM’ga yozildi.', { reply_markup: MENU });
  }
  if (data.startsWith('s:') && s.step === 'reg_session') {
    const sessions = await getSetting<string[]>('mockSessions', ['2026-11 (Noyabr Mock)']);
    const session = sessions[Number(data.slice(2))] || sessions[0] || '';
    return finishReg(chatId, s, session, q.from?.username || '');
  }
}

// Mini App (miniapp funksiyasi) uchun ichki API: ustozning Kids Mock bo'limi
async function kmInternal(body: any) {
  const t = await getActor(Number(body.tgId) || undefined);
  if (!t || t.status !== 'active') return { ok: false, error: 'not_teacher' };
  const plain = (x: string) => String(x || '').replace(/<[^>]+>/g, '');
  const res = (r: KmResult) => r.ok
    ? { ok: true, text: plain(kmResultText(r)), done: !!r.done, second: r.second || null, regId: r.reg?.id, reg: regOut(r.reg), level: r.level || null, others: othersOut(r), canAsk: canAsk(r) }
    : { ok: false, needGrade: !!r.needGrade, error: r.needGrade ? 'Sinfni tanlang' : plain(r.error || '') };
  if (body.op === 'home') return { ok: true, ...(await kmHomeData(t)) };
  if (body.op === 'mgr' || body.op === 'mgrExit') {
    if (!t.mgr) return { ok: false, error: 'Faqat menejer' };
    if (!(await mgrSetActing(t, body.op === 'mgrExit' ? null : String(body.tid || '')))) return { ok: false, error: 'Ustoz topilmadi' };
    const a = await getActor(t.tg_id);
    return { ok: true, ...(await kmHomeData(a!)) };
  }
  if (t.mgr && !t.edu_teacher_id) return { ok: false, error: 'Avval ustozni tanlang' };
  if (body.op === 'set') return res(await kmSet(t, String(body.sid || ''), String(body.code || ''), String(body.L || ''), Number(body.g) || undefined));
  if (body.op === 'second') return res(await kmSecond(t, Number(body.regId), String(body.code || ''), String(body.L || '')));
  if (body.op === 'ask') return res(await kmAsk(t, Number(body.regId)));
  if (body.op === 'askAll') { const r = await kmAskAll(t); return { ok: true, ...r }; }
  if (body.op === 'bulk') { const r = await kmBulk(t, String(body.L) === 'Q' ? 'Q' : 'O'); return { ok: true, saved: r.ok, noGrade: r.noGrade, errs: r.errs, noParent: r.noParent, left: r.left }; }
  if (body.op === 'parent') { const r = await kmParent(t, Number(body.regId), String(body.phone || '')); return r.ok ? { ok: true, reg: regOut(r.reg) } : { ok: false, error: plain(r.error || '') }; }
  return { ok: false, error: 'op' };
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
// CRM xodimi: JWT → rol (crm_profiles) va ism
async function crmCaller(req: Request): Promise<{ role: string; name: string } | null> {
  const jwt = (req.headers.get('Authorization') || '').slice(7);
  const { data: u } = await admin.auth.getUser(jwt).catch(() => ({ data: null as any }));
  if (!u?.user) return null;
  const { data } = await admin.from('crm_profiles').select('*').eq('id', u.user.id).maybeSingle();
  return data?.role ? { role: String(data.role), name: String(data.full_name || data.name || u.user.email || 'xodim') } : null;
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return new Response('ok');
  const cron = req.headers.get('x-cron-secret');
  if (cron) {
    if (cron !== await getSecret('cron_secret')) return new Response('forbidden', { status: 403 });
    const body = await req.json().catch(() => ({}));
    const fail = (e: unknown) => ({ ok: false, error: String((e as Error).message || e) });
    const out = body.internal === 'km' ? await kmInternal(body).catch(fail)
      : body.internal === 'rooms' && body.session ? await (body.op === 'apply' ? applyRoomPlan(String(body.session), String(body.by || 'CRM')) : kmRoomPlan(String(body.session))).then(r => ({ ok: true, ...r })).catch(fail)
      : body.internal === 'apk' ? await apkPublish(body).catch(fail)
      : { ok: false, error: 'unknown' };
    return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
  }
  // 🖥 CRM web (xodim JWT bilan): Kids Mock qo'ng'iroq natijasi va arizani o'chirish
  if ((req.headers.get('Authorization') || '').startsWith('Bearer ') && !req.headers.get('X-Telegram-Bot-Api-Secret-Token')) {
    const body = await req.json().catch(() => ({}));
    const H = { ...CORS, 'Content-Type': 'application/json' };
    if (body.crm !== 'km') return new Response(JSON.stringify({ ok: false, error: 'unknown' }), { status: 400, headers: H });
    const who = await crmCaller(req);
    if (!who || !['admin', 'operator'].includes(who.role)) return new Response(JSON.stringify({ ok: false, error: 'Ruxsat yo‘q' }), { status: 403, headers: H });
    const id = Number(body.id);
    let out: any;
    if (body.op === 'attend') {
      const v = body.v === 'y' ? 'y' : body.v === 'n' ? 'n' : null;
      out = await kmAttend(id, v, `CRM · ${who.name}`).catch(e => ({ ok: false, error: String((e as Error).message || e) }));
    } else if (body.op === 'delete') {
      const r = await kmRegDelete({ mgr: `CRM · ${who.name}`, full_name: who.name } as unknown as Teacher, id);
      const txt = String(r.text || '').replace(/<[^>]+>/g, '');
      out = { ok: r.ok, error: r.ok ? undefined : txt, text: txt };
    } else if (body.op === 'staff') {
      const all = (await getSetting<Record<string, any>>('mockRoomStaff', {})) || {};
      out = { ok: true, staff: (await kmStaff()).map(({ key, name, kind }) => ({ key, name, kind })), map: body.session ? all[String(body.session)] || {} : all };
    } else if (body.op === 'staffSave' && body.session && body.map && typeof body.map === 'object') {
      const all = (await getSetting<Record<string, any>>('mockRoomStaff', {})) || {};
      const clean: Record<string, string[]> = {};
      Object.entries(body.map as Record<string, unknown>).forEach(([room, ks]) => { const v = (Array.isArray(ks) ? ks : []).map(String).filter(k => /^[pt]:\d+$/.test(k)); if (v.length) clean[String(room).slice(0, 40)] = [...new Set(v)]; });
      await setSettingNow('mockRoomStaff', { ...all, [String(body.session)]: clean });
      out = { ok: true, map: clean };
    } else if (body.op === 'notifyStaff' && body.session) {
      out = await kmNotifyStaff(String(body.session), `CRM · ${who.name}`).catch(e => ({ ok: false, error: String((e as Error).message || e) }));
    } else out = { ok: false, error: 'op' };
    return new Response(JSON.stringify(out), { headers: H });
  }
  const t = await token();
  if (!t) return new Response('bot token not set', { status: 503 });
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== await webhookSecret(t)) {
    return new Response('forbidden', { status: 403 });
  }
  const update = await req.json().catch(() => ({}));
  const um = update.message, uq = update.callback_query;
  console.log('upd', Object.keys(update).filter(k => k !== 'update_id').join(','), um ? `msg chat=${um.chat?.id}/${um.chat?.type} text=${String(um.text || (um.contact ? '[contact]' : um.photo ? '[photo]' : '')).slice(0, 40)}` : uq ? `cb chat=${uq.message?.chat?.id ?? 'from:' + uq.from?.id} keys=${Object.keys(uq).join('/')} data=${uq.data}` : '');
  try {
    if (update.message) await onMessage(update.message);
    else if (update.callback_query) await onCallback(update.callback_query);
  } catch (e) {
    console.error('bot error', e);
    const chatId = update.message?.chat?.id || update.callback_query?.message?.chat?.id || update.callback_query?.from?.id;
    if (chatId) await send(chatId, '⚠️ Texnik xatolik. Birozdan so‘ng qayta urinib ko‘ring.').catch(() => {});
  }
  return new Response('ok');
});
