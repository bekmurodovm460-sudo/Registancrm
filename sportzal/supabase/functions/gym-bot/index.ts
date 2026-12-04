// Sport zal Telegram boti (webhook): ro'yxat, abonement/qarz, davomat, QR, tariflar + to'lov, jadval, murabbiy bilan PT yozilish
import { admin, esc, fmtDT, getSecret, getSetting, money, notifyAdmin, payLink, send, tg, todayTk, addDays, webhookSecret, botToken } from '../_shared/common.ts';

const MENU = { keyboard: [['✅ Keldim', '📋 Abonementim'], ['🎟 QR kodim', '💳 Tariflar'], ['🏋️ Murabbiy', '📅 Jadval'], ['📞 Aloqa']], resize_keyboard: true };
const DAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const normPhone = (p: string) => { const d = String(p || '').replace(/\D/g, ''); return d ? '+' + (d.length === 9 ? '998' + d : d) : null; };
const ik = (rows: { text: string; callback_data?: string; url?: string }[][]) => ({ reply_markup: { inline_keyboard: rows } });

async function memberByChat(chat: number) { return (await admin.from('gym_members_v').select('*').eq('tg_id', chat).maybeSingle()).data; }

async function subText(m: any) {
  if (!m.plan_name) return 'Sizda hali abonement yo\'q. «💳 Tariflar» bo\'limini ko\'ring.';
  const left = Math.round((new Date(m.end_date).getTime() - new Date(todayTk()).getTime()) / 864e5) + 1;
  const { data: d } = await admin.from('gym_debts_v').select('debt').eq('member_id', m.id).maybeSingle();
  return `📋 <b>${esc(m.plan_name)}</b>\nHolat: ${m.status === 'faol' ? '🟢 faol' : '🔴 tugagan'}\nMuddat: ${m.start_date} → <b>${m.end_date}</b>` +
    (m.status === 'faol' ? `\nQolgan kun: <b>${left}</b>` : '') + (m.visits_left != null ? `\nQolgan mashg'ulot: <b>${m.visits_left}</b>` : '') +
    (d?.debt ? `\n\n⚠️ Qarzingiz: <b>${money(d.debt)}</b> — kassada to'lang yoki «💳 Tariflar» orqali online to'lang.` : '');
}

async function payButtons(memberId: number, planId: number) {
  const pl = (await admin.from('gym_plans').select('*').eq('id', planId).maybeSingle()).data; if (!pl) return null;
  const { data: p } = await admin.from('gym_payments').insert({ member_id: memberId, plan_id: pl.id, amount: pl.price, method: 'online', status: 'pending', note: pl.name }).select('id').single();
  const row = [];
  const pm = await payLink('payme', p!.id, pl.price), ck = await payLink('click', p!.id, pl.price);
  if (pm) row.push({ text: '💳 Payme', url: pm }); if (ck) row.push({ text: '💳 Click', url: ck });
  return { pl, row };
}

