// =========================================================
// 🎮 O'yinlar: ♟ Shahmat · 🕵️ Mafiya · 🧠 Zakovat (jamoaviy savol-javob)
//  Kirish: Mini App (Telegram initData) yoki jonli dars (davomat tokeni «a», ustoz = a.st)
//  Hamma qoida serverda tekshiriladi: shahmat yurishlari (chess.js), mafiya rollari va
//  zakovat javoblari brauzerga faqat vaqti kelganda chiqadi.
// =========================================================
import { Chess } from 'npm:chess.js@1.0.0';
import { aliveOf, chessClock, chessStart, mafiaAdvance, mafiaStart, mafiaWin, ROLE, shuffle, short, TEAM_NAMES, zCheck, zReveal, zTeamOf, zTick, type Game, type Player } from './logic.ts';
import { admin, botToken, callerStaff, cors, getSecret, json } from '../_shared/common.ts';

// deno-lint-ignore no-explicit-any
type Any = any;
type Me = { voter: string; name: string; memberId: number | null; staff: boolean; meetingId: number | null };

const enc = new TextEncoder();
const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
const err = (error: string, status = 400) => json({ ok: false, error }, status);
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => CODE_ABC[b % CODE_ABC.length]).join('');

// ---------------- Kirish ----------------
const b64u = (b: Uint8Array) => { let s = ''; b.forEach(x => { s += String.fromCharCode(x); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function hmac(key: Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
async function verifyInitData(initData: string, token: string) {
  if (!initData || !token) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dcs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  if (hex(await hmac(await hmac(enc.encode('WebAppData'), token), dcs)) !== hash) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null;
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}
type Att = { m: number; mb?: number; st?: string; g?: string; n: string; e: number };
async function readAttend(t: string): Promise<Att | null> {
  const [body, sig] = String(t || '').split('.');
  if (!body || !sig) return null;
  if (b64u(await hmac(enc.encode(await getSecret('meet_secret')), body)) !== sig) return null;
  try { const a = JSON.parse(new TextDecoder().decode(unb64u(body))) as Att; return a.e > Date.now() / 1000 ? a : null; } catch { return null; }
}
async function whoAmI(body: Any): Promise<Me | Response> {
  if (body.a) {
    const a = await readAttend(String(body.a));
    if (!a) return err('Sessiya tugadi — darsga qayta kiring', 401);
    const voter = a.st ? `s${a.st}` : a.g ? `g${a.g}` : `m${a.mb}`;
    return { voter, name: clip(a.n, 60) || 'Mehmon', memberId: a.mb || null, staff: !!a.st, meetingId: a.m };
  }
  const user = await verifyInitData(String(body.initData || ''), await botToken());
  if (!user?.id) return err('Ilovani Telegram bot ichidan oching', 401);
  const { data: m } = await admin.from('ka_members').select('id,full_name,status').eq('tg_user_id', user.id).maybeSingle();
  if (!m) return err('Avval botda ro‘yxatdan o‘ting', 403);
  if (m.status === 'blocked') return err('Hisobingiz cheklangan', 403);
  return { voter: `m${m.id}`, name: m.full_name || 'Kitobxon', memberId: m.id, staff: false, meetingId: null };
}

// ---------------- Saqlash (raqobatsiz: rev bo'yicha) ----------------
async function load(id: number) {
  const [{ data: g }, { data: ps }] = await Promise.all([
    admin.from('ka_games').select('*').eq('id', id).maybeSingle(),
    admin.from('ka_game_players').select('*').eq('game_id', id).order('seat')
  ]);
  return { g: g as Game | null, ps: (ps || []) as Player[] };
}
class Retry extends Error {}
/** O'yinni o'zgartirish: fn g.state/g.secret/g.status'ni o'zgartiradi; boshqa so'rov oldin yozgan bo'lsa — qaytadan */
async function mutate(id: number, fn: (g: Game, ps: Player[]) => Promise<string | void> | string | void): Promise<{ g: Game; ps: Player[]; error?: string }> {
  for (let i = 0; i < 5; i++) {
    const { g, ps } = await load(id);
    if (!g) return { g: g as unknown as Game, ps, error: 'O‘yin topilmadi' };
    const before = g.rev;
    const e = await fn(g, ps);
    if (e) return { g, ps, error: e };
    const { data } = await admin.from('ka_games').update({ state: g.state, secret: g.secret, status: g.status, rev: before + 1, updated_at: new Date().toISOString() })
      .eq('id', id).eq('rev', before).select('id');
    if (data?.length) { g.rev = before + 1; return { g, ps }; }
    await new Promise(r => setTimeout(r, 60 + Math.random() * 120));
  }
  return { g: null as unknown as Game, ps: [], error: 'Band — qayta urinib ko‘ring' };
}

// ---------------- Darsga ulash: ka_meetings.play → o'quvchilar dars holatida ko'radi ----------------
async function lessonPin(g: Game, on: boolean) {
  if (!g.meeting_id) return;
  const { data: m } = await admin.from('ka_meetings').select('rev,play').eq('id', g.meeting_id).maybeSingle();
  if (!m) return;
  if (!on && m.play?.id !== g.id) return;
  await admin.from('ka_meetings').update({ play: on ? { id: g.id, kind: g.kind, title: g.title, code: g.code } : null, rev: (m.rev || 0) + 1 }).eq('id', g.meeting_id);
}

// ---------------- Ball va reyting ----------------
async function award(memberId: number | null, title: string, points: number, ref: string) {
  if (!memberId || points <= 0) return;
  const since = new Date(Date.now() - 86400000).toISOString();
  const { count } = await admin.from('ka_completions').select('id', { count: 'exact', head: true }).eq('member_id', memberId).eq('kind', 'game').gte('created_at', since);
  if ((count || 0) >= 5) return;   // kuniga 5 tadan ortiq o'yin bali yo'q (aldashga qarshi)
  await admin.from('ka_completions').insert({ member_id: memberId, kind: 'game', title, points, ref }).then(() => {}, () => {});
}
async function stat(memberId: number | null, kind: string, won: boolean, rating?: number) {
  if (!memberId) return;
  const { data: s } = await admin.from('ka_game_stats').select('*').eq('member_id', memberId).eq('kind', kind).maybeSingle();
  await admin.from('ka_game_stats').upsert({ member_id: memberId, kind, played: (s?.played || 0) + 1, won: (s?.won || 0) + (won ? 1 : 0), rating: rating ?? s?.rating ?? 1000, updated_at: new Date().toISOString() });
}
const midOf = (v: string, ps: Player[]) => ps.find(p => p.voter === v)?.member_id || (v.startsWith('m') ? Number(v.slice(1)) || null : null);

// =========================================================
// ♟ Shahmat
// =========================================================
async function chessFinish(g: Game, ps: Player[]) {
  const st = g.state;
  if (!st.result || st.scored) return;
  st.scored = true;
  g.status = 'done';
  const w = midOf(st.white, ps), b = midOf(st.black, ps);
  const [sw, sb] = await Promise.all([w, b].map(m => m ? admin.from('ka_game_stats').select('rating').eq('member_id', m).eq('kind', 'chess').maybeSingle().then(r => r.data?.rating || 1000) : Promise.resolve(1000)));
  const scoreW = st.result === '1-0' ? 1 : st.result === '0-1' ? 0 : 0.5;
  const ew = 1 / (1 + 10 ** ((sb - sw) / 400));
  const nw = Math.round(sw + 24 * (scoreW - ew)), nb = Math.round(sb + 24 * ((1 - scoreW) - (1 - ew)));
  st.delta = { w: nw - sw, b: nb - sb };
  const tasks: Promise<unknown>[] = [stat(w, 'chess', scoreW === 1, nw), stat(b, 'chess', scoreW === 0, nb)];
  if ((st.moves?.length || 0) >= 10) {   // juda qisqa o'yinlarga ball yo'q
    if (scoreW === 1) tasks.push(award(w, '♟ Shahmatda g‘alaba', 5, `chess:${g.id}`));
    if (scoreW === 0) tasks.push(award(b, '♟ Shahmatda g‘alaba', 5, `chess:${g.id}`));
  }
  await Promise.all(tasks);
}

// =========================================================
// 🕵️ Mafiya
// =========================================================
async function mafiaFinish(g: Game, ps: Player[]) {
  const st = g.state;
  if (!st.winner || st.scored) return;
  st.scored = true;
  const R = g.secret.roles;
  await Promise.all(ps.map(p => {
    const won = (R[p.voter] === 'mafia') === (st.winner === 'mafia');
    const mid = midOf(p.voter, ps);
    return Promise.all([stat(mid, 'mafia', won), won ? award(mid, '🕵️ Mafiyada g‘alaba', 3, `mafia:${g.id}`) : null]);
  }));
}

// =========================================================
// 🧠 Zakovat
// =========================================================
async function zFinish(g: Game, ps: Player[]) {
  const st = g.state;
  if (st.scored) return;
  st.scored = true; g.status = 'done';
  const best = Math.max(0, ...st.teams.map((t: Any) => t.score));
  st.winners = best > 0 ? st.teams.map((t: Any, i: number) => t.score === best ? i : -1).filter((i: number) => i >= 0) : [];
  await Promise.all(ps.filter(p => st.members?.[p.voter] !== undefined).map(p => {
    const won = st.winners.includes(st.members[p.voter]);
    const mid = midOf(p.voter, ps);
    return Promise.all([stat(mid, 'zakovat', won), won ? award(mid, '🧠 Zakovatda g‘alaba', 5, `zakovat:${g.id}`) : null]);
  }));
}

// =========================================================
// Ko'rinish (har kimga o'zinikini)
// =========================================================
function view(g: Game, ps: Player[], me: Me) {
  const st = g.state || {};
  const isHost = g.host === me.voter || (me.staff && g.meeting_id === me.meetingId);
  const mine = ps.find(p => p.voter === me.voter);
  const out: Any = { id: g.id, kind: g.kind, status: g.status, code: g.code, title: g.title, rev: g.rev, host: g.host_name, isHost, joined: !!mine, me: me.voter, meeting: g.meeting_id,
    players: ps.map(p => ({ v: p.voter, name: short(p.name), seat: p.seat })), now: Date.now() };
  if (g.kind === 'chess') {
    out.state = { ...st };
    out.side = st.white === me.voter ? 'w' : st.black === me.voter ? 'b' : null;
  }
  if (g.kind === 'mafia') {
    const R = g.secret?.roles || {};
    const role = R[me.voter];
    const s: Any = { ...st };
    if (g.status !== 'done') {
      // Ovozlar faqat ovoz berishda ochiq; tungi harakatlar sir
      if (st.phase !== 'vote') delete s.votes;
    }
    out.state = s;
    if (role) {
      out.role = role; out.roleName = ROLE[role];
      out.alive = !!st.alive?.[me.voter];
      if (role === 'mafia') {
        out.team = Object.keys(R).filter(v => R[v] === 'mafia').map(v => ({ v, name: st.names?.[v] }));
        out.mchat = (g.secret.mchat || []).slice(-40);
        out.myNight = g.secret.night?.mafia?.[me.voter] || null;
        out.mafiaVotes = g.secret.night?.mafia || {};
      }
      if (role === 'doctor') out.myNight = g.secret.night?.doctor || null;
      if (role === 'detective') { out.myNight = g.secret.night?.detective || null; out.checks = g.secret.checks?.[me.voter] || []; }
    }
  }
  if (g.kind === 'zakovat') {
    const s: Any = { ...st, answers: {} };
    const myTeam = zTeamOf(st, me.voter);
    Object.entries(st.answers || {}).forEach(([i, a]: [string, Any]) => {
      s.answers[i] = (st.q?.revealed || isHost || Number(i) === myTeam) ? a : { done: true };
    });
    out.state = s;
    out.myTeam = myTeam;
    if (isHost && g.secret?.answer && !st.q?.revealed) out.hostAnswer = { answer: g.secret.answer, alts: g.secret.alts || [], comment: g.secret.comment || '' };
  }
  return out;
}

// Vaqtga bog'liq o'tishlar (har bir so'rovda yalqov tekshiruv)
async function tick(id: number) {
  const { g, ps } = await load(id);
  if (!g || g.status !== 'play') return { g, ps };
  const st = g.state, now = Date.now();
  const due = g.kind === 'chess' ? (!st.result && st.turnAt && (st[st.fen.split(' ')[1] === 'w' ? 'wt' : 'bt'] - (now - st.turnAt)) <= 0)
    : g.kind === 'mafia' ? (st.until && st.until <= now)
    : (st.q && !st.q.revealed && st.q.until <= now);
  if (!due) return { g, ps };
  const r = await mutate(id, async (x, xs) => {
    if (x.status !== 'play') return 'x';
    if (x.kind === 'chess') { chessClock(x.state, Date.now()); if (!x.state.result) return 'x'; await chessFinish(x, xs); }
    if (x.kind === 'mafia') { if (!mafiaAdvance(x)) return 'x'; if (x.state.winner) await mafiaFinish(x, xs); }
    if (x.kind === 'zakovat') { if (!zTick(x)) return 'x'; }
  });
  return r.error ? await load(id) : r;
}

// =========================================================
// Server
// =========================================================
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return err('POST kerak', 405);
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || '');

  // 🛠 CRM: zakovat savollari banki (xodim tokeni)
  if (action.startsWith('zq_admin')) {
    const staff = await callerStaff(req);
    if (!staff || !['admin', 'moderator'].includes(staff.role)) return err('Ruxsat yo‘q', 403);
    if (action === 'zq_admin_list') {
      const { data } = await admin.from('ka_zakovat_qs').select('*').order('id', { ascending: false }).limit(500);
      return json({ ok: true, items: data || [] });
    }
    if (action === 'zq_admin_save') {
      const row = { question: clip(body.question, 1200), answer: clip(body.answer, 200), alts: (Array.isArray(body.alts) ? body.alts : String(body.alts || '').split(/[;,\n]/)).map((s: string) => clip(s, 120)).filter(Boolean).slice(0, 10), comment: clip(body.comment, 800) || null, topic: clip(body.topic, 80) || null, active: body.active !== false };
      if (row.question.length < 10 || !row.answer) return err('Savol va javobni yozing');
      const q = body.id ? admin.from('ka_zakovat_qs').update(row).eq('id', Number(body.id)) : admin.from('ka_zakovat_qs').insert({ ...row, created_by: staff.id });
      const { error } = await q;
      return error ? err(error.message) : json({ ok: true });
    }
    if (action === 'zq_admin_del') { await admin.from('ka_zakovat_qs').delete().eq('id', Number(body.id)); return json({ ok: true }); }
    return err('Noma’lum amal');
  }

  const who = await whoAmI(body);
  if (who instanceof Response) return who;
  const me = who;
  const id = Number(body.id) || 0;

  // ---------- Ro'yxatlar ----------
  if (action === 'lobby') {
    const since = new Date(Date.now() - 3 * 3600000).toISOString();
    let q = admin.from('ka_games').select('id,kind,status,code,title,host_name,state,updated_at,meeting_id').neq('status', 'done').gte('updated_at', since).order('updated_at', { ascending: false }).limit(40);
    q = me.meetingId ? q.eq('meeting_id', me.meetingId) : q.is('meeting_id', null);
    const [{ data: gs }, { data: mine }, { data: stats }, { data: top }] = await Promise.all([
      q,
      admin.from('ka_game_players').select('game_id').eq('voter', me.voter).gte('joined_at', since),
      me.memberId ? admin.from('ka_game_stats').select('kind,played,won,rating').eq('member_id', me.memberId) : Promise.resolve({ data: [] }),
      admin.from('ka_game_stats').select('rating,won,played,member:ka_members(full_name)').eq('kind', 'chess').order('rating', { ascending: false }).limit(10)
    ]);
    const ids = (gs || []).map((g: Any) => g.id);
    const { data: cnt } = ids.length ? await admin.from('ka_game_players').select('game_id').in('game_id', ids) : { data: [] };
    const n = new Map<number, number>();
    (cnt || []).forEach((r: Any) => n.set(r.game_id, (n.get(r.game_id) || 0) + 1));
    const my = new Set((mine || []).map((r: Any) => r.game_id));
    return json({ ok: true, me: { name: short(me.name), staff: me.staff, lesson: !!me.meetingId }, games: (gs || []).map((g: Any) => ({ id: g.id, kind: g.kind, status: g.status, code: g.code, title: g.title, host: g.host_name, n: n.get(g.id) || 0, mine: my.has(g.id), min: g.state?.min })), stats: stats || [],
      top: (top || []).filter((t: Any) => t.played > 0).map((t: Any) => ({ name: short(t.member?.full_name || ''), rating: t.rating, won: t.won, played: t.played })) });
  }

  if (action === 'create') {
    const kind = String(body.kind);
    if (!['chess', 'mafia', 'zakovat'].includes(kind)) return err('O‘yin turi noto‘g‘ri');
    if (me.meetingId && kind !== 'chess' && !me.staff) return err('Darsda mafiya va zakovatni ustoz boshlaydi', 403);
    const o = body.opts || {};
    const state: Any = kind === 'chess' ? { min: Math.min(30, Math.max(1, Number(o.min) || 10)), inc: Math.min(10, Math.max(0, Number(o.inc) || 0)) }
      : kind === 'mafia' ? { phase: 'lobby', log: [], chat: [] }
      : { teams: Array.from({ length: Math.min(6, Math.max(2, Number(o.teams) || 2)) }, (_, i) => ({ name: TEAM_NAMES[i], score: 0 })), rounds: Math.min(30, Math.max(3, Number(o.rounds) || 10)), sec: Math.min(180, Math.max(20, Number(o.sec) || 60)), round: 0, q: null, answers: {}, history: [], members: {}, used: [], fastReveal: true };
    let g: Any = null;
    for (let i = 0; i < 4 && !g; i++) {
      const r = await admin.from('ka_games').insert({ kind, code: newCode(), title: clip(body.title, 80) || null, meeting_id: me.meetingId, host: me.voter, host_name: short(me.name), state }).select('*').single();
      if (!r.error) g = r.data;
    }
    if (!g) return err('Yaratib bo‘lmadi');
    // Mini App'da yaratuvchi o'yinchi ham; darsda ustoz — boshlovchi (o'ynamaydi)
    if (!(me.staff && kind !== 'chess')) await join(g.id, me);
    if (g.meeting_id && me.staff) await lessonPin(g, true);
    const L = await load(g.id);
    return json({ ok: true, game: view(L.g!, L.ps, me) });
  }

  if (action === 'join') {
    let gid = id;
    if (!gid && body.code) {
      const { data } = await admin.from('ka_games').select('id').eq('code', clip(body.code, 8).toUpperCase()).neq('status', 'done').maybeSingle();
      gid = data?.id || 0;
    }
    if (!gid) return err('Bunday kodli o‘yin topilmadi');
    const e = await join(gid, me, body.team);
    if (e) return err(e);
    const L = await load(gid);
    return json({ ok: true, game: view(L.g!, L.ps, me) });
  }

  if (!id) return err('O‘yin tanlanmagan');
  const L0 = await load(id);
  if (!L0.g) return err('O‘yin topilmadi', 404);
  if (L0.g.meeting_id && L0.g.meeting_id !== me.meetingId) return err('Bu o‘yin darsda o‘ynalmoqda', 403);
  const isHost = L0.g.host === me.voter || (me.staff && L0.g.meeting_id === me.meetingId);
  const inGame = L0.ps.some(p => p.voter === me.voter);
  const reply = async (r: { g: Game; ps: Player[]; error?: string }) => {
    if (r.error) return err(r.error);
    if (r.g.status === 'done' && L0.g!.status !== 'done') await lessonPin(r.g, false);
    return json({ ok: true, game: view(r.g, r.ps, me) });
  };

  if (action === 'state') {
    const r = await tick(id);
    if (r.g?.status === 'done' && L0.g.status !== 'done') await lessonPin(r.g, false);
    if (inGame) admin.from('ka_game_players').update({ seen_at: new Date().toISOString() }).eq('game_id', id).eq('voter', me.voter).then(() => {}, () => {});
    return json({ ok: true, game: view(r.g!, r.ps, me) });
  }

  if (action === 'leave') {
    if (L0.g.status === 'lobby') {
      await admin.from('ka_game_players').delete().eq('game_id', id).eq('voter', me.voter);
      if (L0.g.kind === 'zakovat') await mutate(id, g => { delete g.state.members?.[me.voter]; });
      if (isHost && L0.ps.length <= 1) await admin.from('ka_games').update({ status: 'done' }).eq('id', id);
      return json({ ok: true });
    }
    if (L0.g.kind === 'chess' && L0.g.status === 'play' && inGame) return reply(await mutate(id, async (g, ps) => {
      const st = g.state; if (st.result) return;
      st.result = st.white === me.voter ? '0-1' : '1-0'; st.reason = 'taslim bo‘ldi';
      await chessFinish(g, ps);
    }));
    return json({ ok: true });
  }

  if (action === 'end') {
    if (!isHost) return err('Faqat boshlovchi', 403);
    return reply(await mutate(id, async (g, ps) => {
      if (g.kind === 'zakovat') { if (g.state.q && !g.state.q.revealed) zReveal(g); await zFinish(g, ps); }
      else if (g.kind === 'mafia' && g.status === 'play') { g.state.phase = 'end'; g.state.reveal = { ...g.secret.roles }; g.state.log.push({ t: Date.now(), text: '⏹ O‘yin boshlovchi tomonidan to‘xtatildi.' }); }
      g.status = 'done';
    }));
  }

  // ---------- ♟ Shahmat ----------
  if (L0.g.kind === 'chess') {
    if (action === 'move') return reply(await mutate(id, async (g, ps) => {
      const st = g.state;
      if (g.status !== 'play' || st.result) return 'O‘yin tugagan';
      const turn = st.fen.split(' ')[1];
      if ((turn === 'w' ? st.white : st.black) !== me.voter) return 'Hozir raqibingiz navbati';
      chessClock(st, Date.now());
      if (st.result) { await chessFinish(g, ps); return; }
      const c = new Chess(st.fen);
      const uci = clip(body.uci, 6);
      let mv: Any = null;
      try { mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); } catch { mv = null; }
      if (!mv) return 'Bunday yurish mumkin emas';
      const side = turn === 'w' ? 'wt' : 'bt';
      st[side] = st[side] - (Date.now() - st.turnAt) + (st.inc || 0);
      st.turnAt = Date.now();
      st.fen = c.fen(); st.moves.push(mv.san); st.last = { from: mv.from, to: mv.to }; st.drawOffer = null;
      st.check = c.inCheck();
      if (c.isCheckmate()) { st.result = turn === 'w' ? '1-0' : '0-1'; st.reason = 'mat'; }
      else if (c.isStalemate()) { st.result = '½-½'; st.reason = 'pat'; }
      else if (c.isThreefoldRepetition()) { st.result = '½-½'; st.reason = 'uch marta takror'; }
      else if (c.isInsufficientMaterial()) { st.result = '½-½'; st.reason = 'mat uchun kuch yetmaydi'; }
      else if (c.isDraw()) { st.result = '½-½'; st.reason = '50 yurish qoidasi'; }
      if (st.result) await chessFinish(g, ps);
    }));
    if (action === 'draw') return reply(await mutate(id, async (g, ps) => {
      const st = g.state;
      if (g.status !== 'play' || st.result || ![st.white, st.black].includes(me.voter)) return 'Mumkin emas';
      if (st.drawOffer && st.drawOffer !== me.voter) { st.result = '½-½'; st.reason = 'kelishildi'; await chessFinish(g, ps); }
      else st.drawOffer = me.voter;
    }));
    return err('Noma’lum amal');
  }

  // ---------- 🕵️ Mafiya ----------
  if (L0.g.kind === 'mafia') {
    if (action === 'start') {
      if (!isHost) return err('Faqat boshlovchi', 403);
      return reply(await mutate(id, (g, ps) => {
        if (g.status !== 'lobby') return 'O‘yin allaqachon boshlangan';
        if (ps.length < 4) return 'Kamida 4 kishi kerak';
        mafiaStart(g, ps);
      }));
    }
    if (action === 'next') {
      if (!isHost) return err('Faqat boshlovchi', 403);
      return reply(await mutate(id, async (g, ps) => { if (!mafiaAdvance(g, true)) return 'Hozir o‘tib bo‘lmaydi'; if (g.state.winner) await mafiaFinish(g, ps); }));
    }
    if (action === 'act') return reply(await mutate(id, async (g, ps) => {
      const st = g.state, S = g.secret, R = S.roles || {};
      const role = R[me.voter], t = String(body.target || '');
      if (g.status !== 'play' || !st.alive?.[me.voter]) return 'Siz o‘yindan chiqqansiz';
      if (st.phase === 'night') {
        if (!st.alive[t]) return 'Tirik o‘yinchini tanlang';
        S.night ||= {};
        if (role === 'mafia') { if (R[t] === 'mafia') return 'O‘z sherigingizni tanlab bo‘lmaydi'; (S.night.mafia ||= {})[me.voter] = t; }
        else if (role === 'doctor') { if (S.lastSave === t && t === me.voter) return 'O‘zingizni ketma-ket ikki marta davolab bo‘lmaydi'; S.night.doctor = t; S.lastSave = t; }
        else if (role === 'detective') { if (t === me.voter) return 'O‘zingizni tekshirmaysiz'; if (S.night.detective) return 'Bu tun tekshirib bo‘ldingiz'; S.night.detective = t; }
        else return 'Tinch aholi tunda uxlaydi 😴';
        if (mafiaAdvance(g) && st.winner) await mafiaFinish(g, ps);
        return;
      }
      if (st.phase === 'vote') {
        if (t !== 'skip' && !st.alive[t]) return 'Tirik o‘yinchini tanlang';
        if (t === me.voter) return 'O‘zingizga ovoz bermaysiz';
        st.votes[me.voter] = t;
        if (mafiaAdvance(g) && st.winner) await mafiaFinish(g, ps);
        return;
      }
      return 'Hozir harakat vaqti emas';
    }));
    if (action === 'say') return reply(await mutate(id, g => {
      const st = g.state, R = g.secret.roles || {};
      const text = clip(body.text, 200);
      if (!text) return 'Matn bo‘sh';
      const msg = { v: me.voter, n: short(me.name), t: Date.now(), text };
      if (g.status === 'lobby' || g.status === 'done' || st.phase === 'end') { st.chat.push(msg); st.chat = st.chat.slice(-60); return; }
      if (!st.alive?.[me.voter]) return 'O‘yindan chiqqanlar gapirmaydi 🤐';
      if (st.phase === 'night') { if (R[me.voter] !== 'mafia') return 'Tunda faqat mafiya pichirlashadi'; g.secret.mchat.push(msg); g.secret.mchat = g.secret.mchat.slice(-60); return; }
      st.chat.push(msg); st.chat = st.chat.slice(-60);
    }));
    return err('Noma’lum amal');
  }

  // ---------- 🧠 Zakovat ----------
  if (action === 'team') return reply(await mutate(id, g => {
    const t = Number(body.team);
    if (!inGame) return 'Avval qo‘shiling';
    if (!(t >= 0 && t < g.state.teams.length)) return 'Jamoa noto‘g‘ri';
    if (g.state.q && !g.state.q.revealed) return 'Savol vaqtida jamoa almashtirilmaydi';
    g.state.members[me.voter] = t;
  }));
  if (action === 'shuffle') {
    if (!isHost) return err('Faqat boshlovchi', 403);
    return reply(await mutate(id, (g, ps) => {
      const pl = shuffle(ps.filter(p => !(p.voter === g.host && me.staff)));
      g.state.members = {};
      pl.forEach((p, i) => { g.state.members[p.voter] = i % g.state.teams.length; });
    }));
  }
  if (action === 'zq_next') {
    if (!isHost && !(inGame && L0.g.state.q?.revealed && Date.now() - (L0.g.state.q.at || 0) > L0.g.state.sec * 1000 + 15000)) return err('Keyingi savolni boshlovchi ochadi', 403);
    let custom: Any = null;
    if (isHost && body.question) {
      custom = { question: clip(body.question, 1200), answer: clip(body.answer, 200), alts: String(body.alts || '').split(/[;,\n]/).map(s => clip(s, 120)).filter(Boolean), comment: clip(body.comment, 600) };
      if (custom.question.length < 5 || !custom.answer) return err('Savol va to‘g‘ri javobni yozing');
    }
    let picked: Any = custom;
    if (!picked) {
      const used: number[] = L0.g.state.used || [];
      const { data: pool } = await admin.from('ka_zakovat_qs').select('id,question,answer,alts,comment').eq('active', true).limit(1000);
      const left = (pool || []).filter((q: Any) => !used.includes(q.id));
      if (!left.length) return err('Savollar banki tugadi — o‘z savolingizni yozing (CRM → 🧠 Zakovat savollari)');
      picked = left[Math.floor(Math.random() * left.length)];
    }
    return reply(await mutate(id, async (g, ps) => {
      const st = g.state;
      if (st.q && !st.q.revealed) return 'Avval javobni oching';
      if (st.round >= st.rounds) { await zFinish(g, ps); return; }
      if (g.status === 'lobby') {
        // Jamoasiz qolganlar avtomatik taqsimlanadi
        const counts = st.teams.map((_: Any, i: number) => Object.values(st.members).filter(x => x === i).length);
        ps.filter(p => st.members[p.voter] === undefined && !(p.voter === g.host && me.staff)).forEach(p => { const i = counts.indexOf(Math.min(...counts)); st.members[p.voter] = i; counts[i]++; });
        g.status = 'play';
      }
      st.round += 1;
      if (picked.id) st.used = [...(st.used || []), picked.id];
      st.q = { n: st.round, text: picked.question, until: Date.now() + st.sec * 1000, at: Date.now(), revealed: false };
      st.answers = {};
      g.secret = { answer: picked.answer, alts: picked.alts || [], comment: picked.comment || '' };
    }));
  }
  if (action === 'answer') return reply(await mutate(id, g => {
    const st = g.state, t = zTeamOf(st, me.voter);
    if (t === null || t === undefined) return 'Siz jamoada emassiz';
    if (!st.q || st.q.revealed || st.q.until < Date.now()) return 'Vaqt tugadi';
    const text = clip(body.text, 160);
    if (!text) return 'Javobni yozing';
    st.answers[t] = { text, by: short(me.name), at: Date.now() };
    zTick(g);
  }));
  if (action === 'reveal') {
    if (!isHost) return err('Faqat boshlovchi', 403);
    return reply(await mutate(id, g => { if (!zReveal(g)) return 'Hozir ochiladigan savol yo‘q'; }));
  }
  if (action === 'mark') {
    if (!isHost) return err('Faqat boshlovchi', 403);
    return reply(await mutate(id, g => {
      const st = g.state, i = Number(body.team), ok = !!body.ok;
      const a = st.answers[i]; if (!a || !st.q?.revealed) return 'Javob topilmadi';
      if (a.ok === ok) return;
      st.teams[i].score += ok ? 1 : -1; a.ok = ok;
      const h = st.history[st.history.length - 1]; const r = h?.res?.find((x: Any) => x.team === i); if (r) r.ok = ok;
    }));
  }
  return err('Noma’lum amal');
});

