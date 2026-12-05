// 🖨 @Printerglobus — o'zi chop etadigan AI agent
// Ustoz: fayl yoki oddiy so'rov yuboradi → AI tekshiradi/tayyorlaydi → tasdiq → Windows agent avtomatik chop etadi.
// Printer chati (/printer PIN): yangi foydalanuvchilarni tasdiqlaydi, /stat, /users, /agent.
import { zipSync, strToU8 } from 'npm:fflate@0.8.2';
import { admin, getSecret, getSetting, tg, webhookSecret, SUPABASE_URL } from '../_shared/common.ts';
import { materialPdf, answerKeyPdf, textPdf, imagePdf, stampPdf, pageCount, countMaterial, type Material } from '../_shared/printpdf.ts';
import { understand, writeMaterial, checkFile, type FileCheck } from '../_shared/printai.ts';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const COPIES = [1, 2, 5, 10, 15, 20, 25, 30];
const OK_EXT = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt'];
const AI_EXT: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const MAX_BYTES = 20 * 1024 * 1024;
const AGENT_SRC = 'https://raw.githubusercontent.com/bekmurodovm460-sudo/Registancrm/refs/heads/claude/html-site-web-platform-pltyl0/printer-agent/';
const bin = (u: Uint8Array) => new Uint8Array(u); // Response tanasi uchun (ArrayBuffer turi)
const ib = (text: string, callback_data: string) => ({ text, callback_data });

