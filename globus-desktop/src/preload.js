// Faqat brauzer paneli (ui.html) uchun. Ochilgan saytlarga hech qanday preload berilmaydi.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('globus', {
  send: (action, value) => ipcRenderer.send('ui', action, value),
  onState: callback => ipcRenderer.on('state', (_e, state) => callback(state)),
  onFocusAddress: callback => ipcRenderer.on('focus-address', () => callback()),
});
