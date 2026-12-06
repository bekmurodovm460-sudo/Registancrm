// 📱 Telefon agenti navbati — kompyuterdagi `phone-agent` shu funksiyadan qo'ng'iroq oladi va natijani qaytaradi.
// Botlar (edu-bot "Avto-qo'ng'iroq", telegram-bot /qongiroq) navbatni `autocall` funksiyasi orqali to'ldiradi;
// bu funksiya o'sha navbatdan olib, natijani `autocall` ning `result` amaliga uzatadi (xabarnomalar, "qo'ng'iroq qilmang" ro'yxati shu yerdan ishlaydi).
//
// POST JSON, sarlavha `x-agent-key: <crm_secrets.phone_agent_key>`:
//   next   {}                                   → {job:{id,phone,name,kind,goal}|null}
//   result {id,status,outcome,summary,duration} → {ok}      status: answered|no_answer|failed · outcome: success|no|callback|refused|unclear
// Deploy: supabase functions deploy phone-queue --no-verify-jwt
import { admin, cors, getSecret, getSetting, json, SUPABASE_URL } from '../_shared/common.ts';

const TZ = 5 * 3600_000;
const DEF = { startHour: 9, endHour: 20, sundays: false, dailyLimit: 600 };
const phone9 = (p: unknown) => { const d = String(p ?? '').replace(/\D/g, ''); const n = d.length >= 12 && d.startsWith('998') ? d.slice(3, 12) : d.length === 9 ? d : ''; return /^\d{9}$/.test(n) ? n : ''; };

async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return [...new Uint8Array(s)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// Agentga topshiriq: xabar matni + shu turdagi qo'ng'iroqda "success" nimani anglatishi
const RULE: Record<string, string> = {
  debt: 'success — to‘lov qilgan yoki shu hafta to‘laydi; no — to‘lay olmaydi; callback — operator bilan gaplashmoqchi.',
  absence: 'success — farzandi keyingi darsga keladi; no — kelmaydi; callback — operator bilan gaplashmoqchi.',
  lead: 'success — bepul sinov darsiga yozilmoqchi; no — qiziqmaydi; callback — operator bilan gaplashmoqchi.',
  custom: 'success — tasdiqladi / keladi; no — kela olmaydi; callback — operator bilan gaplashmoqchi.'
};
const goalOf = (kind: string, text: string) =>
  `Quyidagi xabarni suhbatdoshga yetkazing va javobini oling: «${text}»\n${RULE[kind] || RULE.custom}\nrefused — "boshqa qo‘ng‘iroq qilmang" dedi.`;

async function next() {
  await admin.from('crm_settings').upsert({ key: 'phoneAgentSeen', value: Date.now() }); // agent ulangani (botda 🟢/🔴)
  const c = { ...DEF, ...((await getSetting<any>('autocall', {})) || {}) };
  const now = new Date(Date.now() + TZ), h = now.getUTCHours();
  if (h < c.startHour || h >= c.endHour || (!c.sundays && now.getUTCDay() === 0)) return { ok: true, job: null, why: 'hours' };
  const today = new Date(Math.floor((Date.now() + TZ) / 86400_000) * 86400_000 - TZ).toISOString();
  const { count: doneToday } = await admin.from('crm_autocalls').select('id', { count: 'exact', head: true }).gte('called_at', today);
  if ((doneToday || 0) >= Number(c.dailyLimit)) return { ok: true, job: null, why: 'limit' };
  const { data: rows, error } = await admin.rpc('crm_autocall_claim', { p_limit: 1 });
  if (error) return { ok: false, error: error.message };
  const r = (rows || [])[0];
  if (!r) return { ok: true, job: null };
  const { data: camp } = await admin.from('crm_autocall_campaigns').select('kind').eq('id', r.campaign_id).maybeSingle();
  const kind = camp?.kind === 'test' ? 'custom' : camp?.kind || 'custom';
  return { ok: true, job: { id: r.id, phone: r.phone, name: r.name || '', kind, goal: goalOf(kind, r.text) } };
}

async function result(b: any) {
  const id = Number(b.id);
  const { data: row } = await admin.from('crm_autocalls').select('id,ref_kind,ref_id,phone').eq('id', id).maybeSingle();
  if (!row) return { ok: false, error: 'topilmadi' };
  const status = ['answered', 'no_answer', 'busy', 'failed'].includes(b.status) ? b.status : 'failed';
  const outcome = String(b.outcome || '');
  const isKm = row.ref_kind === 'km';
  const dtmf = outcome === 'success' ? '1' : outcome === 'callback' ? '2' : outcome === 'refused' ? '3' : outcome === 'no' && !isKm ? '2' : null;
  // Kids Mock: ota-ona javobi arizaga yoziladi (bot va CRM'da "Boraman / Bora olmayman")
  if (isKm && row.ref_id && status === 'answered' && (outcome === 'success' || outcome === 'no')) {
    await admin.from('crm_mock_registrations').update({ confirm: outcome === 'success' ? 'Boraman' : 'Bora olmayman', called_at: new Date().toISOString(), called_by: '🤖 Telefon agenti', confirmed_at: new Date().toISOString() }).eq('id', Number(row.ref_id));
  }
  const sig = await hmac((await getSecret('cron_secret')) + ':autocall', String(id));
  const r = await fetch(`${SUPABASE_URL}/functions/v1/autocall`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'result', id, sig, status, dtmf, duration: Number(b.duration) || 0, note: b.summary ? String(b.summary).slice(0, 200) : outcome || undefined })
  });
  return r.json().catch(() => ({ ok: r.ok }));
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const key = await getSecret('phone_agent_key');
  if (!key || req.headers.get('x-agent-key') !== key) return json({ ok: false, error: 'Ruxsat yo‘q' }, 403);
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === 'next') return json(await next());
    if (b.action === 'result') return json(await result(b));
    return json({ ok: false, error: 'Noma’lum amal' }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
