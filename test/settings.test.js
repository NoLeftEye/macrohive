const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_SETTINGS, loadSettings, validAccent, writeSettings } = require('../src/settings');

function directory(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-settings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('crea valores predeterminados y restaura el color guardado', (t) => {
  const file = path.join(directory(t), 'Macrohive.config.json');
  assert.deepEqual(loadSettings(file), { settings: DEFAULT_SETTINGS, recovered: false });
  const settings = { appearance: { accentColor: '#f0a123' }, future: { enabled: true } };
  writeSettings(file, settings);
  assert.deepEqual(loadSettings(file), { settings, recovered: false });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), settings);
});

test('restablece JSON corrupto o configuración inválida', (t) => {
  const file = path.join(directory(t), 'Macrohive.config.json');
  for (const invalid of ['{', 'null', '{"appearance":{"accentColor":"red"}}', '{"appearance":[]}']) {
    fs.writeFileSync(file, invalid);
    assert.deepEqual(loadSettings(file), { settings: DEFAULT_SETTINGS, recovered: true });
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), DEFAULT_SETTINGS);
  }
});

test('propaga errores de acceso sin considerar el archivo corrupto', (t) => {
  const dir = directory(t);
  assert.throws(() => loadSettings(dir));
  assert.throws(() => writeSettings(path.join(dir, 'missing', 'config.json'), DEFAULT_SETTINGS));
  assert.equal(fs.existsSync(path.join(dir, 'missing', 'config.json')), false);
  assert.equal(validAccent('#abc123'), true);
  assert.equal(validAccent('#abc'), false);
  assert.equal(validAccent('red'), false);
});
