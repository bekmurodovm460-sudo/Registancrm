import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const { SUPABASE_URL, SUPABASE_KEY } = window.GYM_CONFIG;
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gym-auth' } });
const $ = s => document.querySelector(s);
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const M = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const DAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const L = t => t ? new Date(t).toLocaleString('uz', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' }) : '—';
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
function toast(t) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', 3200) }
const q = async p => { const { data, error } = await p; if (error) throw new Error(error.message); return data };
const act = async f => { try { await f() } catch (e) { toast('⚠️ ' + e.message) } };
const fn = async (action, body = {}) => { const { data, error } = await sb.functions.invoke('gym-admin', { body: { action, ...body } }); if (error) { let m = error.message; try { m = (await error.context.json()).error || m } catch {} throw new Error(m) } if (data?.error) throw new Error(data.error); return data };
const val = (m, n) => m.querySelector('[name=' + n + ']').value;
const num = v => v === '' || v == null ? null : Number(v);
function modal(html) { const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = '<div>' + html + '</div>'; m.onclick = e => { if (e.target === m) m.remove() }; document.body.appendChild(m); return m }
const refresh = () => pages[(location.hash.slice(1) || 'dash')]?.();
const normPhone = p => { const d = String(p || '').replace(/\D/g, ''); return d ? '+' + (d.length === 9 ? '998' + d : d) : null };

let ME = null, plans = [];
const loadPlans = async () => plans = await q(sb.from('gym_plans').select('*').eq('active', true).eq('archived', false).order('price'));
const planOpts = () => plans.map(p => `<option value="${p.id}">${E(p.name)} — ${M(p.price)}</option>`).join('');
const METHODS = ['naqd', 'karta', 'click/payme', 'o\'tkazma'];
const methOpts = () => METHODS.map(x => `<option>${x}</option>`).join('');

// ---------- Auth ----------
let signup = false;
$('#bup').onclick = e => { e.preventDefault(); signup = !signup; $('#bin').textContent = signup ? "Ro'yxatdan o'tish" : 'Kirish'; $('#bup').textContent = signup ? 'Hisobim bor — kirish' : "Yangi xodim — ro'yxatdan o'tish" };
$('#bin').onclick = async () => {
  $('#lerr').textContent = '';
  const c = { email: $('#em').value.trim(), password: $('#pw').value };
  const { error, data } = signup ? await sb.auth.signUp(c) : await sb.auth.signInWithPassword(c);
  if (error) return $('#lerr').textContent = error.message;
  if (signup && !data.session) return $('#lerr').textContent = 'Emailingizga tasdiqlash xati yuborildi. Tasdiqlab, kiring.';
  start();
};
$('#pw').onkeydown = e => e.key === 'Enter' && $('#bin').click();
async function start() {
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  ME = await q(sb.rpc('gym_claim_staff'));
  $('#login').style.display = 'none'; $('#app').style.display = 'block';
  if (ME.role === 'pending') { $('#nav').innerHTML = '<h1>🏋️ Sport Zal</h1><a id="lo">🚪 Chiqish</a>'; $('#lo').onclick = logout; $('#main').innerHTML = '<h2>Kutilmoqda</h2><p>Hisobingiz yaratildi. Administrator rol bergach, tizimdan foydalana olasiz.</p>'; return }
  const tabs = [['dash', '📊 Boshqaruv'], ['kassa', '💵 Kassa', 'k'], ['cash', '🏦 Kassalar', 'k'], ['report', '📈 Hisobot', 'k'], ['debts', '⚠️ Qarzdorlar', 'k'], ['members', "👤 A'zolar"], ['visits', '✅ Davomat', 'k'], ['payments', "💰 To'lovlar", 'k'], ['pt', '🏋️ Murabbiylar'], ['plans', '💳 Tariflar', 'k'], ['classes', '📅 Jadval'], ['broadcast', '📢 Xabar', 'k'], ['settings', '⚙️ Sozlamalar', 'a']];
  const ok = t => !t[2] || (t[2] === 'a' ? ME.role === 'admin' : ME.role !== 'trainer');
  $('#nav').innerHTML = '<h1>🏋️ ' + E(window.GYM_CONFIG.GYM_NAME) + '</h1>' + tabs.filter(ok).map(t => `<a data-p="${t[0]}">${t[1]}</a>`).join('') + '<a id="lo" style="margin-top:auto">🚪 Chiqish</a>';
  $('#lo').onclick = logout;
  document.querySelectorAll('nav a[data-p]').forEach(a => a.onclick = () => go(a.dataset.p));
  go(location.hash.slice(1) || 'dash');
}
async function logout() { await sb.auth.signOut(); location.reload() }
function go(p) { document.body.classList.add('kl'); if (!pages[p]) p = 'dash'; location.hash = p; document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.dataset.p === p)); act(pages[p]) }

// ---------- A'zo tanlash ----------
function pickMember(cb, onlyDebt) {
  const m = modal(`<h3>A'zoni tanlang</h3><input name="s" placeholder="Ism yoki telefon" autofocus><div class="pick" id="pl"></div>`);
  let t; const load = async () => {
    const s = val(m, 's').trim().replace(/[%,()]/g, '');
    let r = sb.from(onlyDebt ? 'gym_debts_v' : 'gym_members_v').select(onlyDebt ? 'member_id,name,phone,debt' : 'id,name,phone,status').limit(8);
    if (s) r = r.or(`name.ilike.%${s}%,phone.ilike.%${s}%`);
    const d = await q(r); m.querySelector('#pl').innerHTML = d.map(x => `<div data-id="${x.id ?? x.member_id}">${E(x.name)} <span class="mut">${E(x.phone)}</span>${x.debt ? ` <span class="debt">${M(x.debt)}</span>` : ''}</div>`).join('') || '<div class="mut">Topilmadi</div>';
    m.querySelectorAll('.pick div[data-id]').forEach(el => el.onclick = () => { m.remove(); cb(+el.dataset.id) });
  };
  m.querySelector('[name=s]').oninput = () => { clearTimeout(t); t = setTimeout(() => act(load), 250) }; act(load);
}

