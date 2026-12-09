// =========================================================
// REGISTAN CRM — 🧒 KIDS MOCK (alohida bo'lim)
//   • 🏆 Reyting: har bir fandan nechta to'g'ri topgani (1-fan / 2-fan), jami, ball, o'rin, sinf bo'yicha o'rin
//   • 📊 Tahlil: ball taqsimoti, fanlar bo'yicha o'rtacha, sinflar bo'yicha o'rtacha, davomat voronkasi
//   • 🧩 Savollar: har bir test kodi bo'yicha qaysi savolda ko'p xato qilingan
//   • 🚪 Xonalar: ro'yxat / keldi / natija / o'rtacha
//   • ⚠️ Nazorat: kelgan, lekin natijasi yo'qlar; yomon o'qilgan varaqlar
//   • 📥 Excel: barcha natijalar + har xona + har sinf alohida varaqda
// app.js dagi renderKidsMockTab ni almashtiradi (eski forma "⚙️ Qo'lda / Google Form" ichida qoladi).
// =========================================================

const crm = () => window.crm || {};
const esc = s => escapeHtml(s ?? '');
const legacy = window.renderKidsMockTab;
const K = window.kmUi = window.kmUi || { view: 'rank', session: '', room: 'ALL', grade: 'ALL', combo: 'ALL', q: '', sort: 'score' };
const isAdmin = () => crm().role === 'admin' || !crm().role;
const canEdit = () => ['admin', 'operator'].includes(crm().role) || !crm().role;

// ---------- ma'lumot ----------
const rules = () => {
  const r = state.mockRules || {};
  return { q1: Number(r.q1) || 40, w1: Number(r.w1) || 1.5, q2: Number(r.q2) || 40, w2: Number(r.w2) || 1 };
};
const maxScore = () => { const r = rules(); return r.q1 * r.w1 + r.q2 * r.w2; };
const r1 = n => Math.round(n * 10) / 10;
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
const gradeNum = g => { const m = String(g || '').match(/\d+/); return m ? Number(m[0]) : 0; };

function sessions() {
  const set = new Set();
  (state.mockStudents || []).forEach(m => m.session && set.add(m.session));
  (crm().registrations || []).forEach(r => r.session && set.add(r.session));
  (state.mockSessions || []).forEach(s => s && set.add(s));
  return [...set].sort().reverse();
}
const curSession = () => {
  const ss = sessions();
  if (!K.session || !ss.includes(K.session)) K.session = ss[0] || '';
  return K.session;
};
const regsIn = () => (crm().registrations || []).filter(r => r.session === curSession());

function kmSubs() {
  const by = new Map();
  (crm().submissions || []).filter(s => String(s.test_code || '').startsWith('KM')).forEach(s => {
    const key = s.mock_student_id || ('n:' + s.student_name);
    const prev = by.get(key);
    if (!prev || new Date(s.created_at) > new Date(prev.created_at)) by.set(key, s);
  });
  return by;
}
const blanksOf = s => {
  const a = s?.answers;
  if (typeof a === 'string') return [...a].filter(c => c === '-' || c === ' ').length;
  if (Array.isArray(a)) return a.filter(c => !c || c === '-').length;
  return (s?.details?.wrong || []).filter(w => w.given === '-').length;
};

// Natijalar: sessiya bo'yicha, boyitilgan va tartiblangan
function results() {
  const ses = curSession();
  const regs = new Map((crm().registrations || []).map(r => [Number(r.id), r]));
  const subs = kmSubs();
  const R = rules();
  const list = (state.mockStudents || []).filter(m => (m.session || ses) === ses).map(m => {
    const reg = regs.get(Number(m.regId)) || null;
    const q1 = Number(m.q1) || 0, q2 = Number(m.q2) || 0;
    const sub = subs.get(m.id) || null;
    return {
      m, reg, sub, id: m.id,
      name: m.fullName || reg?.full_name || '—',
      grade: reg?.grade || m.grade || '',
      room: m.room || reg?.room || '',
      s1: m.subject1 || reg?.subject1 || '1-fan', l1: m.level || reg?.level || '',
      s2: m.subject2 || reg?.subject2 || '2-fan', l2: m.level2 || reg?.level2 || '',
      q1, q2, total: q1 + q2,
      b1: r1(q1 * R.w1), b2: r1(q2 * R.w2),
      score: Number(m.score) || r1(q1 * R.w1 + q2 * R.w2),
      phone: reg?.phone || m.phone || '',
      code: m.testCode || sub?.test_code || '',
      sent: !!m.resultSentAt
    };
  });
  list.sort((a, b) => b.score - a.score || b.q1 - a.q1 || a.name.localeCompare(b.name));
  let rank = 0, prev = null;
  list.forEach((x, i) => { if (x.score !== prev) { rank = i + 1; prev = x.score; } x.rank = rank; });
  const byGrade = {};
  list.forEach(x => { (byGrade[x.grade] = byGrade[x.grade] || []).push(x); });
  Object.values(byGrade).forEach(arr => { let rk = 0, pv = null; arr.forEach((x, i) => { if (x.score !== pv) { rk = i + 1; pv = x.score; } x.gRank = rk; }); });
  const n = list.length;
  list.forEach(x => { x.pctl = n > 1 ? Math.round(list.filter(y => y.score < x.score).length / (n - 1) * 100) : 100; });
  return list;
}
const comboOf = x => `${x.s1} + ${x.s2}`;
function filtered(list) {
  const q = K.q.trim().toLowerCase();
  let out = list.filter(x =>
    (K.room === 'ALL' || x.room === K.room) &&
    (K.grade === 'ALL' || x.grade === K.grade) &&
    (K.combo === 'ALL' || comboOf(x) === K.combo) &&
    (!q || x.name.toLowerCase().includes(q) || String(x.phone).includes(q)));
  const s = K.sort;
  if (s === 'q1') out = [...out].sort((a, b) => b.q1 - a.q1 || b.score - a.score);
  if (s === 'q2') out = [...out].sort((a, b) => b.q2 - a.q2 || b.score - a.score);
  if (s === 'name') out = [...out].sort((a, b) => a.name.localeCompare(b.name));
  if (s === 'grade') out = [...out].sort((a, b) => gradeNum(a.grade) - gradeNum(b.grade) || b.score - a.score);
  return out;
}
const uniq = arr => [...new Set(arr.filter(Boolean))];
const avg = arr => (arr.length ? r1(arr.reduce((s, v) => s + v, 0) / arr.length) : 0);

