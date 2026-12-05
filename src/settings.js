const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function validColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function textColor(color) {
  const rgb = color.match(/[0-9a-f]{2}/gi).map((part) => parseInt(part, 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 0.179 ? '#000000' : '#ffffff';
}

function colorRole(color) {
  const normalized = color.toLowerCase();
  return { color: normalized, textColor: textColor(normalized) };
}

const DEFAULT_SETTINGS = Object.freeze({ appearance: Object.freeze({ colors: Object.freeze({
  background: Object.freeze(colorRole('#2e294e')),
  accent: Object.freeze(colorRole('#d90368')),
  secondary: Object.freeze(colorRole('#820263')),
  success: Object.freeze(colorRole('#7bf1a8')),
}) }) });

function writeSettings(file, settings) {
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(settings, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temporary, file);
  } catch (error) {
    try {
      fs.unlinkSync(temporary);
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') error.message += ` No se pudo eliminar el archivo temporal: ${cleanupError.message}`;
    }
    throw error;
  }
}

function loadSettings(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    writeSettings(file, DEFAULT_SETTINGS);
    text = fs.readFileSync(file, 'utf8');
  }
  let settings;
  try {
    settings = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  const appearance = settings?.appearance;
  const legacy = appearance && appearance.colors === undefined && validColor(appearance.accentColor);
  const colors = legacy ? { ...DEFAULT_SETTINGS.appearance.colors, accent: colorRole(appearance.accentColor) } : appearance?.colors;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) ||
      !appearance || typeof appearance !== 'object' || Array.isArray(appearance) ||
      !colors || typeof colors !== 'object' || Array.isArray(colors) ||
      !Object.keys(DEFAULT_SETTINGS.appearance.colors).every((role) =>
        colors[role] && typeof colors[role] === 'object' && !Array.isArray(colors[role]) && validColor(colors[role].color))) {
    writeSettings(file, DEFAULT_SETTINGS);
    return { settings: JSON.parse(fs.readFileSync(file, 'utf8')), recovered: true };
  }
  const normalized = { ...colors };
  for (const role of Object.keys(DEFAULT_SETTINGS.appearance.colors)) {
    normalized[role] = { ...colors[role], ...colorRole(colors[role].color) };
  }
  const { accentColor: _legacyAccent, ...otherAppearance } = appearance;
  const updated = { ...settings, appearance: { ...otherAppearance, colors: normalized } };
  if (JSON.stringify(updated) !== JSON.stringify(settings)) {
    writeSettings(file, updated);
    settings = updated;
  }
  return { settings, recovered: false };
}

module.exports = { DEFAULT_SETTINGS, validColor, colorRole, writeSettings, loadSettings };
