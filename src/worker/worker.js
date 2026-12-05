// Proceso hijo (utilityProcess): parsea y mantiene los datos fuera del hilo de UI.
const { parseExcel, listExcelSheets, ExcelValidationError } = require('./excel-parser');
const ReportEngine = require('./report-engine');
const ReportExport = require('./report-export');
const { sortRows } = require('./sort');
const Db = require('./db');
const { fetchApiSheet, testApi, normalizeConfig, ApiSourceError } = require('./api-source');
const Typing = require('./typing');
const TypingDocument = require('./typing-document');
const { createDataView } = require('./data-view');
const { RefreshScheduler } = require('./refresh-scheduler');
const Calculated = require('./calculated');
const Database = require('better-sqlite3');
const path = require('node:path');

let db = null;
let data = null;
let original = null;
let report = null;
let sortedSheets = new Map();
let revision = 0;
let dataView = null;
let loadQueue = Promise.resolve();

function queueLoad(operation) {
  const task = loadQueue.then(operation, operation);
  loadQueue = task.then(() => undefined, () => undefined);
  return task;
}

function sourceIndex(sourceId) {
  return Db.getSources(db).findIndex((item) => item.id === sourceId);
}

// Si la hoja tiene columnas calculadas, se recalculan sobre los datos nuevos antes de persistir.
async function withCalculated(index, sheet, onProgress) {
  const previous = original && original[index];
  return Calculated.hasCalculated(previous) ? Calculated.rebuild(previous, sheet, onProgress) : sheet;
}

async function refreshScheduled(sourceId, active, signal) {
  return queueLoad(async () => {
    if (!active()) return null;
    const source = Db.getSources(db).find((item) => item.id === sourceId && item.type === 'api');
    if (!source) throw new Error('La fuente API ya no está disponible.');
    let sheet = await fetchApiSheet(source.config, signal);
    if (!active()) return null;
    sheet = await withCalculated(sourceIndex(sourceId), sheet);
    if (!active()) return null;
    Db.saveSources(db, [{ sheet, source: { type: 'api', config: source.config } }], sourceId);
    return hydrateFromProject();
  });
}

const scheduler = new RefreshScheduler(refreshScheduled, (event) =>
  process.parentPort.postMessage({ type: 'schedule-event', event }));

function currentReport(id) {
  if (!report || report.id !== id) throw new Error('El reporte ya no está disponible. Actualízalo.');
  return report.sheets;
}

function sheetsMeta() {
  return data.map((s) => ({ name: s.name, headers: s.headers, rowCount: s.rows.length,
    columnTypes: s.columnTypes || s.headers.map(() => null),
    calculated: s.calculated || s.headers.map(() => null),
    numeric: Calculated.numericFlags(s) }));
}

// Los datos se persisten en "proyecto" y la vista se alimenta siempre desde ahí.
function hydrateFromProject() {
  original = Db.loadDataset(db);
  data = original.map((sheet) => sheet.columnTypes ? Typing.apply(sheet, sheet.columnTypes) : sheet);
  report = null;
  dataView = null;
  sortedSheets = new Map();
  revision++;
  return { sheets: data.length ? sheetsMeta() : [], sources: Db.getSources(db) };
}