// ---------- uslub ----------
function css() {
  if (document.getElementById('km-css')) return;
  const st = document.createElement('style');
  st.id = 'km-css';
  st.textContent = `
  #tab-kidsmock,.km-modal{--km:#F2642A;--km2:#fb923c;--ink:#0f172a;--mut:#64748b;--line:#e2e8f0;--card:#fff;--s1:#4f46e5;--s2:#0d9488}
  .km-card{background:var(--card);border:1px solid var(--line);border-radius:24px;box-shadow:0 10px 30px -22px rgba(15,23,42,.4)}
  .km-hero{border-radius:28px;padding:22px;color:#fff;background:radial-gradient(120% 140% at 0% 0%,#fb923c 0%,#F2642A 45%,#c2410c 100%);position:relative;overflow:hidden}
  .km-hero:after{content:'';position:absolute;right:-60px;top:-60px;width:220px;height:220px;border-radius:50%;background:rgba(255,255,255,.12)}
  .km-kpi{background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.25);border-radius:18px;padding:10px 12px;backdrop-filter:blur(4px)}
  .km-kpi b{display:block;font-size:22px;font-weight:900;line-height:1.1}
  .km-kpi span{font-size:11px;font-weight:700;opacity:.9}
  .km-tabs{display:flex;gap:6px;flex-wrap:wrap}
  .km-tab{padding:8px 14px;border-radius:14px;font-size:12px;font-weight:900;background:#fff;border:1px solid var(--line);color:#334155;cursor:pointer;transition:.15s}
  .km-tab:hover{border-color:var(--km)}
  .km-tab.on{background:var(--ink);color:#fff;border-color:var(--ink)}
  .km-tab i{font-style:normal;background:#ef4444;color:#fff;border-radius:999px;padding:0 6px;margin-left:4px;font-size:10px}
  .km-in{padding:7px 11px;border-radius:12px;border:1px solid #cbd5e1;font-size:12px;font-weight:700;background:#fff}
  .km-btn{padding:8px 14px;border-radius:12px;font-size:12px;font-weight:900;cursor:pointer;border:0}
  .km-btn.p{background:var(--km);color:#fff}.km-btn.d{background:var(--ink);color:#fff}.km-btn.g{background:#059669;color:#fff}.km-btn.l{background:#f1f5f9;color:#0f172a}
  .km-tbl{width:100%;border-collapse:collapse;font-size:12px}
  .km-tbl th{font-size:10.5px;text-transform:uppercase;color:var(--mut);text-align:left;padding:8px 6px;border-bottom:1px solid var(--line);white-space:nowrap;position:sticky;top:0;background:#fff}
  .km-tbl td{padding:8px 6px;border-bottom:1px solid #f1f5f9;vertical-align:middle}
  .km-tbl tr.r:hover td{background:#fff7ed;cursor:pointer}
  .km-sub{display:flex;flex-direction:column;gap:3px;min-width:92px}
  .km-sub b{font-weight:900;font-size:13px}
  .km-sub small{font-size:10px;color:var(--mut);font-weight:700}
  .km-bar{height:6px;border-radius:99px;background:#eef2f7;overflow:hidden}
  .km-bar>u{display:block;height:100%;border-radius:99px}
  .km-score{font-weight:900;font-size:15px}
  .km-rank{width:30px;height:30px;border-radius:10px;display:grid;place-items:center;font-weight:900;background:#f1f5f9}
  .km-pod{display:grid;grid-template-columns:1fr 1.15fr 1fr;gap:10px;align-items:end}
  .km-pod>div{border-radius:20px;padding:14px 10px;text-align:center;color:#0f172a;animation:kmin .5s both}
  .km-pod .p1{background:linear-gradient(180deg,#fde68a,#fbbf24);min-height:170px}
  .km-pod .p2{background:linear-gradient(180deg,#e2e8f0,#cbd5e1);min-height:140px}
  .km-pod .p3{background:linear-gradient(180deg,#fed7aa,#fdba74);min-height:120px}
  .km-pod .nm{font-weight:900;font-size:13px;margin-top:4px}
  .km-pod .sc{font-weight:900;font-size:24px}
  .km-pod .ss{font-size:10.5px;font-weight:800;opacity:.8}
  @keyframes kmin{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
  .km-chip{display:inline-block;padding:2px 8px;border-radius:99px;font-size:10.5px;font-weight:800;background:#f1f5f9;color:#334155}
  .km-hm{display:grid;grid-template-columns:repeat(20,minmax(0,1fr));gap:3px}
  .km-hm div{aspect-ratio:1;border-radius:6px;display:grid;place-items:center;font-size:9px;font-weight:900;color:#0f172a}
  .km-modal{position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:80;display:grid;place-items:center;padding:16px}
  .km-modal>div{background:#fff;border-radius:26px;max-width:640px;width:100%;max-height:92vh;overflow:auto;animation:kmin .25s both}
  .km-legend{display:flex;gap:12px;font-size:11px;font-weight:800;color:#475569;flex-wrap:wrap}
  .km-legend span:before{content:'';display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px;background:var(--c)}
  `;
  document.head.appendChild(st);
}

// ---------- ko'rinishlar ----------
const subCell = (q, max, b, color, label) => `<div class="km-sub"><b>${q}<small> / ${max}</small></b><div class="km-bar"><u style="width:${pct(q, max)}%;background:${color}"></u></div><small>${b} ball${label ? ' · ' + esc(label) : ''}</small></div>`;

