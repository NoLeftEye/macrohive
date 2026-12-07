const { app, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mci-logic-test-'));
app.getAppPath = () => directory;
process.env.MACROHIVE_PROJECT_DIR = path.join(directory, 'TEMP');
const file = path.join(directory, 'logicas.json');
dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });

app.on('browser-window-created', (_event, win) => {
  if (process.platform !== 'win32') win.hide();
  win.webContents.once('did-finish-load', async () => {
    if (!win.webContents.getURL().includes('/index.html')) return;
    if (process.platform === 'win32' && !win.isVisible()) await new Promise((resolve) => win.once('show', resolve));
    const evaluate = (code) => win.webContents.executeJavaScript(code);
    const waitFor = async (condition) => {
      for (let i = 0; i < 100; i++) {
        if (await condition()) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error('La operación de archivo no terminó.');
    };
    let result = 0;
    try {
      await evaluate(`(() => {
        document.querySelector('[data-section="logic"]').click();
        document.querySelector('[data-action="create"]').click();
        document.querySelector('[data-action="export-one"]').click();
      })()`);
      await waitFor(() => fs.existsSync(file) && fs.readFileSync(file, 'utf8').trimEnd().endsWith('\n}'));
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(saved.format, 'mci-auditor-logic');
      assert.equal(saved.kind, 'logic');
      assert.equal(saved.logics[0].name, 'Logica_1');
      await evaluate('document.querySelector(\'[data-action="import"]\').click()');
      await waitFor(async () => await evaluate('!document.querySelector("#error").hidden'));
      assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /Ya existe/);
      assert.equal(await evaluate('document.querySelectorAll(".logic-list-item").length'), 1);
      await evaluate('document.querySelector("#errorOk").click()');
      saved.logics[0].name = 'Lógica importada';
      fs.writeFileSync(file, JSON.stringify(saved));
      await evaluate('document.querySelector(\'[data-action="import"]\').click()');
      await waitFor(async () => await evaluate('document.querySelectorAll(".logic-list-item").length') === 2);
      assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /Lógica importada.*Logica_importada/s);
      assert.equal(await evaluate('document.querySelector(\'[data-field="name"]\').value'), 'Logica_importada');
      await evaluate('document.querySelector("#errorOk").click()');
      fs.writeFileSync(file, 'contenido inválido');
      await evaluate('document.querySelector(\'[data-action="import"]\').click()');
      await waitFor(async () => await evaluate('!document.querySelector("#error").hidden'));
      assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /JSON válido/);
      assert.equal(await evaluate('document.querySelectorAll(".logic-list-item").length'), 2);
      await evaluate('document.querySelector("#errorOk").click()');
      fs.truncateSync(file, 10 * 1024 * 1024 + 1);
      await evaluate('document.querySelector(\'[data-action="import"]\').click()');
      await waitFor(async () => await evaluate('!document.querySelector("#error").hidden'));
      assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /10 MB/);
    } catch (error) {
      console.error(error);
      result = 1;
    } finally {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      try { fs.rmSync(directory, { recursive: true, force: true }); } catch { /* el worker puede conservar el archivo abierto */ }
      app.exit(result);
    }
  });
});

require('../../src/main');
