// =========================================================
// 🎯 Qarz undirish tizimi — "Bugungi ish" (CRM → 💰 Moliya)
//   Bosqichlar: joriy (< late kun) · 🟠 kechikkan (late..heavy) · 🔴 og'ir (>= heavy yoki hech to'lamagan)
//   Ro'yxat: bugungi/buzilgan va'dalar → og'ir → kechikkan (katta qarz oldinda)
//   Natijalar: crm_debt_calls; KPI: crm_debt_daily (soatlik sync yozadi)
// =========================================================
const crm = () => window.crm || {};
const H = () => window.crmEduPay?.helpers || {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const som = n => Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ');
const mln = n => (Math.round((Number(n) || 0) / 1e5) / 10).toLocaleString('ru-RU') + ' mln';
const today = () => { const x = new Date(Date.now() + 5 * 3600e3); return x.toISOString().slice(0, 10); };
const OY = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const monthName = () => OY[new Date(Date.now() + 5 * 3600e3).getUTCMonth()];
const nm = s => (window.crmPlainName ? (crmPlainName(s) || s) : s);
const RES = {
  noanswer: { ic: '☎️', t: 'Ko‘tarmadi', cls: 'bg-slate-100 text-slate-700' },
  promise: { ic: '🤝', t: 'Va’da berdi', cls: 'bg-amber-100 text-amber-800' },
  refused: { ic: '❌', t: 'Rad etdi', cls: 'bg-rose-100 text-rose-700' },
  wrong: { ic: '📵', t: 'Raqam xato', cls: 'bg-slate-200 text-slate-600' },
  paid: { ic: '💰', t: 'To‘lov oldi', cls: 'bg-emerald-100 text-emerald-700' }
};
const STG = {
  heavy: { t: 'Og‘ir', ic: '🔴', cls: 'bg-rose-100 text-rose-700' },
  late: { t: 'Kechikkan', ic: '🟠', cls: 'bg-orange-100 text-orange-700' },
  current: { t: 'Joriy', ic: '🟡', cls: 'bg-yellow-50 text-yellow-700' },
  new: { t: 'Yangi — aktiv qilish', ic: '🆕', cls: 'bg-violet-100 text-violet-700' }
};

const D = window.__eduDebt = window.__eduDebt || { calls: null, daily: null, cfg: { late: 30, heavy: 60, min: 50000, big: 200000, target: 15, auto: false }, loading: null, busy: {}, chart: null };

// Moliyachilar ro'yxati va taqsimot — har Moliya ochilganda yangilanadi (rol berilgandan keyin ham ko'rinsin)
async function refreshStaff() {
  const sb = crm().sb; if (!sb || !['admin', 'finance'].includes(crm().role)) return;
  const [fs, as] = await Promise.all([sb.rpc('crm_fin_staff'), sb.from('crm_debt_assign').select('student_id,who').limit(10000)]);
  if (fs?.error || as?.error) return;
  D.staff = (fs.data || []).map(x => x.full_name).filter(Boolean);
  D.assign = new Map((as.data || []).map(x => [x.student_id, x.who]));
  if (crm().role === 'finance') D.who = crm().profile?.full_name || '';
  else if (D.who && !D.staff.includes(D.who)) D.who = '';
  window.crmEduPay?.redraw();
}
async function load(force = false) {
  const sb = crm().sb; if (!sb || !['admin', 'finance'].includes(crm().role)) return;
  if (D.calls && !force) { refreshStaff().catch(() => {}); return; }
  if (D.loading) return D.loading;
  const since = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
  D.loading = Promise.all([
    sb.from('crm_debt_calls').select('*').gte('day', since).order('created_at', { ascending: false }).limit(5000),
    sb.from('crm_debt_daily').select('*').gte('day', since).order('day', { ascending: true }).limit(500),
    sb.from('crm_settings').select('key,value').in('key', ['debtStages', 'debtDailyTarget', 'teacherDebtAuto', 'debtDayGoal']).limit(10),
    sb.rpc('crm_edu_month_left'),
    sb.from('crm_edu_payments').select('student_id,branch_id,amount,by_name,created_at').gte('created_at', new Date(new Date(today() + 'T00:00:00Z').getTime() - 5 * 3600e3).toISOString()).limit(2000),
    sb.rpc('crm_fin_staff'),
    sb.from('crm_debt_assign').select('student_id,who').limit(10000),
    sb.from('crm_edu_must').select('student_id,left_sum').limit(10000),
    sb.rpc('crm_edu_soon_zero', { p_days: 5 })
  ]).then(([c, d, s, ml, pay, fs, as, mu, sz]) => {
    // 🔔 Balansi 5 kunda tugaydiganlar
    D.soon = new Map((sz?.data || []).map(x => [x.student_id, { zero_day: x.zero_day, need: Number(x.need) || 0 }]));
    // Edutizimdagi "To'lanish kerak" uchun qolgan darslar summasi (soatlik + har to'lovdan keyin yangilanadi)
    D.must = new Map((mu?.data || []).map(x => [x.student_id, Number(x.left_sum) || 0]));
    D.staff = (fs?.data || []).map(x => x.full_name).filter(Boolean);
    D.assign = new Map((as?.data || []).map(x => [x.student_id, x.who]));
    if (D.who == null) D.who = crm().role === 'finance' && D.staff.includes(crm().profile?.full_name) ? crm().profile.full_name : '';
    D.payToday = pay?.data || [];
    D.left = new Map((ml?.data || []).map(x => [x.student_id, Number(x.left_sum) || 0]));
    D.calls = c.data || []; D.daily = d.data || [];
    const kv = Object.fromEntries((s.data || []).map(r => [r.key, r.value]));
    D.cfg = { late: Number(kv.debtStages?.late) || 30, heavy: Number(kv.debtStages?.heavy) || 60, min: kv.debtStages?.min != null ? Number(kv.debtStages.min) : 50000, big: Number(kv.debtStages?.big) || 200000, target: Number(kv.debtDailyTarget) || 15, auto: kv.teacherDebtAuto === true };
    D.goal = kv.debtDayGoal && typeof kv.debtDayGoal === 'object' ? kv.debtDayGoal : { default: null, days: {} };
    D.loading = null;
  }).catch(() => { D.calls = D.calls || []; D.daily = D.daily || []; D.loading = null; });
  return D.loading;
}

// ---------- bosqich ----------
function daysSince(t) { return t ? Math.floor((Date.now() - new Date(t).getTime()) / 864e5) : null; }
function stageOf(r) {
  if (!(r.balance < 0)) return '';
  if (-r.balance < (D.cfg.min || 0)) return 'current';
  const d = daysSince(r.lastPaid);
  if (d == null || d >= D.cfg.heavy) return 'heavy';
  if (d >= D.cfg.late) return 'late';
  return 'current';
}
// Oy oxirigacha to'lashi kerak: qarz + oyning qolgan darslari (pay_plan narxi bilan) − musbat balans. Narx noma'lum bo'lsa null.
function dueOf(r) {
  if (!D.left && !D.must) return null;
  const l = D.must?.has(r.id) ? D.must.get(r.id) : D.left?.get(r.id);
  if (l == null) return r.balance < 0 ? -r.balance : null;
  return Math.max(0, l - r.balance);
}
const hasPlan = r => !!(D.must?.has(r.id) || D.left?.has(r.id));
const lastCall = id => (D.calls || []).find(c => c.student_id === id);
const promsOf = () => window.__eduProm?.list || [];

// 👥 Teng taqsimlash: har bir o'quvchi bitta moliyachiga (soni teng, keyin qarz summasi bo'yicha muvozanat). Barqaror — jadvalda saqlanadi.
// list — o'quvchi satrlari (r). Biriktirilmaganlar eng kam yuklangan moliyachiga beriladi.
function ensureAssign(list) {
  const S = D.staff || []; if (S.length < 2 || !D.assign) return;
  const load = Object.fromEntries(S.map(n => [n, { c: 0, s: 0 }]));
  const need = [];
  for (const r of list) { const w = D.assign.get(r.id); if (w && load[w]) { load[w].c++; load[w].s += Math.max(0, -r.balance); } else need.push(r); }
  if (!need.length) return;
  need.sort((a, b) => a.balance - b.balance);
  const rows = [];
  for (const r of need) {
    const w = [...S].sort((a, b) => (load[a].c - load[b].c) || (load[a].s - load[b].s))[0];
    load[w].c++; load[w].s += Math.max(0, -r.balance); D.assign.set(r.id, w);
    rows.push({ student_id: r.id, who: w, branch_id: r.brId });
  }
  // Ikki moliyachi bir vaqtda ochsa — birinchi yozilgani qoladi, keyin jadvaldan qayta o'qiladi
  crm().sb.from('crm_debt_assign').upsert(rows, { onConflict: 'student_id', ignoreDuplicates: true })
    .then(() => crm().sb.from('crm_debt_assign').select('student_id,who').in('student_id', rows.map(r => r.student_id)))
    .then(r => { (r?.data || []).forEach(x => D.assign.set(x.student_id, x.who)); window.crmEduPay?.redraw(); }, () => {});
}
const whoOf = id => D.assign?.get(id) || '';
// Moliyadagi barcha o'quvchilar (aktiv + yangi) — teng bo'lish shu ro'yxat bo'yicha
const allRows = () => [...(window.crmEduPay?.rows() || []), ...(window.crmEduPay?.newRows?.() || [])];
const isSplit = () => (D.staff || []).length >= 2 && !!D.assign;
const curWho = () => isSplit() ? (crm().role === 'finance' ? (crm().profile?.full_name || D.who || '') : (D.who || '')) : '';
// 👥 chiplar qatori: rows — joriy filial ro'yxati; doneOf(r) — bugun ishlanganmi (ixtiyoriy)
function whoBarHtml(rows, doneOf) {
  if (!isSplit()) return crm().role === 'admin' && D.staff ? `<div class="mt-2 text-[11px] font-bold text-slate-500 px-3 py-2 rounded-xl bg-slate-50 border border-dashed border-slate-300">👥 Teng taqsimlash: kamida 2 ta 💰 Moliyachi kerak (hozir ${D.staff.length} ta) — 👥 Xodimlar bo‘limida rol bering</div>` : '';
  const chip = (on, label, js) => `<button onclick="${js}" class="px-3 py-1.5 rounded-xl text-xs font-black border ${on ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}">${label}</button>`;
  const who = curWho(), cnt = n => { const mine = rows.filter(r => whoOf(r.id) === n), left = doneOf ? mine.filter(r => !doneOf(r)).length : mine.length; return `${mine.length}${left !== mine.length ? ` (qoldi ${left})` : ''}`; };
  if (crm().role === 'finance') return `<div class="flex flex-wrap items-center gap-2 mt-2"><span class="text-[11px] font-black text-slate-500">👥 Teng taqsimlangan:</span><span class="px-3 py-1.5 rounded-xl text-xs font-black bg-slate-900 text-white">👤 Siz: ${cnt(who)} ta o‘quvchi</span><span class="text-[10px] font-bold text-slate-400">qidiruvda hamma o‘quvchi chiqadi</span></div>`;
  return `<div class="flex flex-wrap items-center gap-2 mt-2"><span class="text-[11px] font-black text-slate-500">👥 Teng taqsimlangan:</span>
    ${chip(!who, `Hammasi · ${rows.length}`, "crmEduDebt.setWho('')")}
    ${D.staff.map((n, i) => chip(who === n, `👤 ${esc(n)} · ${cnt(n)}`, `crmEduDebt.setWho(${i})`)).join('')}
    ${crm().role === 'admin' ? `<button onclick="crmEduDebt.rebalance()" class="px-3 py-1.5 rounded-xl text-xs font-black bg-slate-100 text-slate-700">⚖️ Qayta teng bo‘lish</button>` : ''}</div>`;
}
function workList() {
  const rows = window.crmEduPay?.rows() || [], br = window.__eduPay?.br || '', td = today();
  const pmap = new Map();
  promsOf().forEach(p => { if ((p.status === 'pending' && p.due_date <= td) || p.status === 'broken') if (!pmap.has(p.student_id)) pmap.set(p.student_id, p); });
  const out = [];
  for (const r of rows) {
    if (br && r.brId !== br) continue;
    if (!(r.balance < 0)) continue;
    const stage = stageOf(r), p = pmap.get(r.id);
    if (!p && stage !== 'late' && stage !== 'heavy') continue;
    const lc = lastCall(r.id);
    const doneToday = lc && lc.day === td && !(lc.result === 'noanswer' && Date.now() - new Date(lc.created_at).getTime() > 3 * 3600e3);
    const prio = p ? 0 : stage === 'heavy' ? 1 : 2;
    out.push({ r, stage, p, lc, doneToday, prio, days: daysSince(r.lastPaid) });
  }
  // 🆕 Yangi o'quvchilar (guruhga qo'shilgan, hali aktiv emas) — va'dalardan keyin
  for (const r of (window.crmEduPay?.newRows?.() || [])) {
    if (br && r.brId !== br) continue;
    const lc = lastCall(r.id), p = pmap.get(r.id);
    const doneToday = lc && lc.day === td && !(lc.result === 'noanswer' && Date.now() - new Date(lc.created_at).getTime() > 3 * 3600e3);
    out.push({ r, stage: 'new', p, lc, doneToday, prio: p ? 0 : 0.5, days: daysSince(r.lastPaid), isNew: true });
  }
  ensureAssign(allRows());
  out.forEach(x => { x.who = whoOf(x.r.id); });
  return out.sort((a, b) => (a.doneToday - b.doneToday) || (a.prio - b.prio) || (a.r.balance - b.r.balance));
}

// ---------- KPI ----------
function kpi() {
  const br = window.__eduPay?.br || '';
  const rows = (D.daily || []).filter(x => x.branch_id === br);
  const cur = rows[rows.length - 1];
  const wk = rows.filter(x => x.day <= new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)).pop();
  const live = workList().filter(x => x.stage === 'late' || x.stage === 'heavy');
  const cnt = live.length, sum = live.reduce((a, x) => a - x.r.balance, 0);
  const prevCnt = wk ? wk.late_cnt + wk.heavy_cnt : null, prevSum = wk ? Number(wk.late_sum) + Number(wk.heavy_sum) : null;
  const due = live.reduce((a, x) => a + (dueOf(x.r) || 0), 0);
  return { rows, cur, cnt, sum, due, prevCnt, prevSum, heavy: live.filter(x => x.stage === 'heavy').length };
}
function weekCalls() {
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), br = window.__eduPay?.br || '';
  const c = (D.calls || []).filter(x => x.day >= since && (!br || x.branch_id === br));
  const by = {}; c.forEach(x => { by[x.result] = (by[x.result] || 0) + 1; });
  const pr = promsOf().filter(p => p.created_at >= since && (!br || p.branch_id === br));
  const closed = pr.filter(p => ['kept', 'late', 'broken'].includes(p.status));
  const ok = closed.filter(p => p.status !== 'broken').length;
  return { n: c.length, by, promRate: closed.length ? Math.round(ok * 100 / closed.length) : null };
}

