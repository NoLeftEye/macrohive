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
  assert.deepEqual(model.parseDocument(serialized), { folders: [], logics: [{ ...logic, id: 'legacy', folderId: null, order: 0 }] });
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
  assert.throws(() => model.parseDocument(JSON.stringify({ format: 'mci-auditor-logic', version: 4 })), /versión/);
  const logic = example();
  logic.conditions[0].join = 'XOR';
  assert.throws(() => model.parseDocument(JSON.stringify({
    format: 'mci-auditor-logic', version: 1, kind: 'logic', logics: [logic],
  })), /condición inválida/);
  assert.throws(() => model.makeDocument([example(), example()], 'logic'), /documento lógico/);
});

test('admite el operador de búsqueda de texto en documentos lógicos', () => {
  const logic = example();
  logic.conditions[0].operator = '~';
  assert.ok(model.OPERATORS.includes('~'));
  assert.equal(model.parseDocument(JSON.stringify(model.makeDocument([logic], 'logic'))).logics[0]
    .conditions[0].operator, '~');
});

test('exige nombres únicos normalizados y encuentra un nombre disponible', () => {
  const first = example();
  const duplicate = { ...example(), name: 'resumen' };
  assert.throws(() => model.validateNames([first, duplicate]), /Ya existe/);
  assert.throws(() => model.parseDocument(JSON.stringify({
    format: 'mci-auditor-logic', version: 1, kind: 'document', logics: [first, duplicate],
  })), /una lógica/);
  assert.throws(() => model.validateNames([{ name: '  ' }]), /vacío/);
  assert.equal(model.availableName([{ name: 'Logica_1' }, { name: 'logica_3' }]), 'Logica_2');
});

test('limita nombres y migra los anteriores sin perder nombres válidos ni datos', () => {
  assert.doesNotThrow(() => model.validateNames([{ name: 'A'.repeat(29) }]));
  for (const name of ['A'.repeat(30), 'con espacio', 'Lógica', 'a-b']) {
    assert.throws(() => model.validateNames([{ name }]), /29 caracteres/);
  }
  const logics = [
    { ...example(), name: 'Ventas Ñ', id: 'a' },
    { ...example(), name: 'Ventas_N', id: 'b' },
    { ...example(), name: 'A'.repeat(35), id: 'c' },
    { ...example(), name: 'a'.repeat(34), id: 'd' },
  ];
  const result = model.migrateNames(logics);
  assert.deepEqual(result.logics.map((item) => item.name),
    ['Ventas_N_2', 'Ventas_N', 'A'.repeat(29), `${'a'.repeat(27)}_2`]);
  assert.equal(result.logics[0].id, 'a');
  assert.deepEqual(result.logics[0].groups, logics[0].groups);
  assert.equal(result.changes.length, 3);
  assert.deepEqual(model.migrateNames(result.logics).changes, []);
  model.validateNames(result.logics);
});

test('importa nombres antiguos con colisiones sin modificar el proyecto si falla', () => {
  const project = { folders: [], logics: [{ ...example(), id: 'a', folderId: null, order: 0, name: 'Venta_N' }] };
  const imported = { folders: [], logics: [{ ...example(), id: 'b', folderId: null, order: 0, name: 'Venta Ñ' }] };
  const added = model.importProject(project, imported);
  assert.equal(added[0].name, 'Venta_N_2');
  assert.deepEqual(imported.nameChanges, [{ from: 'Venta Ñ', to: 'Venta_N_2' }]);
  const before = structuredClone(project);
  assert.throws(() => model.importProject(project, { folders: [], logics: [{ ...imported.logics[0], name: 'Venta_N' }] }), /Ya existe/);
  assert.deepEqual(project, before);
});

test('copia nombres largos sin exceder el límite ni repetir nombres', () => {
  const original = { ...example(), name: 'A'.repeat(29), id: 'a', folderId: null, order: 0 };
  const project = { folders: [], logics: [original] };
  const first = model.copyLogic(project, original);
  const second = model.copyLogic(project, original);
  assert.equal(first.name.length, 29);
  assert.equal(second.name.length, 29);
  assert.notEqual(first.name.toLowerCase(), second.name.toLowerCase());
  model.validateProject(project.logics, project.folders);
});

test('conserva grupos vacíos y el orden al exportar, importar y mover', () => {
  const project = {
    folders: [{ id: 'f', name: 'Carpeta', order: 1 }, { id: 'v', name: 'Vacía', order: 2 }],
    logics: [
      { ...example(), id: 'a', folderId: null, order: 0 },
      { ...example(), name: 'Otra', id: 'b', folderId: 'f', order: 0 },
    ],
  };
  const restored = model.parseDocument(JSON.stringify(model.makeDocument(project.logics, 'document', project.folders)));
  assert.deepEqual(restored, project);
  model.moveItem(restored, restored.logics[0], 'f', 0);
  assert.deepEqual(model.siblings(restored, null).map((item) => item.name), ['Carpeta', 'Vacía']);
  assert.deepEqual(model.siblings(restored, 'f').map((item) => item.name), ['Resumen', 'Otra']);
  model.moveItem(restored, restored.logics[1], null, 1);
  assert.deepEqual(model.siblings(restored, null).map((item) => item.name), ['Carpeta', 'Otra', 'Vacía']);
  model.validateProject(restored.logics, restored.folders);
});

