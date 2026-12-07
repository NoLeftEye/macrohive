const LogicModel = (() => {
  const FORMAT = 'mci-auditor-logic';
  const VERSION = 3;
  const OPERATORS = ['=', '!=', '>', '<', '>=', '<=', '~'];
  const MEASURES = ['count', 'sum', 'average', 'min', 'max'];
  const JOINS = ['AND', 'OR'];
  const MAX_NAME_LENGTH = 29;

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
    if (logic.analyses !== undefined && (!Array.isArray(logic.analyses) ||
        !logic.analyses.every((analysis) => isObject(analysis) &&
          typeof analysis.name === 'string' && !!analysis.name.trim() &&
          ['bar', 'line', 'pie'].includes(analysis.type) &&
          typeof analysis.sheet === 'string' && !!analysis.sheet &&
          (analysis.group === null || (typeof analysis.group === 'string' && !!analysis.group)) &&
          isObject(analysis.measure) && MEASURES.includes(analysis.measure.operation) &&
          typeof analysis.measure.column === 'string' &&
          (analysis.measure.operation === 'count' ? analysis.measure.column === '' : !!analysis.measure.column)))) {
      throw new Error('Hay una configuración de análisis inválida.');
    }
  }

  function validateNames(logics, legacy = false) {
    const names = new Set();
    for (const logic of logics) {
      if (typeof logic.name !== 'string' || !logic.name.trim()) {
        throw new Error('El nombre de la lógica no puede estar vacío.');
      }
      if (!legacy && (logic.name.length > MAX_NAME_LENGTH || !/^[A-Za-z0-9._]+$/.test(logic.name))) {
        throw new Error(`El nombre de la lógica debe tener hasta ${MAX_NAME_LENGTH} caracteres: letras y números ASCII, punto o guion bajo.`);
      }
      const key = logic.name.trim().toLowerCase();
      if (names.has(key)) throw new Error(`Ya existe una lógica con el nombre ${JSON.stringify(logic.name.trim())}.`);
      names.add(key);
    }
  }

  function availableName(logics) {
    const names = new Set(logics.map((logic) => logic.name.trim().toLowerCase()));
    let number = 1;
    while (names.has(`logica_${number}`)) number++;
    return `Logica_${number}`;
  }

  function uniqueName(base, names) {
    let number = 1;
    let name;
    do {
      const suffix = number === 1 ? '' : `_${number}`;
      name = `${base.slice(0, MAX_NAME_LENGTH - suffix.length)}${suffix}`;
      number++;
    } while (names.has(name.toLowerCase()));
    names.add(name.toLowerCase());
    return name;
  }

  function migrateNames(logics, existing = []) {
    const names = new Set(existing.map((logic) => logic.name.toLowerCase()));
    const reserved = new Set(names);
    for (const logic of logics) {
      if (logic.name.length <= MAX_NAME_LENGTH && /^[A-Za-z0-9._]+$/.test(logic.name) &&
          !reserved.has(logic.name.toLowerCase())) {
        reserved.add(logic.name.toLowerCase());
      }
    }
    const changes = [];
    const migrated = logics.map((logic) => {
      const original = logic.name;
      const valid = original.length <= MAX_NAME_LENGTH && /^[A-Za-z0-9._]+$/.test(original);
      let name;
      if (valid && !names.has(original.toLowerCase())) {
        name = original;
        names.add(name.toLowerCase());
      } else {
        const base = original.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          .replace(/[^A-Za-z0-9._]/g, '_').slice(0, MAX_NAME_LENGTH) || 'Logica';
        name = uniqueName(base, reserved);
        names.add(name.toLowerCase());
      }
      if (name !== original) changes.push({ from: original, to: name });
      return { ...logic, name };
    });
    return { logics: migrated, changes };
  }

  function cleanLogic(logic) {
    return {
      name: logic.name,
      groups: logic.groups.map(({ sheet, column }) => ({ sheet, column })),
      measures: logic.measures.map(({ operation, sheet, column }) => ({ operation, sheet, column })),
      conditions: logic.conditions.map(({ sheet, column, operator, value, join }) =>
        ({ sheet, column, operator, value, join })),
      ...(logic.analyses === undefined ? {} : { analyses: logic.analyses.map(({ name, type, sheet, group, measure }) =>
        ({ name, type, sheet, group, measure: { operation: measure.operation, column: measure.column } })) }),
    };
  }

  function copyLogic(project, logic) {
    if (!project.logics.includes(logic)) throw new Error('La lógica seleccionada no está disponible.');
    const names = new Set(project.logics.map((item) => item.name.trim().toLowerCase()));
    const suffix = '_copia';
    const name = uniqueName(`${logic.name.slice(0, MAX_NAME_LENGTH - suffix.length)}${suffix}`, names);
    const copy = { ...cleanLogic(logic), name, id: newId(project), folderId: logic.folderId,
      order: siblings(project, logic.folderId).length };
    project.logics.push(copy);
    moveItem(project, copy, copy.folderId, logic.order + 1);
    return copy;
  }

  function validateFolders(folders) {
    const names = new Set();
    for (const folder of folders) {
      if (!isObject(folder) || typeof folder.name !== 'string' || !folder.name.trim()) {
        throw new Error('El nombre del grupo no puede estar vacío.');
      }
      const key = folder.name.trim().toLowerCase();
      if (names.has(key)) throw new Error(`Ya existe un grupo con el nombre ${JSON.stringify(folder.name.trim())}.`);
      names.add(key);
    }
  }

  function validateProject(logics, folders, legacy = false) {
    if (!Array.isArray(logics) || !Array.isArray(folders)) throw new Error('El documento lógico no es válido.');
    logics.forEach(validateLogic);
    validateNames(logics, legacy);
    validateFolders(folders);
    const ids = new Set();
    for (const item of [...folders, ...logics]) {
      if (typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
          !Number.isSafeInteger(item.order) || item.order < 0) {
        throw new Error('Los identificadores u órdenes del proyecto no son válidos.');
      }
      ids.add(item.id);
    }
    const folderIds = new Set(folders.map((folder) => folder.id));
    if (logics.some((logic) => logic.folderId !== null && !folderIds.has(logic.folderId))) {
      throw new Error('Una lógica hace referencia a un grupo inexistente.');
    }
    for (const folderId of [null, ...folderIds]) {
      const siblings = [...(folderId === null ? folders : []), ...logics.filter((logic) => logic.folderId === folderId)];
      const orders = siblings.map((item) => item.order).sort((a, b) => a - b);
      if (orders.some((order, index) => order !== index)) throw new Error('El orden del proyecto no es válido.');
    }
  }

  function makeDocument(logics, kind, folders = []) {
    if (!Array.isArray(logics) || !['logic', 'document'].includes(kind) ||
        (kind === 'logic' && logics.length !== 1)) {
      throw new Error('El documento lógico no es válido.');
    }
    if (kind === 'logic') {
      validateLogic(logics[0]);
      validateNames(logics);
      return { format: FORMAT, version: VERSION, kind, logics: [cleanLogic(logics[0])] };
    }
    validateProject(logics, folders);
    return {
      format: FORMAT, version: VERSION, kind,
      folders: folders.map(({ id, name, order }) => ({ id, name, order })),
      logics: logics.map((logic) => ({ ...cleanLogic(logic), id: logic.id, folderId: logic.folderId, order: logic.order })),
    };
  }

  function parseDocument(text) {
    let document;
    try {
      document = JSON.parse(text);
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error('El archivo no contiene JSON válido.');
      throw error;
    }
    if (!isObject(document) || document.format !== FORMAT || ![1, 2, VERSION].includes(document.version)) {
      throw new Error('Formato o versión de documento lógico no compatible.');
    }
    if (!['logic', 'document'].includes(document.kind) || !Array.isArray(document.logics)) {
      throw new Error('El documento lógico no es válido.');
    }
    if (document.version === 1 || document.kind === 'logic') {
      if (document.logics.length !== 1) throw new Error('Solo se admite una lógica en este archivo.');
      validateLogic(document.logics[0]);
      return { folders: [], logics: [{ ...cleanLogic(document.logics[0]), id: 'legacy', folderId: null, order: 0 }] };
    }
    validateProject(document.logics, document.folders, true);
    if (!document.logics.length && !document.folders.length) throw new Error('El documento está vacío.');
    return {
      folders: document.folders.map(({ id, name, order }) => ({ id, name, order })),
      logics: document.logics.map((logic) => ({ ...cleanLogic(logic), id: logic.id, folderId: logic.folderId, order: logic.order })),
    };
  }

  function siblings(project, folderId) {
    return [...(folderId === null ? project.folders : []),
      ...project.logics.filter((logic) => logic.folderId === folderId)].sort((a, b) => a.order - b.order);
  }

  function newId(project) {
    const ids = new Set([...project.folders, ...project.logics].map((item) => item.id));
    let index = 1;
    while (ids.has(`item-${index}`)) index++;
    return `item-${index}`;
  }

  function moveItem(project, item, folderId, position) {
    const isFolder = project.folders.includes(item);
    if ((!isFolder && !project.logics.includes(item)) || (isFolder && folderId !== null) ||
        (folderId !== null && !project.folders.some((folder) => folder.id === folderId))) {
      throw new Error('El destino del movimiento no es válido.');
    }
    const oldFolder = isFolder ? null : item.folderId;
    const oldSiblings = siblings(project, oldFolder).filter((entry) => entry !== item);
    oldSiblings.forEach((entry, index) => { entry.order = index; });
    if (!isFolder) item.folderId = folderId;
    const target = oldFolder === folderId ? oldSiblings : siblings(project, folderId).filter((entry) => entry !== item);
    target.splice(Math.max(0, Math.min(position, target.length)), 0, item);
    target.forEach((entry, index) => { entry.order = index; });
  }

  function importProject(project, imported) {
    validateProject(imported.logics, imported.folders, true);
    validateFolders([...project.folders, ...imported.folders]);
    validateNames([...project.logics, ...imported.logics.filter((logic) =>
      logic.name.length <= MAX_NAME_LENGTH && /^[A-Za-z0-9._]+$/.test(logic.name))]);
    const migrated = migrateNames(imported.logics, project.logics);
    const offset = siblings(project, null).length;
    const ids = new Map();
    const existing = { folders: [...project.folders], logics: [...project.logics] };
    for (const item of [...imported.folders, ...imported.logics]) {
      const id = newId(existing);
      ids.set(item.id, id);
      existing.folders.push({ id });
    }
    const folders = imported.folders.map((folder) => ({ ...folder, id: ids.get(folder.id), order: folder.order + offset }));
    const logics = migrated.logics.map((logic) => ({
      ...logic, id: ids.get(logic.id), folderId: logic.folderId === null ? null : ids.get(logic.folderId),
      order: logic.order + (logic.folderId === null ? offset : 0),
    }));
    project.folders.push(...folders);
    project.logics.push(...logics);
    imported.nameChanges = migrated.changes;
    return logics;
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

  return { OPERATORS, MEASURES, MAX_NAME_LENGTH, makeDocument, parseDocument, incompatibilities, formatReference, validateNames,
    validateFolders, validateProject, migrateNames, availableName, copyLogic, siblings, newId, moveItem, importProject };
})();

if (typeof module !== 'undefined') module.exports = LogicModel;
