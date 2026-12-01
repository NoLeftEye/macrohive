// Proceso hijo (utilityProcess): parsea y mantiene los datos fuera del hilo de UI.
const { parseExcel, ExcelValidationError } = require('./excel-parser');

let data = null;

process.parentPort.on('message', async ({ data: msg }) => {
  try {
    if (msg.type === 'load') {
      data = null;
      const result = await parseExcel(msg.filePath, (p) =>
        process.parentPort.postMessage({ id: msg.id, type: 'progress', progress: p })
      );
      data = result.sheets;
      process.parentPort.postMessage({
        id: msg.id,
        type: 'loaded',
        sheets: data.map((s) => ({ name: s.name, headers: s.headers, rowCount: s.rows.length })),
      });
    } else if (msg.type === 'rows') {
      const sheet = data && data[msg.sheet];
      const rows = sheet ? sheet.rows.slice(msg.start, msg.start + msg.count) : [];
      process.parentPort.postMessage({ id: msg.id, type: 'rows', rows });
    }
  } catch (err) {
    process.parentPort.postMessage({
      id: msg.id,
      type: 'error',
      validation: err instanceof ExcelValidationError,
      message: err.message,
    });
  }
});