async function join(gid: number, me: Me, team?: unknown): Promise<string | void> {
  const { g, ps } = await load(gid);
  if (!g) return 'O‘yin topilmadi';
  if (g.meeting_id && g.meeting_id !== me.meetingId) return 'Bu o‘yin darsda — darsga kiring';
  if (!g.meeting_id && me.meetingId) return 'Bu o‘yin Mini App’da';
  if (ps.some(p => p.voter === me.voter)) return;
  if (g.status !== 'lobby') return g.kind === 'zakovat' && g.status === 'play' ? await lateJoin(g, ps, me, team) : 'O‘yin boshlanib bo‘lgan — tomosha qilishingiz mumkin';
  const cap = g.kind === 'chess' ? 2 : g.kind === 'mafia' ? 16 : 60;
  if (ps.length >= cap) return g.kind === 'chess' ? 'Bu stolda 2 kishi bor — tomosha qilishingiz mumkin' : 'Joy qolmadi';
  const { error } = await admin.from('ka_game_players').insert({ game_id: gid, voter: me.voter, member_id: me.memberId, name: me.name, seat: ps.length });
  if (error) return;
  if (g.kind === 'zakovat') await mutate(gid, x => { const st = x.state; const t = Number(team); if (t >= 0 && t < st.teams.length) st.members[me.voter] = t; });
  if (g.kind === 'chess' && ps.length + 1 === 2) {
    await mutate(gid, (x, xs) => { if (x.status !== 'lobby' || xs.length < 2) return 'x'; chessStart(x, xs); });
  }
}
async function lateJoin(g: Game, ps: Player[], me: Me, team: unknown) {
  await admin.from('ka_game_players').insert({ game_id: g.id, voter: me.voter, member_id: me.memberId, name: me.name, seat: ps.length }).then(() => {}, () => {});
  await mutate(g.id, x => {
    const st = x.state; let t = Number(team);
    if (!(t >= 0 && t < st.teams.length)) { const c = st.teams.map((_: Any, i: number) => Object.values(st.members).filter(y => y === i).length); t = c.indexOf(Math.min(...c)); }
    st.members[me.voter] = t;
  });
}
