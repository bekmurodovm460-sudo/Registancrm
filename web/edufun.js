// =========================================================
// 🎪 Moliya o'yinlari (2-qism): 🔥 streak + 🏅 nishonlar, ⚡ kun challenji + jekpot soati,
//    🤝 duel, 🎰 haftalik bingo, 📅 oylik musobaqa (foizlar bilan)
//   Ma'lumot: __finGame (crm_edu_payments, crm_fin_events), va'dalar, qo'ng'iroqlar, xodim maqsadi (crm_debt_daily)
//   Mukofotlar crm_fin_events ga bir marta yoziladi (084_fin_games2.sql)
// =========================================================
const crm = () => window.crm || {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = n => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.0', '') + ' mln' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n)));
const ymd = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const today = () => ymd(new Date());
const weekStart = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const monthStart = () => { const x = new Date(); x.setHours(0, 0, 0, 0); x.setDate(1); return x; };
const t0 = () => { const x = new Date(); x.setHours(0, 0, 0, 0); return x.getTime(); };
const hashOf = str => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const pick = (pool, n, seed) => { const a = [...pool], out = []; let h = hashOf(seed); while (out.length < n && a.length) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; out.push(a.splice(h % a.length, 1)[0]); } return out; };
const G = () => window.__finGame || {};
const FG = () => window.crmFinGame;
const toast = (m, ic) => (window.showToast || alert)(m, ic);
const me = () => FG()?.me ? FG().me() : (crm().profile?.full_name || '');
const proms = () => window.__eduProm?.list || [];
const calls = () => window.crmEduDebt?.calls?.() || [];
const evs = () => G().events || [];
const got = (who, kind, key) => evs().some(e => e.who === who && e.kind === kind && e.meta?.key === key);
const UI = window.__finFun = window.__finFun || { tab: (() => { try { return localStorage.getItem('finFunTab') || 'streak'; } catch { return 'streak'; } })() };

// ---------- 🔥 Streak ----------
const daySums = name => { const m = {}; (G().pays || []).filter(p => p.by_name === name).forEach(p => { const k = ymd(p.created_at); m[k] = (m[k] || 0) + (Number(p.amount) || 0); }); return m; };
const goalOf = d => window.crmEduDebt?.personGoal?.(d) ?? null;
function streakOf(name) {
  const sums = daySums(name), td = today(), tg = goalOf(td), tSum = sums[td] || 0, todayDone = tg > 0 && tSum >= tg;
  let cur = 0, start = null;
  const d = new Date(); d.setHours(12, 0, 0, 0);
  for (let i = 0; i < 62; i++) {
    d.setDate(d.getDate() - 1);
    if (d.getDay() === 0) continue; // yakshanba sanalmaydi va uzmaydi
    const k = ymd(d), g = goalOf(k);
    if (!(g > 0) || (sums[k] || 0) < g) break;
    cur++; start = k;
  }
  if (todayDone) { cur++; start = start || td; }
  // eng yaxshi natija (2 oy ichida)
  let best = 0, run = 0; const x = new Date(Date.now() - 61 * 864e5); x.setHours(12, 0, 0, 0);
  for (let i = 0; i <= 61; i++, x.setDate(x.getDate() + 1)) {
    if (x.getDay() === 0) continue;
    const k = ymd(x), g = goalOf(k);
    if (g > 0 && (sums[k] || 0) >= g) { run++; best = Math.max(best, run); } else if (k !== td) run = 0;
  }
  return { cur, best: Math.max(best, cur), todayDone, tGoal: tg, tSum, todayLeft: tg > 0 ? Math.max(0, tg - tSum) : null, atRisk: !todayDone && cur > 0, start };
}
const STREAK_MS = [[3, '🔥', 30], [7, '⚡', 70], [14, '💎', 150], [30, '👑', 200]];

