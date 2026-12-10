// =========================================================
// 🍅 Pomidoro taymer (CRM → 💰 Moliya)
//   25 daqiqa ish → 5 daqiqa tanaffus; har 4-ishdan keyin 15 daqiqa.
//   Ish sessiyasi tugasa: shu vaqtda yozilgan qo'ng'iroqlar va yopilgan to'lovlar xulosasi + 15 XP (crm_fin_events.kind='pomodoro').
//   Holat brauzerda saqlanadi (sahifa yangilansa ham taymer davom etadi).
// =========================================================
const crm = () => window.crm || {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const som = n => Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ');
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const KEY = 'crmPomo';
const XP = 15, DAY_GOAL = 8;
const MODES = {
  work: { t: 'Ish vaqti', ic: '🍅', col: '#ef4444', bg: 'linear-gradient(135deg,#7f1d1d,#dc2626)' },
  short: { t: 'Qisqa tanaffus', ic: '☕', col: '#10b981', bg: 'linear-gradient(135deg,#064e3b,#059669)' },
  long: { t: 'Uzoq tanaffus', ic: '🌴', col: '#3b82f6', bg: 'linear-gradient(135deg,#1e3a8a,#2563eb)' }
};

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') || null; } catch { return null; } };
const S = window.__pomo = window.__pomo || Object.assign({
  mode: 'work', endAt: null, left: null, startedAt: null, open: false,
  mins: { work: 25, short: 5, long: 15 }, day: today(), done: 0, cycle: 0, last: null
}, load() || {});
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* */ } };
if (S.day !== today()) { S.day = today(); S.done = 0; S.cycle = 0; save(); }

const durMs = m => (Number(S.mins[m]) || 25) * 60e3;
const leftMs = () => S.endAt ? Math.max(0, S.endAt - Date.now()) : (S.left ?? durMs(S.mode));
const fmt = ms => { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const me = () => window.crmFinGame?.me ? crmFinGame.me() : (crm().profile?.full_name || '');

// Shu sessiya davomida nima qilindi
function sessionStats(from, to = Date.now()) {
  if (!from) return { calls: 0, pays: 0, sum: 0 };
  const name = me(), inR = t => { const v = new Date(t).getTime(); return v >= from && v <= to; };
  const calls = (window.crmEduDebt?.calls() || []).filter(c => (!name || c.by_name === name) && inR(c.created_at)).length;
  const pays = (window.__finGame?.pays || []).filter(p => (!name || p.by_name === name) && inR(p.created_at));
  return { calls, pays: pays.length, sum: pays.reduce((a, p) => a + (Number(p.amount) || 0), 0) };
}

function beep() {
  try {
    const A = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.35, 0.7].forEach(t => { const o = A.createOscillator(), g = A.createGain(); o.frequency.value = 880; o.connect(g); g.connect(A.destination); g.gain.setValueAtTime(0.25, A.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, A.currentTime + t + 0.3); o.start(A.currentTime + t); o.stop(A.currentTime + t + 0.3); });
  } catch { /* */ }
}
function notify(title, body) {
  try { if (window.Notification && Notification.permission === 'granted') new Notification(title, { body }); } catch { /* */ }
  (window.showToast || alert)(`${title} — ${body}`, '🍅');
}

async function finish() {
  const was = S.mode;
  if (was === 'work') {
    const st = sessionStats(S.startedAt, S.endAt || Date.now());
    S.done++; S.cycle++;
    S.last = { ...st, at: Date.now() };
    const key = `p-${S.startedAt}`;
    if (window.crmFinGame?.addEvent) crmFinGame.addEvent('pomodoro', XP, { key, calls: st.calls, pays: st.pays, sum: st.sum }).then(ok => ok && window.crmEduPay?.redraw()).catch(() => {});
    window.crmEduPromise?.confetti?.(80);
    notify('🍅 Pomidoro tugadi!', `+${XP} XP · ${st.calls} qo‘ng‘iroq · ${st.pays} to‘lov${st.sum ? ' · ' + som(st.sum) + ' so‘m' : ''}. Endi tanaffus.`);
    S.mode = S.cycle % 4 === 0 ? 'long' : 'short';
  } else {
    notify(`${MODES[was].ic} Tanaffus tugadi`, 'Ishga qaytamiz — keyingi pomidoro boshlandi');
    S.mode = 'work';
  }
  beep();
  // Keyingi bosqich avtomatik boshlanadi
  S.startedAt = Date.now(); S.endAt = S.startedAt + durMs(S.mode); S.left = null;
  save(); render(true);
}

