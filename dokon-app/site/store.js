/* Do'kon.uz — do'kon turlari (oziq-ovqat, kantstovar, kitob, aralash):
   mavzu, namunaviy tovarlar, o'lchov birliklari, turga xos maydonlar, yangi ombor sahifasi. */
(function () {
  'use strict';
  var Q = function (s) { return document.querySelector(s); };
  var D = function (n, k, p, c, q, u, x, b) { return { n: n, k: k, p: p, c: c, q: q, u: u || 'dona', x: x || '', b: b || '' }; };
  var FRAC = ['kg', 'l', 'm'];
  var UNITS = ['dona', 'kg', 'l', 'm', 'pachka', 'quti', 'komplekt'];

  var STORES = {
    oziq: {
      n: 'Oziq-ovqat', e: '🛒', hint: 'Non, sut, meva, ichimlik, bakaleya',
      xl: 'Yaroqlilik muddati', xt: 'date', bl: 'Shtrixkod',
      cats: ['Non va un', 'Sut mahsulotlari', 'Ichimliklar', 'Shirinliklar', 'Meva-sabzavot', 'Goʻsht va baliq', 'Bakaleya', 'Maishiy kimyo'],
      emo: ['🍞', '🥛', '🧈', '🍬', '☕', '🥤', '🧃', '💧', '🍎', '🍌', '🍉', '🍅', '🥕', '🥔', '🥚', '🧀', '🍫', '🍪', '🍚', '🍝', '🥩', '🐟', '🧂', '🍯', '🍦', '🥜', '🍺', '🧼', '🧴', '🧻', '🔋', '💡'],
      demo: [
        D('Non (patir)', 'Non va un', 4000, 3000, 40, 'dona', '', '1001'), D('Sut 1 l', 'Sut mahsulotlari', 12000, 9500, 24, 'dona', '', '1002'),
        D('Yogʻ 1 l', 'Bakaleya', 24000, 20000, 12, 'dona', '', '1003'), D('Shakar', 'Bakaleya', 13000, 10800, 30, 'kg', '', '1004'),
        D('Choy qora', 'Bakaleya', 18000, 14000, 4, 'dona', '', '1005'), D('Pepsi 1.5 l', 'Ichimliklar', 11000, 8500, 36, 'dona', '', '1006'),
        D('Guruch', 'Bakaleya', 16000, 13000, 50, 'kg', '', '1007'), D('Kartoshka', 'Meva-sabzavot', 6000, 4500, 80, 'kg', '', '1008'),
        D('Olma', 'Meva-sabzavot', 14000, 10000, 25, 'kg', '', '1009'), D('Tuxum (10 dona)', 'Sut mahsulotlari', 22000, 18000, 15, 'pachka', '', '1010')]
    },
    kant: {
      n: 'Kantstovar', e: '✏️', hint: 'Daftar, ruchka, qogʻoz, maktab buyumlari',
      xl: 'Brend', xt: 'text', bl: 'Shtrixkod',
      cats: ['Daftar va bloknot', 'Yozuv qurollari', 'Qogʻoz', 'Rasm chizish', 'Maktab sumkalari', 'Ofis buyumlari', 'Hisoblash'],
      emo: ['📓', '📔', '📒', '✏️', '🖊️', '🖍️', '🖌️', '🎨', '📄', '📎', '📌', '✂️', '📏', '📐', '🧮', '🗂️', '📁', '🎒', '🧴', '🧽', '🔍', '📦', '🧸', '🎒', '💡', '🔋', '🧻', '📅'],
      demo: [
        D('Daftar 48 varaq', 'Daftar va bloknot', 3500, 2400, 200, 'dona', 'Tetrad', '2001'), D('Daftar 96 varaq', 'Daftar va bloknot', 7000, 5000, 120, 'dona', 'Tetrad', '2002'),
        D('Ruchka (koʻk)', 'Yozuv qurollari', 2000, 1200, 300, 'dona', 'Pilot', '2003'), D('Qalam HB', 'Yozuv qurollari', 1500, 900, 250, 'dona', 'Koh-i-Noor', '2004'),
        D('Rangli qalamlar 12 ta', 'Rasm chizish', 14000, 10000, 40, 'quti', 'Faber', '2005'), D('Akvarel boʻyoq', 'Rasm chizish', 18000, 13000, 30, 'quti', 'Luch', '2006'),
        D('A4 qogʻoz (500 varaq)', 'Qogʻoz', 55000, 46000, 25, 'pachka', 'SvetoCopy', '2007'), D('Yelim PVA', 'Ofis buyumlari', 6000, 4000, 60, 'dona', 'Kores', '2008'),
        D('Qaychi', 'Ofis buyumlari', 9000, 6000, 35, 'dona', '', '2009'), D('Maktab ryukzagi', 'Maktab sumkalari', 160000, 120000, 10, 'dona', '', '2010'),
        D('Kalkulyator', 'Hisoblash', 45000, 33000, 8, 'dona', 'Casio', '2011'), D('Chizgʻich 30 sm', 'Ofis buyumlari', 3000, 1800, 90, 'dona', '', '2012')]
    },
    kitob: {
      n: 'Kitob doʻkoni', e: '📚', hint: 'Badiiy, darslik, bolalar kitoblari',
      xl: 'Muallif', xt: 'text', bl: 'ISBN / shtrixkod',
      cats: ['Badiiy', 'Darsliklar', 'Bolalar', 'Biznes va rivojlanish', 'Lugʻat', 'Diniy', 'Qoʻllanma', 'Jurnal'],
      emo: ['📖', '📚', '📘', '📗', '📕', '📙', '📓', '📔', '📰', '🗞️', '🗺️', '🧸', '🎨', '🔤', '🔢', '🌍', '🧠', '💼', '🕌', '🎧', '✏️', '🔖', '📝', '🎁'],
      demo: [
        D('OʻTKAN KUNLAR', 'Badiiy', 48000, 34000, 20, 'dona', 'Abdulla Qodiriy', '9789943000011'), D('Mehrobdan chayon', 'Badiiy', 42000, 30000, 15, 'dona', 'Abdulla Qodiriy', '9789943000028'),
        D('Sariq devni minib', 'Bolalar', 38000, 26000, 25, 'dona', 'Xudoyberdi Toʻxtaboyev', '9789943000035'), D('Alifbo (1-sinf)', 'Darsliklar', 30000, 22000, 40, 'dona', 'Oʻquv nashriyoti', '9789943000042'),
        D('Ingliz tili 5-sinf', 'Darsliklar', 45000, 33000, 30, 'dona', '', '9789943000059'), D('Boy ota, kambagʻal ota', 'Biznes va rivojlanish', 85000, 60000, 12, 'dona', 'Robert Kiyosaki', '9789943000066'),
        D('Atomic Habits', 'Biznes va rivojlanish', 95000, 68000, 10, 'dona', 'James Clear', '9789943000073'), D('Inglizcha-oʻzbekcha lugʻat', 'Lugʻat', 55000, 40000, 18, 'dona', '', '9789943000080'),
        D('Ertaklar toʻplami', 'Bolalar', 28000, 19000, 35, 'dona', '', '9789943000097'), D('Fan va turmush jurnali', 'Jurnal', 15000, 10000, 4, 'dona', '', '9789943000103')]
    },
    boshqa: {
      n: 'Aralash doʻkon', e: '🏪', hint: 'Bir nechta turdagi tovarlar',
      xl: 'Brend / izoh', xt: 'text', bl: 'Shtrixkod',
      cats: ['Oziq-ovqat', 'Kantstovar', 'Kitoblar', 'Maishiy buyumlar', 'Ichimliklar', 'Boshqa'],
      emo: ['🛒', '🍞', '🥛', '🥤', '🍬', '📖', '📓', '✏️', '🧼', '🧴', '🧻', '🔋', '💡', '🎁', '👕', '👟', '🧸', '💊', '🔧', '📦'],
      demo: [
        D('Non (patir)', 'Oziq-ovqat', 4000, 3000, 40, 'dona', '', '3001'), D('Pepsi 1.5 l', 'Ichimliklar', 11000, 8500, 36, 'dona', '', '3002'),
        D('Daftar 48 varaq', 'Kantstovar', 3500, 2400, 100, 'dona', '', '3003'), D('Ruchka', 'Kantstovar', 2000, 1200, 200, 'dona', '', '3004'),
        D('Kitob (badiiy)', 'Kitoblar', 45000, 32000, 10, 'dona', '', '3005'), D('Kir yuvish kukuni', 'Maishiy buyumlar', 28000, 21000, 14, 'dona', '', '3006')]
    }
  };
  window.STORES = STORES;
  var typ = function () { return STORES[S.type] ? S.type : 'oziq'; };
  var ST = function () { return STORES[typ()]; };
  var unit = function (p) { return p.u || 'dona'; };
  var isFrac = function (p) { return FRAC.indexOf(unit(p)) >= 0; };
  var qf = function (n) { return String(Math.round(n * 1000) / 1000).replace('.', ','); };
  var qs = function (p, n) { return qf(n) + (unit(p) === 'dona' ? '' : ' ' + unit(p)); };
  var dmy = function (s) { return s ? s.split('-').reverse().join('.') : ''; };
  var daysTo = function (s) { return Math.round((new Date(s) - new Date(iso(Date.now()))) / 864e5); };
  window.dkQs = qs;

  /* ---------- turga moslash: mavzu, stikerlar, taxmin ---------- */
  var origGuess = window.guessE;
  var GUESS = {
    kant: [[/daftar|tetrad|bloknot/i, '📓'], [/ruchka/i, '🖊️'], [/qalam/i, '✏️'], [/rangli|flomaster|marker/i, '🖍️'], [/akvarel|boʻyoq|boyoq|gouache/i, '🎨'], [/qogʻoz|qogoz|a4|varaq/i, '📄'], [/yelim|kley/i, '🧴'], [/qaychi/i, '✂️'], [/chizgʻich|chizgich|linyka/i, '📏'], [/ryukzak|portfel|sumka/i, '🎒'], [/kalkulyator/i, '🧮'], [/papka|fayl/i, '📁'], [/stepler|skrepka/i, '📎'], [/oʻchirgʻich|ochirgich/i, '🧽']],
    kitob: [[/lugʻat|lugat/i, '🔤'], [/darslik|sinf|alifbo/i, '📘'], [/bolalar|ertak/i, '🧸'], [/jurnal|gazeta/i, '📰'], [/atlas|xarita/i, '🗺️'], [/biznes|boy ota|habits|pul/i, '💼'], [/ingliz|rus|tili/i, '🔤'], [/qur|diniy|hadis/i, '🕌'], [/kitob|roman|qissa|hikoya/i, '📖']]
  };
  window.guessE = function (n) {
    var list = (GUESS[typ()] || []).concat(typ() === 'boshqa' ? GUESS.kant.concat(GUESS.kitob) : []);
    for (var i = 0; i < list.length; i++) if (list[i][0].test(n)) return list[i][1];
    var r = origGuess ? origGuess(n) : '';
    return r || (typ() === 'kitob' ? '📖' : typ() === 'kant' ? '✏️' : '');
  };
  function applyStore() {
    var t = typ();
    document.documentElement.dataset.store = t;
    EMO.length = 0; Array.prototype.push.apply(EMO, ST().emo);
    var m = Q('meta[name=theme-color]'); if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    m.content = getComputedStyle(document.documentElement).getPropertyValue('--deep').trim() || '#08302B';
  }
  window.dkApplyStore = applyStore;
  function sampleProducts() {
    var have = {}; S.products.forEach(function (p) { have[p.n.toLowerCase()] = 1; });
    var add = ST().demo.filter(function (d) { return !have[d.n.toLowerCase()]; }).map(function (d) { var p = Object.assign({ id: uid() }, d); p.e = guessE(p.n); p.k = d.k; return p; });
    S.products = S.products.concat(add); return add.length;
  }

  /* ---------- 1-ishga tushirish: do'kon turini tanlash ---------- */
  var setupType = 'oziq';
  window.setup = function () {
    $('#ov').innerHTML = '<div class="rc dk-setup"><div class="dk-hello">👋</div><h2>Do‘kon.uz ga xush kelibsiz!</h2>' +
      '<p class="mut" style="margin:0 0 12px">Do‘koningiz nomini va turini tanlang. Ranglar va tovar maydonlari shunga moslanadi.</p>' +
      '<input id="sn" placeholder="Do‘kon nomi, masalan: Baraka market">' +
      '<div class="dk-types">' + Object.keys(STORES).map(function (k) {
        return '<button type="button" class="dk-type' + (k === setupType ? ' on' : '') + '" data-t="' + k + '" data-store="' + k + '" onclick="dkPickType(\'' + k + '\')"><i>' + STORES[k].e + '</i><b>' + STORES[k].n + '</b><small>' + STORES[k].hint + '</small></button>';
      }).join('') + '</div>' +
      '<label class="dk-chkl"><input id="sm" type="checkbox" checked> Namunaviy tovarlarni yuklash (keyin o‘chirish mumkin)</label>' +
      '<button class="btn" style="width:100%;margin-top:12px" onclick="saveShop()">Boshlash</button></div>';
    $('#ov').style.display = 'flex';
  };
  window.dkPickType = function (t) {
    setupType = t; S.type = t; applyStore();
    document.querySelectorAll('.dk-type').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); });
  };
  window.saveShop = function () {
    S.shop = $('#sn').value.trim() || 'Mening doʻkonim'; S.type = setupType;
    var sample = $('#sm') && $('#sm').checked;
    if (sample && !S.sales.length) { S.products = []; sampleProducts(); } else if (!sample && !S.sales.length) { S.products = []; }
    applyStore(); save(); setLogo(); $('#ov').style.display = 'none'; go(tab);
  };
  window.setLogo = function () { $('#lg').textContent = S.shop || 'Do‘kon.uz'; };

  /* ---------- Kassa: mahsulot kartalari ---------- */
  window.grid = function () {
    var s = q.trim().toLowerCase();
    var ks = Array.from(new Set(S.products.map(function (p) { return p.k; }).filter(Boolean)));
    $('#chips').innerHTML = ks.length ? [''].concat(ks).map(function (k) { return '<button class="chip ' + (catf == k ? 'on' : '') + '" data-k="' + esc(k) + '" onclick="catf=this.dataset.k;grid()">' + (k ? esc(k) : 'Hammasi') + '</button>'; }).join('') : '';
    var l = S.products.filter(function (p) { return (!catf || p.k == catf) && (!s || p.n.toLowerCase().includes(s) || (p.b || '').includes(s) || (p.x || '').toLowerCase().includes(s)); });
    $('#grid').innerHTML = l.length ? l.map(function (p) {
      var sub = '';
      if (p.x) { var d = ST().xt === 'date' ? daysTo(p.x) : null; sub = d === null ? '<small class="dk-sub">' + esc(p.x) + '</small>' : '<small class="dk-sub' + (d <= 7 ? ' warn' : '') + '">' + (d < 0 ? 'Muddati oʻtgan' : 'Muddat: ' + dmy(p.x)) + '</small>'; }
      return '<button class="it ' + (p.q <= 0 ? 'out' : '') + '" onclick="add(\'' + p.id + '\')"><i class="av ' + (p.e ? 'em' : '') + '" style="--h:' + ((p.n.charCodeAt(0) * 37) % 360) + '">' + (p.e || esc(p.n[0].toUpperCase())) + '</i><b>' + esc(p.n) + '</b>' + sub + '<span class="pr">' + fm(PR(p)) + (unit(p) !== 'dona' ? '<em>/' + unit(p) + '</em>' : '') + '</span><small>Qoldiq: ' + qs(p, p.q).replace(/^(\S+)$/, '$1 ta') + '</small><u class="sb"><s style="width:' + Math.min(100, p.q * 5) + '%;background:' + (p.q <= 5 ? 'var(--er)' : 'var(--ac)') + '"></s></u></button>';
    }).join('') : '<p class="mut">Mahsulot topilmadi. Omborga qoʻshing.</p>';
  };
  window.add = function (id, d) {
    d = d === undefined ? 1 : d;
    var p = P(id), n = Math.round(((cart[id] || 0) + d) * 1000) / 1000;
    if (n > p.q + 1e-9) { toast('Omborda yetarli emas'); return; }
    if (n <= 0) delete cart[id]; else cart[id] = n;
    cartV();
  };
  window.dkAskQty = function (id) {
    var p = P(id), ov = $('#ov');
    ov.innerHTML = '<div class="rc"><h2>' + esc(p.n) + '</h2><p class="mut" style="margin:0 0 8px">Necha ' + unit(p) + '? (omborda ' + qs(p, p.q) + ')</p><input id="dkq" type="number" step="any" min="0" inputmode="decimal" value="' + (cart[id] || '') + '" style="width:100%" onkeydown="if(event.key==\'Enter\')dkSetQty(\'' + id + '\')"><button class="btn" style="width:100%;margin-top:12px" onclick="dkSetQty(\'' + id + '\')">Saqlash</button><button class="btn g" style="width:100%;margin-top:8px" onclick="$(\'#ov\').style.display=\'none\'">Bekor qilish</button></div>';
    ov.style.display = 'flex'; setTimeout(function () { var i = $('#dkq'); if (i) { i.focus(); i.select(); } }, 50);
  };
  window.dkSetQty = function (id) {
    var v = Math.round((parseFloat(String($('#dkq').value).replace(',', '.')) || 0) * 1000) / 1000, p = P(id);
    if (v > p.q + 1e-9) { toast('Omborda yetarli emas'); return; }
    if (v <= 0) delete cart[id]; else cart[id] = v;
    $('#ov').style.display = 'none'; cartV();
  };
  var origCartV = window.cartV;
  window.cartV = function () {
    origCartV.apply(this, arguments);
    document.querySelectorAll('#cart .qty').forEach(function (qd) {
      var m = /add\('([^']+)'/.exec((qd.querySelector('button') || {}).getAttribute('onclick') || ''); if (!m) return;
      var id = m[1], p = P(id), b = qd.querySelector('b'); if (!p || !b) return;
      b.textContent = qs(p, cart[id]); b.className = 'dk-q'; b.onclick = function () { dkAskQty(id); };
      b.title = 'Sonini yozish';
    });
  };

  /* ---------- Ombor: yangi sahifa ---------- */
  var oq = '', ocat = '', olow = false, oform = false;
  function unitSel(id, v) { return '<select id="' + id + '">' + UNITS.map(function (u) { return '<option ' + (u === (v || 'dona') ? 'selected' : '') + '>' + u + '</option>'; }).join('') + '</select>'; }
  function xInput(id, v) { return '<input id="' + id + '" type="' + (ST().xt === 'date' ? 'date' : 'text') + '" value="' + esc(v || '') + '" placeholder="' + ST().xl + '">'; }
  function catList() { return Array.from(new Set(ST().cats.concat(S.products.map(function (p) { return p.k; }).filter(Boolean)))); }
  function oCards() {
    var s = oq.trim().toLowerCase();
    var l = S.products.filter(function (p) { return (!ocat || p.k == ocat) && (!olow || p.q <= 5) && (!s || p.n.toLowerCase().includes(s) || (p.b || '').toLowerCase().includes(s) || (p.x || '').toLowerCase().includes(s)); });
    return l.length ? l.map(function (p) {
      var mg = p.p > 0 ? Math.round((p.p - p.c) / p.p * 100) : 0, d = ST().xt === 'date' && p.x ? daysTo(p.x) : null;
      return '<div class="pc"><div class="pc-h"><i class="av em" style="--h:' + ((p.n.charCodeAt(0) * 37) % 360) + '">' + (p.e || esc(p.n[0].toUpperCase())) + '</i><div class="pc-t"><b>' + esc(p.n) + '</b><small class="mut">' + [p.k, p.x && ST().xt !== 'date' ? p.x : '', p.b].filter(Boolean).map(esc).join(' · ') + '</small>' +
        (d !== null ? '<small class="dk-sub' + (d <= 7 ? ' warn' : '') + '">' + (d < 0 ? 'Muddati oʻtgan!' : 'Muddat: ' + dmy(p.x) + ' (' + d + ' kun)') + '</small>' : '') + '</div>' +
        '<span class="' + (p.q <= 5 ? 'low' : 'okq') + '">' + qs(p, p.q) + (p.q <= 5 ? ' · kam' : '') + '</span></div>' +
        '<div class="pc-p"><span>Sotish <b>' + fm(p.p) + '</b></span><span>Tannarx <b>' + fm(p.c) + '</b></span><span>Foyda <b class="' + (mg >= 0 ? 'gain' : 'debt') + '">' + mg + '%</b></span></div>' +
        '<div class="pc-a"><input type="number" min="0" step="any" inputmode="decimal" id="k' + p.id + '" placeholder="Kirim (' + unit(p) + ')"><button class="btn g" onclick="kirim(\'' + p.id + '\')">＋ Kirim</button><button class="btn g" onclick="editP(\'' + p.id + '\')">✎</button></div></div>';
    }).join('') : '<p class="mut">Mahsulot topilmadi.</p>';
  }
  window.dkO = function (a, v) { if (a === 'form') oform = !oform; else if (a === 'all') { ocat = ''; olow = false; } else if (a === 'low') olow = !olow; else if (a === 'cat') ocat = v; ombor(); };
  window.dkOF = function () { oq = $('#oq').value; $('#ocards').innerHTML = oCards(); };
  window.ombor = function () {
    var val = S.products.reduce(function (a, p) { return a + p.c * p.q; }, 0), low = S.products.filter(function (p) { return p.q <= 5; }).length;
    var cats = Array.from(new Set(S.products.map(function (p) { return p.k; }).filter(Boolean)));
    $('#main').innerHTML =
      '<div class="cards dk3"><div class="card p"><span>Ombor qiymati (tannarx)</span><b>' + fm(val) + '</b></div><div class="card"><span>Tovar turlari</span><b>' + S.products.length + ' ta</b></div><div class="card ' + (low ? 'd' : '') + '"><span>Tugayotgan</span><b>' + low + ' ta</b></div></div>' +
      '<div class="pan" style="margin-bottom:16px"><button class="btn" id="dk-nf" style="width:100%" onclick="dkO(\'form\')">' + (oform ? '✕ Yopish' : '＋ Yangi mahsulot qoʻshish') + '</button>' +
      (oform ? '<div class="dk-form"><div class="fl"><input id="n" placeholder="Nomi" onchange="if(!pe){pe=guessE(this.value);$(\'#emoA\').innerHTML=emoBtns(pe,\'setPE\')}"></div>' +
        '<div class="fl dk-scanrow"><input id="b" placeholder="' + ST().bl + '"><button type="button" class="dk-btn" onclick="dkScanFill(\'#b\')">📷</button></div>' +
        '<div class="fl"><input id="pk" list="kl" placeholder="Kategoriya"><datalist id="kl">' + catList().map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') + '</datalist></div>' +
        '<div class="fl">' + xInput('px', '') + '</div>' +
        '<div class="fl"><input id="p" type="number" min="0" inputmode="decimal" placeholder="Sotish narxi"></div><div class="fl"><input id="c" type="number" min="0" inputmode="decimal" placeholder="Tannarxi"></div><div class="fl"><input id="pw" type="number" min="0" inputmode="decimal" placeholder="Ulgurji narx (ixtiyoriy)"></div>' +
        '<div class="fl"><input id="q0" type="number" min="0" step="any" inputmode="decimal" placeholder="Miqdori"></div><div class="fl">' + unitSel('pu', 'dona') + '</div>' +
        '<p class="mut" style="margin:6px 0">Stiker tanlang:</p><div class="emo" id="emoA">' + emoBtns(pe, 'setPE') + '</div><button class="btn" onclick="addP()">Qoʻshish</button></div>' : '') + '</div>' +
      '<div class="dk-tools"><input id="oq" class="dk-search" placeholder="🔍 Nomi, ' + ST().bl.toLowerCase() + ' yoki ' + ST().xl.toLowerCase() + '" value="' + esc(oq) + '" oninput="dkOF()">' +
      '<div class="chips" style="margin:0"><button class="chip ' + (!ocat && !olow ? 'on' : '') + '" onclick="dkO(\'all\')">Hammasi</button><button class="chip ' + (olow ? 'on' : '') + '" onclick="dkO(\'low\')">⚠️ Tugayotgan</button>' +
      cats.map(function (k) { return '<button class="chip ' + (ocat == k ? 'on' : '') + '" data-k="' + esc(k) + '" onclick="dkO(\'cat\',this.dataset.k)">' + esc(k) + '</button>'; }).join('') + '</div></div>' +
      '<div class="pcs" id="ocards">' + oCards() + '</div>';
  };
  window.addP = function () {
    var n = $('#n').value.trim(), p = +$('#p').value; if (!n || !p) { toast('Nomi va sotish narxini kiriting'); return; }
    S.products.push({ id: uid(), n: n, e: pe || guessE(n), b: $('#b').value.trim(), k: $('#pk').value.trim(), x: $('#px').value.trim(), u: $('#pu').value, w: +$('#pw').value || 0, p: p, c: +$('#c').value || 0, q: +$('#q0').value || 0 });
    pe = ''; oform = false; save(); toast('Mahsulot qoʻshildi'); ombor();
  };
  window.kirim = function (id) {
    var v = parseFloat($('#k' + id).value); if (!(v > 0)) { toast('Sonini kiriting'); return; }
    var p = P(id); p.q = Math.round((p.q + v) * 1000) / 1000; save(); toast('Kirim saqlandi'); ombor();
  };
  window.editP = function (id) {
    var p = P(id); ee = p.e || '';
    $('#ov').innerHTML = '<div class="rc"><h2>Mahsulotni tahrirlash</h2><div style="display:grid;gap:8px"><input id="en" value="' + esc(p.n) + '" placeholder="Nomi">' +
      '<div class="dk-scanrow"><input id="eb" value="' + esc(p.b || '') + '" placeholder="' + ST().bl + '"><button type="button" class="dk-btn" onclick="dkScanFill(\'#eb\')">📷</button></div>' +
      '<input id="ep" type="number" inputmode="decimal" value="' + p.p + '" placeholder="Sotish narxi"><input id="ec" type="number" inputmode="decimal" value="' + p.c + '" placeholder="Tannarxi"><input id="ew" type="number" inputmode="decimal" value="' + (p.w || '') + '" placeholder="Ulgurji narx (ixtiyoriy)">' +
      '<div class="dk-scanrow"><input id="eq" type="number" step="any" inputmode="decimal" value="' + p.q + '" placeholder="Qoldiq">' + unitSel('eu', p.u) + '</div>' +
      '<input id="ek" list="kl2" value="' + esc(p.k || '') + '" placeholder="Kategoriya"><datalist id="kl2">' + catList().map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') + '</datalist>' + xInput('ex', p.x) + '</div>' +
      '<p class="mut" style="margin:10px 0 6px">Stiker:</p><div class="emo" id="emoE">' + emoBtns(ee, 'setEE') + '</div><button class="btn" style="width:100%;margin-top:12px" onclick="saveP(\'' + id + '\')">Saqlash</button><button class="btn g" id="dl" style="width:100%;margin-top:8px;color:var(--er)" onclick="delP(\'' + id + '\')">Oʻchirish</button><button class="btn g" style="width:100%;margin-top:8px" onclick="$(\'#ov\').style.display=\'none\'">Yopish</button></div>';
    $('#ov').style.display = 'flex';
  };
  window.saveP = function (id) {
    var p = P(id), n = $('#en').value.trim(), pr = +$('#ep').value; if (!n || !pr) { toast('Nomi va narxini kiriting'); return; }
    Object.assign(p, { n: n, e: ee, k: $('#ek').value.trim(), x: $('#ex').value.trim(), u: $('#eu').value, w: +$('#ew').value || 0, b: $('#eb').value.trim(), p: pr, c: +$('#ec').value || 0, q: Math.max(0, +$('#eq').value || 0) });
    save(); $('#ov').style.display = 'none'; toast('Saqlandi'); ombor();
  };

  /* ---------- Hisobot: muddati yaqin tovarlar + do'kon turi ---------- */
  var origHis = window.hisobot;
  window.hisobot = function () {
    origHis.apply(this, arguments);
    var m = Q('#main'); if (!m) return;
    if (typ() === 'oziq') {
      var ex = S.products.filter(function (p) { return p.x && p.q > 0 && daysTo(p.x) <= 14; }).sort(function (a, b) { return a.x < b.x ? -1 : 1; });
      var d = document.createElement('div'); d.className = 'pan'; d.style.marginTop = '16px';
      d.innerHTML = '<h2>⏳ Muddati yaqin tovarlar</h2>' + (ex.length ? ex.map(function (p) { var k = daysTo(p.x); return '<div class="ln"><span>' + esc(p.name || p.n) + '<br><small class="mut">' + dmy(p.x) + '</small></span><span class="low">' + (k < 0 ? Math.abs(k) + ' kun oʻtgan' : k + ' kun qoldi') + '</span></div>'; }).join('') : '<p class="mut">14 kun ichida muddati tugaydigan tovar yoʻq. (Ombor → tovarga yaroqlilik muddatini kiriting.)</p>');
      m.insertBefore(d, m.lastElementChild);
    }
    var t = document.createElement('div'); t.className = 'pan'; t.style.marginTop = '16px';
    t.innerHTML = '<h2>🏪 Doʻkon turi</h2><div class="dk-types">' + Object.keys(STORES).map(function (k) {
      return '<button type="button" class="dk-type' + (k === typ() ? ' on' : '') + '" data-store="' + k + '" onclick="dkSwitchType(\'' + k + '\')"><i>' + STORES[k].e + '</i><b>' + STORES[k].n + '</b></button>';
    }).join('') + '</div><p class="mut" style="margin:10px 0 0;font-size:13px">Turni almashtirsangiz, ranglar va tovar maydonlari oʻzgaradi. Mavjud tovarlar saqlanadi.</p>' +
      '<button class="btn g" style="margin-top:10px" onclick="dkSample()">Namunaviy tovarlarni qoʻshish</button>';
    var set = Q('#dk-set'); if (set) m.insertBefore(t, set); else m.appendChild(t);
  };
  window.dkSwitchType = function (t) { S.type = t; save(); applyStore(); hisobot(); toast(STORES[t].n + ' rejimi'); };
  window.dkSample = function () { var n = sampleProducts(); save(); toast(n ? n + ' ta namunaviy tovar qoʻshildi' : 'Hammasi allaqachon bor'); hisobot(); };

  /* ---------- saqlashda miqdorlarni yaxlitlash ---------- */
  var origSave = window.save;
  window.save = function () { S.products.forEach(function (p) { p.q = Math.round(p.q * 1000) / 1000; }); return origSave.apply(this, arguments); };

  /* ---------- boshlash ---------- */
  applyStore();
  if ($('#sn')) setup();           // birinchi ishga tushirish oynasi eski bo'lsa, yangisiga almashtiramiz
  else if (!(S.staff || []).length) go(tab);
  else if (!S.shop) { /* login ekrani */ }
})();
