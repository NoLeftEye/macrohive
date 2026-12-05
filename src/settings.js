const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const DEFAULT_SETTINGS = Object.freeze({ appearance: Object.freeze({ accentColor: '#820263' }) });

function validAccent(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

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
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) ||
      !settings.appearance || typeof settings.appearance !== 'object' ||
      Array.isArray(settings.appearance) || !validAccent(settings.appearance.accentColor)) {
    writeSettings(file, DEFAULT_SETTINGS);
    return { settings: JSON.parse(fs.readFileSync(file, 'utf8')), recovered: true };
  }
  return { settings, recovered: false };
}

module.exports = { DEFAULT_SETTINGS, validAccent, writeSettings, loadSettings };
