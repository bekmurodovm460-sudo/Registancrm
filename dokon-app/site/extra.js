/* Do'kon.uz — qo'shimcha bo'limlar ("🧰 Yana" tabi):
   yetkazib beruvchilar va tovar qabuli, qaytarish, inventarizatsiya, tahlil, bonus kartalar, ulgurji narx, filiallar */
(function () {
  'use strict';
  var Q = function (s) { return document.querySelector(s); };
  var rd = function (n) { return Math.round(n * 1000) / 1000; };
  var num = function (n) { return rd(n).toString().replace('.', ','); };
  var dt = function (t) { var d = new Date(t), p = function (x) { return String(x).padStart(2, '0'); }; return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };
  var ymd = function (t) { return iso(t); };
  var U = function (p) { return p.u && p.u !== 'dona' ? ' ' + p.u : ''; };
  var csvOut = function (name, rows) { if (window.dkShareCsv) dkShareCsv(name, rows); else toast('CSV faqat ilovada'); };
  var dayStart = function (n) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d.getTime(); };
  function ens() { S.suppliers = S.suppliers || []; S.purchases = S.purchases || []; S.inv = S.inv || []; S.transfers = S.transfers || []; S.loyal = S.loyal || { on: false, pct: 2 }; S.exp = S.exp || []; }
  ens();

  /* ---------- tab ro'yxatga qo'shish ---------- */
  for (var ti = TABS.length - 1; ti >= 0; ti--) if (TABS[ti][0] === 'pul' || TABS[ti][0] === 'xodim') TABS.splice(ti, 1);
  TABS.push(['yana', '🧰 Yana']);
  ['Direktor', 'Kassir', 'Sotuvchi', 'Omborchi'].forEach(function (r) { if (ROLES[r].indexOf('yana') < 0) ROLES[r].push('yana'); });
  var SUB = [
    ['@pul', '💰', 'Kassalar', 'Kunlik kassa, direktor kassasi', ['Direktor', 'Kassir']],
    ['@xodim', '👥', 'Xodimlar', 'Xodimlar, lavozim va PIN', ['Direktor']],
    ['xarid', '🚚', 'Yetkazib beruvchilar va tovar qabuli', 'Kirim, tannarx, qarzlarimiz', ['Direktor', 'Omborchi']],
    ['qayt', '↩️', 'Qaytarish', 'Sotilgan tovarni qaytarib olish', ['Direktor', 'Kassir', 'Sotuvchi']],
    ['inv', '🧮', 'Inventarizatsiya', 'Qoldiqni sanab tuzatish', ['Direktor', 'Omborchi']],
    ['tahlil', '📈', 'Tahlil hisobotlari', 'Foyda, sekin tovarlar, oylik', ['Direktor']],
    ['bonus', '🎁', 'Bonus kartalar', 'Mijozlarga bonus ballar', ['Direktor', 'Kassir']],
    ['filial', '🏬', 'Filiallar', 'Bir nechta do\'kon, ko\'chirish', ['Direktor']]
  ];
  var sub = '';
  window.DK_SUB = SUB; window.dkSubCur = function () { return sub; };
  var allowed = function (k) { if (k[0] === '@') return true; var s = SUB.find(function (x) { return x[0] === k; }); return s && s[4].indexOf(role()) >= 0; };
  var back = '<button class="dk-btn" onclick="dkSub(\'\')" style="margin-bottom:12px">← Orqaga</button>';
  window.dkSub = function (k) { sub = k; yana(); window.scrollTo(0, 0); };
  window.yana = function () {
    ens();
    var m = Q('#main'); if (sub && !allowed(sub)) sub = '';
    if (!sub) {
      m.innerHTML = '<h2 style="margin-bottom:12px">🧰 Qo\'shimcha bo\'limlar</h2><div class="dk-hub">' + SUB.filter(function (x) { return x[4].indexOf(role()) >= 0; }).map(function (x) {
        return '<button class="dk-hubc" onclick="' + (x[0][0] === '@' ? 'go(\'' + x[0].slice(1) + '\')' : 'dkSub(\'' + x[0] + '\')') + '"><i>' + x[1] + '</i><b>' + x[2] + '</b><small>' + x[3] + '</small></button>';
      }).join('') + '</div>';
      return;
    }
    m.innerHTML = back + '<div id="dk-sub"></div>';
    VIEWS[sub]();
  };
  var body = function (h) { Q('#dk-sub').innerHTML = h; };
  window.EXTRA_TABS = { yana: window.yana };

  /* ---------- mahsulot tanlash (umumiy) ---------- */
  var PK = {};
  function picker(key, cb) {
    PK[key] = cb;
    return '<input id="pk_' + key + '" class="dk-search" placeholder="🔍 Tovar nomi yoki shtrixkod" oninput="dkPkIn(\'' + key + '\')"><div id="pr_' + key + '" class="dk-pr"></div>';
  }
  window.dkPkIn = function (key) {
    var t = Q('#pk_' + key).value.trim().toLowerCase(), r = Q('#pr_' + key);
    if (!t) { r.innerHTML = ''; return; }
    var l = S.products.filter(function (p) { return p.n.toLowerCase().includes(t) || (p.b || '').includes(t) || (p.x || '').toLowerCase().includes(t); }).slice(0, 6);
    r.innerHTML = l.length ? l.map(function (p) { return '<button class="chip" onclick="dkPkSel(\'' + key + '\',\'' + p.id + '\')">' + (p.e || '') + ' ' + esc(p.n) + '</button>'; }).join('') : '<small class="mut">Topilmadi</small>';
  };
  window.dkPkSel = function (key, id) { PK[key](id); };

  var VIEWS = {};

  /* ================= 1. YETKAZIB BERUVCHILAR VA TOVAR QABULI ================= */
  var X = { sup: '', lines: [], paid: '', from: 'naqd', avg: true };
  VIEWS.xarid = function () {
    var total = X.lines.reduce(function (a, l) { return a + l.q * l.c; }, 0);
    var debt = S.suppliers.reduce(function (a, s) { return a + s.d; }, 0);
    body('<div class="cards dk3"><div class="card d"><span>Ularga qarzimiz</span><b>' + fm(debt) + '</b></div><div class="card"><span>Yetkazib beruvchilar</span><b>' + S.suppliers.length + ' ta</b></div><div class="card"><span>Qabullar</span><b>' + S.purchases.length + ' ta</b></div></div>' +
      '<div class="pan" style="margin-bottom:16px"><h2>🚚 Tovar qabul qilish</h2>' +
      '<select id="xs" onchange="X_.sup=this.value"><option value="">— Yetkazib beruvchisiz —</option>' + S.suppliers.map(function (s) { return '<option value="' + s.id + '" ' + (X.sup == s.id ? 'selected' : '') + '>' + esc(s.n) + '</option>'; }).join('') + '</select>' +
      '<div style="margin-top:8px">' + picker('x', function (id) { dkXAdd(id); }) + '</div>' +
      (X.lines.length ? X.lines.map(function (l, i) {
        var p = P(l.id); return '<div class="dk-line"><div><b>' + (p.e || '') + ' ' + esc(p.n) + '</b><small class="mut">hozir: ' + num(p.q) + U(p) + ', tannarx ' + fm(p.c) + '</small></div>' +
          '<input type="number" step="any" min="0" inputmode="decimal" value="' + l.q + '" onchange="dkXSet(' + i + ',\'q\',this.value)" placeholder="Soni"><input type="number" min="0" inputmode="decimal" value="' + l.c + '" onchange="dkXSet(' + i + ',\'c\',this.value)" placeholder="Narxi"><button class="qx" onclick="dkXDel(' + i + ')">✕</button></div>';
      }).join('') + '<div class="tot"><span>Jami</span><span>' + fm(total) + '</span></div>' +
        '<div class="dk-form"><div class="fl"><input id="xp" type="number" min="0" inputmode="decimal" placeholder="To\'langan summa (bo\'sh = hammasi)" value="' + esc(X.paid) + '" onchange="X_.paid=this.value"></div>' +
        '<div class="fl"><select onchange="X_.from=this.value"><option value="naqd" ' + (X.from == 'naqd' ? 'selected' : '') + '>Kassadan to\'landi</option><option value="boshqa" ' + (X.from == 'boshqa' ? 'selected' : '') + '>Boshqa (karta/bank)</option></select></div></div>' +
        '<label class="dk-chkl"><input type="checkbox" ' + (X.avg ? 'checked' : '') + ' onchange="X_.avg=this.checked"> Tannarxni o\'rtacha qilib yangilash</label>' +
        '<button class="btn" style="width:100%;margin-top:10px" onclick="dkXSave()">✅ Qabul qilish</button>' : '<p class="mut" style="margin:8px 0 0">Tovarni qidirib tanlang, so\'ng soni va xarid narxini yozing.</p>') + '</div>' +
      '<div class="pan" style="margin-bottom:16px"><h2>Yetkazib beruvchilar</h2><div class="dk-form"><div class="fl"><input id="sn2" placeholder="Nomi"></div><div class="fl"><input id="st2" placeholder="Telefon"></div><button class="btn g" style="grid-column:1/-1" onclick="dkSupAdd()">＋ Qo\'shish</button></div>' +
      S.suppliers.map(function (s) {
        return '<div class="ln" style="flex-wrap:wrap"><div><b>' + esc(s.n) + '</b><br><small class="mut">' + esc(s.t || '–') + '</small></div><div style="text-align:right"><b class="' + (s.d > 0 ? 'debt' : '') + '">' + fm(s.d) + '</b></div>' +
          (s.d > 0 ? '<div class="sm" style="width:100%"><input type="number" min="1" id="sp' + s.id + '" placeholder="To\'lov summasi"><button class="btn g" onclick="dkSupPay(\'' + s.id + '\')">To\'lash</button></div>' : '') + '</div>';
      }).join('') + '</div>' +
      '<div class="pan"><h2>So\'nggi qabullar</h2>' + (S.purchases.length ? S.purchases.slice(-15).reverse().map(function (r) {
        var s = S.suppliers.find(function (x) { return x.id == r.sid; });
        return '<div class="ln"><span>' + dt(r.t) + ' · ' + esc(s ? s.n : 'Yetkazib beruvchisiz') + '<br><small class="mut">' + r.items.map(function (i) { return esc(i.n) + ' ×' + num(i.q); }).join(', ') + '</small></span><b>' + fm(r.sum) + '</b></div>';
      }).join('') : '<p class="mut">Hali qabul yo\'q.</p>') + '</div>');
  };
  window.X_ = X;
  window.dkXAdd = function (id) { var p = P(id); if (!X.lines.some(function (l) { return l.id == id; })) X.lines.push({ id: id, q: 1, c: p.c || 0 }); VIEWS.xarid(); };
  window.dkXSet = function (i, k, v) { X.lines[i][k] = Math.max(0, parseFloat(v) || 0); VIEWS.xarid(); };
  window.dkXDel = function (i) { X.lines.splice(i, 1); VIEWS.xarid(); };
  window.dkSupAdd = function () { var n = Q('#sn2').value.trim(); if (!n) { toast('Nomini yozing'); return; } S.suppliers.push({ id: uid(), n: n, t: Q('#st2').value.trim(), d: 0 }); save(); VIEWS.xarid(); };
  window.dkSupPay = function (id) {
    var s = S.suppliers.find(function (x) { return x.id == id; }), v = +Q('#sp' + id).value;
    if (!(v > 0)) { toast('Summani yozing'); return; } v = Math.min(v, s.d);
    s.d -= v; S.exp.push({ id: uid(), t: Date.now(), n: 'Yetkazib beruvchiga: ' + s.n, a: v, sup: true }); save(); toast('To\'lov saqlandi'); VIEWS.xarid();
  };
  window.dkXSave = function () {
    var lines = X.lines.filter(function (l) { return l.q > 0; }); if (!lines.length) { toast('Soni va narxini yozing'); return; }
    var total = lines.reduce(function (a, l) { return a + l.q * l.c; }, 0), sup = S.suppliers.find(function (s) { return s.id == X.sup; });
    var paid = X.paid === '' || X.paid == null ? total : Math.min(total, Math.max(0, +X.paid || 0));
    if (!sup) paid = total;
    var items = lines.map(function (l) {
      var p = P(l.id), nq = p.q + l.q;
      if (X.avg && l.c > 0) p.c = Math.round(p.q > 0 ? (p.q * p.c + l.q * l.c) / nq : l.c);
      else if (l.c > 0) p.c = l.c;
      p.q = rd(nq); return { id: p.id, n: p.n, q: l.q, c: l.c };
    });
    S.purchases.push({ id: uid(), t: Date.now(), sid: sup ? sup.id : '', items: items, sum: total, paid: paid, from: X.from });
    if (sup && total > paid) sup.d += total - paid;
    if (paid > 0 && X.from === 'naqd') S.exp.push({ id: uid(), t: Date.now(), n: 'Tovar qabuli' + (sup ? ': ' + sup.n : ''), a: paid, sup: true });
    X.lines = []; X.paid = ''; save(); toast('Tovar qabul qilindi'); VIEWS.xarid();
  };

  /* ================= 2. QAYTARISH ================= */
  VIEWS.qayt = function () {
    var from = Date.now() - 60 * 864e5;
    var l = S.sales.filter(function (s) { return s.t >= from && s.pay !== 'qarz' && !s.ret && s.items.length && s.sum > 0; }).slice(-40).reverse();
    body('<div class="pan"><h2>↩️ Qaytarish</h2><p class="mut" style="margin:0 0 8px;font-size:13px">Oxirgi 60 kundagi savdolar. Qaytarilgan tovar omborga qaytadi, savdo va foyda hisobotdan kamayadi.</p>' +
      (l.length ? l.map(function (s) {
        var rq = s.rq || {}, done = s.items.every(function (i, k) { return (rq[k] || 0) >= i.q - 1e-9; });
        return '<div class="ln"><span>' + dt(s.t) + ' · ' + ({ naqd: 'naqd', karta: 'karta', nasiya: 'qarz' }[s.pay] || s.pay) + '<br><small class="mut">' + s.items.map(function (i) { return esc(i.n) + ' ×' + num(i.q); }).join(', ') + '</small></span><span class="sm"><b>' + fm(s.sum) + '</b>' +
          (done ? '<small class="mut">qaytarilgan</small>' : '<button class="btn g" onclick="dkRet(\'' + s.id + '\')">Qaytarish</button>') + '</span></div>';
      }).join('') : '<p class="mut">Savdo yo\'q.</p>') + '</div>');
  };
  window.dkRet = function (id) {
    var s = S.sales.find(function (x) { return x.id == id; }); if (!s) return; var rq = s.rq || {};
    $('#ov').innerHTML = '<div class="rc"><h2>Qaytarish</h2><p class="mut" style="margin:0 0 8px">' + dt(s.t) + '</p>' + s.items.map(function (i, k) {
      var max = rd(i.q - (rq[k] || 0)); return '<div class="ln"><span>' + esc(i.n) + '<br><small class="mut">' + fm(i.p) + ' · mavjud: ' + num(max) + '</small></span><input type="number" step="any" min="0" max="' + max + '" value="0" id="rq' + k + '" style="width:90px"></div>';
    }).join('') +
      (s.pay === 'nasiya' ? '<p class="mut" style="font-size:13px">Qarz bo\'yicha savdo: summa mijoz qarzidan ayriladi.</p>' : '<select id="rm" style="margin-top:8px"><option value="naqd">Naqd qaytariladi (kassadan)</option><option value="karta">Kartaga qaytariladi</option></select>') +
      '<button class="btn" style="width:100%;margin-top:12px" onclick="dkRetOk(\'' + id + '\')">Tasdiqlash</button><button class="btn g" style="width:100%;margin-top:8px" onclick="$(\'#ov\').style.display=\'none\'">Bekor qilish</button></div>';
    $('#ov').style.display = 'flex';
  };
  window.dkRetOk = function (id) {
    var s = S.sales.find(function (x) { return x.id == id; }); if (!s) return; s.rq = s.rq || {};
    var gross = s.items.reduce(function (a, i) { return a + i.p * i.q; }, 0), ratio = gross > 0 ? s.sum / gross : 1, items = [], refund = 0, grossRet = 0;
    s.items.forEach(function (i, k) {
      var q = rd(Math.min(Math.max(0, parseFloat(Q('#rq' + k).value) || 0), i.q - (s.rq[k] || 0))); if (!(q > 0)) return;
      items.push({ id: i.id, n: i.n, q: -q, p: i.p, c: i.c, u: i.u || '' }); grossRet += i.p * q; refund += Math.round(i.p * q * ratio); s.rq[k] = rd((s.rq[k] || 0) + q);
      var p = i.id && P(i.id); if (p) p.q = rd(p.q + q);
    });
    if (!items.length) { toast('Qaytariladigan sonni yozing'); return; }
    var m = Q('#rm') ? Q('#rm').value : 'nasiya';
    S.sales.push({ id: uid(), t: Date.now(), items: items, sum: -refund, en: empName(), emp: S.cur || '', disc: -(grossRet - refund), given: 0, pay: s.pay === 'nasiya' ? 'nasiya' : m, cid: s.cid || '', ret: true, of: s.id });
    if (s.pay === 'nasiya' && s.cid) { var c = S.customers.find(function (x) { return x.id == s.cid; }); if (c) { c.d = Math.max(0, c.d - refund); if (!c.d) c.due = ''; } }
    if (s.bc && s.bonus) { var bc = S.customers.find(function (x) { return x.id == s.bc; }); if (bc && s.bonus.earn) bc.b = Math.max(0, (bc.b || 0) - Math.round(s.bonus.earn * refund / Math.max(1, s.sum))); }
    save(); $('#ov').style.display = 'none'; toast('Qaytarildi: ' + fm(refund)); VIEWS.qayt();
  };

  /* ================= 3. INVENTARIZATSIYA ================= */
  var IV = { q: '', cat: '', vals: {} };
  VIEWS.inv = function () {
    var cats = Array.from(new Set(S.products.map(function (p) { return p.k; }).filter(Boolean)));
    var l = S.products.filter(function (p) { return (!IV.cat || p.k == IV.cat) && (!IV.q || p.n.toLowerCase().includes(IV.q.toLowerCase()) || (p.b || '').includes(IV.q)); });
    body('<div class="pan"><h2>🧮 Inventarizatsiya</h2><p class="mut" style="margin:0 0 8px;font-size:13px">Haqiqiy sanalgan sonni yozing. Faqat farq qilganlari tuzatiladi.</p>' +
      '<div class="dk-scanrow"><input id="iq" class="dk-search" placeholder="🔍 Nomi yoki shtrixkod" value="' + esc(IV.q) + '" onchange="IV_.q=this.value;VIEWS_.inv()"><button class="dk-btn" onclick="dkInvScan()">📷</button></div>' +
      '<div class="chips" style="margin:8px 0"><button class="chip ' + (!IV.cat ? 'on' : '') + '" onclick="IV_.cat=\'\';VIEWS_.inv()">Hammasi</button>' + cats.map(function (k) { return '<button class="chip ' + (IV.cat == k ? 'on' : '') + '" data-k="' + esc(k) + '" onclick="IV_.cat=this.dataset.k;VIEWS_.inv()">' + esc(k) + '</button>'; }).join('') + '</div>' +
      l.map(function (p) {
        var v = IV.vals[p.id];
        return '<div class="ln" id="ir' + p.id + '"><span>' + (p.e || '') + ' ' + esc(p.n) + '<br><small class="mut">tizimda: <b>' + num(p.q) + U(p) + '</b></small></span><span class="sm"><input type="number" step="any" min="0" inputmode="decimal" style="width:90px" placeholder="Sanalgan" value="' + (v === undefined ? '' : v) + '" oninput="dkInvIn(\'' + p.id + '\',this.value)"><small id="id' + p.id + '" class="' + (v !== undefined && v !== '' && rd(v - p.q) !== 0 ? (v < p.q ? 'debt' : 'gain') : 'mut') + '">' + invDiff(p, v) + '</small></span></div>';
      }).join('') + '<button class="btn" style="width:100%;margin-top:12px" onclick="dkInvSave()">💾 Qoldiqlarni tuzatish</button></div>' +
      '<div class="pan" style="margin-top:16px"><h2>Oldingi inventarizatsiyalar</h2>' + (S.inv.length ? S.inv.slice(-8).reverse().map(function (r) {
        return '<div class="ln"><span>' + dt(r.t) + ' · ' + esc(r.en || '') + '<br><small class="mut">' + r.rows.length + ' ta tovar tuzatildi</small></span><b class="' + (r.val < 0 ? 'debt' : 'gain') + '">' + (r.val >= 0 ? '+' : '') + fm(r.val) + '</b></div>';
      }).join('') : '<p class="mut">Hali yo\'q.</p>') + '</div>');
  };
  window.IV_ = IV; window.VIEWS_ = VIEWS;
  function invDiff(p, v) { if (v === undefined || v === '') return ''; var d = rd(v - p.q); return d === 0 ? '✓' : (d > 0 ? '+' : '') + num(d); }
  window.dkInvIn = function (id, v) {
    IV.vals[id] = v === '' ? undefined : parseFloat(v); var p = P(id), e = Q('#id' + id);
    if (e) { var x = IV.vals[id]; e.textContent = invDiff(p, x === undefined ? '' : x); e.className = x === undefined || rd(x - p.q) === 0 ? 'mut' : (x < p.q ? 'debt' : 'gain'); }
  };
  window.dkInvScan = async function () {
    if (!window.dkScanFill) { toast('Skaner faqat ilovada'); return; }
    await dkScanFill('#iq'); var v = Q('#iq').value.trim(); if (v) { IV.q = v; VIEWS.inv(); }
  };
  window.dkInvSave = function () {
    var rows = [], val = 0;
    S.products.forEach(function (p) {
      var v = IV.vals[p.id]; if (v === undefined || isNaN(v) || rd(v - p.q) === 0) return;
      rows.push({ id: p.id, n: p.n, was: p.q, now: rd(v), diff: rd(v - p.q) }); val += (v - p.q) * p.c; p.q = Math.max(0, rd(v));
    });
    if (!rows.length) { toast('Farq topilmadi'); return; }
    S.inv.push({ id: uid(), t: Date.now(), en: empName(), rows: rows, val: Math.round(val) }); IV.vals = {}; save();
    toast(rows.length + ' ta tovar tuzatildi: ' + (val >= 0 ? '+' : '') + fm(val)); VIEWS.inv();
  };

  /* ================= 4. TAHLIL ================= */
  var TA = { days: 30 };
  VIEWS.tahlil = function () {
    var from = dayStart(TA.days - 1), sales = S.sales.filter(function (s) { return s.t >= from && s.pay !== 'qarz'; });
    var by = {}, cat = {};
    sales.forEach(function (s) {
      var gross = s.items.reduce(function (a, i) { return a + i.p * i.q; }, 0), dk = gross ? (s.disc || 0) / gross : 0;
      s.items.forEach(function (i) {
        var k = i.id || ('~' + i.n), r = by[k] = by[k] || { n: i.n, q: 0, rev: 0, profit: 0, u: i.u }, rev = i.p * i.q * (1 - dk);
        r.q += i.q; r.rev += rev; r.profit += rev - i.c * i.q;
        var pr = i.id && P(i.id), ck = (pr && pr.k) || 'Boshqa'; cat[ck] = (cat[ck] || 0) + rev;
      });
    });
    var arr = Object.keys(by).map(function (k) { return by[k]; });
    var topP = arr.slice().sort(function (a, b) { return b.profit - a.profit; }).slice(0, 10), mx = Math.max.apply(null, topP.map(function (r) { return r.profit; }).concat([1]));
    var sold30 = {}; S.sales.filter(function (s) { return s.t >= dayStart(29) && s.pay !== 'qarz'; }).forEach(function (s) { s.items.forEach(function (i) { if (i.id) sold30[i.id] = (sold30[i.id] || 0) + i.q; }); });
    var dead = S.products.filter(function (p) { return p.q > 0 && !(sold30[p.id] > 0); }).sort(function (a, b) { return b.q * b.c - a.q * a.c; }).slice(0, 10), deadVal = S.products.filter(function (p) { return p.q > 0 && !(sold30[p.id] > 0); }).reduce(function (a, p) { return a + p.q * p.c; }, 0);
    var cats = Object.keys(cat).map(function (k) { return [k, cat[k]]; }).sort(function (a, b) { return b[1] - a[1]; }), ctot = cats.reduce(function (a, c) { return a + c[1]; }, 0) || 1;
    var months = [], now = new Date();
    for (var i = 11; i >= 0; i--) { var d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ k: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), rev: 0, profit: 0, n: 0, ex: 0 }); }
    S.sales.forEach(function (s) {
      if (s.pay === 'qarz') return; var m = months.find(function (x) { return x.k === ymd(s.t).slice(0, 7); }); if (!m) return;
      m.rev += s.sum; if (!s.ret) m.n++; s.items.forEach(function (i) { m.profit += (i.p - i.c) * i.q; }); m.profit -= (s.disc || 0);
    });
    S.exp.forEach(function (e) { if (e.sup) return; var m = months.find(function (x) { return x.k === ymd(e.t).slice(0, 7); }); if (m) m.ex += e.a; });
    var mmx = Math.max.apply(null, months.map(function (m) { return m.rev; }).concat([1]));
    var tot = sales.reduce(function (a, s) { return a + s.sum; }, 0), totP = arr.reduce(function (a, r) { return a + r.profit; }, 0);
    body('<div class="sm" style="justify-content:space-between;flex-wrap:wrap;margin-bottom:12px"><h2 style="margin:0">📈 Tahlil</h2><div class="seg" style="grid-template-columns:repeat(3,auto);margin:0">' + [[30, '30 kun'], [90, '90 kun'], [365, 'Yil']].map(function (x) { return '<button class="' + (TA.days == x[0] ? 'on' : '') + '" onclick="TA_.days=' + x[0] + ';VIEWS_.tahlil()">' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="cards dk3"><div class="card p"><span>Savdo</span><b>' + fm(tot) + '</b></div><div class="card"><span>Foyda</span><b>' + fm(totP) + '</b></div><div class="card"><span>Foyda %</span><b>' + (tot > 0 ? Math.round(totP / tot * 100) : 0) + '%</b></div></div>' +
      '<div class="pan" style="margin-bottom:16px"><h2>🏆 Eng ko\'p foyda keltirgan tovarlar</h2>' + (topP.length ? topP.map(function (r) { return '<div class="dk-bar"><div class="dk-bl"><span>' + esc(r.n) + '</span><b>' + fm(r.profit) + '</b></div><div class="dk-bt"><i style="width:' + Math.max(2, Math.max(0, r.profit) / mx * 100) + '%"></i></div><small class="mut">' + num(r.q) + ' ta · savdo ' + fm(r.rev) + ' · ' + (r.rev > 0 ? Math.round(r.profit / r.rev * 100) : 0) + '%</small></div>'; }).join('') : '<p class="mut">Savdo yo\'q.</p>') + '</div>' +
      '<div class="pan" style="margin-bottom:16px"><h2>🐌 Sekin sotiladigan tovarlar</h2><p class="mut" style="margin:0 0 8px;font-size:13px">So\'nggi 30 kunda sotilmagan, omborda yotgan pul: <b>' + fm(deadVal) + '</b></p>' + (dead.length ? dead.map(function (p) { return '<div class="ln"><span>' + (p.e || '') + ' ' + esc(p.n) + '<br><small class="mut">' + num(p.q) + U(p) + '</small></span><b>' + fm(p.q * p.c) + '</b></div>'; }).join('') : '<p class="mut">Hammasi sotilyapti 👍</p>') + '</div>' +
      '<div class="pan" style="margin-bottom:16px"><h2>🗂 Kategoriya bo\'yicha savdo</h2>' + (cats.length ? cats.map(function (c) { return '<div class="dk-bar"><div class="dk-bl"><span>' + esc(c[0]) + '</span><b>' + fm(c[1]) + ' · ' + Math.round(c[1] / ctot * 100) + '%</b></div><div class="dk-bt"><i style="width:' + Math.max(2, c[1] / ctot * 100) + '%"></i></div></div>'; }).join('') : '<p class="mut">Savdo yo\'q.</p>') + '</div>' +
      '<div class="pan"><h2>📅 Oylik hisobot (12 oy)</h2>' + months.slice().reverse().map(function (m) { return '<div class="dk-bar"><div class="dk-bl"><span>' + m.k + '</span><b>' + fm(m.rev) + '</b></div><div class="dk-bt"><i style="width:' + (m.rev > 0 ? Math.max(2, m.rev / mmx * 100) : 0) + '%"></i></div><small class="mut">Foyda ' + fm(m.profit) + ' · ' + m.n + ' ta chek · xarajat ' + fm(m.ex) + '</small></div>'; }).join('') +
      '<div class="dk-row"><button class="dk-btn" onclick="dkTaCsv()">📤 CSV (oylik)</button></div></div>');
    window._taMonths = months;
  };
  window.TA_ = TA;
  window.dkTaCsv = function () {
    var rows = [['Oy', 'Savdo', 'Foyda', 'Cheklar', 'Xarajat']]; (window._taMonths || []).forEach(function (m) { rows.push([m.k, m.rev, Math.round(m.profit), m.n, m.ex]); });
    csvOut('oylik-hisobot-' + iso(Date.now()) + '.csv', rows);
  };

  /* ================= 5. ULGURJI NARX + BONUS KARTALAR (kassada) ================= */
  var bcust = '', buse = false;
  var origCartV = window.cartV;
  window.cartV = function () {
    ens();
    var c = bcust && S.customers.find(function (x) { return x.id == bcust; });
    if (buse && c && S.loyal.on) disc = Math.min(c.b || 0, sum());
    origCartV.apply(this, arguments);
    var box = Q('#cart'); if (!box) return;
    var hasW = S.products.some(function (p) { return p.w > 0; }), h = '';
    if (hasW) h += '<div class="seg" style="grid-template-columns:1fr 1fr;margin:6px 0 8px"><button class="' + (priceMode == 'chakana' ? 'on' : '') + '" onclick="dkPM(\'chakana\')">Chakana</button><button class="' + (priceMode == 'ulgurji' ? 'on' : '') + '" onclick="dkPM(\'ulgurji\')">Ulgurji</button></div>';
    if (S.loyal.on) {
      h += '<select onchange="dkBC(this.value)" style="margin-bottom:6px"><option value="">👤 Bonus kartasi: mijozni tanlang</option>' + S.customers.map(function (x) { return '<option value="' + x.id + '" ' + (bcust == x.id ? 'selected' : '') + '>' + esc(x.n) + ' · ' + fm(x.b || 0) + ' bonus</option>'; }).join('') + '</select>';
      if (c && (c.b || 0) > 0) h += '<label class="dk-chkl" style="margin:0 0 6px"><input type="checkbox" ' + (buse ? 'checked' : '') + ' onchange="dkBU(this.checked)"> Bonusdan foydalanish (' + fm(c.b) + ')</label>';
    }
    if (h) { var hd = box.querySelector('h2'); var d = document.createElement('div'); d.innerHTML = h; if (hd) hd.insertAdjacentElement('afterend', d); }
  };
  window.dkPM = function (m) { priceMode = m; cartV(); grid(); };
  window.dkBC = function (v) { bcust = v; buse = false; cartV(); };
  window.dkBU = function (v) { buse = v; if (!v) disc = 0; cartV(); };
  var origCheckout = window.checkout;
  window.checkout = function () {
    ens(); var n0 = S.sales.length, c = bcust && S.customers.find(function (x) { return x.id == bcust; }), used = buse && c ? Math.min(c.b || 0, disc) : 0, wasPay = pay;
    var r = origCheckout.apply(this, arguments);
    if (S.sales.length > n0 && S.loyal.on) {
      var s = S.sales[S.sales.length - 1];
      var cc = c || (wasPay == 'nasiya' ? S.customers.find(function (x) { return x.id == s.cid; }) : null);
      if (cc) {
        var earn = wasPay == 'nasiya' ? 0 : Math.floor(s.sum * (S.loyal.pct || 0) / 100);
        cc.b = Math.max(0, (cc.b || 0) - used) + earn; s.bc = cc.id; s.bonus = { used: used, earn: earn, bal: cc.b };
        save();
      }
      bcust = ''; buse = false;
    }
    return r;
  };
  wrapAfter('showChek', function (s) {
    if (!s || !s.bonus) return; var rc = Q('#ov .rc'); if (!rc) return;
    var p = document.createElement('p'); p.className = 'mut'; p.style.margin = '4px 0';
    p.textContent = '🎁 Bonus: ' + (s.bonus.used ? '−' + fm(s.bonus.used) + ' ' : '') + (s.bonus.earn ? '+' + fm(s.bonus.earn) + ' ' : '') + '· qoldi ' + fm(s.bonus.bal);
    var t = rc.querySelector('.tot'); if (t) t.insertAdjacentElement('afterend', p);
  });
  function wrapAfter(name, fn) { var o = window[name]; window[name] = function () { var r = o.apply(this, arguments); try { fn.apply(this, arguments); } catch (e) { console.error(e); } return r; }; }

  VIEWS.bonus = function () {
    var tot = S.customers.reduce(function (a, c) { return a + (c.b || 0); }, 0);
    body('<div class="pan" style="margin-bottom:16px"><h2>🎁 Bonus kartalar</h2><div class="ln"><span>Bonus tizimi yoqilgan</span><input class="dk-chk" type="checkbox" ' + (S.loyal.on ? 'checked' : '') + ' onchange="dkLoy(\'on\',this.checked)"></div>' +
      '<div class="ln"><span>Har savdodan bonus (%)</span><input type="number" min="0" max="50" step="0.5" value="' + S.loyal.pct + '" style="width:90px" onchange="dkLoy(\'pct\',+this.value)"></div>' +
      '<p class="mut" style="margin:8px 0 0;font-size:13px">Kassada mijozni tanlang: sotuvdan bonus yig\'iladi, keyingi xaridda bonus bilan to\'lash mumkin (1 bonus = 1 so\'m). Qarzga savdolarda bonus yig\'ilmaydi.</p></div>' +
      '<div class="pan"><h2>Mijozlar (jami bonus: ' + fm(tot) + ')</h2>' + (S.customers.length ? S.customers.map(function (c) {
        return '<div class="ln" style="flex-wrap:wrap"><span><b>' + esc(c.n) + '</b><br><small class="mut">' + esc(c.t || '–') + '</small></span><b>' + fm(c.b || 0) + '</b><div class="sm" style="width:100%"><input type="number" id="bn' + c.id + '" placeholder="± bonus (masalan -5000)"><button class="btn g" onclick="dkBAdj(\'' + c.id + '\')">O\'zgartirish</button></div></div>';
      }).join('') : '<p class="mut">Mijoz yo\'q. “Qarz daftari” bo\'limida mijoz qo\'shing.</p>') + '</div>');
  };
  window.dkLoy = function (k, v) { S.loyal[k] = v; save(); toast('Saqlandi'); };
  window.dkBAdj = function (id) { var c = S.customers.find(function (x) { return x.id == id; }), v = +Q('#bn' + id).value; if (!v) { toast('Summani yozing'); return; } c.b = Math.max(0, (c.b || 0) + v); save(); VIEWS.bonus(); };

  /* ================= 6. FILIALLAR ================= */
  function branches() { try { var b = JSON.parse(localStorage.getItem('dokon-branches') || 'null'); if (b && b.length) return b; } catch (e) {} return [{ id: 'main', n: 'Asosiy', k: 'savdo1' }]; }
  function setBranches(b) { localStorage.setItem('dokon-branches', JSON.stringify(b)); }
  function loadB(k) { if (k === SKEY) return S; try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  var curB = function () { return branches().find(function (b) { return b.k === SKEY; }) || branches()[0]; };
  VIEWS.filial = function () {
    var bs = branches(), cur = curB(), from30 = dayStart(29), td = dayStart(0);
    var rows = bs.map(function (b) {
      var st = loadB(b.k) || {}, sales = (st.sales || []).filter(function (s) { return s.pay !== 'qarz'; });
      var f = function (from) { var rev = 0, pr = 0; sales.filter(function (s) { return s.t >= from; }).forEach(function (s) { rev += s.sum; s.items.forEach(function (i) { pr += (i.p - i.c) * i.q; }); pr -= s.disc || 0; }); return [rev, pr]; };
      return { b: b, today: f(td), m: f(from30), debt: (st.customers || []).reduce(function (a, c) { return a + c.d; }, 0), stock: (st.products || []).reduce(function (a, p) { return a + p.c * p.q; }, 0) };
    });
    var T = function (i, k) { return rows.reduce(function (a, r) { return a + (k == 'today' ? r.today[i] : r.m[i]); }, 0); };
    body('<div class="pan" style="margin-bottom:16px"><h2>🏬 Filiallar</h2><p class="mut" style="margin:0 0 8px;font-size:13px">Hozirgi: <b>' + esc(cur.n) + '</b>. Har filialning o\'z ombori, savdosi va xodimlari bor; ma\'lumot shu telefonda saqlanadi.</p>' +
      bs.map(function (b) { return '<div class="ln"><span>' + (b.k === SKEY ? '✅ ' : '') + '<b>' + esc(b.n) + '</b></span><span class="sm">' + (b.k !== SKEY ? '<button class="btn g" onclick="dkBrGo(\'' + b.id + '\')">Ochish</button>' : '') + (b.id !== 'main' ? '<button class="btn g" onclick="dkBrDel(\'' + b.id + '\',this)">O\'chirish</button>' : '') + '</span></div>'; }).join('') +
      '<div class="dk-form" style="margin-top:10px"><div class="fl" style="grid-column:1/-1"><input id="bn" placeholder="Yangi filial nomi"></div><label class="dk-chkl" style="grid-column:1/-1;margin:0"><input id="bcp" type="checkbox" checked> Tovar ro\'yxatini nusxalash (qoldiq 0) va xodimlarni olish</label><button class="btn" style="grid-column:1/-1" onclick="dkBrAdd()">＋ Filial qo\'shish</button></div></div>' +
      '<div class="pan" style="margin-bottom:16px"><h2>📊 Barcha filiallar</h2>' + rows.map(function (r) { return '<div class="ln" style="flex-wrap:wrap"><b>' + esc(r.b.n) + '</b><span class="mut" style="font-size:13px">Bugun ' + fm(r.today[0]) + ' · 30 kun ' + fm(r.m[0]) + ' (foyda ' + fm(r.m[1]) + ')<br>Qarz ' + fm(r.debt) + ' · ombor ' + fm(r.stock) + '</span></div>'; }).join('') +
      '<div class="tot"><span>Jami 30 kun</span><span>' + fm(T(0, 'm')) + '</span></div><p class="mut" style="margin:0;font-size:13px">Bugun: ' + fm(T(0, 'today')) + ' · foyda 30 kun: ' + fm(T(1, 'm')) + '</p></div>' +
      (bs.length > 1 ? '<div class="pan"><h2>🔄 Tovar ko\'chirish</h2>' + picker('tr', function (id) { TR.id = id; VIEWS.filial(); }) +
        (TR.id && P(TR.id) ? '<div class="ln"><span>' + esc(P(TR.id).n) + '<br><small class="mut">bor: ' + num(P(TR.id).q) + U(P(TR.id)) + '</small></span></div><div class="dk-form"><div class="fl"><input id="trq" type="number" step="any" min="0" inputmode="decimal" placeholder="Soni"></div><div class="fl"><select id="trb">' + bs.filter(function (b) { return b.k !== SKEY; }).map(function (b) { return '<option value="' + b.id + '">' + esc(b.n) + '</option>'; }).join('') + '</select></div><button class="btn" style="grid-column:1/-1" onclick="dkTrGo()">Ko\'chirish</button></div>' : '') +
        (S.transfers.length ? '<p class="mut" style="margin:10px 0 4px;font-size:13px">So\'nggi ko\'chirishlar:</p>' + S.transfers.slice(-5).reverse().map(function (t) { return '<div class="ln"><span>' + dt(t.t) + ' → ' + esc(t.to) + '<br><small class="mut">' + esc(t.n) + ' ×' + num(t.q) + '</small></span></div>'; }).join('') : '') + '</div>' : ''));
  };
  var TR = {};
  window.dkBrAdd = function () {
    var n = Q('#bn').value.trim(); if (!n) { toast('Filial nomini yozing'); return; }
    var bs = branches(), id = 'b' + uid(), k = 'savdo-' + id, st = { products: [], customers: [], sales: [], shop: S.shop, type: S.type };
    if (Q('#bcp').checked) { st.products = S.products.map(function (p) { var c = JSON.parse(JSON.stringify(p)); c.q = 0; return c; }); st.staff = JSON.parse(JSON.stringify(S.staff || [])); }
    if (bs.length === 1 && !localStorage.getItem('dokon-branches')) bs = [{ id: 'main', n: 'Asosiy', k: SKEY }];
    bs.push({ id: id, n: n, k: k }); localStorage.setItem(k, JSON.stringify(st)); setBranches(bs); save(); toast('Filial qo\'shildi'); VIEWS.filial();
  };
  window.dkBrGo = function (id) { var b = branches().find(function (x) { return x.id == id; }); if (!b) return; save(); localStorage.setItem('dokon-skey', b.k); location.reload(); };
  window.dkBrDel = function (id, btn) {
    if (btn.dataset.s != '1') { btn.dataset.s = '1'; btn.textContent = 'Rostdan? Yana bosing'; return; }
    var b = branches().find(function (x) { return x.id == id; }); if (!b) return;
    if (b.k === SKEY) { toast('Avval boshqa filialga o\'ting'); return; }
    localStorage.removeItem(b.k); setBranches(branches().filter(function (x) { return x.id != id; })); VIEWS.filial();
  };
  window.dkTrGo = function () {
    var p = P(TR.id), q = rd(parseFloat(Q('#trq').value) || 0), dest = branches().find(function (b) { return b.id == Q('#trb').value; });
    if (!p || !dest || !(q > 0)) { toast('Sonini yozing'); return; } if (q > p.q + 1e-9) { toast('Omborda yetarli emas'); return; }
    var st = loadB(dest.k); if (!st) { toast('Filial ma\'lumoti topilmadi'); return; } st.products = st.products || [];
    var tp = st.products.find(function (x) { return (p.b && x.b == p.b) || x.n.toLowerCase() === p.n.toLowerCase(); });
    if (tp) tp.q = rd(tp.q + q); else { var c = JSON.parse(JSON.stringify(p)); c.id = uid(); c.q = q; st.products.push(c); }
    localStorage.setItem(dest.k, JSON.stringify(st)); p.q = rd(p.q - q);
    S.transfers.push({ id: uid(), t: Date.now(), to: dest.n, n: p.n, q: q }); save(); TR = {}; toast('Ko\'chirildi: ' + p.n + ' ×' + num(q) + ' → ' + dest.n); VIEWS.filial();
  };
  wrapAfter('setLogo', function () { var b = curB(); if (branches().length > 1 && b) { var e = Q('#lg'); if (e) e.textContent = (S.shop || 'Do‘kon.uz') + ' · ' + b.n; } });

  wrapAfter('go', function () {
    var on = tab === 'pul' || tab === 'xodim', nb = document.querySelectorAll('#nav button');
    if (on) nb.forEach(function (b) { b.classList.toggle('on', /Yana/.test(b.textContent)); });
    if (tab === 'pul' || tab === 'xodim') { var m = Q('#main'); if (m && !Q('#dk-bk')) { var d = document.createElement('div'); d.id = 'dk-bk'; d.innerHTML = '<button class="dk-btn" onclick="sub=\'\';go(\'yana\')">← Yana</button>'; d.firstChild.onclick = function () { dkSub(''); go('yana'); }; m.insertBefore(d, m.firstChild); d.style.marginBottom = '12px'; } }
  });

  /* ---------- jadvallarga ustun nomlarini qo'yish (telefonda kartaga aylanadi) ---------- */
  function labelTables() {
    document.querySelectorAll('#main table:not([data-dk])').forEach(function (t) {
      var h = Array.prototype.map.call(t.querySelectorAll('tr:first-child th'), function (x) { return x.textContent.trim(); });
      t.dataset.dk = '1'; if (!h.length) return;
      t.querySelectorAll('tr').forEach(function (tr) { Array.prototype.forEach.call(tr.children, function (td, i) { if (td.tagName === 'TD' && h[i]) td.dataset.l = h[i]; }); });
    });
  }
  new MutationObserver(labelTables).observe(Q('#main'), { childList: true });
  labelTables();

  /* ---------- boshlash ---------- */
  setLogo();
  if (!(S.staff || []).length) go(tab);
})();
