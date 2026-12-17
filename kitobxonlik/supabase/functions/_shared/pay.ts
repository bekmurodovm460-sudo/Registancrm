// =========================================================
//  💳 Onlayn to'lov (Click / Payme — Telegram Payments orqali), 🎟 promokod, 👥 referal
//  Provayder tokeni: @BotFather → bot → Payments → Click yoki Payme → token (CRM → Sozlamalar)
// =========================================================
import { admin, DEFAULT_MEMBERSHIP, getSecret, getSetting, money, notifyStaff, send, tg } from './common.ts';
import type { Membership } from './common.ts';

export type MembershipX = Membership & { refDays?: number; refFriendPct?: number; refPoints?: number };
export const msGet = async () => ({ refDays: 7, refFriendPct: 10, refPoints: 20, ...(await getSetting<MembershipX>('membership', DEFAULT_MEMBERSHIP)) }) as Required<MembershipX>;
export const onlineReady = async () => !!(await getSecret('tg_payment_token'));

/** Promokodni tekshirish (faol, muddati o'tmagan, limiti tugamagan) */
export async function promoFind(raw: string) {
  const code = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (code.length < 3) return { ok: false as const, error: 'Promokodni to‘liq yozing' };
  const { data: p } = await admin.from('ka_promos').select('*').eq('code', code).maybeSingle();
  if (!p || !p.active) return { ok: false as const, error: '❌ Bunday promokod yo‘q' };
  if (p.until && new Date(p.until + 'T23:59:59+05:00') < new Date()) return { ok: false as const, error: '⌛ Promokod muddati tugagan' };
  if (p.max_uses != null && p.used >= p.max_uses) return { ok: false as const, error: '🚫 Promokod limiti tugagan' };
  return { ok: true as const, code, percent: Number(p.percent) || 0, daysBonus: Number(p.days_bonus) || 0 };
}

async function hasPaid(memberId: number) {
  const { count } = await admin.from('ka_payments').select('id', { count: 'exact', head: true }).eq('member_id', memberId).eq('status', 'Tasdiqlandi').gt('amount', 0);
  return (count || 0) > 0;
}

/** A'zolik narxi: promokod yoki (birinchi to'lovda) taklif qilingan do'st chegirmasi — qaysi biri katta bo'lsa */
export async function quote(member: any, promoCode?: string) {
  const ms = await msGet();
  let pct = 0, bonus = 0, why = '', code: string | null = null;
  if (promoCode) {
    const p = await promoFind(promoCode);
    if (!p.ok) return { ok: false as const, error: p.error };
    pct = p.percent; bonus = p.daysBonus; code = p.code; why = `🎟 ${p.code}`;
  }
  if (member.referred_by && ms.refFriendPct > pct && !(await hasPaid(member.id))) { pct = ms.refFriendPct; why = '👥 Do‘st taklifi chegirmasi'; code = code && bonus ? code : null; }
  const amount = Math.max(0, Math.round(ms.price * (100 - pct) / 100 / 100) * 100);
  return { ok: true as const, price: ms.price, amount, pct, days: ms.days + bonus, bonus, promo: code, why, enabled: ms.enabled };
}

/** Telegram to'lov havolasi (Mini App: openInvoice; bot: shu havola yoki sendInvoice) */
export async function invoiceLink(member: any, promoCode?: string) {
  const token = await getSecret('tg_payment_token');
  if (!token) return { ok: false as const, error: 'Onlayn to‘lov hali ulanmagan — kartaga o‘tkazib, chekni yuboring' };
  const q = await quote(member, promoCode);
  if (!q.ok) return q;
  if (q.amount <= 0) {
    // 100% promokod — to'lovsiz faollashtiramiz
    await admin.from('ka_payments').insert({ member_id: member.id, amount: 0, days: q.days, method: 'boshqa', status: 'Tasdiqlandi', promo_code: q.promo, note: `Promokod ${q.promo}`, created_by: null });
    return { ok: true as const, free: true, days: q.days };
  }
  const payload = JSON.stringify({ t: 'ms', m: member.id, a: q.amount, d: q.days, p: q.promo || undefined });
  const r = await tg('createInvoiceLink', {
    title: `A’zolik — ${q.days} kun`.slice(0, 32),
    description: `Kitobxonlik Akademiyasi: barcha 🔒 kitoblar, testlar va guruhlar ${q.days} kun davomida.${q.pct ? ` Chegirma ${q.pct}% (${q.why}).` : ''}`.slice(0, 255),
    payload, provider_token: token, currency: 'UZS',
    prices: [{ label: `A’zolik ${q.days} kun`, amount: q.amount * 100 }],
    need_phone_number: false
  });
  if (!r.ok) return { ok: false as const, error: `To‘lov oynasini ochib bo‘lmadi: ${r.description || ''}` };
  return { ...q, ok: true as const, link: r.result as string };
}

