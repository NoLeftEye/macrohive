const { contextBridge } = require('electron');

let finishLoad;
let rowCalls = 0;
const pendingRows = [];

contextBridge.exposeInMainWorld('api', {
  pickFile: async () => 'C:\\ejemplo.xlsx',
  pathForFile: () => 'C:\\ejemplo.xlsx',
  loadExcel: () => new Promise((resolve) => { finishLoad = resolve; }),
  getRows: (sheet, start, count) => {
    rowCalls++;
    return new Promise((resolve) => pendingRows.push({ sheet, start, count, resolve }));
  },
  onProgress: () => {},
});

contextBridge.exposeInMainWorld('uiTest', {
  finishLoad: () => finishLoad({
    ok: true,
    fileName: 'ejemplo.xlsx',
    sheets: [
      { name: 'Primera', headers: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], rowCount: 1000 },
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
});
