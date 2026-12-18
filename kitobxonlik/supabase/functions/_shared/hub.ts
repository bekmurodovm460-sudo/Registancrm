// =========================================================
// 📚 Kitobxon markazi
//   ⏱ O'qish seansi (Bookly)  📓 Kitob kundaligi (Notion)  🏅 Ligalar + ❄️ muzlatish (Duolingo)
// =========================================================
import { admin, esc, send, sleep } from './common.ts';
import { computeStreak, tashDay } from './reading.ts';

// deno-lint-ignore no-explicit-any
type Member = any;
const MAX_SESSION = 3 * 3600;          // bitta seans — 3 soatgacha
export const TIERS = [
  { name: 'Bronza', icon: '🥉' }, { name: 'Kumush', icon: '🥈' }, { name: 'Oltin', icon: '🥇' },
  { name: 'Zumrad', icon: '💚' }, { name: 'Olmos', icon: '💎' }
];
const GROUP = 20, UP = 5, DOWN = 5;

/** Toshkent bo'yicha hafta boshi (dushanba) */
export function weekStart(d = new Date()) {
  const t = new Date(d.getTime() + 5 * 3600_000);
  const dow = (t.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - dow)).toISOString().slice(0, 10);
}
const addDays = (day: string, n: number) => new Date(new Date(day + 'T00:00:00Z').getTime() + n * 86400_000).toISOString().slice(0, 10);

// ---------------------------------------------------------
// ⏱ O'qish seansi
// ---------------------------------------------------------
export async function sessionStart(m: Member, body: Record<string, unknown>) {
  // Ochiq qolgan eski seanslarni yopamiz (hisobga olinmaydi)
  await admin.from('ka_sessions').update({ ended_at: new Date().toISOString() }).eq('member_id', m.id).is('ended_at', null);
  const bookId = Number(body.bookId) || null;
  let pageFrom: number | null = null;
  if (bookId) {
    const { data: r } = await admin.from('ka_reading').select('pdf_page').eq('member_id', m.id).eq('book_id', bookId).maybeSingle();
    pageFrom = r?.pdf_page || null;
    await admin.from('ka_reading').upsert({ member_id: m.id, book_id: bookId, status: 'reading', updated_at: new Date().toISOString() }, { onConflict: 'member_id,book_id', ignoreDuplicates: true });
  }
  const { data, error } = await admin.from('ka_sessions').insert({ member_id: m.id, book_id: bookId, page_from: pageFrom, sound: String(body.sound || '').slice(0, 20) || null }).select('id,started_at').single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data.id, startedAt: data.started_at, pageFrom };
}

export async function sessionEnd(m: Member, body: Record<string, unknown>) {
  const { data: s } = await admin.from('ka_sessions').select('*').eq('id', Number(body.id)).eq('member_id', m.id).is('ended_at', null).maybeSingle();
  if (!s) return { ok: false, error: 'Seans topilmadi' };
  // Soxtalashtirmaslik: soniyalar server vaqtidan oshmaydi, pauzalar hisobga olinmaydi
  const wall = Math.floor((Date.now() - new Date(s.started_at).getTime()) / 1000);
  const sec = Math.max(0, Math.min(MAX_SESSION, wall + 5, Math.round(Number(body.seconds) || 0)));
  const pageTo = body.pageTo != null && body.pageTo !== '' ? Math.max(0, Math.min(100000, Math.round(Number(body.pageTo)))) : null;
  await admin.from('ka_sessions').update({ ended_at: new Date().toISOString(), seconds: sec, page_to: pageTo }).eq('id', s.id);
  const day = tashDay();
  if (sec > 0) {
    const { data: d } = await admin.from('ka_reading_days').select('seconds').eq('member_id', m.id).eq('day', day).maybeSingle();
    if (d) await admin.from('ka_reading_days').update({ seconds: d.seconds + sec }).eq('member_id', m.id).eq('day', day);
    else await admin.from('ka_reading_days').insert({ member_id: m.id, day, seconds: sec });
  }
  let book = null, pages = 0, speed = null as number | null, leftMin = null as number | null, total = null as number | null;
  if (s.book_id) {
    const [{ data: b }, { data: r }] = await Promise.all([
      admin.from('ka_books').select('id,title,pages').eq('id', s.book_id).maybeSingle(),
      admin.from('ka_reading').select('seconds,pdf_pages').eq('member_id', m.id).eq('book_id', s.book_id).maybeSingle()
    ]);
    book = b;
    total = b?.pages || r?.pdf_pages || null;
    const upd: Record<string, unknown> = { seconds: (r?.seconds || 0) + sec, updated_at: new Date().toISOString() };
    if (pageTo != null) { upd.pdf_page = pageTo; if (total) upd.pdf_pages = total; }
    await admin.from('ka_reading').update(upd).eq('member_id', m.id).eq('book_id', s.book_id);
    if (pageTo != null && s.page_from != null && pageTo > s.page_from) pages = pageTo - s.page_from;
    else if (pageTo != null && s.page_from == null) pages = 0;
    // Tezlik: barcha seanslar bo'yicha (sahifa/soat)
    const { data: all } = await admin.from('ka_sessions').select('seconds,page_from,page_to').eq('member_id', m.id).not('page_to', 'is', null).not('page_from', 'is', null).gt('seconds', 120).order('id', { ascending: false }).limit(30);
    const P = (all || []).filter(x => x.page_to > x.page_from);
    const ps = P.reduce((a, x) => a + (x.page_to - x.page_from), 0), ss = P.reduce((a, x) => a + x.seconds, 0);
    if (ps > 0 && ss > 0) speed = Math.round(ps / (ss / 3600));
    if (speed && total && pageTo != null && total > pageTo) leftMin = Math.round((total - pageTo) / speed * 60);
  }
  const { data: today } = await admin.from('ka_reading_days').select('seconds').eq('member_id', m.id).eq('day', day).maybeSingle();
  const xp = Math.floor(sec / 60) + (sec >= 600 ? 5 : 0);
  await leagueJoin(m).catch(() => null);
  return { ok: true, seconds: sec, minutes: Math.round(sec / 60), pages, speed, leftMin, total, pageTo, book, xp, todayMin: Math.round((today?.seconds || 0) / 60), goal: m.daily_goal_min || 15 };
}

