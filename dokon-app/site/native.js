/* Do'kon.uz — Android ilova qatlami.
   Sayt kodiga tegmaydi: mavjud funksiyalarni o'rab, yangi imkoniyatlarni qo'shadi.
   Brauzerda ham xato bermaydi (faqat ilovada ishlaydigan qismlar o'chadi). */
(function () {
  'use strict';
  var Cap = window.Capacitor;
  var NATIVE = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var cache = {};
  function P(n) { return cache[n] || (cache[n] = Cap.registerPlugin(n)); }
  var Q = function (s) { return document.querySelector(s); };
  var msg = function (m) { try { toast(m); } catch (e) { alert(m); } };

  /* ---------- sozlamalar (shu qurilmada) ---------- */
  function cfg() { try { return JSON.parse(localStorage.getItem('dokon-cfg') || '{}'); } catch (e) { return {}; } }
  function setCfg(k, v) { var c = cfg(); c[k] = v; localStorage.setItem('dokon-cfg', JSON.stringify(c)); }

  /* ---------- yordamchilar ---------- */
  function wrap(name, fn) {
    var o = window[name];
    if (typeof o !== 'function') return;
    window[name] = function () {
      var r = o.apply(this, arguments);
      try { fn.apply(this, arguments); } catch (e) { console.error('dokon:' + name, e); }
      return r;
    };
  }
  var num = function (n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
  var dstr = function (t) { var d = new Date(t), p = function (x) { return String(x).padStart(2, '0'); }; return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };
  function ascii(s) {
    return String(s).replace(/[ʻʼ‘’`´]/g, "'").normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E\n]/g, '?');
  }
  function phone(t) {
    var d = String(t || '').replace(/\D/g, '');
    if (d.length === 9) d = '998' + d;
    return d.length >= 11 ? '+' + d : '';
  }

  /* ---------- fayl yozish va ulashish ---------- */
  function download(name, text, mime) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  async function shareFile(name, text, mime, title) {
    if (!NATIVE) { download(name, text, mime); return; }
    try {
      var r = await P('Filesystem').writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
      await P('Share').share({ title: title || name, files: [r.uri], dialogTitle: title || name });
    } catch (e) {
      if (!/cancel/i.test(String(e && e.message))) msg('Ulashib bo\'lmadi: ' + (e.message || e));
    }
  }
  async function shareText(title, text) {
    try {
      if (NATIVE) await P('Share').share({ title: title, text: text, dialogTitle: title });
      else if (navigator.share) await navigator.share({ title: title, text: text });
      else { await navigator.clipboard.writeText(text); msg('Nusxalandi'); }
    } catch (e) { if (!/cancel|abort/i.test(String(e && e.message))) msg('Ulashib bo\'lmadi'); }
  }

  /* ================= 1. SHTRIX-KOD SKANERI ================= */
  /* 1-usul: jonli kamera (ML Kit, Google Play xizmatlari modulisiz); 2-usul: Google skaner oynasi; 3-usul: qo'lda kiritish */
  var scanCancel = null;
  async function liveScan(B) {
    var pm = await B.checkPermissions();
    if (!pm || pm.camera !== 'granted') pm = await B.requestPermissions();
    if (!pm || (pm.camera !== 'granted' && pm.camera !== 'limited')) throw new Error('Kameraga ruxsat berilmadi (Sozlamalar \u2192 Ilovalar \u2192 Do\'kon.uz \u2192 Ruxsatlar)');
    return await new Promise(function (resolve, reject) {
      var ui = document.createElement('div'); ui.id = 'dk-scanui';
      ui.innerHTML = '<div class="dk-sc-top"><b>Shtrixkodni ramkaga to\u02bbg\u02bbrilang</b><button id="dk-sc-x">\u2715 Yopish</button></div><div class="dk-sc-frame"></div><div class="dk-sc-bot"><button id="dk-sc-m">\u2328 Qo\u02bblda kiritish</button></div>';
      document.body.appendChild(ui);
      document.documentElement.classList.add('dk-scan-on'); document.body.classList.add('dk-scan-on');
      var done = false, lis = null;
      async function end(val, err) {
        if (done) return; done = true; scanCancel = null;
        try { if (lis) await lis.remove(); } catch (e) {}
        try { await B.stopScan(); } catch (e) {}
        try { await B.removeAllListeners(); } catch (e) {}
        document.documentElement.classList.remove('dk-scan-on'); document.body.classList.remove('dk-scan-on'); ui.remove();
        if (err) reject(err); else resolve(val);
      }
      scanCancel = function () { end(''); };
      ui.querySelector('#dk-sc-x').onclick = function () { end(''); };
      ui.querySelector('#dk-sc-m').onclick = function () { var v = prompt('Shtrixkodni kiriting:', ''); end(v ? v.trim() : ''); };
      B.addListener('barcodeScanned', function (r) {
        var b = r && r.barcode; var v = b ? String(b.rawValue || b.displayValue || '') : '';
        if (v) end(v);
      }).then(function (l) { lis = l; if (done) l.remove(); return B.startScan(); }).catch(function (e) { end('', e); });
    });
  }
  async function googleScan(B) {
    var av = await B.isGoogleBarcodeScannerModuleAvailable();
    if (!av.available) {
      msg('Skaner moduli yuklanmoqda (bir marta, internet kerak)\u2026');
      var failed = '';
      try { B.addListener('googleBarcodeScannerModuleInstallProgress', function (e) { if (e && e.state === 3) failed = 'yuklab bo\'lmadi'; if (e && e.state === 4) failed = 'bekor qilindi'; }); } catch (e0) {}
      await B.installGoogleBarcodeScannerModule();
      for (var i = 0; i < 120 && !failed; i++) {
        await new Promise(function (r) { setTimeout(r, 1000); });
        if ((await B.isGoogleBarcodeScannerModuleAvailable()).available) break;
      }
      if (!(await B.isGoogleBarcodeScannerModuleAvailable()).available) throw new Error('Skaner moduli o\'rnatilmadi' + (failed ? ' (' + failed + ')' : ''));
    }
    var res = await B.scan();
    var b = res && res.barcodes && res.barcodes[0];
    return b ? String(b.rawValue || b.displayValue || '') : '';
  }
  async function scanCode() {
    if (!NATIVE) { msg('Skaner faqat Android ilovada ishlaydi'); return ''; }
    var B = P('BarcodeScanner'), e1 = '', e2 = '';
    try { return await liveScan(B); } catch (e) { e1 = String((e && e.message) || e); if (/cancel/i.test(e1)) return ''; }
    try { return await googleScan(B); } catch (e) { e2 = String((e && e.message) || e); if (/cancel/i.test(e2)) return ''; }
    msg('Skaner ishlamadi: ' + e1 + (e2 ? ' | ' + e2 : ''));
    var man = prompt('Skaner ishlamadi (' + e1 + ').\nShtrixkodni qo\'lda kiriting:', '');
    return man ? man.trim() : '';
  }
  window.dkScanSell = async function () {
    var code = await scanCode(); if (!code) return;
    var p = S.products.find(function (x) { return x.b && String(x.b) === code; });
    if (p) { add(p.id); msg('Qo\'shildi: ' + p.n); } else msg('Bunday shtrixkod topilmadi: ' + code);
  };
  window.dkScanFill = async function (sel) {
    var code = await scanCode(); if (!code) return;
    var i = Q(sel); if (i) { i.value = code; i.dispatchEvent(new Event('change')); }
  };
  window.dkScanStock = async function () {
    var code = await scanCode(); if (!code) return;
    var p = S.products.find(function (x) { return x.b && String(x.b) === code; });
    if (p) {
      var i = Q('#k' + p.id);
      if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); i.classList.add('dk-hl'); }
      msg('Topildi: ' + p.n + ' — kirim sonini yozing');
    } else {
      var b = Q('#b'); if (b) { b.value = code; window.scrollTo(0, 0); var n = Q('#n'); if (n) n.focus(); }
      msg('Yangi tovar: nomi va narxini kiriting');
    }
  };
  wrap('kassa', function () {
    var q = Q('#q'); if (!q || Q('#dk-scan')) return;
    var b = document.createElement('button');
    b.id = 'dk-scan'; b.className = 'dk-btn full'; b.textContent = '📷 Shtrixkodni skanerlash';
    b.onclick = function () { dkScanSell(); };
    q.insertAdjacentElement('afterend', b);
  });
  /* ================= 4. CHEK: ULASHISH / CHOP ETISH / BLUETOOTH ================= */
  function rcpLines(s, w) {
    var L = [], line = function (a, b) {
      a = String(a); b = String(b);
      var sp = w - a.length - b.length;
      return sp > 0 ? a + ' '.repeat(sp) + b : a.slice(0, Math.max(1, w - b.length - 1)) + ' ' + b;
    };
    var ctr = function (t) { t = String(t); return ' '.repeat(Math.max(0, (w - t.length) >> 1)) + t; };
    var c = S.customers.find(function (x) { return x.id == s.cid; });
    L.push(ctr(S.shop || "Do'kon")); L.push(ctr(dstr(s.t))); L.push('-'.repeat(w));
    s.items.forEach(function (i) {
      L.push(String(i.n));
      L.push(line('  ' + i.q + (i.u && i.u !== 'dona' ? ' ' + i.u : '') + ' x ' + num(i.p), num(i.p * i.q)));
    });
    L.push('-'.repeat(w));
    if (s.disc) L.push(line('Chegirma', '-' + num(s.disc)));
    L.push(line('JAMI', num(s.sum) + " so'm"));
    if (s.given > s.sum) { L.push(line('Berildi', num(s.given))); L.push(line('Qaytim', num(s.given - s.sum))); }
    L.push("To'lov: " + ({ naqd: 'naqd', karta: 'karta', nasiya: 'qarz' + (c ? ' - ' + c.n : '') }[s.pay] || s.pay));
    if (s.en) L.push('Sotuvchi: ' + s.en);
    L.push('-'.repeat(w)); L.push(ctr('Xaridingiz uchun rahmat!'));
    return L;
  }
  var lastSale = null;
  function printHtml(s) {
    var txt = rcpLines(s, 32).join('\n').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    var html = '<html><head><meta charset="utf-8"><style>@page{margin:6mm}body{margin:0}pre{font:14px/1.35 monospace;white-space:pre-wrap}</style></head><body><pre>' + txt + '</pre></body></html>';
    return P('Dokon').printHtml({ html: html, name: 'Chek ' + dstr(s.t) });
  }
  async function pickPrinter() {
    var res;
    try { res = await P('Dokon').btDevices(); } catch (e) { msg(e.message || String(e)); return ''; }
    var d = res.devices || [];
    if (!d.length) { msg('Juftlangan Bluetooth qurilma yo\'q. Printerni telefon sozlamalarida juftlang.'); return ''; }
    return new Promise(function (resolve) {
      var ov = Q('#ov'); var keep = ov.innerHTML;
      ov.innerHTML = '<div class="rc"><h2>Printerni tanlang</h2>' + d.map(function (x) {
        return '<button class="dk-btn full" data-a="' + esc(x.address) + '">🖨 ' + esc(x.name) + '</button>';
      }).join('') + '<button class="btn g" style="width:100%;margin-top:12px" id="dk-pc">Bekor qilish</button></div>';
      ov.style.display = 'flex';
      ov.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () { setCfg('btAddr', b.dataset.a); setCfg('btName', b.textContent.replace('🖨 ', '')); resolve(b.dataset.a); }; });
      Q('#dk-pc').onclick = function () { resolve(''); };
    }).then(function (a) { var ov = Q('#ov'); ov.style.display = 'none'; return a; });
  }
  async function btPrintSale(s) {
    if (!NATIVE) { msg('Bluetooth printer faqat Android ilovada'); return; }
    var a = cfg().btAddr || await pickPrinter(); if (!a) return;
    try { await P('Dokon').btPrint({ address: a, text: ascii(rcpLines(s, 32).join('\n')) }); msg('Chop etildi'); }
    catch (e) { msg(e.message || String(e)); if (confirm('Printer ulanmadi. Boshqa printer tanlaysizmi?')) { setCfg('btAddr', ''); } }
  }
  wrap('showChek', function (s) {
    lastSale = s;
    var rc = Q('#ov .rc'); if (!rc || Q('#dk-rc')) return;
    var d = document.createElement('div'); d.id = 'dk-rc'; d.className = 'dk-row';
    d.innerHTML = '<button class="dk-btn" id="dk-sh">📤 Ulashish</button>' +
      (NATIVE ? '<button class="dk-btn" id="dk-pr">🖨 Chop / PDF</button><button class="dk-btn" id="dk-bt">🔌 Bluetooth printer</button>' : '');
    var last = rc.querySelector('button:last-of-type'); rc.insertBefore(d, last);
    Q('#dk-sh').onclick = function () { shareText('Chek', rcpLines(s, 32).join('\n')); };
    if (NATIVE) {
      Q('#dk-pr').onclick = function () { printHtml(s).catch(function (e) { msg(e.message || String(e)); }); };
      Q('#dk-bt').onclick = function () { btPrintSale(s); };
      if (cfg().auto && cfg().btAddr) btPrintSale(s);
    }
  });

  /* ================= 6/9. QARZ DAFTARI: QO'NG'IROQ, SMS, TELEGRAM ================= */
  function debtMsg(c) {
    return 'Assalomu alaykum, ' + c.n + '. ' + (S.shop || "Do'kon") + " do'konidan qarzingiz " + fm(c.d) +
      (c.due ? ", to'lash muddati " + c.due : '') + ". Iltimos, to'lovni amalga oshiring. Rahmat!";
  }
  wrap('nasiya', function () {
    document.querySelectorAll('#main table tr').forEach(function (tr) {
      var inp = tr.querySelector('input[id^="t"]'); if (!inp) return;
      var c = S.customers.find(function (x) { return 't' + x.id === inp.id; }); if (!c) return;
      var td = tr.lastElementChild; if (!td || td.querySelector('.dk-act')) return;
      var ph = phone(c.t); if (!ph) return;
      var w = document.createElement('div'); w.className = 'dk-row dk-act';
      w.innerHTML = '<a class="dk-btn" href="tel:' + ph + '" aria-label="Qo\'ng\'iroq">📞</a>' +
        (c.d > 0 ? '<a class="dk-btn" href="sms:' + ph + '?body=' + encodeURIComponent(debtMsg(c)) + '" aria-label="SMS">💬</a>' +
          '<a class="dk-btn" href="https://t.me/' + ph + '" target="_blank" rel="noopener" aria-label="Telegram">✈️</a>' : '');
      td.appendChild(w);
    });
  });

  /* ================= 7. BILDIRISHNOMALAR ================= */
  var LOW = 5;
  var hash = function (s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 900000; return 10 + h; };
  async function syncNotifs() {
    if (!NATIVE || cfg().notif === false) return;
    try {
      var LN = P('LocalNotifications');
      var pend = await LN.getPending();
      if (pend.notifications && pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map(function (n) { return { id: n.id }; }) });
      var list = [], now = Date.now();
      var low = S.products.filter(function (p) { return p.q <= LOW; });
      if (low.length) list.push({ id: 1, title: '📦 Tovar tugayapti', body: low.slice(0, 6).map(function (p) { return p.n + ': ' + p.q; }).join(', ') + (low.length > 6 ? ' va yana ' + (low.length - 6) + ' ta' : ''), schedule: { on: { hour: 9, minute: 0 }, allowWhileIdle: false } });
      var today = iso(now);
      var over = S.customers.filter(function (c) { return c.d > 0 && c.due && c.due < today; });
      if (over.length) list.push({ id: 2, title: "📒 Muddati o'tgan qarzlar", body: over.length + ' ta mijoz, jami ' + fm(over.reduce(function (a, c) { return a + c.d; }, 0)), schedule: { on: { hour: 10, minute: 0 }, allowWhileIdle: false } });
      S.customers.forEach(function (c) {
        if (!(c.d > 0 && c.due)) return;
        var at = new Date(c.due + 'T09:00:00');
        if (at.getTime() > now) list.push({ id: hash(c.id), title: '📒 Bugun qarz muddati', body: c.n + ': ' + fm(c.d), schedule: { at: at, allowWhileIdle: false } });
      });
      if (list.length) await LN.schedule({ notifications: list });
    } catch (e) { console.error('notif', e); }
  }
  async function askNotifPerm() {
    if (!NATIVE || cfg().notif === false) return;
    try { var p = await P('LocalNotifications').checkPermissions(); if (p.display === 'prompt' || p.display === 'prompt-with-rationale') await P('LocalNotifications').requestPermissions(); } catch (e) {}
  }
  wrap('checkout', function () {
    var low = S.products.filter(function (p) { return p.q <= LOW; });
    var seen = lowSeen; lowSeen = low.map(function (p) { return p.id; });
    var fresh = low.filter(function (p) { return seen.indexOf(p.id) < 0; });
    if (NATIVE && fresh.length && cfg().notif !== false) {
      P('LocalNotifications').schedule({ notifications: [{ id: 3, title: '📦 Tovar tugayapti', body: fresh.map(function (p) { return p.n + ': ' + p.q + ' ta qoldi'; }).join(', '), schedule: { at: new Date(Date.now() + 1500) } }] }).catch(function () {});
    }
  });
  var lowSeen = S.products.filter(function (p) { return p.q <= LOW; }).map(function (p) { return p.id; });

  /* ================= 2. AVTOMATIK ZAXIRA (ma'lumot yo'qolmasin) ================= */
  var saveT;
  var origSave = window.save;
  window.save = function () {
    var r = origSave.apply(this, arguments);
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      if (NATIVE) P('Filesystem').writeFile({ path: 'dokon-auto-' + SKEY + '.json', data: JSON.stringify(S), directory: 'DATA', encoding: 'utf8' }).catch(function () {});
      syncNotifs();
    }, 1500);
    return r;
  };
  async function autoRestore() {
    if (!NATIVE || localStorage.getItem(SKEY) || sessionStorage.getItem('dk-restored')) return;
    try {
      var r = await P('Filesystem').readFile({ path: 'dokon-auto-' + SKEY + '.json', directory: 'DATA', encoding: 'utf8' });
      var d = JSON.parse(r.data);
      if (d && d.products) { localStorage.setItem(SKEY, JSON.stringify(d)); sessionStorage.setItem('dk-restored', '1'); location.reload(); }
    } catch (e) { /* zaxira yo'q */ }
  }

  /* ================= 5. BIOMETRIK KIRISH ================= */
  async function bioAvailable() {
    if (!NATIVE) return false;
    try { var r = await P('BiometricAuthNative').checkBiometry(); return !!(r && (r.isAvailable || r.deviceIsSecure)); } catch (e) { return false; }
  }
  async function bioAuth(reason) {
    try {
      await P('BiometricAuthNative').internalAuthenticate({ reason: reason || 'Do\'kon.uz', cancelTitle: 'Bekor qilish', allowDeviceCredential: true, androidTitle: "Do'kon.uz", androidSubtitle: reason || 'Barmoq izi bilan tasdiqlang' });
      return true;
    } catch (e) { return false; }
  }
  var lockOn = false;
  async function lockApp() {
    if (!NATIVE || !cfg().bio || lockOn) return;
    lockOn = true;
    var l = document.createElement('div'); l.className = 'dk-lock'; l.id = 'dk-lock';
    l.innerHTML = '<div style="font-size:56px">🔒</div><b>Do\'kon.uz</b><div style="opacity:.8">Ochish uchun barmoq izi yoki ekran qulfini ishlating</div><button class="dk-btn" id="dk-unlock">☝️ Ochish</button>';
    document.body.appendChild(l);
    var go1 = async function () { if (await bioAuth('Ilovani ochish')) { l.remove(); lockOn = false; } };
    Q('#dk-unlock').onclick = go1; go1();
  }
  function decorateLogin() {
    if (!NATIVE || !cfg().bio) return;
    var rc = Q('#ov .rc'); if (!rc || !Q('#lu') || Q('#dk-bio')) return;
    var e = (S.staff || []).find(function (x) { return x.id == S.cur; }); if (!e) return;
    var b = document.createElement('button'); b.id = 'dk-bio'; b.className = 'dk-btn full';
    b.textContent = '☝️ Barmoq izi bilan kirish (' + e.n + ')';
    b.onclick = async function () {
      if (!(await bioAuth('Kirish: ' + e.n))) return;
      user = e.id; S.cur = e.id; save();
      var ov = Q('#ov'); ov.style.display = 'none'; ov.style.background = '';
      setLogo(); go(tabs()[0]);
    };
    rc.appendChild(b);
  }
  wrap('login', decorateLogin);

  /* ================= 3/8. ZAXIRA FAYL, CSV, SOZLAMALAR (Hisobot sahifasi) ================= */
  function csv(rows) {
    return '\ufeff' + rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';'); }).join('\r\n');
  }
  function fromDate() { var f = new Date(); f.setHours(0, 0, 0, 0); f.setDate(f.getDate() - (per - 1)); return f.getTime(); }
  window.dkCsv = function (kind) {
    var rows, name, day = iso(Date.now());
    if (kind === 'sales') {
      rows = [['Sana', 'Chek', "To'lov", 'Mahsulot', 'Soni', 'Narx', 'Summa', 'Chegirma', 'Xodim', 'Mijoz']];
      S.sales.filter(function (s) { return s.t >= fromDate(); }).forEach(function (s) {
        var c = (S.customers.find(function (x) { return x.id == s.cid; }) || {}).n || '';
        if (s.pay === 'qarz') rows.push([dstr(s.t), s.id, "Qarz to'lovi", '', '', '', s.paid, '', s.en || '', c]);
        else s.items.forEach(function (i, k) { rows.push([dstr(s.t), s.id, s.pay, i.n, i.q, i.p, i.p * i.q, k ? '' : (s.disc || 0), s.en || '', c]); });
      });
      name = 'sotuvlar-' + day + '.csv';
    } else if (kind === 'stock') {
      rows = [['Nomi', 'Kategoriya', 'Shtrixkod', 'Sotish narxi', 'Tannarx', 'Qoldiq', 'Ombor qiymati (tannarx)']];
      S.products.forEach(function (p) { rows.push([p.n, p.k || '', p.b || '', p.p, p.c, p.q, p.c * p.q]); });
      name = 'ombor-' + day + '.csv';
    } else if (kind === 'debts') {
      rows = [['Mijoz', 'Telefon', 'Qarz', 'Muddat']];
      S.customers.filter(function (c) { return c.d > 0; }).forEach(function (c) { rows.push([c.n, c.t || '', c.d, c.due || '']); });
      name = 'qarzdorlar-' + day + '.csv';
    } else {
      rows = [['Sana', 'Sabab', 'Summa']];
      EX().filter(function (e) { return e.t >= fromDate(); }).forEach(function (e) { rows.push([dstr(e.t), e.n, e.a]); });
      name = 'xarajatlar-' + day + '.csv';
    }
    shareFile(name, csv(rows), 'text/csv', name);
  };
  window.dkShareCsv = function (name, rows) { shareFile(name, csv(rows), 'text/csv', name); };
  window.dkBackupShare = function () { var n = 'dokon-zaxira-' + iso(Date.now()) + '.json'; shareFile(n, JSON.stringify(S), 'application/json', n); };
  window.dkBackupLoad = function () {
    var f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json,text/plain';
    f.onchange = function () {
      var file = f.files && f.files[0]; if (!file) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var d = JSON.parse(r.result); if (!d.products) throw 0;
          if (!confirm('Hozirgi barcha ma\'lumot zaxiradagi bilan almashtiriladi. Davom etasizmi?')) return;
          S = d; save(); msg('Tiklandi'); hisobot();
        } catch (e) { msg('Zaxira fayli noto\'g\'ri'); }
      };
      r.readAsText(file);
    };
    f.click();
  };
  window.dkToggle = async function (k, on) {
    if (k === 'bio' && on) {
      if (!(await bioAvailable())) { msg('Telefonda barmoq izi yoki ekran qulfi sozlanmagan'); hisobot(); return; }
      if (!(await bioAuth('Biometrik kirishni yoqish'))) { hisobot(); return; }
    }
    setCfg(k, on);
    if (k === 'notif') { if (on) { await askNotifPerm(); syncNotifs(); } else if (NATIVE) { try { var LN = P('LocalNotifications'), p = await LN.getPending(); if (p.notifications.length) await LN.cancel({ notifications: p.notifications.map(function (n) { return { id: n.id }; }) }); } catch (e) {} } }
    msg(on ? 'Yoqildi' : 'O\'chirildi');
  };
  window.dkPickPrinter = async function () { await pickPrinter(); hisobot(); };
  window.dkTestPrint = function () { btPrintSale({ t: Date.now(), items: [{ n: 'Sinov chek', q: 1, p: 1000 }], sum: 1000, pay: 'naqd', given: 0, disc: 0, en: empName() }); };

  wrap('hisobot', function () {
    var m = Q('#main'); if (!m || Q('#dk-set')) return;
    var c = cfg(), chk = function (k, def) { var v = c[k] === undefined ? def : c[k]; return v ? 'checked' : ''; };
    var d = document.createElement('div'); d.id = 'dk-set'; d.className = 'pan'; d.style.marginTop = '16px';
    d.innerHTML = '<h2>📱 Ilova sozlamalari</h2>' +
      (NATIVE ? '<div class="ln"><span>☝️ Barmoq izi bilan qulf</span><input class="dk-chk" type="checkbox" ' + chk('bio', false) + ' onchange="dkToggle(\'bio\',this.checked)"></div>' +
        '<div class="ln"><span>🔔 Bildirishnomalar (tovar, qarz)</span><input class="dk-chk" type="checkbox" ' + chk('notif', true) + ' onchange="dkToggle(\'notif\',this.checked)"></div>' +
        '<div class="ln"><span>🖨 Printer: <b>' + esc(c.btName || 'tanlanmagan') + '</b></span><button class="dk-btn" onclick="dkPickPrinter()">Tanlash</button></div>' +
        '<div class="ln"><span>Savdodan keyin avto-chop</span><input class="dk-chk" type="checkbox" ' + chk('auto', false) + ' onchange="dkToggle(\'auto\',this.checked)"></div>' +
        '<div class="dk-row"><button class="dk-btn" onclick="dkTestPrint()">Sinov chek</button></div>' : '') +
      '<h2 style="margin-top:18px">📤 Zaxira va eksport</h2>' +
      '<div class="dk-row"><button class="dk-btn" onclick="dkBackupShare()">Zaxirani fayl qilib ulashish</button><button class="dk-btn" onclick="dkBackupLoad()">Fayldan tiklash</button></div>' +
      '<p class="mut" style="margin:12px 0 0;font-size:13px">CSV (Excel) — tanlangan davr uchun:</p>' +
      '<div class="dk-row"><button class="dk-btn" onclick="dkCsv(\'sales\')">Sotuvlar</button><button class="dk-btn" onclick="dkCsv(\'stock\')">Ombor</button><button class="dk-btn" onclick="dkCsv(\'debts\')">Qarzdorlar</button><button class="dk-btn" onclick="dkCsv(\'exp\')">Xarajatlar</button></div>';
    m.appendChild(d);
  });

  /* ================= ORQAGA TUGMASI, FON/QAYTISH ================= */
  if (NATIVE) {
    var App = P('App');
    App.addListener('backButton', function () {
      var ov = Q('#ov');
      if (Q('#dk-lock')) return;
      if (scanCancel) { scanCancel(); return; }
      if (Q('#dk-drawer')) { window.dkDrawerClose(); return; }
      if (document.documentElement.classList.contains('ed-open')) { window.dkEduMenu(false); return; }
      if (ov && ov.style.display === 'flex' && !Q('#lu')) { ov.style.display = 'none'; return; }
      var first = tabs()[0];
      if (user !== undefined && first && tab !== first && !Q('#lu')) { go(first); return; }
      App.exitApp();
    });
    var hiddenAt = 0;
    App.addListener('appStateChange', function (s) {
      if (!s.isActive) hiddenAt = Date.now();
      else { if (hiddenAt && Date.now() - hiddenAt > 30000) lockApp(); syncNotifs(); }
    });
    autoRestore(); askNotifPerm(); syncNotifs(); lockApp();
  }

  /* Birinchi chizilgan sahifaga ham qo'shimchalarni qo'llash */
  if (!(S.staff || []).length) go(tab); else decorateLogin();
})();