let T = '';
const send = (chat: number | string, text: string, extra: Record<string, unknown> = {}) => tg(T, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
const edit = (chat: number, mid: number, text: string, kb?: any) => tg(T, 'editMessageText', { chat_id: chat, message_id: mid, text, parse_mode: 'HTML', reply_markup: kb || { inline_keyboard: [] } });
async function sendOrEdit(chat: number, mid: number | undefined, text: string, kb: any) {
  if (mid) { const r = await edit(chat, mid, text, kb); if (r?.ok || /not modified/.test(r?.description || '')) return; }
  await send(chat, text, { reply_markup: kb });
}
const printerChat = async () => (await getSecret('printer_chat_id')).trim();
// Adminlar (crm_settings.printAdmins): printer chati kabi boshqaradi — tasdiq, /stat, /users, /agent
const adminIds = async () => [...new Set(((await getSetting<unknown[]>('printAdmins', [])) || []).map(x => String(x).trim()).filter(Boolean))];
const isAdmin = async (chat: number | string) => (await adminIds()).includes(String(chat));
const isStaff = async (chat: number | string) => String(chat) === await printerChat() || await isAdmin(chat);
// Printer xabarlari: printer chati ulangan bo'lsa — o'sha yerga, aks holda adminlarga
async function staffTargets() { const pc = await printerChat(); return pc ? [pc] : await adminIds(); }
const ADMIN_HELP = '\n\n🛠 <b>Admin</b>\n/stat — bugungi statistika\n/users — foydalanuvchilar va tasdiq\n/agent — Windows agentni yuklab olish';

// out — javob yoziladigan chat (ustozlar guruhi), reply — guruhdagi xabarga javob
type User = { chat_id: number; full_name: string; username: string | null; status: string; step: string | null; step_data: any; out?: number; reply?: number };
async function getUser(chat: number): Promise<User | null> {
  const { data } = await admin.from('crm_print_users').select('*').eq('chat_id', chat).maybeSingle();
  return data as User | null;
}
const setStep = (chat: number, step: string | null, step_data: any = null) => admin.from('crm_print_users').update({ step, step_data, updated_at: new Date().toISOString() }).eq('chat_id', chat);

// Printer holati (agent har daqiqada yuboradi)
const PSTATE: Record<string, string> = {
  ok: '✅ Printer ishlayapti', low_paper: '📄 Qog‘oz kam qoldi', no_paper: '📄 Qog‘oz tugadi', low_toner: '🎨 Toner (siyoh) kam qoldi', no_toner: '🎨 Toner (siyoh) tugagan',
  door_open: '🚪 Printer qopqog‘i ochiq', jammed: '⚠️ Qog‘oz tiqilib qoldi', offline: '🔌 Printer o‘chiq yoki ulanmagan', service: '🛠 Printer xizmat ko‘rsatishni so‘rayapti', output_full: '📥 Chiqish lotogi to‘lgan', error: '⚠️ Printerda xato',
};
const WARN_ONLY = ['ok', 'low_paper', 'low_toner'];
async function printerState(): Promise<{ state: string; printer?: string; at?: number }> {
  try { return JSON.parse(await getSecret('printer_state') || '{}'); } catch { return { state: '' }; }
}
async function stateLine() {
  const ps = await printerState();
  return ps.state && PSTATE[ps.state] && Date.now() - (ps.at || 0) < 15 * 60_000 ? PSTATE[ps.state] : '';
}
async function agentOnline() {
  const seen = Number(await getSecret('printer_agent_seen')) || 0;
  return Date.now() - seen < 180_000;
}
async function downloadFile(fileId: string): Promise<Uint8Array | null> {
  const f = await tg(T, 'getFile', { file_id: fileId });
  const path = f?.result?.file_path;
  if (!path) return null;
  const r = await fetch(`https://api.telegram.org/file/bot${T}/${path}`);
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}
// PDF'ni ustozga yuborish → Telegram file_id (keyin agent shu fayldan chop etadi)
async function uploadPdf(chat: number, bytes: Uint8Array, name: string, caption: string): Promise<string | null> {
  const form = new FormData();
  form.append('chat_id', String(chat));
  form.append('document', new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), name);
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  const r = await tg(T, 'sendDocument', form);
  return r?.result?.document?.file_id || null;
}
const fileSafe = (s: string) => (String(s || 'material').replace(/[^\p{L}\d]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'material') + '.pdf';
const tri = (v: string, cur: boolean) => v === 'yes' ? true : v === 'no' ? false : cur;

// ---------- So'rov kartasi ----------
const sheets = (r: any) => r.pages && r.copies ? Math.ceil(r.pages / (r.duplex ? 2 : 1)) * r.copies : null;
// ---------- Aylantirish ----------
const reqExt = (r: any) => r.kind === 'photo' ? 'jpg' : (String(r.file_name || '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '');
const IMG = ['jpg', 'jpeg', 'png'], OFFICE = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
function convTarget(r: any): 'pdf' | 'docx' | null {
  if (r.source === 'convert' || !r.file_id) return null;
  const e = reqExt(r);
  return IMG.includes(e) || OFFICE.includes(e) ? 'pdf' : e === 'pdf' ? 'docx' : null;
}
const baseName = (r: any) => String(r.file_name || r.title || 'fayl').replace(/\.[a-z0-9]+$/i, '').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60) || 'fayl';
async function startConvert(r: any) {
  const to = convTarget(r);
  if (!to) return send(r.chat_id, 'Bu faylni aylantirib bo‘lmaydi.');
  const e = reqExt(r);
  if (IMG.includes(e)) {
    const bytes = await downloadFile(r.file_id).catch(() => null);
    let pdf: Uint8Array | null = null;
    try { pdf = bytes ? await imagePdf(bytes) : null; } catch (err) { console.error('imagePdf', String(err)); }
    if (!pdf) return send(r.chat_id, `${who(r)}⚠️ Rasmni PDF qilib bo‘lmadi. JPG yoki PNG yuboring.`);
    const fid = await uploadPdf(r.chat_id, pdf, baseName(r) + '.pdf', `${who(r)}📄 PDF tayyor`);
    return fid ? undefined : send(r.chat_id, '⚠️ PDF yuborilmadi.');
  }
  const { data: open } = await admin.from('crm_print_requests').select('id').eq('source', 'convert').eq('file_id', r.file_id).eq('convert_to', to).in('status', ['convert', 'converting']).limit(1);
  if (open?.length) return send(r.chat_id, `${who(r)}⏳ Bu fayl allaqachon tayyorlanmoqda.`);
  await admin.from('crm_print_requests').insert({ chat_id: r.chat_id, user_id: r.user_id || r.chat_id, teacher: r.teacher, kind: 'document', file_id: r.file_id, file_name: r.file_name, source: 'convert', status: 'convert', convert_to: to, title: `${baseName(r)} → ${to === 'pdf' ? 'PDF' : 'Word'}` });
  const online = await agentOnline();
  return send(r.chat_id, `${who(r)}⏳ ${to === 'pdf' ? 'PDF' : 'Word'} fayl tayyorlanmoqda…${online ? ' Odatda 1 daqiqa ichida yuboraman.' : '\n🔴 Printer kompyuteri hozir o‘chiq — yoqilishi bilan tayyorlab yuboraman.'}`);
}
const WANT_PDF = /pdf\s*(qil|ga|ko‘rinish|korinish)|pdfga|pdf\s*formatga/i, WANT_DOC = /word\s*(qil|ga)|wordga|docx|vord/i;

function cardText(r: any) {
  const name = r.title || r.file_name || (r.kind === 'photo' ? 'Rasm' : 'Fayl');
  const lines = [`🖨 <b>So‘rov #${r.id}</b>${r.chat_id < 0 ? ` · 👩‍🏫 ${esc(r.teacher)}` : ''}`, `📄 ${esc(name)}${r.pages ? ` · ${r.pages} sahifa` : ''}`];
  if (r.ai_note) lines.push(`🔎 ${esc(r.ai_note)}`);
  lines.push(`📑 Nusxa: <b>${r.copies || '—'}</b> · ${r.duplex ? '↔️ ikki tomonlama' : '▫️ bir tomonlama'} · ${r.color ? '🎨 rangli' : '⚫ oq-qora'}`);
  const s = sheets(r);
  if (s) lines.push(`🧾 Jami: <b>${s}</b> varaq`);
  lines.push(r.copies ? '\nHammasi to‘g‘rimi? “✅ Chop etish” ni bosing.' : '\nNechta nusxa kerak?');
  return lines.join('\n');
}
function cardKb(r: any) {
  const rows: any[] = [];
  if (r.copies) rows.push([ib('✅ Chop etish', `p:${r.id}`)]);
  else {
    rows.push(COPIES.slice(0, 4).map(n => ib(String(n), `c:${r.id}:${n}`)), COPIES.slice(4).map(n => ib(String(n), `c:${r.id}:${n}`)));
  }
  rows.push([ib(r.copies ? '🔢 Nusxa' : '✍️ Boshqa son', r.copies ? `n:${r.id}` : `c:${r.id}:0`), ib(r.duplex ? '▫️ Bir tomonlama' : '↔️ Ikki tomonlama', `u:${r.id}`), ib(r.color ? '⚫ Oq-qora' : '🎨 Rangli', `k:${r.id}`)]);
  if (r.source === 'ai') rows.push([ib('🔄 Qayta yozish', `r:${r.id}`), ib('📥 Faqat saqlab qo‘yish', `s:${r.id}`)]);
  const cv = convTarget(r);
  if (cv) rows.push([ib(cv === 'pdf' ? '📄 PDF qilish' : '📝 Word qilish', `v:${r.id}`)]);
  rows.push([ib('❌ Bekor', `x:${r.id}`)]);
  return { inline_keyboard: rows };
}
async function showCard(chat: number, r: any, mid?: number) { await sendOrEdit(chat, mid, cardText(r), cardKb(r)); }
const who = (r: any) => r.chat_id < 0 ? `${esc(r.teacher)}, ` : '';
// Chop etildi → ustozlar guruh(lar)iga ham (so'rov shu guruhdan bo'lsa — u yerga allaqachon yozilgan)
async function notifyGroups(r: any) {
  for (const g of (await getSetting<unknown[]>('printTeacherGroups', [])) || []) {
    if (String(g) === String(r.chat_id)) continue;
    await send(String(g), `🖨 <b>#${r.id}</b> · ${esc(r.teacher)} · ${r.copies || 1} nusxa — chop etildi. Printerdan oling (varaq burchagida #${r.id}).`).catch(() => {});
  }
}
const getReq = async (id: number) => (await admin.from('crm_print_requests').select('*').eq('id', id).maybeSingle()).data as any;

// ---------- Printerga yuborish ----------
async function sendToPrinter(r: any) {
  let ok = false;
  for (const pc of await staffTargets()) if (await sendToPrinterChat(pc, r)) ok = true;
  return ok;
}
async function sendToPrinterChat(pc: string, r: any) {
  const online = await agentOnline();
  const cap = `🖨 <b>Chop etish #${r.id}</b>\n👩‍🏫 ${esc(r.teacher)}\n📄 ${esc(r.title || r.file_name || r.kind)}${r.pages ? ` · ${r.pages} sahifa` : ''}\n📑 Nusxa: <b>${r.copies}</b> · ${r.duplex ? 'ikki tomonlama' : 'bir tomonlama'} · ${r.color ? 'rangli' : 'oq-qora'}${sheets(r) ? `\n🧾 ${sheets(r)} varaq` : ''}${r.note && r.source === 'file' ? `\n📝 ${esc(String(r.note).slice(0, 300))}` : ''}\n${online ? '🤖 Agent avtomatik chop etadi' : '⚠️ Agent oflayn — qo‘lda chop eting'}`;
  const reply_markup = { inline_keyboard: [[ib('✅ Tayyor', `d:${r.id}`)]] };
  const res = r.kind === 'photo' ? await tg(T, 'sendPhoto', { chat_id: pc, photo: r.file_id, caption: cap, parse_mode: 'HTML', reply_markup })
    : r.file_id ? await tg(T, 'sendDocument', { chat_id: pc, document: r.file_id, caption: cap, parse_mode: 'HTML', reply_markup })
    : await send(pc, cap, { reply_markup });
  return !!res?.ok;
}
async function finalize(chat: number, r: any, mid?: number) {
  if (!r.copies) return showCard(chat, r, mid);
  const { data: upd } = await admin.from('crm_print_requests').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', r.id).eq('status', 'draft').select('id');
  if (!upd?.length) return;
  const ok = await sendToPrinter(r);
  const online = await agentOnline();
  const txt = `${cardText(r).split('\n\n')[0]}\n\n${ok || online ? `✅ Printerga yuborildi.${online ? ' Avtomatik chop etiladi.' : ' Printer xodimi chop etadi.'} Varaq burchagida <b>#${r.id}</b> raqami bo‘ladi. Tayyor bo‘lganda xabar beraman.` : '⚠️ Saqlandi, lekin printer hali ulanmagan. Administratorga ayting.'}${await (async () => { const ps = await printerState(); return online && ps.state && !WARN_ONLY.includes(ps.state) && PSTATE[ps.state] ? `\n\n⚠️ Hozir printerda: ${PSTATE[ps.state]} — chop etish kechikishi mumkin.` : ''; })()}`;
  await sendOrEdit(chat, mid, txt, { inline_keyboard: [] });
}

// ---------- Fayl ----------
function extOf(m: any) {
  if (m.photo?.length) return 'jpg';
  const n = String(m.document?.file_name || '').toLowerCase();
  const e = n.includes('.') ? n.split('.').pop()! : '';
  if (e) return e;
  const mt = String(m.document?.mime_type || '');
  return mt === 'application/pdf' ? 'pdf' : mt.startsWith('image/') ? mt.split('/')[1] : '';
}
function captionGuess(c: string): Partial<FileCheck> {
  const n = c.match(/(\d{1,3})\s*(ta|nusxa|dona|x)?\b/i);
  return { copies: n ? Number(n[1]) : 0, duplex: /ikki\s*tomon|orqa|duplex/i.test(c) ? 'yes' : /bir\s*tomon/i.test(c) ? 'no' : 'unknown', color: /rangli/i.test(c) ? 'yes' : /oq[- ]?qora/i.test(c) ? 'no' : 'unknown' };
}
async function handleFile(u: User, m: any) {
  const chat = u.out ?? u.chat_id;
  const ext = extOf(m);
  const size = m.photo?.length ? m.photo[m.photo.length - 1].file_size : m.document?.file_size;
  if (!OK_EXT.includes(ext)) return send(chat, `⚠️ Bu turdagi fayl chop etilmaydi (<code>.${esc(ext || '?')}</code>).\nPDF, Word, Excel, PowerPoint yoki rasm yuboring.`);
  if (size && size > MAX_BYTES) return send(chat, '⚠️ Fayl juda katta (20 MB dan ortiq). PDF qilib siqib yuboring yoki bo‘lib yuboring.');
  const caption = String(m.caption || '').trim();
  const wait = await send(chat, '⏳ Fayl tekshirilmoqda…', u.reply ? { reply_to_message_id: u.reply, allow_sending_without_reply: true } : {});
  let fileId = m.photo?.length ? m.photo[m.photo.length - 1].file_id : m.document.file_id;
  let fileName: string | null = m.document?.file_name || null;
  let kind = m.photo?.length ? 'photo' : 'document';
  const bytes = await downloadFile(fileId).catch(() => null);
  let pages = bytes ? await pageCount(bytes, ext) : null;
  // .txt → PDF
  if (ext === 'txt' && bytes) {
    const pdf = await textPdf(fileName?.replace(/\.txt$/i, '') || '', new TextDecoder().decode(bytes).slice(0, 60000));
    const fid = await uploadPdf(chat, pdf, (fileName || 'matn').replace(/\.txt$/i, '') + '.pdf', '📄 Matn PDF’ga aylantirildi');
    if (fid) { fileId = fid; kind = 'document'; fileName = (fileName || 'matn').replace(/\.txt$/i, '') + '.pdf'; pages = await pageCount(pdf, 'pdf'); }
  }
  let chk: Partial<FileCheck> = captionGuess(caption);
  const aiable = AI_EXT[ext] && bytes && bytes.length <= 8 * 1024 * 1024 && (pages || 1) <= 40;
  if (aiable || caption) {
    try { chk = await checkFile(aiable ? bytes : null, AI_EXT[ext] || '', caption, fileName || '', pages); }
    catch (e) { console.error('ai check', String(e)); }
  }
  const note = [chk.summary, chk.readable === false ? '⚠️ o‘qilishi qiyin bo‘lishi mumkin' : '', ...(chk.issues || []).map(x => '⚠️ ' + x)].filter(Boolean).join(' · ').slice(0, 600);
  const { data: r, error } = await admin.from('crm_print_requests').insert({
    chat_id: chat, user_id: u.chat_id, teacher: u.full_name, kind, file_id: fileId, file_name: fileName, note: caption.slice(0, 500), source: 'file',
    pages, copies: chk.copies && chk.copies > 0 && chk.copies <= 500 ? chk.copies : null,
    duplex: tri(chk.duplex || 'unknown', false), color: tri(chk.color || 'unknown', false), title: chk.title || null, ai_note: note || null,
  }).select('*').single();
  if (error || !r) return send(chat, '⚠️ Xatolik, qayta urinib ko‘ring.');
  await showCard(chat, r, wait?.result?.message_id);
  // Izohda “pdf qil” / “wordga” — darhol aylantirish
  const cv = convTarget(r);
  if (cv && (cv === 'pdf' ? WANT_PDF : WANT_DOC).test(caption)) await startConvert(r);
}

// ---------- Matn (AI) ----------
async function makeMaterial(u: User, request: string, intent: { copies: number; duplex: string; color: string }, waitMid?: number) {
  const chat = u.out ?? u.chat_id;
  let mat: Material;
  try { mat = await writeMaterial(request); }
  catch (e) { console.error('material', String(e)); return sendOrEdit(chat, waitMid, '⚠️ Materialni tayyorlab bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring yoki tayyor faylni yuboring.', { inline_keyboard: [] }); }
  return deliverMaterial(u, mat, request, intent, waitMid);
}
async function deliverMaterial(u: User, mat: Material, request: string, intent: { copies: number; duplex: string; color: string }, waitMid?: number, oldId?: number) {
  const chat = u.out ?? u.chat_id;
  const pdf = await materialPdf(mat);
  const pages = await pageCount(pdf, 'pdf');
  const n = countMaterial(mat);
  const fid = await uploadPdf(chat, pdf, fileSafe(mat.title), `📝 <b>${esc(mat.title)}</b>\n${esc(mat.subtitle || '')} · ${n} ta savol · ${pages} sahifa`);
  if (!fid) return send(chat, '⚠️ PDF yuborilmadi. Qayta urinib ko‘ring.');
  if (mat.answer_key) {
    const key = await answerKeyPdf(mat);
    // Guruhda — javoblar ustozning shaxsiy chatiga (bot bilan yozishmagan bo'lsa, guruhga)
    const cap = '🔑 Javoblar kaliti — faqat siz uchun (chop etilmaydi)';
    if (chat === u.chat_id || !await uploadPdf(u.chat_id, key, fileSafe(mat.title + '_javoblar'), cap)) await uploadPdf(chat, key, fileSafe(mat.title + '_javoblar'), cap + (chat !== u.chat_id ? `\n👩‍🏫 ${esc(u.full_name)}` : ''));
  }
  const row = { file_id: fid, file_name: fileSafe(mat.title), kind: 'document', pages, title: mat.title, material: mat, ai_note: `AI tayyorladi: ${n} ta savol` };
  let r: any;
  if (oldId) r = (await admin.from('crm_print_requests').update(row).eq('id', oldId).select('*').single()).data;
  else r = (await admin.from('crm_print_requests').insert({
    ...row, chat_id: chat, user_id: u.chat_id, teacher: u.full_name, note: request.slice(0, 1000), source: 'ai',
    copies: intent.copies > 0 && intent.copies <= 500 ? intent.copies : null, duplex: tri(intent.duplex, false), color: tri(intent.color, false),
  }).select('*').single()).data;
  if (waitMid) await edit(chat, waitMid, '✅ Tayyor! Pastdagi PDF’ni ko‘rib chiqing.').catch(() => {});
  if (r) await showCard(chat, r);
}
async function handleText(u: User, text: string) {
  const chat = u.out ?? u.chat_id;
  let it;
  try { it = await understand(text, u.full_name); }
  catch (e) {
    console.error('intent', String(e));
    return send(chat, '🤖 AI hozir javob bermayapti. Chop etish uchun faylni (PDF, Word, rasm) yuboring — oddiy rejimda ishlayman.');
  }
  if (it.action === 'status') return statusMsg(chat, u.chat_id);
  if (it.action === 'chat') return send(chat, esc(it.reply || 'Fayl yuboring yoki nima tayyorlash kerakligini yozing.'));
  if (it.action === 'print_text') {
    const body = it.print_body || text;
    const pdf = await textPdf(it.print_title, body);
    const fid = await uploadPdf(chat, pdf, fileSafe(it.print_title || 'matn'), '📄 Chop etish uchun tayyorlandi');
    if (!fid) return send(chat, '⚠️ PDF yuborilmadi.');
    const { data: r } = await admin.from('crm_print_requests').insert({
      chat_id: chat, user_id: u.chat_id, teacher: u.full_name, kind: 'document', file_id: fid, file_name: fileSafe(it.print_title || 'matn'), source: 'text', note: body.slice(0, 500),
      title: it.print_title || 'Matn', pages: await pageCount(pdf, 'pdf'), copies: it.copies > 0 && it.copies <= 500 ? it.copies : null, duplex: tri(it.duplex, false), color: tri(it.color, false),
    }).select('*').single();
    return r && showCard(chat, r);
  }
  // make_material
  const w = await send(chat, `⏳ ${esc(it.reply || 'Tayyorlayapman…')}\n<i>Odatda 20–60 soniya oladi.</i>`);
  return makeMaterial(u, it.material_request || text, it, w?.result?.message_id);
}
async function statusMsg(chat: number, userId?: number) {
  let qy = admin.from('crm_print_requests').select('id,title,file_name,kind,status,copies,created_at').eq('chat_id', chat).neq('status', 'draft');
  if (userId && userId !== chat) qy = qy.eq('user_id', userId);
  const { data } = await qy.order('id', { ascending: false }).limit(5);
  const st: Record<string, string> = { convert: '⏳ aylantirish navbatda', converting: '🔄 aylantirilmoqda', converted: '✅ aylantirildi', sent: '⏳ navbatda', printing: '🖨 chop etilmoqda', done: '✅ tayyor', failed: '⚠️ xato', saved: '📥 saqlangan' };
  const online = await agentOnline();
  await send(chat, `🖨 Printer: ${online ? '🟢 onlayn' : '🔴 oflayn (xodim qo‘lda chop etadi)'}\n\n${(data || []).map((r: any) => `#${r.id} · ${esc(r.title || r.file_name || r.kind)} · ${r.copies || '—'} nusxa · ${st[r.status] || r.status}`).join('\n') || 'Hali so‘rov yo‘q.'}`);
}

// ---------- Printer chati ----------
async function printerCommand(chat: number, text: string) {
  const cmd = text.split(/\s+/)[0].split('@')[0];
  if (cmd === '/stat') {
    const day = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
    const from = new Date(day + 'T00:00:00+05:00').toISOString();
    const { data } = await admin.from('crm_print_requests').select('status,pages,copies,duplex').gte('created_at', from);
    const rs = (data || []) as any[];
    const done = rs.filter(r => r.status === 'done');
    const sh = done.reduce((a, r) => a + (sheets(r) || 0), 0);
    const { count: active } = await admin.from('crm_print_users').select('chat_id', { count: 'exact', head: true }).eq('status', 'active');
    return send(chat, `📊 <b>Bugun</b>\n✅ Chop etildi: ${done.length} ta (${sh} varaq)\n⏳ Navbatda: ${rs.filter(r => r.status === 'sent' || r.status === 'printing').length}\n⚠️ Xato: ${rs.filter(r => r.status === 'failed').length}\n👩‍🏫 Faol foydalanuvchilar: ${active ?? 0}\n🖨 Agent: ${await agentOnline() ? '🟢 onlayn' : '🔴 oflayn'}${await agentOnline() && await stateLine() ? `\n${await stateLine()}` : ''}`);
  }
  if (cmd === '/users') {
    const { data } = await admin.from('crm_print_users').select('chat_id,full_name,username,status').in('status', ['pending', 'active']).order('created_at');
    const pend = ((data || []) as any[]).filter(x => x.status === 'pending'), act = ((data || []) as any[]).filter(x => x.status === 'active');
    return send(chat, `👩‍🏫 <b>Foydalanuvchilar</b>\nFaol: ${act.length}${act.length ? '\n' + act.map(x => `• ${esc(x.full_name)}`).join('\n') : ''}\n\n⏳ Tasdiq kutmoqda: ${pend.length}`, {
      reply_markup: { inline_keyboard: [...pend.slice(0, 15).map(x => [ib(`✅ ${x.full_name.slice(0, 24)}`, `ua:${x.chat_id}`), ib('⛔', `ub:${x.chat_id}`)]), ...act.slice(0, 15).map(x => [ib(`🚫 ${x.full_name.slice(0, 28)} — o‘chirish`, `ub:${x.chat_id}`)])] }
    });
  }
  if (cmd === '/agent') {
    let key = await getSecret('printer_agent_key');
    if (!key) { key = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().slice(0, 10); await admin.from('crm_secrets').upsert({ key: 'printer_agent_key', value: key }); }
    const files: Record<string, Uint8Array> = {};
    for (const f of ['RegistanPrint.ps1', 'install.bat', 'README.md']) {
      const r = await fetch(AGENT_SRC + f);
      if (!r.ok) return send(chat, `⚠️ Agent fayli yuklanmadi: ${f}`);
      files['RegistanPrint/' + f] = new Uint8Array(await r.arrayBuffer());
    }
    files['RegistanPrint/config.json'] = strToU8(JSON.stringify({ url: `${SUPABASE_URL}/functions/v1/print-bot`, key, printer: '' }, null, 2));
    const form = new FormData();
    form.append('chat_id', String(chat));
    form.append('document', new Blob([new Uint8Array(zipSync(files))], { type: 'application/zip' }), 'RegistanPrint.zip');
    form.append('caption', '🖨 <b>Windows agent</b>\n1) Zip’ni printer ulangan kompyuterda oching\n2) <b>install.bat</b> ni ikki marta bosing\n3) Bot “🟢 onlayn” deb ko‘rsatadi (/stat)\n\n⚠️ Ichida maxfiy kalit bor — bu faylni boshqalarga yubormang.');
    form.append('parse_mode', 'HTML');
    await tg(T, 'sendDocument', form);
    return;
  }
  return send(chat, '🖨 <b>Printer chati</b>\n/stat — bugungi statistika\n/users — foydalanuvchilar va tasdiq\n/agent — Windows agentni yuklab olish');
}
async function notifyApprove(u: { chat_id: number; full_name: string; username?: string | null }) {
  const pc = await printerChat();
  const to = [...new Set([pc, ...await adminIds()].filter(Boolean))];
  let ok = false;
  for (const id of to) {
    const r = await send(id, `👩‍🏫 <b>Yangi foydalanuvchi</b>\n${esc(u.full_name)}${u.username ? ` · @${esc(u.username)}` : ''}\nChop etishga ruxsat berilsinmi?`, { reply_markup: { inline_keyboard: [[ib('✅ Ruxsat', `ua:${u.chat_id}`), ib('⛔ Rad', `ub:${u.chat_id}`)]] } });
    if (r?.ok) ok = true;
  }
  return ok;
}

// ---------- Xabarlar ----------
const GREET = '👋 Assalomu alaykum, hurmatli ustoz! Men Registon o‘quv markazining printer yordamchisiman. Sizga qanday yordam bera olaman?';
const isGreeting = (t: string) => t.length <= 40 && /^(as+alom?u?\s*-?\s*alaykum|as+alom|salom|assalom|ассалом|салом|hello|hi|привет)/i.test(t.trim());
const HELP = '🖨 <b>Nima qila olaman</b>\n• 📎 Fayl yuboring (PDF, Word, Excel, rasm) — tekshirib, chop etaman. Izohga “25 ta, ikki tomonlama” deb yozsangiz bo‘ladi.\n• ✍️ Yozing: <i>“5-sinfga kasrlardan 20 ta test, 2 variant”</i> — varaqni o‘zim tayyorlab, PDF qilib beraman.\n• 📄 Matn yozib “shuni chiqarib ber” desangiz — chop etaman.\n• “So‘rovlarim” — holatini aytaman.';
async function handleMessage(m: any) {
  const chat = m.chat.id as number;
  const text = String(m.text || '').trim();
  const group = m.chat.type !== 'private';
  if (group && !text.startsWith('/') && !(await teacherGroups()).includes(String(chat))) return;
  if (text.startsWith('/printer')) {
    const pin = await getSecret('printer_pin');
    if (!pin || text.split(/\s+/)[1] !== pin) return send(chat, '❌ PIN noto‘g‘ri.');
    await admin.from('crm_secrets').upsert({ key: 'printer_chat_id', value: String(chat) });
    return send(chat, '✅ Bu chat printer sifatida ulandi. Chop etish so‘rovlari va yangi foydalanuvchilar tasdig‘i shu yerga keladi.\n\n/agent — Windows agentni yuklab olish\n/stat · /users');
  }
  if (String(chat) === await printerChat() && text.startsWith('/')) return printerCommand(chat, text);
  if (group) {
    if (text.startsWith('/') && await groupCommand(m, text)) return;
    if ((await teacherGroups()).includes(String(chat))) return handleGroup(m);
    return;
  }
  const adm = await isAdmin(chat);
  if (adm && /^\/(stat|users|agent)(@\w+)?(\s|$)/.test(text)) return printerCommand(chat, text);
  let u = await getUser(chat);
  // Admin doim faol foydalanuvchi
  if (adm && u?.status !== 'active') {
    const name = u?.full_name || [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' ') || 'Admin';
    const { data } = await admin.from('crm_print_users').upsert({ chat_id: chat, full_name: name, username: m.from?.username || u?.username || null, status: 'active', approved_by: 'admin', updated_at: new Date().toISOString() }).select('*').single();
    u = data as User;
  }
  if (!u) {
    if (text && !text.startsWith('/') && text.length >= 3 && !m.contact) {
      const nu = { chat_id: chat, full_name: text.replace(/\s+/g, ' ').slice(0, 60), username: m.from?.username || null, status: 'pending' };
      await admin.from('crm_print_users').upsert(nu);
      const ok = await notifyApprove(nu);
      return send(chat, `Rahmat, <b>${esc(nu.full_name)}</b>! ${ok ? 'So‘rovingiz administratorga yuborildi — tasdiqlangach xabar beraman.' : 'Administrator hali ulanmagan, unga ayting.'}`);
    }
    return send(chat, GREET + '\n\nRo‘yxatdan o‘tish uchun <b>ism-familiyangizni</b> yozing (masalan: <i>Dilfuza Karimova</i>). Administrator tasdiqlagach, chop eta olasiz.');
  }
  if (u.status === 'blocked') return send(chat, '⛔ Sizga chop etishga ruxsat berilmagan. Administratorga murojaat qiling.');
  if (u.status === 'pending') return send(chat, '⏳ So‘rovingiz administrator tasdig‘ini kutmoqda.');
  if (text === '/start' || text === '/help' || text === '/yordam') { await setStep(chat, null); return send(chat, `${GREET}\n\n${HELP}${adm ? ADMIN_HELP : ''}`); }
  if (text === '/status' || /^so.?rovlarim$/i.test(text)) return statusMsg(chat);
  if (m.voice || m.audio || m.video_note) return send(chat, '🎤 Ovozli xabarni hozircha tushunmayman — iltimos, matn bilan yozing.');
  if (await handleStep(u, text)) return;
  if (u.step) await setStep(chat, null);
  if (m.photo?.length || m.document) return handleFile(u, m);
  if (!text || text.startsWith('/')) return send(chat, HELP);
  if (isGreeting(text)) return send(chat, `${GREET}\n\n${HELP}`);
  return handleText(u, text);
}

// Kutilayotgan javob: nusxa soni yoki qayta yozish izohi. true — xabar shu yerda ishlandi.
async function handleStep(u: User, text: string): Promise<boolean> {
  const chat = u.out ?? u.chat_id;
  if (u.step === 'copies' && /^\d{1,3}$/.test(text) && +text > 0) {
    await setStep(u.chat_id, null);
    const { data: r } = await admin.from('crm_print_requests').update({ copies: +text }).eq('id', u.step_data?.id).eq('chat_id', chat).eq('status', 'draft').select('*').maybeSingle();
    if (r) await showCard(chat, r); else await send(chat, 'So‘rov topilmadi.');
    return true;
  }
  if (u.step === 'redo' && text && !text.startsWith('/')) {
    await setStep(u.chat_id, null);
    const r = await getReq(Number(u.step_data?.id));
    if (!r || r.chat_id !== chat || r.status !== 'draft' || !r.material) { await send(chat, 'So‘rov topilmadi.'); return true; }
    const w = await send(chat, '⏳ Qayta yozyapman…');
    try {
      const mat = await writeMaterial(r.note, text.slice(0, 1000), r.material);
      await deliverMaterial(u, mat, r.note, { copies: r.copies || 0, duplex: r.duplex ? 'yes' : 'no', color: r.color ? 'yes' : 'no' }, w?.result?.message_id, r.id);
    } catch (e) { console.error('redo', String(e)); await send(chat, '⚠️ Qayta yozib bo‘lmadi. Birozdan so‘ng urinib ko‘ring.'); }
    return true;
  }
  return false;
}

// ---------- Ustozlar guruhi ----------
const teacherGroups = async () => ((await getSetting<unknown[]>('printTeacherGroups', [])) || []).map(String);
let BOT: { id: number; username: string } | null = null;
async function me() { if (!BOT) { const r = await tg(T, 'getMe', {}); BOT = { id: r?.result?.id || 0, username: String(r?.result?.username || '') }; } return BOT; }
const GROUP_HELP = '🖨 <b>Chop etish — ustozlar guruhi</b>\n• 📎 Faylni shu guruhga tashlang (izohga “25 ta, ikki tomonlama” deb yozsangiz bo‘ladi) — tekshirib, karta chiqaraman. Tugmalarni faqat fayl egasi bosa oladi.\n• ✍️ Material kerak bo‘lsa, botni belgilab yozing: <i>“@BOT 5-sinfga kasrlardan 20 ta test”</i> yoki bot xabariga javob (reply) qiling.\n• Javoblar kaliti shaxsiy chatga boradi — buning uchun botga bir marta /start bosing.';
async function groupCommand(m: any, text: string) {
  const chat = m.chat.id as number;
  const cmd = text.split(/\s+/)[0].split('@')[0];
  if (cmd !== '/ustozlar') return false;
  if (!await isAdmin(m.from?.id)) { await send(chat, '⛔ Bu buyruq faqat print-bot adminlari uchun.'); return true; }
  const off = /\b(off|o‘chir|o'chir|ochir)\b/i.test(text);
  const list = new Set(await teacherGroups());
  off ? list.delete(String(chat)) : list.add(String(chat));
  await admin.from('crm_settings').upsert({ key: 'printTeacherGroups', value: [...list] });
  if (off) { await send(chat, '🔕 Bu guruh ustozlar guruhi ro‘yxatidan olindi.'); return true; }
  const b = await me();
  const cm = await tg(T, 'getChatMember', { chat_id: chat, user_id: b.id });
  const isAdm = ['administrator', 'creator'].includes(cm?.result?.status);
  await send(chat, `✅ Bu guruh <b>ustozlar guruhi</b> sifatida ulandi. Guruh a’zolari fayl tashlab chop ettira oladi.\n\n${GROUP_HELP.replace('@BOT', '@' + b.username)}${isAdm ? '' : '\n\n⚠️ Botni guruhda <b>admin</b> qiling — aks holda Telegram unga guruhdagi fayllarni ko‘rsatmaydi.'}`);
  return true;
}
async function handleGroup(m: any) {
  const chat = m.chat.id as number;
  const from = m.from;
  if (!from || from.is_bot) return;
  const raw = String(m.text || m.caption || '').trim();
  const isFile = !!(m.photo?.length || m.document);
  const b = await me();
  const mention = b.username && raw.toLowerCase().includes('@' + b.username.toLowerCase());
  const replyToBot = m.reply_to_message?.from?.id === b.id;
  let u = await getUser(from.id);
  const name = [from.first_name, from.last_name].filter(Boolean).join(' ').slice(0, 60) || 'Ustoz';
  if (u?.status === 'blocked') { if (isFile || mention || replyToBot) await send(chat, `⛔ ${esc(u.full_name)}, sizga chop etishga ruxsat berilmagan.`, { reply_to_message_id: m.message_id, allow_sending_without_reply: true }); return; }
  // Ustozlar guruhi a'zolari — avtomatik ruxsat (guruhga kimni qo'shishni admin boshqaradi)
  if (!u || u.status !== 'active') {
    if (!isFile && !mention && !replyToBot && !u?.step) return;
    const { data } = await admin.from('crm_print_users').upsert({ chat_id: from.id, full_name: u?.full_name || name, username: from.username || null, status: 'active', approved_by: 'guruh', updated_at: new Date().toISOString() }).select('*').single();
    u = data as User;
  }
  const gu: User = { ...u!, out: chat, reply: m.message_id };
  const text = String(m.text || '').trim();
  if (!isFile && text && u!.step && await handleStep(gu, text)) return;
  if (isFile) { if (u!.step) await setStep(from.id, null); return handleFile(gu, m); }
  if (!mention && !replyToBot) return;
  const q = text.replace(new RegExp('@' + b.username, 'ig'), '').trim();
  if (!q || isGreeting(q) || /^\/(start|help|yordam)/.test(q)) return send(chat, `${GREET}\n\n${GROUP_HELP.replace('@BOT', '@' + b.username)}`, { reply_to_message_id: m.message_id, allow_sending_without_reply: true });
  if (/^so.?rovlarim$/i.test(q) || q.startsWith('/status')) return statusMsg(chat, from.id);
  return handleText(gu, q);
}

async function handleCallback(q: any) {
  const data = String(q.data || '');
  const chat = q.message?.chat?.id as number;
  const mid = q.message?.message_id as number;
  const done = (text = '') => tg(T, 'answerCallbackQuery', { callback_query_id: q.id, text });
  const [act, a, b] = data.split(':');
  // Admin: foydalanuvchini tasdiqlash
  if (act === 'ua' || act === 'ub') {
    if (!await isStaff(chat)) return done('Ruxsat yo‘q');
    const target = Number(a);
    const status = act === 'ua' ? 'active' : 'blocked';
    const { data: u } = await admin.from('crm_print_users').update({ status, approved_by: q.from?.first_name || 'admin', updated_at: new Date().toISOString() }).eq('chat_id', target).select('*').maybeSingle();
    if (!u) return done('Topilmadi');
    await done(status === 'active' ? 'Ruxsat berildi' : 'Rad etildi');
    await edit(chat, mid, `${status === 'active' ? '✅' : '⛔'} ${esc(u.full_name)} — ${status === 'active' ? 'ruxsat berildi' : 'rad etildi'} (${esc(q.from?.first_name || '')})`);
    await send(target, status === 'active' ? `✅ Ruxsat berildi! Endi chop eta olasiz.\n\n${HELP}` : '⛔ Administrator chop etishga ruxsat bermadi.');
    return;
  }
  const id = Number(a);
  const r = id ? await getReq(id) : null;
  if (!r) return done('Topilmadi');
  // Printer xodimi: qo'lda "Tayyor"
  if (act === 'd') {
    if (!await isStaff(chat) || !['sent', 'printing', 'failed'].includes(r.status)) return done();
    await admin.from('crm_print_requests').update({ status: 'done', done_at: new Date().toISOString() }).eq('id', id);
    await tg(T, 'editMessageReplyMarkup', { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: [[ib('✅ Tayyor (xabar berildi)', 'n')]] } });
    await send(r.chat_id, `${who(r)}✅ #${id} chop etildi (${r.copies} nusxa). Printerdan olib ketishingiz mumkin — varaq burchagida #${id}.`);
    await notifyGroups(r);
    return done('Ustozga xabar berildi');
  }
  if (chat !== r.chat_id) return done();
  // Guruhda — faqat so'rov egasi (yoki admin)
  if (r.user_id && Number(r.user_id) !== q.from?.id && !await isAdmin(q.from?.id)) return done('Bu boshqa ustozning so‘rovi');
  const uid = Number(r.user_id) || chat;
  if (act === 'v') { await done('Tayyorlanmoqda…'); return startConvert(r); }
  if (r.status !== 'draft') { await done('Bu so‘rov allaqachon yuborilgan'); return; }
  await done();
  if (act === 'c') {
    const n = Number(b);
    if (!n) { await admin.from('crm_print_users').update({ step: 'copies', step_data: { id } }).eq('chat_id', uid); return send(chat, `${who(r)}nusxa sonini raqam bilan yozing (masalan: 12).`); }
    const { data: r2 } = await admin.from('crm_print_requests').update({ copies: n }).eq('id', id).select('*').single();
    return showCard(chat, r2, mid);
  }
  if (act === 'n') { const { data: r2 } = await admin.from('crm_print_requests').update({ copies: null }).eq('id', id).select('*').single(); return showCard(chat, r2, mid); }
  if (act === 'u' || act === 'k') {
    const patch = act === 'u' ? { duplex: !r.duplex } : { color: !r.color };
    const { data: r2 } = await admin.from('crm_print_requests').update(patch).eq('id', id).select('*').single();
    return showCard(chat, r2, mid);
  }
  if (act === 'p') return finalize(chat, r, mid);
  if (act === 'x') { await admin.from('crm_print_requests').delete().eq('id', id).eq('status', 'draft'); return edit(chat, mid, `❌ #${id} bekor qilindi.`); }
  if (act === 's') { await admin.from('crm_print_requests').update({ status: 'saved' }).eq('id', id); return edit(chat, mid, `📥 #${id} saqlab qo‘yildi. PDF yuqorida — kerak bo‘lsa qayta yuborib chop etishingiz mumkin.`); }
  if (act === 'r') { await admin.from('crm_print_users').update({ step: 'redo', step_data: { id } }).eq('chat_id', uid); return send(chat, `${who(r)}🔄 ` + 'Nimani o‘zgartiray? Masalan: <i>“osonroq qil”, “savollarni 30 ta qil”, “javob variantlarini olib tashla”</i>'); }
}

// ---------- Windows agent API ----------
async function agentApi(b: any) {
  if (b.action === 'heartbeat' || b.action === 'next') await admin.from('crm_secrets').upsert({ key: 'printer_agent_seen', value: String(Date.now()) });
  if (b.action === 'heartbeat') return Response.json({ ok: true });
  if (b.action === 'state') {
    const state = PSTATE[String(b.state)] ? String(b.state) : 'error';
    const prev = await printerState();
    await admin.from('crm_secrets').upsert({ key: 'printer_state', value: JSON.stringify({ state, printer: String(b.printer || '').slice(0, 80), at: Date.now() }) });
    // Faqat holat o'zgarganda xabar (ok ↔ muammo); birinchi "ok" — jim
    if (prev.state !== state && !(state === 'ok' && (!prev.state || WARN_ONLY.includes(prev.state)))) {
      const txt = state === 'ok' ? '✅ <b>Printer yana ishlayapti.</b>' : `🖨 <b>${PSTATE[state]}</b>${b.printer ? ` · ${esc(String(b.printer).slice(0, 60))}` : ''}\nPrinterni tekshiring.`;
      for (const id of await staffTargets()) await send(id, txt).catch(() => {});
    }
    return Response.json({ ok: true });
  }
  if (b.action === 'stuck') {
    const r = await getReq(Number(b.id));
    if (!r || r.status !== 'printing' || String(r.error || '').startsWith('stuck')) return Response.json({ ok: false });
    await admin.from('crm_print_requests').update({ error: 'stuck:' + String(b.state || '') }).eq('id', r.id);
    await send(r.chat_id, `${who(r)}⏳ #${r.id} printerda kutib turibdi: ${PSTATE[String(b.state)] || 'printerda muammo'}. Xodim hal qilgach, o‘zi chiqadi.`);
    return Response.json({ ok: true });
  }
  if (b.action === 'next') {
    // v2 agent aylantirishni ham biladi; eski agentga faqat chop etish
    const { data: jobs } = await admin.from('crm_print_requests').select('*').in('status', Number(b.v) >= 2 ? ['sent', 'convert'] : ['sent']).order('id').limit(1);
    const j = (jobs || [])[0] as any;
    if (!j) return Response.json({ job: null });
    const conv = j.status === 'convert';
    const { data: lock } = await admin.from('crm_print_requests').update({ status: conv ? 'converting' : 'printing' }).eq('id', j.id).eq('status', j.status).select('id');
    if (!lock?.length) return Response.json({ job: null });
    if (conv) { const e = reqExt(j) || 'bin'; return Response.json({ job: { id: j.id, mode: 'convert', to: j.convert_to, name: j.file_name || `fayl_${j.id}.${e}`, ext: e } }); }
    let ext = j.kind === 'photo' ? 'jpg' : String(j.file_name || '').toLowerCase().split('.').pop() || 'pdf';
    // v2: rasm → raqamli PDF bo'lib beriladi (file amalida)
    if (Number(b.v) >= 2 && IMG.includes(ext)) { j.file_name = baseName(j) + '.pdf'; ext = 'pdf'; }
    return Response.json({ job: { id: j.id, mode: 'print', kind: j.kind, name: j.file_name || `print_${j.id}.${ext}`, ext, copies: j.copies || 1, duplex: !!j.duplex, color: !!j.color, pages: j.pages, teacher: j.teacher, title: j.title } });
  }
  if (b.action === 'file') {
    const { data: j } = await admin.from('crm_print_requests').select('file_id').eq('id', b.id).maybeSingle();
    if (!j?.file_id) return new Response('no file', { status: 404 });
    const f = await tg(T, 'getFile', { file_id: j.file_id });
    const path = f?.result?.file_path;
    if (!path) return new Response('no file', { status: 404 });
    const r = await fetch(`https://api.telegram.org/file/bot${T}/${path}`);
    // v2 agent, chop etish: PDF va rasmga raqam (#id) qo'yiladi
    const rq = Number(b.v) >= 2 ? await getReq(Number(b.id)) : null;
    const e = rq ? reqExt(rq) : '';
    if (rq?.status === 'printing' && r.ok && (e === 'pdf' || IMG.includes(e))) {
      const raw = new Uint8Array(await r.arrayBuffer());
      try {
        const pdf = IMG.includes(e) ? await imagePdf(raw) : raw;
        return new Response(bin(await stampPdf(pdf, `#${rq.id}`)), { headers: { 'Content-Type': 'application/pdf', 'x-file-path': path } });
      } catch (err) {
        console.error('stamp', String(err));
        if (IMG.includes(e)) { try { return new Response(bin(await imagePdf(raw)), { headers: { 'Content-Type': 'application/pdf' } }); } catch { /* xom fayl */ } }
        return new Response(bin(raw), { headers: { 'Content-Type': 'application/octet-stream', 'x-file-path': path } });
      }
    }
    return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'x-file-path': path } });
  }
  if (b.action === 'done' || b.action === 'fail') {
    const r = await getReq(Number(b.id));
    if (r?.status === 'converting' && b.action === 'fail') {
      const err = String(b.error || '').slice(0, 300);
      await admin.from('crm_print_requests').update({ status: 'failed', error: err }).eq('id', r.id);
      await send(r.chat_id, `${who(r)}⚠️ Faylni ${r.convert_to === 'pdf' ? 'PDF' : 'Word'} qilib bo‘lmadi: <code>${esc(err || 'noma’lum xato')}</code>`);
      return Response.json({ ok: true });
    }
    if (!r || r.status !== 'printing') return Response.json({ ok: false });
    const ok = b.action === 'done';
    const err = String(b.error || '').slice(0, 300);
    await admin.from('crm_print_requests').update({ status: ok ? 'done' : 'failed', done_at: ok ? new Date().toISOString() : null, error: ok ? null : err }).eq('id', r.id);
    if (ok) { await send(r.chat_id, `${who(r)}✅ #${r.id} chop etildi (${r.copies} nusxa). Printerdan olib ketishingiz mumkin — varaq burchagida #${r.id}.`); await notifyGroups(r); }
    else {
      await send(r.chat_id, `${who(r)}⚠️ #${r.id} avtomatik chop etilmadi. Printer xodimiga xabar berildi.`);
      for (const pc of await staffTargets()) await send(pc, `⚠️ <b>#${r.id}</b> agent chop eta olmadi: <code>${esc(err || 'noma’lum xato')}</code>\nYuqoridagi fayldan qo‘lda chop eting va “✅ Tayyor” ni bosing.`, { reply_markup: { inline_keyboard: [[ib('✅ Tayyor', `d:${r.id}`)]] } });
    }
    return Response.json({ ok: true });
  }
  return Response.json({ ok: false });
}

