const test = require('node:test');
const assert = require('node:assert/strict');
const { createDataView } = require('../src/worker/data-view');
const { RefreshScheduler } = require('../src/worker/refresh-scheduler');

test('filtra por Y y ordena sin modificar filas originales ni cambiar reglas tipadas', () => {
  const sheet = { headers: ['Texto', 'Importe'], columnTypes: [null, 'number'], rows: [
    ['Alpha uno', { type: 'number', value: '10.05' }],
    ['alpha DOS', { type: 'number', value: '2' }],
    ['Otro', { type: 'number', value: '8' }],
    ['Alpha tres', { type: 'number', value: '8' }],
  ] };
  const filters = [{ column: 'Texto', operator: '~', value: 'ALPHA' },
    { column: 'Importe', operator: '>=', value: '8' }];
  const rows = createDataView(sheet, filters, { column: 1, direction: 'asc' });
  assert.deepEqual(rows.map((row) => row[0]), ['Alpha tres', 'Alpha uno']);
  assert.equal(sheet.rows[0][0], 'Alpha uno');
  assert.equal(createDataView(sheet, [{ column: 'Texto', operator: '=', value: 'inexistente' }], null).length, 0);
  assert.throws(() => createDataView(sheet, [{ column: 'Importe', operator: '>', value: 'mal' }], null), /incompatible/);
  assert.throws(() => createDataView(sheet, [{ column: 'Ausente', operator: '=', value: '' }], null), /Falta la columna/);
  assert.throws(() => createDataView(sheet, filters, { column: 5, direction: 'asc' }), /orden/);
});

test('programa, evita solapamientos, informa errores y cancela resultados tardíos', async () => {
  let now = 0;
  let timerStopped = 0;
  let finish;
  const events = [];
  let calls = 0;
  const scheduler = new RefreshScheduler((_id, active, signal) => {
    calls++;
    return new Promise((resolve, reject) => { finish = { resolve, reject, active, signal }; });
  }, (event) => events.push(event), {
    now: () => now, startTimer: () => 1, stopTimer: () => { timerStopped++; },
  });
  assert.throws(() => scheduler.start(1, 0), /intervalo/);
  scheduler.start(1, 2);
  now = 1000;
  scheduler.tick();
  assert.equal(events.at(-1).remainingSeconds, 1);
  now = 2000;
  scheduler.tick();
  await Promise.resolve();
  scheduler.tick();
  assert.equal(calls, 1);
  finish.reject(new Error('falló'));
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(events.some((event) => event.kind === 'error' && event.message === 'falló'));
  now = 4000;
  scheduler.tick();
  await Promise.resolve();
  assert.equal(calls, 2);
  scheduler.stop(1);
  assert.equal(finish.active(), false);
  assert.equal(finish.signal.aborted, true);
  finish.resolve({ sheets: [] });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(events.some((event) => event.kind === 'updated'), false);
  assert.equal(timerStopped, 1);
});
