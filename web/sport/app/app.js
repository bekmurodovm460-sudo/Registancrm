(() => {
const { API, GYM_NAME, BOT } = window.APP_CONFIG;
const $ = s => document.querySelector(s), root = $('#root');
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const M = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const DAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const DT = t => t ? new Date(t).toLocaleString('uz', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' }) : '—';
const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
const ini = n => (String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
const ICON = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>', card: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/>',
  dumb: '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>', qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/>',
  fire: '<path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
};
const ic = n => `<svg viewBox="0 0 24 24">${ICON[n]}</svg>`;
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
const av = (name, url, cls = '') => `<div class="av ${cls}">${url ? `<img src="${E(url)}" alt="" onerror="this.remove()">` : ''}${url ? '' : E(ini(name))}</div>`;
const hideBroken = el => el.querySelectorAll('img[data-opt]').forEach(i => i.onerror = () => { const w = i.closest('[data-gal]'); i.remove(); if (w && !w.querySelector('img')) w.remove(); });

// ---------- kirish ----------
function renderLogin(step = 1, phone = '') {
  root.innerHTML = `<div class="login fade"><div class="mut" style="letter-spacing:3px;font-weight:700;margin-bottom:10px">${E(GYM_NAME).toUpperCase()}</div>
  <h1>Kuchli bo'l.<br><em>Har kuni.</em></h1>
  ${step === 1 ? `<p class="mut">Telefon raqamingizni kiriting. Tasdiqlash kodi Telegram botimizga yuboriladi.</p>
    <input id="ph" type="tel" inputmode="tel" placeholder="+998 90 123 45 67" value="${E(phone)}" autocomplete="tel"><br><br><button id="go">Kod yuborish</button>
    <p class="mut center">Avval <a style="color:var(--ac)" href="https://t.me/${E(BOT)}" target="_blank" rel="noopener">@${E(BOT)}</a> botida ro'yxatdan o'ting</p><p class="center"><a id="pinl" style="color:var(--mut);font-size:14px;cursor:pointer">🔑 Asoschi PIN bilan kirish</a></p>`
  : step === 3 ? `<p class="mut">Asoschi uchun: telefon va PIN-kod (botda «👑 Adminlar → 🔑 Ilova PIN-kodi» orqali o'rnatiladi).</p>
    <input id="ph" type="tel" inputmode="tel" placeholder="+998 90 123 45 67" value="${E(phone)}" autocomplete="tel"><br><br><input id="pn" type="password" inputmode="numeric" placeholder="PIN-kod" autocomplete="current-password"><br><br><button id="go">Kirish</button><br><br><button class="g" id="back">Orqaga</button>`
  : `<p class="mut">${E(phone)} raqami uchun kod Telegram botga yuborildi.</p>
    <input id="cd" inputmode="numeric" maxlength="6" placeholder="••••••" autocomplete="one-time-code" style="text-align:center;font-size:26px;letter-spacing:8px"><br><br><button id="go">Kirish</button><br><br><button class="g" id="back">Raqamni o'zgartirish</button>`}</div>`;
  if (step === 3) { $('#go').onclick = () => act(async () => { const r = await api('pin_login', { phone: $('#ph').value.trim(), pin: $('#pn').value.trim() }); token = r.token; localStorage.setItem('gym-token', token); start(); }); $('#back').onclick = () => renderLogin(1, $('#ph').value); }
  else if (step === 1) { $('#pinl').onclick = () => renderLogin(3, $('#ph').value); }
  if (step === 1) $('#go').onclick = () => act(async () => { const p = $('#ph').value.trim(); if (p.replace(/\D/g, '').length < 9) throw new Error('Raqam noto\'g\'ri'); await api('code', { phone: p }); renderLogin(2, p); });
  else if (step === 2) {
    $('#go').onclick = () => act(async () => { const r = await api('login', { phone, code: $('#cd').value.trim() }); token = r.token; localStorage.setItem('gym-token', token); start(); });
    $('#back').onclick = () => renderLogin(1, phone);
  }
}

async function start() { try { ME = await api('me'); } catch { return; } render(); }
function shell(inner, hero = '') {
  document.body.classList.remove('kl');
  root.innerHTML = `${hero}<div class="wrap fade">${inner}</div><nav>${[['home', 'home', 'Bosh'], ['plans', 'card', 'Tariflar'], ['pt', 'dumb', 'Trening'], ['sched', 'cal', 'Jadval'], ['me', 'user', 'Profil'], ...(ME?.is_admin ? [['adm', 'gear', 'Admin']] : [])].map(t => `<a data-t="${t[0]}" class="${tab === t[0] ? 'on' : ''}">${ic(t[1])}${t[2]}</a>`).join('')}</nav>`;
  document.querySelectorAll('nav a').forEach(a => a.onclick = () => { tab = a.dataset.t; scrollTo(0, 0); render(); });
  hideBroken(root);
}
function render() { act(() => ({ home, plans, pt, sched, me, adm }[tab])()); }
const badge = s => `<span class="b ${E(s)}">${E(s)}</span>`;
const greet = () => { const h = (new Date().getUTCHours() + 5) % 24; return h < 5 ? 'Xayrli tun' : h < 12 ? 'Xayrli tong' : h < 18 ? 'Xayrli kun' : 'Xayrli kech'; };

function bigQr() { const m = modal(`<div class="center"><h3 style="margin-top:0">Kirish QR kodi</h3><div id="qr2" style="background:#fff;padding:16px;border-radius:16px;width:fit-content;margin:0 auto"></div><p class="mut">Zalga kirishda administratorga ko'rsating.<br>Kodni boshqalarga bermang.</p><button class="g" id="x">Yopish</button></div>`); drawQr(m.querySelector('#qr2'), 8); m.querySelector('#x').onclick = () => m.remove(); }
function drawQr(el, cell = 5) { try { const q = qrcode(0, 'M'); q.addData(ME.qr_code); q.make(); el.innerHTML = q.createSvgTag({ cellSize: cell, margin: 0 }); } catch { el.textContent = ME.qr_code; } }

async function home() {
  ME = await api('me'); let info = ''; try { info = (await api('info')).contact || ''; } catch {}
  const total = ME.plan_name ? Math.max(1, Math.round((new Date(ME.end_date) - new Date(ME.start_date)) / 864e5) + 1) : 1;
  const pct = ME.status === 'faol' ? Math.min(100, Math.max(4, (ME.days_left / total) * 100)) : 0;
  const hero = `<div class="hero"><div class="brand"><b>${E(GYM_NAME).replace(/(\S+)$/, '<em>$1</em>')}</b>${av(ME.name, null)}</div><h2><small>${greet()},</small>${E((ME.name || '').split(' ')[0])}</h2></div>`;
  shell(`<div class="card sub">${ME.plan_name ? `<div class="row" style="border:0;padding:0"><span class="mut">Abonement</span>${badge(ME.status)}</div>
    <div class="row" style="border:0;padding:6px 0 0"><b style="font-size:18px">${E(ME.plan_name)}</b></div>
    <div class="big">${ME.status === 'faol' ? ME.days_left + ' <span style="font-size:16px;font-weight:600" class="mut">kun qoldi</span>' : '<span class="debt">Muddati tugagan</span>'}</div><div class="bar"><i style="width:${pct}%"></i></div>
    <div class="mut">${E(ME.start_date)} → <b style="color:var(--tx)">${E(ME.end_date)}</b>${ME.visits_left != null ? ` · <b style="color:var(--tx)">${ME.visits_left}</b> mashg'ulot qoldi` : ''}</div>`
    : `<b style="font-size:18px">Abonement yo'q</b><p class="mut" style="margin:6px 0 12px">Tarif tanlab, mashg'ulotni boshlang.</p><button id="gp">Tariflarni ko'rish</button>`}
    ${ME.debt ? `<p class="debt" style="margin-bottom:0">⚠️ Qarz: ${M(ME.debt)}</p>` : ''}</div>
  <button class="ok" id="ci">✅ Zalga keldim</button>
  <div class="grid" style="margin-top:12px"><div class="tile" id="tq">${ic('qr')}<b>QR kod</b><span>Kirish uchun</span></div><div class="tile">${ic('fire')}<b>${ME.visits_month}</b><span>Bu oy tashrif</span></div></div>
  <div data-gal><h3>Zalimiz</h3><div class="gal">${['g1', 'g2', 'g3', 'g4'].map(n => `<img data-opt src="img/${n}.jpg" alt="" loading="lazy">`).join('')}</div></div>
  ${info ? `<h3>Aloqa</h3><div class="card" style="white-space:pre-line">${E(info)}</div>` : ''}`, hero);
  $('#ci').onclick = () => act(async () => { const r = await api('checkin'); toast(r.ok ? '✅ Mashg\'ulot qayd etildi. Zo\'r ish! 💪' : '⚠️ ' + r.error); if (r.ok) home(); });
  $('#tq').onclick = bigQr; $('#gp')?.addEventListener('click', () => { tab = 'plans'; render(); });
}

async function plans() {
  const pl = await api('plans'), mid = pl.length > 2 ? pl[Math.floor(pl.length / 2) - 0] : null;
  shell(`<h1>Tariflar</h1>${pl.map((p, i) => `<div class="card plan ${i === 1 ? 'pop' : ''}">${i === 1 ? '<div class="tag">TOP</div>' : ''}<b style="font-size:17px">${E(p.name)}</b>
    <div class="price">${M(p.price)}</div><div class="mut" style="margin-bottom:12px">${ic('clock').replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px;stroke:currentColor"')} ${p.days} kun${p.visits ? ` · ${p.visits} mashg'ulot` : ' · cheksiz tashrif'}</div><button data-id="${p.id}">To'lash</button></div>`).join('') || '<p class="mut">Tariflar yo\'q</p>'}
    <p class="mut center">Naqd to'lash — administratorda.</p>`);
  document.querySelectorAll('button[data-id]').forEach(b => b.onclick = () => act(async () => {
    const r = await api('buy', { plan_id: +b.dataset.id });
    if (!r.payme && !r.click) return toast('Online to\'lov hozircha ulanmagan. Administratorga murojaat qiling.');
    const m = modal(`<h3 style="margin-top:0">${E(r.plan)}</h3><div class="price">${M(r.amount)}</div><p class="mut">To'lovdan so'ng abonement avtomatik faollashadi.</p>
      ${r.payme ? `<a href="${E(r.payme)}" target="_blank" rel="noopener"><button>Payme orqali to'lash</button></a><br>` : ''}${r.click ? `<a href="${E(r.click)}" target="_blank" rel="noopener"><button>Click orqali to'lash</button></a>` : ''}<br><button class="g" id="x">Yopish</button>`);
    m.querySelector('#x').onclick = () => m.remove();
  }));
}

async function pt() {
  const [my, tr] = await Promise.all([api('pt_my'), api('trainers')]);
  shell(`<h1>Shaxsiy trening</h1>
  ${my.length ? `<div class="card"><b>Sizning yozilishlaringiz</b>${my.map(x => `<div class="row"><span>${DT(x.starts_at)}<br><span class="mut">${E(x.trainer?.name)}</span></span><button class="s g" data-c="${x.id}">Bekor</button></div>`).join('')}</div>` : ''}
  <h3>Murabbiylar</h3>${tr.map(t => `<div class="card"><div class="tr">${av(t.name, t.photo_url, 'l')}<div style="flex:1"><b style="font-size:17px">${E(t.name)}</b><div class="mut">${t.pt_price ? M(t.pt_price) + ' / mashg\'ulot' : 'Shaxsiy trener'}</div></div></div><br><button data-t="${t.id}" data-n="${E(t.name)}">Vaqt tanlash</button></div>`).join('') || '<p class="mut">Murabbiylar hali kiritilmagan.</p>'}`);
  document.querySelectorAll('button[data-c]').forEach(b => b.onclick = () => confirm('Yozilish bekor qilinsinmi?') && act(async () => { await api('pt_cancel', { id: +b.dataset.c }); toast('Bekor qilindi'); pt(); }));
  document.querySelectorAll('button[data-t]').forEach(b => b.onclick = () => slotPicker(+b.dataset.t, b.dataset.n));
}
function slotPicker(tid, name) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(ME.today, i));
  const m = modal(`<h3 style="margin-top:0">${E(name)}</h3><div class="mut">Kunni tanlang</div><div class="chips" id="dd">${days.map(d => `<button data-d="${d}">${DAYS[new Date(d + 'T00:00:00Z').getUTCDay()].slice(0, 3)} ${d.slice(8)}</button>`).join('')}</div><div class="mut">Soatni tanlang</div><div class="chips" id="hh"><span class="mut">Avval kunni tanlang</span></div><br><button id="ok" disabled>Yozilish</button><br><br><button class="g" id="x">Yopish</button>`);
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
  const todayWd = new Date(ME.today + 'T00:00:00Z').getUTCDay();
  shell(`<h1>Dars jadvali</h1>${[1, 2, 3, 4, 5, 6, 0].filter(d => by[d]).map(d => `<div class="card" ${d === todayWd ? 'style="border-color:var(--ac)"' : ''}><div class="row" style="border:0;padding:0 0 4px"><b>${DAYS[d]}</b>${d === todayWd ? '<span class="b faol">bugun</span>' : ''}</div>${by[d].map(c => `<div class="row"><span><b style="color:var(--ac)">${E(c.time)}</b> &nbsp;${E(c.title)}</span><span class="mut">${E(c.trainer?.name)}</span></div>`).join('')}</div>`).join('') || '<p class="mut">Jadval hali kiritilmagan.</p>'}`);
}

async function me() {
  const [pays, vis] = await Promise.all([api('payments'), api('visits')]);
  shell(`<h1>Profil</h1><div class="card"><div class="tr">${av(ME.name, null, 'l')}<div><b style="font-size:18px">${E(ME.name)}</b><div class="mut">${E(ME.phone)}${ME.trainer ? '<br>Murabbiy: ' + E(ME.trainer) : ''}</div></div></div>${ME.debt ? `<p class="debt" style="margin-bottom:0">Qarz: ${M(ME.debt)}</p>` : ''}</div>
  <h3>To'lovlar</h3><div class="card">${pays.map(p => `<div class="row"><span>${DT(p.paid_at)}<br><span class="mut">${E(p.note)} · ${E(p.method)}</span></span><b>${M(p.amount)}</b></div>`).join('') || '<span class="mut">To\'lovlar yo\'q</span>'}</div>
  <h3>Tashriflar</h3><div class="card">${vis.slice(0, 12).map(v => `<div class="row"><span>${E(v.day)}</span><span class="mut">${v.src === 'bot' ? 'bot' : v.src === 'app' ? 'ilova' : 'zal'}</span></div>`).join('') || '<span class="mut">Tashriflar yo\'q</span>'}</div>
  <h3>Fikr bildirish</h3><textarea id="fb" rows="3" placeholder="Taklif yoki shikoyatingiz"></textarea><br><br><button id="sf" class="g">Yuborish</button><br><br><button id="lo" class="g">Chiqish</button>`);
  $('#sf').onclick = () => act(async () => { const t = $('#fb').value.trim(); if (!t) throw new Error('Matn yozing'); await api('feedback', { text: t }); $('#fb').value = ''; toast('Rahmat! Yuborildi 🙏'); });
  $('#lo').onclick = () => act(async () => { try { await api('logout'); } catch {} token = ''; localStorage.removeItem('gym-token'); ME = null; renderLogin(); });
}

// ---------- admin ----------
async function adm() {
  const [st, pl, tr, cls, kb] = await Promise.all([api('adm_stats'), api('adm_plans'), api('adm_trainers'), api('adm_classes'), api('adm_cash_boxes')]);
  shell(`<h1>Admin</h1>
  <div class="grid"><div class="tile"><b>${st.members}</b><span>A'zolar (faol ${st.active})</span></div><div class="tile"><b>${st.visits}</b><span>Bugun kelgan</span></div>
  <div class="tile"><b>${M(st.income)}</b><span>Bugungi kirim</span></div><div class="tile"><b class="debt">${M(st.debt_total)}</b><span>Qarz (${st.debtors} kishi)</span></div></div>
  <h3>Tariflar va narxlar</h3><div class="card">${pl.map(p => `<div class="row" data-p="${p.id}" style="cursor:pointer"><span>${p.active ? '🟢' : '⚪️'} <b>${E(p.name)}</b><br><span class="mut">${p.days} kun${p.visits ? ' · ' + p.visits + ' mashg.' : ''}</span></span><b>${M(p.price)}</b></div>`).join('')}
    <br><button class="g" id="np">➕ Yangi tarif</button></div>
  <h3>Murabbiylar</h3><div class="card">${tr.map(t => `<div class="row" data-t="${t.id}" style="cursor:pointer"><span>${t.active ? '🟢' : '⚪️'} <b>${E(t.name)}</b><br><span class="mut">${E(t.phone || '')}</span></span><b>${M(t.pt_price)}</b></div>`).join('') || '<span class="mut">Murabbiy yo\'q</span>'}
    <br><button class="g" id="nt">➕ Murabbiy qo'shish</button></div>
  <h3>Dars jadvali</h3><div class="card">${cls.map(c => `<div class="row" data-c="${c.id}" style="cursor:pointer"><span><b>${DAYS[c.weekday]} ${E(c.time)}</b><br><span class="mut">${E(c.title)}</span></span><span class="mut">✎</span></div>`).join('') || '<span class="mut">Jadval bo\'sh</span>'}<br><button class="g" id="nc">➕ Dars qo'shish</button></div>
  <h3>Kassa</h3><div class="card"><div class="row" style="border:0;padding:0"><span class="mut">Jami qoldiq</span><b>${M(kb.boxes.reduce((a, x) => a + Object.values(x.methods).reduce((c, v) => c + v, 0), 0))}</b></div><br><button id="ok2">🏦 Kassalar sahifasi</button></div>
  <h3>Turniket</h3><div class="card"><button id="gt">🚪 Turniket sozlamalari</button></div>
  <h3>Sozlama</h3><div class="card"><button class="g" id="nk">📞 Aloqa matnini o'zgartirish</button></div>
  <h3>A'zolar</h3><input id="mq" placeholder="Ism yoki telefon bo'yicha qidirish"><div id="ml" class="card" style="margin-top:10px"></div><button class="g" id="nm">➕ Yangi a'zo</button> <button class="g" id="arcv">🗄 Arxiv</button>`);
  const arcModal = () => act(async () => { const [ap, at, am] = await Promise.all([api('adm_plans', { archived: true }), api('adm_trainers', { archived: true }), api('adm_members', { q: '', archived: true })]); const row = (k, x, n) => `<div class="row"><span><b>${E(x.name)}</b><br><span class="mut">${n}</span></span><button class="g" data-r="${k}:${x.id}" style="width:auto">♻️</button></div>`; const m = modal(`<h3 style="margin-top:0">🗄 Arxiv</h3><h4>Tariflar</h4>${ap.map(x => row('plan', x, M(x.price))).join('') || '<span class="mut">Bo\'sh</span>'}<h4>Murabbiylar</h4>${at.map(x => row('trainer', x, E(x.phone || ''))).join('') || '<span class="mut">Bo\'sh</span>'}<h4>A'zolar</h4>${am.map(x => row('member', x, E(x.phone || ''))).join('') || '<span class="mut">Bo\'sh</span>'}<br><button class="g" id="x">Yopish</button>`); m.querySelector('#x').onclick = () => m.remove(); m.querySelectorAll('[data-r]').forEach(b => b.onclick = () => act(async () => { const [k, id] = b.dataset.r.split(':'); await api('adm_archive', { kind: k, id: +id, value: false }); m.remove(); toast('♻️ Arxivdan chiqarildi'); adm() })) });
  $('#arcv').onclick = () => arcModal();
  const form = (title, fields, onSave, onDel, extra = []) => {
    const m = modal(`<h3 style="margin-top:0">${title}</h3>${fields.map(f => f.type === 'check' ? `<label class="mut"><input type="checkbox" id="f_${f.k}" ${f.v ? 'checked' : ''} style="width:auto"> ${f.l}</label><br><br>` : `<div class="mut">${f.l}</div><input id="f_${f.k}" value="${E(f.v ?? '')}" ${f.num ? 'inputmode="numeric"' : ''}><br><br>`).join('')}<button id="sv">Saqlash</button><br><br>${extra.map((e, i) => `<button class="g" data-ex="${i}">${e.t}</button><br><br>`).join('')}${onDel ? '<button class="g" id="dl" style="color:var(--bad)">🗑 O\'chirish</button><br><br>' : ''}<button class="g" id="x">Yopish</button>`);
    m.querySelector('#x').onclick = () => m.remove();
    m.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => act(async () => { await extra[b.dataset.ex].f(); m.remove(); (window.__ref || adm)(); }));
    if (onDel) m.querySelector('#dl').onclick = () => confirm('Rostdan o\'chirilsinmi?') && act(async () => { await onDel(); m.remove(); toast('🗑 O\'chirildi'); (window.__ref || adm)(); });
    m.querySelector('#sv').onclick = () => act(async () => { const o = {}; fields.forEach(f => { const e = m.querySelector('#f_' + f.k); o[f.k] = f.type === 'check' ? e.checked : e.value.trim(); }); await onSave(o); m.remove(); toast('✅ Saqlandi'); (window.__ref || adm)(); });
  };
  const planForm = p => form(p ? 'Tarifni tahrirlash' : 'Yangi tarif', [{ k: 'name', l: 'Nomi', v: p?.name }, { k: 'price', l: "Narxi (so'm)", v: p?.price, num: 1 }, { k: 'days', l: 'Necha kun', v: p?.days ?? 30, num: 1 }, { k: 'visits', l: "Mashg'ulot soni (bo'sh = cheksiz)", v: p?.visits ?? '', num: 1 }, { k: 'active', l: 'Faol', type: 'check', v: p ? p.active : true }], o => api('adm_plan_save', { ...o, id: p?.id }), p && (() => api('adm_plan_del', { id: p.id })), p ? [{ t: '🗄 Arxivga olish', f: () => api('adm_archive', { kind: 'plan', id: p.id, value: true }) }] : []);
  const trForm = t => form(t ? 'Murabbiyni tahrirlash' : 'Yangi murabbiy', [{ k: 'name', l: 'Ism', v: t?.name }, { k: 'phone', l: 'Telefon', v: t?.phone ?? '' }, { k: 'pt_price', l: "PT narxi (so'm)", v: t?.pt_price ?? 0, num: 1 }, { k: 'active', l: 'Faol', type: 'check', v: t ? t.active : true }], o => api('adm_trainer_save', { ...o, id: t?.id }), t && (() => api('adm_trainer_del', { id: t.id })), t ? [{ t: '🗄 Arxivga olish', f: () => api('adm_archive', { kind: 'trainer', id: t.id, value: true }) }] : []);
  document.querySelectorAll('[data-p]').forEach(r => r.onclick = () => planForm(pl.find(x => x.id == r.dataset.p)));
  document.querySelectorAll('[data-t]').forEach(r => r.onclick = () => trForm(tr.find(x => x.id == r.dataset.t)));
  $('#np').onclick = () => planForm(null); $('#nt').onclick = () => trForm(null);
  const clsForm = c => form(c ? 'Darsni tahrirlash' : 'Yangi dars', [{ k: 'title', l: 'Nomi', v: c?.title }, { k: 'weekday', l: 'Hafta kuni (0=Yakshanba, 1=Dushanba … 6=Shanba)', v: c?.weekday ?? 1, num: 1 }, { k: 'time', l: 'Vaqti (SS:DD)', v: c?.time ?? '18:00' }, { k: 'capacity', l: "Sig'im (ixtiyoriy)", v: c?.capacity ?? '', num: 1 }, { k: 'trainer_id', l: 'Murabbiy raqami (ixtiyoriy): ' + tr.map(t => t.id + '=' + t.name).join(', '), v: c?.trainer_id ?? '', num: 1 }], o => api('adm_class_save', { ...o, id: c?.id }), c && (() => api('adm_class_del', { id: c.id })));
  document.querySelectorAll('[data-c]').forEach(r => r.onclick = () => clsForm(cls.find(x => x.id == r.dataset.c)));
  $('#nc').onclick = () => clsForm(null);
  const SEL = 'width:100%;padding:14px;border-radius:14px;background:#0f1218;color:#fff;border:1px solid var(--line)';
  const cashForm = (kind, bid) => {
    const types = window.__kb.types.filter(t => t.kind === kind); let mem = null;
    const m = modal(`<h3 style="margin-top:0">${kind === 'in' ? '💰 Kirim' : '💸 Chiqim'}</h3><div class="mut">Kassa</div><select id="cb" style="${SEL}">${window.__kb.boxes.filter(x => !x.frozen).map(x => `<option value="${x.id}" ${x.id == bid ? 'selected' : ''}>${E(x.name)}</option>`).join('')}</select><br><br>
      <div class="mut">Turi</div><select id="ct" style="${SEL}">${types.map(t => `<option value="${t.id}" data-s="${t.subtype}">${E(t.name)}</option>`).join('')}</select><br><br>
      <div id="cmw"><div class="mut">A'zo (qidiring)</div><input id="cmq" placeholder="Ism yoki telefon"><div id="cml" class="card" style="margin:8px 0"></div><b id="cmn"></b><br><br></div>
      <div class="mut">Summa (so'm)</div><input id="ca" inputmode="numeric"><br><br><div class="mut">To'lov usuli</div><select id="cm" style="${SEL}">${window.__kb.methods.map(x => `<option>${E(x)}</option>`).join('')}</select><br><br>
      <div class="mut">Izoh</div><input id="cc"><br><br><button id="sv">Tasdiqlash</button><br><br><button class="g" id="x">Bekor</button>`);
    const sync = () => { m.querySelector('#cmw').style.display = m.querySelector('#ct option:checked')?.dataset.s === 'member' ? '' : 'none'; }; m.querySelector('#ct').onchange = sync; sync();
    let t1; m.querySelector('#cmq').oninput = () => { clearTimeout(t1); t1 = setTimeout(() => act(async () => { const r = await api('adm_members', { q: m.querySelector('#cmq').value }); const l = m.querySelector('#cml'); l.innerHTML = r.slice(0, 6).map(x => `<div class="row" data-id="${x.id}" data-n="${E(x.name)}" style="cursor:pointer"><span>${E(x.name)}</span><span class="mut">${E(x.phone || '')}</span></div>`).join('') || '<span class="mut">Topilmadi</span>'; l.querySelectorAll('[data-id]').forEach(e => e.onclick = () => { mem = e.dataset.id; m.querySelector('#cmn').textContent = '✔ ' + e.dataset.n; l.innerHTML = ''; }); }), 300); };
    m.querySelector('#x').onclick = () => m.remove();
    m.querySelector('#sv').onclick = () => act(async () => { const o = { kind, cashbox_id: m.querySelector('#cb').value, type_id: m.querySelector('#ct').value, method: m.querySelector('#cm').value, amount: m.querySelector('#ca').value.trim(), comment: m.querySelector('#cc').value.trim(), member_id: m.querySelector('#cmw').style.display === 'none' ? null : mem }; const r = await api('adm_cash_pay', o); m.remove(); toast(r.applied_to_debt ? '✅ Qarzga ' + M(r.applied_to_debt) + ' yo\'naltirildi' : '✅ Kassaga yozildi'); (window.__ref || adm)(); });
  };
  const moveForm = (bid, meth) => { const act_ = window.__kb.boxes.filter(x => !x.frozen);
    const m = modal(`<h3 style="margin-top:0">🔁 Kassalar orasida ko'chirish</h3><div class="mut">Qaysi kassadan</div><select id="mf" style="${SEL}">${act_.map(x => `<option value="${x.id}" ${x.id == bid ? 'selected' : ''}>${E(x.name)}</option>`).join('')}</select><br><br><div class="mut">Qaysi kassaga</div><select id="mt" style="${SEL}">${act_.map(x => `<option value="${x.id}" ${x.id != bid ? 'selected' : ''}>${E(x.name)}</option>`).join('')}</select><br><br>
      <div class="mut">To'lov usuli</div><select id="mm" style="${SEL}">${window.__kb.methods.map(x => `<option ${x === meth ? 'selected' : ''}>${E(x)}</option>`).join('')}</select><br><br><div class="mut">Summa</div><input id="ma" inputmode="numeric"><br><br><div class="mut">Izoh</div><input id="mc"><br><br><button id="sv">Ko'chirish</button><br><br><button class="g" id="x">Bekor</button>`);
    m.querySelector('#x').onclick = () => m.remove();
    m.querySelector('#sv').onclick = () => act(async () => { await api('adm_cash_transfer', { from: m.querySelector('#mf').value, to: m.querySelector('#mt').value, method: m.querySelector('#mm').value, amount: m.querySelector('#ma').value.trim(), comment: m.querySelector('#mc').value.trim() }); m.remove(); toast('✅ Ko\'chirildi'); (window.__ref || adm)(); });
  };
  window.__kb = kb; window.__ref = null; window.__kf = { cashForm, moveForm, form };
  $('#ok2').onclick = () => kassaPage();
  $('#gt').onclick = () => act(async () => {
    const g = await api('adm_gate_info');
    const m = modal(`<h3 style="margin-top:0">🚪 Turniket</h3><p class="mut">Qurilma a'zoning QR kodini serverga yuboradi; abonement faol bo'lsa eshik ochiladi va tashrif yoziladi.</p>
      <div class="mut">Holat</div><p>${g.has_key ? '🟢 Kalit yaratilgan' : '⚪️ Kalit yo\'q — qurilma o\'tkaza olmaydi'} · bugun turniketdan: <b>${g.today}</b></p>
      <div class="mut">Qurilma manzili</div><input readonly value="${E(g.url || 'Manzil sozlanmagan')}" onclick="this.select()"><br><br>
      <button id="gk">${g.has_key ? '🔄 Yangi kalit yaratish' : '🔑 Kalit yaratish'}</button><div id="gkv"></div>
      <h4>So'nggi turniket kirishlari</h4>${g.recent.map(x => `<div class="row"><span>${E(x.member?.name || '')}</span><span class="mut">${E(new Date(x.at).toLocaleString('uz', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' }))}</span></div>`).join('') || '<span class="mut">Hali kirish yo\'q</span>'}<br><button class="g" id="x">Yopish</button>`);
    m.querySelector('#x').onclick = () => m.remove();
    m.querySelector('#gk').onclick = () => (!g.has_key || confirm('Eski kalit ishlamay qoladi, qurilmani qayta sozlash kerak. Davom etasizmi?')) && act(async () => { const r = await api('adm_gate_key'); if (r.error) throw new Error(r.error); m.querySelector('#gkv').innerHTML = `<p class="mut">Yangi kalit (faqat hozir ko'rinadi, qurilmaga kiriting):</p><input readonly value="${E(r.key)}" onclick="this.select()">`; });
  });
  $('#nk').onclick = async () => { const i = await api('info'); form('Aloqa matni', [{ k: 'text', l: 'Matn (a\'zolar ko\'radi)', v: i.contact }], o => api('adm_contact_save', o)); };
  $('#nm').onclick = () => form("Yangi a'zo", [{ k: 'name', l: 'Ism' }, { k: 'phone', l: 'Telefon' }], o => api('adm_member_add', o));
  const memberModal = id => act(async () => {
    const [x, plans] = [await api('adm_member_get', { id }), pl.filter(p => p.active)];
    const m = modal(`<h3 style="margin-top:0">${E(x.name)}</h3><div class="mut">${E(x.plan_name || 'Abonement yo\'q')}${x.end_date ? ' → ' + E(x.end_date) : ''}${x.has_tg ? ' · ✈️ bot' : ''}</div>
      ${x.debt ? `<p class="debt">Qarz: ${M(x.debt)}</p>` : ''}
      <h3>Abonement sotish</h3><select id="sp" style="width:100%;padding:14px;border-radius:14px;background:#0f1218;color:#fff;border:1px solid var(--line)">${plans.map(p => `<option value="${p.id}" data-pr="${p.price}">${E(p.name)} — ${M(p.price)}</option>`).join('')}</select><br><br>
      <div class="mut">Kelishilgan narx (bo'sh = tarif narxi)</div><input id="spr" inputmode="numeric"><br><br><div class="mut">Hozir to'landi (bo'sh = to'liq)</div><input id="spd" inputmode="numeric"><br><br>
      <select id="sm" style="width:100%;padding:14px;border-radius:14px;background:#0f1218;color:#fff;border:1px solid var(--line)"><option>naqd</option><option>karta</option><option>click/payme</option><option>o'tkazma</option></select><br><br><button id="sell">Sotish</button>
      ${x.debt ? `<h3>Qarzni olish</h3><input id="dp" inputmode="numeric" value="${x.debt}"><br><br><button id="pay" class="ok">Qarz to'lovini qabul qilish</button>` : ''}
      <h3>Ma'lumotlarni tahrirlash</h3><div class="mut">Ism</div><input id="en" value="${E(x.name)}"><br><br><div class="mut">Telefon</div><input id="ep" value="${E(x.phone || '')}"><br><br><div class="mut">Tug'ilgan sana (YYYY-OO-KK)</div><input id="eb" value="${E(x.birth || '')}"><br><br><div class="mut">Murabbiy raqami: ${tr.map(t => t.id + '=' + t.name).join(', ')}</div><input id="et" inputmode="numeric" value="${x.trainer_id ?? ''}"><br><br><div class="mut">Izoh</div><input id="eo" value="${E(x.note || '')}"><br><br>
      <button id="es" class="g">Saqlash</button><br><br><button id="ea" class="g">🗄 Arxivga olish</button><br><br><button id="ed" class="g" style="color:var(--bad)">🗑 A'zoni o'chirish</button><br><br><button id="xx" class="g">Yopish</button>`);
    const done = msg => { m.remove(); toast(msg); adm(); };
    m.querySelector('#xx').onclick = () => m.remove();
    m.querySelector('#sell').onclick = () => act(async () => { const r = await api('adm_sell', { member_id: id, plan_id: +m.querySelector('#sp').value, price: m.querySelector('#spr').value.trim(), paid: m.querySelector('#spd').value.trim(), method: m.querySelector('#sm').value }); if (r.error) throw new Error(r.error); done('✅ Sotildi: ' + (r.end || '')); });
    m.querySelector('#pay')?.addEventListener('click', () => act(async () => { await api('adm_pay_debt', { member_id: id, amount: m.querySelector('#dp').value, method: m.querySelector('#sm').value }); done('✅ Qarz to\'lovi qabul qilindi'); }));
    m.querySelector('#es').onclick = () => act(async () => { await api('adm_member_save', { id, name: m.querySelector('#en').value, phone: m.querySelector('#ep').value, birth: m.querySelector('#eb').value, trainer_id: m.querySelector('#et').value, note: m.querySelector('#eo').value }); done('✅ Saqlandi'); });
    m.querySelector('#ea').onclick = () => act(async () => { await api('adm_archive', { kind: 'member', id, value: true }); done('🗄 Arxivga olindi'); });
    m.querySelector('#ed').onclick = () => confirm('A\'zo va uning barcha ma\'lumotlari o\'chiriladi. Davom etasizmi?') && act(async () => { await api('adm_member_del', { id }); done('🗑 O\'chirildi'); });
  });
  const load = () => act(async () => { const r = await api('adm_members', { q: $('#mq').value }); $('#ml').innerHTML = r.map((x, i) => `<div class="row" data-m="${x.id}" style="cursor:pointer;gap:10px"><span class="mut" style="min-width:24px;text-align:center">${i + 1}</span><span style="flex:1;min-width:0"><b>${E(x.name)}</b><br><span class="mut">${E(x.phone || '')}</span><br><span class="mut">${E(x.plan_name || 'abonement yo\'q')}${x.end_date ? ' · ' + E(String(x.end_date).slice(0, 10).split('-').reverse().join('.')) + ' gacha' : ''}</span></span>${badge(x.status || 'yangi')}</div>`).join('') || '<span class="mut">Topilmadi</span>'; $('#ml').querySelectorAll('[data-m]').forEach(r => r.onclick = () => memberModal(+r.dataset.m)); });
  let t0; $('#mq').oninput = () => { clearTimeout(t0); t0 = setTimeout(load, 300); }; load();
}

// ---------- Kassalar sahifasi (Edutizim uslubi) ----------
let KS = { cb: null, st: 'active', tab: 'tx', from: '', to: '', kind: '', meth: '' };
async function kassaPage() {
  const kb = await api('adm_cash_boxes'); window.__kb = kb; window.__ref = kassaPage;
  const list = kb.boxes.filter(x => KS.st === 'all' || (KS.st === 'frozen' ? x.frozen : !x.frozen));
  const sel = kb.boxes.find(x => x.id == KS.cb) || list[0] || kb.boxes[0];
  KS.cb = sel?.id;
  const tot = x => Object.values(x.methods).reduce((a, v) => a + v, 0);
  const d = await api('adm_cash_list', { cashbox_id: sel.id, from: KS.from, to: KS.to });
  let rows = d.tx.filter(x => (!KS.kind || x.kind === KS.kind) && (!KS.meth || x.method === KS.meth));
  const inn = rows.filter(x => x.kind === 'in' && !x.is_transfer).reduce((a, x) => a + x.amount, 0), out = rows.filter(x => x.kind === 'out' && !x.is_transfer).reduce((a, x) => a + x.amount, 0);
  const F = 'padding:10px;border-radius:12px;background:#fff;color:#1f2937;border:1px solid var(--line);width:100%;min-width:0;box-sizing:border-box;font-size:14px';
  const chip = (v, t) => `<button class="${KS.st === v ? '' : 'g'}" data-st="${v}" style="${KS.st === v ? 'background:#2f6fed;box-shadow:none;' : ''}padding:10px 4px;flex:1;width:auto;min-width:0">${t}</button>`;
  shell(`<div class="row" style="border:0"><h1 style="margin:0">Kassalar</h1><button class="g" id="kb" style="flex:none;width:auto;padding:8px 14px">← Admin</button></div>
  <button id="kn" style="margin:12px 0;background:#2f6fed">+ Yangi kassa qo'shish</button>
  <div style="display:flex;gap:8px;margin-bottom:12px">${chip('active', 'Aktiv')}${chip('frozen', 'Muzlatilgan')}${chip('all', 'Hammasi')}</div>
  <div style="display:flex;gap:10px;overflow-x:auto;padding-bottom:6px">${list.map(x => `<div class="card" data-b="${x.id}" style="min-width:230px;flex:none;cursor:pointer;margin-bottom:0;${x.id == sel.id ? 'border-color:#2f6fed;box-shadow:0 0 0 2px #2f6fed55' : ''}${x.frozen ? ';opacity:.6' : ''}"><div class="mut">${E(x.name)}${x.frozen ? ' ❄️' : ''}</div><b style="font-size:24px">${M(tot(x))}</b></div>`).join('')}</div>
  <div class="card" style="margin-top:10px"><div class="row" style="border:0;padding:0 0 10px"><b>${E(sel.name)}</b><b>${M(tot(sel))}</b></div>
    <div style="display:flex;gap:6px"><button class="ok" id="ki" style="flex:1;width:auto;min-width:0;padding:12px 4px">Kirim</button><button id="ko" style="flex:1;background:var(--bad);width:auto;min-width:0;padding:12px 4px">Chiqim</button><button id="km" style="flex:1;background:#2f6fed;width:auto;min-width:0;padding:12px 4px">Ko'chirish</button><button class="g" id="kx" style="flex:none;width:48px;padding:12px 0">⋯</button></div></div>
  <div style="display:flex;gap:10px;overflow-x:auto;padding:10px 0">${kb.methods.map(n => `<div class="card" style="min-width:150px;flex:none"><div class="mut">${E(n)}</div><b>${M(sel.methods[n])}</b><br><a class="mut" data-mv="${E(n)}" style="color:#6ea0ff;cursor:pointer;font-size:13px">Ko'chirish</a></div>`).join('')}</div>
  <div class="card"><div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px"><div><div class="mut">Dan</div><input id="ff" type="date" value="${KS.from}" style="${F}"></div><div><div class="mut">Gacha</div><input id="ft" type="date" value="${KS.to}" style="${F}"></div>
    <div><div class="mut">Tranzaksiya</div><select id="fk" style="${F}"><option value="">Hammasi</option><option value="in" ${KS.kind === 'in' ? 'selected' : ''}>Kirim</option><option value="out" ${KS.kind === 'out' ? 'selected' : ''}>Chiqim</option></select></div>
    <div><div class="mut">To'lov turi</div><select id="fm" style="${F}"><option value="">Hammasi</option>${kb.methods.map(n => `<option ${KS.meth === n ? 'selected' : ''}>${E(n)}</option>`).join('')}</select></div></div></div>
  <div style="display:flex;gap:8px;margin:14px 0"><button class="${KS.tab === 'tx' ? '' : 'g'}" data-tab="tx" style="${KS.tab === 'tx' ? 'background:#2f6fed;box-shadow:none;' : ''}flex:1;width:auto;min-width:0">Tranzaksiya</button><button class="${KS.tab === 'online' ? '' : 'g'}" data-tab="online" style="${KS.tab === 'online' ? 'background:#2f6fed;box-shadow:none;' : ''}flex:1;width:auto;min-width:0">Ilova orqali to'lov</button></div>
  ${KS.tab === 'tx' ? `<div class="row"><span style="color:var(--ok)"><b>Kirim ${M(inn)}</b></span><span style="color:var(--bad)"><b>Chiqim ${M(out)}</b></span></div><div class="card">${rows.map((x, i) => `<div class="row"><span><span class="mut">${i + 1}.</span> <b>${E(x.type_name || '')}</b>${x.member ? ' · ' + E(x.member) : ''}<br><span class="mut">${E(String(x.ts).slice(0, 16).replace('T', ' '))} · ${E(x.method)}${x.comment ? ' · ' + E(x.comment) : ''}</span></span><span style="text-align:right;color:${x.kind === 'in' ? 'var(--ok)' : 'var(--bad)'}"><b>${x.kind === 'in' ? '+' : '−'}${M(x.amount)}</b>${x.src === 'tx' ? `<br><a data-x="${x.src_id}" style="color:var(--bad);cursor:pointer;font-size:13px">↩️ bekor</a>` : ''}</span></div>`).join('') || '<span class="mut">Tranzaksiya yo\'q</span>'}</div>`
  : `<div class="card">${d.online.map((x, i) => `<div class="row"><span><span class="mut">${i + 1}.</span> <b>${E(x.member || '—')}</b><br><span class="mut">${E(String(x.paid_at || x.created_at).slice(0, 16).replace('T', ' '))} · ${E(x.provider)}</span></span><span style="text-align:right"><b>${M(x.amount)}</b><br><span class="mut">${x.status === 'paid' ? '✅ to\'langan' : x.status === 'pending' ? '⏳ kutilmoqda' : '❌ bekor'}</span></span></div>`).join('') || '<span class="mut">Onlayn to\'lovlar yo\'q</span>'}</div>`}`);
  document.body.classList.add('kl');
  const again = () => kassaPage();
  const K = window.__kf;
  $('#kb').onclick = () => { tab = 'adm'; render(); };
  $('#kn').onclick = () => K.form('Yangi kassa', [{ k: 'name', l: 'Nomi' }], o => api('adm_box_save', o));
  document.querySelectorAll('[data-st]').forEach(e => e.onclick = () => { KS.st = e.dataset.st; again(); });
  document.querySelectorAll('[data-b]').forEach(e => e.onclick = () => { KS.cb = +e.dataset.b; again(); });
  document.querySelectorAll('[data-tab]').forEach(e => e.onclick = () => { KS.tab = e.dataset.tab; again(); });
  document.querySelectorAll('[data-x]').forEach(a => a.onclick = () => confirm('Bu amal bekor qilinsinmi?') && act(async () => { await api('adm_cash_cancel', { id: a.dataset.x }); toast('↩️ Bekor qilindi'); again(); }));
  for (const [id, k] of [['ff', 'from'], ['ft', 'to'], ['fk', 'kind'], ['fm', 'meth']]) $('#' + id).onchange = e => { KS[k] = e.target.value; again(); };
  $('#ki').onclick = () => K.cashForm('in', sel.id); $('#ko').onclick = () => K.cashForm('out', sel.id); $('#km').onclick = () => K.moveForm(sel.id);
  document.querySelectorAll('[data-mv]').forEach(a => a.onclick = () => K.moveForm(sel.id, a.dataset.mv));
  $('#kx').onclick = () => K.form('Kassa: ' + sel.name, [{ k: 'name', l: 'Nomi', v: sel.name }], o => api('adm_box_save', { id: sel.id, name: o.name }), null, [{ t: sel.frozen ? '☀️ Faollashtirish' : '❄️ Muzlatish', f: () => api('adm_box_save', { id: sel.id, frozen: !sel.frozen }) }]);
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
token ? start() : renderLogin();
})();