async function onMessage(msg: any) {
  const chat = msg.chat.id, text = (msg.text || '').trim();
  if (text === '/id') return send(chat, `Chat ID: <code>${chat}</code>`);
  let m = await memberByChat(chat);
  if (msg.contact && msg.contact.user_id === msg.from?.id) {
    const phone = normPhone(msg.contact.phone_number);
    const { data: ex } = await admin.from('gym_members').select('id,tg_id').eq('phone', phone).maybeSingle();
    if (ex && ex.tg_id && ex.tg_id !== chat) return send(chat, 'Bu raqam boshqa Telegram hisobiga ulangan. Administratorga murojaat qiling.');
    if (ex) await admin.from('gym_members').update({ tg_id: chat }).eq('id', ex.id);
    else {
      const name = [msg.contact.first_name, msg.contact.last_name].filter(Boolean).join(' ') || 'Noma\'lum';
      await admin.from('gym_members').insert({ name, phone, tg_id: chat });
      await notifyAdmin(`🆕 Botdan yangi a'zo: <b>${esc(name)}</b> ${phone}`);
    }
    m = await memberByChat(chat);
    return send(chat, `Xush kelibsiz, <b>${esc(m.name)}</b>! 💪\n\n${await subText(m)}`, { reply_markup: MENU });
  }
  if (!m) return send(chat, 'Sport zal botiga xush kelibsiz!\nRo\'yxatdan o\'tish uchun telefon raqamingizni yuboring.',
    { reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } });

  if (text === '📋 Abonementim') return send(chat, await subText(m), { reply_markup: MENU });
  if (text === '🎟 QR kodim') return tg('sendPhoto', { chat_id: chat, photo: `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${m.qr_code}`, caption: 'Zalga kirishda administratorga ko\'rsating. Kodni boshqalarga bermang.' });
  if (text === '✅ Keldim') {
    const { data: r } = await admin.rpc('gym_checkin', { p_member: m.id, p_src: 'bot' });
    return send(chat, r.ok ? `✅ Mashg'ulot qayd etildi. Zo'r ish! 💪${r.visits_left != null ? `\nQolgan mashg'ulot: <b>${r.visits_left}</b>` : ''}` : `⚠️ ${esc(r.error)}`, { reply_markup: MENU });
  }
  if (text === '💳 Tariflar') {
    const { data: pl } = await admin.from('gym_plans').select('*').eq('active', true).order('price');
    return send(chat, '💳 <b>Tariflar</b> — online to\'lash uchun tanlang:\n\n' + (pl || []).map((p: any) => `• <b>${esc(p.name)}</b> — ${money(p.price)} (${p.days} kun${p.visits ? `, ${p.visits} mashg'ulot` : ''})`).join('\n') + '\n\nNaqd to\'lov — administratorda.',
      ik((pl || []).map((p: any) => [{ text: `${p.name} · ${money(p.price)}`, callback_data: `buy:${p.id}` }])));
  }
  if (text === '📅 Jadval') {
    const { data: cl } = await admin.from('gym_classes').select('*, trainer:gym_trainers(name)').order('weekday').order('time');
    if (!cl?.length) return send(chat, 'Jadval hali kiritilmagan.');
    const by: Record<number, any[]> = {}; cl.forEach((c: any) => (by[c.weekday] ||= []).push(c));
    return send(chat, '📅 <b>Dars jadvali</b>\n' + [1, 2, 3, 4, 5, 6, 0].filter(d => by[d]).map(d => `\n<b>${DAYS[d]}</b>\n` + by[d].map(c => `  ${c.time} — ${esc(c.title)}${c.trainer ? ` (${esc(c.trainer.name)})` : ''}`).join('\n')).join('\n'));
  }
  if (text === '🏋️ Murabbiy') {
    const { data: tr } = await admin.from('gym_trainers').select('*').eq('active', true).order('name');
    const { data: my } = await admin.from('gym_pt').select('id,starts_at,trainer:gym_trainers(name)').eq('member_id', m.id).eq('status', 'booked').gt('starts_at', new Date().toISOString()).order('starts_at');
    let t = '🏋️ <b>Shaxsiy trening</b>\n';
    if (my?.length) t += '\nSizning yozilishlaringiz:\n' + my.map((x: any) => `• ${fmtDT(x.starts_at)} — ${esc(x.trainer.name)}`).join('\n') + '\n';
    const rows = (tr || []).map((x: any) => [{ text: `${x.name}${x.pt_price ? ' · ' + money(x.pt_price) : ''}`, callback_data: `pt:${x.id}` }]);
    (my || []).forEach((x: any) => rows.push([{ text: `❌ Bekor: ${fmtDT(x.starts_at)}`, callback_data: `ptc:${x.id}` }]));
    return send(chat, t + (tr?.length ? '\nMurabbiyni tanlang:' : '\nMurabbiylar hali kiritilmagan.'), ik(rows));
  }
  if (text === '📞 Aloqa') return send(chat, esc(await getSetting('contact', 'Administrator bilan zalda bog\'laning.')), { reply_markup: MENU });
  return send(chat, 'Menyudan tanlang 👇', { reply_markup: MENU });
}

async function onCallback(cb: any) {
  const chat = cb.message.chat.id, [k, a, b, c] = String(cb.data).split(':');
  await tg('answerCallbackQuery', { callback_query_id: cb.id });
  const m = await memberByChat(chat); if (!m) return;
  if (k === 'buy') {
    const r = await payButtons(m.id, +a);
    if (!r || !r.row.length) return send(chat, 'Online to\'lov hozircha ulanmagan. Administratorga murojaat qiling.');
    return send(chat, `<b>${esc(r.pl.name)}</b> — ${money(r.pl.price)}\nTo'lovdan so'ng abonement avtomatik faollashadi.`, ik([r.row]));
  }
  if (k === 'pt' && !b) { // kun tanlash
    const d0 = todayTk(); const rows = []; for (let i = 0; i < 7; i++) { const d = addDays(d0, i); rows.push({ text: `${d.slice(5)} ${DAYS[new Date(d + 'T00:00:00Z').getUTCDay()].slice(0, 3)}`, callback_data: `pt:${a}:${d}` }); }
    return send(chat, 'Kunni tanlang:', ik([rows.slice(0, 4), rows.slice(4)]));
  }
  if (k === 'pt' && b && !c) { // soat tanlash
    const { data: taken } = await admin.from('gym_pt').select('starts_at').eq('trainer_id', +a).eq('status', 'booked').gte('starts_at', `${b}T00:00:00+05:00`).lt('starts_at', `${addDays(b, 1)}T00:00:00+05:00`);
    const busy = new Set((taken || []).map((x: any) => new Date(new Date(x.starts_at).getTime() + 5 * 3600e3).toISOString().slice(11, 13)));
    const now = Date.now(), btn = [];
    for (let h = 7; h <= 21; h++) { const hh = String(h).padStart(2, '0'); if (!busy.has(hh) && new Date(`${b}T${hh}:00:00+05:00`).getTime() > now) btn.push({ text: `${hh}:00`, callback_data: `pt:${a}:${b}:${hh}` }); }
    if (!btn.length) return send(chat, 'Bu kunda bo\'sh vaqt yo\'q. Boshqa kunni tanlang.');
    const rows = []; for (let i = 0; i < btn.length; i += 4) rows.push(btn.slice(i, i + 4));
    return send(chat, `${b} — bo'sh vaqtlar:`, ik(rows));
  }
  if (k === 'pt' && c) { // band qilish
    const at = new Date(`${b}T${c}:00:00+05:00`);
    if (isNaN(+at) || +at < Date.now()) return send(chat, 'Vaqt noto\'g\'ri.');
    const { error } = await admin.from('gym_pt').insert({ member_id: m.id, trainer_id: +a, starts_at: at.toISOString() });
    if (error) return send(chat, 'Bu vaqt band bo\'lib qoldi. Boshqasini tanlang.');
    const tr = (await admin.from('gym_trainers').select('name,tg_id').eq('id', +a).single()).data!;
    if (tr.tg_id) await send(tr.tg_id, `🏋️ Yangi yozilish: <b>${esc(m.name)}</b> — ${fmtDT(at.toISOString())}`);
    await notifyAdmin(`🏋️ PT: ${esc(m.name)} → ${esc(tr.name)}, ${fmtDT(at.toISOString())}`);
    return send(chat, `✅ Yozildingiz: <b>${esc(tr.name)}</b>, ${fmtDT(at.toISOString())}`, { reply_markup: MENU });
  }
  if (k === 'ptc') {
    await admin.from('gym_pt').update({ status: 'cancelled' }).eq('id', +a).eq('member_id', m.id);
    return send(chat, '❌ Yozilish bekor qilindi.');
  }
}

Deno.serve(async req => {
  const token = await botToken();
  if (!token || req.headers.get('x-telegram-bot-api-secret-token') !== await webhookSecret(token)) return new Response('forbidden', { status: 403 });
  try {
    const u = await req.json();
    if (u.message) await onMessage(u.message); else if (u.callback_query) await onCallback(u.callback_query);
  } catch (e) { console.error('gym-bot', e); }
  return new Response('ok');
});
