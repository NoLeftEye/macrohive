const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const SCHEMA_VERSION = 1;

function openProject(dir, name = 'proyecto') {
  fs.mkdirSync(dir, { recursive: true });
  const db = new Database(path.join(dir, name));
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS source (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      type TEXT NOT NULL CHECK (type IN ('excel', 'api')),
      config TEXT NOT NULL,
      loaded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sheets (
      id INTEGER PRIMARY KEY,
      position INTEGER NOT NULL,
      name TEXT NOT NULL,
      headers TEXT NOT NULL,
      column_types TEXT,
      row_count INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rows (
      sheet_id INTEGER NOT NULL REFERENCES sheets(id) ON DELETE CASCADE,
      idx INTEGER NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (sheet_id, idx)
    ) WITHOUT ROWID;
  `);
  db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('schema_version', ?)").run(String(SCHEMA_VERSION));
  return db;
}

// Reemplaza el dataset completo y el origen en una sola transacción.
function saveDataset(db, source, sheets) {
  const insertSheet = db.prepare(
    'INSERT INTO sheets (position, name, headers, row_count) VALUES (?, ?, ?, ?)'
  );
  const insertRow = db.prepare('INSERT INTO rows (sheet_id, idx, data) VALUES (?, ?, ?)');
  db.transaction(() => {
    db.exec('DELETE FROM rows; DELETE FROM sheets; DELETE FROM source;');
    sheets.forEach((sheet, position) => {
      const { lastInsertRowid } = insertSheet.run(position, sheet.name, JSON.stringify(sheet.headers), sheet.rows.length);
      const sheetId = Number(lastInsertRowid);
      for (let i = 0; i < sheet.rows.length; i++) insertRow.run(sheetId, i, JSON.stringify(sheet.rows[i]));
    });
    db.prepare('INSERT INTO source (id, type, config, loaded_at) VALUES (1, ?, ?, ?)')
      .run(source.type, JSON.stringify(source.config), new Date().toISOString());
  })();
}

function loadDataset(db) {
  const sheetRows = db.prepare('SELECT id, name, headers, column_types FROM sheets ORDER BY position').all();
  const selectRows = db.prepare('SELECT data FROM rows WHERE sheet_id = ? ORDER BY idx');
  return sheetRows.map((s) => ({
    name: s.name,
    headers: JSON.parse(s.headers),
    rows: selectRows.all(s.id).map((r) => JSON.parse(r.data)),
    ...(s.column_types === null ? {} : { columnTypes: JSON.parse(s.column_types) }),
  }));
}

function saveColumnTypes(db, position, types) {
  const result = db.prepare('UPDATE sheets SET column_types = ? WHERE position = ?')
    .run(types.every((type) => type === null) ? null : JSON.stringify(types), position);
  if (result.changes !== 1) throw new Error('La hoja ya no está disponible.');
}

function saveAllColumnTypes(db, typesBySheet) {
  db.transaction(() => {
    typesBySheet.forEach((types, position) => saveColumnTypes(db, position, types));
  })();
}

function getSource(db) {
  const row = db.prepare('SELECT type, config, loaded_at FROM source WHERE id = 1').get();
  return row ? { type: row.type, config: JSON.parse(row.config), loadedAt: row.loaded_at } : null;
}

module.exports = { openProject, saveDataset, loadDataset, saveColumnTypes, saveAllColumnTypes, getSource };
