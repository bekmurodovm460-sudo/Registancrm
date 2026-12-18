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
    (S.ops || []).forEach(function (o) { if (o.k === 'top') L.push({ t: o.t, k: 'out', m: 'Naqd', a: o.a, n: 'Direktorga topshirildi' }); });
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
      (k === 'move' ? '<label class="mut">Qayerga</label><select id="kat">' + o(ms.filter(function (m) { return m !== pre; })[0]) + '</select>' : '') +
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
    (S.cashLog = S.cashLog || []).push({ id: uid(), t: Date.now(), k: k, m: m, to: to, a: a, n: $('#kan').value.trim() });
    save(); $('#ov').style.display = 'none'; toast('Saqlandi'); window.pul();
  };

  var op = window.pul;
  window.pul = function () {
    op.apply(this, arguments);
    var m = $('#main'); if (!m) return;
    var d = document.createElement('div'); d.innerHTML = render();
    var h = document.createElement('h2'); h.textContent = 'Kunlik kassa va kunni yopish'; h.style.margin = '20px 0 10px';
    m.insertBefore(h, m.firstChild); m.insertBefore(d.firstChild, m.firstChild);
  };
})();