// ---------- 🎯 kunlik yig'ish maqsadi ----------
// Taklif: oy oxirigacha yig'ilishi kerak summa ÷ qolgan ish kunlari (yakshanbasiz, bugun ham)
function workDaysLeft() {
  const n = new Date(Date.now() + 5 * 3600e3), y = n.getUTCFullYear(), m = n.getUTCMonth(), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  let k = 0; for (let d = n.getUTCDate(); d <= last; d++) if (new Date(Date.UTC(y, m, d)).getUTCDay() !== 0) k++;
  return Math.max(1, k);
}
// 🏁 Muddatli maqsad: masalan 20-dekabrgacha "to'lanishi kerak" summasining 90% yopilsin
function wdBetween(a, b) { let k = 0; const x = new Date(a + 'T12:00:00'), e = new Date(b + 'T12:00:00'); while (x <= e) { if (x.getDay() !== 0) k++; x.setDate(x.getDate() + 1); } return Math.max(1, k); }
function deadlineInfo(who) {
  const dl = D.goal?.deadline, td = today();
  if (!dl?.date || dl.date < td || !D.calls) return null;
  const br = window.__eduPay?.br || '';
  const base = Number(dl.base?.[br] ?? dl.base?.['']) || 0; if (!base) return null;
  const all = (window.crmEduPay?.rows() || []).filter(r => !br || r.brId === br);
  const pct = Number(dl.pct) || 90, days = wdBetween(td, dl.date), keep = (1 - pct / 100) * base;
  const owedAll = all.reduce((a, r) => a + (dueOf(r) || 0), 0);
  const needAll = Math.max(0, owedAll - keep);
  const rows = who ? all.filter(r => whoOf(r.id) === who) : all;
  const owed = who ? rows.reduce((a, r) => a + (dueOf(r) || 0), 0) : owedAll;
  const need = who ? (owedAll ? needAll * owed / owedAll : 0) : needAll;
  const debt = rows.map(r => ({ r, d: dueOf(r) || 0 })).filter(x => x.d > 0).sort((a, b) => b.d - a.d);
  let acc = 0, nMin = 0; for (const x of debt) { if (acc >= need) break; acc += x.d; nMin++; }
  const avg = debt.length ? owed / debt.length : 0, nAvg = avg ? Math.min(debt.length, Math.ceil(need / avg)) : 0;
  const n0 = all.length, closed = all.filter(r => (dueOf(r) || 0) <= 0).length, needStud = Math.max(0, Math.ceil(pct / 100 * n0) - closed);
  const ppl = (D.staff || []).length || 1;
  const per = (D.staff || []).map(n => { const mine = all.filter(r => whoOf(r.id) === n), o = mine.reduce((a, r) => a + (dueOf(r) || 0), 0), nd = owedAll ? needAll * o / owedAll : 0;
    const dd = mine.map(r => dueOf(r) || 0).filter(v => v > 0).sort((a, b) => b - a); let s2 = 0, k = 0; for (const v of dd) { if (s2 >= nd) break; s2 += v; k++; }
    return { name: n, owed: o, need: nd, perDay: nd / days, nMin: k, debtors: dd.length }; });
  return { pct, date: dl.date, base, owed: owedAll, closedPct: Math.max(0, (base - owedAll) * 100 / base), need, needAll, days, perDay: need / days, perPerson: needAll / days / ppl, ppl,
    nMin, nAvg, debtors: debt.length, targetIds: new Set(debt.slice(0, nMin).map(x => x.r.id)), n0, closed, needStud, per, who: who || '' };
}
function deadlineHtml() {
  const who = curWho(), x = deadlineInfo(who), A = who ? deadlineInfo() : x; if (!A) return '';
  const dd = new Date(A.date + 'T12:00:00'), dTxt = `${dd.getDate()}-${monthName ? ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][dd.getMonth()] : ''}`;
  const cp = Math.min(100, A.closedPct), done = A.needAll <= 0;
  const box = (v, l, c = 'text-white') => `<div class="rounded-2xl bg-white/10 p-2.5"><div class="text-xl font-black ${c}">${v}</div><div class="text-[10px] font-bold text-indigo-100">${l}</div></div>`;
  return `<div class="rounded-3xl p-4 mb-3 text-white" style="background:linear-gradient(135deg,#1e1b4b,#4338ca)">
    <div class="flex items-start justify-between gap-3 flex-wrap">
      <div><div class="text-[10px] font-black uppercase tracking-wider text-indigo-200">🏁 Muddatli maqsad</div>
        <div class="text-lg font-black mt-0.5">${dTxt}gacha ${A.pct}% yopish</div>
        <div class="text-[11px] font-bold text-indigo-100">Boshlang‘ich “to‘lanishi kerak”: ${mln(A.base)} · hozir qoldi: ${mln(A.owed)}</div></div>
      <div class="text-right"><div class="text-4xl font-black ${done ? 'text-emerald-300' : ''}">${A.closedPct.toFixed(1)}%</div><div class="text-[10px] font-black text-indigo-200">yopildi · ${A.days} ish kuni qoldi</div>
        ${crm().role === 'admin' ? `<button onclick="crmEduDebt.setDeadline()" class="mt-1 px-3 py-1.5 rounded-xl bg-white text-indigo-800 text-xs font-black">✏️ O‘zgartirish</button>` : ''}</div>
    </div>
    <div class="relative h-3.5 rounded-full bg-white/15 mt-2 overflow-hidden"><div class="h-full rounded-full" style="width:${cp}%;background:linear-gradient(90deg,#34d399,#a7f3d0)"></div><div class="absolute top-0 bottom-0 w-0.5 bg-amber-300" style="left:${A.pct}%"></div></div>
    <div class="flex justify-between text-[10px] font-black text-indigo-200 mt-0.5"><span>0%</span><span style="margin-left:${A.pct - 8}%">🎯 ${A.pct}%</span><span>100%</span></div>
    ${done ? '<div class="mt-2 text-sm font-black text-emerald-300">🏆 Maqsadga yetildi!</div>' : `
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
      ${box(mln(A.needAll), 'yana yig‘ish kerak')}
      ${box(mln(A.needAll / A.days), 'kuniga kerak (jamoa)', 'text-amber-300')}
      ${box(`${A.nMin} ta`, 'kamida shuncha o‘quvchi to‘liq yopsin (eng kattalaridan)')}
      ${box(`${A.needStud} ta`, `o‘quvchi soni bo‘yicha ${A.pct}% uchun (hozir ${A.closed}/${A.n0} yopgan)`)}
    </div>
    <div class="text-[11px] font-bold text-indigo-100 mt-2">📊 O‘rtacha qarz (${som(A.debtors ? A.owed / A.debtors : 0)}) bilan hisoblasa ≈ <b class="text-white">${A.nAvg} ta</b> o‘quvchi yopishi kerak · jami ${A.debtors} ta to‘lashi kerak bo‘lgan o‘quvchi</div>
    ${A.per.length ? `<div class="grid sm:grid-cols-2 gap-2 mt-3">${A.per.map(p => `<div class="rounded-2xl p-2.5 ${p.name === who ? 'bg-amber-300/25 ring-2 ring-amber-300' : 'bg-white/10'}"><div class="text-xs font-black">👤 ${esc(p.name)}${p.name === who ? ' (siz)' : ''}</div>
      <div class="text-[11px] font-bold text-indigo-100">Yana <b class="text-white">${mln(p.need)}</b> · kuniga <b class="text-amber-300">${mln(p.perDay)}</b> · kamida <b class="text-white">${p.nMin} ta</b> o‘quvchi (${p.debtors} tadan)</div></div>`).join('')}</div>` : ''}
    <button onclick="crmEduPay.setCat('target')" class="mt-3 px-3 py-2 rounded-xl bg-amber-300 text-indigo-950 text-xs font-black">🎯 ${who ? 'Mening' : 'Yopilishi kerak bo‘lgan'} ${x ? x.nMin : A.nMin} ta o‘quvchini ko‘rsatish →</button>`}
  </div>`;
}
function goalInfo() {
  const br = window.__eduPay?.br || '', td = today();
  const rows = (window.crmEduPay?.rows() || []).filter(r => !br || r.brId === br);
  const need = rows.reduce((a, r) => a + (dueOf(r) || 0), 0);
  const days = workDaysLeft();
  const dli = deadlineInfo();
  const suggest = Math.ceil(Math.max(need / days, dli ? dli.needAll / dli.days : 0) / 50000) * 50000;
  const set = Number(D.goal?.days?.[td]) || Number(D.goal?.default) || 0;
  const goal = set || suggest;
  const ids = new Set(rows.map(r => r.id));
  const pays = (D.payToday || []).filter(p => !br || p.branch_id === br || ids.has(p.student_id));
  const got = pays.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const since = Date.now() - 14 * 864e5;
  const ppl = (D.staff || []).length || new Set((window.__finGame?.pays || []).filter(p => p.by_name && new Date(p.created_at).getTime() > since && (!br || p.branch_id === br)).map(p => p.by_name)).size || 1;
  const personSet = Number(D.goal?.person) || 0;
  const person = personSet || Math.ceil(goal / ppl / 50000) * 50000;
  return { dl: dli, goal, set: !!set, isDay: !!Number(D.goal?.days?.[td]), suggest, need, days, got, n: pays.length, pct: goal ? Math.min(100, Math.round(got * 100 / goal)) : 0, person, personSet: !!personSet, ppl };
}
function goalHtml() {
  if (!D.calls) return '';
  const g = goalInfo(), td = today(), br = window.__eduPay?.br || '', admin = crm().role === 'admin';
  const callsN = (D.calls || []).filter(c => c.day === td && (!br || c.branch_id === br)).length, cPct = Math.min(100, Math.round(callsN * 100 / (D.cfg.target || 1)));
  const left = Math.max(0, g.goal - g.got);
  const bar = (pct, grad) => `<div class="h-3 rounded-full bg-white/15 mt-1.5 overflow-hidden"><div class="h-full rounded-full transition-all" style="width:${pct}%;background:${grad}"></div></div>`;
  return deadlineHtml() + `
  <div class="rounded-3xl p-4 mb-3 text-white" style="background:linear-gradient(135deg,#064e3b,#047857)">
    <div class="flex items-start justify-between gap-3 flex-wrap">
      <div>
        <div class="text-[10px] font-black uppercase tracking-wider text-emerald-200">🎯 Bugungi maqsad</div>
        <div class="flex items-end gap-2 mt-1"><span class="text-3xl font-black">${som(g.got)}</span><span class="pb-1 text-sm font-black text-emerald-200">/ ${som(g.goal)} so‘m</span></div>
        <div class="text-[11px] font-bold text-emerald-100 mt-0.5">${g.got >= g.goal && g.goal ? '🏆 Maqsad bajarildi!' : `Yana <b class="text-white">${som(left)}</b> so‘m · bugun ${g.n} ta to‘lov`}</div>
      </div>
      <div class="text-right">
        <div class="text-4xl font-black ${g.pct >= 100 ? 'text-amber-300' : ''}">${g.pct}%</div>
        ${admin ? `<button onclick="crmEduDebt.setGoal()" class="mt-1 px-3 py-1.5 rounded-xl bg-white text-emerald-800 text-xs font-black">✏️ Maqsadni belgilash</button>` : ''}
      </div>
    </div>
    ${bar(g.pct, 'linear-gradient(90deg,#fbbf24,#fde68a)')}
    <div class="grid sm:grid-cols-2 gap-3 mt-3">
      <div class="rounded-2xl bg-white/10 p-3">
        <div class="flex justify-between text-[11px] font-black"><span>☎️ Qo‘ng‘iroqlar</span><span>${callsN} / ${D.cfg.target}</span></div>
        ${bar(cPct, 'linear-gradient(90deg,#38bdf8,#a5f3fc)')}
      </div>
      <div class="rounded-2xl bg-white/10 p-3 text-[11px] font-bold text-emerald-50">
        ${g.set ? `${g.isDay ? 'Bugun uchun belgilangan' : 'Doimiy maqsad'} · ` : '🤖 Avtomatik · '}taklif: <b class="text-white">${som(g.suggest)}</b>/kun
        <div class="text-emerald-200 mt-0.5">${g.dl ? `🏁 ${g.dl.pct}% uchun ${mln(g.dl.needAll)} ÷ ${g.dl.days} ish kuni` : `${monthName()} oxirigacha ${mln(g.need)} ÷ ${g.days} ish kuni`} (yakshanbasiz)</div>
        <div class="mt-1">👤 Xodim maqsadi: <b class="text-white">${som(g.person)}</b>/kun <span class="text-emerald-200">· 🔥 streak uchun${g.personSet ? '' : ` (avto: ${g.ppl} xodimga bo‘lingan)`}</span></div>
      </div>
    </div>
  </div>`;
}

