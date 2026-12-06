const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const Db = require('../src/worker/db');
const { DEFAULT_SETTINGS } = require('../src/settings');

async function runElectronFixture(name, extraEnv = {}, expectedExit = 0) {
  const electron = require('electron');
  const runner = path.join(__dirname, 'fixtures', name);
  const env = { ...process.env, ...extraEnv };
  delete env.ELECTRON_RUN_AS_NODE;
  await new Promise((resolve, reject) => {
    execFile(electron, [runner], { env, timeout: 30000 }, (error, stdout, stderr) => {
      if ((!error && expectedExit === 0) || (error && error.code === expectedExit)) resolve();
      else reject(new Error(`${error?.message || 'Código de salida inesperado'}\n${stdout}\n${stderr}`));
    });
  });
}

test('coordina el splash de Windows con el proyecto y las primeras filas', { skip: process.platform !== 'win32' }, async (t) => {
  for (const mode of ['empty', 'slow-project', 'slow-rows', 'project-error', 'row-error', 'phrases-error', 'phrases-empty', 'phrases-single', 'cancel', 'load-error']) {
    await t.test(mode, async (t) => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-startup-'));
      t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
      if (mode === 'slow-rows' || mode === 'row-error') {
        const db = Db.openProject(path.join(directory, 'project'));
        Db.saveDataset(db, { type: 'excel', config: { fileName: 'prueba.xlsx' } },
          [{ name: 'Hoja', headers: ['Columna'], rows: [['valor de prueba']] }]);
        db.close();
      }
      await runElectronFixture('startup-ipc-runner.cjs', {
        MACROHIVE_STARTUP_TEST_DIR: directory, MACROHIVE_STARTUP_TEST_MODE: mode,
      });
    });
  }
});

test('guarda y restaura el color de acento entre ejecuciones', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-settings-ui-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { MACROHIVE_SETTINGS_TEST_DIR: directory };
  await runElectronFixture('settings-ipc-runner.cjs', { ...env, MACROHIVE_SETTINGS_TEST_MODE: 'write' });
  await runElectronFixture('settings-ipc-runner.cjs', { ...env, MACROHIVE_SETTINGS_TEST_MODE: 'read' });
});

test('avisa y restablece una configuración corrupta al iniciar', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-settings-ui-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  fs.writeFileSync(path.join(directory, 'Macrohive.config.json'), '{');
  await runElectronFixture('settings-ipc-runner.cjs', {
    MACROHIVE_SETTINGS_TEST_DIR: directory, MACROHIVE_SETTINGS_TEST_MODE: 'corrupt',
  });
});

test('informa y termina cuando falla la lectura o escritura de la configuración', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-settings-ui-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { MACROHIVE_SETTINGS_TEST_DIR: directory };
  await runElectronFixture('settings-ipc-runner.cjs', { ...env, MACROHIVE_SETTINGS_TEST_MODE: 'read-error' }, 1);
  assert.match(JSON.parse(fs.readFileSync(path.join(directory, 'messages.json'))).message, /lectura denegada/);
  fs.writeFileSync(path.join(directory, 'Macrohive.config.json'), JSON.stringify(DEFAULT_SETTINGS));
  await runElectronFixture('settings-ipc-runner.cjs', { ...env, MACROHIVE_SETTINGS_TEST_MODE: 'write-error' }, 1);
  assert.match(JSON.parse(fs.readFileSync(path.join(directory, 'messages.json'))).message, /escritura denegada/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory, 'Macrohive.config.json'))), DEFAULT_SETTINGS);
});

test('desmonta y restaura secciones durante cargas y renderizados', async () => {
  await runElectronFixture('ui-runner.cjs');
});

test('importa y exporta lógicas mediante IPC y archivos reales', async () => {
  await runElectronFixture('logic-ipc-runner.cjs');
});

test('genera reportes por hoja mediante el worker y actualiza la lógica', async () => {
  await runElectronFixture('report-ipc-runner.cjs');
});

test('agrega, sustituye y actualiza fuentes mediante IPC', async () => {
  await runElectronFixture('multi-source-ipc-runner.cjs');
});

test('configura, importa y actualiza gráficas desde resúmenes', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-analysis-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  await runElectronFixture('analysis-ipc-runner.cjs', { MACROHIVE_ANALYSIS_TEST_DIR: directory });
});

test('filtra la vista y programa refrescos API sin alterar reportes', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-data-view-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  await runElectronFixture('data-view-ipc-runner.cjs', { MACROHIVE_DATA_VIEW_TEST_DIR: directory });
});

test('guarda y abre proyectos con fuentes API y Excel y sus configuraciones', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-project-ui-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  await runElectronFixture('project-ipc-runner.cjs', { MACROHIVE_PROJECT_TEST_DIR: directory });
});

test('termina las escrituras pendientes antes de cerrar', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-project-close-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  await runElectronFixture('project-close-ipc-runner.cjs', { MACROHIVE_PROJECT_CLOSE_TEST_DIR: directory });
  const document = JSON.parse(fs.readFileSync(path.join(directory, 'TEMP', 'logicas.json'), 'utf8'));
  assert.equal(document.logics.length, 1);
});
