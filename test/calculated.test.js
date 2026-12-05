const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Formula = require('../src/worker/formula');
const Calculated = require('../src/worker/calculated');
const Typing = require('../src/worker/typing');
const TypingDocument = require('../src/worker/typing-document');
const Db = require('../src/worker/db');

const sheet = () => ({
  name: 'Ventas',
  headers: ['Precio', 'Cantidad', 'Texto', 'Sin dato'],
  rows: [[10, 2, 'a', null], [2.5, 4, 'b', ''], [null, 3, 'c', null]],
});

async function values(formula, source = sheet()) {
  const next = await Calculated.addColumn(source, 'R', formula);
  return next.rows.map((row) => row[next.headers.length - 1]);
}

test('respeta precedencia, paréntesis y signo', async () => {
  assert.deepEqual(await values('Ventas.Precio + Ventas.Cantidad * 2'), ['14', '10.5', '6']);
  assert.deepEqual(await values('(Ventas.Precio + Ventas.Cantidad) * 2'), ['24', '13', '6']);
  assert.deepEqual(await values('-Ventas.Precio / 4 - -1'), ['-1.5', '0.375', '1']);
  assert.deepEqual(await values('"Ventas"."Cantidad" / 3 * 3'), ['2', '4', '3']);
});

test('usa decimales exactos y trata vacíos como cero', async () => {
  const source = { name: 'S', headers: ['A', 'B'], rows: [[0.1, 0.2], [null, 5]] };
  assert.deepEqual(await values('S.A + S.B', source), ['0.3', '5']);
  assert.deepEqual(await values('1 / 3', source), ['0.333333333333333333', '0.333333333333333333']);
});

test('rechaza fórmulas inválidas, columnas no numéricas y división entre cero', async () => {
  const bad = ['', '1 +', '(1', '1)', '1 2', 'Ventas.Precio.x', 'Precio', 'Otra.Precio', 'Ventas.Nada',
    'Ventas.Texto + 1', 'Ventas.Sin dato + 1'];
  for (const formula of bad) await assert.rejects(() => values(formula), Formula.FormulaError, formula);
  await assert.rejects(() => values('Ventas.Cantidad / Ventas.Precio'), /División entre cero en la fila 3/);
  await assert.rejects(() => Calculated.addColumn(sheet(), 'precio', '1'), /Ya existe/);
});

test('las columnas tipadas Número son operables y las calculadas no pueden cambiar de tipo', async () => {
  const source = { name: 'S', headers: ['A'], rows: [['$1,000.50'], ['2']] };
  await assert.rejects(() => values('S.A', source), /no es numérica/);
  assert.deepEqual(await values('S.A', { ...source, columnTypes: ['number'] }), ['1000.5', '2']);
  const typed = await Calculated.addColumn({ ...source, columnTypes: ['number'] }, 'B', 'S.A * 2');
  assert.deepEqual(typed.rows, [['$1,000.50', '2001'], ['2', '4']]);
  assert.deepEqual(typed.columnTypes, ['number', 'number']);
  assert.deepEqual([...Calculated.lockedColumns(typed)].sort(), [0, 1]);
  const document = TypingDocument.makeDocument([typed]);
  document.sheets[0].columns[1].type = null;
  assert.throws(() => TypingDocument.prepareImport(JSON.stringify(document), [typed]), /no se puede cambiar/);
  assert.equal(Typing.apply(typed, typed.columnTypes).rows[0][1].value, '2001');
});

test('editar recalcula las columnas posteriores y eliminar respeta dependencias', async () => {
  let current = { name: 'S', headers: ['A'], rows: [[1], [2]] };
  current = await Calculated.addColumn(current, 'B', 'S.A * 2');
  current = await Calculated.addColumn(current, 'C', 'S.B + 1');
  current = await Calculated.updateColumn(current, 1, 'S.A * 10');
  assert.deepEqual(current.rows, [[1, '10', '11'], [2, '20', '21']]);
  assert.throws(() => Calculated.removeColumn(current, 1), /usa esta columna/);
  current = Calculated.removeColumn(current, 2);
  current = Calculated.removeColumn(current, 1);
  assert.deepEqual(current.headers, ['A']);
  assert.equal(current.calculated, undefined);
  await assert.rejects(() => Calculated.updateColumn(current, 0, '1'), /no es una columna calculada/);
});

test('persiste y recalcula con los datos nuevos de la API', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mh-calc-'));
  const db = Db.openProject(dir);
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const source = { type: 'api', config: { url: 'http://x', method: 'GET' } };
  Db.saveSources(db, [{ sheet: { name: 'API', headers: ['A'], rows: [[1], [2]] }, source }]);
  const original = Db.loadDataset(db)[0];
  const next = await Calculated.addColumn(original, 'Doble', 'API.A * 2');
  Db.saveSheet(db, 0, next);
  const reopened = Db.loadDataset(db)[0];
  assert.deepEqual(reopened.rows, [[1, '2'], [2, '4']]);
  assert.deepEqual(reopened.columnTypes, [null, 'number']);
  assert.deepEqual(reopened.calculated, [null, { formula: 'API.A * 2' }]);

  const rebuilt = await Calculated.rebuild(reopened, { name: 'API', headers: ['A'], rows: [[5], [6], [7]] });
  Db.saveSources(db, [{ sheet: rebuilt, source }], Db.getSources(db)[0].id);
  assert.deepEqual(Db.loadDataset(db)[0].rows, [[5, '10'], [6, '12'], [7, '14']]);
  assert.deepEqual(Db.loadDataset(db)[0].calculated, [null, { formula: 'API.A * 2' }]);

  await assert.rejects(() => Calculated.rebuild(reopened, { name: 'API', headers: ['A'], rows: [['x']] }), /no es numérica/);
  await assert.rejects(() => Calculated.rebuild(reopened, { name: 'API', headers: ['A', 'doble'], rows: [[1, 2]] }), /coincide/);
  assert.deepEqual(Db.loadDataset(db)[0].rows[0], [5, '10']);
});
