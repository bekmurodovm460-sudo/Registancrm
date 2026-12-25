// =========================================================
// Do'kon.uz Telegram boti (webhook)
//  • /start KOD — do'konni ulash (kod ilovada: Hisobot → Telegram bot)
//  • 📊 hisobot, 🛒 sotish, 📦 qidirish, ➕ kirim, 💸 xarajat, 📒 qarzdorlar, 💵 to'lov, ⚠️ tugayotgan
//  • Ilova yagona yozuvchi: bot o'zgarishlarni dokon_events ga qo'shadi, ilova qo'llaydi (qarang: migrations/060).
//  • Kunlik hisobot: pg_cron → dokon_run_daily() → POST ?job=daily (kalit bazada: dokon_cfg.cron_key)
//  • Webhook'ni ulash: brauzerda ...?setup=1 ni oching (idempotent, faqat o'z manzilini o'rnatadi)
// Maxfiy kalit: DOKON_BOT_TOKEN (supabase secrets set DOKON_BOT_TOKEN=...) — kodga yozilmaydi.
// =========================================================
import { admin, json, SUPABASE_URL, sha256Hex, tg } from './common.ts';
import './dokon-core.js';

// deno-lint-ignore no-explicit-any
const K = (globalThis as any).DokonCore;
const TOKEN = Deno.env.get('DOKON_BOT_TOKEN') || '';
// deno-lint-ignore no-explicit-any
type A = any;

