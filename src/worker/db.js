const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const SCHEMA_VERSION = 3;
const MAX_SOURCES = 5;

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
    CREATE TABLE IF NOT EXISTS sources (
      id INTEGER PRIMARY KEY,
      sheet_id INTEGER NOT NULL UNIQUE REFERENCES sheets(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('excel', 'api')),
      config TEXT NOT NULL,
      loaded_at TEXT NOT NULL
    );
  `);
  if (!db.prepare('PRAGMA table_info(sheets)').all().some((column) => column.name === 'calculated')) {
    db.exec('ALTER TABLE sheets ADD COLUMN calculated TEXT');
  }
  db.transaction(() => {
    const version = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
    if (version && Number(version.value) > SCHEMA_VERSION) throw new Error('La versión del proyecto no es compatible.');
    if (!version || Number(version.value) < 2) {
      db.exec(`INSERT INTO sources (sheet_id, type, config, loaded_at)
        SELECT sheets.id, source.type, source.config, source.loaded_at FROM sheets CROSS JOIN source`);
    }
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)").run(String(SCHEMA_VERSION));
  })();
  return db;
}

// Reemplaza el dataset completo y el origen en una sola transacción.
function saveDataset(db, source, sheets) {
  const insertSheet = db.prepare(
    'INSERT INTO sheets (position, name, headers, row_count) VALUES (?, ?, ?, ?)'
  );
  const insertRow = db.prepare('INSERT INTO rows (sheet_id, idx, data) VALUES (?, ?, ?)');
  db.transaction(() => {
    db.exec('DELETE FROM sources; DELETE FROM rows; DELETE FROM sheets; DELETE FROM source;');
    const loadedAt = new Date().toISOString();
    sheets.forEach((sheet, position) => {
      const { lastInsertRowid } = insertSheet.run(position, sheet.name, JSON.stringify(sheet.headers), sheet.rows.length);
      const sheetId = Number(lastInsertRowid);
      for (let i = 0; i < sheet.rows.length; i++) insertRow.run(sheetId, i, JSON.stringify(sheet.rows[i]));
      db.prepare('INSERT INTO sources (sheet_id, type, config, loaded_at) VALUES (?, ?, ?, ?)')
        .run(sheetId, source.type, JSON.stringify(source.config), loadedAt);
    });
    db.prepare('INSERT INTO source (id, type, config, loaded_at) VALUES (1, ?, ?, ?)')
      .run(source.type, JSON.stringify(source.config), loadedAt);
  })();
}

function loadDataset(db) {
  const sheetRows = db.prepare('SELECT id, name, headers, column_types, calculated FROM sheets ORDER BY position').all();
  const selectRows = db.prepare('SELECT data FROM rows WHERE sheet_id = ? ORDER BY idx');
  return sheetRows.map((s) => ({
    name: s.name,
    headers: JSON.parse(s.headers),
    rows: selectRows.all(s.id).map((r) => JSON.parse(r.data)),
    ...(s.column_types === null ? {} : { columnTypes: JSON.parse(s.column_types) }),
    ...(s.calculated === null ? {} : { calculated: JSON.parse(s.calculated) }),
  }));
}

// Reescribe encabezados, tipos, columnas calculadas y filas de una hoja en una transacción.
function saveSheet(db, position, sheet) {
  db.transaction(() => {
    const row = db.prepare('SELECT id FROM sheets WHERE position = ?').get(position);
    if (!row) throw new Error('La hoja ya no está disponible.');
    const types = sheet.columnTypes && sheet.columnTypes.some((type) => type !== null) ? JSON.stringify(sheet.columnTypes) : null;
    const calculated = sheet.calculated && sheet.calculated.some(Boolean) ? JSON.stringify(sheet.calculated) : null;
    db.prepare('UPDATE sheets SET headers = ?, column_types = ?, calculated = ?, row_count = ? WHERE id = ?')
      .run(JSON.stringify(sheet.headers), types, calculated, sheet.rows.length, row.id);
    const update = db.prepare('UPDATE rows SET data = ? WHERE sheet_id = ? AND idx = ?');
    sheet.rows.forEach((data, index) => update.run(JSON.stringify(data), row.id, index));
  })();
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

function getSources(db) {
  return db.prepare(`SELECT sources.id, sources.type, sources.config, sources.loaded_at, sheets.name, sheets.row_count
    FROM sources JOIN sheets ON sheets.id = sources.sheet_id ORDER BY sheets.position`).all().map((row) => ({
    id: row.id, type: row.type, config: JSON.parse(row.config), loadedAt: row.loaded_at,
    name: row.name, rowCount: row.row_count,
  }));
}

function saveSources(db, additions, replaceId = null) {
  if (!Array.isArray(additions) || !additions.length ||
      additions.some((item) => !item || !item.sheet || !item.source ||
        !['excel', 'api'].includes(item.source.type))) {
    throw new Error('La selección de fuentes de datos no es válida.');
  }
  db.transaction(() => {
    const existing = getSources(db);
    const replacing = replaceId === null ? null : existing.find((source) => source.id === replaceId);
    if (replaceId !== null && (!replacing || additions.length !== 1 || replacing.type !== additions[0].source.type)) {
      throw new Error('La fuente de datos ya no está disponible o no se puede sustituir.');
    }
    const nextCount = existing.length - (replacing ? 1 : 0) + additions.length;
    if (nextCount > MAX_SOURCES && nextCount > existing.length) {
      throw new Error('El proyecto admite hasta 5 fuentes de datos.');
    }
    const used = new Set(existing.filter((source) => source.id !== replaceId).map((source) => source.name.toLowerCase()));
    const insertSheet = db.prepare('INSERT INTO sheets (position, name, headers, row_count) VALUES (?, ?, ?, ?)');
    const insertRow = db.prepare('INSERT INTO rows (sheet_id, idx, data) VALUES (?, ?, ?)');
    const insertSource = db.prepare('INSERT INTO sources (sheet_id, type, config, loaded_at) VALUES (?, ?, ?, ?)');
    for (const { sheet, source } of additions) {
      let name = replacing ? replacing.name : sheet.name;
      if (!replacing) {
        let suffix = 2;
        while (used.has(name.toLowerCase())) name = `${sheet.name} (${suffix++})`;
      }
      used.add(name.toLowerCase());
      let sheetId;
      const loadedAt = new Date().toISOString();
      if (replacing) {
        const row = db.prepare('SELECT sheet_id FROM sources WHERE id = ?').get(replaceId);
        sheetId = row.sheet_id;
        db.prepare('DELETE FROM rows WHERE sheet_id = ?').run(sheetId);
        const types = sheet.columnTypes && sheet.columnTypes.some((type) => type !== null) ? JSON.stringify(sheet.columnTypes) : null;
        const calculated = sheet.calculated && sheet.calculated.some(Boolean) ? JSON.stringify(sheet.calculated) : null;
        db.prepare('UPDATE sheets SET headers = ?, row_count = ?, column_types = ?, calculated = ? WHERE id = ?')
          .run(JSON.stringify(sheet.headers), sheet.rows.length, types, calculated, sheetId);
        db.prepare('UPDATE sources SET config = ?, loaded_at = ? WHERE id = ?')
          .run(JSON.stringify(source.config), loadedAt, replaceId);
      } else {
        const position = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM sheets').get().next;
        sheetId = Number(insertSheet.run(position, name, JSON.stringify(sheet.headers), sheet.rows.length).lastInsertRowid);
        insertSource.run(sheetId, source.type, JSON.stringify(source.config), loadedAt);
      }
      sheet.rows.forEach((row, index) => insertRow.run(sheetId, index, JSON.stringify(row)));
    }
  })();
}

module.exports = { openProject, saveDataset, loadDataset, saveColumnTypes, saveAllColumnTypes, saveSheet, getSource, getSources, saveSources, MAX_SOURCES };
