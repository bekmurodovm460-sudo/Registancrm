// Sport zal Telegram boti (webhook).
// A'zo: ro'yxat · keldim · abonement/qarz · QR · tariflar+online to'lov · jadval · murabbiyga yozilish · to'lovlar · tashriflar · profil · fikr
// Xodim (gym_staff.tg_user_id): statistika · kassa/chiqim · qarzdorlar · a'zo qidirish/kartasi · abonement sotish · qarz olish · yangi a'zo · bugungi PT
import { addDays, admin, esc, fmtDT, getSecret, getSetting, sha256Hex, sleep, money, notifyAdmin, payLink, send, tg, todayTk, webhookSecret, botToken } from '../_shared/common.ts';

const DAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const METHODS = ['naqd', 'karta', 'click/payme', 'o\'tkazma'];
const MONEY_ROLES = ['admin', 'operator', 'kassir'];
const normPhone = (p: string) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? '+' + (d.length === 9 ? '998' + d : d) : null; };
const ik = (rows: { text: string; callback_data?: string; url?: string }[][]) => ({ reply_markup: { inline_keyboard: rows } });

const MEMBER_ROWS = [['✅ Keldim', '📋 Abonementim'], ['🎟 QR kodim', '💳 Tariflar'], ['🏋️ Murabbiy', '📅 Jadval'], ['🧾 To\'lovlarim', '📈 Tashriflarim'], ['👤 Profil', '✍️ Fikr bildirish'], ['📱 Ilova', '📞 Aloqa']];
const STAFF_ROWS = [['📊 Statistika', '💵 Kassa'], ['⚠️ Qarzdorlar', '🔎 A\'zo qidirish'], ['➕ Yangi a\'zo', '🏋️ Bugungi PT']];
const KASSA_ROWS = [['💰 Kirim', '💸 Chiqim'], ['📒 Kassa tarixi', '📈 Kassa hisoboti'], ['💵 Naqd inkassa', '🧾 Xarajatlar'], ['🤝 To\'lov va\'dalari']];
const EXP_CATS = ['ijara', 'maosh', 'kommunal', 'reklama', 'jihoz', 'boshqa'];
const ADMIN_ROWS = [['📣 Xabar yuborish', '⏰ Tugayotganlar'], ['🧾 Bugungi tashriflar', '🛠 Tariflarni boshqarish'], ['🏋️ Murabbiylarni boshqarish', '🏦 Kassalar'], ['🔁 Ko\'chirish', '🏷 Chiqim turlari'], ['👑 Adminlar']];
const TRAINER_ROWS = [['🏋️ Bugungi PT']];
const menuFor = (staff: any, m: any) => ({ reply_markup: { keyboard: [...(staff ? (MONEY_ROLES.includes(staff.role) ? [...STAFF_ROWS, ...KASSA_ROWS, ...(staff.role === 'admin' ? ADMIN_ROWS : [])] : staff.role === 'trainer' ? TRAINER_ROWS : []) : []), ...(m ? MEMBER_ROWS : [])], resize_keyboard: true } });
const APK_URL = 'https://github.com/bekmurodovm460-sudo/Registancrm/releases/download/gym-app/redbull-gym.apk';
const PWA_URL = 'https://bekmurodovm460-sudo.github.io/Registancrm/sport/app/';
const ALL_BUTTONS = new Set([...MEMBER_ROWS, ...STAFF_ROWS, ...KASSA_ROWS, ...ADMIN_ROWS, ...TRAINER_ROWS].flat());

// ---------- holat ----------
async function getState(chat: number): Promise<any> { return (await admin.from('gym_bot_sessions').select('state').eq('chat_id', chat).maybeSingle()).data?.state || null; }
async function setState(chat: number, state: any) {
  if (!state) await admin.from('gym_bot_sessions').delete().eq('chat_id', chat);
  else await admin.from('gym_bot_sessions').upsert({ chat_id: chat, state, updated_at: new Date().toISOString() });
}
const memberByChat = async (chat: number) => (await admin.from('gym_members_v').select('*').eq('tg_id', chat).maybeSingle()).data;
const staffByChat = async (chat: number) => (await staffRow(chat)) || (await isBotAdmin(chat) ? { id: null, role: 'admin', trainer_id: null } : null);
// CRM hisobi bo'lmagan adminlar: gym_secrets.bot_admins = "id1,id2"
const isBotAdmin = async (chat: number) => (await getSecret('bot_admins')).split(',').map(x => x.trim()).includes(String(chat));
const staffRow = async (chat: number) => (await admin.from('gym_staff').select('id,role,trainer_id').eq('tg_user_id', chat).in('role', ['admin', 'operator', 'kassir', 'trainer']).maybeSingle()).data;

// ---------- Adminlarni boshqarish (faqat asoschi/egalar) ----------
const idList = async (key: string) => (await getSecret(key)).split(',').map(x => x.trim()).filter(Boolean);
const ownerIds = async () => { const o = await idList('bot_owner'); return o.length ? o : (await idList('bot_admins')).slice(0, 1); };
const isOwner = async (chat: number) => (await ownerIds()).includes(String(chat));
const saveAdmins = (ids: string[]) => admin.from('gym_secrets').upsert({ key: 'bot_admins', value: [...new Set(ids)].join(',') });
async function adminsView(chat: number) {
  const ids = await idList('bot_admins'), owners = await ownerIds();
  const info = await Promise.all(ids.map(async (id) => { const mm = (await admin.from('gym_members').select('name,phone').eq('tg_id', +id).maybeSingle()).data; const st = (await admin.from('gym_staff').select('role').eq('tg_user_id', +id).maybeSingle()).data; return { id, name: mm?.name || (st ? 'Xodim' : 'Noma\'lum'), phone: mm?.phone || '' }; }));
  return send(chat, '👑 <b>Adminlar</b>\n\n' + (info.map(x => `${owners.includes(x.id) ? '👑' : '🛡'} <b>${esc(x.name)}</b> ${esc(x.phone)} · <code>${x.id}</code>${owners.includes(x.id) ? ' (asoschi)' : ''}`).join('\n') || '—') + '\n\nYangi admin: ro\'yxatdan o\'tgan a\'zoning telefon raqami yoki Telegram ID\'sini yozasiz.',
    ik([...info.filter(x => !owners.includes(x.id)).map(x => [{ text: `🗑 ${x.name}`, callback_data: `adx:${x.id}` }]), [{ text: '➕ Admin qo\'shish', callback_data: 'adn' }], [{ text: '🔑 Ilova PIN-kodi (asoschi)', callback_data: 'adpin' }]]));
}

async function trainersView(chat: number, arc: boolean) {
  const { data: tr } = await admin.from('gym_trainers').select('*').eq('archived', arc).order('name');
  return send(chat, arc ? '🗄 <b>Arxivdagi murabbiylar</b>' : '🏋️ <b>Murabbiylar</b>', ik([...(tr || []).map((t: any) => [{ text: `${t.active ? '🟢' : '⚪️'} ${t.name} · ${money(t.pt_price)}`, callback_data: `tr:${t.id}` }]), arc ? [{ text: '← Faol murabbiylar', callback_data: 'arl:t0' }] : [{ text: '➕ Murabbiy qo\'shish', callback_data: 'trn' }, { text: '🗄 Arxiv', callback_data: 'arl:t1' }]]));
}
async function plansView(chat: number, arc: boolean) {
  const { data: pl } = await admin.from('gym_plans').select('*').eq('archived', arc).order('price');
  return send(chat, arc ? '🗄 <b>Arxivdagi tariflar</b>' : '🛠 <b>Tariflar</b>', ik([...(pl || []).map((p: any) => [{ text: `${p.active ? '🟢' : '⚪️'} ${p.name} · ${money(p.price)}`, callback_data: `pl:${p.id}` }]), arc ? [{ text: '← Faol tariflar', callback_data: 'arl:p0' }] : [{ text: '➕ Yangi tarif', callback_data: 'pln' }, { text: '🗄 Arxiv', callback_data: 'arl:p1' }]]));
}

// ---------- Admin: kassalar, ko'chirish, chiqim turlari ----------
async function boxesView(chat: number) {
  const { data } = await admin.rpc('gym_cashbox_balances');
  const list = (data || []) as any[];
  const lines = await Promise.all(list.map(async (b) => {
    const mm = ((await admin.rpc('gym_cashbox_methods', { p_cashbox: b.id })).data || {}) as Record<string, number>;
    const tot = Object.values(mm).reduce((x, v) => x + v, 0);
    return `🏦 <b>${esc(b.name)}</b>${b.frozen ? ' ❄️' : ''}${b.main ? ' (asosiy)' : ''}: <b>${money(tot)}</b>\n` + (Object.entries(mm).filter(([, v]) => v).map(([k2, v]) => `   • ${esc(cap(k2))}: ${money(v)}`).join('\n') || '   • bo\'sh');
  }));
  return send(chat, '🏦 <b>Kassalar</b>\n\n' + (lines.join('\n\n') || '—'), ik([...list.map((b) => [{ text: `${b.frozen ? '❄️' : '🏦'} ${b.name}`, callback_data: `cbx:${b.id}` }]), [{ text: '➕ Yangi kassa', callback_data: 'cbn' }, { text: '🔁 Ko\'chirish', callback_data: 'xs' }]]));
}
async function transferStart(chat: number) {
  const { data: boxes } = await admin.from('gym_cashboxes').select('id,name').eq('frozen', false).order('id');
  if ((boxes || []).length < 2) return send(chat, '⚠️ Ko\'chirish uchun kamida 2 ta faol kassa kerak. Avval «🏦 Kassalar» → «➕ Yangi kassa».');
  await setState(chat, { mode: 'x_from' });
  return send(chat, '🔁 <b>Ko\'chirish</b>\n\nQaysi kassadan?', ik(rows2((boxes || []).map((b: any) => ({ text: b.name, callback_data: `xf:${b.id}` })))));
}
async function typesView(chat: number) {
  const { data } = await admin.from('gym_tx_types').select('id,name').eq('kind', 'out').order('id');
  return send(chat, '🏷 <b>Chiqim turlari</b>\nO\'chirish uchun turini bosing.', ik([...rows2((data || []).map((t: any) => ({ text: String(t.name).slice(0, 30), callback_data: `tty:${t.id}` }))), [{ text: '➕ Yangi tur', callback_data: 'ttn' }]]));
}

