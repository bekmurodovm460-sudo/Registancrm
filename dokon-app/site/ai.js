/* Rasm orqali tovar qo'shish: rasmga olinadi → AI (edge function dokon-ai) tovarni taniydi → narx va sonini yozib saqlanadi.
   Ombor sahifasida "📷 Rasm bilan qo'shish" tugmasi. Do'kon bulutga ulangan bo'lishi kerak (Telegram bot bilan bir xil ro'yxat). */
(function () {
  'use strict';
  var API = 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/dokon-ai';
  var Q = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); };
  var UNITS = ['dona', 'kg', 'l', 'm', 'pachka', 'quti'];
  var A = { items: [] };
  window.AI_ = A;
  var norm = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9а-я]+/g, ''); };
  var ov = function (h) { var o = Q('#ov'); o.innerHTML = '<div class="rc">' + h + '</div>'; o.style.display = 'flex'; };
  var close = function () { Q('#ov').style.display = 'none'; };

  /* rasmni kichraytirish: uzun tomoni 1024 px, JPEG */
  function shrink(file, max) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', 0.82).split(',')[1]);
      };
      im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Rasm ochilmadi')); };
      im.src = url;
    });
  }
  function pick(capture) {
    return new Promise(function (resolve) {
      var f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; if (capture) f.setAttribute('capture', 'environment');
      f.onchange = function () { resolve(f.files && f.files[0]); }; f.click();
    });
  }
  function msg(t) { if (typeof toast === 'function') toast(t); }

  window.dkAiStart = function () {
    ov('<h2>📷 Rasm bilan qo‘shish</h2><p class="mut" style="margin:0 0 12px;font-size:14px">Tovarni suratga oling: nomi, toifasi va birligini AI o‘zi aniqlaydi. Bir suratda bir nechta tovar bo‘lishi mumkin. Narx va sonini o‘zingiz yozasiz.</p>' +
      '<button class="btn" style="width:100%" onclick="dkAiGo(true)">📸 Kamera</button><button class="btn g" style="width:100%;margin-top:8px" onclick="dkAiGo(false)">🖼 Galereyadan</button><button class="btn g" style="width:100%;margin-top:8px" onclick="dkAiClose()">Yopish</button>');
  };
  window.dkAiClose = close;

  window.dkAiGo = async function (cam) {
    var C = window.DokonCloud; if (!C) { msg('Bulut moduli yuklanmadi'); return; }
    var file = await pick(cam); if (!file) return;
    var c = C.cfg();
    if (!c) {
      if (!confirm('Rasmni tanish uchun do‘kon onlayn ro‘yxatdan o‘tadi (Telegram bot bilan bir xil). Davom etasizmi?')) return;
      ov('<h2>⏳ Ulanmoqda…</h2>'); await C.connect(); c = C.cfg();
      if (!c) { ov('<h2>Ulanib bo‘lmadi</h2><p class="mut">Internetni tekshiring va qayta urinib ko‘ring.</p><button class="btn g" style="width:100%" onclick="dkAiClose()">Yopish</button>'); return; }
    }
    ov('<h2>🤖 Rasm tahlil qilinmoqda…</h2><p class="mut">Bir necha soniya kuting.</p>');
    var out;
    try {
      var b64 = await shrink(file, 1024);
      var r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: c.id, secret: c.secret, image: b64, mime: 'image/jpeg', store: (window.STORES && STORES[S.type] ? STORES[S.type].n : '') }) });
      out = await r.json();
    } catch (e) { out = { ok: false, error: 'net' }; }
    if (!out.ok) {
      var m = { ai_not_configured: 'AI hali sozlanmagan. Asoschi AI kalitini kiritishi kerak.', limit: 'Bugungi limit tugadi (kuniga ' + (out.limit || 60) + ' ta rasm). Ertaga davom eting.', auth: 'Do‘kon ulanishi bekor qilingan. Hisobot → Telegram bot bo‘limidan qayta ulang.', net: 'Internet yo‘q yoki server javob bermadi.', too_big: 'Rasm juda katta.', upstream: 'AI xizmati vaqtincha ishlamayapti. Birozdan keyin urinib ko‘ring.' }[out.error] || 'Xato yuz berdi.';
      ov('<h2>Tanib bo‘lmadi</h2><p class="mut">' + esc(m) + '</p><button class="btn" style="width:100%" onclick="dkAiStart()">Qayta urinish</button><button class="btn g" style="width:100%;margin-top:8px" onclick="dkAiClose()">Yopish</button>'); return;
    }
    A.items = out.items || [];
    if (!A.items.length) { ov('<h2>Tovar topilmadi</h2><p class="mut">Tovarni yaqinroq va yorug‘roq suratga oling.</p><button class="btn" style="width:100%" onclick="dkAiStart()">Qayta urinish</button><button class="btn g" style="width:100%;margin-top:8px" onclick="dkAiClose()">Yopish</button>'); return; }
    draw();
  };

  function existing(it) {
    return S.products.find(function (p) { return (it.barcode && p.b && String(p.b) === it.barcode) || norm(p.n) === norm(it.name); });
  }
  function draw() {
    if (!A.items.length) { close(); if (typeof ombor === 'function') ombor(); return; }
    ov('<h2>🤖 Topilgan tovarlar</h2><p class="mut" style="margin:0 0 8px;font-size:13px">Nomini tekshiring, narx va sonini yozing.</p>' + A.items.map(function (it, i) {
      var ex = existing(it), low = it.confidence < 0.5;
      return '<div class="pan" style="margin:8px 0;padding:12px" data-i="' + i + '"><div style="display:flex;gap:8px;align-items:center"><span style="font-size:30px">' + esc(it.emoji || '📦') + '</span><input id="an' + i + '" value="' + esc(it.name) + '" style="flex:1;font-weight:700"></div>' +
        (low ? '<p style="margin:4px 0;font-size:12px;color:#a8620a">⚠️ AI ishonchi past — nomini tekshiring.</p>' : '') +
        (ex ? '<p style="margin:4px 0;font-size:13px;color:#2f7d4f">✓ Omborda bor: ' + esc(ex.n) + ' (qoldiq ' + ex.q + '). Soni kirim bo‘lib qo‘shiladi.</p>' : '') +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px"><input id="ak' + i + '" value="' + esc(it.category) + '" placeholder="Kategoriya"><select id="au' + i + '">' + UNITS.map(function (u) { return '<option' + (u === it.unit ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select>' +
        '<input id="ab' + i + '" value="' + esc(it.barcode) + '" placeholder="Shtrixkod" inputmode="numeric"><input id="aq' + i + '" type="number" min="0" step="any" inputmode="decimal" placeholder="Soni">' +
        (ex ? '' : '<input id="ap' + i + '" type="number" min="0" inputmode="decimal" placeholder="Sotish narxi"><input id="ac' + i + '" type="number" min="0" inputmode="decimal" placeholder="Tannarxi">') + '</div>' +
        (it.note ? '<p class="mut" style="margin:6px 0 0;font-size:12px">' + esc(it.note) + '</p>' : '') +
        '<div class="dk-row" style="margin-top:8px"><button class="btn" onclick="dkAiAdd(' + i + ')">' + (ex ? '＋ Kirim' : '＋ Qo‘shish') + '</button><button class="btn g" onclick="dkAiSkip(' + i + ')">O‘tkazish</button></div></div>';
    }).join('') + '<button class="btn g" style="width:100%;margin-top:6px" onclick="dkAiClose();ombor()">Tayyor</button>');
  }
  window.dkAiSkip = function (i) { A.items.splice(i, 1); draw(); };
  window.dkAiAdd = function (i) {
    var it = A.items[i]; if (!it) return;
    var v = function (id) { var e = Q('#' + id + i); return e ? e.value.trim() : ''; };
    var name = v('an'), q = parseFloat(v('aq')) || 0;
    if (!name) { msg('Nomini yozing'); return; }
    var ex = existing({ name: name, barcode: v('ab') });
    if (ex) {
      if (!(q > 0)) { msg('Kirim sonini yozing'); return; }
      ex.q = Math.round((ex.q + q) * 1000) / 1000; msg('Kirim saqlandi: ' + ex.n);
    } else {
      var p = parseFloat(v('ap')); if (!(p > 0)) { msg('Sotish narxini yozing'); return; }
      S.products.push({ id: uid(), n: name, e: it.emoji || (typeof guessE === 'function' ? guessE(name) : ''), b: v('ab'), k: v('ak'), x: it.note || '', u: v('au') || 'dona', w: 0, p: p, c: parseFloat(v('ac')) || 0, q: q });
      msg('Tovar qo‘shildi: ' + name);
    }
    save(); A.items.splice(i, 1); draw();
  };

  /* Ombor sahifasiga tugma */
  var oo = window.ombor;
  if (typeof oo === 'function') window.ombor = function () {
    var r = oo.apply(this, arguments);
    var m = Q('#main');
    if (m && !Q('#dk-ai')) {
      var first = m.querySelector('.pan'), d = document.createElement('div'); d.id = 'dk-ai'; d.style.margin = '0 0 12px';
      d.innerHTML = '<button class="btn g" style="width:100%" onclick="dkAiStart()">📷 Rasm bilan qo‘shish (AI)</button>';
      if (first) first.parentNode.insertBefore(d, first); else m.appendChild(d);
    }
    return r;
  };
})();
