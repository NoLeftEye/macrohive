const ExcelJS = require('exceljs');

class ExcelValidationError extends Error {}

function cellToPlain(value) {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((t) => t.text).join('');
    if ('text' in value) return String(value.text); // hipervínculos
    if ('error' in value) return String(value.error);
    return String(value);
  }
  return value;
}

function validateHeaders(sheetName, cells) {
  if (!cells.length) {
    throw new ExcelValidationError(`La hoja "${sheetName}" no tiene encabezados en la primera fila.`);
  }
  const seen = new Set();
  const headers = [];
  for (let i = 0; i < cells.length; i++) {
    const v = cells[i];
    const col = i + 1;
    if (typeof v !== 'string' || v.trim() === '') {
      throw new ExcelValidationError(
        `La hoja "${sheetName}" tiene un encabezado inválido o vacío en la columna ${col}. La primera fila debe contener solo texto.`
      );
    }
    const key = v.trim().toLowerCase();
    if (seen.has(key)) {
      throw new ExcelValidationError(`La hoja "${sheetName}" tiene el encabezado duplicado "${v.trim()}".`);
    }
    seen.add(key);
    headers.push(v.trim());
  }
  return headers;
}

/**
 * Lee el archivo en modo streaming (memoria acotada) y devuelve
 * { sheets: [{ name, headers, rows }] }. Lanza ExcelValidationError si
 * el archivo incumple las reglas (encabezados en fila 1, sin fórmulas).
 */
async function parseExcel(filePath, onProgress = () => {}) {
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
    worksheets: 'emit',
    sharedStrings: 'cache',
    styles: 'ignore',
    hyperlinks: 'ignore',
    entries: 'emit',
  });

  const sheets = [];
  for await (const ws of reader) {
    const name = ws.name || `Hoja${sheets.length + 1}`;
    let headers = null;
    const rows = [];
    let rowCount = 0;

    for await (const row of ws) {
      if (row.number === 1 && headers === null) {
        const raw = [];
        row.eachCell({ includeEmpty: true }, (cell, col) => {
          if (cell.formula || cell.sharedFormula) {
            throw new ExcelValidationError(`Se detectaron fórmulas en "${name}" (celda ${cell.address}). No se aceptan archivos con fórmulas.`);
          }
          raw[col - 1] = cell.value;
        });
        let last = raw.length;
        while (last > 0 && (raw[last - 1] == null || raw[last - 1] === '')) last--;
        const cells = Array.from({ length: last }, (_, i) => cellToPlain(raw[i]));
        headers = validateHeaders(name, cells);
        continue;
      }
      if (headers === null) {
        throw new ExcelValidationError(`La hoja "${name}" tiene la primera fila vacía; los encabezados deben estar en la fila 1.`);
      }

      const out = new Array(headers.length).fill(null);
      let hasData = false;
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        if (cell.formula || cell.sharedFormula || (cell.value && typeof cell.value === 'object' && ('formula' in cell.value || 'sharedFormula' in cell.value))) {
          throw new ExcelValidationError(`Se detectaron fórmulas en "${name}" (celda ${cell.address}). No se aceptan archivos con fórmulas.`);
        }
        if (col <= headers.length) {
          out[col - 1] = cellToPlain(cell.value);
          hasData = true;
        }
      });
      if (hasData) rows.push(out);
      if (++rowCount % 5000 === 0) onProgress({ sheet: name, rows: rowCount });
    }

    if (headers === null) {
      throw new ExcelValidationError(`La hoja "${name}" está vacía; se requieren encabezados en la primera fila.`);
    }
    sheets.push({ name, headers, rows });
    onProgress({ sheet: name, rows: rowCount, done: true });
  }

  if (!sheets.length) throw new ExcelValidationError('El archivo no contiene hojas de cálculo.');
  return { sheets };
}

module.exports = { parseExcel, ExcelValidationError };
