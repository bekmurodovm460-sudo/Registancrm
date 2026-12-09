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
  const out = [];
  (state.students || []).forEach(s => (s.callLog || []).forEach(l => out.push({ ...l, sid: s.id })));
  return out;
}
function statsFor(name, logs = allLogs()) {
  const d0 = startOfDay(), w0 = weekStart();
  const mine = logs.filter(l => l.by === name);
  const today = mine.filter(l => new Date(l.t).getTime() >= d0);
  const week = mine.filter(l => new Date(l.t).getTime() >= w0);
  const cnt = (arr, st) => arr.filter(l => l.st === st).length;
  return {
    allCalls: mine.length, todayCalls: today.length, weekCalls: week.length,
    allXp: mine.reduce((a, l) => a + (l.xp || 0), 0), todayXp: today.reduce((a, l) => a + (l.xp || 0), 0), weekXp: week.reduce((a, l) => a + (l.xp || 0), 0),
    todayReached: today.filter(l => l.k && l.k !== 'noans' && l.k !== 'bad').length,
    allTrial: cnt(mine, 'Sinov darsiga yozildi'), todayTrial: cnt(today, 'Sinov darsiga yozildi'), weekTrial: cnt(week, 'Sinov darsiga yozildi'),
    allCame: cnt(mine, 'Keldi'), todayCame: cnt(today, 'Keldi'), weekCame: cnt(week, 'Keldi'),
    early: today.some(l => new Date(l.t).getHours() < 9),
    combo: C.combo
  };
}
function board(period = 'today') {
  const logs = allLogs(), from = period === 'today' ? startOfDay() : weekStart();
  const by = new Map();
  logs.forEach(l => {
    if (!l.by || new Date(l.t).getTime() < from) return;
    const r = by.get(l.by) || { name: l.by, xp: 0, calls: 0, trial: 0, came: 0 };
    r.xp += l.xp || 0; r.calls++; if (l.st === 'Sinov darsiga yozildi') r.trial++; if (l.st === 'Keldi') r.came++;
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
  const base = (state.students || []).filter(s => phoneOf(s) && !isStudying(s) && !['Keldi', 'Kelmaydi', 'Raqamsiz'].includes(s.callStatus) &&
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
  s.callLog = [...(s.callLog || []), { t: new Date(t).toISOString(), by: me(), k, st: o.st || s.callStatus || 'Yangi', note, xp }].slice(-50);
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
  checkBadges(after);
  showToast(cheer(o), o.icon);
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
  injectStyles(); loadStaff();
  const C2 = crm();
  if (!C2.eduLinks && window.crmLoadEduLinks) window.crmLoadEduLinks().then(m => { if (m && Object.keys(m).length && currentTab === 'calls') render(true); });
  el.innerHTML = `<div class="cc space-y-4">${heroHtml()}${tabsHtml()}${C.view === 'work' ? workHtml() : C.view === 'list' ? listHtml() : boardHtml()}</div>`;
  if (C.view === 'work') { const n = document.getElementById('cc-note'); if (n && C.note) n.value = C.note; }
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
      <span class="cc-glass px-3 py-1.5 font-black">📅 Bugun qayta qo‘ng‘iroq: ${due}</span>
      <button onclick="callCrm.toggleSound()" class="cc-glass px-3 py-1.5 font-black">${C.sound ? '🔊 Ovoz' : '🔇 Ovozsiz'}</button>
      ${isAdmin() ? `<button onclick="callCrm.settings()" class="cc-glass px-3 py-1.5 font-black">⚙️ Operatorlar va maqsad</button>` : ''}
    </div>
  </div>`;
}
function tabsHtml() {
  const t = (k, l) => `<button class="${C.view === k ? 'on' : ''}" onclick="callCrm.setView('${k}')">${l}</button>`;
  return `<div class="flex flex-wrap items-center justify-between gap-2"><div class="cc-tabs">${t('work', '🎧 Ish rejimi')}${t('list', '📋 Ro‘yxat')}${t('board', '🏆 Reyting')}</div>
    <div class="text-[11px] text-slate-500 font-bold hidden md:block">Klaviatura: <b>C</b> qo‘ng‘iroq · <b>1–6</b> natija · <b>S</b> o‘tkazib yuborish</div></div>`;
}
const stBadge = st => { const [bg, fg, ic] = ST_STYLE[st || 'Yangi'] || ST_STYLE['Yangi']; return `<span class="cc-badge" style="background:${bg};color:${fg}">${ic} ${esc(st || 'Yangi')}</span>`; };

function timelineHtml(s) {
  const L = (s.callLog || []).slice().reverse();
  if (!L.length) return '<div class="text-xs text-slate-400 font-bold">Hali qo‘ng‘iroq qilinmagan — birinchi bo‘ling! ✨</div>';
  return `<div class="cc-tl">${L.slice(0, 8).map(l => { const o = OUTCOMES.find(x => x.k === l.k); return `
    <div style="--c:${o?.color || '#cbd5e1'}"><div class="text-xs font-black text-slate-800">${o?.icon || '📞'} ${esc(o?.label || l.st)} <span class="text-slate-400 font-bold">· ${esc(l.by || '')} · ${fmtWhen(new Date(l.t).getTime())}</span> ${l.xp ? `<span class="text-[10px] font-black" style="color:${o?.color}">+${l.xp}</span>` : ''}</div>
    ${l.note ? `<div class="text-xs text-slate-600 font-semibold mt-0.5">“${esc(l.note)}”</div>` : ''}</div>`; }).join('')}</div>`;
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
          <div class="text-3xl sm:text-4xl font-black text-slate-900 leading-tight">${esc(s.fullName)}</div>
          <div class="mt-1 text-sm font-bold text-slate-500">${esc(s.className || '')}${s.className ? '-sinf' : ''} · ${esc(crm().schoolName || '')} · Ball: <b class="text-slate-900">${esc(s.score ?? '—')}</b>${s.callOp ? ` · 🎧 ${esc(s.callOp)}` : ''}</div>
          ${s.note ? `<div class="mt-2 text-xs font-semibold text-slate-600 bg-slate-50 rounded-xl px-3 py-2 inline-block">🗒 ${esc(s.note)}</div>` : ''}
        </div>
        <div class="text-right">
          <a href="${telHref(ph)}" onclick="callCrm.dialed()" class="cc-call">📞 ${esc(ph)}</a>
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
      <div class="mt-4 flex flex-wrap justify-between gap-2">
        <button class="cc-btn bg-slate-100 text-slate-600" onclick="callCrm.skip(${s.id})">⏭ O‘tkazib yuborish</button>
        <button class="cc-btn bg-slate-100 text-slate-600" onclick="callCrm.open(${s.id})">🗂 To‘liq tarix</button>
      </div>
    </div>
    <div class="space-y-4">
      <div class="cc-card p-4"><div class="font-black text-sm mb-3">🕘 Qo‘ng‘iroqlar tarixi</div>${timelineHtml(s)}</div>
      <div class="cc-card p-4"><div class="font-black text-sm mb-2">⏭ Keyingilar</div>
        ${q.filter(x => x.id !== s.id).slice(0, 5).map((x, i) => `<button onclick="callCrm.jump(${x.id})" class="w-full flex items-center gap-2 py-2 border-b border-slate-100 last:border-0 text-left cc-row rounded-lg px-1">
          <span class="w-6 h-6 rounded-full bg-slate-100 text-[11px] font-black grid place-items-center">${i + 2}</span>
          <span class="flex-1 min-w-0"><span class="block text-xs font-black truncate">${esc(x.fullName)}</span><span class="block text-[10px] text-slate-500 font-bold">${x.nextCall ? '⏰ ' + fmtWhen(new Date(x.nextCall).getTime()) : 'ball ' + esc(x.score ?? '—')}</span></span>${stBadge(x.callStatus)}</button>`).join('') || '<div class="text-xs text-slate-400 font-bold">Boshqa lid yo‘q</div>'}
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
  const S = (state.students || []).filter(s => phoneOf(s));
  const fun = [['Jami lid', S.length, '#6366f1'], ['Bog‘lanildi', S.filter(s => ['Bog‘lanildi', 'Sinov darsiga yozildi', 'Keldi'].includes(s.callStatus)).length, '#f59e0b'], ['Sinovga yozildi', S.filter(s => ['Sinov darsiga yozildi', 'Keldi'].includes(s.callStatus)).length, '#3b82f6'], ['Keldi', S.filter(s => s.callStatus === 'Keldi').length, '#10b981']];
  return `
  <div class="grid lg:grid-cols-2 gap-4">
    <div class="cc-card p-5">
      <div class="flex items-center justify-between"><div class="font-black">🏆 Reyting</div>
        <div class="cc-tabs"><button class="${per === 'today' ? 'on' : ''}" onclick="callCrm.boardPer='today';callCrm.render()">Bugun</button><button class="${per === 'week' ? 'on' : ''}" onclick="callCrm.boardPer='week';callCrm.render()">Hafta</button></div></div>
      ${b.length ? `<div class="cc-pod mt-6">${top.map((r, i) => r ? `<div class="p"><div class="text-3xl">${md[i]}</div><div class="text-xs font-black truncate">${esc(r.name)}</div><div class="text-[11px] font-bold text-slate-500 mb-1">${nf(r.xp)} XP</div><div class="bar" style="height:${H[i]}px;background:linear-gradient(180deg,${col[i]},${col[i]}cc);animation-delay:${i * 0.12}s">${i === 1 ? 1 : i === 0 ? 2 : 3}</div></div>` : '<div class="p"></div>').join('')}</div>
      <table class="w-full text-xs mt-5"><thead><tr class="text-slate-400 text-[10px] uppercase"><th class="text-left py-1">#</th><th class="text-left">Operator</th><th>📞</th><th>📝</th><th>✅</th><th>Konv.</th><th class="text-right">XP</th></tr></thead><tbody>
        ${b.map((r, i) => `<tr class="border-t border-slate-100 ${r.name === me() ? 'bg-orange-50' : ''}"><td class="py-2 font-black">${i + 1}</td><td class="font-black">${esc(r.name)}</td><td class="text-center font-bold">${r.calls}</td><td class="text-center font-bold">${r.trial}</td><td class="text-center font-bold">${r.came}</td><td class="text-center font-bold">${r.calls ? Math.round(r.trial / r.calls * 100) : 0}%</td><td class="text-right font-black text-orange-600">${nf(r.xp)}</td></tr>`).join('')}
      </tbody></table>` : '<div class="py-10 text-center text-slate-400 font-bold">Hali natija yo‘q</div>'}
    </div>
    <div class="space-y-4">
      <div class="cc-card p-5"><div class="font-black mb-3">🎯 Voronka</div>
        ${fun.map(([l, v, c], i) => { const w = fun[0][1] ? Math.max(4, v / fun[0][1] * 100) : 0; return `<div class="mb-2"><div class="flex justify-between text-xs font-black"><span>${l}</span><span>${nf(v)}${i ? ` · ${fun[0][1] ? Math.round(v / fun[0][1] * 100) : 0}%` : ''}</span></div><div class="h-3 rounded-full bg-slate-100 overflow-hidden mt-1"><div style="width:${w}%;background:${c};height:100%;border-radius:99px;transition:width 1s"></div></div></div>`; }).join('')}
      </div>
      <div class="cc-card p-5"><div class="font-black mb-3">🎖 Nishonlarim <span class="text-xs text-slate-400">(${got.size}/${BADGES.length})</span></div>
        <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">${BADGES.map(bd => { const ok = got.has(bd.id) || bd.test(st); return `<div class="rounded-2xl p-2 text-center border ${ok ? 'border-orange-200 bg-orange-50' : 'border-slate-100 bg-slate-50 opacity-50 grayscale'}" title="${esc(bd.name)}"><div class="text-2xl">${bd.icon}</div><div class="text-[10px] font-black leading-tight mt-1">${esc(bd.name)}</div></div>`; }).join('')}</div>
      </div>
    </div>
  </div>`;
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
    (!q || String(s.fullName || '').toLowerCase().includes(q) || String(phoneOf(s)).includes(q)));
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
    <td class="py-2 px-2 font-black"><button class="text-left hover:text-orange-600" onclick="callCrm.open(${s.id})">${esc(s.fullName)}</button> ${window.crmEduLinkBadge ? window.crmEduLinkBadge(s.id) : ''}</td>
    <td class="px-2 font-bold text-indigo-700">${esc(s.className || '')}</td>
    <td class="px-2">${ph ? `<a class="font-bold text-emerald-700 hover:underline" href="${telHref(ph)}">📞 ${esc(ph)}</a>` : '<span class="text-slate-400">—</span>'}</td>
    <td class="px-2 font-black">${esc(s.score ?? '')}</td>
    <td class="px-2">${ed ? `<select class="cc-in !py-1 !px-2 !text-xs" onchange="callCrm.assign(${s.id},this.value)"><option value="">—</option>${ops.map(o => `<option ${s.callOp === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : esc(s.callOp || '—')}</td>
    <td class="px-2">${ed ? `<select class="cc-in !py-1 !px-2 !text-xs" onchange="callCrm.setStatus(${s.id},this.value)">${STATUSES.map(st => `<option ${(s.callStatus || 'Yangi') === st ? 'selected' : ''}>${st}</option>`).join('')}</select>` : stBadge(s.callStatus)}</td>
    <td class="px-2">${l ? `<div class="font-bold">${OUTCOMES.find(o => o.k === l.k)?.icon || '📞'} ${ago(new Date(l.t).getTime())} <span class="text-slate-400">· ${esc(l.by || '')}</span></div>${l.note ? `<div class="text-[11px] text-slate-500 truncate max-w-[200px]" title="${esc(l.note)}">“${esc(l.note)}”</div>` : ''}` : '<span class="text-slate-400">—</span>'}</td>
    <td class="px-2 font-bold ${late ? 'text-red-600' : 'text-slate-700'}">${nc ? `${late ? '⏰ ' : '📅 '}${fmtWhen(nc)}` : '—'}</td>
    <td class="px-2 text-right whitespace-nowrap">${ed ? `<button class="cc-btn !py-1.5 !px-2.5 bg-orange-500 text-white" onclick="callCrm.open(${s.id})">📝</button>
      ${s.callStatus !== 'Keldi' ? `<button class="cc-btn !py-1.5 !px-2.5 bg-emerald-500 text-white" title="Keldi" onclick="callCrm.came(${s.id})">✅ Keldi</button>` : '<span class="cc-badge" style="background:#d1fae5;color:#065f46">✅</span>'}` : ''}</td>
  </tr>`;
}

// ---------- Modal: lid kartasi (ro'yxatdan) ----------
function openModal(id) {
  const s = (state.students || []).find(x => x.id === id);
  if (!s) return;
  injectStyles();
  C.mId = id; C.mNote = ''; C.mPending = null;
  const ph = phoneOf(s);
  document.getElementById('cc-modal')?.remove();
  const el = document.createElement('div');
  el.id = 'cc-modal';
  el.className = 'cc fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4';
  el.onclick = e => { if (e.target === el) el.remove(); };
  el.innerHTML = `<div class="cc-card cc-lead w-full sm:max-w-xl max-h-[92vh] overflow-y-auto p-5 rounded-b-none sm:rounded-3xl">
    <div class="flex items-start justify-between gap-3"><div><div class="text-2xl font-black">${esc(s.fullName)}</div><div class="text-xs font-bold text-slate-500 mt-0.5">${esc(s.className || '')} · Ball ${esc(s.score ?? '—')} · ${stBadge(s.callStatus)}</div></div><button class="text-2xl text-slate-400" onclick="document.getElementById('cc-modal').remove()">✕</button></div>
    ${ph ? `<a href="${telHref(ph)}" class="cc-call mt-4 !text-base !py-3">📞 ${esc(ph)}</a>` : ''}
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
  setView(v) { C.view = v; try { localStorage.setItem('callView', v); } catch {} render(true); },
  set(k, v) { C[k] = v; C.page = 1; render(true); },
  setMe(v) {
    if (v === '__new') { v = (prompt('Ismingiz (operator):') || '').trim(); if (!v) return render(true); if (isAdmin() && !(state.callOperators || []).includes(v)) { state.callOperators = [...(state.callOperators || []), v]; saveState(); } }
    try { localStorage.setItem('callMe', JSON.stringify(v)); } catch {}
    C.curId = null; render(true); if (v) { toastBig(`Xush kelibsiz, ${v}! 👋`, 'Bugun ham rekord qo‘yamiz 🚀'); sound('badge'); }
  },
  toggleSound() { C.sound = !C.sound; try { localStorage.setItem('callSound', C.sound ? '1' : '0'); } catch {} render(true); if (C.sound) sound('tick'); },
  out(id, k) { const o = OUTCOMES.find(x => x.k === k); if (o.next === 'ask') { C.pending = k; render(true); setTimeout(() => document.getElementById('cc-next-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); return; } record(id, k); },
  finish(kind) {
    if (!C.pending || C.curId == null) return;
    let nextAt = '';
    if (kind === 'custom') nextAt = document.getElementById('cc-next')?.value || '';
    else if (kind !== 'none') nextAt = new Date(quickNext(kind)).toISOString();
    record(C.curId, C.pending, { nextAt, noNext: kind === 'none' });
  },
  cancelPending() { C.pending = null; render(true); },
  addNote(n) { C.note = (C.note ? C.note + ', ' : '') + n; const t = document.getElementById('cc-note'); if (t) { t.value = C.note; t.focus(); } },
  dialed() { const s = (state.students || []).find(x => x.id === C.curId); if (s) { s.callLock = { by: me(), until: new Date(now() + 10 * 60000).toISOString() }; saveState(); } },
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
      'F.I.Sh.': s.fullName, 'Sinf': s.className, 'Telefon': phoneOf(s), 'Ball': s.score, 'Holat': s.callStatus || 'Yangi', 'Operator': s.callOp || '',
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
    XLSX.writeFile(wb, `CallCRM_${(crm().schoolName || 'maktab').replace(/\s+/g, '_')}_${dayKey()}.xlsx`);
    showToast(`${rows.length} ta lid Excelga yuklandi`, '📊');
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