/** Seanslar statistikasi (Bookly) — 30 kun */
export async function sessionStats(m: Member) {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { data: ss } = await admin.from('ka_sessions').select('started_at,seconds,page_from,page_to,book:ka_books(title)').eq('member_id', m.id).not('ended_at', 'is', null).gte('started_at', since).order('started_at', { ascending: false }).limit(200);
  const S = (ss || []).filter(x => x.seconds > 0);
  const hours = new Array(24).fill(0);
  S.forEach(x => { hours[(new Date(x.started_at).getUTCHours() + 5) % 24] += x.seconds; });
  const bestH = hours.indexOf(Math.max(...hours));
  const P = S.filter(x => x.page_from != null && x.page_to != null && x.page_to > x.page_from);
  const pages = P.reduce((a, x) => a + (x.page_to - x.page_from), 0), psec = P.reduce((a, x) => a + x.seconds, 0);
  return {
    count: S.length, minutes: Math.round(S.reduce((a, x) => a + x.seconds, 0) / 60), pages,
    speed: pages && psec ? Math.round(pages / (psec / 3600)) : null,
    longest: Math.round(Math.max(0, ...S.map(x => x.seconds)) / 60),
    bestHour: S.length ? bestH : null,
    // deno-lint-ignore no-explicit-any
    recent: S.slice(0, 8).map(x => ({ at: x.started_at, min: Math.round(x.seconds / 60), pages: x.page_to != null && x.page_from != null ? Math.max(0, x.page_to - x.page_from) : null, title: (x.book as any)?.title || null }))
  };
}

// ---------------------------------------------------------
// 📓 Kitob kundaligi (Notion uslubi)
// ---------------------------------------------------------
export const JOURNAL_FIELDS = [
  { key: 'idea', icon: '💡', title: 'Asosiy g‘oya', hint: 'Kitob nima haqida? 2–3 gapda' },
  { key: 'heroes', icon: '👤', title: 'Qahramonlar', hint: 'Kim yoqdi, kim yoqmadi va nega?' },
  { key: 'moment', icon: '⭐', title: 'Eng yorqin lahza', hint: 'Qaysi voqea esingizda qoldi?' },
  { key: 'lesson', icon: '🎓', title: 'Nima o‘rgandim', hint: 'Hayotimda nimani o‘zgartiraman?' },
  { key: 'advice', icon: '🤝', title: 'Kimga tavsiya qilaman', hint: 'Do‘stimga bir gap bilan' }
];
const NOTE_KINDS = ['thought', 'quote', 'question', 'word'];

