const test = require('node:test');
const { execFile } = require('node:child_process');
const path = require('node:path');

async function runElectronFixture(name) {
  const electron = require('electron');
  const runner = path.join(__dirname, 'fixtures', name);
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  await new Promise((resolve, reject) => {
    execFile(electron, [runner], { env, timeout: 30000 }, (error, stdout, stderr) => {
      if (error) reject(new Error(`${error.message}\n${stdout}\n${stderr}`));
      else resolve();
    });
  });
}

test('desmonta y restaura secciones durante cargas y renderizados', async () => {
  await runElectronFixture('ui-runner.cjs');
});

test('importa y exporta lógicas mediante IPC y archivos reales', async () => {
  await runElectronFixture('logic-ipc-runner.cjs');
});

test('genera reportes por hoja mediante el worker y actualiza la lógica', async () => {
  await runElectronFixture('report-ipc-runner.cjs');
});