// ---------- 🏅 Nishonlar ----------
function allStats(name) {
  const pays = (G().pays || []).filter(p => p.by_name === name), sums = daySums(name);
  return {
    payN: pays.length, paySum: pays.reduce((a, p) => a + (Number(p.amount) || 0), 0), bestDay: Math.max(0, ...Object.values(sums)),
    big: pays.filter(p => p.amount >= 1e6).length, callN: calls().filter(c => c.by_name === name).length,
    kept: proms().filter(p => p.by_name === name && (p.status === 'kept' || p.status === 'late')).length,
    pomo: evs().filter(e => e.who === name && e.kind === 'pomodoro').length, streak: streakOf(name).best
  };
}
const BADGES = [
  { id: 'pay1', ic: '🌱', t: 'Birinchi to‘lov', v: s => s.payN, goal: 1, xp: 10 },
  { id: 'pay10', ic: '💰', t: '10 ta to‘lov', v: s => s.payN, goal: 10, xp: 30 },
  { id: 'pay50', ic: '💯', t: '50 ta to‘lov', v: s => s.payN, goal: 50, xp: 80 },
  { id: 'day1m', ic: '🐋', t: 'Bir kunda 1 mln', v: s => s.bestDay, goal: 1e6, xp: 40, money: true },
  { id: 'day3m', ic: '🦈', t: 'Bir kunda 3 mln', v: s => s.bestDay, goal: 3e6, xp: 80, money: true },
  { id: 'big1', ic: '🐳', t: '1 mln+ bitta to‘lov', v: s => s.big, goal: 1, xp: 40 },
  { id: 'call100', ic: '📞', t: '100 qo‘ng‘iroq natijasi', v: s => s.callN, goal: 100, xp: 60 },
  { id: 'kept10', ic: '🤝', t: '10 va’da bajarildi', v: s => s.kept, goal: 10, xp: 60 },
  { id: 'pomo10', ic: '🍅', t: '10 pomidoro', v: s => s.pomo, goal: 10, xp: 40 },
  { id: 'str7', ic: '🔥', t: '7 kunlik streak', v: s => s.streak, goal: 7, xp: 70 }
];

// ---------- ⚡ Kun challenji + jekpot soati ----------
const myPaysToday = name => (G().pays || []).filter(p => p.by_name === name && new Date(p.created_at).getTime() >= t0());
const isNewStu = id => !!window.crmEduPay?.find?.(id)?.isNew;
const CHALLENGES = [
  { id: 'early2', t: 'Soat 13:00 gacha 2 ta to‘lov yop', goal: 2, until: 13, v: n => myPaysToday(n).filter(p => new Date(p.created_at).getHours() < 13).length },
  { id: 'big3', t: '3 ta 200k+ to‘lov yop', goal: 3, v: n => myPaysToday(n).filter(p => p.amount >= 200000).length },
  { id: 'prom3', t: 'Bugun 3 ta va’da ol', goal: 3, v: n => proms().filter(p => p.by_name === n && new Date(p.created_at).getTime() >= t0()).length },
  { id: 'new1', t: '🆕 Yangi o‘quvchidan 1 ta to‘lov', goal: 1, v: n => myPaysToday(n).filter(p => isNewStu(p.student_id)).length },
  { id: 'sum15', t: 'Soat 15:00 gacha 1 mln yig‘', goal: 1e6, money: true, until: 15, v: n => myPaysToday(n).filter(p => new Date(p.created_at).getHours() < 15).reduce((a, p) => a + p.amount, 0) },
  { id: 'call20', t: '20 ta qo‘ng‘iroq natijasi yoz', goal: 20, v: n => calls().filter(c => c.by_name === n && new Date(c.created_at).getTime() >= t0()).length },
  { id: 'pay4', t: '4 ta to‘lov yop', goal: 4, v: n => myPaysToday(n).length }
];
const CH_XP = 50;
const challengeOf = (d = today()) => pick(CHALLENGES, 1, 'ch' + d)[0];
const jackpotHour = (d = today()) => 10 + hashOf('jp' + d) % 7; // 10:00–17:00 oralig'ida 1 soat
const jackpotPays = name => { const h = jackpotHour(); return myPaysToday(name).filter(p => new Date(p.created_at).getHours() === h); };

