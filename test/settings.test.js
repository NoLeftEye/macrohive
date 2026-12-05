const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_SETTINGS, colorRole, loadSettings, validColor, writeSettings } = require('../src/settings');

function directory(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-settings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('crea la paleta predeterminada y restaura los roles guardados', (t) => {
  const file = path.join(directory(t), 'Macrohive.config.json');
  assert.deepEqual(loadSettings(file), { settings: DEFAULT_SETTINGS, recovered: false });
  const settings = { appearance: { colors: { ...DEFAULT_SETTINGS.appearance.colors,
    accent: colorRole('#f0a123'), background: colorRole('#ffffff') } }, future: { enabled: true } };
  writeSettings(file, settings);
  assert.deepEqual(loadSettings(file), { settings, recovered: false });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), settings);
});

test('migra el acento anterior sin perder preferencias y recalcula textos', (t) => {
  const file = path.join(directory(t), 'Macrohive.config.json');
  writeSettings(file, { appearance: { accentColor: '#F0A123', extra: true }, future: { enabled: true } });
  const result = loadSettings(file);
  assert.equal(result.recovered, false);
  assert.deepEqual(result.settings.appearance.colors.accent, { color: '#f0a123', textColor: '#000000' });
  assert.equal(result.settings.appearance.colors.background.color, '#2e294e');
  assert.equal(result.settings.appearance.extra, true);
  assert.deepEqual(result.settings.future, { enabled: true });
  assert.equal('accentColor' in result.settings.appearance, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), result.settings);
  result.settings.appearance.colors.secondary.textColor = '#000000';
  writeSettings(file, result.settings);
  assert.equal(loadSettings(file).settings.appearance.colors.secondary.textColor, '#ffffff');
  assert.equal(colorRole('#757575').textColor, '#ffffff');
  assert.equal(colorRole('#767676').textColor, '#000000');
});

test('restablece JSON corrupto o configuración inválida', (t) => {
  const file = path.join(directory(t), 'Macrohive.config.json');
  for (const invalid of ['{', 'null', '{"appearance":{"accentColor":"red"}}', '{"appearance":[]}',
    '{"appearance":{"colors":{"background":{"color":"red"}}}}']) {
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
  assert.equal(validColor('#abc123'), true);
  assert.equal(validColor('#abc'), false);
  assert.equal(validColor('red'), false);
});
