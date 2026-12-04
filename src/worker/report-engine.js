const LogicModel = require('../renderer/logic-model');
const { sortRows } = require('./sort');
const Big = require('big.js');
const Typing = require('./typing');

function matches(value, condition) {
  const { operator, value: literal } = condition;
  const empty = value == null || value === '';
  if (empty) {
    if (operator === '=') return literal === '';
    if (operator === '!=') return literal !== '';
    return false;
  }
  if (operator === '~') {
    const terms = literal.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return false;
    const content = String(value && typeof value === 'object' && 'value' in value ? value.value : value)
      .toLowerCase();
    return terms.every((term) => content.includes(term));
  }
  if (condition.columnType === 'number' || condition.columnType === 'date') {
    if (literal === '') return false;
    const comparison = condition.columnType === 'number'
      ? new Big(value.value).cmp(new Big(condition.parsed.value))
      : value.value.localeCompare(condition.parsed.value);
    switch (operator) {
      case '=': return comparison === 0;
      case '!=': return comparison !== 0;
      case '>': return comparison > 0;
      case '<': return comparison < 0;
      case '>=': return comparison >= 0;
      case '<=': return comparison <= 0;
      default: throw new Error('Operador de filtro no válido.');
    }
  }
  if (condition.columnType === 'boolean') {
    if (literal === '') return false;
    const right = condition.parsed;
    switch (operator) {
      case '=': return value === right;
      case '!=': return value !== right;
      case '>': return value > right;
      case '<': return value < right;
      case '>=': return value >= right;
      case '<=': return value <= right;
      default: throw new Error('Operador de filtro no válido.');
    }
  }
  let right = literal;
  if (typeof value === 'number') {
    if (!literal.trim()) return false;
    right = Number(literal);
    if (!Number.isFinite(right)) return false;
  } else if (typeof value === 'boolean') {
    const text = literal.trim().toLowerCase();
    if (text !== 'true' && text !== 'false') return false;
    right = text === 'true';
  } else {
    value = String(value);
  }
  switch (operator) {
    case '=': return value === right;
    case '!=': return value !== right;
    case '>': return value > right;
    case '<': return value < right;
    case '>=': return value >= right;
    case '<=': return value <= right;
    default: throw new Error('Operador de filtro no válido.');
  }
}

function satisfies(row, conditions) {
  if (!conditions.length) return true;
  let disjunction = false;
  let conjunction = matches(row[conditions[0].index], conditions[0]);
  for (let i = 1; i < conditions.length; i++) {
    const condition = conditions[i];
    if (condition.join === 'OR') {
      disjunction = disjunction || conjunction;
      conjunction = matches(row[condition.index], condition);
    } else {
      conjunction = matches(row[condition.index], condition) && conjunction;
    }
  }
  return disjunction || conjunction;
}

function prepareConditions(sheet, conditions) {
  if (!Array.isArray(conditions)) throw new Error('Los filtros no son válidos.');
  return conditions.map((item) => {
    if (!item || typeof item.column !== 'string' || typeof item.value !== 'string' ||
        !LogicModel.OPERATORS.includes(item.operator)) throw new Error('El filtro no es válido.');
    const index = sheet.headers.indexOf(item.column);
    if (index < 0) throw new Error(`Falta la columna ${JSON.stringify(item.column)}.`);
    const columnType = sheet.columnTypes && sheet.columnTypes[index];
    let parsed;
    if (item.operator !== '~' && item.value !== '' && ['number', 'date', 'boolean'].includes(columnType)) {
      const booleanText = item.value.trim().toLowerCase();
      parsed = columnType === 'boolean' && ['true', 'false'].includes(booleanText)
        ? booleanText === 'true' : Typing.convert(item.value, columnType);
      if (parsed === null) throw new Error(`El filtro de ${JSON.stringify(item.column)} tiene un valor incompatible con su tipo.`);
    }
    return { ...item, index, columnType, parsed };
  });
}