export async function journalGet(m: Member, bookId: number) {
  const [{ data: j }, { data: notes }, { data: b }, { data: r }] = await Promise.all([
    admin.from('ka_journal').select('fields,rating,updated_at').eq('member_id', m.id).eq('book_id', bookId).maybeSingle(),
    admin.from('ka_notes').select('id,kind,text,page,pinned,created_at').eq('member_id', m.id).eq('book_id', bookId).order('pinned', { ascending: false }).order('id', { ascending: false }).limit(300),
    admin.from('ka_books').select('id,title,author,cover_url,pages').eq('id', bookId).maybeSingle(),
    admin.from('ka_reading').select('status,pdf_page,pdf_pages,seconds,started_at,finished_at').eq('member_id', m.id).eq('book_id', bookId).maybeSingle()
  ]);
  if (!b) return { ok: false, error: 'Kitob topilmadi' };
  const { count: sessions } = await admin.from('ka_sessions').select('id', { count: 'exact', head: true }).eq('member_id', m.id).eq('book_id', bookId).gt('seconds', 0);
  return { ok: true, book: { id: b.id, title: b.title, author: b.author, cover: b.cover_url, pages: b.pages }, reading: r, sessions: sessions || 0,
    template: JOURNAL_FIELDS, fields: j?.fields || {}, rating: j?.rating || null, notes: notes || [] };
}

export async function journalSave(m: Member, body: Record<string, unknown>) {
  const bookId = Number(body.bookId);
  const { data: b } = await admin.from('ka_books').select('id').eq('id', bookId).maybeSingle();
  if (!b) return { ok: false, error: 'Kitob topilmadi' };
  const f: Record<string, string> = {};
  const src = (body.fields || {}) as Record<string, unknown>;
  for (const x of JOURNAL_FIELDS) if (src[x.key] != null) f[x.key] = String(src[x.key]).slice(0, 3000);
  const { data: cur } = await admin.from('ka_journal').select('fields').eq('member_id', m.id).eq('book_id', bookId).maybeSingle();
  const rating = body.rating != null ? Math.max(1, Math.min(5, Math.round(Number(body.rating)))) || null : undefined;
  await admin.from('ka_journal').upsert({ member_id: m.id, book_id: bookId, fields: { ...(cur?.fields || {}), ...f }, ...(rating !== undefined ? { rating } : {}), updated_at: new Date().toISOString() });
  return { ok: true };
}

export async function noteAdd(m: Member, body: Record<string, unknown>) {
  const kind = NOTE_KINDS.includes(String(body.kind)) ? String(body.kind) : 'thought';
  const text = String(body.text || '').trim().slice(0, 2000);
  if (text.length < 2) return { ok: false, error: 'Matn yozing' };
  const bookId = Number(body.bookId) || null;
  const page = body.page != null && body.page !== '' ? Math.max(0, Math.min(100000, Math.round(Number(body.page)))) : null;
  const { data, error } = await admin.from('ka_notes').insert({ member_id: m.id, book_id: bookId, kind, text, page }).select('id,kind,text,page,pinned,created_at').single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, note: data };
}
export async function noteEdit(m: Member, body: Record<string, unknown>) {
  const id = Number(body.id);
  if (body.del) { await admin.from('ka_notes').delete().eq('id', id).eq('member_id', m.id); return { ok: true }; }
  const upd: Record<string, unknown> = {};
  if (body.pinned !== undefined) upd.pinned = !!body.pinned;
  if (body.text !== undefined) { const t = String(body.text).trim().slice(0, 2000); if (t.length < 2) return { ok: false, error: 'Matn yozing' }; upd.text = t; }
  await admin.from('ka_notes').update(upd).eq('id', id).eq('member_id', m.id);
  return { ok: true };
}

