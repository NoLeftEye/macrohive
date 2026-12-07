const ExcelJS = require('exceljs');
const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');
const ReportEngine = require('./report-engine');
const LogicModel = require('../renderer/logic-model');

const MAX_ROWS = 1048576;
const MAX_COLUMNS = 16384;
const names = { count: 'Conteo', sum: 'Suma', average: 'Promedio', min: 'Mínimo', max: 'Máximo' };

function measureHeaders(report) {
  return report.measures.map((measure) => `${names[measure.operation]}-${measure.column || 'filas'}`);
}

function prepare(reports, selections) {
  if (!Array.isArray(selections) || !selections.length) throw new Error('Selecciona al menos una hoja para exportar.');
  const seen = new Set();
  let count = 0;
  for (const selection of selections) {
    if (!selection || !Number.isSafeInteger(selection.sheet) || !reports[selection.sheet] ||
        seen.has(selection.sheet) || !['summary', 'detail', 'both'].includes(selection.mode)) {
      throw new Error('La selección de hojas del reporte no es válida.');
    }
    seen.add(selection.sheet);
    count += selection.mode === 'both' ? 2 : 1;
    if (count > 10) throw new Error('Solo se pueden exportar hasta 10 hojas de Excel.');
    const report = reports[selection.sheet];
    if (selection.includeTotals !== undefined && typeof selection.includeTotals !== 'boolean') {
      throw new Error('La opción de totales del resumen no es válida.');
    }
    if (selection.sort != null) ReportEngine.getSummaryEntries(report, 0, 1, selection.sort);
    const summaryColumns = report.groups.length + report.measures.length;
    const summaryRows = report.root.summaryCount +
      (selection.includeTotals && report.groups.length && report.measures.length ? 1 : 0) + 1;
    const detailColumns = report.sheet.headers.length;
    if ((selection.mode !== 'detail' && (summaryColumns > MAX_COLUMNS || summaryRows > MAX_ROWS)) ||
        (selection.mode !== 'summary' && (detailColumns > MAX_COLUMNS || report.root.count + 1 > MAX_ROWS))) {
      throw new Error(`El resultado de ${JSON.stringify(report.sheet.name)} excede los límites de filas o columnas de Excel.`);
    }
  }
}

function prepareLogics(data, selections) {
  if (!Array.isArray(selections) || !selections.length || selections.length > 10) {
    throw new Error('Selecciona entre una y diez lógicas para exportar.');
  }
  const seen = new Set();
  const reports = [];
  const sheets = [];
  let sheetCount = 0;
  for (const selection of selections) {
    if (!selection || !['summary', 'detail', 'both'].includes(selection.mode) ||
        !Array.isArray(selection.sorts) ||
        (selection.includeTotals !== undefined && typeof selection.includeTotals !== 'boolean')) {
      throw new Error('La selección de lógicas no es válida.');
    }
    LogicModel.makeDocument([selection.logic], 'logic');
    const key = selection.logic.name.trim().toLowerCase();
    if (seen.has(key)) throw new Error('Una lógica no puede seleccionarse más de una vez.');
    seen.add(key);
    let result;
    try {
      result = ReportEngine.createReport(selection.logic, data);
    } catch (error) {
      throw new Error(`Lógica ${JSON.stringify(selection.logic.name)}: ${error.message}`);
    }
    sheetCount += result.length * (selection.mode === 'both' ? 2 : 1);
    if (sheetCount > 10) {
      throw new Error('Solo se pueden exportar hasta 10 hojas de Excel.');
    }
    const sorts = new Map();
    for (const item of selection.sorts) {
      if (!item || !Number.isSafeInteger(item.sheet) || item.sheet < 0 ||
          item.sheet >= result.length || sorts.has(item.sheet) || item.sort == null) {
        throw new Error('El orden del resumen no es válido.');
      }
      sorts.set(item.sheet, item.sort);
    }
    result.forEach((report, index) => {
      sheets.push({ sheet: reports.length, mode: selection.mode, sort: sorts.get(index) || null,
        includeTotals: selection.includeTotals === true,
        logicName: selection.logic.name });
      reports.push(report);
    });
  }
  prepare(reports, sheets);
  return { reports, sheets };
}