function widgetHtml() {
  const M = MODES[S.mode], ms = leftMs(), total = durMs(S.mode), pct = Math.min(1, 1 - ms / total), run = !!S.endAt;
  if (!S.open) {
    return `<button onclick="crmPomo.toggle()" class="flex items-center gap-2 pl-3 pr-4 py-2.5 rounded-full shadow-xl text-white font-black text-sm ${run ? '' : 'opacity-90'}" style="background:${M.bg}">
      <span class="text-lg">${M.ic}</span><span id="pomo-time" class="tabular-nums">${fmt(ms)}</span>${run ? '' : '<span class="text-[10px] font-bold opacity-80">· pauza</span>'}<span class="text-[10px] font-bold opacity-80">🍅${S.done}</span></button>`;
  }
  const R = 54, C = 2 * Math.PI * R, live = run && S.mode === 'work' ? sessionStats(S.startedAt) : null;
  return `<div class="w-[290px] rounded-3xl shadow-2xl text-white p-4" style="background:${M.bg}">
    <div class="flex items-center justify-between"><div class="text-xs font-black uppercase tracking-wider opacity-90">${M.ic} ${M.t}</div>
      <button onclick="crmPomo.toggle()" class="w-7 h-7 rounded-lg bg-white/15 font-black text-xs" title="Kichraytirish">—</button></div>
    <div class="relative mx-auto mt-2" style="width:140px;height:140px">
      <svg width="140" height="140" viewBox="0 0 140 140" style="transform:rotate(-90deg)"><circle cx="70" cy="70" r="${R}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="10"/>
        <circle id="pomo-ring" cx="70" cy="70" r="${R}" fill="none" stroke="#fde68a" stroke-width="10" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}" style="transition:stroke-dashoffset .9s linear"/></svg>
      <div class="absolute inset-0 grid place-items-center"><div class="text-center"><div id="pomo-time" class="text-3xl font-black tabular-nums">${fmt(ms)}</div><div class="text-[10px] font-bold opacity-80">${run ? 'davom etmoqda' : 'to‘xtatilgan'}</div></div></div>
    </div>
    <div class="flex justify-center gap-2 mt-2">
      ${run ? `<button onclick="crmPomo.pause()" class="px-4 py-2 rounded-xl bg-white text-slate-900 text-xs font-black">⏸ Pauza</button>`
            : `<button onclick="crmPomo.start()" class="px-4 py-2 rounded-xl bg-white text-slate-900 text-xs font-black">▶️ ${S.left != null && S.left < durMs(S.mode) ? 'Davom' : 'Boshlash'}</button>`}
      <button onclick="crmPomo.skip()" class="px-3 py-2 rounded-xl bg-white/15 text-xs font-black" title="Keyingi bosqichga o‘tish">⏭</button>
      <button onclick="crmPomo.reset()" class="px-3 py-2 rounded-xl bg-white/15 text-xs font-black" title="Qaytadan">↺</button>
    </div>
    ${live ? `<div class="mt-3 grid grid-cols-3 gap-1.5 text-center"><div class="rounded-xl bg-white/12 p-1.5" style="background:rgba(255,255,255,.12)"><div id="pomo-c" class="font-black">${live.calls}</div><div class="text-[9px] font-bold opacity-80">qo‘ng‘iroq</div></div>
      <div class="rounded-xl p-1.5" style="background:rgba(255,255,255,.12)"><div id="pomo-p" class="font-black">${live.pays}</div><div class="text-[9px] font-bold opacity-80">to‘lov</div></div>
      <div class="rounded-xl p-1.5" style="background:rgba(255,255,255,.12)"><div id="pomo-s" class="font-black text-sm">${som(live.sum)}</div><div class="text-[9px] font-bold opacity-80">so‘m</div></div></div>` : ''}
    <div class="mt-3">
      <div class="flex justify-between text-[11px] font-black"><span>Bugun: ${'🍅'.repeat(Math.min(S.done, DAY_GOAL))}${S.done > DAY_GOAL ? ' +' + (S.done - DAY_GOAL) : ''}${S.done ? '' : '—'}</span><span>${S.done} / ${DAY_GOAL}</span></div>
      <div class="h-1.5 rounded-full mt-1 overflow-hidden" style="background:rgba(255,255,255,.18)"><div class="h-full rounded-full bg-amber-300" style="width:${Math.min(100, S.done * 100 / DAY_GOAL)}%"></div></div>
      <div class="text-[10px] font-bold opacity-80 mt-1">Har tugagan pomidoro = +${XP} XP · 4 tadan keyin uzoq tanaffus</div>
    </div>
    ${S.last ? `<div class="mt-2 text-[10px] font-bold rounded-xl p-2" style="background:rgba(0,0,0,.18)">Oxirgi pomidoro: ${S.last.calls} qo‘ng‘iroq · ${S.last.pays} to‘lov${S.last.sum ? ' · ' + som(S.last.sum) : ''}</div>` : ''}
    <details class="mt-2 text-[10px] font-bold"><summary class="cursor-pointer opacity-80">⚙️ Daqiqalar</summary>
      <div class="grid grid-cols-3 gap-1.5 mt-1.5">${['work', 'short', 'long'].map(k => `<label class="text-center">${MODES[k].ic}<input type="number" min="1" max="90" value="${S.mins[k]}" onchange="crmPomo.setMin('${k}',this.value)" class="w-full mt-0.5 px-1 py-1 rounded-lg text-slate-900 text-center font-black"></label>`).join('')}</div>
    </details>
  </div>`;
}