// ---------- Edutizim uslubidagi kassa: tur → (a'zo) → summa → usul → kassa → izoh → tasdiq → yozish → bekor qilish ----------
const parseAmt = (t: string) => { const s = t.toLowerCase().replace(/\s/g, '').replace(',', '.'); const mt = s.match(/^(\d+(?:\.\d+)?)(k|ming|m|mln)?$/); if (!mt) return 0; let v = parseFloat(mt[1]); if (mt[2] === 'k' || mt[2] === 'ming') v *= 1000; else if (mt[2] === 'm' || mt[2] === 'mln') v *= 1e6; return Math.round(v); };
const cap = (x: string) => x ? x.charAt(0).toUpperCase() + x.slice(1) : x;
const rows2 = (btns: any[]) => { const r = []; for (let i = 0; i < btns.length; i += 2) r.push(btns.slice(i, i + 2)); return r; };
const kSummary = (d: any) => `${d.kind === 'in' ? '💰 <b>KIRIM</b>' : '💸 <b>CHIQIM</b>'} · ${esc(d.typeName)}\n` + (d.memberName ? `👤 ${esc(d.memberName)}\n` : '') + `💵 <b>${money(d.amount)}</b> · 💳 ${esc(cap(d.method))}\n🏦 ${esc(d.cashboxName)}${d.comment ? `\n📝 ${esc(d.comment)}` : ''}`;
async function kassaStart(chat: number, kind: 'in' | 'out', member: any = null) {
  const { data: types } = await admin.from('gym_tx_types').select('id,name,subtype').eq('kind', kind).order('id');
  const list = (types || []).filter((t: any) => !member || t.subtype === 'member');
  if (!list.length) return send(chat, '⚠️ Kassa turlari topilmadi.');
  if (member) {
    const t = list[0]; await setState(chat, { mode: 'k_amount', kind, typeId: t.id, typeName: t.name, memberId: member.id, memberName: member.name });
    return send(chat, `💰 <b>Kirim</b> · ${esc(t.name)}\n👤 ${esc(member.name)}\n\n💵 Summani yozing (masalan: <code>350000</code> yoki <code>350k</code>):`);
  }
  await setState(chat, { mode: 'k_type', kind });
  return send(chat, kind === 'in' ? '💰 <b>Kassaga kirim</b> — turini tanlang:' : '💸 <b>Kassadan chiqim</b> — turini tanlang:', ik(rows2(list.map((t: any) => ({ text: String(t.name).slice(0, 32), callback_data: `kt:${t.id}` })))));
}
async function kAskMethod(chat: number, d: any) {
  const { data: ms } = await admin.from('gym_methods').select('name').order('id');
  await setState(chat, { ...d, mode: 'k_method' });
  return send(chat, `💵 Summa: <b>${money(d.amount)}</b>\n\n💳 To'lov usuli:`, ik(rows2((ms || []).map((m: any) => ({ text: cap(m.name), callback_data: `km:${m.name}` })))));
}
async function kAfterMethod(chat: number, d: any) {
  const { data: boxes } = await admin.from('gym_cashboxes').select('id,name,is_main').eq('frozen', false).order('id');
  if (!boxes?.length) return send(chat, '⚠️ Faol kassa topilmadi.');
  if (boxes.length > 1 && !d.cashboxId) { await setState(chat, { ...d, mode: 'k_box' }); return send(chat, '🏦 Kassani tanlang:', ik(rows2(boxes.map((b: any) => ({ text: b.name, callback_data: `kb:${b.id}` }))))); }
  const b = boxes.find((x: any) => x.id === d.cashboxId) || boxes.find((x: any) => x.is_main) || boxes[0];
  await setState(chat, { ...d, cashboxId: b.id, cashboxName: b.name, mode: 'k_comment' });
  return send(chat, '📝 Izoh yozing (masalan: “Dekabr to\'lovi”, “Suv, 5 ta”) yoki o\'tkazib yuboring:', ik([[{ text: '⏭ O\'tkazib yuborish', callback_data: 'kskip' }]]));
}
async function kConfirm(chat: number, d: any) {
  await setState(chat, { ...d, mode: 'k_confirm' });
  return send(chat, `${kSummary(d)}\n\nTasdiqlaysizmi? Amal kassaga darhol yoziladi.`, ik([[{ text: '✅ Tasdiqlash', callback_data: 'kok' }, { text: '❌ Bekor', callback_data: 'kno' }]]));
}
async function notifyOthers(text: string, except: number) {
  const ids = new Set<number>();
  const { data } = await admin.from('gym_staff').select('tg_user_id').in('role', ['admin', 'operator', 'kassir']).not('tg_user_id', 'is', null);
  (data || []).forEach((x: any) => ids.add(Number(x.tg_user_id)));
  (await getSecret('bot_admins')).split(',').map(x => x.trim()).filter(Boolean).forEach(x => ids.add(Number(x)));
  ids.delete(except); for (const id of ids) await send(id, text);
}
async function kassaHistory(chat: number, p: string) {
  const [f, t] = periodRange(p);
  const { data } = await admin.from('gym_ledger').select('src,kind,ts,amount,method,type_name,comment,member_id,is_transfer').gte('ts', `${f}T00:00:00+05:00`).lt('ts', `${addDays(t, 1)}T00:00:00+05:00`).order('ts', { ascending: false }).limit(30);
  const ids = [...new Set((data || []).map((x: any) => x.member_id).filter(Boolean))];
  const names: Record<number, string> = {}; if (ids.length) (await admin.from('gym_members').select('id,name').in('id', ids)).data?.forEach((x: any) => names[x.id] = x.name);
  const { data: bal } = await admin.rpc('gym_cashbox_balances');
  const inc = (data || []).filter((x: any) => x.kind === 'in' && !x.is_transfer).reduce((a: number, x: any) => a + x.amount, 0), out = (data || []).filter((x: any) => x.kind === 'out' && !x.is_transfer).reduce((a: number, x: any) => a + x.amount, 0);
  return send(chat, `📒 <b>Kassa tarixi · ${PNAME[p]}</b>\n\n` + ((bal || []) as any[]).map(b => `🏦 <b>${esc(b.name)}</b>: 💵 ${money(b.cash)} · 💳 ${money(b.card)} · 🖥 ${money(b.terminal)} · 🔁 ${money(b.transfer)}`).join('\n') +
    `\n\n💰 Kirim: <b>${money(inc)}</b> · 💸 Chiqim: <b>${money(out)}</b>${(data?.length || 0) >= 30 ? ' <i>(oxirgi 30 ta)</i>' : ''}\n\n` +
    ((data || []).map((x: any) => `${x.kind === 'in' ? '🟢' : '🔴'} ${fmtDT(x.ts)} · <b>${money(x.amount)}</b> · ${esc(x.type_name)} · ${esc(cap(x.method))}${x.member_id ? ' · ' + esc(names[x.member_id]) : ''}${x.comment ? ' · ' + esc(x.comment) : ''}`).join('\n') || '—'),
    ik([periodBtns('kh')]));
}
const fmtD = (d: string) => d.slice(8) + '.' + d.slice(5, 7);
function parseDate(t: string): string | null {
  const mt = t.match(/^(\d{1,2})[.\/-](\d{1,2})(?:[.\/-](\d{2,4}))?/); if (!mt) return null;
  const today = todayTk(); let y = mt[3] ? +mt[3] : +today.slice(0, 4); if (y < 100) y += 2000;
  let d = `${y}-${String(+mt[2]).padStart(2, '0')}-${String(+mt[1]).padStart(2, '0')}`;
  if (isNaN(+new Date(d + 'T00:00:00Z')) || +mt[2] > 12) return null;
  if (!mt[3] && d < today) d = `${y + 1}-${d.slice(5)}`;
  return d;
}
const periodRange = (p: string) => { const t = todayTk(); return p === 'w' ? [addDays(t, -6), t] : p === 'm' ? [t.slice(0, 8) + '01', t] : [t, t]; };
const PNAME: Record<string, string> = { d: 'Bugun', w: 'So\'nggi 7 kun', m: 'Shu oy' };
const periodBtns = (k: string) => [['d', 'Bugun'], ['w', '7 kun'], ['m', 'Shu oy']].map(([p, n]) => ({ text: n, callback_data: `${k}:${p}` }));
async function kassaReport(chat: number, p: string, staff: any) {
  const [f, t] = periodRange(p); const { data: r, error } = await admin.rpc('gym_kassa_report', { p_from: f, p_to: t });
  if (error || !r) return send(chat, '⚠️ Hisobotni olib bo\'lmadi.');
  const lines = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `   • ${esc(cap(k))}: ${money(v)}`).join('\n') || '   —';
  const prog = r.month_target ? `\n\n🎯 <b>Oylik reja</b>: ${money(r.month_income)} / ${money(r.month_target)} (${Math.round(r.month_income / r.month_target * 100)}%)\n${'▰'.repeat(Math.min(10, Math.round(r.month_income / r.month_target * 10)))}${'▱'.repeat(10 - Math.min(10, Math.round(r.month_income / r.month_target * 10)))}` : '';
  return send(chat, `📈 <b>Kassa hisoboti · ${PNAME[p]}</b> (${fmtD(f)}${f === t ? '' : ' – ' + fmtD(t)})\n\n💰 Kirim: <b>${money(r.income)}</b>\n${lines(r.by_method)}\n\n💸 Chiqim: <b>${money(r.expense)}</b>\n${lines(r.by_category)}\n\n🏦 Bankka topshirilgan: <b>${money(r.inkassa)}</b>\n💵 Kassadagi naqd: <b>${money(r.cash_balance)}</b>\n⚠️ Umumiy qarz: <b>${money(r.debt_total)}</b>${prog}`,
    ik([periodBtns('kr'), ...(staff.role === 'admin' ? [[{ text: '🎯 Oylik reja belgilash', callback_data: 'tgt' }]] : [])]));
}
async function promisesView(chat: number) {
  const { data } = await admin.from('gym_promises').select('id,amount,promise_date,member:gym_members(name)').eq('done', false).order('promise_date').limit(30);
  const t = todayTk();
  if (!data?.length) return send(chat, '🤝 Ochiq to\'lov va\'dalari yo\'q. Qarzdor kartasidan «🤝 Va\'da» qo\'shing.');
  return send(chat, '🤝 <b>To\'lov va\'dalari</b>\n🔴 muddati o\'tgan · 🟡 bugun · ⚪️ kelgusi', ik(data.map((x: any) => [{ text: `${x.promise_date < t ? '🔴' : x.promise_date === t ? '🟡' : '⚪️'} ${fmtD(x.promise_date)} · ${x.member?.name}${x.amount ? ' · ' + money(x.amount) : ''}`, callback_data: `pr:${x.id}` }])));
}
async function debtOf(memberId: number): Promise<number> { return (await admin.from('gym_debts_v').select('debt').eq('member_id', memberId).maybeSingle()).data?.debt || 0; }

