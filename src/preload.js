const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFile: () => ipcRenderer.invoke('excel:pick'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  loadExcel: (filePath) => ipcRenderer.invoke('excel:load', filePath),
  getRows: (sheet, start, count) => ipcRenderer.invoke('excel:rows', { sheet, start, count }),
  createReport: (logic) => ipcRenderer.invoke('report:create', logic),
  getReportEntries: (reportId, sheet, start, count) =>
    ipcRenderer.invoke('report:entries', { reportId, sheet, start, count }),
  getReportSummary: (reportId, sheet, start, count) =>
    ipcRenderer.invoke('report:summary', { reportId, sheet, start, count }),
  toggleReportGroup: (reportId, sheet, groupId) =>
    ipcRenderer.invoke('report:toggle', { reportId, sheet, groupId }),
  onProgress: (cb) => ipcRenderer.on('excel:progress', (_e, p) => cb(p)),
  importLogics: () => ipcRenderer.invoke('logic:import'),
  exportLogics: (text) => ipcRenderer.invoke('logic:export', text),
  confirmLogicReplacement: () => ipcRenderer.invoke('logic:confirm-replace'),
});
