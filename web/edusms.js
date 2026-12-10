// =========================================================
// 📩 Ota-onaga shaxsiy SMS (CRM → 💰 Moliya)
//   Har biri qo'lda: matn ko'rinadi, tahrirlanadi, "Yuborish" bosilgandagina ketadi. Ommaviy yuborish YO'Q.
//   Server: edutizim-sync action 'debtSms' (1 o'quvchi, 20 soatda bir martadan ko'p emas), jurnal: crm_debt_sms
// =========================================================
const crm = () => window.crm || {};
const H = () => window.crmEduPay?.helpers || {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const som = n => Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ');
const S = window.__eduSms = window.__eduSms || { meta: {}, cur: null, busy: false, log: {} };
const plain = s => (window.crmPlainName ? (crmPlainName(s) || s) : String(s || '')).replace(/\s*\(.*?\)\s*/g, ' ').trim();
const first = s => plain(s).split(/\s+/)[0] || plain(s);
const dmy = d => { const x = new Date(d); return `${String(x.getDate()).padStart(2, '0')}.${String(x.getMonth() + 1).padStart(2, '0')}.${x.getFullYear()}`; };

const TPL = {
  debt: { ic: '💰', t: 'Qarz eslatmasi', make: r => `Hurmatli ota-ona! ${first(r.full_name)}ning Registan LC dagi o‘qish to‘lovi bo‘yicha qarzi ${som(-r.balance)} so‘m. Iltimos, to‘lovni amalga oshiring. Rahmat!` },
  soon: { ic: '🔔', t: 'Balans tugayapti', make: r => { const s = window.crmEduDebt?.soonOf?.(r.id); return `Hurmatli ota-ona! ${first(r.full_name)}ning Registan LC dagi balansi ${s?.zero_day ? dmy(s.zero_day) + ' kuni' : 'yaqin kunlarda'} tugaydi. Darslar uzilmasligi uchun to‘lovni oldindan amalga oshirishingizni so‘raymiz. Rahmat!`; } },
  promise: { ic: '🤝', t: 'Va’da eslatmasi', make: r => { const p = (window.__eduProm?.list || []).find(x => x.student_id === r.id && (x.status === 'pending' || x.status === 'broken')); return `Hurmatli ota-ona! ${first(r.full_name)} uchun to‘lovni ${p?.due_date ? dmy(p.due_date) : 'kelishilgan'} kuni amalga oshirishga va’da bergan edingiz${p?.amount ? ` (${som(p.amount)} so‘m)` : ''}. Eslatib qo‘yamiz. Rahmat!`; } }
};

async function meta(br) {
  if (S.meta[br]) return S.meta[br];
  const r = await H().call({ action: 'smsMeta', ...(br ? { branchId: br } : {}) });
  S.meta[br] = r?.ok ? r : { integrations: [], devices: [], error: r?.error };
  return S.meta[br];
}
async function loadLog(id) {
  const { data } = await crm().sb.from('crm_debt_sms').select('created_at,content,ok,error,by_name,target').eq('student_id', id).order('created_at', { ascending: false }).limit(3);
  S.log[id] = (data || []).filter(x => x && x.created_at && x.content);
}
function html() {
  const c = S.cur, r = c.row, m = c.meta, log = S.log[r.id];
  const recent = (log || []).find(x => x.ok && Date.now() - new Date(x.created_at).getTime() < 20 * 3600e3);
  const noInteg = m && !(m.integrations || []).length;
  return `<div class="bg-white w-full max-w-lg rounded-3xl shadow-2xl p-5">
    <div class="flex items-start justify-between gap-3"><div><div class="text-lg font-black text-slate-900">📩 Ota-onaga SMS</div>
      <div class="text-xs font-bold text-slate-500">${esc(plain(r.full_name))} · ${esc(r.groups || '')}</div>
      <div class="text-xs font-black ${r.balance < 0 ? 'text-rose-600' : 'text-emerald-700'} mt-0.5">Balans: ${som(r.balance)} so‘m</div></div>
      <button onclick="crmEduSms.close()" class="w-8 h-8 rounded-xl bg-slate-100 font-black">✕</button></div>
    <div class="flex flex-wrap gap-1.5 mt-3">${Object.entries(TPL).map(([k, t]) => `<button onclick="crmEduSms.tpl('${k}')" class="px-3 py-1.5 rounded-xl text-xs font-black border ${c.kind === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}">${t.ic} ${t.t}</button>`).join('')}</div>
    <textarea id="sms-text" oninput="crmEduSms.typed(this.value)" rows="5" maxlength="500" class="w-full mt-3 p-3 rounded-2xl border border-slate-300 text-sm font-bold">${esc(c.text)}</textarea>
    <div class="flex justify-between text-[10px] font-bold text-slate-400"><span>Ota-ona raqamiga ketadi (ota-ona raqami bo‘lmasa — o‘quvchiga)</span><span id="sms-len">${c.text.length}/500</span></div>
    ${log == null ? '<div class="text-[11px] font-bold text-slate-400 mt-2">⏳ SMS tarixi…</div>' : log.length ? `<div class="mt-2 rounded-xl bg-slate-50 p-2 space-y-1">${log.map(x => `<div class="text-[10px] font-bold ${x.ok ? 'text-slate-500' : 'text-rose-600'}">${x.ok ? '✓' : '✗'} ${new Date(x.created_at).toLocaleString('ru-RU').slice(0, 17)} · ${esc(x.by_name || '')}${x.ok ? '' : ' · ' + esc(x.error || '')} — ${esc(String(x.content).slice(0, 70))}…</div>`).join('')}</div>` : '<div class="text-[10px] font-bold text-slate-400 mt-2">Bu o‘quvchiga hali SMS yuborilmagan</div>'}
    ${recent ? '<div class="mt-2 text-[11px] font-black text-amber-700 bg-amber-50 rounded-xl p-2">⚠️ Oxirgi 20 soatda SMS yuborilgan — qayta yuborib bo‘lmaydi (ota-onani bezovta qilmaslik uchun)</div>' : ''}
    ${noInteg ? `<div class="mt-2 text-[11px] font-black text-rose-700 bg-rose-50 rounded-xl p-2">Edutizimda faol SMS integratsiyasi topilmadi${m.error ? ' — ' + esc(m.error) : ''}</div>` : ''}
    <button onclick="crmEduSms.send()" ${S.busy || recent || noInteg || !m ? 'disabled' : ''} class="mt-3 w-full py-3 rounded-2xl font-black text-white ${S.busy || recent || noInteg || !m ? 'opacity-40' : ''}" style="background:linear-gradient(135deg,#0ea5e9,#2563eb)">${S.busy ? '⏳ Yuborilmoqda…' : !m ? '⏳ SMS sozlamasi yuklanmoqda…' : '📩 Yuborish'}</button>
  </div>`;
}
function draw() {
  let el = document.getElementById('sms-modal');
  if (!S.cur) { el?.remove(); return; }
  if (!el) { document.body.insertAdjacentHTML('beforeend', '<div id="sms-modal" class="fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4" onclick="if(event.target===this)crmEduSms.close()"></div>'); el = document.getElementById('sms-modal'); }
  el.innerHTML = html();
}

window.crmEduSms = {
  async open(id, kind) {
    const r = window.crmEduPay?.find?.(id); if (!r) return;
    const k = kind || (window.crmEduDebt?.soonOf?.(id) && r.balance >= 0 ? 'soon' : (window.__eduProm?.list || []).some(x => x.student_id === id && (x.status === 'pending' || x.status === 'broken')) ? 'promise' : 'debt');
    S.cur = { row: r, kind: k, text: TPL[k].make(r), meta: S.meta[r.brId] || null };
    draw();
    loadLog(id).then(draw);
    if (!S.cur.meta) meta(r.brId).then(m => { if (S.cur?.row.id === id) { S.cur.meta = m; draw(); } });
  },
  tpl(k) { if (!S.cur) return; S.cur.kind = k; S.cur.text = TPL[k].make(S.cur.row); draw(); },
  typed(v) { if (!S.cur) return; S.cur.text = v; const l = document.getElementById('sms-len'); if (l) l.textContent = `${v.length}/500`; },
  close() { if (S.busy) return; S.cur = null; draw(); },
  async send() {
    const c = S.cur; if (!c || S.busy) return;
    const text = c.text.trim(); if (text.length < 10) return H().toast?.('Matn juda qisqa', '⚠️');
    if (!confirm(`${plain(c.row.full_name)} ota-onasiga SMS yuborilsinmi?\n\n${text}`)) return;
    S.busy = true; draw();
    const integ = c.meta?.integrations?.[0]?.id || null;
    const r = await H().call({ action: 'debtSms', studentId: c.row.id, content: text, kind: c.kind, integrationId: integ, ...(c.row.brId ? { branchId: c.row.brId } : {}), byName: window.crmFinGame?.me?.() || crm().profile?.full_name || '' });
    S.busy = false;
    if (r?.ok) { H().toast?.(`📩 SMS yuborildi${r.toStudent ? ' (ota-ona raqami yo‘q — o‘quvchiga)' : ''}`, '✅'); S.cur = null; draw(); S.log[c.row.id] = null; }
    else { H().toast?.(r?.error || (r?.errors || [])[0] || 'SMS yuborilmadi', '⚠️'); await loadLog(c.row.id); draw(); }
  }
};