/** Barcha kundaliklar ro'yxati (Notion «sahifalar» kabi) + so'nggi yozuvlar */
export async function journals(m: Member) {
  const [{ data: notes }, { data: js }, { data: rd }] = await Promise.all([
    admin.from('ka_notes').select('id,book_id,kind,text,page,created_at').eq('member_id', m.id).order('id', { ascending: false }).limit(400),
    admin.from('ka_journal').select('book_id,rating,fields,updated_at').eq('member_id', m.id),
    admin.from('ka_reading').select('book_id,status,updated_at').eq('member_id', m.id).order('updated_at', { ascending: false }).limit(60)
  ]);
  const ids = new Set<number>();
  (rd || []).forEach(x => ids.add(x.book_id)); (notes || []).forEach(x => x.book_id && ids.add(x.book_id)); (js || []).forEach(x => ids.add(x.book_id));
  const { data: books } = ids.size ? await admin.from('ka_books').select('id,title,author,cover_url').in('id', [...ids]) : { data: [] };
  const N = notes || [];
  const pages = (books || []).map(b => {
    const j = (js || []).find(x => x.book_id === b.id), r = (rd || []).find(x => x.book_id === b.id);
    const bn = N.filter(x => x.book_id === b.id);
    const filled = j ? JOURNAL_FIELDS.filter(f => String(j.fields?.[f.key] || '').trim()).length : 0;
    return { id: b.id, title: b.title, author: b.author, cover: b.cover_url, status: r?.status || null, rating: j?.rating || null, notes: bn.length, filled, of: JOURNAL_FIELDS.length,
      at: [j?.updated_at, bn[0]?.created_at, r?.updated_at].filter(Boolean).sort().pop() };
  }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const words = N.filter(x => x.kind === 'word').length, quotes = N.filter(x => x.kind === 'quote').length;
  return { ok: true, pages, recent: N.slice(0, 12).map(x => ({ ...x, book: (books || []).find(b => b.id === x.book_id)?.title || null })), totals: { notes: N.length, words, quotes } };
}

// ---------------------------------------------------------
// 🏅 Ligalar (Duolingo uslubi)
// ---------------------------------------------------------
export async function leagueJoin(m: Member) {
  const week = weekStart();
  const { data: me } = await admin.from('ka_league').select('*').eq('week', week).eq('member_id', m.id).maybeSingle();
  if (me) return me;
  const tier = Math.max(0, Math.min(TIERS.length - 1, m.league_tier || 0));
  const { data: rows } = await admin.from('ka_league').select('grp').eq('week', week).eq('tier', tier);
  const cnt = new Map<number, number>();
  (rows || []).forEach(r => cnt.set(r.grp, (cnt.get(r.grp) || 0) + 1));
  let grp = 1;
  while ((cnt.get(grp) || 0) >= GROUP) grp++;
  const { data } = await admin.from('ka_league').upsert({ week, member_id: m.id, tier, grp }, { onConflict: 'week,member_id', ignoreDuplicates: true }).select('*').maybeSingle();
  return data || { week, member_id: m.id, tier, grp };
}

export async function leagueView(m: Member) {
  const me = await leagueJoin(m);
  const week = me.week;
  const { data: mates } = await admin.from('ka_league').select('member_id,member:ka_members(full_name,city,photo_url)').eq('week', week).eq('tier', me.tier).eq('grp', me.grp);
  const ids = (mates || []).map(x => x.member_id);
  const { data: xp } = await admin.rpc('ka_week_xp', { p_from: week, p_ids: ids });
  const X = new Map<number, number>((xp || []).map((x: { member_id: number; xp: number }) => [x.member_id, Number(x.xp) || 0]));
  // deno-lint-ignore no-explicit-any
  const list = (mates || []).map((x: any) => ({ id: x.member_id as number, name: (x.member as any)?.full_name || '—', photo: (x.member as any)?.photo_url || null, xp: X.get(x.member_id) || 0, me: x.member_id === m.id }))
    .sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name)).map((x, i) => ({ ...x, rank: i + 1 }));
  const end = new Date(new Date(addDays(week, 7) + 'T00:00:00Z').getTime() - 5 * 3600_000);
  const { data: last } = await admin.from('ka_league').select('result,final_rank,tier').eq('member_id', m.id).eq('week', addDays(week, -7)).maybeSingle();
  return {
    ok: true, tier: me.tier, tierName: TIERS[me.tier].name, tierIcon: TIERS[me.tier].icon, tiers: TIERS,
    up: me.tier < TIERS.length - 1 ? UP : 0, down: me.tier > 0 ? DOWN : 0, list, endsAt: end.toISOString(), last: last || null,
    rules: '1 daqiqa o‘qish = 1 XP · seans (10+ daq) = +5 · kundalik yozuvi = +2 · test va kitob ballari ×2'
  };
}