// ---------- 🤝 Duel ----------
const staffNames = () => { const s = window.crmEduDebt?.staff?.() || []; if (s.length >= 2) return s; const since = Date.now() - 14 * 864e5; return [...new Set((G().pays || []).filter(p => new Date(p.created_at).getTime() > since).map(p => p.by_name).filter(Boolean))]; };
const sumOn = (name, d) => daySums(name)[d] || 0;
const sumFrom = (name, from) => (G().pays || []).filter(p => p.by_name === name && new Date(p.created_at).getTime() >= from).reduce((a, p) => a + (Number(p.amount) || 0), 0);
function duelPair() {
  const S = staffNames(), name = me(), td = today();
  if (S.length < 2) return null;
  if (S.includes(name)) { const rivals = S.filter(n => n !== name).sort((a, b) => Math.abs(sumOn(a, td) - sumOn(name, td)) - Math.abs(sumOn(b, td) - sumOn(name, td))); return [name, rivals[0]]; }
  return [...S].sort((a, b) => sumOn(b, td) - sumOn(a, td)).slice(0, 2);
}
const yday = () => { const d = new Date(); d.setDate(d.getDate() - 1); if (d.getDay() === 0) d.setDate(d.getDate() - 1); return ymd(d); };
function yWinner() { const S = staffNames(), y = yday(); const r = S.map(n => [n, sumOn(n, y)]).sort((a, b) => b[1] - a[1]); return r.length >= 2 && r[0][1] > 0 && r[0][1] > r[1][1] ? r[0][0] : null; }

// ---------- 🎰 Bingo ----------
function weekStats(name) {
  const ws = weekStart().getTime(), s = FG()?.statsFor ? FG().statsFor(name, ws) : { payN: 0, paySum: 0, promN: 0, keptN: 0, callN: 0, bigN: 0 };
  const byDay = {}; (s.pays || []).forEach(p => { const k = ymd(p.created_at); byDay[k] = (byDay[k] || 0) + 1; });
  return { ...s, pomo: evs().filter(e => e.who === name && e.kind === 'pomodoro' && new Date(e.created_at).getTime() >= ws).length,
    dayMax: Math.max(0, ...Object.values(byDay)), newPay: (s.pays || []).filter(p => isNewStu(p.student_id)).length,
    chDone: evs().filter(e => e.who === name && e.kind === 'challenge' && new Date(e.created_at).getTime() >= ws).length, streak: streakOf(name).cur };
}
const BINGO = [
  { id: 'p5', t: '5 to‘lov', v: s => s.payN, goal: 5 }, { id: 'p10', t: '10 to‘lov', v: s => s.payN, goal: 10 },
  { id: 's3', t: '3 mln yig‘', v: s => s.paySum, goal: 3e6, money: true }, { id: 's5', t: '5 mln yig‘', v: s => s.paySum, goal: 5e6, money: true },
  { id: 'pr5', t: '5 va’da', v: s => s.promN, goal: 5 }, { id: 'k3', t: '3 va’da bajarildi', v: s => s.keptN, goal: 3 },
  { id: 'c40', t: '40 qo‘ng‘iroq', v: s => s.callN, goal: 40 }, { id: 'b1', t: '500k+ to‘lov', v: s => s.bigN, goal: 1 },
  { id: 'pm5', t: '5 pomidoro', v: s => s.pomo, goal: 5 }, { id: 'd3', t: 'Bir kunda 3 to‘lov', v: s => s.dayMax, goal: 3 },
  { id: 'n1', t: '🆕 yangidan to‘lov', v: s => s.newPay, goal: 1 }, { id: 'ch2', t: '2 ta challenge', v: s => s.chDone, goal: 2 },
  { id: 'st3', t: '🔥 3 kun streak', v: s => s.streak, goal: 3 }
];
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const BINGO_LINE_XP = 40, BINGO_FULL_XP = 150;
const wkKey = () => ymd(weekStart());
function bingoCard() { const cells = pick(BINGO, 8, 'bingo' + wkKey()); cells.splice(4, 0, { id: 'free', t: '⭐ BEPUL', free: true }); return cells; }

// ---------- 📅 Oylik musobaqa ----------
const workdaysInMonth = () => { const x = monthStart(), m = x.getMonth(); let n = 0; while (x.getMonth() === m) { if (x.getDay() !== 0) n++; x.setDate(x.getDate() + 1); } return n; };
function monthBoard() {
  const ms = monthStart().getTime(), S = new Set([...staffNames(), ...(G().pays || []).filter(p => new Date(p.created_at).getTime() >= ms).map(p => p.by_name)].filter(Boolean));
  const pg = goalOf(today()) || 0, plan = pg * workdaysInMonth();
  const rows = [...S].map(n => { const st = FG()?.statsFor ? FG().statsFor(n, ms) : { paySum: sumFrom(n, ms), payN: 0, xp: 0 }; return { n, sum: st.paySum, cnt: st.payN, xp: st.xp }; }).sort((a, b) => b.sum - a.sum);
  const team = rows.reduce((a, r) => a + r.sum, 0);
  return { rows: rows.map(r => ({ ...r, share: team ? Math.round(r.sum * 100 / team) : 0, planPct: plan ? Math.round(r.sum * 100 / plan) : null })), team, plan, teamPlan: plan * Math.max(1, rows.length) };
}

