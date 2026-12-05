const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('splashApi', {
  getPhrases: () => ipcRenderer.invoke('splash:phrases'),
});