// Agent aylantirgan faylni qaytaradi (xom baytlar) → ustozga yuboriladi
async function agentResult(url: URL, req: Request) {
  const r = await getReq(Number(url.searchParams.get('id')));
  const ext = String(url.searchParams.get('ext') || '').toLowerCase();
  if (!r || r.status !== 'converting' || !['pdf', 'docx'].includes(ext)) return Response.json({ ok: false });
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > 49 * 1024 * 1024) return Response.json({ ok: false, error: 'size' });
  const form = new FormData();
  form.append('chat_id', String(r.chat_id));
  form.append('document', new Blob([bytes], { type: ext === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), `${baseName(r)}.${ext}`);
  form.append('caption', `${who(r)}${ext === 'pdf' ? '📄 PDF' : '📝 Word'} tayyor`);
  form.append('parse_mode', 'HTML');
  const s = await tg(T, 'sendDocument', form);
  await admin.from('crm_print_requests').update({ status: s?.ok ? 'converted' : 'failed', done_at: new Date().toISOString(), error: s?.ok ? null : 'telegram' }).eq('id', r.id);
  return Response.json({ ok: !!s?.ok });
}

Deno.serve(async req => {
  T = await getSecret('printer_bot_token');
  if (!T) return new Response('no token', { status: 503 });
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const pin = await getSecret('printer_pin');
    if (!pin || url.searchParams.get('setup') !== pin) return new Response('forbidden', { status: 403 });
    const r = await tg(T, 'setWebhook', { url: `${SUPABASE_URL}/functions/v1/print-bot`, secret_token: await webhookSecret(T), allowed_updates: ['message', 'callback_query'] });
    return new Response(JSON.stringify(r));
  }
  const ak = req.headers.get('x-agent-key');
  if (ak) {
    const key = await getSecret('printer_agent_key');
    if (!key || ak !== key) return new Response('forbidden', { status: 403 });
    if (url.searchParams.get('action') === 'result') return agentResult(url, req);
    if (url.searchParams.get('action') === 'stamp') {
      // Agent Office faylni PDF qilgach, raqam qo'yish uchun yuboradi
      const raw = new Uint8Array(await req.arrayBuffer());
      const rq = await getReq(Number(url.searchParams.get('id')));
      if (!rq) return new Response(bin(raw));
      try { return new Response(bin(await stampPdf(raw, `#${rq.id}`)), { headers: { 'Content-Type': 'application/pdf' } }); }
      catch (err) { console.error('stamp', String(err)); return new Response(bin(raw)); }
    }
    return agentApi(await req.json().catch(() => ({})));
  }
  if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== await webhookSecret(T)) return new Response('forbidden', { status: 403 });
  const u = await req.json().catch(() => ({}));
  // Uzoq AI ishlari Telegram'ni kutdirmasligi uchun fon rejimida
  const work = (async () => {
    try {
      if (u.message) await handleMessage(u.message);
      else if (u.callback_query) await handleCallback(u.callback_query);
    } catch (e) { console.error('print-bot', e); }
  })();
  const er = (globalThis as any).EdgeRuntime;
  if (er?.waitUntil) { er.waitUntil(work); return new Response('ok'); }
  await work;
  return new Response('ok');
});