// ---------- ko'rinish ----------
const bar = (pct, col) => `<div class="h-1.5 rounded-full bg-slate-100 mt-1 overflow-hidden"><div class="h-full rounded-full" style="width:${Math.max(0, Math.min(100, pct))}%;background:${col}"></div></div>`;
const btn = (js, label, col = '#f59e0b') => `<button onclick="${js}" class="px-2.5 py-1 rounded-lg text-[10px] font-black text-white fg-pulse" style="background:${col}">${label}</button>`;
const fmtV = (v, money) => money ? short(v) : String(v);

function streakHtml(name) {
  const s = streakOf(name);
  return `<div class="grid md:grid-cols-3 gap-3">
    <div class="rounded-2xl p-4 text-center" style="background:${s.todayDone ? 'linear-gradient(135deg,#f97316,#dc2626)' : 'linear-gradient(135deg,#334155,#0f172a)'};color:#fff">
      <div class="text-5xl ${s.todayDone ? 'fg-glow' : 'grayscale opacity-70'}">🔥</div>
      <div class="text-3xl font-black mt-1">${s.cur} kun</div>
      <div class="text-[11px] font-bold opacity-90">${s.todayDone ? 'Bugungi maqsad bajarildi!' : s.tGoal ? `Bugun yana <b>${short(s.todayLeft)}</b> so‘m — ${s.atRisk ? 'streak xavf ostida ⚠️' : 'streakni boshlang'}` : 'Bugungi xodim maqsadi hali hisoblanmagan'}</div>
      <div class="text-[10px] font-black mt-1 opacity-80">🏅 Rekord: ${s.best} kun · yakshanba sanalmaydi</div>
      ${s.tGoal ? `<div class="mt-2 text-[10px] font-bold">${short(s.tSum)} / ${short(s.tGoal)}</div>${bar(s.tSum / s.tGoal * 100, '#fde68a')}` : ''}
    </div>
    <div class="md:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
      ${STREAK_MS.map(([n, ic, xp]) => { const key = `s${n}-${s.start}`, done = s.cur >= n, has = s.start && got(name, 'streak', key);
        return `<div class="p-3 rounded-2xl border-2 text-center ${has ? 'border-emerald-200 bg-emerald-50' : done ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-slate-50'}">
          <div class="text-3xl ${done && !has ? 'fg-glow' : done ? '' : 'grayscale opacity-50'}">${ic}</div><div class="text-xs font-black mt-1">${n} kun</div><div class="text-[10px] font-black text-amber-600">+${xp} XP</div>
          ${bar(s.cur / n * 100, done ? '#10b981' : '#f59e0b')}
          <div class="mt-1.5">${has ? '<span class="text-[10px] font-black text-emerald-600">✓ olindi</span>' : done ? btn(`crmFinFun.claimStreak(${n})`, '🎁 Olish') : `<span class="text-[10px] font-bold text-slate-400">${Math.min(s.cur, n)}/${n}</span>`}</div></div>`; }).join('')}
      <div class="col-span-2 sm:col-span-4 text-[10px] font-bold text-slate-500">Kun sanaladi, agar shu kuni yopgan to‘lovlaringiz xodim kunlik maqsadiga yetsa. Bugun bajarilmasa ham streak yarim tungacha saqlanadi.</div>
    </div>
  </div>
  <div class="mt-3"><div class="text-xs font-black text-slate-800 mb-2">🏅 Nishonlar</div>
    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">${(() => { const st = allStats(name); return BADGES.map(b => { const v = b.v(st), done = v >= b.goal, has = got(name, 'badge', b.id);
      return `<div class="p-2.5 rounded-2xl border-2 ${has ? 'border-emerald-200 bg-emerald-50' : done ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}">
        <div class="flex items-center justify-between"><span class="text-2xl ${has || done ? '' : 'grayscale opacity-40'}">${b.ic}</span><span class="text-[10px] font-black text-amber-600">+${b.xp}</span></div>
        <div class="text-[11px] font-black mt-1 leading-tight">${b.t}</div>${bar(v / b.goal * 100, has ? '#10b981' : '#f59e0b')}
        <div class="flex items-center justify-between mt-1"><span class="text-[10px] font-bold text-slate-400">${fmtV(Math.min(v, b.goal), b.money)}/${fmtV(b.goal, b.money)}</span>${has ? '<span class="text-[10px] font-black text-emerald-600">✓</span>' : done ? btn(`crmFinFun.claimBadge('${b.id}')`, '🎁') : ''}</div></div>`; }).join(''); })()}</div></div>`;
}