const esc = (s: unknown) => String(s ?? '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]!));
const B = {
  today: '📊 Bugun', week: '📅 7 kun', sell: '🛒 Sotish', find: '📦 Qidirish', kirim: '➕ Kirim', exp: '💸 Xarajat',
  debt: '📒 Qarzdorlar', low: '⚠️ Tugayotgan', app: '📲 Ilova va sayt', off: '🔌 Uzish', cancel: '❌ Bekor qilish'
};
const MENU = { keyboard: [[B.today, B.week], [B.sell, B.find], [B.kirim, B.exp], [B.debt, B.low], [B.app, B.off]], resize_keyboard: true };
const CANCEL = { keyboard: [[B.cancel]], resize_keyboard: true };

const SITE = 'https://bekmurodovm460-sudo.github.io/Registancrm/dokon/';
const APK = 'https://github.com/bekmurodovm460-sudo/Registancrm/releases/latest';
const APP_TEXT = `📲 <b>Do‘kon.uz ilovasi va sayti</b>\n\n🌐 Sayt (brauzerda): ${SITE}\n📱 Android ilova (APK): ${APK}\n\n<b>Botni do‘konga ulash:</b>\n1. Ilova yoki saytni oching\n2. <b>Hisobot → 🤖 Telegram bot</b> bo‘limiga kiring\n3. «Ulash» ni bosing — 6 belgili kod chiqadi\n4. Shu botga yozing: <code>/start KOD</code>\n\nTayyor! Endi savdo, ombor va qarzlar shu yerda ham ko‘rinadi.`;
const send = (chat: number, text: string, markup?: A) =>
  tg(TOKEN, 'sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...(markup ? { reply_markup: markup } : {}) });
const inline = (rows: [string, string][][]) => ({ inline_keyboard: rows.map(r => r.map(([text, cb]) => ({ text, callback_data: cb }))) });

// ---------- ma'lumot ----------
async function chatRow(chat: number) {
  const { data } = await admin.from('dokon_chats').select('*').eq('chat_id', chat).maybeSingle();
  return data as A;
}
async function shopState(shopId: string) {
  const [{ data: shop }, { data: evs }] = await Promise.all([
    admin.from('dokon_shops').select('id,name,state,chats').eq('id', shopId).single(),
    admin.from('dokon_events').select('id,kind,payload,by_name,created_at').eq('shop_id', shopId).eq('applied', false).order('created_at')
  ]);
  const events = (evs || []).map((e: A) => ({ id: e.id, kind: e.kind, payload: e.payload, by: e.by_name, created_at: e.created_at }));
  return { shop: shop as A, S: K.effective((shop as A)?.state || {}, events) };
}
const setStep = (chat: number, step: string, data: A = {}) =>
  admin.from('dokon_chats').update({ step, data, updated_at: new Date().toISOString() }).eq('chat_id', chat);

async function addEvent(shopId: string, kind: string, payload: A, by: string, S: A) {
  const test = K.applyEvent(K.clone(S), { kind, payload, by });
  if (!test.ok) return test;
  const { data, error } = await admin.from('dokon_events').insert({ shop_id: shopId, kind, payload, by_name: by }).select('id').single();
  if (error) return { ok: false, error: 'Saqlab bo‘lmadi' };
  return { ok: true, id: (data as A).id, sale: test.sale };
}

// ---------- matnlar ----------
const unit = (p: A) => (p.u && p.u !== 'dona' ? ' ' + p.u : '');
const pLine = (p: A) => `${p.e || '•'} <b>${esc(p.n)}</b>${p.x ? ' — ' + esc(p.x) : ''}\n   ${K.fm(p.p)}${unit(p) ? '/' + p.u : ''} · qoldiq: <b>${K.qn(p.q)}${unit(p)}</b>${p.b ? ' · ' + esc(p.b) : ''}`;
function report(S: A, days: number, title: string) {
  const r = K.summary(S, days);
  const debt = S.customers.reduce((a: number, c: A) => a + c.d, 0);
  return `<b>${title}</b>\n\n💵 Savdo: <b>${K.fm(r.rev)}</b> (${r.count} ta chek)\n📈 Foyda: <b>${K.fm(r.profit)}</b>\n` +
    `   Naqd ${K.fm(r.by.naqd || 0)} · Karta ${K.fm(r.by.karta || 0)} · Qarz ${K.fm(r.by.nasiya || 0)}\n` +
    `💳 Qarz to‘lovlari: ${K.fm(r.debtPaid)}\n💸 Xarajat: ${K.fm(r.exp)}\n📒 Jami qarz: <b>${K.fm(debt)}</b>` +
    (r.top.length ? '\n\n🏆 Ko‘p sotilgan:\n' + r.top.map((t: A) => `• ${esc(t[0])} — ${K.qn(t[1])}`).join('\n') : '');
}
function cartText(S: A, cart: A[]) {
  let sum = 0;
  const lines = cart.map(i => { const p = S.products.find((x: A) => x.id === i.id); if (!p) return ''; sum += p.p * i.q; return `• ${esc(p.n)} × ${K.qn(i.q)}${unit(p)} = ${K.fm(p.p * i.q)}`; });
  return `🧾 <b>Chek</b>\n${lines.join('\n')}\n\n<b>Jami: ${K.fm(sum)}</b>`;
}

// ---------- amallar ----------
async function showResults(chat: number, S: A, text: string, prefix: string, empty = 'Topilmadi. Boshqa nom yoki shtrixkod yozing.') {
  const r = K.findProducts(S, text, 8);
  if (!r.length) return send(chat, empty);
  return send(chat, 'Tanlang:', inline(r.map((p: A) => [[`${p.e || ''} ${p.n} · ${K.qn(p.q)}${unit(p)}`, `${prefix}:${p.id}`]])));
}

async function onText(chat: number, text: string, from: A, row: A) {
  const by = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Telegram';
  // 1) bekor qilish / menyu
  if (text === B.cancel) { await setStep(chat, ''); return send(chat, 'Bekor qilindi.', MENU); }
  const { shop, S } = await shopState(row.shop_id);
  const step = row.step as string, data = row.data || {};
  const menuMap: Record<string, string> = { [B.today]: 'today', [B.week]: 'week', [B.sell]: 'sell', [B.find]: 'find', [B.kirim]: 'kirim', [B.exp]: 'exp', [B.debt]: 'debt', [B.low]: 'low', [B.app]: 'ilova', [B.off]: 'off' };
  const cmd = menuMap[text] || (text.startsWith('/') ? text.slice(1).split(/[@\s]/)[0] : '');

  switch (cmd) {
    case 'today': case 'bugun': await setStep(chat, ''); return send(chat, report(S, 1, `📊 Bugun — ${esc(shop.name || 'Do‘kon')}`), MENU);
    case 'week': case 'hafta': await setStep(chat, ''); return send(chat, report(S, 7, '📅 So‘nggi 7 kun'), MENU);
    case 'sell': case 'sotish': await setStep(chat, 'sell', { cart: [] }); return send(chat, '🛒 Tovar nomini yoki shtrixkodini yozing:', CANCEL);
    case 'find': case 'qidirish': await setStep(chat, 'find'); return send(chat, '🔍 Tovar nomi, muallif/brend yoki shtrixkodini yozing:', CANCEL);
    case 'kirim': await setStep(chat, 'kirim'); return send(chat, '➕ Qaysi tovarga kirim? Nomini yozing:', CANCEL);
    case 'exp': case 'xarajat': await setStep(chat, 'exp'); return send(chat, '💸 Xarajatni yozing: <i>sabab summa</i>\nMasalan: <code>Ijara 500000</code>', CANCEL);
    case 'debt': case 'qarz': {
      await setStep(chat, '');
      const d = K.debtors(S).slice(0, 15);
      if (!d.length) return send(chat, '✅ Qarzdor yo‘q.', MENU);
      const total = d.reduce((a: number, c: A) => a + c.d, 0);
      await send(chat, `📒 <b>Qarzdorlar</b> (jami ${K.fm(S.customers.reduce((a: number, c: A) => a + c.d, 0))})\n\n` + d.map((c: A) => `• ${esc(c.n)} — <b>${K.fm(c.d)}</b>${c.due ? ` (${c.due})` : ''}${c.t ? '\n   ' + esc(c.t) : ''}`).join('\n') + (total ? '' : ''), MENU);
      return send(chat, '💵 To‘lov qabul qilish uchun mijozni tanlang:', inline(d.slice(0, 10).map((c: A) => [[`${c.n} · ${K.fm(c.d)}`, `dp:${c.id}`]])));
    }
    case 'low': case 'tugayotgan': {
      await setStep(chat, '');
      const l = K.lowStock(S, 5);
      return send(chat, l.length ? '⚠️ <b>Tugayotgan tovarlar</b>\n\n' + l.map((p: A) => `• ${esc(p.n)} — <b>${K.qn(p.q)}${unit(p)}</b>`).join('\n') : '✅ Hammasi yetarli.', MENU);
    }
    case 'ilova': case 'app': case 'yordam': await setStep(chat, ''); return send(chat, APP_TEXT, MENU);
    case 'off': await admin.from('dokon_chats').delete().eq('chat_id', chat); return send(chat, '🔌 Uzildi. Qayta ulash: /start KOD', { remove_keyboard: true });
    case 'start': case 'menu': case 'help': await setStep(chat, ''); return send(chat, `🏪 <b>${esc(shop.name || 'Do‘kon.uz')}</b>\nQuyidagi tugmalardan foydalaning.`, MENU);
  }

  // 2) bosqichlar
  if (step === 'sell' || step === 'find' || step === 'kirim') {
    const prefix = step === 'sell' ? 'sp' : step === 'kirim' ? 'kp' : 'fp';
    return showResults(chat, S, text, prefix);
  }
  if (step === 'qty_sell' || step === 'qty_kirim') {
    const q = parseFloat(text.replace(',', '.'));
    if (!(q > 0)) return send(chat, 'Sonini raqam bilan yozing, masalan: 2 yoki 1,5', CANCEL);
    const p = S.products.find((x: A) => x.id === data.pid); if (!p) { await setStep(chat, ''); return send(chat, 'Tovar topilmadi.', MENU); }
    if (step === 'qty_kirim') {
      const r = await addEvent(row.shop_id, 'kirim', { id: p.id, q }, by, S); await setStep(chat, '');
      return send(chat, r.ok ? `✅ Kirim: ${esc(p.n)} +${K.qn(q)}${unit(p)}\nQoldiq: <b>${K.qn(p.q + q)}${unit(p)}</b>` : '❌ ' + esc(r.error), MENU);
    }
    if (q > p.q + 1e-9) return send(chat, `Omborda faqat ${K.qn(p.q)}${unit(p)} bor. Boshqa son yozing:`, CANCEL);
    const cart = (data.cart || []).filter((i: A) => i.id !== p.id).concat([{ id: p.id, q }]);
    await setStep(chat, 'sell', { cart });
    return send(chat, cartText(S, cart) + '\n\nYana tovar nomini yozing yoki tugating:', inline([[['✅ Tugatish', 'fin'], ['🗑 Tozalash', 'clr']]]));
  }
  if (step === 'exp') {
    const m = /^(.*?)\s*([\d\s]+(?:[.,]\d+)?)$/.exec(text.trim());
    const amount = m ? parseFloat(m[2].replace(/\s/g, '').replace(',', '.')) : 0;
    if (!m || !m[1].trim() || !(amount > 0)) return send(chat, 'Format: <code>Ijara 500000</code>', CANCEL);
    const r = await addEvent(row.shop_id, 'expense', { name: m[1].trim(), amount }, by, S); await setStep(chat, '');
    return send(chat, r.ok ? `✅ Xarajat saqlandi: ${esc(m[1].trim())} — ${K.fm(amount)}` : '❌ ' + esc(r.error), MENU);
  }
  if (step === 'pay_amt') {
    const a = parseFloat(text.replace(/\s/g, '').replace(',', '.'));
    const c = S.customers.find((x: A) => x.id === data.cid);
    if (!c || !(a > 0)) return send(chat, 'Summani raqam bilan yozing.', CANCEL);
    const r = await addEvent(row.shop_id, 'payment', { cid: c.id, amount: a }, by, S); await setStep(chat, '');
    return send(chat, r.ok ? `✅ ${esc(c.n)}: ${K.fm(a)} qabul qilindi.\nQolgan qarz: <b>${K.fm(Math.max(0, c.d - a))}</b>` : '❌ ' + esc(r.error), MENU);
  }
  // 3) hech qanday bosqich yo'q: oddiy matn = qidiruv
  return showResults(chat, S, text, 'fp', 'Topilmadi. Menyudan tanlang yoki tovar nomini yozing.');
}

async function onCallback(cb: A) {
  const chat = cb.message.chat.id, data: string = cb.data || '';
  tg(TOKEN, 'answerCallbackQuery', { callback_query_id: cb.id });
  if (data.startsWith('adel:') || data.startsWith('adno:')) {
    if (!(await isAdmin(chat))) return;
    if (data.startsWith('adno:')) return send(chat, 'Bekor qilindi.');
    const sid = data.slice(5);
    await admin.from('dokon_events').delete().eq('shop_id', sid);
    await admin.from('dokon_chats').delete().eq('shop_id', sid);
    const { error } = await admin.from('dokon_shops').delete().eq('id', sid);
    return send(chat, error ? '❌ O‘chirib bo‘lmadi: ' + esc(error.message) : '🗑 Do‘kon o‘chirildi.');
  }
  const row = await chatRow(chat); if (!row) return;
  const by = [cb.from.first_name, cb.from.last_name].filter(Boolean).join(' ') || 'Telegram';
  const { S } = await shopState(row.shop_id);
  const [kind, id] = [data.split(':')[0], data.split(':').slice(1).join(':')];
  const d = row.data || {};

  if (kind === 'fp') { const p = S.products.find((x: A) => x.id === id); return send(chat, p ? pLine(p) : 'Topilmadi'); }
  if (kind === 'sp' || kind === 'kp') {
    const p = S.products.find((x: A) => x.id === id); if (!p) return send(chat, 'Topilmadi');
    await setStep(chat, kind === 'sp' ? 'qty_sell' : 'qty_kirim', { pid: p.id, cart: d.cart || [] });
    return send(chat, `${pLine(p)}\n\nNecha ${p.u || 'dona'}? Sonini yozing:`, CANCEL);
  }
  if (kind === 'clr') { await setStep(chat, 'sell', { cart: [] }); return send(chat, 'Chek tozalandi. Tovar nomini yozing:', CANCEL); }
  if (kind === 'fin') {
    if (!(d.cart || []).length) return send(chat, 'Chek bo‘sh.');
    return send(chat, cartText(S, d.cart) + '\n\nTo‘lov turi:', inline([[['💵 Naqd', 'pay:naqd'], ['💳 Karta', 'pay:karta'], ['📒 Qarz', 'pay:nasiya']]]));
  }
  if (kind === 'pay') {
    if (id === 'nasiya') {
      if (!S.customers.length) return send(chat, 'Mijozlar yo‘q. Avval ilovada mijoz qo‘shing.');
      return send(chat, 'Mijozni tanlang:', inline(S.customers.slice(0, 20).map((c: A) => [[`${c.n}${c.d ? ' · ' + K.fm(c.d) : ''}`, `sc:${c.id}`]])));
    }
    return finishSale(chat, row, S, by, id, '');
  }
  if (kind === 'sc') return finishSale(chat, row, S, by, 'nasiya', id);
  if (kind === 'dp') {
    const c = S.customers.find((x: A) => x.id === id); if (!c) return send(chat, 'Topilmadi');
    await setStep(chat, 'pay_amt', { cid: c.id });
    return send(chat, `💵 ${esc(c.n)} — qarz ${K.fm(c.d)}\nQancha to‘lov qabul qilindi? Summani yozing:`, CANCEL);
  }
}

async function finishSale(chat: number, row: A, S: A, by: string, pay: string, cid: string) {
  const cart = (row.data || {}).cart || [];
  const r = await addEvent(row.shop_id, 'sale', { items: cart, pay, cid }, by, S);
  if (!r.ok) return send(chat, '❌ ' + esc(r.error), MENU);
  await setStep(chat, '');
  const s = r.sale;
  return send(chat, `✅ <b>Sotildi</b>\n${s.items.map((i: A) => `• ${esc(i.n)} × ${K.qn(i.q)}${i.u && i.u !== 'dona' ? ' ' + i.u : ''} = ${K.fm(i.p * i.q)}`).join('\n')}\n\n<b>Jami: ${K.fm(s.sum)}</b> (${pay === 'nasiya' ? 'qarz' : pay})\n<i>Ilova ochilganda ombor yangilanadi.</i>`, MENU);
}

async function onStart(chat: number, text: string, from: A) {
  const code = (text.split(/\s+/)[1] || '').trim().toUpperCase();
  const row = await chatRow(chat);
  if (!code) {
    if (row) return onText(chat, '/menu', from, row);
    return send(chat, '👋 <b>Do‘kon.uz boti</b>\n\nUlanish uchun ilovada <b>Hisobot → 🤖 Telegram bot</b> bo‘limidan 6 belgili kodni oling va yozing:\n<code>/start KOD</code>\n\nIlova va saytni olish: /ilova');
  }
  const { data: shop } = await admin.from('dokon_shops').select('id,name,chats').eq('code', code).maybeSingle();
  if (!shop) return send(chat, '❌ Kod topilmadi. Ilovadagi kodni tekshiring.');
  const name = [from.first_name, from.last_name].filter(Boolean).join(' ');
  await admin.from('dokon_chats').upsert({ chat_id: chat, shop_id: (shop as A).id, step: '', data: {}, name, updated_at: new Date().toISOString() });
  const chats = Array.from(new Set([...(((shop as A).chats as number[]) || []), chat]));
  await admin.from('dokon_shops').update({ chats }).eq('id', (shop as A).id);
  return send(chat, `✅ Ulandi: <b>${esc((shop as A).name || 'Do‘kon')}</b>\nEndi savdo, ombor va qarzlarni shu yerdan boshqarishingiz mumkin.`, MENU);
}

// ---------- asoschi (admin) ----------
async function isAdmin(chat: number) {
  const { data } = await admin.from('dokon_admins').select('chat_id').eq('chat_id', chat).maybeSingle();
  return !!data;
}
async function adminList(chat: number) {
  const { data: shops } = await admin.from('dokon_shops').select('id,code,name,state,chats,created_at,updated_at').order('created_at');
  const list = (shops || []) as A[];
  let total = 0;
  const lines = list.map((sh, i) => {
    const S = K.norm(K.clone(sh.state || {}));
    const r = K.summary(S, 1);
    total += r.rev;
    const last = sh.updated_at ? new Date(sh.updated_at).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
    return `${i + 1}. <b>${esc(sh.name || 'Do‘kon')}</b> · <code>${esc(sh.code)}</code>\n   bugun ${K.fm(r.rev)} · tovar ${S.products.length} · chat ${(sh.chats || []).length} · oxirgi: ${last}`;
  });
  return send(chat, `👑 <b>Asoschi paneli</b>\nDo‘konlar: <b>${list.length}</b> · bugungi jami savdo: <b>${K.fm(total)}</b>\n\n` + (lines.join('\n') || 'Hali do‘kon yo‘q.') + '\n\nO‘chirish: <code>/ochir KOD</code>');
}
async function adminDelete(chat: number, code: string) {
  const { data: sh } = await admin.from('dokon_shops').select('id,name').eq('code', code.toUpperCase()).maybeSingle();
  if (!sh) return send(chat, '❌ Bunday kod topilmadi.');
  return send(chat, `⚠️ <b>${esc((sh as A).name || 'Do‘kon')}</b> (${esc(code.toUpperCase())}) butunlay o‘chiriladi: hamma ma’lumot va ulangan chatlar. Davom etasizmi?`, inline([[['🗑 Ha, o‘chirish', 'adel:' + (sh as A).id], ['Bekor', 'adno:x']]]));
}

// ---------- kunlik hisobot ----------
async function dailyJob() {
  const { data: shops } = await admin.from('dokon_shops').select('id,name,chats').not('chats', 'eq', '{}');
  let n = 0;
  for (const sh of (shops || []) as A[]) {
    const { S } = await shopState(sh.id);
    const low = K.lowStock(S, 5), od = K.debtors(S).filter((c: A) => c.due && c.due < new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10));
    const text = report(S, 1, `🌙 Kunlik hisobot — ${esc(sh.name || 'Do‘kon')}`) +
      (low.length ? '\n\n⚠️ Tugayotgan: ' + low.slice(0, 8).map((p: A) => `${esc(p.n)} (${K.qn(p.q)})`).join(', ') : '') +
      (od.length ? '\n\n⏰ Muddati o‘tgan qarz: ' + od.slice(0, 8).map((c: A) => `${esc(c.n)} (${K.fm(c.d)})`).join(', ') : '');
    for (const c of sh.chats as number[]) { await send(c, text); n++; }
  }
  return n;
}

Deno.serve(async req => {
  if (!TOKEN) return json({ ok: false, error: 'DOKON_BOT_TOKEN sozlanmagan' }, 500);
  const secret = (await sha256Hex('dokon-bot:' + TOKEN)).slice(0, 48);
  const url = new URL(req.url);

  if (url.searchParams.get('job') === 'daily') {
    const { data: cfg } = await admin.from('dokon_cfg').select('value').eq('key', 'cron_key').maybeSingle();
    if (!cfg || req.headers.get('x-cron-secret') !== (cfg as A).value) return json({ ok: false }, 403);
    return json({ ok: true, sent: await dailyJob() });
  }
  if (url.searchParams.get('setup') === '1') {
    const hook = `${SUPABASE_URL}/functions/v1/dokon-bot`;
    const r = await tg(TOKEN, 'setWebhook', { url: hook, secret_token: secret, allowed_updates: ['message', 'callback_query'] });
    const me = await tg(TOKEN, 'getMe', {});
    return json({ ok: !!r.ok, webhook: hook, bot: me?.result?.username ? '@' + me.result.username : null, error: r.ok ? undefined : r.description });
  }

  if (req.headers.get('x-telegram-bot-api-secret-token') !== secret) return new Response('forbidden', { status: 403 });
  const upd = await req.json().catch(() => null);
  if (!upd) return new Response('ok');
  try {
    if (upd.callback_query) await onCallback(upd.callback_query);
    else if (upd.message?.text) {
      const m = upd.message, chat = m.chat.id as number, text = String(m.text).trim();
      if (m.chat.type !== 'private') return new Response('ok');
      if (/^\/(asoschi|admin|ochir|id)(@\w+)?(\s|$)/i.test(text)) {
        const [c, arg] = text.split(/\s+/);
        if (/^\/id/i.test(c)) await send(chat, 'Chat ID: <code>' + chat + '</code>');
        else if (!(await isAdmin(chat))) await send(chat, 'Bu buyruq faqat asoschi uchun.');
        else if (/^\/ochir/i.test(c)) await (arg ? adminDelete(chat, arg) : send(chat, 'Format: <code>/ochir KOD</code>'));
        else await adminList(chat);
      } else if (/^\/(ilova|app|yordam)(@\w+)?$/i.test(text)) await send(chat, APP_TEXT);
      else if (text.startsWith('/start')) await onStart(chat, text, m.from || {});
      else {
        const row = await chatRow(chat);
        if (!row) await send(chat, 'Avval do‘konni ulang: <code>/start KOD</code>\nIlova va sayt: /ilova');
        else await onText(chat, text, m.from || {}, row);
      }
    }
  } catch (e) { console.error('dokon-bot', e); }
  return new Response('ok');
});