/** Bot: to'lovdan oldingi tekshiruv (10 soniya ichida javob berish shart) */
export async function onPreCheckout(q: any) {
  let err = '';
  try {
    const p = JSON.parse(q.invoice_payload || '{}');
    const { data: m } = await admin.from('ka_members').select('id,tg_user_id,status').eq('id', Number(p.m)).maybeSingle();
    if (p.t !== 'ms' || !m) err = 'A’zo topilmadi';
    else if (m.tg_user_id !== q.from.id) err = 'Bu to‘lov boshqa foydalanuvchi uchun';
    else if (q.currency !== 'UZS' || Number(q.total_amount) !== Number(p.a) * 100) err = 'Narx o‘zgargan — qaytadan oching';
    else if (p.p) { const pr = await promoFind(p.p); if (!pr.ok) err = pr.error; }
  } catch (_) { err = 'Noto‘g‘ri to‘lov'; }
  await tg('answerPreCheckoutQuery', err ? { pre_checkout_query_id: q.id, ok: false, error_message: err } : { pre_checkout_query_id: q.id, ok: true });
}

/** Bot: to'lov muvaffaqiyatli — a'zolik avtomatik uzaytiriladi (ka_payment_apply triggeri) */
export async function onPaid(chatId: number, sp: any) {
  const p = JSON.parse(sp.invoice_payload || '{}');
  const amount = Math.round(Number(sp.total_amount) / 100);
  const { error } = await admin.from('ka_payments').insert({
    member_id: Number(p.m), amount, days: Number(p.d) || 30, method: 'onlayn', status: 'Tasdiqlandi', promo_code: p.p || null,
    charge_id: sp.telegram_payment_charge_id, note: `Click/Payme · ${String(sp.provider_payment_charge_id || '').slice(0, 60)}`, created_by: null
  });
  if (error && !/duplicate|unique/i.test(error.message)) { console.error('onPaid', error); await notifyStaff(`⚠️ Onlayn to‘lov yozilmadi! Charge: <code>${sp.telegram_payment_charge_id}</code>\n${error.message}`, ['admin', 'kassir']); }
  const { data: m } = await admin.from('ka_members').select('full_name,paid_until').eq('id', Number(p.m)).maybeSingle();
  await send(chatId, `✅ <b>To‘lov qabul qilindi!</b> ${money(amount)}\n💳 A’zolik faol: <b>${m?.paid_until ? new Date(m.paid_until).toLocaleDateString('uz-UZ', { timeZone: 'Asia/Tashkent' }) : '—'}</b> gacha.\n\nRahmat! Endi barcha 🔒 kitob va testlar ochiq. 📚`);
  await notifyStaff(`💳 Onlayn to‘lov: <b>${m?.full_name || ''}</b> · ${money(amount)} · ${Number(p.d) || 30} kun${p.p ? ` · 🎟 ${p.p}` : ''}`, ['admin', 'kassir']);
}

/** 👥 Referal: havola va natijalar */
export async function refInfo(member: any) {
  const [bot, ms, { data: inv }, { data: bonus }] = await Promise.all([
    getSetting<string>('botUsername', ''), msGet(),
    admin.from('ka_members').select('id,full_name,created_at').eq('referred_by', member.id).order('created_at', { ascending: false }).limit(50),
    admin.from('ka_payments').select('days').eq('member_id', member.id).eq('method', 'bonus')
  ]);
  const ids = (inv || []).map(x => x.id);
  const { data: paid } = ids.length ? await admin.from('ka_payments').select('member_id').in('member_id', ids).eq('status', 'Tasdiqlandi').gt('amount', 0) : { data: [] as any[] };
  const ps = new Set((paid || []).map(x => x.member_id));
  return {
    link: bot ? `https://t.me/${bot}?start=r_${member.id}` : '',
    invited: (inv || []).length, paid: ps.size, bonusDays: (bonus || []).reduce((s, x) => s + (x.days || 0), 0),
    friends: (inv || []).slice(0, 20).map(x => ({ name: String(x.full_name || '').split(' ').slice(0, 2).join(' '), at: x.created_at, paid: ps.has(x.id) })),
    refDays: ms.refDays, friendPct: ms.refFriendPct, refPoints: ms.refPoints, membership: ms.enabled
  };
}

/** Yangi a'zo taklif orqali kelganda: taklif qilganga ball va xabar */
export async function refJoined(newMember: any) {
  if (!newMember.referred_by) return;
  const ms = await msGet();
  const { data: r } = await admin.from('ka_members').select('id,chat_id').eq('id', newMember.referred_by).maybeSingle();
  if (!r) return;
  if (ms.refPoints > 0) await admin.from('ka_completions').insert({ member_id: r.id, kind: 'referral', title: `👥 Do‘st taklif qilindi: ${newMember.full_name}`, points: ms.refPoints, ref: `ref:${newMember.id}` });
  if (r.chat_id) await send(r.chat_id, `🎉 Do‘stingiz <b>${newMember.full_name}</b> sizning havolangiz orqali akademiyaga qo‘shildi!${ms.refPoints > 0 ? `\n⭐ +${ms.refPoints} ball` : ''}${ms.enabled && ms.refDays > 0 ? `\n🎁 U a’zolikni to‘lasa — sizga <b>+${ms.refDays} kun</b> bepul a’zolik.` : ''}`).catch(() => {});
}
