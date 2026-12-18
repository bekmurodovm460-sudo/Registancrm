/* Registan Imtihon (Android) — Telegram.WebApp o'rinbosari.
 * Ilova telegram-web-app.js so'rovini ushlab, oldiga window.__REGAPP (token, foydalanuvchi, mavzu) qo'shib shu faylni beradi.
 * Sahifa (web/miniapp.html) Telegram ichidagidek ishlaydi: initData = "app:<token>", server uni ilova sessiyasi sifatida taniydi. */
(function () {
  'use strict';
  var C = window.__REGAPP || {};
  try { delete window.__REGAPP; } catch (e) { window.__REGAPP = undefined; }
  var B = window.RegAppBridge || null;
  var cbs = {}, seq = 0, handlers = {};
  var user = C.user || {};

  function call(n, a, b) {
    try {
      if (!B || typeof B[n] !== 'function') return;
      if (a === undefined) return B[n]();
      if (b === undefined) return B[n](a);
      return B[n](a, b);
    } catch (e) { /* ko'prik yo'q */ }
  }
  function reg(fn) { var id = ++seq; cbs[id] = fn; return id; }
  function emit(ev, arg) {
    (handlers[ev] || []).slice().forEach(function (f) { try { f.call(WebApp, arg); } catch (e) { console.error(e); } });
  }
  function noop() { return this; }

  var BackButton = {
    isVisible: false,
    show: function () { BackButton.isVisible = true; call('setBack', true); return BackButton; },
    hide: function () { BackButton.isVisible = false; call('setBack', false); return BackButton; },
    onClick: function (f) { WebApp.onEvent('backButtonClicked', f); return BackButton; },
    offClick: function (f) { WebApp.offEvent('backButtonClicked', f); return BackButton; }
  };
  var MainButton = {
    text: '', isVisible: false, isActive: true,
    setText: function (t) { MainButton.text = t; return MainButton; },
    show: noop, hide: noop, enable: noop, disable: noop, showProgress: noop, hideProgress: noop, setParams: noop,
    onClick: noop, offClick: noop
  };

  var WebApp = {
    initData: C.token ? 'app:' + C.token : '',
    initDataUnsafe: { user: { id: user.id || 0, first_name: user.first_name || '', username: user.username || '' } },
    version: '8.0',
    platform: 'android',
    colorScheme: C.dark ? 'dark' : 'light',
    themeParams: {},
    isExpanded: true,
    viewportHeight: window.innerHeight,
    viewportStableHeight: window.innerHeight,
    headerColor: '#F2642A',
    backgroundColor: '#f6f3f0',
    BackButton: BackButton,
    MainButton: MainButton,
    SecondaryButton: MainButton,
    HapticFeedback: {
      impactOccurred: function () { call('haptic', 'impact'); return WebApp.HapticFeedback; },
      notificationOccurred: function (t) { call('haptic', String(t || 'success')); return WebApp.HapticFeedback; },
      selectionChanged: function () { call('haptic', 'select'); return WebApp.HapticFeedback; }
    },
    isVersionAtLeast: function () { return true; },
    ready: function () { call('ready'); },
    expand: function () {},
    close: function () { call('close'); },
    enableClosingConfirmation: function () {},
    disableClosingConfirmation: function () {},
    setHeaderColor: function (c) { WebApp.headerColor = c; call('setHeaderColor', String(c)); },
    setBackgroundColor: function (c) { WebApp.backgroundColor = c; call('setBgColor', String(c)); },
    setBottomBarColor: function () {},
    onEvent: function (ev, f) { if (typeof f === 'function') (handlers[ev] = handlers[ev] || []).push(f); },
    offEvent: function (ev, f) { handlers[ev] = (handlers[ev] || []).filter(function (x) { return x !== f; }); },
    showConfirm: function (msg, cb) { call('confirm', reg(function (ok) { if (cb) cb(!!ok); }), String(msg)); },
    showAlert: function (msg, cb) { call('alert', reg(function () { if (cb) cb(); }), String(msg)); },
    showPopup: function (p, cb) {
      p = p || {};
      var btns = p.buttons || [];
      var msg = (p.title ? p.title + '\n\n' : '') + (p.message || '');
      if (btns.length < 2) return WebApp.showAlert(msg, function () { if (cb) cb(btns[0] && btns[0].id || ''); });
      var okBtn = btns.filter(function (b) { return b.type !== 'cancel' && b.type !== 'close'; })[0] || btns[0];
      WebApp.showConfirm(msg, function (ok) { if (cb) cb(ok ? (okBtn.id || '') : ''); });
    },
    openLink: function (url) { call('openLink', String(url)); },
    openTelegramLink: function (url) { call('openLink', String(url)); },
    // Ilovada telefon raqamini bot orqali ulashamiz: bot ochiladi (/start pjoin), qaytilganda cb(true)
    requestContact: function (cb) { call('requestContact', reg(function (ok) { if (cb) cb(!!ok, { status: ok ? 'sent' : 'cancelled' }); })); },
    sendData: function () {},
    switchInlineQuery: function () {}
  };

  window.Telegram = { WebApp: WebApp, WebView: { isIframe: false, postEvent: function () {}, receiveEvent: function () {} }, Utils: {} };

  window.RegApp = {
    ver: C.ver || '', code: C.code || 0, device: C.device || '', bot: C.bot || '',
    user: { id: user.id || 0, first_name: user.first_name || '', username: user.username || '' },
    _cb: function (id, v) { var f = cbs[id]; delete cbs[id]; if (f) f(v); },
    _theme: function (dark) { WebApp.colorScheme = dark ? 'dark' : 'light'; emit('themeChanged'); },
    onBack: null, // sahifa o'rnatadi: true qaytarsa — «orqaga» shu yerda bajarildi
    _back: function () {
      try { if (typeof window.RegApp.onBack === 'function' && window.RegApp.onBack() === true) return true; } catch (e) {}
      if (BackButton.isVisible && (handlers.backButtonClicked || []).length) { emit('backButtonClicked'); return true; }
      return false;
    },
    reload: function () { call('reload'); },
    openBot: function () { call('openBot'); },
    logout: function () { call('logout'); },
    checkUpdate: function () { call('checkUpdate'); }
  };

  // Sessiya bekor qilingan/eskirgan bo'lsa (401, code: "session") — ilova kirish ekraniga qaytadi
  var f0 = window.fetch;
  if (f0) window.fetch = function (input) {
    return f0.apply(this, arguments).then(function (res) {
      try {
        var u = typeof input === 'string' ? input : (input && input.url) || '';
        if (res.status === 401 && u.indexOf('/functions/v1/miniapp') > 0) {
          res.clone().json().then(function (j) { if (j && j.code === 'session') call('sessionExpired'); }).catch(function () {});
        }
      } catch (e) {}
      return res;
    });
  };
  window.addEventListener('resize', function () {
    WebApp.viewportHeight = WebApp.viewportStableHeight = window.innerHeight;
    emit('viewportChanged', { isStateStable: true });
  });
})();
