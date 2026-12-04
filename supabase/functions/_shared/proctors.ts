// =========================================================
// 🎓 Imtihon boti ruxsatlari (crm_proctors): so'rov → top menejer tasdiqlaydi (imtihon botidan yoki Markaz botidan)
// So'rovlar crm_settings.proctorRequests da: { [tgId]: { name, digits, username, at } }
// =========================================================
import { admin, getSecret, getSetting, tg } from './common.ts';

export type ProctorReq = { name: string; digits: string; username?: string | null; at: string };
export const PR_ROLE: Record<string, string> = { nazoratchi: '👮 Nazoratchi', ustoz: '👩‍🏫 Ustoz', maktab: '🏫 Maktab vakili' };
export type PrRole = 'nazoratchi' | 'ustoz' | 'maktab';

export async function proctorRequests(): Promise<Record<string, ProctorReq>> {
  return ((await getSetting<Record<string, ProctorReq>>('proctorRequests', {})) || {}) as Record<string, ProctorReq>;
}
export async function addProctorRequest(tgId: number, r: ProctorReq) {
  const all = await proctorRequests();
  const fresh = all[String(tgId)] && Date.now() - new Date(all[String(tgId)].at).getTime() < 12 * 3600_000;
  all[String(tgId)] = r;
  await admin.from('crm_settings').upsert({ key: 'proctorRequests', value: all });
  return !fresh; // 12 soat ichida takror bo'lsa — qayta xabar yubormaymiz
}
async function dropRequest(tgId: number) {
  const all = await proctorRequests();
  delete all[String(tgId)];
  await admin.from('crm_settings').upsert({ key: 'proctorRequests', value: all });
}
/** Tasdiqlash: yangi qator yoki shu raqamli eski (bloklangan) qatorni faollashtirish */
export async function approveProctor(tgId: number, role: PrRole, schoolId: string | null = null) {
  const req = (await proctorRequests())[String(tgId)];
  if (!req) return { ok: false, error: 'So‘rov topilmadi yoki allaqachon ko‘rib chiqilgan' };
  const { data: ex } = await admin.from('crm_proctors').select('id').eq('phone_digits', req.digits).maybeSingle();
  if (role === 'maktab' && !schoolId) return { ok: false, error: 'Maktab tanlanmagan' };
  const patch = { full_name: req.name, role, active: true, tg_user_id: tgId, tg_username: req.username || null, linked_at: new Date().toISOString(), ...(role === 'maktab' ? { school_id: schoolId } : {}) };
  const { error } = ex ? await admin.from('crm_proctors').update(patch).eq('id', ex.id) : await admin.from('crm_proctors').insert({ ...patch, phone: '+998' + req.digits });
  if (error) return { ok: false, error: error.message };
  await dropRequest(tgId);
  return { ok: true, name: req.name };
}
export async function rejectProctor(tgId: number) {
  const req = (await proctorRequests())[String(tgId)];
  if (!req) return { ok: false, error: 'So‘rov topilmadi' };
  await dropRequest(tgId);
  return { ok: true, name: req.name };
}
/** Imtihon boti nomidan foydalanuvchiga xabar */
export async function examSend(chatId: number, text: string, extra: Record<string, unknown> = {}) {
  const t = await getSecret('telegram_bot_token');
  if (!t) return null;
  return await tg(t, 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra }).catch(() => null);
}
export const esc2 = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function schoolsList(): Promise<{ id: string; name: string }[]> {
  const { data } = await admin.from('crm_schools').select('id,data').order('id');
  return (data || []).map((x: any) => ({ id: String(x.id), name: String(x.data?.name || x.id) }));
}

// 🏆 Olimpiada / ochiq dars so'rovi (maktab → Registan)
export const OLQ_KIND: Record<string, string> = { olimpiada: '🏆 Olimpiada', ochiq_dars: '📖 Ochiq dars' };
export const OLQ_ST: Record<string, string> = { pending: '⏳ Ko‘rib chiqilmoqda', approved: '✅ Tasdiqlandi', rejected: '❌ Rad etildi' };
const dd = (iso?: string | null) => { if (!iso) return ''; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}.${m}.${y}`; };
export const olqLine = (o: any, school: string) =>
  `${OLQ_KIND[o.kind] || o.kind} so‘rovi <b>#${o.id}</b> · 🏫 <b>${esc2(school)}</b>\n📚 Fan: <b>${esc2(o.subject)}</b>${o.grades ? ` · 🎓 ${esc2(o.grades)}-sinflar` : ''}${o.students ? ` · 👥 ~${o.students} o‘quvchi` : ''}\n📅 Qulay sana: ${o.preferred_date ? dd(o.preferred_date) : 'kelishiladi'}${o.note ? `\n💬 ${esc2(o.note)}` : ''}\n👤 ${esc2(o.requester_name || '')}${o.requester_phone ? ` · <code>${esc2(o.requester_phone)}</code>` : ''}` +
  ((o.status || 'pending') !== 'pending' ? `\n${OLQ_ST[o.status]}${o.event_date ? ` · sana: <b>${dd(o.event_date)}</b>` : ''}${o.answer ? `\n📝 ${esc2(o.answer)}` : ''}` : '');
