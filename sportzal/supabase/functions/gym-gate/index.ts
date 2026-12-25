// Turniket / eshik kontrolleri uchun endpoint.
// Qurilma QR kodni yuboradi -> server abonementni tekshiradi, tashrifni yozadi -> "ruxsat" yoki "rad".
//   POST/GET  <functions_url>/gym-gate?qr=<kod>&format=text
//   Sarlavha:  x-gate-key: <gym_secrets.gate_key>
// JSON:  {"allow":true,"name":"Ali","msg":"...","open_ms":1500}   (format=text: "OPEN" 200 / "DENY" 403)
import { admin, cors, getSecret, json } from '../_shared/common.ts';

const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const url = new URL(req.url), text = url.searchParams.get('format') === 'text';
  const reply = (allow: boolean, msg: string, extra: Record<string, unknown> = {}, status = allow ? 200 : 403) =>
    text ? new Response(allow ? 'OPEN' : 'DENY', { status, headers: { ...cors, 'Content-Type': 'text/plain' } }) : json({ allow, msg, ...extra }, status);

  const key = await getSecret('gate_key');
  const got = req.headers.get('x-gate-key') || url.searchParams.get('key') || '';
  if (!key || !same(key, got)) return text ? new Response('DENY', { status: 401, headers: cors }) : json({ allow: false, msg: 'Kalit noto\'g\'ri' }, 401);

  let qr = url.searchParams.get('qr') || '';
  if (!qr && req.method === 'POST') { try { qr = String((await req.json()).qr || ''); } catch { /* bo'sh */ } }
  qr = qr.trim();
  if (!/^[\w-]{4,64}$/.test(qr)) return reply(false, 'QR kod noto\'g\'ri');

  const { data: r, error } = await admin.rpc('gym_checkin', { p_qr: qr, p_src: 'gate' });
  if (error || !r) return reply(false, 'Server xatosi', {}, 500);
  if (r.ok) return reply(true, `Xush kelibsiz, ${r.name}!`, { name: r.name, end: r.end, visits_left: r.visits_left, open_ms: 1500 });
  // bugun allaqachon qayd etilgan: abonement amal qiladi, qayta o'tishga ruxsat (tashrif ikki marta yozilmaydi)
  if (/allaqachon/i.test(r.error || '')) return reply(true, `Qaytib kirdingiz, ${r.name}`, { name: r.name, repeat: true, open_ms: 1500 });
  return reply(false, r.error || 'Ruxsat yo\'q', { name: r.name || null });
});