let timer = null;
function render(full = false) {
  const host = document.getElementById('edu-pay');
  let el = document.getElementById('pomo-widget');
  if (!host) { el?.remove(); return; } // faqat Moliya sahifasida
  if (!el) { document.body.insertAdjacentHTML('beforeend', '<div id="pomo-widget" class="fixed bottom-4 left-4 z-[85]"></div>'); el = document.getElementById('pomo-widget'); full = true; }
  if (full) { el.innerHTML = widgetHtml(); return; }
  const ms = leftMs(), t = document.getElementById('pomo-time');
  if (t) t.textContent = fmt(ms);
  const ring = document.getElementById('pomo-ring');
  if (ring) { const C = 2 * Math.PI * 54; ring.setAttribute('stroke-dashoffset', String(C * (ms / durMs(S.mode)))); }
  if (S.endAt && S.mode === 'work' && document.getElementById('pomo-c')) {
    const st = sessionStats(S.startedAt);
    document.getElementById('pomo-c').textContent = st.calls; document.getElementById('pomo-p').textContent = st.pays; document.getElementById('pomo-s').textContent = som(st.sum);
  }
  document.title = S.endAt ? `${MODES[S.mode].ic} ${fmt(ms)} · Moliya` : (document.title.replace(/^[🍅☕🌴] \d\d:\d\d · /u, ''));
}
function tick() {
  if (S.endAt && Date.now() >= S.endAt) { finish(); return; }
  render(false);
}

window.crmPomo = {
  mount() {
    if (!['admin', 'finance'].includes(crm().role)) return;
    render(true);
    if (!timer) timer = setInterval(tick, 1000);
  },
  toggle() { S.open = !S.open; save(); render(true); },
  start() {
    try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch { /* */ }
    const ms = S.left ?? durMs(S.mode);
    if (S.left == null || !S.startedAt) S.startedAt = Date.now();
    S.endAt = Date.now() + ms; S.left = null; save(); render(true);
  },
  pause() { S.left = leftMs(); S.endAt = null; save(); render(true); },
  reset() { S.endAt = null; S.left = null; S.startedAt = null; save(); render(true); },
  skip() { if (S.mode === 'work' && !confirm('Ish sessiyasini tugatmasdan tanaffusga o‘tasizmi? (XP berilmaydi)')) return; S.mode = S.mode === 'work' ? 'short' : 'work'; S.endAt = null; S.left = null; S.startedAt = null; save(); render(true); },
  setMin(k, v) { S.mins[k] = Math.max(1, Math.min(90, Math.round(Number(v) || 0))); if (!S.endAt) S.left = null; save(); render(true); },
  state: () => S
};