process.parentPort.on('message', async ({ data: msg }) => {
  try {
    if (msg.type === 'project-open') {
      scheduler.stopAll();
      const result = await queueLoad(() => {
        scheduler.stopAll();
        if (db) db.close();
        db = null;
        db = Db.openProject(msg.dir);
        return hydrateFromProject();
      });
      process.parentPort.postMessage({ id: msg.id, type: 'loaded', ...result });
    } else if (msg.type === 'project-close') {
      scheduler.stopAll();
      await queueLoad(() => {
        scheduler.stopAll();
        if (db) db.close();
        db = null;
        data = null;
        original = null;
        report = null;
        dataView = null;
        sortedSheets = new Map();
        revision++;
      });
      process.parentPort.postMessage({ id: msg.id, type: 'project-closed' });
    } else if (msg.type === 'project-backup') {
      await queueLoad(async () => {
        if (!db) throw new Error('El proyecto no está abierto.');
        await db.backup(msg.filePath);
      });
      process.parentPort.postMessage({ id: msg.id, type: 'project-backed-up' });
    } else if (msg.type === 'project-validate') {
      const candidate = new Database(path.join(msg.dir, 'proyecto'), { readonly: true, fileMustExist: true });
      try {
        candidate.pragma('trusted_schema = OFF');
        const integrity = candidate.pragma('integrity_check', { simple: true });
        if (integrity !== 'ok') throw new Error('La base de datos del proyecto está dañada.');
        const tables = candidate.prepare("SELECT name, type, sql FROM sqlite_master WHERE name IN ('meta', 'sheets', 'rows', 'sources')").all();
        if (tables.length !== 4 || tables.some((table) => table.type !== 'table' ||
            !/^CREATE\s+TABLE\s/i.test(table.sql))) {
          throw new Error('La base de datos del proyecto no tiene la estructura esperada.');
        }
        const version = candidate.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
        if (!version || version.value !== '3') throw new Error('La versión de la base de datos no es compatible.');
        const sheets = Db.loadDataset(candidate);
        const sources = Db.getSources(candidate);
        const rowCount = candidate.prepare('SELECT count(*) AS count FROM rows').get().count;
        const sourceCount = candidate.prepare('SELECT count(*) AS count FROM sources').get().count;
        if (sheets.length !== sources.length || sources.length !== sourceCount ||
            sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0) !== rowCount ||
            candidate.pragma('foreign_key_check').length || sheets.some((sheet, i) =>
          sheet.name !== sources[i].name || sheet.rows.length !== sources[i].rowCount)) {
          throw new Error('Los datos y las fuentes del proyecto no coinciden.');
        }
        sheets.forEach((sheet, index) => {
          const source = sources[index];
          if (!Number.isSafeInteger(source.id) || source.id < 1 || !['excel', 'api'].includes(source.type) ||
              !source.config || typeof source.config !== 'object' || Array.isArray(source.config) ||
              typeof sheet.name !== 'string' || !Array.isArray(sheet.headers) ||
              !sheet.headers.every((header) => typeof header === 'string') ||
              sheet.rows.some((row) => !Array.isArray(row) || row.length !== sheet.headers.length) ||
              (sheet.columnTypes && (!Array.isArray(sheet.columnTypes) ||
                sheet.columnTypes.length !== sheet.headers.length ||
                !sheet.columnTypes.every((type) => type === null || Typing.TYPES.includes(type)))) ||
              (sheet.calculated && (!Array.isArray(sheet.calculated) ||
                sheet.calculated.length !== sheet.headers.length ||
                !sheet.calculated.every((column) => column === null ||
                  (column && typeof column === 'object' && typeof column.formula === 'string'))))) {
            throw new Error('La estructura de los datos del proyecto no es válida.');
          }
          if (source.type === 'api') {
            const config = source.config;
            if (typeof config.url !== 'string' || typeof config.method !== 'string' ||
                (config.auth != null && typeof config.auth !== 'string') ||
                (config.body != null && typeof config.body !== 'string') ||
                (config.dataPath != null && typeof config.dataPath !== 'string')) {
              throw new Error('La configuración de la fuente API no es válida.');
            }
            normalizeConfig(config);
          }
          const typed = sheet.columnTypes ? Typing.apply(sheet, sheet.columnTypes) : sheet;
          Calculated.numericFlags(typed);
        });
      } finally {
        candidate.close();
      }
      process.parentPort.postMessage({ id: msg.id, type: 'project-validated' });
    } else if (msg.type === 'excel-sheets') {
      process.parentPort.postMessage({ id: msg.id, type: 'excel-sheets', sheets: await listExcelSheets(msg.filePath) });
    } else if (msg.type === 'load' || msg.type === 'load-api' || msg.type === 'refresh-api') {
      const result = await queueLoad(async () => {
        if (!db) throw new Error('El proyecto no está abierto.');
        let additions;
        if (msg.type === 'load') {
          if (!Array.isArray(msg.sheetNames) || !msg.sheetNames.length ||
              msg.sheetNames.length > Db.MAX_SOURCES || (msg.replaceId != null && msg.sheetNames.length !== 1)) {
            throw new ExcelValidationError('Selecciona entre una y cinco hojas; para sustituir selecciona una sola.');
          }
          const parsed = await parseExcel(msg.filePath, (p) =>
            process.parentPort.postMessage({ id: msg.id, type: 'progress', progress: p }), msg.sheetNames
          );
          additions = parsed.sheets.map((sheet) => ({ sheet,
            source: { type: 'excel', config: { fileName: msg.fileName, filePath: msg.filePath, sheetName: sheet.name } } }));
        } else {
          const existing = msg.type === 'refresh-api' ? Db.getSources(db).find((source) => source.id === msg.replaceId) : null;
          if (msg.type === 'refresh-api' && (!existing || existing.type !== 'api')) {
            throw new Error('La fuente API ya no está disponible.');
          }
          const index = msg.replaceId == null ? -1 : sourceIndex(msg.replaceId);
          if (existing && Calculated.hasCalculated(original[index])) {
            const wait = Calculated.MIN_API_REFRESH_SECONDS - Math.floor((Date.now() - Date.parse(existing.loadedAt)) / 1000);
            if (wait > 0) {
              throw new Error(`Las fuentes API con columnas calculadas se pueden refrescar cada 15 segundos como mínimo; espera ${wait} s.`);
            }
          }
          const config = existing ? existing.config : msg.config;
          let sheet = await fetchApiSheet(config);
          if (index >= 0) {
            sheet = await withCalculated(index, sheet, (p) =>
              process.parentPort.postMessage({ id: msg.id, type: 'progress', progress: p }));
          }
          additions = [{ sheet, source: { type: 'api', config } }];
        }
        process.parentPort.postMessage({ id: msg.id, type: 'progress', progress: { saving: true } });
        Db.saveSources(db, additions, msg.replaceId == null ? null : msg.replaceId);
        return hydrateFromProject();
      });
      process.parentPort.postMessage({ id: msg.id, type: 'loaded', ...result });
    } else if (msg.type === 'schedule-refresh') {
      const index = db ? sourceIndex(msg.sourceId) : -1;
      if (index < 0 || Db.getSources(db)[index].type !== 'api') {
        throw new Error('La fuente API ya no está disponible.');
      }
      if (msg.seconds !== null && Calculated.hasCalculated(original[index]) &&
          msg.seconds < Calculated.MIN_API_REFRESH_SECONDS) {
        throw new Error('Las fuentes API con columnas calculadas requieren un intervalo mínimo de 15 segundos.');
      }
      if (msg.seconds === null) scheduler.stop(msg.sourceId);
      else scheduler.start(msg.sourceId, msg.seconds);
      process.parentPort.postMessage({ id: msg.id, type: 'schedule-refresh' });
    } else if (msg.type === 'calc-add' || msg.type === 'calc-update' || msg.type === 'calc-remove') {
      const result = await queueLoad(async () => {
        if (!db) throw new Error('El proyecto no está abierto.');
        const sheet = original && original[msg.sheet];
        if (!sheet) throw new Error('La hoja ya no está disponible.');
        const progress = (p) => process.parentPort.postMessage({ id: msg.id, type: 'progress', progress: p });
        let next;
        if (msg.type === 'calc-remove') {
          next = Calculated.removeColumn(sheet, msg.column);
        } else {
          if (typeof msg.formula !== 'string') throw new Error('La fórmula no es válida.');
          next = msg.type === 'calc-add'
            ? await Calculated.addColumn(sheet, msg.name, msg.formula, progress)
            : await Calculated.updateColumn(sheet, msg.column, msg.formula, progress);
        }
        progress({ saving: true });
        const typed = Typing.apply(next, next.columnTypes);
        Db.saveSheet(db, msg.sheet, next);
        original[msg.sheet] = next;
        data[msg.sheet] = typed;
        report = null;
        dataView = null;
        sortedSheets = new Map();
        revision++;
        if (Calculated.hasCalculated(next)) scheduler.raiseMinimum(Db.getSources(db)[msg.sheet].id, Calculated.MIN_API_REFRESH_SECONDS);
        return { sheets: sheetsMeta(), sources: Db.getSources(db) };
      });
      process.parentPort.postMessage({ id: msg.id, type: 'loaded', ...result });
    } else if (msg.type === 'test-api') {
      process.parentPort.postMessage({ id: msg.id, type: 'tested', result: await testApi(msg.config) });
    } else if (msg.type === 'typing-profile') {
      const sheet = original && original[msg.sheet];
      if (!sheet) throw new Error('La hoja ya no está disponible.');
      const locked = Calculated.lockedColumns(sheet);
      process.parentPort.postMessage({ id: msg.id, type: 'typing-profile', revision,
        columns: Typing.profile(sheet).map((column, index) => ({ ...column, locked: locked.has(index) })) });
    } else if (msg.type === 'typing-export') {
      process.parentPort.postMessage({ id: msg.id, type: 'typing-export', document: TypingDocument.makeDocument(original) });
    } else if (msg.type === 'typing-import') {
      await queueLoad(() => {
        if (msg.revision !== revision) throw new Error('Los datos cambiaron. Actualiza el tipado.');
        const { types, converted } = TypingDocument.prepareImport(msg.text, original);
        Db.saveAllColumnTypes(db, types);
        original.forEach((sheet, index) => { sheet.columnTypes = types[index]; });
        data = converted;
        report = null;
        dataView = null;
        sortedSheets = new Map();
        revision++;
        process.parentPort.postMessage({ id: msg.id, type: 'typing-applied', revision, sheets: sheetsMeta() });
      });
    } else if (msg.type === 'typing-apply') {
      await queueLoad(() => {
        const sheet = original && original[msg.sheet];
        if (!sheet || msg.revision !== revision) throw new Error('Los datos cambiaron. Actualiza el tipado.');
        if (!Number.isSafeInteger(msg.column) || msg.column < 0 || msg.column >= sheet.headers.length ||
            (msg.columnType !== null && !Typing.TYPES.includes(msg.columnType))) {
          throw new Error('La solicitud de tipado no es válida.');
        }
        if (Calculated.lockedColumns(sheet).has(msg.column)) {
          throw new Error(`El tipo de ${JSON.stringify(sheet.headers[msg.column])} no se puede cambiar: es una columna calculada o se usa en una.`);
        }
        const types = [...(sheet.columnTypes || sheet.headers.map(() => null))];
        if (msg.columnType !== null) {
          const info = Typing.profileColumn(sheet, msg.column);
          if (!info.compatible.includes(msg.columnType)) {
            throw new Error(`Tipado incompatible en ${JSON.stringify(sheet.headers[msg.column])}.`);
          }
        }
        types[msg.column] = msg.columnType;
        const converted = Typing.apply(sheet, types);
        Db.saveColumnTypes(db, msg.sheet, types);
        sheet.columnTypes = types;
        data[msg.sheet] = converted;
        report = null;
        dataView = null;
        sortedSheets = new Map();
        revision++;
        process.parentPort.postMessage({ id: msg.id, type: 'typing-applied', revision, sheets: sheetsMeta() });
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
    } else if (msg.type === 'data-view') {
      if (msg.revision != null && msg.revision !== revision) {
        throw new Error('Los datos cambiaron. Vuelve a ejecutar la acción.');
      }
      const sheet = data && data[msg.sheet];
      const rows = createDataView(sheet, msg.filters, msg.sort);
      dataView = { id: msg.id, rows };
      process.parentPort.postMessage({ id: msg.id, type: 'data-view', viewId: msg.id, rowCount: rows.length });
    } else if (msg.type === 'data-validate') {
      const sheet = data && data[msg.sheet];
      if (!sheet) throw new Error('La fuente de datos ya no está disponible.');
      ReportEngine.prepareConditions(sheet, msg.filters);
      process.parentPort.postMessage({ id: msg.id, type: 'data-validate', revision });
    } else if (msg.type === 'data-view-rows') {
      if (!dataView || dataView.id !== msg.viewId) throw new Error('La vista filtrada ya no está disponible.');
      if (!Number.isSafeInteger(msg.start) || msg.start < 0 || !Number.isSafeInteger(msg.count) ||
          msg.count < 1 || msg.count > 200) throw new Error('La solicitud de filas no es válida.');
      process.parentPort.postMessage({ id: msg.id, type: 'rows',
        rows: dataView.rows.slice(msg.start, msg.start + msg.count) });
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
      const entries = ReportEngine.getSummaryEntries(sheets[msg.sheet], msg.start, msg.count, msg.sort, msg.includeTotals);
      process.parentPort.postMessage({ id: msg.id, type: 'report-summary', entries });
    } else if (msg.type === 'report-toggle') {
      const sheets = currentReport(msg.reportId);
      const visibleCount = ReportEngine.toggle(sheets[msg.sheet], msg.groupId);
      process.parentPort.postMessage({ id: msg.id, type: 'report-toggle', visibleCount });
    } else if (msg.type === 'report-export') {
      currentReport(msg.reportId);
      const { reports, sheets } = ReportExport.prepareLogics(data, msg.selections);
      await ReportExport.exportReport(reports, sheets, msg.filePath, () => currentReport(msg.reportId));
      process.parentPort.postMessage({ id: msg.id, type: 'report-export' });
    }
  } catch (err) {
    process.parentPort.postMessage({
      id: msg.id,
      type: 'error',
      validation: err instanceof ExcelValidationError || err instanceof ApiSourceError,
      message: err.message,
    });
  }
});
