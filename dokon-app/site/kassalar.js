/* Kassalar — Edu tizim "Moliya → Kassalar" uslubida: to'lov usullari bo'yicha qoldiq,
   Kirim / Chiqim / Ko'chirish, filtrli amallar jadvali. Eski kunlik kassa va direktor kassasi pastda qoladi. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); };
  var DEF = ['Naqd', 'Karta', 'Payme', 'Click', 'Terminal', 'Bank'];
  var F = { from: '', to: '', type: '', m: '' };
  var methods = function () { return (S.methods && S.methods.length) ? S.methods : DEF; };
  var fmt = function (t) { return new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };

  function txs() {
    var L = [];
    (S.sales || []).forEach(function (s) {
      if (s.pay === 'naqd' || s.pay === 'karta') {
        var m = s.pay === 'naqd' ? 'Naqd' : 'Karta', a = s.sum;
        if (!a) return;
        L.push({ t: s.t, k: a < 0 ? 'out' : 'in', m: m, a: Math.abs(a), n: a < 0 ? 'Qaytarish' : 'Savdo' + (s.en ? ' · ' + s.en : '') });
      } else if (s.pay === 'qarz' && s.paid > 0) L.push({ t: s.t, k: 'in', m: 'Naqd', a: s.paid, n: 'Qarz to\u02bblovi' });
    });
    (S.exp || []).forEach(function (e) { L.push({ t: e.t, k: 'out', m: 'Naqd', a: e.a, n: 'Xarajat: ' + e.n }); });
    (S.ops || []).forEach(function (o) { if (o.k === 'top') L.push({ t: o.t, k: 'out', m: 'Naqd', a: o.a, n: 'Direktor kassasiga' + (o.n ? ' \u2014 ' + o.n : '') }); });
    (S.cashLog || []).forEach(function (c) { L.push({ t: c.t, k: c.k, m: c.m, to: c.to, a: c.a, n: c.n || '' }); });
    return L.sort(function (a, b) { return b.t - a.t; });
  }
  function balances(L) {
    var b = {}; methods().forEach(function (m) { b[m] = 0; });
    L.forEach(function (x) {
      if (b[x.m] == null) b[x.m] = 0;
      if (x.k === 'in') b[x.m] += x.a;
      else if (x.k === 'out') b[x.m] -= x.a;
      else { b[x.m] -= x.a; b[x.to] = (b[x.to] || 0) + x.a; }
    });
    return b;
  }
  var TYPE = { in: 'Kirim', out: 'Chiqim', move: 'Ko\u02bbchirish' };

  function render() {
    var all = txs(), bal = balances(all), total = 0;
    Object.keys(bal).forEach(function (k) { total += bal[k]; });
    var from = F.from ? new Date(F.from + 'T00:00:00').getTime() : 0, to = F.to ? new Date(F.to + 'T23:59:59').getTime() : Infinity;
    var L = all.filter(function (x) { return x.t >= from && x.t <= to && (!F.type || x.k === F.type) && (!F.m || x.m === F.m || x.to === F.m); });
    var inn = 0, out = 0; L.forEach(function (x) { if (x.k === 'in') inn += x.a; else if (x.k === 'out') out += x.a; });
    var opt = function (arr, v) { return arr.map(function (a) { return '<option value="' + esc(a[0]) + '"' + (a[0] === v ? ' selected' : '') + '>' + esc(a[1]) + '</option>'; }).join(''); };
    return '<div class="dk-kas">' +
      '<div class="dk-mrow">' + Object.keys(bal).map(function (m) {
        return '<div class="dk-mc"><b>' + esc(m) + '</b><span>' + fm(bal[m]) + '</span><a onclick="dkKasModal(\'move\',\'' + esc(m) + '\')">Ko\u02bbchirish</a></div>';
      }).join('') + '<div class="dk-mc add" onclick="dkKasAddM()">+ Usul</div></div>' +
      '<div class="dk-main"><div><div class="dk-nm">Asosiy kassa</div><div class="dk-big">' + fm(total) + '</div></div>' +
      '<div class="dk-act"><button class="dk-in" onclick="dkKasModal(\'in\')">+ Kirim</button><button class="dk-out" onclick="dkKasModal(\'out\')">\u2212 Chiqim</button><button class="dk-mv" onclick="dkKasModal(\'move\')">\u21c4 Ko\u02bbchirish</button></div></div>' +
      '<div class="dk-flt"><input type="date" value="' + F.from + '" onchange="dkKasF(\'from\',this.value)"><input type="date" value="' + F.to + '" onchange="dkKasF(\'to\',this.value)">' +
      '<select onchange="dkKasF(\'type\',this.value)">' + opt([['', 'Barcha amallar'], ['in', 'Kirim'], ['out', 'Chiqim'], ['move', 'Ko\u02bbchirish']], F.type) + '</select>' +
      '<select onchange="dkKasF(\'m\',this.value)">' + opt([['', 'Barcha usullar']].concat(Object.keys(bal).map(function (m) { return [m, m]; })), F.m) + '</select></div>' +
      '<div class="dk-sum"><span>\u2199 ' + fm(inn) + '</span><span>\u2197 ' + fm(out) + '</span><span class="mut">Amallar: ' + L.length + '</span></div>' +
      '<div class="pan wrap"><table><tr><th>#</th><th>Sana</th><th>Usul</th><th>Izoh</th><th>Tur</th><th>Summa</th></tr>' +
      (L.length ? L.slice(0, 100).map(function (x, i) {
        return '<tr><td>' + (i + 1) + '</td><td>' + fmt(x.t) + '</td><td>' + esc(x.m) + (x.to ? ' \u2192 ' + esc(x.to) : '') + '</td><td>' + esc(x.n) + '</td><td>' + TYPE[x.k] + '</td><td><b style="color:' + (x.k === 'out' ? 'var(--er)' : x.k === 'in' ? 'var(--ac)' : 'inherit') + '">' + (x.k === 'out' ? '\u2212' : x.k === 'in' ? '+' : '') + fm(x.a) + '</b></td></tr>';
      }).join('') : '<tr><td colspan="6" class="mut" style="text-align:center">Amallar yo\u02bbq</td></tr>') + '</table>' + (L.length > 100 ? '<p class="mut">Oxirgi 100 ta ko\u02bbrsatilmoqda — filtrdan foydalaning.</p>' : '') + '</div></div>';
  }

  window.dkKasF = function (k, v) { F[k] = v; window.pul(); };
  window.dkKasAddM = function () {
    var n = (prompt('Yangi to\u02bblov usuli nomi (masalan: Uzum, Humo):') || '').trim();
    if (!n) return;
    var m = methods().slice(); if (m.indexOf(n) >= 0) { toast('Bunday usul bor'); return; }
    S.methods = m.concat([n]); save(); window.pul();
  };
  window.dkKasModal = function (k, pre) {
    var ms = methods(), o = function (sel) { return ms.map(function (m) { return '<option' + (m === sel ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join(''); };
    var ov = $('#ov');
    ov.innerHTML = '<div class="rc"><h2>' + TYPE[k] + '</h2>' +
      '<label class="mut">' + (k === 'move' ? 'Qayerdan' : 'To\u02bblov usuli') + '</label><select id="kam">' + o(pre) + '</select>' +
      (k === 'move' ? '<label class="mut">Qayerga</label><select id="kat">' + o(ms.filter(function (m) { return m !== pre; })[0]) + '<option value="@dir">\ud83d\udc51 Direktor kassasi</option></select>' : '') +
      '<input id="kaa" type="number" min="1" inputmode="numeric" placeholder="Summa" style="margin-top:8px">' +
      '<input id="kan" placeholder="Izoh (ixtiyoriy)" style="margin-top:8px">' +
      '<div class="row" style="margin-top:12px"><button class="btn g" onclick="$(\'#ov\').style.display=\'none\'">Bekor</button><button class="btn" onclick="dkKasSave(\'' + k + '\')">Saqlash</button></div></div>';
    ov.style.display = 'flex'; setTimeout(function () { var a = $('#kaa'); a && a.focus(); }, 50);
  };
  window.dkKasSave = function (k) {
    var a = +$('#kaa').value, m = $('#kam').value, to = k === 'move' ? $('#kat').value : '';
    if (!(a > 0)) { toast('Summani yozing'); return; }
    if (k === 'move' && m === to) { toast('Usullar har xil bo\u02bblsin'); return; }
    var bal = balances(txs());
    if ((k === 'out' || k === 'move') && a > (bal[m] || 0)) { toast(m + ' kassada buncha pul yo\u02bbq (' + fm(bal[m] || 0) + ')'); return; }
    if (k === 'move' && to === '@dir') {
      var who = (typeof me === 'function' && me()) ? me().n : '', note = $('#kan').value.trim();
      var txt = 'Kassirdan' + (who ? ': ' + who : '') + (m !== 'Naqd' ? ' (' + m + ')' : '') + (note ? ' \u00b7 ' + note : '');
      if (m === 'Naqd') (S.ops = S.ops || []).push({ id: uid(), t: Date.now(), k: 'top', a: a, n: txt });
      else { (S.cashLog = S.cashLog || []).push({ id: uid(), t: Date.now(), k: 'out', m: m, a: a, n: 'Direktor kassasiga ko\u02bbchirildi' }); (S.ops = S.ops || []).push({ id: uid(), t: Date.now(), k: 'dir_kirim', a: a, n: txt }); }
      save(); $('#ov').style.display = 'none'; toast('Direktor kassasiga o\u02bbtkazildi: ' + fm(a)); window.pul(); return;
    }
    (S.cashLog = S.cashLog || []).push({ id: uid(), t: Date.now(), k: k, m: m, to: to, a: a, n: $('#kan').value.trim() });
    save(); $('#ov').style.display = 'none'; toast('Saqlandi'); window.pul();
  };

  /* Direktor kassasi — alohida karta, faqat Direktor roliga ko'rinadi */
  var dirOpen = 0, OPEN_MS = 5 * 60 * 1000;
  var hash = function (x) { var h1 = 0xdeadbeef, h2 = 0x41c6ce57, i, c; x = 'dk:' + x; for (i = 0; i < x.length; i++) { c = x.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
  function dirGate() {
    if (!S.dirPin) return '<div class="dk-main dk-dir"><div><div class="dk-nm">\ud83d\udd12 Direktor kassasi</div><div class="dk-sub">Alohida PIN bilan himoyalanadi. Avval PIN o\u02bbrnating (4\u20136 raqam).</div></div>' +
      '<div class="dk-pin"><input id="dpn" type="password" inputmode="numeric" maxlength="6" placeholder="Yangi PIN"><button class="dk-in" onclick="dkDirPinSet()">O\u02bbrnatish</button></div></div>';
    return '<div class="dk-main dk-dir"><div><div class="dk-nm">\ud83d\udd12 Direktor kassasi</div><div class="dk-sub">Ko\u02bbrish uchun direktor PIN-kodini kiriting.</div></div>' +
      '<div class="dk-pin"><input id="dpn" type="password" inputmode="numeric" maxlength="6" placeholder="PIN" onkeydown="if(event.key===\'Enter\')dkDirUnlock()"><button class="dk-in" onclick="dkDirUnlock()">Ochish</button></div></div>';
  }
  window.dkDirPinSet = function () {
    var v = ($('#dpn').value || '').trim();
    if (!/^\d{4,6}$/.test(v)) { toast('PIN 4\u20136 ta raqam bo\u02bblsin'); return; }
    S.dirPin = hash(v); dirOpen = Date.now(); save(); toast('PIN o\u02bbrnatildi'); window.pul();
  };
  window.dkDirUnlock = function () {
    var v = ($('#dpn').value || '').trim();
    if (hash(v) !== S.dirPin) { toast('PIN noto\u02bbg\u02bbri'); return; }
    dirOpen = Date.now(); window.pul();
  };
  window.dkDirLock = function () { dirOpen = 0; window.pul(); };
  window.dkDirChange = function () {
    var o = prompt('Eski PIN:'); if (o === null) return;
    if (hash((o || '').trim()) !== S.dirPin) { toast('Eski PIN noto\u02bbg\u02bbri'); return; }
    var n = (prompt('Yangi PIN (4\u20136 raqam):') || '').trim();
    if (!/^\d{4,6}$/.test(n)) { toast('PIN 4\u20136 ta raqam bo\u02bblsin'); return; }
    S.dirPin = hash(n); save(); toast('PIN almashtirildi');
  };
  function dirBlock() {
    if (typeof role !== 'function' || role() !== 'Direktor') return '';
    if (!S.dirPin || !dirOpen || Date.now() - dirOpen > OPEN_MS) { dirOpen = 0; return dirGate(); }
    dirOpen = Date.now();
    var ops = (S.ops || []).filter(function (o) { return o.k === 'top' || o.k === 'dir_kirim' || o.k === 'dir_chiqim'; }).sort(function (a, b) { return b.t - a.t; });
    var DL = { top: 'Kunlik kassadan topshirildi', dir_kirim: 'Kirim', dir_chiqim: 'Chiqim' };
    return '<div class="dk-main dk-dir"><div><div class="dk-nm">\ud83d\udd12 Direktor kassasi <small>(faqat sizga ko\u02bbrinadi)</small></div><div class="dk-big">' + fm(dirBal()) + '</div></div>' +
      '<div class="dk-act"><button class="dk-in" onclick="dkDirModal(\'dir_kirim\')">+ Kirim</button><button class="dk-out" onclick="dkDirModal(\'dir_chiqim\')">\u2212 Chiqim</button><button class="dk-mv" onclick="dkDirLock()">\ud83d\udd12 Qulflash</button><button class="dk-mv" onclick="dkDirChange()">PIN</button></div></div>' +
      (ops.length ? '<div class="pan wrap"><table><tr><th>Sana</th><th>Izoh</th><th>Summa</th></tr>' + ops.slice(0, 30).map(function (o) {
        var out = o.k === 'dir_chiqim';
        return '<tr><td>' + fmt(o.t) + '</td><td>' + (o.k === 'top' && o.n ? '' : DL[o.k]) + (o.n ? (o.k === 'top' ? '' : ': ') + esc(o.n) : '') + '</td><td><b style="color:' + (out ? 'var(--er)' : 'var(--ac)') + '">' + (out ? '\u2212' : '+') + fm(o.a) + '</b></td></tr>';
      }).join('') + '</table></div>' : '');
  }
  window.dkDirModal = function (k) {
    var ov = $('#ov');
    ov.innerHTML = '<div class="rc"><h2>Direktor kassasi: ' + (k === 'dir_kirim' ? 'Kirim' : 'Chiqim') + '</h2>' +
      '<input id="dda" type="number" min="1" inputmode="numeric" placeholder="Summa"><input id="ddn" placeholder="Izoh (nima uchun)" style="margin-top:8px">' +
      '<div class="row" style="margin-top:12px"><button class="btn g" onclick="$(\'#ov\').style.display=\'none\'">Bekor</button><button class="btn" onclick="dkDirSave(\'' + k + '\')">Saqlash</button></div></div>';
    ov.style.display = 'flex'; setTimeout(function () { var a = $('#dda'); a && a.focus(); }, 50);
  };
  window.dkDirSave = function (k) {
    var a = +$('#dda').value;
    if (!(a > 0)) { toast('Summani yozing'); return; }
    if (k === 'dir_chiqim' && a > dirBal()) { toast('Direktor kassasida yetarli pul yo\u02bbq'); return; }
    (S.ops = S.ops || []).push({ id: uid(), t: Date.now(), k: k, a: a, n: $('#ddn').value.trim() });
    save(); $('#ov').style.display = 'none'; toast('Saqlandi'); window.pul();
  };

  var og = window.go;
  if (typeof og === 'function') window.go = function (t) { if (t !== 'pul') dirOpen = 0; return og.apply(this, arguments); };

  var op = window.pul;
  window.pul = function () {
    op.apply(this, arguments);
    var m = $('#main'); if (!m) return;
    /* eski direktor paneli o'rniga yangi alohida karta */
    Array.prototype.forEach.call(m.querySelectorAll('.pan'), function (p) { var h = p.querySelector('h2'); if (h && /Direktor kassasi/.test(h.textContent)) p.remove(); });
    var d = document.createElement('div'); d.innerHTML = render() + dirBlock();
    var h = document.createElement('h2'); h.textContent = 'Kunlik kassa va kunni yopish'; h.style.margin = '20px 0 10px';
    var first = m.firstChild; m.insertBefore(h, first);
    while (d.firstChild) m.insertBefore(d.firstChild, h);
  };
})();
