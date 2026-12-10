// Imperial filiali bilan FAQAT statistik taqqoslash (o'quvchilar ro'yxatlarga aralashmaydi)
(function () {
  const OUR = '668bda61c41ca0f9aa5e4b72', RIV = '62e3d02744add00a582f1c27', FROM = '2026-11-18';
  const S = { data: null, at: 0, busy: false, cbs: new Map(), ai: {}, aiBusy: {} };
  const pct = (a, b) => b ? a / b * 100 : 0;
  const f1 = n => (Math.round(n * 10) / 10).toFixed(1).replace('.0', '');
  const fm = n => Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ');
  function load(cb, kind) {
    if (cb) S.cbs.set(kind || 'x', cb);
    if (S.busy || Date.now() - S.at < 10 * 60000) return;
    const sb = window.crm?.sb; if (!sb) return;
    S.busy = true; S.at = Date.now();
    sb.rpc('crm_branch_compare', { p_from: FROM }).then(({ data }) => {
      S.busy = false; if (!data?.branches?.[OUR] || !data.branches[RIV]) return;
      S.data = data; S.cbs.forEach(f => { try { f(); } catch (e) {} });
    }, () => { S.busy = false; });
  }
  function loadAi(kind, force) {
    const sb = window.crm?.sb; if (!sb || S.aiBusy[kind] || (S.ai[kind] && !force)) return;
    S.aiBusy[kind] = true;
    sb.functions.invoke('call-ai', { body: { action: 'advise', kind, force: !!force } }).then(({ data }) => {
      S.aiBusy[kind] = false; S.ai[kind] = data?.ok ? data : { err: data?.error || 'AI javob bermadi' }; S.cbs.forEach(f => { try { f(); } catch (e) {} });
    }, e => { S.aiBusy[kind] = false; S.ai[kind] = { err: String(e?.message || e) }; S.cbs.forEach(f => { try { f(); } catch (e2) {} }); });
  }
  function aiHtml(kind) {
    loadAi(kind);
    const a = S.ai[kind], adm = window.crm?.role === 'admin';
    const rf = adm ? ` <a href="javascript:void 0" onclick="crmBrCmp.refreshAi('${kind}')" style="font-size:11px;font-weight:400">↻ yangilash</a>` : '';
    if (!a) return `<div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(99,102,241,.08);font-size:12.5px">🤖 AI tahlil qilyapti…</div>`;
    if (a.err) return `<div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(99,102,241,.08);font-size:12px;opacity:.8">🤖 AI maslahat hozircha yo'q: ${esc(a.err)}${rf}</div>`;
    const t = a.at ? new Date(a.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '';
    return `<div style="margin-top:8px;padding:9px 11px;border-radius:10px;background:rgba(99,102,241,.09);border:1px solid rgba(99,102,241,.3)"><div style="font-weight:700;font-size:13px">🤖 AI maslahat <span style="font-weight:400;font-size:11px;opacity:.65">${t}</span>${rf}</div>${a.summary ? `<div style="font-size:12.5px;margin:4px 0 2px;font-style:italic">${esc(a.summary)}</div>` : ''}<ol style="list-style:decimal;margin:4px 0 0 18px;padding:0;font-size:12.5px;line-height:1.45">${(a.tips || []).map(x => `<li style="margin:2px 0">${esc(x)}</li>`).join('')}</ol></div>`;
  }
  const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // Yonma-yon kartalar: chapda Globus, o'ngda Imperial
  function metrics(b0) {
    const b = { active: 0, new: 0, joined: 0, left: 0, debtors: 0, debt: 0, paidMonth: 0, paidToday: 0, ...b0 };
    return {
      active: [b.active, '', 0], fresh: [b.new, '', 0],
      joined: ['+' + b.joined, pct(b.joined, b.active), 1], left: ['−' + b.left, b.left, -1],
      net: [(b.joined - b.left >= 0 ? '+' : '') + (b.joined - b.left), b.joined - b.left, 1],
      debt: [b.debtors, pct(b.debtors, b.active), -1], sum: [fm(b.debt), '', 0], avg: [fm(b.debt / Math.max(1, b.debtors)), b.debt / Math.max(1, b.debtors), -1],
      month: [b.paidMonth, pct(b.paidMonth, b.active), 1], today: [b.paidToday, b.paidToday, 1]
    };
  }
  const LBL = { active: '👥 Faol', fresh: '🆕 Yangi', joined: '➕ 18-noy dan qo\'shilgan', left: '➖ Ketgan', net: '📈 Sof o\'sish', debt: '🔴 Qarzdor', sum: '💸 Jami qarz', avg: '📊 O\'rtacha qarz', month: '💳 Shu oy to\'lagan', today: '✅ Bugun to\'lagan' };
  const PCT = { joined: 1, debt: 1, month: 1 };
  function side(name, b, other, main, me) {
    const m = metrics(b), mo = metrics(other);
    const hv = main === 'fin' ? `${f1(pct(b.debtors, b.active))}%` : `+${b.joined}`;
    const hs = main === 'fin' ? 'qarzdorlar foizi' : `18-noy dan beri (${f1(pct(b.joined, b.active))}%)`;
    const hb = main === 'fin' ? pct(b.debtors, b.active) <= pct(other.debtors, other.active) : pct(b.joined, b.active) >= pct(other.joined, other.active);
    const hc = me ? (hb ? '#2f9e44' : '#e5484d') : 'inherit';
    const rows = Object.keys(LBL).map(k => {
      const [v, cmp, dir] = m[k]; let col = '';
      if (me && dir) { const a = typeof cmp === 'number' ? cmp : 0, c = mo[k][1]; col = (dir > 0 ? a >= c : a <= c) ? 'color:#2f9e44' : 'color:#e5484d'; }
      return `<div style="display:flex;justify-content:space-between;gap:6px;padding:3px 0;border-bottom:1px dashed rgba(127,127,127,.18);font-size:12px"><span style="opacity:.8">${LBL[k]}</span><b style="${col}">${v}${PCT[k] ? ` <span style="font-weight:400;opacity:.75">(${f1(cmp)}%)</span>` : ''}</b></div>`;
    }).join('');
    return `<div style="flex:1 1 230px;min-width:0;padding:10px 11px;border-radius:12px;background:rgba(127,127,127,.06);border:2px solid ${me ? hc : 'rgba(127,127,127,.3)'}">
      <div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:13.5px">${me ? '🟠' : '⚪️'} ${name}</b>${me ? '<span style="font-size:10.5px;padding:1px 7px;border-radius:9px;background:rgba(127,127,127,.15)">biz</span>' : '<span style="font-size:10.5px;opacity:.6">taqqos</span>'}</div>
      <div style="font-size:26px;font-weight:800;line-height:1.1;margin:4px 0 0;color:${hc}">${hv}</div><div style="font-size:11px;opacity:.7;margin-bottom:6px">${hs}</div>${rows}</div>`;
  }
  function pair(o, r, main) {
    return `<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:6px">${side('Globus', o, r, main, true)}${side('Imperial', r, o, main, false)}</div><div style="font-size:10.5px;opacity:.6;margin-top:4px">Faqat umumiy raqamlar · Imperial o'quvchilari ro'yxatlarga qo'shilmaydi</div>`;
  }
  function bar(lbl, v, max, txt, col) {
    return `<div style="display:flex;align-items:center;gap:8px;margin:4px 0;font-size:12.5px"><span style="width:66px;flex:none;font-weight:600">${lbl}</span><div style="flex:1;height:12px;background:rgba(127,127,127,.18);border-radius:6px;overflow:hidden"><div style="width:${Math.min(100, max ? v / max * 100 : 0)}%;height:100%;background:${col};border-radius:6px"></div></div><span style="flex:none;min-width:96px;text-align:right">${txt}</span></div>`;
  }
  function wrap(behind, title, body, foot, extra = '') {
    const c = behind ? '#e5484d' : '#2f9e44';
    return `<div class="brcmp" style="margin:10px 0;padding:10px 12px;border-radius:12px;border:1.5px solid ${c};background:${behind ? '#fff6f6' : '#f4fbf5'};color:#1f2937;text-shadow:none;box-shadow:0 2px 10px rgba(0,0,0,.12)"><div style="font-weight:700;margin-bottom:4px">${title}</div>${body}<div style="font-size:12.5px;margin-top:6px;font-weight:600;color:${c}">${foot}</div>${extra}</div>`;
  }
  function html(kind, cb) {
    load(cb, kind);
    const d = S.data; if (!d) return '';
    const o = d.branches[OUR], r = d.branches[RIV];
    if (kind === 'fin') {
      const po = pct(o.debtors, o.active), pr = pct(r.debtors, r.active), gap = po - pr;
      const need = Math.max(0, Math.ceil(o.debtors - pr / 100 * o.active));
      const body = pair(o, r, 'fin');
      return wrap(gap > 0, '🏢 Imperial bilan taqqos — qarzdorlar foizi', body,
        gap > 0 ? `🔴 Imperialdan ${f1(gap)}% orqadamiz — tenglashish uchun yana ${need} ta qarzdorni yopish kerak` : `🟢 Imperialdan ${f1(-gap)}% oldindamiz — ushlab turing!`, aiHtml('fin'));
    }
    const go = pct(o.joined, o.active), gr = pct(r.joined, r.active);
    const needPct = Math.max(0, Math.ceil(gr / 100 * o.active - o.joined)), gapN = r.joined - o.joined;
    const body = pair(o, r, 'call');
    return wrap(go < gr, '🏢 Imperial bilan taqqos — o\'quvchi o\'sishi', body,
      go < gr ? `🔴 Imperialdan ${gapN > 0 ? gapN + ' ta o\'quvchi' : ''}${gapN > 0 ? ' / ' : ''}${f1(gr - go)}% orqadamiz — foizda tenglashish uchun yana +${needPct} ta o'quvchi kerak` : `🟢 Imperialdan ${f1(go - gr)}% oldindamiz!`, aiHtml('call'));
  }
  window.crmBrCmp = { html, load, data: () => S.data, refreshAi: k => { S.ai[k] = null; loadAi(k, true); S.cbs.forEach(f => { try { f(); } catch (e) {} }); } };
})();
