const Big = require('big.js');

const TYPES = ['text', 'number', 'date', 'boolean'];
const MAX_DIGITS = 38;
const MAX_SCALE = 18;

function isEmpty(value) {
  return value == null || value === '';
}

function decimal(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  let text = String(value).trim();
  if (typeof value === 'number') {
    text = new Big(text).toFixed();
  } else {
    if (!/^\$?[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)$/.test(text)) return null;
    text = text.replace(/[$,]/g, '').replace(/^\+/, '');
  }
  const parts = text.replace(/^[+-]/, '').split('.');
  const digits = (parts[0] + (parts[1] || '')).replace(/^0+/, '') || '0';
  if (digits.length > MAX_DIGITS || (parts[1] || '').length > MAX_SCALE) return null;
  return { type: 'number', value: new Big(text).toFixed() };
}

function date(value) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 1 || value === 60) return null;
    const time = Date.UTC(1899, 11, 31) + (value - (value > 60 ? 1 : 0)) * 86400000;
    const result = new Date(time);
    if (!Number.isFinite(time) || Number.isNaN(result.getTime()) || result.getUTCFullYear() > 9999) return null;
    return { type: 'date', value: result.toISOString().slice(0, 10) };
  }
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,2})([-/])(\d{1,2})\2(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const day = Number(match[1]), month = Number(match[3]), year = Number(match[4]);
  if (year < 1) return null;
  const result = new Date(0);
  result.setUTCHours(0, 0, 0, 0);
  result.setUTCFullYear(year, month - 1, day);
  if (result.getUTCFullYear() !== year || result.getUTCMonth() !== month - 1 || result.getUTCDate() !== day) return null;
  return { type: 'date', value: `${match[4]}-${match[3].padStart(2, '0')}-${match[1].padStart(2, '0')}` };
}

function boolean(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim().toLowerCase();
  if (['1', 'si', 'y', 's'].includes(text)) return true;
  if (['0', 'no', 'n'].includes(text)) return false;
  return null;
}

function convert(value, type) {
  if (isEmpty(value)) return value;
  if (type === 'text') {
    return ['string', 'number', 'boolean'].includes(typeof value) ? String(value) : null;
  }
  if (type === 'number') return decimal(value);
  if (type === 'date') return date(value);
  if (type === 'boolean') return boolean(value);
  throw new Error('El tipo de dato solicitado no es válido.');
}

function profileColumn(sheet, index) {
  const header = sheet.headers[index];
  const found = new Set();
  const errors = Object.fromEntries(TYPES.map((type) => [type, []]));
  let nonempty = 0;
  sheet.rows.forEach((row, rowIndex) => {
    const value = row[index];
    if (isEmpty(value)) return;
    nonempty++;
    found.add(typeof value);
    for (const type of TYPES) {
      if (errors[type].length < 3 && convert(value, type) === null) {
        const text = String(value);
        errors[type].push({ row: rowIndex + 1, value: text.length > 100 ? `${text.slice(0, 100)}…` : text });
      }
    }
  });
  const types = [...found];
  return {
    header, current: nonempty === 0 ? 'empty' : types.length === 1 ? types[0] : 'mixed',
    compatible: nonempty ? TYPES.filter((type) => !errors[type].length) : [],
    errors, nonempty,
  };
}

function profile(sheet) {
  return sheet.headers.map((_, index) => profileColumn(sheet, index));
}

function apply(sheet, columnTypes) {
  if (!Array.isArray(columnTypes) || columnTypes.length !== sheet.headers.length ||
      columnTypes.some((type) => type !== null && !TYPES.includes(type))) {
    throw new Error('La configuración de tipos de la hoja no es válida.');
  }
  const rows = sheet.rows.map((row, rowIndex) => row.map((value, index) => {
    const type = columnTypes[index];
    if (!type) return value;
    const converted = convert(value, type);
    if (!isEmpty(value) && converted === null) {
      throw new Error(`Tipado incompatible en ${JSON.stringify(sheet.headers[index])}, fila ${rowIndex + 1}.`);
    }
    return converted;
  }));
  return { ...sheet, columnTypes, rows };
}

module.exports = { TYPES, convert, profile, profileColumn, apply, decimal, date, boolean, isEmpty };
