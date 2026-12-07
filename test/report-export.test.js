const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { crc32 } = require('node:zlib');
const ExcelJS = require('exceljs');
const yauzl = require('yauzl');
const engine = require('../src/worker/report-engine');
const { exportReport, prepare, prepareLogics } = require('../src/worker/report-export');

async function checkZip(file) {
  const zip = await new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true }, (error, result) => error ? reject(error) : resolve(result));
  });
  const entries = [];
  await new Promise((resolve, reject) => {
    zip.on('error', reject);
    zip.on('end', resolve);
    zip.on('entry', async (entry) => {
      try {
        const stream = await new Promise((ok, fail) => zip.openReadStream(entry, (error, result) =>
          error ? fail(error) : ok(result)));
        let checksum = 0;
        let size = 0;
        for await (const chunk of stream) {
          checksum = crc32(chunk, checksum);
          size += chunk.length;
        }
        assert.equal(size, entry.uncompressedSize, entry.fileName);
        assert.equal(checksum, entry.crc32, entry.fileName);
        if (entry.fileName.endsWith('.xml') || entry.fileName.endsWith('.rels')) assert.ok(size > 0, entry.fileName);
        entries.push(entry.fileName);
        zip.readEntry();
      } catch (error) {
        zip.close();
        reject(error);
      }
    });
    zip.readEntry();
  });
  assert.ok(entries.includes('xl/workbook.xml'));
}

function reports(threshold = '20') {
  const sheet = { name: 'Datos', headers: ['Grupo', 'Importe', 'Texto', 'Fecha', 'Activo'], rows: [
    ['A', { type: 'number', value: '10.5' }, '=1+1', { type: 'date', value: '2024-01-02' }, true],
    ['B', { type: 'number', value: '30' }, 'dos', null, false],
    ['A', { type: 'number', value: '20' }, 'tres', null, true],
  ], columnTypes: [null, 'number', null, 'date', 'boolean'] };
  const logic = { name: 'Ventas', groups: [{ sheet: 'Datos', column: 'Grupo' }],
    measures: [{ sheet: 'Datos', column: 'Importe', operation: 'sum' }],
    conditions: [{ sheet: 'Datos', column: 'Importe', operator: '>=', value: threshold, join: 'AND' }] };
  return engine.createReport(logic, [sheet]);
}

test('exporta resumen ordenado y detalle filtrado sin modificar grupos contraídos', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-report-export-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, 'reporte.xlsx');
  const report = reports();
  await exportReport(report, [{ sheet: 0, mode: 'both', sort: { column: 1, direction: 'asc' } }], destination);
  await checkZip(destination);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(destination);
  assert.deepEqual(book.worksheets.map((sheet) => sheet.name), ['Datos_R', 'Datos_D']);
  const summary = book.worksheets[0];
  assert.deepEqual(summary.getRow(1).values.slice(1), ['Grupo', 'Suma-Importe']);
  assert.deepEqual(summary.getRow(2).values.slice(1), ['A', 20]);
  assert.deepEqual(summary.getRow(3).values.slice(1), ['B', 30]);
  const detail = book.worksheets[1];
  assert.deepEqual(detail.getRow(1).values.slice(1), ['Grupo', 'Importe', 'Texto', 'Fecha', 'Activo']);
  assert.equal(detail.rowCount, 3);
  assert.deepEqual([detail.getRow(2).getCell(1).value, detail.getRow(2).getCell(2).value], ['B', 30]);
  assert.deepEqual([detail.getRow(3).getCell(1).value, detail.getRow(3).getCell(2).value], ['A', 20]);
  assert.equal(engine.getEntries(report[0], 0, 10).length, 2);
});

test('incluye el total general en el resumen exportado solo cuando se solicita', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-report-export-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, 'reporte.xlsx');
  await exportReport(reports(), [{ sheet: 0, mode: 'summary', includeTotals: true }], destination);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(destination);
  const summary = book.worksheets[0];
  assert.deepEqual(summary.getRow(4).values.slice(1), ['Total general', 50]);
  assert.equal(summary.rowCount, 4);
});

