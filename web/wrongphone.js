// =========================================================
// 📵 Xato raqamlar (CRM → 💰 Moliya)
//   O'quvchi kartasi / "🎯 Bugungi ish"dagi 📵 → qaysi raqam xato (o'quvchi / ota / ona) + izoh
//   → crm_wrong_phones (raqam va mas'ul menejer bazada sinxron nusxadan olinadi)
//   → bot-jobs (wrongphone) mas'ul menejerga markaz boti orqali shaxsiy xabar yuboradi.
//   Menejer Edutizim'da to'g'irlaydi → "✅ To'g'irladim" yoki soatlik sinxronda avtomatik ✅.
//   Edutizim'ga CRM hech narsa yozmaydi.
// =========================================================
const crm = () => window.crm || {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nm = s => (window.crmPlainName ? (crmPlainName(s) || s) : s);
const toast = (m, i = '📵') => (window.showToast ? showToast(m, i) : alert(m));
const WHICH = { student: { ic: '🧒', t: 'O‘quvchi' }, father: { ic: '👨', t: 'Ota' }, mother: { ic: '👩', t: 'Ona' } };
const REASONS = ['📵 Raqam mavjud emas', '👤 Boshqa odam ko‘tardi', '🔕 O‘chirilgan / aloqadan tashqari', '🔢 Raqam to‘liq emas'];
const W = window.__wrongPh = window.__wrongPh || { list: null, loading: null, f: 'open', q: '', busy: false, pick: null, act: {} };
const isOpen = w => w.status === 'open' || w.status === 'sent';
const dmyhm = t => { if (!t) return ''; const d = new Date(t); return isNaN(d) ? '' : d.toLocaleDateString('ru-RU').slice(0, 5) + ' ' + d.toTimeString().slice(0, 5); };
const brName = id => String((window.crmEduPay?.rows?.() || []).find(r => r.brId === id)?.brName || '');
const redraw = () => window.crmEduPay?.redraw?.();

async function load(force = false) {
  const sb = crm().sb; if (!sb || !['admin', 'finance'].includes(crm().role)) return;
  if (W.list && !force) return;
  if (W.loading) return W.loading;
  W.loading = (async () => {
    // Sinxron nusxada raqam o'zgarganlar → ✅ (server tomonida, bitta so'rov)
    await sb.rpc('crm_wrong_phones_check').then(() => {}, () => {});
    const { data, error } = await sb.from('crm_wrong_phones').select('*').order('created_at', { ascending: false }).limit(1000);
    W.list = error ? (W.list || []) : (data || []);
  })().finally(() => { W.loading = null; });
  return W.loading;
}
const openRows = sid => (W.list || []).filter(w => w.student_id === sid && isOpen(w));
const openRow = (sid, k) => (W.list || []).find(w => w.student_id === sid && w.which === k && isOpen(w));
const fixedRecent = (sid, k) => (W.list || []).find(w => w.student_id === sid && (!k || w.which === k) && w.status === 'fixed' && Date.now() - new Date(w.fixed_at).getTime() < 7 * 864e5);

// Holat matni (tab va kartada)
function stateOf(w) {
  if (w.status === 'fixed') return { cls: 'bg-emerald-100 text-emerald-800', t: `✅ To‘g‘irlandi${w.new_phone ? ': ' + w.new_phone : ' (raqam o‘chirildi)'}`, sub: `${w.fixed_by || ''} · ${dmyhm(w.fixed_at)}` };
  if (w.status === 'cancelled') return { cls: 'bg-slate-100 text-slate-500', t: '✖️ Bekor qilingan', sub: `${w.fixed_by || ''} · ${dmyhm(w.fixed_at || w.updated_at)}` };
  if (w.status === 'open') return { cls: 'bg-sky-100 text-sky-800', t: '⏳ Menejerga yuborilmoqda', sub: 'bir necha daqiqada' };
  if (w.send_error) return { cls: 'bg-rose-100 text-rose-700', t: '⚠️ Yetmadi', sub: w.send_error };
  if (w.mgr_done_at) return { cls: 'bg-amber-100 text-amber-800', t: '🕐 Menejer “to‘g‘irladim” dedi', sub: `Edutizim sinxroni kutilmoqda · ${w.mgr_done_by || ''}` };
  const to = (w.sent_to || []).map(x => x.name).filter(Boolean).join(', ');
  return { cls: 'bg-indigo-100 text-indigo-800', t: w.fallback ? '📤 Top menejerga yuborildi' : '📤 Menejerda', sub: `${w.fallback ? 'mas’ul menejer botda yo‘q · ' : ''}${to}${to ? ' · ' : ''}${dmyhm(w.sent_at)}` };
}

// ---------- belgilar (ro'yxatlar va karta uchun) ----------
function chip(sid) {
  if (!W.list) return '';
  const o = openRows(sid);
  if (o.length) return ` <span class="px-1.5 py-0.5 rounded-md bg-slate-800 text-white text-[10px] font-black" title="${esc(o.map(w => `${WHICH[w.which]?.t} raqami xato — ${stateOf(w).t}`).join('; '))}">📵 ${o.map(w => WHICH[w.which]?.t).join(', ')} · menejerda</span>`;
  const f = fixedRecent(sid);
  return f ? ` <span class="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-black" title="${esc(`${WHICH[f.which]?.t}: ${f.new_phone || '—'}`)}">✅ raqam yangilandi</span>` : '';
}
function phoneChip(sid, k) {
  if (!W.list) return '';
  const o = openRow(sid, k);
  if (o) { const s = stateOf(o); return `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-black ${s.cls}" title="${esc(s.sub)}">📵 xato · ${esc(s.t.replace(/^\S+\s/, ''))}</span>`; }
  const f = fixedRecent(sid, k);
  return f ? `<span class="px-1.5 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 text-emerald-800" title="${esc(`${f.fixed_by || ''} · ${dmyhm(f.fixed_at)}`)}">✅ yangilandi${f.new_phone ? '' : ' (o‘chirildi)'}</span>` : '';
}
function badge() {
  const n = (W.list || []).filter(isOpen).length;
  return n ? ` <span class="ml-0.5 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px]">${n}</span>` : '';
}

// ---------- 📵 tanlash oynasi ----------
function close() { W.pick = null; document.getElementById('wp-modal')?.remove(); }
function modalHtml() {
  const p = W.pick, sid = p.id;
  const opt = k => {
    const ph = p.phones[k], o = openRow(sid, k), on = p.sel.has(k);
    if (!ph) return `<div class="flex items-center gap-2 p-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50 opacity-70"><span class="text-lg">${WHICH[k].ic}</span><div class="flex-1"><div class="text-xs font-black text-slate-500">${WHICH[k].t}${p.names[k] ? ' · ' + esc(p.names[k]) : ''}</div><div class="text-[11px] font-bold text-slate-400">Edutizim’da raqam kiritilmagan</div></div></div>`;
    if (o) { const s = stateOf(o); return `<div class="flex flex-wrap items-center gap-2 p-3 rounded-2xl border border-indigo-200 bg-indigo-50/60"><span class="text-lg">${WHICH[k].ic}</span><div class="flex-1 min-w-[150px]"><div class="text-xs font-black text-slate-800">${WHICH[k].t}${p.names[k] ? ' · ' + esc(p.names[k]) : ''}</div><div class="text-xs font-mono font-bold text-slate-600">${esc(ph)}</div><div class="mt-1"><span class="px-1.5 py-0.5 rounded-md text-[10px] font-black ${s.cls}">${esc(s.t)}</span> <span class="text-[10px] font-bold text-slate-400">${esc(s.sub)}</span></div></div>
      <button onclick="crmWrongPhone.resend(${o.id})" ${W.act[o.id] ? 'disabled' : ''} class="px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 text-indigo-700 text-[11px] font-black">📤 Qayta yuborish</button></div>`; }
    return `<button type="button" onclick="crmWrongPhone.toggle('${k}')" class="w-full text-left flex items-center gap-2 p-3 rounded-2xl border-2 ${on ? 'border-rose-500 bg-rose-50' : 'border-slate-200 bg-white'}">
      <span class="w-5 h-5 rounded-md border-2 grid place-items-center text-[12px] font-black ${on ? 'bg-rose-600 border-rose-600 text-white' : 'border-slate-300 text-transparent'}">✓</span>
      <span class="text-lg">${WHICH[k].ic}</span><div class="flex-1"><div class="text-xs font-black text-slate-800">${WHICH[k].t}${p.names[k] ? ' · ' + esc(p.names[k]) : ''}</div><div class="text-sm font-mono font-black ${on ? 'text-rose-700 line-through' : 'text-slate-700'}">${esc(ph)}</div></div></button>`;
  };
  const can = [...p.sel].length > 0;
  return `<div class="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl p-5">
    <div class="flex items-start justify-between gap-2"><div><h3 class="text-lg font-black">📵 Qaysi raqam xato?</h3>
      <div class="text-xs font-bold text-slate-500 mt-0.5">🎓 ${esc(nm(p.st.full_name))}${p.mgr ? ` · 👤 mas’ul: <b class="text-slate-700">${esc(p.mgr)}</b>` : ''}</div></div>
      <button onclick="crmWrongPhone.close()" class="w-8 h-8 rounded-xl bg-slate-100 font-black shrink-0">✕</button></div>
    <div class="space-y-2 mt-4">${['student', 'father', 'mother'].map(opt).join('')}</div>
    <div class="mt-4 text-[10px] font-black uppercase text-slate-500">Sabab (ixtiyoriy)</div>
    <div class="flex flex-wrap gap-1.5 mt-1">${REASONS.map((r, i) => `<button type="button" onclick="crmWrongPhone.reason(${i})" class="px-2.5 py-1 rounded-lg text-[11px] font-black border ${p.note === r ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}">${esc(r)}</button>`).join('')}</div>
    <textarea id="wp-note" oninput="crmWrongPhone.note(this.value)" maxlength="300" rows="2" placeholder="Izoh: masalan, “ota raqami boshqa odamniki”" class="mt-2 w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold">${esc(p.note)}</textarea>
    <div class="mt-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-500">📤 Belgilangan raqam mas’ul menejerga bot orqali <b>shaxsiy xabarda</b> boradi. Menejer Edutizim’da to‘g‘irlagach, bu yerda ✅ bo‘ladi. CRM Edutizim’ga hech narsa yozmaydi.</div>
    <div class="mt-4 flex justify-end gap-2">
      <button onclick="crmWrongPhone.close()" class="px-4 py-2.5 rounded-xl bg-slate-100 text-xs font-black">Bekor</button>
      <button onclick="crmWrongPhone.submit()" ${W.busy || !can ? 'disabled' : ''} class="px-4 py-2.5 rounded-xl text-white text-xs font-black ${can ? 'bg-rose-600' : 'bg-slate-300'}">${W.busy ? '⏳ Yuborilmoqda…' : '📤 Menejerga yuborish'}</button>
    </div></div>`;
}
function drawModal() {
  const el = document.getElementById('wp-modal'); if (!el || !W.pick) return;
  const ta = document.getElementById('wp-note'), pos = ta && document.activeElement === ta ? ta.selectionStart : null;
  el.innerHTML = modalHtml();
  if (pos != null) { const t = document.getElementById('wp-note'); t?.focus(); t?.setSelectionRange(pos, pos); }
}
async function open(id) {
  const sb = crm().sb; if (!sb) return;
  close();
  document.body.insertAdjacentHTML('beforeend', '<div id="wp-modal" class="fixed inset-0 z-[96] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onclick="if(event.target===this)crmWrongPhone.close()"><div class="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 text-center text-sm font-bold text-slate-400">⏳ Yuklanmoqda…</div></div>');
  const [st] = await Promise.all([sb.from('crm_edu_students').select('id,full_name,groups,data').eq('id', id).maybeSingle().then(r => r.data, () => null), load()]);
  if (!document.getElementById('wp-modal')) return;
  if (!st) { close(); return toast('O‘quvchi topilmadi', '⚠️'); }
  const d = st.data || {}, pa = d.parent || {}, m = d.moderator || {};
  W.pick = { id, st, sel: new Set(), note: '',
    phones: { student: String(d.phoneNumber || '').trim(), father: String(pa.fatherPhoneNumber || '').trim(), mother: String(pa.motherPhoneNumber || '').trim() },
    names: { student: '', father: pa.fatherName || '', mother: pa.motherName || '' },
    mgr: m.fullName || [m.firstName, m.lastName].filter(Boolean).join(' ') };
  const avail = Object.keys(WHICH).filter(k => W.pick.phones[k] && !openRow(id, k));
  if (avail.length === 1) W.pick.sel.add(avail[0]);
  drawModal();
}
async function submit() {
  const p = W.pick; if (!p || W.busy) return;
  const which = ['student', 'father', 'mother'].filter(k => p.sel.has(k) && !openRow(p.id, k));
  if (!which.length) return toast('Qaysi raqam xatoligini belgilang', '⚠️');
  W.busy = true; drawModal();
  const by = window.crmFinGame?.me ? crmFinGame.me() : (crm().profile?.full_name || '');
  const made = [], errs = [];
  for (const k of which) {
    const { data, error } = await crm().sb.from('crm_wrong_phones').insert({ student_id: p.id, which: k, phone: p.phones[k], note: p.note || null, by_name: by || null }).select('*').maybeSingle();
    if (error) errs.push(`${WHICH[k].t}: ${/duplicate|unique/i.test(error.message) ? 'allaqachon menejerda' : error.message}`);
    else if (data) made.push(data);
  }
  if (made.length) {
    W.list = [...made, ...(W.list || [])];
    // 📞 Qo'ng'iroqlar jurnali: "📵 Raqam xato" (KPI va "Bugungi ish"da bugun ishlangan bo'lib turadi)
    const d = p.st.data || {};
    const row = window.crmEduPay?.find?.(p.id) || { id: p.id, full_name: p.st.full_name, brId: String(d._branch?.id || ''), balance: Number(d.balance) || 0, lastPaid: d.lastPaidAt || null };
    const note = `${made.map(w => WHICH[w.which].t).join(', ')} raqami xato${p.note ? ' · ' + p.note : ''} → menejerga`;
    try { const rec = await window.crmEduDebt?.log?.(row, 'wrong', note); window.crmEduPay?.cardNote?.(p.id, { ic: '📞', c: 'text-sky-700', tx: `📵 ${note}`, by: rec?.by_name || by }); } catch { /* jurnal bo'lmasa ham yozuv saqlangan */ }
    const res = window.crmInvoke ? (await crmInvoke('bot-jobs', { action: 'wrongphone', ids: made.map(w => w.id) }).catch(() => ({})))?.data : null;
    applyRes(res);
    const ok = res?.ok ? (res.results || []).filter(r => r.ok) : [];
    if (!res?.ok) toast('📵 Saqlandi. Bot hozir javob bermadi — 10 daqiqa ichida menejerga avtomatik yuboriladi', '⏳');
    else if (ok.length === made.length) toast(ok.some(r => r.fallback) ? `📤 Mas’ul menejer botda yo‘q — top menejerga yuborildi (${[...new Set(ok.flatMap(r => r.to))].join(', ')})` : `📤 Menejerga yuborildi: ${[...new Set(ok.flatMap(r => r.to))].join(', ')}`, '✅');
    else toast(`⚠️ Saqlandi, lekin menejerga yetmadi: ${(res.results || []).find(r => !r.ok)?.error || 'bot'} — “📵 Xato raqamlar”dan qayta yuboring`, '⚠️');
  }
  if (errs.length) toast(errs.join(' · '), '⚠️');
  W.busy = false;
  if (made.length) close(); else drawModal();
  redraw(); window.crmEduPay?.cardRedraw?.();
}
// bot-jobs natijasi → ro'yxatni joyida yangilash (qayta yuklamasdan)
function applyRes(res) {
  if (!res?.ok) return;
  const now = new Date().toISOString();
  for (const r of res.results || []) {
    const w = (W.list || []).find(x => x.id === r.id); if (!w) continue;
    Object.assign(w, { status: 'sent', sent_at: now, fallback: r.fallback, send_error: r.error || null, sent_to: (r.to || []).map(name => ({ name })) });
  }
}

// ---------- 📵 Xato raqamlar tab ----------
function viewHtml() {
  if (!W.list) return '<div class="text-sm font-bold text-slate-500">⏳ Yuklanmoqda…</div>';
  const q = W.q.toLowerCase(), f = W.f, wk = Date.now() - 7 * 864e5;
  const all = W.list;
  const open = all.filter(isOpen), fixed7 = all.filter(w => w.status === 'fixed' && new Date(w.fixed_at).getTime() > wk);
  const bad = open.filter(w => w.status === 'sent' && w.send_error), wait = open.filter(w => w.mgr_done_at);
  const list = all.filter(w => (f === 'open' ? isOpen(w) : f === 'fixed' ? w.status === 'fixed' : true) && (!q || `${w.full_name} ${nm(w.full_name)} ${w.phone} ${w.groups} ${w.manager_name} ${w.new_phone || ''}`.toLowerCase().includes(q)));
  const G = new Map(); list.forEach(w => { const k = w.manager_name || '— mas’ul biriktirilmagan'; if (!G.has(k)) G.set(k, []); G.get(k).push(w); });
  const groups = [...G.entries()].sort((a, b) => b[1].filter(isOpen).length - a[1].filter(isOpen).length || b[1].length - a[1].length);
  const chipF = (k, l) => `<button onclick="crmWrongPhone.filter('${k}')" class="px-3 py-1.5 rounded-xl text-xs font-black border ${f === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}">${l}</button>`;
  const box = (v, l, c) => `<div class="p-3 rounded-2xl border ${c}"><div class="text-2xl font-black">${v}</div><div class="text-[10px] font-black uppercase opacity-80">${l}</div></div>`;
  const rowH = w => {
    const s = stateOf(w), busy = W.act[w.id];
    return `<div class="flex flex-wrap items-start gap-2 p-3 rounded-2xl border ${isOpen(w) ? (w.send_error ? 'border-rose-200 bg-rose-50/40' : 'border-slate-200 bg-white') : 'border-slate-100 bg-slate-50'}">
      <div class="flex-1 min-w-[220px]">
        <div class="flex flex-wrap items-center gap-1.5"><button onclick="crmEduPay.card('${esc(w.student_id)}')" class="font-black text-sm text-slate-900 hover:underline text-left">${esc(nm(w.full_name))}</button><span class="text-[10px] font-bold text-slate-400">${esc(brName(w.branch_id))}</span></div>
        <div class="text-[11px] font-bold text-slate-500">${esc(w.groups || 'guruhsiz')}</div>
        <div class="mt-1 text-xs font-bold"><span class="text-slate-600">${WHICH[w.which]?.ic} ${WHICH[w.which]?.t}:</span> <span class="font-mono ${w.status === 'fixed' ? 'line-through text-slate-400' : 'text-rose-700'}">${esc(w.phone)}</span>${w.status === 'fixed' && w.new_phone ? ` → <span class="font-mono text-emerald-700">${esc(w.new_phone)}</span>` : ''}</div>
        ${w.note ? `<div class="text-[11px] font-bold text-slate-600 mt-0.5">📝 ${esc(w.note)}</div>` : ''}
        <div class="text-[10px] font-bold text-slate-400 mt-0.5">💰 ${esc(w.by_name || '')} · ${dmyhm(w.created_at)}</div>
      </div>
      <div class="text-right">
        <span class="inline-block px-2 py-1 rounded-lg text-[11px] font-black ${s.cls}">${esc(s.t)}</span>
        <div class="text-[10px] font-bold text-slate-400 mt-0.5 max-w-[240px] ml-auto">${esc(s.sub)}</div>
        ${isOpen(w) ? `<div class="flex flex-wrap justify-end gap-1 mt-1.5">
          <button ${busy ? 'disabled' : ''} onclick="crmWrongPhone.resend(${w.id})" class="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-black">📤 Qayta yuborish</button>
          <button ${busy ? 'disabled' : ''} onclick="crmWrongPhone.fix(${w.id})" class="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-black">✅ To‘g‘irlandi</button>
          <button ${busy ? 'disabled' : ''} onclick="crmWrongPhone.cancel(${w.id})" class="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-black">✖️ Bekor</button></div>` : ''}
      </div></div>`;
  };
  return `<div class="flex items-start justify-between gap-3 flex-wrap">
      <div><h2 class="text-lg font-black text-slate-900">📵 Xato raqamlar</h2>
        <div class="text-[11px] font-bold text-slate-500 max-w-[620px]">Moliya belgilagan xato raqamlar mas’ul menejerga bot orqali shaxsiy xabarda yuboriladi. Menejer Edutizim’da to‘g‘irlagach avtomatik ✅ bo‘ladi (sinxron har soatda). Ish kunlari 10:00 da to‘g‘rilanmaganlar menejerga qayta eslatiladi.</div></div>
      <button onclick="crmWrongPhone.reload()" class="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-black">🔄 Yangilash</button>
    </div>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
      ${box(open.length, 'ochiq — to‘g‘rilanishi kerak', 'border-rose-200 bg-rose-50 text-rose-800')}
      ${box(wait.length, '🕐 menejer bajardi, tekshirilmoqda', 'border-amber-200 bg-amber-50 text-amber-800')}
      ${box(bad.length, '⚠️ menejerga yetmagan', 'border-slate-200 bg-slate-50 text-slate-700')}
      ${box(fixed7.length, '✅ 7 kunda to‘g‘rilandi', 'border-emerald-200 bg-emerald-50 text-emerald-800')}
    </div>
    <div class="flex flex-wrap items-center gap-2 mt-3">${chipF('open', `⏳ Ochiq · ${open.length}`)}${chipF('fixed', '✅ To‘g‘rilangan')}${chipF('all', 'Hammasi')}
      <input id="wp-q" value="${esc(W.q)}" oninput="crmWrongPhone.search(this.value)" placeholder="Ism / raqam / guruh / menejer" class="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white ml-auto min-w-0 w-full sm:w-auto"></div>
    <div class="mt-3 space-y-4">${groups.map(([mg, ws]) => `<div>
      <div class="flex items-center gap-2 mb-1.5"><span class="text-sm font-black text-slate-800">👤 ${esc(mg)}</span><span class="text-[11px] font-black text-slate-500">${ws.filter(isOpen).length} ochiq · ${ws.length} ta</span>${ws.some(w => isOpen(w) && w.fallback) ? '<span class="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">botga ulanmagan → top menejerga</span>' : ''}</div>
      <div class="space-y-2">${ws.slice(0, 200).map(rowH).join('')}</div></div>`).join('') || `<div class="py-10 text-center text-slate-400 font-bold">${f === 'open' ? '🎉 Ochiq xato raqam yo‘q' : 'Topilmadi'}</div>`}</div>`;
}

async function act(id, fn) {
  if (W.act[id]) return; W.act[id] = true; redraw(); drawModal();
  try { await fn(); } catch (e) { toast(String(e?.message || e), '⚠️'); }
  delete W.act[id]; redraw(); drawModal(); window.crmEduPay?.cardRedraw?.();
}
window.crmWrongPhone = {
  load, open, close, submit, viewHtml, chip, phoneChip, badge,
  openOf: sid => openRows(sid),
  toggle(k) { const p = W.pick; if (!p) return; p.sel.has(k) ? p.sel.delete(k) : p.sel.add(k); drawModal(); },
  reason(i) { const p = W.pick; if (!p) return; p.note = p.note === REASONS[i] ? '' : REASONS[i]; drawModal(); },
  note(v) { if (W.pick) W.pick.note = String(v || '').slice(0, 300); },
  filter(k) { W.f = k; redraw(); },
  search(v) { W.q = v; redraw(); const i = document.getElementById('wp-q'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } },
  async reload() { await load(true); redraw(); },
  resend: id => act(id, async () => {
    const res = (await crmInvoke('bot-jobs', { action: 'wrongphone', ids: [id], resend: true }))?.data;
    if (!res?.ok) throw new Error(res?.error || 'Bot javob bermadi');
    applyRes(res);
    const r = (res.results || [])[0];
    toast(r?.ok ? `📤 Qayta yuborildi: ${(r.to || []).join(', ')}` : `⚠️ Yetmadi: ${r?.error || 'bot'}`, r?.ok ? '✅' : '⚠️');
  }),
  fix: id => act(id, async () => {
    const w = (W.list || []).find(x => x.id === id); if (!w) return;
    const v = prompt(`✅ ${nm(w.full_name)} — ${WHICH[w.which]?.t} raqami to‘g‘irlandi.\nYangi raqam (ixtiyoriy):`, '');
    if (v === null) return;
    const { data, error } = await crm().sb.rpc('crm_wrong_phone_set', { p_id: id, p_status: 'fixed', p_new_phone: v.trim() || null });
    if (error) throw new Error(error.message);
    Object.assign(w, data || { status: 'fixed', fixed_at: new Date().toISOString(), new_phone: v.trim() || null });
    toast('✅ To‘g‘irlandi deb belgilandi', '✅');
  }),
  cancel: id => act(id, async () => {
    const w = (W.list || []).find(x => x.id === id); if (!w) return;
    if (!confirm(`${nm(w.full_name)} — ${WHICH[w.which]?.t} raqami bo‘yicha so‘rov bekor qilinsinmi?\n(Masalan, raqam aslida to‘g‘ri bo‘lib chiqsa)`)) return;
    const { data, error } = await crm().sb.rpc('crm_wrong_phone_set', { p_id: id, p_status: 'cancelled' });
    if (error) throw new Error(error.message);
    Object.assign(w, data || { status: 'cancelled' });
    toast('✖️ Bekor qilindi', '✅');
  })
};
