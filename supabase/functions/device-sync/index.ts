// Registan OS telefonlari uchun. JWT o'rniga har bir telefonning o'z maxfiy kaliti (bazada faqat xeshi).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } });

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const hash = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map(b => b.toString(16).padStart(2, '0')).join('');

Deno.serve(async req => {
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const text = await req.text();
  if (text.length > 100_000) return reply({ error: 'too large' }, 413);
  let body: Record<string, unknown>;
  try { body = JSON.parse(text); } catch { return reply({ error: 'bad json' }, 400); }

  if (body.action === 'enroll') {
    // bir martalik kod: ishlatilgan yoki muddati o'tgani qabul qilinmaydi
    const { data: code } = await db.from('crm_device_codes')
      .update({ used_at: new Date().toISOString() })
      .eq('code', String(body.code || '').toUpperCase()).is('used_at', null)
      .gt('expires_at', new Date().toISOString()).select().maybeSingle();
    if (!code) return reply({ error: 'bad code' }, 403);
    const token = crypto.randomUUID() + crypto.randomUUID();
    const { error } = await db.from('crm_devices')
      .insert({ name: code.name, owner_name: code.owner_name, kind: code.kind, token_hash: await hash(token) });
    if (error) return reply({ error: 'server' }, 500);
    return reply({ token, name: code.name });
  }

  if (body.action !== 'sync') return reply({ error: 'unknown action' }, 400);
  const { data: device } = await db.from('crm_devices').select('*')
    .eq('token_hash', await hash(String(body.token || ''))).maybeSingle();
  if (!device) return reply({ error: 'unknown device' }, 401);

  if (device.remove) {
    await db.from('crm_devices').delete().eq('id', device.id);
    return reply({ removed: true });
  }

  const patch: Record<string, unknown> = {
    last_seen: new Date().toISOString(),
    battery: Number.isInteger(body.battery) ? body.battery : null,
    app_version: String(body.version || '').slice(0, 20),
    lock_active: body.locked === true,
  };
  if (Array.isArray(body.apps)) patch.apps = body.apps.slice(0, 500);
  // telefonda PIN bilan chiqilgan bo'lsa, CRM'dagi qulf ham o'chadi
  if (body.unlocked_here === true) { patch.lock = false; device.lock = false; }
  // telefon PINni qabul qilgach, bazadan o'chiriladi
  if (body.pin_saved && body.pin_saved === device.new_pin) { patch.new_pin = null; device.new_pin = null; }
  await db.from('crm_devices').update(patch).eq('id', device.id);

  return reply({
    name: device.name,
    allowed_apps: device.allowed_apps,
    lock: device.lock,
    new_pin: device.new_pin,
    message: device.message,
    message_id: device.message_id,
  });
});
