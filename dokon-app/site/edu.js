/* Edu tizim uslubidagi qobiq: chap menyu (sidebar), yuqori panel (filial, qidiruv, bildirishnoma, profil), sahifa sarlavhalari.
   Telefonda pastki menyu saqlanadi. Sozlamalardan "Klassik dizayn"ga qaytish mumkin. */
(function () {
  'use strict';
  var Q = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); };
  var UI = 'dokon-ui', classic = localStorage.getItem(UI) === 'classic';
  var html = document.documentElement;
  if (!classic) html.setAttribute('data-edu', '1');
  window.dkSetUI = function (v) { localStorage.setItem(UI, v); location.reload(); };

  /* ---- chap menyu tuzilishi ---- */
  var NAV = [
    { t: 'Asosiy', items: [['kassa', '🛒', 'Kassa'], ['ombor', '📦', 'Ombor'], ['nasiya', '📒', 'Qarz daftari']] },
    { t: 'Moliya', items: [['pul', '💰', 'Kassalar'], ['@xarid', '🚚', 'Yetkazib beruvchilar'], ['@qayt', '↩️', 'Qaytarish']] },
    { t: 'Boshqaruv', items: [['@inv', '🧮', 'Inventarizatsiya'], ['@bonus', '🎁', 'Bonus kartalar'], ['@filial', '🏬', 'Filiallar'], ['@hujjat', '📑', 'Hujjatlar'], ['xodim', '👥', 'Xodimlar']] },
    { t: 'Nazorat', items: [['hisobot', '📊', 'Hisobot'], ['@tahlil', '📈', 'Tahlil']] }
  ];
  var TITLE = { kassa: 'Kassa', ombor: 'Ombor', nasiya: 'Qarz daftari', pul: 'Kassalar', xodim: 'Xodimlar', hisobot: 'Hisobot', yana: 'Qo\u02bbshimcha bo\u02bblimlar', xarid: 'Yetkazib beruvchilar', qayt: 'Qaytarish', inv: 'Inventarizatsiya', tahlil: 'Tahlil hisobotlari', bonus: 'Bonus kartalar', filial: 'Filiallar', hujjat: 'Hujjatlar' };
  var subCur = function () { return typeof dkSubCur === 'function' ? dkSubCur() : ''; };
  var allowedTab = function (k) { try { return tabs().indexOf(k) >= 0 || (k === 'pul' || k === 'xodim') && role() !== 'Sotuvchi' && role() !== 'Omborchi' && (k === 'pul' || role() === 'Direktor'); } catch (e) { return false; } };
  var allowedSub = function (k) { var s = (window.DK_SUB || []).filter(function (x) { return x[0] === k; })[0]; return s && s[4].indexOf(role()) >= 0; };
  var roleOf = function () { try { return role(); } catch (e) { return ''; } };
  var permTab = { pul: ['Direktor', 'Kassir'], xodim: ['Direktor'] };
  var okTab = function (k) { return permTab[k] ? permTab[k].indexOf(roleOf()) >= 0 : (typeof tabs === 'function' && tabs().indexOf(k) >= 0); };

  function active(k) {
    if (k[0] === '@') return tab === 'yana' && subCur() === k.slice(1);
    return tab === k;
  }
  function sidebar() {
    var a = Q('#eduSide'); if (!a) return;
    var h = '<div class="ed-brand"><span class="ed-logo">\ud83d\uded2</span><b>Do\u2018kon.uz</b></div>';
    NAV.forEach(function (g) {
      var it = g.items.filter(function (x) { return x[0][0] === '@' ? allowedSub(x[0].slice(1)) : okTab(x[0]); });
      if (!it.length) return;
      h += '<div class="ed-grp">' + g.t + '</div>' + it.map(function (x) {
        return '<button class="ed-it' + (active(x[0]) ? ' on' : '') + '" onclick="dkEduGo(\'' + x[0] + '\')"><i>' + x[1] + '</i><span>' + x[2] + '</span></button>';
      }).join('');
    });
    h += '<div class="ed-sp"></div><button class="ed-it" onclick="logout()"><i>\ud83d\udd12</i><span>Qulflash / chiqish</span></button>';
    a.innerHTML = h;
  }
  window.dkEduMenu = function (open) { html.classList.toggle('ed-open', open === undefined ? !html.classList.contains('ed-open') : !!open); };
  window.dkEduGo = function (k) {
    dkEduMenu(false);
    if (k[0] === '@') { go('yana'); dkSub(k.slice(1)); } else { if (typeof dkSub === 'function' && tab === 'yana') dkSub(''); go(k); }
  };

  /* ---- yuqori panel ---- */
  function branches() { try { var b = JSON.parse(localStorage.getItem('dokon-branches') || 'null'); if (b && b.length) return b; } catch (e) {} return []; }
  function lowCount() { try { return S.products.filter(function (p) { return p.q <= 5; }).length; } catch (e) { return 0; } }
  function topbar() {
    var t = Q('#eduTop'); if (!t) return;
    var bs = branches(), cur = localStorage.getItem('dokon-skey') || 'savdo1';
    var who = (typeof me === 'function' && me()) ? me().n : (S.shop || 'D');
    var pill = bs.length > 1
      ? '<select class="ed-br" onchange="dkBrGo(this.value)">' + bs.map(function (b) { return '<option value="' + b.id + '"' + (b.k === cur ? ' selected' : '') + '>' + esc((S.shop || 'Do\u2018kon') + ' \u00b7 ' + b.n) + '</option>'; }).join('') + '</select>'
      : '<div class="ed-br one">\ud83c\udfea ' + esc(S.shop || 'Do\u2018kon.uz') + '</div>';
    var lc = lowCount();
    t.innerHTML = '<button class="ed-burger" aria-label="Menyu" onclick="dkEduMenu()">\u2630</button><button class="ed-ic" title="Orqaga" onclick="dkEduGo(tabs()[0])">\u21a9</button>' + pill +
      '<div class="ed-search"><span>\ud83d\udd0d</span><input id="edQ" placeholder="Tovar qidirish\u2026" autocomplete="off"><kbd>Ctrl K</kbd></div><span class="ed-fill"></span>' +
      '<button class="ed-ic" title="Tungi rejim" onclick="toggleTheme()">\ud83c\udf13</button>' +
      '<button class="ed-ic" title="Tugayotgan tovarlar" onclick="dkEduGo(\'ombor\')">\ud83d\udd14' + (lc ? '<em>' + lc + '</em>' : '') + '</button>' +
      '<div class="ed-av" title="' + esc(who) + '">' + esc(String(who).trim().charAt(0).toUpperCase()) + '</div>';
    var q = Q('#edQ'); if (q) q.onkeydown = function (e) { if (e.key === 'Enter') globalSearch(q.value); };
  }
  function globalSearch(v) {
    if (!v.trim()) return;
    dkEduGo('kassa');
    setTimeout(function () { var s = Q('#q'); if (s) { s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); s.focus(); } }, 60);
  }
  document.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { var q = Q('#edQ'); if (q && q.offsetParent) { e.preventDefault(); q.focus(); q.select(); } } });

  /* ---- sahifa sarlavhasi ---- */
  function pageTitle() {
    var m = Q('#main'); if (!m) return;
    var old = m.querySelector('.ed-title'); if (old) old.remove();
    var k = tab === 'yana' && subCur() ? subCur() : tab;
    if (!TITLE[k]) return;
    var d = document.createElement('div'); d.className = 'ed-title'; d.textContent = TITLE[k];
    m.insertBefore(d, m.firstChild);
  }

  function mount() {
    if (classic || Q('#eduSide')) return;
    var side = document.createElement('aside'); side.id = 'eduSide';
    var top = document.createElement('div'); top.id = 'eduTop';
    var ov = document.createElement('div'); ov.id = 'eduOv'; ov.onclick = function () { dkEduMenu(false); }; document.body.insertBefore(ov, document.body.firstChild);
    document.body.insertBefore(side, document.body.firstChild);
    var m = Q('main'); m.parentNode.insertBefore(top, m);
    refresh();
  }
  function refresh() { if (classic) return; sidebar(); topbar(); pageTitle(); }

  var og = window.go;
  window.go = function () { var r = og.apply(this, arguments); try { refresh(); } catch (e) { console.error(e); } return r; };
  var os = window.dkSub;
  if (typeof os === 'function') window.dkSub = function () { var r = os.apply(this, arguments); try { refresh(); } catch (e) { console.error(e); } return r; };
  var oh = window.hisobot;
  if (typeof oh === 'function') window.hisobot = function () {
    var r = oh.apply(this, arguments); var m = Q('#main');
    if (m && !Q('#dk-ui')) { var d = document.createElement('div'); d.id = 'dk-ui'; d.className = 'pan'; d.style.marginTop = '16px'; d.innerHTML = '<h2>\ud83c\udfa8 Dizayn</h2><div class="dk-row"><button class="dk-btn" onclick="dkSetUI(\'edu\')">' + (classic ? '' : '\u2713 ') + 'Edu tizim uslubi</button><button class="dk-btn" onclick="dkSetUI(\'classic\')">' + (classic ? '\u2713 ' : '') + 'Klassik</button></div>'; m.appendChild(d); }
    return r;
  };
  if (document.readyState !== 'loading') mount(); else document.addEventListener('DOMContentLoaded', mount);
  window.addEventListener('load', function () { mount(); refresh(); });
  window.addEventListener('storage', function () { refresh(); });
  setInterval(function () { if (!classic) { var l = Q('#eduTop .ed-ic em'); var c = lowCount(); if ((l ? +l.textContent : 0) !== c) topbar(); } }, 4000);
})();
