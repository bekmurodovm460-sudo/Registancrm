const { app, BrowserWindow, WebContentsView, Menu, ipcMain, shell, dialog, session, clipboard } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const { resolve } = require('./address');
const createStore = require('./store');

const HOME = pathToFileURL(path.join(__dirname, 'home.html')).href;
const BAR = 84; // ui.html balandligi
const isWeb = url => /^https?:\/\//i.test(url);
const isHome = url => url === HOME || url.startsWith(HOME + '?');

let win;
let store;
let current = null;
const tabs = []; // WebContentsView

const page = () => current && current.webContents;

function pushState(switched = false) {
  if (!win || win.isDestroyed() || !current) return;
  const wc = page();
  const url = wc.getURL();
  win.webContents.send('state', {
    switched,
    current: wc.id,
    tabs: tabs.map(v => ({ id: v.webContents.id, title: v.webContents.getTitle() || 'Yangi varaq', loading: v.webContents.isLoading() })),
    url: !url || isHome(url) ? '' : url,
    back: wc.navigationHistory.canGoBack(),
    forward: wc.navigationHistory.canGoForward(),
    bookmarked: store.has('bookmarks', url),
  });
  win.setTitle((wc.getTitle() || 'Yangi varaq') + ' — Registan Globus');
}

function layout() {
  if (!current) return;
  const { width, height } = win.getContentBounds();
  const full = current.fullscreen;
  current.setBounds({ x: 0, y: full ? 0 : BAR, width, height: full ? height : Math.max(0, height - BAR) });
}

function select(view) {
  if (current && current !== view) win.contentView.removeChildView(current);
  current = view;
  win.contentView.addChildView(view);
  layout();
  pushState(true);
  view.webContents.focus();
}

