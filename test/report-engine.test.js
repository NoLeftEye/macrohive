const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../src/worker/report-engine');
const { sortRows } = require('../src/worker/sort');

const sheet = {
  name: 'Ventas', headers: ['Grupo', 'Subgrupo', 'Importe', 'Activo', 'Texto'],
  rows: [
    ['A', 'X', 10, true, 'uno'],
    ['A', 'Y', 20, false, 'dos'],
    ['B', 'X', null, true, 'tres'],
    ['B', 'X', '20', true, 'cuatro'],
    [null, 'Y', 5, false, 'cinco'],
  ],
};
const emptyLogic = () => ({ name: 'Reporte', groups: [], measures: [], conditions: [] });
const condition = (column, operator, value, join = 'AND', source = 'Ventas') =>
  ({ sheet: source, column, operator, value, join });

test('ordena valores mixtos de forma estable sin modificar los datos originales', () => {
  const rows = [[null, 'vacío'], [10, 'diez'], [2, 'dos'], [2, 'empate'], ['', 'vacío 2'], ['10', 'texto'], [false, 'booleano']];
  assert.deepEqual(sortRows(rows, 0, 'asc').map((row) => row[1]),
    ['dos', 'empate', 'diez', 'booleano', 'texto', 'vacío', 'vacío 2']);
  assert.deepEqual(sortRows(rows, 0, 'desc').map((row) => row[1]),
    ['texto', 'booleano', 'diez', 'dos', 'empate', 'vacío', 'vacío 2']);
  assert.equal(rows[0][1], 'vacío');
  assert.throws(() => sortRows(rows, 0, 'otro'), /orden/);
});

test('ordena todo el resumen antes de paginar sin alterar el detalle ni el orden original', () => {
  const many = { name: 'Datos', headers: ['Grupo', 'Valor'],
    rows: Array.from({ length: 305 }, (_, i) => [`G${i}`, 304 - i]) };
  const logic = { ...emptyLogic(), groups: [{ sheet: 'Datos', column: 'Grupo' }],
    measures: [{ sheet: 'Datos', column: 'Valor', operation: 'sum' }] };
  const report = engine.createReport(logic, [many])[0];
  assert.deepEqual(engine.getSummaryEntries(report, 200, 3, { column: 1, direction: 'asc' }).map((entry) => entry.values[1]), [200, 201, 202]);
  assert.deepEqual(engine.getSummaryEntries(report, 0, 3, { column: 1, direction: 'desc' }).map((entry) => entry.values[1]), [304, 303, 302]);
  assert.deepEqual(engine.getSummaryEntries(report, 0, 2).map((entry) => entry.values[0]), ['G0', 'G1']);
  assert.deepEqual(engine.getEntries(report, 0, 2).map((entry) => entry.value), ['G0', 'G1']);
  assert.throws(() => engine.getSummaryEntries(report, 0, 1, { column: 2, direction: 'asc' }), /orden/);
});

test('agrupa por niveles, calcula medidas y pagina solo entradas visibles', () => {
  const logic = {
    ...emptyLogic(),
    groups: ['Grupo', 'Subgrupo'].map((column) => ({ sheet: 'Ventas', column })),
    measures: ['count', 'sum', 'average', 'min', 'max'].map((operation) =>
      ({ operation, sheet: 'Ventas', column: operation === 'count' ? '' : 'Importe' })),
  };
  const reports = engine.createReport(logic, [sheet]);
  assert.deepEqual(engine.summary(reports)[0].total, [5, 35, 35 / 3, 5, 20]);
  assert.equal(engine.summary(reports)[0].visibleCount, 3);
  const initial = engine.getEntries(reports[0], 0, 200);
  assert.deepEqual(initial.map((entry) => entry.value), ['A', 'B', null]);
  assert.deepEqual(initial[1].measures, [2, null, null, null, null]);
  assert.equal(engine.toggle(reports[0], initial[0].id), 5);
  const nested = engine.getEntries(reports[0], 1, 2);
  assert.deepEqual(nested.map((entry) => entry.value), ['X', 'Y']);
  assert.equal(engine.toggle(reports[0], nested[0].id), 6);
  const page = engine.getEntries(reports[0], 2, 2);
  assert.equal(page[0].type, 'row');
  assert.deepEqual(page[0].values, sheet.rows[0]);
  assert.equal(page[1].value, 'Y');
  assert.equal(engine.toggle(reports[0], initial[0].id), 3);
  assert.throws(() => engine.getEntries(reports[0], 0, 201), /no es válida/);
  assert.throws(() => engine.toggle(reports[0], 999), /no está disponible/);
});

