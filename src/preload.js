const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFile: () => ipcRenderer.invoke('excel:pick'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  listExcelSheets: (filePath) => ipcRenderer.invoke('excel:sheets', filePath),
  loadExcel: (filePath, sheetNames, replaceId = null) =>
    ipcRenderer.invoke('excel:load', { filePath, sheetNames, replaceId }),
  loadApi: (config) => ipcRenderer.invoke('api:load', config),
  addCalculatedColumn: (sheet, name, formula) => ipcRenderer.invoke('calc:add', { sheet, name, formula }),
  updateCalculatedColumn: (sheet, column, formula) => ipcRenderer.invoke('calc:update', { sheet, column, formula }),
  removeCalculatedColumn: (sheet, column) => ipcRenderer.invoke('calc:remove', { sheet, column }),
  refreshApi: (sourceId) => ipcRenderer.invoke('api:refresh', sourceId),
  scheduleApi: (sourceId, seconds) => ipcRenderer.invoke('api:schedule', { sourceId, seconds }),
  onScheduleEvent: (callback) => ipcRenderer.on('api:schedule-event', (_event, value) => callback(value)),
  testApi: (config) => ipcRenderer.invoke('api:test', config),
  openProject: () => ipcRenderer.invoke('project:open'),
  startupReady: () => ipcRenderer.send('startup:ready'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setAppearanceColor: (role, color) => ipcRenderer.invoke('settings:set-color', { role, color }),
  getRows: (sheet, start, count, sort = null) => ipcRenderer.invoke('excel:rows', { sheet, start, count, sort }),
  prepareDataView: (sheet, filters, sort = null, revision = null) =>
    ipcRenderer.invoke('data:view', { sheet, filters, sort, revision }),
  validateDataFilters: (sheet, filters) => ipcRenderer.invoke('data:validate', { sheet, filters }),
  getDataViewRows: (viewId, start, count) => ipcRenderer.invoke('data:rows', { viewId, start, count }),
  getTypingProfile: (sheet) => ipcRenderer.invoke('typing:profile', sheet),
  applyColumnType: (sheet, column, columnType, revision) =>
    ipcRenderer.invoke('typing:apply', { sheet, column, columnType, revision }),
  importTyping: (revision) => ipcRenderer.invoke('typing:import', revision),
  exportTyping: () => ipcRenderer.invoke('typing:export'),
  createReport: (logic) => ipcRenderer.invoke('report:create', logic),
  getReportEntries: (reportId, sheet, start, count) =>
    ipcRenderer.invoke('report:entries', { reportId, sheet, start, count }),
  getReportSummary: (reportId, sheet, start, count, sort = null, includeTotals = false) =>
    ipcRenderer.invoke('report:summary', { reportId, sheet, start, count, sort, includeTotals }),
  toggleReportGroup: (reportId, sheet, groupId) =>
    ipcRenderer.invoke('report:toggle', { reportId, sheet, groupId }),
  exportReport: (reportId, selections) => ipcRenderer.invoke('report:export', { reportId, selections }),
  onProgress: (cb) => ipcRenderer.on('excel:progress', (_e, p) => cb(p)),
  importLogics: () => ipcRenderer.invoke('logic:import'),
  exportLogics: (text) => ipcRenderer.invoke('logic:export', text),
  confirmLogicReplacement: () => ipcRenderer.invoke('logic:confirm-replace'),
});
