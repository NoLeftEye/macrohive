const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, suggestions } = require('../src/renderer/action-bar');

test('interpreta acciones y referencias con espacios, puntos y caracteres escapados', () => {
  assert.deepEqual(parse('\\filtrar hoja1.año = 2026'),
    { command: 'filtrar', source: 'hoja1', column: 'año', operator: '=', value: '2026' });
  assert.deepEqual(parse('\\filtrar "Hoja.1"."Año fiscal" >= "  2026  "'),
    { command: 'filtrar', source: 'Hoja.1', column: 'Año fiscal', operator: '>=', value: '  2026  ' });
  assert.deepEqual(parse('\\filtrar "Hoja \\"A\\"".Nombre ~ azul = grande'),
    { command: 'filtrar', source: 'Hoja "A"', column: 'Nombre', operator: '~', value: 'azul = grande' });
  assert.equal(parse('\\filtrar hoja.columna = ""').value, '');
  assert.deepEqual(parse('\\logica Reporte Inventarios'), { command: 'logica', name: 'Reporte Inventarios' });
  assert.deepEqual(parse('\\reporte "Reporte \\"A\\""'), { command: 'reporte', name: 'Reporte "A"' });
  assert.deepEqual(parse('\\dv Hoja 1'), { command: 'dv', name: 'Hoja 1' });
  assert.deepEqual(parse('\\fd'), { command: 'fd' });
});

test('rechaza acciones mal formadas sin interpretar operadores o referencias incompletos', () => {
  for (const input of ['buscar', '\\otra', '\\fd extra', '\\logica', '\\dv',
    '\\filtrar hoja columna = 1', '\\filtrar hoja.col.otro = 1',
    '\\filtrar hoja.col == 1', '\\filtrar hoja.col ! 1', '\\filtrar hoja.col =',
    '\\filtrar "hoja.col = 1', '\\filtrar hoja.col = "sin cerrar']) {
    assert.throws(() => parse(input), Error, input);
  }
});

test('sugiere comandos, fuentes, columnas y lógicas con referencias válidas', () => {
  const sheets = [{ name: 'Hoja.1', headers: ['Año fiscal', 'Código'] }, { name: 'Otra', headers: ['Valor'] }];
  const logics = [{ name: 'Reporte Inventarios' }];
  assert.equal(suggestions('\\fi', sheets, logics)[0].value, '\\filtrar ');
  assert.equal(suggestions('\\filtrar hoj', sheets, logics)[0].value, '\\filtrar "Hoja.1".');
  assert.equal(suggestions('\\filtrar "Hoja.1".año', sheets, logics)[0].value, '\\filtrar "Hoja.1"."Año fiscal" ');
  assert.equal(suggestions('\\dv otr', sheets, logics)[0].value, '\\dv Otra');
  assert.equal(suggestions('\\reporte rep', sheets, logics)[0].value, '\\reporte Reporte Inventarios');
  assert.equal(suggestions('\\logica rep', sheets, logics)[0].value, '\\logica Reporte Inventarios');
  const spaced = suggestions('\\dv " ho', [{ name: ' Hoja ', headers: [] }], [])[0].value;
  assert.equal(parse(spaced).name, ' Hoja ');
});
