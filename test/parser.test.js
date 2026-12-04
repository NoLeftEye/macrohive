const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const ExcelJS = require('exceljs');
const { parseExcel, listExcelSheets, ExcelValidationError } = require('../src/worker/excel-parser');

async function make(fn) {
  const wb = new ExcelJS.Workbook();
  fn(wb.addWorksheet('Datos'));
  const f = path.join(os.tmpdir(), `t-${Math.random().toString(36).slice(2)}.xlsx`);
  await wb.xlsx.writeFile(f);
  return f;
}

test('lee encabezados y filas', async () => {
  const f = await make((ws) => { ws.addRow(['A', 'B']); ws.addRow([1, 'x']); ws.addRow([2, 'y']); });
  const { sheets } = await parseExcel(f);
  assert.deepStrictEqual(sheets[0].headers, ['A', 'B']);
  assert.deepStrictEqual(sheets[0].rows, [[1, 'x'], [2, 'y']]);
});

test('rechaza encabezados numéricos', async () => {
  const f = await make((ws) => { ws.addRow([1, 'B']); ws.addRow([1, 2]); });
  await assert.rejects(parseExcel(f), ExcelValidationError);
});

test('rechaza encabezados con huecos', async () => {
  const f = await make((ws) => { ws.addRow(['A', null, 'C']); });
  await assert.rejects(parseExcel(f), /columna 2/);
});

test('importa el resultado guardado de las fórmulas', async () => {
  const f = await make((ws) => { ws.addRow(['A', 'B']); ws.addRow([1, { formula: 'A2*2', result: 2 }]); });
  assert.deepStrictEqual((await parseExcel(f)).sheets[0].rows, [[1, 2]]);
});

test('enumera hojas e importa solo las seleccionadas', async (t) => {
  const fs = require('fs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-sheets-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'datos.xlsx');
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('Válida').addRows([['Columna'], [1]]);
  wb.addWorksheet('Inválida').addRow([42]);
  await wb.xlsx.writeFile(file);
  assert.deepStrictEqual(await listExcelSheets(file), ['Válida', 'Inválida']);
  assert.deepStrictEqual((await parseExcel(file, () => {}, ['Válida'])).sheets,
    [{ name: 'Válida', headers: ['Columna'], rows: [[1]] }]);
  await assert.rejects(parseExcel(file, () => {}, ['Ausente']), /selección/);
  await assert.rejects(parseExcel(file, () => {}, ['Inválida']), /encabezado/);
});

test('rechaza hoja vacía', async () => {
  const f = await make(() => {});
  await assert.rejects(parseExcel(f), ExcelValidationError);
});

test('maneja muchas filas', async () => {
  const f = await make((ws) => { ws.addRow(['A']); for (let i = 0; i < 50000; i++) ws.addRow([i]); });
  const { sheets } = await parseExcel(f);
  assert.strictEqual(sheets[0].rows.length, 50000);
});
