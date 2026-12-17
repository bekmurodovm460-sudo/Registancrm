// =========================================================
// KITOBXONLIK AKADEMIYASI — CRM
// Rollar: admin (hammasi) · moderator (kitob, test, taqriz, guruh) · kassir (a'zolar, kassa)
// =========================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

const { SUPABASE_URL, SUPABASE_KEY } = window.KA_CONFIG;
// Registan CRM bilan bitta domen va bitta Supabase loyiha — sessiya alohida kalitda saqlanadi,
// aks holda Registan'ga kirgan hisob Akademiya paneliga ham avtomatik kirib qolardi.
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ka-academy-auth' } });

const S = { me: null, view: 'dashboard', settings: {}, cache: {} };
window.S = S; // inline onclick'lar (S.libTab=..., S.tourId=...) uchun
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = d => (d ? new Date(d).toLocaleString('uz-UZ', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const fmtDay = d => (d ? new Date(d).toLocaleDateString('uz-UZ') : '—');
const money = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so‘m';
const role = () => S.me?.role;
const is = (...r) => r.includes(role());
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
// O'zbekcha sana (brauzerda uz-UZ ma'lumotlari bo'lmasa ham to'g'ri chiqadi)
const OY = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const HAFTA = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const hm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const dayMon = d => `${d.getDate()}-${OY[d.getMonth()]}`;

function toast(msg, ok = true) {
  const t = $('toast');
  t.textContent = (ok ? '✅ ' : '⚠️ ') + msg;
  t.style.background = ok ? 'linear-gradient(135deg,#4f46e5,#7c3aed)' : 'linear-gradient(135deg,#ff6b6b,#e11d48)';
  t.classList.remove('opacity-0', 'translate-y-4');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add('opacity-0', 'translate-y-4'), 3200);
}
function modal(html) { $('modal-box').innerHTML = `<button class="absolute top-3 right-4 text-xl text-slate-400" onclick="closeModal()">✕</button>${html}`; $('modal').classList.remove('hidden'); }
window.closeModal = () => { $('modal').classList.add('hidden'); $('modal-box').innerHTML = ''; };

async function fn(action, body = {}) {
  const { data, error } = await sb.functions.invoke('ka-admin', { body: { action, ...body } });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { /* */ }
    return { ok: false, error: msg };
  }
  return data;
}
async function mediaUrl(fileId) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/ka-admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ action: 'media', fileId })
  });
  if (!res.ok) throw new Error('Fayl olinmadi');
  return URL.createObjectURL(await res.blob());
}
const chk = (error, okMsg) => { if (error) { toast(error.message || String(error), false); return false; } if (okMsg) toast(okMsg); return true; };

// =========================================================
// Kirish
// =========================================================
let signUp = false;
$('a-toggle').onclick = () => {
  signUp = !signUp;
  $('name-wrap').style.display = signUp ? 'block' : 'none';
  $('a-btn').textContent = signUp ? 'Ro‘yxatdan o‘tish' : 'Kirish';
  $('a-toggle').textContent = signUp ? 'Hisobim bor — kirish' : 'Yangi xodim — ro‘yxatdan o‘tish';
};
$('a-btn').onclick = async () => {
  const email = $('a-email').value.trim(), password = $('a-pass').value;
  $('a-msg').textContent = '';
  if (!email || password.length < 6) { $('a-msg').textContent = 'Email va kamida 6 belgili parol kiriting'; return; }
  const r = signUp
    ? await sb.auth.signUp({ email, password, options: { data: { app: 'ka', full_name: $('a-name').value.trim() || email.split('@')[0] }, emailRedirectTo: window.Capacitor?.isNativePlatform?.() ? undefined : location.origin + location.pathname } })
    : await sb.auth.signInWithPassword({ email, password });
  if (r.error) { $('a-msg').textContent = r.error.message; return; }
  if (signUp && !r.data.session) { $('a-msg').style.color = '#059669'; $('a-msg').textContent = 'Emailingizga tasdiqlash xati yuborildi.'; return; }
  boot();
};
// 📲 Parolsiz kirish: botdagi bir martalik kod → sessiya
async function codeLogin(code) {
  $('a-msg').style.color = ''; $('a-msg').textContent = '';
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length < 8) { $('a-msg').textContent = 'Botdan kelgan 8 belgili kodni kiriting'; return; }
  $('c-btn').disabled = true; $('c-btn').textContent = '⏳ Tekshirilmoqda…';
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/ka-admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY }, body: JSON.stringify({ action: 'code_login', code: clean }) });
    const r = await res.json().catch(() => ({ ok: false, error: 'Tarmoq xatosi' }));
    if (!r.ok) throw new Error(r.error || 'Kirib bo‘lmadi');
    const { error } = await sb.auth.setSession({ access_token: r.access_token, refresh_token: r.refresh_token });
    if (error) throw error;
    if (location.hash.startsWith('#kod=')) history.replaceState(null, '', location.pathname + location.search);
    boot();
  } catch (e) { $('a-msg').textContent = e.message || String(e); }
  finally { $('c-btn').disabled = false; $('c-btn').textContent = 'Kod bilan kirish'; }
}
$('c-btn').onclick = () => codeLogin($('c-code').value);
$('c-code').addEventListener('keydown', e => { if (e.key === 'Enter') codeLogin($('c-code').value); });
$('c-code').addEventListener('input', e => {
  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  e.target.value = v.length > 4 ? `${v.slice(0, 4)}-${v.slice(4)}` : v;
});
// Botdagi “🌐 Brauzerda ochish” havolasi: #kod=XXXXXXXX
if (location.hash.startsWith('#kod=')) { const k = location.hash.slice(5); setTimeout(() => { $('c-code').value = k; codeLogin(k); }, 50); }

window.logout = async () => {
  if (window.KA_DEMO) return window.stopDemo(); await sb.auth.signOut(); location.reload(); };

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  ['auth', 'app', 'pending'].forEach(id => $(id).classList.add('hidden'));
  if (!session) { $('auth').classList.remove('hidden'); return; }
  let { data: me } = await sb.from('ka_staff').select('*').eq('id', session.user.id).maybeSingle();
  if (!me) { // boshqa tizim (Registan CRM) hisobi bilan kirgan — Akademiyaga ariza
    await sb.rpc('ka_join');
    ({ data: me } = await sb.from('ka_staff').select('*').eq('id', session.user.id).maybeSingle());
  }
  if (!me || me.role === 'pending') { $('pending').classList.remove('hidden'); return; }
  S.me = me;
  $('me-name').textContent = me.full_name || me.email;
  $('me-role').textContent = { admin: '👑 Admin', moderator: '🎓 Moderator / ustoz', kassir: '💳 Kassir' }[me.role];
  $('app').classList.remove('hidden');
  await loadSettings();
  buildNav();
  const v = location.hash.startsWith('#kod=') ? '' : location.hash.slice(1);
  go(NAV.some(n => n.id === v && n.roles.includes(role())) ? v : 'home');
  if (new URLSearchParams(location.search).get('go') === 'new' && is('admin', 'moderator')) setTimeout(() => newLesson(), 400);
  subscribe();
}

async function loadSettings() {
  const { data } = await sb.from('ka_settings').select('key,value');
  S.settings = Object.fromEntries((data || []).map(r => [r.key, r.value]));
}

// =========================================================
// Navigatsiya
// =========================================================
const NAV = [
  { sep: 'VIDEO-DARSLAR', roles: ['admin', 'moderator'] },
  { id: 'home', icon: '🏠', label: 'Bosh sahifa', roles: ['admin', 'moderator', 'kassir'] },
  { id: 'chats', icon: '💬', label: 'Chatlar', roles: ['admin', 'moderator'], badge: 'tab_chats' },
  { id: 'lessons', icon: '📅', label: 'Darslar jadvali', roles: ['admin', 'moderator'] },
  { id: 'videos', icon: '🎞', label: 'Video darslar', roles: ['admin', 'moderator'] },
  { id: 'recordings', icon: '🎬', label: 'Yozuvlar', roles: ['admin', 'moderator'] },
  { sep: 'CRM', roles: ['admin', 'moderator', 'kassir'] },
  { id: 'dashboard', icon: '📊', label: 'Statistika', roles: ['admin', 'moderator', 'kassir'] },
  { id: 'members', icon: '👤', label: 'A’zolar', roles: ['admin', 'moderator', 'kassir'] },
  { id: 'courses', icon: '🎓', label: 'Kurs arizalari', roles: ['admin', 'moderator', 'kassir'] },
  { id: 'books', icon: '📚', label: 'Kitoblar', roles: ['admin', 'moderator'] },
  { id: 'collections', icon: '🔥', label: 'To‘plamlar va mutolaa', roles: ['admin', 'moderator'] },
  { id: 'corporate', icon: '🏢', label: 'Korporativ mutolaa', roles: ['admin', 'moderator'] },
  { id: 'tests', icon: '📝', label: 'Kitob testlari', roles: ['admin', 'moderator'] },
  { id: 'reviews', icon: '🎙', label: 'Audio taqrizlar', roles: ['admin', 'moderator'], badge: 'reviews_new' },
  { id: 'chapters', icon: '🎧', label: 'Bob tekshiruvlari', roles: ['admin', 'moderator'], badge: 'chk_new' },
  { id: 'groups', icon: '👥', label: 'Guruhlar va chat', roles: ['admin', 'moderator'] },
  { id: 'contests', icon: '🏆', label: 'Tanlovlar', roles: ['admin', 'moderator'] },
  { id: 'sim', icon: '🏁', label: 'Sinov tanlovi', roles: ['admin', 'moderator'] },
  { id: 'battle', icon: '⚔️', label: 'Jang turnirlari', roles: ['admin', 'moderator'] },
  { id: 'fcontest', icon: '👨‍👩‍👧', label: 'Oilaviy tanlov', roles: ['admin', 'moderator', 'kassir'] },
  { sep: 'KUTUBXONA', roles: ['admin', 'moderator', 'kassir'] },
  { id: 'library', icon: '🏛', label: 'Kutubxona', roles: ['admin', 'moderator', 'kassir'] },
  { id: 'family', icon: '💞', label: '«1+3» ota-onalar', roles: ['admin', 'moderator'] },
  { id: 'payroll', icon: '💼', label: 'Buxgalteriya (oylik)', roles: ['admin', 'kassir'] },
  { id: 'finance', icon: '💰', label: 'Moliya', roles: ['admin', 'kassir'] },
  { id: 'kassa', icon: '💳', label: 'Kassa', roles: ['admin', 'kassir'], badge: 'payments_pending' },
  { id: 'broadcast', icon: '📢', label: 'Xabar yuborish', roles: ['admin'] },
  { id: 'settings', icon: '⚙️', label: 'Sozlamalar', roles: ['admin'] },
  { id: 'profile', icon: '🔗', label: 'Profil va bot', roles: ['admin', 'moderator', 'kassir'] }
];
let badges = {};
// Telefon uchun pastki menyu (rolga qarab)
const TABS = {
  host: [['home', '🏠', 'Bosh'], ['chats', '💬', 'Chatlar'], ['lessons', '📅', 'Darslar'], ['courses', '🎓', 'Arizalar']],
  kassir: [['home', '🏠', 'Bosh'], ['courses', '🎓', 'Arizalar'], ['kassa', '💳', 'Kassa'], ['members', '👤', 'A’zolar']]
};
function buildNav() {
  $('nav').innerHTML = NAV.filter(n => n.roles.includes(role())).map(n => n.sep ? `<div class="nav-sep">${n.sep}</div>` : `
    <button onclick="go('${n.id}')" id="nav-${n.id}" class="nav-item w-full text-left px-2.5 py-2 rounded-2xl text-sm font-semibold flex items-center gap-3">
      <span class="nav-ico">${n.icon}</span><span class="flex-1">${n.label}</span>
      ${n.badge && badges[n.badge] ? `<span class="badge bg-rose-500 text-white shadow">${badges[n.badge]}</span>` : ''}
    </button>`).join('');
  $(`nav-${S.view}`)?.classList.add('active');
  const tabs = is('kassir') ? TABS.kassir : TABS.host;
  $('tabbar').innerHTML = tabs.map(([id, i, l]) => `<button class="${S.view === id ? 'on' : ''}" onclick="go('${id}')"><span>${i}</span><span>${l}</span>${badges['tab_' + id] ? `<em class="tb-badge">${badges['tab_' + id] > 99 ? '99+' : badges['tab_' + id]}</em>` : ''}</button>`).join('') +
    `<button onclick="toggleNav()"><span>☰</span><span>Menyu</span></button>`;
}
window.toggleNav = () => {
  const open = $('nav').classList.toggle('hidden') === false;
  $('side-foot').classList.toggle('hidden', !open);
  if (open) scrollTo({ top: 0, behavior: 'smooth' });
};
async function refreshBadges() {
  const { data } = await sb.rpc('ka_dashboard');
  let chk = 0;
  if (is('admin', 'moderator')) chk = (await sb.from('ka_chapter_checks').select('id', { count: 'exact', head: true }).eq('status', 'pending')).count || 0;
  if (data) { badges = { ...data, chk_new: chk, tab_chats: badges.tab_chats }; buildNav(); }
  return data;
}
window.go = v => {
  S.orgId = null;
  S.view = v;
  location.hash = v;
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  $(`nav-${v}`)?.classList.add('active');
  if (window.innerWidth < 1024) { $('nav').classList.add('hidden'); $('side-foot').classList.add('hidden'); scrollTo({ top: 0 }); }
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', (b.getAttribute('onclick') || '').includes(`'${v}'`)));
  if (chatSub && v !== 'groups') { sb.removeChannel(chatSub); chatSub = null; }
  if (v !== 'chats') { document.body.classList.remove('mx-on', 'mx-open'); CH.open = null; CH.pushed = false; if (CH.rec) chatRecCancel(); }
  if (liveSub && v !== 'battle') { sb.removeChannel(liveSub); liveSub = null; }
  render();
};
function render() { (VIEWS[S.view] || VIEWS.dashboard)(); }
const page = (title, sub, right = '') => `
  <div class="flex items-end justify-between gap-3 flex-wrap mb-5">
    <div><h1 class="font-serif text-3xl font-black">${title}</h1>${sub ? `<p class="text-sm text-slate-500 mt-1">${sub}</p>` : ''}</div>
    <div class="flex gap-2 flex-wrap">${right}</div>
  </div>`;

// Realtime: yangi taqriz / to'lov / a'zo — badge va toast
function subscribe() {
  sb.channel('ka-live')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ka_reviews' }, () => { if (is('admin', 'moderator')) { toast('Yangi audio taqriz keldi 🎙'); refreshBadges(); if (S.view === 'reviews') render(); } })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ka_payments' }, p => { if (is('admin', 'kassir') && p.new.status === 'Kutilmoqda') { toast('Yangi to‘lov cheki 💳'); refreshBadges(); if (S.view === 'kassa') render(); } })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ka_meetings' }, () => { if (['home', 'lessons'].includes(S.view)) { clearTimeout(window._mr); window._mr = setTimeout(render, 800); } })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ka_recordings' }, () => { if (is('admin', 'moderator')) toast('🎬 Dars yozuvi tayyor'); if (S.view === 'recordings') render(); })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ka_course_regs' }, p => { toast(`Yangi kurs arizasi: ${p.new.full_name}`); if (S.view === 'courses') render(); })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ka_members' }, p => { toast(`Yangi a’zo: ${p.new.full_name}`); if (S.view === 'members' || S.view === 'dashboard') render(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ka_messages' }, p => chatRealtime(p))
    .subscribe();
  chatUnread();
}

// =========================================================
// 📊 Dashboard
// =========================================================
const VIEWS = {};
VIEWS.dashboard = async () => {
  $('view').innerHTML = page('Dashboard', 'Akademiyaning umumiy holati') + '<div class="text-slate-400">⏳</div>';
  const [d, { data: top }, { data: recent }] = await Promise.all([
    refreshBadges(),
    sb.rpc('ka_leaderboard', { p_period: 'month', p_limit: 10 }),
    sb.from('ka_completions').select('id,kind,title,points,created_at,member:ka_members(full_name)').order('id', { ascending: false }).limit(8)
  ]);
  if (!d) return;
  const tile = (icon, label, val, sub = '', go2 = '') => `
    <button ${go2 ? `onclick="go('${go2}')"` : ''} class="card text-left hover:shadow-md transition">
      <div class="text-xs font-bold text-slate-500">${icon} ${label}</div>
      <div class="text-3xl font-black mt-1">${val}</div>
      ${sub ? `<div class="text-xs text-slate-500 mt-1">${sub}</div>` : ''}
    </button>`;
  $('view').innerHTML = page('Dashboard', 'Akademiyaning umumiy holati') + `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      ${tile('👤', 'A’zolar', d.members, `+${d.members_week} shu haftada`, 'members')}
      ${tile('📚', 'Kitoblar', d.books, `${d.opens} marta yuklab olingan`, is('kassir') ? '' : 'books')}
      ${tile('📝', 'Testlar', d.attempts, `${d.passed} tasi o‘tgan`, is('kassir') ? '' : 'tests')}
      ${tile('🎓', 'Yakunlangan kitoblar', d.completions, 'sertifikat berilgan')}
      ${tile('🎙', 'Kutilayotgan taqrizlar', d.reviews_new, 'baholash kerak', is('kassir') ? '' : 'reviews')}
      ${tile('👥', 'Guruhlar', d.groups, `${d.meetings_next} ta rejalashtirilgan uchrashuv`, is('kassir') ? '' : 'groups')}
      ${S.settings.membership?.enabled || is('admin', 'kassir') ? tile('💳', 'Pullik a’zolar', d.paid, `${d.payments_pending} ta chek kutmoqda`, is('moderator') ? '' : 'kassa') : ''}
      ${is('admin', 'kassir') ? tile('💰', 'Shu oy tushum', money(d.revenue_month), '', 'kassa') : ''}
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
      <div class="card">
        <h3 class="font-black mb-3">🏅 Shu oy reytingi</h3>
        <table class="tbl"><thead><tr><th>#</th><th>A’zo</th><th>Ball</th><th>Kitob</th><th>Tanlov</th></tr></thead><tbody>
        ${(top || []).map(r => `<tr><td class="font-black">${['🥇', '🥈', '🥉'][r.rank - 1] || r.rank}</td><td class="font-semibold">${esc(r.full_name)}<div class="text-[11px] text-slate-400">${esc(r.city || '')}</div></td><td class="font-black">${r.points}</td><td>${r.books}</td><td>${r.contests}</td></tr>`).join('') || '<tr><td colspan="5" class="text-slate-400 text-center py-6">Hali natija yo‘q</td></tr>'}
        </tbody></table>
      </div>
      <div class="card">
        <h3 class="font-black mb-3">🎓 So‘nggi sertifikatlar</h3>
        <div class="space-y-2">
        ${(recent || []).map(c => `<div class="flex items-center gap-3 text-sm"><span>${c.kind === 'book' ? '📖' : '🏆'}</span><div class="flex-1"><b>${esc(c.member?.full_name)}</b> — ${esc(c.title)}</div><span class="badge bg-gold-100 text-gold-700">+${c.points}</span><span class="text-xs text-slate-400">${fmtDay(c.created_at)}</span></div>`).join('') || '<div class="text-slate-400 text-sm">Hali yo‘q</div>'}
        </div>
      </div>
    </div>`;
};

// =========================================================
// 👤 A'zolar
// =========================================================
let mSearch = '';
const F = { m: 'all', rv: 'Yangi', pay: 'Kutilmoqda', ck: 'pending' };
window.setFilter = (k, v) => { F[k] = v; render(); };
window.render = () => render();
window.toast = toast;
VIEWS.members = async () => {
  const { data: members } = await sb.from('ka_members').select('*').order('id', { ascending: false }).limit(2000);
  S.cache.members = members || [];
  const now = Date.now();
  const q = mSearch.toLowerCase();
  const list = S.cache.members.filter(m => (!q || `${m.full_name} ${m.phone} ${m.city} ${m.tg_username}`.toLowerCase().includes(q)) &&
    (F.m === 'all' || (F.m === 'paid' ? m.paid_until && new Date(m.paid_until) > now : F.m === 'blocked' ? m.status === 'blocked' : !(m.paid_until && new Date(m.paid_until) > now))));
  $('view').innerHTML = page('A’zolar', `${S.cache.members.length} ta a’zo botda ro‘yxatdan o‘tgan`, `
    <input class="inp w-56" placeholder="🔍 Ism, telefon, shahar" value="${esc(mSearch)}" oninput="mSearchSet(this.value)">
    <select class="inp w-40" onchange="setFilter('m', this.value)">${[['all', 'Hammasi'], ['paid', '💳 Pullik'], ['unpaid', 'To‘lamagan'], ['blocked', '⛔ Bloklangan']].map(([v, l]) => `<option value="${v}" ${v === F.m ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <button class="btn btn-soft" onclick="exportMembers()">📥 Excel</button>`) + `
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th>№</th><th>F.I.Sh.</th><th>Yosh</th><th>Shahar</th><th>Telefon</th><th>A’zolik</th><th>Ro‘yxat</th><th></th></tr></thead><tbody>
    ${list.slice(0, 500).map(m => `<tr>
      <td class="text-slate-400 font-mono">#${m.id}</td>
      <td class="font-bold">${esc(m.full_name)}${m.status === 'blocked' ? ' <span class="badge bg-rose-100 text-rose-700">bloklangan</span>' : ''}${m.tg_username ? `<div class="text-[11px] text-sky-600 font-normal">@${esc(m.tg_username)}</div>` : ''}</td>
      <td>${m.age ?? ''}</td><td>${esc(m.city || '')}</td><td class="font-mono text-xs">${esc(m.phone || '')}</td>
      <td>${m.paid_until && new Date(m.paid_until) > now ? `<span class="badge bg-emerald-100 text-emerald-700">${fmtDay(m.paid_until)} gacha</span>` : '<span class="text-slate-400">—</span>'}</td>
      <td class="text-xs text-slate-500">${fmtDay(m.created_at)}</td>
      <td class="whitespace-nowrap"><button class="btn btn-soft btn-sm" onclick="memberCard(${m.id})">Ochish</button></td>
    </tr>`).join('') || '<tr><td colspan="8" class="text-center text-slate-400 py-8">A’zolar yo‘q. Ular botda /start orqali ro‘yxatdan o‘tadi.</td></tr>'}
    </tbody></table></div>`;
};
window.mSearchSet = v => { mSearch = v; clearTimeout(window._ms); window._ms = setTimeout(() => { render(); setTimeout(() => { const i = document.querySelector('#view input'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }, 50); }, 300); };
window.exportMembers = async () => {
  await loadXlsx();
  const rows = S.cache.members.map(m => ({ ID: m.id, 'F.I.Sh.': m.full_name, Yosh: m.age, Shahar: m.city, Telefon: m.phone, Telegram: m.tg_username ? '@' + m.tg_username : '', 'A’zolik': m.paid_until ? fmtDay(m.paid_until) : '', Holat: m.status, 'Ro‘yxat': fmtDay(m.created_at) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'A’zolar');
  XLSX.writeFile(wb, 'Kitobxonlar.xlsx');
};
async function loadXlsx() {
  if (window.XLSX) return;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
window.memberCard = async id => {
  const m = S.cache.members.find(x => x.id === id);
  const [{ data: comps }, { data: atts }, { data: pays }, { data: gm }] = await Promise.all([
    sb.from('ka_completions').select('*').eq('member_id', id).order('id', { ascending: false }),
    sb.from('ka_attempts').select('id,pct,passed,status,finished_at,suspicious,flags,test:ka_tests(title,kind)').eq('member_id', id).order('id', { ascending: false }).limit(20),
    is('admin', 'kassir') ? sb.from('ka_payments').select('*').eq('member_id', id).order('id', { ascending: false }) : { data: [] },
    sb.from('ka_group_members').select('group:ka_groups(name)').eq('member_id', id)
  ]);
  modal(`
    <h2 class="font-serif text-2xl font-black">${esc(m.full_name)}</h2>
    <div class="text-sm text-slate-500">${m.age ? m.age + ' yosh · ' : ''}${esc(m.city || '')} · ${esc(m.phone || '')} ${m.tg_username ? `· <a class="text-sky-600" href="https://t.me/${esc(m.tg_username)}" target="_blank">@${esc(m.tg_username)}</a>` : ''}</div>
    <div class="text-sm mt-1">👥 ${(gm || []).map(g => esc(g.group?.name)).join(', ') || 'guruhsiz'} · 💳 ${m.paid_until && new Date(m.paid_until) > new Date() ? `${fmtDay(m.paid_until)} gacha` : 'a’zolik yo‘q'}</div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 text-sm">
      <div><h4 class="font-black mb-1">🎓 Sertifikatlar (${(comps || []).length})</h4>
        ${(comps || []).map(c => `<div class="flex items-center gap-2 py-1 border-b border-slate-100"><span class="flex-1">${c.kind === 'book' ? '📖' : '🏆'} ${esc(c.title)} <span class="text-xs text-slate-400">${esc(c.cert_no)}</span></span><b>+${c.points}</b>${is('admin', 'moderator') ? `<button class="btn btn-soft btn-sm" onclick="resendCert(${c.id})">↻</button>` : ''}</div>`).join('') || '<div class="text-slate-400">—</div>'}
      </div>
      <div><h4 class="font-black mb-1">📝 Testlar</h4>
        ${(atts || []).map(a => `<div class="py-1 border-b border-slate-100">${esc(a.test?.title)} — ${a.status === 'done' ? `<b>${a.pct}%</b> ${a.test?.kind === 'book' ? (a.passed ? '✅' : '❌') : ''}` : '⏳ jarayonda'} ${guardBadge(a)}</div>`).join('') || '<div class="text-slate-400">—</div>'}
      </div>
    </div>
    ${is('admin', 'kassir') ? `<h4 class="font-black mt-4 mb-1 text-sm">💳 To‘lovlar</h4>${(pays || []).map(p => `<div class="text-sm py-1 border-b border-slate-100">${fmtDay(p.created_at)} · ${money(p.amount)} · ${p.days} kun · ${esc(p.status)}</div>`).join('') || '<div class="text-sm text-slate-400">—</div>'}
      <div class="mt-3 grid grid-cols-4 gap-2 items-end">
        <label class="f">Summa<input id="pm-amount" class="inp" type="number" value="${S.settings.membership?.price || 50000}"></label>
        <label class="f">Kun<input id="pm-days" class="inp" type="number" value="${S.settings.membership?.days || 30}"></label>
        <label class="f">Usul<select id="pm-method" class="inp"><option>naqd</option><option>karta</option><option>o‘tkazma</option><option>boshqa</option></select></label>
        <button class="btn btn-green justify-center" onclick="addPayment(${m.id})">＋ To‘lov</button>
      </div>` : ''}
    ${is('admin') ? `<div class="mt-4 flex gap-2 flex-wrap">
      <button class="btn ${m.status === 'blocked' ? 'btn-green' : 'btn-red'} btn-sm" onclick="toggleBlock(${m.id}, '${m.status === 'blocked' ? 'active' : 'blocked'}')">${m.status === 'blocked' ? '✅ Blokdan chiqarish' : '⛔ Bloklash'}</button>
      <button class="btn btn-soft btn-sm" onclick="deleteMember(${m.id})">🗑 O‘chirish</button></div>` : ''}`);
};
window.addPayment = async id => {
  const r = await fn('payment_add', { memberId: id, amount: $('pm-amount').value, days: $('pm-days').value, method: $('pm-method').value });
  if (!r.ok) return toast(r.error, false);
  toast('To‘lov kiritildi, a’zolik uzaytirildi'); closeModal(); render();
};
window.toggleBlock = async (id, status) => { const { error } = await sb.from('ka_members').update({ status }).eq('id', id); if (chk(error, 'Saqlandi')) { closeModal(); render(); } };
window.deleteMember = async id => { if (!confirm('A’zo va uning barcha natijalari o‘chiriladi. Davom etasizmi?')) return; const { error } = await sb.from('ka_members').delete().eq('id', id); if (chk(error, 'O‘chirildi')) { closeModal(); render(); } };
window.resendCert = async id => { toast('Yuborilmoqda…'); const r = await fn('resend_cert', { id }); r.ok ? toast('Sertifikat botga yuborildi') : toast(r.error, false); };

// =========================================================
// 🎓 Kitobxonlik Akademiyasi tayyorlov kurslari — arizalar
// =========================================================
const COURSE_ST = ['Yangi', 'Bog‘lanildi', 'Qabul qilindi', 'Bekor'];
F.crs = 'all';
VIEWS.courses = async () => {
  let q = sb.from('ka_course_regs').select('*').order('id', { ascending: false }).limit(2000);
  if (F.crs !== 'all') q = q.eq('status', F.crs);
  const { data: rows } = await q;
  S.cache.courseRegs = rows || [];
  const badge = st => ({ 'Yangi': 'bg-amber-100 text-amber-800', 'Bog‘lanildi': 'bg-sky-100 text-sky-700', 'Qabul qilindi': 'bg-emerald-100 text-emerald-700', 'Bekor': 'bg-slate-100 text-slate-500' }[st] || '');
  $('view').innerHTML = page('Kurs arizalari', 'Kitobxonlik Akademiyasi tayyorlov kurslari — botdagi “🎓 Tayyorlov kurslari” orqali (20–30 yosh)', `
    <select class="inp w-44" onchange="setFilter('crs', this.value)"><option value="all">Hammasi</option>${COURSE_ST.map(x => `<option ${x === F.crs ? 'selected' : ''}>${x}</option>`).join('')}</select>
    <button class="btn btn-soft" onclick="exportCourses()">📥 Excel</button>`) + `
    <div class="sm:hidden space-y-3">${S.cache.courseRegs.map(r => `
      <div class="card py-4">
        <div class="flex items-start gap-3">
          <div class="w-11 h-11 rounded-2xl g-violet text-white grid place-items-center font-black flex-none">${esc((r.full_name || '?').trim()[0] || '?')}</div>
          <div class="flex-1 min-w-0">
            <div class="font-black truncate">${esc(r.full_name)}</div>
            <div class="text-xs text-slate-500">${r.birth_year || ''}${r.city ? ' · ' + esc(r.city) : ''}</div>
            <div class="flex flex-wrap gap-1 mt-2"><span class="badge bg-violet-100 text-violet-700">${esc(r.format || '')}</span><span class="badge bg-amber-100 text-amber-800">🕒 ${esc(r.time_slot || '')}</span></div>
          </div>
          <span class="text-[10px] text-slate-400 whitespace-nowrap">${dayMon(new Date(r.created_at))}</span>
        </div>
        <div class="flex items-center gap-2 mt-3">
          ${r.phone ? `<a href="tel:${esc(r.phone)}" class="btn btn-green btn-sm">📞 ${esc(r.phone)}</a>` : ''}
          <select class="inp py-1.5 flex-1 ${badge(r.status)}" onchange="setCourseStatus(${r.id}, this.value)">${COURSE_ST.map(x => `<option ${x === r.status ? 'selected' : ''}>${x}</option>`).join('')}</select>
        </div>
      </div>`).join('') || '<div class="card text-center text-slate-400 py-8">Hali ariza yo‘q</div>'}</div>
    <div class="card overflow-x-auto hidden sm:block"><table class="tbl"><thead><tr><th>№</th><th>F.I.Sh.</th><th>Tug‘ilgan yil</th><th>Telefon</th><th>Shahar/tuman</th><th>Format</th><th>Vaqt</th><th>Holat</th><th>Sana</th></tr></thead><tbody>
    ${S.cache.courseRegs.map(r => `<tr>
      <td class="font-mono text-slate-400">${r.id}</td><td class="font-bold">${esc(r.full_name)}</td><td>${r.birth_year || ''}</td>
      <td class="font-mono text-xs">${esc(r.phone || '')}</td><td>${esc(r.city || '')}</td><td>${esc(r.format || '')}</td><td>${esc(r.time_slot || '')}</td>
      <td><select class="inp py-1 ${badge(r.status)}" onchange="setCourseStatus(${r.id}, this.value)">${COURSE_ST.map(x => `<option ${x === r.status ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
      <td class="text-xs text-slate-500">${fmt(r.created_at)}</td></tr>`).join('') || '<tr><td colspan="9" class="text-center text-slate-400 py-8">Hali ariza yo‘q</td></tr>'}
    </tbody></table></div>`;
};
window.setCourseStatus = async (id, status) => { const { error } = await sb.from('ka_course_regs').update({ status }).eq('id', id); if (chk(error, 'Holat yangilandi')) render(); };
window.exportCourses = async () => {
  await loadXlsx();
  const rows = (S.cache.courseRegs || []).map(r => ({ '№': r.id, 'F.I.Sh.': r.full_name, 'Tug‘ilgan yil': r.birth_year, Telefon: r.phone, 'Shahar/tuman': r.city, Format: r.format, Vaqt: r.time_slot, Holat: r.status, Sana: fmt(r.created_at) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Kurs arizalari');
  XLSX.writeFile(wb, 'Kurs_arizalari.xlsx');
};

// =========================================================
// 📚 Kitoblar
// =========================================================
VIEWS.books = async () => {
  const [{ data: books }, { data: opens }] = await Promise.all([
    sb.from('ka_books').select('*').order('sort').order('id', { ascending: false }),
    sb.from('ka_book_opens').select('book_id')
  ]);
  S.cache.books = books || [];
  const fsec = S.bookSec || '';
  const shown = fsec ? S.cache.books.filter(b => (b.sections || []).some(k => k === fsec || k.startsWith(fsec + ':'))) : S.cache.books;
  const cnt = {};
  (opens || []).forEach(o => { cnt[o.book_id] = (cnt[o.book_id] || 0) + 1; });
  $('view').innerHTML = page('Kitoblar', 'PDF, audio, qo‘llanma, savol-javob va test PDF. Katta fayllarni botga /yukla orqali biriktirish mumkin.', '<button class="btn btn-gold" onclick="editBook()">＋ Kitob qo‘shish</button>') + `
    <div class="flex gap-2 flex-wrap mb-4"><button class="chip ${!fsec ? 'on' : ''}" onclick="S.bookSec='';render()">📚 Hammasi (${S.cache.books.length})</button>
      ${CATALOG.map(c => `<button class="chip ${fsec === c.key ? 'on' : ''}" onclick="S.bookSec='${c.key}';render()">${c.icon} ${c.name} (${S.cache.books.filter(b => (b.sections || []).some(k => k === c.key || k.startsWith(c.key + ':'))).length})</button>`).join('')}</div>
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
    ${shown.map(b => `
      <div class="card flex gap-4 ${b.active ? '' : 'opacity-60'}">
        <div class="w-20 h-28 rounded-lg bg-gold-50 flex-shrink-0 overflow-hidden flex items-center justify-center text-3xl">${b.cover_url ? `<img src="${esc(b.cover_url)}" class="w-full h-full object-cover">` : '📖'}</div>
        <div class="flex-1 min-w-0">
          <div class="font-black leading-tight">${esc(b.title)}</div>
          <div class="text-xs text-slate-500">${esc(b.author || '')}${b.category ? ' · ' + esc(b.category) : ''}</div>
          <div class="flex gap-1 flex-wrap mt-2 text-[11px]">
            <span class="badge ${b.pdf_path || b.pdf_file_id ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}">📄 PDF</span>
            <span class="badge ${b.audio_path || b.audio_file_id ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}">🎧 Audio</span>
            <span class="badge ${b.guide || b.guide_path || b.guide_file_id ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}">📘 Qo‘llanma</span>
            <span class="badge ${b.trailer_path || b.trailer_file_id || b.trailer_url ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}">🎬 Treyler</span>
            <span class="badge ${b.qa_path || b.qa_file_id ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}">❓ Savol-javob</span>
            <span class="badge ${b.testpdf_path || b.testpdf_file_id ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}">📝 Test PDF</span>
            ${b.premium ? '<span class="badge bg-gold-100 text-gold-700">🔒 pullik</span>' : ''}
            ${b.active ? '' : '<span class="badge bg-slate-200">yashirin</span>'}
          </div>
          ${(b.sections || []).length ? `<div class="flex flex-wrap gap-1 mt-1">${b.sections.map(k => `<span class="badge bg-indigo-50 text-indigo-700 text-[10px]">${esc(catLabel(k))}</span>`).join('')}</div>` : ''}
          <div class="text-[11px] text-slate-400 mt-1">⬇️ ${cnt[b.id] || 0} marta olingan${b.copies ? ` · 📗 ${b.copies} bosma nusxa${b.shelf ? ' · 🗄 ' + esc(b.shelf) : ''}` : ''}</div>
          <div class="flex gap-1 mt-2"><button class="btn btn-soft btn-sm" onclick="editBook(${b.id})">✏️ Tahrirlash</button><button class="btn btn-soft btn-sm" onclick="go('tests');setTimeout(()=>editTest(null, ${b.id}),300)">📝 Test</button>${b.trailer_path || b.trailer_url || b.trailer_file_id ? `<button class="btn btn-soft btn-sm" onclick="playTrailer(${b.id})">🎬</button>` : ''}</div>
        </div>
      </div>`).join('') || '<div class="card text-slate-400">Hali kitob yo‘q.</div>'}
    </div>`;
};
window.editBook = id => {
  const b = S.cache.books.find(x => x.id === id) || { title: '', author: '', category: '', description: '', pages: '', guide: '', premium: false, active: true, sort: 0 };
  const fileRow = (kind, label, accept) => {
    const has = b[`${kind}_path`] || b[`${kind}_file_id`];
    return `<div class="flex items-center gap-2 text-sm"><span class="w-36 font-bold">${label}</span>
      <span class="flex-1 text-xs ${has ? 'text-emerald-700' : 'text-slate-400'}">${b[`${kind}_path`] ? '☁️ yuklangan' : ''}${b[`${kind}_file_id`] ? ' ✈️ Telegram' : ''}${has ? '' : 'yo‘q'}</span>
      <input type="file" id="bf-${kind}" accept="${accept}" class="text-xs w-48"></div>`;
  };
  modal(`
    <h2 class="font-serif text-2xl font-black mb-4">${id ? 'Kitobni tahrirlash' : 'Yangi kitob'}</h2>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label class="f sm:col-span-2">Nomi *<input id="b-title" class="inp" value="${esc(b.title)}"></label>
      <label class="f">Muallif<input id="b-author" class="inp" value="${esc(b.author || '')}"></label>
      <label class="f">Janr / toifa<input id="b-category" class="inp" value="${esc(b.category || '')}" placeholder="Badiiy, ilmiy-ommabop…"></label>
      <label class="f">Sahifalar<input id="b-pages" type="number" class="inp" value="${b.pages || ''}"></label>
      <label class="f">Tartib (kichik — yuqorida)<input id="b-sort" type="number" class="inp" value="${b.sort || 0}"></label>
      <label class="f sm:col-span-2">Annotatsiya (ota-onaga ham yuboriladi)<textarea id="b-desc" rows="3" class="inp">${esc(b.description || '')}</textarea></label>
      <label class="f sm:col-span-2">🖋 Taqriz (kitob tugatilganda ota-onaga yuboriladi)<textarea id="b-review" rows="3" class="inp">${esc(b.review_text || '')}</textarea></label>
      <div class="sm:col-span-2">${sectionsPicker(b.sections || [])}</div>
      <div class="sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-emerald-50/60">
        <div class="col-span-2 sm:col-span-4 font-bold text-sm">🏛 Kutubxona fondi</div>
        <label class="f">ISBN<input id="b-isbn" class="inp" value="${esc(b.isbn || '')}"></label>
        <label class="f">UDK<input id="b-udk" class="inp" value="${esc(b.udk || '')}"></label>
        <label class="f">BBK<input id="b-bbk" class="inp" value="${esc(b.bbk || '')}"></label>
        <label class="f">Javon / joy<input id="b-shelf" class="inp" value="${esc(b.shelf || '')}" placeholder="A-12"></label>
        <label class="f col-span-2">Nashriyot<input id="b-pub" class="inp" value="${esc(b.publisher || '')}"></label>
        <label class="f">Yil<input id="b-year" type="number" class="inp" value="${b.pub_year || ''}"></label>
        <label class="f">Bosma nusxa<input id="b-copies" type="number" min="0" class="inp" value="${b.copies || 0}"></label>
      </div>
      <label class="f sm:col-span-2">📘 Qo‘llanma (asosiy g‘oyalar, qahramonlar, muhokama savollari)<textarea id="b-guide" rows="7" class="inp font-mono text-xs" placeholder="📌 Asosiy g‘oya: …&#10;👤 Qahramonlar: …&#10;❓ Muhokama savollari:&#10;1. …">${esc(b.guide || '')}</textarea></label>
    </div>
    <div class="mt-3 space-y-2 p-3 rounded-xl bg-gold-50">
      ${fileRow('pdf', '📄 PDF', 'application/pdf')}
      ${fileRow('audio', '🎧 Audio', 'audio/*').replace('id="bf-audio"', 'id="bf-audio" multiple')}
      <div id="b-parts" class="text-xs pl-36 -mt-1"></div>
      ${fileRow('guide', '📘 Qo‘llanma PDF', 'application/pdf')}
      ${fileRow('qa', '❓ Savol-javob PDF', 'application/pdf')}
      ${fileRow('testpdf', '📝 Test PDF', 'application/pdf')}
      ${fileRow('trailer', '🎬 Treyler (video)', 'video/*')}
      <div class="flex items-center gap-2 text-sm"><span class="w-36 font-bold">🔗 yoki havola</span><input id="b-trailer-url" class="inp flex-1 !py-1.5 text-xs" value="${esc(b.trailer_url || '')}" placeholder="YouTube treyler havolasi (ixtiyoriy)"></div>
      <div class="flex items-center gap-2 text-sm"><span class="w-36 font-bold">🖼 Muqova</span><span class="flex-1 text-xs text-slate-400">${b.cover_url ? 'bor' : 'yo‘q'}</span><input type="file" id="bf-cover" accept="image/*" class="text-xs w-48"></div>
      <p class="text-[11px] text-slate-500">🎬 Treyler — qisqa video (5 daqiqagacha). Saytdan 50 MB gacha. Kattaroq fayl (masalan uzun audio) — botga ulangan holda <b>/yukla</b> buyrug‘i bilan Telegram’ning o‘ziga yuklang.</p>
    </div>
    <details class="mt-3 p-3 rounded-xl bg-violet-50" ${(b.audio_chapters || []).length ? 'open' : ''}>
      <summary class="font-bold text-sm cursor-pointer">🎧 Audio boblari va bob oxiridagi tekshiruv <span class="text-xs font-normal text-slate-500">(${(b.audio_chapters || []).length} bob)</span></summary>
      <textarea id="b-chap" rows="12" class="inp font-mono text-xs mt-2" placeholder="0:00 | Kirish&#10;&#10;12:30 | 1-bob. Otabek Marg‘ilonda&#10;? Otabek qaysi shaharga keldi? | *Marg‘ilon | Buxoro | Xiva | Qo‘qon&#10;? Otabekning otasi kim? | *Yusufbek hoji | Homid | Mirzakarim&#10;✍ Otabekning qarori haqida fikringizni yozing&#10;🎙 Bobni o‘z so‘zingiz bilan 1–2 daqiqada aytib bering">${esc(chapToText(b.audio_chapters))}</textarea>
      <p class="text-[11px] text-slate-500 mt-1 leading-relaxed"><b>Qoidalar:</b> har bob <code>vaqt | nomi</code> qatori bilan boshlanadi (masalan <code>1:05:20 | 5-bob</code>).
        Audio bir nechta fayl (qism) bo‘lsa: <code>2-qism | nomi</code> yoki <code>2-qism 5:30 | nomi</code>. Ostida: <code>? savol | *to‘g‘ri | variant | variant</code> — test (to‘g‘risi * bilan), <code>✍ topshiriq</code> — yozma javob, <code>🎙 topshiriq</code> — ovozli tushuntirish.
        Savoli yo‘q bob tekshiruvsiz o‘tadi. Tekshiruv topshirilmaguncha keyingi bob qulflanadi; test 70% dan o‘tadi, yozma va ovozni siz baholaysiz (🎧 Bob tekshiruvlari).</p>
    </details>
    <div class="flex gap-4 mt-3 text-sm">
      <label class="flex items-center gap-2"><input type="checkbox" id="b-premium" ${b.premium ? 'checked' : ''}> 🔒 Faqat pullik a’zolar</label>
      <label class="flex items-center gap-2"><input type="checkbox" id="b-active" ${b.active ? 'checked' : ''}> Botda ko‘rinadi</label>
    </div>
    <div class="flex gap-2 mt-4">
      <button class="btn btn-gold" id="b-save" onclick="saveBook(${id || 'null'})">💾 Saqlash</button>
      ${id && is('admin') ? `<button class="btn btn-red" onclick="deleteBook(${id})">🗑 O‘chirish</button>` : ''}
      <span id="b-progress" class="text-xs text-slate-500 self-center"></span>
    </div>`);
  if (id) loadParts(id);
};
// 🎧 Ko'p qismli audio: ro'yxat, o'chirish
async function loadParts(bookId) {
  const el = $('b-parts'); if (!el) return;
  const { data: parts } = await sb.from('ka_audio_parts').select('id,idx,title,duration,file_id,path').eq('book_id', bookId).order('idx');
  S.parts = parts || [];
  if (!S.parts.length) { el.innerHTML = '<span class="text-slate-400">Bir nechta fayl tanlasangiz (1-bob, 2-bob…) — bitta kitobning qismlari bo‘ladi.</span>'; return; }
  const tot = S.parts.reduce((a, p) => a + (p.duration || 0), 0);
  el.innerHTML = `<div class="font-bold text-slate-600 mb-1">📚 ${S.parts.length} ta qism${tot ? ` · ${fmtDur(tot)}` : ''} <span class="font-normal text-slate-400">— yangi fayl tanlasangiz oxiriga qo‘shiladi</span></div>` +
    S.parts.map(p => `<div class="flex items-center gap-2 py-0.5"><span class="w-6 text-right text-slate-400">${p.idx}.</span><span class="flex-1 truncate">${esc(p.title || '—')}</span><span class="text-slate-400">${p.duration ? fmtDur(p.duration) : ''} ${p.path ? '☁️' : '✈️'}</span><button class="text-rose-500" onclick="delPart(${bookId},${p.id})">🗑</button></div>`).join('');
  const ta = $('b-chap');
  if (ta && !ta.value.trim() && S.parts.length > 1) ta.placeholder = S.parts.map((p, i) => `${i + 1}-qism | ${p.title || `${p.idx}-qism`}\n? Savol | *to‘g‘ri | variant\n✍ Yozma topshiriq\n🎙 Ovozli topshiriq`).slice(0, 3).join('\n\n');
}
window.delPart = async (bookId, partId) => {
  if (!confirm('Bu qism o‘chirilsinmi?')) return;
  await sb.from('ka_audio_parts').delete().eq('id', partId);
  const { data: first } = await sb.from('ka_audio_parts').select('file_id,path').eq('book_id', bookId).order('idx').limit(1).maybeSingle();
  await sb.from('ka_books').update({ audio_file_id: first?.file_id || null, audio_path: first?.path || null }).eq('id', bookId);
  toast('Qism o‘chirildi'); loadParts(bookId);
};
// 🎧 Audio boblari: matn ⇄ JSON
const secFmt = t => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), x = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
function chapToText(chs) {
  return (chs || []).map(c => [`${c.p ? `${c.p + 1}-qism${c.t ? ' ' + secFmt(c.t) : ''}` : secFmt(c.t)} | ${c.title}`,
    ...(c.q || []).map(q => `? ${q.q} | ${q.o.map((o, i) => (i === q.a ? '*' : '') + o).join(' | ')}`),
    ...(c.w ? [`✍ ${c.w}`] : []), ...(c.v ? [`🎙 ${c.v}`] : [])].join('\n')).join('\n\n');
}
function parseChapters(txt) {
  const list = []; let cur = null, n = 0;
  for (const raw of String(txt || '').split('\n')) {
    n++; const l = raw.trim(); if (!l) continue;
    // «12:30 | nomi», «1:05:20 | nomi», «3-qism | nomi», «3-qism 4:10 | nomi»
    const tm = /^(?:(\d{1,3})\s*-?\s*qism\s*)?(?:((\d{1,2}):)?(\d{1,3}):(\d{2}))?(?:\s*[|—–]\s*|\s+-\s+)(.+)$/i.exec(l);
    if (tm && (tm[1] || tm[5])) { cur = { p: tm[1] ? Number(tm[1]) - 1 : 0, t: tm[5] ? Number(tm[3] || 0) * 3600 + Number(tm[4]) * 60 + Number(tm[5]) : 0, title: tm[6].trim(), q: [], w: '', v: '' }; list.push(cur); continue; }
    if (!cur) return { error: `${n}-qator: avval bob vaqtini yozing (masalan «0:00 | Kirish»)` };
    if (/^\?/.test(l)) {
      const parts = l.slice(1).split('|').map(x => x.trim()).filter(Boolean);
      const q = parts.shift(), opts = parts.map(o => o.replace(/^\*/, '').trim()), a = parts.findIndex(o => o.startsWith('*'));
      if (!q || opts.length < 2) return { error: `${n}-qator: savol va kamida 2 ta variant kerak` };
      if (a < 0 || parts.filter(o => o.startsWith('*')).length > 1) return { error: `${n}-qator: bitta to‘g‘ri javobni * bilan belgilang` };
      cur.q.push({ q, o: opts.slice(0, 6), a });
    } else if (/^(✍️?|W:)/i.test(l)) cur.w = l.replace(/^(✍️?|W:)\s*/i, '');
    else if (/^(🎙️?|V:)/i.test(l)) cur.v = l.replace(/^(🎙️?|V:)\s*/i, '');
    else return { error: `${n}-qator tushunarsiz: «${l.slice(0, 40)}» — ? savol, ✍ yozma yoki 🎙 ovoz bilan boshlang` };
  }
  list.sort((a, b) => a.p - b.p || a.t - b.t);
  return { list };
}
async function upload(bucket, file, prefix) {
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${prefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw error;
  return path;
}
window.saveBook = async id => {
  const v = k => $(k).value.trim();
  if (!v('b-title')) return toast('Kitob nomini kiriting', false);
  const row = {
    title: v('b-title'), author: v('b-author') || null, category: v('b-category') || null, pages: Number(v('b-pages')) || null,
    sort: Number(v('b-sort')) || 0, description: v('b-desc') || null, guide: v('b-guide') || null,
    premium: $('b-premium').checked, active: $('b-active').checked, trailer_url: v('b-trailer-url') || null,
    review_text: v('b-review') || null, sections: [...document.querySelectorAll('.b-sec:checked')].map(x => x.value),
    isbn: v('b-isbn') || null, udk: v('b-udk') || null, bbk: v('b-bbk') || null, shelf: v('b-shelf') || null, publisher: v('b-pub') || null,
    pub_year: Number(v('b-year')) || null, copies: Math.max(0, Number(v('b-copies')) || 0)
  };
  const chp = parseChapters($('b-chap').value);
  if (chp.error) return toast(chp.error, false);
  row.audio_chapters = chp.list;
  if (row.trailer_url && !/^https?:\/\//i.test(row.trailer_url)) return toast('Treyler havolasi https:// bilan boshlansin', false);
  $('b-save').disabled = true;
  let newParts = null;
  try {
    const audios = [...$('bf-audio').files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const hasParts = id && (S.parts || []).length > 0;
    if (audios.length > 1 || (audios.length && hasParts)) {
      // 🎧 Bir nechta fayl — kitob qismlari
      for (const f of audios) if (f.size > 50 * 1024 * 1024) throw new Error(`${f.name}: 50 MB dan katta — botda yuboring`);
      newParts = [];
      for (const [i, f] of audios.entries()) {
        $('b-progress').textContent = `⏳ ${i + 1}/${audios.length}: ${f.name}`;
        newParts.push({ path: await upload('ka-books', f, 'audio'), duration: await videoDuration(f), size: f.size, title: f.name.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').slice(0, 150) });
      }
    }
    for (const kind of ['pdf', 'audio', 'guide', 'qa', 'testpdf', 'trailer']) {
      const f = $(`bf-${kind}`).files[0];
      if (!f || (kind === 'audio' && newParts)) continue;
      if (f.size > 50 * 1024 * 1024) throw new Error(`${kind}: 50 MB dan katta — botda /yukla dan foydalaning`);
      if (kind === 'trailer') { const d = await videoDuration(f); if (d && d > 300) throw new Error(`Treyler ${fmtDur(d)} — 5 daqiqadan oshmasin`); }
      $('b-progress').textContent = `⏳ ${f.name} yuklanmoqda…`;
      row[`${kind}_path`] = await upload(kind === 'trailer' ? 'ka-videos' : 'ka-books', f, kind);
      row[`${kind}_file_id`] = null; // yangi fayl — Telegram nusxasi qayta yaratiladi
    }
    const cover = $('bf-cover').files[0];
    if (cover) {
      $('b-progress').textContent = '⏳ Muqova yuklanmoqda…';
      const p = await upload('ka-covers', cover, 'c');
      row.cover_url = sb.storage.from('ka-covers').getPublicUrl(p).data.publicUrl;
    }
  } catch (e) { $('b-save').disabled = false; $('b-progress').textContent = ''; return toast(e.message || String(e), false); }
  const { data: saved, error } = id ? await sb.from('ka_books').update(row).eq('id', id).select('id').single() : await sb.from('ka_books').insert(row).select('id').single();
  if (!error && newParts?.length) {
    const bid = saved.id;
    let { data: ex } = await sb.from('ka_audio_parts').select('idx').eq('book_id', bid).order('idx');
    ex = ex || [];
    // Eski yagona audio bo'lsa — 1-qism bo'lib qoladi
    const b0 = S.cache.books.find(x => x.id === bid);
    if (!ex.length && (b0?.audio_path || b0?.audio_file_id)) { await sb.from('ka_audio_parts').insert({ book_id: bid, idx: 1, file_id: b0.audio_file_id, path: b0.audio_path }); ex = [{ idx: 1 }]; }
    let n = ex.length ? ex[ex.length - 1].idx : 0;
    const { error: pe } = await sb.from('ka_audio_parts').insert(newParts.map(p => ({ book_id: bid, idx: ++n, ...p })));
    if (pe) { $('b-save').disabled = false; return toast('Qismlar saqlanmadi: ' + pe.message, false); }
    const { data: first } = await sb.from('ka_audio_parts').select('file_id,path').eq('book_id', bid).order('idx').limit(1).maybeSingle();
    await sb.from('ka_books').update({ audio_file_id: first?.file_id || null, audio_path: first?.path || null }).eq('id', bid);
  }
  if (chk(error, newParts?.length ? `Kitob saqlandi · ${newParts.length} ta audio qism qo‘shildi` : 'Kitob saqlandi')) { closeModal(); render(); } else $('b-save').disabled = false;
};
window.deleteBook = async id => { if (!confirm('Kitob, uning testlari va natijalardagi bog‘lanish o‘chiriladi. Davom etasizmi?')) return; const { error } = await sb.from('ka_books').delete().eq('id', id); if (chk(error, 'O‘chirildi')) { closeModal(); render(); } };

// =========================================================
// 📝 Testlar (kitob testlari) va 🏆 Tanlovlar (yopiq test) — umumiy muharrir
// Savollarni matndan import qilish formati:
//   1. Savol matni?
//   A) variant
//   *B) to'g'ri variant
// =========================================================
function parseQuestions(text) {
  const qs = [];
  let cur = null;
  text.split(/\r?\n/).forEach(line => {
    const l = line.trim();
    if (!l) return;
    const opt = l.match(/^(\*)?\s*([A-Fa-f])[).:]\s*(.+?)\s*(\*)?$/);
    if (opt && cur) {
      if (opt[1] || opt[4]) cur.a = cur.o.length;
      cur.o.push(opt[3]);
      return;
    }
    const q = l.match(/^\d+\s*[).:-]\s*(.+)$/);
    cur = { q: q ? q[1] : l, o: [], a: -1 };
    qs.push(cur);
  });
  const bad = qs.findIndex(q => q.o.length < 2 || q.a < 0);
  return { qs, bad };
}
const isBank = t => t?.kind === 'mix' || !!(t?.draw_mcq || t?.draw_text);
const bankToText = qs => (qs || []).map((q, i) => `${i + 1}. ${q.q}\n= ${q.ans}`).join('\n\n');
function parseBank(txt) {
  const qs = []; let cur = null;
  String(txt || '').split('\n').forEach(l => {
    l = l.trim(); if (!l) return;
    const a = /^=\s*(.+)$/.exec(l);
    if (a && cur) { cur.ans = a[1].trim(); return; }
    const q = /^\d+[.)]\s*(.+)$/.exec(l);
    cur = { q: q ? q[1] : l, ans: '' }; qs.push(cur);
  });
  qs.forEach(x => { const t = x.ans.trim(); x.w = t.length <= 40 && t.split(/\s+/).length <= 4; });
  return { qs, bad: qs.findIndex(x => !x.ans) };
}
const questionsToText = qs => (qs || []).map((q, i) => `${i + 1}. ${q.q}\n${q.o.map((o, j) => `${j === q.a ? '*' : ''}${LETTERS[j]}) ${o}`).join('\n')}`).join('\n\n');

// 🛡 Test himoyasi: shubhali belgilar (avtomatik jazo emas — ustoz og'zaki tekshiradi)
const GUARD_L = { leaves: ['📵', 'ilovadan chiqdi'], blurs: ['🪟', 'oynadan chalg‘idi'], pastes: ['📋', 'qo‘yishga urindi'], copies: ['✂️', 'nusxa olishga urindi'], dom: ['🧩', 'begona kengaytma sezildi'] };
const guardList = f => {
  f = f || {}; const out = [];
  Object.entries(GUARD_L).forEach(([k, [i, l]]) => { if (f[k]) out.push(`${i} ${l}: <b>${f[k]}</b>${f[k + '_ms'] ? ` <span class="text-slate-400">(${Math.round(f[k + '_ms'] / 1000)} s)</span>` : ''}`); });
  if (f.insert?.length) out.push(`⌨️ matn yozilmasdan paydo bo‘ldi: <b>${f.insert.map(x => x + 1).join(', ')}</b>-savol`);
  if (f.fast?.length) out.push(`⚡ odamdan tez yozilgan: <b>${f.fast.map(x => x + 1).join(', ')}</b>-savol`);
  if (f.penal?.length) out.push(`❌ chiqib ketgani uchun xato: <b>${f.penal.map(x => x + 1).join(', ')}</b>-savol`);
  if (f.late?.length) out.push(`⏳ vaqtida javob bermadi: <b>${f.late.length}</b> ta savol`);
  if (f.resumes) out.push(`🔁 testni qayta ochdi: <b>${f.resumes}</b>`);
  return out;
};
const guardBadge = a => {
  const n = a?.suspicious || 0;
  if (!n && !guardList(a?.flags).length) return '';
  const c = n >= 50 ? 'bg-rose-100 text-rose-700' : n >= 20 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600';
  return `<button class="badge ${c}" title="Test himoyasi belgilari" onclick="event.stopPropagation();attemptGuard(${a.id})">🛡 ${n >= 50 ? 'shubhali' : n >= 20 ? 'diqqat' : 'belgi'} ${n}%</button>`;
};
window.attemptGuard = async id => {
  const { data: a } = await sb.from('ka_attempts').select('id,pct,correct,total,qset,answers,suspicious,flags,duration_sec,member:ka_members(full_name),test:ka_tests(title,q_sec_mcq,q_sec_text)').eq('id', id).maybeSingle();
  if (!a) return toast('Topilmadi', false);
  const f = a.flags || {}, qs = a.qset || [], times = f.times || [];
  const sus = new Set([...(f.insert || []), ...(f.fast || [])]);
  modal(`<h2 class="font-serif text-2xl font-black">🛡 ${esc(a.member?.full_name || '')}</h2>
    <div class="text-sm text-slate-500 mb-3">${esc(a.test?.title || '')} · ${a.correct ?? '—'}/${a.total} · ${a.pct ?? '—'}% · shubha darajasi <b>${a.suspicious || 0}%</b>${f.platform ? ` · 📱 ${esc(f.platform)}` : ''}</div>
    <div class="card text-sm space-y-1">${guardList(f).map(x => `<div>${x}</div>`).join('') || '<div class="text-slate-400">Belgi yo‘q</div>'}</div>
    <div class="text-xs rounded-xl bg-amber-50 text-amber-900 p-3 my-3">💡 Bu belgilar jazo emas — sabab bo‘lishi mumkin (qo‘ng‘iroq keldi, internet uzildi). Darsda shu o‘quvchidan 1–2 ta savolni <b>og‘zaki</b> so‘rang: haqiqatan bilsa — hammasi joyida.</div>
    ${qs.length ? `<h4 class="font-black text-sm mb-1">Savollar bo‘yicha vaqt</h4><div class="max-h-80 overflow-auto"><table class="tbl text-xs"><thead><tr><th>#</th><th>Savol</th><th>Javob</th><th>Vaqt</th></tr></thead><tbody>
      ${qs.map((q, i) => { const v = (a.answers || [])[i]; return `<tr class="${sus.has(i) || (f.penal || []).includes(i) ? 'bg-rose-50' : ''}"><td>${i + 1}</td><td>${esc(String(q.q).slice(0, 90))}</td><td>${v === null || v === undefined || v === '' ? '<span class="text-slate-400">—</span>' : q.t === 1 ? esc(String(v)) : esc(q.o?.[v] ?? '')}</td><td>${times[i] != null ? times[i] + ' s' : ''}</td></tr>`; }).join('')}</tbody></table></div>` : ''}`);
};

VIEWS.tests = async () => {
  const [{ data: tests }, { data: books }, { data: atts }] = await Promise.all([
    sb.from('ka_tests').select('*').in('kind', ['book', 'mix']).order('id', { ascending: false }),
    sb.from('ka_books').select('id,title').order('title'),
    sb.from('ka_attempts').select('test_id,passed,status')
  ]);
  S.cache.tests = tests || [];
  S.cache.books = S.cache.books?.length ? S.cache.books : books || [];
  S.cache.bookList = books || [];
  const st = {};
  (atts || []).forEach(a => { if (a.status !== 'done') return; st[a.test_id] = st[a.test_id] || { n: 0, p: 0 }; st[a.test_id].n++; if (a.passed) st[a.test_id].p++; });
  const bname = id => (books || []).find(b => b.id === id)?.title || '—';
  $('view').innerHTML = page('Kitob testlari', 'Kitobni o‘qigan a’zo botda test topshiradi; o‘tsa — audio taqriz yuboradi.', '<button class="btn btn-gold" onclick="editTest()">＋ Test qo‘shish</button>') + `
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th>Test</th><th>Kitob</th><th>Savollar</th><th>O‘tish</th><th>Urinish</th><th>Topshirgan / o‘tgan</th><th>Holat</th><th></th></tr></thead><tbody>
    ${S.cache.tests.map(t => `<tr>
      <td class="font-bold">${esc(t.title)}</td><td>${t.kind === 'mix' ? '🎲 barcha kitoblar bazasi' : esc(bname(t.book_id))}</td><td>${t.kind === 'mix' ? `<b>${t.draw_mcq || 0}🔘 + ${t.draw_text || 0}✍️</b>` : isBank(t) ? `<b>${t.draw_mcq || 0}🔘 + ${t.draw_text || 0}✍️</b><div class="text-xs text-slate-500">bazada ${(t.questions || []).length}</div>` : (t.questions || []).length}</td><td>${t.pass_pct}%${t.time_limit_min ? `<div class="text-xs text-slate-500">⏱ ${t.time_limit_min} daq.</div>` : ''}</td><td>${t.max_attempts}</td>
      <td>${st[t.id] ? `${st[t.id].n} / <b class="text-emerald-700">${st[t.id].p}</b>` : '0'}</td>
      <td>${t.active ? '<span class="badge bg-emerald-100 text-emerald-700">faol</span>' : '<span class="badge bg-slate-100">o‘chiq</span>'}</td>
      <td><button class="btn btn-soft btn-sm" onclick="editTest(${t.id})">✏️</button></td>
    </tr>`).join('') || '<tr><td colspan="8" class="text-center text-slate-400 py-8">Hali test yo‘q</td></tr>'}
    </tbody></table></div>`;
};

window.editTest = async (id, bookId, kind = 'book') => {
  if (!S.cache.bookList) { const { data } = await sb.from('ka_books').select('id,title').order('title'); S.cache.bookList = data || []; }
  const all = [...(S.cache.tests || []), ...(S.cache.contests || [])];
  const t = all.find(x => x.id === id) || { kind, title: '', book_id: bookId || null, questions: [], pass_pct: S.settings.rules?.passPct || 70, max_attempts: S.settings.rules?.maxAttempts || 3, time_limit_min: kind === 'contest' ? 30 : null, active: true, premium: false };
  const contest = t.kind === 'contest', mix = t.kind === 'mix';
  const local = v => (v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
  if (!id && bookId) { const b = S.cache.bookList.find(x => x.id === bookId); if (b) t.title = `«${b.title}» testi`; }
  modal(`
    <h2 class="font-serif text-2xl font-black mb-4">${id ? 'Tahrirlash' : contest ? 'Yangi tanlov' : 'Yangi kitob testi'}</h2>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label class="f sm:col-span-2">Nomi *<input id="t-title" class="inp" value="${esc(t.title)}"></label>
      ${contest ? `
        <label class="f">Ochiladi<input id="t-opens" type="datetime-local" class="inp" value="${local(t.opens_at)}"></label>
        <label class="f">Yopiladi<input id="t-closes" type="datetime-local" class="inp" value="${local(t.closes_at)}"></label>
        <label class="f">Vaqt (daqiqa)<input id="t-time" type="number" class="inp" value="${t.time_limit_min || ''}"></label>
        <label class="f">Kitob (ixtiyoriy)<select id="t-book" class="inp"><option value="">— umumiy —</option>${S.cache.bookList.map(b => `<option value="${b.id}" ${b.id === t.book_id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select></label>
        <label class="f sm:col-span-2">Tavsif<input id="t-desc" class="inp" value="${esc(t.description || '')}"></label>` : `
        ${mix ? '<div class="sm:col-span-2 text-sm rounded-xl bg-amber-50 text-amber-900 p-3">🎲 <b>Aralash test</b>: savollar barcha faol «Savollar bazasi» testlaridan olinadi. Ishlangan savollar kitobxonga qayta tushmaydi. Testdan birinchi marta o‘tganda reytingga +10 ball.</div>' : ''}
        <label class="f sm:col-span-2 ${mix ? 'hidden' : ''}">Kitob *<select id="t-book" class="inp">${S.cache.bookList.map(b => `<option value="${b.id}" ${b.id === t.book_id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select></label>
        <label class="f">O‘tish chegarasi (%)<input id="t-pass" type="number" class="inp" value="${t.pass_pct}"></label>
        <label class="f">Urinishlar soni<input id="t-max" type="number" class="inp" value="${t.max_attempts}"></label>
        <label class="f sm:col-span-2">⏱ Test vaqti (daqiqa) <span class="font-normal text-slate-400">— bo‘sh qoldirsangiz vaqt cheklanmaydi; tugasa test avtomatik yakunlanadi</span><input id="t-tlim" type="number" min="1" max="300" class="inp" value="${t.time_limit_min || ''}"></label>`}
      ${contest ? '' : `<label class="f sm:col-span-2 ${mix ? 'hidden' : ''}">Turi<select id="t-mode" class="inp" onchange="testMode(this.value)">
        <option value="fixed" ${isBank(t) ? '' : 'selected'}>Oddiy test — savollar va variantlarni o‘zingiz yozasiz</option>
        <option value="bank" ${isBank(t) ? 'selected' : ''}>🎲 Savollar bazasi — har safar tasodifiy savollar, variantlar avtomatik</option></select></label>
      <div id="t-bankf" class="sm:col-span-2 grid grid-cols-2 gap-3 ${isBank(t) ? '' : 'hidden'}">
        <label class="f">🔘 Variantli savollar<input id="t-dm" type="number" class="inp" value="${t.draw_mcq ?? 20}"></label>
        <label class="f">✍️ Yozma savollar<input id="t-dt" type="number" class="inp" value="${t.draw_text ?? 10}"></label>
        <div class="col-span-2 text-xs rounded-xl bg-violet-50 text-violet-800 p-3">Har urinishda bazadan shuncha savol tasodifiy tanlanadi. 4 variantli savollarda noto‘g‘ri variantlar shu kitobning boshqa javoblaridan olinadi. Yozma savollar faqat qisqa javobli (≤ 4 so‘z) savollardan tanlanadi; tekshirishda katta-kichik harf, tutuq belgisi va kichik imlo xatolari kechiriladi.<br>🖼 <b>Rasmli savollar avtomatik:</b> javobi rasm bilan ko‘rsatsa bo‘ladigan narsa bo‘lsa (ot, fil, qilich, saroy, oltin, daryo, askar, tabib, olma… — 150 ga yaqin so‘z), ilovadagi aralash testda bunday savol 4 ta rasm-variant bilan beriladi.</div>
      </div>`}
      <label class="f sm:col-span-2 ${mix ? 'hidden' : ''}"><span id="t-qlab">${isBank(t) ? 'Savollar bazasi <span class="font-normal text-slate-400">— savol, keyingi qatorda <b>=</b> bilan javob</span>' : 'Savollar <span class="font-normal text-slate-400">— har savoldan keyin variantlar; to‘g‘ri javob oldiga <b>*</b> qo‘ying</span>'}</span>
        <textarea id="t-qs" rows="14" class="inp font-mono text-xs" placeholder="${isBank(t) ? '1. Sizif qayerini jarohatlab oldi?&#10;= Oyog‘ini' : '1. Asar muallifi kim?&#10;A) Oybek&#10;*B) Abdulla Qodiriy&#10;C) Cho‘lpon&#10;D) Hamza'}">${esc(isBank(t) ? bankToText(t.questions) : questionsToText(t.questions))}</textarea></label>
    </div>
    <div class="mt-3 rounded-xl bg-sky-50 p-3 grid grid-cols-2 sm:grid-cols-3 gap-3 items-end text-sm">
      <div class="col-span-2 sm:col-span-3 font-black text-sky-900">🛡 Halol test himoyasi <span class="font-normal text-xs text-sky-800">— AI va boshqalardan ko‘chirishni qiyinlashtiradi</span></div>
      <label class="f">⏳ Variantli savolga (soniya)<input id="t-qm" type="number" min="0" max="600" class="inp" value="${t.q_sec_mcq ?? 30}"></label>
      <label class="f">⏳ Yozma savolga (soniya)<input id="t-qt" type="number" min="0" max="900" class="inp" value="${t.q_sec_text ?? 90}"></label>
      <label class="flex items-center gap-2 col-span-2 sm:col-span-1"><input type="checkbox" id="t-guard" ${t.guard !== false ? 'checked' : ''}> Ilovadan chiqish, nusxa, kengaytmani nazorat qilish</label>
      <div class="col-span-2 sm:col-span-3 text-xs text-sky-800">0 — savolga vaqt cheklanmaydi. Botda savol xabarlarini nusxalash va forward qilish doim yopiq. Ilovada: savol matni rasm bo‘lib chiqadi, 1-chiqish ogohlantirish, keyingisida joriy savol xato bo‘ladi. Shubhali urinishlar natijalarda 🛡 belgisi bilan ko‘rinadi — darsda og‘zaki so‘rab tekshiring.</div>
    </div>
    <div class="flex gap-4 mt-3 text-sm">
      <label class="flex items-center gap-2"><input type="checkbox" id="t-active" ${t.active ? 'checked' : ''}> Faol</label>
      <label class="flex items-center gap-2"><input type="checkbox" id="t-premium" ${t.premium ? 'checked' : ''}> 🔒 Pullik a’zolar uchun</label>
    </div>
    <div id="t-check" class="text-xs mt-2"></div>
    <div class="flex gap-2 mt-4">
      <button class="btn btn-gold" onclick="saveTest(${id || 'null'}, '${t.kind}')">💾 Saqlash</button>
      <button class="btn btn-soft" onclick="checkQs()">🔎 Tekshirish</button>
      ${id && is('admin') ? `<button class="btn btn-red" onclick="deleteTest(${id})">🗑</button>` : ''}
    </div>`);
};
window.testMode = v => {
  const b = v === 'bank';
  $('t-bankf').classList.toggle('hidden', !b);
  $('t-qlab').innerHTML = b ? 'Savollar bazasi <span class="font-normal text-slate-400">— savol, keyingi qatorda <b>=</b> bilan javob</span>' : 'Savollar <span class="font-normal text-slate-400">— har savoldan keyin variantlar; to‘g‘ri javob oldiga <b>*</b> qo‘ying</span>';
};
const bankMode = () => $('t-mode')?.value === 'bank';
window.checkQs = () => {
  if (bankMode()) {
    const { qs, bad } = parseBank($('t-qs').value);
    const w = qs.filter(x => x.w).length;
    $('t-check').innerHTML = bad >= 0 ? `<span class="text-rose-600 font-bold">⚠️ ${bad + 1}-savolda javob (= bilan boshlanadigan qator) yo‘q.</span>` : `<span class="text-emerald-700 font-bold">✅ Bazada ${qs.length} ta savol, shundan ${w} tasi yozma javobga mos.</span>`;
    return bad < 0 && qs.length >= 4 ? qs : null;
  }
  const { qs, bad } = parseQuestions($('t-qs').value);
  $('t-check').innerHTML = bad >= 0 ? `<span class="text-rose-600 font-bold">⚠️ ${bad + 1}-savolda kamida 2 variant va bitta * belgili to‘g‘ri javob bo‘lishi kerak.</span>` : `<span class="text-emerald-700 font-bold">✅ ${qs.length} ta savol to‘g‘ri.</span>`;
  return bad < 0 && qs.length ? qs : null;
};
const guardRow = () => ({ q_sec_mcq: Math.max(0, Number($('t-qm').value) || 0) || null, q_sec_text: Math.max(0, Number($('t-qt').value) || 0) || null, guard: $('t-guard').checked });
window.saveTest = async (id, kind) => {
  if (kind === 'mix') {
    const row = { ...guardRow(), title: $('t-title').value.trim(), active: $('t-active').checked, premium: $('t-premium').checked, pass_pct: Number($('t-pass').value) || 70,
      max_attempts: Math.min(20, Number($('t-max').value) || 20), time_limit_min: Number($('t-tlim').value) || null, draw_mcq: Math.max(0, Number($('t-dm').value) || 0), draw_text: Math.max(0, Number($('t-dt').value) || 0) };
    if (!row.title) return toast('Nomini kiriting', false);
    const { error } = await sb.from('ka_tests').update(row).eq('id', id);
    if (chk(error, 'Saqlandi')) { closeModal(); render(); }
    return;
  }
  const qs = checkQs();
  if (!qs) return toast('Savollarni tekshiring', false);
  if (!bankMode() && qs.some(q => q.o.length > 6)) return toast('Ko‘pi bilan 6 ta variant', false);
  const title = $('t-title').value.trim();
  if (!title) return toast('Nomini kiriting', false);
  const row = { ...guardRow(), kind, title, questions: qs, active: $('t-active').checked, premium: $('t-premium').checked, book_id: Number($('t-book').value) || null };
  if (kind === 'contest') {
    Object.assign(row, {
      description: $('t-desc').value.trim() || null, time_limit_min: Number($('t-time').value) || null, max_attempts: 1, pass_pct: 0,
      opens_at: $('t-opens').value ? new Date($('t-opens').value).toISOString() : null,
      closes_at: $('t-closes').value ? new Date($('t-closes').value).toISOString() : null
    });
    if (!row.opens_at || !row.closes_at) return toast('Ochilish va yopilish vaqtini kiriting', false);
    if (!id) row.announced = new Date(row.opens_at) < new Date(Date.now() - 3600_000);
  } else {
    if (!row.book_id) return toast('Kitobni tanlang', false);
    Object.assign(row, { pass_pct: Number($('t-pass').value) || 70, max_attempts: Number($('t-max').value) || 3, time_limit_min: Number($('t-tlim').value) || null });
    if (bankMode()) {
      Object.assign(row, { draw_mcq: Math.max(0, Number($('t-dm').value) || 0), draw_text: Math.max(0, Number($('t-dt').value) || 0) });
      if (!row.draw_mcq && !row.draw_text) return toast('Savollar sonini kiriting', false);
    } else Object.assign(row, { draw_mcq: null, draw_text: null });
  }
  const { error } = id ? await sb.from('ka_tests').update(row).eq('id', id) : await sb.from('ka_tests').insert(row);
  if (chk(error, 'Saqlandi')) { closeModal(); render(); }
};
window.deleteTest = async id => { if (!confirm('Test va barcha urinishlar o‘chiriladi. Davom etasizmi?')) return; const { error } = await sb.from('ka_tests').delete().eq('id', id); if (chk(error, 'O‘chirildi')) { closeModal(); render(); } };

// =========================================================
// 🎙 Audio taqrizlar
// =========================================================
VIEWS.reviews = async () => {
  let q = sb.from('ka_reviews').select('*, member:ka_members(full_name,city), book:ka_books(title), attempt:ka_attempts(pct)').order('id', { ascending: F.rv === 'Yangi' }).limit(100);
  if (F.rv !== 'all') q = q.eq('status', F.rv);
  const { data: rows } = await q;
  const pass = S.settings.rules?.reviewPass ?? 6;
  $('view').innerHTML = page('Audio taqrizlar', `Testdan o‘tgan a’zolar yuborgan 2 daqiqalik ovozli taqrizlar. ${pass}+ ball — kitob yakunlanadi va sertifikat avtomatik yuboriladi.`, `
    <select class="inp w-44" onchange="setFilter('rv', this.value)">${[['Yangi', '⏳ Yangi'], ['Qayta', '🔁 Qayta so‘ralgan'], ['Baholandi', '✅ Baholangan'], ['all', 'Hammasi']].map(([v, l]) => `<option value="${v}" ${v === F.rv ? 'selected' : ''}>${l}</option>`).join('')}</select>`) + `
    <div class="space-y-3">
    ${(rows || []).map(r => `
      <div class="card">
        <div class="flex items-start gap-4 flex-wrap">
          <div class="flex-1 min-w-[220px]">
            <div class="font-black">${esc(r.member?.full_name)} <span class="text-xs font-normal text-slate-400">${esc(r.member?.city || '')}</span></div>
            <div class="text-sm">📖 ${esc(r.book?.title)} · test: <b>${r.attempt?.pct ?? '—'}%</b> · ⏱ ${r.duration || '?'} s</div>
            <div class="text-xs text-slate-400">${fmt(r.created_at)} · #${r.id}</div>
            ${r.status !== 'Yangi' ? `<div class="text-sm mt-1">${r.status === 'Baholandi' ? `✅ Baho: <b>${r.score}/10</b>` : '🔁 Qayta yuborish so‘ralgan'}${r.comment ? ` — <i>${esc(r.comment)}</i>` : ''}</div>` : ''}
          </div>
          <div class="w-full sm:w-auto"><button class="btn btn-soft btn-sm" id="pl-${r.id}" onclick="playReview(${r.id}, '${esc(r.file_id)}')">▶️ Tinglash</button><div id="au-${r.id}"></div></div>
        </div>
        ${r.status !== 'Baholandi' ? `
        <div class="mt-3 flex items-end gap-2 flex-wrap">
          <div><div class="text-xs font-bold text-slate-500 mb-1">Baho</div><div class="flex gap-1" id="sc-${r.id}">${[...Array(11).keys()].map(n => `<button onclick="pickScore(${r.id},${n})" class="w-8 h-8 rounded-lg text-sm font-black ${n >= pass ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}" data-n="${n}">${n}</button>`).join('')}</div></div>
          <input id="cm-${r.id}" class="inp flex-1 min-w-[200px]" placeholder="Izoh (a’zoga yuboriladi)">
          <button class="btn btn-gold" onclick="gradeReview(${r.id})">✅ Baholash</button>
          <button class="btn btn-soft" onclick="gradeReview(${r.id}, true)">🔁 Qayta so‘rash</button>
        </div>` : ''}
      </div>`).join('') || '<div class="card text-slate-400 text-center py-10">🎉 Kutilayotgan taqriz yo‘q</div>'}
    </div>`;
};
// =========================================================
// 🎧 Bob tekshiruvlari (audio kitob: test + yozma + ovoz)
// =========================================================
VIEWS.chapters = async () => {
  let q = sb.from('ka_chapter_checks').select('*, member:ka_members(full_name,city), book:ka_books(title,audio_chapters)').order('submitted_at', { ascending: F.ck === 'pending', nullsFirst: false }).limit(100);
  if (F.ck !== 'all') q = q.eq('status', F.ck); else q = q.neq('status', 'draft');
  const { data: rows } = await q;
  const ST = { pending: '⏳ Kutilmoqda', redo: '🔁 Qayta so‘ralgan', approved: '✅ Qabul qilingan', auto: '🤖 Faqat test', all: 'Hammasi' };
  $('view').innerHTML = page('Bob tekshiruvlari', 'Audio kitobning har bobi oxirida kitobxon test yechadi, yozma javob va ovozli tushuntirish yuboradi. Qabul qilinsa — keyingi bob ochiq qoladi va bahoga teng ball qo‘shiladi; «Qayta» — bob yana qulflanadi.', `
    <select class="inp w-48" onchange="setFilter('ck', this.value)">${Object.entries(ST).map(([v, l]) => `<option value="${v}" ${v === F.ck ? 'selected' : ''}>${l}</option>`).join('')}</select>`) + `
    <div class="space-y-3">
    ${(rows || []).map(r => {
      const c = (r.book?.audio_chapters || [])[r.ch] || {};
      return `<div class="card">
        <div class="flex items-start gap-4 flex-wrap">
          <div class="flex-1 min-w-[240px]">
            <div class="font-black">${esc(r.member?.full_name)} <span class="text-xs font-normal text-slate-400">${esc(r.member?.city || '')}</span></div>
            <div class="text-sm">🎧 ${esc(r.book?.title)} — <b>${r.ch + 1}. ${esc(r.ch_title || c.title || '')}</b></div>
            <div class="text-xs text-slate-400">${r.submitted_at ? fmt(r.submitted_at) : ''} · #${r.id} · ${ST[r.status] || r.status}</div>
            <div class="text-sm mt-1">📝 Test: <b>${r.test_correct}/${r.test_total}</b>${r.test_tries > 1 ? ` <span class="text-xs text-slate-400">(${r.test_tries}-urinishda)</span>` : ''}${r.score != null ? ` · ⭐ Baho: <b>${r.score}/10</b>` : ''}${r.teacher_note ? ` — <i>${esc(r.teacher_note)}</i>` : ''}</div>
          </div>
          ${r.voice_path || r.voice_file_id ? `<div class="w-full sm:w-auto"><button class="btn btn-soft btn-sm" id="ckp-${r.id}" onclick="playChk(${r.id})">▶️ Ovoz (${r.voice_sec || '?'} s)</button><div id="cka-${r.id}"></div></div>` : ''}
        </div>
        ${c.v ? `<div class="text-xs text-slate-500 mt-2">🎙 Topshiriq: ${esc(c.v)}</div>` : ''}
        ${r.written ? `<div class="mt-2 p-3 rounded-xl bg-slate-50 text-sm"><div class="text-xs font-bold text-slate-500 mb-1">✍️ ${esc(c.w || 'Yozma javob')}</div><div class="whitespace-pre-wrap">${esc(r.written)}</div></div>` : ''}
        ${r.status === 'pending' ? `
        <div class="mt-3 flex items-end gap-2 flex-wrap">
          <div><div class="text-xs font-bold text-slate-500 mb-1">Baho</div><div class="flex gap-1" id="sc-c${r.id}">${[...Array(11).keys()].map(n => `<button onclick="pickScore('c${r.id}',${n})" data-n="${n}" class="w-8 h-8 rounded-lg text-sm font-black ${n >= 6 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">${n}</button>`).join('')}</div></div>
          <input id="ckn-${r.id}" class="inp flex-1 min-w-[200px]" placeholder="Izoh (kitobxonga yuboriladi)">
          <button class="btn btn-gold" onclick="gradeChk(${r.id})">✅ Qabul qilish</button>
          <button class="btn btn-soft" onclick="gradeChk(${r.id}, true)">🔁 Qayta topshirsin</button>
        </div>` : ''}
      </div>`;
    }).join('') || '<div class="card text-slate-400 text-center py-10">🎉 Kutilayotgan bob tekshiruvi yo‘q</div>'}
    </div>`;
};
window.playChk = async id => {
  $(`ckp-${id}`).textContent = '⏳';
  try {
    const r = await fn('chapter_voice', { id });
    if (!r.ok) throw new Error(r.error || 'Ovoz topilmadi');
    const url = r.url || await mediaUrl(r.fileId);
    $(`cka-${id}`).innerHTML = `<audio controls autoplay src="${url}" class="mt-2 w-72 max-w-full"></audio>`;
    $(`ckp-${id}`).remove();
  } catch (e) { $(`ckp-${id}`).textContent = '⚠️ Qayta urinish'; toast(e.message, false); }
};
window.gradeChk = async (id, redo = false) => {
  const k = 'c' + id;
  if (!redo && picked[k] === undefined) return toast('Avval bahoni tanlang (0–10)', false);
  if (redo && !$(`ckn-${id}`).value.trim()) return toast('Nimani tuzatish kerakligini izohda yozing', false);
  const r = await fn('grade_chapter', { id, decision: redo ? 'redo' : 'approved', score: picked[k] ?? 0, note: $(`ckn-${id}`).value });
  if (!r.ok) return toast(r.error, false);
  toast(redo ? 'Qayta topshirish so‘raldi — bob qulflandi' : 'Qabul qilindi, kitobxonga xabar yuborildi');
  refreshBadges(); render();
};
const picked = {};
window.pickScore = (id, n) => {
  picked[id] = n;
  document.querySelectorAll(`#sc-${id} button`).forEach(b => b.style.outline = Number(b.dataset.n) === n ? '3px solid #b8892d' : '');
};
window.playReview = async (id, fileId) => {
  $(`pl-${id}`).textContent = '⏳';
  try {
    const url = await mediaUrl(fileId);
    $(`au-${id}`).innerHTML = `<audio controls autoplay src="${url}" class="mt-2 w-72 max-w-full"></audio>`;
    $(`pl-${id}`).remove();
  } catch (e) { $(`pl-${id}`).textContent = '⚠️ Qayta urinish'; toast(e.message, false); }
};
window.gradeReview = async (id, again = false) => {
  if (!again && picked[id] === undefined) return toast('Avval bahoni tanlang (0–10)', false);
  const r = await fn('grade_review', { id, score: picked[id] ?? 0, comment: $(`cm-${id}`).value, again });
  if (!r.ok) return toast(r.error, false);
  toast(again ? 'Qayta yuborish so‘raldi' : r.completed ? `Kitob yakunlandi${r.certificate ? ', sertifikat yuborildi 🎓' : ' (sertifikat yuborilmadi: ' + (r.certError || '') + ')'}` : 'Baholandi');
  refreshBadges(); render();
};

// =========================================================
// 👥 Guruhlar, chat, uchrashuvlar
// =========================================================
let chatSub = null, openGroupId = null;
VIEWS.groups = async () => {
  const [{ data: groups }, { data: gm }, { data: staff }, { data: books }] = await Promise.all([
    sb.from('ka_groups').select('*, book:ka_books(title)').order('id'),
    sb.from('ka_group_members').select('group_id'),
    sb.from('ka_staff').select('id,full_name,role').in('role', ['admin', 'moderator']),
    sb.from('ka_books').select('id,title').order('title')
  ]);
  S.cache.groups = groups || []; S.cache.staff = staff || []; S.cache.bookList = books || [];
  const cnt = {};
  (gm || []).forEach(x => { cnt[x.group_id] = (cnt[x.group_id] || 0) + 1; });
  if (openGroupId && !S.cache.groups.some(g => g.id === openGroupId)) openGroupId = null;
  $('view').innerHTML = page('Guruhlar va chat', 'Kitobxonlik guruhlari: chat (Mini App), Jitsi uchrashuvlari, a’zolar.', is('admin') ? '<button class="btn btn-gold" onclick="editGroup()">＋ Guruh yaratish</button>' : '') + `
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div class="space-y-3">
      ${S.cache.groups.map(g => `
        <button onclick="openGroup(${g.id})" class="card w-full text-left ${openGroupId === g.id ? 'ring-2 ring-gold-500' : ''} ${g.active ? '' : 'opacity-60'}">
          <div class="flex items-center gap-2"><div class="font-black flex-1">${esc(g.name)}</div>${g.premium ? '<span class="badge bg-gold-100 text-gold-700">🔒</span>' : ''}${g.is_open ? '' : '<span class="badge bg-slate-100">yopiq</span>'}</div>
          <div class="text-xs text-slate-500 mt-1">👤 ${cnt[g.id] || 0} a’zo · 🎓 ${esc(S.cache.staff.find(s => s.id === g.moderator_id)?.full_name || 'moderatorsiz')}</div>
          ${g.book?.title ? `<div class="text-xs mt-1">📖 ${esc(g.book.title)}</div>` : ''}
          <div class="text-xs mt-1 font-mono text-gold-600">Kod: ${esc(g.invite_code)}</div>
        </button>`).join('') || '<div class="card text-slate-400">Hali guruh yo‘q</div>'}
      </div>
      <div class="lg:col-span-2" id="group-panel">${openGroupId ? '' : '<div class="card text-slate-400 text-center py-16">← Guruhni tanlang</div>'}</div>
    </div>`;
  if (openGroupId) openGroup(openGroupId);
};
window.editGroup = id => {
  const g = S.cache.groups.find(x => x.id === id) || { name: '', description: '', moderator_id: null, book_id: null, is_open: true, premium: false, active: true };
  modal(`
    <h2 class="font-serif text-2xl font-black mb-4">${id ? 'Guruhni tahrirlash' : 'Yangi guruh'}</h2>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label class="f sm:col-span-2">Nomi *<input id="g-name" class="inp" value="${esc(g.name)}" placeholder="Masalan: Payshanba kitob klubi"></label>
      <label class="f sm:col-span-2">Tavsif<input id="g-desc" class="inp" value="${esc(g.description || '')}"></label>
      <label class="f">Moderator / ustoz<select id="g-mod" class="inp" ${is('admin') ? '' : 'disabled'}><option value="">—</option>${S.cache.staff.map(s => `<option value="${s.id}" ${s.id === g.moderator_id ? 'selected' : ''}>${esc(s.full_name)} (${s.role})</option>`).join('')}</select></label>
      <label class="f">Hozir o‘qilayotgan kitob<select id="g-book" class="inp"><option value="">—</option>${S.cache.bookList.map(b => `<option value="${b.id}" ${b.id === g.book_id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select></label>
    </div>
    <div class="flex gap-4 mt-3 text-sm flex-wrap">
      <label class="flex items-center gap-2"><input type="checkbox" id="g-open" ${g.is_open ? 'checked' : ''}> Ochiq (botdagi ro‘yxatda ko‘rinadi)</label>
      <label class="flex items-center gap-2"><input type="checkbox" id="g-premium" ${g.premium ? 'checked' : ''}> 🔒 Pullik a’zolar</label>
      <label class="flex items-center gap-2"><input type="checkbox" id="g-active" ${g.active ? 'checked' : ''}> Faol</label>
    </div>
    <div class="flex gap-2 mt-4"><button class="btn btn-gold" onclick="saveGroup(${id || 'null'})">💾 Saqlash</button>
    ${id && is('admin') ? `<button class="btn btn-red" onclick="deleteGroup(${id})">🗑 O‘chirish</button>` : ''}</div>`);
};
window.saveGroup = async id => {
  const row = { name: $('g-name').value.trim(), description: $('g-desc').value.trim() || null, book_id: Number($('g-book').value) || null, is_open: $('g-open').checked, premium: $('g-premium').checked, active: $('g-active').checked };
  if (is('admin')) row.moderator_id = $('g-mod').value || null;
  if (!row.name) return toast('Nomini kiriting', false);
  const { data, error } = id ? await sb.from('ka_groups').update(row).eq('id', id).select('id').single() : await sb.from('ka_groups').insert(row).select('id').single();
  if (chk(error, 'Saqlandi')) { closeModal(); openGroupId = data.id; render(); }
};
window.deleteGroup = async id => { if (!confirm('Guruh, chat tarixi va uchrashuvlar o‘chiriladi. Davom etasizmi?')) return; const { error } = await sb.from('ka_groups').delete().eq('id', id); if (chk(error, 'O‘chirildi')) { closeModal(); openGroupId = null; render(); } };

window.openGroup = async id => {
  openGroupId = id;
  document.querySelectorAll('#view .card.ring-2').forEach(e => e.classList.remove('ring-2', 'ring-gold-500'));
  const g = S.cache.groups.find(x => x.id === id);
  const can = is('admin') || g.moderator_id === S.me.id;
  const [{ data: msgs }, { data: meets }, { data: mem }] = await Promise.all([
    sb.from('ka_messages').select('*').eq('group_id', id).order('id', { ascending: false }).limit(80),
    sb.from('ka_meetings').select('*').eq('group_id', id).order('starts_at', { ascending: false }).limit(20),
    sb.from('ka_group_members').select('joined_at, member:ka_members(id,full_name,city,phone)').eq('group_id', id)
  ]);
  const jitsi = (S.settings.jitsi?.domain || 'meet.jit.si').replace(/^https?:\/\//, '');
  const bot = S.settings.botUsername;
  const now = Date.now();
  $('group-panel').innerHTML = `
    <div class="card">
      <div class="flex items-start gap-3 flex-wrap">
        <div class="flex-1"><h2 class="font-serif text-2xl font-black">${esc(g.name)}</h2>
          <div class="text-xs text-slate-500">${esc(g.description || '')}</div>
          <div class="text-xs mt-1">🔑 Kod: <b class="font-mono">${esc(g.invite_code)}</b>${bot ? ` · 🔗 <a class="text-sky-600" target="_blank" href="https://t.me/${esc(bot)}?start=g_${esc(g.invite_code)}">t.me/${esc(bot)}?start=g_${esc(g.invite_code)}</a> <button class="text-gold-600 font-bold" onclick="navigator.clipboard.writeText('https://t.me/${esc(bot)}?start=g_${esc(g.invite_code)}');toast('Havola nusxalandi')">nusxa</button>` : ''}</div>
        </div>
        ${can ? `<button class="btn btn-soft btn-sm" onclick="editGroup(${g.id})">✏️ Sozlash</button>` : ''}
      </div>
    </div>
    <div class="grid grid-cols-1 xl:grid-cols-5 gap-4 mt-4">
      <div class="xl:col-span-3 card flex flex-col" style="height:560px">
        <h3 class="font-black mb-2">💬 Chat</h3>
        <div id="chat-box" class="flex-1 overflow-y-auto space-y-2 pr-1 text-sm"></div>
        ${can ? `<form class="flex gap-2 mt-2" onsubmit="staffSend(event, ${g.id})"><input id="chat-inp" class="inp" maxlength="2000" placeholder="Ustoz sifatida yozish…"><button class="btn btn-gold">➤</button></form>` : '<div class="text-xs text-slate-400 mt-2">Faqat guruh moderatori va admin yozadi.</div>'}
      </div>
      <div class="xl:col-span-2 space-y-4">
        <div class="card">
          <h3 class="font-black mb-2">🎥 Uchrashuvlar</h3>
          ${can ? `<div class="space-y-2 mb-3 p-3 rounded-xl bg-gold-50">
            <input id="mt-title" class="inp" placeholder="Mavzu: «Kichkina shahzoda» muhokamasi">
            <div class="grid grid-cols-2 gap-2"><input id="mt-start" type="datetime-local" class="inp"><input id="mt-dur" type="number" class="inp" value="60" placeholder="daqiqa"></div>
            <input id="mt-notes" class="inp" placeholder="Izoh (ixtiyoriy)">
            <button class="btn btn-gold w-full justify-center" onclick="addMeeting(${g.id})">＋ Rejalashtirish va xabar berish</button>
            <div class="flex gap-4 text-xs"><label class="flex items-center gap-1"><input type="checkbox" id="mt-lobby" checked> 🚪 Kutish xonasi</label><label class="flex items-center gap-1"><input type="checkbox" id="mt-record"> ⏺ Yozib olish</label></div>
            <p class="text-[11px] text-slate-500">A’zolarga darhol xabar va 30 daqiqa oldin eslatma boradi. Ular Telegram’dagi “🎥 Darsga kirish” tugmasi bilan kiradi.</p>
          </div>` : ''}
          <div class="space-y-2">
          ${(meets || []).map(m => { const end = new Date(m.starts_at).getTime() + m.duration_min * 60000; return `
            <div class="text-sm border-b border-slate-100 pb-2 ${end < now ? 'opacity-50' : ''}">
              <div class="font-bold">${esc(m.title)}</div>
              <div class="text-xs text-slate-500">${fmt(m.starts_at)} · ${m.duration_min} daq. ${m.reminded ? '· ⏰ eslatildi' : ''}</div>
              <div class="flex gap-1 mt-1">
                ${can && m.status !== 'ended' && end > now - 3600000 ? `<button class="btn btn-sm btn-green" onclick="startLesson(${m.id})">🎥 ${m.status === 'live' ? 'Qaytish' : 'Boshlash'}</button>` : ''}
                <button class="btn btn-sm btn-soft" onclick="attendance(${m.id})">📋 Davomat</button>
                ${can && end > now ? `<button class="btn btn-sm btn-soft" onclick="notifyMeeting(${m.id})">📣 Qayta xabar</button><button class="btn btn-sm btn-soft" onclick="deleteMeeting(${m.id}, ${g.id})">🗑</button>` : ''}
              </div>
            </div>`; }).join('') || '<div class="text-sm text-slate-400">Hali uchrashuv yo‘q</div>'}
          </div>
        </div>
        <div class="card">
          <h3 class="font-black mb-2">👤 A’zolar (${(mem || []).length})</h3>
          <div class="max-h-72 overflow-y-auto space-y-1 text-sm">
          ${(mem || []).map(x => `<div class="flex items-center gap-2"><span class="flex-1">${esc(x.member?.full_name)} <span class="text-xs text-slate-400">${esc(x.member?.city || '')}</span></span>${can ? `<button class="text-rose-500 text-xs" onclick="kick(${g.id}, ${x.member?.id})">chiqarish</button>` : ''}</div>`).join('') || '<div class="text-slate-400">Hali a’zo yo‘q — kod yoki havolani ulashing.</div>'}
          </div>
        </div>
      </div>
    </div>`;
  const box = $('chat-box');
  box.innerHTML = '';
  (msgs || []).reverse().forEach(m => addChatMsg(m, can));
  box.scrollTop = box.scrollHeight;
  if (chatSub) sb.removeChannel(chatSub);
  chatSub = sb.channel(`chat-${id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ka_messages', filter: `group_id=eq.${id}` }, p => {
      if (p.eventType === 'INSERT') { addChatMsg(p.new, can); box.scrollTop = box.scrollHeight; }
      if (p.eventType === 'UPDATE') { const el = $(`cm${p.new.id}`); if (el) el.outerHTML = chatMsgHtml(p.new, can); }
    }).subscribe();
};
function chatMsgHtml(m, can) {
  return `<div id="cm${m.id}" class="group flex gap-2 ${m.staff_id ? 'bg-gold-50' : 'bg-slate-50'} rounded-xl px-3 py-2">
    <div class="flex-1 min-w-0"><div class="text-xs font-black ${m.staff_id ? 'text-gold-600' : 'text-slate-600'}">${m.staff_id ? '🎓 ' : ''}${esc(m.author_name)} <span class="font-normal text-slate-400">${fmt(m.created_at)}</span></div>
    <div class="whitespace-pre-wrap break-words ${m.deleted ? 'italic text-slate-400' : ''}">${m.deleted ? 'o‘chirilgan: ' + esc(m.text) : esc(m.text)}</div></div>
    ${can && !m.deleted ? `<button class="opacity-0 group-hover:opacity-100 text-xs text-rose-500" onclick="delMsg(${m.id})">o‘chirish</button>` : ''}
  </div>`;
}
function addChatMsg(m, can) { if ($(`cm${m.id}`)) return; $('chat-box').insertAdjacentHTML('beforeend', chatMsgHtml(m, can)); }
window.staffSend = async (e, gid) => {
  e.preventDefault();
  const text = $('chat-inp').value.trim();
  if (!text) return;
  $('chat-inp').value = '';
  const { error } = await sb.from('ka_messages').insert({ group_id: gid, staff_id: S.me.id, author_name: S.me.full_name || 'Ustoz', text });
  if (error) { $('chat-inp').value = text; toast(error.message, false); }
};
window.delMsg = async id => { const { error } = await sb.from('ka_messages').update({ deleted: true }).eq('id', id); chk(error); };
window.kick = async (gid, mid) => { if (!confirm('A’zoni guruhdan chiqarasizmi?')) return; const { error } = await sb.from('ka_group_members').delete().eq('group_id', gid).eq('member_id', mid); if (chk(error, 'Chiqarildi')) openGroup(gid); };
window.addMeeting = async gid => {
  const title = $('mt-title').value.trim(), start = $('mt-start').value;
  if (!title || !start) return toast('Mavzu va vaqtni kiriting', false);
  const startsAt = new Date(start);
  const { data, error } = await sb.from('ka_meetings').insert({
    group_id: gid, title, starts_at: startsAt.toISOString(), duration_min: Number($('mt-dur').value) || 60, notes: $('mt-notes').value.trim() || null,
    lobby: $('mt-lobby').checked, record: $('mt-record').checked,
    reminded: startsAt.getTime() - Date.now() < 30 * 60000
  }).select('id').single();
  if (!chk(error)) return;
  const r = await fn('meeting_notify', { id: data.id });
  toast(r.ok ? `Uchrashuv rejalashtirildi, ${r.sent} a’zoga xabar yuborildi` : `Saqlandi, lekin xabar yuborilmadi: ${r.error}`, r.ok);
  openGroup(gid);
};
window.notifyMeeting = async id => { const r = await fn('meeting_notify', { id }); r.ok ? toast(`${r.sent} a’zoga yuborildi`) : toast(r.error, false); };
window.deleteMeeting = async (id, gid) => { if (!confirm('Uchrashuvni bekor qilasizmi?')) return; const { error } = await sb.from('ka_meetings').delete().eq('id', id); if (chk(error, 'Bekor qilindi')) openGroup(gid); };

// =========================================================
// 🎥 VIDEO-DARSLAR (Zoom o'rnida): bosh sahifa, jadval, davomat, yozuvlar
// =========================================================
async function meetFn(action, body = {}) {
  const { data, error } = await sb.functions.invoke('ka-meet', { body: { action, ...body } });
  if (error) { let msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { /* */ } return { ok: false, error: msg }; }
  return data;
}
// Oyna bosish paytida darhol ochiladi (aks holda brauzer popup'ni bloklaydi), manzil keyin beriladi
const NATIVE = !!window.Capacitor?.isNativePlatform?.();
const preOpen = () => { if (NATIVE) return null; try { return window.open('', 'ka-meet'); } catch (e) { return null; } };
function openRoom(join, w) {
  try { localStorage.setItem('ka-meet-join', JSON.stringify(join)); } catch (e) { /* */ }
  if (w) w.location.href = 'meet.html'; else location.href = 'meet.html';
}
let lessonBusy = false; // dars tugmalari ikki marta bosilmasin
window.startLesson = async id => {
  if (lessonBusy) return;
  lessonBusy = true; setTimeout(() => { lessonBusy = false; }, 5000);
  const w = preOpen();
  toast('Dars xonasi ochilmoqda…');
  const r = await meetFn('token', { meetingId: id });
  if (!r.ok) { w?.close(); return toast(r.error, false); }
  openRoom(r, w);
  setTimeout(render, 1500);
};
window.newLesson = () => {
  const groups = S.cache.groups || [];
  modal(`
    <h2 class="font-serif text-2xl font-black mb-1">🎥 Yangi dars</h2>
    <p class="text-sm text-slate-500 mb-4">Darhol boshlanadi. O‘quvchilarga botda <b>«🎥 Darsga kirish»</b> tugmasi boradi — dars ilova ichida ochiladi.</p>
    <div class="space-y-3">
      <label class="f">Mavzu<input id="nl-title" class="inp" value="Tezkor dars — ${new Date().toLocaleDateString('uz-UZ')}"></label>
      <label class="f">Guruh<select id="nl-group" class="inp"><option value="">🌍 Ochiq dars — barcha a’zolarga</option>${groups.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select></label>
      <div class="flex gap-4 text-sm"><label class="flex items-center gap-2"><input type="checkbox" id="nl-lobby"> 🚪 Kutish xonasi</label><label class="flex items-center gap-2"><input type="checkbox" id="nl-record"> ⏺ Yozib olish</label></div>
      <button class="btn btn-gold w-full justify-center py-3 text-base" onclick="instantLesson()">🎥 Darsni boshlash</button>
    </div>`);
  if (!groups.length) sb.from('ka_groups').select('id,name').eq('active', true).order('id').then(({ data }) => { S.cache.groups = data || []; const sel = $('nl-group'); if (sel) sel.innerHTML += (data || []).map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join(''); });
};
window.instantLesson = async () => {
  if (lessonBusy) return; // ikki marta bosilsa ikkita xona ochilmasin
  lessonBusy = true; setTimeout(() => { lessonBusy = false; }, 8000);
  document.querySelectorAll('[onclick="instantLesson()"]').forEach(b => { b.disabled = true; b.textContent = '⏳ Dars ochilmoqda…'; });
  const groupId = Number($('nl-group').value) || null;
  const w = preOpen();
  const r = await meetFn('instant', { title: $('nl-title').value.trim(), groupId, lobby: $('nl-lobby').checked, record: $('nl-record').checked });
  if (!r.ok) { lessonBusy = false; document.querySelectorAll('[onclick="instantLesson()"]').forEach(b => { b.disabled = false; b.textContent = '🎥 Darsni boshlash'; }); w?.close(); return toast(r.error, false); }
  closeModal();
  if (groupId) fn('meeting_notify', { id: r.meeting.id });
  openRoom(r, w);
  setTimeout(render, 1500);
};
window.scheduleLesson = async (id) => {
  const [{ data: groups }, { data: mt }, { data: books }] = await Promise.all([
    sb.from('ka_groups').select('id,name').eq('active', true).order('id'),
    id ? sb.from('ka_meetings').select('*').eq('id', id).single() : { data: null },
    sb.from('ka_books').select('id,title').eq('active', true).order('title')
  ]);
  const m = mt || { title: '', group_id: null, starts_at: new Date(Date.now() + 86400000).toISOString(), duration_min: 60, notes: '', lobby: true, record: false, agenda: [], book_id: null };
  const local = v => new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  modal(`
    <h2 class="font-serif text-2xl font-black mb-4">📅 ${id ? 'Darsni tahrirlash' : 'Dars rejalashtirish'}</h2>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label class="f sm:col-span-2">Mavzu *<input id="sl-title" class="inp" value="${esc(m.title)}" placeholder="«O‘tkan kunlar» tahlili"></label>
      <label class="f sm:col-span-2">Guruh *<select id="sl-group" class="inp">${(groups || []).map(g => `<option value="${g.id}" ${g.id === m.group_id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
      <label class="f">Boshlanishi<input id="sl-start" type="datetime-local" class="inp" value="${local(m.starts_at)}"></label>
      <label class="f">Davomiyligi (daqiqa)<input id="sl-dur" type="number" class="inp" value="${m.duration_min}"></label>
      <label class="f sm:col-span-2">Izoh<input id="sl-notes" class="inp" value="${esc(m.notes || '')}"></label>
      <label class="f sm:col-span-2">📖 Dars kitobi<select id="sl-book" class="inp"><option value="">— tanlanmagan —</option>${(books || []).map(b => `<option value="${b.id}" ${b.id === m.book_id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select></label>
      <label class="f sm:col-span-2">🗺 Dars rejasi (har qatorda bitta bosqich — darsda o‘quvchilar ko‘rib turadi)<textarea id="sl-agenda" class="inp" rows="4" placeholder="Salomlashish&#10;Uy vazifasini tekshirish&#10;Asar tahlili&#10;Viktorina&#10;Uyga vazifa">${esc((m.agenda || []).map(x => x.t).join('\n'))}</textarea></label>
    </div>
    <div class="flex gap-4 mt-3 text-sm"><label class="flex items-center gap-2"><input type="checkbox" id="sl-lobby" ${m.lobby ? 'checked' : ''}> 🚪 Kutish xonasi</label><label class="flex items-center gap-2"><input type="checkbox" id="sl-record" ${m.record ? 'checked' : ''}> ⏺ Yozib olish</label></div>
    ${(groups || []).length ? '' : '<p class="text-sm text-rose-600 mt-2">Avval “Guruhlar va chat” bo‘limida guruh yarating.</p>'}
    <div class="flex gap-2 mt-4"><button class="btn btn-gold" onclick="saveLesson(${id || 'null'})">💾 Saqlash va xabar berish</button>${id ? `<button class="btn btn-red" onclick="deleteLesson(${id})">🗑 Bekor qilish</button>` : ''}</div>`);
};
window.saveLesson = async id => {
  const title = $('sl-title').value.trim(), start = $('sl-start').value, gid = Number($('sl-group').value);
  if (!title || !start || !gid) return toast('Mavzu, guruh va vaqtni kiriting', false);
  const startsAt = new Date(start);
  const row = { group_id: gid, title, starts_at: startsAt.toISOString(), duration_min: Number($('sl-dur').value) || 60, notes: $('sl-notes').value.trim() || null,
    lobby: $('sl-lobby').checked, record: $('sl-record').checked, reminded: startsAt.getTime() - Date.now() < 30 * 60000,
    book_id: Number($('sl-book').value) || null, agenda: $('sl-agenda').value.split('\n').map(t => t.trim()).filter(Boolean).slice(0, 20).map(t => ({ t })) };
  const { data, error } = id ? await sb.from('ka_meetings').update(row).eq('id', id).select('id').single() : await sb.from('ka_meetings').insert(row).select('id').single();
  if (!chk(error)) return;
  const r = await fn('meeting_notify', { id: data.id });
  toast(r.ok ? `Saqlandi, ${r.sent} a’zoga xabar yuborildi` : `Saqlandi (xabar yuborilmadi: ${r.error})`, r.ok);
  closeModal(); render();
};
window.deleteLesson = async id => { if (!confirm('Dars bekor qilinsinmi?')) return; const { error } = await sb.from('ka_meetings').delete().eq('id', id); if (chk(error, 'Bekor qilindi')) { closeModal(); render(); } };

function lessonRow(m, compact = false) {
  const start = new Date(m.starts_at), end = start.getTime() + m.duration_min * 60000, now = Date.now();
  const live = m.status === 'live', ended = m.status === 'ended' || end < now - 3600000;
  const soon = !live && !ended && start.getTime() - now < 15 * 60000;
  return `<div class="flex items-center gap-3 p-3 rounded-2xl transition hover:shadow-md ${live ? 'bg-gradient-to-r from-rose-50 to-orange-50 border border-rose-200' : 'bg-white/90 border border-violet-100'}">
    <div class="w-16 text-center flex-none"><div class="text-lg font-black leading-none">${hm(start)}</div><div class="text-[10px] text-slate-500">${dayMon(start)}</div></div>
    <div class="flex-1 min-w-0"><div class="font-bold truncate">${live ? '<span class="live-dot mr-1"></span>' : ''}${esc(m.title)}</div>
      <div class="text-xs text-slate-500 truncate">${esc(m.group?.name || 'Guruhsiz')} · ${m.duration_min} daq.${m.lobby ? ' · 🚪' : ''}${m.record ? ' · ⏺' : ''}${ended ? ' · yakunlangan' : ''}</div></div>
    <div class="flex gap-1 flex-none">
      ${!ended ? `<button class="btn btn-sm ${live || soon ? 'btn-red' : 'btn-green'}" onclick="startLesson(${m.id})" title="${live ? 'Qaytish' : 'Boshlash'}">${live ? '●' : '▶'}<span class="hidden sm:inline">${live ? ' Qaytish' : ' Boshlash'}</span></button>` : ''}
      <button class="btn btn-sm btn-soft" title="Davomat" onclick="attendance(${m.id})">📋</button>
      ${!compact && !ended && !live ? `<button class="btn btn-sm btn-soft" title="Tahrirlash" onclick="scheduleLesson(${m.id})">✏️</button>` : ''}
    </div></div>`;
}

let clockT = null;
VIEWS.home = async () => {
  clearInterval(clockT);
  const host = is('admin', 'moderator');
  const day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const [d, { data: meets }, { data: regs }] = await Promise.all([
    refreshBadges(),
    host ? sb.from('ka_meetings').select('*, group:ka_groups(name)').gte('starts_at', new Date(day0.getTime() - 86400000).toISOString()).lte('starts_at', new Date(day0.getTime() + 8 * 86400000).toISOString()).order('starts_at') : { data: [] },
    sb.from('ka_course_regs').select('id,full_name,format,time_slot,created_at').eq('status', 'Yangi').order('id', { ascending: false }).limit(5)
  ]);
  const list = (meets || []).filter(m => m.status === 'live' || (m.status !== 'ended' && new Date(m.starts_at).getTime() + m.duration_min * 60000 > Date.now() - 3600000));
  const today = list.filter(m => new Date(m.starts_at).toDateString() === new Date().toDateString() || m.status === 'live');
  const later = list.filter(m => !today.includes(m)).slice(0, 6);
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Xayrli tong' : hour < 18 ? 'Xayrli kun' : 'Xayrli kech';
  $('view').innerHTML = `
    <div class="grid grid-cols-1 xl:grid-cols-5 gap-6">
      <div class="xl:col-span-3 space-y-6">
        <div>
          <div class="text-sm font-bold text-orange-500">${hello} 👋</div>
          <h1 class="font-serif text-3xl font-black">${esc((S.me.full_name || '').split(' ')[0] || 'Ustoz')}</h1>
        </div>
        ${host ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button class="tile g-coral" onclick="newLesson()"><span class="t-ico">🎥</span><span class="t-txt"><div class="font-black text-base 2xl:text-lg leading-tight break-words">Yangi dars</div><div class="text-xs opacity-85">darhol boshlash</div></span></button>
          <button class="tile g-blue" onclick="scheduleLesson()"><span class="t-ico">📅</span><span class="t-txt"><div class="font-black text-base 2xl:text-lg leading-tight break-words">Rejalashtirish</div><div class="text-xs opacity-85">guruhga dars</div></span></button>
          <button class="tile g-gold" onclick="go('groups')"><span class="t-ico">👥</span><span class="t-txt"><div class="font-black text-base 2xl:text-lg leading-tight break-words">Guruhlar</div><div class="text-xs opacity-85">chat va a’zolar</div></span></button>
          <button class="tile g-violet" onclick="go('courses')"><span class="t-ico">🎓</span><span class="t-txt"><div class="font-black text-base 2xl:text-lg leading-tight break-words">Arizalar</div><div class="text-xs opacity-85">${(regs || []).length} ta yangi</div></span></button>
        </div>` : `<div class="grid grid-cols-2 gap-3">
          <button class="tile g-violet" onclick="go('courses')"><span class="t-ico">🎓</span><span class="t-txt"><div class="font-black text-base 2xl:text-lg leading-tight break-words">Kurs arizalari</div><div class="text-xs opacity-85">yangi arizalar</div></span></button>
          <button class="tile g-mint" onclick="go('kassa')"><span class="t-ico">💳</span><span class="t-txt"><div class="font-black text-base 2xl:text-lg leading-tight break-words">Kassa</div><div class="text-xs opacity-85">to‘lovlar</div></span></button>
        </div>`}
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          ${[['👤', 'A’zolar', d?.members ?? 0, '#ffe4e6'], ['🎓', 'Yangi arizalar', (regs || []).length, '#ede9fe'], ['📚', 'Kitoblar', d?.books ?? 0, '#fef3c7'], ['📅', 'Kelgusi darslar', d?.meetings_next ?? 0, '#d1fae5']].map(([i, l, v, bg]) => `<div class="card py-4 stat"><span class="s-ico" style="background:${bg}">${i}</span><div><div class="text-2xl font-black leading-none">${v}</div><div class="text-[11px] font-bold text-slate-500 mt-1">${l}</div></div></div>`).join('')}
        </div>
        ${(regs || []).length ? `<div class="card"><div class="flex items-center justify-between mb-2"><h3 class="font-black">🎓 Yangi kurs arizalari</h3><button class="text-xs font-bold text-violet-600" onclick="go('courses')">Hammasi →</button></div>
          ${(regs || []).map(r => `<div class="flex flex-wrap items-center gap-x-2 text-sm py-1.5 border-b border-slate-100"><b class="flex-1 min-w-0 truncate">${esc(r.full_name)}</b><span class="text-xs text-slate-500">${esc(r.format || '')} · ${esc(r.time_slot || '')}</span><span class="text-xs text-slate-400">${dayMon(new Date(r.created_at))}</span></div>`).join('')}</div>` : ''}
      </div>
      <div class="xl:col-span-2 space-y-4">
        <div class="tile g-night" style="min-height:140px">
          <span class="t-txt"><div class="text-xs font-bold opacity-70">🕒 Hozir</div><div class="text-5xl font-black tracking-tight mt-1" id="home-clock"></div>
          <div class="text-sm opacity-80 mt-1" id="home-date"></div></span>
        </div>
        ${host ? `<div class="card">
          <div class="flex items-center justify-between mb-3"><h3 class="font-black">Bugungi darslar</h3><button class="text-xs font-bold text-violet-600" onclick="go('lessons')">Jadval →</button></div>
          <div class="space-y-2">${today.map(m => lessonRow(m, true)).join('') || '<div class="text-sm text-slate-400 py-4 text-center">Bugun dars yo‘q. “📅 Rejalashtirish” bilan qo‘shing.</div>'}</div>
          ${later.length ? `<h4 class="font-black text-sm mt-4 mb-2 text-slate-500">Keyingi kunlar</h4><div class="space-y-2">${later.map(m => lessonRow(m, true)).join('')}</div>` : ''}
        </div>` : ''}
      </div>
    </div>`;
  const tickClock = () => { const c = $('home-clock'); if (!c) return clearInterval(clockT); const n = new Date(); c.textContent = hm(n); $('home-date').textContent = `${HAFTA[n.getDay()]}, ${dayMon(n)} ${n.getFullYear()}`; };
  tickClock(); clockT = setInterval(tickClock, 15000);
};

let weekOffset = 0;
window.weekNav = n => { weekOffset = n === 0 ? 0 : weekOffset + n; render(); };
VIEWS.lessons = async () => {
  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) + weekOffset * 7);
  const sunday = new Date(monday.getTime() + 7 * 86400000);
  const [{ data: meets }, { data: att }] = await Promise.all([
    sb.from('ka_meetings').select('*, group:ka_groups(name)').gte('starts_at', monday.toISOString()).lt('starts_at', sunday.toISOString()).order('starts_at'),
    sb.from('ka_attendance').select('meeting_id')
  ]);
  const cnt = {}; (att || []).forEach(a => { cnt[a.meeting_id] = (cnt[a.meeting_id] || 0) + 1; });
  const days = [...Array(7)].map((_, i) => new Date(monday.getTime() + i * 86400000));
  const names = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
  $('view').innerHTML = page('Darslar jadvali', `${dayMon(monday)} — ${dayMon(new Date(sunday.getTime() - 1))} ${new Date(sunday.getTime() - 1).getFullYear()}`, `
    <button class="btn btn-soft" onclick="weekNav(-1)">‹</button><button class="btn btn-soft" onclick="weekNav(0)">Bugun</button><button class="btn btn-soft" onclick="weekNav(1)">›</button>
    <button class="btn btn-gold" onclick="scheduleLesson()">＋ Rejalashtirish</button><button class="btn btn-red" onclick="newLesson()">🎥 Yangi dars</button>`) + `
    <div class="grid grid-cols-1 md:grid-cols-7 gap-2">
      ${days.map((d, i) => { const isToday = d.toDateString() === new Date().toDateString(); const ms = (meets || []).filter(m => new Date(m.starts_at).toDateString() === d.toDateString()); return `
        <div class="rounded-3xl ${isToday ? 'bg-gradient-to-b from-violet-50 to-orange-50 border-2 border-violet-400 shadow-lg' : 'bg-white/80 border border-white'} p-2 min-h-[120px] md:min-h-[360px] backdrop-blur">
          <div class="flex items-baseline gap-1 mb-2 px-1"><span class="text-xs font-black text-slate-500">${names[i]}</span><span class="text-lg font-black">${d.getDate()}</span></div>
          <div class="space-y-1.5">${ms.map(m => `<button onclick="lessonCard(${m.id})" class="w-full text-left rounded-2xl px-2.5 py-2 text-xs shadow-sm transition hover:-translate-y-0.5 ${m.status === 'live' ? 'g-coral text-white' : m.status === 'ended' ? 'bg-slate-100 text-slate-500' : 'g-violet text-white'}">
            <div class="font-black">${hm(new Date(m.starts_at))}${m.status === 'live' ? ' ●' : ''}</div><div class="truncate">${esc(m.title)}</div><div class="opacity-70 truncate">${esc(m.group?.name || '')}${cnt[m.id] ? ` · 👤${cnt[m.id]}` : ''}</div></button>`).join('')}</div>
        </div>`; }).join('')}
    </div>`;
  S.cache.weekMeets = meets || [];
};
window.lessonCard = id => {
  const m = (S.cache.weekMeets || []).find(x => x.id === id);
  if (!m) return;
  modal(`<h2 class="font-serif text-2xl font-black mb-1">${esc(m.title)}</h2><p class="text-sm text-slate-500 mb-4">${esc(m.group?.name || 'Guruhsiz')} · ${fmt(m.starts_at)} · ${m.duration_min} daq.</p>${lessonRow(m)}${m.notes ? `<p class="text-sm mt-3">${esc(m.notes)}</p>` : ''}`);
};

window.attendance = async id => {
  const { data: m } = await sb.from('ka_meetings').select('*, group:ka_groups(name)').eq('id', id).single();
  const [{ data: rows }, { data: gm }, { data: fb }, { data: polls }, { data: qa }] = await Promise.all([
    sb.from('ka_attendance').select('*').eq('meeting_id', id).order('joined_at'),
    m.group_id ? sb.from('ka_group_members').select('member:ka_members(id,full_name,phone)').eq('group_id', id ? m.group_id : 0) : { data: [] },
    sb.from('ka_lesson_feedback').select('name,stars,comment').eq('meeting_id', id),
    sb.from('ka_lesson_polls').select('id,kind,question,correct,answers:ka_lesson_answers(option,points)').eq('meeting_id', id).order('id'),
    sb.from('ka_lesson_qa').select('author_name,text,voters,answered').eq('meeting_id', id).order('id')
  ]);
  const F = fb || [], avg = F.length ? (F.reduce((a, f) => a + f.stars, 0) / F.length).toFixed(1) : null;
  const lessonInfo = (F.length || (polls || []).length || (qa || []).length) ? `
    <div class="grid grid-cols-3 gap-2 mb-3 text-center"><div class="card py-2"><div class="text-xl font-black">${avg ? '⭐ ' + avg : '—'}</div><div class="text-[11px] text-slate-500">${F.length} ta baho</div></div>
      <div class="card py-2"><div class="text-xl font-black">${(polls || []).length}</div><div class="text-[11px] text-slate-500">test / so‘rovnoma</div></div><div class="card py-2"><div class="text-xl font-black">${(qa || []).length}</div><div class="text-[11px] text-slate-500">savol</div></div></div>
    ${(polls || []).map(p => { const A = p.answers || []; const ok = p.kind === 'quiz' && A.length ? Math.round(A.filter(x => x.option === p.correct).length / A.length * 100) : null; return `<div class="text-sm py-1 border-b border-slate-100">${{ quiz: '✅', poll: '📊', pulse: '👍' }[p.kind]} ${esc(p.question)} <span class="text-slate-400">· ${A.length} javob${ok !== null ? ` · <b class="${ok >= 60 ? 'text-emerald-600' : 'text-rose-600'}">${ok}% to‘g‘ri</b>` : ''}</span></div>`; }).join('')}
    ${(qa || []).length ? `<details class="mt-2"><summary class="text-sm font-bold cursor-pointer">❓ Savollar (${qa.length})</summary>${qa.map(q => `<div class="text-sm py-1">${q.answered ? '✅' : '▫️'} <b>${esc(q.author_name)}:</b> ${esc(q.text)} <span class="text-slate-400">▲${q.voters.length}</span></div>`).join('')}</details>` : ''}
    ${F.filter(f => f.comment).length ? `<details class="mt-2"><summary class="text-sm font-bold cursor-pointer">💬 Fikrlar</summary>${F.filter(f => f.comment).map(f => `<div class="text-sm py-1">${'⭐'.repeat(f.stars)} <b>${esc(f.name)}:</b> ${esc(f.comment)}</div>`).join('')}</details>` : ''}<div class="mb-4"></div>` : '';
  const came = new Set((rows || []).filter(r => r.member_id).map(r => r.member_id));
  const absent = (gm || []).map(x => x.member).filter(x => x && !came.has(x.id));
  const total = (gm || []).length;
  const mins = s => `${Math.floor(s / 60)} daq.`;
  S.cache.att = { m, rows: rows || [], absent };
  modal(`
    <h2 class="font-serif text-2xl font-black">📋 Davomat</h2>
    <p class="text-sm text-slate-500 mb-3">${esc(m.title)} · ${esc(m.group?.name || 'Guruhsiz')} · ${fmt(m.starts_at)}</p>
    ${lessonInfo}
    ${total ? `<div class="flex gap-2 mb-3 text-sm"><span class="badge bg-emerald-100 text-emerald-700">Keldi: ${came.size}/${total}</span><span class="badge bg-rose-100 text-rose-700">Kelmadi: ${absent.length}</span><span class="badge bg-gold-100 text-gold-700">${total ? Math.round(came.size / total * 100) : 0}%</span></div>` : ''}
    <table class="tbl"><thead><tr><th>Ism</th><th>Kirdi</th><th>Darsda</th><th>Kirishlar</th><th>Holat</th></tr></thead><tbody>
    ${(rows || []).map(r => `<tr><td class="font-bold">${r.staff_id ? '🎓 ' : ''}${esc(r.name)}</td><td class="text-xs">${hm(new Date(r.joined_at))}</td><td>${r.seconds ? mins(r.seconds) : '<span class="text-slate-400">—</span>'}</td><td>${r.joins}</td><td>${r.left_at ? '<span class="text-slate-400">chiqdi</span>' : '<span class="text-emerald-600 font-bold">● darsda</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="text-slate-400 text-center py-4">Hali hech kim kirmagan</td></tr>'}
    ${absent.map(a => `<tr class="bg-rose-50/50"><td class="font-bold text-rose-700">${esc(a.full_name)}</td><td colspan="3" class="text-xs text-slate-500">${esc(a.phone || '')}</td><td class="text-rose-600 font-bold">kelmadi</td></tr>`).join('')}
    </tbody></table>
    <div class="mt-3"><button class="btn btn-soft" onclick="exportAttendance()">📥 Excel</button></div>`);
};
window.exportAttendance = async () => {
  await loadXlsx();
  const { m, rows, absent } = S.cache.att;
  const data = [...rows.map(r => ({ Ism: r.name, Rol: r.staff_id ? 'Ustoz' : 'A’zo', Kirdi: fmt(r.joined_at), 'Darsda (daq.)': Math.round(r.seconds / 60), Kirishlar: r.joins, Holat: 'Keldi' })),
    ...absent.map(a => ({ Ism: a.full_name, Rol: 'A’zo', Kirdi: '', 'Darsda (daq.)': 0, Kirishlar: 0, Holat: 'Kelmadi' }))];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), 'Davomat');
  XLSX.writeFile(wb, `Davomat_${m.title.replace(/[^\wА-Яа-яЁё‘’ ]+/g, '').slice(0, 30)}_${fmtDay(m.starts_at)}.xlsx`);
};

// =========================================================
// 🎬 Video darslar (30 daqiqagacha) va kitob treylerlari
// =========================================================
const VIDEO_MAX_SEC = 30 * 60;
const VIDEO_MAX_MB = 50;
const fmtDur = s => (s ? `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}` : '');
function videoDuration(file) {
  return new Promise(res => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    const done = d => { URL.revokeObjectURL(v.src); res(d); };
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? Math.round(v.duration) : null);
    v.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    v.src = URL.createObjectURL(file);
  });
}
const ytId = u => { const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([\w-]{11})/.exec(u || ''); return m ? m[1] : null; };
async function playerHtml({ path, url, fileId }) {
  if (path) {
    const { data, error } = await sb.storage.from('ka-videos').createSignedUrl(path, 3600);
    if (!error && data?.signedUrl) return `<video controls autoplay playsinline src="${esc(data.signedUrl)}" class="w-full rounded-2xl bg-black max-h-[70vh]"></video>`;
  }
  const yt = ytId(url);
  if (yt) return `<div class="relative w-full" style="padding-top:56.25%"><iframe class="absolute inset-0 w-full h-full rounded-2xl" src="https://www.youtube-nocookie.com/embed/${yt}?autoplay=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`;
  if (url) return `<a class="btn btn-gold" href="${esc(url)}" target="_blank" rel="noopener">▶️ Havolada ochish</a>`;
  if (fileId) return '<div class="card bg-sky-50 text-sky-800 text-sm">✈️ Bu video Telegram’da saqlangan — a’zolar uni botdagi «🎬 Video darslar» bo‘limida ko‘radi.</div>';
  return '<div class="text-slate-400">Video biriktirilmagan</div>';
}
window.playVideo = async (title, src) => {
  modal(`<h2 class="font-serif text-2xl font-black mb-3 pr-8">${esc(title)}</h2><div id="vplayer" class="text-slate-400">⏳</div>`);
  $('vplayer').innerHTML = await playerHtml(src);
};

VIEWS.videos = async () => {
  const [{ data: vids }, { data: books }] = await Promise.all([
    sb.from('ka_videos').select('*, book:ka_books(title)').order('sort').order('id', { ascending: false }),
    sb.from('ka_books').select('id,title').order('title')
  ]);
  S.cache.videos = vids || [];
  S.cache.bookList = books || [];
  const src = v => [v.video_path ? '☁️ ilovada' : '', v.video_file_id ? '✈️ Telegram' : '', v.video_url ? (ytId(v.video_url) ? '▶️ YouTube' : '🔗 havola') : ''].filter(Boolean).join(' · ');
  $('view').innerHTML = page('🎬 Video darslar', `Har bir dars ${VIDEO_MAX_SEC / 60} daqiqagacha. A’zolar botdagi «🎬 Video darslar» bo‘limida ko‘radi.`, '<button class="btn btn-gold" onclick="editVideo()">＋ Video dars qo‘shish</button>') + `
    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
    ${S.cache.videos.map((v, i) => `
      <div class="card p-0 overflow-hidden ${v.active ? '' : 'opacity-60'}">
        <button onclick="playVideoId(${v.id})" class="w-full aspect-video ${['g-violet', 'g-coral', 'g-blue', 'g-mint', 'g-gold'][i % 5]} flex items-center justify-center relative">
          <span class="w-16 h-16 rounded-full bg-white/90 text-3xl flex items-center justify-center shadow-lg">▶️</span>
          ${v.duration_sec ? `<span class="absolute bottom-2 right-2 badge bg-black/60 text-white">${fmtDur(v.duration_sec)}</span>` : ''}
          ${v.premium ? '<span class="absolute top-2 left-2 badge bg-white text-amber-700">🔒 pullik</span>' : ''}
        </button>
        <div class="p-4">
          <div class="font-black leading-tight">${esc(v.title)}</div>
          <div class="text-xs text-slate-500 mt-0.5">${v.book ? `📖 ${esc(v.book.title)} · ` : ''}👁 ${v.views} · ${src(v) || '<span class="text-rose-600">fayl yo‘q</span>'}</div>
          <div class="flex gap-1 mt-3 flex-wrap">
            <button class="btn btn-soft btn-sm" onclick="editVideo(${v.id})">✏️</button>
            <button class="btn btn-soft btn-sm" onclick="announceVideo(${v.id})">📢 A’zolarga e’lon</button>
          </div>
        </div>
      </div>`).join('') || `<div class="card text-center py-10 sm:col-span-2 xl:col-span-3"><div class="text-5xl">🎬</div><div class="font-black mt-2">Hali video dars yo‘q</div><div class="text-sm text-slate-500 mt-1">«＋ Video dars qo‘shish» — fayl (${VIDEO_MAX_MB} MB gacha) yoki YouTube havolasi.<br>Kattaroq video: botda <b>/video</b> buyrug‘i bilan Telegram’ga yuklang (hajm cheklovi yo‘q).</div></div>`}
    </div>`;
};
window.playTrailer = id => { const b = S.cache.books.find(x => x.id === id); if (b) playVideo(`🎬 ${b.title} — treyler`, { path: b.trailer_path, url: b.trailer_url, fileId: b.trailer_file_id }); };
window.playVideoId = id => { const v = S.cache.videos.find(x => x.id === id); if (v) playVideo(v.title, { path: v.video_path, url: v.video_url, fileId: v.video_file_id }); };
window.announceVideo = async id => {
  if (!confirm('Barcha a’zolarga botda «Yangi video dars» xabari yuborilsinmi?')) return;
  const r = await fn('video_announce', { id });
  if (!r.ok) return toast(r.error, false);
  toast(`📢 ${r.sent} ta a’zoga yuborildi`);
};
window.editVideo = id => {
  const v = S.cache.videos.find(x => x.id === id) || { title: '', description: '', book_id: null, video_url: '', sort: 0, premium: false, active: true };
  modal(`
    <h2 class="font-serif text-2xl font-black mb-4">${id ? 'Video darsni tahrirlash' : 'Yangi video dars'}</h2>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label class="f sm:col-span-2">Nomi *<input id="v-title" class="inp" value="${esc(v.title)}" placeholder="«O‘tkan kunlar» — 1-dars"></label>
      <label class="f sm:col-span-2">Tavsif<textarea id="v-desc" rows="2" class="inp">${esc(v.description || '')}</textarea></label>
      <label class="f">Kitob (ixtiyoriy)<select id="v-book" class="inp"><option value="">—</option>${(S.cache.bookList || []).map(b => `<option value="${b.id}" ${b.id === v.book_id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select></label>
      <label class="f">Tartib (kichik — yuqorida)<input id="v-sort" type="number" class="inp" value="${v.sort || 0}"></label>
    </div>
    <div class="mt-3 p-3 rounded-xl bg-gold-50 space-y-2 text-sm">
      <div class="font-bold">🎞 Video fayl <span class="font-normal text-slate-500">— ${VIDEO_MAX_SEC / 60} daqiqagacha, ${VIDEO_MAX_MB} MB gacha (mp4)</span></div>
      ${v.video_path || v.video_file_id ? `<div class="text-xs text-emerald-700">Hozir: ${v.video_path ? '☁️ ilovada' : ''} ${v.video_file_id ? '✈️ Telegram' : ''} ${v.duration_sec ? `· ${fmtDur(v.duration_sec)}` : ''}</div>` : ''}
      <input type="file" id="v-file" accept="video/*" class="text-xs w-full" onchange="videoPicked()">
      <div id="v-info" class="text-xs"></div>
      <div class="font-bold pt-1">yoki 🔗 havola <span class="font-normal text-slate-500">(YouTube «ro‘yxatsiz» video va h.k.)</span></div>
      <input id="v-url" class="inp" value="${esc(v.video_url || '')}" placeholder="https://youtu.be/...">
      <p class="text-[11px] text-slate-500">${VIDEO_MAX_MB} MB dan katta video: botda <b>/video</b> buyrug‘ini yuboring va videoni o‘sha yerga tashlang — Telegram’da saqlanadi.</p>
    </div>
    <div class="flex gap-4 mt-3 text-sm">
      <label class="flex items-center gap-2"><input type="checkbox" id="v-premium" ${v.premium ? 'checked' : ''}> 🔒 Faqat pullik a’zolar</label>
      <label class="flex items-center gap-2"><input type="checkbox" id="v-active" ${v.active ? 'checked' : ''}> Botda ko‘rinadi</label>
    </div>
    <div class="flex gap-2 mt-4 items-center">
      <button class="btn btn-gold" id="v-save" onclick="saveVideo(${id || 'null'})">💾 Saqlash</button>
      ${id && is('admin') ? `<button class="btn btn-red" onclick="deleteVideo(${id})">🗑</button>` : ''}
      <span id="v-progress" class="text-xs text-slate-500"></span>
    </div>`);
};
window.videoPicked = async () => {
  const f = $('v-file').files[0];
  if (!f) return;
  $('v-info').textContent = '⏳ tekshirilmoqda…';
  const d = await videoDuration(f);
  const mb = f.size / 1048576;
  const bad = (d && d > VIDEO_MAX_SEC) || mb > VIDEO_MAX_MB;
  $('v-info').innerHTML = `<span class="${bad ? 'text-rose-600 font-bold' : 'text-emerald-700'}">${d ? `⏱ ${fmtDur(d)}` : ''} · ${mb.toFixed(1)} MB${d && d > VIDEO_MAX_SEC ? ' — 30 daqiqadan uzun!' : ''}${mb > VIDEO_MAX_MB ? ` — ${VIDEO_MAX_MB} MB dan katta: botga /video bilan yuklang` : ''}</span>`;
  if (!$('v-title').value.trim()) $('v-title').value = f.name.replace(/\.[^.]+$/, '');
};
window.saveVideo = async id => {
  const v = id ? S.cache.videos.find(x => x.id === id) : null;
  const title = $('v-title').value.trim();
  if (!title) return toast('Nomini kiriting', false);
  const url = $('v-url').value.trim();
  if (url && !/^https?:\/\//i.test(url)) return toast('Havola https:// bilan boshlansin', false);
  const row = {
    title, description: $('v-desc').value.trim() || null, book_id: Number($('v-book').value) || null, sort: Number($('v-sort').value) || 0,
    video_url: url || null, premium: $('v-premium').checked, active: $('v-active').checked
  };
  const f = $('v-file').files[0];
  $('v-save').disabled = true;
  try {
    if (f) {
      const d = await videoDuration(f);
      if (d && d > VIDEO_MAX_SEC) throw new Error(`Video ${fmtDur(d)} — 30 daqiqadan oshmasin`);
      if (f.size > VIDEO_MAX_MB * 1048576) throw new Error(`${VIDEO_MAX_MB} MB dan katta — botda /video bilan yuklang yoki YouTube havolasini qo‘ying`);
      $('v-progress').textContent = `⏳ ${f.name} yuklanmoqda… (oynani yopmang)`;
      row.video_path = await upload('ka-videos', f, 'lesson');
      row.video_file_id = null;
      row.duration_sec = d || null;
    }
    if (!f && !url && !v?.video_path && !v?.video_file_id) throw new Error('Video fayl yoki havola kerak');
  } catch (e) { $('v-save').disabled = false; $('v-progress').textContent = ''; return toast(e.message || String(e), false); }
  if (!id) row.created_by = S.me?.id || null;
  const { error } = id ? await sb.from('ka_videos').update(row).eq('id', id) : await sb.from('ka_videos').insert(row);
  if (chk(error, 'Video dars saqlandi 🎬')) { closeModal(); render(); } else $('v-save').disabled = false;
};
window.deleteVideo = async id => {
  if (!confirm('Video dars o‘chirilsinmi?')) return;
  const v = S.cache.videos.find(x => x.id === id);
  const { error } = await sb.from('ka_videos').delete().eq('id', id);
  if (chk(error, 'O‘chirildi')) { if (v?.video_path) await sb.storage.from('ka-videos').remove([v.video_path]); closeModal(); render(); }
};

VIEWS.recordings = async () => {
  const { data: recs } = await sb.from('ka_recordings').select('*, meeting:ka_meetings(title,starts_at)').order('id', { ascending: false }).limit(100);
  const now = Date.now();
  $('view').innerHTML = page('Yozuvlar', 'Darsda “⏺ Yozib olish” yoqilgan bo‘lsa, yozuv tayyor bo‘lgach shu yerga va Telegram’ga keladi. 8x8 havolasi 24 soat amal qiladi — kerakli yozuvni yuklab oling.') + `
    <div class="space-y-2">${(recs || []).map(r => { const alive = !r.expires_at || new Date(r.expires_at).getTime() > now; return `
      <div class="card flex items-center gap-3 py-3">
        <div class="text-2xl">🎬</div>
        <div class="flex-1 min-w-0"><div class="font-bold truncate">${esc(r.meeting?.title || r.room || 'Dars')}</div><div class="text-xs text-slate-500">${fmt(r.created_at)}${r.duration_sec ? ` · ${Math.round(r.duration_sec / 60)} daq.` : ''} · ${alive ? `⏳ ${fmt(r.expires_at)} gacha` : '⌛ muddati o‘tgan'}</div></div>
        ${alive ? `<a class="btn btn-gold btn-sm" href="${esc(r.url)}" target="_blank" rel="noopener">⬇️ Yuklab olish</a>` : ''}
        ${is('admin') ? `<button class="btn btn-soft btn-sm" onclick="delRecording(${r.id})">🗑</button>` : ''}
      </div>`; }).join('') || '<div class="card text-slate-400 text-center py-10">Hali yozuv yo‘q</div>'}</div>`;
};
window.delRecording = async id => { const { error } = await sb.from('ka_recordings').delete().eq('id', id); if (chk(error, 'O‘chirildi')) render(); };

// =========================================================
// 🏆 Tanlovlar (yakuniy yopiq test)
// =========================================================
// =========================================================
// 🏁 Sinov tanlovi — respublika «Yosh kitobxon» tanlovi tartibida
// =========================================================
const SIM_KIND = { test: '📝 Test', blitz: '⚡ Tezkor (tugmali)', audio: '🎙 Audio (hakamlar)', voiceqa: '⚡🎙 Tezkor savol-javob (ovozli)', bookdraw: '🎲 Tasodifiy asar + ovozli sharh' };
const simJury = k => k === 'audio' || k === 'bookdraw';
const simMax = r => (simJury(r.kind) ? Number(r.max_points || 0) : (r.questions || []).length * Number(r.points_per_q || 0));
const simPass = (p, final) => (!p ? '' : final ? `eng yaxshi ${p.value} kishi — g‘olib` : p.type === 'score' ? `${p.value}+ ball` : p.type === 'top' ? `eng yaxshi ${p.value} kishi` : `eng yaxshi ${p.value}%`);
let simSel = null;
const simDesc = r => r.kind === 'audio' ? `${r.audio_max_sec} s ovozli xabar · ${r.max_points} ballgacha`
  : r.kind === 'bookdraw' ? `🎲 ${(r.questions || []).length} ta asardan tasodifiy · ${Math.round(r.audio_max_sec / 6) / 10} daq. sharh · ${r.max_points} ballgacha${r.time_limit_min ? ` · ${r.time_limit_min} daq. muddat` : ''}`
  : r.kind === 'voiceqa' ? `${(r.questions || []).length} ovozli savol × ${r.points_per_q} = ${simMax(r)} ball · ${r.sec_per_q} s javob · 🎙 ${(r.questions || []).filter(q => q.voice).length}/${(r.questions || []).length} ovoz yozilgan`
  : `${(r.questions || []).length} savol × ${r.points_per_q} = ${simMax(r)} ball · ${r.kind === 'blitz' ? `${r.sec_per_q} s/savol` : `${r.time_limit_min} daq.`}`;
const simIco = k => ({ blitz: '⚡', audio: '🎙', voiceqa: '⚡🎙', bookdraw: '🎲' }[k] || '📝');
VIEWS.sim = async () => {
  const sub = 'Respublika «Yosh kitobxon» tanlovi tartibida mashq: ariza → mahalla → tuman → viloyat → respublika finali. Qatnashchilar botda topshiradi.';
  const { data: seasons } = await sb.from('ka_sim_seasons').select('*').order('id', { ascending: false });
  if (!seasons?.length) {
    $('view').innerHTML = page('🏁 Sinov tanlovi', sub) + `
      <div class="card text-center py-10">
        <div class="text-5xl mb-3">🏁</div>
        <h2 class="font-serif text-2xl font-black">Birinchi sinov tanlovini yarating</h2>
        <p class="text-slate-500 text-sm max-w-xl mx-auto mt-2">Andoza: 4 bosqich (mahalla → tuman → viloyat → final). Tuman bosqichida ovozli «Tezkor savol-javob» (30 soniyada ovozli javob) va «Badiiy asarlar bilimdoni» (tasodifiy asar, 2 daqiqalik ovozli sharh). Namuna savollar bilan — keyin tahrirlaysiz. Savollarni keyin tahrirlashingiz mumkin.</p>
        <div class="flex gap-2 justify-center mt-5 flex-wrap"><input id="sim-title" class="inp w-80" placeholder="Nomi (masalan: Yosh kitobxon — sinov 2026)"><button class="btn btn-gold" onclick="simCreate()">＋ Andoza bo‘yicha yaratish</button></div>
      </div>`;
    return;
  }
  const s = seasons.find(x => x.id === simSel) || seasons[0];
  simSel = s.id;
  const stages = s.stages || [];
  const [{ data: rounds }, { data: entries }] = await Promise.all([
    sb.from('ka_sim_rounds').select('*').eq('season_id', s.id).order('stage').order('ord'),
    sb.from('ka_sim_entries').select('*, member:ka_members(full_name,city,tg_username)').eq('season_id', s.id)
  ]);
  S.cache.simRounds = rounds || [];
  const rids = (rounds || []).map(r => r.id);
  const { data: results } = rids.length ? await sb.from('ka_sim_results').select('id,round_id,member_id,score,status,correct,total,late,file_id,duration,jury_comment,duration_sec,answers,qorder,drawn').in('round_id', rids) : { data: [] };
  const cur = s.current_stage;
  const lastN = Math.max(...stages.map(x => x.n));
  const viewStage = Math.max(1, Math.min(cur || 1, lastN));
  const stRounds = (rounds || []).filter(r => r.stage === viewStage);
  const stIds = stRounds.map(r => r.id);
  const inStage = (entries || []).filter(e => e.stage >= viewStage || (e.history || []).some(h => h.stage === viewStage));
  const table = inStage.map(e => {
    const mine = (results || []).filter(r => r.member_id === e.member_id && stIds.includes(r.round_id));
    return { e, mine, total: Math.round(mine.reduce((a, r) => a + Number(r.score || 0), 0) * 100) / 100, time: mine.reduce((a, r) => a + Number(r.duration_sec || 0), 0) };
  }).sort((a, b) => b.total - a.total || a.time - b.time);
  const pending = (results || []).filter(r => r.status === 'pending' && stIds.includes(r.round_id));
  const statusBadge = s.status === 'registration' ? ['📝 Ariza qabul qilinmoqda', 'bg-sky-100 text-sky-700'] : s.status === 'running' ? ['🟢 Davom etmoqda', 'bg-emerald-100 text-emerald-700'] : ['🏁 Yakunlangan', 'bg-slate-100'];
  const curStage = stages.find(x => x.n === cur);
  const counts = n => (entries || []).filter(e => e.stage >= n || (e.history || []).some(h => h.stage === n)).length;

  $('view').innerHTML = page('🏁 Sinov tanlovi', sub, `
    ${seasons.length > 1 ? `<select class="inp w-56" onchange="simPick(this.value)">${seasons.map(x => `<option value="${x.id}" ${x.id === s.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>` : ''}
    <button class="btn btn-soft" onclick="simNew()">＋ Yangi tanlov</button>`) + `
    <div class="rounded-3xl g-night text-white p-5 shadow-lg">
      <div class="flex items-start gap-3 flex-wrap">
        <div class="flex-1 min-w-0">
          <div class="text-xs font-bold opacity-70">${esc(s.age_group)}</div>
          <div class="font-serif text-2xl font-black">${esc(s.title)}</div>
          <span class="badge ${statusBadge[1]} mt-1">${statusBadge[0]}</span> <span class="text-sm opacity-80">· 👤 ${(entries || []).length} ishtirokchi</span>
        </div>
        <div class="flex gap-2 flex-wrap">
          <button class="btn btn-soft btn-sm" onclick="simAct('sim_announce', ${s.id}, 'Barcha a’zolarga e’lon yuborilsinmi?')">📢 E’lon yuborish</button>
          ${s.status === 'registration' ? `<button class="btn btn-gold btn-sm" onclick="simAct('sim_start', ${s.id}, 'Ariza qabul qilish yopilib, Mahalla bosqichi boshlansinmi?')">🚩 Tanlovni boshlash</button>` : ''}
          ${s.status === 'running' ? `<button class="btn btn-gold btn-sm" onclick="simFinalize(${s.id})">🏁 «${esc(curStage?.name || '')}»ni yakunlash</button>` : ''}
        </div>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mt-4">
        <div class="rounded-2xl p-3 ${cur === 0 ? 'bg-white text-slate-900' : 'bg-white/10'}"><div class="text-xl">📝</div><div class="font-black text-sm">Ariza</div><div class="text-[11px] opacity-70">${(entries || []).length} ta</div></div>
        ${stages.map(st => {
          const on = st.n === cur && s.status === 'running', done = s.status === 'finished' || st.n < cur;
          return `<div class="rounded-2xl p-3 ${on ? 'bg-white text-slate-900 ring-4 ring-amber-300' : done ? 'bg-emerald-400/25' : 'bg-white/10'}">
            <div class="text-xl">${st.emoji}${done ? ' ✅' : ''}</div><div class="font-black text-sm leading-tight">${esc(st.name)}</div>
            <div class="text-[11px] opacity-70 mt-0.5">👤 ${counts(st.n)} · ${simPass(st.pass, st.n === lastN)}</div></div>`;
        }).join('')}
      </div>
    </div>

    <div class="grid grid-cols-1 xl:grid-cols-5 gap-4 mt-4">
      <div class="xl:col-span-3 space-y-3">
        <h3 class="font-black text-lg">${stages.find(x => x.n === viewStage)?.emoji || ''} ${esc(stages.find(x => x.n === viewStage)?.name || '')} — shartlar</h3>
        <div class="text-xs text-slate-500 -mt-2">Rasmiy tanlovda: ${esc(stages.find(x => x.n === viewStage)?.real || '')}</div>
        ${stRounds.map(r => {
          const rs = (results || []).filter(x => x.round_id === r.id);
          const done = rs.filter(x => x.status !== 'in_progress').length;
          const st = r.status === 'open' ? [`🟢 Ochiq · ${fmt(r.closes_at)} gacha`, 'bg-emerald-100 text-emerald-700'] : r.status === 'closed' ? ['⌛ Yopilgan', 'bg-slate-100'] : ['🔒 Ochilmagan', 'bg-amber-100 text-amber-800'];
          const canOpen = s.status === 'running' && r.stage === cur && r.status !== 'open';
          return `<div class="card">
            <div class="flex items-start gap-3 flex-wrap">
              <div class="flex-1 min-w-0"><div class="text-xs font-bold text-slate-500">${SIM_KIND[r.kind]}</div><div class="font-black">${esc(r.name)}</div>
                <div class="text-sm text-slate-500">${simDesc(r)} · ✅ ${done} topshirgan</div>
                <span class="badge ${st[1]} mt-1">${st[0]}</span></div>
              <div class="flex gap-2 flex-wrap">
                <button class="btn btn-soft btn-sm" onclick="simEdit(${r.id})">✏️</button>
                ${canOpen ? `<button class="btn btn-gold btn-sm" onclick="simOpen(${r.id})">${r.status === 'closed' ? '↻ Qayta ochish' : '🟢 Ochish'}</button>` : ''}
                ${r.status === 'open' ? `<button class="btn btn-soft btn-sm" onclick="simAct('sim_close', ${r.id}, 'Shart yopilsinmi? Tugallanmagan urinishlar hisoblanadi.')">⏹ Yopish</button>` : ''}
              </div>
            </div></div>`;
        }).join('')}
        ${pending.length ? `<div class="card border-2 border-amber-300"><h3 class="font-black mb-2">🎙 Hakamlar bahosi kutilmoqda (${pending.length})</h3>
          <div class="space-y-3">${pending.map(p => {
            const r = stRounds.find(x => x.id === p.round_id), e = (entries || []).find(x => x.member_id === p.member_id);
            if (r?.kind === 'voiceqa') {
              const qs = r.questions || [];
              return `<div class="rounded-2xl bg-slate-50 p-3"><div class="text-sm"><b>${esc(e?.member?.full_name || '')}</b> · ${esc(r.name)} — har javobni tinglab ✅ yoki ❌ belgilang</div>
                <div class="space-y-1.5 mt-2" id="qa-${p.id}">${(p.qorder || []).map((qi, i) => { const a = (p.answers || [])[i] || {}; const q = qs[qi] || {}; return `
                  <div class="flex items-center gap-2 flex-wrap text-xs bg-white rounded-xl p-2">
                    <span class="font-black w-6">${i + 1}.</span>
                    <span class="flex-1 min-w-48">${esc(q.q || '')}<br><span class="text-emerald-700">✔️ ${esc(q.ans || '')}</span></span>
                    ${a.f ? `<span>${a.late ? `<span class="badge bg-rose-100 text-rose-700">⏱ ${a.t} s</span>` : `<span class="badge bg-slate-100">${a.t ?? ''} s</span>`}</span>
                      <button class="btn btn-soft btn-sm" id="qp-${p.id}-${i}" onclick="simPlayQA(${p.id}, ${i}, '${esc(a.f)}')">▶️</button><span id="qa-au-${p.id}-${i}"></span>
                      <span class="flex gap-1" data-mark="${a.late ? 0 : ''}"><button class="btn btn-sm ${a.late ? 'btn-soft' : 'btn-soft'}" onclick="simMark(${p.id}, ${i}, 1, this)">✅</button><button class="btn btn-sm btn-soft" onclick="simMark(${p.id}, ${i}, 0, this)" ${a.late ? 'style="outline:3px solid #f43f5e"' : ''}>❌</button></span>`
                      : `<span class="badge bg-slate-200">${a.skip ? '⏭ bilmayman' : '— javob yo‘q'}</span>`}
                  </div>`; }).join('')}</div>
                <div class="flex gap-2 mt-2 flex-wrap"><input id="scm-${p.id}" class="inp flex-1 min-w-40" placeholder="Izoh (ixtiyoriy)"><button class="btn btn-gold btn-sm" onclick="simGradeQA(${p.id}, ${(p.qorder || []).length})">✅ Baholash</button></div></div>`;
            }
            return `<div class="rounded-2xl bg-slate-50 p-3"><div class="text-sm"><b>${esc(e?.member?.full_name || '')}</b> · ${esc(r?.name || '')} · ${p.duration} s${p.drawn ? `<br>🎲 Tushgan asar: <b>${esc(p.drawn)}</b>` : ''}${p.late ? ` <span class="badge bg-rose-100 text-rose-700">⏱ ${Math.ceil(p.late / 60)} daq. kech</span>` : ''}</div>
              <div class="flex gap-2 items-center flex-wrap mt-2"><button class="btn btn-soft btn-sm" id="spl-${p.id}" onclick="simPlay(${p.id}, '${esc(p.file_id)}')">▶️ Tinglash</button><span id="sau-${p.id}"></span>
              <input id="ssc-${p.id}" type="number" min="0" max="${r?.max_points}" step="0.5" class="inp w-24" placeholder="0–${r?.max_points}">
              <input id="scm-${p.id}" class="inp flex-1 min-w-40" placeholder="Izoh (ixtiyoriy)">
              <button class="btn btn-gold btn-sm" onclick="simGrade(${p.id})">✅ Baholash</button></div></div>`;
          }).join('')}</div></div>` : ''}
      </div>
      <div class="xl:col-span-2 card overflow-x-auto">
        <h3 class="font-black mb-2">📊 Bosqich reytingi</h3>
        <table class="tbl"><thead><tr><th>#</th><th>Ishtirokchi</th>${stRounds.map(r => `<th title="${esc(r.name)}">${simIco(r.kind)}</th>`).join('')}<th>Jami</th></tr></thead><tbody>
        ${table.map((t, i) => {
          const h = (t.e.history || []).find(x => x.stage === viewStage);
          const mark = t.e.status === 'winner' ? '🏆' : h ? (h.passed ? '✅' : '❌') : '';
          return `<tr><td class="font-black">${['🥇', '🥈', '🥉'][i] || i + 1}</td><td class="font-semibold">${esc(t.e.member?.full_name || '')} ${mark}<div class="text-[11px] text-slate-400">${esc(t.e.member?.city || '')}</div></td>
          ${stRounds.map(r => { const x = t.mine.find(m => m.round_id === r.id); return `<td class="text-xs">${!x ? '—' : x.status === 'pending' ? '⏳' : x.status === 'in_progress' ? '▶️' : x.score}</td>`; }).join('')}
          <td class="font-black">${t.total}</td></tr>`;
        }).join('') || `<tr><td colspan="${stRounds.length + 3}" class="text-center text-slate-400 py-6">Hali ishtirokchi yo‘q. «📢 E’lon yuborish» bilan a’zolarni taklif qiling.</td></tr>`}
        </tbody></table>
      </div>
    </div>

    <details class="card mt-4"><summary class="font-black cursor-pointer">📚 Barcha bosqichlar va shartlar (oldindan tayyorlash)</summary>
      <div class="space-y-2 mt-3">${stages.map(st => `<div><div class="font-bold text-sm mt-2">${st.emoji} ${esc(st.name)} <span class="text-xs text-slate-400 font-normal">— ${esc(st.real)}</span></div>
        ${(rounds || []).filter(r => r.stage === st.n).map(r => `<div class="flex items-center gap-2 text-sm pl-6"><span class="flex-1">${SIM_KIND[r.kind]} · <b>${esc(r.name)}</b> · ${simMax(r)} ball</span><button class="btn btn-soft btn-sm" onclick="simEdit(${r.id})">✏️</button></div>`).join('')}</div>`).join('')}</div>
    </details>`;
};
window.simPick = id => { simSel = Number(id); render(); };
window.simNew = () => modal(`<h2 class="font-serif text-2xl font-black mb-3">Yangi sinov tanlovi</h2>
  <p class="text-sm text-slate-500 mb-3">Rasmiy «Yosh kitobxon» tuzilishi bo‘yicha 5 bosqich va namuna savollar bilan yaratiladi.</p>
  <input id="sim-title" class="inp w-full" placeholder="Yosh kitobxon — sinov tanlovi ${new Date().getFullYear()}">
  <button class="btn btn-gold mt-4" onclick="simCreate()">＋ Yaratish</button>`);
window.simCreate = async () => {
  const r = await fn('sim_create', { title: $('sim-title')?.value || '' });
  if (!r.ok) return toast(r.error, false);
  simSel = r.id; closeModal(); toast('Sinov tanlovi yaratildi 🏁'); render();
};
window.simAct = async (action, id, q) => {
  if (q && !confirm(q)) return;
  const r = await fn(action, { id });
  if (!r.ok) return toast(r.error, false);
  toast(r.sent !== undefined ? `Bajarildi · ${r.sent} ta xabar yuborildi` : 'Bajarildi'); render();
};
window.simOpen = id => modal(`<h2 class="font-serif text-2xl font-black mb-3">Shartni ochish</h2>
  <p class="text-sm text-slate-500">Shu bosqichdagi barcha ishtirokchilarga botda «▶️ Boshlash» tugmasi bilan xabar boradi.</p>
  <label class="f mt-3">Necha soat ochiq tursin?<select id="sim-h" class="inp">${[[1, '1 soat'], [3, '3 soat'], [24, '1 kun'], [48, '2 kun'], [72, '3 kun'], [168, '1 hafta']].map(([v, l]) => `<option value="${v}" ${v === 24 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <button class="btn btn-gold mt-4" onclick="simOpenGo(${id})">🟢 Ochish va xabar yuborish</button>`);
window.simOpenGo = async id => {
  const r = await fn('sim_open', { id, hours: Number($('sim-h').value) });
  if (!r.ok) return toast(r.error, false);
  closeModal(); toast(`Ochildi · ${r.sent} ta ishtirokchiga xabar`); render();
};
window.simFinalize = async id => {
  if (!confirm('Bosqich yakunlanadi: ochiq shartlar yopiladi, ballar hisoblanadi, o‘tganlar keyingi bosqichga chiqadi va hammaga natija yuboriladi. Davom etasizmi?')) return;
  let r = await fn('sim_finalize', { id });
  if (!r.ok && r.pending) {
    if (!confirm(`${r.error}. Baholanmaganlar 0 ball bilan hisoblansinmi?`)) return;
    r = await fn('sim_finalize', { id, force: true });
  }
  if (!r.ok) return toast(r.error, false);
  toast(r.finished ? `🏆 Final yakunlandi! G‘oliblar va sertifikatlar yuborildi` : `✅ ${r.stage}: ${r.passed}/${r.participants} keyingi bosqichga o‘tdi`); render();
};
window.simPlay = async (id, fileId) => {
  $(`spl-${id}`).textContent = '⏳';
  try { const url = await mediaUrl(fileId); $(`sau-${id}`).innerHTML = `<audio controls autoplay src="${url}" class="w-64 max-w-full"></audio>`; $(`spl-${id}`).remove(); }
  catch (e) { $(`spl-${id}`).textContent = '⚠️ Qayta'; toast(e.message, false); }
};
const qaMarks = {};
window.simMark = (id, i, v, btn) => {
  (qaMarks[id] = qaMarks[id] || {})[i] = !!v;
  btn.parentElement.querySelectorAll('button').forEach(b => b.style.outline = '');
  btn.style.outline = `3px solid ${v ? '#10b981' : '#f43f5e'}`;
};
window.simPlayQA = async (id, i, fileId) => {
  const b = $(`qp-${id}-${i}`); b.textContent = '⏳';
  try { const url = await mediaUrl(fileId); $(`qa-au-${id}-${i}`).innerHTML = `<audio controls autoplay src="${url}" class="h-8 w-48"></audio>`; b.remove(); }
  catch (e) { b.textContent = '⚠️'; toast(e.message, false); }
};
window.simGradeQA = async (id, n) => {
  const m = qaMarks[id] || {};
  const answered = [...document.querySelectorAll(`#qa-${id} [data-mark]`)].length;
  const marked = Object.keys(m).length;
  if (marked < answered && !confirm(`${answered - marked} ta javob belgilanmagan — ular ❌ hisoblanadi. Davom etasizmi?`)) return;
  const marks = Array.from({ length: n }, (_, i) => !!m[i]);
  const r = await fn('sim_grade_qa', { id, marks, comment: $(`scm-${id}`).value });
  if (!r.ok) return toast(r.error, false);
  delete qaMarks[id];
  toast(`Baholandi: ${r.correct} ta to‘g‘ri · ${r.score} ball`); render();
};
window.simGrade = async id => {
  const v = $(`ssc-${id}`).value;
  if (v === '') return toast('Ballni kiriting', false);
  const r = await fn('sim_grade', { id, score: Number(v), comment: $(`scm-${id}`).value });
  if (!r.ok) return toast(r.error, false);
  toast(`Baholandi: ${r.score}`); render();
};
window.simEdit = id => {
  const r = S.cache.simRounds.find(x => x.id === id);
  if (!r) return;
  modal(`<h2 class="font-serif text-2xl font-black mb-1">${esc(r.name)}</h2><div class="text-xs text-slate-500 mb-3">${SIM_KIND[r.kind]}</div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label class="f sm:col-span-2">Nomi<input id="se-name" class="inp" value="${esc(r.name)}"></label>
      <label class="f sm:col-span-2">Ishtirokchiga ko‘rsatma<textarea id="se-intro" rows="2" class="inp">${esc(r.intro || '')}</textarea></label>
      ${r.kind === 'audio' ? `
        <label class="f">Ovozli xabar (soniya)<input id="se-asec" type="number" class="inp" value="${r.audio_max_sec}"></label>
        <label class="f">Eng yuqori ball<input id="se-max" type="number" class="inp" value="${r.max_points}"></label>` : r.kind === 'bookdraw' ? `
        <label class="f">Sharh davomiyligi (soniya)<input id="se-asec" type="number" class="inp" value="${r.audio_max_sec}"></label>
        <label class="f">Eng yuqori ball<input id="se-max" type="number" class="inp" value="${r.max_points}"></label>
        <label class="f">Javob muddati (daqiqa, asar tushgandan keyin)<input id="se-min" type="number" class="inp" value="${r.time_limit_min || ''}"></label>
        <label class="f sm:col-span-2">Asarlar ro‘yxati <span class="font-normal text-slate-400">— har qatorda bitta: <i>Nomi — Muallif</i>. Har ishtirokchiga shulardan biri tasodifiy tushadi.</span>
          <textarea id="se-works" rows="12" class="inp text-xs">${esc((r.questions || []).map(w => w.title || w).join('\n'))}</textarea></label>` : r.kind === 'voiceqa' ? `
        <label class="f">Har to‘g‘ri javobga ball<input id="se-ppq" type="number" step="0.5" class="inp" value="${r.points_per_q}"></label>
        <label class="f">Javob vaqti (soniya)<input id="se-sec" type="number" class="inp" value="${r.sec_per_q}"></label>
        <label class="f sm:col-span-2">Savollar va to‘g‘ri javoblar <span class="font-normal text-slate-400">— savol, keyingi qatorda <b>=</b> bilan javob (hakam uchun)</span>
          <textarea id="se-vq" rows="14" class="inp font-mono text-xs" placeholder="1. «O‘tkan kunlar» muallifi kim?&#10;= Abdulla Qodiriy">${esc((r.questions || []).map((q, i) => `${i + 1}. ${q.q}\n= ${q.ans || ''}`).join('\n\n'))}</textarea></label>
        <div class="sm:col-span-2 text-xs rounded-xl bg-sky-50 text-sky-800 p-3">🎙 Ovozli savollar: <b>${(r.questions || []).filter(q => q.voice).length}/${(r.questions || []).length}</b> yozilgan. Yozish: botda <b>🛠 Admin panel → «🎙 Sinov tanlovi: ovozli savollarni yozish»</b> — bot savollarni ko‘rsatadi, siz ovozli o‘qib yuborasiz. Ovozi yo‘q savol matn ko‘rinishida boradi. Savol matnini o‘zgartirsangiz, o‘sha savolning ovozi o‘chadi.</div>` : `
        <label class="f">Har savolga ball<input id="se-ppq" type="number" step="0.5" class="inp" value="${r.points_per_q}"></label>
        ${r.kind === 'blitz' ? `<label class="f">Har savolga soniya<input id="se-sec" type="number" class="inp" value="${r.sec_per_q}"></label>` : `<label class="f">Umumiy vaqt (daqiqa)<input id="se-min" type="number" class="inp" value="${r.time_limit_min}"></label>`}
        <label class="f sm:col-span-2">Savollar <span class="font-normal text-slate-400">— to‘g‘ri javob oldiga <b>*</b> qo‘ying. Rasmiy tanlov kitoblari bo‘yicha savollarni shu yerga yozing.</span>
          <textarea id="t-qs" rows="14" class="inp font-mono text-xs">${esc(questionsToText(r.questions))}</textarea></label>`}
    </div>
    <div id="t-check" class="text-xs mt-2"></div>
    <div class="flex gap-2 mt-4"><button class="btn btn-gold" onclick="simSave(${r.id})">💾 Saqlash</button>${['test', 'blitz'].includes(r.kind) ? '<button class="btn btn-soft" onclick="checkQs()">🔎 Tekshirish</button>' : ''}</div>
    ${r.status !== 'draft' ? '<div class="text-xs text-amber-700 mt-2">⚠️ Shart allaqachon ochilgan — savollarni o‘zgartirish boshlagan ishtirokchilarga ta’sir qiladi.</div>' : ''}`);
};
window.simSave = async id => {
  const r = S.cache.simRounds.find(x => x.id === id);
  const row = { name: $('se-name').value.trim() || r.name, intro: $('se-intro').value.trim() || null };
  if (r.kind === 'audio') Object.assign(row, { audio_max_sec: Number($('se-asec').value) || 120, max_points: Number($('se-max').value) || 10 });
  else if (r.kind === 'bookdraw') {
    const works = $('se-works').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(title => ({ title }));
    if (!works.length) return toast('Kamida bitta asar kiriting', false);
    Object.assign(row, { questions: works, audio_max_sec: Number($('se-asec').value) || 120, max_points: Number($('se-max').value) || 10, time_limit_min: Number($('se-min').value) || null });
  } else if (r.kind === 'voiceqa') {
    const qs = []; let cur = null;
    $('se-vq').value.split(/\r?\n/).forEach(line => {
      const l = line.trim(); if (!l) return;
      if (l.startsWith('=')) { if (cur) cur.ans = l.slice(1).trim(); return; }
      cur = { q: l.replace(/^\d+\s*[).:-]\s*/, ''), ans: '' }; qs.push(cur);
    });
    const bad = qs.findIndex(q => !q.ans);
    if (!qs.length || bad >= 0) return toast(bad >= 0 ? `${bad + 1}-savolga «= javob» qatorini yozing` : 'Savollar kiriting', false);
    // Matni o'zgarmagan savollarning ovozi saqlanadi
    const old = r.questions || [];
    qs.forEach(q => { const o = old.find(x => x.q === q.q); if (o?.voice) q.voice = o.voice; });
    Object.assign(row, { questions: qs, points_per_q: Number($('se-ppq').value) || 1, sec_per_q: Number($('se-sec').value) || 30 });
  } else {
    const qs = checkQs();
    if (!qs) return toast('Savollarni tekshiring', false);
    Object.assign(row, { questions: qs, points_per_q: Number($('se-ppq').value) || 1 });
    if (r.kind === 'blitz') row.sec_per_q = Number($('se-sec').value) || 15; else row.time_limit_min = Number($('se-min').value) || 30;
  }
  const { error } = await sb.from('ka_sim_rounds').update(row).eq('id', id);
  if (chk(error, 'Saqlandi')) { closeModal(); render(); }
};

VIEWS.contests = async () => {
  const [{ data: tests }, { data: atts }] = await Promise.all([
    sb.from('ka_tests').select('*').eq('kind', 'contest').order('opens_at', { ascending: false }),
    sb.from('ka_attempts').select('test_id,status')
  ]);
  S.cache.contests = tests || [];
  const n = {};
  (atts || []).forEach(a => { if (a.status === 'done') n[a.test_id] = (n[a.test_id] || 0) + 1; });
  const now = Date.now();
  $('view').innerHTML = page('Tanlovlar', 'Yakuniy yopiq test: belgilangan vaqtda ochiladi, bitta urinish, natija va g‘oliblar e’lon qilinganda hammaga sertifikat boradi.', '<button class="btn btn-gold" onclick="editTest(null, null, \'contest\')">＋ Tanlov e’lon qilish</button>') + `
    <div class="space-y-3">
    ${S.cache.contests.map(t => {
      const o = new Date(t.opens_at).getTime(), c = new Date(t.closes_at).getTime();
      const st = t.results_published ? ['🏁 Natijalar e’lon qilingan', 'bg-slate-100'] : now < o ? ['⏳ Kutilmoqda', 'bg-sky-100 text-sky-700'] : now <= c ? ['🟢 Davom etmoqda', 'bg-emerald-100 text-emerald-700'] : ['⌛ Yakunlangan — natijani e’lon qiling', 'bg-amber-100 text-amber-800'];
      return `<div class="card">
        <div class="flex items-start gap-3 flex-wrap">
          <div class="flex-1"><div class="font-black text-lg">${esc(t.title)}</div>
            <div class="text-sm text-slate-500">${fmt(t.opens_at)} → ${fmt(t.closes_at)} · ${(t.questions || []).length} savol${t.time_limit_min ? ` · ⏱ ${t.time_limit_min} daq.` : ''} · 👤 ${n[t.id] || 0} qatnashchi</div>
            <span class="badge ${st[1]} mt-1">${st[0]}</span>
          </div>
          <div class="flex gap-2 flex-wrap">
            <button class="btn btn-soft btn-sm" onclick="contestResults(${t.id})">📋 Natijalar</button>
            <button class="btn btn-soft btn-sm" onclick="editTest(${t.id})">✏️</button>
            ${!t.results_published && now > c ? `<button class="btn btn-gold btn-sm" onclick="publishContest(${t.id})">🏁 E’lon qilish va sertifikat yuborish</button>` : ''}
            ${t.results_published ? `<button class="btn btn-soft btn-sm" onclick="publishContest(${t.id}, true)">↻ Qayta e’lon</button>` : ''}
          </div>
        </div>
        <div id="cr-${t.id}"></div>
      </div>`; }).join('') || '<div class="card text-slate-400 text-center py-10">Hali tanlov yo‘q</div>'}
    </div>`;
};
window.contestResults = async id => {
  const box = $(`cr-${id}`);
  if (box.innerHTML) { box.innerHTML = ''; return; }
  const { data } = await sb.from('ka_attempts').select('id,correct,total,pct,duration_sec,status,suspicious,flags,member:ka_members(full_name,city)').eq('test_id', id).order('correct', { ascending: false }).order('duration_sec');
  box.innerHTML = `<table class="tbl mt-3"><thead><tr><th>#</th><th>A’zo</th><th>To‘g‘ri</th><th>%</th><th>Vaqt</th></tr></thead><tbody>
    ${(data || []).filter(a => a.status === 'done').map((a, i) => `<tr><td class="font-black">${['🥇', '🥈', '🥉'][i] || i + 1}</td><td>${esc(a.member?.full_name)} <span class="text-xs text-slate-400">${esc(a.member?.city || '')}</span> ${guardBadge(a)}</td><td>${a.correct}/${a.total}</td><td>${a.pct}%</td><td>${a.duration_sec ? `${Math.floor(a.duration_sec / 60)}:${String(a.duration_sec % 60).padStart(2, '0')}` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="text-slate-400">Hali qatnashchi yo‘q</td></tr>'}
  </tbody></table>`;
};
window.publishContest = async (id, again) => {
  if (!confirm(again ? 'Natijalar qayta hisoblanib, sertifikatlar qayta yuboriladi. Davom etasizmi?' : 'Natijalar e’lon qilinadi va barcha qatnashchilarga sertifikat yuboriladi. Davom etasizmi?')) return;
  toast('E’lon qilinmoqda… (qatnashchilar ko‘p bo‘lsa biroz vaqt oladi)');
  const r = await fn('contest_publish', { id });
  r.ok ? toast(`${r.participants} qatnashchi, ${r.sent} ta sertifikat yuborildi`) : toast(r.error, false);
  render();
};

// =========================================================
// 💳 Kassa
// =========================================================
VIEWS.kassa = async () => {
  if (F.kt === 'promo') return kassaPromos();
  if (F.kt === 'growth') return kassaGrowth();
  let q = sb.from('ka_payments').select('*, member:ka_members(full_name,phone,paid_until)').order('id', { ascending: false }).limit(300);
  if (F.pay !== 'all') q = q.eq('status', F.pay);
  const { data: rows } = await q;
  const ms = S.settings.membership || {};
  const { data: monthRows } = await sb.from('ka_payments').select('amount').eq('status', 'Tasdiqlandi').gte('created_at', new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString());
  const month = (monthRows || []).reduce((s, r) => s + Number(r.amount), 0);
  $('view').innerHTML = page('Kassa', `Pullik a’zolik: ${ms.enabled ? `<b class="text-emerald-700">yoqilgan</b> · ${money(ms.price)} / ${ms.days} kun` : '<b>o‘chirilgan</b> (Sozlamalar → A’zolik)'} · Shu oy: <b>${money(month)}</b>`, `
    <select class="inp w-44" onchange="setFilter('pay', this.value)">${[['Kutilmoqda', '⏳ Kutilmoqda'], ['Tasdiqlandi', '✅ Tasdiqlangan'], ['Rad etildi', '❌ Rad etilgan'], ['all', 'Hammasi']].map(([v, l]) => `<option value="${v}" ${v === F.pay ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <button class="btn btn-soft" onclick="exportPayments()">📥 Excel</button>`) + `
    ${kassaTabs()}
    <div class="card mb-4 text-sm">➕ Naqd to‘lovni kiritish: <b>A’zolar</b> bo‘limida a’zoni oching → “＋ To‘lov”.</div>
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th>№</th><th>A’zo</th><th>Summa</th><th>Kun</th><th>Usul</th><th>Chek</th><th>Holat</th><th>Sana</th><th></th></tr></thead><tbody>
    ${(rows || []).map(p => `<tr>
      <td class="font-mono text-slate-400">#${p.id}</td>
      <td class="font-bold">${esc(p.member?.full_name)}<div class="text-[11px] font-normal text-slate-500">${esc(p.member?.phone || '')}</div></td>
      <td class="font-black">${money(p.amount)}</td><td>${p.days}</td><td>${p.method === 'onlayn' ? '💳 Click/Payme' : p.method === 'bonus' ? '🎁 bonus' : esc(p.method)}${p.promo_code ? `<div class="text-[11px] text-violet-600">🎟 ${esc(p.promo_code)}</div>` : ''}</td>
      <td>${p.receipt_file_id ? `<button class="btn btn-soft btn-sm" onclick="showReceipt('${esc(p.receipt_file_id)}')">🧾 Ko‘rish</button>` : '—'}${p.note ? `<div class="text-[11px] text-slate-500 mt-1">${esc(p.note)}</div>` : ''}</td>
      <td><span class="badge ${p.status === 'Tasdiqlandi' ? 'bg-emerald-100 text-emerald-700' : p.status === 'Rad etildi' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}">${esc(p.status)}</span></td>
      <td class="text-xs text-slate-500">${fmt(p.created_at)}</td>
      <td class="whitespace-nowrap">${p.status === 'Kutilmoqda' ? `<button class="btn btn-green btn-sm" onclick="decidePay(${p.id}, 'Tasdiqlandi')">✅</button> <button class="btn btn-red btn-sm" onclick="decidePay(${p.id}, 'Rad etildi')">✕</button>` : ''}</td>
    </tr>`).join('') || '<tr><td colspan="9" class="text-center text-slate-400 py-8">Yozuv yo‘q</td></tr>'}
    </tbody></table></div>`;
  S.cache.payments = rows || [];
};
const kassaTabs = () => `<div class="flex gap-2 mb-3 flex-wrap">${[['', '💳 To‘lovlar'], ['promo', '🎟 Promokodlar'], ['growth', '📈 Referal va manbalar']].map(([k, l]) => `<button class="btn ${(F.kt || '') === k ? 'btn-gold' : 'btn-soft'} btn-sm" onclick="F.kt='${k}';render()">${l}</button>`).join('')}</div>`;
async function kassaPromos() {
  const { data: rows } = await sb.from('ka_promos').select('*').order('id', { ascending: false });
  $('view').innerHTML = page('Promokodlar', 'Chegirma yoki bonus kunlar beruvchi kodlar — Mini App va botda ishlaydi', `<button class="btn btn-gold" onclick="editPromo()">＋ Promokod</button>`) + kassaTabs() + `
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th>Kod</th><th>Chegirma</th><th>Bonus</th><th>Ishlatilgan</th><th>Muddat</th><th>Holat</th><th>Izoh</th><th></th></tr></thead><tbody>
    ${(rows || []).map(p => `<tr><td class="font-mono font-black">${esc(p.code)}</td><td>${p.percent}%</td><td>${p.days_bonus ? `+${p.days_bonus} kun` : '—'}</td>
      <td>${p.used}${p.max_uses != null ? ` / ${p.max_uses}` : ''}</td><td class="text-xs">${p.until ? esc(p.until) : 'muddatsiz'}</td>
      <td>${p.active ? '<span class="badge bg-emerald-100 text-emerald-700">faol</span>' : '<span class="badge bg-slate-100 text-slate-500">o‘chiq</span>'}</td>
      <td class="text-xs text-slate-500">${esc(p.note || '')}</td>
      <td class="whitespace-nowrap"><button class="btn btn-soft btn-sm" onclick="copyPromo('${esc(p.code)}')">📋</button> <button class="btn btn-soft btn-sm" onclick="editPromo(${p.id})">✏️</button> <button class="btn btn-red btn-sm" onclick="delPromo(${p.id})">✕</button></td></tr>`).join('') || '<tr><td colspan="8" class="text-center text-slate-400 py-8">Hali promokod yo‘q</td></tr>'}
    </tbody></table></div>`;
  S.cache.promos = rows || [];
}
window.copyPromo = async c => { try { await navigator.clipboard.writeText(c); toast('Nusxa olindi'); } catch (e) { prompt('Kod:', c); } };
window.editPromo = id => {
  const p = (S.cache.promos || []).find(x => x.id === id) || { code: '', percent: 10, days_bonus: 0, max_uses: null, until: '', active: true, note: '' };
  modal(`<h3 class="font-black mb-3">${id ? '✏️ Promokod' : '＋ Yangi promokod'}</h3><div class="space-y-2">
    <label class="f">Kod (lotin harf/raqam)<input id="pr-code" class="inp font-mono uppercase" value="${esc(p.code)}" placeholder="KITOB25"></label>
    <div class="grid grid-cols-2 gap-2"><label class="f">Chegirma %<input id="pr-pct" type="number" min="0" max="100" class="inp" value="${p.percent}"></label>
    <label class="f">Bonus kun<input id="pr-days" type="number" min="0" class="inp" value="${p.days_bonus}"></label>
    <label class="f">Necha marta (bo‘sh — cheksiz)<input id="pr-max" type="number" min="1" class="inp" value="${p.max_uses ?? ''}"></label>
    <label class="f">Amal qilish muddati<input id="pr-until" type="date" class="inp" value="${esc(p.until || '')}"></label></div>
    <label class="f">Izoh<input id="pr-note" class="inp" value="${esc(p.note || '')}" placeholder="Instagram aksiyasi"></label>
    <label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" id="pr-on" ${p.active ? 'checked' : ''}> Faol</label>
    <button class="btn btn-gold w-full" onclick="savePromo(${id || 0})">💾 Saqlash</button></div>`);
};
window.savePromo = async id => {
  const code = $('pr-code').value.trim().toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return toast('Kod 3–30 ta lotin harf/raqam bo‘lsin', false);
  const row = { code, percent: Math.max(0, Math.min(100, Number($('pr-pct').value) || 0)), days_bonus: Math.max(0, Number($('pr-days').value) || 0),
    max_uses: $('pr-max').value ? Number($('pr-max').value) : null, until: $('pr-until').value || null, note: $('pr-note').value.trim() || null, active: $('pr-on').checked };
  if (!row.percent && !row.days_bonus) return toast('Chegirma yoki bonus kun kiriting', false);
  const { error } = id ? await sb.from('ka_promos').update(row).eq('id', id) : await sb.from('ka_promos').insert(row);
  if (chk(error, 'Saqlandi')) { closeModal(); render(); }
};
window.delPromo = async id => { if (!confirm('Promokod o‘chirilsinmi?')) return; const { error } = await sb.from('ka_promos').delete().eq('id', id); if (chk(error, 'O‘chirildi')) render(); };
async function kassaGrowth() {
  const { data: g, error } = await sb.rpc('ka_growth_report');
  const bot = S.settings.botUsername;
  $('view').innerHTML = page('Referal va manbalar', 'A’zolar qayerdan kelyapti va kim ko‘proq do‘st taklif qilyapti') + kassaTabs() + (error ? `<div class="card text-rose-600">${esc(error.message)}</div>` : `
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div class="card"><h3 class="font-black mb-2">📈 Manbalar</h3>
        <table class="tbl"><thead><tr><th>Manba</th><th>A’zolar</th><th>30 kunda</th><th>To‘laganlar</th></tr></thead><tbody>
        ${(g.sources || []).map(x => `<tr><td class="font-bold">${esc(x.src)}</td><td>${x.members}</td><td>${x.last30}</td><td>${x.paid}${x.members ? ` <span class="text-xs text-slate-400">(${Math.round(x.paid / x.members * 100)}%)</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="text-slate-400">—</td></tr>'}</tbody></table>
        <div class="mt-3 text-xs text-slate-600 space-y-1"><b>Manbali havola yasash</b> (reklama, Instagram, maktab va h.k.):
          <div class="flex gap-2"><input id="src-in" class="inp font-mono" placeholder="instagram"><button class="btn btn-soft btn-sm" onclick="srcLink()">🔗 Havola</button></div>
          <code id="src-out" class="block break-all bg-slate-100 rounded px-2 py-1">${bot ? `https://t.me/${esc(bot)}?start=s_instagram` : 'Avval botni ulang'}</code></div></div>
      <div class="card"><h3 class="font-black mb-2">👥 Eng faol taklif qiluvchilar</h3>
        <table class="tbl"><thead><tr><th>A’zo</th><th>Taklif</th><th>To‘lagan</th><th>Bonus</th></tr></thead><tbody>
        ${(g.referrers || []).map(x => `<tr><td class="font-bold">${esc(x.full_name)}<div class="text-[11px] font-normal text-slate-500">${esc(x.phone || '')}</div></td><td>${x.invited}</td><td>${x.paid}</td><td>${x.bonus_days ? `${x.bonus_days} kun` : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="text-slate-400">Hali taklif yo‘q</td></tr>'}</tbody></table></div>
      <div class="card"><h3 class="font-black mb-2">🎟 Promokod natijalari</h3>
        <table class="tbl"><thead><tr><th>Kod</th><th>Ishlatilgan</th><th>Tushum</th></tr></thead><tbody>
        ${(g.promos || []).map(x => `<tr><td class="font-mono">${esc(x.code)}</td><td>${x.uses}</td><td>${money(x.revenue)}</td></tr>`).join('') || '<tr><td colspan="3" class="text-slate-400">—</td></tr>'}</tbody></table></div>
    </div>`);
}
window.srcLink = () => { const v = $('src-in').value.trim().toLowerCase().replace(/[^\w-]/g, ''); if (!v || !S.settings.botUsername) return; const l = `https://t.me/${S.settings.botUsername}?start=s_${v}`; $('src-out').textContent = l; navigator.clipboard?.writeText(l).then(() => toast('Havola nusxalandi')).catch(() => {}); };
window.showReceipt = async fileId => {
  modal('<div class="text-center py-10">⏳</div>');
  try {
    const url = await mediaUrl(fileId);
    $('modal-box').innerHTML = `<button class="absolute top-3 right-4 text-xl text-slate-400" onclick="closeModal()">✕</button><h3 class="font-black mb-3">🧾 To‘lov cheki</h3><img src="${url}" class="max-h-[75vh] mx-auto rounded-xl" onerror="this.outerHTML='<iframe src=&quot;${url}&quot; class=&quot;w-full h-[70vh]&quot;></iframe>'">`;
  } catch (e) { closeModal(); toast(e.message, false); }
};
window.decidePay = async (id, status) => {
  let note;
  if (status === 'Rad etildi') { note = prompt('Rad etish sababi (a’zoga yuboriladi):', 'Chek ma’lumotlari mos kelmadi'); if (note === null) return; }
  const r = await fn('payment_decide', { id, status, note });
  r.ok ? toast(status === 'Tasdiqlandi' ? 'Tasdiqlandi, a’zolik uzaytirildi' : 'Rad etildi') : toast(r.error, false);
  refreshBadges(); render();
};
window.exportPayments = async () => {
  await loadXlsx();
  const rows = (S.cache.payments || []).map(p => ({ '№': p.id, 'A’zo': p.member?.full_name, Telefon: p.member?.phone, Summa: Number(p.amount), Kun: p.days, Usul: p.method, Holat: p.status, Sana: fmt(p.created_at), Izoh: p.note || '' }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Kassa');
  XLSX.writeFile(wb, 'Kassa.xlsx');
};

// =========================================================
// 📢 Xabar yuborish
// =========================================================
VIEWS.broadcast = async () => {
  const { data: groups } = await sb.from('ka_groups').select('id,name').eq('active', true).order('id');
  $('view').innerHTML = page('Xabar yuborish', 'Bot orqali a’zolarga e’lon yuborish') + `
    <div class="card max-w-2xl space-y-3">
      <label class="f">Kimga<select id="bc-aud" class="inp">
        <option value="all">Barcha a’zolar</option><option value="paid">💳 Pullik a’zolar</option><option value="unpaid">To‘lamaganlar</option>
        ${(groups || []).map(g => `<option value="group:${g.id}">👥 ${esc(g.name)}</option>`).join('')}
      </select></label>
      <label class="f">Matn<textarea id="bc-text" rows="7" class="inp" placeholder="Hurmatli kitobxonlar! …"></textarea></label>
      <button class="btn btn-gold" id="bc-btn" onclick="sendBroadcast()">📢 Yuborish</button>
      <p class="text-xs text-slate-500">Yuborish soniyasiga ~25 ta xabar tezlikda bo‘ladi.</p>
    </div>`;
};
window.sendBroadcast = async () => {
  const text = $('bc-text').value.trim();
  if (!text) return toast('Matnni yozing', false);
  if (!confirm('Xabar yuborilsinmi?')) return;
  $('bc-btn').disabled = true; $('bc-btn').textContent = '⏳ Yuborilmoqda…';
  const r = await fn('broadcast', { text, audience: $('bc-aud').value });
  $('bc-btn').disabled = false; $('bc-btn').textContent = '📢 Yuborish';
  r.ok ? toast(`${r.sent}/${r.total} ta a’zoga yuborildi`) : toast(r.error, false);
};

// =========================================================
// ⚙️ Sozlamalar (admin)
// =========================================================
VIEWS.settings = async () => {
  await loadSettings();
  const [{ data: secrets }, { data: staff }, st] = await Promise.all([sb.rpc('ka_secret_status'), sb.from('ka_staff').select('*').order('created_at'), fn('status')]);
  const set = Object.fromEntries((secrets || []).map(s => [s.key, s]));
  const ms = S.settings.membership || {}, rules = S.settings.rules || {}, about = S.settings.about || {}, jitsi = S.settings.jitsi || {};
  const miniDefault = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}miniapp.html`;
  const whOk = st?.ok && st.webhook?.url === st.expected;
  $('view').innerHTML = page('Sozlamalar', 'Bot, a’zolik, qoidalar va xodimlar') + `
    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div class="card space-y-3">
        <h3 class="font-black">🤖 Telegram bot</h3>
        <div class="text-sm">${st?.ok ? `Bot: <b>@${esc(st.bot?.username)}</b> · Webhook: ${whOk ? '<b class="text-emerald-700">✅ ulangan</b>' : '<b class="text-rose-600">✗ ulanmagan</b>'}${st.webhook?.last_error_message ? `<div class="text-xs text-rose-600">Oxirgi xato: ${esc(st.webhook.last_error_message)}</div>` : ''}` : `<span class="text-slate-500">${esc(st?.error || 'Token kiritilmagan')}</span>`}</div>
        <label class="f">Bot tokeni (@BotFather) ${set.telegram_bot_token ? '<span class="text-emerald-700">· o‘rnatilgan</span>' : ''}<input id="s-token" class="inp font-mono" placeholder="${set.telegram_bot_token ? '•••••• (o‘zgartirish uchun yangisini kiriting)' : '123456:ABC…'}"></label>
        <label class="f">Admin chat ID (ixtiyoriy, guruhda /id) ${set.telegram_admin_chat_id ? '<span class="text-emerald-700">· o‘rnatilgan</span>' : ''}<input id="s-chat" class="inp font-mono" placeholder="-100…"></label>
        <label class="f">Mini App manzili<input id="s-mini" class="inp" value="${esc(S.settings.miniAppUrl || miniDefault)}"></label>
        <button class="btn btn-gold" onclick="saveBot()">💾 Saqlash va botni ulash</button>
      </div>
      <div class="card space-y-3">
        <h3 class="font-black">💳 Pullik a’zolik (ixtiyoriy)</h3>
        <label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" id="s-ms-on" ${ms.enabled ? 'checked' : ''}> Yoqilgan — 🔒 belgilangan kitob, test va guruhlar faqat a’zolarga</label>
        <div class="grid grid-cols-2 gap-2">
          <label class="f">Narx (so‘m)<input id="s-ms-price" type="number" class="inp" value="${ms.price ?? 50000}"></label>
          <label class="f">Muddat (kun)<input id="s-ms-days" type="number" class="inp" value="${ms.days ?? 30}"></label>
          <label class="f">Karta raqami<input id="s-ms-card" class="inp" value="${esc(ms.card || '')}"></label>
          <label class="f">Karta egasi<input id="s-ms-owner" class="inp" value="${esc(ms.cardOwner || '')}"></label>
        </div>
        <label class="f">Izoh<input id="s-ms-note" class="inp" value="${esc(ms.note || '')}"></label>
        <h4 class="font-bold text-sm pt-2">👥 Referal (do‘st taklif qilish)</h4>
        <div class="grid grid-cols-3 gap-2">
          <label class="f">Taklif qilganga (kun)<input id="s-ms-refd" type="number" class="inp" value="${ms.refDays ?? 7}" title="Do‘st birinchi marta to‘lasa"></label>
          <label class="f">Do‘stga chegirma %<input id="s-ms-reff" type="number" class="inp" value="${ms.refFriendPct ?? 10}" title="Birinchi to‘lovda"></label>
          <label class="f">Har do‘st uchun ball<input id="s-ms-refp" type="number" class="inp" value="${ms.refPoints ?? 20}"></label>
        </div>
        <h4 class="font-bold text-sm pt-2">💳 Onlayn to‘lov — Click / Payme ${set.tg_payment_token ? '<span class="text-emerald-700">· ulangan ✅</span>' : '<span class="text-slate-400">· ulanmagan</span>'}</h4>
        <ol class="text-xs text-slate-600 list-decimal pl-5 space-y-1">
          <li>Click yoki Payme bilan <b>merchant shartnoma</b> tuzing (Telegram to‘lovlari uchun).</li>
          <li>@BotFather → botingiz → <b>Payments</b> → Click yoki Payme ni tanlang → ko‘rsatmalarni bajaring.</li>
          <li>Berilgan <b>provider token</b>ni shu yerga qo‘ying. Kitobxonlar Mini App va botda bir bosishda to‘laydi, a’zolik darhol faollashadi.</li>
        </ol>
        <label class="f">Provider token<input id="s-ms-ptok" class="inp font-mono" autocomplete="off" placeholder="${set.tg_payment_token ? '•••••• (o‘zgartirish uchun yangisini kiriting)' : '398062629:TEST:…'}"></label>
        <button class="btn btn-gold" onclick="saveMembership()">💾 Saqlash</button>
      </div>
      <div class="card space-y-3">
        <h3 class="font-black">📏 Qoidalar</h3>
        <div class="grid grid-cols-2 gap-2">
          <label class="f">Test o‘tish chegarasi (%)<input id="s-r-pass" type="number" class="inp" value="${rules.passPct ?? 70}"></label>
          <label class="f">Urinishlar (standart)<input id="s-r-max" type="number" class="inp" value="${rules.maxAttempts ?? 3}"></label>
          <label class="f">Audio: min (soniya)<input id="s-r-amin" type="number" class="inp" value="${rules.audioMinSec ?? 60}"></label>
          <label class="f">Audio: maks (soniya)<input id="s-r-amax" type="number" class="inp" value="${rules.audioMaxSec ?? 120}"></label>
          <label class="f">Taqriz o‘tish bali (0–10)<input id="s-r-rp" type="number" class="inp" value="${rules.reviewPass ?? 6}"></label>
          <label class="f">Jitsi domeni<input id="s-jitsi" class="inp" value="${esc(jitsi.domain || 'meet.jit.si')}"></label>
        </div>
        <label class="f">Botdagi salomlashuv matni (HTML: &lt;b&gt;, &lt;i&gt;)<textarea id="s-about" rows="4" class="inp">${esc(about.text || '')}</textarea></label>
        <button class="btn btn-gold" onclick="saveRules()">💾 Saqlash</button>
      </div>
      <div class="card space-y-3 xl:col-span-2" id="jaas-card">
        <h3 class="font-black">🎥 Video-darslar — 8x8 JaaS <span class="badge bg-slate-100 text-slate-600 align-middle">ixtiyoriy</span></h3>
        <p class="text-xs text-slate-600">Hozir darslar <b>bepul Jitsi Meet</b>’da ochiladi: kim va qachon kirgani davomatga yoziladi. 8x8 ulansa, video ilova ichida ochiladi, darsda o‘tirilgan vaqt, kutish xonasi va yozib olish qo‘shiladi.</p>
        <div class="text-sm" id="jaas-status">⏳ tekshirilmoqda…</div>
        <ol class="text-xs text-slate-600 list-decimal pl-5 space-y-1">
          <li><a class="text-sky-600" href="https://jaas.8x8.vc" target="_blank" rel="noopener">jaas.8x8.vc</a> da bepul hisob oching (Dev / Free tarif).</li>
          <li><b>API Keys → Add API key → Generate</b>: shaxsiy kalit (.pk fayl) yuklanadi. Fayl matnini pastga to‘liq qo‘ying.</li>
          <li>Kalit ID (Key ID) va App ID (<code>vpaas-magic-cookie-…</code>) ni ko‘chiring.</li>
          <li>Yozuvlar va xona yopilishi uchun: <b>Webhooks → Add endpoint</b> → quyidagi manzil, hodisalar: <i>Recording uploaded, Room destroyed</i>.</li>
        </ol>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label class="f">App ID<input id="s-jaas-app" class="inp font-mono" placeholder="vpaas-magic-cookie-…"></label>
          <label class="f">API Key ID<input id="s-jaas-kid" class="inp font-mono" placeholder="vpaas-magic-cookie-…/abc123"></label>
        </div>
        <label class="f">Shaxsiy kalit (.pk fayl matni)<textarea id="s-jaas-key" rows="4" class="inp font-mono text-[11px]" placeholder="-----BEGIN PRIVATE KEY-----&#10;…&#10;-----END PRIVATE KEY-----"></textarea></label>
        <label class="f">yoki faylni tanlang<input type="file" id="s-jaas-file" accept=".pk,.pem,.key,.txt" class="text-xs mt-1" onchange="readJaasFile(this)"></label>
        <div class="text-xs">Webhook manzili: <code id="jaas-hook" class="break-all bg-slate-100 px-1 rounded">…</code></div>
        <button class="btn btn-gold" onclick="saveJaas()">💾 Saqlash va tekshirish</button>
      </div>
      <div class="card space-y-3 xl:col-span-2" id="r2-card">
        <h3 class="font-black">☁️ Katta audio fayllar (20 MB dan katta) — Cloudflare R2</h3>
        <p class="text-xs text-slate-600">Telegram bot 20 MB dan katta faylni ilovaga bera olmaydi. Ulansa, botga yuklangan audio qismlar <b>bir marta</b> Cloudflare R2 omboriga ko‘chiriladi va Mini App pleyeri u yerdan ijro etadi. R2: 10 GB bepul, kitobxonlar trafigi tekin.</p>
        <div class="text-sm" id="r2-status">⏳ tekshirilmoqda…</div>
        <details class="text-xs text-slate-600"><summary class="font-bold cursor-pointer">📘 Kalitlarni qanday olish (10 daqiqa)</summary>
        <ol class="list-decimal pl-5 space-y-1 mt-2">
          <li><a class="text-sky-600" href="https://my.telegram.org" target="_blank" rel="noopener">my.telegram.org</a> → telefon raqamingiz bilan kiring → <b>API development tools</b> → istalgan nom bilan ilova yarating → <b>api_id</b> va <b>api_hash</b> ni ko‘chiring.</li>
          <li><a class="text-sky-600" href="https://dash.cloudflare.com" target="_blank" rel="noopener">dash.cloudflare.com</a> da bepul hisob oching → chap menyu <b>R2 Object Storage</b> → yoqing (karta so‘rashi mumkin, 10 GB gacha pul yechilmaydi).</li>
          <li><b>Create bucket</b> → nomi masalan <code>kitobxon-audio</code> (Location: Automatic).</li>
          <li>R2 sahifasida <b>Account ID</b> ni ko‘chiring (o‘ng tomonda).</li>
          <li><b>Manage R2 API Tokens → Create API token</b> → ruxsat: <b>Object Read &amp; Write</b>, faqat shu bucket → <b>Access Key ID</b> va <b>Secret Access Key</b> ni ko‘chiring (secret faqat bir marta ko‘rsatiladi).</li>
        </ol></details>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label class="f">Telegram api_id<input id="s-tg-id" class="inp font-mono" inputmode="numeric" placeholder="12345678"></label>
          <label class="f">Telegram api_hash<input id="s-tg-hash" class="inp font-mono" placeholder="0123abcd…" autocomplete="off"></label>
          <label class="f">R2 Account ID<input id="s-r2-acc" class="inp font-mono" placeholder="a1b2c3…"></label>
          <label class="f">R2 bucket nomi<input id="s-r2-bucket" class="inp font-mono" placeholder="kitobxon-audio"></label>
          <label class="f">R2 Access Key ID<input id="s-r2-kid" class="inp font-mono" autocomplete="off"></label>
          <label class="f">R2 Secret Access Key<input id="s-r2-sec" type="password" class="inp font-mono" autocomplete="new-password"></label>
        </div>
        <p class="text-[11px] text-slate-400">Kalitlar faqat serverda saqlanadi, brauzerga qaytarilmaydi. Bo‘sh qoldirilgan maydon o‘zgarmaydi.</p>
        <div class="flex flex-wrap gap-2"><button class="btn btn-gold" onclick="saveR2()">💾 Saqlash va tekshirish</button><button class="btn" onclick="r2Run()">☁️ Hammasini ko‘chirish</button><button class="btn" onclick="r2Retry()">🔁 Xatolarni qayta urinish</button></div>
      </div>
      <div class="card">
        <h3 class="font-black mb-1">➕ Admin qo‘shish</h3>
        <p class="text-xs text-slate-500 mb-2">Havolani yangi adminga yuboring: u bosib botga kiradi va admin bo‘ladi. So‘ng botdagi «📱 Ilovaga kirish» tugmasi orqali shu ilovaga parolsiz kiradi.</p>
        <div id="adm-box" class="text-sm text-slate-400">Yuklanmoqda…</div>
      </div>
      <div class="card">
        <h3 class="font-black mb-2">👥 Xodimlar</h3>
        <p class="text-xs text-slate-500 mb-2">Yangi xodim saytda ro‘yxatdan o‘tadi, siz unga rol berasiz.</p>
        <table class="tbl"><thead><tr><th>Xodim</th><th>Rol</th><th>Bot</th><th></th></tr></thead><tbody>
        ${(staff || []).map(s => `<tr><td><b>${esc(s.full_name)}</b><div class="text-[11px] text-slate-500">${esc(s.email)}</div></td>
          <td>${s.id === S.me.id ? '👑 admin (siz)' : `<select class="inp py-1" onchange="setRole('${s.id}', this.value)">${['pending', 'moderator', 'kassir', 'admin'].map(r => `<option value="${r}" ${r === s.role ? 'selected' : ''}>${{ pending: '⏳ kutilmoqda', moderator: '🎓 moderator', kassir: '💳 kassir', admin: '👑 admin' }[r]}</option>`).join('')}</select>`}</td>
          <td>${s.tg_user_id ? '✅' : '—'}</td>
          <td>${s.id !== S.me.id ? `<button class="text-rose-500 text-xs" onclick="delStaff('${s.id}')">o‘chirish</button>` : ''}</td></tr>`).join('')}
        </tbody></table>
      </div>
    </div>`;
  loadJaasStatus(); loadAdmins(); loadR2Status();
};
async function loadAdmins(action = 'admins', body = {}) {
  const r = await fn(action, body), el = $('adm-box'); if (!el) return;
  if (!r.ok) { el.innerHTML = `<span class="text-rose-600">${esc(r.error || 'Xato')}</span>`; return; }
  S.admLink = r.link || '';
  el.innerHTML = `${r.link ? `<div class="flex gap-2 flex-wrap items-center"><code class="break-all bg-slate-100 px-2 py-1 rounded text-xs flex-1 min-w-0">${esc(r.link)}</code>
      <button class="btn btn-gold" onclick="copyAdmLink()">📋 Nusxa</button></div>`
    : '<div class="text-xs text-amber-600">Avval yuqorida «Botni sozlash» ni bosing — havola shundan keyin chiqadi.</div>'}
    <div class="text-xs text-slate-500 mt-2">Yoki botga yozadi: <code class="bg-slate-100 px-1 rounded">/admin ${esc(r.code || '')}</code>
      · <button class="text-gold-600 font-bold" onclick="rotateAdmCode()">🔄 Kodni yangilash</button></div>
    <table class="tbl mt-3"><thead><tr><th>Bot adminlari</th><th></th></tr></thead><tbody>
    ${(r.admins || []).map(a => `<tr><td><b>${esc(a.full_name || '—')}</b> ${a.username ? `<span class="text-xs text-slate-500">@${esc(a.username)}</span>` : ''}</td>
      <td class="text-right"><button class="text-rose-500 text-xs" onclick="removeAdm(${Number(a.tg_user_id)})">o‘chirish</button></td></tr>`).join('') || '<tr><td colspan="2" class="text-slate-400 text-center py-3">Hali yo‘q</td></tr>'}
    </tbody></table>`;
}
window.copyAdmLink = async () => { try { await navigator.clipboard.writeText(S.admLink); toast('Nusxa olindi'); } catch { prompt('Havola:', S.admLink); } };
window.rotateAdmCode = () => { if (confirm('Eski havola va kod ishlamay qoladi. Yangilansinmi?')) loadAdmins('admin_code_rotate'); };
window.removeAdm = id => { if (confirm('Admin huquqi olib tashlansinmi? (ilovaga kirishi ham yopiladi)')) loadAdmins('admin_remove', { tg_user_id: id }); };
// ☁️ Katta audio: Telegram (MTProto) → Cloudflare R2
async function syncFn(action) {
  const { data, error } = await sb.functions.invoke('ka-audio-sync', { body: { action } });
  if (error) { let msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (e) { /* */ } return { ok: false, error: msg }; }
  return data;
}
let r2Poll = null;
async function loadR2Status(extra) {
  const el = $('r2-status'); if (!el) { clearInterval(r2Poll); r2Poll = null; return; }
  const st = await syncFn('status');
  if (!st.ok) { el.innerHTML = `<b class="text-rose-600">✗</b> ${esc(st.error || '')}`; return; }
  const need = Object.entries(st.set).filter(([, v]) => !v).map(([k]) => k);
  const gb = (st.bytes / 1073741824).toFixed(2);
  el.innerHTML = (need.length ? `<b class="text-rose-600">✗ Ulanmagan</b> — kiritilmagan: <span class="font-mono text-xs">${need.join(', ')}</span>` : `<b class="text-emerald-700">✅ Kalitlar kiritilgan</b>`) +
    `<div class="mt-1 text-xs">🎧 Telegram audio qismlari: <b>${st.total}</b> · ☁️ ko‘chirilgan: <b>${st.done}</b> (${gb} GB) · ⏳ jarayonda: ${st.copying} · navbatda: ${st.waiting}${st.error ? ` · <span class="text-rose-600">❌ xato: ${st.error}</span>` : ''}</div>` +
    (st.errors?.length ? `<ul class="mt-1 text-[11px] text-rose-600 list-disc pl-5">${st.errors.map(e => `<li>${esc(e.book || '')} · ${e.idx}-qism: ${esc(e.err || '')}</li>`).join('')}</ul>` : '') +
    (extra ? `<div class="mt-2 text-xs">${extra}</div>` : '');
  // Ko'chirish ketayotganda har 10 soniyada yangilab turamiz
  if ((st.copying || st.waiting) && !need.length && !r2Poll) r2Poll = setInterval(() => loadR2Status(), 10000);
  if (!st.copying && !st.waiting && r2Poll) { clearInterval(r2Poll); r2Poll = null; }
}
window.saveR2 = async () => {
  const pairs = [['tg_api_id', $('s-tg-id').value.trim()], ['tg_api_hash', $('s-tg-hash').value.trim()], ['r2_account_id', $('s-r2-acc').value.trim()],
    ['r2_bucket', $('s-r2-bucket').value.trim()], ['r2_access_key_id', $('s-r2-kid').value.trim()], ['r2_secret_access_key', $('s-r2-sec').value.trim()]];
  if (pairs[0][1] && !/^\d{3,12}$/.test(pairs[0][1])) return toast('api_id faqat raqamlardan iborat', false);
  if (pairs[1][1] && !/^[0-9a-f]{32}$/i.test(pairs[1][1])) return toast('api_hash 32 belgili (0-9, a-f) bo‘lishi kerak', false);
  for (const [k, v] of pairs) {
    if (!v) continue;
    const { error } = await sb.rpc('ka_set_secret', { p_key: k, p_value: v });
    if (error) return toast(error.message, false);
  }
  ['s-tg-hash', 's-r2-kid', 's-r2-sec'].forEach(id => { $(id).value = ''; });
  toast('Saqlandi — tekshirilmoqda…');
  $('r2-status').innerHTML = '⏳ R2 va Telegram ulanishi tekshirilmoqda…';
  const t = await syncFn('test');
  loadR2Status(t.ok ? `${esc(t.r2 || '')}<br>${esc(t.tg || '')}` : `❌ ${esc(t.error || '')}`);
};
window.r2Run = async () => { const r = await syncFn('run'); toast(r.ok ? 'Ko‘chirish boshlandi — fonda davom etadi' : r.error, r.ok); setTimeout(() => loadR2Status(), 3000); };
window.r2Retry = async () => { const r = await syncFn('retry'); toast(r.ok ? 'Qayta urinilmoqda' : r.error, r.ok); setTimeout(() => loadR2Status(), 3000); };
async function loadJaasStatus() {
  const [st, hook] = await Promise.all([meetFn('status'), sb.rpc('ka_jaas_webhook_url')]);
  const el = $('jaas-status'); if (!el) return;
  el.innerHTML = st.ok && st.configured ? `<b class="text-emerald-700">✅ Ulangan</b> · <span class="font-mono text-xs">${esc(st.appId)}</span>` : `<b class="text-rose-600">✗ Ulanmagan</b>${st.error ? ` — ${esc(st.error)}` : ''}`;
  if (hook.data) $('jaas-hook').textContent = hook.data;
}
window.readJaasFile = async input => { const f = input.files[0]; if (f) $('s-jaas-key').value = await f.text(); };
window.saveJaas = async () => {
  const pairs = [['jaas_app_id', $('s-jaas-app').value.trim()], ['jaas_kid', $('s-jaas-kid').value.trim()], ['jaas_private_key', $('s-jaas-key').value.trim()]];
  for (const [k, v] of pairs) {
    if (!v) continue;
    if (k === 'jaas_private_key' && !/BEGIN (RSA )?PRIVATE KEY/.test(v)) return toast('Shaxsiy kalit “-----BEGIN PRIVATE KEY-----” bilan boshlanishi kerak', false);
    const { error } = await sb.rpc('ka_set_secret', { p_key: k, p_value: v });
    if (error) return toast(error.message, false);
  }
  $('s-jaas-key').value = '';
  toast('Saqlandi'); loadJaasStatus();
};
window.saveBot = async () => {
  try {
    const t = $('s-token').value.trim(), c = $('s-chat').value.trim();
    if (t) { const { error } = await sb.rpc('ka_set_secret', { p_key: 'telegram_bot_token', p_value: t }); if (error) throw error; }
    if (c) { const { error } = await sb.rpc('ka_set_secret', { p_key: 'telegram_admin_chat_id', p_value: c }); if (error) throw error; }
  } catch (e) { return toast(e.message, false); }
  const r = await fn('setup', { miniAppUrl: $('s-mini').value.trim(), appUrl: location.origin + location.pathname.replace(/[^/]*$/, '') });
  r.ok ? toast(`Bot ulandi${r.miniApp ? ', Mini App tugmasi o‘rnatildi' : ''}`) : toast(r.error, false);
  render();
};
async function putSetting(key, value) { const { error } = await sb.from('ka_settings').upsert({ key, value, updated_at: new Date().toISOString() }); if (!error) S.settings[key] = value; return error; }
window.saveMembership = async () => {
  const num = (id, d) => { const v = Number($(id).value); return Number.isFinite(v) && $(id).value !== '' ? v : d; };
  const err = await putSetting('membership', { enabled: $('s-ms-on').checked, price: Number($('s-ms-price').value) || 0, days: Number($('s-ms-days').value) || 30, card: $('s-ms-card').value.trim(), cardOwner: $('s-ms-owner').value.trim(), note: $('s-ms-note').value.trim(),
    refDays: num('s-ms-refd', 7), refFriendPct: Math.min(100, num('s-ms-reff', 10)), refPoints: num('s-ms-refp', 20) });
  const tok = $('s-ms-ptok').value.trim();
  if (tok) { const { error } = await sb.rpc('ka_set_secret', { p_key: 'tg_payment_token', p_value: tok }); if (error) return toast(error.message, false); $('s-ms-ptok').value = ''; }
  chk(err, 'A’zolik sozlamalari saqlandi');
};
window.saveRules = async () => {
  const e1 = await putSetting('rules', { passPct: Number($('s-r-pass').value) || 70, maxAttempts: Number($('s-r-max').value) || 3, audioMinSec: Number($('s-r-amin').value) || 0, audioMaxSec: Number($('s-r-amax').value) || 120, reviewPass: Number($('s-r-rp').value) || 6 });
  const e2 = await putSetting('jitsi', { domain: $('s-jitsi').value.trim() || 'meet.jit.si' });
  const e3 = await putSetting('about', { text: $('s-about').value });
  chk(e1 || e2 || e3, 'Saqlandi');
};
window.setRole = async (id, r) => { const { error } = await sb.from('ka_staff').update({ role: r }).eq('id', id); chk(error, 'Rol yangilandi'); };
window.delStaff = async id => { if (!confirm('Xodim panelga kira olmaydi. O‘chirilsinmi?')) return; const { error } = await sb.from('ka_staff').delete().eq('id', id); if (chk(error, 'O‘chirildi')) render(); };

// =========================================================
// 🔗 Profil: botga bog'lash
// =========================================================
VIEWS.profile = async () => {
  const { data: me } = await sb.from('ka_staff').select('*').eq('id', S.me.id).single();
  const bot = S.settings.botUsername;
  $('view').innerHTML = page('Profil va bot', esc(me.email)) + `
    <div class="card max-w-xl space-y-3 text-sm">
      <div>Telegram: ${me.tg_user_id ? '<b class="text-emerald-700">✅ bog‘langan</b>' : '<b>bog‘lanmagan</b>'}</div>
      <p>Botga bog‘lansangiz: yangi ${is('kassir') ? 'to‘lov cheklari' : 'audio taqrizlar'} shu zahoti Telegram’ga keladi${is('admin', 'moderator') ? ', katta kitob fayllarini <b>/yukla</b> orqali biriktira olasiz' : ''}.</p>
      <button class="btn btn-gold" onclick="newLinkCode()">🔑 Bog‘lash kodini olish</button>
      <div id="link-code"></div>
      ${bot ? `<p class="text-xs text-slate-500">Bot: <a class="text-sky-600" href="https://t.me/${esc(bot)}" target="_blank">@${esc(bot)}</a></p>` : ''}
    </div>`;
};
window.newLinkCode = async () => {
  const { data, error } = await sb.rpc('ka_new_link_code');
  if (!chk(error)) return;
  const bot = S.settings.botUsername;
  $('link-code').innerHTML = `<div class="p-3 rounded-xl bg-gold-50">Botga yozing: <code class="font-black text-lg">/ulash ${esc(data)}</code>${bot ? `<div class="mt-1"><a class="text-sky-600" target="_blank" href="https://t.me/${esc(bot)}">@${esc(bot)} ni ochish</a></div>` : ''}</div>`;
};

// =========================================================
// 🗂 Katalog bo'limlari (bot bilan bir xil — _shared/family.ts)
// =========================================================
const CATALOG = [
  { key: 'milliy', icon: '🇺🇿', name: 'Milliy kitobxonlik harakati', subs: [['1-4', '1–4-sinf'], ['5-8', '5–8-sinf'], ['9-11', '9–11-sinf']] },
  { key: 'yosh', icon: '🏆', name: 'Yosh kitobxon tanlovi', subs: [['10-14', '10–14 yosh'], ['15-19', '15–19 yosh'], ['20-30', '20–30 yosh']] },
  { key: 'jadid', icon: '📜', name: 'Jadidlar izidan tanlovi' },
  { key: 'oila', icon: '👨‍👩‍👧', name: 'Yosh kitobxon oila tanlovi' },
  { key: 'sertifikat', icon: '🎓', name: 'Milliy sertifikat kitoblari' },
  { key: 'attest', icon: '👩‍🏫', name: 'Attestatsiyaga tayyorgarlik', subs: [['matematika', 'Matematika'], ['ingliz', 'Ingliz tili'], ['ona-tili', 'Ona tili va adabiyot'], ['tarix', 'Tarix'], ['pedagogika', 'Pedagogika tarixi'], ['psixologiya', 'Psixologiya'], ['boshqa', 'Boshqa fanlar']] }
];
const catKeys = () => CATALOG.flatMap(c => (c.subs ? c.subs.map(([k, l]) => [`${c.key}:${k}`, `${c.icon} ${l}`, c.name]) : [[c.key, `${c.icon} ${c.name}`, c.name]]));
const catLabel = key => { const x = catKeys().find(k => k[0] === key); return x ? (x[0].includes(':') ? `${x[2]} · ${x[1]}` : x[1]) : key; };
function sectionsPicker(sel = []) {
  return `<div class="p-3 rounded-xl bg-indigo-50/60 space-y-2">
    <div class="font-bold text-sm">🗂 Katalog bo‘limlari <span class="text-xs font-normal text-slate-500">(bot menyusida shu bo‘limlarda chiqadi)</span></div>
    ${CATALOG.map(c => `<div class="text-xs"><div class="font-bold text-slate-600 mb-1">${c.icon} ${c.name}</div><div class="flex flex-wrap gap-1.5">
      ${(c.subs || [[null, 'Shu bo‘lim']]).map(([k, l]) => { const key = k ? `${c.key}:${k}` : c.key; return `<label class="chip"><input type="checkbox" class="b-sec" value="${key}" ${sel.includes(key) ? 'checked' : ''}> ${l}</label>`; }).join('')}
    </div></div>`).join('')}
  </div>`;
}

// =========================================================
// 🏛 Kutubxona: fond, kitob berish/qaytarish, hisobot
// =========================================================
S.libTab = 'desk';
let liveSub = null;
async function libLoans() {
  const { data: loans } = await sb.from('ka_loans').select('*, book:ka_books(title,author), member:ka_members(full_name,phone,card_no)').order('returned_at', { ascending: true, nullsFirst: true }).order('due_at').limit(300);
  S.cache.loans = loans || [];
  const now = Date.now();
  const open = S.cache.loans.filter(l => !l.returned_at), over = open.filter(l => new Date(l.due_at).getTime() < now);
  const row = l => {
    const late = !l.returned_at && new Date(l.due_at).getTime() < now;
    return `<tr class="${late ? 'bg-rose-50' : ''}"><td><b>${esc(l.book?.title)}</b><div class="text-[11px] text-slate-500">${esc(l.book?.author || '')}${l.inv_no ? ' · inv. ' + esc(l.inv_no) : ''}</div></td>
      <td>${esc(l.member?.full_name || l.reader_name)}<div class="text-[11px] text-slate-500">${l.member?.card_no ? '🪪 ' + esc(l.member.card_no) + ' · ' : ''}${esc(l.member?.phone || l.reader_phone || '')}${l.member_id ? ' · ✈️ bot' : ''}</div></td>
      <td class="text-xs">${fmtDay(l.issued_at)}</td><td class="text-xs ${late ? 'text-rose-600 font-black' : ''}">${fmtDay(l.due_at)}${late ? ` · ${Math.ceil((now - new Date(l.due_at)) / 864e5)} kun` : ''}</td>
      <td class="text-right whitespace-nowrap">${l.returned_at ? `<span class="badge bg-emerald-100 text-emerald-700">✅ ${fmtDay(l.returned_at)}</span>` : `
        <button class="btn btn-soft btn-sm" onclick="returnLoan(${l.id})">✅ Qaytdi</button>
        <button class="btn btn-soft btn-sm" title="+7 kun" onclick="extendLoan(${l.id})">⏩</button>
        ${l.member_id ? `<button class="btn btn-soft btn-sm" title="Botda eslatish" onclick="remindLoan(${l.id})">🔔</button>` : ''}`}</td></tr>`;
  };
  $('lib-body').innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      ${stat('📤', 'Qo‘lda', open.length)}${stat('🔴', 'Muddati o‘tgan', over.length, over.length ? 'text-rose-600' : '')}
      ${stat('📚', 'Jami berilgan', S.cache.loans.length)}${stat('👥', 'Kitobxonlar', new Set(S.cache.loans.map(l => l.member_id || l.reader_name)).size)}
    </div>
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th>Kitob</th><th>Kitobxon</th><th>Berildi</th><th>Muddat</th><th></th></tr></thead><tbody>
      ${S.cache.loans.map(row).join('') || '<tr><td colspan="5" class="text-center text-slate-400 py-8">Hali kitob berilmagan. «＋ Kitob berish» tugmasini bosing.</td></tr>'}
    </tbody></table></div>`;
}
const stat = (icon, label, val, cls = '') => `<div class="card"><div class="text-xs font-bold text-slate-500">${icon} ${label}</div><div class="text-3xl font-black mt-1 ${cls}">${val}</div></div>`;
window.issueLoan = async (bookId, memberId, invNo) => {
  const [{ data: books }, { data: members }] = await Promise.all([
    sb.from('ka_books').select('id,title,author,copies').order('title'),
    sb.from('ka_members').select('id,full_name,phone,card_no').order('full_name').limit(2000)
  ]);
  S.cache.lb = books || []; S.cache.lm = members || [];
  modal(`<h2 class="font-serif text-2xl font-black mb-4">📤 Kitob berish</h2>
    <div class="grid gap-3">
      <label class="f">Kitob *<input id="l-book" class="inp" list="l-books" placeholder="Nomini yozing…" value="${bookId ? esc(S.cache.lb.find(b => b.id === bookId)?.title || '') : ''}">
        <datalist id="l-books">${S.cache.lb.map(b => `<option value="${esc(b.title)}">${esc(b.author || '')}${b.copies ? ` · ${b.copies} nusxa` : ''}</option>`).join('')}</datalist></label>
      <label class="f">Kitobxon (bot a’zosi) — ism, telefon yoki formulyar №<input id="l-mem" class="inp" list="l-mems" placeholder="Qidirish…" value="${memberId ? (m => m ? esc(`${m.full_name} · ${m.phone || ''}${m.card_no ? ' · ' + m.card_no : ''}`) : '')(S.cache.lm.find(x => x.id === memberId)) : ''}">
        <datalist id="l-mems">${S.cache.lm.map(m => `<option value="${esc(m.full_name)} · ${esc(m.phone || '')}${m.card_no ? ' · ' + esc(m.card_no) : ''}"></option>`).join('')}</datalist></label>
      <div class="text-xs text-slate-500 -mt-1">Bot a’zosi bo‘lmasa — quyiga ism va telefon yozing:</div>
      <div class="grid grid-cols-2 gap-2"><input id="l-name" class="inp" placeholder="F.I.Sh."><input id="l-phone" class="inp" placeholder="Telefon"></div>
      <div class="grid grid-cols-2 gap-2">
        <label class="f">Inventar №<input id="l-inv" class="inp" value="${esc(invNo || '')}" placeholder="bo‘sh bo‘lsa — avtomatik"></label>
        <label class="f">Muddat (kun)<input id="l-days" type="number" class="inp" value="${Number(S.settings.library?.loanDays) || 14}" min="1" max="120"></label>
      </div>
      <button class="btn btn-gold" onclick="saveLoan()">📤 Berish</button>
    </div>`);
};
window.saveLoan = async () => {
  const b = S.cache.lb.find(x => x.title === $('l-book').value.trim());
  if (!b) return toast('Kitobni ro‘yxatdan tanlang', false);
  const mv = $('l-mem').value.trim();
  const m = mv ? S.cache.lm.find(x => mv.startsWith(`${x.full_name} · ${x.phone || ''}`)) : null;
  if (mv && !m) return toast('Kitobxonni ro‘yxatdan tanlang', false);
  const name = $('l-name').value.trim(), phone = $('l-phone').value.trim();
  if (!m && !name) return toast('Kitobxonni tanlang yoki ismini yozing', false);
  const days = Math.min(120, Math.max(1, Number($('l-days').value) || 14));
  if (m && !m.card_no) await sb.from('ka_members').update({ card_no: `F-${String(m.id).padStart(5, '0')}` }).eq('id', m.id);
  // Inventar nusxasi: yozilgan inv. № yoki fonddagi birinchi bo'sh nusxa
  const inv = $('l-inv').value.trim();
  let cp = null;
  if (inv) { const { data } = await sb.from('ka_copies').select('id,inv_no,book_id,status').eq('inv_no', inv).maybeSingle(); cp = data; if (cp && cp.status !== 'fond') return toast(`inv. ${inv} hozir fondda emas (${cp.status})`, false); }
  else { const { data } = await sb.from('ka_copies').select('id,inv_no').eq('book_id', b.id).eq('status', 'fond').order('inv_no').limit(1); cp = data?.[0] || null; }
  const { error } = await sb.from('ka_loans').insert({ book_id: b.id, member_id: m?.id || null, reader_name: m ? null : name, reader_phone: m ? null : phone || null, copy_id: cp?.id || null, inv_no: cp?.inv_no || inv || null, due_at: new Date(Date.now() + days * 864e5).toISOString() });
  if (!chk(error, `Kitob berildi${cp ? ' · inv. ' + cp.inv_no : ''}`)) return;
  if (m) await sb.from('ka_reservations').update({ status: 'done', closed_at: new Date().toISOString() }).eq('member_id', m.id).eq('book_id', b.id).in('status', ['new', 'ready']);
  closeModal(); render();
};
window.returnLoan = async id => { const { error } = await sb.from('ka_loans').update({ returned_at: new Date().toISOString() }).eq('id', id); if (chk(error, 'Qaytarildi')) render(); };
window.extendLoan = async id => { const l = S.cache.loans.find(x => x.id === id); const { error } = await sb.from('ka_loans').update({ due_at: new Date(Math.max(Date.now(), new Date(l.due_at).getTime()) + 7 * 864e5).toISOString(), reminded_at: null }).eq('id', id); if (chk(error, 'Muddat 7 kunga uzaytirildi')) render(); };
window.remindLoan = async id => { const r = await fn('loan_remind', { id }); r.ok ? toast('Eslatma yuborildi') : toast(r.error, false); };

async function libFond() {
  const [{ data: books }, { data: open }] = await Promise.all([
    sb.from('ka_books').select('id,title,author,isbn,udk,bbk,shelf,copies,publisher,pub_year,sections,pdf_path,pdf_file_id,audio_path,audio_file_id').order('title'),
    sb.from('ka_loans').select('book_id').is('returned_at', null)
  ]);
  const busy = {}; (open || []).forEach(l => { busy[l.book_id] = (busy[l.book_id] || 0) + 1; });
  const copies = (books || []).reduce((s, b) => s + (b.copies || 0), 0);
  $('lib-body').innerHTML = `
    <div class="flex flex-wrap gap-2 justify-end mb-3"><button class="btn btn-gold" onclick="importBooks()">📥 Excel’dan import</button><button class="btn btn-soft" onclick="addCopies()">🏷 Kitob kirimi</button><button class="btn btn-soft" onclick="go('books');setTimeout(()=>editBook(),400)">＋ Yangi kitob</button></div>
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      ${stat('📚', 'Nomlar', (books || []).length)}${stat('📗', 'Bosma nusxalar', copies)}
      ${stat('📤', 'Qo‘lda', Object.values(busy).reduce((a, b) => a + b, 0))}${stat('💻', 'Elektron (PDF/audio)', (books || []).filter(b => b.pdf_path || b.pdf_file_id || b.audio_path || b.audio_file_id).length)}
    </div>
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th>Kitob</th><th>ISBN · UDK · BBK</th><th>Javon</th><th>Nusxa</th><th>Bo‘sh</th><th></th></tr></thead><tbody>
    ${(books || []).map(b => { const free = Math.max(0, (b.copies || 0) - (busy[b.id] || 0)); return `<tr>
      <td><b>${esc(b.title)}</b><div class="text-[11px] text-slate-500">${esc(b.author || '')}${b.publisher ? ' · ' + esc(b.publisher) : ''}${b.pub_year ? ', ' + b.pub_year : ''}</div>
        <div class="flex flex-wrap gap-1 mt-1">${(b.sections || []).map(k => `<span class="badge bg-indigo-50 text-indigo-700 text-[10px]">${esc(catLabel(k))}</span>`).join('')}</div></td>
      <td class="text-xs font-mono">${esc([b.isbn, b.udk, b.bbk].filter(Boolean).join(' · ') || '—')}</td><td class="text-xs">${esc(b.shelf || '—')}</td>
      <td><div class="flex items-center gap-1"><button class="btn btn-soft btn-sm" onclick="setCopies(${b.id}, ${(b.copies || 0) - 1})">−</button><b class="w-6 text-center">${b.copies || 0}</b><button class="btn btn-soft btn-sm" onclick="setCopies(${b.id}, ${(b.copies || 0) + 1})">＋</button></div></td>
      <td>${b.copies ? `<span class="badge ${free ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}">${free}</span>` : '—'}</td>
      <td class="whitespace-nowrap"><button class="btn btn-soft btn-sm" onclick="issueLoan(${b.id})">📤</button><button class="btn btn-soft btn-sm" onclick="go('books');setTimeout(()=>editBook(${b.id}),400)">✏️</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="text-center text-slate-400 py-6">Fond bo‘sh</td></tr>'}
    </tbody></table></div>`;
}
window.setCopies = async (id, n) => { if (n < 0) return; const { error } = await sb.from('ka_books').update({ copies: n }).eq('id', id); if (chk(error)) render(); };

async function libReport() {
  const m = S.libMonth || new Date().toISOString().slice(0, 7), yearly = S.libPeriod === 'year';
  const from = yearly ? new Date(m.slice(0, 4) + '-01-01T00:00:00') : new Date(m + '-01T00:00:00'), to = new Date(from);
  if (yearly) to.setFullYear(to.getFullYear() + 1); else to.setMonth(to.getMonth() + 1);
  const { data: r, error } = await sb.rpc('ka_library_report', { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) { $('lib-body').innerHTML = `<div class="card text-rose-600">${esc(error.message)}</div>`; return; }
  S.cache.libReport = { m, r };
  const secName = { milliy: '🇺🇿 Milliy harakat', yosh: '🏆 Yosh kitobxon', jadid: '📜 Jadidlar izidan', oila: '👨‍👩‍👧 Oila tanlovi', sertifikat: '🎓 Milliy sertifikat', attest: '👩‍🏫 Attestatsiya' };
  $('lib-body').innerHTML = `
    <div class="flex flex-wrap gap-2 items-center mb-4"><div class="seg"><button class="${yearly ? '' : 'on'}" onclick="S.libPeriod='month';render()">Oylik</button><button class="${yearly ? 'on' : ''}" onclick="S.libPeriod='year';render()">Yillik</button></div>
      <input type="month" class="inp w-44" value="${m}" onchange="S.libMonth=this.value;render()"><button class="btn btn-soft" onclick="exportLibReport()">⬇️ Excel</button><button class="btn btn-gold" onclick="printLibReport()">🖨 Rasmiy hisobot</button></div>
    <h3 class="font-black text-slate-500 text-xs uppercase tracking-widest mb-2">👣 Kitobxonlarga xizmat</h3>
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      ${stat('👣', 'Tashriflar', r.visits)}${stat('🎪', 'Tadbirlar', r.events)}${stat('👥', 'Tadbir qatnashchilari', r.events_audience)}${stat('📌', 'Bron so‘rovlari', r.reservations)}
    </div>
    <h3 class="font-black text-slate-500 text-xs uppercase tracking-widest mb-2">📚 Kitob berish va fond</h3>
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      ${stat('📤', 'Berilgan kitoblar', r.issued)}${stat('📥', 'Qaytarilgan', r.returned)}${stat('👥', 'Kitobxonlar (bosma)', r.readers)}${stat('🔴', 'Qarzdorlar (hozir)', r.overdue, r.overdue ? 'text-rose-600' : '')}
      ${stat('🆕', 'Yangi a’zolar', r.new_members)}${stat('⚡', 'Faol a’zolar', r.active_members)}${stat('💻', 'Elektron yuklab olish', r.opens)}${stat('🎓', 'Yakunlangan kitoblar', r.completions)}
      ${stat('📚', 'Fond: nomlar', r.fund_titles)}${stat('📗', 'Fond: nusxalar', r.fund_copies)}${stat('💾', 'Elektron nomlar', r.e_titles)}${stat('👨‍👩‍👧', '1+3: ulangan ota-onalar', r.parents)}
      ${stat('🏷', 'Kirim (nusxa)', r.acquired)}${stat('💰', 'Kirim summasi', Number(r.acquired_sum || 0).toLocaleString('uz-UZ'))}${stat('🗑', 'Hisobdan chiqarilgan', r.written_off)}${stat('❓', 'Yo‘qolgan (jami)', r.lost, r.lost ? 'text-rose-600' : '')}
    </div>
    <div class="grid lg:grid-cols-3 gap-4 mt-4">
      <div class="card"><h3 class="font-black mb-3">👣 Tashriflar toifasi</h3>${Object.entries(VKIND).map(([k, [i, l]]) => { const n = Number(r.visits_by_kind?.[k] || 0), pc = r.visits ? Math.round(n * 100 / r.visits) : 0; return `<div class="text-sm py-1"><div class="flex justify-between"><span>${i} ${l}</span><b>${n}</b></div><div class="bar"><i style="width:${pc}%"></i></div></div>`; }).join('')}</div>
      <div class="card"><h3 class="font-black mb-3">🎯 Tashrif maqsadi</h3>${Object.entries(VPURP).map(([k, l]) => { const n = Number(r.visits_by_purpose?.[k] || 0), pc = r.visits ? Math.round(n * 100 / r.visits) : 0; return `<div class="text-sm py-1"><div class="flex justify-between"><span>${l}</span><b>${n}</b></div><div class="bar"><i style="width:${pc}%"></i></div></div>`; }).join('')}</div>
      <div class="card"><h3 class="font-black mb-3">🏅 Faol kitobxonlar</h3>${(r.top_readers || []).map((x, i) => `<div class="flex justify-between text-sm py-1 border-b border-slate-100"><span>${i + 1}. ${esc(x.name)}</span><b>${x.n}</b></div>`).join('') || '<div class="text-slate-400 text-sm">Ma’lumot yo‘q</div>'}</div>
    </div>
    <div class="grid lg:grid-cols-2 gap-4 mt-4">
      <div class="card"><h3 class="font-black mb-3">🔥 Eng ko‘p o‘qilganlar</h3>${(r.top_books || []).map((b, i) => `<div class="flex justify-between text-sm py-1 border-b border-slate-100"><span>${i + 1}. ${esc(b.title)}</span><b>${b.n}</b></div>`).join('') || '<div class="text-slate-400 text-sm">Ma’lumot yo‘q</div>'}</div>
      <div class="card"><h3 class="font-black mb-3">🗂 Katalog bo‘yicha fond</h3>${Object.entries(r.by_section || {}).map(([k, n]) => `<div class="flex justify-between text-sm py-1 border-b border-slate-100"><span>${secName[k] || esc(k)}</span><b>${n}</b></div>`).join('') || '<div class="text-slate-400 text-sm">Kitoblarga bo‘lim belgilanmagan</div>'}</div>
    </div>`;
}
window.exportLibReport = async () => {
  await loadXlsx();
  const { m, r } = S.cache.libReport;
  const L = { issued: 'Berilgan kitoblar', returned: 'Qaytarilgan', readers: 'Kitobxonlar (bosma)', overdue: 'Qarzdorlar', new_members: 'Yangi a’zolar', active_members: 'Faol a’zolar', opens: 'Elektron yuklab olish', completions: 'Yakunlangan kitoblar', fund_titles: 'Fond: nomlar', fund_copies: 'Fond: nusxalar', e_titles: 'Elektron nomlar', parents: '1+3 ota-onalar', on_hand: 'Qo‘ldagi kitoblar' };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(Object.entries(L).map(([k, l]) => ({ "Ko‘rsatkich": l, Qiymat: r[k] }))), 'Hisobot');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((r.top_books || []).map(b => ({ Kitob: b.title, Soni: b.n }))), 'Top kitoblar');
  if (S.cache.loans?.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(S.cache.loans.map(l => ({ Kitob: l.book?.title, Kitobxon: l.member?.full_name || l.reader_name, Formulyar: l.member?.card_no || '', Berildi: fmtDay(l.issued_at), Muddat: fmtDay(l.due_at), Qaytdi: l.returned_at ? fmtDay(l.returned_at) : '' }))), 'Formulyar');
  XLSX.writeFile(wb, `Kutubxona_hisoboti_${S.libPeriod === 'year' ? m.slice(0, 4) : m}.xlsx`);
};
window.printLibReport = () => {
  const { m, r } = S.cache.libReport || {}; if (!r) return;
  const lib = S.settings.library || {}, yearly = S.libPeriod === 'year';
  const per = yearly ? `${m.slice(0, 4)}-yil` : new Date(m + '-01').toLocaleDateString('uz-UZ', { month: 'long', year: 'numeric' });
  const row = (n, l, v) => `<tr><td>${n}</td><td>${l}</td><td class="v">${v ?? 0}</td></tr>`;
  const kinds = o => Object.entries(o).map(([k, l]) => `${l}: <b>${(r.visits_by_kind || {})[k] || 0}</b>`).join(' · ');
  printHtml('Kutubxona hisoboti', `<style>h1{font-size:15pt;text-align:center;margin:0}h2{font-size:11pt;text-align:center;font-weight:400;margin:2mm 0 6mm}table{width:100%;border-collapse:collapse;font-size:10pt}td,th{border:1px solid #888;padding:1.6mm 2.5mm}td.v{text-align:right;font-weight:800;width:30mm}th{background:#eee}.sec td{background:#f3f0ff;font-weight:800}.sign{margin-top:14mm;display:flex;justify-content:space-between;font-size:10pt}</style>
    <h1>${esc(lib.name || 'Kutubxona')}</h1><h2>${esc(per)} faoliyati bo‘yicha statistik hisobot</h2>
    <table><tr><th>№</th><th>Ko‘rsatkich</th><th>Soni</th></tr>
    <tr class="sec"><td colspan="3">I. Kitobxonlarga xizmat ko‘rsatish</td></tr>
    ${row(1, 'Tashriflar soni', r.visits)}${row(2, 'Shundan: ' + Object.entries(VKIND).map(([k, [, l]]) => `${l.toLowerCase()} — ${(r.visits_by_kind || {})[k] || 0}`).join(', '), '')}
    ${row(3, 'Bosma kitob bergan kitobxonlar', r.readers)}${row(4, 'Yangi ro‘yxatga olingan kitobxonlar', r.new_members)}${row(5, 'Faol (botdan foydalangan) kitobxonlar', r.active_members)}
    <tr class="sec"><td colspan="3">II. Kitob berish</td></tr>
    ${row(6, 'Berilgan bosma kitoblar', r.issued)}${row(7, 'Qaytarilgan kitoblar', r.returned)}${row(8, 'Elektron (PDF/audio) foydalanish', r.opens)}${row(9, 'Muddati o‘tgan qarzdorlik (hisobot sanasida)', r.overdue)}${row(10, 'Bron so‘rovlari', r.reservations)}
    <tr class="sec"><td colspan="3">III. Fond</td></tr>
    ${row(11, 'Fond: nomlar', r.fund_titles)}${row(12, 'Fond: nusxalar', r.fund_copies)}${row(13, 'Kirim (nusxa)', r.acquired)}${row(14, 'Kirim summasi, so‘m', Number(r.acquired_sum || 0).toLocaleString('uz-UZ'))}${row(15, 'Hisobdan chiqarilgan', r.written_off)}${row(16, 'Elektron resurslar (nomlar)', r.e_titles)}
    <tr class="sec"><td colspan="3">IV. Ommaviy tadbirlar</td></tr>
    ${row(17, 'O‘tkazilgan tadbirlar', r.events)}${Object.entries(EKIND).filter(([k]) => (r.events_by_kind || {})[k]).map(([k, l], i) => row('17.' + (i + 1), l.replace(/^\S+ /, ''), r.events_by_kind[k])).join('')}${row(18, 'Tadbirlar qatnashchilari', r.events_audience)}
    <tr class="sec"><td colspan="3">V. Kitobxonlikni targ‘ib qilish</td></tr>
    ${row(19, 'Kitobni to‘liq o‘qib, test/taqriz topshirganlar', r.completions)}${row(20, '«1+3» loyihasiga ulangan ota-onalar', r.parents)}
    </table>
    <p style="font-size:9pt;margin-top:4mm"><b>Eng ko‘p o‘qilgan kitoblar:</b> ${(r.top_books || []).slice(0, 5).map(b => esc(b.title) + ' (' + b.n + ')').join(', ') || '—'}</p>
    <div class="sign"><span>Kutubxona rahbari: ____________________</span><span>Sana: ${new Date().toLocaleDateString('uz-UZ')}</span></div>`);
};

// =========================================================
// 🏛 Kutubxona tizimi: kafedra (bugun), inventar, bron, tadbirlar, formulyarlar
// =========================================================
const VKIND = { maktab: ['🎒', 'O‘quvchi'], talaba: ['🎓', 'Talaba'], kattalar: ['🧑', 'Kattalar'], bola: ['🧸', 'Maktabgacha'], boshqa: ['👤', 'Boshqa'] };
const VPURP = { kitob: '📚 Kitob olish', oqish_zali: '🪑 O‘qish zali', tadbir: '🎪 Tadbir', internet: '💻 Internet/elektron', maslahat: '💬 Ma’lumot/maslahat' };
const EKIND = { taqdimot: '📕 Kitob taqdimoti', uchrashuv: '🤝 Ijodkor bilan uchrashuv', davra: '🗣 Davra suhbati', kitobxonlik_soati: '⏰ Kitobxonlik soati', korgazma: '🖼 Kitob ko‘rgazmasi', tanlov: '🏆 Tanlov', boshqa: '✨ Boshqa' };
const CSRC = { 'sotib olish': '🛒 Sotib olish', sovga: '🎁 Sovg‘a', homiylik: '🤝 Homiylik', almashinuv: '🔁 Almashinuv', boshqa: 'Boshqa' };
const CST = { fond: ['📗 Fondda', 'bg-emerald-100 text-emerald-700'], berilgan: ['📤 Berilgan', 'bg-amber-100 text-amber-700'], yoqolgan: ['❓ Yo‘qolgan', 'bg-rose-100 text-rose-700'], chiqarilgan: ['🗑 Chiqarilgan', 'bg-slate-100 text-slate-500'] };
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const isoDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const cardNo = id => `F-${String(id).padStart(5, '0')}`;
async function loadQr() {
  if (window.qrcode) return;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
const qrSvg = (text, cell = 3) => { const q = window.qrcode(0, 'M'); q.addData(String(text)); q.make(); return q.createSvgTag({ cellSize: cell, margin: 0, scalable: true }); };

VIEWS.library = async () => {
  const tab = S.libTab || 'desk';
  const tabs = [['desk', '🏠 Kafedra'], ['loans', '📤 Berish / qaytarish'], ['res', '📌 Bron'], ['inv', '🏷 Inventar'], ['fond', '📚 Fond'], ['events', '🎪 Tadbirlar'], ['cards', '🪪 Formulyarlar'], ['report', '📊 Hisobot']];
  $('view').innerHTML = page('Kutubxona', 'Kitob berish, inventar daftari, tashriflar, tadbirlar va hisobotlar — bir joyda',
    `<button class="btn btn-soft" onclick="libInfo()">⚙️ Kutubxona ma’lumoti</button><button class="btn btn-gold" onclick="issueLoan()">＋ Kitob berish</button>`) +
    `<div class="seg mb-4">${tabs.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" onclick="S.libTab='${k}';render()">${l}${k === 'res' ? '<span id="res-badge"></span>' : ''}</button>`).join('')}</div><div id="lib-body"><div class="text-slate-400">⏳</div></div>`;
  sb.from('ka_reservations').select('id', { count: 'exact', head: true }).eq('status', 'new').then(({ count }) => { const b = $('res-badge'); if (b && count) b.innerHTML = ` <span class="badge bg-rose-500 text-white">${count}</span>`; });
  return ({ desk: libDesk, loans: libLoans, res: libRes, inv: libInv, fond: libFond, events: libEvents, cards: libCards, report: libReport }[tab] || libDesk)();
};

// ---------- 🏠 Kafedra: bugungi ish stoli ----------
async function libDesk() {
  const t0 = today0().toISOString(), day = isoDay();
  const [{ data: vis }, { count: issued }, { count: returned }, { data: over }, { data: res }, { data: evs }] = await Promise.all([
    sb.from('ka_visits').select('kind,purpose,cnt').eq('day', day),
    sb.from('ka_loans').select('id', { count: 'exact', head: true }).gte('issued_at', t0),
    sb.from('ka_loans').select('id', { count: 'exact', head: true }).gte('returned_at', t0),
    sb.from('ka_loans').select('id,due_at,member_id,reader_name,book:ka_books(title),member:ka_members(full_name,card_no)').is('returned_at', null).lt('due_at', new Date().toISOString()).order('due_at').limit(6),
    sb.from('ka_reservations').select('id,status,created_at,book:ka_books(title,shelf),member:ka_members(full_name,card_no,phone)').in('status', ['new', 'ready']).order('id').limit(8),
    sb.from('ka_events').select('id,title,kind,held_at,audience').gte('held_at', t0).order('held_at').limit(3)
  ]);
  const V = vis || [], vt = V.reduce((s, v) => s + v.cnt, 0);
  const byK = k => V.filter(v => v.kind === k).reduce((s, v) => s + v.cnt, 0);
  const lib = S.settings.library || {};
  const dname = new Date().toLocaleDateString('uz-UZ', { weekday: 'long', day: 'numeric', month: 'long' });
  $('lib-body').innerHTML = `
    <div class="lib-hero mb-4">
      <div class="flex flex-wrap items-start justify-between gap-4 relative z-10">
        <div><div class="text-xs font-black tracking-[.2em] text-amber-200 uppercase">${esc(dname)}</div>
          <div class="font-serif text-3xl font-black mt-1">${esc(lib.name || 'Kutubxona kafedrasi')}</div>
          <div class="text-sm text-indigo-100 mt-1">${lib.hours ? '🕘 ' + esc(lib.hours) : 'Bugungi ish — bir qarashda'}</div></div>
        <div class="grid grid-cols-4 gap-2 text-center">
          ${[['👣', vt, 'tashrif'], ['📤', issued || 0, 'berildi'], ['📥', returned || 0, 'qaytdi'], ['🔴', (over || []).length, 'qarzdor']].map(([i, n, l]) => `<div class="hero-num"><div class="text-2xl font-black">${n}</div><div class="text-[11px] text-indigo-100">${i} ${l}</div></div>`).join('')}
        </div>
      </div>
      <div class="desk-search relative z-10 mt-5">
        <span class="text-xl">🔎</span>
        <input id="desk-q" placeholder="Formulyar № (F-00012), inventar №, ISBN, kitob nomi yoki telefon…" autocomplete="off" onkeydown="if(event.key==='Enter')deskFind(this.value)">
        <button class="btn btn-gold" onclick="deskFind($('desk-q').value)">Topish</button>
        <button class="btn btn-soft" title="Kamera orqali QR / shtrix-kod" onclick="deskScan()">📷 Skaner</button>
      </div>
      <div id="desk-ctx" class="relative z-10"></div>
    </div>
    <div id="desk-res" class="mb-4"></div>
    <div class="grid lg:grid-cols-3 gap-4">
      <div class="card lg:col-span-2">
        <div class="flex items-center justify-between mb-3"><h3 class="font-black">👣 Tashrif hisobi — bir bosishda</h3><span class="text-xs text-slate-500">bugun: <b>${vt}</b></span></div>
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
          ${Object.entries(VKIND).map(([k, [ic, l]]) => `<button class="visit-btn" onclick="addVisit('${k}')"><span class="text-3xl">${ic}</span><b>${l}</b><span class="visit-n">${byK(k)}</span></button>`).join('')}
        </div>
        <div class="flex flex-wrap gap-2 mt-3 items-center text-xs"><span class="text-slate-500">Maqsad:</span>
          ${Object.entries(VPURP).map(([k, l]) => `<label class="chip"><input type="radio" name="vp" value="${k}" ${k === (S.vPurp || 'kitob') ? 'checked' : ''} onchange="S.vPurp=this.value" hidden>${l}</label>`).join('')}
          <button class="btn btn-soft btn-sm ml-auto" onclick="groupVisit()">👥 Guruh (sinf) tashrifi</button></div>
      </div>
      <div class="card">
        <h3 class="font-black mb-3">⚡ Tezkor amallar</h3>
        <div class="grid grid-cols-2 gap-2">
          <button class="quick-act" onclick="issueLoan()"><span>📤</span>Kitob berish</button>
          <button class="quick-act" onclick="quickReturn()"><span>📥</span>Qaytarish</button>
          <button class="quick-act" onclick="newReader()"><span>🪪</span>Yangi formulyar</button>
          <button class="quick-act" onclick="addCopies()"><span>🏷</span>Kitob kirim</button>
          <button class="quick-act" onclick="editEvent()"><span>🎪</span>Tadbir yozish</button>
          <button class="quick-act" onclick="S.libTab='report';render()"><span>📊</span>Hisobot</button>
        </div>
      </div>
      <div class="card">
        <div class="flex items-center justify-between mb-2"><h3 class="font-black">📌 Bron so‘rovlari</h3><a class="text-xs text-indigo-600 font-bold cursor-pointer" onclick="S.libTab='res';render()">Barchasi ›</a></div>
        ${(res || []).map(r => `<div class="flex items-center gap-2 py-2 border-b border-slate-100"><div class="flex-1 min-w-0"><div class="font-bold text-sm truncate">${esc(r.book?.title)}</div><div class="text-[11px] text-slate-500">${esc(r.member?.full_name)} · ${esc(r.member?.card_no || '')}${r.book?.shelf ? ' · 🗄 ' + esc(r.book.shelf) : ''}</div></div>
          ${r.status === 'new' ? `<button class="btn btn-green btn-sm" onclick="resAct(${r.id},'ready')">✅ Tayyor</button>` : `<span class="badge bg-sky-100 text-sky-700">kutmoqda</span>`}</div>`).join('') || '<div class="text-sm text-slate-400 py-3">Yangi bron yo‘q. Kitobxonlar botdagi «🏛 Kutubxona → 🔎 Qidirish» orqali bron qiladi.</div>'}
      </div>
      <div class="card">
        <div class="flex items-center justify-between mb-2"><h3 class="font-black">🔴 Muddati o‘tganlar</h3><a class="text-xs text-indigo-600 font-bold cursor-pointer" onclick="S.libTab='loans';render()">Barchasi ›</a></div>
        ${(over || []).map(l => `<div class="flex items-center gap-2 py-2 border-b border-slate-100"><div class="flex-1 min-w-0"><div class="font-bold text-sm truncate">${esc(l.book?.title)}</div><div class="text-[11px] text-slate-500">${esc(l.member?.full_name || l.reader_name)} · <span class="text-rose-600 font-bold">${Math.ceil((Date.now() - new Date(l.due_at)) / 864e5)} kun</span></div></div>
          ${l.member_id ? `<button class="btn btn-soft btn-sm" title="Botda eslatish" onclick="remindLoan(${l.id})">🔔</button>` : ''}</div>`).join('') || '<div class="text-sm text-emerald-600 py-3">🎉 Qarzdor yo‘q!</div>'}
      </div>
      <div class="card">
        <div class="flex items-center justify-between mb-2"><h3 class="font-black">🎪 Bugungi tadbirlar</h3><button class="btn btn-soft btn-sm" onclick="editEvent()">＋</button></div>
        ${(evs || []).map(e => `<div class="py-2 border-b border-slate-100"><div class="font-bold text-sm">${esc(e.title)}</div><div class="text-[11px] text-slate-500">${EKIND[e.kind] || ''} · ${fmt(e.held_at)} · 👥 ${e.audience}</div></div>`).join('') || '<div class="text-sm text-slate-400 py-3">Bugun tadbir yozilmagan.</div>'}
      </div>
    </div>`;
  if (S.desk?.member) deskShowMember(S.desk.member.id);
  setTimeout(() => $('desk-q')?.focus(), 50);
}

window.addVisit = async (kind, cnt = 1) => {
  const { error } = await sb.from('ka_visits').insert({ kind, cnt, purpose: S.vPurp || 'kitob', day: isoDay() });
  if (chk(error, `${VKIND[kind][0]} +${cnt} tashrif`)) { if (S.libTab === 'desk' || !S.libTab) libDesk(); }
};
window.groupVisit = () => modal(`<h2 class="font-serif text-2xl font-black mb-4">👥 Guruh tashrifi</h2>
  <div class="grid gap-3"><label class="f">Toifa<select id="gv-kind" class="inp">${Object.entries(VKIND).map(([k, [i, l]]) => `<option value="${k}">${i} ${l}</option>`).join('')}</select></label>
  <label class="f">Soni<input id="gv-n" type="number" min="1" max="1000" value="25" class="inp"></label>
  <label class="f">Maqsad<select id="gv-p" class="inp">${Object.entries(VPURP).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
  <button class="btn btn-gold" onclick="S.vPurp=$('gv-p').value;closeModal();addVisit($('gv-kind').value, Math.max(1, Math.min(1000, Number($('gv-n').value)||1)))">Saqlash</button></div>`);

// ---------- Aqlli qidiruv: formulyar / inventar / ISBN / nom ----------
window.deskFind = async raw => {
  const q = String(raw || '').trim();
  if (!q) return;
  const box = $('desk-res'); box.innerHTML = '<div class="card text-slate-400">⏳ Qidirilmoqda…</div>';
  const term = q.replace(/[%,()]/g, ' ');
  // 1) Formulyar raqami
  if (/^F-?\d+$/i.test(q)) {
    const no = cardNo(q.replace(/\D/g, ''));
    const { data: m } = await sb.from('ka_members').select('id').or(`card_no.eq.${no},id.eq.${Number(q.replace(/\D/g, ''))}`).limit(1).maybeSingle();
    if (m) { box.innerHTML = ''; return deskShowMember(m.id); }
  }
  // 2) Inventar raqami
  const { data: cp } = await sb.from('ka_copies').select('id,inv_no,status,book_id,book:ka_books(id,title,author,shelf)').eq('inv_no', q).maybeSingle();
  if (cp) return deskShowCopy(cp);
  // 3) ISBN
  const digits = q.replace(/[^0-9Xx]/g, '');
  let books = [];
  if (digits.length >= 10) {
    const { data } = await sb.from('ka_books').select('id,title,author,isbn,shelf,copies').or(`isbn.eq.${q},isbn.eq.${digits}`).limit(5);
    books = data || [];
  }
  // 4) Telefon / ism → kitobxon
  const [{ data: mem }, { data: bk }] = await Promise.all([
    sb.from('ka_members').select('id,full_name,phone,card_no,age,grade').or(`full_name.ilike.%${term}%,phone.ilike.%${term.replace(/\D/g, '') || term}%`).limit(6),
    books.length ? { data: [] } : sb.from('ka_books').select('id,title,author,isbn,shelf,copies').or(`title.ilike.%${term}%,author.ilike.%${term}%`).limit(8)
  ]);
  books = books.concat(bk || []);
  if ((mem || []).length === 1 && !books.length) { box.innerHTML = ''; return deskShowMember(mem[0].id); }
  if (!(mem || []).length && !books.length) { box.innerHTML = `<div class="card text-slate-500">«${esc(q)}» bo‘yicha hech narsa topilmadi. <button class="btn btn-soft btn-sm ml-2" onclick="newReader('${esc(q)}')">🪪 Yangi kitobxon</button></div>`; return; }
  box.innerHTML = `<div class="grid lg:grid-cols-2 gap-4">
    ${(mem || []).length ? `<div class="card"><h3 class="font-black mb-2">👤 Kitobxonlar</h3>${mem.map(m => `<div class="flex items-center gap-3 py-2 border-b border-slate-100 cursor-pointer hover:bg-indigo-50 rounded-xl px-2" onclick="$('desk-res').innerHTML='';deskShowMember(${m.id})">
      <div class="avatar">${esc((m.full_name || '?').split(' ').map(x => x[0]).slice(0, 2).join(''))}</div><div class="flex-1"><b>${esc(m.full_name)}</b><div class="text-[11px] text-slate-500">${esc(m.card_no || '—')} · ${esc(m.phone || '')}</div></div><span class="text-indigo-500">›</span></div>`).join('')}</div>` : ''}
    ${books.length ? `<div class="card"><h3 class="font-black mb-2">📚 Kitoblar</h3>${books.map(b => `<div class="flex items-center gap-3 py-2 border-b border-slate-100"><div class="flex-1"><b>${esc(b.title)}</b><div class="text-[11px] text-slate-500">${esc(b.author || '')}${b.shelf ? ' · 🗄 ' + esc(b.shelf) : ''} · ${b.copies || 0} nusxa</div></div>
      <button class="btn btn-soft btn-sm" onclick="deskIssueBook(${b.id})">📤 Berish</button><button class="btn btn-soft btn-sm" onclick="addCopies(${b.id})">🏷</button></div>`).join('')}</div>` : ''}
  </div>`;
};

async function deskShowMember(id) {
  const [{ data: m }, { data: loans }, { data: res }] = await Promise.all([
    sb.from('ka_members').select('id,full_name,phone,card_no,age,grade,school,city,chat_id,created_at').eq('id', id).single(),
    sb.from('ka_loans').select('id,issued_at,due_at,returned_at,inv_no,book:ka_books(title)').eq('member_id', id).order('id', { ascending: false }).limit(50),
    sb.from('ka_reservations').select('id,status,book_id,book:ka_books(title)').eq('member_id', id).in('status', ['new', 'ready'])
  ]);
  if (!m) return;
  if (!m.card_no) { m.card_no = cardNo(m.id); await sb.from('ka_members').update({ card_no: m.card_no }).eq('id', m.id); }
  S.desk = { member: m };
  const open = (loans || []).filter(l => !l.returned_at), now = Date.now();
  $('desk-ctx').innerHTML = `<div class="desk-reader mt-4">
    <div class="flex flex-wrap items-center gap-4">
      <div class="avatar avatar-lg">${esc((m.full_name || '?').split(' ').map(x => x[0]).slice(0, 2).join(''))}</div>
      <div class="flex-1 min-w-[180px]"><div class="text-xs font-bold text-indigo-500">🪪 FORMULYAR ${esc(m.card_no)}</div><div class="text-xl font-black">${esc(m.full_name)}</div>
        <div class="text-xs text-slate-500">${esc(m.phone || '')}${m.grade ? ` · ${m.grade}-sinf` : m.age ? ` · ${m.age} yosh` : ''}${m.school ? ' · ' + esc(m.school) : ''}${m.chat_id ? ' · ✈️ botda' : ''}</div></div>
      <div class="text-center px-3"><div class="text-2xl font-black">${(loans || []).length}</div><div class="text-[11px] text-slate-500">jami olgan</div></div>
      <div class="text-center px-3"><div class="text-2xl font-black ${open.some(l => new Date(l.due_at) < now) ? 'text-rose-600' : ''}">${open.length}</div><div class="text-[11px] text-slate-500">qo‘lida</div></div>
      <div class="flex gap-2"><button class="btn btn-gold" onclick="issueLoan(null, ${m.id})">📤 Kitob berish</button><button class="btn btn-soft" onclick="addVisit('${m.grade ? 'maktab' : 'kattalar'}')">👣 Tashrif</button><button class="btn btn-soft" onclick="printCards([${m.id}])">🖨 Karta</button><button class="btn btn-soft" onclick="S.desk=null;$('desk-ctx').innerHTML=''">✕</button></div>
    </div>
    ${open.length ? `<div class="mt-3 grid sm:grid-cols-2 gap-2">${open.map(l => { const late = new Date(l.due_at) < now; return `<div class="desk-loan ${late ? 'late' : ''}"><div class="flex-1 min-w-0"><b class="truncate block">${esc(l.book?.title)}</b><span class="text-[11px]">${l.inv_no ? 'inv. ' + esc(l.inv_no) + ' · ' : ''}${late ? `🔴 ${Math.ceil((now - new Date(l.due_at)) / 864e5)} kun kechikdi` : `${fmtDay(l.due_at)} gacha`}</span></div>
      <button class="btn btn-green btn-sm" onclick="deskReturn(${l.id})">📥 Qaytdi</button><button class="btn btn-soft btn-sm" title="+7 kun" onclick="deskExtend(${l.id}, '${l.due_at}')">⏩</button></div>`; }).join('')}</div>` : ''}
    ${(res || []).length ? `<div class="mt-3 text-sm">📌 Bron: ${res.map(r => `<span class="badge bg-sky-100 text-sky-700 mr-1">${esc(r.book?.title)}</span><button class="btn btn-soft btn-sm mr-2" onclick="deskIssueBook(${r.book_id}, ${r.id})">📤 Berish</button>`).join('')}</div>` : ''}
    <div class="text-[11px] text-slate-500 mt-3">💡 Endi kitobning inventar raqamini yoki ISBN’ini yozing/skanerlang — kitob shu kitobxonga beriladi.</div>
  </div>`;
}
async function deskShowCopy(cp) {
  const box = $('desk-res');
  if (cp.status === 'berilgan') {
    const { data: l } = await sb.from('ka_loans').select('id,due_at,member_id,reader_name,member:ka_members(full_name,card_no)').eq('copy_id', cp.id).is('returned_at', null).maybeSingle();
    if (l) {
      box.innerHTML = `<div class="card flex flex-wrap items-center gap-3"><div class="text-3xl">📥</div><div class="flex-1"><b>${esc(cp.book?.title)}</b> · inv. ${esc(cp.inv_no)}<div class="text-xs text-slate-500">Kimda: ${esc(l.member?.full_name || l.reader_name)} ${esc(l.member?.card_no || '')} · muddat ${fmtDay(l.due_at)}</div></div>
        <button class="btn btn-green" onclick="deskReturn(${l.id})">📥 Qaytarib olish</button></div>`;
      return;
    }
  }
  if (cp.status !== 'fond' && cp.status !== 'berilgan') { box.innerHTML = `<div class="card">${esc(cp.book?.title)} · inv. ${esc(cp.inv_no)} — <span class="badge ${CST[cp.status][1]}">${CST[cp.status][0]}</span></div>`; return; }
  if (S.desk?.member) return deskIssue(cp.book_id, cp);
  box.innerHTML = `<div class="card flex flex-wrap items-center gap-3"><div class="text-3xl">📗</div><div class="flex-1"><b>${esc(cp.book?.title)}</b> · inv. ${esc(cp.inv_no)}<div class="text-xs text-slate-500">Fondda${cp.book?.shelf ? ' · 🗄 ' + esc(cp.book.shelf) : ''}</div></div>
    <button class="btn btn-gold" onclick="issueLoan(${cp.book_id}, null, '${esc(cp.inv_no)}')">📤 Berish</button></div>`;
}
window.deskIssueBook = async (bookId, resId) => {
  if (!S.desk?.member) return issueLoan(bookId);
  const { data: cps } = await sb.from('ka_copies').select('id,inv_no').eq('book_id', bookId).eq('status', 'fond').order('inv_no').limit(1);
  return deskIssue(bookId, cps?.[0] || null, resId);
};
async function deskIssue(bookId, cp, resId) {
  const m = S.desk.member;
  const days = Number(S.settings.library?.loanDays) || 14;
  const { error } = await sb.from('ka_loans').insert({ book_id: bookId, member_id: m.id, copy_id: cp?.id || null, inv_no: cp?.inv_no || null, due_at: new Date(Date.now() + days * 864e5).toISOString() });
  if (!chk(error, `📤 Berildi: ${days} kunga`)) return;
  if (resId) await sb.from('ka_reservations').update({ status: 'done', closed_at: new Date().toISOString() }).eq('id', resId);
  else await sb.from('ka_reservations').update({ status: 'done', closed_at: new Date().toISOString() }).eq('member_id', m.id).eq('book_id', bookId).in('status', ['new', 'ready']);
  $('desk-res').innerHTML = ''; $('desk-q').value = '';
  deskShowMember(m.id);
}
window.deskReturn = async id => {
  const { error } = await sb.from('ka_loans').update({ returned_at: new Date().toISOString() }).eq('id', id);
  if (!chk(error, '📥 Qaytarib olindi')) return;
  $('desk-res').innerHTML = '';
  if (S.desk?.member) deskShowMember(S.desk.member.id);
};
window.deskExtend = async (id, due) => {
  const { error } = await sb.from('ka_loans').update({ due_at: new Date(Math.max(Date.now(), new Date(due).getTime()) + 7 * 864e5).toISOString(), reminded_at: null }).eq('id', id);
  if (chk(error, 'Muddat +7 kun')) deskShowMember(S.desk.member.id);
};
window.quickReturn = () => modal(`<h2 class="font-serif text-2xl font-black mb-2">📥 Kitobni qaytarish</h2><p class="text-sm text-slate-500 mb-4">Inventar raqamini yozing yoki kitobxon formulyarini toping.</p>
  <div class="flex gap-2"><input id="qr-inv" class="inp" placeholder="Inventar № yoki F-00012" onkeydown="if(event.key==='Enter'){closeModal();deskFind(this.value)}"><button class="btn btn-gold" onclick="closeModal();deskFind($('qr-inv').value)">Topish</button></div>`) || setTimeout(() => $('qr-inv')?.focus(), 50);

// ---------- 📷 Kamera skaneri (QR + shtrix-kod) ----------
window.deskScan = async () => {
  if (!('BarcodeDetector' in window)) return toast('Bu brauzer kamerani skaner qilolmaydi — Chrome (Android) yoki USB-skanerdan foydalaning. USB-skaner qidiruv maydoniga avtomatik yozadi.', false);
  modal(`<h2 class="font-serif text-2xl font-black mb-3">📷 Skaner</h2><div class="relative rounded-2xl overflow-hidden bg-black"><video id="scan-v" playsinline muted class="w-full"></video><div class="scan-frame"></div></div><p class="text-xs text-slate-500 mt-2">Formulyar kartasidagi QR, kitob yorlig‘idagi QR yoki ISBN shtrix-kodini kameraga tuting.</p>`);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch (e) { closeModal(); return toast('Kameraga ruxsat berilmadi', false); }
  const v = $('scan-v'); v.srcObject = stream; await v.play();
  const det = new BarcodeDetector({ formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39'] });
  const stop = () => stream.getTracks().forEach(t => t.stop());
  const loop = async () => {
    if ($('modal').classList.contains('hidden') || !$('scan-v')) return stop();
    try {
      const r = await det.detect(v);
      if (r.length) { stop(); closeModal(); navigator.vibrate?.(80); const val = r[0].rawValue; $('desk-q').value = val; return deskFind(val); }
    } catch (e) { /* */ }
    requestAnimationFrame(loop);
  };
  loop();
};

// ---------- 📌 Bron ----------
async function libRes() {
  const { data } = await sb.from('ka_reservations').select('*, book:ka_books(id,title,author,shelf,copies), member:ka_members(full_name,card_no,phone)').order('id', { ascending: false }).limit(200);
  const R = data || [];
  const ST = { new: ['🆕 Yangi', 'bg-rose-100 text-rose-700'], ready: ['✅ Tayyor — kutmoqda', 'bg-sky-100 text-sky-700'], done: ['📤 Berildi', 'bg-emerald-100 text-emerald-700'], cancelled: ['✖ Bekor', 'bg-slate-100 text-slate-500'] };
  $('lib-body').innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">${stat('🆕', 'Yangi', R.filter(r => r.status === 'new').length, 'text-rose-600')}${stat('✅', 'Tayyor', R.filter(r => r.status === 'ready').length)}${stat('📤', 'Berildi', R.filter(r => r.status === 'done').length)}${stat('📌', 'Jami', R.length)}</div>
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th>Kitob</th><th>Kitobxon</th><th>Sana</th><th>Holat</th><th></th></tr></thead><tbody>
    ${R.map(r => `<tr><td><b>${esc(r.book?.title)}</b><div class="text-[11px] text-slate-500">${esc(r.book?.author || '')}${r.book?.shelf ? ' · 🗄 ' + esc(r.book.shelf) : ''}</div></td>
      <td>${esc(r.member?.full_name)}<div class="text-[11px] text-slate-500">${esc(r.member?.card_no || '')} · ${esc(r.member?.phone || '')}</div></td><td class="text-xs">${fmt(r.created_at)}</td>
      <td><span class="badge ${ST[r.status][1]}">${ST[r.status][0]}</span></td>
      <td class="whitespace-nowrap text-right">${r.status === 'new' ? `<button class="btn btn-green btn-sm" onclick="resAct(${r.id},'ready')">✅ Tayyor (botga xabar)</button>` : ''}
        ${['new', 'ready'].includes(r.status) ? `<button class="btn btn-soft btn-sm" onclick="S.libTab='desk';S.desk={member:{id:${r.member_id}}};render()">📤 Berish</button><button class="btn btn-soft btn-sm" onclick="resAct(${r.id},'cancelled')">✖</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="text-center text-slate-400 py-8">Hali bron yo‘q. Kitobxonlar botda kitob qidirib «📌 Band qilish» tugmasini bosadi.</td></tr>'}
    </tbody></table></div>`;
}
window.resAct = async (id, status) => {
  const r = await fn('res_status', { id, status });
  if (!r.ok) return toast(r.error, false);
  toast(status === 'ready' ? '✅ Kitobxonga botda xabar yuborildi' : 'Bekor qilindi');
  render();
};

// ---------- 🏷 Inventar daftari ----------
async function libInv() {
  const f = S.invF || {};
  let q = sb.from('ka_copies').select('*, book:ka_books(title,author,udk,bbk)').order('id', { ascending: false }).limit(500);
  if (f.st) q = q.eq('status', f.st);
  const [{ data }, { data: stc }] = await Promise.all([q, sb.from('ka_copies').select('status,price')]);
  let C = data || [];
  if (f.q) { const t = f.q.toLowerCase(); C = C.filter(c => c.inv_no.toLowerCase().includes(t) || (c.book?.title || '').toLowerCase().includes(t)); }
  const all = stc || [], cnt = s => all.filter(c => c.status === s).length;
  const sum = all.filter(c => ['fond', 'berilgan'].includes(c.status)).reduce((s, c) => s + Number(c.price || 0), 0);
  S.cache.copies = C;
  $('lib-body').innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">${stat('🏷', 'Inventardagi nusxalar', cnt('fond') + cnt('berilgan'))}${stat('📗', 'Fondda', cnt('fond'))}${stat('📤', 'Berilgan', cnt('berilgan'))}${stat('❓', 'Yo‘qolgan', cnt('yoqolgan'), cnt('yoqolgan') ? 'text-rose-600' : '')}${stat('💰', 'Fond qiymati', sum.toLocaleString('uz-UZ') + ' so‘m')}</div>
    <div class="card mb-4 flex flex-wrap gap-2 items-center">
      <input class="inp w-64" placeholder="🔎 Inv. № yoki nom" value="${esc(f.q || '')}" onchange="S.invF={...S.invF,q:this.value};render()">
      <select class="inp w-44" onchange="S.invF={...S.invF,st:this.value};render()"><option value="">Barcha holat</option>${Object.entries(CST).map(([k, [l]]) => `<option value="${k}" ${f.st === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div class="ml-auto flex gap-2 flex-wrap"><button class="btn btn-gold" onclick="addCopies()">＋ Kirim (nusxa qo‘shish)</button><button class="btn btn-soft" onclick="printLabels()">🖨 Yorliqlar (QR)</button><button class="btn btn-soft" onclick="exportInv()">⬇️ Inventar daftari (Excel)</button></div>
    </div>
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th><input type="checkbox" onchange="document.querySelectorAll('.cp-sel').forEach(x=>x.checked=this.checked)"></th><th>Inv. №</th><th>Kitob</th><th>Kirim</th><th>Manba · akt</th><th>Narx</th><th>Holat</th><th></th></tr></thead><tbody>
    ${C.map(c => `<tr><td><input type="checkbox" class="cp-sel" value="${c.id}"></td><td class="font-mono font-black">${esc(c.inv_no)}</td><td><b>${esc(c.book?.title)}</b><div class="text-[11px] text-slate-500">${esc(c.book?.author || '')}</div></td>
      <td class="text-xs">${fmtDay(c.acquired_at)}</td><td class="text-xs">${CSRC[c.source] || esc(c.source)}${c.act_no ? ' · №' + esc(c.act_no) : ''}</td><td class="text-xs">${c.price ? Number(c.price).toLocaleString('uz-UZ') : '—'}</td>
      <td><span class="badge ${CST[c.status][1]}">${CST[c.status][0]}</span>${c.written_off_at ? `<div class="text-[10px] text-slate-400">${fmtDay(c.written_off_at)}</div>` : ''}</td>
      <td class="whitespace-nowrap">${c.status === 'fond' ? `<button class="btn btn-soft btn-sm" onclick="copyStatus(${c.id},'yoqolgan')" title="Yo‘qolgan">❓</button><button class="btn btn-soft btn-sm" onclick="copyStatus(${c.id},'chiqarilgan')" title="Hisobdan chiqarish">🗑</button>` : c.status === 'yoqolgan' || c.status === 'chiqarilgan' ? `<button class="btn btn-soft btn-sm" onclick="copyStatus(${c.id},'fond')" title="Fondga qaytarish">↩️</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="text-center text-slate-400 py-8">Inventar bo‘sh. «＋ Kirim» bilan kitob nusxalarini kiriting — inventar raqamlari avtomatik beriladi.</td></tr>'}
    </tbody></table></div>`;
}
window.addCopies = async bookId => {
  const [{ data: books }, { data: next }] = await Promise.all([sb.from('ka_books').select('id,title,author').order('title'), sb.rpc('ka_next_inv')]);
  S.cache.lb = books || [];
  modal(`<h2 class="font-serif text-2xl font-black mb-1">🏷 Kitob kirimi</h2><p class="text-sm text-slate-500 mb-4">Har bir nusxaga inventar raqami beriladi va yorliq (QR) chop etiladi.</p>
    <div class="grid gap-3">
      <label class="f">Kitob *<input id="ac-book" class="inp" list="ac-books" placeholder="Nomini yozing…" value="${bookId ? esc(S.cache.lb.find(b => b.id === bookId)?.title || '') : ''}"><datalist id="ac-books">${S.cache.lb.map(b => `<option value="${esc(b.title)}">${esc(b.author || '')}</option>`).join('')}</datalist></label>
      <div class="text-[11px] text-slate-500 -mt-2">Kitob ro‘yxatda bo‘lmasa — avval «Kitoblar» bo‘limida qo‘shing yoki «Fond → Excel’dan import».</div>
      <div class="grid grid-cols-3 gap-2"><label class="f">Nusxa soni<input id="ac-n" type="number" min="1" max="200" value="1" class="inp"></label><label class="f">Birinchi inv. №<input id="ac-from" class="inp" value="${next || 1}"></label><label class="f">Narxi (1 dona)<input id="ac-price" type="number" min="0" class="inp" placeholder="so‘m"></label></div>
      <div class="grid grid-cols-3 gap-2"><label class="f">Manba<select id="ac-src" class="inp">${Object.entries(CSRC).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label><label class="f">Akt / yuk xati №<input id="ac-act" class="inp"></label><label class="f">Sana<input id="ac-date" type="date" class="inp" value="${isoDay()}"></label></div>
      <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="ac-print" checked> Saqlangach yorliqlarni chop etish</label>
      <button class="btn btn-gold" onclick="saveCopies()">💾 Inventarga kiritish</button>
    </div>`);
};
window.saveCopies = async () => {
  const b = S.cache.lb.find(x => x.title === $('ac-book').value.trim());
  if (!b) return toast('Kitobni ro‘yxatdan tanlang', false);
  const n = Math.max(1, Math.min(200, Number($('ac-n').value) || 1)), from = $('ac-from').value.trim();
  const num = /^\d+$/.test(from);
  const rows = Array.from({ length: n }, (_, i) => ({ book_id: b.id, inv_no: num ? String(Number(from) + i) : (n > 1 ? `${from}-${i + 1}` : from), source: $('ac-src').value, act_no: $('ac-act').value.trim() || null, price: Number($('ac-price').value) || null, acquired_at: $('ac-date').value || isoDay() }));
  const { data, error } = await sb.from('ka_copies').insert(rows).select('id');
  if (!chk(error, `🏷 ${n} ta nusxa inventarga kiritildi`)) return;
  closeModal();
  if ($('ac-print')?.checked !== false) printLabels((data || []).map(x => x.id));
  render();
};
window.copyStatus = async (id, status) => {
  if (status !== 'fond' && !confirm(status === 'yoqolgan' ? 'Nusxa yo‘qolgan deb belgilansinmi?' : 'Nusxa hisobdan chiqarilsinmi (eskirgan/yaroqsiz)?')) return;
  const { error } = await sb.from('ka_copies').update({ status, written_off_at: status === 'chiqarilgan' ? isoDay() : null }).eq('id', id);
  if (chk(error, 'Saqlandi')) render();
};
window.printLabels = async ids => {
  ids = ids || [...document.querySelectorAll('.cp-sel:checked')].map(x => Number(x.value));
  if (!ids.length) return toast('Yorliq uchun nusxalarni belgilang', false);
  await loadQr();
  const { data } = await sb.from('ka_copies').select('inv_no,book:ka_books(title,author,shelf,udk,bbk)').in('id', ids).order('inv_no');
  const lib = S.settings.library?.name || 'Kitobxonlik Akademiyasi';
  printHtml('Yorliqlar', `<div class="labels">${(data || []).map(c => `<div class="label">${qrSvg(c.inv_no, 2)}<div><div class="lt">${esc(lib)}</div><b>${esc(c.book?.title || '')}</b><div>${esc(c.book?.author || '')}</div><div class="inv">inv. № ${esc(c.inv_no)}</div><div class="sm">${esc([c.book?.bbk, c.book?.udk, c.book?.shelf].filter(Boolean).join(' · '))}</div></div></div>`).join('')}</div>`);
};
window.exportInv = async () => {
  await loadXlsx();
  const { data } = await sb.from('ka_copies').select('*, book:ka_books(title,author,publisher,pub_year,isbn,udk,bbk)').order('id');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((data || []).map((c, i) => ({ '№': i + 1, 'Kirim sanasi': fmtDay(c.acquired_at), 'Inv. №': c.inv_no, 'Muallif': c.book?.author || '', 'Nomi': c.book?.title || '', 'Nashriyot, yil': [c.book?.publisher, c.book?.pub_year].filter(Boolean).join(', '), ISBN: c.book?.isbn || '', 'UDK': c.book?.udk || '', 'BBK': c.book?.bbk || '', 'Manba': CSRC[c.source] || c.source, 'Akt №': c.act_no || '', 'Narxi': c.price || '', 'Holat': CST[c.status][0], 'Chiqarilgan': c.written_off_at ? fmtDay(c.written_off_at) : '' }))), 'Inventar daftari');
  XLSX.writeFile(wb, `Inventar_daftari_${isoDay()}.xlsx`);
};

// ---------- 📚 Fond: Excel'dan import ----------
window.importBooks = () => modal(`<h2 class="font-serif text-2xl font-black mb-1">📥 Excel’dan fond importi</h2>
  <p class="text-sm text-slate-500 mb-3">Ustunlar (1-qator sarlavha): <b>Nomi</b>, Muallif, ISBN, UDK, BBK, Nashriyot, Yil, Javon, Nusxa, Inv (birinchi inv. №), Narx, Bo‘lim. Faqat «Nomi» majburiy.</p>
  <div class="flex gap-2 mb-3"><input type="file" id="imp-f" accept=".xlsx,.xls,.csv" class="inp"><button class="btn btn-soft" onclick="importTemplate()">⬇️ Namuna</button></div>
  <div id="imp-prev" class="text-sm text-slate-500"></div>
  <button class="btn btn-gold mt-3 hidden" id="imp-go" onclick="importRun()">📥 Import qilish</button>`) || setTimeout(() => { const f = $('imp-f'); if (f) f.onchange = importParse; }, 30);
window.importTemplate = async () => {
  await loadXlsx();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{ Nomi: 'O‘tkan kunlar', Muallif: 'Abdulla Qodiriy', ISBN: '978-9943-00-000-0', UDK: '821.512.133', BBK: '84(5O‘)', Nashriyot: 'Sharq', Yil: 2021, Javon: 'A-3', Nusxa: 3, Inv: '', Narx: 45000, 'Bo‘lim': 'yosh:15-19' }]), 'Fond');
  XLSX.writeFile(wb, 'Fond_namuna.xlsx');
};
async function importParse(e) {
  await loadXlsx();
  const f = e.target.files[0]; if (!f) return;
  const wb = XLSX.read(await f.arrayBuffer());
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  const k = (r, ...names) => { for (const n of names) for (const key of Object.keys(r)) if (key.toLowerCase().replace(/[^a-zа-я]/gi, '').startsWith(n)) return String(r[key]).trim(); return ''; };
  S.cache.imp = rows.map(r => ({ title: k(r, 'nom', 'title', 'назв'), author: k(r, 'muall', 'author', 'автор'), isbn: k(r, 'isbn'), udk: k(r, 'udk', 'удк'), bbk: k(r, 'bbk', 'ббк'), publisher: k(r, 'nashr', 'publ', 'изд'), pub_year: Number(k(r, 'yil', 'year', 'год')) || null, shelf: k(r, 'javon', 'shelf', 'полк'), copies: Number(k(r, 'nusx', 'cop', 'экз')) || 0, inv: k(r, 'inv'), price: Number(k(r, 'narx', 'price', 'цен')) || null, sec: k(r, 'bol', 'bo', 'sect') })).filter(r => r.title);
  $('imp-prev').innerHTML = `<b>${S.cache.imp.length}</b> ta kitob topildi, jami <b>${S.cache.imp.reduce((s, r) => s + r.copies, 0)}</b> nusxa.<div class="max-h-48 overflow-auto mt-2 text-xs">${S.cache.imp.slice(0, 30).map(r => `<div>• ${esc(r.title)}${r.author ? ' — ' + esc(r.author) : ''} ${r.copies ? `(${r.copies})` : ''}</div>`).join('')}</div>`;
  $('imp-go').classList.remove('hidden');
}
window.importRun = async () => {
  const L = S.cache.imp || []; if (!L.length) return;
  $('imp-go').disabled = true;
  const { data: ex } = await sb.from('ka_books').select('id,title,author');
  const key = (t, a) => `${(t || '').toLowerCase().trim()}|${(a || '').toLowerCase().trim()}`;
  const map = new Map((ex || []).map(b => [key(b.title, b.author), b.id]));
  let next = Number((await sb.rpc('ka_next_inv')).data) || 1, added = 0, cps = 0;
  for (const r of L) {
    let id = map.get(key(r.title, r.author));
    if (!id) {
      const { data, error } = await sb.from('ka_books').insert({ title: r.title, author: r.author || null, isbn: r.isbn || null, udk: r.udk || null, bbk: r.bbk || null, publisher: r.publisher || null, pub_year: r.pub_year, shelf: r.shelf || null, sections: r.sec ? r.sec.split(/[,;]\s*/).filter(Boolean) : [], active: true }).select('id').single();
      if (error) { toast(`${r.title}: ${error.message}`, false); continue; }
      id = data.id; map.set(key(r.title, r.author), id); added++;
    }
    if (r.copies > 0) {
      let start = /^\d+$/.test(r.inv) ? Number(r.inv) : next;
      const rows = Array.from({ length: Math.min(200, r.copies) }, (_, i) => ({ book_id: id, inv_no: String(start + i), price: r.price, source: 'sotib olish' }));
      const { error } = await sb.from('ka_copies').insert(rows);
      if (error) toast(`${r.title}: ${error.message}`, false); else { cps += rows.length; next = Math.max(next, start + rows.length); }
    }
    $('imp-prev').innerHTML = `⏳ ${added} ta yangi kitob, ${cps} ta nusxa…`;
  }
  closeModal(); toast(`📥 Import: ${added} ta yangi kitob, ${cps} ta nusxa inventarga kiritildi`); render();
};

// ---------- 🎪 Tadbirlar jurnali ----------
async function libEvents() {
  const { data } = await sb.from('ka_events').select('*').order('held_at', { ascending: false }).limit(200);
  const E = data || [];
  S.cache.events = E;
  const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
  const thisM = E.filter(e => new Date(e.held_at) >= m0);
  const pub = p => sb.storage.from('ka-covers').getPublicUrl(p).data.publicUrl;
  $('lib-body').innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">${stat('🎪', 'Shu oy tadbirlar', thisM.length)}${stat('👥', 'Shu oy qatnashchilar', thisM.reduce((s, e) => s + e.audience, 0))}${stat('📅', 'Jami tadbirlar', E.length)}${stat('👥', 'Jami qamrov', E.reduce((s, e) => s + e.audience, 0))}</div>
    <div class="flex justify-end mb-3"><button class="btn btn-gold" onclick="editEvent()">＋ Tadbir yozish</button></div>
    <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
    ${E.map(e => `<div class="card event-card">${e.photo_paths?.length ? `<div class="event-ph" style="background-image:url('${esc(pub(e.photo_paths[0]))}')">${e.photo_paths.length > 1 ? `<span>📷 ${e.photo_paths.length}</span>` : ''}</div>` : `<div class="event-ph event-ph-empty">${(EKIND[e.kind] || '✨').split(' ')[0]}</div>`}
      <div class="text-[11px] font-bold text-indigo-500 mt-3">${EKIND[e.kind] || ''}</div><div class="font-black text-lg leading-tight">${esc(e.title)}</div>
      <div class="text-xs text-slate-500 mt-1">📅 ${fmt(e.held_at)}${e.place ? ' · 📍 ' + esc(e.place) : ''}</div>
      <div class="flex items-center justify-between mt-3"><span class="badge bg-amber-100 text-amber-700">👥 ${e.audience} qatnashchi</span><div><button class="btn btn-soft btn-sm" onclick="editEvent(${e.id})">✏️</button><button class="btn btn-soft btn-sm" onclick="delEvent(${e.id})">🗑</button></div></div></div>`).join('') || '<div class="card text-slate-400 md:col-span-2 xl:col-span-3 text-center py-10">Hali tadbir yozilmagan. Kitob taqdimoti, uchrashuv, davra suhbati — barchasini shu yerga yozing, oylik hisobotga avtomatik tushadi.</div>'}
    </div>`;
}
window.editEvent = id => {
  const e = (S.cache.events || []).find(x => x.id === id) || {};
  const dt = e.held_at ? new Date(new Date(e.held_at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  modal(`<h2 class="font-serif text-2xl font-black mb-4">🎪 ${id ? 'Tadbirni tahrirlash' : 'Yangi tadbir'}</h2>
    <div class="grid gap-3">
      <label class="f">Nomi *<input id="ev-t" class="inp" value="${esc(e.title || '')}" placeholder="«O‘tkan kunlar» romani muhokamasi"></label>
      <div class="grid grid-cols-2 gap-2"><label class="f">Turi<select id="ev-k" class="inp">${Object.entries(EKIND).map(([k, l]) => `<option value="${k}" ${e.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="f">Sana va vaqt<input id="ev-d" type="datetime-local" class="inp" value="${dt}"></label></div>
      <div class="grid grid-cols-2 gap-2"><label class="f">Joy<input id="ev-p" class="inp" value="${esc(e.place || '')}" placeholder="O‘qish zali"></label><label class="f">Qatnashchilar soni<input id="ev-a" type="number" min="0" class="inp" value="${e.audience ?? ''}"></label></div>
      <label class="f">Hamkor (maktab, tashkilot)<input id="ev-pt" class="inp" value="${esc(e.partner || '')}"></label>
      <label class="f">Qisqacha mazmuni<textarea id="ev-ds" class="inp" rows="3">${esc(e.description || '')}</textarea></label>
      <label class="f">Rasmlar (fotohisobot)<input id="ev-ph" type="file" accept="image/*" multiple class="inp"></label>
      ${e.photo_paths?.length ? `<div class="text-xs text-slate-500">Mavjud rasmlar: ${e.photo_paths.length} ta (yangilari qo‘shiladi)</div>` : ''}
      <button class="btn btn-gold" id="ev-save" onclick="saveEvent(${id || 0})">💾 Saqlash</button>
    </div>`);
};
window.saveEvent = async id => {
  const title = $('ev-t').value.trim(); if (!title) return toast('Nomini yozing', false);
  $('ev-save').disabled = true;
  const old = (S.cache.events || []).find(x => x.id === id);
  const photos = [...(old?.photo_paths || [])];
  try { for (const f of [...$('ev-ph').files].slice(0, 10)) photos.push(await upload('ka-covers', f, 'events')); } catch (err) { $('ev-save').disabled = false; return toast('Rasm yuklanmadi: ' + err.message, false); }
  const row = { title, kind: $('ev-k').value, held_at: new Date($('ev-d').value).toISOString(), place: $('ev-p').value.trim() || null, audience: Number($('ev-a').value) || 0, partner: $('ev-pt').value.trim() || null, description: $('ev-ds').value.trim() || null, photo_paths: photos };
  const { error } = id ? await sb.from('ka_events').update(row).eq('id', id) : await sb.from('ka_events').insert(row);
  if (chk(error, 'Tadbir saqlandi')) { closeModal(); render(); } else $('ev-save').disabled = false;
};
window.delEvent = async id => { if (!confirm('Tadbir o‘chirilsinmi?')) return; const { error } = await sb.from('ka_events').delete().eq('id', id); if (chk(error, 'O‘chirildi')) render(); };

// ---------- 🪪 Formulyarlar ----------
async function libCards() {
  const q = S.cardQ || '';
  let qb = sb.from('ka_members').select('id,full_name,phone,card_no,age,grade,school,created_at,chat_id').order('id', { ascending: false }).limit(300);
  if (q) qb = qb.or(`full_name.ilike.%${q.replace(/[%,()]/g, ' ')}%,card_no.ilike.%${q.replace(/[%,()]/g, ' ')}%,phone.ilike.%${q.replace(/[%,()]/g, ' ')}%`);
  const [{ data }, { data: open }] = await Promise.all([qb, sb.from('ka_loans').select('member_id,due_at').is('returned_at', null).not('member_id', 'is', null)]);
  const M = data || [], oh = {}, late = {};
  (open || []).forEach(l => { oh[l.member_id] = (oh[l.member_id] || 0) + 1; if (new Date(l.due_at) < new Date()) late[l.member_id] = 1; });
  $('lib-body').innerHTML = `
    <div class="card mb-4 flex flex-wrap gap-2 items-center"><input class="inp w-72" placeholder="🔎 Ism, telefon yoki F-00012" value="${esc(q)}" onchange="S.cardQ=this.value;render()">
      <div class="ml-auto flex gap-2"><button class="btn btn-gold" onclick="newReader()">＋ Yangi kitobxon</button><button class="btn btn-soft" onclick="printCards([...document.querySelectorAll('.mc-sel:checked')].map(x=>Number(x.value)))">🖨 Kartalarni chop etish</button></div></div>
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th><input type="checkbox" onchange="document.querySelectorAll('.mc-sel').forEach(x=>x.checked=this.checked)"></th><th>Formulyar</th><th>Kitobxon</th><th>Toifa</th><th>Qo‘lida</th><th></th></tr></thead><tbody>
    ${M.map(m => `<tr><td><input type="checkbox" class="mc-sel" value="${m.id}"></td><td class="font-mono font-black">${esc(m.card_no || '—')}</td>
      <td><b>${esc(m.full_name)}</b><div class="text-[11px] text-slate-500">${esc(m.phone || '')}${m.chat_id ? ' · ✈️ bot' : ''}</div></td><td class="text-xs">${m.grade ? `${m.grade}-sinf` : m.age ? `${m.age} yosh` : '—'}${m.school ? '<div class="text-[11px] text-slate-500">' + esc(m.school) + '</div>' : ''}</td>
      <td>${oh[m.id] ? `<span class="badge ${late[m.id] ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}">${oh[m.id]}</span>` : '—'}</td>
      <td class="whitespace-nowrap"><button class="btn btn-soft btn-sm" onclick="S.libTab='desk';S.desk={member:{id:${m.id}}};render()">🏠 Kafedra</button><button class="btn btn-soft btn-sm" onclick="printCards([${m.id}])">🖨</button></td></tr>`).join('')}
    </tbody></table></div>`;
}
window.newReader = (pref = '') => modal(`<h2 class="font-serif text-2xl font-black mb-1">🪪 Yangi kitobxon formulyari</h2><p class="text-sm text-slate-500 mb-4">Botda ro‘yxatdan o‘tmagan kitobxon uchun. Keyin botga kirsa — telefon orqali bog‘lanadi.</p>
  <div class="grid gap-3"><label class="f">F.I.Sh. *<input id="nr-n" class="inp" value="${/\d/.test(pref) ? '' : esc(pref)}"></label>
  <div class="grid grid-cols-2 gap-2"><label class="f">Telefon *<input id="nr-p" class="inp" value="${/\d/.test(pref) ? esc(pref) : ''}" placeholder="+998"></label><label class="f">Yosh<input id="nr-a" type="number" min="3" max="100" class="inp"></label></div>
  <div class="grid grid-cols-2 gap-2"><label class="f">Sinf (o‘quvchi bo‘lsa)<input id="nr-g" type="number" min="1" max="11" class="inp"></label><label class="f">Maktab / ish joyi<input id="nr-s" class="inp"></label></div>
  <button class="btn btn-gold" onclick="saveReader()">💾 Formulyar ochish</button></div>`);
window.saveReader = async () => {
  const r = await fn('reader_create', { full_name: $('nr-n').value.trim(), phone: $('nr-p').value.trim(), age: Number($('nr-a').value) || null, grade: Number($('nr-g').value) || null, school: $('nr-s').value.trim() || null });
  if (!r.ok) return toast(r.error, false);
  closeModal(); toast(`🪪 Formulyar ochildi: ${r.card_no}`);
  S.libTab = 'desk'; S.desk = { member: { id: r.id } }; render();
};
window.printCards = async ids => {
  if (!ids?.length) return toast('Kartalar uchun kitobxonlarni belgilang', false);
  await loadQr();
  const { data } = await sb.from('ka_members').select('id,full_name,card_no,grade,age,school,created_at').in('id', ids);
  for (const m of data || []) if (!m.card_no) { m.card_no = cardNo(m.id); await sb.from('ka_members').update({ card_no: m.card_no }).eq('id', m.id); }
  const lib = S.settings.library || {};
  printHtml('Formulyar kartalari', `<div class="cards">${(data || []).map(m => `<div class="rcard"><div class="rc-top"><div class="rc-lib">📚 ${esc(lib.name || 'Kitobxonlik Akademiyasi')}</div><div class="rc-t">KITOBXON FORMULYARI</div></div>
    <div class="rc-body"><div class="rc-qr">${qrSvg(m.card_no, 3)}</div><div><div class="rc-no">${esc(m.card_no)}</div><div class="rc-name">${esc(m.full_name)}</div><div class="rc-sm">${m.grade ? m.grade + '-sinf' : m.age ? m.age + ' yosh' : ''}${m.school ? ' · ' + esc(m.school) : ''}</div><div class="rc-sm">Berilgan: ${fmtDay(m.created_at)}</div></div></div>
    <div class="rc-foot">${esc([lib.address, lib.phone].filter(Boolean).join(' · ') || 'Kitob — eng yaqin do‘st')}</div></div>`).join('')}</div>`);
};
function printHtml(title, body) {
  const w = window.open('', '_blank'); if (!w) return toast('Brauzer yangi oynani blokladi', false);
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font-family:Inter,Arial,sans-serif;margin:10mm;color:#1e1b3a} svg{display:block}
    .labels{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm}.label{border:1px dashed #999;border-radius:3mm;padding:3mm;display:flex;gap:3mm;align-items:center;font-size:9pt;break-inside:avoid}.label svg{width:22mm;height:22mm;flex:none}.label .lt{font-size:7pt;color:#6b6889;text-transform:uppercase;letter-spacing:.05em}.label .inv{font-weight:900;font-size:11pt;margin-top:1mm}.label .sm{font-size:7pt;color:#555}
    .cards{display:grid;grid-template-columns:repeat(2,86mm);gap:6mm}.rcard{width:86mm;height:54mm;border-radius:4mm;overflow:hidden;border:1px solid #ddd;display:flex;flex-direction:column;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .rc-top{background:linear-gradient(135deg,#4c1d95,#7c3aed 60%,#f97316);color:#fff;padding:3mm 4mm}.rc-lib{font-size:7pt;opacity:.9}.rc-t{font-weight:900;letter-spacing:.12em;font-size:9pt}
    .rc-body{flex:1;display:flex;gap:4mm;align-items:center;padding:3mm 4mm}.rc-qr svg{width:24mm;height:24mm}.rc-no{font-family:monospace;font-weight:900;font-size:14pt;color:#4c1d95}.rc-name{font-weight:800;font-size:11pt;margin-top:1mm}.rc-sm{font-size:7.5pt;color:#555;margin-top:.5mm}
    .rc-foot{background:#f5f3ff;font-size:7pt;color:#6b6889;padding:1.5mm 4mm}
    @media print{body{margin:6mm}}</style></head><body>${body}<script>setTimeout(()=>print(),400)<\/script></body></html>`);
  w.document.close();
}

// ---------- ⚙️ Kutubxona ma'lumoti ----------
window.libInfo = () => {
  const l = S.settings.library || {};
  modal(`<h2 class="font-serif text-2xl font-black mb-4">⚙️ Kutubxona ma’lumoti</h2><div class="grid gap-3">
    <label class="f">Nomi<input id="li-n" class="inp" value="${esc(l.name || '')}" placeholder="O‘zbekiston Milliy kutubxonasi Navoiy filiali"></label>
    <label class="f">Manzil<input id="li-a" class="inp" value="${esc(l.address || '')}"></label>
    <div class="grid grid-cols-2 gap-2"><label class="f">Ish vaqti<input id="li-h" class="inp" value="${esc(l.hours || '')}" placeholder="Du–Sha 9:00–18:00"></label><label class="f">Telefon<input id="li-p" class="inp" value="${esc(l.phone || '')}"></label></div>
    <label class="f">Kitob berish muddati (kun)<input id="li-d" type="number" min="1" max="120" class="inp" value="${l.loanDays || 14}"></label>
    <div class="text-xs text-slate-500">Bu ma’lumot botdagi «🏛 Kutubxona» bo‘limida, formulyar kartalari va yorliqlarda chiqadi.</div>
    <button class="btn btn-gold" onclick="saveLibInfo()">💾 Saqlash</button></div>`);
};
window.saveLibInfo = async () => {
  const err = await putSetting('library', { name: $('li-n').value.trim(), address: $('li-a').value.trim(), hours: $('li-h').value.trim(), phone: $('li-p').value.trim(), loanDays: Math.max(1, Math.min(120, Number($('li-d').value) || 14)) });
  if (chk(err, 'Saqlandi')) { closeModal(); render(); }
};

// =========================================================
// 💼 Buxgalteriya: xodimlar, tabel, oylik hisoblash, qaydnomalar va soliq hisobotlari
// =========================================================
const PAY_DEF = { jshds: 12, inps: 0.1, social: 25, overtime: 200, orgName: '', orgInn: '', director: '', accountant: '' };
const payCfg = () => ({ ...PAY_DEF, ...(S.settings.payroll || {}) });
const sum0 = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const mFirst = m => `${m}-01`;
const curMonth = () => isoDay().slice(0, 7);
const monthName = m => { const n = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']; return `${m.slice(0, 4)}-yil ${n[Number(m.slice(5, 7)) - 1]}`; };
// Oyning ish kunlari (Du–Ju, 5 kunlik hafta) — tabel normasi uchun boshlang'ich qiymat
const workDays = m => { const [y, mo] = m.split('-').map(Number); let n = 0; for (let d = 1; d <= new Date(y, mo, 0).getDate(); d++) { const w = new Date(y, mo - 1, d).getDay(); if (w && w !== 6) n++; } return n; };
const PST = { draft: ['📝 Qoralama', 'bg-slate-100 text-slate-600'], approved: ['✅ Tasdiqlangan', 'bg-sky-100 text-sky-700'], paid: ['💸 To‘langan', 'bg-emerald-100 text-emerald-700'] };

/** Bitta xodim uchun hisob-kitob (barcha qoidalar shu yerda — shaffof) */
function calcPay(e, t, extra = {}, cfg = payCfg()) {
  const norm = Number(t?.norm_days) || 22;
  const full = Number(e.salary) * Number(e.rate || 1);                     // to'liq oylik (oklad × stavka)
  const day = full / norm;
  const worked = Math.min(Number(t?.worked_days ?? norm), norm);
  const base = day * worked;                                                 // ishlangan kunlar uchun
  const allowance = base * Number(e.allowance_pct || 0) / 100;              // doimiy ustama
  const bonus = base * Number(e.bonus_pct || 0) / 100 + Number(extra.bonus || 0);
  const hour = full * (1 + Number(e.allowance_pct || 0) / 100) / (norm * 8);
  const overtime_pay = hour * Number(t?.overtime_hours || 0) * Number(cfg.overtime) / 100;
  const avgDay = full * (1 + Number(e.allowance_pct || 0) / 100) / norm;    // o'rtacha kunlik ish haqi
  const sick_pay = avgDay * Number(t?.sick_days || 0) * Number(e.sick_pct ?? 80) / 100;
  const vacation_pay = avgDay * Number(t?.vacation_days || 0);
  const other_accrual = Number(extra.other_accrual || 0);
  const r2 = x => Math.round(x * 100) / 100;
  const gross = r2(base + allowance + bonus + overtime_pay + sick_pay + vacation_pay + other_accrual);
  const jshds = Math.round(gross * Number(cfg.jshds) / 100);
  const inps = Math.round(gross * Number(cfg.inps) / 100);                  // JShDS tarkibidan shaxsiy jamg'arib boriladigan pensiya hisobvarag'iga
  const advance = Number(extra.advance || 0), alimony = Number(extra.alimony || 0), other_deduction = Number(extra.other_deduction || 0);
  const net = r2(gross - jshds - advance - alimony - other_deduction);
  const social_tax = Math.round(gross * Number(cfg.social) / 100);
  return { base: r2(base), allowance: r2(allowance), bonus: r2(bonus), overtime_pay: r2(overtime_pay), sick_pay: r2(sick_pay), vacation_pay: r2(vacation_pay), other_accrual, gross, jshds, inps, advance, alimony, other_deduction, net, social_tax,
    details: { norm, worked, full: r2(full), day: r2(day), cfg: { jshds: cfg.jshds, inps: cfg.inps, social: cfg.social }, extraBonus: Number(extra.bonus || 0) } };
}

VIEWS.payroll = async () => {
  const tab = S.payTab || 'run';
  const tabs = [['run', '🧮 Oylik hisoblash'], ['tabel', '🗓 Tabel'], ['emp', '👥 Xodimlar'], ['rep', '📑 Hisobotlar'], ['cfg', '⚙️ Sozlamalar']];
  S.payMonth = S.payMonth || curMonth();
  $('view').innerHTML = page('Buxgalteriya', 'Xodimlar, ish vaqti tabeli, ish haqi hisoblash, JShDS va ijtimoiy soliq, qaydnomalar',
    `<input type="month" class="inp w-44" value="${S.payMonth}" onchange="S.payMonth=this.value;render()">`) +
    `<div class="seg mb-4">${tabs.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" onclick="S.payTab='${k}';render()">${l}</button>`).join('')}</div><div id="pay-body"><div class="text-slate-400">⏳</div></div>`;
  return ({ run: payRun, tabel: payTabel, emp: payEmp, rep: payRep, cfg: payCfgView }[tab] || payRun)();
};

// ---------- 👥 Xodimlar ----------
async function payEmp() {
  const { data } = await sb.from('ka_employees').select('*').order('active', { ascending: false }).order('full_name');
  S.cache.emps = data || [];
  const act = S.cache.emps.filter(e => e.active);
  const fond = act.reduce((s, e) => s + Number(e.salary) * Number(e.rate) * (1 + Number(e.allowance_pct) / 100), 0);
  $('pay-body').innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">${stat('👥', 'Faol xodimlar', act.length)}${stat('🪑', 'Shtat birliklari', act.reduce((s, e) => s + Number(e.rate), 0).toFixed(2))}${stat('💰', 'Oylik ish haqi fondi', sum0(fond))}${stat('🏛', 'Ish beruvchi soliq (taxm.)', sum0(fond * payCfg().social / 100))}</div>
    <div class="flex justify-end gap-2 mb-3"><button class="btn btn-soft" onclick="exportEmps()">⬇️ Excel</button><button class="btn btn-gold" onclick="editEmp()">＋ Xodim qo‘shish</button></div>
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th>Tabel №</th><th>F.I.Sh.</th><th>Lavozim · bo‘lim</th><th>Oklad</th><th>Stavka</th><th>Ustama</th><th>Ishga kirgan</th><th></th></tr></thead><tbody>
    ${S.cache.emps.map(e => `<tr class="${e.active ? '' : 'opacity-50'}"><td class="font-mono">${esc(e.tabel_no || '—')}</td><td><b>${esc(e.full_name)}</b><div class="text-[11px] text-slate-500">${esc(e.phone || '')}${e.pinfl ? ' · JShShIR ' + esc(e.pinfl) : ''}</div></td>
      <td class="text-sm">${esc(e.position || '—')}<div class="text-[11px] text-slate-500">${esc(e.department || '')}</div></td><td class="font-bold whitespace-nowrap">${sum0(e.salary)}</td><td>${Number(e.rate)}</td>
      <td class="text-xs">${Number(e.allowance_pct) ? `+${Number(e.allowance_pct)}%` : '—'}${Number(e.bonus_pct) ? ` · mukofot ${Number(e.bonus_pct)}%` : ''}</td><td class="text-xs">${fmtDay(e.hired_at)}${e.fired_at ? `<div class="text-rose-600">bo‘shagan ${fmtDay(e.fired_at)}</div>` : ''}</td>
      <td><button class="btn btn-soft btn-sm" onclick="editEmp(${e.id})">✏️</button></td></tr>`).join('') || '<tr><td colspan="8" class="text-center text-slate-400 py-8">Xodimlar kiritilmagan. «＋ Xodim qo‘shish» tugmasini bosing.</td></tr>'}
    </tbody></table></div>`;
}
window.editEmp = async id => {
  if (!S.cache.emps) { const { data } = await sb.from('ka_employees').select('*'); S.cache.emps = data || []; }
  const e = S.cache.emps.find(x => x.id === id) || { rate: 1, allowance_pct: 0, bonus_pct: 0, sick_pct: 80, active: true };
  const f = (k, l, t = 'text', extra = '') => `<label class="f">${l}<input id="em-${k}" type="${t}" class="inp" value="${esc(e[k] ?? '')}" ${extra}></label>`;
  modal(`<h2 class="font-serif text-2xl font-black mb-4">👤 ${id ? 'Xodim' : 'Yangi xodim'}</h2><div class="grid gap-3">
    <div class="grid grid-cols-3 gap-2">${f('tabel_no', 'Tabel №')}<div class="col-span-2">${f('full_name', 'F.I.Sh. *')}</div></div>
    <div class="grid grid-cols-2 gap-2">${f('position', 'Lavozim', 'text', 'placeholder="Kutubxonachi"')}${f('department', 'Bo‘lim', 'text', 'placeholder="Abonement"')}</div>
    <div class="grid grid-cols-3 gap-2">${f('salary', 'Oklad (so‘m) *', 'number', 'min="0"')}${f('rate', 'Stavka', 'number', 'step="0.25" min="0.25" max="2"')}${f('allowance_pct', 'Ustama %', 'number', 'min="0" step="0.5"')}</div>
    <div class="grid grid-cols-3 gap-2">${f('bonus_pct', 'Doimiy mukofot %', 'number', 'min="0" step="0.5"')}${f('sick_pct', 'Kasallik to‘lovi %', 'number', 'min="0" max="100"')}${f('hired_at', 'Ishga kirgan', 'date')}</div>
    <div class="grid grid-cols-3 gap-2">${f('pinfl', 'JShShIR (PINFL)', 'text', 'maxlength="14"')}${f('inn', 'STIR (INN)', 'text', 'maxlength="9"')}${f('phone', 'Telefon')}</div>
    <div class="grid grid-cols-2 gap-2">${f('card_number', 'Plastik karta / hisob raqam')}${f('fired_at', 'Ishdan bo‘shagan', 'date')}</div>
    <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="em-active" ${e.active ? 'checked' : ''}> Faol (oylik hisoblanadi)</label>
    <button class="btn btn-gold" onclick="saveEmp(${id || 0})">💾 Saqlash</button></div>`);
};
window.saveEmp = async id => {
  const v = k => $('em-' + k).value.trim();
  if (!v('full_name')) return toast('F.I.Sh. ni yozing', false);
  const row = { tabel_no: v('tabel_no') || null, full_name: v('full_name'), position: v('position') || null, department: v('department') || null, salary: Number(v('salary')) || 0, rate: Number(v('rate')) || 1, allowance_pct: Number(v('allowance_pct')) || 0, bonus_pct: Number(v('bonus_pct')) || 0, sick_pct: Number(v('sick_pct')) || 0, hired_at: v('hired_at') || null, fired_at: v('fired_at') || null, pinfl: v('pinfl') || null, inn: v('inn') || null, phone: v('phone') || null, card_number: v('card_number') || null, active: $('em-active').checked };
  const { error } = id ? await sb.from('ka_employees').update(row).eq('id', id) : await sb.from('ka_employees').insert(row);
  if (chk(error, 'Saqlandi')) { closeModal(); S.cache.emps = null; render(); }
};
window.exportEmps = async () => {
  await loadXlsx();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((S.cache.emps || []).map(e => ({ 'Tabel №': e.tabel_no || '', 'F.I.Sh.': e.full_name, Lavozim: e.position || '', 'Bo‘lim': e.department || '', Oklad: Number(e.salary), Stavka: Number(e.rate), 'Ustama %': Number(e.allowance_pct), 'Mukofot %': Number(e.bonus_pct), JShShIR: e.pinfl || '', STIR: e.inn || '', Telefon: e.phone || '', Karta: e.card_number || '', 'Ishga kirgan': e.hired_at || '', Holat: e.active ? 'faol' : 'nofaol' }))), 'Xodimlar');
  XLSX.writeFile(wb, 'Xodimlar.xlsx');
};

// ---------- 🗓 Tabel ----------
async function payTabel() {
  const m = S.payMonth, norm0 = workDays(m);
  const [{ data: emps }, { data: ts }] = await Promise.all([
    sb.from('ka_employees').select('id,full_name,position,tabel_no').eq('active', true).order('full_name'),
    sb.from('ka_timesheets').select('*').eq('month', mFirst(m))
  ]);
  const T = Object.fromEntries((ts || []).map(t => [t.employee_id, t]));
  S.cache.tabelEmps = emps || [];
  const inp = (id, k, v, w = 'w-16') => `<input class="inp ${w} text-center py-1 tb" data-e="${id}" data-k="${k}" type="number" min="0" step="${k === 'worked_days' || k === 'overtime_hours' ? '0.5' : '1'}" value="${v}">`;
  $('pay-body').innerHTML = `
    <div class="card mb-4 flex flex-wrap items-center gap-3"><div class="text-sm">🗓 <b>${esc(monthName(m))}</b> · ish kunlari normasi (5 kunlik hafta): <b>${norm0}</b></div>
      <div class="ml-auto flex gap-2"><button class="btn btn-soft" onclick="tabelFill()">⚡ Hammaga to‘liq oy</button><button class="btn btn-gold" onclick="saveTabel()">💾 Tabelni saqlash</button></div></div>
    <div class="card overflow-x-auto"><table class="tbl"><thead><tr><th>Xodim</th><th>Norma</th><th>Ishladi</th><th>Kasal</th><th>Ta’til</th><th>Sababsiz</th><th>Ortiqcha soat</th><th>Izoh</th></tr></thead><tbody>
    ${(emps || []).map(e => { const t = T[e.id] || {}; return `<tr><td><b>${esc(e.full_name)}</b><div class="text-[11px] text-slate-500">${esc(e.tabel_no || '')} ${esc(e.position || '')}</div></td>
      <td>${inp(e.id, 'norm_days', t.norm_days ?? norm0)}</td><td>${inp(e.id, 'worked_days', t.worked_days ?? norm0)}</td><td>${inp(e.id, 'sick_days', t.sick_days ?? 0)}</td><td>${inp(e.id, 'vacation_days', t.vacation_days ?? 0)}</td><td>${inp(e.id, 'absent_days', t.absent_days ?? 0)}</td><td>${inp(e.id, 'overtime_hours', t.overtime_hours ?? 0)}</td>
      <td><input class="inp py-1 tb" data-e="${e.id}" data-k="note" value="${esc(t.note || '')}"></td></tr>`; }).join('') || '<tr><td colspan="8" class="text-center text-slate-400 py-8">Avval «Xodimlar» bo‘limida xodimlarni kiriting.</td></tr>'}
    </tbody></table></div>
    <p class="text-xs text-slate-500 mt-2">💡 «Ishladi» = haqiqatda ishlangan kunlar. Kasallik va ta’til kunlari alohida (o‘rtacha ish haqidan) hisoblanadi.</p>`;
}
window.tabelFill = () => document.querySelectorAll('.tb[data-k="worked_days"]').forEach(i => { i.value = document.querySelector(`.tb[data-e="${i.dataset.e}"][data-k="norm_days"]`).value; });
window.saveTabel = async () => {
  const rows = {};
  document.querySelectorAll('.tb').forEach(i => { const e = Number(i.dataset.e); rows[e] = rows[e] || { employee_id: e, month: mFirst(S.payMonth) }; rows[e][i.dataset.k] = i.dataset.k === 'note' ? (i.value.trim() || null) : Number(i.value) || 0; });
  const list = Object.values(rows);
  for (const r of list) { r.norm_days = Math.max(1, Math.min(31, r.norm_days || 22)); if (r.worked_days + r.sick_days + r.vacation_days + r.absent_days > r.norm_days + 0.01) return toast(`${S.cache.tabelEmps.find(x => x.id === r.employee_id)?.full_name}: kunlar yig‘indisi normadan oshdi`, false); }
  const { error } = await sb.from('ka_timesheets').upsert(list, { onConflict: 'employee_id,month' });
  if (chk(error, '🗓 Tabel saqlandi')) render();
};

// ---------- 🧮 Oylik hisoblash ----------
async function payRun() {
  const m = S.payMonth;
  const { data: P } = await sb.from('ka_payroll').select('*, emp:ka_employees(full_name,position,tabel_no,card_number)').eq('month', mFirst(m)).order('id');
  const L = P || [];
  S.cache.payrows = L;
  const T = k => L.reduce((s, p) => s + Number(p[k] || 0), 0);
  const st = L.length ? (L.every(p => p.status === 'paid') ? 'paid' : L.every(p => p.status !== 'draft') ? 'approved' : 'draft') : null;
  $('pay-body').innerHTML = `
    <div class="pay-hero mb-4"><div class="flex flex-wrap items-start justify-between gap-4 relative z-10">
      <div><div class="text-xs font-black tracking-widest text-emerald-200 uppercase">Ish haqi qaydnomasi</div><div class="font-serif text-3xl font-black">${esc(monthName(m))}</div>
        <div class="mt-2">${st ? `<span class="badge ${PST[st][1]}">${PST[st][0]}</span>` : '<span class="text-sm text-emerald-100">Hali hisoblanmagan</span>'}</div></div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        ${[['Hisoblandi', T('gross')], ['JShDS', T('jshds')], ['Qo‘lga', T('net')], ['Ijtimoiy soliq', T('social_tax')]].map(([l, n]) => `<div class="hero-num"><div class="text-lg font-black">${sum0(n)}</div><div class="text-[11px] text-emerald-100">${l}</div></div>`).join('')}
      </div></div>
      <div class="flex flex-wrap gap-2 mt-4 relative z-10">
        ${st !== 'paid' && st !== 'approved' ? `<button class="btn btn-gold" onclick="payCalc()">🧮 ${L.length ? 'Qayta hisoblash' : 'Oylikni hisoblash'}</button>` : ''}
        ${st === 'draft' ? `<button class="btn btn-green" onclick="paySetStatus('approved')">✅ Tasdiqlash</button>` : ''}
        ${st === 'approved' ? `<button class="btn btn-green" onclick="paySetStatus('paid')">💸 To‘landi deb belgilash</button><button class="btn btn-soft" onclick="paySetStatus('draft')">↩️ Qoralamaga</button>` : ''}
        ${L.length ? `<button class="btn btn-soft" onclick="printVedomost()">🖨 Hisob-kitob qaydnomasi</button><button class="btn btn-soft" onclick="printSlips()">🧾 Hisob varaqalari</button><button class="btn btn-soft" onclick="exportBank()">🏦 Kartaga o‘tkazish ro‘yxati</button>` : ''}
      </div></div>
    <div class="card overflow-x-auto"><table class="tbl text-sm pay-tbl"><thead><tr><th>Xodim</th><th>Ishladi</th><th>Oklad bo‘yicha</th><th>Ustama</th><th>Mukofot</th><th>Kasal/ta’til</th><th>Hisoblandi</th><th>JShDS</th><th>Avans/ushlanma</th><th>Qo‘lga</th><th></th></tr></thead><tbody>
    ${L.map(p => `<tr><td><b>${esc(p.emp?.full_name)}</b><div class="text-[11px] text-slate-500">${esc(p.emp?.position || '')}</div></td><td class="text-xs">${p.details?.worked ?? '—'}/${p.details?.norm ?? '—'}</td>
      <td>${sum0(p.base)}</td><td>${sum0(p.allowance)}</td><td>${sum0(Number(p.bonus) + Number(p.overtime_pay) + Number(p.other_accrual))}</td><td>${sum0(Number(p.sick_pay) + Number(p.vacation_pay))}</td>
      <td class="font-black">${sum0(p.gross)}</td><td class="text-rose-600">${sum0(p.jshds)}</td><td class="text-rose-600">${sum0(Number(p.advance) + Number(p.alimony) + Number(p.other_deduction))}</td><td class="font-black text-emerald-700">${sum0(p.net)}</td>
      <td>${p.status === 'draft' ? `<button class="btn btn-soft btn-sm" onclick="payAdj(${p.id})">✏️</button>` : `<span class="badge ${PST[p.status][1]}">${PST[p.status][0].split(' ')[0]}</span>`}</td></tr>`).join('') || '<tr><td colspan="11" class="text-center text-slate-400 py-8">«🧮 Oylikni hisoblash» — tabel va xodim kartasi asosida avtomatik hisoblanadi.</td></tr>'}
    ${L.length ? `<tr class="font-black bg-slate-50"><td>JAMI (${L.length})</td><td></td><td>${sum0(T('base'))}</td><td>${sum0(T('allowance'))}</td><td>${sum0(T('bonus') + T('overtime_pay') + T('other_accrual'))}</td><td>${sum0(T('sick_pay') + T('vacation_pay'))}</td><td>${sum0(T('gross'))}</td><td>${sum0(T('jshds'))}</td><td>${sum0(T('advance') + T('alimony') + T('other_deduction'))}</td><td>${sum0(T('net'))}</td><td></td></tr>` : ''}
    </tbody></table></div>
    <p class="text-xs text-slate-500 mt-2">Stavkalar: JShDS ${payCfg().jshds}% (shundan INPS ${payCfg().inps}%), ish beruvchi ijtimoiy solig‘i ${payCfg().social}%. O‘zgartirish — «⚙️ Sozlamalar».</p>`;
}
window.payCalc = async () => {
  const m = S.payMonth, cfg = payCfg();
  const [{ data: emps }, { data: ts }, { data: old }] = await Promise.all([
    sb.from('ka_employees').select('*').eq('active', true),
    sb.from('ka_timesheets').select('*').eq('month', mFirst(m)),
    sb.from('ka_payroll').select('employee_id,status,bonus,advance,alimony,other_deduction,other_accrual,details').eq('month', mFirst(m))
  ]);
  if (!(emps || []).length) return toast('Avval xodimlarni kiriting', false);
  if ((old || []).some(o => o.status !== 'draft')) return toast('Bu oy tasdiqlangan — avval qoralamaga qaytaring', false);
  const T = Object.fromEntries((ts || []).map(t => [t.employee_id, t])), O = Object.fromEntries((old || []).map(o => [o.employee_id, o]));
  const missing = emps.filter(e => !T[e.id]).length;
  if (missing && !confirm(`${missing} ta xodimning tabeli kiritilmagan — to‘liq oy ishlagan deb hisoblansinmi?`)) return;
  const rows = emps.map(e => {
    const o = O[e.id] || {};
    const t = T[e.id] || { norm_days: workDays(m), worked_days: workDays(m) };
    return { month: mFirst(m), employee_id: e.id, status: 'draft', ...calcPay(e, t, { bonus: o.details?.extraBonus || 0, advance: o.advance, alimony: o.alimony, other_deduction: o.other_deduction, other_accrual: o.other_accrual }, cfg) };
  });
  const { error } = await sb.from('ka_payroll').upsert(rows, { onConflict: 'month,employee_id' });
  if (chk(error, `🧮 ${rows.length} ta xodimga oylik hisoblandi`)) render();
};
window.payAdj = async id => {
  const p = S.cache.payrows.find(x => x.id === id);
  const n = (k, l, v) => `<label class="f">${l}<input id="pa-${k}" type="number" min="0" class="inp" value="${Number(v || 0)}"></label>`;
  modal(`<h2 class="font-serif text-2xl font-black mb-1">✏️ ${esc(p.emp?.full_name)}</h2><p class="text-sm text-slate-500 mb-4">${esc(monthName(S.payMonth))} — qo‘shimcha hisob va ushlanmalar</p>
    <div class="grid grid-cols-2 gap-3">${n('bonus', '🎁 Bir martalik mukofot', p.details?.extraBonus)}${n('other_accrual', '➕ Boshqa hisoblanma', p.other_accrual)}${n('advance', '💵 Avans (to‘langan)', p.advance)}${n('alimony', '⚖️ Aliment', p.alimony)}${n('other_deduction', '➖ Boshqa ushlanma', p.other_deduction)}</div>
    <button class="btn btn-gold mt-4 w-full justify-center" onclick="payAdjSave(${id})">💾 Saqlash va qayta hisoblash</button>`);
};
window.payAdjSave = async id => {
  const p = S.cache.payrows.find(x => x.id === id);
  const [{ data: e }, { data: t }] = await Promise.all([sb.from('ka_employees').select('*').eq('id', p.employee_id).single(), sb.from('ka_timesheets').select('*').eq('employee_id', p.employee_id).eq('month', mFirst(S.payMonth)).maybeSingle()]);
  const v = k => Number($('pa-' + k).value) || 0;
  const r = calcPay(e, t || { norm_days: p.details?.norm, worked_days: p.details?.worked }, { bonus: v('bonus'), other_accrual: v('other_accrual'), advance: v('advance'), alimony: v('alimony'), other_deduction: v('other_deduction') });
  if (r.net < 0) return toast('Ushlanmalar hisoblangan summadan oshib ketdi', false);
  const { error } = await sb.from('ka_payroll').update(r).eq('id', id);
  if (chk(error, 'Qayta hisoblandi')) { closeModal(); render(); }
};
window.paySetStatus = async status => {
  if (status === 'approved' && !confirm('Oylik tasdiqlansinmi? Tasdiqlangach summalarni o‘zgartirib bo‘lmaydi.')) return;
  const { error } = await sb.from('ka_payroll').update({ status, paid_at: status === 'paid' ? new Date().toISOString() : null }).eq('month', mFirst(S.payMonth));
  if (chk(error, PST[status][0])) render();
};
const orgHead = () => { const c = payCfg(), lib = S.settings.library || {}; return `<div style="font-size:9pt;color:#555">${esc(c.orgName || lib.name || 'Tashkilot')}${c.orgInn ? ' · STIR ' + esc(c.orgInn) : ''}</div>`; };
const signs = () => { const c = payCfg(); return `<div style="display:flex;justify-content:space-between;margin-top:12mm;font-size:10pt"><span>Rahbar: ________ ${esc(c.director || '')}</span><span>Bosh hisobchi: ________ ${esc(c.accountant || '')}</span></div>`; };
window.printVedomost = () => {
  const L = S.cache.payrows || [], T = k => L.reduce((s, p) => s + Number(p[k] || 0), 0);
  printHtml('Hisob-kitob qaydnomasi', `<style>table{width:100%;border-collapse:collapse;font-size:8.5pt}td,th{border:1px solid #777;padding:1.2mm 1.6mm}th{background:#eee}td.n{text-align:right;white-space:nowrap}h1{font-size:13pt;text-align:center;margin:3mm 0 0}h2{font-size:10pt;text-align:center;font-weight:400;margin:1mm 0 4mm}@page{size:A4 landscape}</style>
    ${orgHead()}<h1>ISH HAQI HISOB-KITOB QAYDNOMASI</h1><h2>${esc(monthName(S.payMonth))}</h2>
    <table><tr><th>№</th><th>Tabel</th><th>F.I.Sh.</th><th>Lavozim</th><th>Kun</th><th>Oklad bo‘yicha</th><th>Ustama</th><th>Mukofot va b.</th><th>Kasallik</th><th>Ta’til</th><th>Jami hisoblandi</th><th>JShDS</th><th>sh.j. INPS</th><th>Avans</th><th>Boshqa ushl.</th><th>Qo‘lga</th><th>Imzo</th></tr>
    ${L.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.emp?.tabel_no || '')}</td><td>${esc(p.emp?.full_name)}</td><td>${esc(p.emp?.position || '')}</td><td>${p.details?.worked ?? ''}</td><td class="n">${sum0(p.base)}</td><td class="n">${sum0(p.allowance)}</td><td class="n">${sum0(Number(p.bonus) + Number(p.overtime_pay) + Number(p.other_accrual))}</td><td class="n">${sum0(p.sick_pay)}</td><td class="n">${sum0(p.vacation_pay)}</td><td class="n"><b>${sum0(p.gross)}</b></td><td class="n">${sum0(p.jshds)}</td><td class="n">${sum0(p.inps)}</td><td class="n">${sum0(p.advance)}</td><td class="n">${sum0(Number(p.alimony) + Number(p.other_deduction))}</td><td class="n"><b>${sum0(p.net)}</b></td><td style="width:18mm"></td></tr>`).join('')}
    <tr style="font-weight:800;background:#f3f0ff"><td colspan="5">JAMI</td><td class="n">${sum0(T('base'))}</td><td class="n">${sum0(T('allowance'))}</td><td class="n">${sum0(T('bonus') + T('overtime_pay') + T('other_accrual'))}</td><td class="n">${sum0(T('sick_pay'))}</td><td class="n">${sum0(T('vacation_pay'))}</td><td class="n">${sum0(T('gross'))}</td><td class="n">${sum0(T('jshds'))}</td><td class="n">${sum0(T('inps'))}</td><td class="n">${sum0(T('advance'))}</td><td class="n">${sum0(T('alimony') + T('other_deduction'))}</td><td class="n">${sum0(T('net'))}</td><td></td></tr></table>
    <p style="font-size:9pt;margin-top:3mm">Ish beruvchi hisobidan ijtimoiy soliq (${payCfg().social}%): <b>${sum0(T('social_tax'))}</b> so‘m. JShDS byudjetga: <b>${sum0(T('jshds') - T('inps'))}</b>, INPS hisobvaraqlariga: <b>${sum0(T('inps'))}</b> so‘m.</p>${signs()}`);
};
window.printSlips = () => {
  const L = S.cache.payrows || [];
  const r = (l, v, b = '') => `<tr><td>${l}</td><td style="text-align:right;${b}">${sum0(v)}</td></tr>`;
  printHtml('Hisob varaqalari', `<style>.slips{display:grid;grid-template-columns:1fr 1fr;gap:5mm}.slip{border:1px dashed #888;border-radius:3mm;padding:4mm;font-size:9pt;break-inside:avoid}.slip h3{margin:0 0 1mm;font-size:11pt}.slip table{width:100%;border-collapse:collapse}.slip td{padding:.6mm 0;border-bottom:1px dotted #ccc}.hd{background:linear-gradient(135deg,#065f46,#10b981);color:#fff;margin:-4mm -4mm 3mm;padding:3mm 4mm;border-radius:3mm 3mm 0 0;-webkit-print-color-adjust:exact;print-color-adjust:exact}</style>
    <div class="slips">${L.map(p => `<div class="slip"><div class="hd"><div style="font-size:7.5pt;opacity:.9">${esc(payCfg().orgName || S.settings.library?.name || '')}</div><b>HISOB VARAQASI · ${esc(monthName(S.payMonth))}</b></div>
      <h3>${esc(p.emp?.full_name)}</h3><div style="color:#555;margin-bottom:2mm">${esc(p.emp?.position || '')} · tabel ${esc(p.emp?.tabel_no || '—')} · ishlangan kun: ${p.details?.worked ?? ''}/${p.details?.norm ?? ''}</div>
      <table><tr><td colspan="2"><b>Hisoblandi</b></td></tr>${r('Oklad bo‘yicha', p.base)}${Number(p.allowance) ? r('Ustama', p.allowance) : ''}${Number(p.bonus) ? r('Mukofot', p.bonus) : ''}${Number(p.overtime_pay) ? r('Ortiqcha ish', p.overtime_pay) : ''}${Number(p.sick_pay) ? r('Kasallik varaqasi', p.sick_pay) : ''}${Number(p.vacation_pay) ? r('Ta’til puli', p.vacation_pay) : ''}${Number(p.other_accrual) ? r('Boshqa', p.other_accrual) : ''}${r('<b>Jami hisoblandi</b>', p.gross, 'font-weight:800')}
      <tr><td colspan="2"><b>Ushlandi</b></td></tr>${r(`JShDS (${p.details?.cfg?.jshds ?? 12}%), sh.j. INPS ${sum0(p.inps)}`, p.jshds)}${Number(p.advance) ? r('Avans', p.advance) : ''}${Number(p.alimony) ? r('Aliment', p.alimony) : ''}${Number(p.other_deduction) ? r('Boshqa', p.other_deduction) : ''}
      ${r('<b>QO‘LGA BERILADI</b>', p.net, 'font-weight:900;font-size:11pt')}</table></div>`).join('')}</div>`);
};
window.exportBank = async () => {
  await loadXlsx();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((S.cache.payrows || []).map((p, i) => ({ '№': i + 1, 'F.I.Sh.': p.emp?.full_name, 'Karta / hisob raqam': p.emp?.card_number || '', 'Summa': Number(p.net) }))), 'Kartaga');
  XLSX.writeFile(wb, `Ish_haqi_kartaga_${S.payMonth}.xlsx`);
};

// ---------- 📑 Hisobotlar (soliq va yillik) ----------
async function payRep() {
  const y = (S.payMonth || curMonth()).slice(0, 4);
  const { data } = await sb.from('ka_payroll').select('month,employee_id,gross,jshds,inps,social_tax,net,status,emp:ka_employees(full_name,pinfl,inn,position)').gte('month', `${y}-01-01`).lte('month', `${y}-12-01`).order('month');
  const L = data || [];
  S.cache.payYear = { y, L };
  const months = [...Array(12)].map((_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const agg = m => { const r = L.filter(p => p.month.slice(0, 7) === m); return { n: r.length, gross: r.reduce((s, p) => s + Number(p.gross), 0), jshds: r.reduce((s, p) => s + Number(p.jshds), 0), inps: r.reduce((s, p) => s + Number(p.inps), 0), social: r.reduce((s, p) => s + Number(p.social_tax), 0), net: r.reduce((s, p) => s + Number(p.net), 0) }; };
  const Y = months.map(m => ({ m, ...agg(m) })), tot = k => Y.reduce((s, r) => s + r[k], 0);
  const q = i => Y.slice(i * 3, i * 3 + 3);
  $('pay-body').innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">${stat('💰', `${y}: ish haqi fondi`, sum0(tot('gross')))}${stat('🧾', 'JShDS (jami)', sum0(tot('jshds')))}${stat('🏛', 'Ijtimoiy soliq', sum0(tot('social')))}${stat('💸', 'Qo‘lga to‘langan', sum0(tot('net')))}</div>
    <div class="flex flex-wrap gap-2 mb-3 justify-end"><button class="btn btn-soft" onclick="exportPayYear()">⬇️ Yillik svod (Excel)</button><button class="btn btn-soft" onclick="printIncomeCerts()">📄 Daromad ma’lumotnomalari</button></div>
    <div class="grid lg:grid-cols-4 gap-3 mb-4">${[0, 1, 2, 3].map(i => `<div class="card"><div class="text-xs font-bold text-slate-500">${i + 1}-chorak</div><div class="text-xl font-black mt-1">${sum0(q(i).reduce((s, r) => s + r.gross, 0))}</div><div class="text-[11px] text-slate-500">JShDS ${sum0(q(i).reduce((s, r) => s + r.jshds, 0))} · ijt. ${sum0(q(i).reduce((s, r) => s + r.social, 0))}</div></div>`).join('')}</div>
    <div class="card overflow-x-auto"><h3 class="font-black mb-2">📑 JShDS va ijtimoiy soliq hisob-kitobi uchun oylik svod</h3><table class="tbl text-sm"><thead><tr><th>Oy</th><th>Xodim</th><th>Ish haqi fondi</th><th>JShDS</th><th>sh.j. INPS</th><th>JShDS byudjetga</th><th>Ijtimoiy soliq</th><th>Qo‘lga</th></tr></thead><tbody>
    ${Y.map(r => `<tr class="${r.n ? '' : 'text-slate-300'}"><td>${esc(monthName(r.m).split(' ')[1])}</td><td>${r.n}</td><td>${sum0(r.gross)}</td><td>${sum0(r.jshds)}</td><td>${sum0(r.inps)}</td><td>${sum0(r.jshds - r.inps)}</td><td>${sum0(r.social)}</td><td>${sum0(r.net)}</td></tr>`).join('')}
    <tr class="font-black bg-slate-50"><td>JAMI</td><td></td><td>${sum0(tot('gross'))}</td><td>${sum0(tot('jshds'))}</td><td>${sum0(tot('inps'))}</td><td>${sum0(tot('jshds') - tot('inps'))}</td><td>${sum0(tot('social'))}</td><td>${sum0(tot('net'))}</td></tr></tbody></table>
    <p class="text-xs text-slate-500 mt-2">Bu svod soliq.uz’da JShDS va ijtimoiy soliq hisob-kitoblarini to‘ldirish uchun tayyor raqamlar beradi. Rasmiy topshirish — soliq organi tizimi orqali.</p></div>`;
}
window.exportPayYear = async () => {
  await loadXlsx();
  const { y, L } = S.cache.payYear;
  const by = {};
  L.forEach(p => { const k = p.employee_id; by[k] = by[k] || { 'F.I.Sh.': p.emp?.full_name, JShShIR: p.emp?.pinfl || '', Lavozim: p.emp?.position || '' }; const mm = p.month.slice(5, 7); by[k][`${mm} hisoblandi`] = Number(p.gross); by[k].Jami = (by[k].Jami || 0) + Number(p.gross); by[k].JShDS = (by[k].JShDS || 0) + Number(p.jshds); by[k].INPS = (by[k].INPS || 0) + Number(p.inps); by[k]['Ijtimoiy soliq'] = (by[k]['Ijtimoiy soliq'] || 0) + Number(p.social_tax); });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(Object.values(by)), `Svod ${y}`);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(L.map(p => ({ Oy: p.month.slice(0, 7), 'F.I.Sh.': p.emp?.full_name, Hisoblandi: Number(p.gross), JShDS: Number(p.jshds), INPS: Number(p.inps), 'Ijtimoiy soliq': Number(p.social_tax), 'Qo‘lga': Number(p.net), Holat: p.status }))), 'Batafsil');
  XLSX.writeFile(wb, `Ish_haqi_svod_${y}.xlsx`);
};
window.printIncomeCerts = () => {
  const { y, L } = S.cache.payYear, by = {};
  L.forEach(p => { (by[p.employee_id] = by[p.employee_id] || { emp: p.emp, rows: [] }).rows.push(p); });
  printHtml('Daromad ma’lumotnomalari', `<style>.cert{break-after:page;font-size:10pt}table{width:100%;border-collapse:collapse;margin-top:3mm}td,th{border:1px solid #777;padding:1.2mm 2mm}td.n{text-align:right}h1{font-size:13pt;text-align:center}</style>
    ${Object.values(by).map(({ emp, rows }) => `<div class="cert">${orgHead()}<h1>MA’LUMOTNOMA</h1><p><b>${esc(emp?.full_name)}</b>${emp?.pinfl ? ` (JShShIR ${esc(emp.pinfl)})` : ''}, ${esc(emp?.position || '')}, ${y}-yilda olgan daromadlari va ushlangan soliqlar to‘g‘risida:</p>
      <table><tr><th>Oy</th><th>Hisoblangan daromad</th><th>JShDS</th><th>sh.j. INPS</th></tr>${rows.map(p => `<tr><td>${esc(monthName(p.month.slice(0, 7)))}</td><td class="n">${sum0(p.gross)}</td><td class="n">${sum0(p.jshds)}</td><td class="n">${sum0(p.inps)}</td></tr>`).join('')}
      <tr style="font-weight:800"><td>Jami</td><td class="n">${sum0(rows.reduce((s, p) => s + Number(p.gross), 0))}</td><td class="n">${sum0(rows.reduce((s, p) => s + Number(p.jshds), 0))}</td><td class="n">${sum0(rows.reduce((s, p) => s + Number(p.inps), 0))}</td></tr></table>
      <p>Ma’lumotnoma talab qilingan joyga taqdim etish uchun berildi.</p>${signs()}</div>`).join('') || '<p>Bu yil uchun hisoblangan oylik yo‘q.</p>'}`);
};

// ---------- ⚙️ Sozlamalar ----------
function payCfgView() {
  const c = payCfg();
  const f = (k, l, t = 'number', ex = '') => `<label class="f">${l}<input id="pc-${k}" type="${t}" class="inp" value="${esc(c[k] ?? '')}" ${ex}></label>`;
  $('pay-body').innerHTML = `<div class="card max-w-2xl"><h3 class="font-black mb-3">⚙️ Soliq stavkalari va rekvizitlar</h3><div class="grid gap-3">
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">${f('jshds', 'JShDS %', 'number', 'step="0.1"')}${f('inps', 'sh.j. INPS %', 'number', 'step="0.1"')}${f('social', 'Ijtimoiy soliq %', 'number', 'step="0.5"')}${f('overtime', 'Ortiqcha ish %', 'number')}</div>
    <div class="text-xs text-slate-500 -mt-1">Odatda: JShDS 12%, ijtimoiy soliq — byudjet tashkilotlari uchun 25%, boshqalar uchun 12%. Amaldagi stavkalarni hisobchingiz bilan tekshiring.</div>
    <div class="grid grid-cols-2 gap-2">${f('orgName', 'Tashkilot nomi', 'text')}${f('orgInn', 'Tashkilot STIR', 'text')}</div>
    <div class="grid grid-cols-2 gap-2">${f('director', 'Rahbar (F.I.Sh.)', 'text')}${f('accountant', 'Bosh hisobchi (F.I.Sh.)', 'text')}</div>
    ${is('admin') ? '<button class="btn btn-gold" onclick="savePayCfg()">💾 Saqlash</button>' : '<div class="text-xs text-slate-500">Sozlamalarni faqat admin o‘zgartiradi.</div>'}</div></div>`;
}
window.savePayCfg = async () => {
  const v = k => $('pc-' + k).value.trim();
  const err = await putSetting('payroll', { jshds: Number(v('jshds')) || 0, inps: Number(v('inps')) || 0, social: Number(v('social')) || 0, overtime: Number(v('overtime')) || 200, orgName: v('orgName'), orgInn: v('orgInn'), director: v('director'), accountant: v('accountant') });
  if (chk(err, 'Saqlandi')) render();
};

// =========================================================
// 🏢 Korporativ mutolaa: tashkilotlar, xodimlar analitikasi, marafonlar
// =========================================================
const ORG_KINDS = { korxona: '🏭 Korxona', davlat: '🏛 Davlat tashkiloti', maktab: '🏫 Maktab', oliygoh: '🎓 Oliygoh', bank: '🏦 Bank', boshqa: '🏢 Boshqa' };
const monthRange = ym => { const [y, m] = ym.split('-').map(Number); return [`${ym}-01`, isoDay(new Date(y, m, 0))]; };
const orgLink = o => S.settings.botUsername ? `https://t.me/${S.settings.botUsername}?start=o_${o.join_code}` : '';
S.corpTab = 'orgs'; S.corpMonth = isoDay().slice(0, 7);

VIEWS.corporate = async () => {
  if (S.orgId) return orgDetail(S.orgId);
  const tab = S.corpTab;
  const [from, to] = monthRange(S.corpMonth);
  const [{ data: orgs }, { data: board }, { data: chs }] = await Promise.all([
    sb.from('ka_orgs').select('*').order('name'),
    sb.rpc('ka_org_board', { p_from: from, p_to: to }),
    sb.from('ka_org_challenges').select('*').order('starts_on', { ascending: false })
  ]);
  S.cache.orgs = orgs || []; S.cache.orgCh = chs || [];
  const B = new Map((board || []).map(b => [b.org_id, b]));
  const today = isoDay();
  const totM = (board || []).reduce((s, b) => s + b.members, 0), totA = (board || []).reduce((s, b) => s + b.active, 0), totMin = (board || []).reduce((s, b) => s + b.minutes, 0);
  const tabs = [['orgs', '🏢 Tashkilotlar'], ['board', '🏆 Reyting'], ['ch', '🏁 Marafonlar']];
  let body = '';
  if (tab === 'orgs') {
    body = `<div class="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">${S.cache.orgs.map(o => {
      const b = B.get(o.id) || { members: 0, active: 0, minutes: 0, avg_min: 0, finished: 0 };
      const exp = o.valid_until && o.valid_until < today;
      return `<div class="card cursor-pointer hover:shadow-xl transition" onclick="S.orgId=${o.id};render()">
        <div class="flex items-start gap-3"><div class="w-12 h-12 rounded-2xl grid place-items-center text-2xl" style="background:linear-gradient(135deg,#0f172a,#0ea5e9)">${(ORG_KINDS[o.kind] || '🏢').split(' ')[0]}</div>
          <div class="flex-1 min-w-0"><div class="font-black truncate">${esc(o.name)}</div><div class="text-xs text-slate-500">${ORG_KINDS[o.kind] || ''}${o.contact_name ? ' · ' + esc(o.contact_name) : ''}</div></div>
          ${!o.active ? '<span class="badge bg-slate-200">o‘chiq</span>' : exp ? '<span class="badge bg-rose-100 text-rose-700">muddati o‘tgan</span>' : '<span class="badge bg-emerald-100 text-emerald-700">faol</span>'}</div>
        <div class="grid grid-cols-3 gap-2 mt-4 text-center"><div><div class="text-xl font-black">${b.members}<span class="text-xs text-slate-400">/${o.seats}</span></div><div class="text-[11px] text-slate-500">xodim</div></div>
          <div><div class="text-xl font-black">${b.members ? Math.round(b.active / b.members * 100) : 0}%</div><div class="text-[11px] text-slate-500">faol</div></div>
          <div><div class="text-xl font-black">${Number(b.avg_min) || 0}</div><div class="text-[11px] text-slate-500">daq/kishi</div></div></div>
        <div class="h-2 rounded-full bg-slate-100 mt-3 overflow-hidden"><div class="h-full rounded-full" style="width:${Math.min(100, Math.round(b.members / o.seats * 100))}%;background:linear-gradient(90deg,#0ea5e9,#6366f1)"></div></div>
        <div class="flex justify-between text-xs text-slate-500 mt-2"><span>Kod: <b class="font-mono text-slate-700">${esc(o.join_code)}</b></span><span>${o.valid_until ? fmtDay(o.valid_until) + ' gacha' : 'muddatsiz'}</span></div></div>`;
    }).join('') || '<div class="card text-slate-400 sm:col-span-2">Hali tashkilot yo‘q. «＋ Tashkilot» tugmasini bosing — tizim xodimlar uchun taklif kodi va QR-havola yaratadi.</div>'}</div>`;
  } else if (tab === 'board') {
    const mx = Math.max(1, ...(board || []).map(b => Number(b.avg_min)));
    body = `<div class="card"><h3 class="font-black mb-1">🏆 Tashkilotlar reytingi</h3><div class="text-xs text-slate-500 mb-4">Xodim boshiga o‘rtacha mutolaa (daqiqa) — ${esc(S.corpMonth)}</div>
      ${(board || []).map((b, i) => `<div class="mb-3"><div class="flex justify-between text-sm"><span class="font-bold">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1 + '.'} ${esc(b.name)}</span><span><b>${b.avg_min}</b> daq · ${b.active}/${b.members} faol · ✅ ${b.finished}</span></div>
        <div class="h-3 rounded-full bg-slate-100 overflow-hidden mt-1"><div class="h-full rounded-full" style="width:${Math.round(Number(b.avg_min) / mx * 100)}%;background:linear-gradient(90deg,#f59e0b,#f97316)"></div></div></div>`).join('') || '<div class="text-slate-400">Ma’lumot yo‘q</div>'}</div>`;
  } else {
    const on = new Map(S.cache.orgs.map(o => [o.id, o.name]));
    body = `<div class="flex justify-end mb-3"><button class="btn btn-gold" onclick="editChallenge()">＋ Marafon</button></div><div class="grid md:grid-cols-2 gap-4">${S.cache.orgCh.map(c => {
      const st = !c.active ? ['o‘chiq', 'bg-slate-200'] : c.ends_on < today ? ['yakunlangan', 'bg-slate-100 text-slate-600'] : c.starts_on > today ? ['kutilmoqda', 'bg-amber-100 text-amber-700'] : ['davom etmoqda', 'bg-emerald-100 text-emerald-700'];
      return `<div class="card"><div class="flex justify-between gap-2"><div class="font-black">🏁 ${esc(c.title)}</div><span class="badge ${st[1]}">${st[0]}</span></div>
        <div class="text-xs text-slate-500 mt-1">${c.org_id ? '🏢 ' + esc(on.get(c.org_id) || '') : '🌍 Barcha tashkilotlar'} · ${fmtDay(c.starts_on)} – ${fmtDay(c.ends_on)} · maqsad ${c.goal_min} daq${c.book_ids?.length ? ` · 📚 ${c.book_ids.length} kitob` : ''}</div>
        ${c.description ? `<div class="text-sm mt-2">${esc(c.description)}</div>` : ''}${c.prize ? `<div class="text-sm mt-1">🎁 ${esc(c.prize)}</div>` : ''}
        <div class="flex gap-2 mt-3"><button class="btn btn-soft btn-sm" onclick="challengeResults(${c.id})">📊 Natijalar</button><button class="btn btn-soft btn-sm" onclick="editChallenge(${c.id})">✏️</button><button class="btn btn-soft btn-sm" onclick="delChallenge(${c.id})">🗑</button></div></div>`;
    }).join('') || '<div class="card text-slate-400 md:col-span-2">Marafon yo‘q. Masalan: «Mustaqillik oyligi: 30 kunda 600 daqiqa», «Navoiy asarlari marafoni».</div>'}</div>`;
  }
  $('view').innerHTML = page('Korporativ mutolaa', 'Tashkilotlar xodimlari uchun kitobxonlik dasturi: taklif kodi, bo‘limlar bellashuvi, marafonlar va rahbarga analitika',
    `<input type="month" class="inp" style="width:auto" value="${S.corpMonth}" onchange="S.corpMonth=this.value;render()"><button class="btn btn-gold" onclick="editOrg()">＋ Tashkilot</button>`) + `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">${stat('🏢', 'Tashkilotlar', S.cache.orgs.filter(o => o.active).length)}${stat('👥', 'Korporativ kitobxonlar', totM)}${stat('🔥', 'Bu oy faol', `${totA}<span class="text-base text-slate-400"> (${totM ? Math.round(totA / totM * 100) : 0}%)</span>`)}${stat('⏱', 'Mutolaa (soat)', sum0(totMin / 60))}</div>
    <div class="seg mb-4">${tabs.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" onclick="S.corpTab='${k}';render()">${l}</button>`).join('')}</div>${body}`;
};

async function orgDetail(id) {
  const o = (S.cache.orgs || []).find(x => x.id === id) || (await sb.from('ka_orgs').select('*').eq('id', id).single()).data;
  if (!o) { S.orgId = null; return render(); }
  const [from, to] = monthRange(S.corpMonth);
  const { data } = await sb.rpc('ka_org_stats', { p_org: id, p_from: from, p_to: to });
  const R = (data || []).sort((a, b) => b.minutes - a.minutes);
  S.cache.orgStats = { o, R };
  const tot = R.reduce((s, r) => s + r.minutes, 0), act = R.filter(r => r.minutes > 0).length, fin = R.reduce((s, r) => s + r.finished, 0);
  const D = {}; R.forEach(r => { const k = r.dept || 'Umumiy'; D[k] = D[k] || { n: 0, a: 0, m: 0 }; D[k].n++; D[k].m += r.minutes; if (r.minutes) D[k].a++; });
  const deps = Object.entries(D).map(([k, v]) => ({ k, ...v, avg: Math.round(v.m / v.n) })).sort((a, b) => b.avg - a.avg);
  const mx = Math.max(1, ...deps.map(d => d.avg));
  const link = orgLink(o);
  $('view').innerHTML = page(`🏢 ${esc(o.name)}`, `${ORG_KINDS[o.kind] || ''}${o.inn ? ' · STIR ' + esc(o.inn) : ''}${o.contact_name ? ' · ' + esc(o.contact_name) : ''}${o.phone ? ' · ' + esc(o.phone) : ''}`,
    `<button class="btn btn-soft" onclick="S.orgId=null;render()">← Orqaga</button><input type="month" class="inp" style="width:auto" value="${S.corpMonth}" onchange="S.corpMonth=this.value;render()">
     <button class="btn btn-soft" onclick="exportOrg()">📥 Excel</button><button class="btn btn-soft" onclick="printOrgReport()">🖨 Hisobot</button><button class="btn btn-soft" onclick="printOrgPoster(${id})">🪧 QR-afisha</button><button class="btn btn-gold" onclick="editOrg(${id})">✏️ Tahrirlash</button>`) + `
    <div class="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">${stat('👥', 'Xodimlar', `${R.length}<span class="text-base text-slate-400">/${o.seats}</span>`)}${stat('🔥', 'Faol', `${act}<span class="text-base text-slate-400"> (${R.length ? Math.round(act / R.length * 100) : 0}%)</span>`)}${stat('⏱', 'Mutolaa (soat)', (tot / 60).toFixed(1))}${stat('📈', 'O‘rtacha (daq/kishi)', R.length ? Math.round(tot / R.length) : 0)}${stat('✅', 'Tugatilgan kitob', fin)}</div>
    <div class="grid lg:grid-cols-3 gap-4">
      <div class="lg:col-span-2 card overflow-x-auto"><h3 class="font-black mb-3">👥 Xodimlar (${esc(S.corpMonth)})</h3>
        <table class="w-full text-sm"><thead><tr class="text-left text-xs text-slate-500"><th class="py-2">#</th><th>F.I.Sh.</th><th>Bo‘lim</th><th class="text-right">Daqiqa</th><th class="text-right">Kun</th><th class="text-right">Tugatgan</th><th class="text-right">Test</th><th class="text-right">Oxirgi</th></tr></thead>
        <tbody>${R.map((r, i) => `<tr class="border-t border-slate-100 ${r.minutes ? '' : 'text-slate-400'}"><td class="py-2">${i + 1}</td><td class="font-bold">${r.minutes ? '' : '💤 '}${esc(r.full_name)}${o.manager_member_id === r.member_id ? ' <span class="badge bg-sky-100 text-sky-700">mas’ul</span>' : ''}</td><td>${esc(r.dept || '—')}</td><td class="text-right font-black">${r.minutes}</td><td class="text-right">${r.days}</td><td class="text-right">${r.finished}</td><td class="text-right">${r.tests}</td><td class="text-right text-xs">${r.last_day ? fmtDay(r.last_day) : '—'}</td></tr>`).join('') || '<tr><td colspan="8" class="py-6 text-center text-slate-400">Hali xodim qo‘shilmagan. Ularga taklif havolasini yuboring →</td></tr>'}</tbody></table></div>
      <div class="grid gap-4 content-start">
        <div class="card"><h3 class="font-black mb-2">🔗 Taklif</h3><div class="text-3xl font-black font-mono tracking-[.25em] text-center py-2 rounded-xl bg-slate-50">${esc(o.join_code)}</div>
          ${link ? `<div class="text-xs break-all mt-2 text-slate-500">${esc(link)}</div><button class="btn btn-soft btn-sm mt-2" onclick="navigator.clipboard.writeText('${esc(link)}');toast('Nusxa olindi')">📋 Havolani nusxalash</button>` : '<div class="text-xs text-amber-600 mt-2">Bot username sozlanmagan</div>'}
          <div class="text-xs text-slate-500 mt-2">Yoki botda: <code>/jamoa ${esc(o.join_code)}</code></div></div>
        <div class="card"><h3 class="font-black mb-3">🏬 Bo‘limlar bellashuvi</h3>${deps.map((d, i) => `<div class="mb-3"><div class="flex justify-between text-sm"><span class="font-bold">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1 + '.'} ${esc(d.k)}</span><span><b>${d.avg}</b> daq · ${d.a}/${d.n}</span></div><div class="h-2.5 rounded-full bg-slate-100 overflow-hidden mt-1"><div class="h-full rounded-full" style="width:${Math.round(d.avg / mx * 100)}%;background:linear-gradient(90deg,#0ea5e9,#6366f1)"></div></div></div>`).join('') || '<div class="text-sm text-slate-400">—</div>'}</div>
        <div class="card text-sm"><h3 class="font-black mb-2">⚙️ Shartlar</h3>
          <div>💎 Korporativ obuna: <b>${o.premium ? 'pullik kitoblar ochiq' : 'yo‘q'}</b></div><div>🎯 Kunlik maqsad: <b>${o.goal_min} daq</b></div><div>📅 Muddat: <b>${o.valid_until ? fmtDay(o.valid_until) : 'muddatsiz'}</b></div>
          <div>📨 Oylik hisobot: <b>${o.manager_member_id ? 'mas’ulga Telegram orqali (har oy 1-sanada)' : 'mas’ul tanlanmagan'}</b></div>${o.note ? `<div class="text-slate-500 mt-1">${esc(o.note)}</div>` : ''}</div>
      </div></div>`;
}

window.editOrg = async id => {
  const o = (S.cache.orgs || []).find(x => x.id === id) || { kind: 'korxona', seats: 50, goal_min: 15, premium: true, active: true, departments: [] };
  const { data: mem } = id ? await sb.from('ka_members').select('id,full_name,org_dept').eq('org_id', id).order('full_name') : { data: [] };
  modal(`<h2 class="font-serif text-2xl font-black mb-4">🏢 ${id ? 'Tashkilotni tahrirlash' : 'Yangi tashkilot'}</h2><div class="grid gap-3">
    <label class="f">Nomi *<input id="og-n" class="inp" value="${esc(o.name || '')}" placeholder="Masalan: «Navoiyazot» AJ"></label>
    <div class="grid grid-cols-2 gap-2"><label class="f">Turi<select id="og-k" class="inp">${Object.entries(ORG_KINDS).map(([k, l]) => `<option value="${k}" ${o.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="f">STIR (INN)<input id="og-i" class="inp" value="${esc(o.inn || '')}"></label></div>
    <div class="grid grid-cols-2 gap-2"><label class="f">Mas’ul shaxs (HR)<input id="og-c" class="inp" value="${esc(o.contact_name || '')}"></label><label class="f">Telefon<input id="og-p" class="inp" value="${esc(o.phone || '')}"></label></div>
    <div class="grid grid-cols-3 gap-2"><label class="f">Joylar soni<input id="og-s" type="number" min="1" class="inp" value="${o.seats}"></label><label class="f">Amal qilish muddati<input id="og-v" type="date" class="inp" value="${o.valid_until || ''}"></label><label class="f">Kunlik maqsad (daq)<input id="og-g" type="number" min="5" max="240" class="inp" value="${o.goal_min}"></label></div>
    <label class="f">Bo‘limlar (har qatorda bittadan; bo‘sh bo‘lsa so‘ralmaydi)<textarea id="og-d" class="inp" rows="4" placeholder="Buxgalteriya&#10;Kadrlar bo‘limi&#10;IT bo‘limi">${esc((o.departments || []).join('\n'))}</textarea></label>
    ${id ? `<label class="f">Oylik hisobot oluvchi mas’ul (Telegram)<select id="og-m" class="inp"><option value="">— tanlanmagan —</option>${(mem || []).map(m => `<option value="${m.id}" ${o.manager_member_id === m.id ? 'selected' : ''}>${esc(m.full_name)}${m.org_dept ? ' · ' + esc(m.org_dept) : ''}</option>`).join('')}</select><span class="text-xs text-slate-400">Mas’ul ilovada «📊 Rahbar» panelini ko‘radi va har oy hisobot oladi</span></label>` : ''}
    <label class="f">Izoh (shartnoma № va h.k.)<input id="og-x" class="inp" value="${esc(o.note || '')}"></label>
    <div class="flex gap-4 text-sm"><label class="flex items-center gap-2"><input type="checkbox" id="og-pr" ${o.premium ? 'checked' : ''}> Korporativ obuna (pullik kitoblar ochiq)</label><label class="flex items-center gap-2"><input type="checkbox" id="og-a" ${o.active ? 'checked' : ''}> Faol</label></div>
    <button class="btn btn-gold" onclick="saveOrg(${id || 0})">💾 Saqlash</button>${id ? `<button class="btn btn-soft" onclick="delOrg(${id})">🗑 O‘chirish</button>` : ''}</div>`);
};
window.saveOrg = async id => {
  const name = $('og-n').value.trim(); if (!name) return toast('Nomini yozing', false);
  const row = { name, kind: $('og-k').value, inn: $('og-i').value.trim() || null, contact_name: $('og-c').value.trim() || null, phone: $('og-p').value.trim() || null,
    seats: Math.max(1, Number($('og-s').value) || 50), valid_until: $('og-v').value || null, goal_min: Math.min(240, Math.max(5, Number($('og-g').value) || 15)),
    departments: [...new Set($('og-d').value.split('\n').map(x => x.trim()).filter(Boolean))], note: $('og-x').value.trim() || null, premium: $('og-pr').checked, active: $('og-a').checked };
  if (id && $('og-m')) row.manager_member_id = Number($('og-m').value) || null;
  const { data, error } = id ? await sb.from('ka_orgs').update(row).eq('id', id).select().single() : await sb.from('ka_orgs').insert(row).select().single();
  if (chk(error, 'Saqlandi')) { closeModal(); S.orgId = data?.id || id || null; render(); }
};
window.delOrg = async id => {
  if (!confirm('Tashkilot o‘chirilsinmi? Xodimlar akademiyada qoladi, faqat tashkilotdan uziladi.')) return;
  const { error } = await sb.from('ka_orgs').delete().eq('id', id);
  if (chk(error, 'O‘chirildi')) { closeModal(); S.orgId = null; render(); }
};
window.exportOrg = async () => {
  await loadXlsx();
  const { o, R } = S.cache.orgStats;
  const rows = R.map((r, i) => ({ '№': i + 1, 'F.I.Sh.': r.full_name, 'Bo‘lim': r.dept || '', 'Mutolaa (daq)': r.minutes, 'Faol kunlar': r.days, 'Tugatgan kitob': r.finished, 'Test topshirgan': r.tests, 'Oxirgi mutolaa': r.last_day || '', 'Qo‘shilgan': fmtDay(r.joined_at) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Xodimlar');
  XLSX.writeFile(wb, `Korporativ_${o.name.replace(/[^\wА-Яа-яЁё‘’ ]+/g, '').slice(0, 30)}_${S.corpMonth}.xlsx`);
};
window.printOrgReport = () => {
  const { o, R } = S.cache.orgStats;
  const tot = R.reduce((s, r) => s + r.minutes, 0), act = R.filter(r => r.minutes > 0).length;
  const D = {}; R.forEach(r => { const k = r.dept || 'Umumiy'; D[k] = D[k] || { n: 0, a: 0, m: 0, f: 0 }; D[k].n++; D[k].m += r.minutes; D[k].f += r.finished; if (r.minutes) D[k].a++; });
  printHtml('Korporativ mutolaa hisoboti', `<style>h1{font-size:15pt;text-align:center;margin:0}h2{font-size:11pt;text-align:center;font-weight:400;margin:2mm 0 6mm}h3{font-size:11pt;margin:6mm 0 2mm}table{width:100%;border-collapse:collapse;font-size:9.5pt}td,th{border:1px solid #888;padding:1.4mm 2mm}th{background:#eee}td.v{text-align:right}.kp{display:grid;grid-template-columns:repeat(5,1fr);gap:3mm;margin-bottom:4mm}.kp div{border:1px solid #ccc;border-radius:2mm;padding:2mm;text-align:center}.kp b{display:block;font-size:14pt}.sign{margin-top:12mm;display:flex;justify-content:space-between;font-size:10pt}</style>
    <h1>KORPORATIV MUTOLAA DASTURI HISOBOTI</h1><h2>${esc(o.name)} · ${esc(S.corpMonth)} · ${esc(S.settings.library?.name || 'Kitobxonlik Akademiyasi')}</h2>
    <div class="kp"><div><b>${R.length}</b>xodim</div><div><b>${act}</b>faol (${R.length ? Math.round(act / R.length * 100) : 0}%)</div><div><b>${(tot / 60).toFixed(1)}</b>soat mutolaa</div><div><b>${R.length ? Math.round(tot / R.length) : 0}</b>daq/kishi</div><div><b>${R.reduce((s, r) => s + r.finished, 0)}</b>kitob tugatildi</div></div>
    <h3>Bo‘limlar kesimida</h3><table><tr><th>Bo‘lim</th><th>Xodim</th><th>Faol</th><th>Jami daq</th><th>O‘rtacha daq</th><th>Tugatilgan</th></tr>${Object.entries(D).sort((a, b) => b[1].m / b[1].n - a[1].m / a[1].n).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="v">${v.n}</td><td class="v">${v.a}</td><td class="v">${v.m}</td><td class="v">${Math.round(v.m / v.n)}</td><td class="v">${v.f}</td></tr>`).join('')}</table>
    <h3>Xodimlar kesimida</h3><table><tr><th>№</th><th>F.I.Sh.</th><th>Bo‘lim</th><th>Daqiqa</th><th>Kun</th><th>Tugatgan</th><th>Test</th></tr>${R.map((r, i) => `<tr><td class="v">${i + 1}</td><td>${esc(r.full_name)}</td><td>${esc(r.dept || '')}</td><td class="v">${r.minutes}</td><td class="v">${r.days}</td><td class="v">${r.finished}</td><td class="v">${r.tests}</td></tr>`).join('')}</table>
    <div class="sign"><span>Dastur mas’uli: ____________________</span><span>Tashkilot vakili: ____________________</span></div>`);
};
window.printOrgPoster = async id => {
  const o = S.cache.orgStats?.o; const link = orgLink(o);
  if (!link) return toast('Avval sozlamalarda bot username kiriting', false);
  await loadQr();
  printHtml('QR-afisha', `<style>.pst{width:180mm;margin:0 auto;text-align:center;border-radius:8mm;overflow:hidden;border:1px solid #ddd;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pt{background:linear-gradient(135deg,#0f172a,#1e3a8a 55%,#0ea5e9);color:#fff;padding:12mm 10mm}.pt small{letter-spacing:.2em;font-size:10pt;opacity:.8}.pt h1{font-size:28pt;margin:3mm 0}.pt p{font-size:13pt;margin:0;opacity:.9}.pq{padding:10mm}.pq svg{width:80mm;height:80mm;margin:0 auto}.cd{font-family:monospace;font-size:30pt;font-weight:900;letter-spacing:.3em;margin-top:5mm}.st{display:flex;justify-content:space-around;font-size:11pt;padding:0 10mm 10mm}</style>
    <div class="pst"><div class="pt"><small>KORPORATIV MUTOLAA</small><h1>${esc(o.name)}</h1><p>Jamoa bilan birga o‘qiymiz! 📚 Kuniga ${o.goal_min} daqiqa — kitob, audio, marafonlar</p></div>
    <div class="pq">${qrSvg(link, 6)}<div style="font-size:12pt;margin-top:4mm">Telefon kamerasi bilan skanerlang yoki botda yozing:</div><div class="cd">/jamoa ${esc(o.join_code)}</div></div>
    <div class="st"><span>📖 Ilovada o‘qish</span><span>🎧 Audio kitoblar</span><span>🏆 Bo‘limlar bellashuvi</span></div></div>`);
};

window.editChallenge = async id => {
  const c = (S.cache.orgCh || []).find(x => x.id === id) || { goal_min: 300, starts_on: isoDay(), ends_on: isoDay(new Date(Date.now() + 29 * 864e5)), book_ids: [], active: true };
  const { data: books } = await sb.from('ka_books').select('id,title,author').eq('active', true).order('title');
  const sel = new Set(c.book_ids || []);
  modal(`<h2 class="font-serif text-2xl font-black mb-4">🏁 ${id ? 'Marafonni tahrirlash' : 'Yangi mutolaa marafoni'}</h2><div class="grid gap-3">
    <label class="f">Nomi *<input id="ch-t" class="inp" value="${esc(c.title || '')}" placeholder="Masalan: «Navoiy oyligi — 30 kunda 600 daqiqa»"></label>
    <label class="f">Kim uchun<select id="ch-o" class="inp"><option value="">🌍 Barcha tashkilotlar (o‘zaro bellashuv)</option>${(S.cache.orgs || []).map(o => `<option value="${o.id}" ${c.org_id === o.id ? 'selected' : ''}>🏢 ${esc(o.name)}</option>`).join('')}</select></label>
    <div class="grid grid-cols-3 gap-2"><label class="f">Boshlanishi<input id="ch-s" type="date" class="inp" value="${c.starts_on}"></label><label class="f">Tugashi<input id="ch-e" type="date" class="inp" value="${c.ends_on}"></label><label class="f">Maqsad (daq)<input id="ch-g" type="number" min="1" class="inp" value="${c.goal_min}"></label></div>
    <label class="f">Tavsif<input id="ch-d" class="inp" value="${esc(c.description || '')}"></label>
    <label class="f">Sovrin<input id="ch-p" class="inp" value="${esc(c.prize || '')}" placeholder="Masalan: g‘oliblarga sertifikat va kitob to‘plami"></label>
    <div class="text-sm font-bold">Marafon kitoblari (ixtiyoriy)</div>
    <div class="max-h-48 overflow-auto border rounded-xl p-2">${(books || []).map(b => `<label class="flex items-center gap-2 text-sm py-1"><input type="checkbox" class="ch-b" value="${b.id}" ${sel.has(b.id) ? 'checked' : ''}> ${esc(b.title)} <span class="text-slate-400 text-xs">${esc(b.author || '')}</span></label>`).join('')}</div>
    <label class="flex items-center gap-2 text-sm"><input type="checkbox" id="ch-a" ${c.active ? 'checked' : ''}> Faol</label>
    <button class="btn btn-gold" onclick="saveChallenge(${id || 0})">💾 Saqlash</button></div>`);
};
window.saveChallenge = async id => {
  const title = $('ch-t').value.trim(); if (!title) return toast('Nomini yozing', false);
  if ($('ch-e').value < $('ch-s').value) return toast('Tugash sanasi boshlanishdan oldin bo‘lmasin', false);
  const row = { title, org_id: Number($('ch-o').value) || null, starts_on: $('ch-s').value, ends_on: $('ch-e').value, goal_min: Math.max(1, Number($('ch-g').value) || 300),
    description: $('ch-d').value.trim() || null, prize: $('ch-p').value.trim() || null, active: $('ch-a').checked, book_ids: [...document.querySelectorAll('.ch-b:checked')].map(x => Number(x.value)) };
  const { error } = id ? await sb.from('ka_org_challenges').update(row).eq('id', id) : await sb.from('ka_org_challenges').insert(row);
  if (chk(error, 'Saqlandi')) { closeModal(); S.corpTab = 'ch'; render(); }
};
window.delChallenge = async id => { if (!confirm('Marafon o‘chirilsinmi?')) return; const { error } = await sb.from('ka_org_challenges').delete().eq('id', id); if (chk(error, 'O‘chirildi')) render(); };
window.challengeResults = async id => {
  const c = S.cache.orgCh.find(x => x.id === id);
  const end = c.ends_on < isoDay() ? c.ends_on : isoDay();
  const orgs = c.org_id ? S.cache.orgs.filter(o => o.id === c.org_id) : S.cache.orgs.filter(o => o.active);
  const all = [];
  for (const o of orgs) { const { data } = await sb.rpc('ka_org_stats', { p_org: o.id, p_from: c.starts_on, p_to: end }); (data || []).forEach(r => all.push({ ...r, org: o.name })); }
  all.sort((a, b) => b.minutes - a.minutes);
  const done = all.filter(r => r.minutes >= c.goal_min);
  modal(`<h2 class="font-serif text-2xl font-black mb-1">📊 ${esc(c.title)}</h2><div class="text-sm text-slate-500 mb-4">${fmtDay(c.starts_on)} – ${fmtDay(c.ends_on)} · maqsad ${c.goal_min} daq · bajarganlar: <b>${done.length}</b> / ${all.length}</div>
    <div class="max-h-[60vh] overflow-auto"><table class="w-full text-sm"><tr class="text-left text-xs text-slate-500"><th>#</th><th>F.I.Sh.</th><th>Tashkilot</th><th class="text-right">Daqiqa</th><th></th></tr>${all.map((r, i) => `<tr class="border-t border-slate-100"><td class="py-1.5">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</td><td class="font-bold">${esc(r.full_name)}</td><td class="text-xs">${esc(r.org)}${r.dept ? ' · ' + esc(r.dept) : ''}</td><td class="text-right font-black">${r.minutes}</td><td>${r.minutes >= c.goal_min ? '✅' : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="py-6 text-center text-slate-400">Ishtirokchi yo‘q</td></tr>'}</table></div>`);
};

// =========================================================
// 📚 To'plamlar (Mini App'da tanlangan kitoblar jamlanmasi) va ilovadagi mutolaa statistikasi
// =========================================================
VIEWS.collections = async () => {
  const [{ data: cols }, { data: books }, { data: days }, { data: rd }] = await Promise.all([
    sb.from('ka_collections').select('*').order('sort').order('id'),
    sb.from('ka_books').select('id,title,author,cover_url').eq('active', true).order('title'),
    sb.from('ka_reading_days').select('member_id,day,seconds').gte('day', isoDay(new Date(Date.now() - 29 * 864e5))),
    sb.from('ka_reading').select('status,book_id,seconds,book:ka_books(title)').limit(5000)
  ]);
  S.cache.cols = cols || []; S.cache.colBooks = books || [];
  const D = days || [], R = rd || [];
  const min = Math.round(D.reduce((s, d) => s + d.seconds, 0) / 60), readers = new Set(D.map(d => d.member_id)).size;
  const today = isoDay(), todayR = new Set(D.filter(d => d.day === today).map(d => d.member_id)).size;
  const top = {}; R.forEach(r => { const t = r.book?.title; if (t) top[t] = (top[t] || 0) + r.seconds; });
  const bm = Object.fromEntries((books || []).map(b => [b.id, b]));
  $('view').innerHTML = page('To‘plamlar va mutolaa', 'Ilovadagi kitob jamlanmalari hamda ilova ichida o‘qish/tinglash statistikasi', '<button class="btn btn-gold" onclick="editCol()">＋ To‘plam</button>') + `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">${stat('⏱', '30 kunda mutolaa (daq.)', sum0(min))}${stat('👥', '30 kunda o‘quvchilar', readers)}${stat('🔥', 'Bugun o‘qiganlar', todayR)}${stat('✅', 'Ilovada tugatilgan', R.filter(r => r.status === 'finished').length)}</div>
    <div class="grid lg:grid-cols-3 gap-4">
      <div class="lg:col-span-2 grid sm:grid-cols-2 gap-4 content-start">
        ${S.cache.cols.map(c => `<div class="card relative overflow-hidden" style="background:linear-gradient(135deg, ${esc(c.color || '#7c3aed')}, #1e1b4b);color:#fff">
          <div class="text-5xl absolute right-2 bottom-0 opacity-30">${esc(c.emoji || '📚')}</div>
          <div class="font-black text-lg relative pr-12">${esc(c.emoji || '')} ${esc(c.title)}</div><div class="text-xs opacity-80 relative pr-12">${esc(c.description || '')}</div>
          <div class="text-xs mt-2 opacity-90">${(c.book_ids || []).map(i => esc(bm[i]?.title || '')).filter(Boolean).slice(0, 4).join(' · ')}${c.book_ids?.length > 4 ? ' …' : ''}</div>
          <div class="flex items-center gap-2 mt-3 relative"><span class="badge bg-white/20 text-white">${c.book_ids?.length || 0} kitob</span>${c.active ? '' : '<span class="badge bg-white/20 text-white">yashirin</span>'}
            <button class="btn btn-soft btn-sm ml-auto" onclick="editCol(${c.id})">✏️</button><button class="btn btn-soft btn-sm" onclick="delCol(${c.id})">🗑</button></div></div>`).join('') || '<div class="card text-slate-400 sm:col-span-2">Hali to‘plam yo‘q. Masalan: «Yozgi ta’til uchun 10 kitob», «Jadidlar merosi», «1–4-sinf o‘quvchilariga».</div>'}
      </div>
      <div class="card"><h3 class="font-black mb-3">⏱ Eng ko‘p o‘qilgan (ilovada)</h3>${Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, s], i) => `<div class="flex justify-between text-sm py-1 border-b border-slate-100"><span>${i + 1}. ${esc(t)}</span><b>${Math.round(s / 60)} daq</b></div>`).join('') || '<div class="text-sm text-slate-400">Hali ma’lumot yo‘q</div>'}</div>
    </div>`;
};
window.editCol = id => {
  const c = S.cache.cols.find(x => x.id === id) || { emoji: '📚', color: '#7c3aed', book_ids: [], active: true, sort: 0 };
  const sel = new Set(c.book_ids || []);
  modal(`<h2 class="font-serif text-2xl font-black mb-4">📚 ${id ? 'To‘plamni tahrirlash' : 'Yangi to‘plam'}</h2><div class="grid gap-3">
    <div class="grid grid-cols-4 gap-2"><label class="f">Emoji<input id="cl-e" class="inp" value="${esc(c.emoji || '')}" maxlength="4"></label><label class="f col-span-2">Nomi *<input id="cl-t" class="inp" value="${esc(c.title || '')}"></label><label class="f">Rang<input id="cl-c" type="color" class="inp h-[42px]" value="${esc(c.color || '#7c3aed')}"></label></div>
    <label class="f">Tavsif<input id="cl-d" class="inp" value="${esc(c.description || '')}"></label>
    <div class="grid grid-cols-2 gap-2"><label class="f">Tartib<input id="cl-s" type="number" class="inp" value="${c.sort || 0}"></label><label class="flex items-center gap-2 text-sm mt-6"><input type="checkbox" id="cl-a" ${c.active ? 'checked' : ''}> Ilovada ko‘rinsin</label></div>
    <input class="inp" placeholder="🔎 Kitob qidirish" oninput="document.querySelectorAll('.cl-row').forEach(r=>r.style.display=r.textContent.toLowerCase().includes(this.value.toLowerCase())?'':'none')">
    <div class="max-h-64 overflow-auto border rounded-xl p-2">${S.cache.colBooks.map(b => `<label class="cl-row flex items-center gap-2 text-sm py-1"><input type="checkbox" class="cl-b" value="${b.id}" ${sel.has(b.id) ? 'checked' : ''}> ${esc(b.title)} <span class="text-slate-400 text-xs">${esc(b.author || '')}</span></label>`).join('')}</div>
    <button class="btn btn-gold" onclick="saveCol(${id || 0})">💾 Saqlash</button></div>`);
};
window.saveCol = async id => {
  const title = $('cl-t').value.trim(); if (!title) return toast('Nomini yozing', false);
  const old = S.cache.cols.find(x => x.id === id)?.book_ids || [];
  const picked = [...document.querySelectorAll('.cl-b:checked')].map(x => Number(x.value));
  const ids = [...old.filter(i => picked.includes(i)), ...picked.filter(i => !old.includes(i))];
  const row = { title, emoji: $('cl-e').value.trim() || '📚', color: $('cl-c').value, description: $('cl-d').value.trim() || null, sort: Number($('cl-s').value) || 0, active: $('cl-a').checked, book_ids: ids };
  const { error } = id ? await sb.from('ka_collections').update(row).eq('id', id) : await sb.from('ka_collections').insert(row);
  if (chk(error, 'Saqlandi')) { closeModal(); render(); }
};
window.delCol = async id => { if (!confirm('To‘plam o‘chirilsinmi?')) return; const { error } = await sb.from('ka_collections').delete().eq('id', id); if (chk(error, 'O‘chirildi')) render(); };

// =========================================================
// 👨‍👩‍👧 «1+3» loyihasi: qarindoshlar, va'dalar, ota-onaga xabarlar
// =========================================================
VIEWS.family = async () => {
  $('view').innerHTML = page('«1+3» loyihasi', '1 kitobxon + 3 yaqin inson: ota-onalar bazasi, trigger xabarlar va ota-onalik va’dalari') + '<div class="text-slate-400">⏳</div>';
  const [{ data: rels }, { data: pls }, { data: notes }] = await Promise.all([
    sb.from('ka_relatives').select('*, child:ka_members(full_name,age,grade)').order('id', { ascending: false }),
    sb.from('ka_pledges').select('*, child:ka_members(full_name), rel:ka_relatives(relation,full_name)').order('id', { ascending: false }),
    sb.from('ka_parent_notes').select('id,kind,created_at,member:ka_members(full_name),rel:ka_relatives(relation,full_name),book:ka_books(title)').order('id', { ascending: false }).limit(40)
  ]);
  const R = rels || [], P = pls || [];
  const K = { start: '📖 Boshladi', finish: '🌟 Tashakkurnoma', motivation: '💐 Tavsiya + audio', pledge_due: '🎯 Va’da vaqti', pledge_remind: '⏰ Eslatma' };
  const ST = { active: ['⏳ G‘alabani kutmoqda', 'bg-slate-100 text-slate-600'], due: ['🎯 Bajarilishi kerak', 'bg-amber-100 text-amber-700'], fulfilled: ['✅ Bajarildi', 'bg-emerald-100 text-emerald-700'], cancelled: ['Bekor', 'bg-slate-100'] };
  S.cache.pledges = P;
  $('view').innerHTML = page('«1+3» loyihasi', '1 kitobxon + 3 yaqin inson: ota-onalar bazasi, trigger xabarlar va ota-onalik va’dalari', `<button class="btn btn-soft" onclick="exportFamily()">⬇️ Ota-onalar bazasi (Excel)</button>`) + `
    <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
      ${stat('👨‍👩‍👧', 'Qarindoshlar', R.length)}${stat('✅', 'Botga ulangan', R.filter(r => r.linked_at).length)}
      ${stat('🤝', 'Va’dalar', P.length)}${stat('🎯', 'Bajarilishi kutilmoqda', P.filter(p => p.status === 'due').length)}${stat('🎁', 'Bajarildi', P.filter(p => p.status === 'fulfilled').length)}
    </div>
    <div class="card mt-4"><h3 class="font-black mb-1">⚙️ Avtomatik ssenariy</h3>
      <div class="grid md:grid-cols-3 gap-3 text-sm mt-2">
        <div class="p-3 rounded-xl bg-sky-50"><b>1. Kitobni boshladi</b><br><span class="text-slate-600">Ota-onaga xabar + annotatsiya</span></div>
        <div class="p-3 rounded-xl bg-amber-50"><b>2. Kitobni tugatdi</b><br><span class="text-slate-600">Tashakkurnoma + annotatsiya + taqriz (kitob kartochkasidagi «Taqriz»)</span></div>
        <div class="p-3 rounded-xl bg-emerald-50"><b>3. Har 4 kitobda</b><br><span class="text-slate-600">Motivatsion xabar + yoshiga mos kitob va audiokitob tavsiyasi</span></div>
      </div></div>
    <div class="grid lg:grid-cols-2 gap-4 mt-4">
      <div class="card overflow-x-auto"><h3 class="font-black mb-2">🤝 Ota-onalik va’dalari</h3><table class="tbl"><thead><tr><th>Kitobxon</th><th>Kim</th><th>Va’da</th><th>Holat</th></tr></thead><tbody>
        ${P.map(p => `<tr><td class="font-semibold">${esc(p.child?.full_name)}</td><td class="text-xs">${esc(p.rel?.relation || '')}<div class="text-slate-400">${esc(p.rel?.full_name || '')}</div></td>
          <td class="text-sm">${{ kitob: '📚', sovga: '🎁', safar: '✈️', boshqa: '✍️' }[p.kind] || ''} ${esc(p.text)}${p.due_reason ? `<div class="text-[11px] text-amber-700">🏆 ${esc(p.due_reason)}</div>` : ''}</td>
          <td><span class="badge ${ST[p.status][1]}">${ST[p.status][0]}</span>${p.report_file_id ? `<button class="text-xs text-sky-600 block mt-1" onclick="viewPhoto('${esc(p.report_file_id)}')">📸 hisobot</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="text-center text-slate-400 py-6">Hali va’da yo‘q</td></tr>'}
      </tbody></table></div>
      <div class="card"><h3 class="font-black mb-2">📨 Ota-onalarga yuborilgan xabarlar</h3><div class="space-y-1.5 max-h-[420px] overflow-auto">
        ${(notes || []).map(n => `<div class="flex gap-2 text-sm"><span class="badge bg-slate-100 whitespace-nowrap">${K[n.kind] || n.kind}</span><div class="flex-1 min-w-0"><b>${esc(n.rel?.relation)}</b> ← ${esc(n.member?.full_name)}${n.book?.title ? ` · «${esc(n.book.title)}»` : ''}</div><span class="text-[11px] text-slate-400 whitespace-nowrap">${fmt(n.created_at)}</span></div>`).join('') || '<div class="text-slate-400 text-sm">Hali xabar yo‘q</div>'}
      </div></div>
    </div>
    <div class="card mt-4 overflow-x-auto"><h3 class="font-black mb-2">👨‍👩‍👧 Ota-onalar bazasi</h3><table class="tbl"><thead><tr><th>Kitobxon</th><th>Qarindosh</th><th>F.I.Sh.</th><th>Telefon</th><th>Telegram</th><th>Bot</th></tr></thead><tbody>
      ${R.map(r => `<tr><td class="font-semibold">${esc(r.child?.full_name)}${r.child?.grade ? ` <span class="text-xs text-slate-400">${r.child.grade}-sinf</span>` : ''}</td><td>${esc(r.relation)}</td><td>${esc(r.full_name || '')}</td><td class="text-xs">${esc(r.phone || '')}</td><td class="text-xs">${r.tg_username ? '@' + esc(r.tg_username) : ''}</td><td>${r.linked_at ? '<span class="badge bg-emerald-100 text-emerald-700">✅ ulangan</span>' : '<span class="badge bg-slate-100 text-slate-500">⏳ havola</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="text-center text-slate-400 py-6">Kitobxonlar botdagi «👨‍👩‍👧 1+3 Oila» bo‘limida yaqinlarini qo‘shadi</td></tr>'}
    </tbody></table></div>`;
  S.cache.rels = R;
};
window.viewPhoto = async fid => { try { const u = await mediaUrl(fid); modal(`<img src="${u}" class="w-full rounded-xl">`); } catch (e) { toast(e.message, false); } };
window.exportFamily = async () => {
  await loadXlsx();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(S.cache.rels.map(r => ({ Kitobxon: r.child?.full_name, Qarindoshlik: r.relation, 'F.I.Sh.': r.full_name, Telefon: r.phone, Telegram: r.tg_username ? '@' + r.tg_username : '', Botga_ulangan: r.linked_at ? 'ha' : 'yo‘q' }))), 'Ota-onalar');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(S.cache.pledges.map(p => ({ Kitobxon: p.child?.full_name, Kim: p.rel?.relation, "Va’da": p.text, Holat: p.status, Sabab: p.due_reason || '' }))), 'Va’dalar');
  XLSX.writeFile(wb, '1+3_ota-onalar.xlsx');
};

// =========================================================
// ⚔️ Jang: turnirlar va setka (jonli)
// =========================================================
VIEWS.battle = async () => {
  const [{ data: tours }, { data: free }] = await Promise.all([
    sb.from('ka_tournaments').select('*').order('id', { ascending: false }),
    sb.from('ka_battles').select('id,status,a_score,b_score,winner_id,created_at,a:ka_members!ka_battles_a_id_fkey(full_name),b:ka_members!ka_battles_b_id_fkey(full_name)').is('tournament_id', null).order('id', { ascending: false }).limit(15)
  ]);
  S.cache.tours = tours || [];
  const cur = S.tourId && S.cache.tours.find(t => t.id === S.tourId) || S.cache.tours[0];
  $('view').innerHTML = page('Jang turnirlari', '1v1 savollar jangi · chorak final → yarim final → final · tablo jonli yangilanadi', is('admin', 'moderator') ? '<button class="btn btn-gold" onclick="newTour()">＋ Turnir</button>' : '') + `
    ${S.cache.tours.length ? `<div class="flex gap-2 flex-wrap mb-4">${S.cache.tours.map(t => `<button class="chip ${cur?.id === t.id ? 'on' : ''}" onclick="S.tourId=${t.id};render()">${t.status === 'running' ? '🟢' : t.status === 'finished' ? '🏁' : '📝'} ${esc(t.title)}</button>`).join('')}</div>` : ''}
    <div id="tour-box">${cur ? '⏳' : '<div class="card text-slate-400">Hali turnir yo‘q. «＋ Turnir» bilan yarating, so‘ng a’zolarga e’lon qiling.</div>'}</div>
    <div class="card mt-4 overflow-x-auto"><h3 class="font-black mb-2">⚔️ Erkin janglar (do‘stlar o‘rtasida)</h3><table class="tbl"><tbody>
      ${(free || []).map(b => `<tr><td>${esc(b.a?.full_name || '—')} <b class="text-indigo-600">${Number(b.a_score)}</b></td><td class="text-center text-xs text-slate-400">vs</td><td><b class="text-rose-600">${Number(b.b_score)}</b> ${esc(b.b?.full_name || '⏳ kutilmoqda')}</td><td class="text-xs">${{ waiting: '⏳', active: '🟢 jonli', done: '🏁', cancelled: '✖' }[b.status]}</td><td class="text-[11px] text-slate-400">${fmt(b.created_at)}</td></tr>`).join('') || '<tr><td class="text-slate-400 text-center py-4">Kitobxonlar botdagi «⚔️ Jang» tugmasi orqali o‘ynaydi</td></tr>'}
    </tbody></table></div>`;
  if (cur) await drawTour(cur);
  if (liveSub) sb.removeChannel(liveSub);
  liveSub = sb.channel('ka-battles').on('postgres_changes', { event: '*', schema: 'public', table: 'ka_battles' }, () => { clearTimeout(window._bt); window._bt = setTimeout(() => { const t = S.cache.tours.find(x => x.id === (S.tourId || S.cache.tours[0]?.id)); if (S.view === 'battle' && t) drawTour(t, true); }, 500); }).subscribe();
};
const roundTitle = (r, total) => { const left = total - r; return left === 0 ? '🏆 FINAL' : left === 1 ? 'Yarim final' : left === 2 ? 'Chorak final' : `1/${2 ** left} final`; };
async function drawTour(t, refresh = false) {
  const [{ data: t2 }, { data: es }, { data: bs }] = await Promise.all([
    sb.from('ka_tournaments').select('*').eq('id', t.id).single(),
    sb.from('ka_tour_entries').select('member_id,place,out_round,member:ka_members(full_name,city)').eq('tournament_id', t.id),
    sb.from('ka_battles').select('*').eq('tournament_id', t.id).order('round').order('slot')
  ]);
  t = t2 || t;
  const name = id => (es || []).find(e => e.member_id === id)?.member?.full_name || '—';
  const total = Math.log2(t.size);
  const rounds = Array.from({ length: total }, (_, i) => i + 1);
  const n = (t2?.q_count || 7);
  const card = b => {
    const done = b.status === 'done', live = b.status === 'active';
    const side = (id, sc, ans, cur) => `<div class="flex items-center gap-2 px-2.5 py-1.5 ${done && b.winner_id === id ? 'bg-emerald-50 font-black' : ''} ${done && id && b.winner_id !== id ? 'opacity-50' : ''}">
      <span class="flex-1 truncate text-sm">${id ? esc(name(id)) : '<i class="text-slate-400">bye</i>'}</span>
      ${b.b_id ? `<span class="text-[10px] text-slate-400">${(ans || []).length}/${n}</span><b class="w-8 text-right">${Number(sc)}</b>` : ''}</div>`;
    return `<div class="bracket-card ${live ? 'live' : ''}">${side(b.a_id, b.a_score, b.a_ans)}<div class="h-px bg-slate-100"></div>${side(b.b_id, b.b_score, b.b_ans)}
      ${live ? `<div class="flex items-center justify-between px-2.5 py-1 text-[10px] bg-rose-50 text-rose-600"><span>● JONLI</span>${is('admin', 'moderator') ? `<button onclick="closeBattle(${b.id})" class="underline">yakunlash</button>` : ''}</div>` : ''}</div>`;
  };
  const champ = (es || []).find(e => e.place === 1);
  const box = $('tour-box'); if (!box) return;
  box.innerHTML = `<div class="card">
    <div class="flex flex-wrap items-center gap-2 justify-between mb-3">
      <div><div class="font-black text-lg">${esc(t.title)}</div><div class="text-xs text-slate-500">${esc(t.age_group || '')} · ${(es || []).length}/${t.size} ishtirokchi · ${n} savol · tur muddati ${t.hours_per_round} soat</div></div>
      <div class="flex gap-2">${is('admin', 'moderator') && t.status === 'registration' ? `<button class="btn btn-soft" onclick="tourAct('tour_announce', ${t.id})">📢 E’lon qilish</button><button class="btn btn-gold" onclick="tourAct('tour_start', ${t.id})">▶️ Setkani tuzib boshlash</button>` : ''}
      ${t.status === 'running' ? `<span class="badge bg-emerald-100 text-emerald-700">🟢 ${roundTitle(t.round, total)}</span>` : ''}</div>
    </div>
    ${champ ? `<div class="champion mb-4">🏆 Chempion: <b>${esc(champ.member?.full_name)}</b> ${[2, 3].map(p => (es || []).filter(e => e.place === p).map(e => `· ${p === 2 ? '🥈' : '🥉'} ${esc(e.member?.full_name)}`).join(' ')).join(' ')}</div>` : ''}
    ${t.status === 'registration' ? `<div class="flex flex-wrap gap-2">${(es || []).map(e => `<span class="chip">👤 ${esc(e.member?.full_name)}</span>`).join('') || '<span class="text-slate-400 text-sm">Hali hech kim yozilmagan — «📢 E’lon qilish» tugmasini bosing.</span>'}</div>` : `
    <div class="bracket">${rounds.map(r => `<div class="bracket-col"><div class="bracket-h">${roundTitle(r, total)}</div><div class="bracket-games">${(bs || []).filter(b => b.round === r).map(card).join('') || Array.from({ length: t.size / 2 ** r }, () => '<div class="bracket-card opacity-40"><div class="px-2.5 py-1.5 text-sm text-slate-400">…</div><div class="h-px bg-slate-100"></div><div class="px-2.5 py-1.5 text-sm text-slate-400">…</div></div>').join('')}</div></div>`).join('')}</div>`}
  </div>`;
}
window.newTour = () => modal(`<h2 class="font-serif text-2xl font-black mb-4">⚔️ Yangi turnir</h2><div class="grid gap-3">
  <label class="f">Nomi<input id="t-title" class="inp" value="Kitobxonlar jangi — ${OY[new Date().getMonth()]}"></label>
  <label class="f">Yosh toifasi<select id="t-age" class="inp"><option>10–14 yosh</option><option>15–19 yosh</option><option>20–30 yosh</option><option>1–4-sinf</option><option>5–8-sinf</option><option>9–11-sinf</option><option value="">Hamma uchun</option></select></label>
  <div class="grid grid-cols-3 gap-2"><label class="f">O‘rinlar<select id="t-size" class="inp"><option>4</option><option selected>8</option><option>16</option><option>32</option></select></label>
  <label class="f">Savollar<input id="t-q" type="number" class="inp" value="7" min="3" max="20"></label><label class="f">Tur muddati (soat)<input id="t-h" type="number" class="inp" value="24" min="1" max="168"></label></div>
  <p class="text-xs text-slate-500">Savollar kitob testlari va namuna bazasidan tasodifiy olinadi. Har savolga 20 soniya, tez javob — bonus ball.</p>
  <button class="btn btn-gold" onclick="saveTour()">💾 Yaratish</button></div>`);
window.saveTour = async () => {
  const { data, error } = await sb.from('ka_tournaments').insert({ title: $('t-title').value.trim() || 'Turnir', age_group: $('t-age').value || null, size: Number($('t-size').value), q_count: Number($('t-q').value) || 7, hours_per_round: Number($('t-h').value) || 24 }).select('id').single();
  if (chk(error, 'Turnir yaratildi')) { S.tourId = data.id; closeModal(); render(); }
};
window.tourAct = async (action, id) => {
  if (action === 'tour_start' && !confirm('Ro‘yxat yopiladi va setka tuziladi. Boshlaymizmi?')) return;
  const r = await fn(action, { id });
  r.ok ? toast(action === 'tour_start' ? `Setka tuzildi: ${r.players} ishtirokchi` : `E’lon ${r.sent} kishiga yuborildi`) : toast(r.error, false);
  render();
};
window.closeBattle = async id => { if (!confirm('Jangni hozirgi hisob bilan yakunlaymizmi?')) return; const r = await fn('battle_close', { id }); r.ok ? toast('Yakunlandi') : toast(r.error, false); };

// =========================================================
// 👨‍👩‍👧 Oilaviy tanlov + 💰 sovrin jamg'armasi
// =========================================================
const fund = (c, es) => {
  const collected = es.filter(e => e.pay_status === 'Tasdiqlandi').reduce((s, e) => s + Number(e.amount || 0), 0);
  const org = Math.round(collected * Number(c.org_pct || 0) / 100), f = collected - org;
  return { collected, org, fund: f, prizes: (c.split || [50, 30, 20]).map(p => Math.floor(f * p / 100)) };
};
VIEWS.fcontest = async () => {
  const { data: cs } = await sb.from('ka_fcontests').select('*').order('id', { ascending: false });
  S.cache.fcs = cs || [];
  const cur = S.fcId && S.cache.fcs.find(c => c.id === S.fcId) || S.cache.fcs[0];
  $('view').innerHTML = page('Oilaviy tanlov', 'Butun oila qatnashadigan onlayn quiz · badal → sovrin jamg‘armasi → 1–3-o‘rinlarga avtomatik taqsimot', is('admin', 'moderator') ? '<button class="btn btn-gold" onclick="editFc()">＋ Tanlov</button>' : '') + `
    ${S.cache.fcs.length ? `<div class="flex gap-2 flex-wrap mb-4">${S.cache.fcs.map(c => `<button class="chip ${cur?.id === c.id ? 'on' : ''}" onclick="S.fcId=${c.id};render()">${c.status === 'running' ? '🟢' : c.status === 'finished' ? '🏁' : '📝'} ${esc(c.title)}</button>`).join('')}</div>` : ''}
    <div id="fc-box">${cur ? '⏳' : '<div class="card text-slate-400">Hali oilaviy tanlov yo‘q.</div>'}</div>`;
  if (!cur) return;
  const { data: es } = await sb.from('ka_fentries').select('*, member:ka_members(full_name,phone)').eq('contest_id', cur.id).order('place', { ascending: true, nullsFirst: false }).order('id');
  S.cache.fes = es || [];
  const f = fund(cur, S.cache.fes), n = (cur.questions || []).length;
  const PS = { Kutilmoqda: 'bg-amber-100 text-amber-700', Tasdiqlandi: 'bg-emerald-100 text-emerald-700', 'Rad etildi': 'bg-rose-100 text-rose-700' };
  $('fc-box').innerHTML = `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      ${stat('👨‍👩‍👧', 'Oilalar', S.cache.fes.length)}${stat('💳', 'Yig‘ilgan badal', money(f.collected))}${stat('🏛', `Tashkiliy (${cur.org_pct}%)`, money(f.org))}${stat('💰', 'Sovrin jamg‘armasi', money(f.fund), 'text-emerald-600')}
    </div>
    <div class="card mt-4"><div class="flex flex-wrap gap-3 items-center justify-between">
      <div class="flex gap-3">${f.prizes.map((p, i) => `<div class="prize p${i + 1}"><div class="text-2xl">${['🥇', '🥈', '🥉'][i]}</div><div class="font-black">${money(p)}</div><div class="text-[11px] opacity-70">${(cur.split || [])[i]}%</div></div>`).join('')}</div>
      <div class="flex gap-2 flex-wrap">${is('admin', 'moderator') ? `
        <button class="btn btn-soft" onclick="editFc(${cur.id})">✏️ Savollar va sozlamalar</button>
        ${cur.status === 'registration' ? `<button class="btn btn-soft" onclick="fcAct('fc_announce', ${cur.id})">📢 E’lon</button><button class="btn btn-gold" onclick="fcAct('fc_start', ${cur.id})">▶️ Boshlash</button>` : ''}
        ${cur.status === 'running' ? `<button class="btn btn-gold" onclick="fcAct('fc_finish', ${cur.id})">🏁 Yakunlash va sovrinlarni taqsimlash</button>` : ''}` : ''}</div>
    </div><div class="text-xs text-slate-500 mt-2">💳 Badal: <b>${money(cur.fee)}</b> · ${n} savol · ⏳ ${cur.time_limit_min} daq. · holat: <b>${{ registration: 'ro‘yxat', running: 'davom etmoqda', finished: 'yakunlangan' }[cur.status]}</b></div></div>
    <div class="card mt-4 overflow-x-auto"><table class="tbl"><thead><tr><th>#</th><th>Oila</th><th>Badal</th><th>Natija</th><th>Sovrin</th><th></th></tr></thead><tbody>
    ${S.cache.fes.map(e => `<tr><td class="font-black">${e.place ? (['🥇', '🥈', '🥉'][e.place - 1] || e.place) : '—'}</td>
      <td><b>${esc(e.family_name)}</b><div class="text-[11px] text-slate-500">${esc(e.member?.full_name)} · ${e.family_size} kishi · ${esc(e.member?.phone || '')}</div></td>
      <td><span class="badge ${PS[e.pay_status]}">${e.pay_status}</span> <span class="text-xs">${money(e.amount)}</span>${e.receipt_file_id ? `<button class="text-xs text-sky-600 ml-1" onclick="viewPhoto('${esc(e.receipt_file_id)}')">🧾</button>` : ''}
        ${is('admin', 'kassir') && e.pay_status === 'Kutilmoqda' ? `<div class="flex gap-1 mt-1"><button class="btn btn-soft btn-sm" onclick="fcPay(${e.id}, true)">✅</button><button class="btn btn-soft btn-sm" onclick="fcPay(${e.id}, false)">✖</button></div>` : ''}</td>
      <td class="text-sm">${e.status === 'registered' ? '<span class="text-slate-400">—</span>' : `${e.correct}/${n}${e.duration_sec ? ` · ${Math.floor(e.duration_sec / 60)}:${String(e.duration_sec % 60).padStart(2, '0')}` : ''}${e.status === 'in_progress' ? ' <span class="badge bg-sky-100 text-sky-700">jarayonda</span>' : ''}`}</td>
      <td>${Number(e.prize) ? `<b>${money(e.prize)}</b><label class="flex items-center gap-1 text-xs mt-1"><input type="checkbox" ${e.prize_paid ? 'checked' : ''} ${is('admin', 'kassir') ? '' : 'disabled'} onchange="prizePaid(${e.id}, this.checked)"> to‘landi</label>` : '—'}</td><td></td></tr>`).join('') || '<tr><td colspan="6" class="text-center text-slate-400 py-6">Oilalar botdagi «🏆 Tanlovlar» bo‘limidan yoziladi</td></tr>'}
    </tbody></table></div>`;
};
window.editFc = id => {
  const c = S.cache.fcs.find(x => x.id === id) || { title: 'Oilaviy kitobxonlik quizi', description: '', fee: 50000, org_pct: 0, split: [50, 30, 20], time_limit_min: 20, questions: [], card: '' };
  modal(`<h2 class="font-serif text-2xl font-black mb-4">${id ? 'Tanlovni tahrirlash' : '👨‍👩‍👧 Yangi oilaviy tanlov'}</h2><div class="grid gap-3">
    <label class="f">Nomi<input id="fc-title" class="inp" value="${esc(c.title)}"></label>
    <label class="f">Tavsif<textarea id="fc-desc" class="inp" rows="2">${esc(c.description || '')}</textarea></label>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <label class="f">Badal (so‘m)<input id="fc-fee" type="number" class="inp" value="${c.fee}"></label>
      <label class="f">Tashkiliy %<input id="fc-org" type="number" class="inp" value="${c.org_pct}" min="0" max="100"></label>
      <label class="f">Ulush 1/2/3 (%)<input id="fc-split" class="inp" value="${(c.split || []).join('/')}"></label>
      <label class="f">Vaqt (daq.)<input id="fc-time" type="number" class="inp" value="${c.time_limit_min}"></label>
    </div>
    <label class="f">Badal uchun karta (bo‘sh — a’zolik kartasi)<input id="fc-card" class="inp" value="${esc(c.card || '')}"></label>
    <label class="f">Savollar <span class="text-xs font-normal text-slate-500">(1. Savol / A) variant / *B) to‘g‘ri)</span><textarea id="fc-q" rows="10" class="inp font-mono text-xs">${esc(questionsToText(c.questions))}</textarea></label>
    <div class="flex gap-2"><button class="btn btn-gold" onclick="saveFc(${id || 'null'})">💾 Saqlash</button>${c.status && c.status !== 'registration' ? '<span class="text-xs text-amber-600 self-center">Tanlov boshlangan — savollarni o‘zgartirmang</span>' : ''}</div></div>`);
};
window.saveFc = async id => {
  const { qs, bad } = parseQuestions($('fc-q').value);
  if (bad >= 0) return toast(`${bad + 1}-savolda variant yoki to‘g‘ri javob (*) yo‘q`, false);
  const split = $('fc-split').value.split(/[\/,\s]+/).map(Number).filter(x => x >= 0);
  if (split.reduce((a, b) => a + b, 0) !== 100) return toast('Ulushlar yig‘indisi 100% bo‘lsin (masalan 50/30/20)', false);
  const row = { title: $('fc-title').value.trim(), description: $('fc-desc').value.trim() || null, fee: Number($('fc-fee').value) || 0, org_pct: Number($('fc-org').value) || 0, split, time_limit_min: Number($('fc-time').value) || 20, card: $('fc-card').value.trim() || null, questions: qs };
  const { data, error } = id ? await sb.from('ka_fcontests').update(row).eq('id', id).select('id').single() : await sb.from('ka_fcontests').insert(row).select('id').single();
  if (chk(error, 'Saqlandi')) { S.fcId = data.id; closeModal(); render(); }
};
window.fcAct = async (action, id) => {
  if (action === 'fc_finish' && !confirm('Tanlov yakunlanadi: o‘rinlar aniqlanadi, sovrin jamg‘armasi 1–3-o‘rinlarga taqsimlanadi va hammaga xabar boradi. Davom etamizmi?')) return;
  if (action === 'fc_start' && !confirm('Tasdiqlangan oilalarga «Boshlash» tugmasi yuboriladi. Davom etamizmi?')) return;
  const r = await fn(action, { id });
  r.ok ? toast(action === 'fc_finish' ? `Yakunlandi: ${r.participants} oila, jamg‘arma ${money(r.fund)}` : `Yuborildi: ${r.sent}`) : toast(r.error, false);
  render();
};
window.fcPay = async (id, ok) => { const r = await fn('fc_pay', { id, ok }); r.ok ? toast(ok ? 'Tasdiqlandi' : 'Rad etildi') : toast(r.error, false); render(); };
window.prizePaid = async (id, v) => { const { error } = await sb.from('ka_fentries').update({ prize_paid: v, prize_paid_at: v ? new Date().toISOString() : null }).eq('id', id); chk(error, v ? 'Sovrin to‘landi deb belgilandi' : 'Belgi olindi'); };

// =========================================================
// 💰 Moliya: badallar, sovrin taqsimoti, a'zolik to'lovlari
// =========================================================
VIEWS.finance = async () => {
  $('view').innerHTML = page('Moliya', 'Badal to‘lovlari, sovrin jamg‘armalari va taqsimot — real vaqtda') + '<div class="text-slate-400">⏳</div>';
  const [{ data: cs }, { data: es }, { data: pays }] = await Promise.all([
    sb.from('ka_fcontests').select('*').order('id', { ascending: false }),
    sb.from('ka_fentries').select('contest_id,amount,pay_status,prize,prize_paid,place,family_name'),
    sb.from('ka_payments').select('amount,status,created_at').eq('status', 'Tasdiqlandi')
  ]);
  const rows = (cs || []).map(c => { const e = (es || []).filter(x => x.contest_id === c.id); const f = fund(c, e); const paid = e.filter(x => x.prize_paid).reduce((s, x) => s + Number(x.prize), 0); const due = e.reduce((s, x) => s + Number(x.prize || 0), 0); return { c, e, f, paid, due }; });
  const sum = k => rows.reduce((s, r) => s + (typeof k === 'function' ? k(r) : r.f[k]), 0);
  const memb = (pays || []).reduce((s, p) => s + Number(p.amount), 0);
  const pending = (es || []).filter(x => x.pay_status === 'Kutilmoqda').length;
  S.cache.fin = rows;
  $('view').innerHTML = page('Moliya', 'Badal to‘lovlari, sovrin jamg‘armalari va taqsimot — real vaqtda', '<button class="btn btn-soft" onclick="exportFin()">⬇️ Excel</button>') + `
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
      ${stat('💳', 'Tanlov badallari', money(sum('collected')))}${stat('💰', 'Sovrin jamg‘armalari', money(sum('fund')), 'text-emerald-600')}
      ${stat('🏛', 'Tashkiliy ulush', money(sum('org')))}${stat('🎓', 'A’zolik to‘lovlari', money(memb))}
      ${stat('🏆', 'Taqsimlangan sovrinlar', money(sum(r => r.due)))}${stat('✅', 'To‘langan sovrinlar', money(sum(r => r.paid)))}
      ${stat('⏳', 'To‘lanishi kerak', money(sum(r => r.due - r.paid)), sum(r => r.due - r.paid) ? 'text-amber-600' : '')}${stat('🧾', 'Tekshiriladigan cheklar', pending, pending ? 'text-amber-600' : '')}
    </div>
    <div class="card mt-4 overflow-x-auto"><h3 class="font-black mb-2">👨‍👩‍👧 Tanlovlar bo‘yicha</h3><table class="tbl"><thead><tr><th>Tanlov</th><th>Oilalar</th><th>Yig‘ildi</th><th>Jamg‘arma</th><th>🥇 / 🥈 / 🥉</th><th>To‘langan</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="cursor-pointer" onclick="S.fcId=${r.c.id};go('fcontest')"><td><b>${esc(r.c.title)}</b><div class="text-[11px] text-slate-500">${{ registration: '📝 ro‘yxat', running: '🟢 davom etmoqda', finished: '🏁 yakunlangan' }[r.c.status]}</div></td>
        <td>${r.e.filter(x => x.pay_status === 'Tasdiqlandi').length}/${r.e.length}</td><td>${money(r.f.collected)}</td><td class="font-black text-emerald-700">${money(r.f.fund)}</td>
        <td class="text-xs">${r.f.prizes.map(money).join(' / ')}</td><td class="text-xs">${money(r.paid)} / ${money(r.due)}</td></tr>`).join('') || '<tr><td colspan="6" class="text-center text-slate-400 py-6">Hali tanlov yo‘q</td></tr>'}
    </tbody></table></div>`;
};
window.exportFin = async () => {
  await loadXlsx();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(S.cache.fin.map(r => ({ Tanlov: r.c.title, Holat: r.c.status, Oilalar: r.e.length, "Yig‘ildi": r.f.collected, Tashkiliy: r.f.org, "Jamg‘arma": r.f.fund, '1-o‘rin': r.f.prizes[0], '2-o‘rin': r.f.prizes[1], '3-o‘rin': r.f.prizes[2], "To‘langan": r.paid }))), 'Moliya');
  XLSX.writeFile(wb, 'Moliya_hisoboti.xlsx');
};

// =========================================================
// 💬 CHATLAR — Telegram uslubidagi messenger: guruh chatlari va kitobxon bilan shaxsiy yozishma
// (kitobxonga xabar bot orqali boradi, javobi botdan shu yerga qaytadi), rasm, fayl, ovozli xabar,
// javob berish, video qo'ng'iroq. Telefonda ro'yxat → to'liq ekran suhbat; kompyuterda ikki panel.
// =========================================================
const CH = { list: [], open: null, filter: 'all', q: '', msgs: [], byId: {}, reply: null, rec: null, pushed: false, oldest: 0, more: true, loading: false, unreadBelow: 0 };
const WIDE = () => matchMedia('(min-width: 1024px)').matches;
const AVC = ['#7c3aed', '#db2777', '#f97316', '#0ea5e9', '#10b981', '#6366f1', '#e11d48', '#0d9488'];
const avColor = k => AVC[Math.abs(String(k).split('').reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)) % AVC.length];
const initials = s => String(s || '?').replace(/[«»"']/g, '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
const avatar = (key, name, cls = '') => `<div class="mx-av ${cls}" style="background:linear-gradient(135deg,${avColor(key)},${avColor(key + 'x')})">${esc(initials(name))}</div>`;
const KIND_TXT = { image: '🖼 Rasm', voice: '🎙 Ovozli xabar', file: '📎 Fayl', call: '📹 Video qo‘ng‘iroq' };
const snippet = m => m.deleted ? 'Xabar o‘chirildi' : (m.kind && m.kind !== 'text' ? (m.kind === 'file' && m.file_name ? '📎 ' + m.file_name : KIND_TXT[m.kind]) + (m.text && m.kind !== 'call' ? ' · ' + m.text : '') : m.text || '');
const fsize = n => !n ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const mmss = s => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;
function listTime(iso) {
  if (!iso || iso.startsWith('1970')) return '';
  const d = new Date(iso), now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (d.getTime() >= t0) return hm(d);
  if (d.getTime() >= t0 - 86400000) return 'Kecha';
  if (d.getTime() >= t0 - 6 * 86400000) return ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'][d.getDay()];
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function dayLabel(iso) {
  const d = new Date(iso), now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (d.getTime() >= t0) return 'Bugun';
  if (d.getTime() >= t0 - 86400000) return 'Kecha';
  return dayMon(d) + (d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : '');
}

VIEWS.chats = async () => {
  const canDm = is('admin', 'moderator');
  $('view').innerHTML = `<div class="mx ${CH.open ? 'open' : ''}" id="mx">
    <section class="mx-list">
      <div class="mx-lh"><h1 class="font-serif text-3xl font-black">Chatlar</h1>
        ${canDm ? '<button class="mx-new" onclick="chatNew()" title="Kitobxonga yozish">✏️ Yangi</button>' : ''}</div>
      <input id="mx-q" class="mx-search" placeholder="🔎 Qidirish" value="${esc(CH.q)}" oninput="CH.q=this.value;chatListRender()">
      <div class="mx-chips">${[['all', 'Hammasi'], ['g', '👥 Guruhlar'], ...(canDm ? [['d', '👤 Shaxsiy']] : []), ['u', '🔵 O‘qilmagan']].map(([k, l]) =>
        `<button class="${CH.filter === k ? 'on' : ''}" onclick="CH.filter='${k}';chatListRender();this.parentNode.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===this))">${l}</button>`).join('')}</div>
      <div id="mx-items" class="mx-items"><div class="mx-empty">⏳ Yuklanmoqda…</div></div>
    </section>
    <section class="mx-conv" id="mx-conv"><div class="mx-ph"><div class="text-5xl mb-2">💬</div>Suhbatni tanlang<div class="text-xs mt-1 opacity-70">Kitobxonlar Telegram bot orqali yozadi — javoblaringiz ularga botda boradi</div></div></section>
  </div>`;
  document.body.classList.add('mx-on');
  await chatLoad();
  const want = S.chatWant; S.chatWant = null;
  if (want) chatOpen(want);
  else if (CH.open) { const k = CH.open.key; CH.open = null; chatOpen(k, true); }
};

async function chatLoad() {
  const { data, error } = await sb.rpc('ka_chat_list');
  if (error) { const el = $('mx-items'); if (el) el.innerHTML = `<div class="mx-empty">⚠️ ${esc(error.message)}</div>`; return; }
  CH.list = (data || []).map(x => ({ ...x, unread: Number(x.unread) || 0 }));
  chatListRender();
  chatBadge();
}
function chatListRender() {
  const box = $('mx-items'); if (!box) return;
  const q = CH.q.trim().toLowerCase();
  const rows = CH.list.filter(c => (CH.filter === 'all' || (CH.filter === 'u' ? c.unread > 0 : c.chat.startsWith(CH.filter + ':'))) && (!q || (c.title || '').toLowerCase().includes(q)))
    .sort((a, b) => (b.live_meeting ? 1 : 0) - (a.live_meeting ? 1 : 0) || String(b.last_at || '').localeCompare(String(a.last_at || '')));
  box.innerHTML = rows.map(c => {
    const prev = c.last_id ? `${c.last_mine ? '<b>Siz:</b> ' : c.chat.startsWith('g:') && c.last_author ? `<b>${esc(String(c.last_author).split(' ')[0])}:</b> ` : ''}${esc(snippet({ kind: c.last_kind, text: c.last_text }))}` : '<i>Hali xabar yo‘q</i>';
    return `<button class="mx-item ${CH.open?.key === c.chat ? 'on' : ''}" onclick="chatOpen('${c.chat}')">
      <div class="relative">${avatar(c.chat, c.title)}${c.live_meeting ? '<span class="mx-live" title="Jonli dars">📹</span>' : ''}${c.chat.startsWith('d:') ? '<span class="mx-tg" title="Telegram orqali">✈</span>' : ''}</div>
      <div class="mx-it"><div class="mx-r1"><b>${esc(c.title)}</b><span class="${c.unread ? 'hot' : ''}">${listTime(c.last_at)}</span></div>
        <div class="mx-r2"><span>${c.live_meeting ? '<em class="mx-livetxt">● Jonli video dars</em>' : prev}</span>${c.unread ? `<em class="mx-badge">${c.unread > 99 ? '99+' : c.unread}</em>` : ''}</div></div>
    </button>`;
  }).join('') || `<div class="mx-empty">${q ? 'Hech narsa topilmadi' : CH.filter === 'u' ? '🎉 Hammasi o‘qilgan' : CH.filter === 'd' ? 'Shaxsiy yozishmalar hali yo‘q.<br>«✏️ Yangi» tugmasi bilan kitobxonga yozing — xabar unga Telegram botda boradi.' : 'Chatlar yo‘q'}</div>`;
}
function chatBadge() {
  const n = CH.list.reduce((s, c) => s + (c.unread || 0), 0);
  if ((badges.tab_chats || 0) !== n) { badges.tab_chats = n; buildNav(); }
}
async function chatUnread() { if (!is('admin', 'moderator')) return; const { data } = await sb.rpc('ka_chat_list'); if (data) { CH.list = data.map(x => ({ ...x, unread: Number(x.unread) || 0 })); chatBadge(); } }

window.chatOpen = async (key, keepHistory) => {
  if (S.view !== 'chats') { S.chatWant = key; return go('chats'); }
  chatRecCancel();
  const [kind, idS] = key.split(':'); const id = Number(idS);
  let it = CH.list.find(c => c.chat === key);
  if (!it && kind === 'd') {
    const { data: mb } = await sb.from('ka_members').select('id,full_name').eq('id', id).maybeSingle();
    it = { chat: key, ref_id: id, title: mb?.full_name || 'Kitobxon', unread: 0, can_write: is('admin', 'moderator'), last_at: null };
    CH.list.unshift(it);
  }
  if (!it) return toast('Chat topilmadi', false);
  CH.open = { key, kind, id, title: it.title, can: !!it.can_write, live: it.live_meeting || null, member: null };
  CH.msgs = []; CH.byId = {}; CH.reply = null; CH.oldest = 0; CH.more = true; CH.unreadBelow = 0;
  $('mx').classList.add('open'); document.body.classList.add('mx-open');
  document.querySelectorAll('.mx-item').forEach(b => b.classList.toggle('on', (b.getAttribute('onclick') || '').includes(`'${key}'`)));
  if (!WIDE() && !keepHistory && !CH.pushed) { history.pushState({ mx: 1 }, ''); CH.pushed = true; }
  $('mx-conv').innerHTML = `
    <header class="mx-ch">
      <button class="mx-back" onclick="chatClose()" aria-label="Orqaga">‹</button>
      ${avatar(key, it.title, 'sm')}
      <div class="mx-ct" onclick="chatInfo()"><b>${esc(it.title)}</b><span id="mx-sub">${kind === 'g' ? `${it.members ?? 0} a’zo` : 'Telegram orqali'}</span></div>
      ${it.can_write ? `<button class="mx-ib ${CH.open.live ? 'live' : ''}" id="mx-callbtn" onclick="chatCall()" title="Video qo‘ng‘iroq">📹</button>` : ''}
      <button class="mx-ib" onclick="chatInfo()" title="Ma’lumot">ⓘ</button>
    </header>
    <div class="mx-msgs" id="mx-msgs" onscroll="chatScroll()"><div class="mx-empty">⏳</div></div>
    <button class="mx-down hidden" id="mx-down" onclick="chatToBottom(true)">⌄<em id="mx-down-n" class="hidden"></em></button>
    <div id="mx-replybar" class="mx-replybar hidden"></div>
    ${it.can_write ? `
    <div id="mx-recbar" class="mx-recbar hidden"><span class="mx-dot"></span><b id="mx-rectime">0:00</b><span class="flex-1 text-sm opacity-70">Yozilmoqda…</span>
      <button type="button" class="mx-ib" onclick="chatRecCancel()" title="Bekor qilish">🗑</button><button type="button" class="mx-send" onclick="chatRecStop(true)" title="Yuborish">➤</button></div>
    <form class="mx-comp" id="mx-comp" onsubmit="chatSend(event)">
      <button type="button" class="mx-ib" onclick="$('mx-file').click()" title="Rasm yoki fayl">📎</button>
      <input type="file" id="mx-file" class="hidden" onchange="chatFile(this)">
      <textarea id="mx-inp" rows="1" maxlength="4000" placeholder="Xabar yozing…" oninput="chatGrow(this)" onkeydown="chatKey(event)"></textarea>
      <button type="button" class="mx-send" id="mx-act" onclick="chatAct()" title="Ovozli xabar">🎤</button>
    </form>` : `<div class="mx-ro">👀 Faqat guruh ustozi va admin yoza oladi</div>`}`;
  if (kind === 'd') {
    sb.from('ka_members').select('id,full_name,tg_username,phone,city,chat_id').eq('id', id).maybeSingle().then(({ data }) => {
      if (!data || CH.open?.key !== key) return;
      CH.open.member = data;
      $('mx-sub').textContent = data.chat_id ? `Telegram${data.tg_username ? ' · @' + data.tg_username : ''}${data.city ? ' · ' + data.city : ''}` : '⚠️ Botni ishga tushirmagan — xabar yetib bormaydi';
    });
  } else if (CH.open.live) $('mx-sub').textContent = `${it.members ?? 0} a’zo · 🔴 jonli dars`;
  await chatFetch();
  chatRead();
  if (WIDE()) $('mx-inp')?.focus();
};
window.chatClose = fromPop => {
  if (!fromPop && CH.pushed) { history.back(); return; }
  CH.pushed = false;
  chatRecCancel();
  CH.open = null;
  $('mx')?.classList.remove('open'); document.body.classList.remove('mx-open');
  document.querySelectorAll('.mx-item.on').forEach(b => b.classList.remove('on'));
  if (WIDE() && $('mx-conv')) $('mx-conv').innerHTML = '<div class="mx-ph"><div class="text-5xl mb-2">💬</div>Suhbatni tanlang</div>';
  chatListRender();
};
addEventListener('popstate', () => {
  if ($('mx-viewer')) { $('mx-viewer').remove(); return; }
  if (CH.pushed) return chatClose(true);
  // Android "orqaga": oldingi bo'limga qaytish
  const v = location.hash.slice(1);
  if (v && VIEWS[v] && v !== S.view) go(v);
});

function chatQuery() {
  const q = sb.from('ka_messages').select('*');
  return CH.open.kind === 'g' ? q.eq('group_id', CH.open.id) : q.eq('dm_member_id', CH.open.id);
}
async function chatFetch(older = false) {
  if (!CH.open || CH.loading || (older && !CH.more)) return;
  CH.loading = true;
  const key = CH.open.key;
  let q = chatQuery().order('id', { ascending: false }).limit(60);
  if (older && CH.oldest) q = q.lt('id', CH.oldest);
  const { data, error } = await q;
  CH.loading = false;
  if (CH.open?.key !== key) return;
  const box = $('mx-msgs');
  if (error) { box.innerHTML = `<div class="mx-empty">⚠️ ${esc(error.message)}</div>`; return; }
  const rows = (data || []).filter(r => (CH.open.kind === 'g' ? r.group_id === CH.open.id : r.dm_member_id === CH.open.id)).reverse();
  if (rows.length < 60) CH.more = false;
  rows.forEach(r => { CH.byId[r.id] = r; });
  if (rows.length) CH.oldest = rows[0].id;
  if (older) {
    const h = box.scrollHeight;
    CH.msgs = [...rows, ...CH.msgs];
    chatRenderAll(); box.scrollTop = box.scrollHeight - h;
  } else {
    CH.msgs = rows;
    chatRenderAll(); chatToBottom();
  }
}
function chatRenderAll() {
  const box = $('mx-msgs'); if (!box) return;
  let day = '';
  box.innerHTML = (CH.more ? '' : `<div class="mx-sys">${CH.open.kind === 'g' ? '👥 Guruh chati. Kitobxonlar Mini App orqali yozadi.' : '🔒 Shaxsiy yozishma. Xabarlaringiz kitobxonga Telegram botda boradi, u javob yozsa shu yerda ko‘rasiz.'}</div>`) +
    CH.msgs.map(m => { const d = dayLabel(m.created_at); const chip = d !== day ? `<div class="mx-day"><span>${d}</span></div>` : ''; day = d; return chip + chatBubble(m); }).join('') ||
    '<div class="mx-empty">Hali xabar yo‘q — birinchi bo‘lib yozing ✍️</div>';
  CH.lastDay = day;
}
function chatBubble(m) {
  const mine = !!m.staff_id && m.staff_id === S.me.id;
  const rp = m.reply_to ? CH.byId[m.reply_to] : null;
  const showAuthor = !mine && (CH.open.kind === 'g' || m.staff_id);
  const t = m.text ? esc(m.text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>') : '';
  const u = /^https:\/\//.test(m.file_url || '') ? esc(m.file_url) : '';
  let body;
  if (m.deleted) body = '<i class="opacity-60">🚫 Xabar o‘chirildi</i>';
  else if (m.kind === 'image' && u) body = `<img class="mx-img" src="${u}" loading="lazy" alt="" onclick="chatView('${u}')">${t ? `<div class="mx-tx">${t}</div>` : ''}`;
  else if (m.kind === 'voice' && u) body = `<div class="mx-voice"><button type="button" onclick="chatPlay(this,'${u}')">▶</button><div class="mx-wave"><i></i></div><span>${mmss(m.duration_sec)}</span></div>${t ? `<div class="mx-tx">${t}</div>` : ''}`;
  else if (m.kind === 'file' && u) body = `<a class="mx-file" href="${u}" target="_blank" rel="noopener"><span>📄</span><div><b>${esc(m.file_name || 'Fayl')}</b><small>${fsize(m.file_size)}</small></div></a>${t ? `<div class="mx-tx">${t}</div>` : ''}`;
  else if (m.kind === 'call') {
    const live = m.meeting_id && CH.open.live === m.meeting_id;
    body = `<div class="mx-call"><span>📹</span><div><b>${esc(m.text || 'Video qo‘ng‘iroq')}</b><small>${live ? '🔴 Hozir davom etmoqda' : 'Video dars'}</small></div></div>${live ? `<button class="mx-join" onclick="startLesson(${m.meeting_id})">Qo‘shilish</button>` : ''}`;
  } else body = `<div class="mx-tx">${t}</div>`;
  const tick = mine ? (m.dm_member_id ? (m.delivered === false ? '<b class="mx-warn" title="Yetkazilmadi">!</b>' : m.delivered ? '✓✓' : '✓') : '✓✓') : '';
  return `<div class="mx-row ${mine ? 'me' : ''}" id="mx${m.id}" data-id="${m.id}">
    <div class="mx-b ${m.kind || 'text'} ${m.deleted ? 'del' : ''}">
      ${showAuthor ? `<div class="mx-au" style="color:${avColor(m.member_id ? 'm' + m.member_id : 's' + m.staff_id)}">${m.staff_id ? '🎓 ' : ''}${esc(m.author_name)}</div>` : ''}
      ${rp ? `<div class="mx-q" onclick="chatJump(${rp.id})"><b>${esc(rp.author_name)}</b><span>${esc(snippet(rp)).slice(0, 90)}</span></div>` : ''}
      ${body}<span class="mx-meta">${m.edited_at ? 'tahr. ' : ''}${hm(new Date(m.created_at))} ${tick}</span>
    </div></div>`;
}
function chatAddRow(m) {
  if (!CH.open || CH.byId[m.id] && $(`mx${m.id}`)) return;
  const box = $('mx-msgs'); if (!box) return;
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
  CH.byId[m.id] = m; CH.msgs.push(m);
  box.querySelector(':scope > .mx-empty')?.remove();
  const d = dayLabel(m.created_at);
  if (d !== CH.lastDay) { box.insertAdjacentHTML('beforeend', `<div class="mx-day"><span>${d}</span></div>`); CH.lastDay = d; }
  box.insertAdjacentHTML('beforeend', chatBubble(m));
  const mine = m.staff_id === S.me.id;
  if (mine || nearBottom) chatToBottom(true);
  else { CH.unreadBelow++; const n = $('mx-down-n'); if (n) { n.textContent = CH.unreadBelow; n.classList.remove('hidden'); } }
}
window.chatToBottom = smooth => { const box = $('mx-msgs'); if (!box) return; box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); CH.unreadBelow = 0; $('mx-down-n')?.classList.add('hidden'); };
window.chatScroll = () => {
  const box = $('mx-msgs'); if (!box) return;
  const far = box.scrollHeight - box.scrollTop - box.clientHeight > 300;
  $('mx-down')?.classList.toggle('hidden', !far);
  if (!far) { CH.unreadBelow = 0; $('mx-down-n')?.classList.add('hidden'); }
  if (box.scrollTop < 80 && CH.more && !CH.loading) chatFetch(true);
};
window.chatJump = id => { const el = $(`mx${id}`); if (!el) return toast('Bu xabar yuqoriroqda — tepaga suring', false); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400); };

let readT = null;
function chatRead() {
  if (!CH.open || document.hidden) return;
  const it = CH.list.find(c => c.chat === CH.open.key);
  if (it && it.unread) { it.unread = 0; chatListRender(); chatBadge(); }
  const last = CH.msgs.length ? CH.msgs[CH.msgs.length - 1].id : 0;
  if (!last || window.KA_DEMO) return;
  clearTimeout(readT);
  const chat = CH.open.key;
  readT = setTimeout(() => sb.from('ka_chat_reads').upsert({ staff_id: S.me.id, chat, last_id: last, updated_at: new Date().toISOString() }).then(() => {}), 600);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.view === 'chats') chatRead(); });

// Realtime: barcha chatlar (ro'yxat, o'qilmaganlar, ochiq suhbat)
function chatRealtime(p) {
  const m = p.new; if (!m || !m.id) return;
  const key = m.group_id ? 'g:' + m.group_id : 'd:' + m.dm_member_id;
  const isOpen = CH.open?.key === key && S.view === 'chats';
  if (p.eventType === 'UPDATE') {
    if (CH.byId[m.id]) { CH.byId[m.id] = m; const i = CH.msgs.findIndex(x => x.id === m.id); if (i >= 0) CH.msgs[i] = m; const el = $(`mx${m.id}`); if (el && isOpen) el.outerHTML = chatBubble(m); }
    return;
  }
  if (p.eventType !== 'INSERT') return;
  const mine = m.staff_id === S.me?.id;
  const it = CH.list.find(c => c.chat === key);
  if (it) {
    Object.assign(it, { last_id: m.id, last_text: m.text, last_kind: m.kind, last_author: m.author_name, last_mine: mine, last_at: m.created_at });
    if (!mine && !(isOpen && !document.hidden)) it.unread = (it.unread || 0) + 1;
    if (m.kind === 'call' && m.meeting_id) it.live_meeting = m.meeting_id;
  } else { clearTimeout(window._chl); window._chl = setTimeout(() => S.view === 'chats' ? chatLoad() : chatUnread(), 500); }
  if (isOpen) {
    if (m.kind === 'call' && m.meeting_id) { CH.open.live = m.meeting_id; $('mx-callbtn')?.classList.add('live'); }
    chatAddRow(m); chatRead();
  }
  if (S.view === 'chats') chatListRender();
  chatBadge();
  if (!mine && !isOpen) {
    toast(`💬 ${m.author_name}: ${snippet(m).slice(0, 60)}`);
    try { navigator.vibrate?.(40); } catch (e) { /* */ }
  }
}

// ---- Yozish
window.chatGrow = el => { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 140) + 'px'; const a = $('mx-act'); if (a) { const has = !!el.value.trim(); a.textContent = has ? '➤' : '🎤'; a.title = has ? 'Yuborish' : 'Ovozli xabar'; } };
window.chatKey = e => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); chatSend(e); } };
window.chatAct = () => { const v = $('mx-inp')?.value.trim(); if (v) chatSend(); else chatRecStart(); };
window.chatSend = async e => {
  e?.preventDefault?.();
  const inp = $('mx-inp'); if (!inp || !CH.open) return;
  const text = inp.value.trim(); if (!text) return;
  inp.value = ''; chatGrow(inp);
  const ok = await chatPost({ kind: 'text', text });
  if (!ok) { inp.value = text; chatGrow(inp); }
  inp.focus();
};
async function chatPost(msg) {
  const o = CH.open; if (!o) return false;
  const replyTo = CH.reply?.id || null;
  chatReplyClear();
  if (window.KA_DEMO) {
    chatAddRow({ id: Date.now(), group_id: o.kind === 'g' ? o.id : null, dm_member_id: o.kind === 'd' ? o.id : null, staff_id: S.me.id, author_name: S.me.full_name || 'Ustoz', created_at: new Date().toISOString(), reply_to: replyTo, delivered: true, ...msg, text: msg.text || '' });
    window.dispatchEvent(new CustomEvent('ka-demo-write'));
    return true;
  }
  if (o.kind === 'g') {
    const { data, error } = await sb.from('ka_messages').insert({ group_id: o.id, staff_id: S.me.id, author_name: S.me.full_name || 'Ustoz', reply_to: replyTo, ...msg, text: msg.text || '' }).select('*').single();
    if (error) { toast(error.message, false); return false; }
    chatRealtime({ eventType: 'INSERT', new: data });
    return true;
  }
  const r = await fn('chat_dm', { memberId: o.id, replyTo, text: msg.text || '', kind: msg.kind, fileUrl: msg.file_url, fileName: msg.file_name, fileSize: msg.file_size, duration: msg.duration_sec, meetingId: msg.meeting_id });
  if (!r.ok) { toast(r.error, false); return false; }
  if (r.warn) toast(r.warn, false);
  const { data } = await sb.from('ka_messages').select('*').eq('id', r.id).maybeSingle();
  if (data) chatRealtime({ eventType: 'INSERT', new: data });
  return true;
}
async function chatUpload(blob, ext, mime) {
  if (blob.size > 20 * 1048576) { toast('Fayl 20 MB dan oshmasin', false); return null; }
  if (window.KA_DEMO) return URL.createObjectURL(blob);
  const path = `${CH.open.kind}/${CH.open.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage.from('ka-chat').upload(path, blob, { contentType: mime || 'application/octet-stream', upsert: false });
  if (error) { toast('Yuklanmadi: ' + error.message, false); return null; }
  return sb.storage.from('ka-chat').getPublicUrl(path).data.publicUrl;
}
async function shrinkImage(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1.2 * 1048576) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || file), 'image/jpeg', 0.85));
  } catch (e) { return file; }
}
window.chatFile = async inp => {
  const f = inp.files?.[0]; inp.value = ''; if (!f || !CH.open) return;
  const isImg = /^image\//.test(f.type);
  const blob = isImg ? await shrinkImage(f) : f;
  const ext = isImg ? (blob.type === 'image/jpeg' ? 'jpg' : (f.name.split('.').pop() || 'png')) : ((f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin');
  toast(isImg ? 'Rasm yuborilmoqda…' : 'Fayl yuborilmoqda…');
  const url = await chatUpload(blob, ext, blob.type || f.type);
  if (!url) return;
  const caption = $('mx-inp')?.value.trim() || '';
  if (caption) { $('mx-inp').value = ''; chatGrow($('mx-inp')); }
  await chatPost({ kind: isImg ? 'image' : 'file', text: caption, file_url: url, file_name: f.name.slice(0, 200), file_size: blob.size });
};

// ---- Ovozli xabar
window.chatRecStart = async () => {
  if (CH.rec) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('Bu qurilmada ovoz yozib bo‘lmaydi', false);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return toast('Mikrofonga ruxsat bering', false); }
  const mime = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  CH.rec = { rec, stream, chunks, t0: Date.now(), send: false, timer: setInterval(() => { const s = (Date.now() - CH.rec.t0) / 1000; $('mx-rectime').textContent = mmss(s); if (s >= 300) chatRecStop(true); }, 250) };
  rec.onstop = async () => {
    const r = CH.rec; CH.rec = null;
    clearInterval(r.timer); r.stream.getTracks().forEach(t => t.stop());
    $('mx-recbar')?.classList.add('hidden'); $('mx-comp')?.classList.remove('hidden');
    const dur = Math.round((Date.now() - r.t0) / 1000);
    if (!r.send || dur < 1) return;
    const type = rec.mimeType || mime || 'audio/webm';
    const blob = new Blob(r.chunks, { type });
    const ext = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm';
    const url = await chatUpload(blob, ext, type.split(';')[0]);
    if (url) await chatPost({ kind: 'voice', text: '', file_url: url, file_name: 'ovozli-xabar.' + ext, file_size: blob.size, duration_sec: dur });
  };
  rec.start(250);
  $('mx-rectime').textContent = '0:00';
  $('mx-recbar').classList.remove('hidden'); $('mx-comp').classList.add('hidden');
  try { navigator.vibrate?.(30); } catch (e) { /* */ }
};
window.chatRecStop = send => { if (!CH.rec) return; CH.rec.send = !!send; CH.rec.rec.stop(); };
window.chatRecCancel = () => chatRecStop(false);
let player = null;
window.chatPlay = (btn, url) => {
  if (player && player._url === url) { if (player.paused) { player.play(); btn.textContent = '❚❚'; } else { player.pause(); btn.textContent = '▶'; } return; }
  if (player) { player.pause(); player._btn.textContent = '▶'; }
  player = new Audio(url); player._url = url; player._btn = btn;
  const bar = btn.parentNode.querySelector('.mx-wave i'), lab = btn.parentNode.querySelector('span');
  player.ontimeupdate = () => { if (player.duration) bar.style.width = (100 * player.currentTime / player.duration) + '%'; lab.textContent = mmss(player.currentTime); };
  player.onended = () => { btn.textContent = '▶'; bar.style.width = '0%'; };
  player.play().then(() => { btn.textContent = '❚❚'; }).catch(() => toast('Audio ochilmadi', false));
};
window.chatView = url => {
  const v = document.createElement('div'); v.id = 'mx-viewer'; v.className = 'mx-viewer';
  v.innerHTML = `<img src="${esc(url)}" alt=""><a href="${esc(url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">⬇ Yuklab olish</a>`;
  v.onclick = () => history.back();
  document.body.appendChild(v); history.pushState({ mxv: 1 }, '');
};

// ---- Javob berish, nusxa, o'chirish (uzoq bosish / sichqoncha o'ng tugmasi / o'ngga surish)
function chatReplyClear() { CH.reply = null; $('mx-replybar')?.classList.add('hidden'); }
window.chatReplyClear = chatReplyClear;
window.chatReply = id => {
  const m = CH.byId[id]; if (!m || !CH.open?.can) return;
  CH.reply = m;
  const bar = $('mx-replybar');
  bar.innerHTML = `<span class="text-xl">↩️</span><div class="flex-1 min-w-0"><b>${esc(m.author_name)}</b><div class="truncate">${esc(snippet(m))}</div></div><button class="mx-ib" onclick="chatReplyClear()">✕</button>`;
  bar.classList.remove('hidden'); $('mx-inp')?.focus();
};
function chatMenu(id, x, y) {
  const m = CH.byId[id]; if (!m) return;
  const canDel = !m.deleted && (m.staff_id === S.me.id || (CH.open.kind === 'g' && CH.open.can));
  document.getElementById('mx-menu')?.remove();
  const el = document.createElement('div'); el.id = 'mx-menu'; el.className = 'mx-menu';
  el.innerHTML = `${CH.open.can && !m.deleted ? `<button onclick="chatReply(${id})">↩️ Javob berish</button>` : ''}
    ${m.text && !m.deleted ? `<button onclick="navigator.clipboard?.writeText(${esc(JSON.stringify(m.text))});toast('Nusxa olindi')">📋 Nusxa olish</button>` : ''}
    ${m.file_url && !m.deleted ? `<button onclick="window.open('${esc(m.file_url)}','_blank')">⬇ Faylni ochish</button>` : ''}
    ${canDel ? `<button class="red" onclick="chatDelete(${id})">🗑 O‘chirish</button>` : ''}`;
  document.body.appendChild(el);
  const r = el.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  el.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  const close = ev => { if (!el.contains(ev.target)) { el.remove(); document.removeEventListener('pointerdown', close, true); } };
  setTimeout(() => document.addEventListener('pointerdown', close, true), 0);
  el.addEventListener('click', () => { el.remove(); document.removeEventListener('pointerdown', close, true); });
}
window.chatDelete = async id => {
  if (!confirm('Xabar o‘chirilsinmi?')) return;
  if (window.KA_DEMO) { const m = CH.byId[id]; if (m) { m.deleted = true; $(`mx${id}`).outerHTML = chatBubble(m); } return; }
  const { error } = await sb.from('ka_messages').update({ deleted: true }).eq('id', id);
  if (error) toast(error.message, false);
};
document.addEventListener('contextmenu', e => { const row = e.target.closest?.('.mx-row'); if (!row || e.target.closest('a,audio')) return; e.preventDefault(); chatMenu(Number(row.dataset.id), e.clientX, e.clientY); });
document.addEventListener('dblclick', e => { const row = e.target.closest?.('.mx-row'); if (row && !e.target.closest('a,button,img')) chatReply(Number(row.dataset.id)); });
(() => {
  let sx = 0, sy = 0, row = null, lp = null, dx = 0;
  document.addEventListener('touchstart', e => {
    row = e.target.closest?.('.mx-row'); if (!row) return;
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY; dx = 0;
    lp = setTimeout(() => { lp = null; try { navigator.vibrate?.(20); } catch (er) { /* */ } chatMenu(Number(row.dataset.id), sx, sy); row = null; }, 480);
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!row) return;
    const t = e.touches[0]; dx = t.clientX - sx; const dy = t.clientY - sy;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) { clearTimeout(lp); lp = null; }
    if (Math.abs(dy) > Math.abs(dx) || dx < 0) { row.style.transform = ''; return; }
    row.style.transform = `translateX(${Math.min(dx, 80)}px)`;
  }, { passive: true });
  document.addEventListener('touchend', () => {
    clearTimeout(lp); lp = null;
    if (!row) return;
    const id = Number(row.dataset.id);
    row.style.transition = 'transform .2s'; row.style.transform = '';
    setTimeout(() => { if (row) row.style.transition = ''; }, 220);
    if (dx > 60) chatReply(id);
    row = null; dx = 0;
  });
})();

// ---- Video qo'ng'iroq: guruhga — jonli dars (a'zolarga botda xabar), shaxsiy — faqat shu kitobxonga
window.chatCall = async () => {
  const o = CH.open; if (!o) return;
  if (o.live) return startLesson(o.live);
  if (!confirm(o.kind === 'g' ? `«${o.title}» guruhida video dars boshlansinmi? A’zolarga botda «Qo‘shilish» tugmasi boradi.` : `${o.title} bilan video qo‘ng‘iroq boshlansinmi? Unga botda «Qo‘shilish» tugmasi boradi.`)) return;
  if (window.KA_DEMO) return toast('Demo rejimda video qo‘ng‘iroq ishlamaydi', false);
  const w = preOpen();
  const r = await meetFn('instant', o.kind === 'g' ? { groupId: o.id, title: `📹 ${o.title}` } : { memberId: o.id, title: `📹 ${o.title} bilan suhbat` });
  if (!r.ok) { w?.close(); return toast(r.error, false); }
  const mid = r.meeting?.id;
  if (mid) {
    o.live = mid; $('mx-callbtn')?.classList.add('live');
    if (o.kind === 'g') { fn('meeting_notify', { id: mid }); await chatPost({ kind: 'call', text: '📹 Video dars boshlandi', meeting_id: mid }); }
    else await chatPost({ kind: 'call', text: '📹 Video qo‘ng‘iroq', meeting_id: mid });
  }
  openRoom(r, w);
};

window.chatInfo = async () => {
  const o = CH.open; if (!o) return;
  if (o.kind === 'g') {
    const [{ data: g }, { data: mem }] = await Promise.all([
      sb.from('ka_groups').select('name,description,invite_code').eq('id', o.id).maybeSingle(),
      sb.from('ka_group_members').select('member:ka_members(id,full_name,city)').eq('group_id', o.id)
    ]);
    modal(`<div class="flex items-center gap-3 mb-3">${avatar(o.key, o.title)}<div><h2 class="font-serif text-2xl font-black">${esc(g?.name || o.title)}</h2><div class="text-sm text-slate-500">${esc(g?.description || '')}</div></div></div>
      ${g?.invite_code ? `<div class="text-sm mb-3">🔑 Taklif kodi: <b class="font-mono">${esc(g.invite_code)}</b></div>` : ''}
      <h3 class="font-black mb-2">👤 A’zolar (${(mem || []).length})</h3>
      <div class="max-h-80 overflow-y-auto space-y-1">${(mem || []).map(x => `<div class="flex items-center gap-2 p-1.5 rounded-xl hover:bg-violet-50">${avatar('d:' + x.member?.id, x.member?.full_name, 'sm')}<span class="flex-1 text-sm font-semibold">${esc(x.member?.full_name)} <span class="text-xs text-slate-400">${esc(x.member?.city || '')}</span></span>
        ${is('admin', 'moderator') ? `<button class="btn btn-soft btn-sm" onclick="closeModal();chatOpen('d:${x.member?.id}')">✉️ Yozish</button>` : ''}</div>`).join('') || '<div class="text-sm text-slate-400">A’zolar yo‘q</div>'}</div>
      <button class="btn btn-soft mt-4" onclick="closeModal();go('groups')">👥 Guruhlarni boshqarish</button>`);
  } else {
    const m = o.member || (await sb.from('ka_members').select('id,full_name,tg_username,phone,city,chat_id').eq('id', o.id).maybeSingle()).data || {};
    modal(`<div class="flex items-center gap-3 mb-3">${avatar(o.key, o.title)}<div><h2 class="font-serif text-2xl font-black">${esc(m.full_name || o.title)}</h2><div class="text-sm text-slate-500">${esc(m.city || '')}</div></div></div>
      <div class="space-y-1 text-sm">${m.phone ? `<div>📱 <a class="text-violet-600 font-bold" href="tel:${esc(m.phone)}">${esc(m.phone)}</a></div>` : ''}
      ${m.tg_username ? `<div>✈️ <a class="text-violet-600 font-bold" href="https://t.me/${esc(m.tg_username)}" target="_blank" rel="noopener">@${esc(m.tg_username)}</a></div>` : ''}
      <div>${m.chat_id ? '✅ Botga ulangan — xabarlar Telegram orqali yetkaziladi' : '⚠️ Botni ishga tushirmagan — xabar yetib bormaydi'}</div></div>`);
  }
};
window.chatNew = () => {
  modal(`<h2 class="font-serif text-2xl font-black mb-1">✏️ Yangi xabar</h2><p class="text-sm text-slate-500 mb-3">Kitobxonni tanlang — xabaringiz unga Telegram botda boradi.</p>
    <input id="mx-find" class="inp" placeholder="🔎 Ism yoki telefon" oninput="chatFind(this.value)" autofocus>
    <div id="mx-found" class="mt-3 max-h-96 overflow-y-auto space-y-1"></div>`);
  chatFind('');
  setTimeout(() => $('mx-find')?.focus(), 50);
};
window.chatFind = async q => {
  clearTimeout(window._mxf);
  window._mxf = setTimeout(async () => {
    let qq = sb.from('ka_members').select('id,full_name,city,phone,chat_id').eq('status', 'active').order('full_name').limit(30);
    const s = q.trim().replace(/[%,()]/g, '');
    if (s) qq = qq.or(`full_name.ilike.%${s}%,phone.ilike.%${s}%`);
    const { data } = await qq;
    const box = $('mx-found'); if (!box) return;
    box.innerHTML = (data || []).map(m => `<button class="w-full flex items-center gap-3 p-2 rounded-2xl hover:bg-violet-50 text-left" onclick="closeModal();chatOpen('d:${m.id}')">
      ${avatar('d:' + m.id, m.full_name, 'sm')}<div class="flex-1 min-w-0"><div class="font-bold truncate">${esc(m.full_name)}</div><div class="text-xs text-slate-500">${esc(m.city || '')} ${m.chat_id ? '' : '· ⚠️ botga ulanmagan'}</div></div></button>`).join('') || '<div class="text-sm text-slate-400 p-2">Topilmadi</div>';
  }, 250);
};


sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.reload(); });
boot();