function challengeHtml(name) {
  const c = challengeOf(), v = c.v(name), done = v >= c.goal, key = 'c-' + today(), has = got(name, 'challenge', key);
  const late = c.until && new Date().getHours() >= c.until && !done;
  const h = jackpotHour(), now = new Date(), inHour = now.getHours() === h, after = now.getHours() > h;
  const jp = jackpotPays(name), bonus = Math.min(200, jp.reduce((a, p) => a + (FG()?.payXp ? FG().payXp(p.amount) : 10), 0)), jkey = 'j-' + today(), jhas = got(name, 'jackpot', jkey);
  const leftMin = inHour ? 59 - now.getMinutes() : 0;
  return `<div class="grid md:grid-cols-2 gap-3">
    <div class="rounded-2xl p-4 border-2 ${has ? 'border-emerald-200 bg-emerald-50' : late ? 'border-slate-200 bg-slate-50' : 'border-sky-300 bg-sky-50'}">
      <div class="flex items-center justify-between"><div class="text-[10px] font-black uppercase text-sky-700">⚡ Bugungi challenge</div><div class="text-[10px] font-black text-amber-600">+${CH_XP} XP</div></div>
      <div class="text-lg font-black text-slate-900 mt-1">${esc(c.t)}</div>
      ${bar(v / c.goal * 100, has ? '#10b981' : '#0ea5e9')}
      <div class="flex items-center justify-between mt-2"><span class="text-xs font-bold text-slate-500">${fmtV(Math.min(v, c.goal), c.money)} / ${fmtV(c.goal, c.money)}${c.until ? ` · ⏰ ${c.until}:00 gacha` : ''}</span>
        ${has ? '<span class="text-xs font-black text-emerald-600">✓ bajarildi</span>' : done ? btn('crmFinFun.claimChallenge()', '🎁 Olish', '#0ea5e9') : late ? '<span class="text-xs font-black text-slate-400">⌛ vaqt tugadi — ertaga yangisi</span>' : ''}</div>
      <div class="text-[10px] font-bold text-slate-400 mt-1">Har kuni yangi challenge · yarim tunda almashadi</div>
    </div>
    <div class="rounded-2xl p-4 text-white ${inHour ? 'fg-pulse' : ''}" style="background:${inHour ? 'linear-gradient(135deg,#f59e0b,#dc2626)' : 'linear-gradient(135deg,#1e1b4b,#4c1d95)'}">
      <div class="text-[10px] font-black uppercase opacity-90">🎰 Jekpot soati</div>
      <div class="text-2xl font-black mt-1">${String(h).padStart(2, '0')}:00 – ${String(h + 1).padStart(2, '0')}:00</div>
      <div class="text-xs font-bold opacity-90">${inHour ? `🔥 HOZIR! ${leftMin} daqiqa qoldi — har to‘lov XP ×2` : after ? 'Jekpot soati tugadi' : 'Shu soatda yopilgan har to‘lov uchun XP ikki barobar'}</div>
      <div class="mt-2 text-xs font-black">Shu soatdagi to‘lovlaringiz: ${jp.length} ta · bonus +${bonus} XP</div>
      <div class="mt-2">${jhas ? '<span class="text-xs font-black text-emerald-300">✓ bonus olindi</span>' : after && bonus ? btn('crmFinFun.claimJackpot()', `🎁 +${bonus} XP olish`, '#f59e0b') : inHour ? '<span class="text-[10px] font-bold opacity-80">Bonusni soat tugagach olasiz</span>' : ''}</div>
    </div>
  </div>`;
}

