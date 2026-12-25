/* 1C uslubidagi hujjatlar: chiqim/kirim nakladnoy, akt sverka, tovar harakati, foyda va zarar.
   "Yana" bo'limida "📑 Hujjatlar" sifatida ochiladi. Chop etish va CSV (Excel) bilan ulashish mumkin. */
(function () {
  'use strict';
  var Q = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); };
  var money = function (n) { return Math.round(n || 0).toLocaleString('ru-RU'); };
  var qn = function (n) { return String(Math.round((n || 0) * 1000) / 1000).replace('.', ','); };
  var DAY = 864e5;
  var iso = function (t) { var d = new Date(t); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  var dts = function (t) { var d = new Date(t); return ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + d.getFullYear(); };
  var startOf = function (s) { return new Date(s + 'T00:00:00').getTime(); };
  var endOf = function (s) { return new Date(s + 'T23:59:59.999').getTime(); };

  /* ---------- hujjatlarni hisoblash (sof funksiyalar: testlanadi) ---------- */
  var D = {};
  D.chiqim = function (S, sale) {
    var rows = sale.items.map(function (i, k) { return [k + 1, i.n, i.u || 'dona', i.q, i.p, i.p * i.q]; });
    var gross = rows.reduce(function (a, r) { return a + r[5]; }, 0);
    return { title: 'Chiqim nakladnoy', no: String(sale.id).slice(-6).toUpperCase(), date: sale.t,
      info: [['Mijoz', ((S.customers || []).find(function (c) { return c.id == sale.cid; }) || {}).n || 'Chakana xaridor'], ["To'lov turi", { naqd: 'Naqd', karta: 'Karta', nasiya: 'Qarz' }[sale.pay] || sale.pay], ['Sotuvchi', sale.en || '']],
      head: ['№', 'Mahsulot', 'Birlik', 'Soni', 'Narx', 'Summa'], rows: rows,
      totals: [['Jami', gross]].concat(sale.disc ? [['Chegirma', -sale.disc]] : []).concat([["To'lash uchun", sale.sum]]) };
  };
  D.kirim = function (S, pur) {
    var sup = (S.suppliers || []).find(function (s) { return s.id == pur.sid; });
    var rows = pur.items.map(function (i, k) { return [k + 1, i.n, i.q, i.c, i.c * i.q]; });
    return { title: 'Kirim nakladnoy', no: String(pur.id).slice(-6).toUpperCase(), date: pur.t,
      info: [['Yetkazib beruvchi', sup ? sup.n : '—']], head: ['№', 'Mahsulot', 'Soni', 'Tannarx', 'Summa'], rows: rows,
      totals: [['Jami', pur.sum], ["To'langan", pur.paid], ['Qarz', pur.sum - pur.paid]] };
  };
  D.sverka = function (S, cid, from, to) {
    var c = (S.customers || []).find(function (x) { return x.id == cid; }); if (!c) return null;
    var ev = [];
    (S.sales || []).forEach(function (s) {
      if (s.cid != cid) return;
      if (s.pay === 'qarz') ev.push({ t: s.t, doc: "Qarz to'lovi", dr: 0, cr: s.paid || 0 });
      else if (s.pay === 'nasiya') ev.push(s.sum >= 0 ? { t: s.t, doc: 'Sotuv (qarzga)', dr: s.sum, cr: 0 } : { t: s.t, doc: 'Qaytarish', dr: 0, cr: -s.sum });
    });
    ev.sort(function (a, b) { return a.t - b.t; });
    var open = 0; ev.forEach(function (e) { if (e.t < from) open += e.dr - e.cr; });
    var bal = open, dr = 0, cr = 0, rows = [];
    ev.filter(function (e) { return e.t >= from && e.t <= to; }).forEach(function (e, k) { bal += e.dr - e.cr; dr += e.dr; cr += e.cr; rows.push([k + 1, dts(e.t), e.doc, e.dr || '', e.cr || '', bal]); });
    return { title: 'Solishtirma dalolatnoma (akt sverka)', no: '', date: Date.now(), period: dts(from) + ' – ' + dts(to),
      info: [['Mijoz', c.n], ['Telefon', c.t || '—'], ['Boshlang‘ich qoldiq', money(open) + " so'm"]],
      head: ['№', 'Sana', 'Hujjat', 'Qarz oshdi', "To'landi", 'Qoldiq'], rows: rows,
      totals: [['Qarz oshdi', dr], ["To'landi", cr], ['Yakuniy qoldiq (mijoz qarzi)', bal]], balance: bal, debt: c.d || 0 };
  };
  D.harakat = function (S, from, to) {
    var m = {};
    (S.products || []).forEach(function (p) { m[p.id] = { n: p.n, u: p.u || 'dona', kir: 0, chiq: 0, q: p.q, c: p.c || 0 }; });
    (S.purchases || []).forEach(function (r) { if (r.t >= from && r.t <= to) r.items.forEach(function (i) { if (m[i.id]) m[i.id].kir += i.q; }); });
    (S.sales || []).forEach(function (s) { if (s.pay !== 'qarz' && s.t >= from && s.t <= to) s.items.forEach(function (i) { if (m[i.id]) m[i.id].chiq += i.q; }); });
    var rows = [], k = 0, tot = 0, sum = 0;
    Object.keys(m).map(function (x) { return m[x]; }).sort(function (a, b) { return a.n.localeCompare(b.n); }).forEach(function (r) {
      k++; var v = r.q * r.c; tot += r.q; sum += v; rows.push([k, r.n, r.u, r.kir, r.chiq, r.q, v]);
    });
    return { title: 'Tovar harakati', no: '', date: Date.now(), period: dts(from) + ' – ' + dts(to), info: [],
      head: ['№', 'Mahsulot', 'Birlik', 'Kirim', 'Chiqim (sotuv)', 'Hozirgi qoldiq', 'Qoldiq qiymati (tannarx)'], rows: rows,
      totals: [['Ombor qiymati (tannarx)', sum]], note: 'Qoldiq — bugungi holat. Kirim — tovar qabuli, chiqim — sotuv (qaytarish ayriladi).' };
  };
  D.foyda = function (S, from, to) {
    var rev = 0, cogs = 0, disc = 0, n = 0, exp = 0;
    (S.sales || []).forEach(function (s) {
      if (s.pay === 'qarz' || s.t < from || s.t > to) return;
      rev += s.sum; disc += s.disc || 0; n++;
      s.items.forEach(function (i) { cogs += (i.c || 0) * i.q; });
    });
    (S.exp || []).forEach(function (e) { if (!e.sup && e.t >= from && e.t <= to) exp += e.a; });
    var gross = rev - cogs;
    return { title: 'Foyda va zarar hisoboti', no: '', date: Date.now(), period: dts(from) + ' – ' + dts(to), info: [['Cheklar soni', n]],
      head: ['Ko‘rsatkich', 'Summa'], rows: [['Sotuv tushumi (chegirmadan keyin)', rev], ['Sotilgan tovar tannarxi', -cogs], ['Yalpi foyda', gross], ['Xarajatlar', -exp], ['Sof foyda', gross - exp]],
      totals: [], net: gross - exp, gross: gross, rev: rev, cogs: cogs, exp: exp };
  };
  window.DokonDocs = D;

  /* ---------- HTML / chop etish ---------- */
  var numCol = function (h) { return /Soni|Narx|Summa|Tannarx|Qarz|To.landi|Qoldiq|Kirim|Chiqim|Ko.rsatkich/.test(h) && h !== 'Ko‘rsatkich'; };
  function docHtml(d, print) {
    var shop = (window.S && S.shop) || 'Do‘kon';
    var h = '<div class="dh-doc"><div class="dh-top"><b>' + esc(shop) + '</b><span>' + dts(d.date) + '</span></div>' +
      '<h1>' + esc(d.title) + (d.no ? ' № ' + esc(d.no) : '') + '</h1>' + (d.period ? '<div class="dh-per">Davr: ' + esc(d.period) + '</div>' : '') +
      (d.info.length ? '<table class="dh-info">' + d.info.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td><b>' + esc(r[1]) + '</b></td></tr>'; }).join('') + '</table>' : '') +
      '<table class="dh-t"><thead><tr>' + d.head.map(function (x) { return '<th' + (numCol(x) ? ' class="r"' : '') + '>' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      d.rows.map(function (r) { return '<tr>' + r.map(function (v, i) { var isN = typeof v === 'number' && i > 0 && numCol(d.head[i]) || (typeof v === 'number' && d.head.length === 2 && i === 1); return '<td' + (isN ? ' class="r"' : '') + '>' + (typeof v === 'number' ? (isN ? (/Soni|Kirim|Chiqim|qoldiq$/.test(d.head[i]) ? qn(v) : money(v)) : v) : esc(v)) + '</td>'; }).join('') + '</tr>'; }).join('') +
      (d.rows.length ? '' : '<tr><td colspan="' + d.head.length + '" style="text-align:center;color:#888">Ma’lumot yo‘q</td></tr>') + '</tbody></table>' +
      (d.totals && d.totals.length ? '<table class="dh-tot">' + d.totals.map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td class="r"><b>' + money(r[1]) + ' so‘m</b></td></tr>'; }).join('') + '</table>' : '') +
      (d.note ? '<p class="dh-note">' + esc(d.note) + '</p>' : '') +
      (d.title.indexOf('nakladnoy') >= 0 || d.balance != null ? '<div class="dh-sign"><span>Topshirdi: ____________</span><span>Qabul qildi: ____________</span></div>' : '') + '</div>';
    return h;
  }
  var CSSDOC = '.dh-doc{font:14px/1.4 Arial,sans-serif;color:#111;background:#fff;padding:18px;max-width:900px}.dh-top{display:flex;justify-content:space-between;color:#444}.dh-doc h1{font-size:20px;margin:10px 0 4px}.dh-per{color:#555;margin-bottom:8px}.dh-info{margin:8px 0}.dh-info td{padding:2px 14px 2px 0}.dh-t,.dh-tot{border-collapse:collapse;width:100%;margin-top:8px}.dh-t th,.dh-t td{border:1px solid #999;padding:5px 7px}.dh-t th{background:#eee;text-align:left}.r{text-align:right}.dh-tot{width:auto;margin-left:auto}.dh-tot td{padding:3px 0 3px 18px}.dh-note{color:#666;font-size:12px}.dh-sign{display:flex;justify-content:space-between;margin-top:34px}';
  function printDoc(d) {
    var html = '<html><head><meta charset="utf-8"><title>' + esc(d.title) + '</title><style>@page{margin:10mm}body{margin:0}' + CSSDOC + '</style></head><body>' + docHtml(d, true) + '</body></html>';
    try {
      var C = window.Capacitor;
      if (C && C.isNativePlatform && C.isNativePlatform()) { return C.registerPlugin('Dokon').printHtml({ html: html, name: d.title }); }
    } catch (e) { /* brauzer usuli */ }
    var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f); f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
    setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Chop etib bo‘lmadi'); } setTimeout(function () { f.remove(); }, 4000); }, 300);
  }
  function csvRows(d) {
    var r = [[d.title + (d.no ? ' № ' + d.no : '')], d.period ? ['Davr', d.period] : []].concat(d.info.map(function (x) { return [x[0], x[1]]; }), [d.head], d.rows, d.totals || []);
    return r;
  }

  /* ---------- sahifa ---------- */
  var H = { kind: '', from: iso(Date.now() - 29 * DAY), to: iso(Date.now()), cid: '', cur: null };
  window.H_ = H;
  var KINDS = [
    ['chiqim', '🧾', 'Chiqim nakladnoy', 'Sotuv bo‘yicha hujjat'],
    ['kirim', '📥', 'Kirim nakladnoy', 'Tovar qabuli bo‘yicha'],
    ['sverka', '🤝', 'Akt sverka', 'Mijoz bilan hisob-kitob'],
    ['harakat', '📦', 'Tovar harakati', 'Kirim, chiqim, qoldiq'],
    ['foyda', '📊', 'Foyda va zarar', 'Davr bo‘yicha natija']
  ];
  var body = function (h) { var e = Q('#dk-sub'); if (e) e.innerHTML = h; };
  var periodBar = function () {
    return '<div class="dk-row" style="margin-bottom:12px;align-items:center;flex-wrap:wrap"><label>Dan <input type="date" value="' + H.from + '" onchange="H_.from=this.value;dkDocGo()"></label><label>Gacha <input type="date" value="' + H.to + '" onchange="H_.to=this.value;dkDocGo()"></label></div>';
  };
  function menu() {
    H.kind = ''; H.cur = null;
    body('<div class="pan"><h2>📑 Hujjatlar</h2><p class="mut" style="margin:0 0 12px;font-size:13px">1C dagi kabi rasmiy hujjatlar: ko‘rish, chop etish va Excel (CSV) ga yuborish.</p><div class="dk-hub">' +
      KINDS.filter(function (k) { return k[0] !== 'foyda' || role() === 'Direktor'; }).map(function (k) { return '<button class="dk-hubc" onclick="dkDocOpen(\'' + k[0] + '\')"><i>' + k[1] + '</i><b>' + k[2] + '</b><small>' + k[3] + '</small></button>'; }).join('') + '</div></div>');
  }
  window.dkDocOpen = function (k) { H.kind = k; H.detail = false; dkDocGo(); };
  window.dkDocGo = function () {
    var k = H.kind; if (!k) return menu(); S.suppliers = S.suppliers || []; S.purchases = S.purchases || [];
    var h = '', d = null, from = startOf(H.from), to = endOf(H.to);
    if (k === 'chiqim') {
      var list = S.sales.filter(function (s) { return s.pay !== 'qarz' && !s.ret && s.t >= from && s.t <= to; }).slice().reverse().slice(0, 60);
      h += '<div class="pan"><h2>🧾 Chiqim nakladnoy</h2>' + periodBar() + (list.length ? list.map(function (s) {
        return '<div class="ln"><span>' + dts(s.t) + ' · ' + esc((s.items[0] || {}).n || '') + (s.items.length > 1 ? ' +' + (s.items.length - 1) : '') + '</span><b>' + money(s.sum) + '</b><button class="btn g" onclick="dkDocShow(\'chiqim\',\'' + s.id + '\')">Ochish</button></div>';
      }).join('') : '<p class="mut">Bu davrda savdo yo‘q.</p>') + '</div>';
    } else if (k === 'kirim') {
      var pl = S.purchases.filter(function (r) { return r.t >= from && r.t <= to; }).slice().reverse().slice(0, 60);
      h += '<div class="pan"><h2>📥 Kirim nakladnoy</h2>' + periodBar() + (pl.length ? pl.map(function (r) {
        var sp = S.suppliers.find(function (x) { return x.id == r.sid; });
        return '<div class="ln"><span>' + dts(r.t) + ' · ' + esc(sp ? sp.n : 'Yetkazib beruvchisiz') + '</span><b>' + money(r.sum) + '</b><button class="btn g" onclick="dkDocShow(\'kirim\',\'' + r.id + '\')">Ochish</button></div>';
      }).join('') : '<p class="mut">Bu davrda tovar qabuli yo‘q. “Yetkazib beruvchilar” bo‘limida tovar qabul qiling.</p>') + '</div>';
    } else if (k === 'sverka') {
      h += '<div class="pan"><h2>🤝 Akt sverka</h2>' + periodBar() + '<select onchange="H_.cid=this.value;dkDocGo()"><option value="">— Mijozni tanlang —</option>' +
        S.customers.map(function (c) { return '<option value="' + c.id + '"' + (H.cid == c.id ? ' selected' : '') + '>' + esc(c.n) + (c.d ? ' · ' + money(c.d) : '') + '</option>'; }).join('') + '</select></div>';
      if (H.cid) d = D.sverka(S, H.cid, from, to);
    } else if (k === 'harakat') {
      h += '<div class="pan"><h2>📦 Tovar harakati</h2>' + periodBar() + '</div>'; d = D.harakat(S, from, to);
    } else if (k === 'foyda') {
      h += '<div class="pan"><h2>📊 Foyda va zarar</h2>' + periodBar() + '</div>'; d = D.foyda(S, from, to);
    }
    if (d) h += docView(d);
    body(h);
  };
  function docView(d) {
    H.cur = d;
    return '<div class="pan" style="margin-top:12px"><div class="dk-row" style="margin-bottom:10px"><button class="dk-btn" onclick="dkDocPrint()">🖨 Chop etish</button><button class="dk-btn" onclick="dkDocCsv()">📤 Excel (CSV)</button></div>' +
      '<style>' + CSSDOC + '.dh-doc{max-width:none;border:1px solid var(--ln,#ddd);border-radius:10px;overflow-x:auto}.dh-t{min-width:520px}</style>' + docHtml(d) + '</div>';
  }
  window.dkDocShow = function (kind, id) {
    var d = kind === 'chiqim' ? (function () { var s = S.sales.find(function (x) { return x.id == id; }); return s && D.chiqim(S, s); })() : (function () { var r = S.purchases.find(function (x) { return x.id == id; }); return r && D.kirim(S, r); })();
    if (!d) return;
    H.detail = true; body(docView(d)); window.scrollTo(0, 0);
  };
  window.dkDocPrint = function () { if (H.cur) printDoc(H.cur); };
  window.dkDocCsv = function () { if (H.cur && window.dkShareCsv) dkShareCsv(H.cur.title.replace(/[^\wА-я]+/g, '-').toLowerCase() + '-' + iso(Date.now()) + '.csv', csvRows(H.cur)); };

  /* ---------- "Yana" bo'limiga va chap menyuga ulash ---------- */
  if (window.DK_SUB && window.VIEWS_) {
    window.DK_SUB.splice(5, 0, ['hujjat', '📑', 'Hujjatlar', 'Nakladnoy, akt sverka, foyda va zarar', ['Direktor', 'Kassir', 'Omborchi']]);
    window.VIEWS_.hujjat = function () { H.kind = ''; H.detail = false; menu(); };
    var od = window.dkSub;
    window.dkSub = function (k) {   /* "← Orqaga" hujjat ichida bir qadam orqaga qaytaradi */
      if (k === '' && window.dkSubCur && dkSubCur() === 'hujjat' && H.kind) { if (H.detail) { H.detail = false; dkDocGo(); } else { H.kind = ''; H.cur = null; menu(); } window.scrollTo(0, 0); return; }
      return od.apply(this, arguments);
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = D;
})();
