// Proceso hijo (utilityProcess): parsea y mantiene los datos fuera del hilo de UI.
const { parseExcel, ExcelValidationError } = require('./excel-parser');
const ReportEngine = require('./report-engine');
const { sortRows } = require('./sort');

let data = null;
let report = null;
let sortedSheets = new Map();

function currentReport(id) {
  if (!report || report.id !== id) throw new Error('El reporte ya no está disponible. Actualízalo.');
  return report.sheets;
}

process.parentPort.on('message', async ({ data: msg }) => {
  try {
    if (msg.type === 'load') {
      data = null;
      report = null;
      sortedSheets = new Map();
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
      if (!sheet || !Number.isSafeInteger(msg.start) || msg.start < 0 ||
          !Number.isSafeInteger(msg.count) || msg.count < 1 || msg.count > 200) {
        throw new Error('La solicitud de filas no es válida.');
      }
      let source = sheet.rows;
      if (msg.sort != null) {
        if (!msg.sort || !Number.isSafeInteger(msg.sort.column) || msg.sort.column < 0 ||
            msg.sort.column >= sheet.headers.length || !['asc', 'desc'].includes(msg.sort.direction)) {
          throw new Error('El orden solicitado no es válido.');
        }
        const key = `${msg.sort.column}:${msg.sort.direction}`;
        let cached = sortedSheets.get(msg.sheet);
        if (!cached || cached.key !== key) {
          cached = { key, rows: sortRows(sheet.rows, msg.sort.column, msg.sort.direction) };
          sortedSheets.set(msg.sheet, cached);
        }
        source = cached.rows;
      }
      const rows = source.slice(msg.start, msg.start + msg.count);
      process.parentPort.postMessage({ id: msg.id, type: 'rows', rows });
    } else if (msg.type === 'report') {
      report = null;
      const sheets = ReportEngine.createReport(msg.logic, data);
      report = { id: msg.id, sheets };
      process.parentPort.postMessage({ id: msg.id, type: 'report', reportId: report.id, sheets: ReportEngine.summary(sheets) });
    } else if (msg.type === 'report-entries') {
      const sheets = currentReport(msg.reportId);
      const entries = ReportEngine.getEntries(sheets[msg.sheet], msg.start, msg.count);
      process.parentPort.postMessage({ id: msg.id, type: 'report-entries', entries });
    } else if (msg.type === 'report-summary') {
      const sheets = currentReport(msg.reportId);
      const entries = ReportEngine.getSummaryEntries(sheets[msg.sheet], msg.start, msg.count, msg.sort);
      process.parentPort.postMessage({ id: msg.id, type: 'report-summary', entries });
    } else if (msg.type === 'report-toggle') {
      const sheets = currentReport(msg.reportId);
      const visibleCount = ReportEngine.toggle(sheets[msg.sheet], msg.groupId);
      process.parentPort.postMessage({ id: msg.id, type: 'report-toggle', visibleCount });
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