function createView(options = {}) {
  const view = new WebContentsView({
    ...options,
    webPreferences: { ...options.webPreferences, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  view.setBackgroundColor('#ffffff');
  const wc = view.webContents;
  tabs.push(view);

  // Saytlar faqat http/https (va bosh sahifa)ga o'ta oladi
  const guard = (event, url) => {
    if (isWeb(url) || isHome(url) || url === 'about:blank' || url.startsWith('blob:')) return;
    event.preventDefault();
    if (/^(mailto|tel|tg):/i.test(url)) shell.openExternal(url);
  };
  wc.on('will-navigate', (e, url) => guard(e, url));
  wc.on('will-redirect', (e, url) => guard(e, url));

  // Yangi oyna so'ragan havolalar yangi varaqda ochiladi (kirish oynalari ishlashi uchun opener saqlanadi)
  wc.setWindowOpenHandler(({ url }) => {
    if (!isWeb(url) && url !== 'about:blank' && !url.startsWith('blob:')) return { action: 'deny' };
    return {
      action: 'allow',
      createWindow: opts => {
        const child = createView(opts);
        select(child);
        return child.webContents;
      },
    };
  });

  const record = () => {
    const url = wc.getURL();
    if (isWeb(url)) store.prepend('history', wc.getTitle(), url, 500);
    pushState();
  };
  wc.on('did-navigate', record);
  wc.on('did-navigate-in-page', record);
  wc.on('page-title-updated', record);
  wc.on('did-start-loading', () => pushState());
  wc.on('did-stop-loading', () => pushState());
  wc.on('enter-html-full-screen', () => { view.fullscreen = true; win.setFullScreen(true); layout(); });
  wc.on('leave-html-full-screen', () => { view.fullscreen = false; win.setFullScreen(false); layout(); });
  wc.on('context-menu', (_e, info) => contextMenu(wc, info));
  wc.on('render-process-gone', () => closeTab(view));
  wc.on('destroyed', () => closeTab(view)); // window.close()
  return view;
}

function newTab(url = HOME) {
  const view = createView();
  view.webContents.loadURL(url).catch(() => {});
  select(view);
  if (url === HOME) {
    win.webContents.focus();
    win.webContents.send('focus-address');
  }
}

function closeTab(view) {
  const index = tabs.indexOf(view);
  if (index < 0 || !win || win.isDestroyed()) return;
  tabs.splice(index, 1);
  const wasCurrent = view === current;
  if (wasCurrent) {
    win.contentView.removeChildView(view);
    current = null;
  }
  if (!view.webContents.isDestroyed()) view.webContents.close();
  if (!tabs.length) newTab();
  else if (wasCurrent) select(tabs[Math.min(index, tabs.length - 1)]);
  else pushState();
}

function contextMenu(wc, info) {
  const items = [];
  if (isWeb(info.linkURL)) {
    items.push(
      { label: 'Havolani yangi varaqda ochish', click: () => newTab(info.linkURL) },
      { label: 'Havoladan nusxa olish', click: () => clipboard.writeText(info.linkURL) },
      { type: 'separator' });
  }
  if (info.mediaType === 'image' && info.srcURL) items.push({ label: 'Rasmni yuklab olish', click: () => wc.downloadURL(info.srcURL) });
  if (info.selectionText.trim()) {
    items.push({ label: 'Google’dan qidirish', click: () => newTab(resolve(info.selectionText.replace(/\s+/g, ' '))) });
  }
  if (info.isEditable) items.push({ role: 'cut', label: 'Kesish' }, { role: 'paste', label: 'Qo‘yish' });
  items.push({ role: 'copy', label: 'Nusxa olish' }, { role: 'selectAll', label: 'Hammasini tanlash' });
  Menu.buildFromTemplate(items).popup({ window: win });
}

function toggleBookmark() {
  const url = page().getURL();
  if (!isWeb(url)) return;
  if (store.has('bookmarks', url)) store.remove('bookmarks', url);
  else store.prepend('bookmarks', page().getTitle(), url, 500);
  pushState();
}

const listMenu = (key, limit) => {
  const items = store.list(key).slice(0, limit).map(x => ({
    label: x.title.slice(0, 70).replace(/&/g, '&&'),
    click: () => page().loadURL(x.url).catch(() => {}),
  }));
  return items.length ? items : [{ label: 'Hozircha bo‘sh', enabled: false }];
};

async function clearData() {
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Tozalash', 'Bekor qilish'], defaultId: 1, cancelId: 1,
    message: 'Tarix, kesh va cookie o‘chirilsinmi?', detail: 'Saytlardagi hisoblardan chiqib ketasiz.',
  });
  if (response !== 0) return;
  store.clear('history');
  await session.defaultSession.clearStorageData();
  await session.defaultSession.clearCache();
  tabs.forEach(v => v.webContents.navigationHistory.clear());
  pushState();
}

function appMenu() {
  const focusAddress = () => { win.webContents.focus(); win.webContents.send('focus-address'); };
  const cycle = step => select(tabs[(tabs.indexOf(current) + step + tabs.length) % tabs.length]);
  const zoom = delta => page().setZoomLevel(delta ? page().getZoomLevel() + delta : 0);
  const back = () => page().navigationHistory.goBack();
  const forward = () => page().navigationHistory.goForward();
  return Menu.buildFromTemplate([
    { label: 'Varaq', submenu: [
      { label: 'Yangi varaq', accelerator: 'CmdOrCtrl+T', click: () => newTab() },
      { label: 'Varaqni yopish', accelerator: 'CmdOrCtrl+W', click: () => closeTab(current) },
      { label: 'Keyingi varaq', accelerator: 'Ctrl+Tab', click: () => cycle(1) },
      { label: 'Oldingi varaq', accelerator: 'Ctrl+Shift+Tab', click: () => cycle(-1) },
      { label: 'Manzil satri', accelerator: 'CmdOrCtrl+L', click: focusAddress },
      { label: 'Chop etish', accelerator: 'CmdOrCtrl+P', click: () => page().print() },
    ] },
    { label: 'Ko‘rinish', submenu: [
      { label: 'Orqaga', accelerator: 'Alt+Left', click: back },
      { label: 'Oldinga', accelerator: 'Alt+Right', click: forward },
      { label: 'Yangilash', accelerator: 'F5', click: () => page().reload() },
      { label: 'Yangilash (Ctrl+R)', accelerator: 'CmdOrCtrl+R', click: () => page().reload() },
      { label: 'Kattalashtirish', accelerator: 'CmdOrCtrl+=', click: () => zoom(0.5) },
      { label: 'Kichiklashtirish', accelerator: 'CmdOrCtrl+-', click: () => zoom(-0.5) },
      { label: 'Asl o‘lcham', accelerator: 'CmdOrCtrl+0', click: () => zoom(0) },
      { role: 'togglefullscreen', label: 'To‘liq ekran' },
    ] },
    { label: 'Xatcho‘plar', submenu: [
      { label: 'Qo‘shish / olib tashlash', accelerator: 'CmdOrCtrl+D', click: toggleBookmark },
      { type: 'separator' },
      ...listMenu('bookmarks', 30),
    ] },
    { label: 'Tarix', submenu: listMenu('history', 25) },
    { label: 'Yana', submenu: [
      { label: 'Yuklab olinganlar papkasi', click: () => shell.openPath(app.getPath('downloads')) },
      { label: 'Ma’lumotlarni tozalash…', click: clearData },
      { type: 'separator' },
      { role: 'quit', label: 'Chiqish' },
    ] },
  ]);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 800, minWidth: 500, minHeight: 300,
    title: 'Registan Globus', icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true },
  });
  Menu.setApplicationMenu(appMenu());
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui.html'));
  win.on('resize', layout);
  win.on('closed', () => { win = null; current = null; tabs.splice(0); });
  const urls = process.argv.slice(1).filter(isWeb);
  if (urls.length) urls.forEach(u => newTab(u));
  else newTab();
}

