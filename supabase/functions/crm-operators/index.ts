// 🎧 Call CRM operatorlari: admin login + parol bilan operator hisobini yaratadi (email kerak emas)
// Login → ichki email: <login>@op.registan-crm.local
import { admin, callerInfo, cors, json } from '../_shared/common.ts';

const DOMAIN = 'op.registan-crm.local';
const loginOk = (s: string) => /^[a-z0-9._-]{3,32}$/.test(s);
const emailOf = (login: string) => `${login}@${DOMAIN}`;

async function addToOperatorList(name: string, remove = false) {
  const { data } = await admin.from('crm_settings').select('value').eq('key', 'callOperators').maybeSingle();
  const list: string[] = Array.isArray(data?.value) ? data!.value : [];
  const next = remove ? list.filter(x => x !== name) : list.includes(name) ? list : [...list, name];
  await admin.from('crm_settings').upsert({ key: 'callOperators', value: next });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const who = await callerInfo(req);
    if (!who.userId) return json({ ok: false, session: true, error: 'Sessiya tugagan — sahifani yangilang (F5)' }, 401);
    if (who.role !== 'admin') return json({ ok: false, error: 'Faqat admin' }, 403);
    const body = await req.json().catch(() => ({}));
    const a = String(body.action || 'list');

    if (a === 'list') {
      const { data } = await admin.from('crm_profiles').select('id,email,full_name,role,created_at').eq('role', 'operator').order('created_at');
      return json({ ok: true, operators: (data || []).map(p => ({ id: p.id, name: p.full_name, login: String(p.email || '').endsWith('@' + DOMAIN) ? String(p.email).split('@')[0] : p.email, created_at: p.created_at })) });
    }
    if (a === 'create') {
      const name = String(body.name || '').trim().slice(0, 60);
      const login = String(body.login || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!name) return json({ ok: false, error: 'Ism kiriting' });
      if (!loginOk(login)) return json({ ok: false, error: 'Login: 3–32 ta lotin harf/raqam (bo‘shliqsiz)' });
      if (password.length < 6) return json({ ok: false, error: 'Parol kamida 6 belgi' });
      const { data: u, error } = await admin.auth.admin.createUser({ email: emailOf(login), password, email_confirm: true, user_metadata: { full_name: name, app: 'crm-operator' } });
      if (error) return json({ ok: false, error: /already|registered|exists/i.test(error.message) ? 'Bu login band' : error.message });
      await admin.from('crm_profiles').upsert({ id: u.user!.id, email: emailOf(login), full_name: name, role: 'operator' });
      await addToOperatorList(name);
      return json({ ok: true, id: u.user!.id });
    }
    const id = String(body.id || '');
    const { data: p } = await admin.from('crm_profiles').select('id,full_name,role').eq('id', id).maybeSingle();
    if (!p || p.role !== 'operator') return json({ ok: false, error: 'Operator topilmadi' });
    if (a === 'password') {
      const password = String(body.password || '');
      if (password.length < 6) return json({ ok: false, error: 'Parol kamida 6 belgi' });
      const { error } = await admin.auth.admin.updateUserById(id, { password });
      return json(error ? { ok: false, error: error.message } : { ok: true });
    }
    if (a === 'rename') {
      const name = String(body.name || '').trim().slice(0, 60);
      if (!name) return json({ ok: false, error: 'Ism kiriting' });
      await admin.from('crm_profiles').update({ full_name: name }).eq('id', id);
      await addToOperatorList(p.full_name, true); await addToOperatorList(name);
      return json({ ok: true });
    }
    if (a === 'remove') {
      await addToOperatorList(p.full_name, true);
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) { await admin.from('crm_profiles').update({ role: 'pending' }).eq('id', id); }
      return json({ ok: true });
    }
    return json({ ok: false, error: 'Noma’lum amal' });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
