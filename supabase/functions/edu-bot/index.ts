// =========================================================
// REGISTAN · EDUTIZIM boti (alohida, faqat xodimlar uchun)
//  ➕ Lid · 🔍 O'quvchi · 🔴 Qarzdorlar · 💰 Kirim · 💸 Chiqim · 📊 Hisobot · 🔄 Sinxron
// Kirish: CRM → 🤖 Telegram Bot → "Bot adminlari" (Telegram ID) yoki admin chat ID.
// Edutizim bilan ishlash edutizim-sync funksiyasi orqali (x-cron-secret, ichki chaqiruv).
// =========================================================
import Anthropic from 'npm:@anthropic-ai/sdk@1.8.0';
import { betaTool } from 'npm:@anthropic-ai/sdk@1.8.0/helpers/beta/json-schema';
import { Mp3Encoder } from 'npm:@breezystack/lamejs@1.2.7';
import { daysLabel, isFilled, schedulePdf, STAGE_UZ, subjectProfile, teacherBoardPdf, toLessons, UNIT_KINDS, unitKindOf, unitLabel, type Lesson, type Progress, type SubjProfile } from '../_shared/schedule.ts';
import { approveProctor, examSend, olqLine, OLQ_ST, proctorRequests, PR_ROLE, rejectProctor, schoolsList } from '../_shared/proctors.ts';
import { cycleOf, inkassaReport, inkNet, inkPeriod, inkTx, isInkRev, isMoveOut, P_INK, type InkP } from '../_shared/inkassa.ts';
import { smsDirectors } from '../_shared/sms.ts';
import { svgPng } from '../_shared/card.ts';
import { cardsPdf } from '../_shared/cards.ts';
import { admin, getSecret, getSetting, ownerAdminChat, SUPABASE_URL, tg, webhookSecret } from '../_shared/common.ts';
import { verifyInitData } from '../_shared/tginit.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import * as XLSX from 'npm:xlsx@0.18.5';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const B_LEAD = '➕ Lid qo‘shish';
const B_ORDER = '📝 O‘quvchiga buyurtma';
const B_LREQ = '📥 Lid so‘rovlari';
const B_VOUCH = '🎟 Vaucherlar';
const B_CALL = '📞 Call yuborganlar';
const B_FCALL = '📞 Bugungi qo‘ng‘iroqlar';
const B_FPROM = '🤝 To‘lov va’dalari';
const B_FDAY = '📊 Moliya nazorati';
const B_FKPI = '💼 Moliyachi KPI';
const B_FBR = '🏫 Filial';
const B_RENT = '🏠 Arenda';
const B_CHAL = '🏆 Challenge';
const B_LVT = '📈 Darajalar jadvali';
const B_CARDS = '📄 To‘lov kartochkalari';
const B_DMY = '✅ Bugungi vazifalarim';
const B_DT = '📋 Xodimlar vazifalari';
const B_HIRE = '🧑‍💼 Yangi xodim so‘rovi';
const B_LEAVE = '🚪 Sinovdan o‘tmagan xodim';
const B_P25 = '🎯 25-sana rejasi';
const B_AC = '🤖 Avto-qo‘ng‘iroq';
// Ixcham menyu: 5 ta katta bo'lim (top va katta menejer)
const S_FIN = '💼 Moliya';
const S_EDU = '🎓 O‘quv jarayoni';
const S_SALE = '🎧 Sotuv va lidlar';
const S_BOOK = '📚 Kitob va media';
const S_ADM = '⚙️ Boshqaruv va hisobot';
const B_HOME = '🏠 Bosh menyu';
const B_EXAM = '🎓 Imtihon boti';
const B_FIND = '🔍 O‘quvchi';
const B_DEBT = '🔴 Qarzdorlar';
const B_IN = '💰 Kirim';
const B_OUT = '💸 Chiqim';
const B_REPORT = '📊 Hisobot';
const B_SYNC = '🔄 Sinxron';
const B_STATS = '📈 Statistika';
const B_EXP = '🧾 Xarajatlar';
const B_INK = '💵 Naqd inkassa';
const B_INKD = '🧾 Inkassa cheklari';
const B_SCHED = '🗓 Dars jadvali';
const B_PHONES = '📞 Kerakli raqamlar';
const B_BOOK = '📚 Kitob buyurtma';
const B_BOOKS = '📚 Kitob buyurtmalari';
const B_STOCK = '📦 Kitoblar ombori';
const B_PUB = '🏪 Nashriyotlar';
const B_MEDIA = '🎬 Video montaj';
const B_AI = '🤖 AI yordamchi';
const B_REPORTS = '📑 Hisobotlar';
const B_ATT = '📅 Davomat';
const B_RISK = '⚠️ Xavf ostida';
const B_TEACH = '👩‍🏫 O‘qituvchilar';
const B_TASKS = '📋 Vazifalar';
const B_ADMIN = '⚙️ Boshqaruv';
const B_MY = '📊 Mening natijam';
const B_MYTASK = '📋 Vazifalarim';
const B_MYDEBT = '🔴 Qarzdor o‘quvchilarim';
const B_PDF = '📄 Kitob PDF yuklash';
const B_BELL = '🔔 Qo‘ng‘iroqchalar';
const B_PRICE = '💲 Narx nazorati';
const B_NEW = '🆕 Yangi talabalar';
const B_MGR = '🎧 Menejerlar';
const B_RB = '📦 REGBOOKS';
const B_GRAD = '🎓 Bitiruvchi buyurtma';
const B_GRADS = '🎓 Bitiruvchilar';
const B_LVUP = '📈 Daraja ko‘tarish';
const B_DJ = '✍️ Jadvalni to‘ldirish';
const B_IND = '👤 Individual';
const B_INDT = '👤 Individual darslar';
const B_ENG = '🇬🇧 English Department';
const B_ENGT = '🇬🇧 English materiallar';
const B_CANCEL = '❌ Bekor qilish';
const B_SKIP = '⏭ O‘tkazib yuborish';

const kb = (rows: string[][]) => ({ keyboard: rows.map(r => r.map(text => ({ text }))), resize_keyboard: true });
const persist = (rows: string[][], ph = 'Bo‘limni tanlang…') => ({ ...kb(rows), is_persistent: true, input_field_placeholder: ph });
const MENU_SECTIONS = persist([[B_CHAL], [S_FIN, S_EDU], [S_SALE, S_BOOK], [S_ADM]]);
const MENU = MENU_SECTIONS;
const MENU_SENIOR = MENU_SECTIONS;
const MENU_SERVICE = persist([[B_DMY, B_CHAL], [B_FCALL, B_FPROM], [B_ATT, B_RISK], [B_NEW, B_MY], [B_FIND, B_DEBT], [B_LEAD, B_ORDER], [B_LREQ, B_CALL], [B_SCHED, B_AI], [B_PHONES, B_HIRE], [B_LEAVE, B_GRADS]]);
const MENU_TEACHER = persist([[B_DMY], [B_GRAD, B_LVUP], [B_MY, B_MYTASK], [B_MYDEBT, B_PDF], [B_SCHED, B_PHONES], [B_DJ, B_AI]]);
const MENU_DIRECTOR = persist([[B_REPORTS, B_FDAY], [B_STATS, B_EXP], [B_INK, B_INKD], [B_ATT, B_GRADS], [B_TEACH, B_NEW], [B_RISK, B_STOCK], [B_SCHED, B_AI], [B_PHONES, B_HIRE], [B_LEAVE]]);
const MENU_FINANCE = persist([[B_DMY, B_P25], [B_FCALL, B_FPROM], [B_FDAY, B_FKPI], [B_DEBT, B_FIND], [B_CARDS, B_AC], [B_RENT, B_FBR], [B_VOUCH, B_IND]]);
const MENU_MEDIA = persist([[B_DMY], [B_MEDIA, B_AI], [B_SCHED, B_PHONES]]);
const MENU_TEACHER_BOOK = persist([[B_DMY], [B_GRAD, B_LVUP], [B_MY, B_MYTASK], [B_MYDEBT, B_BOOK], [B_PDF], [B_SCHED, B_PHONES], [B_DJ, B_AI]]);
// Bosh sahifadagi bosib tanlanadigan (inline) bo'limlar — rolga qarab
const GO: Record<string, string> = { kirim: B_IN, chiqim: B_OUT, davomat: B_ATT, xavf: B_RISK, stat: B_STATS, xarajat: B_EXP, inkassa: B_INK, inkchek: B_INKD, jadval: B_SCHED, raqam: B_PHONES, kitob: B_BOOK, kitoblar: B_BOOKS, nashriyot: B_PUB, ombor: B_STOCK, montaj: B_MEDIA, ai: B_AI, hisobot: B_REPORTS, qarz: B_DEBT, qidir: B_FIND, ustoz: B_TEACH, vazifa: B_TASKS, lid: B_LEAD, buyurtma: B_ORDER, lidsorov: B_LREQ, call: B_CALL, imtihon: B_EXAM, vaucher: B_VOUCH, admin: B_ADMIN, natijam: B_MY, myvazifa: B_MYTASK, myqarz: B_MYDEBT, pdf: B_PDF, bell: B_BELL, narx: B_PRICE, yangi: B_NEW, mgr: B_MGR, fcall: B_FCALL, fprom: B_FPROM, fday: B_FDAY, fkpi: B_FKPI, ffil: B_FBR, arenda: B_RENT, chal: B_CHAL, daraja: B_LVT, kartochka: B_CARDS, dmy: B_DMY, dt: B_DT, xodim: B_HIRE, ketdi: B_LEAVE, p25: B_P25, avto: B_AC, regbooks: B_RB, bitir: B_GRAD, lvup: B_LVUP, bitirlar: B_GRADS, djadval: B_DJ, indiv: B_IND, indt: B_INDT, eng: B_ENG };
const GO_ROWS: Record<string, string[][]> = {
  top: [['kirim', 'chiqim'], ['fcall', 'fday'], ['fprom', 'fkpi'], ['inkassa', 'inkchek'], ['xarajat'], ['bell', 'narx'], ['yangi', 'mgr'], ['davomat', 'xavf'], ['stat', 'jadval'], ['kitob', 'kitoblar'], ['nashriyot', 'ombor'], ['montaj', 'ai'], ['hisobot', 'raqam'], ['qarz', 'qidir'], ['ustoz', 'vazifa'], ['lid', 'buyurtma'], ['lidsorov', 'vaucher'], ['call', 'imtihon'], ['admin']],
  senior: [['davomat', 'xavf'], ['yangi', 'mgr'], ['stat', 'xarajat'], ['inkassa', 'inkchek'], ['jadval'], ['ombor', 'montaj'], ['ai', 'hisobot'], ['raqam'], ['bell', 'narx'], ['qarz', 'qidir'], ['ustoz', 'vazifa'], ['lid', 'buyurtma'], ['lidsorov', 'vaucher'], ['call', 'imtihon']],
  service: [['dmy', 'chal'], ['davomat', 'xavf'], ['yangi', 'natijam'], ['qidir', 'qarz'], ['lid', 'buyurtma'], ['lidsorov', 'call'], ['jadval', 'ai'], ['raqam', 'xodim'], ['ketdi', 'bitirlar']],
  teacher: [['dmy'], ['bitir', 'lvup'], ['natijam', 'myvazifa'], ['myqarz', 'pdf'], ['jadval', 'raqam'], ['djadval', 'ai']],
  media: [['dmy'], ['montaj', 'ai'], ['jadval', 'raqam']],
  finance: [['dmy', 'p25'], ['fcall', 'fprom'], ['fday', 'fkpi'], ['qarz', 'qidir'], ['kartochka', 'avto'], ['arenda', 'ffil'], ['vaucher', 'indiv']],
  director: [['hisobot'], ['stat', 'xarajat'], ['inkassa', 'inkchek'], ['davomat', 'bitirlar'], ['ustoz', 'yangi'], ['xavf', 'ombor'], ['jadval', 'ai'], ['raqam', 'xodim'], ['ketdi']],
  teacherBook: [['dmy'], ['bitir', 'lvup'], ['natijam', 'myvazifa'], ['myqarz', 'kitob'], ['pdf'], ['jadval', 'raqam'], ['djadval', 'ai']]
};
// Katta bo'limlar: har biri ichidagi tugmalar (GO kalitlari); rolga ruxsat yo'qlari ko'rinmaydi
const SECTIONS: Record<string, { label: string; title: string; items: string[] }> = {
  fin: { label: S_FIN, title: '💼 <b>Moliya</b> — kassa, qarzdorlar, to‘lov va’dalari, inkassa, xarajatlar, arenda, KPI', items: ['kirim', 'chiqim', 'p25', 'avto', 'fcall', 'fday', 'fprom', 'fkpi', 'qarz', 'qidir', 'kartochka', 'indiv', 'arenda', 'xarajat', 'inkassa', 'inkchek', 'narx'] },
  edu: { label: S_EDU, title: '🎓 <b>O‘quv jarayoni</b> — davomat, xavf ostidagilar, o‘qituvchilar, bitiruvchilar va daraja ko‘tarish, vazifalar, jadval, imtihon boti', items: ['davomat', 'xavf', 'ustoz', 'bitirlar', 'vazifa', 'jadval', 'eng', 'bell', 'imtihon'] },
  sale: { label: S_SALE, title: '🎧 <b>Sotuv va lidlar</b> — yangi talabalar, menejerlar, lidlar, buyurtmalar, call center, vaucherlar', items: ['chal', 'yangi', 'mgr', 'lid', 'buyurtma', 'lidsorov', 'call', 'vaucher'] },
  book: { label: S_BOOK, title: '📚 <b>Kitob va media</b> — kitob buyurtmalari, REGBOOKS, nashriyotlar, ombor, video montaj', items: ['kitob', 'kitoblar', 'regbooks', 'daraja', 'nashriyot', 'ombor', 'montaj'] },
  adm: { label: S_ADM, title: '⚙️ <b>Boshqaruv va hisobot</b> — hisobotlar, statistika, rollar va sozlamalar, AI, raqamlar', items: ['dt', 'xodim', 'ketdi', 'dmy', 'hisobot', 'stat', 'admin', 'ai', 'raqam'] }
};
const SECTION_ROLES = ['top', 'senior'];
const SEC_BY_LABEL: Record<string, string> = Object.fromEntries(Object.entries(SECTIONS).map(([k, v]) => [v.label, k]));
const sectionItems = (key: string, r: string) => (SECTIONS[key]?.items || []).filter(k => GO[k] && (!ACCESS[GO[k]] || ACCESS[GO[k]].includes(r as Role)));
const pairs = <T,>(a: T[]) => a.reduce((acc: T[][], x, i) => (i % 2 ? acc[acc.length - 1].push(x) : acc.push([x]), acc), []);
const homeKb = (r: string, withAcc = false) => SECTION_ROLES.includes(r)
  ? { inline_keyboard: [[{ text: '🏆 Challenge', callback_data: 'go:chal' }], ...pairs(Object.entries(SECTIONS).filter(([k]) => sectionItems(k, r).length).map(([k, v]) => ib(v.label, `sec:${k}`))), ...(withAcc ? [[{ text: '🔑 Edutizim akkauntim', callback_data: 'acc' }]] : [])] }
  : { inline_keyboard: [...(GO_ROWS[r] || []).map(row => row.map(k => ({ text: GO[k], callback_data: `go:${k}` }))), ...(withAcc ? [[{ text: '🔑 Edutizim akkauntim', callback_data: 'acc' }]] : [])] };
type Role = 'top' | 'senior' | 'director' | 'service' | 'teacher' | 'media' | 'finance' | 'call' | 'pending' | 'blocked' | 'none';
// dry — sinov rejimi: send() xabar yubormaydi, faqat shu ro'yxatga yozadi (cron indTest)
type Ctx = { role: Role; user: any; menu: any; from: any; book?: boolean; ind?: boolean; eng?: 'head' | 'teacher' | null; dry?: any[] };
const als = new AsyncLocalStorage<Ctx>();
const menu = () => als.getStore()?.menu ?? MENU;
const role = (): Role => als.getStore()?.role ?? 'none';
const me = () => als.getStore()?.user;
const menuFor = (r: Role) => (r === 'director' ? MENU_DIRECTOR : r === 'top' ? MENU : r === 'senior' ? MENU_SENIOR : r === 'service' ? MENU_SERVICE : r === 'teacher' ? MENU_TEACHER : r === 'media' ? MENU_MEDIA : r === 'finance' ? MENU_FINANCE : r === 'call' ? MENU_CALL : { remove_keyboard: true });
const ROLE_NAME: Record<string, string> = { top: '👑 Top menejer', senior: '🧭 Katta menejer', service: '🎧 Servis menejer', teacher: '👩‍🏫 O‘qituvchi', media: '🎬 Media', finance: '💼 Moliyachi', call: '📞 Call center', director: '👔 Rahbar', pending: '⏳ Kutilmoqda', blocked: '⛔ Bloklangan' };
const CANCEL_KB = kb([[B_CANCEL]]);
const SKIP_KB = kb([[B_SKIP], [B_CANCEL]]);
const BANNER = 'https://raw.githubusercontent.com/bekmurodovm460-sudo/Registancrm/refs/heads/claude/html-site-web-platform-pltyl0/brand/edu-bot-tavsif-1280x720.png';
const ib = (text: string, data: string) => ({ text, callback_data: data });
const esc = (s: unknown) => String(s ?? '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]!));
const sum = (n: number) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so‘m';
const normPhone = (t: string) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 9 ? '+998' + d.slice(-9) : null; };
const parseAmount = (t: string) => {
  const s = String(t || '').toLowerCase().replace(/so.?m/g, '').trim();
  const k = /(\d+(?:[.,]\d+)?)\s*(k|ming)$/.exec(s);
  if (k) return Math.round(Number(k[1].replace(',', '.')) * 1000);
  const m = /(\d+(?:[.,]\d+)?)\s*(mln|m)$/.exec(s);
  if (m) return Math.round(Number(m[1].replace(',', '.')) * 1_000_000);
  return Number(s.replace(/\D/g, '')) || 0;
};

let TOKEN = '';
let tokenAt = 0;
async function token() {
  if (!TOKEN || Date.now() - tokenAt > 600_000) { TOKEN = await getSecret('edu_bot_token'); tokenAt = Date.now(); }
  return TOKEN;
}
const cache = new Map<string, { v: unknown; at: number }>();
async function cached<T>(key: string, fallback: T, ttl = 60_000): Promise<T> {
  const c = cache.get(key);
  if (c && Date.now() - c.at < ttl) return c.v as T;
  const v = await getSetting<T>(key, fallback);
  cache.set(key, { v, at: Date.now() });
  return v;
}

type Session = { step: string | null; data: Record<string, any> };
async function getSession(chatId: number): Promise<Session> {
  const { data } = await admin.from('crm_edu_bot_sessions').select('step,data').eq('chat_id', chatId).maybeSingle();
  return { step: data?.step ?? null, data: (data?.data as Record<string, any>) || {} };
}
async function setSession(chatId: number, step: string | null, data: Record<string, any> = {}) {
  await admin.from('crm_edu_bot_sessions').upsert({ chat_id: chatId, step, data, updated_at: new Date().toISOString() });
}
async function send(chatId: number | string, text: string, extra: Record<string, unknown> = {}) {
  const dry = als.getStore()?.dry;
  if (dry) { dry.push({ to: String(chatId), text: String(text), kb: extra.reply_markup ? JSON.stringify(extra.reply_markup) : '' }); return { ok: true, result: { message_id: 0 } }; }
  const r = await tg(await token(), 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
  if (!r?.ok) console.error('edu-bot send fail', chatId, r?.error_code, r?.description);
  return r;
}
const typing = async (chatId: number) => tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});

async function adminIds(): Promise<string[]> {
  const [ids, chat] = await Promise.all([cached<any[]>('botAdmins', []), getSecret('telegram_admin_chat_id')]);
  return [...new Set([...(ids || []).map(x => String(x).trim()), String(chat || '').trim()].filter(Boolean))];
}
// Egalik (top huquqi) — botAdmins + admin chat (agar adminChatIsOwner o'chirilmagan bo'lsa). Bildirishnomalar uchun adminIds() alohida.
async function ownerIds(): Promise<string[]> {
  const [ids, chat] = await Promise.all([cached<any[]>('botAdmins', []), ownerAdminChat()]);
  return [...new Set([...(ids || []).map(x => String(x).trim()), chat].filter(Boolean))];
}
async function isAdmin(userId?: number) { return !!userId && (await ownerIds()).includes(String(userId)); }
// Boshqa adminlarga xabar (amalni bajargan o'zidan tashqari)
async function notifyOthers(text: string, exceptId?: number) {
  for (const id of await topIds()) if (id !== String(exceptId)) await send(id, text).catch(() => {});
}

// O'quvchi qaysi filialda (izoh yozish/o'qish shu filial akkaunti orqali)
async function studentBranches(ids: string[]) {
  const m = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await admin.from('crm_edu_students').select('id,br:data->_branch->>id').in('id', ids.slice(i, i + 300));
    (data || []).forEach((r: any) => { const b = r.br ?? r.data?._branch?.id; if (b) m.set(String(r.id), String(b)); });
  }
  return m;
}
async function edu(action: string, body: Record<string, unknown> = {}): Promise<any> {
  // Izohlar: o'quvchi filialiga qarab (ikki filial — har biri o'z akkaunti bilan)
  if (action === 'comment' && body.studentId && !body.branchId) {
    const b = (await studentBranches([String(body.studentId)])).get(String(body.studentId));
    if (b) return eduRaw(action, { ...body, branchId: b });
  }
  if (action === 'commentsFor' && Array.isArray(body.studentIds) && !body.branchId) {
    const ids = (body.studentIds as any[]).map(String);
    const bm = await studentBranches(ids);
    const groups = new Map<string, string[]>();
    ids.forEach(id => { const b = bm.get(id) || ''; groups.set(b, [...(groups.get(b) || []), id]); });
    if (groups.size > 1) {
      const comments: Record<string, any[]> = {};
      for (const [b, list] of groups) { const r = await eduRaw(action, { ...body, studentIds: list, ...(b ? { branchId: b } : {}) }); Object.assign(comments, r?.comments || {}); }
      return { ok: true, comments };
    }
    const only = [...groups.keys()][0];
    if (only) return eduRaw(action, { ...body, branchId: only });
  }
  return eduRaw(action, body);
}
async function eduRaw(action: string, body: Record<string, unknown> = {}): Promise<any> {
  const secret = await getSecret('cron_secret');
  // Edutizim bir vaqtdagi ko'p kirishni rad etadi — kirish xatosida biroz kutib qayta urinamiz
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/edutizim-sync`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': secret }, body: JSON.stringify({ action, ...body })
    });
    const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    if (j?.ok === false && /kirib bo/i.test(String(j.error || '')) && attempt < 2) { await new Promise(ok => setTimeout(ok, 1200 + attempt * 1500)); continue; }
    return j;
  }
}

// ---------------------------------------------------------
// 🔍 O'quvchilar (CRM'dagi Edutizim nusxasi, har soatda yangilanadi)
// ---------------------------------------------------------
const toStudent = (s: any) => ({
  id: s.id as string, name: s.full_name as string, phone: s.phone as string, groups: s.groups as string,
  balance: Number(s.data?.balance ?? s.balance) || 0, status: s.data?.status?.name || '',
  active: Number(s.data?.groupsCount ?? s.gc) > 0
});
async function eduFind(q: string) {
  const digits = q.replace(/\D/g, '');
  let query = admin.from('crm_edu_students').select('id,full_name,phone,groups,data').limit(8);
  if (digits.length >= 7) query = query.ilike('phone_digits', `%${digits.slice(-9)}%`);
  else for (const w of q.trim().split(/\s+/).filter(w => w.length >= 2).slice(0, 3)) query = query.ilike('full_name', `%${w.replace(/[%_]/g, '')}%`);
  const { data } = await query;
  return withMonthDue((data || []).map(toStudent));
}

// 📆 Oy oxirigacha: qolgan darslar × 1 dars narxi − joriy balans (qarz bo'lsa qo'shiladi)
function monthDue(groups: any[], balance: number, nowMs = Date.now()) {
  const local = new Date(nowMs + 5 * 3600_000);
  const y = local.getUTCFullYear(), m = local.getUTCMonth(), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  // Dars yechimi dars tugagach tushadi — 19:00 dan keyin bugungi dars hisoblangan deb olamiz
  const from = local.getUTCHours() < 19 ? local.getUTCDate() : local.getUTCDate() + 1;
  let lessons = 0, total = 0, unknown = false;
  for (const g of groups || []) {
    if (!g.price) { unknown = true; continue; }
    for (let d = from; d <= last; d++) {
      const dt = new Date(Date.UTC(y, m, d)), ds = dt.toISOString().slice(0, 10);
      if (!(g.days || []).includes(dt.getUTCDay() + 1) || (g.endsAt && ds > String(g.endsAt).slice(0, 10))) continue;
      lessons++; total += g.price;
    }
  }
  return { lessons, total, due: Math.max(0, total - balance), until: `${String(last).padStart(2, '0')}.${String(m + 1).padStart(2, '0')}`, unknown, groups: (groups || []).length };
}
async function withMonthDue<T extends { id: string; balance: number }>(list: T[]): Promise<(T & { month?: any })[]> {
  if (!list.length) return list;
  const { data } = await admin.from('crm_edu_pay_plan').select('student_id,groups').in('student_id', list.map(x => x.id));
  const plan = new Map((data || []).map((p: any) => [p.student_id, p.groups || []]));
  return list.map(x => plan.has(x.id) && (plan.get(x.id) as any[]).length ? { ...x, month: monthDue(plan.get(x.id) as any[], x.balance) } : x);
}
const monthLine = (mo: any) => !mo ? '' : `\n   📆 Oy oxirigacha (${mo.until}): ${mo.lessons} dars · ${sum(mo.total)} → <b>to‘lashi kerak: ${mo.due ? sum(mo.due) : '0 (yetadi ✅)'}</b>${mo.unknown ? ' <i>(ba’zi guruh narxi noma’lum)</i>' : ''}`;
const line = (s: any, i?: number) =>
  `${i !== undefined ? `<b>${i + 1}.</b> ` : ''}👤 <b>${esc(s.name)}</b>${s.phone ? ` · ${esc(s.phone)}` : ''}\n` +
  `   💳 Balans: <b>${s.balance < 0 ? '🔴 ' : ''}${sum(s.balance)}</b>${s.groups ? `\n   👥 ${esc(String(s.groups).slice(0, 80))}` : ''}${s.status ? ` · ${esc(s.status)}` : ''}${monthLine(s.month)}`;

// branch: null/undefined — hammasi. Aktiv — Edutizim holati (_state / filial bo'yicha _states), bo'lmasa guruh soni
async function allBalances(branch?: string | null) {
  const out: any[] = [];
  for (let from = 0; from < 40000; from += 1000) {
    const { data } = await admin.from('crm_edu_students').select('id,full_name,phone,groups,balance:data->balance,gc:data->groupsCount,st:data->>_state,sts:data->_states,br:data->_branch->>id').range(from, from + 999);
    (data || []).forEach((r: any) => {
      const x = toStudent(r);
      const st = r.st ?? r.data?._state, sts = (r.sts ?? r.data?._states) as Record<string, string> | undefined, br = r.br ?? r.data?._branch?.id;
      if (branch) {
        if (sts && sts[branch]) x.active = sts[branch] === 'active';
        else if (String(br || '') !== branch) return;
        else if (st) x.active = st === 'active';
      } else if (st) x.active = st === 'active';
      out.push(x);
    });
    if (!data || data.length < 1000) break;
  }
  return out;
}
// 🏫 Filial tanlagich (top, katta menejer, servis): oxirgi tanlov foydalanuvchi bo'yicha eslab qolinadi; moliyachi — o'z filiali
async function viewBranch(): Promise<string | null> {
  if (role() === 'finance') return await myFinBranch(); // 'pending:<nom>' — filial hali ulanmagan
  const id = String(als.getStore()?.from?.id || '');
  const v = (await getSetting<Record<string, string | null>>('viewBranch', {})) || {};
  const b = v[id];
  return b && (await finBranches()).some(x => x.id === b) ? b : null;
}
async function setViewBranch(b: string | null) {
  const id = String(als.getStore()?.from?.id || '');
  if (!id) return;
  const v = (await getSetting<Record<string, string | null>>('viewBranch', {})) || {};
  await admin.from('crm_settings').upsert({ key: 'viewBranch', value: { ...v, [id]: b } });
}
async function brRow(view: string, cur: string | null) {
  if (!['top', 'senior', 'service'].includes(role())) return [] as any[];
  const brs = await finBranches();
  if (brs.length < 2) return [] as any[];
  return [[ib(`${!cur ? '• ' : ''}Hammasi`, `vb:${view}:all`), ...brs.map(b => ib(`${cur === b.id ? '• ' : ''}${brShort(b.name).replace(/^Qarshi\s+/i, '')}`, `vb:${view}:${b.id}`))]];
}
async function brTitle(b: string | null) { if (!b) return ''; const x = (await finBranches()).find(y => y.id === b); return x ? ` · 🏫 ${esc(brShort(x.name))}` : ''; }

async function findAnswer(chatId: number, q: string) {
  if (q.trim().length < 3) return void send(chatId, 'Kamida 3 harf yoki telefon raqamini yozing.');
  const list = await eduFind(q);
  if (!list.length) return void send(chatId, '😕 Topilmadi. Boshqacha yozib ko‘ring (ma’lumot har soatda yangilanadi, “🔄 Sinxron” bilan darhol yangilash mumkin).');
  return findShow(chatId, list);
}
// Topilgan o'quvchilar + amal tugmalari (Mini App'dagi “🤖 Botda amallar” ham shu xabarni ochadi)
async function findShow(chatId: number, list: any[]) {
  await setSession(chatId, 'find', { found: list });
  const cm = (await edu('commentsFor', { studentIds: list.map(x => x.id), limit: 2 })).comments || {};
  const body = list.map((x, i) => line(x, i) + ((cm[x.id] || []).length ? '\n   ' + cm[x.id].map((c: any) => noteLine(c, 90)).join('\n   ') : '\n   💬 izoh yo‘q')).join('\n\n');
  const rows = list.map((s, i) => role() === 'top'
    ? [ib(`💰 ${i + 1}. To‘lov`, `pay:${i}`), ib('🤝', `fp:${i}`), ib('💬', `ch:${i}`), ib('✍️', `fn:${i}`), ib('📩', `sm1:${i}`)]
    : [ib(`💬 ${i + 1}. ${s.name.slice(0, 16)}`, `ch:${i}`), ib('🤝 Va’da', `fp:${i}`), ib('✍️', `fn:${i}`)]);
  await send(chatId, `🔍 Topildi (${list.length}):\n\n${body}\n\nYana qidirish uchun ism yoki raqam yozing.`.slice(0, 4000), { reply_markup: { inline_keyboard: rows } });
}

async function debtorsData(scope: 'active' | 'all', b: string | null) {
  return (await allBalances(b)).filter(s => s.balance < 0 && (scope === 'all' || s.active)).sort((a, b) => a.balance - b.balance);
}
async function debtors(chatId: number, scope: 'active' | 'all' = 'active', branch?: string | null) {
  await typing(chatId);
  const b = branch !== undefined ? branch : await viewBranch();
  const list = await debtorsData(scope, b);
  if (!list.length) return void send(chatId, `✅ Qarzdorlar yo‘q${await brTitle(b)}.`, { reply_markup: { inline_keyboard: await brRow('dbt', b) } });
  const top = list.slice(0, 20);
  await setSession(chatId, 'find', { found: top });
  const total = list.reduce((a, b) => a + b.balance, 0);
  const rows = top.slice(0, 10).map((s, i) => role() === 'top' ? [ib(`💰 ${i + 1}. ${s.name.slice(0, 24)} — to‘lov`, `pay:${i}`), ib('🤝 Va’da', `fp:${i}`)] : [ib(`🤝 ${i + 1}. ${s.name.slice(0, 28)} — va’da`, `fp:${i}`)]);
  rows.push([ib('👩‍🏫 Ustozlar bo‘yicha', 'dbt:t')]);
  rows.push([scope === 'active' ? ib('📋 Barcha qarzdorlar (ketganlar bilan)', 'dbt:all') : ib('✅ Faqat aktiv qarzdorlar', 'dbt:active')]);
  if (role() === 'top') rows.push([ib('📩 Qarzdorlarga SMS yuborish', 'sms')]);
  rows.push(...(await brRow(scope === 'active' ? 'dbt' : 'dbta', b)));
  await send(chatId, `🔴 <b>${scope === 'active' ? 'Aktiv o‘quvchilar qarzi' : 'Barcha qarzdorlar'}${await brTitle(b)}: ${list.length}</b> · jami <b>${sum(-total)}</b>\nEng katta 20 tasi:\n\n${top.map((s, i) => `<b>${i + 1}.</b> ${esc(s.name)} — <b>${sum(-s.balance)}</b>${s.active ? '' : ' · <i>guruhda emas</i>'}${s.phone ? ` · ${esc(s.phone)}` : ''}`).join('\n')}`, {
    reply_markup: { inline_keyboard: rows }
  });
}

// ---------------------------------------------------------
// 👩‍🏫 Qarzdorlar ustozlar kesimida (Edutizim: o'quvchining faol guruhlari → guruh ustozi)
// ---------------------------------------------------------
const tName = (t: any) => [t?.firstName, t?.lastName].filter(Boolean).join(' ').trim() || 'Ustoz';
async function debtByTeacher() {
  const studs: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await admin.from('crm_edu_students').select('id,full_name,phone,data').lt('data->balance', 0).range(from, from + 999);
    studs.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const { data: grs } = await admin.from('crm_edu_groups').select('id,name,data');
  const gmap = new Map((grs || []).map((g: any) => [String(g.id), g]));
  const teachers = new Map<string, { id: string; name: string; list: any[] }>();
  const loose: any[] = [];
  for (const s of studs) {
    const bal = Number(s.data?.balance) || 0;
    if (bal >= 0 || !(Number(s.data?.groupsCount) > 0)) continue;
    const st = { id: String(s.id), name: s.full_name, phone: s.phone || '', balance: bal, groups: s.data?.groups || '', active: true, status: '' };
    const act = (s.data?.groupsList || []).filter((g: any) => g?.state === 'active');
    if (!act.length) { loose.push(st); continue; }
    for (const g of act) {
      const gr: any = gmap.get(String(g._id)) || {};
      const tid = String(gr.data?.teacherId || gr.data?.teacher?._id || 'none');
      const t = teachers.get(tid) || teachers.set(tid, { id: tid, name: tid === 'none' ? 'Ustoz biriktirilmagan' : tName(gr.data?.teacher), list: [] }).get(tid)!;
      t.list.push({ ...st, group: String(gr.data?.name || g.name || '') });
    }
  }
  const list = [...teachers.values()].map(t => ({ ...t, total: t.list.reduce((a, x) => a + x.balance, 0) })).sort((a, b) => a.total - b.total);
  return { list, loose, unique: new Set([...list.flatMap(t => t.list.map(x => x.id)), ...loose.map(x => x.id)]).size };
}
// Ustoz foizi — Edutizimdagi ustoz profilidan (percent: { name: "35" | "30%lik" }), 10 daqiqa kesh
let tPctCache: { at: number; map: Record<string, { pct: number | null; label: string }> } | null = null;
async function teacherPercents(ids: string[]) {
  const map = tPctCache && Date.now() - tPctCache.at < 600_000 ? { ...tPctCache.map } : {};
  const need = ids.filter(id => id && id !== 'none' && id !== 'loose' && !(id in map));
  if (need.length) {
    const r = await edu('employeeGet', { ids: need });
    for (const [id, e] of Object.entries<any>(r?.employees || {})) {
      const label = String(e?.percent?.name || '').trim();
      const m = label.match(/\d+(?:[.,]\d+)?/);
      map[id] = { pct: m ? Number(m[0].replace(',', '.')) : null, label };
    }
    tPctCache = { at: Date.now(), map };
  }
  return map;
}
const share = (amount: number, pct: number | null) => pct ? Math.round(amount * pct / 100) : 0;

async function debtTeachersData() {
  const { list, loose, unique } = await debtByTeacher();
  const total = list.reduce((a, t) => a + t.total, 0) + loose.reduce((a, x) => a + x.balance, 0);
  const pcts = list.length ? await teacherPercents(list.map(t => t.id)) : {};
  return { list, loose, unique, total, pcts };
}
async function debtTeachers(chatId: number) {
  await typing(chatId);
  const { list, loose, unique, total, pcts } = await debtTeachersData();
  if (!list.length && !loose.length) return void send(chatId, '✅ Aktiv qarzdorlar yo‘q.', { reply_markup: menu() });
  const lines = list.map((t, i) => { const p = pcts[t.id]?.pct ?? null; return `<b>${i + 1}.</b> ${esc(t.name)} — <b>${t.list.length}</b> ta · ${sum(-t.total)}${p ? `\n    👩‍🏫 ustoz ${p}% → <b>${sum(share(-t.total, p))}</b>` : '\n    👩‍🏫 foiz Edutizimda ko‘rsatilmagan'}`; });
  if (loose.length) lines.push(`• <i>Faol guruhda emas</i> — <b>${loose.length}</b> ta · ${sum(-loose.reduce((a, x) => a + x.balance, 0))}`);
  const rows: any[] = list.slice(0, 40).map(t => [ib(`👩‍🏫 ${t.name.slice(0, 24)} · ${t.list.length} ta`, `dbt:t:${t.id}`)]);
  if (loose.length) rows.push([ib(`👤 Faol guruhda emas · ${loose.length} ta`, 'dbt:t:loose')]);
  rows.push([ib('⬅️ Qarzdorlar', 'dbt:active')]);
  await sendLong(chatId, `👩‍🏫 <b>Qarzdorlar ustozlar bo‘yicha</b>\n${unique} ta aktiv qarzdor · jami <b>${sum(-total)}</b>\n<i>Ikki ustozda o‘qiydigan o‘quvchi ikkalasida ham ko‘rinadi. Ustoz foizi — Edutizimdagi ustoz profilidan; “→” qarz to‘lansa ustozga tegadigan summa.</i>\n\n${lines.join('\n')}`, { reply_markup: { inline_keyboard: rows } });
}
// Bitta ustozning qarzdorlari + Edutizim "To'lanishi kerak" + ustoz foizi (bot va Mini App uchun)
async function debtTeacherData(tid: string) {
  const { list, loose } = await debtByTeacher();
  const t = tid === 'loose' ? { name: 'Faol guruhda emas', list: loose } : list.find(x => x.id === tid);
  if (!t) return null;
  const L = [...t.list].sort((a, b) => a.balance - b.balance);
  const total = L.reduce((a, x) => a + x.balance, 0);
  // Edutizim kartasidagi "To'lanish kerak" (bitta kirishda)
  const mp = await edu('mustPayMany', { ids: L.map(x => x.id) });
  const must: Record<string, any> = mp?.ok ? mp.must || {} : {};
  const mustTotal = L.reduce((a, x) => a + (Number(must[x.id]?.mustPay) || 0), 0);
  const pc = tid === 'loose' ? null : ((await teacherPercents([tid]))[tid] || null);
  return { t, L, total, mp, must, mustTotal, pc, p: pc?.pct ?? null };
}
async function debtTeacher(chatId: number, tid: string, own = false) {
  await typing(chatId);
  const D = await debtTeacherData(tid);
  if (!D && own) return void send(chatId, '✅ Guruhlaringizda qarzdor o‘quvchi yo‘q.', { reply_markup: menu() });
  if (!D) return debtTeachers(chatId);
  const { t, L, total, mp, must, mustTotal, pc, p } = D;
  // To'lov tugmalari uchun (top menejer) — mavjud “find” oqimi
  await setSession(chatId, 'find', { found: L.slice(0, 20) });
  const body = L.map((x, i) => `<b>${i + 1}. ${esc(x.name)}</b> — qarz <b>${sum(-x.balance)}</b>${must[x.id] ? `\n   💳 To‘lanishi kerak: <b>${sum(must[x.id].mustPay)}</b>${p ? ` · ustozga ${sum(share(must[x.id].mustPay, p))}` : ''}` : ''}${x.group ? `\n   👥 ${esc(String(x.group).slice(0, 40))}` : ''}${x.phone ? `\n   📱 <code>${esc(x.phone)}</code>` : ''}`).join('\n');
  const rows: any[] = role() === 'top' ? L.slice(0, 10).map((x, i) => [ib(`💰 ${i + 1}. ${x.name.slice(0, 26)} — to‘lov`, `pay:${i}`)]) : [];
  if (!own) rows.push([ib('⬅️ Ustozlar', 'dbt:t')]);
  const pctLine = tid === 'loose' ? '' : p ? `\n👩‍🏫 Ustoz foizi: <b>${p}%</b>${pc?.label && pc.label !== String(p) ? ` (${esc(pc.label)})` : ''} → qarzdan <b>${sum(share(-total, p))}</b>${mp?.ok ? ` · to‘lanishi kerakdan <b>${sum(share(mustTotal, p))}</b>` : ''}` : '\n👩‍🏫 Ustoz foizi Edutizim profilida ko‘rsatilmagan';
  const text = `${own ? '🔴 <b>Qarzdor o‘quvchilarim</b>\n' : ''}👩‍🏫 <b>${esc(t.name)}</b> — qarzdorlar: <b>${L.length}</b> ta\n🔴 Jami qarz: <b>${sum(-total)}</b>\n💳 To‘lanishi kerak (Edutizim): <b>${mp?.ok ? sum(mustTotal) : '—'}</b>${pctLine}${mp?.ok ? '' : `\n<i>⚠️ Edutizimdan “To‘lanishi kerak” olinmadi: ${esc(mp?.error || 'javob yo‘q')}</i>`}\n\n${body}`;
  await sendLong(chatId, text, rows.length ? { reply_markup: { inline_keyboard: rows } } : { reply_markup: menu() });
}
// 🔴 Ustoz: o'z guruhlaridagi qarzdorlar (Edutizim ustoz profili bo'yicha)
async function myDebtors(chatId: number) {
  const empId = me()?.employee_id;
  if (!empId) return void send(chatId, '⚠️ Profilingiz Edutizimdagi ustozga bog‘lanmagan — top menejerga ayting.', { reply_markup: menu() });
  return debtTeacher(chatId, String(empId), true);
}

// ---------------------------------------------------------
// 📈 Statistika: aktiv o'quvchilar va qarzdorlik
// ---------------------------------------------------------
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const mln = (n: number) => (Math.abs(n) >= 1_000_000 ? (Math.round(n / 100_000) / 10).toString().replace('.', ',') + ' mln so‘m' : sum(n));
// Ma'lumot qismi — bot (stats) va ilova (miniStatsApi) uchun bitta
async function statsData(b: string | null) {
  const [all, lastSync] = await Promise.all([
    allBalances(b),
    admin.from('crm_edu_students').select('synced_at').order('synced_at', { ascending: false }).limit(1).maybeSingle()
  ]);
  const active = all.filter(s => s.active);
  const inactive = all.filter(s => !s.active);
  const aDebt = active.filter(s => s.balance < 0);
  const iDebt = inactive.filter(s => s.balance < 0);
  const aPrepaid = active.filter(s => s.balance > 0);
  const total = (l: any[]) => -l.reduce((x, s) => x + s.balance, 0);
  const aDebtSum = total(aDebt), iDebtSum = total(iDebt);
  const buckets = [
    ['🟢 200 ming gacha', (b: number) => b <= 200_000],
    ['🟡 200–500 ming', (b: number) => b > 200_000 && b <= 500_000],
    ['🟠 500 ming – 1 mln', (b: number) => b > 500_000 && b <= 1_000_000],
    ['🔴 1 mln dan ko‘p', (b: number) => b > 1_000_000]
  ] as const;
  const bk = buckets.map(([label, f]) => { const l = aDebt.filter(s => f(-s.balance)); return { label, n: l.length, sum: total(l) }; });
  // Guruhlar bo'yicha (aktiv qarzdorlar, birinchi guruh nomi)
  const byGroup = new Map<string, { n: number; sum: number }>();
  aDebt.forEach(s => {
    const g = String(s.groups || '').split(',')[0].trim() || '—';
    const v = byGroup.get(g) || { n: 0, sum: 0 };
    v.n++; v.sum += -s.balance; byGroup.set(g, v);
  });
  const groups = [...byGroup.entries()].sort((a, b) => b[1].sum - a[1].sum).slice(0, 7).map(([g, v]) => ({ name: g.slice(0, 60), n: v.n, sum: v.sum }));
  const syncAt = lastSync.data?.synced_at ? new Date(lastSync.data.synced_at).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  return { all: all.length, active: active.length, inactive: inactive.length, aDebtN: aDebt.length, aDebtSum, aPrepaidN: aPrepaid.length, aPrepaidSum: -total(aPrepaid), iDebtN: iDebt.length, iDebtSum, buckets: bk, groups, syncAt };
}
async function stats(chatId: number, branch?: string | null) {
  await typing(chatId);
  const b = branch !== undefined ? branch : await viewBranch();
  const D = await statsData(b);
  const bLines = D.buckets.map(x => `${x.label}: <b>${x.n}</b> ta · ${mln(x.sum)}`).join('\n');
  const topGroups = D.groups.map((g, i) => `${i + 1}. ${esc(g.name.slice(0, 40))} — <b>${g.n}</b> ta · ${mln(g.sum)}`).join('\n');
  await send(chatId,
    `📈 <b>Statistika</b>${await brTitle(b)}\n\n` +
    `👥 Bazada jami: <b>${D.all}</b>\n` +
    `✅ <b>Aktiv o‘quvchilar</b> (Edutizim holati): <b>${D.active}</b>\n` +
    `💤 Guruhda emas (ketgan / lid): <b>${D.inactive}</b>\n\n` +
    `🔴 <b>Aktivlar qarzi</b>\n` +
    `Qarzdor: <b>${D.aDebtN}</b> ta (${pct(D.aDebtN, D.active)}% aktivlarning)\n` +
    `Jami qarz: <b>${mln(D.aDebtSum)}</b> · o‘rtacha: ${sum(D.aDebtN ? D.aDebtSum / D.aDebtN : 0)}\n` +
    `💚 Oldindan to‘lagan: <b>${D.aPrepaidN}</b> ta · ${mln(D.aPrepaidSum)}\n\n` +
    `<b>Qarz miqdori bo‘yicha:</b>\n${bLines}\n\n` +
    (topGroups ? `<b>Eng ko‘p qarzli guruhlar:</b>\n${topGroups}\n\n` : '') +
    `🟤 <b>Ketganlar qarzi</b> (guruhda emas): <b>${D.iDebtN}</b> ta · ${mln(D.iDebtSum)}\n` +
    `💰 <b>Umumiy qarz:</b> ${mln(D.aDebtSum + D.iDebtSum)}\n\n` +
    `<i>🔄 Ma’lumot: ${D.syncAt} holatiga (har soatda yangilanadi)</i>`,
    { reply_markup: { inline_keyboard: [...(await brRow('st', b)), [ib('🔴 Aktiv qarzdorlar ro‘yxati', 'dbt:active')], [ib('📋 Barcha qarzdorlar', 'dbt:all'), ib('🔄 Yangilash', 'st:sync')], ...(role() === 'top' ? [[ib('📩 Qarzdorlarga SMS', 'sms')]] : []), [ib('🏫 Oy boshi → hozir (markaz va ustozlar)', 'trp:m')]] } });
}

// ---------------------------------------------------------
// 🧾 Xarajatlar statistikasi (kategoriya bo'yicha, haftalik / oylik)
// ---------------------------------------------------------
const TZ = 5 * 3600_000; // Asia/Tashkent
const DAY = 86400_000;
const dayStart = (ms: number) => Math.floor((ms + TZ) / DAY) * DAY - TZ;
type Period = 'today' | 'week' | 'pweek' | 'month' | 'pmonth';
const P_LABEL: Record<Period, string> = { today: 'Bugun', week: 'Bu hafta', pweek: 'O‘tgan hafta', month: 'Bu oy', pmonth: 'O‘tgan oy' };
function range(p: Period, now = Date.now()): { from: number; to: number; prev: { from: number; to: number } } {
  const d0 = dayStart(now);
  const dow = (new Date(d0 + TZ).getUTCDay() + 6) % 7; // Dushanba = 0
  const w0 = d0 - dow * DAY;
  const t = new Date(now + TZ);
  const m0 = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - TZ;
  const pm0 = Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1) - TZ;
  const ppm0 = Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 2, 1) - TZ;
  switch (p) {
    case 'today': return { from: d0, to: now, prev: { from: d0 - DAY, to: d0 - 1 } };
    case 'week': return { from: w0, to: now, prev: { from: w0 - 7 * DAY, to: w0 - 1 } };
    case 'pweek': return { from: w0 - 7 * DAY, to: w0 - 1, prev: { from: w0 - 14 * DAY, to: w0 - 7 * DAY - 1 } };
    case 'month': return { from: m0, to: now, prev: { from: pm0, to: m0 - 1 } };
    case 'pmonth': return { from: pm0, to: m0 - 1, prev: { from: ppm0, to: pm0 - 1 } };
  }
}
const dmy = (ms: number) => { const d = new Date(ms + TZ); return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
const bar = (part: number, whole: number) => { const n = whole ? Math.round((part / whole) * 10) : 0; return '▰'.repeat(n) + '▱'.repeat(10 - n); };
const delta = (cur: number, prev: number) => !prev ? '' : cur >= prev ? ` · ▲ ${pct(cur - prev, prev)}%` : ` · ▼ ${pct(prev - cur, prev)}%`;

async function txFor(type: 'payIn' | 'payOut', from: number, to: number, cashboxes: any[], branchId?: string) {
  const res = await Promise.all(cashboxes.map(c => edu('kassaTx', { cashboxId: c.id, type, dateFrom: new Date(from).toISOString(), dateTo: new Date(to).toISOString(), ...(branchId ? { branchId } : {}) })));
  const err = res.find(r => !r.ok);
  if (err) throw new Error(err.error || 'Edutizim xatosi');
  return res.flatMap(r => r.tx || []).filter((t: any) => !t.cancelled && t.type === type);
}

async function expenses(chatId: number, p: Period = 'week') {
  await typing(chatId);
  const meta = await edu('kassaMeta');
  if (!meta.ok) return void send(chatId, `⚠️ Edutizim kassasi: ${esc(meta.error)}`, { reply_markup: menu() });
  const r = range(p);
  let cur: any[], prev: any[], inc: any[];
  try {
    [cur, prev, inc] = await Promise.all([
      txFor('payOut', r.from, r.to, meta.cashboxes || []),
      txFor('payOut', r.prev.from, r.prev.to, meta.cashboxes || []).then(x => x.filter(t => !isMoveOut(t))),
      txFor('payIn', r.from, r.to, meta.cashboxes || [])
    ]);
  } catch (e) { return void send(chatId, `⚠️ Kassa tarixini olib bo‘lmadi: ${esc((e as Error).message)}`, { reply_markup: menu() }); }
  const movesOut = cur.filter(isMoveOut);
  cur = cur.filter(t => !isMoveOut(t));
  const total = cur.reduce((a, t) => a + t.amount, 0);
  const prevTotal = prev.reduce((a, t) => a + t.amount, 0);
  const incTotal = inc.reduce((a, t) => a + t.amount, 0);
  const cats = new Map<string, { sum: number; n: number; prev: number; tx: any[] }>();
  cur.forEach(t => { const c = cats.get(t.category) || { sum: 0, n: 0, prev: 0, tx: [] }; c.sum += t.amount; c.n++; c.tx.push(t); cats.set(t.category, c); });
  prev.forEach(t => { const c = cats.get(t.category); if (c) c.prev += t.amount; });
  const list = [...cats.entries()].sort((a, b) => b[1].sum - a[1].sum);
  const salary = cur.filter(t => t.subtype === 'employee' || /oylik|avans|bonus/i.test(t.category)).reduce((a, t) => a + t.amount, 0);
  const label = `${P_LABEL[p]} (${dmy(r.from)}–${dmy(r.to)})`;
  // Kategoriya tafsiloti uchun sessiyaga (har kategoriyadan 15 ta eng katta amal)
  await setSession(chatId, 'exp', { p, label, cats: list.slice(0, 20).map(([name, c]) => ({ name, sum: c.sum, n: c.n, tx: c.tx.sort((a: any, b: any) => b.amount - a.amount).slice(0, 15).map((t: any) => ({ a: t.amount, d: t.date, c: String(t.comment || '').slice(0, 80), w: t.person || '', m: t.method })) })) });
  const catLines = list.slice(0, 15).map(([name, c], i) =>
    `<b>${i + 1}. ${esc(name)}</b> — ${mln(c.sum)} · ${pct(c.sum, total)}%${c.prev ? delta(c.sum, c.prev) : ''}\n   ${bar(c.sum, total)} ${c.n} ta`).join('\n');
  const biggest = [...cur].sort((a, b) => b.amount - a.amount).slice(0, 5)
    .map(t => `• ${dmy(new Date(t.date).getTime())} · ${esc(t.category)} — <b>${sum(t.amount)}</b>${t.comment ? `\n   <i>${esc(String(t.comment).slice(0, 70))}</i>` : ''}`).join('\n');
  const text = !cur.length ? `🧾 <b>Xarajatlar · ${label}</b>\n\nBu davrda chiqim yo‘q.` :
    `🧾 <b>Xarajatlar · ${label}</b>\n\n` +
    `💸 Jami: <b>${mln(total)}</b> · ${cur.length} ta amal\n` +
    `↔️ Oldingi davr: ${mln(prevTotal)}${delta(total, prevTotal)}\n` +
    `👥 Ish haqi (oylik/avans/bonus): ${mln(salary)} · 🏢 Boshqa: ${mln(total - salary)}\n` +
    `💰 Kirim: ${mln(incTotal)} · 📊 Sof (kirim − chiqim): <b>${mln(incTotal - total)}</b>\n` +
    (movesOut.length ? `🔁 Naqd Inkassa’ga ko‘chirma: ${mln(movesOut.reduce((a, t) => a + t.amount, 0))} · ${movesOut.length} marta <i>(xarajatga qo‘shilmadi)</i>\n` : '') + '\n' +
    `<b>Kategoriyalar:</b>\n${catLines}${list.length > 15 ? `\n… yana ${list.length - 15} ta` : ''}\n\n` +
    `<b>Eng katta 5 xarajat:</b>\n${biggest}`;
  const periods: Period[] = ['today', 'week', 'pweek', 'month', 'pmonth'];
  const rows: any[] = [
    periods.slice(0, 3).map(x => ib((x === p ? '• ' : '') + P_LABEL[x], `ex:${x}`)),
    periods.slice(3).map(x => ib((x === p ? '• ' : '') + P_LABEL[x], `ex:${x}`))
  ];
  const catBtns = list.slice(0, 8).map(([name], i) => ib(`🔎 ${name.slice(0, 26)}`, `exc:${i}`));
  for (let i = 0; i < catBtns.length; i += 2) rows.push(catBtns.slice(i, i + 2));
  await send(chatId, text.slice(0, 4000), { reply_markup: { inline_keyboard: rows } });
}

// =========================================================
// 📞 Kerakli raqamlar — barcha xodimlar ko'radi, top menejer qo'shadi/o'chiradi
// =========================================================
type Contact = { name: string; role: string; phone: string };
const fmtPhone = (p: string) => { const d = String(p).replace(/\D/g, '').slice(-9); return d.length === 9 ? `+998 ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 7)} ${d.slice(7)}` : p; };
async function contacts(): Promise<Contact[]> { return (await getSetting<Contact[]>('eduContacts', [])) || []; }
async function saveContacts(list: Contact[]) { await admin.from('crm_settings').upsert({ key: 'eduContacts', value: list }); }
// 👩‍🏫/🧑‍💼 Edutizimdagi ustoz va xodimlar: telefon, lavozim, tug'ilgan kun (Edutizimdan o'qiladi, 10 daqiqa kesh)
const MONTHS_UZ = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
function bdInfo(bd: string | null, nowMs = Date.now()) {
  if (!bd || !/^\d{4}-\d{2}-\d{2}/.test(bd)) return null;
  const [y, m, d] = bd.slice(0, 10).split('-').map(Number);
  const t = new Date(nowMs + 5 * 3600_000), ty = t.getUTCFullYear(), today = Date.UTC(ty, t.getUTCMonth(), t.getUTCDate());
  let next = Date.UTC(ty, m - 1, d);
  if (next < today) next = Date.UTC(ty + 1, m - 1, d);
  const inDays = Math.round((next - today) / 86400_000), age = new Date(next).getUTCFullYear() - y;
  return { label: `${d} ${MONTHS_UZ[m - 1]}`, inDays, age: y > 1900 ? age : null };
}
const bdText = (b: any) => !b ? '🎂 —' : `🎂 ${b.label}${b.inDays === 0 ? ' — <b>bugun! 🎉</b>' : b.inDays <= 7 ? ` — ${b.inDays} kundan keyin` : ''}${b.age ? ` (${b.age} yosh${b.inDays === 0 ? '' : 'ga to‘ladi'})` : ''}`;
async function staffList(kind: 't' | 's' | 'all') {
  const all = (await employeesList()).filter((e: any) => e.name);
  const list = kind === 'all' ? all : all.filter((e: any) => kind === 't' ? e.isTeacher : !e.isTeacher);
  return list.sort((a: any, b: any) => String(a.name).localeCompare(String(b.name)));
}
async function staffDirectory(chatId: number, data: string) {
  await typing(chatId);
  if (data.startsWith('ph:k:')) {
    const [, , kind, idx] = data.split(':');
    const e: any = (await staffList(kind as any))[Number(idx)];
    if (!e?.phone) return void send(chatId, 'Raqam topilmadi.');
    return void tg(await token(), 'sendContact', { chat_id: chatId, phone_number: fmtPhone(e.phone).replace(/\s/g, ''), first_name: String(e.name).slice(0, 60), last_name: e.role ? `(${String(e.role).slice(0, 40)})` : undefined });
  }
  if (data === 'ph:b') {
    const list = (await staffList('all')).map((e: any) => ({ ...e, b: bdInfo(e.birthdate) })).filter((e: any) => e.b).sort((a: any, b: any) => a.b.inDays - b.b.inDays);
    const none = (await staffList('all')).length - list.length;
    const text = list.length
      ? `🎂 <b>Tug‘ilgan kunlar</b> (eng yaqinidan)\n\n${list.map((e: any) => `${e.b.inDays === 0 ? '🎉' : e.b.inDays <= 7 ? '🔔' : '•'} <b>${esc(e.name)}</b>${e.role ? ` — ${esc(e.role)}` : ''}\n    ${bdText(e.b)}`).join('\n')}${none ? `\n\n<i>${none} kishida tug‘ilgan kun Edutizimda kiritilmagan.</i>` : ''}`
      : '🎂 Edutizimda tug‘ilgan kunlar kiritilmagan.';
    return void send(chatId, text.slice(0, 4000), { reply_markup: { inline_keyboard: [[ib('👩‍🏫 Ustozlar', 'ph:e:t'), ib('🧑‍💼 Xodimlar', 'ph:e:s')], [ib('⬅️ Kerakli raqamlar', 'ph:v')]] } });
  }
  const kind = data.slice(5) === 't' ? 't' : 's';
  const list = await staffList(kind);
  if (!list.length) return void send(chatId, '⚠️ Edutizimdan ro‘yxat olinmadi. Birozdan keyin qayta urinib ko‘ring.');
  const title = kind === 't' ? '👩‍🏫 <b>Ustozlar</b>' : '🧑‍💼 <b>Xodimlar</b>';
  const lines = list.map((e: any, i: number) => `${i + 1}. <b>${esc(e.name)}</b>${e.role && kind === 's' ? ` — ${esc(e.role)}` : ''}${kind === 't' && e.activeGroups ? ` · ${e.activeGroups} guruh, ${e.activeStudents} o‘quvchi` : ''}\n    📱 ${e.phone ? esc(fmtPhone(e.phone)) : '—'} · ${bdText(bdInfo(e.birthdate))}`);
  const btns = list.slice(0, 40).map((e: any, i: number) => ib(`📲 ${String(e.name).slice(0, 22)}`, `ph:k:${kind}:${i}`));
  const rows: any[] = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  rows.push([ib(kind === 't' ? '🧑‍💼 Xodimlar' : '👩‍🏫 Ustozlar', kind === 't' ? 'ph:e:s' : 'ph:e:t'), ib('🎂 Tug‘ilgan kunlar', 'ph:b')]);
  await send(chatId, `${title} · ${list.length} ta <i>(Edutizimdan)</i>\n\n${lines.join('\n\n')}`.slice(0, 4000), { reply_markup: { inline_keyboard: rows } });
}

async function phonesView(chatId: number) {
  const list = await contacts();
  const isTop = role() === 'top';
  const text = list.length
    ? `📞 <b>Kerakli raqamlar</b>\n\n${list.map((c, i) => `${i + 1}. <b>${esc(c.name)}</b>${c.role ? ` — ${esc(c.role)}` : ''}\n    📱 ${esc(fmtPhone(c.phone))}`).join('\n\n')}\n\n<i>Raqamni bosib qo‘ng‘iroq qiling yoki pastdagi tugma orqali kontaktni oling.</i>`
    : `📞 <b>Kerakli raqamlar</b>\n\nHozircha raqam kiritilmagan.${isTop ? ' “➕ Qo‘shish” tugmasini bosing.' : ' Top menejer qo‘shadi.'}`;
  const rows: any[] = [[ib('👩‍🏫 Ustozlar', 'ph:e:t'), ib('🧑‍💼 Xodimlar', 'ph:e:s')], [ib('🎂 Tug‘ilgan kunlar', 'ph:b')]];
  const cbtn = list.slice(0, 20).map((c, i) => ib(`📲 ${c.name.slice(0, 24)}`, `ph:c:${i}`));
  for (let i = 0; i < cbtn.length; i += 2) rows.push(cbtn.slice(i, i + 2));
  if (isTop) rows.push([ib('➕ Qo‘shish', 'ph:add'), ...(list.length ? [ib('🗑 O‘chirish', 'ph:del')] : [])]);
  await send(chatId, text, { reply_markup: { inline_keyboard: rows } });
}
async function phonesCallback(chatId: number, data: string) {
  const list = await contacts();
  if (data.startsWith('ph:c:')) {
    const c = list[Number(data.slice(5))];
    if (!c) return phonesView(chatId);
    return void tg(await token(), 'sendContact', { chat_id: chatId, phone_number: fmtPhone(c.phone).replace(/\s/g, ''), first_name: c.name.slice(0, 60), last_name: c.role ? `(${c.role.slice(0, 40)})` : undefined });
  }
  if (data.startsWith('ph:e:') || data === 'ph:b' || data.startsWith('ph:k:')) return staffDirectory(chatId, data);
  if (data === 'ph:v') return phonesView(chatId);
  if (role() !== 'top') return void send(chatId, '⛔ Raqamlarni faqat top menejer o‘zgartiradi.', { reply_markup: menu() });
  if (data === 'ph:add') {
    await setSession(chatId, 'ph_name', {});
    return void send(chatId, '👤 Ism va lavozimini yozing.\nMasalan: <b>Aziz Karimov — direktor</b>', { reply_markup: CANCEL_KB });
  }
  if (data === 'ph:del') return void send(chatId, '🗑 Qaysi raqamni o‘chiramiz?', { reply_markup: { inline_keyboard: [...list.map((c, i) => [ib(`❌ ${c.name.slice(0, 30)}${c.role ? ' — ' + c.role.slice(0, 20) : ''}`, `ph:d:${i}`)]), [ib('⬅️ Orqaga', 'ph:v')]] } });
  if (data.startsWith('ph:d:')) {
    const i = Number(data.slice(5));
    if (!list[i]) return phonesView(chatId);
    const [gone] = list.splice(i, 1);
    await saveContacts(list);
    await send(chatId, `🗑 O‘chirildi: ${esc(gone.name)}`);
    return phonesView(chatId);
  }
  return phonesView(chatId);
}

// =========================================================
// 📚 Kitob olish — har bir ustoz o'z guruhi faniga qarab (markazdagi qoldiq ko'rinadi), top menejer tasdiqlaydi
// =========================================================
// Fan nomi Edutizim kursidan: "Ingliz tili (IELTS kurslari)" → "Ingliz tili"
const subjectOf = (course: string) => String(course || '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim() || 'Boshqa';
const SUBJ_ICONS: [RegExp, string][] = [[/ingliz/i, '🇬🇧'], [/rus/i, '🇷🇺'], [/nemis/i, '🇩🇪'], [/turk/i, '🇹🇷'], [/matem/i, '📐'], [/kimyo/i, '🧪'], [/biolog/i, '🧬'], [/tarix/i, '🏛'], [/ona tili/i, '📖']];
const subjIcon = (s: string) => SUBJ_ICONS.find(([re]) => re.test(s))?.[1] || '📗';
type BookGroup = { id: string; subject: string; group: string; students: number };
const bookCache = new Map<string, { at: number; v: BookGroup[] }>();
async function bookGroups(empId?: string | null) {
  if (!empId) return [];
  const c = bookCache.get(empId);
  if (c && Date.now() - c.at < 600_000) return c.v;
  const { data } = await admin.from('crm_edu_groups').select('id,name,data').eq('data->>teacherId', empId);
  const v = (data || []).filter((g: any) => (g.data?.state || 'active') === 'active').map((g: any) => {
    const subject = g.data?.course?.name ? subjectOf(g.data.course.name) : '';
    return subject ? { id: String(g.id), subject, group: String(g.data?.name || g.name || '').replace(/\s+/g, ' ').trim(), students: Number(g.data?.students) || 0 } : null;
  }).filter(Boolean) as BookGroup[];
  if (v.length) bookCache.set(empId, { at: Date.now(), v });
  return v;
}
const ORDER_ST: Record<string, string> = { pending: '⏳ Kutilmoqda', approved: '✅ Tasdiqlandi', rejected: '❌ Rad etildi', ready: '📦 Tayyor — olib keting' };
async function bookList(subject: string): Promise<string[]> {
  const [lib, { data: st }] = await Promise.all([getSetting<Record<string, string[]>>('eduBooks', {}), admin.from('crm_edu_book_stock').select('title').eq('subject', subject).order('title')]);
  return [...new Set([...((lib || {})[subject] || []), ...(st || []).map((x: any) => x.title)])];
}
async function stockOf(subject: string, title: string) {
  const { data } = await admin.from('crm_edu_book_stock').select('*').eq('subject', subject).ilike('title', title.replace(/[%_]/g, '')).limit(1);
  return (data || [])[0] || null;
}
const orderLine = (o: any, full = false) => `<b>#${o.id}</b> · ${esc(o.book)} — <b>${o.qty} ta</b>${o.kind && o.kind !== 'new' ? ` · ${o.kind === 'level' ? `📈 ${esc(o.level_from || '')}→${esc(o.level_to || '')}` : '📗 kitob tugadi'}` : ''}\n   ${esc(o.subject)}${o.group_name ? ' · ' + esc(o.group_name) : ''} · ${esc(o.teacher_name)}` +
  (full && (o.students || []).length ? `\n   👥 ${(o.students || []).map((x: any) => esc(x.name)).join(', ')}` : '') +
  (o.note ? `\n   💬 <i>${esc(o.note)}</i>` : '') +
  (o.unit_price && !o.out_tx ? `\n   ${priceLine(o.qty, o.unit_price)}` : '') +
  (o.supplier ? `\n   🏪 @${esc(o.supplier)}` : '') +
  (o.unit_price ? `\n   ${payLine(o)}` : '') +
  `\n   ${ORDER_ST[o.status] || o.status}${o.status === 'approved' && o.accepted_at ? ' · ✅ nashriyot qabul qildi' : ''} · ${dmy(new Date(o.created_at).getTime())}` +
  (o.out_tx ? `\n   💸 Edutizim’dan chiqim: ${sum(o.out_amount)} (${o.qty} × ${sum(o.unit_price)})` : '');

// 📘 Narxli katalog (ustoz tanlaydi → @MarsKitob ga narxi bilan → top menejer tasdiqlasa Edutizim kassasidan chiqim)
// teachers: Edutizim employee_id yoki ism bo'lagi; bo'sh — shu fanning hamma ustozlari. Setting `eduBookCatalog` bilan almashtiriladi.
type CatKit = { name: string; price: number };
type CatItem = { subject: string; title: string; levels: string[]; kits: CatKit[]; teachers?: string[]; supplier?: string };
const LV5 = ['A1', 'A2', 'B1', 'B2', 'C1'];
const BOOK_CATALOG: CatItem[] = [
  { subject: 'nemis', title: 'Netzwerk neu', levels: ['A1', 'A2', 'B1', 'B2'], kits: [{ name: 'Katta · Dars kitobi', price: 25000 }, { name: 'Katta · Mashq kitobi', price: 25000 }, { name: 'Kichik · Dars kitobi', price: 15000 }, { name: 'Kichik · Mashq kitobi', price: 15000 }] },
  { subject: 'turk', title: 'Yedi İklim', levels: LV5, kits: [{ name: 'Dars kitobi', price: 15000 }, { name: 'Mashq kitobi', price: 15000 }], teachers: ['6a5712c322d19974688bf631', 'jasmina'] },
  { subject: 'turk', title: 'Yeni İstanbul', levels: LV5, kits: [{ name: 'Dars + mashq kitobi', price: 25000 }], teachers: ['6887244438c8ebe29c4e899a', 'aziza xidirova'] }
];
async function catalogFor(subject: string, empId?: string | null, name?: string | null, list?: CatItem[]): Promise<CatItem[]> {
  const cat = list || await getCatalog();
  const subj = String(subject || '').toLowerCase(), nm = String(name || '').toLowerCase();
  return (Array.isArray(cat) ? cat : BOOK_CATALOG).filter(c => subj.includes(String(c.subject).toLowerCase()) &&
    (!c.teachers?.length || c.teachers.some(t => (empId && t === String(empId)) || (!/^[0-9a-f]{24}$/.test(t) && nm.includes(t.toLowerCase())))));
}
// Har kitob: dars kitobi va mashq kitobi. Ikkalasi ham bo'lsa — “Dars + mashq” (ikkalasi) varianti avtomatik qo'shiladi
const kitPrefix = (n: string) => String(n).replace(/\s*[·\-–—:]?\s*(dars|mashq)\s*kitob(i)?\s*$/i, '').trim();
const kitPart = (n: string) => /dars\s*kitob/i.test(n) && !/mashq/i.test(n) ? 'dars' : /mashq\s*kitob/i.test(n) && !/dars/i.test(n) ? 'mashq' : '';
function kitOptions(c: CatItem): CatKit[] {
  const out = [...c.kits];
  const pre = [...new Set(c.kits.filter(k => kitPart(k.name)).map(k => kitPrefix(k.name)))];
  for (const p of pre) {
    const d = c.kits.find(k => kitPart(k.name) === 'dars' && kitPrefix(k.name) === p), m = c.kits.find(k => kitPart(k.name) === 'mashq' && kitPrefix(k.name) === p);
    if (d && m) out.push({ name: `${p ? p + ' · ' : ''}Dars + mashq kitobi`, price: d.price + m.price });
  }
  return out;
}
// 💳 To'lov turi: naqd (tasdiqda Edutizimdan chiqim) yoki qarzga (to'lash sanasi bilan; keyin “To'landi” → chiqim)
const ymd = (d: Date) => new Date(d.getTime() + TZ).toISOString().slice(0, 10);
const dmyY = (iso: string) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}.${m}.${y}`; };
function parseDue(t: string): string | null {
  const s0 = String(t).trim();
  let m = s0.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/);
  const today = new Date(Date.now() + TZ);
  if (m) {
    let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : today.getUTCFullYear();
    const d = Number(m[1]), mo = Number(m[2]);
    if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
    let dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCDate() !== d || dt.getUTCMonth() !== mo - 1) return null;
    if (!m[3] && dt.getTime() < Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) dt = new Date(Date.UTC(++y, mo - 1, d));
    return dt.toISOString().slice(0, 10);
  }
  m = s0.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const dz = new Date(s0 + 'T00:00:00Z');
  return dz.getUTCDate() === Number(m[3]) && dz.getUTCMonth() === Number(m[2]) - 1 ? s0 : null;
}
const payLine = (o: { pay_type?: string; due_date?: string | null; out_tx?: string | null }) => o.pay_type === 'debt'
  ? (o.out_tx ? '💳 Qarzga edi — ✅ to‘langan' : `💳 <b>Qarzga</b> · to‘lash muddati: <b>${o.due_date ? dmyY(o.due_date) : '—'}</b>${o.due_date && o.due_date < ymd(new Date()) ? ' ⚠️ muddati o‘tgan' : ''}`)
  : '💵 To‘lov: naqd (tasdiqlanganda)';
const priceLine = (qty: number, unit?: number | null) => unit ? `💰 ${qty} × ${sum(unit)} = <b>${sum(qty * unit)}</b>` : '';
// Kitob yetkazuvchilar (@MarsKitob, @zomaxcom): har biri o'z kitoblari va buyurtmalarini ko'radi; botga /start bossa chat_id saqlanadi
const SUPPLIER_DEFAULT = 'MarsKitob';
const SUPPLIERS_DEFAULT = ['MarsKitob', 'zomaxcom'];
const supKey = (u: unknown) => String(u || '').replace(/^@/, '').trim().toLowerCase();
async function supplierList(): Promise<string[]> {
  const v = await getSetting<string[]>('bookSuppliers', SUPPLIERS_DEFAULT);
  return (Array.isArray(v) && v.length ? v : SUPPLIERS_DEFAULT).map(x => String(x).replace(/^@/, '').trim()).filter(Boolean);
}
async function supplierName(u?: string | null) { const L = await supplierList(); return L.find(x => supKey(x) === supKey(u || SUPPLIER_DEFAULT)) || String(u || L[0] || SUPPLIER_DEFAULT); }
const itemSup = (c: { supplier?: string }) => c.supplier || SUPPLIER_DEFAULT;
const sameSup = (a?: string | null, b?: string | null) => supKey(a || SUPPLIER_DEFAULT) === supKey(b || SUPPLIER_DEFAULT);
async function supplierChats(): Promise<Record<string, number>> {
  const v = { ...((await getSetting<Record<string, number>>('bookSupplierChats', {})) || {}) };
  const old = await getSetting<any>('bookSupplierChat', null);
  if (old?.id && !v[supKey(old.username || SUPPLIER_DEFAULT)]) v[supKey(old.username || SUPPLIER_DEFAULT)] = Number(old.id);
  return v;
}
async function notifySupplier(sup: string | null | undefined, text: string, extra: Record<string, unknown> = {}): Promise<boolean> {
  const id = (await supplierChats())[supKey(sup || SUPPLIER_DEFAULT)];
  if (!id) return false;
  try { await send(id, text, extra); return true; } catch { return false; }
}
// Nashriyot tugmalari: tasdiqlangan → “✅ Qabul qilindi” (hali qabul qilmagan bo'lsa) + “📦 Tayyor”
const supBtns = (o: any) => o.status === 'approved' ? [[...(o.accepted_at ? [] : [ib(`✅ #${o.id} qabul qilindi`, `sup:acc:${o.id}`)]), ib(`📦 #${o.id} tayyor`, `sup:d:${o.id}`)]] : [];
const supplierText = (o: any) => `📚 <b>Registan LC — kitob buyurtmasi #${o.id}</b>\n\n📘 ${esc(o.book)}\n📦 Soni: <b>${o.qty} ta</b>\n${priceLine(o.qty, o.unit_price)}\n${payLine(o)}\n👩‍🏫 Ustoz: ${esc(o.teacher_name)}${o.group_name ? `\n👥 Guruh: ${esc(o.group_name)}` : ''}${o.note ? `\n💬 ${esc(o.note)}` : ''}`;

// =========================================================
// 📄 Ustoz kerakli kitobni PDF qilib yuklaydi → nashriyot profilida ko'rinadi (fayl Telegram'da, bazada file_id)
// =========================================================
const isPdf = (d: any) => !!d && (/pdf/i.test(String(d.mime_type || '')) || /\.pdf$/i.test(String(d.file_name || '')));
const mb = (n: number) => n ? `${(n / 1048576).toFixed(n > 10485760 ? 0 : 1)} MB` : '';
const pdfLine = (x: any, showSup = false) => `<b>#${x.id}</b> · 📄 <b>${esc(x.title)}</b>${x.file_size ? ` · ${mb(Number(x.file_size))}` : ''}\n   👩‍🏫 ${esc(x.teacher_name || '')} · ${dmy(new Date(x.created_at).getTime())}${showSup ? ` · 🏪 ${x.supplier ? '@' + esc(x.supplier) : 'hamma nashriyot'}` : ''}${x.note ? `\n   💬 <i>${esc(x.note)}</i>` : ''}${x.seen_at ? '\n   👁 nashriyot ko‘rdi' : ''}`;
async function pdfStart(chatId: number) {
  await setSession(chatId, 'pdf_file', {});
  await send(chatId, '📄 <b>Kitob PDF yuklash</b>\n\nKerakli kitobning <b>PDF faylini</b> shu yerga yuboring (📎 → Fayl).\nNashriyot uni o‘z profilida ko‘radi va yuklab oladi.', { reply_markup: CANCEL_KB });
  await send(chatId, 'Yoki avval yuklaganlaringiz:', { reply_markup: { inline_keyboard: [[ib('📂 Mening PDF larim', 'pdf:my')]] } });
}
async function pdfAskSupplier(chatId: number, d: any) {
  const L = await supplierList();
  await setSession(chatId, 'pdf_sup', { ...d, sups: L });
  await send(chatId, `📄 <b>${esc(d.title)}</b>\n\n🏪 Qaysi nashriyotga?`, { reply_markup: { inline_keyboard: [...L.map((x, i) => [ib(`🏪 @${x}`, `pdf:s:${i}`)]), [ib('🏪 Hamma nashriyotlarga', 'pdf:s:-1')]] } });
}
async function pdfSave(chatId: number, d: any, from: any) {
  const u = me();
  const { data: x, error } = await admin.from('crm_edu_book_pdfs').insert({
    teacher_tg: from.id, teacher_name: u?.full_name || from.first_name || 'Ustoz', employee_id: u?.employee_id || null,
    title: d.title, note: d.note || null, file_id: d.fileId, file_unique_id: d.fileUid || null, file_name: d.fileName || null, file_size: d.fileSize || null, supplier: d.supplier || null
  }).select('*').single();
  await setSession(chatId, null);
  if (error || !x) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error?.message || '')}`, { reply_markup: menu() });
  const targets = x.supplier ? [x.supplier] : await supplierList();
  const chats = await supplierChats();
  let n = 0;
  for (const sp of targets) {
    const id = chats[supKey(sp)];
    if (!id) continue;
    const r = await tg(await token(), 'sendDocument', { chat_id: id, document: x.file_id, parse_mode: 'HTML', caption: `📄 <b>Ustozdan yangi PDF kitob</b> · #${x.id}\n📘 ${esc(x.title)}\n👩‍🏫 ${esc(x.teacher_name)}${x.note ? `\n💬 ${esc(x.note)}` : ''}`.slice(0, 1000) }).catch(() => null);
    if (r?.ok) n++;
  }
  await send(chatId, `✅ PDF saqlandi: <b>#${x.id}</b> · ${esc(x.title)}\n🏪 ${x.supplier ? '@' + esc(x.supplier) : 'Hamma nashriyotlar'}${n ? ` — ${n} ta nashriyotga yuborildi` : ' — nashriyot botga ulangach, profilida ko‘radi'}.`, { reply_markup: menu() });
}
async function pdfMine(chatId: number, tgId: number) {
  const { data } = await admin.from('crm_edu_book_pdfs').select('*').eq('teacher_tg', tgId).order('created_at', { ascending: false }).limit(20);
  const L = data || [];
  await send(chatId, L.length ? `📂 <b>Mening PDF larim (${L.length})</b>\n\n${L.map(x => pdfLine(x, true)).join('\n\n')}`.slice(0, 4000) : '📂 Hali PDF yuklamagansiz.', { reply_markup: { inline_keyboard: [...L.slice(0, 10).map(x => [ib(`📥 #${x.id} ${x.title}`.slice(0, 60), `pdf:o:${x.id}`)]), [ib('➕ Yangi PDF yuklash', 'pdf:new')]] } });
}
async function pdfSend(chatId: number, x: any) {
  const r = await tg(await token(), 'sendDocument', { chat_id: chatId, document: x.file_id, parse_mode: 'HTML', caption: `📄 <b>${esc(x.title)}</b> · #${x.id}\n👩‍🏫 ${esc(x.teacher_name || '')}${x.note ? `\n💬 ${esc(x.note)}` : ''}`.slice(0, 1000) }).catch(() => null);
  if (!r?.ok) await send(chatId, `⚠️ Fayl yuborilmadi: ${esc(r?.description || '')}`);
  return !!r?.ok;
}
// Nashriyot (yoki top) uchun ro'yxat: sup berilsa — unga yuborilgan va “hamma nashriyot” uchun yuklanganlar
async function pdfListFor(chatId: number, sup: string | null, cbPrefix: string) {
  let q = admin.from('crm_edu_book_pdfs').select('*').order('created_at', { ascending: false }).limit(25);
  if (sup) q = q.or(`supplier.eq.${sup},supplier.is.null`);
  const { data } = await q;
  const L = data || [];
  await send(chatId, L.length ? `📄 <b>Ustozlar PDF kitoblari (${L.length})</b>\n\n${L.map(x => pdfLine(x, !sup)).join('\n\n')}`.slice(0, 4000) : '📄 Hali ustozlar PDF yuklamagan.', { reply_markup: { inline_keyboard: L.slice(0, 15).map(x => [ib(`📥 #${x.id} ${x.title}`.slice(0, 60), `${cbPrefix}${x.id}`)]) } });
}
async function pdfCallback(chatId: number, data: string, s: any, from: any) {
  if (data === 'pdf:new') return pdfStart(chatId);
  if (data === 'pdf:my') return pdfMine(chatId, from.id);
  if (data.startsWith('pdf:o:')) {
    const { data: x } = await admin.from('crm_edu_book_pdfs').select('*').eq('id', Number(data.slice(6))).maybeSingle();
    if (!x || Number(x.teacher_tg) !== Number(from.id)) return void send(chatId, 'Fayl topilmadi.');
    return void pdfSend(chatId, x);
  }
  if (data.startsWith('pdf:s:')) {
    if (s.step !== 'pdf_sup') return pdfStart(chatId);
    const i = Number(data.slice(6));
    const { sups, ...rest } = s.data;
    return pdfSave(chatId, { ...rest, supplier: i < 0 ? null : sups?.[i] || null }, from);
  }
}
// =========================================================
// 🏪 Kitob yetkazuvchi (@MarsKitob) profili: buyurtmalar, “tayyor”, hisob-kitob, kitoblar va narxlar (katalog)
// =========================================================
const B_SUP_ORD = '📚 Buyurtmalar';
const B_SUP_ALL = '🗂 Barcha buyurtmalar';
const B_SUP_SUM = '💰 Hisob-kitob';
const B_SUP_CAT = '📘 Kitoblar va narxlar';
const B_SUP_DEBT = '💳 Qarzlar';
const B_SUP_PDF = '📄 Ustozlar PDF kitoblari';
const MENU_SUPPLIER = persist([[B_SUP_ORD, B_SUP_ALL], [B_SUP_DEBT, B_SUP_SUM], [B_SUP_PDF], [B_SUP_CAT]]);
const CAT_SUBJ = ['Nemis tili', 'Turk tili', 'Ingliz tili', 'Rus tili'];
async function isSupplier(from: any): Promise<string | null> {
  if (!from?.id) return null;
  const L = await supplierList();
  const byName = from.username ? L.find(x => supKey(x) === supKey(from.username)) : null;
  if (byName) return byName;
  const ch = await supplierChats();
  const k = Object.keys(ch).find(k => Number(ch[k]) === Number(from.id));
  return k ? L.find(x => supKey(x) === k) || null : null;
}
async function getCatalog(): Promise<CatItem[]> {
  const c = await getSetting<CatItem[]>('eduBookCatalog', BOOK_CATALOG);
  // nusxa: tahrir paytida standart ro'yxat (BOOK_CATALOG) xotirada o'zgarib qolmasin
  return (JSON.parse(JSON.stringify(Array.isArray(c) ? c : BOOK_CATALOG)) as CatItem[]).map(x => ({ ...x, levels: x.levels || [], kits: x.kits || [] }));
}
async function saveCatalog(cat: CatItem[], change: string, from: any) {
  await admin.from('crm_settings').upsert({ key: 'eduBookCatalog', value: cat });
  const who = from?.username ? '@' + from.username : (from?.first_name || '');
  if (!(await isTopId(from?.id))) await notifyTops(`📘 <b>Kitob katalogi o‘zgardi</b> (${esc(who)})\n${change}`).catch(() => {});
}
async function isTopId(id: any) { return id ? (await topIds()).includes(String(id)) : false; }
const subjLabel = (c: CatItem) => CAT_SUBJ.find(x => x.toLowerCase().includes(String(c.subject).toLowerCase())) || c.subject;
const catLine = (c: CatItem, i: number, showSup = false) => `<b>${i + 1}. ${esc(c.title)}</b> · ${subjIcon(subjLabel(c))} ${esc(subjLabel(c))}${showSup ? ` · 🏪 @${esc(itemSup(c))}` : ''}${c.levels.length ? ` · ${c.levels.join(', ')}` : ''}${c.teachers?.length ? ' · <i>faqat ayrim ustozlar</i>' : ''}\n${c.kits.map(k => `   • ${esc(k.name)} — <b>${sum(k.price)}</b>`).join('\n') || '   <i>komplekt yo‘q</i>'}`;
async function catalogView(chatId: number, sup?: string | null) {
  const all = (await getCatalog()).map((c, i) => ({ c, i }));
  const mine = sup ? all.filter(x => sameSup(itemSup(x.c), sup)) : all;
  await send(chatId, `📘 <b>Kitoblar va narxlar</b>${sup ? ` · 🏪 @${esc(sup)}` : ''}\nUstozlar buyurtmada shu ro‘yxatdan tanlaydi.\n\n${mine.map(x => catLine(x.c, x.i, !sup)).join('\n\n') || '<i>Hali kitob yo‘q — “➕ Yangi kitob” bosing.</i>'}`.slice(0, 4000), {
    reply_markup: { inline_keyboard: [...mine.slice(0, 30).map(x => [ib(`✏️ ${x.i + 1}. ${x.c.title}`.slice(0, 60), `sup:e:${x.i}`)]), [ib('➕ Yangi kitob', 'sup:new')]] }
  });
}
async function catalogEntry(chatId: number, i: number, sup?: string | null) {
  const c = (await getCatalog())[i];
  if (!c || (sup && !sameSup(itemSup(c), sup))) return catalogView(chatId, sup);
  await send(chatId, `📘 ${catLine(c, i, !sup)}`, { reply_markup: { inline_keyboard: [
    ...c.kits.map((k, j) => [ib(`💲 ${k.name}: narxni o‘zgartirish`.slice(0, 60), `sup:p:${i}:${j}`), ib('🗑', `sup:kd:${i}:${j}`)]),
    [ib('➕ Komplekt qo‘shish', `sup:ka:${i}`), ib('🔤 Darajalar', `sup:lv:${i}`)],
    [ib('🗑 Kitobni o‘chirish', `sup:del:${i}`), ib('⬅️ Ro‘yxat', 'sup:cat')]] } });
}
// "Katta komplekt 50000" / "Komplekt - 25 000" / "kichik 30k"
function parseKits(text: string): CatKit[] {
  return String(text).split(/\n|;/).map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(.*?)[\s:—–-]*([\d\s.,]+\s*(k|ming|000)?)\s*(so.?m|сум)?\s*$/i);
    if (!m) return null;
    const price = parseAmount(m[2]);
    const name = m[1].replace(/[\s:—–-]+$/, '').trim() || 'Komplekt';
    return price && price >= 1000 ? { name: name.slice(0, 40), price } : null;
  }).filter(Boolean) as CatKit[];
}
const parseLevels = (t: string) => /^[-–—0]$|^yo.?q$/i.test(t.trim()) ? [] : [...new Set(t.split(/[,;\s]+/).map(x => x.trim().toUpperCase()).filter(x => x && x.length <= 12))].slice(0, 12);

async function catalogCallback(chatId: number, data: string, s: any, from: any, sup?: string | null) {
  const p = data.split(':');
  const cat = await getCatalog();
  const i = Number(p[2]), j = Number(p[3]);
  const subjKb = { inline_keyboard: [...CAT_SUBJ.map((x, k) => [ib(`${subjIcon(x)} ${x}`, `sup:ns:${k}`)]), [ib('✍️ Boshqa fan (yozaman)', 'sup:ns:-1')]] };
  if (data === 'sup:cat') return catalogView(chatId, sup);
  if (p[1] === 'e') return catalogEntry(chatId, i, sup);
  if (p[1] === 'new') {
    if (sup) { await setSession(chatId, 'sp_new', { supplier: sup }); return void send(chatId, '➕ <b>Yangi kitob</b>\nQaysi fan uchun?', { reply_markup: subjKb }); }
    const L = await supplierList();
    await setSession(chatId, 'sp_new', { sups: L });
    return void send(chatId, '➕ <b>Yangi kitob</b>\nQaysi yetkazuvchi kitobi?', { reply_markup: { inline_keyboard: L.map((x, k) => [ib(`🏪 @${x}`, `sup:nw:${k}`)]) } });
  }
  if (p[1] === 'nw') {
    const x = s?.data?.sups?.[i];
    if (!x) return catalogView(chatId, sup);
    await setSession(chatId, 'sp_new', { supplier: x });
    return void send(chatId, `➕ <b>Yangi kitob</b> · 🏪 @${esc(x)}\nQaysi fan uchun?`, { reply_markup: subjKb });
  }
  if (p[1] === 'ns') {
    const supplier = sup || s?.data?.supplier || SUPPLIER_DEFAULT;
    if (i < 0) { await setSession(chatId, 'sp_subj', { supplier }); return void send(chatId, '✍️ Fan nomini yozing (masalan: Arab tili):', { reply_markup: CANCEL_KB }); }
    await setSession(chatId, 'sp_title', { subject: CAT_SUBJ[i], supplier });
    return void send(chatId, `${subjIcon(CAT_SUBJ[i])} ${CAT_SUBJ[i]}\n\n📘 Kitob nomini yozing (masalan: Netzwerk neu):`, { reply_markup: CANCEL_KB });
  }
  const c = cat[i];
  if (!c || (sup && !sameSup(itemSup(c), sup))) return catalogView(chatId, sup);
  if (p[1] === 'p') { await setSession(chatId, 'sp_price', { i, j }); return void send(chatId, `💲 <b>${esc(c.title)} · ${esc(c.kits[j]?.name || '')}</b>\nHozir: ${sum(c.kits[j]?.price || 0)}\n\nYangi narxni yozing (so‘m):`, { reply_markup: CANCEL_KB }); }
  if (p[1] === 'ka') { await setSession(chatId, 'sp_addkit', { i }); return void send(chatId, `➕ <b>${esc(c.title)}</b> — kitob nomi va narxi:\n<i>Mashq kitobi 15000</i>\n(bir nechta bo‘lsa — har biri yangi qatorda)`, { reply_markup: CANCEL_KB }); }
  if (p[1] === 'lv') { await setSession(chatId, 'sp_lv', { i }); return void send(chatId, `🔤 <b>${esc(c.title)}</b> darajalari: ${c.levels.join(', ') || '—'}\n\nYangi darajalarni yozing: <i>A1, A2, B1, B2</i>\nDarajasiz bo‘lsa: <b>-</b>`, { reply_markup: CANCEL_KB }); }
  if (p[1] === 'kd') {
    if (c.kits.length <= 1) return void send(chatId, '⚠️ Kamida bitta komplekt qolishi kerak. Kitobni butunlay o‘chirish uchun “🗑 Kitobni o‘chirish”.');
    const k = c.kits.splice(j, 1)[0];
    await saveCatalog(cat, `🗑 ${esc(c.title)} · ${esc(k?.name || '')}`, from);
    return catalogEntry(chatId, i, sup);
  }
  if (p[1] === 'del') return void send(chatId, `🗑 <b>${esc(c.title)}</b> katalogdan o‘chirilsinmi?`, { reply_markup: { inline_keyboard: [[ib('✅ Ha, o‘chirish', `sup:dely:${i}`), ib('❌ Yo‘q', `sup:e:${i}`)]] } });
  if (p[1] === 'dely') { cat.splice(i, 1); await saveCatalog(cat, `🗑 Kitob o‘chirildi: ${esc(c.title)} (@${esc(itemSup(c))})`, from); return catalogView(chatId, sup); }
}
// Katalog matn qadamlari (yetkazuvchi va top menejer); qayta ishlansa true
async function catalogStep(chatId: number, s: any, text: string, from: any, sup?: string | null): Promise<boolean> {
  if (!String(s.step || '').startsWith('sp_')) return false;
  const cat = await getCatalog();
  const d = s.data || {};
  const back = (m: string) => send(chatId, m, { reply_markup: menu() });
  switch (s.step) {
    case 'sp_subj':
      if (text.length < 2) { await send(chatId, 'Fan nomini yozing.'); return true; }
      await setSession(chatId, 'sp_title', { ...d, subject: text.slice(0, 40) });
      await send(chatId, '📘 Kitob nomini yozing:', { reply_markup: CANCEL_KB });
      return true;
    case 'sp_title':
      if (text.length < 2) { await send(chatId, 'Kitob nomini yozing.'); return true; }
      await setSession(chatId, 'sp_levels', { ...d, title: text.replace(/\s+/g, ' ').slice(0, 60) });
      await send(chatId, '🔤 Darajalarni yozing: <i>A1, A2, B1, B2</i>\nDarajasiz bo‘lsa: <b>-</b>', { reply_markup: CANCEL_KB });
      return true;
    case 'sp_levels':
      await setSession(chatId, 'sp_kits', { ...d, levels: parseLevels(text) });
      await send(chatId, '💲 Dars kitobi va mashq kitobi narxlari (har biri yangi qatorda):\n<i>Dars kitobi 15000\nMashq kitobi 15000</i>\n\nKatta/kichik bo‘lsa:\n<i>Katta · Dars kitobi 25000\nKatta · Mashq kitobi 25000\nKichik · Dars kitobi 15000\nKichik · Mashq kitobi 15000</i>\n\n“Dars + mashq” (ikkalasi) varianti ustozga avtomatik chiqadi.', { reply_markup: CANCEL_KB });
      return true;
    case 'sp_kits': {
      const kits = parseKits(text);
      if (!kits.length) { await send(chatId, '⚠️ Narx topilmadi. Masalan: <i>Dars kitobi 15000</i>'); return true; }
      const subj = String(d.subject || '').toLowerCase().replace(/\s*tili\s*$/, '').trim() || String(d.subject || '').toLowerCase();
      const item: CatItem = { subject: subj, title: d.title, levels: d.levels || [], kits, supplier: sup || d.supplier || SUPPLIER_DEFAULT };
      cat.push(item);
      await setSession(chatId, null);
      await saveCatalog(cat, `➕ ${catLine(item, cat.length - 1, true)}`, from);
      await back(`✅ Qo‘shildi:\n\n${catLine(item, cat.length - 1, !sup)}`);
      await catalogView(chatId, sup);
      return true;
    }
    case 'sp_price': {
      const c0 = cat[d.i], c = c0 && (!sup || sameSup(itemSup(c0), sup)) ? c0 : undefined, k = c?.kits[d.j];
      const price = parseAmount(text);
      if (!c || !k) { await setSession(chatId, null); await back('Kitob topilmadi.'); return true; }
      if (!price || price < 1000) { await send(chatId, 'Narxni so‘mda yozing, masalan: 45000 yoki 45k'); return true; }
      const old = k.price; k.price = price;
      await setSession(chatId, null);
      await saveCatalog(cat, `💲 ${esc(c.title)} · ${esc(k.name)}: ${sum(old)} → <b>${sum(price)}</b>`, from);
      await back(`✅ ${esc(c.title)} · ${esc(k.name)} — <b>${sum(price)}</b>`);
      await catalogEntry(chatId, d.i, sup);
      return true;
    }
    case 'sp_addkit': {
      const c = cat[d.i] && (!sup || sameSup(itemSup(cat[d.i]), sup)) ? cat[d.i] : undefined;
      const kits = parseKits(text);
      if (!c) { await setSession(chatId, null); await back('Kitob topilmadi.'); return true; }
      if (!kits.length) { await send(chatId, '⚠️ Masalan: <i>Kichik komplekt 30000</i>'); return true; }
      c.kits.push(...kits);
      await setSession(chatId, null);
      await saveCatalog(cat, `➕ ${esc(c.title)}: ${kits.map(k => `${esc(k.name)} ${sum(k.price)}`).join(', ')}`, from);
      await back('✅ Qo‘shildi.');
      await catalogEntry(chatId, d.i, sup);
      return true;
    }
    case 'sp_lv': {
      const c = cat[d.i] && (!sup || sameSup(itemSup(cat[d.i]), sup)) ? cat[d.i] : undefined;
      if (!c) { await setSession(chatId, null); await back('Kitob topilmadi.'); return true; }
      c.levels = parseLevels(text);
      await setSession(chatId, null);
      await saveCatalog(cat, `🔤 ${esc(c.title)}: ${c.levels.join(', ') || 'darajasiz'}`, from);
      await back('✅ Saqlandi.');
      await catalogEntry(chatId, d.i, sup);
      return true;
    }
  }
  return false;
}
const supFilter = (q: any, sup: string) => supKey(sup) === supKey(SUPPLIER_DEFAULT) ? q.or(`supplier.eq.${sup},supplier.is.null`) : q.eq('supplier', sup);
async function supplierOrders(chatId: number, sup: string, all = false) {
  let q = supFilter(admin.from('crm_edu_book_orders').select('*').not('unit_price', 'is', null), sup).order('created_at', { ascending: false }).limit(25);
  if (!all) q = q.in('status', ['pending', 'approved']);
  const { data } = await q;
  const list: any[] = data || [];
  const line = (o: any) => `<b>#${o.id}</b> · ${esc(o.book)} — <b>${o.qty} ta</b>\n   ${priceLine(o.qty, o.unit_price)}\n   👩‍🏫 ${esc(o.teacher_name)}${o.group_name ? ' · ' + esc(o.group_name) : ''}${o.note ? `\n   💬 <i>${esc(o.note)}</i>` : ''}\n   ${o.status === 'pending' ? '⏳ Top menejer tasdig‘i kutilmoqda' : o.status === 'approved' ? (o.accepted_at ? `✅ Qabul qilingan (${dmy(new Date(o.accepted_at).getTime())}) — tayyorlanmoqda` : '🆕 Tasdiqlandi — qabul qiling') : ORDER_ST[o.status] || o.status} · ${dmy(new Date(o.created_at).getTime())}`;
  const rows: any[] = list.filter(o => o.status === 'approved').slice(0, 15).flatMap(supBtns);
  rows.push([ib(all ? '⏳ Faollari' : '🗂 Hammasi', all ? 'sup:list' : 'sup:all')]);
  await send(chatId, list.length ? `📚 <b>${all ? 'Barcha buyurtmalar' : 'Faol buyurtmalar'}</b>\n\n${list.map(line).join('\n\n')}`.slice(0, 4000) : '📚 Faol buyurtma yo‘q.', { reply_markup: { inline_keyboard: rows } });
}
async function supplierSummary(chatId: number, sup: string) {
  const now = new Date(Date.now() + 5 * 3600_000);
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 5 * 3600_000).toISOString();
  const { data } = await supFilter(admin.from('crm_edu_book_orders').select('*').not('unit_price', 'is', null), sup).gte('created_at', from).neq('status', 'rejected');
  const L: any[] = data || [];
  const tot = (f: (o: any) => boolean) => L.filter(f).reduce((a, o) => a + o.qty * o.unit_price, 0);
  const cnt = (f: (o: any) => boolean) => L.filter(f).reduce((a, o) => a + o.qty, 0);
  const byBook = new Map<string, { n: number; s: number }>();
  L.filter(o => o.status !== 'pending').forEach(o => { const b = byBook.get(o.book) || { n: 0, s: 0 }; b.n += o.qty; b.s += o.qty * o.unit_price; byBook.set(o.book, b); });
  await send(chatId, `💰 <b>Hisob-kitob · shu oy</b>\n\n✅ Tasdiqlangan: <b>${cnt(o => o.status === 'approved')} ta</b> · ${sum(tot(o => o.status === 'approved'))}\n📦 Tayyor/berilgan: <b>${cnt(o => o.status === 'ready')} ta</b> · ${sum(tot(o => o.status === 'ready'))}\n⏳ Tasdiq kutilmoqda: ${cnt(o => o.status === 'pending')} ta · ${sum(tot(o => o.status === 'pending'))}\n💸 Edutizim kassasidan chiqim qilingan: <b>${sum(L.filter(o => o.out_tx).reduce((a, o) => a + (Number(o.out_amount) || 0), 0))}</b>\n💳 Qarzga (to‘lanmagan): <b>${sum(L.filter(o => o.pay_type === 'debt' && !o.out_tx && o.status !== 'pending').reduce((a, o) => a + o.qty * o.unit_price, 0))}</b>${byBook.size ? `\n\n<b>Kitoblar bo‘yicha:</b>\n${[...byBook.entries()].map(([b, x]) => `• ${esc(b)} — ${x.n} ta · ${sum(x.s)}`).join('\n')}` : ''}`, { reply_markup: menu() });
}
async function supplierAccept(chatId: number, id: number, sup: string) {
  const { data: cur } = await admin.from('crm_edu_book_orders').select('*').eq('id', id).maybeSingle();
  if (!cur || !cur.unit_price || !sameSup(cur.supplier, sup)) return void send(chatId, '⛔ Bu buyurtma sizga tegishli emas.');
  if (cur.status === 'pending') return void send(chatId, `⏳ #${id} hali top menejer tomonidan tasdiqlanmagan — tasdiqlangach qabul qilasiz.`);
  if (cur.status !== 'approved') return void send(chatId, `ℹ️ #${id}: ${ORDER_ST[cur.status] || cur.status}.`);
  if (cur.accepted_at) return void send(chatId, `ℹ️ #${id} allaqachon qabul qilingan.`, { reply_markup: { inline_keyboard: supBtns(cur) } });
  const { data: o } = await admin.from('crm_edu_book_orders').update({ accepted_at: new Date().toISOString() }).eq('id', id).eq('status', 'approved').is('accepted_at', null).select('*').maybeSingle();
  if (!o) return void send(chatId, `ℹ️ #${id} allaqachon qabul qilingan.`);
  await send(chatId, `✅ #${o.id} qabul qilindi: ${esc(o.book)} — ${o.qty} ta.\nTayyor bo‘lganda “📦 Tayyor” ni bosing.`, { reply_markup: { inline_keyboard: supBtns(o) } });
  await send(o.teacher_tg, `✅ @${esc(sup)} kitob buyurtmangizni <b>#${o.id}</b> qabul qildi — tayyorlanmoqda.\n📘 ${esc(o.book)} — ${o.qty} ta`).catch(() => {});
  await notifyTops(`✅ <b>@${esc(sup)}: buyurtma #${o.id} qabul qilindi</b>\n📘 ${esc(o.book)} — ${o.qty} ta · ${esc(o.teacher_name)}`).catch(() => {});
}
async function supplierReady(chatId: number, id: number, sup?: string | null) {
  const { data: cur } = await admin.from('crm_edu_book_orders').select('supplier').eq('id', id).maybeSingle();
  if (sup && cur && !sameSup(cur.supplier, sup)) return void send(chatId, '⛔ Bu buyurtma sizga tegishli emas.');
  const { data: o } = await admin.from('crm_edu_book_orders').update({ status: 'ready', decided_at: new Date().toISOString() }).eq('id', id).eq('status', 'approved').not('unit_price', 'is', null).select('*').maybeSingle();
  if (!o) return void send(chatId, `ℹ️ #${id} — tasdiqlanmagan yoki allaqachon tayyor.`);
  await send(chatId, `📦 #${o.id} tayyor deb belgilandi. Ustoz va top menejerga xabar berildi.`);
  await send(o.teacher_tg, `📦 Kitob buyurtmangiz <b>#${o.id}</b> tayyor — olib ketishingiz mumkin.\n📘 ${esc(o.book)} — ${o.qty} ta`).catch(() => {});
  await notifyTops(`📦 <b>@${esc(await supplierName(o.supplier))}: buyurtma #${o.id} tayyor</b>\n📘 ${esc(o.book)} — ${o.qty} ta · ${esc(o.teacher_name)}`).catch(() => {});
}
// 💳 Nashriyot qarzlari: qarzga olingan (tasdiqlangan, hali to'lanmagan) buyurtmalar
async function bookDebts(sup?: string | null) {
  let q = admin.from('crm_edu_book_orders').select('*').eq('pay_type', 'debt').is('out_tx', null).in('status', ['approved', 'ready']).order('due_date', { ascending: true }).limit(100);
  if (sup) q = supFilter(q, sup);
  const { data } = await q;
  return (data || []) as any[];
}
async function bookDebtsView(chatId: number, sup?: string | null, asSupplier = false) {
  const L = await bookDebts(sup);
  const today = ymd(new Date());
  const tot = L.reduce((a, o) => a + o.qty * o.unit_price, 0);
  const over = L.filter(o => o.due_date && o.due_date < today);
  const { data: paid } = await (sup ? supFilter(admin.from('crm_edu_book_orders').select('out_amount'), sup) : admin.from('crm_edu_book_orders').select('out_amount')).eq('pay_type', 'debt').not('out_tx', 'is', null).gte('paid_at', monthStartIso(0));
  const paidSum = (paid || []).reduce((a: number, o: any) => a + (Number(o.out_amount) || 0), 0);
  const line = (o: any) => `<b>#${o.id}</b> · ${esc(o.book)} — ${o.qty} ta · <b>${sum(o.qty * o.unit_price)}</b>${sup ? '' : ` · 🏪 @${esc(o.supplier || SUPPLIER_DEFAULT)}`}\n   📅 ${o.due_date ? dmyY(o.due_date) : '—'}${o.due_date && o.due_date < today ? ' ⚠️ <b>muddati o‘tgan</b>' : o.due_date === today ? ' ⏰ bugun' : ''} · 👩‍🏫 ${esc(o.teacher_name)}`;
  const rows: any[] = asSupplier ? [] : L.slice(0, 20).map(o => [ib(`✅ #${o.id} to‘landi — ${sum(o.qty * o.unit_price)}`.slice(0, 60), `bkd:p:${o.id}`)]);
  await sendLong(chatId, `💳 <b>Qarzlar${sup ? ` · @${esc(sup)}` : ' · barcha nashriyotlar'}</b>\n\n💰 Jami qarz: <b>${sum(tot)}</b> (${L.length} ta buyurtma)${over.length ? `\n⚠️ Muddati o‘tgan: <b>${over.length}</b> ta · ${sum(over.reduce((a, o) => a + o.qty * o.unit_price, 0))}` : ''}\n✅ Shu oy to‘langan: ${sum(paidSum)}\n\n${L.map(line).join('\n\n') || '<i>Qarz yo‘q</i>'}${asSupplier ? '' : '\n\n<i>“✅ To‘landi” — Edutizim kassasidan “Kitob” chiqimi qilinadi va nashriyotga xabar boradi.</i>'}`, rows.length ? { reply_markup: { inline_keyboard: rows } } : {});
}
// Muddati kelgan/o'tgan qarzlar — top menejerga kuniga bir marta (09:00 dan keyin)
async function bookDebtRemind(force = false) {
  const now = new Date(Date.now() + TZ);
  const day = now.toISOString().slice(0, 10);
  if (!force && (now.getUTCHours() < 9 || (await getSetting<string>('bookDebtRemindDay', '')) === day)) return { skipped: true };
  await admin.from('crm_settings').upsert({ key: 'bookDebtRemindDay', value: day });
  const tomorrow = ymd(new Date(Date.now() + DAY));
  const L = (await bookDebts()).filter(o => o.due_date && o.due_date <= tomorrow);
  if (!L.length) return { due: 0 };
  const txt = L.map(o => `• <b>#${o.id}</b> @${esc(o.supplier || SUPPLIER_DEFAULT)} · ${esc(o.book)} × ${o.qty} — <b>${sum(o.qty * o.unit_price)}</b> · ${o.due_date < day ? `⚠️ muddati o‘tgan (${dmyY(o.due_date)})` : o.due_date === day ? '⏰ bugun' : '📅 ertaga'}`).join('\n');
  await notifyTops(`💳 <b>Kitob qarzlari — to‘lash vaqti</b>\n\n${txt}\n\nJami: <b>${sum(L.reduce((a, o) => a + o.qty * o.unit_price, 0))}</b>`, { reply_markup: { inline_keyboard: [...L.slice(0, 10).map(o => [ib(`✅ #${o.id} to‘landi`, `bkd:p:${o.id}`)]), [ib('💳 Barcha qarzlar', 'bkd:all')]] } });
  return { due: L.length };
}
async function bookDebtCallback(chatId: number, data: string) {
  if (data === 'bkd:all') return bookDebtsView(chatId);
  if (data.startsWith('bkd:p:')) {
    const id = Number(data.slice(6));
    const { data: o } = await admin.from('crm_edu_book_orders').select('*').eq('id', id).maybeSingle();
    if (!o) return void send(chatId, 'Buyurtma topilmadi.');
    if (o.out_tx) return void send(chatId, `ℹ️ #${id} allaqachon to‘langan.`);
    return bookPayoutConfirm(chatId, id, o.unit_price);
  }
}
// 🏪 Nashriyotlar (top menejer): ro'yxat, ulanganmi, kitoblari, buyurtmalari, hisob, qo'shish/o'chirish
async function pubStats() {
  const now = new Date(Date.now() + 5 * 3600_000);
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 5 * 3600_000).toISOString();
  const [L, chats, cat, { data: ords }] = await Promise.all([supplierList(), supplierChats(), getCatalog(),
    admin.from('crm_edu_book_orders').select('supplier,qty,unit_price,status,created_at').not('unit_price', 'is', null).neq('status', 'rejected').gte('created_at', from)]);
  const debts = await bookDebts();
  return L.map(name => {
    const os = (ords || []).filter((o: any) => sameSup(o.supplier, name));
    return { name, chat: chats[supKey(name)] || null, books: cat.filter(c => sameSup(itemSup(c), name)).length,
      orders: os.length, pending: os.filter((o: any) => o.status === 'pending').length, approved: os.filter((o: any) => o.status === 'approved').length,
      qty: os.reduce((a: number, o: any) => a + o.qty, 0), total: os.reduce((a: number, o: any) => a + o.qty * o.unit_price, 0),
      debt: debts.filter(o => sameSup(o.supplier, name)).reduce((a, o) => a + o.qty * o.unit_price, 0) };
  });
}
async function pubsView(chatId: number) {
  const st = await pubStats();
  const lines = st.map((p, i) => `<b>${i + 1}. @${esc(p.name)}</b> · ${p.chat ? '✅ botga ulangan' : '⚠️ /start bosmagan'}\n   📘 ${p.books} ta kitob · 📚 shu oy ${p.orders} ta buyurtma (${p.qty} dona) · <b>${sum(p.total)}</b>${p.pending ? `\n   ⏳ ${p.pending} ta tasdiq kutilmoqda` : ''}${p.approved ? ` · 📦 ${p.approved} ta tayyorlanmoqda` : ''}${p.debt ? `\n   💳 qarz: <b>${sum(p.debt)}</b>` : ''}`);
  await send(chatId, `🏪 <b>Nashriyotlar</b>\nUstoz buyurtmada nashriyotni tanlaydi va uning qo‘shgan kitoblaridan oladi.\n\n${lines.join('\n\n') || '<i>Nashriyot yo‘q</i>'}`, {
    reply_markup: { inline_keyboard: [...st.map((p, i) => [ib(`🏪 @${p.name}`, `pub:v:${i}`)]), [ib('💳 Barcha qarzlar', 'bkd:all'), ib('📄 Ustozlar PDF', 'pdfa:list')], [ib('➕ Nashriyot qo‘shish', 'pub:add')]] }
  });
}
async function pubCallback(chatId: number, data: string, s: any) {
  const p = data.split(':');
  const L = await supplierList();
  if (data === 'pub:list') return pubsView(chatId);
  if (data === 'pub:add') { await setSession(chatId, 'pub_add', {}); return void send(chatId, '➕ Nashriyotning Telegram username’ini yozing (masalan: <b>@zomaxcom</b>):', { reply_markup: CANCEL_KB }); }
  const name = L[Number(p[2])];
  if (!name) return pubsView(chatId);
  const i = Number(p[2]);
  if (p[1] === 'v') {
    const st = (await pubStats()).find(x => x.name === name)!;
    return void send(chatId, `🏪 <b>@${esc(name)}</b>\n${st.chat ? '✅ Botga ulangan — buyurtmalar unga avtomatik boradi' : `⚠️ Hali botga /start bosmagan — buyurtmalar unga yetmaydi.\nUnga bot havolasini yuboring.`}\n\n📘 Kitoblari: <b>${st.books}</b> ta\n📚 Shu oy: <b>${st.orders}</b> ta buyurtma · ${st.qty} dona · <b>${sum(st.total)}</b>\n⏳ Tasdiq kutilmoqda: ${st.pending} · 📦 Tayyorlanmoqda: ${st.approved}\n💳 Qarz: <b>${sum(st.debt)}</b>`, {
      reply_markup: { inline_keyboard: [
        [ib('📘 Kitoblari va narxlari', `pub:c:${i}`), ib('📚 Buyurtmalari', `pub:o:${i}`)],
        [ib('💳 Qarzlari', `pub:d:${i}`), ib('💰 Hisob-kitob (shu oy)', `pub:s:${i}`)],
        [{ text: `💬 @${name}`, url: `https://t.me/${name}` }],
        [ib('🗑 Nashriyotni o‘chirish', `pub:del:${i}`), ib('⬅️ Nashriyotlar', 'pub:list')]] } });
  }
  if (p[1] === 'c') return catalogView(chatId, name);
  if (p[1] === 'o') return supplierOrders(chatId, name, true);
  if (p[1] === 's') return supplierSummary(chatId, name);
  if (p[1] === 'd') return bookDebtsView(chatId, name);
  if (p[1] === 'del') {
    const books = (await getCatalog()).filter(c => sameSup(itemSup(c), name)).length;
    return void send(chatId, `🗑 <b>@${esc(name)}</b> nashriyotlar ro‘yxatidan o‘chirilsinmi?${books ? `\n⚠️ Uning ${books} ta kitobi ustozlarga ko‘rinmay qoladi (katalogda saqlanadi, qayta qo‘shsangiz tiklanadi).` : ''}`, { reply_markup: { inline_keyboard: [[ib('✅ Ha, o‘chirish', `pub:dely:${i}`), ib('❌ Yo‘q', `pub:v:${i}`)]] } });
  }
  if (p[1] === 'dely') {
    await admin.from('crm_settings').upsert({ key: 'bookSuppliers', value: L.filter(x => x !== name) });
    await send(chatId, `🗑 @${esc(name)} o‘chirildi.`);
    return pubsView(chatId);
  }
}
async function supplierUpdate(update: any, sup: string) {
  const from = update.message?.from || update.callback_query?.from;
  const chatId = Number(update.message?.chat?.id ?? update.callback_query?.message?.chat?.id ?? from.id);
  const chats = await supplierChats();
  if (Number(chats[supKey(sup)]) !== Number(from.id)) await admin.from('crm_settings').upsert({ key: 'bookSupplierChats', value: { ...chats, [supKey(sup)]: Number(from.id) } });
  if (update.callback_query) {
    const q = update.callback_query, data = String(q.data || '');
    tg(await token(), 'answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
    if (data === 'sup:list') return supplierOrders(chatId, sup);
    if (data === 'sup:all') return supplierOrders(chatId, sup, true);
    if (data.startsWith('sup:pdf:')) {
      const { data: x } = await admin.from('crm_edu_book_pdfs').select('*').eq('id', Number(data.slice(8))).maybeSingle();
      if (!x || (x.supplier && !sameSup(x.supplier, sup))) return void send(chatId, '⛔ Bu fayl sizga yuborilmagan.');
      if (await pdfSend(chatId, x) && !x.seen_at) await admin.from('crm_edu_book_pdfs').update({ seen_at: new Date().toISOString(), seen_by: '@' + sup }).eq('id', x.id);
      return;
    }
    if (data.startsWith('sup:acc:')) return supplierAccept(chatId, Number(data.slice(8)), sup);
    if (data.startsWith('sup:d:')) return supplierReady(chatId, Number(data.slice(6)), sup);
    if (data.startsWith('sup:')) return catalogCallback(chatId, data, await getSession(chatId), from, sup);
    if (data === 'x') { await setSession(chatId, null); return void send(chatId, '❌ Bekor qilindi.', { reply_markup: menu() }); }
    return;
  }
  const m = update.message;
  if (m.chat?.type !== 'private') return;
  const text = String(m.text || '').trim();
  if (text === '/start' || text === '/menu') {
    await setSession(chatId, null);
    await send(chatId, `🏪 <b>Kitob yetkazuvchi profili</b> · @${esc(sup)} · Registan LC\n\nBu yerda:\n• ${B_SUP_ORD} — ustozlarning buyurtmalari (narxi bilan); tayyor bo‘lsa “📦 tayyor” bosasiz\n• ${B_SUP_CAT} — kitob qo‘shish, narxni o‘zgartirish\n• ${B_SUP_PDF} — ustozlar yuklagan kerakli kitoblar (PDF)\n• ${B_SUP_DEBT} — Registan LC ning sizdan qarzga olgan kitoblari va to‘lash muddatlari\n• ${B_SUP_SUM} — shu oy hisob-kitob\n\nYangi buyurtma kelsa — shu yerga xabar keladi.`, { reply_markup: MENU_SUPPLIER });
    return supplierOrders(chatId, sup);
  }
  if (text === B_CANCEL || text === '/cancel') { await setSession(chatId, null); return void send(chatId, '❌ Bekor qilindi.', { reply_markup: MENU_SUPPLIER }); }
  if (text === B_SUP_ORD) return supplierOrders(chatId, sup);
  if (text === B_SUP_ALL) return supplierOrders(chatId, sup, true);
  if (text === B_SUP_SUM) return supplierSummary(chatId, sup);
  if (text === B_SUP_DEBT) return bookDebtsView(chatId, sup, true);
  if (text === B_SUP_PDF) return pdfListFor(chatId, sup, 'sup:pdf:');
  if (text === B_SUP_CAT) { await setSession(chatId, null); return catalogView(chatId, sup); }
  const s = await getSession(chatId);
  if (await catalogStep(chatId, s, text, from, sup)) return;
  await send(chatId, 'Pastdagi tugmalardan tanlang.', { reply_markup: MENU_SUPPLIER });
}

// Yangi (oxirgi 30 kun) va to'lov qilgan o'quvchilar; avval kitob buyurtma qilinganlar chiqariladi
const NEW_DAYS = 30;
async function newPaidStudents(empId: string, groupId: string) {
  const r = await edu('read', { path: '/teacher-students-pagin', body: { teacherId: empId }, limit: 200, pages: 10 });
  if (!r.ok) throw new Error(r.error || 'Edutizim');
  const since = Date.now() - NEW_DAYS * DAY;
  const fresh: { id: string; name: string; joinedAt: number }[] = [];
  for (const it of r.items || []) {
    const g = (it.groups || []).find((x: any) => (x.group?._id || x.groupId) === groupId && x.state === 'active');
    const j = g?.joinedAt ? new Date(g.joinedAt).getTime() : 0;
    if (g && j >= since && it.student?._id) fresh.push({ id: String(it.student._id), name: [it.student.firstName, it.student.lastName].filter(Boolean).join(' ').trim(), joinedAt: j });
  }
  if (!fresh.length) return { paid: [], unpaid: [], done: [] };
  const from = Math.min(...fresh.map(x => x.joinedAt)) - 14 * DAY;
  const meta = await edu('kassaMeta');
  if (!meta.ok) throw new Error(meta.error || 'Edutizim kassasi');
  const txs = (await Promise.all((meta.cashboxes || []).map((c: any) => edu('kassaTx', { cashboxId: c.id, type: 'payIn', dateFrom: new Date(from).toISOString(), dateTo: new Date().toISOString() }))))
    .flatMap((x: any) => x.tx || []).filter((t: any) => !t.cancelled && t.type === 'payIn' && t.amount > 0 && t.studentId);
  const paidAt = new Map<string, number>();
  txs.forEach((t: any) => { const tm = new Date(t.date).getTime(); paidAt.set(t.studentId, Math.max(paidAt.get(t.studentId) || 0, tm)); });
  const { data: prev } = await admin.from('crm_edu_book_orders').select('students').eq('group_id', groupId).neq('status', 'rejected');
  const ordered = new Set((prev || []).flatMap((o: any) => (o.students || []).map((x: any) => x.id)));
  const done = fresh.filter(x => ordered.has(x.id));
  const rest = fresh.filter(x => !ordered.has(x.id));
  return {
    paid: rest.filter(x => (paidAt.get(x.id) || 0) >= x.joinedAt - 14 * DAY),
    unpaid: rest.filter(x => !((paidAt.get(x.id) || 0) >= x.joinedAt - 14 * DAY)),
    done
  };
}

// Top menejer: qaysi ustoz nomidan buyurtma (Edutizimdagi aktiv guruhli ustozlar; katalogdagi fanlar birinchi)
async function bookPickTeacher(chatId: number) {
  const { data } = await admin.from('crm_edu_groups').select('data');
  const cat = await getCatalog();
  const m = new Map<string, { id: string; name: string; subj: Set<string> }>();
  for (const g of data || []) {
    const d = g.data || {};
    if ((d.state || 'active') !== 'active' || !d.teacherId || !d.course?.name) continue;
    const t = m.get(d.teacherId) || m.set(d.teacherId, { id: String(d.teacherId), name: tName(d.teacher), subj: new Set() }).get(d.teacherId)!;
    t.subj.add(subjectOf(d.course.name));
  }
  const inCat = (t: any) => [...t.subj].some((x: string) => cat.some(c => x.toLowerCase().includes(String(c.subject).toLowerCase())));
  const list = [...m.values()].sort((a, b) => Number(inCat(b)) - Number(inCat(a)) || a.name.localeCompare(b.name)).slice(0, 60)
    .map(t => ({ id: t.id, name: t.name, subj: [...t.subj].join(', ') }));
  if (!list.length) return void send(chatId, '📚 Edutizim’da aktiv guruhli ustoz topilmadi.', { reply_markup: menu() });
  await setSession(chatId, 'bk_tp', { teachers: list });
  await send(chatId, '📚 <b>Kitob buyurtma (top menejer)</b>\nQaysi ustoz guruhi uchun?', { reply_markup: { inline_keyboard: [...list.map((t, i) => [ib(`${subjIcon(t.subj)} ${t.name} · ${t.subj}`.slice(0, 60), `bkt:tp:${i}`)]), [ib('📋 Buyurtmalarim', 'bkt:my')]] } });
}
async function bookStart(chatId: number, forT?: { id: string; name: string }) {
  const groups = await bookGroups(forT?.id || me()?.employee_id);
  if (!groups.length) return void send(chatId, forT ? `📚 ${esc(forT.name)} — aktiv guruh topilmadi.` : '📚 Edutizim’da sizning aktiv guruhingiz topilmadi. Guruh yaqinda ochilgan bo‘lsa, ma’lumotlar har soatda yangilanadi.', { reply_markup: menu() });
  await setSession(chatId, 'bk', { groups, ...(forT ? { forEmp: forT.id, forName: forT.name } : {}) });
  await send(chatId, `📚 <b>Kitob buyurtma</b>${forT ? ` · 👩‍🏫 ${esc(forT.name)}` : ''}\n\nBuyurtma turlari: 🆕 yangi o‘quvchi (to‘lov qilgan, oxirgi ${NEW_DAYS} kun) · 📈 daraja ko‘tarildi (test natijalari bilan) · 📗 kitob tugadi.\n\nQaysi guruh?`, {
    reply_markup: { inline_keyboard: [...groups.map((g, i) => [ib(`${subjIcon(g.subject)} ${g.group.slice(0, 40)} · ${g.students} o‘q.`, `bkt:g:${i}`)]), [ib('📋 Buyurtmalarim', 'bkt:my')]] }
  });
}
async function bookPickStudents(chatId: number, d: any) {
  const sel = new Set<string>(d.sel || []);
  const paid = d.paid || [];
  const lines = [
    `📚 ${esc(d.subject)} · ${esc(d.group)}`, '',
    d.kind === 'finished' ? `📗 <b>Kitob tugadi — guruhdagi o‘quvchilar (${paid.length}):</b>\nKeyingi kitob kimlarga kerak — belgilang:` : `✅ <b>To‘lov qilgan yangi o‘quvchilar (${paid.length}):</b>`,
    ...(paid.length ? paid.map((x: any) => `   ${sel.has(x.id) ? '☑️' : '⬜'} ${esc(x.name)}${x.joinedAt ? ` · ${dmy(x.joinedAt)} qo‘shilgan` : ''}`) : ['   —'])
  ];
  if (d.unpaid?.length) lines.push('', `⛔ <b>Hali to‘lov qilmagan (${d.unpaid.length})</b> — kitob berilmaydi:`, ...d.unpaid.map((x: any) => `   • ${esc(x.name)}`));
  if (d.done?.length) lines.push('', `📦 <b>Avval buyurtma qilingan (${d.done.length}):</b>`, ...d.done.map((x: any) => `   • ${esc(x.name)}`));
  const rows: any[] = paid.slice(0, 30).map((x: any, i: number) => [ib(`${sel.has(x.id) ? '☑️' : '⬜'} ${x.name.slice(0, 40)}`, `bkt:t:${i}`)]);
  if (paid.length) rows.push([ib('☑️ Hammasi', 'bkt:t:all'), ib(`➡️ Davom etish (${sel.size} ta)`, 'bkt:n')]);
  else lines.push('', 'Bu guruhda kitob buyurtma qilish mumkin bo‘lgan o‘quvchi yo‘q.');
  rows.push([ib('⬅️ Guruhlar', 'bkt:new')]);
  await send(chatId, lines.join('\n').slice(0, 4000), { reply_markup: { inline_keyboard: rows } });
}
async function bookAskBook(chatId: number, d: any) {
  // 1) Nashriyot (yetkazuvchi) tanlanadi → 2) uning qo'shgan kitoblari (shu fan/ustozga mosi; mos kelmasa — hammasi)
  const all = await getCatalog();
  const pubs = (await supplierList()).filter(x => all.some(c => sameSup(itemSup(c), x)));
  if (pubs.length > 1 && !d.pub) {
    const fit = await catalogFor(d.subject, d.forEmp || me()?.employee_id, d.forName || me()?.full_name, all);
    await setSession(chatId, 'bk_book', { ...d, books: [], pubs });
    return void send(chatId, `📚 ${subjIcon(d.subject)} ${esc(d.subject)}${d.group ? ' · ' + esc(d.group) : ''} · <b>${d.qty} ta</b> kerak\n\n🏪 <b>Qaysi nashriyotdan?</b>`, { reply_markup: { inline_keyboard: [
      ...pubs.map((x, i) => { const n = all.filter(c => sameSup(itemSup(c), x)).length, f = fit.filter(c => sameSup(itemSup(c), x)).length; return [ib(`🏪 @${x} · ${n} ta kitob${f ? ` (${f} tasi sizning faningizga)` : ''}`.slice(0, 60), `bkt:pub:${i}`)]; }),
      [ib('✍️ Boshqa kitob (yozaman)', 'bkt:b:-1')]] } });
  }
  const pub = d.pub || (pubs.length === 1 ? pubs[0] : null);
  let cat: CatItem[] = [];
  if (pub) {
    const mine = all.filter(c => sameSup(itemSup(c), pub));
    const fit = await catalogFor(d.subject, d.forEmp || me()?.employee_id, d.forName || me()?.full_name, mine);
    cat = fit.length ? fit : d.pub ? mine : [];
  }
  if (cat.length) {
    await setSession(chatId, 'bk_book', { ...d, books: [], cat });
    const txt = cat.map(c => `📘 <b>${esc(c.title)}</b>${c.levels.length ? ` (${c.levels.join(', ')})` : ''} · 🏪 @${esc(itemSup(c))}\n${kitOptions(c).map(k => `   • ${esc(k.name)} — <b>${sum(k.price)}</b>`).join('\n')}`).join('\n\n');
    const rows: any[] = [];
    cat.forEach((c, ci) => { const lv = c.levels.length ? c.levels : ['']; for (let i = 0; i < lv.length; i += 3) rows.push(lv.slice(i, i + 3).map((l, j) => ib(`📘 ${c.title} ${l}`.trim(), `bkt:c:${ci}:${i + j}`))); });
    rows.push(pubs.length > 1 ? [ib('⬅️ Nashriyotlar', 'bkt:pubs'), ib('✍️ Boshqa kitob', 'bkt:b:-1')] : [ib('✍️ Boshqa kitob (yozaman)', 'bkt:b:-1')]);
    return void send(chatId, `${pub && pubs.length > 1 ? `🏪 <b>@${esc(pub)}</b> kitoblari\n` : ''}📚 ${subjIcon(d.subject)} ${esc(d.subject)}${d.group ? ' · ' + esc(d.group) : ''} · <b>${d.qty} ta</b> kerak\n\n${txt}\n\nKitob va darajani tanlang:`, { reply_markup: { inline_keyboard: rows } });
  }
  const books = await bookList(d.subject);
  const { data: st } = await admin.from('crm_edu_book_stock').select('title,qty').eq('subject', d.subject);
  const cnt = new Map((st || []).map((x: any) => [String(x.title).toLowerCase(), Number(x.qty) || 0]));
  const lbl = (b: string) => { const n = cnt.get(b.toLowerCase()); return n === undefined ? 'omborda yo‘q' : n === 0 ? '❌ tugagan' : `omborda ${n} ta${n < d.qty ? ' ⚠️' : ''}`; };
  await setSession(chatId, 'bk_book', { ...d, books });
  await send(chatId, `📚 ${subjIcon(d.subject)} ${esc(d.subject)}${d.group ? ' · ' + esc(d.group) : ''} · <b>${d.qty} ta</b> kerak\n\n<b>Markazdagi kitoblar:</b>\n${books.length ? books.slice(0, 20).map(b => `📘 ${esc(b)} — ${lbl(b)}`).join('\n') : '<i>Bu fan uchun omborda kitob yo‘q — nomini yozing.</i>'}\n\nQaysi kitob?`, {
    reply_markup: { inline_keyboard: [...books.slice(0, 20).map((b, i) => [ib(`📘 ${b.slice(0, 34)} · ${lbl(b)}`, `bkt:b:${i}`)]), [ib('✍️ Boshqa kitob (yozaman)', 'bkt:b:-1')]] }
  });
  if (!books.length) await send(chatId, '✍️ Kitob nomini yozing:', { reply_markup: CANCEL_KB });
}
async function bookAskPay(chatId: number, d: any) {
  await setSession(chatId, 'bk_pt', d);
  await send(chatId, `📘 ${esc(d.book)} — <b>${d.qty} ta</b>\n${priceLine(d.qty, d.unitPrice)}\n\n💳 <b>To‘lov turi?</b>`, { reply_markup: { inline_keyboard: [
    [ib('💵 Naqd — tasdiqlanganda to‘lanadi', 'bkt:pt:cash')], [ib('📅 Qarzga — to‘lash sanasi bilan', 'bkt:pt:debt')]] } });
}
async function bookAskDue(chatId: number, d: any) {
  await setSession(chatId, 'bk_due', d);
  const opt = (days: number) => { const t = new Date(Date.now() + days * DAY); return ib(`${days === 7 ? '1 hafta' : days === 14 ? '2 hafta' : '1 oy'} · ${dmyY(ymd(t))}`, `bkt:pd:${days}`); };
  await send(chatId, '📅 Qarz qachon to‘lanadi? Tanlang yoki sanani yozing (masalan: <b>15.12</b> yoki <b>15.12.2026</b>):', { reply_markup: { inline_keyboard: [[opt(7), opt(14)], [opt(30)]] } });
}
async function bookAskNote(chatId: number, d: any) {
  await setSession(chatId, 'bk_note', d);
  await send(chatId, `💬 Izoh (ixtiyoriy): daraja, nashr, muddat…\nYoki “${B_SKIP}”.`, { reply_markup: SKIP_KB });
}
async function bookConfirm(chatId: number, d: any) {
  await setSession(chatId, 'bk_ok', d);
  await send(chatId, `🧾 <b>Buyurtmani tekshiring</b>\n${BOOK_KIND[d.kind || 'new'] || ''}${d.kind === 'level' ? ` · ${esc(d.levelFrom)} → ${esc(d.levelTo)}` : ''}\n\n📚 ${esc(d.subject)}${d.group ? ' · ' + esc(d.group) : ''}\n📘 ${esc(d.book)} — <b>${d.qty} ta</b>${d.unitPrice ? `\n${priceLine(d.qty, d.unitPrice)}\n${payLine({ pay_type: d.payType, due_date: d.dueDate })}` : ''}\n👥 ${(d.students || []).map((x: any) => esc(x.name)).join(', ')}${d.note ? `\n💬 ${esc(d.note)}` : ''}${d.unitPrice ? `\n\n📤 Buyurtma @${esc(await supplierName(d.supplier))} ga va top menejerga boradi.` : ''}`, {
    reply_markup: { inline_keyboard: [[ib('✅ Yuborish', 'bkt:ok'), ib('❌ Bekor', 'x')]] }
  });
}
async function bookSubmit(chatId: number, d: any, from: any) {
  const u = me();
  const { data: o, error } = await admin.from('crm_edu_book_orders').insert({
    teacher_tg: from.id, teacher_name: d.forName || u?.full_name || from.first_name || 'Ustoz', employee_id: d.forEmp || u?.employee_id || null,
    subject: d.subject, group_name: d.group || null, group_id: d.groupId || null, book: d.book, qty: d.qty, note: [d.forName ? `Top menejer buyurtmasi: ${u?.full_name || from.first_name || ''}` : '', d.note || ''].filter(Boolean).join(' · ') || null, unit_price: d.unitPrice || null, pay_type: d.unitPrice && d.payType === 'debt' ? 'debt' : 'cash', due_date: d.unitPrice && d.payType === 'debt' ? d.dueDate || null : null, supplier: d.unitPrice ? await supplierName(d.supplier) : null,
    students: (d.students || []).map((x: any) => ({ id: x.id, name: x.name })),
    kind: d.kind || 'new', level_from: d.levelFrom || null, level_to: d.levelTo || null, test_id: d.testId || null
  }).select('*').single();
  await setSession(chatId, null);
  if (error || !o) return void send(chatId, `⚠️ Saqlab bo‘lmadi: ${esc(error?.message || '')}`, { reply_markup: menu() });
  if (d.luId) await admin.from('crm_level_ups').update({ book_order_id: o.id }).eq('id', d.luId);
  let supLine = '';
  if (o.unit_price) {
    const sup = await supplierName(o.supplier);
    const okSup = await notifySupplier(sup, supplierText(o) + '\n\n⏳ Top menejer tasdiqlashi kutilmoqda.');
    supLine = okSup ? `\n📤 @${esc(sup)} ga yuborildi ✅` : `\n⚠️ @${esc(sup)} hali botga /start bosmagan — xabar unga yetmadi`;
    await send(chatId, `✅ Buyurtma <b>#${o.id}</b> yuborildi.\n${priceLine(o.qty, o.unit_price)}${okSup ? `\n📤 @${esc(sup)} ga yetkazildi.` : ''}\nTop menejer tasdiqlagach javob shu yerga keladi.`, { reply_markup: menu() });
    if (!okSup) await send(chatId, `📤 @${esc(sup)} ga o‘zingiz ham yuborishingiz mumkin — matnni nusxalang:\n\n<code>${esc(supplierText(o).replace(/<[^>]+>/g, ''))}</code>`, { reply_markup: { inline_keyboard: [[{ text: `💬 @${sup} ni ochish`, url: `https://t.me/${sup}` }]] } });
  } else await send(chatId, `✅ Buyurtma <b>#${o.id}</b> top menejerga yuborildi. Javob shu yerga keladi.`, { reply_markup: menu() });
  const stN = await stockOf(o.subject, o.book);
  const stLine = o.unit_price ? '' : !stN ? '\n📦 Omborda bu kitob yo‘q — sotib olish kerak' : stN.qty >= o.qty ? `\n📦 Omborda: ${stN.qty} ta ✅ yetadi` : `\n📦 Omborda: ${stN.qty} ta — ⚠️ ${o.qty - stN.qty} ta yetishmaydi`;
  const okBtn = o.unit_price ? (o.pay_type === 'debt' ? ib(`✅ Tasdiqlash (qarzga · ${o.due_date ? dmyY(o.due_date) : ''})`, `bko:a:${o.id}`) : ib(`✅ Tasdiqlash + chiqim ${sum(o.qty * o.unit_price)}`, `bko:a:${o.id}`)) : ib('✅ Tasdiqlash', `bko:a:${o.id}`);
  await notifyTops(`📚 <b>Yangi kitob buyurtmasi</b>\n<i>${BOOK_KIND[o.kind || 'new'] || ''}${o.kind === 'level' ? ` · ${esc(o.level_from || '')} → ${esc(o.level_to || '')}` : o.kind === 'new' || !o.kind ? ' — faqat to‘lov qilgan yangi o‘quvchilar' : ''}</i>\n\n${orderLine(o, true)}${stLine}${supLine}${o.unit_price ? (o.pay_type === 'debt' ? '\n\n<i>Qarzga: tasdiqlansa nashriyot qarzlariga tushadi; to‘langanda “💳 Qarzlar” dan “✅ To‘landi” bosasiz — shunda Edutizimdan chiqim bo‘ladi.</i>' : '\n\n<i>Tasdiqlasangiz shu summa Edutizim kassasidan “Kitob” chiqimi bo‘lib yoziladi.</i>') : ''}`, { reply_markup: { inline_keyboard: [[okBtn], [ib('❌ Rad etish', `bko:r:${o.id}`)]] } });
}
async function myBookOrders(chatId: number, tgId: number) {
  const { data } = await admin.from('crm_edu_book_orders').select('*').eq('teacher_tg', tgId).order('created_at', { ascending: false }).limit(15);
  await send(chatId, data?.length ? `📋 <b>Buyurtmalarim</b>\n\n${data.map((o: any) => orderLine(o, true)).join('\n\n')}` : '📋 Hali buyurtma yo‘q.', { reply_markup: { inline_keyboard: [[ib('➕ Yangi buyurtma', 'bkt:new')]] } });
}
async function bookTeacherCallback(chatId: number, data: string, s: any, from: any) {
  if (data === 'bkt:my') return myBookOrders(chatId, from.id);
  if (data === 'bkt:new') return role() === 'top' ? bookPickTeacher(chatId) : bookStart(chatId);
  if (data === 'bkt:tp') return bookPickTeacher(chatId);
  if (data.startsWith('bkt:tp:')) {
    const t = s.step === 'bk_tp' ? s.data.teachers?.[Number(data.slice(7))] : null;
    return t ? bookStart(chatId, t) : bookPickTeacher(chatId);
  }
  if (data.startsWith('bkt:g:')) {
    const g = s.step === 'bk' ? s.data.groups?.[Number(data.slice(6))] : null;
    if (!g) return bookStart(chatId);
    return bookAskKind(chatId, { forEmp: s.data.forEmp, forName: s.data.forName, subject: g.subject, group: g.group, groupId: g.id });
  }
  if (data.startsWith('bkt:kd:')) {
    if (s.step !== 'bk_kind') return bookStart(chatId);
    const kind = data.slice(7);
    const base = s.data;
    await typing(chatId);
    const emp = base.forEmp || me()?.employee_id;
    if (kind === 'new') {
      let r;
      try { r = await newPaidStudents(emp, base.groupId); } catch (e) { return void send(chatId, `⚠️ Edutizim’dan o‘quvchilarni olib bo‘lmadi: ${esc((e as Error).message)}`, { reply_markup: menu() }); }
      const d = { ...base, kind: 'new', paid: r.paid, unpaid: r.unpaid, done: r.done, sel: r.paid.map(x => x.id) };
      await setSession(chatId, 'bk_st', d);
      return bookPickStudents(chatId, d);
    }
    let all;
    try { all = await groupActiveStudents(emp, base.groupId); } catch (e) { return void send(chatId, `⚠️ Edutizim’dan o‘quvchilarni olib bo‘lmadi: ${esc((e as Error).message)}`, { reply_markup: menu() }); }
    if (!all.length) return void send(chatId, 'Bu guruhda aktiv o‘quvchi topilmadi.', { reply_markup: menu() });
    if (kind === 'level') return lvlAskFrom(chatId, { ...base, kind: 'level', all }, 'from');
    const d = { ...base, kind: 'finished', paid: all, unpaid: [], done: [], sel: all.map(x => x.id) };
    await setSession(chatId, 'bk_st', d);
    return bookPickStudents(chatId, d);
  }
  if (data.startsWith('bkt:lf:') || data.startsWith('bkt:lt:')) {
    const from = data.startsWith('bkt:lf:');
    if (s.step !== (from ? 'bk_lf' : 'bk_lt')) return bookStart(chatId);
    const lv = LEVELS[Number(data.slice(7))];
    if (!lv) return;
    return from ? lvlAskFrom(chatId, { ...s.data, levelFrom: lv }, 'to') : lvlAskScores(chatId, { ...s.data, levelTo: lv });
  }
  if (data === 'bkt:lv:ok') { if (s.step !== 'bk_scok') return bookStart(chatId); return lvlSave(chatId, s.data, from); }
  if (data === 'bkt:lv:re') { if (s.step !== 'bk_scok') return bookStart(chatId); const { scores: _s, ...rest } = s.data; return lvlAskScores(chatId, rest); }
  if (data.startsWith('bkt:t:')) {
    if (s.step !== 'bk_st') return bookStart(chatId);
    const sel = new Set<string>(s.data.sel || []);
    const k = data.slice(6);
    if (k === 'all') (s.data.paid || []).forEach((x: any) => sel.add(x.id));
    else { const x = s.data.paid?.[Number(k)]; if (x) sel.has(x.id) ? sel.delete(x.id) : sel.add(x.id); }
    const d = { ...s.data, sel: [...sel] };
    await setSession(chatId, 'bk_st', d);
    return bookPickStudents(chatId, d);
  }
  if (data === 'bkt:n') {
    if (s.step !== 'bk_st') return bookStart(chatId);
    const students = (s.data.paid || []).filter((x: any) => (s.data.sel || []).includes(x.id));
    if (!students.length) return void send(chatId, s.data.kind === 'finished' ? 'Kamida bitta o‘quvchini belgilang.' : 'Kamida bitta to‘lov qilgan o‘quvchini belgilang.');
    const { paid: _p, unpaid: _u, done: _d, sel: _s, ...rest } = s.data;
    return bookAskBook(chatId, { ...rest, students, qty: students.length });
  }
  if (data.startsWith('bkt:c:') || data.startsWith('bkt:k:')) {
    if (s.step !== 'bk_book' || !s.data.cat) return bookStart(chatId);
    const [, k, ci, li, ki] = data.split(':');
    const c: CatItem | undefined = s.data.cat[Number(ci)];
    const lv = c ? (c.levels.length ? c.levels[Number(li)] : '') : undefined;
    if (!c || lv === undefined) return bookAskBook(chatId, s.data);
    const opts = kitOptions(c);
    const kit = k === 'k' ? opts[Number(ki)] : opts.length === 1 ? opts[0] : null;
    if (!kit) return void send(chatId, `📘 <b>${esc(`${c.title} ${lv}`.trim())}</b> — dars kitobi, mashq kitobi yoki ikkalasi? (${s.data.qty} ta)`, {
      reply_markup: { inline_keyboard: [...opts.map((x, i) => [ib(`${x.name} — ${sum(x.price)}${s.data.qty > 1 ? ` × ${s.data.qty} = ${sum(x.price * s.data.qty)}` : ''}`, `bkt:k:${ci}:${li}:${i}`)]), [ib('⬅️ Kitoblar', 'bkt:cb')]] } });
    const { books: _b, cat: _c, pubs: _ps, pub: _p, ...rest } = s.data;
    return bookAskPay(chatId, { ...rest, book: `${`${c.title} ${lv}`.trim()} · ${kit.name}`, unitPrice: kit.price, supplier: itemSup(c) });
  }
  if (data.startsWith('bkt:pub:') || data === 'bkt:pubs') {
    if (s.step !== 'bk_book') return bookStart(chatId);
    const { books: _b, cat: _c, pubs, pub: _p, ...rest } = s.data;
    const pub = data === 'bkt:pubs' ? undefined : pubs?.[Number(data.slice(8))];
    return bookAskBook(chatId, pub ? { ...rest, pub } : rest);
  }
  if (data.startsWith('bkt:pt:')) {
    if (s.step !== 'bk_pt') return bookStart(chatId);
    if (data === 'bkt:pt:debt') return bookAskDue(chatId, { ...s.data, payType: 'debt' });
    return bookAskNote(chatId, { ...s.data, payType: 'cash', dueDate: null });
  }
  if (data.startsWith('bkt:pd:')) {
    if (s.step !== 'bk_due') return bookStart(chatId);
    return bookAskNote(chatId, { ...s.data, dueDate: ymd(new Date(Date.now() + Number(data.slice(7)) * DAY)) });
  }
  if (data === 'bkt:cb') {
    if (s.step !== 'bk_book') return bookStart(chatId);
    const { books: _b, cat: _c, pubs: _ps, ...rest } = s.data;
    return bookAskBook(chatId, rest);
  }
  if (data.startsWith('bkt:b:')) {
    if (s.step !== 'bk_book') return bookStart(chatId);
    const i = Number(data.slice(6));
    if (i < 0) { await setSession(chatId, 'bk_book', s.data); return void send(chatId, '✍️ Kitob nomini yozing:', { reply_markup: CANCEL_KB }); }
    const book = s.data.books?.[i];
    if (!book) return bookAskBook(chatId, s.data);
    const { books: _b, ...rest } = s.data;
    return bookAskNote(chatId, { ...rest, book });
  }
  if (data === 'bkt:ok') {
    if (s.step !== 'bk_ok') return void send(chatId, 'Buyurtma eskirgan, qaytadan boshlang.', { reply_markup: menu() });
    return bookSubmit(chatId, s.data, from);
  }
}

// =========================================================
// 📚 Buyurtma turlari: 🆕 yangi o'quvchi · 📈 daraja ko'tarildi (test → jadval, vaucher) · 📗 kitob tugadi
// =========================================================
const BOOK_KIND: Record<string, string> = { new: '🆕 Yangi o‘quvchi', level: '📈 Daraja ko‘tarildi', finished: '📗 Kitob tugadi' };
// Daraja testi: Kids, Ingliz, Turk, Nemis tillari
const isLevelSubject = (subject: string, group: string) => /kids/i.test(group) || /ingliz|english|turk|nemis|german|deutsch/i.test(subject);
const LEVELS = ['Beginner', 'A1', 'A2', 'B1', 'B2', 'C1'];
const LVL_VOUCHER = 100000, LVL_MIN = 5;
async function bookAskKind(chatId: number, d: any) {
  await setSession(chatId, 'bk_kind', d);
  const lvl = isLevelSubject(d.subject, d.group);
  // Ingliz tili ustozining o'zi: daraja ko'tarilishi yangi “📈 Daraja ko‘tarish” oqimida (natija fayli → menejer → rasm → vaucher)
  const eng = isEnglishCourse(d.subject) && !d.forEmp && role() === 'teacher';
  const rows: any[] = [[ib('🆕 Yangi o‘quvchi uchun', 'bkt:kd:new')]];
  rows.push(lvl ? [ib('📈 Daraja ko‘tarildi (test natijalari)', eng ? 'lu:new' : 'bkt:kd:level')] : [ib('📗 Kitob tugadi — keyingi kitob', 'bkt:kd:finished')]);
  rows.push([ib('⬅️ Guruhlar', 'bkt:new')]);
  await send(chatId, `📚 ${subjIcon(d.subject)} ${esc(d.subject)} · ${esc(d.group)}\n\n<b>Buyurtma sababi?</b>\n🆕 Yangi o‘quvchi — to‘lov qilgan yangi o‘quvchilar\n${lvl ? `📈 Daraja ko‘tarildi — har o‘quvchining test balini yozasiz; testga qatnashganlar soniga qarab kitob olinadi${''}` : '📗 Kitob tugadi — guruh keyingi kitobga o‘tadi'}`, { reply_markup: { inline_keyboard: rows } });
}
// Guruhdagi hozirgi aktiv o'quvchilar (Edutizim)
async function groupActiveStudents(empId: string, groupId: string) {
  const r = await edu('read', { path: '/teacher-students-pagin', body: { teacherId: empId }, limit: 200, pages: 10 });
  if (!r.ok) throw new Error(r.error || 'Edutizim');
  const out: { id: string; name: string }[] = [];
  for (const it of r.items || []) {
    const g = (it.groups || []).find((x: any) => (x.group?._id || x.groupId) === groupId && x.state === 'active');
    if (g && it.student?._id && !out.some(o => o.id === String(it.student._id))) out.push({ id: String(it.student._id), name: [it.student.firstName, it.student.lastName].filter(Boolean).join(' ').trim() });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
async function lvlAskFrom(chatId: number, d: any, which: 'from' | 'to') {
  await setSession(chatId, which === 'from' ? 'bk_lf' : 'bk_lt', d);
  const btns = LEVELS.map((l, i) => ib(l, `bkt:${which === 'from' ? 'lf' : 'lt'}:${i}`));
  await send(chatId, which === 'from' ? `📈 <b>Daraja ko‘tarilishi</b> · ${esc(d.group)}\n\nQaysi darajadan? (tanlang yoki yozing)` : `📈 ${esc(d.levelFrom)} → ?\nQaysi darajaga o‘tishyapti?`, { reply_markup: { inline_keyboard: [btns.slice(0, 3), btns.slice(3)] } });
}
async function lvlAskScores(chatId: number, d: any) {
  await setSession(chatId, 'bk_sc', d);
  await sendLong(chatId, `📝 <b>Test natijalari</b> · ${esc(d.group)} · ${esc(d.levelFrom)} → ${esc(d.levelTo)}\n\n${d.all.map((x: any, i: number) => `${i + 1}. ${esc(x.name)}`).join('\n')}\n\n` +
    `Ballarni <b>shu tartibda</b> bitta xabarda yozing (har biri yangi qatorda yoki bo‘sh joy bilan). Testga qatnashmagan — <b>-</b>\nMasalan: <code>85\n72\n-\n90</code>\nYoki raqam bilan: <code>1. 85</code>, <code>3. -</code>`, { reply_markup: CANCEL_KB });
}
function parseScores(text: string, n: number): (number | null)[] | string {
  const lines = String(text).trim().split(/\n+/).map(l => l.trim()).filter(Boolean);
  const out: (number | null | undefined)[] = Array(n).fill(undefined);
  const num = (v: string) => v === '-' || v === '—' ? null : Number(v.replace(',', '.'));
  if (lines.length && lines.every(l => /^\d+\s*[.)]\s*(-|—|\d+(?:[.,]\d+)?)$/.test(l))) {
    for (const l of lines) { const m = l.match(/^(\d+)\s*[.)]\s*(-|—|\d+(?:[.,]\d+)?)$/)!; const i = Number(m[1]) - 1; if (i < 0 || i >= n) return `${m[1]}-raqamli o‘quvchi yo‘q (1–${n})`; out[i] = num(m[2]); }
    return out.map(x => x === undefined ? null : x);
  }
  const toks = String(text).trim().split(/[\s;]+/).filter(Boolean);
  if (toks.length !== n) return `${n} ta o‘quvchi bor, siz ${toks.length} ta qiymat yozdingiz. Har biriga ball yoki “-” yozing.`;
  const vals = toks.map(t => /^(-|—|\d+(?:[.,]\d+)?)$/.test(t) ? num(t) : NaN);
  if (vals.some(v => v !== null && !Number.isFinite(v as number))) return 'Faqat son yoki “-” yozing.';
  return vals as (number | null)[];
}
function rankResults(all: { id: string; name: string }[], scores: (number | null)[]) {
  const rows = all.map((x, i) => ({ ...x, score: scores[i] ?? null, place: 0 }));
  const ranked = rows.filter(r => r.score !== null).sort((a, b) => (b.score as number) - (a.score as number));
  ranked.forEach((r, i) => { r.place = i > 0 && r.score === ranked[i - 1].score ? ranked[i - 1].place : i + 1; });
  return { rows: [...ranked, ...rows.filter(r => r.score === null)], participants: ranked.length };
}
function lvlTableSvg(t: any) {
  const rows = (t.results || []) as any[];
  const W = 720, rh = 34, top = 118, H = top + rows.length * rh + 40;
  const x = (s: unknown) => esc(String(s ?? ''));
  const medal = (p: number) => p === 1 ? '🥇' : p === 2 ? '🥈' : p === 3 ? '🥉' : '';
  const body = rows.map((r, i) => {
    const y = top + i * rh;
    const fill = r.score === null ? '#f3f1ee' : r.place === 1 ? '#fff3d6' : i % 2 ? '#ffffff' : '#faf7f4';
    return `<rect x="24" y="${y}" width="${W - 48}" height="${rh}" fill="${fill}"/>` +
      `<text x="52" y="${y + 22}" font-size="15" font-weight="800" fill="#2a1f19">${r.score === null ? '—' : r.place}</text>` +
      `<text x="96" y="${y + 22}" font-size="15" font-weight="600" fill="#2a1f19">${x(String(r.name).slice(0, 38))}</text>` +
      `<text x="520" y="${y + 22}" font-size="15" font-weight="800" fill="${r.score === null ? '#9a8f87' : '#2a1f19'}" text-anchor="end">${r.score === null ? 'qatnashmadi' : x(r.score)}</text>` +
      `<text x="${W - 44}" y="${y + 22}" font-size="14" font-weight="700" fill="#6b5f57" text-anchor="end">${r.score === null ? '' : x(`${t.level_from} → ${t.level_to}`)}${r.place === 1 && t.voucher ? ' · 100k' : ''}</text>`;
  }).join('');
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter">` +
    `<rect width="${W}" height="${H}" fill="#ffffff"/><rect width="${W}" height="78" fill="#F2642A"/>` +
    `<text x="24" y="34" font-size="20" font-weight="900" fill="#ffffff">${x(t.group_name)} · ${x(t.level_from)} → ${x(t.level_to)}</text>` +
    `<text x="24" y="60" font-size="14" font-weight="600" fill="#ffe7db">${x(t.subject)} · ${x(t.teacher_name)} · ${x(dmyY(String(t.created_at).slice(0, 10)))} · qatnashdi ${t.participants}/${rows.length}</text>` +
    `<text x="52" y="106" font-size="12" font-weight="800" fill="#9a8f87">O‘RIN</text><text x="96" y="106" font-size="12" font-weight="800" fill="#9a8f87">O‘QUVCHI</text>` +
    `<text x="520" y="106" font-size="12" font-weight="800" fill="#9a8f87" text-anchor="end">BALL</text><text x="${W - 44}" y="106" font-size="12" font-weight="800" fill="#9a8f87" text-anchor="end">DARAJA</text>` +
    body + `</svg>`, rows };
}
function lvlXlsx(t: any) {
  const wb = XLSX.utils.book_new();
  const data = [['O‘rin', 'O‘quvchi', 'Ball', 'Qaysi darajadan', 'Qaysi darajaga', 'Holat'],
    ...((t.results || []) as any[]).map(r => [r.score === null ? '' : r.place, r.name, r.score === null ? '' : r.score, t.level_from, t.level_to, r.score === null ? 'qatnashmadi' : r.place === 1 && t.voucher ? `1-o‘rin · ${LVL_VOUCHER} so‘m vaucher` : 'qatnashdi'])];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [{ wch: 7 }, { wch: 32 }, { wch: 8 }, { wch: 14 }, { wch: 14 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Natijalar');
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
}
async function lvlSendTable(ids: (string | number)[], t: any) {
  const cap = `📈 <b>Daraja testi</b> · ${esc(t.group_name)}\n${esc(t.level_from)} → ${esc(t.level_to)} · qatnashdi <b>${t.participants}</b>/${(t.results || []).length} · 👩‍🏫 ${esc(t.teacher_name)}`;
  let png: Uint8Array | null = null;
  try { png = await svgPng(lvlTableSvg(t).svg); } catch (e) { console.error('lvl png', e); }
  const xbytes = lvlXlsx(t);
  const fname = `Daraja_${String(t.group_name || 'guruh').replace(/[^\w\-]+/g, '_').slice(0, 30)}_${String(t.created_at).slice(0, 10)}.xlsx`;
  for (const id of [...new Set(ids.map(String))]) {
    if (png) { const f = new FormData(); f.append('chat_id', id); f.append('photo', new Blob([png as BlobPart], { type: 'image/png' }), 'daraja.png'); f.append('caption', cap); f.append('parse_mode', 'HTML'); await tg(await token(), 'sendPhoto', f).catch(() => {}); }
    else await send(id, cap + '\n\n' + (t.results || []).map((r: any) => `${r.score === null ? '—' : r.place + '.'} ${esc(r.name)} — ${r.score === null ? 'qatnashmadi' : r.score}`).join('\n')).catch(() => {});
    const f2 = new FormData(); f2.append('chat_id', id); f2.append('document', new Blob([xbytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fname); await tg(await token(), 'sendDocument', f2).catch(() => {});
  }
}
// Natijalar saqlanadi → jadval (rasm + Excel) → vaucher (5 tadan ko'p qatnashgan bo'lsa) → kitob tanlashga o'tiladi
async function lvlSave(chatId: number, d: any, from: any) {
  const u = me();
  const { rows, participants } = rankResults(d.all, d.scores);
  if (!participants) return void send(chatId, 'Hech kim testga qatnashmagan — kitob buyurtma qilinmaydi.', { reply_markup: menu() });
  // Vaucher endi faqat “📈 Daraja ko‘tarish” orqali (ingliz tili, kids emas, 8-sinf+, kamida 5 qatnashchi, jamoaviy rasm bilan)
  const voucher = false;
  const { data: t, error } = await admin.from('crm_edu_level_tests').insert({
    group_id: d.groupId, group_name: d.group, subject: d.subject, teacher_tg: from.id, teacher_name: d.forName || u?.full_name || from.first_name || 'Ustoz', employee_id: d.forEmp || u?.employee_id || null,
    level_from: d.levelFrom, level_to: d.levelTo, results: rows.map(r => ({ id: r.id, name: r.name, score: r.score, place: r.score === null ? null : r.place })), participants, created_at: new Date().toISOString()
  }).select('*').single();
  if (error || !t) return void send(chatId, '⚠️ Natijalarni saqlab bo‘lmadi: ' + esc(error?.message || ''), { reply_markup: menu() });
  const winners = rows.filter(r => r.place === 1 && r.score !== null);
  const win = winners[0];
  let vLine = '';
  if (voucher && win) {
    await admin.from('crm_edu_bonus_vouchers').insert({ student_id: win.id, student_name: win.name, amount: LVL_VOUCHER, reason: `Daraja testi 1-o‘rin (${d.levelFrom} → ${d.levelTo})`, test_id: t.id, group_name: d.group, teacher_name: t.teacher_name, status: 'new' });
    vLine = `\n🎟 <b>${esc(win.name)}</b> — 1-o‘rin: <b>${sum(LVL_VOUCHER)}</b> vaucher (🎟 Vaucherlar bo‘limiga yozildi)${winners.length > 1 ? `\n⚠️ 1-o‘rinda ${winners.length} kishi teng (${winners.map(w => esc(w.name)).join(', ')}) — vaucher birinchisiga yozildi, kerak bo‘lsa top menejer o‘zgartiradi.` : ''}`;
  } else vLine = '';
  await lvlSendTable([chatId, ...(await topIds())], { ...t, voucher: voucher && !!win });
  await notifyTops(`📈 <b>Daraja ko‘tarildi</b> · ${esc(d.group)} · ${esc(d.levelFrom)} → ${esc(d.levelTo)}\n👩‍🏫 ${esc(t.teacher_name)} · qatnashdi ${participants}/${rows.length}${vLine}`).catch(() => {});
  const students = rows.filter(r => r.score !== null).map(r => ({ id: r.id, name: r.name }));
  await send(chatId, `✅ Natijalar saqlandi (darajalar jadvali).${vLine}\n\n📚 Endi <b>${participants} ta</b> kitob tanlang 👇`, { reply_markup: menu() });
  const { all: _a, scores: _s, ...rest } = d;
  return bookAskBook(chatId, { ...rest, kind: 'level', testId: t.id, students, qty: participants });
}
// 📈 Darajalar jadvali (top / katta menejer)
async function lvlList(chatId: number) {
  const { data } = await admin.from('crm_edu_level_tests').select('id,group_name,teacher_name,level_from,level_to,participants,results,created_at').order('created_at', { ascending: false }).limit(20);
  if (!data?.length) return void send(chatId, '📈 <b>Darajalar jadvali</b>\n\nHali daraja testi kiritilmagan. Ustoz “📚 Kitob buyurtma” → guruh → “📈 Daraja ko‘tarildi” orqali kiritadi.', { reply_markup: menu() });
  const lines = data.map((t: any) => { const w = (t.results || []).find((r: any) => r.place === 1); return `• ${dmyY(String(t.created_at).slice(0, 10))} · <b>${esc(t.group_name)}</b> · ${esc(t.level_from)} → ${esc(t.level_to)}\n   👩‍🏫 ${esc(t.teacher_name)} · ${t.participants} ta${w ? ` · 🥇 ${esc(w.name)} (${w.score})` : ''}`; });
  await sendLong(chatId, `📈 <b>Darajalar jadvali</b> (oxirgi ${data.length})\n\n${lines.join('\n')}`, { reply_markup: { inline_keyboard: pairs(data.slice(0, 10).map((t: any) => ib(`📊 ${String(t.group_name).slice(0, 22)}`, `lvt:${t.id}`))) } });
}
async function lvlOpen(chatId: number, id: number) {
  const { data: t } = await admin.from('crm_edu_level_tests').select('*').eq('id', id).maybeSingle();
  if (!t) return void send(chatId, 'Topilmadi.');
  const { data: v } = await admin.from('crm_edu_bonus_vouchers').select('id').eq('test_id', id).limit(1);
  await lvlSendTable([chatId], { ...t, voucher: !!v?.length });
}
// 🎟 Bot vaucherlari (daraja testi 1-o'rin)
// Moliyachi o'z filialini (va filialsiz eski yozuvlarni) ko'radi; “✅ Ishlatildi” — moliyachi yoki top (faqat bot belgisi, Edutizim’ga yozilmaydi)
async function bonusVouchersView(chatId: number) {
  const fin = role() === 'finance';
  const br = fin ? finBOf(me()) : null;
  let q = admin.from('crm_edu_bonus_vouchers').select('*').order('created_at', { ascending: false }).limit(40);
  if (br) q = q.or(`branch_id.eq.${br},branch_id.is.null`);
  const { data } = await q;
  const fresh = (data || []).filter((v: any) => v.status !== 'used'), used = (data || []).filter((v: any) => v.status === 'used');
  if (!data?.length) return void send(chatId, `🎟 <b>Vaucherlar</b>${await brTitle(br)}: hali yo‘q.\n\n<i>Ingliz tili ustozi “📈 Daraja ko‘tarish” ni yakunlab jamoaviy rasm yuborgach, shartlar bajarilsa 1-o‘ringa ${sum(LVL_VOUCHER)} vaucher shu yerga tushadi.</i>`, { reply_markup: menu() });
  const kb: any[] = role() === 'top' || fin ? fresh.slice(0, 15).map((v: any) => [ib(`✅ Ishlatildi: ${String(v.student_name).slice(0, 30)}`, `bv:u:${v.id}`)]) : [];
  await sendLong(chatId, `🎟 <b>Vaucherlar (bot)</b>${await brTitle(br)}\nDaraja ko‘tarish 1-o‘rni uchun ${sum(LVL_VOUCHER)}. O‘quvchiga Edutizim’da chegirma/vaucher qilib kiritgach “✅ Ishlatildi” bosing.\n\n🆕 <b>Berilmagan (${fresh.length}):</b>\n${fresh.map((v: any) => `• <b>${esc(v.student_name)}</b> — ${sum(v.amount)} · ${esc(v.group_name || '')}${v.teacher_name ? ` · 👩‍🏫 ${esc(v.teacher_name)}` : ''} · ${dmyY(String(v.created_at).slice(0, 10))}${v.reason ? `\n   <i>${esc(v.reason)}</i>` : ''}`).join('\n') || '—'}${used.length ? `\n\n✅ <b>Ishlatilgan (${used.length}):</b>\n${used.slice(0, 10).map((v: any) => `• ${esc(v.student_name)} — ${sum(v.amount)}${v.used_by ? ` · ${esc(v.used_by)}` : ''}`).join('\n')}` : ''}`, { reply_markup: { inline_keyboard: kb } });
}

// Top menejer: buyurtmalar ro'yxati va kitoblar ro'yxatini boshqarish
// 🔗 Kitob bo'limi — tashqi (RegistonBooks) uchun FAQAT O'QISH havolasi: GET ?books=<kalit>[&pdf=id][&sup=nashriyot]
const BOOKS_API = `${SUPABASE_URL}/functions/v1/edu-bot`;
async function booksKey(renew = false): Promise<string> {
  let k = renew ? '' : await getSecret('books_feed_key');
  if (!k) {
    k = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
    await admin.from('crm_secrets').upsert({ key: 'books_feed_key', value: k });
  }
  return k;
}
async function booksFeed(url: URL): Promise<Response> {
  const H = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  const key = await getSecret('books_feed_key');
  const given = url.searchParams.get('books') || '';
  if (!key || given.length < 20 || given !== key) return new Response(JSON.stringify({ ok: false, error: 'forbidden' }), { status: 403, headers: { ...H, 'Content-Type': 'application/json' } });
  const pdfId = Number(url.searchParams.get('pdf'));
  if (pdfId) {
    const { data: x } = await admin.from('crm_edu_book_pdfs').select('file_id,file_name,title').eq('id', pdfId).maybeSingle();
    const bytes = x?.file_id ? await tgFileBytes(x.file_id).catch(() => null) : null;
    if (!bytes) return new Response('not found', { status: 404, headers: H });
    const name = String(x!.file_name || `${x!.title || 'kitob'}.pdf`).replace(/[^\w.\- ]+/g, '_');
    return new Response(bytes, { headers: { ...H, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"` } });
  }
  const sup = (url.searchParams.get('sup') || '').trim();
  let q = admin.from('crm_edu_book_orders').select('id,created_at,status,accepted_at,decided_at,subject,book,qty,unit_price,pay_type,due_date,paid_at,supplier,teacher_name,group_name,kind,level_from,level_to,students').order('created_at', { ascending: false }).limit(200);
  if (sup) q = q.ilike('supplier', sup.replace(/^@/, ''));
  const [{ data: ord }, cat, { data: pdfs }] = await Promise.all([q, getCatalog(), admin.from('crm_edu_book_pdfs').select('id,title,note,teacher_name,supplier,file_size,created_at').order('created_at', { ascending: false }).limit(100)]);
  const orders = (ord || []).map((o: any) => ({
    id: o.id, sana: o.created_at, holat: o.status, qabul_qilingan: o.accepted_at, tasdiqlangan: o.decided_at, fan: o.subject, kitob: o.book, soni: o.qty,
    narx: o.unit_price, jami: o.unit_price ? o.unit_price * o.qty : null, tolov: o.pay_type, muddat: o.due_date, tolangan: o.paid_at, nashriyot: o.supplier,
    ustoz: o.teacher_name, guruh: o.group_name, tur: o.kind || 'new', daraja: o.kind === 'level' ? `${o.level_from || ''} → ${o.level_to || ''}` : null, oquvchilar_soni: Array.isArray(o.students) ? o.students.length : 0
  }));
  const debtMap: Record<string, { nashriyot: string; soni: number; summa: number; eng_yaqin_muddat: string | null }> = {};
  for (const o of ord || []) {
    if (o.pay_type !== 'debt' || o.paid_at || !o.unit_price || ['rejected', 'cancelled'].includes(o.status) || o.status === 'pending') continue;
    const k = o.supplier || '—'; const d = debtMap[k] ||= { nashriyot: k, soni: 0, summa: 0, eng_yaqin_muddat: null };
    d.soni++; d.summa += o.unit_price * o.qty; if (o.due_date && (!d.eng_yaqin_muddat || o.due_date < d.eng_yaqin_muddat)) d.eng_yaqin_muddat = o.due_date;
  }
  const catalog = cat.filter(c => !sup || sameSup(itemSup(c), sup)).map(c => ({ nomi: c.title, fan: subjLabel(c), nashriyot: itemSup(c), darajalar: c.levels, komplektlar: c.kits.map(k => ({ nomi: k.name, narx: k.price })) }));
  const body = { ok: true, yangilangan: new Date().toISOString(), markaz: 'Registan LC', orders, catalog, debts: Object.values(debtMap), pdfs: (pdfs || []).filter((x: any) => !sup || !x.supplier || sameSup(x.supplier, sup)).map((x: any) => ({ id: x.id, nomi: x.title, izoh: x.note, ustoz: x.teacher_name, nashriyot: x.supplier, hajm: x.file_size, sana: x.created_at })) };
  return new Response(JSON.stringify(body), { headers: { ...H, 'Content-Type': 'application/json; charset=utf-8' } });
}
async function booksLinkSend(chatId: number, renew = false) {
  if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer uchun.');
  const k = await booksKey(renew);
  const page = await getSetting<string>('booksPageUrl', '');
  const api = `${BOOKS_API}?books=${k}`;
  await send(chatId, `🔗 <b>Kitob bo‘limi — faqat ko‘rish havolasi</b>${renew ? '\n♻️ Yangi havola yaratildi, eskisi endi ishlamaydi.' : ''}\n\nBu havola orqali buyurtmalar, kitoblar va narxlar, nashriyot qarzlari va PDF’larni <b>faqat ko‘rish</b> mumkin — hech narsani o‘zgartirib bo‘lmaydi. O‘quvchi ismlari ko‘rsatilmaydi.\n\n${page ? `📱 Sahifa (odam uchun):\n${esc(`${page}#k=${k}`)}\n\n` : ''}🤖 JSON (@RegistonBooks_Bot dasturchisi uchun):\n<code>${esc(api)}</code>\nFaqat bitta nashriyot: oxiriga <code>&amp;sup=MarsKitob</code>\n\n⚠️ Havolani faqat ishonchli odamga bering.`, {
    reply_markup: { inline_keyboard: [[ib('🔄 Yangi havola (eskisini bekor qilish)', 'bkf:new')], [ib('⬅️ Kitob buyurtmalari', 'bko:list')]] }
  });
}

async function bookOrdersTop(chatId: number, all = false) {
  let q = admin.from('crm_edu_book_orders').select('*').order('created_at', { ascending: false }).limit(25);
  if (!all) q = q.in('status', ['pending', 'approved']);
  const { data } = await q;
  const list = data || [];
  const pend = list.filter(o => o.status === 'pending').length;
  const rows: any[] = [];
  list.filter(o => o.status === 'pending' || o.status === 'approved').slice(0, 12).forEach(o => rows.push(o.status === 'pending'
    ? [ib(`✅ #${o.id}`, `bko:a:${o.id}`), ib(`❌ #${o.id}`, `bko:r:${o.id}`)]
    : [...(o.out_tx ? [] : [ib(`💸 #${o.id} chiqim`, `bko:o:${o.id}`)]), ib(`📦 #${o.id} tayyor`, `bko:d:${o.id}`)]));
  rows.push([ib(all ? '⏳ Faqat faollari' : '🗂 Hammasi (oxirgi 25)', all ? 'bko:list' : 'bko:all'), ib('📦 Kitoblar ombori', 'om:v')]);
  rows.push([ib('📘 Kitoblar va narxlar (katalog)', 'sup:cat'), ib('➕ Buyurtma berish', 'bkt:tp')]);
  rows.push([ib('💳 Nashriyot qarzlari', 'bkd:all')]);
  if (role() === 'top') rows.push([ib('🔗 RegistonBooks havolasi', 'bkf:get')]);
  await send(chatId, list.length
    ? `📚 <b>Kitob buyurtmalari</b>${all ? '' : ` · faol (${pend} ta kutilmoqda)`}\n\n${list.map(o => orderLine(o, true)).join('\n\n')}`.slice(0, 4000)
    : '📚 Faol kitob buyurtmasi yo‘q.', { reply_markup: { inline_keyboard: rows } });
}
async function bookOrderAction(chatId: number, data: string, from: any) {
  const [, act, idRaw] = data.split(':');
  if (act === 'list') return bookOrdersTop(chatId);
  if (act === 'all') return bookOrdersTop(chatId, true);
  const id = Number(idRaw);
  if (act === 'o') {
    const { data: o } = await admin.from('crm_edu_book_orders').select('*').eq('id', id).maybeSingle();
    if (!o) return void send(chatId, 'Buyurtma topilmadi.');
    if (o.out_tx) return void send(chatId, `ℹ️ #${id} uchun chiqim allaqachon qilingan: ${sum(o.out_amount)}.`);
    if (!['approved', 'ready'].includes(o.status)) return void send(chatId, 'Avval buyurtmani tasdiqlang.');
    await setSession(chatId, 'bk_price', { id });
    return void send(chatId, `💸 <b>#${o.id} · ${esc(o.book)} — ${o.qty} ta</b>\n\nBitta kitob narxini yozing (so‘m):`, { reply_markup: CANCEL_KB });
  }
  if (act === 'y') return bookPayoutExecute(chatId, id, from);
  const status = act === 'a' ? 'approved' : act === 'r' ? 'rejected' : (act === 'd' || act === 'dn') ? 'ready' : '';
  if (!status) return;
  const allowedFrom = status === 'ready' ? ['approved', 'pending'] : ['pending'];
  const by = me()?.full_name || from.first_name || 'Top menejer';
  let stockNote = '';
  if (status === 'ready') {
    // 📦 Ombordan ayirish (bitta buyurtma — bir marta; “dn” — ombordan ayirmasdan)
    const { data: cur } = await admin.from('crm_edu_book_orders').select('*').eq('id', id).maybeSingle();
    if (!cur || !allowedFrom.includes(cur.status)) return void send(chatId, `ℹ️ #${id} buyurtma allaqachon ko‘rib chiqilgan.`);
    const st = act === 'd' ? await stockOf(cur.subject, cur.book) : null;
    if (st) {
      const { data: left, error } = await admin.rpc('crm_book_stock_move', { p_book: st.id, p_delta: -cur.qty, p_kind: 'order', p_order: cur.id, p_note: `Buyurtma #${cur.id} · ${cur.teacher_name}`, p_by: by });
      if (error) return void send(chatId, `⚠️ Omborda yetarli emas: <b>${esc(st.title)}</b> — ${st.qty} ta bor, ${cur.qty} ta kerak.`, { reply_markup: { inline_keyboard: [[ib('➕ Omborga kirim', `om:q:in:${st.id}`)], [ib('Baribir tayyor (ombordan ayirmasdan)', `bko:dn:${cur.id}`)]] } });
      stockNote = `\n📦 Ombordan ayirildi: ${cur.qty} ta · qoldiq: <b>${left}</b>${Number(left) <= st.min_qty ? ' ⚠️ kam qoldi' : ''}`;
      await stockAlert(st, Number(left), from?.id);
    } else if (act === 'd') stockNote = '\nℹ️ Bu kitob omborda ro‘yxatda yo‘q — qoldiqdan ayirilmadi.';
  }
  const { data: o } = await admin.from('crm_edu_book_orders').update({ status, decided_by: by, decided_at: new Date().toISOString() }).eq('id', id).in('status', allowedFrom).select('*').maybeSingle();
  if (!o) return void send(chatId, `ℹ️ #${id} buyurtma allaqachon ko‘rib chiqilgan.`);
  const stA = status === 'approved' ? await stockOf(o.subject, o.book) : null;
  if (status === 'approved' && !o.unit_price) stockNote = stA ? `\n📦 Omborda: <b>${stA.qty}</b> ta${stA.qty < o.qty ? ` — ⚠️ ${o.qty - stA.qty} ta yetishmaydi` : ' ✅ yetadi'}` : '\n📦 Omborda bu kitob yo‘q';
  await send(chatId, `${ORDER_ST[status]}: #${o.id} · ${esc(o.book)} — ${o.qty} ta (${esc(o.teacher_name)})${stockNote}`, status === 'approved' && !o.unit_price ? { reply_markup: { inline_keyboard: [[ib('💸 Edutizim’dan chiqim qilish', `bko:o:${o.id}`)], [ib('📦 Tayyor bo‘lganda bosing', `bko:d:${o.id}`)]] } } : {});
  if (o.unit_price && (status === 'approved' || status === 'rejected')) {
    await notifySupplier(o.supplier, status === 'approved' ? `✅ <b>Buyurtma #${o.id} tasdiqlandi</b>\n📘 ${esc(o.book)} — ${o.qty} ta\n${priceLine(o.qty, o.unit_price)}\n${payLine(o)}\n\nQabul qilsangiz — “✅ Qabul qilindi”, tayyor bo‘lganda — “📦 Tayyor” ni bosing.` : `❌ Buyurtma #${o.id} bekor qilindi (${esc(o.book)} — ${o.qty} ta).`, status === 'approved' ? { reply_markup: { inline_keyboard: supBtns(o) } } : {});
  }
  const msg = status === 'approved' ? `✅ Kitob buyurtmangiz <b>#${o.id}</b> tasdiqlandi.\n📘 ${esc(o.book)} — ${o.qty} ta\nTayyor bo‘lganda xabar beramiz.`
    : status === 'rejected' ? `❌ Kitob buyurtmangiz <b>#${o.id}</b> rad etildi.\n📘 ${esc(o.book)} — ${o.qty} ta\nSavol bo‘lsa, top menejerga yozing.`
    : `📦 Kitob buyurtmangiz <b>#${o.id}</b> tayyor — olib ketishingiz mumkin.\n📘 ${esc(o.book)} — ${o.qty} ta`;
  await send(o.teacher_tg, msg).catch(() => {});
  // Narxli katalog buyurtmasi: tasdiq = Edutizim kassasidan chiqim
  if (status === 'approved' && o.unit_price && o.pay_type === 'debt') await send(chatId, `📅 #${o.id} qarzga yozildi: <b>${sum(o.qty * o.unit_price)}</b> · @${esc(await supplierName(o.supplier))} · muddat <b>${o.due_date ? dmyY(o.due_date) : '—'}</b>\nTo‘laganda: 🏪 Nashriyotlar → 💳 Qarzlari → ✅ To‘landi.`);
  if (status === 'approved' && o.unit_price && !o.out_tx && o.pay_type !== 'debt') {
    await setSession(chatId, 'bk_pay', { id: o.id, price: o.unit_price, amount: o.unit_price * o.qty });
    await bookPayoutExecute(chatId, o.id, from);
  }
}
// 💸 Kitob puli — Edutizim kassasidan chiqim (top menejerning shaxsiy akkaunti bilan, bo'lmasa umumiy)
async function bookPayoutMeta() {
  const meta = await edu('kassaMeta');
  if (!meta.ok) throw new Error(meta.error || 'Edutizim kassasi');
  const out = (meta.types || []).filter((t: any) => t.type === 'payOut');
  const type = out.find((t: any) => /kitob/i.test(t.name)) || out.find((t: any) => /kanstovar/i.test(t.name));
  const method = (meta.methods || []).find((m: any) => /^\s*naqd\s*$/i.test(m.name)) || (meta.methods || [])[0];
  const cashbox = (meta.cashboxes || []).find((c: any) => !c.frozen);
  if (!type || !method || !cashbox) throw new Error('Kassa, “Kitob” chiqim turi yoki to‘lov usuli topilmadi');
  return { type, method, cashbox };
}
async function bookPayoutConfirm(chatId: number, id: number, price: number) {
  const { data: o } = await admin.from('crm_edu_book_orders').select('*').eq('id', id).maybeSingle();
  if (!o || o.out_tx) { await setSession(chatId, null); return void send(chatId, o ? 'Chiqim allaqachon qilingan.' : 'Buyurtma topilmadi.', { reply_markup: menu() }); }
  let m;
  try { m = await bookPayoutMeta(); } catch (e) { return void send(chatId, `⚠️ ${esc((e as Error).message)}`, { reply_markup: menu() }); }
  const amount = price * o.qty;
  await setSession(chatId, 'bk_pay', { id, price, amount });
  await send(chatId, '✅', { reply_markup: menu() });
  await send(chatId, `💸 <b>Edutizim’ga chiqim</b>\n\n🏦 Kassa: ${esc(m.cashbox.name)}\n📂 Tur: <b>${esc(m.type.name)}</b>\n💳 Usul: ${esc(m.method.name)}\n💰 Summa: <b>${sum(amount)}</b> (${o.qty} × ${sum(price)})\n💬 Izoh: Kitob #${o.id}: ${esc(o.book)} × ${o.qty} · ${esc(o.teacher_name)}\n\nTasdiqlaysizmi? Amal Edutizim kassasiga darhol yoziladi.`, {
    reply_markup: { inline_keyboard: [[ib('✅ Chiqim qilish', `bko:y:${id}`), ib('❌ Bekor', 'x')]] }
  });
}
async function bookPayoutExecute(chatId: number, id: number, from: any) {
  const s = await getSession(chatId);
  if (s.step !== 'bk_pay' || s.data.id !== id) return void send(chatId, 'Amal eskirgan — qaytadan “💸 Chiqim” ni bosing.', { reply_markup: menu() });
  await setSession(chatId, 'bk_busy', {});
  const { data: o } = await admin.from('crm_edu_book_orders').select('*').eq('id', id).maybeSingle();
  if (!o || o.out_tx) { await setSession(chatId, null); return void send(chatId, 'Chiqim allaqachon qilingan.', { reply_markup: menu() }); }
  let m;
  try { m = await bookPayoutMeta(); } catch (e) { await setSession(chatId, null); return void send(chatId, `⚠️ ${esc((e as Error).message)}`, { reply_markup: menu() }); }
  const by = from?.username ? '@' + from.username : (from?.first_name || '');
  const r = await edu('kassaPay', { asTg: chatId, kind: 'out', cashboxId: m.cashbox.id, paymentTransactionId: m.type.id, paymentMethodId: m.method.id,
    amount: s.data.amount, comment: `[Bot ${by}] Kitob #${o.id}: ${o.book} × ${o.qty} · ${o.teacher_name}`.slice(0, 200), by });
  await setSession(chatId, null);
  if (!r.ok) return void send(chatId, `⚠️ Kassaga yozilmadi: ${esc(r.error)}`, { reply_markup: menu() });
  await admin.from('crm_edu_book_orders').update({ unit_price: s.data.price, out_amount: s.data.amount, out_tx: r.id || 'ok', out_at: new Date().toISOString(), out_by: me()?.full_name || by, paid_at: new Date().toISOString() }).eq('id', id);
  if (o.pay_type === 'debt') await notifySupplier(o.supplier, `✅ <b>Qarz to‘landi</b> · buyurtma #${o.id}\n📘 ${esc(o.book)} — ${o.qty} ta\n💰 <b>${sum(s.data.amount)}</b>`);
  await sticker(chatId, 'bajarildi');
  const rows: any[] = [];
  if (r.id) rows.push([ib('↩️ Chiqimni bekor qilish', `kx:${r.id}`)]);
  if (o.status !== 'ready') rows.push([ib('📦 Kitob tayyor', `bko:d:${o.id}`)]);
  await send(chatId, `✅ <b>Edutizim kassasiga chiqim yozildi</b>\n#${o.id} · ${esc(o.book)} — ${o.qty} ta\n💰 ${sum(s.data.amount)} · ${esc(m.type.name)}`, { reply_markup: rows.length ? { inline_keyboard: rows } : menu() });
  await notifyOthers(`💸 Kitob chiqimi: #${o.id} · ${esc(o.book)} × ${o.qty} · <b>${sum(s.data.amount)}</b> · ${esc(by)}`, from?.id);
}

async function bookLibrary(chatId: number, data: string) {
  const books = (await getSetting<Record<string, string[]>>('eduBooks', {})) || {};
  const subj = data.endsWith(':N') ? 'Nemis tili' : data.endsWith(':T') ? 'Turk tili' : '';
  if (data === 'bkl:v') return stockView(chatId);
  if (data === 'bkl:old') {
    const txt = [['', 'Nemis tili'], ['', 'Turk tili']].map(([, s]) => `<b>${s}</b>\n${(books[s] || []).map((b, i) => `${i + 1}. ${esc(b)}`).join('\n') || '<i>bo‘sh</i>'}`).join('\n\n');
    return void send(chatId, `📚 <b>Kitoblar ro‘yxati</b> (ustozlar shundan tanlaydi)\n\n${txt}`, { reply_markup: { inline_keyboard: [
      [ib('➕ Nemis tili', 'bkl:add:N'), ib('➕ Turk tili', 'bkl:add:T')], [ib('🗑 Nemis tili', 'bkl:del:N'), ib('🗑 Turk tili', 'bkl:del:T')], [ib('⬅️ Buyurtmalar', 'bko:list')]] } });
  }
  if (data.startsWith('bkl:add:')) { await setSession(chatId, 'bk_lib', { subject: subj }); return void send(chatId, `➕ ${subj} uchun kitob nomini yozing (bir nechta bo‘lsa — har birini yangi qatorda):`, { reply_markup: CANCEL_KB }); }
  if (data.startsWith('bkl:del:')) return void send(chatId, `🗑 ${subj}: qaysi kitobni o‘chiramiz?`, { reply_markup: { inline_keyboard: [...(books[subj] || []).map((b, i) => [ib(`❌ ${b.slice(0, 45)}`, `bkl:rm:${subj === 'Nemis tili' ? 'N' : 'T'}:${i}`)]), [ib('⬅️ Orqaga', 'bkl:v')]] } });
  if (data.startsWith('bkl:rm:')) {
    const [, , c, i] = data.split(':');
    const s = c === 'N' ? 'Nemis tili' : 'Turk tili';
    const arr = [...(books[s] || [])]; arr.splice(Number(i), 1);
    await admin.from('crm_settings').upsert({ key: 'eduBooks', value: { ...books, [s]: arr } });
    return bookLibrary(chatId, 'bkl:v');
  }
}

// =========================================================
// 📦 Kitoblar ombori — qoldiq, kirim, chiqim, inventarizatsiya, tarix (top o'zgartiradi, katta menejer ko'radi)
// =========================================================
const OM_FLAG = new Proxy({} as Record<string, string>, { get: (_t, k) => subjIcon(String(k)) });
// ⚠️ Kitob tugasa yoki kam qolsa — top menejerlarga xabar
async function stockAlert(st: any, left: number, exceptId?: number) {
  if (left > (st.min_qty ?? 5)) return;
  await notifyTops(`${left === 0 ? '🚨 <b>Kitob tugadi</b>' : '⚠️ <b>Kitob kam qoldi</b>'}\n\n${subjIcon(st.subject)} ${esc(st.subject)} · <b>${esc(st.title)}</b>\nQoldiq: <b>${left}</b> ta (minimum ${st.min_qty ?? 5})\n\nYangi partiya kelganda: 📦 Kitoblar ombori → ➕ Kirim`, { reply_markup: { inline_keyboard: [[ib('➕ Kirim qilish', `om:q:in:${st.id}`), ib('📦 Ombor', 'om:v')]] } }, exceptId).catch(() => {});
}
// Fan ro'yxati: Edutizim guruhlari kurslari + ombordagi fanlar
async function stockSubjects(): Promise<string[]> {
  const [{ data: g }, { data: st }] = await Promise.all([admin.from('crm_edu_groups').select('data->course'), admin.from('crm_edu_book_stock').select('subject')]);
  return [...new Set([...(g || []).map((x: any) => { const c = x.course ?? x.data?.course; return c?.name ? subjectOf(c.name) : ''; }).filter(Boolean), ...(st || []).map((x: any) => x.subject)])].sort();
}
const OM_ACT: Record<string, string> = { in: '➕ Kirim', out: '➖ Chiqim', set: '✏️ Sanash (aniq qoldiq)' };
async function stockView(chatId: number) {
  const [{ data: items }, { data: pend }] = await Promise.all([
    admin.from('crm_edu_book_stock').select('*').order('subject').order('title'),
    admin.from('crm_edu_book_orders').select('subject,book,qty').in('status', ['pending', 'approved'])
  ]);
  const list = items || [];
  const reserved = new Map<string, number>();
  (pend || []).forEach((o: any) => { const k = `${o.subject}|${String(o.book).toLowerCase()}`; reserved.set(k, (reserved.get(k) || 0) + o.qty); });
  const bySubj = new Map<string, any[]>();
  list.forEach((b: any) => (bySubj.get(b.subject) || bySubj.set(b.subject, []).get(b.subject)!).push(b));
  const blocks = [...bySubj.entries()].map(([subj, bs]) => `<b>${OM_FLAG[subj] || '📗'} ${esc(subj)}</b>\n` + bs.map((b: any, i: number) => {
    const r = reserved.get(`${b.subject}|${b.title.toLowerCase()}`) || 0;
    return `${i + 1}. ${esc(b.title)} — <b>${b.qty} ta</b>${b.qty <= b.min_qty ? ' ⚠️ kam' : ''}${r ? ` · 📝 buyurtmada ${r}${r > b.qty ? ` (yetishmaydi ${r - b.qty})` : ''}` : ''}`;
  }).join('\n')).join('\n\n');
  const total = list.reduce((a: number, b: any) => a + b.qty, 0);
  const low = list.filter((b: any) => b.qty <= b.min_qty).length;
  const text = list.length
    ? `📦 <b>Kitoblar ombori</b>\n\n${blocks}\n\nJami: <b>${list.length}</b> nom · <b>${total}</b> dona${low ? ` · ⚠️ ${low} tasi kam (≤ min)` : ''}`
    : '📦 <b>Kitoblar ombori</b>\n\nHozircha bo‘sh. “🆕 Yangi kitob” bilan qo‘shing.';
  const rows: any[] = role() === 'top'
    ? [[ib('➕ Kirim', 'om:a:in'), ib('➖ Chiqim', 'om:a:out')], [ib('✏️ Sanash', 'om:a:set'), ib('🆕 Yangi kitob', 'om:new')], [ib('📜 Harakatlar tarixi', 'om:log'), ib('📚 Buyurtmalar', 'bko:list')]]
    : [[ib('📜 Harakatlar tarixi', 'om:log')]];
  await send(chatId, text.slice(0, 4000), { reply_markup: { inline_keyboard: rows } });
}
async function stockLog(chatId: number) {
  const { data } = await admin.from('crm_edu_book_moves').select('*, crm_edu_book_stock(title,subject)').order('created_at', { ascending: false }).limit(20);
  const K: Record<string, string> = { in: '➕', out: '➖', adjust: '✏️', order: '📚' };
  const lines = (data || []).map((m: any) => `${K[m.kind] || '•'} ${dmy(new Date(m.created_at).getTime())} ${hm(m.created_at)} · ${esc(m.crm_edu_book_stock?.title || '?')} <b>${m.delta > 0 ? '+' : ''}${m.delta}</b> → ${m.qty_after}${m.note ? ` · <i>${esc(m.note)}</i>` : ''}${m.by_name ? ` · ${esc(m.by_name)}` : ''}`);
  await send(chatId, lines.length ? `📜 <b>Ombor harakatlari (oxirgi 20)</b>\n\n${lines.join('\n')}` : '📜 Hali harakat yo‘q.', { reply_markup: { inline_keyboard: [[ib('⬅️ Ombor', 'om:v')]] } });
}
async function stockCallback(chatId: number, data: string) {
  const p = data.split(':');
  if (data === 'om:v') return stockView(chatId);
  if (data === 'om:log') return stockLog(chatId);
  if (role() !== 'top') return void send(chatId, '⛔ Omborni faqat top menejer o‘zgartiradi.', { reply_markup: menu() });
  if (p[1] === 'a') {
    const { data: items } = await admin.from('crm_edu_book_stock').select('id,subject,title,qty').order('subject').order('title').limit(40);
    if (!items?.length) return void send(chatId, 'Omborda kitob yo‘q. Avval “🆕 Yangi kitob” qo‘shing.', { reply_markup: { inline_keyboard: [[ib('🆕 Yangi kitob', 'om:new')]] } });
    return void send(chatId, `${OM_ACT[p[2]]} — qaysi kitob?`, { reply_markup: { inline_keyboard: [...items.map((b: any) => [ib(`${OM_FLAG[b.subject] || '📗'} ${b.title.slice(0, 38)} · ${b.qty}`, `om:q:${p[2]}:${b.id}`)]), [ib('⬅️ Ombor', 'om:v')]] } });
  }
  if (p[1] === 'q') {
    const { data: b } = await admin.from('crm_edu_book_stock').select('*').eq('id', Number(p[3])).maybeSingle();
    if (!b) return stockView(chatId);
    await setSession(chatId, 'om_qty', { act: p[2], id: b.id, title: b.title });
    return void send(chatId, `${OM_ACT[p[2]]}: <b>${esc(b.title)}</b> (hozir ${b.qty} ta)\n\n${p[2] === 'set' ? 'Omborda aslida nechta bor? Sonini yozing:' : 'Nechta? Sonini yozing (izoh qo‘shish mumkin: “20 yangi partiya”):'}`, { reply_markup: CANCEL_KB });
  }
  if (data === 'om:new') {
    const subs = [...new Set([...(await stockSubjects()), 'Boshqa'])];
    await setSession(chatId, 'om_new', { subs });
    const btn = subs.slice(0, 20).map((x, i) => ib(`${subjIcon(x)} ${x.slice(0, 24)}`, `om:ns:${i}`));
    const rows: any[] = []; for (let i = 0; i < btn.length; i += 2) rows.push(btn.slice(i, i + 2));
    return void send(chatId, '🆕 Qaysi fan kitobi?', { reply_markup: { inline_keyboard: rows } });
  }
  if (p[1] === 'ns') {
    const s = await getSession(chatId);
    const subject = (s.step === 'om_new' ? s.data.subs?.[Number(p[2])] : null) || 'Boshqa';
    await setSession(chatId, 'om_title', { subject });
    return void send(chatId, `🆕 ${subjIcon(subject)} ${esc(subject)}: kitob nomini yozing:`, { reply_markup: CANCEL_KB });
  }
}
async function stockApply(chatId: number, s: any, text: string) {
  const m = /^\s*(\d{1,4})\s*(.*)$/s.exec(text);
  if (!m) return void send(chatId, 'Sonini raqamda yozing, masalan: 20 yoki “20 yangi partiya”.');
  const n = Number(m[1]), note = m[2].trim().slice(0, 120) || null;
  if (s.data.act !== 'set' && n < 1) return void send(chatId, 'Kamida 1 ta.');
  const by = me()?.full_name || '';
  const args: any = { p_book: s.data.id, p_delta: s.data.act === 'out' ? -n : s.data.act === 'in' ? n : 0, p_kind: s.data.act === 'set' ? 'adjust' : s.data.act, p_note: note, p_by: by };
  if (s.data.act === 'set') args.p_set = n;
  const { data: left, error } = await admin.rpc('crm_book_stock_move', args);
  if (error) return void send(chatId, `⚠️ ${esc(error.message)}`);
  await setSession(chatId, null);
  if (s.data.act !== 'in') { const { data: st } = await admin.from('crm_edu_book_stock').select('*').eq('id', s.data.id).maybeSingle(); if (st) await stockAlert(st, Number(left)); }
  await send(chatId, `✅ ${OM_ACT[s.data.act]}: <b>${esc(s.data.title)}</b>${s.data.act === 'set' ? '' : ` ${s.data.act === 'out' ? '−' : '+'}${n}`} → qoldiq <b>${left}</b> ta`, { reply_markup: menu() });
  return stockView(chatId);
}

// =========================================================
// 🤖 AI yordamchi — Claude (Anthropic API). Faqat o'qiydigan vositalar (rolga qarab) +
// AI montaj: suhbatga yuborilgan rasm/videolardan montaj rejasi → 🎬 Mini App o'zi yig'adi
// =========================================================
const AI_MODEL = 'claude-opus-5-5';
let aiClient: Anthropic | null = null, aiKeyUsed = '';
async function aiClientGet() {
  const key = await getSecret('anthropic_api_key');
  if (!key) return null;
  if (!aiClient || key !== aiKeyUsed) { aiClient = new Anthropic({ apiKey: key, baseURL: 'https://api.anthropic.com', maxRetries: 2, timeout: 120_000 }); aiKeyUsed = key; }
  return aiClient;
}
const stripHtml = (t: string) => String(t || '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const WD_UZ = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
function b64(bytes: Uint8Array) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }
async function tgFileBytes(fileId: string): Promise<Uint8Array | null> {
  const t = await token();
  const f = await tg(t, 'getFile', { file_id: fileId });
  if (!f?.ok) return null;
  const r = await fetch(`https://api.telegram.org/file/bot${t}/${f.result.file_path}`);
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}
async function pendingMedia(tgId: number) {
  const since = new Date(Date.now() - 3 * 3600_000).toISOString();
  const { data } = await admin.from('crm_ai_media').select('*').eq('tg_id', tgId).gte('created_at', since).order('created_at', { ascending: true }).limit(20);
  return data || [];
}

const AI_SYSTEM = `Siz "Registan · Markaz" Telegram botidagi AI yordamchisiz. Registan LC (Qarshi, Globus filiali) o'quv markazi xodimlariga yordam berasiz: top va katta menejer, servis menejerlar, o'qituvchilar va media xodimlari.

Qoidalar:
- Foydalanuvchi qaysi tilda yozsa, o'sha tilda javob bering (odatda o'zbek tilida, lotin yozuvida).
- Javob Telegram'da oddiy matn sifatida ko'rinadi: markdown, jadval, ** yoki # ishlatmang. Qisqa qatorlar, kerak bo'lsa emoji va "•" ro'yxat.
- Raqamlar (o'quvchilar, qarz, kassa, davomat, ustozlar, kitoblar, jadval) faqat vositalardan olinadi — o'zingizdan to'qimang. Vosita xato bersa, shuni ochiq ayting.
- Vositalar faqat o'qiydi. Kassaga kirim/chiqim, SMS, narx o'zgartirish, rol berish kabi amallarni siz qila olmaysiz — bot menyusidagi tegishli tugmani ko'rsating.
- Shaxsiy ma'lumotlarni (telefon, qarz) faqat so'ralganda va kerakli qismini bering.
- Foydalanuvchiga vositada bo'lmagan bo'lim kerak bo'lsa, buni ochiq ayting va menyudagi tugmani tavsiya qiling.

Montaj (create_montage vositasi bor bo'lsa):
- Foydalanuvchi rasm/video yuborib reels, story, post yoki video so'rasa — create_montage chaqiring. Media raqamlari xabarda "[Media N]" bo'lib keladi, rasmlarni ko'rib mazmuniga mos tartib tanlang.
- Odatiy: 9:16 format, rasm 2.5–4 soniya, video bo'lagi 3–8 soniya, jami 15–45 soniya (so'ralmasa). Har klip matni 2–6 so'z, jozibali, xatosiz. Intro sarlavhasi qisqa; outro'da markaz shiori. O'tish: fade yoki slide.
- Post matni (caption) va 5–8 ta mos heshteg ham yozing.
- Vosita chaqirilgandan keyin video serverda avtomatik yasaladi va bir necha daqiqada shu chatga MP4 bo'lib keladi — foydalanuvchiga shuni qisqa ayting. O'zgartirmoqchi bo'lsa (musiqa va h.k.), "✏️ Qo'lda tahrirlash" tugmasi bor.
- Media yuborilmagan bo'lsa, avval rasm yoki video yuborishni so'rang.`;

function aiTools(r: Role, tgId: number, ctx: { project?: string; caption?: string }) {
  const u = me();
  const T: any[] = [];
  const mgr = r === 'top' || r === 'senior', staff = mgr || r === 'service';
  T.push(betaTool({
    name: 'dars_jadvali', description: 'Markazning dars jadvali: guruhlar, soat, xona, ustoz, o‘quvchilar soni. O‘qituvchiga faqat o‘z guruhlari qaytadi.',
    inputSchema: { type: 'object', properties: { kun: { type: 'string', description: 'bugun, ertaga yoki hafta kuni nomi (Dushanba…Shanba); bo‘sh bo‘lsa — butun hafta' } }, additionalProperties: false },
    run: async ({ kun }) => {
      const { data } = await admin.from('crm_edu_groups').select('id,name,data');
      let ls = toLessons(data || []);
      if (r === 'teacher') ls = ls.filter(l => l.teacherId === u?.employee_id);
      const now = new Date(Date.now() + TZ);
      const k = String(kun || '').toLowerCase();
      let wd = -1;
      if (k.startsWith('bugun')) wd = now.getUTCDay(); else if (k.startsWith('ertaga')) wd = (now.getUTCDay() + 1) % 7;
      else { const i = WD_UZ.findIndex(w => k && w.toLowerCase().startsWith(k.slice(0, 3))); if (i >= 0) wd = i; }
      if (wd >= 0) ls = ls.filter(l => l.days.includes(wd + 1));
      return JSON.stringify({ kun: wd >= 0 ? WD_UZ[wd] : 'butun hafta', guruhlar: ls.sort((a, b) => a.start.localeCompare(b.start)).map(l => ({ guruh: l.name, kunlar: daysLabel(l.days), soat: `${l.start}-${l.end}`, xona: l.room, ustoz: l.teacher, kurs: [l.course, l.sub].filter(Boolean).join(' · '), oquvchi: l.students })) });
    }
  }));
  if (staff) {
    T.push(betaTool({
      name: 'oquvchi_qidirish', description: 'Edutizim’dan o‘quvchini ism yoki telefon bo‘yicha topish: guruhlari, balans (manfiy — qarz).',
      inputSchema: { type: 'object', properties: { soz: { type: 'string', description: 'ism, familiya yoki telefon' } }, required: ['soz'], additionalProperties: false },
      run: async ({ soz }) => JSON.stringify((await eduFind(String(soz))).slice(0, 8).map((x: any) => ({ ism: x.name, telefon: x.phone, guruhlar: x.groups, balans: x.balance })))
    }));
    T.push(betaTool({
      name: 'davomat', description: 'Edutizim davomati: kelmagan o‘quvchilar (sababli/sababsiz), guruh, ustoz, mas’ul menejer.',
      inputSchema: { type: 'object', properties: { kun: { type: 'string', enum: ['bugun', 'kecha'] } }, required: ['kun'], additionalProperties: false },
      run: async ({ kun }) => {
        const d0 = dayStart(Date.now()) - (kun === 'kecha' ? DAY : 0);
        const ymd = new Date(d0 + TZ).toISOString().slice(0, 10);
        const res = await edu('absences', { fromDate: `${ymd}T00:00:00.000Z`, toDate: `${ymd}T23:59:59.999Z` });
        if (!res.ok) return JSON.stringify({ xato: res.error });
        const rows = (res.rows || []).filter((x: any) => !x.lessonDate || String(x.lessonDate).slice(0, 10) === ymd);
        return JSON.stringify({ sana: ymd, jami: rows.length, kelmaganlar: rows.slice(0, 80).map((x: any) => ({ ism: x.name, holat: x.state === 'unreasonable' ? 'sababsiz' : 'sababli', guruh: x.group, ustoz: x.teacher, menejer: x.manager, balans: x.balance })) });
      }
    }));
    T.push(betaTool({
      name: 'xavf_ostida', description: 'Ketma-ket 2-3+ dars qoldirgan (notcoming xavfi) o‘quvchilar.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: async () => { const res = await edu('absenceRisk', { days: 21 }); return JSON.stringify(res.ok ? (res.rows || []).slice(0, 60).map((x: any) => ({ ism: x.name, ketma_ket: x.streak, guruh: x.group, ustoz: x.teacher, menejer: x.manager })) : { xato: res.error }); }
    }));
  }
  if (mgr) {
    T.push(betaTool({
      name: 'markaz_statistikasi', description: 'Aktiv o‘quvchilar soni, qarzdorlar soni va jami qarz, oldindan to‘laganlar.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: async () => {
        const all = await allBalances(); const a = all.filter(s => s.active); const debt = a.filter(s => s.balance < 0);
        return JSON.stringify({ aktiv: a.length, aktiv_qarzdorlar: debt.length, aktiv_qarz_jami: -debt.reduce((x, s) => x + s.balance, 0), oldindan_tolagan: a.filter(s => s.balance > 0).length, nofaol_qarz_jami: -all.filter(s => !s.active && s.balance < 0).reduce((x, s) => x + s.balance, 0) });
      }
    }));
    T.push(betaTool({
      name: 'kassa_xarajatlari', description: 'Edutizim kassasi: davr bo‘yicha xarajatlar (kategoriyalar), kirim jami. Naqd inkassaga ko‘chirmalar xarajat emas.',
      inputSchema: { type: 'object', properties: { davr: { type: 'string', enum: ['today', 'week', 'pweek', 'month', 'pmonth'] } }, required: ['davr'], additionalProperties: false },
      run: async ({ davr }) => {
        const meta = await edu('kassaMeta'); if (!meta.ok) return JSON.stringify({ xato: meta.error });
        const rr = range(davr as Period);
        const [out, inc] = await Promise.all([txFor('payOut', rr.from, rr.to, meta.cashboxes || []), txFor('payIn', rr.from, rr.to, meta.cashboxes || [])]);
        const real = out.filter((t: any) => !isMoveOut(t));
        const cats = new Map<string, number>(); real.forEach((t: any) => cats.set(t.category, (cats.get(t.category) || 0) + t.amount));
        return JSON.stringify({ davr: `${dmy(rr.from)}–${dmy(rr.to)}`, xarajat_jami: real.reduce((a: number, t: any) => a + t.amount, 0), kirim_jami: inc.reduce((a: number, t: any) => a + t.amount, 0), kategoriyalar: [...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => ({ kategoriya: k, summa: v })) });
      }
    }));
    T.push(betaTool({
      name: 'naqd_inkassa', description: '“Naqd Inkassa” (Shanba–Juma davri, Juma kuni bankka): yig‘ilgan, to‘lovlar, naqddan ko‘chirma.',
      inputSchema: { type: 'object', properties: { davr: { type: 'string', enum: ['cur', 'prev', 'month', 'pmonth'] } }, required: ['davr'], additionalProperties: false },
      run: async ({ davr }) => stripHtml(await inkassaReport(edu, davr as InkP, Date.now(), true))
    }));
    T.push(betaTool({
      name: 'ustozlar_hisoboti', description: 'Oy bo‘yicha o‘qituvchilar va markaz: oy boshi→hozir aktiv, kelgan, ketgan, konversiya.',
      inputSchema: { type: 'object', properties: { oy: { type: 'string', enum: ['m', 'pm'], description: 'm — bu oy, pm — o‘tgan oy' } }, required: ['oy'], additionalProperties: false },
      run: async ({ oy }) => {
        const rep: any = await teacherReport(oy); if (!rep.ok) return JSON.stringify({ xato: rep.error });
        return JSON.stringify({ davr: rep.label, markaz: rep.center, ustozlar: (rep.teachers || []).map((t: any) => ({ ism: t.name, oy_boshi: t.start, hozir: t.now, kelgan: t.joined?.length, ketgan: t.left?.length, konversiya: t.conversion })) });
      }
    }));
    T.push(betaTool({
      name: 'kitoblar_ombori', description: 'Kitoblar ombori qoldig‘i va faol kitob buyurtmalari.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: async () => {
        const [{ data: st }, { data: ord }] = await Promise.all([admin.from('crm_edu_book_stock').select('subject,title,qty,min_qty'), admin.from('crm_edu_book_orders').select('id,subject,book,qty,status,teacher_name').in('status', ['pending', 'approved'])]);
        return JSON.stringify({ ombor: st || [], faol_buyurtmalar: ord || [] });
      }
    }));
  }
  if (r === 'teacher' && u?.employee_id) {
    T.push(betaTool({
      name: 'mening_natijam', description: 'O‘qituvchining o‘z natijasi: aktiv, kelgan, ketgan, konversiya.',
      inputSchema: { type: 'object', properties: { oy: { type: 'string', enum: ['m', 'pm'] } }, required: ['oy'], additionalProperties: false },
      run: async ({ oy }) => { const rep: any = await teacherReport(oy, u.employee_id); const t = (rep.teachers || []).find((x: any) => x.teacherId === u.employee_id); return JSON.stringify(t ? { davr: rep.label, oy_boshi: t.start, hozir: t.now, kelgan: t.joined.length, ketgan: t.left.length, konversiya: t.conversion, guruhlar: t.groups } : { xato: 'ma’lumot topilmadi' }); }
    }));
  }
  if (['top', 'senior', 'media'].includes(r)) {
    T.push(betaTool({
      name: 'create_montage',
      description: 'Foydalanuvchi yuborgan media (rasm/video) dan video montaj loyihasini tuzadi. Mini App bu rejani o‘zi yig‘adi; foydalanuvchi ko‘rib chiqib eksport qiladi.',
      inputSchema: {
        type: 'object',
        properties: {
          format: { type: 'string', enum: ['916', '11', '169'], description: '916 — Reels/Stories, 11 — Post, 169 — YouTube' },
          transition: { type: 'string', enum: ['none', 'fade', 'slide', 'zoom'] },
          intro_title: { type: 'string', description: 'Intro sarlavhasi (bo‘sh — introsiz)' },
          intro_subtitle: { type: 'string' },
          outro_text: { type: 'string', description: 'Outro qo‘shimcha qatori: telefon yoki manzil (ixtiyoriy)' },
          outro: { type: 'boolean', description: 'Outro (logotip + shior) bo‘lsinmi' },
          clips: {
            type: 'array', minItems: 1, maxItems: 20,
            items: {
              type: 'object',
              properties: {
                media: { type: 'integer', description: '[Media N] raqami' },
                seconds: { type: 'number', description: 'Davomiylik, soniya' },
                trim_start: { type: 'number', description: 'Video uchun boshlanish soniyasi' },
                text: { type: 'string', description: 'Ekrandagi qisqa matn (ixtiyoriy)' },
                text_position: { type: 'string', enum: ['top', 'mid', 'bot'] },
                zoom: { type: 'boolean', description: 'Rasm uchun kattalashish effekti' }
              },
              required: ['media'], additionalProperties: false
            }
          },
          caption: { type: 'string', description: 'Post matni va heshteglar' }
        },
        required: ['format', 'clips'], additionalProperties: false
      },
      run: async (inp) => {
        const media = await pendingMedia(tgId);
        if (!media.length) return 'XATO: foydalanuvchi hali media yubormagan. Undan rasm yoki video yuborishni so‘rang.';
        const bad = inp.clips.filter((c: any) => !media[c.media - 1]);
        if (bad.length) return `XATO: mavjud media raqamlari 1–${media.length}. Noto‘g‘ri: ${bad.map((c: any) => c.media).join(', ')}`;
        const files = media.map((m: any) => ({ file_id: m.file_id, kind: m.kind, duration: m.duration, width: m.width, height: m.height }));
        const plan = { ...inp, clips: inp.clips.map((c: any) => ({ ...c, media: c.media - 1 })) };
        const { data, error } = await admin.from('crm_ai_projects').insert({ tg_id: tgId, plan, files, status: 'queued' }).select('id').single();
        if (error || !data) return 'XATO: loyiha saqlanmadi';
        ctx.project = data.id; ctx.caption = inp.caption || '';
        const total = inp.clips.reduce((a: number, c: any) => a + (Number(c.seconds) || 3), 0);
        return `Loyiha yaratildi va video yasash navbatiga qo‘yildi: ${inp.clips.length} klip, taxminan ${Math.round(total)} soniya. Tayyor MP4 bir necha daqiqada shu chatga avtomatik keladi; xohlasa “✏️ Qo‘lda tahrirlash” tugmasi bilan o‘zgartirishi mumkin.`;
      }
    }));
  }
  return T;
}

// GitHub Actions'dagi renderer'ni darhol ishga tushirish (kalit bo'lmasa — har 5 daqiqada o'zi tekshiradi)
async function renderDispatch(): Promise<boolean> {
  const tok = await getSecret('github_dispatch_token');
  if (!tok) return false;
  const r = await fetch('https://api.github.com/repos/bekmurodovm460-sudo/Registancrm/dispatches', {
    method: 'POST', headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.github+json', 'User-Agent': 'registan-bot', 'Content-Type': 'application/json' },
    body: JSON.stringify({ event_type: 'render' })
  }).catch(() => null);
  if (!r?.ok) console.error('render dispatch', r?.status);
  return !!r?.ok;
}

// 🎤 Ovozli yordamchi: ovozli xabar → Google Gemini (matnga aylantirish) → AI yordamchi / ochiq qadam
const STT_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash'];
// Gemini so'rovi: model band/limit/timeout bo'lsa keyingisiga o'tadi
async function gemCall(models: string[], body: any, timeoutMs = 40_000): Promise<any> {
  const key = await getSecret('gemini_api_key');
  if (!key) throw Object.assign(new Error('no gemini key'), { status: 0 });
  let last: any = null;
  for (const model of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(timeoutMs), body: JSON.stringify(body)
      });
      const j: any = await r.json().catch(() => ({}));
      if (r.ok) return j;
      last = Object.assign(new Error(`gemini ${model} ${r.status}: ${JSON.stringify(j).slice(0, 200)}`), { status: r.status });
      if (![404, 429, 500, 503, 504].includes(r.status)) throw last;
    } catch (e: any) { if (e?.status && ![404, 429, 500, 503, 504].includes(e.status)) throw e; last = e; }
    console.error('gemini fallback', model, String(last).slice(0, 200));
  }
  throw last || new Error('gemini');
}
async function voiceToText(m: any): Promise<{ text?: string; error?: string }> {
  const v = m.voice || m.audio || m.video_note;
  const key = await getSecret('gemini_api_key');
  if (!key) return { error: 'Ovozni tushunish uchun Gemini kaliti kiritilmagan — top menejer CRM → 🤖 Telegram Bot → “Ovozli yordamchi (Gemini)” bo‘limida kiritadi.' };
  if ((v.duration || 0) > 300 || (v.file_size || 0) > 18_000_000) return { error: 'Ovozli xabar juda uzun — 5 daqiqagacha yuboring.' };
  const bytes = await tgFileBytes(v.file_id);
  if (!bytes) return { error: 'Ovozli xabarni Telegramdan yuklab bo‘lmadi.' };
  const mime = m.video_note ? 'video/mp4' : (v.mime_type || 'audio/ogg');
  try {
    const j: any = await gemCall(STT_MODELS, {
      contents: [{ parts: [{ text: "Bu audio yozuvni so'zma-so'z matnga aylantiring. Asosan o'zbek tili (lotin yozuvida yozing), ba'zan rus yoki ingliz so'zlari aralashadi — ularni eshitilgandek yozing. Raqam va summalarni raqam bilan yozing (masalan 500 000). Faqat matnning o'zini qaytaring, izohsiz. Nutq bo'lmasa bo'sh qaytaring." }, { inline_data: { mime_type: mime, data: b64(bytes) } }] }],
      generationConfig: { temperature: 0 }
    }, 15_000);
    const t = String((j.candidates?.[0]?.content?.parts || []).filter((x: any) => !x.thought).map((x: any) => x.text || '').join('')).trim();
    return t ? { text: t.slice(0, 2000) } : { error: 'Ovozli xabarda nutq aniqlanmadi — aniqroq gapirib qayta yuboring.' };
  } catch (e: any) { console.error('stt', String(e)); return { error: e?.status === 429 ? 'Bepul Gemini limiti tugadi, birozdan so‘ng urinib ko‘ring.' : [400, 401, 403].includes(e?.status) ? 'Gemini kaliti noto‘g‘ri — CRM’da yangilang.' : 'Ovozni aniqlab bo‘lmadi — qayta yuboring.' }; }
}

// 🔊 Ovozli javob: AI javobi → Gemini TTS (PCM/WAV) → MP3 → Telegram ovozli xabar
const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts'];
function speechText(t: string) {
  return stripHtml(t).replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>|]/g, '').replace(/\p{Extended_Pictographic}|️|‍/gu, '')
    .replace(/^\s*[-•]\s*/gm, '').replace(/https?:\/\/\S+/g, 'havola').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
}
function pcmFrom(b64data: string, mime: string): { pcm: Int16Array; rate: number } | null {
  const bin = atob(b64data), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  let off = 0, len = u8.length, rate = Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000;
  if (/wav/i.test(mime) && String.fromCharCode(...u8.subarray(0, 4)) === 'RIFF') {
    const dv = new DataView(u8.buffer); let p = 12;
    while (p + 8 <= u8.length) {
      const id = String.fromCharCode(...u8.subarray(p, p + 4)), sz = dv.getUint32(p + 4, true);
      if (id === 'fmt ') rate = dv.getUint32(p + 12, true);
      if (id === 'data') { off = p + 8; len = Math.min(sz, u8.length - off); break; }
      p += 8 + sz + (sz & 1);
    }
    if (!off) return null;
  }
  const n = Math.floor(len / 2), pcm = new Int16Array(n), dv = new DataView(u8.buffer, off, n * 2);
  for (let i = 0; i < n; i++) pcm[i] = dv.getInt16(i * 2, true);
  return { pcm, rate };
}
async function sendVoiceReply(chatId: number, reply: string) {
  try {
    const key = await getSecret('gemini_api_key');
    let t = speechText(reply);
    if (!key || t.length < 2) return;
    if (t.length > 1200) t = t.slice(0, 1200).replace(/[^.!?\n]*$/, '') + ' Batafsil javob yuqorida yozilgan.';
    await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'record_voice' }).catch(() => {});
    let audio: { pcm: Int16Array; rate: number } | null = null;
    for (const model of TTS_MODELS) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({ contents: [{ parts: [{ text: `O'zbek tilida, tabiiy va xushmuomala ohangda, ravon o'qing:\n${t}` }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } })
      });
      const j: any = await r.json().catch(() => ({}));
      const part = (j.candidates?.[0]?.content?.parts || []).find((x: any) => x.inlineData?.data);
      if (r.ok && part) { audio = pcmFrom(part.inlineData.data, part.inlineData.mimeType || ''); if (audio) break; }
      console.error('tts', model, r.status, JSON.stringify(j).slice(0, 200));
    }
    if (!audio?.pcm.length) return;
    const enc = new Mp3Encoder(1, audio.rate, 48), chunks: Uint8Array[] = [];
    for (let i = 0; i < audio.pcm.length; i += 1152) { const b = enc.encodeBuffer(audio.pcm.subarray(i, i + 1152)); if (b.length) chunks.push(new Uint8Array(b)); }
    const fl = enc.flush(); if (fl.length) chunks.push(new Uint8Array(fl));
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    fd.append('duration', String(Math.round(audio.pcm.length / audio.rate)));
    fd.append('voice', new Blob(chunks, { type: 'audio/mpeg' }), 'javob.mp3');
    const res = await fetch(`https://api.telegram.org/bot${await token()}/sendVoice`, { method: 'POST', body: fd });
    if (!res.ok) console.error('sendVoice', res.status, (await res.text()).slice(0, 200));
  } catch (e) { console.error('voice reply', String(e)); }
}

async function aiStart(chatId: number) {
  const key = await getSecret('anthropic_api_key');
  await setSession(chatId, 'ai', {});
  const r = role();
  const ex = r === 'media' ? '• “Yangi guruh ochilgani haqida post yozib ber”\n• Rasm/video yuboring: “15 soniyalik reels qil”'
    : r === 'teacher' ? '• “Bugun qaysi darslarim bor?”\n• “Shu oy konversiyam qanday?”'
    : r === 'service' ? '• “Bugun kim kelmadi va sababi?”\n• “Ali Valiyevning balansi qancha?”'
    : '• “Bu hafta eng katta xarajatlar qaysi?”\n• “Juma kuni bankka qancha topshiriladi?”\n• “Qaysi ustozning konversiyasi past?”\n• Rasm/video yuboring: “Reels qil”';
  await send(chatId, `🤖 <b>AI yordamchi</b> (Claude)\n\nSavolingizni oddiy so‘z bilan yozing yoki 🎤 ovozli xabar yuboring. Markaz ma’lumotlarini o‘zi tekshirib javob beradi.\n\n<b>Masalan:</b>\n${ex}${key ? '' : '\n\n⚠️ Claude API kaliti hali kiritilmagan — top menejer CRM → 🤖 Telegram Bot → “Claude AI yordamchi” bo‘limida kiritadi.'}\n\nChiqish: ❌ Bekor qilish yoki menyudagi istalgan tugma.`, {
    reply_markup: { inline_keyboard: [[ib('🧹 Yangi suhbat', 'ai:new')]] }
  });
  await send(chatId, '✍️ Savolingizni yozing…', { reply_markup: CANCEL_KB });
}

async function aiMedia(chatId: number, m: any) {
  const r = role();
  if (!['top', 'senior', 'media'].includes(r)) return void send(chatId, 'Media bilan montaj faqat top, katta menejer va media xodimlari uchun.');
  let row: any = null;
  if (m.photo?.length) {
    const big = m.photo[m.photo.length - 1];
    const vis = [...m.photo].reverse().find((p: any) => Math.max(p.width, p.height) <= 1280) || m.photo[0];
    row = { kind: 'photo', file_id: big.file_id, vision_file_id: vis.file_id, width: big.width, height: big.height, file_size: big.file_size || null };
  } else if (m.video || (m.document && /^video\//.test(m.document.mime_type || ''))) {
    const v = m.video || m.document;
    if ((v.file_size || 0) > 20 * 1024 * 1024) return void send(chatId, '⚠️ Video 20 MB dan katta — Telegram bot uni yuklab ololmaydi. Qisqaroq yoki siqilgan holda yuboring.');
    row = { kind: 'video', file_id: v.file_id, vision_file_id: v.thumbnail?.file_id || v.thumb?.file_id || null, width: v.width || null, height: v.height || null, duration: v.duration || null, file_size: v.file_size || null };
  } else if (m.document && /^image\//.test(m.document.mime_type || '')) {
    const d = m.document;
    if ((d.file_size || 0) > 20 * 1024 * 1024) return void send(chatId, '⚠️ Rasm 20 MB dan katta.');
    row = { kind: 'photo', file_id: d.file_id, vision_file_id: d.thumbnail?.file_id || d.file_id, file_size: d.file_size || null };
  }
  if (!row) return;
  const list = await pendingMedia(m.from.id);
  if (list.length >= 20) return void send(chatId, '⚠️ 20 tagacha media. “🧹 Yangi suhbat” bilan tozalang.');
  await admin.from('crm_ai_media').insert({ tg_id: m.from.id, ...row });
  if (m.caption) return aiAsk(chatId, m.caption, m.from);
  // Albom bo'lib kelsa — har biriga javob bermaslik uchun faqat birinchisiga
  if (!m.media_group_id || !list.some((x: any) => Date.now() - new Date(x.created_at).getTime() < 4000))
    await send(chatId, `📎 Qabul qilindi (${list.length + 1} ta media). Endi nima qilishni yozing, masalan: “20 soniyalik reels, mavzu — yangi IELTS guruhi”.`);
}

// 🆓 Bepul rejim: Claude balansi tugasa yoki kalit bo'lmasa — Google Gemini (bepul limit) o'sha vositalar bilan javob beradi
const GEM_MODELS = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'];
let claudeDownUntil = 0;
async function geminiAgent(system: string, history: any[], content: any[], tools: any[]): Promise<string> {
  const parts = content.map((c: any) => c.type === 'image' ? { inline_data: { mime_type: c.source.media_type, data: c.source.data } } : { text: String(c.text || '') });
  const contents: any[] = [
    ...history.map((h: any) => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: typeof h.content === 'string' ? h.content : JSON.stringify(h.content) }] })),
    { role: 'user', parts }
  ];
  const decl = tools.map((t: any) => ({ name: t.name, description: t.description, parametersJsonSchema: t.input_schema || t.inputSchema }));
  for (let step = 0; step < 8; step++) {
    const j: any = await gemCall(GEM_MODELS, { systemInstruction: { parts: [{ text: system }] }, contents, ...(decl.length ? { tools: [{ functionDeclarations: decl }] } : {}), generationConfig: { temperature: 0.3 } }, 25_000);
    const cand = j.candidates?.[0], cp: any[] = cand?.content?.parts || [];
    const calls = cp.filter(x => x.functionCall);
    if (!calls.length) return cp.filter(x => !x.thought && x.text).map(x => x.text).join('').trim() || (cand?.finishReason === 'SAFETY' ? 'Kechirasiz, bu so‘rovga javob bera olmayman.' : '');
    contents.push(cand.content);
    const resp: any[] = [];
    for (const c of calls) {
      const t = tools.find((x: any) => x.name === c.functionCall.name);
      let out: any;
      try { out = t ? await t.run(c.functionCall.args || {}) : 'Bunday vosita yo‘q'; } catch (e) { out = 'Xato: ' + String(e); }
      resp.push({ functionResponse: { name: c.functionCall.name, ...(c.functionCall.id ? { id: c.functionCall.id } : {}), response: { result: typeof out === 'string' ? out : JSON.stringify(out) } } });
    }
    contents.push({ role: 'user', parts: resp });
  }
  return 'Javob tayyorlanmadi — savolni soddaroq yozib ko‘ring.';
}

async function aiAsk(chatId: number, text: string, from: any, voice = false) {
  const client = await aiClientGet();
  const hasGem = !!(await getSecret('gemini_api_key'));
  if (!client && !hasGem) return void send(chatId, '⚠️ AI kaliti kiritilmagan. Top menejer CRM → 🤖 Telegram Bot bo‘limida Claude yoki Gemini (bepul) kalitini kiritadi.', { reply_markup: menu() });
  const r = role();
  const today = new Date(Date.now() + TZ).toISOString().slice(0, 10);
  const limit = Number(await getSetting<number>('aiDailyLimit', 60)) || 60;
  const { data: chat } = await admin.from('crm_ai_chats').select('*').eq('tg_id', from.id).maybeSingle();
  const count = chat?.day === today ? chat.day_count : 0;
  if (count >= limit) return void send(chatId, `⏳ Bugungi AI so‘rovlar chegarasi tugadi (${limit} ta). Ertaga qayta urinib ko‘ring.`);
  const history: any[] = Array.isArray(chat?.history) ? chat.history : [];
  // Yangi xabar: sana/rol + media (rasmlar Claude'ga ko'rinadi) + matn
  const media = await pendingMedia(from.id);
  const content: any[] = [{ type: 'text', text: `[Bugun: ${today.split('-').reverse().join('.')}, ${WD_UZ[new Date(Date.now() + TZ).getUTCDay()]} · Foydalanuvchi: ${me()?.full_name || from.first_name || ''} · Rol: ${ROLE_NAME[r] || r}]` }];
  if (['top', 'senior', 'media'].includes(r) && media.length) {
    for (let i = 0; i < media.length; i++) {
      const mm = media[i];
      content.push({ type: 'text', text: `[Media ${i + 1}] ${mm.kind === 'video' ? `video${mm.duration ? `, ${mm.duration} s` : ''}` : 'rasm'}${mm.width ? `, ${mm.width}×${mm.height}` : ''}` });
      if (i < 10 && mm.vision_file_id) {
        const bytes = await tgFileBytes(mm.vision_file_id).catch(() => null);
        if (bytes && bytes.length < 4_500_000) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64(bytes) } });
      }
    }
  }
  content.push({ type: 'text', text });
  const messages: any[] = [...history.slice(-12), { role: 'user', content }];
  // "yozmoqda…" — javob tayyorlanguncha
  const typingTimer = setInterval(() => { typing(chatId).catch(() => {}); }, 4500);
  await typing(chatId);
  const ctx: { project?: string; caption?: string } = {};
  let reply = '';
  let usage = { input: 0, output: 0 };
  let useGem = !client || (hasGem && Date.now() < claudeDownUntil);
  if (!useGem) try {
    const final: any = await client!.beta.messages.toolRunner({
      model: AI_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: [{ type: 'text', text: AI_SYSTEM, cache_control: { type: 'ephemeral' } }],
      tools: aiTools(r, from.id, ctx),
      messages,
      max_iterations: 8
    }).runUntilDone();
    usage = { input: final.usage?.input_tokens || 0, output: final.usage?.output_tokens || 0 };
    reply = (final.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim();
    if (final.stop_reason === 'refusal') reply = 'Kechirasiz, bu so‘rovga javob bera olmayman. Savolni boshqacha yozib ko‘ring.';
    if (!reply) reply = ctx.project ? '🎬 Montaj loyihasi tayyor.' : 'Javob bo‘sh qaytdi — savolni boshqacha yozib ko‘ring.';
  } catch (e) {
    console.error('ai error', e);
    const down = e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message));
    if (hasGem && (down || e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError)) {
      if (down) claudeDownUntil = Date.now() + 30 * 60_000;
      useGem = true;
    } else {
    clearInterval(typingTimer);
    const msg = e instanceof Anthropic.AuthenticationError ? 'Claude API kaliti noto‘g‘ri yoki bekor qilingan — CRM’da yangilang.'
      : e instanceof Anthropic.PermissionDeniedError ? 'Claude akkauntida bu modelga ruxsat yo‘q yoki balans yetarli emas.'
      : e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message) ? 'Claude akkauntida API balansi tugagan. Top menejer platform.claude.com → Plans & Billing bo‘limida balansni to‘ldirsin.'
      : e instanceof Anthropic.RateLimitError ? 'Claude hozir band (limit). Bir daqiqadan so‘ng qayta yozing.'
      : e instanceof Anthropic.APIError ? `Claude xatosi (${e.status}). Birozdan so‘ng urinib ko‘ring.`
      : 'Claude bilan bog‘lanib bo‘lmadi. Birozdan so‘ng urinib ko‘ring.';
    return void send(chatId, `⚠️ ${msg}`);
    }
  }
  if (useGem) {
    try {
      reply = await geminiAgent(AI_SYSTEM, history.slice(-12), content, aiTools(r, from.id, ctx));
      if (!reply) reply = ctx.project ? '🎬 Montaj loyihasi tayyor.' : 'Javob bo‘sh qaytdi — savolni boshqacha yozib ko‘ring.';
    } catch (e: any) {
      clearInterval(typingTimer);
      console.error('gemini ai', String(e));
      return void send(chatId, `⚠️ ${e?.status === 429 ? 'Bepul AI (Gemini) limiti hozircha tugadi — bir necha daqiqadan so‘ng yoki ertaga urinib ko‘ring.' : e?.status === 0 ? 'Gemini kaliti kiritilmagan.' : 'AI javob bera olmadi. Birozdan so‘ng urinib ko‘ring.'}`);
    }
  }
  clearInterval(typingTimer);
  const newHist = [...history, { role: 'user', content: media.length && ['top', 'senior', 'media'].includes(r) ? `[${media.length} ta media yuborilgan] ${text}` : text }, { role: 'assistant', content: reply }].slice(-12);
  await admin.from('crm_ai_chats').upsert({ tg_id: from.id, history: newHist, day: today, day_count: count + 1, input_tokens: (chat?.input_tokens || 0) + usage.input, output_tokens: (chat?.output_tokens || 0) + usage.output, updated_at: new Date().toISOString() });
  const extra: any = {};
  if (ctx.project) {
    const url = await getSetting<string>('eduMontajAppUrl', '');
    if (url) extra.reply_markup = { inline_keyboard: [[{ text: '✏️ Qo‘lda tahrirlash', web_app: { url: `${url}?p=${ctx.project}` } }]] };
    const fast = await renderDispatch();
    reply += `\n\n🎬 Video yasalmoqda… ${fast ? '1–3 daqiqada' : '5–10 daqiqada'} tayyor MP4 shu chatga keladi.`;
  }
  const parts = reply.match(/[\s\S]{1,3900}(?=\n|$)|[\s\S]{1,3900}/g) || [reply];
  for (let i = 0; i < parts.length; i++) await tg(await token(), 'sendMessage', { chat_id: chatId, text: parts[i], ...(i === parts.length - 1 ? extra : {}) });
  if (voice) await sendVoiceReply(chatId, reply);
}

// =========================================================
// 📑 Hisobotlar — rahbar uchun yagona joy (avtomatik: kunlik 20:00, haftalik dushanba, oylik 1-sana, Juma inkassa)
// =========================================================
async function reportsHub(chatId: number) {
  await send(chatId,
    '📑 <b>Hisobotlar</b>\n\n<b>Avtomatik shu chatga keladi:</b>\n🌙 Har kuni 20:00 — kunlik hisobot (kassa, davomat, menejerlar izohi)\n📅 Dushanba 09:00 — o‘tgan hafta yakuni\n🗓 Har oy 1-sanasi 09:00 — o‘tgan oy yakuni\n🏦 Juma 09:00 — bankka topshiriladigan naqd inkassa\n\n<b>Hozir ko‘rish:</b>', {
      reply_markup: { inline_keyboard: [
        [ib('🌙 Bugun', 'rp:day'), ib('📅 Bu hafta', 'rp:week')],
        [ib('🗓 Bu oy', 'rp:month'), ib('🗓 O‘tgan oy', 'rp:pmonth')],
        [ib('💵 Naqd inkassa', 'ink:cur'), ib('🧾 Xarajatlar', 'ex:week')],
        [ib('📈 Statistika', 'go:stat'), ib('👩‍🏫 O‘qituvchilar', 'go:ustoz')],
        [ib('🎧 Menejerlar', 'go:mgr'), ib('⚠️ Xavf ostida', 'go:xavf')]
      ] }
    });
}

type RepP = 'day' | 'week' | 'month' | 'pmonth' | 'pweek' | 'hub';
/** Markaz yakuniy hisoboti (HTML). Faqat o'qiydi. */
async function summaryReport(p: RepP): Promise<string> {
  if (p === 'hub') return '📑 Hisobotlar: /hisobot';
  const per: Period = p === 'day' ? 'today' : (p as Period);
  const rr = range(per);
  const title = { day: '🌙 Kunlik hisobot', week: '📅 Haftalik hisobot', pweek: '📅 Haftalik yakun', month: '🗓 Oylik hisobot', pmonth: '🗓 Oylik yakun' }[p];
  const L: string[] = [`<b>${title}</b> · ${dmy(rr.from)}–${dmy(rr.to)}`, ''];
  // 💰 Kassa
  try {
    const meta = await edu('kassaMeta');
    if (!meta.ok) throw new Error(meta.error);
    const inc = await txFor('payIn', rr.from, rr.to, meta.cashboxes || []);
    const out = await txFor('payOut', rr.from, rr.to, meta.cashboxes || []);
    const pinc = await txFor('payIn', rr.prev.from, rr.prev.to, meta.cashboxes || []).catch(() => []);
    const realOut = out.filter((t: any) => !isMoveOut(t));
    const incIn = inc.filter((t: any) => !/inkassa/i.test(t.method || '') || t.category !== '—');
    const sIn = incIn.reduce((a: number, t: any) => a + t.amount, 0), sOut = realOut.reduce((a: number, t: any) => a + t.amount, 0);
    const sPrev = pinc.reduce((a: number, t: any) => a + t.amount, 0);
    const byM = new Map<string, number>(); incIn.forEach((t: any) => { const k = String(t.method || '—').replace(/\s*"\s*[\d.]+%\s*"\s*/g, '').trim(); byM.set(k, (byM.get(k) || 0) + t.amount); });
    const cats = new Map<string, number>(); realOut.forEach((t: any) => cats.set(t.category, (cats.get(t.category) || 0) + t.amount));
    L.push(`💰 <b>Kassa</b>\n   Kirim: <b>${mln(sIn)}</b>${delta(sIn, sPrev)} · ${incIn.length} ta to‘lov\n   ${[...byM.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${esc(k)} ${mln(v)}`).join(' · ')}\n   Xarajat: <b>${mln(sOut)}</b> · Sof: <b>${mln(sIn - sOut)}</b>` +
      (cats.size ? `\n   Eng katta xarajatlar: ${[...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${esc(k)} ${mln(v)}`).join(', ')}` : ''));
  } catch (e) { L.push(`💰 Kassa: ⚠️ ${esc((e as Error).message)}`); }
  // 👤 Individual — naqd, Edutizim kassasiga kirmaydi (alohida qator)
  try {
    const [it, ic] = await Promise.all([indTotals(rr.from, rr.to), indCharged(rr.from, rr.to)]);
    if (it.n || ic.n) L.push(`👤 <b>Individual</b> (naqd, Edutizim’dan tashqari): to‘lov <b>${mln(it.sum)}</b> · ${it.n} ta\n   📚 Darslardan yechildi ${mln(ic.sum)} (${ic.n} dars) · 👩‍🏫 ustozlarga ${mln(ic.teacher)} · 🏫 markaz ${mln(ic.center)}`);
  } catch { /* ixtiyoriy */ }
  // 💵 Inkassa (hafta / oy)
  if (p !== 'day') {
    try { const ink = stripHtml(await inkassaReport(edu, p === 'week' ? 'cur' : p === 'pweek' ? 'prev' : p as InkP, Date.now(), true)).split('\n').filter(x => /topshiriladigan|Jami yig|To‘g‘ridan|ko‘chirilgan|Adashib/.test(x)).map(x => '   ' + x.trim()); if (ink.length) L.push('', '💵 <b>Naqd inkassa</b>', ...ink.map(esc)); } catch { /* ixtiyoriy */ }
  }
  // 👥 O'quvchilar va qarz
  try {
    const all = await allBalances(); const a = all.filter(s => s.active); const debt = a.filter(s => s.balance < 0);
    L.push('', `👥 <b>O‘quvchilar</b>\n   Aktiv: <b>${a.length}</b> · qarzdor: ${debt.length} (${mln(-debt.reduce((x, s) => x + s.balance, 0))})`);
  } catch { /* ixtiyoriy */ }
  // 🆕 Oy bo'yicha o'sish va konversiya (oy hisobotlarida)
  if (p === 'month' || p === 'pmonth') {
    const rep: any = await teacherReport(p === 'month' ? 'm' : 'pm').catch(() => null);
    const c = rep?.center;
    if (c) L.push(`   Oy boshida ${c.start} → ${p === 'month' ? 'hozir' : 'oy oxirida'} ${c.now} (${c.delta >= 0 ? '+' : ''}${c.delta})\n   ➕ Kelgan: ${c.joined} · ➖ Ketgan: ${c.left} · 🆕 Yangi: ${c.newStudents}\n   🔁 Konversiya: <b>${c.conversion ?? '—'}%</b> (${c.converted}/${c.trials})`);
  }
  // 📅 Davomat (kunlik)
  if (p === 'day') {
    try {
      const ymd = new Date(dayStart(Date.now()) + TZ).toISOString().slice(0, 10);
      const res = await edu('absences', { fromDate: `${ymd}T00:00:00.000Z`, toDate: `${ymd}T23:59:59.999Z` });
      const rows = (res.rows || []).filter((x: any) => !x.lessonDate || String(x.lessonDate).slice(0, 10) === ymd);
      L.push('', `📅 <b>Davomat</b>: kelmaganlar <b>${rows.length}</b> (🔴 sababsiz ${rows.filter((x: any) => x.state === 'unreasonable').length})`);
    } catch { /* ixtiyoriy */ }
  }
  // ⚠️ Xavf va 📦 ombor
  try { const rk = await edu('absenceRisk', { days: 21 }); if (rk.ok) L.push(`⚠️ Notcoming xavfi: <b>${(rk.rows || []).length}</b> ta (3+ dars: ${(rk.rows || []).filter((x: any) => x.streak >= 3).length})`); } catch { /* */ }
  try { const { data: st } = await admin.from('crm_edu_book_stock').select('title,qty,min_qty'); const low = (st || []).filter((b: any) => b.qty <= b.min_qty); if (low.length) L.push(`📦 Kam qolgan kitoblar: ${low.slice(0, 5).map((b: any) => `${esc(b.title)} (${b.qty})`).join(', ')}`); } catch { /* */ }
  L.push('', '<i>Batafsil: 📑 Hisobotlar · 💵 Naqd inkassa · 🧾 Xarajatlar · 👩‍🏫 O‘qituvchilar</i>');
  return L.join('\n').slice(0, 4000);
}
// 📱 Rahbarga SMS — qisqa, qat'iy shablonda (Eskiz shablon tasdig'i uchun)
const OY_UZ = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const smsM = (n: number) => `${(Math.round(n / 100_000) / 10).toString().replace('.', ',')} mln so'm`;
async function smsReportText(kind: 'day' | 'week' | 'month' | 'inkassa'): Promise<string> {
  if (kind === 'inkassa') {
    const c = cycleOf(Date.now());
    const tx = await inkTx(edu, c.from, Math.min(Date.now(), c.to));
    const total = inkNet(tx);
    return `Registan LC: ${dmy(c.bank)} Juma kuni bankka topshiriladigan naqd inkassa ${sum(total).replace('so‘m', "so'm")}.`;
  }
  const per: Period = kind === 'day' ? 'today' : kind === 'week' ? 'pweek' : 'pmonth';
  const rr = range(per);
  const meta = await edu('kassaMeta');
  let kirim = 0, xarajat = 0;
  if (meta.ok) {
    const inc = await txFor('payIn', rr.from, rr.to, meta.cashboxes || []).catch(() => []);
    const out = await txFor('payOut', rr.from, rr.to, meta.cashboxes || []).catch(() => []);
    kirim = inc.filter((t: any) => !/inkassa/i.test(t.method || '') || t.category !== '—').reduce((a: number, t: any) => a + t.amount, 0);
    xarajat = out.filter((t: any) => !isMoveOut(t)).reduce((a: number, t: any) => a + t.amount, 0);
  }
  const aktiv = (await allBalances().catch(() => [])).filter((s: any) => s.active).length;
  if (kind === 'day') {
    const ymd = new Date(dayStart(Date.now()) + TZ).toISOString().slice(0, 10);
    const res = await edu('absences', { fromDate: `${ymd}T00:00:00.000Z`, toDate: `${ymd}T23:59:59.999Z` });
    const k = (res.rows || []).filter((x: any) => !x.lessonDate || String(x.lessonDate).slice(0, 10) === ymd).length;
    return `Registan LC ${dmy(rr.from)}: kirim ${smsM(kirim)}, xarajat ${smsM(xarajat)}, kelmagan ${k} ta, aktiv o'quvchi ${aktiv} ta.`;
  }
  if (kind === 'week') return `Registan LC ${dmy(rr.from)}-${dmy(rr.to)} hafta: kirim ${smsM(kirim)}, xarajat ${smsM(xarajat)}, aktiv o'quvchi ${aktiv} ta.`;
  const c: any = (await teacherReport('pm').catch(() => null) as any)?.center || {};
  return `Registan LC ${OY_UZ[new Date(rr.from + TZ).getUTCMonth()]} oyi: kirim ${smsM(kirim)}, xarajat ${smsM(xarajat)}, o'quvchilar ${c.start ?? '-'}->${c.now ?? aktiv}, konversiya ${c.conversion ?? '-'}%.`;
}
async function smsReport(kind: 'day' | 'week' | 'month' | 'inkassa') {
  const text = await smsReportText(kind);
  return { text, ...(await smsDirectors(text)) };
}

/** Avtomatik hisobot: rahbar(lar) va top menejerlarning shaxsiy chatiga */
async function sendAutoReport(kind: 'week' | 'month') {
  const text = await summaryReport(kind === 'week' ? 'pweek' : 'pmonth');
  const { data: dirs } = await admin.from('crm_edu_bot_users').select('tg_id').eq('role', 'director');
  const grp = await getSetting<number | null>('reportsChatId', null);
  const ids = [...new Set([...(dirs || []).map((d: any) => String(d.tg_id)), ...(await topIds()), ...(grp ? [String(grp)] : [])])];
  let sent = 0;
  for (const id of ids) { const r = await send(id, text, { reply_markup: { inline_keyboard: [[ib('📑 Hisobotlar', 'rp:hub')]] } }).catch(() => null); if (r?.ok) sent++; }
  const sms = await smsReport(kind).catch(e => ({ error: String(e) }));
  return { sent, recipients: ids.length, sms };
}

// 🎬 Video montaj Mini App (telefonning o'zida montaj; tayyor video shu chatga keladi)
async function mediaOpen(chatId: number) {
  const url = await getSetting<string>('eduMontajAppUrl', '');
  if (!url) return void send(chatId, '⚠️ Video montaj ilovasi hali sozlanmagan.', { reply_markup: menu() });
  await send(chatId,
    '🎬 <b>Video montaj</b>\n\n1️⃣ Format: 9:16 Reels/Stories · 1:1 Post · 16:9\n2️⃣ Rasm va videolarni qo‘shing — videoni kesing, rasm davomiyligini tanlang\n3️⃣ Matn, o‘tish effekti, logotip, intro/outro, musiqa\n4️⃣ “Tayyorlash” — video shu chatga MP4 bo‘lib keladi\n\n<i>Tayyorlash video uzunligicha davom etadi (90 soniyagacha) — shu vaqt ilovani yopmang.</i>',
    { reply_markup: { inline_keyboard: [[{ text: '🎬 Montajni ochish', web_app: { url } }]] } });
}

// 🗓 Dars jadvali PDF — Edutizim guruhlaridan; "🔄 Yangilash" avval Edutizim'dan qayta o'qiydi
const WD_LONG = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
async function scheduleSend(chatId: number, refresh: boolean, all = false) {
  if (refresh) {
    await send(chatId, '⏳ Edutizim’dan guruhlar qayta o‘qilmoqda… (30–60 soniya)');
    const r = await edu('sync');
    if (!r.ok) await send(chatId, `⚠️ Yangilab bo‘lmadi: ${esc(r.error)}. Oxirgi saqlangan holat yuboriladi.`);
  }
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'upload_document' }).catch(() => {});
  const { data: rows, error } = await admin.from('crm_edu_groups').select('id,name,data,synced_at');
  if (error) return void send(chatId, `⚠️ ${esc(error.message)}`, { reply_markup: menu() });
  const lessons = toLessons(rows || []);
  const synced = Math.max(0, ...(rows || []).map((x: any) => new Date(x.synced_at).getTime() || 0));
  const d = new Date(synced + TZ);
  const stamp = synced ? `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} holatiga` : '';
  const u = me();
  const own = role() === 'teacher' && !all;
  if (own && !u?.employee_id) return void send(chatId, '⚠️ Edutizim’dagi o‘qituvchi profilingiz topilmadi. Top menejerga murojaat qiling.', { reply_markup: menu() });
  let pdf;
  try { pdf = await schedulePdf(lessons, { stamp, teacherId: own ? u.employee_id : undefined, title: own ? (u.full_name || '') : undefined }); }
  catch (e) { return void send(chatId, `⚠️ PDF tayyorlanmadi: ${esc((e as Error).message)}`, { reply_markup: menu() }); }
  // Bugungi kun: Edutizim'da 1 = Yakshanba
  const today = new Date(Date.now() + TZ).getUTCDay() + 1;
  const mine = own ? lessons.filter(l => l.teacherId === u.employee_id) : lessons;
  const todayN = mine.filter(l => l.days.includes(today)).length;
  const todayKind = today === 1 ? 'dam olish kuni' : [...new Set(mine.filter(l => l.days.includes(today)).map(l => daysLabel(l.days)))].map(k => k === 'Du·Ch·Ju' ? 'Toq kunlar' : k === 'Se·Pa·Sh' ? 'Juft kunlar' : k).join(', ');
  const caption = `🗓 Dars jadvali${own ? ' · ' + (u.full_name || '') : ''}\n${stamp ? '📌 ' + stamp + ' (Edutizim, har soatda yangilanadi)\n' : ''}` +
    `${pdf.groups} guruh · ${pdf.patterns} xil kun tartibi${pdf.conflicts ? ` · ⚠️ ${pdf.conflicts} ta xona to‘qnashuvi (qizil)` : ''}\n` +
    `Bugun (${WD_LONG[today - 1]}): ${todayN} ta dars${todayKind ? ' — ' + todayKind : ''}`;
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('document', new Blob([pdf.bytes as BlobPart], { type: 'application/pdf' }), `Dars_jadvali_${stamp.slice(0, 10).replace(/\./g, '-') || 'joriy'}.pdf`);
  form.append('caption', caption);
  const kb = [[{ text: '🔄 Yangilash (Edutizim’dan hozir)', callback_data: 'sch:r' }]];
  if (own) kb.push([{ text: '🏫 Butun markaz jadvali', callback_data: 'sch:a' }], [{ text: '✍️ Jadvalni to‘ldirish', callback_data: 'dj:s' }, { text: '📄 Mening jadvalim', callback_data: 'dj:me' }]);
  else if (['top', 'senior', 'service'].includes(role())) kb.push([{ text: '👩‍🏫 Globus — ustozlar jadvali (PDF)', callback_data: 'dj:m' }], [{ text: '🇬🇧 Unit testlar (7 kun)', callback_data: 'eng:rec' }]);
  form.append('reply_markup', JSON.stringify({ inline_keyboard: kb }));
  const res = await tg(await token(), 'sendDocument', form);
  if (!res?.ok) await send(chatId, `⚠️ Fayl yuborilmadi: ${esc(res?.description || '')}`, { reply_markup: menu() });
}

// 💵 Naqd inkassa (Shanba–Juma davri, Juma kuni bankka) — hisob _shared/inkassa.ts da
async function inkassa(chatId: number, p0: string = 'cur') {
  const p = (({ week: 'cur', pweek: 'prev' } as Record<string, InkP>)[p0] || p0) as InkP;
  if (!P_INK[p]) return;
  await typing(chatId);
  let text: string;
  try { text = await inkassaReport(edu, p); } catch (e) { return void send(chatId, `⚠️ Kassa tarixini olib bo‘lmadi: ${esc((e as Error).message)}`, { reply_markup: menu() }); }
  // 👤 Individual naqd — Edutizim'dagi inkassa summasiga qo'shilmaydi, alohida blok
  const per = inkPeriod(p);
  const [it, ic] = await Promise.all([indTotals(per.from, per.to).catch(() => null), indCharged(per.from, per.to).catch(() => null)]);
  if (it?.n) {
    const add = `\n\n👤 <b>Individual naqd</b> (Edutizim’dan tashqari — yuqoridagi summaga qo‘shilmagan): <b>${sum(it.sum)}</b> · ${it.n} ta${ic?.n ? `\n   📚 Shu davrda darslardan yechildi ${sum(ic.sum)}: 👩‍🏫 ustozlar ulushi ${sum(ic.teacher)} · 🏫 markaz ${sum(ic.center)}` : ''}`;
    if (text.length + add.length <= 4090) text += add; else await send(chatId, add.trim());
  }
  const b = (x: InkP) => ib((x === p ? '• ' : '') + P_INK[x], `ink:${x}`);
  await send(chatId, text, { reply_markup: { inline_keyboard: [[b('cur'), b('prev')], [b('month'), b('pmonth')], [b('w8')], [ib('🏦 Bankka topshirdim', 'inkd:new'), ib('🧾 Cheklar', 'inkd:all')], ...(await kassaAppRow())] } });
}

// =========================================================
// 🏦 Inkassa bankka topshirildi → tasdiqlash: summa → sana → Google Sheet (majburiy, bot tekshiradi) → chek rasmi
// 🧾 Haftalik ko'rinish (cheklari bilan) va kiritilmagan haftalarni keyin kiritish
// =========================================================
const INK_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1eWVXYafmDg-4PigKbkVH6R4zJnkTsLBQbbaxqu4q42Y/edit?gid=0#gid=0';
async function inkSheetCfg() {
  const url = String((await getSetting<string>('inkSheetUrl', INK_SHEET_URL)) || INK_SHEET_URL);
  const id = url.match(/\/d\/([A-Za-z0-9_-]{20,})/)?.[1] || '';
  const gid = url.match(/gid=(\d+)/)?.[1] || '0';
  const branch = String((await getSetting<string>('inkSheetBranch', 'Qarshi Globus')) || 'Qarshi Globus');
  const hook = (await getSetting<{ url?: string; secret?: string } | null>('inkSheetHook', null)) || null;
  return { url, csv: id ? `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}` : '', branch, hook: hook?.url ? hook : null };
}
function parseCsv(t: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows;
}
const numOf = (s: unknown) => { const t = String(s ?? '').trim(); const d = t.replace(/[^\d]/g, ''); return d ? (/^-/.test(t) ? -1 : 1) * Number(d) : null; };
const normName = (s: unknown) => String(s ?? '').toLowerCase().replace(/[ʻʼ‘’'`´\s\-]/g, '');
// Sheet'dagi filial qatori: Holati, farq, "Filiallar topshirdi" (jami)
async function inkSheetRow(): Promise<{ ok: boolean; total?: number | null; diff?: number | null; status?: string; note?: string; error?: string }> {
  const c = await inkSheetCfg();
  if (!c.csv) return { ok: false, error: 'Sheet havolasi noto‘g‘ri' };
  try {
    const r = await fetch(c.csv + `&_=${Date.now()}`, { redirect: 'follow' });
    const txt = await r.text();
    if (!r.ok || /<html/i.test(txt.slice(0, 200))) return { ok: false, error: `Sheet ochilmadi (${r.status}) — “Havolaga ega hamma ko‘ra oladi” bo‘lishi kerak` };
    const rows = parseCsv(txt);
    const h = rows.find(x => x.some(v => /filial/i.test(v)) && x.some(v => /holat/i.test(v))) || [];
    const ix = (re: RegExp, d: number) => { const i = h.findIndex(v => re.test(v)); return i >= 0 ? i : d; };
    const iName = ix(/^\s*filial\s*$/i, 2), iSt = ix(/holat/i, 4), iTot = ix(/topshir/i, 6), iNote = ix(/izoh/i, 7);
    const row = rows.find(x => normName(x[iName]) === normName(c.branch)) || rows.find(x => x.some(v => normName(v) === normName(c.branch)));
    if (!row) return { ok: false, error: `Sheet'da “${c.branch}” qatori topilmadi` };
    return { ok: true, total: numOf(row[iTot]), diff: numOf(row[iSt + 1]), status: String(row[iSt] || '').trim(), note: String(row[iNote] || '').trim() };
  } catch (e) { return { ok: false, error: String((e as Error).message || e).slice(0, 120) }; }
}
const sheetState = (r: any) => r?.ok ? `📊 Sheet · <b>${esc((r as any).branch || '')}</b>topshirgan: <b>${r.total != null ? sum(r.total) : '—'}</b> · holati: <b>${esc(r.status || '—')}</b>${r.diff ? ` (${r.diff > 0 ? '+' : '−'}${sum(Math.abs(r.diff))})` : ''}` : `⚠️ Sheet: ${esc(r?.error || 'o‘qib bo‘lmadi')}`;
// Inkassa davrlari (Shanba–Juma, Juma bankka) — oxirgi 8 tasi, Edutizim bo'yicha summasi
const isoD = (ms: number) => new Date(ms + TZ).toISOString().slice(0, 10);
const cycFromIso = (iso: string) => new Date(iso + 'T00:00:00Z').getTime() - TZ;
// [0] — joriy davr (hali Juma kelmagan bo'lishi mumkin), keyingilari — o'tganlar
function lastCycles(n = 8) {
  const c = cycleOf(Date.now());
  return Array.from({ length: n }, (_, k) => ({ from: c.from - k * 7 * DAY, to: c.to - k * 7 * DAY, bank: c.bank - k * 7 * DAY }));
}
const cycOpen = (c: { bank: number }) => Date.now() < c.bank; // Juma hali kelmagan
async function inkExpected(cycles: { from: number; to: number }[]) {
  const from = Math.min(...cycles.map(c => c.from)), to = Math.min(Date.now(), Math.max(...cycles.map(c => c.to)));
  const tx = await inkTx(edu, from, to);
  const m = new Map<string, number>();
  for (const t of tx) if (t.type === 'payIn' || isInkRev(t)) { const k = isoD(cycleOf(new Date(t.date).getTime()).from); m.set(k, (m.get(k) || 0) + (t.type === 'payIn' ? t.amount : -t.amount)); }
  return m;
}
const cycLabel = (c: { from: number; bank: number }) => `${dmy(c.from)}–${dmy(c.bank)}`;
function parsePast(t: string): string | null {
  const m = String(t).trim().match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/);
  if (!m) return null;
  const today = new Date(Date.now() + TZ); const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : today.getUTCFullYear();
  const d = Number(m[1]), mo = Number(m[2]);
  let dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCDate() !== d || dt.getUTCMonth() !== mo - 1) return null;
  if (!m[3] && dt.getTime() > t0) dt = new Date(Date.UTC(--y, mo - 1, d));
  if (dt.getTime() > t0) return null;
  return dt.toISOString().slice(0, 10);
}

async function inkdStart(chatId: number, cycleIso?: string) {
  await typing(chatId);
  const cyc = lastCycles(8);
  const c = cycleIso ? cyc.find(x => isoD(x.from) === cycleIso) || cycleOf(cycFromIso(cycleIso)) : (cycOpen(cyc[0]) ? cyc[1] : cyc[0]);
  let expected = 0;
  try { expected = (await inkExpected([c])).get(isoD(c.from)) || 0; } catch { /* Edutizim javob bermasa — summa qo'lda */ }
  const { data: prev } = await admin.from('crm_edu_inkassa_deposits').select('amount').eq('cycle_from', isoD(c.from));
  const done = (prev || []).reduce((a: number, x: any) => a + Number(x.amount), 0);
  const sh = await inkSheetRow();
  const d = { cycleFrom: isoD(c.from), bankDate: isoD(c.bank), expected, sheetBefore: sh.ok ? sh.total ?? null : null };
  await setSession(chatId, 'inkd_amt', d);
  const left = Math.max(0, expected - done);
  await send(chatId, `🏦 <b>Inkassa bankka topshirildi</b>\n📅 Davr: <b>${cycLabel(c)}</b> (Juma ${dmy(c.bank)})\n💵 Edutizim bo‘yicha: <b>${sum(expected)}</b>${done ? `\n✅ Shu davrga avval topshirilgan: ${sum(done)}` : ''}\n${sheetState({ ...sh, branch: (await inkSheetCfg()).branch + ' · ' })}\n\nQancha topshirdingiz? Tugmani bosing yoki summani yozing:`, {
    reply_markup: { inline_keyboard: [...(left ? [[ib(`✅ ${sum(left)}`, `inkd:a:${left}`)]] : []), [ib('📅 Boshqa hafta', 'inkd:wk'), ib('❌ Bekor', 'x')]] }
  });
}
async function inkdAskDate(chatId: number, d: any) {
  await setSession(chatId, 'inkd_date', d);
  const b = (k: number, l: string) => ib(`${l} · ${dmyY(isoD(Date.now() - k * DAY))}`, `inkd:d:${isoD(Date.now() - k * DAY)}`);
  const bank = d.bankDate <= isoD(Date.now()) ? [ib(`Juma · ${dmyY(d.bankDate)}`, `inkd:d:${d.bankDate}`)] : [];
  await send(chatId, `💵 <b>${sum(d.amount)}</b>\n\n📅 Bankka qachon topshirildi? Tanlang yoki sanani yozing (masalan: <b>27.11</b>):`, { reply_markup: { inline_keyboard: [[b(0, 'Bugun'), b(1, 'Kecha')], ...(bank.length ? [bank] : [])] } });
}
async function inkdAskSheet(chatId: number, d: any, warn = '') {
  const c = await inkSheetCfg();
  await setSession(chatId, 'inkd_sheet', d);
  await send(chatId, `${warn ? warn + '\n\n' : ''}📊 <b>Google Sheet'ga kiriting — majburiy</b>\nFilial: <b>${esc(c.branch)}</b> · summa <b>${sum(d.amount)}</b> · ${dmyY(d.depositDate)}\n\n1) “📊 Sheetni ochish” → ma’lumotni kiriting\n2) “✅ Kiritdim — tekshirish” — bot sheet'da “${esc(c.branch)}” topshirgan summasi oshganini tekshiradi.`, {
    reply_markup: { inline_keyboard: [[{ text: '📊 Sheetni ochish', url: c.url }], ...(c.hook ? [[ib('📤 Bot o‘zi sheetga kiritsin', 'inkd:hook')]] : []), [ib('✅ Kiritdim — tekshirish', 'inkd:chk')], [ib('❌ Bekor', 'x')]] }
  });
}
async function inkdCheck(chatId: number, d: any) {
  await typing(chatId);
  const sh = await inkSheetRow();
  if (!sh.ok) {
    await setSession(chatId, 'inkd_sheet', { ...d, sheetErr: sh.error });
    return void send(chatId, `⚠️ Sheet'ni tekshirib bo‘lmadi: ${esc(sh.error || '')}`, { reply_markup: { inline_keyboard: [[ib('🔁 Qayta tekshirish', 'inkd:chk')], [ib('⚠️ Tekshiruvsiz davom etish', 'inkd:skip')]] } });
  }
  const before = d.sheetBefore, after = sh.total ?? null;
  const grew = before != null && after != null ? after - before : null;
  if (grew != null && grew <= 0) return inkdAskSheet(chatId, d, `⚠️ <b>Sheet'da o‘zgarish ko‘rinmadi</b> — “${esc((await inkSheetCfg()).branch)}” topshirgan: ${sum(after || 0)} (avval ham ${sum(before || 0)}).\nAvval sheet'ga kiriting. Kiritgan bo‘lsangiz — Google 1–5 daqiqada yangilaydi, keyin qayta tekshiring.`);
  const st = `${after != null ? sum(after) : '—'}${grew != null ? ` (+${sum(grew)})` : ''} · ${sh.status || ''}`;
  const d2 = { ...d, sheetOk: true, sheetAfter: after, sheetStatus: st };
  await setSession(chatId, 'inkd_photo', d2);
  await send(chatId, `✅ <b>Sheet tasdiqlandi</b>: topshirgan ${st}${grew != null && grew !== d.amount ? `\n<i>ℹ️ Sheet'dagi o‘sish (${sum(grew)}) topshirilgan summadan (${sum(d.amount)}) farq qiladi — tekshirib qo‘ying.</i>` : ''}\n\n🧾 Endi <b>bank chekining rasmini</b> yuboring:`, { reply_markup: CANCEL_KB });
}
async function inkdHookPost(chatId: number, d: any, from: any) {
  const c = await inkSheetCfg();
  if (!c.hook) return inkdAskSheet(chatId, d);
  await typing(chatId);
  try {
    const r = await fetch(c.hook.url!, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ secret: c.hook.secret, branch: c.branch, date: dmyY(d.depositDate), week: `${dmyY(d.cycleFrom)}–${dmyY(d.bankDate)}`, amount: d.amount, by: me()?.full_name || from?.first_name || '' }) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out?.ok) return inkdAskSheet(chatId, d, `⚠️ Bot sheetga yoza olmadi: ${esc(out?.error || r.status)}. Qo‘lda kiriting.`);
  } catch (e) { return inkdAskSheet(chatId, d, `⚠️ Bot sheetga yoza olmadi: ${esc((e as Error).message)}. Qo‘lda kiriting.`); }
  await send(chatId, '📤 Sheetga yozildi. Tekshiryapman…');
  return inkdCheck(chatId, d);
}
async function inkdSave(chatId: number, d: any, file: { id: string; kind: string }, from: any) {
  const by = me()?.full_name || from?.first_name || '';
  const { data: x, error } = await admin.from('crm_edu_inkassa_deposits').insert({
    by_tg: from.id, by_name: by, amount: d.amount, expected: d.expected || null, cycle_from: d.cycleFrom, bank_date: d.bankDate, deposit_date: d.depositDate,
    sheet_ok: !!d.sheetOk, sheet_before: d.sheetBefore ?? null, sheet_after: d.sheetAfter ?? null, sheet_status: d.sheetStatus || (d.sheetErr ? `tekshirilmadi: ${d.sheetErr}` : null),
    photo_file_id: file.id, photo_kind: file.kind
  }).select('*').single();
  await setSession(chatId, null);
  if (error || !x) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error?.message || '')}`, { reply_markup: menu() });
  const cap = `🏦 <b>Inkassa bankka topshirildi</b> · #${x.id}\n📅 Davr: ${dmyY(x.cycle_from)}–${dmyY(x.bank_date)} · topshirildi ${dmyY(x.deposit_date)}\n💵 <b>${sum(x.amount)}</b>${x.expected ? ` (Edutizim: ${sum(x.expected)}${x.amount < x.expected ? ` · ⚠️ ${sum(x.expected - x.amount)} kam` : ''})` : ''}\n📊 Sheet: ${x.sheet_ok ? '✅ ' + esc(x.sheet_status || '') : '⚠️ tekshirilmadi'}\n👤 ${esc(by)}`;
  await send(chatId, `✅ Saqlandi.\n\n${cap}`, { reply_markup: menu() });
  for (const id of await topIds()) if (id !== String(from.id)) await tg(await token(), file.kind === 'photo' ? 'sendPhoto' : 'sendDocument', { chat_id: id, [file.kind === 'photo' ? 'photo' : 'document']: file.id, caption: cap.slice(0, 1000), parse_mode: 'HTML' }).catch(() => {});
}
async function inkdSendCheck(chatId: number, id: number) {
  const { data: x } = await admin.from('crm_edu_inkassa_deposits').select('*').eq('id', id).maybeSingle();
  if (!x) return void send(chatId, 'Topilmadi.');
  const cap = `🧾 #${x.id} · ${dmyY(x.deposit_date)} · <b>${sum(x.amount)}</b> · ${esc(x.by_name || '')}\n📅 Davr ${dmyY(x.cycle_from)}–${dmyY(x.bank_date)} · 📊 ${x.sheet_ok ? '✅' : '⚠️'} ${esc(x.sheet_status || '')}`;
  await tg(await token(), x.photo_kind === 'photo' ? 'sendPhoto' : 'sendDocument', { chat_id: chatId, [x.photo_kind === 'photo' ? 'photo' : 'document']: x.photo_file_id, caption: cap.slice(0, 1000), parse_mode: 'HTML' });
}
// 🧾 Haftalik: har davr — kerak (Edutizim), topshirilgan, cheklar
async function inkdWeekly(chatId: number, mine = false, from?: any) {
  await typing(chatId);
  const cyc = lastCycles(8);
  let exp = new Map<string, number>(); let expErr = '';
  try { exp = await inkExpected(cyc); } catch (e) { expErr = (e as Error).message; }
  let q = admin.from('crm_edu_inkassa_deposits').select('*').gte('cycle_from', isoD(cyc[cyc.length - 1].from)).order('deposit_date', { ascending: false });
  if (mine && from?.id) q = q.eq('by_tg', from.id);
  const { data } = await q;
  const L = data || [];
  const blocks: string[] = []; const btns: any[] = [];
  let missing = 0;
  for (const c of cyc) {
    const k = isoD(c.from), e = exp.get(k) || 0, ds = L.filter((x: any) => x.cycle_from === k), got = ds.reduce((a: number, x: any) => a + Number(x.amount), 0);
    if (!ds.length && e > 0 && !cycOpen(c)) missing++;
    const mark = !ds.length ? (cycOpen(c) ? '⏳ joriy davr (Juma kelmagan)' : e ? '❌ kiritilmagan' : '—') : got >= e ? '✅' : `⚠️ ${sum(e - got)} kam`;
    blocks.push(`📅 <b>${cycLabel(c)}</b> · kerak ${sum(e)} · topshirildi <b>${sum(got)}</b> ${mark}${ds.map((x: any) => `\n   • ${dmyY(x.deposit_date)} — ${sum(x.amount)} · ${esc(x.by_name || '')} · 📊${x.sheet_ok ? '✅' : '⚠️'} · 🧾 #${x.id}`).join('')}`);
    ds.forEach((x: any) => btns.push(ib(`🧾 #${x.id} ${dmy(cycFromIso(x.deposit_date))} ${sum(x.amount).replace(' so‘m', '')}`, `inkd:p:${x.id}`)));
  }
  const rows: any[] = [];
  for (let i = 0; i < Math.min(btns.length, 16); i += 2) rows.push(btns.slice(i, i + 2));
  rows.push([ib(mine ? '👥 Hammasi' : '👤 Faqat meniki', mine ? 'inkd:all' : 'inkd:mine'), ib(`📅 Kiritilmagan haftalar${missing ? ` (${missing})` : ''}`, 'inkd:wk')]);
  rows.push([ib('🏦 Bankka topshirdim', 'inkd:new')]);
  if (role() === 'top') rows.push([ib('⚙️ Sheet sozlash', 'inkd:cfg')]);
  await sendLong(chatId, `🧾 <b>Inkassa cheklari · haftalar bo‘yicha</b>${mine ? ' · faqat meniki' : ''}\n<i>Davr: Shanba–Juma, Juma bankka. “Kerak” — Edutizim “Naqd Inkassa” kirimi.</i>${expErr ? `\n⚠️ Edutizim: ${esc(expErr)}` : ''}\n\n${blocks.join('\n\n')}`, { reply_markup: { inline_keyboard: rows } });
}
async function inkdMissing(chatId: number) {
  await typing(chatId);
  const cyc = lastCycles(8);
  let exp = new Map<string, number>();
  try { exp = await inkExpected(cyc); } catch { /* */ }
  const { data } = await admin.from('crm_edu_inkassa_deposits').select('cycle_from,amount').gte('cycle_from', isoD(cyc[cyc.length - 1].from));
  const got = new Map<string, number>(); (data || []).forEach((x: any) => got.set(x.cycle_from, (got.get(x.cycle_from) || 0) + Number(x.amount)));
  const list = cyc.map(c => ({ c, k: isoD(c.from), e: exp.get(isoD(c.from)) || 0, g: got.get(isoD(c.from)) || 0 }));
  const miss = list.filter(x => x.e > 0 && x.g < x.e && !cycOpen(x.c));
  await send(chatId, `📅 <b>Haftani tanlang</b>\n${miss.length ? `Kiritilmagan / kam: <b>${miss.length}</b> ta` : '✅ Oxirgi 8 hafta hammasi kiritilgan'}\n\n${list.map(x => `${x.g >= x.e && x.g ? '✅' : x.g ? '⚠️' : x.e ? '❌' : '▫️'} ${cycLabel(x.c)} · kerak ${sum(x.e)}${x.g ? ` · topshirildi ${sum(x.g)}` : ''}`).join('\n')}`, {
    reply_markup: { inline_keyboard: list.map(x => [ib(`${x.g >= x.e && x.g ? '✅' : x.g ? '⚠️' : x.e ? '❌' : '▫️'} ${cycLabel(x.c)} · ${sum(Math.max(0, x.e - x.g))}`, `inkd:w:${x.k}`)]) }
  });
}
const APPS_SCRIPT = (secret: string) => `// Registan bot → shu Google Sheet'ga inkassa qatorini yozadi.
// O'rnatish: Sheet → Kengaytmalar → Apps Script → shu kodni qo'ying → Saqlash →
// Joylashtirish (Deploy) → Yangi joylashtirish → Turi: Veb-ilova → "Kim ishga tushiradi": Men,
// "Kimga ruxsat": Hamma → Joylashtirish → chiqqan /exec havolani botga yuboring (⚙️ Sheet sozlash).
const SECRET = '${secret}';
const SHEET_NAME = 'Registan bot'; // shu nomli varaq bo'lmasa — yaratiladi

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.secret !== SECRET) return out({ ok: false, error: 'secret' });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    if (sh.getLastRow() === 0) sh.appendRow(['Sana', 'Filial', 'Hafta', 'Summa', 'Kim', 'Kiritilgan vaqt']);
    sh.appendRow([d.date, d.branch, d.week, Number(d.amount), d.by, new Date()]);
    return out({ ok: true });
  } catch (err) { return out({ ok: false, error: String(err) }); }
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
`;
async function inkdCallback(chatId: number, data: string, s: any, from: any) {
  const p = data.split(':');
  if (data === 'inkd:new') return inkdStart(chatId);
  if (data === 'inkd:wk') return inkdMissing(chatId);
  if (p[1] === 'w') return inkdStart(chatId, p[2]);
  if (data === 'inkd:mine') return inkdWeekly(chatId, true, from);
  if (data === 'inkd:all') return inkdWeekly(chatId, false, from);
  if (p[1] === 'p') return inkdSendCheck(chatId, Number(p[2]));
  if (data === 'inkd:cfg') {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    const c = await inkSheetCfg();
    const secret = c.hook?.secret || crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    await setSession(chatId, 'inkd_cfg', { secret });
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('document', new Blob([APPS_SCRIPT(secret)], { type: 'text/plain' }), 'registan_inkassa_apps_script.gs');
    form.append('caption', 'Apps Script kodi (bot sheetga o‘zi yozishi uchun) — ichida yo‘riqnoma bor.');
    await tg(await token(), 'sendDocument', form).catch(() => {});
    return void send(chatId, `⚙️ <b>Sheet sozlamalari</b>\n📊 Sheet: ${esc(c.url)}\n🏢 Filial qatori: <b>${esc(c.branch)}</b>\n📤 Bot yozishi: ${c.hook ? '✅ ulangan' : '❌ ulanmagan'}\n\nYuboring:\n• Apps Script <b>/exec</b> havolasi — bot sheetga o‘zi yozadi\n• yoki yangi Google Sheet havolasi — tekshiruv shu sheetda bo‘ladi\n• yoki <b>filial: Qarshi Globus</b> — qator nomi`, { reply_markup: CANCEL_KB });
  }
  if (p[1] === 'a') {
    if (s.step !== 'inkd_amt') return inkdStart(chatId);
    return inkdAskDate(chatId, { ...s.data, amount: Number(p[2]) });
  }
  if (p[1] === 'd') {
    if (s.step !== 'inkd_date') return inkdStart(chatId);
    return inkdAskSheet(chatId, { ...s.data, depositDate: p[2] });
  }
  if (data === 'inkd:chk') { if (s.step !== 'inkd_sheet') return inkdStart(chatId); return inkdCheck(chatId, s.data); }
  if (data === 'inkd:hook') { if (s.step !== 'inkd_sheet') return inkdStart(chatId); return inkdHookPost(chatId, s.data, from); }
  if (data === 'inkd:skip') {
    if (s.step !== 'inkd_sheet' || !s.data.sheetErr) return inkdStart(chatId);
    await setSession(chatId, 'inkd_photo', { ...s.data, sheetOk: false });
    return void send(chatId, '⚠️ Sheet tekshirilmadi deb yoziladi.\n\n🧾 Bank chekining <b>rasmini</b> yuboring:', { reply_markup: CANCEL_KB });
  }
}
// Matn/rasm qadamlari; qayta ishlansa true
async function inkdStep(chatId: number, s: any, m: any, text: string): Promise<boolean> {
  switch (s.step) {
    case 'inkd_amt': {
      const a = parseAmount(text);
      if (!a || a < 1000) { await send(chatId, 'Summani yozing, masalan: <b>6 250 000</b> yoki <b>6.25 mln</b>'); return true; }
      await inkdAskDate(chatId, { ...s.data, amount: a }); return true;
    }
    case 'inkd_date': {
      const d = parsePast(text);
      if (!d) { await send(chatId, 'Sanani yozing, masalan: <b>27.11</b> (kelajakdagi sana bo‘lmaydi)'); return true; }
      await inkdAskSheet(chatId, { ...s.data, depositDate: d }); return true;
    }
    case 'inkd_sheet':
      await send(chatId, 'Avval sheet\'ga kiriting va “✅ Kiritdim — tekshirish” ni bosing.'); return true;
    case 'inkd_photo': {
      const ph = m.photo?.length ? m.photo[m.photo.length - 1] : null;
      const doc = m.document && (/^image\//.test(m.document.mime_type || '') || /pdf/i.test(m.document.mime_type || '')) ? m.document : null;
      if (!ph && !doc) { await send(chatId, '🧾 Chekning <b>rasmini</b> yuboring (yoki PDF).'); return true; }
      await inkdSave(chatId, s.data, ph ? { id: ph.file_id, kind: 'photo' } : { id: doc.file_id, kind: 'document' }, m.from); return true;
    }
    case 'inkd_cfg': {
      if (role() !== 'top') return false;
      const t = text.trim();
      if (/script\.google\.com\/macros\/s\/[^/]+\/exec/i.test(t)) {
        await admin.from('crm_settings').upsert({ key: 'inkSheetHook', value: { url: t.match(/https:\/\/script\.google\.com\/macros\/s\/[^/\s]+\/exec/i)?.[0], secret: s.data.secret } });
        await setSession(chatId, null); await send(chatId, '✅ Bot endi sheetga o‘zi yoza oladi (“📤 Bot o‘zi sheetga kiritsin” tugmasi chiqadi).', { reply_markup: menu() }); return true;
      }
      if (/docs\.google\.com\/spreadsheets\/d\//i.test(t)) {
        await admin.from('crm_settings').upsert({ key: 'inkSheetUrl', value: t });
        await setSession(chatId, null); await send(chatId, '✅ Sheet havolasi saqlandi.', { reply_markup: menu() }); return true;
      }
      const f = t.match(/^filial\s*:\s*(.{2,60})$/i);
      if (f) { await admin.from('crm_settings').upsert({ key: 'inkSheetBranch', value: f[1].trim() }); await setSession(chatId, null); await send(chatId, `✅ Filial qatori: <b>${esc(f[1].trim())}</b>`, { reply_markup: menu() }); return true; }
      await send(chatId, '⚠️ /exec havola, sheet havolasi yoki “filial: …” yuboring.'); return true;
    }
  }
  return false;
}

async function expenseCategory(chatId: number, idx: number) {
  const s = await getSession(chatId);
  const c = s.step === 'exp' ? (s.data.cats || [])[idx] : null;
  if (!c) return expenses(chatId, (s.data?.p as Period) || 'week');
  const lines = c.tx.map((t: any) => `• ${dmy(new Date(t.d).getTime())} — <b>${sum(t.a)}</b>${t.w ? ` · ${esc(t.w)}` : ''}${t.m ? ` · ${esc(t.m)}` : ''}${t.c ? `\n   <i>${esc(t.c)}</i>` : ''}`).join('\n');
  await send(chatId, `🔎 <b>${esc(c.name)}</b> · ${esc(s.data.label)}\nJami: <b>${mln(c.sum)}</b> · ${c.n} ta amal\n\n${lines}${c.n > c.tx.length ? `\n… eng katta ${c.tx.length} tasi ko‘rsatildi` : ''}`.slice(0, 4000), {
    reply_markup: { inline_keyboard: [[ib('⬅️ Kategoriyalarga qaytish', `ex:${s.data.p}`)]] }
  });
}

// ---------------------------------------------------------
// 🎟 Vaucherlar: Edutizimda ismi yoki izohida "vaucher" yozilgan o'quvchilar.
// Vaucher bitta fan narxidan: Edutizimdagi 1 dars narxi × 13 dars (bir oy); topilmasa ingliz tili 520 000, qolgani 455 000.
// Foizli vaucher: to'lov × foiz ÷ (100 − foiz) (= oylik narxning foizi); 100% — oylik narx; aniq summa — bir marta.
// Edutizimda vaucher "Student ga voucher" (studentBonus), to'lov "Student to'ladi" (income) bo'lib yoziladi.
// ---------------------------------------------------------
const VW = String.raw`\bv[ao]u?n?[cс]h?e?r\w*|в[ао]у?н?ч[еэ]р\w*`;
const VOUCH_RE = new RegExp(VW, 'i');
function parseVoucher(text: string) {
  const t = String(text || '').replace(/\s+/g, ' ');
  if (!VOUCH_RE.test(t)) return null;
  const pct = t.match(/(\d{1,3})\s*(%|foiz\w*|фоиз\w*)/i);
  if (pct && Number(pct[1]) > 0 && Number(pct[1]) <= 100) return { kind: 'pct' as const, pct: Number(pct[1]) };
  const sum = t.match(/(\d[\d\s.,]{2,})\s*(so['‘’ʻ`]?m|som)/i);
  if (sum) { const v = Number(sum[1].replace(/\D/g, '')); if (v >= 1000) return { kind: 'sum' as const, sum: v }; }
  const bare = t.match(new RegExp(String.raw`(\d[\d\s.,]*)\s*(?:${VW})`, 'i'));
  if (bare) { const v = Number(bare[1].replace(/\D/g, '')); if (v > 0 && v <= 100) return { kind: 'pct' as const, pct: v, guess: true }; if (v >= 1000) return { kind: 'sum' as const, sum: v, guess: true }; }
  return { kind: 'unknown' as const };
}
const cleanName = (n: string) => String(n || '').replace(new RegExp(String.raw`\s*\d[\d\s.,]*\s*(%|foiz\w*|so['‘’ʻ\x60]?m|som)?\s*(${VW})`, 'ig'), ' ').replace(new RegExp(VW, 'ig'), ' ').replace(/\s\d{1,3}\s*(%|foiz\w*)(?=\s|$)/ig, ' ').replace(/\s+/g, ' ').trim();
async function voucherPrices() {
  return { english: 520000, math: 455000, kids: 455000, other: 455000, roundUp: 10000, ...((await getSetting<any>('eduVoucherPrices', {})) || {}) };
}
let vouchCache: { at: number; text: string } | null = null;
async function voucherView(chatId: number, refresh = false) {
  if (!refresh && vouchCache && Date.now() - vouchCache.at < 10 * 60_000) return sendLong(chatId, vouchCache.text, { reply_markup: { inline_keyboard: [[ib('🔄 Yangilash', 'vch:r')], [ib('🏆 Daraja vaucherlari (bot)', 'bv:l')]] } });
  await typing(chatId);
  const wait = await send(chatId, '⏳ Vaucherlar Edutizimdan hisoblanmoqda…');
  const { data: all } = await admin.from('crm_edu_students').select('id,full_name,phone,data').gt('data->>groupsCount', '0').limit(5000);
  const list = (all || []).map((x: any) => {
    const src = `${x.full_name || ''} ${x.data?.additional?.comment || ''}`;
    const v = parseVoucher(src);
    const groups = (x.data?.groupsList || []).filter((g: any) => g?.state === 'active');
    const par = x.data?.parent || {};
    const phones = [...new Set([x.data?.phoneNumber, par.motherPhoneNumber, par.fatherPhoneNumber, x.phone].filter((p: any) => String(p || '').replace(/\D/g, '').length >= 9).map((p: string) => fmtPhone(p)))].slice(0, 2);
    const cfId = (x.data?.customFieldsData || []).find((f: any) => /chegirma/i.test(String(f?.name || '')))?._id;
    const cat0 = cfId ? String((x.data?.customFields || []).find((f: any) => f?._id === cfId)?.value ?? '').trim() : '';
    return v && groups.length ? { id: String(x.id), name: cleanName(x.full_name), raw: x.full_name, cat0, comment: x.data?.additional?.comment || '', phones, own: !!x.data?.phoneNumber, balance: Number(x.data?.balance) || 0, v, groups, fromComment: !VOUCH_RE.test(x.full_name || '') } : null;
  }).filter(Boolean) as any[];
  if (!list.length) return void send(chatId, '🎟 Faol guruhda vaucherli o‘quvchi topilmadi.\n\n<i>Edutizimda o‘quvchi ismiga yoki izohiga “vaucher” so‘zini foiz yoki summa bilan yozing: “20% vaucher”, “100 000 so‘m vaucher”.</i>');
  const prices = await voucherPrices();
  const gids = [...new Set(list.flatMap((x: any) => x.groups.map((g: any) => g._id)))];
  const [{ data: grs }, { data: plans }] = await Promise.all([
    admin.from('crm_edu_groups').select('id,name,data').in('id', gids),
    admin.from('crm_edu_pay_plan').select('student_id,groups').in('student_id', list.map((x: any) => x.id))
  ]);
  const gmap = new Map((grs || []).map((g: any) => [String(g.id), g]));
  const pmap = new Map((plans || []).map((p: any) => [p.student_id, p.groups || []]));
  const local = new Date(Date.now() + 5 * 3600_000), monthKey = local.toISOString().slice(0, 7);
  const monthName = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'][local.getUTCMonth()];
  const dm = (iso: string) => { const d = new Date(new Date(iso).getTime() + 5 * 3600_000); return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
  // Hamma vaucherli o'quvchilar tarixi — Edutizimga bitta kirishda
  const txAll = await edu('studentTxMany', { ids: list.map((x: any) => x.id) });
  if (!txAll?.ok) {
    if (wait?.result?.message_id) await tg(await token(), 'deleteMessage', { chat_id: chatId, message_id: wait.result.message_id }).catch(() => {});
    return void send(chatId, `⚠️ Edutizimdan ma’lumot olinmadi: ${esc(txAll?.error || 'javob yo‘q')}. Birozdan keyin “🔄 Yangilash”ni bosing.`, { reply_markup: { inline_keyboard: [[ib('🔄 Yangilash', 'vch:r')], [ib('🏆 Daraja vaucherlari (bot)', 'bv:l')]] } });
  }
  const txMap: Record<string, any[]> = txAll.tx || {};
  const mustMap: Record<string, any> = txAll.must || {};
  const rows: any[] = [];
  for (const st of list) {
    // Oylik narx — BITTA fan: Edutizimda shu o'quvchidan har darsda yechiladigan summa × 13 dars (bir oy).
    // Dars narxi topilmasa — jadval: ingliz tili 520 000, qolgani 455 000.
    let price = 0, estimate = false, lesson = 0;
    const subjs: string[] = [], gnames: string[] = [];
    for (const sg of st.groups) {
      const g: any = gmap.get(String(sg._id)) || {};
      const gname = String(g.data?.name || g.name || sg.name || ''), course = String(g.data?.course?.name || '');
      gnames.push(gname);
      const kids = /kids/i.test(gname) || /kids/i.test(course) || /(^|[^\d])[2-6]\s*-?\s*sinf/i.test(`${st.raw} ${st.comment || ''}`);
      subjs.push(subjectOf(course) + (kids ? ' · Kids' : ''));
      const pl = (pmap.get(st.id) || []).find((x: any) => x.gid === String(sg._id));
      const per = Number(pl?.price) || 0;
      const p1 = per ? per * 13 : (kids ? prices.kids : /ingliz/i.test(course) ? prices.english : /matem/i.test(course) ? prices.math : prices.other);
      if (p1 > price) { price = p1; lesson = per; estimate = !per; }
    }
    const gname = gnames.join(' + '), subj = subjs.join(' + ');
    // Edutizim: to'lovlar va vaucherlar
    const tx: any[] = (txMap[st.id] || []).filter((t: any) => t.type !== 'attendance');
    const isVoucher = (t: any) => t.type === 'studentBonus' || VOUCH_RE.test(t.paymentTransaction?.name || '');
    const isPay = (t: any) => t.type === 'income' && !isVoucher(t);
    const inMonth = (t: any) => new Date(new Date(t.createdAt).getTime() + 5 * 3600_000).toISOString().slice(0, 7) === monthKey;
    const paid = tx.filter(t => isPay(t) && inMonth(t)), given = tx.filter(t => isVoucher(t) && inMonth(t)), everGiven = tx.filter(isVoucher);
    const P = paid.reduce((a, t) => a + (Number(t.amount) || 0), 0), Vd = given.reduce((a, t) => a + (Number(t.amount) || 0), 0);
    let due = 0, monthly = 0, share = 0, note = '';
    if (st.v.kind === 'pct' && st.v.pct < 100) {
      monthly = Math.round(price * st.v.pct / 100); share = price - monthly;
      // Bir oylik vaucher (narx × foiz); quyida Edutizimdagi "To'lanish kerak" bilan cheklanadi
      due = Math.max(0, monthly - Vd);
    } else if (st.v.kind === 'pct') { monthly = price; share = 0; due = Math.max(0, price - Vd); }
    else if (st.v.kind === 'sum') { monthly = st.v.sum; due = everGiven.length ? 0 : st.v.sum; if (everGiven.length) note = `bir martalik — ${dm(everGiven[everGiven.length - 1].createdAt)} da kiritilgan`; }
    else note = 'foiz yoki summa yozilmagan';
    const m = mustMap[st.id];
    // Edutizimdagi "To'lanish kerak"dan ortiq vaucher kiritilmaydi; 0 bo'lsa — oy allaqachon yopilgan
    if (m && due > m.mustPay) { if (m.mustPay <= 0) note = 'oy allaqachon yopilgan (Edutizim: to‘lanish kerak 0)'; due = Math.max(0, m.mustPay); }
    // Oyni yopishga kam summa (≤ 10 000) yetmasa — shu farq ham vaucherga qo'shiladi
    let extra = 0;
    const roundUp = Number(prices.roundUp ?? 10000);
    if (m && due > 0 && m.mustPay - due > 0 && m.mustPay - due <= roundUp) { extra = m.mustPay - due; due = m.mustPay; }
    rows.push({ ...st, cat: String(m?.chegirma || st.cat0 || '').trim(), gname, subj, price, estimate, lesson, extra, P, Vd, due, monthly, share, note, lastPay: paid.length ? paid[paid.length - 1].createdAt : null, must: m ? m.mustPay : null, balance: m ? m.balance : st.balance });
  }
  rows.sort((a, b) => b.due - a.due || a.name.localeCompare(b.name));
  const totDue = rows.reduce((a, x) => a + x.due, 0), totGiven = rows.reduce((a, x) => a + x.Vd, 0), totPaid = rows.reduce((a, x) => a + x.P, 0);
  const vLabel = (x: any) => x.v.kind === 'pct' ? `${x.v.pct}%` : x.v.kind === 'sum' ? `${sum(x.v.sum)} (bir marta)` : 'vaucher';
  const num = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const phone = (x: any) => x.phones.length ? x.phones.map((p: string) => `<code>${esc(p)}</code>`).join(' · ') : '—';
  const need = rows.filter(x => x.due > 0);
  // Edutizim kartasidagi "To'lanish kerak" bilan solishtirish (qolgan darslar summasi − balans)
  const closes = (x: any) => {
    if (x.must === null || x.must === undefined) return '⚪ Edutizimdan “To‘lanish kerak” olinmadi';
    const rest = x.must - x.due;
    return rest <= 0 ? `✅ Oy yopiladi (Edutizim: to‘lanish kerak ${num(x.must)})` : `❗ O‘quvchi yana <b>${num(rest)} so‘m</b> to‘lashi kerak (Edutizim: ${num(x.must)})`;
  };
  const priceLine = (x: any) => x.lesson ? `📚 1 dars ${num(x.lesson)} × 13 = ${num(x.price)}${x.v.kind === 'pct' ? ` → ${x.v.pct}% = ${num(x.monthly)}` : ''}` : `📚 Oylik ${num(x.price)}${x.v.kind === 'pct' ? ` → ${x.v.pct}% = ${num(x.monthly)}` : ''}`;
  const card = (x: any) => `<b>${esc(x.name)}</b> — ${vLabel(x)}\n📱 ${phone(x)}\n${priceLine(x)}\n${x.P ? `To‘lagan ${num(x.P)} · ` : ''}Vaucher <b>${num(x.due)} so‘m</b>\n${closes(x)}`;
  // Vaucher kiritish kerak bo'lmaganlar — kategoriyasida bitta qatorda, holati bilan
  const unpaid = rows.filter(x => !x.due && (x.must || 0) > 0);
  const totPay = unpaid.reduce((a, x) => a + (x.must || 0), 0);
  const restLine = (x: any) => {
    const st = (x.must || 0) > 0 ? `💳 to‘lashi kerak <b>${num(x.must)}</b>` : x.Vd > 0 ? `✅ bu oy vaucher kiritilgan (${num(x.Vd)})` : '✅ oy yopilgan';
    return `• ${esc(x.name)} — ${vLabel(x)}: ${st}${x.note && !/oy allaqachon yopilgan/.test(x.note) ? ` <i>(${esc(x.note)})</i>` : ''}\n   📱 ${phone(x)}`;
  };
  const notClosed = need.filter(x => x.must !== null && x.must !== undefined && x.must - x.due > 0).length;
  // Kategoriyalar — Edutizim profilidagi "Chegirma turi" bo'yicha (yozilishi har xil bo'lsa ham bitta guruh); kategoriyaning HAMMA o'quvchisi
  const catKey = (c: string) => c.toLowerCase().replace(/[ʻʼ‘’'`]/g, '').replace(/iada|ida/g, 'iada').replace(/\s+/g, ' ').trim();
  const cats = new Map<string, { name: string; list: any[] }>();
  for (const x of rows) { const k = x.cat ? catKey(x.cat) : ''; if (!cats.has(k)) cats.set(k, { name: x.cat || '', list: [] }); cats.get(k)!.list.push(x); }
  const dueOf = (c: { list: any[] }) => c.list.reduce((s2, x) => s2 + x.due, 0);
  const catSorted = [...cats.entries()].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || dueOf(b[1]) - dueOf(a[1]) || b[1].list.length - a[1].list.length);
  const catBlocks = catSorted.map(([k, c]) => {
    const nd = c.list.filter(x => x.due > 0), rest = c.list.filter(x => !x.due);
    return `🏷 <b>${k ? esc(c.name) : 'Chegirma turi kiritilmagan'}</b> — ${c.list.length} ta · kiritish kerak ${sum(dueOf(c))}` +
      (nd.length ? `\n\n${nd.map(card).join('\n\n')}` : '') +
      (rest.length ? `\n\n<b>Vaucher kerak emas (${rest.length}):</b>\n${rest.map(restLine).join('\n')}` : '');
  });
  const catSummary = catSorted.map(([k, c]) => `• ${k ? esc(c.name) : '<i>kiritilmagan</i>'}: ${c.list.length} ta · ${sum(dueOf(c))}`).join('\n');
  let text = `🎟 <b>Vaucherlar · ${monthName}</b>\n` +
    `👥 Vaucherli o‘quvchilar: <b>${rows.length}</b>\n` +
    `🎟 Kiritish kerak: <b>${sum(totDue)}</b> (${need.length} ta)${notClosed ? ` · ❗ ${notClosed} tasida oy yopilmaydi` : ''}\n` +
    (unpaid.length ? `💳 To‘lov qilishi kerak: <b>${sum(totPay)}</b> (${unpaid.length} ta)\n` : '') +
    `\n${catSummary}\n\n${catBlocks.join('\n\n━━━━━━━━━━\n')}`;
  vouchCache = { at: Date.now(), text };
  if (wait?.result?.message_id) await tg(await token(), 'deleteMessage', { chat_id: chatId, message_id: wait.result.message_id }).catch(() => {});
  await sendLong(chatId, text, { reply_markup: { inline_keyboard: [[ib('🔄 Yangilash', 'vch:r')], [ib('🏆 Daraja vaucherlari (bot)', 'bv:l')]] } });
}

// ---------------------------------------------------------
// ➕ Lid / 📝 O'quvchiga buyurtma → menejerga so'rov → menejer tasdiqlasa,
// Edutizimga MENEJERNING shaxsiy akkaunti nomidan yoziladi (umumiy akkauntga o'tilmaydi)
// ---------------------------------------------------------
const LR_KIND: Record<string, string> = { lead: '➕ Yangi lid', order: '📝 Buyurtma (mavjud o‘quvchi)' };
const isMgrRole = (r: string) => ['service', 'senior', 'top'].includes(r);

async function leadCourse(chatId: number, d: any) {
  await typing(chatId);
  const meta = await edu('meta');
  if (!meta.ok) { await setSession(chatId, null); return void send(chatId, `⚠️ Edutizim: ${esc(meta.error)}`, { reply_markup: menu() }); }
  const courses = (meta.courses || []).slice(0, 40).map((c: any) => ({ id: c.id, name: c.name }));
  await setSession(chatId, 'lead_course', { ...d, courses });
  const btns = courses.map((c: any, i: number) => ib(String(c.name).slice(0, 30), `lc:${i}`));
  const rows = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  rows.push([ib('⏭ Kurssiz (standart)', 'lc:-')]);
  await send(chatId, '✅', { reply_markup: menu() });
  await send(chatId, `${LR_KIND[d.kind || 'lead']}\n👤 ${esc(d.name)}${d.phone ? ` · 📱 ${esc(d.phone)}` : ''}\n\n📚 Qaysi kursga?`, { reply_markup: { inline_keyboard: rows } });
}

// Lid telefoni Edutizimda bormi (CRM nusxasidan — Edutizimga hech narsa yozilmaydi)
async function leadCheckPhone(chatId: number, d: any) {
  const d9 = String(d.phone || '').replace(/\D/g, '').slice(-9);
  const { data: ex } = await admin.from('crm_edu_students').select('id,full_name,phone,groups').eq('phone_digits', d9).limit(3);
  if (ex?.length) {
    await setSession(chatId, 'lead_dup', { ...d, found: ex.map((x: any) => ({ id: x.id, name: x.full_name, phone: x.phone, groups: x.groups })) });
    return void send(chatId, `ℹ️ Bu raqam Edutizimda bor:\n${ex.map((x: any, i: number) => `<b>${i + 1}.</b> 👤 ${esc(x.full_name)}${x.groups ? ` · 👥 ${esc(String(x.groups).slice(0, 60))}` : ''}`).join('\n')}\n\nShu o‘quvchiga yangi kursga <b>buyurtma</b> ochilsinmi (takror o‘quvchi yaratilmaydi) yoki baribir yangi lid?`, {
      reply_markup: { inline_keyboard: [...ex.map((x: any, i: number) => [ib(`📝 ${i + 1}. ${String(x.full_name).slice(0, 28)} — buyurtma`, `lo:${i}`)]), [ib('➕ Baribir yangi lid', 'lf'), ib('❌ Bekor', 'x')]] }
    });
  }
  return leadCourse(chatId, { ...d, kind: 'lead' });
}

async function leadPickStudent(chatId: number, d: any, st: any) {
  if (!st) return void send(chatId, 'Topilmadi, qaytadan boshlang.', { reply_markup: menu() });
  const { data: rec } = await admin.from('crm_edu_pushes').select('created_at').eq('edu_student_id', st.id).eq('ok', true)
    .gte('created_at', new Date(Date.now() - 14 * 86400_000).toISOString()).limit(1);
  const warn = rec?.length ? `\n⚠️ Bu o‘quvchiga ${dmy(new Date(rec[0].created_at).getTime())} da buyurtma ochilgan — 14 kun ichida takror ochilmaydi.` : '';
  if (warn) { await setSession(chatId, null); return void send(chatId, `👤 ${esc(st.name)}${warn}`, { reply_markup: menu() }); }
  return leadCourse(chatId, { kind: 'order', name: st.name, phone: st.phone || '', eduStudentId: st.id, groups: st.groups || '' });
}

async function leadAskManager(chatId: number, d: any) {
  const { data: users } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,role,phone').in('role', ['service', 'senior', 'top']).order('full_name').limit(40);
  const digits = (users || []).map((u: any) => String(u.phone || '').replace(/\D/g, '').slice(-9)).filter(Boolean);
  const { data: accs } = digits.length ? await admin.from('crm_edu_accounts').select('phone_digits,ok').in('phone_digits', digits) : { data: [] };
  const linked = new Set((accs || []).filter((a: any) => a.ok !== false).map((a: any) => a.phone_digits));
  const order = { service: 0, senior: 1, top: 2 } as Record<string, number>;
  const list = (users || []).sort((a: any, b: any) => (order[a.role] - order[b.role]) || String(a.full_name).localeCompare(String(b.full_name)))
    .map((u: any) => ({ tg: Number(u.tg_id), name: u.full_name || String(u.tg_id), role: u.role, ok: linked.has(String(u.phone || '').replace(/\D/g, '').slice(-9)) }));
  if (!list.length) { await setSession(chatId, null); return void send(chatId, '⚠️ Botda menejer yo‘q. Avval ⚙️ Boshqaruv orqali menejer qo‘shing.', { reply_markup: menu() }); }
  await setSession(chatId, 'lead_mgr', { ...d, mgrs: list });
  await send(chatId, `${LR_KIND[d.kind || 'lead']}\n👤 <b>${esc(d.name)}</b>${d.phone ? ` · 📱 ${esc(d.phone)}` : ''}${d.courseName ? `\n📚 ${esc(d.courseName)}` : ''}\n\n🎧 Qaysi menejerga yuborilsin? U tasdiqlasa, Edutizimga <b>uning akkaunti nomidan</b> yoziladi.\n<i>✅ — Edutizim akkaunti ulangan · ⚠️ — ulanmagan (tasdiqlashdan oldin ulashi kerak)</i>`, {
    reply_markup: { inline_keyboard: [...list.map((u: any, i: number) => [ib(`${u.ok ? '✅' : '⚠️'} ${String(u.name).slice(0, 30)}${u.tg === chatId ? ' (o‘zim)' : ''}`, `lm:${i}`)]), [ib('❌ Bekor', 'x')]] }
  });
}

const lrLine = (o: any) => `${LR_KIND[o.kind] || o.kind} <b>#${o.id}</b>\n👤 <b>${esc(o.full_name)}</b>${o.phone ? ` · 📱 ${esc(o.phone)}` : ''}${o.course_name ? `\n📚 ${esc(o.course_name)}` : ''}${o.note ? `\n📝 ${esc(o.note)}` : ''}`;

async function leadSubmit(chatId: number, d: any, mgr: any, from: any) {
  if (!mgr) return void send(chatId, 'Menejer topilmadi, qaytadan tanlang.');
  const { data: o, error } = await admin.from('crm_edu_lead_requests').insert({
    kind: d.kind === 'order' ? 'order' : 'lead', status: 'pending', full_name: d.name, phone: d.phone || null, course_id: d.courseId || null, course_name: d.courseName || null,
    edu_student_id: d.eduStudentId || null, created_by: chatId, created_by_name: me()?.full_name || from?.first_name || '', manager_tg: mgr.tg, manager_name: mgr.name
  }).select('*').single();
  await setSession(chatId, null);
  if (error || !o) return void send(chatId, `⚠️ So‘rov saqlanmadi: ${esc(error?.message || '')}`, { reply_markup: menu() });
  const btns = { inline_keyboard: [[ib('✅ Tasdiqlash — Edutizimga yozish', `lq:a:${o.id}`)], [ib('❌ Rad etish', `lq:r:${o.id}`)]] };
  if (mgr.tg === chatId) {
    await send(chatId, `${lrLine(o)}\n\nO‘zingiz menejer sifatida tanladingiz — tasdiqlang:`, { reply_markup: btns });
    return;
  }
  const r = await send(mgr.tg, `📥 <b>Yangi so‘rov</b> · ${esc(o.created_by_name)} yubordi\n\n${lrLine(o)}\n\nTasdiqlasangiz, Edutizimga <b>sizning akkauntingiz</b> nomidan yoziladi.${mgr.ok ? '' : '\n⚠️ Edutizim akkauntingiz ulanmagan — avval “🔑 Edutizim akkauntim” orqali ulang.'}`, { reply_markup: btns });
  await send(chatId, r?.ok
    ? `📨 So‘rov <b>#${o.id}</b> menejer <b>${esc(mgr.name)}</b>ga yuborildi. Tasdiqlasa, xabar beraman.`
    : `⚠️ So‘rov #${o.id} saqlandi, lekin menejerga xabar bormadi (botni bloklagan bo‘lishi mumkin).`, { reply_markup: menu() });
}

async function leadDecide(chatId: number, data: string, from: any) {
  const [, act, idS] = data.split(':');
  const id = Number(idS);
  const { data: o } = await admin.from('crm_edu_lead_requests').select('*').eq('id', id).maybeSingle();
  if (!o) return void send(chatId, 'So‘rov topilmadi.');
  if (Number(o.manager_tg) !== chatId) return void send(chatId, `ℹ️ Bu so‘rov ${esc(o.manager_name)} uchun.`);
  if (o.status === 'done' || o.status === 'rejected' || o.status === 'writing') return void send(chatId, `ℹ️ #${id} allaqachon ko‘rib chiqilgan.`);
  const who = me()?.full_name || from?.first_name || '';
  if (act === 'r') {
    const { data: upd } = await admin.from('crm_edu_lead_requests').update({ status: 'rejected', decided_at: new Date().toISOString() }).eq('id', id).in('status', ['pending', 'failed']).select('id');
    if (!upd?.length) return void send(chatId, `ℹ️ #${id} allaqachon ko‘rib chiqilgan.`);
    await send(chatId, `❌ #${id} rad etildi.`);
    if (Number(o.created_by) !== chatId) await send(o.created_by, `❌ Menejer <b>${esc(who)}</b> so‘rovni rad etdi:\n\n${lrLine(o)}`).catch(() => {});
    return;
  }
  // Bir marta yozish: pending/failed → writing (ikki marta bosilsa ham bitta yozuv)
  const { data: lock } = await admin.from('crm_edu_lead_requests').update({ status: 'writing' }).eq('id', id).in('status', ['pending', 'failed']).select('id');
  if (!lock?.length) return void send(chatId, `ℹ️ #${id} allaqachon ko‘rib chiqilmoqda.`);
  await typing(chatId);
  const r = await edu('pushLead', {
    asTg: chatId, requirePersonal: true, force: o.kind === 'lead',
    students: [{ fullName: o.full_name, phone: o.phone || '', eduStudentId: o.edu_student_id || undefined }], courseId: o.course_id || undefined
  });
  const res = r.results?.[0];
  const ok = !!(r.ok && res?.ok && !res.skipped && r.personal);
  const msg = !r.ok ? String(r.error || 'Xatolik') : res?.skipped ? String(res.message) : !res?.ok ? String(res?.message || 'Xatolik') : 'Yozildi';
  await admin.from('crm_edu_lead_requests').update({ status: ok ? 'done' : 'failed', result: msg.slice(0, 300), edu_order_id: res?.orderId || null, decided_at: new Date().toISOString() }).eq('id', id);
  if (!ok) {
    const fix = r.needAccount ? '\n\n🔑 Avval “Edutizim akkauntim” orqali akkauntingizni ulang, keyin qayta bosing.' : '';
    return void send(chatId, `⚠️ #${id} Edutizimga yozilmadi: ${esc(msg)}${fix}`, { reply_markup: { inline_keyboard: [[ib('🔁 Qayta urinish', `lq:a:${id}`), ib('❌ Rad etish', `lq:r:${id}`)], ...(r.needAccount ? [[ib('🔑 Edutizim akkauntim', 'acc')]] : [])] } });
  }
  await send(chatId, `✅ #${id} Edutizimga sizning nomingizdan yozildi.\n\n${lrLine(o)}`, { reply_markup: menu() });
  if (Number(o.created_by) !== chatId) await send(o.created_by, `✅ Menejer <b>${esc(who)}</b> tasdiqladi — Edutizimga uning nomidan yozildi:\n\n${lrLine(o)}`).catch(() => {});
  await notifyOthers(`${o.kind === 'order' ? '📝 Buyurtma' : '➕ Lid'}: <b>${esc(o.full_name)}</b>${o.phone ? ' · ' + esc(o.phone) : ''}${o.course_name ? ' · ' + esc(o.course_name) : ''} · kiritdi ${esc(o.created_by_name)}, tasdiqladi ${esc(who)}`, chatId);
}

// =========================================================
// 📞 Call center: operator (o'z profili) o'quvchi yuboradi — kurs → daraja → Globus filiali guruhi →
// menejerlar ko'radi (guruhni o'zgartira oladi) → o'quvchi kelgach tasdiqlaydi → Edutizimga menejer nomidan yoziladi →
// operatorga “qo'shildi” xabari; keyin guruhda aktiv bo'lsa — “aktivga o'tdi”; oylik samaradorlik
// =========================================================
const B_CL_NEW = '➕ O‘quvchi yuborish';
const B_CL_MY = '📋 Yuborganlarim';
const B_CL_EFF = '📊 Samaradorligim';
const MENU_CALL = persist([[B_CL_NEW], [B_CL_MY, B_CL_EFF]]);
const CALL_DEFAULT = ['Registan_Karshi_Manager'];
const CALL_ST: Record<string, string> = { pending: '⏳ Kelishi kutilmoqda', writing: '⏳ Yozilmoqda', added: '✅ Edutizimga qo‘shildi', rejected: '❌ Rad etildi', failed: '⚠️ Yozilmadi' };
// Operator: username bo'yicha ("Registan_Karshi_Manager") yoki Telegram ID bo'yicha ({ id, name } — username'siz xodim)
type COp = { key: string; label: string; username?: string; id?: number; byRole?: boolean };
async function callOps(): Promise<COp[]> {
  const v = await getSetting<any[]>('callOperators', CALL_DEFAULT);
  const list = (Array.isArray(v) ? v : CALL_DEFAULT).map((x: any) => typeof x === 'string'
    ? { key: supKey(x), label: '@' + String(x).replace(/^@/, '').trim(), username: String(x).replace(/^@/, '').trim() }
    : x?.id ? { key: 'id' + Number(x.id), label: String(x.name || x.id), id: Number(x.id) } : null).filter(Boolean) as COp[];
  // "📞 Call center" roli berilgan xodimlar ham operator
  const { data: ru } = await admin.from('crm_edu_bot_users').select('tg_id,full_name').eq('role', 'call');
  (ru || []).filter((u: any) => !list.some(o => o.id === Number(u.tg_id))).forEach((u: any) => list.push({ key: 'id' + Number(u.tg_id), label: String(u.full_name || u.tg_id), id: Number(u.tg_id), byRole: true }));
  return list;
}
async function saveOps(list: COp[]) {
  await admin.from('crm_settings').upsert({ key: 'callOperators', value: list.filter(o => !o.byRole).map(o => o.username || { id: o.id, name: o.label }) });
}
async function isCaller(from: any): Promise<COp | null> {
  if (!from?.id) return null;
  const L = await callOps();
  const hit = L.find(o => (o.id && o.id === Number(from.id)) || (o.username && from.username && supKey(o.username) === supKey(from.username)));
  if (hit) return hit;
  const ch = (await getSetting<Record<string, number>>('callOperatorChats', {})) || {};
  const k = Object.keys(ch).find(k => Number(ch[k]) === Number(from.id));
  return k ? L.find(o => o.key === k) || null : null;
}
// Top menejer: operator qo'shish (username / t.me havola / telefon — botdagi xodim bo'yicha) yoki kirish so'rovidan
async function addCallOp(chatId: number, raw: string): Promise<string> {
  const L = await callOps();
  const t = raw.trim();
  const ph = /^[+\d\s()-]{9,}$/.test(t) ? normPhone(t) : null;
  let op: COp | null = null;
  if (ph) {
    const { data: u } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,tg_username,phone').ilike('phone', `%${ph.slice(-9)}`).limit(1);
    if (!u?.length) return `⚠️ ${esc(fmtPhone(ph))} raqamli odam botda topilmadi.\nU avval botga /start bosib, raqamini yuborsin — keyin qayta qo‘shing (yoki username yozing).`;
    op = u[0].tg_username ? { key: supKey(u[0].tg_username), label: '@' + u[0].tg_username, username: u[0].tg_username } : { key: 'id' + Number(u[0].tg_id), label: u[0].full_name || String(u[0].tg_id), id: Number(u[0].tg_id) };
    if (!u[0].tg_username) op.label = u[0].full_name || op.label;
  } else {
    const un = t.replace(/^(https?:\/\/)?t\.me\//i, '').replace(/^@/, '').trim();
    if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(un)) return '⚠️ Username (<b>@Registan_Karshi_Manager</b>), t.me havola yoki telefon raqam yozing.';
    op = { key: supKey(un), label: '@' + un, username: un };
  }
  if (L.some(o => o.key === op!.key || (op!.id && o.id === op!.id))) return `ℹ️ ${esc(op.label)} allaqachon call operator.`;
  await saveOps([...L, op]);
  if (op.id) await send(op.id, `📞 Siz <b>call operator</b> sifatida qo‘shildingiz. /start bosing — call profili ochiladi.`).catch(() => {});
  return `✅ <b>${esc(op.label)}</b> call operator qilib qo‘shildi.${op.id ? '\nUnga xabar yuborildi.' : '\nU botga /start bossa — call profili ochiladi.'}`;
}
async function callOpsView(chatId: number) {
  const [L, chats, st] = await Promise.all([callOps(), getSetting<Record<string, number>>('callOperatorChats', {}), callStats(monthStartIso(0))]);
  const ch = chats || {};
  const lines = L.map((o, i) => {
    const tgId = o.id || ch[o.key];
    const x = tgId ? st.get(String(tgId)) : null;
    return `<b>${i + 1}. ${esc(o.label)}</b> · ${tgId ? '✅ botga ulangan' : '⚠️ /start bosmagan'}${x ? `\n   shu oy: yuborgan ${x.sent} · qo‘shilgan ${x.added} · aktiv ${x.active}` : ''}`;
  });
  await send(chatId, `👥 <b>Call operatorlar</b>\n\n${lines.join('\n') || '<i>Operator yo‘q</i>'}\n\n<i>Qo‘shish: username, t.me havola yoki botdagi xodimning telefon raqami.</i>`, {
    reply_markup: { inline_keyboard: [...L.map((o, i) => [ib(`🗑 ${o.label}`.slice(0, 60), `cq:opd:${i}`)]), [ib('➕ Operator qo‘shish', 'cq:op:0'), ib('⬅️ Call yuborganlar', 'cq:home:0')]] } });
}
const monthStartIso = (back = 0) => { const n = new Date(Date.now() + TZ); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - back, 1) - TZ).toISOString(); };
// Globus filiali aktiv guruhlari (Edutizimdan soatlik sinxron nusxasi)
type CGroup = { id: string; name: string; courseId: string; course: string; level: string; teacher: string; time: string; days: string; students: number };
async function callGroups(): Promise<CGroup[]> {
  const { data } = await admin.from('crm_edu_groups').select('id,name,data');
  const re = new RegExp(String((await getSetting<string>('callBranch', 'globus')) || 'globus'), 'i');
  return (data || []).filter((g: any) => (g.data?.state || 'active') === 'active' && re.test(String(g.data?.branch?.name || g.data?._branch?.name || 'globus')) && g.data?.course?.name)
    .map((g: any) => ({ id: String(g.id), name: String(g.data?.name || g.name || '').replace(/\s+/g, ' ').trim(), courseId: String(g.data?.courseId || g.data?.course?._id || ''), course: subjectOf(g.data.course.name),
      level: String(g.data?.subCourse?.name || '').trim(), teacher: tName(g.data?.teacher), time: g.data?.courseShift?.startHour ? `${g.data.courseShift.startHour}-${g.data.courseShift.endHour}` : '',
      days: String(g.data?.courseDay?.title || ''), students: Number(g.data?.students) || 0 }))
    .sort((a, b) => a.course.localeCompare(b.course) || a.level.localeCompare(b.level) || a.time.localeCompare(b.time));
}
const cgLine = (g: CGroup) => `${g.name}${g.teacher && g.teacher !== 'Ustoz' ? ` · ${g.teacher}` : ''}${g.days ? ` · ${g.days}` : ''} · ${g.students} o‘q.`;
const crLine = (o: any) => `📞 <b>#${o.id}</b> · 👤 <b>${esc(o.full_name)}</b>${o.phone ? ` · 📱 <code>${esc(o.phone)}</code>` : ''}\n📚 ${esc(o.course_name || '—')}${o.level ? ` · 🎚 ${esc(o.level)}` : ''}\n👥 ${o.group_name ? esc(o.group_name) : '<i>guruh tanlanmagan</i>'}${o.note ? `\n📝 ${esc(o.note)}` : ''}`;

// --- operator: yangi o'quvchi ---
async function callAskCourse(chatId: number, d: any) {
  const gs = await callGroups();
  const courses = [...new Set(gs.map(g => g.course))];
  if (!courses.length) return void send(chatId, '⚠️ Globus filialida aktiv guruh topilmadi (Edutizim sinxronini kuting).', { reply_markup: menu() });
  await setSession(chatId, 'cl_course', { ...d, courses });
  await send(chatId, `👤 <b>${esc(d.name)}</b> · 📱 ${esc(fmtPhone(d.phone))}\n\n📚 Qaysi kurs?`, { reply_markup: { inline_keyboard: [...courses.map((c, i) => [ib(`${subjIcon(c)} ${c} · ${gs.filter(g => g.course === c).length} guruh`, `cl:c:${i}`)]), [ib('❌ Bekor', 'x')]] } });
}
async function callAskLevel(chatId: number, d: any) {
  const gs = (await callGroups()).filter(g => g.course === d.course);
  const levels = [...new Set(gs.map(g => g.level || '—'))];
  if (levels.length <= 1) return callAskGroup(chatId, { ...d, level: levels[0] === '—' ? '' : levels[0] || '' });
  await setSession(chatId, 'cl_level', { ...d, levels });
  await send(chatId, `📚 ${esc(d.course)}\n\n🎚 Qaysi daraja?`, { reply_markup: { inline_keyboard: [...levels.map((l, i) => [ib(`🎚 ${l} · ${gs.filter(g => (g.level || '—') === l).length} guruh`, `cl:l:${i}`)]), [ib('❓ Daraja noma’lum (menejer aniqlaydi)', 'cl:l:-1')]] } });
}
async function callAskGroup(chatId: number, d: any) {
  const gs = (await callGroups()).filter(g => g.course === d.course && (!d.level || (g.level || '—') === d.level));
  await setSession(chatId, 'cl_group', { ...d, groups: gs.slice(0, 30) });
  await send(chatId, `📚 ${esc(d.course)}${d.level ? ` · 🎚 ${esc(d.level)}` : ''}\n\n👥 Qaysi guruh? (Globus filiali)`, { reply_markup: { inline_keyboard: [...gs.slice(0, 30).map((g, i) => [ib(`👥 ${cgLine(g)}`.slice(0, 64), `cl:g:${i}`)]), [ib('❓ Guruhni menejer tanlaydi', 'cl:g:-1')]] } });
}
async function callConfirm(chatId: number, d: any) {
  await setSession(chatId, 'cl_ok', d);
  await send(chatId, `🧾 <b>Tekshiring</b>\n\n👤 <b>${esc(d.name)}</b> · 📱 ${esc(fmtPhone(d.phone))}\n📚 ${esc(d.course)}${d.level ? ` · 🎚 ${esc(d.level)}` : ''}\n👥 ${d.groupName ? esc(d.groupName) : '<i>menejer tanlaydi</i>'}${d.note ? `\n📝 ${esc(d.note)}` : ''}\n\nMenejerlarga yuborilsinmi?`, { reply_markup: { inline_keyboard: [[ib('📨 Yuborish', 'cl:ok'), ib('❌ Bekor', 'x')]] } });
}
async function managerIds(): Promise<string[]> {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id').in('role', ['service', 'senior', 'top']);
  return [...new Set([...(await adminIds()), ...(data || []).map((r: any) => String(r.tg_id))])];
}
const crBtns = (id: number) => ({ inline_keyboard: [[ib('✅ Keldi — Edutizimga qo‘shish', `cq:a:${id}`)], [ib('👥 Guruhni o‘zgartirish', `cq:g:${id}`), ib('❌ Rad etish', `cq:r:${id}`)]] });
async function callSubmit(chatId: number, d: any, from: any, op: COp) {
  const { data: dup } = await admin.from('crm_edu_call_requests').select('id,caller_name,created_at,status').ilike('phone', `%${String(d.phone).replace(/\D/g, '').slice(-9)}`).neq('status', 'rejected').gte('created_at', new Date(Date.now() - 30 * DAY).toISOString()).limit(1);
  if (dup?.length) { await setSession(chatId, null); return void send(chatId, `ℹ️ Bu raqam ${dmy(new Date(dup[0].created_at).getTime())} da yuborilgan (#${dup[0].id}, ${esc(dup[0].caller_name || '')}) — takror yuborilmadi.`, { reply_markup: MENU_CALL }); }
  const { data: o, error } = await admin.from('crm_edu_call_requests').insert({
    caller_tg: from.id, caller_name: op.label, full_name: d.name, phone: d.phone, course_id: d.courseId || null, course_name: d.course || null, level: d.level || null,
    group_id: d.groupId || null, group_name: d.groupName || null, note: d.note || null
  }).select('*').single();
  await setSession(chatId, null);
  if (error || !o) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error?.message || '')}`, { reply_markup: MENU_CALL });
  const { data: ex } = await admin.from('crm_edu_students').select('full_name').eq('phone_digits', String(d.phone).replace(/\D/g, '').slice(-9)).limit(1);
  const exLine = ex?.length ? `\nℹ️ Bu raqam Edutizimda bor: ${esc(ex[0].full_name)} — tasdiqlansa unga buyurtma ochiladi.` : '';
  let n = 0;
  for (const id of await managerIds()) { const r = await send(id, `📞 <b>Call center yubordi</b> · ${esc(op.label)}\n\n${crLine(o)}${exLine}\n\nO‘quvchi kelgach “✅ Keldi” ni bosing — Edutizimga <b>sizning nomingizdan</b> yoziladi.`, { reply_markup: crBtns(o.id) }).catch(() => null); if (r?.ok) n++; }
  await send(chatId, `📨 <b>#${o.id}</b> menejerlarga yuborildi (${n} kishi).\nO‘quvchi kelib Edutizimga qo‘shilsa — shu yerga xabar keladi.`, { reply_markup: MENU_CALL });
}

// --- samaradorlik ---
async function callStats(fromIso: string, toIso?: string, callerTg?: number) {
  let q = admin.from('crm_edu_call_requests').select('id,caller_tg,caller_name,status,active_at,created_at').gte('created_at', fromIso);
  if (toIso) q = q.lt('created_at', toIso);
  if (callerTg) q = q.eq('caller_tg', callerTg);
  const { data } = await q;
  const by = new Map<string, { name: string; sent: number; added: number; active: number; rejected: number; pending: number }>();
  for (const o of data || []) {
    const k = String(o.caller_tg);
    const x = by.get(k) || by.set(k, { name: o.caller_name || k, sent: 0, added: 0, active: 0, rejected: 0, pending: 0 }).get(k)!;
    x.sent++;
    if (o.status === 'added') x.added++;
    if (o.active_at) x.active++;
    if (o.status === 'rejected') x.rejected++;
    if (['pending', 'failed', 'writing'].includes(o.status)) x.pending++;
  }
  return by;
}
const effLine = (x: any) => `📨 Yuborgan: <b>${x.sent}</b>\n✅ Kelib Edutizimga qo‘shilgan: <b>${x.added}</b> (${pct(x.added, x.sent)}%)\n🎓 Aktivga o‘tgan: <b>${x.active}</b> (${pct(x.active, x.sent)}%)\n⏳ Kutilmoqda: ${x.pending} · ❌ Rad: ${x.rejected}`;
async function callEffectiveness(chatId: number, callerTg: number) {
  const empty = { sent: 0, added: 0, active: 0, rejected: 0, pending: 0 };
  const cur = [...(await callStats(monthStartIso(0), undefined, callerTg)).values()][0] || empty;
  const prev = [...(await callStats(monthStartIso(1), monthStartIso(0), callerTg)).values()][0] || empty;
  const trend = (a: number, b: number) => a > b ? `📈 +${a - b}` : a < b ? `📉 −${b - a}` : '➖ teng';
  await send(chatId, `📊 <b>Samaradorligim · shu oy</b>\n\n${effLine(cur)}\n\n<b>O‘tgan oy:</b> yuborgan ${prev.sent} · qo‘shilgan ${prev.added} · aktiv ${prev.active}\n<b>Taqqoslash:</b> yuborish ${trend(cur.sent, prev.sent)} · qo‘shilgan ${trend(cur.added, prev.added)} · aktiv ${trend(cur.active, prev.active)}\n\n<i>Samaradorlik = yuborganlaringizdan nechtasi kelib, Edutizimga qo‘shilgani va guruhda aktiv o‘qiyotgani.</i>`, { reply_markup: MENU_CALL });
}
async function callMine(chatId: number, callerTg: number) {
  const { data } = await admin.from('crm_edu_call_requests').select('*').eq('caller_tg', callerTg).gte('created_at', monthStartIso(0)).order('created_at', { ascending: false }).limit(40);
  const L = data || [];
  await sendLong(chatId, L.length ? `📋 <b>Shu oy yuborganlarim (${L.length})</b>\n\n${L.map(o => `<b>#${o.id}</b> ${esc(o.full_name)} · ${esc(o.course_name || '')}${o.group_name ? ` · ${esc(o.group_name)}` : ''}\n   ${CALL_ST[o.status] || o.status}${o.active_at ? ' · 🎓 aktiv' : ''} · ${dmy(new Date(o.created_at).getTime())}`).join('\n')}` : '📋 Shu oy hali o‘quvchi yubormadingiz.', { reply_markup: MENU_CALL });
}

// --- operator profili (router) ---
async function callUpdate(update: any, op: COp) {
  const from = update.message?.from || update.callback_query?.from;
  const chatId = Number(update.message?.chat?.id ?? update.callback_query?.message?.chat?.id ?? from.id);
  const chats = (await getSetting<Record<string, number>>('callOperatorChats', {})) || {};
  if (Number(chats[op.key]) !== Number(from.id)) await admin.from('crm_settings').upsert({ key: 'callOperatorChats', value: { ...chats, [op.key]: Number(from.id) } });
  const s = await getSession(chatId);
  if (update.callback_query) {
    const q = update.callback_query, data = String(q.data || '');
    tg(await token(), 'answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
    if (data === 'x') { await setSession(chatId, null); return void send(chatId, '❌ Bekor qilindi.', { reply_markup: MENU_CALL }); }
    const [, k, iS] = data.split(':'); const i = Number(iS);
    if (k === 'c' && s.step === 'cl_course') {
      const course = s.data.courses?.[i]; if (!course) return callAskCourse(chatId, s.data);
      const g0 = (await callGroups()).find(g => g.course === course && g.courseId);
      const { courses: _c, ...rest } = s.data;
      return callAskLevel(chatId, { ...rest, course, courseId: g0?.courseId || '' });
    }
    if (k === 'l' && s.step === 'cl_level') { const { levels, ...rest } = s.data; return callAskGroup(chatId, { ...rest, level: i < 0 ? '' : levels?.[i] || '' }); }
    if (k === 'g' && s.step === 'cl_group') {
      const g = i < 0 ? null : s.data.groups?.[i];
      const { groups: _g, ...rest } = s.data;
      const d = { ...rest, groupId: g?.id || '', groupName: g ? cgLine(g) : '', level: rest.level || g?.level || '', courseId: g?.courseId || rest.courseId || '' };
      await setSession(chatId, 'cl_note', d);
      return void send(chatId, `📝 Izoh (ixtiyoriy): qachon keladi, ota-onasi, yoshi…\nYoki “${B_SKIP}”.`, { reply_markup: SKIP_KB });
    }
    if (data === 'cl:ok' && s.step === 'cl_ok') return callSubmit(chatId, s.data, from, op);
    return void send(chatId, 'Amal eskirgan — qaytadan boshlang.', { reply_markup: MENU_CALL });
  }
  const m = update.message;
  if (m.chat?.type !== 'private') return;
  const text = String(m.text || '').trim();
  if (text === '/start' || text === '/menu') {
    await setSession(chatId, null);
    return void send(chatId, `📞 <b>Call center profili</b> · ${esc(op.label)} · Registan LC (Globus filiali)\n\n• ${B_CL_NEW} — ism, telefon, kurs, daraja va guruhni tanlab menejerlarga yuborasiz\n• O‘quvchi kelib, menejer tasdiqlasa — Edutizimga qo‘shiladi va sizga xabar keladi\n• Guruhda aktiv o‘qiy boshlasa — yana xabar keladi\n• ${B_CL_EFF} — oy davomida nechta yuborganingiz va natijasi`, { reply_markup: MENU_CALL });
  }
  if (text === B_CANCEL || text === '/cancel') { await setSession(chatId, null); return void send(chatId, '❌ Bekor qilindi.', { reply_markup: MENU_CALL }); }
  if (text === B_CL_NEW) { await setSession(chatId, 'cl_name', {}); return void send(chatId, '👤 O‘quvchining familiya va ismini yozing:', { reply_markup: CANCEL_KB }); }
  if (text === B_CL_MY) return callMine(chatId, from.id);
  if (text === B_CL_EFF) return callEffectiveness(chatId, from.id);
  switch (s.step) {
    case 'cl_name':
      if (text.split(/\s+/).length < 2 || text.length > 60) return void send(chatId, 'Familiya va ismni to‘liq yozing (masalan: Aliyev Vali).');
      await setSession(chatId, 'cl_phone', { name: text.replace(/\s+/g, ' ') });
      return void send(chatId, '📱 Telefon raqami (o‘quvchi yoki ota-onasi):', { reply_markup: CANCEL_KB });
    case 'cl_phone': {
      const ph = normPhone(text);
      if (!ph) return void send(chatId, 'Raqamni to‘g‘ri yozing, masalan: 90 123 45 67');
      await send(chatId, '✅', { reply_markup: MENU_CALL });
      return callAskCourse(chatId, { ...s.data, phone: ph });
    }
    case 'cl_note':
      await send(chatId, '✅', { reply_markup: MENU_CALL });
      return callConfirm(chatId, { ...s.data, note: text === B_SKIP ? '' : text.slice(0, 300) });
  }
  await send(chatId, 'Pastdagi tugmalardan tanlang.', { reply_markup: MENU_CALL });
}

// --- menejerlar: 📞 Call yuborganlar ---
async function callInbox(chatId: number) {
  const { data } = await admin.from('crm_edu_call_requests').select('*').in('status', ['pending', 'failed']).order('created_at').limit(15);
  const st = await callStats(monthStartIso(0));
  const eff = [...st.values()].map(x => `• <b>${esc(x.name)}</b>: yuborgan ${x.sent} · qo‘shilgan ${x.added} (${pct(x.added, x.sent)}%) · aktiv ${x.active} (${pct(x.active, x.sent)}%)`).join('\n');
  await send(chatId, `📞 <b>Call center yuborganlar</b>\n\n<b>Shu oy:</b>\n${eff || '<i>hali yo‘q</i>'}\n\n⏳ Kelishi kutilayotganlar: <b>${(data || []).length}</b>`, { reply_markup: { inline_keyboard: [[ib('🗂 Shu oy hammasi', 'cq:all:0'), ib('👥 Operatorlar', 'cq:ops:0')]] } });
  for (const o of data || []) await send(chatId, `${crLine(o)}\n✍️ ${esc(o.caller_name || '')} · ${dmy(new Date(o.created_at).getTime())}${o.status === 'failed' ? `\n⚠️ Oldingi urinish: ${esc(o.result || '')}` : ''}`, { reply_markup: crBtns(o.id) });
}
async function callDecide(chatId: number, data: string, s: any, from: any) {
  const [, act, idS, gi] = data.split(':');
  const id = Number(idS);
  if (act === 'all') {
    const { data: L } = await admin.from('crm_edu_call_requests').select('*').gte('created_at', monthStartIso(0)).order('created_at', { ascending: false }).limit(60);
    return sendLong(chatId, (L || []).length ? `🗂 <b>Shu oy call yuborganlar (${L!.length})</b>\n\n${L!.map(o => `<b>#${o.id}</b> ${esc(o.full_name)} · ${esc(o.course_name || '')} · ${esc(o.caller_name || '')}\n   ${CALL_ST[o.status] || o.status}${o.active_at ? ' · 🎓 aktiv' : ''}${o.manager_name ? ` · ${esc(o.manager_name)}` : ''} · ${dmy(new Date(o.created_at).getTime())}`).join('\n')}` : 'Shu oy hali yo‘q.');
  }
  if (act === 'home') return callInbox(chatId);
  if (['op', 'ops', 'opd', 'opdy'].includes(act) && role() !== 'top') return void send(chatId, '⛔ Operatorlarni faqat top menejer boshqaradi.');
  if (act === 'ops') return callOpsView(chatId);
  if (act === 'op') {
    await setSession(chatId, 'cq_op', {});
    return void send(chatId, '➕ <b>Call operator qo‘shish</b>\n\nYozing:\n• Telegram username — <b>@Registan_Karshi_Manager</b>\n• yoki t.me havola\n• yoki telefon raqami (botga /start bosib, raqamini yuborgan bo‘lsa)', { reply_markup: CANCEL_KB });
  }
  if (act === 'opd' || act === 'opdy') {
    const L = await callOps(); const o = L[id];
    if (!o) return callOpsView(chatId);
    if (act === 'opd') return void send(chatId, `🗑 <b>${esc(o.label)}</b> call operatorlikdan olinsinmi? (Yuborganlari tarixi saqlanadi.)`, { reply_markup: { inline_keyboard: [[ib('✅ Ha', `cq:opdy:${id}`), ib('❌ Yo‘q', 'cq:ops:0')]] } });
    await saveOps(L.filter((_, i) => i !== id));
    if (o.byRole && o.id) { await admin.from('crm_edu_bot_users').update({ role: 'blocked', updated_at: new Date().toISOString() }).eq('tg_id', o.id).eq('role', 'call'); await syncCommands(o.id, 'none'); }
    const ch = { ...((await getSetting<Record<string, number>>('callOperatorChats', {})) || {}) }; const tgId = o.id || ch[o.key]; delete ch[o.key];
    await admin.from('crm_settings').upsert({ key: 'callOperatorChats', value: ch });
    if (tgId) await send(tgId, '📞 Call operator profilingiz yopildi.', { reply_markup: { remove_keyboard: true } }).catch(() => {});
    await send(chatId, `🗑 ${esc(o.label)} olib tashlandi.`);
    return callOpsView(chatId);
  }
  if (act === 'u') {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    return setRole(chatId, id, 'call', from);
  }
  const { data: o } = await admin.from('crm_edu_call_requests').select('*').eq('id', id).maybeSingle();
  if (!o) return void send(chatId, 'So‘rov topilmadi.');
  const who = me()?.full_name || from?.first_name || '';
  if (act === 'g') {
    const gs = (await callGroups()).filter(g => !o.course_name || g.course === o.course_name);
    await setSession(chatId, 'cq_g', { id, groups: gs.slice(0, 30) });
    return void send(chatId, `👥 <b>#${id}</b> ${esc(o.full_name)} · ${esc(o.course_name || '')} — qaysi guruh?`, { reply_markup: { inline_keyboard: gs.slice(0, 30).map((g, i) => [ib(`${g.level ? g.level + ' · ' : ''}${cgLine(g)}`.slice(0, 64), `cq:gs:${id}:${i}`)]) } });
  }
  if (act === 'gs') {
    const g = s.step === 'cq_g' && s.data.id === id ? s.data.groups?.[Number(gi)] : null;
    if (!g) return void send(chatId, 'Amal eskirgan — qaytadan “👥 Guruhni o‘zgartirish”.');
    await setSession(chatId, null);
    const { data: u } = await admin.from('crm_edu_call_requests').update({ group_id: g.id, group_name: cgLine(g), level: g.level || o.level, course_id: g.courseId || o.course_id, course_name: g.course }).eq('id', id).select('*').maybeSingle();
    return void send(chatId, `✅ Guruh o‘zgardi:\n\n${crLine(u || o)}`, { reply_markup: crBtns(id) });
  }
  if (['added', 'rejected', 'writing'].includes(o.status)) return void send(chatId, `ℹ️ #${id} allaqachon ko‘rib chiqilgan (${CALL_ST[o.status]}${o.manager_name ? ', ' + esc(o.manager_name) : ''}).`);
  if (act === 'r') {
    const { data: upd } = await admin.from('crm_edu_call_requests').update({ status: 'rejected', manager_tg: chatId, manager_name: who, decided_at: new Date().toISOString() }).eq('id', id).in('status', ['pending', 'failed']).select('id');
    if (!upd?.length) return void send(chatId, `ℹ️ #${id} allaqachon ko‘rib chiqilgan.`);
    await send(chatId, `❌ #${id} rad etildi.`);
    return void send(o.caller_tg, `❌ <b>#${id}</b> ${esc(o.full_name)} — menejer ${esc(who)} rad etdi (kelmadi yoki mos emas).`).catch(() => {});
  }
  // ✅ Keldi → Edutizimga (bir marta yozish)
  const { data: lock } = await admin.from('crm_edu_call_requests').update({ status: 'writing', manager_tg: chatId, manager_name: who }).eq('id', id).in('status', ['pending', 'failed']).select('id');
  if (!lock?.length) return void send(chatId, `ℹ️ #${id} allaqachon ko‘rib chiqilmoqda.`);
  await typing(chatId);
  const d9 = String(o.phone || '').replace(/\D/g, '').slice(-9);
  const { data: ex } = d9 ? await admin.from('crm_edu_students').select('id,full_name').eq('phone_digits', d9).limit(1) : { data: [] as any[] };
  const exId = ex?.[0]?.id ? String(ex[0].id) : undefined;
  const r = await edu('pushLead', { asTg: chatId, requirePersonal: true, force: true, students: [{ fullName: o.full_name, phone: o.phone || '', eduStudentId: exId }], courseId: o.course_id || undefined });
  const res = r.results?.[0];
  const ok = !!(r.ok && res?.ok && !res.skipped && r.personal);
  const msg = !r.ok ? String(r.error || 'Xatolik') : res?.skipped ? String(res.message) : !res?.ok ? String(res?.message || 'Xatolik') : (exId ? 'Buyurtma (mavjud o‘quvchi)' : 'Lid yaratildi');
  const sid = res?.studentId || exId || null;
  await admin.from('crm_edu_call_requests').update({ status: ok ? 'added' : 'failed', result: msg.slice(0, 300), edu_student_id: sid, edu_order_id: res?.orderId || null, decided_at: new Date().toISOString() }).eq('id', id);
  if (!ok) {
    const fix = r.needAccount ? '\n\n🔑 Avval “Edutizim akkauntim” orqali akkauntingizni ulang, keyin qayta bosing.' : '';
    return void send(chatId, `⚠️ #${id} Edutizimga yozilmadi: ${esc(msg)}${fix}`, { reply_markup: { inline_keyboard: [[ib('🔁 Qayta urinish', `cq:a:${id}`), ib('❌ Rad etish', `cq:r:${id}`)], ...(r.needAccount ? [[ib('🔑 Edutizim akkauntim', 'acc')]] : [])] } });
  }
  // Guruh va daraja — Edutizimdagi o'quvchi kartasiga izoh bo'lib (menejer guruhga qo'shganda ko'radi)
  if (sid) await edu('comment', { asTg: chatId, studentId: sid, prefix: '[Bot] ', text: `Call center (${o.caller_name || ''}) yubordi #${id}: ${o.course_name || ''}${o.level ? ' · ' + o.level : ''}${o.group_name ? ' · guruh: ' + o.group_name : ''}${o.note ? ' · ' + o.note : ''}` }).catch(() => {});
  await send(chatId, `✅ #${id} Edutizimga sizning nomingizdan qo‘shildi (${esc(msg)}).\n\n${crLine(o)}${o.group_id ? '\n\n👥 Guruhga qo‘shishni Edutizimda bajaring — o‘quvchi guruhda aktiv bo‘lgach, operatorga avtomatik xabar boradi.' : ''}`, { reply_markup: menu() });
  await send(o.caller_tg, `✅ <b>O‘quvchi Edutizimga qo‘shildi</b>\n\n👤 <b>${esc(o.full_name)}</b> · ${esc(o.course_name || '')}${o.group_name ? `\n👥 ${esc(o.group_name)}` : ''}\n🎧 Menejer: ${esc(who)}\n\nGuruhda aktiv o‘qiy boshlasa, yana xabar beraman.`).catch(() => {});
  await notifyOthers(`📞 Call: <b>${esc(o.full_name)}</b> · ${esc(o.course_name || '')} — Edutizimga qo‘shildi · operator ${esc(o.caller_name || '')}, menejer ${esc(who)}`, chatId);
}
// ⏰ Aktivga o'tganlarni kuzatish (bot-jobs har tickda; 20 daqiqada bir marta): o'quvchi Edutizimda faol guruhda bo'lsa → operatorga xabar
async function callTrack(force = false) {
  const last = await getSetting<number>('callTrackAt', 0);
  if (!force && Date.now() - Number(last || 0) < 20 * 60_000) return { skipped: true };
  await admin.from('crm_settings').upsert({ key: 'callTrackAt', value: Date.now() });
  const { data: L } = await admin.from('crm_edu_call_requests').select('*').eq('status', 'added').is('active_at', null).gte('created_at', new Date(Date.now() - 90 * DAY).toISOString()).limit(300);
  let n = 0;
  for (const o of L || []) {
    const d9 = String(o.phone || '').replace(/\D/g, '').slice(-9);
    let st: any = null;
    if (o.edu_student_id) st = (await admin.from('crm_edu_students').select('id,full_name,data').eq('id', o.edu_student_id).maybeSingle()).data;
    if (!st && d9) st = ((await admin.from('crm_edu_students').select('id,full_name,data').eq('phone_digits', d9).limit(1)).data || [])[0];
    const act = (st?.data?.groupsList || []).filter((g: any) => g?.state === 'active');
    if (!act.length) continue;
    const grp = act.map((g: any) => g.name).filter(Boolean).join(', ').slice(0, 120);
    await admin.from('crm_edu_call_requests').update({ active_at: new Date().toISOString(), active_group: grp || null, edu_student_id: o.edu_student_id || String(st.id) }).eq('id', o.id).is('active_at', null);
    n++;
    await send(o.caller_tg, `🎓 <b>O‘quvchi aktivga o‘tdi!</b>\n\n👤 <b>${esc(o.full_name)}</b>${grp ? `\n👥 ${esc(grp)}` : ''}\n📞 #${o.id} · ${dmy(new Date(o.created_at).getTime())} da yuborgansiz`).catch(() => {});
  }
  return { checked: (L || []).length, activated: n };
}

// Menejerga kelgan, hali tasdiqlanmagan so'rovlar
async function leadInbox(chatId: number) {
  const { data } = await admin.from('crm_edu_lead_requests').select('*').eq('manager_tg', chatId).in('status', ['pending', 'failed']).order('created_at').limit(10);
  if (!data?.length) return void send(chatId, '📥 Sizga kelgan kutilayotgan so‘rov yo‘q.', { reply_markup: menu() });
  for (const o of data) await send(chatId, `${lrLine(o)}\n✍️ ${esc(o.created_by_name)}${o.status === 'failed' ? `\n⚠️ Oldingi urinish: ${esc(o.result)}` : ''}`, { reply_markup: { inline_keyboard: [[ib('✅ Tasdiqlash', `lq:a:${o.id}`), ib('❌ Rad etish', `lq:r:${o.id}`)]] } });
}

// ---------------------------------------------------------
// 📊 Hisobot / 🔄 Sinxron
// ---------------------------------------------------------
async function report(chatId: number) {
  await typing(chatId);
  const tz = 5 * 3600_000;
  const dayStart = new Date(Math.floor((Date.now() + tz) / 86400_000) * 86400_000 - tz).toISOString();
  const weekStart = new Date(Date.now() - 7 * 86400_000).toISOString();
  const [all, groups, leadsDay, leadsWeek, lastSync, ops, meta] = await Promise.all([
    allBalances(),
    admin.from('crm_edu_groups').select('id', { count: 'exact', head: true }),
    admin.from('crm_edu_pushes').select('id', { count: 'exact', head: true }).eq('ok', true).gte('created_at', dayStart),
    admin.from('crm_edu_pushes').select('id', { count: 'exact', head: true }).eq('ok', true).gte('created_at', weekStart),
    admin.from('crm_sync_log').select('created_at,ok').eq('source', 'edutizim').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    admin.from('crm_sync_log').select('stats').eq('source', 'edutizim-kassa').eq('ok', true).gte('created_at', dayStart),
    edu('kassaMeta')
  ]);
  const debt = all.filter(s => s.balance < 0);
  const t = (iso?: string) => iso ? new Date(iso).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const cbs = meta.ok ? (meta.cashboxes || []).map((c: any) => `🏦 <b>${esc(c.name)}</b>\n   💵 Naqd: ${sum(c.cash)}\n   💳 Karta: ${sum(c.card)}\n   🖲 Terminal: ${sum(c.terminal)}`).join('\n') : `⚠️ Kassa: ${esc(meta.error || '')}`;
  await send(chatId,
    `📊 <b>Edutizim hisoboti</b>${meta.branch ? ` · ${esc(meta.branch.name)}` : ''}\n\n` +
    `👥 O‘quvchilar: <b>${all.length}</b> · guruhlar: <b>${groups.count ?? 0}</b>\n` +
    `🔴 Qarzdorlar: <b>${debt.length}</b> · jami qarz: <b>${sum(-debt.reduce((a, b) => a + b.balance, 0))}</b>\n` +
    `➕ Lidlar (CRM/bot): bugun <b>${leadsDay.count ?? 0}</b> · 7 kun <b>${leadsWeek.count ?? 0}</b>\n` +
    `💰 Bot orqali kassa amallari bugun: <b>${(ops.data || []).length}</b>\n\n${cbs}\n\n` +
    `🔄 Oxirgi sinxron: ${t(lastSync.data?.created_at)} ${lastSync.data ? (lastSync.data.ok ? '✅' : '⚠️') : ''}`,
    { reply_markup: menu() });
}

async function sync(chatId: number) {
  await send(chatId, '⏳ Edutizim bilan sinxronlanmoqda… (30–60 soniya)');
  const r = await edu('sync');
  await send(chatId, r.ok ? `✅ Sinxron tugadi: <b>${r.students}</b> o‘quvchi, <b>${r.groups}</b> guruh (${Math.round((r.ms || 0) / 1000)} s)` : `⚠️ Sinxron xatosi: ${esc(r.error)}`, { reply_markup: menu() });
}

// ---------------------------------------------------------
// 💰 Kassa: kirim / chiqim
// ---------------------------------------------------------
// 📱 Kassa Mini App'da (davomat ilovasining “💰 Kassa” bo'limi)
async function kassaAppRow(): Promise<any[][]> {
  const url = await getSetting<string>('eduAttendanceAppUrl', '');
  return url ? [[{ text: '📱 Kassani Mini App’da ochish', web_app: { url: `${url.split('#')[0]}#kassa` } }]] : [];
}
async function kassaStart(chatId: number, kind: 'in' | 'out', student: any = null) {
  if (role() !== 'top') return void send(chatId, '⛔ Kassa amallari faqat top menejer uchun.', { reply_markup: menu() });
  await typing(chatId);
  const meta = await edu('kassaMeta');
  if (!meta.ok) return void send(chatId, `⚠️ Edutizim kassasi: ${esc(meta.error)}`, { reply_markup: menu() });
  const types = (meta.types || []).filter((t: any) => t.type === (kind === 'in' ? 'payIn' : 'payOut') && t.subtype !== 'employee' && (!student || t.subtype === 'student'));
  const cashboxes = (meta.cashboxes || []).filter((c: any) => !c.frozen);
  if (!types.length || !cashboxes.length) return void send(chatId, '⚠️ Edutizim’da mos kassa yoki kirim/chiqim turi topilmadi.', { reply_markup: menu() });
  const data = { kind, types, methods: meta.methods || [], cashboxes, student };
  if (student) {
    const t = types.find((x: any) => /student to.?ladi/i.test(x.name)) || types[0];
    await setSession(chatId, 'k_amount', { ...data, type: t });
    return void send(chatId, `💰 <b>Kirim</b> · ${esc(t.name)}\n${line(student)}\n\n💵 Summani yozing (masalan: <code>350000</code> yoki <code>350k</code>):`, { reply_markup: CANCEL_KB });
  }
  await setSession(chatId, 'k_type', data);
  const btns = types.map((t: any, i: number) => ib(String(t.name).slice(0, 32), `kt:${i}`));
  const rows = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  await send(chatId, kind === 'in' ? '💰 <b>Kassaga kirim</b> — turini tanlang:' : '💸 <b>Kassadan chiqim</b> — turini tanlang:', { reply_markup: { inline_keyboard: rows } });
}

const methodName = (m: any) => String(m?.name || '').replace(/\s+/g, ' ').trim();
function summary(d: any) {
  return `${d.kind === 'in' ? '💰 <b>KIRIM</b>' : '💸 <b>CHIQIM</b>'} · ${esc(d.type?.name)}\n` +
    (d.student ? `👤 ${esc(d.student.name)}${d.student.phone ? ' · ' + esc(d.student.phone) : ''}\n` : '') +
    `💵 <b>${sum(d.amount)}</b> · 💳 ${esc(methodName(d.method))}\n🏦 ${esc(d.cashbox?.name)}${d.comment ? `\n📝 ${esc(d.comment)}` : ''}`;
}
async function askMethod(chatId: number, d: any) {
  await setSession(chatId, 'k_method', d);
  const btns = (d.methods || []).map((m: any, i: number) => ib(methodName(m).slice(0, 30), `km:${i}`));
  const rows = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  await send(chatId, '✅', { reply_markup: menu() });
  await send(chatId, `💵 Summa: <b>${sum(d.amount)}</b>\n\n💳 To‘lov usuli:`, { reply_markup: { inline_keyboard: rows } });
}
async function askComment(chatId: number, d: any) {
  await setSession(chatId, 'k_comment', d);
  await send(chatId, '📝 Izoh yozing (masalan: “Noyabr to‘lovi”, “Qog‘oz, 5 pachka”) yoki o‘tkazib yuboring:', { reply_markup: SKIP_KB });
}
async function confirm(chatId: number, d: any) {
  await setSession(chatId, 'k_confirm', d);
  await send(chatId, '✅', { reply_markup: menu() });
  await send(chatId, `${summary(d)}\n\nTasdiqlaysizmi? Amal Edutizim kassasiga darhol yoziladi.`, { reply_markup: { inline_keyboard: [[ib('✅ Tasdiqlash', 'ok'), ib('❌ Bekor', 'x')]] } });
}
async function execute(chatId: number, d: any, from: any) {
  await setSession(chatId, 'k_busy', {});
  await typing(chatId);
  const by = from?.username ? '@' + from.username : (from?.first_name || '');
  const r = await edu('kassaPay', { asTg: chatId,
    kind: d.kind, cashboxId: d.cashbox?.id, paymentTransactionId: d.type?.id, paymentMethodId: d.method?.id,
    amount: d.amount, studentId: d.student?.id || undefined, comment: `[Bot ${by}] ${d.comment || d.type?.name || ''}`.trim(), by
  });
  await setSession(chatId, null);
  if (!r.ok) return void send(chatId, `⚠️ Kassaga yozilmadi: ${esc(r.error)}\n\n${summary(d)}`, { reply_markup: menu() });
  const rows: any[] = [];
  if (r.id) rows.push([ib('↩️ Bu amalni bekor qilish', `kx:${r.id}`)]);
  await sticker(chatId, 'bajarildi');
  await send(chatId, `✅ <b>Kassaga yozildi</b>\n\n${summary(d)}`, rows.length ? { reply_markup: { inline_keyboard: rows } } : { reply_markup: menu() });
  await notifyOthers(`${d.kind === 'in' ? '💰 Kirim' : '💸 Chiqim'}: ${esc(d.type?.name)} · <b>${sum(d.amount)}</b>${d.student ? ' · ' + esc(d.student.name) : ''}${d.comment ? ' · ' + esc(d.comment) : ''} · ${esc(by)}`, from?.id);
}

// ---------------------------------------------------------
// Router
// ---------------------------------------------------------
// =========================================================
// 👥 Foydalanuvchilar va rollar
// =========================================================
// 🎨 Bo'lim stikerlari (brand/stickers/*.webp), file_id keshlanadi
const STICKER_BASE = 'https://raw.githubusercontent.com/bekmurodovm460-sudo/Registancrm/refs/heads/claude/html-site-web-platform-pltyl0/brand/stickers/';
const stickerIds = new Map<string, string>();
async function sticker(chatId: number | string, key: string) {
  try {
    if (!stickerIds.size) { const saved = await cached<Record<string, string>>('eduStickerIds', {}, 600_000); Object.entries(saved || {}).forEach(([k, v]) => stickerIds.set(k, v)); }
    const r = await tg(await token(), 'sendSticker', { chat_id: chatId, sticker: stickerIds.get(key) || `${STICKER_BASE}${key}.webp` });
    const fid = r?.result?.sticker?.file_id;
    if (fid && stickerIds.get(key) !== fid) {
      stickerIds.set(key, fid);
      await admin.from('crm_settings').upsert({ key: 'eduStickerIds', value: Object.fromEntries(stickerIds) });
    }
  } catch { /* stiker ixtiyoriy */ }
}
const STICKER_OF: Record<string, string> = {
  [B_IN]: 'kirim', [B_OUT]: 'chiqim', [B_ATT]: 'davomat', [B_RISK]: 'xavf', [B_STATS]: 'statistika', [B_EXP]: 'xarajat', [B_INK]: 'hisobot', '/inkassa': 'hisobot',
  [B_DEBT]: 'qarz', [B_FIND]: 'qidir', [B_TEACH]: 'oqituvchi', [B_TASKS]: 'vazifa', [B_LEAD]: 'lid', [B_ORDER]: 'lid', [B_LREQ]: 'lid', [B_VOUCH]: 'statistika', [B_ADMIN]: 'boshqaruv',
  [B_MY]: 'natijam', [B_MYTASK]: 'vazifa', [B_MYDEBT]: 'qarz', [B_BELL]: 'qongiroq', [B_PRICE]: 'narx', [B_NEW]: 'lid', [B_MGR]: 'oqituvchi', '/qongiroq': 'qongiroq', '/narx': 'narx',
  '/kirim': 'kirim', '/chiqim': 'chiqim', '/davomat': 'davomat', '/xavf': 'xavf', '/statistika': 'statistika', '/xarajat': 'xarajat', '/xarajat_oy': 'xarajat',
  '/qarz': 'qarz', '/qidir': 'qidir', '/oqituvchilar': 'oqituvchi', '/vazifalar': 'vazifa', '/lid': 'lid', '/boshqaruv': 'boshqaruv', '/natijam': 'natijam', '/vazifalarim': 'vazifa'
};

// "Menu" tugmasidagi buyruqlar — rolga qarab, ikonkali
const C = (command: string, description: string) => ({ command, description });
const CMDS: Record<string, any[]> = {
  top: [C('start', '🏠 Bosh menyu'), C('davomat', '📅 Davomat — kelmaganlar va izohlar'), C('xavf', '⚠️ Xavf ostida — notcoming'),
    C('kirim', '💰 Kassaga kirim'), C('chiqim', '💸 Kassadan chiqim'), C('statistika', '📈 Aktiv o‘quvchilar va qarz'),
    C('xarajat', '🧾 Xarajatlar — haftalik'), C('xarajat_oy', '🗓 Xarajatlar — oylik'), C('inkassa', '💵 Naqd inkassa — Juma bankka'), C('jadval', '🗓 Dars jadvali (PDF)'), C('kitoblar', '📚 Kitob buyurtmalari'), C('regbooks', '📦 REGBOOKS — kitob buyurtma'), C('ombor', '📦 Kitoblar ombori'), C('montaj', '🎬 Video montaj'), C('ai', '🤖 AI yordamchi'), C('raqamlar', '📞 Kerakli raqamlar'), C('qarz', '🔴 Qarzdorlar'),
    C('qidir', '🔍 O‘quvchini qidirish'), C('oqituvchilar', '👩‍🏫 O‘qituvchilar hisoboti va Excel'), C('yangilar', '🆕 Yangi talabalar'), C('menejerlar', '🎧 Menejerlar konversiyasi'), C('vazifalar', '📋 Ustozlar vazifalari'),
    C('lid', '➕ Yangi lid'), C('buyurtma', '📝 O‘quvchiga buyurtma'), C('lidsorov', '📥 Menga kelgan lid so‘rovlari'), C('vaucher', '🎟 Vaucherlar — kiritilishi kerak summa'), C('individual', '👤 Individual o‘quvchilar (naqd)'), C('boshqaruv', '⚙️ Rollar, hisobot, sinxron'), C('akkaunt', '🔑 Edutizim akkauntim'), C('cancel', '❌ Bekor qilish')],
  senior: [C('start', '🏠 Bosh menyu'), C('davomat', '📅 Davomat — kelmaganlar va izohlar'), C('xavf', '⚠️ Xavf ostida — notcoming'),
    C('yangilar', '🆕 Yangi talabalar'), C('menejerlar', '🎧 Menejerlar konversiyasi'), C('statistika', '📈 Aktiv o‘quvchilar va qarz'),
    C('xarajat', '🧾 Xarajatlar — haftalik'), C('xarajat_oy', '🗓 Xarajatlar — oylik'), C('inkassa', '💵 Naqd inkassa — Juma bankka'), C('jadval', '🗓 Dars jadvali (PDF)'), C('ombor', '📦 Kitoblar ombori'), C('regbooks', '📦 REGBOOKS — kitob buyurtma'), C('raqamlar', '📞 Kerakli raqamlar'), C('qongiroq', '🔔 Kassa qo‘ng‘iroqchalari'), C('narx', '💲 Narx nazorati'),
    C('qarz', '🔴 Qarzdorlar'), C('qidir', '🔍 O‘quvchini qidirish'), C('oqituvchilar', '👩‍🏫 O‘qituvchilar hisoboti va Excel'), C('vazifalar', '📋 Ustozlar vazifalari'),
    C('lid', '➕ Yangi lid'), C('buyurtma', '📝 O‘quvchiga buyurtma'), C('lidsorov', '📥 Menga kelgan lid so‘rovlari'), C('vaucher', '🎟 Vaucherlar — kiritilishi kerak summa'), C('akkaunt', '🔑 Edutizim akkauntim'), C('cancel', '❌ Bekor qilish')],
  service: [C('start', '🏠 Bosh menyu'), C('davomat', '📅 Davomat — kelmaganlar va izohlar'), C('xavf', '⚠️ Xavf ostida — notcoming'),
    C('yangilar', '🆕 Yangi talabalar'), C('natijam', '📊 Mening konversiyam'), C('jadval', '🗓 Dars jadvali (PDF)'), C('raqamlar', '📞 Kerakli raqamlar'), C('qidir', '🔍 O‘quvchini qidirish'), C('qarz', '🔴 Qarzdorlar'), C('lid', '➕ Yangi lid'), C('buyurtma', '📝 O‘quvchiga buyurtma'), C('lidsorov', '📥 Menga kelgan lid so‘rovlari'), C('akkaunt', '🔑 Edutizim akkauntim'), C('cancel', '❌ Bekor qilish')],
  teacher: [C('start', '🏠 Bosh menyu'), C('natijam', '📊 Mening natijam — konversiya'), C('vazifalarim', '📋 Vazifalarim'), C('jadval', '🗓 Dars jadvali (PDF)'), C('kitob', '📚 Kitob olish (guruh bo‘yicha)'), C('raqamlar', '📞 Kerakli raqamlar'), C('akkaunt', '🔑 Edutizim akkauntim'), C('cancel', '❌ Bekor qilish')],
  media: [C('start', '🏠 Bosh menyu'), C('ai', '🤖 AI yordamchi'), C('montaj', '🎬 Video montaj'), C('jadval', '🗓 Dars jadvali (PDF)'), C('raqamlar', '📞 Kerakli raqamlar'), C('cancel', '❌ Bekor qilish')],
  director: [C('start', '🏠 Bosh menyu'), C('hisobot', '📑 Hisobotlar'), C('statistika', '📈 Aktiv o‘quvchilar va qarz'), C('xarajat', '🧾 Xarajatlar'), C('inkassa', '💵 Naqd inkassa'), C('davomat', '📅 Davomat'), C('oqituvchilar', '👩‍🏫 O‘qituvchilar'), C('ai', '🤖 AI yordamchi'), C('cancel', '❌ Bekor qilish')],
  none: [C('start', '🚀 Boshlash — raqamni yuborish')]
};
async function syncCommands(chatId: number | string, r: Role) {
  await tg(await token(), 'setMyCommands', { commands: CMDS[r] || CMDS.none, scope: { type: 'chat', chat_id: Number(chatId) } }).catch(() => {});
  // Pastki chapdagi Mini App tugmasi: xodimlarga — 📱 Markaz (yoki 📊 Davomat / 🎬 Montaj), qolganlarga — buyruqlar
  await tg(await token(), 'setChatMenuButton', { chat_id: Number(chatId), menu_button: await menuButtonFor(r) }).catch(() => {});
}

async function resolveUser(from: any): Promise<{ role: Role; user: any }> {
  if (!from?.id) return { role: 'none', user: null };
  if ((await ownerIds()).includes(String(from.id))) return { role: 'top', user: { tg_id: from.id, full_name: from.first_name || 'Owner', owner: true } };
  const { data } = await admin.from('crm_edu_bot_users').select('*').eq('tg_id', from.id).maybeSingle();
  // Rahbar: ruxsatlar katta menejer bilan bir xil (hammasini ko'radi, kassa/SMS o'zgartirmaydi), o'z menyusi va hisobotlari bilan
  if (data?.role === 'director') return { role: 'senior', user: { ...data, director: true } };
  return { role: (data?.role as Role) || 'none', user: data };
}
async function topIds(): Promise<string[]> {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id').eq('role', 'top');
  return [...new Set([...(await adminIds()), ...(data || []).map(r => String(r.tg_id))])];
}
async function notifyTops(text: string, extra: Record<string, unknown> = {}, exceptId?: number) {
  for (const id of await topIds()) if (id !== String(exceptId)) await send(id, text, extra).catch(() => {});
}
let empCache: { at: number; list: any[] } | null = null;
async function employeesList() {
  if (empCache && Date.now() - empCache.at < 600_000) return empCache.list;
  const r = await edu('employees');
  empCache = { at: Date.now(), list: r.ok ? r.employees : [] };
  return empCache.list;
}

// 💼 Moliyachi botga o'zi kiradi: Edutizim raqami + paroli → bot Edutizim'ga kirib tekshiradi →
// lavozimi moliya/buxgalter/kassir bo'lsa (yoki top ruxsat bergan raqam) — darhol 💼 Moliyachi; aks holda topga so'rov.
const FIN_POS = /moliya|buxgalter|bugalter|бухгалт|kassir|кассир|hisobchi|finans|финанс|accountant|cashier/i;
const TEACH_POS = /o.?qituvchi|ustoz|teacher|преподав|учител|mentor|murabbiy/i;
const MGR_POS = /menejer|manager|менеджер|administrator|администратор|operator|оператор|sotuv|registrator|resepshn|reception/i;
// Edutizim lavozimi → bot roli (top/katta menejer/rahbar avtomatik berilmaydi — top tasdiqlaydi)
function roleByPosition(pos: string, emp: any): Role | null {
  if (FIN_POS.test(pos)) return 'finance';
  if (TEACH_POS.test(pos) || (Number(emp?.activeGroups) > 0 && !MGR_POS.test(pos))) return 'teacher';
  if (MGR_POS.test(pos)) return 'service';
  return null;
}
// 🏫 Moliyachi kirganda (va istalgan payt) filial tanlaydi — barcha moliya bo'limlari shu filial bo'yicha
async function finBranchPick(chatId: number | string, intro = '') {
  const brs = await finBranches();
  const { data: u } = await admin.from('crm_edu_bot_users').select('branch_id').eq('tg_id', Number(chatId)).maybeSingle();
  const cur = u?.branch_id || '';
  const extra = ((await getSetting<string[]>('finExtraBranches', ['Qarshi Imperial'])) || []).filter(n => !brs.some(b => brShort(b.name).toLowerCase() === brShort(n).toLowerCase()));
  await send(chatId, `${intro ? intro + '\n\n' : ''}🏫 <b>Qaysi filial moliyasi bilan ishlaysiz?</b>\nQo‘ng‘iroqlar, va’dalar, nazorat va KPI shu filial bo‘yicha ko‘rsatiladi. Keyin “${B_FBR}” tugmasi bilan almashtirasiz.${extra.length ? `\n<i>Hali ulanmagan: ${extra.map(esc).join(', ')} — Edutizim’da bot akkauntiga (yoki shu filial moliyachisi o‘z logini bilan kirsa) avtomatik qo‘shiladi.</i>` : ''}`, {
    reply_markup: { inline_keyboard: [...brs.map(b => [ib(`${cur === b.id ? '✅ ' : '🏫 '}${brShort(b.name)}`, `fbs:${b.id}`)]), [ib(`${!cur ? '✅ ' : ''}Barcha filiallar`, 'fbs:all')]] }
  });
}
async function finLoginStart(chatId: number) {
  await setSession(chatId, 'flg_phone', {});
  await send(chatId, '🔑 <b>Edutizim login bilan kirish</b>\nO‘qituvchi, moliyachi va menejerlar — Edutizim’dagi lavozimingizga qarab bo‘lim avtomatik ochiladi.\n\nEdutizim’ga kiradigan <b>telefon raqamingizni</b> yozing:', { reply_markup: CANCEL_KB });
}
async function finLoginStep(chatId: number, s: any, m: any, text: string) {
  if (text === B_CANCEL || text === '/cancel') { await setSession(chatId, null); return void send(chatId, '❌ Bekor qilindi.', { reply_markup: { remove_keyboard: true } }); }
  if (s.step === 'flg_phone') {
    const ph = normPhone(text);
    if (!ph) return void send(chatId, 'Raqamni to‘g‘ri yozing: +998 90 123 45 67');
    await setSession(chatId, 'flg_pass', { phone: ph });
    return void send(chatId, '🔒 Edutizim parolingizni yozing (xabar darhol o‘chiriladi):', { reply_markup: CANCEL_KB });
  }
  // flg_pass
  if (m.message_id) await tg(await token(), 'deleteMessage', { chat_id: chatId, message_id: m.message_id }).catch(() => {});
  if (text.length < 4) return void send(chatId, 'Parolni to‘liq yozing.');
  await setSession(chatId, null);
  await typing(chatId);
  const from = m.from || {};
  const name0 = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'Moliyachi';
  const r = await edu('linkAccount', { phone: s.data.phone, password: text, tgId: chatId, name: name0 });
  if (!r.ok) return void send(chatId, `⚠️ Kirib bo‘lmadi: ${esc(r.error)}\nQaytadan: /moliyachi`, { reply_markup: { remove_keyboard: true } });
  const digits = s.data.phone.slice(-9);
  const emp = (await employeesList()).find((e: any) => e.digits === digits);
  const pos = [emp?.role, ...(emp?.roles || [])].filter(Boolean).join(', ');
  const allow = ((await getSetting<string[]>('finLoginPhones', [])) || []).map(x => String(x).replace(/\D/g, '').slice(-9));
  const brs: { id: string; name: string }[] = r.branches || [];
  const name = emp?.name || name0;
  const { data: ex } = await admin.from('crm_edu_bot_users').select('role').eq('tg_id', from.id).maybeSingle();
  if (ex && !['none', 'pending', 'blocked', 'finance'].includes(ex.role)) return void send(chatId, `✅ Edutizim akkauntingiz ulandi. Siz botda allaqachon ${ROLE_NAME[ex.role] || ex.role} sifatida ro‘yxatdasiz.`);
  if (ex?.role === 'blocked') return void send(chatId, '⛔ Botdan foydalanishga ruxsat yo‘q.');
  const newRole: Role | null = allow.includes(digits) ? 'finance' : roleByPosition(pos, emp);
  const branch_id = brs.length === 1 ? brs[0].id : null;
  await admin.from('crm_edu_bot_users').upsert({ tg_id: from.id, role: newRole || 'pending', full_name: name, phone: s.data.phone, employee_id: emp?.id || null, tg_username: from.username || null, branch_id, updated_at: new Date().toISOString() });
  const brTxt = brs.map(b => brShort(b.name)).join(', ') || '—';
  if (newRole) {
    await syncCommands(from.id, newRole);
    await sticker(chatId, 'bajarildi');
    const hint: Record<string, string> = { finance: '📞 Bugungi qo‘ng‘iroqlar · 🤝 Va’dalar · 📊 Moliya nazorati · 💼 KPI', teacher: '📊 Mening natijam · 🔴 Qarzdor o‘quvchilarim · 📚 Kitob buyurtma · 🗓 Dars jadvali', service: '📅 Davomat · ⚠️ Xavf ostida · ➕ Lid · 📞 Bugungi qo‘ng‘iroqlar' };
    await send(chatId, `✅ Xush kelibsiz, <b>${esc(name)}</b>!\nSiz <b>${ROLE_NAME[newRole]}</b> sifatida kirdingiz · filial: <b>${esc(brTxt)}</b>\n🔒 Parol xabaringiz o‘chirildi. Bot orqali yozgan izohlaringiz Edutizim’da sizning nomingizdan tushadi.\n\n${hint[newRole] || ''} — pastdagi menyuda. To‘liq menyu: /start`, { reply_markup: menuFor(newRole) });
    if (newRole === 'finance') await finBranchPick(chatId);
    await notifyTops(`🔑 <b>${ROLE_NAME[newRole]} botga o‘zi kirdi</b> (Edutizim login bilan)\n👤 ${esc(name)}${from.username ? ' · @' + esc(from.username) : ''} · ${esc(s.data.phone)}\n🗂 Lavozim: ${esc(pos || '—')} · filial: ${esc(brTxt)}`, { reply_markup: { inline_keyboard: [[ib('🎭 Rolni o‘zgartirish', `ur:${from.id}`), ib('⛔ Bloklash', `ua:${from.id}:blocked`)]] } }).catch(() => {});
    return;
  }
  await send(chatId, `🔐 Edutizim akkauntingiz tasdiqlandi (${esc(name)}), lekin lavozimingiz bo‘yicha rolni avtomatik aniqlab bo‘lmadi${pos ? ` (${esc(pos)})` : ''}.\n📨 Top menejerga so‘rov yuborildi — tasdiqlasa, shu yerga xabar keladi.`, { reply_markup: { remove_keyboard: true } });
  await notifyTops(`🆕 <b>Botga kirish so‘rovi</b> (Edutizim login tasdiqlandi)\n👤 ${esc(name)}${from.username ? ' · @' + esc(from.username) : ''} · ${esc(s.data.phone)}\n🗂 Lavozim: ${esc(pos || 'topilmadi')} · filial: ${esc(brTxt)}\n\nRolini tanlang:`, { reply_markup: { inline_keyboard: [[ib('👩‍🏫 O‘qituvchi', `ua:${from.id}:teacher`), ib('💼 Moliyachi', `ua:${from.id}:finance`), ib('🎧 Servis', `ua:${from.id}:service`)], [ib('🧭 Katta', `ua:${from.id}:senior`), ib('👑 Top', `ua:${from.id}:top`), ib('📞 Call center', `ua:${from.id}:call`)], [ib('⛔ Rad etish', `ua:${from.id}:blocked`)]] } }).catch(() => {});
}
async function askContact(chatId: number, first = '') {
  await sticker(chatId, 'welcome');
  await send(chatId, `👋 Assalomu alaykum${first ? ', <b>' + esc(first) + '</b>' : ''}!\n\n🏛 <b>Registan · Markaz</b> — xodimlar boti.\nKirish uchun <b>telefon raqamingizni</b> yuboring:\n• pastdagi <b>📱 Raqamni yuborish</b> tugmasini bosing (ko‘rinmasa — yozish joyi yonidagi ⌨️ belgisini bosing), yoki\n• raqamni yozing: <b>+998 90 123 45 67</b>\n\nTop menejer tasdiqlagach bot ochiladi.`, {
    reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }]], resize_keyboard: true, is_persistent: true, input_field_placeholder: '+998 90 123 45 67' }
  });
  await send(chatId, '⚡ Tezroq: Edutizim raqami va parolingiz bilan kiring — o‘qituvchi, moliyachi va menejerlarga bo‘lim <b>darhol</b> ochiladi (tasdiq kutilmaydi):', { reply_markup: { inline_keyboard: [[ib('🔑 Edutizim login bilan kirish', 'flg:start')]] } });
}

async function directorJoin(chatId: number, from: any, phone: string, emp: any = null) {
  const name = emp?.name || [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username;
  await admin.from('crm_edu_bot_users').upsert({ tg_id: from.id, role: 'director', full_name: name, phone: phone || null, employee_id: emp?.id || null, tg_username: from.username || null, updated_at: new Date().toISOString() });
  await syncCommands(from.id, 'director');
  await sticker(chatId, 'welcome');
  await send(chatId, `🎉 Xush kelibsiz, <b>${esc(name)}</b>!\nSiz <b>👔 Rahbar</b> sifatida ulandingiz — ro‘yxatdan o‘tish shart emas.\n\nKunlik (20:00), haftalik (dushanba) va oylik (1-sana) hisobotlar hamda Juma kungi inkassa shu chatga avtomatik keladi. Istalgan hisobotni “📑 Hisobotlar” bo‘limida ochishingiz mumkin.`, { reply_markup: MENU_DIRECTOR });
  await notifyTops(`👔 <b>Rahbar botga ulandi</b>: ${esc(name)}${from.username ? ' · @' + esc(from.username) : ''}${phone ? ' · ' + esc(phone) : ''}\nEndi barcha hisobotlar uning lichkasiga boradi.`, { reply_markup: { inline_keyboard: [[ib('⛔ Bloklash', `ua:${from.id}:blocked`)]] } });
}

async function register(chatId: number, m: any) {
  const c = m.contact;
  if (c && c.user_id !== m.from?.id) return void send(chatId, '📱 Faqat o‘zingizning raqamingizni yuboring.');
  // Tugma orqali — Telegram tasdiqlagan raqam; qo'lda yozilgan — tasdiqlanmagan (top baribir rolni tasdiqlaydi)
  const verified = !!c;
  const digits = String(c ? c.phone_number : normPhone(String(m.text || '')) || '').replace(/\D/g, '').slice(-9);
  if (digits.length !== 9) return askContact(chatId, m.from?.first_name);
  const emp = (await employeesList()).find((e: any) => e.digits === digits);
  const name = emp?.name || [m.from.first_name, m.from.last_name].filter(Boolean).join(' ');
  const dirNames = ((await getSetting<string[]>('directorUsernames', [])) || []).map(x => String(x).toLowerCase().replace(/^@/, ''));
  if (m.from.username && dirNames.includes(String(m.from.username).toLowerCase())) return directorJoin(chatId, m.from, '+998' + digits, emp);
  // Top oldindan qo'shgan raqam (faqat Telegram tasdiqlagan raqamda) — darhol shu rol
  const pre = (await getSetting<Record<string, string>>('eduPreApproved', {})) || {};
  if (verified && pre[digits]) {
    const role0 = pre[digits] as Role;
    const { [digits]: _used, ...rest } = pre;
    await admin.from('crm_settings').upsert({ key: 'eduPreApproved', value: rest });
    if (role0 === 'director') return directorJoin(chatId, m.from, '+998' + digits, emp);
    await admin.from('crm_edu_bot_users').upsert({ tg_id: m.from.id, role: role0, full_name: name, phone: '+998' + digits, employee_id: emp?.id || null, tg_username: m.from.username || null, updated_at: new Date().toISOString() });
    await syncCommands(m.from.id, role0);
    await sticker(chatId, 'welcome');
    await send(chatId, `🎉 Xush kelibsiz, <b>${esc(name)}</b>! Siz <b>${ROLE_NAME[role0]}</b> sifatida ulandingiz.\n\nPastdagi tugmalardan foydalaning 👇`, { reply_markup: menuFor(role0) });
    if (role0 === 'finance') await finBranchPick(chatId);
    await notifyTops(`✅ Oldindan qo‘shilgan xodim botga kirdi: <b>${esc(name)}</b> · +998${digits} — ${ROLE_NAME[role0]}`, { reply_markup: { inline_keyboard: [[ib('✏️ Rolni o‘zgartirish', `ur:${m.from.id}`)]] } });
    return;
  }
  // @username ro'yxatda bo'lsa yoki Edutizim xodimi (Telegram tasdiqlagan raqam) — tasdiqsiz
  const un0 = String(m.from.username || '').toLowerCase();
  const ua = un0 ? (await allowedUsers())[un0] : undefined;
  if (ua) { const u = await allowedUsers(); delete u[un0]; await admin.from('crm_settings').upsert({ key: 'eduAllowedUsernames', value: u }); return autoJoin(chatId, m.from, ua as Role, name, '+998' + digits, emp, 'ruxsat etilganlar ro‘yxati'); }
  if (verified && emp && await autoApproveOn()) {
    const r0 = roleByPosition([emp.role, ...(emp.roles || [])].filter(Boolean).join(', '), emp);
    if (r0) return autoJoin(chatId, m.from, r0, name, '+998' + digits, emp, `Edutizim lavozimi: ${emp.role || '—'}`);
  }
  await admin.from('crm_edu_bot_users').upsert({ tg_id: m.from.id, role: 'pending', full_name: name, phone: '+998' + digits, employee_id: emp?.id || null, tg_username: m.from.username || null, updated_at: new Date().toISOString() });
  await send(chatId, `✅ So‘rovingiz yuborildi.\n👤 ${esc(name)} · +998${digits}${emp ? '\n🗂 Edutizim’da topildi' : ''}\n\nTop menejer rolingizni tasdiqlashi bilan xabar beramiz.`, { reply_markup: { remove_keyboard: true } });
  await notifyTops(`🆕 <b>Botga kirish so‘rovi</b>\n👤 ${esc(name)}${m.from.username ? ' · @' + esc(m.from.username) : ''}\n📱 +998${digits}${verified ? ' ✅ (Telegram tasdiqlagan)' : ' ⚠️ (qo‘lda yozilgan — Telegram tasdiqlamagan)'}\n🗂 Edutizim: ${emp ? 'xodim topildi ✅' : 'topilmadi ⚠️'}${pre[digits] ? `\n📝 Oldindan qo‘shilgan rol: ${ROLE_NAME[pre[digits]] || pre[digits]}` : ''}\n\nRolini tanlang:`, {
    reply_markup: { inline_keyboard: [[ib('👑 Top', `ua:${m.from.id}:top`), ib('🧭 Katta', `ua:${m.from.id}:senior`), ib('🎧 Servis', `ua:${m.from.id}:service`), ib('👩‍🏫 O‘qituvchi', `ua:${m.from.id}:teacher`)], [ib('👔 Rahbar', `ua:${m.from.id}:director`), ib('🎬 Media', `ua:${m.from.id}:media`), ib('⛔ Rad etish', `ua:${m.from.id}:blocked`)], [ib('💼 Moliyachi', `ua:${m.from.id}:finance`), ib('📞 Call center', `ua:${m.from.id}:call`)]] }
  });
}

async function setRole(chatId: number, tgId: number, newRole: Role, by: any) {
  const { data: u } = await admin.from('crm_edu_bot_users').update({ role: newRole, approved_by: by?.id || null, updated_at: new Date().toISOString() }).eq('tg_id', tgId).select('*').maybeSingle();
  if (!u) return void send(chatId, 'Foydalanuvchi topilmadi.');
  await send(chatId, `✅ ${esc(u.full_name)} — ${ROLE_NAME[newRole]}${newRole === 'teacher' && !u.employee_id ? '\n⚠️ Edutizim’da o‘qituvchi topilmadi (telefon mos emas) — “Mening natijam” ishlamaydi.' : ''}`);
  if (newRole === 'blocked') { await syncCommands(tgId, 'none'); await send(tgId, '⛔ Botga kirish rad etildi.', { reply_markup: { remove_keyboard: true } }); return void send(tgId, 'Xato bo‘lsa, top menejerga so‘rov yuboring:', { reply_markup: { inline_keyboard: [[ib('🔁 Qayta so‘rov yuborish', 'brq')]] } }); }
  await syncCommands(tgId, newRole);
  await sticker(tgId, 'welcome');
  await send(tgId, `🎉 Tasdiqlandingiz: <b>${ROLE_NAME[newRole]}</b>\n\nPastdagi tugmalardan foydalaning 👇`, { reply_markup: menuFor(newRole) });
}

async function usersPanel(chatId: number) {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,role,phone').order('role').order('full_name').limit(60);
  const list = data || [];
  await send(chatId, `👥 <b>Bot foydalanuvchilari</b> (${list.length})\n\n` + (list.map(u => `${ROLE_NAME[u.role] || u.role} — ${esc(u.full_name)} · ${esc(u.phone || '')}`).join('\n') || 'Hali yo‘q. Xodim botga /start yozib raqamini yuboradi.'), {
    reply_markup: { inline_keyboard: [[ib('➕ Xodim qo‘shish (raqam bilan)', 'pa:add')], ...(list.some(u => u.role === 'blocked') ? [[ib(`⛔ Bloklanganlar (${list.filter(u => u.role === 'blocked').length})`, 'ub:list')]] : []), ...list.filter(u => u.role !== 'blocked').slice(0, 30).map(u => [ib(`✏️ ${String(u.full_name).slice(0, 30)}`, `ur:${u.tg_id}`)])] }
  });
  const pre = (await getSetting<Record<string, string>>('eduPreApproved', {})) || {};
  const keys = Object.keys(pre);
  if (keys.length) await send(chatId, `📝 <b>Oldindan qo‘shilgan raqamlar</b> (xodim botga kirib raqamini tugma orqali yuborsa, shu rolni oladi):\n${keys.map(d => `• +998${d} — ${ROLE_NAME[pre[d]] || pre[d]}`).join('\n')}`, {
    reply_markup: { inline_keyboard: keys.slice(0, 20).map(d => [ib(`❌ +998${d}`, `pa:rm:${d}`)]) }
  });
}
// ⛔ Bloklanganlar: ro'yxat, ochish (rol tanlash) va tahrirlash (ism / raqam)
async function blockedPanel(chatId: number) {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,phone,updated_at').eq('role', 'blocked').order('updated_at', { ascending: false }).limit(40);
  if (!data?.length) return void send(chatId, '✅ Bloklangan foydalanuvchi yo‘q.', { reply_markup: { inline_keyboard: [[ib('⬅️ Foydalanuvchilar', 'adm:users')]] } });
  await send(chatId, `⛔ <b>Bloklanganlar</b> (${data.length})\n\n${data.map((u, i) => `${i + 1}. <b>${esc(u.full_name)}</b> · ${esc(u.phone || '—')} · <code>${u.tg_id}</code>`).join('\n')}\n\n<i>🔓 Ochish — rol tanlab qayta ruxsat berish. ✏️ — ism yoki raqamni tuzatish.</i>`, {
    reply_markup: { inline_keyboard: [...data.slice(0, 30).map(u => [ib(`🔓 ${String(u.full_name).slice(0, 24)}`, `ur:${u.tg_id}`), ib('✏️ Tahrirlash', `ue:${u.tg_id}`)]), [ib('⬅️ Foydalanuvchilar', 'adm:users')]] }
  });
}
async function userEditMenu(chatId: number, tgId: number) {
  const { data: u } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,phone,role,employee_id').eq('tg_id', tgId).maybeSingle();
  if (!u) return void send(chatId, 'Foydalanuvchi topilmadi.');
  await send(chatId, `✏️ <b>${esc(u.full_name)}</b>\n📱 ${esc(u.phone || '—')}\n🎭 ${ROLE_NAME[u.role] || u.role}\n🗂 Edutizim: ${u.employee_id ? 'bog‘langan ✅' : 'bog‘lanmagan'}\n🆔 <code>${u.tg_id}</code>`, {
    reply_markup: { inline_keyboard: [[ib('👤 Ismni o‘zgartirish', `ue:n:${tgId}`), ib('📱 Raqamni o‘zgartirish', `ue:p:${tgId}`)], [ib(u.role === 'blocked' ? '🔓 Ochish (rol berish)' : '🎭 Rolni o‘zgartirish', `ur:${tgId}`)], [ib('⬅️ Foydalanuvchilar', 'adm:users')]] }
  });
}
async function userEditSave(chatId: number, s: Session, text: string) {
  const { tgId, field } = s.data || {};
  if (!tgId) { await setSession(chatId, null); return; }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (field === 'p') {
    const ph = normPhone(text);
    if (!ph) return void send(chatId, 'Raqamni to‘g‘ri yozing: +998 90 123 45 67');
    patch.phone = ph;
    // Edutizim xodimi shu raqam bilan topilsa — bog'laymiz
    const emp = (await employeesList()).find((e: any) => e.digits === ph.slice(-9));
    if (emp) patch.employee_id = emp.id;
  } else {
    const name = text.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (name.length < 3) return void send(chatId, 'Ism va familiyani to‘liq yozing.');
    patch.full_name = name;
  }
  await admin.from('crm_edu_bot_users').update(patch).eq('tg_id', Number(tgId));
  await setSession(chatId, null);
  await send(chatId, '✅ Saqlandi.', { reply_markup: menu() });
  return userEditMenu(chatId, Number(tgId));
}
// Bloklangan foydalanuvchi qayta so'rov yuboradi (kuniga bir marta)
async function blockedRequest(chatId: number, from: any) {
  const { data: u } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,phone,role,updated_at').eq('tg_id', chatId).maybeSingle();
  if (!u || u.role !== 'blocked') return;
  const key = `eduUnblockReq:${chatId}`, today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
  if ((await getSetting<string>(key, '')) === today) return void send(chatId, '⏳ So‘rovingiz bugun yuborilgan. Top menejer javobini kuting.');
  await admin.from('crm_settings').upsert({ key, value: today });
  await notifyTops(`🔓 <b>Blokdan chiqarish so‘rovi</b>\n👤 ${esc(u.full_name)}${from?.username ? ' · @' + esc(from.username) : ''}\n📱 ${esc(u.phone || '—')}\n🆔 <code>${u.tg_id}</code>\n\nRuxsat berasizmi?`, { reply_markup: { inline_keyboard: [[ib('🔓 Ochish (rol tanlash)', `ur:${u.tg_id}`), ib('✏️ Tahrirlash', `ue:${u.tg_id}`)]] } });
  await send(chatId, '📨 So‘rovingiz top menejerga yuborildi. Ruxsat berilsa, bot o‘zi xabar beradi.');
}

// =========================================================
// ✅ Ruxsat etilganlar (BotFather'dagi "Allowed users" o'rniga — bot ichida):
// telefon yoki @username + rol → odam botga kirishi bilan tasdiqsiz o'z bo'limini oladi;
// "Edutizim xodimlari avtomatik" — Telegram tasdiqlagan raqam Edutizim xodimiga mos kelsa, lavozimiga qarab rol.
// =========================================================
const AL_ROLES: [string, Role][] = [['top', 'top'], ['katta', 'senior'], ['rahbar', 'director'], ['servis', 'service'], ['menejer', 'service'], ['o‘qituvchi', 'teacher'], ['oqituvchi', 'teacher'], ['ustoz', 'teacher'], ['moliyachi', 'finance'], ['moliya', 'finance'], ['media', 'media'], ['call', 'call'], ['operator', 'call']];
const roleOfWord = (w: string): Role | null => { const t = w.toLowerCase().replace(/[ʻʼ'`]/g, '‘'); const f = AL_ROLES.find(([k]) => t.startsWith(k.replace(/[ʻʼ'`]/g, '‘'))); return f ? f[1] : null; };
async function allowedUsers(): Promise<Record<string, string>> { return ((await getSetting<Record<string, string>>('eduAllowedUsernames', {})) || {}) as Record<string, string>; }
async function autoApproveOn() { return (await getSetting<boolean>('eduAutoApproveStaff', true)) !== false; }
async function allowedPanel(chatId: number) {
  const [pre, users, auto] = await Promise.all([getSetting<Record<string, string>>('eduPreApproved', {}), allowedUsers(), autoApproveOn()]);
  const ph = Object.entries(pre || {}), un = Object.entries(users);
  await send(chatId, `✅ <b>Ruxsat etilganlar</b> (BotFather’dagi “Allowed users” — endi bot ichida)\nRo‘yxatdagi odam botga kirishi bilan <b>tasdiqsiz</b> o‘z bo‘limini oladi.\n\n🤖 Edutizim xodimlari avtomatik: <b>${auto ? '✅ yoqilgan' : '❌ o‘chiq'}</b>\n<i>Telegram tasdiqlagan raqam Edutizim’dagi xodimga mos kelsa — lavozimiga qarab (o‘qituvchi / moliyachi / menejer) darhol kiradi. Top, katta menejer va rahbar hech qachon avtomatik berilmaydi.</i>\n\n📱 <b>Raqamlar (${ph.length}):</b>\n${ph.map(([d, r]) => `• +998${d} — ${ROLE_NAME[r] || r}`).join('\n') || '—'}\n\n👤 <b>Username (${un.length}):</b>\n${un.map(([u, r]) => `• @${esc(u)} — ${ROLE_NAME[r] || r}`).join('\n') || '—'}`, {
    reply_markup: { inline_keyboard: [
      [ib('➕ Raqam', 'pa:add'), ib('➕ @username', 'al:addu'), ib('📋 Ro‘yxat (bir yo‘la)', 'al:bulk')],
      [ib(auto ? '❌ Avtomatikni o‘chirish' : '✅ Avtomatikni yoqish', 'al:auto')],
      ...ph.slice(0, 12).map(([d]) => [ib(`❌ +998${d}`, `pa:rm:${d}`)]), ...un.slice(0, 12).map(([u]) => [ib(`❌ @${u}`, `al:rmu:${u}`)]),
      [ib('⬅️ Boshqaruv', 'adm:home')]] }
  });
}
async function allowedCallback(chatId: number, data: string) {
  if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
  const [, act, a, b] = data.split(':');
  if (act === 'list') return allowedPanel(chatId);
  if (act === 'auto') { await admin.from('crm_settings').upsert({ key: 'eduAutoApproveStaff', value: !(await autoApproveOn()) }); return allowedPanel(chatId); }
  if (act === 'addu') { await setSession(chatId, 'al_user', {}); return void send(chatId, '➕ Telegram @username yozing (masalan <b>@ali_ustoz</b>):', { reply_markup: CANCEL_KB }); }
  if (act === 'bulk') { await setSession(chatId, 'al_bulk', {}); return void send(chatId, '📋 Har qatorda: <b>raqam yoki @username + rol</b>\nMasalan:\n<code>+998901234567 o‘qituvchi\n@ali_moliya moliyachi\n93 444 55 66 servis</code>\nRollar: o‘qituvchi, moliyachi, servis, media, katta, rahbar, top', { reply_markup: CANCEL_KB }); }
  if (act === 'rmu') { const u = await allowedUsers(); delete u[a]; await admin.from('crm_settings').upsert({ key: 'eduAllowedUsernames', value: u }); return allowedPanel(chatId); }
  if (act === 'setu' && /^[a-z0-9_]{4,32}$/.test(a) && ['top', 'senior', 'director', 'service', 'teacher', 'media', 'finance', 'call'].includes(b)) {
    const { data: ex } = await admin.from('crm_edu_bot_users').select('tg_id').ilike('tg_username', a).maybeSingle();
    await setSession(chatId, null);
    if (ex) return setRole(chatId, Number(ex.tg_id), b as Role, als.getStore()?.from);
    const u = await allowedUsers(); u[a] = b;
    await admin.from('crm_settings').upsert({ key: 'eduAllowedUsernames', value: u });
    await send(chatId, `✅ @${esc(a)} — ${ROLE_NAME[b]}. Botga /start bosishi bilan shu rol bilan kiradi.`);
    return allowedPanel(chatId);
  }
}
async function allowedStep(chatId: number, s: any, text: string): Promise<boolean> {
  if (s.step === 'al_user') {
    const u = text.replace(/^(https?:\/\/)?t\.me\//i, '').replace(/^@/, '').trim().toLowerCase();
    if (!/^[a-z0-9_]{4,32}$/.test(u)) { await send(chatId, 'Username yozing, masalan <b>@ali_ustoz</b>'); return true; }
    await send(chatId, `👤 @${esc(u)} — qaysi rol?`, { reply_markup: { inline_keyboard: [
      [ib('👩‍🏫 O‘qituvchi', `al:setu:${u}:teacher`), ib('💼 Moliyachi', `al:setu:${u}:finance`), ib('🎧 Servis', `al:setu:${u}:service`)],
      [ib('🎬 Media', `al:setu:${u}:media`), ib('🧭 Katta', `al:setu:${u}:senior`), ib('👔 Rahbar', `al:setu:${u}:director`), ib('👑 Top', `al:setu:${u}:top`)], [ib('📞 Call center', `al:setu:${u}:call`)]] } });
    return true;
  }
  if (s.step === 'al_bulk') {
    const pre = { ...((await getSetting<Record<string, string>>('eduPreApproved', {})) || {}) }, users = await allowedUsers();
    const ok: string[] = [], bad: string[] = [];
    for (const line of text.split('\n').map(x => x.trim()).filter(Boolean)) {
      const r0 = roleOfWord(line.split(/\s+/).slice(-1)[0] || '');
      const um = line.match(/@([A-Za-z0-9_]{4,32})/);
      const ph = um ? null : normPhone(line.replace(/\s+\S+$/, ''));
      if (!r0 || (!um && !ph)) { bad.push(line); continue; }
      if (um) users[um[1].toLowerCase()] = r0; else pre[ph!.slice(-9)] = r0;
      ok.push(`${um ? '@' + um[1] : ph} — ${ROLE_NAME[r0]}`);
    }
    await admin.from('crm_settings').upsert({ key: 'eduPreApproved', value: pre });
    await admin.from('crm_settings').upsert({ key: 'eduAllowedUsernames', value: users });
    await setSession(chatId, null);
    await send(chatId, `✅ Qo‘shildi: ${ok.length}${ok.length ? '\n' + ok.map(esc).join('\n') : ''}${bad.length ? `\n\n⚠️ Tushunilmadi (${bad.length}):\n${bad.map(esc).join('\n')}` : ''}`, { reply_markup: menu() });
    await allowedPanel(chatId);
    return true;
  }
  return false;
}
// Ro'yxatdagi @username yoki Edutizim xodimi — tasdiqsiz kirish
async function autoJoin(chatId: number, from: any, role0: Role, name: string, phone: string | null, emp: any, why: string) {
  if (role0 === 'director') return directorJoin(chatId, from, phone || '', emp);
  await admin.from('crm_edu_bot_users').upsert({ tg_id: from.id, role: role0, full_name: name, phone, employee_id: emp?.id || null, tg_username: from.username || null, updated_at: new Date().toISOString() });
  await syncCommands(from.id, role0);
  await sticker(chatId, 'welcome');
  await send(chatId, `🎉 Xush kelibsiz, <b>${esc(name)}</b>! Siz <b>${ROLE_NAME[role0]}</b> sifatida ulandingiz.\n\nPastdagi tugmalardan foydalaning 👇 · to‘liq menyu: /start`, { reply_markup: menuFor(role0) });
  if (role0 === 'finance') await finBranchPick(chatId);
  await notifyTops(`✅ <b>${esc(name)}</b> botga kirdi — ${ROLE_NAME[role0]} (${why})${phone ? ' · ' + esc(phone) : ''}${from.username ? ' · @' + esc(from.username) : ''}`, { reply_markup: { inline_keyboard: [[ib('✏️ Rolni o‘zgartirish', `ur:${from.id}`), ib('⛔ Bloklash', `ua:${from.id}:blocked`)]] } }).catch(() => {});
}
async function preApproveCallback(chatId: number, data: string) {
  if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
  const [, act, d, r0] = data.split(':');
  const pre = (await getSetting<Record<string, string>>('eduPreApproved', {})) || {};
  if (act === 'add') { await setSession(chatId, 'pa_phone', {}); return void send(chatId, '➕ Xodimning telefon raqamini yozing (masalan +998 90 123 45 67):', { reply_markup: CANCEL_KB }); }
  if (act === 'rm') { delete pre[d]; await admin.from('crm_settings').upsert({ key: 'eduPreApproved', value: pre }); return allowedPanel(chatId); }
  if (act === 'set' && /^\d{9}$/.test(d) && ['top', 'senior', 'director', 'service', 'teacher', 'media', 'finance', 'call'].includes(r0)) {
    // Shu raqam botda allaqachon bo'lsa — darhol rol beramiz
    const { data: ex } = await admin.from('crm_edu_bot_users').select('tg_id').eq('phone', '+998' + d).maybeSingle();
    if (ex) { await setSession(chatId, null); return setRole(chatId, Number(ex.tg_id), r0 as Role, als.getStore()?.from); }
    pre[d] = r0;
    await admin.from('crm_settings').upsert({ key: 'eduPreApproved', value: pre });
    await setSession(chatId, null);
    return void send(chatId, `✅ +998${d} — ${ROLE_NAME[r0]} sifatida oldindan qo‘shildi.\nXodim botga kirib, <b>📱 Raqamni yuborish</b> tugmasini bossa, darhol shu rol bilan ulanadi.\n\nXodimga yuboring: botni oching → Start → 📱 Raqamni yuborish.`, { reply_markup: menu() });
  }
}

// =========================================================
// 🎓 Imtihon boti ruxsatlari (nazoratchi / ustoz) — Markaz botidan boshqarish
// =========================================================
async function eprList(chatId: number) {
  const [{ data }, reqs] = await Promise.all([admin.from('crm_proctors').select('*').order('active', { ascending: false }).order('full_name').limit(60), proctorRequests()]);
  const L = data || [];
  const rq = Object.entries(reqs);
  const lines = L.map((p: any, i: number) => `${p.active ? '🟢' : '⛔'} <b>${esc(p.full_name)}</b> · ${PR_ROLE[p.role] || p.role} · <code>${esc(p.phone)}</code>${p.school_id ? ` · ${esc(p.school_id)}` : ''}${p.tg_user_id ? ' · ✅ botda' : ' · ⚠️ botga kirmagan'}`);
  const rows: any[] = L.slice(0, 30).map((p: any) => [ib(`${p.active ? '⛔ Bloklash' : '🟢 Ochish'} · ${String(p.full_name).slice(0, 22)}`, `epr:t:${p.id}`), ...(p.role === 'maktab' ? [] : [ib(p.role === 'ustoz' ? '→ 👮' : '→ 👩‍🏫', `epr:r:${p.id}`)])]);
  rq.slice(0, 10).forEach(([id, r]) => rows.unshift([ib(`🆕 ${r.name.slice(0, 16)}: 👮`, `epr:q:n:${id}`), ib('👩‍🏫', `epr:q:u:${id}`), ib('🏫', `epr:q:m:${id}`), ib('⛔', `epr:q:r:${id}`)]));
  rows.push([ib('➕ Raqam bilan qo‘shish', 'epr:add')], [ib('⬅️ Boshqaruv', 'adm:home')]);
  await sendLong(chatId, `🎓 <b>Imtihon boti ruxsatlari</b>\nNazoratchi, ustoz va 🏫 maktab vakillari — raqami bilan; ular botda “📱 Raqamni yuborish” orqali kiradi.\n${rq.length ? `\n🆕 <b>Kutilayotgan so‘rovlar: ${rq.length}</b>\n${rq.map(([, r]) => `• ${esc(r.name)} · +998${esc(r.digits)}${r.username ? ' · @' + esc(r.username) : ''}`).join('\n')}\n` : ''}\n${lines.join('\n') || '<i>Hali yo‘q</i>'}`, { reply_markup: { inline_keyboard: rows } });
}
async function eprCallback(chatId: number, data: string, s: any) {
  const p = data.split(':');
  if (data === 'epr:list') return eprList(chatId);
  if (data === 'epr:add') { await setSession(chatId, 'epr_phone', {}); return void send(chatId, '➕ Nazoratchi/ustozning telefon raqamini yozing:', { reply_markup: CANCEL_KB }); }
  if (p[1] === 'qs' || p[1] === 'rs') {
    const sid = p.slice(p[1] === 'qs' ? 3 : 2).join(':');
    if (p[1] === 'qs') {
      const tgId = Number(p[2]);
      const r = await approveProctor(tgId, 'maktab', sid);
      if (!r.ok) return void send(chatId, `ℹ️ ${esc(r.error)}`);
      await examSend(tgId, `✅ <b>${esc(r.name)}</b>, siz maktab vakili sifatida tasdiqlandingiz!\n/maktab — maktab profili (natijalar, sinflar statistikasi, sinf rahbarlari, tadbirlar, o‘zlashtirish ballari).`);
      return void send(chatId, `✅ ${esc(r.name)} — 🏫 maktab vakili (${esc(sid)}).`);
    }
    if (s.step !== 'epr_role') return eprList(chatId);
    const { data: ex } = await admin.from('crm_proctors').select('id').eq('phone_digits', s.data.digits).maybeSingle();
    const row = { full_name: s.data.name, role: 'maktab', school_id: sid, active: true };
    const { error } = ex ? await admin.from('crm_proctors').update(row).eq('id', ex.id) : await admin.from('crm_proctors').insert({ ...row, phone: '+998' + s.data.digits });
    await setSession(chatId, null);
    if (error) return void send(chatId, `⚠️ ${esc(error.message)}`, { reply_markup: menu() });
    await send(chatId, `✅ ${esc(s.data.name)} — 🏫 maktab vakili (${esc(sid)}). U imtihon botida “👮 Nazoratchilar” → “📱 Raqamni yuborish” orqali kiradi.`, { reply_markup: menu() });
    return eprList(chatId);
  }
  if (p[1] === 'q' && p[2] === 'm') return void send(chatId, '🏫 Qaysi maktab vakili?', { reply_markup: { inline_keyboard: (await schoolsList()).map(x => [ib(`🏫 ${x.name}`, `epr:qs:${p[3]}:${x.id}`)]) } });
  if (p[1] === 'role' && p[2] === 'm') return void send(chatId, '🏫 Qaysi maktab?', { reply_markup: { inline_keyboard: (await schoolsList()).map(x => [ib(`🏫 ${x.name}`, `epr:rs:${x.id}`)]) } });
  if (p[1] === 'q') {
    const tgId = Number(p[3]);
    if (p[2] === 'r') { const r = await rejectProctor(tgId); if (!r.ok) return void send(chatId, `ℹ️ ${esc(r.error)}`); await examSend(tgId, '⛔ Imtihon botiga ruxsat so‘rovingiz rad etildi.'); return void send(chatId, `⛔ Rad etildi: ${esc(r.name)}`); }
    const role = p[2] === 'u' ? 'ustoz' : 'nazoratchi';
    const r = await approveProctor(tgId, role);
    if (!r.ok) return void send(chatId, `ℹ️ ${esc(r.error)}`);
    await examSend(tgId, `✅ <b>${esc(r.name)}</b>, siz ${PR_ROLE[role]} sifatida tasdiqlandingiz!\nBoshlash uchun “👮 Nazoratchilar” tugmasini bosing.`);
    return void send(chatId, `✅ ${esc(r.name)} — ${PR_ROLE[role]} (imtihon boti).`);
  }
  if (p[1] === 'role') {
    if (s.step !== 'epr_role') return eprList(chatId);
    const role = p[2] === 'u' ? 'ustoz' : 'nazoratchi';
    const { data: ex } = await admin.from('crm_proctors').select('id').eq('phone_digits', s.data.digits).maybeSingle();
    const row = { full_name: s.data.name, role, active: true };
    const { error } = ex ? await admin.from('crm_proctors').update(row).eq('id', ex.id) : await admin.from('crm_proctors').insert({ ...row, phone: '+998' + s.data.digits });
    await setSession(chatId, null);
    if (error) return void send(chatId, `⚠️ ${esc(error.message)}`, { reply_markup: menu() });
    await send(chatId, `✅ ${esc(s.data.name)} — ${PR_ROLE[role]}. U imtihon botida “👮 Nazoratchilar” → “📱 Raqamni yuborish” orqali kiradi.`, { reply_markup: menu() });
    return eprList(chatId);
  }
  const id = Number(p[2]);
  const { data: pr } = await admin.from('crm_proctors').select('*').eq('id', id).maybeSingle();
  if (!pr) return eprList(chatId);
  if (p[1] === 't') {
    await admin.from('crm_proctors').update({ active: !pr.active }).eq('id', id);
    if (pr.tg_user_id) await examSend(pr.tg_user_id, pr.active ? '⛔ Imtihon botidagi nazoratchi/ustoz ruxsatingiz yopildi.' : '✅ Imtihon botidagi ruxsatingiz qayta ochildi.');
    await send(chatId, `${pr.active ? '⛔ Bloklandi' : '🟢 Ochildi'}: ${esc(pr.full_name)}`);
    return eprList(chatId);
  }
  if (p[1] === 'r') {
    const role = pr.role === 'ustoz' ? 'nazoratchi' : 'ustoz';
    await admin.from('crm_proctors').update({ role }).eq('id', id);
    await send(chatId, `🔁 ${esc(pr.full_name)} — endi ${PR_ROLE[role]}`);
    return eprList(chatId);
  }
}
async function eprStep(chatId: number, s: any, text: string): Promise<boolean> {
  if (s.step === 'epr_phone') {
    const ph = normPhone(text);
    if (!ph) { await send(chatId, 'Raqamni to‘g‘ri yozing, masalan: 90 123 45 67'); return true; }
    await setSession(chatId, 'epr_name', { digits: ph.slice(-9) }); await send(chatId, '👤 Ism-familiyasi:', { reply_markup: CANCEL_KB }); return true;
  }
  if (s.step === 'epr_name') {
    if (text.length < 3) { await send(chatId, 'Ism-familiyani yozing.'); return true; }
    await setSession(chatId, 'epr_role', { ...s.data, name: text.replace(/\s+/g, ' ').slice(0, 60) });
    await send(chatId, `👤 <b>${esc(text)}</b> · +998${s.data.digits}\nQaysi rol?`, { reply_markup: { inline_keyboard: [[ib('👮 Nazoratchi', 'epr:role:n'), ib('👩‍🏫 Ustoz', 'epr:role:u')], [ib('🏫 Maktab vakili', 'epr:role:m')]] } });
    return true;
  }
  return false;
}

// =========================================================
// 🤖 Botlar sozlamasi — BotFather o'rniga (Bot API: nom, tavsif, qisqa tavsif, admin huquqlari, guruh/kanalga qo'shish)
// =========================================================
const BOTS: Record<string, { label: string; secret: string }> = { edu: { label: '🏫 Registan · Markaz', secret: 'edu_bot_token' }, exam: { label: '🎓 Imtihon boti', secret: 'telegram_bot_token' } };
const BF_RIGHTS = ['can_manage_chat', 'can_delete_messages', 'can_invite_users', 'can_restrict_members', 'can_pin_messages', 'can_change_info', 'can_post_messages', 'can_edit_messages'];
const BF_RNAME: Record<string, string> = { can_manage_chat: 'Boshqarish', can_delete_messages: 'Xabar o‘chirish', can_invite_users: 'Taklif qilish', can_restrict_members: 'Cheklash', can_pin_messages: 'Qadash', can_change_info: 'Ma’lumot o‘zgartirish', can_post_messages: 'Kanalga post', can_edit_messages: 'Postni tahrirlash' };
async function bfTok(k: string) { const b = BOTS[k]; return b ? await getSecret(b.secret) : ''; }
async function bfView(chatId: number, k: string) {
  const t = await bfTok(k);
  if (!t) return void send(chatId, '⚠️ Bot tokeni topilmadi.');
  const [meR, nm, ds, sd, gr, ch] = await Promise.all([tg(t, 'getMe', {}), tg(t, 'getMyName', {}), tg(t, 'getMyDescription', {}), tg(t, 'getMyShortDescription', {}), tg(t, 'getMyDefaultAdministratorRights', {}), tg(t, 'getMyDefaultAdministratorRights', { for_channels: true })]);
  const me0 = meR?.result || {};
  const rights = (r: any) => BF_RIGHTS.filter(x => r?.result?.[x]).map(x => BF_RNAME[x]).join(', ') || '—';
  const u = me0.username;
  const grpAdmin = 'delete_messages+invite_users+pin_messages+restrict_members+manage_chat';
  await send(chatId, `🤖 <b>${BOTS[k].label}</b>${u ? ` · @${esc(u)}` : ''}\n\n📛 Nomi: <b>${esc(nm?.result?.name || me0.first_name || '—')}</b>\n📝 Tavsif (“Bu bot nima qiladi?”): ${esc(ds?.result?.description || '—').slice(0, 300)}\n💬 Qisqa tavsif (profil): ${esc(sd?.result?.short_description || '—')}\n👥 Guruhda standart admin huquqlari: ${rights(gr)}\n📢 Kanalda standart huquqlar: ${rights(ch)}\n\n<i>Guruh/kanalga qo‘shish tugmasi botni shu huquqlar bilan admin qilib qo‘shishni taklif qiladi.</i>`, {
    reply_markup: { inline_keyboard: [
      [ib('📛 Nomini o‘zgartirish', `bf:n:${k}`), ib('📝 Tavsif', `bf:d:${k}`)],
      [ib('💬 Qisqa tavsif', `bf:s:${k}`), ib('🛡 Standart admin huquqlari', `bf:r:${k}`)],
      ...(u ? [[{ text: '👥 Guruhga admin qilib qo‘shish', url: `https://t.me/${u}?startgroup=registan&admin=${grpAdmin}` }], [{ text: '📢 Kanalga admin qilib qo‘shish', url: `https://t.me/${u}?startchannel=registan&admin=post_messages+edit_messages+delete_messages+invite_users` }]] : []),
      ...(k === 'edu' ? [[ib('🔄 Buyruqlar menyusini yangilash', 'bf:c:edu')]] : []),
      [ib('⬅️ Botlar', 'bf:list')]] }
  });
}
async function bfCallback(chatId: number, data: string, s: any) {
  const [, act, k, extra] = data.split(':');
  if (act === 'list') return void send(chatId, '🤖 <b>Botlar sozlamasi</b> (BotFather o‘rniga)\nQaysi bot?', { reply_markup: { inline_keyboard: [...Object.entries(BOTS).map(([key, b]) => [ib(b.label, `bf:v:${key}`)]), [ib('⬅️ Boshqaruv', 'adm:home')]] } });
  if (!BOTS[k]) return;
  if (act === 'v') return bfView(chatId, k);
  if (act === 'n' || act === 'd' || act === 's') {
    await setSession(chatId, 'bf_edit', { k, f: act });
    const what = act === 'n' ? 'yangi nomini (64 belgigacha)' : act === 'd' ? '“Bu bot nima qiladi?” tavsifini (512 belgigacha)' : 'qisqa tavsifini (120 belgigacha)';
    return void send(chatId, `✏️ ${BOTS[k].label} — ${what} yozing.\nO‘chirish uchun: <b>-</b>`, { reply_markup: CANCEL_KB });
  }
  if (act === 'c') { await syncCommands(chatId, 'top'); return void send(chatId, '🔄 Buyruqlar menyusi yangilandi (har bir foydalanuvchiga roliga qarab /start bosganda ham yangilanadi).'); }
  if (act === 'r') {
    const t = await bfTok(k);
    const cur = (await tg(t, 'getMyDefaultAdministratorRights', {}))?.result || {};
    const sel = new Set<string>(s.step === 'bf_rights' && s.data.k === k ? s.data.sel : BF_RIGHTS.filter(x => cur[x]));
    if (extra && extra !== 'save') { sel.has(extra) ? sel.delete(extra) : sel.add(extra); }
    if (extra === 'save') {
      const rights: Record<string, boolean> = { is_anonymous: false, can_manage_video_chats: false, can_promote_members: false };
      for (const x of BF_RIGHTS) rights[x] = sel.has(x);
      const r1 = await tg(t, 'setMyDefaultAdministratorRights', { rights });
      const r2 = await tg(t, 'setMyDefaultAdministratorRights', { rights, for_channels: true });
      await setSession(chatId, null);
      await send(chatId, r1?.ok && r2?.ok ? '✅ Standart admin huquqlari saqlandi.' : `⚠️ Saqlanmadi: ${esc(r1?.description || r2?.description || '')}`);
      return bfView(chatId, k);
    }
    await setSession(chatId, 'bf_rights', { k, sel: [...sel] });
    return void send(chatId, `🛡 <b>${BOTS[k].label}</b> — guruh/kanalga admin qilib qo‘shilganda beriladigan huquqlar:`, { reply_markup: { inline_keyboard: [...BF_RIGHTS.map(x => [ib(`${sel.has(x) ? '☑️' : '⬜'} ${BF_RNAME[x]}`, `bf:r:${k}:${x}`)]), [ib('💾 Saqlash', `bf:r:${k}:save`), ib('⬅️ Orqaga', `bf:v:${k}`)]] } });
  }
}
async function bfStep(chatId: number, s: any, text: string): Promise<boolean> {
  if (s.step !== 'bf_edit') return false;
  const { k, f } = s.data;
  const t = await bfTok(k);
  const v = text.trim() === '-' ? '' : text.trim();
  const lim = f === 'n' ? 64 : f === 'd' ? 512 : 120;
  if (v.length > lim) { await send(chatId, `⚠️ Juda uzun (${v.length}/${lim}). Qisqaroq yozing.`); return true; }
  const r = f === 'n' ? await tg(t, 'setMyName', { name: v }) : f === 'd' ? await tg(t, 'setMyDescription', { description: v }) : await tg(t, 'setMyShortDescription', { short_description: v });
  await setSession(chatId, null);
  await send(chatId, r?.ok ? '✅ Saqlandi.' : `⚠️ Telegram rad etdi: ${esc(r?.description || '')}${/too many/i.test(r?.description || '') ? '\n(Nomni tez-tez o‘zgartirib bo‘lmaydi — keyinroq urinib ko‘ring.)' : ''}`, { reply_markup: menu() });
  await bfView(chatId, k);
  return true;
}

// 🏆 Maktablardan olimpiada / ochiq dars so'rovlari (imtihon botidan keladi) — top menejer tasdiqlaydi
async function olqSchoolName(id: string) { const { data } = await admin.from('crm_schools').select('data').eq('id', id).maybeSingle(); return String((data?.data as any)?.name || id); }
const olqBtns = (o: any) => ({ inline_keyboard: [[ib(o.preferred_date ? `✅ Tasdiqlash (${dmyY(o.preferred_date)})` : '✅ Tasdiqlash', `olq:a:${o.id}`), ib('📅 Boshqa sana', `olq:dt:${o.id}`)], [ib('❌ Rad etish', `olq:r:${o.id}`)]] });
async function olqList(chatId: number) {
  const { data } = await admin.from('crm_olympiad_requests').select('*').order('created_at', { ascending: false }).limit(15);
  const L = data || [];
  const pend = L.filter((o: any) => o.status === 'pending');
  await send(chatId, `🏆 <b>Maktablardan so‘rovlar</b> · kutilmoqda: <b>${pend.length}</b>\n\n${(await Promise.all(L.slice(0, 8).map(async (o: any) => olqLine(o, await olqSchoolName(o.school_id))))).join('\n\n') || '<i>So‘rov yo‘q</i>'}`.slice(0, 4000), { reply_markup: { inline_keyboard: [...pend.slice(0, 8).map((o: any) => [ib(`✅ #${o.id}`, `olq:a:${o.id}`), ib(`📅 #${o.id}`, `olq:dt:${o.id}`), ib(`❌ #${o.id}`, `olq:r:${o.id}`)]), [ib('⬅️ Boshqaruv', 'adm:home')]] } });
}
async function olqDecide(chatId: number, id: number, status: 'approved' | 'rejected', date: string | null, from: any) {
  const { data: o0 } = await admin.from('crm_olympiad_requests').select('*').eq('id', id).maybeSingle();
  if (!o0) return void send(chatId, 'So‘rov topilmadi.');
  if (o0.status !== 'pending') return void send(chatId, `ℹ️ #${id} allaqachon ko‘rib chiqilgan (${OLQ_ST[o0.status]}).`);
  const by = me()?.full_name || from?.first_name || '';
  const event_date = status === 'approved' ? (date || o0.preferred_date || null) : null;
  const { data: o } = await admin.from('crm_olympiad_requests').update({ status, event_date, decided_by: by, decided_at: new Date().toISOString() }).eq('id', id).eq('status', 'pending').select('*').maybeSingle();
  if (!o) return void send(chatId, `ℹ️ #${id} allaqachon ko‘rib chiqilgan.`);
  const school = await olqSchoolName(o.school_id);
  await send(chatId, `${OLQ_ST[status]}: #${o.id} · ${esc(school)}${event_date ? ` · ${dmyY(event_date)}` : status === 'approved' ? ' · sana keyin kelishiladi' : ''}`, { reply_markup: menu() });
  const msg = status === 'approved'
    ? `✅ <b>So‘rovingiz tasdiqlandi!</b>\n\n${olqLine(o, school)}\n\nRegistan o‘quv markazi siz bilan bog‘lanadi.`
    : `❌ <b>So‘rovingiz hozircha qabul qilinmadi</b>\n\n${olqLine(o, school)}\n\nSavol bo‘lsa, Registan o‘quv markaziga murojaat qiling.`;
  const { data: reps } = await admin.from('crm_proctors').select('tg_user_id').eq('role', 'maktab').eq('school_id', o.school_id).eq('active', true);
  const ids = new Set([Number(o.requester_tg), ...(reps || []).map((r: any) => Number(r.tg_user_id)).filter(Boolean)]);
  for (const t of ids) await examSend(t, msg);
  await notifyOthers(`🏆 Maktab so‘rovi #${o.id} (${esc(school)}, ${esc(o.subject)}): ${OLQ_ST[status]}${event_date ? ' · ' + dmyY(event_date) : ''} · ${esc(by)}`, from?.id);
}
async function olqCallback(chatId: number, data: string) {
  const [, act, idS] = data.split(':');
  if (act === 'list') return olqList(chatId);
  const id = Number(idS);
  if (act === 'a') return olqDecide(chatId, id, 'approved', null, als.getStore()?.from);
  if (act === 'r') return olqDecide(chatId, id, 'rejected', null, als.getStore()?.from);
  if (act === 'dt') { await setSession(chatId, 'olq_dt', { id }); return void send(chatId, `📅 #${id} — o‘tkazish sanasini yozing (masalan: <b>15.12.2026</b> yoki <b>15.12</b>):`, { reply_markup: CANCEL_KB }); }
}
// =========================================================
// 🎓 Imtihon boti ↔ Markaz boti: umumiy ko'rinish, maktablar, imtihon ustozlari, bildirishnomalar
// =========================================================
let examUserCache: { at: number; u: string } | null = null;
async function examUsername() {
  if (examUserCache && Date.now() - examUserCache.at < 3600_000) return examUserCache.u;
  const t = await getSecret('telegram_bot_token');
  const r = t ? await tg(t, 'getMe', {}).catch(() => null) : null;
  examUserCache = { at: Date.now(), u: r?.result?.username || '' };
  return examUserCache.u;
}
const cnt = async (q: any) => (await q).count || 0;
async function examHub(chatId: number) {
  await typing(chatId);
  const since7 = new Date(Date.now() - 7 * DAY).toISOString(), m0 = monthStartIso(0);
  const [regAll, regMonth, omr7, schools, tAct, tPend, prAct, olqPend, reqs, alerts, u] = await Promise.all([
    cnt(admin.from('crm_mock_registrations').select('id', { count: 'exact', head: true })),
    cnt(admin.from('crm_mock_registrations').select('id', { count: 'exact', head: true }).gte('created_at', m0)),
    cnt(admin.from('crm_omr_submissions').select('id', { count: 'exact', head: true }).gte('created_at', since7)),
    admin.from('crm_schools').select('id,data'),
    cnt(admin.from('crm_exam_teachers').select('tg_id', { count: 'exact', head: true }).eq('status', 'active')),
    cnt(admin.from('crm_exam_teachers').select('tg_id', { count: 'exact', head: true }).eq('status', 'pending')),
    cnt(admin.from('crm_proctors').select('id', { count: 'exact', head: true }).eq('active', true)),
    cnt(admin.from('crm_olympiad_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
    proctorRequests(), getSetting<boolean>('examAlertsToEdu', true), examUsername()
  ]);
  const top = role() === 'top';
  const nReq = Object.keys(reqs).length;
  const rows: any[] = [[ib('🏫 Maktablar va natijalar', 'xh:sch'), ib('👩‍🏫 Imtihon ustozlari', 'xh:tch')], [ib('🧒 Kids ustozlar', 'xh:kids')]];
  if (top) rows.push([ib(`🎓 Ruxsatlar${nReq ? ` (🆕 ${nReq})` : ''}`, 'epr:list'), ib(`🏆 Maktab so‘rovlari${olqPend ? ` (🆕 ${olqPend})` : ''}`, 'olq:list')], [ib(`🔔 Bildirishnomalar shu botga: ${alerts === false ? '❌ o‘chiq' : '✅ yoqilgan'}`, 'xh:ntf')]);
  if (u) rows.push([{ text: `🔗 @${u} ni ochish`, url: `https://t.me/${u}` }]);
  await send(chatId, `🎓 <b>Imtihon boti</b>${u ? ` · @${esc(u)}` : ''} — Markaz botiga ulangan\n\n🧒 Kids Mock arizalari: <b>${regAll}</b> (shu oy ${regMonth})\n📝 Maktab testi varaqlari (7 kun): <b>${omr7}</b>\n🏫 Maktablar: <b>${(schools.data || []).length}</b>\n👩‍🏫 Imtihon ustozlari: <b>${tAct}</b>${tPend ? ` · ⏳ tasdiq kutmoqda ${tPend}` : ''}\n👮 Nazoratchi / ustoz / maktab vakillari: <b>${prAct}</b>${nReq ? `\n🆕 Ruxsat so‘rovlari: <b>${nReq}</b>` : ''}${olqPend ? `\n🏆 Olimpiada so‘rovlari: <b>${olqPend}</b>` : ''}\n\n🔔 Imtihon boti xabarlari (natija, Kids Mock, Excel, ustozlar) ${alerts === false ? 'imtihon botidagi admin chatga boradi' : '<b>shu botga</b> keladi'}.`, { reply_markup: { inline_keyboard: rows } });
}
async function examSchools(chatId: number) {
  const { data: sch } = await admin.from('crm_schools').select('id,data').order('id');
  const lines: string[] = [];
  for (const x of sch || []) {
    const st: any[] = [];
    for (let f = 0; f < 20000; f += 1000) { const { data } = await admin.from('crm_students').select('data').eq('school_id', x.id).range(f, f + 999); st.push(...(data || [])); if (!data || data.length < 1000) break; }
    const S = st.map(r => r.data?.score).filter((v: any) => v != null && v !== '').map(Number);
    lines.push(`🏫 <b>${esc((x.data as any)?.name || x.id)}</b> · ${st.length} o‘quvchi · qatnashgan ${S.length}${S.length ? ` · o‘rtacha <b>${Math.round(S.reduce((a, b) => a + b, 0) / S.length * 10) / 10}</b>` : ''}`);
  }
  await send(chatId, `🏫 <b>Maktablar</b>\n\n${lines.join('\n') || '<i>Maktab yo‘q</i>'}`, { reply_markup: { inline_keyboard: [...(sch || []).map((x: any) => [ib(`📈 ${(x.data as any)?.name || x.id} — sinflar`, `xh:s:${x.id}`)]), [ib('⬅️ Imtihon boti', 'xh:home')]] } });
}
async function examSchool(chatId: number, sid: string) {
  const [{ data: sc }, { data: cls }] = await Promise.all([admin.from('crm_schools').select('data').eq('id', sid).maybeSingle(), admin.from('crm_classes').select('name,data').eq('school_id', sid)]);
  const st: any[] = [];
  for (let f = 0; f < 20000; f += 1000) { const { data } = await admin.from('crm_students').select('data').eq('school_id', sid).range(f, f + 999); st.push(...(data || [])); if (!data || data.length < 1000) break; }
  const names = [...new Set([...(cls || []).map((c: any) => String(c.name)), ...st.map(r => String(r.data?.className || ''))])].filter(Boolean).sort((a, b) => (parseInt(a) || 99) - (parseInt(b) || 99) || a.localeCompare(b));
  const tch = new Map((cls || []).map((c: any) => [String(c.name), c.data || {}]));
  const lines = names.map(n => {
    const L = st.filter(r => r.data?.className === n), S = L.map(r => r.data?.score).filter((v: any) => v != null && v !== '').map(Number);
    const t: any = tch.get(n) || {};
    return `<b>${esc(n)}</b> · ${L.length} o‘q. · qatnashdi ${S.length}${S.length ? ` · o‘rtacha ${Math.round(S.reduce((a, b) => a + b, 0) / S.length * 10) / 10}` : ''}${t.teacher ? ` · 👩‍🏫 ${esc(t.teacher)}` : ''}`;
  });
  const [{ count: ev }, { count: ms }] = await Promise.all([admin.from('crm_school_events').select('id', { count: 'exact', head: true }).eq('school_id', sid).eq('draft', false), admin.from('crm_mastery_scores').select('id', { count: 'exact', head: true }).eq('school_id', sid)]);
  await sendLong(chatId, `📈 <b>${esc((sc?.data as any)?.name || sid)}</b> — sinflar\n🏆 Tadbirlar: ${ev || 0} · 📝 O‘zlashtirish ballari: ${ms || 0}\n\n${lines.join('\n') || '<i>Sinf yo‘q</i>'}`, { reply_markup: { inline_keyboard: [[ib('⬅️ Maktablar', 'xh:sch')]] } });
}
async function examTeachers(chatId: number) {
  const { data } = await admin.from('crm_exam_teachers').select('tg_id,full_name,phone,status').order('status').order('full_name').limit(60);
  const L = data || [];
  const ST: Record<string, string> = { active: '🟢', pending: '⏳', blocked: '🚫' };
  const top = role() === 'top';
  await send(chatId, `👩‍🏫 <b>Imtihon botidagi ustozlar</b> (Kids Mock darajasini belgilaydi)\n\n${L.map((t: any) => `${ST[t.status] || '•'} ${esc(t.full_name)}${t.phone ? ` · <code>${esc(t.phone)}</code>` : ''}`).join('\n') || '<i>Hali yo‘q</i>'}`.slice(0, 4000), {
    reply_markup: { inline_keyboard: [...(top ? L.filter((t: any) => t.status !== 'active').slice(0, 15).map((t: any) => [ib(`✅ ${String(t.full_name).slice(0, 28)}`, `xt:tu:${t.tg_id}`)]).concat(L.filter((t: any) => t.status === 'active').slice(0, 15).map((t: any) => [ib(`🚫 ${String(t.full_name).slice(0, 28)}`, `xt:tb:${t.tg_id}`)])) : []), [ib('⬅️ Imtihon boti', 'xh:home')]] }
  });
}
async function examTeacherSet(chatId: number, tgId: number, active: boolean) {
  const { data: t } = await admin.from('crm_exam_teachers').update({ status: active ? 'active' : 'blocked', updated_at: new Date().toISOString() }).eq('tg_id', tgId).select('*').maybeSingle();
  if (!t) return void send(chatId, 'Ustoz topilmadi.');
  await examSend(Number(t.chat_id || t.tg_id), active ? `✅ <b>${esc(t.full_name)}</b>, siz imtihon botida ustoz sifatida tasdiqlandingiz! /start bosing.` : '🚫 Imtihon botidagi ustoz ruxsatingiz yopildi.');
  await send(chatId, `${active ? '✅ Tasdiqlandi' : '🚫 Bloklandi'}: ${esc(t.full_name)} (imtihon boti)`);
}
// 🧒 Kids ustozlar: guruh nomida "Kids" bo'lmasa ham barcha guruhlari Kids Mock'ga ochiladi (imtihon boti)
async function kidsTeachersView(chatId: number) {
  const cur = (await getSetting<Record<string, string>>('kidsTeachers', {})) || {};
  const groups = (await getSetting<Record<string, string>>('kidsGroups', {})) || {};
  const { data } = await admin.rpc('crm_edu_links', { p_teacher: null, p_student: null });
  const m = new Map<string, { name: string; subj: Set<string>; n: Set<string>; kidsGr: boolean }>();
  for (const l of (data as any[]) || []) {
    if (!l.subject || !l.teacher_id) continue;
    const x = m.get(l.teacher_id) || m.set(l.teacher_id, { name: l.teacher_name, subj: new Set(), n: new Set(), kidsGr: false }).get(l.teacher_id)!;
    x.subj.add(l.subject); x.n.add(l.student_id); if (/kids/i.test(String(l.group_name || '')) || groups[l.group_id]) x.kidsGr = true;
  }
  const list = [...m.entries()].sort((a, b) => Number(!!cur[b[0]]) - Number(!!cur[a[0]]) || a[1].name.localeCompare(b[1].name)).slice(0, 40);
  const top = role() === 'top';
  await send(chatId, `🧒 <b>Kids ustozlar</b> (imtihon boti)\nKids Mock’ga o‘quvchini faqat Kids ustozi ro‘yxatga oladi. Guruh nomida “Kids” bo‘lsa — avtomatik; bo‘lmasa shu yerda belgilang (ustozning <b>barcha</b> guruhlari Kids hisoblanadi).\n\n${list.map(([id, x]) => `${cur[id] ? '✅' : x.kidsGr ? '🧒' : '⬜'} ${esc(x.name)} · ${[...x.subj].join(', ')} · ${x.n.size} o‘q.`).join('\n') || '—'}\n\n✅ belgilangan · 🧒 Kids guruhi bor · ⬜ yo‘q${Object.keys(groups).length ? `\n\n🧒 Alohida Kids guruhlar (nomida Kids yo‘q):\n${Object.values(groups).map(g => '• ' + esc(g)).join('\n')}` : ''}`, {
    reply_markup: { inline_keyboard: [...(top ? list.filter(([, x]) => !x.kidsGr).map(([id, x]) => [ib(`${cur[id] ? '✅' : '⬜'} ${x.name}`.slice(0, 60), `xk:${id}`)]) : []), [ib('⬅️ Imtihon boti', 'xh:home')]] }
  });
}
async function examHubCallback(chatId: number, data: string) {
  const p = data.split(':');
  if (p[0] === 'xt') {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    return examTeacherSet(chatId, Number(p[2]), p[1] === 'tu');
  }
  if (data === 'xh:home') return examHub(chatId);
  if (data === 'xh:sch') return examSchools(chatId);
  if (p[1] === 's') return examSchool(chatId, p.slice(2).join(':'));
  if (data === 'xh:tch') return examTeachers(chatId);
  if (data === 'xh:kids') return kidsTeachersView(chatId);
  if (p[0] === 'xk') {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    const tid = p[1];
    const cur = (await getSetting<Record<string, string>>('kidsTeachers', {})) || {};
    const { data: lk } = await admin.rpc('crm_edu_links', { p_teacher: tid, p_student: null });
    const name = String((lk as any[])?.[0]?.teacher_name || cur[tid] || tid);
    const on = !cur[tid];
    if (on) cur[tid] = name; else delete cur[tid];
    await admin.from('crm_settings').upsert({ key: 'kidsTeachers', value: cur });
    const { data: et } = await admin.from('crm_exam_teachers').select('tg_id').eq('edu_teacher_id', tid).eq('status', 'active');
    for (const t of et || []) await examSend(t.tg_id, on ? '🧒 Siz <b>Kids ustozi</b> sifatida belgilandingiz — barcha guruhlaringiz Kids Mock’ga ochildi.\n👩‍🏫 “Ustozlar” bo‘limida o‘quvchilaringizni ro‘yxatga oling (sinf → daraja).' : 'ℹ️ Kids ustozi belgisi olib tashlandi.').catch(() => {});
    return kidsTeachersView(chatId);
  }
  if (data === 'xh:ntf') {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    const cur = await getSetting<boolean>('examAlertsToEdu', true);
    await admin.from('crm_settings').upsert({ key: 'examAlertsToEdu', value: cur === false });
    return examHub(chatId);
  }
}

// =========================================================
// 💼 MOLIYA: qo'ng'iroq ro'yxati, to'lov va'dalari, 0 balansda avto-SMS, 25-sana rejasi, kunlik nazorat,
// filiallar jadvali (rasm), moliyachi KPI. Filial — Edutizim'dagi o'quvchi kartasidagi _branch.
// =========================================================
const FIN_DEADLINE = 25; // oylik to'lov muddati — oyning 25-sanasi
type FinKpi = { perClosed: number; fixed: number; bonusPct: number; bonus: number };
const FIN_KPI_DEF: FinKpi = { perClosed: 5000, fixed: 2000000, bonusPct: 90, bonus: 500000 };
const ZERO_SMS_DEF = 'Hurmatli ota-ona! {ism}ning Registan LC dagi hisobida mablag‘ tugadi. Iltimos, oylik to‘lovni oyning 25-sanasigacha amalga oshiring. Rahmat!';
const ymdNow = () => new Date(Date.now() + TZ).toISOString().slice(0, 10);
const monthKeyOf = (ms = Date.now()) => new Date(ms + TZ).toISOString().slice(0, 7);
const localDay = () => new Date(Date.now() + TZ).getUTCDate();
const localHour = () => new Date(Date.now() + TZ).getUTCHours() + new Date(Date.now() + TZ).getUTCMinutes() / 60;
const daysInMonth = () => { const n = new Date(Date.now() + TZ); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 0)).getUTCDate(); };

// Filiallar (Edutizim guruhlari sinxronidan)
async function finBranches(): Promise<{ id: string; name: string }[]> {
  const { data } = await admin.from('crm_edu_groups').select('data');
  const m = new Map<string, string>();
  (data || []).forEach((g: any) => { const b = g.data?._branch || g.data?.branch; const id = String(b?.id || b?._id || ''); if (id) m.set(id, String(b.name || id)); });
  return [...m.entries()].map(([id, name]) => ({ id, name }));
}
const brShort = (n: string) => String(n || '').replace(/\s*filiali?\s*$/i, '').trim();
// O'quvchilar (filial va muzlatilgan holati bilan)
async function finStudents(branch?: string | null) {
  const out: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await admin.from('crm_edu_students').select('id,full_name,phone,groups,data').range(from, from + 999);
    (data || []).forEach((r: any) => {
      const gl = (r.data?.groupsList || []) as any[];
      // Aktiv — guruhda haqiqatan "active" holatda (tugatgan/chiqib ketganlar sanalmaydi; Edutizim'dagi aktiv soniga mos)
      const st = { ...toStudent(r), branch: String(r.data?._branch?.id || ''), branchName: String(r.data?._branch?.name || ''), frozen: gl.some(g => g?.state === 'frozen') && !gl.some(g => g?.state === 'active') };
      if (Array.isArray(r.data?.groupsList)) st.active = gl.some(g => g?.state === 'active');
      // Edutizim holati ("Aktiv" filtri) bo'lsa — aynan Edutizimdagi son bilan bir xil
      if (r.data?._state) st.active = r.data._state === 'active';
      // Ikkala filialda o'qiydigan o'quvchi: filial bo'yicha holat
      const sts = r.data?._states as Record<string, string> | undefined;
      if (branch && sts && sts[branch]) { st.branch = branch; st.active = sts[branch] === 'active'; out.push(st); return; }
      if (!branch || st.branch === branch) out.push(st);
    });
    if (!data || data.length < 1000) break;
  }
  return out;
}
// Moliyachining filiali: tanlangan branch_id; bo'lmasa oldindan berilgan filial nomi (eduPreBranch) — filial ulanganda o'zi bog'lanadi,
// ulanmagan bo'lsa "pending:<nom>" (boshqa filial raqamlari ko'rsatilmaydi)
async function myFinBranch(): Promise<string | null> {
  if (role() !== 'finance') return null;
  const u = me();
  if (u?.branch_id) return u.branch_id;
  const hints = (await getSetting<Record<string, string>>('eduPreBranch', {})) || {};
  const hint = hints[String(u?.phone || '').replace(/\D/g, '').slice(-9)] || (u?.tg_username ? hints['@' + String(u.tg_username).toLowerCase()] : undefined);
  if (!hint) return null;
  const b = (await finBranches()).find(x => brShort(x.name).toLowerCase() === brShort(hint).toLowerCase());
  if (b) { await admin.from('crm_edu_bot_users').update({ branch_id: b.id }).eq('tg_id', u.tg_id); return b.id; }
  return `pending:${hint}`;
}
const pendingNote = (b?: string | null) => b && b.startsWith('pending:') ? `\n⚠️ <b>${esc(b.slice(8))}</b> hali Edutizim’dan ulanmagan — ma’lumot yo‘q. Ulash: shu filial Edutizim logini bilan “🔑 Edutizim login bilan kirish” (/kirish), yoki Edutizim’da bot akkauntiga filialni biriktiring.` : '';
async function finKpiCfg(branch?: string | null): Promise<FinKpi> {
  const v = (await getSetting<any>('finKpi', {})) || {};
  return { ...FIN_KPI_DEF, ...(v.perClosed ? v : {}), ...((branch && v[branch]) || {}) };
}
function kpiOf(active: number, debtors: number, cfg: FinKpi, advance: number, penalty = 0) {
  const closed = Math.max(0, active - debtors);
  const rate = active ? closed / active * 100 : 0;
  const bClosed = closed * cfg.perClosed, b90 = rate >= cfg.bonusPct ? cfg.bonus : 0;
  const gross = cfg.fixed + bClosed + b90;
  return { active, debtors, closed, rate, bClosed, b90, gross, advance, penalty, final: gross - advance - penalty, need: Math.max(0, Math.ceil(active * cfg.bonusPct / 100) - closed) };
}
// Oy davomida 25-sanagacha (yoki oy oxirigacha) yechiladigan summa — pay_plan bo'yicha
function chargeUntil(groups: any[], untilDay: number, fromDay = 1) {
  const n = new Date(Date.now() + TZ), y = n.getUTCFullYear(), m = n.getUTCMonth();
  let total = 0;
  for (const g of groups || []) {
    if (!g.price) continue;
    for (let d = fromDay; d <= untilDay; d++) { const dt = new Date(Date.UTC(y, m, d)); if ((g.days || []).includes(dt.getUTCDay() + 1) && !(g.endsAt && dt.toISOString().slice(0, 10) > String(g.endsAt).slice(0, 10))) total += g.price; }
  }
  return total;
}
async function payPlans(ids: string[]) {
  const m = new Map<string, any[]>();
  for (let i = 0; i < ids.length; i += 500) { const { data } = await admin.from('crm_edu_pay_plan').select('student_id,groups').in('student_id', ids.slice(i, i + 500)); (data || []).forEach((p: any) => m.set(p.student_id, p.groups || [])); }
  return m;
}

// ---------------- 📞 Bugungi qo'ng'iroq ro'yxati ----------------
async function finCallList(branch?: string | null) {
  const today = ymdNow();
  const st = (await finStudents(branch)).filter(s => s.active);
  const ids = st.map(s => s.id);
  const [{ data: called }, { data: prom }, { data: zero }, plans] = await Promise.all([
    admin.from('crm_fin_calls').select('student_id').eq('day', today),
    admin.from('crm_fin_promises').select('*').eq('status', 'open'),
    admin.from('crm_fin_balance_state').select('student_id,zero_at').gte('zero_at', new Date(Date.now() - 3 * DAY).toISOString()),
    payPlans(ids)
  ]);
  const done = new Set((called || []).map((x: any) => x.student_id));
  const promBy = new Map((prom || []).map((p: any) => [p.student_id, p]));
  const zeroSet = new Set((zero || []).map((z: any) => z.student_id));
  const day = localDay();
  const items: any[] = [];
  for (const s of st) {
    const p: any = promBy.get(s.id);
    if (p && p.promised_date > today) continue; // kelajakdagi va'da — hozir chaqirilmaydi
    const due25 = day <= FIN_DEADLINE ? Math.max(0, chargeUntil(plans.get(s.id) || [], FIN_DEADLINE, day) - Math.max(0, s.balance)) : 0;
    let pri = 0, why = '';
    if (p) { pri = 1; why = `🤝 va’da muddati ${dmyY(p.promised_date)}${p.amount ? ` · ${sum(p.amount)}` : ''}`; }
    else if (s.balance < 0 && zeroSet.has(s.id)) { pri = 2; why = '🆕 balansi yaqinda tugadi'; }
    else if (s.balance < 0) { pri = 3; why = `🔴 qarz ${sum(-s.balance)}`; }
    else if (s.balance === 0 && zeroSet.has(s.id)) { pri = 2; why = '🆕 balansi 0 ga tushdi'; }
    else if (due25 > 0 && day >= 10) { pri = 4; why = `⏳ ${FIN_DEADLINE}-sanagacha yana ${sum(due25)} kerak`; }
    if (!pri) continue;
    items.push({ ...s, pri, why, called: done.has(s.id), promise: p || null });
  }
  items.sort((a, b) => a.pri - b.pri || a.balance - b.balance);
  return { items, done: items.filter(x => x.called).length };
}
async function finCallsView(chatId: number, branch?: string | null) {
  await typing(chatId);
  const b = branch !== undefined ? branch : await viewBranch();
  const { items, done } = await finCallList(b);
  const todo = items.filter(x => !x.called).slice(0, 25);
  await setSession(chatId, 'find', { found: todo.map(x => ({ id: x.id, name: x.name, phone: x.phone, balance: x.balance, groups: x.groups, active: true })) });
  const lines = todo.map((x, i) => `<b>${i + 1}. ${esc(x.name)}</b>${x.phone ? ` · <code>${esc(x.phone)}</code>` : ''}\n   ${x.why}${x.groups ? ` · 👥 ${esc(String(x.groups).slice(0, 30))}` : ''}`);
  const rows: any[] = todo.slice(0, 15).map((x, i) => [ib(`${i + 1}. 🤝 Va’da`, `fc:${i}:p`), ib('📵', `fc:${i}:n`), ib('✅ To‘ladi', `fc:${i}:y`), ib('❌', `fc:${i}:r`)]);
  rows.unshift([ib('🤖 Navbat bilan qo‘ng‘iroq (AI yordamchi)', `fa:go2:${b || 'all'}`)]);
  rows.push([ib('🔄 Yangilash', `fin:calls:${b || 'all'}`)], ...(await brRow('calls', b)));
  const d25 = FIN_DEADLINE - localDay();
  await sendLong(chatId, `📞 <b>Bugungi qo‘ng‘iroqlar</b>${b ? ` · ${esc(b.startsWith('pending:') ? b.slice(8) : brShort((await finBranches()).find(x => x.id === b)?.name || ''))}` : ''}${pendingNote(b)}\n✅ Qilindi: <b>${done}</b> / ${items.length}${d25 >= 0 ? ` · ⏰ ${FIN_DEADLINE}-sanagacha <b>${d25}</b> kun` : ''}\n<i>Tartib: va’da muddati kelgan → balansi yangi tugagan → qarzdorlar (kattasidan) → 25-sanagacha to‘lashi kerak bo‘lganlar.</i>\n<i>Tugmalar: 🤝 va’da oldim · 📵 ko‘tarmadi · ✅ to‘ladi/to‘laydi bugun · ❌ rad etdi</i>\n\n${lines.join('\n') || '✅ Bugun qo‘ng‘iroq qilinadigan o‘quvchi qolmadi'}`, { reply_markup: { inline_keyboard: rows } });
}
// ---------------- 🤖 Qo'ng'iroq yordamchisi (yarim avtomat): navbat bilan bitta qarzdor, AI matni, bir bosishda natija ----------------
async function callScript(st: any, info: { phones: string[]; notes: string[]; card: any }) {
  const client = await aiClientGet();
  const debt = Math.max(0, -(Number(st.balance) || 0));
  const month = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][new Date(Date.now() + TZ).getUTCMonth()];
  const fallback = `Assalomu alaykum! Registan LC o‘quv markazidan, moliya bo‘limidan qo‘ng‘iroq qilyapmiz. ${st.name}ning ${debt ? `${sum(debt)} qarzi bor` : 'oylik to‘lov vaqti keldi'}${info.card?.must_pay ? `, ${month} oyi uchun jami ${sum(info.card.must_pay)} to‘lanishi kerak` : ''}. To‘lovni ${FIN_DEADLINE}-${month}gacha amalga oshira olasizmi? Qaysi kuni to‘lashingizni aytsangiz, belgilab qo‘yaman. Rahmat!`;
  if (!client) return { text: fallback, ai: false };
  try {
    const r: any = await client.beta.messages.create({
      model: AI_MODEL, max_tokens: 1024,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'low' },
      system: 'Sen Registan LC o‘quv markazi moliyachisiga ota-onaga qilinadigan to‘lov eslatmasi qo‘ng‘irog‘i uchun qisqa gaplashish matni yozasan. O‘zbek tilida (lotin), hurmatli va iliq ohangda, tahdidsiz. 4–6 qisqa gap: salomlashish va o‘zini tanishtirish, qarz/to‘lov summasi, muddat, aniq sana so‘rash, rahmat. Oxirida "💡" bilan bitta qisqa maslahat (izohlar va va’dalar tarixiga qarab). Faqat matnni yoz, sarlavha va tushuntirishsiz.',
      messages: [{ role: 'user', content: JSON.stringify({ oquvchi: st.name, guruh: st.groups || '', balans: Number(st.balance) || 0, qarz: debt, oylik_tolash_kerak: info.card?.must_pay ?? null, qolgan_darslar: info.card?.lessons ?? null, muddat: `${FIN_DEADLINE}-${month}`, holat: st.why ? stripHtml(st.why) : '', oxirgi_izohlar: info.notes.slice(0, 3) }) }]
    });
    const text = r.stop_reason === 'refusal' ? '' : (r.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim();
    return text ? { text, ai: true } : { text: fallback, ai: false };
  } catch (e) { console.error('call script', e); return { text: fallback, ai: false }; }
}
// 📲 Avto-terish: moliyachi telefonidagi ilova (MacroDroid va h.k.) bergan havola — bot raqamni yuboradi, telefon o'zi teradi
async function callHook(tgId?: number | string) { const m = (await getSetting<Record<string, string>>('callHooks', {})) || {}; return tgId ? m[String(tgId)] || '' : ''; }
const rawDigits = (p: string) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? '+998' + d.slice(-9) : ''; };
async function dialVia(hook: string, phone: string) {
  const num = rawDigits(phone);
  if (!hook || !num) return false;
  const url = hook.includes('{number}') ? hook.replace('{number}', encodeURIComponent(num)) : `${hook}${hook.includes('?') ? '&' : '?'}number=${encodeURIComponent(num)}`;
  try { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); return r.ok; } catch (e) { console.error('dial hook', String(e)); return false; }
}
const HOOK_HELP = '📲 <b>Telefon o‘zi raqam tersin — sozlash</b> (bir marta, moliyachi telefonida)\n\n' +
  '1. Shu SIM-kartali Android telefonga <b>MacroDroid</b> ilovasini o‘rnating (Play Market, bepul).\n' +
  '2. Yangi makro: <b>Trigger → Webhook (URL)</b>. Ilova sizga shaxsiy havola beradi (https://… bilan boshlanadi). Havoladagi <b>number</b> parametrini o‘zgaruvchiga saqlang.\n' +
  '3. <b>Action → Make call</b> (qo‘ng‘iroq qilish): raqam o‘rniga shu o‘zgaruvchini tanlang. Xohlasangiz <b>Speakerphone</b> (karnay) ni yoqing.\n' +
  '4. Makroni saqlang va telefonga “qo‘ng‘iroq qilish” ruxsatini bering.\n' +
  '5. Havolani shu yerga yuboring. Agar havolada raqam joyi bo‘lsa, uni <code>{number}</code> deb yozing; bo‘lmasa bot o‘zi <code>?number=+998…</code> qo‘shadi.\n\n' +
  '<i>Ilova menyusi nomlari versiyaga qarab biroz farq qilishi mumkin. Boshqa avto-terish ilovasi (masalan Tasker) ham shu havola usulida ishlaydi.</i>';

async function callAssistNext(chatId: number, branch?: string | null) {
  await typing(chatId);
  const s0 = await getSession(chatId);
  const prev = s0.step === 'fa' ? s0.data : {};
  const b = branch !== undefined ? branch : prev.b !== undefined ? prev.b : await viewBranch();
  const skip = new Set<string>(prev.skip || []);
  const { items, done } = await finCallList(b);
  const todo = items.filter(x => !x.called && !skip.has(x.id));
  const st = todo[0];
  if (!st) { await setSession(chatId, null); return void send(chatId, `🎉 <b>Bugungi ro‘yxat tugadi!</b> Qilindi: ${done} / ${items.length}${skip.size ? ` · o‘tkazib yuborilgan: ${skip.size}` : ''}`, { reply_markup: { inline_keyboard: [[ib('📞 Ro‘yxatni ochish', `fin:calls:${b || 'all'}`)]] } }); }
  const [{ data: row }, { data: card }, cm] = await Promise.all([
    admin.from('crm_edu_students').select('phone,data').eq('id', st.id).maybeSingle(),
    admin.from('crm_fin_cards').select('*').eq('student_id', st.id).limit(1).maybeSingle(),
    edu('commentsFor', { studentIds: [st.id], limit: 3 }).catch(() => ({}))
  ]);
  const d: any = row?.data || {}, par = d.parent || {};
  const phones = [...new Set([
    par.motherPhoneNumber ? `👩 Onasi: ${fmtPhone(par.motherPhoneNumber)}` : '',
    par.fatherPhoneNumber ? `👨 Otasi: ${fmtPhone(par.fatherPhoneNumber)}` : '',
    (d.phoneNumber || row?.phone) ? `🧒 O‘quvchi: ${fmtPhone(d.phoneNumber || row?.phone)}` : ''
  ].filter(Boolean))];
  const notes = (((cm as any)?.comments || {})[st.id] || []).map((c: any) => noteLine(c, 120));
  const dialList = [par.motherPhoneNumber, par.fatherPhoneNumber, d.phoneNumber || row?.phone].map((x: any) => rawDigits(x)).filter((x, i, a) => x && a.indexOf(x) === i);
  const hook = await callHook(als.getStore()?.from?.id || chatId);
  const sc = await callScript(st, { phones, notes: notes.map((n: string) => stripHtml(n)), card });
  await setSession(chatId, 'fa', { b, skip: [...skip], dial: dialList, st: { id: st.id, name: st.name, phone: st.phone, balance: st.balance, groups: st.groups } });
  const left = todo.length;
  await send(chatId,
    `📞 <b>Qo‘ng‘iroq yordamchisi</b> · navbatda ${left} ta · qilindi ${done}\n\n👤 <b>${esc(st.name)}</b>${st.groups ? `\n👥 ${esc(String(st.groups).slice(0, 60))}` : ''}\n${st.why}${card?.must_pay ? `\n🧾 Oy uchun to‘lash kerak: <b>${sum(card.must_pay)}</b>` : ''}\n\n${phones.join('\n') || '⚠️ Telefon raqami yo‘q'}\n<i>(raqamni bossangiz qo‘ng‘iroq qilinadi)</i>` +
    `${notes.length ? `\n\n💬 <b>Oxirgi izohlar:</b>\n${notes.join('\n')}` : ''}\n\n🗣 <b>${sc.ai ? 'AI tayyorlagan matn' : 'Gaplashish matni'}:</b>\n<blockquote>${esc(sc.text)}</blockquote>\n\nGaplashgach natijani bosing 👇`,
    { reply_markup: { inline_keyboard: [
      [ib('🤝 Va’da oldim', 'fa:p'), ib('✅ To‘laydi / to‘ladi', 'fa:y')],
      [ib('📵 Ko‘tarmadi', 'fa:n'), ib('❌ Rad etdi', 'fa:r')],
      [ib('⏭ Keyingi (o‘tkazib yuborish)', 'fa:s'), ib('⏹ To‘xtatish', 'fa:x')],
      hook ? dialList.map((n, i) => ib(`📲 ${i === 0 ? 'Qayta terish' : n.slice(-4)}`, `fa:d:${i}`)) : [ib('📲 Telefon o‘zi tersin — sozlash', 'fa:h')]].filter(r => r.length) } });
  // Avto-terish: telefon birinchi raqamni o'zi teradi (onasi → otasi → o'quvchi)
  if (hook && dialList[0]) { const ok = await dialVia(hook, dialList[0]); if (!ok) await send(chatId, '⚠️ Telefonga buyruq yetmadi — telefon internetda va ilova yoqiq ekanini tekshiring.'); }
}
async function callAssistCallback(chatId: number, data: string, s: any, from: any) {
  const k = data.split(':')[1];
  if (k === 'go') return callAssistNext(chatId);
  if (k === 'go2') { const b = data.split(':')[2]; return callAssistNext(chatId, b === 'all' ? null : b); }
  if (k === 'h') { await setSession(chatId, 'fa_hook', s.step === 'fa' ? s.data : {}); return void send(chatId, HOOK_HELP + '\n\n🔗 Havolani yuboring (yoki “❌ Bekor qilish”). O‘chirish uchun: <code>o‘chir</code>', { reply_markup: CANCEL_KB }); }
  if (k === 'd') { const n = s.data?.dial?.[Number(data.split(':')[2])]; const hook = await callHook(from?.id); if (!n || !hook) return; const ok = await dialVia(hook, n); return void send(chatId, ok ? `📲 Terilmoqda: ${fmtPhone(n)}` : '⚠️ Telefonga buyruq yetmadi.'); }
  if (s.step !== 'fa' || !s.data?.st) return callAssistNext(chatId);
  const st = s.data.st;
  if (k === 'x') { await setSession(chatId, null); return void send(chatId, '⏹ Yordamchi to‘xtatildi.', { reply_markup: menu() }); }
  if (k === 's') { await setSession(chatId, 'fa', { ...s.data, skip: [...(s.data.skip || []), st.id] }); return callAssistNext(chatId); }
  if (k === 'p') { await setSession(chatId, 'fa', s.data); return promiseStart(chatId, { ...st, _fa: true }); }
  const result = k === 'n' ? 'noanswer' : k === 'y' ? 'paid' : k === 'r' ? 'refused' : 'called';
  await admin.from('crm_fin_calls').insert({ day: ymdNow(), student_id: st.id, name: st.name, result, by_tg: from?.id, by_name: me()?.full_name || from?.first_name || '' });
  await edu('comment', { asTg: chatId, studentId: st.id, prefix: '[Bot] ', text: `Moliya qo‘ng‘irog‘i: ${result === 'refused' ? 'to‘lashdan bosh tortdi' : result === 'noanswer' ? 'telefonni ko‘tarmadi' : 'to‘lashini aytdi'}` }).catch(() => {});
  await send(chatId, `${{ noanswer: '📵 ko‘tarmadi', paid: '✅ to‘laydi', refused: '❌ rad etdi', called: '✅' }[result]}: ${esc(st.name)}`);
  return callAssistNext(chatId);
}

async function finCallMark(chatId: number, data: string, s: any, from: any) {
  const [, iS, r] = data.split(':');
  const st = s.step === 'find' ? s.data.found?.[Number(iS)] : null;
  if (!st) return void send(chatId, 'Ro‘yxat eskirgan — “🔄 Yangilash” ni bosing.');
  if (r === 'p') return promiseStart(chatId, st);
  const result = r === 'n' ? 'noanswer' : r === 'y' ? 'paid' : r === 'r' ? 'refused' : 'called';
  await admin.from('crm_fin_calls').insert({ day: ymdNow(), student_id: st.id, name: st.name, result, by_tg: from?.id, by_name: me()?.full_name || from?.first_name || '' });
  if (result === 'refused' || result === 'noanswer') await edu('comment', { asTg: chatId, studentId: st.id, prefix: '[Bot] ', text: `Moliya qo‘ng‘irog‘i: ${result === 'refused' ? 'to‘lashdan bosh tortdi' : 'telefonni ko‘tarmadi'}` }).catch(() => {});
  const L: Record<string, string> = { noanswer: '📵 ko‘tarmadi', paid: '✅ to‘laydi/to‘ladi', refused: '❌ rad etdi', called: '✅ gaplashildi' };
  await send(chatId, `${L[result]}: ${esc(st.name)}`);
}

// ---------------- 🤝 To'lov va'dalari ----------------
async function promiseStart(chatId: number, st: any) {
  await setSession(chatId, 'fp_amt', { st });
  const full = Math.abs(Math.min(0, Number(st.balance) || 0));
  await send(chatId, `🤝 <b>${esc(st.name)}</b> — to‘lov va’dasi\n💳 Balans: ${sum(st.balance || 0)}\n\nQancha to‘laydi? Summani yozing yoki tugmani bosing:`, { reply_markup: { inline_keyboard: [...(full ? [[ib(`💰 To‘liq qarz · ${sum(full)}`, `fp:a:${full}`)]] : []), [ib('❔ Summasiz', 'fp:a:0')]] } });
}
async function promiseAskDate(chatId: number, d: any) {
  await setSession(chatId, 'fp_date', d);
  const b = (k: number, l: string) => ib(`${l} · ${dmyY(ymd(new Date(Date.now() + k * DAY)))}`, `fp:d:${ymd(new Date(Date.now() + k * DAY))}`);
  const d25 = localDay() < FIN_DEADLINE ? [[ib(`${FIN_DEADLINE}-sana`, `fp:d:${ymdNow().slice(0, 8)}${FIN_DEADLINE}`)]] : [];
  await send(chatId, '📅 Qachon to‘laydi? Tugma yoki sana (masalan <b>20.12</b>):', { reply_markup: { inline_keyboard: [[b(0, 'Bugun'), b(1, 'Ertaga')], [b(3, '3 kun'), b(7, '1 hafta')], ...d25] } });
}
async function promiseSave(chatId: number, d: any, date: string, from: any) {
  const by = me()?.full_name || from?.first_name || '';
  await admin.from('crm_fin_promises').update({ status: 'broken', resolved_at: new Date().toISOString() }).eq('student_id', d.st.id).eq('status', 'open');
  const { data: p, error } = await admin.from('crm_fin_promises').insert({ status: 'open', student_id: d.st.id, name: d.st.name, phone: d.st.phone || null, amount: d.amount || null, promised_date: date, by_tg: from?.id, by_name: by, balance_at: Number(d.st.balance) || 0 }).select('*').single();
  await setSession(chatId, null);
  if (error || !p) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error?.message || '')}`, { reply_markup: menu() });
  await admin.from('crm_fin_calls').insert({ day: ymdNow(), student_id: d.st.id, name: d.st.name, result: 'promise', note: `${dmyY(date)}${d.amount ? ' · ' + d.amount : ''}`, by_tg: from?.id, by_name: by });
  await edu('comment', { asTg: chatId, studentId: d.st.id, prefix: '[Bot] ', text: `To‘lov va’dasi: ${dmyY(date)}${d.amount ? ', ' + sum(d.amount) : ''} (${by})` }).catch(() => {});
  await send(chatId, `✅ Va’da saqlandi: <b>${esc(d.st.name)}</b> · ${dmyY(date)}${d.amount ? ` · ${sum(d.amount)}` : ''}\nMuddati kelganda bot o‘zi tekshiradi: to‘lasa ✅, to‘lamasa ogohlantiradi.`, { reply_markup: menu() });
  if (d.st?._fa) { const s2 = await getSession(chatId); if (!s2.step) await callAssistNext(chatId); }
}
async function promisesView(chatId: number) {
  const { data } = await admin.from('crm_fin_promises').select('*').in('status', ['open', 'broken']).gte('created_at', new Date(Date.now() - 31 * DAY).toISOString()).order('promised_date').limit(60);
  const today = ymdNow();
  const L = data || [];
  const open = L.filter((p: any) => p.status === 'open'), broken = L.filter((p: any) => p.status === 'broken');
  const ln = (p: any) => `• <b>${esc(p.name || p.student_id)}</b>${p.phone ? ` · <code>${esc(p.phone)}</code>` : ''} · ${dmyY(p.promised_date)}${p.amount ? ` · ${sum(p.amount)}` : ''}${p.promised_date < today && p.status === 'open' ? ' ⚠️' : p.promised_date === today ? ' ⏰ bugun' : ''} · ${esc(p.by_name || '')}`;
  const { data: kept } = await admin.from('crm_fin_promises').select('id').eq('status', 'kept').gte('resolved_at', monthStartIso(0));
  await sendLong(chatId, `🤝 <b>To‘lov va’dalari</b>\n✅ Shu oy bajarilgan: <b>${(kept || []).length}</b> · ⏳ ochiq: <b>${open.length}</b> · ❌ buzilgan: <b>${broken.length}</b>\n\n<b>Ochiq:</b>\n${open.map(ln).join('\n') || '—'}${broken.length ? `\n\n<b>❌ Buzilgan (qayta qo‘ng‘iroq):</b>\n${broken.map(ln).join('\n')}` : ''}`, { reply_markup: { inline_keyboard: [[ib('📞 Bugungi qo‘ng‘iroqlar', 'fin:calls:my')]] } });
}
// Va'dalarni tekshirish: to'lasa kept, muddati o'tib ketsa broken
async function promisesCheck() {
  const { data } = await admin.from('crm_fin_promises').select('*').eq('status', 'open').limit(500);
  if (!data?.length) return { kept: 0, broken: 0 };
  const { data: sts } = await admin.from('crm_edu_students').select('id,data').in('id', data.map((p: any) => p.student_id));
  const bal = new Map((sts || []).map((s: any) => [String(s.id), Number(s.data?.balance) || 0]));
  const today = ymdNow();
  let kept = 0, broken = 0;
  for (const p of data) {
    const b = bal.get(String(p.student_id));
    if (b === undefined) continue;
    const ok = b >= 0 || (p.amount ? b - Number(p.balance_at || 0) >= Number(p.amount) * 0.95 : b > Number(p.balance_at || 0) && b >= 0);
    if (ok) {
      await admin.from('crm_fin_promises').update({ status: 'kept', resolved_at: new Date().toISOString() }).eq('id', p.id).eq('status', 'open');
      kept++;
      if (p.by_tg) await send(p.by_tg, `✅ Va’da bajarildi: <b>${esc(p.name)}</b> to‘ladi (balans ${sum(b)}).`).catch(() => {});
    } else if (p.promised_date < today) {
      await admin.from('crm_fin_promises').update({ status: 'broken', resolved_at: new Date().toISOString() }).eq('id', p.id).eq('status', 'open');
      broken++;
      const txt = `❌ <b>Va’da buzildi</b>: ${esc(p.name)}${p.phone ? ` · <code>${esc(p.phone)}</code>` : ''}\n📅 ${dmyY(p.promised_date)} da${p.amount ? ` ${sum(p.amount)}` : ''} to‘lashi kerak edi · balans ${sum(b)}\n✍️ Va’da olgan: ${esc(p.by_name || '')}`;
      if (p.by_tg) await send(p.by_tg, txt).catch(() => {});
      await notifyTops(txt, {}, p.by_tg).catch(() => {});
    }
  }
  return { kept, broken };
}

// ---------------- 📩 0 balansda avtomatik SMS ----------------
const LOW_SMS_DEF = 'Hurmatli ota-ona! {ism}ning Registan LC dagi hisobida 1 ta darslik mablag‘ qoldi. Darslar to‘xtamasligi uchun to‘lovni o‘z vaqtida amalga oshiring. Rahmat!';
const DEBT_SMS_DEF = 'Hurmatli ota-ona! {ism}ning Registan LC dagi qarzi {qarz}. Iltimos, to‘lovni bugun amalga oshiring. Rahmat!';
// SMS filial bo'yicha: har filial o'z Edutizim SMS integratsiyasi orqali (Imperial — biriktirilgan akkaunt bilan)
async function smsByBranch(list: any[], textOf: (s: any) => string, by: string) {
  const groups = new Map<string, any[]>();
  list.forEach(s => { const k = s.branch || ''; groups.set(k, [...(groups.get(k) || []), s]); });
  let sent = 0, failed = 0; const okIds = new Set<string>();
  for (const [br, items] of groups) {
    const meta = await edu('smsMeta', br ? { branchId: br } : {}).catch(() => null);
    const integ = (meta?.integrations || [])[0]?.id;
    if (!integ) { failed += items.length; continue; }
    const r = await edu('sendSms', { ...(br ? { branchId: br } : {}), messages: items.map(x => ({ studentId: x.id, content: textOf(x) })), to: 'parent', integrationId: integ, by }).catch(() => null);
    const n = Number(r?.sent) || 0; sent += n; failed += Number(r?.failed) || (r?.ok ? 0 : items.length);
    if (n) items.forEach(x => okIds.add(x.id));
  }
  return { sent, failed, okIds };
}
// 1 dars narxi: o'quvchining aktiv guruhlari bo'yicha eng katta dars narxi (pay_plan)
const lessonPrice = (groups: any[]) => Math.max(0, ...((groups || []).map((g: any) => Number(g.price) || 0)));
async function zeroBalanceSms(force = false) {
  const cfg = (await getSetting<any>('finZeroSms', { enabled: true })) || { enabled: true };
  const low = (await getSetting<any>('finLowSms', { enabled: true })) || { enabled: true };
  const st = (await finStudents()).filter(s => s.active);
  const ids = st.map(s => s.id);
  const prev = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 500) { const { data } = await admin.from('crm_fin_balance_state').select('*').in('student_id', ids.slice(i, i + 500)); (data || []).forEach((r: any) => prev.set(r.student_id, r)); }
  const plans = await payPlans(ids);
  const first = prev.size === 0;
  const now = new Date().toISOString();
  const ups: any[] = [], queue: any[] = [], lowQ: any[] = [];
  for (const s of st) {
    const p = prev.get(s.id);
    const lp = lessonPrice(plans.get(s.id) || []);
    const row: any = { student_id: s.id, balance: s.balance, updated_at: now, zero_at: p?.zero_at || null, zero_sms_at: p?.zero_sms_at || null, low_sms_at: p?.low_sms_at || null, debtor_sms_at: p?.debtor_sms_at || null };
    if (p && p.balance > 0 && s.balance <= 0) { row.zero_at = now; if (!p.zero_sms_at) queue.push(s); }
    else if (p && s.balance <= 0 && p.zero_at && !p.zero_sms_at && Date.now() - Date.parse(p.zero_at) < 24 * 3600_000) queue.push(s); // tunda kechiktirilgan
    if (s.balance > 0) { row.zero_sms_at = null; }
    // 1 darslik pul qoldi: balans 1 dars narxigacha tushdi (bir marta; balans ko'tarilsa qayta yoqiladi)
    if (lp > 0 && s.balance > 0 && s.balance <= lp && p && !p.low_sms_at) lowQ.push(s);
    if (lp > 0 && s.balance > lp) row.low_sms_at = null;
    if (s.balance >= 0) row.debtor_sms_at = null;
    if (!p || p.balance !== s.balance || row.zero_at !== p.zero_at || row.zero_sms_at !== p.zero_sms_at || row.low_sms_at !== p.low_sms_at || row.debtor_sms_at !== p.debtor_sms_at) ups.push(row);
  }
  let sent = 0, failed = 0, lowSent = 0;
  // Tungi tanaffus: SMS faqat 9:00–20:00 da (navbat keyingi tekshiruvda yuboriladi)
  const hh = localHour(), quiet = !force && (hh < 9 || hh >= 20);
  if (!first && !quiet && cfg.enabled !== false && queue.length) {
    const list = queue.slice(0, 150);
    const r = await smsByBranch(list, x => fillSms(cfg.text || ZERO_SMS_DEF, x), 'Bot (0 balans)');
    sent = r.sent; failed = r.failed;
    ups.forEach(u => { if (r.okIds.has(u.student_id)) u.zero_sms_at = now; });
    if (sent || failed) await notifyTops(`📩 <b>Balansi tugagan o‘quvchilarga avto-SMS</b>: ${sent} ta${failed ? ` · ⚠️ xato ${failed}` : ''}\n${list.slice(0, 10).map(x => esc(x.name)).join(', ')}${list.length > 10 ? '…' : ''}`).catch(() => {});
  }
  if (!first && !quiet && low.enabled !== false && lowQ.length) {
    const list = lowQ.slice(0, 150);
    const r = await smsByBranch(list, x => fillSms(low.text || LOW_SMS_DEF, x), 'Bot (1 darslik qoldi)');
    lowSent = r.sent; failed += r.failed;
    const byId = new Map(ups.map(u => [u.student_id, u]));
    for (const x of list) if (r.okIds.has(x.id)) { const u = byId.get(x.id); if (u) u.low_sms_at = now; else ups.push({ ...prev.get(x.id), student_id: x.id, balance: x.balance, low_sms_at: now, updated_at: now }); }
    if (lowSent) await notifyTops(`📩 <b>1 darslik pul qolganlarga SMS</b>: ${lowSent} ta\n${list.slice(0, 10).map(x => esc(x.name)).join(', ')}${list.length > 10 ? '…' : ''}`).catch(() => {});
  }
  for (let i = 0; i < ups.length; i += 500) await admin.from('crm_fin_balance_state').upsert(ups.slice(i, i + 500));
  return { checked: st.length, crossed: queue.length, sent, failed, low: lowQ.length, lowSent, init: first };
}
// Qarzdorlarga har 5 kunda bir marta (finDebtSms.everyDays), yakshanbadan tashqari, 10:00 dan
async function debtorSms(force = false) {
  const cfg = (await getSetting<any>('finDebtSms', { enabled: true })) || { enabled: true };
  if (cfg.enabled === false && !force) return { skipped: 'off' };
  const st = (await finStudents()).filter(s => s.active && s.balance < 0);
  const ids = st.map(s => s.id);
  const prev = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 500) { const { data } = await admin.from('crm_fin_balance_state').select('student_id,debtor_sms_at').in('student_id', ids.slice(i, i + 500)); (data || []).forEach((r: any) => prev.set(r.student_id, r)); }
  const every = Math.max(1, Number(cfg.everyDays) || 5);
  const cutoff = Date.now() - (every * 24 - 4) * 3600_000;
  const due = st.filter(s => { const t = prev.get(s.id)?.debtor_sms_at; return !t || new Date(t).getTime() < cutoff; }).sort((a, b) => a.balance - b.balance).slice(0, 300);
  if (!due.length) return { sent: 0, due: 0 };
  const r = await smsByBranch(due, x => fillSms(cfg.text || DEBT_SMS_DEF, x), 'Bot (qarzdorlar)');
  const now = new Date().toISOString();
  const rows = due.filter(x => r.okIds.has(x.id)).map(x => ({ student_id: x.id, balance: x.balance, debtor_sms_at: now, updated_at: now }));
  for (let i = 0; i < rows.length; i += 500) await admin.from('crm_fin_balance_state').upsert(rows.slice(i, i + 500));
  await notifyTops(`📩 <b>Qarzdorlarga SMS</b> (har ${every} kunda): ${r.sent} ta${r.failed ? ` · ⚠️ xato ${r.failed}` : ''}`).catch(() => {});
  return { sent: r.sent, failed: r.failed, due: due.length };
}

// ---------------- 📊 Moliya nazorati (kunlik) va filiallar jadvali ----------------
async function finSnapshot(branch?: string | null) {
  const st = await finStudents(branch);
  const act = st.filter(s => s.active);
  const deb = act.filter(s => s.balance < 0);
  return { active: act.length, debtors: deb.length, debtSum: deb.reduce((a, s) => a - s.balance, 0), frozen: st.filter(s => s.frozen).length, debtorIds: deb.map(s => s.id), act };
}
async function collectedRange(from: number, to: number) {
  const meta = await edu('kassaMeta');
  if (!meta.ok) return null;
  const inc = await txFor('payIn', from, to, meta.cashboxes || []).catch(() => []);
  return inc.filter((t: any) => !/inkassa/i.test(t.method || '') || t.category !== '—').reduce((a: number, t: any) => a + t.amount, 0);
}
// Barcha filiallar kassalari bo'yicha kirim (Imperial — biriktirilgan akkaunt orqali)
async function collectedAll(from: number, to: number) {
  const brs = await finBranches();
  if (brs.length <= 1) return collectedRange(from, to);
  let total = 0, ok = false;
  for (const b of brs) {
    const meta = await edu('kassaMeta', { branchId: b.id }).catch(() => null);
    if (!meta?.ok) continue;
    const inc = await txFor('payIn', from, to, meta.cashboxes || [], b.id).catch(() => null);
    if (!inc) continue;
    ok = true; total += inc.filter((t: any) => !/inkassa/i.test(t.method || '') || t.category !== '—').reduce((a: number, t: any) => a + t.amount, 0);
  }
  return ok ? total : null;
}
// Bitta filial kassasi kirimi
async function collectedFor(b: string, from: number, to: number) {
  const meta = await edu('kassaMeta', { branchId: b }).catch(() => null);
  if (!meta?.ok) return null;
  const inc = await txFor('payIn', from, to, meta.cashboxes || [], b).catch(() => null);
  return inc ? inc.filter((t: any) => !/inkassa/i.test(t.method || '') || t.category !== '—').reduce((a: number, t: any) => a + t.amount, 0) : null;
}
async function finDailyText(branch: string | null = null) {
  const brs = branch ? [] : await finBranches();
  const all = await finSnapshot(branch);
  const plans = await payPlans(all.act.map(s => s.id));
  const exp25 = all.act.reduce((a, s) => a + chargeUntil(plans.get(s.id) || [], FIN_DEADLINE), 0);
  const expMonth = all.act.reduce((a, s) => a + chargeUntil(plans.get(s.id) || [], daysInMonth()), 0);
  const d0 = dayStart(Date.now()), m0 = new Date(monthStartIso(0)).getTime();
  const coll = (a: number, z: number) => branch ? collectedFor(branch, a, z) : collectedAll(a, z);
  const [today, month, iDay, iMonth] = await Promise.all([coll(d0, Date.now()), coll(m0, Date.now()), indTotals(d0, Date.now(), branch).catch(() => null), indTotals(m0, Date.now(), branch).catch(() => null)]);
  const indLine = iMonth?.n ? `\n👤 Individual (naqd, Edutizim’dan tashqari): bugun <b>${sum(iDay?.sum || 0)}</b> · shu oy <b>${sum(iMonth.sum)}</b>` : '';
  const { data: yd } = await admin.from('crm_fin_daily').select('*').lt('day', ymdNow()).order('day', { ascending: false }).limit(1);
  const y = yd?.[0];
  const dlt = (a: number, b?: number | null) => b == null ? '' : a > b ? ` (↑ ${a - b})` : a < b ? ` (↓ ${b - a})` : ' (=)';
  const day = localDay();
  const left25 = Math.max(0, exp25 - (month || 0));
  const daysTo25 = Math.max(0, FIN_DEADLINE - day + 1);
  const { data: pr } = await admin.from('crm_fin_promises').select('status').gte('resolved_at', new Date(d0).toISOString());
  const kept = (pr || []).filter((p: any) => p.status === 'kept').length, broken = (pr || []).filter((p: any) => p.status === 'broken').length;
  const { data: calls } = await admin.from('crm_fin_calls').select('id').eq('day', ymdNow());
  const perBr = brs.length > 1 ? (await Promise.all(brs.map(async b => { const x = await finSnapshot(b.id); return `• ${esc(brShort(b.name))}: aktiv ${x.active} · qarzdor ${x.debtors} (${x.active ? (x.debtors / x.active * 100).toFixed(1) : 0}%) · ${sum(x.debtSum)}`; }))).join('\n') : '';
  const text = `📊 <b>Moliya nazorati · ${dmyY(ymdNow())}</b>${await brTitle(branch)}\n\n💵 Bugun yig‘ildi: <b>${today == null ? '—' : sum(today)}</b>\n🗓 Shu oy yig‘ildi: <b>${month == null ? '—' : sum(month)}</b>${indLine}\n🎯 ${FIN_DEADLINE}-sanagacha yig‘ilishi kerak (darslar bo‘yicha): ${sum(exp25)}${day <= FIN_DEADLINE ? `\n⏳ Qoldi: <b>${sum(left25)}</b> · ${daysTo25} kun · kuniga ~<b>${sum(Math.ceil(left25 / Math.max(1, daysTo25)))}</b>` : ''}\n📆 Oylik jami yechim (taxminiy): ${sum(expMonth)}\n\n👥 Aktiv: <b>${all.active}</b>${dlt(all.active, y?.active)}\n🔴 Qarzdorlar: <b>${all.debtors}</b>${dlt(all.debtors, y?.debtors)} · ${all.active ? (all.debtors / all.active * 100).toFixed(1) : 0}% · <b>${sum(all.debtSum)}</b>\n🧊 Muzlatilgan: ${all.frozen}${perBr ? `\n\n<b>Filiallar:</b>\n${perBr}` : ''}\n\n📞 Bugun qo‘ng‘iroq: ${(calls || []).length} · 🤝 va’da bajarildi: ${kept} · ❌ buzildi: ${broken}`;
  const rl = branch ? '' : await rentLine().catch(() => '');
  return { text: rl ? `${text}\n${rl}` : text, all, today, month, expMonth };
}
async function finDailyView(chatId: number, branch?: string | null) {
  await typing(chatId);
  const b0 = branch !== undefined ? branch : await viewBranch();
  const b = b0 && b0.startsWith('pending:') ? null : b0;
  const r = await finDailyText(b);
  const mb = await myFinBranch();
  await send(chatId, r.text + pendingNote(mb), { reply_markup: { inline_keyboard: [...(await brRow('fday', b)), ...(await kassaAppRow()), [ib('🖼 Filiallar jadvali (rasm)', 'fin:tbl')], [ib('📞 Bugungi qo‘ng‘iroqlar', `fin:calls:${b || 'all'}`), ib('🤝 Va’dalar', 'fin:prom')], ...(role() === 'top' ? [[ib('💼 Moliyachi KPI', `fin:kpi:${b || 'all'}`), ib('⚙️ Sozlamalar', 'fin:set')]] : [])] } });
}
// 🖼 Filiallar jadvali — rasm (qarzdorlar foizi, muzlatilganlar)
const xmlEsc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function pctColor(p: number) {
  const stops: [number, number[]][] = [[0, [99, 190, 123]], [8, [205, 225, 130]], [12, [255, 235, 132]], [18, [250, 190, 125]], [30, [248, 105, 107]]];
  let a = stops[0], b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) if (p >= stops[i][0] && p <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
  if (p > stops[stops.length - 1][0]) a = b;
  const t = b[0] === a[0] ? 0 : (p - a[0]) / (b[0] - a[0]);
  return `rgb(${a[1].map((c, i) => Math.round(c + (b[1][i] - c) * t)).join(',')})`;
}
async function finTableSvg() {
  const brs = await finBranches();
  const extra = ((await getSetting<string[]>('finExtraBranches', ['Qarshi Imperial'])) || []).filter(n => !brs.some(b => brShort(b.name).toLowerCase() === brShort(n).toLowerCase()));
  const rows = await Promise.all(brs.map(async b => { const x = await finSnapshot(b.id); return { name: brShort(b.name), active: x.active, debtors: x.debtors, pct: x.active ? x.debtors / x.active * 100 : 0, frozen: x.frozen, sum: x.debtSum, ok: true }; }));
  extra.forEach(n => rows.push({ name: n, active: 0, debtors: 0, pct: 0, frozen: 0, sum: 0, ok: false }));
  rows.sort((a, b) => (a.ok === b.ok ? a.pct - b.pct : a.ok ? -1 : 1));
  const W = 900, rh = 46, top = 120, cols = [50, 250, 90, 100, 130, 110, 130]; // jami 860 = W − 40
  const H = top + rh * (rows.length + 1) + 60;
  const xs = cols.map((_, i) => 20 + cols.slice(0, i).reduce((a, b) => a + b, 0));
  const hdr = ['№', 'Filial', 'Aktiv', 'Qarzdor', 'Qarzdorlar %', 'Muzlatilgan', 'Qarz summasi'];
  const now = new Date(Date.now() + TZ);
  const stamp = `${String(now.getUTCDate()).padStart(2, '0')}.${String(now.getUTCMonth() + 1).padStart(2, '0')}.${now.getUTCFullYear()}, ${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
  let body = '';
  rows.forEach((r, i) => {
    const y = top + rh * (i + 1);
    const cells = [String(i + 1), r.name, r.ok ? String(r.active) : '—', r.ok ? String(r.debtors) : '—', r.ok ? `${r.pct.toFixed(1)}%` : 'ulanmagan', r.ok ? String(r.frozen) : '—', r.ok ? sum(r.sum).replace(' so‘m', '') : '—'];
    body += `<rect x="20" y="${y}" width="${W - 40}" height="${rh}" fill="#ffffff" stroke="#1f2937" stroke-width="1.5"/>`;
    if (r.ok) body += `<rect x="${xs[4]}" y="${y}" width="${cols[4]}" height="${rh}" fill="${pctColor(r.pct)}"/>`;
    if (r.ok && r.frozen > 0) body += `<rect x="${xs[5]}" y="${y}" width="${cols[5]}" height="${rh}" fill="${r.frozen >= 20 ? '#f87171' : '#fbcfe8'}"/>`;
    cells.forEach((c, j) => { body += `<text x="${j === 1 ? xs[j] + 10 : xs[j] + cols[j] / 2}" y="${y + 30}" font-size="21" font-weight="${j === 1 ? 700 : 600}" fill="${!r.ok && j === 4 ? '#6b7280' : '#111827'}" text-anchor="${j === 1 ? 'start' : 'middle'}">${xmlEsc(c)}</text>`; });
    cols.forEach((_, j) => { if (j) body += `<line x1="${xs[j]}" y1="${y}" x2="${xs[j]}" y2="${y + rh}" stroke="#1f2937" stroke-width="1.5"/>`; });
  });
  const tot = rows.filter(r => r.ok);
  const ta = tot.reduce((a, r) => a + r.active, 0), td = tot.reduce((a, r) => a + r.debtors, 0);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#ffffff"/>
<text x="20" y="44" font-size="26" font-weight="800" fill="#0f2742">Registan filiallari — qarzdorlar statistikasi</text>
<text x="20" y="78" font-size="19" font-weight="600" fill="#6b7280">${xmlEsc(stamp)} holati (EduTizim) · jami: ${ta} aktiv, ${td} qarzdor (${ta ? (td / ta * 100).toFixed(1) : 0}%)</text>
<rect x="20" y="${top}" width="${W - 40}" height="${rh}" fill="#0f2742"/>
${hdr.map((h, j) => `<text x="${j === 1 ? xs[j] + 10 : xs[j] + cols[j] / 2}" y="${top + 30}" font-size="17" font-weight="800" fill="#ffffff" text-anchor="${j === 1 ? 'start' : 'middle'}">${xmlEsc(h)}</text>`).join('')}
${body}
<text x="20" y="${H - 22}" font-size="15" font-weight="600" fill="#9ca3af">Qarzdorlar % = qarzdor aktiv / aktiv o‘quvchilar · Muzlatilgan — faqat muzlatilgan guruhda · summa so‘mda</text></svg>`;
  return { svg, rows };
}
async function finTableSend(chatIds: (number | string)[]) {
  const { svg, rows } = await finTableSvg();
  let png: Uint8Array | null = null;
  try { png = await svgPng(svg); } catch (e) { console.error('fin table png', e); }
  const cap = `🖼 <b>Filiallar — qarzdorlar statistikasi</b>\n${rows.filter(r => r.ok).map(r => `${esc(r.name)}: ${r.pct.toFixed(1)}% (${r.debtors}/${r.active}) · 🧊 ${r.frozen}`).join('\n')}${rows.some(r => !r.ok) ? `\n<i>Ulanmagan: ${rows.filter(r => !r.ok).map(r => esc(r.name)).join(', ')} — Edutizim’da bot akkauntiga shu filial biriktirilsa, avtomatik qo‘shiladi.</i>` : ''}`;
  for (const id of chatIds) {
    if (!png) { await send(id, cap).catch(() => {}); continue; }
    const form = new FormData();
    form.append('chat_id', String(id));
    form.append('photo', new Blob([png as BlobPart], { type: 'image/png' }), 'filiallar.png');
    form.append('caption', cap.slice(0, 1000)); form.append('parse_mode', 'HTML');
    await tg(await token(), 'sendPhoto', form).catch(() => {});
  }
}

// ---------------- 💼 Moliyachi KPI ----------------
async function finKpiView(chatId: number, branch?: string | null) {
  await typing(chatId);
  const b = branch ?? await myFinBranch();
  const brs = await finBranches();
  const snap = await finSnapshot(b);
  const cfg = await finKpiCfg(b);
  const mk = monthKeyOf();
  const advAll = (await getSetting<Record<string, number>>('finAdvance', {})) || {};
  const adv = Number(advAll[b ? `${mk}:${b}` : mk] || 0);
  const pen = await dtPenalty(mk, b && !b.startsWith('pending:') ? b : null).catch(() => ({ sum: 0, days: 0 }));
  const k = kpiOf(snap.active, snap.debtors, cfg, adv, pen.sum);
  const { data: hist } = await admin.from('crm_fin_payroll').select('*').order('month', { ascending: false }).limit(4);
  const top = role() === 'top';
  const rows: any[] = [];
  if (brs.length > 1) rows.push([ib(`${!b ? '• ' : ''}Hammasi`, 'fin:kpi:all'), ...brs.map(x => ib(`${b === x.id ? '• ' : ''}${brShort(x.name)}`, `fin:kpi:${x.id}`))]);
  if (top) rows.push([ib('✏️ Avans', `fin:adv:${b || 'all'}`), ib('⚙️ Formula', 'fin:cfgk')]);
  await send(chatId, `💼 <b>Moliyachi KPI · ${mk}</b>${b ? ` · ${esc(b.startsWith('pending:') ? b.slice(8) : brShort(brs.find(x => x.id === b)?.name || ''))}` : ''}${pendingNote(b)}\n\n👥 Aktiv: <b>${k.active}</b> · 🔴 qarzdor: <b>${k.debtors}</b>\n✅ Qarzi yopilgan: <b>${k.closed}</b> (${k.rate.toFixed(1)}%)\n\n${k.closed} × ${sum(cfg.perClosed)} = <b>${sum(k.bClosed)}</b> bonus\n+ ${sum(cfg.fixed)} fiksa\n${k.b90 ? `+ ${sum(cfg.bonus)} bonus (${cfg.bonusPct}%+ yopilgani uchun) ✅` : `+ 0 (${cfg.bonusPct}% ga yetmadi — yana <b>${k.need}</b> ta qarz yopilsa +${sum(cfg.bonus)})`}\n= <b>${sum(k.gross)}</b> oylik\n− ${sum(k.advance)} avans${k.penalty ? `\n− ${sum(k.penalty)} jarima (${pen.days} kun vazifa bajarilmagan)` : ''}\n<b>Yakuniy: ${sum(k.final)}</b>\n\n<i>Raqamlar Edutizim’dan real vaqtda; oyning oxirgi kuni 23:00 da muzlatiladi.</i>${(hist || []).length ? `\n\n<b>O‘tgan oylar:</b>\n${(hist || []).map((h: any) => `• ${esc(h.month)}: ${h.closed}/${h.active} (${Number(h.rate).toFixed(1)}%) → yakuniy ${sum(h.final)}`).join('\n')}` : ''}`, { reply_markup: { inline_keyboard: rows } });
}
async function finMonthClose(force = false) {
  const n = new Date(Date.now() + TZ);
  const mk = monthKeyOf();
  if (!force && (localDay() !== daysInMonth() || n.getUTCHours() < 23 || (await getSetting<string>('finMonthClosed', '')) === mk)) return { skipped: true };
  await admin.from('crm_settings').upsert({ key: 'finMonthClosed', value: mk });
  const brs = await finBranches();
  const advAll = (await getSetting<Record<string, number>>('finAdvance', {})) || {};
  const out: string[] = [];
  for (const b of (brs.length > 1 ? brs : [{ id: '', name: '' }])) {
    const snap = await finSnapshot(b.id || null);
    const cfg = await finKpiCfg(b.id || null);
    const key = b.id ? `${mk}:${b.id}` : mk;
    const pen = await dtPenalty(mk, brs.length > 1 ? b.id : null).catch(() => ({ sum: 0, days: 0 }));
    const k = kpiOf(snap.active, snap.debtors, cfg, Number(advAll[key] || 0), pen.sum);
    await admin.from('crm_fin_payroll').upsert({ month: key, active: k.active, debtors: k.debtors, closed: k.closed, rate: Math.round(k.rate * 10) / 10, per_closed: cfg.perClosed, fixed: cfg.fixed, bonus: k.b90, advance: k.advance, penalty: k.penalty, final: k.final, closed_at: new Date().toISOString() });
    out.push(`${b.name ? esc(brShort(b.name)) + ': ' : ''}${k.closed}/${k.active} (${k.rate.toFixed(1)}%) → ${sum(k.gross)} − ${sum(k.advance)}${k.penalty ? ` − ${sum(k.penalty)} jarima` : ''} = <b>${sum(k.final)}</b>`);
  }
  await notifyTops(`💼 <b>${mk} — moliyachi oyligi yakunlandi</b>\n${out.join('\n')}`).catch(() => {});
  return { closed: out.length };
}

// ---------------- 🔔 Moliyachiga har 4 soatda: o'z raqamlari bilan vijdonga tegadigan savollar ----------------
type NudgeCfg = { enabled: boolean; hours: number[] };
const NUDGE_DEF: NudgeCfg = { enabled: true, hours: [9, 13, 17] };
async function nudgeCfg(): Promise<NudgeCfg> { return { ...NUDGE_DEF, ...((await getSetting<Partial<NudgeCfg>>('finNudge', {})) || {}) }; }
type NudgeData = { called: number; left: number; total: number; prom: number; debtors: number; debtSum: number; d25: number; need: number; bonus: number; perClosed: number; b90: boolean; rate: number; name: string; pct: number };
// Har bir savol faqat mos raqam bo'lsa beriladi (masalan va'da bo'lmasa — va'da haqida so'ralmaydi)
const NUDGE_Q: ((d: NudgeData) => string | null)[] = [
  d => d.left > 0 ? `Bugun <b>${d.called}</b> ta oilaga qo‘ng‘iroq qildingiz, ro‘yxatda esa yana <b>${d.left}</b> ta kutib turibdi. Ular to‘lovni o‘zi eslab qoladi deb o‘ylaysizmi?` : null,
  d => d.debtors > 0 ? `<b>${d.debtors}</b> ta o‘quvchi qarzda o‘qiyapti, ustozlar esa ularga ham to‘liq dars beryapti. Ustozlar mehnatining haqi kimning qo‘ng‘irog‘iga bog‘liq?` : null,
  d => d.d25 >= 0 && d.debtors > 0 ? `${FIN_DEADLINE}-sanagacha <b>${d.d25} kun</b> qoldi. Shu tezlikda davom etsangiz, ${FIN_DEADLINE}-sanada rahbarga qanday natija bilan kirasiz?` : null,
  d => !d.b90 && d.need > 0 ? `${d.pct}% ga yetish uchun yana <b>${d.need}</b> ta qarz yopilishi kerak — bu sizga <b>+${sum(d.bonus + d.need * d.perClosed)}</b>. Bu pulni bugun ishlab olasizmi yoki ertaga qoldirasizmi?` : null,
  d => d.prom > 0 ? `Bugun muddati kelgan <b>${d.prom}</b> ta to‘lov va’dasi bor. Va’da bergan ota-onaga siz eslatmasangiz, u va’dani kim eslaydi?` : null,
  () => 'Oxirgi 4 soatda nechta qarz yopildi? Javob «hech biri» bo‘lsa — keyingi 4 soatda nimani boshqacha qilasiz?',
  () => 'Markaz ijarasi ham, ustozlar oyligi ham o‘z vaqtida to‘lanadi. O‘quvchilar to‘lovi ham o‘z vaqtida yig‘ilyaptimi — bunga kim javobgar?',
  d => d.debtSum > 0 ? `Hozir ota-onalarda markazning <b>${sum(d.debtSum)}</b> puli turibdi. Bu pul o‘zi kassaga kelmaydi — bugun uning qanchasini qaytarasiz?` : null,
  () => 'Bugun kechqurun ishingizdan faxrlanib uyga keta olasizmi? Hozir yana 10 ta qo‘ng‘iroq qilsangiz, javob «ha» bo‘ladi.',
  d => d.rate > 0 ? `Qarzi yopilganlar hozir <b>${d.rate.toFixed(1)}%</b>. Ertaga bu raqam bugungidan yaxshi bo‘lishi uchun hozir nima qilyapsiz?` : null
];
async function finNudgeData(u: any): Promise<NudgeData> {
  const b = u.branch_id && !String(u.branch_id).startsWith('pending:') ? u.branch_id : null;
  const [{ items }, snap, cfg, { data: calls }] = await Promise.all([
    finCallList(b), finSnapshot(b), finKpiCfg(b),
    admin.from('crm_fin_calls').select('student_id').eq('day', ymdNow()).eq('by_tg', u.tg_id)
  ]);
  const k = kpiOf(snap.active, snap.debtors, cfg, 0);
  const debtSum = Number((snap as any).debtSum) || 0;
  return {
    called: new Set((calls || []).map((c: any) => c.student_id)).size, left: items.length, total: items.length + (calls || []).length,
    prom: items.filter((x: any) => x.pri === 1).length, debtors: k.debtors, debtSum, d25: FIN_DEADLINE - localDay(),
    need: k.need, bonus: cfg.bonus, perClosed: cfg.perClosed, b90: !!k.b90, rate: k.rate, name: String(u.full_name || '').split(' ')[0], pct: cfg.bonusPct
  };
}
function nudgeText(d: NudgeData, seed: number) {
  const qs = NUDGE_Q.map(f => f(d)).filter(Boolean) as string[];
  const pick = [qs[seed % qs.length], qs[(seed + 3) % qs.length]].filter((x, i, a) => x && a.indexOf(x) === i);
  return `🔔 <b>${esc(d.name || 'Moliyachi')}, bir daqiqa o‘ylab ko‘ring</b>\n\n${pick.map(q => '❓ ' + q).join('\n\n')}\n\n` +
    `📞 Bugun: <b>${d.called}</b> qo‘ng‘iroq · ro‘yxatda qoldi: <b>${d.left}</b>\n🔴 Qarzdorlar: <b>${d.debtors}</b>${d.debtSum ? ` · ${sum(d.debtSum)}` : ''} · ✅ ${d.rate.toFixed(1)}%`;
}
async function finNudge(force = false) {
  const cfg = await nudgeCfg();
  if (!cfg.enabled && !force) return { skipped: 'off' };
  const now = new Date(Date.now() + TZ), h = localHour();
  if (!force && now.getUTCDay() === 0) return { skipped: 'sunday' };
  const slot = [...cfg.hours].sort((a, b) => b - a).find(x => h >= x && h < x + 4);
  if (slot == null && !force) return { skipped: 'hours' };
  const key = `${ymdNow()}:${slot}`;
  if (!force) { if ((await getSetting<string>('finNudgeLast', '')) === key) return { skipped: 'done' }; await admin.from('crm_settings').upsert({ key: 'finNudgeLast', value: key }); }
  const { data: users } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,branch_id').eq('role', 'finance');
  let sent = 0;
  const seed = localDay() * 3 + (cfg.hours.indexOf(slot ?? cfg.hours[0]) + 1);
  for (const u of users || []) {
    const d = await finNudgeData(u).catch(e => { console.error('nudge', e); return null; });
    if (!d) continue;
    const r = await send(u.tg_id, nudgeText(d, seed + Number(u.tg_id) % 7), { reply_markup: { inline_keyboard: [[ib('📞 Ro‘yxatni ochish', 'fin:calls:my')], [ib('🤝 Va’dalar', 'fin:prom'), ib('💼 KPI', 'fin:kpi')]] } }).catch(() => null);
    if (r !== null) sent++;
  }
  return { sent, slot };
}

// =========================================================
// ✅ Majburiy kunlik vazifalar (bajarmaguncha qo'ymaydi) + 🎯 25-sana rejasi (100% to'lov, AI xulosa)
// Avto vazifalar: moliyachi — qo'ng'iroqlar, muddati kelgan va'dalar, kunlik yig'im rejasi; servis — kelmaganlarga izoh;
// o'qituvchi — muddati kelgan topshiriqlar. Top/katta menejer qo'lda vazifa qo'shadi.
// Nazorat: vazifa ochiq turguncha menyu yopiq (faqat ishga kerakli tugmalar), har soatda eslatma,
// kech soat (end) da rahbarga hisobot, moliyachiga KPI dan jarima (top kechira oladi).
// =========================================================
type DtCfg = { enabled: boolean; gate: boolean; start: number; end: number; callsTarget: number; penalty: number; aiHours: number[] };
const DT_DEF: DtCfg = { enabled: true, gate: true, start: 9, end: 19, callsTarget: 40, penalty: 50000, aiHours: [12, 17] };
async function dtCfg(): Promise<DtCfg> { return { ...DT_DEF, ...((await getSetting<Partial<DtCfg>>('dailyTasks', {})) || {}) }; }
const DT_ROLES = ['finance', 'service', 'teacher', 'senior', 'media'];
const isSundayNow = () => new Date(Date.now() + TZ).getUTCDay() === 0;
const hh = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
const dtIcon = (t: any) => t.status === 'done' ? '✅' : t.status === 'missed' ? '❌' : t.status === 'excused' ? '🟢' : '⏳';
const dtProg = (t: any) => t.kind === 'plan25' ? `${sum(t.progress)} / ${sum(t.target)}` : t.auto ? `${t.progress}/${t.target}` : '';
const finBOf = (u: any) => u?.branch_id && !String(u.branch_id).startsWith('pending:') ? String(u.branch_id) : null;
async function dtUsers(roles = DT_ROLES) {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,role,branch_id,employee_id').in('role', roles);
  return data || [];
}
async function dtToday(tg?: number | string, day = ymdNow()) {
  let q = admin.from('crm_daily_tasks').select('*').eq('day', day);
  if (tg != null) q = q.eq('tg_id', tg);
  const { data } = await q.order('id');
  return (data || []) as any[];
}
async function dtEnsure(u: any, kind: string, title: string, target: number, extra: Record<string, unknown> = {}) {
  const day = ymdNow();
  const { data: ex } = await admin.from('crm_daily_tasks').select('id').eq('day', day).eq('tg_id', u.tg_id).eq('kind', kind).limit(1);
  if (ex?.length) return ex[0].id;
  const { data } = await admin.from('crm_daily_tasks').insert({ day, tg_id: u.tg_id, user_name: u.full_name, role: u.role, kind, title, target, progress: 0, status: target > 0 ? 'open' : 'done', auto: true, branch_id: finBOf(u), ...extra }).select('id').single();
  return data?.id;
}
// Qo'lda vazifa (➕ Vazifa qo'shish yoki menejerlar guruhida /vazifa): ish vaqti tugagan bo'lsa — keyingi ish kuniga.
// Xodimga "✅ Bajardim" tugmasi bilan shaxsiy xabar (dm=false — botni ochmagan, xabar bormadi)
async function dtAddManual(u: { tg_id: number | string; full_name?: string | null; role: string }, text: string, by: number | string, byName: string, meta: Record<string, unknown> | null = null) {
  const cfg = await dtCfg();
  let d = Date.now() + TZ;
  if (localHour() >= cfg.end) d += DAY;
  if (new Date(d).getUTCDay() === 0) d += DAY;
  const day = new Date(d).toISOString().slice(0, 10);
  const { data: task, error } = await admin.from('crm_daily_tasks').insert({ day, tg_id: u.tg_id, user_name: u.full_name, role: u.role, kind: `m${Date.now()}${Math.floor(Math.random() * 1000)}`, title: text.slice(0, 300), target: 1, progress: 0, status: 'open', auto: false, created_by: by, ...(meta ? { meta } : {}) }).select('id').single();
  if (error || !task) { console.error('dt add', error); return { ok: false as const }; }
  const when = day === ymdNow() ? `bugun ${hh(cfg.end)} gacha` : `${dmyY(day)} kuni ${hh(cfg.end)} gacha`;
  const r = await send(u.tg_id, `📌 <b>Yangi majburiy vazifa</b> (${esc(byName)} tomonidan)\n\n${esc(text)}\n\n⏰ Muddat: ${when}. Bajargach “✅ Bajardim” bosib, qisqa hisobot yozing. Bajarilmaguncha boshqa bo‘limlar yopiq turadi.`, { reply_markup: { inline_keyboard: [[ib('✅ Bajardim', `dt:dn:${task.id}`)]] } }).catch(() => null);
  return { ok: true as const, id: task.id, day, when, dm: !!r?.ok };
}
// Ish kunlari (yakshanbasiz) — bugundan `until` sanagacha, bugun ham kiradi
function workDaysTo(from: number, until = FIN_DEADLINE) {
  const n = new Date(Date.now() + TZ);
  let c = 0;
  for (let d = from; d <= until; d++) { const dt = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), d)); if (dt.getUTCMonth() !== n.getUTCMonth()) break; if (dt.getUTCDay() !== 0) c++; }
  return c;
}

// ---------------- 🎯 25-sana rejasi ----------------
async function plan25Data(branch: string | null) {
  const snap = await finSnapshot(branch);
  const plans = await payPlans(snap.act.map(s => s.id));
  const day = localDay();
  const exp25 = snap.act.reduce((a, s) => a + chargeUntil(plans.get(s.id) || [], FIN_DEADLINE), 0);
  const d0 = dayStart(Date.now()), m0 = new Date(monthStartIso(0)).getTime();
  const coll = (a: number, z: number) => branch ? collectedFor(branch, a, z) : collectedAll(a, z);
  const [today, month] = await Promise.all([coll(d0, Date.now()), coll(m0, Date.now())]);
  const left = Math.max(0, exp25 - (month || 0));
  const wd = day <= FIN_DEADLINE ? Math.max(1, workDaysTo(day)) : 0;
  const totalWd = Math.max(1, workDaysTo(1));
  const dailyNeed = wd ? Math.ceil(left / wd / 1000) * 1000 : 0;
  // Hali to'lamagan: qarzdor yoki 25-sanagacha yechiladigan darslar puli balansdan ko'p
  const unpaid = snap.act.filter(s => s.balance < 0 || (day <= FIN_DEADLINE && chargeUntil(plans.get(s.id) || [], FIN_DEADLINE, day) > Math.max(0, s.balance)))
    .map(s => ({ id: s.id, name: s.name, phone: s.phone, balance: s.balance, need: Math.max(0, -s.balance) + (day <= FIN_DEADLINE ? Math.max(0, chargeUntil(plans.get(s.id) || [], FIN_DEADLINE, day) - Math.max(0, s.balance)) : 0) }))
    .sort((a, b) => b.need - a.need);
  const paid = snap.active - unpaid.length;
  const paidPct = snap.active ? paid / snap.active * 100 : 100;
  const collPct = exp25 ? Math.min(100, (month || 0) / exp25 * 100) : 100;
  const pacePct = day > FIN_DEADLINE ? 100 : Math.round((totalWd - wd) / totalWd * 100);
  const behind = Math.max(0, pacePct - collPct);
  const daysLeft = FIN_DEADLINE - day;
  const level = day > FIN_DEADLINE ? (unpaid.length ? 'overdue' : 'green') : daysLeft <= 5 || behind > 15 ? 'red' : daysLeft <= 10 || behind > 5 ? 'yellow' : 'green';
  const closePerDay = wd ? Math.ceil(unpaid.length / wd) : unpaid.length;
  const { data: prom } = await admin.from('crm_fin_promises').select('student_id,promised_date,amount').eq('status', 'open');
  const ids = new Set(snap.act.map(s => s.id));
  const promDue = (prom || []).filter((p: any) => ids.has(p.student_id) && p.promised_date <= ymdNow()).length;
  return { branch, day, active: snap.active, debtors: snap.debtors, debtSum: snap.debtSum, exp25, month, today, left, wd, dailyNeed, unpaid, paid, paidPct, collPct, pacePct, behind, daysLeft, level, closePerDay, promDue };
}
type P25 = Awaited<ReturnType<typeof plan25Data>>;
const P25_LEVEL: Record<string, string> = { green: '🟢 Yashil — reja bo‘yicha', yellow: '🟡 Sariq — ehtiyot bo‘ling', red: '🔴 QIZIL REJIM — har kun hal qiluvchi', overdue: '⛔ MUDDAT O‘TDI — qarzlar yopilmagan' };
function p25Text(p: P25, brName = '') {
  const top = p.unpaid.slice(0, 10).map((x, i) => `${i + 1}. ${esc(x.name)} — ${sum(x.need)}`).join('\n');
  return `🎯 <b>${FIN_DEADLINE}-sana rejasi · 100% to‘lov</b>${brName ? ` · ${esc(brName)}` : ''}\n` +
    `🚦 ${P25_LEVEL[p.level]}${p.day <= FIN_DEADLINE ? ` · ${FIN_DEADLINE}-sanagacha <b>${p.daysLeft}</b> kun (${p.wd} ish kuni)` : ''}\n\n` +
    `👥 Aktiv: <b>${p.active}</b> · ✅ to‘liq to‘lagan: <b>${p.paid}</b> (${p.paidPct.toFixed(1)}%) · ⛔ to‘lamagan: <b>${p.unpaid.length}</b>\n` +
    `💵 ${FIN_DEADLINE}-sanagacha yig‘ilishi kerak: ${sum(p.exp25)}\n🗓 Shu oy yig‘ildi: <b>${p.month == null ? '—' : sum(p.month)}</b> (${p.collPct.toFixed(1)}%) · qoldi: <b>${sum(p.left)}</b>\n` +
    (p.wd ? `📅 Bugungi reja: <b>${sum(p.dailyNeed)}</b> · bugun yig‘ildi: <b>${p.today == null ? '—' : sum(p.today)}</b>${p.dailyNeed && p.today != null ? ` (${Math.round(p.today / p.dailyNeed * 100)}%)` : ''}\n` : '') +
    `📈 Kutilgan sur’at: ${p.pacePct}% · haqiqiy: ${p.collPct.toFixed(1)}%${p.behind > 0.5 ? ` → ⚠️ <b>${p.behind.toFixed(1)}% orqada</b>` : ' → ✅ reja bo‘yicha'}\n` +
    `👤 Kuniga kamida <b>${p.closePerDay}</b> ta o‘quvchi to‘liq yopilishi kerak${p.promDue ? ` · 🤝 muddati kelgan va’dalar: <b>${p.promDue}</b>` : ''}` +
    (top ? `\n\n<b>Eng katta to‘lanmaganlar:</b>\n${top}` : '');
}
function p25Fallback(p: P25, who: string) {
  const lines = [`📌 Xulosa: ${p.paid}/${p.active} o‘quvchi to‘liq to‘lagan (${p.paidPct.toFixed(1)}%). ${p.behind > 0.5 ? `Reja sur’atidan ${p.behind.toFixed(1)}% orqadamiz.` : 'Reja bo‘yicha ketyapmiz.'}${p.day <= FIN_DEADLINE ? ` ${FIN_DEADLINE}-sanagacha ${p.wd} ish kuni qoldi.` : ` ${FIN_DEADLINE}-sana o‘tdi, ${p.unpaid.length} ta o‘quvchi hali to‘lamagan.`}`,
    '', '✅ Bugun qilinadigan ishlar:',
    p.dailyNeed ? `• Kamida ${sum(p.dailyNeed)} yig‘ish — bu bugungi minimal reja.` : `• Qolgan ${p.unpaid.length} ta oilaning har biriga bugun qo‘ng‘iroq qilish.`,
    `• Kamida ${p.closePerDay} ta o‘quvchining to‘lovini to‘liq yopish.`,
    p.promDue ? `• Muddati kelgan ${p.promDue} ta va’dani birinchi navbatda tekshirish.` : '• Har qo‘ng‘iroqdan keyin aniq sana bilan va’da olish.',
    p.unpaid[0] ? `• Eng katta summalardan boshlang: ${p.unpaid.slice(0, 3).map(x => x.name).join(', ')}.` : '',
    '', `⚡ Intizom: ${who ? who + ', ' : ''}${FIN_DEADLINE}-sanagacha 100% — bu reja emas, majburiyat. Har kechiktirilgan kun oxirgi kunlarga og‘irlik qo‘shadi. Hozir boshlang.`];
  return lines.filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
}
async function p25Ai(p: P25, who = '') {
  const client = await aiClientGet();
  if (!client) return { text: p25Fallback(p, who), ai: false };
  try {
    const r: any = await client.beta.messages.create({
      model: AI_MODEL, max_tokens: 1500,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'low' },
      system: `Sen Registan LC o‘quv markazining qat’iy, lekin adolatli moliya nazoratchisisan. Maqsad: oyning ${FIN_DEADLINE}-sanasigacha barcha aktiv o‘quvchilardan 100% to‘lovni yig‘ish. Senga raqamlar JSON ko‘rinishida beriladi — faqat shularga tayan, raqam to‘qima.
Javob o‘zbek tilida (lotin), Telegram uchun oddiy matn: markdown, ** yoki # ishlatma. Tuzilishi:
📌 Xulosa — 2–3 gap: holatni yashirmasdan ayt, rejadan orqada bo‘lsa necha foiz va qancha so‘m ekanini ochiq ayt.
✅ Bugun qilinadigan ishlar — 3–5 ta aniq, raqamli qadam ("•" bilan): nechta qo‘ng‘iroq, qancha summa, kimlardan boshlash (eng katta to‘lanmaganlarni ism bilan), va’dalar.
⚡ Intizom — 1–2 gap: qat’iy, undovchi, javobgarlikni eslatadigan. Kerak bo‘lsa ism bilan murojaat qil.
Haqorat, kamsitish, ishdan bo‘shatish bilan qo‘rqitish yo‘q. Ota-onalar bilan hurmatli muloqotni tavsiya qil. Jami 1000 belgidan oshmasin.`,
      messages: [{ role: 'user', content: JSON.stringify({ kimga: who || 'rahbar', bugun: ymdNow(), muddat_sana: FIN_DEADLINE, qolgan_kunlar: p.daysLeft, qolgan_ish_kunlari: p.wd, holat: p.level, aktiv: p.active, toliq_tolagan: p.paid, tolagan_foiz: Math.round(p.paidPct * 10) / 10, tolamaganlar_soni: p.unpaid.length, yigilishi_kerak_25gacha: p.exp25, shu_oy_yigildi: p.month, qoldi: p.left, bugungi_reja: p.dailyNeed, bugun_yigildi: p.today, kutilgan_surat_foiz: p.pacePct, haqiqiy_foiz: Math.round(p.collPct * 10) / 10, orqada_foiz: Math.round(p.behind * 10) / 10, kuniga_yopish_kerak: p.closePerDay, muddati_kelgan_vadalar: p.promDue, eng_katta_tolamaganlar: p.unpaid.slice(0, 8).map(x => ({ ism: x.name, summa: x.need })) }) }]
    });
    const text = r.stop_reason === 'refusal' ? '' : (r.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim();
    return text ? { text, ai: true } : { text: p25Fallback(p, who), ai: false };
  } catch (e) { console.error('p25 ai', e); return { text: p25Fallback(p, who), ai: false }; }
}
async function p25Branch(chatId: number, branch?: string | null) {
  if (branch !== undefined) return branch;
  if (role() === 'finance') { const b = await myFinBranch(); return b && !b.startsWith('pending:') ? b : null; }
  return await viewBranch();
}
async function p25View(chatId: number, branch?: string | null) {
  await typing(chatId);
  const b = await p25Branch(chatId, branch);
  const brs = await finBranches();
  const p = await plan25Data(b);
  const rows: any[] = [[ib('🤖 AI xulosa va tavsiyalar', `p25:ai:${b || 'all'}`)], [ib('📞 Qo‘ng‘iroq ro‘yxati', `fin:calls:${b || 'all'}`), ib('🤝 Va’dalar', 'fin:prom')]];
  if (role() !== 'finance' && brs.length > 1) rows.push([ib(`${!b ? '• ' : ''}Hammasi`, 'p25:v:all'), ...brs.map(x => ib(`${b === x.id ? '• ' : ''}${brShort(x.name)}`, `p25:v:${x.id}`))]);
  await send(chatId, p25Text(p, b ? brShort(brs.find(x => x.id === b)?.name || '') : ''), { reply_markup: { inline_keyboard: rows } });
}
async function p25Callback(chatId: number, data: string) {
  const [, k, br] = data.split(':');
  const b = br === undefined ? undefined : br === 'all' ? null : br;
  if (role() === 'finance' && b !== undefined) return k === 'ai' ? p25AiSend(chatId, undefined) : p25View(chatId, undefined);
  if (k === 'ai') return p25AiSend(chatId, b);
  return p25View(chatId, b);
}
async function p25AiSend(chatId: number, branch?: string | null) {
  await typing(chatId);
  const b = await p25Branch(chatId, branch);
  const p = await plan25Data(b);
  const who = role() === 'finance' ? String(me()?.full_name || '').split(' ')[0] : '';
  const r = await p25Ai(p, who);
  await send(chatId, `🤖 <b>AI nazoratchi · ${FIN_DEADLINE}-sana rejasi</b>\n${P25_LEVEL[p.level]}\n\n${esc(r.text)}`, { reply_markup: { inline_keyboard: [[ib('🎯 Reja raqamlari', `p25:v:${b || 'all'}`), ib('📞 Ro‘yxat', `fin:calls:${b || 'all'}`)]] } });
}
// Kuniga 2 marta (aiHours): moliyachiga o'z filiali, toplarga umumiy — AI xulosa
async function p25AiTick(force = false) {
  const cfg = await dtCfg();
  if (!force && (!cfg.enabled || isSundayNow())) return { skipped: true };
  const h = localHour();
  const slot = [...cfg.aiHours].sort((a, b) => b - a).find(x => h >= x && h < x + 2);
  if (slot == null && !force) return { skipped: 'hours' };
  const key = `${ymdNow()}:${slot}`;
  if (!force) { if ((await getSetting<string>('p25AiLast', '')) === key) return { skipped: 'done' }; await admin.from('crm_settings').upsert({ key: 'p25AiLast', value: key }); }
  let sent = 0;
  for (const u of await dtUsers(['finance'])) {
    const p = await plan25Data(finBOf(u)).catch(() => null);
    if (!p || (p.day > FIN_DEADLINE && !p.unpaid.length)) continue;
    const r = await p25Ai(p, String(u.full_name || '').split(' ')[0]);
    await send(u.tg_id, `🤖 <b>AI nazoratchi · ${FIN_DEADLINE}-sana rejasi</b>\n${P25_LEVEL[p.level]}\n\n${esc(r.text)}`, { reply_markup: { inline_keyboard: [[ib('🎯 Reja', 'p25:v'), ib('📞 Ro‘yxat', 'fin:calls:my')]] } }).catch(() => {});
    sent++;
  }
  const pa = await plan25Data(null).catch(() => null);
  if (pa && !(pa.day > FIN_DEADLINE && !pa.unpaid.length)) {
    const r = await p25Ai(pa, '');
    for (const id of await topIds()) { await send(id, `🤖 <b>AI nazoratchi · rahbar uchun</b>\n${P25_LEVEL[pa.level]}\n\n${esc(r.text)}`, { reply_markup: { inline_keyboard: [[ib('🎯 Reja raqamlari', 'p25:v:all'), ib('📋 Xodimlar vazifalari', 'dt:boss')]] } }).catch(() => {}); sent++; }
  }
  return { sent, slot };
}

// ---------------- ✅ Kunlik vazifalar ----------------
async function attStatus(b: string | null) {
  const ymd = ymdNow(), d0 = dayStart(Date.now());
  const r = await eduByBranch('absences', { fromDate: `${ymd}T00:00:00.000Z`, toDate: `${ymd}T23:59:59.999Z` }, b);
  if (!r?.ok) return null;
  const seen = new Set<string>();
  const rows = (r.rows || []).filter((x: any) => !x.lessonDate || String(x.lessonDate).slice(0, 10) === ymd).filter((x: any) => { if (seen.has(x.studentId)) return false; seen.add(x.studentId); return true; });
  if (!rows.length) return { n: 0, done: 0 };
  const cm = await edu('commentsFor', { studentIds: rows.map((x: any) => x.studentId) });
  if (!cm?.ok && !cm?.comments) return null;
  const comments = cm.comments || {};
  return { n: rows.length, done: rows.filter((x: any) => (comments[x.studentId] || []).some((c: any) => new Date(c.at).getTime() >= d0)).length };
}
async function dtGenerate() {
  const cfg = await dtCfg();
  const users = await dtUsers();
  let n = 0;
  for (const u of users) {
    try {
      if (u.role === 'finance') {
        const b = finBOf(u);
        const { items } = await finCallList(b);
        const list = items.filter((x: any) => !x.called);
        const tgt = Math.min(list.length, cfg.callsTarget);
        if (tgt) { await dtEnsure(u, 'calls', `📞 Ro‘yxatdan kamida ${tgt} ta oilaga qo‘ng‘iroq qilib, natijani belgilash`, tgt); n++; }
        const prom = list.filter((x: any) => x.pri === 1);
        if (prom.length) { await dtEnsure(u, 'prom', `🤝 Muddati kelgan ${prom.length} ta to‘lov va’dasini tekshirish`, prom.length, { meta: { ids: prom.map((x: any) => x.id) } }); n++; }
        if (localDay() <= FIN_DEADLINE) {
          const p = await plan25Data(b);
          if (p.dailyNeed > 0) { await dtEnsure(u, 'plan25', `💵 Bugungi yig‘im rejasi (${FIN_DEADLINE}-sanagacha ${sum(p.left)} qoldi)`, p.dailyNeed); n++; }
        }
      } else if (u.role === 'service') {
        // Filiali yo'q servis menejer — o'ziga biriktirilgan o'quvchilar bo'yicha (Edutizim managerId); filiali bor — filial bo'yicha
        const own = !finBOf(u);
        await dtEnsure(u, 'att', own ? '📅 Sizga biriktirilgan, bugun kelmagan har bir o‘quvchiga qo‘ng‘iroq qilib, Edutizim’da izoh yozish' : '📅 Bugun kelmagan har bir o‘quvchiga qo‘ng‘iroq qilib, Edutizim’da izoh yozish', 0); n++;
        if (own) {
          const s = await mgrSnapshotCached();
          const m = s.ok ? s.mgrs.find(x => x.tg === Number(u.tg_id)) : null;
          if (m?.rn) { await dtEnsure(u, 'risk', `⚠️ Notcoming xavfidagi ${m.rn} ta o‘quvchiga qo‘ng‘iroq qilib, izoh yozish`, m.rn); n++; }
        }
      } else if (u.role === 'teacher') {
        const { data: tk } = await admin.from('crm_edu_tasks').select('id,items,deadline').eq('teacher_tg', u.tg_id).in('status', ['open', 'overdue']);
        const due = (tk || []).filter((t: any) => new Date(t.deadline).getTime() <= dayStart(Date.now()) + DAY);
        const tot = due.reduce((a: number, t: any) => a + (t.items || []).length, 0);
        if (tot) { await dtEnsure(u, 'arch', `📋 Muddati kelgan topshiriq: ${due.length} ta (${tot} ta o‘quvchi bilan ishlash)`, tot, { meta: { ids: due.map((t: any) => t.id) } }); n++; }
      }
    } catch (e) { console.error('dt gen', u.tg_id, e); }
  }
  await dtRefresh().catch(e => console.error('dt refresh', e));
  // Ertalab har xodimga o'z ro'yxati
  let sent = 0;
  for (const u of users) {
    const tasks = await dtToday(u.tg_id);
    if (!tasks.length) continue;
    await send(u.tg_id, `☀️ <b>Bugungi majburiy vazifalar</b>\n\n${tasks.map(t => `${dtIcon(t)} ${esc(t.title)}${dtProg(t) ? ` — <b>${dtProg(t)}</b>` : ''}`).join('\n')}\n\n⏰ ${hh(cfg.end)} gacha bajarilishi shart. Bajarilmaguncha boshqa bo‘limlar yopiq turadi; kech soatda rahbarga hisobot boradi${u.role === 'finance' && cfg.penalty ? `, KPI dan −${sum(cfg.penalty)}` : ''}.`, { reply_markup: { inline_keyboard: [[ib('✅ Vazifalarni ochish', 'dt:my')]] } }).catch(() => {});
    sent++;
  }
  return { created: n, sent };
}
async function dtRefresh(onlyTg?: number | string) {
  const tasks = (await dtToday(onlyTg)).filter(t => t.auto && (t.status === 'open' || t.status === 'done'));
  if (!tasks.length) return { n: 0 };
  const { data: calls } = await admin.from('crm_fin_calls').select('student_id,by_tg').eq('day', ymdNow());
  const attC = new Map<string, any>(), collC = new Map<string, number | null>();
  const d0 = dayStart(Date.now());
  // Filialsiz att/risk — menejerning o'z o'quvchilari (snapshot, 3 daqiqalik kesh)
  const own = tasks.filter(t => MGR_SELF.includes(t.kind) && !t.branch_id);
  const snap = own.length ? await mgrSnapshotCached() : null;
  const emp = new Set<string>();
  if (own.length) {
    const { data: eu } = await admin.from('crm_edu_bot_users').select('tg_id,employee_id').in('tg_id', [...new Set(own.map(t => Number(t.tg_id)))]);
    for (const x of eu || []) if (x.employee_id) emp.add(String(x.tg_id));
  }
  for (const t of tasks) {
    let prog = Number(t.progress) || 0, target = Number(t.target) || 0;
    if (t.kind === 'calls') prog = new Set((calls || []).filter((c: any) => String(c.by_tg) === String(t.tg_id)).map((c: any) => c.student_id)).size;
    else if (t.kind === 'prom') { const ids = new Set(t.meta?.ids || []); prog = new Set((calls || []).filter((c: any) => ids.has(c.student_id)).map((c: any) => c.student_id)).size; }
    else if (t.kind === 'plan25') {
      const k = t.branch_id || '';
      if (!collC.has(k)) collC.set(k, await (t.branch_id ? collectedFor(t.branch_id, d0, Date.now()) : collectedAll(d0, Date.now())).catch(() => null));
      const v = collC.get(k);
      if (v != null) prog = v;
    } else if (MGR_SELF.includes(t.kind) && !t.branch_id) {
      if (!snap?.ok) continue; // Edutizim javob bermadi — eski qiymat qoladi
      const m = snap.mgrs.find(x => x.tg === Number(t.tg_id));
      if (t.kind === 'risk') { target = m?.rn || 0; prog = m?.rdone || 0; }
      else if (m) { target = m.n; prog = m.done; }
      else if (emp.has(String(t.tg_id))) { target = 0; prog = 0; } // biriktirilgan kelmagan yo'q
      else { target = snap.n; prog = snap.done; } // Edutizim xodimiga bog'lanmagan — markaz bo'yicha
    } else if (t.kind === 'att') {
      const k = t.branch_id || '';
      if (!attC.has(k)) attC.set(k, await attStatus(t.branch_id || null).catch(() => null));
      const a = attC.get(k);
      if (a) { target = a.n; prog = a.done; }
    } else if (t.kind === 'arch') {
      const { data: tk } = await admin.from('crm_edu_tasks').select('id,items').in('id', (t.meta?.ids || []).length ? t.meta.ids : [0]);
      const all = (tk || []).flatMap((x: any) => x.items || []);
      target = all.length; prog = all.filter((x: any) => x.doneAt).length;
    }
    const status = prog >= target ? 'done' : 'open';
    if (prog !== Number(t.progress) || target !== Number(t.target) || status !== t.status) {
      const done_at = status === 'done' ? (t.done_at || new Date().toISOString()) : null;
      await admin.from('crm_daily_tasks').update({ progress: prog, target, status, done_at, updated_at: new Date().toISOString() }).eq('id', t.id);
      Object.assign(t, { progress: prog, target, status, done_at });
    }
  }
  return { n: tasks.length };
}
function dtWorkRows(tasks: any[], u: any) {
  const open = tasks.filter(t => t.status === 'open');
  const kinds = new Set(open.map(t => t.kind));
  const b = finBOf(u);
  const rows: any[] = [];
  if (kinds.has('calls') || kinds.has('prom')) rows.push([ib('📞 Qo‘ng‘iroq ro‘yxati', `fin:calls:${b || 'all'}`), ib('🤖 AI yordamchi', `fa:go2:${b || 'all'}`)]);
  if (kinds.has('prom')) rows.push([ib('🤝 Va’dalar', 'fin:prom')]);
  if (kinds.has('plan25')) rows.push([ib('🎯 25-sana rejasi', 'p25:v'), ib('🤖 AI tavsiya', 'p25:ai')]);
  if (kinds.has('att')) rows.push([ib('📅 Bugungi davomat', 'att:today')]);
  if (kinds.has('risk')) rows.push([ib('⚠️ Xavf ostidagilar', 'go:xavf')]);
  if (kinds.has('arch')) rows.push([ib('📋 Topshiriqlarim', 'dt:arch')]);
  open.filter(t => !t.auto).forEach(t => rows.push([ib(`✅ Bajardim: ${String(t.title).slice(0, 28)}`, `dt:dn:${t.id}`)]));
  rows.push([ib('🔄 Yangilash', 'dt:my')]);
  return rows;
}
async function dtPanel(chatId: number, blocked = false) {
  await dtRefresh(chatId).catch(e => console.error('dt refresh', e));
  const tasks = await dtToday(chatId);
  const cfg = await dtCfg();
  if (!tasks.length) return void send(chatId, '✅ Bugun uchun majburiy vazifa yo‘q.', { reply_markup: menu() });
  const open = tasks.filter(t => t.status === 'open');
  const lines = tasks.map(t => `${dtIcon(t)} ${esc(t.title)}${dtProg(t) ? ` — <b>${dtProg(t)}</b>` : ''}${t.status === 'missed' && Number(t.penalty) ? ` · −${sum(t.penalty)}` : ''}${t.report ? `\n   <i>${esc(String(t.report).slice(0, 80))}</i>` : ''}`);
  const head = blocked ? '⛔ <b>Avval bugungi vazifani bajaring!</b>\nVazifa tugamaguncha boshqa bo‘limlar yopiq — faqat vazifaga kerakli tugmalar ishlaydi 👇\n\n' : '';
  const tail = open.length
    ? `\n\n⏳ Qoldi: <b>${open.length}</b> ta · ⏰ ${hh(cfg.end)} gacha bajarilmasa: rahbarga hisobot${role() === 'finance' && cfg.penalty ? ` + KPI dan −${sum(cfg.penalty)}` : ''}.`
    : '\n\n🎉 Hammasi bajarildi! Menyu ochiq. Barakalla!';
  await send(chatId, `${head}📋 <b>Bugungi majburiy vazifalar · ${dmyY(ymdNow())}</b>\n\n${lines.join('\n')}${tail}`, { reply_markup: { inline_keyboard: dtWorkRows(tasks, me()) } });
}
// Menyu bloki: ochiq vazifa bor ekan, faqat ishga kerakli tugmalar
const DT_WORK_TEXT: Record<string, string[]> = {
  finance: [B_FCALL, B_FPROM, B_FIND, B_DEBT, B_FKPI, B_FDAY, B_P25, '/qongiroqlar', '/vadalar', '/qidir', '/qarz', '/kpi', '/moliya', '/reja'],
  service: [B_ATT, B_RISK, B_FIND, B_FCALL, B_FPROM, '/davomat', '/xavf', '/qidir', '/qongiroqlar', '/vadalar'],
  teacher: [B_MYTASK, B_MYDEBT, '/vazifalarim', '/qarzim'],
  senior: [B_ATT, B_RISK, '/davomat', '/xavf'], media: []
};
const DT_WORK_CB: Record<string, string[]> = {
  finance: ['fin', 'fa', 'fp', 'fc', 'dbt', 'ch', 'fn', 'fnw', 'p25', 'vb'],
  service: ['att', 'ac', 'rc', 'ph', 'fa', 'fin', 'fp', 'fc', 'dbt', 'ch', 'fn', 'fnw', 'vb'],
  teacher: ['tk', 'ti'], senior: ['att', 'ac', 'rc', 'vb'], media: []
};
async function dtGate(chatId: number, kind: 'text' | 'cb', v: string): Promise<boolean> {
  const r = role();
  if (!DT_ROLES.includes(r) || me()?.director || !v) return false;
  if (kind === 'text') {
    if ([B_DMY, B_CANCEL, '/cancel', '/id', '/start', '/menu', '/vazifa', B_GRAD, B_LVUP, B_GRADS, B_VOUCH, B_DJ, B_ENG, B_ENGT, '/bitiruvchi', '/daraja', '/bitiruvchilar', '/vaucher', '/djadval', '/english'].includes(v)) return false;
    const isMenu = !!ACCESS[v] || !!SEC_BY_LABEL[v] || v.startsWith('/') || v === B_HOME || Object.values(GO).includes(v);
    if (!isMenu || DT_WORK_TEXT[r]?.includes(v)) return false;
  } else {
    const p = v.split(':')[0];
    if (['dt', 'x', 'flg', 'brq', 'wp', 'gr', 'lu', 'bv', 'dj', 'eng'].includes(p)) return false;
    if (p === 'go') return dtGate(chatId, 'text', GO[v.slice(3)] || '');
    if (DT_WORK_CB[r]?.includes(p)) return false;
  }
  const cfg = await dtCfg();
  const h = localHour();
  if (!cfg.enabled || !cfg.gate || isSundayNow() || h < cfg.start || h >= cfg.end) return false;
  const openNow = async () => { const { data } = await admin.from('crm_daily_tasks').select('id').eq('day', ymdNow()).eq('tg_id', chatId).eq('status', 'open').limit(1); return !!data?.length; };
  if (!(await openNow())) return false;
  await dtRefresh(chatId).catch(() => {});
  if (!(await openNow())) return false;
  await dtPanel(chatId, true);
  return true;
}
// Har soatda: ochiq vazifasi borlarga eslatma
async function dtRemind() {
  const cfg = await dtCfg();
  await dtRefresh();
  const open = (await dtToday()).filter(t => t.status === 'open');
  const by = new Map<string, any[]>();
  open.forEach(t => by.set(String(t.tg_id), [...(by.get(String(t.tg_id)) || []), t]));
  const h = localHour(), leftH = cfg.end - h;
  let sent = 0;
  for (const [tg, list] of by) {
    const all = await dtToday(tg);
    const fin = list[0].role === 'finance';
    const urgent = leftH <= 2 ? `🚨 <b>${hh(cfg.end)} gacha ${leftH < 1 ? `${Math.max(1, Math.round(leftH * 60))} daqiqa` : `${Math.floor(leftH)} soat`} qoldi!</b>` : `⏰ Soat ${hh(Math.floor(h))} · bajarilmagan vazifa bor`;
    await send(tg, `${urgent}\n\n${list.map(t => `⏳ ${esc(t.title)}${dtProg(t) ? ` — <b>${dtProg(t)}</b>` : ''}`).join('\n')}\n\n✅ Bajarildi: ${all.length - list.length}/${all.length}\nBajarilmasa: rahbarga hisobot${fin && cfg.penalty ? ` + KPI dan −${sum(cfg.penalty)}` : ''}. Hozir boshlang 👇`, { reply_markup: { inline_keyboard: dtWorkRows(all, { branch_id: list[0].branch_id }) } }).catch(() => {});
    sent++;
  }
  return { sent };
}
async function dtStreak(tg: string | number, day: string) {
  const { data } = await admin.from('crm_daily_tasks').select('day,status').eq('tg_id', tg).eq('status', 'missed').order('day', { ascending: false }).limit(60);
  const days = new Set((data || []).map((x: any) => String(x.day).slice(0, 10)));
  let n = 0;
  for (let d = new Date(day + 'T00:00:00Z').getTime(); n < 30; d -= DAY) {
    const ds = new Date(d).toISOString().slice(0, 10);
    if (new Date(d).getUTCDay() === 0) continue;
    if (!days.has(ds)) break;
    n++;
  }
  return n;
}
// Kech soat: ochiqlar → bajarilmadi, jarima (moliyachi, kuniga bitta), rahbarga hisobot
async function dtClose() {
  const cfg = await dtCfg();
  const day = ymdNow();
  await dtRefresh();
  const tasks = await dtToday();
  if (!tasks.length) return { users: 0 };
  const by = new Map<string, any[]>();
  tasks.forEach(t => by.set(String(t.tg_id), [...(by.get(String(t.tg_id)) || []), t]));
  const lines: string[] = [], exRows: any[] = [];
  let missedUsers = 0;
  for (const [tg, list] of by) {
    const open = list.filter(t => t.status === 'open');
    let pen = 0;
    for (const [i, t] of open.entries()) {
      const p = i === 0 && t.role === 'finance' ? cfg.penalty : 0;
      pen += p;
      await admin.from('crm_daily_tasks').update({ status: 'missed', penalty: p, updated_at: new Date().toISOString() }).eq('id', t.id);
      Object.assign(t, { status: 'missed', penalty: p });
    }
    const name = esc(list[0].user_name || tg);
    const done = list.filter(t => t.status === 'done').length;
    if (open.length) {
      missedUsers++;
      const streak = await dtStreak(tg, day);
      lines.push(`❌ <b>${name}</b> (${ROLE_NAME[list[0].role] || ''}) — ${done}/${list.length}${pen ? ` · −${sum(pen)}` : ''}${streak >= 2 ? ` · ⚠️ <b>ketma-ket ${streak} kun!</b>` : ''}\n${open.map(t => `   ⏳ ${esc(t.title)}${dtProg(t) ? ` — ${dtProg(t)}` : ''}`).join('\n')}`);
      exRows.push([ib(`🟢 Kechirish: ${String(list[0].user_name || tg).slice(0, 24)}`, `dt:ex:${tg}:${day}`)]);
      await send(tg, `❌ <b>Bugungi vazifa bajarilmadi</b>\n\n${open.map(t => `• ${esc(t.title)}${dtProg(t) ? ` — ${dtProg(t)}` : ''}`).join('\n')}\n\nRahbarga hisobot yuborildi${pen ? `, KPI dan −${sum(pen)} ayirildi` : ''}.${streak >= 2 ? `\n⚠️ Bu ketma-ket <b>${streak}</b>-kun.` : ''}\nErtaga ertalab yangi vazifalar keladi — ularni vaqtida bajaring.`).catch(() => {});
    } else lines.push(`✅ <b>${name}</b> — ${done}/${list.length} hammasi bajarildi`);
  }
  await notifyTops(`📋 <b>Kunlik vazifalar hisoboti · ${dmyY(day)}</b>\n\n${lines.join('\n')}\n\n${missedUsers ? `❌ Bajarmaganlar: <b>${missedUsers}</b> ta xodim` : '🎉 Hamma bajardi!'}`, { reply_markup: { inline_keyboard: [...exRows.slice(0, 10), [ib('📋 Batafsil', 'dt:boss')]] } }).catch(() => {});
  return { users: by.size, missed: missedUsers };
}
async function dtTick(force: string | boolean = false) {
  const cfg = await dtCfg();
  const forced = typeof force === 'string' && force.startsWith('dt');
  if (!cfg.enabled && !forced) return { skipped: 'off' };
  if (isSundayNow() && !forced) return { skipped: 'sunday' };
  const h = localHour(), today = ymdNow(), out: Record<string, unknown> = {};
  const once = async (key: string, cond: boolean) => { if (force === key) return true; if (!cond) return false; if ((await getSetting<string>(key, '')) === today) return false; await admin.from('crm_settings').upsert({ key, value: today }); return true; };
  if (await once('dtGenDay', h >= cfg.start - 0.5 && h < cfg.end)) out.gen = await dtGenerate();
  const hk = `${today}:${Math.floor(h)}`;
  if (force === 'dtRemind' || (h >= cfg.start + 1 && h < cfg.end && (await getSetting<string>('dtRemindHour', '')) !== hk)) {
    await admin.from('crm_settings').upsert({ key: 'dtRemindHour', value: hk });
    out.remind = await dtRemind();
  }
  if (await once('dtCloseDay', h >= cfg.end)) out.close = await dtClose();
  out.ai = await p25AiTick(force === 'dtAi').catch(e => ({ error: String(e) }));
  return out;
}
// Oy davomida moliyachiga yozilgan jarimalar (KPI dan ayiriladi)
async function dtPenalty(mk = monthKeyOf(), branch?: string | null) {
  let q = admin.from('crm_daily_tasks').select('day,penalty,branch_id,tg_id').eq('role', 'finance').eq('status', 'missed').gte('day', `${mk}-01`).lte('day', `${mk}-31`);
  if (branch) q = q.eq('branch_id', branch);
  const { data } = await q;
  const rows = (data || []).filter((x: any) => String(x.day).startsWith(mk) && Number(x.penalty) > 0);
  return { sum: rows.reduce((a: number, x: any) => a + Number(x.penalty), 0), days: new Set(rows.map((x: any) => `${x.tg_id}:${x.day}`)).size };
}
// 👑 Rahbar paneli
async function dtBoss(chatId: number) {
  await typing(chatId);
  await dtRefresh().catch(() => {});
  const tasks = await dtToday();
  const cfg = await dtCfg();
  const by = new Map<string, any[]>();
  tasks.forEach(t => by.set(String(t.tg_id), [...(by.get(String(t.tg_id)) || []), t]));
  const blocks = [...by.values()].map(list => {
    const d = list.filter(t => t.status === 'done' || t.status === 'excused').length;
    return `${d === list.length ? '✅' : '⏳'} <b>${esc(list[0].user_name || list[0].tg_id)}</b> (${ROLE_NAME[list[0].role] || ''}) — ${d}/${list.length}\n${list.map(t => `   ${dtIcon(t)} ${esc(t.title)}${dtProg(t) ? ` — ${dtProg(t)}` : ''}`).join('\n')}`;
  });
  const rows: any[] = [[ib('➕ Vazifa qo‘shish', 'dt:add'), ib('🔄 Yangilash', 'dt:boss')], [ib('🗂 Bajarilmaganlar (7 kun)', 'dt:hist'), ib('🎯 25-sana rejasi', 'p25:v:all')]];
  if (role() === 'top') rows.push([ib('⚙️ Sozlamalar', 'dt:cfg'), ib('▶️ Hozir yaratish', 'dt:run')]);
  await sendLong(chatId, `📋 <b>Xodimlar kunlik vazifalari · ${dmyY(ymdNow())}</b>\n${cfg.enabled ? `🟢 Tizim yoqiq · ${hh(cfg.start)}–${hh(cfg.end)} · menyu bloki: ${cfg.gate ? 'yoqiq' : 'o‘chiq'} · jarima: ${sum(cfg.penalty)}` : '🔴 Tizim o‘chiq'}\n\n${blocks.join('\n\n') || 'Bugun hali vazifa yo‘q (ertalab avtomatik yaratiladi yoki ➕ qo‘shing).'}`, { reply_markup: { inline_keyboard: rows } });
}
function dtCfgText(c: DtCfg) {
  return `⚙️ <b>Kunlik vazifalar sozlamalari</b>\n\n• Tizim: ${c.enabled ? '🟢 yoqiq' : '🔴 o‘chiq'}\n• Menyu bloki: ${c.gate ? '🟢 yoqiq' : '🔴 o‘chiq'}\n• Ish vaqti: ${hh(c.start)}–${hh(c.end)} (ertalab ${hh(c.start - 0.5)} da yaratiladi, ${hh(c.end)} da yakun)\n• Moliyachiga kunlik qo‘ng‘iroq: kamida ${c.callsTarget} ta\n• Bajarilmagan kun uchun KPI jarimasi: ${sum(c.penalty)}\n• AI xulosa soatlari: ${c.aiHours.map(hh).join(', ')}\n\nO‘zgartirish: “✏️ O‘zgartirish” → masalan <code>jarima 50000</code>, <code>qongiroq 40</code>, <code>soat 9-19</code>, <code>ai 12,17</code>`;
}
async function dtCallback(chatId: number, data: string, s: Session, from: any) {
  const [, k, a, b] = data.split(':');
  const r = role(), mgr = r === 'top' || r === 'senior';
  if (k === 'my') return dtPanel(chatId);
  if (k === 'arch') return myTasks(chatId);
  if (k === 'dn') {
    const { data: t } = await admin.from('crm_daily_tasks').select('*').eq('id', Number(a)).maybeSingle();
    if (!t || String(t.tg_id) !== String(chatId) || t.status !== 'open') return void send(chatId, 'ℹ️ Bu vazifa ochiq emas.');
    await setSession(chatId, 'dt_rep', { id: t.id });
    return void send(chatId, `✍️ <b>${esc(t.title)}</b>\n\nNima qilinganini qisqa yozing (hisobot rahbarga${t.meta?.src === 'group' ? ' va menejerlar guruhiga' : ''} boradi):`, { reply_markup: CANCEL_KB });
  }
  if (!mgr) return void send(chatId, '⛔ Ruxsat yo‘q.');
  if (k === 'boss') return dtBoss(chatId);
  if (k === 'add') {
    const users = (await dtUsers()).filter((u: any) => String(u.tg_id) !== String(chatId));
    if (!users.length) return void send(chatId, 'Botga ulangan xodim yo‘q.');
    return void send(chatId, '➕ <b>Majburiy vazifa</b> — kimga?', { reply_markup: { inline_keyboard: users.slice(0, 40).map((u: any) => [ib(`${(ROLE_NAME[u.role] || '').split(' ')[0]} ${String(u.full_name || u.tg_id).slice(0, 30)}`, `dt:au:${u.tg_id}`)]) } });
  }
  if (k === 'au') {
    const { data: u } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,role').eq('tg_id', Number(a)).maybeSingle();
    if (!u) return void send(chatId, 'Xodim topilmadi.');
    await setSession(chatId, 'dt_text', { tg: u.tg_id, name: u.full_name, role: u.role });
    return void send(chatId, `✍️ <b>${esc(u.full_name)}</b> uchun vazifa matnini yozing (bir xabar — bitta vazifa):`, { reply_markup: CANCEL_KB });
  }
  if (k === 'hist') {
    const since = new Date(Date.now() + TZ - 7 * DAY).toISOString().slice(0, 10);
    const { data } = await admin.from('crm_daily_tasks').select('*').eq('status', 'missed').gte('day', since).order('day', { ascending: false }).limit(60);
    const rows = (data || []).filter((x: any) => String(x.day) >= since);
    if (!rows.length) return void send(chatId, '✅ Oxirgi 7 kunda bajarilmagan vazifa yo‘q.');
    const keys = [...new Set(rows.map((x: any) => `${x.tg_id}:${String(x.day).slice(0, 10)}`))];
    return void sendLong(chatId, `🗂 <b>Bajarilmagan vazifalar (7 kun)</b>\n\n${rows.map((x: any) => `❌ ${dmyY(x.day)} · <b>${esc(x.user_name)}</b> — ${esc(x.title)}${Number(x.penalty) ? ` · −${sum(x.penalty)}` : ''}`).join('\n')}`, { reply_markup: { inline_keyboard: r === 'top' ? keys.slice(0, 12).map(key => { const [tg, d] = key.split(':'); const nm = rows.find((x: any) => String(x.tg_id) === tg)?.user_name || tg; return [ib(`🟢 Kechirish: ${String(nm).slice(0, 18)} · ${dmyY(d)}`, `dt:ex:${tg}:${d}`)]; }) : [] } });
  }
  if (r !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
  if (k === 'ex') {
    const { data } = await admin.from('crm_daily_tasks').select('id,title,user_name').eq('tg_id', Number(a)).eq('day', b).eq('status', 'missed');
    if (!data?.length) return void send(chatId, 'ℹ️ Kechiriladigan vazifa yo‘q.');
    for (const t of data) await admin.from('crm_daily_tasks').update({ status: 'excused', penalty: 0, updated_at: new Date().toISOString() }).eq('id', t.id);
    await send(Number(a), `🟢 Rahbar ${dmyY(b)} dagi bajarilmagan vazifangizni kechirdi — jarima bekor qilindi. Endi bunday bo‘lmasin!`).catch(() => {});
    return void send(chatId, `🟢 ${esc(data[0].user_name)} · ${dmyY(b)}: ${data.length} ta vazifa kechirildi, jarima bekor.`);
  }
  if (k === 'cfg') return void send(chatId, dtCfgText(await dtCfg()), { reply_markup: { inline_keyboard: [[ib('🔁 Tizim yoq/o‘chir', 'dt:tg'), ib('🔁 Menyu bloki', 'dt:tb')], [ib('✏️ O‘zgartirish', 'dt:ed')]] } });
  if (k === 'tg' || k === 'tb') {
    const c = await dtCfg();
    const v = k === 'tg' ? { ...c, enabled: !c.enabled } : { ...c, gate: !c.gate };
    await admin.from('crm_settings').upsert({ key: 'dailyTasks', value: v });
    return void send(chatId, dtCfgText(v), { reply_markup: { inline_keyboard: [[ib('🔁 Tizim yoq/o‘chir', 'dt:tg'), ib('🔁 Menyu bloki', 'dt:tb')], [ib('✏️ O‘zgartirish', 'dt:ed')]] } });
  }
  if (k === 'ed') { await setSession(chatId, 'dt_cfg', {}); return void send(chatId, 'Yozing: <code>jarima 50000</code>, <code>qongiroq 40</code>, <code>soat 9-19</code>, <code>ai 12,17</code> (bir nechtasini bitta xabarda ham yozish mumkin):', { reply_markup: CANCEL_KB }); }
  if (k === 'run') { await typing(chatId); const g = await dtGenerate(); await send(chatId, `▶️ Yaratildi: ${g.created} ta avto vazifa · ${g.sent} ta xodimga yuborildi.`); return dtBoss(chatId); }
}
// ✅ Qo'lda berilgan vazifani yopish (bot va Mini App uchun bitta): hisobot + rahbar(lar)ga xabar + menejerlar guruhi
async function dtDone(task: any, report: string, chatId: number) {
  const t = report.trim();
  // Faqat hali ochiq bo'lsa yopiladi (ikki marta bosilsa — xabar ikki marta ketmaydi)
  const { data: upd } = await admin.from('crm_daily_tasks').update({ status: 'done', report: t.slice(0, 1000), done_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', task.id).eq('status', 'open').select('id');
  if (!upd?.length) return false;
  await notifyTops(`✅ <b>${esc(task.user_name)}</b> vazifani bajardi\n📌 ${esc(task.title)}\n📝 ${esc(t.slice(0, 500))}`, {}, chatId).catch(() => {});
  if (task.created_by && !(await topIds()).includes(String(task.created_by))) await send(task.created_by, `✅ <b>${esc(task.user_name)}</b> vazifani bajardi\n📌 ${esc(task.title)}\n📝 ${esc(t.slice(0, 500))}`).catch(() => {});
  await mgrTaskDonePost(task, t).catch(e => console.error('mgr done post', e));
  return true;
}
async function dtStep(chatId: number, s: Session, text: string, from: any): Promise<boolean> {
  const t = text.trim();
  if (s.step === 'dt_rep') {
    if (t.length < 5) { await send(chatId, 'Hisobot juda qisqa — nima qilinganini aniq yozing (kamida 5 belgi).'); return true; }
    const { data: task } = await admin.from('crm_daily_tasks').select('*').eq('id', s.data.id).maybeSingle();
    await setSession(chatId, null);
    if (!task || task.status !== 'open') { await send(chatId, 'ℹ️ Vazifa allaqachon yopilgan.', { reply_markup: menu() }); return true; }
    await dtDone(task, t, chatId);
    await send(chatId, '✅ Qabul qilindi, rahbarga yuborildi.', { reply_markup: menu() });
    await dtPanel(chatId);
    return true;
  }
  if (s.step === 'dt_text') {
    if (t.length < 3) { await send(chatId, 'Vazifa matnini yozing.'); return true; }
    const r = await dtAddManual({ tg_id: s.data.tg, full_name: s.data.name, role: s.data.role }, t, from?.id || chatId, String(me()?.full_name || from?.first_name || 'Rahbar'));
    await setSession(chatId, null);
    await send(chatId, r.ok ? `✅ Vazifa yuborildi: <b>${esc(s.data.name)}</b> · ${r.when}.${r.dm ? '' : '\nℹ️ Xodim botni ochmagan — shaxsiy xabar bormadi, vazifa uning ro‘yxatida turibdi.'}` : '⚠️ Vazifa saqlanmadi — qaytadan urinib ko‘ring.', { reply_markup: menu() });
    return true;
  }
  if (s.step === 'dt_cfg') {
    const c = await dtCfg();
    const low = t.toLowerCase();
    const pen = /jarima\D*([\d\s]+)/.exec(low), cl = /qo.?ng.?iroq\D*(\d+)/.exec(low), sh = /soat\D*(\d{1,2})\s*[-–]\s*(\d{1,2})/.exec(low), ai = /ai\D*([\d,\s]+)/.exec(low);
    if (!pen && !cl && !sh && !ai) { await send(chatId, 'Tushunmadim. Masalan: <code>jarima 50000</code> yoki <code>soat 9-19</code>'); return true; }
    if (pen) c.penalty = Math.max(0, Number(pen[1].replace(/\s/g, '')) || 0);
    if (cl) c.callsTarget = Math.max(1, Number(cl[1]));
    if (sh) { const a1 = Number(sh[1]), b1 = Number(sh[2]); if (a1 < b1 && b1 <= 23) { c.start = a1; c.end = b1; } }
    if (ai) { const hs = ai[1].split(/[,\s]+/).map(Number).filter(x => x >= 6 && x <= 22); if (hs.length) c.aiHours = hs; }
    await admin.from('crm_settings').upsert({ key: 'dailyTasks', value: c });
    await setSession(chatId, null);
    await send(chatId, dtCfgText(c), { reply_markup: menu() });
    return true;
  }
  return false;
}

// ---------------- 🤖 Avto-qo'ng'iroq (robot): ro'yxat → qoralama → sinov → tasdiq → qo'ng'iroqlar ----------------
const AC_TPL: Record<string, string> = {
  debt: 'Assalomu alaykum. Bu Registan o‘quv markazi. {ism} bo‘yicha {qarz} to‘lov qilinishi kerak. Iltimos, to‘lovni {sana} gacha amalga oshiring.',
  absence: 'Assalomu alaykum. Bu Registan o‘quv markazi. Farzandingiz {ism} bugun {guruh} darsiga kelmadi.',
  lead: 'Assalomu alaykum. Bu Registan o‘quv markazi. {ism} uchun bepul sinov darsiga taklif qilamiz. Kuchli ustozlar va qulay vaqt.'
};
const AC_KIND: Record<string, string> = { debt: '💸 Qarzdorlar', absence: '🚫 Bugun kelmaganlar', lead: '☎️ “Kelmaydi” lidlar' };
const AC_ST: Record<string, string> = { draft: '📝 qoralama', running: '▶️ ketmoqda', paused: '⏸ to‘xtatilgan', done: '✅ tugagan', cancelled: '✖️ bekor qilingan' };
async function ac(action: string, body: Record<string, unknown> = {}): Promise<any> {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/autocall`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': await getSecret('cron_secret') }, body: JSON.stringify({ action, ...body }) });
  return r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
}
async function parentPhonesOf(ids: string[]) {
  const m = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await admin.from('crm_edu_students').select('id,phone,data').in('id', ids.slice(i, i + 300));
    (data || []).forEach((r: any) => m.set(String(r.id), r.data?.parent?.motherPhoneNumber || r.data?.parent?.fatherPhoneNumber || r.phone || ''));
  }
  return m;
}
async function acView(chatId: number) {
  await typing(chatId);
  const c = await ac('config');
  const { data: last } = await admin.from('crm_autocall_campaigns').select('id,title,status,created_at').neq('kind', 'test').order('created_at', { ascending: false }).limit(1);
  const head = `🤖 <b>Avto-qo‘ng‘iroq</b> — robot o‘zi qo‘ng‘iroq qiladi, o‘zbekcha gapiradi va javobni (1 · 2 · 3 tugma) CRM’ga yozadi.\n` +
    `1 — to‘layman / keladi · 2 — operator kerak (sizga darhol xabar keladi) · 3 — boshqa qo‘ng‘iroq qilmang.\n\n`;
  if (!c?.ok) return void send(chatId, head + `⚠️ Xizmat javob bermadi: ${esc(c?.error || '')}`);
  const status = c.ready ? `✅ Ulangan · ${c.cfg.startHour}:00–${c.cfg.endHour}:00 · bir vaqtda ${c.cfg.concurrency} ta` : `⏳ <b>Hali ulanmagan</b> — kalitlar kiritilmagan: ${esc((c.missing || []).join(', '))}\n(ro‘yxat va qoralama tayyorlash mumkin, qo‘ng‘iroq ketmaydi)`;
  const rows: any[] = [
    [ib('💸 Qarzdorlarga', 'aq:new:debt'), ib('🚫 Bugun kelmaganlarga', 'aq:new:absence')],
    [ib('☎️ “Kelmaydi” lidlarga', 'aq:new:lead'), ib('🔊 Menga sinov qo‘ng‘irog‘i', 'aq:me')],
    [ib('📋 Kampaniyalar', 'aq:list')]
  ];
  await send(chatId, head + status + (last?.[0] ? `\n\nOxirgi: ${esc(last[0].title)} · ${AC_ST[last[0].status] || last[0].status}` : ''), { reply_markup: { inline_keyboard: rows } });
}
async function acItems(kind: string, b: string | null) {
  if (kind === 'debt') {
    const p = await plan25Data(b);
    const ph = await parentPhonesOf(p.unpaid.map(x => x.id));
    const until = `${FIN_DEADLINE}-${['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][new Date(Date.now() + 5 * 3600_000).getUTCMonth()]}`;
    return p.unpaid.filter(x => x.need > 0).map(x => ({ name: x.name, phone: ph.get(x.id) || x.phone, refKind: 'edu', refId: x.id, vars: { qarz: sum(x.need), debtRaw: x.need, sana: until } }));
  }
  if (kind === 'absence') {
    const ymd = ymdNow();
    const r = await eduByBranch('absences', { fromDate: `${ymd}T00:00:00.000Z`, toDate: `${ymd}T23:59:59.999Z` }, b);
    if (!r?.ok) throw new Error(r?.error || 'Edutizim javob bermadi');
    const seen = new Set<string>();
    const rows = (r.rows || []).filter((x: any) => !x.lessonDate || String(x.lessonDate).slice(0, 10) === ymd).filter((x: any) => x.studentId && !seen.has(x.studentId) && seen.add(x.studentId));
    const ph = await parentPhonesOf(rows.map((x: any) => String(x.studentId)));
    return rows.map((x: any) => ({ name: x.name, phone: ph.get(String(x.studentId)) || x.phone, refKind: 'edu', refId: x.studentId, vars: { guruh: x.group || '' } }));
  }
  const out: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await admin.from('crm_students').select('id,data').eq('data->>callStatus', 'Kelmaydi').range(from, from + 999);
    (data || []).forEach((r: any) => out.push({ name: r.data?.fullName, phone: r.data?.phone || r.data?.motherPhone || r.data?.fatherPhone || r.data?.studentPhone, refKind: 'crm', refId: r.id, vars: {} }));
    if ((data || []).length < 1000) break;
  }
  return out;
}
async function acStatus(chatId: number, id: number) {
  const r = await ac('status', { id });
  if (!r?.ok) return void send(chatId, 'Kampaniya topilmadi.');
  const k = r.campaign, s = r.stats;
  const L = k.kind === 'debt' ? ['✅ to‘layman', '📞 operator', '🚫 qo‘ng‘iroq qilmang'] : k.kind === 'absence' ? ['✅ keladi', '📞 operator', '🚫 qo‘ng‘iroq qilmang'] : ['✅ sinovga yoziladi', '📞 operator', '🚫 qo‘ng‘iroq qilmang'];
  const rows: any[] = [];
  if (k.status === 'draft') rows.push([ib('▶️ Boshlash', `aq:go:${id}`), ib('🔊 Avval menga sinov', `aq:tst:${id}`)], [ib('✖️ Bekor qilish', `aq:x:${id}`)]);
  if (k.status === 'running') rows.push([ib('⏸ To‘xtatish', `aq:pz:${id}`), ib('🔄 Yangilash', `aq:st:${id}`)]);
  if (k.status === 'paused') rows.push([ib('▶️ Davom ettirish', `aq:rs:${id}`), ib('✖️ Bekor qilish', `aq:x:${id}`)]);
  await send(chatId, `🤖 <b>${esc(k.title)}</b> · ${AC_ST[k.status] || k.status}\n\n📞 Jami: <b>${s.total}</b> · navbatda: ${s.queued} · gaplashilmoqda: ${s.calling}\n🗣 Javob berdi: <b>${s.answered}</b> · 🔕 ko‘tarmadi: ${s.no_answer} · band: ${s.busy} · xato: ${s.failed}\n\n${L[0]}: <b>${s.d1}</b> · ${L[1]}: <b>${s.d2}</b> · ${L[2]}: <b>${s.d3}</b>`, { reply_markup: { inline_keyboard: rows } });
}
async function acCallback(chatId: number, data: string, s: any, from: any) {
  const [, act, arg] = data.split(':');
  const id = Number(arg) || 0;
  const who = me()?.full_name || from?.first_name || '';
  if (act === 'new') {
    await typing(chatId);
    const b = role() === 'finance' ? finBOf(me()) : await viewBranch();
    let items: any[];
    try { items = await acItems(arg, b); } catch (e) { return void send(chatId, `⚠️ Ro‘yxat olinmadi: ${esc((e as Error).message)}`); }
    if (!items.length) return void send(chatId, `${AC_KIND[arg]}: ro‘yxat bo‘sh — qo‘ng‘iroq qilinadigan hech kim yo‘q.`);
    const tpl = ((await getSetting<any>('autocallTpl', {})) || {})[arg] || AC_TPL[arg];
    const r = await ac('create', { kind: arg, title: `${AC_KIND[arg]} · ${dmy(Date.now())}`, template: tpl, items, by: who, tg: from?.id, branchId: b });
    if (!r?.ok) return void send(chatId, `⚠️ ${esc(r?.error || 'xato')}`);
    if (!r.id) return void send(chatId, `${AC_KIND[arg]}: qo‘ng‘iroq qilinadigan raqam qolmadi (raqamsiz ${r.skipped.noPhone}, “qo‘ng‘iroq qilmang” ${r.skipped.dnc}, bugun qo‘ng‘iroq qilingan ${r.skipped.today}).`);
    const sk = r.skipped, skTxt = [sk.noPhone && `raqamsiz ${sk.noPhone}`, sk.dnc && `“qo‘ng‘iroq qilmang” ${sk.dnc}`, sk.dup && `takror ${sk.dup}`, sk.today && `bugun qo‘ng‘iroq qilingan ${sk.today}`].filter(Boolean).join(', ');
    await send(chatId, `🤖 <b>Qoralama tayyor</b> · ${AC_KIND[arg]}\n\n📞 Qo‘ng‘iroq qilinadi: <b>${r.count}</b> ta${skTxt ? `\n⏭ O‘tkazildi: ${skTxt}` : ''}\n⏱ Taxminan ${Math.ceil(r.count * 0.75)} daqiqa so‘zlashuv\n\n🗣 Namuna:\n<i>${esc(r.sample)}</i>\n\nHali hech kimga qo‘ng‘iroq ketmadi. Avval o‘zingizga sinab ko‘ring, keyin “Boshlash”ni bosing.`, {
      reply_markup: { inline_keyboard: [[ib('🔊 Avval menga sinov', `aq:tst:${r.id}`)], [ib(`▶️ Boshlash (${r.count} ta)`, `aq:go:${r.id}`), ib('✖️ Bekor', `aq:x:${r.id}`)]] }
    });
    return;
  }
  if (act === 'me' || act === 'tst') {
    const phone = me()?.phone;
    if (!phone) return void send(chatId, '⚠️ Profilingizda telefon raqam yo‘q — sinov qo‘ng‘irog‘i uchun raqam kerak.');
    let text = AC_TPL.debt, kind = 'debt', vars: any = { ism: 'Sinov O‘quvchi', qarz: sum(250000), sana: `${FIN_DEADLINE}-sana` };
    if (act === 'tst') {
      const { data: k } = await admin.from('crm_autocall_campaigns').select('kind').eq('id', id).maybeSingle();
      const { data: one } = await admin.from('crm_autocalls').select('text').eq('campaign_id', id).limit(1);
      if (one?.[0]) { text = one[0].text; kind = k?.kind || 'custom'; vars = {}; }
    }
    await typing(chatId);
    const r = await ac('test', { phone, text, kind, vars, by: who, tg: from?.id, name: who });
    return void send(chatId, r?.ok ? `🔊 Sinov qo‘ng‘irog‘i ketdi: ${esc(phone)}\nTelefonni ko‘taring, xabarni eshiting va 1 / 2 / 3 ni bosib ko‘ring.` : `⚠️ Sinov qo‘ng‘irog‘i ketmadi: ${esc(r?.error || 'xato')}`);
  }
  if (act === 'go' || act === 'rs') {
    const r = await ac(act === 'go' ? 'start' : 'resume', { id });
    if (!r?.ok) return void send(chatId, `⚠️ ${esc(r?.error || 'xato')}`);
    await notifyTops(`🤖 Avto-qo‘ng‘iroq ${act === 'go' ? 'boshlandi' : 'davom ettirildi'}: #${id} · ${esc(who)}`, {}, from?.id).catch(() => {});
    const note = r.tick?.skipped === 'keys' ? '\n⏳ Kalitlar hali kiritilmagan — ulanganidan keyin qo‘ng‘iroqlar o‘zi boshlanadi.' : r.tick?.skipped === 'hours' ? '\n🌙 Hozir ish vaqti emas — qo‘ng‘iroqlar ertalab o‘zi boshlanadi.' : '';
    await send(chatId, `▶️ Boshlandi.${note}`);
    return acStatus(chatId, id);
  }
  if (act === 'pz') { await ac('pause', { id }); await send(chatId, '⏸ To‘xtatildi — navbatdagi qo‘ng‘iroqlar ketmaydi.'); return acStatus(chatId, id); }
  if (act === 'x') { await ac('cancel', { id }); return void send(chatId, '✖️ Kampaniya bekor qilindi.'); }
  if (act === 'st') return acStatus(chatId, id);
  if (act === 'list') {
    const { data } = await admin.from('crm_autocall_campaigns').select('id,title,status,created_at,stats').neq('kind', 'test').order('created_at', { ascending: false }).limit(8);
    if (!data?.length) return void send(chatId, 'Hali kampaniya yo‘q.');
    return void send(chatId, '📋 <b>Avto-qo‘ng‘iroq kampaniyalari</b>', { reply_markup: { inline_keyboard: data.map((k: any) => [ib(`${AC_ST[k.status]?.split(' ')[0] || ''} ${k.title}`.slice(0, 60), `aq:st:${k.id}`)]) } });
  }
}

// ---------------- ⏰ finTick: bot-jobs har tickda chaqiradi ----------------
async function finRecipients() {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,role').in('role', ['finance', 'top']);
  const grp = await getSetting<number | null>('reportsChatId', null);
  return { fin: (data || []).filter((u: any) => u.role === 'finance').map((u: any) => String(u.tg_id)), tops: await topIds(), grp: grp ? String(grp) : '' };
}
async function finTick(force: string | boolean = false) {
  const res: Record<string, unknown> = {};
  const today = ymdNow(), h = localHour();
  const due = async (key: string, cond: boolean) => { if (force === true || force === key) return true; if (!cond) return false; if ((await getSetting<string>(key, '')) === today) return false; await admin.from('crm_settings').upsert({ key, value: today }); return true; };
  // har 30 daqiqada: 0 balans SMS va va'dalar
  const lastZ = Number(await getSetting<number>('finZeroAt', 0)) || 0;
  if (force === true || force === 'zero' || Date.now() - lastZ > 30 * 60_000) {
    await admin.from('crm_settings').upsert({ key: 'finZeroAt', value: Date.now() });
    res.zero = await zeroBalanceSms(force === 'zero').catch(e => ({ error: String(e) }));
    res.promises = await promisesCheck().catch(e => ({ error: String(e) }));
  }
  const R = await finRecipients();
  if (await due('finMorningDay', h >= 8.5)) {
    const { items } = await finCallList(null);
    const d25 = FIN_DEADLINE - localDay();
    const warn = localDay() >= 15 && d25 >= 0 ? `\n⏰ <b>${FIN_DEADLINE}-sanagacha ${d25} kun qoldi!</b>` : '';
    const txt = `☀️ <b>Moliya · bugungi reja</b>\n📞 Qo‘ng‘iroq qilinadigan: <b>${items.length}</b> ta\n🤝 Muddati kelgan va’dalar: ${items.filter(x => x.pri === 1).length} · 🆕 balansi tugagan: ${items.filter(x => x.pri === 2).length} · 🔴 qarzdorlar: ${items.filter(x => x.pri === 3).length}${warn}`;
    for (const id of new Set([...R.fin, ...R.tops])) await send(id, txt, { reply_markup: { inline_keyboard: [[ib('📞 Ro‘yxatni ochish', 'fin:calls:my')]] } }).catch(() => {});
    res.morning = items.length;
  }
  if (await due('finDailyDay', h >= 20)) {
    const r = await finDailyText();
    await admin.from('crm_fin_daily').upsert({ day: today, active: r.all.active, debtors: r.all.debtors, debt_sum: r.all.debtSum, collected_today: r.today, collected_month: r.month, expected_month: r.expMonth, debtor_ids: r.all.debtorIds });
    const ids = [...new Set([...R.tops, ...R.fin, ...(R.grp ? [R.grp] : [])])];
    for (const id of ids) await send(id, r.text).catch(() => {});
    await finTableSend(ids);
    res.daily = ids.length;
  }
  res.cards = await cardsRefreshStep().catch(e => ({ error: String(e) }));
  if (await due('finChalDay', h >= 19)) res.chal = await chalDaily().catch(e => ({ error: String(e) }));
  if (await due('indRemindDay', h >= 19.5)) res.ind = await indRemind().catch(e => ({ error: String(e) }));
  if (await due('indDueDay', h >= 9)) res.indDue = await indDueRemind().catch(e => ({ error: String(e) }));
  res.nudge = await finNudge(force === 'nudge').catch(e => ({ error: String(e) }));
  if (await due('finDebtSmsDay', h >= 10 && new Date(Date.now() + TZ).getUTCDay() !== 0)) res.debtSms = await debtorSms(force === 'finDebtSmsDay').catch(e => ({ error: String(e) }));
  if (await due('finRentDay', h >= 9)) res.rent = await rentRemind().catch(e => ({ error: String(e) }));
  res.dt = await dtTick(force).catch(e => ({ error: String(e) }));
  res.month = await finMonthClose(force === 'month').catch(e => ({ error: String(e) }));
  return res;
}

// ---------------- 🏠 Arenda (ijara): har oy belgilangan sanagacha; to'lovlar Edutizim chiqimidan + qo'lda ----------------
type RentCfg = { amount: number; currency: 'USD' | 'UZS'; dueDay: number; match?: string };
const RENT_DEF: RentCfg = { amount: 2000, currency: 'USD', dueDay: 10, match: 'arenda|ijara|аренда|ижара' };
async function rentCfg(): Promise<RentCfg> { return { ...RENT_DEF, ...((await getSetting<Partial<RentCfg>>('finRent', {})) || {}) }; }
const rentMoney = (n: number, cur: string) => cur === 'USD' ? `${String(Math.round((Number(n) || 0) * 100) / 100).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} $` : sum(n);
const RENT_METHOD: Record<string, string> = { naqd: '💵 Naqd', karta: '💳 Karta', bank: '🏦 Bank o‘tkazma' };
const monthName = (mk: string) => { const [y, m] = mk.split('-').map(Number); return `${['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'][m - 1]} ${y}`; };
// 💱 Markaziy bank (cbu.uz) rasmiy USD kursi — kuniga bir marta yangilanadi, xato bo'lsa oxirgisi
async function usdRate(): Promise<{ rate: number; date: string }> {
  const saved = (await getSetting<{ rate: number; date: string; day?: string }>('usdRate', { rate: 0, date: '' })) || { rate: 0, date: '' };
  if (saved.rate && saved.day === ymdNow()) return saved;
  try {
    const r = await fetch('https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/', { signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    const rate = Number(String(j?.[0]?.Rate || '').replace(',', '.'));
    if (rate > 1000) { const v = { rate, date: String(j[0].Date || ''), day: ymdNow() }; await admin.from('crm_settings').upsert({ key: 'usdRate', value: v }); return v; }
  } catch (e) { console.error('cbu rate', String(e)); }
  return saved.rate ? saved : { rate: 12800, date: 'taxminiy' };
}
// Arenda davri: to'lov muddati (dueDay) — bugun muddatdan keyin bo'lsa va shu oy to'liq yopilgan bo'lsa keyingi oy
const dueOf = (mk: string, day: number) => `${mk}-${String(Math.min(day, 28)).padStart(2, '0')}`;
const addMonth = (mk: string, n: number) => { const [y, m] = mk.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
// Edutizim chiqimlari (barcha filiallar kassalari): kategoriya yoki izohida "arenda/ijara"
const rentEduCache = new Map<string, { at: number; v: any[] }>();
async function rentEduPayments(fromYmd: string, toMs: number, match: string) {
  const key = `${fromYmd}|${match}`;
  const c = rentEduCache.get(key);
  if (c && Date.now() - c.at < 10 * 60_000) return c.v;
  const re = new RegExp(match || RENT_DEF.match!, 'i');
  const from = Date.parse(fromYmd + 'T00:00:00Z') - TZ;
  const brs = await finBranches();
  const out: any[] = [];
  for (const b of brs.length ? brs : [{ id: '', name: '' }]) {
    const meta = await edu('kassaMeta', b.id ? { branchId: b.id } : {}).catch(() => null);
    if (!meta?.ok) continue;
    const tx = await txFor('payOut', from, toMs, meta.cashboxes || [], b.id || undefined).catch(() => [] as any[]);
    tx.filter((t: any) => !isMoveOut(t) && re.test(`${t.category || ''} ${t.comment || ''}`) && !(t.id && out.some(o => o.id === t.id))).forEach((t: any) => out.push({ id: t.id || null, amount: Number(t.amount) || 0, date: t.date, category: t.category, comment: t.comment || '', branch: brShort(b.name) }));
  }
  rentEduCache.set(key, { at: Date.now(), v: out });
  return out;
}
async function rentStatus(monthOverride?: string) {
  const cfg = await rentCfg();
  const fx = await usdRate();
  const toUzs = (n: number, cur: string) => cur === 'USD' ? Math.round(n * fx.rate) : n;
  const totalUzs = toUzs(cfg.amount, cfg.currency);
  const calc = async (month: string) => {
    const due = dueOf(month, cfg.dueDay);
    const start = dueOf(addMonth(month, -1), cfg.dueDay); // o'tgan muddatdan keyingi kun bu davrga
    const startNext = new Date(Date.parse(start) + DAY).toISOString().slice(0, 10);
    const [edu0, { data: man }] = await Promise.all([
      rentEduPayments(startNext, Date.now(), cfg.match || RENT_DEF.match!),
      admin.from('crm_fin_rent').select('*').eq('month', month).order('paid_on')
    ]);
    const eduRows = edu0.map(t => ({ src: 'edu', uzs: t.amount, date: new Date(new Date(t.date).getTime() + TZ).toISOString().slice(0, 10), text: `${t.category}${t.comment ? ' · ' + String(t.comment).slice(0, 40) : ''}`, branch: t.branch }));
    const manRows = (man || []).map((r: any) => ({ src: 'bot', uzs: Number(r.amount_uzs) || toUzs(Number(r.amount) || 0, r.currency), date: r.paid_on, text: `${RENT_METHOD[r.method] || r.method || ''}${r.by_name ? ' · ' + r.by_name : ''}`, branch: '' }));
    const rows = [...eduRows, ...manRows].sort((a, b) => a.date.localeCompare(b.date));
    const paid = rows.reduce((a, r) => a + r.uzs, 0);
    return { month, due, rows, paid };
  };
  let p = await calc(monthOverride || monthKeyOf());
  // Muddat o'tgan va to'liq yopilgan — keyingi oy arendasini yig'ish boshlanadi
  if (!monthOverride && ymdNow() > p.due && p.paid >= totalUzs) p = await calc(addMonth(p.month, 1));
  const left = Math.max(0, totalUzs - p.paid);
  const daysLeft = Math.round((Date.parse(p.due) - Date.parse(ymdNow())) / DAY);
  const perDay = left > 0 ? Math.ceil(left / Math.max(1, daysLeft)) : 0;
  return { cfg, fx, totalUzs, ...p, left, daysLeft, perDay };
}
const rentCanPay = () => ['top', 'finance'].includes(role());
async function rentView(chatId: number) {
  await typing(chatId);
  const st = await rentStatus();
  const c = st.cfg;
  const today = await collectedAll(dayStart(Date.now()), Date.now());
  const state = st.left <= 0 ? '✅ <b>To‘liq to‘langan</b>'
    : st.daysLeft > 0 ? `⏳ Muddat: <b>${dmyY(st.due)}</b> — <b>${st.daysLeft} kun</b> qoldi`
    : st.daysLeft === 0 ? '⏰ <b>Bugun oxirgi kun!</b>'
    : `🔴 <b>Kechikdi: ${-st.daysLeft} kun</b>`;
  const lines = st.rows.map(r => `• ${r.date.slice(8, 10)}.${r.date.slice(5, 7)} — <b>${sum(r.uzs)}</b> · ${r.src === 'edu' ? '🧾 Edutizim' : '✍️ bot'}${r.branch ? ` (${esc(r.branch)})` : ''} · ${esc(r.text)}`);
  const kb: any[] = [];
  if (rentCanPay()) kb.push([ib('➕ Edutizimga kirmagan to‘lov', 'rent:pay')]);
  kb.push([ib('🗂 Oylar tarixi', 'rent:h'), ib('🔄 Yangilash', 'rent:r')]);
  if (role() === 'top') kb.push([ib('⚙️ Summa va muddat', 'rent:cfg')]);
  await send(chatId,
    `🏠 <b>Arenda · ${monthName(st.month)}</b>\n\n` +
    `💲 Oylik: <b>${rentMoney(c.amount, c.currency)}</b>${c.currency === 'USD' ? ` ≈ <b>${sum(st.totalUzs)}</b> (kurs ${String(st.fx.rate).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${st.fx.date ? ', ' + esc(st.fx.date) : ''})` : ''}\n` +
    `${state}\n\n💰 To‘landi: <b>${sum(st.paid)}</b>${st.totalUzs ? ` (${Math.min(100, Math.round(st.paid / st.totalUzs * 100))}%)` : ''}\n` +
    (st.left > 0 ? `🔻 Qoldi: <b>${sum(st.left)}</b>\n📅 Har kuni yig‘ish kerak: <b>${sum(st.perDay)}</b>\n💵 Bugungi kassa kirimi: <b>${today == null ? '—' : sum(today)}</b>${today != null ? (today >= st.perDay ? ' ✅ arenda ulushiga yetadi' : ' ⚠️ arenda ulushidan kam') : ''}\n` : '') +
    (lines.length ? `\n<b>To‘lovlar:</b>\n${lines.join('\n')}` : `\n<i>Bu davrda Edutizim’da “arenda/ijara” chiqimi topilmadi.</i>`) +
    `\n\n<i>Edutizim chiqimlari (kategoriya yoki izohida “arenda”) avtomatik hisoblanadi.</i>`, { reply_markup: { inline_keyboard: kb } });
}
async function rentHistory(chatId: number) {
  await typing(chatId);
  const rows: string[] = [];
  let mk = monthKeyOf();
  for (let i = 0; i < 4; i++) {
    const st = await rentStatus(mk);
    const late = st.rows.length && st.rows[st.rows.length - 1].date > st.due;
    rows.push(`${st.paid >= st.totalUzs ? (late ? '🟡' : '✅') : st.paid ? '🟠' : '⬜'} ${monthName(mk)}: <b>${sum(st.paid)}</b> / ${sum(st.totalUzs)}${late ? ' (kechikib)' : ''}`);
    mk = addMonth(mk, -1);
  }
  await send(chatId, `🗂 <b>Arenda tarixi</b>\n✅ o‘z vaqtida · 🟡 kechikib · 🟠 qisman · ⬜ to‘lanmagan\n\n${rows.join('\n')}`, { reply_markup: { inline_keyboard: [[ib('⬅️ Arenda', 'rent:v')]] } });
}
async function rentAskMethod(chatId: number, amount: number) {
  await setSession(chatId, 'fin_rent_m', { amount });
  await send(chatId, `💲 Summa: <b>${sum(amount)}</b>\nTo‘lov turi?`, { reply_markup: { inline_keyboard: [Object.entries(RENT_METHOD).map(([k, v]) => ib(v, `rent:m:${k}`)), [ib('❌ Bekor', 'x')]] } });
}
async function rentAskDate(chatId: number, data: any) {
  await setSession(chatId, 'fin_rent_date', data);
  const y = new Date(Date.now() + TZ - 86400_000).toISOString().slice(0, 10);
  await send(chatId, '📅 Qachon to‘landi? Tugmani bosing yoki sanani yozing (masalan <b>08.12</b>):', { reply_markup: { inline_keyboard: [[ib('Bugun', `rent:d:${ymdNow()}`), ib('Kecha', `rent:d:${y}`)], [ib('❌ Bekor', 'x')]] } });
}
async function rentSave(chatId: number, data: any, paidOn: string, from: any) {
  if (!rentCanPay()) return void send(chatId, '⛔ To‘lovni top menejer yoki moliyachi kiritadi.');
  const st0 = await rentStatus();
  const by = me()?.full_name || [from?.first_name, from?.last_name].filter(Boolean).join(' ');
  const { error } = await admin.from('crm_fin_rent').insert({ month: st0.month, amount: data.amount, currency: 'UZS', amount_uzs: data.amount, paid_on: paidOn, method: data.method || null, by_tg: from?.id || chatId, by_name: by || null });
  await setSession(chatId, null);
  if (error) return void send(chatId, '⚠️ Saqlab bo‘lmadi: ' + esc(error.message), { reply_markup: menu() });
  await send(chatId, '✅ Arenda to‘lovi saqlandi.', { reply_markup: menu() });
  const st = await rentStatus(st0.month);
  const R = await finRecipients();
  const msg = `🏠 <b>Arenda to‘lovi</b> · ${monthName(st.month)}\n💲 ${sum(data.amount)} · ${RENT_METHOD[data.method] || ''} · ${paidOn.slice(8, 10)}.${paidOn.slice(5, 7)}\n👤 ${esc(by)}\n${st.left > 0 ? `Qoldi: <b>${sum(st.left)}</b>` : '✅ Shu oy to‘liq yopildi'}`;
  for (const id of new Set([...R.tops, ...R.fin])) if (String(id) !== String(chatId)) await send(id, msg).catch(() => {});
  return rentView(chatId);
}
async function rentCallback(chatId: number, data: string, s: any, from: any) {
  const p = data.split(':');
  if (p[1] === 'v') return rentView(chatId);
  if (p[1] === 'r') { rentEduCache.clear(); return rentView(chatId); }
  if (p[1] === 'h') return rentHistory(chatId);
  if (p[1] === 'cfg') {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    const c = await rentCfg();
    await setSession(chatId, 'fin_rent_cfg', {});
    return void send(chatId, `⚙️ Arenda sozlamasi — <b>summa, valyuta, sana</b> yozing:\nHozir: <code>${c.amount} ${c.currency} ${c.dueDay}</code>\nMasalan: <code>2000 USD 10</code> yoki <code>25000000 UZS 5</code>`, { reply_markup: CANCEL_KB });
  }
  if (!rentCanPay()) return void send(chatId, '⛔ To‘lovni top menejer yoki moliyachi kiritadi.');
  if (p[1] === 'pay') {
    const st = await rentStatus();
    await setSession(chatId, 'fin_rent_amt', {});
    return void send(chatId, `➕ Edutizim’ga chiqim qilib kiritilmagan arenda to‘lovi.\n💲 Necha so‘m? (masalan <b>3600000</b> yoki <b>3.6 mln</b>)`, { reply_markup: { inline_keyboard: st.left > 0 ? [[ib(`Qolgan hammasi: ${sum(st.left)}`, `rent:a:${st.left}`)], [ib('❌ Bekor', 'x')]] : [[ib('❌ Bekor', 'x')]] } });
  }
  if (p[1] === 'a') { if (s.step !== 'fin_rent_amt') return void send(chatId, 'Amal eskirgan — qaytadan oching.'); return rentAskMethod(chatId, Number(p[2]) || 0); }
  if (p[1] === 'm') { if (s.step !== 'fin_rent_m') return void send(chatId, 'Amal eskirgan — qaytadan oching.'); return rentAskDate(chatId, { ...s.data, method: p[2] }); }
  if (p[1] === 'd') { if (s.step !== 'fin_rent_date') return void send(chatId, 'Amal eskirgan — qaytadan oching.'); return rentSave(chatId, s.data, p[2], from); }
}
async function rentStep(chatId: number, s: any, text: string, from: any): Promise<boolean> {
  if (s.step === 'fin_rent_amt') {
    if (!rentCanPay()) return false;
    const a = parseAmount(text);
    if (!(a >= 1000)) { await send(chatId, 'Summani so‘mda yozing, masalan <b>3600000</b>'); return true; }
    await rentAskMethod(chatId, a); return true;
  }
  if (s.step === 'fin_rent_date') {
    const d = parsePast(text);
    if (!d) { await send(chatId, 'Bugungi yoki o‘tgan sanani yozing, masalan <b>08.12</b>'); return true; }
    await rentSave(chatId, s.data, d, from); return true;
  }
  if (s.step === 'fin_rent_cfg') {
    if (role() !== 'top') return false;
    const m = String(text).trim().toUpperCase().match(/^([\d\s]+)\s*(USD|\$|UZS|SO.?M)?\s+(\d{1,2})$/);
    const amount = m ? Number(m[1].replace(/\s/g, '')) : 0, day = m ? Number(m[3]) : 0;
    if (!m || !(amount > 0) || day < 1 || day > 28) { await send(chatId, 'Masalan: <code>2000 USD 10</code> (sana 1–28)'); return true; }
    const old = await rentCfg();
    const currency = m[2] && !/USD|\$/.test(m[2]) ? 'UZS' : m[2] ? 'USD' : old.currency;
    await admin.from('crm_settings').upsert({ key: 'finRent', value: { amount, currency, dueDay: day, match: old.match } });
    await setSession(chatId, null); await send(chatId, '✅ Arenda sozlamasi saqlandi.', { reply_markup: menu() });
    await rentView(chatId); return true;
  }
  return false;
}
// Qisqa qator — moliya nazorati va ertalabki reja uchun
async function rentLine() {
  const st = await rentStatus();
  if (st.left <= 0) return `🏠 Arenda (${monthName(st.month)}): ✅ to‘langan`;
  return `🏠 Arenda: to‘landi ${sum(st.paid)} / ${sum(st.totalUzs)} · qoldi <b>${sum(st.left)}</b> · ${st.daysLeft >= 0 ? `${st.daysLeft} kun` : `🔴 ${-st.daysLeft} kun kechikdi`} · kuniga <b>${sum(st.perDay)}</b>`;
}
// Eslatma: muddatdan 5 kun oldin har kuni, muddat o'tsa — kechikish (to'liq to'languncha)
async function rentRemind() {
  const st = await rentStatus();
  if (st.left <= 0) return { skipped: 'paid' };
  // Har kuni ertalab: arenda yig'ilishi (bugundan boshlab kunlik ulush), muddat yaqinlashsa/o'tsa — kuchliroq
  const head = st.daysLeft > 0 ? `🏠 <b>Arenda yig‘ilishi</b> · muddat ${dmyY(st.due)} (<b>${st.daysLeft} kun</b>)`
    : st.daysLeft === 0 ? '⏰ <b>Arenda: bugun oxirgi kun!</b>'
    : `🔴 <b>Arenda kechikdi: ${-st.daysLeft} kun</b>`;
  const txt = `${head}
💰 To‘landi: ${sum(st.paid)} / ${sum(st.totalUzs)}
🔻 Qoldi: <b>${sum(st.left)}</b>
📅 Bugun arendaga yig‘ish kerak: <b>${sum(st.perDay)}</b>`;
  const R = await finRecipients();
  const ids = [...new Set([...R.tops, ...R.fin])];
  for (const id of ids) await send(id, txt, { reply_markup: { inline_keyboard: [[ib('🏠 Arenda', 'rent:v')]] } }).catch(() => {});
  return { sent: ids.length, daysLeft: st.daysLeft, left: st.left };
}

// =========================================================
// 🏆 Challenge: filiallar o'rtasida sof aktiv o'quvchi o'sishi (Edutizim teacherReport, har filial)
// =========================================================
type ChalCfg = { start: string; end: string; target: number; prize: number; managers: number; base?: Record<string, number>; winner?: { branch: string; date: string } | null };
// Boshlang'ich aktiv (18-noyabr): rahbar xabaridagi raqamlardan (Imperial 413 −3, Globus 322 −9); top menejer o'zgartiradi
const CHAL_DEF: ChalCfg = { start: '2026-11-18', end: '2026-12-18', target: 75, prize: 750000, managers: 4, base: { imperial: 410, globus: 313, koson: 126 }, winner: null };
async function chalCfg(): Promise<ChalCfg> { const v = ((await getSetting<Partial<ChalCfg>>('salesChallenge', {})) || {}); return { ...CHAL_DEF, ...v, base: { ...CHAL_DEF.base, ...(v.base || {}) } }; }
const localMidnight = (ymd0: string) => Date.parse(ymd0 + 'T00:00:00Z') - TZ;
const chalKey = (name: string) => brShort(name).toLowerCase().replace(/^qarshi\s+/, '').trim();
// Sinxronlangan Edutizim nusxasidan (har soat): aktiv — guruhda "active"; yangi — newDate; arxiv — archiveDate
async function chalData(force = false) {
  const cfg = await chalCfg();
  const cached = (await getSetting<any>('salesChallengeCache', null)) || null;
  if (!force && cached?.at && Date.now() - cached.at < 30 * 60_000 && cached.start === cfg.start) return { cfg, ...cached };
  const start = localMidnight(cfg.start);
  const now = Math.min(Date.now(), localMidnight(cfg.end) + DAY - 1);
  const weekFrom = now - 7 * DAY;
  const brs = (await finBranches()).sort((a, b) => a.name.localeCompare(b.name));
  const acc = new Map<string, { active: number; newStudents: number; leftNew: number; leftActive: number }>();
  brs.forEach(b => acc.set(b.id, { active: 0, newStudents: 0, leftNew: 0, leftActive: 0 }));
  const t = (v: any) => { const x = v ? Date.parse(String(v)) : NaN; return Number.isFinite(x) ? x : NaN; };
  for (let from = 0; from < 40000; from += 1000) {
    const { data } = await admin.from('crm_edu_students').select('br:data->_branch->>id,gl:data->groupsList,nd:data->>newDate,ad:data->>archiveDate,st:data->>_state,ps:data->>prevState,sts:data->_states').range(from, from + 999);
    for (const r of (data || []) as any[]) {
      const sts = (r.sts ?? r.data?._states) as Record<string, string> | undefined;
      if (sts && Object.keys(sts).length > 1) {
        // Bir nechta filialda: har filialga o'z holati bilan
        for (const [bid, sx] of Object.entries(sts)) { const a2 = acc.get(bid); if (!a2) continue; if (sx === 'active') a2.active++; if (sx === 'new') a2.newStudents++; }
        continue;
      }
      const br = r.br ?? r.data?._branch?.id, gl = r.gl ?? r.data?.groupsList;
      const a = acc.get(String(br || '')); if (!a) continue;
      const st = r.st ?? r.data?._state, ps = r.ps ?? r.data?.prevState;
      // Aktiv va yangi — Edutizim holati bo'yicha (Edutizimdagi "Aktiv"/"Yangi" sonlari bilan bir xil)
      if (st ? st === 'active' : Array.isArray(gl) && gl.some((g: any) => g?.state === 'active')) a.active++;
      if (st === 'new') a.newStudents++;
      const nd = t(r.nd ?? r.data?.newDate), ad = t(r.ad ?? r.data?.archiveDate);
      if (!st && nd >= start && nd <= now) a.newStudents++;
      // Arxiv (oxirgi 7 kun): arxivgacha holati — yangi yoki aktiv talaba
      if (ad >= weekFrom && ad <= now && st !== 'active' && st !== 'new') { if (ps === 'new') a.leftNew++; else if (ps === 'active' || !ps) a.leftActive++; }
    }
    if (!data || data.length < 1000) break;
  }
  const rows = brs.map(b => {
    const a = acc.get(b.id)!; const base = cfg.base?.[chalKey(b.name)];
    return { id: b.id, name: brShort(b.name), key: chalKey(b.name), active: a.active, start: base ?? a.active, delta: base == null ? 0 : a.active - base, noBase: base == null, newStudents: a.newStudents, leftNew: a.leftNew, leftActive: a.leftActive };
  });
  const v = { at: Date.now(), start: cfg.start, weekFrom, weekTo: now, rows };
  await admin.from('crm_settings').upsert({ key: 'salesChallengeCache', value: v });
  return { cfg, ...v };
}
const chalBar = (d: number, t: number) => { const n = Math.max(0, Math.min(10, Math.round(d / Math.max(1, t) * 10))); return '🟩'.repeat(n) + '⬜'.repeat(10 - n); };
function chalText(d: any) {
  const c: ChalCfg = d.cfg;
  const daysLeft = Math.round((localMidnight(c.end) - localMidnight(ymdNow())) / DAY);
  const ok = d.rows.filter((r: any) => !r.error).sort((a: any, b: any) => b.delta - a.delta);
  const lead = ok[0];
  const blocks = d.rows.map((r: any) => r.error ? `🏫 <b>${esc(r.name)}</b> — ⚠️ ${esc(r.error)}` :
    `🏫 <b>${esc(r.name)}</b> — <b>${r.active}</b> ta aktiv (<b>${r.delta >= 0 ? '+' : ''}${r.delta}</b>)\n${chalBar(r.delta, c.target)} ${Math.max(0, r.delta)}/${c.target}\n🆕 Yangi talaba — <b>${r.newStudents}</b> ta\n🗄 Arxiv bir hafta ichida (${dmy(d.weekFrom)}–${dmy(d.weekTo)}):\n   • <b>${r.leftNew}</b> ta yangi talabadan ketgan\n   • <b>${r.leftActive}</b> ta aktiv talabadan ketgan`).join('\n\n');
  return `🏆 <b>Challenge: sof +${c.target} aktiv</b>\n🗓 ${dmyY(c.start)} – ${dmyY(c.end)} · ${daysLeft > 0 ? `<b>${daysLeft} kun</b> qoldi` : daysLeft === 0 ? '<b>bugun oxirgi kun!</b>' : 'yakunlandi'}\n\n${blocks}\n\n` +
    (c.winner ? `🥇 <b>G‘olib: ${esc(c.winner.branch)}</b> (${dmyY(c.winner.date)})\n` : lead ? `🥇 Hozir oldinda: <b>${esc(lead.name)}</b> (${lead.delta >= 0 ? '+' : ''}${lead.delta}) · maqsadgacha <b>${Math.max(0, c.target - lead.delta)}</b> ta\n` : '') +
    `\n🎁 Kim birinchi bo‘lib sof +${c.target} ta aktiv qo‘shtirsa — jamoaning ${c.managers} ta menejeriga ${sum(c.prize)}dan pul mukofoti va <b>ENG YAXSHI FILIAL</b> nominatsiyasi (yangi yil tadbirida).\n<i>Aktiv — guruhda o‘qiyotganlar (Edutizim, har soat); farq boshlanishdagi (${dmy(localMidnight(c.start))}) son bilan; ${new Date(d.at + TZ).toISOString().slice(11, 16)} holatiga.</i>`;
}
async function chalView(chatId: number, force = false) {
  await typing(chatId);
  const d = await chalData(force);
  await chalWinnerCheck(d);
  const kb: any[] = [[ib('🔄 Yangilash', 'chl:r')]];
  if (role() === 'top') kb.push([ib('⚙️ Sozlash', 'chl:cfg'), ib('📌 Boshlang‘ich aktiv', 'chl:base')]);
  await send(chatId, chalText(d), { reply_markup: { inline_keyboard: kb } });
}
// Birinchi bo'lib maqsadga yetgan filial — g'olib (bir marta, sana bilan)
async function chalWinnerCheck(d: any) {
  const c: ChalCfg = d.cfg;
  if (c.winner || ymdNow() > c.end) return;
  const w = d.rows.filter((r: any) => !r.error && r.delta >= c.target).sort((a: any, b: any) => b.delta - a.delta)[0];
  if (!w) return;
  c.winner = { branch: w.name, date: ymdNow() };
  const { winner } = c;
  const cur = (await getSetting<any>('salesChallenge', {})) || {};
  await admin.from('crm_settings').upsert({ key: 'salesChallenge', value: { ...cur, winner } });
  const R = await finRecipients();
  const { data: staff } = await admin.from('crm_edu_bot_users').select('tg_id').in('role', ['senior', 'service']);
  const ids = [...new Set([...R.tops, ...(staff || []).map((u: any) => String(u.tg_id)), ...(R.grp ? [R.grp] : [])])];
  for (const id of ids) await send(id, `🎉🏆 <b>${esc(w.name)} challenge g‘olibi!</b>\nSof <b>+${w.delta}</b> aktiv o‘quvchi — birinchi bo‘lib +${c.target} ga yetdi.\n🎁 Jamoa menejerlariga ${sum(c.prize)}dan mukofot va ENG YAXSHI FILIAL nominatsiyasi!`).catch(() => {});
}
// Har kuni 19:00 — top menejerlar, menejerlar va hisobotlar guruhiga (challenge davomida va yakun kuni)
async function chalDaily() {
  const c = await chalCfg();
  if (ymdNow() < c.start || ymdNow() > c.end) return { skipped: 'out' };
  const d = await chalData(true);
  await chalWinnerCheck(d);
  const R = await finRecipients();
  const { data: staff } = await admin.from('crm_edu_bot_users').select('tg_id').in('role', ['senior', 'service']);
  const ids = [...new Set([...R.tops, ...(staff || []).map((u: any) => String(u.tg_id)), ...(R.grp ? [R.grp] : [])])];
  const txt = chalText(d);
  for (const id of ids) await send(id, txt).catch(() => {});
  return { sent: ids.length };
}
async function chalCallback(chatId: number, data: string) {
  const p = data.split(':');
  if (p[1] === 'r') return chalView(chatId, true);
  if (p[1] === 'base') {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    const c = await chalCfg();
    await setSession(chatId, 'chl_base', {});
    return void send(chatId, `📌 Challenge boshlanishidagi (${dmyY(c.start)}) aktiv o‘quvchilar soni — har filial alohida qatorda:\n<code>${Object.entries(c.base || {}).map(([k, v]) => `${k} ${v}`).join('\n')}</code>`, { reply_markup: CANCEL_KB });
  }
  if (p[1] === 'cfg') {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    const c = await chalCfg();
    await setSession(chatId, 'chl_cfg', {});
    return void send(chatId, `⚙️ Challenge: <b>boshlanish, tugash, maqsad, mukofot</b> yozing:\nHozir: <code>${dmyY(c.start).slice(0, 5)} ${dmyY(c.end).slice(0, 5)} ${c.target} ${c.prize}</code>\nMasalan: <code>18.11 18.12 75 750000</code>`, { reply_markup: CANCEL_KB });
  }
}
async function chalStep(chatId: number, text: string, step = 'chl_cfg'): Promise<boolean> {
  if (role() !== 'top') return false;
  if (step === 'chl_base') {
    const base: Record<string, number> = {};
    for (const l of String(text).split(/\n+/)) { const m = l.trim().match(/^(.+?)\s*[:\-]?\s*(\d+)$/); if (m) base[chalKey(m[1])] = Number(m[2]); }
    if (!Object.keys(base).length) { await send(chatId, 'Masalan:\n<code>imperial 410\nglobus 313</code>'); return true; }
    const cur = (await getSetting<any>('salesChallenge', {})) || {};
    await admin.from('crm_settings').upsert({ key: 'salesChallenge', value: { ...cur, base: { ...(cur.base || {}), ...base } } });
    await setSession(chatId, null); await send(chatId, '✅ Boshlang‘ich aktiv saqlandi.', { reply_markup: menu() });
    await chalView(chatId, true); return true;
  }
  const m = String(text).trim().match(/^(\d{1,2})[./](\d{1,2})\s+(\d{1,2})[./](\d{1,2})\s+(\d+)\s+(\d[\d\s]*)$/);
  if (!m) { await send(chatId, 'Masalan: <code>18.11 18.12 75 750000</code>'); return true; }
  const y = new Date(Date.now() + TZ).getUTCFullYear();
  const mk = (d: string, mo: string, yy: number) => `${yy}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  let start = mk(m[1], m[2], y), end = mk(m[3], m[4], y);
  if (start > ymdNow()) start = mk(m[1], m[2], y - 1);
  if (end < start) end = mk(m[3], m[4], y + 1);
  const cur = (await getSetting<any>('salesChallenge', {})) || {};
  await admin.from('crm_settings').upsert({ key: 'salesChallenge', value: { ...cur, start, end, target: Number(m[5]), prize: Number(m[6].replace(/\s/g, '')), winner: cur.start === start ? cur.winner || null : null } });
  await setSession(chatId, null); await send(chatId, '✅ Challenge sozlandi.', { reply_markup: menu() });
  await chalView(chatId, true); return true;
}

// ---------------- 📄 To'lov kartochkalari (PDF, filial bo'yicha) ----------------
async function cardsSummary(branch?: string | null) {
  const out = new Map<string, { id: string; name: string; n: number; sum: number; at: string }>();
  for (let from = 0; from < 40000; from += 1000) {
    let q = admin.from('crm_fin_cards').select('branch_id,branch_name,must_pay,at').range(from, from + 999);
    if (branch) q = q.eq('branch_id', branch);
    const { data } = await q;
    for (const r of (data || []) as any[]) {
      const x = out.get(r.branch_id) || out.set(r.branch_id, { id: r.branch_id, name: r.branch_name || r.branch_id, n: 0, sum: 0, at: r.at }).get(r.branch_id)!;
      x.n++; x.sum += Number(r.must_pay) || 0; if (r.at > x.at) x.at = r.at;
    }
    if (!data || data.length < 1000) break;
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
async function cardsView(chatId: number) {
  const fb = role() === 'finance' ? await myFinBranch() : null;
  if (fb && fb.startsWith('pending:')) return void send(chatId, `📄 <b>To‘lov kartochkalari</b>${pendingNote(fb)}`);
  const list = await cardsSummary(fb);
  const run = (await getSetting<any>('finCardsRun', null)) || null;
  const lines = list.map(b => `🏫 <b>${esc(brShort(b.name))}</b>: ${b.n} o‘quvchi · jami <b>${sum(b.sum)}</b> · ${dmy(new Date(b.at).getTime())} holatiga`);
  const kb: any[] = list.map(b => [ib(`📄 ${brShort(b.name)} — PDF (${b.n} ta)`, `fcd:b:${b.id}`)]);
  if (role() === 'top') kb.push([ib(run?.active ? '⏳ Yangilanmoqda…' : '🔄 Edutizim’dan yangilash', run?.active ? 'fcd:s' : 'fcd:r')]);
  await send(chatId, `📄 <b>To‘lov kartochkalari</b> — har o‘quvchiga ixcham kartochka (A4 da 16 ta, kesib tarqatish uchun): ism-familiya, guruh, oydagi qolgan darslar, balans va <b>to‘lash kerak</b> summasi.\n\n${lines.join('\n') || '<i>Hali surat yo‘q — “🔄 Edutizim’dan yangilash”.</i>'}${run?.active ? `\n\n⏳ Edutizim’dan yangilanmoqda: ${run.done || 0}/${run.total || '…'}` : ''}`, { reply_markup: { inline_keyboard: kb } });
}
async function cardsSend(chatIds: (string | number)[], branchId: string) {
  const rows: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await admin.from('crm_fin_cards').select('name,groups,lessons,left_amount,balance,must_pay,branch_name,at').eq('branch_id', branchId).range(from, from + 999);
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  if (!rows.length) return { sent: 0, rows: 0 };
  // Toq (Du·Ch·Ju) / juft (Se·Pa·Sh) kunlar → dars soati → guruh → ism; bir nechta guruhli o'quvchi — birinchi guruhi bo'yicha
  const { data: gds } = await admin.from('crm_edu_groups').select('name,days:data->courseDay->days,sh:data->courseShift');
  const norm = (x: string) => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const gm = new Map(((gds || []) as any[]).map(g => [norm(g.name), g]));
  for (const r of rows) {
    const names = String(r.groups || '').split(',').map((x: string) => x.trim()).filter(Boolean);
    const g: any = names.map(n => gm.get(norm(n))).find(Boolean);
    const days: number[] = (g?.days || []).map(Number);
    const toq = days.includes(2) || days.includes(4) || days.includes(6), juft = days.includes(3) || days.includes(5) || days.includes(7);
    const t = String(g?.sh?.startHour || (names[0] || '').match(/(\d{1,2})[:.](\d{2})/)?.[0] || '').replace('.', ':');
    const hh = t ? t.padStart(5, '0') : '99:99';
    const end = String(g?.sh?.endHour || '');
    r._ord = toq && !juft ? 0 : juft && !toq ? 1 : 2;
    r.section = r._ord === 0 ? 'Toq kunlar · Dushanba · Chorshanba · Juma' : r._ord === 1 ? 'Juft kunlar · Seshanba · Payshanba · Shanba' : 'Boshqa kunlar';
    r._t = hh;
    r.gkey = names[0] || '—';
    r.badge = `${r._ord === 0 ? 'Toq' : r._ord === 1 ? 'Juft' : ''} ${t ? `${t}${end ? '–' + end : ''}` : ''}`.trim();
  }
  rows.sort((a, b) => a._ord - b._ord || a._t.localeCompare(b._t) || String(a.gkey).localeCompare(String(b.gkey)) || String(a.name).localeCompare(String(b.name)));
  const at = rows.reduce((m, r) => r.at > m ? r.at : m, rows[0].at);
  const d = new Date(new Date(at).getTime() + TZ);
  const month = OY_UZ[d.getUTCMonth()];
  const branch = brShort(rows[0].branch_name || '').replace(/^Qarshi\s+/i, '');
  const pdf = await cardsPdf(rows, { branch: `${branch} filiali`, month, stamp: dmy(new Date(at).getTime()), deadline: `${FIN_DEADLINE}-${month.toLowerCase()}gacha` });
  const total = rows.reduce((a, r) => a + (Number(r.must_pay) || 0), 0);
  const cap = `📄 <b>${month} to‘lovi kartochkalari · ${esc(branch)}</b>\n${rows.length} o‘quvchi · ${Math.ceil(rows.length / 16)} bet (har betda 16 ta)\nJami to‘lanishi kerak: <b>${sum(total)}</b> · muddat ${FIN_DEADLINE}-${month.toLowerCase()}\n<i>Edutizim, ${dmy(new Date(at).getTime())} holatiga · guruh bo‘yicha tartiblangan</i>`;
  let sent = 0;
  for (const id of chatIds) {
    const form = new FormData();
    form.append('chat_id', String(id));
    form.append('document', new Blob([pdf as BlobPart], { type: 'application/pdf' }), `Tolov_kartochka_${branch}_${d.toISOString().slice(0, 10)}.pdf`);
    form.append('caption', cap); form.append('parse_mode', 'HTML');
    const r = await tg(await token(), 'sendDocument', form).catch(() => null);
    if (r?.ok) sent++;
  }
  return { sent, rows: rows.length };
}
// 🔄 Yangilash: har finTick'da (≈10 daqiqa) Edutizim'dan 150 tagacha o'quvchi; tugagach so'ragan odamga xabar
async function cardsTargets() {
  const out: { id: string; bid: string; bname: string; name: string; groups: string }[] = [];
  const brs = await finBranches();
  for (let from = 0; from < 40000; from += 1000) {
    const { data } = await admin.from('crm_edu_students').select('id,full_name,st:data->>_state,sts:data->_states,br:data->_branch->>id,gl:data->groupsList').range(from, from + 999);
    for (const r of (data || []) as any[]) {
      const sts = (r.sts ?? r.data?._states) || {}, br0 = r.br ?? r.data?._branch?.id, st0 = r.st ?? r.data?._state;
      const gl = ((r.gl ?? r.data?.groupsList) || []).filter((g: any) => g?.state === 'active').map((g: any) => g.name).join(', ');
      for (const b of brs) {
        const st = sts[b.id] || (br0 === b.id ? st0 : null);
        if (st === 'active' || st === 'new') out.push({ id: String(r.id), bid: b.id, bname: b.name, name: String(r.full_name || '').replace(/\s+/g, ' ').trim(), groups: gl });
      }
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}
async function cardsRefreshStep(force = false) {
  const run = (await getSetting<any>('finCardsRun', null)) || null;
  if (!run?.active && !force) return { skipped: 'idle' };
  const targets = await cardsTargets();
  const fresh = new Set<string>();
  for (let from = 0; from < 40000; from += 1000) {
    const { data } = await admin.from('crm_fin_cards').select('student_id,branch_id').gte('at', run.stamp).range(from, from + 999);
    (data || []).forEach((r: any) => fresh.add(`${r.student_id}|${r.branch_id}`));
    if (!data || data.length < 1000) break;
  }
  const todo = targets.filter(t => !fresh.has(`${t.id}|${t.bid}`));
  const tooLong = Date.now() - Date.parse(run.stamp) > 3 * 3600_000;
  let got = 0;
  for (const bid of [...new Set(todo.map(t => t.bid))]) {
    const list = todo.filter(t => t.bid === bid).slice(0, 75);
    for (let i = 0; i < list.length; i += 25) {
      const part = list.slice(i, i + 25);
      const r = await edu('mustPayMany', { branchId: bid, ids: part.map(x => x.id) }).catch(() => null);
      const must = r?.must || {};
      const rows = part.filter(x => must[x.id]).map(x => ({ student_id: x.id, branch_id: bid, branch_name: x.bname, name: x.name, groups: x.groups, lessons: must[x.id].lessons, left_amount: must[x.id].left, balance: must[x.id].balance, must_pay: must[x.id].mustPay, at: new Date().toISOString() }));
      if (rows.length) { await admin.from('crm_fin_cards').upsert(rows); got += rows.length; }
    }
  }
  const left = todo.length - got;
  if (left <= 0 || tooLong) {
    // Endi aktiv bo'lmaganlar suratdan olib tashlanadi
    if (left <= 0) await admin.from('crm_fin_cards').delete().lt('at', run.stamp);
    await admin.from('crm_settings').upsert({ key: 'finCardsRun', value: { ...run, active: false, done: targets.length - left, total: targets.length, finished: new Date().toISOString() } });
    if (run.by) await send(run.by, `✅ <b>To‘lov kartochkalari yangilandi</b>: ${targets.length - left}/${targets.length} o‘quvchi${left > 0 ? ` (⚠️ ${left} tasini Edutizim bermadi)` : ''}.`, { reply_markup: { inline_keyboard: [[ib('📄 Kartochkalar', 'fcd:v')]] } }).catch(() => {});
    return { finished: true, got, left };
  }
  await admin.from('crm_settings').upsert({ key: 'finCardsRun', value: { ...run, done: targets.length - left, total: targets.length } });
  return { got, left };
}
async function cardsCallback(chatId: number, data: string) {
  const p = data.split(':');
  if (p[1] === 'v' || p[1] === 's') return cardsView(chatId);
  if (p[1] === 'b') {
    const fb = role() === 'finance' ? await myFinBranch() : null;
    if (fb && fb !== p[2]) return void send(chatId, '⛔ Faqat o‘z filialingiz kartochkalari.');
    await typing(chatId);
    const r = await cardsSend([chatId], p[2]);
    if (!r.sent) return void send(chatId, r.rows ? '⚠️ PDF yuborilmadi, qayta urinib ko‘ring.' : 'Bu filial uchun surat yo‘q — avval “🔄 Edutizim’dan yangilash”.');
    return;
  }
  if (p[1] === 'r') {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    await admin.from('crm_settings').upsert({ key: 'finCardsRun', value: { active: true, stamp: new Date().toISOString(), by: chatId, done: 0, total: 0 } });
    await send(chatId, '🔄 Edutizim’dan yangilash boshlandi. Edutizim bir vaqtda ko‘p so‘rovni qabul qilmagani uchun bosqichma-bosqich olinadi (taxminan 40–60 daqiqa). Tayyor bo‘lgach shu yerga xabar keladi; shu orada eski surat bilan PDF olish mumkin.');
    const r = await cardsRefreshStep().catch(e => ({ error: String(e) }));
    console.log('cards refresh', JSON.stringify(r));
  }
}

// ---------------- Router ----------------
async function finSettings(chatId: number) {
  const z = (await getSetting<any>('finZeroSms', { enabled: true })) || { enabled: true };
  const k = await finKpiCfg(null);
  const nd = await nudgeCfg();
  const lw = (await getSetting<any>('finLowSms', { enabled: true })) || {}, ds = (await getSetting<any>('finDebtSms', { enabled: true })) || {};
  await send(chatId, `⚙️ <b>Moliya sozlamalari</b>\n\n📩 0 balansda avto-SMS (ota-onaga): <b>${z.enabled === false ? '❌ o‘chiq' : '✅ yoqilgan'}</b>\n<code>${esc(z.text || ZERO_SMS_DEF)}</code>\n\n📩 1 darslik pul qolganda SMS: <b>${lw.enabled === false ? '❌ o‘chiq' : '✅ yoqilgan'}</b>\n<code>${esc(lw.text || LOW_SMS_DEF)}</code>\n\n📩 Qarzdorlarga SMS (har ${Math.max(1, Number(ds.everyDays) || 5)} kunda, 10:00, yakshanbasiz): <b>${ds.enabled === false ? '❌ o‘chiq' : '✅ yoqilgan'}</b>\n<code>${esc(ds.text || DEBT_SMS_DEF)}</code>\n\n🔔 Moliyachiga savollar (har 4 soatda, ${nd.hours.map(x => x + ':00').join(', ')}, yakshanbadan tashqari): <b>${nd.enabled ? '✅ yoqilgan' : '❌ o‘chiq'}</b>\n\n💼 KPI: yopilgan × ${sum(k.perClosed)} + ${sum(k.fixed)} fiksa + ${k.bonusPct}%+ bo‘lsa ${sum(k.bonus)}\n⏰ To‘lov muddati: oyning ${FIN_DEADLINE}-sanasi`, {
    reply_markup: { inline_keyboard: [[ib(z.enabled === false ? '✅ Avto-SMS yoqish' : '❌ Avto-SMS o‘chirish', 'fin:zt')], [ib('✏️ SMS matni', 'fin:zx'), ib('⚙️ KPI formula', 'fin:cfgk')], [ib(lw.enabled === false ? '✅ 1-darslik SMS yoqish' : '❌ 1-darslik SMS o‘chirish', 'fin:st:finLowSms'), ib('✏️ Matn', 'fin:sx:finLowSms')], [ib(ds.enabled === false ? '✅ Qarzdor SMS yoqish' : '❌ Qarzdor SMS o‘chirish', 'fin:st:finDebtSms'), ib('✏️ Matn', 'fin:sx:finDebtSms')], [ib(nd.enabled ? '🔕 Savollarni o‘chirish' : '🔔 Savollarni yoqish', 'fin:nt'), ib('👁 Namuna', 'fin:nx')], [ib('🖼 Jadvalni hozir yuborish', 'fin:tbl')]] }
  });
}
async function finCallback(chatId: number, data: string, s: any, from: any) {
  const p = data.split(':');
  const r = role(), top = r === 'top', mgr = top || r === 'senior';
  const brArg = (x?: string) => x === 'my' ? undefined : x === 'all' ? null : x;
  if (p[1] === 'calls') return finCallsView(chatId, brArg(p[2]));
  if (p[1] === 'prom') return promisesView(chatId);
  if (p[1] === 'day') { if (!mgr && r !== 'finance') return void send(chatId, '⛔ Ruxsat yo‘q.'); return finDailyView(chatId); }
  if (p[1] === 'tbl') { if (!mgr && r !== 'finance') return void send(chatId, '⛔ Ruxsat yo‘q.'); await typing(chatId); return finTableSend([chatId]); }
  if (p[1] === 'kpi') { if (!top && r !== 'finance') return void send(chatId, '⛔ Faqat top menejer va moliyachi.'); return finKpiView(chatId, r === 'finance' ? undefined : brArg(p[2])); }
  if (!top) return void send(chatId, '⛔ Faqat top menejer.');
  if (p[1] === 'set') return finSettings(chatId);
  if (p[1] === 'st' && ['finLowSms', 'finDebtSms'].includes(p[2])) { const z = (await getSetting<any>(p[2], { enabled: true })) || {}; await admin.from('crm_settings').upsert({ key: p[2], value: { ...z, enabled: z.enabled === false } }); return finSettings(chatId); }
  if (p[1] === 'sx' && ['finLowSms', 'finDebtSms'].includes(p[2])) { await setSession(chatId, 'fin_smsx', { key: p[2] }); return void send(chatId, '✏️ Yangi SMS matnini yozing. <b>{ism}</b> — o‘quvchi ismi, <b>{qarz}</b> — qarz summasi.', { reply_markup: CANCEL_KB }); }
  if (p[1] === 'nt') { const n = await nudgeCfg(); await admin.from('crm_settings').upsert({ key: 'finNudge', value: { ...n, enabled: !n.enabled } }); return finSettings(chatId); }
  if (p[1] === 'nx') { await typing(chatId); const { data: u } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,branch_id').eq('role', 'finance').limit(1).maybeSingle(); const d = await finNudgeData(u || { tg_id: chatId, full_name: 'Moliyachi', branch_id: null }); return void send(chatId, '👁 <b>Namuna</b> (moliyachiga shunday boradi):\n\n' + nudgeText(d, localDay())); }
  if (p[1] === 'zt') { const z = (await getSetting<any>('finZeroSms', { enabled: true })) || {}; await admin.from('crm_settings').upsert({ key: 'finZeroSms', value: { ...z, enabled: z.enabled === false } }); return finSettings(chatId); }
  if (p[1] === 'zx') { await setSession(chatId, 'fin_zx', {}); return void send(chatId, '✏️ Yangi SMS matnini yozing. <b>{ism}</b> — o‘quvchi ismi.', { reply_markup: CANCEL_KB }); }
  if (p[1] === 'adv') { await setSession(chatId, 'fin_adv', { b: p[2] }); return void send(chatId, `✏️ ${monthKeyOf()} uchun avans summasini yozing (masalan <b>2000000</b>; 0 — avans yo‘q):`, { reply_markup: CANCEL_KB }); }
  if (p[1] === 'cfgk') { await setSession(chatId, 'fin_cfgk', {}); const k = await finKpiCfg(null); return void send(chatId, `⚙️ KPI formulasi — 4 ta son yozing:\n<b>yopilgan uchun · fiksa · foiz · bonus</b>\nHozir: <code>${k.perClosed} ${k.fixed} ${k.bonusPct} ${k.bonus}</code>`, { reply_markup: CANCEL_KB }); }
}
async function fpCallback(chatId: number, data: string, s: any, from: any) {
  const p = data.split(':');
  if (p[1] === 'a') { if (s.step !== 'fp_amt') return void send(chatId, 'Amal eskirgan.'); return promiseAskDate(chatId, { ...s.data, amount: Number(p[2]) || 0 }); }
  if (p[1] === 'd') { if (s.step !== 'fp_date') return void send(chatId, 'Amal eskirgan.'); return promiseSave(chatId, s.data, p[2], from); }
  const st = s.step === 'find' ? s.data.found?.[Number(p[1])] : null;
  if (!st) return void send(chatId, 'Ro‘yxat eskirgan — qaytadan oching.');
  return promiseStart(chatId, st);
}
async function finStep(chatId: number, s: any, text: string, from: any): Promise<boolean> {
  if (/^fin_rent_/.test(String(s.step || ''))) return rentStep(chatId, s, text, from);
  switch (s.step) {
    case 'fp_amt': { const a = parseAmount(text); if (!a || a < 1000) { await send(chatId, 'Summani yozing (masalan 450000) yoki tugmani bosing.'); return true; } await promiseAskDate(chatId, { ...s.data, amount: a }); return true; }
    case 'fp_date': { const d = parseDue(text); if (!d || d < ymdNow()) { await send(chatId, 'Kelgusi sanani yozing, masalan <b>20.12</b>'); return true; } await promiseSave(chatId, s.data, d, from); return true; }
    case 'fin_adv': {
      if (role() !== 'top') return false;
      const a = text.trim() === '0' ? 0 : parseAmount(text);
      if (a == null || (a !== 0 && a < 1000)) { await send(chatId, 'Summani yozing, masalan 2000000'); return true; }
      const all = (await getSetting<Record<string, number>>('finAdvance', {})) || {};
      const key = s.data.b && s.data.b !== 'all' ? `${monthKeyOf()}:${s.data.b}` : monthKeyOf();
      await admin.from('crm_settings').upsert({ key: 'finAdvance', value: { ...all, [key]: a } });
      await setSession(chatId, null); await send(chatId, `✅ Avans: ${sum(a)}`, { reply_markup: menu() });
      await finKpiView(chatId, s.data.b === 'all' ? null : s.data.b); return true;
    }
    case 'fin_cfgk': {
      if (role() !== 'top') return false;
      const n = text.replace(/[^\d\s]/g, ' ').trim().split(/\s+/).map(Number);
      if (n.length !== 4 || n.some(x => !(x >= 0)) || n[2] > 100) { await send(chatId, '4 ta son: <code>5000 2000000 90 500000</code>'); return true; }
      await admin.from('crm_settings').upsert({ key: 'finKpi', value: { perClosed: n[0], fixed: n[1], bonusPct: n[2], bonus: n[3] } });
      await setSession(chatId, null); await send(chatId, '✅ KPI formulasi saqlandi.', { reply_markup: menu() }); await finKpiView(chatId, null); return true;
    }
    case 'fin_smsx': {
      if (role() !== 'top' || !['finLowSms', 'finDebtSms'].includes(s.data.key)) return false;
      if (text.length < 20) { await send(chatId, 'Matn juda qisqa.'); return true; }
      const z = (await getSetting<any>(s.data.key, { enabled: true })) || {};
      await admin.from('crm_settings').upsert({ key: s.data.key, value: { ...z, text: text.slice(0, 400) } });
      await setSession(chatId, null); await send(chatId, '✅ SMS matni saqlandi.', { reply_markup: menu() }); await finSettings(chatId); return true;
    }
    case 'fin_zx': {
      if (role() !== 'top') return false;
      if (text.length < 20) { await send(chatId, 'Matn juda qisqa.'); return true; }
      const z = (await getSetting<any>('finZeroSms', { enabled: true })) || {};
      await admin.from('crm_settings').upsert({ key: 'finZeroSms', value: { ...z, text: text.slice(0, 400) } });
      await setSession(chatId, null); await send(chatId, '✅ SMS matni saqlandi.', { reply_markup: menu() }); await finSettings(chatId); return true;
    }
  }
  return false;
}

async function adminPanel(chatId: number) {
  const nReq = Object.keys(await proctorRequests()).length;
  const { count: nOlq } = await admin.from('crm_olympiad_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending');
  await send(chatId, '⚙️ <b>Boshqaruv</b>', { reply_markup: { inline_keyboard: [[ib('👥 Foydalanuvchilar va rollar', 'adm:users')], [ib('✅ Ruxsat etilganlar (Allowed users)', 'al:list')], [ib(`🎓 Imtihon boti ruxsatlari${nReq ? ` (🆕 ${nReq})` : ''}`, 'epr:list')], [ib(`🏆 Maktab so‘rovlari (olimpiada)${nOlq ? ` (🆕 ${nOlq})` : ''}`, 'olq:list')], [ib('🎓 Imtihon boti (ulangan)', 'xh:home')], [ib('🤖 Botlar sozlamasi (BotFather o‘rniga)', 'bf:list')], [ib('📊 Hisobot', 'adm:report'), ib('🔄 Sinxron', 'adm:sync')]] } });
}

// =========================================================
// 📅 Davomat: kelmaganlar + bugungi menejer izohlari
// =========================================================
const hm = (iso: string) => new Date(new Date(iso).getTime() + TZ).toISOString().slice(11, 16);
const firstName = (s: string) => String(s || '').split(' ')[0];
// Izoh manbasi: bot orqali "[Bot · Ism]", ustoz vazifasi "[Ustoz Ism]", aks holda Edutizim'da yozgan menejer
function noteOf(c: any) {
  const t = String(c?.text || '');
  let m = /^\[Bot · ([^\]]+)\]\s*/.exec(t);
  if (m) return { who: m[1], via: '🤖 bot orqali', text: t.slice(m[0].length), at: c.at };
  m = /^\[Ustoz ([^\]]+)\]\s*/.exec(t);
  if (m) return { who: m[1], via: '👩‍🏫 ustoz (bot)', text: t.slice(m[0].length), at: c.at };
  return { who: c?.by || '—', via: '🗂 Edutizim', text: t, at: c.at };
}
const noteLine = (c: any, max = 110) => { const n = noteOf(c); return `💬 <b>${esc(n.who)}</b> · ${n.via} · ${n.at ? `${dmy(new Date(n.at).getTime())} ${hm(n.at)}` : ''}\n      <i>${esc(n.text.slice(0, max))}</i>`; };
async function sendLong(chatId: number, text: string, extra: Record<string, unknown> = {}) {
  const parts: string[] = [];
  let cur = '';
  for (const line of text.split('\n')) {
    if ((cur + '\n' + line).length > 3800) { parts.push(cur); cur = line; } else cur = cur ? cur + '\n' + line : line;
  }
  if (cur) parts.push(cur);
  for (let i = 0; i < parts.length; i++) await send(chatId, parts[i], i === parts.length - 1 ? extra : {});
}

// 📊 Animatsiyali davomat (Mini App): Toq va Juft kunlar alohida
async function attAppRow(): Promise<any[]> {
  const url = await getSetting<string>('eduAttendanceAppUrl', '');
  // Moliyachiga — faqat kassa (davomat ko'rinmaydi)
  if (role() === 'finance') return url ? [[{ text: '💰 Kassa (Mini App)', web_app: { url: `${url.split('#')[0]}#kassa` } }]] : [];
  return url ? [[{ text: '📊 Davomat: Toq / Juft (animatsiya)', web_app: { url } }]] : [];
}
// Filial bo'yicha Edutizim chaqiruvi: bitta filial yoki hammasi (ketma-ket, har qatorga filial nomi)
async function eduByBranch(action: string, body: Record<string, unknown>, branch: string | null) {
  const brs = await finBranches();
  if (branch || brs.length < 2) return edu(action, branch ? { ...body, branchId: branch } : body);
  const rows: any[] = []; const errs: string[] = [];
  for (const b of brs) {
    const r = await edu(action, { ...body, branchId: b.id });
    if (r?.ok) (r.rows || []).forEach((x: any) => rows.push({ ...x, _br: brShort(b.name).replace(/^Qarshi\s+/i, '') }));
    else errs.push(`${brShort(b.name)}: ${r?.error || 'xato'}`);
  }
  return rows.length || !errs.length ? { ok: true, rows, warn: errs.join('; ') } : { ok: false, error: errs.join('; ') };
}
async function attendanceView(chatId: number, day: 'today' | 'yesterday' = 'today', branch?: string | null) {
  await typing(chatId);
  const b = branch !== undefined ? branch : await viewBranch();
  const d0 = dayStart(Date.now()) - (day === 'yesterday' ? DAY : 0);
  // Edutizim sana filtri kun bo'yicha keng — aniq dars kunini lessonDate bo'yicha ajratamiz
  const ymd = new Date(d0 + TZ).toISOString().slice(0, 10);
  const r = await eduByBranch('absences', { fromDate: `${ymd}T00:00:00.000Z`, toDate: `${ymd}T23:59:59.999Z` }, b);
  if (!r.ok) return void send(chatId, `⚠️ Edutizim: ${esc(r.error)}`, { reply_markup: { inline_keyboard: await brRow('att', b) } });
  const seen = new Set<string>();
  const rows = (r.rows || []).filter((x: any) => !x.lessonDate || String(x.lessonDate).slice(0, 10) === ymd).filter((x: any) => { const k = `${x.studentId}|${x.groupId}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a: any, b: any) => (a.manager || '').localeCompare(b.manager || '') || a.name.localeCompare(b.name));
  const label = `${day === 'today' ? 'Bugun' : 'Kecha'} · ${dmy(d0)}${await brTitle(b)}`;
  const nav = [ib(day === 'today' ? '• Bugun' : 'Bugun', 'att:today'), ib(day === 'yesterday' ? '• Kecha' : 'Kecha', 'att:yesterday')];
  const appRow = [...(await brRow('att' + (day === 'yesterday' ? 'y' : ''), b)), ...(await attAppRow())];
  if (!rows.length) return void send(chatId, `📅 <b>Davomat · ${label}</b>\n\n✅ Kelmagan o‘quvchi yo‘q (yoki davomat hali belgilanmagan).`, { reply_markup: { inline_keyboard: [nav, ...appRow] } });
  const cm = await edu('commentsFor', { studentIds: rows.map((x: any) => x.studentId) });
  const comments = cm.comments || {};
  const todayNote = (sid: string) => (comments[sid] || []).find((c: any) => new Date(c.at).getTime() >= d0);
  const unr = rows.filter((x: any) => x.state === 'unreasonable').length;
  const done = rows.filter((x: any) => todayNote(x.studentId)).length;
  const byMgr = new Map<string, { n: number; done: number }>();
  rows.forEach((x: any) => { const k = x.manager || '—'; const v = byMgr.get(k) || { n: 0, done: 0 }; v.n++; if (todayNote(x.studentId)) v.done++; byMgr.set(k, v); });
  const mgrLines = [...byMgr.entries()].map(([k, v]) => `👤 ${esc(k)}: ${v.done}/${v.n} ${v.done === v.n ? '✅' : '⏳'}`).join('\n');
  const list = rows.map((x: any, i: number) => {
    const n = todayNote(x.studentId);
    return `<b>${i + 1}. ${x.state === 'unreasonable' ? '🔴' : '🟡'} ${esc(x.name)}</b> · ${esc(x.phone)}${x._br ? ` · 🏫 ${esc(x._br)}` : ''}\n   ${esc(x.group)} · ${esc(firstName(x.teacher))}${x.balance < 0 ? ` · 💳 ${sum(x.balance)}` : ''}\n   ` +
      (n ? noteLine(n) : `⚠️ bugun izoh yo‘q · mas’ul: ${esc(x.manager || '—')}${(comments[x.studentId] || [])[0] ? `\n   <i>oxirgi: ${esc(noteOf(comments[x.studentId][0]).who)} · ${dmy(new Date(comments[x.studentId][0].at).getTime())}</i>` : ''}`);
  }).join('\n');
  await setSession(chatId, 'att', { day, list: rows.map((x: any) => ({ id: x.studentId, name: x.name, phone: x.phone })) });
  const pending = rows.map((x: any, i: number) => ({ x, i })).filter(({ x }: any) => !todayNote(x.studentId)).slice(0, 24);
  const btns = pending.map(({ x, i }: any) => ib(`✍️ ${i + 1}. ${x.name.slice(0, 22)}`, `ac:${i}`));
  const kbRows: any[] = [nav, ...appRow];
  for (let i = 0; i < btns.length; i += 2) kbRows.push(btns.slice(i, i + 2));
  await sendLong(chatId,
    `📅 <b>Davomat · ${label}</b>\n\n❌ Kelmaganlar: <b>${rows.length}</b> (🔴 sababsiz ${unr} · 🟡 sababli ${rows.length - unr})\n📞 Menejer izohi: <b>${done}/${rows.length}</b>\n${mgrLines}\n\n${list}` +
    (pending.length ? '\n\n✍️ Gaplashgach izoh yozish uchun o‘quvchini tanlang 👇' : '\n\n✅ Hammasiga izoh yozilgan!'),
    { reply_markup: { inline_keyboard: kbRows } });
}

async function commentHistory(chatId: number, st: any) {
  await typing(chatId);
  const cm = (await edu('commentsFor', { studentIds: [st.id], limit: 15 })).comments || {};
  const list = cm[st.id] || [];
  await sendLong(chatId, `💬 <b>Izohlar tarixi</b> · ${esc(st.name)}${st.phone ? ' · ' + esc(st.phone) : ''}\n<i>Edutizim kartasidagi oxirgi ${list.length} ta izoh</i>\n\n${list.map((c: any) => noteLine(c, 400)).join('\n\n') || 'Hali izoh yo‘q.'}`,
    { reply_markup: { inline_keyboard: [[ib('✍️ Izoh yozish', 'fnw')]] } });
  await setSession(chatId, 'hist', { st });
}


// =========================================================
// 📩 Qarzdorlarga SMS (Edutizim SMS integratsiyasi orqali) — faqat top menejer
// =========================================================
const DEFAULT_SMS = 'Assalomu alaykum, {ism}! Registan LC: hisobingizda {qarz} qarzdorlik bor. Iltimos, to‘lovni bugun amalga oshiring. Rahmat!';
const fillSms = (t: string, st: any) => String(t)
  .replace(/\{(ism|name|fio)\}/gi, st.name || '')
  .replace(/\{(qarz|balance|debt|summa)\}/gi, sum(Math.abs(Math.min(0, Number(st.balance) || 0))));
const smsLen = (t: string) => { const n = t.length; return n <= 160 ? 1 : Math.ceil(n / 153); };

async function smsStart(chatId: number, preset: any[] | null = null) {
  if (role() !== 'top') return void send(chatId, '⛔ SMS yuborish faqat top menejer uchun.', { reply_markup: menu() });
  if (preset) { await setSession(chatId, 'sms', { list: preset, aud: 'one' }); return smsAskTo(chatId); }
  await typing(chatId);
  const all = (await allBalances()).filter(x => x.balance < 0);
  const act = all.filter(x => x.active);
  const cnt = (l: any[]) => l.length;
  await setSession(chatId, 'sms', {});
  await send(chatId, `📩 <b>Qarzdorlarga SMS</b> (Edutizim orqali)\n\nKimlarga yuboramiz?`, { reply_markup: { inline_keyboard: [
    [ib(`✅ Aktiv qarzdorlar (${cnt(act)})`, 'sma:act')],
    [ib(`🔴 Aktiv, qarz ≥ 500 ming (${cnt(act.filter(x => x.balance <= -500000))})`, 'sma:act500')],
    [ib(`🔴 Aktiv, qarz ≥ 1 mln (${cnt(act.filter(x => x.balance <= -1000000))})`, 'sma:act1m')],
    [ib(`📋 Barcha qarzdorlar, ketganlar bilan (${cnt(all)})`, 'sma:all')],
    [ib('❌ Bekor', 'x')]
  ] } });
}
async function smsPickAudience(chatId: number, aud: string) {
  const all = (await allBalances()).filter(x => x.balance < 0);
  const list = (aud === 'all' ? all : all.filter(x => x.active)).filter(x => aud === 'act500' ? x.balance <= -500000 : aud === 'act1m' ? x.balance <= -1000000 : true)
    .sort((a, b) => a.balance - b.balance).slice(0, 500).map(x => ({ id: x.id, name: x.name, balance: x.balance }));
  if (!list.length) return void send(chatId, 'Bu guruhda qarzdor yo‘q.', { reply_markup: menu() });
  await setSession(chatId, 'sms', { list, aud });
  return smsAskTo(chatId);
}
async function smsAskTo(chatId: number) {
  const s = await getSession(chatId);
  await send(chatId, `👥 Qabul qiluvchilar: <b>${s.data.list.length}</b> ta o‘quvchi\n\nSMS kimga borsin?`, { reply_markup: { inline_keyboard: [
    [ib('👨‍👩‍👧 Ota-onaga', 'smt:parent'), ib('🧑‍🎓 O‘quvchiga', 'smt:student')], [ib('👥 Ikkalasiga', 'smt:both')]
  ] } });
}
async function smsAskText(chatId: number) {
  const meta = await edu('smsMeta');
  if (!meta.ok) return void send(chatId, `⚠️ Edutizim SMS: ${esc(meta.error)}`, { reply_markup: menu() });
  if (!(meta.integrations || []).length) return void send(chatId, '⚠️ Edutizim’da faol SMS integratsiyasi yo‘q (Sozlamalar → Integratsiyalar).', { reply_markup: menu() });
  const tpls = (meta.templates || []).filter((t: any) => /qarz|to.?lov|mablag|minus|hisob/i.test(`${t.name} ${t.content}`)).slice(0, 8);
  const s = await getSession(chatId);
  await setSession(chatId, 'sms', { ...s.data, tpls, integrations: meta.integrations, devices: meta.devices || [] });
  const rows = tpls.map((t: any, i: number) => [ib(`📄 ${String(t.name || t.content).slice(0, 40)}`, `smx:${i}`)]);
  rows.unshift([ib('⭐ Standart: ism + qarz summasi', 'smx:def')]);
  rows.push([ib('✍️ O‘z matnimni yozaman', 'smx:own')]);
  await send(chatId, `📝 SMS matnini tanlang.\n<i>Matnda {ism} va {qarz} har bir o‘quvchiga alohida qo‘yiladi.</i>\n\n⭐ Standart:\n<code>${esc(DEFAULT_SMS)}</code>`, { reply_markup: { inline_keyboard: rows } });
}
async function smsPreview(chatId: number, text: string) {
  const s = await getSession(chatId);
  const d: any = { ...s.data, text };
  const integ = d.integrations || [];
  if (!d.integrationId && integ.length > 1) {
    await setSession(chatId, 'sms', d);
    return void send(chatId, '📡 Qaysi SMS xizmati orqali?', { reply_markup: { inline_keyboard: integ.map((x: any, i: number) => [ib(`📡 ${x.name}`, `smi:${i}`)]) } });
  }
  if (!d.integrationId) d.integrationId = integ[0]?.id;
  await setSession(chatId, 'sms_confirm', d);
  const sample = fillSms(text, d.list[0]);
  const parts = smsLen(sample);
  const mult = d.to === 'both' ? 2 : 1;
  const iname = (integ.find((x: any) => x.id === d.integrationId) || {}).name || '';
  await send(chatId,
    `📩 <b>SMS — tasdiqlash</b>\n\n👥 O‘quvchilar: <b>${d.list.length}</b> · ${d.to === 'parent' ? '👨‍👩‍👧 ota-onasiga' : d.to === 'both' ? '👥 o‘quvchi va ota-onasiga' : '🧑‍🎓 o‘zlariga'}\n📡 ${esc(iname)}\n📏 Taxminan <b>${d.list.length * mult * parts}</b> ta SMS (${parts} qism)\n\n<b>Namuna</b> (${esc(d.list[0].name)}):\n<i>${esc(sample)}</i>` +
    (d.list.length > 1 ? `\n\nRo‘yxat boshi: ${d.list.slice(0, 5).map((x: any) => esc(x.name)).join(', ')}${d.list.length > 5 ? '…' : ''}` : ''),
    { reply_markup: { inline_keyboard: [[ib(`✅ Yuborish (${d.list.length})`, 'smok'), ib('❌ Bekor', 'x')]] } });
}
async function smsSend(chatId: number, from: any) {
  const s = await getSession(chatId);
  if (s.step !== 'sms_confirm') return void send(chatId, s.step === 'sms_busy' ? '⏳ Yuborilmoqda…' : 'Amal eskirgan.', { reply_markup: menu() });
  const d = s.data;
  await setSession(chatId, 'sms_busy', {});
  await send(chatId, `⏳ ${d.list.length} ta o‘quvchiga SMS yuborilmoqda…`);
  const personal = /\{(ism|name|fio|qarz|balance|debt|summa)\}/i.test(d.text);
  const by = from?.username ? '@' + from.username : (from?.first_name || '');
  const r = await edu('sendSms', personal
    ? { asTg: chatId, messages: d.list.map((x: any) => ({ studentId: x.id, content: fillSms(d.text, x) })), to: d.to, integrationId: d.integrationId, by }
    : { asTg: chatId, studentIds: d.list.map((x: any) => x.id), content: d.text, to: d.to, integrationId: d.integrationId, by });
  await setSession(chatId, null);
  if (r.sent) await sticker(chatId, 'bajarildi');
  await send(chatId, r.sent ? `✅ SMS yuborildi: <b>${r.sent}</b>${r.failed ? ` · ⚠️ xato: ${r.failed}\n${esc((r.errors || []).join('; '))}` : ''}` : `⚠️ SMS yuborilmadi: ${esc((r.errors || [r.error]).join('; '))}`, { reply_markup: menu() });
  if (r.sent) await notifyOthers(`📩 Qarzdorlarga SMS: ${r.sent} ta${r.failed ? ` (xato ${r.failed})` : ''} · ${esc(by)}`, from?.id);
}


// =========================================================
// 🔔 Kassa qo'ng'iroqchalari va 💲 narx nazorati (faqat top)
// =========================================================
async function bellsView(chatId: number) {
  await typing(chatId);
  const r = await edu('bells');
  if (!r.ok) return void send(chatId, `⚠️ Edutizim: ${esc(r.error)}`, { reply_markup: menu() });
  const list = r.bells || [];
  if (!list.length) return void send(chatId, '🔔 Kassada qo‘ng‘iroqcha yo‘q — hammasi toza ✅', { reply_markup: menu() });
  await setSession(chatId, 'bells', { list });
  const price = list.filter((b: any) => b.type === 'price'), left = list.filter((b: any) => b.type === 'left');
  const L = (b: any) => list.indexOf(b) + 1;
  const txt = `🔔 <b>Kassa qo‘ng‘iroqchalari: ${list.length}</b>\n` +
    (price.length ? `\n💲 <b>Narxi o‘zgarganlar (${price.length})</b>\n${price.map((b: any) => `${L(b)}. ${esc(b.name)} · ${esc(b.group)}\n   ${sum(b.oldPrice)} → <b>${sum(b.newPrice)}</b>`).join('\n')}\n` : '') +
    (left.length ? `\n🚪 <b>Guruhdan chiqqanlar (${left.length})</b>\n${left.map((b: any) => `${L(b)}. ${esc(b.name)} · ${esc(b.group)}${b.leftAt ? ` · ${dmy(new Date(b.leftAt).getTime())}` : ''}${b.reason ? `\n   <i>${esc(String(b.reason).slice(0, 60))}</i>` : ''}`).join('\n')}\n` : '') +
    `\nTekshirib, to‘g‘ri bo‘lsa tozalang; narx xato o‘zgargan bo‘lsa — eski narxga qaytaring 👇`;
  const btns = list.slice(0, 30).map((b: any, i: number) => ib(`${b.type === 'price' ? '💲' : '🚪'} ${i + 1}. ${b.name.slice(0, 20)}`, `bl:${i}`));
  const rows: any[] = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  if (role() === 'top') rows.push([ib('🧹 Hammasini tozalash', 'bda')]);
  await sendLong(chatId, txt, { reply_markup: { inline_keyboard: rows } });
}
async function bellDetail(chatId: number, i: number) {
  const s = await getSession(chatId);
  const b = s.data.list?.[i];
  if (!b) return bellsView(chatId);
  const rows: any[] = role() === 'top' ? [[ib('✅ To‘g‘ri — tozalash', `bd:${i}`)]] : [];
  if (role() === 'top' && b.type === 'price' && b.oldPrice) rows.push([ib(`↩️ Eski narxga qaytarish (${sum(b.oldPrice)})`, `bo:${i}`)]);
  rows.push([ib('⬅️ Ro‘yxatga', 'bls')]);
  await send(chatId, `${b.type === 'price' ? '💲 <b>Narx o‘zgargan</b>' : '🚪 <b>Guruhdan chiqqan</b>'}\n\n👤 ${esc(b.name)} · ${esc(b.phone)}\n👥 ${esc(b.group)}` +
    (b.type === 'price' ? `\n💲 ${sum(b.oldPrice)} → <b>${sum(b.newPrice)}</b>` : `${b.leftAt ? `\n📆 Chiqqan: ${dmy(new Date(b.leftAt).getTime())}` : ''}${b.reason ? `\n📝 ${esc(b.reason)}` : ''}`), { reply_markup: { inline_keyboard: rows } });
}
async function bellAction(chatId: number, i: number, revert: boolean, from: any) {
  const s = await getSession(chatId);
  const b = s.data.list?.[i];
  if (!b) return bellsView(chatId);
  const by = from?.username ? '@' + from.username : (from?.first_name || '');
  if (revert) {
    const r = await edu('changePrice', { asTg: chatId, studentId: b.studentId, groupId: b.groupId, price: b.oldPrice, by });
    if (!r.ok) return void send(chatId, `⚠️ Narx qaytarilmadi: ${esc(r.error)}`, { reply_markup: menu() });
  }
  const d = await edu('bellDelete', { asTg: chatId, id: b.id, by });
  await send(chatId, d.ok ? `✅ ${revert ? `Narx ${sum(b.oldPrice)} ga qaytarildi va q` : 'Q'}o‘ng‘iroqcha tozalandi: ${esc(b.name)}` : `⚠️ Tozalanmadi: ${esc(d.error)}`, { reply_markup: menu() });
  if (revert) await notifyOthers(`↩️ Narx qaytarildi: ${esc(b.name)} · ${esc(b.group)} · ${sum(b.newPrice)} → ${sum(b.oldPrice)} · ${esc(by)}`, from?.id);
  return bellsView(chatId);
}
async function bellsClearAll(chatId: number, from: any) {
  const s = await getSession(chatId);
  const list = s.data.list || [];
  let ok = 0;
  for (const b of list) if ((await edu('bellDelete', { asTg: chatId, id: b.id, by: from?.first_name || '' })).ok) ok++;
  await send(chatId, `🧹 Tozalandi: ${ok}/${list.length}`, { reply_markup: menu() });
}

let auditCache: { at: number; rows: any[] } | null = null;
async function priceGroups(force = false) {
  if (!force && auditCache && Date.now() - auditCache.at < 300_000) return auditCache.rows;
  const r = await edu('priceAudit');
  if (!r.ok) throw new Error(r.error || 'Edutizim xatosi');
  const by = new Map<string, any>();
  for (const x of r.rows || []) {
    const g = by.get(x.groupId) || { groupId: x.groupId, group: x.group, teacher: x.teacher, expected: x.expected, coursePrice: x.coursePrice, size: x.groupSize, normCount: x.normCount, rows: [] };
    g.rows.push(x); by.set(x.groupId, g);
  }
  auditCache = { at: Date.now(), rows: [...by.values()].sort((a, b) => b.rows.length - a.rows.length) };
  return auditCache.rows;
}
async function priceView(chatId: number, force = false) {
  await typing(chatId);
  await send(chatId, '⏳ Narxlar tekshirilmoqda (20–30 soniya)…');
  let groups: any[];
  try { groups = await priceGroups(force); } catch (e) { return void send(chatId, `⚠️ ${esc((e as Error).message)}`, { reply_markup: menu() }); }
  const total = groups.reduce((a, g) => a + g.rows.length, 0);
  if (!total) return void send(chatId, '💲 Barcha aktiv o‘quvchilar guruh narxida ✅', { reply_markup: menu() });
  const lines = groups.map((g, gi) => `<b>${gi + 1}. ${esc(g.group)}</b> · ${esc(firstName(g.teacher))}\n   me’yor: <b>${sum(g.expected)}</b> (${g.normCount}/${g.size})${g.coursePrice ? ` · kurs: ${sum(g.coursePrice)}` : ''}${g.normCount * 2 <= g.size ? ' · ⚠️ me’yor aniq emas' : ''}\n` +
    g.rows.map((x: any) => `   • ${esc(x.name)} — ${sum(x.price)} (${x.price > g.expected ? '+' : '−'}${sum(Math.abs(x.price - g.expected))})${x.discount ? ' 🏷' : ''}`).join('\n')).join('\n');
  const btns = groups.slice(0, 30).map((g, gi) => ib(`👥 ${gi + 1}. ${g.group.slice(0, 22)} (${g.rows.length})`, `pgr:${gi}`));
  const rows: any[] = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  rows.push([ib('🔄 Qayta tekshirish', 'prf')]);
  await sendLong(chatId, `💲 <b>Narx nazorati</b>\nGuruhdoshlaridan boshqa narxda o‘qiyotganlar: <b>${total}</b> ta (${groups.length} guruh)\n<i>Me’yor — guruhda ko‘pchilik to‘laydigan narx. 🏷 — ismida chegirma belgisi bor. Eski narxda qolganlar ataylab bo‘lishi mumkin — tekshirib to‘g‘irlang.</i>\n\n${lines}`, { reply_markup: { inline_keyboard: rows } });
}
async function priceGroupView(chatId: number, gi: number) {
  const g = (await priceGroups())[gi];
  if (!g) return priceView(chatId);
  const canFix = role() === 'top';
  const rows: any[] = canFix ? g.rows.slice(0, 30).map((x: any, si: number) => [ib(`${si + 1}. ${x.name.slice(0, 20)}: ${sum(x.price)} → ${sum(g.expected)}`, `pfx:${gi}:${si}`)]) : [];
  if (canFix && g.coursePrice && g.coursePrice !== g.expected) rows.push([ib(`Kurs narxiga (${sum(g.coursePrice)}) hammasini`, `pgc:${gi}`)]);
  if (canFix) rows.push([ib(`✅ Hammasini me’yorga (${sum(g.expected)})`, `pga:${gi}`)]);
  rows.push([ib('⬅️ Ro‘yxatga', 'prl')]);
  await send(chatId, `👥 <b>${esc(g.group)}</b> · ${esc(g.teacher)}\nMe’yor: <b>${sum(g.expected)}</b> (${g.normCount}/${g.size} o‘quvchi)${g.coursePrice ? ` · kurs narxi: ${sum(g.coursePrice)}` : ''}\n\n${canFix ? 'O‘quvchini bosib narxini to‘g‘irlang 👇' : g.rows.map((x: any) => `• ${esc(x.name)}: ${sum(x.price)}`).join('\n') + '\n\n<i>Narxni faqat top menejer o‘zgartiradi.</i>'}`, { reply_markup: { inline_keyboard: rows } });
}
async function priceConfirm(chatId: number, gi: number, si: number | 'all', target: 'norm' | 'course') {
  const g = (await priceGroups())[gi];
  if (!g) return priceView(chatId);
  const price = target === 'course' ? g.coursePrice : g.expected;
  const list = si === 'all' ? g.rows : [g.rows[si]].filter(Boolean);
  await setSession(chatId, 'price_fix', { items: list.map((x: any) => ({ studentId: x.studentId, groupId: x.groupId, name: x.name, from: x.price })), price, group: g.group });
  await send(chatId, `💲 <b>Tasdiqlash</b>\n👥 ${esc(g.group)}\n${list.map((x: any) => `• ${esc(x.name)}: ${sum(x.price)} → <b>${sum(price)}</b>`).join('\n')}\n\nEdutizim’da narx darhol o‘zgaradi.`, { reply_markup: { inline_keyboard: [[ib(`✅ Ha, o‘zgartirish (${list.length})`, 'pok'), ib('❌ Yo‘q', 'x')]] } });
}
async function priceApply(chatId: number, from: any) {
  const s = await getSession(chatId);
  if (s.step !== 'price_fix') return void send(chatId, 'Amal eskirgan.', { reply_markup: menu() });
  await setSession(chatId, null);
  const by = from?.username ? '@' + from.username : (from?.first_name || '');
  let ok = 0; const errs: string[] = [];
  for (const x of s.data.items) { const r = await edu('changePrice', { asTg: chatId, studentId: x.studentId, groupId: x.groupId, price: s.data.price, by }); r.ok ? ok++ : errs.push(`${x.name}: ${r.error}`); }
  auditCache = null;
  if (ok) await sticker(chatId, 'bajarildi');
  await send(chatId, `${ok ? '✅' : '⚠️'} Narx o‘zgartirildi: <b>${ok}/${s.data.items.length}</b> → ${sum(s.data.price)}${errs.length ? `\n${esc(errs.slice(0, 3).join('\n'))}` : ''}`, { reply_markup: menu() });
  if (ok) await notifyOthers(`💲 Narx to‘g‘rilandi: ${esc(s.data.group)} · ${ok} ta → ${sum(s.data.price)} · ${esc(by)}`, from?.id);
}


// =========================================================
// 🆕 Yangi talabalar va 🎧 menejerlar konversiyasi
// =========================================================
const normN = (x: string) => String(x || '').toLowerCase().replace(/[ʻʼ‘’'`]/g, '').replace(/\s+/g, ' ').trim();
function myManager(r: any) {
  const u = me();
  return (r.managers || []).find((m: any) => (u?.employee_id && m.id === u.employee_id) || normN(m.name) === normN(u?.full_name));
}
const periodKb = (cb: string, which: string) => [ib(which === 'm' ? '• Bu oy' : 'Bu oy', `${cb}:m`), ib(which === 'pm' ? '• O‘tgan oy' : 'O‘tgan oy', `${cb}:pm`)];

// Asosiy akkaunt ko'rmaydigan filial (Imperial): yangi talabalar sinxronlangan bazadan (newDate shu oyda)
async function newStudentsSynced(which: string, branch: string) {
  const mr = monthRange(which);
  const out: any[] = [];
  for (let from = 0; from < 40000; from += 1000) {
    const { data } = await admin.from('crm_edu_students').select('id,full_name,phone,groups,nd:data->>newDate,ad:data->>archiveDate,st:data->>_state,sts:data->_states,br:data->_branch->>id,mod:data->moderator->>fullName,gl:data->groupsList').range(from, from + 999);
    for (const r of (data || []) as any[]) {
      const sts = (r.sts ?? r.data?._states) || {}, br = r.br ?? r.data?._branch?.id;
      if (!(sts[branch] || br === branch)) continue;
      const nd = Date.parse(String(r.nd ?? r.data?.newDate ?? ''));
      if (!(nd >= mr.from && nd <= mr.to)) continue;
      const st = sts[branch] || (r.st ?? r.data?._state);
      const gl = (r.gl ?? r.data?.groupsList) || [];
      out.push({ id: r.id, name: r.full_name, phone: r.phone || '', date: new Date(nd).toISOString(), group: gl[0]?.name || r.groups || '', teacher: '', manager: r.mod ?? r.data?.moderator?.fullName ?? '—', state: st === 'active' || st === 'new' ? 'active' : 'left', leftAt: r.ad ?? r.data?.archiveDate ?? null });
    }
    if (!data || data.length < 1000) break;
  }
  return { ok: true, newStudents: out.sort((a, b) => b.date.localeCompare(a.date)), label: `${mr.label} (${dmy(mr.from)}–${dmy(mr.to)})` };
}
let mainBrCache: { at: number; id: string | null } | null = null;
async function mainBranchId() {
  if (mainBrCache && Date.now() - mainBrCache.at < 3600_000) return mainBrCache.id;
  const id = (await edu('kassaMeta').catch(() => null))?.branch?.id || null;
  if (id) mainBrCache = { at: Date.now(), id };
  return id;
}
// Ma'lumot qismi — bot (newStudentsView) va ilova uchun bitta. Servis menejer — faqat o'ziga biriktirilganlar
async function newStudentsData(which: string, b: string | null) {
  // Globus (asosiy akkaunt) — Edutizim hisoboti; boshqa filial — sinxron baza
  const mainBr = await mainBranchId();
  let r: any = b && b !== mainBr ? await newStudentsSynced(which, b) : await teacherReport(which);
  if (!b && r.ok) {
    // Hammasi: asosiy filial hisobotiga boshqa filiallar (sinxron bazadan) qo'shiladi
    const extra: any[] = [];
    for (const x of (await finBranches()).filter(y => y.id !== mainBr)) { const e = await newStudentsSynced(which, x.id); extra.push(...e.newStudents); }
    if (extra.length) { const ids = new Set((r.newStudents || []).map((x: any) => x.id)); r = { ...r, newStudents: [...(r.newStudents || []), ...extra.filter(x => !ids.has(x.id))] }; }
  }
  if (!r.ok) return { ok: false as const, error: String(r.error || 'Edutizim javob bermadi') };
  const all: any[] = r.newStudents || [];
  const svc = role() === 'service';
  const m = svc ? myManager(r) : null;
  const list = svc ? all.filter((x: any) => m && x.managerId === m.id) : all;
  const byM = new Map<string, number>();
  if (!svc) list.forEach((x: any) => byM.set(x.manager, (byM.get(x.manager) || 0) + 1));
  return { ok: true as const, label: String(r.label || ''), total: all.length, svc, list, byManager: [...byM.entries()].sort((a, b) => b[1] - a[1]) };
}
async function newStudentsView(chatId: number, which: string = 'm', branch?: string | null) {
  await typing(chatId);
  const b = branch !== undefined ? branch : await viewBranch();
  const D = await newStudentsData(which, b);
  if (!D.ok) return void send(chatId, `⚠️ ${esc(D.error)}`, { reply_markup: menu() });
  const list = D.list;
  let head = `🆕 <b>Yangi talabalar · ${D.label}</b>${await brTitle(b)}\nMarkazga birinchi marta qo‘shilganlar: <b>${D.total}</b>`;
  if (D.svc) head += `\n👤 Sizga biriktirilganlar: <b>${list.length}</b>`;
  else if (D.byManager.length) head += '\n' + D.byManager.map(([k, v]) => `🎧 ${esc(k)}: ${v}`).join(' · ');
  const act = list.filter((x: any) => x.state === 'active'), gone = list.filter((x: any) => x.state !== 'active');
  head += `\n\n✅ Hozir o‘qiyapti: <b>${act.length}</b> · 🚪 Ketgan: <b>${gone.length}</b>${list.length ? ` · qolish darajasi: <b>${Math.round((act.length / list.length) * 100)}%</b>` : ''}`;
  const mgrTag = (x: any) => (role() !== 'service' ? ` · 🎧 ${esc(firstName(x.manager))}` : '');
  const actLines = act.slice(0, 100).map((x: any, i: number) => `${i + 1}. <b>${esc(x.name)}</b> · ${esc(x.phone)}\n   🗓 ${dmy(new Date(x.date).getTime())} · ${esc(x.group)} · ${esc(firstName(x.teacher))}${mgrTag(x)}`).join('\n');
  const goneLines = gone.slice(0, 100).map((x: any, i: number) => `${i + 1}. <b>${esc(x.name)}</b> · ${esc(x.phone)}\n   🗓 ${dmy(new Date(x.date).getTime())} → 🚪 ${x.leftAt ? dmy(new Date(x.leftAt).getTime()) : '—'} · ${esc(x.leftGroup || x.firstGroup || x.group)}${mgrTag(x)}${x.reason ? `\n   <i>${esc(String(x.reason).slice(0, 70))}</i>` : ''}`).join('\n');
  await sendLong(chatId,
    `${head}\n\n✅ <b>Hozir o‘qiyotganlar (${act.length})</b>\n${actLines || '—'}${act.length > 100 ? `\n… yana ${act.length - 100}` : ''}\n\n🚪 <b>Ketganlar (${gone.length})</b>\n${goneLines || '—'}${gone.length > 100 ? `\n… yana ${gone.length - 100}` : ''}`,
    { reply_markup: { inline_keyboard: [...(await brRow('nst', b)), ...monthKb('nst', which)] } });
}

async function managersView(chatId: number, which: string = 'm') {
  await typing(chatId);
  const r = await teacherReport(which);
  if (!r.ok) return void send(chatId, `⚠️ ${esc(r.error)}`, { reply_markup: menu() });
  const ms = r.managers || [];
  const lines = ms.map((m: any, i: number) => `<b>${i + 1}. ${esc(m.name)}</b>\n   🆕 yangi: <b>${m.newStudents}</b> · 🔁 konversiya: <b>${m.conversion ?? '—'}%</b> (${m.converted}/${m.trials}) · ➖ ketgan: ${m.left}`).join('\n');
  const c = r.center || {};
  await send(chatId, `🎧 <b>Menejerlar · ${r.label}</b>\n\n🏫 Markaz: 🆕 ${c.newStudents ?? (r.newStudents || []).length} yangi · 🔁 ${c.conversion ?? '—'}% (${c.converted}/${c.trials})\n\n${lines || 'Ma’lumot yo‘q.'}\n\n<i>Konversiya — menejerga biriktirilgan, sinov darsiga kelgan o‘quvchilardan shu oy guruhga qo‘shilganlar ulushi.</i>`,
    { reply_markup: { inline_keyboard: [...monthKb('mgv', which), [ib('🆕 Yangi talabalar ro‘yxati', `nst:${which}`)]] } });
}

async function managerMyStats(chatId: number, which: string = 'm') {
  await typing(chatId);
  const r = await teacherReport(which);
  if (!r.ok) return void send(chatId, `⚠️ ${esc(r.error)}`, { reply_markup: menu() });
  const m = myManager(r);
  if (!m) return void send(chatId, `ℹ️ ${r.label} uchun sizga biriktirilgan ma’lumot topilmadi (Edutizim’dagi ismingiz botdagi bilan mos kelishi kerak: ${esc(me()?.full_name || '')}).`, { reply_markup: { inline_keyboard: monthKb('mys', which) } });
  const ms = (r.managers || []).filter((x: any) => x.conversion !== null).sort((a: any, b: any) => (b.conversion ?? 0) - (a.conversion ?? 0));
  const rank = ms.findIndex((x: any) => x.id === m.id) + 1;
  const mine = (r.newStudents || []).filter((x: any) => x.managerId === m.id);
  await send(chatId,
    `📊 <b>Mening natijam · ${r.label}</b>\n👤 ${esc(m.name)}\n\n🔁 <b>Konversiya: ${m.conversion ?? '—'}%</b> (${m.converted}/${m.trials})\n<i>Sinov darsiga kelganlardan guruhga qo‘shilganlar</i>${rank ? `\n🏅 Menejerlar orasida: ${rank}/${ms.length}` : ''}\n\n🆕 Yangi talabalar: <b>${m.newStudents}</b> (hozir o‘qiyapti: ${mine.filter((x: any) => x.state === 'active').length})\n➖ Ketganlar: ${m.left}\n🏫 Markaz konversiyasi: ${r.center?.conversion ?? '—'}%` +
    (mine.filter((x: any) => x.state === 'active').length ? `\n\n✅ <b>O‘qiyotganlar:</b>\n${mine.filter((x: any) => x.state === 'active').slice(0, 25).map((x: any) => `• ${esc(x.name)} · ${esc(x.group)} · ${dmy(new Date(x.date).getTime())}`).join('\n')}` : '') +
    (mine.filter((x: any) => x.state !== 'active').length ? `\n\n🚪 <b>Ketganlar:</b>\n${mine.filter((x: any) => x.state !== 'active').slice(0, 25).map((x: any) => `• ${esc(x.name)} · ${x.leftAt ? dmy(new Date(x.leftAt).getTime()) : '—'}${x.reason ? ` — <i>${esc(String(x.reason).slice(0, 50))}</i>` : ''}`).join('\n')}` : ''),
    { reply_markup: { inline_keyboard: monthKb('mys', which) } });
}


// =========================================================
// 🔑 Shaxsiy Edutizim akkaunti (izoh va amallar o'z nomidan tushadi)
// =========================================================
async function accountView(chatId: number) {
  const u = me();
  const phone = u?.phone || '';
  const st = phone ? await edu('accountStatus', { phone }) : { linked: false };
  await setSession(chatId, null);
  await send(chatId, `🔑 <b>Edutizim akkauntim</b>\n\n${st.linked ? `✅ Ulangan: <b>${esc(st.phone)}</b>\nBot orqali yozgan izohlaringiz va amallaringiz Edutizim’da <b>sizning nomingizdan</b> tushadi.` : `❌ Ulanmagan.\nHozir izohlaringiz umumiy akkauntdan “[Bot · ismingiz]” belgisi bilan yoziladi.`}\n\n<i>Parol faqat serverda saqlanadi, chatda qolmaydi.</i>`, {
    reply_markup: { inline_keyboard: [[ib(st.linked ? '🔄 Parolni yangilash' : '🔗 Akkauntni ulash', 'acl')], ...(st.linked ? [[ib('❌ Uzish', 'acu')]] : [])] }
  });
}
async function accountAskPhone(chatId: number) {
  const u = me();
  await setSession(chatId, 'acc_phone', {});
  await send(chatId, `📱 Edutizim’ga kiradigan telefon raqamingiz${u?.phone ? ` (odatda ${esc(u.phone)})` : ''}:`, { reply_markup: u?.phone ? kb([[u.phone], [B_CANCEL]]) : CANCEL_KB });
}
async function accountSave(chatId: number, s: Session, password: string, msgId?: number) {
  if (msgId) await tg(await token(), 'deleteMessage', { chat_id: chatId, message_id: msgId }).catch(() => {});
  await setSession(chatId, null);
  await typing(chatId);
  const r = await edu('linkAccount', { phone: s.data.phone, password, tgId: chatId, name: me()?.full_name || '' });
  if (!r.ok) return void send(chatId, `⚠️ Ulanmadi: ${esc(r.error)}\nTelefon va parolni tekshirib, qaytadan urinib ko‘ring: 🔑 Edutizim akkauntim`, { reply_markup: menu() });
  await sticker(chatId, 'bajarildi');
  await send(chatId, `✅ Edutizim akkauntingiz ulandi (${esc(s.data.phone)}). Endi izohlar sizning nomingizdan tushadi.\n🔒 Parol xabaringiz chatdan o‘chirildi.`, { reply_markup: menu() });
}

// ⚠️ Ketma-ket kelmayotganlar + oxirgi izoh (bot va Mini App uchun)
async function riskData(b: string | null) {
  const r = await eduByBranch('absenceRisk', { days: 21 }, b);
  if (!r.ok) return { ok: false as const, error: String(r.error || 'xato'), rows: [] as any[], cm: {} as Record<string, any[]> };
  const rows = (r.rows || []) as any[];
  const cm = rows.length ? (await edu('commentsFor', { studentIds: rows.map((x: any) => x.studentId), limit: 1 })).comments || {} : {};
  return { ok: true as const, error: '', rows, cm: cm as Record<string, any[]> };
}
async function riskView(chatId: number, branch?: string | null) {
  await typing(chatId);
  const b = branch !== undefined ? branch : await viewBranch();
  const r = await riskData(b);
  const br0 = await brRow('risk', b);
  if (!r.ok) return void send(chatId, `⚠️ Edutizim${await brTitle(b)}: ${esc(r.error)}`, { reply_markup: { inline_keyboard: br0 } });
  const rows = r.rows;
  if (!rows.length) return void send(chatId, `✅ Ketma-ket 2+ dars qoldirgan aktiv o‘quvchi yo‘q${await brTitle(b)}.`, { reply_markup: { inline_keyboard: br0 } });
  const red = rows.filter((x: any) => x.streak >= 3).length;
  await setSession(chatId, 'risk', { list: rows.map((x: any) => ({ id: x.studentId, name: x.name, phone: x.phone })) });
  const cm = r.cm;
  const list = rows.map((x: any, i: number) => `<b>${i + 1}. ${x.streak >= 3 ? '🔴' : '🟠'} ${esc(x.name)}</b>${x._br ? ` · 🏫 ${esc(x._br)}` : ''} — <b>${x.streak} dars</b> ketma-ket${x.unreasonable ? ` (sababsiz ${x.unreasonable})` : ''}\n   ${esc(x.group)} · ${esc(firstName(x.teacher))} · ${esc(x.phone)}\n   📆 ${x.dates.map((d: string) => dmy(new Date(d).getTime())).join(', ')} · mas’ul: ${esc(firstName(x.manager) || '—')}` +
    ((cm[x.studentId] || [])[0] ? `\n   ${noteLine(cm[x.studentId][0], 80)}` : '\n   ⚠️ izoh yo‘q')).join('\n');
  const btns = rows.slice(0, 24).map((x: any, i: number) => ib(`✍️ ${i + 1}. ${x.name.slice(0, 22)}`, `rc:${i}`));
  const kbRows: any[] = [...br0];
  for (let i = 0; i < btns.length; i += 2) kbRows.push(btns.slice(i, i + 2));
  await sendLong(chatId, `⚠️ <b>Notcoming xavfi</b>${await brTitle(b)} — ketma-ket kelmayotganlar: <b>${rows.length}</b>\n🔴 3+ dars: ${red} · 🟠 2 dars (keyingi darsda chiqariladi): ${rows.length - red}\n\nEdutizim ketma-ket 3 dars qoldirganni notcoming qiladi — hoziroq qo‘ng‘iroq qiling.\n\n${list}`, { reply_markup: { inline_keyboard: kbRows } });
}

async function askStudentNote(chatId: number, st: any, back: string) {
  await setSession(chatId, 'note', { st, back });
  await send(chatId, `✍️ <b>${esc(st.name)}</b>${st.phone ? ' · ' + esc(st.phone) : ''}\n\nGaplashgan natijangizni yozing — izoh Edutizim’dagi o‘quvchi kartasiga tushadi:`, { reply_markup: CANCEL_KB });
}
async function saveStudentNote(chatId: number, s: Session, text: string) {
  if (text.length < 3) return void send(chatId, 'Izohni to‘liqroq yozing.');
  const r = await edu('comment', { studentId: s.data.st.id, text: text.slice(0, 950), prefix: `[Bot · ${me()?.full_name || als.getStore()?.from?.first_name || 'Xodim'}] `, asTg: chatId });
  if (r.ok) mgrSnapReset(); // vazifa progressi va guruh holati yangi izohni darhol ko'rsin
  await setSession(chatId, null);
  await send(chatId, r.ok ? `✅ Izoh Edutizim’ga yozildi: <b>${esc(s.data.st.name)}</b>\n${r.personal ? '👤 Sizning Edutizim akkauntingizdan' : '🤖 Umumiy akkauntdan (“[Bot · ismingiz]” bilan). O‘z nomingizdan yozish uchun: 🔑 Edutizim akkauntim'}` : `⚠️ Yozilmadi: ${esc(r.error)}`, { reply_markup: menu() });
  if (r.ok && s.data.back === 'att') return attendanceView(chatId, 'today');
}

// =========================================================
// 👥 Menejerlar guruhi (top menejer guruhda /menejer_guruh yozadi → crm_settings.managersChatId)
//  📋 ish boshlanishi (dtCfg.start) — bugungi vazifalar + xavf ro'yxati · ⏳ 13:00/16:00 izoh nazorati
//  🌙 ish tugashi (dtCfg.end) — kun yakuni (maqtov/dakki) · 📊 dushanba hafta reytingi · 📌 /vazifa — guruhda vazifa berish
//  Faqat asosiy (Globus) Edutizim akkaunti; guruhga telefon raqamlari va moliya summalari chiqmaydi.
// =========================================================
type MgrStat = { key: string; name: string; tg: number | null; n: number; done: number; pending: any[]; rn: number; rdone: number; rpending: any[]; risk: any[] };
type MgrSnapOk = { ok: true; n: number; done: number; unr: number; rn: number; rdone: number; red: number; mgrs: MgrStat[] };
const MGR_NONE = '—';
let eduBotUser: { at: number; u: string } | null = null;
async function eduBotUsername() {
  if (eduBotUser && Date.now() - eduBotUser.at < 3600_000) return eduBotUser.u;
  const r = await tg(await token(), 'getMe', {}).catch(() => null);
  eduBotUser = { at: Date.now(), u: r?.result?.username || '' };
  return eduBotUser.u;
}
// Botdagi menejer — @eslatma (guruhda bildirishnoma boradi); botda yo'q — qalin ism
const mgrTag = (m: { key: string; name: string; tg: number | null }, notify = true) => m.key === MGR_NONE ? '<b>Mas’ul biriktirilmagan</b>'
  : m.tg && notify ? `<a href="tg://user?id=${m.tg}">${esc(m.name)}</a>` : `<b>${esc(m.name)}</b>${m.tg ? '' : ' <i>(botga ulanmagan)</i>'}`;
const mgrMore = (n: number, k: number) => (n > k ? `\n   … yana ${n - k} ta` : '');

async function mgrSnapshot(): Promise<MgrSnapOk | { ok: false; error: string }> {
  const ymd = ymdNow(), d0 = dayStart(Date.now());
  const [abs, risk, { data: users }] = await Promise.all([
    edu('absences', { fromDate: `${ymd}T00:00:00.000Z`, toDate: `${ymd}T23:59:59.999Z` }),
    edu('absenceRisk', { days: 21 }),
    admin.from('crm_edu_bot_users').select('tg_id,full_name,employee_id').in('role', ['top', 'senior', 'service'])
  ]);
  if (!abs?.ok) return { ok: false, error: `Edutizim davomat: ${abs?.error || 'xato'}` };
  if (!risk?.ok) return { ok: false, error: `Edutizim xavf: ${risk?.error || 'xato'}` };
  // Bugungi dars kuni bo'yicha kelmaganlar — bir o'quvchi bir marta (guruhlari birlashtiriladi)
  const absBy = new Map<string, any>();
  for (const x of (abs.rows || []).filter((x: any) => x.studentId && (!x.lessonDate || String(x.lessonDate).slice(0, 10) === ymd))) {
    const p = absBy.get(x.studentId);
    if (!p) { absBy.set(x.studentId, { ...x, groups: x.group ? [x.group] : [] }); continue; }
    if (x.group && !p.groups.includes(x.group)) p.groups.push(x.group);
    if (x.state === 'unreasonable') p.state = 'unreasonable';
  }
  const riskBy = new Map<string, any>();
  for (const x of risk.rows || []) { const p = riskBy.get(x.studentId); if (x.studentId && (!p || x.streak > p.streak)) riskBy.set(x.studentId, { ...x }); }
  const ids = [...new Set([...absBy.keys(), ...riskBy.keys()])];
  const C: Record<string, any[]> = {};
  for (let i = 0; i < ids.length; i += 150) {
    const cm = await edu('commentsFor', { studentIds: ids.slice(i, i + 150), limit: 5 });
    // Izohlar olinmasa — "izoh yo'q" deb noto'g'ri dakki bermaslik uchun to'xtaymiz
    if (!cm?.ok) return { ok: false, error: `Edutizim izohlar: ${cm?.error || 'xato'}` };
    Object.assign(C, cm.comments || {});
  }
  const noteSince = (sid: string, t0: number) => (C[sid] || []).find((c: any) => new Date(c.at).getTime() >= t0) || null;
  const us = (users || []).map((u: any) => { const nm = String(u.full_name || '').split('|')[0].trim(); return { tg: Number(u.tg_id), name: nm, emp: String(u.employee_id || ''), nn: normN(nm) }; });
  const by = new Map<string, MgrStat>();
  const statOf = (x: any) => {
    const u = (x.managerId && us.find(u => u.emp && u.emp === String(x.managerId))) || (x.manager && us.find(u => u.nn && u.nn === normN(x.manager))) || null;
    const key = x.managerId ? `id:${x.managerId}` : u ? `tg:${u.tg}` : x.manager ? `nm:${normN(x.manager)}` : MGR_NONE;
    let m = by.get(key);
    if (!m) by.set(key, m = { key, name: x.manager || u?.name || 'Noma’lum menejer', tg: u?.tg ?? null, n: 0, done: 0, pending: [], rn: 0, rdone: 0, rpending: [], risk: [] });
    return m;
  };
  let done = 0, unr = 0, rdone = 0;
  for (const x of absBy.values()) {
    const m = statOf(x);
    m.n++;
    if (x.state === 'unreasonable') unr++;
    if (noteSince(x.studentId, d0)) { m.done++; done++; } else m.pending.push(x);
  }
  for (const x of riskBy.values()) {
    const m = statOf(x);
    m.rn++;
    // Xavf bo'yicha izoh: ketma-ket qoldirishning birinchi kunidan beri yozilgani hisoblanadi
    const first = Math.min(...(x.dates || []).map((d: string) => new Date(d).getTime()).filter(Number.isFinite));
    const note = noteSince(x.studentId, Number.isFinite(first) ? dayStart(first) : d0);
    x._note = note;
    m.risk.push(x);
    if (note) { m.rdone++; rdone++; } else m.rpending.push(x);
  }
  const mgrs = [...by.values()].sort((a, b) => (a.key === MGR_NONE ? 1 : 0) - (b.key === MGR_NONE ? 1 : 0) || (b.n + b.rn) - (a.n + a.rn));
  return { ok: true, n: absBy.size, done, unr, rn: riskBy.size, rdone, red: [...riskBy.values()].filter(x => x.streak >= 3).length, mgrs };
}

// Snapshot keshi (3 daqiqa): dtGate/dtRefresh har bosishda Edutizim'ni yuklamasin; bot orqali izoh yozilgach tozalanadi
let mgrSnapCache: { at: number; p: Promise<MgrSnapOk | { ok: false; error: string }> } | null = null;
function mgrSnapshotCached(maxAge = 180_000) {
  if (mgrSnapCache && Date.now() - mgrSnapCache.at < maxAge) return mgrSnapCache.p;
  const p = mgrSnapshot().catch(e => ({ ok: false as const, error: String((e as Error)?.message || e) }));
  const c = { at: Date.now(), p };
  mgrSnapCache = c;
  p.then(r => { if (!r.ok && mgrSnapCache === c) mgrSnapCache = null; });
  return p;
}
const mgrSnapReset = () => { mgrSnapCache = null; };

// Xavf ro'yxati qatorlari (izohsizlar oldin)
const mgrRiskLines = (m: MgrStat, max = 12, pad = '      ') => [...m.risk].sort((a, b) => (a._note ? 1 : 0) - (b._note ? 1 : 0) || b.streak - a.streak).slice(0, max)
  .map((x, i) => `${pad}${i + 1}. ${x.streak >= 3 ? '🔴' : '🟠'} ${esc(x.name)} — ${x.streak} dars · ${esc(x.group)} · ${x._note ? `✅ izoh ${dmy(new Date(x._note.at).getTime())}` : '⚠️ izoh yo‘q'}`).join('\n') +
  (m.risk.length > max ? `\n${pad}… yana ${m.risk.length - max} ta` : '');
// Guruhda moliya summalari ko'rinmasin (25-sana rejasi — faqat foiz)
const mgrTaskTitle = (t: any) => (t.kind === 'plan25' ? '💵 Bugungi yig‘im rejasi' : String(t.title || ''));
const mgrTaskProg = (t: any) => t.kind === 'plan25' ? (Number(t.target) ? ` — ${Math.min(100, Math.round((Number(t.progress) / Number(t.target)) * 100))}%` : '')
  : t.auto && Number(t.target) ? ` — ${t.progress}/${t.target}` : '';
const mgrTaskLine = (t: any) => t.kind === 'att' && !Number(t.target) && t.status === 'done'
  ? `⏳ ${esc(mgrTaskTitle(t))} — kun davomida` : `${dtIcon(t)} ${esc(mgrTaskTitle(t))}${mgrTaskProg(t)}`;
const MGR_SELF = ['att', 'risk']; // izoh/xavf ko'rsatkichida hisoblanadigan avto vazifalar
// att/risk progressi bazada soatlik yangilanadi — guruh xabarida jonli snapshot ko'rsatiladi
function mgrLiveTask(t: any, st: MgrStat | null) {
  if (t.branch_id || !st || !MGR_SELF.includes(t.kind) || t.status === 'missed' || t.status === 'excused') return t;
  const [target, progress] = t.kind === 'att' ? [st.n, st.done] : [st.rn, st.rdone];
  return { ...t, target, progress, status: progress >= target ? 'done' : 'open' };
}

type MgrPerson = { key: string; name: string; tg: number | null; st: MgrStat | null; tasks: any[] };
// Guruh auditoriyasi: servis menejerlar har doim; katta menejer va moliyachi — guruh a'zosi bo'lsa
async function mgrAudience(chat: number | string) {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,role,branch_id,employee_id,tg_username').in('role', ['service', 'senior', 'finance']);
  const out: any[] = [];
  for (const u of data || []) {
    if (u.role === 'service') { out.push(u); continue; }
    const r = await tg(await token(), 'getChatMember', { chat_id: chat, user_id: u.tg_id }).catch(() => null);
    const st = r?.result?.status;
    if (r?.ok && (['creator', 'administrator', 'member'].includes(st) || (st === 'restricted' && r.result?.is_member))) out.push(u);
  }
  return out;
}
// Edutizim'dagi mas'ul menejerlar + guruh auditoriyasi + guruhda vazifa berilganlar — bitta ro'yxat (kalit: tg:<id>)
function mgrPeople(s: MgrSnapOk, aud: any[], tasks: any[]): MgrPerson[] {
  const out: MgrPerson[] = [], seen = new Set<number>();
  const mine = (id: number | null) => (id ? tasks.filter(t => Number(t.tg_id) === id) : []);
  for (const m of s.mgrs) {
    if (m.key === MGR_NONE) continue;
    out.push({ key: m.tg ? `tg:${m.tg}` : m.key, name: m.name, tg: m.tg, st: m, tasks: mine(m.tg) });
    if (m.tg) seen.add(m.tg);
  }
  for (const u of [...aud, ...tasks.filter(t => t.meta?.src === 'group').map(t => ({ tg_id: t.tg_id, full_name: t.user_name }))]) {
    const id = Number(u.tg_id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ key: `tg:${id}`, name: String(u.full_name || '').split('|')[0].trim() || String(id), tg: id, st: null, tasks: mine(id) });
  }
  return out;
}

// 📋 Bugungi vazifalar: har menejerga vazifalari va o'ziga biriktirilgan xavf ro'yxati
async function mgrTasksText(s: MgrSnapOk, chat: number | string, title: string) {
  const [aud, tasks, cfg] = await Promise.all([mgrAudience(chat), dtToday(), dtCfg()]);
  const blocks = mgrPeople(s, aud, tasks).filter(p => p.tasks.length || p.st?.rn).map(p => {
    const L = [`👤 ${mgrTag(p)}`];
    for (const t of p.tasks) {
      L.push(`   ${mgrTaskLine(mgrLiveTask(t, p.st))}`);
      if (t.kind === 'risk' && p.st?.rn) L.push(mgrRiskLines(p.st));
    }
    if (p.st?.rn && !p.tasks.some(t => t.kind === 'risk')) L.push(`   ⚠️ Notcoming xavfidagi ${p.st.rn} ta o‘quvchiga qo‘ng‘iroq qilib, izoh yozing:`, mgrRiskLines(p.st));
    return L.join('\n');
  });
  return `${title} — ⏰ <b>${hh(cfg.end)} gacha</b>\n` +
    (s.rn ? `⚠️ Notcoming xavfi: <b>${s.rn}</b> ta (🔴 3+ dars: ${s.red} · 🟠 2 dars: ${s.rn - s.red})\n` : '') +
    `\n${blocks.join('\n\n') || '✅ Bugun uchun vazifa yo‘q.'}\n\n` +
    `✍️ Izohni botda yozing, qo‘lda berilgan vazifani <b>✅ Vazifalarim</b> tugmasi orqali “Bajardim” qilib belgilang.\n⏰ ${hh(cfg.end)} da yakun — bajarilmaganlar uchun dakki.`;
}

function mgrCheckText(s: MgrSnapOk, label: string) {
  const head = `⏳ <b>Izoh nazorati · ${label}</b>`;
  if (!s.n) return null;
  const act = s.mgrs.filter(m => m.n);
  const pend = act.filter(m => m.pending.length).sort((a, b) => b.pending.length - a.pending.length);
  if (!pend.length) return `${head}\n\n✅ Bugun kelmagan barcha <b>${s.n}</b> ta o‘quvchiga izoh yozilgan. Barakalla! 👏`;
  const ok = act.filter(m => !m.pending.length);
  return `${head}\n📅 Bugun kelmaganlar: <b>${s.n}</b> · izoh yozilgan: <b>${s.done}/${s.n}</b>\n\n` +
    pend.map(m => `❗ ${mgrTag(m)} — izohsiz <b>${m.pending.length}</b> ta (${m.done}/${m.n})\n` +
      m.pending.slice(0, 12).map((x, i) => `   ${i + 1}. ${esc(x.name)} · ${esc(x.groups.join(', '))}`).join('\n') + mgrMore(m.pending.length, 12)).join('\n\n') +
    (ok.length ? `\n\n✅ ${ok.map(m => `${mgrTag(m, false)} ${m.done}/${m.n}`).join(' · ')} 👏` : '') +
    '\n\n✍️ Qo‘ng‘iroq qilib, botda 📅 Davomat bo‘limidan izoh yozing.';
}

// Kunlik ko'rsatkich: izoh, xavf, boshqa vazifalar (att/risk izoh-xavfda hisoblanadi; kechirilganlar hisobga olinmaydi)
function mgrDayStat(p: MgrPerson) {
  const other = p.tasks.filter(t => !MGR_SELF.includes(t.kind) && t.status !== 'excused');
  const missedT = other.filter(t => t.status === 'missed' || t.status === 'open');
  return { name: p.name, tg: p.tg, n: p.st?.n || 0, done: p.st?.done || 0, rn: p.st?.rn || 0, rdone: p.st?.rdone || 0, vt: other.length, vm: missedT.length, missedT };
}
const mgrDayMiss = (v: any) => (v.n - v.done) + (v.rn - v.rdone) + (v.vm || 0);
const mgrDayHas = (v: any) => v.n + v.rn + (v.vt || 0);
// Ketma-ket kunlar (bugun ham kiradi): bad=false — 100% kunlar, bad=true — kamchilikli kunlar; ishi bo'lmagan kunlar zanjirni uzmaydi
function mgrStreak(hist: Record<string, any>, key: string, bad = false) {
  let k = 1;
  for (const day of Object.keys(hist).filter(d => d < ymdNow()).sort().reverse()) {
    const v = hist[day]?.[key];
    if (!v || !mgrDayHas(v)) continue;
    if ((mgrDayMiss(v) > 0) === bad) k++; else break;
  }
  return k;
}

function mgrVerdictText(s: MgrSnapOk, people: MgrPerson[], hist: Record<string, any>) {
  const pct = s.n ? Math.round((s.done / s.n) * 100) : 100;
  const rows = people.map(p => ({ p, v: mgrDayStat(p) })).filter(x => mgrDayHas(x.v));
  const vt = rows.reduce((a, x) => a + x.v.vt, 0), vd = rows.reduce((a, x) => a + x.v.vt - x.v.vm, 0);
  const head = `🌙 <b>Kun yakuni · ${dmy(Date.now())}</b> — menejerlar\n\n` +
    `📅 Kelmaganlar: <b>${s.n}</b> (🔴 sababsiz ${s.unr} · 🟡 sababli ${s.n - s.unr})\n` +
    `📞 Izoh yozilgan: <b>${s.done}/${s.n}</b> (${pct}%) ${pct === 100 ? '✅' : '⚠️'}\n` +
    `⚠️ Notcoming xavfi: <b>${s.rn}</b> ta · qo‘ng‘iroq qilingan: <b>${s.rdone}/${s.rn}</b>` +
    (vt ? `\n📋 Vazifalar: <b>${vd}/${vt}</b> bajarildi` : '');
  if (!rows.length) return `${head}\n\n✅ Bugun kelmagan, xavf ostidagi o‘quvchi va vazifa yo‘q.`;
  const stat = (v: any) => [v.n ? `izoh ${v.done}/${v.n}` : '', v.rn ? `xavf ${v.rdone}/${v.rn}` : '', v.vt ? `vazifa ${v.vt - v.vm}/${v.vt}` : ''].filter(Boolean).join(' · ');
  const names = (l: any[], f: (x: any) => string) => l.slice(0, 8).map(f).join(', ') + (l.length > 8 ? ` va yana ${l.length - 8} ta` : '');
  const good = rows.filter(x => !mgrDayMiss(x.v)).sort((a, b) => mgrDayHas(b.v) - mgrDayHas(a.v));
  const bad = rows.filter(x => mgrDayMiss(x.v)).sort((a, b) => mgrDayMiss(b.v) - mgrDayMiss(a.v));
  const praise = good.map(({ p, v }, i) => { const k = mgrStreak(hist, p.key); return `${i === 0 ? '🥇' : '👏'} ${mgrTag(p)} — ${stat(v)} ✅${k >= 2 ? ` · 🔥 ${k} kun ketma-ket 100%` : ''}`; });
  const scold = bad.map(({ p, v }) => {
    const k = mgrStreak(hist, p.key, true);
    return [`❗ ${mgrTag(p)} — ${stat(v)}${k >= 2 ? ` · ⚠️ <b>ketma-ket ${k} kun!</b>` : ''}`,
      p.st?.pending.length ? `   📵 Izoh yozilmagan (${p.st.pending.length}): ${names(p.st.pending, x => esc(x.name))}` : '',
      p.st?.rpending.length ? `   🚨 Xavf ostida, qo‘ng‘iroqsiz (${p.st.rpending.length}): ${names(p.st.rpending, x => `${esc(x.name)} (${x.streak} dars)`)}` : '',
      v.missedT.length ? `   ❌ Bajarilmagan vazifa: ${v.missedT.slice(0, 5).map((t: any) => esc(mgrTaskTitle(t).slice(0, 80))).join('; ')}${v.missedT.length > 5 ? ` va yana ${v.missedT.length - 5} ta` : ''}` : ''
    ].filter(Boolean).join('\n');
  });
  const none = s.mgrs.find(m => m.key === MGR_NONE);
  return head +
    (praise.length ? `\n\n🏆 <b>Maqtov</b>\n${praise.join('\n')}` : '') +
    (scold.length ? `\n\n⚠️ <b>Dakki</b>\n${scold.join('\n')}` : '') +
    (none && none.n + none.rn ? `\n\n👤 Mas’ul menejer biriktirilmagan: ${none.n + none.rn} ta o‘quvchi — Edutizim’da biriktirish kerak.` : '') +
    (bad.length ? '\n\nErtaga hammasi 100% bo‘lsin! 💪' : '\n\n🎉 Bugun hamma 100%! Zo‘r ish!');
}

async function mgrWeekText(hist: Record<string, any>, end: number) {
  const today = ymdNow();
  const from = new Date(dayStart(Date.now()) - 7 * DAY + TZ).toISOString().slice(0, 10);
  const days = Object.keys(hist).filter(d => d >= from && d < today).sort();
  type Agg = { key: string; name: string; tg: number | null; n: number; done: number; rn: number; rdone: number; vt: number; vm: number; days: number; okDays: number };
  const agg = new Map<string, Agg>();
  for (const d of days) for (const [k, v] of Object.entries<any>(hist[d] || {})) {
    if (k === MGR_NONE || !mgrDayHas(v)) continue;
    const a = agg.get(k) || { key: k, name: v.name, tg: v.tg ?? null, n: 0, done: 0, rn: 0, rdone: 0, vt: 0, vm: 0, days: 0, okDays: 0 };
    a.n += v.n || 0; a.done += v.done || 0; a.rn += v.rn || 0; a.rdone += v.rdone || 0; a.vt += v.vt || 0; a.vm += v.vm || 0;
    a.days++; if (!mgrDayMiss(v)) a.okDays++;
    a.name = v.name || a.name; a.tg = v.tg ?? a.tg;
    agg.set(k, a);
  }
  const rows = [...agg.values()].map(a => ({ ...a, pct: Math.round(((a.done + a.rdone + a.vt - a.vm) / Math.max(1, a.n + a.rn + a.vt)) * 100) }))
    .sort((a, b) => b.pct - a.pct || b.okDays - a.okDays || (b.n + b.rn + b.vt) - (a.n + a.rn + a.vt));
  const medal = ['🥇', '🥈', '🥉'];
  const L = [`📊 <b>Hafta yakuni</b> · ${days.length ? `${dmy(Date.parse(days[0]))}–${dmy(Date.parse(days[days.length - 1]))}` : 'o‘tgan hafta'}`,
    '<i>Intizom: kelmaganlarga izoh, xavf ostidagilarga qo‘ng‘iroq va vazifalar bajarilishi ulushi</i>', ''];
  if (rows.length) rows.forEach((r, i) => L.push(`${medal[i] || `${i + 1}.`} ${mgrTag(r, i < 3)} — <b>${r.pct}%</b> · 100% kunlar: ${r.okDays}/${r.days}\n      ${[r.n ? `izoh ${r.done}/${r.n}` : '', r.rn ? `xavf ${r.rdone}/${r.rn}` : '', r.vt ? `vazifa ${r.vt - r.vm}/${r.vt}` : ''].filter(Boolean).join(' · ')}`));
  else L.push(`Ma’lumot hali yig‘ilmoqda — reyting har kungi ${hh(end)} yakunidan tuziladi.`);
  // 🔁 Joriy oy konversiyasi (og'ir hisobot — 25 soniyadan oshsa tashlab ketamiz)
  const rep: any = await Promise.race([teacherReport('m').catch(() => null), new Promise(ok => setTimeout(() => ok(null), 25_000))]);
  const ms = (rep?.managers || []).filter((m: any) => m.trials || m.newStudents).sort((a: any, b: any) => (b.conversion ?? -1) - (a.conversion ?? -1));
  if (ms.length) L.push('', `🔁 <b>Konversiya · ${esc(rep.label)}</b>`, ...ms.slice(0, 10).map((m: any) => `• ${esc(m.name)} — <b>${m.conversion ?? '—'}%</b> (${m.converted}/${m.trials}) · 🆕 ${m.newStudents}`));
  return L.join('\n');
}

async function mgrSaveDay(people: MgrPerson[], hist: Record<string, any>) {
  const day: Record<string, unknown> = {};
  for (const p of people) { const { missedT: _m, ...v } = mgrDayStat(p); if (mgrDayHas(v)) day[p.key] = v; }
  const cut = new Date(Date.now() + TZ - 45 * DAY).toISOString().slice(0, 10);
  const next = Object.fromEntries(Object.entries({ ...hist, [ymdNow()]: day }).filter(([d]) => d >= cut));
  await admin.from('crm_settings').upsert({ key: 'mgrDaily', value: next });
}

// Guruhga yuborish: uzun matn bo'linadi; supergroup'ga o'tgan guruh ID si yangilanadi; @eslatma o'tmasa — oddiy ism bilan
const MGR_BTN = { att: '📅 Davomatni ochish', risk: '⚠️ Xavf ro‘yxatini ochish', dt: '✅ Vazifalarim' };
async function mgrPost(chat: number | string, text: string, btn: keyof typeof MGR_BTN | null, live: boolean) {
  const u = btn ? await eduBotUsername() : '';
  const kb = u && btn ? { reply_markup: { inline_keyboard: [[{ text: MGR_BTN[btn], url: `https://t.me/${u}?start=${btn}` }]] } } : {};
  const parts: string[] = [];
  let cur = '';
  for (const line of text.split('\n')) { if ((cur + '\n' + line).length > 3800) { parts.push(cur); cur = line; } else cur = cur ? cur + '\n' + line : line; }
  if (cur) parts.push(cur);
  let to = chat, sent = 0;
  for (let i = 0; i < parts.length; i++) {
    const extra = i === parts.length - 1 ? kb : {};
    let r = await send(to, parts[i], extra);
    const mig = r?.parameters?.migrate_to_chat_id;
    if (!r?.ok && mig) { to = mig; if (live) await admin.from('crm_settings').upsert({ key: 'managersChatId', value: mig }); r = await send(to, parts[i], extra); }
    if (!r?.ok && r?.error_code === 400) r = await send(to, parts[i].replace(/<a href="tg:\/\/user\?id=\d+">([^<]*)<\/a>/g, '<b>$1</b>'), extra);
    if (!r?.ok) return { ok: false, sent, error: r?.description };
    sent++;
  }
  return { ok: true, sent };
}

// bot-jobs har 10 daqiqada chaqiradi (finTick → dtClose dan keyin). force: true|'all' — hammasi; slot nomi — bittasi.
// to — sinov chati (sozlama va tarix o'zgarmaydi); dry — hech narsa yubormaydi, faqat sonlarni qaytaradi
async function mgrGroupTick(force: string | boolean = false, to: number | string | null = null, dry = false) {
  const chat = to || await getSetting<number | string | null>('managersChatId', null);
  if (!chat && !dry) return { skipped: 'guruh ulanmagan' };
  if (!force && isSundayNow()) return { skipped: 'yakshanba' };
  const cfg = await dtCfg();
  const today = ymdNow(), h = localHour(), monday = new Date(Date.now() + TZ).getUTCDay() === 1;
  const slots: [string, boolean][] = [
    ['mgrGrpMorning', h >= cfg.start && h < Math.max(12, cfg.start + 2)],
    ['mgrGrpWeek', monday && h >= cfg.start && h < Math.max(14, cfg.start + 2)],
    ['mgrGrpCheck13', h >= 13 && h < 16 && h < cfg.end],
    ['mgrGrpCheck16', h >= 16 && h < cfg.end],
    ['mgrGrpVerdict', h >= cfg.end && h < 23.75]
  ];
  const due: string[] = [];
  for (const [k, cond] of slots) {
    if (force === true || force === 'all' || force === k) due.push(k);
    else if (!force && cond && (dry || (await getSetting<string>(k, '')) !== today)) due.push(k);
  }
  if (!due.length) return { idle: true };
  const s = await mgrSnapshotCached(60_000);
  if (!s.ok) return { error: s.error }; // belgilanmaydi — keyingi tickda qayta urinadi
  const hist = (await getSetting<Record<string, any>>('mgrDaily', {})) || {};
  if (dry) {
    const people = mgrPeople(s, chat ? await mgrAudience(chat) : await dtUsers(['service']), await dtToday());
    const len: Record<string, number> = {};
    for (const k of due) len[k] = (k === 'mgrGrpMorning' ? await mgrTasksText(s, chat || 0, 'x') : k === 'mgrGrpWeek' ? await mgrWeekText(hist, cfg.end)
      : k === 'mgrGrpVerdict' ? mgrVerdictText(s, people, hist) : mgrCheckText(s, 'x') || '').length;
    return {
      dry: true, chat: !!chat, due, len, total: { n: s.n, done: s.done, rn: s.rn, rdone: s.rdone, none: s.mgrs.find(m => m.key === MGR_NONE)?.n ?? 0 },
      people: people.map(p => { const { missedT: _m, name: _n, tg: _t, ...v } = mgrDayStat(p); return { who: firstName(p.name), bot: !!p.tg, ...v, tasks: p.tasks.map(t => `${t.auto ? t.kind : 'qo‘lda'}:${mgrLiveTask(t, p.st).status}:${mgrLiveTask(t, p.st).progress}/${mgrLiveTask(t, p.st).target}`) }; })
    };
  }
  const live = !to;
  const out: Record<string, unknown> = {};
  for (const k of due) {
    if (live && !force) await admin.from('crm_settings').upsert({ key: k, value: today });
    if (k === 'mgrGrpMorning') out[k] = await mgrPost(chat!, await mgrTasksText(s, chat!, `📋 <b>Bugungi vazifalar · ${dmy(Date.now())}</b>`), 'dt', live);
    else if (k === 'mgrGrpWeek') out[k] = await mgrPost(chat!, await mgrWeekText(hist, cfg.end), null, live);
    else if (k === 'mgrGrpVerdict') {
      const people = mgrPeople(s, await mgrAudience(chat!), await dtToday());
      out[k] = await mgrPost(chat!, mgrVerdictText(s, people, hist), null, live);
      if (live) await mgrSaveDay(people, hist);
    } else {
      const t = mgrCheckText(s, hm(new Date().toISOString()));
      out[k] = t ? await mgrPost(chat!, t, 'att', live) : { skipped: 'kelmagan yo‘q' };
    }
  }
  return out;
}

// Guruh ulanganda yoki /holat — hozirgi holat: vazifalar + izoh nazorati
async function mgrGroupNow(chat: number | string, registered: boolean) {
  const s = await mgrSnapshotCached(60_000);
  if (!s.ok) return void send(chat, `⚠️ ${esc(s.error)}`);
  await mgrPost(chat, await mgrTasksText(s, chat, `📋 <b>Vazifalar · hozirgi holat · ${dmy(Date.now())} ${hm(new Date().toISOString())}</b>`), 'dt', true);
  if (registered) {
    // Bugun o'tib ketgan slotlar qayta yuborilmasin
    const cfg = await dtCfg(), h = localHour(), today = ymdNow();
    for (const [k, at] of [['mgrGrpMorning', cfg.start], ['mgrGrpCheck13', 13], ['mgrGrpCheck16', 16]] as const) if (h >= at) await admin.from('crm_settings').upsert({ key: k, value: today });
  }
  await mgrPost(chat, mgrCheckText(s, hm(new Date().toISOString())) || '⏳ <b>Izoh nazorati</b>\n\n✅ Bugun hozircha kelmagan o‘quvchi yo‘q.', 'att', true);
}

// Guruhni ulash (/menejer_guruh yoki ichki mgrGroupInit): sozlama + xush kelibsiz + hozirgi holat
async function mgrGroupRegister(chat: { id: number; title?: string }) {
  await admin.from('crm_settings').upsert({ key: 'managersChatId', value: chat.id });
  const cfg = await dtCfg();
  await send(chat.id, `✅ <b>Menejerlar guruhi</b> ulandi${chat.title ? ` — ${esc(chat.title)}` : ''}.\n\n` +
    `<b>Dushanba–shanba:</b>\n` +
    `📋 ${hh(cfg.start)} — bugungi vazifalar: har menejerga o‘z ro‘yxati (kelmaganlarga izoh, notcoming xavfidagilarga qo‘ng‘iroq, rahbar vazifalari)\n` +
    `⏳ 13:00 va 16:00 — izoh nazorati: kim izoh yozmagan\n` +
    `🌙 ${hh(cfg.end)} — kun yakuni: 🏆 maqtov va ⚠️ dakki\n` +
    `📊 Dushanba ${hh(cfg.start)} — hafta reytingi va konversiya\n\n` +
    `<b>Buyruqlar</b> (top va katta menejer):\n` +
    `/vazifa — vazifa berish: menejer xabariga javob qilib, <code>/vazifa @username matn</code>, <code>/vazifa Ism matn</code> yoki <code>/vazifa hammaga matn</code>\n` +
    `/holat — hozirgi holat\n/menejer_guruh_ochir — guruhni uzish (top)\n\nHozirgi holat 👇`);
  await mgrGroupNow(chat.id, true);
}

// ---------- 📌 Guruhda /vazifa ----------
const mgrTaskHelp = (end: number) => '📌 <b>Vazifa berish</b> (top va katta menejer):\n' +
  '• menejer xabariga <b>javob (reply)</b> qilib: <code>/vazifa matn</code>\n' +
  '• <code>/vazifa @username matn</code>\n' +
  '• <code>/vazifa Ism matn</code> — masalan: <code>/vazifa Ramz 10 ta lidga qo‘ng‘iroq qilish</code>\n' +
  '• <code>/vazifa hammaga matn</code> — guruhdagi barcha menejerlarga\n\n' +
  `Vazifa xodimga botda ham boradi, ⏰ ${hh(end)} gacha bajarilishi shart (kech berilsa — keyingi ish kuniga). Bajargach “✅ Bajardim” bosib hisobot yozadi — natija shu guruhga tushadi.`;
type MgrTaskUser = { tg_id: number; full_name: string; role: string; tg_username?: string | null };
// Toza funksiya: kimga va qanday matn. Tartib: boshidagi @eslatmalar → reply qilingan xodim → "hammaga" / ism (yagona moslik)
function mgrParseTask(text: string, entities: any[], replyFromId: number | null, users: MgrTaskUser[], nameCands: MgrTaskUser[] = users) {
  const cmd = /^\/\S+/.exec(text);
  let pos = cmd ? cmd[0].length : 0;
  const targets = new Map<number, MgrTaskUser>(), unknown: string[] = [];
  const skip = () => { while (pos < text.length && /[\s,;:.\-–—]/.test(text[pos])) pos++; };
  const ents = (entities || []).filter(e => e && (e.type === 'mention' || e.type === 'text_mention')).sort((a, b) => a.offset - b.offset);
  for (;;) {
    skip();
    const e = ents.find(x => x.offset === pos);
    if (!e) break;
    const raw = text.slice(e.offset, e.offset + e.length);
    const u = e.type === 'text_mention' ? users.find(x => Number(x.tg_id) === Number(e.user?.id))
      : users.find(x => String(x.tg_username || '').toLowerCase().replace(/^@/, '') === raw.slice(1).toLowerCase());
    if (u) targets.set(Number(u.tg_id), u); else unknown.push(raw);
    pos = e.offset + e.length;
  }
  let all = false, amb: MgrTaskUser[] = [];
  if (!targets.size && !unknown.length) {
    const ru = replyFromId ? users.find(x => Number(x.tg_id) === Number(replyFromId)) : null;
    if (ru) targets.set(Number(ru.tg_id), ru);
    else {
      const w = /^\S+/.exec(text.slice(pos))?.[0] || '';
      const wn = normN(w).replace(/[,:;.!]+$/, '');
      if (['hammaga', 'hamma', 'barchaga', 'hammasiga'].includes(wn)) { all = true; pos += w.length; }
      else if (wn.length >= 3) {
        const hit = nameCands.filter(x => normN(String(x.full_name || '').split('|')[0]).split(' ').some(p => p === wn));
        if (hit.length === 1) { targets.set(Number(hit[0].tg_id), hit[0]); pos += w.length; } else if (hit.length > 1) amb = hit;
      }
    }
  }
  skip();
  return { all, targets: [...targets.values()], unknown, amb, text: text.slice(pos).trim() };
}
const mgrNm = (u: { full_name?: string | null; tg_id: number | string }) => String(u.full_name || '').split('|')[0].trim() || String(u.tg_id);
async function mgrTaskCmd(m: any) {
  const chat = m.chat.id, sender = Number(m.from?.id);
  const cfg = await dtCfg();
  const opts = { reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } };
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,role,tg_username').in('role', DT_ROLES);
  const users: MgrTaskUser[] = (data || []).map((u: any) => ({ ...u, tg_id: Number(u.tg_id) }));
  const rf = m.reply_to_message?.from;
  const p = mgrParseTask(String(m.text || ''), m.entities || [], rf && !rf.is_bot ? Number(rf.id) : null, users, users.filter(u => ['service', 'senior', 'finance'].includes(u.role)));
  let targets = p.all ? (await mgrAudience(chat)).map((u: any) => ({ ...u, tg_id: Number(u.tg_id) })) as MgrTaskUser[] : p.targets;
  targets = targets.filter(u => u.tg_id !== sender);
  if (!targets.length && p.unknown.length) return void send(chat, `⚠️ ${p.unknown.map(esc).join(', ')} — botga ulanmagan xodim, vazifa berib bo‘lmaydi.\nAvval botga kirib /start bosib ro‘yxatdan o‘tsin (yoki ismini yozing: <code>/vazifa Ism matn</code>).`, opts);
  if (!targets.length && p.amb.length) return void send(chat, `⚠️ Bu ism bilan bir nechta xodim bor: ${p.amb.map(u => esc(mgrNm(u))).join(', ')}.\nXabariga javob (reply) qilib yoki <code>/vazifa @username matn</code> ko‘rinishida yozing.`, opts);
  if (!targets.length || p.text.length < 3) return void send(chat, mgrTaskHelp(cfg.end), opts);
  const byName = String(me()?.full_name || m.from?.first_name || 'Rahbar').split('|')[0].trim();
  const ok: { u: MgrTaskUser; r: any }[] = [];
  for (const u of targets) {
    const r = await dtAddManual(u, p.text, sender, byName, { src: 'group', chat });
    if (r.ok) ok.push({ u, r });
  }
  if (!ok.length) return void send(chat, '⚠️ Vazifa saqlanmadi — qaytadan urinib ko‘ring.', opts);
  const noDm = ok.filter(x => !x.r.dm);
  await mgrPost(chat, `📌 <b>Yangi vazifa</b> · ⏰ ${ok[0].r.when}\n` +
    `👤 ${ok.map(x => mgrTag({ key: `tg:${x.u.tg_id}`, name: mgrNm(x.u), tg: x.u.tg_id })).join(', ')}\n` +
    `📝 ${esc(p.text)}\n✍️ Berdi: ${esc(byName)}` +
    (noDm.length ? `\n\nℹ️ ${noDm.map(x => esc(mgrNm(x.u))).join(', ')} botda /start bosmagan — shaxsiy xabar bormadi. Pastdagi tugma orqali botni ochsin.` : '') +
    (p.unknown.length ? `\n⚠️ Botga ulanmagan: ${p.unknown.map(esc).join(', ')}` : ''), 'dt', true);
}
// Guruhda berilgan vazifa bajarilsa — guruhga xabar (hisobotdagi telefon raqamlari yashiriladi)
async function mgrTaskDonePost(task: any, report: string) {
  if (task?.auto || task?.meta?.src !== 'group') return;
  const chat = (await getSetting<number | string | null>('managersChatId', null)) || task.meta?.chat;
  if (!chat) return;
  const rep = report.replace(/\+?\d[\d\s\-()]{7,}\d/g, '***').slice(0, 200);
  await mgrPost(chat, `✅ <b>${esc(mgrNm({ full_name: task.user_name, tg_id: task.tg_id }))}</b> vazifani bajardi\n📌 ${esc(String(task.title || '').slice(0, 300))}\n📝 ${esc(rep)}`, null, true);
}

// =========================================================
// 👩‍🏫 O'qituvchilar hisoboti + Excel
// =========================================================
const repCache = new Map<string, { at: number; r: any }>();
const OY = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
// which: 'm' (bu oy), 'pm' (o'tgan oy) yoki 'YYYY-MM'
function monthRange(which: string) {
  const t = new Date(Date.now() + TZ);
  let y = t.getUTCFullYear(), mo = t.getUTCMonth();
  if (which === 'pm') mo -= 1;
  else if (/^\d{4}-\d{2}$/.test(which)) { y = Number(which.slice(0, 4)); mo = Number(which.slice(5)) - 1; }
  const from = Date.UTC(y, mo, 1) - TZ, end = Date.UTC(y, mo + 1, 1) - TZ - 1;
  const cur = from <= Date.now() && Date.now() <= end;
  const d = new Date(from + TZ);
  return { from, to: Math.min(end, Date.now()), label: `${OY[d.getUTCMonth()]} ${d.getUTCFullYear()}${cur ? ' (joriy)' : ''}` };
}
function lastMonths(n = 6) {
  const t = new Date(Date.now() + TZ);
  return Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1)); return { key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`, short: OY[d.getUTCMonth()].slice(0, 3) }; });
}
const monthKb = (cb: string, which: string) => {
  const cur = /^\d{4}-\d{2}$/.test(which) ? which : lastMonths(2)[which === 'pm' ? 1 : 0].key;
  const ms = lastMonths(6);
  return [ms.slice(0, 3), ms.slice(3)].map(row => row.map(m => ib((m.key === cur ? '• ' : '') + m.short, `${cb}:${m.key}`)));
};
async function teacherReport(which: string, teacherId?: string) {
  const key = `${which}|${teacherId || ''}`;
  const c = repCache.get(key);
  if (c && Date.now() - c.at < 600_000) return c.r;
  const mr = monthRange(which);
  const r = await edu('teacherReport', { fromDate: new Date(mr.from).toISOString(), toDate: new Date(mr.to).toISOString(), teacherId });
  if (r.ok) repCache.set(key, { at: Date.now(), r: { ...r, label: `${mr.label} (${dmy(mr.from)}–${dmy(mr.to)})`, mr } });
  return r.ok ? repCache.get(key)!.r : r;
}
const convTxt = (t: any) => (t.conversion === null || t.conversion === undefined ? '—' : `${t.conversion}% (${t.converted}/${t.trials})`);

async function teachersView(chatId: number, which: 'm' | 'pm' = 'm') {
  await typing(chatId);
  await send(chatId, '⏳ O‘qituvchilar hisoboti tayyorlanmoqda (20–40 soniya)…');
  const r = await teacherReport(which);
  if (!r.ok) return void send(chatId, `⚠️ ${esc(r.error)}`, { reply_markup: menu() });
  const T = r.teachers || [];
  const tot = T.reduce((a: any, t: any) => ({ act: a.act + t.active, j: a.j + t.joined.length, l: a.l + t.left.length, tr: a.tr + t.trials, cv: a.cv + t.converted }), { act: 0, j: 0, l: 0, tr: 0, cv: 0 });
  const dl = (d: number) => (d > 0 ? `📈 +${d}` : d < 0 ? `📉 ${d}` : '➖ 0');
  const lines = T.map((t: any, i: number) => `<b>${i + 1}. ${esc(t.name)}</b> · ${t.groups.length} guruh\n   🗓 Oy boshida <b>${t.start}</b> → hozir <b>${t.now}</b> (${dl(t.delta)})\n   ➕ kelgan ${t.joined.length} · ➖ ketgan ${t.left.length} (aktivdan ${t.leftActive.length})${t.graduated.length ? ` · 🎓${t.graduated.length}` : ''} · 🔁 ${convTxt(t)}`).join('\n');
  const c = r.center || {};
  const centerBlock = `🏫 <b>Markaz</b>\n🗓 Oy boshida: <b>${c.start}</b> aktiv → ${which === 'm' ? 'hozir' : 'oy oxirida'}: <b>${c.now}</b> (${dl(c.delta)}, ${c.start ? (c.delta >= 0 ? '+' : '') + Math.round((c.delta / c.start) * 100) : 0}%)\n➕ Yangi kelgan: <b>${c.joined}</b> · ➖ Ketgan: <b>${c.left}</b> (shundan oy boshida aktiv edi: ${c.leftActive})\n🎓 Bitirgan: ${c.graduated} · 🔁 Konversiya: <b>${c.conversion ?? '—'}%</b> (${c.converted}/${c.trials} sinovdan)\n<i>Har bir o‘quvchi bir marta sanaladi; muzlatilganlar guruhda deb hisoblanadi.</i>`;
  await sendLong(chatId,
    `👩‍🏫 <b>O‘qituvchilar · ${r.label}</b>\n\n${centerBlock}\n\n<b>O‘qituvchilar bo‘yicha:</b>\n${lines}`,
    { reply_markup: { inline_keyboard: [
      [ib(which === 'm' ? '• Bu oy' : 'Bu oy', 'trp:m'), ib(which === 'pm' ? '• O‘tgan oy' : 'O‘tgan oy', 'trp:pm')],
      [ib('📥 Excel (har bir o‘qituvchi)', `txl:${which}`)],
      [ib('🆕 Yangi talabalar', `nst:${which}`), ib('🎧 Menejerlar', `mgv:${which}`)],
      [ib('📋 O‘qituvchiga vazifa berish', 'tnew')]
    ] } });
}

function sheetName(name: string, used: Set<string>) {
  let n = String(name || 'Ustoz').replace(/[\\/?*[\]:]/g, '').slice(0, 28) || 'Ustoz';
  let k = n, i = 2;
  while (used.has(k)) k = `${n.slice(0, 25)} ${i++}`;
  used.add(k);
  return k;
}
async function teacherExcel(chatId: number, which: 'm' | 'pm') {
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'upload_document' }).catch(() => {});
  const r = await teacherReport(which);
  if (!r.ok) return void send(chatId, `⚠️ ${esc(r.error)}`, { reply_markup: menu() });
  const T = r.teachers || [];
  const wb = XLSX.utils.book_new();
  const used = new Set<string>(['Umumiy']);
  const d = (iso: string) => (iso ? new Date(new Date(iso).getTime() + TZ).toISOString().slice(0, 10) : '');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(T.map((t: any, i: number) => ({
    '№': i + 1, 'O‘qituvchi': t.name, 'Telefon': t.phone, 'Guruhlar soni': t.groups.length, 'Guruhlar': t.groups.join('; '),
    'Oy boshida aktiv': t.start, 'Hozir aktiv': t.now, 'O‘zgarish': t.delta, 'Aktivdan ketgan': t.leftActive.length,
    'Aktiv o‘quvchilar': t.active, 'Muzlatilgan': t.frozen, 'Oy davomida kelgan': t.joined.length, 'Oy davomida ketgan (arxiv)': t.left.length,
    'Bitirgan': t.graduated.length, 'Sinov darsiga kelgan': t.trials, 'Sinovdan guruhga o‘tgan': t.converted, 'Konversiya %': t.conversion ?? ''
  }))), 'Umumiy');
  const cc = r.center || {};
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Ko‘rsatkich', 'Qiymat'], ['Davr', r.label], ['Oy boshida aktiv o‘quvchilar', cc.start], ['Hozir aktiv', cc.now], ['O‘zgarish', cc.delta],
    ['O‘zgarish %', cc.start ? Math.round((cc.delta / cc.start) * 100) : 0], ['Yangi kelgan', cc.joined], ['Ketgan (arxiv)', cc.left], ['Oy boshida aktiv bo‘lib ketgan', cc.leftActive],
    ['Bitirgan', cc.graduated], ['Sinov darsiga kelgan', cc.trials], ['Sinovdan guruhga o‘tgan', cc.converted], ['Konversiya %', cc.conversion ?? ''], ['O‘qituvchilar soni', cc.teachers]
  ]), 'Markaz');
  used.add('Markaz');
  for (const t of T) {
    const rows: any[] = [];
    rows.push({ 'Bo‘lim': 'GURUHLAR', 'F.I.Sh.': '', 'Telefon': '', 'Guruh': t.groups.join('; '), 'Sana': '', 'Narx': '', 'Izoh / sabab': '' });
    t.joined.forEach((x: any) => rows.push({ 'Bo‘lim': 'Kelgan', 'F.I.Sh.': x.name, 'Telefon': x.phone, 'Guruh': x.group, 'Sana': d(x.date), 'Narx': x.price, 'Izoh / sabab': x.state }));
    t.left.forEach((x: any) => rows.push({ 'Bo‘lim': 'Ketgan (arxiv)', 'F.I.Sh.': x.name, 'Telefon': x.phone, 'Guruh': x.group, 'Sana': d(x.date), 'Narx': x.price, 'Izoh / sabab': x.reason }));
    t.leftActive.forEach((x: any) => rows.push({ 'Bo‘lim': 'Aktivdan ketgan', 'F.I.Sh.': x?.name || '', 'Telefon': x?.phone || '', 'Guruh': '', 'Sana': '', 'Narx': '', 'Izoh / sabab': 'oy boshida aktiv edi' }));
    t.graduated.forEach((x: any) => rows.push({ 'Bo‘lim': 'Bitirgan', 'F.I.Sh.': x.name, 'Telefon': x.phone, 'Guruh': x.group, 'Sana': d(x.date), 'Narx': '', 'Izoh / sabab': '' }));
    rows.push({ 'Bo‘lim': 'XULOSA', 'F.I.Sh.': `Oy boshida ${t.start} → hozir ${t.now} (${t.delta >= 0 ? '+' : ''}${t.delta}) · Kelgan: ${t.joined.length} · Ketgan: ${t.left.length} (aktivdan ${t.leftActive.length}) · Konversiya: ${convTxt(t)}` });
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 16 }, { wch: 28 }, { wch: 16 }, { wch: 30 }, { wch: 12 }, { wch: 10 }, { wch: 40 }];
    XLSX.utils.book_append_sheet(wb, ws, sheetName(t.name, used));
  }
  const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('document', new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Oqituvchilar_${which === 'm' ? 'bu_oy' : 'otgan_oy'}_${dmy(r.mr.from).replace('.', '-')}.xlsx`);
  form.append('caption', `📥 O‘qituvchilar hisoboti · ${r.label}\n${T.length} ta o‘qituvchi: umumiy varaq + har biriga alohida varaq (guruhlar, kelgan, ketgan, bitirgan).`);
  const res = await tg(await token(), 'sendDocument', form);
  if (!res?.ok) await send(chatId, `⚠️ Fayl yuborilmadi: ${esc(res?.description || '')}`);
}

// =========================================================
// 📋 Vazifalar: "Arxiv o'quvchilaringiz bilan ishlang"
// =========================================================
async function newTaskPickTeacher(chatId: number) {
  const { data: users } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,employee_id').eq('role', 'teacher').order('full_name');
  const list = (users || []).filter(u => u.employee_id);
  if (!list.length) return void send(chatId, '⚠️ Botga ulangan o‘qituvchi yo‘q. O‘qituvchi botga /start yozib raqamini yuborsin, keyin uni “👩‍🏫 O‘qituvchi” sifatida tasdiqlang.', { reply_markup: menu() });
  await setSession(chatId, 'tnew', { teachers: list.map(u => ({ tg: u.tg_id, name: u.full_name, emp: u.employee_id })) });
  await send(chatId, '📋 <b>Yangi vazifa: arxiv o‘quvchilar bilan ishlash</b>\n\nQaysi o‘qituvchiga?', { reply_markup: { inline_keyboard: list.slice(0, 40).map((u, i) => [ib(`👩‍🏫 ${String(u.full_name).slice(0, 34)}`, `tt:${i}`)]) } });
}

async function createTask(chatId: number, s: Session, days: number, from: any) {
  const d = s.data;
  await typing(chatId);
  const r = await teacherReport(d.period, d.teacher.emp);
  if (!r.ok) return void send(chatId, `⚠️ ${esc(r.error)}`, { reply_markup: menu() });
  const t = (r.teachers || []).find((x: any) => x.teacherId === d.teacher.emp);
  const items = (t?.left || []).map((x: any) => ({ studentId: x.id, name: x.name, phone: x.phone, group: x.group, leftAt: x.date, reason: x.reason || '', comment: '', doneAt: null }));
  if (!items.length) { await setSession(chatId, null); return void send(chatId, `ℹ️ ${esc(d.teacher.name)}da ${r.label} davomida arxivga chiqqan o‘quvchi yo‘q.`, { reply_markup: menu() }); }
  const deadline = new Date(Date.now() + days * DAY);
  const { data: task } = await admin.from('crm_edu_tasks').insert({
    kind: 'archive', title: `Arxiv o‘quvchilar bilan ishlash · ${r.label}`, teacher_tg: d.teacher.tg, teacher_name: d.teacher.name, employee_id: d.teacher.emp,
    period_from: new Date(r.mr.from).toISOString(), period_to: new Date(r.mr.to).toISOString(), deadline: deadline.toISOString(), items, created_by: from?.id || null, last_reminded_at: new Date().toISOString()
  }).select('id').single();
  await setSession(chatId, null);
  await send(chatId, `✅ Vazifa yuborildi: <b>${esc(d.teacher.name)}</b>\n📋 ${items.length} ta arxiv o‘quvchi · ⏰ muddat: ${dmy(deadline.getTime())} ${hm(deadline.toISOString())}\nBot ustozga har 4 soatda eslatadi.`, { reply_markup: menu() });
  await send(d.teacher.tg, `📋 <b>Yangi vazifa</b> (${esc(from?.first_name || 'Top menejer')} tomonidan)\n\n<b>Arxiv o‘quvchilaringiz bilan ishlang</b> — ${esc(r.label)}\n👥 ${items.length} ta o‘quvchi\n⏰ Muddat: <b>${dmy(deadline.getTime())} ${hm(deadline.toISOString())}</b>\n\nHar biriga qo‘ng‘iroq qiling va natijani botda izoh qilib yozing. Bajarilmaguncha bot har 4 soatda eslatadi.`, {
    reply_markup: { inline_keyboard: [[ib('📋 Vazifani ochish', `tk:${task?.id}`)]] }
  });
}

const prog = (t: any) => { const n = (t.items || []).length, d = (t.items || []).filter((x: any) => x.doneAt).length; return { n, d }; };
const left = (iso: string) => { const ms = new Date(iso).getTime() - Date.now(); if (ms <= 0) return 'muddat o‘tdi'; const h = Math.floor(ms / 3600_000); return h >= 24 ? `${Math.floor(h / 24)} kun ${h % 24} soat qoldi` : `${h} soat qoldi`; };

async function myTasks(chatId: number) {
  const { data } = await admin.from('crm_edu_tasks').select('*').eq('teacher_tg', chatId).in('status', ['open', 'overdue']).order('deadline');
  if (!data?.length) return void send(chatId, '✅ Ochiq vazifa yo‘q.', { reply_markup: menu() });
  await send(chatId, '📋 <b>Vazifalarim</b>', { reply_markup: { inline_keyboard: data.map(t => { const p = prog(t); return [ib(`${t.status === 'overdue' ? '🔴' : '⏳'} ${p.d}/${p.n} · ${t.title.slice(0, 30)}`, `tk:${t.id}`)]; }) } });
}

async function openTask(chatId: number, id: number) {
  const { data: t } = await admin.from('crm_edu_tasks').select('*').eq('id', id).maybeSingle();
  if (!t || (role() === 'teacher' && Number(t.teacher_tg) !== chatId)) return void send(chatId, 'Vazifa topilmadi.', { reply_markup: menu() });
  const p = prog(t);
  const lines = (t.items || []).map((x: any, i: number) => `${x.doneAt ? '✅' : '⏳'} <b>${i + 1}. ${esc(x.name)}</b> · ${esc(x.phone)}\n   ${esc(x.group)} · chiqqan: ${x.leftAt ? dmy(new Date(x.leftAt).getTime()) : '—'}${x.reason ? ` · <i>${esc(String(x.reason).slice(0, 50))}</i>` : ''}${x.comment ? `\n   💬 ${esc(String(x.comment).slice(0, 100))}` : ''}`).join('\n');
  const isOwner = Number(t.teacher_tg) === chatId;
  const btns = isOwner ? (t.items || []).map((x: any, i: number) => ({ x, i })).filter(({ x }: any) => !x.doneAt).slice(0, 30).map(({ x, i }: any) => ib(`📞 ${i + 1}. ${x.name.slice(0, 24)}`, `ti:${t.id}:${i}`)) : [];
  const rows: any[] = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  if (!isOwner && role() === 'top' && ['open', 'overdue'].includes(t.status)) rows.push([ib('⛔ Vazifani bekor qilish', `tc:${t.id}`)]);
  await sendLong(chatId, `📋 <b>${esc(t.title)}</b>\n👩‍🏫 ${esc(t.teacher_name)} · ${p.d}/${p.n} bajarildi\n⏰ Muddat: ${dmy(new Date(t.deadline).getTime())} ${hm(t.deadline)} (${left(t.deadline)})${t.status === 'done' ? '\n✅ Bajarilgan' : t.status === 'overdue' ? '\n🔴 Muddati o‘tgan' : ''}\n\n${lines}` + (btns.length ? '\n\n📞 Qo‘ng‘iroq qilgach o‘quvchini tanlab izoh yozing 👇' : ''), { reply_markup: { inline_keyboard: rows } });
}

async function taskItemAsk(chatId: number, id: number, idx: number) {
  const { data: t } = await admin.from('crm_edu_tasks').select('*').eq('id', id).maybeSingle();
  const x = t?.items?.[idx];
  if (!t || !x || Number(t.teacher_tg) !== chatId) return void send(chatId, 'Topilmadi.', { reply_markup: menu() });
  await setSession(chatId, 'task_note', { id, idx });
  const prev = ((await edu('commentsFor', { studentIds: [x.studentId], limit: 3 })).comments || {})[x.studentId] || [];
  await send(chatId, `📞 <b>${esc(x.name)}</b>\n☎️ ${esc(x.phone)}\n👥 ${esc(x.group)}${x.reason ? `\n📝 Chiqish sababi: ${esc(x.reason)}` : ''}${prev.length ? `\n\n<b>Oldingi izohlar:</b>\n${prev.map((c: any) => noteLine(c, 120)).join('\n')}` : ''}\n\nQo‘ng‘iroq qiling va natijani yozing (masalan: “Dekabrdan qaytadi”, “Boshqa markazga o‘tgan”):`, { reply_markup: CANCEL_KB });
}

async function taskItemSave(chatId: number, s: Session, text: string, from: any) {
  if (text.length < 3) return void send(chatId, 'Izohni to‘liqroq yozing.');
  const { data: t } = await admin.from('crm_edu_tasks').select('*').eq('id', s.data.id).maybeSingle();
  if (!t || !t.items?.[s.data.idx]) return;
  const res = await taskItemDo(t, s.data.idx, text, chatId);
  await setSession(chatId, null);
  await send(chatId, `✅ Saqlandi${res.eduOk ? ' (Edutizim kartasiga ham yozildi)' : ''}: ${esc(res.name)}`, { reply_markup: menu() });
  if (res.allDone) {
    await sticker(chatId, 'bajarildi');
    await send(chatId, '🎉 Vazifa to‘liq bajarildi. Rahmat!');
    return;
  }
  return openTask(chatId, t.id);
}
// O'quvchi bo'yicha natija (bot va Mini App uchun bitta): Edutizim kartasiga izoh + belgi; hammasi tugasa — rahbarga
async function taskItemDo(t: any, idx: number, text: string, chatId: number) {
  const items = [...(t.items || [])];
  const x = items[idx];
  const r = await edu('comment', { studentId: x.studentId, text: text.slice(0, 900), prefix: `[Ustoz ${t.teacher_name}] `, asTg: chatId });
  items[idx] = { ...x, comment: text.slice(0, 500), doneAt: new Date().toISOString() };
  const allDone = items.every((i: any) => i.doneAt);
  await admin.from('crm_edu_tasks').update({ items, ...(allDone ? { status: 'done', done_at: new Date().toISOString() } : {}) }).eq('id', t.id);
  if (allDone) await notifyTops(`✅ <b>${esc(t.teacher_name)}</b> vazifani bajardi: ${esc(t.title)} (${items.length} ta)`, { reply_markup: { inline_keyboard: [[ib('📋 Ko‘rish', `tk:${t.id}`)]] } });
  return { eduOk: !!r.ok, allDone, name: String(x.name || '') };
}

async function tasksTop(chatId: number) {
  const { data } = await admin.from('crm_edu_tasks').select('*').neq('status', 'cancelled').order('created_at', { ascending: false }).limit(20);
  const rows = (data || []).map(t => { const p = prog(t); return [ib(`${t.status === 'done' ? '✅' : t.status === 'overdue' ? '🔴' : '⏳'} ${String(t.teacher_name).slice(0, 18)} · ${p.d}/${p.n}`, `tk:${t.id}`)]; });
  rows.push([ib('➕ Yangi vazifa', 'tnew')]);
  await send(chatId, `📋 <b>Vazifalar</b>\n\n${(data || []).length ? (data || []).map(t => { const p = prog(t); return `${t.status === 'done' ? '✅' : t.status === 'overdue' ? '🔴' : '⏳'} ${esc(t.teacher_name)} — ${p.d}/${p.n} · ⏰ ${dmy(new Date(t.deadline).getTime())}`; }).join('\n') : 'Hali vazifa yo‘q.'}`, { reply_markup: { inline_keyboard: rows } });
}

async function myStats(chatId: number, which: 'm' | 'pm' = 'm') {
  const u = me();
  if (!u?.employee_id) return void send(chatId, '⚠️ Edutizim’dagi o‘qituvchi profilingiz topilmadi (telefon mos emas). Top menejerga murojaat qiling.', { reply_markup: menu() });
  await typing(chatId);
  const r = await teacherReport(which, u.employee_id);
  if (!r.ok) return void send(chatId, `⚠️ ${esc(r.error)}`, { reply_markup: menu() });
  const t = (r.teachers || []).find((x: any) => x.teacherId === u.employee_id);
  if (!t) return void send(chatId, `ℹ️ ${r.label} uchun ma’lumot yo‘q.`, { reply_markup: menu() });
  await send(chatId,
    `📊 <b>Mening natijam · ${r.label}</b>\n\n🗓 Oy boshida: <b>${t.start}</b> → hozir: <b>${t.now}</b> (${t.delta > 0 ? '📈 +' + t.delta : t.delta < 0 ? '📉 ' + t.delta : '➖ 0'})\n🗂 Guruhlar: ${t.groups.length}\n${t.groups.map((g: string) => '   • ' + esc(g)).join('\n')}\n\n` +
    `➕ Yangi kelgan: <b>${t.joined.length}</b>\n➖ Ketgan: <b>${t.left.length}</b> · shundan aktivdan: <b>${t.leftActive.length}</b>\n🎓 Bitirgan: ${t.graduated.length}\n\n` +
    `🔁 <b>Konversiya</b>: ${convTxt(t)}\n<i>Sinov darsiga kelganlardan shu oy guruhga qo‘shilganlar ulushi</i>` +
    (t.joined.length ? `\n\n<b>Yangi kelganlar:</b>\n${t.joined.slice(0, 20).map((x: any) => `• ${esc(x.name)} · ${esc(x.group)} · ${dmy(new Date(x.date).getTime())}`).join('\n')}` : '') +
    (t.left.length ? `\n\n<b>Arxivdagilar:</b>\n${t.left.slice(0, 25).map((x: any) => `• ${esc(x.name)} · ${esc(x.phone)} · ${dmy(new Date(x.date).getTime())}${x.reason ? ` — <i>${esc(String(x.reason).slice(0, 50))}</i>` : ''}`).join('\n')}` : ''),
    { reply_markup: { inline_keyboard: [[ib(which === 'm' ? '• Bu oy' : 'Bu oy', 'my:m'), ib(which === 'pm' ? '• O‘tgan oy' : 'O‘tgan oy', 'my:pm')]] } });
}

// =========================================================
// Router
// =========================================================

// =========================================================
// 🎓 Bitiruvchi buyurtma + 📈 Daraja ko'tarish — ichki jadval (Google Sheet o'rniga)
// Ustoz: guruh (Edutizim) → o'quvchi → imtihon ruxsatnomasi (rasm/PDF/fayl, bir necha sahifa) → barcha menejerlarga so'rov.
// Menejer: 📥 ruxsatnoma → ✅ qabul → 🎓 bitirdi / ❌ rad (sabab). Fayllar Telegram'da (file_id), holatlar — crm_grad_requests.
// Google Forma (bitiruvchilar) Google akkauntga kirishni talab qiladi (fayl yuklash savoli) — bot unga yozolmaydi.
// Edutizim'ga hech narsa yozilmaydi (faqat o'qiladi).
// =========================================================
type GrGroup = { id: string; name: string; course: string; level: string; branchId: string; branchName: string; students: number };
type GrFile = { file_id: string; file_unique_id?: string | null; kind: string; name?: string | null; mime?: string | null };
const GR_ST: Record<string, string> = { new: '⏳ Yangi', accepted: '✅ Qabul qilindi', graduated: '🎓 Bitirdi', rejected: '❌ Rad etildi' };
const GR_MGR: Role[] = ['top', 'senior', 'service'];
const isEnglishCourse = (c: string) => /ingliz|english|ielts|cefr/i.test(String(c || ''));
const isKidsGroup = (x: any) => /kids|kid's|bolalar/i.test(`${x?.group_name || x?.name || ''} ${x?.sub_course || x?.level || ''} ${x?.level_from || ''}`);
const tsUz = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const d = new Date(new Date(iso).getTime() + TZ), p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};
const whoOf = (from: any) => String(me()?.full_name || [from?.first_name, from?.last_name].filter(Boolean).join(' ') || 'Menejer').split('|')[0].trim();

// Ustozning aktiv guruhlari (Edutizim sinxroni: crm_edu_groups.data.teacherId)
async function grGroups(empId?: string | null): Promise<GrGroup[]> {
  if (!empId) return [];
  const { data } = await admin.from('crm_edu_groups').select('id,name,data').eq('data->>teacherId', String(empId));
  return (data || []).filter((g: any) => (g.data?.state || 'active') === 'active').map((g: any) => ({
    id: String(g.id), name: String(g.data?.name || g.name || '').replace(/\s+/g, ' ').trim() || 'Guruh', course: String(g.data?.course?.name || ''),
    level: String(g.data?.subCourse?.name || ''), branchId: String(g.data?._branch?.id || g.data?.branchId || ''),
    branchName: brShort(String(g.data?._branch?.name || '')), students: Number(g.data?.students) || 0
  })).sort((a: GrGroup, b: GrGroup) => a.name.localeCompare(b.name));
}
// Guruhdagi aktiv o'quvchilar: avval sinxron bazadan, bo'lmasa Edutizim'dan o'qiladi
async function grStudents(groupId: string, empId?: string | null): Promise<{ id: string; name: string }[]> {
  const { data } = await admin.from('crm_edu_students').select('id,full_name,data').contains('data', { groupsList: [{ _id: groupId, state: 'active' }] }).limit(300);
  let L = (data || []).map((s: any) => ({ id: String(s.id), name: String(s.full_name || [s.data?.firstName, s.data?.lastName].filter(Boolean).join(' ') || 'O‘quvchi').replace(/\s+/g, ' ').trim() }));
  if (!L.length && empId) { try { L = await groupActiveStudents(String(empId), groupId); } catch (e) { console.error('grStudents', String(e)); } }
  return L.sort((a, b) => a.name.localeCompare(b.name));
}
// Tug'ilgan sana → o'quv yili boshlangan yilda nechaga to'ladi (14+ — 8-sinf va undan yuqori)
const LU_LEVELS = ['Beginner', 'Elementary', 'Pre-Intermediate', 'Intermediate', 'Upper-Intermediate', 'IELTS', 'CEFR', 'Level 1 kids', 'Level 2 kids', 'Level 3 kids'];
const LU_VOUCHER = 100000, LU_MIN = 5, LU_AGE = 14;
const LU_ST: Record<string, string> = { sent: '⏳ Tasdiq kutilmoqda', approved: '✅ Tasdiqlandi — jamoaviy rasm kutilmoqda', rejected: '❌ Rad etildi', photo: '📸 Rasm tekshirilmoqda', done: '🏁 Yakunlandi' };
const schoolYear = () => { const d = new Date(Date.now() + TZ); return d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; };
const birthYear = (bd: unknown): number | null => {
  const s = String(bd ?? '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) { const t = Date.parse(s); if (!isNaN(t)) return new Date(t + TZ).getUTCFullYear(); }
  const m = s.match(/(19|20)\d{2}/);
  return m ? Number(m[0]) : null;
};
const ageInSchoolYear = (bd: unknown) => { const y = birthYear(bd); return y ? schoolYear() - y : null; };
async function grBirths(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const u = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < u.length; i += 200) {
    const { data } = await admin.from('crm_edu_students').select('id,bd:data->>birthdate').in('id', u.slice(i, i + 200));
    (data || []).forEach((r: any) => { if (r.bd) out.set(String(r.id), String(r.bd)); });
  }
  return out;
}
// Barcha menejerlar: katta, servis, rahbar, top (+ bot adminlari)
async function grManagers(): Promise<string[]> {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id').in('role', ['senior', 'service', 'director', 'top']);
  return [...new Set([...(data || []).map((r: any) => String(r.tg_id)), ...(await topIds())])];
}
async function grBroadcast(ids: string[], text: string, kb: any, except?: number) {
  const refs: { c: string; m: number }[] = [];
  for (const id of ids) {
    if (except && id === String(except)) continue;
    const r = await send(id, text, { reply_markup: kb }).catch(() => null);
    if (r?.ok && r.result?.message_id) refs.push({ c: id, m: r.result.message_id });
  }
  return refs;
}
// Boshqa menejerlardagi xabar ham yangilanadi (kim qabul qilgani ko'rinadi)
async function grEditAll(refs: any[], text: string, kb: any) {
  for (const x of refs || []) await tg(await token(), 'editMessageText', { chat_id: x.c, message_id: x.m, text: text.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: kb }).catch(() => null);
}
const inRefs = (refs: any[], chatId: number, msgId?: number) => !!msgId && (refs || []).some((x: any) => String(x.c) === String(chatId) && Number(x.m) === Number(msgId));
// Bir nechta fayl (albom): har fayl alohida qator — bir vaqtda kelgan rasmlar yo'qolmaydi; "Davom etish" da yig'iladi
async function upPut(chatId: number, scope: string, m: any): Promise<number> {
  const ph = m.photo?.length ? m.photo[m.photo.length - 1] : null, doc = m.document || null;
  const f = ph ? { file_id: ph.file_id, file_unique_id: ph.file_unique_id || null, kind: 'photo', name: null, mime: 'image/jpeg' }
    : doc ? { file_id: doc.file_id, file_unique_id: doc.file_unique_id || null, kind: 'document', name: doc.file_name || null, mime: doc.mime_type || null } : null;
  if (!f) return 0;
  await admin.from('crm_bot_upload_tmp').insert({ chat_id: chatId, scope, ...f });
  admin.from('crm_bot_upload_tmp').delete().lt('created_at', new Date(Date.now() - 3 * DAY).toISOString()).then(() => {}, () => {});
  const { count } = await admin.from('crm_bot_upload_tmp').select('id', { count: 'exact', head: true }).eq('chat_id', chatId).eq('scope', scope);
  return count || 1;
}
async function upTake(chatId: number, scope: string): Promise<GrFile[]> {
  const { data } = await admin.from('crm_bot_upload_tmp').select('file_id,file_unique_id,kind,name,mime').eq('chat_id', chatId).eq('scope', scope).order('id');
  const seen = new Set<string>();
  return ((data || []) as GrFile[]).filter(f => { const k = f.file_unique_id || f.file_id; if (seen.has(k)) return false; seen.add(k); return true; });
}
async function upClear(chatId: number, scope: string) { if (scope) await admin.from('crm_bot_upload_tmp').delete().eq('chat_id', chatId).eq('scope', scope); }
async function sendFiles(chatId: number | string, files: GrFile[], caption: string) {
  let ok = 0;
  for (const [i, f] of (files || []).entries()) {
    const photo = f.kind === 'photo';
    const r = await tg(await token(), photo ? 'sendPhoto' : 'sendDocument', { chat_id: chatId, [photo ? 'photo' : 'document']: f.file_id, ...(i === 0 ? { caption: caption.slice(0, 1000), parse_mode: 'HTML' } : {}) }).catch(() => null);
    if (r?.ok) ok++;
  }
  if (!ok) await send(chatId, '⚠️ Fayl yuborilmadi (Telegram’da topilmadi).');
  return ok;
}
async function xlsxSend(chatId: number | string, wb: any, fname: string, caption = '') {
  const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  const f = new FormData();
  f.append('chat_id', String(chatId));
  f.append('document', new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fname);
  if (caption) { f.append('caption', caption.slice(0, 1000)); f.append('parse_mode', 'HTML'); }
  const r = await tg(await token(), 'sendDocument', f).catch(() => null);
  if (!r?.ok) await send(chatId, `⚠️ Excel yuborilmadi: ${esc(r?.description || '')}`);
}
const safeName = (s: string) => String(s || 'guruh').replace(/[^\p{L}\p{N}\-]+/gu, '_').replace(/_+/g, '_').slice(0, 30);

// ---------- 🎓 Bitiruvchi: ustoz ----------
const grFilesOf = (x: any): GrFile[] => Array.isArray(x?.files) && x.files.length ? x.files : x?.file_id ? [{ file_id: x.file_id, kind: x.file_kind || 'document', name: x.file_name }] : [];
function grCard(x: any) {
  const nf = grFilesOf(x).length;
  return `🎓 <b>Bitiruvchi buyurtma #${x.id}</b> · ${GR_ST[x.status] || esc(x.status)}\n\n` +
    `👤 O‘quvchi: <b>${esc(x.student_name)}</b>\n👥 Guruh: ${esc(x.group_name || '—')}${x.course ? ` · ${esc(x.course)}` : ''}${x.level ? ` · ${esc(x.level)}` : ''}\n` +
    `👩‍🏫 Ustoz: ${esc(x.teacher_name || '—')}${x.branch_name ? `\n🏫 ${esc(x.branch_name)}` : ''}\n📅 ${tsUz(x.created_at)}${nf ? ` · 📎 ruxsatnoma: ${nf} ta fayl` : ''}${x.note ? `\n💬 ${esc(x.note)}` : ''}` +
    (x.handled_by_name ? `\n\n🧑‍💼 ${esc(x.handled_by_name)}${x.accepted_at ? ` · qabul: ${tsUz(x.accepted_at)}` : ''}${x.graduated_at ? `\n🎓 Bitirdi: ${tsUz(x.graduated_at)}` : ''}` : '') +
    (x.status === 'rejected' ? `\n❌ Sabab: ${esc(x.reject_reason || '—')}` : '');
}
// 📝 Bitiruvchilar Google Formasi: menejer ruxsatnomani shu yerga yuklaydi (Google'ga kirish va fayl yuklash kerak — bot o'zi yozolmaydi)
const GR_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSdD97YSszT9MD2BzlUOayMPpp78A5XmCnNh8VahKLexxeRXcw/viewform';
const grFormBtn = (text = '📝 Ruxsatnomani Google Formaga yuklash') => ({ text, url: GR_FORM_URL });
function grKb(x: any) {
  const f = grFilesOf(x).length ? [ib('📥 Ruxsatnomani yuklab olish', `gr:f:${x.id}`)] : [];
  const rows: any[][] = [f];
  if (x.status !== 'rejected') rows.push([grFormBtn()]);
  if (x.status === 'new') rows.push([ib('✅ Qabul qildim', `gr:a:${x.id}`), ib('❌ Rad etish', `gr:r:${x.id}`)]);
  if (x.status === 'accepted') rows.push([ib('🎓 Bitirdi', `gr:d:${x.id}`), ib('❌ Rad etish', `gr:r:${x.id}`)]);
  return { inline_keyboard: rows.filter(r => r.length) };
}
async function grStart(chatId: number) {
  const emp = me()?.employee_id;
  if (!emp) return void send(chatId, '⚠️ Profilingiz Edutizimdagi ustozga bog‘lanmagan — top menejerga ayting.', { reply_markup: menu() });
  const groups = await grGroups(emp);
  if (!groups.length) return void send(chatId, '🎓 Edutizim’da sizning aktiv guruhingiz topilmadi. Guruh yaqinda ochilgan bo‘lsa, ma’lumot har soatda yangilanadi.', { reply_markup: menu() });
  await setSession(chatId, 'gr_g', { groups });
  await send(chatId, `🎓 <b>Bitiruvchi buyurtma</b>\n\n1️⃣ Guruh → 2️⃣ O‘quvchi → 3️⃣ Imtihon ruxsatnomasi (rasm yoki fayl) → menejerlarga so‘rov.\nRuxsatnoma yuklanmaguncha so‘rov yuborilmaydi.\n\nQaysi guruh?`, {
    reply_markup: { inline_keyboard: [...groups.slice(0, 40).map((g, i) => [ib(`👥 ${g.name}${g.level ? ' · ' + g.level : ''} · ${g.students} o‘q.`.slice(0, 60), `gr:g:${i}`)]), [ib('📋 Mening so‘rovlarim', 'gr:my')]] }
  });
}
async function grPickStudent(chatId: number, g: GrGroup) {
  await typing(chatId);
  const L = await grStudents(g.id, me()?.employee_id);
  if (!L.length) return void send(chatId, 'Bu guruhda aktiv o‘quvchi topilmadi.', { reply_markup: menu() });
  const { data: ex } = await admin.from('crm_grad_requests').select('student_id,status').eq('group_id', g.id).eq('source', 'bot').neq('status', 'rejected');
  const done = new Map((ex || []).map((x: any) => [String(x.student_id), String(x.status)]));
  const studs = L.map(x => ({ id: x.id, name: x.name, st: done.get(x.id) || '' }));
  await setSession(chatId, 'gr_s', { group: g, studs });
  await send(chatId, `🎓 <b>${esc(g.name)}</b>${g.level ? ' · ' + esc(g.level) : ''}\n\nQaysi o‘quvchi bitiryapti?${studs.some(s => s.st) ? '\n<i>✅ / 🎓 belgili — so‘rov allaqachon yuborilgan.</i>' : ''}`, {
    reply_markup: { inline_keyboard: [...studs.slice(0, 60).map((x, i) => [ib(`${x.st === 'graduated' ? '🎓 ' : x.st ? '✅ ' : ''}${x.name}`.slice(0, 60), `gr:s:${i}`)]), [ib('⬅️ Guruhlar', 'gr:new')]] }
  });
}
async function grAskFile(chatId: number, d: any) {
  const scope = `gr:${Date.now()}`;
  await setSession(chatId, 'gr_file', { ...d, scope });
  await send(chatId, `👤 <b>${esc(d.student.name)}</b> · ${esc(d.group.name)}\n\n📎 <b>Imtihon ruxsatnomasini yuboring</b> — rasm, PDF yoki boshqa fayl.\nBir necha sahifa bo‘lsa, hammasini yuboring, keyin “➡️ Davom etish”.\n\n<i>Ruxsatnoma yuklanmaguncha so‘rov menejerga bormaydi.</i>`, { reply_markup: CANCEL_KB });
}
async function grConfirm(chatId: number, d: any) {
  await setSession(chatId, 'gr_ok', d);
  await send(chatId, `🧾 <b>Tekshiring</b>\n\n👤 O‘quvchi: <b>${esc(d.student.name)}</b>\n👥 Guruh: ${esc(d.group.name)}${d.group.level ? ` · ${esc(d.group.level)}` : ''}${d.group.branchName ? `\n🏫 ${esc(d.group.branchName)}` : ''}\n📎 Ruxsatnoma: <b>${(d.files || []).length} ta fayl</b>${d.note ? `\n💬 ${esc(d.note)}` : ''}\n\n“✅ Yuborish” bosilsa barcha menejerlarga boradi.`, {
    reply_markup: { inline_keyboard: [[ib('✅ Yuborish', 'gr:ok'), ib('❌ Bekor', 'x')]] }
  });
}
// Yozish va menejerlarga tarqatish — bot (grSubmit) va ilova (grSend) uchun bitta
async function grCreate(d: any, from: any, chatId: number): Promise<{ x?: any; dup?: boolean; error?: string; refs?: number }> {
  const u = me(), g = d.group, files: GrFile[] = d.files || [];
  const f0 = files[0];
  const { data: x, error } = await admin.from('crm_grad_requests').insert({
    teacher_tg: from.id, teacher_name: u?.full_name || from.first_name || 'Ustoz', employee_id: u?.employee_id || null,
    branch_id: g.branchId || null, branch_name: g.branchName || null, group_id: g.id, group_name: g.name, course: g.course || null, level: g.level || null,
    student_id: d.student.id, student_name: d.student.name, file_id: f0.file_id, file_unique_id: f0.file_unique_id || null, file_kind: f0.kind, file_name: f0.name || null, mime: f0.mime || null,
    files, note: d.note || null
  }).select('*').single();
  if (error?.code === '23505') return { dup: true };
  if (error || !x) return { error: error?.message || '' };
  await upClear(chatId, d.scope);
  const refs = await grBroadcast(await grManagers(), grCard(x), grKb(x), from.id);
  await admin.from('crm_grad_requests').update({ msg_refs: refs }).eq('id', x.id);
  return { x, refs: refs.length };
}
async function grSubmit(chatId: number, d: any, from: any) {
  if (!(d.files || []).length) return grAskFile(chatId, d);
  await setSession(chatId, null); // ikki marta bosilsa — ikkinchisida sessiya yo'q
  const R = await grCreate(d, from, chatId);
  if (R.dup) return void send(chatId, `ℹ️ <b>${esc(d.student.name)}</b> uchun bu guruhdan so‘rov allaqachon yuborilgan. “📋 Mening so‘rovlarim” da holatini ko‘ring.`, { reply_markup: menu() });
  if (R.error !== undefined || !R.x) return void send(chatId, `⚠️ Saqlanmadi: ${esc(R.error || '')}`, { reply_markup: menu() });
  await send(chatId, `✅ So‘rov <b>#${R.x.id}</b> yuborildi — ${R.refs} ta menejerga.\nHolati o‘zgarsa shu yerga xabar keladi.`, { reply_markup: menu() });
}
async function grMine(chatId: number, tgId: number) {
  const { data } = await admin.from('crm_grad_requests').select('id,student_name,group_name,status,created_at,reject_reason').eq('teacher_tg', tgId).order('created_at', { ascending: false }).limit(20);
  const L = data || [];
  await send(chatId, L.length ? `📋 <b>Bitiruvchi so‘rovlarim (${L.length})</b>\n\n${L.map((x: any) => `<b>#${x.id}</b> · ${esc(x.student_name)} · ${esc(x.group_name || '')}\n   ${GR_ST[x.status] || x.status} · ${tsUz(x.created_at)}${x.status === 'rejected' && x.reject_reason ? `\n   ❌ ${esc(x.reject_reason)}` : ''}`).join('\n')}`.slice(0, 4000) : '📋 Hali bitiruvchi so‘rovi yubormagansiz.', {
    reply_markup: { inline_keyboard: [...pairs(L.slice(0, 10).map((x: any) => ib(`#${x.id} ${x.student_name}`.slice(0, 30), `gr:o:${x.id}`))), [ib('➕ Yangi so‘rov', 'gr:new')]] }
  });
}
// ---------- 🎓 Bitiruvchi: menejer ----------
// quiet — ilovadan: menejer chatiga karta/eslatma yuborilmaydi (ilova o'zi ko'rsatadi); ustozga xabar va boshqa menejerlardagi kartalar odatdagidek
async function grSetStatus(chatId: number, id: number, st: 'accepted' | 'graduated' | 'rejected', from: any, reason = '', msgId?: number, quiet = false): Promise<{ ok: boolean; msg?: string }> {
  const who = whoOf(from), now = new Date().toISOString();
  const { data: x0 } = await admin.from('crm_grad_requests').select('*').eq('id', id).maybeSingle();
  if (!x0) { if (!quiet) await send(chatId, 'So‘rov topilmadi.'); return { ok: false, msg: 'So‘rov topilmadi.' }; }
  const patch: Record<string, unknown> = st === 'accepted' ? { status: st, accepted_at: now, handled_by_tg: from.id, handled_by_name: who }
    : st === 'graduated' ? { status: st, graduated_at: now, accepted_at: x0.accepted_at || now, handled_by_tg: x0.handled_by_tg || from.id, handled_by_name: x0.handled_by_name || who }
    : { status: st, rejected_at: now, reject_reason: reason || null, handled_by_tg: from.id, handled_by_name: who };
  const { data: up } = await admin.from('crm_grad_requests').update(patch).eq('id', id).in('status', st === 'accepted' ? ['new'] : ['new', 'accepted']).select('*');
  if (!up?.length) {
    if (!quiet) await send(chatId, `ℹ️ #${id} — ${GR_ST[x0.status] || x0.status}${x0.handled_by_name ? ` (${esc(x0.handled_by_name)})` : ''}.`);
    return { ok: false, msg: `ℹ️ #${id} — ${GR_ST[x0.status] || x0.status}${x0.handled_by_name ? ` (${x0.handled_by_name})` : ''}.` };
  }
  const x = up[0];
  await grEditAll(x.msg_refs, grCard(x), grKb(x));
  if (!quiet && !inRefs(x.msg_refs, chatId, msgId)) await send(chatId, grCard(x), { reply_markup: grKb(x) });
  const line = st === 'accepted' ? `✅ <b>${esc(who)}</b> bitiruvchi so‘rovingizni qabul qildi.` : st === 'graduated' ? `🎓 <b>${esc(x.student_name)}</b> — bitirdi deb belgilandi (${esc(who)}).` : `❌ Bitiruvchi so‘rovingiz rad etildi (${esc(who)}).\nSabab: ${esc(reason || '—')}`;
  if (x.teacher_tg && String(x.teacher_tg) !== String(from.id)) await send(x.teacher_tg, `${line}\n\n${grCard(x)}`).catch(() => {});
  if (st === 'graduated' && !quiet) await send(chatId, `📝 <b>${esc(x.student_name)}</b> — endi ruxsatnomani Google Formaga yuklang:\n1) 📥 ruxsatnomani yuklab oling\n2) 📝 formani oching va faylni biriktiring`, { reply_markup: { inline_keyboard: [...(grFilesOf(x).length ? [[ib('📥 Ruxsatnomani yuklab olish', `gr:f:${x.id}`)]] : []), [grFormBtn('📝 Google Formani ochish')]] } });
  return { ok: true };
}
async function grAll(): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data } = await admin.from('crm_grad_requests').select('id,created_at,teacher_name,branch_name,group_name,course,level,student_name,status,handled_by_name,accepted_at,graduated_at,rejected_at,reject_reason,note,source,files,file_id,extra')
      .order('created_at', { ascending: false }).range(from, from + 999);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
async function grReport(chatId: number) {
  await typing(chatId);
  const rows = await grAll();
  const now = new Date(Date.now() + TZ);
  const m0 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - TZ).toISOString();
  const mon = rows.filter(x => x.created_at >= m0);
  const cnt = (L: any[], st: string) => L.filter(x => x.status === st).length;
  const line = (L: any[]) => `<b>${L.length}</b> ta · ⏳ ${cnt(L, 'new')} · ✅ ${cnt(L, 'accepted')} · 🎓 ${cnt(L, 'graduated')} · ❌ ${cnt(L, 'rejected')}`;
  const bot = rows.filter(x => x.source !== 'sheet' && x.accepted_at);
  const avgH = bot.length ? bot.reduce((a, x) => a + (Date.parse(x.accepted_at) - Date.parse(x.created_at)), 0) / bot.length / 3600_000 : null;
  const late = rows.filter(x => x.status === 'new' && Date.now() - Date.parse(x.created_at) > DAY).length;
  const group = (key: (x: any) => string) => {
    const m = new Map<string, { n: number; g: number; w: number }>();
    for (const x of rows) { const k = key(x) || '—'; const v = m.get(k) || { n: 0, g: 0, w: 0 }; v.n++; if (x.status === 'graduated') v.g++; if (x.status === 'new' || x.status === 'accepted') v.w++; m.set(k, v); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  };
  const T = group(x => x.teacher_name), B = group(x => x.branch_name), G = group(x => x.group_name);
  const text = `🎓 <b>Bitiruvchilar — to‘liq hisobot</b>\n\n` +
    `📦 <b>Jami:</b> ${line(rows)}\n📅 <b>Bu oy (${OY_UZ[now.getUTCMonth()].toLowerCase()}):</b> ${line(mon)}\n` +
    (avgH !== null ? `⏱ O‘rtacha qabul qilish vaqti: <b>${avgH < 1 ? Math.round(avgH * 60) + ' daq' : (Math.round(avgH * 10) / 10).toString().replace('.', ',') + ' soat'}</b>\n` : '') +
    (late ? `⚠️ 24 soatdan ko‘p javobsiz turgan: <b>${late}</b> ta\n` : '') +
    (T.length ? `\n👩‍🏫 <b>Ustozlar bo‘yicha</b> (jami · 🎓 bitirdi · ⏳ jarayonda):\n${T.slice(0, 15).map(([k, v], i) => `${i + 1}. ${esc(k)} — <b>${v.n}</b> · 🎓 ${v.g} · ⏳ ${v.w}`).join('\n')}\n` : '') +
    (B.length > 1 || (B[0] && B[0][0] !== '—') ? `\n🏫 <b>Filiallar:</b> ${B.map(([k, v]) => `${esc(k)} — ${v.n} (🎓 ${v.g})`).join(' · ')}\n` : '') +
    (G.length ? `\n👥 <b>Eng ko‘p bitiruvchi guruhlar:</b>\n${G.slice(0, 5).map(([k, v], i) => `${i + 1}. ${esc(k)} — ${v.n}`).join('\n')}\n` : '') +
    (!rows.length ? '\n<i>Hali so‘rov yo‘q. Ustoz “🎓 Bitiruvchi buyurtma” orqali yuboradi.</i>\n' : '') +
    `\n<i>📊 Excel — Google Sheet o‘rnidagi to‘liq jadval (bitiruvchilar + daraja ko‘tarishlar).</i>`;
  const kb: any[][] = [
    [ib(`⏳ Yangi (${cnt(rows, 'new')})`, 'gr:l:new:0'), ib(`✅ Qabul (${cnt(rows, 'accepted')})`, 'gr:l:accepted:0')],
    [ib(`🎓 Bitirdi (${cnt(rows, 'graduated')})`, 'gr:l:graduated:0'), ib(`❌ Rad (${cnt(rows, 'rejected')})`, 'gr:l:rejected:0')],
    [ib('📋 Hammasi', 'gr:l:all:0'), ib('📊 Excel (to‘liq jadval)', 'gr:x')],
    [ib('📈 Daraja ko‘tarishlar', 'lu:rep')],
    [grFormBtn('📝 Google Forma (ruxsatnoma yuklash)')]
  ];
  if (role() === 'top') kb.push([ib('📥 Eski jadvalni import (xlsx/csv)', 'gr:imp')]);
  await sendLong(chatId, text, { reply_markup: { inline_keyboard: kb } });
}
async function grList(chatId: number, st: string, page: number) {
  const all = (await grAll()).filter(x => st === 'all' || x.status === st);
  const per = 10, pages = Math.max(1, Math.ceil(all.length / per)), pg = Math.min(Math.max(0, page), pages - 1);
  const L = all.slice(pg * per, pg * per + per);
  const title = st === 'all' ? '📋 Hammasi' : GR_ST[st] || st;
  const body = L.map(x => `<b>#${x.id}</b> · ${tsUz(x.created_at).slice(0, 10)} · <b>${esc(x.student_name)}</b>\n   👥 ${esc(x.group_name || '—')} · 👩‍🏫 ${esc(x.teacher_name || '—')}${st === 'all' ? `\n   ${GR_ST[x.status] || x.status}` : ''}${x.source === 'sheet' ? ' · <i>eski jadval</i>' : ''}`).join('\n');
  const nav = [...(pg > 0 ? [ib('⬅️', `gr:l:${st}:${pg - 1}`)] : []), ib(`${pg + 1}/${pages}`, 'gr:rep'), ...(pg < pages - 1 ? [ib('➡️', `gr:l:${st}:${pg + 1}`)] : [])];
  await send(chatId, `🎓 <b>Bitiruvchilar · ${title}</b> (${all.length})\n\n${body || '—'}`.slice(0, 4000), {
    reply_markup: { inline_keyboard: [...pairs(L.map(x => ib(`#${x.id} ${String(x.student_name || '').slice(0, 22)}`, `gr:o:${x.id}`))), nav, [ib('⬅️ Hisobot', 'gr:rep')]] }
  });
}
async function luAll(): Promise<any[]> {
  const { data } = await admin.from('crm_level_ups').select('id,created_at,teacher_name,branch_name,group_name,course,level_from,level_to,participants,winner_name,status,approved_by,approved_at,reject_reason,photo_at,voucher_id,voucher_note,book_order_id').order('created_at', { ascending: false }).limit(5000);
  return data || [];
}
async function grExcel(chatId: number) {
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'upload_document' }).catch(() => {});
  const [rows, lus] = await Promise.all([grAll(), luAll()]);
  const wb = XLSX.utils.book_new();
  const d1 = [['№', 'Sana', 'Filial', 'Ustoz', 'Guruh', 'Kurs', 'Daraja', 'O‘quvchi', 'Holat', 'Menejer', 'Qabul qilingan', 'Bitirgan sana', 'Rad sababi', 'Izoh', 'Ruxsatnoma', 'Manba'],
    ...rows.map(x => [x.id, tsUz(x.created_at), x.branch_name || '', x.teacher_name || '', x.group_name || '', x.course || '', x.level || '', x.student_name || '', (GR_ST[x.status] || x.status).replace(/^\S+\s/, ''), x.handled_by_name || '',
      x.accepted_at ? tsUz(x.accepted_at) : '', x.graduated_at ? tsUz(x.graduated_at) : '', x.reject_reason || '', x.note || '', grFilesOf(x).length ? `${grFilesOf(x).length} ta fayl (botda)` : '', x.source === 'sheet' ? 'Eski jadval' : 'Bot'])];
  const ws1 = XLSX.utils.aoa_to_sheet(d1);
  ws1['!cols'] = [{ wch: 6 }, { wch: 17 }, { wch: 14 }, { wch: 24 }, { wch: 26 }, { wch: 20 }, { wch: 14 }, { wch: 28 }, { wch: 14 }, { wch: 20 }, { wch: 17 }, { wch: 17 }, { wch: 24 }, { wch: 28 }, { wch: 16 }, { wch: 11 }];
  XLSX.utils.book_append_sheet(wb, ws1, 'Bitiruvchilar');
  const tm = new Map<string, number[]>();
  rows.forEach(x => { const k = x.teacher_name || '—'; const v = tm.get(k) || [0, 0, 0, 0, 0]; v[0]++; v[['new', 'accepted', 'graduated', 'rejected'].indexOf(x.status) + 1]++; tm.set(k, v); });
  const ws2 = XLSX.utils.aoa_to_sheet([['Ustoz', 'Jami', 'Yangi', 'Qabul qilingan', 'Bitirdi', 'Rad etilgan'], ...[...tm.entries()].sort((a, b) => b[1][0] - a[1][0]).map(([k, v]) => [k, ...v])]);
  ws2['!cols'] = [{ wch: 28 }, { wch: 8 }, { wch: 8 }, { wch: 14 }, { wch: 8 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Ustozlar');
  const ws3 = XLSX.utils.aoa_to_sheet([['№', 'Sana', 'Filial', 'Ustoz', 'Guruh', 'Qaysi darajadan', 'Qaysi darajaga', 'Qatnashchilar', '1-o‘rin', 'Holat', 'Tasdiqladi', 'Vaucher', 'Izoh', 'Kitob buyurtma'],
    ...lus.map(x => [x.id, tsUz(x.created_at), x.branch_name || '', x.teacher_name || '', x.group_name || '', x.level_from || '', x.level_to || '', (x.participants || []).length, x.winner_name || '', (LU_ST[x.status] || x.status).replace(/^\S+\s/, ''), x.approved_by || '',
      x.voucher_id ? `${LU_VOUCHER} so‘m` : '', x.status === 'rejected' ? x.reject_reason || '' : x.voucher_note || '', x.book_order_id ? `#${x.book_order_id}` : ''])]);
  ws3['!cols'] = [{ wch: 6 }, { wch: 17 }, { wch: 14 }, { wch: 24 }, { wch: 26 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 24 }, { wch: 22 }, { wch: 20 }, { wch: 14 }, { wch: 34 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws3, 'Daraja kotarish');
  await xlsxSend(chatId, wb, `Bitiruvchilar_${ymdNow()}.xlsx`, `📊 <b>Bitiruvchilar jadvali</b> · ${rows.length} ta bitiruvchi · ${lus.length} ta daraja ko‘tarish`);
}
// 📥 Eski Google Sheet jadvalini import: top .xlsx/.csv yuboradi, ustunlar sarlavhadan aniqlanadi
function grParseDate(v: any): string | null {
  if (v instanceof Date && !isNaN(+v)) return new Date(v.getTime() - TZ).toISOString();
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000) - TZ).toISOString();
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) - TZ).toISOString();
  m = s.match(/^(\d{1,2})([./])(\d{1,2})\2(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2}))?/);
  if (m) {
    let d = +m[1], mo = +m[3];
    if (m[2] === '/' && !(d > 12 && mo <= 12)) [d, mo] = [mo, d]; // Google Sheets (AQSH): oy/kun/yil
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return new Date(Date.UTC(+m[4], mo - 1, d, +(m[5] || 0), +(m[6] || 0)) - TZ).toISOString();
  }
  return null;
}
async function grImport(chatId: number, m: any) {
  const doc = m.document;
  if (!doc) return void send(chatId, '📎 Jadvalni <b>.xlsx</b> yoki <b>.csv</b> fayl sifatida yuboring.');
  await typing(chatId);
  const bytes = await tgFileBytes(doc.file_id);
  if (!bytes) return void send(chatId, '⚠️ Faylni yuklab bo‘lmadi (20 MB dan katta bo‘lmasin).');
  let aoa: any[][] = [];
  try {
    const wb = XLSX.read(bytes, { type: 'array', cellDates: true });
    aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }) as any[][];
  } catch (e) { return void send(chatId, `⚠️ Fayl o‘qilmadi: ${esc(String(e).slice(0, 200))}`); }
  const hi = aoa.slice(0, 6).findIndex(r => (r || []).filter((c: any) => String(c ?? '').trim()).length >= 2);
  if (hi < 0) return void send(chatId, '⚠️ Sarlavha qatori topilmadi.');
  const H = (aoa[hi] || []).map((c: any) => String(c ?? '').trim());
  const low = H.map(h => h.toLowerCase().replace(/[ʻʼ‘’'`]/g, ''));
  const used = new Set<number>();
  const pick = (...res: RegExp[]) => { for (const re of res) { const i = low.findIndex((h, j) => !used.has(j) && re.test(h)); if (i >= 0) { used.add(i); return i; } } return -1; };
  const c = {
    date: pick(/vaqt belgisi|timestamp|отметка/, /sana|date|дата|vaqt/),
    teacher: pick(/ustoz|oqituvchi|teacher|учител|преподав/),
    group: pick(/guruh|group|групп/),
    branch: pick(/filial|branch|филиал/),
    course: pick(/kurs|yonalish|course|курс|предмет|\bfan\b/),
    level: pick(/daraja|level|уровень/),
    status: pick(/holat|status|статус/),
    student: pick(/oquvchi|student|talaba|ученик/, /f\.?i\.?o|ism|familiya|name|имя|фио/)
  };
  if (c.student < 0) return void send(chatId, `⚠️ “O‘quvchi” ustuni topilmadi.\nSarlavhalar: ${esc(H.filter(Boolean).join(' | ').slice(0, 800))}`);
  const cell = (r: any[], i: number) => i < 0 ? '' : String(r?.[i] ?? '').replace(/\s+/g, ' ').trim();
  const stOf = (v: string) => { const t = v.toLowerCase(); return !t ? 'graduated' : /rad|reject|bekor|отказ/.test(t) ? 'rejected' : /kut|yangi|new|pending|ожид/.test(t) ? 'new' : /qabul|accept/.test(t) && !/bitir/.test(t) ? 'accepted' : 'graduated'; };
  const { data: prev } = await admin.from('crm_grad_requests').select('student_name,created_at').eq('source', 'sheet').limit(20000);
  const seen = new Set((prev || []).map((x: any) => `${String(x.student_name).toLowerCase()}|${String(x.created_at).slice(0, 16)}`));
  const nowIso = new Date().toISOString();
  const out: any[] = [];
  let dup = 0;
  for (const r of aoa.slice(hi + 1)) {
    const student = cell(r, c.student);
    if (!student) continue;
    const created = grParseDate(c.date >= 0 ? r?.[c.date] : '') || nowIso;
    const key = `${student.toLowerCase()}|${created.slice(0, 16)}`;
    if (seen.has(key)) { dup++; continue; }
    seen.add(key);
    const status = c.status >= 0 ? stOf(cell(r, c.status)) : 'graduated';
    const extra: Record<string, string> = {};
    H.forEach((h, j) => { if (!used.has(j) && h && cell(r, j) && Object.keys(extra).length < 20) extra[h.slice(0, 60)] = cell(r, j).slice(0, 300); });
    out.push({ source: 'sheet', student_name: student.slice(0, 120), teacher_name: cell(r, c.teacher).slice(0, 120) || null, group_name: cell(r, c.group).slice(0, 120) || null, branch_name: cell(r, c.branch).slice(0, 80) || null,
      course: cell(r, c.course).slice(0, 80) || null, level: cell(r, c.level).slice(0, 60) || null, status, created_at: created, graduated_at: status === 'graduated' ? created : null, extra });
  }
  let n = 0;
  for (let i = 0; i < out.length; i += 500) {
    const { error } = await admin.from('crm_grad_requests').insert(out.slice(i, i + 500));
    if (error) { await send(chatId, `⚠️ ${n} ta qatordan keyin xato: ${esc(error.message)}`); break; }
    n += Math.min(500, out.length - i);
  }
  await setSession(chatId, null);
  const nm = (i: number) => i >= 0 ? `“${esc(H[i])}”` : '—';
  await send(chatId, `✅ <b>Import:</b> ${n} ta qator qo‘shildi${dup ? ` · ${dup} ta takror o‘tkazib yuborildi` : ''}.\n\nAniqlangan ustunlar:\n• O‘quvchi: ${nm(c.student)}\n• Ustoz: ${nm(c.teacher)}\n• Guruh: ${nm(c.group)}\n• Sana: ${nm(c.date)}\n• Filial: ${nm(c.branch)}\n• Kurs: ${nm(c.course)}\n• Daraja: ${nm(c.level)}\n• Holat: ${nm(c.status)}${c.status < 0 ? ' (hammasi “Bitirdi” deb olindi)' : ''}\n<i>Qolgan ustunlar har qatorda “qo‘shimcha” sifatida saqlandi.</i>`, { reply_markup: menu() });
  return grReport(chatId);
}
async function grCallback(chatId: number, data: string, s: any, q: any) {
  const from = q.from, r = role(), p = data.split(':'), mgr = GR_MGR.includes(r);
  if (data === 'gr:new') { if (r !== 'teacher') return; return grStart(chatId); }
  if (data === 'gr:my') return grMine(chatId, from.id);
  if (p[1] === 'g') { const g = s.step === 'gr_g' ? s.data.groups?.[Number(p[2])] : null; return g ? grPickStudent(chatId, g) : grStart(chatId); }
  if (p[1] === 's') {
    const st = s.step === 'gr_s' ? s.data.studs?.[Number(p[2])] : null;
    if (!st) return grStart(chatId);
    if (st.st) return void send(chatId, `ℹ️ <b>${esc(st.name)}</b> uchun so‘rov allaqachon yuborilgan (${GR_ST[st.st] || st.st}).`);
    return grAskFile(chatId, { group: s.data.group, student: { id: st.id, name: st.name } });
  }
  if (data === 'gr:fd') {
    if (s.step !== 'gr_file') return void send(chatId, 'Sessiya eskirgan — qaytadan boshlang.', { reply_markup: menu() });
    const files = await upTake(chatId, s.data.scope);
    if (!files.length) return void send(chatId, '📎 Avval ruxsatnomani yuboring.');
    await setSession(chatId, 'gr_note', { ...s.data, files });
    return void send(chatId, `✅ Ruxsatnoma: <b>${files.length} ta fayl</b>.\n\n💬 Izoh (ixtiyoriy): imtihon turi, sanasi, natija…\nYoki “${B_SKIP}”.`, { reply_markup: SKIP_KB });
  }
  if (data === 'gr:ok') { if (s.step !== 'gr_ok') return void send(chatId, 'So‘rov eskirgan — qaytadan boshlang.', { reply_markup: menu() }); return grSubmit(chatId, s.data, from); }
  if (data === 'gr:rep') { if (!mgr) return; return grReport(chatId); }
  if (p[1] === 'l') { if (!mgr) return; return grList(chatId, p[2] || 'all', Number(p[3]) || 0); }
  if (data === 'gr:x') { if (!mgr) return; return grExcel(chatId); }
  if (data === 'gr:imp') {
    if (r !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    await setSession(chatId, 'gr_imp', {});
    return void send(chatId, '📥 <b>Eski jadvalni import</b>\n\nGoogle Sheet’dagi bitiruvchilar jadvalini <b>Fayl → Yuklab olish → Microsoft Excel (.xlsx)</b> yoki <b>CSV</b> qilib, shu yerga <b>fayl</b> sifatida yuboring.\nUstunlarni sarlavhadan o‘zi aniqlaydi (o‘quvchi, ustoz, guruh, sana, filial…). Takror yuborilsa, bir xil qatorlar ikki marta qo‘shilmaydi.', { reply_markup: CANCEL_KB });
  }
  const id = Number(p[2]);
  if (!id) return;
  const { data: x } = await admin.from('crm_grad_requests').select('*').eq('id', id).maybeSingle();
  if (!x) return void send(chatId, 'So‘rov topilmadi.');
  const own = Number(x.teacher_tg) === Number(from.id);
  if (p[1] === 'f') { if (!mgr && !own) return; return void sendFiles(chatId, grFilesOf(x), `📥 <b>Ruxsatnoma</b> · #${x.id}\n👤 ${esc(x.student_name)} · ${esc(x.group_name || '')}\n👩‍🏫 ${esc(x.teacher_name || '')}`); }
  if (p[1] === 'o') { if (!mgr && !own) return; return void send(chatId, grCard(x), mgr ? { reply_markup: grKb(x) } : {}); }
  if (!mgr) return void send(chatId, '⛔ Faqat menejerlar.');
  if (p[1] === 'a') return grSetStatus(chatId, id, 'accepted', from, '', q.message?.message_id);
  if (p[1] === 'd') return grSetStatus(chatId, id, 'graduated', from, '', q.message?.message_id);
  if (p[1] === 'r') {
    if (['graduated', 'rejected'].includes(x.status)) return void send(chatId, `ℹ️ #${id} — ${GR_ST[x.status]}.`);
    await setSession(chatId, 'gr_rej', { id });
    return void send(chatId, `❌ #${id} · ${esc(x.student_name)} — rad etish sababini yozing:`, { reply_markup: CANCEL_KB });
  }
}

// ---------- 📈 Daraja ko'tarish (ingliz tili) ----------
// Natija fayllari → qatnashchilar va 🥇 1-o'rin → 📚 kitob + 📜 sertifikat so'rovi (menejer tasdig'i) → 📸 jamoaviy rasm → 🎟 vaucher
// Vaucher sharti: ingliz tili, kids emas, 8-sinf va undan katta (o'quv yili boshlangan yilda 14+) qatnashchilar ≥ 5, 1-o'rin ham shu yoshda.
function luCheck(x: any): { ok: boolean; reason: string } {
  const P = (x.participants || []) as any[];
  if (!isEnglishCourse(`${x.course || ''} ${x.group_name || ''}`)) return { ok: false, reason: 'ingliz tili guruhi emas' };
  if (isKidsGroup(x)) return { ok: false, reason: 'kids guruh — vaucher faqat katta guruhlarga' };
  if (!x.winner_id) return { ok: false, reason: '1-o‘rin tanlanmagan' };
  const big = P.filter(p => typeof p.age === 'number' && p.age >= LU_AGE).length;
  const unk = P.filter(p => typeof p.age !== 'number').length;
  if (big < LU_MIN) return { ok: false, reason: `8-sinf va undan katta qatnashchilar ${big} ta (kamida ${LU_MIN} ta kerak)${unk ? ` · ${unk} tasining tug‘ilgan sanasi Edutizim’da yo‘q` : ''}` };
  const w = P.find(p => p.id === x.winner_id);
  if (!w || typeof w.age !== 'number') return { ok: false, reason: '1-o‘rin egasining tug‘ilgan sanasi Edutizim’da yo‘q' };
  if (w.age < LU_AGE) return { ok: false, reason: '1-o‘rin egasi 8-sinfdan kichik' };
  return { ok: true, reason: '' };
}
function luCard(x: any) {
  const P = (x.participants || []) as any[];
  const big = P.filter(p => typeof p.age === 'number' && p.age >= LU_AGE).length;
  const names = P.map(p => esc(p.name)).join(', ');
  return `📈 <b>Daraja ko‘tarish #${x.id}</b> · ${LU_ST[x.status] || esc(x.status)}\n\n` +
    `👥 <b>${esc(x.group_name)}</b>${x.course ? ` · ${esc(x.course)}` : ''}\n🎚 <b>${esc(x.level_from)} → ${esc(x.level_to)}</b>\n👩‍🏫 ${esc(x.teacher_name || '—')}${x.branch_name ? ` · 🏫 ${esc(x.branch_name)}` : ''}\n📅 ${tsUz(x.created_at)}\n\n` +
    `👥 Qatnashdi: <b>${P.length}</b> ta (8-sinf+: ${big})${names ? `\n<i>${names.length > 900 ? names.slice(0, 900) + '…' : names}</i>` : ''}${x.winner_name ? `\n🥇 1-o‘rin: <b>${esc(x.winner_name)}</b>` : ''}\n` +
    `📎 Natija fayllari: ${(x.results_files || []).length} ta\n📚 Kitob: <b>${P.length} ta</b> (${esc(x.level_to)})${x.book_order_id ? ` · buyurtma #${x.book_order_id}` : ''}\n📜 Sertifikat: <b>${P.length} ta</b>` +
    (x.approved_by ? `\n\n🧑‍💼 ${x.status === 'rejected' ? 'Rad etdi' : 'Tasdiqladi'}: ${esc(x.approved_by)}${x.approved_at ? ` · ${tsUz(x.approved_at)}` : ''}` : '') +
    (x.status === 'rejected' ? `\n❌ Sabab: ${esc(x.reject_reason || '—')}` : '') +
    (x.photo_at ? `\n📸 Jamoaviy rasm: ${tsUz(x.photo_at)}` : '') +
    (x.voucher_id ? `\n🎟 Vaucher: <b>${sum(LU_VOUCHER)}</b> → ${esc(x.winner_name || '')} (moliyachiga yuborildi)` : x.voucher_note ? `\n🎟 Vaucher berilmadi: <i>${esc(x.voucher_note)}</i>` : '');
}
function luKb(x: any) {
  const rows: any[][] = [[ib('📂 Natijalar', `lu:f:${x.id}`), ib('📜 Sertifikat ro‘yxati', `lu:xl:${x.id}`)]];
  if (x.team_photo_id) rows.push([ib('🖼 Jamoaviy rasm', `lu:pv:${x.id}`)]);
  if (x.status === 'sent') rows.push([ib('✅ Tasdiqlash', `lu:a:${x.id}`), ib('❌ Rad etish', `lu:r:${x.id}`)]);
  if (x.status === 'done' && !x.voucher_id && x.winner_id) rows.push([ib('🎟 Baribir vaucher berish (top)', `lu:v:${x.id}`)]);
  return { inline_keyboard: rows };
}
function luTeacherKb(x: any) {
  const rows: any[][] = [];
  if (x.status === 'approved') rows.push([ib('📸 Jamoaviy rasmni yuborish', `lu:ph:${x.id}`)]);
  if (['approved', 'photo', 'done'].includes(x.status) && !x.book_order_id) rows.push([ib(`📚 Kitob buyurtma (${(x.participants || []).length} ta)`, `lu:bk:${x.id}`)]);
  rows.push([ib('📜 Sertifikat ro‘yxati', `lu:xl:${x.id}`)]);
  return { inline_keyboard: rows };
}
async function luStart(chatId: number) {
  const emp = me()?.employee_id;
  if (!emp) return void send(chatId, '⚠️ Profilingiz Edutizimdagi ustozga bog‘lanmagan — top menejerga ayting.', { reply_markup: menu() });
  const groups = (await grGroups(emp)).filter(g => isEnglishCourse(`${g.course} ${g.name}`));
  if (!groups.length) return void send(chatId, '📈 Daraja ko‘tarish — ingliz tili guruhlari uchun. Edutizim’da sizda aktiv ingliz tili guruhi topilmadi.', { reply_markup: menu() });
  await setSession(chatId, 'lu_g', { groups });
  await send(chatId, `📈 <b>Daraja ko‘tarish</b> (ingliz tili)\n\n1️⃣ Guruh → 2️⃣ qaysi darajadan → qaysi darajaga → 3️⃣ natijalar (Excel, rasm yoki fayl) → 4️⃣ qatnashchilar va 🥇 1-o‘rin → 📚 kitob va 📜 sertifikat so‘rovi menejerlarga.\n` +
    `Tasdiqlangach guruhning jamoaviy rasmini yuborasiz. Katta guruh (kids emas, 8-sinf va undan katta kamida ${LU_MIN} o‘quvchi) bo‘lsa — 1-o‘ringa <b>${sum(LU_VOUCHER)}</b> vaucher moliyachiga yoziladi.\n\nQaysi guruh?`, {
    reply_markup: { inline_keyboard: [...groups.slice(0, 40).map((g, i) => [ib(`👥 ${g.name}${g.level ? ' · ' + g.level : ''} · ${g.students} o‘q.`.slice(0, 60), `lu:g:${i}`)]), [ib('📋 Mening so‘rovlarim', 'lu:my')]] }
  });
}
async function luAskLevel(chatId: number, d: any, which: 'from' | 'to') {
  await setSession(chatId, which === 'from' ? 'lu_lf' : 'lu_lt', d);
  const cur = which === 'from' ? String(d.group?.level || '') : '';
  const btns = LU_LEVELS.map((l, i) => ib(`${cur && l.toLowerCase().replace(/[^a-z0-9]/g, '') === cur.toLowerCase().replace(/[^a-z0-9]/g, '') ? '✅ ' : ''}${l}`, `lu:${which === 'from' ? 'lf' : 'lt'}:${i}`));
  await send(chatId, which === 'from'
    ? `📈 <b>${esc(d.group.name)}</b>\n\n🎚 Hozir qaysi darajada? (tanlang yoki yozing)${cur ? `\nEdutizim’da: <b>${esc(cur)}</b>` : ''}`
    : `📈 <b>${esc(d.levelFrom)} → ?</b>\n\nQaysi darajaga o‘tyapti? (tanlang yoki yozing)`, { reply_markup: { inline_keyboard: pairs(btns) } });
}
async function luAskFiles(chatId: number, d: any) {
  await setSession(chatId, 'lu_files', d);
  await send(chatId, `📈 ${esc(d.group.name)} · <b>${esc(d.levelFrom)} → ${esc(d.levelTo)}</b>\n\n📎 <b>O‘quvchilar natijasini yuklang</b> — Excel, rasm yoki boshqa fayl (bir nechta bo‘lishi mumkin).\nHammasini yuborgach “✔️ Tayyor” ni bosing.`, { reply_markup: CANCEL_KB });
}
async function luParts(chatId: number, d: any, msgId?: number) {
  await setSession(chatId, 'lu_p', d);
  const sel = new Set<string>(d.sel || []);
  const text = `👥 <b>Testga qatnashganlar</b> · ${esc(d.group.name)} (${sel.size}/${d.all.length})\nBelgini bosib o‘zgartiring, keyin “➡️ Davom etish”.`;
  const kb = { inline_keyboard: [...d.all.slice(0, 60).map((x: any, i: number) => [ib(`${sel.has(x.id) ? '☑️' : '⬜'} ${x.name}`.slice(0, 60), `lu:t:${i}`)]), [ib('☑️ Hammasi', 'lu:ta'), ib('⬜ Hech kim', 'lu:tz')], [ib(`➡️ Davom etish (${sel.size} ta)`, 'lu:tn')]] };
  if (msgId) {
    const r = await tg(await token(), 'editMessageText', { chat_id: chatId, message_id: msgId, text, parse_mode: 'HTML', reply_markup: kb }).catch(() => null);
    if (r?.ok || /not modified/i.test(String(r?.description || ''))) return;
  }
  await send(chatId, text, { reply_markup: kb });
}
async function luAskWinner(chatId: number, d: any) {
  await setSession(chatId, 'lu_w', d);
  const sel = new Set<string>(d.sel || []);
  const opts = d.all.map((x: any, i: number) => [x, i] as [any, number]).filter(([x]: [any, number]) => sel.has(x.id));
  await send(chatId, '🥇 <b>1-o‘rinni kim oldi?</b>', { reply_markup: { inline_keyboard: [...opts.slice(0, 60).map(([x, i]: [any, number]) => [ib(`🥇 ${x.name}`.slice(0, 60), `lu:w:${i}`)]), [ib('— 1-o‘rin yo‘q', 'lu:w:-1')]] } });
}
async function luConfirm(chatId: number, d: any) {
  await setSession(chatId, 'lu_ok', d);
  const sel = new Set<string>(d.sel || []);
  const P = d.all.filter((x: any) => sel.has(x.id));
  const births = await grBirths(P.map((p: any) => p.id));
  const chk = luCheck({ course: d.group.course, group_name: d.group.name, sub_course: d.group.level, level_from: d.levelFrom, winner_id: d.winner?.id, participants: P.map((p: any) => ({ id: p.id, age: ageInSchoolYear(births.get(p.id)) })) });
  await send(chatId, `🧾 <b>Tekshiring</b>\n\n👥 ${esc(d.group.name)}\n🎚 <b>${esc(d.levelFrom)} → ${esc(d.levelTo)}</b>\n📎 Natija fayllari: <b>${(d.files || []).length} ta</b>\n👥 Qatnashdi: <b>${P.length} ta</b> → 📚 ${P.length} ta kitob, 📜 ${P.length} ta sertifikat\n🥇 1-o‘rin: <b>${esc(d.winner?.name || '—')}</b>\n\n` +
    `🎟 Vaucher sharti: ${chk.ok ? '✅ bajarilgan — jamoaviy rasm yuborilgach yoziladi' : `❌ ${esc(chk.reason)}`}\n\n“✅ Yuborish” bosilsa so‘rov barcha menejerlarga boradi.`, {
    reply_markup: { inline_keyboard: [[ib('✅ Yuborish', 'lu:ok'), ib('❌ Bekor', 'x')]] }
  });
}
async function luCreate(d: any, from: any, chatId: number): Promise<{ x?: any; error?: string; refs?: number; chk?: { ok: boolean; reason: string } }> {
  const u = me(), g = d.group;
  const sel = new Set<string>(d.sel || []);
  const P = (d.all || []).filter((x: any) => sel.has(x.id));
  const births = await grBirths(P.map((p: any) => p.id));
  const { data: x, error } = await admin.from('crm_level_ups').insert({
    teacher_tg: from.id, teacher_name: u?.full_name || from.first_name || 'Ustoz', employee_id: u?.employee_id || null,
    branch_id: g.branchId || null, branch_name: g.branchName || null, group_id: g.id, group_name: g.name, course: g.course || null, sub_course: g.level || null,
    level_from: d.levelFrom, level_to: d.levelTo, results_files: d.files || [],
    participants: P.map((p: any) => ({ id: p.id, name: p.name, age: ageInSchoolYear(births.get(p.id)) })),
    winner_id: d.winner?.id || null, winner_name: d.winner?.name || null
  }).select('*').single();
  if (error || !x) return { error: error?.message || '' };
  await upClear(chatId, d.scope);
  const chk = luCheck(x);
  const refs = await grBroadcast(await grManagers(), `${luCard(x)}\n\n<i>🎟 Vaucher sharti (oldindan): ${chk.ok ? '✅ bajarilgan — jamoaviy rasmdan keyin yoziladi' : '❌ ' + esc(chk.reason)}</i>`, luKb(x), from.id);
  await admin.from('crm_level_ups').update({ msg_refs: refs }).eq('id', x.id);
  return { x, refs: refs.length, chk };
}
async function luSubmit(chatId: number, d: any, from: any) {
  await setSession(chatId, null); // ikki marta bosilsa — ikkinchisida sessiya yo'q
  const R = await luCreate(d, from, chatId);
  if (R.error !== undefined || !R.x) return void send(chatId, `⚠️ Saqlanmadi: ${esc(R.error || '')}`, { reply_markup: menu() });
  const x = R.x, chk = R.chk!;
  await send(chatId, `✅ <b>Daraja ko‘tarish #${x.id}</b> — 📚 kitob va 📜 sertifikat so‘rovi ${R.refs} ta menejerga yuborildi.\nTasdiqlangach shu yerga xabar keladi, keyin jamoaviy rasm yuborasiz.${chk.ok ? '' : `\n\nℹ️ Vaucher sharti hozircha bajarilmagan: ${esc(chk.reason)}`}`, { reply_markup: menu() });
}
async function luDecide(chatId: number, x: any, approve: boolean, from: any, reason = '', msgId?: number, quiet = false): Promise<{ ok: boolean; msg?: string }> {
  const who = whoOf(from), now = new Date().toISOString();
  const patch = approve ? { status: 'approved', approved_by: who, approved_by_tg: from.id, approved_at: now } : { status: 'rejected', approved_by: who, approved_by_tg: from.id, approved_at: now, reject_reason: reason || null };
  const { data: up } = await admin.from('crm_level_ups').update(patch).eq('id', x.id).eq('status', 'sent').select('*');
  if (!up?.length) {
    const { data: cur } = await admin.from('crm_level_ups').select('status,approved_by').eq('id', x.id).maybeSingle();
    if (!quiet) await send(chatId, `ℹ️ #${x.id} — ${LU_ST[cur?.status] || cur?.status || ''}${cur?.approved_by ? ` (${esc(cur.approved_by)})` : ''}.`);
    return { ok: false, msg: `ℹ️ #${x.id} — ${LU_ST[cur?.status] || cur?.status || ''}${cur?.approved_by ? ` (${cur.approved_by})` : ''}.` };
  }
  const y = up[0];
  await grEditAll(y.msg_refs, luCard(y), luKb(y));
  if (!quiet && !inRefs(y.msg_refs, chatId, msgId)) await send(chatId, luCard(y), { reply_markup: luKb(y) });
  if (!y.teacher_tg) return { ok: true };
  if (approve) await send(y.teacher_tg, `✅ <b>Daraja ko‘tarish #${y.id} tasdiqlandi</b> — ${esc(who)}\n👥 ${esc(y.group_name)} · ${esc(y.level_from)} → ${esc(y.level_to)}\n\n1️⃣ 📚 Kitob buyurtmasini bering (${(y.participants || []).length} ta)\n2️⃣ 📸 Vaucher tasdiqlanishi uchun guruhning <b>jamoaviy rasmini</b> yuboring`, { reply_markup: luTeacherKb(y) }).catch(() => {});
  else await send(y.teacher_tg, `❌ <b>Daraja ko‘tarish #${y.id} rad etildi</b> — ${esc(who)}\n👥 ${esc(y.group_name)} · ${esc(y.level_from)} → ${esc(y.level_to)}\nSabab: ${esc(reason || '—')}`).catch(() => {});
  return { ok: true };
}
async function luNotifyFinance(v: any, x: any) {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,branch_id').eq('role', 'finance');
  const ids = new Set((data || []).filter((u: any) => !finBOf(u) || !v.branch_id || finBOf(u) === String(v.branch_id)).map((u: any) => String(u.tg_id)));
  (await topIds()).forEach(i => ids.add(i));
  const text = `🎟 <b>Yangi vaucher</b> · <b>${sum(v.amount)}</b>\n👤 ${esc(v.student_name)}\n👥 ${esc(x.group_name)} · ${esc(x.level_from)} → ${esc(x.level_to)}\n👩‍🏫 ${esc(x.teacher_name || '')}${x.branch_name ? ` · 🏫 ${esc(x.branch_name)}` : ''}\n\n<i>Edutizim’da o‘quvchiga kiritgach “🎟 Vaucherlar” bo‘limida “✅ Ishlatildi” bosing.</i>`;
  for (const id of ids) await send(id, text, { reply_markup: { inline_keyboard: [[ib('🎟 Vaucherlar', 'bv:l')]] } }).catch(() => {});
}
async function luVoucherInsert(x: any, note = '') {
  const { data: ex } = await admin.from('crm_edu_bonus_vouchers').select('*').eq('levelup_id', x.id).limit(1);
  if (ex?.length) return { v: ex[0], fresh: false };
  const { data: v } = await admin.from('crm_edu_bonus_vouchers').insert({
    student_id: x.winner_id, student_name: x.winner_name, amount: LU_VOUCHER, reason: `Daraja ko‘tarish 1-o‘rin (${x.level_from} → ${x.level_to})${note}`,
    group_name: x.group_name, teacher_name: x.teacher_name, status: 'new', branch_id: x.branch_id || null, levelup_id: x.id
  }).select('*').single();
  return { v, fresh: !!v };
}
async function luPhoto(chatId: number, id: number, fileId: string, from: any) {
  const now = new Date().toISOString();
  // Qulf: albomdagi 2-rasm ham kelsa — faqat birinchisi ishlaydi (vaucher ikki marta yozilmasin)
  const { data: lock } = await admin.from('crm_level_ups').update({ status: 'photo', team_photo_id: fileId, photo_at: now }).eq('id', id).eq('status', 'approved').select('*');
  if (!lock?.length) { const { data: cur } = await admin.from('crm_level_ups').select('status').eq('id', id).maybeSingle(); return void send(chatId, `ℹ️ #${id} — ${LU_ST[cur?.status] || 'topilmadi'}.`, { reply_markup: menu() }); }
  const x = lock[0];
  const P = (x.participants || []) as any[];
  const births = await grBirths([...P.map(p => p.id), x.winner_id]);
  const P2 = P.map(p => ({ ...p, age: births.has(p.id) ? ageInSchoolYear(births.get(p.id)) : (p.age ?? null) }));
  const chk = luCheck({ ...x, participants: P2 });
  const vr = chk.ok ? await luVoucherInsert(x) : null;
  const { data: up } = await admin.from('crm_level_ups').update({ status: 'done', participants: P2, voucher_id: vr?.v?.id || null, voucher_note: chk.ok ? (vr?.v ? null : 'vaucher yozilmadi (xato)') : chk.reason }).eq('id', id).select('*');
  const y = up?.[0] || x;
  await grEditAll(y.msg_refs, luCard(y), luKb(y));
  const cap = `📸 <b>Jamoaviy rasm</b> · #${id} · ${esc(y.group_name)}\n${esc(y.level_from)} → ${esc(y.level_to)} · 👩‍🏫 ${esc(y.teacher_name || '')}\n${vr?.v ? `🎟 ${esc(y.winner_name)} — ${sum(LU_VOUCHER)} vaucher` : `🎟 Vaucher berilmadi: ${esc(y.voucher_note || '')}`}`;
  for (const rid of await grManagers()) if (rid !== String(from.id)) await tg(await token(), 'sendPhoto', { chat_id: rid, photo: fileId, caption: cap.slice(0, 1000), parse_mode: 'HTML', reply_markup: luKb(y) }).catch(() => null);
  if (vr?.v && vr.fresh) await luNotifyFinance(vr.v, y);
  await send(chatId, vr?.v
    ? `✅ Rasm qabul qilindi.\n🎟 <b>${esc(y.winner_name)}</b> — 1-o‘rin: <b>${sum(LU_VOUCHER)}</b> vaucher yozildi va moliyachiga yuborildi.`
    : `✅ Rasm qabul qilindi — daraja ko‘tarish yakunlandi.\nℹ️ Vaucher berilmadi: ${esc(y.voucher_note || '')}`, { reply_markup: menu() });
  if (!y.book_order_id) await send(chatId, '📚 Kitob buyurtmasini hali bermagansiz:', { reply_markup: luTeacherKb(y) });
}
async function luForceVoucher(chatId: number, x: any, from: any) {
  if (x.voucher_id) return void send(chatId, `ℹ️ #${x.id} — vaucher allaqachon yozilgan.`);
  if (!x.winner_id) return void send(chatId, `ℹ️ #${x.id} — 1-o‘rin tanlanmagan.`);
  const vr = await luVoucherInsert(x, ` · top qarori: ${whoOf(from)}`);
  if (!vr.v) return void send(chatId, '⚠️ Vaucher yozilmadi.');
  const { data: up } = await admin.from('crm_level_ups').update({ voucher_id: vr.v.id, voucher_note: null }).eq('id', x.id).select('*');
  const y = up?.[0] || { ...x, voucher_id: vr.v.id };
  await grEditAll(y.msg_refs, luCard(y), luKb(y));
  await send(chatId, `✅ ${esc(y.winner_name)} — ${sum(LU_VOUCHER)} vaucher yozildi va moliyachiga yuborildi.`);
  if (vr.fresh) await luNotifyFinance(vr.v, y);
  if (y.teacher_tg) await send(y.teacher_tg, `🎟 <b>${esc(y.winner_name)}</b> — ${sum(LU_VOUCHER)} vaucher yozildi (top menejer qarori) · #${y.id}`).catch(() => {});
}
async function luCertSend(chatId: number, x: any) {
  const wb = XLSX.utils.book_new();
  const P = (x.participants || []) as any[];
  const ws = XLSX.utils.aoa_to_sheet([['№', 'O‘quvchi', 'Guruh', 'Qaysi darajadan', 'Qaysi darajaga', 'Ustoz', 'Sana', 'Izoh'],
    ...P.map((p, i) => [i + 1, p.name, x.group_name || '', x.level_from || '', x.level_to || '', x.teacher_name || '', tsUz(x.created_at).slice(0, 10), p.id === x.winner_id ? '1-o‘rin' : ''])]);
  ws['!cols'] = [{ wch: 5 }, { wch: 30 }, { wch: 26 }, { wch: 16 }, { wch: 16 }, { wch: 24 }, { wch: 12 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Sertifikatlar');
  await xlsxSend(chatId, wb, `Sertifikat_${safeName(x.group_name)}_${String(x.created_at).slice(0, 10)}.xlsx`, `📜 <b>Sertifikat ro‘yxati</b> · #${x.id} · ${esc(x.group_name)}\n${esc(x.level_from)} → ${esc(x.level_to)} · ${P.length} ta`);
}
async function luMine(chatId: number, tgId: number) {
  const { data } = await admin.from('crm_level_ups').select('id,group_name,level_from,level_to,status,created_at,voucher_id').eq('teacher_tg', tgId).order('created_at', { ascending: false }).limit(15);
  const L = data || [];
  await send(chatId, L.length ? `📋 <b>Daraja ko‘tarish so‘rovlarim (${L.length})</b>\n\n${L.map((x: any) => `<b>#${x.id}</b> · ${esc(x.group_name)} · ${esc(x.level_from)} → ${esc(x.level_to)}\n   ${LU_ST[x.status] || x.status}${x.voucher_id ? ' · 🎟 vaucher' : ''} · ${tsUz(x.created_at).slice(0, 10)}`).join('\n')}`.slice(0, 4000) : '📋 Hali daraja ko‘tarish so‘rovi yubormagansiz.', {
    reply_markup: { inline_keyboard: [...pairs(L.slice(0, 10).map((x: any) => ib(`#${x.id} ${x.group_name}`.slice(0, 30), `lu:o:${x.id}`))), [ib('➕ Yangi', 'lu:new')]] }
  });
}
async function luRep(chatId: number) {
  const L = await luAll();
  const c = (st: string) => L.filter(x => x.status === st).length;
  const vN = L.filter(x => x.voucher_id).length;
  const last = L.slice(0, 15);
  await sendLong(chatId, `📈 <b>Daraja ko‘tarishlar</b>\n\nJami: <b>${L.length}</b> · ⏳ ${c('sent')} · ✅ ${c('approved')} · 🏁 ${c('done')} · ❌ ${c('rejected')}\n🎟 Vaucher: <b>${vN}</b> ta · ${sum(vN * LU_VOUCHER)}\n\n` +
    (last.map(x => `<b>#${x.id}</b> · ${tsUz(x.created_at).slice(0, 10)} · <b>${esc(x.group_name)}</b> · ${esc(x.level_from)} → ${esc(x.level_to)}\n   👩‍🏫 ${esc(x.teacher_name || '')} · ${(x.participants || []).length} ta · ${LU_ST[x.status] || x.status}${x.voucher_id ? ' · 🎟' : ''}`).join('\n') || '<i>Hali yo‘q. Ingliz tili ustozi “📈 Daraja ko‘tarish” orqali yuboradi.</i>'), {
    reply_markup: { inline_keyboard: [...pairs(last.slice(0, 12).map(x => ib(`#${x.id} ${String(x.group_name || '').slice(0, 22)}`, `lu:o:${x.id}`))), [ib('📊 Excel (to‘liq jadval)', 'gr:x'), ib('⬅️ Bitiruvchilar', 'gr:rep')]] }
  });
}
async function luCallback(chatId: number, data: string, s: any, q: any) {
  const from = q.from, r = role(), p = data.split(':'), mgr = GR_MGR.includes(r), msgId = q.message?.message_id;
  if (data === 'lu:new') { if (r !== 'teacher') return; await setSession(chatId, null); return luStart(chatId); }
  if (data === 'lu:my') return luMine(chatId, from.id);
  if (data === 'lu:rep') { if (!mgr) return; return luRep(chatId); }
  if (p[1] === 'g') { const g = s.step === 'lu_g' ? s.data.groups?.[Number(p[2])] : null; return g ? luAskLevel(chatId, { group: g, scope: `lu:${Date.now()}` }, 'from') : luStart(chatId); }
  if (p[1] === 'lf' || p[1] === 'lt') {
    if (s.step !== (p[1] === 'lf' ? 'lu_lf' : 'lu_lt')) return luStart(chatId);
    const lv = LU_LEVELS[Number(p[2])];
    if (!lv) return;
    return p[1] === 'lf' ? luAskLevel(chatId, { ...s.data, levelFrom: lv }, 'to') : luAskFiles(chatId, { ...s.data, levelTo: lv });
  }
  if (data === 'lu:fd') {
    if (s.step !== 'lu_files') return void send(chatId, 'Sessiya eskirgan — qaytadan boshlang.', { reply_markup: menu() });
    const files = await upTake(chatId, s.data.scope);
    if (!files.length) return void send(chatId, '📎 Avval natija faylini yuboring.');
    await typing(chatId);
    const all = await grStudents(s.data.group.id, me()?.employee_id);
    if (!all.length) return void send(chatId, 'Bu guruhda aktiv o‘quvchi topilmadi.', { reply_markup: menu() });
    await send(chatId, `✅ Natijalar: <b>${files.length} ta fayl</b>.`, { reply_markup: menu() });
    return luParts(chatId, { ...s.data, files, all, sel: all.map(x => x.id) });
  }
  if (['t', 'ta', 'tz'].includes(p[1])) {
    if (s.step !== 'lu_p') return;
    const sel = new Set<string>(s.data.sel || []);
    if (p[1] === 'ta') s.data.all.forEach((x: any) => sel.add(x.id));
    else if (p[1] === 'tz') sel.clear();
    else { const x = s.data.all?.[Number(p[2])]; if (x) { if (sel.has(x.id)) sel.delete(x.id); else sel.add(x.id); } }
    return luParts(chatId, { ...s.data, sel: [...sel] }, msgId);
  }
  if (data === 'lu:tn') { if (s.step !== 'lu_p') return; if (!(s.data.sel || []).length) return void send(chatId, 'Kamida bitta qatnashchini belgilang.'); return luAskWinner(chatId, s.data); }
  if (p[1] === 'w') {
    if (s.step !== 'lu_w') return;
    const i = Number(p[2]), w = i >= 0 ? s.data.all?.[i] : null;
    return luConfirm(chatId, { ...s.data, winner: w ? { id: w.id, name: w.name } : null });
  }
  if (data === 'lu:ok') { if (s.step !== 'lu_ok') return void send(chatId, 'So‘rov eskirgan — qaytadan boshlang.', { reply_markup: menu() }); return luSubmit(chatId, s.data, from); }
  const id = Number(p[2]);
  if (!id) return;
  const { data: x } = await admin.from('crm_level_ups').select('*').eq('id', id).maybeSingle();
  if (!x) return void send(chatId, 'So‘rov topilmadi.');
  const own = Number(x.teacher_tg) === Number(from.id);
  if (p[1] === 'o') { if (!mgr && !own) return; return void send(chatId, luCard(x), { reply_markup: mgr ? luKb(x) : luTeacherKb(x) }); }
  if (p[1] === 'f') { if (!mgr && !own) return; return void sendFiles(chatId, x.results_files || [], `📂 <b>Natijalar</b> · #${x.id} · ${esc(x.group_name)}\n${esc(x.level_from)} → ${esc(x.level_to)}`); }
  if (p[1] === 'xl') { if (!mgr && !own) return; return luCertSend(chatId, x); }
  if (p[1] === 'pv') { if ((!mgr && !own) || !x.team_photo_id) return; return void sendFiles(chatId, [{ file_id: x.team_photo_id, kind: 'photo' }], `📸 <b>Jamoaviy rasm</b> · #${x.id} · ${esc(x.group_name)}`); }
  if (p[1] === 'ph') {
    if (!own && r !== 'top') return;
    if (x.status !== 'approved') return void send(chatId, x.status === 'sent' ? '⏳ Avval menejer tasdiqlashi kerak.' : `ℹ️ #${id} — ${LU_ST[x.status] || x.status}.`);
    await setSession(chatId, 'lu_photo', { id });
    return void send(chatId, `📸 <b>${esc(x.group_name)}</b> — guruhning <b>jamoaviy rasmini</b> yuboring (rasm sifatida).`, { reply_markup: CANCEL_KB });
  }
  if (p[1] === 'bk') {
    if (!own) return;
    if (!['approved', 'photo', 'done'].includes(x.status)) return void send(chatId, '⏳ Avval menejer tasdiqlashi kerak.');
    if (x.book_order_id) return void send(chatId, `ℹ️ Kitob buyurtmasi allaqachon berilgan: #${x.book_order_id}.`);
    const P = (x.participants || []) as any[];
    return bookAskBook(chatId, { subject: subjectOf(x.course || 'Ingliz tili'), group: x.group_name, groupId: x.group_id, kind: 'level', levelFrom: x.level_from, levelTo: x.level_to, students: P.map(pp => ({ id: pp.id, name: pp.name })), qty: P.length, luId: x.id });
  }
  if (!mgr) return void send(chatId, '⛔ Faqat menejerlar.');
  if (p[1] === 'a') return luDecide(chatId, x, true, from, '', msgId);
  if (p[1] === 'r') {
    if (x.status !== 'sent') return void send(chatId, `ℹ️ #${id} — ${LU_ST[x.status] || x.status}.`);
    await setSession(chatId, 'lu_rej', { id });
    return void send(chatId, `❌ #${id} · ${esc(x.group_name)} — rad etish sababini yozing:`, { reply_markup: CANCEL_KB });
  }
  if (p[1] === 'v') { if (r !== 'top') return void send(chatId, '⛔ Faqat top menejer.'); return luForceVoucher(chatId, x, from); }
}
// Matn/fayl qadamlari (gr_* / lu_*)
async function grStep(chatId: number, s: any, m: any, text: string): Promise<boolean> {
  const d = s.data || {}, r = role();
  const hasFile = !!(m.photo?.length || m.document);
  switch (s.step) {
    case 'gr_file': {
      if (r !== 'teacher') return false;
      if (!hasFile) { await send(chatId, '📎 Ruxsatnomani <b>rasm</b> yoki <b>fayl</b> (PDF) qilib yuboring.'); return true; }
      const n = await upPut(chatId, d.scope, m);
      await send(chatId, `✅ Qabul qilindi: <b>${n}</b> ta fayl.\nYana sahifa bo‘lsa yuboring yoki “➡️ Davom etish”.`, { reply_markup: { inline_keyboard: [[ib(`➡️ Davom etish (${n} ta fayl)`, 'gr:fd')]] } });
      return true;
    }
    case 'gr_note': {
      if (r !== 'teacher') return false;
      if (hasFile) { await send(chatId, `Ruxsatnoma qabul qilingan. Izoh yozing yoki “${B_SKIP}”.`); return true; }
      await send(chatId, '✅', { reply_markup: menu() });
      await grConfirm(chatId, { ...d, note: text === B_SKIP ? '' : text.slice(0, 500) });
      return true;
    }
    case 'gr_rej': {
      if (!GR_MGR.includes(r)) return false;
      if (text.length < 3) { await send(chatId, '✍️ Rad etish sababini yozing (kamida 3 harf).'); return true; }
      await setSession(chatId, null);
      await send(chatId, '✅', { reply_markup: menu() });
      await grSetStatus(chatId, Number(d.id), 'rejected', m.from, text.slice(0, 300));
      return true;
    }
    case 'gr_imp': {
      if (r !== 'top') return false;
      await grImport(chatId, m);
      return true;
    }
    case 'lu_lf':
    case 'lu_lt': {
      if (r !== 'teacher') return false;
      const lv = text.replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!lv) { await send(chatId, 'Darajani tanlang yoki yozing, masalan <b>Elementary</b>.'); return true; }
      if (s.step === 'lu_lf') await luAskLevel(chatId, { ...d, levelFrom: lv }, 'to');
      else await luAskFiles(chatId, { ...d, levelTo: lv });
      return true;
    }
    case 'lu_files': {
      if (r !== 'teacher') return false;
      if (!hasFile) { await send(chatId, '📎 Natijani <b>Excel</b>, <b>rasm</b> yoki <b>fayl</b> qilib yuboring, so‘ng “✔️ Tayyor”.'); return true; }
      const n = await upPut(chatId, d.scope, m);
      await send(chatId, `✅ Qabul qilindi: <b>${n}</b> ta fayl.\nYana bo‘lsa yuboring yoki “✔️ Tayyor”.`, { reply_markup: { inline_keyboard: [[ib(`✔️ Tayyor (${n} ta fayl)`, 'lu:fd')]] } });
      return true;
    }
    case 'lu_rej': {
      if (!GR_MGR.includes(r)) return false;
      if (text.length < 3) { await send(chatId, '✍️ Rad etish sababini yozing (kamida 3 harf).'); return true; }
      await setSession(chatId, null);
      await send(chatId, '✅', { reply_markup: menu() });
      const { data: x } = await admin.from('crm_level_ups').select('*').eq('id', Number(d.id)).maybeSingle();
      if (!x) { await send(chatId, 'So‘rov topilmadi.'); return true; }
      await luDecide(chatId, x, false, m.from, text.slice(0, 300));
      return true;
    }
    case 'lu_photo': {
      if (r !== 'teacher' && r !== 'top') return false;
      const ph = m.photo?.length ? m.photo[m.photo.length - 1] : m.document && /^image\//.test(m.document.mime_type || '') ? m.document : null;
      if (!ph) { await send(chatId, '📸 Jamoaviy rasmni <b>rasm</b> qilib yuboring.'); return true; }
      await setSession(chatId, null);
      await luPhoto(chatId, Number(d.id), ph.file_id, m.from);
      return true;
    }
  }
  return false;
}

// =========================================================
// ✍️ Dars jadvalini to'ldirish — ustoz: guruh → 🎚 daraja → 🚦 bosqich → 📖 qayergacha (unit/dars/mavzu/bob) → 📝 mavzu nomi
// Fan profili (subjectProfile): ingliz tili · boshqa tillar · SAT · abituriyent fanlari — darajalar, o'lchov va misollar shunga qarab.
// Menejer: "o'quv jarayoni" PDF (teacherBoardPdf), to'ldirmaganlarga eslatma.
// Faqat Globus filiali: ikkala filialda ishlaydigan ustoz ham faqat Globus guruhlarini ko'radi; Imperial yo'q.
// Vaqt, kun, xona, o'quvchi soni — Edutizim (crm_edu_groups); faqat o'qiladi.
// =========================================================
const DJ_MGR: Role[] = ['top', 'senior', 'service'];
const DJ_BRANCH_ID = '668bda61c41ca0f9aa5e4b72'; // Qarshi Globus filiali (Edutizim)
const DJ_BRANCH_NAME = 'Globus filiali';
const DJ_LV: Record<SubjProfile, string[]> = {
  eng: LU_LEVELS,
  lang: ['A1', 'A2', 'B1', 'B2', 'C1', 'Kids', 'Boshlang‘ich', 'Razgovor', 'Milliy sertifikat'],
  sat: ['SAT', 'SAT Math', 'SAT English', 'Boshlang‘ich', 'O‘rta guruh', 'Katta guruh'],
  abit: ['Abituriyent', 'Milliy sertifikat', 'DTM test', '5–6-sinf', '7–9-sinf', '10–11-sinf', 'Kids', 'Boshlang‘ich', 'O‘rta guruh', 'Katta guruh']
};
const djProfile = (d: { course?: string; name?: string }) => subjectProfile(String(d.course || ''), String(d.name || ''));
const djLevels = (d: { course?: string; name?: string }) => {
  const pr = djProfile(d);
  return pr === 'lang' && /koreys|korean/i.test(`${d.course} ${d.name}`) ? [...DJ_LV.lang, 'TOPIK I', 'TOPIK II'] : DJ_LV[pr];
};
const djKind = (d: any) => (d.unitKind && UNIT_KINDS[d.unitKind]) ? d.unitKind : unitKindOf(String(d.course || ''), String(d.name || ''));
const DJ_KIND_Q: Record<string, string> = { unit: 'qaysi unitgacha', dars: 'nechanchi darsgacha', mavzu: 'nechanchi mavzugacha', bob: 'nechanchi bobgacha' };
const DJ_TOPIC_EX: Record<SubjProfile, string> = {
  eng: '<i>Present Perfect</i>, <i>Travel and holidays</i>',
  lang: '<i>Kelishiklar</i>, <i>O‘tgan zamon</i>, <i>Tanishuv</i>',
  sat: '<i>Linear equations</i>, <i>Reading: main idea</i>',
  abit: '<i>Logarifmlar</i>, <i>Amir Temur davlati</i>, <i>Hujayra tuzilishi</i>'
};
// "9", "unit 9", "12-dars", "mavzu 15", "3 bob" → raqam + o'lchov; boshqasi (masalan "2-kitob, 5-dars") — matnning o'zi
const DJ_KW: Record<string, string> = { unit: 'unit', 'юнит': 'unit', dars: 'dars', 'урок': 'dars', mavzu: 'mavzu', 'тема': 'mavzu', bob: 'bob', 'глава': 'bob' };
function djParseUnit(t: string): { unit: string; kind?: string } {
  const m = String(t || '').trim().match(/^(unit|юнит|dars|урок|mavzu|тема|bob|глава)?\s*[-.:#№]?\s*(\d{1,3})\s*[-.]?\s*(unit|dars|mavzu|bob|урок|тема|глава)?$/i);
  if (!m) return { unit: String(t || '').trim().slice(0, 40) };
  return { unit: String(Number(m[2])), kind: DJ_KW[String(m[1] || m[3] || '').toLowerCase()] };
}
// 🏷 Guruh turi — rahbariyat qoidasi (crm_dj_level_rules): ustoz bo'yicha, tushlikdan oldin / keyin (masalan Kids / Katta guruh).
// Ustoz kiritgan daraja o'zgarmaydi; ko'rsatishda "<tur> · <daraja>" bo'ladi.
type DjRule = { morning?: string | null; afternoon?: string | null; split_hour?: number | null };
async function djRules(ids?: string[]): Promise<Map<string, DjRule>> {
  let q = admin.from('crm_dj_level_rules').select('teacher_id,morning,afternoon,split_hour');
  if (ids) q = q.in('teacher_id', ids.filter(Boolean).length ? ids.filter(Boolean) : ['-']);
  const { data } = await q;
  return new Map((data || []).map((r: any) => [String(r.teacher_id), r as DjRule]));
}
const djTypeOf = (l: { start?: string; teacherId?: string }, rules: Map<string, DjRule>) => {
  const r = rules.get(String(l.teacherId || ''));
  if (!r) return '';
  const h = /^\d{1,2}/.test(String(l.start || '')) ? parseInt(String(l.start), 10) : NaN;
  const v = Number.isNaN(h) ? (r.morning === r.afternoon ? r.morning : '') : h < (r.split_hour ?? 13) ? r.morning : r.afternoon;
  return String(v || '').trim();
};
const djLv = (type: string, lv?: string | null) => {
  const v = String(lv || '').trim();
  return !type ? v : !v || v.toLowerCase().startsWith(type.toLowerCase()) ? (v || type) : `${type} · ${v}`;
};
const djDay = (l: Lesson) => { const k = daysLabel(l.days); return k === 'Du·Ch·Ju' ? 'Toq' : k === 'Se·Pa·Sh' ? 'Juft' : k; };
const djOrd = (a: Lesson, b: Lesson) => { const o = (l: Lesson) => ({ Toq: 0, Juft: 1 } as Record<string, number>)[djDay(l)] ?? 2; return o(a) - o(b) || a.start.localeCompare(b.start); };
const djSummary = (l: Lesson | null, p: Progress) => [p.level || l?.sub || '', unitLabel(p.unit, p.unit_kind || (l ? unitKindOf(l.course, l.name) : 'unit')), p.stage ? STAGE_UZ[p.stage] || '' : '', p.topic ? `«${p.topic}»` : ''].filter(Boolean).join(' · ');
// ➕ Edutizim'da yo'q guruh (SAT va h.k.) — crm_manual_groups; id 'm<raqam>' (Edutizim id'lari hex, to'qnashmaydi)
const djManualLesson = (r: any): Lesson => ({
  id: `m${r.id}`, name: String(r.name || 'Guruh'), room: String(r.room || 'Xonasiz'), start: String(r.start_hour || ''), end: String(r.end_hour || ''),
  days: (r.days || []).map(Number), course: String(r.course || r.name || ''), sub: '', teacher: String(r.teacher_name || 'Ustoz').split('|')[0].trim(),
  teacherId: String(r.teacher_id || ''), students: Number(r.students) || 0, branchId: String(r.branch_id || DJ_BRANCH_ID), branchName: DJ_BRANCH_NAME, manual: true
});
const DJ_ADD_NAMES = ['SAT Math', 'SAT English', 'SAT'];
const DJ_SLOTS = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
const DJ_DAYS: Record<string, number[]> = { toq: [2, 4, 6], juft: [3, 5, 7], har: [2, 3, 4, 5, 6, 7] };
const djHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function djParseDays(t: string): number[] {
  const s = String(t || '').toLowerCase().replace(/[ʻʼ‘’'`]/g, '');
  if (/\btoq\b/.test(s)) return DJ_DAYS.toq;
  if (/\bjuft\b/.test(s)) return DJ_DAYS.juft;
  if (/har\s*kun/.test(s)) return DJ_DAYS.har;
  const map: Record<string, number> = { ya: 1, du: 2, se: 3, ch: 4, pa: 5, ju: 6, sh: 7 };
  const out = new Set<number>();
  for (const w of s.split(/[^a-z]+/)) if (map[w.slice(0, 2)]) out.add(map[w.slice(0, 2)]);
  return [...out].sort((a, b) => a - b);
}
function djParseTime(t: string): [string, string] | null {
  const s = String(t || '').replace(/\s+/g, '');
  let m = s.match(/^(\d{1,2})[:.](\d{2})[-–—](\d{1,2})[:.](\d{2})$/);
  if (m) {
    const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
    return +m[1] < 24 && +m[3] < 24 && +m[2] < 60 && +m[4] < 60 && b > a ? [djHm(a), djHm(b)] : null;
  }
  m = s.match(/^(\d{1,2})[:.](\d{2})$/);
  if (m && +m[1] < 22 && +m[2] < 60) { const a = +m[1] * 60 + +m[2]; return [djHm(a), djHm(a + 120)]; }
  return null;
}
async function djLesson(gid: string): Promise<Lesson | null> {
  if (/^m\d+$/.test(gid)) {
    const { data: r } = await admin.from('crm_manual_groups').select('*').eq('id', Number(gid.slice(1))).eq('active', true).maybeSingle();
    return r ? djManualLesson(r) : null;
  }
  const { data: row } = await admin.from('crm_edu_groups').select('id,name,data').eq('id', gid).maybeSingle();
  return row ? toLessons([row])[0] || null : null;
}
async function djAddStart(chatId: number) {
  if (!me()?.employee_id) return void send(chatId, '⚠️ Profilingiz Edutizimdagi ustozga bog‘lanmagan — top menejerga ayting.', { reply_markup: menu() });
  await setSession(chatId, 'dj_mn', {});
  await send(chatId, `➕ <b>Edutizim’da yo‘q guruh</b> · ${DJ_BRANCH_NAME}\nMasalan SAT guruhi. Jadvalda va PDF’da boshqa guruhlaringiz bilan chiqadi.\n\n1/5 · <b>Guruh nomi?</b> Tanlang yoki yozing.`, {
    reply_markup: { inline_keyboard: [[ib('SAT Math', 'dj:an:0'), ib('SAT English', 'dj:an:1')], [ib('SAT (to‘liq)', 'dj:an:2')]] }
  });
}
async function djAddDays(chatId: number, d: any) {
  await setSession(chatId, 'dj_md', d);
  await send(chatId, `➕ <b>${esc(d.name)}</b>\n\n2/5 · <b>Qaysi kunlari?</b> Tanlang yoki yozing (masalan: <i>Du Pa</i>).`, {
    reply_markup: { inline_keyboard: [[ib('Toq (Du·Ch·Ju)', 'dj:ad:toq'), ib('Juft (Se·Pa·Sh)', 'dj:ad:juft')], [ib('Har kuni (Du–Sh)', 'dj:ad:har')]] }
  });
}
async function djAddTime(chatId: number, d: any) {
  await setSession(chatId, 'dj_mt', d);
  await send(chatId, `➕ <b>${esc(d.name)}</b> · ${daysLabel(d.days)}\n\n3/5 · <b>Soat nechada?</b> Tanlang yoki yozing (masalan: <i>15:30-17:00</i>).`, {
    reply_markup: { inline_keyboard: pairs(DJ_SLOTS.map((t, i) => { const a = Number(t.slice(0, 2)) * 60; return ib(`${t}–${djHm(a + 120)}`, `dj:at:${i}`); })) }
  });
}
async function djAddRoom(chatId: number, d: any) {
  const { data: rows } = await admin.from('crm_edu_groups').select('id,name,data').eq('data->_branch->>id', DJ_BRANCH_ID);
  const rooms = [...new Set(toLessons(rows || []).map(l => l.room).filter(r => r && r !== 'Xonasiz'))]
    .sort((a, b) => (Number(a.match(/\d+/)?.[0]) || 999) - (Number(b.match(/\d+/)?.[0]) || 999) || a.localeCompare(b)).slice(0, 24);
  await setSession(chatId, 'dj_mr', { ...d, rooms });
  await send(chatId, `➕ <b>${esc(d.name)}</b> · ${daysLabel(d.days)} ${d.start}–${d.end}\n\n4/5 · <b>Qaysi xona?</b> Tanlang yoki yozing.`, {
    reply_markup: { inline_keyboard: pairs(rooms.map((r, i) => ib(r.slice(0, 28), `dj:ar:${i}`))) }
  });
}
async function djAddCount(chatId: number, d: any) {
  const { rooms: _r, ...rest } = d;
  await setSession(chatId, 'dj_mc', rest);
  await send(chatId, `➕ <b>${esc(d.name)}</b> · ${esc(d.room)}\n\n5/5 · <b>Nechta o‘quvchi?</b> Tanlang yoki raqam yozing.`, {
    reply_markup: { inline_keyboard: [[5, 8, 10, 12, 15].map(n => ib(String(n), `dj:ac:${n}`))] }
  });
}
async function djAddSave(chatId: number, d: any, n: number, from: any) {
  const u = me();
  const { data: r, error } = await admin.from('crm_manual_groups').insert({
    branch_id: DJ_BRANCH_ID, teacher_id: String(u?.employee_id || ''), teacher_tg: from?.id || null, teacher_name: String(u?.full_name || from?.first_name || '').split('|')[0].trim() || null,
    name: d.name, course: /\bsat\b/i.test(d.name) ? 'SAT' : d.name, days: d.days, start_hour: d.start, end_hour: d.end, room: d.room || null, students: n
  }).select('*').single();
  await setSession(chatId, null);
  if (error || !r) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error?.message || '')}`);
  const l = djManualLesson(r);
  await send(chatId, `✅ Guruh qo‘shildi: <b>${esc(l.name)}</b>\n${djDay(l)} ${l.start}–${l.end} · ${esc(l.room)} · ${l.students} o‘quvchi\n\nEndi daraja, bosqich, qayergacha kelganingiz va mavzuni kiriting 👇`);
  const type = djTypeOf(l, await djRules([l.teacherId]));
  return djAskLevel(chatId, { gid: l.id, name: l.name, course: l.course, sub: '', type, branchId: l.branchId, teacherId: l.teacherId, level: '', stage: '', unit: '', unitKind: '', topic: '' });
}
async function djSetCount(chatId: number, gid: string, n: number) {
  const l = await djLesson(gid);
  if (!l?.manual || (l.teacherId !== String(me()?.employee_id || '') && role() !== 'top')) return void send(chatId, '⛔ Bu guruh sizniki emas.');
  await admin.from('crm_manual_groups').update({ students: n, updated_at: new Date().toISOString() }).eq('id', Number(gid.slice(1)));
  await setSession(chatId, null);
  await send(chatId, `✅ ${esc(l.name)} — o‘quvchilar soni: <b>${n}</b>`);
  return djGroup(chatId, gid);
}
async function djLoad(f: { empId?: string } = {}) {
  let q = admin.from('crm_edu_groups').select('id,name,data,synced_at').eq('data->_branch->>id', DJ_BRANCH_ID);
  if (f.empId) q = q.eq('data->>teacherId', f.empId);
  let mq = admin.from('crm_manual_groups').select('*').eq('active', true).eq('branch_id', DJ_BRANCH_ID);
  if (f.empId) mq = mq.eq('teacher_id', f.empId);
  const [{ data: rows }, { data: mrows }] = await Promise.all([q, mq]);
  const edu = toLessons(rows || []);
  const names = new Map(edu.map(l => [l.teacherId, l.teacher]));
  const manual = (mrows || []).map(djManualLesson).map(l => ({ ...l, teacher: names.get(l.teacherId) || l.teacher }));
  const lessons = [...edu, ...manual].sort(djOrd);
  const synced = Math.max(0, ...(rows || []).map((x: any) => new Date(x.synced_at).getTime() || 0));
  const stamp = synced ? `${tsUz(new Date(synced).toISOString())} holatiga` : '';
  const prog = new Map<string, Progress>();
  const ids = lessons.map(l => l.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from('crm_lesson_progress').select('group_id,level,stage,unit,unit_kind,topic,note,updated_at').in('group_id', ids.slice(i, i + 200));
    (data || []).forEach((p: any) => prog.set(String(p.group_id), p));
  }
  const rules = await djRules(f.empId ? [f.empId] : undefined);
  for (const l of lessons) {
    const ty = djTypeOf(l, rules);
    if (ty) { const p = prog.get(l.id) || {}; prog.set(l.id, { ...p, level: djLv(ty, p.level) }); }
  }
  return { lessons, prog, stamp };
}
async function djStart(chatId: number) {
  const emp = me()?.employee_id;
  if (!emp) return void send(chatId, '⚠️ Profilingiz Edutizimdagi ustozga bog‘lanmagan — top menejerga ayting.', { reply_markup: menu() });
  await typing(chatId);
  const { lessons, prog } = await djLoad({ empId: String(emp) });
  const addBtn = [ib('➕ Edutizim’da yo‘q guruh (SAT…)', 'dj:add')];
  if (!lessons.length) return void send(chatId, `✍️ Dars jadvali faqat <b>${DJ_BRANCH_NAME}</b> guruhlari uchun — sizda ${DJ_BRANCH_NAME}da aktiv guruh yo‘q.\nGuruh yaqinda ochilgan bo‘lsa, Edutizim ma’lumoti har soatda yangilanadi.\n\n${DJ_BRANCH_NAME}da Edutizim’da yo‘q guruhingiz (masalan SAT) bo‘lsa — qo‘lda qo‘shing 👇`, { reply_markup: { inline_keyboard: [addBtn] } });
  const done = lessons.filter(l => isFilled(prog.get(l.id))).length;
  const lines = lessons.map(l => { const p = prog.get(l.id); return `${isFilled(p) ? '✅' : '⚪'} ${l.manual ? '📝 ' : ''}<b>${esc(l.name)}</b>${l.manual ? ' <i>(qo‘lda)</i>' : ''} · ${djDay(l)} ${l.start}\n   ${isFilled(p) ? esc(djSummary(l, p!)) + (p!.updated_at ? ` <i>(${tsUz(p!.updated_at).slice(0, 5)})</i>` : '') : '<i>to‘ldirilmagan</i>'}`; });
  await sendLong(chatId, `✍️ <b>Dars jadvalini to‘ldirish</b> · ${done}/${lessons.length}\n\nHar guruh uchun: 🎚 daraja → 🚦 bosqich (boshi / o‘rtasi / oxiri) → 📖 qayergacha keldingiz (unit / dars / mavzu) → 📝 mavzu nomi.\nVaqt va xona Edutizim’dan o‘zi olinadi. Edutizim’da yo‘q guruh (masalan SAT) — «➕» bilan qo‘shing.\n\n${lines.join('\n')}`, {
    reply_markup: { inline_keyboard: [...lessons.slice(0, 40).map(l => [ib(`${isFilled(prog.get(l.id)) ? '✅' : '✍️'} ${l.manual ? '📝 ' : ''}${l.name} · ${djDay(l)} ${l.start}`.slice(0, 60), `dj:g:${l.id}`)]), addBtn, [ib('📄 Mening jadvalim (PDF)', 'dj:me')]] }
  });
}
async function djGroup(chatId: number, gid: string, mode?: string) {
  const l = await djLesson(gid);
  if (!l) return void send(chatId, 'Guruh topilmadi (yopilgan yoki o‘chirilgan bo‘lishi mumkin).');
  if (l.branchId !== DJ_BRANCH_ID) return void send(chatId, `ℹ️ Dars jadvali faqat ${DJ_BRANCH_NAME} guruhlari uchun.`);
  if (l.teacherId !== String(me()?.employee_id || '') && role() !== 'top') return void send(chatId, '⛔ Bu guruh sizniki emas.');
  const [{ data: p }, rules] = await Promise.all([admin.from('crm_lesson_progress').select('*').eq('group_id', gid).maybeSingle(), djRules([l.teacherId])]);
  const type = djTypeOf(l, rules);
  const d = { gid, name: l.name, course: l.course, sub: l.sub, type, branchId: l.branchId, teacherId: l.teacherId, level: p?.level || '', stage: p?.stage || '', unit: p?.unit || '', unitKind: p?.unit_kind || '', topic: p?.topic || '' };
  if (mode === 'u') return djAskUnit(chatId, d);
  if (mode === 'b') return djAskStage(chatId, d);
  const filled = isFilled(p);
  if (mode === 'l' || (!filled && !l.manual)) return djAskLevel(chatId, d);
  const kb: any[][] = filled
    ? [[ib('📖 Qayergacha keldi va mavzu', `dj:u:${gid}`)], [ib('🚦 Bosqich, qayergacha va mavzu', `dj:b:${gid}`)], [ib('🎚 Hammasini (darajadan boshlab)', `dj:l:${gid}`)]]
    : [[ib('✍️ Daraja, bosqich va mavzuni kiritish', `dj:l:${gid}`)]];
  if (l.manual) kb.push([ib(`👥 O‘quvchi soni (${l.students})`, `dj:mc:${gid}`), ib('🗑 O‘chirish', `dj:md:${gid}`)]);
  kb.push([ib('⬅️ Guruhlarim', 'dj:s')]);
  await send(chatId, `✍️ ${l.manual ? '📝 ' : ''}<b>${esc(l.name)}</b>${l.manual ? ' <i>(qo‘lda qo‘shilgan)</i>' : ''} · ${djDay(l)} ${l.start}–${l.end} · ${esc(l.room)}\n\n${filled ? `Hozir: <b>${esc(djSummary(l, { ...p, level: djLv(type, p.level) }))}</b>${p.updated_at ? `\n<i>Yangilangan: ${tsUz(p.updated_at)}</i>` : ''}\n\nNimani yangilaysiz?` : '<i>Hali to‘ldirilmagan.</i>'}`, { reply_markup: { inline_keyboard: kb } });
}
async function djAskLevel(chatId: number, d: any) {
  const base = djLevels(d);
  const opts = [...new Set([...(d.type ? [d.type] : []), ...[d.level, d.sub].filter(x => x && !base.includes(x)), ...base])].slice(0, 16);
  const cur = d.level || d.type || d.sub;
  await setSession(chatId, 'dj_lv', { ...d, opts });
  await send(chatId, `🎚 <b>${esc(d.name)}</b> — qaysi daraja?${d.type ? `\n🏷 Guruh turi: <b>${esc(d.type)}</b> (rahbariyat belgilagan) — ichidagi darajani tanlang yoki «${esc(d.type)}»ni bosing.` : ''}\nTanlang yoki yozing (masalan: <i>${djProfile(d) === 'abit' ? 'Abituriyent, 2-yil' : djProfile(d) === 'lang' ? 'A2, 2-kitob' : 'Katta guruh, 2-kitob'}</i>).`, { reply_markup: { inline_keyboard: pairs(opts.map((o, i) => ib(`${o === cur ? '✅ ' : ''}${o}`.slice(0, 40), `dj:lv:${i}`))) } });
}
async function djAskStage(chatId: number, d: any) {
  const { opts: _o, ...rest } = d;
  await setSession(chatId, 'dj_st', rest);
  const b = (k: string, t: string) => ib(`${d.stage === k ? '✅ ' : ''}${t}`, `dj:st:${k}`);
  await send(chatId, `🚦 <b>${esc(d.name)}</b>${d.level ? ' · ' + esc(d.level) : ''}\n\n${djProfile(d) === 'eng' ? 'Daraja (kitob)' : 'Shu daraja / kurs dasturi'} bo‘yicha guruh qayerda?`, { reply_markup: { inline_keyboard: [[b('new', '🔵 Yangi ochilgan')], [b('start', '🟢 Boshi'), b('mid', '🟡 O‘rtasi')], [b('end', '🔴 Oxiri (bitiryapti)')]] } });
}
async function djAskUnit(chatId: number, d: any) {
  const kind = djKind(d);
  await setSession(chatId, 'dj_un', d);
  const prev = Number(String(d.unit || '').match(/^\d+$/)?.[0] || 0);
  const from = prev > 18 ? prev - 6 : 1;
  const rows: any[][] = [];
  for (let i = 0; i < 24; i += 6) rows.push(Array.from({ length: 6 }, (_, k) => from + i + k).map(n => ib(`${n === prev ? '✅' : ''}${n}`, `dj:un:${n}`)));
  rows.push(Object.entries(UNIT_KINDS).map(([k, v]) => ib(`${k === kind ? '✅ ' : ''}${v}`, `dj:uk:${k}`)));
  rows.push([ib(`— ${UNIT_KINDS[kind]} yo‘q`, 'dj:un:-')]);
  const ex = kind === 'unit' ? '9' : `12-${kind}`;
  await send(chatId, `📖 <b>${esc(d.name)}</b> — ${DJ_KIND_Q[kind]} keldingiz?${d.unit ? `\nOldingi: <b>${esc(unitLabel(d.unit, kind))}</b>` : ''}\n\nRaqamni bosing yoki yozing (masalan: <i>${ex}</i> yoki <i>2-kitob, 5-dars</i>).\n<i>O‘lchov: ${UNIT_KINDS[kind]} — kerak bo‘lsa pastdan almashtiring.</i>`, { reply_markup: { inline_keyboard: rows } });
}
async function djAskTopic(chatId: number, d: any) {
  await setSession(chatId, 'dj_tp', d);
  const kb: any[][] = [];
  if (d.topic) kb.push([ib(`↩️ O‘zgarmagan: ${d.topic}`.slice(0, 60), 'dj:tp:keep')]);
  if (d.stage === 'new' || !d.unit) kb.push([ib('— Hali mavzu yo‘q', 'dj:tp:-')]);
  await send(chatId, `📝 <b>${esc(d.name)}</b>${d.unit ? ' · ' + esc(unitLabel(d.unit, djKind(d))) : ''}\n\nHozir o‘tayotgan <b>mavzu nomini</b> yozing (masalan: ${DJ_TOPIC_EX[djProfile(d)]}).`, kb.length ? { reply_markup: { inline_keyboard: kb } } : {});
}
// Yozish qismi — bot (djSave) va ilova (djSet) uchun bitta
async function djWrite(d: any, from: any): Promise<{ row?: any; error?: string }> {
  const who = String(me()?.full_name || from?.first_name || '').split('|')[0].trim() || null;
  const row = { group_id: d.gid, branch_id: d.branchId || null, teacher_id: d.teacherId || null, teacher_tg: from?.id || null, teacher_name: who, group_name: d.name, level: d.level || null, stage: d.stage || null, unit: d.unit || null, unit_kind: d.unit ? djKind(d) : null, topic: d.topic || null, updated_at: new Date().toISOString() };
  const { error } = await admin.from('crm_lesson_progress').upsert(row, { onConflict: 'group_id' });
  if (error) return { error: error.message };
  await admin.from('crm_lesson_progress_log').insert({ group_id: d.gid, level: row.level, stage: row.stage, unit: row.unit, unit_kind: row.unit_kind, topic: row.topic, by_tg: from?.id || null, by_name: who });
  return { row };
}
async function djSave(chatId: number, d: any, from: any) {
  const w = await djWrite(d, from);
  if (w.error || !w.row) return void send(chatId, `⚠️ Saqlanmadi: ${esc(w.error || '')}`);
  const row = w.row;
  await setSession(chatId, null);
  const { lessons, prog } = await djLoad({ empId: d.teacherId });
  const next = lessons.find(l => l.id !== d.gid && !isFilled(prog.get(l.id)));
  const done = lessons.filter(l => isFilled(prog.get(l.id))).length;
  await send(chatId, `✅ Saqlandi: <b>${esc(d.name)}</b>\n${esc(djSummary(null, { ...row, level: djLv(d.type || '', row.level) }))}\n\n📊 To‘ldirilgan: <b>${done}/${lessons.length}</b>${next ? '' : '\n🎉 Barcha guruhlaringiz to‘ldirildi!'}`, {
    reply_markup: { inline_keyboard: [...(next ? [[ib(`➡️ Keyingi: ${next.name}`.slice(0, 60), `dj:g:${next.id}`)]] : []), [ib('📋 Guruhlarim', 'dj:s'), ib('📄 Jadvalim (PDF)', 'dj:me')]] }
  });
}
async function djSendPdf(chatId: number, bytes: Uint8Array, fname: string, caption: string, kb: any[][]) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('document', new Blob([bytes as BlobPart], { type: 'application/pdf' }), fname);
  form.append('caption', caption.slice(0, 1000));
  form.append('parse_mode', 'HTML');
  if (kb.length) form.append('reply_markup', JSON.stringify({ inline_keyboard: kb }));
  const r = await tg(await token(), 'sendDocument', form).catch(() => null);
  if (!r?.ok) await send(chatId, `⚠️ PDF yuborilmadi: ${esc(r?.description || '')}`);
}
async function djMyPdf(chatId: number) {
  const u = me(), emp = u?.employee_id;
  if (!emp) return void send(chatId, '⚠️ Profilingiz Edutizimdagi ustozga bog‘lanmagan.', { reply_markup: menu() });
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'upload_document' }).catch(() => {});
  const { lessons, prog, stamp } = await djLoad({ empId: String(emp) });
  const name = String(u.full_name || 'Ustoz').split('|')[0].trim();
  let pdf;
  try { pdf = await teacherBoardPdf(lessons, prog, { stamp, branch: DJ_BRANCH_NAME, title: `${name} — o‘quv jarayoni` }); }
  catch (e) { return void send(chatId, `⚠️ PDF tayyorlanmadi: ${esc((e as Error).message)}`); }
  await djSendPdf(chatId, pdf.bytes, `Jadval_${safeName(name)}_${ymdNow()}.pdf`, `📄 <b>${esc(name)} — o‘quv jarayoni</b>\nTo‘ldirilgan: ${pdf.filled}/${pdf.groups}`, [[ib('✍️ To‘ldirish', 'dj:s')]]);
}
async function djBranchPdf(chatId: number) {
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'upload_document' }).catch(() => {});
  const { lessons, prog, stamp } = await djLoad();
  if (!lessons.length) return void send(chatId, `${DJ_BRANCH_NAME}da aktiv guruh topilmadi.`);
  const br = DJ_BRANCH_NAME;
  let pdf;
  try { pdf = await teacherBoardPdf(lessons, prog, { stamp, branch: br }); }
  catch (e) { return void send(chatId, `⚠️ PDF tayyorlanmadi: ${esc((e as Error).message)}`); }
  const miss = pdf.missing.sort((a, b) => b.n - a.n);
  const pct = pdf.groups ? Math.round(pdf.filled / pdf.groups * 100) : 0;
  const cap = `👩‍🏫 <b>${esc(br)} — o‘quv jarayoni</b>\n${pdf.teachers} ustoz · to‘ldirilgan <b>${pct}%</b>${miss.length ? `\n⚠️ To‘ldirmagan: ${miss.slice(0, 12).map(x => esc(x.teacher)).join(', ')}${miss.length > 12 ? '…' : ''}` : '\n✅ Hammasi to‘ldirilgan'}`;
  const kb: any[][] = [[ib('🔄 Yangilash', 'dj:p')]];
  if (miss.length) kb.push([ib(`🔔 To‘ldirmaganlarga eslatma (${miss.length} ustoz)`, 'dj:n')]);
  await djSendPdf(chatId, pdf.bytes, `Oquv_jarayoni_${safeName(br)}_${ymdNow()}.pdf`, cap, kb);
}
async function djRemind(chatId: number, from: any) {
  const { lessons, prog } = await djLoad();
  const miss = new Map<string, number>();
  lessons.forEach(l => { if (!isFilled(prog.get(l.id)) && l.teacherId) miss.set(l.teacherId, (miss.get(l.teacherId) || 0) + 1); });
  if (!miss.size) return void send(chatId, '✅ Hammasi to‘ldirilgan.');
  const { data: us } = await admin.from('crm_edu_bot_users').select('tg_id,employee_id').eq('role', 'teacher').in('employee_id', [...miss.keys()]);
  const reached = new Set<string>();
  for (const u of us || []) {
    const n = miss.get(String(u.employee_id));
    if (!n) continue;
    const r = await send(u.tg_id, `✍️ <b>Dars jadvalini to‘ldiring</b> (${DJ_BRANCH_NAME})\n${n} ta guruhingizda daraja, qayergacha kelgani va mavzu kiritilmagan.\n— ${esc(whoOf(from))}`, { reply_markup: { inline_keyboard: [[ib('✍️ To‘ldirish', 'dj:s')]] } }).catch(() => null);
    if (r?.ok) reached.add(String(u.employee_id));
  }
  const notIn = [...new Set(lessons.filter(l => miss.has(l.teacherId) && !reached.has(l.teacherId)).map(l => l.teacher))];
  await send(chatId, `🔔 Eslatma <b>${reached.size}</b> ta ustozga yuborildi.${notIn.length ? `\nBotga ulanmagan: ${notIn.map(esc).join(', ')}` : ''}`);
}
async function djStep(chatId: number, s: any, m: any, text: string): Promise<boolean> {
  if (!['teacher', 'top'].includes(role())) return false;
  const d = s.data || {}, t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) { if (m.photo || m.document) { await send(chatId, '✍️ Matn bilan yozing.'); return true; } return false; }
  switch (s.step) {
    case 'dj_lv': await djAskStage(chatId, { ...d, level: t.slice(0, 40) }); return true;
    case 'dj_st': await send(chatId, '🚦 Bosqichni tugmadan tanlang 👆'); return true;
    case 'dj_un': { const u = djParseUnit(t); await djAskTopic(chatId, { ...d, unit: u.unit, unitKind: u.kind || d.unitKind || '' }); return true; }
    case 'dj_tp': {
      if (t.length < 2) { await send(chatId, '📝 Mavzu nomini to‘liqroq yozing.'); return true; }
      await djSave(chatId, { ...d, topic: t.slice(0, 120) }, m.from);
      return true;
    }
    case 'dj_mn': {
      if (t.length < 2) { await send(chatId, 'Guruh nomini yozing (masalan: <i>SAT Math</i>).'); return true; }
      await djAddDays(chatId, { name: t.slice(0, 40) });
      return true;
    }
    case 'dj_md': {
      const days = djParseDays(t);
      if (!days.length) { await send(chatId, 'Kunlarni tushunmadim. Masalan: <i>Du Ch Ju</i>, <i>Se Pa</i> yoki tugmani bosing.'); return true; }
      await djAddTime(chatId, { ...d, days });
      return true;
    }
    case 'dj_mt': {
      const tm = djParseTime(t);
      if (!tm) { await send(chatId, 'Vaqtni tushunmadim. Masalan: <i>15:30-17:00</i> yoki tugmani bosing.'); return true; }
      await djAddRoom(chatId, { ...d, start: tm[0], end: tm[1] });
      return true;
    }
    case 'dj_mr': await djAddCount(chatId, { ...d, room: t.slice(0, 30) }); return true;
    case 'dj_mc':
    case 'dj_mcu': {
      const n = Number(t.replace(/\D/g, ''));
      if (!n || n > 60) { await send(chatId, 'O‘quvchilar sonini raqam bilan yozing (1–60).'); return true; }
      if (s.step === 'dj_mc') await djAddSave(chatId, d, n, m.from); else await djSetCount(chatId, String(d.gid), n);
      return true;
    }
  }
  return false;
}
async function djCallback(chatId: number, data: string, s: any, q: any) {
  const p = data.split(':'), r = role(), from = q.from, own = r === 'teacher' || r === 'top';
  if (data === 'dj:s') { if (!own) return; await setSession(chatId, null); return djStart(chatId); }
  if (data === 'dj:me') return djMyPdf(chatId);
  if (data === 'dj:add') { if (!own) return; return djAddStart(chatId); }
  if (p[1] === 'an') { if (s.step !== 'dj_mn' || !DJ_ADD_NAMES[Number(p[2])]) return djAddStart(chatId); return djAddDays(chatId, { name: DJ_ADD_NAMES[Number(p[2])] }); }
  if (p[1] === 'ad') { if (s.step !== 'dj_md' || !DJ_DAYS[p[2]]) return djAddStart(chatId); return djAddTime(chatId, { ...s.data, days: DJ_DAYS[p[2]] }); }
  if (p[1] === 'at') { const t0 = DJ_SLOTS[Number(p[2])]; if (s.step !== 'dj_mt' || !t0) return djAddStart(chatId); const a = Number(t0.slice(0, 2)) * 60; return djAddRoom(chatId, { ...s.data, start: t0, end: djHm(a + 120) }); }
  if (p[1] === 'ar') { const rm = s.step === 'dj_mr' ? s.data.rooms?.[Number(p[2])] : null; if (!rm) return djAddStart(chatId); return djAddCount(chatId, { ...s.data, room: rm }); }
  if (p[1] === 'ac') { if (s.step !== 'dj_mc' || !Number(p[2])) return djAddStart(chatId); return djAddSave(chatId, s.data, Number(p[2]), from); }
  if (p[1] === 'mc') {
    if (!own) return;
    await setSession(chatId, 'dj_mcu', { gid: p[2] });
    return void send(chatId, '👥 Nechta o‘quvchi? Raqam yozing yoki tanlang.', { reply_markup: { inline_keyboard: [[5, 8, 10, 12, 15].map(n => ib(String(n), `dj:cu:${n}`))] } });
  }
  if (p[1] === 'cu') { if (s.step !== 'dj_mcu' || !Number(p[2])) return djStart(chatId); return djSetCount(chatId, String(s.data.gid), Number(p[2])); }
  if (p[1] === 'md' || p[1] === 'mdy') {
    if (!own) return;
    const l = await djLesson(p[2]);
    if (!l?.manual || (l.teacherId !== String(me()?.employee_id || '') && r !== 'top')) return void send(chatId, '⛔ Bu guruh sizniki emas yoki allaqachon o‘chirilgan.');
    if (p[1] === 'md') return void send(chatId, `🗑 <b>${esc(l.name)}</b> (${djDay(l)} ${l.start}) jadvaldan o‘chirilsinmi?`, { reply_markup: { inline_keyboard: [[ib('🗑 Ha, o‘chirish', `dj:mdy:${p[2]}`), ib('Bekor', `dj:g:${p[2]}`)]] } });
    await admin.from('crm_manual_groups').update({ active: false, updated_at: new Date().toISOString() }).eq('id', Number(p[2].slice(1)));
    await send(chatId, `🗑 ${esc(l.name)} jadvaldan o‘chirildi.`);
    return djStart(chatId);
  }
  if (['g', 'u', 'b', 'l'].includes(p[1])) { if (!own) return; return djGroup(chatId, p[2], p[1] === 'g' ? undefined : p[1]); }
  if (p[1] === 'lv') { if (s.step !== 'dj_lv') return djStart(chatId); const lv = s.data.opts?.[Number(p[2])]; if (!lv) return; return djAskStage(chatId, { ...s.data, level: lv }); }
  if (p[1] === 'st') { if (s.step !== 'dj_st' || !STAGE_UZ[p[2]]) return djStart(chatId); return djAskUnit(chatId, { ...s.data, stage: p[2] }); }
  if (p[1] === 'uk') { if (s.step !== 'dj_un' || !UNIT_KINDS[p[2]]) return djStart(chatId); return djAskUnit(chatId, { ...s.data, unitKind: p[2] }); }
  if (p[1] === 'un') { if (s.step !== 'dj_un') return djStart(chatId); return djAskTopic(chatId, { ...s.data, unit: p[2] === '-' ? '' : p[2] }); }
  if (p[1] === 'tp') { if (s.step !== 'dj_tp') return djStart(chatId); return djSave(chatId, { ...s.data, topic: p[2] === '-' ? '' : s.data.topic }, from); }
  if (!DJ_MGR.includes(r)) return void send(chatId, '⛔ Faqat menejerlar.');
  if (data === 'dj:m' || p[1] === 'p') return djBranchPdf(chatId);
  if (p[1] === 'n') return djRemind(chatId, from);
}

// =========================================================
// 🇬🇧 English Department (faqat Globus) — ingliz tili kitoblari bazasi (crm_eng_*) va ustozlar nazorati.
// Rahbar (crm_settings.engHeads) materiallarni yuklaydi va ustozlarni kuzatadi; top / katta menejer ham ko'radi.
// Ustoz testni guruh uchun olganda — dars jadvaliga (crm_lesson_progress, djWrite) avtomatik yoziladi, menejerlarga xabar ketadi.
// Fayllar Telegram'da (file_id). Repoga kitob/test/video yozilmaydi. Rahbarga pul summalari ko'rsatilmaydi.
// =========================================================
type EngKind = 'unit_test' | 'achievement' | 'midterm' | 'interim' | 'video' | 'worksheet' | 'other';
type EngBook = { code: string; title: string; units: number; sort: number; active: boolean };
const ENG_TESTS: string[] = ['unit_test', 'achievement', 'midterm', 'interim'];
const ENG_K: Record<EngKind, { icon: string; name: string; parts: string[] }> = {
  unit_test: { icon: '📝', name: 'Unit test', parts: ['pdf'] },
  achievement: { icon: '🏆', name: 'Achievement test', parts: ['pdf', 'audio'] },
  midterm: { icon: '📊', name: 'Midterm', parts: ['pdf', 'audio'] },
  interim: { icon: '🎓', name: 'Interim', parts: ['pdf', 'audio'] },
  video: { icon: '🎬', name: 'Video dars', parts: ['video'] },
  worksheet: { icon: '📄', name: 'Video worksheet', parts: ['pdf'] },
  other: { icon: '📎', name: 'Boshqa material', parts: [] }
};
// Callback'da qisqa kod
const ENG_KC: Record<string, EngKind> = { t: 'unit_test', a: 'achievement', m: 'midterm', i: 'interim', v: 'video', w: 'worksheet', o: 'other' };
const engKc = (k: string) => Object.keys(ENG_KC).find(c => ENG_KC[c] === k) || 'o';
const ENG_PART: Record<string, string> = { pdf: '📄 PDF', audio: '🎧 audio', video: '🎬 video', file: '📎 fayl', link: '🔗 havola' };
const ENG_UP_TTL = 3 * 3600_000; // yuklash sessiyasi 3 soat amal qiladi
const ENG_UNDO_TTL = 24 * 3600_000;

/** Kitobdagi o'rinlar: har unit — video, worksheet, unit test; juft unit — achievement; 5 ga karrali (oxirgidan oldin) — midterm; oxirgi — interim */
function engSlots(n: number): { unit: number; kind: EngKind }[] {
  const out: { unit: number; kind: EngKind }[] = [];
  for (let u = 1; u <= n; u++) {
    out.push({ unit: u, kind: 'video' }, { unit: u, kind: 'worksheet' }, { unit: u, kind: 'unit_test' });
    if (u % 2 === 0) out.push({ unit: u, kind: 'achievement' });
    if (u % 5 === 0 && u < n) out.push({ unit: u, kind: 'midterm' });
    if (u === n) out.push({ unit: u, kind: 'interim' });
  }
  return out;
}
function engLabel(kind: string, u: number) {
  switch (kind) {
    case 'unit_test': return `Unit ${u} test`;
    case 'achievement': return u % 2 === 0 ? `Achievement test ${u / 2}` : `Achievement test (Unit ${u})`;
    case 'midterm': return u % 5 === 0 ? `Midterm ${u / 5}` : `Midterm (Unit ${u})`;
    case 'interim': return 'Interim test';
    case 'video': return `Unit ${u} · video dars`;
    case 'worksheet': return `Unit ${u} · video worksheet`;
    default: return `Unit ${u} · material`;
  }
}
const engStage = (u: number, n: number, kind: string) => kind === 'interim' || u >= n ? 'end' : u <= n / 3 ? 'start' : u <= (2 * n) / 3 ? 'mid' : 'end';
/** Daraja matnidan kitob kodi: "Pre intermediate" → preint, "Kids · Level 1 kids" → level1; Upper/IELTS → null */
function engBookOf(t: unknown): string | null {
  const s = String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return null;
  if (/level1|lvl1/.test(s)) return 'level1';
  if (/level2|lvl2/.test(s)) return 'level2';
  if (/level3|lvl3/.test(s)) return 'level3';
  if (/upper|advanced|ielts|cefr/.test(s)) return null;
  if (/preint/.test(s)) return 'preint';
  if (/intermediate/.test(s)) return 'inter';
  if (/elementary/.test(s)) return 'elementary';
  if (/beginner/.test(s)) return 'beginner';
  return null;
}
// Guruh darajasi shu kitobmi: avval kod bo'yicha, bo'lmasa nom bo'yicha
const engNorm = (t: unknown) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const engSameBook = (level: unknown, b: EngBook) => { const c = engBookOf(level); return c ? c === b.code : !!engNorm(b.title) && engNorm(level).includes(engNorm(b.title)); };
const engFileOf = (x: any) => ({ file_id: String(x.file_id), file_unique_id: x.file_unique_id || null, file_name: x.file_name || null, mime: x.mime_type || null, file_size: x.file_size || null });
/** Xabardan material qismi: PDF / audio / video / fayl / havola */
function engPart(m: any): any {
  if (m?.audio) return { part: 'audio', tg_type: 'audio', ...engFileOf(m.audio), title: m.audio.title || null };
  if (m?.voice) return { part: 'audio', tg_type: 'voice', ...engFileOf(m.voice) };
  if (m?.video) return { part: 'video', tg_type: 'video', ...engFileOf(m.video) };
  const d = m?.document;
  if (d) {
    const mt = String(d.mime_type || ''), fn = String(d.file_name || '');
    const part = isPdf(d) ? 'pdf' : /^audio\//.test(mt) || /\.(mp3|m4a|wav|ogg|oga|aac|wma)$/i.test(fn) ? 'audio' : /^video\//.test(mt) || /\.(mp4|mov|mkv|avi|webm)$/i.test(fn) ? 'video' : 'file';
    return { part, tg_type: 'document', ...engFileOf(d) };
  }
  const url = String(m?.text || m?.caption || '').match(/https?:\/\/\S+/)?.[0];
  if (url) return { part: 'link', tg_type: 'link', file_id: null, file_unique_id: null, url: url.slice(0, 500) };
  return null;
}
/** Material yuborish (tg_type bo'yicha). Sinov (dry) rejimida hech narsa yubormaydi. */
async function engSendFile(chatId: number | string, x: any, caption: string, extra: Record<string, unknown> = {}) {
  const dry = als.getStore()?.dry;
  if (dry) { dry.push({ to: String(chatId), text: caption, kb: '', file: x.tg_type || 'document' }); return true; }
  if (x.tg_type === 'link' || !x.file_id) { const r = await send(chatId, `${caption}\n🔗 ${esc(x.url || '')}`, extra); return !!r?.ok; }
  const M: Record<string, [string, string]> = { document: ['sendDocument', 'document'], audio: ['sendAudio', 'audio'], video: ['sendVideo', 'video'], voice: ['sendVoice', 'voice'] };
  const [method, field] = M[x.tg_type] || M.document;
  const r = await tg(await token(), method, { chat_id: chatId, [field]: x.file_id, caption: caption.slice(0, 1000), parse_mode: 'HTML', ...(x.tg_type === 'video' ? { supports_streaming: true } : {}), ...extra }).catch(() => null);
  if (!r?.ok) console.error('eng send file', chatId, x.id, r?.description);
  return !!r?.ok;
}

// ---------- Ma'lumot ----------
async function engHeads(): Promise<string[]> { return ((await cached<any[]>('engHeads', [])) || []).map(x => String(x)); }
async function engBooks(): Promise<EngBook[]> {
  const { data } = await admin.from('crm_eng_books').select('*').eq('active', true).order('sort');
  return (data || []) as EngBook[];
}
async function engBook(code: string): Promise<EngBook | null> {
  if (!/^[a-z0-9_]{2,20}$/.test(String(code || ''))) return null;
  const { data } = await admin.from('crm_eng_books').select('*').eq('code', code).maybeSingle();
  return (data as EngBook) || null;
}
async function engMats(book?: string, unit?: number): Promise<any[]> {
  let q = admin.from('crm_eng_materials').select('*').is('deleted_at', null).order('unit').order('sort').order('id');
  if (book) q = q.eq('book', book);
  if (unit) q = q.eq('unit', unit);
  const { data } = await q.limit(5000);
  return data || [];
}
// Globus ingliz tili guruhlari (Edutizim); empId berilsa — shu ustozniki. 10 daqiqa kesh.
const engGrpCache = new Map<string, { at: number; v: Lesson[] }>();
async function engGroupsOf(empId?: string | null): Promise<Lesson[]> {
  const key = empId || '*';
  const c = engGrpCache.get(key);
  if (c && Date.now() - c.at < 600_000) return c.v;
  let q = admin.from('crm_edu_groups').select('id,name,data').eq('data->_branch->>id', DJ_BRANCH_ID);
  if (empId) q = q.eq('data->>teacherId', empId);
  const { data } = await q;
  const v = toLessons(data || []).filter(l => isEnglishCourse(`${l.course} ${l.name}`)).sort(djOrd);
  engGrpCache.set(key, { at: Date.now(), v });
  return v;
}
async function engProg(ids: string[]): Promise<Map<string, any>> {
  const m = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from('crm_lesson_progress').select('*').in('group_id', ids.slice(i, i + 200));
    (data || []).forEach((p: any) => m.set(String(p.group_id), p));
  }
  return m;
}
/** Menyu qatori uchun: rahbar | ingliz tili ustozi (Globus) | yo'q */
async function engFlag(r: Role, user: any, tgId: number): Promise<'head' | 'teacher' | null> {
  if (!['top', 'senior', 'service', 'teacher', 'media', 'finance'].includes(r)) return null;
  if ((await engHeads()).includes(String(tgId))) return 'head';
  if (r === 'teacher' && user?.employee_id && (await engGroupsOf(String(user.employee_id)).catch(() => [])).length) return 'teacher';
  return null;
}
const engCtx = () => als.getStore()?.eng || null;
const engIsHead = () => engCtx() === 'head' || role() === 'top' || role() === 'senior';
const engCanUpload = () => engCtx() === 'head' || role() === 'top';
const engIsTeacher = () => engCtx() === 'teacher' || engIsHead();
const engTs = (iso: string) => { const t = tsUz(iso); return `${t.slice(0, 5)} ${t.slice(11)}`; };
const engDeny = (chatId: number) => send(chatId, '⛔ Bu bo‘lim ingliz tili ustozlari va English Department rahbari uchun.');
// O'rinda qaysi qismlar bor
function engSlotParts(mats: any[], unit: number, kind: string) {
  const here = mats.filter(x => x.unit === unit && x.kind === kind);
  const need = ENG_K[kind as EngKind]?.parts || [];
  const has = (p: string) => here.some(x => x.part === p || (p === 'video' && x.part === 'link') || (p === 'pdf' && kind === 'worksheet' && x.part === 'file'));
  return { here, need, missing: need.filter(p => !has(p)), done: here.length > 0 && need.every(has) };
}
const engPartsTxt = (mats: any[], unit: number, kind: string) => {
  const { here, need } = engSlotParts(mats, unit, kind);
  if (!here.length) return '➖ hali yuklanmagan';
  if (kind === 'video' || kind === 'worksheet' || kind === 'other') return `✅ ${here.length} ta`;
  return need.map(p => `${ENG_PART[p]} ${here.some(x => x.part === p) ? '✅' : '➖'}`).join(' · ');
};
// Unitdagi o'rinlar: qoidadagilar + qo'shimcha yuklanganlar
function engUnitKinds(b: EngBook, mats: any[], u: number): EngKind[] {
  const ks = engSlots(b.units).filter(x => x.unit === u).map(x => x.kind);
  for (const x of mats) if (x.unit === u && !ks.includes(x.kind)) ks.push(x.kind);
  return ks;
}

// ---------- 👩‍🏫 Ustoz: materiallar ----------
async function engHome(chatId: number) {
  if (!engIsTeacher()) return void engDeny(chatId);
  return engIsHead() ? engHub(chatId) : engTeacherHome(chatId);
}
async function engTeacherHome(chatId: number) {
  if (!engIsTeacher()) return void engDeny(chatId);
  await typing(chatId);
  const emp = String(me()?.employee_id || '');
  const [books, mine] = await Promise.all([engBooks(), emp ? engGroupsOf(emp) : Promise.resolve([] as Lesson[])]);
  const prog = await engProg(mine.map(l => l.id));
  const lines = mine.map(l => {
    const p = prog.get(l.id);
    return `👥 <b>${esc(l.name)}</b> · ${djDay(l)} ${l.start}\n   ${p && isFilled(p) ? esc(djSummary(l, p)) : '<i>jadval to‘ldirilmagan</i>'}`;
  });
  const quick: any[][] = [];
  for (const l of mine) {
    const p = prog.get(l.id);
    const b = books.find(x => x.code === engBookOf(p?.level || l.sub));
    if (!b) continue;
    const cur = engBookOf(p?.level) === b.code ? Number(p?.unit) || 0 : 0;
    const u = Math.min(b.units, cur + 1);
    quick.push([ib(`➡️ ${l.name}: ${b.title} · Unit ${u}`.slice(0, 60), `eng:u:${b.code}:${u}`)]);
  }
  const kb = [...quick.slice(0, 8), ...pairs(books.map(b => ib(`📘 ${b.title}`, `eng:bk:${b.code}`)))];
  if (engIsHead()) kb.push([ib('⬅️ English Department', 'eng:hub')]);
  await sendLong(chatId, `🇬🇧 <b>English materiallar</b> · ${DJ_BRANCH_NAME}\nKitob → unit → test (PDF + 🎧 audio), video dars va worksheet.\n📝 Testni guruh uchun olsangiz — <b>dars jadvaliga o‘zi yoziladi</b> (daraja va unit), menejerlar ko‘radi.${lines.length ? `\n\n${lines.join('\n')}` : ''}`, { reply_markup: { inline_keyboard: kb } });
}
async function engBookView(chatId: number, code: string) {
  if (!engIsTeacher()) return void engDeny(chatId);
  const b = await engBook(code);
  if (!b) return void send(chatId, 'Kitob topilmadi.');
  const emp = String(me()?.employee_id || '');
  const [mats, mine] = await Promise.all([engMats(code), emp ? engGroupsOf(emp) : Promise.resolve([] as Lesson[])]);
  const prog = await engProg(mine.map(l => l.id));
  const onBook = mine.map(l => ({ l, p: prog.get(l.id) })).filter(x => engBookOf(x.p?.level) === code);
  const passed = Math.max(0, ...onBook.map(x => Number(x.p?.unit) || 0));
  const S = engSlots(b.units);
  const cov = (k: string) => { const ss = S.filter(x => x.kind === k); return `${ss.filter(x => engSlotParts(mats, x.unit, k).here.length).length}/${ss.length}`; };
  const rows: any[][] = [];
  for (let u = 1; u <= b.units; u += 5) rows.push(Array.from({ length: Math.min(5, b.units - u + 1) }, (_, i) => u + i).map(n => ib(`${n <= passed ? '✅' : ''}${n}`, `eng:u:${code}:${n}`)));
  rows.push([ib('⬅️ Kitoblar', 'eng:t')]);
  const gl = onBook.map(x => `👥 ${esc(x.l.name)} — <b>Unit ${esc(x.p?.unit || '—')}</b>`).join('\n');
  await send(chatId, `📘 <b>${esc(b.title)}</b> — ${b.units} unit\n🎬 Video: ${cov('video')} · 📄 Worksheet: ${cov('worksheet')}\n📝 Unit test: ${cov('unit_test')} · 🏆 Achievement: ${cov('achievement')} · 📊 Midterm: ${cov('midterm')} · 🎓 Interim: ${cov('interim')}${gl ? `\n\n${gl}` : ''}\n\nUnitni tanlang (✅ — guruhingiz o‘tgan):`, { reply_markup: { inline_keyboard: rows } });
}
async function engUnitView(chatId: number, code: string, u: number) {
  if (!engIsTeacher()) return void engDeny(chatId);
  const b = await engBook(code);
  if (!b || !(u >= 1 && u <= b.units)) return void send(chatId, 'Unit topilmadi.');
  const mats = await engMats(code, u);
  const kinds = engUnitKinds(b, mats, u);
  const lines = kinds.map(k => `${ENG_K[k].icon} ${esc(engLabel(k, u))} — ${engPartsTxt(mats, u, k)}`);
  const btns = kinds.filter(k => engSlotParts(mats, u, k).here.length).map(k => {
    const n = mats.filter(x => x.kind === k).length;
    return ib(`${ENG_K[k].icon} ${engLabel(k, u).replace(`Unit ${u} · `, '')}${n > 1 ? ` (${n})` : ''}`.slice(0, 40), `eng:g:${code}:${u}:${engKc(k)}`);
  });
  const kb: any[][] = pairs(btns);
  const nav: any[] = [];
  if (u > 1) nav.push(ib(`⬅️ Unit ${u - 1}`, `eng:u:${code}:${u - 1}`));
  if (u < b.units) nav.push(ib(`Unit ${u + 1} ➡️`, `eng:u:${code}:${u + 1}`));
  if (nav.length) kb.push(nav);
  kb.push([ib(`📘 ${b.title}`, `eng:bk:${code}`), ...(engCanUpload() ? [ib('📤 Yuklash', `eng:uu:${code}:${u}`)] : [])]);
  const empty = !btns.length ? '\n\n<i>Bu unitga hali material yuklanmagan — English Department rahbari yuklaydi.</i>' : '';
  await send(chatId, `📘 <b>${esc(b.title)} · Unit ${u}</b>\n\n${lines.join('\n')}${empty}${btns.some(x => /test|Midterm|Interim/.test(x.text)) ? '\n\n📝 Test olsangiz, guruhni tanlaysiz — dars jadvaliga yoziladi.' : ''}`, { reply_markup: { inline_keyboard: kb } });
}
async function engGet(chatId: number, code: string, u: number, kc: string, from: any) {
  if (!engIsTeacher()) return void engDeny(chatId);
  const kind = ENG_KC[kc];
  const b = await engBook(code);
  if (!b || !kind) return void send(chatId, 'Material topilmadi.');
  if (!ENG_TESTS.includes(kind)) return engSend(chatId, code, u, kc, '-', from);
  const emp = String(me()?.employee_id || '');
  const mine = emp ? await engGroupsOf(emp) : [];
  if (!mine.length) return engSend(chatId, code, u, kc, '-', from);
  const prog = await engProg(mine.map(l => l.id));
  const ord = mine.map(l => ({ l, on: engBookOf(prog.get(l.id)?.level || l.sub) === code })).sort((a, b2) => Number(b2.on) - Number(a.on));
  const kb = ord.map(x => [ib(`${x.on ? '⭐ ' : ''}${x.l.name} · ${djDay(x.l)} ${x.l.start}`.slice(0, 60), `eng:s:${code}:${u}:${kc}:${x.l.id}`)]);
  kb.push([ib('🚫 Guruhsiz (faqat ko‘rish)', `eng:s:${code}:${u}:${kc}:-`)]);
  await send(chatId, `${ENG_K[kind].icon} <b>${esc(b.title)} · ${esc(engLabel(kind, u))}</b>\n\nQaysi guruh uchun? Tanlasangiz, dars jadvaliga avtomatik yoziladi: <b>${esc(b.title)} · Unit ${u}</b>, menejerlar xabar oladi.\n⭐ — shu kitobdagi guruhlaringiz.`, { reply_markup: { inline_keyboard: kb } });
}
async function engLogUse(row: any) {
  const { data } = await admin.from('crm_eng_usage').insert(row).select('id').single();
  return data?.id as number | undefined;
}
async function engSend(chatId: number, code: string, u: number, kc: string, gid: string, from: any) {
  if (!engIsTeacher()) return void engDeny(chatId);
  const kind = ENG_KC[kc];
  const b = await engBook(code);
  if (!b || !kind) return void send(chatId, 'Material topilmadi.');
  const files = (await engMats(code, u)).filter(x => x.kind === kind);
  if (!files.length) return void send(chatId, `➖ ${esc(b.title)} · ${esc(engLabel(kind, u))} hali yuklanmagan — English Department rahbari yuklaydi.`);
  if (!als.getStore()?.dry) await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'upload_document' }).catch(() => {});
  let sent = 0;
  for (const x of files) {
    const cap = `${ENG_K[kind].icon} <b>${esc(b.title)} · ${esc(engLabel(kind, u))}</b>${x.part === 'audio' ? ' · 🎧 audio' : ''}${x.title && x.part !== 'audio' ? `\n${esc(x.title)}` : ''}`;
    if (await engSendFile(chatId, x, cap)) sent++;
  }
  if (!sent) return void send(chatId, '⚠️ Fayl yuborilmadi — rahbarga ayting, qayta yuklasin.');
  const who = tn(me()?.full_name || from?.first_name || '');
  if (gid && gid !== '-' && ENG_TESTS.includes(kind)) return engUse(chatId, b, u, kind, gid, from);
  await engLogUse({ book: code, unit: u, kind, teacher_tg: from?.id || null, teacher_id: me()?.employee_id || null, teacher_name: who, branch_id: DJ_BRANCH_ID, wrote: false });
}
// Globus servis menejerlari + English Department rahbarlari
async function engMgrIds(except?: number | string): Promise<string[]> {
  const { data: U } = await admin.from('crm_edu_bot_users').select('tg_id,branch_id').eq('role', 'service');
  const ids = new Set((U || []).filter((u: any) => !finBOf(u) || finBOf(u) === DJ_BRANCH_ID).map((u: any) => String(u.tg_id)));
  (await engHeads()).forEach(i => ids.add(i));
  if (except !== undefined) ids.delete(String(except));
  return [...ids];
}
const ENG_PREV_KEYS = ['branch_id', 'teacher_id', 'teacher_tg', 'teacher_name', 'group_name', 'level', 'stage', 'unit', 'unit_kind', 'topic', 'note', 'updated_at'];
/** Test guruh uchun olindi → dars jadvaliga yozish (orqaga ketmaydi), tarix, xabar */
async function engUse(chatId: number, b: EngBook, u: number, kind: string, gid: string, from: any) {
  const l = await djLesson(gid);
  if (!l || l.branchId !== DJ_BRANCH_ID) return void send(chatId, 'Guruh topilmadi (yopilgan bo‘lishi mumkin).');
  const emp = String(me()?.employee_id || '');
  if (l.teacherId !== emp && !engIsHead()) return void send(chatId, '⛔ Bu guruh sizniki emas.');
  const { data: p } = await admin.from('crm_lesson_progress').select('*').eq('group_id', gid).maybeSingle();
  const onBook = !!p && engSameBook(p.level, b), curUnit = /^\d+$/.test(String(p?.unit || '')) ? Number(p.unit) : 0;
  const ahead = onBook && curUnit > u;
  const who = tn(me()?.full_name || from?.first_name || '');
  const stage = engStage(u, b.units, kind);
  let wrote = false;
  if (!ahead) {
    const same = onBook && curUnit === u;
    const d = { gid, branchId: l.branchId, teacherId: l.teacherId, name: l.name, level: b.title, stage, unit: String(u), unitKind: 'unit', topic: same && p?.topic ? p.topic : `${engLabel(kind, u)} olindi` };
    const w = await djWrite(d, from);
    if (w.error) return void send(chatId, `⚠️ Jadvalga yozilmadi: ${esc(w.error)}`);
    wrote = true;
  }
  const prev = wrote ? (p ? Object.fromEntries(ENG_PREV_KEYS.map(k => [k, p[k] ?? null])) : { none: true }) : null;
  const usId = await engLogUse({ book: b.code, unit: u, kind, group_id: gid, group_name: l.name, teacher_tg: from?.id || null, teacher_id: l.teacherId || emp || null, teacher_name: who, branch_id: l.branchId, wrote, prev });
  if (!wrote) return void send(chatId, `ℹ️ Dars jadvali o‘zgarmadi — <b>${esc(l.name)}</b> allaqachon <b>${esc(b.title)} · Unit ${curUnit}</b> da.`);
  await send(chatId, `✅ Dars jadvaliga yozildi: <b>${esc(l.name)}</b> — <b>${esc(b.title)} · Unit ${u}</b> (${STAGE_UZ[stage]})\nMenejerlar ko‘radi.`, usId ? { reply_markup: { inline_keyboard: [[ib('↩️ Noto‘g‘ri guruh — bekor', `eng:x:${usId}`)]] } } : {});
  // Takror xabar yo'q: shu guruh / kitob / unit / tur 7 kunda bir marta
  const { count } = await admin.from('crm_eng_usage').select('id', { count: 'exact', head: true }).eq('group_id', gid).eq('book', b.code).eq('unit', u).eq('kind', kind).eq('wrote', true).is('undone_at', null).neq('id', usId || 0).gte('created_at', new Date(Date.now() - 7 * DAY).toISOString());
  if (count) return;
  const txt = `✅ <b>${esc(who)}</b> · ${esc(l.name)} (${djDay(l)} ${l.start})\n<b>${esc(b.title)} · Unit ${u} tugadi</b> — ${ENG_K[kind as EngKind].icon} ${esc(engLabel(kind, u))} olindi.\n🗓 Dars jadvaliga avtomatik yozildi.`;
  for (const id of await engMgrIds(from?.id)) await send(id, txt, { reply_markup: { inline_keyboard: [[ib('🇬🇧 Unit testlar (7 kun)', 'eng:rec'), ib('📊 O‘quv jarayoni PDF', 'eng:pdf')]] } }).catch(() => {});
}
async function engUndo(chatId: number, id: number, from: any) {
  const { data: x } = await admin.from('crm_eng_usage').select('*').eq('id', id).maybeSingle();
  if (!x || x.undone_at) return void send(chatId, 'ℹ️ Bu yozuv allaqachon bekor qilingan.');
  if (String(x.teacher_tg) !== String(from?.id) && !engIsHead()) return void send(chatId, '⛔ Faqat o‘zingiz olgan testni bekor qila olasiz.');
  if (Date.now() - new Date(x.created_at).getTime() > ENG_UNDO_TTL) return void send(chatId, '⏰ 24 soatdan o‘tgan — jadvalni «✍️ Jadvalni to‘ldirish» orqali to‘g‘rilang.');
  let note = '';
  if (x.wrote && x.group_id) {
    const { data: cur } = await admin.from('crm_lesson_progress').select('level,unit').eq('group_id', x.group_id).maybeSingle();
    const b = await engBook(x.book);
    // Keyin boshqa o'zgarish bo'lgan bo'lsa — tegmaymiz
    if (!cur || String(cur.unit) !== String(x.unit) || (b && cur.level !== b.title)) note = '\n⚠️ Jadval keyin o‘zgartirilgan — u qo‘lda tekshirilsin.';
    else {
      const prev = x.prev || {};
      if (prev.none) await admin.from('crm_lesson_progress').delete().eq('group_id', x.group_id);
      else await admin.from('crm_lesson_progress').upsert({ group_id: x.group_id, ...Object.fromEntries(ENG_PREV_KEYS.map(k => [k, prev[k] ?? null])), updated_at: prev.updated_at || new Date().toISOString() }, { onConflict: 'group_id' });
      await admin.from('crm_lesson_progress_log').insert({ group_id: x.group_id, level: prev.level ?? null, stage: prev.stage ?? null, unit: prev.unit ?? null, unit_kind: prev.unit_kind ?? null, topic: prev.topic ?? null, by_tg: from?.id || null, by_name: `${tn(me()?.full_name || from?.first_name || '')} (↩️ test yozuvi bekor)` });
    }
  }
  await admin.from('crm_eng_usage').update({ undone_at: new Date().toISOString() }).eq('id', id);
  await send(chatId, `↩️ Bekor qilindi: ${esc(x.group_name || '')} — ${esc(engLabel(x.kind, x.unit))}.${x.wrote && !note ? '\nDars jadvali oldingi holatga qaytdi.' : ''}${note}`);
  if (x.wrote) for (const mid of await engMgrIds(from?.id)) await send(mid, `↩️ <b>${esc(tn(x.teacher_name))}</b> · ${esc(x.group_name || '')}: ${esc(engLabel(x.kind, x.unit))} yozuvi bekor qilindi (noto‘g‘ri guruh).`).catch(() => {});
}
// Menejerlar uchun: so'nggi testlar (dars jadvalidagi tugma)
async function engRecent(chatId: number, days = 7) {
  const [{ data }, books] = await Promise.all([
    admin.from('crm_eng_usage').select('*').in('kind', ENG_TESTS).not('group_id', 'is', null).is('undone_at', null).gte('created_at', new Date(Date.now() - days * DAY).toISOString()).order('created_at', { ascending: false }).limit(60),
    engBooks()
  ]);
  const L = data || [];
  const bt = (c: string) => books.find(b => b.code === c)?.title || c;
  const lines = L.map((x: any) => `• ${engTs(x.created_at)} · ${esc(tn(x.teacher_name))} · ${esc(x.group_name || '')} — <b>${esc(bt(x.book))} · Unit ${x.unit}</b> (${ENG_K[x.kind as EngKind]?.icon || ''} ${esc(engLabel(x.kind, x.unit))})${x.wrote ? '' : ' <i>— jadval o‘zgarmadi</i>'}`);
  await sendLong(chatId, L.length ? `🇬🇧 <b>Unit testlar · ${days} kun</b> (${DJ_BRANCH_NAME})\nUstoz testni guruh uchun olganda dars jadvaliga o‘zi yoziladi.\n\n${lines.join('\n')}` : `🇬🇧 ${days} kunda ingliz tili ustozlari test olmagan.`, { reply_markup: { inline_keyboard: [[ib('📊 O‘quv jarayoni PDF (ingliz tili)', 'eng:pdf')]] } });
}
async function engPdf(chatId: number, tid?: string) {
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'upload_document' }).catch(() => {});
  const { lessons, prog, stamp } = await djLoad(tid ? { empId: tid } : {});
  const L = lessons.filter(l => isEnglishCourse(`${l.course} ${l.name}`));
  if (!L.length) return void send(chatId, 'Ingliz tili guruhi topilmadi.');
  const name = tid ? L[0].teacher : 'English Department';
  let pdf;
  try { pdf = await teacherBoardPdf(L, prog, { stamp, branch: DJ_BRANCH_NAME, title: `${name} — o‘quv jarayoni`, ...(tid ? { teacherId: tid } : {}) }); }
  catch (e) { return void send(chatId, `⚠️ PDF tayyorlanmadi: ${esc((e as Error).message)}`); }
  const pct = pdf.groups ? Math.round(pdf.filled / pdf.groups * 100) : 0;
  await djSendPdf(chatId, pdf.bytes, `English_${safeName(name)}_${ymdNow()}.pdf`, `🇬🇧 <b>${esc(name)} — o‘quv jarayoni</b>\n${pdf.teachers} ustoz · ${pdf.groups} guruh · to‘ldirilgan <b>${pct}%</b>`, []);
}

// ---------- 👑 Rahbar: hub, ustozlar, tarix, xavf ----------
async function engHub(chatId: number) {
  if (!engIsHead()) return engTeacherHome(chatId);
  await typing(chatId);
  const since7 = new Date(Date.now() - 7 * DAY).toISOString();
  const [groups, books, mats, { count: t7 }] = await Promise.all([engGroupsOf(), engBooks(), engMats(),
    admin.from('crm_eng_usage').select('id', { count: 'exact', head: true }).in('kind', ENG_TESTS).not('group_id', 'is', null).is('undone_at', null).gte('created_at', since7)]);
  const prog = await engProg(groups.map(g => g.id));
  const teachers = new Set(groups.map(g => g.teacherId));
  const filled = groups.filter(g => isFilled(prog.get(g.id))).length;
  const cov = engCoverage(books, mats);
  const kb: any[][] = [
    [ib('👩‍🏫 Ustozlar', 'eng:tl'), ib('📊 O‘quv jarayoni PDF', 'eng:pdf')],
    [ib('🕘 So‘nggi harakatlar', 'eng:h'), ib('⚠️ Xavf ostidagilar', 'eng:r')],
    [ib('📚 Kitoblar bazasi', 'eng:b'), ...(engCanUpload() ? [ib('📤 Material yuklash', 'eng:up')] : [])],
    [ib('🇬🇧 Unit testlar (7 kun)', 'eng:rec'), ib('📘 Materiallar', 'eng:t')]
  ];
  if (role() === 'top') kb.push([ib('👑 Rahbarlar', 'eng:hd')]);
  await send(chatId, `🇬🇧 <b>English Department</b> · ${DJ_BRANCH_NAME}\n\n👩‍🏫 Ustozlar: <b>${teachers.size}</b> · 👥 guruhlar: <b>${groups.length}</b>\n✍️ Dars jadvali to‘ldirilgan: <b>${groups.length ? Math.round(filled / groups.length * 100) : 0}%</b> (${filled}/${groups.length})\n📝 7 kunda olingan testlar: <b>${t7 || 0}</b>\n📚 Baza: <b>${cov.have}/${cov.need}</b> (${cov.need ? Math.round(cov.have / cov.need * 100) : 0}%)\n\n<i>Ustoz testni guruh uchun olganda dars jadvaliga o‘zi yoziladi.</i>`, { reply_markup: { inline_keyboard: kb } });
}
function engCoverage(books: EngBook[], mats: any[]) {
  let need = 0, have = 0;
  for (const b of books) {
    const M = mats.filter(x => x.book === b.code);
    for (const sl of engSlots(b.units)) {
      const { need: n, missing } = engSlotParts(M, sl.unit, sl.kind);
      need += n.length; have += n.length - missing.length;
    }
  }
  return { need, have };
}
async function engTeachers(chatId: number) {
  await typing(chatId);
  const groups = await engGroupsOf();
  const prog = await engProg(groups.map(g => g.id));
  const { data: us } = await admin.from('crm_eng_usage').select('teacher_id,created_at').in('kind', ENG_TESTS).is('undone_at', null).order('created_at', { ascending: false }).limit(500);
  const lastTest = new Map<string, string>();
  (us || []).forEach((x: any) => { if (x.teacher_id && !lastTest.has(String(x.teacher_id))) lastTest.set(String(x.teacher_id), x.created_at); });
  const byT = new Map<string, Lesson[]>();
  groups.forEach(g => (byT.get(g.teacherId) || byT.set(g.teacherId, []).get(g.teacherId)!).push(g));
  const T = [...byT.entries()].map(([id, ls]) => {
    const ps = ls.map(l => prog.get(l.id)).filter(Boolean);
    const upd = ps.map((p: any) => p.updated_at).filter(Boolean).sort().pop();
    return { id, name: ls[0].teacher || '—', n: ls.length, filled: ls.filter(l => isFilled(prog.get(l.id))).length, upd, test: lastTest.get(id) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const lines = T.map((t, i) => `<b>${i + 1}. ${esc(t.name)}</b> · ${t.n} guruh · ✍️ ${t.filled}/${t.n}\n   🕘 jadval: ${t.upd ? engTs(t.upd) : '—'} · 📝 oxirgi test: ${t.test ? engTs(t.test) : '—'}`);
  await sendLong(chatId, T.length ? `👩‍🏫 <b>Ingliz tili ustozlari</b> · ${DJ_BRANCH_NAME}\n\n${lines.join('\n')}` : 'Ingliz tili guruhi topilmadi.', { reply_markup: { inline_keyboard: [...pairs(T.slice(0, 30).map(t => ib(`👩‍🏫 ${t.name}`.slice(0, 40), `eng:tc:${t.id}`))), [ib('⬅️ English Department', 'eng:hub')]] } });
}
async function engTeacherCard(chatId: number, tid: string) {
  await typing(chatId);
  const ls = await engGroupsOf(tid);
  if (!ls.length) return void send(chatId, 'Bu ustozning ingliz tili guruhi topilmadi.');
  const [prog, { data: us }] = await Promise.all([engProg(ls.map(l => l.id)), admin.from('crm_eng_usage').select('*').eq('teacher_id', tid).order('created_at', { ascending: false }).limit(6)]);
  const books = await engBooks();
  const bt = (c: string) => books.find(b => b.code === c)?.title || c;
  const lines = ls.map(l => {
    const p = prog.get(l.id);
    return `👥 <b>${esc(l.name)}</b> · ${djDay(l)} ${l.start}–${l.end} · ${esc(l.room)} · ${l.students} o‘q.\n   ${p && isFilled(p) ? `${esc(djSummary(l, p))}${p.updated_at ? ` <i>(${engTs(p.updated_at)})</i>` : ''}` : '<i>jadval to‘ldirilmagan</i>'}`;
  });
  const ul = (us || []).map((x: any) => `• ${engTs(x.created_at)} · ${x.group_name ? esc(x.group_name) + ' — ' : ''}${esc(bt(x.book))} · ${esc(engLabel(x.kind, x.unit))}${x.undone_at ? ' (↩️ bekor)' : ''}`);
  await sendLong(chatId, `👩‍🏫 <b>${esc(ls[0].teacher)}</b> · ${ls.length} guruh (${DJ_BRANCH_NAME}, ingliz tili)\n\n${lines.join('\n')}${ul.length ? `\n\n📥 <b>Oxirgi olgan materiallari:</b>\n${ul.join('\n')}` : '\n\n📥 Hali material olmagan.'}`, {
    reply_markup: { inline_keyboard: [[ib('🕘 Tarix', `eng:th:${tid}`), ib('📄 PDF', `eng:tp:${tid}`)], [ib('📈 O‘quvchilar (Edutizim)', `eng:ts:${tid}`)], [ib('⬅️ Ustozlar', 'eng:tl')]] }
  });
}
// "Qachon qanday dars qo'ygan": dars jadvali tarixi + olingan materiallar (vaqt bo'yicha)
async function engHistory(chatId: number, tid?: string) {
  await typing(chatId);
  const groups = await engGroupsOf(tid || null);
  const gname = new Map(groups.map(g => [g.id, g.name]));
  const ids = groups.map(g => g.id);
  const since = new Date(Date.now() - 30 * DAY).toISOString();
  let uq = admin.from('crm_eng_usage').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(60);
  if (tid) uq = uq.eq('teacher_id', tid);
  const [logs, { data: us }, books] = await Promise.all([
    ids.length ? admin.from('crm_lesson_progress_log').select('*').in('group_id', ids.slice(0, 200)).gte('created_at', since).order('created_at', { ascending: false }).limit(60).then(r => r.data || []) : Promise.resolve([] as any[]),
    uq, engBooks()
  ]);
  const bt = (c: string) => books.find(b => b.code === c)?.title || c;
  const ev = [
    ...logs.map((x: any) => ({ at: x.created_at, t: `✍️ ${esc(gname.get(String(x.group_id)) || x.group_id)} — ${esc([x.level, unitLabel(x.unit, x.unit_kind || 'unit'), x.stage ? STAGE_UZ[x.stage] || '' : '', x.topic ? `«${x.topic}»` : ''].filter(Boolean).join(' · ') || '—')}${!tid && x.by_name ? ` · <i>${esc(tn(x.by_name))}</i>` : ''}` })),
    ...(us || []).map((x: any) => ({ at: x.created_at, t: `📥 ${x.group_name ? esc(x.group_name) + ' — ' : ''}${esc(bt(x.book))} · ${esc(engLabel(x.kind, x.unit))}${!tid ? ` · <i>${esc(tn(x.teacher_name))}</i>` : ''}${x.undone_at ? ' (↩️ bekor)' : ''}` }))
  ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 60);
  const title = tid ? `${groups[0]?.teacher || 'Ustoz'} — tarix` : 'So‘nggi harakatlar';
  await sendLong(chatId, ev.length ? `🕘 <b>${esc(title)}</b> · 30 kun\n✍️ — dars jadvali (daraja · unit · bosqich · mavzu), 📥 — olingan material\n\n${ev.map(e => `${engTs(e.at)} ${e.t}`).join('\n')}` : `🕘 ${esc(title)}: 30 kunda harakat yo‘q.`, { reply_markup: { inline_keyboard: [[ib('⬅️ Orqaga', tid ? `eng:tc:${tid}` : 'eng:hub')]] } });
}
async function engTeacherStats(chatId: number, tid: string) {
  await send(chatId, '⏳ Edutizim’dan o‘qilmoqda (10–30 soniya)…');
  const r = await teacherReport('m', tid);
  if (!r.ok) return void send(chatId, `⚠️ ${esc(r.error)}`);
  const t = (r.teachers || []).find((x: any) => String(x.teacherId) === tid);
  if (!t) return void send(chatId, 'Bu oy ma’lumot topilmadi.');
  await send(chatId, `📈 <b>${esc(t.name)}</b> · ${esc(r.label)}\n<i>Edutizim, ustozning barcha guruhlari</i>\n\n🗓 Oy boshida: <b>${t.start}</b> → hozir: <b>${t.now}</b>\n➕ Kelgan: ${t.joined.length} · ➖ ketgan: ${t.left.length}${t.graduated?.length ? ` · 🎓 bitirgan: ${t.graduated.length}` : ''}\n🎯 Sinov darsidan o‘tish: ${convTxt(t)}`, { reply_markup: { inline_keyboard: [[ib('⬅️ Ustoz', `eng:tc:${tid}`)]] } });
}
async function engRisk(chatId: number) {
  await typing(chatId);
  const groups = await engGroupsOf();
  const ids = new Set(groups.map(g => g.id));
  const r = await riskData(DJ_BRANCH_ID);
  if (!r.ok) return void send(chatId, `⚠️ Edutizim: ${esc(r.error)}`);
  const rows = r.rows.filter((x: any) => ids.has(String(x.groupId)));
  // Telefon raqamlari ko'rsatilmaydi — qo'ng'iroqni servis menejerlar qiladi
  const lines = rows.map((x: any, i: number) => `${i + 1}. ${x.streak >= 3 ? '🔴' : '🟠'} <b>${esc(x.name)}</b> — ${x.streak} dars ketma-ket${x.unreasonable ? ` (sababsiz ${x.unreasonable})` : ''}\n   ${esc(x.group)} · ${esc(firstName(x.teacher))}`);
  await sendLong(chatId, rows.length ? `⚠️ <b>Xavf ostida</b> — ingliz tili guruhlari (${DJ_BRANCH_NAME}): <b>${rows.length}</b>\nKetma-ket 2+ dars qoldirganlar. Qo‘ng‘iroqni servis menejerlar qiladi.\n\n${lines.join('\n')}` : '✅ Ingliz tili guruhlarida ketma-ket dars qoldirayotgan o‘quvchi yo‘q.', { reply_markup: { inline_keyboard: [[ib('⬅️ English Department', 'eng:hub')]] } });
}

// ---------- 📚 Baza va 📤 yuklash ----------
async function engBase(chatId: number) {
  const [books, mats] = await Promise.all([engBooks(), engMats()]);
  const blk = books.map(b => {
    const M = mats.filter(x => x.book === b.code), S = engSlots(b.units);
    const c = (k: string, part?: string) => { const ss = S.filter(x => x.kind === k); return `${ss.filter(x => part ? M.some(m => m.unit === x.unit && m.kind === k && m.part === part) : engSlotParts(M, x.unit, k).here.length).length}/${ss.length}`; };
    return `📘 <b>${esc(b.title)}</b> · ${b.units} unit · ${M.length} fayl\n   📝 Unit test ${c('unit_test')} · 🏆 Achievement ${c('achievement', 'pdf')} (🎧 ${c('achievement', 'audio')})\n   📊 Midterm ${c('midterm', 'pdf')} (🎧 ${c('midterm', 'audio')}) · 🎓 Interim ${c('interim', 'pdf')} (🎧 ${c('interim', 'audio')})\n   🎬 Video ${c('video')} · 📄 Worksheet ${c('worksheet')}`;
  });
  const kb: any[][] = engCanUpload() ? books.map(b => [ib(`📤 ${b.title}`, `eng:ub:${b.code}`), ib(`✏️ Unit soni (${b.units})`, `eng:bn:${b.code}`)]) : pairs(books.map(b => ib(`📘 ${b.title}`, `eng:bk:${b.code}`)));
  kb.push([ib('⬅️ English Department', 'eng:hub')]);
  await sendLong(chatId, `📚 <b>Kitoblar bazasi</b>\nTest tartibi: har unitda unit test (PDF) · har 2 unitda achievement · har 5 unitda midterm · oxirida interim (PDF + 🎧 audio). Har unitda video dars va video worksheet.\n\n${blk.join('\n\n')}`, { reply_markup: { inline_keyboard: kb } });
}
async function engUpBooks(chatId: number) {
  const books = await engBooks();
  await send(chatId, '📤 <b>Material yuklash</b> — qaysi kitob?', { reply_markup: { inline_keyboard: [...pairs(books.map(b => ib(`📘 ${b.title}`, `eng:ub:${b.code}`))), [ib('⬅️ English Department', 'eng:hub')]] } });
}
async function engUpUnits(chatId: number, code: string) {
  const b = await engBook(code);
  if (!b) return void send(chatId, 'Kitob topilmadi.');
  const M = await engMats(code);
  const st = (u: number) => { const ks = engSlots(b.units).filter(x => x.unit === u); const d = ks.filter(x => engSlotParts(M, u, x.kind).done).length; return d === ks.length ? '✅' : d || M.some(x => x.unit === u) ? '🟡' : '⚪'; };
  const rows: any[][] = [];
  for (let u = 1; u <= b.units; u += 4) rows.push(Array.from({ length: Math.min(4, b.units - u + 1) }, (_, i) => u + i).map(n => ib(`${st(n)} Unit ${n}`, `eng:uu:${code}:${n}`)));
  rows.push([ib('➡️ Birinchi bo‘sh joydan boshlash', `eng:un:${code}`)], [ib('⬅️ Kitoblar', 'eng:up')]);
  await send(chatId, `📤 <b>${esc(b.title)}</b> — unitni tanlang\n✅ to‘liq · 🟡 qisman · ⚪ bo‘sh`, { reply_markup: { inline_keyboard: rows } });
}
async function engUpUnit(chatId: number, code: string, u: number) {
  const b = await engBook(code);
  if (!b || !(u >= 1 && u <= b.units)) return void send(chatId, 'Unit topilmadi.');
  await setSession(chatId, null);
  const M = await engMats(code, u);
  const kinds = engUnitKinds(b, M, u);
  const kb: any[][] = kinds.map(k => [ib(`${ENG_K[k].icon} ${engLabel(k, u).replace(`Unit ${u} · `, '')} — ${engSlotParts(M, u, k).done ? '✅' : engSlotParts(M, u, k).here.length ? '🟡' : '➖'}`.slice(0, 60), `eng:us:${code}:${u}:${engKc(k)}`)]);
  kb.push([ib('➕ Boshqa tur (midterm, interim…)', `eng:uo:${code}:${u}`)]);
  const nav: any[] = [];
  if (u > 1) nav.push(ib(`⬅️ Unit ${u - 1}`, `eng:uu:${code}:${u - 1}`));
  if (u < b.units) nav.push(ib(`Unit ${u + 1} ➡️`, `eng:uu:${code}:${u + 1}`));
  if (nav.length) kb.push(nav);
  kb.push([ib(`📘 ${b.title} unitlari`, `eng:ub:${code}`)]);
  await send(chatId, `📤 <b>${esc(b.title)} · Unit ${u}</b>\n\n${kinds.map(k => `${ENG_K[k].icon} ${esc(engLabel(k, u))} — ${engPartsTxt(M, u, k)}`).join('\n')}\n\nQaysi joyga yuklaysiz?`, { reply_markup: { inline_keyboard: kb } });
}
async function engUpSlot(chatId: number, code: string, u: number, kind: EngKind) {
  const b = await engBook(code);
  if (!b || !(u >= 1 && u <= b.units) || !ENG_K[kind]) return void send(chatId, 'Joy topilmadi.');
  const M = (await engMats(code, u)).filter(x => x.kind === kind);
  await setSession(chatId, 'eng_up', { book: code, unit: u, kind, at: Date.now() });
  const need = ENG_K[kind].parts.map(p => ENG_PART[p]).join(' + ') || 'istalgan fayl';
  const files = M.map((x: any) => `• #${x.id} ${ENG_PART[x.part] || x.part}${x.file_name ? ` · ${esc(x.file_name)}` : x.url ? ` · ${esc(x.url.slice(0, 50))}` : ''}${x.file_size ? ` · ${mb(Number(x.file_size))}` : ''}`);
  const kb: any[][] = M.slice(0, 8).map((x: any) => [ib(`📥 #${x.id}`, `eng:uv:${x.id}`), ib(`🗑 #${x.id}`, `eng:ud:${x.id}`)]);
  kb.push([ib('➡️ Keyingi bo‘sh joy', 'eng:un'), ib(`📋 Unit ${u}`, `eng:uu:${code}:${u}`)], [ib('✅ Tugatdim', 'eng:ue')]);
  await send(chatId, `📤 <b>${esc(b.title)} · ${esc(engLabel(kind, u))}</b>\nKerak: ${need}\n${files.length ? `\nYuklangan:\n${files.join('\n')}\n` : ''}\n📎 Faylni shu yerga yuboring — bir nechta bo‘lishi mumkin (PDF, mp3, mp4). Kanaldan forward ham bo‘ladi. Video uchun YouTube havolasini ham yozsa bo‘ladi.`, { reply_markup: { inline_keyboard: kb } });
}
// Keyingi to'ldirilmagan joy (shu kitob, joriy joydan keyin; oxirida — boshidan)
function engNextSlot(b: EngBook, M: any[], from?: { unit: number; kind: string }) {
  const S = engSlots(b.units);
  const i0 = from ? S.findIndex(x => x.unit === from.unit && x.kind === from.kind) : -1;
  const order = [...S.slice(i0 + 1), ...S.slice(0, i0 + 1)];
  return order.find(x => !engSlotParts(M, x.unit, x.kind).done) || null;
}
async function engUpNext(chatId: number, s: any, code?: string) {
  const d = s?.step === 'eng_up' ? s.data : null;
  const b = await engBook(code || d?.book);
  if (!b) return engUpBooks(chatId);
  const nx = engNextSlot(b, await engMats(b.code), code ? undefined : d ? { unit: d.unit, kind: d.kind } : undefined);
  if (!nx) { await setSession(chatId, null); return void send(chatId, `🎉 <b>${esc(b.title)}</b> — barcha joylar to‘ldirilgan!`, { reply_markup: { inline_keyboard: [[ib('📚 Kitoblar bazasi', 'eng:b'), ib('📤 Boshqa kitob', 'eng:up')]] } }); }
  return engUpSlot(chatId, b.code, nx.unit, nx.kind);
}
/** eng_up sessiyasida kelgan fayl/havolani saqlash */
async function engUpSave(chatId: number, s: any, m: any): Promise<boolean> {
  const d = s.data || {};
  if (!engCanUpload()) return false;
  if (!d.at || Date.now() - Number(d.at) > ENG_UP_TTL) { await setSession(chatId, null); await send(chatId, '⏰ Yuklash oynasi yopilgan — joyni qaytadan tanlang.', { reply_markup: { inline_keyboard: [[ib('📤 Material yuklash', 'eng:up')]] } }); return true; }
  const x = engPart(m);
  if (!x) { await send(chatId, '📎 Fayl yuboring (PDF, audio, video) yoki havola yozing. Rasm bo‘lsa — “Fayl” qilib yuboring.'); return true; }
  const b = await engBook(d.book);
  if (!b) return false;
  const u = m.from || als.getStore()?.from;
  const { data: row, error } = await admin.from('crm_eng_materials').insert({
    book: b.code, unit: Number(d.unit), kind: d.kind, part: x.part, tg_type: x.tg_type, file_id: x.file_id, file_unique_id: x.file_unique_id || null,
    file_name: x.file_name || null, mime: x.mime || null, file_size: x.file_size || null, url: x.url || null, title: x.title || (m.caption ? String(m.caption).slice(0, 120) : null),
    uploaded_by: u?.id || null, uploaded_name: tn(me()?.full_name || u?.first_name || '')
  }).select('id').single();
  if (error) {
    if (String(error.code) === '23505') { await send(chatId, 'ℹ️ Bu fayl shu joyda allaqachon bor.'); return true; }
    await send(chatId, `⚠️ Saqlanmadi: ${esc(error.message)}`); return true;
  }
  const M = await engMats(b.code, Number(d.unit));
  const sp = engSlotParts(M, Number(d.unit), d.kind);
  const warn = ENG_K[d.kind as EngKind]?.parts.length && !ENG_K[d.kind as EngKind].parts.includes(x.part) && !(x.part === 'link' && d.kind === 'video') ? `\n⚠️ Bu joyga odatda ${ENG_K[d.kind as EngKind].parts.map(p => ENG_PART[p]).join(' + ')} yuklanadi.` : '';
  await send(chatId, `✅ Saqlandi #${row?.id}: <b>${esc(b.title)} · ${esc(engLabel(d.kind, Number(d.unit)))}</b> — ${ENG_PART[x.part]}${warn}\n${sp.done ? '🟢 Bu joy to‘liq.' : sp.missing.length ? `Yana kerak: ${sp.missing.map(p => ENG_PART[p]).join(', ')}` : ''}`, {
    reply_markup: { inline_keyboard: [[ib('➡️ Keyingi bo‘sh joy', 'eng:un'), ib(`📋 Unit ${d.unit}`, `eng:uu:${b.code}:${d.unit}`)], [ib('✅ Tugatdim', 'eng:ue')]] }
  });
  return true;
}
async function engStep(chatId: number, s: any, m: any, text: string): Promise<boolean> {
  if (s.step === 'eng_up') return engUpSave(chatId, s, m);
  if (s.step === 'eng_bn') {
    if (!engCanUpload()) return false;
    const n = Number(String(text || '').replace(/\D/g, ''));
    if (!(n >= 1 && n <= 60)) { await send(chatId, 'Unit sonini raqam bilan yozing (1–60).'); return true; }
    const b = await engBook(String(s.data?.book || ''));
    if (!b) return false;
    await admin.from('crm_eng_books').update({ units: n, updated_at: new Date().toISOString() }).eq('code', b.code);
    await setSession(chatId, null);
    const extra = (await engMats(b.code)).filter(x => x.unit > n).length;
    await send(chatId, `✅ <b>${esc(b.title)}</b> — ${n} unit.${extra ? `\n⚠️ Unit ${n} dan keyingi ${extra} ta material endi ko‘rinmaydi (o‘chirilmadi).` : ''}`);
    return engBase(chatId).then(() => true);
  }
  return false;
}
// 👑 Rahbarlar (top): Globus ingliz tili ustozlaridan tayinlash
async function engHeadsView(chatId: number) {
  const heads = await engHeads();
  const groups = await engGroupsOf();
  const emps = [...new Set(groups.map(g => g.teacherId).filter(Boolean))];
  const [{ data: cand }, { data: cur }] = await Promise.all([
    emps.length ? admin.from('crm_edu_bot_users').select('tg_id,full_name,employee_id').eq('role', 'teacher').in('employee_id', emps) : Promise.resolve({ data: [] as any[] }),
    heads.length ? admin.from('crm_edu_bot_users').select('tg_id,full_name').in('tg_id', heads.map(Number)) : Promise.resolve({ data: [] as any[] })
  ]);
  const nm = (id: string) => tn((cur || []).find((u: any) => String(u.tg_id) === id)?.full_name || (cand || []).find((u: any) => String(u.tg_id) === id)?.full_name || id);
  const kb: any[][] = [
    ...heads.map(id => [ib(`❌ ${nm(id)}`.slice(0, 50), `eng:hr:${id}`)]),
    ...(cand || []).filter((u: any) => !heads.includes(String(u.tg_id))).slice(0, 20).map((u: any) => [ib(`➕ ${tn(u.full_name)}`.slice(0, 50), `eng:ha:${u.tg_id}`)]),
    [ib('⬅️ English Department', 'eng:hub')]
  ];
  await send(chatId, `👑 <b>English Department rahbarlari</b>\n${heads.length ? heads.map(id => `• ${esc(nm(id))}`).join('\n') : '<i>Hali tayinlanmagan.</i>'}\n\nRahbar: hamma ingliz tili ustozlarini kuzatadi (jadval, tarix, olingan testlar, xavf ostidagilar), materiallarni yuklaydi, unit test xabarlarini oladi. Pul summalari ko‘rinmaydi.\n\n➕ — tayinlash (Globus ingliz tili ustozlari, botda borlar), ❌ — olib tashlash.`, { reply_markup: { inline_keyboard: kb } });
}
async function engHeadSet(chatId: number, tgId: string, on: boolean) {
  if (!/^-?\d{4,15}$/.test(tgId)) return;
  const cur = await engHeads();
  const next = on ? [...new Set([...cur, tgId])] : cur.filter(x => x !== tgId);
  await admin.from('crm_settings').upsert({ key: 'engHeads', value: next.map(Number) });
  cache.delete('engHeads');
  const { data: u } = await admin.from('crm_edu_bot_users').select('*').eq('tg_id', Number(tgId)).maybeSingle();
  if (u) {
    const r = (u.role === 'director' ? 'senior' : u.role) as Role;
    const { mnu } = await menuOf(r, u.role === 'director' ? { ...u, director: true } : u, Number(tgId));
    await send(Number(tgId), on ? `🇬🇧 Siz <b>English Department</b> rahbari etib tayinlandingiz.\nPastdagi “${B_ENG}” tugmasi orqali ingliz tili ustozlarini kuzatasiz va kitoblar bazasini (test, audio, video) yuklaysiz.` : '🇬🇧 English Department rahbarligi olib tashlandi.', { reply_markup: mnu }).catch(() => {});
  }
  return engHeadsView(chatId);
}
async function engCallback(chatId: number, data: string, s: any, q: any) {
  const p = data.split(':'), a = p[1], from = q.from;
  const head = engIsHead(), up = engCanUpload(), mgr = DJ_MGR.includes(role());
  switch (a) {
    case 'hub': await setSession(chatId, null); return engHome(chatId);
    case 't': await setSession(chatId, null); return engTeacherHome(chatId);
    case 'bk': return engBookView(chatId, p[2]);
    case 'u': return engUnitView(chatId, p[2], Number(p[3]));
    case 'g': return engGet(chatId, p[2], Number(p[3]), p[4], from);
    case 's': return engSend(chatId, p[2], Number(p[3]), p[4], p.slice(5).join(':'), from);
    case 'x': return engUndo(chatId, Number(p[2]), from);
    case 'rec': if (!head && !mgr) return void engDeny(chatId); return engRecent(chatId);
    case 'pdf': if (!head && !mgr) return void engDeny(chatId); return engPdf(chatId);
  }
  if (['tl', 'tc', 'th', 'tp', 'ts', 'h', 'r', 'b'].includes(a)) {
    if (!head) return void engDeny(chatId);
    if (a === 'tl') return engTeachers(chatId);
    if (a === 'tc') return engTeacherCard(chatId, p[2]);
    if (a === 'th') return engHistory(chatId, p[2]);
    if (a === 'tp') return engPdf(chatId, p[2]);
    if (a === 'ts') return engTeacherStats(chatId, p[2]);
    if (a === 'h') return engHistory(chatId);
    if (a === 'r') return engRisk(chatId);
    return engBase(chatId);
  }
  if (['up', 'ub', 'uu', 'uo', 'us', 'un', 'uv', 'ud', 'ur', 'ue', 'bn'].includes(a)) {
    if (!up) return void send(chatId, '⛔ Material yuklash — English Department rahbari yoki top menejer.');
    if (a === 'up') { await setSession(chatId, null); return engUpBooks(chatId); }
    if (a === 'ub') return engUpUnits(chatId, p[2]);
    if (a === 'uu') return engUpUnit(chatId, p[2], Number(p[3]));
    if (a === 'uo') return void send(chatId, `➕ <b>Unit ${Number(p[3])}</b> — qaysi turdagi material?`, { reply_markup: { inline_keyboard: pairs((Object.keys(ENG_K) as EngKind[]).map(k => ib(`${ENG_K[k].icon} ${ENG_K[k].name}`, `eng:us:${p[2]}:${Number(p[3])}:${engKc(k)}`))) } });
    if (a === 'us') { const k = ENG_KC[p[4]]; if (!k) return; return engUpSlot(chatId, p[2], Number(p[3]), k); }
    if (a === 'un') return engUpNext(chatId, s, p[2]);
    if (a === 'ue') { await setSession(chatId, null); return void send(chatId, '✅ Yuklash tugadi.', { reply_markup: { inline_keyboard: [[ib('📚 Kitoblar bazasi', 'eng:b'), ib('🇬🇧 English Department', 'eng:hub')]] } }); }
    if (a === 'bn') { const b = await engBook(p[2]); if (!b) return; await setSession(chatId, 'eng_bn', { book: b.code }); return void send(chatId, `✏️ <b>${esc(b.title)}</b> — nechta unit? (hozir ${b.units})\nRaqam yozing:`, { reply_markup: CANCEL_KB }); }
    const { data: x } = await admin.from('crm_eng_materials').select('*').eq('id', Number(p[2])).maybeSingle();
    if (!x) return void send(chatId, 'Material topilmadi.');
    if (a === 'uv') return void engSendFile(chatId, x, `#${x.id} · ${esc(engLabel(x.kind, x.unit))} · ${ENG_PART[x.part] || x.part}`);
    if (a === 'ud') {
      await admin.from('crm_eng_materials').update({ deleted_at: new Date().toISOString() }).eq('id', x.id);
      return void send(chatId, `🗑 #${x.id} o‘chirildi (${esc(engLabel(x.kind, x.unit))}).`, { reply_markup: { inline_keyboard: [[ib('♻️ Qaytarish', `eng:ur:${x.id}`), ib(`📋 Unit ${x.unit}`, `eng:uu:${x.book}:${x.unit}`)]] } });
    }
    if (a === 'ur') {
      const { error } = await admin.from('crm_eng_materials').update({ deleted_at: null }).eq('id', x.id);
      return void send(chatId, error ? `⚠️ Qaytarilmadi: ${esc(error.message)}` : `♻️ #${x.id} qaytarildi.`);
    }
  }
  if (['hd', 'ha', 'hr'].includes(a)) {
    if (role() !== 'top') return void send(chatId, '⛔ Faqat top menejer.');
    if (a === 'hd') return engHeadsView(chatId);
    return engHeadSet(chatId, p[2], a === 'ha');
  }
}

// 🧪 Sinov (cron engTest): dry rejim — xabar va fayl yuborilmaydi; vaqtinchalik test kitob/guruh oxirida o'chiriladi
async function engSelfTest() {
  const T = 'zz_test', TT = -770001234, EMP = 'TESTENG';
  const cnt = (n: number) => { const S = engSlots(n); const c = (k: string) => S.filter(x => x.kind === k).length; return [c('unit_test'), c('achievement'), c('midterm'), c('interim')].join('/'); };
  const pure = {
    s14: cnt(14), s10: cnt(10), s8: cnt(8),
    stage: [engStage(1, 14, 'unit_test'), engStage(6, 14, 'unit_test'), engStage(12, 14, 'unit_test'), engStage(3, 10, 'interim')],
    part: [{ document: { file_id: 'a', mime_type: 'application/pdf', file_name: 'x.pdf' } }, { audio: { file_id: 'b' } }, { voice: { file_id: 'c' } }, { video: { file_id: 'd' } }, { document: { file_id: 'e', mime_type: 'audio/mpeg', file_name: 't.mp3' } }, { text: 'https://youtu.be/x1' }, { text: 'salom' }].map(m => engPart(m)?.part ?? null),
    book: ['Pre intermediate', 'Level 1 kids', 'Kids · Beginner', 'Upper-Intermediate', 'Intermediate', 'Elementary', 'IELTS'].map(engBookOf),
    labels: [engLabel('achievement', 6), engLabel('midterm', 10), engLabel('unit_test', 3), engLabel('interim', 8)]
  };
  const clean = async (gid?: string) => {
    await admin.from('crm_eng_usage').delete().eq('book', T);
    await admin.from('crm_eng_materials').delete().eq('book', T);
    const { data: mg } = await admin.from('crm_manual_groups').select('id').eq('teacher_id', EMP);
    const gids = [...new Set([...(mg || []).map((x: any) => `m${x.id}`), ...(gid ? [gid] : [])])];
    if (gids.length) { await admin.from('crm_lesson_progress_log').delete().in('group_id', gids); await admin.from('crm_lesson_progress').delete().in('group_id', gids); }
    await admin.from('crm_manual_groups').delete().eq('teacher_id', EMP);
    await admin.from('crm_eng_books').delete().eq('code', T);
    await admin.from('crm_edu_bot_sessions').delete().eq('chat_id', TT);
  };
  await clean();
  const out: any = { ok: false, pure };
  let gid = '';
  try {
    const { error: eb } = await admin.from('crm_eng_books').insert({ code: T, title: 'TEST book', units: 10, sort: 99, active: false });
    if (eb) throw new Error('book: ' + eb.message);
    const mk = (unit: number, kind: string, part: string, uid: string, extra: any = {}) => ({ book: T, unit, kind, part, tg_type: part === 'link' ? 'link' : part === 'audio' ? 'audio' : 'document', file_id: part === 'link' ? null : 'TEST', file_unique_id: part === 'link' ? null : uid, url: part === 'link' ? 'https://example.com/v' : null, uploaded_name: 'engTest', ...extra });
    const { error: em } = await admin.from('crm_eng_materials').insert([mk(1, 'unit_test', 'pdf', 'T1'), mk(2, 'unit_test', 'pdf', 'T2'), mk(3, 'unit_test', 'pdf', 'T3'), mk(2, 'achievement', 'pdf', 'A2'), mk(2, 'achievement', 'audio', 'A2a'), mk(1, 'video', 'link', '')]);
    if (em) throw new Error('mats: ' + em.message);
    const { data: g, error: eg } = await admin.from('crm_manual_groups').insert({ branch_id: DJ_BRANCH_ID, teacher_id: EMP, teacher_tg: TT, teacher_name: 'TEST eng ustoz', name: 'TEST eng guruh (sinov)', course: 'English', days: [2, 4, 6], start_hour: '14:00', end_hour: '16:00', room: 'Test', students: 5 }).select('id').single();
    if (eg || !g) throw new Error('group: ' + eg?.message);
    gid = `m${g.id}`;
    const ctxT: Ctx = { role: 'teacher', user: { tg_id: TT, full_name: 'TEST eng ustoz', employee_id: EMP }, menu: MENU_TEACHER, from: { id: TT }, eng: 'teacher' };
    const fromT = { id: TT, first_name: 'Test' };
    const run = async (fn: () => Promise<any>) => { const dry: any[] = []; await als.run({ ...ctxT, dry }, fn); return dry; };
    const prog = async () => { const { data } = await admin.from('crm_lesson_progress').select('level,unit,stage,topic,unit_kind').eq('group_id', gid).maybeSingle(); return data; };
    const lastUse = async () => { const { data } = await admin.from('crm_eng_usage').select('id,wrote,undone_at').eq('book', T).order('id', { ascending: false }).limit(1).maybeSingle(); return data; };
    const sum0 = (d: any[]) => ({ files: d.filter(x => x.file).length, toTeacher: d.filter(x => !x.file && x.to === String(TT)).length, toMgr: d.filter(x => !x.file && x.to !== String(TT)).length, undoBtn: d.some(x => /eng:x:/.test(x.kb)) });
    const d1 = await run(() => engSend(TT, T, 1, 't', gid, fromT));
    out.s1 = { ...sum0(d1), prog: await prog(), use: await lastUse() };
    const d2 = await run(() => engSend(TT, T, 3, 't', gid, fromT));
    out.s3 = { ...sum0(d2), prog: await prog() };
    const u3 = await lastUse();
    const d3 = await run(() => engSend(TT, T, 2, 'a', gid, fromT));
    out.back = { ...sum0(d3), prog: await prog(), wrote: (await lastUse())?.wrote, msg: (d3.find(x => !x.file && x.to === String(TT))?.text || '').slice(0, 60) };
    const d4 = await run(() => engSend(TT, T, 3, 't', gid, fromT));
    const u4 = await lastUse();
    out.dup = { ...sum0(d4), wrote: u4?.wrote };
    await run(() => engUndo(TT, Number(u4?.id), fromT));
    out.undo4 = await prog();
    await run(() => engUndo(TT, Number(u3?.id), fromT));
    out.undo3 = await prog();
    const dv = await run(() => engSend(TT, T, 1, 'v', '-', fromT));
    out.video = { ...sum0(dv), use: await lastUse() };
    // Yuklash (rahbar sifatida)
    const ctxH: Ctx = { ...ctxT, eng: 'head' };
    const up = async (m: any) => { const dry: any[] = []; await als.run({ ...ctxH, dry }, () => engUpSave(TT, { step: 'eng_up', data: { book: T, unit: 4, kind: 'unit_test', at: Date.now() } }, { from: fromT, ...m })); return dry.map(x => x.text.slice(0, 40)); };
    const pdfMsg = { document: { file_id: 'TESTUP', file_unique_id: 'TU4', mime_type: 'application/pdf', file_name: 'u4.pdf' } };
    out.upload = { first: await up(pdfMsg), again: await up(pdfMsg), n: (await engMats(T, 4)).length };
    const bk = (await engBook(T))!;
    out.next = engNextSlot(bk, await engMats(T), { unit: 1, kind: 'video' });
    out.ok = out.pure.s14 === '14/7/2/1' && out.pure.s10 === '10/5/1/1' && out.pure.s8 === '8/4/1/1' &&
      out.s1.prog?.unit === '1' && out.s1.prog?.level === 'TEST book' && out.s1.prog?.stage === 'start' && out.s1.files === 1 &&
      out.s3.prog?.unit === '3' && out.back.prog?.unit === '3' && out.back.wrote === false && out.back.files === 2 &&
      out.dup.toMgr === 0 && out.undo4?.unit === '3' && out.undo3?.unit === '1' && out.video.files === 1 && out.video.use?.wrote === false &&
      out.upload.n === 1 && out.next?.unit === 1 && out.next?.kind === 'worksheet';
  } catch (e) {
    out.error = String((e as Error)?.message || e);
  } finally {
    await clean(gid || undefined);
    const [{ count: lb }, { count: lm }, { count: lu }, { count: lg }] = await Promise.all([
      admin.from('crm_eng_books').select('code', { count: 'exact', head: true }).eq('code', T),
      admin.from('crm_eng_materials').select('id', { count: 'exact', head: true }).eq('book', T),
      admin.from('crm_eng_usage').select('id', { count: 'exact', head: true }).eq('book', T),
      admin.from('crm_manual_groups').select('id', { count: 'exact', head: true }).eq('teacher_id', EMP)
    ]);
    out.left = { books: lb, mats: lm, usage: lu, groups: lg };
  }
  return out;
}

// ================= 📝 Google Forma'larni botda to'ldirish =================
// 🧑‍💼 Yangi xodim so'rovi — "Jamoaga yangi qabul qilingan xodim ma'lumotlari"
// 🚪 Sinovdan o'tmagan / ketgan xodim — "Ishdan ketgan xodimni baholash"
// Savollar tartibi va entry raqamlari formalardan olingan. Bot birma-bir so'raydi, oxirida formaga (formResponse)
// yuboradi, nusxasini crm_edu_hire_requests ga yozadi va top menejerlarga xabar beradi.
type FQ = { k: string; entry: string; q: string; hint?: string; req: boolean; opts?: string[]; kind?: 'text' | 'phone' | 'date' | 'bdate' | 'long' | 'multi'; other?: boolean; me?: boolean; when?: (d: any) => boolean };
type FormDef = { key: string; title: string; url: string; qs: FQ[]; pages: (d: any) => string };
const HIRE_HQ = "Head office(markaz) HR bo'limi", HIRE_BR = "Filialning o'zi";
const LV_CO = 'Kompaniya tashabbusi bilan', LV_EMP = 'Xodim tashabbusi bilan';
const BRANCH_OPTS = ['Registan Qarshi Globus', 'Registan Qarshi Imperial', 'Registan Koson'];
const POS_OPTS = ['Ingliz tili ustozi', 'Matematika ustozi', 'Rus tili ustozi', 'Kids ustozi', 'Servis menejer', 'Sotuv menejeri'];
const GFORMS: Record<string, FormDef> = {
  hire: {
    key: 'hire', title: '🧑‍💼 Yangi xodim', url: 'https://docs.google.com/forms/d/e/1FAIpQLSeBygD2jbg-lZIlmRXiI84WcmFxDBWEzU1j560ZWEJo8JeRuA',
    // bo'limlar: 0 — asosiy, 1 — "Filial o'zi topgan nomzod", 2 — "Xodim ma'lumotlari"
    pages: d => (d.by === HIRE_BR ? '0,1,2' : '0,2'),
    qs: [
      { k: 'name', entry: '1265361239', q: '👤 Yangi ishga olingan xodim ism-sharifi:', hint: 'Namuna: Botir Toirov', req: true },
      { k: 'branch', entry: '1193832867', q: '🏢 Filial:', hint: 'Tugmadan tanlang yoki yozing', req: true, opts: BRANCH_OPTS, other: true },
      { k: 'position', entry: '987738017', q: '💼 Lavozimi:', hint: 'Namuna: Ingliz tili ustozi', req: true, opts: POS_OPTS, other: true },
      { k: 'phone', entry: '1002442996', q: '📱 Telefon raqami:', hint: 'Namuna: 931234567', req: true, kind: 'phone' },
      { k: 'start', entry: '414885908', q: '📅 Ish boshlagan sanasi (kompaniyaga kelgan birinchi kun):', hint: 'Namuna: 06.12.2026 yoki “Bugun”', req: true, kind: 'date', opts: ['Bugun'], other: true },
      { k: 'by', entry: '951695207', q: '🤝 Kim tarafidan ishga yollangan?', req: true, opts: [HIRE_HQ, HIRE_BR] },
      { k: 'hrReq', entry: '923567718', q: '📝 Bu xodim uchun HR bo‘limiga zayavka berilganmidi?', req: true, opts: ['Ha', "Yo'q"], when: d => d.by === HIRE_BR },
      { k: 'cert', entry: '977249654', q: '🎓 Ingliz tili sertifikati (agar bo‘lsa):', hint: 'Namuna: IELTS 7.0', req: false },
      { k: 'lang', entry: '2034652380', q: '🗣 Qaysi tilda dars o‘tadi?', req: false, opts: ["O'zbek tili", 'Rus tili'] },
      { k: 'address', entry: '521889068', q: '🏠 Doimiy yashash manzili:', hint: 'Namuna: Qashqadaryo, Qarshi shahri', req: true },
      { k: 'birth', entry: '1592767937', q: '🎂 Tug‘ilgan sanasi:', hint: 'Namuna: 20.08.2001', req: true, kind: 'bdate' },
      { k: 'pct', entry: '1915591978', q: '💰 Agar ustoz bo‘lsa, oylik maosh foizi qancha?', hint: 'Namuna: 25%', req: false },
      { k: 'note', entry: '561798648', q: '✍️ Qo‘shimcha:', req: false, kind: 'long' }
    ]
  },
  leave: {
    key: 'leave', title: '🚪 Ketgan / sinovdan o‘tmagan xodim', url: 'https://docs.google.com/forms/d/e/1FAIpQLScAt26U_ji7iZCCreWFWXthWFIkvV9OX71GhROqfET7MmQIPg',
    // bo'limlar: 0 — asosiy, 1 — "Xodim tashabbusi bilan" (so'ng yuboriladi), 2 — "Kompaniya tashabbusi bilan"
    pages: d => (d.type === LV_EMP ? '0,1' : '0,2'),
    qs: [
      { k: 'reporter', entry: '1168027482', q: '🙋 Ism-familiyangiz:', hint: 'Namuna: Qodir Baxtiyorov', req: true, me: true },
      { k: 'branch', entry: '1973225291', q: '🏢 Filial nomi:', hint: 'Tugmadan tanlang yoki yozing', req: true, opts: BRANCH_OPTS, other: true },
      { k: 'name', entry: '319000133', q: '👤 Xodimning ism-familiyasi:', hint: 'Namuna: Sobir Baxtiyorov', req: true },
      { k: 'phone', entry: '1065325708', q: '📱 Xodimning telefon raqami:', hint: 'Namuna: 901234567', req: true, kind: 'phone' },
      { k: 'position', entry: '776346661', q: '💼 Ketayotgan xodim vazifasi:', hint: 'Namuna: Matematika ustozi', req: true, opts: POS_OPTS, other: true },
      { k: 'last', entry: '336789244', q: '📅 Kompaniyadagi oxirgi ish kuni:', hint: 'Namuna: 06.12.2026 yoki “Bugun”', req: true, kind: 'date', opts: ['Bugun'], other: true },
      { k: 'back', entry: '60863566', q: '🔁 Xodim qaytishi mumkinmi?', hint: 'Tanlang yoki o‘z javobingizni yozing', req: true, opts: ["Ha, ma'lum sabablarga ko'ra vaqtingcha to'xtatyapti. Qaytadi", "Yo'q, qaytmaydi"], other: true },
      { k: 'official', entry: '1545911069', q: '📄 Ushbu xodim rasmiy ishga olinganmidi?', req: true, opts: ['Ha, rasmiy ishlar edi. Mehnat.uzdan chiqarish kerak', "Yo'q, bu xodim rasmiy ishga olinmagan"] },
      { k: 'type', entry: '259021520', q: '🚪 Xodimning ishni tark etish turi:', req: true, opts: [LV_CO, LV_EMP] },
      { k: 'reason', entry: '979918429', q: '❓ Xodimning ishdan ketish sababi:', req: true, when: d => d.type === LV_EMP, opts: ["O'sish va rivojlanish sharoitlari qoniqarli emasligi", 'Rahbar bilan murakkab munosabatlar', 'Lavozimdagi funksional vazifalardan qoniqmaslik', 'Juda katta ish hajmi', 'Oylik maosh', 'Boshqa joydan yaxshiroq taklif', 'Jamoaga moslasha olmaslik', 'Jarayonlar tushunarli emas edi', 'Kompaniyada ichki jarayonlarning yetarli darajada yo‘lga qo‘yilmaganligi', 'Ish grafik', 'Ish joyining noqulayligi', "Shaxsiy sabablar - rejalarini o'zgarishi, sog'ligi, ko'chib ketish, oilaviy vaziyat...", "Guruh yig'ib berilmaganligi", 'Shartnoma bandlari nomzodga mos kelmadi'] },
      { k: 'fired', entry: '186555886', q: '❓ Xodimning ishdan ketkazilish sabablari (bir nechtasini tanlash mumkin):', req: true, kind: 'multi', when: d => d.type === LV_CO, opts: ["Lavozim uchun talab qilinadigan bilim va ko'nikma yetishmadi", 'O‘qitish / onboarding jarayonini o‘zlashtira olmadi', 'Intizomiy muammolar', 'KPI / natijalar bajarilmadi', 'Kompaniya qadriyatlariga mos kelmadi', 'Jamoa bilan ishlash ko‘nikmasi past', 'Motivatsiya past', 'Mijozlar / o‘quvchilar bilan ishlash sifati past', 'Tanqidiy fikr / fikr bildirgan paytda noto‘g‘ri munosabat', 'Lavozim unga mos emasligi sezildi', 'Shaxsiy sabablari yoki tashqi omillar ta’sir qildi'] }
    ]
  }
};
const B_GF_OK = '✅ Formaga yuborish', B_GF_RE = '✏️ Qaytadan to‘ldirish', B_GF_DONE = '✔️ Tanlab bo‘ldim';
const gfActive = (F: FormDef, d: any) => F.qs.filter(x => !x.when || x.when(d));
const gfNext = (F: FormDef, d: any, from: number) => { for (let i = from; i < F.qs.length; i++) if (!F.qs[i].when || F.qs[i].when!(d)) return i; return -1; };
const ymdUz = (y: string) => { const [a, b, c] = y.split('-'); return `${c}.${b}.${a}`; };
const numList = (o: string[]) => o.map((x, i) => `${i + 1}. ${esc(x)}`).join('\n');
async function gfAsk(chatId: number, F: FormDef, d: any, i: number) {
  const q = F.qs[i], act = gfActive(F, d), n = act.indexOf(q) + 1;
  const long = (q.opts?.length || 0) > 6;
  const opts = q.me && me()?.full_name ? [String(me().full_name)] : q.opts || [];
  const rows = q.kind === 'multi' ? [[B_GF_DONE], [B_CANCEL]] : [...(long ? opts.map((_, j) => [String(j + 1)]).reduce((a: string[][], x, j) => (j % 4 ? a[a.length - 1].push(x[0]) : a.push([x[0]]), a), []) : opts.length > 2 || opts.some(o => o.length > 22) ? opts.map(o => [o]) : opts.length ? [opts] : []), ...(q.req ? [] : [[B_SKIP]]), [B_CANCEL]];
  const sel = q.kind === 'multi' ? (d[q.k] || []) as string[] : [];
  await setSession(chatId, 'gform', { ...d, _f: F.key, _i: i });
  await send(chatId, `<b>${F.title}</b> · ${n}/${act.length}${q.req ? '' : ' · <i>ixtiyoriy</i>'}\n\n<b>${esc(q.q)}</b>${q.hint ? `\n<i>${esc(q.hint)}</i>` : ''}` +
    (long || q.kind === 'multi' ? `\n\n${numList(q.opts!)}\n\n${q.kind === 'multi' ? `Raqamlarini vergul bilan yozing (masalan: <code>1, 4</code>), keyin “${B_GF_DONE}”.${sel.length ? `\nTanlangan: <b>${sel.map(esc).join('; ')}</b>` : ''}` : 'Raqamini tanlang 👇'}` : ''),
    { reply_markup: kb(rows) });
}
async function gfStart(chatId: number, key: string) { const F = GFORMS[key]; return gfAsk(chatId, F, {}, 0); }
function gfSummary(F: FormDef, d: any) {
  return gfActive(F, d).filter(q => d[q.k] && (!Array.isArray(d[q.k]) || d[q.k].length)).map(q => {
    const v = d[q.k]; return `• ${esc(q.q.replace(/^\S+\s/, '').replace(/\s*\(.*\)/, '').replace(/[:?]$/, ''))}: <b>${esc(Array.isArray(v) ? v.join('; ') : q.kind === 'date' ? ymdUz(v) : v)}</b>`;
  }).join('\n');
}
async function gfAnswer(chatId: number, d: any, text: string, m: any) {
  const F = GFORMS[d._f || 'hire'];
  if (!F) { await setSession(chatId, null); return void send(chatId, '⚠️ Sessiya eskirgan, qaytadan boshlang.', { reply_markup: menu() }); }
  if (d._i === 'confirm') {
    if (text === B_GF_RE) return gfStart(chatId, F.key);
    if (text !== B_GF_OK) return void send(chatId, 'Pastdagi tugmadan tanlang 👇', { reply_markup: kb([[B_GF_OK], [B_GF_RE], [B_CANCEL]]) });
    return gfSubmit(chatId, F, d, m.from);
  }
  const i = Number(d._i) || 0, q = F.qs[i];
  if (!q) return gfStart(chatId, F.key);
  let v: any = String(m.contact?.phone_number || text || '').trim();
  if (q.kind === 'multi') {
    const cur: string[] = [...(d[q.k] || [])];
    if (text === B_GF_DONE) { if (!cur.length) return void send(chatId, '⚠️ Kamida bittasini tanlang.'); v = cur; }
    else {
      const nums = v.split(/[^\d]+/).filter(Boolean).map(Number).filter((x: number) => x >= 1 && x <= q.opts!.length);
      if (!nums.length) return void send(chatId, `⚠️ Raqamlarni yozing, masalan: <code>1, 4</code> (1–${q.opts!.length})`);
      nums.forEach((x: number) => { const o = q.opts![x - 1]; if (!cur.includes(o)) cur.push(o); });
      return gfAsk(chatId, F, { ...d, [q.k]: cur }, i);
    }
  } else if (text === B_SKIP) { if (q.req) return void send(chatId, '⚠️ Bu savol majburiy.'); v = ''; }
  else {
    if (!v) return void send(chatId, '⚠️ Javobni matn ko‘rinishida yozing.');
    if (q.opts && q.opts.length > 6 && /^\d{1,2}$/.test(v) && q.opts[Number(v) - 1]) v = q.opts[Number(v) - 1];
    if (q.opts && !q.other && !q.me && !q.opts.includes(v)) return void send(chatId, '⚠️ Pastdagi tugmalardan birini tanlang 👇');
    if (q.kind === 'phone') { const ph = normPhone(v); if (!ph) return void send(chatId, '⚠️ Telefon raqamini to‘g‘ri yozing, masalan: 931234567'); v = ph.slice(-9); }
    if (q.kind === 'date') {
      if (/^bugun$/i.test(v)) v = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
      else { const mm = v.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/); const dt = mm ? new Date(`${mm[3]}-${mm[2].padStart(2, '0')}-${mm[1].padStart(2, '0')}T00:00:00Z`) : null;
        if (!dt || isNaN(+dt) || dt.getUTCDate() !== Number(mm![1])) return void send(chatId, '⚠️ Sanani <code>06.12.2026</code> ko‘rinishida yozing.'); v = dt.toISOString().slice(0, 10); }
    }
    if (q.kind === 'bdate') { const mm = v.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/); if (!mm || Number(mm[1]) > 31 || Number(mm[2]) > 12 || Number(mm[3]) < 1940 || Number(mm[3]) > 2015) return void send(chatId, '⚠️ Sanani <code>20.08.2001</code> ko‘rinishida yozing.'); v = `${mm[1].padStart(2, '0')}.${mm[2].padStart(2, '0')}.${mm[3]}`; }
    if ((q.k === 'name' || q.k === 'reporter') && v.length < 5) return void send(chatId, '⚠️ Ism-familiyani to‘liq yozing.');
    v = v.replace(/\s+/g, ' ').slice(0, q.kind === 'long' ? 1000 : 200);
  }
  const nd: any = { ...d, [q.k]: v };
  for (const x of F.qs) if (x.when && !x.when(nd)) delete nd[x.k];
  const nx = gfNext(F, nd, i + 1);
  if (nx >= 0) return gfAsk(chatId, F, nd, nx);
  await setSession(chatId, 'gform', { ...nd, _i: 'confirm' });
  return void send(chatId, `<b>${F.title} — tekshiring</b>\n\n${gfSummary(F, nd)}\n\nHammasi to‘g‘rimi? “${B_GF_OK}” bosilsa Google Formaga yuboriladi.`, { reply_markup: kb([[B_GF_OK], [B_GF_RE], [B_CANCEL]]) });
}
async function gfSubmit(chatId: number, F: FormDef, d: any, from: any) {
  const f = new URLSearchParams();
  for (const q of gfActive(F, d)) {
    const v = d[q.k]; if (!v || (Array.isArray(v) && !v.length)) continue;
    if (q.kind === 'date') { const [y, mo, da] = String(v).split('-'); f.append(`entry.${q.entry}_year`, y); f.append(`entry.${q.entry}_month`, String(Number(mo))); f.append(`entry.${q.entry}_day`, String(Number(da))); }
    else if (Array.isArray(v)) v.forEach((x: string) => f.append(`entry.${q.entry}`, x));
    // radio/checkbox: ro'yxatda yo'q javob — formadagi "Boshqa" (agar bor bo'lsa) yoki matn maydoni
    else if (q.opts && q.other && !q.opts.includes(v) && q.k === 'back') { f.append(`entry.${q.entry}`, '__other_option__'); f.append(`entry.${q.entry}.other_option_response`, String(v)); }
    else f.append(`entry.${q.entry}`, String(v));
  }
  f.append('pageHistory', F.pages(d));
  f.append('fvv', '1');
  let status = 0, ok = false;
  try {
    const r = await fetch(`${F.url}/formResponse`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: f.toString(), redirect: 'follow' });
    status = r.status; const html = await r.text().catch(() => '');
    ok = r.ok && !/accounts\.google\.com\/(ServiceLogin|v3\/signin)/.test(r.url) && !/freebirdFormviewerViewItemsItemErrorMessage|Kerakli savol|required question/i.test(html);
  } catch (e) { console.error('gform', F.key, String(e)); }
  const who = me()?.full_name || [from?.first_name, from?.last_name].filter(Boolean).join(' ') || String(from?.id || '');
  const { _i, _f, ...data } = d;
  const { data: row } = await admin.from('crm_edu_hire_requests').insert({ by_tg: from?.id || chatId, by_name: who, data: { form: F.key, ...data }, form_status: status, form_ok: ok }).select('id').maybeSingle();
  await setSession(chatId, null);
  await send(chatId, ok ? `✅ <b>${F.title} — formaga yuborildi</b> (#${row?.id || '—'})\n\n${gfSummary(F, d)}` :
    `⚠️ Google Forma qabul qilmadi (HTTP ${status || '—'}). Ma’lumot saqlandi (#${row?.id || '—'}) va top menejerga yuborildi — formaga qo‘lda kiritiladi.\n\n${gfSummary(F, d)}`, { reply_markup: menu() });
  await notifyTops(`<b>${F.title}</b> #${row?.id || '—'} · ${esc(who)}\n${ok ? '✅ Google Formaga yuborildi' : '⚠️ Formaga yuborilmadi — qo‘lda kiriting'}\n\n${gfSummary(F, d)}`, {}, chatId);
}

// ---------------------------------------------------------
// 📦 REGBOOKS (@Regbooks_bot) — filial Telegram akkaunti orqali kitob buyurtma (regbooks funksiyasi)
// Telegram'da bot boshqa botga yozolmaydi: akkaunt bir marta ulanadi (top menejer), REGBOOKS xabarlari va tugmalari shu yerda
// ko'rinadi, bosilgan tugma/yozilgan matn shu akkaunt nomidan REGBOOKS'ga boradi. Kim nima qilgani — crm_regbooks_log.
// ---------------------------------------------------------
const RB_PHONE = '+998976592700';
const RB_TTL = 15 * 60_000;
const RB_API_HELP = `🔐 <b>REGBOOKS akkauntini ulash</b> — 1-qadam (bir marta)

Serverdan Telegram'ga kirish uchun API kalit kerak:
1) https://my.telegram.org saytiga <b>${RB_PHONE}</b> raqami bilan kiring (kod shu akkauntning Telegram'iga keladi)
2) <b>API development tools</b> → forma:
   • App title: <code>Registan CRM</code>
   • Short name: <code>registancrm</code>
   • Platform: <b>Other</b>
3) <b>Create application</b> → chiqqan <b>App api_id</b> va <b>App api_hash</b> ni shu yerga <b>bitta xabarda</b> yozing:
<code>1234567 0123456789abcdef0123456789abcdef</code>
<i>Boshqa raqam bilan ulash kerak bo‘lsa, oxiriga raqamni qo‘shing.</i>

🔒 Xabaringiz darhol o‘chiriladi, kalit faqat serverda saqlanadi.`;
async function rbCall(action: string, body: Record<string, unknown> = {}): Promise<any> {
  try {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/regbooks`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': await getSecret('cron_secret') }, body: JSON.stringify({ action, ...body }),
      signal: AbortSignal.timeout(55_000)
    });
    return await r.json().catch(() => ({ ok: false, error: `REGBOOKS xizmati javob bermadi (HTTP ${r.status})` }));
  } catch (e) { return { ok: false, error: /abort|timeout/i.test(String(e)) ? 'REGBOOKS javobi kechikdi — 🔄 Yangilang' : String((e as Error)?.message || e) }; }
}
const rbWho = (from: any) => [from?.first_name, from?.last_name].filter(Boolean).join(' ') || from?.username || String(from?.id || '');
const rbIn = (msgs: any[] = []) => msgs.filter((m: any) => !m.out).map((m: any) => ({ dir: 'in' as const, kind: m.media || 'text', text: m.text || (m.file ? '📎 ' + m.file : ''), msg_id: m.id }));
async function rbLog(from: any, rows: { dir: 'out' | 'in'; kind: string; text: string; msg_id?: number | null }[]) {
  const recs = rows.map(r => ({ by_tg: from?.id ?? null, by_name: from ? rbWho(from) : null, dir: r.dir, kind: r.kind, text: String(r.text || '').slice(0, 4000), msg_id: r.msg_id ?? null }));
  const ins = recs.filter(r => r.msg_id == null), up = recs.filter(r => r.msg_id != null);
  if (ins.length) { const { error } = await admin.from('crm_regbooks_log').insert(ins); if (error) console.error('rbLog', error.message); }
  if (up.length) { const { error } = await admin.from('crm_regbooks_log').upsert(up, { onConflict: 'msg_id', ignoreDuplicates: true }); if (error) console.error('rbLog', error.message); }
}
const rbTouch = (chatId: number) => setSession(chatId, 'rb', { at: Date.now() });
const rbDel = async (chatId: number, m: any) => { if (m?.message_id) await tg(await token(), 'deleteMessage', { chat_id: chatId, message_id: m.message_id }).catch(() => {}); };
const rbCtl = () => [ib('🔄 Yangilash', 'rb:r'), ib('🏠 Boshiga', 'rb:s'), ib('✖️ Chiqish', 'rb:x')];
const rbUnb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rbMediaNote = (m: any) => m.media === 'doc' ? `\n📎 <b>${esc(m.file || 'Fayl')}</b>` : m.media === 'contact' ? '\n📇 Kontakt' : m.media === 'invoice' ? '\n🧾 To‘lov (hisob-faktura)' : m.media === 'other' ? '\n📎 Media' : '';
// REGBOOKS tugmalari → bizning inline tugmalar (url — to'g'ridan-to'g'ri, qolgani rb:c orqali akkaunt nomidan bosiladi)
function rbKb(m: any) {
  const rows: any[][] = [];
  (m.inline || []).forEach((row: any[], ri: number) => rows.push(row.map((b: any, ci: number) => b.kind === 'url' && /^(https?|tg):\/\//i.test(b.url || '')
    ? { text: b.text || '🔗', url: b.url }
    : ib(((b.kind === 'web' ? '🌐 ' : b.kind === 'copy' ? '📋 ' : '') + (b.text || '·')).slice(0, 60), `rb:c:${m.id}:${ri}:${ci}`))));
  (m.keyboard || []).forEach((row: any[], ri: number) => rows.push(row.map((b: any, ci: number) => ib(('⌨️ ' + (b.kind === 'phone' ? '📱 ' : '') + (b.text || '·')).slice(0, 60), `rb:c:${m.id}:${ri}:${ci}`))));
  return rows;
}
const rbKbRows = (kb: any) => (kb?.rows || []).map((row: any[], ri: number) => row.map((b: any, ci: number) => ib(('⌨️ ' + (b.kind === 'phone' ? '📱 ' : '') + (b.text || '·')).slice(0, 60), `rb:c:${kb.id}:${ri}:${ci}`)));
// Xabarlarni ko'rsatish: rasmlar (kitob muqovalari) bilan; oxirgisiga faol klaviatura va boshqaruv qatori
async function rbRender(chatId: number, msgs: any[], photos: Record<string, string> = {}, kb: any = null, history = false) {
  const shown = (msgs || []).filter((m: any) => history || !m.out);
  if (!shown.length) {
    return void send(chatId, '📭 REGBOOKS hali javob bermadi. Birozdan keyin 🔄 <b>Yangilash</b> ni bosing.', { reply_markup: { inline_keyboard: [...rbKbRows(kb), rbCtl()] } });
  }
  for (let i = 0; i < shown.length; i++) {
    const m = shown[i], last = i === shown.length - 1;
    const rows = m.out ? [] : rbKb(m);
    if (m.media === 'doc' && !m.out) rows.unshift([ib('⬇️ Faylni olish', `rb:f:${m.id}`)]);
    if (last) { if (kb && kb.id !== m.id) rows.push(...rbKbRows(kb)); rows.push(rbCtl()); }
    const body = ((m.out ? '➡️ <i>Siz:</i> ' : '') + esc(m.text) + rbMediaNote(m)).slice(0, 4000);
    const markup = rows.length ? { inline_keyboard: rows } : undefined;
    const ph = photos?.[String(m.id)];
    if (ph) {
      const fits = body.length <= 1000;
      const f = new FormData();
      f.append('chat_id', String(chatId));
      f.append('photo', new Blob([rbUnb64(ph) as BlobPart], { type: 'image/jpeg' }), 'regbooks.jpg');
      if (fits && body) { f.append('caption', body); f.append('parse_mode', 'HTML'); }
      if (fits && markup) f.append('reply_markup', JSON.stringify(markup));
      const r = await tg(await token(), 'sendPhoto', f).catch(() => null);
      if (r?.ok && fits) continue;
    }
    if (body.trim() || markup) await send(chatId, body.trim() || (m.media === 'photo' ? '🖼' : '·'), markup ? { reply_markup: markup } : {});
  }
}
async function rbFail(chatId: number, r: any) {
  if (r?.needLogin) return rbNotConnected(chatId, r.error);
  if (r?.stale) return void send(chatId, '♻️ ' + esc(r.error || 'Xabar o‘zgargan'), { reply_markup: { inline_keyboard: [[ib('🔄 Yangilash', 'rb:r')]] } });
  return void send(chatId, '⚠️ ' + esc(r?.error || 'REGBOOKS bilan bog‘lanib bo‘lmadi'), { reply_markup: { inline_keyboard: [[ib('🔄 Qayta urinish', 'rb:r'), ib('✖️ Chiqish', 'rb:x')]] } });
}
async function rbNotConnected(chatId: number, err?: string) {
  const top = role() === 'top';
  await setSession(chatId, null);
  return void send(chatId, `📦 <b>REGBOOKS</b> — @Regbooks_bot orqali kitob buyurtma\n\n${err ? '⚠️ ' + esc(err) + '\n\n' : ''}🔌 Filial Telegram akkaunti (<b>${RB_PHONE}</b>) hali ulanmagan.\nTelegram'da bot boshqa botga yozolmaydi — shuning uchun buyurtma shu akkaunt nomidan yuboriladi.${top ? '\n\n👇 Ulash bir marta qilinadi (~2 daqiqa).' : '\n\nUlashni top menejer bajaradi.'}`, { reply_markup: top ? { inline_keyboard: [[ib('🔐 Akkauntni ulash', 'rb:login')]] } : menu() });
}
async function rbOpen(chatId: number, from: any) {
  await typing(chatId);
  const st = await rbCall('status');
  if (!st?.ok) return rbFail(chatId, st);
  if (!st.connected) return rbNotConnected(chatId);
  await rbTouch(chatId);
  await send(chatId, `📦 <b>REGBOOKS</b> — kitob buyurtma (@Regbooks_bot)\n👤 Akkaunt: <b>${esc(st.me?.name || '')}</b>${st.me?.phone ? ' · ' + esc(st.me.phone) : ''}\n\nQuyidagi tugmalarni bosing yoki matn / rasm (masalan to‘lov cheki) yuboring — hammasi shu akkaunt nomidan REGBOOKS'ga boradi.\n<i>15 daqiqa harakatsiz qolsa rejim o‘chadi. Chiqish: ✖️ yoki “🏠 Bosh menyu”.</i>`, { reply_markup: { inline_keyboard: [[ib('📜 Oxirgi xabarlar va kim nima qildi', 'rb:log')], ...(role() === 'top' ? [[ib('⚙️ Akkaunt', 'rb:acc')]] : [])] } });
  const h = await rbCall('history', { limit: 3, photos: true });
  if (!h?.ok) return rbFail(chatId, h);
  if (!(h.msgs || []).length) return rbSend(chatId, '/start', from);
  await rbRender(chatId, h.msgs, h.photos || {}, h.kb, true);
}
async function rbSend(chatId: number, text: string, from: any) {
  await typing(chatId);
  const r = await rbCall('send', { text });
  await rbTouch(chatId);
  if (!r?.ok) return rbFail(chatId, r);
  await rbLog(from, [{ dir: 'out', kind: 'text', text }, ...rbIn(r.msgs)]);
  await rbRender(chatId, r.msgs || [], r.photos || {}, r.kb);
}
async function rbEdit(chatId: number, qm: any, m: any, kb: any, withCtl: boolean) {
  if (!qm?.message_id) return false;
  const rows = rbKb(m);
  if (m.media === 'doc') rows.unshift([ib('⬇️ Faylni olish', `rb:f:${m.id}`)]);
  if (withCtl) { if (kb && kb.id !== m.id) rows.push(...rbKbRows(kb)); rows.push(rbCtl()); }
  const body = (esc(m.text) + rbMediaNote(m)).slice(0, 4000) || '·';
  const cap = !!(qm.photo || qm.caption !== undefined);
  if (cap && body.length > 1000) return false;
  const r = await tg(await token(), cap ? 'editMessageCaption' : 'editMessageText', { chat_id: chatId, message_id: qm.message_id, ...(cap ? { caption: body } : { text: body, disable_web_page_preview: true }), parse_mode: 'HTML', reply_markup: { inline_keyboard: rows } }).catch(() => null);
  return !!r?.ok || /not modified/i.test(String(r?.description || ''));
}
async function rbPress(chatId: number, q: any, msgId: number, row: number, col: number) {
  await typing(chatId);
  const r = await rbCall('press', { msgId, row, col });
  await rbTouch(chatId);
  if (!r?.ok) return rbFail(chatId, r);
  const outs = [r.pressed && { dir: 'out' as const, kind: 'press', text: r.pressed }, r.sentText && { dir: 'out' as const, kind: 'text', text: r.sentText }].filter(Boolean) as any[];
  await rbLog(q.from, [...outs, ...rbIn([...(r.msgs || []), ...(r.edited ? [r.edited] : [])])]);
  if (r.url) await send(chatId, r.web ? '🌐 REGBOOKS veb-ilovasi — tugma orqali oching:' : '🔗 Havola:', { reply_markup: { inline_keyboard: [[{ text: r.web ? '🌐 Ochish' : '🔗 Ochish', url: r.url }]] } });
  if (r.copy) await send(chatId, `📋 <code>${esc(r.copy)}</code>`);
  if (r.answer) await send(chatId, (r.alert ? '⚠️ ' : '💬 ') + esc(r.answer));
  const news = r.msgs || [];
  if (r.edited && !(await rbEdit(chatId, q.message, r.edited, r.kb, !news.length))) news.unshift(r.edited);
  if (news.length) await rbRender(chatId, news, r.photos || {}, r.kb);
  else if (!r.edited && !r.url && !r.copy && !r.answer) await rbRender(chatId, [], {}, r.kb);
}
async function rbFile(chatId: number, m: any) {
  const ph = m.photo ? m.photo[m.photo.length - 1] : null, doc = m.document;
  if (Number(ph?.file_size || doc?.file_size || 0) > 5_000_000) return void send(chatId, '⚠️ Fayl 5 MB dan katta — kichikroq yuboring.');
  await typing(chatId);
  const bytes = await tgFileBytes(ph?.file_id || doc?.file_id);
  if (!bytes) return void send(chatId, '⚠️ Faylni olib bo‘lmadi.');
  const r = await rbCall('sendFile', { b64: b64(bytes), kind: ph ? 'photo' : 'doc', name: ph ? 'rasm.jpg' : (doc?.file_name || 'fayl'), caption: String(m.caption || '') });
  await rbTouch(chatId);
  if (!r?.ok) return rbFail(chatId, r);
  await rbLog(m.from, [{ dir: 'out', kind: ph ? 'photo' : 'doc', text: String(m.caption || doc?.file_name || '🖼 rasm') }, ...rbIn(r.msgs)]);
  await send(chatId, ph ? '🖼 Rasm REGBOOKS’ga yuborildi.' : '📎 Fayl REGBOOKS’ga yuborildi.');
  await rbRender(chatId, r.msgs || [], r.photos || {}, r.kb);
}
async function rbGetFile(chatId: number, msgId: number) {
  await typing(chatId);
  const r = await rbCall('file', { msgId });
  if (!r?.ok) return rbFail(chatId, r);
  const f = new FormData();
  f.append('chat_id', String(chatId));
  f.append('document', new Blob([rbUnb64(r.b64) as BlobPart], { type: r.mime || 'application/octet-stream' }), r.name || 'regbooks');
  const res = await tg(await token(), 'sendDocument', f).catch(() => null);
  if (!res?.ok) await send(chatId, '⚠️ Faylni yuborib bo‘lmadi.');
}
async function rbHistory(chatId: number) {
  await typing(chatId);
  const [h, lg] = await Promise.all([rbCall('history', { limit: 10 }), admin.from('crm_regbooks_log').select('at,by_name,kind,text').eq('dir', 'out').order('at', { ascending: false }).limit(10)]);
  if (!h?.ok) return rbFail(chatId, h);
  const t = (d: number) => new Date(d * 1000).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const lines = (h.msgs || []).map((m: any) => `${m.out ? '➡️' : '⬅️'} <i>${t(m.date)}</i> ${esc(String(m.text || (m.file ? '📎 ' + m.file : m.media ? '🖼' : '')).replace(/\s+/g, ' ').slice(0, 160))}`);
  const who = (lg.data || []).map((x: any) => `• <i>${new Date(x.at).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</i> <b>${esc(x.by_name || '—')}</b>: ${x.kind === 'press' ? '🔘 ' : ''}${esc(String(x.text || '').replace(/\s+/g, ' ').slice(0, 80))}`);
  await send(chatId, `📜 <b>REGBOOKS — oxirgi xabarlar</b>\n${lines.join('\n') || '—'}\n\n👤 <b>Kim nima qildi</b> (CRM orqali)\n${who.join('\n') || '—'}`, { reply_markup: { inline_keyboard: [rbCtl()] } });
}
async function rbAccount(chatId: number) {
  await typing(chatId);
  const st = await rbCall('status');
  if (!st?.ok) return rbFail(chatId, st);
  if (!st.connected) return rbNotConnected(chatId);
  await send(chatId, `⚙️ <b>REGBOOKS akkaunti</b>\n👤 ${esc(st.me?.name || '')}${st.me?.username ? ' (@' + esc(st.me.username) + ')' : ''}\n📱 ${esc(st.me?.phone || '')}\n\n<i>Telegram → Sozlamalar → Qurilmalar ro‘yxatida “Registan CRM” ko‘rinadi — o‘sha yerdan ham uzish mumkin.</i>`, { reply_markup: { inline_keyboard: [[ib('🔑 API kalitni almashtirish', 'rb:api')], [ib('🔌 Akkauntni uzish', 'rb:out')], [ib('⬅️ REGBOOKS', 'rb:r')]] } });
}
async function rbLoginStart(chatId: number) {
  await typing(chatId);
  const st = await rbCall('status');
  if (st?.connected) return rbAccount(chatId);
  if (st?.hasApi) return rbAskCode(chatId, {});
  await setSession(chatId, 'rb_api', {});
  return void send(chatId, RB_API_HELP, { reply_markup: CANCEL_KB });
}
async function rbAskCode(chatId: number, api: { apiId?: number; apiHash?: string; phone?: string }) {
  await typing(chatId);
  const phone = api.phone || RB_PHONE;
  const r = await rbCall('loginStart', { ...api, phone });
  if (!r?.ok) {
    await setSession(chatId, 'rb_api', {});
    return void send(chatId, `⚠️ ${esc(r?.error || 'Kod yuborilmadi')}\n\n<b>api_id</b> va <b>api_hash</b> ni qaytadan yuboring (yoki ❌ Bekor qilish).`, { reply_markup: CANCEL_KB });
  }
  await setSession(chatId, 'rb_code', { phone });
  return void send(chatId, `🔐 2-qadam: <b>${esc(phone)}</b> akkauntining Telegram ilovasiga (rasmiy “Telegram” chatiga) tasdiqlash kodi yuborildi${r.viaApp ? '' : ' (SMS orqali)'}.\n\n✍️ Kodni <b>raqamlar orasida bo‘sh joy bilan</b> yozing, masalan: <code>1 2 3 4 5</code>\n<i>Bo‘sh joysiz yuborilsa, Telegram kodni “tarqatilgan” deb bekor qiladi.</i>\n🔒 Xabaringiz darhol o‘chiriladi.`, { reply_markup: CANCEL_KB });
}
async function rbConnected(chatId: number, info: any, from: any) {
  await send(chatId, `✅ <b>REGBOOKS akkaunti ulandi</b>\n👤 ${esc(info?.name || '')}${info?.phone ? ' · ' + esc(info.phone) : ''}\n\nEndi “📚 Kitob va media → 📦 REGBOOKS” orqali kitob buyurtma qilish mumkin.\n<i>Telegram → Sozlamalar → Qurilmalar ro‘yxatida “Registan CRM” ko‘rinadi.</i>`, { reply_markup: menu() });
  await notifyOthers(`🔐 <b>${esc(rbWho(from))}</b> REGBOOKS akkauntini ulab qo‘ydi (${esc(info?.phone || '')}). Kitob buyurtma: 📚 Kitob va media → 📦 REGBOOKS`, from?.id);
  return rbOpen(chatId, from);
}
// Sessiya qadamlari: rb_api / rb_code / rb_pass (ulash, faqat top) va rb (REGBOOKS bilan yozishma rejimi)
async function rbStep(chatId: number, s: Session, m: any, text: string): Promise<boolean> {
  const r = role();
  if (s.step === 'rb_api' || s.step === 'rb_code' || s.step === 'rb_pass') {
    if (r !== 'top') return false;
    await rbDel(chatId, m);
    if (s.step === 'rb_api') {
      const mm = /(\d{4,12})\D+?([0-9a-f]{32})(?:\D+?(\+?\d[\d\s()-]{8,}))?/i.exec(text);
      if (!mm) { await send(chatId, '❓ Format: <code>api_id api_hash</code>\nMasalan: <code>1234567 0123456789abcdef0123456789abcdef</code>', { reply_markup: CANCEL_KB }); return true; }
      const phone = mm[3] ? normPhone(mm[3]) : null;
      await send(chatId, '🔒 Kalit qabul qilindi (xabaringiz o‘chirildi).');
      await rbAskCode(chatId, { apiId: Number(mm[1]), apiHash: mm[2].toLowerCase(), ...(phone ? { phone } : {}) });
      return true;
    }
    await typing(chatId);
    const res = s.step === 'rb_code'
      ? await (async () => { const code = text.replace(/\D/g, ''); return code.length >= 5 && code.length <= 6 ? rbCall('loginCode', { code }) : { ok: false, error: 'Kod 5 xonali bo‘ladi. Masalan: 1 2 3 4 5' }; })()
      : await rbCall('loginPassword', { password: String(m.text || '') });
    if (res?.ok) { await setSession(chatId, null); await rbConnected(chatId, res.me, m.from); return true; }
    if (res?.needPassword) {
      await setSession(chatId, 'rb_pass', {});
      await send(chatId, `🔑 3-qadam: akkauntda <b>ikki bosqichli parol (2FA)</b> yoqilgan.${res.hint ? `\nMaslahat: <i>${esc(res.hint)}</i>` : ''}\n\nParolni yozing — xabar darhol o‘chiriladi.`, { reply_markup: CANCEL_KB });
      return true;
    }
    if (res?.expired) { await setSession(chatId, null); await send(chatId, '⌛ ' + esc(res.error || 'Kod eskirgan'), { reply_markup: { inline_keyboard: [[ib('🔁 Yangi kod so‘rash', 'rb:login')]] } }); return true; }
    await send(chatId, `⚠️ ${esc(res?.error || 'Xatolik')}\n${s.step === 'rb_code' ? 'Kodni qaytadan yozing (bo‘sh joy bilan).' : 'Parolni qaytadan yozing.'}`, { reply_markup: CANCEL_KB });
    return true;
  }
  if (s.step !== 'rb' || !['top', 'senior'].includes(r)) return false;
  if (Date.now() - Number(s.data?.at || 0) > RB_TTL) { await setSession(chatId, null); return false; }
  if (m.photo || m.document) { await rbFile(chatId, m); return true; }
  if (!text) return false;
  await rbSend(chatId, text, m.from);
  return true;
}
async function rbCallback(chatId: number, data: string, q: any) {
  const top = role() === 'top';
  const [, act, a, b, c] = data.split(':');
  if (['login', 'api', 'acc', 'out', 'outy'].includes(act) && !top) return void send(chatId, '⛔ Bu amal faqat top menejer uchun.');
  if (act === 'login') return rbLoginStart(chatId);
  if (act === 'api') { await setSession(chatId, 'rb_api', {}); return void send(chatId, RB_API_HELP, { reply_markup: CANCEL_KB }); }
  if (act === 'acc') return rbAccount(chatId);
  if (act === 'out') return void send(chatId, '🔌 REGBOOKS akkauntini CRM’dan uzamizmi?\n<i>Telegram akkauntining o‘zi o‘chmaydi — faqat serverdagi ulanish.</i>', { reply_markup: { inline_keyboard: [[ib('✅ Ha, uzish', 'rb:outy'), ib('❌ Yo‘q', 'rb:acc')]] } });
  if (act === 'outy') {
    const res = await rbCall('logout');
    await setSession(chatId, null);
    await send(chatId, res?.ok ? '🔌 REGBOOKS akkaunti uzildi.' : '⚠️ ' + esc(res?.error || 'Uzib bo‘lmadi'), { reply_markup: menu() });
    if (res?.ok) await notifyOthers(`🔌 <b>${esc(rbWho(q.from))}</b> REGBOOKS akkauntini uzdi.`, q.from?.id);
    return;
  }
  if (act === 'x') { await setSession(chatId, null); return void send(chatId, '✖️ REGBOOKS rejimidan chiqildi.', { reply_markup: menu() }); }
  if (act === 'log') return rbHistory(chatId);
  if (act === 'f') return rbGetFile(chatId, Number(a));
  await rbTouch(chatId);
  if (act === 'r') {
    await typing(chatId);
    const h = await rbCall('history', { limit: 3, photos: true });
    return h?.ok ? rbRender(chatId, h.msgs || [], h.photos || {}, h.kb, true) : rbFail(chatId, h);
  }
  if (act === 's') return rbSend(chatId, '/start', q.from);
  if (act === 'c') return rbPress(chatId, q, Number(a), Number(b), Number(c));
}

const ACCESS: Record<string, Role[]> = {
  // matn tugmalari
  [B_IN]: ['top'], [B_OUT]: ['top'], [B_STATS]: ['top', 'senior'], [B_EXP]: ['top', 'senior'], [B_INK]: ['top', 'senior'], [B_INKD]: ['top', 'senior'], [B_SCHED]: ['top', 'senior', 'service', 'teacher', 'media'], [B_PHONES]: ['top', 'senior', 'service', 'teacher', 'media'], [B_BOOK]: ['teacher', 'top'], [B_BOOKS]: ['top'], [B_PUB]: ['top'], [B_STOCK]: ['top', 'senior'], [B_MEDIA]: ['top', 'senior', 'media'], [B_REPORTS]: ['top', 'senior'], [B_AI]: ['top', 'senior', 'service', 'teacher', 'media'], [B_TEACH]: ['top', 'senior'], [B_TASKS]: ['top', 'senior'], [B_ADMIN]: ['top'], [B_BELL]: ['top', 'senior'], [B_PRICE]: ['top', 'senior'], [B_NEW]: ['top', 'senior', 'service'], [B_MGR]: ['top', 'senior'],
  [B_ATT]: ['top', 'senior', 'service'], [B_RISK]: ['top', 'senior', 'service'], [B_FIND]: ['top', 'senior', 'service', 'finance'], [B_DEBT]: ['top', 'senior', 'service', 'finance'], [B_FCALL]: ['top', 'senior', 'service', 'finance'], [B_FPROM]: ['top', 'senior', 'service', 'finance'], [B_FDAY]: ['top', 'senior', 'finance'], [B_FKPI]: ['top', 'finance'], [B_FBR]: ['finance'], [B_RENT]: ['top', 'senior', 'finance'], [B_CHAL]: ['top', 'senior', 'service'], [B_LVT]: ['top', 'senior'], [B_CARDS]: ['top', 'senior', 'finance'], [B_DMY]: ['finance', 'service', 'teacher', 'senior', 'media'], [B_DT]: ['top', 'senior'], [B_HIRE]: ['top', 'senior', 'service'], [B_LEAVE]: ['top', 'senior', 'service'], [B_P25]: ['top', 'senior', 'finance'], [B_AC]: ['top', 'senior', 'finance'], [B_LEAD]: ['top', 'senior', 'service'], [B_ORDER]: ['top', 'senior', 'service'], [B_LREQ]: ['top', 'senior', 'service'], [B_CALL]: ['top', 'senior', 'service'], [B_EXAM]: ['top', 'senior'], [B_VOUCH]: ['top', 'senior', 'finance'],
  [B_MY]: ['teacher', 'service'], [B_MYTASK]: ['teacher'], [B_MYDEBT]: ['teacher'], [B_PDF]: ['teacher'], [B_RB]: ['top', 'senior'],
  [B_GRAD]: ['teacher'], [B_LVUP]: ['teacher'], [B_DJ]: ['teacher'], [B_GRADS]: ['top', 'senior', 'service'],
  [B_IND]: ['top', 'finance'], [B_INDT]: ['teacher']
};
// =========================================================
// 👤 Individual o'quvchilar — to'lovi Edutizim'ga kiritilmaydi (faqat naqd; crm_ind_* jadvallari)
// Hisob Edutizim'dagidek: oylik narx, dars kunlari (toq/juft/har kuni); 1 dars = oylik ÷ shu oydagi dars kunlari (13–14).
// Ustoz davomat qiladi (✅ keldi / 🟡 sababli / 🔴 sababsiz) — har belgida hisobdan 1 dars yechiladi, ustozga 50%.
// 🔴 sababsiz → servis menejerga qo'ng'iroq; ketma-ket 2 qoldirish → aniqlashtirish; 3-qoldirishdan yechilmaydi, hisob muzlaydi.
// =========================================================
type IndDays = 'odd' | 'even' | 'daily';
const IND_DAYS: Record<IndDays, number[]> = { odd: [1, 3, 5], even: [2, 4, 6], daily: [1, 2, 3, 4, 5, 6] };
const IND_DAYS_LBL: Record<IndDays, string> = { odd: 'Toq kunlar (Du·Ch·Ju)', even: 'Juft kunlar (Se·Pa·Sh)', daily: 'Har kuni (Du–Sh)' };
const IND_ST: Record<string, { i: string; l: string }> = { came: { i: '✅', l: 'keldi' }, excused: { i: '🟡', l: 'sababli' }, unexcused: { i: '🔴', l: 'sababsiz' } };
const IND_RSN = ['🤒 Kasal', '✈️ Safarda', '👨‍👩‍👧 Oilaviy sabab', '📚 Maktab / imtihon'];
const IND_CALL: Record<string, string> = { unexcused: '📞 <b>Individual: sababsiz kelmadi — qo‘ng‘iroq qiling</b>', streak2: '📞 <b>Individual: ketma-ket 2 dars qoldirdi — aniqlashtiring</b>', frozen: '❄️ <b>Individual: 3-dars ham qoldirildi — hisob muzlatildi</b>' };
const IND_OUT: Record<string, string> = { a: '▶️ Davom etadi', f: '❄️ Muzlatilsin', l: '🚪 Guruhdan chiqdi' };
const tn = (s: unknown) => String(s || '—').split('|')[0].trim();
const indWd = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay();
const indDay = (days: string, d: string) => (IND_DAYS[days as IndDays] || IND_DAYS.odd).includes(indWd(d));
const ymdBack = (n: number) => new Date(Date.now() + TZ - n * DAY).toISOString().slice(0, 10);
const ymdOf = (ms: number) => new Date(ms + TZ).toISOString().slice(0, 10);
// Shu oydagi dars kunlari soni va 1 dars narxi
function indMonthLessons(days: string, d: string) {
  const [y, m] = d.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let c = 0;
  for (let i = 1; i <= n; i++) if ((IND_DAYS[days as IndDays] || IND_DAYS.odd).includes(new Date(Date.UTC(y, m - 1, i)).getUTCDay())) c++;
  return c;
}
const indPrice = (x: any, d = ymdNow()) => { const c = indMonthLessons(x.days, d); return c ? Math.round((Number(x.monthly_price) || 0) / c) : 0; };
const indShare = (charge: number, pct: number) => { const t = Math.round(charge * (pct ?? 50) / 100); return { teacher: t, center: charge - t }; };
const indDot = (x: any) => x.status === 'left' ? '🗄' : x.status === 'frozen' ? '❄️' : x.balance < 0 || x.daysLeft < 0 ? '🔴' : x.balance < x.price || x.daysLeft <= 3 ? '🟡' : '🟢';
// 📅 Oyma-oy to'lov muddati: boshlash sanasi + to'langan oylar (har to'lov o'z "months"ini saqlaydi — narx o'zgarsa ham siljimaydi)
const ymdAddDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const ymdDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / DAY);
function ymdAddMonths(d: string, n: number) {
  const [y, m, dd] = d.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate(); // oy oxiri: 31.01 + 1 oy = 28/29.02
  return new Date(Date.UTC(y, m - 1 + n, Math.min(dd, last))).toISOString().slice(0, 10);
}
function indUntil(start: string, months: number) {
  const mo = Math.max(0, Math.round((Number(months) || 0) * 10000) / 10000);
  const whole = Math.floor(mo), frac = mo - whole;
  const base = ymdAddMonths(start, whole);
  return frac > 0 ? ymdAddDays(base, Math.round(frac * ymdDiff(ymdAddMonths(start, whole + 1), base))) : base;
}
const indMo = (n: unknown) => { const v = Math.round((Number(n) || 0) * 100) / 100; return `${String(v).replace('.', ',')} oy`; };
function indDue(x: any, short = false) {
  const D = (d: string) => short ? dmyY(d).slice(0, 5) : dmyY(d);
  if (!(x.months > 0)) return x.start > ymdNow() ? `💳 to‘lov qilinmagan · ${D(x.start)} dan boshlaydi` : '⏰ <b>to‘lov qilinmagan</b>';
  const n = x.daysLeft;
  if (n > 3) return `💳 ${D(x.until)} gacha to‘langan (${n} kun qoldi)`;
  if (n > 0) return `🟡 ${D(x.until)} gacha to‘langan (<b>${n} kun qoldi</b>)`;
  if (n === 0) return `🟡 <b>bugun to‘lov kuni</b> (${D(x.until)})`;
  return `⏰ <b>${D(x.until)} da tugagan</b> (${-n} kun o‘tdi)`;
}
// Sana: 15.12 / 15.12.2026 / 2026-12-15 — bugundan −365…+60 kun. Yil yozilmasa — bugunga eng yaqini
function indParseDate(t: string): string | null {
  const s0 = String(t).trim(), today = ymdNow();
  let d: string | null = null, m = s0.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/);
  if (m) {
    const dd = Number(m[1]), mo = Number(m[2]);
    const mk = (yy: number) => { const x = new Date(Date.UTC(yy, mo - 1, dd)); return x.getUTCDate() === dd && x.getUTCMonth() === mo - 1 ? x.toISOString().slice(0, 10) : null; };
    if (m[3]) d = mk(Number(m[3].length === 2 ? '20' + m[3] : m[3]));
    else { const y = Number(today.slice(0, 4)); d = [y - 1, y, y + 1].map(mk).filter((v): v is string => !!v).sort((a, b) => Math.abs(ymdDiff(a, today)) - Math.abs(ymdDiff(b, today)))[0] || null; }
  } else if ((m = s0.match(/^(\d{4})-(\d{2})-(\d{2})$/))) { const x = new Date(s0 + 'T00:00:00Z'); d = !isNaN(+x) && x.toISOString().slice(0, 10) === s0 ? s0 : null; }
  if (!d) return null;
  const k = ymdDiff(d, today);
  return k >= -365 && k <= 60 ? d : null;
}
const indBal = (x: any) => x.balance < 0 ? `🔴 qarz <b>${sum(-x.balance)}</b>` : `balans <b>${sum(x.balance)}</b>${x.price ? ` (~${Math.floor(x.balance / x.price)} dars)` : ''}`;
const indFin = () => role() === 'top' || role() === 'finance';
// Moliyachining filiali (bo'lsa — faqat shu filial o'quvchilari)
async function indBr(): Promise<string | null> {
  if (role() !== 'finance') return null;
  const b = await myFinBranch();
  return b && !b.startsWith('pending:') ? b : null;
}
async function indCan(x: any) { const br = await indBr(); return !br || !x?.branch_id || String(x.branch_id) === br; }
async function indHas(tgId: number) {
  const { count } = await admin.from('crm_ind_students').select('id', { count: 'exact', head: true }).eq('teacher_tg', tgId).neq('status', 'left');
  return !!count;
}
// 1000 qatordan ko'p bo'lsa ham hammasini o'qiydi
async function indRows(table: string, cols: string, f: (q: any) => any) {
  const out: any[] = [];
  for (let off = 0; off < 100000; off += 1000) {
    const { data, error } = await f(admin.from(table).select(cols)).order('id').range(off, off + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
type IndF = { id?: number; teacherTg?: number; branch?: string | null; status?: 'active' | 'frozen' | 'left' | 'open' | 'all' };
async function indList(f: IndF = {}) {
  let q = admin.from('crm_ind_students').select('*').order('full_name').limit(3000);
  if (f.id) q = q.eq('id', f.id);
  if (f.teacherTg) q = q.eq('teacher_tg', f.teacherTg);
  if (f.branch) q = q.eq('branch_id', f.branch);
  const st = f.status || (f.id ? 'all' : 'open');
  if (st === 'open') q = q.neq('status', 'left'); else if (st !== 'all') q = q.eq('status', st);
  const { data: S, error } = await q;
  if (error) throw new Error(error.message);
  if (!S?.length) return [];
  const ids = S.map((s: any) => s.id), B: any[] = [];
  for (let i = 0; i < ids.length; i += 300) { const { data } = await admin.from('crm_ind_balance').select('*').in('student_id', ids.slice(i, i + 300)); B.push(...(data || [])); }
  const bm = new Map(B.map(b => [Number(b.student_id), b]));
  return S.map((s: any) => {
    const b: any = bm.get(Number(s.id)) || {};
    const paid = Number(b.paid) || 0, charged = Number(b.charged) || 0;
    const start = String(s.start_date || ymdOf(new Date(s.created_at).getTime())).slice(0, 10), months = Math.round((Number(b.months) || 0) * 10000) / 10000, until = indUntil(start, months);
    return { ...s, id: Number(s.id), monthly_price: Number(s.monthly_price) || 0, pct: Number(s.teacher_pct ?? 50), paid, charged, balance: paid - charged, lessons: Number(b.lessons) || 0, price: indPrice(s), lastLesson: b.last_lesson || null, lastPaid: b.last_paid || null,
      start, months, until, daysLeft: ymdDiff(until, ymdNow()) };
  });
}
const indOne = async (id: number) => (await indList({ id }))[0] || null;
// Naqd to'lovlar (davr bo'yicha)
async function indTotals(from: number, to: number, branch?: string | null) {
  const P = await indRows('crm_ind_payments', 'amount', q => { const x = q.is('cancelled_at', null).gte('paid_at', new Date(from).toISOString()).lte('paid_at', new Date(to).toISOString()); return branch ? x.eq('branch_id', branch) : x; });
  return { sum: P.reduce((a, p) => a + (Number(p.amount) || 0), 0), n: P.length };
}
// Davomatdan yechilgan summalar (ustoz / markaz ulushi)
async function indCharged(from: number, to: number, branch?: string | null) {
  const L = await indRows('crm_ind_lessons', 'charge,teacher_share,center_share', q => { const x = q.is('cancelled_at', null).gte('lesson_date', ymdOf(from)).lte('lesson_date', ymdOf(to)); return branch ? x.eq('branch_id', branch) : x; });
  return L.reduce((a, l) => ({ sum: a.sum + (Number(l.charge) || 0), teacher: a.teacher + (Number(l.teacher_share) || 0), center: a.center + (Number(l.center_share) || 0), n: a.n + 1 }), { sum: 0, teacher: 0, center: 0, n: 0 });
}
// Ustozga xabar bilan birga uning pastki menyusi (👤 Individual darslar qatori bilan yoki usiz)
async function indTeacherMenu(empId: string | null, withInd = true) {
  const book = (await bookGroups(empId).catch(() => [])).length > 0;
  const base: any = book ? MENU_TEACHER_BOOK : MENU_TEACHER;
  const eng = !!empId && (await engGroupsOf(empId).catch(() => [])).length > 0;
  const extra = [...(withInd ? [[{ text: B_INDT }]] : []), ...(eng ? [[{ text: B_ENGT }]] : [])];
  return extra.length ? { ...base, keyboard: [...base.keyboard, ...extra] } : base;
}
// Filial moliyachilari + top (nusxa)
async function indFinIds(x: any) {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,branch_id').eq('role', 'finance');
  const ids = new Set((data || []).filter((u: any) => !finBOf(u) || !x?.branch_id || finBOf(u) === String(x.branch_id)).map((u: any) => String(u.tg_id)));
  (await topIds()).forEach(i => ids.add(i));
  return [...ids];
}
async function indNotifyFin(x: any, text: string, kb?: any, except?: number) {
  for (const id of await indFinIds(x)) if (id !== String(except)) await send(id, text, kb ? { reply_markup: kb } : {}).catch(() => {});
}

// ---------- 💼 Moliyachi ----------
async function indHub(chatId: number) {
  await typing(chatId);
  const br = await indBr();
  const m0 = new Date(monthStartIso(0)).getTime();
  const [L, t, c, brs, { count: calls }] = await Promise.all([indList({ branch: br }), indTotals(m0, Date.now(), br), indCharged(m0, Date.now(), br), br ? finBranches() : Promise.resolve([] as any[]),
    admin.from('crm_ind_calls').select('id', { count: 'exact', head: true }).eq('status', 'open')]);
  const act = L.filter(x => x.status === 'active'), fz = L.filter(x => x.status === 'frozen');
  const deb = L.filter(x => x.balance < 0), low = act.filter(x => x.balance >= 0 && x.balance < x.price);
  const over = act.filter(x => x.daysLeft < 0), due3 = act.filter(x => x.daysLeft >= 0 && x.daysLeft <= 3);
  const bn = br ? brShort(brs.find((b: any) => b.id === br)?.name || '') : '';
  const text = `👤 <b>Individual o‘quvchilar</b>${bn ? ' · 🏫 ' + esc(bn) : ''}\n<i>To‘lovi Edutizim’ga kiritilmaydi · faqat naqd · 1 dars = oylik narx ÷ oydagi darslar · ustozga har yechilgan darsdan 50%</i>\n\n` +
    `👥 Aktiv: <b>${act.length}</b>${fz.length ? ` · ❄️ muzlatilgan: ${fz.length}` : ''}\n🔴 Qarzdor: <b>${deb.length}</b>${deb.length ? ` · ${sum(deb.reduce((a, x) => a - x.balance, 0))}` : ''}\n🟡 Balansi 1 darsga yetmaydi: <b>${low.length}</b>\n📅 To‘lov muddati: ⏰ o‘tgan <b>${over.length}</b> · 🟡 3 kun ichida <b>${due3.length}</b>${calls ? `\n📞 Menejerda ochiq vazifa: <b>${calls}</b>` : ''}\n\n` +
    `🗓 <b>Bu oy</b>\n💵 To‘lovlar (naqd): <b>${sum(t.sum)}</b> · ${t.n} ta\n📚 Davomatdan yechildi: <b>${sum(c.sum)}</b> · ${c.n} dars\n   👩‍🏫 Ustozlarga: ${sum(c.teacher)} · 🏫 Markazga: ${sum(c.center)}`;
  await send(chatId, text, { reply_markup: { inline_keyboard: [
    [ib('💰 To‘lov olish', 'ind:pay'), ib('➕ Yangi o‘quvchi', 'ind:new')],
    [ib('📋 Ro‘yxat', 'ind:ls'), ib(`🔴 Qarzdorlar${deb.length + low.length ? ` (${deb.length + low.length})` : ''}`, 'ind:db')],
    [ib(`📅 To‘lov muddati${over.length + due3.length ? ` (${over.length + due3.length})` : ''}`, 'ind:due')],
    [ib('📊 Oylik hisobot', 'ind:rep:m'), ib('📊 Excel', 'ind:xl')],
    [ib('🔍 Qidirish', 'ind:q:o'), ib('❄️ Muzlatilganlar', 'ind:fz'), ib('🗄 Arxiv', 'ind:arc')]
  ] } });
}
// Ro'yxat: mode o — karta, p — to'lov
async function indPick(chatId: number, mode: 'o' | 'p', kind: 'all' | 'debt' | 'frozen' | 'left' | 'due' = 'all', qtext = '') {
  const br = await indBr();
  let L = await indList({ branch: br, status: kind === 'left' ? 'left' : kind === 'frozen' ? 'frozen' : 'open' });
  if (kind === 'debt') L = L.filter(x => x.balance < x.price).sort((a, b) => a.balance - b.balance);
  if (kind === 'due') L = L.filter(x => x.status === 'active' && x.daysLeft <= 3).sort((a, b) => a.daysLeft - b.daysLeft);
  if (qtext) { const qn = qtext.toLowerCase(), qd = qtext.replace(/\D/g, ''); L = L.filter(x => String(x.full_name).toLowerCase().includes(qn) || String(x.group_name || '').toLowerCase().includes(qn) || (qd.length >= 4 && String(x.phone || '').replace(/\D/g, '').includes(qd))); }
  const title = qtext ? `🔍 <b>“${esc(qtext)}”</b>` : { all: mode === 'p' ? '💰 <b>To‘lov — o‘quvchini tanlang</b>' : '📋 <b>Individual o‘quvchilar</b>', debt: '🔴 <b>Qarzdorlar va balansi tugayotganlar</b>', due: '📅 <b>To‘lov muddati — o‘tgan va 3 kun ichida</b>', frozen: '❄️ <b>Muzlatilganlar</b>', left: '🗄 <b>Arxiv — ketganlar</b>' }[kind];
  const back = [ib('🔍 Qidirish', `ind:q:${mode}`), ib('⬅️ Individual', 'ind:h')];
  if (!L.length) return void send(chatId, `${title}\n\n${qtext ? 'Topilmadi.' : 'Ro‘yxat bo‘sh.'}`, { reply_markup: { inline_keyboard: [...(kind === 'all' && !qtext ? [[ib('➕ Yangi o‘quvchi', 'ind:new')]] : []), back] } });
  const shown = L.slice(0, 40);
  const lines = shown.map((x, i) => `${i + 1}. ${indDot(x)} <b>${esc(x.full_name)}</b>${x.group_name ? ` · 👥 ${esc(x.group_name)}` : ''} · ${esc(x.subject || '—')} · 👩‍🏫 ${esc(tn(x.teacher_name))}\n    ${indBal(x)} · oyiga ${sum(x.monthly_price)}\n    ${indDue(x, true)}`);
  const tot = kind === 'debt' ? `\n\n🔴 Jami qarz: <b>${sum(L.filter(x => x.balance < 0).reduce((a, x) => a - x.balance, 0))}</b>` : '';
  const more = L.length > shown.length ? `\n\n… yana ${L.length - shown.length} ta — 🔍 qidiruvdan foydalaning.` : '';
  await sendLong(chatId, `${title} · ${L.length} ta\n\n${lines.join('\n')}${tot}${more}`, { reply_markup: { inline_keyboard: [...pairs(shown.map(x => ib(`${indDot(x)} ${x.full_name.slice(0, 26)}`, `ind:${mode}:${x.id}`))), back] } });
}
async function indCard(chatId: number, id: number) {
  const x = await indOne(id);
  if (!x) return void send(chatId, '⚠️ O‘quvchi topilmadi.');
  if (!(await indCan(x))) return void send(chatId, '⛔ Bu o‘quvchi boshqa filialda.');
  const [{ data: P }, { data: Ls }] = await Promise.all([
    admin.from('crm_ind_payments').select('*').eq('student_id', id).order('paid_at', { ascending: false }).limit(6),
    admin.from('crm_ind_lessons').select('lesson_date,state,reason,charge').eq('student_id', id).is('cancelled_at', null).order('lesson_date', { ascending: false }).limit(10)
  ]);
  const st = x.status === 'left' ? ` · 🗄 ketgan${x.left_at ? ' ' + tsUz(x.left_at).slice(0, 10) : ''}` : x.status === 'frozen' ? ' · ❄️ muzlatilgan' : '';
  const text = `${indDot(x)} <b>${esc(x.full_name)}</b>${x.group_name ? ` · 👥 ${esc(x.group_name)}` : ''}${st}\n` +
    `📘 ${esc(x.subject || '—')} · 👩‍🏫 ${esc(tn(x.teacher_name))}${x.branch_name ? ` · 🏫 ${esc(x.branch_name)}` : ''}\n` + (x.phone ? `📱 ${esc(x.phone)}\n` : '') +
    `💲 Oyiga <b>${sum(x.monthly_price)}</b> · ${IND_DAYS_LBL[x.days as IndDays] || x.days}\n   Shu oy ${indMonthLessons(x.days, ymdNow())} dars → 1 dars <b>${sum(x.price)}</b> · ustozga ${x.pct}%\n\n` +
    `📅 O‘qishni boshlagan: <b>${dmyY(x.start)}</b>${x.start > ymdNow() ? ' · <i>hali boshlamagan</i>' : ''}\n${indDue(x)}\n` +
    `💰 ${indBal(x)}\n   to‘langan ${sum(x.paid)} − yechilgan ${sum(x.charged)} (${x.lessons} dars)` +
    (x.status === 'frozen' ? `\n❄️ Muzlatilgan${x.frozen_at ? ' ' + tsUz(x.frozen_at).slice(0, 10) : ''}${x.frozen_reason ? ` — ${esc(x.frozen_reason)}` : ''}\n<i>Ustoz “✅ Keldi” bossa — o‘zi ochiladi. Muzlatish to‘lov muddatini surmaydi — kerak bo‘lsa “🗓 Boshlash sanasi”ni o‘zgartiring.</i>` : '') +
    `\n\n<b>Davomat (oxirgi 10):</b>\n${(Ls || []).length ? (Ls || []).map((l: any) => `${IND_ST[l.state]?.i || '•'} ${dmyY(l.lesson_date).slice(0, 5)}${l.reason ? ` ${esc(l.reason)}` : ''} · ${Number(l.charge) ? sum(l.charge) : '<i>yechilmadi</i>'}`).join('\n') : '—'}` +
    `\n\n<b>To‘lovlar:</b>\n${(P || []).length ? (P || []).map((p: any) => `${p.cancelled_at ? '<s>' : ''}• ${tsUz(p.paid_at).slice(0, 10)} · <b>${sum(p.amount)}</b>${p.months ? ` (${indMo(p.months)})` : ''} · ${esc(p.by_name || '')}${p.cancelled_at ? `</s> ↩️ ${esc(p.cancel_reason || '')}` : ''}`).join('\n') : '—'}`;
  const kb = x.status === 'left'
    ? [[ib('♻️ Qaytarish (aktiv)', `ind:rv:${id}`)], [ib('⬅️ Individual', 'ind:h')]]
    : [[ib('💰 To‘lov olish', `ind:p:${id}`)],
      [ib('✏️ Oylik narx', `ind:pr:${id}`), ib('📅 Dars kunlari', `ind:dy:${id}`)],
      [ib('👩‍🏫 Ustoz', `ind:tc:${id}`), ib('👥 Guruh nomi', `ind:gn:${id}`)],
      [ib('🗓 Boshlash sanasi', `ind:sd0:${id}`)],
      [x.status === 'frozen' ? ib('▶️ Muzlatishni ochish', `ind:uf:${id}`) : ib('❄️ Muzlatish', `ind:fr:${id}`), ib('🚪 Ketdi', `ind:lv:${id}`)],
      [ib('↩️ To‘lovni bekor qilish', `ind:pc:${id}`), ib('⬅️ Individual', 'ind:h')]];
  await send(chatId, text.slice(0, 4000), { reply_markup: { inline_keyboard: kb } });
}

// ➕ Yangi o'quvchi: ism → telefon → fan → guruh (ixtiyoriy) → ustoz → oylik narx → dars kunlari → filial → tasdiq
async function indTeachers() {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,employee_id').eq('role', 'teacher').order('full_name');
  return (data || []).map((u: any) => ({ tg: Number(u.tg_id), name: tn(u.full_name || u.tg_id), emp: u.employee_id || null }));
}
async function indAskTeacher(chatId: number, filter = '') {
  const T = (await indTeachers()).filter(t => !filter || t.name.toLowerCase().includes(filter.toLowerCase()));
  if (!T.length) return void send(chatId, filter ? 'Bu ism bilan ustoz topilmadi — boshqacha yozing.' : '⚠️ Botda ro‘yxatdan o‘tgan ustoz yo‘q.');
  await send(chatId, `👩‍🏫 <b>Ustozni tanlang</b>${filter ? ` · “${esc(filter)}”` : ''}\n<i>Ustoz Markaz botida bo‘lishi kerak — davomatni u qiladi. Ro‘yxat uzun bo‘lsa, ismini yozing.</i>`, { reply_markup: { inline_keyboard: [...pairs(T.slice(0, 50).map(t => ib(t.name.slice(0, 30), `ind:nt:${t.tg}`))), [ib('❌ Bekor', 'x')]] } });
}
async function indAskDays(chatId: number, cb: string) {
  await send(chatId, '📅 <b>Dars kunlari</b> — 1 dars narxi shu bo‘yicha hisoblanadi (oylik ÷ oydagi dars kunlari):', { reply_markup: { inline_keyboard: [...(Object.keys(IND_DAYS) as IndDays[]).map(k => [ib(IND_DAYS_LBL[k], `${cb}${k}`)]), [ib('❌ Bekor', 'x')]] } });
}
// 🗓 O'qishni boshlash sanasi (yangi o'quvchi yoki kartadan o'zgartirish: d.mode === 'sd')
async function indAskStart(chatId: number, d: any, x?: any) {
  await setSession(chatId, 'ind_sd', d);
  const t = ymdNow(), t1 = ymdAddDays(t, 1);
  let nx: string | null = null;
  for (let i = 1; i <= 7 && !nx; i++) { const c = ymdAddDays(t, i); if (indDay(d.days || x?.days, c)) nx = c; }
  const rows: any[][] = [[ib(`Bugun ${dmyY(t).slice(0, 5)}`, `ind:sd:${t}`), ib(`Ertaga ${dmyY(t1).slice(0, 5)}`, `ind:sd:${t1}`)]];
  if (nx && nx !== t1) rows.push([ib(`Keyingi dars: ${WD_LONG[indWd(nx)].slice(0, 2)} ${dmyY(nx).slice(0, 5)}`, `ind:sd:${nx}`)]);
  rows.push([ib('❌ Bekor', x ? `ind:o:${x.id}` : 'x')]);
  const head = x ? `🗓 <b>${esc(x.full_name)}</b> — hozir: <b>${dmyY(x.start)}</b>\nYangi boshlash sanasi — to‘lov muddati shunga qarab suriladi.` : '🗓 <b>O‘qishni boshlash sanasi</b>\nOylik to‘lov shu kundan hisoblanadi (masalan 10.12 → 1 oy 10.01 gacha).';
  await send(chatId, `${head}\n\nTugmani bosing yoki sanani yozing: <code>15.12</code> yoki <code>15.12.2026</code>`, { reply_markup: { inline_keyboard: rows } });
}
async function indStartSet(chatId: number, d: any, ymd: string, from: any) {
  if (d?.mode !== 'sd') return indAskBranch(chatId, { ...d, start: ymd });
  await setSession(chatId, null);
  const x = await indOne(Number(d.id));
  if (!x || !(await indCan(x))) return void send(chatId, '⚠️ O‘quvchi topilmadi.', { reply_markup: menu() });
  if (x.start === ymd) { await send(chatId, 'ℹ️ Sana o‘zgarmadi.', { reply_markup: menu() }); return indCard(chatId, x.id); }
  await admin.from('crm_ind_students').update({ start_date: ymd, updated_at: new Date().toISOString() }).eq('id', x.id);
  await send(chatId, `✅ Boshlash sanasi: ${dmyY(x.start)} → <b>${dmyY(ymd)}</b>\n💳 To‘lov muddati: ${x.months > 0 ? `<b>${dmyY(indUntil(ymd, x.months))}</b> gacha` : 'to‘lov qilinmagan'}`, { reply_markup: menu() });
  if (x.teacher_tg) await send(x.teacher_tg, `🗓 <b>${esc(x.full_name)}</b> — o‘qishni boshlash sanasi: <b>${dmyY(ymd)}</b>`).catch(() => {});
  void from;
  return indCard(chatId, x.id);
}
async function indAskBranch(chatId: number, d: any) {
  const br = await indBr();
  const brs = await finBranches();
  if (br || brs.length <= 1) { const b = brs.find(x => x.id === br) || (br ? null : brs[0]); return indNewConfirm(chatId, { ...d, branch_id: b?.id || br || null, branch_name: b ? brShort(b.name) : null }); }
  await setSession(chatId, 'ind_br', d);
  await send(chatId, '🏫 Qaysi filial?', { reply_markup: { inline_keyboard: [...brs.map(b => [ib(brShort(b.name), `ind:nb:${b.id}`)]), [ib('❌ Bekor', 'x')]] } });
}
async function indNewConfirm(chatId: number, d: any) {
  await setSession(chatId, 'ind_ok', d);
  const c = indMonthLessons(d.days, ymdNow());
  await send(chatId, `👤 <b>Yangi individual o‘quvchi — tekshiring</b>\n\n👤 ${esc(d.name)}${d.group ? ` · 👥 ${esc(d.group)}` : ''}\n📱 ${esc(d.phone || '—')}\n📘 ${esc(d.subject)}\n👩‍🏫 ${esc(d.tName)}\n💲 Oyiga <b>${sum(d.price)}</b> · ${IND_DAYS_LBL[d.days as IndDays]}\n   shu oy ${c} dars → 1 dars ≈ <b>${sum(c ? Math.round(d.price / c) : 0)}</b> · ustozga 50%\n🗓 Boshlaydi: <b>${dmyY(d.start || ymdNow())}</b> · 1 oylik to‘lov → ${dmyY(indUntil(d.start || ymdNow(), 1))} gacha${d.branch_name ? `\n🏫 ${esc(d.branch_name)}` : ''}\n\n<i>To‘lovi Edutizim’ga kiritilmaydi. Saqlagach ustozga xabar boradi.</i>`, { reply_markup: { inline_keyboard: [[ib('✅ Saqlash', 'ind:ns')], [ib('❌ Bekor', 'x')]] } });
}
async function indNewSave(chatId: number, d: any, from: any) {
  await setSession(chatId, null);
  const { data: dup } = await admin.from('crm_ind_students').select('id').neq('status', 'left').eq('full_name', d.name).eq('teacher_tg', d.tTg).limit(1);
  if (dup?.length) { await send(chatId, 'ℹ️ Bu o‘quvchi shu ustozda allaqachon bor.', { reply_markup: menu() }); return indCard(chatId, dup[0].id); }
  const { data: x, error } = await admin.from('crm_ind_students').insert({
    full_name: d.name, phone: d.phone || null, subject: d.subject, group_name: d.group || null, teacher_tg: d.tTg, teacher_id: d.tEmp || null, teacher_name: d.tName,
    monthly_price: d.price, days: d.days, start_date: d.start || ymdNow(), teacher_pct: 50, branch_id: d.branch_id || null, branch_name: d.branch_name || null, status: 'active', created_by: whoOf(from), created_by_tg: from?.id || null
  }).select('*').single();
  if (error || !x) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error?.message || '')}`, { reply_markup: menu() });
  await send(chatId, `✅ <b>${esc(x.full_name)}</b> qo‘shildi. Endi “💰 To‘lov olish” — naqd to‘lovni hisobiga kiriting.`, { reply_markup: menu() });
  if (x.teacher_tg) await send(x.teacher_tg, `👤 <b>Sizga individual o‘quvchi biriktirildi</b>\n\n👤 ${esc(x.full_name)}${x.group_name ? ` · 👥 ${esc(x.group_name)}` : ''} · 📘 ${esc(x.subject || '')}\n📅 ${IND_DAYS_LBL[x.days as IndDays]}\n🗓 Boshlanish: <b>${dmyY(x.start_date || ymdNow())}</b>\n\nHar darsda pastdagi “${B_INDT}” tugmasi orqali davomat qiling: ✅ keldi · 🟡 sababli · 🔴 sababsiz. Har o‘tilgan darsdan ulushingiz (50%) hisoblanadi.`, { reply_markup: await indTeacherMenu(x.teacher_id) }).catch(() => {});
  return indCard(chatId, x.id);
}

// 💰 To'lov (naqd, o'quvchi hisobiga)
async function indPayAsk(chatId: number, id: number) {
  const x = await indOne(id);
  if (!x || x.status === 'left') return void send(chatId, '⚠️ O‘quvchi topilmadi yoki arxivda.');
  if (!(await indCan(x))) return void send(chatId, '⛔ Bu o‘quvchi boshqa filialda.');
  const debt = x.balance < 0 ? -x.balance : 0, m = x.monthly_price;
  const opts: [string, number][] = [];
  if (m) opts.push([`💵 1 oy — ${sum(m)}`, m]);
  if (debt) { opts.push([`🔴 Qarzni yopish — ${sum(debt)}`, debt]); if (m) opts.push([`🔴 Qarz + 1 oy — ${sum(debt + m)}`, debt + m]); }
  if (m) opts.push([`💵 2 oy — ${sum(2 * m)}`, 2 * m]);
  await send(chatId, `💰 <b>To‘lov · ${esc(x.full_name)}</b>\n💲 Oyiga ${sum(m)} · hozir ${indBal(x)}\n${indDue(x)}\n\nQancha naqd oldingiz?`, { reply_markup: { inline_keyboard: [...opts.map(([t, a]) => [ib(t, `ind:pa:${id}:${a}`)]), [ib('✍️ Boshqa summa', `ind:po:${id}`), ib('❌ Bekor', 'x')]] } });
}
async function indPayConfirm(chatId: number, id: number, amount: number) {
  const x = await indOne(id);
  if (!x || x.status === 'left' || !(await indCan(x))) return void send(chatId, '⚠️ O‘quvchi topilmadi.');
  if (!(amount >= 1000 && amount <= 200_000_000)) return void send(chatId, '⚠️ Summa noto‘g‘ri.');
  const after = x.balance + amount;
  const dueLn = x.monthly_price > 0 ? `\n💳 Muddat: ${x.months > 0 ? dmyY(x.until) : 'to‘lov qilinmagan'} → <b>${dmyY(indUntil(x.start, x.months + amount / x.monthly_price))}</b> gacha (+${indMo(amount / x.monthly_price)})` : '';
  await setSession(chatId, 'ind_pay', { id, amount });
  await send(chatId, `💰 <b>Tasdiqlang · ${esc(x.full_name)}</b>\n\n💵 Naqd: <b>${sum(amount)}</b>\n📊 Hisob: ${indBal(x)} → ${after < 0 ? `🔴 qarz <b>${sum(-after)}</b>` : `<b>${sum(after)}</b>${x.price ? ` (~${Math.floor(after / x.price)} dars)` : ''}`}${dueLn}\n\n<i>Edutizim’ga kiritilmaydi. Ustoz ulushi darslar o‘tilganda hisoblanadi.</i>`, { reply_markup: { inline_keyboard: [[ib('✅ Naqd olindi — saqlash', `ind:pk:${id}`)], [ib('❌ Bekor', 'x')]] } });
}
async function indPaySave(chatId: number, id: number, s: Session, from: any) {
  if (s.step !== 'ind_pay' || Number(s.data?.id) !== id) return void send(chatId, 'ℹ️ Bu tasdiq eskirgan — to‘lovni qaytadan oching.', { reply_markup: menu() });
  const amount = Number(s.data.amount) || 0;
  await setSession(chatId, null);
  const x = await indOne(id);
  if (!x || x.status === 'left' || !(await indCan(x))) return void send(chatId, '⚠️ O‘quvchi topilmadi.', { reply_markup: menu() });
  // Takroriy bosish: 2 daqiqa ichida xuddi shu summa
  const { data: dup } = await admin.from('crm_ind_payments').select('id').eq('student_id', id).eq('amount', amount).is('cancelled_at', null).gte('paid_at', new Date(Date.now() - 120_000).toISOString()).limit(1);
  if (dup?.length) return void send(chatId, `ℹ️ Bu to‘lov allaqachon saqlangan (#${dup[0].id}).`, { reply_markup: menu() });
  const months = x.monthly_price > 0 ? Math.round(amount / x.monthly_price * 10000) / 10000 : null;
  const { data: p, error } = await admin.from('crm_ind_payments').insert({ student_id: id, amount, months, branch_id: x.branch_id, by_name: whoOf(from), by_tg: from?.id || null }).select('*').single();
  if (error || !p) return void send(chatId, `⚠️ Saqlanmadi: ${esc(error?.message || '')}`, { reply_markup: menu() });
  const mo2 = x.months + (months || 0), until2 = indUntil(x.start, mo2);
  const y = { ...x, balance: x.balance + amount, months: mo2, until: until2, daysLeft: ymdDiff(until2, ymdNow()) };
  await send(chatId, `✅ <b>To‘lov saqlandi</b> #${p.id}\n👤 ${esc(x.full_name)}\n💵 <b>${sum(amount)}</b> (naqd)${months ? ` = ${indMo(months)}` : ''}\n📊 Endi: ${indBal(y)}\n${indDue(y)}\n🕐 ${tsUz(p.paid_at)} · ${esc(p.by_name || '')}`, { reply_markup: { inline_keyboard: [[ib('👤 Karta', `ind:o:${id}`), ib('↩️ Bekor qilish', `ind:pc1:${p.id}`)], [ib('⬅️ Individual', 'ind:h')]] } });
}
async function indPayList(chatId: number, id: number) {
  const { data: P } = await admin.from('crm_ind_payments').select('id,amount,paid_at').eq('student_id', id).is('cancelled_at', null).order('paid_at', { ascending: false }).limit(6);
  if (!P?.length) return void send(chatId, 'ℹ️ Bekor qilinadigan to‘lov yo‘q.');
  await send(chatId, '↩️ Qaysi to‘lovni bekor qilasiz?', { reply_markup: { inline_keyboard: [...P.map((p: any) => [ib(`${tsUz(p.paid_at)} · ${sum(p.amount)}`, `ind:pc1:${p.id}`)]), [ib('⬅️ Karta', `ind:o:${id}`)]] } });
}
async function indPayCancelAsk(chatId: number, pid: number) {
  const { data: p } = await admin.from('crm_ind_payments').select('*').eq('id', pid).maybeSingle();
  if (!p || p.cancelled_at) return void send(chatId, 'ℹ️ To‘lov topilmadi yoki allaqachon bekor qilingan.');
  const x = await indOne(Number(p.student_id));
  if (x && !(await indCan(x))) return void send(chatId, '⛔ Bu o‘quvchi boshqa filialda.');
  if (role() !== 'top' && tsUz(p.paid_at).slice(0, 10) !== dmyY(ymdNow())) return void send(chatId, '⛔ Moliyachi to‘lovni faqat olingan kuni bekor qila oladi. Eski to‘lovni top menejer bekor qiladi.');
  await setSession(chatId, 'ind_pcr', { pid });
  await send(chatId, `↩️ <b>To‘lovni bekor qilish</b> #${pid}\n👤 ${esc(x?.full_name || '')} · ${sum(p.amount)} · ${tsUz(p.paid_at)}\n\nSababini yozing:`, { reply_markup: CANCEL_KB });
}
async function indPayCancel(chatId: number, pid: number, reason: string, from: any) {
  await setSession(chatId, null);
  const { data: u } = await admin.from('crm_ind_payments').update({ cancelled_at: new Date().toISOString(), cancelled_by: whoOf(from), cancel_reason: reason.slice(0, 200) }).eq('id', pid).is('cancelled_at', null).select('*');
  const p = u?.[0];
  if (!p) return void send(chatId, 'ℹ️ Allaqachon bekor qilingan.', { reply_markup: menu() });
  await send(chatId, `↩️ To‘lov #${pid} bekor qilindi (${sum(p.amount)}).`, { reply_markup: menu() });
  if (role() !== 'top') await notifyTops(`↩️ <b>Individual to‘lov bekor qilindi</b> #${pid} · ${sum(p.amount)}\n👤 ${esc(whoOf(from))}: ${esc(reason.slice(0, 200))}`, {}, from?.id).catch(() => {});
  return indCard(chatId, Number(p.student_id));
}
async function indSetStatus(chatId: number, id: number, st: 'active' | 'frozen' | 'left', from: any, why = '') {
  const x = await indOne(id);
  if (!x || !(await indCan(x))) return void send(chatId, '⚠️ O‘quvchi topilmadi.');
  const now = new Date().toISOString();
  const upd: Record<string, unknown> = { status: st, updated_at: now };
  if (st === 'frozen') Object.assign(upd, { frozen_at: now, frozen_reason: why || `Qo‘lda: ${whoOf(from)}`, frozen_lesson: null });
  if (st === 'active') Object.assign(upd, { frozen_at: null, frozen_reason: null, frozen_lesson: null, left_at: null });
  if (st === 'left') Object.assign(upd, { left_at: now });
  await admin.from('crm_ind_students').update(upd).eq('id', id);
  const msg = { active: '▶️ Aktiv — davomat va yechilish davom etadi', frozen: '❄️ Muzlatildi — darslar yechilmaydi', left: '🚪 Ketdi — arxivga olindi' }[st];
  if (x.teacher_tg && x.status !== st) {
    // Oxirgi o'quvchisi ketsa — tugma menyudan olinadi; arxivdan qaytsa — qaytadi
    const kbd = st === 'left' ? (await indHas(Number(x.teacher_tg)) ? null : await indTeacherMenu(x.teacher_id, false)) : x.status === 'left' ? await indTeacherMenu(x.teacher_id) : null;
    await send(x.teacher_tg, `👤 <b>${esc(x.full_name)}</b> — ${msg}.`, kbd ? { reply_markup: kbd } : {}).catch(() => {});
  }
  return indCard(chatId, id);
}

// 📊 Oylik hisobot — ustozlar bo'yicha
async function indReport(chatId: number, p: 'm' | 'pm') {
  await typing(chatId);
  const br = await indBr();
  const from = new Date(monthStartIso(p === 'm' ? 0 : 1)).getTime(), to = p === 'm' ? Date.now() : new Date(monthStartIso(0)).getTime() - 1;
  const [P, Lz, S] = await Promise.all([
    indRows('crm_ind_payments', 'amount', q => { const x = q.is('cancelled_at', null).gte('paid_at', new Date(from).toISOString()).lte('paid_at', new Date(to).toISOString()); return br ? x.eq('branch_id', br) : x; }),
    indRows('crm_ind_lessons', 'student_id,state,charge,teacher_share,center_share,teacher_tg,teacher_name', q => { const x = q.is('cancelled_at', null).gte('lesson_date', ymdOf(from)).lte('lesson_date', ymdOf(to)); return br ? x.eq('branch_id', br) : x; }),
    indList({ branch: br, status: 'open' })
  ]);
  type Row = { name: string; st: Set<number>; c: number; e: number; u: number; sum: number; t: number; m: number };
  const T = new Map<string, Row>();
  const get = (tg: unknown, name: unknown) => { const k = String(tg || name || '—'); if (!T.has(k)) T.set(k, { name: tn(name), st: new Set(), c: 0, e: 0, u: 0, sum: 0, t: 0, m: 0 }); return T.get(k)!; };
  S.forEach(x => get(x.teacher_tg, x.teacher_name).st.add(x.id));
  Lz.forEach((l: any) => { const r = get(l.teacher_tg, l.teacher_name); r[l.state === 'came' ? 'c' : l.state === 'excused' ? 'e' : 'u']++; r.sum += Number(l.charge) || 0; r.t += Number(l.teacher_share) || 0; r.m += Number(l.center_share) || 0; });
  const rows = [...T.values()].sort((a, b) => b.sum - a.sum);
  const tot = rows.reduce((a, r) => ({ c: a.c + r.c, e: a.e + r.e, u: a.u + r.u, sum: a.sum + r.sum, t: a.t + r.t, m: a.m + r.m }), { c: 0, e: 0, u: 0, sum: 0, t: 0, m: 0 });
  const mo = new Date(from + TZ);
  const text = `📊 <b>Individual · ${OY_UZ[mo.getUTCMonth()]} ${mo.getUTCFullYear()}</b> (${dmy(from)}–${dmy(to)})${await brTitle(br)}\n\n` +
    `💵 To‘lovlar (naqd): <b>${sum(P.reduce((a, x) => a + (Number(x.amount) || 0), 0))}</b> · ${P.length} ta\n📚 Darslar: <b>${Lz.length}</b> (✅ ${tot.c} · 🟡 ${tot.e} · 🔴 ${tot.u}) · yechildi <b>${sum(tot.sum)}</b>\n👩‍🏫 Ustozlarga: <b>${sum(tot.t)}</b> · 🏫 Markazga: <b>${sum(tot.m)}</b>\n\n` +
    (rows.length ? `<b>Ustozlar bo‘yicha</b> (ulush — yechilgan darslardan):\n` + rows.map((r, i) => `${i + 1}. <b>${esc(r.name)}</b> — 👥 ${r.st.size} · 📚 ${r.c + r.e + r.u} (✅${r.c} 🟡${r.e} 🔴${r.u})\n    yechildi ${sum(r.sum)} · ulush <b>${sum(r.t)}</b> · markaz ${sum(r.m)}`).join('\n') : '<i>Bu oyda davomat yo‘q.</i>');
  await sendLong(chatId, text, { reply_markup: { inline_keyboard: [[ib((p === 'm' ? '• ' : '') + 'Bu oy', 'ind:rep:m'), ib((p === 'pm' ? '• ' : '') + 'O‘tgan oy', 'ind:rep:pm')], [ib('📊 Excel', 'ind:xl'), ib('⬅️ Individual', 'ind:h')]] } });
}
async function indExcel(chatId: number) {
  await tg(await token(), 'sendChatAction', { chat_id: chatId, action: 'upload_document' }).catch(() => {});
  const br = await indBr();
  const S = await indList({ branch: br, status: 'all' });
  const sIds = new Set(S.map(x => x.id)), nameOf = new Map(S.map(x => [x.id, x.full_name]));
  const [P, Lz] = await Promise.all([indRows('crm_ind_payments', '*', q => br ? q.eq('branch_id', br) : q), indRows('crm_ind_lessons', '*', q => br ? q.eq('branch_id', br) : q)]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(S.map((x, i) => ({ '№': i + 1, 'O‘quvchi': x.full_name, 'Guruh': x.group_name || '', 'Telefon': x.phone || '', 'Fan': x.subject || '', 'Ustoz': tn(x.teacher_name), 'Filial': x.branch_name || '', 'Oylik narx': x.monthly_price, 'Dars kunlari': IND_DAYS_LBL[x.days as IndDays] || x.days, 'Boshlagan': dmyY(x.start), 'To‘langan (gacha)': x.months > 0 ? dmyY(x.until) : 'to‘lanmagan', 'Qolgan kun': x.daysLeft, 'To‘langan oy': x.months, '1 dars (shu oy)': x.price, 'To‘langan': x.paid, 'Yechilgan': x.charged, 'Balans': x.balance, 'Darslar': x.lessons, 'Holat': x.status === 'left' ? 'Ketgan' : x.status === 'frozen' ? 'Muzlatilgan' : 'Aktiv', 'Qo‘shilgan': tsUz(x.created_at) }))), 'O‘quvchilar');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(P.sort((a, b) => String(b.paid_at).localeCompare(String(a.paid_at))).map((p: any) => ({ '#': p.id, 'Sana': tsUz(p.paid_at), 'O‘quvchi': nameOf.get(Number(p.student_id)) || p.student_id, 'Summa': Number(p.amount), 'Oy': p.months != null ? Number(p.months) : '', 'Kim oldi': p.by_name || '', 'Bekor': p.cancelled_at ? `${tsUz(p.cancelled_at)} · ${p.cancelled_by || ''} · ${p.cancel_reason || ''}` : '' }))), 'To‘lovlar');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(Lz.filter((l: any) => sIds.has(Number(l.student_id))).sort((a, b) => String(b.lesson_date).localeCompare(String(a.lesson_date))).map((l: any) => ({ 'Sana': dmyY(l.lesson_date), 'O‘quvchi': nameOf.get(Number(l.student_id)) || '', 'Davomat': IND_ST[l.state]?.l || l.state, 'Sabab': l.reason || '', 'Yechildi': Number(l.charge), 'Ustoz ulushi': Number(l.teacher_share), 'Markaz ulushi': Number(l.center_share), 'Ustoz': tn(l.teacher_name), 'Belgilangan': tsUz(l.created_at), 'Bekor': l.cancelled_at ? tsUz(l.cancelled_at) : '' }))), 'Davomat');
  await xlsxSend(chatId, wb, `Individual_${ymdNow()}.xlsx`, `📊 <b>Individual o‘quvchilar</b> · ${S.length} o‘quvchi · ${P.length} to‘lov · ${Lz.length} dars`);
}

// ---------- 👩‍🏫 Ustoz: davomat ----------
async function indTeacherView(chatId: number, from: any, day?: string, note = '') {
  const tgId = Number(from?.id || chatId);
  const d = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : ymdNow();
  const L = await indList({ teacherTg: tgId, status: 'open' });
  if (!L.length) return void send(chatId, `${note ? note + '\n\n' : ''}👤 Sizga biriktirilgan individual o‘quvchi yo‘q.`, { reply_markup: menu() });
  const [{ data: M }, Sh] = await Promise.all([
    admin.from('crm_ind_lessons').select('id,student_id,state,reason,created_at').eq('lesson_date', d).in('student_id', L.map(x => x.id)).is('cancelled_at', null),
    indRows('crm_ind_lessons', 'teacher_share', q => q.eq('teacher_tg', tgId).is('cancelled_at', null).gte('lesson_date', ymdOf(new Date(monthStartIso(0)).getTime())))
  ]);
  const mk = new Map((M || []).map((l: any) => [Number(l.student_id), l]));
  const share = Sh.reduce((a, l) => a + (Number(l.teacher_share) || 0), 0);
  const sorted = [...L].sort((a, b) => String(a.group_name || '~').localeCompare(String(b.group_name || '~')) || a.full_name.localeCompare(b.full_name));
  const lines: string[] = [];
  const kb: any[][] = [];
  let grp: string | null = null;
  for (const x of sorted) {
    if ((x.group_name || '') !== grp) { grp = x.group_name || ''; if (grp) lines.push(`\n👥 <b>${esc(grp)}</b>`); }
    const l: any = mk.get(x.id), notYet = !l && x.start > d;
    const tag = x.status === 'frozen' ? ' · ❄️ muzlatilgan' : x.daysLeft < 0 ? ' · ⏰ to‘lov muddati o‘tgan' : x.balance < 0 ? ' · 🔴 to‘lov kechikkan' : '';
    lines.push(`${l ? IND_ST[l.state].i : notYet ? '⏳' : indDay(x.days, d) ? '⬜️' : '▫️'} <b>${esc(x.full_name)}</b> · ${esc(x.subject || '')}${tag}${l ? ` — ${IND_ST[l.state].l}${l.reason ? ` (${esc(l.reason)})` : ''}` : notYet ? ` — <i>${dmyY(x.start).slice(0, 5)} dan boshlaydi</i>` : indDay(x.days, d) ? '' : ' — <i>dars kuni emas</i>'}`);
    if (l) kb.push([ib(`↩️ ${x.full_name.slice(0, 22)} — ${IND_ST[l.state].l} (bekor)`, `ind:tu1:${l.id}`)]);
    else if (!notYet) kb.push([ib(`✅ ${x.full_name.slice(0, 24)}`, `ind:ta:${x.id}:c:${d}`), ib('🟡', `ind:ta:${x.id}:e:${d}`), ib('🔴', `ind:ta:${x.id}:u:${d}`)]);
  }
  kb.push([ib('📅 Boshqa kun', 'ind:td'), ib('🔄 Yangilash', `ind:tv:${d}`)]);
  const text = `${note ? note + '\n\n' : ''}👤 <b>Individual davomat</b> · ${WD_LONG[indWd(d)]}, ${dmyY(d)}${d === ymdNow() ? ' (bugun)' : ''}\n💵 Bu oy ulushingiz: <b>${sum(share)}</b>\n${lines.join('\n')}\n\n<i>✅ keldi · 🟡 kelmadi (sababli) · 🔴 sababsiz. Har belgida o‘quvchi hisobidan 1 dars puli yechiladi, sizga 50%.</i>`;
  await send(chatId, text.slice(0, 4000), { reply_markup: { inline_keyboard: kb } });
}
async function indPickDay(chatId: number) {
  const days = Array.from({ length: 8 }, (_, i) => ymdBack(i));
  await send(chatId, '📅 Qaysi kun davomatini belgilaysiz? (oxirgi 7 kun)', { reply_markup: { inline_keyboard: [...pairs(days.map((d, i) => ib(`${i === 0 ? 'Bugun' : WD_LONG[indWd(d)].slice(0, 3)} ${dmyY(d).slice(0, 5)}`, `ind:tv:${d}`))), [ib('❌ Bekor', 'x')]] } });
}
async function indAskReason(chatId: number, id: number, d: string) {
  await send(chatId, '🟡 Kelmaslik sababi?', { reply_markup: { inline_keyboard: [...pairs(IND_RSN.map((r, i) => ib(r, `ind:tr:${id}:${d}:${i}`))), [ib('✍️ Boshqa sabab', `ind:tr:${id}:${d}:o`), ib('⬅️ Orqaga', `ind:tv:${d}`)]] } });
}
async function indMark(chatId: number, id: number, d: string, state: 'came' | 'excused' | 'unexcused', reason: string | null, from: any) {
  const tgId = Number(from?.id || chatId);
  const x = await indOne(id);
  if (!x || x.status === 'left' || Number(x.teacher_tg) !== tgId) return void send(chatId, '⚠️ Bu o‘quvchi sizga biriktirilmagan.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > ymdNow() || d < ymdBack(7)) return void send(chatId, '⚠️ Faqat oxirgi 7 kun davomatini belgilash mumkin.');
  if (d < x.start) return void send(chatId, `⏳ <b>${esc(x.full_name)}</b> o‘qishni ${dmyY(x.start)} dan boshlaydi — undan oldingi kunga davomat qo‘yilmaydi.`);
  const price = indPrice(x, d);
  if (!price) return void send(chatId, '⚠️ Bu o‘quvchining oylik narxi kiritilmagan — moliyachiga ayting.');
  // Ketma-ket qoldirishlar (shu darsdan oldingilar)
  const { data: prev } = await admin.from('crm_ind_lessons').select('state').eq('student_id', id).is('cancelled_at', null).lt('lesson_date', d).order('lesson_date', { ascending: false }).limit(5);
  let k = 0;
  if (state !== 'came') { k = 1; for (const l of prev || []) { if (l.state === 'came') break; k++; } }
  const frozen = x.status === 'frozen';
  const charge = state === 'came' ? price : frozen || k >= 3 ? 0 : price;
  const sh = indShare(charge, x.pct);
  const { data: les, error } = await admin.from('crm_ind_lessons').insert({ student_id: id, lesson_date: d, state, reason: reason?.slice(0, 120) || null, charge, teacher_share: sh.teacher, center_share: sh.center, teacher_tg: tgId, teacher_name: x.teacher_name, branch_id: x.branch_id, by_name: whoOf(from) }).select('id').single();
  if (error || !les) return indTeacherView(chatId, from, d, error?.code === '23505' ? `ℹ️ <b>${esc(x.full_name)}</b> — ${dmyY(d)} allaqachon belgilangan. Xato bo‘lsa “↩️ bekor” qilib qayta belgilang.` : `⚠️ ${esc(error?.message || 'Saqlanmadi')}`);
  const after = x.balance - charge;
  const y = { ...x, balance: after };
  const notes: string[] = [`${IND_ST[state].i} <b>${esc(x.full_name)}</b> · ${dmyY(d)} — ${IND_ST[state].l}${charge ? '' : ' (yechilmadi)'}`];
  const head = `👤 ${esc(x.full_name)}${x.group_name ? ` · 👥 ${esc(x.group_name)}` : ''} · 📘 ${esc(x.subject || '')}\n👩‍🏫 ${esc(tn(x.teacher_name))}`;
  if (state === 'came' && frozen) {
    await admin.from('crm_ind_students').update({ status: 'active', frozen_at: null, frozen_reason: null, frozen_lesson: null, updated_at: new Date().toISOString() }).eq('id', id);
    notes.push('▶️ Muzlatish ochildi — o‘quvchi qaytdi.');
    await indNotifyFin(x, `▶️ <b>Individual: o‘quvchi qaytdi</b>\n${head}\nMuzlatish ochildi, darslar yana yechiladi.`, { inline_keyboard: [[ib('👤 Karta', `ind:o:${id}`)]] });
  }
  if (state !== 'came' && !frozen) {
    const why =`${IND_ST[state].i} ${dmyY(d).slice(0, 5)} — ${IND_ST[state].l}${reason ? ` (${esc(reason)})` : ''}`;
    if (k === 1 && state === 'unexcused') { await indCallCreate(x, 'unexcused', les.id, why); notes.push('📞 Menejerga qo‘ng‘iroq vazifasi yuborildi.'); }
    if (k === 2) { await indCallCreate(x, 'streak2', les.id, `Ketma-ket 2 dars qoldirdi, oxirgisi: ${why}\n⚠️ Keyingi dars ham qoldirilsa, hisob avtomatik muzlatiladi (pul yechilmaydi).`); notes.push('📞 Ketma-ket 2 dars — menejer aniqlashtiradi.'); }
    if (k >= 3 && !frozen) {
      await admin.from('crm_ind_students').update({ status: 'frozen', frozen_at: new Date().toISOString(), frozen_reason: `Ketma-ket ${k} dars qoldirdi`, frozen_lesson: les.id, updated_at: new Date().toISOString() }).eq('id', id);
      await indCallCreate(x, 'frozen', les.id, `Ketma-ket ${k} dars qoldirdi, oxirgisi: ${why}\nShu darsdan pul yechilmadi. O‘quvchi kelsa (✅) — o‘zi ochiladi.`);
      notes.push('❄️ Ketma-ket 3-dars — hisob muzlatildi, pul yechilmaydi.');
    }
  }
  // Balans chegaralari: 🟡 1 darsga yetmay qoldi / 🔴 qarzga o'tdi
  if (charge && x.balance >= 0 && after < 0) await indNotifyFin(y, `🔴 <b>Individual: qarzdor bo‘ldi</b>\n${head}\n💰 Hisob: qarz <b>${sum(-after)}</b> · oyiga ${sum(x.monthly_price)}\n${indDue(x)}`, { inline_keyboard: [[ib('💰 To‘lov olish', `ind:p:${id}`), ib('👤 Karta', `ind:o:${id}`)]] });
  else if (charge && x.balance >= 2 * price && after < 2 * price && after >= 0) await indNotifyFin(y, `🟡 <b>Individual: balans tugayapti</b>\n${head}\n💰 Qoldi: <b>${sum(after)}</b> (~${Math.floor(after / price)} dars) — keyingi oy to‘lovini eslating.\n${indDue(x)}`, { inline_keyboard: [[ib('💰 To‘lov olish', `ind:p:${id}`), ib('👤 Karta', `ind:o:${id}`)]] });
  return indTeacherView(chatId, from, d, notes.join('\n'));
}
async function indUndo(chatId: number, lid: number, from: any) {
  const tgId = Number(from?.id || chatId);
  const { data: l } = await admin.from('crm_ind_lessons').select('*').eq('id', lid).maybeSingle();
  if (!l || l.cancelled_at) return indTeacherView(chatId, from, l?.lesson_date, 'ℹ️ Bu belgi allaqachon bekor qilingan.');
  if (Number(l.teacher_tg) !== tgId && role() !== 'top') return void send(chatId, '⛔ Faqat o‘zingiz qo‘ygan belgini bekor qila olasiz.');
  if (Date.now() - new Date(l.created_at).getTime() > 86400_000 && role() !== 'top') return indTeacherView(chatId, from, l.lesson_date, '⛔ 24 soatdan oshgan belgini faqat top menejer bekor qiladi.');
  await admin.from('crm_ind_lessons').update({ cancelled_at: new Date().toISOString() }).eq('id', lid).is('cancelled_at', null);
  // Shu belgi muzlatgan bo'lsa — muzlatish qaytariladi
  await admin.from('crm_ind_students').update({ status: 'active', frozen_at: null, frozen_reason: null, frozen_lesson: null, updated_at: new Date().toISOString() }).eq('id', l.student_id).eq('status', 'frozen').eq('frozen_lesson', lid);
  return indTeacherView(chatId, from, l.lesson_date, `↩️ ${dmyY(l.lesson_date)} belgisi bekor qilindi${Number(l.charge) ? ` — ${sum(l.charge)} hisobga qaytdi` : ''}. Qayta belgilang.`);
}
// 🔔 Kechki eslatma (finTick, 19:30): dars kuni bo'lib belgilanmagan individual darslar — ustozga
async function indRemind() {
  const d = ymdNow();
  const due = (await indList({ status: 'active' })).filter(x => x.teacher_tg && indDay(x.days, d) && x.start <= d);
  if (!due.length) return { due: 0 };
  const { data: M } = await admin.from('crm_ind_lessons').select('student_id').eq('lesson_date', d).is('cancelled_at', null).in('student_id', due.map(x => x.id));
  const done = new Set((M || []).map((l: any) => Number(l.student_id)));
  const by = new Map<number, any[]>();
  due.filter(x => !done.has(x.id)).forEach(x => by.set(Number(x.teacher_tg), [...(by.get(Number(x.teacher_tg)) || []), x]));
  let sent = 0;
  for (const [t, xs] of by) {
    const r = await send(t, `🔔 <b>Individual davomat</b> — bugun belgilanmagan:\n${xs.map(x => `• ${esc(x.full_name)}`).join('\n')}\n\nDars bo‘lgan bo‘lsa belgilang — o‘quvchi hisobidan shu bo‘yicha yechiladi.`, { reply_markup: { inline_keyboard: [[ib('👤 Davomatni ochish', `ind:tv:${d}`)]] } }).catch(() => null);
    if (r?.ok) sent++;
  }
  return { due: due.length, unmarked: [...by.values()].flat().length, sent };
}

// 📅 09:00 (finTick) — to'lov muddati: moliyachiga ro'yxat (o'tgan + 3 kun ichida), ustozga 3 kun oldin / shu kuni / 3 kun o'tganda (summasiz)
async function indDueRemind(onlyIds?: number[]) {
  let L = (await indList({ status: 'active' })).filter(x => x.daysLeft <= 3);
  if (onlyIds) L = L.filter(x => onlyIds.includes(x.id));
  const res = { due3: L.filter(x => x.daysLeft >= 0).length, overdue: L.filter(x => x.daysLeft < 0).length, fin: 0, teacher: 0 };
  if (!L.length) return res;
  const cache = new Map<string, string[]>(), byFin = new Map<string, any[]>();
  for (const x of L) {
    const k = String(x.branch_id || '');
    if (!cache.has(k)) cache.set(k, await indFinIds(x));
    for (const id of cache.get(k)!) byFin.set(id, [...(byFin.get(id) || []), x]);
  }
  for (const [id, xs0] of byFin) {
    const xs = [...xs0].sort((a, b) => a.daysLeft - b.daysLeft), o = xs.filter(x => x.daysLeft < 0).length;
    const text = `📅 <b>Individual · to‘lov muddati</b>\n⏰ Muddati o‘tgan: <b>${o}</b> · 🟡 3 kun ichida: <b>${xs.length - o}</b>\n\n` +
      xs.slice(0, 15).map((x, i) => `${i + 1}. <b>${esc(x.full_name)}</b> · 👩‍🏫 ${esc(tn(x.teacher_name))}\n    ${indDue(x, true)} · ${indBal(x)}`).join('\n') + (xs.length > 15 ? `\n… yana ${xs.length - 15} ta` : '');
    const r = await send(id, text, { reply_markup: { inline_keyboard: [...pairs(xs.slice(0, 6).map(x => ib(`💰 ${x.full_name.slice(0, 22)}`, `ind:p:${x.id}`))), [ib('📅 Ro‘yxatni ochish', 'ind:due')]] } }).catch(() => null);
    if (r?.ok) res.fin++;
  }
  for (const x of L.filter(x => x.teacher_tg && [3, 0, -3].includes(x.daysLeft))) {
    const when = x.daysLeft === 3 ? '3 kun qoldi' : x.daysLeft === 0 ? 'bugun' : '3 kun o‘tdi';
    const r = await send(x.teacher_tg, `💳 <b>${esc(x.full_name)}</b>${x.group_name ? ` · 👥 ${esc(x.group_name)}` : ''} — to‘lov muddati: <b>${dmyY(x.until)}</b> (${when}).\nDarsda o‘quvchiga / ota-onasiga to‘lovni eslatib qo‘ying 🙏`).catch(() => null);
    if (r?.ok) res.teacher++;
  }
  return res;
}

// ---------- 🎧 Servis menejer: qo'ng'iroq / aniqlashtirish vazifalari ----------
async function indCallCreate(x: any, kind: 'unexcused' | 'streak2' | 'frozen', lessonId: number, detail: string) {
  const { data: c } = await admin.from('crm_ind_calls').insert({ student_id: x.id, lesson_id: lessonId, kind, branch_id: x.branch_id || null }).select('id').single();
  if (!c) return;
  const body = `${IND_CALL[kind]}\n\n👤 <b>${esc(x.full_name)}</b>${x.group_name ? ` · 👥 ${esc(x.group_name)}` : ''}\n📘 ${esc(x.subject || '—')} · 👩‍🏫 ${esc(tn(x.teacher_name))}\n📱 ${x.phone ? `<code>${esc(x.phone)}</code>` : '— (raqam kiritilmagan)'}\n${detail}`;
  const { data: U } = await admin.from('crm_edu_bot_users').select('tg_id,branch_id').eq('role', 'service');
  const mgr = (U || []).filter((u: any) => !finBOf(u) || !x.branch_id || finBOf(u) === String(x.branch_id)).map((u: any) => String(u.tg_id));
  const doers = mgr.length ? mgr : await topIds();
  const actKb = { inline_keyboard: kind === 'unexcused' ? [[ib('📞 Qo‘ng‘iroq qildim — izoh', `ind:cl:${c.id}`)]] : [[ib(IND_OUT.a, `ind:co:${c.id}:a`), ib(IND_OUT.f, `ind:co:${c.id}:f`)], [ib(IND_OUT.l, `ind:co:${c.id}:l`)]] };
  for (const id of new Set(doers)) await send(id, body, { reply_markup: actKb }).catch(() => {});
  const copy = (await indFinIds(x)).filter(id => !doers.includes(id));
  for (const id of copy) await send(id, `${body}\n\n<i>Nusxa — vazifa servis menejerlarda.</i>`, { reply_markup: { inline_keyboard: [[ib('👤 Karta', `ind:o:${x.id}`)]] } }).catch(() => {});
}
async function indCallAsk(chatId: number, cid: number, out: string | null) {
  const { data: c } = await admin.from('crm_ind_calls').select('*').eq('id', cid).maybeSingle();
  if (!c) return void send(chatId, '⚠️ Vazifa topilmadi.');
  if (c.status === 'done') return void send(chatId, `ℹ️ Bu vazifa allaqachon yopilgan — ${esc(c.done_by || '')}: ${esc(c.note || '')}`);
  const { data: s } = await admin.from('crm_ind_students').select('full_name').eq('id', c.student_id).maybeSingle();
  await setSession(chatId, 'ind_cn', { cid, out });
  await send(chatId, `✍️ <b>${esc(s?.full_name || '')}</b>${out ? ` — ${IND_OUT[out]}` : ''}\nQo‘ng‘iroq natijasini qisqa yozing (nima deyishdi, qachon keladi):`, { reply_markup: CANCEL_KB });
}
async function indCallClose(chatId: number, cid: number, out: string | null, note: string, from: any) {
  await setSession(chatId, null);
  const who = whoOf(from), now = new Date().toISOString();
  const { data: u } = await admin.from('crm_ind_calls').update({ status: 'done', outcome: out, note: note.slice(0, 500), done_by: who, done_by_tg: from?.id || null, done_at: now }).eq('id', cid).eq('status', 'open').select('*');
  const c = u?.[0];
  if (!c) { const { data: c0 } = await admin.from('crm_ind_calls').select('done_by,note').eq('id', cid).maybeSingle(); return void send(chatId, `ℹ️ Bu vazifa allaqachon yopilgan${c0?.done_by ? ` — ${esc(c0.done_by)}: ${esc(c0.note || '')}` : ''}.`, { reply_markup: menu() }); }
  const x = await indOne(Number(c.student_id));
  let res = '';
  if (x && out === 'f' && x.status === 'active') { await admin.from('crm_ind_students').update({ status: 'frozen', frozen_at: now, frozen_reason: `Menejer (${who}): ${note.slice(0, 120)}`, frozen_lesson: null, updated_at: now }).eq('id', x.id); res = '❄️ Hisob muzlatildi — darslar yechilmaydi'; }
  if (x && out === 'f' && x.status === 'frozen') res = '❄️ Muzlatilgan holda qoladi';
  if (x && out === 'l' && x.status !== 'left') { await admin.from('crm_ind_students').update({ status: 'left', left_at: now, updated_at: now }).eq('id', x.id); res = '🚪 Guruhdan chiqarildi (arxiv)'; }
  if (x && out === 'a') { if (x.status === 'frozen') { await admin.from('crm_ind_students').update({ status: 'active', frozen_at: null, frozen_reason: null, frozen_lesson: null, updated_at: now }).eq('id', x.id); res = '▶️ Muzlatish ochildi — davom etadi'; } else res = '▶️ Davom etadi'; }
  await send(chatId, `✅ Yopildi — <b>${esc(x?.full_name || '')}</b>${res ? `\n${res}` : ''}\nRahmat!`, { reply_markup: menu() });
  const txt = `📞 <b>Individual: menejer javobi</b>\n👤 ${esc(x?.full_name || '')}\n🎧 ${esc(who)}: ${esc(note.slice(0, 500))}${res ? `\n${res}` : ''}`;
  await indNotifyFin(x || {}, txt, x ? { inline_keyboard: [[ib('👤 Karta', `ind:o:${x.id}`)]] } : undefined, chatId);
  if (x?.teacher_tg && String(x.teacher_tg) !== String(chatId)) await send(x.teacher_tg, txt).catch(() => {});
}

// ---------- Matnli qadamlar ----------
async function indStep(chatId: number, s: Session, m: any, text: string): Promise<boolean> {
  const st = String(s.step), d = s.data || {}, r = role();
  const clean = text.replace(/\s+/g, ' ').trim();
  if (st === 'ind_cn' && ['service', 'top', 'finance', 'senior'].includes(r)) {
    if (clean.length < 3) { await send(chatId, 'Natijani qisqa yozing (kamida 3 harf).'); return true; }
    await indCallClose(chatId, Number(d.cid), d.out || null, clean, m.from); return true;
  }
  if (st === 'ind_rsn' && r === 'teacher') {
    if (clean.length < 2) { await send(chatId, 'Sababni yozing.'); return true; }
    await setSession(chatId, null);
    await send(chatId, '✍️ Sabab qabul qilindi.', { reply_markup: menu() });
    await indMark(chatId, Number(d.id), String(d.d), 'excused', clean, m.from); return true;
  }
  if (!indFin()) return false;
  switch (st) {
    case 'ind_q':
      if (clean.length < 2) { await send(chatId, 'Kamida 2 harf yozing.'); return true; }
      await setSession(chatId, null);
      await send(chatId, '🔍 Qidiruv natijasi:', { reply_markup: menu() });
      await indPick(chatId, d.mode === 'p' ? 'p' : 'o', 'all', clean.slice(0, 40)); return true;
    case 'ind_name':
      if (clean.length < 3 || clean.startsWith('/')) { await send(chatId, 'Ism-familiyani to‘liq yozing.'); return true; }
      await setSession(chatId, 'ind_phone', { ...d, name: clean.slice(0, 80) });
      await send(chatId, '📱 Telefon raqami (o‘quvchi yoki ota-onasi) — menejer shu raqamga qo‘ng‘iroq qiladi:', { reply_markup: SKIP_KB }); return true;
    case 'ind_phone': {
      let ph: string | null = null;
      if (text !== B_SKIP) { ph = normPhone(m.contact?.phone_number || text); if (!ph) { await send(chatId, `Raqamni to‘g‘ri yozing: +998 90 123 45 67 yoki “${B_SKIP}”.`); return true; } }
      await setSession(chatId, 'ind_subj', { ...d, phone: ph });
      await send(chatId, '📘 Fan / yo‘nalish (masalan: Ingliz tili, Matematika, IELTS):', { reply_markup: CANCEL_KB }); return true;
    }
    case 'ind_subj':
      if (clean.length < 2) { await send(chatId, 'Fanni yozing.'); return true; }
      await setSession(chatId, 'ind_grp', { ...d, subject: clean.slice(0, 60) });
      await send(chatId, `👥 Kichik guruh nomi (ixtiyoriy) — bir necha o‘quvchi bitta ustozda birga o‘qisa, hammasiga bir xil nom yozing (masalan: <i>IELTS mini 1</i>).\nYakka o‘quvchi bo‘lsa “${B_SKIP}”.`, { reply_markup: SKIP_KB }); return true;
    case 'ind_grp':
      await setSession(chatId, 'ind_tch', { ...d, group: text === B_SKIP ? null : clean.slice(0, 40) });
      await send(chatId, text === B_SKIP ? '👤 Yakka o‘quvchi.' : `👥 Guruh: <b>${esc(clean.slice(0, 40))}</b>`, { reply_markup: CANCEL_KB });
      await indAskTeacher(chatId); return true;
    case 'ind_tch':
      await indAskTeacher(chatId, clean.slice(0, 30)); return true;
    case 'ind_price': {
      const p = parseAmount(text);
      if (!p || p < 10_000 || p > 100_000_000) { await send(chatId, 'Oylik narxni so‘mda yozing, masalan: <b>1500000</b> yoki <b>1.5mln</b>'); return true; }
      if (d.mode === 'price') {
        await setSession(chatId, null);
        await admin.from('crm_ind_students').update({ monthly_price: p, updated_at: new Date().toISOString() }).eq('id', Number(d.id));
        await send(chatId, `✅ Yangi oylik narx: <b>${sum(p)}</b> — keyingi darslar va to‘lovlardan hisoblanadi (oldingi to‘lovlar muddati o‘zgarmaydi).`, { reply_markup: menu() });
        await indCard(chatId, Number(d.id)); return true;
      }
      await setSession(chatId, 'ind_days', { ...d, price: p });
      await send(chatId, `✅ Oyiga: <b>${sum(p)}</b>`, { reply_markup: menu() });
      await indAskDays(chatId, 'ind:nd:'); return true;
    }
    case 'ind_po': {
      const a = parseAmount(text);
      if (!a || a < 1000) { await send(chatId, 'Summani yozing, masalan: <b>750000</b> yoki <b>750k</b>'); return true; }
      await send(chatId, `💵 ${sum(a)}`, { reply_markup: menu() });
      await indPayConfirm(chatId, Number(d.id), a); return true;
    }
    case 'ind_gn': {
      const g = clean === '-' || text === B_SKIP ? null : clean.slice(0, 40);
      await setSession(chatId, null);
      await admin.from('crm_ind_students').update({ group_name: g, updated_at: new Date().toISOString() }).eq('id', Number(d.id));
      await send(chatId, g ? `✅ Guruh: <b>${esc(g)}</b>` : '✅ Guruh nomi olib tashlandi.', { reply_markup: menu() });
      await indCard(chatId, Number(d.id)); return true;
    }
    case 'ind_sd': {
      const ymd = indParseDate(clean);
      if (!ymd) { await send(chatId, 'Sanani to‘g‘ri yozing: <code>15.12</code> yoki <code>15.12.2026</code> (bugundan 1 yil oldin … 60 kun keyin).'); return true; }
      await send(chatId, `🗓 ${dmyY(ymd)}`, { reply_markup: menu() });
      await indStartSet(chatId, d, ymd, m.from); return true;
    }
    case 'ind_pcr':
      if (clean.length < 3) { await send(chatId, 'Sababni yozing (kamida 3 harf).'); return true; }
      await indPayCancel(chatId, Number(d.pid), clean, m.from); return true;
  }
  return false;
}

// ---------- Tugmalar (ind:*) ----------
async function indCallback(chatId: number, data: string, s: Session, q: any) {
  const a = data.split(':'), act = a[1], id = Number(a[2]) || 0, from = q.from;
  const stale = () => void send(chatId, 'ℹ️ Bu tugma eskirgan — qaytadan boshlang.', { reply_markup: menu() });
  // 👩‍🏫 Ustoz — davomat
  if (['tv', 'ta', 'tr', 'td', 'tu1'].includes(act)) {
    if (role() !== 'teacher' && !(act === 'tu1' && role() === 'top')) return void send(chatId, '⛔ Bu tugma ustozlar uchun.');
    if (act === 'tv') return indTeacherView(chatId, from, a[2]);
    if (act === 'td') return indPickDay(chatId);
    if (act === 'tu1') return indUndo(chatId, id, from);
    if (act === 'ta') {
      const stt = ({ c: 'came', e: 'excused', u: 'unexcused' } as Record<string, 'came' | 'excused' | 'unexcused'>)[a[3]];
      if (!stt) return;
      if (stt === 'excused') return indAskReason(chatId, id, a[4]);
      return indMark(chatId, id, a[4], stt, null, from);
    }
    if (act === 'tr') {
      if (a[4] === 'o') { await setSession(chatId, 'ind_rsn', { id, d: a[3] }); return void send(chatId, '✍️ Sababni yozing:', { reply_markup: CANCEL_KB }); }
      return indMark(chatId, id, a[3], 'excused', IND_RSN[Number(a[4])] || null, from);
    }
  }
  // 🎧 Menejer vazifasi
  if (act === 'cl' || act === 'co') {
    if (!['service', 'top', 'finance', 'senior'].includes(role())) return void send(chatId, '⛔ Ruxsat yo‘q.');
    return indCallAsk(chatId, id, act === 'co' && IND_OUT[a[3]] ? a[3] : null);
  }
  if (!indFin()) return void send(chatId, '⛔ Faqat moliyachi yoki top menejer.');
  switch (act) {
    case 'h': await setSession(chatId, null); return indHub(chatId);
    case 'ls': return indPick(chatId, 'o');
    case 'pay': return indPick(chatId, 'p');
    case 'db': return indPick(chatId, 'o', 'debt');
    case 'fz': return indPick(chatId, 'o', 'frozen');
    case 'arc': return indPick(chatId, 'o', 'left');
    case 'q': await setSession(chatId, 'ind_q', { mode: a[2] === 'p' ? 'p' : 'o' }); return void send(chatId, '🔍 O‘quvchi ismi, guruh nomi yoki telefonini yozing:', { reply_markup: CANCEL_KB });
    case 'o': return indCard(chatId, id);
    case 'new': await setSession(chatId, 'ind_name', { mode: 'new' }); return void send(chatId, '➕ <b>Yangi individual o‘quvchi</b>\n<i>To‘lovi Edutizim’ga kiritilmaydi.</i>\n\n👤 Ism-familiyasini yozing:', { reply_markup: CANCEL_KB });
    case 'nt': {
      if (s.step !== 'ind_tch') return stale();
      const t = (await indTeachers()).find(x => x.tg === id);
      if (!t) return void send(chatId, '⚠️ Ustoz topilmadi.');
      if (s.data?.mode === 'chg') return indTeacherChange(chatId, Number(s.data.id), t, from);
      await setSession(chatId, 'ind_price', { ...s.data, tTg: t.tg, tName: t.name, tEmp: t.emp });
      return void send(chatId, `👩‍🏫 ${esc(t.name)}\n\n💲 <b>Oylik narx</b> (so‘m) — masalan <b>1500000</b> yoki <b>1.5mln</b>.\n1 dars narxi oydagi dars kunlariga bo‘linib hisoblanadi.`, { reply_markup: CANCEL_KB });
    }
    case 'nd': {
      if (s.step !== 'ind_days' || !IND_DAYS[a[2] as IndDays]) return stale();
      return indAskStart(chatId, { ...s.data, days: a[2] });
    }
    case 'nb': {
      if (s.step !== 'ind_br') return stale();
      const b = (await finBranches()).find(x => x.id === a[2]);
      if (!b) return void send(chatId, 'Filial topilmadi.');
      return indNewConfirm(chatId, { ...s.data, branch_id: b.id, branch_name: brShort(b.name) });
    }
    case 'sd': {
      if (s.step !== 'ind_sd' || !/^\d{4}-\d{2}-\d{2}$/.test(a[2] || '')) return stale();
      return indStartSet(chatId, s.data, a[2], from);
    }
    case 'sd0': {
      const x = await indOne(id);
      if (!x || !(await indCan(x))) return void send(chatId, '⚠️ O‘quvchi topilmadi.');
      return indAskStart(chatId, { mode: 'sd', id }, x);
    }
    case 'due': return indPick(chatId, 'o', 'due');
    case 'ns': if (s.step !== 'ind_ok') return stale(); return indNewSave(chatId, s.data, from);
    case 'p': return indPayAsk(chatId, id);
    case 'pa': return indPayConfirm(chatId, id, Number(a[3]));
    case 'po': await setSession(chatId, 'ind_po', { id }); return void send(chatId, '✍️ Qancha naqd oldingiz? Summani yozing (masalan 750000 yoki 750k):', { reply_markup: CANCEL_KB });
    case 'pk': return indPaySave(chatId, id, s, from);
    case 'pc': return indPayList(chatId, id);
    case 'pc1': return indPayCancelAsk(chatId, id);
    case 'pr': {
      const x = await indOne(id);
      if (!x || !(await indCan(x))) return void send(chatId, '⚠️ O‘quvchi topilmadi.');
      await setSession(chatId, 'ind_price', { mode: 'price', id });
      return void send(chatId, `✏️ <b>${esc(x.full_name)}</b> — hozir oyiga ${sum(x.monthly_price)}.\nYangi oylik narxni yozing (keyingi darslardan amal qiladi):`, { reply_markup: CANCEL_KB });
    }
    case 'dy': return indAskDays(chatId, `ind:dy2:${id}:`);
    case 'dy2': {
      if (!IND_DAYS[a[3] as IndDays]) return;
      const x = await indOne(id);
      if (!x || !(await indCan(x))) return void send(chatId, '⚠️ O‘quvchi topilmadi.');
      await admin.from('crm_ind_students').update({ days: a[3], updated_at: new Date().toISOString() }).eq('id', id);
      if (x.teacher_tg && x.days !== a[3]) await send(x.teacher_tg, `📅 <b>${esc(x.full_name)}</b> — dars kunlari: ${IND_DAYS_LBL[a[3] as IndDays]}`).catch(() => {});
      return indCard(chatId, id);
    }
    case 'gn': await setSession(chatId, 'ind_gn', { id }); return void send(chatId, `👥 Kichik guruh nomini yozing (olib tashlash uchun “-” yoki “${B_SKIP}”):`, { reply_markup: SKIP_KB });
    case 'tc': await setSession(chatId, 'ind_tch', { mode: 'chg', id }); return indAskTeacher(chatId);
    case 'fr': return void send(chatId, '❄️ Muzlatilsinmi? Muzlatilgan o‘quvchining darslari yechilmaydi; ustoz “✅ Keldi” bossa o‘zi ochiladi.', { reply_markup: { inline_keyboard: [[ib('❄️ Ha, muzlatish', `ind:fr2:${id}`), ib('❌ Yo‘q', `ind:o:${id}`)]] } });
    case 'fr2': return indSetStatus(chatId, id, 'frozen', from);
    case 'uf': return indSetStatus(chatId, id, 'active', from);
    case 'lv': {
      const x = await indOne(id);
      if (!x) return void send(chatId, '⚠️ O‘quvchi topilmadi.');
      return void send(chatId, `🚪 <b>${esc(x.full_name)}</b> ketdimi?\n💰 Hozir ${indBal(x)}${x.balance > 0 ? '\n⚠️ Balansdagi pulni qaytarish alohida hal qilinadi.' : x.balance < 0 ? '\n⚠️ Qarz ochiq qoladi (arxivda ko‘rinadi).' : ''}`, { reply_markup: { inline_keyboard: [[ib('🚪 Ha, ketdi', `ind:lv2:${id}`), ib('❌ Yo‘q', `ind:o:${id}`)]] } });
    }
    case 'lv2': return indSetStatus(chatId, id, 'left', from);
    case 'rv': return indSetStatus(chatId, id, 'active', from);
    case 'rep': return indReport(chatId, a[2] === 'pm' ? 'pm' : 'm');
    case 'xl': return indExcel(chatId);
  }
}
async function indTeacherChange(chatId: number, id: number, t: { tg: number; name: string; emp: string | null }, from: any) {
  await setSession(chatId, null);
  const x = await indOne(id);
  if (!x || !(await indCan(x))) return void send(chatId, '⚠️ O‘quvchi topilmadi.', { reply_markup: menu() });
  if (Number(x.teacher_tg) === t.tg) { await send(chatId, 'ℹ️ Shu ustozning o‘zi.', { reply_markup: menu() }); return indCard(chatId, id); }
  await admin.from('crm_ind_students').update({ teacher_tg: t.tg, teacher_id: t.emp, teacher_name: t.name, updated_at: new Date().toISOString() }).eq('id', id);
  await send(chatId, `✅ Ustoz almashtirildi: ${esc(tn(x.teacher_name))} → <b>${esc(t.name)}</b>`, { reply_markup: menu() });
  await send(t.tg, `👤 <b>Sizga individual o‘quvchi biriktirildi</b>\n\n👤 ${esc(x.full_name)} · 📘 ${esc(x.subject || '')}\n📅 ${IND_DAYS_LBL[x.days as IndDays]}\n\nDavomatni pastdagi “${B_INDT}” tugmasi orqali qiling.`, { reply_markup: await indTeacherMenu(t.emp) }).catch(() => {});
  if (x.teacher_tg) await send(x.teacher_tg, `👤 <b>${esc(x.full_name)}</b> endi boshqa ustozda — ro‘yxatingizdan olindi.`, (await indHas(Number(x.teacher_tg))) ? {} : { reply_markup: await indTeacherMenu(x.teacher_id, false) }).catch(() => {});
  void from;
  return indCard(chatId, id);
}
// 🧪 Sinov (cron indTest): test o'quvchi → to'lov → 5 ta davomat → dublikat → bekor qilish → hisobot. Xabarlar yuborilmaydi (dry), oxirida o'chiriladi.
async function indSelfTest() {
  const TT = 1; // soxta ustoz tg — haqiqiy foydalanuvchi emas
  const dry: any[] = [], steps: any[] = [];
  const { data: x0, error } = await admin.from('crm_ind_students').insert({ full_name: 'TEST individual (sinov, o‘chiriladi)', subject: 'Test', teacher_tg: TT, teacher_name: 'Test ustoz', monthly_price: 1300000, days: 'odd', start_date: ymdBack(40), status: 'active', created_by: 'indTest' }).select('*').single();
  if (error || !x0) return { ok: false, error: error?.message };
  const id = Number(x0.id);
  const strip = (t: string) => String(t || '').split('\n')[0].replace(/<[^>]+>/g, '');
  try {
    await admin.from('crm_ind_payments').insert({ student_id: id, amount: 300000, months: Math.round(300000 / 1300000 * 10000) / 10000, by_name: 'indTest' });
    const ctxT: Ctx = { role: 'teacher', user: { full_name: 'Test ustoz' }, menu: MENU_TEACHER, from: { id: TT }, dry };
    const plan: [number, 'came' | 'excused' | 'unexcused', string | null][] = [[6, 'came', null], [5, 'unexcused', null], [4, 'excused', '🤒 Kasal'], [3, 'unexcused', null], [2, 'came', null]];
    for (const [back, st, rsn] of plan) {
      const n0 = dry.length;
      await als.run(ctxT, () => indMark(TT, id, ymdBack(back), st, rsn, { id: TT }));
      const x = await indOne(id);
      const { data: les } = await admin.from('crm_ind_lessons').select('charge,teacher_share').eq('student_id', id).eq('lesson_date', ymdBack(back)).is('cancelled_at', null).maybeSingle();
      const { data: calls } = await admin.from('crm_ind_calls').select('kind').eq('student_id', id).order('id');
      const msgs = dry.slice(n0);
      steps.push({ st, charge: Number(les?.charge) || 0, tshare: Number(les?.teacher_share) || 0, status: x?.status, balance: x?.balance, calls: (calls || []).map((c: any) => c.kind),
        toTeacher: msgs.filter(m => m.to === String(TT)).length, others: msgs.filter(m => m.to !== String(TT)).length, heads: [...new Set(msgs.filter(m => m.to !== String(TT)).map(m => strip(m.text)))] });
    }
    const n1 = dry.length;
    await als.run(ctxT, () => indMark(TT, id, ymdBack(2), 'came', null, { id: TT }));
    const dupMsg = strip(dry[n1]?.text);
    const { data: last } = await admin.from('crm_ind_lessons').select('id').eq('student_id', id).eq('lesson_date', ymdBack(2)).is('cancelled_at', null).maybeSingle();
    const n2 = dry.length;
    if (last) await als.run(ctxT, () => indUndo(TT, Number(last.id), { id: TT }));
    const undoMsg = strip(dry[n2]?.text);
    const afterUndo = await indOne(id);
    const from = Date.now() - 8 * DAY;
    const [tot, ch] = await Promise.all([indTotals(from, Date.now()), indCharged(from, Date.now())]);
    const viewDry: any[] = [];
    await als.run({ ...ctxT, dry: viewDry }, () => indTeacherView(TT, { id: TT }, ymdBack(4)));
    // 📅 To'lov muddati: sof hisob, to'lov/bekor, boshlashdan oldingi davomat, eslatmalar (dry)
    const pure = { jan31: indUntil('2027-01-31', 1), leap: indUntil('2024-01-31', 1), half: indUntil('2026-12-10', 1.5), zero: indUntil('2026-12-10', 0), two: indUntil('2026-12-10', 2), parse: [indParseDate('15.12'), indParseDate('2026-12-15'), indParseDate('31.02'), indParseDate('01.01.2020')] };
    await admin.from('crm_ind_students').update({ status: 'active', frozen_at: null, frozen_lesson: null }).eq('id', id);
    const m0 = (await indOne(id))!;
    const { data: p1 } = await admin.from('crm_ind_payments').insert({ student_id: id, amount: 1300000, months: 1, by_name: 'indTest' }).select('id').single();
    const m1 = (await indOne(id))!;
    await admin.from('crm_ind_payments').update({ cancelled_at: new Date().toISOString() }).eq('id', p1!.id);
    const m2 = (await indOne(id))!;
    const due = { start: m0.start, months0: m0.months, until0: m0.until, months1: m1.months, until1: m1.until, expect1: indUntil(m0.start, m0.months + 1), daysLeft1: m1.daysLeft, monthsAfterCancel: m2.months };
    await admin.from('crm_ind_payments').update({ cancelled_at: new Date().toISOString() }).eq('student_id', id).is('cancelled_at', null);
    await admin.from('crm_ind_students').update({ start_date: ymdAddDays(ymdNow(), 1) }).eq('id', id);
    const preDry: any[] = [];
    await als.run({ ...ctxT, dry: preDry }, () => indMark(TT, id, ymdNow(), 'came', null, { id: TT }));
    const { count: preCnt } = await admin.from('crm_ind_lessons').select('id', { count: 'exact', head: true }).eq('student_id', id).eq('lesson_date', ymdNow()).is('cancelled_at', null);
    const remind: any[] = [];
    for (const k of [3, 0, -3, 10]) {
      await admin.from('crm_ind_students').update({ start_date: ymdAddDays(ymdNow(), k) }).eq('id', id);
      const dd: any[] = [];
      const r = await als.run({ ...ctxT, dry: dd }, () => indDueRemind([id]));
      remind.push({ daysLeft: k, ...r, toTeacher: dd.filter(m => m.to === String(TT)).length, toFin: dd.filter(m => m.to !== String(TT)).length, finHead: strip(dd.find(m => m.to !== String(TT))?.text || ''), teacherHasSum: dd.some(m => m.to === String(TT) && /so‘m/.test(m.text)) });
    }
    return { ok: true, pure, due, beforeStart: { msg: strip(preDry[0]?.text), lessons: preCnt }, remind, monthLessons: indMonthLessons('odd', ymdNow()), price: indPrice(x0, ymdNow()), steps, dupMsg, undoMsg, afterUndo: { status: afterUndo?.status, balance: afterUndo?.balance },
      totals: { payN: tot.n, paySum: tot.sum, chargedN: ch.n, chargedSum: ch.sum, teacher: ch.teacher, center: ch.center }, viewHead: strip(viewDry[0]?.text), viewKbRows: (JSON.parse(viewDry[0]?.kb || '{}').inline_keyboard || []).length };
  } finally {
    await admin.from('crm_ind_students').delete().eq('id', id);
  }
}

// 📵 Xato raqam (Moliya → menejer, bot-jobs yuboradi): "✅ To'g'irladim" — Edutizim'dan raqamni o'qib tekshiradi (faqat o'qish)
const WP_WHICH: Record<string, string> = { student: 'O‘quvchi raqami', father: 'Ota raqami', mother: 'Ona raqami' };
const dig9 = (s: unknown) => String(s ?? '').replace(/\D/g, '').slice(-9);
async function wpCallback(chatId: number, data: string, q: any) {
  const id = Number(data.split(':')[2]);
  if (!id) return;
  const { data: w } = await admin.from('crm_wrong_phones').select('*').eq('id', id).maybeSingle();
  if (!w) return void send(chatId, '⚠️ Bu so‘rov topilmadi.');
  const qm = q.message, rows: any[] = qm?.reply_markup?.inline_keyboard || [];
  // Bir tugmali xabar — matni ✅ ga almashadi; eslatma ro'yxatida — faqat bosilgan tugma olib tashlanadi
  const close = async (line: string) => {
    if (!qm?.message_id) return void send(chatId, line);
    if (rows.length > 1) {
      await tg(await token(), 'editMessageReplyMarkup', { chat_id: chatId, message_id: qm.message_id, reply_markup: { inline_keyboard: rows.filter(r => !(r || []).some((b: any) => b?.callback_data === data)) } }).catch(() => null);
      return void send(chatId, line);
    }
    const r = await tg(await token(), 'editMessageText', { chat_id: chatId, message_id: qm.message_id, text: line, parse_mode: 'HTML' }).catch(() => null);
    if (!r?.ok) await send(chatId, line);
  };
  if (w.status === 'fixed') return close(`✅ <b>${esc(w.full_name)}</b> — ${WP_WHICH[w.which] || ''} allaqachon to‘g‘irlangan${w.new_phone ? `: <code>${esc(w.new_phone)}</code>` : ''}.`);
  if (w.status === 'cancelled') return close(`✖️ <b>${esc(w.full_name)}</b> — bu so‘rov Moliya tomonidan bekor qilingan.`);
  const who = String(me()?.full_name || q.from?.first_name || 'Menejer').split('|')[0].trim();
  const r = await edu('studentGetMany', { ids: [w.student_id], ...(w.branch_id ? { branchId: w.branch_id } : {}) }).catch(() => null);
  const st = r?.ok ? r.students?.[w.student_id] : null;
  const now = new Date().toISOString();
  if (!st) {
    // Edutizim'ni hozir o'qib bo'lmadi — qabul qilamiz, soatlik sinxron raqam o'zgarganini tekshiradi
    await admin.from('crm_wrong_phones').update({ mgr_done_at: now, mgr_done_by: who, updated_at: now }).eq('id', id).in('status', ['open', 'sent']);
    return void send(chatId, `🕐 Qabul qilindi — <b>${esc(w.full_name)}</b>. Edutizim’dagi yangi raqam keyingi sinxronda tekshiriladi.`);
  }
  const cur = String((w.which === 'student' ? st.phoneNumber : w.which === 'father' ? st.parent?.fatherPhoneNumber : st.parent?.motherPhoneNumber) || '').trim();
  if (dig9(cur) === dig9(w.phone)) {
    return void send(chatId, `⚠️ <b>${esc(w.full_name)}</b> — Edutizim’da ${(WP_WHICH[w.which] || 'raqam').toLowerCase()} hali o‘zgarmagan (<code>${esc(w.phone)}</code>).\n\nAvval Edutizim’da to‘g‘ri raqamni kiriting, keyin “✅ To‘g‘irladim”ni qayta bosing.`);
  }
  const { data: upd } = await admin.from('crm_wrong_phones').update({ status: 'fixed', fixed_at: now, fixed_by: who, new_phone: cur || null, mgr_done_at: now, mgr_done_by: who, updated_at: now })
    .eq('id', id).in('status', ['open', 'sent']).select('id');
  if (!upd?.length) return close(`✅ <b>${esc(w.full_name)}</b> — allaqachon yopilgan.`);
  return close(`✅ <b>To‘g‘irlandi</b> — ${esc(w.full_name)}\n${WP_WHICH[w.which] || ''}: <code>${esc(cur || '— (o‘chirildi)')}</code>\n👤 ${esc(who)} · rahmat!`);
}

function cbAllowed(data: string, r: Role) {
  const p = data.split(':')[0];
  if (p === 'flg') return r !== 'blocked';
  if (p === 'wp') return !['blocked', 'pending', 'none', 'call'].includes(r);
  const top = ['kt', 'ks', 'km', 'kb', 'ok', 'kx', 'pay', 'ex', 'exc', 'st', 'ua', 'ur', 'urs', 'adm', 'trp', 'txl', 'tnew', 'tt', 'tp', 'td', 'tc'];
  const svc = ['fa', 'vb', 'chl', 'ai', 'sch', 'ph', 'att', 'ac', 'rc', 'dbt', 'lc', 'lf', 'lo', 'lm', 'lq', 'cq', 'fin', 'fp', 'fc', 'oq', 'x', 'ch', 'fn', 'fnw', 'nst', 'mys', 'gr', 'lu', 'dj', 'ind', 'eng'];
  const tch = ['ai', 'sch', 'ph', 'bkt', 'pdf', 'tk', 'ti', 'my', 'x', 'gr', 'lu', 'dj', 'ind', 'eng'];
  if (p === 'brq') return r === 'blocked';
  if (['go', 'home', 'sec', 'acc', 'acl', 'acu', 'dt'].includes(p)) return ['top', 'senior', 'service', 'teacher', 'media', 'finance'].includes(r);
  if (r === 'finance') return ['p25', 'aq', 'fa', 'fin', 'fp', 'fc', 'fbs', 'dbt', 'ch', 'fn', 'fnw', 'rent', 'fcd', 'x', 'bv', 'ind', 'eng'].includes(p);
  if (r === 'media') return ['ai', 'ph', 'sch', 'eng'].includes(p);
  if (r === 'top') return true;
  if (r === 'senior') return !['xk', 'al', 'olq', 'epr', 'bf', 'pub', 'bkd', 'pdfa', 'pa', 'ub', 'ue', 'bko', 'bkl', 'bkt', 'kt', 'ks', 'km', 'kb', 'ok', 'kx', 'pay', 'ua', 'ur', 'urs', 'adm', 'sms', 'sm1', 'sma', 'smt', 'smx', 'smi', 'smok', 'bd', 'bo', 'bda', 'bdy', 'pfx', 'pga', 'pgc', 'pok', 'tc', 'ind'].includes(p);
  if (r === 'service') return svc.includes(p);
  if (r === 'teacher') return tch.includes(p);
  return false;
}

async function sectionOpen(chatId: number, key: string, inline = false) {
  const r = role();
  const items = sectionItems(key, r);
  if (!items.length) return void send(chatId, '⛔ Bu bo‘lim sizning rolingiz uchun yopiq.', { reply_markup: menu() });
  // Banner ostidagi tugmadan: bo'lim tugmalari xabarning o'zida (pastki klaviatura yopiq bo'lsa ham ko'rinadi)
  if (inline) {
    const others = Object.entries(SECTIONS).filter(([k]) => k !== key && sectionItems(k, r).length).map(([k, v]) => ib(v.label, `sec:${k}`));
    return void send(chatId, `${SECTIONS[key].title}\n\nKerakli tugmani tanlang 👇`, { reply_markup: { inline_keyboard: [...pairs(items.map(k => ib(GO[k], `go:${k}`))), ...pairs(others)] } });
  }
  // Pastki menyu shu bo'lim tugmalariga almashadi (🏠 Bosh menyu — 5 ta bo'limga qaytish)
  await send(chatId, `${SECTIONS[key].title}

Kerakli tugmani tanlang 👇`, { reply_markup: persist([...pairs(items.map(k => GO[k])), [B_HOME]], SECTIONS[key].label) });
}

async function startMsg(chatId: number, m: any) {
  const r = role();
  const name = esc(m.from?.first_name || '');
  const dir = !!me()?.director;
  const body = dir
    ? `📑 <b>Hisobotlar</b> — kunlik, haftalik, oylik (avtomatik shu chatga keladi)\n📈 <b>Statistika</b> · 🧾 <b>Xarajatlar</b> · 💵 <b>Naqd inkassa</b>\n📅 <b>Davomat</b> · ⚠️ <b>Xavf ostida</b>\n👩‍🏫 <b>O‘qituvchilar</b> · 🆕 <b>Yangi talabalar</b>\n📦 <b>Kitoblar ombori</b> · 🗓 <b>Dars jadvali</b> · 🤖 <b>AI yordamchi</b>`
    : SECTION_ROLES.includes(r)
    ? '🏆 <b>Challenge</b> — filiallar o‘rtasida sof +75 aktiv musobaqasi\n' + Object.entries(SECTIONS).filter(([k]) => sectionItems(k, r).length).map(([, v]) => v.title).join('\n')
    : r === 'top'
    ? `💰 <b>Kirim / Chiqim</b> — Edutizim kassasi\n🆕 <b>Yangi talabalar</b> · 🎧 <b>Menejerlar</b> konversiyasi\n📅 <b>Davomat</b> — kelmaganlar va menejer izohlari\n⚠️ <b>Xavf ostida</b> — notcoming bo‘lay deganlar\n📈 <b>Statistika</b> · 🧾 <b>Xarajatlar</b> · 💵 <b>Naqd inkassa</b>\n🔴 <b>Qarzdorlar</b> · 🔍 <b>O‘quvchi</b>\n👩‍🏫 <b>O‘qituvchilar</b> — hisobot, konversiya, Excel\n📋 <b>Vazifalar</b> — ustozlarga topshiriq\n⚙️ <b>Boshqaruv</b> — rollar, hisobot, sinxron`
    : r === 'senior'
      ? `📅 <b>Davomat</b> · ⚠️ <b>Xavf ostida</b>\n🆕 <b>Yangi talabalar</b> · 🎧 <b>Menejerlar</b>\n📈 <b>Statistika</b> · 🧾 <b>Xarajatlar</b> · 💵 <b>Naqd inkassa</b>\n🔔 <b>Qo‘ng‘iroqchalar</b> · 💲 <b>Narx nazorati</b> (ko‘rish)\n🔴 <b>Qarzdorlar</b> · 🔍 <b>O‘quvchi</b>\n👩‍🏫 <b>O‘qituvchilar</b> · 📋 <b>Vazifalar</b>\n<i>Kassa, SMS, narx o‘zgartirish va rollar — top menejerda.</i>`
      : r === 'service'
      ? `📅 <b>Davomat</b> — bugun kelmaganlar: qo‘ng‘iroq qilib izoh yozing\n⚠️ <b>Xavf ostida</b> — ketma-ket kelmayotganlar\n🆕 <b>Yangi talabalar</b> · 📊 <b>Mening natijam</b> — konversiyangiz\n🔍 <b>O‘quvchi</b> · 🔴 <b>Qarzdorlar</b> · ➕ <b>Lid</b>`
      : r === 'finance'
      ? `📞 <b>Bugungi qo‘ng‘iroqlar</b> — kimga telefon qilish kerak (va’da, balansi tugagan, qarzdorlar, 25-sanagacha)\n🤝 <b>To‘lov va’dalari</b> — muddati kelganda bot o‘zi tekshiradi\n📊 <b>Moliya nazorati</b> — kunlik yig‘im, 25-sana rejasi, filiallar jadvali\n💼 <b>KPI</b> — oylik hisobi real vaqtda`
      : r === 'media'
      ? `🎬 <b>Video montaj</b> — rasm va videolardan Reels / Stories / Post: kesish, matn, logotip, musiqa, o‘tishlar. Tayyor video shu chatga keladi\n🗓 <b>Dars jadvali</b> · 📞 <b>Kerakli raqamlar</b>`
      : `📊 <b>Mening natijam</b> — aktiv, kelgan, ketgan, konversiya\n📋 <b>Vazifalarim</b> — top menejer topshiriqlari`;
  // 1) salom + doimiy pastki menyu, 2) banner ostida bosib tanlanadigan bo'limlar
  await send(chatId, `👋 Assalomu alaykum, <b>${name}</b>!`, { reply_markup: menu() });
  const caption = `🏛 <b>Registan · Markaz</b> · ${ROLE_NAME[dir ? 'director' : r] || ''}\n\n${body}\n\nKerakli bo‘limni tanlang 👇`;
  const hk = homeKb(me()?.director ? 'director' : r === 'teacher' && als.getStore()?.book ? 'teacherBook' : r, !!me()?.phone);
  if (als.getStore()?.ind) hk.inline_keyboard.push([{ text: B_INDT, callback_data: 'go:indt' }]);
  hk.inline_keyboard.push(...(await attAppRow()));
  const res = await tg(await token(), 'sendPhoto', { chat_id: chatId, photo: BANNER, caption, parse_mode: 'HTML', reply_markup: hk });
  if (!res?.ok) await send(chatId, caption, { reply_markup: hk });
}

async function onMessage(m: any) {
  const chatId = m.chat.id as number;
  // 🇬🇧 English Department: material yuklash oynasida kelgan fayl (audio ham — AI ovoz aniqlashga ketmasin)
  if (m.chat.type === 'private' && !m.text && (m.audio || m.voice || m.video || m.document) && engCanUpload()) {
    const s0 = await getSession(chatId);
    if (s0.step === 'eng_up' && await engUpSave(chatId, s0, m)) return;
  }
  if (m.chat.type === 'private' && (m.voice || m.audio || m.video_note) && !m.text && (ACCESS[B_AI] || []).includes(role())) {
    await typing(chatId);
    const v = await voiceToText(m);
    if (!v.text) return void send(chatId, '🎤 ' + esc(v.error || 'Ovoz aniqlanmadi.'));
    await send(chatId, `🎤 <i>${esc(v.text)}</i>`);
    m = { ...m, text: v.text, _voice: true };
  }
  if (m.chat.type !== 'private') {
    // Hisobotlar guruhi: top menejer guruhda /hisobot_guruh yozsa — avtomatik hisobotlar shu guruhga ham boradi
    const gcmd = String(m.text || '').trim().split(/\s+/)[0].split('@')[0].toLowerCase();
    if ((gcmd === '/hisobot_guruh' || gcmd === '/hisobot_guruh_ochir') && role() === 'top') {
      const off = gcmd.endsWith('_ochir');
      await admin.from('crm_settings').upsert({ key: 'reportsChatId', value: off ? null : m.chat.id });
      await send(m.chat.id, off ? '🔕 Avtomatik hisobotlar bu guruhga endi yuborilmaydi.' : '✅ <b>Hisobotlar guruhi</b> ulandi.\nKunlik (20:00), haftalik (dushanba), oylik (1-sana) hisobotlar va Juma kungi inkassa shu guruhga keladi.');
    }
    // 👥 Menejerlar guruhi: vazifalar, izoh nazorati, maqtov va dakki
    if ((gcmd === '/menejer_guruh' || gcmd === '/menejer_guruh_ochir') && role() === 'top') {
      if (gcmd.endsWith('_ochir')) {
        await admin.from('crm_settings').upsert({ key: 'managersChatId', value: null });
        return void send(m.chat.id, '🔕 Menejerlar guruhi uzildi — bu guruhga avtomatik xabarlar endi yuborilmaydi.');
      }
      return mgrGroupRegister({ id: m.chat.id, title: m.chat.title });
    }
    if ((gcmd === '/holat' || gcmd === '/vazifa') && String(await getSetting<number | null>('managersChatId', null)) === String(m.chat.id)) {
      if (['top', 'senior'].includes(role())) return gcmd === '/holat' ? mgrGroupNow(m.chat.id, false) : mgrTaskCmd(m);
      // Menejer guruhda /vazifa yozsa — o'z vazifalariga yo'l
      if (gcmd === '/vazifa' && DT_ROLES.includes(role())) {
        const u = await eduBotUsername();
        if (u) return void send(m.chat.id, '📋 Vazifalaringiz botda — pastdagi tugmani bosing.', { reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true }, reply_markup: { inline_keyboard: [[{ text: MGR_BTN.dt, url: `https://t.me/${u}?start=dt` }]] } });
      }
    }
    return;
  }
  const text = String(m.text || '').trim();
  const cmd = text.startsWith('/') ? text.split(/\s+/)[0].split('@')[0].toLowerCase() : '';
  const r = role();
  if (cmd === '/id') return void send(chatId, `ID: <code>${m.from?.id}</code>`);
  if (r === 'none' && m.from?.username) {
    // Oldindan ruxsat berilgan rahbar — raqam yubormasdan, faqat Start bosganda ulanadi
    const dirNames = ((await getSetting<string[]>('directorUsernames', [])) || []).map(x => String(x).toLowerCase().replace(/^@/, ''));
    if (dirNames.includes(String(m.from.username).toLowerCase())) return directorJoin(chatId, m.from, '');
  }
  if (['none', 'pending'].includes(r) || cmd === '/moliyachi' || cmd === '/kirish') {
    if ((cmd === '/moliyachi' || cmd === '/kirish') && !['top', 'senior', 'service', 'teacher', 'media', 'finance'].includes(r)) return finLoginStart(chatId);
    const s0 = await getSession(chatId);
    if (/^flg_/.test(String(s0.step || ''))) return finLoginStep(chatId, s0, m, text);
  }
  if (r === 'none' && m.from?.username && !m.contact) {
    const un0 = String(m.from.username).toLowerCase();
    const ua = (await allowedUsers())[un0];
    if (ua) { const u = await allowedUsers(); delete u[un0]; await admin.from('crm_settings').upsert({ key: 'eduAllowedUsernames', value: u }); return autoJoin(chatId, m.from, ua as Role, [m.from.first_name, m.from.last_name].filter(Boolean).join(' ') || m.from.username, null, null, 'ruxsat etilganlar ro‘yxati'); }
  }
  if (r === 'none') return m.contact || normPhone(text) ? register(chatId, m) : askContact(chatId, m.from?.first_name);
  if (r === 'pending') return void send(chatId, '⏳ So‘rovingiz top menejer tomonidan ko‘rib chiqilmoqda.', { reply_markup: { remove_keyboard: true } });
  if (r === 'blocked') {
    await send(chatId, '⛔ Botdan foydalanishga ruxsat yo‘q.', { reply_markup: { remove_keyboard: true } });
    return void send(chatId, 'Xato bilan bloklangan bo‘lsangiz, top menejerga so‘rov yuboring:', { reply_markup: { inline_keyboard: [[ib('🔁 Qayta so‘rov yuborish', 'brq')]] } });
  }

  if (cmd === '/akkaunt' && ['top', 'senior', 'service', 'teacher'].includes(r) && me()?.phone) return accountView(chatId);
  // Menejerlar guruhidagi tugmalar: /start att → 📅 Davomat, /start risk → ⚠️ Xavf ostida
  const startArg = cmd === '/start' ? text.split(/\s+/)[1] || '' : '';
  if (startArg === 'att' && (ACCESS[B_ATT] || []).includes(r)) { await setSession(chatId, null); return attendanceView(chatId, 'today'); }
  if (startArg === 'risk' && (ACCESS[B_RISK] || []).includes(r)) { await setSession(chatId, null); return riskView(chatId); }
  if (startArg === 'dt' && DT_ROLES.includes(r)) { await setSession(chatId, null); return dtPanel(chatId); }
  // 📱 Mini App plitkasi: /start go_<kod> → shu bo'lim tugmasi bosilgandek (ruxsat va vazifa bloki odatdagidek tekshiriladi)
  if (startArg.startsWith('go_') && GO[startArg.slice(3)]) { await setSession(chatId, null); return onMessage({ ...m, text: GO[startArg.slice(3)] }); }
  if (cmd === '/start' || cmd === '/menu') {
    await Promise.all([setSession(chatId, null), syncCommands(chatId, me()?.director ? 'director' : r)]);
    await startMsg(chatId, m);
    if (DT_ROLES.includes(r) && !me()?.director) { const { data: op } = await admin.from('crm_daily_tasks').select('id').eq('day', ymdNow()).eq('tg_id', chatId).eq('status', 'open').limit(1); if (op?.length) await dtPanel(chatId); }
    return;
  }
  if (text === B_CANCEL || cmd === '/cancel') { await setSession(chatId, null); return void send(chatId, '❌ Bekor qilindi.', { reply_markup: menu() }); }
  if (await dtGate(chatId, 'text', cmd || text)) return;
  if (text === B_HOME) { await setSession(chatId, null); return void send(chatId, '🏠 Bosh menyu', { reply_markup: menu() }); }
  if (DT_ROLES.includes(r) && (text === B_DMY || cmd === '/vazifa')) { await setSession(chatId, null); return dtPanel(chatId); }
  if ((r === 'top' || r === 'senior') && (text === B_DT || cmd === '/xodimlar_vazifa')) { await setSession(chatId, null); return dtBoss(chatId); }
  if (['top', 'senior', 'finance'].includes(r) && (text === B_P25 || cmd === '/reja')) { await setSession(chatId, null); return p25View(chatId); }
  if (['top', 'senior', 'finance'].includes(r) && (text === B_AC || cmd === '/avto')) { await setSession(chatId, null); return acView(chatId); }
  if (SEC_BY_LABEL[text] && SECTION_ROLES.includes(r)) { await setSession(chatId, null); return sectionOpen(chatId, SEC_BY_LABEL[text]); }
  if (ACCESS[text] && !ACCESS[text].includes(r)) return void send(chatId, '⛔ Bu bo‘lim sizning rolingiz uchun yopiq.', { reply_markup: menu() });
  const isTop = r === 'top', isMgr = r === 'top' || r === 'senior', isStaff = isMgr || r === 'service';
  const stKey = STICKER_OF[text] || STICKER_OF[cmd];
  if (stKey) await sticker(chatId, stKey);
  if (isTop && (text === B_IN || cmd === '/kirim')) return kassaStart(chatId, 'in');
  if (isTop && (text === B_OUT || cmd === '/chiqim')) return kassaStart(chatId, 'out');
  if (isMgr && (text === B_STATS || cmd === '/statistika')) return stats(chatId);
  if (isMgr && (text === B_EXP || cmd === '/xarajat')) return expenses(chatId, 'week');
  if (isMgr && cmd === '/xarajat_oy') return expenses(chatId, 'month');
  if (isMgr && (text === B_INK || cmd === '/inkassa')) return inkassa(chatId, 'cur');
  if (isMgr && (text === B_INKD || cmd === '/inkchek')) return inkdWeekly(chatId, false, m.from);
  if ((text === B_SCHED || cmd === '/jadval')) return scheduleSend(chatId, false);
  if ((text === B_MEDIA || cmd === '/montaj') && ['top', 'senior', 'media'].includes(r)) return mediaOpen(chatId);
  if (isMgr && (text === B_REPORTS || cmd === '/hisobot')) return reportsHub(chatId);
  if (isTop && cmd === '/sms_test') {
    await typing(chatId);
    const kind = (['day', 'week', 'month', 'inkassa'].find(k => text.includes(k)) || 'day') as any;
    const r: any = await smsReport(kind).catch(e => ({ error: String(e) }));
    return void send(chatId, r.sent ? `📱 SMS yuborildi (${r.sent} ta raqam):\n<code>${esc(r.text)}</code>` : `⚠️ SMS yuborilmadi: ${esc(r.skipped === 'no eskiz' ? 'Eskiz login/parol kiritilmagan (CRM → Rahbarga SMS)' : r.skipped === 'no phones' ? 'Rahbar raqami kiritilmagan' : r.error || JSON.stringify(r.results?.map((x: any) => x.error)))}\n\nMatn: <code>${esc(r.text || '')}</code>`);
  }
  if (text === B_AI || cmd === '/ai') { const q = text.startsWith('/ai') ? text.slice(3).trim() : ''; if (q) { await setSession(chatId, 'ai', {}); return aiAsk(chatId, q, m.from); } return aiStart(chatId); }
  if (text === B_PHONES || cmd === '/raqamlar') { await setSession(chatId, null); return phonesView(chatId); }
  if (r === 'teacher' && (text === B_BOOK || cmd === '/kitob')) return bookStart(chatId);
  if (isTop && (text === B_BOOK || cmd === '/kitob')) return bookPickTeacher(chatId);
  if (isTop && (text === B_BOOKS || cmd === '/kitoblar')) return bookOrdersTop(chatId);
  if (isTop && (text === B_PUB || cmd === '/nashriyotlar')) return pubsView(chatId);
  if (isMgr && (text === B_RB || cmd === '/regbooks')) { await setSession(chatId, null); return rbOpen(chatId, m.from); }
  if (isMgr && (text === B_STOCK || cmd === '/ombor')) { await setSession(chatId, null); return stockView(chatId); }
  if (isMgr && (text === B_TEACH || cmd === '/oqituvchilar')) return teachersView(chatId, 'm');
  if (isMgr && (text === B_TASKS || cmd === '/vazifalar')) return tasksTop(chatId);
  if (isTop && (text === B_ADMIN || cmd === '/boshqaruv')) return adminPanel(chatId);
  if (isMgr && (text === B_BELL || cmd === '/qongiroq')) return bellsView(chatId);
  if (isMgr && (text === B_MGR || cmd === '/menejerlar')) return managersView(chatId, 'm');
  if (isStaff && (text === B_NEW || cmd === '/yangilar')) return newStudentsView(chatId, 'm');
  if (r === 'service' && (text === B_MY || cmd === '/natijam')) return managerMyStats(chatId, 'm');
  if (isMgr && (text === B_PRICE || cmd === '/narx')) return priceView(chatId);
  if (isMgr && (text === B_REPORT || cmd === '/hisobot')) return report(chatId);
  if (isTop && (text === B_SYNC || cmd === '/sinxron')) return sync(chatId);
  if (isStaff && (text === B_ATT || cmd === '/davomat')) return attendanceView(chatId, 'today');
  if (isStaff && (text === B_RISK || cmd === '/xavf')) return riskView(chatId);
  const isFin = r === 'finance';
  if (isFin && (text === B_FBR || cmd === '/filial')) return finBranchPick(chatId);
  if ((isMgr || r === 'finance') && (text === B_CARDS || cmd === '/kartochka')) { await setSession(chatId, null); return cardsView(chatId); }
  if (isMgr && (text === B_LVT || cmd === '/darajalar')) { await setSession(chatId, null); return lvlList(chatId); }
  if (isStaff && (text === B_CHAL || cmd === '/challenge')) { await setSession(chatId, null); return chalView(chatId); }
  if ((isMgr || isFin) && (text === B_RENT || cmd === '/arenda')) { await setSession(chatId, null); return rentView(chatId); }
  if (text === B_FCALL || cmd === '/qongiroqlar') return finCallsView(chatId);
  if (text === B_FPROM || cmd === '/vadalar') return promisesView(chatId);
  if ((isMgr || isFin || me()?.director) && (text === B_FDAY || cmd === '/moliya')) return finDailyView(chatId);
  if ((isTop || isFin) && (text === B_FKPI || cmd === '/kpi')) return finKpiView(chatId);
  if (isFin && (text === B_DEBT || cmd === '/qarz')) return debtors(chatId);
  if ((isStaff || isFin) && (text === B_FIND || cmd === '/qidir')) { await setSession(chatId, 'find', {}); return void send(chatId, '🔍 O‘quvchining ismi yoki telefon raqamini yozing:', { reply_markup: CANCEL_KB }); }
  if (isStaff && (text === B_DEBT || cmd === '/qarz')) return debtors(chatId);
  if (isStaff && (text === B_LEAD || cmd === '/lid')) { await setSession(chatId, 'lead_name', {}); return void send(chatId, '➕ <b>Yangi lid</b>\nKiritasiz → menejer tasdiqlaydi → Edutizimga uning nomidan yoziladi.\n\n👤 Familiya va ismini yozing:', { reply_markup: CANCEL_KB }); }
  if (isStaff && (text === B_ORDER || cmd === '/buyurtma')) { await setSession(chatId, 'ord_q', {}); return void send(chatId, '📝 <b>O‘quvchiga buyurtma</b>\nEdutizimdagi o‘quvchiga yangi kursga buyurtma (takror o‘quvchi yaratilmaydi).\n\n🔍 O‘quvchining ismi yoki telefonini yozing:', { reply_markup: CANCEL_KB }); }
  if (isStaff && (text === B_LREQ || cmd === '/lidsorov')) return leadInbox(chatId);
  if (isStaff && (text === B_CALL || cmd === '/call')) return callInbox(chatId);
  if (isMgr && (text === B_EXAM || cmd === '/imtihon')) return examHub(chatId);
  if ((text === B_VOUCH || cmd === '/vaucher') && ['top', 'senior'].includes(r)) { const { count } = await admin.from('crm_edu_bonus_vouchers').select('id', { count: 'exact', head: true }).eq('status', 'new'); if (count) await send(chatId, `🏆 Daraja testi vaucherlari: <b>${count}</b> ta berilmagan`, { reply_markup: { inline_keyboard: [[ib('🏆 Ko‘rish', 'bv:l')]] } }); return voucherView(chatId); }
  if (r === 'teacher' && (text === B_MY || cmd === '/natijam')) return myStats(chatId, 'm');
  if (r === 'teacher' && (text === B_MYTASK || cmd === '/vazifalarim')) return myTasks(chatId);
  if (r === 'teacher' && (text === B_MYDEBT || cmd === '/qarzim')) return myDebtors(chatId);
  if (r === 'teacher' && (text === B_PDF || cmd === '/pdf')) return pdfStart(chatId);
  if (r === 'teacher' && (text === B_GRAD || cmd === '/bitiruvchi')) { await setSession(chatId, null); return grStart(chatId); }
  if (r === 'teacher' && (text === B_LVUP || cmd === '/daraja')) { await setSession(chatId, null); return luStart(chatId); }
  if (r === 'teacher' && (text === B_DJ || cmd === '/djadval')) { await setSession(chatId, null); return djStart(chatId); }
  if (isStaff && cmd === '/djadval') { await setSession(chatId, null); return djBranchPdf(chatId); }
  if ((isTop || r === 'finance') && (text === B_IND || cmd === '/individual')) { await setSession(chatId, null); return indHub(chatId); }
  if (r === 'teacher' && (text === B_INDT || cmd === '/individual')) { await setSession(chatId, null); return indTeacherView(chatId, m.from); }
  if (text === B_ENG || text === B_ENGT || cmd === '/english') { await setSession(chatId, null); return engHome(chatId); }
  if (isStaff && (text === B_GRADS || cmd === '/bitiruvchilar')) { await setSession(chatId, null); return grReport(chatId); }
  if (isFin && (text === B_VOUCH || cmd === '/vaucher')) { await setSession(chatId, null); return bonusVouchersView(chatId); }

  if (isStaff && (text === B_HIRE || cmd === '/xodim')) return gfStart(chatId, 'hire');
  if (isStaff && (text === B_LEAVE || cmd === '/ketdi')) return gfStart(chatId, 'leave');
  const s = await getSession(chatId);
  if (/^rb(_|$)/.test(String(s.step || '')) && await rbStep(chatId, s, m, text)) return;
  if (/^(gr|lu)_/.test(String(s.step || '')) && await grStep(chatId, s, m, text)) return;
  if (String(s.step || '').startsWith('dj_') && await djStep(chatId, s, m, text)) return;
  if (String(s.step || '').startsWith('ind_') && await indStep(chatId, s, m, text)) return;
  if (String(s.step || '').startsWith('eng_') && await engStep(chatId, s, m, text)) return;
  if ((s.step === 'gform' || s.step === 'hire') && isStaff) return gfAnswer(chatId, s.data, text, m);
  // ovozli xabar, ochiq qadam yo'q — AI yordamchiga savol sifatida
  if (m._voice && !s.step) { await setSession(chatId, 'ai', {}); return aiAsk(chatId, text, m.from, true); }
  if (s.step === 'fa_hook') {
    const t = text.trim();
    const hooks = (await getSetting<Record<string, string>>('callHooks', {})) || {};
    if (/^o.?chir/i.test(t)) { delete hooks[String(m.from.id)]; await admin.from('crm_settings').upsert({ key: 'callHooks', value: hooks }); await setSession(chatId, null); return void send(chatId, '🗑 Avto-terish o‘chirildi.', { reply_markup: menu() }); }
    if (!/^https:\/\/\S{8,}$/.test(t)) return void send(chatId, 'Havola <b>https://</b> bilan boshlanishi kerak. Qaytadan yuboring yoki “❌ Bekor qilish”.');
    hooks[String(m.from.id)] = t;
    await admin.from('crm_settings').upsert({ key: 'callHooks', value: hooks });
    await setSession(chatId, s.data?.st ? 'fa' : null, s.data || {});
    await send(chatId, '✅ Telefon ulandi. Endi yordamchi har qarzdorni ko‘rsatganda telefon o‘zi raqam teradi.', { reply_markup: menu() });
    return callAssistNext(chatId);
  }
  if (/^dt_/.test(String(s.step || '')) && await dtStep(chatId, s, text, m.from)) return;
  if (/^(fp_|fin_)/.test(String(s.step || '')) && await finStep(chatId, s, text, m.from)) return;
  if ((s.step === 'chl_cfg' || s.step === 'chl_base') && await chalStep(chatId, text, s.step)) return;
  if (isTop && await catalogStep(chatId, s, text, m.from)) return;
  if (isTop && (await eprStep(chatId, s, text) || await bfStep(chatId, s, text) || await allowedStep(chatId, s, text))) return;
  if (isTop && s.step === 'olq_dt') {
    const d = parseDue(text);
    if (!d) return void send(chatId, 'Sanani yozing: <b>15.12.2026</b>');
    await setSession(chatId, null);
    return olqDecide(chatId, Number(s.data.id), 'approved', d, m.from);
  }
  if (isMgr && String(s.step || '').startsWith('inkd_') && await inkdStep(chatId, s, m, text)) return;
  if (isTop && s.step === 'cq_op') {
    const res = await addCallOp(chatId, text);
    if (res.startsWith('⚠️')) return void send(chatId, res);
    await setSession(chatId, null);
    await send(chatId, res, { reply_markup: menu() });
    return callOpsView(chatId);
  }
  if (isTop && s.step === 'pub_add') {
    const u = text.replace(/^(https?:\/\/)?t\.me\//i, '').replace(/^@/, '').trim();
    if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(u)) return void send(chatId, 'Telegram username yozing, masalan: <b>@zomaxcom</b>');
    const L = await supplierList();
    await setSession(chatId, null);
    if (L.some(x => supKey(x) === supKey(u))) { await send(chatId, `ℹ️ @${esc(u)} allaqachon ro‘yxatda.`, { reply_markup: menu() }); return pubsView(chatId); }
    await admin.from('crm_settings').upsert({ key: 'bookSuppliers', value: [...L, u] });
    await send(chatId, `✅ <b>@${esc(u)}</b> nashriyot sifatida qo‘shildi.\nU botga /start bossa — profili ochiladi va kitoblarini o‘zi qo‘shadi.`, { reply_markup: menu() });
    return pubsView(chatId);
  }
  switch (s.step) {
    case 'note':
      if (!isStaff) break;
      return saveStudentNote(chatId, s, text);
    case 'task_note':
      return taskItemSave(chatId, s, text, m.from);
    case 'ph_name': {
      if (!isTop) break;
      if (text.length < 2) return void send(chatId, 'Ism va lavozimni yozing.');
      const [name, ...rest] = text.split(/\s+[—–-]\s+/);
      await setSession(chatId, 'ph_phone', { name: name.trim().slice(0, 60), role: rest.join(' — ').trim().slice(0, 60) });
      return void send(chatId, '📱 Telefon raqami (masalan: +998 90 123 45 67) yoki kontaktni ulashing:', { reply_markup: CANCEL_KB });
    }
    case 'ph_phone': {
      if (!isTop) break;
      const ph = normPhone(m.contact?.phone_number || text);
      if (!ph) return void send(chatId, 'Raqamni to‘g‘ri yozing: +998 90 123 45 67');
      const list = await contacts();
      list.push({ name: s.data.name, role: s.data.role || '', phone: ph });
      await saveContacts(list);
      await setSession(chatId, null);
      await send(chatId, `✅ Qo‘shildi: ${esc(s.data.name)} · ${esc(fmtPhone(ph))}`, { reply_markup: menu() });
      return phonesView(chatId);
    }
    case 'bk_book':
      if (r !== 'teacher' && !isTop) break;
      if (text.length < 2) return void send(chatId, 'Kitob nomini yozing.');
      await send(chatId, '✅', { reply_markup: menu() });
      { const { books: _b, cat: _c, unitPrice: _u, supplier: _sp, pubs: _ps, pub: _p, ...rest } = s.data; return bookAskNote(chatId, { ...rest, book: text.replace(/\s+/g, ' ').slice(0, 120) }); }
    case 'bk_price': {
      if (!isTop) break;
      const price = parseAmount(text);
      if (!price || price < 1000) return void send(chatId, 'Bitta kitob narxini so‘mda yozing, masalan: 85000 yoki 85k');
      return bookPayoutConfirm(chatId, s.data.id, price);
    }
    case 'pdf_file': {
      if (r !== 'teacher') break;
      const doc = m.document;
      if (!doc) return void send(chatId, '📎 PDF faylni <b>fayl</b> sifatida yuboring (rasm emas).');
      if (!isPdf(doc)) return void send(chatId, '⚠️ Bu PDF emas. Faqat <b>.pdf</b> fayl yuboring.');
      const nm = String(doc.file_name || '').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim();
      await setSession(chatId, 'pdf_title', { fileId: doc.file_id, fileUid: doc.file_unique_id, fileName: doc.file_name || null, fileSize: Number(doc.file_size) || null, defTitle: nm.slice(0, 80) });
      return void send(chatId, `✅ Fayl qabul qilindi${doc.file_size ? ` (${mb(Number(doc.file_size))})` : ''}.\n\n📘 Kitob nomi va darajasini yozing (masalan: <i>Netzwerk neu A2 — mashq kitobi</i>)${nm ? `\nYoki “${B_SKIP}” — nomi: <b>${esc(nm.slice(0, 80))}</b>` : ''}`, { reply_markup: nm ? SKIP_KB : CANCEL_KB });
    }
    case 'pdf_title': {
      if (r !== 'teacher') break;
      const title = text === B_SKIP ? s.data.defTitle : text.replace(/\s+/g, ' ').slice(0, 100);
      if (!title || title.length < 2) return void send(chatId, 'Kitob nomini yozing.');
      await setSession(chatId, 'pdf_note', { ...s.data, title });
      return void send(chatId, `💬 Izoh (ixtiyoriy): nechta nusxa, qaysi guruh uchun, muddat…\nYoki “${B_SKIP}”.`, { reply_markup: SKIP_KB });
    }
    case 'pdf_note':
      if (r !== 'teacher') break;
      await send(chatId, '✅', { reply_markup: menu() });
      return pdfAskSupplier(chatId, { ...s.data, note: text === B_SKIP ? '' : text.slice(0, 300) });
    case 'bk_lf':
    case 'bk_lt': {
      if (r !== 'teacher' && !isTop) break;
      const lv = text.replace(/\s+/g, ' ').trim().slice(0, 30);
      if (lv.length < 1) return void send(chatId, 'Darajani yozing, masalan <b>A2</b>');
      return s.step === 'bk_lf' ? lvlAskFrom(chatId, { ...s.data, levelFrom: lv }, 'to') : lvlAskScores(chatId, { ...s.data, levelTo: lv });
    }
    case 'bk_sc': {
      if (r !== 'teacher' && !isTop) break;
      const sc = parseScores(text, s.data.all.length);
      if (typeof sc === 'string') return void send(chatId, '⚠️ ' + sc);
      const { rows, participants } = rankResults(s.data.all, sc);
      const d = { ...s.data, scores: sc };
      await setSession(chatId, 'bk_scok', d);
      return void sendLong(chatId, `📋 <b>Tekshiring</b> · ${esc(s.data.levelFrom)} → ${esc(s.data.levelTo)}\n\n${rows.map(x => `${x.score === null ? '—' : x.place + '.'} ${esc(x.name)} — ${x.score === null ? 'qatnashmadi' : '<b>' + x.score + '</b>'}`).join('\n')}\n\nQatnashdi: <b>${participants}</b> → <b>${participants} ta</b> kitob`, { reply_markup: { inline_keyboard: [[ib('✅ Saqlash va kitob tanlash', 'bkt:lv:ok')], [ib('✍️ Qayta kiritish', 'bkt:lv:re')]] } });
    }
    case 'bk_due': {
      if (r !== 'teacher' && !isTop) break;
      const due = parseDue(text);
      if (!due) return void send(chatId, 'Sanani yozing, masalan: <b>15.12</b> yoki <b>15.12.2026</b>');
      if (due < ymd(new Date())) return void send(chatId, 'O‘tgan sana bo‘lmaydi — keyingi sanani yozing.');
      return bookAskNote(chatId, { ...s.data, dueDate: due });
    }
    case 'bk_note':
      if (r !== 'teacher' && !isTop) break;
      await send(chatId, '✅', { reply_markup: menu() });
      return bookConfirm(chatId, { ...s.data, note: text === B_SKIP ? '' : text.slice(0, 300) });
    case 'ai':
      if (m.photo || m.video || m.document) return aiMedia(chatId, m);
      if (!text) return;
      return aiAsk(chatId, text, m.from, !!m._voice);
    case 'ue_edit':
      if (!isTop) break;
      return userEditSave(chatId, s, text);
    case 'pa_phone': {
      if (!isTop) break;
      const ph = normPhone(m.contact?.phone_number || text);
      if (!ph) return void send(chatId, 'Raqamni to‘g‘ri yozing: +998 90 123 45 67');
      const d = ph.slice(-9);
      return void send(chatId, `📱 +998${d} — qaysi rol?`, { reply_markup: { inline_keyboard: [
        [ib('👑 Top', `pa:set:${d}:top`), ib('🧭 Katta', `pa:set:${d}:senior`), ib('👔 Rahbar', `pa:set:${d}:director`)],
        [ib('🎧 Servis', `pa:set:${d}:service`), ib('👩‍🏫 O‘qituvchi', `pa:set:${d}:teacher`), ib('🎬 Media', `pa:set:${d}:media`)], [ib('💼 Moliyachi', `pa:set:${d}:finance`), ib('📞 Call center', `pa:set:${d}:call`)]] } });
    }
    case 'om_qty':
      if (!isTop) break;
      return stockApply(chatId, s, text);
    case 'om_title': {
      if (!isTop) break;
      const title = text.replace(/\s+/g, ' ').trim().slice(0, 120);
      if (title.length < 2) return void send(chatId, 'Kitob nomini yozing.');
      let b: any = await stockOf(s.data.subject, title);
      if (!b) {
        const ins = await admin.from('crm_edu_book_stock').insert({ subject: s.data.subject, title, qty: 0, min_qty: 5 }).select('*').single();
        if (ins.error || !ins.data) return void send(chatId, `⚠️ ${esc(ins.error?.message || '')}`);
        b = ins.data;
      }
      await setSession(chatId, 'om_qty', { act: 'in', id: b.id, title: b.title });
      return void send(chatId, `🆕 <b>${esc(title)}</b> (${esc(s.data.subject)}) qo‘shildi.\n➕ Hozir omborda nechta bor? Sonini yozing:`, { reply_markup: CANCEL_KB });
    }
    case 'bk_lib': {
      if (!isTop) break;
      const add = text.split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length >= 2).map(x => x.slice(0, 120));
      if (!add.length) return void send(chatId, 'Kitob nomini yozing.');
      const books = (await getSetting<Record<string, string[]>>('eduBooks', {})) || {};
      const subj = s.data.subject;
      await admin.from('crm_settings').upsert({ key: 'eduBooks', value: { ...books, [subj]: [...new Set([...(books[subj] || []), ...add])] } });
      await setSession(chatId, null);
      await send(chatId, `✅ ${esc(subj)}: ${add.length} ta kitob qo‘shildi.`, { reply_markup: menu() });
      return bookLibrary(chatId, 'bkl:v');
    }
    case 'acc_phone': {
      const ph = normPhone(text);
      if (!ph) return void send(chatId, 'Raqamni to‘g‘ri yozing: +998 90 123 45 67');
      await setSession(chatId, 'acc_pass', { phone: ph });
      return void send(chatId, '🔒 Edutizim parolingizni yozing (xabar darhol o‘chiriladi):', { reply_markup: CANCEL_KB });
    }
    case 'acc_pass':
      if (text.length < 4) return void send(chatId, 'Parolni to‘liq yozing.');
      return accountSave(chatId, s, text, m.message_id);
    case 'sms_text':
      if (!isTop) break;
      if (text.length < 5) return void send(chatId, 'Matnni to‘liqroq yozing.');
      await setSession(chatId, 'sms', s.data);
      await send(chatId, '✅', { reply_markup: menu() });
      return smsPreview(chatId, text.slice(0, 800));
    case 'find':
      if (!isStaff) break;
      return findAnswer(chatId, text);
    case 'lead_name':
      if (!isStaff) break;
      if (text.length < 3) return void send(chatId, 'Familiya va ismni to‘liq yozing.');
      await setSession(chatId, 'lead_phone', { name: text.replace(/\s+/g, ' ').slice(0, 80) });
      return void send(chatId, '📱 Telefon raqami (masalan: +998 90 123 45 67):', { reply_markup: CANCEL_KB });
    case 'lead_phone': {
      if (!isStaff) break;
      const ph = normPhone(m.contact?.phone_number || text);
      if (!ph) return void send(chatId, 'Raqamni to‘g‘ri yozing: +998 90 123 45 67');
      return leadCheckPhone(chatId, { ...s.data, phone: ph });
    }
    case 'ord_q': {
      if (!isStaff) break;
      if (text.length < 3) return void send(chatId, 'Kamida 3 harf yoki telefon raqamini yozing.');
      const list = await eduFind(text);
      if (!list.length) return void send(chatId, '😕 Edutizimda topilmadi. Boshqacha yozib ko‘ring yoki “➕ Lid qo‘shish”dan foydalaning.');
      await setSession(chatId, 'ord_q', { found: list });
      return void send(chatId, list.map(line).join('\n\n'), { reply_markup: { inline_keyboard: list.map((x, i) => [ib(`${i + 1}. ${x.name.slice(0, 34)}`, `oq:${i}`)]) } });
    }
    case 'k_student': {
      if (!isTop) break;
      if (text.length < 3) return void send(chatId, 'Kamida 3 harf yoki telefon raqamini yozing.');
      const list = await eduFind(text);
      if (!list.length) return void send(chatId, '😕 Topilmadi. Boshqacha yozib ko‘ring.');
      await setSession(chatId, 'k_student', { ...s.data, found: list });
      return void send(chatId, list.map(line).join('\n\n'), { reply_markup: { inline_keyboard: list.map((x, i) => [ib(`${i + 1}. ${x.name.slice(0, 34)}`, `ks:${i}`)]) } });
    }
    case 'k_amount': {
      if (!isTop) break;
      const amount = parseAmount(text);
      const t = s.data.type || {};
      if (!amount || amount < 100) return void send(chatId, 'Summani raqamda yozing, masalan: 350000 yoki 350k');
      if (t.min && amount < t.min) return void send(chatId, `“${esc(t.name)}” uchun eng kam summa: ${sum(t.min)}`);
      if (t.max && amount > t.max) return void send(chatId, `“${esc(t.name)}” uchun eng ko‘p summa: ${sum(t.max)}`);
      return askMethod(chatId, { ...s.data, amount });
    }
    case 'k_comment':
      if (!isTop) break;
      return confirm(chatId, { ...s.data, comment: text === B_SKIP ? '' : text.slice(0, 200) });
  }
  return void send(chatId, 'Pastdagi tugmalardan tanlang 👇', { reply_markup: menu() });
}

async function onCallback(q: any) {
  const chatId = (q.message?.chat?.id ?? q.from?.id) as number;
  const data = String(q.data || '');
  tg(await token(), 'answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  if (!cbAllowed(data, role())) return void send(chatId, '⛔ Ruxsat yo‘q.', { reply_markup: menu() });
  if (data === 'brq') return blockedRequest(chatId, q.from);
  if (await dtGate(chatId, 'cb', data)) return;
  if (data.startsWith('wp:')) return wpCallback(chatId, data, q);
  const s = await getSession(chatId);
  if (data.startsWith('dt:')) return dtCallback(chatId, data, s, q.from);
  if (data.startsWith('aq:')) return acCallback(chatId, data, s, q.from);
  if (data.startsWith('p25:')) return p25Callback(chatId, data);
  if (data.startsWith('rb:')) return rbCallback(chatId, data, q);
  if (data === 'x') { await setSession(chatId, null); return void send(chatId, '❌ Bekor qilindi.', { reply_markup: menu() }); }
  // Bosh sahifa tugmalari → xuddi menyu tugmasi bosilgandek
  if (data === 'bkf:get' || data === 'bkf:new') return booksLinkSend(chatId, data === 'bkf:new');
  if (data.startsWith('go:') && GO[data.slice(3)]) {
    await setSession(chatId, null);
    return onMessage({ chat: { id: chatId, type: 'private' }, from: q.from, text: GO[data.slice(3)] });
  }
  if (data.startsWith('sec:') && SECTIONS[data.slice(4)]) return sectionOpen(chatId, data.slice(4), true);
  if (data === 'home') return startMsg(chatId, { from: q.from });
  // Qo'ng'iroqchalar va narx
  if (data === 'bls') return bellsView(chatId);
  if (data.startsWith('bl:') && s.step === 'bells') return bellDetail(chatId, Number(data.slice(3)));
  if (data.startsWith('bd:') && s.step === 'bells') return bellAction(chatId, Number(data.slice(3)), false, q.from);
  if (data.startsWith('bo:') && s.step === 'bells') return bellAction(chatId, Number(data.slice(3)), true, q.from);
  if (data === 'bda' && s.step === 'bells') return void send(chatId, `🧹 ${s.data.list?.length || 0} ta qo‘ng‘iroqchani tozalaymizmi?`, { reply_markup: { inline_keyboard: [[ib('✅ Ha', 'bdy'), ib('❌ Yo‘q', 'x')]] } });
  if (data === 'bdy' && s.step === 'bells') return bellsClearAll(chatId, q.from);
  if (data === 'prl') return priceView(chatId);
  if (data === 'prf') return priceView(chatId, true);
  if (data.startsWith('pgr:')) return priceGroupView(chatId, Number(data.slice(4)));
  if (data.startsWith('pfx:')) { const [, gi, si] = data.split(':'); return priceConfirm(chatId, Number(gi), Number(si), 'norm'); }
  if (data.startsWith('pga:')) return priceConfirm(chatId, Number(data.slice(4)), 'all', 'norm');
  if (data.startsWith('pgc:')) return priceConfirm(chatId, Number(data.slice(4)), 'all', 'course');
  if (data === 'pok') return priceApply(chatId, q.from);
  // SMS
  if (data === 'sms') return smsStart(chatId);
  if (data.startsWith('sm1:') && s.step === 'find') { const st = s.data.found?.[Number(data.slice(4))]; if (st) return smsStart(chatId, [{ id: st.id, name: st.name, balance: st.balance }]); }
  if (data.startsWith('sma:') && s.step === 'sms') return smsPickAudience(chatId, data.slice(4));
  if (data.startsWith('smt:') && s.step === 'sms' && s.data.list) { await setSession(chatId, 'sms', { ...s.data, to: data.slice(4) }); return smsAskText(chatId); }
  if (data.startsWith('smx:') && s.step === 'sms' && s.data.to) {
    const k = data.slice(4);
    if (k === 'own') { await setSession(chatId, 'sms_text', s.data); return void send(chatId, '✍️ SMS matnini yozing ({ism} va {qarz} ishlatish mumkin):', { reply_markup: CANCEL_KB }); }
    return smsPreview(chatId, k === 'def' ? DEFAULT_SMS : (s.data.tpls?.[Number(k)]?.content || DEFAULT_SMS));
  }
  if (data.startsWith('smi:') && (s.step === 'sms' || s.step === 'sms_confirm')) {
    await setSession(chatId, 'sms', { ...s.data, integrationId: s.data.integrations?.[Number(data.slice(4))]?.id });
    return smsPreview(chatId, s.data.text);
  }
  if (data === 'smok') return smsSend(chatId, q.from);
  // Rollar
  if (data.startsWith('ua:')) { const [, id, r] = data.split(':'); if (!['top', 'senior', 'director', 'service', 'teacher', 'media', 'finance', 'call', 'blocked'].includes(r)) return; await setRole(chatId, Number(id), r as Role, q.from); if (r === 'finance') await finBranchPick(Number(id)).catch(() => {}); return; }
  if (data.startsWith('ur:')) {
    const id = data.slice(3);
    return void send(chatId, 'Yangi rol:', { reply_markup: { inline_keyboard: [[ib('👑 Top', `ua:${id}:top`), ib('🧭 Katta', `ua:${id}:senior`), ib('🎧 Servis', `ua:${id}:service`), ib('👩‍🏫 O‘qituvchi', `ua:${id}:teacher`)], [ib('👔 Rahbar', `ua:${id}:director`), ib('🎬 Media', `ua:${id}:media`), ib('⛔ Bloklash', `ua:${id}:blocked`)], [ib('💼 Moliyachi', `ua:${id}:finance`), ib('📞 Call center', `ua:${id}:call`)], [ib('✏️ Ism / raqamni tahrirlash', `ue:${id}`)]] } });
  }
  if (data === 'adm:users') return usersPanel(chatId);
  if (data === 'adm:home') return adminPanel(chatId);
  if (data.startsWith('epr:')) return eprCallback(chatId, data, s);
  if (data.startsWith('bf:')) return bfCallback(chatId, data, s);
  if (data.startsWith('olq:')) return olqCallback(chatId, data);
  if (data.startsWith('xh:') || data.startsWith('xt:') || data.startsWith('xk:')) return examHubCallback(chatId, data);
  if (data === 'ub:list') return blockedPanel(chatId);
  if (data === 'vch:r') return voucherView(chatId, true);
  if (/^ue:[np]:\d+$/.test(data)) { const [, f, id] = data.split(':'); await setSession(chatId, 'ue_edit', { tgId: Number(id), field: f }); return void send(chatId, f === 'p' ? '📱 Yangi raqamni yozing (+998 90 123 45 67):' : '👤 Yangi ism-familiyani yozing:', { reply_markup: CANCEL_KB }); }
  if (/^ue:\d+$/.test(data)) return userEditMenu(chatId, Number(data.slice(3)));
  if (data === 'adm:report') return report(chatId);
  if (data === 'adm:sync') return sync(chatId);
  // Davomat / xavf
  if (data.startsWith('vb:')) {
    const [, view, bid] = data.split(':');
    const b = bid === 'all' ? null : bid;
    if (role() === 'service' && !['att', 'atty', 'risk', 'calls'].includes(view)) return void send(chatId, '⛔ Ruxsat yo‘q.');
    await setViewBranch(b);
    if (view === 'fday') return finDailyView(chatId, b);
    if (view === 'calls') return finCallsView(chatId, b);
    if (view === 'dbt' || view === 'dbta') return debtors(chatId, view === 'dbta' ? 'all' : 'active', b);
    if (view === 'st') return stats(chatId, b);
    if (view === 'att' || view === 'atty') return attendanceView(chatId, view === 'atty' ? 'yesterday' : 'today', b);
    if (view === 'risk') return riskView(chatId, b);
    if (view === 'nst') return newStudentsView(chatId, 'm', b);
    return;
  }
  if (data.startsWith('att:')) return attendanceView(chatId, data.slice(4) as any);
  if (data.startsWith('ac:') && s.step === 'att') { const st = s.data.list?.[Number(data.slice(3))]; if (st) return askStudentNote(chatId, st, 'att'); }
  if (data.startsWith('ch:') && s.step === 'find') { const st = s.data.found?.[Number(data.slice(3))]; if (st) return commentHistory(chatId, st); }
  if (data.startsWith('fn:') && s.step === 'find') { const st = s.data.found?.[Number(data.slice(3))]; if (st) return askStudentNote(chatId, st, 'find'); }
  if (data === 'fnw' && s.step === 'hist' && s.data.st) return askStudentNote(chatId, s.data.st, 'hist');
  if (data.startsWith('rc:') && s.step === 'risk') { const st = s.data.list?.[Number(data.slice(3))]; if (st) return askStudentNote(chatId, st, 'risk'); }
  // O'qituvchilar
  if (data.startsWith('trp:')) return teachersView(chatId, data.slice(4) as any);
  if (data.startsWith('txl:')) return teacherExcel(chatId, data.slice(4) as any);
  if (data === 'tnew') return newTaskPickTeacher(chatId);
  if (data.startsWith('tt:') && s.step === 'tnew') {
    const teacher = s.data.teachers?.[Number(data.slice(3))];
    if (!teacher) return;
    await setSession(chatId, 'tnew', { ...s.data, teacher });
    return void send(chatId, `👩‍🏫 ${esc(teacher.name)}\n\nQaysi davrdagi arxiv o‘quvchilar?`, { reply_markup: { inline_keyboard: [[ib('Bu oy', 'tp:m'), ib('O‘tgan oy', 'tp:pm')]] } });
  }
  if (data.startsWith('tp:') && s.step === 'tnew' && s.data.teacher) {
    await setSession(chatId, 'tnew', { ...s.data, period: data.slice(3) });
    return void send(chatId, '⏰ Muddat (deadline):', { reply_markup: { inline_keyboard: [[ib('1 kun', 'td:1'), ib('2 kun', 'td:2'), ib('3 kun', 'td:3'), ib('1 hafta', 'td:7')]] } });
  }
  if (data.startsWith('td:') && s.step === 'tnew' && s.data.period) return createTask(chatId, s, Number(data.slice(3)), q.from);
  if (data.startsWith('tk:')) return openTask(chatId, Number(data.slice(3)));
  if (data.startsWith('ti:')) { const [, id, idx] = data.split(':'); return taskItemAsk(chatId, Number(id), Number(idx)); }
  if (data.startsWith('tc:')) {
    await admin.from('crm_edu_tasks').update({ status: 'cancelled' }).eq('id', Number(data.slice(3)));
    return void send(chatId, '⛔ Vazifa bekor qilindi.', { reply_markup: menu() });
  }
  if (data.startsWith('my:')) return myStats(chatId, data.slice(3) as any);
  if (data === 'acc') return accountView(chatId);
  if (data === 'acl') return accountAskPhone(chatId);
  if (data === 'acu') { await edu('unlinkAccount', { phone: me()?.phone || '' }); return void send(chatId, '❌ Edutizim akkaunti uzildi.', { reply_markup: menu() }); }
  if (data.startsWith('nst:')) return newStudentsView(chatId, data.slice(4) as any);
  if (data.startsWith('mgv:')) return managersView(chatId, data.slice(4) as any);
  if (data.startsWith('mys:')) return managerMyStats(chatId, data.slice(4) as any);
  // Statistika, xarajatlar, qarzdorlar
  if (data === 'dbt:active' || data === 'dbt:all') return debtors(chatId, data === 'dbt:all' ? 'all' : 'active');
  if (data === 'dbt:t') return debtTeachers(chatId);
  if (data.startsWith('dbt:t:')) return debtTeacher(chatId, data.slice(6));
  if (data === 'st:sync') { await sync(chatId); return stats(chatId); }
  if (data.startsWith('ex:')) return expenses(chatId, data.slice(3) as Period);
  if (data.startsWith('inkd:')) return inkdCallback(chatId, data, s, q.from);
  if (data === 'flg:start') return finLoginStart(chatId);
  if (data.startsWith('fbs:')) {
    const bid = data.slice(4);
    const brs = await finBranches();
    if (bid !== 'all' && !brs.some(b => b.id === bid)) return void send(chatId, 'Filial topilmadi.');
    await admin.from('crm_edu_bot_users').update({ branch_id: bid === 'all' ? null : bid }).eq('tg_id', chatId);
    const nm = bid === 'all' ? 'Barcha filiallar' : brShort(brs.find(b => b.id === bid)?.name || '');
    return void send(chatId, `✅ Filial: <b>${esc(nm)}</b>\nEndi 📞 qo‘ng‘iroqlar, 🤝 va’dalar, 📊 nazorat va 💼 KPI shu filial bo‘yicha.`, { reply_markup: menu() });
  }
  if (data.startsWith('fa:')) return callAssistCallback(chatId, data, s, q.from);
  if (data.startsWith('fin:')) return finCallback(chatId, data, s, q.from);
  if (data.startsWith('rent:')) return rentCallback(chatId, data, s, q.from);
  if (data.startsWith('chl:')) return chalCallback(chatId, data);
  if (data.startsWith('lvt:')) return lvlOpen(chatId, Number(data.slice(4)));
  if (data.startsWith('fcd:')) return cardsCallback(chatId, data);
  if (data === 'bv:l') return bonusVouchersView(chatId);
  if (data.startsWith('bv:u:')) { if (!['top', 'finance'].includes(role())) return void send(chatId, '⛔ Faqat moliyachi yoki top menejer.'); await admin.from('crm_edu_bonus_vouchers').update({ status: 'used', used_at: new Date().toISOString(), used_by: me()?.full_name || q.from?.first_name || '' }).eq('id', Number(data.slice(5))).eq('status', 'new'); return bonusVouchersView(chatId); }
  if (data.startsWith('gr:')) return grCallback(chatId, data, s, q);
  if (data.startsWith('lu:')) return luCallback(chatId, data, s, q);
  if (data.startsWith('dj:')) return djCallback(chatId, data, s, q);
  if (data.startsWith('ind:')) return indCallback(chatId, data, s, q);
  if (data.startsWith('eng:')) return engCallback(chatId, data, s, q);
  if (data.startsWith('fp:')) return fpCallback(chatId, data, s, q.from);
  if (data.startsWith('fc:')) return finCallMark(chatId, data, s, q.from);
  if (data.startsWith('fbr:')) { if (role() !== 'top') return; const [, tg0, bid] = data.split(':'); await admin.from('crm_edu_bot_users').update({ branch_id: bid === 'all' ? null : bid }).eq('tg_id', Number(tg0)); return void send(chatId, '✅ Moliyachi filiali saqlandi.'); }
  if (data.startsWith('ink:')) return inkassa(chatId, data.slice(4));
  if (data === 'sch:r') return scheduleSend(chatId, true);
  if (data.startsWith('ph:')) return phonesCallback(chatId, data);
  if (data.startsWith('sup:d:')) return supplierReady(chatId, Number(data.slice(6)));
  if (data.startsWith('pub:')) return pubCallback(chatId, data, s);
  if (data.startsWith('bkd:')) return bookDebtCallback(chatId, data);
  if (data === 'pdfa:list') return pdfListFor(chatId, null, 'pdfa:o:');
  if (data.startsWith('pdfa:o:')) { const { data: x } = await admin.from('crm_edu_book_pdfs').select('*').eq('id', Number(data.slice(7))).maybeSingle(); return x ? void pdfSend(chatId, x) : void send(chatId, 'Fayl topilmadi.'); }
  if (data.startsWith('pdf:')) return pdfCallback(chatId, data, s, q.from);
  if (data.startsWith('sup:')) return catalogCallback(chatId, data, s, q.from);
  if (data.startsWith('bkt:')) return bookTeacherCallback(chatId, data, s, q.from);
  if (data.startsWith('bko:')) return bookOrderAction(chatId, data, q.from);
  if (data.startsWith('bkl:')) return bookLibrary(chatId, data);
  if (data.startsWith('om:')) return stockCallback(chatId, data);
  if (data.startsWith('pa:')) return preApproveCallback(chatId, data);
  if (data.startsWith('al:')) return allowedCallback(chatId, data);
  if (data === 'rp:hub') return reportsHub(chatId);
  if (data.startsWith('rp:')) { await typing(chatId); return void send(chatId, await summaryReport(data.slice(3) as any), { reply_markup: { inline_keyboard: [[ib('📑 Boshqa hisobotlar', 'rp:hub')]] } }); }
  if (data === 'ai:new') {
    await admin.from('crm_ai_chats').update({ history: [] }).eq('tg_id', q.from.id);
    await admin.from('crm_ai_media').delete().eq('tg_id', q.from.id);
    await setSession(chatId, 'ai', {});
    return void send(chatId, '🧹 Yangi suhbat boshlandi. Savolingizni yozing yoki rasm/video yuboring.', { reply_markup: CANCEL_KB });
  }
  if (data === 'sch:a') return scheduleSend(chatId, false, true);
  if (data.startsWith('exc:')) return expenseCategory(chatId, Number(data.slice(4)));
  if (data.startsWith('pay:')) {
    const st = (s.data.found || [])[Number(data.slice(4))];
    if (!st) return void send(chatId, 'Qaytadan qidiring.', { reply_markup: menu() });
    return kassaStart(chatId, 'in', st);
  }
  // Lid
  if (data.startsWith('lc:') && s.step === 'lead_course') {
    const c = data === 'lc:-' ? null : (s.data.courses || [])[Number(data.slice(3))];
    const { courses: _c, ...rest } = s.data;
    return leadAskManager(chatId, { ...rest, courseId: c?.id || null, courseName: c?.name || '' });
  }
  if (data === 'lf' && s.step === 'lead_dup') { const { found: _f, ...rest } = s.data; return leadCourse(chatId, { ...rest, kind: 'lead' }); }
  if (data.startsWith('lo:') && s.step === 'lead_dup') return leadPickStudent(chatId, s.data, (s.data.found || [])[Number(data.slice(3))]);
  if (data.startsWith('oq:') && s.step === 'ord_q') return leadPickStudent(chatId, s.data, (s.data.found || [])[Number(data.slice(3))]);
  if (data.startsWith('lm:') && s.step === 'lead_mgr') { const { mgrs, ...rest } = s.data; return leadSubmit(chatId, rest, (mgrs || [])[Number(data.slice(3))], q.from); }
  if (data.startsWith('lq:')) return leadDecide(chatId, data, q.from);
  if (data.startsWith('cq:')) return callDecide(chatId, data, s, q.from);
  // Kassa
  if (data.startsWith('kt:') && s.step === 'k_type') {
    const t = (s.data.types || [])[Number(data.slice(3))];
    if (!t) return;
    if (t.subtype === 'student' && !s.data.student) {
      await setSession(chatId, 'k_student', { ...s.data, type: t });
      return void send(chatId, `${esc(t.name)}\n\n👤 O‘quvchining ismi yoki telefon raqamini yozing:`, { reply_markup: CANCEL_KB });
    }
    await setSession(chatId, 'k_amount', { ...s.data, type: t });
    return void send(chatId, `${s.data.kind === 'in' ? '💰' : '💸'} <b>${esc(t.name)}</b>\n\n💵 Summani yozing (masalan: <code>150000</code> yoki <code>150k</code>):`, { reply_markup: CANCEL_KB });
  }
  if (data.startsWith('ks:') && s.step === 'k_student') {
    const st = (s.data.found || [])[Number(data.slice(3))];
    if (!st) return;
    const { found: _f, ...rest } = s.data;
    await setSession(chatId, 'k_amount', { ...rest, student: st });
    return void send(chatId, `${line(st)}\n\n💵 Summani yozing:`, { reply_markup: CANCEL_KB });
  }
  if (data.startsWith('km:') && s.step === 'k_method') {
    const method = (s.data.methods || [])[Number(data.slice(3))];
    if (!method) return;
    const d: any = { ...s.data, method };
    if ((d.cashboxes || []).length > 1) {
      await setSession(chatId, 'k_cashbox', d);
      return void send(chatId, '🏦 Qaysi kassa?', { reply_markup: { inline_keyboard: d.cashboxes.map((c: any, i: number) => [ib(`🏦 ${String(c.name).slice(0, 34)}${c.main ? ' ⭐' : ''}`, `kb:${i}`)]) } });
    }
    return askComment(chatId, { ...d, cashbox: d.cashboxes[0] });
  }
  if (data.startsWith('kb:') && s.step === 'k_cashbox') {
    const cashbox = (s.data.cashboxes || [])[Number(data.slice(3))];
    if (!cashbox) return;
    return askComment(chatId, { ...s.data, cashbox });
  }
  if (data === 'ok') {
    if (s.step !== 'k_confirm') return void send(chatId, s.step === 'k_busy' ? '⏳ Yozilmoqda…' : 'Amal eskirgan. Qaytadan boshlang.', { reply_markup: menu() });
    return execute(chatId, s.data, q.from);
  }
  if (data.startsWith('kx:')) {
    const by = q.from?.username ? '@' + q.from.username : (q.from?.first_name || '');
    const r = await edu('kassaCancel', { asTg: chatId, transactionId: data.slice(3), by });
    if (r.ok && q.message?.message_id) await tg(await token(), 'editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    await send(chatId, r.ok ? '↩️ Kassa amali bekor qilindi (Edutizim’da “bekor qilingan” bo‘lib turadi).' : `⚠️ Bekor qilib bo‘lmadi: ${esc(r.error)}`, { reply_markup: menu() });
    if (r.ok) await notifyOthers(`↩️ Kassa amali bekor qilindi · ${esc(by)}`, q.from?.id);
    if (r.ok) await admin.from('crm_edu_book_orders').update({ out_tx: null, out_amount: null, out_at: null, out_by: null }).eq('out_tx', data.slice(3));
    return;
  }
  return void send(chatId, 'Amal eskirgan. Pastdagi tugmalardan qaytadan boshlang.', { reply_markup: menu() });
}

// =========================================================
// 📱 Markaz Mini App API (web/markaz.html) — botdagi bo'limlar ilovada
// Kirish: Telegram initData imzosi → resolveUser → botdagi kontekst (rol, menyu) bilan shu funksiyalar.
// Ruxsatlar botdagidek (GO_ROWS / SECTIONS / ACCESS). Ilovada ishlamaydigan bo'lim — botda ochiladi (?start=go_<kod>).
// =========================================================
const MINI_ROLES = ['top', 'senior', 'service', 'teacher', 'media', 'finance'];
// Ilova ichida ishlaydiganlar (qolganlari botga havola)
const MINI_NATIVE = new Set(['dmy', 'myvazifa', 'davomat', 'kassa', 'qidir', 'qarz', 'xavf', 'myqarz', 'natijam', 'stat', 'yangi', 'jadval', 'djadval', 'bitir', 'lvup', 'bitirlar']);
// "⭐ Asosiy" guruhi — shaxsiy ish bo'limlari; qolganlari botdagi katta bo'limlar (SECTIONS) bo'yicha
const MINI_MAIN = ['dmy', 'myvazifa', 'natijam', 'myqarz', 'bitir', 'lvup', 'djadval', 'p25', 'chal'];
const MINI_KASSA_ROLES = ['top', 'senior', 'finance'];
// Avto vazifa → shu ishni bajaradigan bo'lim
const DT_GO: Record<string, string> = { att: 'davomat', risk: 'xavf', calls: 'fcall', prom: 'fprom', plan25: 'p25' };
const miniJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });

const GO_BY_LABEL: Record<string, string> = Object.fromEntries(Object.entries(GO).map(([k, v]) => [v, k]));
// Rolning hamma bo'limlari: katta menejerlarga — 5 katta bo'lim ichidagilar; boshqalarga — pastki menyu + bosh sahifa tugmalari
function miniCodes(r: Role, director: boolean, book: boolean): string[] {
  let raw: string[];
  if (!director && SECTION_ROLES.includes(r)) raw = ['chal', ...Object.keys(SECTIONS).flatMap(k => sectionItems(k, r))];
  else {
    const kbd: any = director ? MENU_DIRECTOR : r === 'teacher' && book ? MENU_TEACHER_BOOK : menuFor(r);
    const fromMenu = ((kbd?.keyboard || []) as any[][]).flat().map(b => GO_BY_LABEL[b?.text]).filter(Boolean);
    raw = [...fromMenu, ...(GO_ROWS[director ? 'director' : r === 'teacher' && book ? 'teacherBook' : r] || []).flat()];
  }
  const codes = [...new Set(raw)].filter(k => GO[k] && (!ACCESS[GO[k]] || ACCESS[GO[k]].includes(r)));
  if (MINI_KASSA_ROLES.includes(r) && !director) codes.unshift('kassa');
  return codes;
}
async function miniHome(tgId: number) {
  const r = role(), u = me(), st = als.getStore();
  const director = !!u?.director;
  const codes = miniCodes(r, director, !!st?.book);
  const [{ data: dOpen }, { data: tOpen }, bot] = await Promise.all([
    DT_ROLES.includes(r) && !director ? admin.from('crm_daily_tasks').select('id').eq('day', ymdNow()).eq('tg_id', tgId).eq('status', 'open') : Promise.resolve({ data: [] as any[] }),
    codes.includes('myvazifa') ? admin.from('crm_edu_tasks').select('id').eq('teacher_tg', tgId).in('status', ['open', 'overdue']) : Promise.resolve({ data: [] as any[] }),
    eduBotUsername()
  ]);
  const badge: Record<string, number> = { dmy: dOpen?.length || 0, myvazifa: tOpen?.length || 0 };
  const groups: { key: string; title: string; items: any[] }[] = [{ key: 'main', title: '⭐ Asosiy', items: [] }, ...Object.entries(SECTIONS).map(([k, v]) => ({ key: k, title: v.label, items: [] as any[] }))];
  for (const c of codes) {
    const sec = c === 'kassa' ? 'fin' : MINI_MAIN.includes(c) ? 'main' : Object.keys(SECTIONS).find(k => SECTIONS[k].items.includes(c)) || 'main';
    const label = c === 'kassa' ? '💰 Kassa' : GO[c];
    groups.find(g => g.key === sec)!.items.push({ code: c, label, native: MINI_NATIVE.has(c), ...(badge[c] ? { badge: badge[c] } : {}) });
  }
  const name = String(u?.full_name || st?.from?.first_name || '').trim();
  return { ok: true, name, role: director ? ROLE_NAME.director : ROLE_NAME[r] || r, bot, day: dmyY(ymdNow()), groups: groups.filter(g => g.items.length) };
}
async function miniTasks(tgId: number) {
  const r = role(), director = !!me()?.director;
  const daily = DT_ROLES.includes(r) && !director;
  if (daily) await dtRefresh(tgId).catch(e => console.error('mini dt refresh', e));
  const [list, cfg, tt] = await Promise.all([
    daily ? dtToday(tgId) : Promise.resolve([] as any[]),
    dtCfg(),
    r === 'teacher' ? admin.from('crm_edu_tasks').select('id,title,status,deadline,items').eq('teacher_tg', tgId).in('status', ['open', 'overdue']).order('deadline') : Promise.resolve({ data: [] as any[] })
  ]);
  const pctOf = (t: any) => { const a = t.kind === 'plan25' ? Number(t.progress?.sum ?? t.progress) : Number(t.progress), b = t.kind === 'plan25' ? Number(t.target?.sum ?? t.target) : Number(t.target); return b > 0 && Number.isFinite(a) ? Math.max(0, Math.min(100, Math.round(100 * a / b))) : null; };
  return {
    ok: true, day: dmyY(ymdNow()), end: hh(cfg.end), daily,
    tasks: list.map(t => ({ id: t.id, title: String(t.title || ''), kind: t.kind, auto: !!t.auto, status: t.status, prog: dtProg(t), pct: t.auto ? pctOf(t) : null, report: t.report ? String(t.report).slice(0, 300) : '', penalty: t.status === 'missed' ? Number(t.penalty) || 0 : 0, go: t.auto ? DT_GO[t.kind] || null : null })),
    teacher: (tt.data || []).map((t: any) => { const p = prog(t); return { id: t.id, title: String(t.title || ''), status: t.status, due: `${dmy(new Date(t.deadline).getTime())} ${hm(t.deadline)}`, left: left(t.deadline), n: p.n, d: p.d }; })
  };
}
async function miniTTask(tgId: number, id: number) {
  const { data: t } = await admin.from('crm_edu_tasks').select('*').eq('id', id).maybeSingle();
  if (!t || Number(t.teacher_tg) !== tgId) return null;
  return t;
}
// ---- 🔍 O'quvchi / 🔴 Qarzdorlar / ⚠️ Xavf ostida (ma'lumot — botdagi funksiyalardan) ----
const miniNote = (c: any) => { const n = noteOf(c); return { who: String(n.who || ''), via: n.via, at: n.at ? `${dmy(new Date(n.at).getTime())} ${hm(n.at)}` : '', text: String(n.text || '').slice(0, 500) }; };
const miniStu = (x: any, notes: any[] = []) => ({
  id: String(x.id), name: String(x.name || ''), phone: String(x.phone || ''), balance: Number(x.balance) || 0, groups: String(x.groups || '').slice(0, 200), status: String(x.status || ''), active: !!x.active,
  month: x.month ? { until: x.month.until, lessons: x.month.lessons, total: x.month.total, due: x.month.due, unknown: !!x.month.unknown } : null, notes: (notes || []).map(miniNote)
});
// Filial tanlash: qarzdorlarda — top/katta menejer, xavfda — servis ham (botdagi vb: qoidasi)
const MINI_BR: Record<string, string[]> = { debt: ['top', 'senior'], risk: ['top', 'senior', 'service'], stats: ['top', 'senior', 'service'], nst: ['top', 'senior', 'service'] };
async function miniBranch(view: 'debt' | 'risk' | 'stats' | 'nst', p: any) {
  const can = MINI_BR[view].includes(role());
  if (can && p.branch !== undefined) await setViewBranch(!p.branch || p.branch === 'all' ? null : String(p.branch));
  const b = await viewBranch();
  const brs = can ? await finBranches() : [];
  return { b, branch: b, branches: brs.length >= 2 ? brs.map(x => ({ id: x.id, name: brShort(x.name).replace(/^Qarshi\s+/i, '') })) : [] };
}
async function miniStudentRow(id: string) {
  const { data } = await admin.from('crm_edu_students').select('id,full_name,phone,groups,data').eq('id', id).maybeSingle();
  if (!data) return null;
  const [st] = await withMonthDue([toStudent(data)]);
  return { st, branch: brShort(String((data as any).data?._branch?.name || '')) };
}
async function miniStudentApi(a: string, p: any, tgId: number): Promise<any> {
  const r = role();
  const can = (label: string) => !!ACCESS[label]?.includes(r);
  const deny = { ok: false, msg: '⛔ Bu bo‘lim sizning rolingiz uchun yopiq.' };
  if (a === 'find') {
    if (!can(B_FIND)) return deny;
    const q = String(p.q || '').trim();
    if (q.length < 3) return { ok: true, list: [] };
    const list = await eduFind(q);
    const cm = list.length ? (await edu('commentsFor', { studentIds: list.map(x => x.id), limit: 2 })).comments || {} : {};
    return { ok: true, list: list.map(x => miniStu(x, cm[x.id])) };
  }
  if (a === 'student') {
    if (!can(B_FIND) && !can(B_RISK)) return deny;
    const row = await miniStudentRow(String(p.id || ''));
    if (!row) return { ok: false, msg: 'O‘quvchi topilmadi.' };
    const cm = (await edu('commentsFor', { studentIds: [row.st.id], limit: 10 })).comments || {};
    return { ok: true, student: { ...miniStu(row.st, cm[row.st.id]), branch: row.branch }, canBot: can(B_FIND), canPay: r === 'top' };
  }
  if (a === 'note') {
    if (!can(B_FIND) && !can(B_RISK)) return deny;
    const text = String(p.text || '').trim();
    if (text.length < 3) return { ok: false, msg: 'Izohni to‘liqroq yozing.' };
    const row = await miniStudentRow(String(p.id || ''));
    if (!row) return { ok: false, msg: 'O‘quvchi topilmadi.' };
    const res = await edu('comment', { studentId: row.st.id, text: text.slice(0, 950), prefix: `[Bot · ${me()?.full_name || als.getStore()?.from?.first_name || 'Xodim'}] `, asTg: tgId });
    if (!res.ok) return { ok: false, msg: `⚠️ Yozilmadi: ${String(res.error || 'Edutizim javob bermadi')}` };
    mgrSnapReset();
    return { ok: true, personal: !!res.personal };
  }
  // 🤖 To'lov / va'da / SMS — botdagi o'quvchi xabari (tugmalari bilan) chatda ochiladi
  if (a === 'botStudent') {
    if (!can(B_FIND)) return deny;
    const row = await miniStudentRow(String(p.id || ''));
    if (!row) return { ok: false, msg: 'O‘quvchi topilmadi.' };
    const job = findShow(tgId, [row.st]).catch(e => console.error('mini botStudent', e));
    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(job); else await job;
    return { ok: true };
  }
  if (a === 'debtors') {
    if (!can(B_DEBT)) return deny;
    const scope = p.scope === 'all' ? 'all' : 'active';
    const B = await miniBranch('debt', p);
    const list = await debtorsData(scope, B.b);
    return { ok: true, scope, branch: B.branch, branches: B.branches, count: list.length, total: list.reduce((x, y) => x + y.balance, 0), list: list.slice(0, 400).map(x => ({ id: String(x.id), name: String(x.name || ''), phone: String(x.phone || ''), balance: x.balance, active: !!x.active, groups: String(x.groups || '').slice(0, 80) })) };
  }
  if (a === 'debtTeachers') {
    if (!can(B_DEBT)) return deny;
    const D = await debtTeachersData();
    return {
      ok: true, unique: D.unique, total: D.total,
      list: D.list.map(t => { const pc = D.pcts[t.id]?.pct ?? null; return { id: t.id, name: t.name, n: t.list.length, total: t.total, pct: pc, share: share(-t.total, pc) }; }),
      loose: { n: D.loose.length, total: D.loose.reduce((x, y) => x + y.balance, 0) }
    };
  }
  if (a === 'debtTeacher') {
    const own = r === 'teacher';
    if (!own && !can(B_DEBT)) return deny;
    const tid = own ? String(me()?.employee_id || '') : String(p.tid || '');
    if (!tid) return { ok: false, msg: '⚠️ Profilingiz Edutizimdagi ustozga bog‘lanmagan — top menejerga ayting.' };
    const D = await debtTeacherData(tid);
    if (!D) return { ok: true, empty: true, own };
    return {
      ok: true, own, name: D.t.name, n: D.L.length, total: D.total, mustOk: !!D.mp?.ok, mustTotal: D.mustTotal, pct: D.p, pctLabel: D.pc?.label || '',
      share: share(-D.total, D.p), mustShare: share(D.mustTotal, D.p),
      list: D.L.map((x: any) => ({ id: String(x.id), name: String(x.name || ''), balance: x.balance, must: D.must[x.id] ? Number(D.must[x.id].mustPay) || 0 : null, group: String(x.group || '').slice(0, 60), phone: String(x.phone || '') }))
    };
  }
  if (a === 'risk') {
    if (!can(B_RISK)) return deny;
    const B = await miniBranch('risk', p);
    const R = await riskData(B.b);
    if (!R.ok) return { ok: false, msg: `⚠️ Edutizim: ${R.error}` };
    return {
      ok: true, branch: B.branch, branches: B.branches, red: R.rows.filter((x: any) => x.streak >= 3).length,
      rows: R.rows.map((x: any) => ({ id: String(x.studentId), name: String(x.name || ''), streak: Number(x.streak) || 0, unreasonable: Number(x.unreasonable) || 0, group: String(x.group || ''), teacher: firstName(x.teacher), phone: String(x.phone || ''), dates: (x.dates || []).map((d: string) => dmy(new Date(d).getTime())), manager: firstName(x.manager) || '', br: String(x._br || ''), note: (R.cm[x.studentId] || [])[0] ? miniNote(R.cm[x.studentId][0]) : null }))
    };
  }
  return null;
}
// ---- 📊 Mening natijam / 📈 Statistika / 🆕 Yangi talabalar ----
const miniWhich = (w: any) => (w === 'pm' || /^\d{4}-\d{2}$/.test(String(w || '')) ? String(w) : 'm');
const miniMonths = (which: string) => { const ms = lastMonths(6); const cur = /^\d{4}-\d{2}$/.test(which) ? which : ms[which === 'pm' ? 1 : 0].key; return { months: ms.map(m => ({ key: m.key, short: m.short })), month: cur }; };
const miniDay = (d: any) => { const t = new Date(d).getTime(); return Number.isFinite(t) ? dmy(t) : ''; };
async function miniStatsApi(a: string, p: any): Promise<any> {
  const r = role();
  const can = (label: string) => !!ACCESS[label]?.includes(r);
  const deny = { ok: false, msg: '⛔ Bu bo‘lim sizning rolingiz uchun yopiq.' };
  if (a === 'myResult') {
    if (!can(B_MY)) return deny;
    const which = miniWhich(p.which), M = miniMonths(which);
    if (r === 'teacher') {
      const u = me();
      if (!u?.employee_id) return { ok: false, msg: '⚠️ Edutizim’dagi o‘qituvchi profilingiz topilmadi (telefon mos emas). Top menejerga murojaat qiling.' };
      const rep = await teacherReport(which, u.employee_id);
      if (!rep.ok) return { ok: false, msg: `⚠️ ${String(rep.error || 'Edutizim javob bermadi')}` };
      const t = (rep.teachers || []).find((x: any) => x.teacherId === u.employee_id);
      if (!t) return { ok: true, kind: 'teacher', none: true, label: rep.label, ...M };
      return {
        ok: true, kind: 'teacher', label: rep.label, ...M, start: t.start, now: t.now, delta: t.delta, groups: (t.groups || []).slice(0, 30),
        conversion: t.conversion, converted: t.converted, trials: t.trials, leftActive: (t.leftActive || []).length, graduated: (t.graduated || []).length,
        joined: (t.joined || []).slice(0, 60).map((x: any) => ({ name: String(x.name || ''), group: String(x.group || ''), date: miniDay(x.date) })),
        left: (t.left || []).slice(0, 60).map((x: any) => ({ name: String(x.name || ''), phone: String(x.phone || ''), group: String(x.group || ''), date: miniDay(x.date), reason: String(x.reason || '').slice(0, 120) }))
      };
    }
    const rep = await teacherReport(which);
    if (!rep.ok) return { ok: false, msg: `⚠️ ${String(rep.error || 'Edutizim javob bermadi')}` };
    const m = myManager(rep);
    if (!m) return { ok: true, kind: 'service', none: true, label: rep.label, name: String(me()?.full_name || ''), ...M };
    const ms = (rep.managers || []).filter((x: any) => x.conversion !== null).sort((x: any, y: any) => (y.conversion ?? 0) - (x.conversion ?? 0));
    const mine = (rep.newStudents || []).filter((x: any) => x.managerId === m.id);
    const row = (x: any) => ({ id: String(x.id || ''), name: String(x.name || ''), group: String(x.group || ''), date: miniDay(x.date), leftAt: x.leftAt ? miniDay(x.leftAt) : '', reason: String(x.reason || '').slice(0, 120) });
    return {
      ok: true, kind: 'service', label: rep.label, ...M, name: m.name, conversion: m.conversion, converted: m.converted, trials: m.trials,
      rank: ms.findIndex((x: any) => x.id === m.id) + 1, of: ms.length, newStudents: m.newStudents, left: m.left, center: rep.center?.conversion ?? null,
      active: mine.filter((x: any) => x.state === 'active').slice(0, 80).map(row), gone: mine.filter((x: any) => x.state !== 'active').slice(0, 80).map(row), canOpen: can(B_FIND)
    };
  }
  if (a === 'stats') {
    if (!can(B_STATS)) return deny;
    const B = await miniBranch('stats', p);
    return { ok: true, branch: B.branch, branches: B.branches, ...(await statsData(B.b)) };
  }
  if (a === 'newStudents') {
    if (!can(B_NEW)) return deny;
    const which = miniWhich(p.which);
    const B = await miniBranch('nst', p);
    const D = await newStudentsData(which, B.b);
    if (!D.ok) return { ok: false, msg: `⚠️ ${D.error}` };
    return {
      ok: true, label: D.label, ...miniMonths(which), branch: B.branch, branches: B.branches, total: D.total, svc: D.svc, canOpen: can(B_FIND),
      byManager: D.byManager.map(([k, v]) => ({ name: String(k), n: v })),
      list: D.list.slice(0, 500).map((x: any) => ({ id: String(x.id || ''), name: String(x.name || ''), phone: String(x.phone || ''), date: miniDay(x.date), group: String((x.state === 'active' ? x.group : x.leftGroup || x.firstGroup || x.group) || ''), teacher: firstName(x.teacher || ''), manager: String(x.manager || '—'), state: x.state === 'active' ? 'active' : 'left', leftAt: x.leftAt ? miniDay(x.leftAt) : '', reason: String(x.reason || '').slice(0, 120) }))
    };
  }
  return null;
}
// ---- 🗓 Dars jadvali / ✍️ Jadvalni to'ldirish (ilova) ----
const plainEx = (s: string) => String(s || '').replace(/<\/?i>/g, '');
async function miniDjLesson(gid: string): Promise<{ l?: Lesson; msg?: string }> {
  const l = await djLesson(String(gid || ''));
  if (!l) return { msg: 'Guruh topilmadi (yopilgan yoki o‘chirilgan bo‘lishi mumkin).' };
  if (l.branchId !== DJ_BRANCH_ID) return { msg: `ℹ️ Dars jadvali faqat ${DJ_BRANCH_NAME} guruhlari uchun.` };
  if (l.teacherId !== String(me()?.employee_id || '') && role() !== 'top') return { msg: '⛔ Bu guruh sizniki emas.' };
  return { l };
}
async function miniJadvalApi(a: string, p: any): Promise<any> {
  const r = role();
  const can = (label: string) => !!ACCESS[label]?.includes(r);
  const deny = { ok: false, msg: '⛔ Bu bo‘lim sizning rolingiz uchun yopiq.' };
  if (a === 'schedule') {
    if (!can(B_SCHED)) return deny;
    const { data: rows, error } = await admin.from('crm_edu_groups').select('id,name,data,synced_at');
    if (error) return { ok: false, msg: `⚠️ ${error.message}` };
    const synced = Math.max(0, ...(rows || []).map((x: any) => new Date(x.synced_at).getTime() || 0));
    const emp = r === 'teacher' ? String(me()?.employee_id || '') : '';
    return {
      ok: true, stamp: synced ? `${tsUz(new Date(synced).toISOString())} holatiga` : '', today: new Date(Date.now() + TZ).getUTCDay() + 1, teacher: r === 'teacher', linked: !!emp,
      lessons: toLessons(rows || []).map(l => ({ id: l.id, name: l.name, room: l.room, start: l.start, end: l.end, days: l.days, course: l.course, sub: l.sub, teacher: l.teacher, students: l.students, branch: brShort(l.branchName).replace(/^Qarshi\s+/i, ''), own: !!emp && l.teacherId === emp }))
    };
  }
  if (a === 'djList') {
    if (!can(B_DJ)) return deny;
    const emp = me()?.employee_id;
    if (!emp) return { ok: false, msg: '⚠️ Profilingiz Edutizimdagi ustozga bog‘lanmagan — top menejerga ayting.' };
    const { lessons, prog } = await djLoad({ empId: String(emp) });
    return {
      ok: true, branch: DJ_BRANCH_NAME,
      list: lessons.map(l => { const pp = prog.get(l.id); const f = isFilled(pp); return { id: l.id, name: l.name, day: djDay(l), start: l.start, end: l.end, room: l.room, students: l.students, manual: !!l.manual, filled: f, summary: f ? djSummary(l, pp!) : '', updated: f && pp?.updated_at ? tsUz(pp.updated_at) : '' }; })
    };
  }
  if (a === 'djGet' || a === 'djSet') {
    if (!can(B_DJ)) return deny;
    const { l, msg } = await miniDjLesson(p.gid);
    if (!l) return { ok: false, msg };
    const [{ data: pr }, rules] = await Promise.all([admin.from('crm_lesson_progress').select('*').eq('group_id', l.id).maybeSingle(), djRules([l.teacherId])]);
    const type = djTypeOf(l, rules);
    const d: any = { gid: l.id, name: l.name, course: l.course, sub: l.sub, type, branchId: l.branchId, teacherId: l.teacherId, level: pr?.level || '', stage: pr?.stage || '', unit: pr?.unit || '', unitKind: pr?.unit_kind || '', topic: pr?.topic || '' };
    if (a === 'djGet') {
      const base = djLevels(d);
      const opts = [...new Set([...(type ? [type] : []), ...[d.level, d.sub].filter(x => x && !base.includes(x)), ...base])].slice(0, 16);
      return {
        ok: true, g: { id: l.id, name: l.name, day: djDay(l), start: l.start, end: l.end, room: l.room, students: l.students, manual: !!l.manual },
        type, level: d.level, stage: d.stage, unit: d.unit, unitKind: djKind(d), topic: d.topic, opts, kinds: UNIT_KINDS, stages: STAGE_UZ,
        kindQ: DJ_KIND_Q, topicEx: plainEx(DJ_TOPIC_EX[djProfile(d)]), updated: pr?.updated_at ? tsUz(pr.updated_at) : ''
      };
    }
    const lv = String(p.level ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const st = String(p.stage || '');
    if (st && !STAGE_UZ[st]) return { ok: false, msg: 'Bosqich noto‘g‘ri.' };
    const u = djParseUnit(String(p.unit ?? '').replace(/\s+/g, ' ').trim());
    const kind = UNIT_KINDS[String(p.unitKind || '')] ? String(p.unitKind) : (u.kind || d.unitKind || '');
    const topic = String(p.topic ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!st && !u.unit && !topic) return { ok: false, msg: 'Kamida bosqich, qayergacha kelgani yoki mavzuni kiriting.' };
    if (topic && topic.length < 2) return { ok: false, msg: '📝 Mavzu nomini to‘liqroq yozing.' };
    const w = await djWrite({ ...d, level: lv, stage: st, unit: u.unit, unitKind: u.unit ? (u.kind || kind) : '', topic }, als.getStore()?.from);
    if (w.error || !w.row) return { ok: false, msg: `⚠️ Saqlanmadi: ${w.error || ''}` };
    return { ok: true, summary: djSummary(null, { ...w.row, level: djLv(type, w.row.level) }) };
  }
  return null;
}
// ---------- 🎓 Bitiruvchi · 📈 Daraja ko'tarish · 🎓 Bitiruvchilar (ilova) ----------
// Fayl: ilova base64 yuboradi → bot uni ustozning o'z chatiga yuboradi (file_id olinadi, ustozda nusxa qoladi) → crm_bot_upload_tmp (botdagi bilan bir xil).
// So'rov yuborilganda fayllar serverdan olinadi (upTake) — ilovadan kelgan file_id'ga ishonilmaydi.
const MINI_UP_MAX = 9 * 1024 * 1024, MINI_UP_N = 10;
const MINI_UP_LABEL: Record<string, string> = { mgr: '📎 Ruxsatnoma', mlu: '📂 Natija fayli', mph: '📸 Jamoaviy rasm' };
const miniScope = (v: unknown) => { const m = /^(mgr|mlu|mph):\d{6,15}$/.exec(String(v || '')); return m ? { sc: m[0], kind: m[1] } : null; };
async function miniUpList(tgId: number, sc: string) {
  const { data } = await admin.from('crm_bot_upload_tmp').select('id,kind,name,mime').eq('chat_id', tgId).eq('scope', sc).order('id');
  return (data || []).map((f: any) => ({ id: f.id, kind: f.kind, name: f.name || (f.kind === 'photo' ? 'Rasm' : 'Fayl') }));
}
const grRow = (x: any) => ({
  id: x.id, student: x.student_name || '', group: x.group_name || '', course: x.course || '', level: x.level || '', teacher: x.teacher_name || '', branch: x.branch_name || '',
  status: x.status, st: GR_ST[x.status] || x.status, at: tsUz(x.created_at), note: x.note || '', files: grFilesOf(x).length, by: x.handled_by_name || '',
  acc: x.accepted_at ? tsUz(x.accepted_at) : '', grad: x.graduated_at ? tsUz(x.graduated_at) : '', reason: x.reject_reason || '', sheet: x.source === 'sheet',
  late: x.status === 'new' && Date.now() - Date.parse(x.created_at) > DAY
});
const luRow = (x: any) => {
  const P = (x.participants || []) as any[], chk = luCheck(x);
  return {
    id: x.id, group: x.group_name || '', from: x.level_from || '', to: x.level_to || '', teacher: x.teacher_name || '', branch: x.branch_name || '', status: x.status, st: LU_ST[x.status] || x.status,
    at: tsUz(x.created_at), n: P.length, big: P.filter(p => typeof p.age === 'number' && p.age >= LU_AGE).length, names: P.map(p => String(p.name || '')).slice(0, 60), winner: x.winner_name || '',
    files: (x.results_files || []).length, photo: !!x.team_photo_id, voucher: !!x.voucher_id, vnote: x.voucher_note || '', reason: x.reject_reason || '', by: x.approved_by || '',
    book: x.book_order_id || null, chk: chk.ok ? '' : chk.reason
  };
};
async function miniGradApi(a: string, p: any, tgId: number): Promise<any> {
  const r = role(), u = me(), from = als.getStore()?.from || { id: tgId };
  const can = (label: string) => !!ACCESS[label]?.includes(r);
  const deny = { ok: false, msg: '⛔ Bu bo‘lim sizning rolingiz uchun yopiq.' };
  const emp = u?.employee_id ? String(u.employee_id) : '';
  const noEmp = { ok: false, msg: '⚠️ Profilingiz Edutizimdagi ustozga bog‘lanmagan — top menejerga ayting.' };
  const myGroup = async (gid: unknown, eng = false) => (await grGroups(emp)).find(g => g.id === String(gid || '') && (!eng || isEnglishCourse(`${g.course} ${g.name}`)));
  const gOut = (g: GrGroup) => ({ id: g.id, name: g.name, course: g.course, level: g.level, branch: g.branchName, students: g.students });
  // 📎 Fayl yuklash / o'chirish
  if (a === 'upload' || a === 'upDel' || a === 'upList') {
    if (!can(B_GRAD) && !can(B_LVUP)) return deny;
    const S = miniScope(p.scope);
    if (!S) return { ok: false, msg: 'Sessiya eskirgan — qaytadan boshlang.' };
    if (a === 'upDel') { await admin.from('crm_bot_upload_tmp').delete().eq('chat_id', tgId).eq('scope', S.sc).eq('id', Number(p.id) || 0); return { ok: true, files: await miniUpList(tgId, S.sc) }; }
    if (a === 'upList') return { ok: true, files: await miniUpList(tgId, S.sc) };
    const have = await miniUpList(tgId, S.sc);
    if (have.length >= (S.kind === 'mph' ? 1 : MINI_UP_N)) return { ok: false, msg: S.kind === 'mph' ? 'Rasm allaqachon yuklangan — almashtirish uchun avval o‘chiring.' : `Ko‘pi bilan ${MINI_UP_N} ta fayl.` };
    const b64 = String(p.data || '').replace(/^data:[^,]*,/, '');
    if (!b64) return { ok: false, msg: 'Fayl bo‘sh.' };
    if (b64.length > Math.ceil(MINI_UP_MAX / 3) * 4 + 8) return { ok: false, msg: 'Fayl juda katta — 9 MB gacha bo‘lsin (PDF yoki rasm).' };
    let bytes: Uint8Array;
    try { const bin = atob(b64); bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); } catch { return { ok: false, msg: 'Fayl o‘qilmadi — qayta tanlang.' }; }
    const mime = String(p.mime || 'application/octet-stream').toLowerCase().slice(0, 80);
    const name = String(p.name || 'fayl').replace(/[\\/\r\n\t\0]+/g, '_').trim().slice(0, 80) || 'fayl';
    const photo = /^image\/(jpeg|png|webp)$/.test(mime) && bytes.length <= 9.5 * 1024 * 1024;
    if (S.kind === 'mph' && !photo) return { ok: false, msg: '📸 Jamoaviy rasmni rasm sifatida yuklang (JPG/PNG).' };
    const f = new FormData();
    f.append('chat_id', String(tgId));
    f.append(photo ? 'photo' : 'document', new Blob([bytes.buffer as ArrayBuffer], { type: mime }), name);
    f.append('caption', `${MINI_UP_LABEL[S.kind]} — ilovadan yuklandi${p.label ? ` · ${String(p.label).slice(0, 120)}` : ''}`);
    f.append('disable_notification', 'true');
    const res = await tg(await token(), photo ? 'sendPhoto' : 'sendDocument', f).catch(() => null);
    if (!res?.ok || !res.result) return { ok: false, msg: `⚠️ Telegram faylni qabul qilmadi${res?.description ? ': ' + String(res.description).slice(0, 120) : ''}.` };
    if (!(await upPut(tgId, S.sc, res.result))) return { ok: false, msg: 'Fayl saqlanmadi.' };
    return { ok: true, files: await miniUpList(tgId, S.sc) };
  }
  // 🎓 Ustoz: guruhlar va so'rovlarim
  if (a === 'grInit') {
    if (!can(B_GRAD)) return deny;
    if (!emp) return noEmp;
    const [groups, { data: mine }] = await Promise.all([grGroups(emp), admin.from('crm_grad_requests').select('*').eq('teacher_tg', tgId).order('created_at', { ascending: false }).limit(30)]);
    return { ok: true, groups: groups.map(gOut), mine: (mine || []).map(grRow) };
  }
  if (a === 'grStuds') {
    if (!can(B_GRAD)) return deny;
    if (!emp) return noEmp;
    const g = await myGroup(p.gid);
    if (!g) return { ok: false, msg: 'Guruh topilmadi yoki sizniki emas.' };
    const [L, { data: ex }] = await Promise.all([grStudents(g.id, emp), admin.from('crm_grad_requests').select('student_id,status').eq('group_id', g.id).eq('source', 'bot').neq('status', 'rejected')]);
    const done = new Map((ex || []).map((x: any) => [String(x.student_id), String(x.status)]));
    return { ok: true, group: gOut(g), studs: L.map(x => ({ id: x.id, name: x.name, st: done.get(x.id) || '' })) };
  }
  if (a === 'grSend') {
    if (!can(B_GRAD)) return deny;
    if (!emp) return noEmp;
    const S = miniScope(p.scope);
    if (!S || S.kind !== 'mgr') return { ok: false, msg: 'Sessiya eskirgan — qaytadan boshlang.' };
    const g = await myGroup(p.gid);
    if (!g) return { ok: false, msg: 'Guruh topilmadi yoki sizniki emas.' };
    const st = (await grStudents(g.id, emp)).find(x => x.id === String(p.sid || ''));
    if (!st) return { ok: false, msg: 'O‘quvchi bu guruhda topilmadi.' };
    const files = await upTake(tgId, S.sc);
    if (!files.length) return { ok: false, msg: '📎 Avval imtihon ruxsatnomasini yuklang — ruxsatnomasiz so‘rov menejerga bormaydi.' };
    const note = String(p.note || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    const R = await grCreate({ group: g, student: { id: st.id, name: st.name }, files, note, scope: S.sc }, from, tgId);
    if (R.dup) return { ok: false, msg: `ℹ️ ${st.name} uchun bu guruhdan so‘rov allaqachon yuborilgan.` };
    if (R.error !== undefined || !R.x) return { ok: false, msg: `⚠️ Saqlanmadi: ${R.error || ''}` };
    return { ok: true, id: R.x.id, refs: R.refs };
  }
  // 📈 Ustoz: daraja ko'tarish
  if (a === 'luInit') {
    if (!can(B_LVUP)) return deny;
    if (!emp) return noEmp;
    const [groups, { data: mine }] = await Promise.all([grGroups(emp), admin.from('crm_level_ups').select('*').eq('teacher_tg', tgId).order('created_at', { ascending: false }).limit(20)]);
    return { ok: true, groups: groups.filter(g => isEnglishCourse(`${g.course} ${g.name}`)).map(gOut), mine: (mine || []).map(luRow), levels: LU_LEVELS, voucher: LU_VOUCHER, min: LU_MIN };
  }
  if (a === 'luStuds') {
    if (!can(B_LVUP)) return deny;
    if (!emp) return noEmp;
    const g = await myGroup(p.gid, true);
    if (!g) return { ok: false, msg: 'Guruh topilmadi (faqat sizning ingliz tili guruhlaringiz).' };
    const L = await grStudents(g.id, emp);
    const births = await grBirths(L.map(x => x.id));
    return { ok: true, group: gOut(g), studs: L.map(x => ({ id: x.id, name: x.name, age: ageInSchoolYear(births.get(x.id)) })) };
  }
  if (a === 'luSend') {
    if (!can(B_LVUP)) return deny;
    if (!emp) return noEmp;
    const g = await myGroup(p.gid, true);
    if (!g) return { ok: false, msg: 'Guruh topilmadi (faqat sizning ingliz tili guruhlaringiz).' };
    const lv = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const levelFrom = lv(p.levelFrom), levelTo = lv(p.levelTo);
    if (!levelFrom || !levelTo) return { ok: false, msg: '🎚 Qaysi darajadan va qaysi darajaga — ikkalasini tanlang.' };
    if (levelFrom.toLowerCase() === levelTo.toLowerCase()) return { ok: false, msg: '🎚 Darajalar bir xil bo‘lmasin.' };
    const all = await grStudents(g.id, emp);
    const want = new Set<string>((Array.isArray(p.sel) ? p.sel : []).map(String));
    const sel = all.filter(x => want.has(x.id)).map(x => x.id);
    if (!sel.length) return { ok: false, msg: '👥 Kamida bitta qatnashchini belgilang.' };
    const w = all.find(x => x.id === String(p.winnerId || '') && sel.includes(x.id));
    const winner = w ? { id: w.id, name: w.name } : null;
    if (p.dry) {
      const births = await grBirths(sel);
      const chk = luCheck({ course: g.course, group_name: g.name, sub_course: g.level, level_from: levelFrom, winner_id: winner?.id, participants: sel.map(id => ({ id, age: ageInSchoolYear(births.get(id)) })) });
      return { ok: true, chk: chk.ok ? '' : chk.reason, n: sel.length };
    }
    const S = miniScope(p.scope);
    if (!S || S.kind !== 'mlu') return { ok: false, msg: 'Sessiya eskirgan — qaytadan boshlang.' };
    const files = await upTake(tgId, S.sc);
    if (!files.length) return { ok: false, msg: '📂 Avval o‘quvchilar natijasini yuklang (Excel, rasm yoki fayl).' };
    const { data: dup } = await admin.from('crm_level_ups').select('id').eq('group_id', g.id).eq('level_from', levelFrom).eq('level_to', levelTo).in('status', ['sent', 'approved', 'photo']).gte('created_at', new Date(Date.now() - DAY).toISOString()).limit(1);
    if (dup?.length) return { ok: false, msg: `ℹ️ Bu guruh uchun ${levelFrom} → ${levelTo} so‘rovi bugun allaqachon yuborilgan (#${dup[0].id}).` };
    const R = await luCreate({ group: g, levelFrom, levelTo, files, all, sel, winner, scope: S.sc }, from, tgId);
    if (R.error !== undefined || !R.x) return { ok: false, msg: `⚠️ Saqlanmadi: ${R.error || ''}` };
    return { ok: true, id: R.x.id, refs: R.refs, chk: R.chk?.ok ? '' : R.chk?.reason || '' };
  }
  if (a === 'luPhotoSet') {
    if (!can(B_LVUP)) return deny;
    const S = miniScope(p.scope);
    if (!S || S.kind !== 'mph') return { ok: false, msg: 'Sessiya eskirgan — qaytadan boshlang.' };
    const id = Number(p.id) || 0;
    const { data: x } = await admin.from('crm_level_ups').select('id,teacher_tg,status').eq('id', id).maybeSingle();
    if (!x || Number(x.teacher_tg) !== tgId) return { ok: false, msg: 'So‘rov topilmadi.' };
    if (x.status !== 'approved') return { ok: false, msg: x.status === 'sent' ? '⏳ Avval menejer tasdiqlashi kerak.' : `ℹ️ #${id} — ${LU_ST[x.status] || x.status}.` };
    const ph = (await upTake(tgId, S.sc)).find(f => f.kind === 'photo');
    if (!ph) return { ok: false, msg: '📸 Avval jamoaviy rasmni yuklang.' };
    await luPhoto(tgId, id, ph.file_id, from);
    await upClear(tgId, S.sc);
    const { data: y } = await admin.from('crm_level_ups').select('*').eq('id', id).maybeSingle();
    return { ok: true, row: y ? luRow(y) : null };
  }
  // 🎓 Menejer: ro'yxat va amallar
  if (a === 'grList') {
    if (!can(B_GRADS)) return deny;
    const st = ['new', 'accepted', 'graduated', 'rejected', 'all'].includes(String(p.st)) ? String(p.st) : 'new';
    const [rows, { data: lus }] = await Promise.all([grAll(), admin.from('crm_level_ups').select('*').order('created_at', { ascending: false }).limit(60)]);
    const cnt: Record<string, number> = { all: rows.length, new: 0, accepted: 0, graduated: 0, rejected: 0 };
    rows.forEach(x => { if (x.status in cnt) cnt[x.status]++; });
    const L = rows.filter(x => st === 'all' || x.status === st);
    return {
      ok: true, st, counts: cnt, late: rows.filter(x => x.status === 'new' && Date.now() - Date.parse(x.created_at) > DAY).length, total: L.length,
      list: L.slice(0, 200).map(grRow), lus: (lus || []).map(luRow), luWait: (lus || []).filter((x: any) => x.status === 'sent').length, formUrl: GR_FORM_URL
    };
  }
  if (a === 'grAct') {
    if (!can(B_GRADS)) return deny;
    const act = String(p.act), reason = String(p.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const st = act === 'a' ? 'accepted' : act === 'd' ? 'graduated' : act === 'r' ? 'rejected' : '';
    if (!st) return { ok: false, msg: 'Amal noto‘g‘ri.' };
    if (st === 'rejected' && reason.length < 3) return { ok: false, msg: 'Rad etish sababini yozing.' };
    const R = await grSetStatus(tgId, Number(p.id) || 0, st as any, from, reason, undefined, true);
    if (!R.ok) return { ok: false, msg: R.msg || 'Bajarilmadi.' };
    const { data: x } = await admin.from('crm_grad_requests').select('*').eq('id', Number(p.id)).maybeSingle();
    return { ok: true, row: x ? grRow(x) : null };
  }
  if (a === 'luAct') {
    if (!can(B_GRADS)) return deny;
    const act = String(p.act), reason = String(p.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (act !== 'a' && act !== 'r') return { ok: false, msg: 'Amal noto‘g‘ri.' };
    if (act === 'r' && reason.length < 3) return { ok: false, msg: 'Rad etish sababini yozing.' };
    const { data: x } = await admin.from('crm_level_ups').select('*').eq('id', Number(p.id) || 0).maybeSingle();
    if (!x) return { ok: false, msg: 'So‘rov topilmadi.' };
    const R = await luDecide(tgId, x, act === 'a', from, reason, undefined, true);
    if (!R.ok) return { ok: false, msg: R.msg || 'Bajarilmadi.' };
    const { data: y } = await admin.from('crm_level_ups').select('*').eq('id', x.id).maybeSingle();
    return { ok: true, row: y ? luRow(y) : null };
  }
  // 📥 Fayl/ro'yxatni bot chatiga yuborish yoki 📚 kitob buyurtmasini botda boshlash (ruxsatlar bot tugmalaridagi bilan bir xil)
  if (a === 'botCb') {
    const cb = String(p.cb || '');
    if (!/^(gr:f|lu:f|lu:xl|lu:pv|lu:bk):\d{1,9}$/.test(cb)) return { ok: false, msg: 'Amal noto‘g‘ri.' };
    if (!can(B_GRAD) && !can(B_LVUP) && !can(B_GRADS)) return deny;
    const q = { from, message: undefined };
    if (cb.startsWith('gr:')) await grCallback(tgId, cb, { step: null, data: {} }, q);
    else await luCallback(tgId, cb, { step: null, data: {} }, q);
    return { ok: true };
  }
  return null;
}
async function miniApi(a: string, p: any, tgId: number): Promise<any> {
  const r = role();
  if (a === 'home') return miniHome(tgId);
  const stu = await miniStudentApi(a, p, tgId);
  if (stu) return stu;
  const st = await miniStatsApi(a, p);
  if (st) return st;
  const jd = await miniJadvalApi(a, p);
  if (jd) return jd;
  const gr = await miniGradApi(a, p, tgId);
  if (gr) return gr;
  if (a === 'tasks') return miniTasks(tgId);
  if (a === 'taskDone') {
    const rep = String(p.report || '').trim();
    if (rep.length < 5) return { ok: false, msg: 'Hisobot juda qisqa — nima qilinganini aniq yozing (kamida 5 belgi).' };
    const { data: task } = await admin.from('crm_daily_tasks').select('*').eq('id', Number(p.id)).maybeSingle();
    if (!task || String(task.tg_id) !== String(tgId) || task.auto) return { ok: false, msg: 'Vazifa topilmadi.' };
    if (task.status !== 'open' || !(await dtDone(task, rep, tgId))) return { ok: false, msg: 'ℹ️ Vazifa allaqachon yopilgan.' };
    return { ok: true };
  }
  if (r === 'teacher' && a === 'ttask') {
    const t = await miniTTask(tgId, Number(p.id));
    if (!t) return { ok: false, msg: 'Vazifa topilmadi.' };
    const pr = prog(t);
    return {
      ok: true, id: t.id, title: String(t.title || ''), status: t.status, due: `${dmy(new Date(t.deadline).getTime())} ${hm(t.deadline)}`, left: left(t.deadline), n: pr.n, d: pr.d,
      items: (t.items || []).map((x: any, i: number) => ({ i, name: String(x.name || ''), phone: String(x.phone || ''), group: String(x.group || ''), left: x.leftAt ? dmy(new Date(x.leftAt).getTime()) : '', reason: String(x.reason || '').slice(0, 200), comment: String(x.comment || '').slice(0, 500), done: !!x.doneAt }))
    };
  }
  if (r === 'teacher' && a === 'ttaskNotes') {
    const t = await miniTTask(tgId, Number(p.id));
    const x = t?.items?.[Number(p.idx)];
    if (!x) return { ok: false, msg: 'Topilmadi.' };
    const prev = ((await edu('commentsFor', { studentIds: [x.studentId], limit: 3 })).comments || {})[x.studentId] || [];
    return { ok: true, notes: prev.map((c: any) => { const n = noteOf(c); return { who: String(n.who || ''), via: n.via, at: n.at ? `${dmy(new Date(n.at).getTime())} ${hm(n.at)}` : '', text: String(n.text || '').slice(0, 300) }; }) };
  }
  if (r === 'teacher' && a === 'ttaskItem') {
    const text = String(p.text || '').trim();
    if (text.length < 3) return { ok: false, msg: 'Izohni to‘liqroq yozing.' };
    const t = await miniTTask(tgId, Number(p.id));
    const idx = Number(p.idx);
    if (!t || !t.items?.[idx]) return { ok: false, msg: 'Topilmadi.' };
    if (t.items[idx].doneAt) return { ok: false, msg: 'Bu o‘quvchi allaqachon belgilangan.' };
    const res = await taskItemDo(t, idx, text, tgId);
    return { ok: true, ...res };
  }
  // ↗ Ilovada yo'q bo'lim — bot shu tugma bosilgandek foydalanuvchining o'z chatida ochadi (ilova yopiladi)
  if (a === 'open') {
    const code = String(p.code || '');
    if (!GO[code] || !miniCodes(r, !!me()?.director, !!als.getStore()?.book).includes(code)) return { ok: false, msg: '⛔ Bu bo‘lim sizning rolingiz uchun yopiq.' };
    const from = als.getStore()?.from;
    const job = (async () => { await setSession(tgId, null); await onMessage({ chat: { id: tgId, type: 'private' }, from, text: GO[code] }); })()
      .catch(async e => { console.error('mini open', code, e); await send(tgId, '⚠️ Texnik xatolik. Qaytadan urinib ko‘ring.', { reply_markup: menu() }).catch(() => {}); });
    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(job); else await job;
    return { ok: true };
  }
  return { ok: false, msg: 'Bu amal hozircha ilovada yo‘q.' };
}
async function miniRun(from: any, a: string, p: any) {
  const { role: r, user } = await resolveUser(from);
  if (!MINI_ROLES.includes(r)) return miniJson({ ok: false, error: 'role', msg: r === 'pending' ? '⏳ So‘rovingiz top menejer tomonidan ko‘rib chiqilmoqda.' : '⛔ Bu ilova faqat markaz xodimlari uchun. Avval botda ro‘yxatdan o‘ting.' }, 403);
  const book = (a === 'home' || a === 'open') && r === 'teacher' && (await bookGroups(user?.employee_id).catch(() => [])).length > 0;
  try {
    const res = await als.run({ role: r, user, menu: user?.director ? MENU_DIRECTOR : book ? MENU_TEACHER_BOOK : menuFor(r), from, book }, () => miniApi(a, p || {}, Number(from.id)));
    return miniJson(res);
  } catch (e) {
    console.error('mini', a, e);
    return miniJson({ ok: false, error: 'server', msg: '⚠️ Texnik xatolik. Qaytadan urinib ko‘ring.' }, 500);
  }
}
async function miniHandle(b: any, t: string) {
  const from = await verifyInitData(String(b.initData || ''), t);
  if (!from?.id) return miniJson({ ok: false, error: 'auth', msg: 'Telegram imzosi tasdiqlanmadi — ilovani bot ichidan qayta oching.' }, 401);
  return miniRun(from, String(b.mini || ''), b.p);
}
// 📱 Pastki chapdagi tugma: Markaz ilovasi (sozlama eduMarkazAppUrl); bo'lmasa — avvalgidek Davomat/Kassa/Montaj
const MINI_MENU_ROLES = ['top', 'senior', 'service', 'teacher', 'finance', 'director'];
async function menuButtonFor(r: Role | 'director') {
  const media = r === 'media';
  const markaz = MINI_MENU_ROLES.includes(r) ? await getSetting<string>('eduMarkazAppUrl', '') : '';
  if (markaz) return { type: 'web_app', text: '📱 Markaz', web_app: { url: markaz } };
  const url = media ? await getSetting<string>('eduMontajAppUrl', '') : ['top', 'senior', 'service', 'teacher', 'finance'].includes(r) ? await getSetting<string>('eduAttendanceAppUrl', '') : '';
  const fin = r === 'finance';
  return url ? { type: 'web_app', text: media ? '🎬 Montaj' : fin ? '💰 Kassa' : '📊 Davomat', web_app: { url: fin ? `${url.split('#')[0]}#kassa` : url } } : { type: 'commands' };
}
// Bir martalik: mavjud xodimlarning tugmasini yangilash (xabar yuborilmaydi)
async function miniMenuSync() {
  const { data } = await admin.from('crm_edu_bot_users').select('tg_id,role').in('role', [...MINI_ROLES, 'director']);
  const list = new Map<string, string>((data || []).map(u => [String(u.tg_id), u.role]));
  for (const id of await ownerIds()) if (!list.has(String(id))) list.set(String(id), 'top');
  const t = await token();
  let sent = 0, fail = 0;
  for (const [id, r] of list) {
    const res = await tg(t, 'setChatMenuButton', { chat_id: Number(id), menu_button: await menuButtonFor(r as Role) }).catch(() => null);
    if (res?.ok) sent++; else fail++;
  }
  return { sent, fail };
}

// Xodimning pastki menyusi: rol menyusi + 👤 Individual darslar (individual o'quvchisi bor ustoz) + 🇬🇧 English (rahbar / ingliz tili ustozi)
async function menuOf(r: Role, user: any, tgId: number, inGroup = false) {
  const [book, ind] = r === 'teacher'
    ? await Promise.all([bookGroups(user?.employee_id).then(g => g.length > 0).catch(() => false), inGroup ? false : indHas(tgId)])
    : [false, false];
  const eng = inGroup ? null : await engFlag(r, user, tgId).catch(() => null);
  const base: any = user?.director ? MENU_DIRECTOR : book ? MENU_TEACHER_BOOK : menuFor(r);
  const extra: any[][] = [...(ind ? [[{ text: B_INDT }]] : []), ...(eng && !(SECTION_ROLES.includes(r) && !user?.director) ? [[{ text: eng === 'head' ? B_ENG : B_ENGT }]] : [])];
  const mnu = extra.length && base?.keyboard ? { ...base, keyboard: [...base.keyboard, ...extra] } : base;
  return { book, ind, eng, mnu };
}

async function handle(update: any) {
  const from = update.message?.from || update.callback_query?.from;
  const { role: r, user } = await resolveUser(from);
  const staffR = ['top', 'senior', 'service', 'teacher', 'media', 'director', 'finance'].includes(r);
  // Guruhda faqat guruh buyruqlari (onMessage) — operator/ta'minotchi menyulari guruhga chiqmasin
  const chatType = update.message?.chat?.type ?? update.callback_query?.message?.chat?.type;
  const inGroup = !!chatType && chatType !== 'private';
  const callOp = inGroup ? null : r === 'call' ? { key: 'id' + Number(from.id), label: String(user?.full_name || from.first_name || from.id), id: Number(from.id) } as COp : staffR ? null : await isCaller(from);
  if (callOp) return als.run({ role: 'none', user: null, menu: MENU_CALL, from, book: false } as any, () => callUpdate(update, callOp).catch(e => console.error('call', e)));
  const supName = staffR || inGroup ? null : await isSupplier(from);
  if (supName) {
    return als.run({ role: 'none', user: null, menu: MENU_SUPPLIER, from, book: false } as any, () => supplierUpdate(update, supName).catch(e => console.error('supplier', e)));
  }
  const { book, ind, eng, mnu } = await menuOf(r, user, Number(from.id), inGroup);
  await als.run({ role: r, user, menu: mnu, from, book, ind, eng }, async () => {
    try {
      if (update.message) await onMessage(update.message);
      else if (update.callback_query) await onCallback(update.callback_query);
    } catch (e) {
      console.error('edu-bot error', e);
      const chatId = update.message?.chat?.id || update.callback_query?.from?.id;
      if (chatId) await send(chatId, '⚠️ Texnik xatolik. Qaytadan urinib ko‘ring.', { reply_markup: menu() }).catch(() => {});
    }
  });
}

Deno.serve(async req => {
  if (req.method === 'GET') { const u = new URL(req.url); if (u.searchParams.has('books')) return booksFeed(u); }
  if (req.method === 'OPTIONS') return new Response(null, { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Max-Age': '86400' } });
  if (req.method !== 'POST') return new Response('ok');
  const t = await token();
  if (!t) return new Response('edu bot token not set', { status: 503 });
  // Ichki: bot-jobs'dan avtomatik hisobotlar (x-cron-secret)
  const cronHdr = req.headers.get('x-cron-secret');
  if (cronHdr) {
    if (cronHdr !== await getSecret('cron_secret')) return new Response('forbidden', { status: 403 });
    const b = await req.json().catch(() => ({}));
    if (b.action === 'autoReport' && (b.kind === 'week' || b.kind === 'month')) return new Response(JSON.stringify({ ok: true, ...(await sendAutoReport(b.kind)) }), { headers: { 'Content-Type': 'application/json' } });
    if (b.action === 'smsReport' && ['day', 'inkassa'].includes(b.kind)) return new Response(JSON.stringify({ ok: true, ...(await smsReport(b.kind)) }), { headers: { 'Content-Type': 'application/json' } });
    // 🎟 Vaucher hisobotini top menejerga (yoki ko'rsatilgan chatga) post qilish
    if (b.action === 'cardsSend') return new Response(JSON.stringify({ ok: true, ...(await cardsSend(Array.isArray(b.chatIds) ? b.chatIds : [], String(b.branchId || ''))) }), { headers: { 'Content-Type': 'application/json' } });
    if (b.action === 'finTick') return new Response(JSON.stringify({ ok: true, ...(await finTick(b.force ?? false)) }), { headers: { 'Content-Type': 'application/json' } });
    // 👥 Menejerlar guruhi: cron'da fonda (bot-jobs kutmasin), sinovda (to/sync) — natija bilan
    if (b.action === 'mgrGroup') {
      const run = () => mgrGroupTick(b.force ?? false, b.to ?? null, !!b.dry).catch(e => ({ error: String((e as Error)?.message || e) }));
      if (b.to || b.sync || b.dry || typeof EdgeRuntime === 'undefined' || !EdgeRuntime?.waitUntil) return new Response(JSON.stringify({ ok: true, ...(await run()) }), { headers: { 'Content-Type': 'application/json' } });
      EdgeRuntime.waitUntil(run().then(r => { if (!(r as any)?.idle && !(r as any)?.skipped) console.log('mgrGroup', JSON.stringify(r).slice(0, 400)); }));
      return new Response(JSON.stringify({ ok: true, started: true }), { headers: { 'Content-Type': 'application/json' } });
    }
    // 👥 Bot qo'shilgan guruhni menejerlar guruhi sifatida ulash (/menejer_guruh bilan bir xil)
    if (b.action === 'mgrGroupInit' && b.chatId) {
      let g = await tg(t, 'getChat', { chat_id: b.chatId }).catch(() => null);
      if (!g?.ok && g?.parameters?.migrate_to_chat_id) g = await tg(t, 'getChat', { chat_id: g.parameters.migrate_to_chat_id }).catch(() => null);
      const c = g?.result;
      if (!g?.ok || !['group', 'supergroup'].includes(c?.type)) return new Response(JSON.stringify({ ok: false, error: g?.description || 'guruh emas' }), { headers: { 'Content-Type': 'application/json' } });
      const owner = Number((await adminIds())[0]) || 0;
      await als.run({ role: 'top', user: null, menu: MENU, from: { id: owner }, book: false } as any, () => mgrGroupRegister({ id: c.id, title: c.title }));
      return new Response(JSON.stringify({ ok: true, chat: c.id, type: c.type, title: c.title }), { headers: { 'Content-Type': 'application/json' } });
    }
    // 📱 Mini App sinovi (initData'siz, faqat cron secret bilan): { tgId, mini, p }
    if (b.action === 'miniTest' && Number(b.tgId)) return miniRun({ id: Number(b.tgId) }, String(b.mini || ''), b.p);
    // 👤 Individual sinovi: o'z test o'quvchisi bilan davomat stsenariysi (xabarlar yuborilmaydi), oxirida test qatorlari o'chiriladi
    if (b.action === 'engTest') return new Response(JSON.stringify(await engSelfTest().catch(e => ({ ok: false, error: String((e as Error)?.message || e) }))), { headers: { 'Content-Type': 'application/json' } });
    if (b.action === 'indTest') return new Response(JSON.stringify(await indSelfTest().catch(e => ({ ok: false, error: String((e as Error)?.message || e) }))), { headers: { 'Content-Type': 'application/json' } });
    if (b.action === 'miniMenuSync') return new Response(JSON.stringify({ ok: true, ...(await miniMenuSync()) }), { headers: { 'Content-Type': 'application/json' } });
    if (b.action === 'bookDebts') return new Response(JSON.stringify({ ok: true, ...(await bookDebtRemind(!!b.force)) }), { headers: { 'Content-Type': 'application/json' } });
    if (b.action === 'callTrack') return new Response(JSON.stringify({ ok: true, ...(await callTrack(!!b.force)) }), { headers: { 'Content-Type': 'application/json' } });
    if (b.action === 'voucherPost') {
      const to = Number(b.chatId) || Number((await adminIds())[0]);
      if (!to) return new Response('{"ok":false}', { status: 400 });
      await als.run({ role: 'top', user: null, menu: MENU, from: { id: to }, book: false } as any, () => voucherView(to, true));
      return new Response(JSON.stringify({ ok: true, to, chars: vouchCache?.text.length || 0, preview: vouchCache?.text }), { headers: { 'Content-Type': 'application/json' } });
    }
    // Top menejer so'rovi bo'yicha rol berish (botdagi "✏️ Rolni o'zgartirish" bilan bir xil: menyu + xodimga xabar)
    if (b.action === 'grantRole' && Number(b.tgId) && ['top', 'senior', 'director', 'service', 'teacher', 'media'].includes(b.role)) {
      const patch: Record<string, unknown> = {};
      if (b.phone) patch.phone = normPhone(String(b.phone)) || undefined;
      if (b.employeeId) patch.employee_id = String(b.employeeId);
      if (Object.keys(patch).length) await admin.from('crm_edu_bot_users').update(patch).eq('tg_id', Number(b.tgId));
      const owner = Number((await adminIds())[0]) || Number(b.tgId);
      await setRole(owner, Number(b.tgId), b.role as Role, null);
      const { data: u } = await admin.from('crm_edu_bot_users').select('tg_id,full_name,role,phone,employee_id').eq('tg_id', Number(b.tgId)).maybeSingle();
      return new Response(JSON.stringify({ ok: !!u && u.role === b.role, user: u }), { headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('{"ok":false}', { status: 400 });
  }
  // 📱 Markaz Mini App so'rovi (Telegram webhook emas): { mini, p, initData }
  if (!req.headers.get('X-Telegram-Bot-Api-Secret-Token')) {
    const b = await req.json().catch(() => ({}));
    if (b?.mini) return miniHandle(b, t);
    return new Response('forbidden', { status: 403 });
  }
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== await webhookSecret(t)) return new Response('forbidden', { status: 403 });
  const update = await req.json().catch(() => ({}));
  console.log('edu upd', update.message ? `msg ${update.message.chat?.id} ${String(update.message.text || '').slice(0, 30)}` : update.callback_query ? `cb ${update.callback_query.from?.id} ${update.callback_query.data}` : '');
  // Og'ir hisobotlar Telegram kutish vaqtidan oshmasligi uchun fonda
  const job = handle(update);
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) { EdgeRuntime.waitUntil(job); return new Response('ok'); }
  await job;
  return new Response('ok');
});
