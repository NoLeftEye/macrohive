const LogicModel = (() => {
  const FORMAT = 'mci-auditor-logic';
  const VERSION = 1;
  const OPERATORS = ['=', '!=', '>', '<', '>=', '<='];
  const MEASURES = ['count', 'sum', 'average', 'min', 'max'];
  const JOINS = ['AND', 'OR'];

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function validReference(value) {
    return isObject(value) && typeof value.sheet === 'string' && value.sheet.length > 0 &&
      typeof value.column === 'string' && value.column.length > 0;
  }

  function validateLogic(logic) {
    if (!isObject(logic) || typeof logic.name !== 'string' || !logic.name.trim() ||
        !Array.isArray(logic.groups) || !Array.isArray(logic.measures) || !Array.isArray(logic.conditions)) {
      throw new Error('La lógica debe tener un nombre y listas válidas de agrupaciones, medidas y condiciones.');
    }
    if (!logic.groups.every(validReference)) throw new Error('Hay una agrupación con una referencia inválida.');
    if (!logic.measures.every((measure) => isObject(measure) && MEASURES.includes(measure.operation) &&
      typeof measure.sheet === 'string' && measure.sheet.length > 0 &&
      (measure.operation === 'count' ? measure.column === '' : validReference(measure)))) {
      throw new Error('Hay una medida inválida.');
    }
    if (!logic.conditions.every((condition) => validReference(condition) &&
      OPERATORS.includes(condition.operator) && JOINS.includes(condition.join) &&
      typeof condition.value === 'string')) {
      throw new Error('Hay una condición inválida.');
    }
  }

  function validateNames(logics) {
    const names = new Set();
    for (const logic of logics) {
      if (typeof logic.name !== 'string' || !logic.name.trim()) {
        throw new Error('El nombre de la lógica no puede estar vacío.');
      }
      const key = logic.name.trim().toLowerCase();
      if (names.has(key)) throw new Error(`Ya existe una lógica con el nombre ${JSON.stringify(logic.name.trim())}.`);
      names.add(key);
    }
  }

  function availableName(logics) {
    const names = new Set(logics.map((logic) => logic.name.trim().toLowerCase()));
    let number = 1;
    while (names.has(`lógica ${number}`)) number++;
    return `Lógica ${number}`;
  }

  function makeDocument(logics, kind) {
    if (!Array.isArray(logics) || !['logic', 'document'].includes(kind) ||
        (kind === 'logic' && logics.length !== 1)) {
      throw new Error('El documento lógico no es válido.');
    }
    logics.forEach(validateLogic);
    validateNames(logics);
    return { format: FORMAT, version: VERSION, kind, logics };
  }

  function parseDocument(text) {
    let document;
    try {
      document = JSON.parse(text);
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error('El archivo no contiene JSON válido.');
      throw error;
    }
    if (!isObject(document) || document.format !== FORMAT || document.version !== VERSION) {
      throw new Error('Formato o versión de documento lógico no compatible.');
    }
    const checked = makeDocument(document.logics, document.kind);
    return checked.logics.map((logic) => ({
      name: logic.name,
      groups: logic.groups.map(({ sheet, column }) => ({ sheet, column })),
      measures: logic.measures.map(({ operation, sheet, column }) => ({ operation, sheet, column })),
      conditions: logic.conditions.map(({ sheet, column, operator, value, join }) =>
        ({ sheet, column, operator, value, join })),
    }));
  }

  function incompatibilities(logic, sheets) {
    const missing = new Set();
    const check = ({ sheet, column }, needsColumn = true) => {
      const match = sheets.find((item) => item.name === sheet);
      if (!match) missing.add(`Falta la hoja ${JSON.stringify(sheet)}.`);
      else if (needsColumn && !match.headers.includes(column)) {
        missing.add(`Falta la columna ${formatReference({ sheet, column })}.`);
      }
    };
    logic.groups.forEach((item) => check(item));
    logic.measures.forEach((item) => check(item, item.operation !== 'count'));
    logic.conditions.forEach((item) => check(item));
    return [...missing];
  }

  function formatReference({ sheet, column }) {
    return `[${JSON.stringify(sheet)}][${JSON.stringify(column)}]`;
  }

  return { OPERATORS, MEASURES, makeDocument, parseDocument, incompatibilities, formatReference, validateNames, availableName };
})();

if (typeof module !== 'undefined') module.exports = LogicModel;