// ---------- To'lov qabul qilish (kassa) ----------
async function sellModal(id) {
  await loadPlans();
  const mem = await q(sb.from('gym_members_v').select('*').eq('id', id).single());
  const m = modal(`<h3>Abonement sotish — ${E(mem.name)}</h3>
  <label>Tarif</label><select name="plan">${planOpts()}</select>
  <label>Kelishilgan narx (chegirma uchun o'zgartiring)</label><input name="price" type="number">
  <label>Hozir to'lanadi (qolgani qarz bo'ladi)</label><input name="paid" type="number">
  <label>To'lov usuli</label><select name="meth">${methOpts()}</select>
  <p id="sm" class="mut"></p><button id="ok" class="ok">Qabul qilish</button>`);
  const sync = () => { const p = plans.find(x => x.id == val(m, 'plan')); m.querySelector('[name=price]').value = p.price; m.querySelector('[name=paid]').value = p.price; upd() };
  const upd = () => { const d = num(val(m, 'price')) - num(val(m, 'paid')); m.querySelector('#sm').innerHTML = d > 0 ? `Qarz bo'ladi: <b class="debt">${M(d)}</b>` : '' };
  m.querySelector('[name=plan]').onchange = sync; m.querySelector('[name=price]').oninput = upd; m.querySelector('[name=paid]').oninput = upd; sync();
  m.querySelector('#ok').onclick = () => act(async () => {
    const r = await q(sb.rpc('gym_sell', { p_member: id, p_plan: +val(m, 'plan'), p_method: val(m, 'meth'), p_amount: num(val(m, 'paid')), p_price: num(val(m, 'price')) }));
    toast(`Faollashtirildi: ${r.end} gacha${r.debt ? ' · qarz ' + M(r.debt) : ''}`); m.remove(); refresh();
  });
}
async function debtModal(id) {
  const [mem, subs] = await Promise.all([q(sb.from('gym_members').select('name').eq('id', id).single()), q(sb.from('gym_subs_v').select('*').eq('member_id', id).gt('debt', 0).order('id'))]);
  const total = subs.reduce((a, x) => a + x.debt, 0);
  const m = modal(`<h3>Qarzni to'lash — ${E(mem.name)}</h3><p>Jami qarz: <b class="debt">${M(total)}</b></p>${subs.map(s => `<div class="mut">${E(s.plan_name)} (${s.start_date}): ${M(s.debt)}</div>`).join('')}
  <label>Summa</label><input name="a" type="number" value="${total}"><label>Usul</label><select name="meth">${methOpts()}</select><br><br><button id="ok" class="ok">Qabul qilish</button>`);
  m.querySelector('#ok').onclick = () => act(async () => { const r = await q(sb.rpc('gym_pay_debt', { p_member: id, p_amount: num(val(m, 'a')), p_method: val(m, 'meth') })); toast(`Qabul qilindi. Qolgan qarz: ${M(r.debt_left)}`); m.remove(); refresh() });
}
async function cashModal(kind, member) {
  const [types, methods, boxes] = await Promise.all([q(sb.from('gym_tx_types').select('*').eq('kind', kind).order('id')), q(sb.from('gym_methods').select('name').order('id')), q(sb.from('gym_cashboxes').select('*').eq('frozen', false).order('id'))]);
  let mem = member || null;
  const m = modal(`<h3>${kind === 'in' ? '💰 Kassaga kirim' : '💸 Kassadan chiqim'}</h3><label>Turi</label><select name="t">${types.map(t => `<option value="${t.id}" data-s="${t.subtype}">${E(t.name)}</option>`).join('')}</select>
  <div id="mw"><label>A'zo (ixtiyoriy)</label><div class="row"><span id="mn">${mem ? E(mem.name) : '—'}</span><button class="g s" id="mp" type="button">Tanlash</button></div></div>
  <label>Summa (masalan 350000 yoki 350k)</label><input name="a"><label>To'lov usuli</label><select name="meth">${methods.map(x => `<option value="${E(x.name)}">${E(x.name)}</option>`).join('')}</select>
  ${boxes.length > 1 ? `<label>Kassa</label><select name="b">${boxes.map(b => `<option value="${b.id}" ${String(b.id) === sessionStorage.cb ? 'selected' : ''}>${E(b.name)}</option>`).join('')}</select>` : ''}
  <label>Izoh</label><input name="n"><br><br><button id="ok">Tasdiqlash va yozish</button>`);
  const sync = () => { m.querySelector('#mw').style.display = m.querySelector('[name=t] option:checked').dataset.s === 'member' ? '' : 'none' }; m.querySelector('[name=t]').onchange = sync; sync();
  m.querySelector('#mp').onclick = () => pickMember(id => q(sb.from('gym_members').select('id,name').eq('id', id).single()).then(x => { mem = x; m.querySelector('#mn').textContent = x.name }));
  m.querySelector('#ok').onclick = () => act(async () => {
    const raw = val(m, 'a').toLowerCase().replace(/\s/g, '').replace(',', '.'), mt = raw.match(/^(\d+(?:\.\d+)?)(k|ming|m|mln)?$/); if (!mt) throw new Error('Summa noto\'g\'ri');
    const amt = Math.round(parseFloat(mt[1]) * (mt[2] === 'k' || mt[2] === 'ming' ? 1e3 : mt[2] ? 1e6 : 1));
    const r = await q(sb.rpc('gym_cash_pay', { p_kind: kind, p_cashbox: +(m.querySelector('[name=b]')?.value || boxes[0].id), p_type: +val(m, 't'), p_method: val(m, 'meth'), p_amount: amt, p_member: m.querySelector('[name=t] option:checked').dataset.s === 'member' && mem ? mem.id : null, p_comment: val(m, 'n') || null, p_by_name: ME.name || null }));
    m.remove(); toast(r.applied_to_debt ? `Qarzga ${M(r.applied_to_debt)} yo'naltirildi` + (r.recorded ? `, kassaga ${M(r.recorded)}` : '') : '✅ Kassaga yozildi'); refresh();
  });
}
function expenseModal() { cashModal('out'); }
function _oldExpenseModal() {
  const m = modal(`<h3>Chiqim</h3><label>Summa</label><input name="a" type="number"><label>Turi</label><select name="c">${['ijara', 'maosh', 'kommunal', 'jihoz', 'reklama', 'boshqa'].map(x => `<option>${x}</option>`).join('')}</select><label>Usul</label><select name="meth">${methOpts()}</select><label>Izoh</label><input name="n"><br><br><button id="ok">Saqlash</button>`);
  m.querySelector('#ok').onclick = () => act(async () => { await q(sb.from('gym_expenses').insert({ amount: num(val(m, 'a')), category: val(m, 'c'), method: val(m, 'meth'), note: val(m, 'n') || null })); m.remove(); refresh() });
}
function inkModal() {
  const m = modal(`<h3>Bankka topshirish (inkassa)</h3><label>Summa (naqd)</label><input name="a" type="number"><label>Sana</label><input name="d" type="date" value="${today()}"><label>Izoh</label><input name="n"><p class="mut">Chek rasmini Telegram bot orqali yuklash mumkin.</p><button id="ok">Saqlash</button>`);
  m.querySelector('#ok').onclick = () => act(async () => { await q(sb.from('gym_inkassa').insert({ amount: num(val(m, 'a')), bank_date: val(m, 'd'), note: val(m, 'n') || null, by_name: ME.name || null })); m.remove(); pages.report() });
}
function promiseModal(id) {
  const m = modal(`<h3>To'lov va'dasi</h3><label>Sana</label><input name="d" type="date" value="${addDays(today(), 3)}"><label>Summa (ixtiyoriy)</label><input name="a" type="number"><label>Izoh</label><input name="n"><br><br><button id="ok">Saqlash</button>`);
  m.querySelector('#ok').onclick = () => act(async () => { await q(sb.from('gym_promises').insert({ member_id: id, promise_date: val(m, 'd'), amount: val(m, 'a') ? num(val(m, 'a')) : null, note: val(m, 'n') || null })); m.remove(); pages.report() });
}
function targetModal(cur) {
  const m = modal(`<h3>Oylik tushum rejasi</h3><label>Summa (so'm, bo'sh = o'chirish)</label><input name="a" type="number" value="${cur || ''}"><br><br><button id="ok">Saqlash</button>`);
  m.querySelector('#ok').onclick = () => act(async () => { const v = val(m, 'a'); if (v) await q(sb.from('gym_settings').upsert({ key: 'month_target', value: num(v) })); else await q(sb.from('gym_settings').delete().eq('key', 'month_target')); m.remove(); pages.report() });
}
G_EXTRA = {
  inkModal, promiseModal, targetModal,
  prDone: id => act(async () => { await q(sb.from('gym_promises').update({ done: true }).eq('id', id)); pages.report() }),
  prPost: (id, d) => act(async () => { await q(sb.from('gym_promises').update({ promise_date: addDays(d < today() ? today() : d, 3) }).eq('id', id)); pages.report() }),
  prDel: id => confirm("Va'da o'chirilsinmi?") && act(async () => { await q(sb.from('gym_promises').delete().eq('id', id)); pages.report() }),
  inkDel: id => confirm("Inkassa yozuvi o'chirilsinmi?") && act(async () => { await q(sb.from('gym_inkassa').delete().eq('id', id)); pages.report() }),
  addPromise: () => pickMember(promiseModal, true)
};
window.G = { ...G_EXTRA, kirim: () => cashModal('in'), cashModal, cashCancel: id => confirm('Bu amal bekor qilinsinmi?') && act(async () => { await q(sb.rpc('gym_cash_cancel', { p_id: id })); refresh() }), sellModal, debtModal, expenseModal, member: id => memberModal(id), pickSell: () => pickMember(sellModal), pickDebt: () => pickMember(debtModal, true), ci: id => ci(id) };

