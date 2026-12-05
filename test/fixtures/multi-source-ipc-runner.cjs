const { app, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const ExcelJS = require('exceljs');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'macrohive-multi-ipc-'));
app.getAppPath = () => directory;
process.env.MACROHIVE_PROJECT_DIR = directory;
const excelFile = path.join(directory, 'datos.xlsx');
let value = 1;
const server = http.createServer((_request, response) => {
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify([{ valor: value }]));
});
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [excelFile] });

app.on('browser-window-created', (_event, win) => {
  if (process.platform !== 'win32') win.hide();
  win.webContents.once('did-finish-load', async () => {
    if (!win.webContents.getURL().includes('/index.html')) return;
    if (process.platform === 'win32' && !win.isVisible()) await new Promise((resolve) => win.once('show', resolve));
    const evaluate = (code) => win.webContents.executeJavaScript(code);
    const waitFor = async (condition) => {
      for (let i = 0; i < 200; i++) {
        if (await evaluate(condition)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`Condición no satisfecha: ${condition}`);
    };
    let result = 0;
    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const url = `http://127.0.0.1:${server.address().port}/datos`;
      const book = new ExcelJS.Workbook();
      book.addWorksheet('Primera').addRows([['Columna'], [10]]);
      book.addWorksheet('Segunda').addRows([['Columna'], [20]]);
      await book.xlsx.writeFile(excelFile);
      await waitFor('!!document.querySelector("#pick") && !document.querySelector("#pick").disabled');
      await evaluate('document.querySelector("#sourceAdd").click(); document.querySelector("#pick").click()');
      await waitFor('!!document.querySelector(".source-sheet-dialog[open]")');
      await evaluate(`(() => {
        const checks = [...document.querySelectorAll('.source-sheet-list input')];
        checks.forEach((input) => { input.checked = true; });
        checks[0].dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.source-sheet-dialog button[type=submit]').click();
      })()`);
      await waitFor('document.querySelectorAll("#tabs .tab").length === 2');
      await evaluate(`(() => {
        document.querySelector('[data-section="logic"]').click();
        document.querySelector('[data-action="create"]').click();
        document.querySelector('[data-section="source"]').click();
        document.querySelector('#sourceAdd').click();
        const type = document.querySelector('#sourceType');
        type.value = 'api'; type.dispatchEvent(new Event('change', { bubbles: true }));
        const url = document.querySelector('#apiUrl');
        url.value = ${JSON.stringify(url)}; url.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#apiForm').requestSubmit();
      })()`);
      await waitFor('document.querySelectorAll("#tabs .tab").length === 3');
      assert.deepEqual(await evaluate('window.api.getRows(2, 0, 1)'), [[1]]);
      await evaluate('document.querySelector(\'[data-section="source"]\').click()');
      assert.equal(await evaluate('document.querySelectorAll("#sourceRows tr").length'), 3);
      assert.match(await evaluate('document.querySelector("#sourceRows").textContent'), /datos\.xlsx/);
      assert.equal(await evaluate('document.querySelector("#sourceRows [aria-label=\\"Actualizar fuente API\\"] .codicon-refresh") !== null'), true);
      value = 2;
      await evaluate('document.querySelector("#sourceRows [aria-label=\\"Actualizar fuente API\\"]").click()');
      await waitFor('document.querySelectorAll("#tabs .tab").length === 3');
      assert.deepEqual(await evaluate('window.api.getRows(2, 0, 1)'), [[2]]);
      await evaluate('document.querySelector(\'[data-section="source"]\').click()');
      await evaluate('document.querySelector("#sourceRows button").click()');
      await waitFor('!!document.querySelector(".source-sheet-dialog[open]")');
      await evaluate(`(() => {
        const input = document.querySelectorAll('.source-sheet-list input')[1];
        input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.source-sheet-dialog button[type=submit]').click();
      })()`);
      await waitFor('document.querySelectorAll("#tabs .tab").length === 3');
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 1)'), [[20]]);
      assert.deepEqual(await evaluate('window.api.getRows(1, 0, 1)'), [[20]]);
      const restored = await evaluate('window.api.openProject()');
      assert.equal(restored.sources.length, 3);
      assert.deepEqual(restored.sources.map((source) => source.name), ['Primera', 'Segunda', 'API']);
      await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
      assert.equal(await evaluate('document.querySelectorAll(".logic-list-item").length'), 1);
    } catch (error) {
      console.error(error);
      result = 1;
    } finally {
      server.close();
      try { fs.rmSync(directory, { recursive: true, force: true }); } catch { /* el worker puede conservar la base abierta */ }
      app.exit(result);
    }
  });
});

require('../../src/main');