function sheetName(source, mode, used, logicName) {
  const suffix = mode === 'summary' ? '_R' : '_D';
  const clean = (text) => text.replace(/[\\/*?:[\]\x00-\x1f\x7f\ufffe\uffff]/g, '_')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '_')
    .trim().replace(/^'+|'+$/g, '').trim();
  const slice = (text, length) => text.slice(0, length).replace(/[\ud800-\udbff]$/, '');
  const base = clean(source) || 'Hoja';
  const logic = logicName ? clean(logicName) || 'Lógica' : '';
  let number = 1;
  let name;
  do {
    const unique = number === 1 ? '' : `_${number}`;
    const available = 31 - suffix.length - unique.length;
    let prefix = base;
    if (logic) {
      const space = available - 1;
      const sourceLength = Math.min(base.length, Math.max(1, Math.floor(space / 2), space - logic.length));
      prefix = `${slice(logic, space - sourceLength)}_${slice(base, sourceLength)}`;
    }
    prefix = slice(prefix, available);
    name = `${prefix}${unique}${suffix}`;
    number++;
  } while (used.has(name.toLowerCase()));
  used.add(name.toLowerCase());
  return name;
}

function cellValue(value) {
  if (value == null) return null;
  if (typeof value === 'object') {
    if (value.type === 'number') {
      const number = Number(value.value);
      if (!Number.isFinite(number)) throw new Error('Un valor numérico excede el límite de Excel.');
      return number;
    }
    if (value.type === 'date') return `${value.value.slice(8, 10)}/${value.value.slice(5, 7)}/${value.value.slice(0, 4)}`;
    throw new Error('El reporte contiene un valor que no se puede exportar.');
  }
  if (typeof value === 'string') {
    if (value.length > 32767) throw new Error('Una celda supera el límite de 32767 caracteres de Excel.');
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffe\uffff]/.test(value)) {
      throw new Error('Una celda contiene caracteres que no se pueden guardar en Excel.');
    }
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = value.charCodeAt(++i);
        if (!(next >= 0xdc00 && next <= 0xdfff)) throw new Error('Una celda contiene texto Unicode inválido.');
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        throw new Error('Una celda contiene texto Unicode inválido.');
      }
    }
  }
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Un valor numérico excede el límite de Excel.');
  return value;
}

function addRow(sheet, values) {
  sheet.addRow(values.map(cellValue)).commit();
}

function writeSummary(sheet, report, sort, includeTotals) {
  const headers = [...report.groups.map((group) => group.column), ...measureHeaders(report)];
  if (!headers.length) {
    addRow(sheet, ['Esta hoja no tiene agrupaciones ni medidas para resumir.']);
    return;
  }
  addRow(sheet, headers);
  const count = report.root.summaryCount +
    (includeTotals && report.groups.length && report.measures.length ? 1 : 0);
  for (let start = 0; start < count; start += 200) {
    for (const entry of ReportEngine.getSummaryEntries(report, start, 200, sort, includeTotals)) addRow(sheet, entry.values);
  }
}

function writeDetail(sheet, report) {
  addRow(sheet, report.sheet.headers);
  const included = new Uint8Array(report.sheet.rows.length);
  function visit(node) {
    for (const index of node.rows) included[index] = 1;
    for (const child of node.children.values()) visit(child);
  }
  visit(report.root);
  report.sheet.rows.forEach((row, index) => {
    if (included[index]) addRow(sheet, row);
  });
}

async function exportReport(reports, selections, destination, checkCurrent = () => {}) {
  prepare(reports, selections);
  if (typeof destination !== 'string' || !path.isAbsolute(destination) || path.extname(destination).toLowerCase() !== '.xlsx') {
    throw new Error('La ruta de exportación debe ser un archivo .xlsx.');
  }
  const temporary = path.join(path.dirname(destination), `.macrohive-${randomUUID()}.tmp`);
  const handle = await fs.open(temporary, 'wx');
  const stream = handle.createWriteStream();
  const closed = new Promise((resolve) => stream.once('close', resolve));
  let streamError;
  stream.on('error', (error) => { streamError = error; });
  let workbook;
  try {
    workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream });
    const used = new Set();
    for (const selection of selections) {
      const report = reports[selection.sheet];
      const modes = selection.mode === 'both' ? ['summary', 'detail'] : [selection.mode];
      for (const mode of modes) {
        const sheet = workbook.addWorksheet(sheetName(report.sheet.name, mode, used, selection.logicName));
        if (mode === 'summary') writeSummary(sheet, report, selection.sort || null, selection.includeTotals === true);
        else writeDetail(sheet, report);
        sheet.commit();
      }
    }
    const writing = workbook.commit();
    await Promise.race([writing, new Promise((_, reject) => {
      if (streamError) reject(streamError);
      else stream.once('error', reject);
    })]);
    await closed;
    if (streamError) throw streamError;
    checkCurrent();
    await fs.rename(temporary, destination);
  } catch (error) {
    if (workbook) workbook.zip.abort();
    stream.destroy();
    await closed;
    try {
      await fs.unlink(temporary);
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') throw new Error(`${error.message} No se pudo eliminar el archivo temporal: ${cleanupError.message}`);
    }
    throw error;
  }
}

module.exports = { exportReport, prepare, prepareLogics };