function viewHtml() {
  if (!D.calls) return '<div class="text-sm font-bold text-slate-500">⏳ Yuklanmoqda…</div>';
  const td = today(), me = window.crmFinGame?.me ? crmFinGame.me() : '';
  const all = workList(), k = kpi(), w = weekCalls();
  const who = curWho();
  const list = who ? all.filter(x => x.who === who) : all;
  const br = window.__eduPay?.br || '';
  const doneN = (D.calls || []).filter(c => c.day === td && (!br || c.branch_id === br) && (!who || c.by_name === who)).length;
  const pct = Math.min(100, Math.round(doneN * 100 / (D.cfg.target || 1)));
  const diff = (a, b, f) => b == null ? '' : a === b ? `<span class="text-slate-400">= o‘tgan hafta</span>` : `<span class="${a < b ? 'text-emerald-600' : 'text-rose-600'}">${a < b ? '▼' : '▲'} ${f(Math.abs(a - b))} o‘tgan haftaga nisbatan</span>`;
  const branches = [...new Map((window.crmEduPay?.rows() || []).map(r => [r.brId, r.brName])).entries()].filter(([id]) => id);
  const chip = (on, label, js) => `<button onclick="${js}" class="px-3 py-1.5 rounded-xl text-xs font-black border ${on ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}">${label}</button>`;
  const todo = list.filter(x => !x.doneToday);
  return goalHtml() + `
  <div class="grid lg:grid-cols-3 gap-3">
    <div class="lg:col-span-1 rounded-3xl p-4 text-white" style="background:linear-gradient(135deg,#14213D,#22345C)">
      <div class="text-[10px] font-black uppercase tracking-wider text-orange-300">Asosiy ko‘rsatkich</div>
      <div class="text-xs font-bold text-slate-300 mt-1">${D.cfg.late}+ kun to‘lamagan qarzdorlar</div>
      <div class="flex items-end gap-3 mt-1"><div class="text-5xl font-black">${k.cnt}</div><div class="pb-1.5 text-lg font-black text-orange-300">${mln(k.sum)}</div></div>
      <div class="text-[11px] font-bold mt-1">${diff(k.cnt, k.prevCnt, v => v + ' kishi')}</div>
      ${D.left ? `<div class="mt-2 px-3 py-2 rounded-xl bg-white/10 text-[11px] font-bold">📅 Shulardan yig‘ish kerak (Edutizim “To‘lanish kerak”): <b class="text-emerald-300 text-sm">${mln(k.due)}</b></div>` : ''}
      <div class="flex gap-2 mt-3 text-[11px] font-black"><span class="px-2 py-1 rounded-lg bg-rose-500/20 text-rose-200">🔴 Og‘ir: ${k.heavy}</span><span class="px-2 py-1 rounded-lg bg-orange-500/20 text-orange-200">🟠 Kechikkan: ${k.cnt - k.heavy}</span></div>
      <div class="grid grid-cols-3 gap-2 mt-3 text-center">
        <div class="rounded-xl bg-white/10 p-2"><div class="text-lg font-black">${w.n}</div><div class="text-[9px] font-bold text-slate-300">qo‘ng‘iroq / hafta</div></div>
        <div class="rounded-xl bg-white/10 p-2"><div class="text-lg font-black">${w.by.promise || 0}</div><div class="text-[9px] font-bold text-slate-300">va’da olindi</div></div>
        <div class="rounded-xl bg-white/10 p-2"><div class="text-lg font-black">${w.promRate == null ? '—' : w.promRate + '%'}</div><div class="text-[9px] font-bold text-slate-300">va’da bajarildi</div></div>
      </div>
    </div>
    <div class="lg:col-span-2 rounded-3xl border border-slate-200 bg-white p-4">
      <div class="flex items-center justify-between"><div class="text-xs font-black text-slate-700">📉 Kechikkan + og‘ir qarz, 30 kun</div><div class="text-[10px] font-bold text-slate-400">${k.rows.length ? 'har soatda yangilanadi' : 'ma’lumot bugundan yig‘ila boshlaydi'}</div></div>
      <div class="h-[170px] mt-2"><canvas id="ed-chart"></canvas></div>
    </div>
  </div>

  <div class="mt-4 rounded-3xl border border-slate-200 bg-white p-4">
    <div class="flex items-center justify-between gap-3 flex-wrap">
      <div><div class="text-lg font-black text-slate-900">🎯 Bugungi ish</div><div class="text-[11px] font-bold text-slate-500">Avval va’dasi bugun/buzilganlar, keyin 🆕 yangi o‘quvchilar, keyin 🔴 og‘ir, keyin 🟠 kechikkan. Natija bosilgach qator pastga tushadi.</div></div>
      <div class="min-w-[220px]"><div class="flex justify-between text-[11px] font-black"><span>Bugun: ${doneN} / ${D.cfg.target} qo‘ng‘iroq</span><span class="${pct >= 100 ? 'text-emerald-600' : 'text-slate-500'}">${pct >= 100 ? '🏆 Bajarildi' : pct + '%'}</span></div>
        <div class="h-3 rounded-full bg-slate-100 mt-1 overflow-hidden"><div class="h-full rounded-full" style="width:${pct}%;background:linear-gradient(90deg,#f59e0b,#10b981)"></div></div></div>
    </div>
    <div class="flex flex-wrap items-center gap-2 mt-3">${branches.length > 1 ? chip(!br, 'Hammasi', "crmEduPay.setBr('')") + branches.map(([id, n]) => chip(br === id, esc(n), `crmEduPay.setBr('${esc(id)}')`)).join('') : `<span class="px-3 py-1.5 rounded-xl text-xs font-black bg-slate-900 text-white">🏢 ${esc(branches[0]?.[1] || '')}</span>`}
      <span class="ml-auto text-[11px] font-bold text-slate-500">Qoldi: <b class="text-slate-900">${todo.length}</b> · jami ro‘yxatda ${list.length}${me ? ` · 👤 ${esc(me)}` : ''}</span></div>
    ${(() => { const dn = new Map(all.map(x => [x.r.id, x.doneToday])); return whoBarHtml(all.map(x => x.r), r => dn.get(r.id)); })()}
    <div class="mt-3 space-y-2">
      ${list.slice(0, 120).map(x => rowHtml(x)).join('') || '<div class="py-8 text-center text-slate-400 font-bold">🎉 Bugun qo‘ng‘iroq qilinadigan kechikkan qarzdor yo‘q</div>'}
    </div>
  </div>
  ${crm().role === 'admin' ? settingsHtml() : ''}`;
}
function rowHtml(x) {
  const r = x.r, s = STG[x.stage] || STG.current, lc = x.lc, busy = D.busy[r.id];
  const btn = (k, extra = '') => `<button ${busy ? 'disabled' : ''} onclick="crmEduDebt.mark('${esc(r.id)}','${k}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-black ${RES[k].cls} ${extra}">${RES[k].ic} ${RES[k].t}</button>`;
  return `<div class="flex flex-wrap items-center gap-2 p-3 rounded-2xl border ${x.doneToday ? 'border-slate-100 bg-slate-50 opacity-60' : x.p ? 'border-amber-300 bg-amber-50/60' : x.stage === 'heavy' ? 'border-rose-200 bg-white' : 'border-slate-200 bg-white'}">
    <div class="min-w-[220px] flex-1">
      <div class="flex items-center gap-2 flex-wrap"><button onclick="crmEduPay.card('${esc(r.id)}')" class="text-left font-black text-sm text-slate-900 hover:text-emerald-700 hover:underline" title="O‘quvchi kartasi">${esc(nm(r.full_name))}</button><span class="px-2 py-0.5 rounded-md text-[10px] font-black ${s.cls}">${s.ic} ${s.t}</span>${window.crmWrongPhone ? crmWrongPhone.chip(r.id) : ''}${x.who ? (crm().role === 'admin' ? `<button onclick="crmEduDebt.moveTo('${esc(r.id)}')" title="Boshqa moliyachiga o‘tkazish" class="px-2 py-0.5 rounded-md text-[10px] font-black bg-slate-100 text-slate-600">👤 ${esc(x.who)} ↔</button>` : `<span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-slate-100 text-slate-600">👤 ${esc(x.who)}</span>`) : ''}
        ${x.p ? `<span class="px-2 py-0.5 rounded-md text-[10px] font-black ${x.p.status === 'broken' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'}">${x.p.status === 'broken' ? '❌ Va’da buzildi' : '📅 Va’da bugun'} · ${som(x.p.amount)}</span>` : ''}</div>
      <div class="text-[11px] font-bold text-slate-500 mt-0.5">${esc(r.brName)} · ${esc(r.groups || 'guruhsiz')} · <a href="tel:${esc(String(r.phone || '').replace(/[^\d+]/g, ''))}" class="text-sky-700 underline">${esc(r.phone || '—')}</a></div>
      <div class="text-[11px] font-bold mt-0.5">${x.isNew ? `<span class="text-violet-700">${r.balance > 0 ? `✅ to‘lagan ${som(r.balance)} — Edutizimda aktiv qiling` : r.balance < 0 ? `Qarz ${som(-r.balance)}` : 'to‘lov qilmagan'} · ${esc(window.crmEduPay?.newAgo?.(r) || '')}</span> · ` : `<span class="text-rose-600">Qarz ${som(-r.balance)}</span> · `}${(() => { const d = dueOf(r); return d != null && hasPlan(r) ? `<span class="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700">📅 To‘lanishi kerak: ${som(d)}</span> · ` : ''; })()}<span class="text-slate-500">${x.days == null ? 'hech to‘lamagan' : `oxirgi to‘lov ${x.days} kun oldin`}</span>${lc ? ` · <span class="text-slate-400">oxirgi: ${RES[lc.result]?.ic || ''} ${RES[lc.result]?.t || lc.result} (${lc.day === today() ? 'bugun' : lc.day.slice(5).split('-').reverse().join('.')}, ${esc(lc.by_name || '')})</span>` : ''}</div>
    </div>
    <div class="flex flex-wrap gap-1.5">
      ${btn('noanswer')}
      <button ${busy ? 'disabled' : ''} onclick="crmEduDebt.promise('${esc(r.id)}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-amber-500 text-white">🤝 Va’da</button>
      ${btn('refused')}${window.crmWrongPhone ? `<button ${busy ? 'disabled' : ''} onclick="crmWrongPhone.open('${esc(r.id)}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-black ${RES.wrong.cls}">${RES.wrong.ic} ${RES.wrong.t}</button>` : btn('wrong')}
      ${window.crmEduSms ? `<button onclick="crmEduSms.open('${esc(r.id)}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-sky-600 text-white" title="Ota-onaga shaxsiy SMS">📩 SMS</button>` : ''}
      <button onclick="crmEduPay.open('${esc(r.id)}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-emerald-600 text-white">💰 To‘lov</button>
    </div>
  </div>`;
}
function settingsHtml() {
  const c = D.cfg;
  return `<details class="mt-4 rounded-3xl border border-slate-200 bg-white p-4"><summary class="text-sm font-black text-slate-800 cursor-pointer">⚙️ Qarz tizimi sozlamalari (admin)</summary>
    <div class="grid sm:grid-cols-4 gap-3 mt-3 text-xs font-bold">
      <label>🟠 Kechikkan, kundan<input id="ed-late" type="number" min="7" max="120" value="${c.late}" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300"></label>
      <label>🔴 Og‘ir, kundan<input id="ed-heavy" type="number" min="14" max="365" value="${c.heavy}" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300"></label>
      <label>🔴 Katta qarzdor chegarasi (so‘m)<input id="ed-big" type="number" min="0" step="10000" value="${c.big}" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300"></label>
      <label>💵 Eng kam qarz (undan kami — joriy)<input id="ed-min" type="number" min="0" step="10000" value="${c.min}" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300"></label>
      <label>🎯 Kunlik qo‘ng‘iroq maqsadi<input id="ed-target" type="number" min="1" max="200" value="${c.target}" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300"></label>
    </div>
    <button onclick="crmEduDebt.saveCfg()" class="mt-3 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-black">💾 Saqlash</button>
    <div class="mt-4 pt-4 border-t border-slate-100">
      <div class="text-sm font-black">👩‍🏫 O‘qituvchilarga haftalik ro‘yxat</div>
      <div class="text-[11px] font-bold text-slate-500 mt-1">Har dushanba 09:30 da har o‘qituvchiga faqat o‘z guruhidagi kechikkan qarzdorlar (summasiz, kunlar bilan) Telegram bot orqali ketadi. Ota-onalarga hech narsa yuborilmaydi.</div>
      <label class="mt-2 flex items-center gap-2 text-xs font-black"><input type="checkbox" ${c.auto ? 'checked' : ''} onchange="crmEduDebt.setAuto(this.checked)"> Har dushanba avtomatik yuborilsin ${c.auto ? '<span class="text-emerald-600">— yoqilgan</span>' : '<span class="text-slate-400">— o‘chiq</span>'}</label>
      <div class="flex flex-wrap gap-2 mt-2">
        <button onclick="crmEduDebt.teachers('test')" class="px-3 py-2 rounded-xl bg-sky-100 text-sky-800 text-xs font-black">🧪 Sinov: faqat menga namuna</button>
        <button onclick="crmEduDebt.teachers('send')" class="px-3 py-2 rounded-xl bg-orange-500 text-white text-xs font-black">📤 Hozir hamma o‘qituvchiga yubor</button>
      </div>
      <div id="ed-tres" class="mt-2 text-[11px] font-bold text-slate-600"></div>
    </div></details>`;
}
function afterDraw() {
  const cv = document.getElementById('ed-chart'); if (!cv || !window.Chart) return;
  const k = kpi(), rows = k.rows.slice(-30);
  D.chart?.destroy?.();
  const lab = rows.map(x => x.day.slice(5).split('-').reverse().join('.'));
  D.chart = new Chart(cv, {
    type: 'line',
    data: { labels: lab.length ? lab : ['bugun'], datasets: [
      { label: '🔴 Og‘ir', data: rows.length ? rows.map(x => Number(x.heavy_sum)) : [0], borderColor: '#B8402F', backgroundColor: 'rgba(184,64,47,.15)', fill: true, borderWidth: 2, pointRadius: 2, tension: .3, stack: 's' },
      { label: '🟠 Kechikkan', data: rows.length ? rows.map(x => Number(x.late_sum)) : [0], borderColor: '#E8772E', backgroundColor: 'rgba(232,119,46,.15)', fill: true, borderWidth: 2, pointRadius: 2, tension: .3, stack: 's' }
    ] },
    options: { maintainAspectRatio: false, animation: { duration: 400 }, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { labels: { boxWidth: 10, font: { size: 10, weight: 'bold' } } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${som(c.raw)} so‘m` } } },
      scales: { x: { grid: { display: false }, ticks: { font: { size: 9 }, maxTicksLimit: 8 } }, y: { stacked: true, grid: { color: '#f1f5f9' }, ticks: { font: { size: 9 }, callback: v => v >= 1e6 ? v / 1e6 + 'M' : v >= 1e3 ? v / 1e3 + 'k' : v } } } }
  });
}

