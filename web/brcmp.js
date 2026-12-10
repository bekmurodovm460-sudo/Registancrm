// Imperial filiali bilan FAQAT statistik taqqoslash (o'quvchilar ro'yxatlarga aralashmaydi)
(function () {
  const OUR = '668bda61c41ca0f9aa5e4b72', RIV = '62e3d02744add00a582f1c27', FROM = '2026-11-18';
  const S = { data: null, at: 0, busy: false, cbs: new Set(), ai: {}, aiBusy: {} };
  const pct = (a, b) => b ? a / b * 100 : 0;
  const f1 = n => (Math.round(n * 10) / 10).toFixed(1).replace('.0', '');
  const fm = n => Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ');
  function load(cb) {
    if (cb) S.cbs.add(cb);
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
    return `<div style="margin-top:8px;padding:9px 11px;border-radius:10px;background:rgba(99,102,241,.09);border:1px solid rgba(99,102,241,.3)"><div style="font-weight:700;font-size:13px">🤖 AI maslahat <span style="font-weight:400;font-size:11px;opacity:.65">${t}</span>${rf}</div>${a.summary ? `<div style="font-size:12.5px;margin:4px 0 2px;font-style:italic">${esc(a.summary)}</div>` : ''}<ol style="margin:4px 0 0 18px;padding:0;font-size:12.5px;line-height:1.45">${(a.tips || []).map(x => `<li style="margin:2px 0">${esc(x)}</li>`).join('')}</ol></div>`;
  }
  const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function table(o, r, kind) {
    const rows = [
      ['👥 Faol o\'quvchi', o.active, r.active, 0],
      ['🆕 Yangi (holat)', o.new, r.new, 0],
      ['➕ 18-noy dan qo\'shilgan', o.joined, r.joined, 1, `${f1(pct(o.joined, o.active))}%`, `${f1(pct(r.joined, r.active))}%`],
      ['➖ 18-noy dan ketgan', o.left, r.left, -1],
      ['📈 Sof o\'sish', o.joined - o.left, r.joined - r.left, 1],
      ['🔴 Qarzdorlar', o.debtors, r.debtors, -1, `${f1(pct(o.debtors, o.active))}%`, `${f1(pct(r.debtors, r.active))}%`, pct(o.debtors, o.active) - pct(r.debtors, r.active)],
      ['💸 Jami qarz', fm(o.debt), fm(r.debt), 0],
      ['💳 Shu oy to\'lagan', o.paidMonth, r.paidMonth, 1, `${f1(pct(o.paidMonth, o.active))}%`, `${f1(pct(r.paidMonth, r.active))}%`],
      ['✅ Bugun to\'lagan', o.paidToday, r.paidToday, 1]
    ];
    const td = 'padding:3px 6px;border-bottom:1px solid rgba(127,127,127,.15)';
    return `<details open style="margin-top:6px"><summary style="cursor:pointer;font-size:12.5px;font-weight:600">📊 Umumiy statistika: Globus va Imperial</summary><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:4px"><tr style="opacity:.7"><th style="${td};text-align:left">Ko'rsatkich</th><th style="${td};text-align:right">Globus</th><th style="${td};text-align:right">Imperial</th></tr>${rows.map(([l, a, b, dir, pa, pb, dp]) => {
      let col = '';
      if (dir) { const va = pa != null ? parseFloat(pa) : +a, vb = pb != null ? parseFloat(pb) : +b; const good = dir > 0 ? va >= vb : va <= vb; col = good ? 'color:#2f9e44' : 'color:#e5484d'; }
      return `<tr><td style="${td}">${l}</td><td style="${td};text-align:right;font-weight:700;${col}">${a}${pa ? ` <span style="font-weight:400;opacity:.8">(${pa})</span>` : ''}</td><td style="${td};text-align:right">${b}${pb ? ` <span style="opacity:.7">(${pb})</span>` : ''}</td></tr>`;
    }).join('')}</table></div><div style="font-size:10.5px;opacity:.6;margin-top:3px">Faqat umumiy raqamlar · Imperial o'quvchilari ro'yxatlarga qo'shilmaydi</div></details>`;
  }
  function bar(lbl, v, max, txt, col) {
    return `<div style="display:flex;align-items:center;gap:8px;margin:4px 0;font-size:12.5px"><span style="width:66px;flex:none;font-weight:600">${lbl}</span><div style="flex:1;height:12px;background:rgba(127,127,127,.18);border-radius:6px;overflow:hidden"><div style="width:${Math.min(100, max ? v / max * 100 : 0)}%;height:100%;background:${col};border-radius:6px"></div></div><span style="flex:none;min-width:96px;text-align:right">${txt}</span></div>`;
  }
  function wrap(behind, title, body, foot, extra = '') {
    const c = behind ? '#e5484d' : '#2f9e44';
    return `<div class="brcmp" style="margin:10px 0;padding:10px 12px;border-radius:12px;border:1.5px solid ${c};background:${behind ? 'rgba(229,72,77,.07)' : 'rgba(47,158,68,.07)'}"><div style="font-weight:700;margin-bottom:4px">${title}</div>${body}<div style="font-size:12.5px;margin-top:6px;font-weight:600;color:${c}">${foot}</div>${extra}</div>`;
  }
  function html(kind, cb) {
    load(cb);
    const d = S.data; if (!d) return '';
    const o = d.branches[OUR], r = d.branches[RIV];
    if (kind === 'fin') {
      const po = pct(o.debtors, o.active), pr = pct(r.debtors, r.active), gap = po - pr;
      const need = Math.max(0, Math.ceil(o.debtors - pr / 100 * o.active));
      const body = bar('Globus', po, 100, `${f1(po)}% (${o.debtors}/${o.active})`, '#e5484d') + bar('Imperial', pr, 100, `${f1(pr)}% (${r.debtors}/${r.active})`, '#8e8e93')
        + `<div style="font-size:11.5px;opacity:.75">O'rtacha qarz: Globus ${fm(o.debt / Math.max(1, o.debtors))} · Imperial ${fm(r.debt / Math.max(1, r.debtors))} so'm</div>`;
      return wrap(gap > 0, '🏢 Imperial bilan taqqos — qarzdorlar foizi', body,
        gap > 0 ? `🔴 Imperialdan ${f1(gap)}% orqadamiz — tenglashish uchun yana ${need} ta qarzdorni yopish kerak` : `🟢 Imperialdan ${f1(-gap)}% oldindamiz — ushlab turing!`, table(o, r) + aiHtml('fin'));
    }
    const go = pct(o.joined, o.active), gr = pct(r.joined, r.active);
    const needPct = Math.max(0, Math.ceil(gr / 100 * o.active - o.joined)), gapN = r.joined - o.joined;
    const mx = Math.max(o.joined, r.joined, 1);
    const body = bar('Globus', o.joined, mx, `+${o.joined} (${f1(go)}%)`, '#e5484d') + bar('Imperial', r.joined, mx, `+${r.joined} (${f1(gr)}%)`, '#8e8e93')
      + `<div style="font-size:11.5px;opacity:.75">18-noyabrdan beri yangi qo'shilgan faol o'quvchilar · Faol: Globus ${o.active} · Imperial ${r.active}</div>`;
    return wrap(go < gr, '🏢 Imperial bilan taqqos — o\'quvchi o\'sishi', body,
      go < gr ? `🔴 Imperialdan ${gapN > 0 ? gapN + ' ta o\'quvchi' : ''}${gapN > 0 ? ' / ' : ''}${f1(gr - go)}% orqadamiz — foizda tenglashish uchun yana +${needPct} ta o'quvchi kerak` : `🟢 Imperialdan ${f1(go - gr)}% oldindamiz!`, table(o, r) + aiHtml('call'));
  }
  window.crmBrCmp = { html, load, data: () => S.data, refreshAi: k => { S.ai[k] = null; loadAi(k, true); S.cbs.forEach(f => { try { f(); } catch (e) {} }); } };
})();
