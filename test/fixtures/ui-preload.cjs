const { contextBridge } = require('electron');

let finishLoad;
let rowCalls = 0;
let loadCalls = 0;
let confirmChoice = 'cancel';
let saveResult = true;
let importedText = null;
const exportRecords = [];
const pendingRows = [];

contextBridge.exposeInMainWorld('api', {
  pickFile: async () => 'C:\\ejemplo.xlsx',
  pathForFile: () => 'C:\\ejemplo.xlsx',
  loadExcel: () => {
    loadCalls++;
    return new Promise((resolve) => { finishLoad = resolve; });
  },
  getRows: (sheet, start, count) => {
    rowCalls++;
    return new Promise((resolve) => pendingRows.push({ sheet, start, count, resolve }));
  },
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
        request.sheet === 0 ? [request.start + i, 'dato'] : ['segunda']));
    }
  },
  rowCalls: () => rowCalls,
  loadCalls: () => loadCalls,
  setConfirmation: (value) => { confirmChoice = value; },
  setSaveResult: (value) => { saveResult = value; },
  setImport: (value) => { importedText = value; },
  exported: () => exportRecords,
});
