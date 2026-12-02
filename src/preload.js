const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFile: () => ipcRenderer.invoke('excel:pick'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  loadExcel: (filePath) => ipcRenderer.invoke('excel:load', filePath),
  loadApi: (config) => ipcRenderer.invoke('api:load', config),
  testApi: (config) => ipcRenderer.invoke('api:test', config),
  openProject: () => ipcRenderer.invoke('project:open'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setAccentColor: (color) => ipcRenderer.invoke('settings:set-accent', color),
  getRows: (sheet, start, count, sort = null) => ipcRenderer.invoke('excel:rows', { sheet, start, count, sort }),
  getTypingProfile: (sheet) => ipcRenderer.invoke('typing:profile', sheet),
  applyColumnType: (sheet, column, columnType, revision) =>
    ipcRenderer.invoke('typing:apply', { sheet, column, columnType, revision }),
  importTyping: (revision) => ipcRenderer.invoke('typing:import', revision),
  exportTyping: () => ipcRenderer.invoke('typing:export'),
  createReport: (logic) => ipcRenderer.invoke('report:create', logic),
  getReportEntries: (reportId, sheet, start, count) =>
    ipcRenderer.invoke('report:entries', { reportId, sheet, start, count }),
  getReportSummary: (reportId, sheet, start, count, sort = null) =>
    ipcRenderer.invoke('report:summary', { reportId, sheet, start, count, sort }),
  toggleReportGroup: (reportId, sheet, groupId) =>
    ipcRenderer.invoke('report:toggle', { reportId, sheet, groupId }),
  exportReport: (reportId, selections) => ipcRenderer.invoke('report:export', { reportId, selections }),
  onProgress: (cb) => ipcRenderer.on('excel:progress', (_e, p) => cb(p)),
  importLogics: () => ipcRenderer.invoke('logic:import'),
  exportLogics: (text) => ipcRenderer.invoke('logic:export', text),
  confirmLogicReplacement: () => ipcRenderer.invoke('logic:confirm-replace'),
});
