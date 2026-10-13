// Preload: the only bridge between the sandboxed renderer and the main process.
// It exposes named calls, never ipcRenderer itself.
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('gearscape', {
  ready: () => ipcRenderer.send('gs:ready'),
});
