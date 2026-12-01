const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/renderer/logic-model');

function example() {
  return {
    name: 'Resumen',
    groups: [{ sheet: 'Ventas.2026', column: 'Artículo "principal"' }],
    measures: [
      { operation: 'count', sheet: 'Inventario', column: '' },
      { operation: 'sum', sheet: 'Inventario', column: 'Cantidad total' },
    ],
    conditions: [
      { sheet: 'Ventas.2026', column: 'Artículo "principal"', operator: '!=', value: '001', join: 'AND' },
      { sheet: 'Inventario', column: 'Cantidad total', operator: '>=', value: '10', join: 'OR' },
    ],
  };
}

test('conserva referencias y valores literales al exportar e importar', () => {
  const logic = example();
  const serialized = JSON.stringify(model.makeDocument([logic], 'logic'));
  assert.deepEqual(model.parseDocument(serialized), [logic]);
  assert.equal(model.formatReference(logic.groups[0]), '["Ventas.2026"]["Artículo \\"principal\\""]');
  assert.deepEqual(model.incompatibilities(logic, [
    { name: 'Ventas.2026', headers: ['Artículo "principal"'] },
    { name: 'Inventario', headers: ['Cantidad total'] },
  ]), []);
});

test('detecta hojas o columnas incompatibles sin confundir espacios y puntos', () => {
  const problems = model.incompatibilities(example(), [
    { name: 'Ventas.2026', headers: ['Artículo principal'] },
  ]);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /Falta la columna/);
  assert.match(problems[1], /Falta la hoja/);
});

test('rechaza documentos y condiciones inválidos antes de importar', () => {
  assert.throws(() => model.parseDocument('{'), /JSON válido/);
  assert.throws(() => model.parseDocument(JSON.stringify({ format: 'mci-auditor-logic', version: 2 })), /versión/);
  const logic = example();
  logic.conditions[0].join = 'XOR';
  assert.throws(() => model.parseDocument(JSON.stringify({
    format: 'mci-auditor-logic', version: 1, kind: 'logic', logics: [logic],
  })), /condición inválida/);
  assert.throws(() => model.makeDocument([example(), example()], 'logic'), /documento lógico/);
});

test('exige nombres únicos normalizados y encuentra un nombre disponible', () => {
  const first = example();
  const duplicate = { ...example(), name: ' resumen ' };
  assert.throws(() => model.validateNames([first, duplicate]), /Ya existe/);
  assert.throws(() => model.parseDocument(JSON.stringify({
    format: 'mci-auditor-logic', version: 1, kind: 'document', logics: [first, duplicate],
  })), /Ya existe/);
  assert.throws(() => model.validateNames([{ name: '  ' }]), /vacío/);
  assert.equal(model.availableName([{ name: 'Lógica 1' }, { name: 'lógica 3' }]), 'Lógica 2');
});
