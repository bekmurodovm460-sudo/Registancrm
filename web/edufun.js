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
// 🤝 Duel 2.0: crm_fin_duel — haqiqiy yig'ilgan pul (Edutizim, soatlik) + shu kuni olingan va'dalar
function loadDuel(force = false) {
  const sb = crm().sb; if (!sb?.rpc || UI.duelLoading) return;
  if (!force && UI.duel && Date.now() - UI.duel.at < 120000) return;
  UI.duelLoading = true;
  const done = (rows, err) => { UI.duelLoading = false; UI.duel = { at: Date.now(), rows: err ? (UI.duel?.rows || null) : rows, err: err || null }; window.crmEduPay?.redraw(); };
  sb.rpc('crm_fin_duel').then(({ data, error }) => done(data || [], error?.message), e => done(null, String(e?.message || e)));
}
const num = v => Number(v) || 0;
// RPC bo'lmasa (yoki xato) — eski usul: faqat CRM orqali yopilgan to'lovlar
function duelRows() {
  const R = UI.duel?.rows;
  if (Array.isArray(R) && R.length) return R.map(r => ({ ...r, got_today: num(r.got_today), got_yday: num(r.got_yday), got_week: num(r.got_week), prom_today: num(r.prom_today), prom_yday: num(r.prom_yday), prom_week: num(r.prom_week), n_today: num(r.n_today), days: Array.isArray(r.days) ? r.days : [] }));
  if (!UI.duel?.err && !(UI.duel && Array.isArray(R))) return null;
  const td = today(), y = yday(), ws = weekStart(), pc = (n, from, to) => new Set(proms().filter(p => p.by_name === n && new Date(p.created_at).getTime() >= from && (!to || new Date(p.created_at).getTime() < to)).map(p => p.student_id)).size;
  return staffNames().map(n => { const days = []; for (let x = new Date(ws); ymd(x) <= td; x.setDate(x.getDate() + 1)) { if (x.getDay() === 0 && ymd(x) !== td) continue; const a = new Date(x); a.setHours(0, 0, 0, 0); days.push({ d: ymd(x), got: sumOn(n, ymd(x)), prom: pc(n, a.getTime(), a.getTime() + 864e5) }); }
    const yd0 = new Date(y + 'T00:00:00').getTime(); return { who: n, got_today: sumOn(n, td), got_yday: sumOn(n, y), got_week: sumFrom(n, ws.getTime()), prom_today: pc(n, t0()), prom_yday: pc(n, yd0, yd0 + 864e5), prom_week: pc(n, ws.getTime()), n_today: myPaysToday(n).length, days, crmOnly: true }; });
}
function yWinner() { const r = (duelRows() || []).map(x => [x.who, x.got_yday]).sort((a, b) => b[1] - a[1]); return r.length >= 2 && r[0][1] > 0 && r[0][1] > r[1][1] ? r[0][0] : null; }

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

