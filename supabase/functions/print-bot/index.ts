// =========================================================
// @Printerglobus — ustozlar chop etish kerak narsani yuboradi,
// bot nusxa sonini so'raydi va printer xodimiga xabar beradi.
//  Ustoz: rasm / fayl / matn yuboradi → nusxa soni → "Printerga yuborildi"
//  Printer xodimi: fayl + ustoz ismi + nusxa soni keladi → ✅ Tayyor → ustozga xabar
// Sozlash: crm_secrets: printer_bot_token, printer_pin (printer chatni ulash uchun)
//          printer chat: printer xodimi botga  /printer <PIN>  yozadi
// =========================================================
import { admin, getSecret, tg, webhookSecret } from '../_shared/common.ts';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { unzipSync } from 'npm:fflate@0.8.2';

// Sirlarni 30 soniya xotirada saqlaymiz (har xabarda bazaga bormaslik uchun)
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const _sc = new Map<string, { v: string; t: number }>();
const secret = async (k: string): Promise<string> => {
  const c = _sc.get(k);
  if (c && Date.now() - c.t < 30000) return c.v;
  const v = await getSecret(k);
  _sc.set(k, { v, t: Date.now() });
  return v;
};

const esc = (s: string) => String(s || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const COPIES = [1, 2, 5, 10, 15, 20, 25, 30];
const isImg = (r: any) => r.kind === 'photo' || (r.kind === 'document' && /\.(jpe?g|png)$/i.test(r.file_name || ''));
const isPdf = (r: any) => r.kind === 'document' && /\.pdf$/i.test(r.file_name || '');
const isWord = (r: any) => r.kind === 'document' && /\.(docx?|pptx?)$/i.test(r.file_name || '');

// PDF: 1 varaqqa 2 bet yonma-yon (A4 albom)
async function twoUp(bytes: Uint8Array): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const pages = await out.embedPages(src.getPages());
  const W = 841.89, H = 595.28, cw = W / 2;
  for (let i = 0; i < pages.length; i += 2) {
    const pg = out.addPage([W, H]);
    for (let k = 0; k < 2 && i + k < pages.length; k++) {
      const p = pages[i + k];
      const sc = Math.min(cw / p.width, H / p.height);
      const w = p.width * sc, h = p.height * sc;
      pg.drawPage(p, { x: k * cw + (cw - w) / 2, y: (H - h) / 2, width: w, height: h });
    }
  }
  return await out.save();
}

// Rasm -> A4 PDF
// "1-3, 5, 8-10" -> [1,2,3,5,8,9,10]; xato bo'lsa null
// 📖 Kitobcha: A4 albom varaqning ikki tomoniga 2 tadan bet (A5), ikki tomonlama (qisqa tomondan aylantiriladi)
async function booklet(bytes: Uint8Array): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const total = src.getPageCount();
  const n = Math.ceil(total / 4) * 4;
  const emb = await out.embedPages(src.getPages());
  const W = 841.89, H = 595.28, cw = W / 2;
  const put = (pg: any, idx: number, k: number) => {
    if (idx >= total) return;
    const p = emb[idx];
    const sc = Math.min(cw / p.width, H / p.height);
    const w = p.width * sc, h = p.height * sc;
    pg.drawPage(p, { x: k * cw + (cw - w) / 2, y: (H - h) / 2, width: w, height: h });
  };
  for (let s = 0; s < n / 4; s++) {
    const front = out.addPage([W, H]); put(front, n - 1 - 2 * s, 0); put(front, 2 * s, 1);
    const back = out.addPage([W, H]); put(back, 2 * s + 1, 0); put(back, n - 2 - 2 * s, 1);
  }
  return await out.save();
}

