/* Xodimlar: telefon raqam + parol bilan kirish (eski PIN bilan kirish mavjud xodimlar uchun saqlanadi). */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); };
  var norm = function (v) { var d = String(v || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };
  var show = function (p) { return p ? '+998 ' + p.slice(0, 2) + ' ' + p.slice(2, 5) + ' ' + p.slice(5, 7) + ' ' + p.slice(7) : ''; };
  var hash = function (x) { var h1 = 0xdeadbeef, h2 = 0x41c6ce57, i, c; x = 'dkpw:' + x; for (i = 0; i < x.length; i++) { c = x.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
  var pwHash = function (ph, pw) { return hash(ph + ':' + pw); };

  /* ---------- xodim qo'shish ---------- */
  window.addE = function () {
    var n = $('#en2').value.trim(), ph = norm($('#ep3') && $('#ep3').value), pw = ($('#ep2').value || '').trim();
    if (!n) { toast('Xodim ismini yozing'); return; }
    if (!ph) { toast('Telefon raqamni to\u02bbliq yozing (90 123 45 67)'); return; }
    if (pw.length < 4) { toast('Parol kamida 4 belgi bo\u02bblsin'); return; }
    if ((S.staff || []).some(function (x) { return x.ph === ph; })) { toast('Bu raqam allaqachon bor'); return; }
    var first = !(S.staff || []).length;
    var e = { id: uid(), n: n, r: $('#er').value, ph: ph, pw: pwHash(ph, pw) };
    (S.staff = S.staff || []).push(e);
    if (first) { user = e.id; S.cur = e.id; }
    save(); setLogo(); xodim();
  };
  window.dkStaffPw = function (id) {
    var e = (S.staff || []).find(function (x) { return x.id == id; }); if (!e) return;
    if (!e.ph) {
      var p0 = norm(prompt('Telefon raqam (90 123 45 67):')); if (!p0) { toast('Raqam noto\u02bbg\u02bbri'); return; }
      if (S.staff.some(function (x) { return x.ph === p0; })) { toast('Bu raqam allaqachon bor'); return; }
      e.ph = p0;
    }
    var pw = (prompt('Yangi parol (kamida 4 belgi) \u2014 ' + e.n + ':') || '').trim();
    if (pw.length < 4) { toast('Parol kamida 4 belgi bo\u02bblsin'); return; }
    e.pw = pwHash(e.ph, pw); delete e.pin; save(); toast('Parol saqlandi'); xodim();
  };
  var ox = window.xodim;
  window.xodim = function () {
    ox.apply(this, arguments);
    var pin = $('#ep2'); if (pin) {
      pin.type = 'password'; pin.removeAttribute('maxlength'); pin.setAttribute('inputmode', 'text'); pin.placeholder = 'Parol (kamida 4 belgi)'; pin.autocomplete = 'new-password';
      var ph = document.createElement('input'); ph.id = 'ep3'; ph.type = 'tel'; ph.inputMode = 'tel'; ph.placeholder = 'Telefon: 90 123 45 67'; pin.parentNode.insertBefore(ph, pin);
    }
    var note = $('#main .pan p.mut'); if (note && /PIN/.test(note.textContent)) note.textContent = 'Birinchi xodim Direktor bo\u02bblishi kerak. Keyin kirish telefon raqam va parol bilan bo\u02bbladi.';
    Array.prototype.forEach.call(document.querySelectorAll('#main .wrap table tr'), function (tr, i) {
      if (!i) return; var e = (S.staff || [])[i - 1]; if (!e) return;
      var c = tr.cells[0]; c.innerHTML = esc(e.n) + '<br><small class="mut">' + (e.ph ? esc(show(e.ph)) : '\u26a0\ufe0f raqam yo\u02bbq (PIN bilan kiradi)') + '</small>';
      var a = tr.cells[tr.cells.length - 1]; a.insertAdjacentHTML('afterbegin', '<button class="btn g" style="margin-right:6px" onclick="dkStaffPw(\'' + e.id + '\')">\ud83d\udd11 Parol</button>');
    });
  };

  /* ---------- kirish ---------- */
  var legacy = false;
  var ol = window.login;
  window.login = function () {
    legacy = false; ol.apply(this, arguments);
    var rc = $('#ov .rc'), lu = $('#lu'), lp = $('#lp'); if (!rc || !lu || !lp) return;
    var hasLegacy = (S.staff || []).some(function (x) { return !x.ph; });
    var cur = (S.staff || []).find(function (x) { return x.id == S.cur; });
    rc.querySelector('p.mut').textContent = 'Telefon raqam va parolni kiriting.';
    lu.style.display = 'none';
    var ph = document.createElement('input'); ph.id = 'lph'; ph.type = 'tel'; ph.inputMode = 'tel'; ph.placeholder = 'Telefon: 90 123 45 67'; ph.autocomplete = 'username';
    if (cur && cur.ph) ph.value = show(cur.ph);
    rc.insertBefore(ph, lu);
    lp.removeAttribute('maxlength'); lp.setAttribute('inputmode', 'text'); lp.placeholder = 'Parol'; lp.autocomplete = 'current-password'; lp.value = '';
    if (hasLegacy) {
      var a = document.createElement('a'); a.id = 'lleg'; a.textContent = 'Eski PIN bilan kirish'; a.style.cssText = 'display:block;text-align:center;margin-top:10px;font-size:13px;opacity:.8;cursor:pointer;text-decoration:underline';
      a.onclick = function () { legacy = !legacy; lu.style.display = legacy ? '' : 'none'; ph.style.display = legacy ? 'none' : ''; lp.placeholder = legacy ? 'PIN (4 raqam)' : 'Parol'; a.textContent = legacy ? 'Telefon va parol bilan kirish' : 'Eski PIN bilan kirish'; };
      rc.appendChild(a);
    }
  };
  window.doLogin = function () {
    var pw = ($('#lp').value || '').trim(), e;
    if (legacy) { e = S.staff.find(function (x) { return x.id == $('#lu').value; }); if (!e || e.ph || String(e.pin) !== pw) { toast('PIN-kod noto\u02bbg\u02bbri'); return; } }
    else {
      var ph = norm($('#lph').value); e = ph && S.staff.find(function (x) { return x.ph === ph; });
      if (!e || e.pw !== pwHash(ph, pw)) { toast('Telefon raqam yoki parol noto\u02bbg\u02bbri'); return; }
    }
    user = e.id; S.cur = e.id; save();
    var ov = $('#ov'); ov.style.display = 'none'; ov.style.background = '';
    setLogo(); go(tabs()[0]);
  };
})();