function duelHtml(name) {
  const pair = duelPair();
  if (!pair) return '<div class="py-6 text-center text-sm font-bold text-slate-400">🤝 Duel uchun kamida 2 ta moliyachi kerak (👥 Xodimlar bo‘limida 💰 Moliyachi roli)</div>';
  const [a, b] = pair, td = today(), ws = weekStart().getTime();
  const side = (sa, sb) => { const t = sa + sb; return t ? Math.round(sa * 100 / t) : 50; };
  const row = (label, sa, sb) => { const p = side(sa, sb); return `<div class="mt-3"><div class="flex justify-between text-xs font-black"><span class="text-violet-700">${short(sa)}</span><span class="text-slate-500">${label}</span><span class="text-rose-600">${short(sb)}</span></div>
    <div class="relative h-5 rounded-full overflow-hidden mt-1 flex"><div class="h-full" style="width:${p}%;background:linear-gradient(90deg,#7c3aed,#a78bfa)"></div><div class="h-full flex-1" style="background:linear-gradient(90deg,#fda4af,#e11d48)"></div><div class="absolute inset-y-0 left-1/2 w-0.5 bg-white"></div></div>
    <div class="flex justify-between text-[10px] font-bold text-slate-400 mt-0.5"><span>${p}%</span><span>${100 - p}%</span></div></div>`; };
  const yw = yWinner(), dkey = 'd-' + yday(), dhas = got(name, 'duel', dkey);
  const lead = sumOn(a, td) === sumOn(b, td) ? null : sumOn(a, td) > sumOn(b, td) ? a : b;
  return `<div class="rounded-2xl p-4 border-2 border-violet-200 bg-gradient-to-br from-violet-50 to-rose-50">
    <div class="flex items-center justify-between gap-2">
      <div class="text-center flex-1"><div class="text-3xl">${lead === a ? '👑' : '🥷'}</div><div class="text-sm font-black text-violet-800 truncate">${esc(a)}</div></div>
      <div class="text-2xl font-black text-slate-400">VS</div>
      <div class="text-center flex-1"><div class="text-3xl">${lead === b ? '👑' : '🥷'}</div><div class="text-sm font-black text-rose-700 truncate">${esc(b)}</div></div>
    </div>
    ${row('⚔️ Bugun', sumOn(a, td), sumOn(b, td))}
    ${row('📆 Bu hafta', sumFrom(a, ws), sumFrom(b, ws))}
    <div class="mt-3 flex items-center justify-between gap-2 flex-wrap text-xs font-bold">
      <span class="text-slate-500">Kecha g‘olib: <b class="text-slate-900">${yw ? '🏆 ' + esc(yw) : '—'}</b> · g‘olibga +40 XP</span>
      ${yw === name ? (dhas ? '<span class="font-black text-emerald-600">✓ olindi</span>' : btn('crmFinDuelClaim()', '🎁 +40 XP', '#7c3aed')) : ''}
    </div>
  </div>`;
}

function bingoHtml(name) {
  const cells = bingoCard(), st = weekStats(name), wk = wkKey();
  const ok = cells.map(c => c.free || c.v(st) >= c.goal);
  const lines = LINES.map((l, i) => ({ i, done: l.every(k => ok[k]) }));
  const full = ok.every(Boolean);
  return `<div class="grid md:grid-cols-3 gap-3">
    <div class="md:col-span-2 grid grid-cols-3 gap-2">${cells.map((c, k) => { const v = c.free ? 1 : c.v(st);
      return `<div class="min-h-[84px] rounded-2xl border-2 p-2 flex flex-col justify-between ${ok[k] ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-white'}">
        <div class="text-[11px] sm:text-xs font-black leading-tight ${ok[k] ? 'text-emerald-800' : 'text-slate-800'}">${ok[k] && !c.free ? '✅ ' : ''}${esc(c.t)}</div>
        ${c.free ? '<div class="text-2xl text-center">⭐</div>' : `<div><div class="text-[10px] font-bold text-slate-400">${fmtV(Math.min(v, c.goal), c.money)}/${fmtV(c.goal, c.money)}</div>${bar(v / c.goal * 100, ok[k] ? '#10b981' : '#f59e0b')}</div>`}</div>`; }).join('')}</div>
    <div class="rounded-2xl p-4 border-2 border-amber-200 bg-amber-50">
      <div class="text-sm font-black text-amber-900">🎰 Haftalik bingo</div>
      <div class="text-[11px] font-bold text-amber-800 mt-1">Qator, ustun yoki diagonal to‘lsa +${BINGO_LINE_XP} XP · butun karta +${BINGO_FULL_XP} XP. Karta har dushanba yangilanadi.</div>
      <div class="mt-3 text-xs font-black">To‘lgan chiziqlar: ${lines.filter(l => l.done).length} / 8</div>
      <div class="mt-2 flex flex-wrap gap-1.5">${lines.filter(l => l.done).map(l => got(name, 'bingo', `b-${wk}-${l.i}`) ? `<span class="px-2 py-1 rounded-lg text-[10px] font-black bg-emerald-100 text-emerald-700">✓ chiziq ${l.i + 1}</span>` : btn(`crmFinFun.claimBingo(${l.i})`, `🎁 chiziq ${l.i + 1}`)).join('') || '<span class="text-[11px] font-bold text-amber-700/70">Hali chiziq yo‘q — kataklarni to‘ldiring</span>'}</div>
      ${full ? `<div class="mt-3">${got(name, 'bingo', `b-${wk}-full`) ? '<span class="text-xs font-black text-emerald-700">🏆 BINGO! olindi</span>' : btn("crmFinFun.claimBingo('full')", `🏆 BINGO! +${BINGO_FULL_XP} XP`, '#16a34a')}</div>` : ''}
    </div>
  </div>`;
}

