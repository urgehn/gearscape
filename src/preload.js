const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('osrsAPI', {
  getHiscores: (username) => ipcRenderer.invoke('osrs-hiscores', username),
});
