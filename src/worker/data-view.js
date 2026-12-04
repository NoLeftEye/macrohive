const { prepareConditions, matches } = require('./report-engine');
const { sortRows } = require('./sort');

function createDataView(sheet, filters, sort) {
  if (!sheet) throw new Error('La fuente de datos ya no está disponible.');
  const conditions = prepareConditions(sheet, filters);
  let rows = conditions.length
    ? sheet.rows.filter((row) => conditions.every((condition) => matches(row[condition.index], condition)))
    : sheet.rows;
  if (sort != null) {
    if (!Number.isSafeInteger(sort.column) || sort.column < 0 || sort.column >= sheet.headers.length ||
        !['asc', 'desc'].includes(sort.direction)) throw new Error('El orden solicitado no es válido.');
    rows = sortRows(rows, sort.column, sort.direction);
  }
  return rows;
}

module.exports = { createDataView };
