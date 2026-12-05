const Formula = require('./formula');
const Typing = require('./typing');

const MIN_API_REFRESH_SECONDS = 15;
const CHUNK = 5000;
const MAX_NAME = 255;

const nulls = (sheet) => sheet.headers.map(() => null);
const isCalculated = (sheet, index) => !!(sheet.calculated && sheet.calculated[index]);
const hasCalculated = (sheet) => !!sheet && !!sheet.calculated && sheet.calculated.some(Boolean);

function findColumn(headers, name, limit = headers.length) {
  const exact = headers.slice(0, limit).indexOf(name);
  if (exact >= 0) return exact;
  const lower = name.toLowerCase();
  const matches = [];
  for (let i = 0; i < limit; i++) if (headers[i].toLowerCase() === lower) matches.push(i);
  return matches.length === 1 ? matches[0] : -1;
}

// Numérica: tipo Número explícito o columna Original con valores no vacíos exclusivamente numéricos.
function isNumericColumn(sheet, index) {
  const typed = sheet.columnTypes && sheet.columnTypes[index] === 'number';
  let nonempty = 0;
  for (const row of sheet.rows) {
    const value = row[index];
    if (value == null || value === '') continue;
    nonempty++;
    const numeric = typeof value === 'number' ? Number.isFinite(value) : !!value && value.type === 'number';
    if (!numeric) return false;
  }
  return typed || nonempty > 0;
}

function numericFlags(sheet) {
  return sheet.headers.map((_, index) => isNumericColumn(sheet, index));
}

function resolveReferences(sheet, ast, limit) {
  const indexes = new Map();
  for (const ref of Formula.references(ast)) {
    if (ref.source.toLowerCase() !== sheet.name.toLowerCase()) {
      throw new Formula.FormulaError(`La fórmula solo puede usar columnas de la fuente ${JSON.stringify(sheet.name)}.`);
    }
    const index = findColumn(sheet.headers, ref.column);
    if (index < 0) throw new Formula.FormulaError(`No existe la columna ${JSON.stringify(ref.column)} en la fuente ${JSON.stringify(sheet.name)}.`);
    if (index >= limit) {
      throw new Formula.FormulaError(`La columna ${JSON.stringify(ref.column)} no puede usarse porque está después de la columna calculada.`);
    }
    indexes.set(`${ref.source}\0${ref.column}`, index);
  }
  return indexes;
}

function referencedColumns(sheet, formula) {
  try {
    const ast = Formula.parse(formula);
    return Formula.references(ast).map((ref) => findColumn(sheet.headers, ref.column)).filter((index) => index >= 0);
  } catch (error) {
    return [];
  }
}

// Columnas cuyo tipo no puede cambiar: las calculadas y las que alimentan una fórmula.
function lockedColumns(sheet) {
  const locked = new Set();
  if (!hasCalculated(sheet)) return locked;
  sheet.calculated.forEach((calc, index) => {
    if (!calc) return;
    locked.add(index);
    referencedColumns(sheet, calc.formula).forEach((ref) => locked.add(ref));
  });
  return locked;
}

