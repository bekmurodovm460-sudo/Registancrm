// =========================================================
// 🎓 AKADEMIYA — darslik (kitob), video darslar, bob testlari va imtihonlar
//   Call CRM (track 'call') va Moliya (track 'moliya') uchun umumiy modul.
//   Kontent bazada: crm_academy_lessons (RLS). Savollar faqat RPC orqali —
//   javob kaliti test topshirilmaguncha brauzerga chiqmaydi.
//   mount(el, { track, me, isAdmin }) — el har safar yangi bo'lishi mumkin; holat window.__acad da.
// =========================================================
const crm = () => window.crm || {};
const sb = () => crm().sb;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m, i = '✅') => (window.showToast ? window.showToast(m, i) : alert(m));
const BUCKET = 'call-academy';
const TRACK = {
  call: { title: 'Akademiya', book: '“Mahsulot mijozga sotilmaydi”', sub: 'Call markaz uchun darslik · video darslar · testlar va imtihonlar', unit: 'bob', exams: ['narx', 'vaziyat', 'final'],
    grad: 'radial-gradient(130% 160% at 0% 0%,#1e3a8a 0%,#0F1F45 45%,#0b132b 100%)' },
  moliya: { title: 'Moliya akademiyasi', book: 'Moliyachi qo‘llanmasi', sub: 'Moliyachilar uchun bilimlar · video darslar · testlar', unit: 'modul', exams: ['mfinal'],
    grad: 'radial-gradient(130% 160% at 0% 0%,#047857 0%,#064e3b 45%,#022c22 100%)' }
};
const EXAM = {
  narx: { ic: '💰', s: 'Narx', d: '2- va 10-boblar: markaz ma’lumotlari, narx jadvali va chegirma hisoblari' },
  vaziyat: { ic: '🎭', s: 'Vaziyat', d: '“Ota-ona shunday dedi — eng to‘g‘ri javob qaysi?” Real vaziyatlar' },
  final: { ic: '🏁', s: 'Yakuniy', d: 'Barcha boblardan. Hamma bob testidan o‘tgach ochiladi · kuniga 1 marta' },
  mfinal: { ic: '🏁', s: 'Yakuniy', d: 'Barcha modullardan. Hamma modul testidan o‘tgach ochiladi · kuniga 1 marta' }
};
const KIND = { calc: ['🧮', 'Hisob-kitob', '#0369a1', '#e0f2fe'], case: ['🎭', 'Vaziyat', '#7c2d12', '#ffedd5'], test: ['📘', 'Bilim', '#334155', '#f1f5f9'] };

const A = window.__acad = window.__acad || { t: {}, el: null, opts: {} };
const track = () => (A.opts.track === 'moliya' ? 'moliya' : 'call');
const T = () => A.t[track()] || (A.t[track()] = { view: 'home', tab: 'text', lessons: null, board: null, vurl: {}, vmark: {}, adm: 'res' });
const isCh = id => /^[bm]\d{2}$/.test(id || '');
const lessonOf = id => (T().lessons || []).find(l => l.id === id);
const chNo = l => (l?.no ?? '');
const examTitle = ex => {
  if (isCh(ex)) { const l = lessonOf(ex); return `${chNo(l)}-${TRACK[track()].unit}${l ? ' · ' + l.title : ''}`; }
  return T().board?.exams?.[ex]?.title || ex;
};
const dmy = t => { if (!t) return '—'; const d = new Date(t); return isNaN(d) ? '—' : d.toLocaleDateString('ru-RU'); };
const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t).getTime()) / 60000); if (m < 1) return 'hozir'; if (m < 60) return `${m} daq oldin`; const h = Math.round(m / 60); if (h < 24) return `${h} soat oldin`; return `${Math.round(h / 24)} kun oldin`; };

// ---------------------------------------------------------
// Yuklash
// ---------------------------------------------------------
async function load(force = false) {
  const t = T(), tr = track();
  if (!sb()) return;
  if (t.loading && !force) return t.loading;
  t.loading = Promise.all([
    sb().from('crm_academy_lessons').select('id,no,title,subtitle,pages,body_md,key_points,video_path,video_sec,video_status,video_error').eq('track', tr).order('no'),
    sb().rpc('crm_academy_board', { p_name: A.opts.me || null, p_track: tr }),
    sb().storage.from(BUCKET).list('pdf', { limit: 20 }).catch(() => ({ data: [] }))
  ]).then(([l, b, p]) => {
    if (l.error) throw new Error(l.error.message);
    t.lessons = l.data || [];
    t.board = b.error ? null : b.data;
    t.boardErr = b.error ? b.error.message : null;
    t.pdf = (p?.data || []).some(f => f.name === `${tr}.pdf`);
    t.err = null; t.me = A.opts.me || '';
  }).catch(e => { t.err = e.message || String(e); }).finally(() => { t.loading = null; draw(); });
  return t.loading;
}
async function reloadBoard() {
  const t = T();
  const { data, error } = await sb().rpc('crm_academy_board', { p_name: A.opts.me || null, p_track: track() });
  if (!error) { t.board = data; t.me = A.opts.me || ''; }
}
function my() {
  const b = T().board || {}, me = b.me || A.opts.me || '';
  return {
    me,
    prog: new Map((b.progress || []).filter(p => p.op === me).map(p => [p.l, p])),
    best: new Map((b.best || []).filter(x => x.op === me).map(x => [x.exam, x])),
    open: new Map((b.open || []).map(x => [x.exam, x])),
    today: new Set(b.triedToday || [])
  };
}
const poolOf = id => Number(T().board?.pool?.[id] || 0);

