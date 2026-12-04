const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const Db = require('../src/worker/db');
const { fetchApiSheet, testApi } = require('../src/worker/api-source');

test('guarda el dataset en proyecto y lo recupera tras reabrir', () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mci-db-')), 'TEMP');
  let db = Db.openProject(dir);
  assert.deepEqual(Db.loadDataset(db), []);
  assert.equal(Db.getSource(db), null);
  const sheets = [
    { name: 'A', headers: ['x', 'y'], rows: [[1, 'a'], [null, 'b']] },
    { name: 'B', headers: ['z'], rows: [] },
  ];
  Db.saveDataset(db, { type: 'api', config: { url: 'http://x' } }, sheets);
  Db.saveDataset(db, { type: 'excel', config: { fileName: 'f.xlsx' } }, sheets);
  db.close();
  db = Db.openProject(dir);
  assert.deepEqual(Db.loadDataset(db), sheets);
  assert.equal(Db.getSource(db).type, 'excel');
  db.close();
});

test('persiste tipos sin modificar filas y los descarta al sustituir el origen', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mci-types-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let db = Db.openProject(dir);
  const sheets = [{ name: 'A', headers: ['x'], rows: [['0.1'], ['0.2']] }];
  const source = { type: 'excel', config: { fileName: 'f.xlsx' } };
  Db.saveDataset(db, source, sheets);
  Db.saveColumnTypes(db, 0, ['number']);
  db.close();
  db = Db.openProject(dir);
  assert.deepEqual(Db.loadDataset(db), [{ ...sheets[0], columnTypes: ['number'] }]);
  Db.saveColumnTypes(db, 0, [null]);
  assert.deepEqual(Db.loadDataset(db), sheets);
  Db.saveColumnTypes(db, 0, ['number']);
  Db.saveDataset(db, source, sheets);
  assert.deepEqual(Db.loadDataset(db), sheets);
  assert.throws(() => Db.saveAllColumnTypes(db, [['number'], ['text']]), /no está disponible/);
  assert.deepEqual(Db.loadDataset(db), sheets);
  assert.throws(() => Db.saveColumnTypes(db, 3, ['number']), /no está disponible/);
  db.close();
});

test('agrega hasta cinco fuentes y sustituye una sin alterar las demás', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mci-multi-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let db = Db.openProject(dir);
  const make = (name, type = 'excel') => ({
    sheet: { name, headers: ['valor'], rows: [[name]] },
    source: { type, config: type === 'api' ? { url: 'http://example.test' } : { fileName: 'datos.xlsx', sheetName: name } },
  });
  Db.saveSources(db, [make('Hoja'), make('Hoja'), make('API', 'api')]);
  assert.deepEqual(Db.getSources(db).map((source) => source.name), ['Hoja', 'Hoja (2)', 'API']);
  Db.saveColumnTypes(db, 1, ['text']);
  const first = Db.getSources(db)[0];
  const api = Db.getSources(db)[2];
  Db.saveSources(db, [make('Nueva')], first.id);
  Db.saveSources(db, [make('API nueva', 'api')], api.id);
  assert.deepEqual(Db.loadDataset(db).map((sheet) => sheet.name), ['Hoja', 'Hoja (2)', 'API']);
  assert.deepEqual(Db.loadDataset(db)[1].columnTypes, ['text']);
  assert.deepEqual(Db.loadDataset(db)[0].rows, [['Nueva']]);
  assert.deepEqual(Db.loadDataset(db)[2].rows, [['API nueva']]);
  Db.saveSources(db, [make('Cuatro'), make('Cinco')]);
  assert.throws(() => Db.saveSources(db, [make('Seis')]), /5 fuentes/);
  assert.throws(() => Db.saveSources(db, [make('X'), make('Y')], first.id), /sustituir/);
  assert.throws(() => Db.saveSources(db, [make('X', 'api')], first.id), /sustituir/);
  db.close();
  db = Db.openProject(dir);
  assert.equal(Db.getSources(db).length, 5);
  assert.deepEqual(Db.loadDataset(db)[1].columnTypes, ['text']);
  db.close();
});

