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
  const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const CSS = `<style id="bc-css">
.bc{margin:12px 0;border-radius:18px;overflow:hidden;background:#fff;color:#1f2937;text-shadow:none;box-shadow:0 10px 30px -12px rgba(15,23,42,.35),0 0 0 1px rgba(15,23,42,.06);font-family:inherit}
.bc-hd{display:flex;align-items:center;gap:10px;padding:12px 16px;background:linear-gradient(120deg,#0f172a,#312e81 60%,#6d28d9);color:#fff}
.bc-hd b{font-size:15px;letter-spacing:.2px}.bc-hd small{display:block;font-size:11px;opacity:.7;font-weight:500}
.bc-ic{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:rgba(255,255,255,.14);font-size:18px;flex:none}
.bc-vs{margin-left:auto;font-weight:900;font-size:12px;padding:4px 10px;border-radius:999px;background:linear-gradient(135deg,#f97316,#ef4444);box-shadow:0 0 0 3px rgba(255,255,255,.15)}
.bc-bd{padding:14px 14px 12px}
.bc-race{margin-bottom:12px}.bc-race .rw{display:flex;align-items:center;gap:8px;margin:5px 0;font-size:12px;font-weight:600}
.bc-race .nm{width:62px;flex:none}.bc-race .tr{flex:1;height:14px;border-radius:999px;background:#eef2f7;overflow:hidden}
.bc-race .fl{height:100%;border-radius:999px;transition:width .8s}.bc-race .vl{width:58px;text-align:right;flex:none;font-variant-numeric:tabular-nums}
.bc-pair{display:flex;flex-wrap:wrap;gap:12px}
.bc-sd{flex:1 1 240px;min-width:0;border-radius:14px;overflow:hidden;background:#f8fafc;box-shadow:0 0 0 1px rgba(15,23,42,.07)}
.bc-top{padding:12px 14px;color:#fff;position:relative}
.bc-top .t{display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:13.5px}
.bc-top .tg{font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.22)}
.bc-top .big{font-size:32px;font-weight:900;line-height:1.05;margin-top:6px;letter-spacing:-.5px}
.bc-top .sub{font-size:11.5px;opacity:.85}
.bc-g{background:linear-gradient(135deg,#fb923c,#f43f5e)}.bc-i{background:linear-gradient(135deg,#64748b,#334155)}
.bc-rows{padding:6px 12px 10px}
.bc-r{display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #eef2f7;font-size:12.5px}.bc-r:last-child{border-bottom:0}
.bc-r .l{flex:1;color:#475569;min-width:0}.bc-r .v{font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}.bc-r .v i{font-style:normal;font-weight:500;color:#94a3b8;margin-left:3px}
.bc-d{font-size:10.5px;font-weight:800;padding:2px 6px;border-radius:999px;white-space:nowrap}.bc-up{background:#dcfce7;color:#15803d}.bc-dn{background:#fee2e2;color:#b91c1c}
.bc-ft{display:flex;gap:10px;align-items:center;margin-top:12px;padding:10px 12px;border-radius:12px;font-weight:700;font-size:13px}
.bc-bad{background:linear-gradient(90deg,#fef2f2,#fff);color:#b91c1c;box-shadow:inset 4px 0 0 #ef4444}.bc-ok{background:linear-gradient(90deg,#f0fdf4,#fff);color:#15803d;box-shadow:inset 4px 0 0 #22c55e}
.bc-ft .e{font-size:22px}
.bc-note{font-size:10.5px;color:#94a3b8;margin-top:6px}
.bc-ai{margin-top:12px;border-radius:14px;padding:1.5px;background:linear-gradient(120deg,#6366f1,#a855f7,#ec4899)}
.bc-ai>div{border-radius:13px;background:linear-gradient(180deg,#faf5ff,#fff);padding:12px 14px}
.bc-ai .h{display:flex;align-items:center;gap:8px;font-weight:800;font-size:13.5px;color:#4c1d95}
.bc-ai .h span{font-size:11px;font-weight:500;color:#8b5cf6}.bc-ai .h a{margin-left:auto;font-size:11px;font-weight:600;color:#7c3aed;text-decoration:none;padding:3px 9px;border-radius:999px;background:#ede9fe}
.bc-ai .s{font-size:12.5px;color:#5b21b6;margin:6px 0 8px;font-style:italic}
.bc-tip{display:flex;gap:9px;align-items:flex-start;padding:7px 0;border-top:1px dashed #e9d5ff;font-size:12.5px;line-height:1.45}
.bc-tip b{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;color:#fff;background:linear-gradient(135deg,#8b5cf6,#ec4899)}
.bc-load{display:flex;gap:8px;align-items:center;font-size:12.5px;color:#7c3aed}.bc-load i{width:14px;height:14px;border-radius:50%;border:2px solid #ddd6fe;border-top-color:#7c3aed;animation:bcspin .8s linear infinite}
@keyframes bcspin{to{transform:rotate(360deg)}}
@media (max-width:480px){.bc-top .big{font-size:28px}.bc-bd{padding:12px 10px}}
</style>`;
  function aiHtml(kind) {
    loadAi(kind);
    const a = S.ai[kind], adm = window.crm?.role === 'admin';
    const rf = adm ? `<a href="javascript:void 0" onclick="crmBrCmp.refreshAi('${kind}')">↻ yangilash</a>` : '';
    let inner;
    if (!a) inner = `<div class="bc-load"><i></i> AI raqamlarni tahlil qilyapti…</div>`;
    else if (a.err) inner = `<div class="h">🤖 AI maslahat ${rf}</div><div class="s" style="font-style:normal;color:#64748b">Hozircha yo'q: ${esc(a.err)}</div>`;
    else {
      const t = a.at ? new Date(a.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '';
      inner = `<div class="h">✨ AI maslahat <span>${t}</span>${rf}</div>${a.summary ? `<div class="s">${esc(a.summary)}</div>` : ''}${(a.tips || []).map((x, i) => `<div class="bc-tip"><b>${i + 1}</b><div>${esc(x)}</div></div>`).join('')}`;
    }
    return `<div class="bc-ai"><div>${inner}</div></div>`;
  }
  function metrics(b0) {
    const b = { active: 0, new: 0, joined: 0, left: 0, debtors: 0, debt: 0, paidMonth: 0, paidToday: 0, ...b0 };
    return [
      ['👥', 'Faol o\'quvchi', b.active, null, 0],
      ['🆕', 'Yangi', b.new, null, 0],
      ['➕', '18-noy dan qo\'shilgan', '+' + b.joined, pct(b.joined, b.active), 1, '%'],
      ['➖', 'Ketgan', b.left, pct(b.left, b.active + b.left), -1, '%'],
      ['📈', 'Sof o\'sish', (b.joined - b.left > 0 ? '+' : '') + (b.joined - b.left), pct(b.joined - b.left, b.active), 1, '%', true],
      ['🔴', 'Qarzdor', b.debtors, pct(b.debtors, b.active), -1, '%'],
      ['💸', 'Jami qarz', fm(b.debt), null, 0],
      ['📊', 'O\'rtacha qarz', fm(b.debt / Math.max(1, b.debtors)), b.debt / Math.max(1, b.debtors), -1, 'k'],
      ['💳', 'Shu oy to\'lagan', b.paidMonth, pct(b.paidMonth, b.active), 1, '%'],
      ['✅', 'Bugun to\'lagan', b.paidToday, pct(b.paidToday, b.active), 1, '%', true]
    ];
  }
  function side(name, b, other, main, me) {
    const m = metrics(b), mo = metrics(other);
    const big = main === 'fin' ? `${f1(pct(b.debtors, b.active))}%` : `+${b.joined}`;
    const sub = main === 'fin' ? `qarzdorlar · ${b.debtors} / ${b.active}` : `18-noyabrdan beri · ${f1(pct(b.joined, b.active))}%`;
    const rows = m.map(([ic, l, v, c, dir, u, hidePct], k) => {
      let d = '';
      if (me && dir && c != null) {
        const diff = c - mo[k][3], good = dir > 0 ? diff >= 0 : diff <= 0;
        const txt = u === 'k' ? fm(Math.abs(diff)) : f1(Math.abs(diff)) + '%';
        d = Math.abs(diff) < 0.05 ? '' : `<span class="bc-d ${good ? 'bc-up' : 'bc-dn'}">${diff > 0 ? '▲' : '▼'} ${txt}</span>`;
      }
      return `<div class="bc-r"><span>${ic}</span><span class="l">${l}</span>${d}<span class="v">${v}${u === '%' && c != null && !hidePct ? `<i>${f1(c)}%</i>` : ''}</span></div>`;
    }).join('');
    return `<div class="bc-sd"><div class="bc-top ${me ? 'bc-g' : 'bc-i'}"><div class="t"><span>${me ? '🟠' : '🏛'} ${name}</span><span class="tg">${me ? 'BIZ' : 'TAQQOS'}</span></div><div class="big">${big}</div><div class="sub">${sub}</div></div><div class="bc-rows">${rows}</div></div>`;
  }
  function race(o, r, main) {
    const vo = main === 'fin' ? pct(o.debtors, o.active) : pct(o.joined, o.active), vr = main === 'fin' ? pct(r.debtors, r.active) : pct(r.joined, r.active);
    const mx = main === 'fin' ? 100 : Math.max(vo, vr, 1) * 1.15;
    const row = (n, v, bg) => `<div class="rw"><span class="nm">${n}</span><div class="tr"><div class="fl" style="width:${Math.min(100, v / mx * 100)}%;background:${bg}"></div></div><span class="vl">${f1(v)}%</span></div>`;
    return `<div class="bc-race">${row('Globus', vo, 'linear-gradient(90deg,#fb923c,#f43f5e)')}${row('Imperial', vr, 'linear-gradient(90deg,#94a3b8,#475569)')}</div>`;
  }
  function wrap(main, behind, title, sub, o, r, foot, extra) {
    if (!document.getElementById('bc-css')) document.head.insertAdjacentHTML('beforeend', CSS);
    return `<div class="bc brcmp"><div class="bc-hd"><div class="bc-ic">${main === 'fin' ? '💰' : '📞'}</div><div><b>${title}</b><small>${sub}</small></div><span class="bc-vs">⚔️ VS</span></div>
      <div class="bc-bd">${race(o, r, main)}<div class="bc-pair">${side('Globus', o, r, main, true)}${side('Imperial', r, o, main, false)}</div>
      <div class="bc-ft ${behind ? 'bc-bad' : 'bc-ok'}"><span class="e">${behind ? '🔥' : '🏆'}</span><span>${foot}</span></div>
      <div class="bc-note">Faqat umumiy raqamlar · Imperial o'quvchilari ro'yxatlarga qo'shilmaydi</div>${extra}</div></div>`;
  }
  function html(kind, cb) {
    load(cb, kind);
    const d = S.data; if (!d) return '';
    const o = d.branches[OUR], r = d.branches[RIV];
    if (kind === 'fin') {
      const po = pct(o.debtors, o.active), pr = pct(r.debtors, r.active), gap = po - pr;
      const need = Math.max(0, Math.ceil(o.debtors - pr / 100 * o.active));
      return wrap('fin', gap > 0, 'Qarzdorlar foizi', 'Kim kamroq qarzdor — o\'sha yutadi', o, r,
        gap > 0 ? `Imperialdan ${f1(gap)}% orqadamiz — tenglashish uchun yana ${need} ta qarzdorni yopish kerak` : `Imperialdan ${f1(-gap)}% oldindamiz — ushlab turing!`, aiHtml('fin'));
    }
    const go = pct(o.joined, o.active), gr = pct(r.joined, r.active);
    const needPct = Math.max(0, Math.ceil(gr / 100 * o.active - o.joined)), gapN = r.joined - o.joined;
    return wrap('call', go < gr, 'O\'quvchi o\'sishi', '18-noyabrdan beri yangi qo\'shilganlar', o, r,
      go < gr ? `Imperialdan ${gapN > 0 ? gapN + ' ta o\'quvchi / ' : ''}${f1(gr - go)}% orqadamiz — foizda tenglashish uchun yana +${needPct} ta o'quvchi kerak` : `Imperialdan ${f1(go - gr)}% oldindamiz!`, aiHtml('call'));
  }
  window.crmBrCmp = { html, load, data: () => S.data, refreshAi: k => { S.ai[k] = null; loadAi(k, true); S.cbs.forEach(f => { try { f(); } catch (e) {} }); } };
})();