function heroHtml(list) {
  const regs = regsIn();
  const came = regs.filter(r => r.status === 'Keldi').length;
  const R = rules();
  const ss = sessions();
  return `<div class="km-hero">
    <div style="position:relative;z-index:1" class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div style="font-size:12px;font-weight:800;opacity:.9">🧒 KIDS MOCK</div>
        <div style="font-size:22px;font-weight:900">Natijalar markazi</div>
        <select onchange="kmSet('session',this.value)" class="km-in" style="margin-top:6px;color:#0f172a">${ss.map(s => `<option ${s === K.session ? 'selected' : ''}>${esc(s)}</option>`).join('') || '<option>—</option>'}</select>
      </div>
      <div class="flex flex-wrap gap-2">
        <button class="km-btn g" onclick="kmExcel()">📥 Excel natijalar</button>
        ${canEdit() ? '<button class="km-btn d" onclick="kmAdd()">➕ Natija qo‘shish</button>' : ''}
        <button class="km-btn l" onclick="kmCerts()">🎓 Sertifikatlar</button>
      </div>
    </div>
    <div style="position:relative;z-index:1;margin-top:14px" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
      <div class="km-kpi"><b>${regs.length}</b><span>Ro‘yxatdan o‘tgan</span></div>
      <div class="km-kpi"><b>${came}</b><span>Keldi · ${pct(came, regs.length)}%</span></div>
      <div class="km-kpi"><b>${list.length}</b><span>Natija bor</span></div>
      <div class="km-kpi"><b>${avg(list.map(x => x.q1))}<small style="font-size:12px"> / ${R.q1}</small></b><span>1-fan o‘rtacha to‘g‘ri</span></div>
      <div class="km-kpi"><b>${avg(list.map(x => x.q2))}<small style="font-size:12px"> / ${R.q2}</small></b><span>2-fan o‘rtacha to‘g‘ri</span></div>
      <div class="km-kpi"><b>${avg(list.map(x => x.score))}<small style="font-size:12px"> / ${maxScore()}</small></b><span>O‘rtacha ball · eng yuqori ${list[0]?.score ?? 0}</span></div>
    </div>
  </div>`;
}

function checkData(list) {
  const have = new Set(list.map(x => Number(x.m.regId)).filter(Boolean));
  const names = new Set(list.map(x => x.name.toLowerCase().trim()));
  const noResult = regsIn().filter(r => r.status === 'Keldi' && !have.has(Number(r.id)) && !names.has(String(r.full_name || '').toLowerCase().trim()));
  const total = rules().q1 + rules().q2;
  const bad = list.filter(x => x.sub && blanksOf(x.sub) > total * 0.3).map(x => ({ x, blanks: blanksOf(x.sub) }));
  return { noResult, bad };
}

function tabsHtml(list) {
  const c = checkData(list);
  const n = c.noResult.length + c.bad.length;
  const T = [['rank', '🏆 Reyting'], ['stats', '📊 Tahlil'], ['questions', '🧩 Savollar'], ['rooms', '🚪 Xonalar'], ['check', '⚠️ Nazorat' + (n ? `<i>${n}</i>` : '')], ['classic', '⚙️ Qo‘lda / Google Form']];
  return `<div class="km-tabs">${T.map(([k, l]) => `<button class="km-tab ${K.view === k ? 'on' : ''}" onclick="kmSet('view','${k}')">${l}</button>`).join('')}</div>`;
}

function podium(list) {
  if (list.length < 3) return '';
  const R = rules();
  const card = (x, cls, medal) => `<div class="${cls}" onclick="kmOpen(${x.id})" style="cursor:pointer"><div style="font-size:30px">${medal}</div><div class="nm">${esc(x.name)}</div><div class="ss">${esc(x.grade)} · ${esc(x.room)}</div><div class="sc">${x.score}</div><div class="ss">${esc(x.s1)}: ${x.q1}/${R.q1} · ${esc(x.s2)}: ${x.q2}/${R.q2}</div></div>`;
  return `<div class="km-pod">${card(list[1], 'p2', '🥈')}${card(list[0], 'p1', '🥇')}${card(list[2], 'p3', '🥉')}</div>`;
}

