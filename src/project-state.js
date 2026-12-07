const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const LogicModel = require('./renderer/logic-model');

const LOGICS_FILE = 'logicas.json';
const FILTERS_FILE = 'filtros.json';
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const OPERATORS = new Set(LogicModel.OPERATORS);

function validateLogics(document, legacy = false) {
  if (!document || document.format !== 'macrohive-project-logics' || document.version !== 1) {
    throw new Error('El archivo de lógicas del proyecto no es compatible.');
  }
  LogicModel.validateProject(document.logics, document.folders, legacy);
  if (!legacy) return { logics: document.logics, folders: document.folders };
  const { logics, changes } = LogicModel.migrateNames(document.logics);
  return { logics, folders: document.folders, ...(changes.length ? { nameChanges: changes } : {}) };
}

function validateFilters(document) {
  if (!document || document.format !== 'macrohive-project-filters' || document.version !== 1 ||
      !Array.isArray(document.sources)) {
    throw new Error('El archivo de filtros del proyecto no es compatible.');
  }
  const ids = new Set();
  for (const source of document.sources) {
    if (!source || !Number.isSafeInteger(source.id) || source.id < 1 || ids.has(source.id) ||
        !Array.isArray(source.filters) || !source.filters.every((filter) =>
          filter && typeof filter.column === 'string' && filter.column.length > 0 &&
          OPERATORS.has(filter.operator) && typeof filter.value === 'string')) {
      throw new Error('Los filtros del proyecto no son válidos.');
    }
    ids.add(source.id);
  }
  return document.sources;
}

async function readOptional(file, validate, fallback) {
  let text;
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > MAX_DOCUMENT_BYTES) throw new Error('El archivo no es válido o es demasiado grande.');
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
  try {
    return validate(JSON.parse(text));
  } catch (error) {
    throw new Error(`No se pudo leer ${path.basename(file)}: ${error.message}`);
  }
}

async function loadProjectState(dir) {
  const [logic, filters] = await Promise.all([
    readOptional(path.join(dir, LOGICS_FILE), (document) => validateLogics(document, true), { logics: [], folders: [] }),
    readOptional(path.join(dir, FILTERS_FILE), validateFilters, []),
  ]);
  return { ...logic, filters };
}

async function writeDocument(dir, fileName, document, validate) {
  validate(document);
  const text = `${JSON.stringify(document, null, 2)}\n`;
  if (Buffer.byteLength(text) > MAX_DOCUMENT_BYTES) throw new Error('La configuración del proyecto supera 10 MB.');
  const file = path.join(dir, fileName);
  const temporary = path.join(dir, `.${fileName}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, text, { encoding: 'utf8', flag: 'wx' });
    await fs.rename(temporary, file);
  } catch (error) {
    try {
      await fs.unlink(temporary);
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') error.message += ` No se pudo eliminar el temporal: ${cleanupError.message}`;
    }
    throw error;
  }
}

async function saveLogics(dir, logics, folders) {
  return writeDocument(dir, LOGICS_FILE,
    { format: 'macrohive-project-logics', version: 1, logics, folders }, validateLogics);
}

async function saveFilters(dir, sources) {
  return writeDocument(dir, FILTERS_FILE,
    { format: 'macrohive-project-filters', version: 1, sources }, validateFilters);
}

module.exports = { LOGICS_FILE, FILTERS_FILE, loadProjectState, saveLogics, saveFilters };