function monthHtml(name) {
  const M = monthBoard(), mn = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'][new Date().getMonth()];
  const teamPct = M.teamPlan ? Math.round(M.team * 100 / M.teamPlan) : null;
  return `<div class="rounded-2xl p-4 border-2 border-emerald-200 bg-white">
    <div class="flex items-center justify-between flex-wrap gap-2"><div class="text-sm font-black text-slate-900">📅 ${mn} musobaqasi</div>
      <div class="text-xs font-black text-emerald-700">Jamoa: ${short(M.team)}${M.teamPlan ? ` / ${short(M.teamPlan)} · <b>${teamPct}%</b>` : ''}</div></div>
    ${M.teamPlan ? bar(teamPct, 'linear-gradient(90deg,#f59e0b,#16a34a)') : ''}
    <div class="mt-3 space-y-2">${M.rows.map((r, i) => `<div class="p-2.5 rounded-xl ${r.n === name ? 'bg-amber-50 ring-2 ring-amber-300' : 'bg-slate-50'}">
      <div class="flex items-center gap-2"><span class="w-7 text-center text-lg">${['🥇', '🥈', '🥉'][i] || '#' + (i + 1)}</span><span class="flex-1 text-sm font-black truncate">${esc(r.n)}</span>
        <span class="text-xs font-bold text-slate-500">${r.cnt} to‘lov · ${r.xp} XP</span><span class="text-sm font-black text-slate-900 w-20 text-right">${short(r.sum)}</span></div>
      <div class="grid grid-cols-2 gap-3 mt-1.5 pl-9">
        <div><div class="flex justify-between text-[10px] font-black"><span class="text-violet-700">Jamoadagi ulushi</span><span>${r.share}%</span></div>${bar(r.share, '#7c3aed')}</div>
        <div><div class="flex justify-between text-[10px] font-black"><span class="text-emerald-700">Oylik reja</span><span>${r.planPct == null ? '—' : r.planPct + '%'}</span></div>${bar(r.planPct || 0, r.planPct >= 100 ? '#16a34a' : '#f59e0b')}</div>
      </div></div>`).join('') || '<div class="py-4 text-center text-xs font-bold text-slate-400">Bu oy hali CRM orqali to‘lov yopilmagan</div>'}</div>
    <div class="text-[10px] font-bold text-slate-400 mt-2">Oylik reja = xodim kunlik maqsadi × oydagi ish kunlari (${workdaysInMonth()} kun, yakshanbasiz). Ulush = jamoa yig‘ganidan foizi.</div>
  </div>`;
}

