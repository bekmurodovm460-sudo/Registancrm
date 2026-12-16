// =========================================================
// Ilova ichida o'qish/tinglash: kunlik maqsad, seriya (streak), nishonlar, eslatma
// =========================================================
import { admin, esc, getSetting, send, sleep } from './common.ts';

/** Toshkent vaqti bo'yicha sana (YYYY-MM-DD) */
export const tashDay = (d = new Date()) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 10);
const prevDay = (day: string) => tashDay(new Date(new Date(day + 'T12:00:00Z').getTime() - 5 * 3600_000 - 86400_000));

/** Seriya: maqsad bajarilgan ketma-ket kunlar (bugun yoki kechadan boshlab orqaga) */
export function computeStreak(days: { day: string; seconds: number }[], goalSec: number) {
  const ok = new Set(days.filter(d => d.seconds >= goalSec).map(d => d.day));
  const today = tashDay();
  let cur = ok.has(today) ? today : prevDay(today);
  let streak = 0;
  while (ok.has(cur)) { streak++; cur = prevDay(cur); }
  // Eng uzun seriya
  const sorted = [...ok].sort();
  let best = 0, run = 0, last = '';
  for (const d of sorted) { run = last && prevDay(d) === last ? run + 1 : 1; best = Math.max(best, run); last = d; }
  return { streak, best, doneToday: ok.has(today) };
}

export const BADGES: { key: string; icon: string; name: string; test: (s: any) => boolean }[] = [
  { key: 'book1', icon: '📖', name: 'Birinchi kitob', test: s => s.books >= 1 },
  { key: 'book5', icon: '📚', name: '5 ta kitob', test: s => s.books >= 5 },
  { key: 'book10', icon: '🏛', name: '10 ta kitob', test: s => s.books >= 10 },
  { key: 'streak3', icon: '🔥', name: '3 kun ketma-ket', test: s => s.best >= 3 },
  { key: 'streak7', icon: '⚡', name: '7 kunlik seriya', test: s => s.best >= 7 },
  { key: 'streak30', icon: '🌟', name: '30 kunlik seriya', test: s => s.best >= 30 },
  { key: 'hours10', icon: '⏱', name: '10 soat mutolaa', test: s => s.totalSec >= 36000 },
  { key: 'battle', icon: '⚔️', name: 'Jangda g‘alaba', test: s => s.wins >= 1 },
  { key: 'family', icon: '💞', name: 'Oila ulangan', test: s => s.family >= 1 },
  { key: 'contest', icon: '🏆', name: 'Tanlov diplomi', test: s => s.contests >= 1 }
];

/** Mini App 'me' uchun: seriya, hafta, javon va nishonlar */
export async function readingSummary(member: any, extra: { books: number; wins: number; family: number; contests: number }) {
  const since = tashDay(new Date(Date.now() - 400 * 86400_000));
  const [{ data: days }, { data: shelf }, { data: fz }] = await Promise.all([
    admin.from('ka_reading_days').select('day,seconds').eq('member_id', member.id).gte('day', since),
    admin.from('ka_reading').select('book_id,status,pdf_page,pdf_pages,audio_pos,audio_len,seconds,updated_at,book:ka_books(id,title,author,cover_url,pdf_path,pdf_file_id,audio_path,audio_file_id,active)')
      .eq('member_id', member.id).order('updated_at', { ascending: false }).limit(40),
    admin.from('ka_freeze_days').select('day').eq('member_id', member.id).gte('day', since)
  ]);
  const D = (days || []) as { day: string; seconds: number }[];
  const goalSec = (member.daily_goal_min || 15) * 60;
  // ❄️ Muzlatilgan kunlar seriyani uzmaydi
  const F = (fz || []).map(x => x.day as string);
  const st = computeStreak([...D, ...F.map(day => ({ day, seconds: goalSec }))], goalSec);
  const today = tashDay();
  const week: { day: string; min: number }[] = [];
  for (let i = 6; i >= 0; i--) { const d = tashDay(new Date(Date.now() - i * 86400_000)); week.push({ day: d, min: Math.round((D.find(x => x.day === d)?.seconds || 0) / 60) }); }
  const totalSec = D.reduce((s, d) => s + d.seconds, 0);
  const sv = { ...extra, best: st.best, totalSec };
  const items = (shelf || []).filter(r => (r.book as any)?.active).map(r => {
    const b = r.book as any;
    const pct = r.status === 'finished' ? 100 : r.pdf_pages ? Math.round(r.pdf_page / r.pdf_pages * 100) : r.audio_len ? Math.round(r.audio_pos / r.audio_len * 100) : 0;
    return { id: b.id, title: b.title, author: b.author, cover: b.cover_url, status: r.status, pct, page: r.pdf_page, pages: r.pdf_pages, pos: r.audio_pos, len: r.audio_len,
      pdf: !!(b.pdf_path || b.pdf_file_id), audio: !!(b.audio_path || b.audio_file_id), min: Math.round(r.seconds / 60) };
  });
  return {
    goal: member.daily_goal_min || 15, todayMin: Math.round((D.find(x => x.day === today)?.seconds || 0) / 60),
    streak: st.streak, best: st.best, doneToday: st.doneToday, freezes: member.freezes ?? 0, frozen: F, week, totalMin: Math.round(totalSec / 60),
    shelf: items, badges: BADGES.map(b => ({ icon: b.icon, name: b.name, got: b.test(sv) }))
  };
}

/** Kechki eslatma: seriyasi ≥2 bo'lgan, bugun maqsadni bajarmaganlarga (Toshkent 19:00–21:00, kuniga 1 marta) */
export async function streakReminders() {
  const h = (new Date().getUTCHours() + 5) % 24;
  if (h < 19 || h >= 21) return { skipped: 'vaqt emas' };
  const today = tashDay();
  const since = tashDay(new Date(Date.now() - 45 * 86400_000));
  const { data: rows } = await admin.from('ka_reading_days').select('member_id,day,seconds').gte('day', since).limit(50000);
  const by = new Map<number, { day: string; seconds: number }[]>();
  (rows || []).forEach(r => { if (!by.has(r.member_id)) by.set(r.member_id, []); by.get(r.member_id)!.push(r); });
  if (!by.size) return { sent: 0 };
  const { data: mem } = await admin.from('ka_members').select('id,chat_id,full_name,daily_goal_min,streak_reminded,status').in('id', [...by.keys()]);
  const app = await getSetting<string>('miniAppUrl', '');
  let sent = 0;
  for (const m of mem || []) {
    if (!m.chat_id || m.status !== 'active' || m.streak_reminded === today) continue;
    const st = computeStreak(by.get(m.id)!, (m.daily_goal_min || 15) * 60);
    if (st.doneToday || st.streak < 2) continue;
    const left = (m.daily_goal_min || 15) - Math.round((by.get(m.id)!.find(x => x.day === today)?.seconds || 0) / 60);
    await send(m.chat_id, `🔥 <b>${esc(m.full_name.split(' ').slice(-1)[0])}, ${st.streak} kunlik seriyangizni uzmang!</b>\nBugungi maqsadga yana <b>${Math.max(1, left)} daqiqa</b> qoldi. Bir necha sahifa o‘qing yoki audio tinglang 📖🎧`,
      app ? { reply_markup: { inline_keyboard: [[{ text: '📖 Davom ettirish', web_app: { url: app } }]] } } : {}).catch(() => null);
    await admin.from('ka_members').update({ streak_reminded: today }).eq('id', m.id);
    sent++; await sleep(40);
    if (sent >= 300) break;
  }
  return { sent };
}