ipcMain.on('ui', (event, action, value) => {
  if (!win || event.sender !== win.webContents) return;
  const view = tabs.find(v => v.webContents.id === value);
  switch (action) {
    case 'ready': pushState(true); break;
    case 'new': newTab(); break;
    case 'select': if (view) select(view); break;
    case 'close': if (view) closeTab(view); break;
    case 'go': { const url = resolve(value); if (url) { page().loadURL(url).catch(() => {}); page().focus(); } break; }
    case 'back': page().navigationHistory.goBack(); break;
    case 'forward': page().navigationHistory.goForward(); break;
    case 'reload': page().reload(); break;
    case 'home': page().loadURL(HOME).catch(() => {}); break;
    case 'bookmark': toggleBookmark(); break;
    case 'menu': appMenu().popup({ window: win }); break;
  }
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    argv.filter(isWeb).forEach(u => newTab(u));
  });
  app.whenReady().then(() => {
    store = createStore(path.join(app.getPath('userData'), 'globus.json'));
    // Ayrim saytlar (Google kirish) "Electron" belgisi bor brauzerni rad etadi
    app.userAgentFallback = app.userAgentFallback.replace(/ (registan-globus|RegistanGlobus|Registan Globus|Electron)\/\S+/gi, '');
    // Kamera, mikrofon va boshqalar: faqat foydalanuvchi ruxsati bilan
    const free = ['fullscreen', 'clipboard-sanitized-write'];
    const ask = { media: 'kamera yoki mikrofondan', notifications: 'bildirishnomalardan', geolocation: 'joylashuvingizdan' };
    session.defaultSession.setPermissionRequestHandler(async (wc, permission, done, details) => {
      if (free.includes(permission)) return done(true);
      if (!ask[permission] || !win) return done(false);
      const { response } = await dialog.showMessageBox(win, {
        type: 'question', buttons: ['Ruxsat berish', 'Rad etish'], defaultId: 1, cancelId: 1,
        message: `Sayt ${ask[permission]} foydalanmoqchi`, detail: details.requestingUrl,
      });
      done(response === 0);
    });
    createWindow();
    app.on('activate', () => { if (!win) createWindow(); });
  });
  app.on('before-quit', () => store && store.flush());
  app.on('window-all-closed', () => app.quit());
}
