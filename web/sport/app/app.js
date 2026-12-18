(() => {
const { API, GYM_NAME, BOT } = window.APP_CONFIG;
const $ = s => document.querySelector(s), root = $('#root');
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const M = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const DAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const DT = t => t ? new Date(t).toLocaleString('uz', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' }) : '—';
const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
let token = localStorage.getItem('gym-token') || '', ME = null, tab = 'home';

function toast(t) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', 3000) }
async function api(action, body = {}) {
  let r; try { r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ action, ...body }) }); }
  catch { throw new Error('Internet yo\'q yoki server javob bermayapti'); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && d.error === 'auth') { token = ''; localStorage.removeItem('gym-token'); ME = null; renderLogin(); throw new Error('Qaytadan kiring'); }
  if (!r.ok) throw new Error(d.error || 'Xato');
  return d;
}
const act = async f => { try { await f() } catch (e) { toast('⚠️ ' + e.message) } };
function modal(html) { const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = '<div>' + html + '</div>'; m.onclick = e => { if (e.target === m) m.remove() }; document.body.appendChild(m); return m }

// ---------- kirish ----------
function renderLogin(step = 1, phone = '') {
  root.innerHTML = `<div class="wrap center" style="padding-top:12vh"><div class="logo">🏋️</div><h1>${E(GYM_NAME)}</h1>
  ${step === 1 ? `<p class="mut">Telefon raqamingizni kiriting. Tasdiqlash kodi Telegram botimizga yuboriladi.</p>
    <input id="ph" type="tel" inputmode="tel" placeholder="+998 90 123 45 67" value="${E(phone)}" autocomplete="tel"><br><br><button id="go">Kod yuborish</button>
    <p class="mut">Avval <a style="color:var(--ac)" href="https://t.me/${E(BOT)}" target="_blank" rel="noopener">@${E(BOT)}</a> botida ro'yxatdan o'ting.</p>`
  : `<p class="mut">${E(phone)} raqami uchun kod Telegram botga yuborildi.</p>
    <input id="cd" inputmode="numeric" maxlength="6" placeholder="6 xonali kod" autocomplete="one-time-code" style="text-align:center;font-size:24px;letter-spacing:6px"><br><br><button id="go">Kirish</button><br><br><button class="g" id="back">Raqamni o'zgartirish</button>`}</div>`;
  if (step === 1) $('#go').onclick = () => act(async () => { const p = $('#ph').value.trim(); if (p.replace(/\D/g, '').length < 9) throw new Error('Raqam noto\'g\'ri'); await api('code', { phone: p }); renderLogin(2, p); });
  else {
    $('#go').onclick = () => act(async () => { const r = await api('login', { phone, code: $('#cd').value.trim() }); token = r.token; localStorage.setItem('gym-token', token); start(); });
    $('#back').onclick = () => renderLogin(1, phone);
  }
}

// ---------- asosiy ----------
async function start() {
  try { ME = await api('me'); } catch { return; }
  render();
}
function shell(inner) {
  root.innerHTML = `<div class="wrap">${inner}</div><nav>${[['home', '🏠', 'Bosh'], ['plans', '💳', 'Tariflar'], ['pt', '🏋️', 'Trening'], ['sched', '📅', 'Jadval'], ['me', '👤', 'Profil']].map(t => `<a data-t="${t[0]}" class="${tab === t[0] ? 'on' : ''}"><span>${t[1]}</span>${t[2]}</a>`).join('')}</nav>`;
  document.querySelectorAll('nav a').forEach(a => a.onclick = () => { tab = a.dataset.t; render(); });
}
function render() { act(() => ({ home, plans, pt, sched, me }[tab])()); }
const badge = s => `<span class="b ${E(s)}">${E(s)}</span>`;

