const test = require('node:test');
const assert = require('node:assert/strict');
const Typing = require('../src/worker/typing');
const engine = require('../src/worker/report-engine');
const { sortRows } = require('../src/worker/sort');
const TypingDocument = require('../src/worker/typing-document');

const tagged = (type, value) => ({ type, value });

test('valida importes decimales completos sin perder precisión', () => {
  for (const [input, expected] of [['$1,234.50', '1234.5'], ['$+1', '1'], ['-0.10', '-0.1'],
    ['9007199254740993', '9007199254740993'], ['.001', '0.001']]) {
    assert.deepEqual(Typing.convert(input, 'number'), tagged('number', expected));
  }
  for (const input of ['1,23', '1.234,56', '$ 1', '123abc', 'Infinity',
    '1'.repeat(39), '0.' + '1'.repeat(19)]) {
    assert.equal(Typing.convert(input, 'number'), null, input);
  }
});

test('valida fechas del calendario y seriales Excel 1900', () => {
  for (const [input, expected] of [[1, '1900-01-01'], [59, '1900-02-28'],
    [61, '1900-03-01'], ['1/1/2026', '2026-01-01'], ['29-02-2024', '2024-02-29'],
    ['01/01/0001', '0001-01-01']]) {
    assert.deepEqual(Typing.convert(input, 'date'), tagged('date', expected));
  }
  for (const input of [0, 60, 1.5, '29/02/2023', '1/2-2026', '2026-01-01', '01/01/0000']) {
    assert.equal(Typing.convert(input, 'date'), null, String(input));
  }
});

test('acepta exclusivamente las equivalencias booleanas indicadas', () => {
  for (const value of [true, 1, '1', 'si', 'SI', 'Y', 'S']) assert.equal(Typing.convert(value, 'boolean'), true);
  for (const value of [false, 0, '0', 'no', 'NO', 'N']) assert.equal(Typing.convert(value, 'boolean'), false);
  for (const value of ['true', 'false', 'sí', 2, 'yes']) assert.equal(Typing.convert(value, 'boolean'), null);
});

test('perfila columnas completas y aplica sin alterar valores originales', () => {
  const sheet = { name: 'Datos', headers: ['A', 'B', 'C'], rows: [['1', 'si', null], ['incompatible', 'NO', '']] };
  const columns = Typing.profile(sheet);
  assert.deepEqual(columns[0].compatible, ['text']);
  assert.deepEqual(columns[0].errors.number, [{ row: 2, value: 'incompatible' }]);
  assert.deepEqual(columns[1].compatible, ['text', 'boolean']);
  assert.equal(columns[2].current, 'empty');
  assert.deepEqual(columns[2].compatible, []);
  assert.throws(() => Typing.apply(sheet, ['number', null, null]), /Tipado incompatible/);
  assert.deepEqual(Typing.apply(sheet, [null, 'boolean', null]).rows, [['1', true, null], ['incompatible', false, '']]);
  assert.deepEqual(sheet.rows, [['1', 'si', null], ['incompatible', 'NO', '']]);
});

test('filtra, agrupa, ordena y agrega decimales exactos', () => {
  const original = { name: 'Datos', headers: ['Valor'], rows: [['0.1'], ['0.10'], ['0.2'], ['9007199254740993']] };
  const sheet = Typing.apply(original, ['number']);
  const logic = { name: 'L', groups: [{ sheet: 'Datos', column: 'Valor' }],
    measures: ['sum', 'average', 'min', 'max'].map((operation) => ({ sheet: 'Datos', column: 'Valor', operation })),
    conditions: [] };
  const report = engine.createReport(logic, [sheet])[0];
  assert.deepEqual(engine.summary([report])[0].total, [
    tagged('number', '9007199254740993.4'), tagged('number', '2251799813685248.35'),
    tagged('number', '0.1'), tagged('number', '9007199254740993'),
  ]);
  assert.equal(report.root.children.size, 3);
  assert.deepEqual(sortRows(sheet.rows, 0, 'desc').map((row) => row[0].value), ['9007199254740993', '0.2', '0.1', '0.1']);
  assert.deepEqual(engine.getSummaryEntries(report, 0, 3, { column: 0, direction: 'desc' }).map((entry) => entry.values[0].value),
    ['9007199254740993', '0.2', '0.1']);
  logic.conditions = [{ sheet: 'Datos', column: 'Valor', operator: '>=', value: '0.2', join: 'AND' }];
  assert.equal(engine.summary(engine.createReport(logic, [sheet]))[0].rowCount, 2);
  logic.conditions[0].value = 'incorrecto';
  assert.throws(() => engine.createReport(logic, [sheet]), /valor incompatible/);
});

