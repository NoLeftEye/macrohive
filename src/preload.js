const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFile: () => ipcRenderer.invoke('excel:pick'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  loadExcel: (filePath) => ipcRenderer.invoke('excel:load', filePath),
  getRows: (sheet, start, count) => ipcRenderer.invoke('excel:rows', { sheet, start, count }),
  onProgress: (cb) => ipcRenderer.on('excel:progress', (_e, p) => cb(p)),
  importLogics: () => ipcRenderer.invoke('logic:import'),
  exportLogics: (text) => ipcRenderer.invoke('logic:export', text),
  confirmLogicReplacement: () => ipcRenderer.invoke('logic:confirm-replace'),
});
