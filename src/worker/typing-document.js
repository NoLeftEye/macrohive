const Typing = require('./typing');
const Calculated = require('./calculated');

const FORMAT = 'macrohive-column-types';
const VERSION = 1;

function makeDocument(sheets) {
  if (!Array.isArray(sheets) || !sheets.length) throw new Error('Carga datos antes de exportar el tipado.');
  return {
    format: FORMAT,
    version: VERSION,
    sheets: sheets.map((sheet) => ({
      name: sheet.name,
      columns: sheet.headers.map((name, index) => ({ name, type: sheet.columnTypes?.[index] ?? null })),
    })),
  };
}

function prepareImport(text, sheets) {
  if (!Array.isArray(sheets) || !sheets.length) throw new Error('Carga datos antes de importar el tipado.');
  let document;
  try {
    document = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('El archivo de tipado no contiene JSON válido.');
    throw error;
  }
  if (!document || document.format !== FORMAT || document.version !== VERSION ||
      !Array.isArray(document.sheets) || document.sheets.length !== sheets.length) {
    throw new Error('El formato de tipado o las hojas no coinciden con los datos cargados.');
  }
  const imported = new Map();
  for (const sheet of document.sheets) {
    if (!sheet || typeof sheet.name !== 'string' || !Array.isArray(sheet.columns) || imported.has(sheet.name)) {
      throw new Error('El archivo contiene hojas de tipado inválidas o duplicadas.');
    }
    imported.set(sheet.name, sheet.columns);
  }
  const types = sheets.map((sheet) => {
    const columns = imported.get(sheet.name);
    if (!columns || columns.length !== sheet.headers.length) {
      throw new Error(`Las columnas de la hoja ${JSON.stringify(sheet.name)} no coinciden con los datos cargados.`);
    }
    const byName = new Map();
    for (const column of columns) {
      if (!column || typeof column.name !== 'string' || byName.has(column.name) ||
          !Object.hasOwn(column, 'type') || (column.type !== null && !Typing.TYPES.includes(column.type))) {
        throw new Error(`El tipado de la hoja ${JSON.stringify(sheet.name)} contiene columnas o tipos inválidos.`);
      }
      byName.set(column.name, column.type);
    }
    return sheet.headers.map((name) => {
      if (!byName.has(name)) throw new Error(`La columna ${JSON.stringify(name)} de la hoja ${JSON.stringify(sheet.name)} no coincide con los datos cargados.`);
      return byName.get(name);
    });
  });
  const converted = sheets.map((sheet, sheetIndex) => {
    for (const column of Calculated.lockedColumns(sheet)) {
      if (types[sheetIndex][column] !== (sheet.columnTypes?.[column] ?? null)) {
        throw new Error(`El tipo de la columna ${JSON.stringify(sheet.headers[column])} de la hoja ${JSON.stringify(sheet.name)} no se puede cambiar: es una columna calculada o se usa en una.`);
      }
    }
    types[sheetIndex].forEach((type, column) => {
      if (type !== null && !Typing.profileColumn(sheet, column).compatible.includes(type)) {
        throw new Error(`Tipado incompatible en ${JSON.stringify(sheet.name)}, columna ${JSON.stringify(sheet.headers[column])}.`);
      }
    });
    return Typing.apply(sheet, types[sheetIndex]);
  });
  return { types, converted };
}

module.exports = { makeDocument, prepareImport };