test('respeta el orden de agrupaciones y medidas en el resumen y el detalle', () => {
  const logic = {
    ...emptyLogic(),
    groups: ['Subgrupo', 'Grupo'].map((column) => ({ sheet: 'Ventas', column })),
    measures: [
      { operation: 'sum', sheet: 'Ventas', column: 'Importe' },
      { operation: 'count', sheet: 'Ventas', column: '' },
    ],
  };
  const report = engine.createReport(logic, [sheet]);
  const metadata = engine.summary(report)[0];
  assert.deepEqual(metadata.groups, ['Subgrupo', 'Grupo']);
  assert.deepEqual(metadata.measures.map((item) => item.operation), ['sum', 'count']);
  assert.deepEqual(metadata.total, [35, 5]);
  assert.deepEqual(engine.getEntries(report[0], 0, 10).map((entry) => entry.value), ['X', 'Y']);
});

test('evalúa filtros por hoja con precedencia Y sobre O y tipos explícitos', () => {
  const logic = {
    ...emptyLogic(),
    conditions: [
      condition('Grupo', '=', 'A'),
      condition('Importe', '>=', '20', 'OR'),
      condition('Activo', '=', 'true'),
      condition('Valor', '=', 'ok', 'AND', 'Otra'),
    ],
  };
  const other = { name: 'Otra', headers: ['Valor'], rows: [['ok'], ['no']] };
  const reports = engine.createReport(logic, [sheet, other]);
  assert.deepEqual(engine.summary(reports).map((item) => item.rowCount), [3, 1]);
  assert.deepEqual(engine.getEntries(reports[0], 0, 10).map((item) => item.index), [0, 1, 3]);
  assert.deepEqual(engine.getEntries(reports[1], 0, 10)[0].values, ['ok']);
});

test('maneja vacíos, conversión inválida y comparaciones literales', () => {
  const counts = (item) => engine.summary(engine.createReport({ ...emptyLogic(), conditions: [item] }, [sheet]))[0].rowCount;
  assert.equal(counts(condition('Importe', '=', '')), 1);
  assert.equal(counts(condition('Importe', '!=', '')), 1);
  assert.equal(counts(condition('Importe', '>', '')), 1);
  assert.equal(counts(condition('Importe', '!=', 'abc')), 2);
  assert.equal(counts(condition('Activo', '!=', 'invalid')), 0);
  assert.equal(counts(condition('Activo', '=', ' TRUE ')), 3);
  assert.equal(counts(condition('Texto', '>', 'tres')), 1);
});

test('busca todos los términos de un filtro ~ sin distinguir mayúsculas en cualquier tipo', () => {
  const searchable = {
    name: 'Datos', headers: ['Texto', 'Número', 'Fecha', 'Activo'],
    columnTypes: [null, 'number', 'date', 'boolean'],
    rows: [
      ['AlPhA delta', { type: 'number', value: '120.5' }, { type: 'date', value: '2024-01-02' }, true],
      ['alpha zeta', { type: 'number', value: '42' }, { type: 'date', value: '2025-03-10' }, false],
    ],
  };
  const counts = (column, value) => engine.summary(engine.createReport({
    ...emptyLogic(), conditions: [condition(column, '~', value, 'AND', 'Datos')],
  }, [searchable]))[0].rowCount;
  assert.equal(counts('Texto', 'ALPHA   delta'), 1);
  assert.equal(counts('Texto', 'alpha missing'), 0);
  assert.equal(counts('Texto', '   '), 0);
  assert.equal(counts('Número', '20 5'), 1);
  assert.equal(counts('Fecha', '2024 01'), 1);
  assert.equal(counts('Activo', 'TRU'), 1);
});

test('rechaza referencias incompatibles o ausentes sin devolver resultados parciales', () => {
  assert.throws(() => engine.createReport(emptyLogic(), [sheet]), /Configura al menos/);
  assert.throws(() => engine.createReport(emptyLogic(), null), /Abre una fuente de datos/);
  const logic = { ...emptyLogic(), groups: [{ sheet: 'Ventas', column: 'Ausente' }] };
  assert.throws(() => engine.createReport(logic, [sheet]), /Falta la columna/);
  logic.groups.push({ sheet: 'Inexistente', column: 'X' });
  assert.throws(() => engine.createReport(logic, [sheet]), /Falta la hoja/);
});

test('consulta bloques intermedios sin perder filas después de grupos expandidos', () => {
  const many = { name: 'Datos', headers: ['Grupo', 'Valor'], rows: Array.from({ length: 600 }, (_, i) => [i < 300 ? 'A' : 'B', i]) };
  const logic = { ...emptyLogic(), groups: [{ sheet: 'Datos', column: 'Grupo' }] };
  const report = engine.createReport(logic, [many])[0];
  const groups = engine.getEntries(report, 0, 10);
  engine.toggle(report, groups[0].id);
  engine.toggle(report, groups[1].id);
  assert.equal(engine.summary([report])[0].visibleCount, 602);
  const page = engine.getEntries(report, 295, 15);
  assert.deepEqual(page.filter((entry) => entry.type === 'group').map((entry) => entry.value), ['B']);
  assert.deepEqual(page.filter((entry) => entry.type === 'row').map((entry) => entry.index),
    Array.from({ length: 14 }, (_, i) => 294 + i));
  assert.equal(engine.getEntries(report, 601, 10)[0].index, 599);
});