test('migra fuentes antiguas sin perder hojas, tipos ni datos', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mci-migrate-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const Database = require('better-sqlite3');
  let db = new Database(path.join(dir, 'proyecto'));
  db.exec(`CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
    INSERT INTO meta VALUES ('schema_version', '1');
    CREATE TABLE source (id INTEGER PRIMARY KEY, type TEXT, config TEXT, loaded_at TEXT);
    INSERT INTO source VALUES (1, 'excel', '{"fileName":"anterior.xlsx"}', '2025-01-01T00:00:00.000Z');
    CREATE TABLE sheets (id INTEGER PRIMARY KEY, position INTEGER, name TEXT, headers TEXT, column_types TEXT, row_count INTEGER);
    INSERT INTO sheets VALUES (1, 0, 'Ventas', '["Importe"]', '["number"]', 1);
    CREATE TABLE rows (sheet_id INTEGER, idx INTEGER, data TEXT, PRIMARY KEY (sheet_id, idx)) WITHOUT ROWID;
    INSERT INTO rows VALUES (1, 0, '["12"]');`);
  db.close();
  db = Db.openProject(dir);
  assert.equal(Db.getSources(db)[0].config.fileName, 'anterior.xlsx');
  assert.deepEqual(Db.loadDataset(db), [{ name: 'Ventas', headers: ['Importe'], rows: [['12']], columnTypes: ['number'] }]);
  db.close();
  db = Db.openProject(dir);
  assert.equal(Db.getSources(db).length, 1);
  db.close();
});

function serve(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler).listen(0, '127.0.0.1', () =>
      resolve({ server, url: `http://127.0.0.1:${server.address().port}/` }));
  });
}

test('la API recibe método, Authorization y body y se convierte en una hoja', async () => {
  const seen = [];
  const { server, url } = await serve((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({ method: req.method, auth: req.headers.authorization, body });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify([{ a: 1, b: { n: 1 } }, { a: 2, c: 'x' }]));
    });
  });
  try {
    const config = { url, method: 'POST', auth: 'Bearer t', bodyEnabled: true, body: '{"q":1}' };
    const sheet = await fetchApiSheet(config);
    assert.deepEqual(sheet.headers, ['a', 'b', 'c']);
    assert.deepEqual(sheet.rows, [[1, '{"n":1}', null], [2, null, 'x']]);
    assert.deepEqual(seen[0], { method: 'POST', auth: 'Bearer t', body: '{"q":1}' });
    const result = await testApi({ ...config, bodyEnabled: false });
    assert.equal(result.records, 2);
    assert.equal(seen[1].body, '');
  } finally {
    server.close();
  }
});

test('la API toma los datos de la propiedad indicada y detecta candidatas', async () => {
  const payload = { respuesta: 200, data: [{ prop: 'val1' }, { prop: 'val2' }], meta: { items: [{ k: 1 }] } };
  const { server, url } = await serve((_req, res) => res.end(JSON.stringify(payload)));
  try {
    const sheet = await fetchApiSheet({ url, method: 'GET', dataPath: 'data' });
    assert.deepEqual(sheet.headers, ['prop']);
    assert.deepEqual(sheet.rows, [['val1'], ['val2']]);
    assert.deepEqual((await fetchApiSheet({ url, method: 'GET', dataPath: 'meta.items' })).rows, [[1]]);
    const result = await testApi({ url, method: 'GET' });
    assert.match(result.error, /data, meta\.items/);
    assert.deepEqual(result.candidates, [{ path: 'data', count: 2 }, { path: 'meta.items', count: 1 }]);
    await assert.rejects(fetchApiSheet({ url, method: 'GET', dataPath: 'respuesta' }), /"respuesta"/);
  } finally {
    server.close();
  }
});

test('la API rechaza configuraciones y respuestas inválidas', async () => {
  const { server, url } = await serve((_req, res) => res.end('{"no":"arreglo"}'));
  try {
    await assert.rejects(fetchApiSheet({ url: 'ftp://x', method: 'GET' }), /http/);
    await assert.rejects(fetchApiSheet({ url, method: 'GET', bodyEnabled: true, body: '{}' }), /GET/);
    await assert.rejects(fetchApiSheet({ url, method: 'GET' }), /arreglo JSON/);
    assert.match((await testApi({ url, method: 'GET' })).error, /arreglo JSON/);
  } finally {
    server.close();
  }
});
