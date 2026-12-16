// =========================================================
// 🏢 Korporativ mutolaa: tashkilot xodimlari uchun kitobxonlik dasturi
// Taklif kodi → bo'lim → jamoa reytingi, marafonlar, rahbarga oylik analitika
// =========================================================
import { admin, esc, getSetting, send, sleep } from './common.ts';
import { tashDay } from './reading.ts';

export const ORG_KINDS: Record<string, string> = { korxona: '🏭 Korxona', davlat: '🏛 Davlat tashkiloti', maktab: '🏫 Maktab', oliygoh: '🎓 Oliygoh', bank: '🏦 Bank', boshqa: '🏢 Tashkilot' };

const monthStart = (day = tashDay()) => day.slice(0, 8) + '01';
const shortName = (n: string) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[1]} ${p[0][0]}.` : p[0] || '—'; };

/** Tashkilot amal qilyaptimi (faol, muddati o'tmagan) */
export function orgValid(o: any) {
  return !!o && o.active && (!o.valid_until || o.valid_until >= tashDay());
}

/** Tashkilot hisobidan premium kirish (korporativ obuna) */
export async function orgPremium(member: any): Promise<boolean> {
  if (!member?.org_id) return false;
  const { data: o } = await admin.from('ka_orgs').select('active,valid_until,premium').eq('id', member.org_id).maybeSingle();
  return orgValid(o) && !!o!.premium;
}

/** Kod bo'yicha qo'shilish. Bo'lim kerak bo'lsa needDept qaytadi */
export async function orgJoin(member: any, code: string, dept?: string | null) {
  const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length < 4) return { ok: false, error: 'Kodni to‘g‘ri kiriting' };
  const { data: o } = await admin.from('ka_orgs').select('*').eq('join_code', c).maybeSingle();
  if (!o) return { ok: false, error: 'Bunday kod topilmadi' };
  if (!orgValid(o)) return { ok: false, error: 'Bu tashkilotning korporativ obunasi faol emas' };
  if (member.org_id !== o.id) {
    const { count } = await admin.from('ka_members').select('id', { count: 'exact', head: true }).eq('org_id', o.id);
    if ((count || 0) >= o.seats) return { ok: false, error: `Tashkilotdagi joylar to‘lgan (${o.seats}). Mas’ul xodimga murojaat qiling.` };
  }
  const depts: string[] = o.departments || [];
  if (depts.length && !(dept && depts.includes(dept))) return { ok: true, needDept: depts, org: { id: o.id, name: o.name } };
  await admin.from('ka_members').update({
    org_id: o.id, org_dept: dept || null, org_joined_at: member.org_id === o.id ? member.org_joined_at : new Date().toISOString(),
    daily_goal_min: member.org_id === o.id ? member.daily_goal_min : o.goal_min
  }).eq('id', member.id);
  return { ok: true, org: { id: o.id, name: o.name } };
}

export async function orgLeave(member: any) {
  if (!member.org_id) return { ok: true };
  await admin.from('ka_orgs').update({ manager_member_id: null }).eq('id', member.org_id).eq('manager_member_id', member.id);
  await admin.from('ka_members').update({ org_id: null, org_dept: null, org_joined_at: null }).eq('id', member.id);
  return { ok: true };
}

function deptAgg(rows: any[]) {
  const by = new Map<string, { dept: string; members: number; minutes: number; active: number }>();
  rows.forEach(r => {
    const k = r.dept || 'Umumiy';
    const d = by.get(k) || { dept: k, members: 0, minutes: 0, active: 0 };
    d.members++; d.minutes += r.minutes; if (r.minutes > 0) d.active++;
    by.set(k, d);
  });
  return [...by.values()].map(d => ({ ...d, avg: Math.round(d.minutes / Math.max(1, d.members)) })).sort((a, b) => b.avg - a.avg || b.minutes - a.minutes);
}

/** Mini App «Jamoam» bo'limi uchun to'liq ma'lumot */
export async function orgSummary(member: any) {
  if (!member.org_id) return null;
  const { data: o } = await admin.from('ka_orgs').select('*').eq('id', member.org_id).maybeSingle();
  if (!o) return null;
  const today = tashDay(), from = monthStart(today);
  const [{ data: rows }, { data: board }, { data: chs }] = await Promise.all([
    admin.rpc('ka_org_stats', { p_org: o.id, p_from: from, p_to: today }),
    admin.rpc('ka_org_board', { p_from: from, p_to: today }),
    admin.from('ka_org_challenges').select('*').eq('active', true).or(`org_id.is.null,org_id.eq.${o.id}`).gte('ends_on', today).order('starts_on').limit(5)
  ]);
  const R = ((rows || []) as any[]).sort((a, b) => b.minutes - a.minutes || b.finished - a.finished);
  const meIdx = R.findIndex(r => r.member_id === member.id);
  const isManager = o.manager_member_id === member.id;
  const B = (board || []) as any[];

  // Marafonlar: shaxsiy va jamoaviy natija
  const challenges = [];
  for (const c of chs || []) {
    const to = c.ends_on < today ? c.ends_on : today;
    const started = c.starts_on <= today;
    let myMin = 0, teamMin = 0, reached = 0, books: any[] = [];
    if (started) {
      const ids = R.map(r => r.member_id);
      const { data: days } = ids.length ? await admin.from('ka_reading_days').select('member_id,seconds').in('member_id', ids).gte('day', c.starts_on).lte('day', to) : { data: [] };
      const per = new Map<number, number>();
      (days || []).forEach(d => per.set(d.member_id, (per.get(d.member_id) || 0) + d.seconds));
      myMin = Math.round((per.get(member.id) || 0) / 60);
      teamMin = Math.round([...per.values()].reduce((s, v) => s + v, 0) / 60);
      reached = [...per.values()].filter(v => v / 60 >= c.goal_min).length;
    }
    if (c.book_ids?.length) {
      const [{ data: bk }, { data: rd }] = await Promise.all([
        admin.from('ka_books').select('id,title,author,cover_url').in('id', c.book_ids),
        admin.from('ka_reading').select('book_id,status').eq('member_id', member.id).in('book_id', c.book_ids)
      ]);
      const st = new Map((rd || []).map(r => [r.book_id, r.status]));
      books = c.book_ids.map((id: number) => (bk || []).find(b => b.id === id)).filter(Boolean)
        .map((b: any) => ({ id: b.id, title: b.title, author: b.author, cover: b.cover_url, done: st.get(b.id) === 'finished' }));
    }
    challenges.push({ id: c.id, title: c.title, description: c.description, prize: c.prize, goal: c.goal_min, starts: c.starts_on, ends: c.ends_on, started, global: !c.org_id,
      myMin, pct: Math.min(100, Math.round(myMin / c.goal_min * 100)), teamMin, reached, books });
  }

  const me = meIdx >= 0 ? R[meIdx] : null;
  return {
    id: o.id, name: o.name, kind: ORG_KINDS[o.kind] || o.kind, dept: member.org_dept, departments: o.departments || [], goal: o.goal_min,
    validUntil: o.valid_until, premium: orgValid(o) && o.premium, isManager, code: isManager ? o.join_code : undefined,
    month: { minutes: me?.minutes || 0, days: me?.days || 0, finished: me?.finished || 0, rank: meIdx + 1, of: R.length },
    team: { members: R.length, active: R.filter(r => r.minutes > 0).length, minutes: R.reduce((s, r) => s + r.minutes, 0), finished: R.reduce((s, r) => s + r.finished, 0) },
    top: R.slice(0, 10).map((r, i) => ({ rank: i + 1, name: shortName(r.full_name), dept: r.dept, minutes: r.minutes, finished: r.finished, me: r.member_id === member.id })),
    depts: deptAgg(R),
    board: { rank: B.findIndex(b => b.org_id === o.id) + 1, of: B.length, top: B.slice(0, 5).map((b, i) => ({ rank: i + 1, name: b.name, avg: Number(b.avg_min), members: b.members, me: b.org_id === o.id })) },
    challenges,
    staff: isManager ? R.map(r => ({ name: r.full_name, dept: r.dept, minutes: r.minutes, days: r.days, finished: r.finished, last: r.last_day })) : undefined
  };
}

/** Oy boshida (1–5-kun, Toshkent 10:00 dan keyin) har bir tashkilot mas'uliga o'tgan oy hisobotini yuboradi */
export async function orgMonthlyReports() {
  const now = new Date(Date.now() + 5 * 3600_000);
  if (now.getUTCDate() > 5 || now.getUTCHours() < 10) return { skipped: 'vaqt emas' };
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const ym = prev.toISOString().slice(0, 7);
  const from = ym + '-01', to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).toISOString().slice(0, 10);
  const { data: orgs } = await admin.from('ka_orgs').select('id,name,manager_member_id,report_month,manager:ka_members!ka_orgs_manager_member_id_fkey(chat_id,full_name)')
    .eq('active', true).not('manager_member_id', 'is', null).or(`report_month.is.null,report_month.neq.${ym}`).limit(50);
  const app = await getSetting<string>('miniAppUrl', '');
  const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  let sent = 0;
  for (const o of orgs || []) {
    const chat = (o.manager as any)?.chat_id;
    await admin.from('ka_orgs').update({ report_month: ym }).eq('id', o.id);
    if (!chat) continue;
    const { data: rows } = await admin.rpc('ka_org_stats', { p_org: o.id, p_from: from, p_to: to });
    const R = ((rows || []) as any[]).sort((a, b) => b.minutes - a.minutes);
    if (!R.length) continue;
    const total = R.reduce((s, r) => s + r.minutes, 0), active = R.filter(r => r.minutes > 0).length, fin = R.reduce((s, r) => s + r.finished, 0);
    const D = deptAgg(R);
    const text = `🏢 <b>${esc(o.name)}</b> — korporativ mutolaa hisoboti\n📅 ${prev.getUTCFullYear()}-yil ${MONTHS[prev.getUTCMonth()]}\n\n` +
      `👥 Xodimlar: <b>${R.length}</b> · faol: <b>${active}</b> (${Math.round(active / R.length * 100)}%)\n` +
      `⏱ Jami mutolaa: <b>${Math.round(total / 60)} soat ${total % 60} daq</b> · o‘rtacha: <b>${Math.round(total / R.length)} daq</b>\n` +
      `✅ Tugatilgan kitoblar: <b>${fin}</b>\n\n🏆 <b>Eng faol kitobxonlar:</b>\n` +
      R.slice(0, 5).filter(r => r.minutes > 0).map((r, i) => `${['🥇', '🥈', '🥉', '4.', '5.'][i]} ${esc(r.full_name)} — ${r.minutes} daq${r.finished ? `, ${r.finished} kitob` : ''}`).join('\n') +
      (D.length > 1 ? `\n\n🏬 <b>Bo‘limlar (o‘rtacha daq):</b>\n${D.slice(0, 8).map(d => `• ${esc(d.dept)} — ${d.avg} (${d.active}/${d.members})`).join('\n')}` : '') +
      (R.length - active ? `\n\n💤 Oy davomida o‘qimaganlar: <b>${R.length - active}</b> nafar` : '');
    await send(chat, text, app ? { reply_markup: { inline_keyboard: [[{ text: '📊 Batafsil — ilovada', web_app: { url: app + (app.includes('?') ? '&' : '?') + 'tab=org' } }]] } } : {}).catch(() => null);
    sent++; await sleep(60);
  }
  return { sent };
}