test('resume combinaciones únicas de grupos y medidas sobre las filas filtradas', () => {
  const logic = {
    ...emptyLogic(),
    groups: ['Grupo', 'Subgrupo'].map((column) => ({ sheet: 'Ventas', column })),
    measures: [
      { operation: 'count', sheet: 'Ventas', column: '' },
      { operation: 'sum', sheet: 'Ventas', column: 'Importe' },
    ],
    conditions: [condition('Activo', '=', 'true')],
  };
  const report = engine.createReport(logic, [sheet])[0];
  const metadata = engine.summary([report])[0];
  assert.deepEqual(metadata.groups, ['Grupo', 'Subgrupo']);
  assert.equal(metadata.summaryCount, 2);
  assert.deepEqual(engine.getSummaryEntries(report, 0, 200), [
    { values: ['A', 'X', 1, 10] },
    { values: ['B', 'X', 2, null] },
  ]);
  assert.deepEqual(engine.getSummaryEntries(report, 1, 1), [{ values: ['B', 'X', 2, null] }]);
  const groups = engine.getEntries(report, 0, 10);
  engine.toggle(report, groups[0].id);
  assert.deepEqual(engine.getSummaryEntries(report, 0, 200)[0].values, ['A', 'X', 1, 10]);
  assert.throws(() => engine.getSummaryEntries(report, 0, 201), /no es válida/);
});

test('añade totales generales al final de resúmenes agrupados sin alterar los resúmenes simples', () => {
  const logic = {
    ...emptyLogic(),
    groups: ['Grupo', 'Subgrupo'].map((column) => ({ sheet: 'Ventas', column })),
    measures: ['count', 'sum', 'average', 'min', 'max'].map((operation) =>
      ({ operation, sheet: 'Ventas', column: operation === 'count' ? '' : 'Importe' })),
    conditions: [condition('Activo', '=', 'true')],
  };
  const report = engine.createReport(logic, [sheet])[0];
  const entries = engine.getSummaryEntries(report, 1, 2, null, true);
  assert.deepEqual(entries, [
    { values: ['B', 'X', 2, null, null, null, null] },
    { values: ['Total general', null, 3, 10, 10, 10, 10], type: 'total' },
  ]);
  assert.equal(engine.getSummaryEntries(report, 0, 200, null, false).length, report.root.summaryCount);

  logic.groups = [];
  const ungrouped = engine.createReport(logic, [sheet])[0];
  assert.equal(engine.getSummaryEntries(ungrouped, 0, 200, null, true).length, 1);
});

test('resume medidas sin grupos y maneja grupos sin resultados', () => {
  const logic = {
    ...emptyLogic(),
    measures: [
      { operation: 'count', sheet: 'Ventas', column: '' },
      { operation: 'sum', sheet: 'Ventas', column: 'Importe' },
    ],
    conditions: [condition('Grupo', '=', 'ausente')],
  };
  const report = engine.createReport(logic, [sheet])[0];
  assert.equal(engine.summary([report])[0].summaryCount, 1);
  assert.deepEqual(engine.getSummaryEntries(report, 0, 5), [{ values: [0, null] }]);
  logic.groups = [{ sheet: 'Ventas', column: 'Grupo' }];
  const grouped = engine.createReport(logic, [sheet])[0];
  assert.equal(engine.summary([grouped])[0].summaryCount, 0);
  assert.deepEqual(engine.getSummaryEntries(grouped, 0, 5), []);
  logic.groups = [];
  logic.measures = [];
  const noMeasures = engine.createReport(logic, [sheet])[0];
  assert.equal(engine.summary([noMeasures])[0].summaryCount, 0);
});

test('pagina resultados de resumen a través de grupos anidados', () => {
  const many = { name: 'Datos', headers: ['Grupo', 'Valor'], rows: Array.from({ length: 600 }, (_, i) => [i < 300 ? 'A' : 'B', i]) };
  const logic = { ...emptyLogic(), groups: ['Grupo', 'Valor'].map((column) => ({ sheet: 'Datos', column })) };
  const report = engine.createReport(logic, [many])[0];
  assert.equal(engine.summary([report])[0].summaryCount, 600);
  assert.deepEqual(engine.getSummaryEntries(report, 298, 4), [
    { values: ['A', 298] }, { values: ['A', 299] }, { values: ['B', 300] }, { values: ['B', 301] },
  ]);
});