/** Cron: o'tgan haftani yopish — ko'tarilish / tushish (bir marta) */
export async function leagueRollover() {
  const prev = addDays(weekStart(), -7);
  const { data: rows } = await admin.from('ka_league').select('member_id,tier,grp').eq('week', prev).is('result', null).limit(2000);
  if (!rows?.length) return { closed: 0 };
  const groups = new Map<string, number[]>();
  rows.forEach(r => { const k = `${r.tier}:${r.grp}`; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(r.member_id); });
  let closed = 0;
  for (const [k, ids] of groups) {
    const tier = Number(k.split(':')[0]);
    const { data: xp } = await admin.rpc('ka_week_xp', { p_from: prev, p_ids: ids });
    const L = ids.map(id => ({ id, xp: (xp || []).find((x: { member_id: number }) => x.member_id === id)?.xp || 0 })).sort((a, b) => b.xp - a.xp);
    const { data: mem } = await admin.from('ka_members').select('id,chat_id,full_name,status').in('id', ids);
    for (let i = 0; i < L.length; i++) {
      const x = L[i], rank = i + 1;
      let res = 'stay', nt = tier;
      if (x.xp > 0 && rank <= UP && tier < TIERS.length - 1) { res = 'up'; nt = tier + 1; }
      else if (tier > 0 && (x.xp === 0 || (L.length > DOWN * 2 && rank > L.length - DOWN))) { res = 'down'; nt = tier - 1; }
      await admin.from('ka_league').update({ final_xp: x.xp, final_rank: rank, result: res }).eq('week', prev).eq('member_id', x.id);
      if (nt !== tier) await admin.from('ka_members').update({ league_tier: nt }).eq('id', x.id);
      const mm = (mem || []).find(z => z.id === x.id);
      if (mm?.chat_id && mm.status === 'active' && x.xp > 0) {
        const t = res === 'up' ? `🎉 <b>Tabriklaymiz!</b> Siz ${TIERS[tier].icon} ${TIERS[tier].name} ligasida <b>${rank}-o‘rin</b> (${x.xp} XP) oldingiz va ${TIERS[nt].icon} <b>${TIERS[nt].name}</b> ligasiga ko‘tarildingiz!`
          : res === 'down' ? `📉 O‘tgan hafta ${TIERS[tier].name} ligasida ${rank}-o‘rin (${x.xp} XP). Bu hafta ${TIERS[nt].icon} ${TIERS[nt].name} ligasidasiz — qaytib chiqing, siz bunga qodirsiz! 💪`
            : `🏅 O‘tgan hafta ${TIERS[tier].icon} ${TIERS[tier].name} ligasida <b>${rank}-o‘rin</b> (${x.xp} XP). Yangi hafta boshlandi — TOP-${UP} ga kiring va ko‘tariling!`;
        await send(mm.chat_id, t).catch(() => null); await sleep(40);
      }
      closed++;
    }
  }
  return { closed };
}

// ---------------------------------------------------------
// ❄️ Seriyani muzlatish
// ---------------------------------------------------------
/** Har 7 kunlik seriya uchun +1 muzlatish (ko'pi bilan 2) — 'me' chaqirilganda */
export async function freezeEarn(m: Member, streak: number) {
  const today = tashDay();
  if (streak > 0 && streak % 7 === 0 && m.freeze_mark !== today && (m.freezes ?? 0) < 2) {
    await admin.from('ka_members').update({ freezes: (m.freezes ?? 0) + 1, freeze_mark: today }).eq('id', m.id);
    return true;
  }
  return false;
}

/** Cron (Toshkent 00:00–02:00): kecha o'qimagan, lekin seriyasi bor kitobxon — muzlatish avtomatik ishlatiladi */
export async function freezeApply() {
  const h = (new Date().getUTCHours() + 5) % 24;
  if (h >= 2) return { skipped: true };
  const y = tashDay(new Date(Date.now() - 86400_000)), y2 = tashDay(new Date(Date.now() - 2 * 86400_000));
  const { data: mem } = await admin.from('ka_members').select('id,chat_id,daily_goal_min,freezes,status').gt('freezes', 0).eq('status', 'active').limit(5000);
  if (!mem?.length) return { used: 0 };
  const since = tashDay(new Date(Date.now() - 60 * 86400_000));
  let used = 0;
  for (const m of mem) {
    const [{ data: days }, { data: fz }] = await Promise.all([
      admin.from('ka_reading_days').select('day,seconds').eq('member_id', m.id).gte('day', since),
      admin.from('ka_freeze_days').select('day').eq('member_id', m.id).gte('day', since)
    ]);
    const goal = (m.daily_goal_min || 15) * 60;
    const D = [...(days || []), ...(fz || []).map(x => ({ day: x.day, seconds: goal }))];
    const ok = (d: string) => D.some(x => x.day === d && x.seconds >= goal);
    if (ok(y) || !ok(y2)) continue;
    const { error } = await admin.from('ka_freeze_days').insert({ member_id: m.id, day: y });
    if (error) continue;
    await admin.from('ka_members').update({ freezes: m.freezes - 1 }).eq('id', m.id);
    const st = computeStreak([...D, { day: y, seconds: goal }], goal);
    if (m.chat_id) await send(m.chat_id, `❄️ Kecha o‘qishga ulgurmadingiz — <b>seriyangiz muzlatildi</b> va saqlanib qoldi (🔥 ${st.streak} kun).\nQolgan muzlatishlar: ${m.freezes - 1}. Bugun o‘qib, seriyani davom ettiring! 📖`).catch(() => null);
    used++; await sleep(40);
  }
  return { used };
}

export { esc };
