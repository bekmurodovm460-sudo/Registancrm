// =========================================================
// 💰 Edutizim aktiv o'quvchilardan to'lov olish (faqat admin)
//   Ro'yxat: crm_edu_students (_state = active), summa = qarz (|balans|)
//   Yozish: edutizim-sync → kassaPay (Edutizim kassasi + o'quvchi balansi)
// =========================================================
const crm = () => window.crm || {};
const sb = () => crm().sb;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const som = n => Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ');
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } }
};
const toast = (m, i = '💰') => (window.showToast ? showToast(m, i) : alert(m));
const call = async (body) => {
  if (window.crmInvoke) { const { data, error } = await crmInvoke('edutizim-sync', body); return data || { ok: false, error: error?.message || 'Xatolik' }; }
  const { data, error } = await sb().functions.invoke('edutizim-sync', { body });
  return data || { ok: false, error: error?.message || 'Xatolik' };
};
const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'];
const MAIN = { phone: '', name: 'Asosiy akkaunt' };

const P = window.__eduPay = window.__eduPay || { view: LS.get('payView', 'list'), rows: null, q: '', br: LS.get('epBr', ''), debtOnly: false, meta: {}, accs: null, paid: {}, cur: null, busy: false };

// Moliya bo'limida ko'rsatilmaydigan filiallar (Imperial olib tashlangan)
const HIDDEN_BR = ['62e3d02744add00a582f1c27'];
async function loadRows() {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb().from('crm_edu_students')
      .select('id,full_name,phone,groups,balance:data->balance,branch:data->_branch,lastPaid:data->>lastPaidAt,state:data->>_state,newDate:data->>newDate,createdAt:data->>createdAt')
      .in('data->>_state', ['active', 'new']).order('full_name').range(from, from + 999);
    if (error) { console.warn('edupay', error.message); break; }
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  P.rows = out.map(r => ({ ...r, balance: Number(r.balance) || 0, isNew: r.state === 'new', brId: String(r.branch?.id || ''), brName: String(r.branch?.name || '').replace(/^Qarshi\s*/i, '').replace(/\s*filiali$/i, '') }))
    .filter(r => !HIDDEN_BR.includes(r.brId));
  const left = [...new Set(P.rows.map(r => r.brId).filter(Boolean))];
  if (HIDDEN_BR.includes(P.br) || (left.length === 1 && P.br !== left[0])) P.br = left.length === 1 ? left[0] : '';
}
// 📞 "Ishlangan" qarzdorlar: so'nggi 7 kunda va'da / qo'ng'iroq natijasi / Edutizim'da izoh (xodimlar qo'ng'iroq natijasini izohga yozadi)
const WORK_DAYS = 7;
async function loadComments(force = false) {
  if (!P.rows || (P.cmt && !force) || P.cmtLoading) return;
  P.cmtLoading = true; P.cmt = P.cmt || {};
  const byBr = new Map();
  P.rows.filter(r => r.balance < 0 || r.isNew).forEach(r => byBr.set(r.brId, [...(byBr.get(r.brId) || []), r.id]));
  try {
    for (const [br, ids] of byBr) for (let i = 0; i < ids.length; i += 150) {
      const res = await call({ action: 'commentsFor', studentIds: ids.slice(i, i + 150), limit: 3, ...(br ? { branchId: br } : {}) });
      Object.assign(P.cmt, res?.comments || {});
      draw();
    }
  } catch (e) { console.warn('comments', e); }
  P.cmtLoading = false; P.cmtAt = Date.now(); draw();
}
function newAgo(r) {
  const t = r.newDate || r.createdAt; if (!t) return '';
  const d = Math.floor((Date.now() - new Date(t).getTime()) / 864e5);
  return d <= 0 ? 'bugun qo‘shilgan' : `${d} kun oldin qo‘shilgan`;
}
function workOf(r) {
  if (!(r.balance < 0) && !r.isNew) return null;
  const since = Date.now() - WORK_DAYS * 864e5, fmt = t => new Date(t).toLocaleDateString('ru-RU').slice(0, 5);
  const p = (window.__eduProm?.list || []).find(x => x.student_id === r.id && x.status === 'pending');
  if (p) return { ic: '🤝', t: `Va’da: ${String(p.due_date || '').slice(5).split('-').reverse().join('.')}${p.amount ? ' · ' + som(p.amount) : ''}`, by: p.by_name };
  const c = (window.crmEduDebt?.calls() || []).find(x => x.student_id === r.id && new Date(x.created_at).getTime() > since);
  if (c) { const L = { noanswer: '☎️ Ko‘tarmadi', promise: '🤝 Va’da berdi', refused: '❌ Rad etdi', wrong: '📵 Raqam xato', paid: '💰 To‘lagan' }; return { ic: '📞', t: `${L[c.result] || c.result} (${fmt(c.created_at)})${c.note ? ' · ' + c.note : ''}`, by: c.by_name }; }
  const cm = (P.cmt?.[r.id] || []).find(x => x.at && new Date(x.at).getTime() > since && String(x.text || '').trim());
  if (cm) return { ic: '💬', t: `${String(cm.text).slice(0, 90)} (${fmt(cm.at)})`, by: cm.by };
  return null;
}
async function loadAccs() {
  if (P.accs) return P.accs;
  const r = await call({ action: 'eduAccounts' }).catch(() => ({}));
  P.accs = (r.accounts || []).filter(a => a.ok);
  return P.accs;
}
const accsFor = br => (P.accs || []).filter(a => !(a.branches || []).length || a.branches.some(b => String(b.id) === String(br)));
// Asosiy akkaunt faqat Globus'ni ko'radi — boshqa filialda faqat xodim akkaunti
const mainSees = br => !P.mainBranches || P.mainBranches.includes(String(br));
// 💰 Moliyachi o'z nomidan ishlaydi: tanlov yo'q, server unga biriktirilgan Edutizim akkauntini ishlatadi
const SELF = () => ({ phone: '', name: crm().profile?.full_name || 'Moliyachi', self: true });
const byList = br => crm().role === 'finance' ? [SELF()] : [...(mainSees(br) ? [MAIN] : []), ...accsFor(br)];
const byCur = br => { const ph = LS.get('epBy', ''); const l = byList(br); return l.find(a => a.phone === ph) || l[0] || null; };

async function loadMeta(br) {
  if (P.meta[br]) return P.meta[br];
  const r = await call({ action: 'kassaMeta', branchId: br });
  if (!r.ok) throw new Error(r.error || 'Kassa ma’lumoti olinmadi');
  P.meta[br] = r;
  return r;
}