test('redondea promedios y calcula mínimo y máximo cronológicos', () => {
  const sheet = Typing.apply({ name: 'Datos', headers: ['N', 'Fecha'], rows: [
    ['-1', '31/12/2025'], ['0', '01/01/2026'], ['0', '1/1/2026'],
  ] }, ['number', 'date']);
  const logic = { name: 'L', groups: [], conditions: [{ sheet: 'Datos', column: 'Fecha', operator: '>', value: '1/1/2025', join: 'AND' }],
    measures: [{ sheet: 'Datos', column: 'N', operation: 'average' },
      ...['min', 'max', 'sum'].map((operation) => ({ sheet: 'Datos', column: 'Fecha', operation }))] };
  assert.deepEqual(engine.summary(engine.createReport(logic, [sheet]))[0].total,
    [tagged('number', '-0.333333'), tagged('date', '2025-12-31'), tagged('date', '2026-01-01'), null]);
  assert.deepEqual(sortRows(sheet.rows, 1, 'desc').map((row) => row[1].value), ['2026-01-01', '2026-01-01', '2025-12-31']);
  logic.conditions[0].value = '30/02/2025';
  assert.throws(() => engine.createReport(logic, [sheet]), /valor incompatible/);
});

test('mantiene sumas mayores al límite de entrada y redondea mitades alejándose de cero', () => {
  const huge = '9'.repeat(38);
  const sheet = Typing.apply({ name: 'Datos', headers: ['N'], rows: [[huge], [huge]] }, ['number']);
  const makeLogic = (operation) => ({ name: 'L', groups: [], conditions: [],
    measures: [{ sheet: 'Datos', column: 'N', operation }] });
  assert.equal(engine.summary(engine.createReport(makeLogic('sum'), [sheet]))[0].total[0].value,
    '199999999999999999999999999999999999998');
  for (const [value, expected] of [['0.000001', '0.000001'], ['-0.000001', '-0.000001']]) {
    const data = Typing.apply({ name: 'Datos', headers: ['N'], rows: [[value], ['0']] }, ['number']);
    assert.equal(engine.summary(engine.createReport(makeLogic('average'), [data]))[0].total[0].value, expected);
  }
});

test('los filtros booleanos tipados aceptan equivalencias y literales anteriores', () => {
  const sheet = Typing.apply({ name: 'Datos', headers: ['Activo'], rows: [['si'], ['N'], [1], [null]] }, ['boolean']);
  const logic = { name: 'L', groups: [], measures: [], conditions: [
    { sheet: 'Datos', column: 'Activo', operator: '=', value: 'true', join: 'AND' },
  ] };
  assert.equal(engine.summary(engine.createReport(logic, [sheet]))[0].rowCount, 2);
  logic.conditions[0].value = 'NO';
  assert.equal(engine.summary(engine.createReport(logic, [sheet]))[0].rowCount, 1);
  logic.conditions[0].value = 'tal vez';
  assert.throws(() => engine.createReport(logic, [sheet]), /valor incompatible/);
});

test('exporta e importa todas las columnas por nombre, sin depender de su orden', () => {
  const sheets = [
    { name: 'A', headers: ['x', 'y'], rows: [['1', 'si']], columnTypes: ['number', 'boolean'] },
    { name: 'B', headers: ['z'], rows: [['valor']] },
  ];
  const document = TypingDocument.makeDocument(sheets);
  assert.deepEqual(document.sheets[0].columns, [{ name: 'x', type: 'number' }, { name: 'y', type: 'boolean' }]);
  document.sheets.reverse();
  document.sheets[1].columns.reverse();
  const result = TypingDocument.prepareImport(JSON.stringify(document), sheets);
  assert.deepEqual(result.types, [['number', 'boolean'], [null]]);
  assert.deepEqual(result.converted[0].rows, [[tagged('number', '1'), true]]);
  assert.deepEqual(sheets[0].rows, [['1', 'si']]);
});

test('rechaza documentos inválidos, columnas distintas o incompatibles sin aplicar nada', () => {
  const sheets = [{ name: 'A', headers: ['x', 'y'], rows: [['1', 'malo']] }];
  const document = TypingDocument.makeDocument(sheets);
  const check = (changed, error) => assert.throws(() => TypingDocument.prepareImport(JSON.stringify(changed), sheets), error);
  assert.throws(() => TypingDocument.prepareImport('{', sheets), /JSON válido/);
  check({ ...document, version: 2 }, /formato/);
  check({ ...document, sheets: [] }, /hojas/);
  check({ ...document, sheets: [{ name: 'Otra', columns: document.sheets[0].columns }] }, /no coinciden/);
  check({ ...document, sheets: [{ name: 'A', columns: [{ name: 'x', type: null }] }] }, /no coinciden/);
  check({ ...document, sheets: [{ name: 'A', columns: [{ name: 'x', type: null }, { name: 'x', type: null }] }] }, /duplicadas|inválidos/);
  check({ ...document, sheets: [{ name: 'A', columns: [{ name: 'x', type: null }, { name: 'z', type: null }] }] }, /no coincide/);
  check({ ...document, sheets: [{ name: 'A', columns: [{ name: 'x', type: null }, { name: 'y', type: 'otro' }] }] }, /inválidos/);
  document.sheets[0].columns[0].type = 'number';
  document.sheets[0].columns[1].type = 'boolean';
  check(document, /Tipado incompatible/);
  assert.deepEqual(sheets[0].rows, [['1', 'malo']]);
  const empty = [{ name: 'A', headers: ['x'], rows: [[null]] }];
  const emptyDoc = TypingDocument.makeDocument(empty);
  emptyDoc.sheets[0].columns[0].type = 'number';
  assert.throws(() => TypingDocument.prepareImport(JSON.stringify(emptyDoc), empty), /Tipado incompatible/);
});
