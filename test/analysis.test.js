const test = require('node:test');
const assert = require('node:assert/strict');
const charts = require('../src/renderer/analysis-view');

const sheet = { groups: ['Categoría', 'Zona'], measures: [{ operation: 'sum', column: 'Importe' }] };
const analysis = { name: 'Ventas', type: 'bar', sheet: 'Datos', group: 'Zona',
  measure: { operation: 'sum', column: 'Importe' } };

test('obtiene categorías y medidas del resumen sin perder otras agrupaciones', () => {
  assert.deepEqual(charts.points(sheet, [{ values: ['A', 'Norte', { type: 'number', value: '12.30' }] }], analysis),
    [{ label: 'Zona: Norte · Categoría: A', value: 12.3, text: '12.30' }]);
  assert.deepEqual(charts.points({ groups: [], measures: sheet.measures }, [{ values: [4] }],
    { ...analysis, group: null }), [{ label: 'Total', value: 4, text: '4' }]);
});

test('informa configuraciones obsoletas y valores que no pueden graficarse', () => {
  assert.throws(() => charts.points(sheet, [{ values: ['A', 'N', 1] }], { ...analysis, group: 'Ausente' }), /agrupación/);
  assert.throws(() => charts.points(sheet, [], analysis), /No hay resultados/);
  assert.throws(() => charts.points(sheet, [{ values: ['A', 'N', null] }], analysis), /no numéricos/);
  assert.throws(() => charts.points(sheet, [{ values: ['A', 'N', { type: 'number', value: '1e-500' }] }], analysis), /fuera del rango/);
  assert.throws(() => charts.points(sheet, [{ values: ['A', 'N', -1] }], { ...analysis, type: 'pie' }), /negativos/);
});
