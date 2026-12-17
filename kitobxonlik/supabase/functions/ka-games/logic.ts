// Sof o'yin qoidalari (bazasiz) — sinash oson bo'lishi uchun alohida
import { Chess } from 'npm:chess.js@1.0.0';
// deno-lint-ignore no-explicit-any
type Any = any;
export type Game = { id: number; kind: 'chess' | 'mafia' | 'zakovat'; status: 'lobby' | 'play' | 'done'; code: string; title: string | null; meeting_id: number | null; host: string; host_name: string | null; state: Any; secret: Any; rev: number; created_at: string; updated_at: string };
export type Player = { game_id: number; voter: string; member_id: number | null; name: string; seat: number; team: number | null; joined_at: string };

export const shuffle = <T>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

export const short = (n: string) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : (p[0] || 'Mehmon'); };

export function chessClock(st: Any, now: number) {
  if (st.result || !st.turnAt) return;
  const side = st.fen.split(' ')[1] === 'w' ? 'wt' : 'bt';
  const left = st[side] - (now - st.turnAt);
  if (left <= 0) { st[side] = 0; st.result = side === 'wt' ? '0-1' : '1-0'; st.reason = 'vaqt tugadi'; }
}

export function chessStart(g: Game, ps: Player[]) {
  const [a, b] = shuffle(ps.slice(0, 2));
  const min = Math.min(30, Math.max(1, Number(g.state.min) || 10));
  g.state = { ...g.state, fen: new Chess().fen(), moves: [], white: a.voter, black: b.voter, wn: short(a.name), bn: short(b.name), wt: min * 60000, bt: min * 60000, inc: (Number(g.state.inc) || 0) * 1000, turnAt: Date.now(), last: null, result: null, drawOffer: null };
  g.status = 'play';
}

export const ROLE = { mafia: '🕵️ Mafiya', doctor: '🩺 Shifokor', detective: '🔎 Komissar', citizen: '🙂 Tinch aholi' } as Record<string, string>;

export const NIGHT_MS = 45000, DAY_MS = 90000, VOTE_MS = 40000;

export function mafiaStart(g: Game, ps: Player[]) {
  const n = ps.length;
  const k = n >= 10 ? 3 : n >= 7 ? 2 : 1;
  const order = shuffle(ps.map(p => p.voter));
  const roles: Record<string, string> = {};
  order.forEach((v, i) => { roles[v] = i < k ? 'mafia' : i === k ? 'doctor' : i === k + 1 ? 'detective' : 'citizen'; });
  g.secret = { roles, night: {}, checks: {}, mchat: [] };
  g.state = { ...g.state, phase: 'night', day: 1, until: Date.now() + NIGHT_MS, alive: Object.fromEntries(order.map(v => [v, true])), names: Object.fromEntries(ps.map(p => [p.voter, short(p.name)])), log: [{ t: Date.now(), text: `🌙 1-tun. Shahar uxlaydi… Mafiya (${k} kishi) o‘ljasini tanlaydi.` }], chat: [], votes: {}, winner: null, reveal: {} };
  g.status = 'play';
}

export const aliveOf = (st: Any) => Object.keys(st.alive).filter(v => st.alive[v]);

export function mafiaWin(g: Game) {
  const st = g.state, R = g.secret.roles, al = aliveOf(st);
  const m = al.filter(v => R[v] === 'mafia').length;
  if (m === 0) st.winner = 'town';
  else if (m >= al.length - m) st.winner = 'mafia';
  if (st.winner) {
    st.phase = 'end'; st.until = 0; g.status = 'done';
    st.reveal = { ...R };
    st.log.push({ t: Date.now(), text: st.winner === 'town' ? '🏆 Tinch aholi g‘alaba qozondi! Shahar mafiyadan tozalandi.' : '🏆 Mafiya g‘alaba qozondi! Shahar ularning qo‘lida.' });
  }
  return !!st.winner;
}

export const plural = (votes: Record<string, string>) => {
  const c = new Map<string, number>();
  Object.values(votes).forEach(t => c.set(t, (c.get(t) || 0) + 1));
  const top = [...c.entries()].sort((a, b) => b[1] - a[1]);
  if (!top.length || (top[1] && top[1][1] === top[0][1])) return null;   // durrang — hech kim
  return top[0][0];
};

