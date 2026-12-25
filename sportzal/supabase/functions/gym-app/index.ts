// A'zolar uchun mobil ilova API'si (Android/PWA).
// Kirish: telefon → botga 6 xonali kod → token. Barcha amallar a'zoning o'z ma'lumotlari bilan cheklangan.
//  code · login · logout · me · checkin · plans · buy · classes · trainers · pt_my · pt_slots · pt_book · pt_cancel · payments · visits · feedback
import { addDays, admin, cors, esc, fmtDT, getSecret, json, money, notifyAdmin, payLink, send, sha256Hex, todayTk } from '../_shared/common.ts';

const normPhone = (p: string) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? '+' + (d.length === 9 ? '998' + d : d) : null; };
const rand = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const SESSION_DAYS = 60;

async function memberOf(req: Request) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!t) return null;
  const { data: s } = await admin.from('gym_app_sessions').select('member_id,expires_at').eq('token_hash', await sha256Hex('app:' + t)).maybeSingle();
  if (!s || new Date(s.expires_at) < new Date()) return null;
  return (await admin.from('gym_members_v').select('*').eq('id', s.member_id).maybeSingle()).data;
}
// Admin: tg_id si gym_secrets.bot_admins da yoki admin roldagi xodimning tg_user_id si bilan mos
async function isAdminMember(m: any) {
  if (!m?.tg_id) return false;
  if ((await getSecret('bot_admins')).split(',').map(x => x.trim()).includes(String(m.tg_id))) return true;
  return !!(await admin.from('gym_staff').select('id').eq('tg_user_id', m.tg_id).eq('role', 'admin').maybeSingle()).data;
}
const int = (v: unknown, max = 1e9) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= max ? n : null; };
const debtOf = async (id: number) => (await admin.from('gym_debts_v').select('debt').eq('member_id', id).maybeSingle()).data?.debt || 0;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    const action = String(b.action || '');

    // ---------- kirish ----------
    if (action === 'code') {
      const phone = normPhone(b.phone); if (!phone) return json({ error: 'Telefon raqami noto\'g\'ri' }, 400);
      const generic = { ok: true, message: 'Agar raqam botda ro\'yxatdan o\'tgan bo\'lsa, kod Telegram\'ga yuborildi.' };
      const { data: m } = await admin.from('gym_members').select('id,name,tg_id').eq('phone', phone).maybeSingle();
      if (!m?.tg_id) return json(generic);
      const { data: ex } = await admin.from('gym_app_codes').select('*').eq('phone', phone).maybeSingle();
      const now = Date.now();
      if (ex) {
        if (now - new Date(ex.window_start).getTime() < 3600e3 && ex.sent_count >= 5) return json(generic);
        if (now - (new Date(ex.expires_at).getTime() - 5 * 60e3) < 30e3) return json({ error: '30 soniyadan so\'ng qayta urining' }, 429);
      }
      const code = String(new Uint32Array(crypto.getRandomValues(new Uint32Array(1)))[0] % 1000000).padStart(6, '0');
      const fresh = !ex || now - new Date(ex.window_start).getTime() >= 3600e3;
      await admin.from('gym_app_codes').upsert({ phone, code_hash: await sha256Hex(`code:${phone}:${code}`), expires_at: new Date(now + 5 * 60e3).toISOString(), tries: 0, sent_count: fresh ? 1 : ex!.sent_count + 1, window_start: fresh ? new Date(now).toISOString() : ex!.window_start });
      await send(m.tg_id, `🔐 Ilovaga kirish kodi: <b>${code}</b>\nKod 5 daqiqa amal qiladi. Uni hech kimga bermang.`);
      return json(generic);
    }
    if (action === 'pin_login') {
      const phone = normPhone(b.phone), pin = String(b.pin || '').trim(), bad = () => json({ error: 'Telefon yoki PIN noto\'g\'ri' }, 401);
      if (!phone || !/^\d{6,12}$/.test(pin)) return bad();
      const key = 'pin:' + phone, { data: c } = await admin.from('gym_app_codes').select('*').eq('phone', key).maybeSingle();
      if (c && c.tries >= 5 && new Date(c.expires_at) > new Date()) return json({ error: 'Ko\'p xato urinish. 15 daqiqadan so\'ng qayta urining.' }, 429);
      const [op, oh] = [await getSecret('owner_phone'), await getSecret('owner_pin_hash')];
      if (!op || !oh || op !== phone || oh !== await sha256Hex(`pin:${phone}:${pin}`)) {
        const t = (c && new Date(c.expires_at) > new Date() ? c.tries : 0) + 1;
        await admin.from('gym_app_codes').upsert({ phone: key, code_hash: '-', expires_at: new Date(Date.now() + 15 * 60e3).toISOString(), tries: t, sent_count: 0, window_start: new Date().toISOString() });
        return bad();
      }
      await admin.from('gym_app_codes').delete().eq('phone', key);
      const { data: m } = await admin.from('gym_members').select('id,tg_id').eq('phone', phone).maybeSingle();
      if (!m || !(await getSecret('bot_admins')).split(',').map(x => x.trim()).includes(String(m.tg_id))) return json({ error: 'Asoschi a\'zo sifatida ulanmagan' }, 401);
      const token = rand(32);
      await admin.from('gym_app_sessions').insert({ token_hash: await sha256Hex('app:' + token), member_id: m.id, expires_at: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString() });
      return json({ token });
    }
    if (action === 'login') {
      const phone = normPhone(b.phone), code = String(b.code || '').trim();
      if (!phone || !/^\d{6}$/.test(code)) return json({ error: 'Kod noto\'g\'ri' }, 400);
      const { data: c } = await admin.from('gym_app_codes').select('*').eq('phone', phone).maybeSingle();
      if (!c || new Date(c.expires_at) < new Date() || c.tries >= 5) return json({ error: 'Kod eskirgan. Yangi kod so\'rang.' }, 401);
      if (c.code_hash !== await sha256Hex(`code:${phone}:${code}`)) {
        await admin.from('gym_app_codes').update({ tries: c.tries + 1 }).eq('phone', phone);
        return json({ error: 'Kod noto\'g\'ri' }, 401);
      }
      await admin.from('gym_app_codes').delete().eq('phone', phone);
      const { data: m } = await admin.from('gym_members').select('id').eq('phone', phone).maybeSingle();
      if (!m) return json({ error: 'A\'zo topilmadi' }, 401);
      const token = rand(32);
      await admin.from('gym_app_sessions').insert({ token_hash: await sha256Hex('app:' + token), member_id: m.id, expires_at: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString() });
      await admin.from('gym_app_sessions').delete().lt('expires_at', new Date().toISOString());
      return json({ token });
    }

    // ---------- tizimga kirgan a'zo ----------
    const m = await memberOf(req);
    if (!m) return json({ error: 'auth' }, 401);

    switch (action) {
      case 'logout': {
        const t = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
        await admin.from('gym_app_sessions').delete().eq('token_hash', await sha256Hex('app:' + t));
        return json({ ok: true });
      }
      case 'me': {
        const tr = m.trainer_id ? (await admin.from('gym_trainers').select('name').eq('id', m.trainer_id).maybeSingle()).data : null;
        const mo = todayTk().slice(0, 7);
        const { count } = await admin.from('gym_visits').select('id', { count: 'exact', head: true }).eq('member_id', m.id).gte('day', mo + '-01');
        const left = m.end_date ? Math.round((new Date(m.end_date).getTime() - new Date(todayTk()).getTime()) / 864e5) + 1 : null;
        const { tg_id: _t, ...safe } = m;
        return json({ ...safe, is_admin: await isAdminMember(m), debt: await debtOf(m.id), trainer: tr?.name || null, visits_month: count || 0, days_left: left, today: todayTk() });
      }
      case 'adm_stats': case 'adm_plans': case 'adm_plan_save': case 'adm_trainers': case 'adm_trainer_save': case 'adm_members': case 'adm_member_add': case 'adm_member_get': case 'adm_member_save': case 'adm_member_del': case 'adm_sell': case 'adm_pay_debt': case 'adm_expense': case 'adm_classes': case 'adm_class_save': case 'adm_class_del': case 'adm_contact_save': case 'adm_plan_del': case 'adm_trainer_del': case 'adm_cash_boxes': case 'adm_cash_list': case 'adm_cash_pay': case 'adm_cash_transfer': case 'adm_cash_cancel': case 'adm_box_save': case 'adm_archive': case 'adm_gate_info': case 'adm_gate_key': {
        if (!(await isAdminMember(m))) return json({ error: 'Ruxsat yo\'q' }, 403);
        if (action === 'adm_stats') return json((await admin.rpc('gym_bot_stats')).data);
        if (action === 'adm_plans') return json((await admin.from('gym_plans').select('*').eq('archived', !!b.archived).order('price')).data || []);
        if (action === 'adm_gate_info') {
          const fu = (await getSecret('functions_url')).replace(/\/+$/, ''), has = !!(await getSecret('gate_key'));
          const rows = (await admin.from('gym_visits').select('at,member:gym_members(name)').eq('src', 'gate').order('id', { ascending: false }).limit(15)).data || [];
          const today = (await admin.from('gym_visits').select('id', { count: 'exact', head: true }).eq('src', 'gate').eq('day', todayTk())).count || 0;
          return json({ url: fu ? fu + '/gym-gate' : '', has_key: has, today, recent: rows });
        }
        if (action === 'adm_gate_key') { const k = rand(24); const { error } = await admin.from('gym_secrets').upsert({ key: 'gate_key', value: k }); return error ? json({ error: 'Saqlanmadi' }, 400) : json({ key: k }); }
        if (action === 'adm_archive') { const t = ({ member: 'gym_members', trainer: 'gym_trainers', plan: 'gym_plans' } as Record<string, string>)[String(b.kind)]; if (!t) return json({ error: 'Noto\'g\'ri' }, 400); const { error } = await admin.from(t).update({ archived: !!b.value }).eq('id', Number(b.id)); return error ? json({ error: 'Saqlanmadi' }, 400) : json({ ok: true }); }
        if (action === 'adm_plan_save') {
          const name = String(b.name || '').trim().slice(0, 60), price = int(b.price), days = int(b.days, 3650), visits = b.visits ? int(b.visits, 10000) : null;
          if (!name || price === null || !days) return json({ error: 'Nom, narx va kun to\'g\'ri kiritilsin' }, 400);
          const row = { name, price, days, visits, active: b.active !== false };
          const r = b.id ? await admin.from('gym_plans').update(row).eq('id', Number(b.id)) : await admin.from('gym_plans').insert(row);
          return r.error ? json({ error: 'Saqlanmadi' }, 400) : json({ ok: true });
        }
        if (action === 'adm_trainers') return json((await admin.from('gym_trainers').select('id,name,phone,pt_price,active,photo_url,archived').eq('archived', !!b.archived).order('name')).data || []);
        if (action === 'adm_trainer_save') {
          const name = String(b.name || '').trim().slice(0, 80), pt_price = int(b.pt_price);
          if (!name || pt_price === null) return json({ error: 'Ism va narx to\'g\'ri kiritilsin' }, 400);
          const row = { name, pt_price, phone: b.phone ? normPhone(b.phone) : null, active: b.active !== false };
          const r = b.id ? await admin.from('gym_trainers').update(row).eq('id', Number(b.id)) : await admin.from('gym_trainers').insert(row);
          return r.error ? json({ error: 'Saqlanmadi' }, 400) : json({ ok: true });
        }
        if (action === 'adm_members') {
          const q = String(b.q || '').replace(/[%,()]/g, '').trim().slice(0, 40);
          let qq = admin.from('gym_members_v').select('id,name,phone,status,plan_name,end_date,archived').eq('archived', !!b.archived).order('name').limit(30);
          if (q) qq = qq.or(`name.ilike.%${q}%,phone.ilike.%${q}%`);
          return json((await qq).data || []);
        }
        const fail = (e: any) => json({ error: e ? 'Saqlanmadi' : '' }, 400);
        if (action === 'adm_member_get') {
          const id = Number(b.id), mem = (await admin.from('gym_members_v').select('*').eq('id', id).maybeSingle()).data;
          if (!mem) return json({ error: 'Topilmadi' }, 404);
          const { tg_id, ...safe } = mem;
          const pays = (await admin.from('gym_payments').select('amount,method,note,paid_at').eq('member_id', id).eq('status', 'paid').order('paid_at', { ascending: false }).limit(10)).data || [];
          return json({ ...safe, has_tg: !!tg_id, debt: await debtOf(id), payments: pays });
        }
        if (action === 'adm_member_save') {
          const name = String(b.name || '').trim().slice(0, 100), phone = b.phone ? normPhone(b.phone) : null;
          if (!name || (b.phone && !phone)) return json({ error: 'Ism yoki telefon noto\'g\'ri' }, 400);
          const birth = /^\d{4}-\d{2}-\d{2}$/.test(String(b.birth || '')) ? b.birth : null;
          const { error } = await admin.from('gym_members').update({ name, phone, birth, trainer_id: b.trainer_id ? Number(b.trainer_id) : null, note: String(b.note || '').slice(0, 500) || null }).eq('id', Number(b.id));
          return error ? json({ error: /duplicate|unique/i.test(error.message) ? 'Bu raqam mavjud' : 'Saqlanmadi' }, 400) : json({ ok: true });
        }
        if (action === 'adm_member_del') { const { error } = await admin.from('gym_members').delete().eq('id', Number(b.id)); return error ? fail(1) : json({ ok: true }); }
        if (action === 'adm_sell') {
          const price = b.price === '' || b.price == null ? null : int(b.price), paid = b.paid === '' || b.paid == null ? null : int(b.paid);
          if ((b.price !== '' && b.price != null && price === null) || (b.paid !== '' && b.paid != null && paid === null)) return json({ error: 'Summa noto\'g\'ri' }, 400);
          const { data, error } = await admin.rpc('gym_sell', { p_member: Number(b.member_id), p_plan: Number(b.plan_id), p_method: String(b.method || 'naqd'), p_amount: paid, p_price: price });
          if (error) return json({ error: error.message }, 400);
          const mem = (await admin.from('gym_members').select('tg_id').eq('id', Number(b.member_id)).maybeSingle()).data;
          if (mem?.tg_id) await send(mem.tg_id, `✅ Abonement faollashtirildi: <b>${data.end}</b> gacha.`);
          return json(data);
        }
        if (action === 'adm_pay_debt') {
          const amount = int(b.amount); if (!amount) return json({ error: 'Summa noto\'g\'ri' }, 400);
          const { data, error } = await admin.rpc('gym_pay_debt', { p_member: Number(b.member_id), p_amount: amount, p_method: String(b.method || 'naqd') });
          return error ? json({ error: error.message }, 400) : json(data);
        }
        if (action === 'adm_cash_boxes') {
          const [boxes, types, methods] = await Promise.all([admin.rpc('gym_cashbox_balances'), admin.from('gym_tx_types').select('id,name,kind,subtype').order('id'), admin.from('gym_methods').select('name').order('id')]);
          const list = (boxes.data || []) as any[];
          const withM = await Promise.all(list.map(async (x) => ({ ...x, methods: (await admin.rpc('gym_cashbox_methods', { p_cashbox: x.id })).data || {} })));
          return json({ boxes: withM, types: types.data || [], methods: (methods.data || []).map((x: any) => x.name) });
        }
        if (action === 'adm_cash_list') {
          let qy = admin.from('gym_ledger').select('*').eq('cashbox_id', Number(b.cashbox_id)).order('ts', { ascending: false }).limit(300);
          if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.from || ''))) qy = qy.gte('ts', `${b.from}T00:00:00+05:00`);
          if (/^\d{4}-\d{2}-\d{2}$/.test(String(b.to || ''))) qy = qy.lt('ts', `${addDays(String(b.to), 1)}T00:00:00+05:00`);
          const { data } = await qy;
          const on = (await admin.from('gym_payments').select('id,amount,provider,status,created_at,paid_at,member_id').not('provider', 'is', null).order('created_at', { ascending: false }).limit(100)).data || [];
          const ids = [...new Set([...(data || []), ...on].map((x: any) => x.member_id).filter(Boolean))];
          const nm: Record<string, string> = {};
          if (ids.length) for (const x of (await admin.from('gym_members').select('id,name').in('id', ids as number[])).data || []) nm[x.id] = x.name;
          return json({ tx: (data || []).map((x: any) => ({ ...x, member: nm[x.member_id] || null })), online: on.map((x: any) => ({ ...x, member: nm[x.member_id] || null })) });
        }
        if (action === 'adm_cash_pay') {
          const amount = int(b.amount); if (!amount) return json({ error: 'Summa noto\'g\'ri' }, 400);
          const { data, error } = await admin.rpc('gym_cash_pay', { p_kind: b.kind === 'out' ? 'out' : 'in', p_cashbox: Number(b.cashbox_id), p_type: Number(b.type_id), p_method: String(b.method || 'naqd'), p_amount: amount, p_member: b.member_id ? Number(b.member_id) : null, p_comment: String(b.comment || '').slice(0, 300) || null, p_by_name: 'Ilova: ' + m.name, p_by_tg: null });
          return error ? json({ error: error.message }, 400) : json(data);
        }
        if (action === 'adm_cash_transfer') {
          const amount = int(b.amount); if (!amount) return json({ error: 'Summa noto\'g\'ri' }, 400);
          const { data, error } = await admin.rpc('gym_cash_transfer', { p_from: Number(b.from), p_to: Number(b.to), p_method: String(b.method || 'naqd'), p_amount: amount, p_comment: String(b.comment || '').slice(0, 300) || null, p_by_name: 'Ilova: ' + m.name });
          return error ? json({ error: error.message }, 400) : json(data);
        }
        if (action === 'adm_cash_cancel') {
          const { data, error } = await admin.rpc('gym_cash_cancel', { p_id: Number(b.id) });
          return error ? json({ error: error.message }, 400) : json(data);
        }
        if (action === 'adm_box_save') {
          const name = String(b.name || '').trim().slice(0, 60);
          const row: Record<string, unknown> = {}; if (name) row.name = name; if (typeof b.frozen === 'boolean') row.frozen = b.frozen;
          if (b.id) { const r = await admin.from('gym_cashboxes').update(row).eq('id', Number(b.id)); return r.error ? json({ error: r.error.message }, 400) : json({ ok: true }); }
          if (!name) return json({ error: 'Nomini kiriting' }, 400);
          const r = await admin.from('gym_cashboxes').insert({ name }); return r.error ? json({ error: r.error.message }, 400) : json({ ok: true });
        }
        if (action === 'adm_expense') {
          const amount = int(b.amount); if (!amount) return json({ error: 'Summa noto\'g\'ri' }, 400);
          const { error } = await admin.from('gym_expenses').insert({ amount, category: String(b.category || 'boshqa').slice(0, 40), method: String(b.method || 'naqd'), note: String(b.note || '').slice(0, 300) || null });
          return error ? fail(1) : json({ ok: true });
        }
        if (action === 'adm_classes') return json((await admin.from('gym_classes').select('*').order('weekday').order('time')).data || []);
        if (action === 'adm_class_save') {
          const title = String(b.title || '').trim().slice(0, 80), weekday = int(b.weekday, 6), time = String(b.time || '').trim();
          if (!title || weekday === null || !/^\d{1,2}:\d{2}$/.test(time)) return json({ error: 'Nom, kun va vaqt (SS:DD) kerak' }, 400);
          const row = { title, weekday, time, capacity: b.capacity ? int(b.capacity, 1000) : null, trainer_id: b.trainer_id ? Number(b.trainer_id) : null };
          const r = b.id ? await admin.from('gym_classes').update(row).eq('id', Number(b.id)) : await admin.from('gym_classes').insert(row);
          return r.error ? fail(1) : json({ ok: true });
        }
        if (action === 'adm_class_del') { const { error } = await admin.from('gym_classes').delete().eq('id', Number(b.id)); return error ? fail(1) : json({ ok: true }); }
        if (action === 'adm_contact_save') { const { error } = await admin.from('gym_settings').upsert({ key: 'contact', value: String(b.text || '').slice(0, 1000) }); return error ? fail(1) : json({ ok: true }); }
        if (action === 'adm_plan_del') { const { error } = await admin.from('gym_plans').delete().eq('id', Number(b.id)); return error ? json({ error: 'O\'chirib bo\'lmadi (sotuvlarda ishlatilgan). Faolsizlantiring.' }, 400) : json({ ok: true }); }
        if (action === 'adm_trainer_del') { const { error } = await admin.from('gym_trainers').delete().eq('id', Number(b.id)); return error ? fail(1) : json({ ok: true }); }
        const name = String(b.name || '').trim().slice(0, 100), phone = b.phone ? normPhone(b.phone) : null;
        if (!name || (b.phone && !phone)) return json({ error: 'Ism yoki telefon noto\'g\'ri' }, 400);
        const { error } = await admin.from('gym_members').insert({ name, phone });
        return error ? json({ error: /duplicate|unique/i.test(error.message) ? 'Bu raqam mavjud' : 'Saqlanmadi' }, 400) : json({ ok: true });
      }
      case 'checkin': {
        const { data: r } = await admin.rpc('gym_checkin', { p_member: m.id, p_src: 'app' });
        return json(r);
      }
      case 'plans': return json((await admin.from('gym_plans').select('id,name,days,visits,price').eq('active', true).eq('archived', false).order('price')).data || []);
      case 'buy': {
        const pl = (await admin.from('gym_plans').select('*').eq('id', Number(b.plan_id)).eq('active', true).eq('archived', false).maybeSingle()).data;
        if (!pl) return json({ error: 'Tarif topilmadi' }, 404);
        const { data: p } = await admin.from('gym_payments').insert({ member_id: m.id, plan_id: pl.id, amount: pl.price, method: 'online', status: 'pending', note: pl.name }).select('id').single();
        const payme = await payLink('payme', p!.id, pl.price), click = await payLink('click', p!.id, pl.price);
        return json({ plan: pl.name, amount: pl.price, payme, click });
      }
      case 'info': return json({ contact: (await admin.from('gym_settings').select('value').eq('key', 'contact').maybeSingle()).data?.value || '' });
      case 'classes': {
        const { data } = await admin.from('gym_classes').select('id,title,weekday,time,capacity,trainer:gym_trainers(name)').order('weekday').order('time');
        return json(data || []);
      }
      case 'trainers': return json((await admin.from('gym_trainers').select('id,name,pt_price,photo_url').eq('active', true).eq('archived', false).order('name')).data || []);
      case 'pt_my': {
        const { data } = await admin.from('gym_pt').select('id,starts_at,trainer:gym_trainers(name)').eq('member_id', m.id).eq('status', 'booked').gt('starts_at', new Date().toISOString()).order('starts_at');
        return json(data || []);
      }
      case 'pt_slots': {
        const tid = Number(b.trainer_id), d = String(b.date || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return json({ error: 'Sana noto\'g\'ri' }, 400);
        const { data: taken } = await admin.from('gym_pt').select('starts_at').eq('trainer_id', tid).eq('status', 'booked').gte('starts_at', `${d}T00:00:00+05:00`).lt('starts_at', `${addDays(d, 1)}T00:00:00+05:00`);
        const busy = new Set((taken || []).map((x: any) => new Date(new Date(x.starts_at).getTime() + 5 * 3600e3).toISOString().slice(11, 13)));
        const hours: string[] = [];
        for (let h = 7; h <= 21; h++) { const hh = String(h).padStart(2, '0'); if (!busy.has(hh) && new Date(`${d}T${hh}:00:00+05:00`).getTime() > Date.now()) hours.push(hh); }
        return json(hours);
      }
      case 'pt_book': {
        const tid = Number(b.trainer_id), d = String(b.date || ''), h = String(b.hour || '').padStart(2, '0');
        const at = new Date(`${d}T${h}:00:00+05:00`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{2}$/.test(h) || isNaN(+at) || +at < Date.now() || +h < 7 || +h > 21) return json({ error: 'Vaqt noto\'g\'ri' }, 400);
        const { error } = await admin.from('gym_pt').insert({ member_id: m.id, trainer_id: tid, starts_at: at.toISOString() });
        if (error) return json({ error: 'Bu vaqt band yoki murabbiy topilmadi' }, 409);
        const tr = (await admin.from('gym_trainers').select('name,tg_id').eq('id', tid).single()).data!;
        if (tr.tg_id) await send(tr.tg_id, `🏋️ Yangi yozilish: <b>${esc(m.name)}</b> — ${fmtDT(at.toISOString())}`);
        await notifyAdmin(`🏋️ PT (ilova): ${esc(m.name)} → ${esc(tr.name)}, ${fmtDT(at.toISOString())}`);
        return json({ ok: true, at: at.toISOString(), trainer: tr.name });
      }
      case 'pt_cancel': {
        await admin.from('gym_pt').update({ status: 'cancelled' }).eq('id', Number(b.id)).eq('member_id', m.id);
        return json({ ok: true });
      }
      case 'payments': {
        const { data } = await admin.from('gym_payments').select('id,amount,method,note,paid_at').eq('member_id', m.id).eq('status', 'paid').order('paid_at', { ascending: false }).limit(30);
        return json(data || []);
      }
      case 'visits': {
        const { data } = await admin.from('gym_visits').select('day,at,src').eq('member_id', m.id).order('day', { ascending: false }).limit(60);
        return json(data || []);
      }
      case 'feedback': {
        const text = String(b.text || '').trim().slice(0, 2000); if (!text) return json({ error: 'Matn bo\'sh' }, 400);
        await admin.from('gym_feedback').insert({ member_id: m.id, text });
        await notifyAdmin(`✍️ Fikr (ilova): <b>${esc(m.name)}</b> ${esc(m.phone)}\n\n${esc(text)}`);
        return json({ ok: true });
      }
    }
    return json({ error: 'Noma\'lum amal' }, 400);
  } catch (e) { console.error('gym-app', e); return json({ error: 'Server xatosi' }, 500); }
});
