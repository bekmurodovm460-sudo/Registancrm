// CRM uchun server amallari (xodim JWT bilan) va soatlik cron
//  setup · status · save_pay · broadcast · debt_remind · cron
import { addDays, admin, callerStaff, cors, esc, fmtDT, getSecret, json, money, send, sleep, tg, todayTk, webhookSecret } from '../_shared/common.ts';

const ROLES: Record<string, string[]> = {
  setup: ['admin'], status: ['admin'], save_pay: ['admin'], broadcast: ['admin', 'operator'], debt_remind: ['admin', 'operator', 'kassir']
};
const PAY_KEYS = ['payme_merchant_id', 'payme_key', 'payme_test', 'click_service_id', 'click_merchant_id', 'click_secret_key'];

async function runCron() {
  const out = { expiring: 0, pt: 0 };
  const today = todayTk();
  const { data: subs } = await admin.from('gym_subs').select('id,member_id,end_date,notified,member:gym_members(tg_id,name)')
    .lt('notified', 2).lte('end_date', addDays(today, 3)).gte('end_date', today);
  for (const s of subs || []) {
    const mem = s.member as any; if (!mem?.tg_id) continue;
    const { count } = await admin.from('gym_subs').select('id', { count: 'exact', head: true }).eq('member_id', s.member_id).gt('end_date', s.end_date);
    if (count) { await admin.from('gym_subs').update({ notified: 2 }).eq('id', s.id); continue; }
    const left = Math.round((new Date(s.end_date).getTime() - new Date(today).getTime()) / 864e5);
    if (left === 0 || s.notified === 0) {
      await send(mem.tg_id, left === 0 ? `⏰ <b>${esc(mem.name)}</b>, abonementingiz bugun tugaydi.` : `⏰ <b>${esc(mem.name)}</b>, abonementingiz ${left} kundan so'ng (${s.end_date}) tugaydi.`);
      await admin.from('gym_subs').update({ notified: left === 0 ? 2 : 1 }).eq('id', s.id); out.expiring++; await sleep(40);
    }
  }
  const { data: pts } = await admin.from('gym_pt').select('id,starts_at,member:gym_members(tg_id,name),trainer:gym_trainers(tg_id,name)')
    .eq('status', 'booked').eq('reminded', false).gt('starts_at', new Date().toISOString()).lte('starts_at', new Date(Date.now() + 90 * 60000).toISOString());
  for (const p of pts || []) {
    await admin.from('gym_pt').update({ reminded: true }).eq('id', p.id);
    const m = p.member as any, t = p.trainer as any;
    if (m?.tg_id) await send(m.tg_id, `🏋️ Eslatma: ${fmtDT(p.starts_at)} da <b>${esc(t.name)}</b> bilan mashg'ulotingiz bor.`);
    if (t?.tg_id) await send(t.tg_id, `🏋️ Eslatma: ${fmtDT(p.starts_at)} — <b>${esc(m.name)}</b>.`);
    out.pt++;
  }
  return out;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action as string;
    if (action === 'cron') {
      const s = await getSecret('cron_secret');
      if (!s || req.headers.get('x-cron-secret') !== s) return json({ error: 'forbidden' }, 403);
      return json(await runCron());
    }
    const staff = await callerStaff(req);
    if (!staff || !ROLES[action]?.includes(staff.role)) return json({ error: 'Ruxsat yo\'q' }, 403);

    if (action === 'status') {
      const t = await getSecret('telegram_bot_token'); const me = t ? await tg('getMe', {}, t) : null;
      const wh = t ? await tg('getWebhookInfo', {}, t) : null;
      const sec: Record<string, boolean> = {};
      for (const k of PAY_KEYS) sec[k] = !!(await getSecret(k));
      return json({ bot: me?.ok ? me.result.username : null, webhook: wh?.result?.url || null, admin_chat: !!(await getSecret('telegram_admin_chat_id')), pay: sec });
    }
    if (action === 'setup') {
      const token = String(body.token || '').trim();
      if (!/^\d+:[\w-]{30,}$/.test(token)) return json({ error: 'Token noto\'g\'ri' }, 400);
      const me = await tg('getMe', {}, token); if (!me.ok) return json({ error: 'Telegram tokenni rad etdi' }, 400);
      const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/gym-bot`;
      const r = await tg('setWebhook', { url, secret_token: await webhookSecret(token), allowed_updates: ['message', 'callback_query'] }, token);
      if (!r.ok) return json({ error: r.description || 'Webhook o\'rnatilmadi' }, 400);
      await admin.from('gym_secrets').upsert([{ key: 'telegram_bot_token', value: token }, ...(body.admin_chat ? [{ key: 'telegram_admin_chat_id', value: String(body.admin_chat).trim() }] : [])]);
      return json({ ok: true, bot: me.result.username });
    }
    if (action === 'save_pay') {
      const rows = PAY_KEYS.filter(k => typeof body[k] === 'string' && body[k].trim()).map(k => ({ key: k, value: body[k].trim() }));
      if (rows.length) await admin.from('gym_secrets').upsert(rows);
      return json({ ok: true, saved: rows.length });
    }
    if (action === 'broadcast') {
      const text = String(body.text || '').trim(); if (!text) return json({ error: 'Matn bo\'sh' }, 400);
      let q = admin.from('gym_members_v').select('tg_id,status').eq('archived', false).not('tg_id', 'is', null);
      if (body.audience === 'faol' || body.audience === 'tugagan') q = q.eq('status', body.audience);
      const { data } = await q; let sent = 0;
      for (const r of data || []) { if ((await send(r.tg_id, esc(text))).ok) sent++; await sleep(50); }
      return json({ sent, total: data?.length || 0 });
    }
    if (action === 'debt_remind') {
      const { data } = await admin.from('gym_debts_v').select('tg_id,debt,name').not('tg_id', 'is', null);
      let sent = 0;
      for (const d of data || []) { if ((await send(d.tg_id, `💳 <b>${esc(d.name)}</b>, abonement bo'yicha qarzingiz: <b>${money(d.debt)}</b>. Iltimos, kassada yoki botdagi «💳 Tariflar» orqali to'lang.`)).ok) sent++; await sleep(50); }
      return json({ sent, total: data?.length || 0 });
    }
    return json({ error: 'Noma\'lum amal' }, 400);
  } catch (e) { console.error('gym-admin', e); return json({ error: 'Server xatosi' }, 500); }
});