async function logCall(row, result, note = '') {
  const h = H(), by = window.crmFinGame?.me ? crmFinGame.me() : (h.byCur?.(row.brId)?.name || 'Admin');
  const rec = { student_id: row.id, full_name: row.full_name, branch_id: row.brId, stage: stageOf(row) || null, result, note: note || null, by_name: by, debt: Math.max(0, -Math.round(row.balance)) };
  const { data, error } = await crm().sb.from('crm_debt_calls').insert(rec).select('*').maybeSingle();
  if (error) throw new Error(error.message);
  D.calls = [data || { ...rec, day: today(), created_at: new Date().toISOString() }, ...(D.calls || [])];
  return data;
}

// 🔒 QATTIQ REJIM: 90% maqsad — doimiy qizil chiziq + har kuni majburiy tasdiq
function myPlan() {
  const A = deadlineInfo(); if (!A || A.needAll <= 0) return null;
  const who = curWho() || (crm().role === 'finance' ? crm().profile?.full_name || '' : '');
  const p = who ? (A.per || []).find(x => x.name === who) : null;
  const perDay = p ? p.perDay : A.needAll / A.days, nMin = p ? Math.ceil(p.nMin / Math.max(1, A.days)) : Math.ceil(A.nMin / Math.max(1, A.days));
  const got = Math.max((D.payToday || []).filter(x => !who || x.by_name === who).reduce((a, x) => a + (Number(x.amount) || 0), 0), (who && who === crm().profile?.full_name && D.myGot) || 0);
  const n = new Date(Date.now() + 5 * 3600e3), hr = n.getUTCHours() + n.getUTCMinutes() / 60;
  const frac = Math.min(1, Math.max(0.05, (hr - 9) / 10)), exp = perDay * frac;
  const st = got >= perDay ? ['🟢', 'Bugungi ulush bajarildi', '#059669'] : got >= exp ? ['🟢', 'Reja bo‘yicha', '#059669'] : got >= exp * 0.6 ? ['🟡', 'Biroz orqada', '#d97706'] : ['🔴', 'ORQADA', '#dc2626'];
  return { A, who, perDay, nMin: Math.max(1, nMin), got, st };
}
function strictBarHtml() {
  const m = myPlan(); if (!m) return '';
  const d = new Date(m.A.date + 'T12:00:00'), dTxt = `${d.getDate()}-${['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'][d.getMonth()]}`;
  const pct = Math.min(100, Math.round(m.got * 100 / Math.max(1, m.perDay)));
  return `<div style="position:sticky;top:0;z-index:30;margin:-4px 0 12px;border-radius:16px;padding:8px 12px;color:#fff;background:${m.st[0] === '🟢' ? 'linear-gradient(90deg,#065f46,#059669)' : m.st[0] === '🟡' ? 'linear-gradient(90deg,#92400e,#d97706)' : 'linear-gradient(90deg,#7f1d1d,#dc2626)'};box-shadow:0 8px 20px -10px rgba(0,0,0,.5)">
    <div style="display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;font-size:12px;font-weight:900">
      <span>🏁 ${dTxt}gacha ${m.A.pct}%</span><span>· ${m.A.closedPct.toFixed(1)}% yopildi</span><span>· ${m.A.days} ish kuni</span><span>· ${m.st[0]} ${m.st[1]}</span>
      <span style="margin-left:auto">${m.who ? 'Sizga' : 'Jamoaga'} bugun: ${mln(m.perDay)} · bajarildi ${mln(m.got)} (${pct}%)</span></div>
    <div style="height:5px;border-radius:9px;background:rgba(255,255,255,.25);margin-top:5px;overflow:hidden"><div style="height:100%;width:${pct}%;background:#fff;border-radius:9px"></div></div></div>`;
}
async function strictCheck() {
  if (['finance', 'admin'].includes(crm().role) && crm().sb && Date.now() - (D.myGotAt || 0) > 5 * 60000) {
    D.myGotAt = Date.now(); crm().sb.rpc('crm_fin_my_got').then(({ data }) => { const v = Number(data) || 0; if (v !== (D.myGot || 0)) { D.myGot = v; window.crmEduPay?.redraw(); } }, () => {});
  }
  if (crm().role !== 'finance' || D.strictBusy || document.getElementById('fs-lock')) return;
  const m = myPlan(); if (!m || !m.who) return;
  const key = 'finCommit:' + today() + ':' + m.who;
  try { if (localStorage.getItem(key)) return; } catch { /* */ }
  D.strictBusy = true;
  const { data } = await crm().sb.from('crm_fin_commit').select('amount').eq('day', today()).eq('who', m.who).maybeSingle();
  D.strictBusy = false;
  if (data) { try { localStorage.setItem(key, '1'); } catch { /* */ } return; }
  const min = Math.ceil(m.perDay / 50000) * 50000;
  const el = document.createElement('div'); el.id = 'fs-lock';
  el.style.cssText = 'position:fixed;inset:0;z-index:200;background:rgba(2,6,23,.85);backdrop-filter:blur(6px);display:grid;place-items:center;padding:16px';
  el.innerHTML = `<div style="width:100%;max-width:460px;border-radius:24px;padding:22px;color:#fff;background:linear-gradient(135deg,#1e1b4b,#7f1d1d)">
    <div style="font-size:11px;font-weight:900;letter-spacing:.1em;opacity:.8">🔒 QATTIQ REJIM · ${esc(m.who)}</div>
    <div style="font-size:24px;font-weight:900;margin-top:4px">🏁 ${m.A.date.slice(8)}-dekabrgacha ${m.A.pct}% yopamiz</div>
    <div style="font-size:13px;font-weight:700;opacity:.9;margin-top:4px">Hozir ${m.A.closedPct.toFixed(1)}% yopildi · ${m.A.days} ish kuni qoldi · yana ${mln(m.A.needAll)} kerak</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px">
      <div style="background:rgba(255,255,255,.12);border-radius:14px;padding:10px"><div style="font-size:22px;font-weight:900;color:#fcd34d">${mln(m.perDay)}</div><div style="font-size:11px;font-weight:800;opacity:.85">bugun SIZNING ulushingiz</div></div>
      <div style="background:rgba(255,255,255,.12);border-radius:14px;padding:10px"><div style="font-size:22px;font-weight:900;color:#fcd34d">${m.nMin} ta</div><div style="font-size:11px;font-weight:800;opacity:.85">kamida o‘quvchi to‘liq yopsin</div></div></div>
    <label style="display:block;font-size:12px;font-weight:900;margin-top:14px">✍️ Bugun men kamida shuncha yig‘aman (so‘m):</label>
    <input id="fs-amt" inputmode="numeric" style="width:100%;margin-top:6px;border-radius:12px;padding:10px 12px;font-size:18px;font-weight:900;color:#0f172a" placeholder="${som(min)}">
    <div id="fs-err" style="font-size:12px;font-weight:800;color:#fca5a5;margin-top:4px;min-height:16px"></div>
    <button id="fs-ok" style="width:100%;margin-top:8px;border-radius:14px;padding:12px;font-size:15px;font-weight:900;background:#fcd34d;color:#422006">✅ Tushundim — bugun shuni qilaman</button></div>`;
  document.body.appendChild(el);
  el.querySelector('#fs-ok').onclick = async () => {
    const v = Number(String(el.querySelector('#fs-amt').value).replace(/\D/g, '')) || 0, err = el.querySelector('#fs-err');
    if (v < min) { err.textContent = `Kamida ${som(min)} so‘m — bu sizning bugungi ulushingiz`; return; }
    const { error } = await crm().sb.from('crm_fin_commit').insert({ who: m.who, amount: v, plan: Math.round(m.perDay) });
    if (error && !/duplicate/i.test(error.message)) { err.textContent = error.message; return; }
    try { localStorage.setItem(key, '1'); } catch { /* */ }
    el.remove(); H().toast?.(`💪 Va’da qabul qilindi: ${som(v)} so‘m`, '🏁');
  };
}
window.crmEduDebt = { goalHtml, strictBarHtml, strictCheck, log: logCall,
  refreshStaff, assignAll(rows) { ensureAssign(rows || allRows()); }, whoOf, split: isSplit, who: curWho, whoBarHtml,
  setWho(n) { if (crm().role === 'finance') return; D.who = typeof n === 'number' ? (D.staff || [])[n] || '' : n; window.crmEduPay?.redraw(); },
  async moveTo(id) {
    const S = D.staff || []; if (S.length < 2) return;
    const cur = whoOf(id), next = S[(S.indexOf(cur) + 1) % S.length];
    const row = window.crmEduPay?.find?.(id);
    const { error } = await crm().sb.from('crm_debt_assign').upsert({ student_id: id, who: next, branch_id: row?.brId || null, assigned_at: new Date().toISOString() });
    if (error) return H().toast?.(error.message, '⚠️');
    D.assign.set(id, next); H().toast?.(`👤 ${next} ga o‘tkazildi`, '↔️'); window.crmEduPay?.redraw();
  },
  async rebalance() {
    if (!confirm('Moliyadagi barcha o‘quvchilar moliyachilar o‘rtasida qaytadan teng bo‘linsinmi? (avvalgi biriktirishlar o‘chadi)')) return;
    const ids = allRows().map(r => r.id);
    for (let i = 0; i < ids.length; i += 200) await crm().sb.from('crm_debt_assign').delete().in('student_id', ids.slice(i, i + 200));
    ids.forEach(id => D.assign.delete(id));
    window.crmEduPay?.redraw(); H().toast?.('⚖️ Qaytadan teng bo‘lindi', '✅');
  },
  // 🔥 streak: bugun — jonli; o'tgan kun — suratdagi person_goal (yo'q bo'lsa null → streak to'xtaydi)
  personGoal(day) {
    if (!D.calls) return null;
    if (day === today()) return goalInfo().person;
    const br = window.__eduPay?.br || '';
    const r = (D.daily || []).find(x => x.day === day && x.branch_id === br);
    return r && Number(r.person_goal) > 0 ? Number(r.person_goal) : null;
  }, bigMin: () => D.cfg.big || 200000, dueOf,
  async setGoal() {
    const g = goalInfo();
    const v = prompt(`🎯 Bugungi yig‘ish maqsadi (so‘m).\nTaklif: ${som(g.suggest)} (${monthName()} oxirigacha ${som(g.need)} ÷ ${g.days} ish kuni).\n\nBo‘sh qoldirsangiz — avtomatik taklif ishlatiladi.`, g.set ? String(g.goal) : String(g.suggest));
    if (v === null) return;
    const amt = Math.max(0, Math.round(Number(String(v).replace(/\D/g, '')) || 0));
    const always = amt ? confirm(`${som(amt)} so‘m — har kun uchun doimiy maqsad qilinsinmi?\n\nOK — har kun · Bekor — faqat bugun`) : false;
    const pv = prompt(`👤 Har bir xodimning kunlik maqsadi (so‘m) — 🔥 streak shu bo‘yicha sanaladi.\nHozir: ${som(g.person)}${g.personSet ? '' : ' (avtomatik)'}.\n\nBo‘sh qoldirsangiz — jamoa maqsadi ÷ xodimlar soni.`, g.personSet ? String(g.person) : '');
    const person = pv === null ? (D.goal?.person ?? null) : (Math.max(0, Math.round(Number(String(pv).replace(/\D/g, '')) || 0)) || null);
    const td = today(), days = { ...(D.goal?.days || {}) };
    Object.keys(days).filter(k => k < new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)).forEach(k => delete days[k]);
    const val = { default: always ? amt : (amt ? (D.goal?.default ?? null) : null), days, person };
    if (amt && !always) days[td] = amt; else delete days[td];
    const { error } = await crm().sb.from('crm_settings').upsert({ key: 'debtDayGoal', value: val });
    if (error) return H().toast?.(error.message, '⚠️');
    crm().sb.rpc('crm_debt_snapshot').then(() => {}, () => {});
    D.goal = val; H().toast?.(amt ? `🎯 Maqsad: ${som(amt)} so‘m${always ? ' (har kun)' : ' (bugun)'}` : '🤖 Avtomatik maqsad', '✅'); window.crmEduPay?.redraw();
  },
  onPayAmount(row, amount) { (D.payToday = D.payToday || []).unshift({ student_id: row.id, branch_id: row.brId, amount, by_name: crm().profile?.full_name || '', created_at: new Date().toISOString() }); }, hasPlan, monthName,
  load, viewHtml, afterDraw, stageOf,
  calls: () => D.calls || [],
  staff: () => D.staff || [],
  soonOf: id => D.soon?.get(id) || null,
  goalInfo: () => (D.calls ? goalInfo() : null), deadlineInfo,
  async setDeadline() {
    const cur = D.goal?.deadline || {};
    const pv = prompt('🏁 Muddatli maqsad: necha foiz yopilsin? (masalan 90)\nBo‘sh qoldirsangiz — muddatli maqsad o‘chiriladi.', String(cur.pct || 90));
    if (pv === null) return;
    const val = { ...(D.goal || {}) };
    if (!String(pv).trim()) { delete val.deadline; }
    else {
      const pct = Math.min(100, Math.max(1, Number(String(pv).replace(/[^\d.]/g, '')) || 90));
      const dv = prompt('📅 Qaysi sanagacha? (YYYY-MM-DD)', cur.date || today()); if (!dv || !/^\d{4}-\d{2}-\d{2}$/.test(dv.trim())) return H().toast?.('Sana noto‘g‘ri', '⚠️');
      let base = cur.base, n0 = cur.n0;
      if (!base || confirm('Boshlang‘ich summani (100%) hozirgi “to‘lanishi kerak” bo‘yicha qayta olaymi?\n\nOK — ha, hozirdan · Bekor — eskisini qoldirish')) {
        const rows = window.crmEduPay?.rows() || []; base = { '': 0 }; n0 = { '': 0 };
        rows.forEach(r => { const d = dueOf(r) || 0, b = r.brId || ''; base[b] = (base[b] || 0) + d; base[''] += d; n0[b] = (n0[b] || 0) + 1; n0['']++; });
      }
      val.deadline = { pct, date: dv.trim(), base, n0, at: new Date().toISOString() };
    }
    const { error } = await crm().sb.from('crm_settings').upsert({ key: 'debtDayGoal', value: val });
    if (error) return H().toast?.(error.message, '⚠️');
    D.goal = val; crm().sb.rpc('crm_debt_snapshot').then(() => {}, () => {});
    H().toast?.(val.deadline ? `🏁 ${val.deadline.date} gacha ${val.deadline.pct}%` : 'Muddatli maqsad o‘chirildi', '✅'); window.crmEduPay?.redraw();
  },
  async mark(id, result) {
    const row = window.crmEduPay?.find ? crmEduPay.find(id) : (window.crmEduPay?.rows() || []).find(r => r.id === id); if (!row || D.busy[id]) return;
    let note = '';
    if (result === 'refused') { note = prompt('Sabab (ixtiyoriy):', '') || ''; }
    D.busy[id] = true; window.crmEduPay?.redraw();
    try { await logCall(row, result, note); H().toast?.(`${RES[result].ic} ${nm(row.full_name)} — ${RES[result].t}`, '✅'); }
    catch (e) { H().toast?.('Yozilmadi: ' + e.message, '⚠️'); }
    delete D.busy[id]; window.crmEduPay?.redraw();
  },
  promise(id) { D.pendingPromise = id; window.crmEduPromise?.open(id); },
  // edupromise.js saqlagach chaqiradi
  async onPromise(row) {
    if (!row) return;
    const full = (window.crmEduPay?.find ? crmEduPay.find(row.id) : null) || row;
    try { await logCall(full, 'promise'); } catch { /* jurnal bo'lmasa ham va'da saqlangan */ }
    D.pendingPromise = null; window.crmEduPay?.redraw();
  },
  async onPaid(row) { try { await logCall(row, 'paid'); } catch { /* */ } },
  async saveCfg() {
    const big = Math.max(0, Number(document.getElementById('ed-big')?.value) || 200000), min = Math.max(0, Number(document.getElementById('ed-min')?.value) || 0), late = Number(document.getElementById('ed-late')?.value) || 30, heavy = Number(document.getElementById('ed-heavy')?.value) || 60, target = Number(document.getElementById('ed-target')?.value) || 15;
    if (heavy <= late) return H().toast?.('Og‘ir chegarasi kechikkandan katta bo‘lishi kerak', '⚠️');
    const { error } = await crm().sb.from('crm_settings').upsert([{ key: 'debtStages', value: { late, heavy, min, big } }, { key: 'debtDailyTarget', value: target }]);
    if (error) return H().toast?.(error.message, '⚠️');
    D.cfg = { ...D.cfg, late, heavy, min, big, target };
    crm().sb.rpc('crm_debt_snapshot').then(() => load(true)).then(() => window.crmEduPay?.redraw());
    H().toast?.('Sozlamalar saqlandi', '💾'); window.crmEduPay?.redraw();
  },
  async setAuto(v) {
    if (v && !confirm('Har dushanba 09:30 da barcha o‘qituvchilarga o‘z guruhidagi kechikkan qarzdorlar ro‘yxati yuboriladi. Yoqilsinmi?')) return window.crmEduPay?.redraw();
    const { error } = await crm().sb.from('crm_settings').upsert({ key: 'teacherDebtAuto', value: !!v });
    if (error) return H().toast?.(error.message, '⚠️');
    D.cfg.auto = !!v; window.crmEduPay?.redraw();
  },
  async teachers(mode) {
    if (mode === 'send' && !confirm('Hozir barcha o‘qituvchilarga ro‘yxat yuborilsinmi? (ota-onalarga emas)')) return;
    const el = document.getElementById('ed-tres'); if (el) el.textContent = '⏳ Tayyorlanmoqda…';
    const res = window.crmInvoke ? (await crmInvoke('bot-jobs', { action: 'teacherdebts', mode })).data : null;
    if (!el) return;
    if (!res?.ok) { el.textContent = '⚠️ ' + (res?.error || 'Xatolik'); return; }
    el.innerHTML = `${mode === 'test' ? '🧪 Namuna Telegram’ingizga yuborildi.' : `📤 Yuborildi: <b>${res.sent}</b>, yetmadi: ${res.missing?.length || 0}.`} Jami ${res.students} o‘quvchi, ${res.teachers} o‘qituvchi.<div class="mt-1 flex flex-wrap gap-1">${(res.preview || []).map(t => `<span class="px-2 py-0.5 rounded-md ${t.bot ? 'bg-slate-100' : 'bg-rose-50 text-rose-700'}">${esc(t.teacher)}: ${t.count}${t.bot ? '' : ' · bot yo‘q'}</span>`).join('')}</div>`;
  }
};