const ci = id => act(async () => { const r = await q(sb.rpc('gym_checkin', { p_member: id })); toast(r.ok ? `✅ ${r.name} — qayd etildi` : `⚠️ ${r.name ? r.name + ': ' : ''}${r.error}`); refresh() });
var G_EXTRA;
const tbl = (head, rows, empty = "Ma'lumot yo'q") => { const num = head[0] !== '№'; if (num) head = ['№', ...head]; return `<table class="et"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map((r, i) => num ? r.replace(/^(\s*<tr[^>]*>)/, `$1<td class="n">${i + 1}</td>`) : r).join('') || `<tr><td colspan="${head.length}" class="mut">${empty}</td></tr>`}</table>` };
const who = (name, phone, tg) => `<b>${E(name)}</b>${tg ? ' ✈️' : ''}${phone ? `<div class="sub">${E(phone)}</div>` : ''}`;
const dmy = d => d ? String(d).slice(0, 10).split('-').reverse().join('.') : '—';
const dts = t => { if (!t) return '—'; const d = new Date(t), tz = { timeZone: 'Asia/Tashkent' }; return `${d.toLocaleDateString('en-GB', { ...tz, day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '.')}<div class="sub">${d.toLocaleTimeString('en-GB', { ...tz, hour: '2-digit', minute: '2-digit' })}</div>` };
const cap = x => x ? x.charAt(0).toUpperCase() + x.slice(1) : '';
const badge = s => `<span class="b ${s}">${s}</span>`;

// ---------- Kassalar sahifasi (Edutizim uslubi) ----------
const sumBox = b => (b.cash || 0) + (b.card || 0) + (b.terminal || 0) + (b.transfer || 0);
function boxModal(b) {
  const m = modal(`<h3>${b ? 'Kassani tahrirlash' : "Yangi kassa qo'shish"}</h3><label>Nomi</label><input name="n" value="${E(b?.name || '')}"><br><br><button id="ok">Saqlash</button>`);
  m.querySelector('#ok').onclick = () => act(async () => { const n = val(m, 'n').trim(); if (!n) throw new Error('Nomini kiriting'); await q(b ? sb.from('gym_cashboxes').update({ name: n }).eq('id', b.id) : sb.from('gym_cashboxes').insert({ name: n })); m.remove(); pages.cash() });
}
async function transferModal(from) {
  const [boxes, methods] = await Promise.all([q(sb.rpc('gym_cashbox_balances')), q(sb.from('gym_methods').select('name').order('id'))]);
  const act_ = boxes.filter(b => !b.frozen);
  const m = modal(`<h3>🔁 Kassalar orasida ko'chirish</h3><label>Qaysi kassadan</label><select name="f">${act_.map(b => `<option value="${b.id}" ${b.id === from ? 'selected' : ''}>${E(b.name)}</option>`).join('')}</select>
  <label>Qaysi kassaga</label><select name="t">${act_.map(b => `<option value="${b.id}" ${b.id !== from ? 'selected' : ''}>${E(b.name)}</option>`).join('')}</select>
  <label>To'lov usuli</label><select name="meth">${methods.map(x => `<option value="${E(x.name)}">${E(x.name)}</option>`).join('')}</select>
  <label>Summa</label><input name="a" type="number"><label>Izoh</label><input name="c"><br><br><button id="ok">Ko'chirish</button>`);
  m.querySelector('#ok').onclick = () => act(async () => { await q(sb.rpc('gym_cash_transfer', { p_from: +val(m, 'f'), p_to: +val(m, 't'), p_method: val(m, 'meth'), p_amount: num(val(m, 'a')), p_comment: val(m, 'c') || null, p_by_name: ME.name || null })); m.remove(); toast('✅ Ko\'chirildi'); pages.cash() });
}
Object.assign(G, {
  arcView: (k, p) => { if (sessionStorage[k]) delete sessionStorage[k]; else sessionStorage[k] = '1'; pages[p]() },
  arcSet: (t, id, v, p) => act(async () => { await q(sb.from(t).update({ archived: v }).eq('id', id)); toast(v ? 'Arxivga olindi' : 'Arxivdan chiqarildi'); pages[p]() }),
  boxNew: () => boxModal(), boxEdit: async id => boxModal(await q(sb.from('gym_cashboxes').select('*').eq('id', id).single())),
  boxSel: id => { sessionStorage.cb = id; pages.cash() },
  boxIn: id => { sessionStorage.cb = id; cashModal('in') }, boxOut: id => { sessionStorage.cb = id; cashModal('out') }, boxMove: id => transferModal(id),
  boxFreeze: (id, f) => act(async () => { await q(sb.from('gym_cashboxes').update({ frozen: f }).eq('id', id)); pages.cash() }),
  boxDel: id => confirm("Kassa o'chirilsinmi? (Harakatlari bo'lsa o'chmaydi)") && act(async () => { await q(sb.from('gym_cashboxes').delete().eq('id', id)); delete sessionStorage.cb; pages.cash() }),
  cashSt: v => { sessionStorage.cst = v; pages.cash() }, cashTab: v => { sessionStorage.ctab = v; pages.cash() },
  cashFilt: () => { for (const k of ['cf', 'ct', 'ck', 'cty', 'cm', 'cmem']) sessionStorage[k] = $('#' + k).value; pages.cash() },
  cashReset: () => { for (const k of ['cf', 'ct', 'ck', 'cty', 'cm', 'cmem']) delete sessionStorage[k]; pages.cash() }
});

