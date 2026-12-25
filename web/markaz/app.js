import { connect, DEMO } from './data.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const som = n => Number(n || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ') + ' so\'m';
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' });
const thisMonth = () => today().slice(0, 7);
const METHODS = ['Naqd', 'Karta', 'Click', 'Payme', 'O\'tkazma'];
const STATUSES = [['yangi', 'Yangi'], ['boglanildi', 'Bog\'lanildi'], ['sinov', 'Sinov darsi'], ['yozildi', 'Yozildi'], ['rad', 'Rad etdi']];

let db, me, S = {}, month = thisMonth(), search = '', attGroup = '', attDay = today();
const staff = () => me.member.role !== 'teacher';
const byId = (t, id) => S[t].find(r => r.id === id);
const nameOf = (t, id) => byId(t, id)?.name ?? '—';
const balance = id => sum(S.mz_payments.filter(p => p.student_id === id)) - sum(S.mz_charges.filter(c => c.student_id === id));
const sum = rows => rows.reduce((a, r) => a + Number(r.amount), 0);
const activeIn = gid => S.mz_enrollments.filter(e => e.group_id === gid && !e.left_at && !byId('mz_students', e.student_id)?.archived);
const opts = (rows, empty) => (empty ? [['', empty]] : []).concat(rows.map(r => [r.id, r.name]));

async function load() {
  const teacher = ['mz_teachers', 'mz_groups', 'mz_students', 'mz_enrollments', 'mz_attendance'];
  const all = [...teacher, 'mz_charges', 'mz_payments', 'mz_expenses', 'mz_leads', 'mz_invites', 'mz_members'];
  const tables = staff() ? all : teacher;
  const rows = await Promise.all(tables.map(t => db.list(t)));
  S = Object.fromEntries(all.map(t => [t, rows[tables.indexOf(t)] || []]));
}

// Xatoni ko'rsatib, ma'lumotni qayta yuklaydi
async function run(fn) {
  try { await fn(); await load(); render(); return true; }
  catch (e) { alert(e.message); return false; }
}

