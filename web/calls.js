// =========================================================
// REGISTAN CRM — 📞 CALL CRM (operator ish joyi)
//   • 🎧 Ish rejimi: navbatdagi lid katta kartochkada, 1 bosishda qo'ng'iroq, natija tugmalari, avtomatik keyingisi
//   • 📋 Ro'yxat: filtr/saralash, operatorga taqsimlash, qayta qo'ng'iroq sanasi, tarix + izoh, ✅ Keldi, Excel
//   • 🏆 Gamifikatsiya: XP, combo, daraja, kunlik maqsad, nishonlar, jonli reyting, konfetti va ovozlar
// Ma'lumot o'quvchi yozuvida (crm_students.data) saqlanadi va realtime orqali hamma operatorlarga tarqaladi:
//   callOp, callLog[{t,by,st,note,xp}], nextCall, cameAt, callLock{by,until}
// app.js dagi renderCallsTab ni almashtiradi.
// =========================================================

const crm = () => window.crm || {};
const esc = s => escapeHtml(s ?? '');
const STATUSES = ['Yangi', 'Bog‘lanildi', 'Sinov darsiga yozildi', 'Keldi', 'Kelmaydi', 'Raqamsiz'];
const ST_STYLE = {
  'Yangi': ['#e0e7ff', '#3730a3', '🆕'],
  'Bog‘lanildi': ['#fef3c7', '#92400e', '💬'],
  'Sinov darsiga yozildi': ['#dbeafe', '#1e40af', '📝'],
  'Keldi': ['#d1fae5', '#065f46', '✅'],
  'Kelmaydi': ['#fee2e2', '#991b1b', '🚫'],
  'Raqamsiz': ['#f1f5f9', '#475569', '☎️']
};
// Natijalar (ish rejimi tugmalari) — XP va keyingi qadam
const OUTCOMES = [
  { k: 'noans', key: '1', icon: '📵', label: 'Ko‘tarmadi', st: null, xp: 3, color: '#64748b', next: 'auto' },
  { k: 'talk', key: '2', icon: '💬', label: 'Gaplashdik', st: 'Bog‘lanildi', xp: 10, color: '#f59e0b', next: 'ask' },
  { k: 'trial', key: '3', icon: '📝', label: 'Sinovga yozildi', st: 'Sinov darsiga yozildi', xp: 30, color: '#3b82f6', next: 'ask', party: true },
  { k: 'came', key: '4', icon: '✅', label: 'Keldi', st: 'Keldi', xp: 60, color: '#10b981', next: null, party: true },
  { k: 'no', key: '5', icon: '🚫', label: 'Kelmaydi', st: 'Kelmaydi', xp: 5, color: '#ef4444', next: null },
  { k: 'bad', key: '6', icon: '☎️', label: 'Raqam xato', st: 'Raqamsiz', xp: 2, color: '#94a3b8', next: null }
];
const NOTE_CHIPS = ['Qimmat dedi', 'Uzoq', 'Boshqa markazda', 'Ota-onasi bilan maslahat', 'Keyinroq qo‘ng‘iroq', 'Imtihondan keyin', 'Qiziqdi 🔥'];
const LEVELS = [
  [0, 'Yangi boshlovchi', '🌱'], [150, 'Faol operator', '⚡'], [400, 'Ishonchli', '🎯'], [800, 'Usta', '🔥'],
  [1500, 'Ekspert', '💎'], [2500, 'Chempion', '🏆'], [4000, 'Afsona', '👑'], [6500, 'Registan yulduzi', '🌟']
];
const BADGES = [
  { id: 'first', icon: '🎉', name: 'Birinchi qo‘ng‘iroq', test: x => x.allCalls >= 1 },
  { id: 'd10', icon: '🔟', name: 'Kuniga 10 ta', test: x => x.todayCalls >= 10 },
  { id: 'd30', icon: '🚀', name: 'Kuniga 30 ta', test: x => x.todayCalls >= 30 },
  { id: 'd60', icon: '🌋', name: 'Kuniga 60 ta', test: x => x.todayCalls >= 60 },
  { id: 'tr1', icon: '📝', name: 'Birinchi sinov', test: x => x.allTrial >= 1 },
  { id: 'tr5', icon: '🎯', name: 'Bir kunda 5 sinov', test: x => x.todayTrial >= 5 },
  { id: 'came1', icon: '🤝', name: 'Birinchi kelgan', test: x => x.allCame >= 1 },
  { id: 'came10', icon: '🏅', name: '10 ta kelgan', test: x => x.allCame >= 10 },
  { id: 'combo5', icon: '🔥', name: 'Combo ×5', test: x => x.combo >= 5 },
  { id: 'combo15', icon: '☄️', name: 'Combo ×15', test: x => x.combo >= 15 },
  { id: 'early', icon: '🌅', name: 'Erta qush (9:00 gacha)', test: x => x.early },
  { id: 'xp1k', icon: '💎', name: '1000 XP', test: x => x.allXp >= 1000 }
];

// ---------------------------------------------------------
// Holat (sahifa ichida)
// ---------------------------------------------------------
const C = window.callCrm = {
  view: (() => { try { return localStorage.getItem('callView') || 'work'; } catch { return 'work'; } })(),
  chip: 'all', status: 'ALL', cls: 'ALL', op: 'ALL', search: '', sort: 'score', page: 1, hideEdu: true,
  curId: null, note: '', nextAt: '', pending: null, combo: 0, lastAt: 0, sound: (() => { try { return localStorage.getItem('callSound') !== '0'; } catch { return true; } })(),
  staff: null, skipped: new Set()
};
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// ---------------------------------------------------------
// Yordamchilar
// ---------------------------------------------------------
const now = () => Date.now();
const dayKey = (t = now()) => new Date(t).toLocaleDateString('sv-SE');
const startOfDay = (t = now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const endOfDay = (t = now()) => startOfDay(t) + 86400000 - 1;
const weekStart = () => { const d = new Date(); const dow = (d.getDay() + 6) % 7; d.setHours(0, 0, 0, 0); return d.getTime() - dow * 86400000; };
const toLocalInput = t => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fmtWhen = t => {
  if (!t) return '';
  const d = new Date(t), diff = d.getTime() - now(), day = dayKey(d.getTime());
  const hm = d.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
  if (day === dayKey()) return `bugun ${hm}`;
  if (day === dayKey(now() + 86400000)) return `ertaga ${hm}`;
  if (day === dayKey(now() - 86400000)) return `kecha ${hm}`;
  return `${d.toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit' })} ${hm}`;
};
const ago = t => { const m = Math.round((now() - t) / 60000); if (m < 1) return 'hozir'; if (m < 60) return `${m} daq oldin`; const h = Math.round(m / 60); if (h < 24) return `${h} soat oldin`; return `${Math.round(h / 24)} kun oldin`; };
const telHref = p => 'tel:' + String(p || '').replace(/[^\d+]/g, '').replace(/^(\d{9})$/, '+998$1').replace(/^998/, '+998');
const phoneOf = s => s.phone || s.parentPhone || s.phone2 || '';
const nf = n => Number(n || 0).toLocaleString('ru-RU').replace(/,/g, ' ');
const isStudying = s => (crm().eduLinks || {})[s.id]?.edu_state === 'active';
const canEdit = () => ['admin', 'operator'].includes(crm().role) || (crm().isKiosk && crm().isKiosk());
const isAdmin = () => crm().role === 'admin';

function operators() {
  const set = new Set((state.callOperators || []).map(x => String(x).trim()).filter(Boolean));
  (C.staff || []).filter(p => ['operator', 'admin'].includes(p.role) && p.full_name).forEach(p => set.add(p.full_name.trim()));
  (state.students || []).forEach(s => { if (s.callOp) set.add(s.callOp); });
  (C.opsList || []).forEach(o => o.name && set.add(o.name));
  return [...set].sort((a, b) => a.localeCompare(b));
}
function me() {
  const kiosk = crm().isKiosk && crm().isKiosk();
  if (!kiosk && crm().profile?.full_name) return crm().profile.full_name.trim();
  return LS.get('callMe', '') || '';
}
function loadStaff() {
  if (C.staff || !crm().sb) return;
  C.staff = [];
  crm().sb.rpc('crm_staff_list').then(({ data }) => { C.staff = data || []; if (currentTab === 'calls') render(true); }).catch(() => {});
}
function levelOf(xp) {
  let i = 0; while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++;
  const [from, name, icon] = LEVELS[i], to = LEVELS[i + 1]?.[0];
  return { n: i + 1, name, icon, from, to, pct: to ? Math.min(100, (xp - from) / (to - from) * 100) : 100 };
}

// ---------------------------------------------------------
// Statistika (callLog'dan hisoblanadi — hamma operatorlarda bir xil)
// ---------------------------------------------------------
function allLogs() {
  if (C.logsLoaded) return C.logs;
  const out = [];
  (state.students || []).forEach(s => (s.callLog || []).forEach(l => out.push({ ...l, sid: s.id })));
  return out;
}
const isCall = l => l.k && l.k !== 'bonus';
// Jurnal (crm_call_log) — barcha maktablar, 40 kun; realtime orqali jonli
async function loadLogs() {
  if (C.logsLoading || !crm().sb || !['admin', 'operator'].includes(crm().role)) return;
  C.logsLoading = true;
  const from = new Date(now() - 40 * 86400000).toISOString();
  const out = [];
  for (let off = 0; off < 40000; off += 1000) {
    const { data, error } = await crm().sb.from('crm_call_log').select('id,at,op,k,st,xp,note,student_id,school_id,audio,audio_sec,ai,qc').gte('at', from).order('at').range(off, off + 999);
    if (error) { C.logsLoading = false; return; }
    (data || []).forEach(r => out.push(rowToLog(r)));
    if (!data || data.length < 1000) break;
  }
  C.logs = out; C.logsLoaded = true;
  await loadGames();
  subscribeLive();
  if (currentTab === 'calls') render(false);
}
const rowToLog = r => ({ id: r.id, t: r.at, by: r.op, k: r.k, st: r.st, xp: r.xp || 0, note: r.note || '', sid: r.student_id, school: r.school_id, audio: r.audio || null, sec: r.audio_sec || 0, ai: r.ai || null, qc: r.qc || null });
async function loadGames() {
  const { data } = await crm().sb.from('crm_call_games').select('*').gte('ends_at', new Date(now() - 14 * 86400000).toISOString()).order('created_at', { ascending: false }).limit(200);
  C.games = data || [];
}
function subscribeLive() {
  if (C.live) return;
  C.live = crm().sb.channel('call-crm-live')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'crm_call_log' }, p => {
      const l = rowToLog(p.new);
      if (C.logs.some(x => x.id === l.id)) return;
      const tmp = C.logs.findIndex(x => x.tmp && x.by === l.by && x.k === l.k && x.sid === l.sid);
      if (tmp >= 0) C.logs[tmp] = l; else {
        C.logs.push(l);
        if (l.by !== me() && (l.k === 'trial' || l.k === 'came')) { feedPop(`${l.k === 'came' ? '✅' : '📝'} ${l.by} — ${l.k === 'came' ? 'o‘quvchi keldi!' : 'sinovga yozdi!'} +${l.xp} XP`); }
      }
      if (currentTab === 'calls') render(false);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_call_games' }, async () => { await loadGames(); if (currentTab === 'calls') render(false); })
    .subscribe();
}
async function pushLog(entry) {
  const tmp = { ...entry, tmp: true };
  C.logs.push(tmp);
  if (!crm().sb) return;
  const { data, error } = await crm().sb.from('crm_call_log').insert({ op: entry.by, student_id: entry.sid ?? null, school_id: entry.school ?? crm().schoolId ?? null, k: entry.k, st: entry.st || null, xp: entry.xp || 0, note: entry.note || null, audio: entry.audio || null, audio_sec: entry.sec || null }).select('id,at,op,k,st,xp,note,student_id,school_id,audio,audio_sec,ai,qc').single();
  if (error) { console.warn('call log', error.message); return null; }
  const i = C.logs.indexOf(tmp);
  if (C.logs.some(x => x.id === data.id)) { if (i >= 0) C.logs.splice(i, 1); }
  else if (i >= 0) C.logs[i] = rowToLog(data);
  if (data.audio && !entry.aiAuto && (isAdmin() || crm().role === 'operator')) aiOffer(data.id);
  return data.id;
}
// 🎙 Yozib olingan qo'ng'iroq saqlangach — 30 soniya "🤖 AI tahlil" tugmasi
function aiOffer(id) {
  document.getElementById('cc-aioffer')?.remove();
  const el = document.createElement('div');
  el.id = 'cc-aioffer'; el.className = 'cc fixed bottom-24 right-4 z-[90]';
  el.innerHTML = `<div class="cc-card p-3 flex items-center gap-2 shadow-2xl" style="animation:ccin .3s"><span class="text-xs font-black">🎙 Yozuv saqlandi</span><button class="cc-btn text-white !py-2" style="background:linear-gradient(135deg,#7c3aed,#db2777)" onclick="document.getElementById('cc-aioffer')?.remove();callCrm.analyze(${id})">🤖 AI tahlil</button><button class="text-slate-400 font-black px-1" onclick="this.closest('#cc-aioffer').remove()">✕</button></div>`;
  document.body.appendChild(el); setTimeout(() => el.remove(), 30000);
}
async function bonus(xp, note) {
  if (!me()) return;
  await pushLog({ t: new Date().toISOString(), by: me(), k: 'bonus', xp, note });
  floatXp(`+${xp} XP 🎁`, '#a855f7'); confetti(120); sound('win');
  render(true);
}
function feedPop(text) {
  const el = document.createElement('div');
  el.className = 'cc-feedpop'; el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3200); setTimeout(() => el.remove(), 3700);
  sound('tick');
}
function statsFor(name, logs = allLogs()) {
  const d0 = startOfDay(), w0 = weekStart();
  const mineAll = logs.filter(l => l.by === name), mine = mineAll.filter(isCall);
  const today = mine.filter(l => new Date(l.t).getTime() >= d0);
  const week = mine.filter(l => new Date(l.t).getTime() >= w0);
  const cnt = (arr, st) => arr.filter(l => l.k === ({ 'Sinov darsiga yozildi': 'trial', 'Keldi': 'came' })[st]).length;
  const xpOf = arr => arr.reduce((a, l) => a + (l.xp || 0), 0);
  const todayAll = mineAll.filter(l => new Date(l.t).getTime() >= d0), weekAll = mineAll.filter(l => new Date(l.t).getTime() >= w0);
  return {
    allCalls: mine.length, todayCalls: today.length, weekCalls: week.length,
    allXp: xpOf(mineAll), todayXp: xpOf(todayAll), weekXp: xpOf(weekAll),
    todayReached: today.filter(l => l.k && l.k !== 'noans' && l.k !== 'bad').length,
    allTrial: cnt(mine, 'Sinov darsiga yozildi'), todayTrial: cnt(today, 'Sinov darsiga yozildi'), weekTrial: cnt(week, 'Sinov darsiga yozildi'),
    allCame: cnt(mine, 'Keldi'), todayCame: cnt(today, 'Keldi'), weekCame: cnt(week, 'Keldi'),
    early: today.some(l => new Date(l.t).getHours() < 9),
    combo: C.combo
  };
}
// 🏫 Tanlangan sinf bo'yicha qamrov (C.cls)
function clsSids() { if (C.cls === 'ALL') return null; return new Set((state.students || []).filter(s => String(s.className) === C.cls).map(s => s.id)); }
function scopedLogs() { const set = clsSids(), L = allLogs(); return set ? L.filter(l => set.has(l.sid)) : L; }
const scopedOrders = () => (C.orders || []).filter(o => C.cls === 'ALL' || String(o.class_name) === C.cls);
const clsTitle = () => C.cls === 'ALL' ? '' : `<span class="cc-badge ml-2" style="background:#ffedd5;color:#9a3412">🏫 ${esc(C.cls)}-sinf</span>`;
function board(period = 'today') {
  const logs = scopedLogs(), from = period === 'today' ? startOfDay() : weekStart();
  const by = new Map();
  logs.forEach(l => {
    if (!l.by || new Date(l.t).getTime() < from) return;
    const r = by.get(l.by) || { name: l.by, xp: 0, calls: 0, trial: 0, came: 0 };
    r.xp += l.xp || 0; if (isCall(l)) r.calls++; if (l.k === 'trial') r.trial++; if (l.k === 'came') r.came++;
    by.set(l.by, r);
  });
  return [...by.values()].sort((a, b) => b.xp - a.xp);
}
const dailyGoal = () => Number(state.callDailyGoal) || 50;

// ---------------------------------------------------------
// Navbat (ish rejimi)
// ---------------------------------------------------------
function lockedByOther(s) { return s.callLock && s.callLock.by !== me() && new Date(s.callLock.until).getTime() > now(); }
function workQueue() {
  const name = me(), t = now();
  const base = (state.students || []).filter(s => phoneOf(s) && !isStudying(s) && !['Keldi', 'Kelmaydi', 'Raqamsiz'].includes(s.callStatus) && (C.cls === 'ALL' || String(s.className) === C.cls) &&
    (!s.callOp || s.callOp === name) && !lockedByOther(s) && !C.skipped.has(s.id));
  const due = base.filter(s => s.nextCall && new Date(s.nextCall).getTime() <= t).sort((a, b) => new Date(a.nextCall) - new Date(b.nextCall));
  const fresh = base.filter(s => !s.nextCall && (s.callStatus || 'Yangi') === 'Yangi')
    .sort((a, b) => (b.callOp === name) - (a.callOp === name) || (Number(b.score) || 0) - (Number(a.score) || 0));
  const later = base.filter(s => !s.nextCall && (s.callStatus || 'Yangi') !== 'Yangi').sort((a, b) => lastCallT(a) - lastCallT(b));
  return [...due, ...fresh, ...later];
}
const lastCallT = s => { const l = (s.callLog || []).at(-1); return l ? new Date(l.t).getTime() : 0; };
function pickLead(id) {
  const s = (state.students || []).find(x => x.id === id);
  if (!s) return null;
  if (canEdit() && me()) { s.callLock = { by: me(), until: new Date(now() + 5 * 60000).toISOString() }; saveState(); }
  C.curId = s.id; C.note = ''; C.nextAt = ''; C.pending = null;
  return s;
}
function currentLead() {
  let s = C.curId != null ? (state.students || []).find(x => x.id === C.curId) : null;
  if (s && lockedByOther(s)) s = null;
  if (!s) { const q = workQueue(); s = q[0] ? pickLead(q[0].id) : null; }
  return s;
}

