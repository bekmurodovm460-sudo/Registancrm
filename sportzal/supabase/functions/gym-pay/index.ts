// Online to'lov: Payme (JSON-RPC Merchant API) va Click (Shop API: prepare/complete).
// Manzillar:  <functions_url>/gym-pay/payme   ·   <functions_url>/gym-pay/click
// To'lov muvaffaqiyatli bo'lsa abonement gym_sell orqali avtomatik faollashadi.
import { crypto as std } from 'jsr:@std/crypto@1';
import { admin, esc, getSecret, money, notifyAdmin, send } from '../_shared/common.ts';

const J = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'Content-Type': 'application/json' } });
const md5 = async (s: string) => [...new Uint8Array(await std.subtle.digest('MD5', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
const safeEq = (a: string, b: string) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };

async function fulfil(payId: number) {
  const { data: p } = await admin.from('gym_payments').select('*').eq('id', payId).single();
  const { data: r, error } = await admin.rpc('gym_sell', { p_member: p.member_id, p_plan: p.plan_id, p_method: 'online', p_payment: payId });
  if (error) throw error;
  const { data: m } = await admin.from('gym_members').select('name,tg_id').eq('id', p.member_id).single();
  if (m?.tg_id) await send(m.tg_id, `✅ To'lov qabul qilindi (${money(p.amount)}). Abonement <b>${r.end}</b> gacha faol.`);
  await notifyAdmin(`💳 Online to'lov: <b>${esc(m?.name)}</b> — ${money(p.amount)} (${p.provider})`);
}

// ---------------- Payme ----------------
const perr = (id: unknown, code: number, uz: string, data?: string) => J({ jsonrpc: '2.0', id, error: { code, message: { uz, ru: uz, en: uz }, data } });
const PAYME_TIMEOUT = 12 * 3600e3;

async function payme(req: Request) {
  const body = await req.json().catch(() => ({})); const id = body.id;
  const key = await getSecret('payme_key');
  const auth = req.headers.get('authorization') || '';
  if (!key || !safeEq(auth, 'Basic ' + btoa('Paycom:' + key))) return perr(id, -32504, 'Avtorizatsiya xatosi');
  const p = body.params || {};
  const byTx = async () => (await admin.from('gym_payments').select('*').eq('provider', 'payme').eq('provider_tx', p.id).maybeSingle()).data;
  const byAcc = async () => { const n = Number(p.account?.payment_id); return Number.isFinite(n) ? (await admin.from('gym_payments').select('*').eq('id', n).maybeSingle()).data : null; };
  const checks = (pay: any) => !pay || pay.status === 'cancelled' && !pay.provider_tx ? perr(id, -31050, 'To\'lov topilmadi', 'payment_id')
    : p.amount !== pay.amount * 100 ? perr(id, -31001, 'Summa noto\'g\'ri') : null;
  const view = (x: any) => ({ create_time: x.provider_time, perform_time: x.p_perform_time || 0, cancel_time: x.p_cancel_time || 0, transaction: String(x.id), state: x.p_state, reason: x.p_reason ?? null });

  switch (body.method) {
    case 'CheckPerformTransaction': {
      const pay = await byAcc(); const e = checks(pay); if (e) return e;
      if (pay.status !== 'pending' || pay.provider_tx) return perr(id, -31051, 'To\'lov band yoki to\'langan', 'payment_id');
      return J({ jsonrpc: '2.0', id, result: { allow: true } });
    }
    case 'CreateTransaction': {
      const ex = await byTx();
      if (ex) {
        if (ex.p_state !== 1) return perr(id, -31008, 'Amalni bajarib bo\'lmaydi');
        if (Date.now() - ex.provider_time > PAYME_TIMEOUT) { await admin.from('gym_payments').update({ p_state: -1, p_reason: 4, status: 'cancelled', p_cancel_time: Date.now() }).eq('id', ex.id); return perr(id, -31008, 'Vaqt tugadi'); }
        return J({ jsonrpc: '2.0', id, result: { create_time: ex.provider_time, transaction: String(ex.id), state: 1 } });
      }
      const pay = await byAcc(); const e = checks(pay); if (e) return e;
      if (pay.status !== 'pending' || pay.provider_tx) return perr(id, -31051, 'To\'lov band yoki to\'langan', 'payment_id');
      const { data: up } = await admin.from('gym_payments').update({ provider: 'payme', provider_tx: p.id, provider_time: p.time, p_state: 1 }).eq('id', pay.id).is('provider_tx', null).select('id');
      if (!up?.length) return perr(id, -31051, 'To\'lov band', 'payment_id');
      return J({ jsonrpc: '2.0', id, result: { create_time: p.time, transaction: String(pay.id), state: 1 } });
    }
    case 'PerformTransaction': {
      const x = await byTx(); if (!x) return perr(id, -31003, 'Tranzaksiya topilmadi');
      if (x.p_state === 2) return J({ jsonrpc: '2.0', id, result: { transaction: String(x.id), perform_time: x.p_perform_time, state: 2 } });
      if (x.p_state !== 1) return perr(id, -31008, 'Amalni bajarib bo\'lmaydi');
      if (Date.now() - x.provider_time > PAYME_TIMEOUT) { await admin.from('gym_payments').update({ p_state: -1, p_reason: 4, status: 'cancelled', p_cancel_time: Date.now() }).eq('id', x.id); return perr(id, -31008, 'Vaqt tugadi'); }
      const t = Date.now();
      const { data: claimed } = await admin.from('gym_payments').update({ p_state: 2, p_perform_time: t }).eq('id', x.id).eq('p_state', 1).select('id');
      if (!claimed?.length) return perr(id, -31008, 'Amalni bajarib bo\'lmaydi');
      try { await fulfil(x.id); } catch (e) { console.error('fulfil', e); await admin.from('gym_payments').update({ p_state: 1, p_perform_time: null }).eq('id', x.id); return perr(id, -32400, 'Ichki xato'); }
      return J({ jsonrpc: '2.0', id, result: { transaction: String(x.id), perform_time: t, state: 2 } });
    }
    case 'CancelTransaction': {
      const x = await byTx(); if (!x) return perr(id, -31003, 'Tranzaksiya topilmadi');
      if (x.p_state === 2) return perr(id, -31007, 'Xizmat ko\'rsatilgan, bekor qilib bo\'lmaydi'); // qaytarish — kassadan qo'lda
      if (x.p_state === 1) { await admin.from('gym_payments').update({ p_state: -1, p_reason: p.reason, p_cancel_time: Date.now(), status: 'cancelled' }).eq('id', x.id); }
      const y = await byTx(); return J({ jsonrpc: '2.0', id, result: { transaction: String(y.id), cancel_time: y.p_cancel_time, state: y.p_state } });
    }
    case 'CheckTransaction': {
      const x = await byTx(); if (!x) return perr(id, -31003, 'Tranzaksiya topilmadi');
      return J({ jsonrpc: '2.0', id, result: view(x) });
    }
    case 'GetStatement': {
      const { data } = await admin.from('gym_payments').select('*').eq('provider', 'payme').gte('provider_time', p.from).lte('provider_time', p.to).not('p_state', 'is', null);
      return J({ jsonrpc: '2.0', id, result: { transactions: (data || []).map(x => ({ id: x.provider_tx, time: x.provider_time, amount: x.amount * 100, account: { payment_id: String(x.id) }, ...view(x) })) } });
    }
    default: return perr(id, -32601, 'Metod topilmadi');
  }
}

// ---------------- Click ----------------
async function click(req: Request) {
  const f = Object.fromEntries((await req.formData()).entries()) as Record<string, string>;
  const secret = await getSecret('click_secret_key'), sid = await getSecret('click_service_id');
  const base = { click_trans_id: f.click_trans_id, merchant_trans_id: f.merchant_trans_id };
  const fail = (error: number, note: string) => J({ ...base, error, error_note: note });
  if (!secret || f.service_id !== sid) return fail(-1, 'SIGN CHECK FAILED!');
  const action = f.action;
  const sign = await md5(f.click_trans_id + f.service_id + secret + f.merchant_trans_id + (action === '1' ? f.merchant_prepare_id : '') + f.amount + action + f.sign_time);
  if (!safeEq(sign, String(f.sign_string))) return fail(-1, 'SIGN CHECK FAILED!');
  const n = Number(f.merchant_trans_id);
  const { data: p } = Number.isFinite(n) ? await admin.from('gym_payments').select('*').eq('id', n).maybeSingle() : { data: null };
  if (!p) return fail(-5, 'User not found');
  if (Number(f.amount) !== p.amount) return fail(-2, 'Incorrect parameter amount');
  if (action === '0') { // prepare
    if (p.status === 'paid') return fail(-4, 'Already paid');
    if (p.status === 'cancelled') return fail(-9, 'Transaction cancelled');
    await admin.from('gym_payments').update({ provider: 'click', provider_tx: f.click_trans_id }).eq('id', p.id).eq('status', 'pending');
    return J({ ...base, merchant_prepare_id: p.id, error: 0, error_note: 'Success' });
  }
  if (action === '1') { // complete
    if (String(f.merchant_prepare_id) !== String(p.id) || p.provider !== 'click' || p.provider_tx !== f.click_trans_id) return fail(-6, 'Transaction does not exist');
    if (p.status === 'paid') return fail(-4, 'Already paid');
    if (p.status === 'cancelled') return fail(-9, 'Transaction cancelled');
    if (Number(f.error) < 0) { await admin.from('gym_payments').update({ status: 'cancelled' }).eq('id', p.id); return fail(-9, 'Transaction cancelled'); }
    try { await fulfil(p.id); } catch (e) { console.error('fulfil', e); return fail(-7, 'Failed to update user'); }
    return J({ ...base, merchant_confirm_id: p.id, error: 0, error_note: 'Success' });
  }
  return fail(-3, 'Action not found');
}

Deno.serve(async req => {
  const path = new URL(req.url).pathname;
  try {
    if (path.endsWith('/payme')) return await payme(req);
    if (path.endsWith('/click')) return await click(req);
  } catch (e) { console.error('gym-pay', e); }
  return new Response('not found', { status: 404 });
});
