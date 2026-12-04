// Sport zal — edge functionlar uchun umumiy yordamchilar
import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4';

export const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
export const admin: SupabaseClient = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

export async function getSecret(key: string): Promise<string> {
  const { data } = await admin.from('gym_secrets').select('value').eq('key', key).maybeSingle();
  return (data?.value as string) || '';
}
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const { data } = await admin.from('gym_settings').select('value').eq('key', key).maybeSingle();
  return (data?.value as T) ?? fallback;
}
export async function callerStaff(req: Request) {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const { data: u } = await admin.auth.getUser(auth.slice(7));
  if (!u?.user) return null;
  const { data } = await admin.from('gym_staff').select('id,role').eq('id', u.user.id).maybeSingle();
  return data as { id: string; role: string } | null;
}
export async function sha256Hex(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
export const webhookSecret = async (token: string) => (await sha256Hex('sportzal:' + token)).slice(0, 48);

let TOKEN = '', tokenAt = 0;
export async function botToken() {
  if (!TOKEN || Date.now() - tokenAt > 60_000) { TOKEN = await getSecret('telegram_bot_token'); tokenAt = Date.now(); }
  return TOKEN;
}
export async function tg(method: string, body: Record<string, unknown>, token?: string) {
  const t = token || await botToken();
  if (!t) return { ok: false };
  const r = await fetch(`https://api.telegram.org/bot${t}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return await r.json();
}
export const esc = (s: unknown) => String(s ?? '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]!));
export const send = (chat: number | string, text: string, extra: Record<string, unknown> = {}) =>
  tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
export const money = (n: number) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so\'m';
export const todayTk = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
export const fmtDT = (iso: string) => new Date(iso).toLocaleString('uz', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' });

export async function notifyAdmin(text: string) {
  const chat = await getSecret('telegram_admin_chat_id');
  if (chat) await send(chat, text);
}

/** To'lov havolasi: Payme yoki Click (so'mda). Kalitlar gym_secrets da. */
export async function payLink(provider: 'payme' | 'click', paymentId: number, amount: number): Promise<string | null> {
  if (provider === 'payme') {
    const mid = await getSecret('payme_merchant_id'); if (!mid) return null;
    const base = (await getSecret('payme_test')) === '1' ? 'https://test.paycom.uz' : 'https://checkout.paycom.uz';
    return `${base}/${btoa(`m=${mid};ac.payment_id=${paymentId};a=${amount * 100}`)}`;
  }
  const sid = await getSecret('click_service_id'), mid = await getSecret('click_merchant_id'); if (!sid || !mid) return null;
  return `https://my.click.uz/services/pay?service_id=${sid}&merchant_id=${mid}&amount=${amount}&transaction_param=${paymentId}`;
}