async function computeColumn(sheet, formula, limit, onProgress) {
  const ast = Formula.parse(formula);
  const indexes = resolveReferences(sheet, ast, limit);
  const typed = Typing.apply(sheet, sheet.columnTypes || nulls(sheet));
  for (const index of new Set(indexes.values())) {
    if (!isNumericColumn(typed, index)) {
      throw new Formula.FormulaError(`La columna ${JSON.stringify(sheet.headers[index])} no es numérica; solo se pueden calcular columnas de tipo Número.`);
    }
  }
  const evaluate = Formula.compile(ast, (ref) => indexes.get(`${ref.source}\0${ref.column}`));
  const total = typed.rows.length;
  const values = new Array(total);
  for (let i = 0; i < total; i++) {
    try {
      values[i] = Formula.format(evaluate(typed.rows[i]));
    } catch (error) {
      if (error instanceof Formula.FormulaError) throw new Formula.FormulaError(`${error.message} en la fila ${i + 1}.`);
      throw error;
    }
    if ((i + 1) % CHUNK === 0) {
      onProgress?.({ calculating: true, rows: i + 1, total });
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  onProgress?.({ calculating: true, rows: total, total });
  return values;
}

function validateName(sheet, name) {
  if (typeof name !== 'string' || !name.trim()) throw new Formula.FormulaError('Escribe un nombre para la columna.');
  const clean = name.trim();
  if (clean.length > MAX_NAME) throw new Formula.FormulaError(`El nombre supera los ${MAX_NAME} caracteres.`);
  if (sheet.headers.some((header) => header.toLowerCase() === clean.toLowerCase())) {
    throw new Formula.FormulaError(`Ya existe una columna llamada ${JSON.stringify(clean)}.`);
  }
  return clean;
}

function withColumn(sheet, header, values, formula) {
  const columnTypes = [...(sheet.columnTypes || nulls(sheet)), 'number'];
  const calculated = [...(sheet.calculated || nulls(sheet)), { formula }];
  const width = sheet.headers.length;
  const rows = sheet.rows.map((row, i) => {
    const next = row.slice(0, width);
    while (next.length < width) next.push(null);
    next.push(values[i]);
    return next;
  });
  return { ...sheet, headers: [...sheet.headers, header], rows, columnTypes, calculated };
}

// Recalcula, en orden, las columnas calculadas desde "from" (las posteriores pudieron depender de una modificada).
async function recompute(sheet, from, onProgress) {
  let current = sheet;
  for (let index = from; index < current.headers.length; index++) {
    if (!isCalculated(current, index)) continue;
    const values = await computeColumn(current, current.calculated[index].formula, index, onProgress);
    const rows = current.rows.map((row, i) => { const next = row.slice(); next[index] = values[i]; return next; });
    current = { ...current, rows };
  }
  return current;
}

async function addColumn(sheet, name, formula, onProgress) {
  const header = validateName(sheet, name);
  const values = await computeColumn(sheet, formula, sheet.headers.length, onProgress);
  return withColumn(sheet, header, values, formula.trim());
}

async function updateColumn(sheet, index, formula, onProgress) {
  if (!Number.isSafeInteger(index) || !isCalculated(sheet, index)) {
    throw new Formula.FormulaError('La columna indicada no es una columna calculada.');
  }
  const next = { ...sheet, calculated: sheet.calculated.map((calc, i) => i === index ? { formula: formula.trim() } : calc) };
  return recompute(next, index, onProgress);
}

function removeColumn(sheet, index) {
  if (!Number.isSafeInteger(index) || !isCalculated(sheet, index)) {
    throw new Formula.FormulaError('La columna indicada no es una columna calculada.');
  }
  const dependent = sheet.calculated.findIndex((calc, i) => i !== index && calc &&
    referencedColumns(sheet, calc.formula).includes(index));
  if (dependent >= 0) {
    throw new Formula.FormulaError(`No se puede eliminar: la columna calculada ${JSON.stringify(sheet.headers[dependent])} usa esta columna.`);
  }
  const keep = (_, i) => i !== index;
  const calculated = sheet.calculated.filter(keep);
  return {
    ...sheet,
    headers: sheet.headers.filter(keep),
    rows: sheet.rows.map((row) => row.filter(keep)),
    columnTypes: (sheet.columnTypes || nulls(sheet)).filter(keep),
    calculated: calculated.some(Boolean) ? calculated : undefined,
  };
}

// Aplica las columnas calculadas de la hoja anterior a los datos recién descargados.
async function rebuild(previous, fresh, onProgress) {
  const definitions = previous.calculated.map((calc, index) => calc && { header: previous.headers[index], formula: calc.formula })
    .filter(Boolean);
  for (const { header } of definitions) {
    if (fresh.headers.some((name) => name.toLowerCase() === header.toLowerCase())) {
      throw new Formula.FormulaError(`La API ahora devuelve una columna llamada ${JSON.stringify(header)}, que coincide con una columna calculada.`);
    }
  }
  let current = { ...fresh, name: previous.name, columnTypes: nulls(fresh), calculated: undefined };
  for (const { header, formula } of definitions) {
    const values = await computeColumn(current, formula, current.headers.length, onProgress);
    current = withColumn(current, header, values, formula);
  }
  return { ...fresh, headers: current.headers, rows: current.rows, columnTypes: current.columnTypes, calculated: current.calculated };
}

module.exports = {
  MIN_API_REFRESH_SECONDS, hasCalculated, isCalculated, numericFlags, lockedColumns,
  addColumn, updateColumn, removeColumn, rebuild,
};