const FD_CSS = `
.fd-arena{background:radial-gradient(120% 90% at 0% 0%,rgba(124,58,237,.55),transparent 60%),radial-gradient(120% 90% at 100% 0%,rgba(225,29,72,.5),transparent 60%),linear-gradient(160deg,#1e1b4b,#0f172a 60%,#111827)}
.fd-spark{position:absolute;bottom:-20px;font-size:14px;opacity:0;animation:fdRise 7s linear infinite;pointer-events:none;z-index:0}
.fd-bob{animation:fdBob 2.4s ease-in-out infinite}.fd-bob2{animation:fdBob 2.4s ease-in-out .9s infinite}
.fd-crown{display:inline-block;animation:fdCrown 1.8s ease-in-out infinite;filter:drop-shadow(0 0 8px rgba(250,204,21,.9))}
.fd-vs{animation:fdVs 1.6s ease-in-out infinite;text-shadow:0 0 18px rgba(250,204,21,.8)}
.fd-bolt{animation:fdBolt 2.2s steps(1) infinite}
.fd-knot{animation:fdKnot 1.2s ease-in-out infinite}
.fd-today{animation:fdRing 1.8s ease-out infinite}
.fd-anim .fd-grow{animation:fdGrow 1.1s cubic-bezier(.2,.9,.2,1.15) both}
.fd-anim .fd-in{animation:fdIn .55s ease-out both}.fd-anim .fd-in2{animation:fdIn .55s ease-out .12s both}.fd-anim .fd-in3{animation:fdIn .55s ease-out .24s both}
.fd-anim .fd-pop{animation:fdPop .6s cubic-bezier(.2,.9,.3,1.4) both}
.fd-shake{animation:fdShake 2.8s ease-in-out infinite}
.fd-glow{box-shadow:0 0 0 2px rgba(250,204,21,.85),0 0 22px rgba(250,204,21,.55)}
@keyframes fdRise{0%{transform:translateY(0) scale(.7);opacity:0}15%{opacity:.4}100%{transform:translateY(-230px) scale(1.15);opacity:0}}
@keyframes fdBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes fdCrown{0%,100%{transform:translateY(0) rotate(-8deg)}50%{transform:translateY(-4px) rotate(8deg)}}
@keyframes fdVs{0%,100%{transform:scale(1) rotate(-4deg)}50%{transform:scale(1.18) rotate(4deg)}}
@keyframes fdBolt{0%,100%{opacity:.25}8%,12%{opacity:1}10%{opacity:.4}}
@keyframes fdKnot{0%,100%{transform:translate(-50%,-50%) rotate(-12deg)}50%{transform:translate(-50%,-50%) rotate(12deg) scale(1.15)}}
@keyframes fdRing{0%{box-shadow:0 0 0 0 rgba(245,158,11,.6)}80%,100%{box-shadow:0 0 0 9px rgba(245,158,11,0)}}
@keyframes fdGrow{from{width:50%}}
@keyframes fdIn{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}
@keyframes fdPop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
@keyframes fdShake{0%,86%,100%{transform:none}89%{transform:translateX(-3px)}92%{transform:translateX(3px)}95%{transform:translateX(-2px)}}
.fd-banner{background:linear-gradient(110deg,#7c3aed,#db2777 45%,#f59e0b 55%,#7c3aed);background-size:250% 100%;animation:fdShine 4s linear infinite}
.fr-road{background:linear-gradient(180deg,#475569,#334155 18%,#1e293b 50%,#334155 82%,#475569);box-shadow:inset 0 2px 0 rgba(255,255,255,.12),inset 0 -2px 0 rgba(0,0,0,.35)}
.fr-dash{position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;background:repeating-linear-gradient(90deg,rgba(255,255,255,.5) 0 16px,transparent 16px 32px);animation:frDash .55s linear infinite}
.fr-finish{position:absolute;top:0;bottom:0;right:10px;width:10px;background:repeating-conic-gradient(#fff 0 25%,#0f172a 0 50%) 0 0/10px 10px;opacity:.9}
.fr-road::before{content:'';position:absolute;top:0;bottom:0;left:40px;width:3px;background:rgba(255,255,255,.35)}
.fr-car{position:absolute;top:50%;transform:translate(-50%,-50%);line-height:1;transition:left 1.2s cubic-bezier(.2,.9,.2,1);z-index:1;white-space:nowrap}
.fd-anim .fr-car{animation:frDrive 1.6s cubic-bezier(.2,.85,.25,1.05) both}
.fr-emoji{display:inline-block;transform:scaleX(-1);animation:frBounce .32s ease-in-out infinite alternate;filter:drop-shadow(0 3px 2px rgba(0,0,0,.45))}
.fr-puff{position:absolute;right:100%;top:50%;margin-top:-.5em;opacity:0;animation:frPuff .9s ease-out infinite}
.fr-nitro{position:absolute;right:calc(100% + 2px);top:50%;margin-top:-.55em;transform:rotate(-90deg);animation:frNitro .25s steps(2) infinite}
@keyframes fdShine{to{background-position:-250% 0}}
@keyframes frDash{to{background-position:-32px 0}}
@keyframes frDrive{from{left:var(--from)}}
@keyframes frBounce{from{transform:scaleX(-1) translateY(0)}to{transform:scaleX(-1) translateY(-2px) rotate(-2deg)}}
@keyframes frPuff{0%{opacity:.8;transform:translateX(0) scale(.6)}100%{opacity:0;transform:translateX(-18px) scale(1.3)}}
@keyframes frNitro{0%{opacity:1}50%{opacity:.4}}
@media (prefers-reduced-motion:reduce){.fd-spark,.fr-puff,.fr-nitro{display:none}.fd-bob,.fd-bob2,.fd-crown,.fd-vs,.fd-bolt,.fd-knot,.fd-today,.fd-shake,.fd-anim .fd-grow,.fd-anim .fd-in,.fd-anim .fd-in2,.fd-anim .fd-in3,.fd-anim .fd-pop,.fd-banner,.fr-dash,.fr-emoji,.fd-anim .fr-car{animation:none!important}.fr-car{transition:none}}`;
function fdStyles() { if (document.getElementById('fd-css')) return; const s = document.createElement('style'); s.id = 'fd-css'; s.textContent = FD_CSS; document.head.appendChild(s); }
// Raqamlar 0 dan (yoki oldingi qiymatdan) yangi qiymatgacha "yugurib" chiqadi
function fdCount() {
  document.querySelectorAll('[data-fdc]').forEach(el => {
    const to = num(el.dataset.fdc), from = num(el.dataset.fdf), money = el.dataset.fdm === '1', t1 = performance.now();
    if (from === to) return;
    const step = t => { const k = Math.min(1, (t - t1) / 1100), e = 1 - Math.pow(1 - k, 3), v = from + (to - from) * e; el.textContent = money ? short(v) : String(Math.round(v)); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
const DAYW = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
function duelHtml(name) {
  fdStyles(); loadDuel();
  const rows = duelRows();
  if (!rows) return `<div data-fduel class="fd-arena rounded-3xl p-8 text-center text-white"><div class="text-5xl fd-vs inline-block">⚔️</div><div class="mt-3 text-sm font-black">⏳ Duel maydoni yuklanmoqda…</div><div class="text-[11px] font-bold opacity-70 mt-1">Edutizim bo‘yicha haqiqiy pul va va’dalar hisoblanmoqda</div></div>`;
  if (rows.length < 2) return '<div class="py-6 text-center text-sm font-bold text-slate-400">🤝 Duel uchun kamida 2 ta moliyachi kerak (👥 Xodimlar bo‘limida 💰 Moliyachi roli)</div>';
  const mine = rows.find(r => r.who === name);
  const [A, B] = mine ? [mine, rows.filter(r => r !== mine).sort((x, y) => Math.abs(x.got_today - mine.got_today) - Math.abs(y.got_today - mine.got_today))[0]] : [...rows].sort((x, y) => y.got_today - x.got_today).slice(0, 2);
  const sig = JSON.stringify([A.who, B.who, A.got_today, B.got_today, A.prom_today, B.prom_today, A.got_week, B.got_week]);
  const anim = UI.duelSig !== sig, prev = UI.duelPrev || {};
  const lead = A.got_today === B.got_today ? null : A.got_today > B.got_today ? A.who : B.who;
  if (anim) {
    if (mine && lead === name && UI.duelLead !== undefined && UI.duelLead !== name) setTimeout(() => { FG()?.burst?.(); toast('👑 Siz oldinga chiqdingiz! Bo‘sh kelmang!', '🔥'); }, 400);
    UI.duelLead = lead; UI.duelSig = sig;
    UI.duelPrev = { at: A.got_today, bt: B.got_today, ap: A.prom_today, bp: B.prom_today };
    setTimeout(fdCount, 40);
  }
  const cnt = (v, k, money = true) => `<span data-fdc="${v}" data-fdf="${anim ? num(prev[k]) : v}" data-fdm="${money ? 1 : 0}">${money ? short(anim ? num(prev[k]) : v) : (anim ? num(prev[k]) : v)}</span>`;
  const pct = (a, b) => { const t = a + b; return t ? Math.round(a * 100 / t) : 50; };
  const tug = (a, b, big) => { const p = pct(a, b); return `<div class="relative ${big ? 'h-7 sm:h-8' : 'h-3.5'} rounded-full overflow-hidden flex bg-white/10 ${big ? 'ring-2 ring-white/20' : ''}">
      <div class="fd-grow h-full" style="width:${p}%;background:linear-gradient(90deg,#6d28d9,#a78bfa)"></div><div class="h-full flex-1" style="background:linear-gradient(90deg,#fb7185,#be123c)"></div>
      ${big ? `<span class="fd-knot absolute top-1/2 text-lg sm:text-xl" style="left:${Math.max(6, Math.min(94, p))}%">⚡</span>` : `<span class="absolute inset-y-0 left-1/2 w-0.5 bg-white/80"></span>`}</div>`; };
  const fighter = (r, side) => { const isLead = lead === r.who, col = side === 'a' ? 'from-violet-500 to-fuchsia-600' : 'from-rose-500 to-orange-500';
    return `<div class="flex-1 min-w-0 text-center">
      <div class="h-7 text-2xl">${isLead ? '<span class="fd-crown">👑</span>' : ''}</div>
      <div class="${side === 'a' ? 'fd-bob' : 'fd-bob2'} mx-auto w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br ${col} grid place-items-center text-xl sm:text-3xl font-black text-white ${isLead ? 'fd-glow' : 'ring-2 ring-white/30'}">${esc(initials(r.who))}</div>
      <div class="mt-2 text-xs sm:text-sm font-black truncate">${esc(r.who)}${r.who === name ? ' <span class="text-amber-300">(siz)</span>' : ''}</div>
      <div class="text-2xl sm:text-4xl font-black tracking-tight fd-pop">${cnt(r.got_today, side + 't')}</div>
      <div class="text-[10px] sm:text-[11px] font-bold text-white/70">so‘m · ${r.n_today} ta o‘quvchi</div>
      <div class="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-black">🤝 ${cnt(r.prom_today, side + 'p', false)} va’da</div>
      ${r.commit_today ? `<div class="mt-1 text-[10px] font-bold text-white/70">🎯 ertalabki va’da: ${short(num(r.commit_today))} · <b class="${r.got_today >= num(r.commit_today) ? 'text-emerald-300' : 'text-amber-300'}">${Math.round(r.got_today * 100 / num(r.commit_today))}%</b></div>` : ''}
    </div>`; };
  // 💬 Kim qancha orqada
  const me2 = mine ? A : null, rv = mine ? B : null, diff = me2 ? me2.got_today - rv.got_today : Math.abs(A.got_today - B.got_today);
  const taunt = me2 ? (diff < 0 ? `<span class="fd-shake inline-block">🏃 ${esc(rv.who)} dan <b>${short(-diff)}</b> orqadasiz — bitta to‘lov bilan o‘zib ketasiz!</span>` : diff > 0 ? `🛡 <b>${short(diff)}</b> oldindasiz — bo‘sh kelmang, ${esc(rv.who)} quvib kelyapti!` : '🤝 Durang — birinchi to‘lov hammasini hal qiladi!')
    : (lead ? `👑 ${esc(lead)} <b>${short(diff)}</b> oldinda` : '🤝 Hozircha durang');
  const pTaunt = me2 && me2.prom_today !== rv.prom_today ? (me2.prom_today < rv.prom_today ? `🤝 Va’dada ${rv.prom_today - me2.prom_today} ta orqadasiz — qo‘ng‘iroqqa!` : `🤝 Va’dada ${me2.prom_today - rv.prom_today} ta oldindasiz!`) : '';
  // 📆 Haftalik jadval: har kun pul raundi g'olibi
  const dA = Object.fromEntries((A.days || []).map(x => [x.d, x])), dB = Object.fromEntries((B.days || []).map(x => [x.d, x]));
  const dlist = [...new Set([...Object.keys(dA), ...Object.keys(dB)])].sort();
  const winOf = d => { const a = num(dA[d]?.got), b = num(dB[d]?.got); return a === b ? null : a > b ? 'a' : 'b'; };
  const pastW = dlist.filter(d => d < today()).map(winOf), score = { a: pastW.filter(w => w === 'a').length, b: pastW.filter(w => w === 'b').length };
  let streakW = null, streakN = 0; for (let i = pastW.length - 1; i >= 0; i--) { if (!pastW[i]) break; if (!streakW) streakW = pastW[i]; if (pastW[i] !== streakW) break; streakN++; }
  const chip = d => { const w = winOf(d), isT = d === today(), dt = new Date(d + 'T12:00:00'), a = num(dA[d]?.got), b = num(dB[d]?.got);
    return `<div class="rounded-xl p-1.5 sm:p-2 text-center border ${isT ? 'fd-today border-amber-400 bg-amber-50' : w === 'a' ? 'border-violet-200 bg-violet-50' : w === 'b' ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-slate-50'}" title="${esc(A.who)}: ${short(a)} · ${esc(B.who)}: ${short(b)}">
      <div class="text-[10px] font-black text-slate-500">${DAYW[dt.getDay()]} ${dt.getDate()}</div>
      <div class="text-lg leading-6">${isT ? '⚔️' : w ? '👑' : '·'}</div>
      <div class="text-[9px] sm:text-[10px] font-black truncate ${w === 'a' ? 'text-violet-700' : w === 'b' ? 'text-rose-600' : 'text-slate-400'}">${isT ? 'bugun' : w ? esc(initials(w === 'a' ? A.who : B.who)) : (a || b ? 'durang' : '—')}</div></div>`; };
  const round = (ic, title, a, b, money, cls) => { const ar = money ? short : String; return `<div class="${cls} rounded-2xl p-3 sm:p-4 border-2 ${money ? 'border-violet-100' : 'border-amber-100'} bg-white">
      <div class="flex items-center justify-between"><div class="text-sm font-black text-slate-900">${ic} ${title}</div><div class="text-[10px] font-black ${a.t === b.t ? 'text-slate-400' : a.t > b.t ? 'text-violet-700' : 'text-rose-600'}">${a.t === b.t ? 'teng' : '👑 ' + esc(initials(a.t > b.t ? A.who : B.who))}</div></div>
      ${[['⚔️ Bugun', a.t, b.t], ['🌙 Kecha', a.y, b.y], ['📆 Bu hafta', a.w, b.w]].map(([l, x, y]) => `<div class="mt-2.5"><div class="flex justify-between text-[11px] sm:text-xs font-black"><span class="text-violet-700">${ar(x)}</span><span class="text-slate-500">${l}</span><span class="text-rose-600">${ar(y)}</span></div><div class="mt-1">${tug(x, y)}</div></div>`).join('')}
    </div>`; };
  const yw = yWinner(), dkey = 'd-' + yday(), dhas = got(name, 'duel', dkey);
  const upd = A.upd ? new Date(A.upd) : null;
  const sparks = ['💰', '⚡', '✨', '🤝', '💸', '⭐', '🔥', '💎'].map((e, i) => `<span class="fd-spark" style="left:${6 + i * 12}%;animation-delay:${(i * 0.9).toFixed(1)}s">${e}</span>`).join('');
  return `<div data-fduel class="${anim ? 'fd-anim' : ''} rounded-3xl overflow-hidden border border-slate-200">
    <div class="fd-arena relative overflow-hidden p-3 sm:p-5 text-white">
      ${sparks}
      <div class="relative flex items-center justify-between text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-white/70"><span>🤝 Duel · ${DAYW[new Date().getDay()]} ${new Date().getDate()}-kun</span><span>${streakN >= 2 ? `🔥 ${esc(initials(streakW === 'a' ? A.who : B.who))} ${streakN} kun ketma-ket` : `Hafta: ${score.a} – ${score.b}`}</span></div>
      <div class="relative flex items-start justify-between gap-1 sm:gap-3 mt-1">
        ${fighter(A, 'a')}
        <div class="shrink-0 w-12 sm:w-20 pt-10 sm:pt-14 text-center"><div class="fd-vs text-2xl sm:text-4xl font-black text-amber-300">VS</div><div class="fd-bolt text-xl sm:text-2xl">⚡</div></div>
        ${fighter(B, 'b')}
      </div>
      <div class="relative mt-3 fd-in">${tug(A.got_today, B.got_today, true)}
        <div class="flex justify-between text-[10px] font-black text-white/70 mt-1"><span>${pct(A.got_today, B.got_today)}%</span><span>💰 bugungi haqiqiy pul</span><span>${100 - pct(A.got_today, B.got_today)}%</span></div></div>
      <div class="relative mt-2 text-center text-xs sm:text-sm font-bold text-amber-100">${taunt}${pTaunt ? `<div class="text-[11px] text-white/70 mt-0.5">${pTaunt}</div>` : ''}</div>
    </div>
    <div class="p-3 sm:p-4 bg-slate-50 grid sm:grid-cols-2 gap-3">
      ${round('💰', 'Pul raundi', { t: A.got_today, y: A.got_yday, w: A.got_week }, { t: B.got_today, y: B.got_yday, w: B.got_week }, true, 'fd-in')}
      ${round('🤝', 'Va’da raundi', { t: A.prom_today, y: A.prom_yday, w: A.prom_week }, { t: B.prom_today, y: B.prom_yday, w: B.prom_week }, false, 'fd-in2')}
    </div>
    <div class="px-3 sm:px-4 pb-3 bg-slate-50 fd-in3">
      <div class="flex items-center justify-between text-[11px] font-black text-slate-600 mb-1.5"><span>📆 Shu hafta (pul raundi g‘oliblari)</span><span><span class="text-violet-700">${esc(initials(A.who))} ${score.a}</span> : <span class="text-rose-600">${score.b} ${esc(initials(B.who))}</span></span></div>
      <div class="grid grid-cols-6 gap-1 sm:gap-2">${dlist.slice(-6).map(chip).join('')}</div>
      <div class="mt-3 flex items-center justify-between gap-2 flex-wrap text-xs font-bold">
        <span class="text-slate-500">🌙 Kecha g‘olib: <b class="text-slate-900">${yw ? '🏆 ' + esc(yw) : '—'}</b> · g‘olibga +40 XP</span>
        ${yw === name ? (dhas ? '<span class="font-black text-emerald-600">✓ olindi</span>' : btn('crmFinDuelClaim()', '🎁 +40 XP olish', '#7c3aed')) : ''}
      </div>
      <div class="text-[10px] font-bold text-slate-400 mt-2">${A.crmOnly ? '⚠️ Haqiqiy pul hisobi yuklanmadi — hozircha faqat CRM orqali yopilgan to‘lovlar' : `💰 Edutizim bo‘yicha: biriktirilgan o‘quvchilarning «to‘lanishi kerak» summasi kamaygani (pul tushganlar)${upd ? ` · ${String(upd.getHours()).padStart(2, '0')}:${String(upd.getMinutes()).padStart(2, '0')} holati` : ''} · soatlik yangilanadi`} · 🤝 va’da — shu kuni CRM’da olingan (bir o‘quvchi bir marta)</div>
    </div>
  </div>`;
}
setInterval(() => { if (['duel', 'race'].includes(UI.tab) && document.visibilityState === 'visible' && document.querySelector('[data-fduel]')) loadDuel(true); }, 120000);

// ---------- ⚔️ Duelga chaqirish (crm_fin_ch_*) + 🏎 Poyga ----------
const CH_M = { prom: ['🤝', 'Va’da'], call: ['📞', 'Qo‘ng‘iroq'], money: ['💰', 'Pul'] };
const CH_T = { prom: [3, 5, 10], call: [10, 20, 30], money: [500000, 1000000, 2000000] };
const CH_D = [[30, '30 daq'], [60, '1 soat'], [120, '2 soat'], [240, '4 soat'], [0, 'Kun oxirigacha']];
const chVal = (m, v) => m === 'money' ? short(num(v)) : String(Math.round(num(v)));
const chWhat = c => `${CH_M[c.metric][0]} ${c.mode === 'race' ? `Poyga: birinchi bo‘lib ${chVal(c.metric, c.target)}${c.metric === 'money' ? ' so‘m' : ' ta ' + CH_M[c.metric][1].toLowerCase()}` : `${CH_M[c.metric][1]} jangi · ${c.minutes ? (CH_D.find(d => d[0] === c.minutes) || [0, c.minutes + ' daq'])[1] : 'kun oxirigacha'}`}`;
function loadCh(force = false) {
  const sb = crm().sb; if (!sb?.rpc || UI.chLoading || !['admin', 'finance'].includes(crm().role)) return;
  if (!force && UI.ch && Date.now() - UI.ch.at < 30000) return;
  UI.chLoading = true;
  sb.rpc('crm_fin_ch_list').then(({ data, error }) => {
    UI.chLoading = false;
    if (error) { UI.ch = { at: Date.now(), rows: UI.ch?.rows || [], skew: UI.ch?.skew || 0, err: error.message }; return; }
    const rows = data || [], name = me(), first = !UI.chSeen;
    if (first) UI.chSeen = new Set();
    let won = false;
    rows.forEach(r => { const k = r.id + ':' + r.status; if (UI.chSeen.has(k)) return; UI.chSeen.add(k);
      if (first && !(r.status === 'pending' && r.b === name)) return;
      if (r.status === 'pending' && r.b === name) toast(`⚔️ ${r.a} sizni duelga chaqirdi! ${chWhat(r)}`, '🔥');
      else if (r.status === 'active' && r.a === name) toast(`⚔️ ${r.b} qabul qildi — jang boshlandi!`, '🔥');
      else if (r.status === 'declined' && r.a === name) toast(`🙅 ${r.b} hozircha rad etdi`, '⚔️');
      else if (r.status === 'done' && (r.a === name || r.b === name)) { if (r.winner === name) { won = true; toast('🏆 Duelda g‘alaba! +40 XP', '🎉'); } else toast(r.winner ? `${r.winner} yutdi — keyingisida qasos olasiz! 💪` : '🤝 Duel durang tugadi', '⚔️'); } });
    if (won) setTimeout(() => FG()?.burst?.(), 300);
    const sig = r => JSON.stringify(r.map(x => [x.id, x.status, x.a_score, x.b_score]));
    const changed = !UI.ch || sig(rows) !== sig(UI.ch.rows || []);
    UI.ch = { at: Date.now(), rows, skew: rows[0]?.server_now ? new Date(rows[0].server_now).getTime() - Date.now() : 0 };
    if (won) FG()?.load?.();
    if (changed) window.crmEduPay?.redraw();
  }, () => { UI.chLoading = false; });
}
const chRows = () => UI.ch?.rows || [];
const mmss = ms => { if (ms <= 0) return '00:00'; const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(x).padStart(2, '0'); };
const cdLeft = c => new Date(c.ends_at).getTime() - (Date.now() + (UI.ch?.skew || 0));
setInterval(() => {
  const els = document.querySelectorAll('[data-chcd]'); let ended = false;
  els.forEach(el => { const ms = new Date(el.dataset.chcd).getTime() - (Date.now() + (UI.ch?.skew || 0)); el.textContent = mmss(ms); if (ms <= 0) ended = true; });
  if (ended && !UI.chEndPing) { UI.chEndPing = true; setTimeout(() => { UI.chEndPing = false; loadCh(true); }, 2500); }
}, 1000);
setInterval(() => { if (document.visibilityState === 'visible' && document.getElementById('edu-pay')) loadCh(true); }, 30000);

// 🏎 Poyga yo'li: har chiziqda mashina marraga qarab yuradi
function raceLanes(lanes, anim) {
  return lanes.map((l, i) => { const p = Math.max(0, Math.min(1, l.p)), pf = anim ? 0 : p, pos = q => `calc(58px + (100% - 76px) * ${q.toFixed(4)})`;
    return `<div class="${i ? 'mt-2.5' : ''}">
      <div class="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-black text-white/90"><span class="truncate">${l.rank || ''} ${esc(l.name)}${l.me ? ' <span class="text-amber-300">(siz)</span>' : ''}</span><span class="shrink-0">${l.label}</span></div>
      <div class="relative h-11 sm:h-12 mt-1 rounded-xl fr-road overflow-hidden ${l.lead ? 'ring-2 ring-amber-300/70' : ''}">
        <div class="fr-dash"></div><div class="fr-finish"></div>
        ${p >= 1 ? '<span class="absolute right-5 top-1/2 -translate-y-1/2 text-xl fd-pop">🏆</span>' : ''}
        <div class="fr-car text-2xl sm:text-3xl" style="left:${pos(p)};--from:${pos(pf)}"><span class="fr-puff text-xs">💨</span>${l.lead && p < 1 ? '<span class="fr-nitro text-sm">🔥</span>' : ''}<span class="fr-emoji" style="${l.hue ? `filter:hue-rotate(${l.hue}deg) saturate(1.3)` : ''}">🏎️</span></div>
      </div></div>`; }).join('');
}
function chArenaHtml(c, name) {
  const sa = num(c.a_score), sb = num(c.b_score), race = c.mode === 'race', T = race ? num(c.target) : Math.max(sa, sb, c.metric === 'money' ? 100000 : 2) * 1.25;
  const lead = sa === sb ? null : sa > sb ? 'a' : 'b', sig = `${c.id}:${sa}:${sb}`, anim = (UI.chSig = UI.chSig || {})[c.id] !== sig; UI.chSig[c.id] = sig;
  const lane = (who, s, side, hue) => ({ name: who, me: who === name, p: s / T, lead: lead === side, hue, rank: lead === side ? '👑' : '', label: `${chVal(c.metric, s)}${race ? ' / ' + chVal(c.metric, c.target) : ''}` });
  const mine = c.a === name || c.b === name, ms = cdLeft(c);
  return `<div class="${anim ? 'fd-anim' : ''} fd-arena rounded-3xl p-3 sm:p-5 text-white relative overflow-hidden mb-3">
    <div class="relative flex items-center justify-between gap-2 flex-wrap">
      <div><div class="text-[10px] font-black uppercase tracking-wider text-amber-300">⚔️ Jang ketyapti${mine ? '' : ' · tomosha'}</div><div class="text-sm sm:text-base font-black">${chWhat(c)}</div></div>
      <div class="text-center px-3 py-1.5 rounded-2xl bg-white/10 ${ms < 300000 ? 'fd-shake' : ''}"><div class="text-[9px] font-black uppercase text-white/70">${race ? 'Marra yopiladi' : 'Qoldi'}</div><div class="text-xl sm:text-2xl font-black tabular-nums" data-chcd="${esc(c.ends_at)}">${mmss(ms)}</div></div>
    </div>
    <div class="relative mt-3">${raceLanes([lane(c.a, sa, 'a', 250), lane(c.b, sb, 'b', 0)], anim)}</div>
    <div class="relative mt-2 text-center text-[11px] sm:text-xs font-bold text-amber-100">${lead ? `🔥 ${esc(lead === 'a' ? c.a : c.b)} oldinda — ${chVal(c.metric, Math.abs(sa - sb))}${c.metric === 'money' ? ' so‘m' : ' ta'} farq` : '🤝 Hozircha teng — kim birinchi?'}${c.metric === 'money' ? ' · 💰 pul soatlik yangilanadi' : ''}</div>
  </div>`;
}
function chBannerHtml(name) {
  loadCh();
  const R = chRows(), fin = crm().role === 'finance';
  const inc = R.filter(r => r.status === 'pending' && r.b === name), out = R.filter(r => r.status === 'pending' && r.a === name), act = R.filter(r => r.status === 'active' && (!fin || r.a === name || r.b === name));
  return inc.map(r => `<div class="fd-banner rounded-2xl p-3 mb-2 text-white flex items-center gap-3 flex-wrap shadow-lg">
      <span class="text-3xl fd-vs inline-block">⚔️</span><div class="flex-1 min-w-[180px]"><div class="text-sm font-black">${esc(r.a)} sizni duelga chaqirdi!</div><div class="text-[11px] font-bold opacity-90">${chWhat(r)} · g‘olibga +40 XP</div></div>
      <button onclick="crmFinFun.chAnswer(${r.id},true)" class="px-4 py-2 rounded-xl bg-white text-violet-700 text-xs font-black fg-pulse">✅ Qabul qilaman</button><button onclick="crmFinFun.chAnswer(${r.id},false)" class="px-3 py-2 rounded-xl bg-white/20 text-xs font-black">🙅 Keyinroq</button></div>`).join('')
    + out.map(r => `<div class="rounded-2xl p-2.5 mb-2 bg-violet-50 border border-violet-200 flex items-center gap-2 flex-wrap text-xs font-bold text-violet-800"><span class="text-lg fd-bob inline-block">⏳</span><span class="flex-1">${esc(r.b)} javobini kutyapmiz… ${chWhat(r)}</span><button onclick="crmFinFun.chAnswer(${r.id},false)" class="px-2.5 py-1 rounded-lg bg-white border border-violet-200 font-black">Bekor qilish</button></div>`).join('')
    + (UI.tab === 'duel' ? '' : act.map(r => `<div class="rounded-2xl p-2.5 mb-2 fd-arena text-white flex items-center gap-2 flex-wrap text-xs font-black"><span class="text-lg fd-vs inline-block">⚔️</span><span class="flex-1 truncate">${esc(initials(r.a))} ${chVal(r.metric, r.a_score)} : ${chVal(r.metric, r.b_score)} ${esc(initials(r.b))} · ${CH_M[r.metric][0]} ${r.mode === 'race' ? 'poyga' : 'jang'}</span><span class="px-2 py-0.5 rounded-lg bg-white/15 tabular-nums" data-chcd="${esc(r.ends_at)}">${mmss(cdLeft(r))}</span><button onclick="crmFinFun.tab('duel')" class="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-900">Ko‘rish →</button></div>`).join(''));
}
function chSectionHtml(name) {
  fdStyles(); loadCh();
  const R = chRows(), fin = crm().role === 'finance', act = R.filter(r => r.status === 'active'), done = R.filter(r => r.status === 'done').slice(0, 5);
  const busy = R.some(r => ['pending', 'active'].includes(r.status) && (r.a === name || r.b === name));
  const recW = n => R.filter(r => r.status === 'done' && r.winner === n).length;
  return `<div data-chsec><div class="flex items-center gap-2 flex-wrap mb-3">
      ${fin ? (busy ? '<span class="text-[11px] font-bold text-slate-500">⚔️ Faol chaqiruvingiz bor — avval uni yakunlang</span>' : `<button onclick="crmFinFun.chOpen()" class="px-4 py-2.5 rounded-2xl text-white text-sm font-black shadow-lg fd-banner">⚔️ Duelga chaqirish</button><span class="text-[11px] font-bold text-slate-500">Raqib qabul qilgach taymer boshlanadi · g‘olibga +40 XP</span>`) : '<span class="text-[11px] font-bold text-slate-500">⚔️ Duelga moliyachilar o‘z loginidan chaqiradi — bu yerda tomosha qilasiz</span>'}
      ${R.some(r => r.status === 'done') ? `<span class="ml-auto text-[11px] font-black text-slate-500">🏆 3 kunda: ${[...new Set(R.flatMap(r => [r.a, r.b]))].map(n => `${esc(initials(n))} ${recW(n)}`).join(' · ')}</span>` : ''}
    </div>
    ${act.map(c => chArenaHtml(c, name)).join('')}
    ${done.length ? `<div class="mb-3 rounded-2xl border border-slate-200 bg-white p-3"><div class="text-xs font-black text-slate-800 mb-1.5">📜 Oxirgi duellar</div>${done.map(r => `<div class="flex items-start gap-2 text-[11px] sm:text-xs font-bold py-1 border-t border-slate-100 first:border-0"><span>${r.winner ? '🏆' : '🤝'}</span><div class="flex-1 min-w-0 sm:flex sm:items-center sm:gap-2"><div class="sm:flex-1 sm:truncate">${r.winner ? `<b>${esc(r.winner)}</b> yutdi` : 'Durang'} · ${esc(r.a)} ${chVal(r.metric, r.a_score)} : ${chVal(r.metric, r.b_score)} ${esc(r.b)}</div><div class="text-slate-400 sm:shrink-0">${chWhat(r)}</div></div></div>`).join('')}</div>` : ''}</div>`;
}
function chModalHtml() {
  const f = UI.chForm, name = me(), riv = staffNames().filter(n => n !== name);
  if (!f.rival || !riv.includes(f.rival)) f.rival = riv[0] || '';
  if (f.mode === 'race' && !CH_T[f.metric].includes(f.target)) f.target = CH_T[f.metric][1];
  if (f.mode === 'time' && f.metric === 'money' && [30, 60].includes(f.minutes)) f.minutes = 120;
  const chip = (k, v, label, dis) => `<button ${dis ? 'disabled' : ''} onclick="crmFinFun.chSet('${k}',${typeof v === 'number' ? v : `'${esc(v)}'`})" class="px-3 py-2 rounded-xl text-xs font-black border-2 ${f[k] === v ? 'border-violet-600 bg-violet-600 text-white shadow' : dis ? 'border-slate-100 bg-slate-50 text-slate-300' : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300'}">${label}</button>`;
  const row = (t, inner) => `<div><div class="text-[11px] font-black uppercase text-slate-500 mb-1.5">${t}</div><div class="flex flex-wrap gap-1.5">${inner}</div></div>`;
  const sum = f.mode === 'race' ? `🏁 Kim birinchi bo‘lib <b>${chVal(f.metric, f.target)}${f.metric === 'money' ? ' so‘m' : ' ta ' + CH_M[f.metric][1].toLowerCase()}</b>ga yetsa — g‘olib (bugun 20:00 gacha)` : `⏱ <b>${f.minutes ? CH_D.find(d => d[0] === f.minutes)[1] : 'Kun oxirigacha (20:00)'}</b> ichida kim ko‘proq ${CH_M[f.metric][1].toLowerCase()}${f.metric === 'money' ? ' yig‘sa' : ' olsa'} — g‘olib`;
  return `<div class="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden bg-white max-h-[92vh] overflow-y-auto shadow-2xl">
    <div class="fd-arena p-5 text-white relative"><button onclick="document.getElementById('fd-ch-modal').remove()" class="absolute top-4 right-4 w-9 h-9 rounded-xl bg-white/15 font-black">✕</button>
      <div class="text-4xl fd-vs inline-block">⚔️</div><div class="text-xl font-black mt-1">Duelga chaqirish</div><div class="text-xs font-bold text-white/80">Raqib qabul qilgach taymer boshlanadi · g‘olibga +40 XP (kuniga 1 marta)</div></div>
    <div class="p-4 sm:p-5 space-y-4">
      ${row('🥊 Raqib', riv.map(n => chip('rival', n, '🥷 ' + esc(n))).join('') || '<span class="text-xs text-slate-400 font-bold">Boshqa moliyachi yo‘q</span>')}
      ${row('🎯 Nima bo‘yicha', Object.entries(CH_M).map(([k, v]) => chip('metric', k, v[0] + ' ' + v[1])).join(''))}
      ${row('🎮 Turi', chip('mode', 'race', '🏁 Poyga — birinchi bo‘lib') + chip('mode', 'time', '⏱ Vaqtli jang'))}
      ${f.mode === 'race' ? row('🏁 Marra', CH_T[f.metric].map(v => chip('target', v, chVal(f.metric, v) + (f.metric === 'money' ? '' : ' ta'))).join('')) : row('⏱ Davomiyligi', CH_D.map(([v, l]) => chip('minutes', v, l, f.metric === 'money' && v > 0 && v < 120)).join(''))}
      ${f.metric === 'money' ? '<div class="text-[11px] font-bold text-amber-700 bg-amber-50 rounded-xl p-2">💰 Pul Edutizim bo‘yicha soatlik yangilanadi — qisqa jang uchun 🤝 va’da yoki 📞 qo‘ng‘iroqni tanlang</div>' : ''}
      <div class="rounded-2xl bg-violet-50 border border-violet-200 p-3 text-sm font-bold text-violet-900">${sum}</div>
      <button ${f.rival && !UI.chSending ? '' : 'disabled'} onclick="crmFinFun.chSend()" class="w-full py-3.5 rounded-2xl text-white text-base font-black fd-banner shadow-lg">${UI.chSending ? '⏳ Yuborilmoqda…' : `⚔️ ${esc(f.rival || '')} ni chaqirish`}</button>
    </div></div>`;
}
const chModalDraw = () => { const m = document.getElementById('fd-ch-modal'); if (m) m.innerHTML = chModalHtml(); };

// 🏎 Kunlik poyga: har kim o'z ertalabki va'dasi (marra) sari
function raceTabHtml(name) {
  fdStyles(); loadDuel();
  const rows = duelRows();
  if (!rows) return `<div data-fduel class="fd-arena rounded-3xl p-8 text-center text-white"><div class="text-5xl">🏎️</div><div class="mt-3 text-sm font-black">⏳ Poyga yo‘li tayyorlanmoqda…</div></div>`;
  const goalOf2 = r => num(r.commit_today) || num(window.crmEduDebt?.personGoal?.(today())) || 0;
  const maxG = Math.max(1, ...rows.map(r => r.got_today)), maxP = Math.max(5, ...rows.map(r => r.prom_today)) * 1.15;
  const mon = rows.map(r => { const g = goalOf2(r); return { r, g, p: g ? r.got_today / g : r.got_today / (maxG * 1.25) }; }).sort((x, y) => y.p - x.p);
  const prm = [...rows].sort((x, y) => y.prom_today - x.prom_today);
  const sig = JSON.stringify(rows.map(r => [r.who, r.got_today, r.prom_today, r.commit_today])), anim = UI.raceSig !== sig; UI.raceSig = sig;
  const medal = i => ['🥇', '🥈', '🥉'][i] || `#${i + 1}`, hue = n => (hashOf(n) % 6) * 60;
  return `<div data-fduel class="${anim ? 'fd-anim' : ''} rounded-3xl overflow-hidden border border-slate-200">
    <div class="fd-arena relative overflow-hidden p-3 sm:p-5 text-white">
      <div class="relative flex items-center justify-between gap-2 flex-wrap"><div><div class="text-[10px] font-black uppercase tracking-wider text-amber-300">🏁 Kunlik poyga · ${DAYW[new Date().getDay()]} ${new Date().getDate()}-kun</div><div class="text-base sm:text-lg font-black">💰 Marra — ertalabki va’dangiz</div></div><div class="ml-auto text-3xl fd-bob"><span class="inline-block" style="transform:scaleX(-1)">🏎️</span></div></div>
      <div class="relative mt-3">${raceLanes(mon.map((x, i) => ({ name: x.r.who, me: x.r.who === name, p: x.p, lead: i === 0 && x.r.got_today > 0, hue: hue(x.r.who), rank: medal(i), label: `${short(x.r.got_today)} / ${x.g ? short(x.g) : '—'}${x.g ? ` · ${Math.round(x.p * 100)}%` : ''}` })), anim)}</div>
      <div class="relative mt-2 text-center text-[11px] font-bold text-amber-100">${mon[0] && mon[0].p >= 1 ? `🏆 ${esc(mon[0].r.who)} marraga yetdi!` : mon[0]?.g ? `🔥 ${esc(mon[0].r.who)} oldinda — marragacha ${short(Math.max(0, mon[0].g - mon[0].r.got_today))}` : 'Ertalabki va’da tasdiqlansa, marra shu summa bo‘ladi'}</div>
    </div>
    <div class="fd-arena relative overflow-hidden p-3 sm:p-5 text-white border-t border-white/10">
      <div class="relative text-base sm:text-lg font-black">🤝 Va’da poygasi <span class="text-[11px] font-bold text-white/70">· bugun olingan</span></div>
      <div class="relative mt-2">${raceLanes(prm.map((r, i) => ({ name: r.who, me: r.who === name, p: r.prom_today / maxP, lead: i === 0 && r.prom_today > 0, hue: hue(r.who), rank: medal(i), label: `${r.prom_today} ta va’da` })), anim)}</div>
    </div>
    <div class="p-3 text-[10px] font-bold text-slate-400 bg-slate-50">💰 Edutizim bo‘yicha haqiqiy pul (soatlik) · marra — ertalab tasdiqlangan va’da, bo‘lmasa xodim kunlik maqsadi · 🤝 bir o‘quvchi bir marta</div>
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

// 📈 Oylik prognoz: hozirgi tezlikda oy oxirigacha qancha yig'iladi (faqat CRM orqali yopilgan to'lovlar)
function forecastHtml() {
  const ms = monthStart(), now = new Date(), td = today();
  let wp = 0, wr = 0; const x = new Date(ms); x.setHours(12, 0, 0, 0);
  while (x.getMonth() === ms.getMonth()) { if (x.getDay() !== 0) { if (ymd(x) <= td) wp++; else wr++; } x.setDate(x.getDate() + 1); }
  wp = Math.max(1, wp);
  const col = (G().pays || []).filter(p => new Date(p.created_at).getTime() >= ms.getTime()).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const avg = col / wp, fc = col + avg * wr;
  const gi = window.crmEduDebt?.goalInfo?.(), need = gi ? col + gi.need : null;
  const ok = need != null && fc >= need, perDay = need != null && wr > 0 ? Math.max(0, (need - col) / wr) : null;
  const max = Math.max(fc, need || 0, 1);
  return `<div class="rounded-2xl p-4 mb-3 border-2 ${need == null ? 'border-slate-200' : ok ? 'border-emerald-300 bg-emerald-50/50' : 'border-amber-300 bg-amber-50/50'}">
    <div class="flex items-center justify-between flex-wrap gap-2"><div class="text-sm font-black text-slate-900">📈 Oy prognozi</div>
      <div class="text-xs font-black ${need == null ? 'text-slate-500' : ok ? 'text-emerald-700' : 'text-amber-700'}">${need == null ? '' : ok ? '✅ Shu tezlikda maqsadga yetadi' : `⚠️ Yetmaydi — kuniga ${short(perDay)} kerak (hozir ${short(avg)})`}</div></div>
    <div class="grid sm:grid-cols-4 gap-2 mt-2 text-center">
      <div class="rounded-xl bg-white p-2 border border-slate-200"><div class="text-lg font-black">${short(col)}</div><div class="text-[10px] font-bold text-slate-500">oy boshidan yig‘ildi</div></div>
      <div class="rounded-xl bg-white p-2 border border-slate-200"><div class="text-lg font-black">${short(avg)}</div><div class="text-[10px] font-bold text-slate-500">kuniga o‘rtacha (${wp} ish kuni)</div></div>
      <div class="rounded-xl bg-white p-2 border border-slate-200"><div class="text-lg font-black text-violet-700">${short(fc)}</div><div class="text-[10px] font-bold text-slate-500">prognoz (${wr} kun qoldi)</div></div>
      <div class="rounded-xl bg-white p-2 border border-slate-200"><div class="text-lg font-black text-emerald-700">${need == null ? '—' : short(need)}</div><div class="text-[10px] font-bold text-slate-500">kerak (Edutizim)</div></div>
    </div>
    <div class="mt-3 space-y-1.5 text-[10px] font-black">
      <div><div class="flex justify-between"><span>Hozir</span><span>${short(col)}</span></div>${bar(col / max * 100, '#10b981')}</div>
      <div><div class="flex justify-between"><span>Prognoz</span><span>${short(fc)}</span></div>${bar(fc / max * 100, '#7c3aed')}</div>
      ${need != null ? `<div><div class="flex justify-between"><span>Kerak</span><span>${short(need)}</span></div>${bar(need / max * 100, '#f59e0b')}</div>` : ''}
    </div>
    ${(() => { const d = window.crmEduDebt?.deadlineInfo?.(); if (!d) return ''; const pace = avg * d.days, ok2 = pace >= d.needAll;
      return `<div class="mt-3 rounded-xl p-2.5 text-xs font-black ${ok2 ? 'bg-emerald-100 text-emerald-800' : 'bg-indigo-50 text-indigo-800'}">🏁 ${d.date.slice(8)}.${d.date.slice(5, 7)} gacha ${d.pct}%: yana ${short(d.needAll)} kerak (${d.days} ish kuni · kuniga ${short(d.needAll / d.days)}) — hozirgi tezlikda ${short(pace)} ${ok2 ? '✅ yetadi' : '⚠️ yetmaydi'}</div>`; })()}
    <div class="text-[10px] font-bold text-slate-400 mt-2">Faqat CRM orqali yopilgan to‘lovlar bo‘yicha · kerak = yig‘ilgani + Edutizimdagi “To‘lanish kerak”</div>
  </div>`;
}
function monthHtml(name) {
  const M = monthBoard(), mn = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'][new Date().getMonth()];
  const teamPct = M.teamPlan ? Math.round(M.team * 100 / M.teamPlan) : null;
  return forecastHtml() + `<div class="rounded-2xl p-4 border-2 border-emerald-200 bg-white">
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

// ---------- 🎯 Snayper: kuniga 3 ta "nishon" qarzdor, to'lov olinsa XP ×3 ----------
const SN_N = 3;
function sniperTargets(name) {
  const key = `finSn:${today()}:${name}`;
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (Array.isArray(c) && c.length) return c; } catch { /* */ }
  const ED = window.crmEduDebt, br = window.__eduPay?.br || '';
  let rows = (window.crmEduPay?.rows() || []).filter(r => r.balance < 0 && (!br || r.brId === br));
  const stg = r => ED?.stageOf ? ED.stageOf(r) : 'late';
  rows = rows.filter(r => ['heavy', 'late'].includes(stg(r)));
  if (ED?.split?.() && ED.whoOf && rows.some(r => ED.whoOf(r.id) === name)) rows = rows.filter(r => ED.whoOf(r.id) === name);
  rows.sort((a, b) => String(a.lastPaid || '0').localeCompare(String(b.lastPaid || '0')) || a.balance - b.balance);
  const ids = pick(rows.slice(0, 15), SN_N, 'sn' + today() + name).map(r => r.id);
  try { if (ids.length) localStorage.setItem(key, JSON.stringify(ids)); } catch { /* */ }
  return ids;
}
const snBonus = amount => Math.min(200, 2 * (FG()?.payXp ? FG().payXp(amount) : 10));
function sniperHtml(name) {
  const ids = sniperTargets(name), hits = myPaysToday(name);
  if (!ids.length) return '<div class="py-6 text-center text-sm font-bold text-slate-400">🎯 Bugun nishon yo‘q — kechikkan qarzdorlar qolmadi 🎉</div>';
  const nm = r => window.crmPlainName ? (crmPlainName(r.full_name) || r.full_name) : r.full_name;
  return `<div class="text-[11px] font-bold text-slate-500 mb-2">Har kuni eng uzoq to‘lamagan qarzdorlardan 3 tasi nishon bo‘ladi. Ulardan to‘lov olsangiz — <b class="text-rose-600">XP ×3</b>. Nishonlar yarim tunda almashadi.</div>
  <div class="grid md:grid-cols-3 gap-3">${ids.map(id => { const r = window.crmEduPay?.find?.(id); if (!r) return '';
    const hit = hits.filter(p => String(p.student_id) === String(id)), amt = hit.reduce((a, p) => a + p.amount, 0), key = `sn-${today()}-${id}`, has = got(name, 'sniper', key);
    const days = r.lastPaid ? Math.floor((Date.now() - new Date(r.lastPaid).getTime()) / 864e5) : null;
    return `<div class="rounded-2xl p-4 border-2 ${hit.length ? 'border-emerald-300 bg-emerald-50' : 'border-rose-200 bg-gradient-to-br from-rose-50 to-white'}">
      <div class="flex items-center justify-between"><span class="text-3xl">${hit.length ? '💥' : '🎯'}</span><span class="text-[10px] font-black ${hit.length ? 'text-emerald-600' : 'text-rose-600'}">${hit.length ? 'URILDI!' : 'XP ×3'}</span></div>
      <div class="font-black text-slate-900 mt-1 truncate">${esc(nm(r))}</div>
      <div class="text-[11px] font-bold text-slate-500 truncate">${esc(r.groups || '')}</div>
      <div class="text-xs font-black text-rose-600 mt-1">Qarz ${short(-r.balance)} · ${days == null ? 'hech to‘lamagan' : days + ' kun to‘lamagan'}</div>
      <div class="flex flex-wrap gap-1.5 mt-2">${hit.length ? (has ? `<span class="text-[11px] font-black text-emerald-600">✓ +${snBonus(amt)} XP olindi</span>` : btn(`crmFinFun.claimSniper('${esc(id)}')`, `🎁 +${snBonus(amt)} XP bonus`, '#16a34a'))
        : `<button onclick="crmEduPay.open('${esc(id)}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-black">💰 To‘lov olish</button>${window.crmEduPromise ? `<button onclick="crmEduPromise.open('${esc(id)}')" class="px-2.5 py-1.5 rounded-lg bg-amber-500 text-white text-[11px] font-black">🤝 Va’da</button>` : ''}`}</div>
    </div>`; }).join('')}</div>`;
}

// ---------- 🏆 Liga: haftalik XP bo'yicha ko'tarilish / tushish ----------
const TIERS = [['🥉', 'Bronza', '#b45309'], ['🥈', 'Kumush', '#64748b'], ['🥇', 'Oltin', '#ca8a04'], ['💎', 'Olmos', '#0891b2'], ['👑', 'Chempion', '#7c3aed']];
const SOLO_UP = 300, SOLO_DOWN = 50, LG_XP = 50;
const wxp = (n, a, b) => FG()?.statsFor ? FG().statsFor(n, a, b).xp : 0;
function leagues() {
  const W = 7 * 864e5, cur = weekStart().getTime(), players = [...new Set([...staffNames(), ...(G().pays || []).map(p => p.by_name)].filter(Boolean))];
  const tier = Object.fromEntries(players.map(n => [n, 0])), moved = {};
  for (let w = cur - 8 * W; w < cur; w += W) {
    const xs = Object.fromEntries(players.map(n => [n, wxp(n, w, w + W)]));
    const next = { ...tier }, mv = {};
    for (let t = 0; t < TIERS.length; t++) {
      const grp = players.filter(n => tier[n] === t).sort((a, b) => xs[b] - xs[a]);
      if (!grp.length) continue;
      if (grp.length === 1) { const n = grp[0]; if (xs[n] >= SOLO_UP && t < TIERS.length - 1) { next[n] = t + 1; mv[n] = 1; } else if (xs[n] < SOLO_DOWN && t > 0) { next[n] = t - 1; mv[n] = -1; } continue; }
      const top = grp[0], low = grp[grp.length - 1];
      if (xs[top] > 0 && t < TIERS.length - 1) { next[top] = t + 1; mv[top] = 1; }
      if (t > 0 && low !== top) { next[low] = t - 1; mv[low] = -1; }
    }
    Object.assign(tier, next); if (w === cur - W) Object.assign(moved, mv);
  }
  return { tier, moved, players, lastKey: ymd(new Date(cur - W)) };
}
function leagueHtml(name) {
  const L = leagues(), myT = L.tier[name] ?? 0, T = TIERS[myT], ws = weekStart().getTime();
  const grp = L.players.filter(n => (L.tier[n] ?? 0) === myT).map(n => ({ n, xp: wxp(n, ws) })).sort((a, b) => b.xp - a.xp);
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7), mv = L.moved[name], lkey = `lg-${L.lastKey}`, has = got(name, 'league', lkey);
  return `<div class="grid md:grid-cols-3 gap-3">
    <div class="rounded-2xl p-4 text-white text-center" style="background:linear-gradient(135deg,${T[2]},#0f172a)">
      <div class="text-5xl fg-glow">${T[0]}</div><div class="text-2xl font-black mt-1">${T[1]} ligasi</div>
      <div class="text-[11px] font-bold opacity-90">⏳ Hafta tugashiga ${daysLeft} kun</div>
      ${mv === 1 ? `<div class="mt-2 text-xs font-black text-emerald-300">⬆️ O‘tgan hafta ko‘tarildingiz!</div>${has ? '<div class="text-[10px] font-black text-emerald-200 mt-1">✓ +' + LG_XP + ' XP olindi</div>' : `<div class="mt-1.5">${btn('crmFinFun.claimLeague()', `🎁 +${LG_XP} XP`, '#16a34a')}</div>`}` : mv === -1 ? '<div class="mt-2 text-xs font-black text-rose-300">⬇️ O‘tgan hafta tushdingiz — qaytib chiqing!</div>' : ''}
      <div class="flex justify-center gap-1 mt-3">${TIERS.map((x, i) => `<span class="text-lg ${i === myT ? '' : 'opacity-30'}" title="${x[1]}">${x[0]}</span>`).join('')}</div>
    </div>
    <div class="md:col-span-2 rounded-2xl p-4 border-2 border-slate-200 bg-white">
      <div class="text-xs font-black text-slate-800 mb-2">${T[0]} ${T[1]} ligasidagilar · bu hafta</div>
      <div class="space-y-1.5">${grp.map((x, i) => { const up = grp.length > 1 ? i === 0 : x.xp >= SOLO_UP, down = grp.length > 1 ? (i === grp.length - 1 && myT > 0) : (myT > 0 && x.xp < SOLO_DOWN);
        return `<div class="flex items-center gap-2 p-2 rounded-xl ${x.n === name ? 'bg-amber-50 ring-2 ring-amber-300' : 'bg-slate-50'}"><span class="w-6 text-center font-black text-slate-500">${i + 1}</span><span class="flex-1 text-sm font-black truncate">${esc(x.n)}</span>
          <span class="text-[10px] font-black ${up ? 'text-emerald-600' : down ? 'text-rose-600' : 'text-slate-400'}">${up ? '⬆️ ko‘tarilish zonasi' : down ? '⬇️ tushish zonasi' : ''}</span><span class="text-sm font-black text-amber-700 w-16 text-right">${x.xp} XP</span></div>`; }).join('')}</div>
      <div class="text-[10px] font-bold text-slate-400 mt-2">Har dushanba: liga birinchisi yuqori ligaga ko‘tariladi (+${LG_XP} XP), oxirgisi pastga tushadi. Ligada yolg‘iz bo‘lsangiz: haftada ${SOLO_UP}+ XP — ko‘tarilish, ${SOLO_DOWN} XP dan kam — tushish.</div>
    </div>
  </div>`;
}

// ---------- 🛍 XP do'koni ----------
const SHOP_SAMPLE = [{ id: 'coffee', ic: '☕', t: 'Kofe / choy', cost: 300 }, { id: 'early', ic: '🏃', t: '1 soat erta ketish', cost: 800 }, { id: 'lunch', ic: '🍔', t: 'Tushlik', cost: 1200 }, { id: 'dayoff', ic: '🏖', t: 'Yarim kun dam', cost: 2500 }, { id: 'bonus', ic: '💵', t: 'Pul bonusi', cost: 4000 }];
const SHOP_SINCE = () => Date.now() - 62 * 864e5; // XP oynasi bilan bir xil (2 oy)
async function loadShop(force = false) {
  if (UI.shop && !force) return; if (UI.shopLoading) return UI.shopLoading;
  const sb = crm().sb; if (!sb?.from) { UI.shop = { items: [], reqs: [] }; return; }
  UI.shopLoading = Promise.all([sb.from('crm_settings').select('value').eq('key', 'finShop').maybeSingle(), sb.from('crm_fin_shop').select('*').order('created_at', { ascending: false }).limit(500)])
    .then(([a, b]) => { UI.shop = { items: Array.isArray(a?.data?.value) ? a.data.value : [], reqs: b?.data || [] }; UI.shopLoading = null; window.crmEduPay?.redraw(); }, () => { UI.shop = { items: [], reqs: [] }; UI.shopLoading = null; });
  return UI.shopLoading;
}
const spent = name => (UI.shop?.reqs || []).filter(r => r.who === name && r.status !== 'rejected' && new Date(r.created_at).getTime() >= SHOP_SINCE()).reduce((a, r) => a + r.cost, 0);
const xpBal = name => Math.max(0, (FG()?.totalXp ? FG().totalXp(name) : 0) - spent(name));
function shopHtml(name) {
  if (!UI.shop) { loadShop(); return '<div class="py-6 text-center text-sm font-bold text-slate-400">⏳ Do‘kon yuklanmoqda…</div>'; }
  const admin = crm().role === 'admin', bal = xpBal(name), items = UI.shop.items, reqs = UI.shop.reqs;
  const pend = reqs.filter(r => r.status === 'pending'), mine = reqs.filter(r => r.who === name).slice(0, 8);
  const st = { pending: ['⏳ kutilmoqda', 'bg-amber-100 text-amber-700'], approved: ['✅ berildi', 'bg-emerald-100 text-emerald-700'], rejected: ['❌ rad etildi', 'bg-rose-100 text-rose-700'] };
  return `<div class="grid md:grid-cols-3 gap-3">
    <div class="rounded-2xl p-4 text-white" style="background:linear-gradient(135deg,#065f46,#059669)">
      <div class="text-[10px] font-black uppercase opacity-90">💳 XP hamyon</div><div class="text-4xl font-black mt-1">${bal} XP</div>
      <div class="text-[11px] font-bold opacity-90">Jami ${FG()?.totalXp ? FG().totalXp(name) : 0} XP · sarflangan ${spent(name)} XP</div>
      <div class="text-[10px] font-bold opacity-75 mt-2">XP oxirgi 2 oy bo‘yicha hisoblanadi. Sovg‘ani admin tasdiqlaydi.</div>
      ${mine.length ? `<div class="mt-3 space-y-1">${mine.map(r => `<div class="flex justify-between gap-2 text-[11px] font-bold"><span class="truncate">${esc(r.title)} · ${r.cost}</span><span class="px-1.5 rounded ${st[r.status][1]}">${st[r.status][0]}</span></div>`).join('')}</div>` : ''}
    </div>
    <div class="md:col-span-2">
      <div class="flex items-center justify-between mb-2"><div class="text-xs font-black text-slate-800">🛍 Sovg‘alar</div>${admin ? `<div class="flex gap-1.5">${items.length ? '' : `<button onclick="crmFinFun.shopSample()" class="px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-black">📋 Namunalarni qo‘shish</button>`}<button onclick="crmFinFun.shopAdd()" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-black">➕ Sovg‘a qo‘shish</button></div>` : ''}</div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${items.map(it => { const can = bal >= it.cost;
        return `<div class="p-3 rounded-2xl border-2 ${can ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'} relative">
          ${admin ? `<button onclick="crmFinFun.shopDel('${esc(it.id)}')" class="absolute top-1.5 right-2 text-[11px] text-slate-400" title="O‘chirish">✕</button>` : ''}
          <div class="text-3xl">${esc(it.ic || '🎁')}</div><div class="text-xs font-black mt-1">${esc(it.t)}</div><div class="text-sm font-black text-emerald-700">${it.cost} XP</div>
          ${bar(bal / it.cost * 100, can ? '#10b981' : '#f59e0b')}
          <div class="mt-1.5">${can ? btn(`crmFinFun.buy('${esc(it.id)}')`, '🛒 Olish', '#059669') : `<span class="text-[10px] font-bold text-slate-400">yana ${it.cost - bal} XP</span>`}</div></div>`; }).join('') || `<div class="col-span-3 py-6 text-center text-sm font-bold text-slate-400">${admin ? 'Sovg‘a yo‘q — “➕ Sovg‘a qo‘shish” yoki namunalarni qo‘shing' : 'Admin hali sovg‘a qo‘shmagan'}</div>`}</div>
      ${admin ? `<div class="mt-3 rounded-2xl p-3 border-2 border-amber-200 bg-amber-50"><div class="text-xs font-black text-amber-900 mb-2">📥 So‘rovlar (${pend.length} ta kutilmoqda)</div>
        <div class="space-y-1.5">${pend.map(r => `<div class="flex items-center gap-2 p-2 rounded-xl bg-white"><span class="flex-1 text-xs font-black truncate">${esc(r.who)} — ${esc(r.title)} · ${r.cost} XP</span>
          <button onclick="crmFinFun.decide(${r.id},'approved')" class="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-black">✅ Berildi</button><button onclick="crmFinFun.decide(${r.id},'rejected')" class="px-2 py-1 rounded-lg bg-rose-100 text-rose-700 text-[11px] font-black">❌</button></div>`).join('') || '<div class="text-[11px] font-bold text-amber-700/70">Yangi so‘rov yo‘q</div>'}</div></div>` : ''}
    </div>
  </div>`;
}
async function saveShop(items) {
  const { error } = await crm().sb.from('crm_settings').upsert({ key: 'finShop', value: items });
  if (error) return toast(error.message, '⚠️');
  UI.shop.items = items; window.crmEduPay?.redraw();
}

const TABS = [['sniper', '🎯 Snayper'], ['league', '🏆 Liga'], ['shop', '🛍 XP do‘koni'], ['streak', '🔥 Streak & nishonlar'], ['challenge', '⚡ Challenge & jekpot'], ['duel', '🤝 Duel'], ['race', '🏎 Poyga'], ['bingo', '🎰 Bingo'], ['month', '📅 Oylik musobaqa']];
function html() {
  if (!G().pays) return '';
  const name = me(), t = TABS.some(x => x[0] === UI.tab) ? UI.tab : 'streak';
  const body = { sniper: sniperHtml, league: leagueHtml, shop: shopHtml, streak: streakHtml, challenge: challengeHtml, duel: n => chSectionHtml(n) + duelHtml(n), race: raceTabHtml, bingo: bingoHtml, month: monthHtml }[t](name);
  fdStyles();
  return `<div class="rounded-3xl p-3 mb-4 border border-slate-200 bg-white">
    ${chBannerHtml(name)}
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
  chOpen() {
    if (crm().role !== 'finance') return toast('Duelga moliyachi o‘z loginidan chaqiradi', '⚔️');
    UI.chForm = UI.chForm || { metric: 'prom', mode: 'race', minutes: 60, target: 5, rival: '' };
    document.getElementById('fd-ch-modal')?.remove();
    const el = document.createElement('div'); el.id = 'fd-ch-modal';
    el.className = 'fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4';
    el.onclick = e => { if (e.target === el) el.remove(); };
    document.body.appendChild(el); chModalDraw();
  },
  chSet(k, v) { if (!UI.chForm) return; UI.chForm[k] = v; chModalDraw(); },
  async chSend() {
    const f = UI.chForm; if (!f?.rival || UI.chSending) return;
    UI.chSending = true; chModalDraw();
    const { error } = await crm().sb.rpc('crm_fin_ch_create', { p_rival: f.rival, p_metric: f.metric, p_mode: f.mode, p_minutes: f.mode === 'time' ? f.minutes : 0, p_target: f.mode === 'race' ? f.target : null });
    UI.chSending = false;
    if (error) { chModalDraw(); return toast(error.message, '⚠️'); }
    document.getElementById('fd-ch-modal')?.remove();
    toast(`⚔️ Chaqiruv yuborildi — ${f.rival} javobini kutyapmiz`, '🔥'); loadCh(true);
  },
  async chAnswer(id, accept) {
    const { data, error } = await crm().sb.rpc('crm_fin_ch_answer', { p_id: id, p_accept: accept });
    if (error) return toast(error.message, '⚠️');
    if (data === 'active') { FG()?.burst?.(); toast('⚔️ Jang boshlandi! Omad!', '🔥'); UI.tab = 'duel'; try { localStorage.setItem('finFunTab', 'duel'); } catch { /* */ } }
    else toast(data === 'expired' ? '⌛ Chaqiruv muddati o‘tgan' : chRows().find(x => x.id === id)?.a === me() ? 'Chaqiruv bekor qilindi' : 'Mayli, keyingi safar! 💪', '⚔️');
    loadCh(true);
  },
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
  claimSniper(id) { const name = me(); if (!sniperTargets(name).includes(id)) return; const amt = myPaysToday(name).filter(p => String(p.student_id) === String(id)).reduce((a, p) => a + p.amount, 0); if (!amt) return; award('sniper', snBonus(amt), `sn-${today()}-${id}`, `🎯 Nishonga tegdi! +${snBonus(amt)} XP`); },
  claimLeague() { const name = me(), L = leagues(); if (L.moved[name] !== 1) return; award('league', LG_XP, `lg-${L.lastKey}`, `🏆 Ligada ko‘tarildingiz! +${LG_XP} XP`); },
  async buy(id) {
    const name = me(), it = (UI.shop?.items || []).find(x => x.id === id); if (!it) return;
    if (xpBal(name) < it.cost) return toast('XP yetarli emas', '⚠️');
    if (!confirm(`${it.ic || '🎁'} ${it.t} — ${it.cost} XP sarflanadi. Admin tasdiqlaydi. Davom etasizmi?`)) return;
    const { data, error } = await crm().sb.from('crm_fin_shop').insert({ who: name, item_id: it.id, title: it.t, cost: it.cost }).select('*').single();
    if (error) return toast(error.message, '⚠️');
    UI.shop.reqs = [data, ...UI.shop.reqs]; FG()?.burst?.(); toast(`🛒 So‘rov yuborildi: ${it.t}. Admin tasdiqlaydi`, '🎁'); window.crmEduPay?.redraw();
  },
  async decide(id, status) {
    const { data, error } = await crm().sb.from('crm_fin_shop').update({ status, decided_by: crm().profile?.full_name || 'Admin', decided_at: new Date().toISOString() }).eq('id', id).select('*').single();
    if (error) return toast(error.message, '⚠️');
    UI.shop.reqs = UI.shop.reqs.map(r => r.id === id ? data : r); toast(status === 'approved' ? '✅ Sovg‘a berildi' : '❌ Rad etildi — XP qaytdi', '🛍'); window.crmEduPay?.redraw();
  },
  shopAdd() {
    const t = prompt('Sovg‘a nomi (masalan: Kofe, 1 soat erta ketish):'); if (!t?.trim()) return;
    const cost = Math.round(Number(prompt('Narxi (XP):', '500')) || 0); if (cost <= 0) return toast('Narx noto‘g‘ri', '⚠️');
    const ic = (prompt('Belgisi (emoji):', '🎁') || '🎁').trim().slice(0, 4);
    saveShop([...(UI.shop.items || []), { id: 'i' + Date.now().toString(36), ic, t: t.trim().slice(0, 60), cost }]);
  },
  shopSample() { saveShop(SHOP_SAMPLE); },
  shopDel(id) { if (confirm('Sovg‘ani o‘chirasizmi?')) saveShop((UI.shop.items || []).filter(x => x.id !== id)); },
  // To'lovdan keyin: streak bugun bajarildimi / jekpot soatidami
  onPay() {
    const name = me(), s = streakOf(name);
    if (s.todayDone && s.tSum - (G().pays?.[0]?.amount || 0) < s.tGoal) { FG()?.burst?.(); toast(`🔥 Streak ${s.cur} kun! Bugungi maqsad bajarildi`, '🔥'); }
    else if (new Date().getHours() === jackpotHour()) toast('🎰 Jekpot soati — bu to‘lov uchun XP ×2!', '⚡');
    const pid = String(G().pays?.[0]?.student_id || ''); if (pid && sniperTargets(name).includes(pid)) { FG()?.burst?.(); toast('🎯 Nishonga tegdi! 🎪 O‘yinlar → Snayper’dan bonusni oling', '💥'); }
  }
};
