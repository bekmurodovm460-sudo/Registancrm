/* Telegram bot bilan sinxronlash (Supabase RPC: dokon_register / dokon_sync).
   Ilova — yagona yozuvchi: holatni serverga yuboradi, bot yozgan voqealarni (sotuv, kirim, to'lov...) qo'llaydi. */
(function () {
  'use strict';
  var URL_ = 'https://bbnakgvgoydahagiwltn.supabase.co';
  var KEY = 'sb_publishable_1Lntk6MMjadY3LSRoEr1Kg_3_FWnRi6';
  var CK = 'dokon-cloud-' + (typeof SKEY !== 'undefined' ? SKEY : 'savdo1');
  var BOT = 'dokon-bot-name';
  var busy = false, st = { chats: 0, last: 0, err: '' }, inSync = false;

  var cfg = function () { try { return JSON.parse(localStorage.getItem(CK)) || null; } catch (e) { return null; } };
  var setCfg = function (c) { if (c) localStorage.setItem(CK, JSON.stringify(c)); else localStorage.removeItem(CK); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]; }); };

  async function rpc(fn, body) {
    var r = await fetch(URL_ + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + KEY },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  function applyEvents(evs) {
    var applied = (S.evApplied = S.evApplied || []), n = 0, ids = [];
    evs.forEach(function (ev) {
      ids.push(ev.id);
      if (applied.indexOf(ev.id) >= 0) return;
      var r = window.DokonCore.applyEvent(S, ev, Date.parse(ev.created_at) || Date.now());
      applied.push(ev.id); if (r.ok) n++;
    });
    if (applied.length > 600) S.evApplied = applied.slice(-400);
    return { n: n, ids: ids };
  }

  async function sync(force) {
    var c = cfg();
    if (!c || busy || !navigator.onLine) return;
    busy = true;
    try {
      var ack = [];
      for (var round = 0; round < 4; round++) {
        var res = await rpc('dokon_sync', { p_id: c.id, p_secret: c.secret, p_state: S, p_ack: ack, p_name: S.shop || '' });
        if (!res.ok) { st.err = res.error === 'auth' ? 'Ulanish bekor qilingan' : 'Xato'; if (res.error === 'auth') setCfg(null); break; }
        st.err = ''; st.chats = res.chats; st.last = Date.now(); c.code = res.code;
        var evs = res.events || [];
        ack = [];
        if (!evs.length) break;
        var a = applyEvents(evs); ack = a.ids;
        inSync = true; try { window.save(); } finally { inSync = false; }
        if (a.n && typeof go === 'function' && typeof tab !== 'undefined') { try { go(tab); } catch (e) {} }
        if (a.n && typeof toast === 'function') toast('🤖 Botdan ' + a.n + ' ta yangi amal qo\'llandi');
      }
    } catch (e) { st.err = 'Internet yo\'q'; }
    busy = false;
    var p = document.getElementById('dk-cloud'); if (p) draw(p);
  }

  async function connect() {
    try {
      var r = await rpc('dokon_register', { p_name: S.shop || '' });
      setCfg({ id: r.id, secret: r.secret, code: r.code });
      await sync(true);
    } catch (e) { st.err = 'Ulanib bo\'lmadi: ' + e.message; }
    var p = document.getElementById('dk-cloud'); if (p) draw(p);
  }
  function disconnect() {
    if (!confirm('Bot bilan aloqa uziladi. Davom etasizmi?')) return;
    setCfg(null); var p = document.getElementById('dk-cloud'); if (p) draw(p);
  }

  function draw(p) {
    var c = cfg();
    var h = '<h2>🤖 Telegram bot</h2>';
    if (!c) {
      h += '<p class="mut" style="font-size:13px;margin:0 0 10px">Botdan hisobotni ko\'ring, sotish, kirim va qarz to\'lovini qabul qiling. Internet kerak.</p>' +
        '<div class="dk-row"><button class="dk-btn" onclick="dkCloudConnect()">🔗 Botni ulash</button></div>';
    } else {
      var bn = localStorage.getItem(BOT) || '';
      h += '<div class="ln"><span>Ulanish kodi</span><b style="font-size:22px;letter-spacing:3px">' + esc(c.code) + '</b></div>' +
        '<p class="mut" style="font-size:13px;margin:8px 0">Telegramda botingizni oching' + (bn ? ' (' + esc(bn) + ')' : '') + ' va yozing: <b>/start ' + esc(c.code) + '</b></p>' +
        '<div class="ln"><span>Ulangan chatlar</span><b>' + st.chats + '</b></div>' +
        '<div class="ln"><span>Oxirgi sinxron</span><span>' + (st.err ? '⚠️ ' + esc(st.err) : st.last ? new Date(st.last).toLocaleTimeString('uz') : '…') + '</span></div>' +
        '<div class="dk-row"><button class="dk-btn" onclick="dkCloudSync()">🔄 Hozir sinxronlash</button><button class="dk-btn" onclick="dkCloudOff()">🔌 Uzish</button></div>';
    }
    if (!c && st.err) h += '<p style="color:#c0392b;font-size:13px">' + esc(st.err) + '</p>';
    p.innerHTML = h;
  }
  window.dkCloudConnect = connect; window.dkCloudSync = function () { sync(true); }; window.dkCloudOff = disconnect;

  var oh = window.hisobot;
  if (typeof oh === 'function') window.hisobot = function () {
    var r = oh.apply(this, arguments);
    var m = document.getElementById('main');
    if (m && !document.getElementById('dk-cloud')) { var d = document.createElement('div'); d.id = 'dk-cloud'; d.className = 'pan'; d.style.marginTop = '16px'; draw(d); m.appendChild(d); }
    return r;
  };

  var os = window.save, t;
  window.save = function () {
    var r = os.apply(this, arguments);
    if (!inSync && cfg()) { clearTimeout(t); t = setTimeout(function () { sync(); }, 3000); }
    return r;
  };
  setInterval(function () { if (cfg() && !document.hidden) sync(); }, 20000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
  window.addEventListener('online', function () { sync(); });
  if (cfg()) setTimeout(sync, 1500);
  window.DokonCloud = { sync: sync, cfg: cfg, connect: connect };
})();