export function mafiaAdvance(g: Game, force = false) {
  const st = g.state, S = g.secret, R = S.roles, now = Date.now();
  if (st.phase === 'end' || st.phase === 'lobby') return false;
  const al = aliveOf(st);
  if (st.phase === 'night') {
    const need = al.filter(v => R[v] !== 'citizen');
    const n = S.night || {};
    const allDone = need.every(v => R[v] === 'mafia' ? n.mafia?.[v] : R[v] === 'doctor' ? n.doctor : n.detective);
    if (!force && !allDone && st.until > now) return false;
    const target = plural(n.mafia || {});
    const saved = target && n.doctor === target;
    if (n.detective) { const dv = al.find(v => R[v] === 'detective'); if (dv) (S.checks[dv] ||= []).push({ v: n.detective, mafia: R[n.detective] === 'mafia' }); }
    const text = !target ? '☀️ Tong otdi. Mafiya kelisha olmadi — bu tun hech kim jabrlanmadi.'
      : saved ? `☀️ Tong otdi. Mafiya hujum qildi, ammo 🩺 shifokor ${st.names[target]}ni qutqarib qoldi!`
      : `☀️ Tong otdi. Afsus, ${st.names[target]} tunda halok bo‘ldi. U ${ROLE[R[target]]} edi.`;
    if (target && !saved) { st.alive[target] = false; st.reveal[target] = R[target]; }
    st.log.push({ t: now, text });
    S.night = {};
    if (mafiaWin(g)) return true;
    st.phase = 'day'; st.until = now + DAY_MS; st.votes = {};
    st.log.push({ t: now, text: `🗣 ${st.day}-kun: muhokama. Kim shubhali? (${DAY_MS / 1000} soniya)` });
    return true;
  }
  if (st.phase === 'day') {
    if (!force && st.until > now) return false;
    st.phase = 'vote'; st.until = now + VOTE_MS; st.votes = {};
    st.log.push({ t: now, text: '🗳 Ovoz berish: kimni shahardan chiqaramiz?' });
    return true;
  }
  if (st.phase === 'vote') {
    const allDone = al.every(v => st.votes[v]);
    if (!force && !allDone && st.until > now) return false;
    const out = plural(st.votes);
    if (!out || out === 'skip') st.log.push({ t: now, text: '🤝 Ovozlar teng yoki o‘tkazib yuborildi — hech kim chiqarilmadi.' });
    else { st.alive[out] = false; st.reveal[out] = R[out]; st.log.push({ t: now, text: `⚖️ Shahar ${st.names[out]}ni chiqardi. U ${ROLE[R[out]]} edi.` }); }
    if (mafiaWin(g)) return true;
    st.day += 1; st.phase = 'night'; st.until = now + NIGHT_MS; st.votes = {};
    st.log.push({ t: now, text: `🌙 ${st.day}-tun. Shahar uxlaydi…` });
    return true;
  }
  return false;
}

export const TEAM_NAMES = ['Navoiy', 'Qodiriy', 'Cho‘lpon', 'Oybek', 'Zulfiya', 'Alpomish'];

export const norm = (s: string) => String(s || '').toLowerCase()
  .replace(/[‘’ʻʼ`´']/g, '').replace(/[«»"“”.,!?;:()\-–—]/g, ' ').replace(/\s+/g, ' ').trim();

export function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

export function zCheck(given: string, answer: string, alts: string[] = []) {
  const g = norm(given);
  if (!g) return false;
  return [answer, ...alts].map(norm).filter(Boolean).some(a => {
    if (g === a) return true;
    const tol = a.length >= 9 ? 2 : a.length >= 5 ? 1 : 0;
    return lev(g, a) <= tol || (a.length >= 4 && (` ${g} `).includes(` ${a} `));
  });
}

export const zTeamOf = (st: Any, v: string) => st.members?.[v] ?? null;

export function zReveal(g: Game) {
  const st = g.state, S = g.secret;
  if (!st.q || st.q.revealed) return false;
  st.q.revealed = true; st.q.until = 0;
  st.q.answer = S.answer; st.q.comment = S.comment || '';
  const res: Any[] = [];
  st.teams.forEach((t: Any, i: number) => {
    const a = st.answers[i];
    const ok = a ? (a.ok ?? zCheck(a.text, S.answer, S.alts)) : false;
    if (a) a.ok = ok;
    if (ok) t.score += 1;
    res.push({ team: i, text: a?.text || '', ok });
  });
  st.history.push({ n: st.round, text: st.q.text, answer: S.answer, res });
  return true;
}

export function zTick(g: Game) {
  const st = g.state;
  if (g.kind !== 'zakovat' || g.status !== 'play' || !st.q || st.q.revealed) return false;
  const all = st.teams.every((_: Any, i: number) => st.answers[i]) && st.teams.some((_: Any, i: number) => Object.values(st.members || {}).includes(i));
  if (st.q.until <= Date.now() || (all && st.q.until - Date.now() > 3000 && st.fastReveal)) return zReveal(g);
  return false;
}