test('importa al final y rechaza conflictos sin modificar el proyecto', () => {
  const existing = { folders: [{ id: 'item-1', name: 'Existente', order: 0 }], logics: [] };
  const imported = { folders: [{ id: 'item-1', name: 'Nueva', order: 0 }],
    logics: [{ ...example(), id: 'item-2', folderId: 'item-1', order: 0 }] };
  model.importProject(existing, imported);
  assert.deepEqual(model.siblings(existing, null).map((item) => item.name), ['Existente', 'Nueva']);
  assert.equal(existing.logics[0].folderId, existing.folders[1].id);
  assert.notEqual(existing.folders[0].id, existing.folders[1].id);
  const snapshot = structuredClone(existing);
  assert.throws(() => model.importProject(existing, imported), /Ya existe/);
  assert.deepEqual(existing, snapshot);
  assert.throws(() => model.validateProject([{ ...example(), id: 'x', folderId: 'inexistente', order: 0 }], []), /inexistente/);
  assert.throws(() => model.validateProject([], [{ id: 'f', name: 'F', order: 2 }]), /orden/);
});

test('importa versiones anteriores solo con una lógica al final', () => {
  const legacy = { format: 'mci-auditor-logic', version: 1, kind: 'document', logics: [example()] };
  const project = { folders: [{ id: 'f', name: 'Grupo', order: 0 }], logics: [] };
  model.importProject(project, model.parseDocument(JSON.stringify(legacy)));
  assert.equal(project.logics[0].folderId, null);
  assert.equal(project.logics[0].order, 1);
  legacy.logics.push({ ...example(), name: 'Otra' });
  assert.throws(() => model.parseDocument(JSON.stringify(legacy)), /una lógica/);
});

test('importa documentos con grupos vacíos y rechaza órdenes o referencias inválidos', () => {
  const project = { folders: [{ id: 'f', name: 'Vacío', order: 0 }], logics: [] };
  const document = model.makeDocument(project.logics, 'document', project.folders);
  assert.deepEqual(model.parseDocument(JSON.stringify(document)), project);
  document.folders[0].order = 1;
  assert.throws(() => model.parseDocument(JSON.stringify(document)), /orden/);
});

test('copia una lógica de forma independiente, con nombre único y junto a la original', () => {
  const project = {
    folders: [{ id: 'f', name: 'Carpeta', order: 0 }],
    logics: [
      { ...example(), id: 'a', folderId: 'f', order: 0 },
      { ...example(), name: 'resumen_COPIA', id: 'b', folderId: 'f', order: 1 },
    ],
  };
  const original = project.logics[0];
  const copy = model.copyLogic(project, original);
  assert.equal(copy.name, 'Resumen_copia_2');
  assert.notEqual(copy.id, original.id);
  assert.deepEqual(model.siblings(project, 'f').map((item) => item.name), ['Resumen', 'Resumen_copia_2', 'resumen_COPIA']);
  copy.groups[0].column = 'Otro';
  copy.measures[0].operation = 'sum';
  copy.conditions[0].value = 'distinto';
  assert.equal(original.groups[0].column, 'Artículo "principal"');
  assert.equal(original.measures[0].operation, 'count');
  assert.equal(original.conditions[0].value, '001');
  copy.measures[0].operation = 'count';
  model.validateProject(project.logics, project.folders);
  assert.throws(() => model.copyLogic(project, example()), /no está disponible/);
});

test('copia una lógica sin grupo conservando el orden mixto de la raíz', () => {
  const original = { ...example(), id: 'a', folderId: null, order: 0 };
  const project = { folders: [{ id: 'f', name: 'Grupo', order: 1 }], logics: [original] };
  const copy = model.copyLogic(project, original);
  assert.equal(copy.folderId, null);
  assert.deepEqual(model.siblings(project, null).map((item) => item.name), ['Resumen', 'Resumen_copia', 'Grupo']);
  model.validateProject(project.logics, project.folders);
});

test('conserva análisis en documentos y copias sin guardar datos del reporte', () => {
  const logic = { ...example(), id: 'a', folderId: null, order: 0,
    analyses: [{ name: 'Ventas', type: 'bar', sheet: 'Inventario', group: null,
      measure: { operation: 'sum', column: 'Cantidad total' }, rows: [[123]] }] };
  const project = { folders: [], logics: [logic] };
  for (const kind of ['logic', 'document']) {
    const document = model.makeDocument(project.logics, kind, project.folders);
    assert.equal(document.version, 3);
    assert.equal(document.logics[0].analyses[0].rows, undefined);
    const restored = model.parseDocument(JSON.stringify(document));
    assert.deepEqual(restored.logics[0].analyses[0].measure, { operation: 'sum', column: 'Cantidad total' });
  }
  const copy = model.copyLogic(project, logic);
  copy.analyses[0].measure.column = 'Otra';
  assert.equal(logic.analyses[0].measure.column, 'Cantidad total');
  const invalid = structuredClone(logic);
  invalid.analyses[0].type = 'unknown';
  assert.throws(() => model.makeDocument([invalid], 'logic'), /análisis inválida/);
  const old = model.makeDocument([example()], 'logic');
  old.version = 2;
  assert.equal(model.parseDocument(JSON.stringify(old)).logics[0].name, 'Resumen');
});