const pages = {
  async dash() {
    const d = await q(sb.rpc('gym_dashboard')); const mx = Math.max(1, ...d.week.map(x => x.c));
    $('#main').innerHTML = `<h2>Boshqaruv paneli</h2><div class="cards">
    <div class="card"><span>Jami a'zolar</span><b>${d.members}</b></div><div class="card"><span>Faol abonement</span><b style="color:var(--ok)">${d.active}</b></div>
    <div class="card"><span>Muddati tugagan</span><b style="color:var(--bad)">${d.expired}</b></div><div class="card"><span>Bugun kelganlar</span><b>${d.visits_today}</b></div>
    <div class="card"><span>Oylik tushum</span><b>${M(d.revenue_month)}</b></div><div class="card"><span>Qarzdorlik (${d.debtors} kishi)</span><b class="debt">${M(d.debt_total)}</b></div></div>
    <div class="card" style="margin-bottom:18px"><span>So'nggi 7 kun davomati</span><div class="bars" style="margin-top:10px">${d.week.map(x => `<div><i style="height:${x.c / mx * 90}px"></i>${x.c}<br>${x.day.slice(5)}</div>`).join('') || '<span class="mut">Ma\'lumot yo\'q</span>'}</div></div>
    <h3>⏰ 7 kun ichida tugaydiganlar</h3>${tbl(['Ism', 'Telefon', 'Tugash'], d.expiring.map(x => `<tr class="c" onclick="G.member(${x.id})"><td>${E(x.name)}</td><td>${E(x.phone)}</td><td>${x.end_date}</td></tr>`))}`;
  },
  async kassa() {
    const day = sessionStorage.kd || today(); const next = addDays(day, 1);
    const [k, led, bal] = await Promise.all([q(sb.rpc('gym_kassa', { p_from: day })),
      q(sb.from('gym_ledger').select('*').gte('ts', day + 'T00:00:00+05:00').lt('ts', next + 'T00:00:00+05:00').order('ts', { ascending: false })),
      q(sb.rpc('gym_cashbox_balances'))]);
    const ids = [...new Set(led.map(x => x.member_id).filter(Boolean))]; const nm = {};
    if (ids.length) (await q(sb.from('gym_members').select('id,name').in('id', ids))).forEach(x => nm[x.id] = x.name);
    $('#main').innerHTML = `<h2>Kassa</h2><div class="row"><input id="kd" type="date" value="${day}" style="max-width:170px"><button class="ok" onclick="G.pickSell()">💵 Abonement sotish</button><button onclick="G.pickDebt()">⚠️ Qarz to'lovi</button><button class="ok" onclick="G.kirim()">💰 Kirim</button><button class="g" onclick="G.expenseModal()">💸 Chiqim</button></div>
    <div class="cards"><div class="card"><span>Kirim</span><b style="color:var(--ok)">${M(k.income)}</b></div><div class="card"><span>Chiqim</span><b>${M(k.expense)}</b></div>
    <div class="card"><span>Kassadagi naqd (kirim − chiqim)</span><b>${M(k.cash_in - k.cash_out)}</b></div><div class="card"><span>Umumiy qarzdorlik</span><b class="debt">${M(k.debt_total)}</b></div></div>
    <p class="mut">Usullar bo'yicha: ${Object.entries(k.by_method).map(([a, b]) => `${E(a)} — <b>${M(b)}</b>`).join(' · ') || '—'}</p>
    <h3>Kassalar qoldig'i</h3>${tbl(['Kassa', '💵 Naqd', '💳 Karta', '🖥 Terminal', "🔁 O'tkazma"], bal.map(b => `<tr><td>${E(b.name)}</td><td>${M(b.cash)}</td><td>${M(b.card)}</td><td>${M(b.terminal)}</td><td>${M(b.transfer)}</td></tr>`))}
    <h3>Kassa harakatlari</h3>${tbl(['Vaqt', '', 'Tur', "A'zo", 'Summa', 'Usul', 'Izoh', ''], led.map(x => `<tr><td>${L(x.ts)}</td><td>${x.kind === 'in' ? '🟢' : '🔴'}</td><td>${E(x.type_name)}</td><td>${E(nm[x.member_id])}</td><td>${M(x.amount)}</td><td>${E(x.method)}</td><td>${E(x.comment)}</td><td>${x.src === 'tx' ? `<button class="s r" onclick="G.cashCancel(${x.src_id})">↩️</button>` : x.src === 'exp' && ME.role === 'admin' ? `<button class="s r" onclick="G.delExp(${x.src_id})">🗑</button>` : ''}</td></tr>`))}`;
    $('#kd').onchange = e => { sessionStorage.kd = e.target.value; pages.kassa() };
  },
  async cash() {
    const st = sessionStorage.cst || 'active', tab = sessionStorage.ctab || 'tx';
    const all = await q(sb.rpc('gym_cashbox_balances'));
    const list = all.filter(b => st === 'all' || (st === 'frozen' ? b.frozen : !b.frozen));
    let sel = all.find(b => String(b.id) === sessionStorage.cb) || list[0] || all[0];
    if (!sel) { $('#main').innerHTML = '<h2>Kassalar</h2><button onclick="G.boxNew()">+ Yangi kassa qo\'shish</button>'; return }
    const from = sessionStorage.cf || addDays(today(), -30), to = sessionStorage.ct || today();
    let qy = sb.from('gym_ledger').select('*').eq('cashbox_id', sel.id).gte('ts', from + 'T00:00:00+05:00').lt('ts', addDays(to, 1) + 'T00:00:00+05:00').order('ts', { ascending: false }).limit(500);
    if (sessionStorage.ck) qy = qy.eq('kind', sessionStorage.ck);
    if (sessionStorage.cm) qy = qy.eq('method', sessionStorage.cm);
    if (sessionStorage.cty) qy = qy.eq('type_name', sessionStorage.cty);
    const [bm, led, types, methods, online] = await Promise.all([q(sb.rpc('gym_cashbox_methods', { p_cashbox: sel.id })), q(qy), q(sb.from('gym_tx_types').select('name').order('id')), q(sb.from('gym_methods').select('name').order('id')),
      tab === 'online' ? q(sb.from('gym_payments').select('id,amount,method,provider,status,created_at,paid_at,member:gym_members(name)').not('provider', 'is', null).gte('created_at', from + 'T00:00:00+05:00').lt('created_at', addDays(to, 1) + 'T00:00:00+05:00').order('created_at', { ascending: false }).limit(300)) : Promise.resolve([])]);
    const ids = [...new Set(led.map(x => x.member_id).filter(Boolean))]; const nm = {};
    if (ids.length) (await q(sb.from('gym_members').select('id,name').in('id', ids))).forEach(x => nm[x.id] = x.name);
    let rows = led; const mq = (sessionStorage.cmem || '').trim().toLowerCase(); if (mq) rows = rows.filter(x => (nm[x.member_id] || '').toLowerCase().includes(mq));
    const inn = rows.filter(x => x.kind === 'in' && !x.is_transfer).reduce((a, x) => a + x.amount, 0), out = rows.filter(x => x.kind === 'out' && !x.is_transfer).reduce((a, x) => a + x.amount, 0);
    const opt = (arr, cur) => arr.map(x => `<option ${x === cur ? 'selected' : ''}>${E(x)}</option>`).join('');
    const stBtn = (v, t) => `<button class="${st === v ? '' : 'g'} s" onclick="G.cashSt('${v}')">${t}</button>`;
    $('#main').innerHTML = `<h2>Kassalar</h2><div style="display:grid;grid-template-columns:300px 1fr;gap:18px;align-items:start">
    <div><button class="ok" style="width:100%" onclick="G.boxNew()">+ Yangi kassa qo'shish</button><div class="row" style="margin:10px 0">${stBtn('active', 'Aktiv')}${stBtn('frozen', 'Muzlatilgan')}${stBtn('all', 'Hammasi')}</div>
    ${list.map(b => `<div class="card" style="margin-bottom:10px;${b.id === sel.id ? 'outline:2px solid var(--ok)' : ''}"><div class="c" onclick="G.boxSel(${b.id})"><span>${E(b.name)}${b.frozen ? ' ❄️' : ''}</span><b>${M(sumBox(b))}</b></div>
      <div class="row" style="margin-top:8px"><button class="ok s" onclick="G.boxIn(${b.id})">Kirim</button><button class="s" style="background:var(--bad)" onclick="G.boxOut(${b.id})">Chiqim</button><button class="s" onclick="G.boxMove(${b.id})">Ko'chirish</button></div>
      <div class="row" style="margin-top:6px"><button class="g s" onclick="G.boxEdit(${b.id})">✏️</button><button class="g s" onclick="G.boxFreeze(${b.id},${!b.frozen})">${b.frozen ? '☀️ Faollash' : '❄️ Muzlatish'}</button>${ME.role === 'admin' && !b.main ? `<button class="g s" onclick="G.boxDel(${b.id})">🗑</button>` : ''}</div></div>`).join('') || '<p class="mut">Kassa yo\'q</p>'}</div>
    <div><div class="cards">${methods.map(x => `<div class="card"><span>${E(x.name)}</span><b>${M(bm[x.name])}</b></div>`).join('')}</div>
    <div class="row"><input id="cf" type="date" value="${from}" style="max-width:150px"><input id="ct" type="date" value="${to}" style="max-width:150px">
      <select id="ck"><option value="">Tranzaksiya: hammasi</option><option value="in" ${sessionStorage.ck === 'in' ? 'selected' : ''}>Kirim</option><option value="out" ${sessionStorage.ck === 'out' ? 'selected' : ''}>Chiqim</option></select>
      <select id="cty"><option value="">Tur: hammasi</option>${opt([...new Set([...types.map(x => x.name), "Ko'chirish", 'Inkassa (bank)'])], sessionStorage.cty)}</select>
      <select id="cm"><option value="">To'lov turi: hammasi</option>${opt(methods.map(x => x.name), sessionStorage.cm)}</select>
      <input id="cmem" placeholder="A'zo" value="${E(sessionStorage.cmem || '')}" style="max-width:140px"><button onclick="G.cashFilt()">Qidirish</button><button class="g" onclick="G.cashReset()">Tozalash</button></div>
    <div class="row" style="margin:12px 0"><button class="${tab === 'tx' ? '' : 'g'}" onclick="G.cashTab('tx')">Tranzaksiya</button><button class="${tab === 'online' ? '' : 'g'}" onclick="G.cashTab('online')">Ilova orqali to'lov</button></div>
    ${tab === 'tx' ? `<p><b style="color:var(--ok)">Kirim: ${M(inn)}</b> &nbsp; <b class="debt">Chiqim: ${M(out)}</b> <span class="mut">(ko'chirishlarsiz)</span></p>
      ${tbl(['№', 'Sana', 'Kim', 'Izoh', 'Tur', 'Usul', 'Summa', ''], rows.map((x, i) => `<tr><td>${i + 1}</td><td>${L(x.ts)}</td><td>${E(nm[x.member_id])}</td><td>${E(x.comment)}</td><td>${E(x.type_name)}</td><td>${E(x.method)}</td><td style="color:${x.kind === 'in' ? 'var(--ok)' : 'var(--bad)'}">${x.kind === 'in' ? '+' : '−'}${M(x.amount)}</td><td>${x.src === 'tx' ? `<button class="g s" onclick="G.cashCancel(${x.src_id})">↩️</button>` : ''}</td></tr>`))}`
    : tbl(['№', 'Sana', "A'zo", 'Provayder', 'Summa', 'Holat'], online.map((x, i) => `<tr><td>${i + 1}</td><td>${L(x.paid_at || x.created_at)}</td><td>${E(x.member?.name)}</td><td>${E(x.provider)}</td><td>${M(x.amount)}</td><td>${x.status === 'paid' ? '✅ To\'langan' : x.status === 'pending' ? '⏳ Kutilmoqda' : '❌ Bekor'}</td></tr>`), "Onlayn to'lovlar yo'q")}
    </div></div>`;
  },
  async report() {
    const to = sessionStorage.rt || today(), from = sessionStorage.rf || to.slice(0, 8) + '01';
    const [r, ink, pr] = await Promise.all([q(sb.rpc('gym_kassa_report', { p_from: from, p_to: to })),
      q(sb.from('gym_inkassa').select('*').order('created_at', { ascending: false }).limit(30)),
      q(sb.from('gym_promises').select('*,member:gym_members(name,phone)').eq('done', false).order('promise_date').limit(100))]);
    const pct = r.month_target ? Math.round(r.month_income / r.month_target * 100) : 0;
    $('#main').innerHTML = `<h2>Kassa hisoboti</h2><div class="row"><input id="rf" type="date" value="${from}" style="max-width:170px"><span>—</span><input id="rt" type="date" value="${to}" style="max-width:170px"><button class="g" id="rm">Shu oy</button><button class="g" id="rw">7 kun</button><button class="g" id="rd">Bugun</button></div>
    <div class="cards"><div class="card"><span>Kirim</span><b style="color:var(--ok)">${M(r.income)}</b></div><div class="card"><span>Chiqim</span><b>${M(r.expense)}</b></div><div class="card"><span>Bankka topshirilgan</span><b>${M(r.inkassa)}</b></div><div class="card"><span>Kassadagi naqd</span><b>${M(r.cash_balance)}</b></div><div class="card"><span>Umumiy qarz</span><b class="debt">${M(r.debt_total)}</b></div></div>
    <p class="mut">Kirim usullari: ${Object.entries(r.by_method).map(([a, b]) => `${E(a)} — <b>${M(b)}</b>`).join(' · ') || '—'}<br>Chiqim turlari: ${Object.entries(r.by_category).map(([a, b]) => `${E(a)} — <b>${M(b)}</b>`).join(' · ') || '—'}</p>
    <h3>🎯 Oylik reja</h3><div class="row"><b>${M(r.month_income)}${r.month_target ? ' / ' + M(r.month_target) + ' (' + pct + '%)' : ''}</b>${ME.role === 'admin' ? `<button class="g" onclick="G.targetModal(${r.month_target || 0})">Rejani o'zgartirish</button>` : ''}</div>${r.month_target ? `<div style="height:10px;background:#262b37;border-radius:9px;overflow:hidden;margin:6px 0"><div style="height:100%;width:${Math.min(100, pct)}%;background:var(--ok)"></div></div>` : ''}
    <h3>🏦 Naqd inkassa</h3><div class="row"><button onclick="G.inkModal()">+ Bankka topshirish</button></div>${tbl(['Sana', 'Summa', 'Kim', 'Izoh', 'Chek', ''], ink.map(x => `<tr><td>${x.bank_date}</td><td>${M(x.amount)}</td><td>${E(x.by_name)}</td><td>${E(x.note)}</td><td>${x.photo_file_id ? '🧾 (botda)' : ''}</td><td>${ME.role === 'admin' ? `<button class="s r" onclick="G.inkDel(${x.id})">🗑</button>` : ''}</td></tr>`))}
    <h3>🤝 To'lov va'dalari</h3><div class="row"><button onclick="G.addPromise()">+ Va'da qo'shish (qarzdor)</button></div>${tbl(['Sana', "A'zo", 'Telefon', 'Summa', 'Izoh', ''], pr.map(x => `<tr><td>${x.promise_date < today() ? '🔴' : x.promise_date === today() ? '🟡' : '⚪️'} ${x.promise_date}</td><td>${E(x.member?.name)}</td><td>${E(x.member?.phone)}</td><td>${x.amount ? M(x.amount) : '—'}</td><td>${E(x.note)}</td><td><button class="s ok" onclick="G.prDone(${x.id})">✅</button> <button class="s" onclick="G.prPost(${x.id},'${x.promise_date}')">+3 kun</button> <button class="s r" onclick="G.prDel(${x.id})">🗑</button></td></tr>`), "Ochiq va'da yo'q")}`;
    const set = (f, t) => { sessionStorage.rf = f; sessionStorage.rt = t; pages.report() };
    $('#rf').onchange = e => set(e.target.value, $('#rt').value); $('#rt').onchange = e => set($('#rf').value, e.target.value);
    $('#rm').onclick = () => set(today().slice(0, 8) + '01', today()); $('#rw').onclick = () => set(addDays(today(), -6), today()); $('#rd').onclick = () => set(today(), today());
  },
  async debts() {
    const d = await q(sb.from('gym_debts_v').select('*').order('debt', { ascending: false })); const tot = d.reduce((a, x) => a + x.debt, 0);
    $('#main').innerHTML = `<h2>Qarzdorlar</h2><div class="row"><b>Jami: <span class="debt">${M(tot)}</span> (${d.length} kishi)</b><button class="g" onclick="G.remind()">📢 Botdagilarga eslatish</button></div>
    ${tbl(["A'zo", 'Qarz', 'Qarz sanasi', 'Necha kun', ''], d.map(x => `<tr><td class="c" onclick="G.member(${x.member_id})" style="cursor:pointer">${who(x.name, x.phone, x.tg_id)}</td><td class="debt">${M(x.debt)}</td><td>${dts(x.since)}</td><td>${Math.max(0, Math.floor((Date.now() - new Date(x.since)) / 864e5))} kun</td><td><button class="s ok" onclick="G.debtModal(${x.member_id})">To'lov</button></td></tr>`), "Qarzdor yo'q 🎉")}`;
  },
  async members() {
    const st = sessionStorage.mst || '', qq = sessionStorage.mq || '';
    let r = sb.from('gym_members_v').select('*').order('id', { ascending: false }).limit(300); r = r.eq('archived', st === 'arxiv'); if (st && st !== 'arxiv') r = r.eq('status', st);
    const s = qq.replace(/[%,()]/g, ''); if (s) r = r.or(`name.ilike.%${s}%,phone.ilike.%${s}%`);
    const list = await q(r); const dm = {}; (await q(sb.from('gym_debts_v').select('member_id,debt'))).forEach(x => dm[x.member_id] = x.debt);
    $('#main').innerHTML = `<h2>A'zolar <span class="cnt">${list.length}</span></h2><div class="row"><input id="sq" placeholder="Ism yoki telefon" value="${E(qq)}" style="max-width:260px"><select id="ss" style="max-width:150px"><option value="">Hammasi</option>${['faol', 'tugagan', 'yangi', 'arxiv'].map(x => `<option ${x === st ? 'selected' : ''}>${x}</option>`).join('')}</select>${ME.role !== 'trainer' ? `<button onclick="G.addMember()">+ Yangi a'zo</button>` : ''}</div>
    ${tbl(["A'zo", 'Tarif', 'Boshlanish', 'Tugash', 'Qarz', 'Holat', 'Oxirgi tashrif', ''], list.map(m => `<tr class="c" onclick="G.member(${m.id})"><td>${who(m.name, m.phone, m.tg_id)}</td><td>${E(m.plan_name) || '—'}</td><td>${dmy(m.start_date)}</td><td>${dmy(m.end_date)}</td><td class="${dm[m.id] ? 'debt' : 'mut'}">${dm[m.id] ? M(dm[m.id]) : '—'}</td><td>${badge(m.status)}</td><td>${dts(m.last_visit)}</td><td>${ME.role !== 'trainer' ? `<button class="s" onclick="event.stopPropagation();G.ci(${m.id})">✅</button>` : ''}</td></tr>`))}`;
    let t; $('#sq').oninput = e => { clearTimeout(t); t = setTimeout(() => { sessionStorage.mq = e.target.value; pages.members().then(() => { const i = $('#sq'); i.focus(); i.setSelectionRange(99, 99) }) }, 300) }; $('#ss').onchange = e => { sessionStorage.mst = e.target.value; pages.members() };
  },
  async visits() {
    const v = await q(sb.from('gym_visits').select('*,member:gym_members(name,phone)').order('id', { ascending: false }).limit(200));
    $('#main').innerHTML = `<h2>Davomat</h2><div class="card" style="max-width:520px;margin-bottom:16px"><b style="font-size:16px">🎟 QR kod bilan kirish</b><div class="row" style="margin-top:10px"><input id="qr" placeholder="QR kod (skaner kiritadi)" style="flex:1" autofocus><button id="qb">Tekshirish</button><button class="g" id="cam">📷 Kamera</button></div><video id="vid" style="display:none;width:100%;border-radius:10px"></video></div>
    ${tbl(["A'zo", 'Sana', 'Vaqt', 'Manba'], v.map(x => { const dt = new Date(x.at), tz = { timeZone: 'Asia/Tashkent' }; return `<tr><td>${who(x.member?.name, x.member?.phone)}</td><td>${dt.toLocaleDateString('en-GB', { ...tz, day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '.')}</td><td>${dt.toLocaleTimeString('en-GB', { ...tz, hour: '2-digit', minute: '2-digit' })}</td><td>${x.src === 'bot' ? '✈️ Bot' : x.src === 'qr' ? '🎟 QR' : 'CRM'}</td></tr>` }))}`;
    const scan = code => act(async () => { const r = await q(sb.rpc('gym_checkin', { p_qr: code.trim(), p_src: 'qr' })); toast(r.ok ? `✅ ${r.name} — marhamat!` : `⚠️ ${r.name ? r.name + ': ' : ''}${r.error}`); $('#qr').value = ''; if (r.ok) pages.visits() });
    $('#qb').onclick = () => scan($('#qr').value); $('#qr').onkeydown = e => e.key === 'Enter' && scan($('#qr').value);
    $('#cam').onclick = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return toast('Kamera ishlamaydi (sayt https orqali ochilishi kerak). Skaner yoki qo\'lda kiriting.');
      const vid = $('#vid'); let st;
      try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }) } catch (e) { return toast('Kameraga ruxsat berilmadi: ' + e.message) }
      vid.setAttribute('playsinline', ''); vid.style.display = 'block'; vid.srcObject = st; await vid.play();
      let read;
      if ('BarcodeDetector' in window) { const det = new BarcodeDetector({ formats: ['qr_code'] }); read = async () => (await det.detect(vid).catch(() => []))[0]?.rawValue }
      else {
        if (!window.jsQR) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'jsqr.js'; sc.onload = ok; sc.onerror = () => no(new Error('jsQR yuklanmadi')); document.head.appendChild(sc) });
        const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
        read = async () => { if (!vid.videoWidth) return; cv.width = vid.videoWidth; cv.height = vid.videoHeight; cx.drawImage(vid, 0, 0); return window.jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height)?.data };
      }
      const stop = () => { st.getTracks().forEach(t => t.stop()); vid.style.display = 'none' };
      const tick = async () => { if (!vid.isConnected) return stop(); const c = await read(); if (c) { stop(); return scan(c) } setTimeout(tick, 250) }; tick();
    };
  },
  async payments() {
    const p = await q(sb.from('gym_payments').select('*,member:gym_members(name,phone)').neq('status', 'cancelled').order('id', { ascending: false }).limit(300));
    $('#main').innerHTML = `<h2>To'lovlar <span class="cnt">${p.length}</span></h2>${tbl(['Sana', "A'zo", 'Izoh', "To'lov usuli", 'Summa', 'Holat'], p.map(x => `<tr><td>${dts(x.paid_at || x.created_at)}</td><td>${who(x.member?.name, x.member?.phone)}</td><td>${E(x.note) || '—'}</td><td>${E(cap(x.method))}</td><td><b>${M(x.amount)}</b></td><td>${x.status === 'paid' ? '<span class="b faol">to\'langan</span>' : '<span class="b yangi">kutilmoqda</span>'}</td></tr>`))}`;
  },
  async pt() {
    const [tr, bk] = await Promise.all([q(sb.from('gym_trainers').select('*').eq('archived', !!sessionStorage.tarc).order('name')), q(sb.from('gym_pt').select('*,member:gym_members(name),trainer:gym_trainers(name)').eq('status', 'booked').gte('starts_at', new Date(Date.now() - 36e5).toISOString()).order('starts_at'))]);
    const w = ME.role !== 'trainer';
    $('#main').innerHTML = `<h2>Murabbiylar</h2>${w ? `<div class="row"><button onclick="G.trainerForm()">+ Murabbiy</button><button class="g" onclick="G.arcView('tarc','pt')">${sessionStorage.tarc ? '← Faol murabbiylar' : '🗄 Arxiv'}</button><button class="g" onclick="G.ptForm()">+ PT yozish</button></div>` : ''}
    ${tbl(['Ism', 'Telefon', 'PT narxi', 'Telegram', ''], tr.map(t => `<tr><td>${t.photo_url ? `<img src="${E(t.photo_url)}" style="width:28px;height:28px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:8px">` : ''}${E(t.name)} ${t.active ? '' : '⚪'}</td><td>${E(t.phone)}</td><td>${M(t.pt_price)}</td><td>${t.tg_id ? '✈️ ' + t.tg_id : '—'}</td><td>${w ? `<button class="s g" onclick='G.trainerForm(${JSON.stringify(t).replace(/'/g, '&#39;')})'>✏️</button> <button class="s g" onclick="G.arcSet('gym_trainers',${t.id},${!t.archived},'pt')">${t.archived ? '♻️' : '🗄'}</button>` : ''}</td></tr>`))}
    <h3>Kutilayotgan shaxsiy treninglar</h3>${tbl(['Vaqt', "A'zo", 'Murabbiy', ''], bk.filter(b => ME.role !== 'trainer' || b.trainer_id === ME.trainer_id).map(b => `<tr><td>${L(b.starts_at)}</td><td>${E(b.member?.name)}</td><td>${E(b.trainer?.name)}</td><td><button class="s ok" onclick="G.ptSet(${b.id},'done')">✔ O'tkazildi</button> <button class="s r" onclick="G.ptSet(${b.id},'cancelled')">✖</button></td></tr>`))}`;
  },
  async plans() {
    const p = await q(sb.from('gym_plans').select('*').eq('archived', !!sessionStorage.parc).order('price'));
    $('#main').innerHTML = `<h2>Tariflar</h2><div class="row"><button onclick="G.planForm()">+ Yangi tarif</button><button class="g" onclick="G.arcView('parc','plans')">${sessionStorage.parc ? '← Faol tariflar' : '🗄 Arxiv'}</button></div>${tbl(['Nomi', 'Kun', "Mashg'ulot", 'Narx', 'Holat', ''], p.map(x => `<tr><td>${E(x.name)}</td><td>${x.days}</td><td>${x.visits ?? 'cheksiz'}</td><td>${M(x.price)}</td><td>${x.active ? '🟢' : '⚪ yashirin'}</td><td><button class="s g" onclick='G.planForm(${JSON.stringify(x)})'>✏️</button> <button class="s g" onclick="G.arcSet('gym_plans',${x.id},${!x.archived},'plans')">${x.archived ? '♻️' : '🗄'}</button></td></tr>`))}`;
  },
  async classes() {
    const [c, tr] = [await q(sb.from('gym_classes').select('*,trainer:gym_trainers(name)').order('weekday').order('time')), await q(sb.from('gym_trainers').select('id,name').eq('active', true).eq('archived', false))];
    G.trainers = tr; const w = ME.role !== 'trainer';
    $('#main').innerHTML = `<h2>Dars jadvali</h2>${w ? `<div class="row"><button onclick="G.classForm()">+ Dars qo'shish</button></div>` : ''}${tbl(['Kun', 'Vaqt', 'Dars', 'Murabbiy', 'Joy', ''], c.map(x => `<tr><td>${DAYS[x.weekday]}</td><td>${E(x.time)}</td><td>${E(x.title)}</td><td>${E(x.trainer?.name)}</td><td>${x.capacity ?? ''}</td><td>${ME.role === 'admin' ? `<button class="s r" onclick="G.delClass(${x.id})">🗑</button>` : ''}</td></tr>`))}`;
  },
  broadcast() {
    $('#main').innerHTML = `<h2>Botdagi a'zolarga xabar</h2><div class="card" style="max-width:520px"><label>Kimga</label><select id="au"><option value="">Hammasiga</option><option value="faol">Faol abonementlilarga</option><option value="tugagan">Muddati tugaganlarga</option></select><label>Matn</label><textarea id="bt" rows="5"></textarea><br><br><button id="bb">Yuborish</button></div>`;
    $('#bb').onclick = () => confirm('Xabar yuborilsinmi?') && act(async () => { const r = await fn('broadcast', { text: $('#bt').value, audience: $('#au').value }); toast(`Yuborildi: ${r.sent}/${r.total}`) });
  },
  async settings() {
    const [st, staff, trs, contact] = await Promise.all([fn('status'), q(sb.from('gym_staff').select('*').order('created_at')), q(sb.from('gym_trainers').select('id,name')), q(sb.from('gym_settings').select('value').eq('key', 'contact').maybeSingle())]);
    const base = SUPABASE_URL + '/functions/v1/gym-pay';
    const f = (k, l, pw) => `<label>${l} ${st.pay[k] ? '✅' : ''}</label><input name="${k}" ${pw ? 'type="password"' : ''} placeholder="${st.pay[k] ? '(saqlangan — o\'zgartirish uchun yozing)' : ''}" autocomplete="off">`;
    $('#main').innerHTML = `<h2>Sozlamalar</h2>
    <div class="card" style="max-width:640px;margin-bottom:16px"><b>🤖 Telegram bot</b> <span class="mut">${st.bot ? '🟢 @' + E(st.bot) : '🔴 ulanmagan'}</span>
    <label>Bot tokeni (@BotFather)</label><input id="tk" type="password" autocomplete="off"><label>Admin chat ID (botga /id yozing)</label><input id="ac"><br><br><button id="tb">Saqlash va botni ulash</button></div>
    <div class="card" style="max-width:640px;margin-bottom:16px" id="pay"><b>💳 Online to'lov</b><p class="mut">Payme kabinetida Endpoint: <code>${E(base)}/payme</code><br>Click kabinetida Prepare va Complete URL: <code>${E(base)}/click</code></p>
    ${f('payme_merchant_id', 'Payme merchant ID')}${f('payme_key', 'Payme kalit (KEY)', 1)}<label>Payme test rejimi (1 = test)</label><input name="payme_test" placeholder="${st.pay.payme_test ? 'saqlangan' : '0'}">
    ${f('click_service_id', 'Click service ID')}${f('click_merchant_id', 'Click merchant ID')}${f('click_secret_key', 'Click secret key', 1)}<br><br><button id="pb">Saqlash</button></div>
    <div class="card" style="max-width:640px;margin-bottom:16px"><label>«📞 Aloqa» matni (botda)</label><textarea id="ct" rows="3">${E(contact?.value || '')}</textarea><br><br><button id="cb">Saqlash</button></div>
    <h3>Xodimlar</h3>${tbl(['Email', 'Rol', 'Murabbiy', 'Telegram ID (botda xodim paneli)', ''], staff.map(s => `<tr><td>${E(s.email)}</td><td><select data-s="${s.id}" data-f="role">${['pending', 'admin', 'operator', 'kassir', 'trainer'].map(r => `<option ${r === s.role ? 'selected' : ''}>${r}</option>`).join('')}</select></td><td><select data-s="${s.id}" data-f="trainer_id"><option value="">—</option>${trs.map(t => `<option value="${t.id}" ${t.id === s.trainer_id ? 'selected' : ''}>${E(t.name)}</option>`).join('')}</select></td><td><input data-s="${s.id}" data-f="tg_user_id" type="number" value="${s.tg_user_id ?? ''}" placeholder="botga /id yozing" style="max-width:170px"></td><td>${s.id === ME.id ? '' : `<button class="s r" onclick="G.delStaff('${s.id}')">🗑</button>`}</td></tr>`))}`;
    $('#tb').onclick = () => act(async () => { const r = await fn('setup', { token: $('#tk').value, admin_chat: $('#ac').value }); toast('Bot ulandi: @' + r.bot); pages.settings() });
    $('#pb').onclick = () => act(async () => { const b = {}; document.querySelectorAll('#pay input').forEach(i => b[i.name] = i.value); await fn('save_pay', b); toast('Saqlandi'); pages.settings() });
    $('#cb').onclick = () => act(async () => { await q(sb.from('gym_settings').upsert({ key: 'contact', value: $('#ct').value })); toast('Saqlandi') });
    document.querySelectorAll('[data-s]').forEach(s => s.onchange = () => act(async () => { await q(sb.from('gym_staff').update({ [s.dataset.f]: s.dataset.f !== 'role' ? num(s.value) : s.value }).eq('id', s.dataset.s)); toast('Saqlandi') }));
  }
};