async function subText(m: any) {
  if (!m.plan_name) return 'Sizda hali abonement yo\'q. «💳 Tariflar» bo\'limini ko\'ring.';
  const left = Math.round((new Date(m.end_date).getTime() - new Date(todayTk()).getTime()) / 864e5) + 1;
  const debt = await debtOf(m.id);
  return `📋 <b>${esc(m.plan_name)}</b>\nHolat: ${m.status === 'faol' ? '🟢 faol' : '🔴 tugagan'}\nMuddat: ${m.start_date} → <b>${m.end_date}</b>` +
    (m.status === 'faol' ? `\nQolgan kun: <b>${left}</b>` : '') + (m.visits_left != null ? `\nQolgan mashg'ulot: <b>${m.visits_left}</b>` : '') +
    (debt ? `\n\n⚠️ Qarzingiz: <b>${money(debt)}</b> — kassada to'lang.` : '');
}

async function payButtons(memberId: number, planId: number) {
  const pl = (await admin.from('gym_plans').select('*').eq('id', planId).eq('active', true).eq('archived', false).maybeSingle()).data; if (!pl) return null;
  const { data: p } = await admin.from('gym_payments').insert({ member_id: memberId, plan_id: pl.id, amount: pl.price, method: 'online', status: 'pending', note: pl.name }).select('id').single();
  const row = [];
  const pm = await payLink('payme', p!.id, pl.price), ck = await payLink('click', p!.id, pl.price);
  if (pm) row.push({ text: '💳 Payme', url: pm }); if (ck) row.push({ text: '💳 Click', url: ck });
  return { pl, row };
}

// ---------- xodim: a'zo kartasi ----------
async function memberCard(chat: number, id: number, staff: any) {
  const m = (await admin.from('gym_members_v').select('*').eq('id', id).maybeSingle()).data;
  if (!m) return send(chat, 'A\'zo topilmadi.');
  const debt = await debtOf(id);
  const t = `👤 <b>${esc(m.name)}</b> ${m.tg_id ? '✈️' : ''}\n${esc(m.phone) || 'telefon yo\'q'}\n\n${m.plan_name ? `${esc(m.plan_name)}: ${m.start_date} → <b>${m.end_date}</b> (${m.status})${m.visits_left != null ? `\nQolgan mashg'ulot: ${m.visits_left}` : ''}` : 'Abonement yo\'q'}` +
    (debt ? `\n⚠️ Qarz: <b>${money(debt)}</b>` : '') + `\nOxirgi tashrif: ${m.last_visit ? fmtDT(m.last_visit) : '—'}`;
  const rows = [[{ text: '✅ Keldi', callback_data: `mci:${id}` }]];
  if (m.archived) rows.length = 0;
  if (MONEY_ROLES.includes(staff.role)) { rows.push([{ text: '💵 Abonement sotish', callback_data: `mcs:${id}` }]); if (debt) { rows.push([{ text: `💳 Qarzni olish (${money(debt)})`, callback_data: `mcd:${id}` }]); rows.push([{ text: '🤝 To\'lov va\'dasi', callback_data: `mpr:${id}` }]); } rows.push([{ text: '💰 Kirim qabul qilish', callback_data: `kcm:${id}` }]); }
  if (staff.role === 'admin') rows.push([{ text: m.archived ? '♻️ Arxivdan chiqarish' : '🗄 Arxivga olish', callback_data: `mca:${id}` }]);
  return send(chat, (m.archived ? '🗄 <i>Arxivda</i>\n' : '') + t, ik(rows));
}