function rankHtml(all) {
  const list = filtered(all);
  const R = rules();
  const rooms = uniq(all.map(x => x.room)).sort();
  const grades = uniq(all.map(x => x.grade)).sort((a, b) => gradeNum(a) - gradeNum(b));
  const combos = uniq(all.map(comboOf));
  const opt = (k, arr, lbl) => `<select class="km-in" onchange="kmSet('${k}',this.value)"><option value="ALL">${lbl}</option>${arr.map(v => `<option ${K[k] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  return `<div class="km-card p-5 space-y-4">
    ${K.room === 'ALL' && K.grade === 'ALL' && K.combo === 'ALL' && !K.q ? podium(all) : ''}
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-black text-base text-slate-900">🏆 Reyting <span class="km-chip">${list.length} ta</span></h3>
      <div class="flex flex-wrap gap-2">
        ${opt('grade', grades, 'Barcha sinflar')}${opt('room', rooms, 'Barcha xonalar')}${combos.length > 1 ? opt('combo', combos, 'Barcha fanlar') : ''}
        <select class="km-in" onchange="kmSet('sort',this.value)">${[['score', 'Ball bo‘yicha'], ['q1', '1-fan to‘g‘ri'], ['q2', '2-fan to‘g‘ri'], ['grade', 'Sinf bo‘yicha'], ['name', 'Ism bo‘yicha']].map(([v, l]) => `<option value="${v}" ${K.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <input class="km-in" placeholder="🔍 Ism / telefon" value="${esc(K.q)}" oninput="kmSearch(this.value)" />
      </div>
    </div>
    <div class="km-legend"><span style="--c:var(--s1)">1-fan to‘g‘ri javoblar</span><span style="--c:var(--s2)">2-fan to‘g‘ri javoblar</span><span style="--c:#cbd5e1">Ball = 1-fan × ${R.w1} + 2-fan × ${R.w2} (maks. ${maxScore()})</span></div>
    <div style="overflow:auto;max-height:68vh">
      <table class="km-tbl"><thead><tr><th>O‘rin</th><th>F.I.Sh.</th><th>Sinf / xona</th><th>1-fan</th><th>2-fan</th><th>Jami to‘g‘ri</th><th>Ball</th><th>Sinfda</th></tr></thead>
      <tbody>${list.map(x => `<tr class="r" onclick="kmOpen(${x.id})">
        <td><div class="km-rank" style="${x.rank <= 3 ? 'background:#fef3c7' : ''}">${x.rank <= 3 ? ['🥇', '🥈', '🥉'][x.rank - 1] : x.rank}</div></td>
        <td><div class="font-extrabold text-slate-900">${esc(x.name)}</div><div style="font-size:10.5px;color:#64748b">${esc(x.code)}${x.m.edits?.length ? ' · ✏️ tahrirlangan' : ''}</div></td>
        <td><span class="km-chip">${esc(x.grade || '—')}</span> <span class="km-chip" style="background:#eef2ff;color:#3730a3">${esc(x.room || '—')}</span></td>
        <td>${subCell(x.q1, R.q1, x.b1, 'var(--s1)', x.s1)}</td>
        <td>${subCell(x.q2, R.q2, x.b2, 'var(--s2)', x.s2)}</td>
        <td><b style="font-size:14px">${x.total}</b><span style="color:#64748b;font-weight:700"> / ${R.q1 + R.q2}</span><div style="font-size:10.5px;color:#64748b;font-weight:700">${pct(x.total, R.q1 + R.q2)}%</div></td>
        <td><span class="km-score">${x.score}</span><div style="font-size:10.5px;color:#64748b;font-weight:700">${pct(x.score, maxScore())}%</div></td>
        <td><span class="km-chip">${x.gRank}-o‘rin</span></td></tr>`).join('') || '<tr><td colspan="8" style="text-align:center;padding:30px;color:#94a3b8;font-weight:800">Bu sessiyada natija yo‘q</td></tr>'}</tbody></table>
    </div></div>`;
}

function hbars(rows, max, color) {
  return rows.map(([lbl, v, sub]) => `<div style="display:grid;grid-template-columns:110px 1fr 120px;gap:8px;align-items:center;font-size:12px;font-weight:800;margin:6px 0" title="${esc(lbl)}: ${v}">
    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(lbl)}</span>
    <div class="km-bar" style="height:12px"><u style="width:${max ? Math.min(100, v / max * 100) : 0}%;background:${color};border-radius:4px"></u></div>
    <span style="text-align:right">${v}${sub ? `<small style="color:#64748b"> ${sub}</small>` : ''}</span></div>`).join('');
}

function statsHtml(list) {
  const R = rules(), mx = maxScore();
  const bins = Array.from({ length: 10 }, (_, i) => ({ from: i * mx / 10, to: (i + 1) * mx / 10, n: 0 }));
  list.forEach(x => { bins[Math.min(9, Math.floor(x.score / mx * 10))].n++; });
  const top = Math.max(1, ...bins.map(b => b.n));
  const grades = uniq(list.map(x => x.grade)).sort((a, b) => gradeNum(a) - gradeNum(b));
  const subjAgg = {};
  list.forEach(x => {
    [[x.s1, x.q1, R.q1], [x.s2, x.q2, R.q2]].forEach(([s, q, m]) => { (subjAgg[s] = subjAgg[s] || { q: [], m }).q.push(q); });
  });
  const regs = regsIn();
  const funnel = [['Ro‘yxatdan o‘tdi', regs.length], ['Tasdiqladi', regs.filter(r => r.confirm === 'Boraman').length], ['Keldi', regs.filter(r => r.status === 'Keldi').length], ['Natija bor', list.length]];
  return `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
    <div class="km-card p-5"><h3 class="font-black text-slate-900 mb-1">📊 Ball taqsimoti</h3><div style="font-size:11px;color:#64748b;font-weight:700">Har ustun — ${r1(mx / 10)} ballik oraliqdagi o‘quvchilar soni</div>
      <div style="display:flex;align-items:flex-end;gap:6px;height:180px;margin-top:12px">${bins.map(b => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px" title="${r1(b.from)}–${r1(b.to)}: ${b.n} ta">
        <span style="font-size:11px;font-weight:900">${b.n || ''}</span><div style="width:100%;height:${b.n / top * 140}px;min-height:2px;background:var(--km);border-radius:4px 4px 0 0"></div>
        <span style="font-size:9.5px;color:#64748b;font-weight:800">${Math.round(b.from)}</span></div>`).join('')}</div></div>
    <div class="km-card p-5"><h3 class="font-black text-slate-900 mb-2">📚 Fanlar bo‘yicha o‘rtacha to‘g‘ri javob</h3>
      ${hbars(Object.entries(subjAgg).map(([s, a]) => [s, avg(a.q), `/ ${a.m} · ${pct(avg(a.q), a.m)}%`]), Math.max(R.q1, R.q2), 'var(--s1)')}
      <h3 class="font-black text-slate-900 mt-4 mb-2">🎒 Sinflar bo‘yicha o‘rtacha ball</h3>
      ${hbars(grades.map(g => { const a = list.filter(x => x.grade === g); return [g || '—', avg(a.map(x => x.score)), `· ${a.length} ta`]; }), mx, 'var(--km)')}</div>
    <div class="km-card p-5"><h3 class="font-black text-slate-900 mb-2">🔻 Davomat voronkasi</h3>${hbars(funnel.map(([l, v]) => [l, v, funnel[0][1] ? `· ${pct(v, funnel[0][1])}%` : '']), Math.max(1, funnel[0][1]), '#0f172a')}</div>
    <div class="km-card p-5"><h3 class="font-black text-slate-900 mb-2">🎯 Sinflar bo‘yicha fanlar (o‘rtacha to‘g‘ri)</h3>
      <div class="km-legend mb-2"><span style="--c:var(--s1)">1-fan</span><span style="--c:var(--s2)">2-fan</span></div>
      ${grades.map(g => { const a = list.filter(x => x.grade === g); const v1 = avg(a.map(x => x.q1)), v2 = avg(a.map(x => x.q2)); return `<div style="font-size:12px;font-weight:800;margin:8px 0">${esc(g || '—')} <span style="color:#64748b">(${a.length})</span>
        <div style="display:grid;grid-template-columns:1fr 50px;gap:6px;align-items:center;margin-top:3px"><div class="km-bar" style="height:9px"><u style="width:${pct(v1, R.q1)}%;background:var(--s1)"></u></div><span>${v1}/${R.q1}</span></div>
        <div style="display:grid;grid-template-columns:1fr 50px;gap:6px;align-items:center;margin-top:3px"><div class="km-bar" style="height:9px"><u style="width:${pct(v2, R.q2)}%;background:var(--s2)"></u></div><span>${v2}/${R.q2}</span></div></div>`; }).join('')}</div>
  </div>`;
}

function questionsHtml(list) {
  const R = rules();
  const groups = {};
  list.filter(x => x.sub && x.code).forEach(x => { (groups[x.code] = groups[x.code] || []).push(x); });
  const codes = Object.keys(groups).sort();
  if (!codes.length) return '<div class="km-card p-8 text-center text-slate-400 font-black">Skaner qilingan varaqlar yo‘q — savollar tahlili skanerdan keyin chiqadi.</div>';
  return codes.map(code => {
    const arr = groups[code];
    const total = R.q1 + R.q2;
    const wrong = Array(total + 1).fill(0), given = Array.from({ length: total + 1 }, () => ({}));
    arr.forEach(x => (x.sub.details?.wrong || []).forEach(w => { if (w.q <= total) { wrong[w.q]++; given[w.q][w.given] = (given[w.q][w.given] || 0) + 1; } }));
    const cells = [];
    for (let q = 1; q <= total; q++) {
      const ok = pct(arr.length - wrong[q], arr.length);
      const col = ok >= 75 ? '#bbf7d0' : ok >= 50 ? '#fef08a' : ok >= 25 ? '#fed7aa' : '#fecaca';
      const common = Object.entries(given[q]).sort((a, b) => b[1] - a[1])[0];
      cells.push(`<div style="background:${col}" title="${q}-savol: ${ok}% to‘g‘ri${common ? ` · ko‘p belgilangan xato: ${common[0] === '-' ? 'bo‘sh' : common[0]} (${common[1]})` : ''}">${q}</div>`);
    }
    const hard = Array.from({ length: total }, (_, i) => i + 1).sort((a, b) => wrong[b] - wrong[a]).slice(0, 6);
    const x0 = arr[0];
    return `<div class="km-card p-5 space-y-3">
      <div class="flex flex-wrap justify-between gap-2"><div><b class="text-slate-900">${esc(code)}</b> <span class="km-chip">${arr.length} varaq</span></div>
      <div style="font-size:11.5px;font-weight:800;color:#475569">1–${R.q1}: ${esc(x0.s1)} ${esc(x0.l1)} · ${R.q1 + 1}–${total}: ${esc(x0.s2)} ${esc(x0.l2)}</div></div>
      <div class="km-hm">${cells.join('')}</div>
      <div class="km-legend"><span style="--c:#bbf7d0">75%+ to‘g‘ri</span><span style="--c:#fef08a">50–74%</span><span style="--c:#fed7aa">25–49%</span><span style="--c:#fecaca">25% dan kam</span></div>
      <div style="font-size:12px;font-weight:800">🔥 Eng qiyin savollar: ${hard.map(q => `<span class="km-chip" style="background:#fee2e2;color:#991b1b">${q}-savol · ${pct(arr.length - wrong[q], arr.length)}%</span>`).join(' ')}</div>
    </div>`;
  }).join('');
}

function roomsHtml(list) {
  const regs = regsIn();
  const rooms = uniq([...(state.mockRooms || []).map(r => r.name), ...regs.map(r => r.room), ...list.map(x => x.room)]).sort();
  const R = rules();
  return `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">${rooms.map(room => {
    const rg = regs.filter(r => r.room === room), came = rg.filter(r => r.status === 'Keldi').length;
    const rs = list.filter(x => x.room === room);
    const cap = (state.mockRooms || []).find(r => r.name === room)?.capacity;
    return `<div class="km-card p-5 space-y-2" style="cursor:pointer" onclick="kmRoom('${esc(room)}')">
      <div class="flex justify-between items-center"><b class="text-lg text-slate-900">🚪 ${esc(room)}</b>${cap ? `<span class="km-chip">${rg.length}/${cap} joy</span>` : ''}</div>
      <div class="grid grid-cols-3 gap-2 text-center">
        <div><b class="text-xl">${rg.length}</b><div style="font-size:10.5px;color:#64748b;font-weight:800">Ro‘yxat</div></div>
        <div><b class="text-xl" style="color:#059669">${came}</b><div style="font-size:10.5px;color:#64748b;font-weight:800">Keldi</div></div>
        <div><b class="text-xl" style="color:#F2642A">${rs.length}</b><div style="font-size:10.5px;color:#64748b;font-weight:800">Natija</div></div></div>
      <div style="font-size:12px;font-weight:800;color:#334155">O‘rtacha: ${avg(rs.map(x => x.score))} ball · 1-fan ${avg(rs.map(x => x.q1))}/${R.q1} · 2-fan ${avg(rs.map(x => x.q2))}/${R.q2}</div>
      ${rs[0] ? `<div style="font-size:12px;font-weight:800">🥇 ${esc(rs[0].name)} — ${rs[0].score}</div>` : ''}
      ${came > rs.length ? `<div class="km-chip" style="background:#fee2e2;color:#991b1b">⚠️ ${came - rs.length} ta natija kiritilmagan</div>` : ''}
    </div>`;
  }).join('')}</div>`;
}

function checkHtml(list) {
  const c = checkData(list);
  const total = rules().q1 + rules().q2;
  return `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
    <div class="km-card p-5"><h3 class="font-black text-slate-900">🕳️ Keldi, lekin natijasi yo‘q <span class="km-chip">${c.noResult.length}</span></h3>
      <div style="font-size:11.5px;color:#64748b;font-weight:700;margin:4px 0 10px">Varag‘ini skanerlash yoki natijani qo‘lda kiritish kerak.</div>
      ${c.noResult.map(r => `<div class="flex justify-between items-center py-2" style="border-bottom:1px solid #f1f5f9;font-size:12.5px"><div><b>${esc(r.full_name)}</b> <span class="km-chip">${esc(r.grade || '')}</span> <span class="km-chip">${esc(r.room || '')}</span></div>${canEdit() ? `<button class="km-btn l" onclick="kmAdd(${Number(r.id)})">➕ Kiritish</button>` : ''}</div>`).join('') || '<div style="color:#059669;font-weight:900">✅ Hammasining natijasi bor</div>'}</div>
    <div class="km-card p-5"><h3 class="font-black text-slate-900">📷 Yomon o‘qilgan varaqlar <span class="km-chip">${c.bad.length}</span></h3>
      <div style="font-size:11.5px;color:#64748b;font-weight:700;margin:4px 0 10px">Skaner ${total} tadan 30% dan ko‘pini “bo‘sh” deb o‘qigan. Varaqni qayta skanerlang yoki to‘g‘ri sonini qo‘lda tuzating.</div>
      ${c.bad.map(({ x, blanks }) => `<div class="flex justify-between items-center py-2" style="border-bottom:1px solid #f1f5f9;font-size:12.5px"><div><b>${esc(x.name)}</b> <span class="km-chip" style="background:#fee2e2;color:#991b1b">${blanks}/${total} bo‘sh</span><div style="font-size:11px;color:#64748b">${esc(x.s1)}: ${x.q1} · ${esc(x.s2)}: ${x.q2} · ${x.score} ball</div></div><button class="km-btn l" onclick="kmOpen(${x.id})">✏️ Ko‘rish</button></div>`).join('') || '<div style="color:#059669;font-weight:900">✅ Shubhali varaq yo‘q</div>'}</div>
  </div>`;
}

// ---------- asosiy render ----------
window.renderKidsMockTab = function () {
  const box = document.getElementById('tab-kidsmock');
  if (!box) return;
  css();
  const list = results();
  if (K.view === 'classic') {
    legacy && legacy();
    box.insertAdjacentHTML('afterbegin', `${heroHtml(list)}${tabsHtml(list)}`);
    return;
  }
  const body = { rank: rankHtml, stats: statsHtml, questions: questionsHtml, rooms: roomsHtml, check: checkHtml }[K.view] || rankHtml;
  box.innerHTML = `${heroHtml(list)}${tabsHtml(list)}<div class="space-y-4">${body(list)}</div>`;
};

let searchT;
window.kmSet = (k, v) => { K[k] = v; window.renderKidsMockTab(); };
window.kmSearch = v => { K.q = v; clearTimeout(searchT); searchT = setTimeout(() => { window.renderKidsMockTab(); const i = document.querySelector('#tab-kidsmock input[placeholder^="🔍"]'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }, 250); };
window.kmRoom = room => { K.view = 'rank'; K.room = room; window.renderKidsMockTab(); };

// ---------- o'quvchi kartasi ----------
const closeModal = () => document.querySelector('.km-modal')?.remove();
window.kmClose = closeModal;
function modal(html) { closeModal(); const d = document.createElement('div'); d.className = 'km-modal'; d.onclick = e => { if (e.target === d) closeModal(); }; d.innerHTML = `<div>${html}</div>`; document.body.appendChild(d); }

window.kmOpen = id => {
  const x = results().find(y => y.id === id);
  if (!x) return;
  const R = rules(), total = R.q1 + R.q2;
  const wrong = new Map((x.sub?.details?.wrong || []).map(w => [w.q, w]));
  const grid = x.sub ? Array.from({ length: total }, (_, i) => { const q = i + 1, w = wrong.get(q); const blank = w && w.given === '-'; return `<div title="${q}: ${w ? `belgilangan ${blank ? 'bo‘sh' : w.given}, to‘g‘ri ${w.right}` : 'to‘g‘ri'}" style="background:${!w ? '#bbf7d0' : blank ? '#e2e8f0' : '#fecaca'}">${q}</div>`; }).join('') : '';
  modal(`<div style="padding:22px" class="space-y-4">
    <div class="flex justify-between items-start gap-2"><div><div style="font-size:20px;font-weight:900">${esc(x.name)}</div>
      <div style="font-size:12px;color:#64748b;font-weight:800">${esc(x.grade)} · ${esc(x.room)} · ${esc(x.code)}${x.phone ? ' · ' + esc(x.phone) : ''}</div></div>
      <button class="km-btn l" onclick="kmClose()">✕</button></div>
    <div class="grid grid-cols-3 gap-2 text-center">
      <div class="km-card p-3"><div style="font-size:26px;font-weight:900;color:#F2642A">${x.score}</div><div style="font-size:11px;font-weight:800;color:#64748b">ball / ${maxScore()}</div></div>
      <div class="km-card p-3"><div style="font-size:26px;font-weight:900">${x.rank}</div><div style="font-size:11px;font-weight:800;color:#64748b">umumiy o‘rin</div></div>
      <div class="km-card p-3"><div style="font-size:26px;font-weight:900">${x.gRank}</div><div style="font-size:11px;font-weight:800;color:#64748b">${esc(x.grade || 'sinf')}da o‘rin</div></div></div>
    <div class="grid grid-cols-2 gap-3">
      <div class="km-card p-4">${subCell(x.q1, R.q1, x.b1, 'var(--s1)', '')}<div style="font-size:12px;font-weight:900;margin-top:4px">📘 ${esc(x.s1)} ${esc(x.l1)}</div><div style="font-size:11px;color:#64748b;font-weight:700">${R.q1 - x.q1} ta xato/bo‘sh</div></div>
      <div class="km-card p-4">${subCell(x.q2, R.q2, x.b2, 'var(--s2)', '')}<div style="font-size:12px;font-weight:900;margin-top:4px">📗 ${esc(x.s2)} ${esc(x.l2)}</div><div style="font-size:11px;color:#64748b;font-weight:700">${R.q2 - x.q2} ta xato/bo‘sh</div></div></div>
    <div style="font-size:12px;font-weight:800;color:#334155">Jami to‘g‘ri: <b>${x.total} / ${total}</b> · ${x.pctl}% o‘quvchidan yuqori</div>
    ${grid ? `<div><div style="font-size:12px;font-weight:900;margin-bottom:6px">🧾 Varaq (skaner)</div><div class="km-hm">${grid}</div><div class="km-legend mt-2"><span style="--c:#bbf7d0">to‘g‘ri</span><span style="--c:#fecaca">xato</span><span style="--c:#e2e8f0">bo‘sh</span></div></div>` : ''}
    ${canEdit() ? `<div class="km-card p-4 space-y-2"><div style="font-size:12px;font-weight:900">✏️ To‘g‘ri javoblar sonini tuzatish</div>
      <div class="grid grid-cols-2 gap-2"><label style="font-size:11px;font-weight:800">${esc(x.s1)}<input id="km-e1" type="number" min="0" max="${R.q1}" value="${x.q1}" class="km-in w-full"></label>
      <label style="font-size:11px;font-weight:800">${esc(x.s2)}<input id="km-e2" type="number" min="0" max="${R.q2}" value="${x.q2}" class="km-in w-full"></label></div>
      <button class="km-btn p" onclick="kmSaveEdit(${x.id})">💾 Saqlash</button></div>` : ''}
    ${(x.m.edits || []).length ? `<div style="font-size:11.5px;color:#475569;font-weight:700">${x.m.edits.map(e => `✏️ ${esc(e.subject || '')}: ${e.from} → ${e.to} · ${esc(e.by || '')} · ${new Date(e.at).toLocaleString('uz-RU')}`).join('<br>')}</div>` : ''}
    <div class="flex flex-wrap gap-2"><button class="km-btn d" onclick="kmCerts([${x.id}])">🎓 Sertifikat</button>${isAdmin() ? `<button class="km-btn l" style="color:#b91c1c" onclick="kmDel(${x.id})">🗑️ O‘chirish</button>` : ''}</div>
  </div>`);
};

const who = () => crm().profile?.full_name || crm().user?.email?.split('@')[0] || 'CRM';
window.kmSaveEdit = id => {
  const m = (state.mockStudents || []).find(y => y.id === id);
  if (!m) return;
  const R = rules();
  const n1 = Math.max(0, Math.min(R.q1, Number(document.getElementById('km-e1').value) || 0));
  const n2 = Math.max(0, Math.min(R.q2, Number(document.getElementById('km-e2').value) || 0));
  const at = new Date().toISOString();
  m.edits = m.edits || [];
  if (n1 !== Number(m.q1)) m.edits.push({ at, by: who(), subject: m.subject1 || '1-fan', from: Number(m.q1) || 0, to: n1 });
  if (n2 !== Number(m.q2)) m.edits.push({ at, by: who(), subject: m.subject2 || '2-fan', from: Number(m.q2) || 0, to: n2 });
  m.q1 = n1; m.q2 = n2; m.score = calcScore(n1, n2, R); m.editedAt = at; m.editedBy = who();
  saveState();
  closeModal();
  window.renderKidsMockTab();
  showToast(`${m.fullName}: ${n1} + ${n2} → ${m.score} ball`, '✏️');
};
window.kmDel = id => {
  const m = (state.mockStudents || []).find(y => y.id === id);
  if (!m || !confirm(`${m.fullName} natijasini o‘chirasizmi?`)) return;
  state.mockStudents = state.mockStudents.filter(y => y.id !== id);
  saveState(); closeModal(); window.renderKidsMockTab();
};

// ---------- natija qo'shish ----------
window.kmAdd = regId => {
  const R = rules();
  const have = new Set(results().map(x => Number(x.m.regId)));
  const regs = regsIn().filter(r => r.status === 'Keldi' && !have.has(Number(r.id)));
  const rooms = uniq([...(state.mockRooms || []).map(r => r.name), ...regsIn().map(r => r.room)]).filter(r => r !== 'Navbatda');
  modal(`<div style="padding:22px" class="space-y-3">
    <div class="flex justify-between"><b style="font-size:18px">➕ Natija qo‘shish</b><button class="km-btn l" onclick="kmClose()">✕</button></div>
    <label style="font-size:11px;font-weight:800">Ro‘yxatdan tanlash (keldi, natijasi yo‘q)<select id="km-a-reg" class="km-in w-full" onchange="kmFillReg(this.value)"><option value="">— qo‘lda kiritish —</option>${regs.map(r => `<option value="${r.id}" ${Number(regId) === Number(r.id) ? 'selected' : ''}>${esc(r.full_name)} · ${esc(r.grade || '')} · ${esc(r.room || '')}</option>`).join('')}</select></label>
    <label style="font-size:11px;font-weight:800">F.I.Sh.<input id="km-a-name" class="km-in w-full"></label>
    <div class="grid grid-cols-2 gap-2"><label style="font-size:11px;font-weight:800">Sinf<input id="km-a-grade" class="km-in w-full" placeholder="4-sinf"></label>
      <label style="font-size:11px;font-weight:800">Xona<select id="km-a-room" class="km-in w-full">${rooms.map(r => `<option>${esc(r)}</option>`).join('')}</select></label></div>
    <div class="grid grid-cols-2 gap-2"><label style="font-size:11px;font-weight:800">1-fan<input id="km-a-s1" class="km-in w-full" value="Matematika"></label><label style="font-size:11px;font-weight:800">2-fan<input id="km-a-s2" class="km-in w-full" value="Ingliz tili"></label></div>
    <div class="grid grid-cols-2 gap-2"><label style="font-size:11px;font-weight:800">1-fan to‘g‘ri (/${R.q1})<input id="km-a-q1" type="number" min="0" max="${R.q1}" class="km-in w-full" oninput="kmPrev()"></label><label style="font-size:11px;font-weight:800">2-fan to‘g‘ri (/${R.q2})<input id="km-a-q2" type="number" min="0" max="${R.q2}" class="km-in w-full" oninput="kmPrev()"></label></div>
    <div id="km-a-prev" style="font-size:13px;font-weight:900;color:#F2642A">Ball: 0 / ${maxScore()}</div>
    <button class="km-btn p w-full" onclick="kmAddSave()">💾 Saqlash</button></div>`);
  if (regId) window.kmFillReg(regId);
};
window.kmFillReg = id => {
  const r = regsIn().find(y => Number(y.id) === Number(id));
  if (!r) return;
  const set = (k, v) => { const e = document.getElementById(k); if (e && v) e.value = v; };
  set('km-a-name', r.full_name); set('km-a-grade', r.grade); set('km-a-room', r.room); set('km-a-s1', r.subject1); set('km-a-s2', r.subject2);
};
window.kmPrev = () => {
  const q1 = Number(document.getElementById('km-a-q1').value) || 0, q2 = Number(document.getElementById('km-a-q2').value) || 0;
  document.getElementById('km-a-prev').textContent = `Ball: ${calcScore(q1, q2, rules())} / ${maxScore()}`;
};
window.kmAddSave = () => {
  const R = rules();
  const v = k => (document.getElementById(k)?.value || '').trim();
  const name = v('km-a-name');
  if (!name) return showToast('F.I.Sh. kiriting', '⚠️');
  const regId = Number(v('km-a-reg')) || null;
  const reg = regId ? regsIn().find(r => Number(r.id) === regId) : null;
  const q1 = Math.max(0, Math.min(R.q1, Number(v('km-a-q1')) || 0)), q2 = Math.max(0, Math.min(R.q2, Number(v('km-a-q2')) || 0));
  let id = regId ? 700000000 + regId : crmNextId();
  if ((state.mockStudents || []).some(m => m.id === id)) id = crmNextId();
  state.mockStudents = state.mockStudents || [];
  state.mockStudents.push({
    id, regId, fullName: name, grade: v('km-a-grade'), room: v('km-a-room'), session: curSession(),
    subject1: v('km-a-s1'), subject2: v('km-a-s2'), level: reg?.level || '', level2: reg?.level2 || '',
    phone: reg?.phone || '', q1, q2, score: calcScore(q1, q2, R), source: 'crm-manual',
    enteredAt: new Date().toISOString(), enteredBy: who(), resultSentAt: null
  });
  saveState(); closeModal(); window.renderKidsMockTab();
  showToast(`${name}: ${q1} + ${q2} → ${calcScore(q1, q2, R)} ball`, '✅');
};

// ---------- Excel ----------
const safe = s => String(s || '').replace(/[^\p{L}\d]+/gu, '_').replace(/^_|_$/g, '');
function sheetRows(arr) {
  const R = rules();
  return arr.map((x, i) => ({
    '№': i + 1,
    "O'rin": x.rank,
    'F.I.Sh.': x.name,
    'Sinf': x.grade,
    "Sinfdagi o'rin": x.gRank,
    'Xona': x.room,
    '1-fan': x.s1,
    '1-fan daraja': x.l1,
    [`1-fan to'g'ri (${R.q1} dan)`]: x.q1,
    '1-fan ball': x.b1,
    '2-fan': x.s2,
    '2-fan daraja': x.l2,
    [`2-fan to'g'ri (${R.q2} dan)`]: x.q2,
    '2-fan ball': x.b2,
    [`Jami to'g'ri (${R.q1 + R.q2} dan)`]: x.total,
    [`Umumiy ball (${maxScore()} dan)`]: x.score,
    'Foiz': pct(x.score, maxScore()) + '%',
    'Telefon': x.phone,
    'Test kodi': x.code
  }));
}
function addSheet(wb, name, arr) {
  const ws = XLSX.utils.json_to_sheet(sheetRows(arr));
  ws['!cols'] = [4, 6, 28, 9, 8, 9, 13, 9, 11, 9, 13, 9, 11, 9, 12, 12, 7, 15, 18].map(w => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31).replace(/[\\/?*[\]:]/g, '-'));
}
window.kmExcel = () => {
  if (!window.XLSX) return showToast('Excel kutubxonasi yuklanmadi', '⚠️');
  const all = results();
  if (!all.length) return showToast('Bu sessiyada natija yo‘q', '⚠️');
  const list = filtered(all);
  const wb = XLSX.utils.book_new();
  addSheet(wb, 'Natijalar', list);
  if (K.room === 'ALL') uniq(list.map(x => x.room)).sort().forEach(r => addSheet(wb, r, list.filter(x => x.room === r)));
  if (K.grade === 'ALL') uniq(list.map(x => x.grade)).sort((a, b) => gradeNum(a) - gradeNum(b)).forEach(g => addSheet(wb, g, list.filter(x => x.grade === g)));
  const R = rules();
  const summary = uniq(list.map(x => x.grade)).sort((a, b) => gradeNum(a) - gradeNum(b)).map(g => {
    const a = list.filter(x => x.grade === g);
    return { 'Sinf': g, "O'quvchilar": a.length, [`1-fan o'rtacha to'g'ri (${R.q1})`]: avg(a.map(x => x.q1)), [`2-fan o'rtacha to'g'ri (${R.q2})`]: avg(a.map(x => x.q2)), "O'rtacha ball": avg(a.map(x => x.score)), 'Eng yuqori': Math.max(...a.map(x => x.score)), "G'olib": a[0]?.name || '' };
  });
  summary.push({ 'Sinf': 'JAMI', "O'quvchilar": list.length, [`1-fan o'rtacha to'g'ri (${R.q1})`]: avg(list.map(x => x.q1)), [`2-fan o'rtacha to'g'ri (${R.q2})`]: avg(list.map(x => x.q2)), "O'rtacha ball": avg(list.map(x => x.score)), 'Eng yuqori': list[0]?.score || 0, "G'olib": list[0]?.name || '' });
  const ws = XLSX.utils.json_to_sheet(summary);
  ws['!cols'] = [10, 11, 22, 22, 13, 11, 28].map(w => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, ws, 'Xulosa');
  const tag = [K.room !== 'ALL' && K.room, K.grade !== 'ALL' && K.grade].filter(Boolean).join('_');
  XLSX.writeFile(wb, `KidsMock_natijalar_${safe(curSession())}${tag ? '_' + safe(tag) : ''}.xlsx`);
  showToast(`Excel: ${list.length} ta natija`, '📥');
};

// ---------- sertifikat ----------
window.kmCerts = ids => {
  const all = results();
  const list = Array.isArray(ids) ? all.filter(x => ids.includes(x.id)) : filtered(all).slice(0, 10);
  if (!list.length) return showToast('Natija yo‘q', '⚠️');
  const R = rules(), ses = curSession();
  const w = window.open('', '_blank');
  if (!w) return showToast('Brauzer yangi oynani blokladi', '⚠️');
  const medal = r => (r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : '🏅');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Kids Mock sertifikat</title><style>
    @page{size:A4 landscape;margin:0}body{margin:0;font-family:Georgia,'Times New Roman',serif;background:#f1f5f9}
    .c{width:297mm;height:210mm;box-sizing:border-box;padding:16mm;page-break-after:always;background:#fff;position:relative}
    .f{border:3px solid #F2642A;outline:1px solid #F2642A;outline-offset:-8px;height:100%;box-sizing:border-box;padding:14mm;text-align:center;display:flex;flex-direction:column;justify-content:center;gap:5mm}
    h1{margin:0;font-size:40px;letter-spacing:4px;color:#c2410c}h2{margin:0;font-size:34px;color:#0f172a}
    .s{font-size:16px;color:#475569}.row{display:flex;justify-content:center;gap:12mm;font-size:17px;color:#0f172a;margin-top:2mm}
    .row b{display:block;font-size:28px;color:#F2642A}.foot{display:flex;justify-content:space-between;font-size:13px;color:#475569;margin-top:8mm;padding:0 20mm}
    @media print{body{background:#fff}}</style></head><body>
    ${list.map(x => `<div class="c"><div class="f">
      <div style="font-size:15px;letter-spacing:3px;color:#64748b">REGISTAN O‘QUV MARKAZI · KIDS MOCK</div>
      <h1>SERTIFIKAT</h1><div class="s">Ushbu sertifikat</div><h2>${esc(x.name)}</h2>
      <div class="s">${esc(x.grade)} o‘quvchisiga ${esc(ses)} imtihonida qatnashgani uchun beriladi</div>
      <div class="row"><div>${esc(x.s1)}<b>${x.q1}/${R.q1}</b></div><div>${esc(x.s2)}<b>${x.q2}/${R.q2}</b></div><div>Umumiy ball<b>${x.score}/${maxScore()}</b></div><div>${esc(x.grade)}da o‘rin<b>${medal(x.gRank)} ${x.gRank}</b></div></div>
      <div class="foot"><span>Sana: ${new Date().toLocaleDateString('uz-RU')}</span><span>Direktor: ____________</span></div>
    </div></div>`).join('')}
    <script>setTimeout(()=>print(),400)<\/script></body></html>`);
  w.document.close();
};

if (typeof currentTab !== 'undefined' && currentTab === 'kidsmock') window.renderKidsMockTab();