// ---------------------------------------------------------
// Amal: natijani yozish
// ---------------------------------------------------------
function quickNext(kind) {
  const d = new Date();
  if (kind === '2h') return now() + 2 * 3600000;
  if (kind === 'eve') { d.setHours(18, 0, 0, 0); return d.getTime() < now() ? now() + 3600000 : d.getTime(); }
  if (kind === 'tom') { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d.getTime(); }
  if (kind === '3d') { d.setDate(d.getDate() + 3); d.setHours(10, 0, 0, 0); return d.getTime(); }
  if (kind === 'wk') { d.setDate(d.getDate() + 7); d.setHours(10, 0, 0, 0); return d.getTime(); }
  return now() + 3 * 3600000;
}
function autoRetry(s) {
  const tries = (s.callLog || []).filter(l => l.k === 'noans').length;
  const h = new Date().getHours();
  if (tries >= 2 || h >= 18) return quickNext('tom');
  return now() + (tries ? 4 : 2) * 3600000;
}
function record(id, k, opts = {}) {
  if (!canEdit()) return showToast('Faqat operator yoki admin yozishi mumkin', '🔒');
  if (!opts._rec && qcPendingGuard()) return;
  if (REC.state === 'rec' && !opts._rec) { const o0 = OUTCOMES.find(x => x.k === k); if (!(o0?.next === 'ask' && !(opts.nextAt ?? C.nextAt) && !opts.noNext)) { stopRec().then(() => record(id, k, { ...opts, _rec: true })); return; } }
  if (!me()) return showToast('Avval kim ekaningizni tanlang (yuqorida)', '🙋');
  const s = (state.students || []).find(x => x.id === id);
  const o = OUTCOMES.find(x => x.k === k);
  if (!s || !o) return;
  const note = (opts.note ?? C.note ?? '').trim();
  let nextAt = opts.nextAt ?? C.nextAt;
  if (o.next === 'ask' && !nextAt && !opts.noNext) {
    C.pending = k; render(true);
    setTimeout(() => document.getElementById('cc-next-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    return;
  }
  // Combo: oldingi natijadan 4 daqiqa ichida
  const t = now();
  C.combo = t - C.lastAt < 4 * 60000 ? C.combo + 1 : 1; C.lastAt = t;
  const mult = C.combo >= 10 ? 2 : C.combo >= 5 ? 1.5 : C.combo >= 3 ? 1.2 : 1;
  const xp = Math.round(o.xp * mult);
  const before = statsFor(me());
  const entry = { t: new Date(t).toISOString(), by: me(), k, st: o.st || s.callStatus || 'Yangi', note, xp, ...(REC.path && REC.sid === s.id ? { audio: REC.path, sec: REC.sec } : {}) };
  if (REC.sid === s.id) { REC.path = null; REC.sid = null; }
  s.callLog = [...(s.callLog || []), entry].slice(-50);
  const logP = pushLog({ ...entry, aiAuto: !!entry.audio && !['noans', 'bad'].includes(k) && (entry.sec || 0) >= 15, sid: s.id, school: s.schoolId || crm().schoolId });
  bumpCombo();
  if (o.st) s.callStatus = o.st;
  if (o.k === 'came') s.cameAt = new Date(t).toISOString();
  if (!s.callOp) s.callOp = me();
  s.nextCall = o.next === 'auto' ? new Date(autoRetry(s)).toISOString() : (nextAt ? new Date(nextAt).toISOString() : null);
  delete s.callLock;
  saveState();
  // 🎉 effektlar
  const after = statsFor(me());
  floatXp(`+${xp} XP${mult > 1 ? ` ×${mult}` : ''}`, o.color);
  if (o.party) { confetti(o.k === 'came' ? 220 : 140); sound('win'); } else sound(o.k === 'noans' || o.k === 'bad' ? 'soft' : 'tick');
  if (C.combo >= 3) comboFlash(C.combo);
  const lb = levelOf(before.allXp), la = levelOf(after.allXp);
  if (la.n > lb.n) setTimeout(() => levelUp(la), 600);
  if (before.todayCalls < dailyGoal() && after.todayCalls >= dailyGoal()) setTimeout(() => { confetti(300); toastBig('🎯 Kunlik maqsad bajarildi!', `${dailyGoal()} ta qo‘ng‘iroq — zo‘r ish!`); sound('win'); }, 900);
  if (Math.floor(after.allTrial / 10) > Math.floor(before.allTrial / 10)) setTimeout(() => trialParty(after.allTrial), 500);
  checkBadges(after);
  showToast(cheer(o), o.icon);
  // ✅ qo'ng'iroq sifati savollari
  const said = new Set(C.scr || []); C.scr = [];
  const aiAuto = !!entry.audio && !['noans', 'bad'].includes(k) && (entry.sec || 0) >= 15;
  if (!['noans', 'bad'].includes(k)) setTimeout(() => (aiAuto ? qcAi : qcOpen)({ k, entry, logP, said, price: priceFor(s), s, name: (window.crmPrettyName ? crmPrettyName(s) : s.fullName) }), la.n > lb.n ? 2200 : 700);
  // keyingi lid
  C.note = ''; C.nextAt = ''; C.pending = null;
  if (C.view === 'work') { C.curId = null; }
  render(true);
}
const CHEERS = {
  noans: ['Hechqisi yo‘q, keyinroq yana urinamiz 💪', 'Bot eslatadi — keyingisiga! ➡️', 'Har bir urinish — XP 😉'],
  talk: ['Ajoyib suhbat! 💬', 'Aloqa o‘rnatildi — davom! 🚀', 'Zo‘r! Qayta qo‘ng‘iroq rejada 📅'],
  trial: ['VAU! Sinovga yozildi! 🎉', 'Mana bu natija! 🔥', 'Chempionlar shunday ishlaydi 🏆'],
  came: ['KELDI! Siz — yulduzsiz! 🌟', 'Lid o‘quvchiga aylandi! 👑', 'Eng zo‘r natija! 🥇'],
  no: ['Rad ham natija — keyingisiga 👉', 'Ro‘yxat tozalandi ✂️'],
  bad: ['Raqam belgilandi ☎️', 'Keyingisiga o‘tamiz ➡️']
};
const cheer = o => { const a = CHEERS[o.k] || ['✅']; return a[Math.floor(Math.random() * a.length)]; };

function checkBadges(st) {
  const key = 'callBadges:' + me();
  const got = new Set(LS.get(key, []));
  const fresh = BADGES.filter(b => !got.has(b.id) && b.test(st));
  if (!fresh.length) return;
  fresh.forEach(b => got.add(b.id));
  LS.set(key, [...got]);
  fresh.forEach((b, i) => setTimeout(() => { toastBig(`${b.icon} Yangi nishon!`, b.name); sound('badge'); confetti(80); }, 1200 + i * 1600));
}

// ---------------------------------------------------------
// Effektlar: konfetti, uchuvchi XP, combo, yangi daraja, ovoz
// ---------------------------------------------------------
function confetti(n = 150) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas');
  cv.className = 'cc-confetti';
  cv.width = innerWidth; cv.height = innerHeight;
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  const colors = ['#F2642A', '#fbbf24', '#10b981', '#3b82f6', '#a855f7', '#ec4899', '#22d3ee'];
  const P = Array.from({ length: n }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.55, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 18 - 6,
    r: Math.random() * 6 + 4, c: colors[Math.floor(Math.random() * colors.length)], a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.4, sh: Math.random() < 0.5
  }));
  const t0 = performance.now();
  (function frame(t) {
    const el = t - t0;
    ctx.clearRect(0, 0, cv.width, cv.height);
    P.forEach(p => {
      p.vy += 0.45; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = Math.max(0, 1 - el / 2600);
      ctx.fillStyle = p.c;
      if (p.sh) ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); else { ctx.beginPath(); ctx.arc(0, 0, p.r / 2.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    });
    if (el < 2600) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}
function floatXp(text, color) {
  const el = document.createElement('div');
  el.className = 'cc-float'; el.textContent = text; el.style.color = color;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1600);
}
function comboFlash(n) {
  const el = document.createElement('div');
  el.className = 'cc-combo'; el.innerHTML = `🔥 COMBO ×${n}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1300);
}
function toastBig(title, sub) {
  const el = document.createElement('div');
  el.className = 'cc-bigtoast';
  el.style.bottom = `${28 + document.querySelectorAll('.cc-bigtoast').length * 78}px`;
  el.innerHTML = `<div class="t">${esc(title)}</div><div class="s">${esc(sub)}</div>`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3100);
}
function levelUp(lv) {
  confetti(260); sound('level');
  const el = document.createElement('div');
  el.className = 'cc-levelup';
  el.innerHTML = `<div class="box"><div class="burst">${lv.icon}</div><div class="k">YANGI DARAJA</div><div class="n">${lv.n}-daraja</div><div class="nm">${esc(lv.name)}</div><button>Davom etamiz 🚀</button></div>`;
  el.onclick = () => el.remove();
  document.body.appendChild(el);
}
let actx = null;
// 🎵 Har 10 ta sinov darsida — Jingle Bells (WebAudio, fayl kerak emas)
let MUS = null;
function musicStop() { if (MUS) { try { MUS.g.gain.cancelScheduledValues(0); MUS.g.gain.setTargetAtTime(0, MUS.ac.currentTime, .05); setTimeout(() => MUS?.ac.close(), 300); } catch {} clearTimeout(MUS.to); MUS = null; } }
function musicPlay() {
  musicStop();
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)(), g = ac.createGain(); g.gain.value = .55; g.connect(ac.destination);
    const bpm = 190, b = 60 / bpm, t0 = ac.currentTime + .08, hz = m => 440 * Math.pow(2, (m - 69) / 12);
    const note = (m, at, dur, type, vol, dest = g) => { const o = ac.createOscillator(), e = ac.createGain(); o.type = type; o.frequency.value = hz(m); e.gain.setValueAtTime(.0001, at); e.gain.exponentialRampToValueAtTime(vol, at + .015); e.gain.exponentialRampToValueAtTime(.0001, at + dur); o.connect(e).connect(dest); o.start(at); o.stop(at + dur + .03); };
    const noise = (at, dur, vol, hp) => { const n = ac.createBufferSource(), buf = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; n.buffer = buf; const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; const e = ac.createGain(); e.gain.setValueAtTime(vol, at); e.gain.exponentialRampToValueAtTime(.0001, at + dur); n.connect(f).connect(e).connect(g); n.start(at); };
    const kick = at => { const o = ac.createOscillator(), e = ac.createGain(); o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(45, at + .12); e.gain.setValueAtTime(.7, at); e.gain.exponentialRampToValueAtTime(.0001, at + .18); o.connect(e).connect(g); o.start(at); o.stop(at + .2); };
    // "Jingle Bells" (J. L. Pierpont, 1857 — jamoat mulki): naqarot 2 marta
    const E = 76, G = 79, C5 = 72, D = 74, F = 77, C6 = 84;
    const R1 = [[E,1],[E,1],[E,2],[E,1],[E,1],[E,2],[E,1],[G,1],[C5,1.5],[D,.5],[E,4],[F,1],[F,1],[F,1.5],[F,.5],[F,1],[E,1],[E,1],[E,.5],[E,.5]];
    const end1 = [[E,1],[D,1],[D,1],[E,1],[D,2],[G,2]], end2 = [[G,1],[G,1],[F,1],[D,1],[C5,4]];
    const mel = [...R1, ...end1, ...R1, ...end2.slice(0, 4), [C5, 2], [C6, 2]];
    const CH = { C: [48, 52, 55], F: [53, 57, 60], G: [55, 59, 62], D: [50, 54, 57] };
    const half = ['C', 'C', 'C', 'C', 'F', 'C', 'D', 'G', 'C', 'C', 'C', 'C', 'F', 'C', 'G', 'C'];
    let t = t0;
    mel.forEach(([m, d]) => { note(m, t, d * b * .92, 'triangle', .22); note(m + 12, t, Math.min(d, 1) * b * .6, 'sine', .07); t += d * b; });
    const total = Math.round((t - t0) / b);
    for (let i = 0; i < total; i++) {
      const at = t0 + i * b, ch = CH[half[Math.floor(i / 4) % 16]];
      if (i % 2 === 0) { kick(at); note(ch[0] - 12, at, b * .9, 'square', .05); } else ch.forEach(m => note(m + 12, at, b * .45, 'sine', .035));
      noise(at, .06, .14, 7500); noise(at + b / 2, .05, .1, 7500); // 🔔 qo'ng'iroqchalar
      if (i % 4 === 3) noise(at, .14, .2, 2500);
    }
    [96, 100, 103, 108].forEach((m, i) => note(m, t + i * .08, 1.2, 'sine', .07));
    MUS = { ac, g, to: setTimeout(() => { musicStop(); document.getElementById('cc-music')?.remove(); }, ((t - t0) + 2) * 1000) };
  } catch {}
}
// ☕ COFFEE BREAK — kuniga 2 ta oddiy + har 10 ta sinov darsiga 1 ta bonus; 15 daqiqa
const BR_MIN = 15, BR_STD = 2;
const brList = () => { const b = state.callBreaks; return b && b.day === dayKey() ? b.list || [] : []; };
const brActive = op => brList().find(x => x.op === op && !x.end && now() < x.start + BR_MIN * 60000);
const brLeft = op => { const L = brList().filter(x => x.op === op); const got = (state.callBreakBonus || {})[op] || 0, used = (state.callBreakBonusUsed || {})[op] || 0;
  return { std: Math.max(0, BR_STD - L.filter(x => x.kind === 'std').length), bonus: Math.max(0, got - used), today: L.length, mins: Math.round(L.reduce((a, x) => a + (Math.min(x.end || now(), x.start + BR_MIN * 60000) - x.start), 0) / 60000) }; };
function brStart() {
  const op = me(); if (!op) return showToast('Avval operatorni tanlang', '⚠️');
  if (brActive(op)) return brShow();
  const L = brLeft(op), kind = L.std ? 'std' : L.bonus ? 'bonus' : null;
  if (!kind) return showToast('Bugungi coffee break tugadi ☕ — 10 ta sinov darsiga yozsangiz bonus tanaffus olasiz!', '☕');
  const b = state.callBreaks && state.callBreaks.day === dayKey() ? state.callBreaks : (state.callBreaks = { day: dayKey(), list: [] });
  b.list.push({ op, start: now(), kind });
  if (kind === 'bonus') state.callBreakBonusUsed = { ...(state.callBreakBonusUsed || {}), [op]: ((state.callBreakBonusUsed || {})[op] || 0) + 1 };
  saveState(); musicStop(); document.getElementById('cc-music')?.remove(); brShow(); render(true);
}
function brEnd(auto) {
  const x = brActive(me()); if (x) { x.end = now(); saveState(); }
  clearInterval(window.__ccBrT); document.getElementById('cc-break')?.remove();
  if (auto) { sound('level'); toastBig('☕ Tanaffus tugadi!', 'Ishga qaytamiz — keyingi qo‘ng‘iroq sizni kutyapti 📞'); }
  render(true);
}
function brShow() {
  const x = brActive(me()); if (!x) return;
  let el = document.getElementById('cc-break');
  if (!el) {
    el = document.createElement('div'); el.id = 'cc-break';
    el.className = 'cc fixed inset-0 z-[97] grid place-items-center p-4';
    el.style.background = 'radial-gradient(circle at 50% 30%,#78350f,#1c0f06 75%)';
    el.innerHTML = `<style>
      .cc-cup{position:relative;width:120px;height:92px;margin:24px auto 0;background:linear-gradient(180deg,#fff,#e7e5e4);border-radius:0 0 46px 46px;box-shadow:inset 0 -8px 0 rgba(0,0,0,.06),0 18px 40px rgba(0,0,0,.45)}
      .cc-cup::before{content:'';position:absolute;left:8px;right:8px;top:6px;height:16px;border-radius:50%;background:radial-gradient(ellipse at 50% 40%,#c08457,#6b3410)}
      .cc-cup::after{content:'';position:absolute;right:-30px;top:16px;width:34px;height:40px;border:9px solid #e7e5e4;border-left:none;border-radius:0 26px 26px 0}
      .cc-steam{position:absolute;bottom:100%;width:10px;height:46px;border-radius:10px;background:linear-gradient(transparent,rgba(255,255,255,.75));filter:blur(3px);animation:ccsteam 2.4s ease-in-out infinite;opacity:0}
      @keyframes ccsteam{0%{transform:translateY(10px) scaleY(.6);opacity:0}40%{opacity:.85}100%{transform:translateY(-34px) translateX(8px) scaleY(1.2);opacity:0}}
      .cc-plate{width:180px;height:14px;margin:-4px auto 0;border-radius:50%;background:#d6d3d1;box-shadow:0 10px 24px rgba(0,0,0,.4)}
    </style>
    <div class="text-center text-white w-full" style="max-width:26rem">
      <div class="text-xs font-black uppercase tracking-[.25em] text-amber-200/80">☕ Coffee break</div>
      <div class="cc-cup">${[22, 52, 82].map((l, i) => `<span class="cc-steam" style="left:${l}px;animation-delay:${i * .7}s"></span>`).join('')}</div><div class="cc-plate"></div>
      <div id="cc-br-time" class="text-7xl font-black tabular-nums mt-6" style="font-size:72px;line-height:1;margin-top:24px;font-variant-numeric:tabular-nums;text-shadow:0 6px 30px rgba(251,191,36,.35)">15:00</div>
      <div class="h-2 rounded-full bg-white/15 mt-4 overflow-hidden" style="height:8px;border-radius:99px;background:rgba(255,255,255,.15);margin-top:16px;overflow:hidden"><div id="cc-br-bar" style="height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#fbbf24,#f97316)"></div></div>
      <div class="text-sm font-bold text-amber-100/90 mt-4">${esc(me())}, dam oling — ${x.kind === 'bonus' ? '🎁 bu 10 ta sinov darsi uchun bonus tanaffus!' : 'siz bunga loyiqsiz 💛'}</div>
      <div class="text-xs font-bold text-amber-100/60 mt-1">Ko‘zni dam oldiring, suv iching, biroz yuring 🚶</div>
      <button class="mt-6 px-6 py-3 rounded-2xl bg-white text-amber-900 font-black shadow-xl" style="margin-top:24px;padding:12px 24px;border-radius:16px;background:#fff;color:#78350f" onclick="callCrm.brEnd()">📞 Ishga qaytish</button>
    </div>`;
    document.body.appendChild(el);
  }
  clearInterval(window.__ccBrT);
  const tick = () => {
    const y = brActive(me()); if (!y) return brEnd(true);
    const left = y.start + BR_MIN * 60000 - now(), tm = document.getElementById('cc-br-time'), bar = document.getElementById('cc-br-bar');
    if (tm) tm.textContent = `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
    if (bar) bar.style.width = `${100 - left / (BR_MIN * 600)}%`;
  };
  tick(); window.__ccBrT = setInterval(tick, 1000);
}
function brAdminHtml() {
  if (!isAdmin()) return '';
  const L = brList(); if (!L.length) return '';
  const on = L.filter(x => !x.end && now() < x.start + BR_MIN * 60000), ops = [...new Set(L.map(x => x.op))];
  return `<div class="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-black">${on.map(x => `<span class="cc-glass px-2.5 py-1">☕ ${esc(x.op)} tanaffusda · ${Math.max(0, Math.ceil((x.start + BR_MIN * 60000 - now()) / 60000))} daq qoldi</span>`).join('')}
    <span class="opacity-80">Bugun: ${ops.map(o => { const r = brLeft(o); return `${esc(o)} ${r.today}× (${r.mins} daq)`; }).join(' · ')}</span></div>`;
}
function trialParty(n) {
  const op = me(); if (op) { state.callBreakBonus = { ...(state.callBreakBonus || {}), [op]: ((state.callBreakBonus || {})[op] || 0) + 1 }; saveState(); }
  document.getElementById('cc-music')?.remove();
  const el = document.createElement('div'); el.id = 'cc-music';
  el.className = 'cc fixed inset-0 z-[99] grid place-items-center p-4 bg-slate-950/70 backdrop-blur-sm';
  el.innerHTML = `<div class="cc-card w-full max-w-sm p-6 text-center" style="max-width:24rem;animation:ccin .4s;background:linear-gradient(160deg,#fff7ed,#fff)">
    <div class="text-6xl" style="animation:ccspin 3s linear infinite;display:inline-block">🎵</div>
    <div class="text-3xl font-black mt-2" style="background:linear-gradient(135deg,#F2642A,#db2777);-webkit-background-clip:text;color:transparent">${n} ta sinov darsi!</div>
    <div class="text-sm font-bold text-slate-600 mt-1">${esc(me() || '')}, siz zo‘rsiz! 🎉 Bu musiqa siz uchun 🎶</div><div class="text-xs font-black text-amber-700 mt-1">🎁 +1 bonus coffee break (15 daqiqa) qo‘shildi ☕</div>
    <div class="flex justify-center gap-1 mt-4 items-end" style="display:flex;height:40px;align-items:flex-end;justify-content:center;gap:4px">${Array.from({ length: 12 }, (_, i) => `<span style="width:6px;border-radius:3px;background:${['#F2642A', '#db2777', '#7c3aed', '#059669'][i % 4]};animation:ccbar .${4 + i % 5}s ease-in-out ${i * .07}s infinite alternate;height:30%"></span>`).join('')}</div>
    <div class="mt-5 flex justify-center gap-2"><button class="cc-btn bg-slate-100 text-slate-700" onclick="callCrm.musicStop()">🔇 To‘xtatish</button><button class="cc-btn text-white" style="background:linear-gradient(135deg,#92400e,#d97706)" onclick="callCrm.brStart()">☕ Bonus break</button><button class="cc-btn text-white" style="background:linear-gradient(135deg,#F2642A,#db2777)" onclick="callCrm.musicPlay()">🔁 Yana</button></div>
  </div>
  <style>@keyframes ccbar{from{height:15%}to{height:100%}}</style>`;
  el.onclick = e => { if (e.target === el) { musicStop(); el.remove(); } };
  document.body.appendChild(el);
  confetti(360); musicPlay();
}
function sound(kind) {
  if (!C.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const seq = { tick: [[880, 0.06]], soft: [[330, 0.08]], win: [[523, 0.09], [659, 0.09], [784, 0.09], [1047, 0.18]], badge: [[784, 0.1], [1175, 0.2]], level: [[392, 0.1], [523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.3]] }[kind] || [[660, 0.06]];
    let t = actx.currentTime;
    seq.forEach(([f, d]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.9;
    });
  } catch {}
}

// ---------------------------------------------------------
// Uslublar
// ---------------------------------------------------------
function injectStyles() {
  if (document.getElementById('cc-style')) return;
  const st = document.createElement('style');
  st.id = 'cc-style';
  st.textContent = `
  .cc{--b:#F2642A;--b2:#ff8a4c;--ink:#0f172a;--mut:#64748b;--line:#e2e8f0;--card:#fff}
  .cc *{box-sizing:border-box}
  .cc-hero{position:relative;overflow:hidden;border-radius:28px;padding:20px;color:#fff;background:radial-gradient(120% 140% at 0% 0%,#ff9a5a 0%,#F2642A 35%,#b4321a 70%,#3b0d0c 100%);box-shadow:0 20px 40px -18px rgba(242,100,42,.6)}
  .cc-hero:before{content:"";position:absolute;inset:-40%;background:conic-gradient(from 0deg,transparent,rgba(255,255,255,.12),transparent 30%);animation:ccspin 14s linear infinite}
  .cc-hero>*{position:relative}
  @keyframes ccspin{to{transform:rotate(360deg)}}
  .cc-glass{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.25);backdrop-filter:blur(8px);border-radius:18px}
  .cc-ring{--p:0;width:92px;height:92px;border-radius:50%;background:conic-gradient(#fff calc(var(--p)*1%),rgba(255,255,255,.2) 0);display:grid;place-items:center;transition:--p 1s}
  .cc-ring>div{width:72px;height:72px;border-radius:50%;background:rgba(80,20,10,.55);display:grid;place-items:center;text-align:center;line-height:1}
  .cc-xpbar{height:10px;border-radius:99px;background:rgba(255,255,255,.22);overflow:hidden}
  .cc-xpbar>i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#fde68a,#fff);box-shadow:0 0 12px #fff;transition:width .9s cubic-bezier(.2,.8,.2,1)}
  .cc-tabs{display:inline-flex;padding:4px;border-radius:16px;background:#f1f5f9;gap:4px}
  .cc-tabs button{padding:8px 14px;border-radius:12px;font-weight:900;font-size:13px;color:#475569;transition:.2s}
  .cc-tabs button.on{background:#fff;color:var(--ink);box-shadow:0 4px 14px -6px rgba(15,23,42,.3)}
  .cc-card{background:var(--card);border:1px solid var(--line);border-radius:24px;box-shadow:0 10px 30px -20px rgba(15,23,42,.35)}
  .cc-lead{animation:ccin .45s cubic-bezier(.2,.8,.2,1)}
  @keyframes ccin{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
  .cc-call{position:relative;display:inline-flex;align-items:center;gap:10px;padding:16px 26px;border-radius:999px;font-weight:900;font-size:18px;color:#fff;background:linear-gradient(135deg,#22c55e,#059669);box-shadow:0 12px 26px -10px #059669}
  .cc-call:before,.cc-call:after{content:"";position:absolute;inset:0;border-radius:inherit;border:2px solid #22c55e;animation:ccpulse 1.8s ease-out infinite}
  .cc-call:after{animation-delay:.9s}
  @keyframes ccpulse{from{transform:scale(1);opacity:.8}to{transform:scale(1.35);opacity:0}}
  .cc-out{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:14px 8px;border-radius:18px;font-weight:900;font-size:13px;background:#fff;border:2px solid var(--line);transition:transform .15s,box-shadow .2s,border-color .2s}
  .cc-out:hover{transform:translateY(-3px);box-shadow:0 12px 24px -14px var(--c);border-color:var(--c)}
  .cc-out:active{transform:scale(.95)}
  .cc-out .i{font-size:26px;transition:transform .2s}
  .cc-out:hover .i{transform:scale(1.2) rotate(-6deg)}
  .cc-out .x{font-size:10px;font-weight:900;color:var(--c)}
  .cc-out kbd{position:absolute;top:6px;right:8px;font-size:10px;color:#94a3b8;font-family:inherit}
  .cc-out.sel{border-color:var(--c);box-shadow:0 0 0 4px color-mix(in srgb,var(--c) 18%,transparent)}
  .cc-chip{padding:6px 11px;border-radius:999px;font-size:12px;font-weight:800;background:#f1f5f9;color:#334155;border:1px solid transparent;transition:.15s;white-space:nowrap}
  .cc-chip:hover{background:#ffedd5;color:#9a3412}
  .cc-chip.on{background:var(--ink);color:#fff}
  .cc-badge{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:900;white-space:nowrap}
  .cc-in{padding:9px 12px;border-radius:14px;border:1px solid #cbd5e1;font-size:13px;font-weight:700;background:#fff;outline:none;transition:.15s}
  .cc-in:focus{border-color:var(--b);box-shadow:0 0 0 4px rgba(242,100,42,.15)}
  .cc-btn{padding:9px 14px;border-radius:14px;font-weight:900;font-size:13px;transition:.15s}
  .cc-btn:active{transform:scale(.96)}
  .cc-pod{display:flex;align-items:flex-end;justify-content:center;gap:10px}
  .cc-pod .p{flex:1;max-width:120px;text-align:center}
  .cc-pod .bar{border-radius:16px 16px 6px 6px;display:grid;place-items:center;color:#fff;font-weight:900;font-size:22px;animation:ccgrow .8s cubic-bezier(.2,.8,.2,1) both}
  @keyframes ccgrow{from{transform:scaleY(0);transform-origin:bottom}to{transform:scaleY(1);transform-origin:bottom}}
  .cc-row{transition:background .15s}
  .cc-row:hover{background:#fff7ed}
  .cc-tl{border-left:2px dashed #e2e8f0;margin-left:10px;padding-left:16px}
  .cc-tl>div{position:relative;margin-bottom:10px}
  .cc-tl>div:before{content:"";position:absolute;left:-23px;top:4px;width:12px;height:12px;border-radius:50%;background:var(--c,#cbd5e1);box-shadow:0 0 0 3px #fff}
  .cc-confetti{position:fixed;inset:0;pointer-events:none;z-index:9999}
  .cc-float{position:fixed;left:50%;top:46%;transform:translate(-50%,0);font-weight:900;font-size:34px;z-index:9998;pointer-events:none;text-shadow:0 4px 18px rgba(0,0,0,.18);animation:ccfloat 1.6s cubic-bezier(.2,.8,.2,1) forwards}
  @keyframes ccfloat{0%{opacity:0;transform:translate(-50%,20px) scale(.6)}20%{opacity:1;transform:translate(-50%,0) scale(1.15)}100%{opacity:0;transform:translate(-50%,-120px) scale(1)}}
  .cc-combo{position:fixed;left:50%;top:30%;transform:translateX(-50%);z-index:9998;pointer-events:none;font-weight:900;font-size:44px;background:linear-gradient(90deg,#f59e0b,#ef4444,#a855f7);-webkit-background-clip:text;background-clip:text;color:transparent;animation:cccombo 1.3s ease forwards}
  @keyframes cccombo{0%{opacity:0;transform:translateX(-50%) scale(.3) rotate(-10deg)}30%{opacity:1;transform:translateX(-50%) scale(1.2) rotate(3deg)}100%{opacity:0;transform:translateX(-50%) scale(1) translateY(-40px)}}
  .cc-bigtoast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9998;background:#0f172a;color:#fff;padding:14px 22px;border-radius:20px;box-shadow:0 20px 40px -10px rgba(0,0,0,.5);text-align:center;animation:ccup .5s cubic-bezier(.2,.8,.2,1)}
  .cc-bigtoast .t{font-weight:900;font-size:17px}.cc-bigtoast .s{font-size:13px;color:#fdba74;font-weight:700}
  .cc-bigtoast.out{opacity:0;transform:translate(-50%,20px);transition:.4s}
  @keyframes ccup{from{opacity:0;transform:translate(-50%,40px) scale(.9)}to{opacity:1;transform:translate(-50%,0)}}
  .cc-levelup{position:fixed;inset:0;z-index:9997;display:grid;place-items:center;background:rgba(15,23,42,.6);backdrop-filter:blur(6px);animation:ccfade .3s}
  .cc-levelup .box{background:radial-gradient(circle at 50% 0%,#fff7ed,#fff);border-radius:32px;padding:30px 40px;text-align:center;box-shadow:0 30px 60px -20px rgba(0,0,0,.5);animation:ccpop .6s cubic-bezier(.2,1.4,.4,1)}
  .cc-levelup .burst{font-size:72px;animation:ccbounce 1s ease infinite alternate}
  .cc-levelup .k{font-size:12px;letter-spacing:.3em;font-weight:900;color:#F2642A}.cc-levelup .n{font-size:36px;font-weight:900;color:#0f172a}.cc-levelup .nm{font-size:18px;font-weight:800;color:#475569;margin-bottom:14px}
  .cc-levelup button{padding:10px 20px;border-radius:14px;background:#F2642A;color:#fff;font-weight:900}
  @keyframes ccfade{from{opacity:0}}@keyframes ccpop{from{transform:scale(.5);opacity:0}}@keyframes ccbounce{to{transform:translateY(-10px) scale(1.06)}}
  .cc-shine{background:linear-gradient(110deg,#0f172a 45%,#F2642A 50%,#0f172a 55%);background-size:250% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:ccshine 4s linear infinite}
  @keyframes ccshine{to{background-position:-150% 0}}
  .cc-empty{animation:ccbounce 1.4s ease infinite alternate;display:inline-block}
  .cc-dot{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:#ef4444;color:#fff;font-size:10px;margin-left:4px;animation:ccbounce .8s ease infinite alternate}
  .cc-feedpop{position:fixed;right:18px;top:90px;z-index:9996;background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff;font-weight:900;font-size:13px;padding:12px 16px;border-radius:16px;box-shadow:0 16px 30px -12px rgba(0,0,0,.5);border-left:4px solid #F2642A;animation:ccslide .45s cubic-bezier(.2,.8,.2,1)}
  .cc-feedpop.out{opacity:0;transform:translateX(40px);transition:.4s}
  @keyframes ccslide{from{opacity:0;transform:translateX(60px)}}
  .cc-banner{position:relative;overflow:hidden;border-radius:20px;padding:12px 16px;color:#fff;display:flex;flex-wrap:wrap;align-items:center;gap:10px}
  .cc-banner:after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.25) 50%,transparent 70%);background-size:250% 100%;animation:ccshine 3s linear infinite;pointer-events:none}
  .cc-timer{font-variant-numeric:tabular-nums;font-weight:900;font-size:18px;background:rgba(0,0,0,.25);padding:4px 10px;border-radius:12px}
  .cc-tug{position:relative;height:34px;border-radius:99px;overflow:hidden;display:flex;background:#e2e8f0}
  .cc-tug>div{display:flex;align-items:center;padding:0 12px;color:#fff;font-weight:900;font-size:12px;transition:width 1s cubic-bezier(.2,.8,.2,1);white-space:nowrap}
  .cc-tug:after{content:"⚔️";position:absolute;left:var(--mid,50%);top:50%;transform:translate(-50%,-50%);font-size:20px;transition:left 1s;filter:drop-shadow(0 2px 4px rgba(0,0,0,.4))}
  .cc-wheel-wrap{position:relative;width:240px;height:240px;margin:0 auto}
  .cc-wheel{width:100%;height:100%;border-radius:50%;border:6px solid #fff;box-shadow:0 0 0 4px #F2642A,0 20px 40px -14px rgba(242,100,42,.7);transition:transform 4.2s cubic-bezier(.12,.75,.1,1);position:relative}
  .cc-wheel span{position:absolute;left:50%;top:50%;transform-origin:0 0;font-weight:900;font-size:15px;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.4)}
  .cc-wheel-pin{position:absolute;left:50%;top:-10px;transform:translateX(-50%);width:0;height:0;border-left:14px solid transparent;border-right:14px solid transparent;border-top:26px solid #0f172a;z-index:2;filter:drop-shadow(0 3px 3px rgba(0,0,0,.3))}
  .cc-wheel-hub{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:54px;height:54px;border-radius:50%;background:#fff;display:grid;place-items:center;font-size:22px;box-shadow:0 4px 10px rgba(0,0,0,.25);z-index:2}
  .cc-mission{display:flex;align-items:center;gap:12px;padding:12px;border-radius:18px;border:2px solid #f1f5f9;transition:.2s}
  .cc-mission.done{border-color:#fde68a;background:linear-gradient(135deg,#fffbeb,#fff)}
  .cc-mission .bar{height:8px;border-radius:99px;background:#f1f5f9;overflow:hidden}
  .cc-mission .bar i{display:block;height:100%;background:linear-gradient(90deg,#F2642A,#fbbf24);border-radius:99px;transition:width .8s}
  .cc-claim{animation:ccwiggle 1.2s ease infinite}
  @keyframes ccwiggle{0%,100%{transform:rotate(0)}10%{transform:rotate(-6deg) scale(1.06)}20%{transform:rotate(6deg) scale(1.06)}30%{transform:rotate(0)}}
  .cc-vs{font-size:28px;font-weight:900;background:linear-gradient(135deg,#F2642A,#a855f7);-webkit-background-clip:text;background-clip:text;color:transparent}
  .cc-invite{position:fixed;inset:0;z-index:9997;display:grid;place-items:center;background:rgba(15,23,42,.55);backdrop-filter:blur(5px);animation:ccfade .3s}
  .cc-invite .box{background:#fff;border-radius:28px;padding:26px;max-width:360px;text-align:center;animation:ccpop .5s cubic-bezier(.2,1.4,.4,1)}
  body.cc-opmode #crm-side, body.cc-opmode #crm-side-ov, body.cc-opmode .crm-actions, body.cc-opmode #crm-search-box, body.cc-opmode #header-count-badge, body.cc-opmode header button[onclick="crmToggleSide(true)"]{display:none!important}
  .cc-recdot{width:12px;height:12px;border-radius:50%;background:#ef4444;box-shadow:0 0 0 0 rgba(239,68,68,.6);animation:ccrec 1.2s infinite}
  @keyframes ccrec{70%{box-shadow:0 0 0 10px rgba(239,68,68,0)}100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}}
  .cc-spin{display:inline-block;animation:ccspin 1.2s linear infinite}
  @media (prefers-reduced-motion: reduce){.cc *,.cc-float,.cc-combo{animation:none!important;transition:none!important}}
  `;
  document.head.appendChild(st);
}

// ---------------------------------------------------------
// Render
// ---------------------------------------------------------
function typingInTab() {
  const a = document.activeElement;
  return a && a.closest && a.closest('#tab-calls') && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox'));
}
function render(force) {
  const el = document.getElementById('tab-calls');
  if (!el) return;
  if (!force && typingInTab()) return; // realtime yangilanishi yozayotgan matnni o'chirmasin
  // 🎓 Akademiya: fon/realtime yangilanishlari o'qish, test yoki videoni qayta chizib buzmasin
  const acadNav = C.acadNav; C.acadNav = false;
  if (C.view === 'academy' && !acadNav && document.getElementById('cc-academy') && (!force || window.crmAcademy?.busy?.())) return;
  injectStyles(); loadStaff();
  const C2 = crm();
  if (!C2.eduLinks && window.crmLoadEduLinks) window.crmLoadEduLinks().then(m => { if (m && Object.keys(m).length && currentTab === 'calls') render(true); });
  applyOperatorMode(); loadLogs(); duelInvites();
  if (C.view === 'ops' && !isAdmin()) C.view = 'work';
  const academyHtml = () => '<div id="cc-academy"><div class="cc-card p-4 text-sm font-bold text-slate-500">⏳ Akademiya yuklanmoqda…</div></div>';
  const body = { work: workHtml, agenda: agendaHtml, trials: trialsHtml, list: listHtml, board: boardHtml, games: gamesHtml, ops: opsHtml, orders: ordersHtml, classes: classesHtml, academy: academyHtml }[C.view] || workHtml;
  el.innerHTML = `<div class="cc space-y-4">${heroHtml()}${gameBanners()}${tabsHtml()}${['work', 'list', 'board', 'orders'].includes(C.view) ? classStrip() : ''}${body()}</div>`;
  if (C.view === 'work') { const n = document.getElementById('cc-note'); if (n && C.note) n.value = C.note; }
  if (C.view === 'academy' && window.crmAcademy) window.crmAcademy.mount(document.getElementById('cc-academy'), { track: 'call', me: me(), isAdmin: isAdmin() });
  if (me() && brActive(me()) && !document.getElementById('cc-break')) brShow();
}

// 🏁 STRATEGIK MAQSAD: masalan 18-dekabrgacha +50 yangi o'quvchi (O'qishga yozildi)
const GG_DEF = { n: 50, date: '2026-12-18', from: '2026-12-10' };
const ggCfg = () => { const g = state.callGrowGoal; if (g?.off) return null; return g && g.date ? g : (dayKey() <= GG_DEF.date ? GG_DEF : null); };
function wdLeft(from, to) { let k = 0; const x = new Date(from + 'T12:00:00'), e = new Date(to + 'T12:00:00'); while (x <= e) { if (x.getDay() !== 0) k++; x.setDate(x.getDate() + 1); } return k; }
function ggInfo() {
  const g = ggCfg(); if (!g) return null;
  if (!C.orders) { loadOrders(); return null; }
  const td = dayKey(), O = C.orders, t0 = new Date(g.from + 'T00:00:00').getTime();
  const enr = O.filter(o => o.status === 'enrolled' && new Date(o.updated_at || o.created_at).getTime() >= t0);
  const done = enr.length, rem = Math.max(0, g.n - done), days = Math.max(1, wdLeft(td, g.date));
  const past = O.filter(o => o.trial_at && new Date(o.trial_at).getTime() < startOfDay() && o.status !== 'cancelled');
  const came = past.filter(o => ['came', 'enrolled'].includes(o.status)).length, enrAll = O.filter(o => o.status === 'enrolled').length;
  const show = past.length >= 5 ? Math.max(0.15, came / past.length) : 0.6;          // sinovga kelish %
  const conv = came >= 3 ? Math.max(0.15, Math.min(1, enrAll / came)) : 0.5;          // kelgandan o'qishga %
  const L = allLogs().filter(isCall).filter(l => new Date(l.t).getTime() >= now() - 7 * 864e5);
  const tpc = L.length >= 20 ? Math.max(0.03, L.filter(l => l.k === 'trial').length / L.length) : 0.1; // qo'ng'iroqdan sinovga %
  const perDay = rem / days, trialsDay = perDay / (show * conv), cameDay = perDay / conv, callsDay = trialsDay / tpc;
  const todayEnr = enr.filter(o => new Date(o.updated_at || o.created_at).getTime() >= startOfDay()).length;
  const elapsed = Math.max(1, wdLeft(g.from, td) - 1 + (todayEnr ? 1 : 0)), pace = done / elapsed;
  const eta = pace > 0 ? Math.ceil(rem / pace) : Infinity;
  const pipe = O.filter(o => o.status === 'new' && o.trial_at && new Date(o.trial_at).getTime() >= startOfDay()).length;
  const expect = Math.round(pipe * show * conv);
  return { ...g, done, rem, days, show, conv, tpc, perDay, trialsDay, cameDay, callsDay, todayEnr, pace, eta, pipe, expect, pct: Math.min(100, Math.round(done * 100 / g.n)) };
}
function ggHtml() {
  const x = ggInfo(); if (!x) return '';
  const d = new Date(x.date + 'T12:00:00'), dTxt = `${d.getDate()}-${['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][d.getMonth()]}`;
  const ok = x.rem <= 0, st = ok ? ['🏆', 'Maqsadga yetildi!', '#34d399'] : x.pace >= x.perDay ? ['🟢', `Sur’at yetarli — ~${x.eta} ish kunida yetamiz`, '#34d399'] : x.pace >= x.perDay * 0.8 ? ['🟡', 'Biroz orqada — tezlashtirish kerak', '#fbbf24'] : ['🔴', `Orqada — joriy sur’atda ${isFinite(x.eta) ? x.eta : '∞'} ish kuni kerak, bizda ${x.days}`, '#f87171'];
  const r = v => v >= 10 ? Math.ceil(v) : Math.ceil(v * 10) / 10;
  const box = (i, v, l) => `<div style="background:rgba(255,255,255,.1);border-radius:16px;padding:10px"><div style="font-size:20px;font-weight:900">${i} ${v}</div><div style="font-size:10px;font-weight:800;opacity:.8">${l}</div></div>`;
  return `<div style="border-radius:24px;padding:16px;margin-top:12px;color:#fff;background:linear-gradient(135deg,#0f172a,#7c2d12 60%,#c2410c)">
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:flex-start">
      <div><div style="font-size:10px;font-weight:900;letter-spacing:.08em;opacity:.75">🏁 STRATEGIK MAQSAD</div>
        <div style="font-size:18px;font-weight:900">${dTxt}gacha +${x.n} yangi o‘quvchi</div>
        <div style="font-size:11px;font-weight:700;opacity:.85">${Number(x.from.slice(8))}-${['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][Number(x.from.slice(5, 7)) - 1]}dan beri “O‘qishga yozildi” · bugun +${x.todayEnr}</div></div>
      <div style="text-align:right"><div style="font-size:34px;font-weight:900;line-height:1">${x.done}<span style="font-size:16px;opacity:.7">/${x.n}</span></div>
        <div style="font-size:10px;font-weight:900;opacity:.8">${x.days} ish kuni qoldi</div>
        ${isAdmin() ? `<button onclick="callCrm.ggEdit()" style="margin-top:4px;background:#fff;color:#7c2d12;border-radius:10px;padding:4px 10px;font-size:11px;font-weight:900">✏️ O‘zgartirish</button>` : ''}</div>
    </div>
    <div style="height:12px;border-radius:99px;background:rgba(255,255,255,.15);margin-top:10px;overflow:hidden"><div style="height:100%;width:${x.pct}%;border-radius:99px;background:linear-gradient(90deg,#fbbf24,#34d399)"></div></div>
    <div style="margin-top:8px;font-size:12px;font-weight:900;color:${st[2]}">${st[0]} ${st[1]}</div>
    ${ok ? '' : `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin-top:10px">
      ${box('🎓', r(x.perDay), 'kuniga o‘qishga yozilishi kerak')}
      ${box('✅', r(x.cameDay), 'kuniga sinovga kelishi kerak')}
      ${box('📝', r(x.trialsDay), 'kuniga sinovga yozish kerak')}
      ${box('📞', Math.ceil(x.callsDay), 'kuniga qo‘ng‘iroq kerak')}
    </div>
    <div style="font-size:11px;font-weight:700;opacity:.85;margin-top:8px">📊 Voronka (haqiqiy): qo‘ng‘iroq→sinov ${Math.round(x.tpc * 100)}% · sinovga kelish ${Math.round(x.show * 100)}% · keldi→o‘qishga ${Math.round(x.conv * 100)}% · 🗓 oldinda ${x.pipe} ta sinov ≈ ${x.expect} ta o‘quvchi</div>
    <div style="font-size:11px;font-weight:800;margin-top:6px">💡 Eng katta richag: ${x.show < 0.6 ? 'sinovga KELISHNI oshirish — kechqurun + ertalab eslatma, manzil va vaqtni SMS qiling' : x.conv < 0.5 ? 'kelganlarni O‘QISHGA yozish — dars oxirida ota-ona bilan uchrashuv va vaucher muddati' : 'ko‘proq SINOVGA yozish — qo‘ng‘iroq hajmini oshiring, 17:00–20:00 da tering'}</div>`}
  </div>`;
}
function heroHtml() {
  const name = me();
  const ops = operators();
  const st = statsFor(name);
  const lv = levelOf(st.allXp);
  const goal = dailyGoal(), pct = Math.min(100, Math.round(st.todayCalls / goal * 100));
  const due = (state.students || []).filter(s => s.nextCall && new Date(s.nextCall).getTime() <= endOfDay() && !['Keldi', 'Kelmaydi'].includes(s.callStatus) && (!s.callOp || s.callOp === name)).length;
  const rank = board('today').findIndex(r => r.name === name);
  const pick = `<select onchange="callCrm.setMe(this.value)" class="cc-in" style="color:#0f172a;max-width:220px">
      <option value="">— Men kimman? —</option>${ops.map(o => `<option ${o === name ? 'selected' : ''}>${esc(o)}</option>`).join('')}<option value="__new">➕ Yangi ism…</option></select>`;
  const kiosk = crm().isKiosk && crm().isKiosk();
  return `
  <div class="cc-hero">
    <div class="flex flex-wrap items-center gap-4">
      <div class="cc-ring" style="--p:${pct}"><div><div class="text-2xl font-black">${st.todayCalls}</div><div class="text-[10px] font-bold opacity-80">/ ${goal} bugun</div></div></div>
      <div class="flex-1 min-w-[220px]">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-2xl">${lv.icon}</span>
          <span class="text-xl font-black">${esc(name || 'Operator')}</span>
          <span class="cc-glass px-2.5 py-1 text-[11px] font-black">${lv.n}-daraja · ${esc(lv.name)}</span>
          ${C.combo >= 2 && now() - C.lastAt < 4 * 60000 ? `<span class="cc-glass px-2.5 py-1 text-[11px] font-black">🔥 combo ×${C.combo}</span>` : ''}
        </div>
        <div class="mt-2 cc-xpbar"><i style="width:${lv.pct}%"></i></div>
        <div class="mt-1 text-[11px] font-bold opacity-90">${nf(st.allXp)} XP${lv.to ? ` · keyingi darajagacha ${nf(lv.to - st.allXp)} XP` : ' · eng yuqori daraja!'}</div>
      </div>
      <div class="grid grid-cols-4 gap-2 text-center">
        ${[['⚡', st.todayXp, 'XP bugun'], ['📝', st.todayTrial, 'sinov'], ['✅', st.todayCame, 'keldi'], ['🏆', rank >= 0 ? `#${rank + 1}` : '—', 'reyting']].map(([i, v, l]) => `
          <div class="cc-glass px-3 py-2 min-w-[70px]"><div class="text-lg font-black">${i} ${v}</div><div class="text-[10px] font-bold opacity-85">${l}</div></div>`).join('')}
      </div>
    </div>
    <div class="mt-3 flex flex-wrap items-center gap-2 text-xs">
      ${kiosk || !crm().profile?.full_name ? pick : ''}
      <button onclick="callCrm.setView('agenda')" class="cc-glass px-3 py-1.5 font-black">📅 Bugun qayta qo‘ng‘iroq: ${due} →</button>
      ${name ? (() => { const a = brActive(name), L = brLeft(name); return a ? `<button onclick="callCrm.brShow()" class="cc-glass px-3 py-1.5 font-black">☕ Tanaffusda…</button>` : `<button onclick="callCrm.brStart()" class="cc-glass px-3 py-1.5 font-black ${L.std || L.bonus ? '' : 'opacity-60'}" title="Kuniga ${BR_STD} ta oddiy + har 10 ta sinov darsiga 1 ta bonus, ${BR_MIN} daqiqadan">☕ Coffee break · ${L.std}${L.bonus ? ` + 🎁${L.bonus}` : ''}</button>`; })() : ''}
      <button onclick="callCrm.toggleSound()" class="cc-glass px-3 py-1.5 font-black">${C.sound ? '🔊 Ovoz' : '🔇 Ovozsiz'}</button>
      ${isAdmin() ? `<button onclick="callCrm.settings()" class="cc-glass px-3 py-1.5 font-black">⚙️ Operatorlar va maqsad</button>` : ''}
    </div>${brAdminHtml()}${ggHtml()}${window.crmBrCmp ? crmBrCmp.html('call', () => { if (currentTab === 'calls') render(false); }) : ''}
  </div>`;
}
function tabsHtml() {
  const t = (k, l) => `<button class="${C.view === k ? 'on' : ''}" onclick="callCrm.setView('${k}')">${l}</button>`;
  return `<div class="flex flex-wrap items-center justify-between gap-2"><div class="cc-tabs">${t('work', '🎧 Ish rejimi')}${t('agenda', `📅 Qayta aloqa${agendaCount() ? ` <span class="cc-dot">${agendaCount()}</span>` : ''}`)}${t('trials', `📝 Sinov darsi${trialCount() ? ` <span class="cc-dot">${trialCount()}</span>` : ''}`)}${t('list', '📋 Ro‘yxat')}${t('classes', '🏫 Sinflar')}${t('games', `🎮 Musobaqa${activeGames().length ? ` <span class="cc-dot">${activeGames().length}</span>` : ''}`)}${t('orders', '📦 Buyurtmalar')}${t('board', '🏆 Reyting')}${t('academy', '🎓 Akademiya' + (window.crmAcademy?.badge && me() ? crmAcademy.badge('call', me()) : ''))}${isAdmin() ? t('ops', '👥 Operatorlar') : ''}</div>
    <div class="text-[11px] text-slate-500 font-bold hidden md:block">Klaviatura: <b>C</b> qo‘ng‘iroq · <b>1–6</b> natija · <b>S</b> o‘tkazib yuborish</div></div>`;
}
const stBadge = st => { const [bg, fg, ic] = ST_STYLE[st || 'Yangi'] || ST_STYLE['Yangi']; return `<span class="cc-badge" style="background:${bg};color:${fg}">${ic} ${esc(st || 'Yangi')}</span>`; };

function timelineHtml(s) {
  const L = (s.callLog || []).slice().reverse();
  if (!L.length) return '<div class="text-xs text-slate-400 font-bold">Hali qo‘ng‘iroq qilinmagan — birinchi bo‘ling! ✨</div>';
  return `<div class="cc-tl">${L.slice(0, 8).map(l => { const o = OUTCOMES.find(x => x.k === l.k); return `
    <div style="--c:${o?.color || '#cbd5e1'}"><div class="text-xs font-black text-slate-800">${o?.icon || '📞'} ${esc(o?.label || l.st)} <span class="text-slate-400 font-bold">· ${esc(l.by || '')} · ${fmtWhen(new Date(l.t).getTime())}</span> ${l.xp ? `<span class="text-[10px] font-black" style="color:${o?.color}">+${l.xp}</span>` : ''}</div>
    ${l.note ? `<div class="text-xs text-slate-600 font-semibold mt-0.5">“${esc(l.note)}”</div>` : ''}${audioOf(s, l)}</div>`; }).join('')}</div>`;
}

function nextPanelHtml() {
  if (!C.pending) return '';
  const o = OUTCOMES.find(x => x.k === C.pending);
  const q = (k, l) => `<button class="cc-chip" onclick="callCrm.finish('${k}')">${l}</button>`;
  return `<div id="cc-next-panel" class="rounded-2xl p-4 border-2" style="border-color:${o.color};background:color-mix(in srgb,${o.color} 7%,#fff);animation:ccin .3s">
    <div class="font-black text-sm mb-2">${o.icon} ${o.k === 'trial' ? 'Sinov darsi qachon? (shu vaqtda eslatamiz)' : 'Qachon qayta qo‘ng‘iroq qilamiz?'}</div>
    <div class="flex flex-wrap gap-2 items-center">
      ${q('2h', '⏱ 2 soatdan keyin')}${q('eve', '🌆 Bugun 18:00')}${q('tom', '☀️ Ertaga 10:00')}${q('3d', '📆 3 kundan keyin')}${q('wk', '🗓 1 haftadan keyin')}
      <input type="datetime-local" id="cc-next" class="cc-in" value="${C.nextAt || toLocalInput(quickNext('tom'))}">
      <button class="cc-btn text-white" style="background:${o.color}" onclick="callCrm.finish('custom')">Saqlash ✔</button>
      <button class="cc-btn bg-slate-100 text-slate-600" onclick="callCrm.finish('none')">Sanasiz</button>
      <button class="cc-btn text-slate-400" onclick="callCrm.cancelPending()">✕</button>
    </div></div>`;
}

function workHtml() {
  if (!me()) return `<div class="cc-card p-10 text-center"><div class="text-5xl cc-empty">🙋</div><div class="mt-3 text-lg font-black">Avval kim ekaningizni tanlang</div><div class="text-sm text-slate-500 font-semibold">Yuqoridagi “Men kimman?” ro‘yxatidan ismingizni tanlang — XP va reyting shunga yoziladi.</div></div>`;
  const s = currentLead();
  const q = workQueue();
  if (!s) return `<div class="cc-card p-10 text-center"><div class="text-6xl cc-empty">🏖️</div><div class="mt-3 text-xl font-black cc-shine">Navbat bo‘sh — barakalla!</div><div class="text-sm text-slate-500 font-semibold mt-1">Hozircha qo‘ng‘iroq qilinadigan lid qolmadi. Qayta qo‘ng‘iroq vaqti kelganda shu yerda paydo bo‘ladi.</div>
    ${C.skipped.size ? `<button class="cc-btn mt-4 bg-slate-900 text-white" onclick="callCrm.unskip()">↩️ O‘tkazib yuborilganlarni qaytarish (${C.skipped.size})</button>` : ''}</div>`;
  const ph = phoneOf(s);
  const due = s.nextCall && new Date(s.nextCall).getTime() <= now();
  const tries = (s.callLog || []).length;
  const hot = (Number(s.score) || 0) >= 60;
  return `
  <div class="grid lg:grid-cols-[1fr_320px] gap-4">
    <div class="cc-card p-5 sm:p-6 cc-lead" id="cc-lead">
      <div class="flex flex-wrap items-center gap-2 text-[11px] font-black">
        ${due ? `<span class="cc-badge" style="background:#fee2e2;color:#b91c1c">⏰ Qayta qo‘ng‘iroq vaqti: ${fmtWhen(new Date(s.nextCall).getTime())}</span>` : `<span class="cc-badge" style="background:#e0e7ff;color:#3730a3">🆕 Navbatdagi lid</span>`}
        ${stBadge(s.callStatus)}
        ${hot ? '<span class="cc-badge" style="background:#ffedd5;color:#c2410c">🔥 Yuqori ball</span>' : ''}
        ${tries ? `<span class="cc-badge" style="background:#f1f5f9;color:#475569">${tries}-urinish</span>` : ''}
        <span class="ml-auto text-slate-400">Navbatda: ${q.length} ta</span>
      </div>
      <div class="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div class="text-3xl sm:text-4xl font-black text-slate-900 leading-tight">${esc((window.crmPrettyName ? crmPrettyName(s) : s.fullName))} ${window.crmCopyBtn ? crmCopyBtn(s.id) : ''}</div>
          <div class="mt-1 text-sm font-bold text-slate-500">${esc(s.className || '')}${s.className ? '-sinf' : ''} · ${esc(crm().schoolName || '')} · Ball: <b class="text-slate-900">${esc(s.score ?? '—')}</b>${s.callOp ? ` · 🎧 ${esc(s.callOp)}` : ''}</div>
          ${s.note ? `<div class="mt-2 text-xs font-semibold text-slate-600 bg-slate-50 rounded-xl px-3 py-2 inline-block">🗒 ${esc(s.note)}</div>` : ''}
        </div>
        <div class="text-right">
          <a href="${telHref(ph)}" onclick="callCrm.dialed(${s.id})" class="cc-call">📞 ${esc(ph)}</a>
          <div class="mt-2 flex justify-end">${recHtml(s.id)}</div>
          <div class="mt-2 flex justify-end gap-2"><button class="cc-chip" onclick="navigator.clipboard.writeText('${esc(ph)}');showToast('Nusxalandi','📋')">📋 Nusxa</button>
          ${s.parentPhone && s.parentPhone !== ph ? `<a class="cc-chip" href="${telHref(s.parentPhone)}">👪 ${esc(s.parentPhone)}</a>` : ''}</div>
        </div>
      </div>
      <div class="mt-5 grid grid-cols-3 sm:grid-cols-6 gap-2">
        ${OUTCOMES.map(o => `<button class="cc-out ${C.pending === o.k ? 'sel' : ''}" style="--c:${o.color}" onclick="callCrm.out(${s.id},'${o.k}')"><kbd>${o.key}</kbd><span class="i">${o.icon}</span><span>${o.label}</span><span class="x">+${o.xp} XP</span></button>`).join('')}
      </div>
      <div class="mt-4">${nextPanelHtml()}</div>
      <div class="mt-3">
        <textarea id="cc-note" rows="2" oninput="callCrm.note=this.value" placeholder="Izoh: nima dedi? (masalan: onasi bilan gaplashib, ertaga javob beradi)" class="cc-in w-full"></textarea>
        <div class="mt-2 flex flex-wrap gap-1.5">${NOTE_CHIPS.map(n => `<button class="cc-chip" onclick="callCrm.addNote('${esc(n)}')">${esc(n)}</button>`).join('')}</div>
      </div>
      ${scriptHtml(s)}
      <div class="mt-4 flex flex-wrap justify-between gap-2">
        <button class="cc-btn bg-slate-100 text-slate-600" onclick="callCrm.skip(${s.id})">⏭ O‘tkazib yuborish</button>
        <span class="flex gap-2"><button class="cc-btn text-white" style="background:linear-gradient(135deg,#2563eb,#7c3aed)" onclick="callCrm.order(${s.id})">📦 Buyurtma</button><button class="cc-btn bg-slate-100 text-slate-600" onclick="callCrm.open(${s.id})">🗂 To‘liq tarix</button></span>
      </div>
    </div>
    <div class="space-y-4">
      <div class="cc-card p-4"><div class="font-black text-sm mb-3">🕘 Qo‘ng‘iroqlar tarixi</div>${timelineHtml(s)}</div>
      <div class="cc-card p-4"><div class="font-black text-sm mb-2">⏭ Keyingilar</div>
        ${q.filter(x => x.id !== s.id).slice(0, 5).map((x, i) => `<button onclick="callCrm.jump(${x.id})" class="w-full flex items-center gap-2 py-2 border-b border-slate-100 last:border-0 text-left cc-row rounded-lg px-1">
          <span class="w-6 h-6 rounded-full bg-slate-100 text-[11px] font-black grid place-items-center">${i + 2}</span>
          <span class="flex-1 min-w-0"><span class="block text-xs font-black truncate">${esc((window.crmPrettyName ? crmPrettyName(x) : x.fullName))}</span><span class="block text-[10px] text-slate-500 font-bold">${x.nextCall ? '⏰ ' + fmtWhen(new Date(x.nextCall).getTime()) : 'ball ' + esc(x.score ?? '—')}</span></span>${stBadge(x.callStatus)}</button>`).join('') || '<div class="text-xs text-slate-400 font-bold">Boshqa lid yo‘q</div>'}
      </div>
      ${miniBoardHtml()}
    </div>
  </div>`;
}

function miniBoardHtml() {
  const b = board('today').slice(0, 5);
  const medal = ['🥇', '🥈', '🥉', '4', '5'];
  return `<div class="cc-card p-4"><div class="flex items-center justify-between mb-2"><div class="font-black text-sm">🏆 Bugungi reyting</div><button class="text-[11px] font-black text-orange-600" onclick="callCrm.setView('board')">Hammasi →</button></div>
    ${b.length ? b.map((r, i) => `<div class="flex items-center gap-2 py-1.5 ${r.name === me() ? 'bg-orange-50 rounded-xl px-2 -mx-2' : ''}"><span class="w-6 text-center font-black">${medal[i]}</span><span class="flex-1 text-xs font-black truncate">${esc(r.name)}</span><span class="text-[11px] font-bold text-slate-500">${r.calls} 📞</span><span class="text-xs font-black text-orange-600">${nf(r.xp)} XP</span></div>`).join('') : '<div class="text-xs text-slate-400 font-bold">Bugun hali hech kim boshlamadi — birinchi bo‘ling! 🚀</div>'}</div>`;
}

function boardHtml() {
  const per = C.boardPer || 'today';
  const b = board(per);
  const top = [b[1], b[0], b[2]];
  const H = [110, 150, 85], col = ['#94a3b8', '#F2642A', '#c2410c'], md = ['🥈', '🥇', '🥉'];
  const st = statsFor(me());
  const got = new Set(LS.get('callBadges:' + me(), []));
  // Voronka (shu maktab bo'yicha)
  const S = (state.students || []).filter(s => phoneOf(s) && (C.cls === 'ALL' || String(s.className) === C.cls));
  const fun = [['Jami lid', S.length, '#6366f1'], ['Bog‘lanildi', S.filter(s => ['Bog‘lanildi', 'Sinov darsiga yozildi', 'Keldi'].includes(s.callStatus)).length, '#f59e0b'], ['Sinovga yozildi', S.filter(s => ['Sinov darsiga yozildi', 'Keldi'].includes(s.callStatus)).length, '#3b82f6'], ['Keldi', S.filter(s => s.callStatus === 'Keldi').length, '#10b981']];
  return `
  <div class="grid lg:grid-cols-2 gap-4">
    <div class="cc-card p-5">
      <div class="flex items-center justify-between"><div class="font-black">🏆 Reyting${clsTitle()}</div>
        <div class="cc-tabs"><button class="${per === 'today' ? 'on' : ''}" onclick="callCrm.boardPer='today';callCrm.render()">Bugun</button><button class="${per === 'week' ? 'on' : ''}" onclick="callCrm.boardPer='week';callCrm.render()">Hafta</button></div></div>
      ${b.length ? `<div class="cc-pod mt-6">${top.map((r, i) => r ? `<div class="p"><div class="text-3xl">${md[i]}</div><div class="text-xs font-black truncate">${esc(r.name)}</div><div class="text-[11px] font-bold text-slate-500 mb-1">${nf(r.xp)} XP</div><div class="bar" style="height:${H[i]}px;background:linear-gradient(180deg,${col[i]},${col[i]}cc);animation-delay:${i * 0.12}s">${i === 1 ? 1 : i === 0 ? 2 : 3}</div></div>` : '<div class="p"></div>').join('')}</div>
      <table class="w-full text-xs mt-5"><thead><tr class="text-slate-400 text-[10px] uppercase"><th class="text-left py-1">#</th><th class="text-left">Operator</th><th>📞</th><th>📝</th><th>✅</th><th>Konv.</th><th class="text-right">XP</th></tr></thead><tbody>
        ${b.map((r, i) => `<tr class="border-t border-slate-100 ${r.name === me() ? 'bg-orange-50' : ''}"><td class="py-2 font-black">${i + 1}</td><td class="font-black">${esc(r.name)}</td><td class="text-center font-bold">${r.calls}</td><td class="text-center font-bold">${r.trial}</td><td class="text-center font-bold">${r.came}</td><td class="text-center font-bold">${r.calls ? Math.round(r.trial / r.calls * 100) : 0}%</td><td class="text-right font-black text-orange-600">${nf(r.xp)}</td></tr>`).join('')}
      </tbody></table>` : '<div class="py-10 text-center text-slate-400 font-bold">Hali natija yo‘q</div>'}
    </div>
    <div class="space-y-4">
      <div class="cc-card p-5"><div class="font-black mb-3">🎯 Voronka${clsTitle()}</div>
        ${fun.map(([l, v, c], i) => { const w = fun[0][1] ? Math.max(4, v / fun[0][1] * 100) : 0; return `<div class="mb-2"><div class="flex justify-between text-xs font-black"><span>${l}</span><span>${nf(v)}${i ? ` · ${fun[0][1] ? Math.round(v / fun[0][1] * 100) : 0}%` : ''}</span></div><div class="h-3 rounded-full bg-slate-100 overflow-hidden mt-1"><div style="width:${w}%;background:${c};height:100%;border-radius:99px;transition:width 1s"></div></div></div>`; }).join('')}
      </div>
      ${coachHtml()}
      ${qualityHtml()}
      <div class="cc-card p-5"><div class="font-black mb-3">🎖 Nishonlarim <span class="text-xs text-slate-400">(${got.size}/${BADGES.length})</span></div>
        <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">${BADGES.map(bd => { const ok = got.has(bd.id) || bd.test(st); return `<div class="rounded-2xl p-2 text-center border ${ok ? 'border-orange-200 bg-orange-50' : 'border-slate-100 bg-slate-50 opacity-50 grayscale'}" title="${esc(bd.name)}"><div class="text-2xl">${bd.icon}</div><div class="text-[10px] font-black leading-tight mt-1">${esc(bd.name)}</div></div>`; }).join('')}</div>
      </div>
    </div>
  </div>`;
}

// =========================================================
// 📜 QO'NG'IROQ SKRIPTI (Registon o'quv markazi · test + voucher) va ✅ SIFAT SAVOLLARI
// =========================================================
const SCRIPT_DEF = {
  price: 455000, price7: 520000, grade7: 7, disc: 75000, months: 2,
  steps: [
    { k: 'greet', icon: '👋', title: 'Salomlashish', text: 'Assalomu alaykum! Men Registon o‘quv markazidan {operator}. {ism}ning ota-onasi bilan gaplashyapmanmi? Bir daqiqa vaqtingiz bormi?' },
    { k: 'reason', icon: '📝', title: 'Qo‘ng‘iroq sababi', text: 'Yaqinda {maktab}da o‘quvchilar uchun bepul bilim testi o‘tkazdik. {ism} ham qatnashdi va {ball} ball to‘pladi — tabriklaymiz! 👏' },
    { k: 'perks', icon: '🏫', title: 'Registon qulayliklari', text: 'Registon o‘quv markazida farzandingiz uchun:' },
    { k: 'voucher', icon: '🎁', title: 'Maxsus voucher', text: 'Testda qatnashgani uchun {ism}ga Registon o‘quv markazidan maxsus sovg‘a — voucher: {oy} oy davomida har oy {chegirma} so‘m chegirma. Ya’ni {oy} oy davomida farzandingiz {narx} emas, {yangi_narx} so‘mdan o‘qiydi.' },
    { k: 'need', icon: '❓', title: 'Ehtiyojni aniqlash', text: '{ism} qaysi fanga ko‘proq qiziqadi — ingliz tili, matematika, rus tili? Qaysi vaqt qulay — ertalabmi yoki tushdan keyinmi?' },
    { k: 'trial', icon: '📅', title: 'Sinov darsiga taklif', text: 'Avval farzandingizni bepul sinov darsiga taklif qilamiz — o‘zingiz ko‘rib, keyin qaror qilasiz. [kun] kuni soat [vaqt] da qulaymi?' },
    { k: 'close', icon: '🤝', title: 'Yakunlash', text: 'Unda [kun] kuni soat [vaqt] da kutamiz. Voucher {ism} nomiga yozib qo‘yildi. Savollaringiz bo‘lsa shu raqamga bemalol qo‘ng‘iroq qiling. Rahmat, yaxshi kun tilayman!' }
  ],
  perks: ['📚 Haftada 3 kun asosiy + 3 kun qo‘shimcha dars', '📖 Kitob va qo‘llanma materiallar to‘lov ichida beriladi', '👩‍🏫 2 ta ustoz: asosiy ustoz va qo‘shimcha ustoz', '📊 Har oy Kids Mock — matematika va ingliz tili natijasi bepul tekshiriladi', '👤 Alohida menejer farzandingizning o‘qishi bilan shaxsan shug‘ullanadi', '👨‍👩‍👧 Ota-onalar guruhi va yiliga 2 marta ota-onalar majlisi', '🎉 Kids Karnaval va bolalar uchun turli eventlar'],
  objections: [
    ['💸 Qimmat ekan', 'Tushunaman. Lekin {narx} so‘m ichida haftada 6 kun dars, 2 ta ustoz, kitoblar, har oylik Kids Mock va shaxsiy menejer bor — alohida repetitor bundan ancha qimmatga tushadi. Ustiga {oy} oy davomida {yangi_narx} so‘mdan o‘qiydi.'],
    ['⏰ Vaqtimiz yo‘q', 'Bizda ertalabki va tushdan keyingi guruhlar bor — maktab smenasiga moslab tanlaymiz. Qaysi smenada o‘qiydi?'],
    ['🤔 O‘ylab ko‘ramiz', 'Albatta. Shoshilmang — avval bepul sinov darsiga kelib ko‘ring, keyin qaror qilasiz. Voucher esa cheklangan muddatga amal qiladi. [kun] kuni qulaymi?'],
    ['🚗 Uzoq ekan', 'Tushunaman. Darslar haftada 3 kun asosiy — yo‘lga arziydi. Sinov darsiga bir kelib ko‘ring, sharoitni o‘zingiz baholaysiz.'],
    ['🏫 Boshqa markazga boradi', 'Juda yaxshi, o‘qishga e’tibor beryapsiz! Bizda har oy Kids Mock orqali natijani bepul tekshiramiz — solishtirib ko‘rish uchun sinov darsimizga ham keling.'],
    ['👨‍👩‍👦 Otasi bilan maslahatlashaman', 'Albatta, maslahatlashing. Qachon qayta qo‘ng‘iroq qilsam qulay — bugun kechqurunmi yoki ertaga?']
  ]
};
const QC_TALK = [['greet', 'Registon o‘quv markazini va o‘zingizni tanishtirdingizmi?'], ['reason', 'Test va o‘quvchining natijasini aytdingizmi?'], ['perks', 'Qulayliklarni aytdingizmi (3+3 dars, 2 ustoz, kitoblar, Kids Mock, menejer, eventlar)?'], ['voucher', 'Narx va voucherni aniq aytdingizmi ({narx} → {oy} oy {yangi_narx})?'], ['need', 'Ehtiyojni (fan, qulay vaqt) so‘radingizmi?'], ['trial', 'Sinov darsiga yoki qayta qo‘ng‘iroqqa aniq kun va soat kelishdingizmi?'], ['close', 'E’tirozga javob berib, xayrlashuvda keyingi qadamni takrorladingizmi?']];
// 📝 Ochiq savollar: o'ylab, o'z so'zlari bilan javob beriladi (har qo'ng'iroqda 3 tasi, aylanib turadi)
const QO = [
  ['next', 'Keyingi qadam nima bo‘ldi: aniq kun, soat va kim keladi? Kelishilmagan bo‘lsa — nega va qachon qayta qo‘ng‘iroq qilasiz?'],
  ['need', 'Ota-ona yoki o‘quvchi aynan nimaga qiziqdi va nega? Ularning o‘z so‘zlarini yozing.'],
  ['obj', 'Qanday e’tiroz yoki shubha bildirildi va siz unga aynan qanday javob berdingiz?'],
  ['result', 'Test natijasini qanday tushuntirdingiz va ota-ona bunga qanday munosabat bildirdi?'],
  ['price', 'Narx va voucher haqida gapirganda ota-onaning reaksiyasi qanday bo‘ldi? Nima dedi?'],
  ['better', 'Shu qo‘ng‘iroqda nimani boshqacha qilganingizda natija yaxshiroq bo‘lardi?'],
  ['who', 'Kim bilan gaplashdingiz (ota, ona, o‘quvchi) va qaror kimning qo‘lida ekanini qanday bildingiz?'],
  ['perk', 'Qaysi qulaylikni aytganingizda eng ko‘p qiziqish bildirildi va nega deb o‘ylaysiz?'],
  ['time', 'O‘quvchining bo‘sh vaqti, maktabdan keyingi mashg‘ulotlari haqida nimalarni bilib oldingiz?'],
  ['mood', 'Suhbat boshida va oxirida ota-onaning kayfiyati qanday edi va nima uni o‘zgartirdi?'],
  ['compet', 'Boshqa markaz yoki repetitor haqida gap bo‘ldimi? Bo‘lsa — nimani taqqosladi va siz nima dedingiz?'],
  ['trial', 'Sinov darsiga kelishiga nima kafolat beradi? Kelmasa, asosiy to‘siq nima bo‘lishi mumkin?']
];
const QO_N = 3, QO_MIN = 60, QO_WORDS = 9, QO_SIM = 0.55;
const qoNorm = t => String(t || '').toLowerCase().replace(/[‘’'`ʻʼ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2);
const qoSim = (a, b) => { const A = new Set(qoNorm(a)), B = new Set(qoNorm(b)); if (A.size < 5 || B.size < 5) return 0; let n = 0; A.forEach(w => { if (B.has(w)) n++; }); return n / Math.min(A.size, B.size); };
function qoPick() {
  const last = LS.get('ccQoLast', []), rest = QO.slice(1).filter(x => !last.includes(x[0])).sort(() => Math.random() - 0.5);
  const pick = [QO[0], ...rest.slice(0, QO_N - 1)];
  LS.set('ccQoLast', pick.slice(1).map(x => x[0]).concat(last).slice(0, 6));
  return pick;
}
// Operatorning oldingi javoblari (takrorlanmasin)
const qoHist = () => [...LS.get('ccQoHist', []), ...(C.logs || []).filter(l => l.by === me() && l.qc?.open).flatMap(l => l.qc.open.map(x => x.a))].slice(-200);
function qoCheck(i) {
  const Q = C.qc, a = String(Q.ans[i] || '').trim(), w = qoNorm(a);
  if (a.length < QO_MIN || w.length < QO_WORDS) return [false, `Kamida ${QO_WORDS} ta so‘z (${QO_MIN}+ belgi) — hozir ${w.length} so‘z`];
  if (new Set(w).size < w.length * 0.6) return [false, 'Bir xil so‘zlar takrorlanyapti — fikringizni to‘liq yozing'];
  if (qoSim(a, Q.qs[i][1]) >= QO_SIM) return [false, 'Savolni qayta yozmang — o‘z javobingizni yozing'];
  for (let j = 0; j < Q.ans.length; j++) if (j !== i && Q.ans[j] && qoSim(a, Q.ans[j]) >= QO_SIM) return [false, `${j + 1}-javobga juda o‘xshash — har savolga alohida javob`];
  if (qoHist().some(h => qoSim(a, h) >= QO_SIM)) return [false, 'Oldingi qo‘ng‘iroqdagi javobingizni takrorlayapsiz — aynan shu suhbat haqida yozing'];
  return [true, '✅ Yaxshi'];
}
const QC_NOANS = [['twice', 'Kamida 2 marta qo‘ng‘iroq qildingizmi?'], ['other', 'Ota-onaning boshqa raqamini ham sinadingizmi?']];
const QC_TIP = { greet: 'Boshida albatta “Registon o‘quv markazidan …” deb tanishtiring.', reason: 'Test va ballni aytish — eng kuchli “ilmoq”, buni tashlab ketmang.', perks: 'Qulayliklarni sanab bering: 3+3 dars, 2 ustoz, kitoblar, Kids Mock, menejer.', voucher: 'Voucherni raqam bilan ayting: to‘liq narx emas, 2 oy chegirmali narx (masalan 455 000 → 380 000, 7-sinfdan 520 000 → 445 000).', need: 'Qaysi fan va qaysi vaqt qulayligini so‘rang.', trial: 'Sinov darsiga doim aniq kun va soat bilan yozing.', close: 'Oxirida kelishilgan kun/soatni takrorlang.', twice: 'Javob bermasa — 2–3 daqiqadan keyin yana bir marta urinib ko‘ring.', other: 'Ota-onaning ikkinchi raqami bo‘lsa — uni ham sinang.' };
const gradeOf = s => parseInt(String(s?.className || '').match(/\d+/)?.[0] || '0', 10);
const priceFor = s => { const S = scr(); return gradeOf(s) >= (S.grade7 || 7) && S.price7 ? S.price7 : S.price; };
const scr = () => { const d = state.callScript || {}; return { ...SCRIPT_DEF, ...d, steps: SCRIPT_DEF.steps.map(x => ({ ...x, ...((d.steps || []).find(y => y.k === x.k) || {}) })), perks: d.perks || SCRIPT_DEF.perks, objections: d.objections || SCRIPT_DEF.objections }; };
function fillScr(t, s) {
  const S = scr(), P = priceFor(s), nm = s ? (window.crmPrettyName ? crmPrettyName(s) : s.fullName) : '';
  const v = { ism: String(nm || '').replace(/\s*\(.*$/, '').trim().split(/\s+/)[0] || 'farzandingiz', fio: nm, sinf: s?.className || '', maktab: crm().schoolName || 'maktab', ball: s?.score ?? '—', operator: me() || 'operator', narx: nf(P), chegirma: nf(S.disc), oy: S.months, yangi_narx: nf(P - S.disc) };
  return esc(t).replace(/\{(\w+)\}/g, (m, k) => v[k] != null ? `<b class="text-orange-700">${esc(v[k])}</b>` : m).replace(/\[(kun|vaqt)\]/g, '<span class="px-1 rounded bg-amber-100 text-amber-800">…$1…</span>');
}
function scriptHtml(s) {
  const S = scr(), P = priceFor(s), big = gradeOf(s) >= (S.grade7 || 7), open = (() => { try { return localStorage.getItem('callScrOpen') !== '0'; } catch { return true; } })(), said = new Set(C.scr || []);
  return `<div class="mt-4 rounded-2xl border-2 border-orange-200 overflow-hidden" style="background:linear-gradient(180deg,#fff7ed,#fff)">
    <div class="flex items-center justify-between gap-2 px-4 py-2.5 cursor-pointer" onclick="callCrm.scrToggle()"><div class="font-black text-sm">📜 Qo‘ng‘iroq skripti <span class="text-[11px] text-slate-500 font-bold">· Registon o‘quv markazi · ${said.size}/${S.steps.length} aytildi</span></div>
      <div class="flex items-center gap-2">${isAdmin() ? `<button class="cc-chip !py-1" onclick="event.stopPropagation();callCrm.scrEdit()">✏️ Tahrirlash</button>` : ''}<span class="font-black text-slate-400">${open ? '▾' : '▸'}</span></div></div>
    ${open ? `<div class="px-4 pb-4 space-y-2">
      ${S.steps.map((st, i) => { const ok = said.has(st.k); return `<div class="rounded-xl border ${ok ? 'border-emerald-300 bg-emerald-50/70' : 'border-orange-100 bg-white'} p-3">
        <div class="flex items-start gap-2"><div class="shrink-0 w-7 h-7 rounded-full grid place-items-center text-xs font-black ${ok ? 'bg-emerald-500 text-white' : 'bg-orange-100 text-orange-700'}">${ok ? '✓' : i + 1}</div>
          <div class="flex-1"><div class="text-[11px] font-black uppercase tracking-wide text-slate-500">${st.icon} ${esc(st.title)}</div><div class="text-[15px] font-semibold text-slate-800 leading-relaxed mt-0.5">${fillScr(st.text, s)}</div>
          ${st.k === 'perks' ? `<ul class="mt-1.5 grid sm:grid-cols-2 gap-1">${S.perks.map(p => `<li class="text-[13px] font-bold text-slate-700 bg-orange-50 rounded-lg px-2 py-1">${fillScr(p, s)}</li>`).join('')}</ul><div class="mt-1.5 text-[14px] font-black text-slate-900">${big ? `${esc(gradeOf(s))}-sinf: ingliz tili va til kurslarimiz` : 'Bularning hammasi'} oyiga <span class="text-orange-700">${nf(P)} so‘m</span> to‘lov ichida.</div>` : ''}
          ${st.k === 'voucher' ? `<div class="mt-1.5 inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-white font-black text-sm" style="background:linear-gradient(135deg,#F2642A,#db2777)">🎁 <s class="opacity-70">${nf(P)}</s> → ${nf(P - S.disc)} so‘m × ${S.months} oy</div>` : ''}</div>
          <button class="cc-chip !py-1 shrink-0 ${ok ? '!bg-emerald-500 !text-white' : ''}" onclick="callCrm.scrSaid('${st.k}')">${ok ? '✔ aytildi' : 'aytdim'}</button></div></div>`; }).join('')}
      <details class="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3"><summary class="text-sm font-black text-indigo-800 cursor-pointer">🛡 E’tirozlarga tayyor javoblar</summary>
        <div class="mt-2 space-y-1.5">${S.objections.map(([q, a]) => `<details class="rounded-lg bg-white border border-indigo-100 px-3 py-2"><summary class="text-xs font-black cursor-pointer">${esc(q)}</summary><div class="text-[13px] font-semibold text-slate-700 mt-1 leading-relaxed">${fillScr(a, s)}</div></details>`).join('')}</div></details>
    </div>` : ''}
  </div>`;
}
function scrEditDraw() {
  const S = scr();
  modal(`<div class="flex items-start justify-between gap-2"><div class="text-lg font-black">✏️ Skriptni tahrirlash</div><button class="text-2xl text-slate-400" onclick="callCrm.closeM()">✕</button></div>
    <div class="text-[11px] font-bold text-slate-500 mt-1">O‘zgaruvchilar: {ism} {fio} {sinf} {maktab} {ball} {operator} {narx} {chegirma} {oy} {yangi_narx} · operator to‘ldiradi: [kun] [vaqt]</div>
    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-3 text-[11px] font-black">${[['price', 'Narx (kichik sinf)', S.price], ['price7', 'Narx (katta sinf)', S.price7], ['grade7', 'Katta sinf: nechanchidan', S.grade7], ['disc', 'Chegirma / oy', S.disc], ['months', 'Necha oy', S.months]].map(([k, l, v]) => `<label>${l}<input id="se-${k}" inputmode="numeric" class="cc-in w-full mt-1" value="${v}"></label>`).join('')}</div>
    ${S.steps.map(st => `<label class="block mt-3 text-[11px] font-black">${st.icon} ${esc(st.title)}<textarea id="se-${st.k}" rows="3" class="cc-in w-full mt-1">${esc(st.text)}</textarea></label>`).join('')}
    <label class="block mt-3 text-[11px] font-black">🏫 Qulayliklar (har qatorga bittadan)<textarea id="se-perks" rows="7" class="cc-in w-full mt-1">${esc(S.perks.join('\n'))}</textarea></label>
    <label class="block mt-3 text-[11px] font-black">🛡 E’tirozlar (har qator: E’tiroz | Javob)<textarea id="se-obj" rows="7" class="cc-in w-full mt-1">${esc(S.objections.map(o => o.join(' | ')).join('\n'))}</textarea></label>
    <div class="flex justify-between gap-2 mt-4"><button class="cc-btn bg-slate-100 text-slate-700" onclick="callCrm.scrReset()">↩️ Standart matn</button><button class="cc-btn bg-slate-900 text-white" onclick="callCrm.scrSave()">💾 Saqlash</button></div>`);
  document.querySelector('#cc-m2 .cc-card')?.classList.replace('max-w-md', 'max-w-2xl');
}
// ✅ Qo'ng'iroqdan keyingi tekshiruv
function qcOpen(ctx) {
  const talk = !['noans', 'bad'].includes(ctx.k); if (!talk) return;
  const qs = ctx.qs || qoPick();
  C.qc = { ...ctx, talk, qs, ans: qs.map(() => '') };
  Promise.resolve(ctx.logP).then(id => { if (C.qc && C.qc.logP === ctx.logP) LS.set('ccQcPend', { logId: id || null, k: ctx.k, name: ctx.name || '', price: ctx.price || 0, op: me(), at: now(), qs }); });
  modal('<div id="cc-qc"></div>', true); qcDraw();
}
// 🔒 Savollarga javob berilmaguncha keyingi qo'ng'iroq yo'q (sahifa yangilansa ham)
function qcPendingGuard() {
  if (C.qc) { if (!document.getElementById('cc-qc')) { modal('<div id="cc-qc"></div>', true); qcDraw(); } showToast('Avval oldingi qo‘ng‘iroq savollariga javob bering', '🔒'); return true; }
  const p = LS.get('ccQcPend', null);
  if (p && p.op === me() && now() - p.at < 6 * 3600e3) { qcOpen({ k: p.k, name: p.name, price: p.price, said: new Set(), entry: {}, qs: p.qs, logP: Promise.resolve(p.logId) }); showToast('Avval oldingi qo‘ng‘iroq savollariga javob bering', '🔒'); return true; }
  return false;
}
function qcDraw() {
  const box = document.getElementById('cc-qc'), Q = C.qc; if (!box || !Q) return;
  box.innerHTML = `<div class="flex items-start justify-between gap-2"><div><div class="text-lg font-black">📝 Qo‘ng‘iroq qanday o‘tdi?</div><div class="text-xs font-bold text-slate-500">${esc(Q.name || '')} · o‘ylab, o‘z so‘zlaringiz bilan yozing</div></div><span class="cc-badge" style="background:#fee2e2;color:#991b1b">🔒 majburiy</span></div>
    <div class="mt-3 space-y-3">${Q.qs.map(([k, q], i) => `<div class="rounded-xl border border-slate-200 p-2.5">
      <div class="text-[13px] font-black">${i + 1}. ${esc(q)}</div>
      <textarea id="cc-qo-${i}" rows="3" class="cc-in w-full mt-1.5 text-[13px]" placeholder="Batafsil yozing: nima deyildi, siz nima dedingiz, natija…" oninput="callCrm.qoIn(${i},this.value)" onpaste="event.preventDefault();callCrm.qoPaste()">${esc(Q.ans[i])}</textarea>
      <div id="cc-qo-st-${i}" class="text-[11px] font-bold mt-0.5"></div></div>`).join('')}</div>
    <div class="mt-3 flex items-center justify-between gap-2"><div id="cc-qo-cnt" class="text-sm font-black"></div>
      <button id="cc-qo-save" class="cc-btn text-white" style="background:#059669" onclick="callCrm.qcSave()">Saqlash ✔</button></div>`;
  qoStatus();
}
function qoStatus() {
  const Q = C.qc; if (!Q) return 0; let ok = 0;
  Q.qs.forEach((x, i) => { const el = document.getElementById('cc-qo-st-' + i); const [g, msg] = qoCheck(i); if (g) ok++; if (el) { el.textContent = Q.ans[i] ? (g ? '✅ ' : '⚠️ ') + msg.replace(/^✅ /, '') : `Kamida ${QO_WORDS} ta so‘z`; el.style.color = g ? '#059669' : Q.ans[i] ? '#dc2626' : '#94a3b8'; } });
  const c = document.getElementById('cc-qo-cnt'), b = document.getElementById('cc-qo-save'), all = ok === Q.qs.length;
  if (c) c.textContent = `${ok}/${Q.qs.length} ✅`;
  if (b) { b.disabled = !all; b.style.opacity = all ? 1 : .5; b.textContent = all ? 'Saqlash ✔' : `Yana ${Q.qs.length - ok} ta javob`; }
  return ok;
}
// 🤖 Yozuv bor bo'lsa — AI skript bo'yicha o'zi baholaydi
function scriptForAi(P) {
  const S = scr(), sub = t => String(t).replace(/\{narx\}/g, nf(P)).replace(/\{chegirma\}/g, nf(S.disc)).replace(/\{oy\}/g, S.months).replace(/\{yangi_narx\}/g, nf(P - S.disc));
  return { steps: S.steps.map(x => ({ k: x.k, title: x.title, text: sub(x.text) })), perks: S.perks, price: P, disc: S.disc, months: S.months, newPrice: P - S.disc };
}
async function qcAi(ctx) {
  modal(`<div class="text-center py-4"><div class="text-5xl cc-spin inline-block">🤖</div><div class="text-lg font-black mt-3">AI qo‘ng‘iroqni tinglab, skript bo‘yicha baholayapti…</div><div class="text-xs font-bold text-slate-500 mt-1">${esc(ctx.name || '')} · ${fmtSec(ctx.entry.sec || 0)} yozuv · 20–60 soniya</div>
    <button class="cc-chip mt-4" onclick="callCrm.closeM()">Fonda davom etsin</button></div>`);
  const box = document.getElementById('cc-m2');
  const id = await ctx.logP;
  let r = null;
  if (id && crm().sb) { const { data, error } = await crm().sb.functions.invoke('call-ai', { body: { logId: id, script: scriptForAi(ctx.price) } }); r = error ? { ok: false, error: error.message } : data; }
  const still = box && document.body.contains(box);
  if (!r?.ok || !r.ai?.checklist) { showToast('AI baholay olmadi — savollarga o‘zingiz javob bering', '⚠️'); qcOpen(ctx); return; }
  const l = (C.logs || []).find(x => x.id === id); if (l) { l.ai = r.ai; if (r.qc) l.qc = r.qc; }
  if (r.qc) ctx.entry.qc = r.qc; saveState();
  const qc = r.qc, [lab, col, lvl] = qcLevel(qc.score, qc.total);
  if (lvl === 'ok') bonus(5, '🤖 AI: sifatli qo‘ng‘iroq');
  if (!still) { showToast(`🤖 AI: ${ctx.name || ''} — ${qc.score}/${qc.total} ${lab}`, lvl === 'ok' ? '🏆' : '🤖'); render(true); return; }
  const why = r.ai.checklist_why || {};
  modal(`<div class="flex items-start justify-between gap-2"><div><div class="text-lg font-black">🤖 AI baho — skript bo‘yicha</div><div class="text-xs font-bold text-slate-500">${esc(ctx.name || '')} · ${fmtSec(ctx.entry.sec || 0)} · AI umumiy baho ${r.ai.score}/100</div></div><button class="text-2xl text-slate-400" onclick="callCrm.closeM()">✕</button></div>
    <div class="text-center mt-3"><div class="text-xl font-black" style="color:${col}">${lab}</div><div class="text-sm font-bold text-slate-500">${qc.score}/${qc.total} band bajarildi${lvl === 'ok' ? ' · +5 XP' : ''}</div></div>
    <div class="mt-3 space-y-1.5">${QC_TALK.map(([k, q], i) => { const ok = qc.yes.includes(k); return `<div class="flex items-start gap-2 rounded-xl border p-2 ${ok ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}"><div class="text-base">${ok ? '✅' : '❌'}</div><div class="flex-1"><div class="text-[13px] font-bold">${i + 1}. ${esc(q.replace(/\{(\w+)\}/g, (m, x) => ({ narx: nf(ctx.price), oy: scr().months, yangi_narx: nf(ctx.price - scr().disc) })[x] ?? m))}</div>${why[k] ? `<div class="text-[11px] font-semibold text-slate-600 mt-0.5">${esc(why[k])}</div>` : ''}${!ok && QC_TIP[k] ? `<div class="text-[11px] font-bold text-amber-800 mt-0.5">💡 ${esc(QC_TIP[k])}</div>` : ''}</div></div>`; }).join('')}</div>
    ${r.ai.tip ? `<div class="mt-3 rounded-2xl p-3 text-sm font-black text-white" style="background:linear-gradient(135deg,#F2642A,#db2777)">🎯 ${esc(r.ai.tip)}</div>` : ''}
    <div class="mt-4 flex justify-between gap-2"><button class="cc-chip" onclick="callCrm.showAi(${id})">📄 To‘liq tahlil va matn</button><button class="cc-btn bg-slate-900 text-white" onclick="callCrm.closeM()">Keyingi qo‘ng‘iroq ➜</button></div>`);
  render(true);
}
const qcLevel = (yes, tot) => { const r = tot ? yes / tot : 0; return r >= 6 / 7 - 1e-9 ? ['✅ Muvaffaqiyatli qo‘ng‘iroq', '#059669', 'ok'] : r >= 4 / 7 - 1e-9 ? ['🟡 O‘rtacha', '#d97706', 'mid'] : ['🔴 Sust', '#dc2626', 'low']; };
function qualityHtml() {
  const since = now() - 14 * 86400000, R = new Map(), miss = new Map();
  (C.logs || []).filter(l => l.qc?.talk && l.qc.total > 0 && tms(l.t) >= since).forEach(l => {
    const r = R.get(l.by) || { n: 0, ok: 0, sum: 0, tot: 0, ai: 0 }; r.n++; if (l.qc.by === 'ai') r.ai++; r.sum += l.qc.score; r.tot += l.qc.total; if (qcLevel(l.qc.score, l.qc.total)[2] === 'ok') r.ok++; R.set(l.by, r);
    (l.qc.no || []).forEach(k => { const m = miss.get(l.by) || new Map(); m.set(k, (m.get(k) || 0) + 1); miss.set(l.by, m); });
  });
  const OP = (C.logs || []).filter(l => l.qc?.open && tms(l.t) >= since).sort((a, b) => tms(b.t) - tms(a.t)), ON = new Map(); OP.forEach(l => ON.set(l.by, (ON.get(l.by) || 0) + 1));
  ON.forEach((v, n) => { if (!R.has(n)) R.set(n, { n: 0, ok: 0, sum: 0, tot: 0, ai: 0 }); });
  const SK = new Map(); (C.logs || []).filter(l => ['talk', 'trial', 'came', 'no'].includes(l.k) && !l.qc && tms(l.t) >= since && tms(l.t) < now() - 15 * 60000).forEach(l => SK.set(l.by, (SK.get(l.by) || 0) + 1));
  SK.forEach((v, n) => { if (!R.has(n)) R.set(n, { n: 0, ok: 0, sum: 0, tot: 0, ai: 0 }); });
  const list = [...R.entries()].sort((a, b) => (b[1].n ? b[1].ok / b[1].n : -1) - (a[1].n ? a[1].ok / a[1].n : -1));
  const lbl = k => (QC_TALK.find(x => x[0] === k) || [k, k])[1].replace(/\s*\(.*?\)\?|\?/g, '');
  return `<div class="cc-card p-5"><div class="font-black">✅ Qo‘ng‘iroq sifati <span class="text-xs text-slate-400">(14 kun, skript savollari)</span></div>
    ${list.length ? list.map(([n, r]) => { const pct = r.n ? Math.round(r.ok * 100 / r.n) : 0, sk = SK.get(n) || 0, top = [...(miss.get(n) || new Map()).entries()].sort((a, b) => b[1] - a[1])[0]; return `<div class="mt-3 rounded-2xl border border-slate-100 p-3 ${n === me() ? 'bg-orange-50/50' : ''}">
      <div class="flex items-center gap-2"><div class="font-black flex-1">${esc(n)}</div><span class="text-[11px] font-bold text-slate-400">${r.n} ta${r.ai ? ` · 🤖 ${r.ai}` : ''}</span>${ON.get(n) ? `<span class="cc-badge" style="background:#e0f2fe;color:#075985">📝 ${ON.get(n)} ta tahlil</span>` : ''}${sk ? `<span class="cc-badge" style="background:#fee2e2;color:#991b1b" title="Gaplashilgan, lekin savollarga javob berilmagan qo‘ng‘iroqlar">⚠️ ${sk} ta javobsiz</span>` : ''}${r.n ? `<span class="cc-badge" style="background:${scoreCol(pct)}1f;color:${scoreCol(pct)}">${pct}% muvaffaqiyatli</span>` : ''}</div>
      <div class="h-2 rounded-full bg-slate-100 mt-2 overflow-hidden"><div style="width:${pct}%;height:100%;background:${scoreCol(pct)};border-radius:99px"></div></div>
      <div class="text-[11px] font-bold text-slate-500 mt-1">O‘rtacha: ${r.n ? (r.sum / r.n).toFixed(1) : '—'}/${r.n ? Math.round(r.tot / r.n) : 7}${top ? ` · ⚠️ ko‘p unutadi: <b class="text-rose-700">${esc(lbl(top[0]))}</b> (${top[1]})` : ''}</div></div>`; }).join('') : '<div class="text-xs text-slate-400 font-bold mt-2">Hali javob yo‘q — har qo‘ng‘iroqdan keyin savollarga javob bering.</div>'}
    ${isAdmin() && OP.length ? `<details class="mt-4"><summary class="font-black text-sm cursor-pointer">📝 So‘nggi tahlillar (${OP.length})</summary><div class="mt-2 space-y-2 max-h-[520px] overflow-y-auto">${OP.slice(0, 40).map(l => `<div class="rounded-xl border border-slate-100 p-2.5"><div class="text-[11px] font-black text-slate-500">👤 ${esc(l.by || '')} · ${esc(((state.students || []).find(x => x.id === l.sid) || {}).fullName || '')} · ${new Date(l.t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>${l.qc.open.map(x => `<div class="mt-1.5"><div class="text-[11px] font-black text-slate-700">❓ ${esc(x.q)}</div><div class="text-[13px] font-semibold">${esc(x.a)}</div></div>`).join('')}</div>`).join('')}</div></details>` : ''}
  </div>`;
}

// ---------- 📅 Qayta aloqa: kechikkan / bugun / ertaga / keyingi kunlar ----------
const AG_DONE = ['Keldi', 'Kelmaydi', 'Raqamsiz'];
const AG_WD = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const agDM = t => { const d = new Date(t); return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0'); };
const agHM = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
function agendaBase() {
  const name = me(), adm = isAdmin();
  return (state.students || []).filter(s => s.nextCall && !AG_DONE.includes(s.callStatus) &&
    (adm ? (C.op === 'ALL' || (C.op === '__none' ? !s.callOp : s.callOp === C.op)) : (!s.callOp || s.callOp === name)));
}
function agendaBuckets() {
  const t = now(), d0 = startOfDay(t), DAY = 86400000;
  const B = [{ k: 'over', label: '⏰ Kechikkan', sub: 'vaqti o‘tgan', col: '#dc2626', from: -9e15, to: t }, { k: 'today', label: '📌 Bugun', sub: 'qolgan', col: '#ea580c', from: t, to: d0 + DAY }, { k: 'tom', label: '➡️ Ertaga', sub: AG_WD[new Date(d0 + DAY + 3600e3).getDay()] + ', ' + agDM(d0 + DAY + 3600e3), col: '#4f46e5', from: d0 + DAY, to: d0 + 2 * DAY }];
  for (let i = 2; i <= 6; i++) { const a = d0 + i * DAY, dt = new Date(a + 3600e3); B.push({ k: 'd' + i, label: AG_WD[dt.getDay()], sub: agDM(dt), col: dt.getDay() === 0 ? '#94a3b8' : '#0f766e', from: a, to: a + DAY }); }
  B.push({ k: 'later', label: '🗓 Keyinroq', sub: '7+ kun', col: '#64748b', from: d0 + 7 * DAY, to: 9e15 });
  const base = agendaBase();
  B.forEach(b => { b.list = base.filter(s => { const x = new Date(s.nextCall).getTime(); return x >= b.from && x < b.to; }).sort((a, c) => new Date(a.nextCall) - new Date(c.nextCall)); });
  return B;
}
function agendaCount() { const t = endOfDay(); return agendaBase().filter(s => new Date(s.nextCall).getTime() <= t).length; }
function agendaHtml() {
  const B = agendaBuckets();
  if (!C.ag || !B.find(b => b.k === C.ag)) C.ag = B[0].list.length ? 'over' : 'today';
  const cur = B.find(b => b.k === C.ag), ops = operators(), ed = canEdit();
  const card = b => `<button onclick="callCrm.set('ag','${b.k}')" class="text-left rounded-2xl p-3 border-2 transition ${C.ag === b.k ? 'shadow-lg scale-[1.02]' : 'bg-white'}" style="border-color:${C.ag === b.k ? b.col : '#e2e8f0'};${C.ag === b.k ? `background:color-mix(in srgb,${b.col} 9%,#fff)` : ''}">
      <div class="text-[11px] font-black" style="color:${b.col}">${b.label}</div><div class="text-3xl font-black leading-tight">${b.list.length}</div><div class="text-[10px] font-bold text-slate-500 truncate">${esc(b.sub)}</div></button>`;
  const row = s => { const x = new Date(s.nextCall).getTime(), ph = phoneOf(s), l = (s.callLog || []).at(-1), late = x < now();
    return `<div class="cc-row flex flex-wrap items-center gap-3 p-3 rounded-2xl border border-slate-200 bg-white">
      <div class="w-20 shrink-0 text-center"><div class="text-lg font-black ${late ? 'text-red-600' : 'text-slate-900'}">${agHM(x)}</div><div class="text-[10px] font-bold text-slate-500">${['over', 'later'].includes(C.ag) ? agDM(x) : ''}${late && C.ag !== 'over' ? ' ⏰' : ''}</div></div>
      <div class="flex-1 min-w-[180px]"><button class="text-left text-sm font-black hover:text-orange-600" onclick="callCrm.open(${s.id})">${esc(window.crmPrettyName ? crmPrettyName(s) : s.fullName)}</button>
        <div class="text-[11px] font-bold text-slate-500 flex flex-wrap gap-x-2">${s.className ? `<span class="text-indigo-700">${esc(s.className)}</span>` : ''}${stBadge(s.callStatus)}<span>🎧 ${esc(s.callOp || '—')}</span></div>
        ${l?.note ? `<div class="text-[11px] text-slate-600 font-semibold mt-0.5 truncate max-w-[420px]" title="${esc(l.note)}">💬 “${esc(l.note)}” <span class="text-slate-400">· ${ago(new Date(l.t).getTime())}</span></div>` : ''}</div>
      ${ph ? `<a class="cc-btn bg-emerald-600 text-white" href="${telHref(ph)}" onclick="callCrm.dialed(${s.id})">📞 ${esc(ph)}</a>` : ''}
      ${ed ? `<button class="cc-btn bg-orange-500 text-white" onclick="callCrm.open(${s.id})">📝 Natija</button>` : ''}</div>`; };
  return `<div class="cc-card p-4 sm:p-5 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2"><div><div class="text-lg font-black">📅 Qayta aloqa rejasi</div><div class="text-xs font-bold text-slate-500">Kim qachon qayta qo‘ng‘iroq kutmoqda — kun bo‘yicha${isAdmin() ? '' : ' · sizga biriktirilgan va bo‘sh lidlar'}</div></div>
      ${isAdmin() ? `<select class="cc-in" onchange="callCrm.set('op',this.value)"><option value="ALL">Barcha operatorlar</option><option value="__none" ${C.op === '__none' ? 'selected' : ''}>— Taqsimlanmagan</option>${ops.map(o => `<option ${C.op === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : ''}</div>
    <div class="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">${B.map(card).join('')}</div>
    <div class="flex items-center justify-between"><div class="text-sm font-black" style="color:${cur.col}">${cur.label} · ${esc(cur.sub)} — ${cur.list.length} ta</div></div>
    <div class="space-y-2">${cur.list.map(row).join('') || '<div class="py-10 text-center text-slate-400 font-bold">Bu kunga qayta qo‘ng‘iroq yo‘q ✨</div>'}</div>
  </div>`;
}

// ---------- 📝 Sinov darslari: keldi / kelmadi (sababi) / keyingi darsga ko'chirish ----------
const TR_REASONS = [['sick', '🤒 Kasal bo‘ldi'], ['time', '⏰ Vaqti to‘g‘ri kelmadi'], ['far', '🚗 Uzoq / yo‘l'], ['price', '💸 Narx'], ['think', '🤔 O‘ylab ko‘radi'], ['noans', '📵 Javob bermadi'], ['forgot', '😅 Unutib qo‘ydi'], ['other', '✍️ Boshqa']];
const trReason = k => (TR_REASONS.find(x => x[0] === k) || [k, k])[1];
const trActive = () => scopedOrders().filter(o => o.status !== 'cancelled');
function trialCount() { if (!C.orders) { if (crm().sb) setTimeout(loadOrders, 0); return 0; } const e = endOfDay(); return trActive().filter(o => o.status === 'new' && o.trial_at && tms(o.trial_at) <= e).length; }
function trBuckets() {
  const t = now(), d0 = startOfDay(), d1 = endOfDay(), DAY = 86400000, since = d0 - 30 * DAY, A = trActive();
  const nw = A.filter(o => o.status === 'new' && o.trial_at), at = o => tms(o.trial_at);
  return [
    { k: 'pend', label: '❓ Natija yo‘q', sub: 'dars o‘tdi, belgilang', col: '#dc2626', list: nw.filter(o => at(o) < t).sort((a, b) => at(b) - at(a)) },
    { k: 'today', label: '⏳ Bugun', sub: 'kutilmoqda', col: '#ea580c', list: nw.filter(o => at(o) >= t && at(o) <= d1).sort((a, b) => at(a) - at(b)) },
    { k: 'tom', label: '➡️ Ertaga', sub: AG_WD[new Date(d1 + 3600e3).getDay()], col: '#4f46e5', list: nw.filter(o => at(o) > d1 && at(o) <= d1 + DAY).sort((a, b) => at(a) - at(b)) },
    { k: 'next', label: '🗓 Keyingi kunlar', sub: '2+ kun', col: '#0f766e', list: nw.filter(o => at(o) > d1 + DAY).sort((a, b) => at(a) - at(b)) },
    { k: 'came', label: '✅ Keldi', sub: 'oxirgi 30 kun', col: '#059669', list: A.filter(o => ['came', 'enrolled'].includes(o.status) && (!o.trial_at || at(o) >= since)).sort((a, b) => at(b) - at(a)) },
    { k: 'no', label: '🙈 Kelmadi', sub: 'qayta yozilmagan', col: '#991b1b', list: A.filter(o => o.status === 'no_show').sort((a, b) => at(b) - at(a)) }
  ];
}
function trialsHtml() {
  if (!C.orders) { loadOrders(); return '<div class="cc-card p-8 text-center text-sm font-black text-slate-400"><span class="cc-spin">📝</span> Yuklanmoqda…</div>'; }
  if (!C.groups) loadGroups().then(() => { if (C.view === 'trials') render(true); });
  const B = trBuckets();
  if (!C.trB || !B.find(b => b.k === C.trB)) C.trB = B[0].list.length ? 'pend' : 'today';
  const cur = B.find(b => b.k === C.trB), A = trActive(), ed = canEdit();
  const came = A.filter(o => ['came', 'enrolled'].includes(o.status)).length, ns = A.filter(o => o.status === 'no_show').length;
  const resolved = came + ns + A.filter(o => o.status === 'new' && (o.reschedules || 0) > 0).length;
  const rate = resolved ? Math.round(came * 100 / resolved) : 0;
  const rs = new Map(); A.forEach(o => { if (o.no_show_reason) rs.set(o.no_show_reason, (rs.get(o.no_show_reason) || 0) + 1); });
  const byT = new Map(); A.filter(o => o.status !== 'new' || (o.reschedules || 0) > 0).forEach(o => { const r = byT.get(o.teacher || '—') || { c: 0, n: 0 }; r.n++; if (['came', 'enrolled'].includes(o.status)) r.c++; byT.set(o.teacher || '—', r); });
  const card = b => `<button onclick="callCrm.set('trB','${b.k}')" class="text-left rounded-2xl p-3 border-2 transition ${C.trB === b.k ? 'shadow-lg scale-[1.02]' : 'bg-white'}" style="border-color:${C.trB === b.k ? b.col : '#e2e8f0'};${C.trB === b.k ? `background:color-mix(in srgb,${b.col} 9%,#fff)` : ''}">
      <div class="text-[11px] font-black" style="color:${b.col}">${b.label}</div><div class="text-3xl font-black leading-tight">${b.list.length}</div><div class="text-[10px] font-bold text-slate-500 truncate">${esc(b.sub)}</div></button>`;
  const row = o => { const x = o.trial_at ? tms(o.trial_at) : 0, [sl, sbg, sfg] = ORD_ST[o.status] || ORD_ST.new, late = o.status === 'new' && x && x < now();
    return `<div class="cc-row flex flex-wrap items-center gap-3 p-3 rounded-2xl border ${late ? 'border-red-200 bg-red-50/40' : 'border-slate-200 bg-white'}">
      <div class="w-24 shrink-0 text-center"><div class="text-lg font-black ${late ? 'text-red-600' : ''}">${x ? agHM(x) : '—'}</div><div class="text-[10px] font-bold text-slate-500">${x ? AG_WD[new Date(x).getDay()].slice(0, 4) + ' ' + agDM(x) : ''}</div></div>
      <div class="flex-1 min-w-[200px]"><div class="text-sm font-black">${esc(o.student_name)} <span class="cc-badge" style="background:${sbg};color:${sfg}">${sl}</span>${(o.reschedules || 0) ? ` <span class="cc-badge" style="background:#ede9fe;color:#5b21b6">🔁 ${o.reschedules}-marta ko‘chirildi</span>` : ''}</div>
        <div class="text-[11px] font-bold text-slate-500">📚 ${esc(o.course || '')} · 👩‍🏫 ${esc(o.teacher || '')} · 👥 ${esc(o.group_name || '—')} ${o.room ? '· 🚪 ' + esc(o.room) : ''} · 🎧 ${esc(o.op || '—')}</div>
        ${o.no_show_reason ? `<div class="text-[11px] font-black text-rose-700 mt-0.5">🙈 Sabab: ${esc(trReason(o.no_show_reason))}${o.note ? ` · “${esc(o.note)}”` : ''}</div>` : o.note ? `<div class="text-[11px] text-slate-600 font-semibold mt-0.5">💬 “${esc(o.note)}”</div>` : ''}</div>
      ${o.phone ? `<a class="cc-btn bg-emerald-600 text-white" href="${telHref(o.phone)}">📞 ${esc(o.phone)}</a>` : ''}
      ${ed ? (['came', 'enrolled'].includes(o.status) ? (o.status === 'came' ? `<button class="cc-btn text-white" style="background:#d97706" onclick="callCrm.ordStatus(${o.id},'enrolled')">🎓 O‘qishga yozildi</button>` : '')
        : `<button class="cc-btn bg-emerald-500 text-white" onclick="callCrm.ordStatus(${o.id},'came')">✅ Keldi</button><button class="cc-btn bg-rose-500 text-white" onclick="callCrm.trOpen(${o.id},'no')">🙈 Kelmadi</button><button class="cc-btn bg-indigo-600 text-white" onclick="callCrm.trOpen(${o.id},'move')">🔁 Ko‘chirish</button>`) : ''}</div>`; };
  return `<div class="cc-card p-4 sm:p-5 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2"><div><div class="text-lg font-black">📝 Sinov darslari</div><div class="text-xs font-bold text-slate-500">Keldimi? Kelmasa — sababi va keyingi darsga bir bosishda yozish</div></div>
      <div class="flex gap-2 text-center"><div class="rounded-2xl bg-emerald-50 px-3 py-1.5"><div class="text-xl font-black text-emerald-700">${rate}%</div><div class="text-[10px] font-black text-slate-500">kelish foizi</div></div><div class="rounded-2xl bg-slate-50 px-3 py-1.5"><div class="text-xl font-black">${came}/${resolved}</div><div class="text-[10px] font-black text-slate-500">keldi / natijali</div></div></div></div>
    <div class="grid grid-cols-3 lg:grid-cols-6 gap-2">${B.map(card).join('')}</div>
    <div class="text-sm font-black" style="color:${cur.col}">${cur.label} — ${cur.list.length} ta</div>
    <div class="space-y-2">${cur.list.slice(0, 200).map(row).join('') || '<div class="py-10 text-center text-slate-400 font-bold">Bu yerda hech kim yo‘q ✨</div>'}</div>
    ${rs.size || byT.size ? `<div class="grid md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
      <div><div class="text-xs font-black text-slate-500 uppercase mb-1.5">🙈 Kelmaslik sabablari</div><div class="flex flex-wrap gap-1.5">${[...rs.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span class="cc-badge" style="background:#fee2e2;color:#991b1b">${esc(trReason(k))}: ${n}</span>`).join('') || '<span class="text-xs text-slate-400 font-bold">hali yo‘q</span>'}</div></div>
      <div><div class="text-xs font-black text-slate-500 uppercase mb-1.5">👩‍🏫 Ustozlar bo‘yicha kelish</div><div class="flex flex-wrap gap-1.5">${[...byT.entries()].sort((a, b) => b[1].n - a[1].n).map(([t, r]) => `<span class="cc-badge" style="background:#eef2ff;color:#3730a3">${esc(t)}: ${r.c}/${r.n} (${Math.round(r.c * 100 / r.n)}%)</span>`).join('')}</div></div></div>` : ''}
  </div>`;
}
function trDraw() {
  const box = document.getElementById('cc-tr'), T = C.tr; if (!box || !T) return;
  const o = (C.orders || []).find(x => x.id === T.id); if (!o) return;
  const g = (C.groups || []).find(x => x.id === String(o.group_id)), slots = g ? nextLessons(g, 6) : [];
  const chip = (on, l, js, col = '#4f46e5') => `<button class="px-3 py-2 rounded-xl text-xs font-black border-2" style="${on ? `background:${col};color:#fff;border-color:${col}` : 'background:#fff;border-color:#e2e8f0'}" onclick="${js}">${l}</button>`;
  box.innerHTML = `<div class="flex items-start justify-between gap-2"><div><div class="text-lg font-black">${T.mode === 'no' ? '🙈 Darsga kelmadi' : '🔁 Sinov darsini ko‘chirish'}</div><div class="text-xs font-bold text-slate-500">${esc(o.student_name)} · ${esc(o.course || '')} · ${esc(o.group_name || '')}</div></div><button class="text-2xl text-slate-400" onclick="callCrm.closeM()">✕</button></div>
    ${o.phone ? `<a href="${telHref(o.phone)}" class="cc-call mt-3 !py-2.5">📞 ${esc(o.phone)}</a>` : ''}
    <div class="mt-3 text-xs font-black text-slate-500">1️⃣ Sababi${T.mode === 'move' ? ' (ixtiyoriy)' : ''}</div>
    <div class="flex flex-wrap gap-1.5 mt-1">${TR_REASONS.map(([k, l]) => chip(T.reason === k, l, `callCrm.trSet('reason','${k}')`, '#e11d48')).join('')}</div>
    <input id="cc-tr-note" class="cc-in w-full mt-2" placeholder="Izoh (masalan: dushanba keladi, otasi olib keladi)" value="${esc(T.note || '')}" oninput="callCrm.tr.note=this.value">
    <div class="mt-4 text-xs font-black text-slate-500">2️⃣ Keyingi darsga yozish — ${g ? `${esc(g.name)} (${esc(daysTxt(g))} ${esc(g.start || '')})` : 'guruh topilmadi, sanani qo‘lda tanlang'}</div>
    <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5 mt-1">${slots.map(t => chip(T.at === t, `📅 ${AG_WD[new Date(t).getDay()].slice(0, 4)} ${agDM(t)} · ${agHM(t)}`, `callCrm.trSet('at',${t})`)).join('') || ''}</div>
    <div class="flex items-center gap-2 mt-2 text-xs font-black">yoki: <input type="datetime-local" class="cc-in flex-1" value="${T.at ? toLocalInput(T.at) : ''}" onchange="callCrm.trSet('at',new Date(this.value).getTime())"></div>
    ${o.edu_order_id && !o.edu_error ? '<div class="mt-2 rounded-xl bg-amber-50 text-amber-800 text-[11px] font-bold p-2">⚠️ Bu sinov Edutizimga yuborilgan — u yerda ham sanani o‘zgartiring (CRM Edutizimga yozmaydi).</div>' : ''}
    <button class="cc-btn w-full mt-4 !py-3 text-white ${T.at ? '' : 'opacity-50'}" style="background:#4f46e5" ${T.at ? '' : 'disabled'} onclick="callCrm.trSave()">📅 ${T.at ? `${AG_WD[new Date(T.at).getDay()]} ${agDM(T.at)} ${agHM(T.at)} ga yozish` : 'Sanani tanlang'}</button>
    ${T.mode === 'no' ? `<div class="grid grid-cols-2 gap-2 mt-2"><button class="cc-btn bg-rose-100 text-rose-800" onclick="callCrm.trNoOnly()">🙈 Hozircha faqat “kelmadi”</button><button class="cc-btn bg-slate-200 text-slate-800" onclick="callCrm.trNever()">🚫 Umuman kelmaydi</button></div>` : ''}
    <button class="cc-btn w-full mt-2 bg-slate-100 text-slate-700" onclick="callCrm.closeM();callCrm.order(${o.student_id || 0},true)">🔀 Boshqa guruh / ustozga yozish</button>`;
}
async function trUpdate(o, patch, logExtra) {
  const log = [...(Array.isArray(o.trial_log) ? o.trial_log : []), { t: new Date().toISOString(), by: me() || null, ...logExtra }].slice(-20);
  const row = { ...patch, trial_log: log, updated_at: new Date().toISOString() };
  const { error } = await crm().sb.from('crm_call_orders').update(row).eq('id', o.id);
  if (error) { showToast(error.message, '⚠️'); return false; }
  Object.assign(o, row); return true;
}

// ---------- 📋 Ro'yxat ----------
function filtered() {
  const name = me(), t = now(), e = endOfDay();
  const q = C.search.trim().toLowerCase();
  let arr = (state.students || []).filter(s =>
    (C.status === 'ALL' || (s.callStatus || 'Yangi') === C.status) &&
    (C.cls === 'ALL' || String(s.className) === C.cls) &&
    (C.op === 'ALL' || (C.op === '__none' ? !s.callOp : s.callOp === C.op)) &&
    (!C.hideEdu || !isStudying(s)) &&
    (!q || String(s.fullName || '').toLowerCase().includes(q) || (window.crmPrettyName && crmPrettyName(s).toLowerCase().includes(q)) || String(phoneOf(s)).includes(q)));
  if (C.chip === 'due') arr = arr.filter(s => s.nextCall && new Date(s.nextCall).getTime() <= e && !['Keldi', 'Kelmaydi'].includes(s.callStatus));
  if (C.chip === 'over') arr = arr.filter(s => s.nextCall && new Date(s.nextCall).getTime() < t && !['Keldi', 'Kelmaydi'].includes(s.callStatus));
  if (C.chip === 'mine') arr = arr.filter(s => s.callOp === name);
  if (C.chip === 'new') arr = arr.filter(s => !(s.callLog || []).length && phoneOf(s));
  const sorters = {
    score: (a, b) => (Number(b.score) || 0) - (Number(a.score) || 0),
    name: (a, b) => String(a.fullName).localeCompare(String(b.fullName)),
    last: (a, b) => lastCallT(b) - lastCallT(a),
    next: (a, b) => (a.nextCall ? new Date(a.nextCall).getTime() : 9e15) - (b.nextCall ? new Date(b.nextCall).getTime() : 9e15)
  };
  return arr.sort(sorters[C.sort] || sorters.score);
}
function listHtml() {
  const arr = filtered();
  const pageSize = 25, pages = Math.max(1, Math.ceil(arr.length / pageSize));
  if (C.page > pages) C.page = pages;
  const rows = arr.slice((C.page - 1) * pageSize, C.page * pageSize);
  const classes = [...new Set((state.students || []).map(s => String(s.className || '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const ops = operators();
  const t = now(), e = endOfDay();
  const S = state.students || [];
  const cnt = { due: S.filter(s => s.nextCall && new Date(s.nextCall).getTime() <= e && !['Keldi', 'Kelmaydi'].includes(s.callStatus)).length, over: S.filter(s => s.nextCall && new Date(s.nextCall).getTime() < t && !['Keldi', 'Kelmaydi'].includes(s.callStatus)).length, mine: S.filter(s => s.callOp === me()).length, new: S.filter(s => !(s.callLog || []).length && phoneOf(s)).length };
  const chip = (k, l) => `<button class="cc-chip ${C.chip === k ? 'on' : ''}" onclick="callCrm.set('chip','${k}')">${l}</button>`;
  const kelmaydi = window.crmKelmaydiCandidates ? window.crmKelmaydiCandidates().length : 0;
  const studying = S.filter(isStudying).length;
  return `
  <div class="cc-card p-4 sm:p-5 space-y-3">
    <div class="flex flex-wrap gap-2">${chip('all', `Hammasi`)}${chip('due', `📅 Bugun qo‘ng‘iroq · ${cnt.due}`)}${chip('over', `⏰ Kechikkan · ${cnt.over}`)}${chip('mine', `🎧 Mening lidlarim · ${cnt.mine}`)}${chip('new', `🆕 Hali qo‘ng‘iroq qilinmagan · ${cnt.new}`)}</div>
    <div class="flex flex-wrap gap-2 items-center">
      <input value="${esc(C.search)}" oninput="callCrm.search=this.value;callCrm.page=1;callCrm.render(true);setTimeout(()=>{const i=document.getElementById('cc-s');i.focus();i.setSelectionRange(i.value.length,i.value.length)},0)" id="cc-s" placeholder="🔎 Ism yoki telefon…" class="cc-in flex-1 min-w-[160px]">
      <select class="cc-in" onchange="callCrm.set('status',this.value)"><option value="ALL">Barcha holatlar</option>${STATUSES.map(s => `<option ${C.status === s ? 'selected' : ''} value="${s}">${ST_STYLE[s][2]} ${s}</option>`).join('')}</select>
      <select class="cc-in" onchange="callCrm.set('cls',this.value)"><option value="ALL">Barcha sinflar</option>${classes.map(c => `<option ${C.cls === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select class="cc-in" onchange="callCrm.set('op',this.value)"><option value="ALL">Barcha operatorlar</option><option value="__none" ${C.op === '__none' ? 'selected' : ''}>— Taqsimlanmagan</option>${ops.map(o => `<option ${C.op === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
      <select class="cc-in" onchange="callCrm.set('sort',this.value)">${[['score', '⬇️ Ball bo‘yicha'], ['name', '🔤 Ism'], ['last', '🕘 Oxirgi qo‘ng‘iroq'], ['next', '📅 Qayta qo‘ng‘iroq']].map(([k, l]) => `<option value="${k}" ${C.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div>
    <div class="flex flex-wrap gap-2 items-center text-xs">
      <label class="cc-chip cursor-pointer"><input type="checkbox" ${C.hideEdu ? 'checked' : ''} onchange="callCrm.set('hideEdu',this.checked)"> 🎓 O‘qiyotganlarni yashirish (${studying})</label>
      ${canEdit() ? `<button class="cc-btn bg-slate-900 text-white" onclick="callCrm.distribute()">👥 Taqsimlash (${arr.filter(s => !s.callOp).length} ta bo‘sh)</button>` : ''}
      <button class="cc-btn bg-emerald-600 text-white" onclick="callCrm.excel()">📊 Excel (${arr.length})</button>
      ${kelmaydi ? `<button onclick="crmPushKelmaydi()" class="cc-btn bg-indigo-600 text-white">🚫➡️ “Kelmaydi”larni Edutizimga lid qilish (${kelmaydi})</button>` : ''}
      <span class="ml-auto font-black text-slate-500">${arr.length} ta lid</span>
    </div>
    <div class="overflow-x-auto -mx-4 sm:mx-0">
      <table class="w-full text-left text-xs min-w-[860px]">
        <thead><tr class="text-slate-400 uppercase text-[10px] border-b border-slate-200"><th class="py-2 px-2">F.I.Sh.</th><th class="px-2">Sinf</th><th class="px-2">Telefon</th><th class="px-2">Ball</th><th class="px-2">Operator</th><th class="px-2">Holat</th><th class="px-2">Oxirgi qo‘ng‘iroq</th><th class="px-2">Qayta</th><th class="px-2 text-right">Amal</th></tr></thead>
        <tbody>${rows.map(s => rowHtml(s, ops)).join('') || `<tr><td colspan="9" class="py-10 text-center text-slate-400 font-bold">Hech narsa topilmadi</td></tr>`}</tbody>
      </table>
    </div>
    ${pages > 1 ? `<div class="flex items-center justify-center gap-2 pt-1"><button class="cc-btn bg-slate-100" ${C.page <= 1 ? 'disabled' : ''} onclick="callCrm.page--;callCrm.render(true)">←</button><span class="text-xs font-black">${C.page} / ${pages}</span><button class="cc-btn bg-slate-100" ${C.page >= pages ? 'disabled' : ''} onclick="callCrm.page++;callCrm.render(true)">→</button></div>` : ''}
  </div>`;
}
function rowHtml(s, ops) {
  const l = (s.callLog || []).at(-1);
  const ph = phoneOf(s);
  const nc = s.nextCall ? new Date(s.nextCall).getTime() : 0;
  const late = nc && nc < now() && !['Keldi', 'Kelmaydi'].includes(s.callStatus);
  const ed = canEdit();
  return `<tr class="cc-row border-b border-slate-100">
    <td class="py-2 px-2 font-black"><button class="text-left hover:text-orange-600" onclick="callCrm.open(${s.id})">${esc((window.crmPrettyName ? crmPrettyName(s) : s.fullName))}</button> ${window.crmCopyBtn ? crmCopyBtn(s.id) : ''} ${window.crmEduLinkBadge ? window.crmEduLinkBadge(s.id) : ''}</td>
    <td class="px-2 font-bold text-indigo-700">${esc(s.className || '')}</td>
    <td class="px-2">${ph ? `<a class="font-bold text-emerald-700 hover:underline" href="${telHref(ph)}" onclick="callCrm.dialed(${s.id})">📞 ${esc(ph)}</a>` : '<span class="text-slate-400">—</span>'}</td>
    <td class="px-2 font-black">${esc(s.score ?? '')}</td>
    <td class="px-2">${ed ? `<select class="cc-in !py-1 !px-2 !text-xs" onchange="callCrm.assign(${s.id},this.value)"><option value="">—</option>${ops.map(o => `<option ${s.callOp === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : esc(s.callOp || '—')}</td>
    <td class="px-2">${ed ? `<select class="cc-in !py-1 !px-2 !text-xs" onchange="callCrm.setStatus(${s.id},this.value)">${STATUSES.map(st => `<option ${(s.callStatus || 'Yangi') === st ? 'selected' : ''}>${st}</option>`).join('')}</select>` : stBadge(s.callStatus)}</td>
    <td class="px-2">${l ? `<div class="font-bold">${OUTCOMES.find(o => o.k === l.k)?.icon || '📞'} ${ago(new Date(l.t).getTime())} <span class="text-slate-400">· ${esc(l.by || '')}</span></div>${l.note ? `<div class="text-[11px] text-slate-500 truncate max-w-[200px]" title="${esc(l.note)}">“${esc(l.note)}”</div>` : ''}` : '<span class="text-slate-400">—</span>'}</td>
    <td class="px-2 font-bold ${late ? 'text-red-600' : 'text-slate-700'}">${nc ? `${late ? '⏰ ' : '📅 '}${fmtWhen(nc)}` : '—'}</td>
    <td class="px-2 text-right whitespace-nowrap">${ed ? `<button class="cc-btn !py-1.5 !px-2.5 bg-orange-500 text-white" onclick="callCrm.open(${s.id})">📝</button><button class="cc-btn !py-1.5 !px-2.5 text-white" style="background:#4f46e5" title="Buyurtma" onclick="callCrm.order(${s.id})">📦</button>
      ${s.callStatus !== 'Keldi' ? `<button class="cc-btn !py-1.5 !px-2.5 bg-emerald-500 text-white" title="Keldi" onclick="callCrm.came(${s.id})">✅ Keldi</button>` : '<span class="cc-badge" style="background:#d1fae5;color:#065f46">✅</span>'}` : ''}</td>
  </tr>`;
}

// ---------- Modal: lid kartasi (ro'yxatdan) ----------
function openModal(id) {
  const s = (state.students || []).find(x => x.id === id);
  if (!s) return;
  if (canEdit() && qcPendingGuard()) return;
  injectStyles();
  C.mId = id; C.mNote = ''; C.mPending = null;
  const ph = phoneOf(s);
  document.getElementById('cc-modal')?.remove();
  const el = document.createElement('div');
  el.id = 'cc-modal';
  el.className = 'cc fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4';
  el.onclick = e => { if (e.target === el) el.remove(); };
  el.innerHTML = `<div class="cc-card cc-lead w-full sm:max-w-xl max-h-[92vh] overflow-y-auto p-5 rounded-b-none sm:rounded-3xl">
    <div class="flex items-start justify-between gap-3"><div><div class="text-2xl font-black">${esc((window.crmPrettyName ? crmPrettyName(s) : s.fullName))} ${window.crmCopyBtn ? crmCopyBtn(s.id) : ''}</div><div class="text-xs font-bold text-slate-500 mt-0.5">${esc(s.className || '')} · Ball ${esc(s.score ?? '—')} · ${stBadge(s.callStatus)}</div></div><button class="text-2xl text-slate-400" onclick="document.getElementById('cc-modal').remove()">✕</button></div>
    ${ph ? `<a href="${telHref(ph)}" onclick="callCrm.dialed(${s.id})" class="cc-call mt-4 !text-base !py-3">📞 ${esc(ph)}</a>` : ''}
    ${canEdit() ? `<div id="cc-mrec" class="mt-2 flex justify-end" data-sid="${s.id}">${recHtml(s.id)}</div>` : ''}
    ${canEdit() ? `<div class="mt-4 grid grid-cols-3 gap-2">${OUTCOMES.map(o => `<button class="cc-out" style="--c:${o.color}" onclick="callCrm.mOut('${o.k}')"><span class="i">${o.icon}</span><span>${o.label}</span><span class="x">+${o.xp} XP</span></button>`).join('')}</div>
    <textarea id="cc-mnote" rows="2" class="cc-in w-full mt-3" placeholder="Izoh…"></textarea>
    <div class="mt-2 flex flex-wrap gap-1.5">${NOTE_CHIPS.map(n => `<button class="cc-chip" onclick="const t=document.getElementById('cc-mnote');t.value=(t.value?t.value+', ':'')+'${esc(n)}'">${esc(n)}</button>`).join('')}</div>
    <div class="mt-3 flex flex-wrap items-center gap-2 text-xs font-black">📅 Qayta qo‘ng‘iroq: <input type="datetime-local" id="cc-mnext" class="cc-in" value="${s.nextCall ? toLocalInput(new Date(s.nextCall).getTime()) : ''}">
      <button class="cc-chip" onclick="document.getElementById('cc-mnext').value='${toLocalInput(quickNext('2h'))}'">2 soat</button><button class="cc-chip" onclick="document.getElementById('cc-mnext').value='${toLocalInput(quickNext('tom'))}'">Ertaga</button><button class="cc-chip" onclick="document.getElementById('cc-mnext').value='${toLocalInput(quickNext('3d'))}'">3 kun</button>
      <button class="cc-btn bg-slate-900 text-white" onclick="callCrm.mSaveNext()">Saqlash</button></div>` : ''}
    <div class="mt-5 font-black text-sm mb-2">🕘 Tarix</div>${timelineHtml(s)}
  </div>`;
  document.body.appendChild(el);
}

// ---------------------------------------------------------
// Ommaviy amallar
// ---------------------------------------------------------
Object.assign(C, {
  render: f => render(f !== false),
  setView(v) { C.view = v; C.acadNav = true; try { localStorage.setItem('callView', v); } catch {} render(true); },
  set(k, v) { C[k] = v; C.page = 1; render(true); },
  setMe(v) {
    if (v === '__new') { v = (prompt('Ismingiz (operator):') || '').trim(); if (!v) return render(true); if (isAdmin() && !(state.callOperators || []).includes(v)) { state.callOperators = [...(state.callOperators || []), v]; saveState(); } }
    try { localStorage.setItem('callMe', JSON.stringify(v)); } catch {}
    C.curId = null; C.acadNav = true; render(true); if (v) { toastBig(`Xush kelibsiz, ${v}! 👋`, 'Bugun ham rekord qo‘yamiz 🚀'); sound('badge'); }
  },
  toggleSound() { C.sound = !C.sound; try { localStorage.setItem('callSound', C.sound ? '1' : '0'); } catch {} render(true); if (C.sound) sound('tick'); },
  out(id, k) { const o = OUTCOMES.find(x => x.k === k); if (k === 'trial' && !C.skipOrder) { C.order(id, true); return; } C.skipOrder = false; if (o.next === 'ask') { C.pending = k; render(true); setTimeout(() => document.getElementById('cc-next-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); return; } record(id, k); },
  finish(kind) {
    if (!C.pending || C.curId == null) return;
    let nextAt = '';
    if (kind === 'custom') nextAt = document.getElementById('cc-next')?.value || '';
    else if (kind !== 'none') nextAt = new Date(quickNext(kind)).toISOString();
    record(C.curId, C.pending, { nextAt, noNext: kind === 'none' });
  },
  cancelPending() { C.pending = null; render(true); },
  addNote(n) { C.note = (C.note ? C.note + ', ' : '') + n; const t = document.getElementById('cc-note'); if (t) { t.value = C.note; t.focus(); } },
  dialed(id) { if (qcPendingGuard()) return; const s = (state.students || []).find(x => x.id === (id ?? C.curId)); if (s) { s.callLock = { by: me(), until: new Date(now() + 10 * 60000).toISOString() }; saveState(); if (LS.get('callAutoRec', true) && REC.state !== 'rec') startRec(s.id); } },
  skip(id) { C.skipped.add(id); const s = (state.students || []).find(x => x.id === id); if (s && s.callLock?.by === me()) { delete s.callLock; saveState(); } C.curId = null; render(true); },
  unskip() { C.skipped.clear(); render(true); },
  jump(id) { const cur = (state.students || []).find(x => x.id === C.curId); if (cur && cur.callLock?.by === me()) delete cur.callLock; pickLead(id); render(true); },
  open: openModal,
  mOut(k) {
    const id = C.mId, o = OUTCOMES.find(x => x.k === k);
    const note = document.getElementById('cc-mnote')?.value || '';
    const nv = document.getElementById('cc-mnext')?.value || '';
    if (o.next === 'ask' && !nv) { showToast('Qayta qo‘ng‘iroq sanasini tanlang (pastda) 📅', '📅'); document.getElementById('cc-mnext')?.focus(); return; }
    document.getElementById('cc-modal')?.remove();
    record(id, k, { note, nextAt: o.next === 'ask' ? new Date(nv).toISOString() : '', noNext: true });
  },
  mSaveNext() {
    const s = (state.students || []).find(x => x.id === C.mId); const v = document.getElementById('cc-mnext')?.value;
    if (!s) return; s.nextCall = v ? new Date(v).toISOString() : null; saveState(); showToast(v ? `Eslatma: ${fmtWhen(new Date(v).getTime())}` : 'Sana olib tashlandi', '📅'); document.getElementById('cc-modal')?.remove(); render(true);
  },
  came(id) { record(id, 'came', { noNext: true }); },
  assign(id, op) { const s = (state.students || []).find(x => x.id === id); if (!s) return; s.callOp = op || null; if (!op) delete s.callOp; saveState(); showToast(op ? `🎧 ${op} ga biriktirildi` : 'Biriktirish olib tashlandi'); },
  setStatus(id, st) {
    const s = (state.students || []).find(x => x.id === id); if (!s) return;
    if (st === 'Keldi') return record(id, 'came', { noNext: true });
    s.callStatus = st; if (['Kelmaydi', 'Raqamsiz'].includes(st)) s.nextCall = null; saveState(); showToast(`Holat: ${st}`);
  },
  distribute() {
    const ops = operators();
    if (!ops.length) return alert('Operatorlar ro‘yxati bo‘sh. Admin “⚙️ Operatorlar” bo‘limida ismlarni kiritsin.');
    const pool = filtered().filter(s => !s.callOp && phoneOf(s) && !['Keldi', 'Kelmaydi', 'Raqamsiz'].includes(s.callStatus));
    if (!pool.length) return showToast('Taqsimlanmagan lid yo‘q', 'ℹ️');
    document.getElementById('cc-dist')?.remove();
    const el = document.createElement('div');
    el.id = 'cc-dist';
    el.className = 'cc fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-sm grid place-items-center p-4';
    el.onclick = e => { if (e.target === el) el.remove(); };
    el.innerHTML = `<div class="cc-card cc-lead w-full max-w-md p-5"><div class="text-lg font-black">👥 Lidlarni taqsimlash</div>
      <div class="text-xs text-slate-500 font-bold mt-1">${pool.length} ta bo‘sh lid (joriy filtr bo‘yicha) tanlangan operatorlarga teng bo‘linadi. Yuqori balllilar navbat bilan beriladi.</div>
      <div class="mt-3 space-y-1.5 max-h-64 overflow-y-auto">${ops.map(o => `<label class="flex items-center gap-2 p-2 rounded-xl border border-slate-200 font-black text-sm cursor-pointer hover:bg-orange-50"><input type="checkbox" class="cc-dop" value="${esc(o)}" checked> 🎧 ${esc(o)} <span class="ml-auto text-[11px] text-slate-400">${(state.students || []).filter(s => s.callOp === o).length} ta bor</span></label>`).join('')}</div>
      <div class="mt-4 flex justify-end gap-2"><button class="cc-btn bg-slate-100" onclick="document.getElementById('cc-dist').remove()">Bekor</button><button class="cc-btn bg-orange-500 text-white" onclick="callCrm.doDistribute()">Taqsimlash 🚀</button></div></div>`;
    document.body.appendChild(el);
    C._pool = pool.map(s => s.id);
  },
  doDistribute() {
    const sel = [...document.querySelectorAll('.cc-dop:checked')].map(i => i.value);
    if (!sel.length) return showToast('Kamida bitta operator tanlang', '⚠️');
    const ids = C._pool || [];
    const byId = new Map((state.students || []).map(s => [s.id, s]));
    const pool = ids.map(id => byId.get(id)).filter(Boolean).sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
    pool.forEach((s, i) => { s.callOp = sel[i % sel.length]; });
    saveState();
    document.getElementById('cc-dist')?.remove();
    confetti(90); sound('badge');
    toastBig('👥 Taqsimlandi!', sel.map(o => `${o}: ${Math.ceil(pool.length / sel.length)}`).slice(0, 4).join(' · '));
    render(true);
  },
  excel() {
    const arr = filtered();
    const rows = arr.map(s => { const l = (s.callLog || []).at(-1); return {
      'F.I.Sh.': (window.crmPrettyName ? crmPrettyName(s) : s.fullName), 'Asl ism': s.fullName, 'Sinf': s.className, 'Telefon': phoneOf(s), 'Ball': s.score, 'Holat': s.callStatus || 'Yangi', 'Operator': s.callOp || '',
      'Qo‘ng‘iroqlar soni': (s.callLog || []).length, 'Oxirgi qo‘ng‘iroq': l ? new Date(l.t).toLocaleString('uz-UZ') : '', 'Oxirgi natija': l ? (OUTCOMES.find(o => o.k === l.k)?.label || l.st) : '',
      'Izoh': l?.note || '', 'Qayta qo‘ng‘iroq': s.nextCall ? new Date(s.nextCall).toLocaleString('uz-UZ') : '', 'Keldi': s.cameAt ? new Date(s.cameAt).toLocaleDateString('uz-UZ') : '',
      'Edutizimda o‘qiydi': isStudying(s) ? 'Ha' : '' }; });
    if (!window.XLSX) return alert('Excel kutubxonasi yuklanmadi');
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 28 }, { wch: 6 }, { wch: 15 }, { wch: 6 }, { wch: 18 }, { wch: 16 }, { wch: 8 }, { wch: 18 }, { wch: 14 }, { wch: 34 }, { wch: 18 }, { wch: 10 }, { wch: 8 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Call CRM');
    const b = board('week');
    if (b.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(b.map((r, i) => ({ '#': i + 1, 'Operator': r.name, 'Qo‘ng‘iroq': r.calls, 'Sinovga yozildi': r.trial, 'Keldi': r.came, 'Konversiya %': r.calls ? Math.round(r.trial / r.calls * 100) : 0, 'XP': r.xp }))), 'Haftalik reyting');
    XLSX.writeFile(wb, `CallCRM_${(crm().schoolName || 'maktab').replace(/\s+/g, '_')}${C.cls !== 'ALL' ? '_' + C.cls + '-sinf' : ''}_${dayKey()}.xlsx`);
    showToast(`${rows.length} ta lid Excelga yuklandi`, '📊');
  },
  ggEdit() {
    const g = ggCfg() || GG_DEF;
    const n = prompt('🏁 Nechta yangi o‘quvchi (O‘qishga yozildi)? Bo‘sh — maqsadni o‘chirish', String(g.n)); if (n === null) return;
    if (!String(n).trim()) { state.callGrowGoal = { off: true }; saveState(); return render(false); }
    const date = prompt('📅 Qaysi sanagacha? (YYYY-MM-DD)', g.date); if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) return;
    const from = prompt('▶️ Qaysi sanadan hisoblansin? (YYYY-MM-DD)', g.from || dayKey()); if (!from || !/^\d{4}-\d{2}-\d{2}$/.test(from.trim())) return;
    state.callGrowGoal = { n: Math.max(1, Number(n) || 50), date: date.trim(), from: from.trim() }; saveState(); render(false);
  },
  settings() {
    const cur = (state.callOperators || []).join(', ');
    const v = prompt('Operatorlar ismlari (vergul bilan):', cur);
    if (v == null) return;
    state.callOperators = v.split(',').map(x => x.trim()).filter(Boolean);
    const g = prompt('Kunlik qo‘ng‘iroq maqsadi (har bir operator uchun):', String(dailyGoal()));
    if (g != null && Number(g) > 0) state.callDailyGoal = Number(g);
    saveState(); render(true); showToast('Saqlandi', '⚙️');
  }
});

// =========================================================
// 🎮 MUSOBAQALAR: sprint, duel, jamoalar jangi, kunlik missiyalar, omad g'ildiragi, shon-sharaf zali
// =========================================================
const METRIC = { xp: ['XP', '⚡'], calls: ['qo‘ng‘iroq', '📞'], trial: ['sinov', '📝'], came: ['keldi', '✅'] };
const tms = x => new Date(x).getTime();
function scoreIn(name, from, to, metric) {
  let v = 0;
  for (const l of allLogs()) {
    if (l.by !== name) continue;
    const t = tms(l.t); if (t < from || t > to) continue;
    if (metric === 'xp') v += l.xp || 0;
    else if (metric === 'calls') v += isCall(l) ? 1 : 0;
    else if (metric === 'trial') v += l.k === 'trial' ? 1 : 0;
    else if (metric === 'came') v += l.k === 'came' ? 1 : 0;
  }
  return v;
}
const activeGames = () => (C.games || []).filter(g => g.status === 'active' && tms(g.ends_at) > now() && tms(g.starts_at) <= now());
const finishedGames = () => (C.games || []).filter(g => g.status === 'active' && tms(g.ends_at) <= now());
function gameRows(g) {
  const from = tms(g.starts_at), to = tms(g.ends_at);
  if (g.kind === 'duel') return [g.data?.from, g.data?.to].filter(Boolean).map(n => ({ name: n, v: scoreIn(n, from, to, g.metric) })).sort((a, b) => b.v - a.v);
  if (g.kind === 'team') return (g.data?.teams || []).map(t => ({ name: t.name, members: t.members || [], v: (t.members || []).reduce((a, m) => a + scoreIn(m, from, to, g.metric), 0) })).sort((a, b) => b.v - a.v);
  const names = new Set(allLogs().filter(l => tms(l.t) >= from && tms(l.t) <= to).map(l => l.by));
  operators().forEach(n => names.add(n));
  return [...names].filter(Boolean).map(n => ({ name: n, v: scoreIn(n, from, to, g.metric) })).sort((a, b) => b.v - a.v);
}
const gIcon = g => g.kind === 'duel' ? '⚔️' : g.kind === 'team' ? '🛡' : '⚡';
const gName = g => g.title || (g.kind === 'duel' ? `Duel: ${g.data?.from} vs ${g.data?.to}` : g.kind === 'team' ? 'Jamoalar jangi' : 'Sprint');
const fmtLeft = ms => { ms = Math.max(0, ms); const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), sec = Math.floor(ms % 60000 / 1000); return `${h ? h + ':' : ''}${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`; };
const myInGame = g => g.kind === 'team' ? (g.data?.teams || []).find(t => (t.members || []).includes(me()))?.name : g.kind === 'duel' ? [g.data?.from, g.data?.to].includes(me()) ? me() : null : me();

function gameBanners() {
  celebrateFinished();
  const act = activeGames();
  if (!act.length) return '';
  const grad = { sprint: 'linear-gradient(110deg,#7c3aed,#db2777)', duel: 'linear-gradient(110deg,#0f172a,#b91c1c)', team: 'linear-gradient(110deg,#0369a1,#059669)' };
  return act.slice(0, 3).map(g => {
    const rows = gameRows(g), mine = myInGame(g), pos = rows.findIndex(r => r.name === mine);
    const [unit, ic] = METRIC[g.metric] || METRIC.xp;
    return `<div class="cc-banner" style="background:${grad[g.kind]}" onclick="callCrm.setView('games')">
      <span class="text-2xl">${gIcon(g)}</span>
      <div class="flex-1 min-w-[160px]"><div class="font-black text-sm">${esc(gName(g))}</div>
        <div class="text-[11px] font-bold opacity-90">${rows[0] ? `Yetakchi: ${esc(rows[0].name)} · ${rows[0].v} ${unit}` : ''}${pos >= 0 ? ` · Siz: #${pos + 1} (${rows[pos].v} ${ic})` : ''}${g.data?.prize ? ` · 🎁 ${esc(g.data.prize)}` : ''}</div></div>
      <span class="cc-timer" data-end="${tms(g.ends_at)}">${fmtLeft(tms(g.ends_at) - now())}</span></div>`;
  }).join('');
}
setInterval(() => {
  document.querySelectorAll('.cc-timer[data-end]').forEach(el => {
    const left = Number(el.dataset.end) - now();
    el.textContent = fmtLeft(left);
    if (left <= 0 && !el.dataset.done) { el.dataset.done = 1; setTimeout(() => currentTab === 'calls' && render(false), 1200); }
  });
}, 1000);
function celebrateFinished() {
  const seen = new Set(LS.get('callGamesSeen', []));
  const fresh = finishedGames().filter(g => !seen.has(g.id) && tms(g.ends_at) > now() - 6 * 3600000);
  if (!fresh.length) return;
  fresh.forEach(g => seen.add(g.id)); LS.set('callGamesSeen', [...seen].slice(-200));
  const g = fresh[0], rows = gameRows(g), w = rows[0];
  if (!w || !w.v) return;
  const iWon = w.name === myInGame(g);
  setTimeout(() => {
    confetti(iWon ? 320 : 160); sound(iWon ? 'level' : 'win');
    const el = document.createElement('div');
    el.className = 'cc-levelup';
    el.innerHTML = `<div class="box"><div class="burst">${iWon ? '🏆' : '🎉'}</div><div class="k">${esc(gName(g))} YAKUNLANDI</div><div class="n">${esc(w.name)}</div><div class="nm">${iWon ? 'Siz g‘olibsiz! Tabriklaymiz!' : 'g‘olib bo‘ldi'} · ${w.v} ${(METRIC[g.metric] || METRIC.xp)[0]}${g.data?.prize ? `<br>🎁 ${esc(g.data.prize)}` : ''}</div><button>Zo‘r! 👏</button></div>`;
    el.onclick = () => el.remove();
    document.body.appendChild(el);
  }, 500);
}

// ---------- Kunlik missiyalar ----------
const MISSIONS = [
  { id: 'c15', t: '15 ta qo‘ng‘iroq qiling', need: 15, m: 'calls', xp: 20, i: '📞' },
  { id: 'c30', t: '30 ta qo‘ng‘iroq qiling', need: 30, m: 'calls', xp: 40, i: '🚀' },
  { id: 'r8', t: '8 ta odam bilan gaplashing', need: 8, m: 'reached', xp: 25, i: '💬' },
  { id: 't2', t: '2 ta lidni sinovga yozing', need: 2, m: 'trial', xp: 40, i: '📝' },
  { id: 't4', t: '4 ta lidni sinovga yozing', need: 4, m: 'trial', xp: 70, i: '🎯' },
  { id: 'k1', t: '1 ta o‘quvchi kelsin', need: 1, m: 'came', xp: 50, i: '✅' },
  { id: 'cb5', t: 'Combo ×5 qiling', need: 5, m: 'combo', xp: 25, i: '🔥' },
  { id: 'e5', t: '9:30 gacha 5 ta qo‘ng‘iroq', need: 5, m: 'early', xp: 30, i: '🌅' },
  { id: 'n10', t: '10 ta yangi lidga birinchi qo‘ng‘iroq', need: 10, m: 'firsts', xp: 30, i: '🆕' }
];
function hash(str) { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function todayMissions() {
  const pool = [...MISSIONS], out = [];
  let h = hash(dayKey() + '|' + me());
  while (out.length < 3 && pool.length) { out.push(pool.splice(h % pool.length, 1)[0]); h = hash(String(h)); }
  return out;
}
function bumpCombo() { const k = 'callBestCombo:' + dayKey(); if (C.combo > LS.get(k, 0)) LS.set(k, C.combo); }
function missionProgress(m) {
  const d0 = startOfDay(), mine = allLogs().filter(l => l.by === me() && tms(l.t) >= d0 && isCall(l));
  if (m.m === 'calls') return mine.length;
  if (m.m === 'reached') return mine.filter(l => !['noans', 'bad'].includes(l.k)).length;
  if (m.m === 'trial') return mine.filter(l => l.k === 'trial').length;
  if (m.m === 'came') return mine.filter(l => l.k === 'came').length;
  if (m.m === 'combo') return LS.get('callBestCombo:' + dayKey(), 0);
  if (m.m === 'early') { const lim = startOfDay() + 9.5 * 3600000; return mine.filter(l => tms(l.t) < lim).length; }
  if (m.m === 'firsts') { const first = new Map(); allLogs().filter(isCall).forEach(l => { if (l.sid != null && !first.has(l.sid)) first.set(l.sid, l); }); return mine.filter(l => first.get(l.sid) === l).length; }
  return 0;
}
const claimed = note => allLogs().some(l => l.by === me() && l.k === 'bonus' && l.note === note);

// ---------- Omad g'ildiragi ----------
const WHEEL = [5, 15, 10, 30, 5, 20, 10, 50];
const WHEEL_COL = ['#F2642A', '#a855f7', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#ef4444'];
function spinsLeft() {
  const d0 = startOfDay(), mine = allLogs().filter(l => l.by === me() && tms(l.t) >= d0);
  return Math.floor(mine.filter(isCall).length / 10) - mine.filter(l => l.k === 'bonus' && String(l.note || '').startsWith('spin')).length;
}

// ---------- Shon-sharaf zali ----------
function hallOfFame() {
  const days = new Map();
  allLogs().forEach(l => { if (!l.by) return; const d = dayKey(tms(l.t)); const m = days.get(d) || new Map(); const r = m.get(l.by) || { xp: 0, calls: 0, trial: 0 }; r.xp += l.xp || 0; if (isCall(l)) r.calls++; if (l.k === 'trial') r.trial++; m.set(l.by, r); days.set(d, m); });
  const champs = [], rec = { calls: null, trial: null, xp: null };
  [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).forEach(([d, m]) => {
    const arr = [...m.entries()].sort((a, b) => b[1].xp - a[1].xp);
    if (arr[0] && d !== dayKey()) champs.push({ d, name: arr[0][0], xp: arr[0][1].xp });
    arr.forEach(([n, r]) => ['calls', 'trial', 'xp'].forEach(k => { if (!rec[k] || r[k] > rec[k].v) rec[k] = { v: r[k], name: n, d }; }));
  });
  const wins = new Map(); champs.forEach(c => wins.set(c.name, (wins.get(c.name) || 0) + 1));
  return { champs: champs.slice(0, 7), rec, crowns: [...wins.entries()].sort((a, b) => b[1] - a[1]) };
}

function gamesHtml() {
  const act = activeGames(), fin = finishedGames().slice(0, 6);
  const pending = (C.games || []).filter(g => g.kind === 'duel' && g.status === 'pending' && tms(g.ends_at) > now());
  const ms = todayMissions(), sl = spinsLeft(), hof = hallOfFame();
  const card = g => {
    const rows = gameRows(g), [unit] = METRIC[g.metric] || METRIC.xp, live = tms(g.ends_at) > now();
    let body;
    if (g.kind === 'team' || g.kind === 'duel') {
      const [a, b] = g.kind === 'team' ? (g.data?.teams || []).map(t => ({ name: t.name, v: rows.find(r => r.name === t.name)?.v || 0, members: t.members })) : [g.data?.from, g.data?.to].map(n => ({ name: n, v: rows.find(r => r.name === n)?.v || 0 }));
      const tot = (a?.v || 0) + (b?.v || 0), pa = tot ? Math.max(12, Math.min(88, a.v / tot * 100)) : 50;
      body = `<div class="flex items-center justify-between mt-3 text-center"><div class="flex-1"><div class="text-3xl font-black text-orange-600">${a?.v || 0}</div><div class="text-xs font-black">${esc(a?.name)}</div></div><div class="cc-vs px-3">VS</div><div class="flex-1"><div class="text-3xl font-black text-violet-600">${b?.v || 0}</div><div class="text-xs font-black">${esc(b?.name)}</div></div></div>
        <div class="cc-tug mt-3" style="--mid:${pa}%"><div style="width:${pa}%;background:linear-gradient(90deg,#F2642A,#fb923c)">${esc(a?.name || '')}</div><div style="width:${100 - pa}%;background:linear-gradient(90deg,#8b5cf6,#a855f7);justify-content:flex-end">${esc(b?.name || '')}</div></div>
        ${g.kind === 'team' ? `<div class="grid grid-cols-2 gap-2 mt-2 text-[11px] font-bold text-slate-500"><div>${(a?.members || []).map(esc).join(', ')}</div><div class="text-right">${(b?.members || []).map(esc).join(', ')}</div></div>` : ''}`;
    } else {
      body = `<div class="mt-3 space-y-1.5">${rows.slice(0, 6).map((r, i) => { const w = rows[0].v ? r.v / rows[0].v * 100 : 0; return `<div class="flex items-center gap-2 text-xs"><span class="w-6 text-center font-black">${['🥇', '🥈', '🥉'][i] || i + 1}</span><span class="w-24 truncate font-black ${r.name === me() ? 'text-orange-600' : ''}">${esc(r.name)}</span><div class="flex-1 h-5 rounded-full bg-slate-100 overflow-hidden"><div style="width:${Math.max(3, w)}%;height:100%;border-radius:99px;background:linear-gradient(90deg,#7c3aed,#db2777);transition:width 1s"></div></div><span class="w-12 text-right font-black">${r.v}</span></div>`; }).join('') || '<div class="text-xs text-slate-400 font-bold">Hali natija yo‘q</div>'}</div>`;
    }
    return `<div class="cc-card p-4 cc-lead"><div class="flex items-center gap-2"><span class="text-2xl">${gIcon(g)}</span><div class="flex-1 min-w-0"><div class="font-black truncate">${esc(gName(g))}</div><div class="text-[11px] font-bold text-slate-500">${(METRIC[g.metric] || METRIC.xp)[1]} ${unit} bo‘yicha${g.data?.prize ? ` · 🎁 ${esc(g.data.prize)}` : ''}${g.data?.stake ? ` · 🎲 ${esc(g.data.stake)}` : ''}</div></div>
      ${live ? `<span class="cc-timer !text-sm text-white" style="background:#0f172a" data-end="${tms(g.ends_at)}">${fmtLeft(tms(g.ends_at) - now())}</span>` : `<span class="cc-badge" style="background:#fef3c7;color:#92400e">🏁 ${esc(rows[0]?.name || '—')}</span>`}
      ${isAdmin() && live ? `<button class="text-slate-300 hover:text-red-500 text-sm" title="To‘xtatish" onclick="callCrm.stopGame(${g.id})">✕</button>` : ''}</div>${body}</div>`;
  };
  return `
  <div class="grid lg:grid-cols-[1fr_340px] gap-4">
    <div class="space-y-4">
      <div class="cc-card p-4"><div class="flex flex-wrap items-center gap-2"><div class="font-black flex-1">🎮 Musobaqalar</div>
        ${me() ? `<button class="cc-btn text-white" style="background:linear-gradient(135deg,#0f172a,#b91c1c)" onclick="callCrm.newDuel()">⚔️ Duelga chaqirish</button>` : ''}
        ${isAdmin() ? `<button class="cc-btn text-white" style="background:linear-gradient(135deg,#7c3aed,#db2777)" onclick="callCrm.newGame('sprint')">⚡ Sprint boshlash</button><button class="cc-btn text-white" style="background:linear-gradient(135deg,#0369a1,#059669)" onclick="callCrm.newGame('team')">🛡 Jamoalar jangi</button>` : ''}</div>
        ${pending.length ? `<div class="mt-3 space-y-2">${pending.map(g => `<div class="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-rose-50 border border-rose-100 text-xs font-black">⚔️ ${esc(g.data?.from)} → ${esc(g.data?.to)} · ${(METRIC[g.metric] || METRIC.xp)[0]} · ${Math.round((g.data?.dur || 0) / 60000)} daq
          ${g.data?.to === me() ? `<button class="cc-btn !py-1 bg-emerald-500 text-white ml-auto" onclick="callCrm.duelAnswer(${g.id},true)">Qabul qilaman 💪</button><button class="cc-btn !py-1 bg-slate-200" onclick="callCrm.duelAnswer(${g.id},false)">Rad</button>` : '<span class="ml-auto text-slate-400">javob kutilmoqda…</span>'}</div>`).join('')}</div>` : ''}
      </div>
      ${act.length ? `<div class="grid md:grid-cols-2 gap-4">${act.map(card).join('')}</div>` : `<div class="cc-card p-8 text-center"><div class="text-5xl cc-empty">🏟</div><div class="font-black mt-2">Hozir faol musobaqa yo‘q</div><div class="text-xs text-slate-500 font-semibold mt-1">${isAdmin() ? 'Sprint yoki jamoalar jangini boshlang — operatorlar ekranida darhol taymer chiqadi.' : 'Hamkasbingizni duelga chaqiring yoki admin sprint boshlashini kuting!'}</div></div>`}
      ${fin.length ? `<div><div class="font-black text-sm text-slate-500 mb-2">🏁 Yakunlanganlar</div><div class="grid md:grid-cols-2 gap-4">${fin.map(card).join('')}</div></div>` : ''}
    </div>
    <div class="space-y-4">
      <div class="cc-card p-4"><div class="font-black mb-3">🎯 Bugungi missiyalar</div>
        ${me() ? ms.map(m => { const p = missionProgress(m), done = p >= m.need, note = `mission:${m.id}:${dayKey()}`, got = claimed(note); return `<div class="cc-mission ${done ? 'done' : ''} mb-2"><span class="text-2xl">${got ? '🏅' : m.i}</span><div class="flex-1 min-w-0"><div class="text-xs font-black">${esc(m.t)}</div><div class="bar mt-1.5"><i style="width:${Math.min(100, p / m.need * 100)}%"></i></div><div class="text-[10px] font-bold text-slate-500 mt-1">${Math.min(p, m.need)} / ${m.need} · +${m.xp} XP</div></div>
          ${got ? '<span class="cc-badge" style="background:#d1fae5;color:#065f46">Olindi ✓</span>' : done ? `<button class="cc-btn cc-claim text-white bg-gradient-to-r from-amber-400 to-orange-500" onclick="callCrm.claim('${m.id}')">🎁 Olish</button>` : ''}</div>`; }).join('') : '<div class="text-xs text-slate-400 font-bold">Avval ismingizni tanlang</div>'}
      </div>
      <div class="cc-card p-4 text-center"><div class="font-black mb-1">🎡 Omad g‘ildiragi</div><div class="text-[11px] font-bold text-slate-500 mb-3">Har 10 ta qo‘ng‘iroq = 1 aylantirish · Sizda: <b class="text-orange-600">${Math.max(0, sl)}</b></div>
        <div class="cc-wheel-wrap"><div class="cc-wheel-pin"></div><div class="cc-wheel" id="cc-wheel" style="background:conic-gradient(${WHEEL.map((_, i) => `${WHEEL_COL[i]} ${i * 45}deg ${(i + 1) * 45}deg`).join(',')});transform:rotate(${C.wheelRot || 0}deg)">
          ${WHEEL.map((v, i) => `<span style="transform:rotate(${i * 45 + 22.5 - 90}deg) translate(62px,-9px)">${v}</span>`).join('')}</div><div class="cc-wheel-hub">🎁</div></div>
        <button class="cc-btn mt-4 text-white ${sl > 0 ? 'cc-claim' : 'opacity-40'}" style="background:linear-gradient(135deg,#F2642A,#db2777)" ${sl > 0 ? '' : 'disabled'} onclick="callCrm.spin()">🎰 Aylantirish</button>
      </div>
      <div class="cc-card p-4"><div class="font-black mb-3">👑 Shon-sharaf zali</div>
        <div class="grid grid-cols-3 gap-2 text-center mb-3">${[['📞', 'calls', 'qo‘ng‘iroq'], ['📝', 'trial', 'sinov'], ['⚡', 'xp', 'XP']].map(([i, k, l]) => { const r = hof.rec[k]; return `<div class="rounded-2xl bg-gradient-to-b from-amber-50 to-white border border-amber-100 p-2"><div class="text-lg">${i}</div><div class="text-lg font-black">${r ? r.v : '—'}</div><div class="text-[9px] font-black text-slate-500 leading-tight">kunlik rekord ${l}${r ? `<br>${esc(r.name)}` : ''}</div></div>`; }).join('')}</div>
        ${hof.champs.length ? `<div class="text-[11px] font-black text-slate-400 mb-1">Kun qahramonlari</div>${hof.champs.map(c => `<div class="flex items-center gap-2 py-1 text-xs"><span>👑</span><span class="font-black flex-1 truncate">${esc(c.name)}</span><span class="text-slate-400 font-bold">${c.d.slice(5).split('-').reverse().join('.')}</span><span class="font-black text-orange-600">${c.xp} XP</span></div>`).join('')}` : '<div class="text-xs text-slate-400 font-bold">Birinchi kun qahramoni ertaga aniqlanadi</div>'}
        ${hof.crowns.length ? `<div class="mt-2 flex flex-wrap gap-1">${hof.crowns.slice(0, 5).map(([n, c]) => `<span class="cc-badge" style="background:#fef3c7;color:#92400e">${'👑'.repeat(Math.min(c, 5))} ${esc(n)}</span>`).join('')}</div>` : ''}
      </div>
    </div>
  </div>`;
}

// ---------- Duel takliflari (opponentga popup) ----------
function duelInvites() {
  if (!me() || document.querySelector('.cc-invite')) return;
  const seen = new Set(LS.get('callDuelSeen', []));
  const g = (C.games || []).find(x => x.kind === 'duel' && x.status === 'pending' && x.data?.to === me() && !seen.has(x.id) && tms(x.ends_at) > now());
  if (!g) return;
  seen.add(g.id); LS.set('callDuelSeen', [...seen].slice(-100));
  sound('badge');
  const el = document.createElement('div');
  el.className = 'cc cc-invite';
  el.innerHTML = `<div class="box"><div class="text-6xl cc-empty">⚔️</div><div class="text-xl font-black mt-2">${esc(g.data.from)} sizni duelga chaqirdi!</div>
    <div class="text-sm font-bold text-slate-500 mt-1">${(METRIC[g.metric] || METRIC.xp)[1]} ${(METRIC[g.metric] || METRIC.xp)[0]} bo‘yicha · ${Math.round(g.data.dur / 60000)} daqiqa${g.data.stake ? `<br>🎲 Garov: ${esc(g.data.stake)}` : ''}</div>
    <div class="mt-4 flex gap-2 justify-center"><button class="cc-btn bg-emerald-500 text-white" onclick="callCrm.duelAnswer(${g.id},true);this.closest('.cc-invite').remove()">Qabul qilaman 💪</button><button class="cc-btn bg-slate-200" onclick="callCrm.duelAnswer(${g.id},false);this.closest('.cc-invite').remove()">Hozir emas</button></div></div>`;
  document.body.appendChild(el);
}

// ---------- Modal yordamchisi ----------
function modal(html, lock) {
  document.getElementById('cc-m2')?.remove();
  const el = document.createElement('div');
  el.id = 'cc-m2';
  el.className = 'cc fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-sm grid place-items-center p-4';
  el.onclick = e => { if (e.target === el && !lock) el.remove(); else if (e.target === el) { const c = el.firstElementChild; c.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 250 }); } };
  el.innerHTML = `<div class="cc-card cc-lead w-full max-w-md p-5 max-h-[92vh] overflow-y-auto">${html}</div>`;
  document.body.appendChild(el);
  return el;
}
const closeM = () => document.getElementById('cc-m2')?.remove();
const metricSel = id => `<select id="${id}" class="cc-in w-full">${Object.entries(METRIC).map(([k, [l, i]]) => `<option value="${k}">${i} ${l}</option>`).join('')}</select>`;

// =========================================================
// 👥 OPERATORLAR (admin)
// =========================================================
async function opsCall(body) {
  const { data, error } = window.crmInvoke ? await crmInvoke('crm-operators', body) : await crm().sb.functions.invoke('crm-operators', { body });
  if (data && data.ok === false) return data;
  if (error) return { ok: false, error: data?.error || error.message };
  return data || { ok: false, error: 'Javob yo‘q' };
}
async function loadOps() {
  if (C.opsLoading) return;
  C.opsLoading = true;
  const r = await opsCall({ action: 'list' });
  C.opsLoading = false;
  C.opsList = r.ok ? r.operators : [];
  C.opsErr = r.ok ? '' : r.error;
  if (currentTab === 'calls' && C.view === 'ops') render(true);
}
function opsHtml() {
  if (!C.opsList && !C.opsLoading) loadOps();
  const link = `${location.origin}${location.pathname}?operator`;
  const list = C.opsList || [];
  return `
  <div class="grid lg:grid-cols-[1fr_360px] gap-4">
    <div class="cc-card p-5">
      <div class="flex items-center justify-between gap-2"><div class="font-black text-lg">👥 Operatorlar <span class="text-slate-400 text-sm">(${list.length})</span></div><button class="cc-chip" onclick="callCrm.reloadOps()">🔄</button></div>
      ${C.opsErr ? `<div class="mt-2 text-xs font-bold text-rose-600">⚠️ ${esc(C.opsErr)}</div>` : ''}
      <div class="mt-4 grid sm:grid-cols-2 gap-3">
        ${C.opsLoading && !list.length ? '<div class="text-sm text-slate-400 font-bold">⏳ Yuklanmoqda…</div>' : ''}
        ${list.map(o => { const st = statsFor(o.name), lv = levelOf(st.allXp); return `<div class="rounded-2xl border border-slate-200 p-4 bg-gradient-to-br from-white to-orange-50/40">
          <div class="flex items-center gap-3"><div class="w-12 h-12 rounded-2xl grid place-items-center text-2xl text-white" style="background:linear-gradient(135deg,#F2642A,#db2777)">${lv.icon}</div>
            <div class="flex-1 min-w-0"><div class="font-black truncate">${esc(o.name)}</div><div class="text-[11px] font-bold text-slate-500">login: <b class="text-slate-800">${esc(o.login)}</b> · ${lv.n}-daraja</div></div></div>
          <div class="grid grid-cols-4 gap-1 mt-3 text-center">${[['📞', st.todayCalls], ['📝', st.todayTrial], ['✅', st.todayCame], ['⚡', st.todayXp]].map(([i, v]) => `<div class="rounded-xl bg-white border border-slate-100 py-1"><div class="text-xs">${i}</div><div class="text-sm font-black">${v}</div></div>`).join('')}</div>
          <div class="flex gap-1.5 mt-3"><button class="cc-chip flex-1" onclick="callCrm.opPass('${o.id}')">🔑 Parol</button><button class="cc-chip flex-1" onclick="callCrm.opRename('${o.id}','${esc(o.name)}')">✏️ Ism</button><button class="cc-chip" onclick="callCrm.opRemove('${o.id}','${esc(o.name)}')">🗑</button></div>
        </div>`; }).join('')}
        ${!C.opsLoading && !list.length && !C.opsErr ? '<div class="text-sm text-slate-400 font-bold">Hali operator yo‘q — o‘ng tomonda qo‘shing 👉</div>' : ''}
      </div>
    </div>
    <div class="space-y-4">
      <div class="cc-card p-5"><div class="font-black text-lg">➕ Yangi operator</div>
        <div class="text-[11px] font-bold text-slate-500 mt-1">Operator faqat <b>Call CRM</b> bo‘limini ko‘radi. Email kerak emas — login va parol yetarli.</div>
        <div class="space-y-2 mt-3">
          <input id="op-name" class="cc-in w-full" placeholder="Ism Familiya">
          <input id="op-login" class="cc-in w-full" placeholder="Login (masalan: gulnoza)" autocapitalize="none" oninput="this.value=this.value.toLowerCase().replace(/[^a-z0-9._-]/g,'')">
          <div class="flex gap-2"><input id="op-pass" class="cc-in flex-1" placeholder="Parol (kamida 6)"><button class="cc-chip" onclick="document.getElementById('op-pass').value=callCrm.genPass()">🎲</button></div>
          <button class="cc-btn w-full text-white" style="background:linear-gradient(135deg,#F2642A,#db2777)" onclick="callCrm.opCreate()">➕ Operator qo‘shish</button>
        </div>
        <div id="op-created"></div>
      </div>
      <div class="cc-card p-5"><div class="font-black">🔗 Operator kirish havolasi</div>
        <div class="text-[11px] font-bold text-slate-500 mt-1">Operator shu havolani ochib, login va parolini kiritadi.</div>
        <div class="mt-2 flex gap-2"><input class="cc-in flex-1 !text-[11px]" readonly value="${esc(link)}"><button class="cc-chip" onclick="navigator.clipboard.writeText('${esc(link)}');showToast('Nusxalandi','📋')">📋</button></div>
        <div class="mt-3 text-[11px] font-bold text-slate-500">🎯 Kunlik maqsad: <b>${dailyGoal()}</b> ta qo‘ng‘iroq · <button class="text-orange-600 underline" onclick="callCrm.settings()">o‘zgartirish</button></div>
      </div>
    </div>
  </div>`;
}

// =========================================================
// 🎧 Operator rejimi: faqat Call CRM
// =========================================================
function applyOperatorMode() {
  if (crm().role !== 'operator' || document.body.classList.contains('cc-opmode')) return;
  document.body.classList.add('cc-opmode');
}
const prevSwitchCC = window.switchTab;
window.switchTab = function (name) { return prevSwitchCC(crm().role === 'operator' ? 'calls' : name); };

Object.assign(C, {
  newGame(kind) {
    const ops = operators();
    modal(`<div class="text-lg font-black">${kind === 'team' ? '🛡 Jamoalar jangi' : '⚡ Sprint musobaqa'}</div>
      <div class="space-y-2 mt-3 text-xs font-black">
        <input id="g-title" class="cc-in w-full" placeholder="Nomi (masalan: Tushlikgacha sinov poygasi)" value="${kind === 'team' ? 'Jamoalar jangi' : 'Sprint'}">
        <label class="block">Nima bo‘yicha ${metricSel('g-metric')}</label>
        <label class="block">Davomiyligi <select id="g-dur" class="cc-in w-full"><option value="15">15 daqiqa</option><option value="30">30 daqiqa</option><option value="60" selected>1 soat</option><option value="120">2 soat</option><option value="day">Bugun oxirigacha</option><option value="week">Hafta oxirigacha</option></select></label>
        <input id="g-prize" class="cc-in w-full" placeholder="🎁 Sovrin (masalan: 100 000 so‘m bonus)">
        ${kind === 'team' ? `<div class="grid grid-cols-2 gap-2"><input id="g-ta" class="cc-in" value="🔥 Olovlar"><input id="g-tb" class="cc-in" value="⚡ Chaqmoqlar"></div>
          <div class="space-y-1 max-h-48 overflow-y-auto">${ops.map((o, i) => `<div class="flex items-center gap-2 p-2 rounded-xl border border-slate-200"><span class="flex-1">${esc(o)}</span><select class="cc-in !py-1 g-tm" data-n="${esc(o)}"><option value="">—</option><option value="a" ${i % 2 === 0 ? 'selected' : ''}>1-jamoa</option><option value="b" ${i % 2 ? 'selected' : ''}>2-jamoa</option></select></div>`).join('')}</div>` : ''}
      </div>
      <div class="mt-4 flex justify-end gap-2"><button class="cc-btn bg-slate-100" onclick="callCrm.closeM()">Bekor</button><button class="cc-btn text-white" style="background:linear-gradient(135deg,#7c3aed,#db2777)" onclick="callCrm.startGame('${kind}')">Boshlash 🚀</button></div>`);
  },
  async startGame(kind) {
    const v = id => document.getElementById(id)?.value || '';
    const dur = v('g-dur');
    const end = dur === 'day' ? endOfDay() : dur === 'week' ? weekStart() + 7 * 86400000 - 1 : now() + Number(dur) * 60000;
    const data = { prize: v('g-prize').trim() };
    if (kind === 'team') {
      const a = [], b = [];
      document.querySelectorAll('.g-tm').forEach(s => { if (s.value === 'a') a.push(s.dataset.n); if (s.value === 'b') b.push(s.dataset.n); });
      if (!a.length || !b.length) return showToast('Ikkala jamoaga ham a’zo tanlang', '⚠️');
      data.teams = [{ name: v('g-ta') || '1-jamoa', members: a }, { name: v('g-tb') || '2-jamoa', members: b }];
    }
    const { error } = await crm().sb.from('crm_call_games').insert({ kind, title: v('g-title').trim() || null, metric: v('g-metric'), starts_at: new Date().toISOString(), ends_at: new Date(end).toISOString(), created_by: me() || 'admin', status: 'active', data });
    if (error) return showToast(error.message, '⚠️');
    closeM(); await loadGames(); confetti(160); sound('level'); toastBig(`${kind === 'team' ? '🛡' : '⚡'} Musobaqa boshlandi!`, 'Hamma operatorlar ekranida taymer chiqdi');
    C.view = 'games'; render(true);
  },
  async stopGame(id) {
    if (!confirm('Musobaqani hozir yakunlaysizmi?')) return;
    await crm().sb.from('crm_call_games').update({ ends_at: new Date().toISOString() }).eq('id', id);
    await loadGames(); render(true);
  },
  newDuel() {
    const ops = operators().filter(o => o !== me());
    if (!ops.length) return showToast('Boshqa operator yo‘q', 'ℹ️');
    modal(`<div class="text-lg font-black">⚔️ Duelga chaqirish</div>
      <div class="space-y-2 mt-3 text-xs font-black">
        <label class="block">Raqib <select id="d-to" class="cc-in w-full">${ops.map(o => `<option>${esc(o)}</option>`).join('')}</select></label>
        <label class="block">Nima bo‘yicha ${metricSel('d-metric')}</label>
        <label class="block">Davomiyligi <select id="d-dur" class="cc-in w-full"><option value="30">30 daqiqa</option><option value="60" selected>1 soat</option><option value="120">2 soat</option><option value="240">4 soat</option></select></label>
        <input id="d-stake" class="cc-in w-full" placeholder="🎲 Garov (ixtiyoriy: masalan, yutqazgan choy olib keladi ☕)">
      </div>
      <div class="mt-4 flex justify-end gap-2"><button class="cc-btn bg-slate-100" onclick="callCrm.closeM()">Bekor</button><button class="cc-btn text-white" style="background:linear-gradient(135deg,#0f172a,#b91c1c)" onclick="callCrm.sendDuel()">Chaqirish ⚔️</button></div>`);
  },
  async sendDuel() {
    const v = id => document.getElementById(id)?.value || '';
    const dur = Number(v('d-dur')) * 60000;
    const { error } = await crm().sb.from('crm_call_games').insert({ kind: 'duel', metric: v('d-metric'), starts_at: new Date().toISOString(), ends_at: new Date(now() + 3 * 3600000).toISOString(), created_by: me(), status: 'pending', data: { from: me(), to: v('d-to'), dur, stake: v('d-stake').trim() } });
    if (error) return showToast(error.message, '⚠️');
    closeM(); await loadGames(); sound('badge'); toastBig('⚔️ Chaqiruv yuborildi!', `${v('d-to')} javobini kutamiz`); render(true);
  },
  async duelAnswer(id, yes) {
    const g = (C.games || []).find(x => x.id === id);
    if (!g) return;
    const patch = yes ? { status: 'active', starts_at: new Date().toISOString(), ends_at: new Date(now() + (g.data?.dur || 3600000)).toISOString() } : { status: 'declined' };
    const { error } = await crm().sb.from('crm_call_games').update(patch).eq('id', id);
    if (error) return showToast(error.message, '⚠️');
    await loadGames();
    if (yes) { confetti(140); sound('level'); toastBig('⚔️ Duel boshlandi!', 'Omad! 💪'); }
    render(true);
  },
  async claim(mid) {
    const m = MISSIONS.find(x => x.id === mid), note = `mission:${mid}:${dayKey()}`;
    if (!m || claimed(note) || missionProgress(m) < m.need) return;
    await bonus(m.xp, note);
    toastBig('🏅 Missiya bajarildi!', `${m.t} · +${m.xp} XP`);
  },
  async spin() {
    if (C.spinning || spinsLeft() <= 0) return;
    C.spinning = true;
    const idx = Math.floor(Math.random() * WHEEL.length), prize = WHEEL[idx];
    const target = 360 * 6 + (360 - (idx * 45 + 22.5));
    C.wheelRot = (Math.floor((C.wheelRot || 0) / 360) * 360) + target;
    const w = document.getElementById('cc-wheel');
    if (w) w.style.transform = `rotate(${C.wheelRot}deg)`;
    sound('tick');
    setTimeout(async () => { C.spinning = false; await bonus(prize, `spin:${prize}`); toastBig(`🎡 ${prize} XP yutdingiz!`, prize >= 30 ? 'Katta omad! 🍀' : 'Keyingi 10 ta qo‘ng‘iroqdan so‘ng yana!'); }, 4300);
  },
  closeM,
  reloadOps() { C.opsList = null; loadOps(); render(true); },
  genPass() { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; return Array.from({ length: 8 }, () => a[Math.floor(Math.random() * a.length)]).join(''); },
  async opCreate() {
    const name = document.getElementById('op-name').value.trim(), login = document.getElementById('op-login').value.trim(), password = document.getElementById('op-pass').value;
    const r = await opsCall({ action: 'create', name, login, password });
    if (!r.ok) return showToast(r.error, '⚠️');
    confetti(120); sound('badge');
    C.opsList = null; await loadOps();
    const link = `${location.origin}${location.pathname}?operator`;
    const text = `Registan Call CRM\\nHavola: ${link}\\nLogin: ${login}\\nParol: ${password}`;
    setTimeout(() => { const box = document.getElementById('op-created'); if (box) box.innerHTML = `<div class="mt-3 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold"><div class="font-black text-emerald-800">✅ ${esc(name)} qo‘shildi</div><div class="mt-1">Login: <b>${esc(login)}</b> · Parol: <b>${esc(password)}</b></div><button class="cc-chip mt-2" onclick="navigator.clipboard.writeText(\`${text}\`);showToast('Nusxalandi — operatorga yuboring','📋')">📋 Ma’lumotni nusxalash</button></div>`; }, 100);
  },
  async opPass(id) {
    const p = prompt('Yangi parol (kamida 6 belgi):', C.genPass());
    if (!p) return;
    const r = await opsCall({ action: 'password', id, password: p });
    r.ok ? alert(`✅ Parol yangilandi: ${p}`) : showToast(r.error, '⚠️');
  },
  async opRename(id, old) {
    const n = prompt('Yangi ism:', old);
    if (!n || n === old) return;
    const r = await opsCall({ action: 'rename', id, name: n });
    if (!r.ok) return showToast(r.error, '⚠️');
    C.opsList = null; loadOps();
  },
  async opRemove(id, name) {
    if (!confirm(`${name} — operatorni o‘chirasizmi? U endi tizimga kira olmaydi (statistikasi saqlanadi).`)) return;
    const r = await opsCall({ action: 'remove', id });
    if (!r.ok) return showToast(r.error, '⚠️');
    C.opsList = null; loadOps(); showToast('O‘chirildi', '🗑');
  }
});

// =========================================================
// 🎙 QO'NG'IROQNI YOZIB OLISH (mikrofon orqali) → call-recordings bucket
// =========================================================
const REC = { state: 'idle', sid: null, path: null, sec: 0, t0: 0, mr: null, chunks: [], stream: null, an: null, raf: 0 };
function recSync() { const m = document.getElementById('cc-mrec'); if (m) m.innerHTML = recHtml(Number(m.dataset.sid)); }
function recHtml(sid) {
  const on = REC.state === 'rec' && REC.sid === sid, up = REC.state === 'up' && REC.sid === sid, done = REC.path && REC.sid === sid;
  const auto = LS.get('callAutoRec', true);
  if (on) return `<div class="flex items-center gap-2"><span class="cc-recdot"></span><canvas id="cc-wave" width="90" height="26"></canvas><span class="cc-rectime font-black text-red-600 text-sm" data-t0="${REC.t0}">0:00</span><button class="cc-chip !bg-red-600 !text-white" onclick="callCrm.recStop()">⏹ To‘xtatish</button></div>`;
  if (up) return `<span class="cc-chip">⏳ Yozuv saqlanmoqda…</span>`;
  return `<div class="flex items-center gap-2">${done ? `<span class="cc-badge" style="background:#dcfce7;color:#166534">🎙 ${fmtSec(REC.sec)} yozildi — natijaga biriktiriladi</span>` : ''}<button class="cc-chip" onclick="callCrm.recStart(${sid})">🎙 Yozib olish</button>
    <label class="cc-chip cursor-pointer" title="📞 bosilganda avtomatik yozadi"><input type="checkbox" ${auto ? 'checked' : ''} onchange="callCrm.autoRec(this.checked)"> avto</label></div>`;
}
const fmtSec = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
async function startRec(sid) {
  if (REC.state === 'rec') return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return showToast('Bu brauzer ovoz yozishni qo‘llamaydi', '⚠️');
  try { REC.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
  catch { return showToast('Mikrofonga ruxsat bering (brauzer manzil satrida 🎙)', '🎙'); }
  const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(m => MediaRecorder.isTypeSupported(m)) || '';
  REC.mr = new MediaRecorder(REC.stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
  REC.chunks = []; REC.mr.ondataavailable = e => e.data.size && REC.chunks.push(e.data);
  REC.mr.start(1000); REC.state = 'rec'; REC.sid = sid; REC.path = null; REC.t0 = now(); setTimeout(recSync, 0);
  try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const src = ac.createMediaStreamSource(REC.stream); REC.an = ac.createAnalyser(); REC.an.fftSize = 64; src.connect(REC.an); REC.ac = ac; } catch {}
  sound('tick'); render(true); drawWave();
}
function drawWave() {
  cancelAnimationFrame(REC.raf);
  const loop = () => {
    const cv = document.getElementById('cc-wave'), tm = document.querySelector('.cc-rectime');
    if (tm) tm.textContent = fmtSec((now() - REC.t0) / 1000);
    if (cv && REC.an) { const ctx = cv.getContext('2d'), d = new Uint8Array(REC.an.frequencyBinCount); REC.an.getByteFrequencyData(d); ctx.clearRect(0, 0, cv.width, cv.height); const n = 14, w = cv.width / n; for (let i = 0; i < n; i++) { const v = (d[i + 1] || 0) / 255, h = Math.max(3, v * cv.height); ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.roundRect(i * w + 1, (cv.height - h) / 2, w - 3, h, 2); ctx.fill(); } }
    if (REC.state === 'rec') REC.raf = requestAnimationFrame(loop);
  };
  loop();
}
function stopRec() {
  return new Promise(resolve => {
    if (REC.state !== 'rec' || !REC.mr) return resolve(null);
    REC.mr.onstop = async () => {
      REC.stream?.getTracks().forEach(t => t.stop()); try { REC.ac?.close(); } catch {}
      REC.sec = Math.round((now() - REC.t0) / 1000); REC.state = 'up'; render(true); recSync();
      const blob = new Blob(REC.chunks, { type: REC.mr.mimeType || 'audio/webm' });
      const ext = /ogg/.test(blob.type) ? 'ogg' : /mp4/.test(blob.type) ? 'm4a' : 'webm';
      const path = `${dayKey()}/${String(me() || 'op').replace(/[^\w-]+/g, '_')}-${REC.sid}-${now()}.${ext}`;
      let ok = false;
      if (crm().sb?.storage && REC.sec >= 2) { const { error } = await crm().sb.storage.from('call-recordings').upload(path, blob, { contentType: blob.type.split(';')[0] }); ok = !error; if (error) showToast('Yozuv saqlanmadi: ' + error.message, '⚠️'); }
      REC.path = ok ? path : null; REC.state = 'idle'; render(true); recSync(); resolve(REC.path);
    };
    REC.mr.stop();
  });
}
function audioOf(s, l) {
  // Yozuvni audio fayl nomi bo'yicha topamiz (lokal vaqt va server vaqti farq qiladi)
  const log = l.id ? l : allLogs().find(x => x.id && ((l.audio && x.audio === l.audio) || (x.sid === s.id && x.t === l.t && x.by === l.by)));
  const path = l.audio || log?.audio;
  if (!path) return '';
  const id = log?.id, ai = log?.ai;
  return `<div class="mt-1.5 flex flex-wrap items-center gap-1.5"><button class="cc-chip !py-1" onclick="callCrm.play('${esc(path)}', this)">▶️ Tinglash ${l.sec || log?.sec ? fmtSec(l.sec || log.sec) : ''}</button>
    ${id ? (ai ? `<button class="cc-chip !py-1" style="background:${scoreCol(ai.score)}22;color:${scoreCol(ai.score)}" onclick="callCrm.showAi(${id})">🤖 ${ai.score}/100</button>` : `<button class="cc-chip !py-1" onclick="callCrm.analyze(${id}, this)">🤖 AI tahlil</button>`) : ''}</div>`;
}
const scoreCol = v => v >= 80 ? '#059669' : v >= 60 ? '#d97706' : '#dc2626';

// =========================================================
// 🤖 AI TAHLIL va AI MURABBIY
// =========================================================
async function analyze(id, btn, force = false) {
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="cc-spin">🤖</span> Tahlil qilinmoqda…'; }
  const lg = (C.logs || []).find(x => x.id === id), st = lg && (state.students || []).find(x => x.id === lg.sid);
  const { data, error } = await crm().sb.functions.invoke('call-ai', { body: { logId: id, force, script: scriptForAi(priceFor(st)) } });
  const r = error ? { ok: false, error: error.message } : data;
  if (!r?.ok) { showToast(r?.error || 'AI xatosi', '⚠️'); if (btn) { btn.disabled = false; btn.textContent = '🤖 AI tahlil'; } return; }
  const l = C.logs.find(x => x.id === id); if (l) { l.ai = r.ai; if (r.qc) l.qc = r.qc; }
  showAi(id); render(true);
}
function showAi(id) {
  const l = (C.logs || []).find(x => x.id === id); const a = l?.ai;
  if (!a) return;
  const c = scoreCol(a.score);
  modal(`<div class="flex items-center gap-4"><div class="cc-ring" style="--p:${a.score};background:conic-gradient(${c} calc(var(--p)*1%),#f1f5f9 0)"><div style="background:#fff"><div class="text-2xl font-black" style="color:${c}">${a.score}</div><div class="text-[9px] font-black text-slate-400">/ 100</div></div></div>
    <div class="flex-1"><div class="text-lg font-black">🤖 AI tahlil</div><div class="text-xs font-bold text-slate-500">${esc(l.by)} · ${fmtWhen(tms(l.t))} · ${esc(a.result || '')}</div><div class="text-sm font-semibold text-slate-700 mt-1">${esc(a.summary || '')}</div></div></div>
    ${a.good?.length ? `<div class="mt-4"><div class="font-black text-sm text-emerald-700">✅ Yaxshi tomonlar</div>${a.good.map(g => `<div class="text-xs font-semibold mt-1">• ${esc(g)}</div>`).join('')}</div>` : ''}
    ${a.mistakes?.length ? `<div class="mt-4"><div class="font-black text-sm text-rose-700">⚠️ Xatolar va to‘g‘ri variant</div>${a.mistakes.map(m => `<div class="mt-2 rounded-xl border border-rose-100 bg-rose-50/60 p-2.5"><div class="text-xs font-black text-rose-800">${esc(m.what)}</div><div class="text-xs font-semibold text-emerald-800 mt-1">💡 “${esc(m.better)}”</div></div>`).join('')}</div>` : ''}
    ${a.objections?.length ? `<div class="mt-4"><div class="font-black text-sm text-indigo-700">🛡 E’tirozlar</div>${a.objections.map(o => `<div class="mt-2 text-xs"><div class="font-black">Mijoz: “${esc(o.said)}”</div><div class="font-semibold text-indigo-800">Javob: “${esc(o.answer)}”</div></div>`).join('')}</div>` : ''}
    ${a.tip ? `<div class="mt-4 rounded-2xl p-3 text-sm font-black text-white" style="background:linear-gradient(135deg,#F2642A,#db2777)">🎯 ${esc(a.tip)}</div>` : ''}
    ${a.transcript ? `<details class="mt-4"><summary class="text-xs font-black text-slate-500 cursor-pointer">📄 Suhbat matni</summary><div class="mt-2 text-xs whitespace-pre-wrap font-semibold text-slate-700 bg-slate-50 rounded-xl p-3 max-h-64 overflow-y-auto">${esc(a.transcript)}</div></details>` : ''}
    <div class="mt-4 flex justify-between"><button class="cc-chip" onclick="callCrm.analyze(${id}, this, true)">🔄 Qayta tahlil</button><button class="cc-btn bg-slate-900 text-white" onclick="callCrm.closeM()">Yopish</button></div>`);
}
function coachHtml() {
  const rows = new Map();
  scopedLogs().filter(l => l.ai && tms(l.t) >= now() - 14 * 86400000).forEach(l => {
    const r = rows.get(l.by) || { name: l.by, n: 0, sum: 0, tags: new Map(), tips: [] };
    r.n++; r.sum += l.ai.score; (l.ai.tags || []).forEach(t => r.tags.set(t, (r.tags.get(t) || 0) + 1)); if (l.ai.tip) r.tips.push(l.ai.tip);
    rows.set(l.by, r);
  });
  const list = [...rows.values()].sort((a, b) => b.sum / b.n - a.sum / a.n);
  const pending = (C.logs || []).filter(l => l.audio && !l.ai && (isAdmin() || l.by === me())).length;
  return `<div class="cc-card p-5"><div class="flex items-center justify-between gap-2"><div class="font-black">🤖 AI murabbiy <span class="text-xs text-slate-400">(14 kun, tahlil qilingan yozuvlar)</span></div>
    ${pending ? `<button class="cc-chip" onclick="callCrm.analyzeAll(this)">🤖 ${pending} ta yozuvni tahlil qilish</button>` : ''}</div>
    ${list.length ? list.map(r => { const avg = Math.round(r.sum / r.n), top = [...r.tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3); return `<div class="mt-3 rounded-2xl border border-slate-100 p-3 ${r.name === me() ? 'bg-orange-50/50' : ''}">
      <div class="flex items-center gap-3"><div class="font-black flex-1">${esc(r.name)}</div><span class="text-[11px] font-bold text-slate-400">${r.n} ta suhbat</span><span class="cc-badge" style="background:${scoreCol(avg)}1f;color:${scoreCol(avg)}">⭐ ${avg}/100</span></div>
      <div class="h-2 rounded-full bg-slate-100 mt-2 overflow-hidden"><div style="width:${avg}%;height:100%;background:${scoreCol(avg)};border-radius:99px;transition:width 1s"></div></div>
      ${top.length ? `<div class="mt-2 flex flex-wrap gap-1">${top.map(([t, c]) => `<span class="cc-badge" style="background:#fee2e2;color:#991b1b">⚠️ ${esc(t)} ×${c}</span>`).join('')}</div>` : '<div class="text-[11px] font-bold text-emerald-700 mt-2">Takrorlanuvchi xato yo‘q 👏</div>'}
      ${r.tips[0] ? `<div class="text-[11px] font-semibold text-slate-600 mt-2">🎯 ${esc(r.tips[r.tips.length - 1])}</div>` : ''}</div>`; }).join('') : `<div class="text-xs text-slate-400 font-bold mt-2">Hali tahlil yo‘q. Qo‘ng‘iroqni 🎙 yozib oling va tarixda “🤖 AI tahlil”ni bosing.</div>`}
  </div>`;
}

// =========================================================
// 📦 BUYURTMA: filial → fan → ustoz → guruh → sinov sanasi (Edutizim guruhlaridan)
// =========================================================
const DAY_UZ = ['', 'Yak', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Shan']; // Edutizim: 1 = yakshanba
async function loadGroups() {
  if (C.groups || C.groupsLoading || !crm().sb) return C.groups;
  C.groupsLoading = true;
  const { data } = await crm().sb.from('crm_edu_groups').select('id,name,data');
  C.groupsLoading = false;
  C.groups = (data || []).filter(g => (g.data?.state || 'active') === 'active').map(g => {
    const d = g.data || {}, t = d.teacher || {};
    return { id: String(g.id), name: g.name || d.name || '', branchId: String(d._branch?.id || d.branch?._id || ''), branch: String(d._branch?.name || d.branch?.name || '').replace(/\s*filiali?\s*$/i, ''),
      course: d.course?.name || 'Boshqa', courseId: String(d.course?._id || d.courseId || ''), level: d.subCourse?.name || '', teacher: [t.firstName, t.lastName].filter(Boolean).join(' ') || '—',
      days: d.courseDay?.days || [], dayTitle: d.courseDay?.title || '', start: d.courseShift?.startHour || '', end: d.courseShift?.endHour || '',
      room: d.room?.name || '', seats: Number(d.room?.seats) || 0, students: Number(d.students) || 0, type: d.type || '' };
  });
  return C.groups;
}
function nextLessons(g, n = 4) {
  const out = []; const [hh, mm] = String(g.start || '09:00').split(':').map(Number);
  for (let i = 0; i < 21 && out.length < n; i++) {
    const d = new Date(); d.setDate(d.getDate() + i); d.setHours(hh || 9, mm || 0, 0, 0);
    if (g.days.includes(d.getDay() + 1) && d.getTime() > now()) out.push(d.getTime());
  }
  return out;
}
const daysTxt = g => g.days.length ? g.days.map(x => DAY_UZ[x]).join(', ') : g.dayTitle;
async function orderModal(id, fromTrial = false) {
  const s = (state.students || []).find(x => x.id === id);
  if (!s) return;
  C.ord = { id, fromTrial, br: '', course: '', teacher: '', gid: '', at: '' };
  modal(`<div class="text-center py-8 text-sm font-black text-slate-500"><span class="cc-spin">📦</span> Edutizim guruhlari yuklanmoqda…</div>`);
  await loadGroups();
  drawOrder();
}
function drawOrder() {
  const o = C.ord, s = (state.students || []).find(x => x.id === o.id), G = C.groups || [];
  const brs = [...new Set(G.map(g => g.branch))].filter(Boolean);
  if (!o.br && brs.length === 1) o.br = brs[0];
  const g1 = G.filter(g => !o.br || g.branch === o.br);
  const courses = [...new Set(g1.map(g => g.course))].sort();
  const g2 = g1.filter(g => !o.course || g.course === o.course);
  const teachers = [...new Set(g2.map(g => g.teacher))].sort();
  const g3 = g2.filter(g => !o.teacher || g.teacher === o.teacher).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const sel = G.find(g => g.id === o.gid);
  const chip = (on, label, js) => `<button class="cc-chip ${on ? 'on' : ''}" onclick="${js}">${label}</button>`;
  const step = (n, t, done, body) => `<div class="mt-4"><div class="flex items-center gap-2 text-xs font-black text-slate-500"><span class="w-5 h-5 rounded-full grid place-items-center text-[10px] text-white" style="background:${done ? '#10b981' : '#cbd5e1'}">${done ? '✓' : n}</span>${t}</div><div class="mt-2 flex flex-wrap gap-1.5">${body}</div></div>`;
  const el = document.querySelector('#cc-m2 .cc-card');
  if (!el) return;
  el.classList.add('sm:max-w-2xl'); el.style.maxWidth = '680px';
  el.innerHTML = `<div class="flex items-start justify-between gap-2"><div><div class="text-lg font-black">📦 Buyurtma · ${esc((window.crmPrettyName ? crmPrettyName(s) : s.fullName))}</div><div class="text-xs font-bold text-slate-500">${esc(s.className || '')} · 📞 ${esc(phoneOf(s))} · ma’lumotlar Edutizimdan</div></div><button class="text-2xl text-slate-400" onclick="callCrm.closeM()">✕</button></div>
    ${!G.length ? '<div class="mt-4 text-sm font-bold text-rose-600">Edutizim guruhlari topilmadi (sinxronni tekshiring)</div>' : ''}
    ${brs.length > 1 ? step(1, 'Filial', !!o.br, brs.map(b => chip(o.br === b, `🏢 ${esc(b)}`, `callCrm.ordSet('br','${esc(b)}')`)).join('')) : ''}
    ${step(2, 'Fan / kurs', !!o.course, courses.map(c => chip(o.course === c, `📚 ${esc(c)}`, `callCrm.ordSet('course','${esc(c)}')`)).join(''))}
    ${o.course ? step(3, 'Ustoz', !!o.teacher, teachers.map(t => { const n = g2.filter(g => g.teacher === t).length; return chip(o.teacher === t, `👩‍🏫 ${esc(t)} <span class="opacity-60">· ${n} guruh</span>`, `callCrm.ordSet('teacher','${esc(t)}')`); }).join('')) : ''}
    ${o.teacher ? `<div class="mt-4"><div class="flex items-center gap-2 text-xs font-black text-slate-500"><span class="w-5 h-5 rounded-full grid place-items-center text-[10px] text-white" style="background:${sel ? '#10b981' : '#cbd5e1'}">${sel ? '✓' : 4}</span>Guruh</div>
      <div class="mt-2 grid sm:grid-cols-2 gap-2">${g3.map(g => { const free = g.seats ? g.seats - g.students : null, full = free !== null && free <= 0, pct = g.seats ? Math.min(100, g.students / g.seats * 100) : 0; return `<button onclick="callCrm.ordSet('gid','${g.id}')" class="text-left rounded-2xl border-2 p-3 transition ${o.gid === g.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-indigo-300'}">
        <div class="text-xs font-black truncate">${esc(g.name)}</div><div class="text-[11px] font-bold text-slate-500 mt-0.5">🗓 ${esc(daysTxt(g))} · ⏰ ${esc(g.start)}–${esc(g.end)}</div>
        <div class="text-[11px] font-bold text-slate-500">${g.level ? `🎓 ${esc(g.level)} · ` : ''}🚪 ${esc(g.room || '—')}</div>
        <div class="mt-1.5 h-1.5 rounded-full bg-slate-100 overflow-hidden"><div style="width:${pct}%;height:100%;background:${full ? '#ef4444' : pct > 75 ? '#f59e0b' : '#10b981'}"></div></div>
        <div class="text-[10px] font-black mt-1 ${full ? 'text-red-600' : 'text-emerald-700'}">${g.seats ? (full ? '🔴 To‘la' : `🟢 ${free} ta bo‘sh joy`) + ` · ${g.students}/${g.seats}` : `${g.students} o‘quvchi`}</div></button>`; }).join('')}</div></div>` : ''}
    ${sel ? step(5, 'Sinov darsi', !!o.at, nextLessons(sel).map(t => chip(o.at == t, `📅 ${new Date(t).toLocaleDateString('uz-UZ', { weekday: 'short', day: '2-digit', month: '2-digit' })} ${sel.start}`, `callCrm.ordSet('at',${t})`)).join('') || '<span class="text-xs text-slate-400 font-bold">Dars kunlari aniqlanmadi</span>') : ''}
    ${sel ? `<textarea id="ord-note" rows="2" class="cc-in w-full mt-3" placeholder="Izoh (masalan: onasi olib keladi)"></textarea>
` : ''}
    <div class="mt-4 flex flex-wrap justify-between gap-2">${o.fromTrial ? `<button class="cc-chip" onclick="callCrm.ordSkip()">Guruhsiz, faqat sana</button>` : '<span></span>'}
      <button class="cc-btn text-white ${sel && o.at ? '' : 'opacity-40'}" style="background:linear-gradient(135deg,#2563eb,#7c3aed)" ${sel && o.at ? '' : 'disabled'} onclick="callCrm.ordSave()">✅ Buyurtma berish ${o.fromTrial ? '+30 XP' : ''}</button></div>`;
}
// ➡️ Edutizimga sinov darsiga yozish (lid + guruhga biriktirish) — buyurtma saqlanganda avtomatik
const EDU_MAIN = { phone: '', name: 'Asosiy akkaunt' };
async function loadEduAccounts() {
  if (C.eduAccs || C.eduAccsLoading || !crm().sb) return C.eduAccs;
  C.eduAccsLoading = true;
  const { data } = await (window.crmInvoke ? crmInvoke('edutizim-sync', { action: 'eduAccounts' }) : crm().sb.functions.invoke('edutizim-sync', { body: { action: 'eduAccounts' } })).catch(() => ({}));
  C.eduAccsLoading = false;
  C.eduAccs = (data?.accounts || []).filter(a => a.ok);
  if (C.eduAsk && document.getElementById('cc-m2')) eduAskDraw();
  return C.eduAccs;
}
const accsFor = br => (C.eduAccs || []).filter(a => !br || !(a.branches || []).length || a.branches.some(b => String(b.id) === String(br)));
const eduBy = br => { const ph = LS.get('ccEduBy', ''); return accsFor(br).find(a => a.phone === ph) || EDU_MAIN; };
function eduByHtml(br) {
  const cur = eduBy(br), list = [EDU_MAIN, ...accsFor(br)];
  return `<div class="mt-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3 text-xs font-bold">
    <div class="flex flex-wrap items-center gap-1.5"><span class="text-slate-600">👤 Kim tomondan kiritilsin:</span>${list.map(a => `<button type="button" onclick="callCrm.setEduBy('${esc(a.phone)}')" class="cc-chip !py-1" ${a.phone === cur.phone ? 'style="background:#059669;color:#fff"' : ''}>${a.phone === cur.phone ? '✓ ' : ''}${esc(a.name)}</button>`).join('')}${C.eduAccs ? '' : '<span class="text-slate-400">yuklanmoqda…</span>'}</div></div>`;
}
// 🎓 O'qishga yozildi -> "Edutizimga yuborilsinmi?" (faqat lid/buyurtma ochiladi)
function eduAsk(ord, trial = false) {
  C.eduAsk = ord; C.eduAskTrial = trial;
  if (!C.eduAccs) loadEduAccounts();
  modal('<div id="cc-eduask"></div>');
  eduAskDraw();
}
function eduAskDraw() {
  const ord = C.eduAsk, box = document.getElementById('cc-eduask');
  if (!ord || !box) return;
  const s = (state.students || []).find(x => x.id === ord.student_id) || { fullName: ord.student_name, schoolId: ord.school_id };
  const name = window.crmPrettyName && s.id ? crmPrettyName(s) : ord.student_name;
  box.innerHTML = `<div class="flex items-start justify-between gap-2"><div class="text-lg font-black">➡️ Edutizimga yuborilsinmi?</div><button class="text-2xl text-slate-400" onclick="callCrm.closeM()">✕</button></div>
    <div class="mt-2 rounded-2xl bg-slate-50 p-3 text-xs font-bold space-y-1">
      <div class="text-sm font-black">🎓 ${esc(name)}</div>
      <div class="text-slate-600">📞 ${esc(ord.phone || '—')} · ${esc(ord.class_name || '')}</div>
      <div class="text-slate-600">📚 ${esc(ord.course || '')} · 👩‍🏫 ${esc(ord.teacher || '')} · 👥 ${esc(ord.group_name || '')}</div>
      ${C.eduAskTrial && ord.trial_at ? `<div class="text-slate-600">📅 Birinchi dars: ${esc(new Date(ord.trial_at).toLocaleString('uz-UZ', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</div>` : ''}
      <div class="text-slate-500 font-semibold">${C.eduAskTrial ? 'Edutizimda shu nom bilan lid ochiladi va shu guruhga birinchi (sinov) darsga biriktiriladi.' : 'Edutizimda shu nom bilan yangi lid (buyurtma) ochiladi. Guruhga qo‘shishni Edutizimda xodim o‘zi qiladi.'}</div></div>
    ${eduByHtml(ord.branch_id)}${C.eduAccs ? '' : '<div class="text-[11px] text-slate-400 mt-1">Akkauntlar yuklanmoqda…</div>'}
    <div class="mt-4 flex justify-end gap-2"><button class="cc-chip" onclick="callCrm.closeM()">Keyinroq</button>
      <button class="cc-btn text-white" style="background:linear-gradient(135deg,#059669,#0d9488)" onclick="callCrm.eduAskYes()">✅ Ha, yuborish</button></div>`;
}
async function eduTrial(ord, s, force = false, auto = false, withGroup = false) {
  s = s || (state.students || []).find(x => x.id === ord.student_id) || { fullName: ord.student_name, schoolId: ord.school_id };
  const parts = window.crmEduNameParts ? crmEduNameParts(s) : { firstName: s.fullName, lastName: '' };
  const g = (C.groups || []).find(x => x.id === String(ord.group_id));
  const label = `${parts.firstName} ${parts.lastName}`.trim();
  const by = eduBy(ord.branch_id);
  showToast('Edutizimga yuborilmoqda…', '⏳');
  const inv = (fn, body) => window.crmInvoke ? crmInvoke(fn, body) : crm().sb.functions.invoke(fn, { body });
  const { data: r, error } = await inv('edutizim-sync', {
    action: 'pushTrial', noGroup: !withGroup, asPhone: by.phone || undefined, byName: by.name, branchId: ord.branch_id, groupId: ord.group_id, courseId: ord.course_id || g?.courseId || undefined, trialAt: ord.trial_at, orderId: ord.id, force,
    student: { crmId: s.id || ord.student_id, schoolId: s.schoolId || ord.school_id, phone: ord.phone || phoneOf(s), firstName: parts.firstName, lastName: parts.lastName }
  });
  const res = r || {};
  if (error || !res.ok) {
    if (res.skipped) return showToast(res.message, 'ℹ️');
    showToast('Edutizim: ' + (res.error || res.message || error?.message || 'xato'), '⚠️');
  } else if (res.skipped) {
    if (confirm(`${res.message}.\nQayta yuborilsinmi?`)) return eduTrial(ord, s, true);
  } else toastBig('➡️ Edutizimga yuborildi!', `${label} · ${withGroup ? 'birinchi darsga yozildi' : 'lid ochildi'} · 👤 ${by.name}`);
  C.ordersLoading = false; loadOrders();
}

async function loadOrders() {
  if (C.ordersLoading || !crm().sb) return;
  C.ordersLoading = true;
  const { data } = await crm().sb.from('crm_call_orders').select('*').gte('created_at', new Date(now() - 60 * 86400000).toISOString()).order('trial_at', { ascending: true }).limit(2000);
  C.orders = data || []; C.ordersLoading = false;
  if (!C.ordLive) C.ordLive = crm().sb.channel('call-orders').on('postgres_changes', { event: '*', schema: 'public', table: 'crm_call_orders' }, () => { C.ordersLoading = false; loadOrders(); }).subscribe();
  if (currentTab === 'calls' && (['orders', 'trials'].includes(C.view) || (ggCfg() && !C.ggDrawn))) { C.ggDrawn = true; render(false); }
}
const ORD_ST = { new: ['🆕 Yangi', '#e0e7ff', '#3730a3'], came: ['✅ Keldi', '#d1fae5', '#065f46'], no_show: ['🙈 Kelmadi', '#fee2e2', '#991b1b'], enrolled: ['🎓 O‘qishga yozildi', '#fef3c7', '#92400e'], cancelled: ['✕ Bekor', '#f1f5f9', '#64748b'] };
function ordersHtml() {
  if (!C.orders) { loadOrders(); return '<div class="cc-card p-8 text-center text-sm font-black text-slate-400"><span class="cc-spin">📦</span> Yuklanmoqda…</div>'; }
  const f = C.ordF || (C.ordF = { when: 'up', st: 'ALL', teacher: 'ALL' });
  const d0 = startOfDay(), d1 = endOfDay();
  let arr = scopedOrders();
  if (f.when === 'today') arr = arr.filter(o => o.trial_at && tms(o.trial_at) >= d0 && tms(o.trial_at) <= d1);
  if (f.when === 'tom') arr = arr.filter(o => o.trial_at && tms(o.trial_at) > d1 && tms(o.trial_at) <= d1 + 86400000);
  if (f.when === 'up') arr = arr.filter(o => !o.trial_at || tms(o.trial_at) >= d0);
  if (f.when === 'past') arr = arr.filter(o => o.trial_at && tms(o.trial_at) < d0).reverse();
  if (f.st !== 'ALL') arr = arr.filter(o => o.status === f.st);
  if (f.teacher !== 'ALL') arr = arr.filter(o => o.teacher === f.teacher);
  const teachers = [...new Set(C.orders.map(o => o.teacher).filter(Boolean))].sort();
  const all = scopedOrders(), cnt = st => all.filter(o => o.status === st).length;
  const conv = all.length ? Math.round((cnt('came') + cnt('enrolled')) / all.length * 100) : 0;
  const byT = new Map(); all.filter(o => o.trial_at && tms(o.trial_at) >= d0).forEach(o => byT.set(o.teacher, (byT.get(o.teacher) || 0) + 1));
  const chip = (k, l) => `<button class="cc-chip ${f.when === k ? 'on' : ''}" onclick="callCrm.ordF.when='${k}';callCrm.render()">${l}</button>`;
  return `
  <div class="grid sm:grid-cols-4 gap-3">${[['📦', all.length, 'jami buyurtma', '#4f46e5'], ['📅', all.filter(o => o.trial_at && tms(o.trial_at) >= d0 && tms(o.trial_at) <= d1).length, 'bugun sinov', '#F2642A'], ['✅', cnt('came') + cnt('enrolled'), 'keldi', '#059669'], ['📈', conv + '%', 'kelish foizi', '#db2777']].map(([i, v, l, c]) => `<div class="cc-card p-4"><div class="text-2xl font-black" style="color:${c}">${i} ${v}</div><div class="text-[11px] font-black text-slate-500 uppercase">${l}</div></div>`).join('')}</div>
  <div class="cc-card p-4 sm:p-5 space-y-3">
    <div class="flex flex-wrap gap-2 items-center">${chip('up', 'Kelgusi')}${chip('today', 'Bugun')}${chip('tom', 'Ertaga')}${chip('past', 'O‘tgan')}${chip('all', 'Hammasi')}
      <select class="cc-in" onchange="callCrm.ordF.st=this.value;callCrm.render()"><option value="ALL">Barcha holat</option>${Object.entries(ORD_ST).map(([k, [l]]) => `<option value="${k}" ${f.st === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select class="cc-in" onchange="callCrm.ordF.teacher=this.value;callCrm.render()"><option value="ALL">Barcha ustozlar</option>${teachers.map(t => `<option ${f.teacher === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <button class="cc-btn bg-emerald-600 text-white ml-auto" onclick="callCrm.ordExcel()">📊 Excel</button></div>
    ${byT.size ? `<div class="flex flex-wrap gap-1.5">${[...byT.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => `<span class="cc-badge" style="background:#eef2ff;color:#3730a3">👩‍🏫 ${esc(t)}: ${n} ta sinov</span>`).join('')}</div>` : ''}
    <div class="overflow-x-auto -mx-4 sm:mx-0"><table class="w-full text-xs min-w-[900px]"><thead><tr class="text-slate-400 uppercase text-[10px] border-b border-slate-200 text-left"><th class="py-2 px-2">Sinov</th><th class="px-2">O‘quvchi</th><th class="px-2">Fan / ustoz</th><th class="px-2">Guruh</th><th class="px-2">Operator</th><th class="px-2">Holat</th></tr></thead><tbody>
      ${arr.map(o => { const [l, bg, fg] = ORD_ST[o.status] || ORD_ST.new; return `<tr class="cc-row border-b border-slate-100">
        <td class="py-2 px-2 font-black whitespace-nowrap">${o.trial_at ? fmtWhen(tms(o.trial_at)) : '—'}</td>
        <td class="px-2"><div class="font-black">${esc(o.student_name)}</div><a class="text-emerald-700 font-bold" href="${telHref(o.phone)}">📞 ${esc(o.phone || '')}</a> <span class="text-slate-400">${esc(o.class_name || '')}</span></td>
        <td class="px-2"><div class="font-bold">${esc(o.course || '')}${o.level ? ` · ${esc(o.level)}` : ''}</div><div class="text-slate-500">👩‍🏫 ${esc(o.teacher || '')}</div></td>
        <td class="px-2"><div class="font-bold">${esc(o.group_name || '—')}</div><div class="text-slate-500">${esc(o.days || '')} ${esc(o.time || '')} · ${esc(o.branch || '')} ${o.room ? '· 🚪 ' + esc(o.room) : ''}</div>${o.note ? `<div class="text-slate-500">“${esc(o.note)}”</div>` : ''}</td>
        <td class="px-2 font-bold">${esc(o.op || '')}<div class="mt-1">${o.edu_order_id && !o.edu_error ? `<span class="cc-chip !py-0.5 !text-[10px]" style="background:#d1fae5;color:#065f46" title="${esc(o.edu_by || '')}">✅ Edutizimda${o.edu_by ? ' · ' + esc(o.edu_by) : ''}</span>` : ['cancelled', 'no_show'].includes(o.status) ? '' : `<button class="cc-chip !py-0.5 !text-[10px]" ${o.edu_error ? `title="${esc(o.edu_error)}" style="background:#fee2e2;color:#991b1b"` : ''} onclick="callCrm.eduTrial(${o.id})">${o.edu_error ? '🔁 Qayta (xato)' : '➡️ Edutizimga'}</button>`}</div></td>
        <td class="px-2"><select class="cc-in !py-1 !px-2 !text-xs" style="background:${bg};color:${fg}" onchange="callCrm.ordStatus(${o.id},this.value)">${Object.entries(ORD_ST).map(([k, [lb]]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${lb}</option>`).join('')}</select></td></tr>`; }).join('') || '<tr><td colspan="6" class="py-10 text-center text-slate-400 font-bold">Buyurtma yo‘q</td></tr>'}
    </tbody></table></div>
  </div>`;
}

Object.assign(C, {
  musicStop() { musicStop(); document.getElementById('cc-music')?.remove(); },
  musicPlay: () => musicPlay(),
  brStart: () => brStart(), brEnd: () => brEnd(false), brShow: () => brShow(),
  partyTest: n => trialParty(n || 10),
  recStart: id => startRec(id),
  recStop: () => stopRec(),
  autoRec(v) { LS.set('callAutoRec', !!v); showToast(v ? '📞 bosilganda avtomatik yoziladi' : 'Avto-yozish o‘chirildi', '🎙'); },
  async play(path, btn) {
    const { data, error } = await crm().sb.storage.from('call-recordings').createSignedUrl(path, 3600);
    if (error) return showToast(error.message, '⚠️');
    const a = document.createElement('audio'); a.src = data.signedUrl; a.controls = true; a.autoplay = true; a.className = 'w-full mt-1 h-9';
    btn.replaceWith(a);
  },
  analyze: (id, btn, force) => analyze(id, btn, force),
  showAi,
  async analyzeAll(btn) {
    const list = (C.logs || []).filter(l => l.audio && !l.ai && (isAdmin() || l.by === me())).slice(-20);
    for (let i = 0; i < list.length; i++) { btn.textContent = `🤖 ${i + 1}/${list.length}…`; const { data } = await crm().sb.functions.invoke('call-ai', { body: { logId: list[i].id } }); if (data?.ok) list[i].ai = data.ai; }
    render(true); toastBig('🤖 Tahlil tugadi', `${list.length} ta suhbat`);
  },
  order: (id, fromTrial) => orderModal(id, fromTrial),
  scrToggle() { try { localStorage.setItem('callScrOpen', localStorage.getItem('callScrOpen') === '0' ? '1' : '0'); } catch {} render(true); },
  scrSaid(k) { const a = new Set(C.scr || []); a.has(k) ? a.delete(k) : a.add(k); C.scr = [...a]; const n = document.getElementById('cc-note'); if (n) C.note = n.value; render(true); },
  scrEdit() { if (isAdmin()) scrEditDraw(); },
  scrSave() {
    const g = id => document.getElementById(id)?.value ?? '', num = id => Math.max(0, Math.round(Number(String(g(id)).replace(/\D/g, '')) || 0));
    const S = scr();
    state.callScript = { price: num('se-price') || S.price, price7: num('se-price7') || S.price7, grade7: num('se-grade7') || S.grade7, disc: num('se-disc'), months: num('se-months') || 1, steps: S.steps.map(st => ({ k: st.k, text: g('se-' + st.k).trim() || st.text })),
      perks: g('se-perks').split('\n').map(x => x.trim()).filter(Boolean), objections: g('se-obj').split('\n').map(x => x.split('|').map(y => y.trim())).filter(x => x[0] && x[1]).map(x => [x[0], x.slice(1).join(' | ')]) };
    saveState(); closeM(); showToast('📜 Skript saqlandi', '✅'); render(true);
  },
  scrReset() { if (!confirm('Skript standart matnga qaytarilsinmi?')) return; delete state.callScript; saveState(); closeM(); showToast('↩️ Standart skript', '✅'); render(true); },
  qcSet(i, v) { if (C.qc) { C.qc.ans[i] = v; qcDraw(); } },
  qoIn(i, v) { if (C.qc) { C.qc.ans[i] = v; qoStatus(); } },
  qoPaste() { showToast('Nusxa qo‘yib bo‘lmaydi — o‘zingiz yozing', '✍️'); },
  async qcSave() {
    const Q = C.qc; if (!Q || qoStatus() < Q.qs.length) return;
    const open = Q.qs.map(([k, q], i) => ({ k, q, a: String(Q.ans[i]).trim() }));
    const qc = { talk: true, by: 'op', open, score: null, total: 0, at: new Date().toISOString() };
    Q.entry.qc = qc; saveState(); C.qc = null; LS.set('ccQcPend', null);
    LS.set('ccQoHist', [...LS.get('ccQoHist', []), ...open.map(x => x.a)].slice(-150));
    closeM(); showToast('📝 Javoblar saqlandi — rahmat!', '✅'); bonus(3, '📝 Qo‘ng‘iroq tahlili');
    const id = await Q.logP; if (!id || !crm().sb) return;
    const { error } = await crm().sb.rpc('crm_call_set_qc', { p_id: id, p_qc: qc });
    if (error) console.warn('qc', error.message);
    const l = (C.logs || []).find(x => x.id === id); if (l) l.qc = qc;
  },
  async trOpen(id, mode) { if (!C.groups) await loadGroups(); const o = (C.orders || []).find(x => x.id === id); C.tr = { id, mode, reason: mode === 'no' ? (o?.no_show_reason || '') : '', note: '', at: 0 }; modal('<div id="cc-tr"></div>'); trDraw(); },
  trSet(k, v) { C.tr[k] = v; const n = document.getElementById('cc-tr-note'); if (n) C.tr.note = n.value; trDraw(); },
  async trSave() {
    const T = C.tr, o = (C.orders || []).find(x => x.id === T?.id); if (!o || !T.at) return;
    const note = (document.getElementById('cc-tr-note')?.value || T.note || '').trim();
    const ok = await trUpdate(o, { trial_at: new Date(T.at).toISOString(), status: 'new', reschedules: (o.reschedules || 0) + 1, ...(T.reason ? { no_show_reason: T.reason } : {}), ...(note ? { note } : {}) },
      { k: T.mode === 'no' ? 'no_show_moved' : 'moved', from: o.trial_at, to: new Date(T.at).toISOString(), reason: T.reason || null, note: note || null });
    if (!ok) return;
    const s = (state.students || []).find(x => x.id === o.student_id);
    if (s) { s.nextCall = new Date(Math.max(now() + 30 * 60000, T.at - 3 * 3600000)).toISOString(); saveState(); }
    closeM(); showToast(`📅 ${o.student_name}: ${AG_WD[new Date(T.at).getDay()]} ${agDM(T.at)} ${agHM(T.at)} — eslatma qo‘yildi`, '✅'); render(true);
  },
  async trNoOnly() {
    const T = C.tr, o = (C.orders || []).find(x => x.id === T?.id); if (!o) return;
    if (!T.reason) return showToast('Sababini tanlang 👆', '🙈');
    const note = (document.getElementById('cc-tr-note')?.value || '').trim();
    if (await trUpdate(o, { status: 'no_show', no_show_reason: T.reason, ...(note ? { note } : {}) }, { k: 'no_show', reason: T.reason, note: note || null })) {
      const s = (state.students || []).find(x => x.id === o.student_id); if (s) { s.nextCall = new Date(now() + 86400000).toISOString(); saveState(); }
      closeM(); showToast('🙈 Kelmadi — ertaga qayta qo‘ng‘iroq eslatmasi', '📅'); render(true);
    }
  },
  async trNever() {
    const T = C.tr, o = (C.orders || []).find(x => x.id === T?.id); if (!o) return;
    const note = (document.getElementById('cc-tr-note')?.value || '').trim();
    if (await trUpdate(o, { status: 'cancelled', ...(T.reason ? { no_show_reason: T.reason } : {}), ...(note ? { note } : {}) }, { k: 'cancel', reason: T.reason || null, note: note || null })) {
      const s = (state.students || []).find(x => x.id === o.student_id); if (s) { s.callStatus = 'Kelmaydi'; s.nextCall = null; saveState(); }
      closeM(); showToast('🚫 Kelmaydi deb belgilandi'); render(true);
    }
  },
  setEduBy(ph) { LS.set('ccEduBy', ph); eduAskDraw(); },
  async eduTrial(id) { const o = (C.orders || []).find(x => x.id === id); if (o) eduAsk(o, o.status !== 'enrolled'); },
  async eduAskYes() { const o = C.eduAsk, tr = C.eduAskTrial; closeM(); if (o) { await loadGroups(); eduTrial(o, null, false, true, tr && !!o.group_id); } },
  ordSet(k, v) { const o = C.ord; o[k] = v; if (k === 'br') { o.course = o.teacher = o.gid = ''; o.at = ''; } if (k === 'course') { o.teacher = o.gid = ''; o.at = ''; } if (k === 'teacher') { o.gid = ''; o.at = ''; const g = (C.groups || []).filter(g => g.teacher === v && g.course === o.course && (!o.br || g.branch === o.br)); if (g.length === 1) { o.gid = g[0].id; o.at = nextLessons(g[0])[0] || ''; } } if (k === 'gid') { const g = (C.groups || []).find(x => x.id === v); o.at = g ? nextLessons(g)[0] || '' : ''; } drawOrder(); },
  ordSkip() { closeM(); C.skipOrder = true; C.out(C.ord.id, 'trial'); },
  async ordSave() {
    const o = C.ord, s = (state.students || []).find(x => x.id === o.id), g = (C.groups || []).find(x => x.id === o.gid);
    if (!s || !g || !o.at) return;
    const note = document.getElementById('ord-note')?.value.trim() || '';
    const row = { op: me() || null, student_id: s.id, school_id: s.schoolId || crm().schoolId || null, student_name: (window.crmPrettyName ? crmPrettyName(s) : s.fullName), phone: phoneOf(s), class_name: s.className || null, branch_id: g.branchId, branch: g.branch, course: g.course, level: g.level || null, teacher: g.teacher, group_id: g.id, group_name: g.name, days: daysTxt(g), time: `${g.start}–${g.end}`, room: g.room || null, trial_at: new Date(Number(o.at)).toISOString(), note: note || null };
    const { data: ins, error } = await crm().sb.from('crm_call_orders').insert(row).select('id').single();
    if (error) return showToast('Buyurtma saqlanmadi: ' + error.message, '⚠️');
    s.order = { course: g.course, teacher: g.teacher, group: g.name, at: row.trial_at };
    closeM();
    const remind = Math.max(now() + 30 * 60000, Number(o.at) - 3 * 3600000);
    if (o.fromTrial || s.callStatus !== 'Sinov darsiga yozildi') record(s.id, 'trial', { nextAt: new Date(remind).toISOString(), note: [`📦 ${g.course} · ${g.teacher} · ${g.name} · ${fmtWhen(Number(o.at))}`, note].filter(Boolean).join(' — ') });
    else { saveState(); render(true); }
    toastBig('📦 Buyurtma berildi!', `${g.teacher} · ${fmtWhen(Number(o.at))}`);
    if (ins?.id) setTimeout(() => { document.querySelector('.cc-levelup')?.remove(); eduAsk({ ...row, id: ins.id, course_id: g.courseId }, true); }, 900);
    C.orders = null;
  },
  async ordStatus(id, st) {
    const { error } = await crm().sb.from('crm_call_orders').update({ status: st, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) return showToast(error.message, '⚠️');
    const o = C.orders.find(x => x.id === id); if (o) o.status = st;
    if (st === 'came' || st === 'enrolled') { const s = (state.students || []).find(x => x.id === o?.student_id); if (s && s.callStatus !== 'Keldi') record(s.id, 'came', { noNext: true }); else { confetti(120); sound('win'); } }
    render(true);
    if (st === 'enrolled' && o && !(o.edu_order_id && !o.edu_error)) setTimeout(() => { document.querySelector('.cc-levelup')?.remove(); eduAsk(o); }, 700);
  },
  ordExcel() {
    if (!window.XLSX) return alert('Excel kutubxonasi yuklanmadi');
    const rows = scopedOrders().map(o => ({ 'Sinov': o.trial_at ? new Date(o.trial_at).toLocaleString('uz-UZ') : '', 'O‘quvchi': o.student_name, 'Telefon': o.phone, 'Sinf': o.class_name, 'Filial': o.branch, 'Fan': o.course, 'Daraja': o.level, 'Ustoz': o.teacher, 'Guruh': o.group_name, 'Kunlar': o.days, 'Vaqt': o.time, 'Xona': o.room, 'Operator': o.op, 'Holat': (ORD_ST[o.status] || [o.status])[0], 'Izoh': o.note }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Buyurtmalar'); XLSX.writeFile(wb, `Buyurtmalar${C.cls !== 'ALL' ? '_' + C.cls + '-sinf' : ''}_${dayKey()}.xlsx`);
  }
});

// =========================================================
// 🏫 SINFLAR KESIMIDA
// =========================================================
const clsSort = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
function classStats() {
  const m = new Map();
  const logs = allLogs();
  const opBySid = new Map();
  logs.filter(isCall).forEach(l => { if (l.sid == null) return; const x = opBySid.get(l.sid) || new Map(); x.set(l.by, (x.get(l.by) || 0) + 1); opBySid.set(l.sid, x); });
  (state.students || []).forEach(s => {
    const c = String(s.className || '—');
    const r = m.get(c) || { cls: c, total: 0, phone: 0, called: 0, talk: 0, trial: 0, came: 0, no: 0, studying: 0, due: 0, fresh: 0, ops: new Map() };
    r.total++;
    if (isStudying(s)) { r.studying++; m.set(c, r); return; }
    if (phoneOf(s)) r.phone++;
    const st = s.callStatus || 'Yangi';
    if ((s.callLog || []).length || st !== 'Yangi') r.called++;
    if (st === 'Bog‘lanildi') r.talk++;
    if (st === 'Sinov darsiga yozildi') r.trial++;
    if (st === 'Keldi') r.came++;
    if (st === 'Kelmaydi') r.no++;
    if (s.nextCall && tms(s.nextCall) <= endOfDay() && !['Keldi', 'Kelmaydi'].includes(st)) r.due++;
    if (phoneOf(s) && st === 'Yangi' && !(s.callLog || []).length) r.fresh++;
    (opBySid.get(s.id) || new Map()).forEach((n, op) => r.ops.set(op, (r.ops.get(op) || 0) + n));
    m.set(c, r);
  });
  return [...m.values()].sort((a, b) => clsSort(a.cls, b.cls));
}
function classStrip() {
  const cs = classStats();
  if (cs.length < 2) return '';
  const chip = (k, label, pct, sub) => `<button onclick="callCrm.pickCls('${esc(k)}')" class="shrink-0 flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-2xl border-2 transition ${C.cls === k ? 'border-orange-500 bg-orange-50' : 'border-slate-200 bg-white hover:border-orange-300'}">
      <span class="w-8 h-8 rounded-full grid place-items-center text-[10px] font-black" style="background:conic-gradient(#F2642A ${pct}%,#f1f5f9 0)"><span class="w-6 h-6 rounded-full bg-white grid place-items-center">${pct}%</span></span>
      <span class="text-left leading-tight"><span class="block text-xs font-black">${label}</span><span class="block text-[10px] font-bold text-slate-500">${sub}</span></span></button>`;
  const all = cs.reduce((a, r) => ({ phone: a.phone + r.phone, called: a.called + r.called, fresh: a.fresh + r.fresh }), { phone: 0, called: 0, fresh: 0 });
  return `<div class="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" style="scrollbar-width:thin">
    ${chip('ALL', '🏫 Barcha sinflar', all.phone ? Math.round(all.called / all.phone * 100) : 0, `${all.fresh} ta yangi`)}
    ${cs.map(r => chip(r.cls, `${esc(r.cls)}-sinf`, r.phone ? Math.min(100, Math.round(r.called / r.phone * 100)) : 0, `${r.fresh} yangi · 📝${r.trial + r.came}${r.due ? ` · ⏰${r.due}` : ''}`)).join('')}</div>`;
}
function classesHtml() {
  const cs = classStats();
  const grades = [...new Set(cs.map(r => (String(r.cls).match(/\d+/) || ['Boshqa'])[0]))].sort(clsSort);
  const f = C.grade || 'ALL';
  const list = cs.filter(r => f === 'ALL' || (String(r.cls).match(/\d+/) || ['Boshqa'])[0] === f);
  const best = cs.filter(r => r.phone >= 3).map(r => ({ ...r, conv: (r.trial + r.came) / r.phone })).sort((a, b) => b.conv - a.conv).slice(0, 3);
  const tot = cs.reduce((a, r) => { ['phone', 'called', 'trial', 'came', 'fresh'].forEach(k => a[k] += r[k]); return a; }, { phone: 0, called: 0, trial: 0, came: 0, fresh: 0 });
  return `
  <div class="grid sm:grid-cols-4 gap-3">${[['🏫', cs.length, 'sinf', '#4f46e5'], ['📞', `${tot.phone ? Math.round(tot.called / tot.phone * 100) : 0}%`, 'qamrab olindi', '#F2642A'], ['📝', tot.trial + tot.came, 'sinovga yozildi', '#2563eb'], ['🆕', tot.fresh, 'hali qo‘ng‘iroq qilinmagan', '#059669']].map(([i, v, l, c]) => `<div class="cc-card p-4"><div class="text-2xl font-black" style="color:${c}">${i} ${v}</div><div class="text-[11px] font-black text-slate-500 uppercase">${l}</div></div>`).join('')}</div>
  ${best.length ? `<div class="cc-card p-4"><div class="font-black text-sm mb-2">🏆 Eng yaxshi natijali sinflar (sinovga yozilish foizi)</div><div class="flex flex-wrap gap-2">${best.map((r, i) => `<span class="cc-badge !text-xs !py-1.5 !px-3" style="background:${['#fef3c7', '#f1f5f9', '#ffedd5'][i]};color:#0f172a">${['🥇', '🥈', '🥉'][i]} ${esc(r.cls)}-sinf · ${Math.round(r.conv * 100)}%</span>`).join('')}</div></div>` : ''}
  <div class="flex flex-wrap gap-2"><button class="cc-chip ${f === 'ALL' ? 'on' : ''}" onclick="callCrm.grade='ALL';callCrm.render()">Hammasi</button>${grades.map(g => `<button class="cc-chip ${f === g ? 'on' : ''}" onclick="callCrm.grade='${esc(g)}';callCrm.render()">${esc(g)}${/\d/.test(g) ? '-sinflar' : ''}</button>`).join('')}</div>
  <div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
    ${list.map((r, i) => { const pct = r.phone ? Math.min(100, Math.round(r.called / r.phone * 100)) : 0, conv = r.phone ? Math.round((r.trial + r.came) / r.phone * 100) : 0; const top = [...r.ops.entries()].sort((a, b) => b[1] - a[1])[0];
      const seg = [['#f59e0b', r.talk], ['#3b82f6', r.trial], ['#10b981', r.came], ['#ef4444', r.no], ['#e2e8f0', Math.max(0, r.phone - r.talk - r.trial - r.came - r.no)]];
      return `<div class="cc-card p-4 cc-lead" style="animation-delay:${Math.min(i, 12) * 0.03}s">
      <div class="flex items-center gap-3">
        <div class="cc-ring" style="--p:${pct};width:64px;height:64px;background:conic-gradient(#F2642A calc(var(--p)*1%),#f1f5f9 0)"><div style="width:50px;height:50px;background:#fff"><div class="text-sm font-black text-slate-900">${pct}%</div></div></div>
        <div class="flex-1 min-w-0"><div class="text-xl font-black">${esc(r.cls)}-sinf</div><div class="text-[11px] font-bold text-slate-500">${r.total} o‘quvchi · ${r.phone} raqamli${r.studying ? ` · 🎓 ${r.studying} o‘qiydi` : ''}</div></div>
        ${conv ? `<span class="cc-badge" style="background:#dbeafe;color:#1e40af">📈 ${conv}%</span>` : ''}
      </div>
      <div class="flex h-2.5 rounded-full overflow-hidden mt-3 bg-slate-100">${seg.map(([c, v]) => v ? `<div style="width:${r.phone ? v / r.phone * 100 : 0}%;background:${c}"></div>` : '').join('')}</div>
      <div class="grid grid-cols-5 gap-1 mt-3 text-center">${[['🆕', r.fresh, 'yangi'], ['💬', r.talk, 'gaplashildi'], ['📝', r.trial, 'sinov'], ['✅', r.came, 'keldi'], ['🚫', r.no, 'rad']].map(([ic, v, l]) => `<div class="rounded-xl bg-slate-50 py-1.5"><div class="text-sm font-black">${ic} ${v}</div><div class="text-[9px] font-black text-slate-400 uppercase">${l}</div></div>`).join('')}</div>
      <div class="mt-3 flex items-center gap-2 text-[11px] font-bold text-slate-500">${r.due ? `<span class="cc-badge" style="background:#fee2e2;color:#b91c1c">⏰ Bugun ${r.due} ta qayta qo‘ng‘iroq</span>` : ''}${top ? `<span class="ml-auto">🎧 ${esc(top[0])} · ${top[1]} 📞</span>` : ''}</div>
      <div class="mt-3 flex gap-2"><button class="cc-btn flex-1 text-white" style="background:linear-gradient(135deg,#F2642A,#db2777)" onclick="callCrm.workCls('${esc(r.cls)}')">▶️ Shu sinf bilan ishlash</button><button class="cc-btn bg-slate-100" onclick="callCrm.listCls('${esc(r.cls)}')">📋</button></div>
    </div>`; }).join('') || '<div class="text-slate-400 font-bold">Sinf topilmadi</div>'}
  </div>`;
}
Object.assign(C, {
  pickCls(c) { C.cls = c; C.page = 1; C.curId = null; render(true); },
  workCls(c) { C.cls = c; C.curId = null; C.setView('work'); toastBig(`🏫 ${c}-sinf`, `Navbatda ${workQueue().length} ta lid — boshladik! 🚀`); },
  listCls(c) { C.cls = c; C.page = 1; C.setView('list'); }
});

// Klaviatura: C — qo'ng'iroq, 1–6 natija, S — o'tkazish
document.addEventListener('keydown', e => {
  if (typeof currentTab === 'undefined' || currentTab !== 'calls' || C.view !== 'work') return;
  if (e.ctrlKey || e.metaKey || e.altKey || typingInTab() || document.getElementById('cc-modal') || document.querySelector('.cc-levelup')) return;
  const s = C.curId != null && (state.students || []).find(x => x.id === C.curId);
  if (!s) return;
  const k = e.key.toLowerCase();
  if (k === 'c') { document.querySelector('#cc-lead .cc-call')?.click(); }
  else if (k === 's') C.skip(s.id);
  else { const o = OUTCOMES.find(x => x.key === k); if (o) { e.preventDefault(); C.out(s.id, o.k); } }
});
// Qulfni tozalash (sahifadan chiqqanda)
addEventListener('beforeunload', () => { const s = C.curId != null && (state.students || []).find(x => x.id === C.curId); if (s && s.callLock?.by === me()) { delete s.callLock; saveState(); } });

window.renderCallsTab = () => render(false);
if (typeof currentTab !== 'undefined' && currentTab === 'calls') render(true);