// ---------------------------------------------------------
// Mini-markup → HTML (kitob matni bazada shu formatda)
// ---------------------------------------------------------
function inl(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(/\[([^[\]]{1,220})\]/g, '<span class="ac-ph" title="Markazning amaldagi ma‘lumoti bilan to‘ldiriladi">$1</span>');
}
function md(src) {
  const L = String(src || '').replace(/\r/g, '').split('\n'), out = [];
  const nb = j => { while (j < L.length && !L[j].trim()) j++; return j; };
  let i = 0;
  while (i < L.length) {
    const s = L[i].trim();
    if (!s) { i++; continue; }
    if (s.startsWith('@ ')) { out.push(`<p class="ac-lead">${inl(s.slice(2))}</p>`); i++; continue; }
    if (s.startsWith('### ')) { out.push(`<h4>${inl(s.slice(4))}</h4>`); i++; continue; }
    if (s.startsWith('## ')) { out.push(`<h3>${inl(s.slice(3))}</h3>`); i++; continue; }
    if (s.startsWith('! ')) { out.push(`<div class="ac-note"><span>💡</span><div>${inl(s.slice(2))}</div></div>`); i++; continue; }
    if (s.startsWith('- ')) {
      const it = [];
      while (i < L.length) { const j = nb(i); if (j < L.length && L[j].trim().startsWith('- ')) { it.push(L[j].trim().slice(2)); i = j + 1; } else break; }
      out.push(`<ul>${it.map(x => `<li>${inl(x)}</li>`).join('')}</ul>`); continue;
    }
    if (/^\d+\.\s/.test(s)) {
      const it = [], start = parseInt(s, 10);
      while (i < L.length) { const j = nb(i); const m = j < L.length && L[j].trim().match(/^\d+\.\s+(.*)$/); if (m) { it.push(m[1]); i = j + 1; } else break; }
      out.push(`<ol start="${start}">${it.map(x => `<li>${inl(x)}</li>`).join('')}</ol>`); continue;
    }
    if (s.startsWith('> ')) {
      const it = [];
      while (i < L.length && L[i].trim().startsWith('> ')) { it.push(L[i].trim().slice(2)); i++; }
      out.push(`<div class="ac-dlg">${it.map(x => {
        const m = x.match(/^([^|]{1,30})\|\s*(.*)$/), who = m ? m[1].trim() : '', txt = m ? m[2] : x;
        const side = /menejer|operator|moliyachi/i.test(who) ? 'r' : /ustoz/i.test(who) ? 'u' : 'l';
        return `<div class="ac-msg ${side}"><div class="who">${esc(who)}</div><div class="txt">${inl(txt)}</div></div>`;
      }).join('')}</div>`); continue;
    }
    if (s.startsWith('|')) {
      const rows = [];
      while (i < L.length && L[i].trim().startsWith('|')) { rows.push(L[i].trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim())); i++; }
      const [h, ...b] = rows;
      out.push(`<div class="ac-tbl"><table><thead><tr>${h.map(c => `<th>${inl(c)}</th>`).join('')}</tr></thead><tbody>${b.map(r => `<tr>${r.map(c => `<td>${inl(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    out.push(`<p>${inl(s)}</p>`); i++;
  }
  return out.join('');
}

// ---------------------------------------------------------
// Ekranlar
// ---------------------------------------------------------
function draw() {
  const el = A.el; if (!el || !el.isConnected) return;
  styles();
  const t = T();
  if (!t.lessons) { el.innerHTML = `<div class="ac"><div class="ac-card ac-pad ac-mut">${t.err ? `⚠️ ${esc(t.err)} <button class="ac-btn ac-ghost" onclick="crmAcademy.reload()">↻ Qayta</button>` : '⏳ Akademiya yuklanmoqda…'}</div></div>`; return; }
  const body = { home: homeHtml, lesson: lessonHtml, test: testHtml, result: resultHtml, admin: adminHtml }[t.view] || homeHtml;
  el.innerHTML = `<div class="ac">${body()}</div>`;
  if (t.view === 'test') tick();
  if (t.view === 'lesson' && t.tab === 'video') bindVideo();
}
function needName() { return !(T().board?.me || A.opts.me); }
const nameWarn = () => needName() ? `<div class="ac-warn">👤 Natijalar ism bilan yoziladi — avval yuqorida <b>“Men kimman?”</b> dan ismingizni tanlang.</div>` : '';

function homeHtml() {
  const t = T(), tr = TRACK[track()], L = t.lessons, b = t.board || {}, { me, prog, best, open, today } = my();
  const ready = L.filter(l => l.body_md);
  const chs = L.filter(l => isCh(l.id));
  const readN = L.filter(l => prog.get(l.id)?.read).length;
  const vids = L.filter(l => l.video_status === 'done');
  const vidN = vids.filter(l => prog.get(l.id)?.vd).length;
  const passN = chs.filter(l => best.get(l.id)?.passed).length;
  const exN = tr.exams.filter(e => best.get(e)?.passed).length;
  const pct = Math.round(100 * (readN + passN + exN) / Math.max(1, L.length + chs.length + tr.exams.length));
  const next = L.find(l => l.body_md && (!prog.get(l.id)?.read || (isCh(l.id) && poolOf(l.id) && !best.get(l.id)?.passed)));
  const openList = [...open.values()];
  const stat = (ic, v, n, lbl) => `<div class="ac-st"><div class="v">${ic} ${v}${n === '' ? '' : `<small>/${n}</small>`}</div><div class="l">${lbl}</div></div>`;
  const chCard = l => {
    const p = prog.get(l.id), bs = best.get(l.id), q = poolOf(l.id), has = !!l.body_md;
    const vd = l.video_status === 'done' ? (p?.vd ? '<span class="ok">🎬 ✓</span>' : p?.vp ? `<span>🎬 ${p.vp}%</span>` : '<span>🎬</span>') : '';
    const ts = isCh(l.id) ? (bs ? `<span class="${bs.passed ? 'ok' : 'bad'}">📝 ${bs.best}%</span>` : q ? '<span>📝 —</span>' : '') : '';
    return `<button class="ac-ch ${has ? '' : 'soon'} ${p?.read && (!isCh(l.id) || bs?.passed || !q) ? 'done' : ''}" onclick="crmAcademy.open('${l.id}')">
      <div class="no">${isCh(l.id) ? chNo(l) : l.id === 'k00' ? '★' : '＋'}</div>
      <div class="tt">${esc(l.title)}</div>
      <div class="sb">${[l.subtitle && esc(l.subtitle), l.pages && esc(l.pages) + '-betlar'].filter(Boolean).join(' · ')}</div>
      <div class="chips">${has ? `<span class="${p?.read ? 'ok' : ''}">📖 ${p?.read ? '✓' : ''}</span>${vd}${ts}` : '<span>⏳ tayyorlanmoqda</span>'}</div>
    </button>`;
  };
  const exCard = ex => {
    const c = b.exams?.[ex] || {}, bs = best.get(ex), m = EXAM[ex] || {}, isFinal = ex === 'final' || ex === 'mfinal';
    const lock = isFinal && !b.realAdmin && passN < chs.length;
    const done = today.has(ex) && !open.has(ex) && !b.realAdmin;
    const pool = ex === 'narx' ? poolOf('b02') + poolOf('b10') : ex === 'vaziyat' ? poolOf('case') : chs.reduce((a, l) => a + poolOf(l.id), 0);
    const btn = !pool ? '<span class="ac-tag">⏳ savollar tayyorlanmoqda</span>'
      : lock ? `<span class="ac-tag">🔒 ${passN}/${chs.length} ${tr.unit} testi</span>`
      : done ? '<span class="ac-tag">⏰ Bugun topshirildi — ertaga</span>'
      : `<button class="ac-btn ac-pri" onclick="crmAcademy.start('${ex}')">${open.has(ex) ? '▶️ Davom ettirish' : bs ? '🔁 Qayta topshirish' : '🚀 Boshlash'}</button>`;
    return `<div class="ac-ex ${bs?.passed ? 'passed' : ''}">
      <div class="ic">${m.ic || '📝'}</div>
      <div class="bd"><div class="tt">${esc(c.title || ex)}</div><div class="ds">${esc(m.d || '')}</div>
        <div class="mt">${c.n || '?'} savol · ${c.min || '?'} daqiqa · o‘tish ${c.pass || '?'}%${bs ? ` · <b class="${bs.passed ? 'okc' : 'badc'}">eng yaxshi ${bs.best}%${bs.passed ? ' ✅' : ''}</b> · ${bs.tries} urinish` : ''}</div></div>
      <div class="ac-exb">${btn}</div></div>`;
  };
  return `
  <div class="ac-hero" style="background:${tr.grad}">
    <div class="ac-hero-top">
      <div><div class="ac-kick">🎓 ${esc(tr.title)}</div><div class="ac-h1">${esc(tr.book)}</div><div class="ac-h2">${esc(tr.sub)}</div></div>
      <div class="ac-ring" style="--p:${pct}"><div><b>${pct}%</b><small>umumiy</small></div></div>
    </div>
    <div class="ac-stats">${stat('📖', readN, ready.length || L.length, 'o‘qildi')}${vids.length ? stat('🎬', vidN, vids.length, 'video ko‘rildi') : stat('🎬', '—', '', 'video darslar tez orada')}${stat('📝', passN, chs.length, `${tr.unit} testi o‘tildi`)}${stat('🏆', exN, tr.exams.length, 'imtihon')}</div>
    <div class="ac-hero-act">
      ${next ? `<button class="ac-btn ac-white" onclick="crmAcademy.open('${next.id}')">▶️ Davom ettirish: ${isCh(next.id) ? chNo(next) + '-' + tr.unit : esc(next.title)}</button>` : ''}
      ${t.pdf ? '<button class="ac-btn ac-glass" onclick="crmAcademy.pdf()">📄 Kitob (PDF)</button>' : ''}
      ${b.all ? '<button class="ac-btn ac-glass" onclick="crmAcademy.admin()">📊 Natijalar va boshqaruv</button>' : ''}
      ${me ? `<span class="ac-me">👤 ${esc(me)}</span>` : ''}
    </div>
  </div>
  ${nameWarn()}
  ${openList.length ? `<div class="ac-open">⏳ Tugallanmagan test: ${openList.map(o => `<button class="ac-btn ac-pri ac-sm" onclick="crmAcademy.start('${o.exam}')">▶️ ${esc(examTitle(o.exam))} · ${Math.max(0, Math.round((new Date(o.deadline) - Date.now()) / 60000))} daq qoldi</button>`).join(' ')}</div>` : ''}
  <div class="ac-sec"><div class="ac-h3">📚 ${tr.unit === 'bob' ? 'Boblar' : 'Modullar'}</div><div class="ac-mut ac-small">Har ${tr.unit}: 📖 matn → 🎬 video → 📝 test (10 savol, 10 daqiqa, o‘tish 80%, cheksiz qayta topshirish)</div></div>
  <div class="ac-grid">${L.map(chCard).join('')}</div>
  <div class="ac-sec"><div class="ac-h3">🏆 Imtihonlar</div></div>
  <div class="ac-exams">${tr.exams.map(exCard).join('')}</div>`;
}

function lessonHtml() {
  const t = T(), l = lessonOf(t.lessonId); if (!l) { t.view = 'home'; return homeHtml(); }
  const tr = TRACK[track()], { prog, best, open } = my(), p = prog.get(l.id), bs = best.get(l.id), q = poolOf(l.id);
  const idx = t.lessons.indexOf(l), prev = t.lessons[idx - 1], next = t.lessons[idx + 1];
  const tab = (k, lbl) => `<button class="${t.tab === k ? 'on' : ''}" onclick="crmAcademy.tab('${k}')">${lbl}</button>`;
  let body = '';
  if (t.tab === 'video') {
    if (l.video_status === 'done' && l.video_path) {
      const u = t.vurl[l.id];
      body = u && u.exp > Date.now() ? `<div class="ac-vid"><video id="ac-video" controls playsinline preload="metadata" src="${esc(u.url)}"></video></div>
        <div class="ac-mut ac-small" style="margin-top:8px">🎬 ${l.video_sec ? Math.round(l.video_sec / 60) + ' daqiqa · ' : ''}ko‘rilgan: <b>${p?.vp || 0}%</b>${p?.vd ? ' ✅' : ''}</div>`
        : '<div class="ac-card ac-pad ac-mut">⏳ Video ochilmoqda…</div>';
      if (!(u && u.exp > Date.now())) videoUrl(l);
    } else {
      body = `<div class="ac-card ac-pad ac-center"><div style="font-size:44px">🎬</div><div class="ac-h3" style="margin-top:6px">Video dars tayyorlanmoqda</div>
        <div class="ac-mut ac-small" style="margin-top:4px">${l.video_status === 'rendering' ? '⚙️ Hozir yasalmoqda…' : l.video_status === 'queued' ? '🕒 Navbatda' : l.video_status === 'error' ? '⚠️ Xatolik — admin qayta navbatga qo‘yadi' : 'Tez orada shu yerda paydo bo‘ladi.'} Hozircha 📖 matnni o‘qing.</div></div>`;
    }
  } else if (t.tab === 'test') {
    const c = T().board?.exams?.lesson || {};
    body = !isCh(l.id) ? '<div class="ac-card ac-pad ac-mut">Bu bo‘lim uchun test yo‘q.</div>'
      : !q ? `<div class="ac-card ac-pad ac-mut">⏳ Bu ${tr.unit} savollari tayyorlanmoqda.</div>`
      : `<div class="ac-card ac-pad ac-center">
          <div style="font-size:44px">📝</div><div class="ac-h3">${chNo(l)}-${tr.unit} testi</div>
          <div class="ac-mut" style="margin-top:4px">${c.n || 10} savol · ${c.min || 10} daqiqa · o‘tish ${c.pass || 80}% · savollar har safar aralashadi</div>
          ${bs ? `<div style="margin-top:8px;font-weight:900" class="${bs.passed ? 'okc' : 'badc'}">Eng yaxshi natija: ${bs.best}%${bs.passed ? ' ✅ o‘tilgan' : ''} · ${bs.tries} urinish</div>` : ''}
          <button class="ac-btn ac-pri ac-lg" style="margin-top:14px" onclick="crmAcademy.start('${l.id}')">${open.has(l.id) ? '▶️ Davom ettirish' : bs ? '🔁 Qayta topshirish' : '🚀 Testni boshlash'}</button>
        </div>`;
  } else {
    body = !l.body_md ? '<div class="ac-card ac-pad ac-mut">⏳ Bu bo‘lim matni tayyorlanmoqda.</div>' : `
      ${(l.key_points || []).length ? `<div class="ac-keys"><div class="ac-h4">🔑 Asosiy fikrlar</div><ul>${l.key_points.map(k => `<li>${inl(k)}</li>`).join('')}</ul></div>` : ''}
      <article class="ac-doc">${md(l.body_md)}</article>
      <div class="ac-endbar">
        ${p?.read ? `<span class="ac-tag okt">✅ O‘qilgan · ${dmy(p.read)}</span>` : `<button class="ac-btn ac-ok ac-lg" onclick="crmAcademy.read('${l.id}')">✅ O‘qidim</button>`}
        ${isCh(l.id) && q ? `<button class="ac-btn ac-pri ac-lg" onclick="crmAcademy.tab('test')">📝 ${tr.unit === 'bob' ? 'Bob' : 'Modul'} testiga o‘tish →</button>` : ''}
      </div>`;
  }
  return `
  <div class="ac-top">
    <button class="ac-btn ac-ghost" onclick="crmAcademy.home()">← Akademiya</button>
    <div class="ac-nav">${prev ? `<button class="ac-btn ac-ghost ac-sm" onclick="crmAcademy.open('${prev.id}')">‹ ${isCh(prev.id) ? chNo(prev) + '-' + tr.unit : esc(prev.title)}</button>` : ''}${next ? `<button class="ac-btn ac-ghost ac-sm" onclick="crmAcademy.open('${next.id}')">${isCh(next.id) ? chNo(next) + '-' + tr.unit : esc(next.title)} ›</button>` : ''}</div>
  </div>
  <div class="ac-lhead">
    <div class="ac-kick2">${isCh(l.id) ? `${chNo(l)}-${tr.unit.toUpperCase()}` : esc(l.title).toUpperCase()}${l.pages ? ` · ${esc(l.pages)}-betlar` : ''}</div>
    <div class="ac-h1d">${esc(l.title)}</div>${l.subtitle ? `<div class="ac-mut">${esc(l.subtitle)}</div>` : ''}
    <div class="ac-tabs">${tab('text', `📖 Matn${p?.read ? ' ✓' : ''}`)}${tab('video', `🎬 Video${p?.vd ? ' ✓' : ''}`)}${isCh(l.id) ? tab('test', `📝 Test${bs ? ` · ${bs.best}%` : ''}`) : ''}</div>
  </div>
  ${nameWarn()}
  ${body}`;
}

// ---------- Test ----------
function testHtml() {
  const x = T().test; if (!x) { T().view = 'home'; return homeHtml(); }
  const q = x.questions[x.cur], n = x.questions.length, ans = x.answers.filter(a => a != null).length, k = KIND[q.kind] || KIND.test;
  return `
  <div class="ac-test">
    <div class="ac-tbar">
      <button class="ac-btn ac-ghost ac-sm" onclick="crmAcademy.leave()">✕ Chiqish</button>
      <div class="ac-ttl">${esc(x.title)}</div>
      <div class="ac-timer" id="ac-timer">--:--</div>
    </div>
    <div class="ac-pbar"><i style="width:${Math.round(ans * 100 / n)}%"></i></div>
    <div class="ac-dots">${x.questions.map((_, i) => `<button class="${i === x.cur ? 'cur' : ''} ${x.answers[i] != null ? 'ans' : ''}" onclick="crmAcademy.go(${i})">${i + 1}</button>`).join('')}</div>
    <div class="ac-card ac-q">
      <div class="ac-qmeta"><span>Savol ${x.cur + 1} / ${n}</span><span class="ac-kind" style="color:${k[2]};background:${k[3]}">${k[0]} ${k[1]}</span></div>
      <div class="ac-qt">${inl(q.q)}</div>
      <div class="ac-opts">${q.options.map((o, i) => `<button class="ac-opt ${x.answers[x.cur] === i ? 'sel' : ''}" onclick="crmAcademy.pick(${i})"><span class="k">${i + 1}</span><span>${inl(o)}</span></button>`).join('')}</div>
    </div>
    <div class="ac-qnav">
      <button class="ac-btn ac-ghost" ${x.cur ? '' : 'disabled'} onclick="crmAcademy.go(${x.cur - 1})">← Oldingi</button>
      <span class="ac-mut ac-small">Javob: <b>${ans}/${n}</b><span class="ac-kbd"> · klaviatura: 1–${q.options.length}, ←/→</span></span>
      ${x.cur < n - 1 ? `<button class="ac-btn ac-pri" onclick="crmAcademy.go(${x.cur + 1})">Keyingi →</button>` : `<button class="ac-btn ac-ok" onclick="crmAcademy.submit()">✅ Topshirish</button>`}
    </div>
  </div>`;
}
function tick() {
  clearInterval(A.timer);
  const upd = () => {
    const x = T().test, el = document.getElementById('ac-timer');
    if (!x || T().view !== 'test') return clearInterval(A.timer);
    const left = Math.max(0, x.deadline - (Date.now() + x.skew));
    if (el) { const m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60; el.textContent = `⏱ ${m}:${String(s).padStart(2, '0')}`; el.classList.toggle('low', left < 60000); }
    if (left <= 0 && !x.sending) { clearInterval(A.timer); toast('Vaqt tugadi — test avtomatik topshirildi', '⏰'); api.submit(true); }
  };
  upd(); A.timer = setInterval(upd, 500);
}

// ---------- Natija ----------
function resultHtml() {
  const r = T().result; if (!r) { T().view = 'home'; return homeHtml(); }
  const again = r.exam;
  return `
  <div class="ac-res ${r.passed ? 'pass' : 'fail'}">
    <div class="ac-ring big" style="--p:${r.pct}"><div><b>${r.pct}%</b><small>${r.score}/${r.total}</small></div></div>
    <div>
      <div class="ac-kick2">${esc(examTitle(r.exam))}</div>
      <div class="ac-h1d">${r.passed ? '🎉 Tabriklaymiz — o‘tdingiz!' : r.late ? '⏰ Vaqtdan kech topshirildi' : '💪 Hali o‘tmadingiz'}</div>
      <div class="ac-mut">O‘tish chegarasi: ${r.pass}%. ${r.passed ? 'Natija saqlandi.' : 'Xatolaringizni ko‘rib chiqing va qayta urinib ko‘ring — savollar har safar aralashadi.'}</div>
      <div class="ac-row" style="margin-top:12px">
        <button class="ac-btn ac-ghost" onclick="crmAcademy.home()">← Akademiya</button>
        ${isCh(again) ? `<button class="ac-btn ac-ghost" onclick="crmAcademy.open('${again}')">📖 ${TRACK[track()].unit === 'bob' ? 'Bobni' : 'Modulni'} qayta o‘qish</button>` : ''}
        ${again === 'final' || again === 'mfinal' ? '' : `<button class="ac-btn ac-pri" onclick="crmAcademy.start('${again}')">🔁 Qayta topshirish</button>`}
      </div>
    </div>
  </div>
  <div class="ac-sec"><div class="ac-h3">🧐 Javoblar tahlili</div><div class="ac-mut ac-small">${r.review.filter(x => !x.ok).length} ta xato · har biri uchun to‘g‘ri javob va ${TRACK[track()].unit === 'bob' ? 'kitobdagi bet' : 'izoh'}</div></div>
  <div class="ac-rev">${r.review.map(x => `
    <div class="ac-card ac-rq ${x.ok ? 'ok' : 'no'}">
      <div class="ac-qmeta"><span>${x.ok ? '✅' : '❌'} ${x.i + 1}-savol</span>${x.page ? `<span class="ac-tag">📖 ${x.page}-bet</span>` : ''}</div>
      <div class="ac-qt sm">${inl(x.q)}</div>
      <div class="ac-ropts">${x.options.map((o, i) => `<div class="${i === x.correct ? 'c' : i === x.your ? 'w' : ''}">${i === x.correct ? '✔' : i === x.your ? '✘' : '·'} ${inl(o)}</div>`).join('')}</div>
      ${x.your == null ? '<div class="ac-small badc" style="font-weight:800">Javob berilmagan</div>' : ''}
      ${x.explain ? `<div class="ac-exp">💡 ${inl(x.explain)}</div>` : ''}
    </div>`).join('')}</div>`;
}

// ---------- Admin ----------
function adminHtml() {
  const t = T(), b = t.board || {}, tr = TRACK[track()];
  const tab = (k, lbl) => `<button class="${t.adm === k ? 'on' : ''}" onclick="crmAcademy.adm('${k}')">${lbl}</button>`;
  let body = '';
  if (t.adm === 'q') body = qAdminHtml();
  else if (t.adm === 'vid') body = vidAdminHtml();
  else if (t.adm === 'pdf') body = `<div class="ac-card ac-pad">
      <div class="ac-h4">📄 Kitob PDF</div>
      <div class="ac-mut ac-small" style="margin:4px 0 10px">Bir marta yuklaysiz — ${tr.unit === 'bob' ? 'operatorlar' : 'moliyachilar'} Akademiya bosh sahifasidan ochadi (yopiq bucket, vaqtinchalik havola).</div>
      ${t.pdf ? '<div class="ac-tag okt" style="margin-bottom:10px">✅ Yuklangan</div> <button class="ac-btn ac-ghost ac-sm" onclick="crmAcademy.pdf()">Ochish</button>' : ''}
      ${b.realAdmin ? `<div class="ac-row" style="margin-top:8px"><input type="file" id="ac-pdf" accept="application/pdf" class="ac-in"><button class="ac-btn ac-pri" onclick="crmAcademy.uploadPdf()">⬆️ Yuklash</button></div>` : '<div class="ac-mut ac-small">Yuklash faqat shaxsiy admin hisobidan.</div>'}
    </div>`;
  else body = resHtml();
  return `
  <div class="ac-top"><button class="ac-btn ac-ghost" onclick="crmAcademy.home()">← Akademiya</button><div class="ac-h3">📊 ${esc(tr.title)} — boshqaruv</div></div>
  <div class="ac-tabs" style="margin-bottom:12px">${tab('res', '📊 Natijalar')}${tab('q', '❓ Savollar')}${tab('vid', '🎬 Videolar')}${tab('pdf', '📄 PDF')}</div>
  ${body}`;
}
function matrix() {
  const t = T(), b = t.board || {}, L = t.lessons || [], tr = TRACK[track()];
  const chs = L.filter(l => isCh(l.id) && poolOf(l.id));
  const ops = [...new Set([...(b.progress || []).map(p => p.op), ...(b.best || []).map(x => x.op)])].filter(Boolean).sort((a, c) => a.localeCompare(c));
  const rows = ops.map(op => {
    const pr = (b.progress || []).filter(p => p.op === op), bs = new Map((b.best || []).filter(x => x.op === op).map(x => [x.exam, x]));
    const last = [...(b.best || []).filter(x => x.op === op).map(x => x.last), ...pr.map(p => p.read)].filter(Boolean).sort().pop();
    return { op, read: pr.filter(p => p.read).length, vid: pr.filter(p => p.vd).length, pass: chs.filter(l => bs.get(l.id)?.passed).length, bs, last };
  }).sort((a, c) => c.pass - a.pass || c.read - a.read || a.op.localeCompare(c.op));
  return { chs, rows, exams: tr.exams };
}
function resHtml() {
  const t = T(), b = t.board || {}, tr = TRACK[track()], { chs, rows, exams } = matrix();
  const cell = x => !x ? '<td class="e">—</td>' : `<td class="${x.passed ? 'p' : 'f'}" title="${x.tries} urinish · ${dmy(x.last)}">${x.best}%</td>`;
  return `
  <div class="ac-card ac-pad">
    <div class="ac-row" style="justify-content:space-between"><div class="ac-h4">👥 ${rows.length} ta xodim · ${chs.length} ${tr.unit} testi</div>
      <button class="ac-btn ac-ok ac-sm" onclick="crmAcademy.xlsx()">⬇️ Excel</button></div>
    ${rows.length ? `<div class="ac-tbl mx"><table><thead><tr><th>Xodim</th><th>📖</th><th>🎬</th><th>📝 o‘tdi</th>${chs.map(l => `<th title="${esc(l.title)}">${chNo(l)}</th>`).join('')}${exams.map(e => `<th title="${esc(b.exams?.[e]?.title || e)}">${EXAM[e]?.ic || ''} ${esc(EXAM[e]?.s || e)}</th>`).join('')}<th>Oxirgi</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td class="nm">${esc(r.op)}</td><td>${r.read}</td><td>${r.vid}</td><td><b>${r.pass}/${chs.length}</b></td>${chs.map(l => cell(r.bs.get(l.id))).join('')}${exams.map(e => cell(r.bs.get(e))).join('')}<td class="ac-small">${r.last ? ago(r.last) : '—'}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="ac-mut" style="margin-top:8px">Hali hech kim test topshirmagan.</div>'}
  </div>
  <div class="ac-card ac-pad" style="margin-top:12px"><div class="ac-h4">🕘 So‘nggi natijalar</div>
    <div class="ac-recent">${(b.recent || []).slice(0, 20).map(x => `<div><span class="${x.passed ? 'okc' : 'badc'}">${x.passed ? '✅' : '❌'} ${x.pct}%</span> <b>${esc(x.op)}</b> · ${esc(examTitle(x.exam))} <span class="ac-mut">· ${ago(x.at)}</span></div>`).join('') || '<div class="ac-mut">—</div>'}</div>
  </div>`;
}
function qAdminHtml() {
  const t = T(), b = t.board || {}, L = (t.lessons || []).filter(l => poolOf(l.id) || isCh(l.id));
  if (!b.realAdmin) return '<div class="ac-card ac-pad ac-mut">🔐 Savollar va javob kalitlari faqat shaxsiy admin hisobida ko‘rinadi (umumiy hisobda emas).</div>';
  const cur = t.qLesson || L[0]?.id, list = t.qList?.[cur];
  if (cur && !list && !t.qBusy) loadQs(cur);
  return `<div class="ac-row" style="margin-bottom:10px"><select class="ac-in" onchange="crmAcademy.qLesson(this.value)">${L.map(l => `<option value="${l.id}" ${l.id === cur ? 'selected' : ''}>${isCh(l.id) ? chNo(l) + '. ' : ''}${esc(l.title)} (${poolOf(l.id)})</option>`).join('')}</select>
    <span class="ac-mut ac-small">Noto‘g‘ri yoki eskirgan savolni “🚫 Nofaol” qiling — testlarga tushmaydi.</span></div>
  ${!list ? '<div class="ac-card ac-pad ac-mut">⏳ Yuklanmoqda…</div>' : list.map(q => `
    <div class="ac-card ac-rq ${q.active ? '' : 'off'}">
      <div class="ac-qmeta"><span>#${q.id} · ${(KIND[q.kind] || KIND.test)[0]} ${(KIND[q.kind] || KIND.test)[1]}${q.page ? ` · 📖 ${q.page}-bet` : ''}</span>
        <button class="ac-btn ac-sm ${q.active ? 'ac-ghost' : 'ac-ok'}" onclick="crmAcademy.qActive(${q.id}, ${!q.active})">${q.active ? '🚫 Nofaol' : '✅ Faollashtirish'}</button></div>
      <div class="ac-qt sm">${inl(q.q)}</div>
      <div class="ac-ropts">${(q.options || []).map((o, i) => `<div class="${i === q.answer ? 'c' : ''}">${i === q.answer ? '✔' : '·'} ${inl(o)}</div>`).join('')}</div>
      ${q.explain ? `<div class="ac-exp">💡 ${inl(q.explain)}</div>` : ''}
    </div>`).join('')}`;
}
function vidAdminHtml() {
  const t = T(), b = t.board || {}, S = { none: '— yo‘q', queued: '🕒 navbatda', rendering: '⚙️ yasalmoqda', done: '✅ tayyor', error: '⚠️ xato' };
  return `<div class="ac-card ac-pad"><div class="ac-h4">🎬 Video darslar</div>
    <div class="ac-mut ac-small" style="margin:4px 0 10px">Videolar GitHub Actions'da avtomatik yasaladi (ovoz + slaydlar) va yopiq bucket'ga yuklanadi.</div>
    <div class="ac-tbl"><table><thead><tr><th>Bo‘lim</th><th>Holat</th><th>Davomiylik</th><th></th></tr></thead><tbody>
    ${(t.lessons || []).map(l => `<tr><td>${isCh(l.id) ? chNo(l) + '. ' : ''}${esc(l.title)}</td><td>${S[l.video_status] || l.video_status}${l.video_error ? `<div class="ac-small badc">${esc(String(l.video_error).slice(0, 80))}</div>` : ''}</td><td>${l.video_sec ? Math.round(l.video_sec / 60) + ' daq' : '—'}</td>
      <td>${b.realAdmin && l.body_md && !['queued', 'rendering'].includes(l.video_status) ? `<button class="ac-btn ac-ghost ac-sm" onclick="crmAcademy.vQueue('${l.id}')">${l.video_status === 'done' ? '🔁 Qayta yasash' : '🎬 Navbatga'}</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}
async function loadQs(id) {
  const t = T(); t.qBusy = true;
  const { data, error } = await sb().rpc('crm_academy_questions_admin', { p_lesson: id });
  t.qBusy = false;
  if (error) { toast(error.message, '⚠️'); return; }
  t.qList = { ...(t.qList || {}), [id]: data || [] }; draw();
}

// ---------- Video ----------
async function videoUrl(l) {
  const t = T(); if (t.vBusy === l.id) return; t.vBusy = l.id;
  const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(l.video_path, 3600 * 3);
  t.vBusy = null;
  if (error) { toast('Video ochilmadi: ' + error.message, '⚠️'); return; }
  t.vurl[l.id] = { url: data.signedUrl, exp: Date.now() + 3600 * 3000 - 60000 }; draw();
}
function bindVideo() {
  const v = document.getElementById('ac-video'), t = T(), id = t.lessonId; if (!v) return;
  const rep = force => {
    if (!v.duration || needName()) return;
    const pct = Math.min(100, Math.round(v.currentTime * 100 / v.duration)), last = t.vmark[id] || 0;
    if (force || pct >= last + 10 || (pct >= 90 && last < 90)) {
      t.vmark[id] = pct;
      sb().rpc('crm_academy_mark', { p_name: A.opts.me || null, p_lesson: id, p_kind: 'video', p_pct: pct }).then(({ error }) => { if (!error) reloadBoard(); });
    }
  };
  v.addEventListener('timeupdate', () => rep(false));
  v.addEventListener('ended', () => { rep(true); toast('🎬 Video ko‘rildi — endi testni topshiring!', '🎉'); });
}

// ---------- Konfetti ----------
function confetti(n = 160) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999';
  cv.width = innerWidth; cv.height = innerHeight; document.body.appendChild(cv);
  const ctx = cv.getContext('2d'), col = ['#F2642A', '#fbbf24', '#10b981', '#3b82f6', '#a855f7', '#ec4899'];
  const P = Array.from({ length: n }, () => ({ x: innerWidth / 2 + (Math.random() - 0.5) * 240, y: innerHeight * 0.5, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 18 - 6, r: Math.random() * 6 + 4, c: col[Math.floor(Math.random() * col.length)], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4 }));
  const t0 = performance.now();
  (function f(tm) {
    const e = tm - t0; ctx.clearRect(0, 0, cv.width, cv.height);
    P.forEach(p => { p.vy += 0.45; p.x += p.vx; p.y += p.vy; p.a += p.va; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = Math.max(0, 1 - e / 2600); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); });
    if (e < 2700) requestAnimationFrame(f); else cv.remove();
  })(t0);
}

// ---------------------------------------------------------
// Amallar
// ---------------------------------------------------------
const api = window.crmAcademy = {
  mount(el, opts = {}) {
    const prevTrack = track();
    A.el = el; A.opts = { ...opts, track: opts.track === 'moliya' ? 'moliya' : 'call' };
    const t = T();
    if (!t.lessons && !t.loading) load();
    else if (prevTrack === track() && (opts.me || '') !== (t.me || '') && t.lessons) reloadBoard().then(draw);
    draw();
  },
  // Test yoki video davomida tashqi qayta chizish kerak emas
  busy() { const t = T(); const v = document.getElementById('ac-video'); return t.view === 'test' || !!(v && !v.paused); },
  reload() { T().lessons = null; load(true); draw(); },
  home() { const t = T(); t.view = 'home'; t.result = null; draw(); window.scrollTo?.({ top: 0, behavior: 'smooth' }); reloadBoard().then(draw); },
  open(id) { const t = T(), l = lessonOf(id); if (!l) return; t.view = 'lesson'; t.lessonId = id; t.tab = l.body_md || !isCh(id) ? 'text' : 'test'; draw(); A.el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); },
  tab(k) { T().tab = k; draw(); },
  async read(id) {
    if (needName()) return toast('Avval “Men kimman?” dan ismingizni tanlang', '👤');
    const { error } = await sb().rpc('crm_academy_mark', { p_name: A.opts.me || null, p_lesson: id, p_kind: 'read' });
    if (error) return toast(error.message, '⚠️');
    await reloadBoard(); toast('📖 O‘qildi deb belgilandi', '✅'); draw();
  },
  async start(exam) {
    if (needName()) return toast('Avval “Men kimman?” dan ismingizni tanlang', '👤');
    if ((exam === 'final' || exam === 'mfinal') && !my().open.has(exam) && !confirm('Yakuniy imtihonni kuniga 1 marta topshirish mumkin. Boshlaymizmi?')) return;
    const t = T(); if (t.starting) return; t.starting = true;
    const t0 = Date.now();
    const { data, error } = await sb().rpc('crm_academy_start', { p_exam: exam, p_name: A.opts.me || null });
    t.starting = false;
    if (error) return toast(error.message, '⚠️');
    const skew = new Date(data.now).getTime() - Math.round((t0 + Date.now()) / 2);
    const saved = (() => { try { return JSON.parse(localStorage.getItem('acAns:' + data.attempt) || 'null'); } catch { return null; } })();
    t.test = { ...data, deadline: new Date(data.deadline).getTime(), skew, cur: 0, answers: Array.isArray(saved) ? saved : Array(data.questions.length).fill(null) };
    t.view = 'test'; draw(); A.el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  },
  pick(i) {
    const x = T().test; if (!x || x.sending) return;
    x.answers[x.cur] = i;
    try { localStorage.setItem('acAns:' + x.attempt, JSON.stringify(x.answers)); } catch {}
    draw();
    if (x.cur < x.questions.length - 1) setTimeout(() => { if (T().test === x && x.answers[x.cur] === i) api.go(x.cur + 1); }, 280);
  },
  go(i) { const x = T().test; if (!x) return; x.cur = Math.max(0, Math.min(x.questions.length - 1, i)); draw(); },
  leave() {
    const x = T().test;
    if (x && !confirm('Testdan chiqasizmi? Taymer to‘xtamaydi — vaqt tugaguncha “Davom ettirish” mumkin.')) return;
    clearInterval(A.timer); T().view = 'home'; draw(); reloadBoard().then(draw);
  },
  async submit(auto = false) {
    const t = T(), x = t.test; if (!x || x.sending) return;
    const miss = x.answers.filter(a => a == null).length;
    if (!auto && miss && !confirm(`${miss} ta savolga javob berilmagan. Baribir topshirasizmi?`)) return;
    x.sending = true; clearInterval(A.timer);
    const { data, error } = await sb().rpc('crm_academy_submit', { p_attempt: x.attempt, p_answers: x.answers.map(a => (a == null ? null : a)) });
    if (error) { x.sending = false; toast(error.message, '⚠️'); if (!auto) tick(); return; }
    try { localStorage.removeItem('acAns:' + x.attempt); } catch {}
    t.result = data; t.test = null; t.view = 'result'; draw();
    if (data.passed) confetti(220);
    A.el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    reloadBoard().then(() => { if (T().view === 'result') draw(); });
  },
  async pdf() {
    const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(`pdf/${track()}.pdf`, 3600);
    if (error) return toast('PDF ochilmadi: ' + error.message, '⚠️');
    window.open(data.signedUrl, '_blank', 'noopener');
  },
  async uploadPdf() {
    const f = document.getElementById('ac-pdf')?.files?.[0]; if (!f) return toast('PDF faylni tanlang', '📄');
    if (f.size > 50 * 1024 * 1024) return toast('Fayl 50 MB dan katta', '⚠️');
    const { error } = await sb().storage.from(BUCKET).upload(`pdf/${track()}.pdf`, f, { upsert: true, contentType: 'application/pdf' });
    if (error) return toast(error.message, '⚠️');
    T().pdf = true; toast('📄 PDF yuklandi', '✅'); draw();
  },
  admin() { T().view = 'admin'; draw(); reloadBoard().then(draw); },
  adm(k) { T().adm = k; draw(); },
  qLesson(id) { T().qLesson = id; draw(); },
  async qActive(id, on) {
    const { error } = await sb().rpc('crm_academy_question_active', { p_id: id, p_active: on });
    if (error) return toast(error.message, '⚠️');
    const t = T(); Object.values(t.qList || {}).forEach(l => l.forEach(q => { if (q.id === id) q.active = on; }));
    toast(on ? 'Savol faollashtirildi' : 'Savol nofaol qilindi', on ? '✅' : '🚫'); reloadBoard().then(draw);
  },
  async vQueue(id) {
    const { error } = await sb().rpc('crm_academy_video_queue', { p_lesson: id });
    if (error) return toast(error.message, '⚠️');
    const l = lessonOf(id); if (l) { l.video_status = 'queued'; l.video_error = null; }
    toast('🎬 Video navbatga qo‘yildi (5–10 daqiqada tayyor)', '✅'); draw();
  },
  xlsx() {
    if (!window.XLSX) return toast('Excel kutubxonasi yuklanmagan', '⚠️');
    const { chs, rows, exams } = matrix(), b = T().board || {};
    const data = rows.map(r => {
      const o = { 'Xodim': r.op, 'O‘qilgan': r.read, 'Video': r.vid, [`${TRACK[track()].unit === 'bob' ? 'Bob' : 'Modul'} testlari o‘tildi`]: `${r.pass}/${chs.length}` };
      chs.forEach(l => { const x = r.bs.get(l.id); o[`${chNo(l)}. ${l.title}`] = x ? `${x.best}%${x.passed ? ' ✓' : ''}` : ''; });
      exams.forEach(e => { const x = r.bs.get(e); o[b.exams?.[e]?.title || e] = x ? `${x.best}%${x.passed ? ' ✓' : ''}` : ''; });
      o['Oxirgi faollik'] = r.last ? new Date(r.last).toLocaleString('ru-RU') : '';
      return o;
    });
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), 'Natijalar');
    XLSX.writeFile(wb, `akademiya-${track()}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }
};

// Klaviatura: test ekranida 1–6 javob, ←/→ savollar
if (!window.__acadKeys) {
  window.__acadKeys = true;
  document.addEventListener('keydown', e => {
    const t = T(), x = t.test;
    if (t.view !== 'test' || !x || !A.el?.isConnected || !A.el.offsetParent) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
    const n = Number(e.key);
    if (n >= 1 && n <= (x.questions[x.cur]?.options.length || 0)) { e.preventDefault(); api.pick(n - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); api.go(x.cur + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); api.go(x.cur - 1); }
  });
}

// ---------------------------------------------------------
// Uslublar (Tailwind'ga bog'liq emas)
// ---------------------------------------------------------
function styles() {
  if (document.getElementById('ac-style')) return;
  const s = document.createElement('style'); s.id = 'ac-style';
  s.textContent = `
  .ac{--navy:#0F1F45;--or:#F2642A;--ink:#0f172a;--mut:#64748b;--line:#e2e8f0;--ok:#059669;--bad:#dc2626;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);display:flex;flex-direction:column;gap:14px}
  .ac *{box-sizing:border-box}
  .ac-card{background:#fff;border:1px solid var(--line);border-radius:22px;box-shadow:0 10px 30px -22px rgba(15,23,42,.45)}
  .ac-pad{padding:18px}.ac-center{text-align:center}.ac-mut{color:var(--mut);font-weight:600}.ac-small{font-size:12px}
  .ac-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
  .ac-btn{display:inline-flex;align-items:center;gap:6px;padding:10px 16px;border-radius:14px;font-weight:900;font-size:13px;border:1px solid transparent;cursor:pointer;transition:transform .12s,box-shadow .2s,background .2s;line-height:1.1;font-family:inherit}
  .ac-btn:active{transform:scale(.96)}.ac-btn[disabled]{opacity:.4;cursor:default}
  .ac-sm{padding:7px 11px;font-size:12px;border-radius:12px}.ac-lg{padding:13px 22px;font-size:15px;border-radius:16px}
  .ac-pri{background:linear-gradient(135deg,#ff8a4c,var(--or));color:#fff;box-shadow:0 10px 22px -12px var(--or)}
  .ac-ok{background:linear-gradient(135deg,#10b981,var(--ok));color:#fff;box-shadow:0 10px 22px -12px var(--ok)}
  .ac-ghost{background:#fff;border-color:var(--line);color:#334155}.ac-ghost:hover{background:#f8fafc}
  .ac-white{background:#fff;color:var(--navy)}
  .ac-glass{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.28);color:#fff;backdrop-filter:blur(6px)}
  .ac-in{padding:9px 12px;border-radius:12px;border:1px solid #cbd5e1;font-size:13px;font-weight:700;background:#fff;font-family:inherit;max-width:100%}
  .ac-tag{display:inline-flex;align-items:center;gap:4px;padding:5px 10px;border-radius:999px;font-size:11px;font-weight:900;background:#f1f5f9;color:#475569}
  .ac-tag.okt{background:#d1fae5;color:#065f46}
  .okc{color:var(--ok)}.badc{color:var(--bad)}
  .ac-hero{position:relative;overflow:hidden;border-radius:28px;padding:22px;color:#fff;box-shadow:0 24px 44px -24px rgba(15,31,69,.8)}
  .ac-hero:after{content:"";position:absolute;right:-60px;top:-60px;width:240px;height:240px;border-radius:50%;background:radial-gradient(circle,rgba(242,100,42,.55),transparent 65%);pointer-events:none}
  .ac-hero>*{position:relative;z-index:1}
  .ac-hero-top{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
  .ac-kick{font-size:11px;font-weight:900;letter-spacing:.14em;text-transform:uppercase;color:#fdba74}
  .ac-h1{font-size:26px;font-weight:900;line-height:1.15;margin-top:4px}.ac-h2{font-size:13px;font-weight:700;opacity:.8;margin-top:4px}
  .ac-ring{--p:0;flex:none;width:96px;height:96px;border-radius:50%;background:conic-gradient(var(--or) calc(var(--p)*1%),rgba(255,255,255,.18) 0);display:grid;place-items:center}
  .ac-ring>div{width:76px;height:76px;border-radius:50%;background:var(--navy);display:grid;place-items:center;text-align:center;line-height:1.05}
  .ac-ring b{font-size:22px;font-weight:900;display:block}.ac-ring small{font-size:10px;font-weight:800;opacity:.75}
  .ac-ring.big{width:130px;height:130px}.ac-ring.big>div{width:104px;height:104px}.ac-ring.big b{font-size:30px}
  .ac-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:16px}
  .ac-st{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:10px 12px}
  .ac-st .v{font-size:20px;font-weight:900}.ac-st small{font-size:12px;opacity:.65;margin-left:2px}.ac-st .l{font-size:10.5px;font-weight:800;opacity:.75;margin-top:2px}
  .ac-hero-act{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;align-items:center}
  .ac-me{margin-left:auto;font-size:12px;font-weight:900;opacity:.9}
  .ac-warn{padding:12px 14px;border-radius:16px;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;font-size:13px;font-weight:700}
  .ac-open{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 14px;border-radius:16px;background:#fffbeb;border:1px solid #fde68a;font-weight:900;font-size:13px;color:#92400e}
  .ac-sec{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin-top:4px}
  .ac-h3{font-size:17px;font-weight:900}.ac-h4{font-size:14px;font-weight:900}
  .ac-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
  .ac-ch{position:relative;text-align:left;background:#fff;border:1px solid var(--line);border-radius:20px;padding:14px 14px 12px 64px;min-height:96px;cursor:pointer;font-family:inherit;color:inherit;transition:transform .15s,box-shadow .2s,border-color .2s}
  .ac-ch:hover{transform:translateY(-2px);box-shadow:0 14px 26px -18px rgba(15,31,69,.6);border-color:#cbd5e1}
  .ac-ch .no{position:absolute;left:12px;top:14px;width:40px;height:40px;border-radius:14px;display:grid;place-items:center;font-weight:900;font-size:17px;color:#fff;background:linear-gradient(135deg,#1e3a8a,var(--navy))}
  .ac-ch.done .no{background:linear-gradient(135deg,#10b981,#047857)}
  .ac-ch.soon{opacity:.6}.ac-ch.soon .no{background:#94a3b8}
  .ac-ch .tt{font-weight:900;font-size:13.5px;line-height:1.25}.ac-ch .sb{font-size:11px;font-weight:700;color:var(--mut);margin-top:3px}
  .ac-ch .chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}
  .ac-ch .chips span{font-size:10.5px;font-weight:900;padding:3px 7px;border-radius:999px;background:#f1f5f9;color:#475569}
  .ac-ch .chips .ok{background:#d1fae5;color:#065f46}.ac-ch .chips .bad{background:#fee2e2;color:#991b1b}
  .ac-exams{display:grid;gap:10px}
  .ac-ex{display:flex;flex-wrap:wrap;align-items:center;gap:12px;background:#fff;border:1px solid var(--line);border-radius:20px;padding:14px}
  .ac-ex.passed{border-color:#a7f3d0;background:linear-gradient(135deg,#ecfdf5,#fff)}
  .ac-ex .ic{font-size:30px;width:52px;height:52px;border-radius:16px;display:grid;place-items:center;background:#fff7ed}
  .ac-ex .bd{flex:1;min-width:200px}.ac-ex .tt{font-weight:900;font-size:15px}.ac-ex .ds{font-size:12px;font-weight:600;color:var(--mut);margin-top:2px}.ac-ex .mt{font-size:11.5px;font-weight:800;color:#475569;margin-top:6px}
  .ac-top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px}.ac-nav{display:flex;gap:6px}
  .ac-lhead{background:#fff;border:1px solid var(--line);border-radius:22px;padding:16px 18px}
  .ac-kick2{font-size:11px;font-weight:900;letter-spacing:.12em;color:var(--or)}
  .ac-h1d{font-size:24px;font-weight:900;line-height:1.2;margin:4px 0}
  .ac-tabs{display:inline-flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:16px;background:#f1f5f9;margin-top:10px}
  .ac-tabs button{padding:8px 14px;border-radius:12px;font-weight:900;font-size:13px;color:#475569;background:none;border:0;cursor:pointer;font-family:inherit}
  .ac-tabs button.on{background:#fff;color:var(--ink);box-shadow:0 4px 14px -6px rgba(15,23,42,.3)}
  .ac-keys{background:linear-gradient(135deg,#0F1F45,#1e3a8a);color:#fff;border-radius:22px;padding:16px 18px}
  .ac-keys ul{margin:8px 0 0;padding-left:18px;display:grid;gap:5px}.ac-keys li{font-size:13.5px;font-weight:700;line-height:1.4}.ac-keys li::marker{color:#fdba74}
  .ac-doc{background:#fff;border:1px solid var(--line);border-radius:22px;padding:22px clamp(16px,3vw,34px);font-size:15px;line-height:1.7;color:#1e293b}
  .ac-doc>*:first-child{margin-top:0}
  .ac-doc .ac-lead{font-size:17px;font-weight:700;color:var(--navy);border-left:4px solid var(--or);padding:4px 0 4px 14px;margin:0 0 14px}
  .ac-doc h3{font-size:19px;font-weight:900;color:var(--navy);margin:26px 0 10px;padding-top:14px;border-top:1px dashed var(--line)}
  .ac-doc h4{font-size:15.5px;font-weight:900;color:#9a3412;margin:18px 0 6px}
  .ac-doc p{margin:8px 0}.ac-doc ul,.ac-doc ol{margin:8px 0;padding-left:22px}.ac-doc li{margin:4px 0}.ac-doc li::marker{color:var(--or);font-weight:900}
  .ac-doc a{color:#0369a1;font-weight:700;word-break:break-all}
  .ac-ph{display:inline;padding:1px 6px;border-radius:6px;background:#fef3c7;color:#92400e;font-weight:800;font-size:.92em;-webkit-box-decoration-break:clone;box-decoration-break:clone}
  .ac-note{display:flex;gap:10px;padding:12px 14px;border-radius:16px;background:#fffbeb;border:1px solid #fde68a;color:#78350f;font-weight:700;margin:12px 0}
  .ac-dlg{display:flex;flex-direction:column;gap:8px;margin:12px 0}
  .ac-msg{max-width:min(620px,92%);padding:10px 14px;border-radius:18px;font-size:14.5px;line-height:1.55}
  .ac-msg .who{font-size:10.5px;font-weight:900;letter-spacing:.06em;text-transform:uppercase;margin-bottom:2px;opacity:.75}
  .ac-msg.r{align-self:flex-end;background:linear-gradient(135deg,#fff1e8,#ffe4d4);border:1px solid #fdc8a8;border-bottom-right-radius:6px}
  .ac-msg.r .who{color:#c2410c}
  .ac-msg.l{align-self:flex-start;background:#f1f5f9;border:1px solid #e2e8f0;border-bottom-left-radius:6px}
  .ac-msg.u{align-self:flex-start;background:#eff6ff;border:1px solid #bfdbfe;border-bottom-left-radius:6px}.ac-msg.u .who{color:#1d4ed8}
  .ac-tbl{overflow-x:auto;margin:12px 0;border-radius:16px;border:1px solid var(--line)}
  .ac-tbl table{border-collapse:collapse;width:100%;font-size:13.5px}
  .ac-tbl th{background:var(--navy);color:#fff;text-align:left;font-weight:900;padding:9px 12px;white-space:nowrap}
  .ac-tbl td{padding:8px 12px;border-top:1px solid var(--line);vertical-align:top}
  .ac-tbl tbody tr:nth-child(even) td{background:#f8fafc}
  .ac-tbl.mx td,.ac-tbl.mx th{text-align:center;padding:7px 8px;font-size:12px;white-space:nowrap}.ac-tbl.mx td.nm{text-align:left;font-weight:900;white-space:nowrap}
  .ac-tbl.mx td.p{background:#d1fae5!important;color:#065f46;font-weight:900}.ac-tbl.mx td.f{background:#fee2e2!important;color:#991b1b;font-weight:900}.ac-tbl.mx td.e{color:#cbd5e1}
  .ac-endbar{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;padding:6px 0 4px}
  .ac-vid{border-radius:22px;overflow:hidden;background:#000;aspect-ratio:16/9;box-shadow:0 20px 40px -24px rgba(0,0,0,.7)}
  .ac-vid video{width:100%;height:100%;display:block}
  .ac-test{display:flex;flex-direction:column;gap:12px;max-width:860px;width:100%;margin:0 auto}
  .ac-tbar{display:flex;align-items:center;gap:10px}.ac-ttl{flex:1;font-weight:900;font-size:15px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ac-timer{font-variant-numeric:tabular-nums;font-weight:900;font-size:16px;padding:7px 12px;border-radius:12px;background:var(--navy);color:#fff}
  .ac-timer.low{background:var(--bad);animation:acblink 1s infinite}
  @keyframes acblink{50%{opacity:.6}}
  .ac-pbar{height:8px;border-radius:99px;background:#e2e8f0;overflow:hidden}.ac-pbar i{display:block;height:100%;background:linear-gradient(90deg,var(--or),#fbbf24);border-radius:99px;transition:width .4s}
  .ac-dots{display:flex;flex-wrap:wrap;gap:6px}
  .ac-dots button{width:32px;height:32px;border-radius:10px;border:1px solid var(--line);background:#fff;font-weight:900;font-size:12px;color:#64748b;cursor:pointer;font-family:inherit}
  .ac-dots button.ans{background:#e0e7ff;border-color:#c7d2fe;color:#3730a3}.ac-dots button.cur{outline:3px solid var(--or);outline-offset:1px;color:var(--ink)}
  .ac-q{padding:20px}
  .ac-qmeta{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;font-weight:900;color:var(--mut)}
  .ac-kind{padding:4px 10px;border-radius:999px;font-size:11px}
  .ac-qt{font-size:19px;font-weight:900;line-height:1.4;margin:10px 0 14px}.ac-qt.sm{font-size:15px;margin:8px 0}
  .ac-opts{display:grid;gap:8px}
  .ac-opt{display:flex;align-items:flex-start;gap:12px;text-align:left;width:100%;padding:13px 14px;border-radius:16px;border:2px solid var(--line);background:#fff;font-size:15px;font-weight:700;line-height:1.4;cursor:pointer;font-family:inherit;color:inherit;transition:border-color .15s,background .15s,transform .1s}
  .ac-opt:hover{border-color:#fdba74;background:#fff7ed}.ac-opt:active{transform:scale(.99)}
  .ac-opt .k{flex:none;width:28px;height:28px;border-radius:9px;display:grid;place-items:center;background:#f1f5f9;font-weight:900;font-size:13px}
  .ac-opt.sel{border-color:var(--or);background:#fff7ed;box-shadow:0 0 0 4px rgba(242,100,42,.14)}.ac-opt.sel .k{background:var(--or);color:#fff}
  .ac-qnav{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px}
  .ac-res{display:flex;flex-wrap:wrap;gap:20px;align-items:center;padding:22px;border-radius:26px;border:1px solid var(--line);background:#fff}
  .ac-res.pass{background:linear-gradient(135deg,#ecfdf5,#fff);border-color:#a7f3d0}.ac-res.pass .ac-ring{background:conic-gradient(var(--ok) calc(var(--p)*1%),#d1fae5 0)}
  .ac-res.fail{background:linear-gradient(135deg,#fff7ed,#fff);border-color:#fed7aa}.ac-res.fail .ac-ring{background:conic-gradient(var(--or) calc(var(--p)*1%),#ffedd5 0)}
  .ac-res .ac-ring>div{background:#fff;color:var(--ink)}.ac-res>div:last-child{flex:1;min-width:240px}
  .ac-rev{display:grid;gap:10px}
  .ac-rq{padding:14px 16px;border-left:5px solid #cbd5e1}.ac-rq.ok{border-left-color:var(--ok)}.ac-rq.no{border-left-color:var(--bad)}.ac-rq.off{opacity:.55}
  .ac-ropts{display:grid;gap:4px;font-size:13.5px;font-weight:700}
  .ac-ropts>div{padding:6px 10px;border-radius:10px;color:#475569}
  .ac-ropts .c{background:#d1fae5;color:#065f46}.ac-ropts .w{background:#fee2e2;color:#991b1b;text-decoration:line-through}
  .ac-exp{margin-top:8px;padding:9px 12px;border-radius:12px;background:#f8fafc;font-size:13px;font-weight:600;color:#334155}
  .ac-recent{display:grid;gap:6px;margin-top:8px;font-size:13px}
  @media (max-width:640px){
    .ac-hero{padding:18px;border-radius:24px}.ac-h1{font-size:21px}.ac-ring{width:78px;height:78px}.ac-ring>div{width:62px;height:62px}.ac-ring b{font-size:18px}
    .ac-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.ac-me{margin-left:0}
    .ac-doc{font-size:14.5px;padding:16px}.ac-h1d{font-size:20px}.ac-qt{font-size:17px}.ac-msg{max-width:96%}
    .ac-kbd{display:none}.ac-qnav{flex-wrap:nowrap}.ac-q{padding:16px}
  }
  @media (prefers-reduced-motion:reduce){.ac *{animation:none!important;transition:none!important}}
  `;
  document.head.appendChild(s);
}