async function home() {
  ME = await api('me');
  const total = ME.plan_name ? Math.max(1, Math.round((new Date(ME.end_date) - new Date(ME.start_date)) / 864e5) + 1) : 1;
  const pct = ME.status === 'faol' ? Math.min(100, Math.max(0, (ME.days_left / total) * 100)) : 0;
  shell(`<h1>Salom, ${E((ME.name || '').split(' ')[0])}! 👋</h1>
  <div class="card">${ME.plan_name ? `<div class="row" style="border:0;padding:0"><b>${E(ME.plan_name)}</b>${badge(ME.status)}</div>
    <div class="big">${ME.status === 'faol' ? ME.days_left + ' kun' : 'Tugagan'}</div><div class="bar"><i style="width:${pct}%"></i></div>
    <div class="mut">${E(ME.start_date)} → <b>${E(ME.end_date)}</b>${ME.visits_left != null ? ` · qoldi <b>${ME.visits_left}</b> mashg'ulot` : ''}</div>`
    : `<b>Abonement yo'q</b><p class="mut">«Tariflar» bo'limidan tanlang.</p>`}
    ${ME.debt ? `<p class="debt">⚠️ Qarz: ${M(ME.debt)}</p>` : ''}</div>
  <button class="ok" id="ci">✅ Keldim</button>
  <div class="card" style="margin-top:12px"><b>🎟 Kirish QR kodi</b><div id="qr"></div><div class="mut center">Zalga kirishda ko'rsating</div></div>
  <div class="card"><div class="row" style="border:0;padding:0"><span>Bu oy tashriflar</span><b class="big">${ME.visits_month}</b></div></div>`);
  try { const q = qrcode(0, 'M'); q.addData(ME.qr_code); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 5, margin: 0 }); } catch { $('#qr').textContent = ME.qr_code; }
  $('#ci').onclick = () => act(async () => { const r = await api('checkin'); toast(r.ok ? '✅ Mashg\'ulot qayd etildi. Zo\'r ish! 💪' : '⚠️ ' + r.error); if (r.ok) home(); });
}

async function plans() {
  const [pl, me] = [await api('plans'), ME];
  shell(`<h1>Tariflar</h1>${pl.map(p => `<div class="card"><div class="row" style="border:0;padding:0"><b>${E(p.name)}</b><b>${M(p.price)}</b></div>
    <div class="mut">${p.days} kun${p.visits ? `, ${p.visits} mashg'ulot` : ', cheksiz'}</div><br><button data-id="${p.id}">To'lash</button></div>`).join('') || '<p class="mut">Tariflar yo\'q</p>'}
    <p class="mut center">Naqd to'lash — administratorda.</p>`);
  document.querySelectorAll('button[data-id]').forEach(b => b.onclick = () => act(async () => {
    const r = await api('buy', { plan_id: +b.dataset.id });
    if (!r.payme && !r.click) return toast('Online to\'lov hozircha ulanmagan. Administratorga murojaat qiling.');
    const m = modal(`<h3>${E(r.plan)} — ${M(r.amount)}</h3><p class="mut">To'lovdan so'ng abonement avtomatik faollashadi.</p>
      ${r.payme ? `<a href="${E(r.payme)}" target="_blank" rel="noopener"><button>💳 Payme</button></a><br>` : ''}${r.click ? `<a href="${E(r.click)}" target="_blank" rel="noopener"><button>💳 Click</button></a>` : ''}<br><button class="g" id="x">Yopish</button>`);
    m.querySelector('#x').onclick = () => { m.remove(); me && home && 0; };
  }));
}

