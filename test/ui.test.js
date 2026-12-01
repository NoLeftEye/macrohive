const test = require('node:test');
const { execFile } = require('node:child_process');
const path = require('node:path');

test('desmonta y restaura secciones durante cargas y renderizados', async () => {
  const electron = require('electron');
  const runner = path.join(__dirname, 'fixtures', 'ui-runner.cjs');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  await new Promise((resolve, reject) => {
    execFile(electron, [runner], { env, timeout: 30000 }, (error, stdout, stderr) => {
      if (error) reject(new Error(`${error.message}\n${stdout}\n${stderr}`));
      else resolve();
    });
  });
});
