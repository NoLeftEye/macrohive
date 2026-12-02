const { contextBridge } = require('electron');

let finishLoad;
let rowCalls = 0;
let loadCalls = 0;
let confirmChoice = 'cancel';
let saveResult = true;
let importedText = null;
const exportRecords = [];
const pendingRows = [];
const pendingReports = [];
let reportCalls = 0;

contextBridge.exposeInMainWorld('api', {
  getSettings: async () => ({ appearance: { accentColor: '#007acc' } }),
  setAccentColor: async (accentColor) => ({ appearance: { accentColor } }),
  pickFile: async () => 'C:\\ejemplo.xlsx',
  pathForFile: () => 'C:\\ejemplo.xlsx',
  loadExcel: () => {
    loadCalls++;
    return new Promise((resolve) => { finishLoad = resolve; });
  },
  getRows: (sheet, start, count, sort) => {
    rowCalls++;
    return new Promise((resolve) => pendingRows.push({ sheet, start, count, sort, resolve }));
  },
  createReport: (logic) => {
    reportCalls++;
    return new Promise((resolve) => pendingReports.push({ logic, resolve }));
  },
  getReportEntries: async (_reportId, _sheet, start, count) =>
    Array.from({ length: Math.max(0, Math.min(count, 1000 - start)) }, (_, i) =>
      ({ type: 'row', index: start + i, values: [`fila ${start + i}`] })),
  getReportSummary: async (_reportId, _sheet, start, count, sort) =>
    Array.from({ length: Math.max(0, Math.min(count, 1000 - start)) }, (_, i) =>
      ({ values: [`fila ${sort?.direction === 'desc' ? 999 - start - i : start + i}`] })),
  toggleReportGroup: async () => 0,
  onProgress: () => {},
  importLogics: async () => importedText,
  exportLogics: async (text) => { exportRecords.push(text); return saveResult; },
  confirmLogicReplacement: async () => confirmChoice,
});

contextBridge.exposeInMainWorld('uiTest', {
  finishLoad: () => finishLoad({
    ok: true,
    fileName: 'ejemplo.xlsx',
    sheets: [
      { name: 'Primera', headers: ['A', 'B con espacio', 'C.D', 'D', 'E', 'F', 'G', 'H'], rowCount: 1000 },
      { name: 'Segunda', headers: ['Valor'], rowCount: 500 },
    ],
  }),
  finishRows: () => {
    for (const request of pendingRows.splice(0)) {
      request.resolve(Array.from({ length: request.count }, (_, i) =>
        request.sheet === 0 ? [request.sort?.direction === 'desc' ? 999 - request.start - i : request.start + i, 'dato'] : ['segunda']));
    }
  },
  rowCalls: () => rowCalls,
  reportCalls: () => reportCalls,
  finishReport: (index) => {
    const request = pendingReports[index];
    request.resolve({
      reportId: index + 1,
      sheets: [{ name: request.logic.name, headers: ['Valor'], groups: ['Valor'], measures: [], total: [],
        rowCount: 1000, visibleCount: 1000, summaryCount: 1000 }],
    });
  },
  loadCalls: () => loadCalls,
  setConfirmation: (value) => { confirmChoice = value; },
  setSaveResult: (value) => { saveResult = value; },
  setImport: (value) => { importedText = value; },
  exported: () => exportRecords,
});
