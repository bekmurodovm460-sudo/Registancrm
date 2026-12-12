// =========================================================
// 🤝 To'lov va'dalari (faqat admin) — "To'lov olish" blokining ikkinchi tabi
//   Va'da: sana + summa + kim oldi → crm_edu_promises + Edutizim "To'lov sanasi"
//   Edutizimda to'lov tushsa trigger avtomatik "bajarildi" qiladi (072_edu_promises.sql)
//   O'yin: xodimga XP, daraja, seriya, nishonlar; grafik va 7 kunlik lenta
// =========================================================
const crm = () => window.crm || {};
const H = () => window.crmEduPay?.helpers || {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const som = n => Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ');
const ymd = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const addDays = (n, from = new Date()) => { const d = new Date(from); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
const MON = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const WD = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
const dlabel = s => { const [, m, d] = String(s).split('-').map(Number); return `${d}-${MON[m - 1]}`; };
const nm = s => (window.crmPlainName ? (crmPlainName(s) || s) : s) || '—';
const LSg = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const LSs = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };

const XP = { take: 5, kept: 20, onTime: 10, broken: -5 };
const LEVELS = [[0, '🥉', 'Bronza'], [100, '🥈', 'Kumush'], [300, '🥇', 'Oltin'], [700, '💎', 'Olmos']];
const ST = {
  pending: ['📅', 'Kutilmoqda', '#d97706', '#fef3c7'],
  kept: ['✅', 'Bajarildi', '#047857', '#d1fae5'],
  late: ['⌛', 'Kech bajarildi', '#1d4ed8', '#dbeafe'],
  broken: ['❌', 'Buzildi', '#be123c', '#ffe4e6']
};

const Q = window.__eduProm = window.__eduProm || { list: null, filter: 'pending', day: null, cur: null, busy: false, loading: null };

// ---------- ma'lumot ----------
async function load(force = false) {
  if (!crm().sb || !['admin', 'finance'].includes(crm().role)) return Q.list;
  if (Q.list && !force) return Q.list;
  if (Q.loading) return Q.loading;
  Q.loading = (async () => {
    await crm().sb.rpc('crm_edu_promises_overdue').then(() => {}, () => {});
    const { data, error } = await crm().sb.from('crm_edu_promises').select('*').neq('status', 'replaced').order('created_at', { ascending: false }).limit(3000);
    if (error) console.warn('promises', error.message);
    Q.list = data || [];
    Q.loading = null;
    celebrateNew();
    return Q.list;
  })();
  return Q.loading;
}
const latestOf = id => (Q.list || []).find(p => p.student_id === id);

// ---------- XP / reyting ----------
function xpOf(p) {
  let x = XP.take;
  if (p.status === 'kept') x += XP.kept + XP.onTime;
  else if (p.status === 'late') x += XP.kept;
  else if (p.status === 'broken') x += XP.broken;
  return x;
}
function board() {
  const m = new Map();
  [...(Q.list || [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).forEach(p => {
    const k = p.by_name || 'Noma’lum';
    const s = m.get(k) || m.set(k, { name: k, xp: 0, n: 0, kept: 0, broken: 0, sum: 0, streak: 0, best: 0, weeks: new Map() }).get(k);
    s.xp += xpOf(p); s.n++;
    if (p.status === 'kept' || p.status === 'late') { s.kept++; s.sum += Number(p.paid_amount || p.amount) || 0; s.streak++; s.best = Math.max(s.best, s.streak); }
    if (p.status === 'broken') { s.broken++; s.streak = 0; }
    if (p.status !== 'pending') {
      const wk = ymd(new Date(new Date(p.due_date).getTime() - ((new Date(p.due_date).getDay() + 6) % 7) * 864e5));
      const w = s.weeks.get(wk) || { k: 0, b: 0 }; p.status === 'broken' ? w.b++ : w.k++; s.weeks.set(wk, w);
    }
  });
  return [...m.values()].map(s => {
    const lv = [...LEVELS].reverse().find(l => s.xp >= l[0]);
    const next = LEVELS.find(l => l[0] > s.xp);
    const badges = [];
    if (s.n >= 1) badges.push(['🤝', 'Birinchi va’da']);
    if (s.kept >= 10) badges.push(['🔟', '10 ta bajarildi']);
    if ([...s.weeks.values()].some(w => w.k >= 3 && !w.b)) badges.push(['💯', '100% hafta']);
    if (s.sum >= 1_000_000) badges.push(['💰', '1 mln yig‘di']);
    if (s.best >= 5) badges.push(['🔥', `${s.best} ketma-ket`]);
    return { ...s, lv, next, badges, rate: s.kept + s.broken ? Math.round(s.kept / (s.kept + s.broken) * 100) : null };
  }).sort((a, b) => b.xp - a.xp);
}

// ---------- confetti ----------
function confetti(n = 120) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:200;overflow:hidden';
  const colors = ['#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#a855f7', '#f97316'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'), x = Math.random() * 100, d = 1.6 + Math.random() * 1.6, r = Math.random() * 720;
    s.style.cssText = `position:absolute;left:${x}vw;top:-12px;width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 8}px;background:${colors[i % colors.length]};border-radius:2px;opacity:.95;transition:transform ${d}s cubic-bezier(.2,.6,.4,1),opacity ${d}s;`;
    box.appendChild(s);
    requestAnimationFrame(() => { s.style.transform = `translate(${(Math.random() - .5) * 240}px, ${window.innerHeight + 40}px) rotate(${r}deg)`; s.style.opacity = '0.2'; });
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3600);
}
function celebrateNew() {
  const seen = LSg('epPromSeen', null), now = new Date().toISOString();
  LSs('epPromSeen', now);
  if (!seen) return;
  const fresh = (Q.list || []).filter(p => (p.status === 'kept' || p.status === 'late') && p.kept_at && p.kept_at > seen);
  if (!fresh.length) return;
  const xp = fresh.reduce((a, p) => a + xpOf(p) - XP.take, 0);
  setTimeout(() => { confetti(160); (H().toast || alert)(`🎉 ${fresh.length} ta va’da bajarildi! +${xp} XP · ${som(fresh.reduce((a, p) => a + (Number(p.paid_amount) || 0), 0))} so‘m`, '🤝'); }, 400);
}

// ---------- ko'rinish ----------
function chip(id) {
  const p = latestOf(id);
  if (!p) return '';
  const t = today();
  if (p.status !== 'pending' && p.kept_at && (Date.now() - new Date(p.kept_at)) > 14 * 864e5) return '';
  let [ic, , fg, bg] = ST[p.status] || ST.pending, label = `${dlabel(p.due_date)} · ${som(p.amount)}`;
  if (p.status === 'pending' && p.due_date === t) { ic = '⏰'; label = `Bugun · ${som(p.amount)}`; fg = '#c2410c'; bg = '#ffedd5'; }
  if (p.kind === 'rest') label = '🧩 ' + label;
  return `<span title="${esc((ST[p.status] || ST.pending)[1] + (p.kind === 'rest' ? ' · qolgan qism' + (p.part_paid ? ` (${som(p.part_paid)} to‘langan)` : '') : '') + (p.by_name ? ' · ' + p.by_name : ''))}" class="inline-block px-2 py-1 rounded-lg text-[10px] font-black mr-1 align-middle" style="color:${fg};background:${bg}">${ic} ${esc(label)}</span>`;
}
function badge() {
  const t = today(), n = (Q.list || []).filter(p => p.status === 'pending' && p.due_date <= t).length;
  return n ? ` <span class="inline-block min-w-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] leading-[18px] text-center">${n}</span>` : '';
}
function ring(pct, size = 64) {
  const r = size / 2 - 6, c = 2 * Math.PI * r, v = pct == null ? 0 : pct;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="7"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${v >= 70 ? '#10b981' : v >= 40 ? '#f59e0b' : '#ef4444'}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c * v / 100} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/><text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" font-size="${size / 4.2}" font-weight="900" fill="#0f172a">${pct == null ? '—' : pct + '%'}</text></svg>`;
}
function viewHtml() {
  if (!Q.list) { load().then(() => window.crmEduPay?.redraw()); return '<div class="text-sm font-bold text-slate-500">⏳ Va’dalar yuklanmoqda…</div>'; }
  const L = Q.list, t = today(), month = t.slice(0, 7);
  const pend = L.filter(p => p.status === 'pending'), todayL = pend.filter(p => p.due_date === t);
  const done = L.filter(p => p.status === 'kept' || p.status === 'late'), broken = L.filter(p => p.status === 'broken');
  const rate = done.length + broken.length ? Math.round(done.length / (done.length + broken.length) * 100) : null;
  const monthSum = done.filter(p => String(p.kept_at || '').slice(0, 7) === month).reduce((a, p) => a + (Number(p.paid_amount || p.amount) || 0), 0);
  const days = Array.from({ length: 7 }, (_, i) => addDays(i));
  const strip = days.map(d => {
    const ps = pend.filter(p => p.due_date === d), sum = ps.reduce((a, p) => a + (Number(p.amount) || 0), 0), on = Q.day === d, isT = d === t;
    const max = Math.max(1, ...days.map(x => pend.filter(p => p.due_date === x).length));
    return `<button onclick="crmEduPromise.day('${d}')" class="flex-1 min-w-[78px] p-2 rounded-2xl border-2 text-left transition ${on ? 'border-slate-900 bg-slate-900 text-white' : isT ? 'border-orange-300 bg-orange-50' : 'border-slate-200 bg-white hover:border-slate-400'}">
      <div class="text-[10px] font-black uppercase ${on ? 'text-slate-300' : 'text-slate-400'}">${isT ? 'Bugun' : WD[new Date(d).getDay()]}</div>
      <div class="text-sm font-black">${dlabel(d)}</div>
      <div class="h-1.5 rounded-full mt-1.5 ${on ? 'bg-white/20' : 'bg-slate-100'}"><div class="h-1.5 rounded-full" style="width:${ps.length / max * 100}%;background:${isT ? '#f97316' : '#f59e0b'}"></div></div>
      <div class="text-[11px] font-black mt-1">${ps.length} ta</div><div class="text-[10px] font-bold ${on ? 'text-slate-300' : 'text-slate-500'}">${sum ? som(sum) : '—'}</div></button>`;
  }).join('');
  const lb = board();
  const filters = [['pending', `📅 Kutilmoqda (${pend.length})`], ['today', `⏰ Bugun (${todayL.length})`], ['broken', `❌ Buzilgan (${broken.length})`], ['done', `✅ Bajarilgan (${done.length})`], ['all', 'Hammasi']];
  let list = Q.day ? pend.filter(p => p.due_date === Q.day)
    : Q.filter === 'pending' ? pend : Q.filter === 'today' ? todayL : Q.filter === 'broken' ? broken : Q.filter === 'done' ? done : L;
  list = [...list].sort((a, b) => (Q.filter === 'done' ? String(b.kept_at).localeCompare(String(a.kept_at)) : String(a.due_date).localeCompare(String(b.due_date))));
  const rows = window.crmEduPay?.rows() || [];
  const bal = id => rows.find(r => r.id === id)?.balance;
  return `
  <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
    <div class="p-3 rounded-2xl bg-amber-50 border border-amber-200"><div class="text-[10px] font-black uppercase text-amber-700">📅 Kutilmoqda</div><div class="text-2xl font-black text-amber-800">${pend.length}</div><div class="text-[11px] font-bold text-amber-700">${som(pend.reduce((a, p) => a + (Number(p.amount) || 0), 0))} so‘m</div></div>
    <div class="p-3 rounded-2xl bg-orange-50 border border-orange-200"><div class="text-[10px] font-black uppercase text-orange-700">⏰ Bugun</div><div class="text-2xl font-black text-orange-700">${todayL.length}</div><div class="text-[11px] font-bold text-orange-700">${som(todayL.reduce((a, p) => a + (Number(p.amount) || 0), 0))} so‘m</div></div>
    <div class="p-3 rounded-2xl bg-white border border-slate-200 flex items-center gap-2">${ring(rate)}<div><div class="text-[10px] font-black uppercase text-slate-500">Bajarilish</div><div class="text-[11px] font-bold text-slate-600">✅ ${done.length} · ❌ ${broken.length}</div></div></div>
    <div class="p-3 rounded-2xl bg-emerald-50 border border-emerald-200"><div class="text-[10px] font-black uppercase text-emerald-700">💰 Shu oy yig‘ildi</div><div class="text-xl font-black text-emerald-800">${som(monthSum)}</div><div class="text-[11px] font-bold text-emerald-700">va’dalar orqali</div></div>
  </div>
  <div class="flex items-center justify-between mt-4 mb-2"><div class="text-xs font-black text-slate-700">🗓 Keyingi 7 kun</div>${Q.day ? `<button onclick="crmEduPromise.day(null)" class="text-[11px] font-black text-slate-500">✕ kun filtri</button>` : ''}</div>
  <div class="flex gap-2 overflow-x-auto pb-1">${strip}</div>
  <div class="grid lg:grid-cols-5 gap-3 mt-4 items-start">
    <div class="lg:col-span-3 p-3 rounded-2xl border border-slate-200 bg-white"><div class="text-xs font-black text-slate-700 mb-2">📈 So‘nggi 30 kun: va’da va to‘lov</div><div style="height:200px"><canvas id="ep-chart"></canvas></div></div>
    <div class="lg:col-span-2 p-3 rounded-2xl border border-slate-200 bg-gradient-to-br from-amber-50 to-white">
      <div class="text-xs font-black text-slate-700 mb-2">🏆 Xodimlar reytingi</div>
      ${lb.length ? lb.map((s, i) => `<div class="p-2 rounded-xl ${i === 0 ? 'bg-amber-100/70' : 'bg-white'} border border-slate-100 mb-1.5">
        <div class="flex items-center justify-between gap-2"><div class="text-xs font-black">${['🥇', '🥈', '🥉'][i] || '#' + (i + 1)} ${esc(s.name)} <span class="text-[10px] text-slate-500">${s.lv[1]} ${s.lv[2]}</span></div><div class="text-sm font-black text-amber-700">${s.xp} XP</div></div>
        <div class="h-1.5 rounded-full bg-slate-100 mt-1"><div class="h-1.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500" style="width:${s.next ? Math.min(100, (s.xp - s.lv[0]) / (s.next[0] - s.lv[0]) * 100) : 100}%"></div></div>
        <div class="flex flex-wrap items-center gap-1 mt-1 text-[10px] font-bold text-slate-500">✅ ${s.kept} · ❌ ${s.broken}${s.rate != null ? ` · ${s.rate}%` : ''}${s.streak >= 2 ? ` · <span class="text-orange-600">🔥 ${s.streak}</span>` : ''}${s.next ? ` · keyingi ${s.next[1]}: ${s.next[0] - s.xp} XP` : ''}</div>
        ${s.badges.length ? `<div class="flex flex-wrap gap-1 mt-1">${s.badges.map(b => `<span title="${esc(b[1])}" class="px-1.5 py-0.5 rounded-md bg-white border border-amber-200 text-[10px] font-black">${b[0]} ${esc(b[1])}</span>`).join('')}</div>` : ''}
      </div>`).join('') : '<div class="text-[11px] text-slate-400 font-bold">Hali va’da yo‘q — qarzdorlar ro‘yxatida <b>🤝 Va’da</b> ni bosing.</div>'}
      <div class="text-[10px] text-slate-400 font-bold mt-1">Va’da +${XP.take} · bajarildi +${XP.kept} · muddatida +${XP.onTime} · buzildi ${XP.broken}</div>
    </div>
  </div>
  <div class="flex flex-wrap gap-1.5 mt-4">${filters.map(([k, l]) => `<button onclick="crmEduPromise.filter('${k}')" class="px-3 py-1.5 rounded-xl text-xs font-black border ${!Q.day && Q.filter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}">${l}</button>`).join('')}</div>
  <div class="overflow-x-auto max-h-[460px] mt-2"><table class="w-full text-xs">
    <thead class="sticky top-0 bg-white"><tr class="text-left text-slate-500 border-b"><th class="py-2">O‘quvchi</th><th>Va’da</th><th class="text-right">Summa</th><th>Holat</th><th>Kim</th><th></th></tr></thead>
    <tbody>${list.slice(0, 300).map(p => {
      const [ic, label, fg, bg] = ST[p.status] || ST.pending, b = bal(p.student_id);
      const late = p.status === 'pending' && p.due_date < t;
      return `<tr class="border-b border-slate-100">
        <td class="py-1.5 font-black"><button onclick="crmEduPay.card('${esc(p.student_id)}')" class="text-left font-black hover:text-emerald-700 hover:underline" title="O‘quvchi kartasi">${esc(nm(p.full_name))}</button>${b != null ? `<div class="text-[10px] font-bold ${b < 0 ? 'text-rose-500' : 'text-emerald-600'}">balans ${som(b)}</div>` : ''}</td>
        <td class="whitespace-nowrap font-bold">${dlabel(p.due_date)}${p.due_date === t ? ' <span class="text-orange-600">· bugun</span>' : late ? ' <span class="text-rose-600">· o‘tdi</span>' : ''}${p.edu_date_ok === false ? ' <span title="' + esc(p.edu_error || '') + '" class="text-rose-500">⚠️</span>' : p.edu_date_ok ? ' <span title="Edutizimga yozilgan" class="text-emerald-600">🔗</span>' : ''}</td>
        <td class="text-right font-black whitespace-nowrap">${som(p.amount)}${p.kind === 'rest' ? `<div class="text-[10px] font-black text-amber-700" title="Qisman to‘lovdan qolgan qism">🧩 qolgan qism${p.part_paid ? ` · ${som(p.part_paid)} to‘langan` : ''}</div>` : ''}${p.paid_amount ? `<div class="text-[10px] text-emerald-600">+${som(p.paid_amount)}</div>` : ''}</td>
        <td><span class="px-2 py-1 rounded-lg text-[10px] font-black" style="color:${fg};background:${bg}">${ic} ${label}</span></td>
        <td class="text-slate-500 font-bold">${esc(p.by_name || '—')}${p.note ? `<div class="text-[10px] text-slate-400 max-w-[160px] truncate" title="${esc(p.note)}">${esc(p.note)}</div>` : ''}</td>
        <td class="text-right whitespace-nowrap">${p.status === 'pending' || p.status === 'broken' ? `<button onclick="crmEduPromise.open('${esc(p.student_id)}')" class="px-2 py-1 rounded-lg bg-amber-100 text-amber-800 font-black mr-1">🔁</button>${rows.some(r => r.id === p.student_id) ? `<button onclick="crmEduPay.open('${esc(p.student_id)}')" class="px-2 py-1 rounded-lg bg-emerald-600 text-white font-black">💰</button>` : ''}` : ''}</td>
      </tr>`;
    }).join('') || '<tr><td colspan="6" class="py-6 text-center text-slate-400 font-bold">Bu yerda hozircha bo‘sh</td></tr>'}</tbody>
  </table></div>`;
}
let chartObj = null;
function afterDraw() {
  const cv = document.getElementById('ep-chart');
  if (!cv || !window.Chart || !Q.list) return;
  const days = Array.from({ length: 30 }, (_, i) => addDays(i - 29));
  const promised = days.map(d => Q.list.filter(p => p.due_date === d).reduce((a, p) => a + (Number(p.amount) || 0), 0));
  const paid = days.map(d => Q.list.filter(p => p.kept_at && ymd(p.kept_at) === d).reduce((a, p) => a + (Number(p.paid_amount || p.amount) || 0), 0));
  const rate = days.map(d => { const due = Q.list.filter(p => p.due_date <= d && p.status !== 'pending'); const k = due.filter(p => p.status !== 'broken').length; return due.length ? Math.round(k / due.length * 100) : null; });
  chartObj?.destroy?.();
  chartObj = new Chart(cv, {
    data: {
      labels: days.map(dlabel),
      datasets: [
        { type: 'bar', label: 'Va’da qilingan', data: promised, backgroundColor: '#fcd34d', borderRadius: 4, yAxisID: 'y' },
        { type: 'bar', label: 'To‘langan', data: paid, backgroundColor: '#10b981', borderRadius: 4, yAxisID: 'y' },
        { type: 'line', label: 'Bajarilish %', data: rate, borderColor: '#6366f1', backgroundColor: '#6366f1', borderWidth: 2, pointRadius: 0, tension: .35, spanGaps: true, yAxisID: 'p' }
      ]
    },
    options: {
      maintainAspectRatio: false, animation: { duration: 500 }, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { labels: { boxWidth: 10, font: { size: 10, weight: 'bold' } } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${c.dataset.yAxisID === 'p' ? c.raw + '%' : som(c.raw)}` } } },
      scales: { x: { grid: { display: false }, ticks: { font: { size: 9 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } }, y: { grid: { color: '#f1f5f9' }, ticks: { font: { size: 9 }, callback: v => v >= 1e6 ? v / 1e6 + 'M' : v >= 1e3 ? v / 1e3 + 'k' : v } }, p: { position: 'right', min: 0, max: 100, grid: { display: false }, ticks: { font: { size: 9 }, callback: v => v + '%' } } }
    }
  });
}

// ---------- va'da oynasi ----------
function quickDates() {
  const d = new Date(), fri = (5 - d.getDay() + 7) % 7 || 7, eom = ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const seen = new Set();
  return [['Ertaga', addDays(1)], ['3 kun', addDays(3)], ['Juma', addDays(fri)], ['1 hafta', addDays(7)], ['Oy oxiri', eom]]
    .sort((x, y) => x[1].localeCompare(y[1])).filter(([, d]) => !seen.has(d) && seen.add(d));
}
function modalHtml() {
  const c = Q.cur, r = c.row, h = H();
  const by = h.byList ? h.byList(r.brId) : [], cur = h.byCur ? h.byCur(r.brId) : null;
  const prev = latestOf(r.id);
  return `
  <div class="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl">
    <div class="p-5 rounded-t-3xl text-white" style="background:linear-gradient(135deg,#f59e0b,#ea580c)">
      <div class="flex items-start justify-between gap-2"><div><div class="text-[11px] font-black uppercase text-amber-100">🤝 To‘lov va’dasi</div><div class="text-xl font-black mt-0.5">${esc(nm(r.full_name))}</div><div class="text-xs font-bold text-amber-100">${esc(r.brName)} · ${esc(r.groups || 'guruhsiz')}</div></div><button onclick="crmEduPromise.close()" class="w-8 h-8 rounded-xl bg-white/20 font-black">✕</button></div>
      <div class="mt-3 flex items-center gap-3 text-xs font-black"><span class="px-2.5 py-1 rounded-lg bg-white/20">Qarz: ${som(Math.max(0, -r.balance))} so‘m</span><span class="px-2.5 py-1 rounded-lg bg-white/20">+${XP.take} XP hozir · +${XP.kept + XP.onTime} XP bajarilsa</span></div>
    </div>
    <div class="p-5">
      ${prev && prev.status === 'pending' ? `<div class="mb-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800">Oldingi va’da: ${dlabel(prev.due_date)} · ${som(prev.amount)} (${esc(prev.by_name || '')}) — yangisi uning o‘rnini oladi.</div>` : ''}
      ${prev && prev.status === 'broken' ? `<div class="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">❌ Oldingi va’da (${dlabel(prev.due_date)}) buzilgan.</div>` : ''}
      <div class="text-[10px] font-black uppercase text-slate-500">Qachon to‘laydi?</div>
      <div class="flex flex-wrap gap-1.5 mt-1">${quickDates().map(([l, d]) => `<button type="button" onclick="crmEduPromise.setDate('${d}')" class="px-3 py-2 rounded-xl text-xs font-black border ${c.date === d ? 'text-white border-transparent' : 'bg-white border-slate-300'}" ${c.date === d ? 'style="background:#ea580c"' : ''}>${l}<div class="text-[10px] ${c.date === d ? 'text-orange-100' : 'text-slate-400'}">${dlabel(d)}</div></button>`).join('')}
        <input type="date" min="${today()}" value="${esc(c.date || '')}" onchange="crmEduPromise.setDate(this.value)" class="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"></div>
      <label class="block mt-3 text-[10px] font-black uppercase text-slate-500">Summa (so‘m)</label>
      <input id="epp-amt" inputmode="numeric" value="${c.amount ? som(c.amount) : ''}" oninput="crmEduPromise.amt(this)" class="mt-1 w-full px-3 py-2.5 rounded-xl border-2 border-slate-300 text-xl font-black">
      <label class="block mt-3 text-[10px] font-black uppercase text-slate-500">Izoh</label>
      <input value="${esc(c.note)}" oninput="crmEduPromise.note(this.value)" maxlength="200" placeholder="masalan: oylik chiqqanda, otasi to‘laydi" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold">
      <div class="mt-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3 text-xs font-bold"><div class="flex flex-wrap items-center gap-1.5"><span class="text-slate-600">👤 Kim tomondan:</span>
        ${h.accsReady && h.accsReady() ? (by.length ? by.map(a => `<button type="button" onclick="crmEduPromise.setBy('${esc(a.phone)}')" class="px-2.5 py-1 rounded-xl border text-xs font-black ${cur && a.phone === cur.phone ? 'text-white border-transparent' : 'bg-white border-slate-300'}" ${cur && a.phone === cur.phone ? 'style="background:#059669"' : ''}>${cur && a.phone === cur.phone ? '✓ ' : ''}${esc(a.name)}</button>`).join('') : '<span class="text-rose-600">Bu filialga ulangan akkaunt yo‘q</span>') : '<span class="text-slate-400">yuklanmoqda…</span>'}</div></div>
      <label class="mt-3 flex items-center gap-2 text-[11px] font-bold text-slate-600"><input type="checkbox" ${c.writeEdu ? 'checked' : ''} onchange="crmEduPromise.edu(this.checked)"> 📅 Edutizimga <b>“To‘lov sanasi”</b> sifatida ham yozilsin</label>
      <div class="mt-1 text-[11px] text-slate-500 font-semibold">Edutizimda to‘lov tushishi bilan va’da avtomatik <b>✅ bajarildi</b> bo‘ladi (har soatda tekshiriladi).</div>
      <div class="mt-4 flex justify-end gap-2">
        <button onclick="crmEduPromise.close()" class="px-4 py-2.5 rounded-xl bg-slate-100 text-xs font-black">Bekor</button>
        <button onclick="crmEduPromise.save()" ${Q.busy || !c.date ? 'disabled' : ''} class="px-4 py-2.5 rounded-xl text-white text-xs font-black ${c.date ? '' : 'opacity-40'}" style="background:linear-gradient(135deg,#f59e0b,#ea580c)">${Q.busy ? '⏳ Saqlanmoqda…' : '🤝 Va’dani saqlash'}</button>
      </div>
    </div>
  </div>`;
}
function drawModal() {
  let el = document.getElementById('epp-modal');
  if (!Q.cur) { el?.remove(); return; }
  if (!el) {
    document.body.insertAdjacentHTML('beforeend', '<div id="epp-modal" class="fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onclick="if(event.target===this)crmEduPromise.close()"></div>');
    el = document.getElementById('epp-modal');
  }
  el.innerHTML = modalHtml();
}

window.crmEduPromise = {
  load, chip, badge, viewHtml, afterDraw, confetti, quickDates, dlabel,
  filter(k) { Q.filter = k; Q.day = null; window.crmEduPay?.redraw(); },
  day(d) { Q.day = Q.day === d ? null : d; window.crmEduPay?.redraw(); },
  open(id) {
    const row = window.crmEduPay?.find ? crmEduPay.find(id) : (window.crmEduPay?.rows() || []).find(r => r.id === id);
    const prev = latestOf(id);
    const r = row || (prev ? { id, full_name: prev.full_name, brId: prev.branch_id, brName: '', groups: '', balance: -(Number(prev.amount) || 0) } : null);
    if (!r) return;
    Q.cur = { row: r, date: '', amount: r.balance < 0 ? -r.balance : (prev?.amount || 0), note: '', writeEdu: LSg('eppEdu', true) };
    drawModal();
    const h = H(); if (h.accsReady && !h.accsReady()) h.loadAccs().then(() => Q.cur && drawModal());
  },
  close() { if (Q.busy) return; Q.cur = null; drawModal(); },
  setDate(d) { if (!d) return; if (d < today()) return (H().toast || alert)('O‘tgan sana tanlab bo‘lmaydi', '⚠️'); Q.cur.date = d; drawModal(); },
  amt(el) { const v = Number(String(el.value).replace(/\D/g, '')) || 0; Q.cur.amount = v; el.value = v ? som(v) : ''; },
  note(v) { Q.cur.note = v; },
  edu(v) { Q.cur.writeEdu = v; LSs('eppEdu', v); },
  setBy(ph) { H().LS?.set('epBy', ph); drawModal(); },
  async save() {
    const c = Q.cur, h = H(); if (!c || Q.busy) return;
    if (!c.date) return h.toast('Sanani tanlang', '⚠️');
    const by = h.byCur ? h.byCur(c.row.brId) : null;
    if (c.writeEdu && !by) return h.toast('Bu filialga ulangan Edutizim akkaunti yo‘q', '⚠️');
    Q.busy = true; drawModal();
    const res = await h.call({ action: 'promise', branchId: c.row.brId, studentId: c.row.id, fullName: c.row.full_name, dueDate: c.date, amount: c.amount, note: c.note, writeEdu: c.writeEdu, asPhone: by?.phone || undefined, byName: by?.name || 'Admin', dry: !!window.__eduPayDry }).catch(e => ({ ok: false, error: e.message }));
    Q.busy = false;
    if (!res.ok) { drawModal(); return h.toast(res.error || 'Saqlanmadi', '⚠️'); }
    if (res.promise) { Q.list = [res.promise, ...(Q.list || []).filter(p => !(p.student_id === c.row.id && p.status === 'pending'))]; }
    confetti(90);
    h.toast(`🤝 Va’da: ${nm(c.row.full_name)} · ${dlabel(c.date)} · ${som(c.amount)} so‘m · +${XP.take} XP${c.writeEdu ? (res.eduOk ? ' · 🔗 Edutizimga yozildi' : res.dry ? ' · (sinov)' : ' · ⚠️ Edutizimga yozilmadi: ' + (res.eduError || '')) : ''}`, '✅');
    const saved = c.row;
    Q.cur = null; drawModal(); window.crmEduPay?.redraw();
    if (window.__eduDebt?.pendingPromise === saved.id) window.crmEduDebt?.onPromise(saved);
  }
};