let ptSel = {};
async function pt() {
  const [my, tr] = await Promise.all([api('pt_my'), api('trainers')]);
  shell(`<h1>Shaxsiy trening</h1>
  ${my.length ? `<div class="card"><b>Sizning yozilishlaringiz</b>${my.map(x => `<div class="row"><span>${DT(x.starts_at)}<br><span class="mut">${E(x.trainer?.name)}</span></span><button class="s g" data-c="${x.id}">Bekor</button></div>`).join('')}</div>` : ''}
  <h3>Murabbiy tanlang</h3>${tr.map(t => `<div class="card"><div class="row" style="border:0;padding:0"><b>${E(t.name)}</b><span class="mut">${t.pt_price ? M(t.pt_price) : ''}</span></div><br><button data-t="${t.id}" data-n="${E(t.name)}">Vaqt tanlash</button></div>`).join('') || '<p class="mut">Murabbiylar hali kiritilmagan.</p>'}`);
  document.querySelectorAll('button[data-c]').forEach(b => b.onclick = () => confirm('Yozilish bekor qilinsinmi?') && act(async () => { await api('pt_cancel', { id: +b.dataset.c }); toast('Bekor qilindi'); pt(); }));
  document.querySelectorAll('button[data-t]').forEach(b => b.onclick = () => slotPicker(+b.dataset.t, b.dataset.n));
}
function slotPicker(tid, name) {
  const today = ME.today, days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const m = modal(`<h3>${E(name)}</h3><div class="mut">Kun:</div><div class="chips" id="dd">${days.map(d => `<button data-d="${d}">${d.slice(5)} ${DAYS[new Date(d + 'T00:00:00Z').getUTCDay()].slice(0, 3)}</button>`).join('')}</div><div class="mut">Soat:</div><div class="chips" id="hh"><span class="mut">Avval kunni tanlang</span></div><br><button id="ok" disabled>Yozilish</button> <br><br><button class="g" id="x">Yopish</button>`);
  let day = '', hour = '';
  m.querySelectorAll('#dd button').forEach(b => b.onclick = () => act(async () => {
    day = b.dataset.d; hour = ''; m.querySelector('#ok').disabled = true;
    m.querySelectorAll('#dd button').forEach(x => x.classList.toggle('on', x === b));
    const hrs = await api('pt_slots', { trainer_id: tid, date: day });
    m.querySelector('#hh').innerHTML = hrs.length ? hrs.map(h => `<button data-h="${h}">${h}:00</button>`).join('') : '<span class="mut">Bu kunda bo\'sh vaqt yo\'q</span>';
    m.querySelectorAll('#hh button').forEach(x => x.onclick = () => { hour = x.dataset.h; m.querySelectorAll('#hh button').forEach(y => y.classList.toggle('on', y === x)); m.querySelector('#ok').disabled = false; });
  }));
  m.querySelector('#ok').onclick = () => act(async () => { await api('pt_book', { trainer_id: tid, date: day, hour }); m.remove(); toast('✅ Yozildingiz!'); pt(); });
  m.querySelector('#x').onclick = () => m.remove();
}

async function sched() {
  const cl = await api('classes'), by = {}; cl.forEach(c => (by[c.weekday] ||= []).push(c));
  shell(`<h1>Dars jadvali</h1>${[1, 2, 3, 4, 5, 6, 0].filter(d => by[d]).map(d => `<div class="card"><b>${DAYS[d]}</b>${by[d].map(c => `<div class="row"><span><b>${E(c.time)}</b> ${E(c.title)}</span><span class="mut">${E(c.trainer?.name)}</span></div>`).join('')}</div>`).join('') || '<p class="mut">Jadval hali kiritilmagan.</p>'}`);
}

async function me() {
  const [pays, vis] = await Promise.all([api('payments'), api('visits')]);
  shell(`<h1>Profil</h1><div class="card"><b>${E(ME.name)}</b><br><span class="mut">${E(ME.phone)}${ME.trainer ? ' · murabbiy: ' + E(ME.trainer) : ''}</span>${ME.debt ? `<p class="debt">Qarz: ${M(ME.debt)}</p>` : ''}</div>
  <h3>To'lovlar</h3><div class="card">${pays.map(p => `<div class="row"><span>${DT(p.paid_at)}<br><span class="mut">${E(p.note)} · ${E(p.method)}</span></span><b>${M(p.amount)}</b></div>`).join('') || '<span class="mut">To\'lovlar yo\'q</span>'}</div>
  <h3>Tashriflar</h3><div class="card">${vis.slice(0, 12).map(v => `<div class="row"><span>${E(v.day)}</span><span class="mut">${v.src === 'bot' ? 'bot' : v.src === 'app' ? 'ilova' : 'zal'}</span></div>`).join('') || '<span class="mut">Tashriflar yo\'q</span>'}</div>
  <h3>Fikr bildirish</h3><textarea id="fb" rows="3" placeholder="Taklif yoki shikoyatingiz"></textarea><br><br><button id="sf" class="g">Yuborish</button><br><br><button id="lo" class="g">Chiqish</button>`);
  $('#sf').onclick = () => act(async () => { const t = $('#fb').value.trim(); if (!t) throw new Error('Matn yozing'); await api('feedback', { text: t }); $('#fb').value = ''; toast('Rahmat! Yuborildi 🙏'); });
  $('#lo').onclick = () => act(async () => { try { await api('logout'); } catch {} token = ''; localStorage.removeItem('gym-token'); ME = null; renderLogin(); });
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
token ? start() : renderLogin();
})();