function createReport(logic, sheets) {
  LogicModel.makeDocument([logic], 'logic');
  if (!Array.isArray(sheets)) throw new Error('Abre una fuente de datos antes de generar el reporte.');
  const problems = LogicModel.incompatibilities(logic, sheets);
  if (problems.length) throw new Error('La lógica es incompatible con la fuente de datos actual: ' + problems.join(' '));
  const referenced = new Set([...logic.groups, ...logic.measures, ...logic.conditions].map((item) => item.sheet));
  if (!referenced.size) throw new Error('Configura al menos una referencia a una hoja en la lógica.');

  const reports = sheets.filter((sheet) => referenced.has(sheet.name)).map((sheet) => {
    const groups = logic.groups.filter((item) => item.sheet === sheet.name)
      .map((item) => ({ column: item.column, index: sheet.headers.indexOf(item.column) }));
    const conditions = prepareConditions(sheet, logic.conditions.filter((item) => item.sheet === sheet.name));
    const measures = logic.measures.filter((item) => item.sheet === sheet.name)
      .map((item) => {
        const index = item.operation === 'count' ? -1 : sheet.headers.indexOf(item.column);
        return { ...item, index, columnType: sheet.columnTypes && sheet.columnTypes[index] };
      });
    const byId = new Map();
    let nextId = 0;
    const makeNode = (depth, value) => ({
      id: nextId++, depth, value, count: 0, stats: measures.map(() => ({ count: 0, sum: 0, min: Infinity, max: -Infinity })),
      children: new Map(), rows: [], expanded: false, visible: 0, summaryCount: 0,
    });
    const root = makeNode(-1, null);
    function update(node, row) {
      node.count++;
      measures.forEach((measure, i) => {
        if (measure.operation === 'count') return;
        const value = row[measure.index];
        if (measure.columnType === 'number') {
          if (Typing.isEmpty(value)) return;
          const stat = node.stats[i];
          const decimal = new Big(value.value);
          if (!stat.count) {
            stat.sum = new Big(0);
            stat.min = decimal;
            stat.max = decimal;
          }
          stat.count++;
          stat.sum = stat.sum.plus(decimal);
          if (decimal.lt(stat.min)) stat.min = decimal;
          if (decimal.gt(stat.max)) stat.max = decimal;
          return;
        }
        if (measure.columnType === 'date') {
          if (Typing.isEmpty(value) || !['min', 'max'].includes(measure.operation)) return;
          const stat = node.stats[i];
          if (!stat.count || value.value < stat.min.value) stat.min = value;
          if (!stat.count || value.value > stat.max.value) stat.max = value;
          stat.count++;
          return;
        }
        if (typeof value !== 'number' || !Number.isFinite(value)) return;
        const stat = node.stats[i];
        stat.count++;
        if (measure.operation === 'sum' || measure.operation === 'average') {
          stat.sum += value;
          if (!Number.isFinite(stat.sum)) throw new Error(`El resultado numérico de la hoja ${JSON.stringify(sheet.name)} excede el límite permitido.`);
        }
        stat.min = Math.min(stat.min, value);
        stat.max = Math.max(stat.max, value);
      });
    }
    sheet.rows.forEach((row, index) => {
      if (!satisfies(row, conditions)) return;
      let node = root;
      update(node, row);
      groups.forEach((group, depth) => {
        const value = row[group.index] == null || row[group.index] === '' ? null : row[group.index];
        const key = value && typeof value === 'object' ? `${value.type}:${value.value}` : value;
        if (!node.children.has(key)) {
          const child = makeNode(depth, value);
          node.children.set(key, child);
          byId.set(child.id, child);
        }
        node = node.children.get(key);
        update(node, row);
      });
      node.rows.push(index);
    });
    function values(node) {
      return measures.map((measure, i) => {
        const stat = node.stats[i];
        if (measure.operation === 'count') return node.count;
        if (!stat.count) return null;
        if (measure.columnType === 'number') {
          let result;
          if (measure.operation === 'sum') result = stat.sum;
          else if (measure.operation === 'average') {
            const Decimal = Big();
            Decimal.DP = 6;
            Decimal.RM = Decimal.roundHalfUp;
            result = new Decimal(stat.sum.toFixed()).div(stat.count);
          } else result = measure.operation === 'min' ? stat.min : stat.max;
          return { type: 'number', value: result.toFixed() };
        }
        if (measure.columnType === 'date') return measure.operation === 'min' ? stat.min : stat.max;
        if (measure.operation === 'sum') return stat.sum;
        if (measure.operation === 'average') return stat.sum / stat.count;
        return measure.operation === 'min' ? stat.min : stat.max;
      });
    }
    function recount(node) {
      node.visible = node.rows.length;
      for (const child of node.children.values()) {
        recount(child);
        node.visible += 1 + (child.expanded ? child.visible : 0);
      }
    }
    recount(root);
    function countSummaries(node) {
      if (node.depth === groups.length - 1) {
        node.summaryCount = node.count ? 1 : 0;
      } else {
        node.summaryCount = 0;
        for (const child of node.children.values()) node.summaryCount += countSummaries(child);
      }
      return node.summaryCount;
    }
    if (groups.length) countSummaries(root);
    else root.summaryCount = measures.length ? 1 : 0;
    return { sheet, groups, measures, root, byId, values, recount };
  });
  return reports;
}