// ---------- ro'yxat ----------
const stageBadge = r => { const st = window.crmEduDebt?.stageOf(r); return st === 'heavy' ? ' <span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-black">🔴 og‘ir</span>' : st === 'late' ? ' <span class="px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 text-[10px] font-black">🟠 kechikkan</span>' : ''; };
function listHtml() {
  const tabs = `<div class="flex flex-wrap gap-1 p-1 rounded-2xl bg-slate-100 w-fit max-w-full mb-3">${[['pay', '💰 To‘lov olish'], ...(window.crmEduDebt ? [['debt', '🎯 Bugungi ish']] : []), ['prom', '🤝 Va’dalar' + (window.crmEduPromise ? crmEduPromise.badge() : '')], ...(window.crmWrongPhone ? [['wrong', '📵 Xato raqamlar' + crmWrongPhone.badge()]] : []), ...(window.crmAcademy ? [['acad', '🎓 Akademiya' + (crm().role === 'finance' && crmAcademy.badge ? crmAcademy.badge('moliya', crm().profile?.full_name || '') : '')]] : [])].map(([k, l]) => `<button onclick="crmEduPay.tab('${k}')" class="px-4 py-2 rounded-xl text-xs font-black ${(P.tab || 'pay') === k ? 'bg-white shadow text-slate-900' : 'text-slate-500'}">${l}</button>`).join('')}</div>`;
  const game = (window.crmEduDebt?.strictBarHtml ? crmEduDebt.strictBarHtml() : '') + (window.crmFinGame ? crmFinGame.headerHtml() : '') + (window.crmBrCmp ? crmBrCmp.html('fin', () => window.crmEduPay?.redraw()) : '');
  if (P.tab === 'prom' && window.crmEduPromise) return game + tabs + crmEduPromise.viewHtml();
  if (P.tab === 'wrong' && window.crmWrongPhone) return game + tabs + crmWrongPhone.viewHtml();
  if (P.tab === 'acad' && window.crmAcademy) return game + tabs + '<div id="ep-academy" style="scroll-margin-top:112px"><div class="text-sm font-bold text-slate-500">⏳ Akademiya yuklanmoqda…</div></div>';
  if (P.tab === 'debt' && window.crmEduDebt) return game + tabs + (P.rows ? crmEduDebt.viewHtml() : '<div class="text-sm font-bold text-slate-500">⏳ Yuklanmoqda…</div>');
  if (!P.rows) return game + tabs + '<div class="text-sm font-bold text-slate-500">⏳ Aktiv o‘quvchilar yuklanmoqda…</div>';
  const branches = [...new Map(P.rows.map(r => [r.brId, r.brName])).entries()].filter(([id]) => id);
  const q = P.q.toLowerCase();
  const nm = r => (window.crmPlainName ? (crmPlainName(r.full_name) || r.full_name) : r.full_name);
  const brAll = P.rows.filter(r => !P.br || r.brId === P.br);
  // 👥 Teng taqsimlash: har moliyachi o'z o'quvchilarini ko'radi (qidiruvda — hammasi)
  const ED = window.crmEduDebt, split = !!ED?.split?.();
  if (split) ED.assignAll();
  const who = split ? ED.who() : '';
  const scopeAll = who && !q ? brAll.filter(r => ED.whoOf(r.id) === who) : brAll;
  const scope = scopeAll.filter(r => !r.isNew), newList = scopeAll.filter(r => r.isNew);
  const soonList = scope.filter(r => r.balance >= 0 && ED?.soonOf?.(r.id));
  const debtors = scope.filter(r => r.balance < 0);
  const BIG = window.crmEduDebt?.bigMin ? crmEduDebt.bigMin() : 200000;
  const catOf = r => r.balance >= 0 ? 'paid' : workOf(r) ? 'work' : -r.balance < BIG ? 'small' : 'big';
  const cats = { paid: [], work: [], small: [], big: [] }; scope.forEach(r => cats[catOf(r)].push(r));
  const csum = a => -a.reduce((x, r) => x + Math.min(0, r.balance), 0);
  const pctOf = a => scope.length ? Math.round(a.length * 100 / scope.length) : 0;
  const tgt = P.cat === 'target' ? (ED?.deadlineInfo?.(who && !q ? who : '')?.targetIds || new Set()) : null;
  const list = (P.cat === 'new' ? newList : P.cat === 'soon' ? soonList : P.cat === 'target' ? brAll.filter(r => tgt.has(r.id)) : scope).filter(r => (P.cat === 'new' || P.cat === 'soon' || P.cat === 'target' ? true : P.cat ? catOf(r) === P.cat : (!P.debtOnly || r.balance < 0)) && (!P.stage || window.crmEduDebt?.stageOf(r) === P.stage) && (!q || `${r.full_name} ${nm(r)} ${r.phone} ${r.groups}`.toLowerCase().includes(q)))
    .sort((a, b) => P.cat === 'target' ? (ED.dueOf(b) || 0) - (ED.dueOf(a) || 0) : P.cat === 'soon' ? String(ED.soonOf(a.id).zero_day).localeCompare(String(ED.soonOf(b.id).zero_day)) : P.cat === 'new' ? String(b.newDate || b.createdAt || '').localeCompare(String(a.newDate || a.createdAt || '')) : P.cat === 'paid' ? b.balance - a.balance : a.balance - b.balance);
  const chip = (on, label, js) => `<button onclick="${js}" class="px-3 py-1.5 rounded-xl text-xs font-black border ${on ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}">${label}</button>`;
  const rowTr = r => {
        const paid = P.paid[r.id];
        return `<tr class="border-b border-slate-100 ${paid ? 'bg-emerald-50' : ''}">
          <td class="py-1.5 font-black"><button onclick="crmEduPay.card('${esc(r.id)}')" class="text-left hover:text-emerald-700 hover:underline" title="O‘quvchi kartasi">${esc(nm(r))}</button>${window.crmWrongPhone ? crmWrongPhone.chip(r.id) : ''}<div class="text-[10px] text-slate-400 font-bold">${esc(r.brName)}${split ? (() => { const w = ED.whoOf(r.id); if (!w) return ''; const cls = who && w !== who ? 'bg-slate-100 text-slate-400' : 'bg-indigo-50 text-indigo-700'; return crm().role === 'admin' ? ` · <button onclick="crmEduDebt.moveTo('${esc(r.id)}')" title="Boshqa moliyachiga o‘tkazish" class="px-1.5 py-0.5 rounded-md font-black ${cls}">👤 ${esc(w)} ↔</button>` : ` · <span class="px-1.5 py-0.5 rounded-md font-black ${cls}">👤 ${esc(w)}</span>`; })() : ''}${r.isNew ? ` · <span class="px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 font-black">🆕 yangi · ${newAgo(r)}</span>` : ''}${(() => { const z = r.balance >= 0 && ED?.soonOf?.(r.id); return z ? ` · <span class="px-1.5 py-0.5 rounded-md bg-orange-100 text-orange-700 font-black">🔔 ${String(z.zero_day).slice(8, 10)}.${String(z.zero_day).slice(5, 7)} da tugaydi · kerak ${som(z.need)}</span>` : ''; })()}</div>${(() => { const w = workOf(r); return w ? `<div class="mt-0.5 text-[10px] font-bold text-sky-700 max-w-[260px] truncate" title="${esc(w.t)}${w.by ? ' — ' + esc(w.by) : ''}">${w.ic} ${esc(w.t)}${w.by ? ` · <span class="text-slate-400">${esc(w.by)}</span>` : ''}</div>` : ''; })()}</td>
          <td class="max-w-[180px] truncate" title="${esc(r.groups)}">${esc(r.groups || '—')}</td>
          <td class="font-mono whitespace-nowrap">${esc(r.phone || '')}</td>
          <td class="text-right font-black whitespace-nowrap ${r.balance < 0 ? 'text-rose-600' : 'text-emerald-700'}">${som(r.balance)}</td>
          ${window.crmEduDebt?.dueOf ? `<td class="text-right font-black whitespace-nowrap text-emerald-700 pr-4">${(() => { const d = crmEduDebt.dueOf(r); return d == null ? '<span class="text-slate-300">—</span>' : crmEduDebt.hasPlan(r) ? som(d) : `<span class="text-slate-400" title="Dars narxi noma’lum — faqat qarz">${som(d)}*</span>`; })()}</td>` : ''}
          <td class="text-slate-400 whitespace-nowrap">${r.lastPaid ? new Date(r.lastPaid).toLocaleDateString('ru-RU') : '—'}${stageBadge(r)}</td>
          <td class="text-right whitespace-nowrap py-1">${paid ? `<span class="text-emerald-700 font-black">✅ ${som(paid)}</span> ` : ''}${window.crmEduPromise ? crmEduPromise.chip(r.id) + `<button onclick="crmEduPromise.open('${esc(r.id)}')" class="px-2.5 py-1.5 rounded-lg bg-amber-500 text-white font-black mr-1">🤝 Va’da</button>` : ''}${window.crmEduSms ? `<button onclick="crmEduSms.open('${esc(r.id)}')" class="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white font-black mr-1" title="Ota-onaga shaxsiy SMS">📩</button>` : ''}<button onclick="crmEduPay.open('${esc(r.id)}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-black">💰 To‘lov olish</button></td>
        </tr>`;
      };
  P.xl = { list, catOf, nm };
  const thead = `<thead class="sticky top-0 bg-white"><tr class="text-left text-slate-500 border-b"><th class="py-2">O‘quvchi</th><th>Guruh</th><th>Telefon</th><th class="text-right">Balans</th>${window.crmEduDebt?.dueOf ? `<th class="text-right pr-4">To‘lanishi kerak</th>` : ''}<th>Oxirgi to‘lov</th><th></th></tr></thead>`;
  return game + tabs + (window.crmEduDebt?.goalHtml ? crmEduDebt.goalHtml() : '') + `
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <h2 class="text-lg font-black text-slate-900">💰 To‘lov olish · aktiv o‘quvchilar</h2>
      <div class="flex gap-1.5"><button onclick="crmEduPay.excel()" class="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-black">📤 Excel</button><button onclick="crmEduPay.reload()" class="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-black">🔄 Yangilash</button></div>
    </div>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
      <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200"><div class="text-[10px] font-black uppercase text-slate-500">Aktiv</div><div class="text-xl font-black">${scope.length}</div></div>
      <div class="p-3 rounded-2xl bg-rose-50 border border-rose-200"><div class="text-[10px] font-black uppercase text-rose-600">Qarzdor</div><div class="text-xl font-black text-rose-700">${debtors.length}</div></div>
      <div class="p-3 rounded-2xl bg-rose-50 border border-rose-200"><div class="text-[10px] font-black uppercase text-rose-600">Jami qarz</div><div class="text-xl font-black text-rose-700">${som(-debtors.reduce((a, r) => a + r.balance, 0))}</div></div>
      ${window.crmEduDebt?.dueOf ? `<div class="p-3 rounded-2xl bg-emerald-50 border border-emerald-200"><div class="text-[10px] font-black uppercase text-emerald-700">To‘lanishi kerak</div><div class="text-xl font-black text-emerald-800">${som(scope.reduce((a, r) => a + (crmEduDebt.dueOf(r) || 0), 0))}</div></div>` : ''}
    </div>
    ${ED?.whoBarHtml ? ED.whoBarHtml(brAll) : ''}
    <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 mt-3">
      <button onclick="crmEduPay.setCat('new')" class="text-left p-3 rounded-2xl border-2 ${P.cat === 'new' ? 'border-violet-500 bg-violet-50 ring-2 ring-violet-200' : newList.length ? 'border-violet-300 bg-white' : 'border-violet-100 bg-white'}">
        <div class="flex items-center justify-between"><span class="text-xs font-black text-violet-700">🆕 Yangi o‘quvchilar</span>${newList.length ? '<span class="w-2.5 h-2.5 rounded-full bg-violet-500 animate-pulse"></span>' : ''}</div>
        <div class="flex items-end gap-2 mt-1"><span class="text-2xl font-black text-slate-900">${newList.length}</span><span class="pb-1 text-[11px] font-bold text-slate-500">aktiv qilish kerak</span></div>
        <div class="text-[10px] font-bold text-violet-600 mt-2">${newList.filter(r => r.balance > 0).length} tasi to‘lagan · ${newList.filter(r => r.balance <= 0).length} tasi to‘lov kutmoqda</div>
      </button>
      ${ED?.soonOf ? `<button onclick="crmEduPay.setCat('soon')" class="text-left p-3 rounded-2xl border-2 ${P.cat === 'soon' ? 'border-orange-500 bg-orange-50 ring-2 ring-orange-200' : soonList.length ? 'border-orange-300 bg-white' : 'border-orange-100 bg-white'}">
        <div class="flex items-center justify-between"><span class="text-xs font-black text-orange-700">🔔 Tez qarzga tushadi</span>${soonList.length ? '<span class="w-2.5 h-2.5 rounded-full bg-orange-500 animate-pulse"></span>' : ''}</div>
        <div class="flex items-end gap-2 mt-1"><span class="text-2xl font-black text-slate-900">${soonList.length}</span><span class="pb-1 text-[11px] font-bold text-slate-500">5 kunda balansi tugaydi</span></div>
        <div class="text-[10px] font-bold text-orange-600 mt-2">oldindan eslatish kerak · ${som(soonList.reduce((a, r) => a + (ED.soonOf(r.id)?.need || 0), 0))} so‘m</div>
      </button>` : ''}
      ${[['paid', '✅ To‘laganlar', 'qarzi yo‘q', 'emerald'], ['work', '📞 Ishlanganlar', `${WORK_DAYS} kunda va’da / qo‘ng‘iroq / izoh${P.cmtLoading ? ' · ⏳ izohlar' : ''}`, 'sky'], ['small', '🟡 Mayda qarzdorlar', `${som(BIG)} dan kam`, 'amber'], ['big', '🔴 Katta qarzdorlar', `${som(BIG)} va undan ko‘p`, 'rose']].map(([k, t, sub, c]) => `
      <button onclick="crmEduPay.setCat('${k}')" class="text-left p-3 rounded-2xl border-2 ${P.cat === k ? `border-${c}-500 bg-${c}-50 ring-2 ring-${c}-200` : `border-${c}-200 bg-white`}">
        <div class="flex items-center justify-between"><span class="text-xs font-black text-${c}-700">${t}</span><span class="text-[10px] font-black text-slate-400">${pctOf(cats[k])}%</span></div>
        <div class="flex items-end gap-2 mt-1"><span class="text-2xl font-black text-slate-900">${cats[k].length}</span><span class="pb-1 text-[11px] font-bold text-slate-500">${k === 'paid' ? sub : `${sub} · qarz ${som(csum(cats[k]))}`}</span></div>
        <div class="h-1.5 rounded-full bg-slate-100 mt-2 overflow-hidden"><div class="h-full bg-${c}-500" style="width:${pctOf(cats[k])}%"></div></div>
      </button>`).join('')}
    </div>
    ${P.cat ? `<div class="mt-2 text-[11px] font-bold text-slate-500">Filtr: <b>${{ target: '🏁 Muddatli maqsad uchun yopilishi kerak bo‘lganlar (eng katta summadan)', soon: '🔔 Tez qarzga tushadi — 5 kunda balansi tugaydi', new: '🆕 Yangi o‘quvchilar — aktiv qilish kerak', paid: '✅ To‘laganlar', work: '📞 Ishlanganlar', small: '🟡 Mayda qarzdorlar (ishlanmagan)', big: '🔴 Katta qarzdorlar (ishlanmagan)' }[P.cat]}</b> · ${list.length} ta <button onclick="crmEduPay.setCat('')" class="ml-1 px-2 py-0.5 rounded-lg bg-slate-100 font-black">✕ olib tashlash</button></div>` : ''}
    <div class="flex flex-wrap items-center gap-2 mt-3">
      ${branches.length > 1 ? chip(!P.br, 'Hammasi', "crmEduPay.setBr('')") + branches.map(([id, n]) => chip(P.br === id, esc(n), `crmEduPay.setBr('${esc(id)}')`)).join('') : `<span class="px-3 py-1.5 rounded-xl text-xs font-black bg-slate-900 text-white">🏢 ${esc(branches[0]?.[1] || '')}</span>`}
      <label class="flex items-center gap-1.5 text-xs font-bold ml-1"><input type="checkbox" ${P.debtOnly ? 'checked' : ''} onchange="crmEduPay.setDebt(this.checked)"> faqat qarzdorlar</label>
      ${window.crmEduDebt ? `<select onchange="crmEduPay.setStage(this.value)" class="px-2 py-1.5 rounded-xl border border-slate-300 text-xs font-bold bg-white"><option value="">Barcha bosqich</option><option value="heavy" ${P.stage === 'heavy' ? 'selected' : ''}>🔴 Og‘ir</option><option value="late" ${P.stage === 'late' ? 'selected' : ''}>🟠 Kechikkan</option><option value="current" ${P.stage === 'current' ? 'selected' : ''}>🟡 Joriy</option></select>` : ''}
      <div class="flex rounded-xl border border-slate-300 overflow-hidden text-xs font-black">${[['list', '📋 O‘quvchilar'], ['grp', '👥 Guruhlar']].map(([k, l]) => `<button onclick="crmEduPay.setView('${k}')" class="px-3 py-1.5 ${(P.view || 'list') === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'}">${l}</button>`).join('')}</div>
      <input id="ep-q" value="${esc(P.q)}" oninput="crmEduPay.search(this.value)" placeholder="Ism / telefon / guruh" class="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white ml-auto">
    </div>
    ${P.view === 'grp' ? grpHtml(list, rowTr, thead) : `    <div class="overflow-x-auto max-h-[560px] mt-3"><table class="w-full text-xs">
      <thead class="sticky top-0 bg-white"><tr class="text-left text-slate-500 border-b"><th class="py-2">O‘quvchi</th><th>Guruh</th><th>Telefon</th><th class="text-right">Balans</th>${window.crmEduDebt?.dueOf ? `<th class="text-right pr-4">To‘lanishi kerak</th>` : ''}<th>Oxirgi to‘lov</th><th></th></tr></thead>
      <tbody>${list.slice(0, 400).map(rowTr).join('') || '<tr><td colspan="7" class="py-6 text-center text-slate-400 font-bold">Topilmadi</td></tr>'}</tbody>
    </table></div>
`}
    ${list.length > 400 ? `<div class="text-[11px] text-slate-400 mt-1">Birinchi 400 tasi ko‘rsatildi — qidiruvdan foydalaning.</div>` : ''}`;
}
// 👥 Guruhlar bo'yicha: qarzdorlar soni, qarz, to'lanishi kerak; bosilsa o'quvchilar ochiladi
async function loadGrpInfo() {
  if (P.grpInfo || P.grpLoading) return; P.grpLoading = true;
  let data = []; try { ({ data } = await crm().sb.from('crm_edu_groups').select('name,data')); } catch {}
  const m = new Map(); (data || []).forEach(g => { const t = g.data?.teacher; m.set(String(g.name || '').trim(), { teacher: t ? [t.firstName, t.lastName].filter(Boolean).join(' ') : '', course: g.data?.course?.name || '' }); });
  P.grpInfo = m; P.grpLoading = false; if (P.view === 'grp') draw();
}
function grpHtml(list, rowTr, thead) {
  if (!P.grpInfo) loadGrpInfo();
  const ED = window.crmEduDebt, G = new Map();
  list.forEach(r => { const names = String(r.groups || '').split(', ').map(x => x.trim()).filter(Boolean); (names.length ? names : ['— guruhsiz']).forEach(n => { if (!G.has(n)) G.set(n, []); G.get(n).push(r); }); });
  const arr = [...G.entries()].map(([name, rs]) => { const info = P.grpInfo?.get(name) || {}; const deb = rs.filter(r => r.balance < 0);
    return { name, rs, info, n: rs.length, deb: deb.length, debt: -deb.reduce((a, r) => a + r.balance, 0), due: rs.reduce((a, r) => a + (ED?.dueOf?.(r) || 0), 0), paid: rs.filter(r => r.balance >= 0).length, work: rs.filter(r => workOf(r)).length }; });
  const so = P.grpSort || 'debt';
  arr.sort((a, b) => so === 'name' ? a.name.localeCompare(b.name) : so === 'deb' ? b.deb - a.deb : so === 'due' ? b.due - a.due : b.debt - a.debt);
  const T = new Map(); arr.forEach(g => { const t = g.info.teacher || '—'; const x = T.get(t) || { deb: 0, debt: 0, g: 0 }; x.deb += g.deb; x.debt += g.debt; x.g++; T.set(t, x); });
  const mln = v => (Math.round(v / 1e5) / 10).toLocaleString('ru-RU') + ' mln';
  const sb = (k, l) => `<button onclick="crmEduPay.grpSort('${k}')" class="px-2.5 py-1 rounded-lg text-[11px] font-black ${so === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">${l}</button>`;
  return `<div class="mt-3 space-y-2">
    <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-500">👥 ${arr.length} ta guruh · saralash: ${sb('debt', 'Qarz ↓')}${sb('deb', 'Qarzdorlar ↓')}${sb('due', 'To‘lanishi kerak ↓')}${sb('name', 'Nom')}</div>
    ${T.size > 1 ? `<div class="flex flex-wrap gap-1.5">${[...T.entries()].sort((a, b) => b[1].debt - a[1].debt).slice(0, 12).map(([t, x]) => `<span class="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-[11px] font-black">👩‍🏫 ${esc(t)}: ${x.deb} qarzdor · ${mln(x.debt)}</span>`).join('')}</div>` : ''}
    <div class="max-h-[680px] overflow-y-auto space-y-2 pr-1">${arr.map(g => { const open = P.grpOpen === g.name, pct = g.n ? Math.round(g.paid * 100 / g.n) : 0;
      return `<div class="rounded-2xl border-2 ${open ? 'border-slate-900' : g.deb ? 'border-rose-100' : 'border-slate-100'} bg-white">
        <button onclick="crmEduPay.grpToggle(${esc(JSON.stringify(g.name))})" class="w-full text-left p-3 flex flex-wrap items-center gap-3">
          <div class="flex-1 min-w-[200px]"><div class="text-sm font-black">${open ? '▾' : '▸'} ${esc(g.name)}</div><div class="text-[11px] font-bold text-slate-500">${g.info.course ? '📚 ' + esc(g.info.course) + ' · ' : ''}${g.info.teacher ? '👩‍🏫 ' + esc(g.info.teacher) : ''}</div>
            <div class="h-1.5 rounded-full bg-slate-100 mt-1.5 overflow-hidden max-w-[260px]"><div class="h-full rounded-full bg-emerald-500" style="width:${pct}%"></div></div><div class="text-[10px] font-bold text-slate-400 mt-0.5">${pct}% to‘lagan${g.work ? ` · 📞 ${g.work} ta ishlangan` : ''}</div></div>
          <div class="text-center"><div class="text-lg font-black">${g.n}</div><div class="text-[10px] font-bold text-slate-400">o‘quvchi</div></div>
          <div class="text-center"><div class="text-lg font-black text-rose-600">${g.deb}</div><div class="text-[10px] font-bold text-slate-400">qarzdor</div></div>
          <div class="text-right min-w-[110px]"><div class="text-base font-black text-rose-600">${som(g.debt)}</div><div class="text-[10px] font-bold text-slate-400">qarz</div></div>
          ${ED?.dueOf ? `<div class="text-right min-w-[110px]"><div class="text-base font-black text-emerald-700">${som(g.due)}</div><div class="text-[10px] font-bold text-slate-400">to‘lanishi kerak</div></div>` : ''}
        </button>
        ${open ? `<div class="overflow-x-auto border-t border-slate-100 px-2 pb-2"><table class="w-full text-xs">${thead}<tbody>${g.rs.slice().sort((a, b) => a.balance - b.balance).map(rowTr).join('')}</tbody></table></div>` : ''}
      </div>`; }).join('') || '<div class="py-6 text-center text-slate-400 font-bold">Topilmadi</div>'}</div>
  </div>`;
}
// ---------- 🔍 O'quvchi qidiruvi: har bir tabda tepada (qayta chizishda yo'qolmaydi) ----------
const normQ = s => String(s || '').toLowerCase().replace(/[ʻʼ‘’'`ʹ]/g, '').replace(/\s+/g, ' ').trim();
function gsMatches(q) {
  const t = normQ(q), dg = String(q).replace(/\D/g, '');
  if (t.length < 2 && dg.length < 3) return [];
  const words = t.split(' ').filter(Boolean);
  const hit = r => (dg.length >= 3 && String(r.phone || '').replace(/\D/g, '').includes(dg)) || (words.length && words.every(w => normQ(`${r.full_name} ${r.groups || ''}`).includes(w)));
  return (P.rows || []).filter(r => r.state === 'active' && hit(r)).sort((a, b) => (normQ(a.full_name).startsWith(words[0] || '￿') ? 0 : 1) - (normQ(b.full_name).startsWith(words[0] || '￿') ? 0 : 1)).slice(0, 8);
}
function gsMount() {
  const host = document.getElementById('edu-pay'); if (!host || document.getElementById('ep-gs')) return;
  host.insertAdjacentHTML('beforebegin', `<div id="ep-gs" class="relative mb-3">
    <div class="flex items-center gap-2 px-3 py-2.5 rounded-2xl border-2 border-slate-200 bg-slate-50 focus-within:border-emerald-500 focus-within:bg-white transition">
      <span class="text-base">🔍</span><input id="ep-gs-q" type="search" autocomplete="off" placeholder="Aktiv o‘quvchilar orasidan qidirish: ism, telefon (ota-ona ham) yoki guruh" class="flex-1 min-w-0 bg-transparent outline-none text-sm font-bold" oninput="crmEduPay.gs(this.value)" onkeydown="crmEduPay.gsKey(event)" onfocus="crmEduPay.gs(this.value)">
      <kbd class="hidden sm:inline text-[10px] font-black text-slate-400 border border-slate-300 rounded px-1.5">/</kbd>
    </div>
    <div id="ep-gs-res" class="absolute left-0 right-0 top-full mt-1 z-30"></div></div>`);
}
function gsItem(r, i, far) {
  const ED = window.crmEduDebt, EP = window.crmEduPromise, on = i === (P.gsSel || 0);
  const due = !far && ED?.dueOf ? ED.dueOf(r) : null, who = !far && ED?.whoOf ? ED.whoOf(r.id) : '';
  const nm = window.crmPlainName ? (crmPlainName(r.full_name) || r.full_name) : r.full_name, id = esc(r.id);
  const st = far ? ({ active: 'aktiv', new: 'yangi', archived: 'arxiv', left: 'ketgan', frozen: 'muzlatilgan' }[r.state] || r.state || 'aktiv emas') : '';
  return `<div data-gsi="${i}" class="flex items-center gap-2 p-2 rounded-xl ${on ? 'bg-emerald-50 ring-1 ring-emerald-300' : 'hover:bg-slate-50'}">
    <button onclick="crmEduPay.gsGo('card','${id}')" class="flex-1 min-w-0 text-left">
      <div class="text-sm font-black text-slate-900 truncate">${esc(nm)}${st ? ` <span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">${esc(st)}</span>` : ''} ${!far && EP?.chip ? EP.chip(r.id) : ''}</div>
      <div class="text-[11px] font-bold text-slate-500 truncate">${[r.brName ? '🏢 ' + esc(r.brName) : '', r.groups ? '👥 ' + esc(r.groups) : '', r.phone ? '📞 ' + esc(r.phone) : '', who ? '👤 ' + esc(who) : ''].filter(Boolean).join(' · ')}</div>
    </button>
    <div class="text-right shrink-0"><div class="text-xs font-black ${r.balance < 0 ? 'text-rose-600' : 'text-emerald-700'}">${som(r.balance)}</div>${due ? `<div class="text-[10px] font-bold text-slate-500">kerak ${som(due)}</div>` : ''}</div>
    <div class="flex gap-1 shrink-0">
      <button title="O‘quvchi kartasi" onclick="crmEduPay.gsGo('card','${id}')" class="w-8 h-8 rounded-lg bg-slate-100 text-sm">👤</button>
      ${far ? '' : `<button title="To‘lov olish" onclick="crmEduPay.gsGo('pay','${id}')" class="w-8 h-8 rounded-lg bg-emerald-600 text-white text-sm">💰</button>${EP ? `<button title="Va’da" onclick="crmEduPay.gsGo('prom','${id}')" class="w-8 h-8 rounded-lg bg-amber-500 text-white text-sm">🤝</button>` : ''}`}
    </div></div>`;
}
function gsDraw() {
  const box = document.getElementById('ep-gs-res'); if (!box) return;
  const q = P.gsQ || '';
  if (!q.trim() || P.gsHide) { box.innerHTML = ''; return; }
  const loc = gsMatches(q), ids = new Set(loc.map(r => r.id));
  const extra = (P.gsFar?.q === q ? P.gsFar.ids : []).filter(id => !ids.has(id)).map(id => (P.rows || []).find(r => r.id === id && r.state === 'active')).filter(Boolean);
  const all = [...loc, ...extra].slice(0, 12);
  P.gsList = all.map(r => ({ r }));
  if ((P.gsSel || 0) >= all.length) P.gsSel = 0;
  box.innerHTML = `<div class="rounded-2xl bg-white border border-slate-200 shadow-2xl max-h-[65vh] overflow-y-auto p-1.5">
    ${all.length ? all.map((r, i) => gsItem(r, i, false)).join('')
      : `<div class="p-3 text-xs font-bold text-slate-400">${P.gsBusy ? '⏳ Qidirilmoqda…' : normQ(q).length < 2 && String(q).replace(/\D/g, '').length < 3 ? 'Kamida 2 harf yoki 3 raqam yozing' : 'Aktiv o‘quvchilar orasida topilmadi'}</div>`}
    ${all.length ? '<div class="px-2 pt-1 text-[10px] font-bold text-slate-400 hidden sm:block">↑↓ tanlash · Enter — karta · Esc — yopish</div>' : ''}
  </div>`;
}
// Bazadan: aktiv o'quvchilar — ota-ona telefoni va apostrofsiz ism bo'yicha ham (108_student_search.sql)
function gsRemote(q) {
  clearTimeout(P.gsT);
  if (normQ(q).length < 2 && String(q).replace(/\D/g, '').length < 3) return;
  P.gsT = setTimeout(async () => {
    P.gsBusy = true; gsDraw();
    let rows = [];
    try { const { data } = await sb().rpc('crm_student_search', { p_q: q }); rows = data || []; } catch { /* */ }
    P.gsBusy = false;
    if (P.gsQ !== q) return;
    P.gsFar = { q, ids: rows.map(r => String(r.id)) };
    gsDraw();
  }, 300);
}
document.addEventListener('click', e => { if (!P.gsQ || e.target.closest?.('#ep-gs')) return; P.gsHide = true; gsDraw(); });
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const tg = e.target, typing = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable);
  const i = document.getElementById('ep-gs-q'); if (typing || !i || !i.offsetParent) return;
  e.preventDefault(); i.focus();
});

function draw() {
  const el = document.getElementById('edu-pay');
  gsMount();
  // 🎓 Akademiya: fon yangilanishlari (to'lovlar, izohlar, o'yin) o'qish, test yoki videoni qayta chizib buzmasin
  const nav = P.acadNav; P.acadNav = false;
  const acad = P.tab === 'acad' && window.crmAcademy;
  if (el && !(acad && !nav && el.querySelector('#ep-academy'))) {
    el.innerHTML = listHtml();
    if (acad) crmAcademy.mount(document.getElementById('ep-academy'), { track: 'moliya', me: crm().profile?.full_name || '', isAdmin: crm().role === 'admin' });
  }
  window.crmEduDebt?.strictCheck?.();
  if (acad) return;
  window.crmEduPromise?.afterDraw?.(); if (P.tab === 'debt') window.crmEduDebt?.afterDraw?.();
}

// ---------- to'lov oynasi ----------
// 🧩 To'liq summa = "To'lanishi kerak" (qarz + oyning qolgan darslari); noma'lum bo'lsa qarz
const fullDue = r => { const d = window.crmEduDebt?.dueOf ? crmEduDebt.dueOf(r) : null; return Math.max(0, Math.round(d != null ? d : -(Number(r.balance) || 0))); };
const REST_MIN = 10000;
const ymdT = () => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const restInfo = c => { const full = c.full || 0, rest = Math.max(0, full - (c.amount || 0)); return { full, rest, part: c.amount >= 1000 && rest >= REST_MIN, amt: c.restEdited ? c.restAmt : rest }; };
function restHtml(c) {
  const R = restInfo(c);
  if (!R.part) return R.full && c.amount >= R.full ? '<div class="mt-2 text-[11px] font-black text-emerald-700">✅ To‘liq to‘lov</div>' : '';
  const EP = window.crmEduPromise, qd = EP?.quickDates ? EP.quickDates() : [], dl = d => (EP?.dlabel ? EP.dlabel(d) : d), sel = c.restDate;
  const on = 'text-white border-transparent', off = 'bg-white border-amber-300 text-slate-700';
  return `<div class="mt-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-3">
    <div class="flex flex-wrap items-center justify-between gap-2"><div class="text-sm font-black text-amber-900">🧩 Qisman to‘lov — qolgani: ${som(R.rest)} so‘m</div><button type="button" onclick="crmEduPay.setFull()" class="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-700 text-[11px] font-black">↩ To‘liq: ${som(R.full)}</button></div>
    <div class="mt-2 text-[10px] font-black uppercase text-amber-700">Qolgan qismini qachon to‘laydi?</div>
    <div class="flex flex-wrap gap-1.5 mt-1">${qd.map(([l, d]) => `<button type="button" onclick="crmEduPay.restSet('restDate','${d}')" class="px-2.5 py-1.5 rounded-xl text-xs font-black border ${sel === d ? on : off}" ${sel === d ? 'style="background:#ea580c"' : ''}>${l}<div class="text-[10px] ${sel === d ? 'text-orange-100' : 'text-slate-400'}">${dl(d)}</div></button>`).join('')}
      <input type="date" min="${ymdT()}" value="${sel && sel !== 'none' ? esc(sel) : ''}" onchange="crmEduPay.restSet('restDate',this.value)" class="px-2.5 py-1.5 rounded-xl border border-amber-300 text-xs font-bold bg-white">
      <button type="button" onclick="crmEduPay.restSet('restDate','none')" class="px-2.5 py-1.5 rounded-xl text-xs font-black border ${sel === 'none' ? 'bg-slate-700 ' + on : off}">❔ Aniq emas</button></div>
    ${sel && sel !== 'none' ? `<div class="grid grid-cols-2 gap-2 mt-2">
      <div><div class="text-[10px] font-black uppercase text-amber-700">Qolgan summa</div><input inputmode="numeric" value="${R.amt ? som(R.amt) : ''}" oninput="crmEduPay.restAmt(this)" class="mt-1 w-full px-2.5 py-2 rounded-xl border border-amber-300 text-sm font-black bg-white"></div>
      <div><div class="text-[10px] font-black uppercase text-amber-700">Izoh</div><input value="${esc(c.restNote || '')}" oninput="crmEduPay.restSet('restNote',this.value,1)" maxlength="200" placeholder="masalan: oylik chiqqanda" class="mt-1 w-full px-2.5 py-2 rounded-xl border border-amber-300 text-xs font-bold bg-white"></div></div>
    <label class="mt-2 flex items-center gap-2 text-[11px] font-bold text-slate-600"><input type="checkbox" ${c.restEdu ? 'checked' : ''} onchange="crmEduPay.restSet('restEdu',this.checked,1)"> 📅 Edutizimga <b>“To‘lov sanasi”</b> sifatida ham yozilsin</label>
    <div class="mt-1 text-[11px] font-bold text-amber-800">To‘lov yopilgach ${dl(sel)} ga 🤝 va’da yoziladi.</div>`
    : sel === 'none' ? '<div class="mt-2 text-[11px] font-bold text-slate-500">Va’da yozilmaydi — qolgan qism qarzdorlar ro‘yxatida qoladi.</div>'
    : '<div class="mt-2 text-[11px] font-bold text-rose-600">⚠️ Sanani tanlang yoki “Aniq emas” ni bosing — shundan keyin to‘lov yopiladi.</div>'}
  </div>`;
}
function modalHtml() {
  const c = P.cur, r = c.row, m = c.meta;
  const chips = (list, key, sel) => list.map(x => `<button type="button" onclick="crmEduPay.set('${key}','${esc(x.id)}')" class="px-3 py-1.5 rounded-xl text-xs font-black border ${x.id === sel ? 'text-white border-transparent' : 'bg-white text-slate-700 border-slate-300'}" ${x.id === sel ? 'style="background:#059669"' : ''}>${x.id === sel ? '✓ ' : ''}${esc(x.name)}</button>`).join('');
  const by = byList(r.brId), cur = byCur(r.brId);
  const nm = window.crmPlainName ? (crmPlainName(r.full_name) || r.full_name) : r.full_name;
  return `
  <div class="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl p-5">
    <div class="flex items-start justify-between gap-2"><h3 class="text-lg font-black">💰 To‘lovni Edutizimga yopish</h3><button onclick="crmEduPay.close()" class="w-8 h-8 rounded-xl bg-slate-100 font-black">✕</button></div>
    <div class="mt-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-bold space-y-1">
      <div class="text-sm font-black">🎓 ${esc(nm)}</div>
      <div>📞 ${esc(r.phone || '—')} · 🏢 ${esc(r.brName)}</div>
      <div>👥 ${esc(r.groups || 'guruhsiz')}</div>
      <div>Joriy balans: <b class="${r.balance < 0 ? 'text-rose-600' : 'text-emerald-700'}">${som(r.balance)} so‘m</b>${r.balance < 0 ? ` · qarz <b class="text-rose-600">${som(-r.balance)}</b>` : ''}</div>
      ${window.crmEduDebt?.hasPlan?.(r) ? `<div>📅 To‘lanishi kerak: <b class="text-emerald-700">${som(crmEduDebt.dueOf(r))} so‘m</b> <span class="text-slate-400">(qarz + oyning qolgan darslari)</span></div>` : ''}
    </div>
    ${!m ? `<div class="mt-4 text-sm font-bold ${c.err ? 'text-rose-600' : 'text-slate-500'}">${c.err ? '⚠️ ' + esc(c.err) : '⏳ Kassa ma’lumotlari yuklanmoqda…'}</div>` : `
    <label class="block mt-4 text-[10px] font-black uppercase text-slate-500">Summa (so‘m)</label>
    <input id="ep-amt" inputmode="numeric" value="${c.amount ? som(c.amount) : ''}" oninput="crmEduPay.amt(this)" class="mt-1 w-full px-3 py-3 rounded-xl border-2 border-slate-300 text-2xl font-black">
    <div class="text-[11px] text-slate-500 font-bold mt-1 flex flex-wrap gap-x-3 gap-y-0.5"><span>To‘lovdan keyingi balans: <b id="ep-after">${som(r.balance + (c.amount || 0))}</b></span>${c.full ? `<span>📅 To‘lanishi kerak: <b class="text-emerald-700">${som(c.full)}</b></span>` : ''}</div>
    <div id="ep-rest">${restHtml(c)}</div>
    <label class="block mt-3 text-[10px] font-black uppercase text-slate-500">To‘lov usuli</label>
    <div class="flex flex-wrap gap-1.5 mt-1">${chips(m.methods, 'methodId', c.methodId)}</div>
    <label class="block mt-3 text-[10px] font-black uppercase text-slate-500">Kirim turi</label>
    <div class="flex flex-wrap gap-1.5 mt-1">${chips(m.types.filter(t => t.type === 'payIn' && (!t.subtype || t.subtype === 'student')), 'typeId', c.typeId)}</div>
    ${m.cashboxes.length > 1 ? `<label class="block mt-3 text-[10px] font-black uppercase text-slate-500">Kassa</label><div class="flex flex-wrap gap-1.5 mt-1">${chips(m.cashboxes.filter(x => !x.frozen), 'cashboxId', c.cashboxId)}</div>` : ''}
    <label class="block mt-3 text-[10px] font-black uppercase text-slate-500">Izoh</label>
    <input id="ep-com" value="${esc(c.comment)}" oninput="crmEduPay.com(this.value)" maxlength="200" class="mt-1 w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold">
    <div class="mt-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-3 text-xs font-bold">
      <div class="flex flex-wrap items-center gap-1.5"><span class="text-slate-600">👤 Kim tomondan kiritilsin:</span>
      ${P.accs ? (by.length ? by.map(a => `<button type="button" onclick="crmEduPay.setBy('${esc(a.phone)}')" class="px-2.5 py-1 rounded-xl border text-xs font-black ${cur && a.phone === cur.phone ? 'text-white border-transparent' : 'bg-white border-slate-300'}" ${cur && a.phone === cur.phone ? 'style="background:#059669"' : ''}>${cur && a.phone === cur.phone ? '✓ ' : ''}${esc(a.name)}</button>`).join('') : '<span class="text-rose-600">Bu filialga ulangan akkaunt yo‘q</span>') : '<span class="text-slate-400">yuklanmoqda…</span>'}</div>
    </div>
    <div class="mt-3 text-[11px] text-slate-500 font-semibold">Edutizim kassasiga kirim yoziladi va summa o‘quvchi balansiga tushadi. Xato bo‘lsa Edutizim → Kassa’da bekor qilinadi.</div>
    <div class="mt-4 flex justify-end gap-2">
      <button onclick="crmEduPay.close()" class="px-4 py-2.5 rounded-xl bg-slate-100 text-xs font-black">Bekor</button>
      <button id="ep-go" onclick="crmEduPay.pay()" ${P.busy ? 'disabled' : ''} class="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-black">${P.busy ? '⏳ Yozilmoqda…' : '✅ To‘lovni yopish'}</button>
    </div>`}
  </div>`;
}
function drawModal() {
  let el = document.getElementById('ep-modal');
  if (!P.cur) { el?.remove(); return; }
  if (!el) {
    document.body.insertAdjacentHTML('beforeend', '<div id="ep-modal" class="fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onclick="if(event.target===this)crmEduPay.close()"></div>');
    el = document.getElementById('ep-modal');
  }
  el.innerHTML = modalHtml();
}
function pickDefaults(c) {
  const m = c.meta, saved = LS.get('epPick:' + c.row.brId, {});
  const ins = m.types.filter(t => t.type === 'payIn' && (!t.subtype || t.subtype === 'student'));
  const has = (list, id) => id && list.some(x => x.id === id);
  c.methodId = has(m.methods, saved.methodId) ? saved.methodId : (m.methods.find(x => /naqd/i.test(x.name)) || m.methods[0] || {}).id;
  c.typeId = has(ins, saved.typeId) ? saved.typeId : (ins.find(t => /student|course|o.?quvchi|kurs|to.?lov/i.test(`${t.subtype} ${t.name}`)) || ins[0] || {}).id;
  const boxes = m.cashboxes.filter(x => !x.frozen);
  c.cashboxId = has(boxes, saved.cashboxId) ? saved.cashboxId : (boxes.find(x => x.main) || boxes[0] || {}).id;
}

// ---------- 👤 O'quvchi kartasi (faqat o'qish: bazadagi Edutizim nusxasi + CRM tarixi) ----------
const dmy = t => { if (!t) return '—'; const d = new Date(t); return isNaN(d) ? String(t).slice(0, 10) : d.toLocaleDateString('ru-RU'); };
const dmyhm = t => { const d = new Date(t); return isNaN(d) ? '—' : d.toLocaleDateString('ru-RU').slice(0, 5) + ' ' + d.toTimeString().slice(0, 5); };
const telA = ph => { const v = String(ph || '').replace(/[^\d+]/g, ''); return v ? `<a href="tel:${esc(v)}" class="font-black text-sky-700 hover:underline">${esc(ph)}</a> <button onclick="navigator.clipboard?.writeText('${esc(v)}');(window.showToast||alert)('📋 Nusxalandi')" class="px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-black" title="Nusxa olish">📋</button>` : '<span class="text-slate-400">—</span>'; };
async function cardOpen(id) {
  document.getElementById('ep-card')?.remove();
  document.body.insertAdjacentHTML('beforeend', '<div id="ep-card" class="fixed inset-0 z-[94] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onclick="if(event.target===this)this.remove()"><div class="bg-white w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 text-center text-sm font-bold text-slate-400">⏳ Yuklanmoqda…</div></div>');
  const q = (t, cols, ord = 'created_at') => sb().from(t).select(cols).eq('student_id', id).order(ord, { ascending: false }).limit(30).then(r => r.data || [], () => []);
  let st = null; try { ({ data: st } = await sb().from('crm_edu_students').select('id,full_name,phone,groups,data').eq('id', id).maybeSingle()); } catch {}
  if (!st) { document.getElementById('ep-card')?.remove(); return toast('O‘quvchi topilmadi', '⚠️'); }
  if (!P.grpInfo) loadGrpInfo()?.then?.(cardDraw);
  P.cardId = id; P.cardSt = st; P.cardH = null; cardDraw();
  const [must, pays, proms, calls, sms, pd] = await Promise.all([
    sb().from('crm_edu_must').select('left_sum,lessons,balance,must_pay,at').eq('student_id', id).maybeSingle().then(r => r.data, () => null),
    q('crm_edu_payments', 'amount,by_name,created_at'), q('crm_edu_promises', 'amount,due_date,note,by_name,status,created_at,kept_at,paid_amount,kind,part_paid'),
    q('crm_debt_calls', 'result,note,by_name,debt,created_at'), q('crm_debt_sms', 'content,ok,by_name,kind,created_at'), q('crm_edu_paydate_log', 'old_date,new_date,ok,kind,created_at')]);
  if (P.cardId !== id) return;
  const CL = { noanswer: '☎️ Ko‘tarmadi', promise: '🤝 Va’da berdi', refused: '❌ Rad etdi', wrong: '📵 Raqam xato', paid: '💰 To‘lagan' };
  const PS = { pending: '⏳ kutilmoqda', kept: '✅ bajardi', broken: '❌ bajarmadi', partial: '🟡 qisman' };
  const H = [
    ...pays.map(x => ({ t: x.created_at, ic: '💰', c: 'text-emerald-700', tx: `To‘lov yopildi: ${som(x.amount)} so‘m`, by: x.by_name })),
    ...proms.map(x => ({ t: x.created_at, ic: '🤝', c: 'text-amber-700', tx: `${x.kind === 'rest' ? '🧩 Qolgan qism va’dasi' : 'Va’da'}: ${x.due_date ? dmy(x.due_date) : '—'}${x.amount ? ' · ' + som(x.amount) : ''}${x.part_paid ? ` (${som(x.part_paid)} to‘langan)` : ''} — ${PS[x.status] || x.status || ''}${x.note ? ' · ' + x.note : ''}`, by: x.by_name })),
    ...calls.map(x => ({ t: x.created_at, ic: '📞', c: 'text-sky-700', tx: `${CL[x.result] || x.result}${x.debt ? ' · qarz ' + som(x.debt) : ''}${x.note ? ' · ' + x.note : ''}`, by: x.by_name })),
    ...sms.map(x => ({ t: x.created_at, ic: '📩', c: x.ok ? 'text-violet-700' : 'text-rose-700', tx: `SMS${x.ok ? '' : ' (yuborilmadi)'}: ${String(x.content || '').slice(0, 120)}`, by: x.by_name })),
    ...pd.map(x => ({ t: x.created_at, ic: '📅', c: 'text-slate-600', tx: `To‘lov sanasi: ${x.old_date ? dmy(x.old_date) : '—'} → ${x.new_date ? dmy(x.new_date) : '—'}${x.ok === false ? ' (xato)' : ''}`, by: '' })),
    ...(P.cmt?.[id] || []).filter(x => String(x.text || '').trim()).map(x => ({ t: x.at, ic: '💬', c: 'text-slate-700', tx: `Edutizim izohi: ${x.text}`, by: x.by }))
  ].filter(x => x.t).sort((a, b) => new Date(b.t) - new Date(a.t)).slice(0, 40);
  P.cardMust = must; P.cardH = H; cardDraw();
}
function cardDraw() {
  const box = document.querySelector('#ep-card > div'), st = P.cardSt; if (!box || !st) return;
  const d = st.data || {}, pa = d.parent || {}, bal = Number(d.balance) || 0, m = P.cardMust, id = st.id;
  const name = window.crmPlainName ? (crmPlainName(st.full_name) || st.full_name) : st.full_name;
  const br = String(d._branch?.name || '').replace(/^Qarshi\s*/i, '').replace(/\s*filiali$/i, '');
  const absN = Number(d.absenceStreakDays) || 0;
  const groups = (d.groupsList || []).length ? d.groupsList : String(st.groups || '').split(', ').filter(Boolean).map(n => ({ name: n, state: 'active' }));
  const row = (ic, lbl, nmv, ph, k) => `<div class="flex flex-wrap items-center gap-x-2 gap-y-1 p-2.5 rounded-xl bg-slate-50 border border-slate-200"><span class="text-base">${ic}</span><span class="text-[11px] font-black text-slate-500 w-14">${lbl}</span><span class="text-xs font-bold text-slate-800 flex-1 min-w-[90px]">${esc(nmv || '')}</span><span class="text-xs">${telA(ph)}</span>${k && window.crmWrongPhone ? crmWrongPhone.phoneChip(id, k) : ''}</div>`;
  const kv = (l, v, cls = 'text-slate-900') => `<div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200"><div class="text-[10px] font-black uppercase text-slate-500">${l}</div><div class="text-sm font-black ${cls} mt-0.5">${v}</div></div>`;
  box.className = 'bg-white w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl';
  box.innerHTML = `
    <div class="p-5 text-white rounded-t-3xl relative" style="background:linear-gradient(135deg,#064e3b,#059669)">
      <button onclick="document.getElementById('ep-card').remove()" class="absolute top-4 right-4 w-9 h-9 rounded-xl bg-white/20 hover:bg-white/30 font-black">✕</button>
      <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-100">👤 O‘quvchi kartasi · Edutizim</div>
      <div class="text-2xl font-black mt-1 pr-10">${esc(name)}</div>
      <div class="text-xs font-bold text-emerald-100 mt-1 flex flex-wrap gap-x-3 gap-y-1">${br ? `<span>🏫 ${esc(br)}</span>` : ''}<span>${d._state === 'new' ? '🆕 Yangi' : '🎓 Aktiv'}</span>${d.birthdate ? `<span>🎂 ${dmy(d.birthdate)}</span>` : ''}<span>➕ ${dmy(d.createdAt)}</span>${d.activeDate ? `<span>✅ aktiv: ${dmy(d.activeDate)}</span>` : ''}${absN ? `<span class="${absN >= 3 ? 'px-1.5 rounded bg-rose-500/80 text-white' : ''}">${absN >= 3 ? '⚠️' : '📉'} ${absN} kun darsga kelmagan</span>` : ''}</div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
        <div class="bg-white/15 rounded-2xl p-2.5"><div class="text-[10px] font-bold uppercase text-emerald-100">Balans</div><div class="text-lg font-black ${bal < 0 ? 'text-rose-200' : ''}">${bal < 0 ? '−' : ''}${som(Math.abs(bal))}</div></div>
        <div class="bg-white/15 rounded-2xl p-2.5"><div class="text-[10px] font-bold uppercase text-emerald-100">To‘lanishi kerak</div><div class="text-lg font-black">${m ? som(m.must_pay) : '…'}</div>${m ? `<div class="text-[10px] text-emerald-100">${m.lessons || 0} dars qoldi</div>` : ''}</div>
        <div class="bg-white/15 rounded-2xl p-2.5"><div class="text-[10px] font-bold uppercase text-emerald-100">To‘lov sanasi</div><div class="text-lg font-black">${dmy(d.paymentDate)}</div></div>
        <div class="bg-white/15 rounded-2xl p-2.5"><div class="text-[10px] font-bold uppercase text-emerald-100">Oxirgi to‘lov</div><div class="text-lg font-black">${dmy(d.lastPaidAt)}</div></div>
      </div>
    </div>
    <div class="p-5 space-y-5 text-sm">
      <div><div class="font-black mb-2">📞 Raqamlar</div><div class="space-y-1.5">
        ${row('🧒', 'O‘quvchi', name, d.phoneNumber || st.phone, d.phoneNumber ? 'student' : '')}
        ${row('👨', 'Ota', pa.fatherName, pa.fatherPhoneNumber, 'father')}
        ${row('👩', 'Ona', pa.motherName, pa.motherPhoneNumber, 'mother')}
        ${d.additional?.comment ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">📝 ${esc(d.additional.comment)}</div>` : ''}
      </div></div>
      <div><div class="font-black mb-2">👥 Guruhlar</div><div class="grid sm:grid-cols-2 gap-2">${groups.map(g => { const gi = P.grpInfo?.get(String(g.name || '').trim()); return `<div class="p-2.5 rounded-xl border ${g.state === 'active' ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200 bg-slate-50'}"><div class="text-xs font-black">${esc(g.name)}</div><div class="text-[11px] font-bold text-slate-500 mt-0.5">${gi?.teacher ? '👩‍🏫 ' + esc(gi.teacher) : ''}${gi?.course ? ' · 📘 ' + esc(gi.course) : ''}${g.state && g.state !== 'active' ? ' · ' + esc(g.state) : ''}</div></div>`; }).join('') || '<div class="text-xs text-slate-400 font-bold">Guruh yo‘q</div>'}</div></div>
      <div><div class="font-black mb-2">🕘 Tarix</div>${P.cardH ? (P.cardH.length ? `<div class="space-y-1.5">${P.cardH.map(h => `<div class="flex gap-2 text-xs"><div class="w-20 shrink-0 text-[10px] font-bold text-slate-400 pt-0.5">${dmyhm(h.t)}</div><div class="flex-1 font-semibold ${h.c}">${h.ic} ${esc(h.tx)}${h.by ? ` <span class="text-slate-400 font-bold">· ${esc(h.by)}</span>` : ''}</div></div>`).join('')}</div>` : '<div class="text-xs text-slate-400 font-bold">Hali tarix yo‘q</div>') : '<div class="text-xs text-slate-400 font-bold">⏳ Yuklanmoqda…</div>'}</div>
      <div class="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
        ${window.crmEduDebt?.log ? `<button onclick="crmEduPay.cardCall('noanswer')" ${P.cardBusy ? 'disabled' : ''} class="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-black">${P.cardBusy ? '⏳' : '☎️'} Ko‘tarmadi</button>` : ''}
        ${window.crmWrongPhone ? `<button onclick="crmWrongPhone.open('${esc(id)}')" class="px-3 py-2 rounded-xl bg-slate-700 text-white text-xs font-black">📵 Raqam xato</button>` : ''}
        ${window.crmEduPromise ? `<button onclick="document.getElementById('ep-card').remove();crmEduPromise.open('${esc(id)}')" class="px-3 py-2 rounded-xl bg-amber-500 text-white text-xs font-black">🤝 Va’da</button>` : ''}
        ${window.crmEduSms ? `<button onclick="document.getElementById('ep-card').remove();crmEduSms.open('${esc(id)}')" class="px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-black">📩 SMS</button>` : ''}
        <button onclick="document.getElementById('ep-card').remove();crmEduPay.open('${esc(id)}')" class="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black">💰 To‘lov olish</button>
      </div>
    </div>`;
}

window.crmEduPay = {
  card: id => cardOpen(id),
  cardRedraw: () => cardDraw(),
  // Kartadagi tarixga yangi yozuvni (qayta yuklamasdan) qo'shish
  cardNote(id, h) { if (P.cardId !== id || !P.cardH) return; P.cardH.unshift({ t: new Date().toISOString(), ...h }); cardDraw(); },
  // ☎️ Kartadan qo'ng'iroq natijasi (crm_debt_calls — "Bugungi ish" bilan bir jurnal)
  async cardCall(result) {
    const st = P.cardSt; if (!st || P.cardBusy || !window.crmEduDebt?.log) return;
    const d = st.data || {}, nm = window.crmPlainName ? (crmPlainName(st.full_name) || st.full_name) : st.full_name;
    const row = (P.rows || []).find(r => r.id === st.id) || { id: st.id, full_name: st.full_name, brId: String(d._branch?.id || ''), balance: Number(d.balance) || 0, lastPaid: d.lastPaidAt || null };
    P.cardBusy = true; cardDraw();
    try {
      const rec = await crmEduDebt.log(row, result);
      const L = { noanswer: '☎️ Ko‘tarmadi' };
      this.cardNote(st.id, { ic: '📞', c: 'text-sky-700', tx: L[result] || result, by: rec?.by_name || '' });
      toast(`${L[result] || result} — ${nm}`, '✅');
    } catch (e) { toast('Yozilmadi: ' + e.message, '⚠️'); }
    P.cardBusy = false; cardDraw(); draw();
  },
  async mount() {
    if (!['admin', 'finance'].includes(crm().role)) return;
    draw();
    window.crmPomo?.mount();
    if (!P.rows) { await loadRows(); draw(); }
    loadComments();
    if (!P.accs) loadAccs();
    window.crmEduPromise?.load().then(draw);
    window.crmFinGame?.load().then(draw);
    window.crmEduDebt?.load().then(draw);
    window.crmWrongPhone?.load().then(draw);
    if (!P.mainBranches) call({ action: 'test' }).then(r => { if (r?.ok) P.mainBranches = (r.branches || []).map(b => String(b.id)); }).catch(() => {});
  },
  // 📤 Joriy filtrlangan ro'yxat + shu oy CRM to'lovlari + va'dalar → Excel
  excel() {
    if (!window.XLSX) return toast('Excel kutubxonasi yuklanmagan — sahifani yangilang', '⚠️');
    const X = P.xl; if (!X) return;
    const ED = window.crmEduDebt, CAT = { paid: 'To‘lagan', work: 'Ishlangan', small: 'Mayda qarzdor', big: 'Katta qarzdor' };
    const STG = { heavy: 'Og‘ir', late: 'Kechikkan', current: 'Joriy', ok: '' };
    const d = v => v ? new Date(v).toLocaleDateString('ru-RU') : '';
    const s1 = X.list.map(r => ({ 'O‘quvchi': X.nm(r), 'Filial': r.brName, 'Guruh': r.groups || '', 'Telefon': r.phone || '', 'Balans': r.balance,
      'To‘lanishi kerak': ED?.dueOf ? (ED.dueOf(r) ?? '') : '', 'Oxirgi to‘lov': d(r.lastPaid), 'Bosqich': ED?.stageOf ? (STG[ED.stageOf(r)] ?? '') : '',
      'Kategoriya': r.isNew ? 'Yangi' : CAT[X.catOf(r)] || '', 'Moliyachi': ED?.whoOf ? ED.whoOf(r.id) : '', 'Balans tugash kuni': ED?.soonOf?.(r.id)?.zero_day || '' }));
    const ms = new Date(); ms.setDate(1); ms.setHours(0, 0, 0, 0);
    const s2 = (window.__finGame?.pays || []).filter(p => new Date(p.created_at) >= ms).map(p => ({ 'Sana': new Date(p.created_at).toLocaleString('ru-RU'), 'O‘quvchi': p.full_name || P.rows?.find(r => r.id === p.student_id)?.full_name || p.student_id, 'Summa': Number(p.amount) || 0, 'Kim': p.by_name || '' }));
    const s3 = (window.__eduProm?.list || []).map(p => ({ 'O‘quvchi': p.full_name || '', 'Summa': Number(p.amount) || 0, 'Muddat': p.due_date || '', 'Holat': { pending: 'Kutilmoqda', kept: 'Bajarildi', late: 'Kech bajarildi', broken: 'Buzildi' }[p.status] || p.status, 'Kim': p.by_name || '', 'Olingan': d(p.created_at) }));
    const wb = XLSX.utils.book_new();
    [[s1, 'O‘quvchilar'], [s2, 'To‘lovlar (CRM, shu oy)'], [s3, 'Va’dalar']].forEach(([rows, name]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ '—': 'ma’lumot yo‘q' }]), name.slice(0, 31)));
    XLSX.writeFile(wb, `moliya-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast(`📤 Excel: ${s1.length} o‘quvchi, ${s2.length} to‘lov, ${s3.length} va’da`, '✅');
  },
  async reload() { P.rows = null; draw(); await loadRows(); draw(); loadComments(true); },
  tab(k) { P.tab = k; P.acadNav = true; draw(); },
  redraw() { draw(); },
  rows: () => (P.rows || []).filter(r => !r.isNew),
  find: id => (P.rows || []).find(r => r.id === id),
  newRows: () => (P.rows || []).filter(r => r.isNew && (!P.br || r.brId === P.br)),
  workOf: r => workOf(r),
  newAgo: r => newAgo(r),
  helpers: { call, esc, som, LS, toast, byList, byCur, loadAccs, accsReady: () => !!P.accs },
  setBr(id) { P.br = id; LS.set('epBr', id); draw(); },
  setDebt(v) { P.debtOnly = v; P.cat = ''; draw(); },
  setView(v) { P.view = v; LS.set('payView', v); draw(); },
  grpSort(v) { P.grpSort = v; draw(); },
  grpToggle(n) { P.grpOpen = P.grpOpen === n ? '' : n; draw(); },
  setCat(v) { P.cat = P.cat === v ? '' : v; if (P.cat) P.stage = ''; draw(); },
  setStage(v) { P.stage = v; if (v) { P.debtOnly = true; if (P.cat === 'paid') P.cat = ''; } draw(); },
  gs(v) { P.gsQ = v; P.gsHide = false; P.gsSel = 0; gsDraw(); gsRemote(v); },
  gsKey(e) {
    const n = (P.gsList || []).length;
    if (e.key === 'ArrowDown' && n) { e.preventDefault(); P.gsSel = ((P.gsSel || 0) + 1) % n; gsDraw(); }
    else if (e.key === 'ArrowUp' && n) { e.preventDefault(); P.gsSel = ((P.gsSel || 0) - 1 + n) % n; gsDraw(); }
    else if (e.key === 'Enter' && n) { e.preventDefault(); crmEduPay.gsGo('card', P.gsList[P.gsSel || 0].r.id); }
    else if (e.key === 'Escape') { e.target.value = ''; P.gsQ = ''; gsDraw(); e.target.blur(); }
  },
  gsGo(act, id) {
    P.gsHide = true; gsDraw();
    if (act === 'pay') return crmEduPay.open(id);
    if (act === 'prom') return window.crmEduPromise?.open(id);
    return cardOpen(id);
  },
  search(v) { P.q = v; draw(); const i = document.getElementById('ep-q'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } },
  async open(id) {
    const row = (P.rows || []).find(r => r.id === id);
    if (!row) return;
    const full = fullDue(row);
    let restEdu = true; try { const v = localStorage.getItem('eppEdu'); if (v != null) restEdu = JSON.parse(v) !== false; } catch { /* */ }
    P.cur = { row, meta: null, err: '', full, amount: full || (row.balance < 0 ? -row.balance : 0), comment: `${MONTHS[new Date().getMonth()]} to‘lovi · CRM`, restDate: '', restNote: '', restEdu };
    drawModal();
    // "To'lanishi kerak" hali yuklanmagan bo'lsa — shu o'quvchi uchun bazadan (Edutizim bo'yicha soatlik)
    if (!window.crmEduDebt?.hasPlan?.(row)) sb().from('crm_edu_must').select('left_sum').eq('student_id', id).maybeSingle().then(({ data }) => {
      if (!data || P.cur?.row !== row) return;
      const f = Math.max(0, Math.round((Number(data.left_sum) || 0) - (Number(row.balance) || 0)));
      if (!f) return;
      P.cur.full = f; if (!P.cur.edited) P.cur.amount = f; drawModal();
    }, () => {});
    if (!P.accs) loadAccs().then(() => P.cur && drawModal());
    try { const m = await loadMeta(row.brId); if (P.cur?.row === row) { P.cur.meta = m; pickDefaults(P.cur); drawModal(); } }
    catch (e) { if (P.cur?.row === row) { P.cur.err = e.message; drawModal(); } }
  },
  close() { if (P.busy) return; P.cur = null; drawModal(); },
  set(key, v) { const c = P.cur; if (!c) return; c[key] = v; LS.set('epPick:' + c.row.brId, { methodId: c.methodId, typeId: c.typeId, cashboxId: c.cashboxId }); drawModal(); },
  setBy(ph) { LS.set('epBy', ph); drawModal(); },
  amt(el) { const v = Number(String(el.value).replace(/\D/g, '')) || 0; P.cur.amount = v; P.cur.edited = true; el.value = v ? som(v) : ''; const a = document.getElementById('ep-after'); if (a) a.textContent = som(P.cur.row.balance + v); const b = document.getElementById('ep-rest'); if (b) b.innerHTML = restHtml(P.cur); },
  setFull() { const c = P.cur; if (!c?.full) return; c.amount = c.full; c.edited = true; drawModal(); },
  restSet(k, v, noDraw) {
    const c = P.cur; if (!c) return;
    if (k === 'restDate' && v !== 'none') { if (!v) return; if (v < ymdT()) return toast('O‘tgan sana tanlab bo‘lmaydi', '⚠️'); }
    c[k] = v;
    if (k === 'restEdu') { try { localStorage.setItem('eppEdu', JSON.stringify(!!v)); } catch { /* */ } }
    if (!noDraw) { const b = document.getElementById('ep-rest'); if (b) b.innerHTML = restHtml(c); }
  },
  restAmt(el) { const c = P.cur; if (!c) return; const v = Number(String(el.value).replace(/\D/g, '')) || 0; c.restAmt = v; c.restEdited = true; el.value = v ? som(v) : ''; },
  com(v) { P.cur.comment = v; },
  async pay() {
    const c = P.cur; if (!c || P.busy) return;
    const r = c.row, by = byCur(r.brId);
    if (!(c.amount >= 1000)) return toast('Summani kiriting (kamida 1 000)', '⚠️');
    if (!c.methodId || !c.typeId || !c.cashboxId) return toast('To‘lov usuli, turi va kassani tanlang', '⚠️');
    if (!by) return toast('Bu filialga ulangan Edutizim akkaunti yo‘q', '⚠️');
    const R = restInfo(c), restDate = R.part && c.restDate && c.restDate !== 'none' ? c.restDate : '';
    if (R.part && !c.restDate) { document.getElementById('ep-rest')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('🧩 Qisman to‘lov: qolgan qismini qachon to‘lashini tanlang (yoki “Aniq emas”)', '⚠️'); }
    if (restDate && !(R.amt >= 1000)) return toast('Qolgan summani kiriting', '⚠️');
    const method = c.meta.methods.find(x => x.id === c.methodId)?.name || '';
    const nm = window.crmPlainName ? (crmPlainName(r.full_name) || r.full_name) : r.full_name;
    const dl = d => (window.crmEduPromise?.dlabel ? crmEduPromise.dlabel(d) : d);
    const restLine = R.part ? (restDate ? `\nQolgani: ${som(R.amt)} so‘m — ${dl(restDate)} (va’da)` : `\nQolgani: ${som(R.rest)} so‘m — sana aniq emas`) : '';
    if (!confirm(`${nm}\n${som(c.amount)} so‘m · ${method}\nKim tomondan: ${by.name}${restLine}\n\nEdutizim kassasiga yoziladi. Tasdiqlaysizmi?`)) return;
    P.busy = true; drawModal();
    const body = { action: 'kassaPay', kind: 'in', branchId: r.brId, studentId: r.id, amount: c.amount, cashboxId: c.cashboxId, paymentTransactionId: c.typeId, paymentMethodId: c.methodId, comment: c.comment, asPhone: by.phone || undefined, byName: by.name, dry: !!window.__eduPayDry };
    let res = await call(body).catch(e => ({ ok: false, error: e.message }));
    if (!res.ok && res.duplicate && confirm(`${res.error}.\nBaribir yana yozilsinmi?`)) res = await call({ ...body, force: true }).catch(e => ({ ok: false, error: e.message }));
    P.busy = false;
    if (!res.ok) { drawModal(); return toast(res.error || 'Yozilmadi', '⚠️'); }
    if (!res.dry) {
      r.balance = res.balance != null ? Number(res.balance) : r.balance + c.amount;
      r.lastPaid = new Date().toISOString();
      P.paid[r.id] = (P.paid[r.id] || 0) + c.amount;
    }
    toast(`${res.dry ? '🧪 (sinov) ' : ''}To‘lov yopildi: ${nm} · ${som(c.amount)} so‘m · ${by.name}`, '✅');
    P.cur = null; drawModal(); draw();
    window.crmFinGame?.onPay(c.amount, r);
    if (!res.dry) { window.crmEduDebt?.onPayAmount?.(r, c.amount); draw(); }
    if (!res.dry && P.tab === 'debt') window.crmEduDebt?.onPaid(r);
    if (restDate) {
      const pr = await call({ action: 'promise', kind: 'rest', partPaid: c.amount, branchId: r.brId, studentId: r.id, fullName: r.full_name, dueDate: restDate, amount: R.amt, note: (c.restNote || '').trim() || `Qisman to‘lov: ${som(c.amount)} so‘m to‘landi`, writeEdu: !!c.restEdu, asPhone: by.phone || undefined, byName: by.name, dry: !!window.__eduPayDry }).catch(e => ({ ok: false, error: e.message }));
      if (pr?.ok) { window.crmEduPromise?.confetti?.(60); toast(`🤝 Qolgan qismi: ${dl(restDate)} · ${som(R.amt)} so‘m${pr.dry ? ' (sinov)' : c.restEdu ? (pr.eduOk ? ' · 🔗 Edutizimga yozildi' : ' · ⚠️ Edutizimga yozilmadi: ' + (pr.eduError || '')) : ''}`, '✅'); }
      else toast(`To‘lov yopildi, lekin va’da saqlanmadi: ${pr?.error || ''} — 🤝 Va’da tugmasi bilan qayta kiriting`, '⚠️');
    }
    if (!res.dry || restDate) setTimeout(() => window.crmEduPromise?.load(true).then(draw), 800);
  }
};