const TABS = [['streak', '🔥 Streak & nishonlar'], ['challenge', '⚡ Challenge & jekpot'], ['duel', '🤝 Duel'], ['bingo', '🎰 Bingo'], ['month', '📅 Oylik musobaqa']];
function html() {
  if (!G().pays) return '';
  const name = me(), t = TABS.some(x => x[0] === UI.tab) ? UI.tab : 'streak';
  const body = { streak: streakHtml, challenge: challengeHtml, duel: duelHtml, bingo: bingoHtml, month: monthHtml }[t](name);
  return `<div class="rounded-3xl p-3 mb-4 border border-slate-200 bg-white">
    <div class="flex items-center gap-1 flex-wrap mb-3"><span class="text-xs font-black text-slate-800 mr-1">🎪 O‘yinlar</span>
      ${TABS.map(([k, l]) => `<button onclick="crmFinFun.tab('${k}')" class="px-3 py-1.5 rounded-xl text-xs font-black ${t === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}">${l}</button>`).join('')}</div>
    ${body}
  </div>`;
}

async function award(kind, xp, key, msg) {
  if (!FG()?.addEvent) return;
  if (await FG().addEvent(kind, Math.min(200, xp), { key })) { FG().burst?.(); toast(msg, '🎉'); window.crmEduPay?.redraw(); }
}
window.crmFinDuelClaim = () => { const yw = yWinner(); if (yw !== me()) return; award('duel', 40, 'd-' + yday(), '🤝 Duel g‘olibi! +40 XP'); };
window.crmFinFun = {
  html, streakOf,
  tab(k) { UI.tab = k; try { localStorage.setItem('finFunTab', k); } catch { /* */ } window.crmEduPay?.redraw(); },
  streakBadge(name) { if (!G().pays) return ''; const s = streakOf(name); return `<div class="ml-auto text-center shrink-0 ${s.todayDone ? 'fg-glow' : ''}" title="Streak: ketma-ket kunlik maqsad · rekord ${s.best}"><div class="text-2xl ${s.cur ? '' : 'grayscale opacity-50'}">🔥</div><div class="text-[11px] font-black ${s.todayDone ? 'text-amber-300' : 'text-violet-200'}">${s.cur} kun</div></div>`; },
  streakMini(name) { const s = streakOf(name); return s.cur ? ` <span class="text-[10px] font-black text-orange-600">🔥${s.cur}</span>` : ''; },
  claimStreak(n) { const name = me(), s = streakOf(name), m = STREAK_MS.find(x => x[0] === n); if (!m || s.cur < n || !s.start) return; award('streak', m[2], `s${n}-${s.start}`, `${m[1]} ${n} kunlik streak! +${m[2]} XP`); },
  claimBadge(id) { const name = me(), b = BADGES.find(x => x.id === id); if (!b || b.v(allStats(name)) < b.goal) return; award('badge', b.xp, id, `${b.ic} Nishon: ${b.t} · +${b.xp} XP`); },
  claimChallenge() { const name = me(), c = challengeOf(); if (c.v(name) < c.goal) return; award('challenge', CH_XP, 'c-' + today(), `⚡ Challenge bajarildi! +${CH_XP} XP`); },
  claimJackpot() { const name = me(); if (new Date().getHours() <= jackpotHour()) return; const b = Math.min(200, jackpotPays(name).reduce((a, p) => a + (FG()?.payXp ? FG().payXp(p.amount) : 10), 0)); if (!b) return; award('jackpot', b, 'j-' + today(), `🎰 Jekpot bonusi: +${b} XP`); },
  claimBingo(li) {
    const name = me(), cells = bingoCard(), st = weekStats(name), ok = cells.map(c => c.free || c.v(st) >= c.goal), wk = wkKey();
    if (li === 'full') { if (ok.every(Boolean)) award('bingo', BINGO_FULL_XP, `b-${wk}-full`, `🏆 BINGO! +${BINGO_FULL_XP} XP`); return; }
    if (LINES[li]?.every(k => ok[k])) award('bingo', BINGO_LINE_XP, `b-${wk}-${li}`, `🎰 Bingo chizig‘i! +${BINGO_LINE_XP} XP`);
  },
  // To'lovdan keyin: streak bugun bajarildimi / jekpot soatidami
  onPay() {
    const name = me(), s = streakOf(name);
    if (s.todayDone && s.tSum - (G().pays?.[0]?.amount || 0) < s.tGoal) { FG()?.burst?.(); toast(`🔥 Streak ${s.cur} kun! Bugungi maqsad bajarildi`, '🔥'); }
    else if (new Date().getHours() === jackpotHour()) toast('🎰 Jekpot soati — bu to‘lov uchun XP ×2!', '⚡');
  }
};