function parseRange(str: string, total: number): number[] | null {
  const out: number[] = [];
  for (const part of String(str).replace(/[–—]/g, '-').split(/[,\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return null;
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (a < 1 || b < a || b > total) return null;
    for (let i = a; i <= b; i++) out.push(i);
  }
  return out.length ? out : null;
}

// tanlangan betlar (ixtiyoriy) + 2-up (ixtiyoriy)
async function buildPdf(bytes: Uint8Array, range: string | null, layout: number, copies = 1, part?: string): Promise<Uint8Array> {
  let out = bytes;
  if (range) {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const list = parseRange(range, src.getPageCount());
    if (list) {
      const d = await PDFDocument.create();
      for (const p of await d.copyPages(src, list.map(n => n - 1))) d.addPage(p);
      out = await d.save();
    }
  }
  if (layout === 2) out = await twoUp(out);
  else if (layout === 3 || layout === 4) out = await booklet(out);
  if (copies > 1) {
    // barcha nusxalar bitta faylda: printerga bir marta, birdan yuboriladi
    const src = await PDFDocument.load(out, { ignoreEncryption: true });
    const d = await PDFDocument.create();
    const idx = src.getPageIndices();
    for (let c = 0; c < copies; c++) for (const p of await d.copyPages(src, idx)) d.addPage(p);
    out = await d.save();
  }
  if (part === 'front' || part === 'back') {
    // qo'lda ikki tomonlama: 1-tomon (juft indekslar) va 2-tomon (toq indekslar, teskari tartibda)
    const src = await PDFDocument.load(out, { ignoreEncryption: true });
    const all = src.getPageIndices();
    const idx = part === 'front' ? all.filter(i => i % 2 === 0) : all.filter(i => i % 2 === 1).reverse();
    const d = await PDFDocument.create();
    for (const p of await d.copyPages(src, idx)) d.addPage(p);
    out = await d.save();
  }
  return out;
}

async function toPdf(bytes: Uint8Array, png: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const img = png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const W = 595.28, H = 841.89, M = 20;
  const sc = Math.min((W - 2 * M) / img.width, (H - 2 * M) / img.height);
  const w = img.width * sc, h = img.height * sc;
  doc.addPage([W, H]).drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
  return await doc.save();
}

// Bet sonini aniqlash: PDF (to'liq), Word (docProps/app.xml), rasm/matn = 1; bilmasak null
async function countPages(t: string, r: any): Promise<number | null> {
  if (r.kind === 'text' || isImg(r)) return 1;
  try {
    const f = await tg(t, 'getFile', { file_id: r.file_id });
    const path = f?.result?.file_path;
    if (!path) return null;
    const bytes = new Uint8Array(await (await fetch(`https://api.telegram.org/file/bot${t}/${path}`)).arrayBuffer());
    const name = (r.file_name || path).toLowerCase();
    if (name.endsWith('.pdf')) return (await PDFDocument.load(bytes, { ignoreEncryption: true })).getPageCount();
    if (/\.(docx|pptx)$/.test(name)) {
      const app = unzipSync(bytes, { filter: f => f.name === 'docProps/app.xml' })['docProps/app.xml'];
      const xml = new TextDecoder().decode(app || new Uint8Array());
      const m = xml.match(/<(Pages|Slides)>(\d+)<\/\1>/);
      return m ? +m[2] : null;
    }
  } catch (e) { console.error('countPages', e); }
  return null;
}
const sheetsOf = (pages: number | null, copies: number, layout: number) =>
  pages == null ? null : (layout === 2 ? Math.ceil(pages / 2) : layout === 3 || layout === 4 ? Math.ceil(pages / 4) : pages) * copies;

// Tashkent (UTC+5) bo'yicha kun/oy boshi
function periodStart(kind: 'day' | 'month'): string {
  const d = new Date(Date.now() + 5 * 3600e3);
  const u = kind === 'day' ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  return new Date(u - 5 * 3600e3).toISOString();
}

async function usage(since: string, teacher?: string) {
  let q = admin.from('crm_print_requests').select('teacher,copies,pages,sheets').in('status', ['sent', 'printing', 'done']).gte('sent_at', since);
  if (teacher) q = q.eq('teacher', teacher);
  const { data } = await q;
  const by = new Map<string, { sheets: number; jobs: number; unknown: number }>();
  for (const r of data || []) {
    const e = by.get(r.teacher) || { sheets: 0, jobs: 0, unknown: 0 };
    e.jobs++; if (r.sheets == null) e.unknown++; else e.sheets += r.sheets;
    by.set(r.teacher, e);
  }
  return [...by.entries()].sort((a, b) => b[1].sheets - a[1].sheets);
}

const fmt = (rows: [string, { sheets: number; jobs: number; unknown: number }][]) =>
  rows.length ? rows.map(([n, e], i) => `${i + 1}. ${esc(n)} — <b>${e.sheets}</b> varaq (${e.jobs} so‘rov${e.unknown ? `, ${e.unknown} tasida bet soni noma‘lum` : ''})`).join('\n') : 'Ma‘lumot yo‘q';

async function reportText(): Promise<string> {
  const [day, month] = await Promise.all([usage(periodStart('day')), usage(periodStart('month'))]);
  const sum = (r: any[]) => r.reduce((a, [, e]) => a + e.sheets, 0);
  return `📊 <b>Bugun</b> — jami <b>${sum(day)}</b> varaq\n${fmt(day)}\n\n📅 <b>Shu oy</b> — jami <b>${sum(month)}</b> varaq\n${fmt(month)}`;
}

// Agent signali (har ~20 soniyada bir yoziladi) va holat hisoboti
let _seenW = 0;
async function markSeen() {
  if (Date.now() - _seenW < 10000) return;
  _seenW = Date.now();
  await admin.from('crm_secrets').upsert({ key: 'printer_agent_seen', value: String(Date.now()) });
}

async function agentAgo(): Promise<number | null> {
  const { data } = await admin.from('crm_secrets').select('value').eq('key', 'printer_agent_seen').maybeSingle();
  const seen = +(data?.value || 0);
  return seen ? Math.round((Date.now() - seen) / 1000) : null;
}

// /excel — shu oy so'rovlari CSV (Excel ochadi)
async function monthCsv(): Promise<Blob> {
  const { data } = await admin.from('crm_print_requests').select('id,sent_at,teacher,kind,file_name,copies,page_range,layout,pages,sheets,status').in('status', ['sent', 'printing', 'done']).gte('sent_at', periodStart('month')).order('id');
  const q = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['№', 'Sana (UTC+5)', 'Ustoz', 'Turi', 'Fayl', 'Nusxa', 'Betlar', 'Rejim', 'Bet soni', 'Varaq', 'Holat'];
  const rows = (data || []).map(r => [r.id, new Date(new Date(r.sent_at).getTime() + 5 * 3600e3).toISOString().slice(0, 16).replace('T', ' '), r.teacher, r.kind, r.file_name || '', r.copies, r.page_range || 'hammasi', r.layout === 2 ? '2 bet' : r.layout === 3 ? 'kitobcha' : 'oddiy', r.pages ?? '', r.sheets ?? '', r.status]);
  return new Blob(['\ufeff' + [head, ...rows].map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv' });
}

async function queueMessage(t: string, chatId: number) {
  const { data } = await admin.from('crm_print_requests').select('id,teacher,kind,file_name,copies,status').in('status', ['sent', 'printing']).order('id');
  if (!data?.length) return tg(t, 'sendMessage', { chat_id: chatId, text: '✅ Navbat bo‘sh.' });
  for (const r of data) {
    await tg(t, 'sendMessage', {
      chat_id: chatId, parse_mode: 'HTML',
      text: `${r.status === 'printing' ? '🖨 chop etilmoqda' : '⏳ kutmoqda'} · <b>#${r.id}</b> · ${esc(r.teacher)}\n📄 ${esc(r.file_name || r.kind)} · ${r.copies} nusxa`,
      reply_markup: r.status === 'sent' ? { inline_keyboard: [[{ text: '❌ Bekor qilish', callback_data: `k:${r.id}` }]] } : undefined
    });
  }
}

async function statusText(): Promise<string> {
  const [pc, seenRow, queue, day] = await Promise.all([
    printerChat(),
    admin.from('crm_secrets').select('value').eq('key', 'printer_agent_seen').maybeSingle(),
    admin.from('crm_print_requests').select('status').in('status', ['sent', 'printing']),
    usage(periodStart('day'))
  ]);
  const seen = +(seenRow.data?.value || 0);
  const ago = seen ? Math.round((Date.now() - seen) / 1000) : null;
  const online = ago != null && ago < 60;
  const q = queue.data || [];
  const waiting = q.filter(x => x.status === 'sent').length, printing = q.filter(x => x.status === 'printing').length;
  const jobs = day.reduce((a, [, e]) => a + e.jobs, 0), sheets = day.reduce((a, [, e]) => a + e.sheets, 0);
  return `🤖 <b>Bot holati</b>\n\n` +
    `✅ Bot: ishlayapti\n` +
    `${pc ? '✅' : '❌'} Printer guruhi: ${pc ? 'ulangan' : 'ulanmagan (/printer PIN)'}\n` +
    `${online ? '✅' : '❌'} Printer kompyuteri (agent): ${online ? `onlayn (${ago} soniya oldin)` : ago == null ? 'hech qachon ulanmagan' : `OFLAYN (oxirgi signal ${ago < 3600 ? Math.round(ago / 60) + ' daqiqa' : Math.round(ago / 3600) + ' soat'} oldin)`}\n\n` +
    `⏳ Navbatda: <b>${waiting}</b> · 🖨 Chop etilmoqda: <b>${printing}</b>\n` +
    `📅 Bugun: <b>${jobs}</b> so‘rov, <b>${sheets}</b> varaq` +
    (!online && waiting ? '\n\n⚠️ Agent o‘chiq: so‘rovlar kompyuter yoqilguncha kutadi.' : '');
}

const layoutKb = (id: number) => ({
  inline_keyboard: [[{ text: '📄 1 bet = 1 varaq', callback_data: `l:${id}:1` }, { text: '📑 1 varaqqa 2 bet', callback_data: `l:${id}:2` }], [{ text: '📖 Kitobcha (printer ikki tomonlama)', callback_data: `l:${id}:3` }], [{ text: '📖 Kitobcha (qo‘lda aylantiraman)', callback_data: `l:${id}:4` }]]
});

// nusxa soni tanlangach: PDF bo'lsa chop etish usulini so'raydi, aks holda to'g'ri printerga
const rangeKb = (id: number) => ({
  inline_keyboard: [[{ text: '📄 Hammasi', callback_data: `g:${id}:a` }, { text: '✍️ Betlarni tanlash', callback_data: `g:${id}:s` }]]
});
const askLayout = (t: string, r: any) =>
  tg(t, 'sendMessage', { chat_id: r.chat_id, text: `📑 #${r.id}: qanday chiqarilsin?`, reply_markup: layoutKb(r.id) });

async function afterCopies(t: string, r: any, n: number) {
  if (isPdf(r) || isWord(r)) {
    await admin.from('crm_print_requests').update({ copies: n, note: r.note === '__ask__' ? '' : r.note }).eq('id', r.id);
    return tg(t, 'sendMessage', { chat_id: r.chat_id, text: `📄 #${r.id}: ${n} nusxa. Qaysi betlar chop etilsin?`, reply_markup: rangeKb(r.id) });
  }
  return finalize(t, r, n);
}

async function speak(t: string, chatId: number | string, text: string) {
  try {
    const r = await fetch('https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=uz&q=' + encodeURIComponent(text.slice(0, 190)));
    if (!r.ok) return;
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    fd.append('title', 'PrinterGlobus');
    fd.append('audio', new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' }), 'xabar.mp3');
    await tg(t, 'sendAudio', fd);
  } catch (e) { console.error('speak', e); }
}
const bgRun = (p: Promise<unknown>) => { try { EdgeRuntime?.waitUntil(p); } catch { /* */ } };

async function printerChat(): Promise<string> {
  return await secret('printer_chat_id');
}

// Faqat printer guruhi a'zolari foydalana oladi (natija 5 daqiqa eslab qolinadi)
let _cmdSet = false;
const _mem = new Map<number, { ok: boolean; t: number }>();
async function allowed(t: string, uid?: number): Promise<boolean> {
  const pc = await printerChat();
  if (!pc) return true; // printer guruhi hali ulanmagan — sozlash bosqichi
  if (!uid) return false;
  const c = _mem.get(uid);
  if (c && Date.now() - c.t < 300000) return c.ok;
  const r = await tg(t, 'getChatMember', { chat_id: pc, user_id: uid });
  const st = r?.result?.status;
  const ok = !!r?.ok && (['creator', 'administrator', 'member'].includes(st) || (st === 'restricted' && !!r.result.is_member));
  _mem.set(uid, { ok, t: Date.now() });
  return ok;
}

async function teacherName(chatId: number, from: any): Promise<string> {
  const { data } = await admin.from('crm_secrets').select('value').eq('key', 'printer_teacher_' + chatId).maybeSingle();
  return (data?.value as string) || '';
}

const copiesKb = (id: number, pdfBtn = false) => ({
  inline_keyboard: [
    COPIES.slice(0, 4).map(n => ({ text: String(n), callback_data: `c:${id}:${n}` })),
    COPIES.slice(4).map(n => ({ text: String(n), callback_data: `c:${id}:${n}` })),
    [{ text: '✍️ Boshqa son', callback_data: `c:${id}:0` }, { text: '❌ Bekor', callback_data: `x:${id}` }],
    ...(pdfBtn ? [[{ text: '📄 PDF qilib berish', callback_data: `p:${id}` }]] : [])
  ]
});

async function sendToPrinter(t: string, r: any) {
  const pc = await printerChat();
  if (!pc) return false;
  const cap = `🖨 <b>Chop etish #${r.id}</b>\n👩‍🏫 ${esc(r.teacher)}\n📄 Nusxa: <b>${r.copies}</b>` + (r.page_range ? `\n🔢 Betlar: ${esc(r.page_range)}` : '') + (r.layout === 2 ? '\n📑 1 varaqqa 2 bet yonma-yon' : r.layout === 3 ? '\n📖 Kitobcha (A5, ikki tomonlama)' : r.layout === 4 ? '\n📖 Kitobcha (qo‘lda aylantirish)' : '') + (r.note ? `\n📝 ${esc(r.note)}` : '');
  const reply_markup = { inline_keyboard: [[{ text: '✅ Tayyor', callback_data: `d:${r.id}` }]] };
  let res: any;
  if (r.kind === 'photo') res = await tg(t, 'sendPhoto', { chat_id: pc, photo: r.file_id, caption: cap, parse_mode: 'HTML', reply_markup });
  else if (r.kind === 'document') res = await tg(t, 'sendDocument', { chat_id: pc, document: r.file_id, caption: cap, parse_mode: 'HTML', reply_markup });
  else res = await tg(t, 'sendMessage', { chat_id: pc, text: cap, parse_mode: 'HTML', reply_markup });
  return !!res?.ok;
}

async function finalize(t: string, r: any, copies: number) {
  r.copies = copies;
  const [, ok] = await Promise.all([
    admin.from('crm_print_requests').update({ copies, status: 'sent', sent_at: new Date().toISOString() }).eq('id', r.id),
    sendToPrinter(t, r)
  ]);
  await tg(t, 'sendMessage', {
    chat_id: r.chat_id,
    text: ok ? `✅ #${r.id} printerga yuborildi (${copies} nusxa${r.layout === 2 ? ', 1 varaqqa 2 bet' : r.layout === 3 ? ', kitobcha' : r.layout === 4 ? ', kitobcha (qo‘lda)' : ''}). Tayyor bo‘lganda xabar beraman.`
             : `⚠️ #${r.id} saqlandi, lekin printer xodimi hali botga ulanmagan. Administratorga ayting.`
  });
  // varaq hisobi javobni kutdirmasdan, orqa fonda
  if (ok) {
    const ago = await agentAgo();
    if (ago == null || ago > 90) {
      const msg = '⚠️ Printer kompyuteri hozir o‘chiq (agent ishlamayapti). So‘rov navbatda, kompyuter yoqilgach avtomatik chop etiladi.';
      await tg(t, 'sendMessage', { chat_id: r.chat_id, text: msg });
      const pc = await printerChat();
      if (pc && String(r.chat_id) !== pc) await tg(t, 'sendMessage', { chat_id: pc, text: `⚠️ #${r.id} navbatda, lekin agent oflayn. Printer kompyuterini yoqing.` });
    }
  }
  const bg = (async () => {
    let pages = await countPages(t, r);
    if (pages && r.page_range) pages = parseRange(r.page_range, pages)?.length ?? pages;
    await admin.from('crm_print_requests').update({ pages, sheets: sheetsOf(pages, copies, r.layout || 1) }).eq('id', r.id);
  })().catch(e => console.error('stat', e));
  try { EdgeRuntime?.waitUntil(bg); } catch { /* */ }
}

// 🧠 Izohdan (caption) nusxa soni, betlar va chiqarish usulini o'zi tushunadi
function smartParse(src: string): { copies?: number; range?: string; layout?: number } {
  let t = src.toLowerCase().replace(/[‘’`']/g, '');
  const o: { copies?: number; range?: string; layout?: number } = {};
  if (/kitobcha|buklet|booklet/.test(t)) o.layout = /qolda|aylantir/.test(t) ? 4 : 3;
  else if (/yonma-?yon|1\s*varaqqa\s*2|2\s*bet\s*(?:1|bir)\s*varaq|2\s*in\s*1/.test(t)) {
    o.layout = 2; t = t.replace(/yonma-?yon|1\s*varaqqa\s*2\s*(?:bet)?|2\s*bet\s*(?:1|bir)\s*varaq|2\s*in\s*1/g, ' ');
  }
  const c = t.match(/(\d{1,3})\s*(?:ta\s*)?(?:nusxa|dona|kopiya|kopi|copy)/) || t.match(/(?:nusxa|dona)\s*[:=-]?\s*(\d{1,3})/);
  if (c && +c[1] > 0) o.copies = +c[1];
  const r = t.match(/(\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*)\s*-?\s*(?:betlar|bet|sahifa)/) || t.match(/(?:betlar|bet|sahifa)\w*\s*[:=-]?\s*(\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*)/);
  if (r) o.range = r[1].replace(/\s+/g, '');
  return o;
}

// 💬 Bot o'zi gaplashadi (Claude). Kalit: crm_secrets.anthropic_key
let _botUser = '';
async function botUsername(t: string) {
  if (!_botUser) _botUser = (await tg(t, 'getMe', {}))?.result?.username || '';
  return _botUser;
}
async function aiChat(t: string, m: any, name: string, text: string): Promise<boolean> {
  const key = await secret('anthropic_key');
  if (!key) return false;
  const isGroup = m.chat.type !== 'private';
  const un = await botUsername(t);
  const addressed = !isGroup || m.reply_to_message?.from?.is_bot || (un && text.toLowerCase().includes('@' + un.toLowerCase())) || /^bot\b/i.test(text);
  if (!addressed) return false;
  const q = text.replace(new RegExp('@' + un, 'ig'), '').trim();
  const [day, mo, queue, ago] = await Promise.all([usage(periodStart('day'), name), usage(periodStart('month'), name), admin.from('crm_print_requests').select('status').in('status', ['sent', 'printing']), agentAgo()]);
  const sys = `Sen "PrinterGlobus" botisan — o‘quv markazi ustozlariga printerda chop etishda yordam beradigan samimiy yordamchi. O‘zbek tilida (lotin) qisqa, iliq va aniq javob ber (1-4 gap). Emoji kam ishlat.
Bot imkoniyatlari: ustoz rasm, PDF, Word, PowerPoint yoki matn yuboradi; bot nusxa soni, betlar va chiqarish usulini (oddiy, 1 varaqqa 2 bet, kitobcha) so‘raydi va printerga yuboradi. Izohga "10 nusxa, 3-5 betlar, kitobcha" deb yozilsa o‘zi tushunadi. Matnni chop etish uchun xabarni "chop: ..." deb boshlash kerak. Buyruqlar: /holat, /navbat, /mening, /hisobot, /excel (printer guruhida).
Hozirgi holat: foydalanuvchi ${name}; bugun ${day[0]?.[1].sheets || 0} varaq, shu oy ${mo[0]?.[1].sheets || 0} varaq ishlatgan; navbatda ${(queue.data || []).length} ta so‘rov; printer kompyuteri ${ago != null && ago < 60 ? 'onlayn' : 'oflayn'}.
Bilmagan narsani o‘ylab topma; printer bilan bog‘liq bo‘lmagan savolga ham qisqa va xushmuomala javob ber.`;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 400, system: sys, messages: [{ role: 'user', content: q.slice(0, 1000) }] })
    });
    const j = await r.json();
    const out = j?.content?.[0]?.text;
    if (!out) { console.error('aiChat', JSON.stringify(j).slice(0, 300)); return false; }
    await tg(t, 'sendMessage', { chat_id: m.chat.id, text: out, reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } });
    return true;
  } catch (e) { console.error('aiChat', e); return false; }
}

async function handleMessage(t: string, m: any) {
  const chatId = m.chat.id;
  const text = (m.text || '').trim();
  const from = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' ') || m.from?.username || String(chatId);

  // printer xodimini ulash
  if (text.startsWith('/printer')) {
    const pin = await secret('printer_pin');
    if (!pin || text.split(/\s+/)[1] !== pin) return tg(t, 'sendMessage', { chat_id: chatId, text: '❌ PIN noto‘g‘ri.' });
    await admin.from('crm_secrets').upsert({ key: 'printer_chat_id', value: String(chatId) });
    _sc.delete('printer_chat_id');
    return tg(t, 'sendMessage', { chat_id: chatId, text: '✅ Bu chat printer sifatida ulandi. Endi chop etish so‘rovlari shu yerga keladi.' });
  }

  if (!(await allowed(t, m.from?.id))) {
    if (m.chat.type === 'private') return tg(t, 'sendMessage', { chat_id: chatId, text: '⛔ Kechirasiz, bot faqat printer guruhi a‘zolari uchun. Administratorga murojaat qiling.' });
    return;
  }

  // "Boshqa son" kutilyaptimi?
  const { data: wait } = /^\d{1,3}$/.test(text)
    ? await admin.from('crm_print_requests').select('*').eq('chat_id', chatId).eq('status', 'draft').is('copies', null).eq('note', '__ask__').maybeSingle()
    : { data: null };
  if (wait && /^\d{1,3}$/.test(text) && +text > 0) {
    const { data: r } = await admin.from('crm_print_requests').select('*').eq('id', wait.id).single();
    await admin.from('crm_print_requests').update({ note: '' }).eq('id', wait.id);
    return afterCopies(t, { ...r, note: '' }, +text);
  }

  // Guruhda: har bir xabarga javob beriladi, ustoz nomi Telegram profilidan olinadi
  const isGroup = m.chat.type === 'group' || m.chat.type === 'supergroup';
  if (/^[\d\s,\-–]+$/.test(text) && !wait) {
    const { data: rq } = await admin.from('crm_print_requests').select('*').eq('chat_id', chatId).eq('status', 'draft').eq('ask', 'range').order('id', { ascending: false }).limit(1).maybeSingle();
    if (rq) {
      const total = await countPages(t, rq);
      const list = total ? parseRange(text, total) : null;
      if (!list) return tg(t, 'sendMessage', { chat_id: chatId, text: `❌ Noto‘g‘ri. Betlarni shunday yozing: 1-3, 5, 8-10${total ? ` (jami ${total} bet)` : ''}` });
      await admin.from('crm_print_requests').update({ page_range: text.replace(/\s+/g, ''), ask: null }).eq('id', rq.id);
      return askLayout(t, rq);
    }
  }
  // 📊 /hisobot — printer chatida: kim qancha varaq ishlatgan; /mening — o'z sarfingiz
  if (text.startsWith('/navbat')) return queueMessage(t, chatId);
  if (text.startsWith('/excel')) {
    if (String(chatId) !== await printerChat()) return tg(t, 'sendMessage', { chat_id: chatId, text: 'Hisobot fayli faqat printer guruhida beriladi.' });
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    fd.append('caption', '📊 Shu oy chop etilganlar (Excel ochadi)');
    fd.append('document', await monthCsv(), `hisobot-${periodStart('month').slice(0, 7)}.csv`);
    return tg(t, 'sendDocument', fd);
  }
  if (text.startsWith('/holat')) return tg(t, 'sendMessage', { chat_id: chatId, text: await statusText(), parse_mode: 'HTML' });
  if (text.startsWith('/hisobot')) {
    if (String(chatId) !== await printerChat()) return tg(t, 'sendMessage', { chat_id: chatId, text: 'Hisobot faqat printer guruhida ko‘rsatiladi.' });
    return tg(t, 'sendMessage', { chat_id: chatId, text: await reportText(), parse_mode: 'HTML' });
  }
  if (text.startsWith('/mening')) {
    const me = isGroup ? from : await teacherName(chatId, m.from);
    const [d, mo] = await Promise.all([usage(periodStart('day'), me), usage(periodStart('month'), me)]);
    return tg(t, 'sendMessage', { chat_id: chatId, text: `📊 ${esc(me || 'Siz')}\nBugun: <b>${d[0]?.[1].sheets || 0}</b> varaq\nShu oy: <b>${mo[0]?.[1].sheets || 0}</b> varaq`, parse_mode: 'HTML' });
  }
  if (isGroup && text.startsWith('/')) return;
  const name = isGroup ? from : await teacherName(chatId, m.from);
  if (!isGroup && (text === '/start' || !name)) {
    if (text === '/start' || !text || text.startsWith('/')) {
      return tg(t, 'sendMessage', { chat_id: chatId, text: '👋 Assalomu alaykum! Chop etish kerak bo‘lgan narsani yuboring.\n\nAvval ism-familiyangizni yozing (masalan: <i>Dilfuza Karimova</i>).', parse_mode: 'HTML' });
    }
    if (!name) {
      await admin.from('crm_secrets').upsert({ key: 'printer_teacher_' + chatId, value: text.slice(0, 60) });
      return tg(t, 'sendMessage', { chat_id: chatId, text: `Rahmat, ${esc(text)}! 📎 Endi rasm, fayl (PDF/Word) yoki matn yuboring — men printerga yetkazaman.` });
    }
  }
  if (!name) return;
  let ptext = text;
  if (!m.photo && !m.document && text) {
    const mm = text.match(/^(?:chop|print)\s*:\s*([\s\S]+)/i);
    if (mm) { ptext = mm[1].trim(); m.text = ptext; }
    else if (await aiChat(t, m, name, text)) return;
  }
  const text2 = ptext;

  // yangi so'rov: rasm / fayl / matn (izoh = caption)
  let kind = 'text', file_id: string | null = null, file_name: string | null = null;
  if (m.photo?.length) { kind = 'photo'; file_id = m.photo[m.photo.length - 1].file_id; }
  else if (m.document) { kind = 'document'; file_id = m.document.file_id; file_name = m.document.file_name || null; }
  else if (!text2 || text2.startsWith('/')) return tg(t, 'sendMessage', { chat_id: chatId, text: 'Rasm, fayl yoki matn yuboring.' });
  const note = (kind === 'text' ? text2 : (m.caption || '')).slice(0, 500);
  const { data: r, error } = await admin.from('crm_print_requests').insert({ chat_id: chatId, teacher: name, kind, file_id, file_name, note }).select('id').single();
  if (error || !r) return tg(t, 'sendMessage', { chat_id: chatId, text: '⚠️ Xatolik, qayta urinib ko‘ring.' });
  const sm = kind === 'text' ? {} as ReturnType<typeof smartParse> : smartParse(note);
  if (sm.copies) {
    const doc = kind === 'document' && (isPdf({ kind, file_name }) || isWord({ kind, file_name }));
    let range: string | null = null;
    if (sm.range && doc) {
      const total = await countPages(t, { kind, file_id, file_name });
      range = total && parseRange(sm.range, total) ? sm.range : null;
    }
    const row = { id: r.id, chat_id: chatId, teacher: name, kind, file_id, file_name, note, copies: sm.copies, page_range: range, layout: sm.layout || 1 };
    await admin.from('crm_print_requests').update({ copies: sm.copies, page_range: range, layout: sm.layout || 1 }).eq('id', r.id);
    const pre = `🧠 #${r.id}${isGroup ? ' (' + esc(name) + ')' : ''}: ${sm.copies} nusxa${range ? ', betlar ' + range : ''}${sm.layout === 2 ? ', 1 varaqqa 2 bet' : sm.layout === 3 ? ', kitobcha' : sm.layout === 4 ? ', kitobcha (qo‘lda)' : ''} — tushundim.`;
    await tg(t, 'sendMessage', { chat_id: chatId, text: pre, reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } });
    if (!doc || sm.layout || range) {
      if (doc && !sm.layout) return askLayout(t, row);
      return finalize(t, row, sm.copies);
    }
    return tg(t, 'sendMessage', { chat_id: chatId, text: `📄 #${r.id}: ${sm.copies} nusxa. Qaysi betlar chop etilsin?`, reply_markup: rangeKb(r.id) });
  }
  return tg(t, 'sendMessage', { chat_id: chatId, text: `🖨 So‘rov #${r.id}${isGroup ? ' (' + esc(name) + ')' : ''}. Nechta nusxa kerak?`, reply_markup: copiesKb(r.id, kind === 'photo' || (kind === 'document' && /\.(jpe?g|png)$/i.test(file_name || ''))), reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true } });
}

async function handleCallback(t: string, q: any) {
  const [act, idS, nS] = String(q.data || '').split(':');
  const id = +idS;
  const { data: r } = await admin.from('crm_print_requests').select('*').eq('id', id).maybeSingle();
  const done = (text = '') => tg(t, 'answerCallbackQuery', { callback_query_id: q.id, text });
  if (!(await allowed(t, q.from?.id))) return done('Ruxsat yo‘q');
  if (!r) return done('Topilmadi');
  const chatId = q.message?.chat?.id;
  const mid = q.message?.message_id;

  if (act === 'p' && isImg(r) && chatId === r.chat_id) {
    await done('PDF tayyorlanmoqda…');
    try {
      const f = await tg(t, 'getFile', { file_id: r.file_id });
      const path = f?.result?.file_path;
      const bytes = new Uint8Array(await (await fetch(`https://api.telegram.org/file/bot${t}/${path}`)).arrayBuffer());
      const pdf = await toPdf(bytes, /\.png$/i.test(path));
      const fd = new FormData();
      fd.append('chat_id', String(chatId));
      fd.append('caption', `📄 #${id} rasm PDF holatida`);
      fd.append('document', new Blob([pdf], { type: 'application/pdf' }), `rasm-${id}.pdf`);
      return tg(t, 'sendDocument', fd);
    } catch (e) { console.error('toPdf', e); return tg(t, 'sendMessage', { chat_id: chatId, text: '⚠️ PDF qilib bo‘lmadi (rasm JPG yoki PNG bo‘lishi kerak).' }); }
  }
  if (act === 'g' && r.status === 'draft' && chatId === r.chat_id) {
    await Promise.all([tg(t, 'editMessageReplyMarkup', { chat_id: chatId, message_id: mid, reply_markup: { inline_keyboard: [] } }), done()]);
    if (nS === 'a') {
      await admin.from('crm_print_requests').update({ page_range: null, ask: null }).eq('id', id);
      return askLayout(t, r);
    }
    await admin.from('crm_print_requests').update({ ask: 'range' }).eq('id', id);
    const total = await countPages(t, r);
    return tg(t, 'sendMessage', { chat_id: chatId, text: `✍️ Qaysi betlar kerak? Masalan: <code>1-3, 5, 8-10</code>${total ? `\nJami ${total} bet.` : ''}`, parse_mode: 'HTML' });
  }
  if (act === 'c' && r.status === 'draft' && chatId === r.chat_id) {
    const n = +nS;
    if (!n) {
      await admin.from('crm_print_requests').update({ note: '__ask__' }).eq('id', id);
      await done();
      return tg(t, 'sendMessage', { chat_id: chatId, text: 'Nusxa sonini raqam bilan yozing (masalan: 12).' });
    }
    await Promise.all([tg(t, 'editMessageReplyMarkup', { chat_id: chatId, message_id: mid, reply_markup: { inline_keyboard: [] } }), done()]);
    return afterCopies(t, r, n);
  }
  if (act === 'l' && r.status === 'draft' && chatId === r.chat_id && r.copies) {
    const lay = [1, 2, 3, 4].includes(+nS) ? +nS : 1;
    await Promise.all([admin.from('crm_print_requests').update({ layout: lay }).eq('id', id), tg(t, 'editMessageReplyMarkup', { chat_id: chatId, message_id: mid, reply_markup: { inline_keyboard: [] } }), done()]);
    return finalize(t, { ...r, layout: lay }, r.copies);
  }
  if (act === 'f' && r.status === 'printing') {
    await admin.from('crm_print_requests').update({ ask: 'flipped' }).eq('id', id);
    await Promise.all([tg(t, 'editMessageReplyMarkup', { chat_id: chatId, message_id: mid, reply_markup: { inline_keyboard: [[{ text: '✅ Davom etilmoqda…', callback_data: 'n' }]] } }), done('2-tomon chop etiladi')]);
    return;
  }
  if (act === 'k' && r.status === 'sent') {
    await admin.from('crm_print_requests').update({ status: 'cancelled' }).eq('id', id).eq('status', 'sent');
    await Promise.all([tg(t, 'editMessageText', { chat_id: chatId, message_id: mid, text: `❌ #${id} navbatdan bekor qilindi.` }), tg(t, 'sendMessage', { chat_id: r.chat_id, text: `❌ #${id} so‘rovingiz bekor qilindi.` }), done('Bekor qilindi')]);
    return;
  }
  if (act === 'x' && r.status === 'draft' && chatId === r.chat_id) {
    await admin.from('crm_print_requests').delete().eq('id', id);
    await tg(t, 'editMessageText', { chat_id: chatId, message_id: mid, text: `❌ #${id} bekor qilindi.` });
    return done();
  }
  if (act === 'd' && String(chatId) === await printerChat() && (r.status === 'sent' || r.status === 'printing')) {
    await admin.from('crm_print_requests').update({ status: 'done', done_at: new Date().toISOString() }).eq('id', id);
    await tg(t, 'editMessageReplyMarkup', { chat_id: chatId, message_id: mid, reply_markup: { inline_keyboard: [[{ text: '✅ Tayyor (xabar berildi)', callback_data: 'n' }]] } });
    await tg(t, 'sendMessage', { chat_id: r.chat_id, text: `✅ #${id} chop etildi (${r.copies} nusxa). Printerdan olib ketishingiz mumkin.` });
    bgRun(speak(t, r.chat_id, `${r.teacher}, ${id} raqamli so‘rovingiz chop etildi. Printerdan olib ketishingiz mumkin.`));
    return done('Ustozga xabar berildi');
  }
  return done();
}

Deno.serve(async req => {
  const t = await secret('printer_bot_token');
  if (!t) return new Response('no token', { status: 503 });
  const url = new URL(req.url);
  if (!_cmdSet) {
    // Telegram "Menu" tugmasidagi buyruqlar ro'yxati
    _cmdSet = true;
    tg(t, 'setMyCommands', { commands: [
      { command: 'holat', description: '🤖 Bot va printer holatini tekshirish' },
      { command: 'navbat', description: '⏳ Navbatni ko‘rish / bekor qilish' },
      { command: 'excel', description: '📥 Oylik hisobot fayli (printer guruhida)' },
      { command: 'mening', description: '📊 Mening varaq sarfim' },
      { command: 'hisobot', description: '📈 Hisobot (printer guruhida)' },
      { command: 'start', description: '👋 Boshlash' }
    ] }).catch(() => {});
  }
  // bir martalik ulash: GET ?setup=<printer_pin>
  if (req.method === 'GET') {
    const pin = await secret('printer_pin');
    if (!pin || url.searchParams.get('setup') !== pin) return new Response('forbidden', { status: 403 });
    const r = await tg(t, 'setWebhook', { url: url.origin + url.pathname, secret_token: await webhookSecret(t), allowed_updates: ['message', 'callback_query'] });
    return new Response(JSON.stringify(r));
  }
  // Printer kompyuteridagi agent (printer-agent/agent.py): x-agent-key = crm_secrets.printer_agent_key
  const ak = req.headers.get('x-agent-key');
  if (ak) {
    const key = await secret('printer_agent_key');
    if (!key || ak !== key) return new Response('forbidden', { status: 403 });
    const b = await req.json().catch(() => ({}));
    if (b.action === 'next') {
      await markSeen();
      // long-poll: yangi so'rov kelguncha ~15 soniya kutadi (so'rov darrov olinadi)
      let j: any = null;
      for (let i = 0; i < 15 && !j; i++) {
        const { data: jobs } = await admin.from('crm_print_requests').select('*').eq('status', 'sent').order('id').limit(1);
        j = jobs?.[0];
        if (!j) await new Promise(r => setTimeout(r, 1000));
      }
      if (!j) return Response.json({ job: null });
      const { data: lock } = await admin.from('crm_print_requests').update({ status: 'printing' }).eq('id', j.id).eq('status', 'sent').select('id');
      if (!lock?.length) return Response.json({ job: null });
      return Response.json({ job: { id: j.id, kind: j.kind, name: j.file_name, layout: j.layout, copies: /\.pdf$/i.test(j.file_name || '') ? 1 : j.copies, teacher: j.teacher, note: j.note } });
    }
    if (b.action === 'file') {
      const { data: j } = await admin.from('crm_print_requests').select('file_id').eq('id', b.id).maybeSingle();
      if (!j?.file_id) return new Response('no file', { status: 404 });
      const f = await tg(t, 'getFile', { file_id: j.file_id });
      const path = f?.result?.file_path;
      if (!path) return new Response('no file', { status: 404 });
      const r = await fetch(`https://api.telegram.org/file/bot${t}/${path}`);
      const { data: lj } = await admin.from('crm_print_requests').select('layout,page_range,copies').eq('id', b.id).maybeSingle();
      if (b.part !== 'raw' && (lj?.layout >= 2 || lj?.page_range || (lj?.copies || 1) > 1) && /\.pdf$/i.test(path)) {
        const raw = new Uint8Array(await r.arrayBuffer());
        let outBytes = raw;
        try { outBytes = await buildPdf(raw, lj.page_range, lj.layout, lj.copies || 1, b.part); } catch (e) { console.error('buildPdf', e); }
        return new Response(outBytes, { headers: { 'Content-Type': 'application/octet-stream', 'x-file-path': path } });
      }
      return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'x-file-path': path } });
    }
    if (b.action === 'process') {
      // agent Word'ni PDF qilib yuboradi: betlar, 2-up/kitobcha va nusxalar server tomonda qo'llanadi
      const { data: lj } = await admin.from('crm_print_requests').select('layout,page_range,copies').eq('id', b.id).maybeSingle();
      if (!lj || !b.pdf) return new Response('bad', { status: 400 });
      const raw = Uint8Array.from(atob(b.pdf), c => c.charCodeAt(0));
      const outBytes = await buildPdf(raw, lj.page_range, lj.layout, lj.copies || 1, b.part);
      return new Response(outBytes, { headers: { 'Content-Type': 'application/octet-stream' } });
    }
    if (b.action === 'flip') {
      const { data: r } = await admin.from('crm_print_requests').select('id,teacher').eq('id', b.id).maybeSingle();
      const pc = await printerChat();
      if (!r || !pc) return Response.json({ ok: false });
      await admin.from('crm_print_requests').update({ ask: 'flip' }).eq('id', b.id);
      await tg(t, 'sendMessage', { chat_id: pc, text: `🔄 <b>#${r.id}</b> (${esc(r.teacher)}): 1-tomon chop etildi.\n\nVaraqlarni <b>daftar varag‘ini aylantirgandek</b> aylantirib, printerga qaytadan qo‘ying (chop etilmagan tomon bosiladigan tomonga qarasin), so‘ng tugmani bosing.`, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '✅ Aylantirib qo‘ydim — davom et', callback_data: `f:${r.id}` }]] } });
      bgRun(speak(t, pc, 'Birinchi tomon chop etildi. Varaqlarni aylantirib, printerga qaytadan qo‘ying va tugmani bosing.'));
      return Response.json({ ok: true });
    }
    if (b.action === 'flipwait') {
      for (let i = 0; i < 15; i++) {
        const { data: r } = await admin.from('crm_print_requests').select('ask').eq('id', b.id).maybeSingle();
        if (r?.ask === 'flipped') { await admin.from('crm_print_requests').update({ ask: null }).eq('id', b.id); return Response.json({ ready: true }); }
        await new Promise(x => setTimeout(x, 1000));
      }
      return Response.json({ ready: false });
    }
    if (b.action === 'done' || b.action === 'fail') {
      const { data: r } = await admin.from('crm_print_requests').select('*').eq('id', b.id).maybeSingle();
      if (!r || r.status !== 'printing') return Response.json({ ok: false });
      const ok = b.action === 'done';
      await admin.from('crm_print_requests').update({ status: ok ? 'done' : 'sent', done_at: ok ? new Date().toISOString() : null }).eq('id', r.id);
      if (ok) await tg(t, 'sendMessage', { chat_id: r.chat_id, text: `✅ #${r.id} chop etildi (${r.copies} nusxa). Printerdan olib ketishingiz mumkin.` });
      if (ok) bgRun(speak(t, r.chat_id, `${r.teacher}, ${r.id} raqamli so‘rovingiz chop etildi. Printerdan olib ketishingiz mumkin.`));
      return Response.json({ ok: true });
    }
    return Response.json({ ok: false });
  }
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== await webhookSecret(t)) return new Response('forbidden', { status: 403 });
  try {
    const u = await req.json();
    if (u.message) await handleMessage(t, u.message);
    else if (u.callback_query) await handleCallback(t, u.callback_query);
  } catch (e) { console.error('print-bot', e); }
  return new Response('ok');
});