function summary(reports) {
  return reports.map(({ sheet, groups, measures, root, values }) => ({
    name: sheet.name, headers: sheet.headers, measures: measures.map(({ operation, column }) => ({ operation, column })),
    groups: groups.map(({ column }) => column),
    total: values(root), rowCount: root.count, visibleCount: root.visible, summaryCount: root.summaryCount,
  }));
}

function validateRange(report, start, count) {
  if (!report || !Number.isSafeInteger(start) || start < 0 ||
      !Number.isSafeInteger(count) || count < 1 || count > 200) {
    throw new Error('La solicitud de filas del reporte no es válida.');
  }
}

function totalSummaryEntry(report) {
  const groups = report.groups.map((_, index) => index === 0 ? 'Total general' : null);
  return { values: [...groups, ...report.values(report.root)], type: 'total' };
}

function getSummaryEntries(report, start, count, sort = null, includeTotals = false) {
  validateRange(report, start, count);
  if (typeof includeTotals !== 'boolean') throw new Error('La opción de totales del resumen no es válida.');
  const hasTotal = includeTotals && report.groups.length > 0 && report.measures.length > 0;
  const summaryCount = report.root.summaryCount;
  const end = start + count;
  if (sort != null) {
    if (!Number.isSafeInteger(sort.column) || sort.column < 0 ||
        sort.column >= report.groups.length + report.measures.length || !['asc', 'desc'].includes(sort.direction)) {
      throw new Error('El orden del resumen no es válido.');
    }
    const key = `${sort.column}:${sort.direction}`;
    if (!report.sortedSummary || report.sortedSummary.key !== key) {
      const all = [];
      const path = [];
      function collect(node) {
        if (node.depth === report.groups.length - 1) {
          if (node.summaryCount) all.push([...path, ...report.values(node)]);
          return;
        }
        for (const child of node.children.values()) {
          path.push(child.value);
          collect(child);
          path.pop();
        }
      }
      collect(report.root);
      report.sortedSummary = { key, rows: sortRows(all, sort.column, sort.direction) };
    }
    const entries = report.sortedSummary.rows.slice(start, Math.min(end, summaryCount)).map((values) => ({ values }));
    if (hasTotal && start <= summaryCount && end > summaryCount) entries.push(totalSummaryEntry(report));
    return entries;
  }
  const entries = [];
  let position = 0;
  const path = [];
  function visit(node) {
    if (node.depth === report.groups.length - 1) {
      if (node.summaryCount && position >= start && entries.length < count) {
        entries.push({ values: [...path, ...report.values(node)] });
      }
      position += node.summaryCount;
      return;
    }
    for (const child of node.children.values()) {
      if (position + child.summaryCount <= start) {
        position += child.summaryCount;
      } else {
        path.push(child.value);
        visit(child);
        path.pop();
      }
      if (entries.length >= count) return;
    }
  }
  visit(report.root);
  if (hasTotal && start <= summaryCount && end > summaryCount) entries.push(totalSummaryEntry(report));
  return entries;
}

function getEntries(report, start, count) {
  validateRange(report, start, count);
  const entries = [];
  let position = 0;
  function visit(node) {
    for (const child of node.children.values()) {
      if (position >= start && entries.length < count) {
        entries.push({ type: 'group', id: child.id, depth: child.depth,
          column: report.groups[child.depth].column, value: child.value, rowCount: child.count,
          measures: report.values(child), expanded: child.expanded });
      }
      position++;
      if (child.expanded) {
        if (position + child.visible <= start) position += child.visible;
        else if (entries.length < count) visit(child);
      }
      if (entries.length >= count) return;
    }
    const offset = Math.max(0, start - position);
    for (let i = offset; i < node.rows.length && entries.length < count; i++) {
      const index = node.rows[i];
      entries.push({ type: 'row', index, values: report.sheet.rows[index] });
    }
    position += node.rows.length;
  }
  visit(report.root);
  return entries;
}

function toggle(report, id) {
  const node = report && report.byId.get(id);
  if (!node) throw new Error('El grupo del reporte ya no está disponible.');
  node.expanded = !node.expanded;
  report.recount(report.root);
  return report.root.visible;
}

module.exports = { createReport, summary, getEntries, getSummaryEntries, toggle, prepareConditions, matches };