// ---------- A'zo kartasi va formalar ----------
async function memberModal(id) {
  await loadPlans();
  const [d, subs, pays, vis] = await Promise.all([q(sb.from('gym_members_v').select('*').eq('id', id).single()), q(sb.from('gym_subs_v').select('*').eq('member_id', id).order('id', { ascending: false })), q(sb.from('gym_payments').select('*').eq('member_id', id).eq('status', 'paid').order('id', { ascending: false })), q(sb.from('gym_visits').select('at').eq('member_id', id).order('id', { ascending: false }).limit(10))]);
  const debt = subs.reduce((a, s) => a + Math.max(0, s.debt), 0), w = ME.role !== 'trainer';
  const m = modal(`<h3>${E(d.name)} ${d.archived ? '<span class="b tugagan">arxivda</span>' : badge(d.status)}</h3><p class="mut">${E(d.phone) || 'telefon yo\'q'} · ${d.tg_id ? '✈️ botga ulangan' : 'bot yo\'q'}${d.plan_name ? `<br>${E(d.plan_name)}: ${d.start_date} → <b>${d.end_date}</b>${d.visits_left != null ? ` · qoldi ${d.visits_left} mashg'ulot` : ''}` : ''}<br>QR kod: <code>${E(d.qr_code)}</code></p>
  ${debt ? `<p class="debt">Qarz: ${M(debt)}</p>` : ''}
  ${w ? `<div class="row"><button onclick="G.ci(${id});this.closest('.modal').remove()">✅ Keldi</button><button class="ok" onclick="this.closest('.modal').remove();G.sellModal(${id})">💵 Abonement sotish</button>${debt ? `<button onclick="this.closest('.modal').remove();G.debtModal(${id})">⚠️ Qarz to'lovi</button>` : ''}</div>
  <div class="row"><button class="g" id="arc">${d.archived ? '♻️ Arxivdan chiqarish' : '🗄 Arxivga olish'}</button></div>
  <details><summary>Tahrirlash</summary><label>Ism</label><input name="name" value="${E(d.name)}"><label>Telefon</label><input name="phone" value="${E(d.phone)}"><label>Tug'ilgan sana</label><input name="birth" type="date" value="${E(d.birth)}"><label>Izoh</label><input name="note" value="${E(d.note)}"><br><br><button id="sv">Saqlash</button> ${ME.role === 'admin' ? `<button class="r" id="del">O'chirish</button>` : ''}</details>` : ''}
  <h4>Abonementlar</h4>${subs.map(s => `<div>${E(s.plan_name)} ${s.start_date}→${s.end_date} · ${M(s.price)}${s.debt > 0 ? ` · <span class="debt">qarz ${M(s.debt)}</span>` : ''}</div>`).join('') || '—'}
  <h4>To'lovlar</h4>${pays.map(p => `<div>${L(p.paid_at)} — ${M(p.amount)} (${E(p.method)}) ${E(p.note)}</div>`).join('') || '—'}
  <h4>So'nggi tashriflar</h4>${vis.map(v => `<div>${L(v.at)}</div>`).join('') || '—'}`);
  m.querySelector('#sv')?.addEventListener('click', () => act(async () => { await q(sb.from('gym_members').update({ name: val(m, 'name').trim(), phone: normPhone(val(m, 'phone')), birth: val(m, 'birth') || null, note: val(m, 'note') || null }).eq('id', id)); m.remove(); refresh() }));
  m.querySelector('#arc')?.addEventListener('click', () => act(async () => { await q(sb.from('gym_members').update({ archived: !d.archived }).eq('id', id)); m.remove(); toast(d.archived ? 'Arxivdan chiqarildi' : 'Arxivga olindi'); refresh() }));
  m.querySelector('#del')?.addEventListener('click', () => confirm("A'zo va uning barcha ma'lumotlari o'chiriladi. Davom etasizmi?") && act(async () => { await q(sb.from('gym_members').delete().eq('id', id)); m.remove(); refresh() }));
}
G.addMember = async () => {
  await loadPlans();
  const m = modal(`<h3>Yangi a'zo</h3><label>Ism *</label><input name="name"><label>Telefon</label><input name="phone" placeholder="+998 90 123 45 67"><label>Tug'ilgan sana</label><input name="birth" type="date"><label>Izoh</label><input name="note"><br><br><button id="ok">Saqlash</button> <button class="ok" id="ok2">Saqlash va abonement sotish</button>`);
  const save = sell => act(async () => {
    if (!val(m, 'name').trim()) throw new Error('Ism majburiy');
    const r = await q(sb.from('gym_members').insert({ name: val(m, 'name').trim(), phone: normPhone(val(m, 'phone')), birth: val(m, 'birth') || null, note: val(m, 'note') || null }).select('id').single());
    m.remove(); if (sell) sellModal(r.id); else refresh();
  });
  m.querySelector('#ok').onclick = () => save(false); m.querySelector('#ok2').onclick = () => save(true);
};
G.planForm = (p = {}) => {
  const m = modal(`<h3>${p.id ? 'Tarifni tahrirlash' : 'Yangi tarif'}</h3><label>Nomi</label><input name="name" value="${E(p.name)}"><label>Muddati (kun)</label><input name="days" type="number" value="${p.days || 30}"><label>Mashg'ulotlar soni (bo'sh = cheksiz)</label><input name="visits" type="number" value="${p.visits ?? ''}"><label>Narx (so'm)</label><input name="price" type="number" value="${p.price ?? ''}"><label>Holat</label><select name="active"><option value="1">faol</option><option value="0" ${p.id && !p.active ? 'selected' : ''}>yashirin</option></select><br><br><button id="ok">Saqlash</button>`);
  m.querySelector('#ok').onclick = () => act(async () => { const b = { name: val(m, 'name').trim(), days: num(val(m, 'days')), visits: num(val(m, 'visits')), price: num(val(m, 'price')), active: val(m, 'active') === '1' }; await q(p.id ? sb.from('gym_plans').update(b).eq('id', p.id) : sb.from('gym_plans').insert(b)); m.remove(); pages.plans() });
};
G.trainerForm = (t = {}) => {
  const m = modal(`<h3>${t.id ? 'Murabbiy' : 'Yangi murabbiy'}</h3><div class="row">${t.photo_url ? `<img src="${E(t.photo_url)}" style="width:64px;height:64px;border-radius:50%;object-fit:cover">` : ''}<div style="flex:1"><label>Rasm (JPG/PNG/WebP, 3 MB gacha)</label><input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></div></div><label>Ism</label><input name="name" value="${E(t.name)}"><label>Telefon</label><input name="phone" value="${E(t.phone)}"><label>Telegram ID (botga /id yozdirib oling; bo'sh bo'lishi mumkin)</label><input name="tg" type="number" value="${t.tg_id ?? ''}"><label>PT narxi (so'm)</label><input name="price" type="number" value="${t.pt_price ?? 0}"><label>Holat</label><select name="active"><option value="1">faol</option><option value="0" ${t.id && !t.active ? 'selected' : ''}>nofaol</option></select><br><br><button id="ok">Saqlash</button>`);
  m.querySelector('#ok').onclick = () => act(async () => {
    const b = { name: val(m, 'name').trim(), phone: val(m, 'phone') || null, tg_id: num(val(m, 'tg')), pt_price: num(val(m, 'price')) || 0, active: val(m, 'active') === '1' };
    const f = m.querySelector('[name=photo]').files[0];
    if (f) {
      if (f.size > 3 * 1024 * 1024) throw new Error('Rasm 3 MB dan katta');
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[f.type]; if (!ext) throw new Error('Faqat JPG, PNG yoki WebP');
      const path = `trainers/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const up = await sb.storage.from('gym-photos').upload(path, f, { contentType: f.type, cacheControl: '31536000' });
      if (up.error) throw new Error(up.error.message);
      b.photo_url = sb.storage.from('gym-photos').getPublicUrl(path).data.publicUrl;
    }
    await q(t.id ? sb.from('gym_trainers').update(b).eq('id', t.id) : sb.from('gym_trainers').insert(b)); m.remove(); pages.pt();
  });
};
G.ptForm = async () => {
  const tr = await q(sb.from('gym_trainers').select('id,name').eq('active', true).eq('archived', false));
  pickMember(mid => {
    const m = modal(`<h3>PT yozish</h3><label>Murabbiy</label><select name="t">${tr.map(t => `<option value="${t.id}">${E(t.name)}</option>`).join('')}</select><label>Sana va vaqt (Toshkent)</label><input name="at" type="datetime-local"><br><br><button id="ok">Yozish</button>`);
    m.querySelector('#ok').onclick = () => act(async () => { if (!val(m, 'at')) throw new Error('Vaqtni tanlang'); await q(sb.from('gym_pt').insert({ member_id: mid, trainer_id: +val(m, 't'), starts_at: new Date(val(m, 'at') + ':00+05:00').toISOString() })); m.remove(); pages.pt() });
  });
};
G.ptSet = (id, status) => act(async () => { await q(sb.from('gym_pt').update({ status }).eq('id', id)); pages.pt() });
G.classForm = () => {
  const m = modal(`<h3>Yangi dars</h3><label>Nomi</label><input name="title"><label>Murabbiy</label><select name="t"><option value="">—</option>${(G.trainers || []).map(t => `<option value="${t.id}">${E(t.name)}</option>`).join('')}</select><label>Kun</label><select name="d">${[1, 2, 3, 4, 5, 6, 0].map(i => `<option value="${i}">${DAYS[i]}</option>`).join('')}</select><label>Vaqt</label><input name="time" type="time" value="18:00"><label>Joylar soni</label><input name="cap" type="number"><br><br><button id="ok">Saqlash</button>`);
  m.querySelector('#ok').onclick = () => act(async () => { await q(sb.from('gym_classes').insert({ title: val(m, 'title').trim(), trainer_id: num(val(m, 't')), weekday: +val(m, 'd'), time: val(m, 'time'), capacity: num(val(m, 'cap')) })); m.remove(); pages.classes() });
};
G.delClass = id => act(async () => { await q(sb.from('gym_classes').delete().eq('id', id)); pages.classes() });
G.delExp = id => confirm("Chiqim o'chirilsinmi?") && act(async () => { await q(sb.from('gym_expenses').delete().eq('id', id)); pages.kassa() });
G.delStaff = id => confirm("Xodim o'chirilsinmi?") && act(async () => { await q(sb.from('gym_staff').delete().eq('id', id)); pages.settings() });
G.remind = () => confirm('Botga ulangan qarzdorlarga eslatma yuborilsinmi?') && act(async () => { const r = await fn('debt_remind'); toast(`Yuborildi: ${r.sent}/${r.total}`) });

sb.auth.getSession().then(({ data }) => data.session && act(start));
