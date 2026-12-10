// =========================================================
// 🎮 Moliya o'yinlari: o'yinchi kartasi, 👹 Qarz yirtqichi (boss), kunlik missiyalar + sandiq,
//    haftalik musobaqa + jackpot, 🎡 omad g'ildiragi (har yopilgan to'lov = 1 aylantirish)
//   Ma'lumot: crm_edu_payments, crm_edu_promises, crm_fin_events (073_finance_role_games.sql)
// =========================================================
const crm = () => window.crm || {};
const H = () => window.crmEduPay?.helpers || {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const som = n => Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ');
const short = n => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.0', '') + ' mln' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n)));
const ymd = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const today = () => ymd(new Date());
const weekStart = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const LEVELS = [[0, '🥉', 'Bronza'], [150, '🥈', 'Kumush'], [400, '🥇', 'Oltin'], [900, '💎', 'Olmos'], [1800, '👑', 'Afsona']];
const PXP = { take: 5, kept: 20, onTime: 10, broken: -5 };
const payXp = a => 10 + Math.floor((Number(a) || 0) / 50000);
const promXp = p => PXP.take + (p.status === 'kept' ? PXP.kept + PXP.onTime : p.status === 'late' ? PXP.kept : p.status === 'broken' ? PXP.broken : 0);

const MISSIONS = [
  { key: 'pay3', ic: '💰', t: '3 ta to‘lov yop', goal: 3, m: 'payN', xp: 30 },
  { key: 'pay5', ic: '🔥', t: '5 ta to‘lov yop', goal: 5, m: 'payN', xp: 50 },
  { key: 'sum1', ic: '💎', t: '1 mln so‘m yig‘', goal: 1e6, m: 'paySum', xp: 40 },
  { key: 'sum2', ic: '🏦', t: '2 mln so‘m yig‘', goal: 2e6, m: 'paySum', xp: 60 },
  { key: 'prom2', ic: '🤝', t: '2 ta va’da ol', goal: 2, m: 'promN', xp: 20 },
  { key: 'prom4', ic: '📅', t: '4 ta va’da ol', goal: 4, m: 'promN', xp: 35 },
  { key: 'keep1', ic: '✅', t: '1 ta va’da bajarilsin', goal: 1, m: 'keptN', xp: 30 },
  { key: 'big', ic: '🐳', t: '500k+ bitta to‘lov', goal: 1, m: 'bigN', xp: 35 },
  { key: 'call10', ic: '📞', t: '10 ta qo‘ng‘iroq natijasi yoz', goal: 10, m: 'callN', xp: 30 },
  { key: 'call15', ic: '☎️', t: '15 ta qo‘ng‘iroq natijasi yoz', goal: 15, m: 'callN', xp: 45 }
];
const WHEEL = [5, 10, 15, 25, 5, 50, 10, 20];
const WHEEL_COL = ['#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#a855f7', '#f97316', '#14b8a6', '#ec4899'];

const G = window.__finGame = window.__finGame || { pays: null, events: null, loading: null, hit: null, spinning: false };

function me() {
  if (crm().role === 'finance') return crm().profile?.full_name || 'Moliyachi';
  const h = H(); const br = window.__eduPay?.br || '668bda61c41ca0f9aa5e4b72';
  return (h.byCur && h.byCur(br)?.name) || 'Admin';
}
async function load(force = false) {
  if (!crm().sb || !['admin', 'finance'].includes(crm().role)) return;
  if (G.pays && !force) return;
  if (G.loading) return G.loading;
  const since = new Date(Math.min(weekStart().getTime() - 7 * 864e5, Date.now() - 62 * 864e5)).toISOString(); // 🔥 streak / 📅 oylik uchun 2 oy
  G.loading = Promise.all([
    crm().sb.from('crm_edu_payments').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(8000),
    crm().sb.from('crm_fin_events').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(3000)
  ]).then(([a, b]) => { G.pays = a.data || []; G.events = b.data || []; G.loading = null; });
  return G.loading;
}
const proms = () => window.__eduProm?.list || [];

// ---------- hisob ----------
function statsFor(name, from, to = Infinity) {
  const inR = t => { const v = new Date(t).getTime(); return v >= from && v < to; };
  const pays = (G.pays || []).filter(p => p.by_name === name && inR(p.created_at));
  const pr = proms().filter(p => p.by_name === name);
  const taken = pr.filter(p => inR(p.created_at));
  const kept = pr.filter(p => (p.status === 'kept' || p.status === 'late') && p.kept_at && inR(p.kept_at));
  const broken = pr.filter(p => p.status === 'broken' && inR(new Date(p.due_date + 'T23:59:59')));
  const ev = (G.events || []).filter(e => e.who === name && inR(e.created_at));
  const xp = pays.reduce((a, p) => a + payXp(p.amount), 0) + taken.length * PXP.take
    + kept.reduce((a, p) => a + PXP.kept + (p.status === 'kept' ? PXP.onTime : 0), 0) + broken.length * PXP.broken + ev.reduce((a, e) => a + (e.xp || 0), 0);
  const callN = (window.crmEduDebt?.calls() || []).filter(c => c.by_name === name && inR(c.created_at)).length;
  return { callN, pays, payN: pays.length, paySum: pays.reduce((a, p) => a + p.amount, 0), bigN: pays.filter(p => p.amount >= 500000).length, promN: taken.length, keptN: kept.length, ev, xp };
}
function totalXp(name) {
  return (G.pays || []).filter(p => p.by_name === name).reduce((a, p) => a + payXp(p.amount), 0)
    + proms().filter(p => p.by_name === name).reduce((a, p) => a + promXp(p), 0)
    + (G.events || []).filter(e => e.who === name).reduce((a, e) => a + (e.xp || 0), 0);
}
function dayMissions(d = today()) {
  let h = 0; for (const c of d) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool = [...MISSIONS], out = [];
  while (out.length < 3 && pool.length) { h = (h * 1103515245 + 12345) >>> 0; out.push(pool.splice(h % pool.length, 1)[0]); }
  return out;
}
const t0 = () => { const x = new Date(); x.setHours(0, 0, 0, 0); return x.getTime(); };
function spinsLeft(name) {
  const s = statsFor(name, t0());
  return Math.max(0, s.payN - s.ev.filter(e => e.kind === 'wheel').length);
}
function boss() {
  const rows = window.crmEduPay?.rows() || [], br = window.__eduPay?.br || '';
  const scope = rows.filter(r => !br || r.brId === br);
  const hp = scope.filter(r => r.balance < 0).reduce((a, r) => a - r.balance, 0);
  const ws = weekStart().getTime();
  const dmgPay = (G.pays || []).filter(p => new Date(p.created_at).getTime() >= ws && (!br || p.branch_id === br)).reduce((a, p) => a + p.amount, 0);
  const dmgProm = proms().filter(p => p.kept_at && new Date(p.kept_at).getTime() >= ws && (!br || p.branch_id === br)).reduce((a, p) => a + (Number(p.paid_amount) || 0), 0);
  const dmg = Math.max(dmgPay, dmgProm, dmgPay + dmgProm * 0); // promise-paid ko'pincha CRM to'lovi bilan bir xil — ikki marta sanamaymiz
  const max = hp + dmg;
  return { hp, dmg, max, pct: max ? hp / max * 100 : 0 };
}
const lvlOf = xp => { const lv = [...LEVELS].reverse().find(l => xp >= l[0]); const nx = LEVELS.find(l => l[0] > xp); return { lv, nx, pct: nx ? (xp - lv[0]) / (nx[0] - lv[0]) * 100 : 100 }; };
const initials = s => String(s || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

// ---------- ko'rinish ----------
function headerHtml() {
  if (!['admin', 'finance'].includes(crm().role)) return '';
  if (!G.pays) { load().then(() => window.crmEduPay?.redraw()); return '<div class="text-xs font-bold text-slate-400 mb-3">🎮 O‘yin yuklanmoqda…</div>'; }
  const name = me(), xp = totalXp(name), L = lvlOf(xp), td = statsFor(name, t0()), spins = spinsLeft(name);
  const b = boss(), mood = b.pct > 60 ? '👹' : b.pct > 30 ? '😰' : b.pct > 5 ? '🥵' : '💀';
  const ms = dayMissions(), claimed = new Set((G.events || []).filter(e => e.who === name && e.kind === 'mission' && e.day === today()).map(e => e.meta?.key));
  const chestDone = (G.events || []).some(e => e.who === name && e.kind === 'chest' && e.day === today());
  const ws = weekStart().getTime(), lws = ws - 7 * 864e5;
  const names = [...new Set([...(G.pays || []).map(p => p.by_name), ...proms().map(p => p.by_name), ...(G.events || []).map(e => e.who)].filter(Boolean))];
  const week = names.map(n => ({ n, ...statsFor(n, ws) })).filter(x => x.xp).sort((a, b2) => b2.xp - a.xp);
  const last = names.map(n => ({ n, ...statsFor(n, lws, ws) })).filter(x => x.xp).sort((a, b2) => b2.xp - a.xp)[0];
  const goal = Number(window.state?.finWeekGoal) || 10_000_000, teamSum = week.reduce((a, x) => a + x.paySum, 0);
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7);
  return `
  <style>
    @keyframes fgShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-8px) rotate(-4deg)}40%{transform:translateX(8px) rotate(4deg)}60%{transform:translateX(-5px)}80%{transform:translateX(5px)}}
    @keyframes fgFloat{0%{opacity:0;transform:translateY(10px) scale(.8)}20%{opacity:1;transform:translateY(0) scale(1.15)}100%{opacity:0;transform:translateY(-46px) scale(1)}}
    @keyframes fgPulse{0%,100%{box-shadow:0 0 0 0 rgba(245,158,11,.55)}50%{box-shadow:0 0 0 10px rgba(245,158,11,0)}}
    @keyframes fgGlow{0%,100%{filter:drop-shadow(0 0 0 #fbbf24)}50%{filter:drop-shadow(0 0 8px #fbbf24)}}
    .fg-shake{animation:fgShake .6s}.fg-float{animation:fgFloat 1.6s forwards}.fg-pulse{animation:fgPulse 1.6s infinite}.fg-glow{animation:fgGlow 2s infinite}
  </style>
  <div class="grid lg:grid-cols-3 gap-3 mb-4">
    <div class="rounded-3xl p-4 text-white relative overflow-hidden" style="background:linear-gradient(135deg,#1e1b4b,#4c1d95 55%,#7c3aed)">
      <div class="absolute -right-6 -top-6 w-28 h-28 rounded-full bg-white/10"></div>
      <div class="flex items-center gap-3 relative">
        <div class="w-14 h-14 rounded-2xl grid place-items-center text-xl font-black" style="background:linear-gradient(135deg,#fbbf24,#f97316)">${esc(initials(name))}</div>
        <div class="min-w-0"><div class="text-[10px] font-black uppercase text-violet-200">O‘yinchi</div><div class="font-black truncate">${esc(name)}</div><div class="text-xs font-black text-amber-300">${L.lv[1]} ${L.lv[2]} · ${xp} XP</div></div>${window.crmFinFun?.streakBadge ? crmFinFun.streakBadge(name) : ''}
      </div>
      <div class="h-2.5 rounded-full bg-white/15 mt-3 relative"><div class="h-2.5 rounded-full" style="width:${L.pct}%;background:linear-gradient(90deg,#fbbf24,#f97316)"></div></div>
      <div class="flex justify-between text-[10px] font-bold text-violet-200 mt-1"><span>Bugun +${td.xp} XP · ${td.payN} to‘lov · ${short(td.paySum)}</span><span>${L.nx ? `${L.nx[1]} gacha ${L.nx[0] - xp}` : 'MAX'}</span></div>
      <button onclick="crmFinGame.wheel()" class="mt-3 w-full py-2 rounded-xl text-xs font-black ${spins ? 'fg-pulse' : 'opacity-60'}" style="background:${spins ? 'linear-gradient(135deg,#fbbf24,#f97316)' : 'rgba(255,255,255,.15)'};color:${spins ? '#1e1b4b' : '#fff'}">🎡 Omad g‘ildiragi ${spins ? `· ${spins} ta aylantirish` : '· to‘lov yoping'}</button>
    </div>
    <div id="fg-boss" class="rounded-3xl p-4 relative overflow-hidden border-2 border-rose-200" style="background:linear-gradient(135deg,#fff1f2,#ffe4e6)">
      <div class="flex items-center justify-between"><div class="text-[10px] font-black uppercase text-rose-600">Haftalik boss</div><div class="text-[10px] font-black text-rose-500">⏳ ${daysLeft} kun qoldi</div></div>
      <div class="flex items-center gap-3 mt-1">
        <div id="fg-boss-face" class="text-5xl select-none">${mood}</div>
        <div class="flex-1 min-w-0"><div class="font-black text-rose-900">Qarz Yirtqichi</div>
          <div class="text-[11px] font-bold text-rose-700">HP ${short(b.hp)} / ${short(b.max)}</div>
          <div class="h-3.5 rounded-full bg-white border border-rose-200 mt-1 overflow-hidden"><div class="h-full rounded-full transition-all duration-700" style="width:${b.pct}%;background:linear-gradient(90deg,#f43f5e,#be123c)"></div></div>
        </div>
      </div>
      <div class="mt-2 text-[11px] font-black text-emerald-700">⚔️ Bu hafta jamoa zarbasi: −${short(b.dmg)} so‘m</div>
      <div class="text-[10px] font-bold text-rose-500">Har yopilgan to‘lov bossga zarba beradi. HP 0 ga tushsa — jamoa g‘alabasi 🏆</div>
      <div id="fg-dmg" class="absolute right-6 top-12 text-2xl font-black text-rose-600 pointer-events-none"></div>
    </div>
    <div class="rounded-3xl p-4 border-2 border-amber-200" style="background:linear-gradient(135deg,#fffbeb,#fef3c7)">
      <div class="flex items-center justify-between"><div class="text-[10px] font-black uppercase text-amber-700">🏁 Haftalik musobaqa</div>${last ? `<div class="text-[10px] font-black text-amber-700" title="O‘tgan hafta g‘olibi">🏆 Jackpot: ${esc(last.n)}</div>` : ''}</div>
      <div class="mt-1.5 space-y-1">${week.slice(0, 4).map((x, i) => `<div class="flex items-center gap-2 p-1.5 rounded-xl ${x.n === name ? 'bg-white ring-2 ring-amber-300' : 'bg-white/60'}"><span class="w-6 text-center ${i === 0 ? 'fg-glow' : ''}">${['👑', '🥈', '🥉'][i] || '#' + (i + 1)}</span><span class="flex-1 text-xs font-black truncate">${esc(x.n)}${window.crmFinFun?.streakMini ? crmFinFun.streakMini(x.n) : ''}</span><span class="text-[10px] font-bold text-slate-500">${short(x.paySum)}</span><span class="text-xs font-black text-amber-700 w-14 text-right">${x.xp} XP</span></div>`).join('') || '<div class="text-[11px] font-bold text-amber-700/70 py-3 text-center">Hafta endi boshlandi — birinchi bo‘ling! 🚀</div>'}</div>
      <div class="mt-2 text-[10px] font-black text-amber-800 flex justify-between"><span>🎯 Jamoa maqsadi</span><span>${short(teamSum)} / ${short(goal)}</span></div>
      <div class="h-2 rounded-full bg-white mt-0.5"><div class="h-2 rounded-full" style="width:${Math.min(100, teamSum / goal * 100)}%;background:linear-gradient(90deg,#f59e0b,#16a34a)"></div></div>
    </div>
  </div>
  <div class="rounded-3xl p-3 mb-4 border border-slate-200 bg-white">
    <div class="flex items-center justify-between mb-2"><div class="text-xs font-black text-slate-800">🎯 Bugungi missiyalar</div><div class="text-[10px] font-bold text-slate-400">yarim tunda yangilanadi</div></div>
    <div class="grid sm:grid-cols-4 gap-2">
      ${ms.map(m => { const v = td[m.m] || 0, done = v >= m.goal, got = claimed.has(m.key);
        return `<div class="p-3 rounded-2xl border-2 ${got ? 'border-emerald-200 bg-emerald-50' : done ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-slate-50'}">
          <div class="flex items-center justify-between"><span class="text-xl">${m.ic}</span><span class="text-[10px] font-black ${got ? 'text-emerald-600' : 'text-amber-600'}">+${m.xp} XP</span></div>
          <div class="text-xs font-black mt-1">${esc(m.t)}</div>
          <div class="h-1.5 rounded-full bg-white mt-1.5"><div class="h-1.5 rounded-full" style="width:${Math.min(100, v / m.goal * 100)}%;background:${got ? '#10b981' : '#f59e0b'}"></div></div>
          <div class="flex items-center justify-between mt-1.5"><span class="text-[10px] font-bold text-slate-500">${m.m === 'paySum' ? short(v) + ' / ' + short(m.goal) : `${Math.min(v, m.goal)} / ${m.goal}`}</span>
          ${got ? '<span class="text-[10px] font-black text-emerald-600">✓ olindi</span>' : done ? `<button onclick="crmFinGame.claim('${m.key}')" class="px-2 py-1 rounded-lg text-[10px] font-black text-white fg-pulse" style="background:#f59e0b">🎁 Olish</button>` : ''}</div></div>`; }).join('')}
      <div class="p-3 rounded-2xl border-2 ${chestDone ? 'border-emerald-200 bg-emerald-50' : claimed.size >= 3 ? 'border-violet-300 bg-violet-50' : 'border-dashed border-slate-300 bg-white'} text-center">
        <div class="text-3xl ${claimed.size >= 3 && !chestDone ? 'fg-glow' : ''}">${chestDone ? '🔓' : '🧰'}</div>
        <div class="text-xs font-black mt-1">Kunlik sandiq</div>
        <div class="text-[10px] font-bold text-slate-500">${chestDone ? 'Ertaga yana!' : `3 missiyani bajaring · ${claimed.size}/3`}</div>
        ${claimed.size >= 3 && !chestDone ? `<button onclick="crmFinGame.chest()" class="mt-1.5 px-3 py-1 rounded-lg text-[10px] font-black text-white fg-pulse" style="background:#7c3aed">Ochish ✨</button>` : ''}
      </div>
    </div>
  </div>${window.crmFinFun?.html ? crmFinFun.html() : ''}`;
}

// ---------- amallar ----------
async function addEvent(kind, xp, meta) {
  const row = { who: me(), kind, xp, meta };
  if (window.__eduPayDry || !crm().sb?.from) { G.events = [{ ...row, day: today(), created_at: new Date().toISOString() }, ...(G.events || [])]; return true; }
  const { data, error } = await crm().sb.from('crm_fin_events').insert(row).select('*').single();
  if (error) { (H().toast || alert)(/duplicate|unique/i.test(error.message) ? 'Bu mukofot allaqachon olingan' : error.message, '⚠️'); return false; }
  G.events = [data, ...(G.events || [])];
  return true;
}
function burst() { window.crmEduPromise?.confetti ? crmEduPromise.confetti(120) : null; }
function wheelHtml(rot = 0, result = null) {
  const n = WHEEL.length, R = 120, seg = 360 / n;
  const paths = WHEEL.map((v, i) => {
    const a0 = (i * seg - 90) * Math.PI / 180, a1 = ((i + 1) * seg - 90) * Math.PI / 180, am = ((i + .5) * seg - 90) * Math.PI / 180;
    return `<path d="M${R},${R} L${R + R * Math.cos(a0)},${R + R * Math.sin(a0)} A${R},${R} 0 0 1 ${R + R * Math.cos(a1)},${R + R * Math.sin(a1)} Z" fill="${WHEEL_COL[i]}" stroke="#fff" stroke-width="3"/>
      <text x="${R + R * .68 * Math.cos(am)}" y="${R + R * .68 * Math.sin(am)}" fill="#fff" font-size="17" font-weight="900" text-anchor="middle" dominant-baseline="middle" transform="rotate(${(i + .5) * seg} ${R + R * .68 * Math.cos(am)} ${R + R * .68 * Math.sin(am)})">+${v}</text>`;
  }).join('');
  const left = spinsLeft(me());
  return `<div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-5 text-center" style="background:linear-gradient(180deg,#1e1b4b,#4c1d95)">
    <div class="flex justify-between items-center text-white"><div class="font-black">🎡 Omad g‘ildiragi</div><button onclick="crmFinGame.closeWheel()" class="w-8 h-8 rounded-xl bg-white/15 font-black">✕</button></div>
    <div class="text-[11px] font-bold text-violet-200 mt-1">Har yopilgan to‘lov = 1 aylantirish · qoldi: <b class="text-amber-300">${left}</b></div>
    <div class="relative mx-auto mt-4" style="width:240px;height:240px">
      <div class="absolute left-1/2 -translate-x-1/2 -top-3 z-10 text-3xl" style="filter:drop-shadow(0 2px 2px rgba(0,0,0,.4))">🔻</div>
      <svg id="fg-wheel" width="240" height="240" viewBox="0 0 240 240" style="transform:rotate(${rot}deg);transition:transform 4.2s cubic-bezier(.17,.67,.12,.99);border-radius:50%;box-shadow:0 0 0 6px #fbbf24,0 10px 30px rgba(0,0,0,.4)">${paths}<circle cx="120" cy="120" r="22" fill="#1e1b4b" stroke="#fbbf24" stroke-width="4"/><text x="120" y="121" fill="#fbbf24" font-size="13" font-weight="900" text-anchor="middle" dominant-baseline="middle">XP</text></svg>
    </div>
    <div id="fg-wres" class="h-8 mt-3 text-lg font-black text-amber-300">${result != null ? `🎉 +${result} XP!` : ''}</div>
    <button id="fg-spin" onclick="crmFinGame.spin()" ${left && !G.spinning ? '' : 'disabled'} class="mt-2 w-full py-3 rounded-2xl font-black ${left && !G.spinning ? '' : 'opacity-40'}" style="background:linear-gradient(135deg,#fbbf24,#f97316);color:#1e1b4b">${G.spinning ? 'Aylanmoqda…' : left ? 'AYLANTIRISH 🚀' : 'To‘lov yoping — token olasiz'}</button>
  </div>`;
}
function showModal(html) {
  let el = document.getElementById('fg-modal');
  if (!el) { document.body.insertAdjacentHTML('beforeend', '<div id="fg-modal" class="fixed inset-0 z-[96] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4" onclick="if(event.target===this)crmFinGame.closeWheel()"></div>'); el = document.getElementById('fg-modal'); }
  el.innerHTML = html;
}

window.crmFinGame = {
  load, headerHtml, me, addEvent, statsFor, totalXp, payXp, burst,
  async claim(key) {
    const m = MISSIONS.find(x => x.key === key); if (!m) return;
    const v = statsFor(me(), t0())[m.m] || 0; if (v < m.goal) return;
    if (await addEvent('mission', m.xp, { key })) { burst(); (H().toast || alert)(`🎯 Missiya bajarildi: ${m.t} · +${m.xp} XP`, '🎁'); window.crmEduPay?.redraw(); }
  },
  async chest() {
    const xp = [20, 30, 40, 60, 100][Math.floor(Math.random() * 5)];
    if (await addEvent('chest', xp, { key: 'daily' })) { burst(); (H().toast || alert)(`🧰 Sandiq ochildi: +${xp} XP!${xp >= 60 ? ' Katta yutuq! 🤩' : ''}`, '✨'); window.crmEduPay?.redraw(); }
  },
  wheel() { G.rot = G.rot || 0; showModal(wheelHtml(G.rot)); },
  closeWheel() { if (G.spinning) return; document.getElementById('fg-modal')?.remove(); window.crmEduPay?.redraw(); },
  async spin() {
    if (G.spinning || !spinsLeft(me())) return;
    G.spinning = true;
    const i = Math.floor(Math.random() * WHEEL.length), seg = 360 / WHEEL.length;
    G.rot = (G.rot || 0) + 360 * 5 + (360 - ((G.rot || 0) % 360)) + (360 - (i + .5) * seg);
    showModal(wheelHtml(G.rot - 0.001));
    requestAnimationFrame(() => { const w = document.getElementById('fg-wheel'); if (w) w.style.transform = `rotate(${G.rot}deg)`; });
    setTimeout(async () => {
      const ok = await addEvent('wheel', WHEEL[i], { seg: i });
      G.spinning = false;
      showModal(wheelHtml(G.rot, ok ? WHEEL[i] : null));
      if (ok) { burst(); (H().toast || alert)(`🎡 +${WHEEL[i]} XP yutdingiz!`, '🎉'); }
    }, 4300);
  },
  // To'lov yopilganda: bossga zarba + token
  onPay(amount, row) {
    const name = me();
    G.pays = [{ amount, by_name: name, branch_id: row?.brId, student_id: row?.id, created_at: new Date().toISOString() }, ...(G.pays || [])];
    window.crmEduPay?.redraw();
    setTimeout(() => {
      const face = document.getElementById('fg-boss-face'), dmg = document.getElementById('fg-dmg');
      face?.classList.remove('fg-shake'); void face?.offsetWidth; face?.classList.add('fg-shake');
      if (dmg) { dmg.textContent = `−${short(amount)} ⚔️`; dmg.classList.remove('fg-float'); void dmg.offsetWidth; dmg.classList.add('fg-float'); }
      (H().toast || alert)(`⚔️ Bossga −${short(amount)} zarba! 🎡 +1 g‘ildirak aylantirish`, '🎮');
      window.crmFinFun?.onPay?.(amount);
    }, 150);
  }
};
