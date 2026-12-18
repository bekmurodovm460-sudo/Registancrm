/* Kassalar — Edu tizim "Moliya → Kassalar" tuzilishida:
   chapda kassa kartalari (+ Yangi kassa qo'shish), o'ngda to'lov usullari plitkalari, filtrlar, jadval,
   Kirim / Chiqim / Ko'chirish — o'ngdan chiqadigan panelda. Direktor kassasi alohida PIN bilan. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); };
  var DEF = ['Naqd', 'Karta', 'Payme', 'Click', 'Terminal', 'Bank'];
  var CAT_IN = ['Boshqa kirim', 'Kapital qo\u02bbyilmasi', 'Qarz qaytdi'];
  var CAT_OUT = ['Yetkazib beruvchiga', 'Ijara', 'Maosh / Avans', 'Soliq', 'Kommunal', 'Boshqa chiqim'];
  var F = { from: '', to: '', cat: '', m: '', k: '' }, sel = 'main', hide = false, dirOpen = 0, OPEN_MS = 5 * 60 * 1000;
  var methods = function () { return (S.methods && S.methods.length) ? S.methods : DEF; };
  var boxes = function () {
    var b = S.boxes = S.boxes || [];
    if (!b.some(function (x) { return x.id === 'main'; })) b.unshift({ id: 'main', n: 'Asosiy kassa' });
    if (!b.some(function (x) { return x.id === 'dir'; })) b.splice(1, 0, { id: 'dir', n: 'Direktor kassasi', dir: true });
    return b;
  };
  var isDir = function () { return typeof role === 'function' && role() === 'Direktor'; };
  var visBoxes = function () { return boxes().filter(function (b) { return !b.dir || isDir(); }); };
  var boxName = function (id) { var b = boxes().filter(function (x) { return x.id === id; })[0]; return b ? b.n : id; };
  var d2 = function (n) { return String(n).padStart(2, '0'); };
  var fmt = function (t) { var d = new Date(t); return d2(d.getDate()) + '.' + d2(d.getMonth() + 1) + '.' + d.getFullYear() + ' | ' + d2(d.getHours()) + ':' + d2(d.getMinutes()); };
  var money = function (n) { return hide ? '\u2022\u2022\u2022\u2022\u2022' : fm(n).replace(/ so.m$/, ' UZS'); };
  var hash = function (x) { var h1 = 0xdeadbeef, h2 = 0x41c6ce57, i, c; x = 'dk:' + x; for (i = 0; i < x.length; i++) { c = x.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
  var who = function () { return (typeof me === 'function' && me()) ? me().n : ''; };

  /* ---------- hamma amallar bitta ro'yxatda ---------- */
  function txs() {
    var L = [];
    (S.sales || []).forEach(function (s) {
      if (s.pay === 'naqd' || s.pay === 'karta') {
        var a = s.sum; if (!a) return;
        L.push({ t: s.t, k: a < 0 ? 'out' : 'in', box: 'main', m: s.pay === 'naqd' ? 'Naqd' : 'Karta', a: Math.abs(a), cat: a < 0 ? 'Qaytarish' : 'Savdo', by: s.en || '', n: '' });
      } else if (s.pay === 'qarz' && s.paid > 0) L.push({ t: s.t, k: 'in', box: 'main', m: 'Naqd', a: s.paid, cat: 'Qarz to\u02bblovi', by: s.en || '', n: '' });
    });
    (S.exp || []).forEach(function (e) { L.push({ t: e.t, k: 'out', box: 'main', m: 'Naqd', a: e.a, cat: 'Xarajat', by: '', n: e.n }); });
    (S.ops || []).forEach(function (o) {
      if (o.k === 'top') L.push({ t: o.t, k: 'move', box: 'main', m: 'Naqd', tobox: 'dir', tom: 'Naqd', a: o.a, cat: 'Direktor kassasiga', by: '', n: (o.n || '').replace(/^Kassirdan:? ?/, '') });
      else if (o.k === 'dir_kirim') L.push({ t: o.t, k: 'in', box: 'dir', m: o.m || 'Naqd', a: o.a, cat: 'Kirim', by: '', n: o.n || '' });
      else if (o.k === 'dir_chiqim') L.push({ t: o.t, k: 'out', box: 'dir', m: o.m || 'Naqd', a: o.a, cat: 'Chiqim', by: '', n: o.n || '' });
    });
    (S.cashLog || []).forEach(function (c) { L.push({ t: c.t, k: c.k, box: c.box || 'main', m: c.m, tobox: c.tobox || c.box || 'main', tom: c.tom || c.to, a: c.a, cat: c.cat || (c.k === 'move' ? 'Ko\u02bbchirish' : c.k === 'in' ? 'Kirim' : 'Chiqim'), by: c.by || '', n: c.n || '' }); });
    return L.sort(function (a, b) { return b.t - a.t; });
  }
  function balances(L) {
    var b = {};
    var g = function (box, m) { b[box] = b[box] || {}; if (b[box][m] == null) b[box][m] = 0; return b[box]; };
    L.forEach(function (x) {
      if (x.k === 'in') g(x.box, x.m)[x.m] += x.a;
      else if (x.k === 'out') g(x.box, x.m)[x.m] -= x.a;
      else { g(x.box, x.m)[x.m] -= x.a; g(x.tobox, x.tom)[x.tom] += x.a; }
    });
    return b;
  }
  var boxTotal = function (bal, id) { var t = 0, o = bal[id] || {}; Object.keys(o).forEach(function (k) { t += o[k]; }); return t; };
  var dirLocked = function () { return !S.dirPin || !dirOpen || Date.now() - dirOpen > OPEN_MS; };

  /* ---------- chizish ---------- */
  function left(bal) {
    var h = '<div class="ek-left"><div class="ek-top"><button class="ek-add" onclick="dkKasNew()">\uff0b Yangi kassa qo\u02bbshish</button><button class="ek-eye" title="Summalarni yashirish" onclick="dkKasHide()">' + (hide ? '\ud83d\udc41' : '\ud83d\ude48') + '</button></div>';
    visBoxes().forEach(function (b) {
      var locked = b.dir && dirLocked(), on = b.id === sel;
      h += '<div class="ek-box' + (on ? ' on' : '') + '" onclick="dkKasSel(\'' + b.id + '\')"><div class="ek-bn">' + (b.dir ? '\ud83d\udd12 ' : '') + esc(b.n) + '</div>' +
        '<div class="ek-bb">' + (locked ? '\u2022\u2022\u2022\u2022\u2022 UZS' : money(boxTotal(bal, b.id))) + '</div><div class="ek-bs">' + (b.dir ? 'Faqat direktor' : (b.id === 'main' ? 'Kassir va direktor' : 'Qo\u02bbshimcha kassa')) + '</div>' +
        '<div class="ek-bt" onclick="event.stopPropagation()"><button class="g" onclick="dkKasDrawer(\'in\',\'' + b.id + '\')">\uff0b Kirim</button><button class="r" onclick="dkKasDrawer(\'out\',\'' + b.id + '\')"' + (locked ? ' disabled' : '') + '>\u2212 Chiqim</button><button class="b" onclick="dkKasDrawer(\'move\',\'' + b.id + '\')">\u21c4 Ko\u02bbchirish</button></div>' +
        '<a class="ek-more" onclick="event.stopPropagation();dkKasMore(\'' + b.id + '\')">More</a></div>';
    });
    return h + '</div>';
  }
  function gate() {
    if (!S.dirPin) return '<div class="ek-gate"><h3>\ud83d\udd12 Direktor kassasi</h3><p>Alohida PIN bilan himoyalanadi. PIN o\u02bbrnating (4\u20136 raqam).</p><div class="dk-pin"><input id="dpn" type="password" inputmode="numeric" maxlength="6" placeholder="Yangi PIN"><button class="ek-ok" onclick="dkDirPinSet()">O\u02bbrnatish</button></div></div>';
    return '<div class="ek-gate"><h3>\ud83d\udd12 Direktor kassasi</h3><p>Ko\u02bbrish uchun direktor PIN-kodini kiriting.</p><div class="dk-pin"><input id="dpn" type="password" inputmode="numeric" maxlength="6" placeholder="PIN" onkeydown="if(event.key===\'Enter\')dkDirUnlock()"><button class="ek-ok" onclick="dkDirUnlock()">Ochish</button></div></div>';
  }
  function right(L, bal) {
    var b = boxes().filter(function (x) { return x.id === sel; })[0] || boxes()[0];
    if (b.dir && dirLocked()) return '<div class="ek-right">' + gate() + '</div>';
    if (b.dir) dirOpen = Date.now();
    var mine = L.filter(function (x) { return x.box === b.id || (x.k === 'move' && x.tobox === b.id); });
    var tiles = methods().concat(Object.keys(bal[b.id] || {}).filter(function (m) { return methods().indexOf(m) < 0; }));
    var from = F.from ? new Date(F.from + 'T00:00:00').getTime() : 0, to = F.to ? new Date(F.to + 'T23:59:59').getTime() : Infinity;
    var R = mine.filter(function (x) {
      return x.t >= from && x.t <= to && (!F.k || x.k === F.k) && (!F.cat || x.cat === F.cat) && (!F.m || x.m === F.m || x.tom === F.m);
    });
    var inn = 0, out = 0;
    R.forEach(function (x) { var incoming = x.k === 'in' || (x.k === 'move' && x.tobox === b.id && x.box !== b.id), outgoing = x.k === 'out' || (x.k === 'move' && x.box === b.id && x.tobox !== b.id); if (incoming) inn += x.a; if (outgoing) out += x.a; });
    var cats = {}; mine.forEach(function (x) { cats[x.cat] = 1; });
    var sopt = function (arr, v, first) { return '<option value="">' + first + '</option>' + arr.map(function (a) { return '<option value="' + esc(a[0]) + '"' + (a[0] === v ? ' selected' : '') + '>' + esc(a[1]) + '</option>'; }).join(''); };
    var h = '<div class="ek-right"><div class="ek-tiles">' + tiles.map(function (m) {
      return '<div class="ek-tile"><b>' + esc(m) + '</b><span>' + money((bal[b.id] || {})[m] || 0) + '</span><a onclick="dkKasDrawer(\'move\',\'' + b.id + '\',\'' + esc(m) + '\')">Ko\u02bbchirish</a></div>';
    }).join('') + '<div class="ek-tile add" onclick="dkKasAddM()">\uff0b Usul</div></div>' +
      '<div class="ek-flt"><label>Dan<input type="date" value="' + F.from + '" onchange="dkKasF(\'from\',this.value)"></label><label>Gacha<input type="date" value="' + F.to + '" onchange="dkKasF(\'to\',this.value)"></label>' +
      '<select onchange="dkKasF(\'cat\',this.value)">' + sopt(Object.keys(cats).map(function (c) { return [c, c]; }), F.cat, 'Tranzaksiya') + '</select>' +
      '<select onchange="dkKasF(\'k\',this.value)">' + sopt([['in', 'Kirim'], ['out', 'Chiqim'], ['move', 'Ko\u02bbchirish']], F.k, 'Tranzaksiya turi') + '</select>' +
      '<select onchange="dkKasF(\'m\',this.value)">' + sopt(tiles.map(function (m) { return [m, m]; }), F.m, 'To\u02bblov turi') + '</select></div>' +
      '<div class="ek-sumrow"><div class="ek-tabs"><span class="on">Tranzaksiya</span></div><div class="ek-pill"><span>\u2199 ' + money(inn) + '</span><i></i><span>\u2197 ' + money(out) + '</span></div></div>' +
      '<div class="ek-tbl"><div class="ek-cnt">Umumiy soni: <b>' + R.length + '</b></div><div class="wrap"><table><tr><th>\u2116</th><th>SANA</th><th>KIM</th><th>IZOH</th><th>TRANZAKSIYA</th><th>USUL</th><th>MIQDORI</th></tr>' +
      (R.length ? R.slice(0, 100).map(function (x, i) {
        var incoming = x.k === 'in' || (x.k === 'move' && x.tobox === b.id && x.box !== b.id), isMove = x.k === 'move';
        var usul = esc(x.m) + (isMove ? ' \u2192 ' + (x.tobox !== x.box ? esc(boxName(x.tobox)) + ' \u00b7 ' : '') + esc(x.tom) : '');
        return '<tr><td>' + (i + 1) + '</td><td>' + fmt(x.t) + '</td><td>' + esc(x.by || '\u2014') + '</td><td>' + (x.n ? '<span class="ek-izoh">' + esc(x.n) + '</span>' : '<span class="ek-izoh e">Izoh</span>') + '</td><td>' + esc(x.cat) + '</td><td>' + usul + '</td><td><b class="' + (isMove ? 'mv' : incoming ? 'in' : 'out') + '">' + (isMove ? '' : incoming ? '+' : '\u2212') + fm(x.a).replace(/ so.m$/, '') + '</b></td></tr>';
      }).join('') : '<tr><td colspan="7" class="mut" style="text-align:center;padding:18px">Amallar yo\u02bbq</td></tr>') + '</table></div>' + (R.length > 100 ? '<p class="mut" style="padding:0 12px">Oxirgi 100 ta ko\u02bbrsatilmoqda \u2014 filtrdan foydalaning.</p>' : '') + '</div></div>';
    return h;
  }
  function render() { var L = txs(), bal = balances(L); return '<div class="ek">' + left(bal) + right(L, bal) + '</div>'; }

  /* ---------- harakatlar ---------- */
  window.dkKasSel = function (id) { sel = id; F.cat = ''; F.m = ''; F.k = ''; window.pul(); };
  window.dkKasF = function (k, v) { F[k] = v; window.pul(); };
  window.dkKasHide = function () { hide = !hide; window.pul(); };
  window.dkKasNew = function () {
    var n = (prompt('Yangi kassa nomi (masalan: 2-kassa, Sotuvchi Ali):') || '').trim(); if (!n) return;
    var id = 'b' + uid(); boxes().push({ id: id, n: n.slice(0, 40) }); save(); sel = id; window.pul();
  };
  window.dkKasMore = function (id) {
    var b = boxes().filter(function (x) { return x.id === id; })[0]; if (!b) return;
    if (b.id === 'main' || b.dir) { toast('Asosiy va Direktor kassasini o\u02bbzgartirib bo\u02bblmaydi'); return; }
    var n = prompt('Kassa nomi (bo\u02bbsh qoldirsangiz \u2014 o\u02bbchiriladi):', b.n); if (n === null) return;
    n = n.trim();
    if (n) { b.n = n.slice(0, 40); save(); window.pul(); return; }
    var bal = balances(txs());
    if (Math.abs(boxTotal(bal, id)) > 0) { toast('Kassada pul bor, avval ko\u02bbchiring'); return; }
    S.boxes = S.boxes.filter(function (x) { return x.id !== id; }); sel = 'main'; save(); window.pul();
  };
  window.dkKasAddM = function () {
    var n = (prompt('Yangi to\u02bblov usuli nomi (masalan: Uzum, Humo):') || '').trim(); if (!n) return;
    var m = methods().slice(); if (m.indexOf(n) >= 0) { toast('Bunday usul bor'); return; }
    S.methods = m.concat([n]); save(); window.pul();
  };

  /* o'ngdan chiqadigan panel */
  window.dkDrawerClose = function () { var d = $('#dk-drawer'); if (d) d.remove(); var s = $('#dk-drawer-bg'); if (s) s.remove(); };
  window.dkKasDrawer = function (k, boxId, preM) {
    var b = boxes().filter(function (x) { return x.id === boxId; })[0]; if (!b) return;
    if (b.dir && k !== 'in' && dirLocked() && !(k === 'move' && false)) { if (k !== 'in') { sel = b.id; toast('Avval direktor PIN-kodini kiriting'); window.pul(); return; } }
    dkDrawerClose();
    var ms = methods(), o = function (arr, s) { return arr.map(function (m) { return '<option' + (m === s ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join(''); };
    var today = new Date(), ds = today.getFullYear() + '-' + d2(today.getMonth() + 1) + '-' + d2(today.getDate());
    var title = k === 'in' ? 'Kirim' : k === 'out' ? 'Chiqim' : 'Ko\u02bbchirish';
    var body = '';
    if (k === 'move') {
      var tos = visBoxes().concat(boxes().filter(function (x) { return x.dir && !isDir(); })).filter(function (x, i, a) { return a.indexOf(x) === i; });
      body += '<label>Qaysi kassaga <select id="kdb">' + tos.map(function (x) { return '<option value="' + x.id + '"' + (x.id === boxId ? '' : '') + '>' + (x.dir ? '\ud83d\udc51 ' : '') + esc(x.n) + (x.id === boxId ? ' (shu kassa)' : '') + '</option>'; }).join('') + '</select></label>' +
        '<label>Qayerdan (to\u02bblov turi) <select id="kam">' + o(ms, preM) + '</select></label><label>Qabul qiluvchi usul <select id="kat">' + o(ms, preM) + '</select></label>';
      setTimeout(function () { var s = $('#kdb'); if (s) { var other = Array.prototype.filter.call(s.options, function (x) { return x.value !== boxId; })[0]; if (other) s.value = other.value; } }, 0);
    } else {
      body += '<label>Tranzaksiya <select id="kac">' + o(k === 'in' ? CAT_IN : CAT_OUT) + '</select></label><label>To\u02bblov turi <select id="kam">' + o(ms, preM) + '</select></label>';
    }
    body += '<label>Qiymat <input id="kaa" type="number" min="1" inputmode="numeric"></label><label>Sanani tanlang <input id="kad" type="date" value="' + ds + '"></label><label>Izoh <input id="kan"></label>' +
      '<div class="ek-dbtn"><button class="o" onclick="dkDrawerClose()">Orqaga</button><button class="p" onclick="dkKasSave(\'' + k + '\',\'' + boxId + '\')">Saqlash</button></div>';
    var bg = document.createElement('div'); bg.id = 'dk-drawer-bg'; bg.onclick = dkDrawerClose;
    var d = document.createElement('div'); d.id = 'dk-drawer';
    d.innerHTML = '<div class="ek-dh"><button onclick="dkDrawerClose()">\u2190</button><b>' + title + ' \u2014 ' + esc(b.n) + '</b></div><div class="ek-db">' + body + '</div>';
    document.body.appendChild(bg); document.body.appendChild(d);
    setTimeout(function () { var a = $('#kaa'); a && a.focus(); }, 80);
  };
  window.dkKasSave = function (k, boxId) {
    var a = +$('#kaa').value, m = $('#kam').value, ds = $('#kad').value, note = $('#kan').value.trim();
    if (!(a > 0)) { toast('Qiymatni yozing'); return; }
    var t = ds ? new Date(ds + 'T12:00:00').getTime() : Date.now(); if (ds === new Date().toISOString().slice(0, 10) || !ds) t = Date.now();
    var bal = balances(txs()), have = ((bal[boxId] || {})[m]) || 0;
    if (k === 'in') {
      (S.cashLog = S.cashLog || []).push({ id: uid(), t: t, k: 'in', box: boxId, m: m, a: a, cat: $('#kac').value, n: note, by: who() });
    } else if (k === 'out') {
      if (a > have) { toast(m + ' da buncha pul yo\u02bbq (' + fm(have) + ')'); return; }
      (S.cashLog = S.cashLog || []).push({ id: uid(), t: t, k: 'out', box: boxId, m: m, a: a, cat: $('#kac').value, n: note, by: who() });
    } else {
      var tb = $('#kdb').value, tm = $('#kat').value;
      if (tb === boxId && tm === m) { toast('Boshqa kassa yoki usulni tanlang'); return; }
      if (a > have) { toast(m + ' da buncha pul yo\u02bbq (' + fm(have) + ')'); return; }
      if (boxId === 'main' && tb === 'dir' && m === 'Naqd' && tm === 'Naqd') (S.ops = S.ops || []).push({ id: uid(), t: t, k: 'top', a: a, n: (who() ? who() + (note ? ' \u00b7 ' : '') : '') + note });
      else (S.cashLog = S.cashLog || []).push({ id: uid(), t: t, k: 'move', box: boxId, m: m, tobox: tb, tom: tm, a: a, cat: tb === 'dir' ? 'Direktor kassasiga' : 'Ko\u02bbchirish', n: note, by: who() });
    }
    save(); dkDrawerClose(); toast('Saqlandi'); window.pul();
  };

  /* Direktor kassasi PIN */
  window.dkDirPinSet = function () {
    var v = ($('#dpn').value || '').trim();
    if (!/^\d{4,6}$/.test(v)) { toast('PIN 4\u20136 ta raqam bo\u02bblsin'); return; }
    S.dirPin = hash(v); dirOpen = Date.now(); save(); toast('PIN o\u02bbrnatildi'); window.pul();
  };
  window.dkDirUnlock = function () { var v = ($('#dpn').value || '').trim(); if (hash(v) !== S.dirPin) { toast('PIN noto\u02bbg\u02bbri'); return; } dirOpen = Date.now(); window.pul(); };
  window.dkDirLock = function () { dirOpen = 0; window.pul(); };
  window.dkDirChange = function () {
    var o = prompt('Eski PIN:'); if (o === null) return;
    if (hash((o || '').trim()) !== S.dirPin) { toast('Eski PIN noto\u02bbg\u02bbri'); return; }
    var n = (prompt('Yangi PIN (4\u20136 raqam):') || '').trim();
    if (!/^\d{4,6}$/.test(n)) { toast('PIN 4\u20136 ta raqam bo\u02bblsin'); return; }
    S.dirPin = hash(n); save(); toast('PIN almashtirildi');
  };

  var og = window.go;
  if (typeof og === 'function') window.go = function (t) { if (t !== 'pul') { dirOpen = 0; dkDrawerClose(); } return og.apply(this, arguments); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') dkDrawerClose(); });

  var op = window.pul;
  window.pul = function () {
    op.apply(this, arguments);
    var m = $('#main'); if (!m) return;
    if (!isDir() && sel === 'dir') sel = 'main';
    /* eski direktor paneli va dir. kassa o'rniga yangi sahifa */
    Array.prototype.forEach.call(m.querySelectorAll('.pan'), function (p) { var h = p.querySelector('h2'); if (h && /Direktor kassasi/.test(h.textContent)) p.remove(); });
    var d = document.createElement('div'); d.innerHTML = render();
    var h = document.createElement('h2'); h.textContent = 'Kunlik kassa va kunni yopish'; h.style.margin = '20px 0 10px';
    var first = m.firstChild; m.insertBefore(h, first);
    m.insertBefore(d.firstChild, h);
    var b = boxes().filter(function (x) { return x.id === sel; })[0];
    if (b && b.dir && !dirLocked()) { var bar = document.createElement('div'); bar.className = 'ek-dirbar'; bar.innerHTML = '<button onclick="dkDirLock()">\ud83d\udd12 Qulflash</button><button onclick="dkDirChange()">PIN almashtirish</button>'; var r = $('.ek-right'); if (r) r.insertBefore(bar, r.firstChild); }
  };
})();