async function onMessage(msg: any) {
  const chat = msg.chat.id, text = (msg.text || '').trim();
  if (msg.chat.type !== 'private') { if (text.startsWith('/id')) return send(chat, `Chat ID: <code>${chat}</code>`); return; }
  if (text === '/id') return send(chat, `Chat ID: <code>${chat}</code>\nXodim bo'lsangiz, shu raqamni CRM → Sozlamalar → Xodimlar ro'yxatiga kiriting.`);
  const [m, staff] = [await memberByChat(chat), await staffByChat(chat)];
  const menu = menuFor(staff, m);

  // ro'yxatdan o'tish (kontakt)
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
    const nm = await memberByChat(chat);
    return send(chat, `Xush kelibsiz, <b>${esc(nm.name)}</b>! 💪\n\n${await subText(nm)}`, menuFor(staff, nm));
  }
  if (!m && !staff) return send(chat, 'Redbull Gym botiga xush kelibsiz!\nRo\'yxatdan o\'tish uchun telefon raqamingizni yuboring.',
    { reply_markup: { keyboard: [[{ text: '📱 Raqamni yuborish', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } });

  if (text === '/start' || text === '/menu' || text === '/cancel') { await setState(chat, null); return send(chat, 'Menyudan tanlang 👇', menu); }
  const isBtn = ALL_BUTTONS.has(text);
  if (isBtn) await setState(chat, null);

  // ----- suhbat holati -----
  if (!isBtn && !text.startsWith('/')) {
    const st = await getState(chat);
    if (st?.mode === 'inkphoto' && staff && MONEY_ROLES.includes(staff.role) && (msg.photo || msg.document || text === '-')) {
      const fid = msg.photo ? msg.photo[msg.photo.length - 1].file_id : msg.document ? msg.document.file_id : null;
      await setState(chat, null);
      const nm = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ');
      await admin.from('gym_inkassa').insert({ amount: st.amount, photo_file_id: fid, by_name: nm, by_tg: chat });
      await notifyAdmin(`🏦 Inkassa: <b>${money(st.amount)}</b> bankka topshirildi (${esc(nm)})`);
      return send(chat, `✅ Bankka topshirildi: ${money(st.amount)}${fid ? '' : ' (chek rasmisiz)'}`, menu);
    }
    if (st?.mode === 'feedback' && m) {
      await setState(chat, null);
      await admin.from('gym_feedback').insert({ member_id: m.id, text: text.slice(0, 2000) });
      await notifyAdmin(`✍️ Fikr: <b>${esc(m.name)}</b> ${esc(m.phone)}\n\n${esc(text.slice(0, 2000))}`);
      return send(chat, 'Rahmat! Fikringiz administratorga yuborildi. 🙏', menu);
    }
    if (st?.mode === 'search' && staff) {
      await setState(chat, null);
      const s = text.replace(/[%,()]/g, '');
      const { data } = await admin.from('gym_members_v').select('id,name,phone,status,archived').or(`name.ilike.%${s}%,phone.ilike.%${s}%`).limit(8);
      if (!data?.length) return send(chat, 'Topilmadi.', menu);
      return send(chat, `Topildi: ${data.length}`, ik(data.map((x: any) => [{ text: `${x.archived ? '🗄 ' : ''}${x.name} · ${x.phone || ''} · ${x.archived ? 'arxiv' : x.status}`, callback_data: `mc:${x.id}` }])));
    }
    if (st?.mode === 'newname' && staff && MONEY_ROLES.includes(staff.role)) {
      await setState(chat, { mode: 'newphone', name: text.slice(0, 100) });
      return send(chat, 'Telefon raqamini yozing (masalan 90 123 45 67) yoki «-» belgisini yuboring:');
    }
    if (st?.mode === 'newphone' && staff && MONEY_ROLES.includes(staff.role)) {
      const phone = text === '-' ? null : normPhone(text);
      if (text !== '-' && !phone) return send(chat, 'Raqam noto\'g\'ri. Qayta yozing yoki «-» yuboring:');
      const { data, error } = await admin.from('gym_members').insert({ name: st.name, phone }).select('id').single();
      await setState(chat, null);
      if (error) return send(chat, /duplicate|unique/i.test(error.message) ? 'Bu raqam allaqachon mavjud.' : 'Xatolik yuz berdi.', menu);
      await send(chat, '✅ A\'zo qo\'shildi.', menu); return memberCard(chat, data.id, staff);
    }
    if (st?.mode === 'adpin' && staff?.role === 'admin' && await isOwner(chat)) {
      await tg('deleteMessage', { chat_id: chat, message_id: msg.message_id });
      const mt = text.match(/^(\+?[\d\s()-]{9,17})\s+(\d{6,12})$/); const ph = mt ? normPhone(mt[1]) : null;
      if (!mt || !ph) return send(chat, 'Format: <code>+998976592700 123456</code> (telefon va 6–12 xonali PIN). Qayta yozing yoki /cancel:');
      const ex = (await admin.from('gym_members').select('id,tg_id').eq('phone', ph).maybeSingle()).data;
      if (ex?.tg_id && ex.tg_id !== chat) return send(chat, '⚠️ Bu raqam boshqa Telegram hisobiga ulangan. Boshqa raqam yozing yoki /cancel:');
      const mine = (await admin.from('gym_members').select('id,phone').eq('tg_id', chat).maybeSingle()).data;
      if (mine && mine.phone !== ph) await admin.from('gym_members').update({ phone: ph }).eq('id', mine.id);
      else if (!mine) {
        if (ex) await admin.from('gym_members').update({ tg_id: chat }).eq('id', ex.id);
        else await admin.from('gym_members').insert({ name: [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') || 'Asoschi', phone: ph, tg_id: chat });
      }
      await admin.from('gym_secrets').upsert([{ key: 'owner_phone', value: ph }, { key: 'owner_pin_hash', value: await sha256Hex(`pin:${ph}:${mt[2]}`) }]);
      await admin.from('gym_app_codes').delete().eq('phone', 'pin:' + ph);
      await setState(chat, null);
      return send(chat, `✅ PIN o'rnatildi. Ilovada <b>${ph}</b> va PIN bilan kodsiz kirishingiz mumkin («Asoschi PIN bilan kirish»). PIN xabaringiz o'chirildi.`, menu);
    }
    if (st?.mode === 'adadd' && staff?.role === 'admin' && await isOwner(chat)) {
      const raw = text.replace(/[\s()+-]/g, ''); if (!/^\d{5,15}$/.test(raw)) return send(chat, 'Telefon raqami (masalan <code>+998901234567</code>) yoki Telegram ID yozing:');
      const isPhone = raw.startsWith('998') || raw.length === 9;
      const mm = isPhone ? (await admin.from('gym_members').select('name,tg_id').eq('phone', normPhone(raw)).maybeSingle()).data : (await admin.from('gym_members').select('name,tg_id').eq('tg_id', +raw).maybeSingle()).data;
      const tid = isPhone ? mm?.tg_id : +raw;
      if (isPhone && !mm) return send(chat, '⚠️ Bu raqam a\'zolar orasida topilmadi. Avval u botga kirib, raqamini yuborsin (ro\'yxatdan o\'tsin), so\'ng qayta urining. Yoki uning Telegram ID\'sini yozing.');
      if (isPhone && !mm?.tg_id) return send(chat, '⚠️ Bu a\'zo hali botga ulanmagan. U botga kirib «Raqamni yuborish» tugmasini bosishi kerak.');
      await setState(chat, null);
      const cur = await idList('bot_admins'); if (cur.includes(String(tid))) return send(chat, 'Bu odam allaqachon admin.', menu);
      await saveAdmins([...cur, String(tid)]);
      await send(tid as number, '👑 Siz Redbull Gym botida <b>admin</b> qilindingiz. /start bosing — admin menyusi paydo bo\'ladi.');
      return send(chat, `✅ Admin qo'shildi: ${esc(mm?.name || String(tid))} (<code>${tid}</code>)`, menu);
    }
    if (st?.mode === 'cbnew' && staff?.role === 'admin') {
      const nm = text.trim().slice(0, 60); if (!nm) return send(chat, 'Kassa nomini yozing:');
      await setState(chat, null); const { error } = await admin.from('gym_cashboxes').insert({ name: nm });
      return send(chat, error ? '⚠️ Saqlanmadi.' : `✅ Kassa qo'shildi: ${esc(nm)}`, menu);
    }
    if (st?.mode === 'cbren' && staff?.role === 'admin') {
      const nm = text.trim().slice(0, 60); if (!nm) return send(chat, 'Yangi nomni yozing:');
      await setState(chat, null); await admin.from('gym_cashboxes').update({ name: nm }).eq('id', st.id);
      return send(chat, `✅ Nomi o'zgartirildi: ${esc(nm)}`, menu);
    }
    if (st?.mode === 'ttnew' && staff?.role === 'admin') {
      const nm = text.trim().slice(0, 40); if (!nm) return send(chat, 'Chiqim turi nomini yozing:');
      await setState(chat, null); const { error } = await admin.from('gym_tx_types').insert({ name: nm, kind: 'out', subtype: 'other' });
      return send(chat, error ? '⚠️ Saqlanmadi.' : `✅ Chiqim turi qo'shildi: ${esc(nm)}`, menu);
    }
    if (st?.mode === 'x_amount' && staff?.role === 'admin') {
      const v = parseAmt(text); if (!v || v <= 0) return send(chat, 'Summani raqam bilan yozing (masalan <code>500000</code> yoki <code>500k</code>):');
      if (v > st.bal) return send(chat, `⚠️ Kassada ${esc(cap(st.method))} bo'yicha atigi ${money(st.bal)} bor. Kichikroq summa yozing:`);
      await setState(chat, { ...st, mode: 'x_confirm', amount: v });
      return send(chat, `🔁 <b>Ko'chirish</b>\n${esc(st.fromName)} ➜ ${esc(st.toName)}\n💳 ${esc(cap(st.method))}\n💵 <b>${money(v)}</b>`, ik([[{ text: '✅ Tasdiqlash', callback_data: 'xok' }, { text: '❌ Bekor', callback_data: 'xno' }]]));
    }
    if (st?.mode === 'bcast' && staff?.role === 'admin') {
      await setState(chat, { mode: 'bcast_ok', text: text.slice(0, 3500) });
      return send(chat, `📣 Xabar:\n\n${esc(text.slice(0, 3500))}\n\nKimlarga yuboramiz?`, ik([[{ text: '👥 Hammaga', callback_data: 'bcs:all' }, { text: '🟢 Faollarga', callback_data: 'bcs:act' }], [{ text: '🔴 Tugaganlarga', callback_data: 'bcs:exp' }, { text: '❌ Bekor', callback_data: 'bcs:no' }]]));
    }
    if (st?.mode === 'planprice' && staff?.role === 'admin') {
      const v = parseInt(text.replace(/\s/g, '')); if (!v || v < 0) return send(chat, 'Faqat raqam yozing (so\'mda):');
      await setState(chat, null); await admin.from('gym_plans').update({ price: v }).eq('id', st.id);
      return send(chat, `✅ Narx yangilandi: ${money(v)}`, menu);
    }
    if (st?.mode === 'newplan' && staff?.role === 'admin') {
      const mt = text.match(/^(.+?)\s+(\d[\d\s]*?)\s+(\d+)$/); if (!mt) return send(chat, 'Format: <code>Oylik 300000 30</code> (nomi, narx, kun). Qayta yozing:');
      await setState(chat, null); const { error } = await admin.from('gym_plans').insert({ name: mt[1].slice(0, 60), price: parseInt(mt[2].replace(/\s/g, '')), days: +mt[3] });
      return send(chat, error ? '⚠️ Xatolik yuz berdi.' : `✅ Tarif qo'shildi: ${esc(mt[1])}`, menu);
    }
    if (st?.mode === 'trprice' && staff?.role === 'admin') {
      const v = parseInt(text.replace(/\s/g, '')); if (isNaN(v) || v < 0) return send(chat, 'Faqat raqam yozing (so\'mda):');
      await setState(chat, null); await admin.from('gym_trainers').update({ pt_price: v }).eq('id', st.id);
      return send(chat, `✅ PT narxi: ${money(v)}`, menu);
    }
    if (st?.mode === 'newtrainer' && staff?.role === 'admin') {
      const mt = text.match(/^(.+?)(?:\s+(\d[\d\s]*))?$/); if (!mt) return send(chat, 'Format: <code>Ali Valiyev 150000</code>. Qayta yozing:');
      await setState(chat, null); const { error } = await admin.from('gym_trainers').insert({ name: mt[1].slice(0, 80), pt_price: mt[2] ? parseInt(mt[2].replace(/\s/g, '')) : 0 });
      return send(chat, error ? '⚠️ Xatolik yuz berdi.' : `✅ Murabbiy qo'shildi: ${esc(mt[1])}`, menu);
    }
    if (st?.mode === 'k_member' && staff && MONEY_ROLES.includes(staff.role)) {
      const s = text.replace(/[%,()]/g, '');
      const { data } = await admin.from('gym_members_v').select('id,name,phone').eq('archived', false).or(`name.ilike.%${s}%,phone.ilike.%${s}%`).limit(8);
      if (!data?.length) return send(chat, 'Topilmadi. Boshqa ism/raqam yozing:');
      return send(chat, 'A\'zoni tanlang:', ik(data.map((x: any) => [{ text: `${x.name} · ${x.phone || ''}`, callback_data: `kmb:${x.id}` }])));
    }
    if (st?.mode === 'k_amount' && staff && MONEY_ROLES.includes(staff.role)) {
      const v = parseAmt(text); if (!v || v <= 0 || v > 2e9) return send(chat, 'Summani raqam bilan yozing (masalan <code>350000</code> yoki <code>350k</code>):');
      return kAskMethod(chat, { ...st, amount: v });
    }
    if (st?.mode === 'k_comment' && staff && MONEY_ROLES.includes(staff.role)) return kConfirm(chat, { ...st, comment: text.slice(0, 300) });
    if (st?.mode === 'inkamt' && staff && MONEY_ROLES.includes(staff.role)) {
      const v = parseInt(text.replace(/\s/g, '')); if (!v || v < 0) return send(chat, 'Faqat raqam yozing (so\'mda):');
      const { data: r } = await admin.rpc('gym_kassa_report', { p_from: todayTk() });
      if (v > (r?.cash_balance || 0)) return send(chat, `⚠️ Kassadagi naqd ${money(r?.cash_balance || 0)} — bundan ko'p topshirib bo'lmaydi. Summani qayta yozing:`);
      await setState(chat, { mode: 'inkphoto', amount: v });
      return send(chat, `🏦 ${money(v)} bankka topshiriladi.\nBank chekining <b>rasmini</b> yuboring (rasm yo'q bo'lsa «-» yozing):`);
    }
    if (st?.mode === 'promise' && staff && MONEY_ROLES.includes(staff.role)) {
      const d = parseDate(text); if (!d) return send(chat, 'Format: <code>25.12 100000</code> (sana, ixtiyoriy summa). Qayta yozing:');
      const am = text.replace(/^\S+\s*/, '').replace(/\s/g, ''); await setState(chat, null);
      await admin.from('gym_promises').insert({ member_id: st.id, promise_date: d, amount: parseInt(am) || null });
      return send(chat, `🤝 Va'da yozildi: ${fmtD(d)}${parseInt(am) ? ' · ' + money(parseInt(am)) : ''}`, menu);
    }
    if (st?.mode === 'target' && staff?.role === 'admin') {
      const v = parseInt(text.replace(/\s/g, '')); if (isNaN(v) || v < 0) return send(chat, 'Faqat raqam yozing (so\'mda, 0 = o\'chirish):');
      await setState(chat, null); if (v) await admin.from('gym_settings').upsert({ key: 'month_target', value: v }); else await admin.from('gym_settings').delete().eq('key', 'month_target');
      return send(chat, v ? `🎯 Oylik reja: ${money(v)}` : '🎯 Reja o\'chirildi.', menu);
    }
    if (st?.mode === 'expense' && staff && MONEY_ROLES.includes(staff.role)) {
      const mt = text.match(/^(\d[\d\s]*)\s*(.*)$/); const amount = mt ? parseInt(mt[1].replace(/\s/g, '')) : 0;
      if (!amount) return send(chat, 'Format: <code>50000 ijara</code>. Qayta yozing:');
      await setState(chat, null);
      await admin.from('gym_expenses').insert({ amount, category: st.cat || 'boshqa', method: 'naqd', note: mt![2] || null });
      return send(chat, `✅ Chiqim yozildi (${esc(st.cat || 'boshqa')}): ${money(amount)} ${esc(mt![2])}`, menu);
    }
    if (st) await setState(chat, null);
    return send(chat, 'Menyudan tanlang 👇', menu);
  }

  // ----- xodim tugmalari -----
  if (staff) {
    if (text === '📊 Statistika' && MONEY_ROLES.includes(staff.role)) {
      const { data: s } = await admin.rpc('gym_bot_stats');
      return send(chat, `📊 <b>Bugun, ${s.day}</b>\n\n👥 A'zolar: <b>${s.members}</b> (faol ${s.active}, tugagan ${s.expired})\n✅ Bugun kelganlar: <b>${s.visits}</b>\n⏰ 3 kunda tugaydi: <b>${s.expiring}</b>\n💰 Bugungi kirim: <b>${money(s.income)}</b>\n📆 Oylik tushum: <b>${money(s.month_income)}</b>\n⚠️ Qarz: <b>${money(s.debt_total)}</b> (${s.debtors} kishi)`, menu);
    }
    if (text === '💵 Kassa' && MONEY_ROLES.includes(staff.role)) return kassaHistory(chat, 'd');
    if (text === '⚠️ Qarzdorlar' && MONEY_ROLES.includes(staff.role)) {
      const { data } = await admin.from('gym_debts_v').select('member_id,name,debt').order('debt', { ascending: false }).limit(15);
      if (!data?.length) return send(chat, 'Qarzdor yo\'q 🎉', menu);
      return send(chat, `⚠️ <b>Qarzdorlar</b> (eng kattalari):`, ik(data.map((d: any) => [{ text: `${d.name} — ${money(d.debt)}`, callback_data: `mc:${d.member_id}` }])));
    }
    if (text === '🔎 A\'zo qidirish' && MONEY_ROLES.includes(staff.role)) { await setState(chat, { mode: 'search' }); return send(chat, 'Ism yoki telefon raqamning bir qismini yozing:'); }
    if (text === '➕ Yangi a\'zo' && MONEY_ROLES.includes(staff.role)) { await setState(chat, { mode: 'newname' }); return send(chat, 'Yangi a\'zoning ismini yozing:'); }
    if (MONEY_ROLES.includes(staff.role)) {
      if (text === '💰 Kirim') return kassaStart(chat, 'in');
      if (text === '💸 Chiqim') return kassaStart(chat, 'out');
      if (text === '📒 Kassa tarixi') return kassaHistory(chat, 'd');
      if (text === '📈 Kassa hisoboti') return kassaReport(chat, 'd', staff);
      if (text === '🤝 To\'lov va\'dalari') return promisesView(chat);
      if (text === '🧾 Xarajatlar') {
        const [f, t] = periodRange('w'); const { data: r } = await admin.rpc('gym_kassa_report', { p_from: f, p_to: t });
        const { data: last } = await admin.from('gym_ledger').select('amount,type_name,comment,ts').eq('kind', 'out').neq('src', 'ink').order('ts', { ascending: false }).limit(8);
        return send(chat, `🧾 <b>Xarajatlar · 7 kun</b>: ${money(r?.expense || 0)}\n${Object.entries(r?.by_category || {}).map(([k, v]) => `   • ${esc(k)}: ${money(v as number)}`).join('\n') || '   —'}\n\n<b>So'nggilari</b>\n${(last || []).map((x: any) => `• ${fmtDT(x.ts)} · ${esc(x.type_name)} · ${money(x.amount)} ${esc(x.comment)}`).join('\n') || '—'}`, ik([[{ text: '➖ Chiqim qo\'shish', callback_data: 'exp' }]]));
      }
      if (text === '💵 Naqd inkassa') {
        const { data: r } = await admin.rpc('gym_kassa_report', { p_from: todayTk() });
        const { data: last } = await admin.from('gym_inkassa').select('id,amount,bank_date,photo_file_id').order('created_at', { ascending: false }).limit(6);
        return send(chat, `💵 <b>Naqd inkassa</b>\n\nKassadagi naqd: <b>${money(r?.cash_balance || 0)}</b>\n\n<b>So'nggi topshirishlar</b>\n${(last || []).map((x: any) => `• ${fmtD(x.bank_date)} — ${money(x.amount)}${x.photo_file_id ? ' 🧾' : ''}`).join('\n') || '—'}`,
          ik([[{ text: '🏦 Bankka topshirish', callback_data: 'ink' }], ...(last || []).filter((x: any) => x.photo_file_id).map((x: any) => [{ text: `🧾 Chek: ${fmtD(x.bank_date)} · ${money(x.amount)}`, callback_data: `inkv:${x.id}` }])]));
      }
    }
    if (staff.role === 'admin') {
      if (text === '👑 Adminlar') return (await isOwner(chat)) ? adminsView(chat) : send(chat, '⚠️ Adminlarni faqat asoschi boshqara oladi.', menu);
      if (text === '🏦 Kassalar') return boxesView(chat);
      if (text === '🔁 Ko\'chirish') return transferStart(chat);
      if (text === '🏷 Chiqim turlari') return typesView(chat);
      if (text === '📣 Xabar yuborish') { await setState(chat, { mode: 'bcast' }); return send(chat, 'Barcha a\'zolarga yuboriladigan xabar matnini yozing (bekor qilish: /cancel):'); }
      if (text === '⏰ Tugayotganlar') {
        const d = todayTk();
        const { data } = await admin.from('gym_members_v').select('id,name,end_date').eq('archived', false).eq('status', 'faol').lte('end_date', addDays(d, 5)).order('end_date').limit(25);
        if (!data?.length) return send(chat, 'Yaqin 5 kunda tugaydigan abonement yo\'q.', menu);
        return send(chat, '⏰ <b>5 kunda tugaydi</b>', ik(data.map((x: any) => [{ text: `${x.name} · ${x.end_date}`, callback_data: `mc:${x.id}` }])));
      }
      if (text === '🧾 Bugungi tashriflar') {
        const { data } = await admin.from('gym_visits').select('member:gym_members(name,phone)').eq('day', todayTk()).limit(60);
        return send(chat, `🧾 <b>Bugun kelganlar: ${data?.length || 0}</b>\n\n` + ((data || []).map((x: any) => `• ${esc(x.member?.name)} ${esc(x.member?.phone)}`).join('\n') || '—'), menu);
      }
      if (text === '🏋️ Murabbiylarni boshqarish') {
        return trainersView(chat, false);
      }
      if (text === '🛠 Tariflarni boshqarish') {
        return plansView(chat, false);
      }
    }
    if (text === '🏋️ Bugungi PT') {
      const d = todayTk();
      let q = admin.from('gym_pt').select('starts_at,member:gym_members(name,phone),trainer:gym_trainers(name)').eq('status', 'booked').gte('starts_at', `${d}T00:00:00+05:00`).lt('starts_at', `${addDays(d, 1)}T00:00:00+05:00`).order('starts_at');
      if (staff.role === 'trainer' && staff.trainer_id) q = q.eq('trainer_id', staff.trainer_id);
      const { data } = await q;
      return send(chat, '🏋️ <b>Bugungi shaxsiy treninglar</b>\n\n' + ((data || []).map((x: any) => `• ${fmtDT(x.starts_at).split(',').pop()?.trim()} — ${esc(x.member?.name)} ${esc(x.member?.phone)} (${esc(x.trainer?.name)})`).join('\n') || 'Yo\'q'), menu);
    }
  }

  // ----- a'zo tugmalari -----
  if (!m) return send(chat, 'Bu bo\'lim a\'zolar uchun. Avval ro\'yxatdan o\'ting.', menu);
  if (text === '📋 Abonementim') return send(chat, await subText(m), menu);
  if (text === '👤 Profil') {
    const tr = m.trainer_id ? (await admin.from('gym_trainers').select('name').eq('id', m.trainer_id).maybeSingle()).data : null;
    return send(chat, `👤 <b>${esc(m.name)}</b>\n📱 ${esc(m.phone)}\n🎂 ${m.birth || '—'}\n🏋️ Murabbiy: ${esc(tr?.name) || '—'}\n📅 A'zo bo'lgan: ${String(m.created_at).slice(0, 10)}\n\n${await subText(m)}`, menu);
  }
  if (text === '🎟 QR kodim') return tg('sendPhoto', { chat_id: chat, photo: `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${m.qr_code}`, caption: 'Zalga kirishda administratorga ko\'rsating. Kodni boshqalarga bermang.' });
  if (text === '✅ Keldim') {
    const { data: r } = await admin.rpc('gym_checkin', { p_member: m.id, p_src: 'bot' });
    return send(chat, r.ok ? `✅ Mashg'ulot qayd etildi. Zo'r ish! 💪${r.visits_left != null ? `\nQolgan mashg'ulot: <b>${r.visits_left}</b>` : ''}` : `⚠️ ${esc(r.error)}`, menu);
  }
  if (text === '📈 Tashriflarim') {
    const mo = todayTk().slice(0, 7);
    const { data } = await admin.from('gym_visits').select('day').eq('member_id', m.id).order('day', { ascending: false }).limit(60);
    const thisMonth = (data || []).filter((v: any) => v.day.startsWith(mo)).length;
    return send(chat, `📈 <b>Tashriflarim</b>\n\nBu oy: <b>${thisMonth}</b> marta\nJami (so'nggi 60 ta): <b>${data?.length || 0}</b>\n\nOxirgilari:\n${(data || []).slice(0, 8).map((v: any) => '• ' + v.day).join('\n') || '—'}`, menu);
  }
  if (text === '🧾 To\'lovlarim') {
    const { data } = await admin.from('gym_payments').select('amount,method,note,paid_at').eq('member_id', m.id).eq('status', 'paid').order('paid_at', { ascending: false }).limit(10);
    const debt = await debtOf(m.id);
    return send(chat, '🧾 <b>So\'nggi to\'lovlar</b>\n\n' + ((data || []).map((p: any) => `• ${fmtDT(p.paid_at)} — <b>${money(p.amount)}</b> (${esc(p.method)}) ${esc(p.note)}`).join('\n') || 'To\'lovlar yo\'q') + (debt ? `\n\n⚠️ Qarz: <b>${money(debt)}</b>` : ''), menu);
  }
  if (text === '✍️ Fikr bildirish') { await setState(chat, { mode: 'feedback' }); return send(chat, 'Fikr, taklif yoki shikoyatingizni yozing (bekor qilish: /cancel):'); }
  if (text === '💳 Tariflar') {
    const { data: pl } = await admin.from('gym_plans').select('*').eq('active', true).eq('archived', false).order('price');
    return send(chat, '💳 <b>Tariflar</b> — online to\'lash uchun tanlang:\n\n' + (pl || []).map((p: any) => `• <b>${esc(p.name)}</b> — ${money(p.price)} (${p.days} kun${p.visits ? `, ${p.visits} mashg'ulot` : ''})`).join('\n') + '\n\nNaqd to\'lov — administratorda.',
      ik((pl || []).map((p: any) => [{ text: `${p.name} · ${money(p.price)}`, callback_data: `buy:${p.id}` }])));
  }
  if (text === '📅 Jadval') {
    const { data: cl } = await admin.from('gym_classes').select('*, trainer:gym_trainers(name)').order('weekday').order('time');
    if (!cl?.length) return send(chat, 'Jadval hali kiritilmagan.', menu);
    const by: Record<number, any[]> = {}; cl.forEach((c: any) => (by[c.weekday] ||= []).push(c));
    return send(chat, '📅 <b>Dars jadvali</b>\n' + [1, 2, 3, 4, 5, 6, 0].filter(d => by[d]).map(d => `\n<b>${DAYS[d]}</b>\n` + by[d].map(c => `  ${c.time} — ${esc(c.title)}${c.trainer ? ` (${esc(c.trainer.name)})` : ''}`).join('\n')).join('\n'), menu);
  }
  if (text === '🏋️ Murabbiy') {
    const { data: tr } = await admin.from('gym_trainers').select('*').eq('active', true).eq('archived', false).order('name');
    const { data: my } = await admin.from('gym_pt').select('id,starts_at,trainer:gym_trainers(name)').eq('member_id', m.id).eq('status', 'booked').gt('starts_at', new Date().toISOString()).order('starts_at');
    let t = '🏋️ <b>Shaxsiy trening</b>\n';
    if (my?.length) t += '\nSizning yozilishlaringiz:\n' + my.map((x: any) => `• ${fmtDT(x.starts_at)} — ${esc(x.trainer.name)}`).join('\n') + '\n';
    const rows = (tr || []).map((x: any) => [{ text: `${x.name}${x.pt_price ? ' · ' + money(x.pt_price) : ''}`, callback_data: `pt:${x.id}` }]);
    (my || []).forEach((x: any) => rows.push([{ text: `❌ Bekor: ${fmtDT(x.starts_at)}`, callback_data: `ptc:${x.id}` }]));
    return send(chat, t + (tr?.length ? '\nMurabbiyni tanlang:' : '\nMurabbiylar hali kiritilmagan.'), ik(rows));
  }
  if (text === '📱 Ilova') {
    const apk = await getSetting('app_apk_url', APK_URL), pwa = await getSetting('app_pwa_url', PWA_URL);
    let have = false; try { have = (await fetch(apk, { method: 'HEAD', redirect: 'follow' })).ok; } catch { /* tarmoq xatosi */ }
    const how = '📱 <b>Redbull Gym ilovasi</b>\n\n1. APK faylni yuklab oling\n2. Ochib, «O\'rnatish» ni bosing (kerak bo\'lsa «noma\'lum manbalar»ga ruxsat bering)\n3. Telefon raqamingiz bilan kiring — kod shu botga keladi';
    if (have) {
      const r = await tg('sendDocument', { chat_id: chat, document: apk, caption: '📱 Redbull Gym — Android ilovasi (APK)' });
      return send(chat, how + `\n\nAyfon yoki APK ochilmasa, brauzerda oching va «Bosh ekranga qo'shish» ni bosing.`, ik([...(r.ok ? [] : [[{ text: '⬇️ APK yuklab olish', url: apk }]]), [{ text: '🌐 Brauzerda ochish', url: pwa }]]));
    }
    return send(chat, '📱 <b>Redbull Gym ilovasi</b>\n\nAndroid APK hali tayyor emas. Hozircha brauzer versiyasidan foydalaning va «Bosh ekranga qo\'shish» ni bosing:', ik([[{ text: '🌐 Ilovani ochish', url: pwa }]]));
  }
  if (text === '📞 Aloqa') return send(chat, esc(await getSetting('contact', 'Administrator bilan zalda bog\'laning.')), menu);
  return send(chat, 'Menyudan tanlang 👇', menu);
}

async function onCallback(cb: any) {
  const chat = cb.message.chat.id, [k, a, b, c, d] = String(cb.data).split(':');
  await tg('answerCallbackQuery', { callback_query_id: cb.id });
  const [m, staff] = [await memberByChat(chat), await staffByChat(chat)];

  // ----- xodim amallari -----
  if (['mc', 'mci', 'mcs', 'mcp', 'mcm', 'mcd', 'mcdm', 'exp', 'exc', 'kr', 'ink', 'inkv', 'pr', 'prd', 'prp', 'prx', 'mpr', 'tgt', 'kt', 'kmb', 'km', 'kb', 'kskip', 'kok', 'kno', 'kcx', 'kh', 'kcm', 'mca'].includes(k)) {
    if (!staff || !MONEY_ROLES.includes(staff.role)) return send(chat, 'Ruxsat yo\'q.');
    const menu = menuFor(staff, m);
    if (k === 'mc') return memberCard(chat, +a, staff);
    if (k === 'mca') { if (staff.role !== 'admin') return send(chat, 'Ruxsat yo\'q.'); const mm = (await admin.from('gym_members').select('archived').eq('id', +a).maybeSingle()).data; if (!mm) return; await admin.from('gym_members').update({ archived: !mm.archived }).eq('id', +a); return send(chat, mm.archived ? '♻️ Arxivdan chiqarildi.' : '🗄 Arxivga olindi.'); }
    if (k === 'exp') return kassaStart(chat, 'out');
    if (k === 'kh') return kassaHistory(chat, a);
    if (k === 'kcm') { const mm = (await admin.from('gym_members').select('id,name').eq('id', +a).maybeSingle()).data; return mm ? kassaStart(chat, 'in', mm) : undefined; }
    if (['kt', 'kmb', 'km', 'kb', 'kskip', 'kok', 'kno'].includes(k)) {
      const st = await getState(chat); if (k === 'kno') { await setState(chat, null); return send(chat, '❌ Bekor qilindi.', menu); }
      if (!st || !String(st.mode || '').startsWith('k_')) return send(chat, 'Amal eskirgan. Qaytadan boshlang.', menu);
      if (k === 'kt' && st.mode === 'k_type') {
        const t = (await admin.from('gym_tx_types').select('id,name,subtype').eq('id', +a).maybeSingle()).data; if (!t) return;
        const d = { kind: st.kind, typeId: t.id, typeName: t.name };
        if (t.subtype === 'member') { await setState(chat, { ...d, mode: 'k_member' }); return send(chat, `${esc(t.name)}: a'zoning ismi yoki telefonini yozing:`, ik([[{ text: '⏭ A\'zosiz', callback_data: 'kmb:0' }]])); }
        await setState(chat, { ...d, mode: 'k_amount' }); return send(chat, `${st.kind === 'in' ? '💰 Kirim' : '💸 Chiqim'} · ${esc(t.name)}\n\n💵 Summani yozing (masalan: <code>350000</code> yoki <code>350k</code>):`);
      }
      if (k === 'kmb' && st.mode === 'k_member') {
        const mm = +a ? (await admin.from('gym_members').select('id,name').eq('id', +a).maybeSingle()).data : null;
        await setState(chat, { ...st, mode: 'k_amount', memberId: mm?.id || null, memberName: mm?.name || null });
        return send(chat, `${mm ? '👤 ' + esc(mm.name) + '\n' : ''}💵 Summani yozing (masalan: <code>350000</code> yoki <code>350k</code>):`);
      }
      if (k === 'km' && st.mode === 'k_method') return kAfterMethod(chat, { ...st, method: a });
      if (k === 'kb' && st.mode === 'k_box') return kAfterMethod(chat, { ...st, cashboxId: +a });
      if (k === 'kskip' && st.mode === 'k_comment') return kConfirm(chat, { ...st, comment: '' });
      if (k === 'kok' && st.mode === 'k_confirm') {
        await setState(chat, null);
        const by = [cb.from?.first_name, cb.from?.last_name].filter(Boolean).join(' ') || (cb.from?.username ? '@' + cb.from.username : '');
        const { data: r, error } = await admin.rpc('gym_cash_pay', { p_kind: st.kind, p_cashbox: st.cashboxId, p_type: st.typeId, p_method: st.method, p_amount: st.amount, p_member: st.memberId || null, p_comment: st.comment || null, p_by_name: by, p_by_tg: chat });
        if (error) return send(chat, `⚠️ Kassaga yozilmadi: ${esc(error.message)}\n\n${kSummary(st)}`, menu);
        const note = r?.applied_to_debt ? `\n\n<i>${money(r.applied_to_debt)} a'zo qarziga yo'naltirildi${r.recorded ? `, ${money(r.recorded)} kassaga yozildi` : ''}.</i>` : '';
        await send(chat, `✅ <b>Kassaga yozildi</b>\n\n${kSummary(st)}${note}`, r?.id ? ik([[{ text: '↩️ Bu amalni bekor qilish', callback_data: `kcx:${r.id}` }]]) : menu);
        await notifyOthers(`${st.kind === 'in' ? '💰 Kirim' : '💸 Chiqim'}: ${esc(st.typeName)} · <b>${money(st.amount)}</b>${st.memberName ? ' · ' + esc(st.memberName) : ''}${st.comment ? ' · ' + esc(st.comment) : ''} · ${esc(by)}`, chat);
        return;
      }
      return;
    }
    if (k === 'kcx') {
      const { error } = await admin.rpc('gym_cash_cancel', { p_id: +a });
      if (error) return send(chat, `⚠️ ${esc(error.message)}`);
      await notifyOthers(`↩️ Kassa amali #${a} bekor qilindi (${esc(cb.from?.first_name || '')})`, chat);
      return send(chat, '↩️ Amal bekor qilindi.', menu);
    }
    if (k === 'exp') return send(chat, 'Chiqim turini tanlang:', ik([EXP_CATS.slice(0, 3), EXP_CATS.slice(3)].map(r => r.map(c => ({ text: c, callback_data: `exc:${EXP_CATS.indexOf(c)}` })))));
    if (k === 'exc') { await setState(chat, { mode: 'expense', cat: EXP_CATS[+a] || 'boshqa' }); return send(chat, `«${esc(EXP_CATS[+a] || 'boshqa')}» chiqimi: summa va izohni yozing. Masalan: <code>50000 may oyi</code>`); }
    if (k === 'kr') return kassaReport(chat, a, staff);
    if (k === 'ink') { await setState(chat, { mode: 'inkamt' }); return send(chat, 'Bankka topshirilayotgan naqd summani yozing (so\'mda):'); }
    if (k === 'inkv') { const x = (await admin.from('gym_inkassa').select('photo_file_id,amount,bank_date,by_name').eq('id', +a).maybeSingle()).data; if (!x?.photo_file_id) return send(chat, 'Chek rasmi yo\'q.'); const r = await tg('sendPhoto', { chat_id: chat, photo: x.photo_file_id, caption: `${fmtD(x.bank_date)} · ${money(x.amount)} · ${x.by_name || ''}` }); if (!r.ok) await tg('sendDocument', { chat_id: chat, document: x.photo_file_id }); return; }
    if (k === 'mpr') { await setState(chat, { mode: 'promise', id: +a }); return send(chat, 'To\'lov va\'dasi: sana va (ixtiyoriy) summa. Masalan: <code>25.12 100000</code>'); }
    if (k === 'pr') { const x = (await admin.from('gym_promises').select('id,amount,promise_date,member_id,member:gym_members(name,phone)').eq('id', +a).maybeSingle()).data as any; if (!x) return; const debt = await debtOf(x.member_id);
      return send(chat, `🤝 <b>${esc(x.member?.name)}</b> ${esc(x.member?.phone)}\nVa'da: ${fmtD(x.promise_date)}${x.amount ? ' · ' + money(x.amount) : ''}\nQarz: ${money(debt)}`, ik([[{ text: '✅ Bajarildi', callback_data: `prd:${x.id}` }, { text: '📅 +3 kun', callback_data: `prp:${x.id}` }], [{ text: '👤 Karta', callback_data: `mc:${x.member_id}` }, { text: '🗑 O\'chirish', callback_data: `prx:${x.id}` }]])); }
    if (k === 'prd') { await admin.from('gym_promises').update({ done: true }).eq('id', +a); return send(chat, '✅ Va\'da bajarildi deb belgilandi.'); }
    if (k === 'prp') { const x = (await admin.from('gym_promises').select('promise_date').eq('id', +a).maybeSingle()).data; if (x) await admin.from('gym_promises').update({ promise_date: addDays(x.promise_date < todayTk() ? todayTk() : x.promise_date, 3) }).eq('id', +a); return send(chat, '📅 Va\'da 3 kunga ko\'chirildi.'); }
    if (k === 'prx') { await admin.from('gym_promises').delete().eq('id', +a); return send(chat, '🗑 O\'chirildi.'); }
    if (k === 'tgt') { if (staff.role !== 'admin') return send(chat, 'Ruxsat yo\'q.'); await setState(chat, { mode: 'target' }); return send(chat, 'Oylik tushum rejasini yozing (so\'mda, 0 = o\'chirish):'); }
    if (k === 'mci') {
      const { data: r } = await admin.rpc('gym_checkin', { p_member: +a, p_src: 'staff-bot' });
      return send(chat, r.ok ? `✅ ${esc(r.name)} — qayd etildi.` : `⚠️ ${r.name ? esc(r.name) + ': ' : ''}${esc(r.error)}`);
    }
    if (k === 'mcs') {
      const { data: pl } = await admin.from('gym_plans').select('*').eq('active', true).eq('archived', false).order('price');
      return send(chat, 'Tarifni tanlang:', ik((pl || []).map((p: any) => [{ text: `${p.name} · ${money(p.price)}`, callback_data: `mcp:${a}:${p.id}` }])));
    }
    if (k === 'mcp') return send(chat, 'To\'lov usuli (to\'liq to\'lov):', ik([METHODS.map((x, i) => ({ text: x, callback_data: `mcm:${a}:${b}:${i}` }))]));
    if (k === 'mcm') {
      const { data: r, error } = await admin.rpc('gym_sell', { p_member: +a, p_plan: +b, p_method: METHODS[+c] || 'naqd' });
      if (error) return send(chat, `⚠️ ${esc(error.message)}`);
      const mem = (await admin.from('gym_members').select('name,tg_id').eq('id', +a).single()).data!;
      if (mem.tg_id) await send(mem.tg_id, `✅ Abonement faollashtirildi: <b>${r.end}</b> gacha. To'lov: ${money(r.paid)}`);
      return send(chat, `✅ ${esc(mem.name)}: abonement ${r.end} gacha. To'landi: ${money(r.paid)}`, menu);
    }
    if (k === 'mcd') {
      const debt = await debtOf(+a); if (!debt) return send(chat, 'Qarz yo\'q.');
      return send(chat, `Qarz ${money(debt)} to'liq olinsinmi? Usulni tanlang:`, ik([METHODS.map((x, i) => ({ text: x, callback_data: `mcdm:${a}:${i}` }))]));
    }
    if (k === 'mcdm') {
      const debt = await debtOf(+a); if (!debt) return send(chat, 'Qarz yo\'q.');
      const { error } = await admin.rpc('gym_pay_debt', { p_member: +a, p_amount: debt, p_method: METHODS[+b] || 'naqd' });
      if (error) return send(chat, `⚠️ ${esc(error.message)}`);
      const mem = (await admin.from('gym_members').select('name,tg_id').eq('id', +a).single()).data!;
      if (mem.tg_id) await send(mem.tg_id, `✅ Qarz to'lovi qabul qilindi: ${money(debt)}. Rahmat!`);
      return send(chat, `✅ ${esc(mem.name)}: qarz ${money(debt)} olindi.`, menu);
    }
  }

  // ----- admin amallari -----
  if (['bcs', 'pl', 'plt', 'plp', 'pln', 'tr', 'trn', 'trp', 'trt', 'cbx', 'cbn', 'cbr', 'cbf', 'xs', 'xf', 'xt', 'xm', 'xok', 'xno', 'tty', 'ttd', 'ttn', 'adn', 'adx', 'ady', 'adpin', 'arl', 'tra', 'pla'].includes(k)) {
    if (staff?.role !== 'admin') return send(chat, 'Ruxsat yo\'q.');
    if (k === 'adn' || k === 'adx' || k === 'ady' || k === 'adpin') {
      if (!(await isOwner(chat))) return send(chat, '⚠️ Adminlarni faqat asoschi boshqara oladi.');
      if (k === 'adpin') { await setState(chat, { mode: 'adpin' }); return send(chat, '🔑 <b>Ilova PIN-kodi</b>\n\nIlovaga kodsiz kirish uchun <b>telefon raqamingiz va PIN</b>ni bitta xabarda yozing:\n<code>+998976592700 123456</code>\n\nPIN 6–12 raqam. Xabaringiz xavfsizlik uchun avtomatik o\'chiriladi. Bekor qilish: /cancel'); }
      if (k === 'adn') { await setState(chat, { mode: 'adadd' }); return send(chat, '➕ Yangi adminning <b>telefon raqami</b> (u botda ro\'yxatdan o\'tgan bo\'lishi kerak) yoki <b>Telegram ID</b>\'sini yozing:'); }
      if (k === 'adx') return send(chat, `🗑 <code>${esc(a)}</code> adminlikdan olinsinmi?`, ik([[{ text: '🗑 Ha, olish', callback_data: `ady:${a}` }, { text: '↩️ Yo\'q', callback_data: 'xno' }]]));
      const owners = await ownerIds(); if (owners.includes(a)) return send(chat, '⚠️ Asoschini olib bo\'lmaydi.');
      await saveAdmins((await idList('bot_admins')).filter(x => x !== a));
      await send(+a, 'Sizning adminlik huquqingiz olib tashlandi.'); return send(chat, '🗑 Admin olib tashlandi.');
    }
    if (k === 'arl') return a[0] === 't' ? trainersView(chat, a[1] === '1') : plansView(chat, a[1] === '1');
    if (k === 'tra') { const t = (await admin.from('gym_trainers').select('archived').eq('id', +a).maybeSingle()).data; if (!t) return; await admin.from('gym_trainers').update({ archived: !t.archived }).eq('id', +a); return send(chat, t.archived ? '♻️ Murabbiy arxivdan chiqarildi.' : '🗄 Murabbiy arxivga olindi.'); }
    if (k === 'pla') { const p = (await admin.from('gym_plans').select('archived').eq('id', +a).maybeSingle()).data; if (!p) return; await admin.from('gym_plans').update({ archived: !p.archived }).eq('id', +a); return send(chat, p.archived ? '♻️ Tarif arxivdan chiqarildi.' : '🗄 Tarif arxivga olindi.'); }
    if (k === 'xs') return transferStart(chat);
    if (k === 'cbn') { await setState(chat, { mode: 'cbnew' }); return send(chat, 'Yangi kassa nomini yozing (masalan: <code>Zahira kassa</code>):'); }
    if (k === 'cbx') { const b = (await admin.from('gym_cashboxes').select('*').eq('id', +a).maybeSingle()).data; if (!b) return;
      return send(chat, `🏦 <b>${esc(b.name)}</b>${b.frozen ? ' ❄️ muzlatilgan' : ''}`, ik([[{ text: '✏️ Nomini o\'zgartirish', callback_data: `cbr:${b.id}` }, { text: b.frozen ? '☀️ Faollashtirish' : '❄️ Muzlatish', callback_data: `cbf:${b.id}` }]])); }
    if (k === 'cbr') { await setState(chat, { mode: 'cbren', id: +a }); return send(chat, 'Yangi nomni yozing:'); }
    if (k === 'cbf') { const b = (await admin.from('gym_cashboxes').select('frozen').eq('id', +a).maybeSingle()).data; if (b) await admin.from('gym_cashboxes').update({ frozen: !b.frozen }).eq('id', +a); return send(chat, b?.frozen ? '☀️ Kassa faollashtirildi.' : '❄️ Kassa muzlatildi.'); }
    if (k === 'ttn') { await setState(chat, { mode: 'ttnew' }); return send(chat, 'Yangi chiqim turi nomini yozing (masalan: <code>Reklama banner</code>):'); }
    if (k === 'tty') { const t = (await admin.from('gym_tx_types').select('id,name').eq('id', +a).maybeSingle()).data; if (!t) return;
      return send(chat, `🗑 «${esc(t.name)}» turini o'chiraymi?`, ik([[{ text: '🗑 Ha, o\'chirish', callback_data: `ttd:${t.id}` }, { text: '↩️ Yo\'q', callback_data: 'xno' }]])); }
    if (k === 'ttd') { const { error } = await admin.from('gym_tx_types').delete().eq('id', +a).eq('kind', 'out'); return send(chat, error ? '⚠️ Bu tur chiqimlarda ishlatilgan, o\'chirib bo\'lmaydi.' : '🗑 O\'chirildi.'); }
    if (k === 'xno') { await setState(chat, null); return send(chat, '❌ Bekor qilindi.'); }
    if (k === 'xf' || k === 'xt' || k === 'xm' || k === 'xok') {
      const st = await getState(chat); if (!st || !String(st.mode || '').startsWith('x_')) return send(chat, 'Amal eskirgan. Qaytadan boshlang.');
      if (k === 'xf' && st.mode === 'x_from') {
        const { data: boxes } = await admin.from('gym_cashboxes').select('id,name').eq('frozen', false).neq('id', +a).order('id'); const f = (await admin.from('gym_cashboxes').select('name').eq('id', +a).maybeSingle()).data;
        await setState(chat, { mode: 'x_to', from: +a, fromName: f?.name });
        return send(chat, 'Qaysi kassaga?', ik(rows2((boxes || []).map((b: any) => ({ text: b.name, callback_data: `xt:${b.id}` })))));
      }
      if (k === 'xt' && st.mode === 'x_to') {
        const t = (await admin.from('gym_cashboxes').select('name').eq('id', +a).maybeSingle()).data;
        const mm = ((await admin.rpc('gym_cashbox_methods', { p_cashbox: st.from })).data || {}) as Record<string, number>;
        const opts = Object.entries(mm).filter(([, v]) => v > 0);
        if (!opts.length) { await setState(chat, null); return send(chat, '⚠️ Bu kassada ko\'chiriladigan mablag\' yo\'q.'); }
        await setState(chat, { ...st, mode: 'x_method', to: +a, toName: t?.name, bals: mm });
        return send(chat, `${esc(st.fromName)} ➜ ${esc(t?.name)}

💳 Qaysi usuldagi mablag'ni ko'chiramiz?`, ik(rows2(opts.map(([n, v]) => ({ text: `${cap(n)} · ${money(v)}`, callback_data: `xm:${n}` })))));
      }
      if (k === 'xm' && st.mode === 'x_method') {
        await setState(chat, { ...st, mode: 'x_amount', method: a, bal: st.bals?.[a] || 0 });
        return send(chat, `💳 ${esc(cap(a))} · mavjud: <b>${money(st.bals?.[a] || 0)}</b>

💵 Summani yozing:`);
      }
      if (k === 'xok' && st.mode === 'x_confirm') {
        await setState(chat, null);
        const { error } = await admin.rpc('gym_cash_transfer', { p_from: st.from, p_to: st.to, p_method: st.method, p_amount: st.amount, p_comment: null, p_by_name: 'Bot' });
        return send(chat, error ? `⚠️ ${esc(error.message)}` : `✅ Ko'chirildi: ${money(st.amount)} (${esc(st.fromName)} ➜ ${esc(st.toName)})`);
      }
      return;
    }
    if (k === 'trn') { await setState(chat, { mode: 'newtrainer' }); return send(chat, 'Murabbiy ismi va PT narxini yozing: <code>Ali Valiyev 150000</code>'); }
    if (k === 'tr') { const t = (await admin.from('gym_trainers').select('*').eq('id', +a).maybeSingle()).data; if (!t) return;
      return send(chat, `<b>${esc(t.name)}</b>\nPT narxi: ${money(t.pt_price)}\nHolat: ${t.active ? '🟢 faol' : '⚪️ o\'chirilgan'}`, ik([[{ text: '💰 Narxni o\'zgartirish', callback_data: `trp:${t.id}` }, { text: t.active ? '⏸ O\'chirish' : '▶️ Yoqish', callback_data: `trt:${t.id}` }], [{ text: t.archived ? '♻️ Arxivdan chiqarish' : '🗄 Arxivga olish', callback_data: `tra:${t.id}` }]])); }
    if (k === 'trp') { await setState(chat, { mode: 'trprice', id: +a }); return send(chat, 'Yangi PT narxini yozing (so\'mda):'); }
    if (k === 'trt') { const t = (await admin.from('gym_trainers').select('active').eq('id', +a).maybeSingle()).data; if (t) await admin.from('gym_trainers').update({ active: !t.active }).eq('id', +a); return send(chat, t?.active ? '⏸ Murabbiy o\'chirildi.' : '▶️ Murabbiy yoqildi.'); }
    if (k === 'pln') { await setState(chat, { mode: 'newplan' }); return send(chat, 'Yangi tarif: <code>Oylik 300000 30</code> (nomi, narx, kun):'); }
    if (k === 'pl') { const p = (await admin.from('gym_plans').select('*').eq('id', +a).maybeSingle()).data; if (!p) return;
      return send(chat, `<b>${esc(p.name)}</b>\nNarx: ${money(p.price)} · ${p.days} kun\nHolat: ${p.active ? '🟢 faol' : '⚪️ o\'chirilgan'}`, ik([[{ text: '💰 Narxni o\'zgartirish', callback_data: `plp:${p.id}` }, { text: p.active ? '⏸ O\'chirish' : '▶️ Yoqish', callback_data: `plt:${p.id}` }], [{ text: p.archived ? '♻️ Arxivdan chiqarish' : '🗄 Arxivga olish', callback_data: `pla:${p.id}` }]])); }
    if (k === 'plp') { await setState(chat, { mode: 'planprice', id: +a }); return send(chat, 'Yangi narxni yozing (so\'mda):'); }
    if (k === 'plt') { const p = (await admin.from('gym_plans').select('active').eq('id', +a).maybeSingle()).data; if (p) await admin.from('gym_plans').update({ active: !p.active }).eq('id', +a); return send(chat, p?.active ? '⏸ Tarif o\'chirildi.' : '▶️ Tarif yoqildi.'); }
    if (k === 'bcs') {
      const st = await getState(chat); await setState(chat, null);
      if (a === 'no' || st?.mode !== 'bcast_ok') return send(chat, 'Bekor qilindi.');
      let q = admin.from('gym_members_v').select('tg_id,status').eq('archived', false).not('tg_id', 'is', null);
      if (a === 'act') q = q.eq('status', 'faol'); if (a === 'exp') q = q.neq('status', 'faol');
      const { data } = await q; let ok = 0;
      for (const x of data || []) { const r = await send(x.tg_id, st.text); if (r.ok) ok++; await sleep(60); }
      return send(chat, `✅ Yuborildi: ${ok} / ${data?.length || 0}`);
    }
  }

  // ----- a'zo amallari -----
  if (!m) return;
  const menu = menuFor(staff, m);
  if (k === 'buy') {
    const r = await payButtons(m.id, +a);
    if (!r || !r.row.length) return send(chat, 'Online to\'lov hozircha ulanmagan. Administratorga murojaat qiling.');
    return send(chat, `<b>${esc(r.pl.name)}</b> — ${money(r.pl.price)}\nTo'lovdan so'ng abonement avtomatik faollashadi.`, ik([r.row]));
  }
  if (k === 'pt' && !b) {
    const d0 = todayTk(); const rows = []; for (let i = 0; i < 7; i++) { const dd = addDays(d0, i); rows.push({ text: `${dd.slice(5)} ${DAYS[new Date(dd + 'T00:00:00Z').getUTCDay()].slice(0, 3)}`, callback_data: `pt:${a}:${dd}` }); }
    return send(chat, 'Kunni tanlang:', ik([rows.slice(0, 4), rows.slice(4)]));
  }
  if (k === 'pt' && b && !c) {
    const { data: taken } = await admin.from('gym_pt').select('starts_at').eq('trainer_id', +a).eq('status', 'booked').gte('starts_at', `${b}T00:00:00+05:00`).lt('starts_at', `${addDays(b, 1)}T00:00:00+05:00`);
    const busy = new Set((taken || []).map((x: any) => new Date(new Date(x.starts_at).getTime() + 5 * 3600e3).toISOString().slice(11, 13)));
    const now = Date.now(), btn = [];
    for (let h = 7; h <= 21; h++) { const hh = String(h).padStart(2, '0'); if (!busy.has(hh) && new Date(`${b}T${hh}:00:00+05:00`).getTime() > now) btn.push({ text: `${hh}:00`, callback_data: `pt:${a}:${b}:${hh}` }); }
    if (!btn.length) return send(chat, 'Bu kunda bo\'sh vaqt yo\'q. Boshqa kunni tanlang.');
    const rows = []; for (let i = 0; i < btn.length; i += 4) rows.push(btn.slice(i, i + 4));
    return send(chat, `${b} — bo'sh vaqtlar:`, ik(rows));
  }
  if (k === 'pt' && c) {
    const at = new Date(`${b}T${c}:00:00+05:00`);
    if (isNaN(+at) || +at < Date.now()) return send(chat, 'Vaqt noto\'g\'ri.');
    const { error } = await admin.from('gym_pt').insert({ member_id: m.id, trainer_id: +a, starts_at: at.toISOString() });
    if (error) return send(chat, 'Bu vaqt band bo\'lib qoldi. Boshqasini tanlang.');
    const tr = (await admin.from('gym_trainers').select('name,tg_id').eq('id', +a).single()).data!;
    if (tr.tg_id) await send(tr.tg_id, `🏋️ Yangi yozilish: <b>${esc(m.name)}</b> — ${fmtDT(at.toISOString())}`);
    await notifyAdmin(`🏋️ PT: ${esc(m.name)} → ${esc(tr.name)}, ${fmtDT(at.toISOString())}`);
    return send(chat, `✅ Yozildingiz: <b>${esc(tr.name)}</b>, ${fmtDT(at.toISOString())}`, menu);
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