test('incluye texto literal, tipos y nombres válidos únicos para hojas seleccionadas', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-report-export-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, 'reporte.xlsx');
  const source = reports('0')[0];
  source.sheet.name = 'Nombre muy largo con / caracteres prohibidos';
  const second = { ...source, sheet: { ...source.sheet, name: 'Nombre muy largo con ? caracteres prohibidos' } };
  await exportReport([source, second], [{ sheet: 0, mode: 'detail' }, { sheet: 1, mode: 'detail' }], destination);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(destination);
  assert.equal(book.worksheets.length, 2);
  assert.ok(book.worksheets.every((sheet) => sheet.name.length <= 31 && !/[\\/*?:[\]]/.test(sheet.name)));
  assert.ok(book.worksheets.every((sheet) => sheet.name.endsWith('_D')));
  assert.notEqual(book.worksheets[0].name.toLowerCase(), book.worksheets[1].name.toLowerCase());
  assert.deepEqual(book.worksheets[0].getColumn(1).values.slice(2), ['A', 'B', 'A']);
  assert.equal(book.worksheets[0].getColumn(3).values.includes('=1+1'), true);
  assert.equal(book.worksheets[0].getColumn(4).values.includes('02/01/2024'), true);
  assert.equal(book.worksheets[0].getColumn(5).values.includes(true), true);
});

test('distingue orígenes similares y reserva el sufijo con nombres de lógica largos', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-report-export-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, 'reporte.xlsx');
  const source = reports('0')[0];
  const report = [source, { ...source, sheet: { ...source.sheet, name: source.sheet.name.toUpperCase() } }];
  const logicName = 'A'.repeat(29);
  await exportReport(report, [{ sheet: 0, mode: 'both', logicName }, { sheet: 1, mode: 'both', logicName }], destination);
  await checkZip(destination);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(destination);
  const names = book.worksheets.map((sheet) => sheet.name);
  assert.equal(new Set(names.map((name) => name.toLowerCase())).size, 4);
  assert.ok(names.every((name) => name.length <= 31));
  assert.deepEqual(names.map((name) => name.slice(-2)), ['_R', '_D', '_R', '_D']);
});

test('valida selecciones, máximo de diez hojas y límites de Excel', () => {
  const report = reports()[0];
  const many = Array.from({ length: 11 }, () => report);
  assert.doesNotThrow(() => prepare(many, Array.from({ length: 5 }, (_, sheet) => ({ sheet, mode: 'both' }))));
  assert.throws(() => prepare(many, Array.from({ length: 6 }, (_, sheet) => ({ sheet, mode: 'both' }))), /10 hojas/);
  assert.throws(() => prepare(many, []), /al menos una/);
  assert.throws(() => prepare(many, [{ sheet: 0, mode: 'summary' }, { sheet: 0, mode: 'detail' }]), /selección/);
  assert.throws(() => prepare(many, [{ sheet: 11, mode: 'detail' }]), /selección/);
  assert.throws(() => prepare(many, [{ sheet: 0, mode: 'summary', sort: { column: 99, direction: 'asc' } }]), /orden/);
  const maxRows = { ...report, root: { ...report.root, count: 1048575 } };
  assert.doesNotThrow(() => prepare([maxRows], [{ sheet: 0, mode: 'detail' }]));
  const tooManyRows = { ...report, root: { ...report.root, count: 1048576 } };
  assert.throws(() => prepare([tooManyRows], [{ sheet: 0, mode: 'detail' }]), /límites/);
  const maxColumns = { ...report, sheet: { ...report.sheet, headers: Array(16384).fill('X') } };
  assert.doesNotThrow(() => prepare([maxColumns], [{ sheet: 0, mode: 'detail' }]));
  const tooManyColumns = { ...report, sheet: { ...report.sheet, headers: Array(16385).fill('X') } };
  assert.throws(() => prepare([tooManyColumns], [{ sheet: 0, mode: 'detail' }]), /límites/);
});

test('prepara lógicas independientes y valida el total de hojas y las referencias', () => {
  const data = [reports()[0].sheet];
  const logic = (name) => ({ name, groups: [{ sheet: 'Datos', column: 'Grupo' }], measures: [], conditions: [] });
  const chosen = Array.from({ length: 5 }, (_, i) => ({ logic: logic(`L${i}`), mode: 'both', sorts: [] }));
  const prepared = prepareLogics(data, chosen);
  assert.equal(prepared.reports.length, 5);
  assert.deepEqual(prepared.sheets.map((item) => item.logicName), ['L0', 'L1', 'L2', 'L3', 'L4']);
  assert.throws(() => prepareLogics(data, [...chosen, { logic: logic('L5'), mode: 'detail', sorts: [] }]), /10 hojas/);
  assert.throws(() => prepareLogics(data, [chosen[0], chosen[0]]), /más de una vez/);
  assert.throws(() => prepareLogics(data, [{ logic: logic('L0'), mode: 'summary',
    sorts: [{ sheet: 1, sort: { column: 0, direction: 'asc' } }] }]), /orden/);
  assert.throws(() => prepareLogics(data, [{ logic: { ...logic('Invalida'), groups: [{ sheet: 'Ausente', column: 'X' }] },
    mode: 'detail', sorts: [] }]), /Invalida.*hoja/i);
});

test('exporta todas las páginas y filas con grupos anidados contraídos', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-report-export-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, 'muchos.xlsx');
  const source = { name: 'Datos', headers: ['Grupo', 'Subgrupo'],
    rows: Array.from({ length: 205 }, (_, i) => ['A', `G${i}`]) };
  const logic = { name: 'Grupos', groups: ['Grupo', 'Subgrupo'].map((column) => ({ sheet: 'Datos', column })),
    measures: [], conditions: [] };
  const report = engine.createReport(logic, [source]);
  await exportReport(report, [{ sheet: 0, mode: 'both' }], destination);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(destination);
  assert.equal(workbook.worksheets[0].rowCount, 206);
  assert.equal(workbook.worksheets[0].getCell('B206').value, 'G204');
  assert.equal(workbook.worksheets[1].rowCount, 206);
  assert.equal(workbook.worksheets[1].getCell('B206').value, 'G204');
  assert.equal(engine.getEntries(report[0], 0, 10).length, 1);
});

test('exporta solo encabezados cuando el filtro no encuentra filas y exporta sin grupos', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-report-export-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, 'detalle.xlsx');
  await exportReport(reports('100'), [{ sheet: 0, mode: 'detail' }], destination);
  const empty = new ExcelJS.Workbook();
  await empty.xlsx.readFile(destination);
  assert.equal(empty.worksheets[0].rowCount, 1);
  assert.deepEqual(empty.worksheets[0].getRow(1).values.slice(1), ['Grupo', 'Importe', 'Texto', 'Fecha', 'Activo']);

  const source = { name: 'Datos', headers: ['Valor'], rows: [[1], [2], [3]] };
  const logic = { name: 'Sin_grupos', groups: [], measures: [], conditions:
    [{ sheet: 'Datos', column: 'Valor', operator: '>=', value: '2', join: 'AND' }] };
  await exportReport(engine.createReport(logic, [source]), [{ sheet: 0, mode: 'detail' }], destination);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(destination);
  assert.deepEqual(book.worksheets[0].getColumn(1).values.slice(1), ['Valor', 2, 3]);
});

test('mantiene el destino y elimina el temporal ante reportes obsoletos o errores', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-report-export-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, 'reporte.xlsx');
  await fs.writeFile(destination, 'anterior');
  await assert.rejects(exportReport(reports(), [{ sheet: 0, mode: 'summary' }], destination,
    () => { throw new Error('Reporte obsoleto'); }), /obsoleto/);
  assert.equal(await fs.readFile(destination, 'utf8'), 'anterior');
  const report = reports();
  report[0].sheet.rows[1][2] = 'a'.repeat(32768);
  await assert.rejects(exportReport(report, [{ sheet: 0, mode: 'detail' }], destination), /32767/);
  report[0].sheet.rows[1][2] = 'texto\u0001';
  await assert.rejects(exportReport(report, [{ sheet: 0, mode: 'detail' }], destination), /caracteres/);
  assert.equal(await fs.readFile(destination, 'utf8'), 'anterior');
  assert.deepEqual(await fs.readdir(directory), ['reporte.xlsx']);
  await exportReport(reports(), [{ sheet: 0, mode: 'summary' }], destination);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(destination);
  assert.equal(workbook.worksheets.length, 1);
});