// Umumiy forma oynasi. fields: [nom, yorliq, {type, options, value, required}]
function form(title, fields, onSave) {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog"><h2 style="margin-top:0">${esc(title)}</h2>${fields.map(([n, label, o = {}]) =>
    `<label>${esc(label)}${o.options
      ? `<select name="${n}" ${o.required ? 'required' : ''}>${o.options.map(([v, t]) => `<option value="${esc(v)}" ${String(o.value ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`
      : `<input name="${n}" type="${o.type || 'text'}" value="${esc(o.value)}" ${o.required ? 'required' : ''} ${o.type === 'number' ? 'min="0"' : ''}>`}</label>`).join('')}
    <div class="bar"><button class="pri" value="ok">Saqlash</button><button value="no" formnovalidate>Bekor qilish</button></div></form>`;
  d.querySelector('form').onsubmit = async ev => {
    ev.preventDefault();
    if (ev.submitter.value !== 'ok') return d.close();
    const data = {};
    for (const [n, , o = {}] of fields) {
      const v = ev.target.elements[n].value.trim();
      data[n] = v === '' ? null : o.type === 'number' ? Number(v) : v;
    }
    ev.submitter.disabled = true;
    if (await run(() => onSave(data))) d.close(); else ev.submitter.disabled = false;
  };
  d.showModal();
}
const edit = (table, row, title, fields) => form(title, fields.map(([n, l, o = {}]) => [n, l, { ...o, value: row ? row[n] : o.value }]),
  data => {
    // Bo'sh maydonlar bazadagi standart qiymatni buzmasin
    for (const k of ['note', 'salary_percent', 'salary_fixed']) if (k in data && data[k] === null) data[k] = k === 'note' ? '' : 0;
    return row ? db.update(table, row.id, data) : db.insert(table, data);
  });

const table = (head, rows) => rows.length
  ? `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`
  : '<p class="mut">Hozircha ma\'lumot yo\'q.</p>';
const btn = (act, label, id = '', cls = '') => `<button data-act="${act}" data-id="${esc(id)}" class="${cls}">${label}</button>`;
const bal = n => `<span class="${n < 0 ? 'neg' : n > 0 ? 'pos' : ''}">${som(n)}</span>`;
const monthInput = () => `<input type="month" id="month" value="${month}">`;

// ---------------- Sahifalar ----------------
const PAGES = {
  asosiy: ['Asosiy', () => {
    const pays = S.mz_payments.filter(p => p.day.startsWith(month)), exps = S.mz_expenses.filter(e => e.day.startsWith(month));
    const active = S.mz_students.filter(s => !s.archived);
    const debt = active.reduce((a, s) => a + Math.max(0, -balance(s.id)), 0);
    const salaries = S.mz_teachers.map(t => {
      const groups = S.mz_groups.filter(g => g.teacher_id === t.id).map(g => g.id);
      const base = sum(S.mz_charges.filter(c => c.month.startsWith(month) && groups.includes(c.group_id)));
      return [esc(t.name), som(base), t.salary_percent + '%', som(t.salary_fixed), som(Math.round(base * t.salary_percent / 100) + Number(t.salary_fixed))];
    });
    const stat = (l, v) => `<div class="card"><span>${l}</span><b>${v}</b></div>`;
    return `<div class="bar">${monthInput()}</div><div class="stats">${stat('O\'quvchilar', active.length)}${stat('Guruhlar', S.mz_groups.filter(g => !g.archived).length)}
      ${stat('Tushum', som(sum(pays)))}${stat('Xarajat', som(sum(exps)))}${stat('Kassa farqi', som(sum(pays) - sum(exps)))}${stat('Umumiy qarz', som(debt))}</div>
      <h2>O'qituvchilar oyligi (hisoblangan to'lovlardan)</h2>${table(['O\'qituvchi', 'Guruhlar hisobi', 'Foiz', 'Belgilangan', 'Oylik'], salaries)}
      <p class="mut">To'langan oylikni «Xarajatlar»ga «Oylik» toifasida kiriting.</p>`;
  }],
  lidlar: ['Lidlar', () => `<div class="bar">${btn('lead', '+ Lid', '', 'pri')}</div>${table(['Ism', 'Telefon', 'Kurs', 'Manba', 'Holat', ''],
    [...S.mz_leads].sort((a, b) => String(b.created_at).localeCompare(a.created_at)).map(l => [esc(l.name), esc(l.phone), esc(l.course), esc(l.source),
      esc(STATUSES.find(s => s[0] === l.status)?.[1]), btn('lead', 'Tahrirlash', l.id) + ' ' + (l.status !== 'yozildi' ? btn('convert', 'O\'quvchiga aylantirish', l.id) : '')]))}`],
  oquvchilar: ['O\'quvchilar', () => {
    const rows = S.mz_students.filter(s => (s.name + ' ' + (s.phone || '')).toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => a.archived - b.archived || a.name.localeCompare(b.name));
    return `<div class="bar">${staff() ? btn('student', '+ O\'quvchi', '', 'pri') : ''}<input id="search" placeholder="Qidirish…" value="${esc(search)}"></div>
      ${table(['Ism', 'Telefon', 'Ota-ona', 'Guruhlar', ...(staff() ? ['Balans', ''] : [])], rows.map(s => [
        esc(s.name) + (s.archived ? ' <span class="mut">(arxiv)</span>' : ''), esc(s.phone), esc(s.parent_phone),
        esc(S.mz_enrollments.filter(e => e.student_id === s.id && !e.left_at).map(e => nameOf('mz_groups', e.group_id)).join(', ')),
        ...(staff() ? [bal(balance(s.id)), btn('pay', 'To\'lov', s.id) + ' ' + btn('card', 'Ochish', s.id)] : [])]))}`;
  }],
  guruhlar: ['Guruhlar', () => `<div class="bar">${staff() ? btn('group', '+ Guruh', '', 'pri') : ''}</div>
    ${table(['Guruh', 'O\'qituvchi', 'Kunlar', 'Vaqt', 'Xona', 'O\'quvchi', ...(staff() ? ['Narx', ''] : [])],
      S.mz_groups.filter(g => !g.archived).map(g => [esc(g.name), esc(nameOf('mz_teachers', g.teacher_id)), esc(g.days), esc(g.start_time), esc(g.room), activeIn(g.id).length,
        ...(staff() ? [som(g.fee), btn('group', 'Tahrirlash', g.id) + ' ' + btn('enroll', '+ O\'quvchi', g.id) + ' ' + btn('archive-group', 'Arxivlash', g.id)] : [])]))}`],
  davomat: ['Davomat', () => {
    const groups = S.mz_groups.filter(g => !g.archived);
    if (!groups.some(g => g.id === attGroup)) attGroup = groups[0]?.id || '';
    const rows = activeIn(attGroup).map(e => {
      const a = S.mz_attendance.find(x => x.group_id === attGroup && x.student_id === e.student_id && x.day === attDay);
      return [esc(nameOf('mz_students', e.student_id)),
        `<select data-att="${esc(e.student_id)}"><option value="">—</option><option value="1" ${a?.present ? 'selected' : ''}>Keldi</option><option value="0" ${a && !a.present ? 'selected' : ''}>Kelmadi</option></select>`];
    });
    return `<div class="bar"><select id="attGroup">${groups.map(g => `<option value="${esc(g.id)}" ${g.id === attGroup ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
      <input type="date" id="attDay" value="${attDay}">${rows.length ? btn('save-att', 'Saqlash', '', 'pri') : ''}</div>${table(['O\'quvchi', 'Holat'], rows)}`;
  }],
  tolovlar: ['To\'lovlar', () => {
    const debtors = S.mz_students.map(s => [s, balance(s.id)]).filter(([, b]) => b < 0).sort((a, b) => a[1] - b[1]);
    return `<div class="bar">${monthInput()}${btn('charge', 'Shu oyni hisoblash', '', 'pri')}</div>
      <h2>Qarzdorlar (${debtors.length})</h2>${table(['O\'quvchi', 'Telefon', 'Qarz', ''], debtors.map(([s, b]) => [esc(s.name), esc(s.parent_phone || s.phone), `<span class="neg">${som(-b)}</span>`, btn('pay', 'To\'lov', s.id)]))}
      <h2>Oy to'lovlari</h2>${table(['Sana', 'O\'quvchi', 'Summa', 'Usul', 'Izoh', ''], S.mz_payments.filter(p => p.day.startsWith(month)).sort((a, b) => b.day.localeCompare(a.day))
        .map(p => [p.day, esc(nameOf('mz_students', p.student_id)), som(p.amount), esc(p.method), esc(p.note), btn('del-pay', 'O\'chirish', p.id)]))}`;
  }],
  xarajatlar: ['Xarajatlar', () => `<div class="bar">${monthInput()}${btn('expense', '+ Xarajat', '', 'pri')}</div>
    ${table(['Sana', 'Toifa', 'Summa', 'Izoh', ''], S.mz_expenses.filter(e => e.day.startsWith(month)).sort((a, b) => b.day.localeCompare(a.day))
      .map(e => [e.day, esc(e.category), som(e.amount), esc(e.note), btn('del-exp', 'O\'chirish', e.id)]))}`],
  xodimlar: ['Xodimlar', () => {
    const owner = me.member.role === 'owner';
    return `<div class="bar">${btn('teacher', '+ O\'qituvchi', '', 'pri')}${owner ? btn('invite-admin', 'Administrator taklif qilish') : ''}</div>
      ${table(['O\'qituvchi', 'Telefon', 'Foiz', 'Belgilangan', ''], S.mz_teachers.map(t => [esc(t.name), esc(t.phone), t.salary_percent + '%', som(t.salary_fixed),
        btn('teacher', 'Tahrirlash', t.id) + ' ' + (owner ? btn('invite', 'Kirish kodi', t.id) : '')]))}
      ${owner ? `<h2>Tizimga kirgan xodimlar</h2>${table(['Ism', 'Rol', ''], S.mz_members.filter(m => m.role !== 'owner').map(m => [esc(m.full_name), m.role === 'admin' ? 'Administrator' : 'O\'qituvchi', btn('del-member', 'O\'chirish', m.user_id)]))}
      <h2>Ishlatilmagan kodlar (7 kun amal qiladi)</h2>${table(['Kod', 'Kim uchun', ''], S.mz_invites.map(i => [`<b>${esc(i.code)}</b>`, i.role === 'admin' ? 'Administrator' : esc(nameOf('mz_teachers', i.teacher_id)), btn('del-invite', 'O\'chirish', i.code)]))}` : ''}`;
  }]
};
const TEACHER_PAGES = ['davomat', 'guruhlar', 'oquvchilar'];

// ---------------- Amallar ----------------
const leadForm = l => edit('mz_leads', l, 'Lid', [['name', 'Ism', { required: true }], ['phone', 'Telefon'], ['course', 'Kurs'], ['source', 'Qayerdan bildi'], ['note', 'Izoh'],
  ['status', 'Holat', { options: STATUSES, value: 'yangi' }]]);
const studentFields = [['name', 'Ism familiya', { required: true }], ['phone', 'Telefon'], ['parent_phone', 'Ota-ona telefoni'], ['note', 'Izoh']];
const confirmDel = (t, id, key) => confirm('O\'chirilsinmi?') && run(() => db.remove(t, id, key));
const invite = async row => {
  let code;
  if (await run(async () => { code = (await db.insert('mz_invites', row)).code; })) prompt('Xodimga shu kodni bering (bir martalik, 7 kun):', code);
};

const ACTIONS = {
  lead: id => leadForm(byId('mz_leads', id)),
  convert: id => {
    const l = byId('mz_leads', id);
    form('O\'quvchiga aylantirish', studentFields.map(([n, t, o]) => [n, t, { ...o, value: l[n] }]), async d => {
      await db.insert('mz_students', { ...d, note: d.note || '' });
      await db.update('mz_leads', id, { status: 'yozildi' });
    });
  },
  student: id => edit('mz_students', byId('mz_students', id), 'O\'quvchi', studentFields),
  card: id => {
    const s = byId('mz_students', id), d = $('#dlg');
    const enr = S.mz_enrollments.filter(e => e.student_id === id && !e.left_at);
    const att = S.mz_attendance.filter(a => a.student_id === id);
    d.innerHTML = `<h2 style="margin-top:0">${esc(s.name)}</h2><p>Balans: ${bal(balance(id))}<br>Davomat: ${att.filter(a => a.present).length}/${att.length}</p>
      <div class="bar">${btn('student', 'Tahrirlash', id)}${btn('toggle-archive', s.archived ? 'Arxivdan chiqarish' : 'Arxivlash', id)}</div>
      <h2>Guruhlar</h2>${table(['Guruh', 'Narx', ''], enr.map(e => [esc(nameOf('mz_groups', e.group_id)), som(e.fee ?? byId('mz_groups', e.group_id)?.fee), btn('leave', 'Chiqarish', e.id)]))}
      <h2>Hisoblangan oylar</h2>${table(['Oy', 'Guruh', 'Summa', ''], S.mz_charges.filter(c => c.student_id === id).sort((a, b) => b.month.localeCompare(a.month))
        .map(c => [c.month.slice(0, 7), esc(nameOf('mz_groups', c.group_id)), som(c.amount), btn('del-charge', 'O\'chirish', c.id)]))}
      <p>${btn('close', 'Yopish')}</p>`;
    d.showModal();
  },
  close: () => $('#dlg').close(),
  'toggle-archive': id => { $('#dlg').close(); run(() => db.update('mz_students', id, { archived: !byId('mz_students', id).archived })); },
  leave: id => { if (confirm('Guruhdan chiqarilsinmi?')) { $('#dlg').close(); run(() => db.update('mz_enrollments', id, { left_at: today() })); } },
  'del-charge': id => { $('#dlg').close(); confirmDel('mz_charges', id); },
  pay: id => form('To\'lov: ' + nameOf('mz_students', id), [['amount', 'Summa (so\'m)', { type: 'number', required: true, value: balance(id) < 0 ? -balance(id) : '' }],
    ['method', 'Usul', { options: METHODS.map(m => [m, m]) }], ['day', 'Sana', { type: 'date', required: true, value: today() }], ['note', 'Izoh']],
    d => db.insert('mz_payments', { ...d, student_id: id })),
  'del-pay': id => confirmDel('mz_payments', id),
  group: id => edit('mz_groups', byId('mz_groups', id), 'Guruh', [['name', 'Nomi', { required: true }], ['course', 'Kurs'],
    ['teacher_id', 'O\'qituvchi', { options: opts(S.mz_teachers, '—') }], ['days', 'Dars kunlari'], ['start_time', 'Vaqti', { type: 'time' }], ['room', 'Xona'],
    ['fee', 'Oylik to\'lov (so\'m)', { type: 'number', required: true }]]),
  'archive-group': id => confirm('Guruh arxivlansinmi?') && run(() => db.update('mz_groups', id, { archived: true })),
  enroll: gid => {
    const inGroup = new Set(activeIn(gid).map(e => e.student_id));
    form('Guruhga qo\'shish', [['student_id', 'O\'quvchi', { required: true, options: opts(S.mz_students.filter(s => !s.archived && !inGroup.has(s.id)), 'Tanlang') }],
      ['fee', 'Chegirmali narx (bo\'sh = guruh narxi)', { type: 'number' }], ['joined', 'Qo\'shilgan sana', { type: 'date', required: true, value: today() }]], d => {
      // Avval chiqib ketgan bo'lsa, eski yozuvni qayta ochamiz
      const old = S.mz_enrollments.find(e => e.group_id === gid && e.student_id === d.student_id);
      return old ? db.update('mz_enrollments', old.id, { ...d, left_at: null }) : db.insert('mz_enrollments', { ...d, group_id: gid });
    });
  },
  'save-att': () => {
    const rows = [...document.querySelectorAll('[data-att]')].filter(s => s.value !== '')
      .map(s => ({ group_id: attGroup, student_id: s.dataset.att, day: attDay, present: s.value === '1' }));
    run(async () => { await db.attendance(rows); }).then(ok => ok && alert('Saqlandi'));
  },
  charge: async () => {
    if (!confirm(`${month} oyi uchun guruhlardagi o'quvchilarga to'lov hisoblansinmi?`)) return;
    let n;
    if (await run(async () => { n = await db.rpc('mz_charge_month', { p_month: month + '-01' }); })) alert(`${n} ta yangi hisob yozildi`);
  },
  expense: () => edit('mz_expenses', null, 'Xarajat', [['amount', 'Summa (so\'m)', { type: 'number', required: true }],
    ['category', 'Toifa', { options: ['Oylik', 'Ijara', 'Kommunal', 'Reklama', 'Jihoz', 'Boshqa'].map(x => [x, x]) }],
    ['day', 'Sana', { type: 'date', required: true, value: today() }], ['note', 'Izoh']]),
  'del-exp': id => confirmDel('mz_expenses', id),
  teacher: id => edit('mz_teachers', byId('mz_teachers', id), 'O\'qituvchi', [['name', 'Ism familiya', { required: true }], ['phone', 'Telefon'],
    ['salary_percent', 'Foiz (%)', { type: 'number' }], ['salary_fixed', 'Belgilangan oylik (so\'m)', { type: 'number' }]]),
  invite: id => invite({ role: 'teacher', teacher_id: id }),
  'invite-admin': () => invite({ role: 'admin' }),
  'del-member': id => confirmDel('mz_members', id, 'user_id'),
  'del-invite': code => confirmDel('mz_invites', code, 'code'),
  logout: async () => { if (DEMO && !confirm('Demo ma\'lumotlar boshlang\'ich holatga qaytarilsinmi?')) return; await db.signOut(); location.reload(); },
  platform: () => platformPage(),
  extend: async id => {
    const until = prompt('Obuna qaysi sanagacha? (YYYY-MM-DD)');
    if (!until) return;
    try { await db.rpc('mz_platform_extend', { p_center: id, p_until: until }); await platformPage(); } catch (e) { alert(e.message); }
  }
};

async function platformPage() {
  try {
    const rows = await db.rpc('mz_platform_centers', {});
    $('#app').innerHTML = `<main><div class="bar"><a href="">← Orqaga</a></div><h1>Mijoz markazlar</h1>${table(['Markaz', 'Telefon', 'O\'quvchi', 'Obuna', ''],
      rows.map(c => [esc(c.name), esc(c.phone), c.students, `<span class="${c.paid_until < today() ? 'neg' : ''}">${c.paid_until}</span>`, btn('extend', 'Uzaytirish', c.id)]))}</main>`;
  } catch (e) { alert(e.message); }
}

function render() {
  const keys = staff() ? Object.keys(PAGES) : TEACHER_PAGES;
  const page = keys.includes(location.hash.slice(1)) ? location.hash.slice(1) : keys[0];
  const expired = me.center.paid_until < today();
  $('#app').innerHTML = `<div class="layout"><nav><b>${esc(me.center.name)}</b>${keys.map(k => `<a href="#${k}" class="${k === page ? 'on' : ''}">${PAGES[k][0]}</a>`).join('')}
    ${me.platform ? '<a href="#" data-act="platform">Mijozlar</a>' : ''}<a href="#" data-act="logout">${DEMO ? 'Demoni tozalash' : 'Chiqish'}</a></nav>
    <main>${DEMO ? '<div class="note">Demo rejim: ma\'lumotlar faqat shu brauzerda saqlanadi.</div>' : ''}
    ${expired ? '<div class="note">Obuna muddati tugagan: ma\'lumotlarni ko\'rish mumkin, o\'zgartirib bo\'lmaydi.</div>' : ''}
    <h1>${PAGES[page][0]}</h1>${PAGES[page][1]()}</main></div>`;
}

// ---------------- Kirish ----------------
function authPage(msg = '') {
  $('#app').innerHTML = `<form class="auth card"><h1>O'quv markaz CRM</h1><p class="neg">${esc(msg)}</p>
    <label>Email<input name="email" type="email" required></label><label>Parol<input name="password" type="password" minlength="6" required></label>
    <div class="bar"><button class="pri" value="in">Kirish</button><button value="up">Ro'yxatdan o'tish</button></div></form>`;
  $('form.auth').onsubmit = async ev => {
    ev.preventDefault();
    const { email, password } = ev.target.elements;
    try { await db[ev.submitter.value === 'up' ? 'signUp' : 'signIn'](email.value, password.value); await start(); }
    catch (e) { authPage(e.message); }
  };
}
function onboarding() {
  $('#app').innerHTML = `<div class="auth">
    <form class="card" id="new"><h1>Yangi markaz</h1><label>Markaz nomi<input name="name" required></label><label>Telefon<input name="phone"></label>
      <label>Ismingiz<input name="me" required></label><button class="pri">Yaratish (14 kun bepul)</button></form><br>
    <form class="card" id="join"><h1>Xodim sifatida</h1><label>Taklif kodi<input name="code" required></label><label>Ismingiz<input name="me" required></label><button>Qo'shilish</button></form>
    <p>${btn('logout', 'Chiqish')}</p></div>`;
  const submit = (sel, fn) => $(sel).onsubmit = async ev => {
    ev.preventDefault();
    try { await fn(ev.target.elements); await start(); } catch (e) { alert(e.message); }
  };
  submit('#new', f => db.rpc('mz_create_center', { p_name: f.name.value, p_phone: f.phone.value, p_full_name: f.me.value }));
  submit('#join', f => db.rpc('mz_join', { p_code: f.code.value, p_full_name: f.me.value }));
}

async function start() {
  me = await db.me();
  if (!me) return authPage();
  if (!me.member) return onboarding();
  await load();
  render();
}

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  ev.preventDefault();
  ACTIONS[el.dataset.act](el.dataset.id);
});
document.addEventListener('change', ev => {
  const { id, value } = ev.target;
  if (id === 'month' && value) month = value;
  else if (id === 'attGroup') attGroup = value;
  else if (id === 'attDay' && value) attDay = value;
  else return;
  render();
});
document.addEventListener('input', ev => {
  if (ev.target.id !== 'search') return;
  search = ev.target.value;
  render();
  const i = $('#search'); i.focus(); i.setSelectionRange(search.length, search.length);
});
window.addEventListener('hashchange', () => me?.member && render());

connect().then(c => { db = c; return start(); }).catch(e => { $('#app').innerHTML = `<p class="auth neg">${esc(e.message)}</p>`; });
